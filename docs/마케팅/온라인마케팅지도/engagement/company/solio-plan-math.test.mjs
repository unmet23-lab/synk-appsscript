import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { kstDay, atHour, addDays, dayDiff, nthDay, refundOf } from './solio-plan-math.mjs';

const period = { price: 19900, fromDay: '2027-02-28', paidDay: '2027-02-28', untilDay: '2027-03-31' };

test('한국 날짜는 자정에 바뀌고 오전 열 시는 UTC 한 시다', () => {
  const day = '2026-12-31';
  assert.equal(kstDay(atHour(day, 0) - 1), '2026-12-30');
  assert.equal(atHour(day, 10), Date.parse('2026-12-31T01:00:00Z'));
  assert.equal(addDays(day, 1), '2027-01-01');
  assert.equal(dayDiff(day, '2027-01-01'), 1);
});

test('짧은 달과 윤년을 지나도 처음 날짜로 돌아온다', () => {
  const days = [0, 1, 2, 3, 13, 14].map(n => nthDay('2027-01-31', n));
  assert.deepEqual(days, ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2028-02-29', '2028-03-31']);
});

test('이레째와 여드레째를 구분하고 늦은 결제는 실제 낸 날부터 센다', () => {
  assert.deepEqual(refundOf({ ...period, today: '2027-03-07' }), { won: 19900, whole: true });
  assert.deepEqual(refundOf({ ...period, today: '2027-03-08' }), { won: Math.floor(19900 * 22 / 31), whole: false });
  assert.equal(refundOf({ ...period, paidDay: '2027-03-02', today: '2027-03-09' }).won, 19900);
});

test('기본 제공분과 할인, 사람 점검을 차감하고 취소 한도와 0원 사이로 맞춘다', () => {
  const base = { ...period, today: '2027-02-28' };
  assert.equal(refundOf({ ...base, used: 2, discount: 300 }).won, Math.floor(19900 * 30 / 31) - 500);
  // 전액 환불 기간이어도 크레딧을 하나라도 썼거나 할인을 받았으면 각각 전액이 아니라 남은 날수로 나눠 돌려준다
  assert.deepEqual(refundOf({ ...base, used: 1 }), { won: Math.floor(19900 * 30 / 31) - 100, whole: false });
  assert.deepEqual(refundOf({ ...base, discount: 300 }), { won: Math.floor(19900 * 30 / 31) - 300, whole: false });
  assert.equal(refundOf({ ...base, review: 1 }).won, 0);
  assert.equal(refundOf({ ...base, cancellable: 123 }).won, 123);
  assert.equal(refundOf({ ...base, today: '2027-04-01' }).won, 0);
  assert.equal(refundOf({ ...base, price: 99000, review: 1 }).won, Math.floor(99000 * 30 / 31) - 25000);
});

// 결제일과 돌려줄 날수 셈은 한국 시각 고정 +9시간과 UTC 날짜만 쓴다. 한국 표준시에는 일광 절약이 없고 JS 시각은 윤초를 세지 않는다
test('결제일 셈은 날마다 정확히 24시간이고, 서버가 일광 절약이 있는 시간대에 있어도 같다', () => {
  let day = '2027-01-01';
  for (let i = 0; i < 731; i += 1) {
    const next = addDays(day, 1);
    assert.equal(atHour(next, 10) - atHour(day, 10), 86400000, day);
    for (const hour of [0, 10, 23]) assert.equal(kstDay(atHour(day, hour)), day, day + ' ' + hour);
    assert.equal(dayDiff(day, next), 1, day);
    day = next;
  }
  assert.equal(day, '2029-01-01');
  const probe = `import(${JSON.stringify(new URL('./solio-plan-math.mjs', import.meta.url).href)}).then(m => console.log(JSON.stringify([
    m.kstDay(Date.UTC(2027, 2, 14, 7)), m.atHour('2027-03-14', 10), m.atHour('2027-11-07', 10), m.addDays('2027-03-13', 1), m.addDays('2027-11-06', 1),
    m.dayDiff('2027-03-13', '2027-03-15'), m.nthDay('2027-01-31', 2), m.nthDay('2027-10-31', 1),
    m.refundOf({ price: 19900, fromDay: '2027-03-01', paidDay: '2027-03-01', untilDay: '2027-04-01', today: '2027-03-20' }).won])))`;
  const here = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', probe], { env: { ...process.env, TZ: 'Asia/Seoul' } }));
  assert.deepEqual(here, ['2027-03-14', Date.parse('2027-03-14T01:00:00Z'), Date.parse('2027-11-07T01:00:00Z'), '2027-03-14', '2027-11-07', 2,
    '2027-03-31', '2027-11-30', Math.floor(19900 * 11 / 31)]);
  for (const TZ of ['America/New_York', 'Australia/Sydney', 'Europe/London']) {
    assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', probe], { env: { ...process.env, TZ } })), here, TZ);
  }
});

// 결제사가 적은 결제 시각이 서버 시계보다 조금 앞서 다음 날로 넘어간 직후에도 같은 셈이 된다
test('결제한 날이 오늘보다 하루 앞서 적혀도 전액 환불과 남은 날수를 결제한 날부터 센다', () => {
  // 밀린 달을 늦게 낸 직후: 쓰지 않았으면 전액이다
  const late = { price: 19900, fromDay: '2027-02-28', untilDay: '2027-03-31', paidDay: '2027-03-02', today: '2027-03-01' };
  assert.deepEqual(refundOf(late), { won: 19900, whole: true });
  // 처음 든 직후: 쓰지 않았으면 전액이고, 하나라도 썼으면 그날 하루를 뺀 남은 날수로 나눈다
  const first = { price: 19900, fromDay: '2027-03-02', paidDay: '2027-03-02', untilDay: '2027-04-02', today: '2027-03-01' };
  assert.deepEqual(refundOf(first), { won: 19900, whole: true });
  assert.deepEqual(refundOf({ ...first, used: 1 }), { won: Math.floor(19900 * 30 / 31) - 100, whole: false });
  // 서버 날이 결제한 날과 같으면 셈은 그대로다
  assert.deepEqual(refundOf({ ...first, today: '2027-03-02', used: 1 }), { won: Math.floor(19900 * 30 / 31) - 100, whole: false });
});
