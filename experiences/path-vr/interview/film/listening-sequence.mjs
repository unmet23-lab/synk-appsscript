/** Existing performances only, played forward in real time. Each silent cut is
 * a note (the right interviewer writes once), a gesture (one glance and one
 * posture shift by two interviewers) or a neutral pause with breathing and
 * blinks only. Keep the interview's note and gesture history across answers;
 * preparation does not count as playback. No reverse/speed change or new motion.
 * Durations, source ranges and still edges (seconds at the start and end in
 * which all three hold the start posture) are measured on the 720p cuts. */
const variant = (id, sourceClipId, kind, durationSeconds, sourceRangeSeconds, stillEdgesSeconds) => Object.freeze({
  id, sourceClipId, kind, note: kind === 'note', durationSeconds,
  sourceRangeSeconds: Object.freeze(sourceRangeSeconds), stillEdgesSeconds: Object.freeze(stillEdgesSeconds),
});
export const LISTENING_VARIANTS = Object.freeze([
  variant('strict-listening', 'strict-listening', 'note', 10.08, [0, 10.08], [2.96, 2.2]),
  variant('strict-listen-question-tail', 'strict-question', 'note', 4.92, [4.83, 9.75], [0.29, 1.75]),
  variant('strict-listen-plan-tail', 'strict-followup-plan', 'gesture', 5.71, [4.33, 10.04], [1.05, 0.29]),
  variant('strict-listen-experience-tail', 'strict-followup-experience', 'gesture', 4.38, [5.67, 10.04], [0.29, 1.29]),
  variant('strict-listen-breath-tail', 'strict-listening', 'neutral', 2.25, [0, 2.25], [2.25, 2.25]),
  variant('strict-listen-pause-tail', 'strict-listening', 'neutral', 1.5, [8.25, 9.75], [1.5, 1.5]),
]);
/** Still listening at the end of each question clip's silent tail. */
const QUESTION_STILL_TAIL_SECONDS = Object.freeze({ 'strict-question': 2.25, 'strict-followup-plan': 0.29, 'strict-followup-experience': 1.29 });
export const LISTENING_CLIP_IDS = Object.freeze(LISTENING_VARIANTS.map(({ id }) => id));
const itemOf = (id) => LISTENING_VARIANTS.find((item) => item.id === id);
const sourceOf = (id) => itemOf(id)?.sourceClipId || id || null;
const QUIET_BEFORE_NOTE_SECONDS = 4.5;
const STILL_BETWEEN_MOVES_SECONDS = 3.5;
const LONGEST_STILL_SECONDS = 5;
const SAME_FRAMES_AFTER_SECONDS = 3;

/** One answer: at most one added note after a quiet interval, never the note
 * or gesture cut from the question being answered (its clip has just shown
 * them), each other gesture once, and between two visible movements (the
 * question clip counts as one) a neutral pause and at least 3.5 s of stillness.
 * A movement must finish before the answer timer runs out. Neutral pauses fill
 * the rest; the same source frames never return within 3 s. Only when nothing
 * else fits and the interviewers have been still for 5 s may a gesture already
 * shown in this answer return. */
export function createListeningSequence({ availableClipIds = LISTENING_CLIP_IDS } = {}) {
  if (!Array.isArray(availableClipIds) || availableClipIds.some((id) => typeof id !== 'string')) throw new TypeError('쓸 수 있는 경청 영상 ID 배열이 필요해요.');
  const available = LISTENING_VARIANTS.filter(({ id }) => availableClipIds.includes(id));
  const pauses = available.some((item) => item.kind === 'neutral');
  let round, roundSource, quietSeconds, stillSeconds, paused, notePlayed, gesturesPlayed, recent, lastNoteId, lastPlaybackId, lastId, history, playedAt, plays;
  function resetSession() {
    round = -1; roundSource = null; quietSeconds = 0; stillSeconds = 0; paused = false; notePlayed = false; gesturesPlayed = new Set(); recent = [];
    lastNoteId = null; lastPlaybackId = null; lastId = null; history = []; playedAt = new Map(); plays = 0;
  }
  resetSession();
  function reset(sourceClipId) {
    round++; roundSource = sourceOf(sourceClipId); quietSeconds = 0; paused = false; notePlayed = false; gesturesPlayed = new Set(); recent = [];
    stillSeconds = QUESTION_STILL_TAIL_SECONDS[roundSource] ?? 0;
    // The initial speaking clip already contains the same writing action as
    // its silent derivative. Do not count it as newly available acting.
    if (roundSource === 'strict-question') lastNoteId = 'strict-listen-question-tail';
  }
  function observe(record) {
    if (!record || record.playbackId === lastPlaybackId) return;
    const item = itemOf(record.id);
    if (!item) return;
    lastPlaybackId = record.playbackId; lastId = item.id; playedAt.set(item.id, ++plays);
    history.push(item.id); if (history.length > 24) history.shift();
    recent.push(item.id); if (recent.length > 8) recent.shift();
    if (item.note) { notePlayed = true; lastNoteId = item.id; quietSeconds = 0; }
    else quietSeconds += item.durationSeconds;
    paused = item.kind === 'neutral';
    if (paused) stillSeconds += item.durationSeconds;
    else stillSeconds = item.stillEdgesSeconds[1];
    if (item.kind === 'gesture') gesturesPlayed.add(item.id);
  }
  // The next clip starts when the last observed one ends. A source frame shown
  // by that clip (or an earlier one) returns after the time between them.
  function repeatsRecentFrames(candidate) {
    const [start, end] = candidate.sourceRangeSeconds;
    for (let i = recent.length - 1, between = 0; i >= 0 && between < SAME_FRAMES_AFTER_SECONDS; i--) {
      const shown = itemOf(recent[i]), [from, to] = shown.sourceRangeSeconds;
      if (shown.sourceClipId === candidate.sourceClipId && from < end && start < to && to - start + between < SAME_FRAMES_AFTER_SECONDS) return true;
      between += shown.durationSeconds;
    }
    return false;
  }
  const leastRecent = (a, b) => (playedAt.get(a.id) || 0) - (playedAt.get(b.id) || 0);
  function next({ sourceClipId, remainingMs = Infinity, currentRemainingMs = 0 } = {}) {
    if (round < 0) reset(sourceClipId);
    if (!available.length) return null;
    const afterCurrentSeconds = (Math.max(0, remainingMs) - Math.max(0, currentRemainingMs)) / 1000;
    const fits = (item) => afterCurrentSeconds >= item.durationSeconds + .15;
    const settled = (item) => (paused || !pauses) && !repeatsRecentFrames(item) && stillSeconds + item.stillEdgesSeconds[0] >= STILL_BETWEEN_MOVES_SECONDS;
    const answering = (item) => item.sourceClipId !== roundSource;
    if (!notePlayed && quietSeconds >= QUIET_BEFORE_NOTE_SECONDS) {
      // Keep the two answers' notes different: wait for the other note to
      // settle rather than repeating the last one, unless it no longer fits.
      const notes = available.filter((item) => item.kind === 'note' && answering(item) && fits(item));
      const chosen = notes.find((item) => item.id !== lastNoteId) || notes[0];
      if (chosen && settled(chosen)) return chosen.id;
    }
    const gestures = available.filter((item) => item.kind === 'gesture' && answering(item) && fits(item) && settled(item)).sort(leastRecent);
    const gesture = gestures.find((item) => !gesturesPlayed.has(item.id));
    if (gesture) return gesture.id;
    if (stillSeconds >= LONGEST_STILL_SECONDS && gestures.length) return gestures[0].id;
    const neutral = available.filter((item) => item.kind === 'neutral' && !repeatsRecentFrames(item)).sort(leastRecent)[0];
    if (neutral) return neutral.id;
    // Old/reduced manifests must keep a real moving performance, never a fake
    // still or an absent file. Their one-clip repetition cannot be removed.
    return (available.find((item) => item.kind !== 'note' && item.id !== lastId)
      || available.find((item) => item.id !== lastNoteId && item.id !== lastId)
      || available.find((item) => item.id !== lastId) || available[0]).id;
  }
  function snapshot() {
    return Object.freeze({ round, roundSource, quietSeconds, stillSeconds, paused, notePlayed, gesturesPlayed: Object.freeze([...gesturesPlayed]), lastNoteId, lastId,
      history: Object.freeze([...history]), availableClipIds: Object.freeze(available.map(({ id }) => id)) });
  }
  return Object.freeze({ next, observe, reset, resetSession, snapshot });
}
