// 일터 체험 기록을 계정에 남기는 꼴(docs/계정기록_설계.md): 문장 표, 꼴 검사, 넘김 칸, 계정 판 안내.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createWorkdaySession } from '../workday/engine/session.mjs';
import { buildRecord, recordLines, keptRecord, recordPhrases, keptNotice, keptDay, RECORD_NOTICE, choiceKey } from '../workday/engine/record.mjs';
import { RECORD_PHRASES } from '../workday/engine/record-phrases.mjs';
import { validateKeptRecord, sameRecord, validateKeepConsent, readWorkdayDocument, shareCode, keptSerial, keptRef, makeHandoff, readHandoff,
  HANDOFF_MS, KEEP_LIMITS, SHARE_CODE, RECORD_ID, KEPT_REF } from '../workday/engine/record-shape.mjs';
import { mergePhrases, catalogueJobs, phrasesSource } from '../../../tools/path-workday-phrases.mjs';
import { workdayPage } from '../../../tools/package-path-workday.mjs';
import { SAMPLE_RECORD } from '../workday/sample-record.mjs';
import { recordCells } from '../workday/engine/record-lines.mjs';
import { paperHtml } from '../workday/engine/record-paper.mjs';

const WORKDAY = fileURLToPath(new URL('../workday/', import.meta.url));
const index = JSON.parse(await readFile(path.join(WORKDAY, 'jobs/index.json'), 'utf8'));
const jobs = await catalogueJobs();
const careHome = jobs.find((job) => job.id === 'care-home');

/** Plays every scene to its end. pick(id, options, attempt) chooses; a tool pick off the mark is tried again with the next option. */
function playAll(session, job, { mode = 'text', last = false } = {}) {
  const tries = new Map();
  const pick = (id, options) => { const n = tries.get(id) || 0; tries.set(id, n + 1); return options[(last ? options.length - 1 - n : n) % options.length + (last && n > options.length - 1 ? options.length : 0)] ?? options[0]; };
  for (const scene of job.scenes) {
    let state = session.startScene(scene.id);
    for (let guard = 0; guard < 400 && state.phase !== 'scene-end'; guard++) {
      if (state.phase === 'line' || state.phase === 'note') state = session.advance();
      else if (state.phase === 'tour') state = session.finishTour();
      else if (state.phase === 'say' && state.say.kind === 'work') state = session.choose(pick(state.say.id, state.say.options.map((option) => option.id)));
      else if (state.phase === 'say') {
        if (state.say.kind === 'fork') session.choose(pick(state.say.id, state.say.options.map((option) => option.id)));
        if (state.say.kind === 'report') for (const item of (last ? state.say.items : state.say.items.slice(0, 1))) session.toggleItem(item.id);
        const before = JSON.stringify(session.serialize());
        for (const how of [mode, 'text', 'own-text', 'own-voice', 'example']) {
          state = session.submitSay({ mode: how, text: '네, 알겠습니다.' });
          if (state.phase !== 'say' || JSON.stringify(session.serialize()) !== before) break;
        }
      } else throw new Error(`${job.id} ${scene.id}: unexpected phase ${state.phase}`);
    }
    assert.equal(state.phase, 'scene-end', `${job.id} ${scene.id} reaches its end`);
  }
  return session.serialize();
}
const serial = 'PW-20261204-K7M2QX';
const fullRecord = (job, options = {}) => {
  const data = playAll(createWorkdaySession(job), job, options);
  const reasons = Object.fromEntries(job.closing.forks.map((fork) => [fork.id, '어르신이 피곤해 보이셨다']));
  const ladder = Object.fromEntries(job.closing.ladder.items.map((item) => [item.id, 'TOPIK 3급, 2026년 10월']));
  return buildRecord(job, data, { name: '바트 에르덴', reasons, hard: '밤 근무가 힘들 것 같아요.', decision: job.closing.reflection.decisions[0].id, ladder, view: 'screen', date: new Date(2026, 11, 4), serial });
};

test('every job, played to its end in several ways, gives a kept record the server takes', () => {
  assert.deepEqual(jobs.map((job) => job.id), index.jobs.map((entry) => entry.id));
  for (const job of jobs) for (const options of [{ mode: 'text' }, { mode: 'voice', last: true }, { mode: 'example' }]) {
    const kept = keptRecord(fullRecord(job, options));
    assert.equal(kept.reviewNote, job.reviewNote || '', `${job.id}: the review note stays as its own field`);
    assert.equal(kept.notice, undefined);
    const checked = validateKeptRecord(kept, RECORD_PHRASES);
    assert.deepEqual(checked, validateKeptRecord(kept), `${job.id}: the same copy with or without the table`);
    assert.ok(checked.choices.length > 0, `${job.id}: the run made choices`);
    assert.ok(sameRecord(kept, JSON.parse(JSON.stringify(kept))));
  }
});

test('the phrase table holds every sentence of today\'s job tables, and the tool would not change it', () => {
  assert.deepEqual(mergePhrases(RECORD_PHRASES, jobs), JSON.parse(JSON.stringify(RECORD_PHRASES)));
  for (const job of jobs) {
    const table = RECORD_PHRASES[job.id][job.edition], now = recordPhrases(job);
    for (const key of ['turns', 'own', 'tools', 'choices', 'decisions', 'ladder']) for (const phrase of now[key]) assert.ok(table[key].includes(phrase), `${job.id} ${key}: ${phrase}`);
  }
});

test('merging keeps old sentences when a job\'s text changes in the same edition', () => {
  const changed = structuredClone(careHome);
  changed.closing.reflection.decisions[0].label = '조금 더 해 보고 싶다';
  changed.title = '요양보호사의 하루(고친 판)';
  const merged = mergePhrases(RECORD_PHRASES, [changed]);
  const table = merged['care-home'][careHome.edition];
  assert.ok(table.decisions.includes(careHome.closing.reflection.decisions[0].label), 'the old label stays');
  assert.ok(table.decisions.includes('조금 더 해 보고 싶다'), 'the new label joins');
  assert.deepEqual(table.title, [careHome.title, '요양보호사의 하루(고친 판)']);
  // A record kept before the change still passes against the merged table.
  const kept = keptRecord(fullRecord(careHome));
  validateKeptRecord(kept, merged);
  assert.match(phrasesSource(merged), /^\/\/ Generated by tools\/path-workday-phrases\.mjs/);
});

test('a fixed place holding words that are not the job\'s own is refused with the table, and the free places stay free', () => {
  const base = keptRecord(fullRecord(careHome));
  const refused = (change, why) => {
    const record = structuredClone(base); change(record);
    assert.throws(() => validateKeptRecord(record, RECORD_PHRASES), (error) => error.code === 'WORKDAY_RECORD_INVALID', why);
  };
  refused((r) => { r.choices[0].text = 'SYNK 추천 인재'; }, 'a choice that was never an option');
  refused((r) => { r.choices[0].scene = '면접 통과'; }, 'a scene name the job does not have');
  refused((r) => { r.korean.turns.push('한국어 원어민 수준 · 말로 답함'); }, 'a turn that is not a step');
  refused((r) => { r.tools.push('채용 적합 판정 완료'); }, 'a tool the job does not have');
  refused((r) => { r.reflection.decision = '바로 채용 가능'; }, 'a decision that is not offered');
  refused((r) => { r.ladder.push({ label: 'SYNK 인증 등급', value: 'A' }); }, 'a ladder rung the job does not ask');
  refused((r) => { r.job.title = '삼성전자 인턴의 하루'; }, 'another job name');
  refused((r) => { r.job.edition = '표준판 9.9'; }, 'an edition the table does not know');
  refused((r) => { r.job.edition = 'constructor'; }, 'a word every plain object answers to is not an edition');
  refused((r) => { r.job.id = 'constructor'; r.job.edition = 'prototype'; }, 'nor a job');
  refused((r) => { r.completed.of = 9; r.completed.scenes = 9; }, 'a scene count the job does not have');
  refused((r) => { r.korean.voice = 500; }, 'more answers than the job asks');
  refused((r) => { r.reviewNote = '현장 전문가가 검토했습니다.'; }, 'a review note that is not the job\'s');
  refused((r) => { r.reviewNote = ''; }, 'the review note may not be dropped');
  // Shape checks hold with or without the table.
  const broken = (change, why) => {
    const record = structuredClone(base); change(record);
    assert.throws(() => validateKeptRecord(record), (error) => error.code === 'WORKDAY_RECORD_INVALID', why);
  };
  broken((r) => { r.score = 90; }, 'an extra field');
  broken((r) => { r.name = '바트\n에르덴'; }, 'a line break in a free field');
  broken((r) => { r.name = '가'.repeat(41); }, 'a name over its limit');
  broken((r) => { r.reflection.hard = 'a\u202eb'; }, 'a direction mark');
  broken((r) => { r.name = '\u0633\u0627\u0631\u0629\u061c \u0639\u0644\u064a'; }, 'the Arabic letter mark');
  broken((r) => { r.reflection.hard = '\ud83d \uc5b4\ub824\uc6e0\uc5b4\uc694'; }, 'half of a broken letter pair, which the database cannot store');
  broken((r) => { r.choices[0].reason = '\udc00'; }, 'a lone low half');
  broken((r) => { r.ladder.push({ ...r.ladder[0] }); }, 'the same rung twice');
  broken((r) => { r.serial = 'PW-2026-0001'; }, 'a malformed record number');
  broken((r) => { r.serial = [r.serial]; }, 'a record number wrapped in a list');
  broken((r) => { r.job.id = [r.job.id]; }, 'a job id wrapped in a list');
  broken((r) => { r.issuedAt = '2026-02-30'; }, 'a day that does not exist');
  broken((r) => { r.korean.unaided = r.korean.voice + r.korean.text + 1; }, 'more unaided answers than direct ones');
  // Free words are the learner's: any text within its limit passes.
  const own = structuredClone(base);
  own.name = 'Бат-Эрдэнэ'; own.reflection.hard = '밤 근무 '.repeat(30).slice(0, 300); own.choices[0].reason = '어르신이 놀라실까 봐';
  validateKeptRecord(own, RECORD_PHRASES);
});

test('a kept sheet says where it is now, and the device sheet still says it stays on the device', () => {
  // Until the keep button is on the page, the device sheet keeps its plain promise.
  assert.equal(RECORD_NOTICE[1], '본인이 자기 기기에서 만들었습니다. SYNK는 이 기록을 받거나 보관하지 않고, 고용주에게 보내지 않습니다.');
  const record = fullRecord(careHome), kept = keptRecord(record);
  const device = recordLines(record);
  assert.match(device.serial, /^기록 번호\(본인 기기에서 만듦\) PW-/);
  assert.deepEqual(device.notice, [...RECORD_NOTICE, careHome.reviewNote]);
  // The same sheet shown before it is kept, when its notice has already come off, still says it is on the device.
  assert.deepEqual(recordLines(kept).notice, device.notice);
  const keptAt = '2026-12-04T15:30:00.000Z'; // 12-05 00:30 in Korea
  assert.equal(keptDay(keptAt), '2026-12-05');
  const lines = recordLines(kept, { keptAt });
  assert.equal(lines.serial, `기록 번호 ${serial}`);
  assert.deepEqual(lines.notice, [...keptNotice(keptAt), careHome.reviewNote]);
  assert.match(lines.notice[1], /2026-12-05 SYNK 계정에 남긴 기록입니다/);
  assert.ok(lines.meta.includes('계정에 남긴 날 2026-12-05'));
  assert.deepEqual(lines.sections, device.sections, 'the rows are the same sheet');
  for (const text of [...lines.notice, ...lines.meta]) assert.doesNotMatch(text, /추천|적합|점수|등급|합격/);
});

test('the consent of a keep has two ages and a guardian for a teen; under fourteen has no value', () => {
  assert.deepEqual(validateKeepConsent({ v: 1, age: 'adult', guardian: false, lang: 'ko' }), { v: 1, age: 'adult', guardian: false, lang: 'ko' });
  validateKeepConsent({ v: 1, age: 'teen', guardian: true, lang: 'en' });
  for (const bad of [{ v: 1, age: 'teen', guardian: false, lang: 'ko' }, { v: 1, age: 'adult', guardian: true, lang: 'ko' }, { v: 1, age: 'under14', guardian: true, lang: 'ko' },
    { v: 1, age: 'child', guardian: false, lang: 'ko' }, { v: 2, age: 'adult', guardian: false, lang: 'ko' }, { v: 1, age: 'adult', guardian: false, lang: 'mn' },
    { v: 1, age: 'adult', guardian: false, lang: 'ko', at: '2026-12-04T00:00:00Z' }]) {
    assert.throws(() => validateKeepConsent(bad), (error) => error.code === 'WORKDAY_CONSENT_INVALID', JSON.stringify(bad));
  }
});

test('the account document reads by shape only, so a record survives a job table that changed', () => {
  const kept = validateKeptRecord(keptRecord(fullRecord(careHome)));
  const ref = keptRef(Uint8Array.from({ length: 16 }, (_, i) => i * 17));
  const doc = { v: 1, consent: { v: 1, at: '2026-12-04T01:00:00.000Z', age: 'adult', guardian: false, lang: 'ko' }, records: [{ id: serial, keptAt: '2026-12-04T01:00:00.000Z', ref, record: kept }] };
  assert.deepEqual(readWorkdayDocument(doc), doc);
  // The reader rebuilds each entry in one key order, whatever order the database hands back.
  const shuffled = { records: [{ record: kept, ref, keptAt: doc.records[0].keptAt, id: serial }], consent: doc.consent, v: 1 };
  assert.equal(JSON.stringify(readWorkdayDocument(shuffled)), JSON.stringify(doc));
  assert.equal(readWorkdayDocument(null), null);
  // A sentence no longer in today's table still reads: the table is not consulted.
  const old = structuredClone(doc); old.records[0].record.choices[0].text = '옛 판의 고른 말';
  assert.equal(readWorkdayDocument(old).records[0].record.choices[0].text, '옛 판의 고른 말');
  const invalid = (change) => { const value = structuredClone(doc); change(value); assert.throws(() => readWorkdayDocument(value), (error) => error.code === 'WORKDAY_DOCUMENT_INVALID'); };
  invalid((d) => { d.records.push(structuredClone(d.records[0])); });
  invalid((d) => { d.records[0].id = 'PW-20261204-AAAAAA'; });
  invalid((d) => { d.records[0].keptAt = '어제'; });
  invalid((d) => { d.records[0].keptAt = '2026-02-30T01:00:00.000Z'; });
  invalid((d) => { d.consent.at = '2026-12-04T24:00:00Z'; });
  invalid((d) => { d.consent.guardian = true; });
  invalid((d) => { d.records = Array.from({ length: KEEP_LIMITS.records + 1 }, (_, i) => ({ ...d.records[0], id: `PW-20261204-${'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[i]}AAAAA`, ref: String(i).padStart(32, '0'), record: { ...d.records[0].record, serial: `PW-20261204-${'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[i]}AAAAA` } })); });
  // Every keep carries its own mark: none, one of another shape, or two records sharing one is a broken document.
  invalid((d) => { delete d.records[0].ref; });
  for (const bad of ['', 'F'.repeat(32), 'g'.repeat(32), ref.slice(1), ref + '0', 7]) invalid((d) => { d.records[0].ref = bad; });
  invalid((d) => {
    const other = 'PW-20261204-BBBBBB';
    d.records.push({ ...structuredClone(d.records[0]), id: other, record: { ...structuredClone(d.records[0].record), serial: other } });
  });
});

test('a keep\'s mark is sixteen random bytes in lowercase hex', () => {
  assert.equal(keptRef(new Uint8Array(16).fill(255)), 'f'.repeat(32));
  assert.equal(keptRef(Uint8Array.from({ length: 16 }, (_, i) => i)), '000102030405060708090a0b0c0d0e0f');
  assert.match(keptRef(crypto.getRandomValues(new Uint8Array(16))), KEPT_REF);
  for (const bad of [new Uint8Array(15), [], null, Array(16).fill(256), Array(16).fill(1.5)]) assert.throws(() => keptRef(bad), RangeError);
});

test('twenty records at the per-record limit always fit one account document', () => {
  // Today's tables: every job's largest record the server takes (every free field full of four-byte letters,
  // every list at its count) passes the phrase check, so no learner's full record is refused for its size.
  const pad = (n) => String.fromCodePoint(0x1F600).repeat(n);
  const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
  const longest = (list) => [...list].sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0] ?? '';
  let largest = null;
  for (const job of jobs) {
    const table = RECORD_PHRASES[job.id][job.edition];
    const base = validateKeptRecord(keptRecord(fullRecord(job, { mode: 'voice', last: true })), RECORD_PHRASES);
    const scenes = new Map();
    for (const [scene, text] of table.choices.map((key) => JSON.parse(key))) if (!scenes.has(scene) || text.length > scenes.get(scene).length) scenes.set(scene, text);
    const record = { ...base, name: pad(40), reflection: { ...base.reflection, hard: pad(300) },
      choices: [...scenes].slice(0, table.forks).map(([scene, text]) => ({ scene, text, how: '말로 답함', reason: pad(80) })),
      korean: { ...base.korean, turns: Array(table.asks).fill(longest(table.turns)) },
      tools: table.tools.length ? Array(table.works).fill(longest(table.tools)) : [], own: table.own.length ? Array(table.asks).fill(longest(table.own)) : [],
      ladder: table.ladder.map((label) => ({ label, value: pad(60) })) };
    const checked = validateKeptRecord(record, RECORD_PHRASES);
    if (!largest || bytes(checked) > bytes(largest)) largest = checked;
  }
  // The promise itself: a kept document is read by shape, so a record may hold anything up to the per-record limit
  // (an older table, a longer one tomorrow). Twenty records a few bytes under that limit, with the longest times and
  // the consent, still read; a document cap set lower than twenty full records fails here.
  const full = structuredClone(largest);
  const turn = '가'.repeat(300);
  full.korean.turns = [turn];
  while (bytes({ ...full, korean: { ...full.korean, turns: [...full.korean.turns, turn] } }) <= KEEP_LIMITS.recordBytes) full.korean.turns.push(turn);
  const room = KEEP_LIMITS.recordBytes - bytes(full) - 3; // a further turn costs its comma and two quotes
  if (room >= 3) full.korean.turns.push('가'.repeat(Math.floor(room / 3)));
  assert.ok(bytes(validateKeptRecord(full)) > KEEP_LIMITS.recordBytes - 8, 'each record sits at the per-record limit');
  const records = Array.from({ length: KEEP_LIMITS.records }, (_, i) => {
    const id = `PW-20261204-${'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[i]}ZZZZZ`;
    return { id, keptAt: '2026-12-04T01:00:00.123456Z', ref: String(i).padStart(32, '0'), record: { ...full, serial: id } };
  });
  const doc = { v: 1, consent: { v: 1, at: '2026-12-04T01:00:00.123456Z', age: 'teen', guardian: true, lang: 'ko' }, records };
  assert.equal(readWorkdayDocument(doc).records.length, KEEP_LIMITS.records);
  assert.ok(bytes(doc) > KEEP_LIMITS.records * KEEP_LIMITS.recordBytes, 'the document is as large as twenty full records');
  // A few bytes more in a record is refused as that record's size, before any document is measured.
  assert.throws(() => validateKeptRecord({ ...full, korean: { ...full.korean, turns: [...full.korean.turns, '가가가'] } }), (error) => error.code === 'PAYLOAD_TOO_LARGE');
});

test('a sheet keeps only what the server takes: marks dropped, time and counts capped, days on the calendar', () => {
  // A name pasted with a right-to-left mark, and a reason with a control letter, show the same without them.
  const data = playAll(createWorkdaySession(careHome), careHome);
  const fork = careHome.closing.forks[0].id;
  for (const scene of Object.values(data.scenes)) scene.activeMs = 11 * 3600 * 1000 / Object.keys(data.scenes).length;
  data.counts = { ...data.counts, replays: 12000, hints: 10001 };
  const record = buildRecord(careHome, data, { name: '\u200fדנה \u200f כהן\u200e', reasons: { [fork]: '어르신이\u0007 피곤해 보이셨다' }, hard: 'a\u202eb', date: new Date(2026, 11, 4), serial,
    ladder: { [careHome.closing.ladder.items[0].id]: '\u0633\u0627\u0631\u0629\u061c 3\ud83d' } });
  assert.equal(record.name, 'דנה כהן');
  assert.equal(record.choices[0].reason, '어르신이 피곤해 보이셨다');
  assert.equal(record.reflection.hard, 'ab');
  assert.equal(record.ladder[0].value, '\u0633\u0627\u0631\u0629 3', 'the Arabic letter mark and a broken half go; the letters stay');
  assert.ok(record.ladder[0].value.isWellFormed());
  assert.equal(record.completed.minutes, 600, 'a scene left open for eleven hours tells ten');
  assert.equal(record.korean.replays, 9999); assert.equal(record.korean.hints, 9999);
  const kept = keptRecord(record);
  validateKeptRecord(kept, RECORD_PHRASES);
  makeHandoff({ record: kept, form: { name: '\u200fדנה כהן', hard: '', decision: '', reasons: {}, ladder: {} } }, Date.now());
  // A day off the calendar is a refused record, not a thrown error.
  for (const issuedAt of ['2026-13-01', '2026-02-30', '2026-00-10']) {
    assert.throws(() => validateKeptRecord({ ...kept, issuedAt }), (error) => error.code === 'WORKDAY_RECORD_INVALID', issuedAt);
  }
  assert.throws(() => validateKeptRecord({ ...kept, completed: { ...kept.completed, minutes: 601 } }), (error) => error.code === 'WORKDAY_RECORD_INVALID');
});

test('codes and new record numbers use the record alphabet', () => {
  const code = shareCode(Array.from({ length: 12 }, (_, i) => i * 21));
  assert.match(code, SHARE_CODE);
  assert.throws(() => shareCode([1, 2, 3]), RangeError);
  const next = keptSerial('2026-12-04T15:30:00.000Z', [0, 1, 2, 3, 4, 255]);
  assert.match(next, RECORD_ID);
  assert.ok(next.startsWith('PW-20261205-'), 'dated by the Korean day it was kept');
  assert.doesNotMatch(code, /[01IO]/);
});

test('the same-tab note carries the record and the form, expires after an hour, and refuses a broken copy', () => {
  const record = keptRecord(fullRecord(careHome));
  const form = { name: '바트 에르덴', hard: '밤 근무', decision: 'more', reasons: { handover: '되묻는 게 안전해서' }, ladder: { topik: '3급' } };
  const now = Date.UTC(2026, 11, 4, 3);
  const note = makeHandoff({ record, form }, now);
  const read = readHandoff(JSON.stringify(note), now + 1000);
  assert.equal(read.state, 'ok');
  assert.equal(read.job, 'care-home');
  assert.deepEqual(read.form, form);
  assert.deepEqual(read.record, validateKeptRecord(record));
  assert.deepEqual(readHandoff(JSON.stringify(note), now + HANDOFF_MS + 1), { state: 'expired', job: 'care-home' });
  assert.deepEqual(readHandoff(JSON.stringify(note), now - 60_000), { state: 'expired', job: 'care-home' }, 'a clock that went back is not trusted');
  assert.equal(readHandoff('{', now), null);
  assert.equal(readHandoff('', now), null);
  assert.equal(readHandoff(JSON.stringify({ ...note, job: 'hotel-front' }), now), null, 'the record must be of the named job');
  assert.equal(readHandoff(JSON.stringify({ ...note, record: { ...note.record, score: 1 } }), now), null);
  assert.throws(() => makeHandoff({ record, form: { ...form, extra: 1 } }, now), (error) => error.code === 'WORKDAY_HANDOFF_INVALID');
  assert.throws(() => makeHandoff({ record, form: { ...form, decision: ['more'] } }, now), (error) => error.code === 'WORKDAY_HANDOFF_INVALID', 'a decision wrapped in a list');
  assert.equal(choiceKey('아침 인계', '모르는 말을 되묻는다'), JSON.stringify(['아침 인계', '모르는 말을 되묻는다']));
});

test('the sample sheet under the jobs holds only sentences of the job it names', () => {
  const open = index.jobs.find((entry) => entry.status === 'open');
  assert.equal(SAMPLE_RECORD.job.id, open.id, 'the sample is of the first open job');
  assert.deepEqual(validateKeptRecord(SAMPLE_RECORD, RECORD_PHRASES), validateKeptRecord(SAMPLE_RECORD));
});

test('what a learner typed is marked on the employer sheet and can never be markup', () => {
  const record = keptRecord(fullRecord(careHome)), typed = '<img src=x onerror=alert(1)>';
  const cells = recordCells({ ...record, name: typed, reflection: { ...record.reflection, hard: typed } }, { keptAt: '2026-12-04T03:00:00.000Z' });
  const marked = paperHtml(cells, { marked: true });
  assert.ok(!marked.includes('<img'), 'typed words are text');
  assert.equal(marked.split('&#60;img src=x onerror=alert(1)&#62;').length, 3, 'the name and the hard part');
  const own = paperHtml(recordCells(record, { keptAt: '2026-12-04T03:00:00.000Z' }), { marked: true });
  for (const words of ['바트 에르덴', '밤 근무가 힘들 것 같아요.', 'TOPIK 3급, 2026년 10월']) {
    assert.ok(own.includes('본인이 적음</b><span>' + words), words + ' is marked as the learner\'s own');
  }
});

test('the workday page asks once whether records can be kept, and leaves or takes back the same-tab note', async () => {
  const held = new Map(), before = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  let full = false;
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key) => held.get(key) ?? null, removeItem: (key) => held.delete(key), setItem(key, value) { if (full) throw new Error('QuotaExceededError'); held.set(key, value); } } });
  try {
    const keep = await import('../workday/engine/keep.mjs');
    const asked = [], answer = (reply) => async (url, options) => { asked.push([url, options]); return reply(); };
    assert.equal(await keep.keepOpen(answer(() => { throw new TypeError('offline'); })), false, 'no answer means no');
    assert.equal(await keep.keepOpen(answer(() => ({ ok: true, json: async () => ({ ok: true, enabled: true }) }))), true, 'a failed question is asked again');
    assert.equal(await keep.keepOpen(answer(() => ({ ok: true, json: async () => ({ ok: true, enabled: false }) }))), true, 'an answer is kept for the visit');
    assert.equal(asked.length, 2);
    for (const [url, options] of asked) { assert.equal(url, keep.WORKDAY_API + '?action=workday_status'); assert.deepEqual(options, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }); }

    const record = keptRecord(fullRecord(careHome)), form = { name: '바트 에르덴', hard: '밤 근무', decision: 'more', reasons: {}, ladder: { topik: '3급' } };
    assert.equal(keep.leaveForAccount({ record, form }), true);
    assert.equal(keep.takeBack('hotel-front'), null, 'another job\'s note stays');
    keep.dropHandoff('hotel-front');
    assert.equal(held.size, 1, 'clearing one job leaves another job\'s note');
    const [[slot, kept]] = held;
    held.set(slot, JSON.stringify({ ...JSON.parse(kept), at: Date.now() - HANDOFF_MS - 1 }));
    keep.dropHandoff('hotel-front');
    assert.equal(held.size, 0, 'a note past its hour goes, whichever job it was');
    held.set(slot, kept);
    assert.deepEqual(keep.takeBack('care-home'), { form, serial: record.serial });
    assert.equal(held.size, 0, 'reading takes the note away');
    full = true;
    assert.equal(keep.leaveForAccount({ record, form }), false, 'a window that cannot hold the note says so');
    assert.equal(held.size, 0);
  } finally { if (before) Object.defineProperty(globalThis, 'sessionStorage', before); else delete globalThis.sessionStorage; }
});

test('finishing is counted with the site\'s own anonymous sender, and only on a counted build', async () => {
  const read = async (file) => (await readFile(new URL('../../../' + file, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const finish = await read('experiences/path-vr/workday/finish-count.mjs'), template = await read('tools/사이트방문/행동송신.mjs');
  assert.equal(finish, template.replace('__PAGE_PATH__', '/path/workday/play.html').replace('__ACTION_NAME__', 'workday_finish'));
  assert.deepEqual(JSON.parse(await read('tools/사이트방문/핵심행동목록.json'))['/path/workday/play.html'], ['workday_finish']);

  const source = await read('experiences/path-vr/workday/play.html'), apart = '<meta name="synk-visit-scope" content="excluded">';
  const plain = workdayPage('workday/play.html', source), counted = workdayPage('workday/play.html', source, { counted: true, finish });
  assert.ok(plain.includes(apart) && !plain.includes('visit-count.js') && !plain.includes('docs.google.com'), 'the plain build sends nothing');
  assert.ok(!counted.includes(apart) && /<script type="module" src="\/assets\/v10\/visit-count\.js\?v=[0-9a-f]+"><\/script>/.test(counted) && counted.includes("connect-src 'self' https://docs.google.com https://qiwxeddwwnzkwalpsuty.supabase.co/functions/v1/synk-path"));
  for (const page of [plain, counted]) assert.match(page, /connect-src [^;]*https:\/\/qiwxeddwwnzkwalpsuty\.supabase\.co\/functions\/v1\/synk-path[; ]/);
  const check = await read('experiences/path-vr/workday/check.html');
  assert.ok(workdayPage('workday/check.html', check, { counted: true, finish }).includes(apart), 'the employer page is never counted');
  assert.throws(() => workdayPage('workday/play.html', source.replace(apart, ''), { counted: true, finish }), /visit mark/);
});

test('a workday that cannot open moves focus to its heading the first time it shows, so a screen reader starts from the reason', async () => {
  const read = async (file) => (await readFile(new URL('../../../' + file, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const html = await read('experiences/path-vr/workday/play.html'), js = await read('experiences/path-vr/workday/play.mjs');
  assert.match(html, /<h1 id="load-error-title" tabindex="-1">/);
  assert.match(js, /const box = \$\('load-error'\);\n\s*if \(box\.hidden\) \{ box\.hidden = false; \$\('load-error-title'\)\.focus\(\); \}/);
});
