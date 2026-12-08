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
  assert.deepEqual(T.checkAccount('lab-old', { brand: 'LAB', dailyFrom: '2026-11-3' }), []);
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
  assert.deepEqual(T.checkAccount('lab-old', { brand: 'LAB', dailyFrom: '2026-11-3' }), []);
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
