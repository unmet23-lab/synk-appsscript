/** 체험 기록 한 장 — what happened in the experience, written from the session data.
 * It lists events only. There is no score, grade, recommendation or fit judgement anywhere:
 * nobody has measured this record against real work, and before a job-placement registration
 * SYNK may not recommend a person to an employer (design 4-4, 4-10). It states only what the
 * page can confirm: which option was pressed and how the turn was answered — never what was
 * said. The learner types every free-text field and hands the sheet to an employer themselves.
 * Only when the learner presses 「내 계정에 남기기」 does the sheet (as keptRecord) go to their own SYNK
 * account; from there the learner alone may open a check address (docs/계정기록_설계.md). */
import { sceneSayIds, sceneWorkIds } from './session.mjs';
import { LANGUAGE_NAMES } from './job-schema.mjs';
import { RECORD_LIMITS, PRODUCED, CHOICE_HOW, choiceKey, keptDay, dropHidden } from './record-words.mjs';
import { RECORD_NOTICE, KEEPABLE_NOTICE } from './record-lines.mjs';

export { RECORD_LIMITS, CHOICE_HOW, choiceKey, keptDay };
export { RECORD_NOTICE, KEEPABLE_NOTICE, keptNotice, keptRecord, recordCells, recordLines } from './record-lines.mjs';

const VIEW = Object.freeze({ screen: '화면', quest: 'Quest' });
const SPEAK = Object.freeze({ voice: '음성', text: '글', mixed: '음성과 글' });
// A turn said on to a guest in the learner's own language (relay out). It is not Korean, so it never joins the Korean tallies.
const OWN = Object.freeze({ 'own-voice': '말함', 'own-text': '씀', example: '예시를 보고 전함' });
/** 「모국어로 말함」, or for a person who speaks one language 「영어로 말함」. */
const ownHow = (language, produced) => (produced === 'example' ? OWN.example : `${language ? `${LANGUAGE_NAMES[language] || language}로` : '모국어로'} ${OWN[produced]}`);
/** The learner's words as one line: runs of space become one, and hidden letters and direction marks go (they show nothing). */
const trim = (value, limit) => Array.from(dropHidden(String(value ?? '').replace(/\s+/gu, ' ')).replace(/ {2,}/gu, ' ').trim()).slice(0, limit).join('');
const ymd = (date, separator) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join(separator);

/** PW-YYYYMMDD-XXXXXX. Made on the device from the date and random bytes; it is a label for the
 * learner's own copy. A kept copy keeps the label in the learner's own account; a check address
 * uses its own separate code, never this label. */
export function recordSerial(date, randomBytes) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = Array.from(randomBytes || []).slice(0, 6);
  if (bytes.length !== 6 || bytes.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) throw new RangeError('기록 번호에는 무작위 바이트 6개가 필요해요.');
  return `PW-${ymd(date, '')}-${bytes.map((value) => alphabet[value % alphabet.length]).join('')}`;
}

/** films: whether this run could play any film. Without films nothing was heard, so the sheet does not count replays.
 * keepable: the page shows 「내 계정에 남기기」, so the sheet names that button in its promise. */
export function buildRecord(job, data, { name = '', reasons = {}, hard = '', decision = '', ladder = {}, view = 'screen', date = new Date(), serial, films = true, keepable = false } = {}) {
  if (!serial) throw new TypeError('기록 번호가 필요해요.');
  const done = job.scenes.filter((scene) => data.scenes?.[scene.id]?.done === true);
  const steps = new Map();
  for (const scene of job.scenes) for (const step of scene.steps) if (['say', 'report', 'relay', 'work'].includes(step.type)) steps.set(step.id, step);
  const outward = (id) => steps.get(id)?.type === 'relay' && steps.get(id).direction === 'out';
  const asked = done.flatMap((scene) => sceneSayIds(scene));
  const answered = asked.map((id) => ({ id, entry: data.says?.[id] })).filter(({ entry }) => entry);
  const entries = answered.filter(({ id }) => !outward(id));
  const languageOf = (id) => job.cast?.[steps.get(id)?.who]?.language || '';
  const ownEntries = answered.filter(({ id, entry }) => outward(id) && OWN[entry.produced]);
  const own = ownEntries.map(({ id, entry }) => `${steps.get(id).record} · ${ownHow(languageOf(id), entry.produced)}`);
  const ownForeign = ownEntries.some(({ id }) => languageOf(id));
  // A report sent with 「말하지 않고 보고하기」 is stored as example, but there is no example sentence in a report: it is its own tally.
  const isReport = (id) => steps.get(id)?.type === 'report';
  const count = (mode) => entries.filter(({ id, entry }) => entry.produced === mode && !(mode === 'example' && isReport(id))).length;
  const reported = entries.filter(({ id, entry }) => entry.produced === 'example' && isReport(id)).length;
  const direct = entries.filter(({ entry }) => entry.produced === 'voice' || entry.produced === 'text');
  const modes = new Set(direct.map(({ entry }) => entry.produced));
  const activeMs = done.reduce((sum, scene) => sum + (data.scenes[scene.id].activeMs || 0), 0);
  const how = (id) => (isReport(id) && data.says?.[id]?.produced === 'example' ? '고른 일만 보고함' : PRODUCED[data.says?.[id]?.produced] || '');
  const choices = job.closing.forks.flatMap((fork) => {
    const chosen = data.forks?.[fork.id], step = steps.get(fork.id);
    if (!chosen || !step || data.scenes?.[data.forkScene?.[fork.id]]?.done !== true) return [];
    // The option's own words, as pressed. A report states only whether the key event was in it.
    const text = step.type === 'report' ? step.record[chosen] : step.options.find((option) => option.id === chosen)?.label;
    return text ? [{ scene: fork.scene, text, how: how(fork.id), reason: trim(reasons[fork.id], RECORD_LIMITS.reason) }] : [];
  });
  const turns = entries.filter(({ id, entry }) => ['say', 'relay'].includes(steps.get(id)?.type) && !steps.get(id).options && PRODUCED[entry.produced]).map(({ id }) => `${steps.get(id).record} · ${how(id)}`);
  // Tools of the job the learner handled: what was done, never whether it was right.
  const tools = done.flatMap((scene) => sceneWorkIds(scene)).filter((id) => data.works?.[id]).map((id) => steps.get(id).record);
  const decisionLabel = job.closing.reflection.decisions.find((item) => item.id === decision)?.label || '';
  return {
    job: { id: job.id, title: job.title, role: job.role, edition: job.edition },
    serial, issuedAt: ymd(date, '-'),
    name: trim(name, RECORD_LIMITS.name),
    view: VIEW[view] || VIEW.screen,
    speak: modes.size === 2 ? SPEAK.mixed : modes.has('voice') ? SPEAK.voice : modes.has('text') ? SPEAK.text : '',
    // A scene left open counts its time, so a sheet tells at most ten hours; the counts stop at 9999 the same way.
    completed: { scenes: done.length, of: job.scenes.length, minutes: Math.min(RECORD_LIMITS.minutes, activeMs > 0 ? Math.max(1, Math.round(activeMs / 60000)) : 0), replayedScenes: done.filter((scene) => (data.scenes[scene.id].finishes ?? 1) > 1).length },
    korean: { voice: count('voice'), text: count('text'), example: count('example'), reported, unaided: direct.filter(({ entry }) => !entry.helped).length, replays: films ? Math.min(RECORD_LIMITS.count, data.counts?.replays || 0) : null, hints: Math.min(RECORD_LIMITS.count, data.counts?.hints || 0), turns },
    choices, tools, own, ownForeign,
    reflection: { hard: trim(hard, RECORD_LIMITS.hard), decision: decisionLabel },
    ladder: job.closing.ladder.items.map((item) => ({ label: item.label, value: trim(ladder[item.id], RECORD_LIMITS.ladder) })).filter((item) => item.value),
    notice: [...(keepable ? KEEPABLE_NOTICE : RECORD_NOTICE), ...(job.reviewNote ? [job.reviewNote] : [])],
  };
}

/** Every fixed sentence buildRecord can copy from this job's table into a record, and the most of each kind.
 * The server takes a kept record only when its fixed places hold these sentences (design 4-10: nothing written
 * by anyone else may appear under SYNK's name). Mirrors buildRecord; the tests hold the two together. */
export function recordPhrases(job) {
  const steps = job.scenes.flatMap((scene) => scene.steps);
  const outward = (step) => step.type === 'relay' && step.direction === 'out';
  const languageOf = (step) => job.cast?.[step.who]?.language || '';
  const turns = steps.filter((step) => ['say', 'relay'].includes(step.type) && !step.options && !outward(step) && step.record)
    .flatMap((step) => Object.values(PRODUCED).map((how) => `${step.record} · ${how}`));
  const own = steps.filter((step) => outward(step) && step.record)
    .flatMap((step) => Object.keys(OWN).map((produced) => `${step.record} · ${ownHow(languageOf(step), produced)}`));
  const tools = steps.filter((step) => step.type === 'work' && step.record).map((step) => step.record);
  const choices = job.closing.forks.flatMap((fork) => steps.filter((step) => step.id === fork.id).flatMap((step) => (step.type === 'report'
    ? Object.values(step.record || {}) : (step.options || []).map((option) => option.label)).filter(Boolean).map((text) => choiceKey(fork.scene, text))));
  const unique = (list) => [...new Set(list)];
  return {
    title: [job.title], role: [job.role], scenes: [job.scenes.length],
    asks: job.scenes.reduce((sum, scene) => sum + sceneSayIds(scene).length, 0),
    works: job.scenes.reduce((sum, scene) => sum + sceneWorkIds(scene).length, 0),
    forks: job.closing.forks.length,
    turns: unique(turns), own: unique(own), tools: unique(tools), choices: unique(choices),
    decisions: unique(job.closing.reflection.decisions.map((item) => item.label)),
    ladder: unique(job.closing.ladder.items.map((item) => item.label)),
    reviewNote: [job.reviewNote || ''],
  };
}
