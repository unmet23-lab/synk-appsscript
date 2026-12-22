'use strict';
// 계정 시간대 · 하루 칸(tools/lib/계정시간.js) — 11-11 Fable 5.2 끝 판 검수 P2-12(칸 고르기 선택 인자) · P2-13(원장 꼴 검사).
// 기본 셈(현지 날짜 · 칸 · 칸 이름)은 tests/돌림표.test.js 「계정 시간대」 · 「계정 칸」이 본다. 가짜 원장만 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../tools/lib/계정시간.js');

const OPTS = { 돌아서: true, 열린칸만: true };
// 한국 시각 씨앗 유튜브 — 13:00 칸은 아직 닫힘(dailyTimesFrom 「미정」), 21:00 노래 칸만
const seoul = { brand: 'LAB', timeZone: 'Asia/Seoul', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '미정' };
const seoulOpen = { ...seoul, dailyTimesFrom: '2026-11-01' };

test('slotFor 기본 셈은 그대로 — 자정을 넘긴 판도 그날 칸 가운데 가까운 칸(돌림 · 게시 장부 · 올리기 전 검사의 칸 열쇠)', () => {
  // 한국 01:55 — 그날 13:00(11시간 5분 뒤)이 21:00(19시간 5분 뒤)보다 가깝다. 닫힌 칸도 가리지 않는다
  assert.equal(T.slotFor('2026-10-26T01:55:02+09:00', seoul).time, '13:00');
  assert.equal(T.slotFor('2026-10-26T01:55:02+09:00', seoul, {}).time, '13:00', '빈 선택 인자는 기본 셈');
  assert.equal(T.slotFor('2026-10-26T01:55:02+09:00', seoul, { 돌아서: false, 열린칸만: false }).time, '13:00');
  assert.equal(T.slotFor('2026-11-17T13:05:00+09:00', seoul).time, '13:00');
});

test('돌아서 — 자정을 넘긴 새벽 판은 앞 날 마지막 칸, 그 칸의 현지 날짜는 앞 날', () => {
  assert.equal(T.slotFor('2026-10-26T01:55:02+09:00', seoulOpen, { 돌아서: true }).time, '21:00');
  assert.deepEqual(T.slotAt('2026-10-26T01:55:02+09:00', seoulOpen, { 돌아서: true }), { slot: { time: '21:00', format: '노래' }, day: '2026-10-25', rawDay: '2026-10-26', rawTime: '01:55' });
  // 03:08은 앞 날 21:00(6시간 8분 전)이 그날 13:00(9시간 52분 뒤)보다 가깝지만, 이웃 날 칸은 최대이웃분(기본 6시간) 안만 본다(12-07 v2 확인 검수 GC3 · GD2)
  assert.deepEqual(T.slotAt('2026-11-02T03:08:08+09:00', seoulOpen, { 돌아서: true }), { slot: { time: '13:00', format: '이야기' }, day: '2026-11-02', rawDay: '2026-11-02', rawTime: '03:08' });
  assert.deepEqual(T.slotAt('2026-11-02T03:08:08+09:00', seoulOpen, { 돌아서: true, 최대이웃분: 420 }), { slot: { time: '21:00', format: '노래' }, day: '2026-11-01', rawDay: '2026-11-02', rawTime: '03:08' });
  // 낮 판은 그날 칸 그대로
  assert.deepEqual(T.slotAt('2026-11-17T13:05:00+09:00', seoulOpen, { 돌아서: true }), { slot: { time: '13:00', format: '이야기' }, day: '2026-11-17', rawDay: '2026-11-17', rawTime: '13:05' });
  // 다음 날 쪽으로도 — 00:30 칸이 있는 계정의 23:50 판은 다음 날 00:30 칸
  const late = { timeZone: 'Asia/Seoul', dailyTimes: ['00:30', '12:00'], dailyFormats: ['이야기', '노래'] };
  assert.deepEqual(T.slotAt('2026-11-17T23:50:00+09:00', late, { 돌아서: true }), { slot: { time: '00:30', format: '이야기' }, day: '2026-11-18', rawDay: '2026-11-17', rawTime: '23:50' });
  // 같은 거리(한가운데 17:00)는 늦은 칸 — 기본 셈과 같다
  assert.equal(T.slotFor('2026-11-17T17:00:00+09:00', seoulOpen, OPTS).time, T.slotFor('2026-11-17T17:00:00+09:00', seoulOpen).time);
  // 다른 시간대 — 울란바토르 00:40(한국 01:40)은 앞 날 20:00 칸
  const mn = { timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'] };
  assert.deepEqual(T.slotAt('2026-11-14T01:40:00+09:00', mn, OPTS), { slot: { time: '20:00', format: '노래' }, day: '2026-11-13', rawDay: '2026-11-14', rawTime: '00:40' });
});

test('열린칸만 — 그날 안 열린 칸(dailyTimesFrom · dailyFormatsFrom 앞)으로 세지 않고, 고를 칸이 없으면 열림을 안 본다', () => {
  // 13:00 칸이 닫힌 날의 낮 판은 그날 21:00 칸
  assert.deepEqual(T.slotAt('2026-11-17T13:05:00+09:00', seoul, OPTS), { slot: { time: '21:00', format: '노래' }, day: '2026-11-17', rawDay: '2026-11-17', rawTime: '13:05' });
  // 앞 칸이 열리는 날(dailyTimesFrom)부터는 13:00 칸
  const mn = { timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' };
  assert.equal(T.slotFor('2026-11-12T13:00:00+09:00', mn, OPTS).time, '20:00', '11-12 현지 12:00 — 앞 칸 닫힘');
  assert.equal(T.slotFor('2026-11-13T13:00:00+09:00', mn, OPTS).time, '12:00', '11-13 현지 12:00 — 앞 칸 열림');
  // 형식마다 여는 날 — 노래 칸이 닫힌 나라별 계정의 밤 판은 13:00 이야기 칸
  const country = { timeZone: 'Asia/Bangkok', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-12', dailyFormatsFrom: { 노래: '미정' } };
  assert.equal(T.slotFor('2026-11-15T23:00:00+09:00', country, OPTS).time, '13:00', '방콕 21:00 — 노래 칸 닫힘');
  assert.equal(T.slotFor('2026-11-15T23:00:00+09:00', country).time, '21:00', '기본 셈은 닫힌 칸도 고른다');
  // 줄이 아직 안 열린 날(dailyFrom 앞) — 돌아서 · 열린칸만이면 칸 없음(12-07 v2 확인 검수 GC3 · GD2 — 앞으로의 칸을 차지하지 않는다),
  // 돌아서 없이 열린칸만이면 옛 셈대로 열림을 안 보고 가장 가까운 칸
  assert.equal(T.slotFor('2026-11-10T23:00:00+09:00', country, OPTS).time, null);
  assert.equal(T.slotFor('2026-11-10T23:00:00+09:00', { ...country, dailyFrom: '미정' }, OPTS).time, null);
  assert.equal(T.slotFor('2026-11-10T23:00:00+09:00', country, { 열린칸만: true }).time, '21:00');
});

test('slotAt — 시각을 못 읽거나 칸에 시각이 없으면 맨 끝 칸', () => {
  assert.deepEqual(T.slotAt('', seoul, OPTS), { slot: { time: '21:00', format: '노래' }, day: null, rawDay: null, rawTime: null });
  assert.deepEqual(T.slotAt('아님', seoul, OPTS), { slot: { time: '21:00', format: '노래' }, day: null, rawDay: null, rawTime: null });
  assert.equal(T.slotFor(null, seoul, OPTS).time, '21:00');
  assert.deepEqual(T.slotAt('2026-11-17T13:05:00+09:00', { dailyFormats: ['노래'] }, OPTS), { slot: { time: null, format: '노래' }, day: '2026-11-17', rawDay: '2026-11-17', rawTime: '13:05' });
  // 칸이 하나뿐이면 그 칸 — 날짜만 돌아선다
  const tg = { timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['20:00'], dailyFormats: ['노래'] };
  assert.deepEqual(T.slotAt('2026-11-14T01:40:00+09:00', tg, OPTS), { slot: { time: '20:00', format: '노래' }, day: '2026-11-13', rawDay: '2026-11-14', rawTime: '00:40' });
});

test('원장 꼴 검사 — 여는 날 · 형식 열쇠 · 칸 시각 · 형식 길이 · 시간대(fxE 재현 꼴)', () => {
  const ok = { brand: 'LAB', platform: 'youtube', timeZone: 'Asia/Bangkok', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-12', dailyTimesFrom: '미정', dailyFormatsFrom: { 노래: '미정' } };
  assert.deepEqual(T.checkAccount('lab-th-youtube', ok), []);
  assert.deepEqual(T.checkAccount('lab-th-youtube', { ...ok, dailyFormatsFrom: { 노래: '2026-11-20' }, dailyFrom: '미정' }), []);
  // fxE — 「2026-11-3」이면 칸 0, 열쇠 「노래 」면 노래 칸이 열리는데 종료 0이었다
  const fxE = { ...ok, dailyFrom: '2026-11-3', dailyFormatsFrom: { '노래 ': '미정' } };
  const got = T.checkAccount('lab-x-youtube', fxE);
  assert.equal(got.length, 2, got.join('\n'));
  assert.match(got[0], /^lab-x-youtube: dailyFrom 「2026-11-3」/);
  assert.match(got[1], /^lab-x-youtube: dailyFormatsFrom 열쇠 「노래 」\("노래 " — 앞뒤 빈칸\)/);
  // 하나씩
  const one = (extra) => T.checkAccount('k', { ...ok, ...extra });
  assert.match(one({ dailyFrom: '2026-02-30' }).join(), /dailyFrom 「2026-02-30」/, '없는 날짜');
  assert.match(one({ dailyFrom: '' }).join(), /dailyFrom 「」/);
  assert.match(one({ dailyFrom: null }).join(), /dailyFrom null/);
  assert.match(one({ dailyTimesFrom: 'TBD' }).join(), /dailyTimesFrom 「TBD」/);
  assert.match(one({ dailyFormatsFrom: { 노래: '2026/11/20' } }).join(), /dailyFormatsFrom\.노래 「2026\/11\/20」/);
  assert.match(one({ dailyFormatsFrom: { 퀴즈: '미정' } }).join(), /열쇠 「퀴즈」 — 이 계정 dailyFormats\(이야기 · 노래\)에 없는/);
  assert.match(one({ dailyFormatsFrom: ['노래'] }).join(), /dailyFormatsFrom \["노래"\]/);
  assert.match(one({ dailyTimes: ['9:00', '21:00'] }).join(), /dailyTimes 「9:00」 — 「HH:MM」/);
  assert.match(one({ dailyTimes: ['13:00', '24:00'] }).join(), /dailyTimes 「24:00」/);
  assert.match(one({ dailyTimes: ['21:00', '13:00'] }).join(), /이른 것부터 겹치지 않게/);
  assert.match(one({ dailyTimes: '13:00' }).join(), /dailyTimes 「13:00」 — 「HH:MM」 현지 시각 목록/);
  assert.match(one({ dailyFormats: ['노래'] }).join(), /dailyFormats 1개 · dailyTimes 2개/);
  assert.match(one({ dailyFormats: ['이야기', '노래 '] }).join(), /dailyFormats 「노래 」/);
  assert.match(one({ dailyFormats: undefined }).join(), /dailyFormats undefined — dailyTimes와 같은 순서/);
  assert.match(one({ timeZone: 'Asia/Seol' }).join(), /timeZone 「Asia\/Seol」 — Intl이 모르는/);
  assert.match(one({ timeZone: '' }).join(), /timeZone 「」/);
  // 시간대가 없으면 한국 시각(옛 계정) — 문제 아님 · LAB이 아니거나 dailyTimes가 없는 계정은 안 본다
  assert.deepEqual(one({ timeZone: undefined }), []);
  assert.deepEqual(T.checkAccount('synkbrief-youtube', { brand: 'synkbrief', dailyFrom: '2026-11-3' }), []);
  assert.equal(T.checkAccount('lab-old', { brand: 'LAB', dailyFrom: '2026-11-3' }).length, 1, '2026-12-10 GE3: 시간표 없는 계정도 dailyFrom 달력 꼴은 본다');
  assert.deepEqual(T.checkAccount('x', null), []);
});

test('checkLedger — 원장 accounts 전체의 문제를 모으고, 깨끗하면 빈 목록', () => {
  const accounts = {
    'lab-instagram': { brand: 'LAB', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' },
    'lab-telegram': { brand: 'LAB', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['20:00'], dailyFormats: ['노래'] },
    'lab-x-youtube': { brand: 'LAB', timeZone: 'Asia/Seoul', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-3', dailyFormatsFrom: { '노래 ': '미정' } },
    'lab-y-tiktok': { brand: 'LAB', timeZone: 'Mars/Olympus', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'] },
    'synkbrief-youtube': { brand: 'synkbrief' },
  };
  const got = T.checkLedger(accounts);
  assert.equal(got.length, 3, got.join('\n'));
  assert.deepEqual(got.map((s) => s.split(':')[0]), ['lab-x-youtube', 'lab-x-youtube', 'lab-y-tiktok']);
  assert.deepEqual(T.checkLedger({ 'lab-instagram': accounts['lab-instagram'], 'lab-telegram': accounts['lab-telegram'] }), []);
  assert.deepEqual(T.checkLedger({}), []);
  assert.equal(T.checkLedger(null).length, 1);
  assert.equal(T.checkLedger([]).length, 1);
});

// 12-07 GA1 · GB1 — 시간표 전환 이력(dailyHistory). 몽골 네 계정은 12-08부터 08:00 · 13:00 · 20:00(울란바토르), 그 앞은 12:00 · 20:00.
const 몽골 = { brand: 'LAB', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'],
  dailyTimesFrom: '2026-11-13', dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' },
  dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' }] };

test('accountOn — 전환일 앞 현지 날짜는 옛 시간표, dailyFormatsFrom은 물려받지 않고 dailyTimesFrom은 항목에 없으면 물려받는다', () => {
  const old = T.accountOn(몽골, '2026-12-07');
  assert.deepEqual([old.dailyTimes, old.dailyFormats, old.dailyTimesFrom, old.dailyFormatsFrom], [['12:00', '20:00'], ['이야기', '노래'], '2026-11-13', undefined]);
  assert.equal(T.accountOn(몽골, '2026-12-08'), 몽골, '전환일부터는 지금 시간표 그대로');
  assert.equal(T.accountOn(몽골, 'bad'), 몽골);
  assert.equal(T.accountOn(seoul, '2026-12-07'), seoul, '이력이 없으면 그대로');
  const 물려받음 = T.accountOn({ ...몽골, dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'] }] }, '2026-11-01');
  assert.equal(물려받음.dailyTimesFrom, '2026-11-13');
  // 항목이 여럿이면 before 오름차순 첫 항목
  const 둘 = { ...몽골, dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'] }, { before: '2026-11-01', dailyTimes: ['20:00'], dailyFormats: ['노래'] }] };
  assert.deepEqual(T.allSlots(둘, '2026-10-31').map((s) => s.time), ['20:00']);
  assert.deepEqual(T.allSlots(둘, '2026-11-01').map((s) => s.time), ['12:00', '20:00']);
});

test('dailyHistory — 칸 · 열린 칸 · slotFor · slotAt이 그날 시간표를 따른다(12-07 13시 · 21시는 두 칸, 지난 성과는 12:00 칸 그대로)', () => {
  assert.deepEqual(T.allSlots(몽골).map((s) => s.time), ['08:00', '13:00', '20:00'], '날짜 없이 부르면 지금 시간표');
  assert.deepEqual(T.allSlots(몽골, '2026-12-07').map((s) => `${s.time} ${s.format}`), ['12:00 이야기', '20:00 노래']);
  assert.deepEqual(T.slotsOn(몽골, '2026-12-07').map((s) => s.time), ['12:00', '20:00']);
  assert.deepEqual(T.slotsOn(몽골, '2026-11-12').map((s) => s.time), ['20:00'], '옛 dailyTimesFrom 앞은 맨 끝 칸만');
  assert.deepEqual(T.slotsOn(몽골, '2026-12-08').map((s) => s.time), ['08:00', '13:00', '20:00']);
  assert.equal(T.slotFor('2026-12-07T13:00:00+09:00', 몽골).time, '12:00');
  assert.equal(T.slotFor('2026-12-07T21:00:00+09:00', 몽골).time, '20:00');
  assert.equal(T.slotFor('2026-12-08T14:00:00+09:00', 몽골).format, '오팔린실사');
  assert.deepEqual(T.slotAt('2026-12-07T13:05:00+09:00', 몽골, OPTS), { slot: { time: '12:00', format: '이야기' }, day: '2026-12-07', rawDay: '2026-12-07', rawTime: '12:05' });
  // 전환일 새벽(울란바토르 12-08 00:30) 판은 돌아서 앞 날(옛 시간표) 20:00 칸
  assert.deepEqual(T.slotAt('2026-12-08T01:30:00+09:00', 몽골, OPTS), { slot: { time: '20:00', format: '노래' }, day: '2026-12-07', rawDay: '2026-12-08', rawTime: '00:30' });
  assert.deepEqual(T.everySlots(몽골).map((s) => s.time), ['08:00', '12:00', '13:00', '20:00']);
  assert.equal(T.slotKey('lab-instagram', 몽골, { time: '12:00', format: '이야기' }, '2026-12-07'), 'lab-instagram 이야기');
});

test('dailyHistory 원장 꼴 검사 — before 날짜 · 오름차순 · 항목별 칸 시각 · 형식 · 여는 날', () => {
  assert.deepEqual(T.checkAccount('lab-instagram', 몽골), []);
  const 틀림 = { ...몽골, dailyHistory: [
    { before: '2026-12-8', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'] },
    { before: '2026-12-09', dailyTimes: ['20:00', '12:00'], dailyFormats: ['이야기'], dailyTimesFrom: '2026-11-3', dailyFormatsFrom: { 퀴즈: '미정' } },
    { before: '2026-12-09', dailyTimes: ['20:00'], dailyFormats: ['노래'] },
    'x'] };
  const got = T.checkAccount('lab-instagram', 틀림);
  for (const re of [/dailyHistory\[0\]\.before 「2026-12-8」/, /dailyHistory\[1\]\.dailyTimes 20:00 · 12:00/, /dailyHistory\[1\]\.dailyFormats 1개 · dailyTimes 2개/,
    /dailyHistory\[1\]\.dailyFormatsFrom 열쇠 「퀴즈」/, /dailyHistory\[1\]\.dailyTimesFrom 「2026-11-3」/, /dailyHistory\[2\]\.before 「2026-12-09」 — 앞 항목/, /dailyHistory\[3\] 「x」/]) {
    assert.ok(got.some((s) => re.test(s)), `${re}\n${got.join('\n')}`);
  }
  assert.ok(T.checkAccount('k', { ...몽골, dailyHistory: {} }).some((s) => /dailyHistory .* 목록이어야/.test(s)));
});

test('12-07 교차 검수 GB3 — 한국 12-08 00:30(울란바토르 12-07 23:30) 판은 옛 시간표 12-07 20:00 노래 칸(성과 표 · 돌림 칸 열쇠가 같은 셈)', () => {
  const at = T.slotAt('2026-12-08T00:30:00+09:00', 몽골, OPTS);
  assert.deepEqual({ day: at.day, time: at.slot.time, format: at.slot.format }, { day: '2026-12-07', time: '20:00', format: '노래' });
  // 전환일 새벽(울란바토르 12-08 00:15)도 앞 날 20:00 노래 — 그 현지 날짜의 새 08:00 손글씨이름 칸이 아니다
  const 새벽 = T.slotAt('2026-12-08T01:15:00+09:00', 몽골, OPTS);
  assert.deepEqual({ day: 새벽.day, time: 새벽.slot.time, format: 새벽.slot.format }, { day: '2026-12-07', time: '20:00', format: '노래' });
  assert.equal(T.slotFor('2026-12-08T01:15:00+09:00', 몽골).time, '08:00', '옛 셈(slotFor 인자 없음)은 그날 칸 가운데 가까운 칸 — 돌림 칸 열쇠는 slotAt을 쓴다');
});

// 12-07 v2 확인 검수 GC10 — dailyTimes 없이 dailyHistory만 적은 LAB 계정도 이력 항목의 날짜 · 칸 시각 · 형식을 본다
test('12-07 v2 확인 검수 GC10 — dailyTimes가 없어도 dailyHistory 항목마다 before · dailyTimes · dailyFormats · 여는 날 꼴을 본다', () => {
  const 이력만 = { brand: 'LAB', timeZone: 'Asia/Ulaanbaatar', dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'] }] };
  assert.deepEqual(T.checkAccount('lab-x', 이력만), [], '맞는 이력만 있으면 문제 없음');
  const got = T.checkAccount('lab-x', { ...이력만, dailyFrom: '2026-11-3', dailyHistory: [
    { before: '2026-12-8', dailyTimes: ['12:00', '25:00'], dailyFormats: ['이야기'], dailyTimesFrom: 'TBD', dailyFormatsFrom: { '노래 ': '미정' } }] });
  for (const re of [/^lab-x: dailyFrom 「2026-11-3」/, /dailyHistory\[0\]\.before 「2026-12-8」/, /dailyHistory\[0\]\.dailyTimes 「25:00」/, /dailyHistory\[0\]\.dailyFormats 1개 · dailyTimes 2개/,
    /dailyHistory\[0\]\.dailyTimesFrom 「TBD」/, /dailyHistory\[0\]\.dailyFormatsFrom 열쇠 「노래 」/]) {
    assert.ok(got.some((x) => re.test(x)), `${re}\n${got.join('\n')}`);
  }
  assert.ok(T.checkAccount('lab-x', { brand: 'LAB', dailyHistory: 'x' }).some((x) => /dailyHistory 「x」 — .* 목록이어야/.test(x)));
  // dailyTimes · dailyHistory가 다 없는 옛 계정은 여전히 안 본다
  assert.equal(T.checkAccount('lab-old', { brand: 'LAB', dailyFrom: '2026-11-3' }).length, 1, '2026-12-10 GE3: 시간표 없는 계정도 dailyFrom 달력 꼴은 본다');
});

// 12-07 v2 확인 검수 GC3 · GD2 — 돌아서는 이웃 날 칸을 최대이웃분(기본 6시간) 안에서만 고르고, 열린 칸이 없으면 칸 없음 · 실제 현지 날짜 · 시각을 돌려준다
test('12-07 v2 확인 검수 GC3 · GD2 — slotAt 최대이웃분 · 칸 없음 · rawDay/rawTime', () => {
  const 방콕 = { timeZone: 'Asia/Bangkok', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-12' };
  // dailyFrom 앞 날(11-11 현지 23:30)에 손으로 올린 판 — 다음 날(줄이 열리는 날) 13:00 칸은 13시간 반 뒤라 차지하지 않는다
  assert.deepEqual(T.slotAt('2026-11-12T01:30:00+09:00', 방콕, OPTS), { slot: { time: null, format: null }, day: '2026-11-11', rawDay: '2026-11-11', rawTime: '23:30' });
  // 줄이 열리는 날 새벽(11-12 현지 01:00) 판도 앞 날 칸은 닫혀 있고 그날 칸은 그날 것이라 그날 13:00
  assert.equal(T.slotAt('2026-11-12T03:00:00+09:00', 방콕, OPTS).slot.time, '13:00');
  // 앞 날 줄이 닫혀 있고 이웃 날 열린 칸이 6시간 안이면 그 칸(자정 앞 23:50 → 다음 날 00:30 칸)
  const 이른칸 = { timeZone: 'Asia/Seoul', dailyTimes: ['00:30', '12:00'], dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-18' };
  assert.deepEqual(T.slotAt('2026-11-17T23:50:00+09:00', 이른칸, OPTS), { slot: { time: '00:30', format: '이야기' }, day: '2026-11-18', rawDay: '2026-11-17', rawTime: '23:50' });
  // 최대이웃분을 줄이면 이웃 날 칸으로 돌아서지 않는다 — 열린 칸이 없는 날이니 칸 없음
  assert.deepEqual(T.slotAt('2026-11-17T23:50:00+09:00', 이른칸, { ...OPTS, 최대이웃분: 30 }).slot, { time: null, format: null });
  // 돌아서만(열린칸만 없이)이면 그날 칸은 늘 견주고, 6시간 넘는 앞 날 칸은 안 본다
  const 서울 = { timeZone: 'Asia/Seoul', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'] };
  assert.equal(T.slotAt('2026-11-02T02:59:00+09:00', 서울, { 돌아서: true }).day, '2026-11-01', '5시간 59분 전 앞 날 21:00');
  assert.equal(T.slotAt('2026-11-02T03:01:00+09:00', 서울, { 돌아서: true }).day, '2026-11-02', '6시간 1분 — 그날 13:00');
  // 다른 시간대 — 울란바토르 00:10(한국 01:10) 판의 실제 현지 날짜 · 시각과 고른 칸
  const mn = { timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'] };
  const 새벽 = T.slotAt('2026-11-14T01:10:00+09:00', mn, OPTS);
  assert.deepEqual([새벽.day, 새벽.slot.time, 새벽.rawDay, 새벽.rawTime], ['2026-11-13', '20:00', '2026-11-14', '00:10']);
});

// 12-09 Track A — 요일별 칸 형식(dailyWeekdayFormats). 몽골 네 계정 꼴을 본뜬 가짜 계정.
const 몽골꼴 = {
  brand: 'LAB', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '참여그래픽', '이야기'],
  dailyWeekdayFormats: { tue: ['손글씨이름', 'PULSE실사', '댓글참여'], thu: ['손글씨이름', 'PULSE실사', '댓글참여'], sat: ['손글씨이름', 'PULSE실사', '댓글참여'] },
  dailyHistory: [{ before: '2026-12-15', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', 'PULSE실사', '이야기'] }],
};

test('요일별 칸 형식 — weekdayOf는 현지 날짜의 요일 열쇠, 요일 목록이 있으면 dailyFormats를 갈아 끼운다', () => {
  assert.deepEqual(T.WEEKDAYS, ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
  assert.equal(T.weekdayOf('2026-12-15'), 'tue');
  assert.equal(T.weekdayOf('2026-12-16'), 'wed');
  const 형식 = (day) => T.allSlots(몽골꼴, day).map((s) => s.format);
  assert.deepEqual(형식('2026-12-15'), ['손글씨이름', 'PULSE실사', '댓글참여'], '화요일');
  assert.deepEqual(형식('2026-12-16'), ['손글씨이름', '참여그래픽', '이야기'], '수요일은 요일 목록이 없어 dailyFormats');
  assert.deepEqual(형식('2026-12-19'), ['손글씨이름', 'PULSE실사', '댓글참여'], '토요일(D5 — 원장대로 화·목·토 20:00 댓글참여)');
  assert.equal(T.slotAt('2026-12-15T13:05:00+08:00', 몽골꼴).slot.format, 'PULSE실사');
});

test('요일별 칸 형식 — dailyHistory 옛 시간표는 지금 계정의 요일 목록을 물려받지 않는다(항목에 적은 것만)', () => {
  // 12-09(수) · 12-10(목) 모두 옛 시간표 — 지금 계정의 thu 목록(댓글참여)이 새어 들지 않는다
  assert.deepEqual(T.allSlots(몽골꼴, '2026-12-10').map((s) => s.format), ['손글씨이름', 'PULSE실사', '이야기']);
  assert.equal(T.accountOn(몽골꼴, '2026-12-10').dailyWeekdayFormats, undefined);
  const 항목에적음 = { ...몽골꼴, dailyHistory: [{ ...몽골꼴.dailyHistory[0], dailyWeekdayFormats: { thu: ['손글씨이름', '오팔린실사', '이야기'] } }] };
  assert.deepEqual(T.allSlots(항목에적음, '2026-12-10').map((s) => s.format), ['손글씨이름', '오팔린실사', '이야기'], '항목에 적은 요일 목록은 쓴다');
  // everySlots는 시각마다 하나 — 요일 · 옛 시간표가 같은 시각이면 더하지 않는다
  assert.deepEqual(T.everySlots(몽골꼴).map((s) => s.time), ['08:00', '13:00', '20:00']);
});

test('요일별 칸 형식 — 칸 이름은 형식이 요일마다 바뀌는 칸만 시각으로, 늘 같은 칸은 형식으로 적는다', () => {
  const [아침, 점심] = T.allSlots(몽골꼴);
  assert.equal(T.slotKey('lab-instagram', 몽골꼴, 아침), 'lab-instagram 손글씨이름');
  assert.equal(T.slotKey('lab-instagram', 몽골꼴, 점심), 'lab-instagram 13시');
  const 요일없음 = { ...몽골꼴, dailyWeekdayFormats: undefined, dailyHistory: undefined };
  assert.equal(T.slotKey('lab-instagram', 요일없음, T.allSlots(요일없음)[1]), 'lab-instagram 참여그래픽', '요일 목록이 없으면 예전 그대로');
});

test('요일별 칸 형식 — 원장 꼴 검사(요일 열쇠 · 칸 수 · 형식 이름)', () => {
  assert.deepEqual(T.checkAccount('k', 몽골꼴), []);
  const 걸림 = (extra) => T.checkAccount('k', { ...몽골꼴, ...extra });
  assert.match(걸림({ dailyWeekdayFormats: [] }).join('\n'), /요일 열쇠.*객체여야/);
  assert.match(걸림({ dailyWeekdayFormats: { Tue: ['a', 'b', 'c'] } }).join('\n'), /열쇠 「Tue」/);
  assert.match(걸림({ dailyWeekdayFormats: { 화: ['a', 'b', 'c'] } }).join('\n'), /열쇠 「화」/);
  assert.match(걸림({ dailyWeekdayFormats: { tue: ['a', 'b'] } }).join('\n'), /2개 · dailyTimes 3개/);
  assert.match(걸림({ dailyWeekdayFormats: { tue: ['a', ' b', 'c'] } }).join('\n'), /앞뒤 빈칸/);
  assert.match(걸림({ dailyWeekdayFormats: { tue: ['a', 'b', 3] } }).join('\n'), /형식 이름이어야/);
  // dailyFormatsFrom 열쇠는 요일 목록에만 있는 형식도 받는다
  assert.deepEqual(걸림({ dailyFormatsFrom: { 댓글참여: '2026-12-15' } }), []);
  assert.match(걸림({ dailyFormatsFrom: { 퀴즈: '2026-12-15' } }).join('\n'), /dailyFormatsFrom 열쇠 「퀴즈」/);
});

test('실제 원장에 오류가 없고 12-16부터 몽골은 주 14칸(12-25부터 이름과 생일 편 주 3칸), 해외 5개국은 주 7칸이다', () => {
  const 원장 = require('../docs/마케팅/sns-계정.json');
  assert.deepEqual(T.checkLedger(원장.accounts), [], 'GC7: 원장 전체가 아니라 계정들(accounts)을 본다');
  // GC7: 실제 원장 계정에 오타 · 빈 배열을 넣으면 정말 잡힌다
  const 망침 = (k, patch) => T.checkLedger({ ...원장.accounts, [k]: { ...원장.accounts[k], ...patch } }).join('\n');
  assert.match(망침('lab-instagram', { dailyWeekdayFormats: { ...원장.accounts['lab-instagram'].dailyWeekdayFormats, tue: [null, '댓글참여편'] } }), /lab-instagram: dailyWeekdayFormats\.tue 「댓글참여편」/);
  assert.match(망침('lab-instagram', { dailyTimes: [] }), /lab-instagram: dailyTimes/);
  const 계정 = (k) => 원장.accounts[k];
  const 주 = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'];
  const 칸 = (k, d) => T.allSlots(계정(k), d).map((s) => `${s.time} ${s.format}`);
  const 열림 = (k, d) => T.slotsOn(계정(k), d).map((s) => s.time);
  for (const k of ['lab-instagram', 'lab-youtube', 'lab-tiktok', 'lab-facebook']) {
    assert.deepEqual(칸(k, '2026-12-10'), ['08:00 손글씨이름', '13:00 PULSE실사', '20:00 이야기'], `${k} 12-10(목) 이미 올린 옛 시간표`);
    assert.deepEqual(칸(k, '2026-12-11'), ['08:00 참여그래픽', '13:00 PULSE실사', '20:00 이야기'], `${k} 12-11(금) 참여그래픽 전환`);
    for (const d of ['2026-12-13', '2026-12-14', '2026-12-15']) {
      assert.deepEqual(칸(k, d), ['08:00 참여그래픽', '13:00 참여그래픽', '20:00 이야기'], `${k} ${d}`);
      assert.deepEqual(열림(k, d), ['08:00', '13:00', '20:00']);
    }
    const 이력 = 계정(k).dailyHistory.find((h) => h.before === '2026-12-16');
    assert.ok(이력, k);
    for (const wd of T.WEEKDAYS) {
      assert.deepEqual(이력.dailyWeekdayFormats[wd], [
        wd === 'wed' ? '손글씨이름' : '참여그래픽', '참여그래픽', ['thu', 'sat'].includes(wd) ? '댓글참여' : '이야기',
      ], k + ' ' + wd);
    }
    for (const d of 주) {
      assert.deepEqual(칸(k, d), [d === 주[0] ? '12:00 손글씨이름' : '12:00 이야기', '20:00 이야기'], k + ' ' + d);
      assert.deepEqual(열림(k, d), ['12:00', '20:00']);
    }
    assert.equal(주.flatMap((d) => 열림(k, d)).length, 14);
    // 12-24까지는 수요일 한 칸, 12-25부터 수와 일은 손글씨이름, 금은 생일과 이름 소재의 참여그래픽(유호님 12-22 「주 3편으로」)
    assert.deepEqual(칸(k, '2026-12-23'), ['12:00 손글씨이름', '20:00 이야기'], k + ' 12-23');
    assert.deepEqual(칸(k, '2026-12-24'), ['12:00 이야기', '20:00 이야기'], k + ' 12-24');
    const 새주 = ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'];
    const 낮 = { '2026-12-25': '참여그래픽', '2026-12-27': '손글씨이름', '2026-12-30': '손글씨이름' };
    for (const d of 새주) {
      assert.deepEqual(칸(k, d), ['12:00 ' + (낮[d] || '이야기'), '20:00 이야기'], k + ' ' + d);
      assert.deepEqual(열림(k, d), ['12:00', '20:00']);
    }
    assert.deepEqual(계정(k).dailyFormatKinds, { 참여그래픽: ['생일한국이름'] }, k + ' 금요일 칸에 세울 포맷');
    assert.deepEqual(T.everySlots(계정(k)).map((s) => s.time), ['08:00', '12:00', '13:00', '20:00']);
  }
  for (const k of ['lab-vn-youtube', 'lab-vn-instagram', 'lab-jp-youtube', 'lab-jp-instagram', 'lab-uz-youtube', 'lab-uz-instagram', 'lab-br-youtube', 'lab-us-youtube']) {
    const 미국 = k === 'lab-us-youtube';
    const 이력 = 계정(k).dailyHistory.at(-1);
    assert.equal(이력.before, '2026-12-16');
    assert.equal(이력.dailyWeekdayFormats.fri[미국 ? 1 : 0], '참여그래픽');
    assert.equal(이력.dailyFormatsFrom.참여그래픽, '2026-12-15');
    if (미국) assert.equal(이력.dailyTimesFrom, '미정');
    for (const d of ['2026-12-14', '2026-12-15', ...주]) {
      const 수요일 = d === 주[0];
      assert.deepEqual(칸(k, d), [수요일 && !미국 ? '13:00 손글씨이름' : '13:00 이야기', 수요일 && 미국 ? '21:00 손글씨이름' : '21:00 노래'], k + ' ' + d);
      assert.deepEqual(열림(k, d), [미국 ? '21:00' : '13:00'], k + ' ' + d);
    }
  }
});

test('dailyFormatKinds는 이 계정 칸에 나오는 형식과 비지 않은 포맷 목록만 받는다', () => {
  const 걸림 = (kinds) => T.checkAccount('k', { ...몽골꼴, dailyFormatKinds: kinds }).join('\n');
  const 쓰는형식 = 몽골꼴.dailyFormats[0];
  assert.equal(걸림({ [쓰는형식]: ['생일한국이름'] }), '');
  assert.match(걸림({ [쓰는형식 + ' ']: ['생일한국이름'] }), /dailyFormatKinds 열쇠 .*칸에 나오는 형식이 아니다/);
  for (const 틀림 of [[], ['생일한국이름 '], '생일한국이름', [1]]) assert.match(걸림({ [쓰는형식]: 틀림 }), /포맷 이름을 하나 이상/, JSON.stringify(틀림));
  for (const 틀림 of [null, [], '생일']) assert.match(걸림(틀림), /dailyFormatKinds .*꼴이어야 한다/, JSON.stringify(틀림));
});

test('GC3 — dailyWeekdayFormats 형식 이름은 아는 칸 형식 또는 그 계정 dailyFormats여야 한다(오타 「댓글참여편」 차단)', () => {
  assert.ok(T.KNOWN_FORMATS.has('참여그래픽'));
  const 걸림 = (extra) => T.checkAccount('k', { ...몽골꼴, ...extra }).join('\n');
  assert.match(걸림({ dailyWeekdayFormats: { tue: ['손글씨이름', 'PULSE실사', '댓글참여편'] } }), /dailyWeekdayFormats\.tue 「댓글참여편」 — 아는 칸 형식/);
  assert.equal(걸림({ dailyWeekdayFormats: { tue: ['손글씨이름', 'PULSE실사', '댓글참여'] } }), '');
  // 계정 dailyFormats에 적힌 사용자 형식은 받는다
  const 사용자 = { brand: 'LAB', dailyTimes: ['13:00', '21:00'], dailyFormats: ['특집', '노래'], dailyWeekdayFormats: { mon: ['노래', '특집'] } };
  assert.deepEqual(T.checkAccount('k', 사용자), []);
});

test('GC4 — dailyTimes 없이 dailyWeekdayFormats · dailyFormats · dailyFormatsFrom만 남으면 dailyTimes 누락으로 잡는다', () => {
  for (const extra of [{ dailyWeekdayFormats: { mon: ['이야기'] } }, { dailyFormats: ['이야기'] }, { dailyFormatsFrom: { 이야기: '미정' } }]) {
    assert.match(T.checkAccount('k', { brand: 'LAB', ...extra }).join('\n'), /dailyTimes undefined — 「HH:MM」/, JSON.stringify(extra));
  }
  assert.deepEqual(T.checkAccount('k', { brand: 'LAB' }), [], '시간표 칸이 하나도 없는 단순 계정은 그대로');
});

test('GC5 — 요일마다 형식이 바뀌는 칸은 어느 요일 날짜로 불러도 같은 칸 이름(시각)이다', () => {
  // 화·목·토 PULSE실사 · 월·수·금·일 참여그래픽(dailyFormats도 참여그래픽) — 부분 정의(화요일만)여도 일관
  const 부분 = { brand: 'LAB', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '참여그래픽', '이야기'], dailyWeekdayFormats: { tue: ['손글씨이름', 'PULSE실사', '이야기'] } };
  const 키 = (day) => T.slotKey('lab-instagram', 부분, T.allSlots(부분, day)[1], day);
  assert.equal(키('2026-12-15'), 'lab-instagram 13시', '화요일');
  assert.equal(키('2026-12-16'), 'lab-instagram 13시', '수요일(요일 목록 없음)도 같은 키');
  assert.equal(T.slotKey('lab-instagram', 부분, T.allSlots(부분, '2026-12-16')[0], '2026-12-16'), 'lab-instagram 손글씨이름', '늘 같은 칸은 형식');
  const 몽골키 = (day) => T.slotKey('lab-instagram', 몽골꼴, T.allSlots(몽골꼴, day)[1], day);
  assert.equal(몽골키('2026-12-15'), 몽골키('2026-12-16'));
});

test('GC6 — 같은 시에 칸이 둘(13:00 · 13:30)이고 요일마다 바뀌면 「HH:MM」 키로 겹치지 않는다', () => {
  const a = { brand: 'LAB', dailyTimes: ['13:00', '13:30', '20:00'], dailyFormats: ['이야기', '노래', '퀴즈'], dailyWeekdayFormats: { mon: ['손글씨이름', '참여그래픽', '퀴즈'] } };
  const [s1, s2] = T.allSlots(a, '2026-12-14');
  const k1 = T.slotKey('k', a, s1, '2026-12-14'), k2 = T.slotKey('k', a, s2, '2026-12-14');
  assert.equal(k1, 'k 13:00');
  assert.equal(k2, 'k 13:30');
  assert.notEqual(k1, k2);
  assert.equal(T.slotKey('k', 몽골꼴, T.allSlots(몽골꼴)[1]), 'k 13시', '같은 시 칸이 하나뿐인 정시는 예전 그대로');
});

test('12-09 핵심 등급 D1 — accountOn을 거듭 불러도(화 → 수) 요일 목록이 없는 날은 기본 dailyFormats로 돌아온다', () => {
  const 부분 = { brand: 'LAB', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '참여그래픽', '이야기'], dailyWeekdayFormats: { tue: ['손글씨이름', 'PULSE실사', '댓글참여'] } };
  const 화 = T.accountOn(부분, '2026-12-15');
  assert.deepEqual(화.dailyFormats, ['손글씨이름', 'PULSE실사', '댓글참여']);
  assert.deepEqual(T.accountOn(화, '2026-12-16').dailyFormats, ['손글씨이름', '참여그래픽', '이야기'], '수요일은 기본 형식');
  assert.deepEqual(T.accountOn(T.accountOn(화, '2026-12-16'), '2026-12-22').dailyFormats, ['손글씨이름', 'PULSE실사', '댓글참여'], '다시 화요일');
  assert.deepEqual(T.allSlots(화, '2026-12-16').map((s) => s.format), ['손글씨이름', '참여그래픽', '이야기']);
  assert.deepEqual(T.slotsOn(화, '2026-12-16').map((s) => s.format), ['손글씨이름', '참여그래픽', '이야기']);
  // 원본은 그대로, 요일 목록(dailyWeekdayFormats)은 남아 slotKey가 요일마다 바뀌는 칸을 안다 — JSON에 내부 열쇠가 새지 않는다
  assert.deepEqual(부분.dailyFormats, ['손글씨이름', '참여그래픽', '이야기']);
  assert.ok(화.dailyWeekdayFormats);
  assert.equal(JSON.stringify(화), JSON.stringify({ ...부분, dailyFormats: ['손글씨이름', 'PULSE실사', '댓글참여'] }));
  assert.equal(T.slotKey('k', 화, T.allSlots(화, '2026-12-16')[1], '2026-12-16'), 'k 13시');
  assert.equal(T.slotKey('k', 화, T.allSlots(화, '2026-12-16')[0], '2026-12-16'), 'k 손글씨이름');
  // dailyHistory 옛 날로 넘겨도 옛 항목의 형식이다(지금 시간표의 기본 형식이 새지 않는다)
  const 이력 = { ...부분, dailyHistory: [{ before: '2026-12-15', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'] }] };
  assert.deepEqual(T.accountOn(T.accountOn(이력, '2026-12-15'), '2026-12-10').dailyFormats, ['이야기', '노래']);
});

test('12-09 핵심 등급 D2 · GD3 — 일곱 요일이 모두 요일 목록이면 기본 dailyFormats는 칸 이름 셈에 안 든다', () => {
  const 전부 = (list13) => Object.fromEntries(T.WEEKDAYS.map((wd) => [wd, ['손글씨이름', list13(wd), '이야기']]));
  // 일곱 요일 모두 13:00 참여그래픽 — 기본 dailyFormats(PULSE실사)가 쓰이는 날이 없으니 늘 같은 칸(형식 이름)
  const 같음 = { brand: 'LAB', dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', 'PULSE실사', '이야기'], dailyWeekdayFormats: 전부(() => '참여그래픽') };
  for (const d of ['2026-12-14', '2026-12-15', '2026-12-20']) assert.equal(T.slotKey('k', 같음, T.allSlots(같음, d)[1], d), 'k 참여그래픽', d);
  assert.equal(T.slotKey('k', 같음, T.allSlots(같음)[1]), 'k 참여그래픽', '날짜 없이도');
  // 요일마다 바뀌면 시각
  const 바뀜 = { ...같음, dailyWeekdayFormats: 전부((wd) => (['tue', 'thu', 'sat'].includes(wd) ? 'PULSE실사' : '참여그래픽')) };
  assert.equal(T.slotKey('k', 바뀜, T.allSlots(바뀜, '2026-12-15')[1], '2026-12-15'), 'k 13시');
  // 여섯 요일만 있으면 기본 dailyFormats(PULSE실사)가 쓰이는 날(일요일)이 있으니 견준다
  const 여섯 = { ...같음, dailyWeekdayFormats: Object.fromEntries(Object.entries(같음.dailyWeekdayFormats).filter(([wd]) => wd !== 'sun')) };
  assert.equal(T.slotKey('k', 여섯, T.allSlots(여섯, '2026-12-14')[1], '2026-12-14'), 'k 13시');
});

test('12-09 핵심 등급 D3 — everySlots는 지금 · 옛 시간표의 칸 시각을 하나씩, 요일 목록과 상관없이 같다', () => {
  const 요일없음 = { ...몽골꼴, dailyWeekdayFormats: undefined };
  assert.deepEqual(T.everySlots(몽골꼴), T.everySlots(요일없음));
  const 옛칸 = { ...몽골꼴, dailyHistory: [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyWeekdayFormats: { mon: ['퀴즈', '노래'] } }] };
  // 옛 칸은 전환 앞 날(12-07 월 — 항목의 mon 목록)의 형식이다
  assert.deepEqual(T.everySlots(옛칸).map((s) => `${s.time} ${s.format}`), ['08:00 손글씨이름', '12:00 퀴즈', '13:00 참여그래픽', '20:00 이야기']);
});

test('12-09 핵심 등급 GD2 — dailyTimes 없이 dailyTimesFrom만 남은 손상 원장도 꼴 검사가 잡는다', () => {
  const 글 = T.checkAccount('k', { brand: 'LAB', dailyTimesFrom: '2026-12-1' }).join('\n');
  assert.match(글, /k: dailyTimes undefined — 「HH:MM」/);
  assert.match(글, /k: dailyTimesFrom 「2026-12-1」/);
  assert.match(T.checkAccount('k', { brand: 'LAB', dailyTimesFrom: '2026-12-01' }).join('\n'), /dailyTimes undefined/, '날짜 꼴이 맞아도 dailyTimes 누락');
  assert.deepEqual(T.checkAccount('k', { brand: 'PULSE', dailyTimesFrom: '2026-12-1' }), [], 'LAB만 본다');
});

test('2026-12-10 r2 — GE2 dailyTimesFrom + dailyHistory만 있는 계정 · GE3 시간표 없는 계정의 dailyFrom 달력 · GC11 lab-us-youtube 11-20 앞 13시 이력', () => {
  const 옛 = [{ before: '2026-12-01', dailyTimes: ['13:00'], dailyFormats: ['이야기'] }];
  assert.deepEqual(T.checkAccount('a', { brand: 'LAB', dailyTimesFrom: '미정', dailyHistory: 옛 }), []);
  assert.equal(T.checkAccount('a', { brand: 'LAB', dailyTimesFrom: '2026-1-1', dailyHistory: 옛 }).length, 1, '여는 날 꼴은 본다');
  assert.ok(T.checkAccount('a', { brand: 'LAB', dailyTimesFrom: '미정' }).some((x) => /dailyTimes/.test(x)), 'dailyHistory도 없으면 예전처럼 누락 오류');
  assert.equal(T.checkAccount('a', { brand: 'LAB', dailyFrom: '2026-02-30' }).length, 1);
  assert.deepEqual(T.checkAccount('a', { brand: 'LAB', dailyFrom: '2026-02-28' }), []);
  const 원장 = require('../docs/마케팅/sns-계정.json').accounts;
  assert.deepEqual(T.checkLedger(원장), []);
  const us = 원장['lab-us-youtube'];
  assert.deepEqual(T.slotsOn(us, '2026-11-15'), [{ time: '13:00', format: '이야기' }], '11-20 앞 현지 13시 미국 판본');
  assert.deepEqual(T.slotsOn(us, '2026-12-10'), [{ time: '21:00', format: '노래' }]);
});

test('2026-12-09 r3 GA3 — dailyTimesFrom 단독 예외는 비지 않은 dailyHistory일 때만', () => {
  assert.match(T.checkAccount('k', { brand: 'LAB', dailyTimesFrom: '2026-12-01', dailyHistory: [] }).join(), /dailyTimes undefined/);
});

test('요일별 null은 휴무이고 형식이 없는 기존 계정과 구분한다', () => {
  const a = { brand: 'LAB', dailyTimes: ['08:00', '20:00'], dailyFormats: ['손글씨이름', '이야기'],
    dailyWeekdayFormats: { mon: [null, '이야기'], wed: ['손글씨이름', '이야기'], fri: ['참여그래픽', null] } };
  assert.deepEqual(T.checkAccount('lab', a), []);
  const 월 = '2026-12-21';
  const 밤 = { time: '20:00', format: '이야기' };
  assert.deepEqual(T.allSlots(a, 월), [밤]);
  assert.deepEqual(T.slotsOn(a, 월), [밤]);
  assert.deepEqual(T.slotsOn(a, '2026-12-23'), [{ time: '08:00', format: '손글씨이름' }, 밤]);
  const 금 = '2026-12-25';
  const [아침] = T.slotsOn(a, 금);
  assert.deepEqual(아침, { time: '08:00', format: '참여그래픽' });
  assert.equal(T.slotKey('lab', a, 아침, 금), 'lab 8시');
  assert.equal(T.slotKey('lab', a, 밤, 월), 'lab');
  const 아침만 = { ...a, dailyWeekdayFormats: Object.fromEntries(T.WEEKDAYS.map((wd) => [wd, ['참여그래픽', null]])) };
  assert.equal(T.slotKey('lab', 아침만, 아침, 금), 'lab');
  const 시각 = 월 + 'T08:00:00+09:00';
  assert.deepEqual(T.slotFor(시각, a), 밤);
  for (const 옵션 of [{}, { 열린칸만: true, 돌아서: true }]) assert.deepEqual(T.slotAt(시각, a, 옵션).slot, 밤);
  assert.deepEqual(T.slotsOn({ ...a, dailyTimesFrom: '미정' }, '2026-12-25'), []);
  assert.deepEqual(T.slotsOn({ dailyTimes: ['08:00'] }, 월), [{ time: '08:00', format: null }]);
  for (const mon of [[null, null], [null, ''], [null, '모르는형식'], [null, ' 이야기'], [null, 1]]) {
    assert.match(T.checkAccount('lab', { ...a, dailyWeekdayFormats: { mon } }).join('\n'), /dailyWeekdayFormats.mon/);
  }
  assert.ok(T.checkAccount('lab', { ...a, dailyFormats: [null, '이야기'] }).length);
  const 이력 = { dailyTimes: ['20:00'], dailyFormats: ['이야기'], dailyHistory: [{ ...a, before: '2026-12-22' }] };
  assert.deepEqual(T.everySlots(이력), [{ time: '08:00', format: '손글씨이름' }, 밤]);
  const 중간 = {
    dailyTimes: ['08:00', '08:30', '13:00', '20:00'], dailyFormats: ['이야기', '이야기', '노래', '퀴즈'],
    dailyWeekdayFormats: { mon: ['이야기', null, '노래', '퀴즈'], tue: [null, '손글씨이름', '노래', '퀴즈'] },
  };
  const [첫칸, 둘째칸] = T.allSlots(중간, 월);
  assert.equal(T.slotKey('lab', 중간, 첫칸, 월), 'lab 08:00');
  assert.equal(T.slotKey('lab', 중간, 둘째칸, 월), 'lab 노래');
  const 매일쉼 = Object.fromEntries(T.WEEKDAYS.map((wd) => [wd, [null, '이야기']]));
  assert.deepEqual(T.everySlots({ ...a, dailyWeekdayFormats: 매일쉼 }), [밤]);
});
