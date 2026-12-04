/** 「내 계정에 남기기」의 일터 체험 쪽 절반(docs/계정기록_설계.md 3절).
 * The workday pages never sign anyone in and never send a record. They ask one public question (is keeping open?),
 * leave the sheet in this tab's own note, and the PATH app does the rest after the learner signs in and agrees. */
import { HANDOFF_KEY, makeHandoff, readHandoff } from './record-shape.mjs';

export const WORKDAY_API = 'https://qiwxeddwwnzkwalpsuty.supabase.co/functions/v1/synk-path';
export const PATH_APP = '/path/app/';

let asked = null;
/** Whether records can be kept now. Nothing about the learner is in the request; no answer means no. */
export function keepOpen(fetchImpl = globalThis.fetch) {
  asked ||= fetchImpl(`${WORKDAY_API}?action=workday_status`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then((response) => (response.ok ? response.json() : null))
    .then((body) => body?.ok === true && body.enabled === true)
    .catch(() => { asked = null; return false; });
  return asked;
}

const drop = () => { try { sessionStorage.removeItem(HANDOFF_KEY); } catch { /* nothing was kept */ } };
/** This tab's note. One that no longer counts (past its hour, or unreadable) is taken away as soon as anyone looks. */
function look() {
  let left = null;
  try { left = readHandoff(sessionStorage.getItem(HANDOFF_KEY)); } catch { /* the same */ }
  if (left?.state !== 'ok') drop();
  return left;
}
/** Leaves the sheet for the PATH app. false: this window cannot hold it (private mode), so nothing was left. */
export function leaveForAccount({ record, form }) {
  try { sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(makeHandoff({ record, form }))); return true; } catch { return false; }
}
/** Takes this job's note away. Another job's note stays: its learner may still be on the way to keeping it. */
export function dropHandoff(jobId) {
  const left = look();
  if (left?.state === 'ok' && left.job === jobId) drop();
}
/** The closing words of this job, when the learner came back without keeping. Reading takes the note away. */
export function takeBack(jobId) {
  const left = look();
  if (left?.state !== 'ok' || left.job !== jobId) return null;
  drop();
  return { form: left.form, serial: left.record.serial };
}
