// 1 · 7 · 30일 확인(사업계획서 약속, 12-05)의 기록 길 — 처음 보는 문항(firstExposure: true)의 답만 fresh를 싣고, 서버 근거 줄(bits 1)을
// 지나 단위 줄의 확인 칸으로 접힌다. 본 적 있는 문항의 답은 확인을 넘기지 않는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { subject } from '../support/subject.mjs';
import { createMemoryAccount, T0 } from '../support/trail-world.mjs';

const { createEvent, eventId } = await subject('record/events.mjs');
const { foldEventsOfAll, groupsOf } = await subject('record/adapt.mjs');
const { foldAccount, summaryOf, foldEdition } = await subject('record/server.mjs');
const { rowsOfGroup, toUnitRow, UNIT_FRESH } = await subject('record/rows.mjs');
const { EMPTY_INDEX } = await subject('record/index.mjs');
const { createMemory } = await subject('memory/index.mjs');
const { PARAMS } = await subject('params.mjs');

const memory = createMemory(PARAMS);
const DAY = 86_400_000;
const HOUR = 3_600_000;
const presented = (family, firstExposure) => ({
  setId: 'set1',
  itemKey: `it.${family}`,
  familyKey: family,
  skillId: 'ko.listening.detail',
  difficulty: 1,
  responseFormat: 'single-choice',
  units: ['u0'],
  modality: 'listening',
  audioRequired: false,
  confounded: false,
  firstExposure,
  editions: { ...PARAMS.editions, index: 'index-0' },
  expected: { floor: 0.25, memory: 1, skill: 0.6 },
  arm: 'adaptive',
  reason: { code: 'unit.new', slots: {}, evidence: {}, target: 'u0', tier: 2, introduced: ['u0'] },
});

let n = 0;
const make = (type, fields, atMs) => {
  n += 1;
  return createEvent(type, fields, { id: eventId(atMs, n, 'check000'), atMs, revision: 1 });
};
// 제시 하나와 그 답(맞힘) — 두 사건.
const answered = (family, firstExposure, atMs) => {
  const shown = make('practice.presented', presented(family, firstExposure), atMs);
  const attempt = make(
    'practice.attempted',
    { presentationId: shown.id, attemptNo: 1, verdict: 'correct', errorTags: [] },
    atMs + 30_000,
  );
  return [shown, attempt];
};
const entry = event => ({ event, key: event.id, atMs: Date.parse(event.at) });

test('처음 보는 문항의 답만 fresh — 근거 줄의 bits 1로 실려 접기 꼴로 돌아온다(false · null은 싣지 않는다)', () => {
  for (const [firstExposure, fresh] of [
    [true, true],
    [false, false],
    [null, false],
  ]) {
    const events = answered(`fam.${String(firstExposure)}`, firstExposure, T0);
    const answer = foldEventsOfAll(events.map(entry)).find(e => e.kind === 'answer');
    assert.equal(answer.answer.fresh === true, fresh, `firstExposure ${firstExposure}`);
    const [group] = groupsOf(events.map(entry)).values();
    const unitRows = rowsOfGroup(group, EMPTY_INDEX).filter(row => row.kind === 'unit');
    assert.equal(unitRows.length, 1);
    assert.equal(((unitRows[0].bits ?? 0) & UNIT_FRESH) === UNIT_FRESH, fresh);
    assert.equal(toUnitRow(unitRows[0]).fresh === true, fresh);
  }
});

test('서버 접기 — 혼자 맞힌 날부터 하루 뒤 처음 보는 문항을 맞히면 첫 확인, 본 적 있는 문항은 넘기지 않는다', async () => {
  const server = createMemoryAccount();
  const context = { memory, params: PARAMS, nowMs: T0 + 400 * DAY };
  const edition = foldEdition(PARAMS, undefined);
  const lineOf = async () => {
    await foldAccount(server.account, context);
    const summary = await summaryOf(server.account.store(edition), { edition });
    return summary.lines.find(line => line.kind === 'unit' && line.key === 'u0')?.value ?? null;
  };
  server.append(answered('famA', true, T0), T0 + HOUR);
  assert.deepEqual((await lineOf()).check, { from: T0 + 30_000, passed: 0, at: null }, '시작');
  // 하루 뒤 — 본 적 있는 문항(firstExposure false)은 확인이 아니다.
  server.append(answered('famA', false, T0 + DAY + HOUR), T0 + DAY + 2 * HOUR);
  assert.equal((await lineOf()).check.passed, 0, '본 적 있는 문항');
  // 같은 날 다른 자리(6시간 뒤) — 처음 보는 문항을 혼자 맞혔다.
  const at = T0 + DAY + 8 * HOUR;
  server.append(answered('famB', true, at), at + HOUR);
  assert.deepEqual(
    (await lineOf()).check,
    { from: T0 + 30_000, passed: 1, at: at + 30_000 },
    '첫 확인',
  );
});
