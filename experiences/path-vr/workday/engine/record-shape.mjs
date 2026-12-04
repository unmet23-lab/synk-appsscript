/** 계정에 남기는 일터 체험 기록의 꼴(docs/계정기록_설계.md 5절).
 * The workday page (handoff), the PATH app (reading the handoff and the account list) and the synk-path server
 * share this file. The page and the app check the shape only. The server also checks every fixed place against
 * the phrase table (record-phrases.mjs), so nothing but SYNK's own job sentences appears under SYNK's name on a
 * check page; the learner's own words are the four free fields (name, reasons, hard, ladder values). */
import { RECORD_LIMITS, CHOICE_HOW, choiceKey, keptDay, HIDDEN } from './record-words.mjs';

export const WORKDAY_RESOURCE = 'path-workday';
export const WORKDAY_VERSION = 1;
export const WORKDAY_CONSENT_VERSION = 1;
/** Twenty records, each at most 32KB. The document holds twenty records at that limit with 1KB each for its number,
 * time and mark, so whatever a record holds, the count is the only limit a learner meets. */
export const KEEP_LIMITS = Object.freeze({ records: 20, recordBytes: 32 * 1024, docBytes: 20 * 33 * 1024 });
export const SHARE_DAYS = Object.freeze([7, 30, 90]);
export const CONSENT_AGES = Object.freeze(['adult', 'teen']);
export const CONSENT_LANGS = Object.freeze(['ko', 'en']);
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** A check-address code: 12 letters of the 32 above (60 bits). */
export const SHARE_CODE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;
export const RECORD_ID = /^PW-[0-9]{8}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;
/** A kept record's mark: 16 random bytes the server gives each keep and stores with it (design 5절). A number can be
 * kept again after it is removed, so the number alone does not name one keep; the mark does, whatever the clock did. */
export const KEPT_REF = /^[0-9a-f]{32}$/;
/** The same-tab note the workday page leaves for the PATH app (design 3절). */
export const HANDOFF_KEY = 'synk-path-workday-handoff-v1';
export const HANDOFF_MS = 60 * 60 * 1000;

const VIEWS = ['화면', 'Quest'];
const SPEAKS = ['', '음성', '글', '음성과 글'];
const RECORD_KEYS = ['job', 'serial', 'issuedAt', 'name', 'view', 'speak', 'completed', 'korean', 'choices', 'tools', 'own', 'ownForeign', 'reflection', 'ladder', 'reviewNote'];

const fail = (code = 'WORKDAY_RECORD_INVALID') => { throw Object.assign(new Error(code), { code }); };
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const int = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const length = (value) => Array.from(value).length;
/** A fixed sentence: one line, no hidden letters, bounded. */
const line = (value, max) => typeof value === 'string' && value.length > 0 && length(value) <= max && !HIDDEN.test(value) && value === value.trim();
/** Words the learner typed, as buildRecord trims them: single spaces, no hidden letters, possibly empty.
 * The cut at the limit may leave one space at the end, so only the start must be bare. */
const free = (value, max) => typeof value === 'string' && length(value) <= max && !HIDDEN.test(value) && value === value.replace(/\s+/gu, ' ') && !value.startsWith(' ');
const fixed = (value, allowed) => line(value, 300) && (!allowed || allowed.includes(value));
const list = (value, max, each) => Array.isArray(value) && value.length <= max && value.every(each);
// Days and times must be on the calendar: 2026-02-30 is refused, not read as March 2nd, and 2026-13-01 is refused, not thrown.
const isDay = (value) => typeof value === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const isStamp = (value) => typeof value === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);
const jsonByteLength = (value) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

/**
 * A kept record (keptRecord of buildRecord). Without phrases it checks the shape and the limits only;
 * with phrases (the server, at the moment of keeping) every fixed place must hold that job's sentences.
 * Returns a copy in a fixed key order, so two copies of the same record compare equal as JSON.
 */
export function validateKeptRecord(raw, phrases = null) {
  if (!exact(raw, RECORD_KEYS)) fail();
  const { job, completed: c, korean: k, reflection: f } = raw;
  // Ids are strings first: a pattern test would read ['care-home'] as 'care-home' and keep the array.
  if (!exact(job, ['id', 'title', 'role', 'edition']) || typeof job.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(job.id) || !line(job.title, 80) || !line(job.role, 80) || !line(job.edition, 40)) fail();
  const editions = phrases && Object.hasOwn(phrases, job.id) ? phrases[job.id] : null;
  const table = editions && Object.hasOwn(editions, job.edition) ? editions[job.edition] : null;
  if (phrases && !table) fail();
  if (table && (!table.title.includes(job.title) || !table.role.includes(job.role))) fail();
  if (typeof raw.serial !== 'string' || !RECORD_ID.test(raw.serial) || !isDay(raw.issuedAt) || !free(raw.name, RECORD_LIMITS.name) || !VIEWS.includes(raw.view) || !SPEAKS.includes(raw.speak)) fail();
  if (!exact(c, ['scenes', 'of', 'minutes', 'replayedScenes']) || !int(c.of, 1, 50) || !int(c.scenes, 0, c.of) || !int(c.minutes, 0, RECORD_LIMITS.minutes) || !int(c.replayedScenes, 0, c.scenes)) fail();
  if (table && !table.scenes.includes(c.of)) fail();
  const asks = table ? table.asks : 200;
  if (!exact(k, ['voice', 'text', 'example', 'reported', 'unaided', 'replays', 'hints', 'turns'])) fail();
  if (!['voice', 'text', 'example', 'reported'].every((key) => int(k[key], 0, asks)) || k.voice + k.text + k.example + k.reported > asks) fail();
  if (!int(k.unaided, 0, k.voice + k.text) || !(k.replays === null || int(k.replays, 0, RECORD_LIMITS.count)) || !int(k.hints, 0, RECORD_LIMITS.count)) fail();
  if (!list(k.turns, asks, (turn) => fixed(turn, table?.turns))) fail();
  const choice = (item) => exact(item, ['scene', 'text', 'how', 'reason']) && line(item.scene, 80) && line(item.text, 300) && CHOICE_HOW.includes(item.how)
    && free(item.reason, RECORD_LIMITS.reason) && (!table || table.choices.includes(choiceKey(item.scene, item.text)));
  if (!list(raw.choices, table ? table.forks : 50, choice)) fail();
  if (!list(raw.tools, table ? table.works : 200, (tool) => fixed(tool, table?.tools))) fail();
  if (!list(raw.own, asks, (item) => fixed(item, table?.own)) || typeof raw.ownForeign !== 'boolean') fail();
  if (!exact(f, ['hard', 'decision']) || !free(f.hard, RECORD_LIMITS.hard) || !(f.decision === '' || fixed(f.decision, table?.decisions))) fail();
  const rung = (item) => exact(item, ['label', 'value']) && fixed(item.label, table?.ladder) && item.value !== '' && free(item.value, RECORD_LIMITS.ladder);
  if (!list(raw.ladder, table ? table.ladder.length : 20, rung) || new Set(raw.ladder.map((item) => item.label)).size !== raw.ladder.length) fail();
  if (!(raw.reviewNote === '' || line(raw.reviewNote, 400)) || (table && !table.reviewNote.includes(raw.reviewNote))) fail();
  const out = {
    job: { id: job.id, title: job.title, role: job.role, edition: job.edition },
    serial: raw.serial, issuedAt: raw.issuedAt, name: raw.name, view: raw.view, speak: raw.speak,
    completed: { scenes: c.scenes, of: c.of, minutes: c.minutes, replayedScenes: c.replayedScenes },
    korean: { voice: k.voice, text: k.text, example: k.example, reported: k.reported, unaided: k.unaided, replays: k.replays, hints: k.hints, turns: [...k.turns] },
    choices: raw.choices.map((item) => ({ scene: item.scene, text: item.text, how: item.how, reason: item.reason })),
    tools: [...raw.tools], own: [...raw.own], ownForeign: raw.ownForeign,
    reflection: { hard: f.hard, decision: f.decision },
    ladder: raw.ladder.map((item) => ({ label: item.label, value: item.value })),
    reviewNote: raw.reviewNote,
  };
  if (jsonByteLength(out) > KEEP_LIMITS.recordBytes) fail('PAYLOAD_TOO_LARGE');
  return out;
}

export const sameRecord = (a, b) => JSON.stringify(validateKeptRecord(a)) === JSON.stringify(validateKeptRecord(b));

/** The consent a keep request carries the first time: the server adds the time. Under 14 has no value here. */
export function validateKeepConsent(raw) {
  if (!exact(raw, ['v', 'age', 'guardian', 'lang']) || raw.v !== WORKDAY_CONSENT_VERSION || !CONSENT_AGES.includes(raw.age)
    || raw.guardian !== (raw.age === 'teen') || !CONSENT_LANGS.includes(raw.lang)) fail('WORKDAY_CONSENT_INVALID');
  return { v: raw.v, age: raw.age, guardian: raw.guardian, lang: raw.lang };
}

/** The account document as the server wrote it. Read by shape only, never against today's job tables,
 * so a record kept before a job's text changed still reads (Fable D3). */
export function readWorkdayDocument(raw) {
  if (raw === null || raw === undefined) return null;
  const bad = () => fail('WORKDAY_DOCUMENT_INVALID');
  if (!exact(raw, ['v', 'consent', 'records']) || raw.v !== WORKDAY_VERSION) bad();
  const c = raw.consent;
  if (!exact(c, ['v', 'at', 'age', 'guardian', 'lang']) || !int(c.v, 1, WORKDAY_CONSENT_VERSION) || !isStamp(c.at) || !CONSENT_AGES.includes(c.age)
    || c.guardian !== (c.age === 'teen') || !CONSENT_LANGS.includes(c.lang)) bad();
  if (!Array.isArray(raw.records) || raw.records.length > KEEP_LIMITS.records) bad();
  const seen = new Set(), marks = new Set();
  const records = raw.records.map((entry) => {
    if (!exact(entry, ['id', 'keptAt', 'ref', 'record']) || !isStamp(entry.keptAt) || seen.has(entry.id)) bad();
    if (typeof entry.ref !== 'string' || !KEPT_REF.test(entry.ref) || marks.has(entry.ref)) bad();
    let record;
    try { record = validateKeptRecord(entry.record); } catch { bad(); }
    if (record.serial !== entry.id) bad();
    seen.add(entry.id); marks.add(entry.ref);
    return { id: entry.id, keptAt: entry.keptAt, ref: entry.ref, record };
  });
  const doc = { v: raw.v, consent: { v: c.v, at: c.at, age: c.age, guardian: c.guardian, lang: c.lang }, records };
  if (jsonByteLength(doc) > KEEP_LIMITS.docBytes) bad();
  return doc;
}

/** A 12-letter check code from 12 random bytes (32 divides 256, so every letter is as likely). */
export function shareCode(randomBytes) {
  const list = Array.from(randomBytes || []).slice(0, 12);
  if (list.length !== 12 || list.some((value) => !int(value, 0, 255))) throw new RangeError('확인 코드에는 무작위 바이트 12개가 필요해요.');
  return list.map((value) => ALPHABET[value % 32]).join('');
}
/** A keep's mark (KEPT_REF) from 16 random bytes. */
export function keptRef(randomBytes) {
  const list = Array.from(randomBytes || []).slice(0, 16);
  if (list.length !== 16 || list.some((value) => !int(value, 0, 255))) throw new RangeError('기록 표식에는 무작위 바이트 16개가 필요해요.');
  return list.map((value) => value.toString(16).padStart(2, '0')).join('');
}
/** A new record number for 「새 기록으로 남기기」, dated the day it is kept (Korean calendar, like keptDay). */
export function keptSerial(keptAt, randomBytes) {
  const list = Array.from(randomBytes || []).slice(0, 6);
  if (list.length !== 6 || list.some((value) => !int(value, 0, 255))) throw new RangeError('기록 번호에는 무작위 바이트 6개가 필요해요.');
  return `PW-${keptDay(keptAt).replaceAll('-', '')}-${list.map((value) => ALPHABET[value % 32]).join('')}`;
}

const FORM_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const formMap = (value, limit) => plain(value) && Object.keys(value).length <= 20 && Object.entries(value).every(([key, text]) => FORM_ID.test(key) && typeof text === 'string' && length(text) <= limit);
/** The closing form's own words by field id, carried so 「남기지 않고 돌아가기」 can put them back (Fable D6). */
export function validateHandoffForm(raw) {
  if (!exact(raw, ['name', 'hard', 'decision', 'reasons', 'ladder']) || typeof raw.name !== 'string' || length(raw.name) > RECORD_LIMITS.name * 4
    || typeof raw.hard !== 'string' || length(raw.hard) > RECORD_LIMITS.hard * 4 || typeof raw.decision !== 'string' || !(raw.decision === '' || FORM_ID.test(raw.decision))
    || !formMap(raw.reasons, RECORD_LIMITS.reason * 4) || !formMap(raw.ladder, RECORD_LIMITS.ladder * 4)) fail('WORKDAY_HANDOFF_INVALID');
  return { name: raw.name, hard: raw.hard, decision: raw.decision, reasons: { ...raw.reasons }, ladder: { ...raw.ladder } };
}
export function makeHandoff({ record, form }, now = Date.now()) {
  const kept = validateKeptRecord(record);
  return { v: 1, at: now, job: kept.job.id, record: kept, form: validateHandoffForm(form) };
}
/** Reads the same-tab note. ok: usable now; expired: too old (the app says so and links back to the job); null: none or broken. */
export function readHandoff(text, now = Date.now()) {
  if (typeof text !== 'string' || !text) return null;
  let raw;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!exact(raw, ['v', 'at', 'job', 'record', 'form']) || raw.v !== 1 || !Number.isFinite(raw.at) || typeof raw.job !== 'string' || !FORM_ID.test(raw.job)) return null;
  const age = now - raw.at;
  if (!(age >= 0 && age <= HANDOFF_MS)) return { state: 'expired', job: raw.job };
  try {
    const record = validateKeptRecord(raw.record);
    if (record.job.id !== raw.job) return null;
    return { state: 'ok', job: raw.job, at: raw.at, record, form: validateHandoffForm(raw.form) };
  } catch { return null; }
}
