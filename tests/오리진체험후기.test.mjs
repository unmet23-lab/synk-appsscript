import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 후기집계, 후기확인 } from '../tools/lib/성과후속.mjs';

const now = Date.parse('2026-12-15T00:00:00+09:00');
const group = { 종류: 'hotel', 시작: '2026-12-01', 마감: '2026-12-14', 대상: 9,
  응답: { AY: 2, BY: 1, NX: 1, NU: 1, NY: 1, AN: 1 } };
const sample = (...집단) => ({ 판: 1, 집단 });

test('선택 후기는 행동과 기억을 나누고, 기회 없음과 미응답을 구별한다', () => {
  const [r] = 후기집계(sample(group), now);
  assert.deepEqual(r.순간, { A: 3, B: 1, N: 3 });
  assert.deepEqual(r.이후, { Y: 4, N: 1, X: 1, U: 1 });
  assert.equal(r.함께, 3);
  assert.equal(r.미응답, 2);
  assert.equal(r.응답수, 7);
});
test('최신 집단만 보이고 종류별로 분리한다. 답변하지 않으면 사용 0명으로 해석하지 않는다', () => {
  const rows = 후기집계(sample(group, { ...group, 시작: '2026-12-02', 응답: {} },
    { ...group, 종류: 'artist' }, { ...group, 종류: 'solio' }, { ...group, 종류: 'gift' }), now);
  assert.equal(rows.length, 4);
  assert.equal(rows.find(x => x.종류 === 'hotel').미응답, 9);
});
test('중복 집단, 개인정보, 잘못된 응답, 미래와 분모 초과를 거부한다', () => {
  assert.throws(() => 후기집계(sample(group, { ...group, 마감: '2026-12-13' }), now));
  for (const patch of [{ 종류: 'test' }, { 이름: 'example' }, { 대상: 5 }, { 응답: { AY: -1 } },
    { 응답: { AY: 0.1 } }, { 응답: { AZ: 1 } }, { 응답: { 'AY\n': 1 } }, { 마감: '2026-12-15' }, { 마감: '2026-11-31' }]) {
    assert.throws(() => 후기집계(sample({ ...group, ...patch }), now));
  }
});
test('기존 7일·30일 실측 파일과 격리하고 잘못된 원문을 내보내지 않는다', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const p = path.join(root, '.tmp', '오리진', '승인성과');
  fs.mkdirSync(p, { recursive: true });
  assert.equal(후기확인(root, now).상태, '승인 후기 없음');
  const f = path.join(p, '체험후기.json');
  fs.writeFileSync(f, JSON.stringify(sample(group)));
  assert.equal(후기확인(root, now).집단[0].함께, 3);
  fs.writeFileSync(f, JSON.stringify({ raw: 'private' }));
  assert.deepEqual(후기확인(root, now), { 상태: '후기 집계 점검', 집단: [] });
  assert.equal(후기확인(null, now).상태, '별도 실행');
});
