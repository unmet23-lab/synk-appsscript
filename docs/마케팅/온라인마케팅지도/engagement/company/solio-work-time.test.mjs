import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { spreadMs, slotAt, nextAt, periodKey, resumeAt, slotsLeft, monthUnits } from './solio-work-time.mjs';

const kst = date => Date.parse(date + '+09:00');
const spread = 12 * 60000;

test('흩은 시간은 계정마다 고정되고 25분보다 짧다', () => {
  const times = new Set();
  for (let i = 0; i < 100; i++) {
    const ms = spreadMs('ab' + i);
    assert.equal(spreadMs('AB' + i), ms);
    assert.ok(Number.isInteger(ms) && ms >= 0 && ms < 1500000);
    times.add(ms);
  }
  assert.ok(times.size > 90);
});

test('월요일 아침에는 계정의 시각에 이르러야 다음 회차로 넘어간다', () => {
  const at = kst('2026-12-14T07:12:00');
  assert.equal(slotAt(1, at - 1, spread), '2026-12-07T07');
  assert.equal(nextAt(1, at - 1, spread), at);
  assert.equal(slotAt(1, at, spread), '2026-12-14T07');
  assert.equal(nextAt(1, at, spread), kst('2026-12-21T07:12'));
  assert.equal(slotAt(1, at - spread - 1, 0), '2026-12-07T07');
  assert.equal(slotAt(1, at - spread, 0), '2026-12-14T07');
});

test('이달 말까지 남은 회차 수와 한 달 몫을 셀 단위의 수를 구한다', () => {
  const at = kst('2026-12-16T09:30');
  assert.deepEqual([1, 2, 3].map(level => slotsLeft(level, at, spread)), [2, 16, 47]);
  assert.equal(slotsLeft(3, kst('2026-12-31T23:11'), spread), 1);
  assert.equal(slotsLeft(2, kst('2026-12-31T23:30'), spread), 0);
  assert.equal(slotsLeft(1, kst('2026-12-28T07:11'), spread), 1);
  assert.equal(slotsLeft(1, kst('2026-12-28T07:12'), spread), 0);
  assert.deepEqual([monthUnits('day', at), monthUnits('week', at)], [31, 4]);
  // 2027년 2월과 3월은 월요일로 시작한다. 한국 시간으로 달이 바뀌는 자정 양쪽을 본다.
  assert.deepEqual([monthUnits('day', kst('2027-02-01T00:00')), monthUnits('week', kst('2027-02-01T00:00'))], [28, 4]);
  assert.deepEqual([monthUnits('day', kst('2027-01-31T23:59')), monthUnits('week', kst('2027-03-31T23:59'))], [31, 5]);
});

test('세기별 마지막 회차와 다음 시각을 해가 바뀌는 자정 양쪽에서 구한다', () => {
  for (const [level, time, slot, next] of [
    [2, '2026-12-31T23:11', '2026-12-30T23', '2026-12-31T23:12'],
    [2, '2026-12-31T23:59', '2026-12-31T23', '2027-01-01T23:12'],
    [2, '2027-01-01T00:00', '2026-12-31T23', '2027-01-01T23:12'],
    [3, '2026-12-31T07:12', '2026-12-31T07', '2026-12-31T13:12'],
    [3, '2026-12-31T23:11', '2026-12-31T13', '2026-12-31T23:12'],
    [3, '2027-01-01T00:00', '2026-12-31T23', '2027-01-01T07:12'],
  ]) {
    assert.equal(slotAt(level, kst(time), spread), slot);
    assert.equal(nextAt(level, kst(time), spread), kst(next));
  }
});

test('몫은 자정에 바뀌고 다시 시작하는 시각은 아침이다', () => {
  const at = kst('2026-12-31T23:59:59.999');
  assert.equal(periodKey('day', at), '2026-12-31');
  assert.equal(periodKey('month', at + 1), '2027-01');
  assert.equal(periodKey('week', at + 1), '2026-12-28');
  assert.equal(periodKey('week', kst('2027-01-04T00:00')), '2027-01-04');
  for (const per of ['day', 'month']) assert.equal(resumeAt(per, at, spread), kst('2027-01-01T07:12'));
  assert.equal(resumeAt('week', at, spread), kst('2027-01-04T07:12'));
  assert.equal(resumeAt('month', kst('2028-02-29T11:00'), 0), kst('2028-03-01T07:00'));
});

test('다른 시간대의 자식 프로세스도 같은 한국 시각을 쓴다', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { slotAt, nextAt, periodKey, resumeAt } from ${JSON.stringify(new URL('./solio-work-time.mjs', import.meta.url).href)};
    const at = Date.parse('2026-12-13T22:01Z');
    assert.equal(slotAt(1, at, 60000), '2026-12-14T07');
    assert.equal(nextAt(3, at, 60000), Date.parse('2026-12-14T04:01Z'));
    assert.equal(periodKey('week', at), '2026-12-14');
    assert.equal(resumeAt('day', at, 60000), Date.parse('2026-12-14T22:01Z'));
  `;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: 'America/Los_Angeles' }, stdio: 'inherit' });
  assert.equal(child.status, 0);
});
