/** The few fixed words and limits that both the record sheet (record.mjs) and the server's check of a kept
 * record (record-shape.mjs) need. It imports nothing, so the server bundle carries only this file, the shape
 * check and the phrase table, never the experience engine (docs/계정기록_설계.md 2판 8절). */

/** Free-text limits the learner types into, in characters; the longest time a sheet tells, in minutes; the largest replay or hint count. */
export const RECORD_LIMITS = Object.freeze({ name: 40, reason: 80, hard: 300, ladder: 60, minutes: 600, count: 9999 });
/** How a Korean turn was answered. */
export const PRODUCED = Object.freeze({ voice: '말로 답함', text: '글로 답함', example: '예시 문장을 고름' });
/** How a choice can be told on the sheet: nothing, one of the three ways of answering, or a report sent by its picks only. */
export const CHOICE_HOW = Object.freeze(['', ...Object.values(PRODUCED), '고른 일만 보고함']);
/** One choice in the phrase table: the scene name and the words pressed, kept apart. */
export const choiceKey = (scene, text) => JSON.stringify([scene, text]);
/** YYYY-MM-DD of a kept time, read in Korea (the service's calendar), so the sheet and the check page say the same day. */
export function keptDay(keptAt) {
  const time = Date.parse(keptAt);
  if (!Number.isFinite(time)) throw new RangeError('남긴 때를 읽지 못했어요.');
  return new Date(time + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
/** Control letters, the direction marks that could turn a sentence around on a check page (every Bidi_Control
 * letter, the Arabic letter mark included), and half of a broken letter pair, which the database cannot store.
 * A sheet never holds them: the record drops them from the learner's words (a name pasted with a right-to-left
 * mark still reads the same), and the server refuses a record that has them. */
export const HIDDEN = /[\u0000-\u001f\u007f-\u009f\p{Bidi_Control}\p{Cs}]/u;
export const dropHidden = (text) => text.replace(new RegExp(HIDDEN.source, 'gu'), '');
