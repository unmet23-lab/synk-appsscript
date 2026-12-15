'use strict';
// LAB 돌림표(tools/lib/돌림.js · tools/돌림표.js — 2026-11-10 LAB 하루 두 편 · 39계정 설계 1 · 2 · 3 · 22)와 계정 시간대(tools/lib/계정시간.js).
// 임시 폴더의 가짜 원장 · 편 폴더만 읽고 쓴다(docs/마케팅은 건드리지 않는다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const T = require('../tools/lib/계정시간.js');
const 돌림 = require('../tools/lib/돌림.js');

const HOUR = 3600000;
const ver = (keys) => Object.fromEntries(keys.map((k) => [k, { ready: true }]));
const acct = (platform, versionKey, timeZone, extra = {}) => ({ platform, language: extra.language || versionKey.toLowerCase(), versionKey, timeZone,
  dailyTimes: platform === 'telegram' ? ['21:00'] : ['13:00', '21:00'], dailyFormats: platform === 'telegram' ? ['퀴즈'] : ['이야기', '퀴즈'], ...extra });
// 예전에 씨앗이 올린 원본(점검이 오래전에 지남) — 씨앗 판을 기존 판으로 준다
const seeded = (ids, format, keys, seedAccount = 'seed-ig') => ({
  originals: ids.map((id) => ({ id, format, versions: ver(keys) })),
  existing: ids.map((id, i) => ({ original: id, account: seedAccount, time: `2026-10-${String(10 + i).padStart(2, '0')}T21:00:00+09:00` })),
});

test('계정 시간대 — 현지 날짜 · 현지 시각 · 서머타임 · 판 시각 꼴', () => {
  // 뉴욕 11-20 21:00(표준시 −05:00) = 한국 11-21 11:00
  const ms = T.zonedMs('2026-11-20', '21:00', 'America/New_York');
  assert.equal(T.isoAt(ms, 'America/New_York'), '2026-11-20T21:00:00-05:00');
  assert.equal(T.isoAt(ms, 'Asia/Seoul'), '2026-11-21T11:00:00+09:00');
  // 여름(−04:00)과 겨울(−05:00)이 다르다
  assert.equal(T.isoAt(T.zonedMs('2026-07-01', '21:00', 'America/New_York'), 'America/New_York'), '2026-07-01T21:00:00-04:00');
  // 카트만두 +05:45 · 오클랜드 여름 +13:00
  assert.equal(T.isoAt(T.zonedMs('2026-11-20', '13:00', 'Asia/Kathmandu'), 'Asia/Kathmandu'), '2026-11-20T13:00:00+05:45');
  assert.equal(T.isoAt(T.zonedMs('2026-11-20', '21:00', 'Pacific/Auckland'), 'Asia/Seoul'), '2026-11-20T17:00:00+09:00');
  assert.equal(T.localDate(Date.parse('2026-11-20T23:30:00+09:00'), 'Asia/Ulaanbaatar'), '2026-11-20');
  assert.equal(T.localDate(Date.parse('2026-11-21T00:30:00+09:00'), 'Asia/Ulaanbaatar'), '2026-11-20');
  assert.equal(T.validZone('Asia/Seoul'), true);
  assert.equal(T.validZone('Mars/Olympus'), false);
});

test('계정 칸 — 형식 · 시작 전(미정) · 앞 칸 열리는 날 · 칸 이름', () => {
  const a = { dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'], timeZone: 'Asia/Bangkok' };
  assert.deepEqual(T.slotsOn(a, '2026-11-20').map((s) => `${s.time} ${s.format}`), ['13:00 이야기', '21:00 퀴즈']);
  assert.deepEqual(T.slotsOn({ ...a, dailyFrom: '미정' }, '2026-11-20'), []);
  assert.deepEqual(T.slotsOn({ ...a, dailyFrom: '2026-11-21' }, '2026-11-20'), []);
  assert.equal(T.slotsOn({ ...a, dailyFrom: '2026-11-21' }, '2026-11-21').length, 2);
  assert.deepEqual(T.slotsOn({ ...a, dailyTimesFrom: '미정' }, '2026-11-20').map((s) => s.time), ['21:00']);
  // 형식마다 여는 날(11-10) — 나라별 계정은 이야기 칸부터 열고 퀴즈 칸은 닫아 둔다
  assert.deepEqual(T.slotsOn({ ...a, dailyFormatsFrom: { 퀴즈: '미정' } }, '2026-11-20').map((s) => s.time), ['13:00']);
  assert.deepEqual(T.slotsOn({ ...a, dailyFormatsFrom: { 퀴즈: '2026-11-25' } }, '2026-11-24').map((s) => s.time), ['13:00']);
  assert.equal(T.slotsOn({ ...a, dailyFormatsFrom: { 퀴즈: '2026-11-25' } }, '2026-11-25').length, 2);
  assert.deepEqual(T.slotsOn({ ...a, dailyFrom: '미정', dailyFormatsFrom: { 퀴즈: '미정' } }, '2026-11-20'), []);
  assert.deepEqual(T.slotsOn({ dailyTimes: ['21:00'], dailyFormats: ['퀴즈'], dailyFormatsFrom: { 퀴즈: '미정' } }, '2026-11-20'), [], '퀴즈 한 칸뿐인 텔레그램은 칸이 없다');
  assert.equal(T.slotFor('2026-11-20T13:05:00+07:00', a).format, '이야기');
  assert.equal(T.slotFor('2026-11-20T15:00:00+09:00', a).format, '이야기'); // 한국 15:00 = 방콕 13:00
  assert.equal(T.slotFor('2026-11-20T22:00:00+09:00', a).format, '퀴즈'); // 한국 22:00 = 방콕 20:00 — 21:00 칸이 가깝다
  assert.equal(T.slotKey('lab-th-youtube', a, T.allSlots(a)[0]), 'lab-th-youtube 이야기');
  assert.equal(T.slotKey('lab-th-youtube', a, T.allSlots(a)[1]), 'lab-th-youtube');
  assert.equal(T.slotKey('lab-instagram', { dailyTimes: ['12:00', '21:00'] }, { time: '12:00' }), 'lab-instagram 12시');
});

test('틱톡 7곳 · 원본 5편 — 첫날 다섯 곳만 차고(그 뒤 넷 · 다섯), 같은 날 같은 원본이 없고, 계정마다 순서가 다르다', () => {
  const zones = ['Asia/Ulaanbaatar', 'Asia/Yangon', 'America/Mexico_City', 'Asia/Almaty', 'Asia/Bangkok', 'Asia/Jakarta', 'Asia/Ho_Chi_Minh'];
  const accounts = Object.fromEntries(zones.map((z, i) => [`tt${i}`, acct('tiktok', `C${i}`, z)]));
  accounts['seed-ig'] = acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' });
  const { originals, existing } = seeded(['s1', 's2', 's3', 's4', 's5'], '이야기', zones.map((_, i) => `C${i}`));
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 5 });
  const story = r.cells.filter((c) => c.format === '이야기' && c.account.startsWith('tt'));
  for (const day of r.range) {
    const today = story.filter((c) => c.day === day);
    const used = today.filter((c) => c.original).map((c) => c.original);
    // 멕시코(서쪽 하나)의 그날 저녁 판은 동쪽 여섯의 다음 날 아침 판과 10~13시간이라 그 원본은 다음 날 하루 빠진다 — 원본이 늘기 전엔 넷
    if (day === r.range[0]) assert.equal(used.length, 5, `${day}: 첫날은 다섯 곳`);
    else assert.ok(used.length === 4 || used.length === 5, `${day}: ${used.length}곳`);
    assert.equal(new Set(used).size, used.length, `${day}: 같은 날 같은 원본 없음`);
    for (const c of today.filter((x) => !x.original)) assert.match(c.why, /겹침|다 올림/);
  }
  // 20시간 안에 같은 원본이 틱톡 둘에 안 나간다
  const filled = story.filter((c) => c.original);
  for (const x of filled) for (const y of filled) if (x !== y && x.original === y.original) assert.ok(Math.abs(x.ms - y.ms) >= 20 * HOUR, `${x.account}·${y.account} ${x.original}`);
  // 한 계정이 같은 원본을 두 번 올리지 않는다
  for (const k of Object.keys(accounts)) { const mine = filled.filter((c) => c.account === k).map((c) => c.original); assert.equal(new Set(mine).size, mine.length, k); }
  // 순서 섞기: 첫날 계정마다 다른 원본, 그리고 같은 입력이면 늘 같은 표
  const again = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 5 });
  assert.deepEqual(again.cells.map((c) => c.original), r.cells.map((c) => c.original));
});

test('유튜브 — 언어가 다른 판은 같은 날 여러 채널(다섯까지), 같은 언어 판은 20시간 안에 둘이 안 된다', () => {
  const accounts = {
    us: acct('youtube', 'US', 'America/New_York', { language: 'en' }), ca: acct('youtube', 'CA', 'America/Toronto', { language: 'en' }),
    au: acct('youtube', 'AU', 'Australia/Sydney', { language: 'en' }), th: acct('youtube', 'TH', 'Asia/Bangkok', { language: 'th' }),
    jp: acct('youtube', 'JP', 'Asia/Tokyo', { language: 'ja' }), vn: acct('youtube', 'VN', 'Asia/Ho_Chi_Minh', { language: 'vi' }),
    'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
  };
  const { originals, existing } = seeded(['q1', 'q2'], '퀴즈', ['US', 'CA', 'AU', 'TH', 'JP', 'VN']);
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 2 });
  const quiz = r.cells.filter((c) => c.format === '퀴즈' && c.original && accounts[c.account].platform === 'youtube');
  const day1 = quiz.filter((c) => c.day === '2026-11-20');
  assert.equal(day1.length, 5, '원본 둘이면 영어 셋 가운데 둘(원본마다 하나) + 태국 · 일본 · 베트남 셋');
  assert.equal(day1.filter((c) => accounts[c.account].language === 'en').length, 2);
  for (const x of quiz) for (const y of quiz) {
    if (x === y || x.original !== y.original) continue;
    if (accounts[x.account].language === accounts[y.account].language) assert.ok(Math.abs(x.ms - y.ms) >= 20 * HOUR, `${x.account}·${y.account}`);
  }
  // 한 원본이 하루 다섯 채널을 넘지 않는다(youtubeCap)
  const capped = 돌림.plan({ accounts, originals: originals.slice(0, 1), existing: existing.slice(0, 1), from: '2026-11-20', days: 1, cfg: { youtubeCap: 2 } });
  assert.equal(capped.cells.filter((c) => c.original && c.format === '퀴즈').length, 2);
});

test('유튜브 자리 내주기 — 다섯이 찬 원본에서 다른 언어 칸을 옮겨도 같은 언어 둘이 한 원본을 받지 않는다(11-10 Fable 검수 재현 꼴)', () => {
  // 유튜브 일곱(스페인어 둘) · 원본 둘 · 채널 다섯 한도. 계정 이름에 따라 섞는 순서가 바뀌므로 이름을 바꿔 가며 본다(고치기 전: 60번에 5번 겹침).
  const yt = (language, extra = {}) => ({ platform: 'youtube', language, versionKey: 'X', timeZone: 'Asia/Seoul', dailyTimes: ['13:00'], dailyFormats: ['이야기'], ...extra });
  const originals = ['가', '나'].map((id) => ({ id, format: '이야기', versions: ver(['X']) }));
  for (let n = 0; n < 60; n++) {
    const accounts = { [`seed${n}`]: yt('ko', { seed: true }), [`a${n}`]: yt('ja'), [`b${n}`]: yt('vi'), [`c${n}`]: yt('id'), [`d${n}`]: yt('th'), [`es1_${n}`]: yt('es'), [`es2_${n}`]: yt('es'),
      tk: { ...yt('mn', { seed: true, blocked: '시험 밖' }), platform: 'tiktok' } };
    const existing = [{ original: '가', account: 'tk', time: '2026-11-01T13:00:00+09:00' }, { original: '나', account: 'tk', time: '2026-11-02T13:00:00+09:00' }];
    const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-13', days: 1 });
    const by = new Map();
    for (const c of r.cells) if (c.original) by.set(`${c.original}|${accounts[c.account].language}`, (by.get(`${c.original}|${accounts[c.account].language}`) || 0) + 1);
    for (const [k, v] of by) assert.equal(v, 1, `${n}번째 이름: ${k}가 ${v}곳`);
  }
});

test('유튜브 하루 다섯 — 현지 날짜 이름이 아니라 흐른 24시간으로 센다(멕시코 저녁 다섯 + 5시간 뒤 오클랜드 다섯이 한 원본을 받지 않는다)', () => {
  // 멕시코 11-20 21:00 = 11-21 03:00Z, 오클랜드 11-21 21:00 = 11-21 08:00Z — 현지 날짜는 다르지만 다섯 시간 차이다(고치기 전: 24시간 안에 열 곳).
  const accounts = { 'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }) };
  for (let i = 0; i < 5; i++) accounts[`mx${i}`] = acct('youtube', 'X', 'America/Mexico_City', { language: `mx-${i}`, dailyFrom: '2026-11-20' });
  for (let i = 0; i < 5; i++) accounts[`nz${i}`] = acct('youtube', 'X', 'Pacific/Auckland', { language: `nz-${i}`, dailyFrom: '2026-11-21' });
  const { originals, existing } = seeded(['q1'], '퀴즈', ['X']);
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 4 });
  const t = r.cells.filter((c) => c.original === 'q1').map((c) => c.ms).sort((x, y) => x - y);
  assert.equal(t.length, 10, '열 곳 모두 언젠가는 받는다(하루 밀릴 뿐)');
  for (let i = 0; i < t.length; i++) assert.ok(t.filter((x) => x >= t[i] && x - t[i] < 24 * HOUR).length <= 5, '어느 24시간에도 다섯까지');
  // 이미 걸려 있는 유튜브 판도 같이 센다 — 앞서 다섯이 걸려 있으면 24시간 안의 새 칸은 못 받는다
  const held = [0, 1, 2, 3, 4].map((i) => ({ original: 'q1', account: `mx${i}`, time: '2026-11-20T21:00:00-06:00' }));
  const next = 돌림.plan({ accounts, originals, existing: [...existing, ...held], from: '2026-11-21', days: 1 });
  const nz = next.cells.filter((c) => c.account.startsWith('nz') && c.format === '퀴즈');
  assert.equal(nz.length, 5);
  assert.equal(nz.filter((c) => c.original).length, 0, '오클랜드 11-21 21:00은 멕시코 판과 다섯 시간 차이라 빈다');
});

test('crowded — 새 시각이 든 구간만 센다(이미 있던 몰림은 새 시각과 상관없으면 막지 않는다)', () => {
  const day = 24 * HOUR;
  const five = [0, 1, 2, 3, 4].map((h) => h * HOUR);
  assert.equal(돌림.crowded(five, 5 * HOUR, 5, day), true, '여섯째가 24시간 안');
  assert.equal(돌림.crowded(five, 24 * HOUR, 5, day), false, '첫 판에서 꼭 24시간 뒤는 새 구간');
  assert.equal(돌림.crowded(five, 23 * HOUR, 5, day), true, '첫 판에서 23시간 뒤는 아직 같은 구간');
  assert.equal(돌림.crowded(five.slice(0, 4), 5 * HOUR, 5, day), false, '다섯째는 된다');
  // 이미 여섯이 몰려 있어도(옛 판) 멀리 떨어진 새 시각은 된다
  assert.equal(돌림.crowded([0, 1, 2, 3, 4, 5].map((h) => h * HOUR), 80 * HOUR, 5, day), false);
});

test('씨앗 먼저 — 새 원본은 씨앗이 올리고, 다른 계정은 24시간 뒤 첫 한국 14시 점검 뒤 칸에만', () => {
  const accounts = {
    'seed-tt': acct('tiktok', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyTimes: ['12:00', '20:00'] }),
    jp: acct('youtube', 'JP', 'Asia/Tokyo', { language: 'ja' }), us: acct('youtube', 'US', 'America/New_York', { language: 'en' }),
  };
  const originals = [{ id: 'new', format: '이야기', versions: ver(['MN', 'JP', 'US']), readyFrom: '2026-11-20' }];
  const r = 돌림.plan({ accounts, originals, from: '2026-11-20', days: 3 });
  const story = r.cells.filter((c) => c.format === '이야기' && c.original === 'new');
  const seed = story.find((c) => c.account === 'seed-tt');
  assert.equal(seed.day, '2026-11-20', '씨앗이 첫날(울란바토르 12:00 = 한국 13:00)');
  const checkpoint = 돌림.checkpointOf(seed.ms);
  assert.equal(T.isoAt(checkpoint, 'Asia/Seoul'), '2026-11-21T14:00:00+09:00');
  const jp = story.find((c) => c.account === 'jp');
  // 도쿄 11-21 13:00은 한국 14시 점검 전이라 못 받고 11-22에 받는다
  assert.equal(jp.day, '2026-11-22');
  const us = story.find((c) => c.account === 'us');
  assert.equal(us.day, '2026-11-21', '뉴욕 11-21 13:00 = 한국 11-22 03:00 → 점검 뒤');
  for (const c of story) if (c !== seed) assert.ok(c.ms >= checkpoint);
  // 씨앗이 안 올린 원본은 다른 계정이 못 받는다
  const noSeed = 돌림.plan({ accounts: { jp: accounts.jp }, originals, from: '2026-11-20', days: 2 });
  assert.equal(noSeed.cells.filter((c) => c.original).length, 0);
  assert.match(noSeed.cells.find((c) => c.format === '이야기').why, /씨앗/);
});

test('텔레그램은 21:00 퀴즈 한 편 · 시작 전 계정은 칸이 없다 · 이미 있는 판은 칸을 차지하고 되풀이를 막는다', () => {
  const accounts = {
    tg: acct('telegram', 'UZ', 'Asia/Tashkent', { language: 'uz' }),
    later: acct('facebook', 'NP', 'Asia/Kathmandu', { dailyFrom: '미정' }),
    fb: acct('facebook', 'KH', 'Asia/Phnom_Penh'),
    'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
  };
  const story = seeded(['s1', 's2'], '이야기', ['UZ', 'NP', 'KH']);
  const quiz = seeded(['q1', 'q2'], '퀴즈', ['UZ', 'NP', 'KH']);
  const existing = [...story.existing, ...quiz.existing, { original: 's1', account: 'fb', time: '2026-11-20T13:00:00+07:00' }];
  const r = 돌림.plan({ accounts, originals: [...story.originals, ...quiz.originals], existing, from: '2026-11-20', days: 2 });
  assert.deepEqual([...new Set(r.cells.filter((c) => c.account === 'tg').map((c) => c.format))], ['퀴즈']);
  assert.equal(r.cells.filter((c) => c.account === 'later').length, 0);
  const fbFirst = r.cells.find((c) => c.account === 'fb' && c.day === '2026-11-20' && c.format === '이야기');
  assert.equal(fbFirst.taken, true);
  assert.equal(r.cells.find((c) => c.account === 'fb' && c.day === '2026-11-21' && c.format === '이야기').original, 's2', '이미 올린 s1은 다시 안 받는다');
});

test('멈춘 원본은 안 쓰고, 예비편은 useSpares일 때만, 판본이 없으면 그 나라 칸은 빈다', () => {
  const accounts = { th: acct('youtube', 'TH', 'Asia/Bangkok'), 'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }) };
  const a = seeded(['bad', 'spare'], '이야기', ['TH']);
  a.originals[0].stopped = true;
  a.originals[1].spare = true;
  const off = 돌림.plan({ accounts, originals: a.originals, existing: a.existing, from: '2026-11-20', days: 1 });
  assert.equal(off.cells.find((c) => c.account === 'th' && c.format === '이야기').original, null);
  const on = 돌림.plan({ accounts, originals: a.originals, existing: a.existing, from: '2026-11-20', days: 1, useSpares: true });
  assert.equal(on.cells.find((c) => c.account === 'th' && c.format === '이야기').original, 'spare');
  const none = 돌림.plan({ accounts, originals: [{ id: 'x', format: '이야기', versions: ver(['JP']) }], existing: [{ original: 'x', account: 'seed-ig', time: '2026-10-01T21:00:00+09:00' }], from: '2026-11-20', days: 1 });
  assert.equal(none.cells.find((c) => c.account === 'th' && c.format === '이야기').why, 'TH 판본이 검수를 넘긴 이야기 원본 없음 — TH 판본이 아직 못 듦 1편(판본 없음)');
  // 받을 원본이 남았는데 그 판본이 검수 전이거나 쓸날 전이면 「다 올림」이 아니라 그 까닭을 말한다(11-11 — 지마를 받은 채널의 화날때 판본이 검수 전)
  const seedPlate = (id, day) => ({ original: id, account: 'seed-ig', time: `2026-10-${day}T21:00:00+09:00` });
  const story = (originals, days = 2) => 돌림.plan({ accounts, originals, existing: originals.map((o, i) => seedPlate(o.id, `0${i + 1}`)), from: '2026-11-20', days })
    .cells.filter((c) => c.account === 'th' && c.format === '이야기');
  const half = story([{ id: 'a', format: '이야기', versions: ver(['TH']) }, { id: 'b', format: '이야기', versions: { TH: { ready: false, why: '뜻 검수 전' } } }, { id: 'c', format: '이야기', versions: ver(['TH']), readyFrom: '2026-12-01' }]);
  assert.equal(half[0].original, 'a');
  assert.equal(half[1].why, '안 받은 이야기 원본 2편이 아직 못 나간다 — TH 판본이 아직 못 듦 1편(뜻 검수 전) · 쓸날 전 1편');
  const all = story([{ id: 'a', format: '이야기', versions: ver(['TH']) }]);
  assert.equal(all[1].why, '이 계정이 이야기 원본을 다 올림', '안 받은 원본이 정말 없을 때만 「다 올림」');
});

// ── 명령(tools/돌림표.js) — 임시 원장 · 편 폴더 ──
const tool = path.resolve(__dirname, '..', 'tools', '돌림표.js');
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
// 판본 원고 — 파일이 없거나 게시글 고칠 것이 있으면 그 판본은 돌림에 안 든다(11-11 versionState)
const 원고쓰기 = (dir, key, language = key.toLowerCase(), extra = {}, name = '원고.json') => fs.writeFileSync(path.join(dir, '게시', '판본', key, name),
  JSON.stringify({ brand: 'LAB', platform: 'youtube', language, title: 'One Korean phrase', caption: 'A short Korean phrase for friends only.', ...extra }));

function 마당() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '돌림표-'));
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), '돌림표-캐시-'));
  const L = (platform, cc, tz, extra = {}) => ({ brand: 'LAB', platform, countryCode: cc, language: cc.toLowerCase(), timeZone: tz, dailyLine: 'LAB 나라별',
    dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '퀴즈'], publicProfileComplete: true, postRoute: 'youtube-studio', postRouteVerified: true, ...extra });
  const ledger = { accounts: {
    'lab-instagram': { ...L('instagram', 'MN', 'Asia/Ulaanbaatar', { dailyLine: 'LAB 몽골', dailyTimes: ['12:00', '20:00'], rotationSeed: true }) },
    'lab-th-youtube': L('youtube', 'TH', 'Asia/Bangkok'),
    'lab-jp-youtube': L('youtube', 'JP', 'Asia/Tokyo'),
    'lab-np-facebook': L('facebook', 'NP', 'Asia/Kathmandu', { publicProfileComplete: false }),
    'lab-vn-tiktok': L('tiktok', 'VN', 'Asia/Ho_Chi_Minh', { dailyFrom: '미정' }),
  }, labRotation: { 판본검수: ['뜻', '글자'] } };
  fs.writeFileSync(path.join(root, 'sns-계정.json'), JSON.stringify(ledger));
  // 원본 둘: 이미 몽골 씨앗이 올린 이야기 편 — 태국 · 일본 판본은 검수 통과, 일본 글은 검수 뒤 바뀜(뜻 검수 무효)
  for (const name of ['LAB_가_mn_20261101', 'LAB_나_mn_20261102']) {
    const dir = path.join(root, name);
    fs.mkdirSync(path.join(dir, '게시', '판본', 'TH'), { recursive: true });
    fs.mkdirSync(path.join(dir, '게시', '판본', 'JP'), { recursive: true });
    const 판본 = {};
    for (const k of ['TH', 'JP']) {
      const video = path.join(dir, '게시', '판본', k, 'video.mp4');
      const text = path.join(dir, '게시', '판본', k, '글.json');
      fs.writeFileSync(video, `${name}-${k}-video`);
      fs.writeFileSync(text, JSON.stringify({ 줄: [`${name} ${k}`] }));
      원고쓰기(dir, k);
      판본[k] = { 언어: k.toLowerCase(), 파일: `게시/판본/${k}/video.mp4`, 글: `게시/판본/${k}/글.json`, 원고: { youtube: `게시/판본/${k}/원고.json` },
        검수: { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) } } };
    }
    if (name.includes('나')) fs.writeFileSync(path.join(dir, '게시', '판본', 'JP', '글.json'), JSON.stringify({ 줄: ['고친 글'] }));
    const day = name.includes('가') ? '2026-11-01' : '2026-11-02';
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 슬롯: day, 돌림: { 형식: '이야기', 판본 },
      판: [{ 계정: 'lab-instagram', 파일: 'x.mp4', 시각: `${day}T13:00:00+09:00`, AI표시: false }] }, null, 2));
    fs.writeFileSync(path.join(dir, '게시', '게시결과.json'), JSON.stringify({ 판: [{ 계정: 'lab-instagram', 상태: '게시됨', 게시물ID: `ig-${name}` }] }));
  }
  const run = (...args) => {
    const r = spawnSync(process.execPath, [tool, '--폴더', root, '--지금', '2026-11-19T12:00:00+09:00', ...args], { encoding: 'utf8', env: { ...process.env, SYNK_ROTATION_DIR: cache } });
    return r;
  };
  return { root, cache, run, cleanup: () => { fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(cache, { recursive: true, force: true }); } };
}

test('돌림표 명령 — 셈 · 쓰기(돌림 판) · 다시 셈해도 겹쳐 쓰지 않음 · 준비 안 된 계정 · 검수 무효 판본', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const plan = m.run('--부터', '2026-11-20', '--일수', '2', '--json');
  assert.equal(plan.status, 0, plan.stderr);
  const j = JSON.parse(plan.stdout);
  assert.equal(j.versions['LAB_나_mn_20261102'].JP.ready, false);
  assert.match(j.versions['LAB_나_mn_20261102'].JP.why, /뜻 검수 뒤 글이 바뀜/);
  assert.ok(j.notReady.some((x) => x.account === 'lab-np-facebook' && x.why.some((w) => /프로필/.test(w))));
  assert.equal(j.cells.some((c) => c.account === 'lab-vn-tiktok'), false, '시작 전(미정) 계정은 칸이 없다');
  const th = j.cells.filter((c) => c.account === 'lab-th-youtube' && c.format === '이야기');
  assert.deepEqual(th.map((c) => Boolean(c.original)), [true, true]);
  const jp = j.cells.filter((c) => c.account === 'lab-jp-youtube' && c.format === '이야기');
  assert.equal(jp.filter((c) => c.original).length, 1, '일본은 검수가 산 판본(가)만');

  const w = m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기');
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /준비\.json에 썼다/);
  const prep = JSON.parse(fs.readFileSync(path.join(m.root, 'LAB_가_mn_20261101', '게시', '준비.json'), 'utf8'));
  const gen = prep.판.filter((p) => p.돌림);
  assert.ok(gen.length >= 1);
  for (const p of gen) {
    assert.match(p.시각, /^2026-11-2[01]T13:00:00\+0[79]:00$/);
    assert.equal(p.AI표시, false);
    assert.match(p.지문, /^[0-9a-f]{64}$/);
    assert.ok(p.원고.endsWith('원고.json'));
  }
  // 다시 쓰면 이미 찬 칸이라 더할 것이 없다
  const again = m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기');
  assert.match(again.stdout, /더할 판 없음/);
  // 장부: 같은 칸 두 번 없음
  const ledger = m.run('--부터', '2026-11-20', '--일수', '2', '--장부', '--json');
  assert.equal(ledger.status, 0, ledger.stderr);
  const rows = JSON.parse(ledger.stdout);
  assert.equal(rows.doubles.length, 0);
  assert.ok(rows.rows.some((r) => r.계정 === 'lab-th-youtube' && r.상태 === '건 전' && r.돌림));
});

test('돌림표 비상 정지 — 멈춤은 안 건 돌림 판을 빼고, 예약된 판은 보이고, 다음 셈에서 그 원본을 쓰지 않는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기').status, 0);
  const file = path.join(m.root, 'LAB_가_mn_20261101', '게시', '준비.json');
  const prep = JSON.parse(fs.readFileSync(file, 'utf8'));
  const booked = prep.판.find((p) => p.돌림);
  // 한 판은 이미 예약됨
  const resultFile = path.join(m.root, 'LAB_가_mn_20261101', '게시', '게시결과.json');
  const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  result.판.push({ 계정: booked.계정, 상태: '예약됨', 시각: booked.시각 });
  fs.writeFileSync(resultFile, JSON.stringify(result));
  const stop = m.run('--멈춤', 'LAB_가_mn_20261101', '--까닭', '첫 판 조회 급락');
  assert.equal(stop.status, 0, stop.stderr);
  assert.match(stop.stdout, /이미 예약된 판 1개/);
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(after.돌림.멈춤.까닭, '첫 판 조회 급락');
  assert.deepEqual(after.판.filter((p) => p.돌림).map((p) => p.계정), [booked.계정], '예약된 판만 남는다');
  const plan = JSON.parse(m.run('--부터', '2026-11-22', '--일수', '2', '--json').stdout);
  assert.equal(plan.cells.some((c) => c.original === 'LAB_가_mn_20261101'), false);
});

test('돌림표 비상 정지 점검 — 사흘 안 씨앗 판의 24시간 배수가 모두 0.3배 밑이면 급락(종료 1), 숫자가 없으면 판정 전', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const dir = path.join(m.root, 'LAB_가_mn_20261101');
  const prep = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8'));
  prep.판[0].시각 = '2026-11-18T13:00:00+09:00'; // 씨앗(인스타 @synk.mn)이 하루 전에 올림
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep));
  const perf = (배수) => fs.writeFileSync(path.join(dir, '게시', '성과.json'), JSON.stringify({ 자동판정: { 판: [{ 계정: 'lab-instagram', 시점: { '24시간': { 평소대비: { 배수 } } } }] } }));
  const before = m.run('--점검', '--json');
  assert.equal(before.status, 0, before.stderr);
  assert.equal(JSON.parse(before.stdout).find((x) => x.piece === 'LAB_가_mn_20261101').verdict, '판정 전');
  perf(0.12);
  const low = m.run('--점검');
  assert.equal(low.status, 1);
  assert.match(low.stdout, /급락 · LAB_가_mn_20261101/);
  perf(2.4);
  assert.equal(m.run('--점검').status, 0);
  // 사흘이 지난 원본도 이번 셈에서 판을 받거나(같은 회차의 --쓰기가 달 판 — 점검이 먼저 돈다) 아직 안 나간 돌림 판이 있으면 본다(11-11).
  // 나 편은 씨앗이 17일 전에 올렸다
  const range = ['--부터', '2026-11-20', '--일수', '2'];
  const seen = () => JSON.parse(m.run('--점검', '--json', ...range).stdout);
  const ahead = seen().find((x) => x.piece === 'LAB_나_mn_20261102');
  assert.ok(ahead && ahead.planned >= 1 && ahead.pending === 0, `판을 달기 전 점검이 이번 셈에서 판을 받을 옛 원본을 본다(${JSON.stringify(seen().map((x) => [x.piece, x.pending, x.planned]))})`);
  assert.match(m.run('--점검', ...range).stdout, /LAB_나_mn_20261102\(이야기\).* · 남은 돌림 판 0 · 이번 셈에서 달 판 \d/);
  assert.equal(m.run(...range, '--쓰기').status, 0);
  const old = seen().find((x) => x.piece === 'LAB_나_mn_20261102');
  assert.ok(old && old.pending >= 1, `안 나간 돌림 판이 남은 오래된 원본(${JSON.stringify(seen().map((x) => [x.piece, x.pending]))})`);
  // 판을 받을 길이 없는 옛 원본(판본이 다 검수 전)은 사흘 창 밖이라 안 본다
  const m2 = 마당();
  t.after(m2.cleanup);
  for (const k of ['TH', 'JP']) fs.writeFileSync(path.join(m2.root, 'LAB_나_mn_20261102', '게시', '판본', k, '글.json'), JSON.stringify({ 줄: ['고친 글'] }));
  const none = JSON.parse(m2.run('--점검', '--json', ...range).stdout);
  assert.equal(none.some((x) => x.piece === 'LAB_나_mn_20261102'), false, '돌림 판도 받을 판도 없으면 사흘 창 밖이라 안 본다');
  assert.ok(none.some((x) => x.piece === 'LAB_가_mn_20261101' && x.planned >= 1));
});

// ── 11-10 Fable 5.2 계획 검수 뒤 더한 것 — 첫 판 시험 · 판정 불가 · 걸린 판 지키기 · 나가지 않는 판 · 「미정」 까닭 ──
const G = 'LAB_가_mn_20261101';
const N = 'LAB_나_mn_20261102';
const 읽기 = (m, name, file = '준비.json') => JSON.parse(fs.readFileSync(path.join(m.root, name, '게시', file), 'utf8'));
const 적기 = (m, name, file, data) => fs.writeFileSync(path.join(m.root, name, '게시', file), JSON.stringify(data, null, 2));
const 원장고침 = (m, change) => {
  const file = path.join(m.root, 'sns-계정.json');
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  change(j.accounts, j);
  fs.writeFileSync(file, JSON.stringify(j));
};

test('첫 판 시험(trial) — 판이 하나도 없을 때만 칸 하나를 받고, 그 뒤 칸은 비운다', () => {
  const accounts = {
    'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
    th: acct('youtube', 'TH', 'Asia/Bangkok', { trial: true }), jp: acct('youtube', 'JP', 'Asia/Tokyo'),
  };
  const s = seeded(['a', 'b', 'c'], '이야기', ['TH', 'JP']);
  const r = 돌림.plan({ accounts, originals: s.originals, existing: s.existing, from: '2026-11-20', days: 3 });
  const th = r.cells.filter((c) => c.account === 'th' && c.format === '이야기');
  assert.deepEqual(th.map((c) => Boolean(c.original)), [true, false, false], '첫 날 칸 하나만');
  for (const c of th.slice(1)) assert.match(c.why, /첫 판 확인 전/);
  assert.equal(r.cells.filter((c) => c.account === 'jp' && c.original).length, 3, '확인된 계정은 그대로 받는다');
  // 이미 판이 있으면(지난 날 것이라도) 새 칸을 받지 않는다
  const again = 돌림.plan({ accounts, originals: s.originals, existing: [...s.existing, { original: 'a', account: 'th', time: '2026-11-19T13:00:00+07:00' }], from: '2026-11-20', days: 3 });
  assert.equal(again.cells.filter((c) => c.account === 'th' && c.original).length, 0);
  // 나가지 않는 판(gone)은 첫 판으로 세지 않는다 — 그 원본만 다시 받지 않는다
  const gone = 돌림.plan({ accounts, originals: s.originals, existing: [...s.existing, { original: 'a', account: 'th', time: '2026-11-19T13:00:00+07:00', gone: true }], from: '2026-11-20', days: 3 });
  const got = gone.cells.filter((c) => c.account === 'th' && c.original);
  assert.equal(got.length, 1);
  assert.notEqual(got[0].original, 'a');
  // 걸리지 않은 채 날이 지난 첫 판(실패 · 못 건 판 — booked: false)은 첫 판으로 세지 않는다(11-11): 다른 원본으로 새 첫 판을 받는다.
  // 걸린 판 · 아직 날이 안 지난 안 건 판은 그대로 「판 하나」다
  const first = (extra) => 돌림.plan({ accounts, originals: s.originals, existing: [...s.existing, { original: 'a', account: 'th', ...extra }], from: '2026-11-20', days: 3 })
    .cells.filter((c) => c.account === 'th' && c.original).map((c) => c.original);
  const missed = first({ time: '2026-11-19T13:00:00+07:00', booked: false });
  assert.equal(missed.length, 1);
  assert.notEqual(missed[0], 'a', '그 원본은 받은 것으로 남는다');
  assert.deepEqual(first({ time: '2026-11-19T13:00:00+07:00', booked: true }), [], '걸린 판은 첫 판이다');
  assert.deepEqual(first({ time: '2026-11-21T13:00:00+07:00', booked: false }), [], '아직 날이 안 지난 안 건 판은 다시 걸 판이다');
});

test('돌림표 명령 — 첫 판 시험 계정(postRouteVerified 「첫판」)은 판 하나만 쓰고, 다시 돌려도 더하지 않는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { acc['lab-th-youtube'].postRouteVerified = '첫판'; });
  const j = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--json').stdout);
  assert.equal(j.notReady.some((x) => x.account === 'lab-th-youtube'), false, '첫 판 시험 계정은 칸을 받는 계정이다');
  const th = j.cells.filter((c) => c.account === 'lab-th-youtube' && c.format === '이야기');
  assert.equal(th.filter((c) => c.original).length, 1);
  assert.match(th.find((c) => !c.original).why, /첫 판 확인 전/);
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기').status, 0);
  const plates = () => [G, N].flatMap((name) => 읽기(m, name).판.filter((p) => p.계정 === 'lab-th-youtube'));
  assert.equal(plates().length, 1);
  const again = m.run('--부터', '2026-11-20', '--일수', '4', '--쓰기');
  assert.equal(again.status, 0, again.stderr);
  assert.equal(plates().length, 1, '첫 판을 확인하기 전에는 다음 판을 쓰지 않는다');
  원장고침(m, (acc) => { acc['lab-th-youtube'].postRouteVerified = true; });
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '4', '--쓰기').status, 0);
  assert.equal(plates().length, 2, 'true로 바꾸면 남은 원본을 받는다');
});

test('돌림표 비상 정지 점검 — 씨앗 과반으로 가리고, 숫자를 볼 씨앗이 없으면 「판정 불가」, 안 나간 씨앗 판은 세지 않는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const seeds = ['lab-instagram', 'lab-facebook', 'lab-tiktok'];
  원장고침(m, (acc) => { acc['lab-facebook'] = { ...acc['lab-instagram'], platform: 'facebook' }; acc['lab-tiktok'] = { ...acc['lab-instagram'], platform: 'tiktok' }; });
  const prep = 읽기(m, G);
  prep.판 = seeds.map((계정) => ({ 계정, 파일: 'x.mp4', 시각: '2026-11-17T13:00:00+09:00', AI표시: false })); // 47시간 전
  적기(m, G, '준비.json', prep);
  const rows = (states) => 적기(m, G, '게시결과.json', { 판: Object.entries(states).map(([계정, 상태]) => ({ 계정, 상태 })) });
  const perf = (multiples) => 적기(m, G, '성과.json', { 자동판정: { 판: Object.entries(multiples).map(([계정, 배수]) => ({ 계정, 시점: { '24시간': { 평소대비: { 배수 } } } })) } });
  const mine = (r) => JSON.parse(r.stdout).find((x) => x.piece === G);
  rows({ 'lab-instagram': '게시됨', 'lab-facebook': '게시됨', 'lab-tiktok': '게시됨' });
  // 40시간이 지났는데 숫자가 하나도 없다 — 판정 전이 아니라 판정 불가
  const none = m.run('--점검', '--json');
  assert.equal(none.status, 0, none.stderr);
  assert.equal(mine(none).verdict, '판정 불가');
  assert.deepEqual([mine(none).known, mine(none).seeds], [0, 3]);
  const said = m.run('--점검');
  assert.match(said.stdout, /! 판정 불가 · LAB_가_mn_20261101/);
  assert.match(said.stdout, /24시간 숫자 없음\(47시간\)/);
  assert.match(said.stdout, /눈으로 보고/);
  // 셋 가운데 둘이 0.3배 밑 → 급락(종료 1)
  perf({ 'lab-instagram': 0.1, 'lab-facebook': 0.2, 'lab-tiktok': 2 });
  const low = m.run('--점검');
  assert.equal(low.status, 1);
  assert.match(low.stdout, /급락 · LAB_가_mn_20261101.*판정할 수 있는 씨앗 3\/3/);
  // 셋 가운데 하나만 낮으면 괜찮음
  perf({ 'lab-instagram': 0.1, 'lab-facebook': 2, 'lab-tiktok': 2 });
  const ok = m.run('--점검', '--json');
  assert.equal(ok.status, 0);
  assert.equal(mine(ok).verdict, '괜찮음');
  // 숫자가 하나뿐이고 그것이 낮으면 급락 — 줄에 1/3이 보인다
  perf({ 'lab-instagram': 0.1 });
  const one = m.run('--점검');
  assert.equal(one.status, 1);
  assert.match(one.stdout, /판정할 수 있는 씨앗 1\/3/);
  assert.match(one.stdout, /하나뿐이면 그 씨앗 글을 먼저 눈으로/);
  // 씨앗 판이 안 나갔으면(실패 · 건 전) 성과 숫자가 있어도 세지 않는다
  rows({ 'lab-instagram': '실패' });
  const gone = m.run('--점검');
  assert.equal(gone.status, 0);
  assert.match(gone.stdout, /판정 불가/);
  assert.match(gone.stdout, /lab-instagram 안 나감\(실패\)/);
  assert.match(gone.stdout, /lab-facebook 안 나감\(건 전\)/);
});

test('돌림표 — --다시 · --멈춤은 걸린 판(거는 중 · 다른 작업본이 표에 잡은 판)을 지우지 않는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기').status, 0);
  const before = 읽기(m, G).판.filter((p) => p.돌림);
  const th = before.find((p) => p.계정 === 'lab-th-youtube');
  const jp = before.find((p) => p.계정 === 'lab-jp-youtube');
  assert.ok(th && jp, '가 편에 태국 · 일본 판이 있다');
  // 태국 판은 이 작업본에서 거는 중
  const res = 읽기(m, G, '게시결과.json');
  res.판.push({ 계정: th.계정, 상태: '거는 중', 거는중: '2026-11-19T11:30:00+09:00', 시각: th.시각 });
  적기(m, G, '게시결과.json', res);
  // 일본 판은 다른 작업본(지금은 읽을 수 없다)이 칸 장부에 예약됨으로 적었다
  fs.mkdirSync(path.join(m.root, '.게시장부'), { recursive: true });
  fs.writeFileSync(path.join(m.root, '.게시장부', '칸.json'), JSON.stringify({ 칸: { [`lab-jp-youtube|${jp.시각.slice(0, 10)}|13:00`]: { 편: G, 상태: '예약됨', 때: '2026-11-19T02:00:00.000Z', 자리: path.join(m.root, '없는-작업본') } }, 풀림: [] }));
  const replan = m.run('--부터', '2026-11-20', '--일수', '2', '--다시', '--쓰기');
  assert.equal(replan.status, 0, replan.stderr);
  const after = 읽기(m, G).판.filter((p) => p.돌림);
  assert.deepEqual(after.filter((p) => p.계정 === th.계정).map((p) => p.시각), [th.시각]);
  assert.deepEqual(after.filter((p) => p.계정 === jp.계정).map((p) => p.시각), [jp.시각]);
  const ledger = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--장부', '--json').stdout);
  assert.equal(ledger.rows.find((r) => r.원본 === G && r.계정 === th.계정).상태, '거는 중');
  assert.equal(ledger.rows.find((r) => r.원본 === G && r.계정 === jp.계정).상태, '예약됨(다른 작업본)');
  assert.equal(ledger.doubles.length, 0);
  const stop = m.run('--멈춤', G, '--까닭', '시험');
  assert.equal(stop.status, 0, stop.stderr);
  assert.match(stop.stdout, /거는 중인 판 1개/);
  assert.match(stop.stdout, /이미 예약된 판 1개/);
  assert.deepEqual(읽기(m, G).판.filter((p) => p.돌림).map((p) => p.계정).sort(), [jp.계정, th.계정].sort());
});

test('돌림표 — 나가지 않는 판(취소됨 · 지움)은 칸을 비우되 그 계정에 그 원본을 다시 주지 않는다 · 한 계정의 여러 줄은 걸린 줄로 읽는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기').status, 0);
  const th = 읽기(m, G).판.find((p) => p.계정 === 'lab-th-youtube' && p.돌림);
  const day = th.시각.slice(0, 10);
  const res = 읽기(m, G, '게시결과.json');
  res.판.push({ 계정: th.계정, 상태: '취소됨', 방법: '작업실', 작업: 'job-1' });
  적기(m, G, '게시결과.json', res);
  const cellsOf = (r) => JSON.parse(r.stdout).cells.filter((c) => c.account === th.계정 && c.format === '이야기');
  const plan = cellsOf(m.run('--부터', '2026-11-20', '--일수', '6', '--json'));
  assert.equal(plan.some((c) => c.original === G), false, '취소된 원본을 다시 받지 않는다');
  assert.notEqual(plan.find((c) => c.day === day).why, '이미 찬 칸', '그 칸은 비어 있다');
  // --다시가 취소된 돌림 판을 빼도(게시결과 줄만 남는다) 다시 주지 않는다
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--다시', '--쓰기').status, 0);
  assert.equal(읽기(m, G).판.some((p) => p.계정 === th.계정), false);
  assert.equal(cellsOf(m.run('--부터', '2026-11-20', '--일수', '6', '--json')).some((c) => c.original === G), false);
  // 여러 줄: 취소됨(옛 작업) 뒤에 예약됨(새 작업) — 걸린 판으로 읽어 --다시에도 남는다
  const other = 읽기(m, N).판.find((p) => p.계정 === th.계정 && p.돌림);
  assert.ok(other, '나 편에 태국 판이 있다');
  const res2 = 읽기(m, N, '게시결과.json');
  res2.판.push({ 계정: th.계정, 상태: '취소됨', 방법: '작업실', 작업: 'job-2' }, { 계정: th.계정, 상태: '예약됨', 방법: '작업실', 작업: 'job-3', 시각: other.시각 });
  적기(m, N, '게시결과.json', res2);
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--다시', '--쓰기').status, 0);
  assert.deepEqual(읽기(m, N).판.filter((p) => p.계정 === th.계정).map((p) => p.시각), [other.시각]);
  const ledger = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--장부', '--json').stdout);
  assert.equal(ledger.rows.find((r) => r.원본 === N && r.계정 === th.계정).상태, '예약됨');
});

test('돌림표 — 같은 이야기를 다른 편 폴더로 낸 계정(「돌림」.같은이야기)은 이 원본을 다시 받지 않는다(11-10 지마 — 영어 · 간체 · 버마어 판이 다른 폴더로 나갔다)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const 짝 = 'LAB_가_20261102';
  fs.mkdirSync(path.join(m.root, 짝, '게시'), { recursive: true });
  적기(m, 짝, '준비.json', { 브랜드: 'LAB', 슬롯: '2026-11-06', 판: [
    { 계정: 'lab-th-youtube', 파일: 'y.mp4', 시각: '2026-11-06T21:00:00+09:00', AI표시: false },
    { 계정: 'lab-jp-youtube', 파일: 'z.mp4', 시각: '2026-11-06T21:00:00+09:00', AI표시: false }] });
  적기(m, 짝, '게시결과.json', { 판: [{ 계정: 'lab-th-youtube', 상태: '게시됨', 게시물ID: 'yt-1' }, { 계정: 'lab-jp-youtube', 상태: '취소됨' }] });
  const cellsOf = (account) => {
    const r = m.run('--부터', '2026-11-20', '--일수', '6', '--json');
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout).cells.filter((c) => c.account === account && c.format === '이야기');
  };
  assert.ok(cellsOf('lab-th-youtube').some((c) => c.original === G), '같은이야기를 적기 전에는 태국 채널이 가 편을 받는다');
  const prep = 읽기(m, G);
  prep.돌림.같은이야기 = [짝];
  적기(m, G, '준비.json', prep);
  const th = cellsOf('lab-th-youtube');
  assert.equal(th.some((c) => c.original === G), false, '다른 폴더로 같은 이야기를 받은 계정은 이 원본을 다시 받지 않는다');
  assert.ok(th.some((c) => c.original === N), '다른 원본은 그대로 받는다');
  assert.ok(cellsOf('lab-jp-youtube').some((c) => c.original === G), '그 편이 취소된 계정은 받은 것으로 치지 않는다');
  // 없는 폴더 이름은 셈을 멈춘다(조용히 넘기면 같은 이야기가 또 나간다)
  prep.돌림.같은이야기 = ['LAB_없는편_20261101'];
  적기(m, G, '준비.json', prep);
  const bad = m.run('--부터', '2026-11-20', '--일수', '2', '--json');
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /같은이야기/);
});

test('돌림표 — 「미정」 까닭 · 앞 칸이 닫힌 계정 · --준비무시는 셈만(--쓰기와 함께 못 쓴다)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { acc['lab-jp-youtube'].dailyTimesFrom = '미정'; });
  const j = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--json').stdout);
  assert.ok(j.notReady.some((x) => x.account === 'lab-vn-tiktok' && x.why.some((w) => /시작 날 미정/.test(w))));
  assert.deepEqual(j.closedStory, [{ account: 'lab-jp-youtube', closed: ['13:00 이야기'] }]);
  assert.deepEqual([...new Set(j.cells.filter((c) => c.account === 'lab-jp-youtube').map((c) => c.slot))], ['21:00']);
  // --준비무시: 준비 안 된 계정 · 「미정」 칸까지 셈에 넣되, 까닭은 원장 값 그대로 적는다
  const loose = m.run('--부터', '2026-11-20', '--일수', '2', '--준비무시');
  assert.equal(loose.status, 0, loose.stderr);
  assert.match(loose.stdout, /\(--준비무시 — 셈만 해 본 것\) 실제로는 칸을 못 받는 계정 2/);
  assert.match(loose.stdout, /lab-vn-tiktok\(시작 날 미정\(dailyFrom\)\)/);
  assert.match(loose.stdout, /lab-np-facebook\(프로필 빈 칸/);
  assert.match(loose.stdout, /실제로는 닫힌 칸이 있는 계정 1/);
  const lj = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--준비무시', '--json').stdout);
  assert.ok(lj.cells.some((c) => c.account === 'lab-vn-tiktok'));
  assert.ok(lj.cells.some((c) => c.account === 'lab-jp-youtube' && c.slot === '13:00'));
  // --쓰기와 함께면 거절하고 아무것도 쓰지 않는다
  const before = fs.readFileSync(path.join(m.root, G, '게시', '준비.json'), 'utf8');
  const refused = m.run('--부터', '2026-11-20', '--일수', '2', '--준비무시', '--쓰기');
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /셈만 해 보는 길/);
  assert.equal(fs.readFileSync(path.join(m.root, G, '게시', '준비.json'), 'utf8'), before);
});

// ── 같은 언어 묶음(돌림 ⑥ — 유호님 11-10 지적 — 같은 언어를 쓰는 나라 계정끼리 같은 영상이 겹치지 않게) ──
test('같은 언어 묶음 — 같은 원본은 24시간 안에 둘이 받지 않고(필리핀은 판이 필리핀어여도 영어 묶음), 묶음표 · 겹침 확인', () => {
  const en = (versionKey, timeZone, extra = {}) => acct('youtube', versionKey, timeZone, { language: 'en', ...extra });
  const accounts = {
    us: en('US', 'America/New_York'), ca: en('CA', 'America/Toronto'), au: en('AU', 'Australia/Sydney'), nz: en('NZ', 'Pacific/Auckland'),
    ph: acct('youtube', 'PH', 'Asia/Manila', { language: 'fil', group: 'en' }), th: acct('youtube', 'TH', 'Asia/Bangkok'),
    mx: acct('youtube', 'MX', 'America/Mexico_City', { language: 'es' }), py: acct('youtube', 'PY', 'America/Asuncion', { language: 'es' }),
    'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
  };
  assert.deepEqual(돌림.bundlesOf(accounts).map((b) => `${b.platform}|${b.group}|${b.accounts.join(',')}`), ['youtube|en|us,ca,au,nz,ph', 'youtube|es|mx,py']);
  // 시드니 13:00 → 다음 날 오클랜드 13:00은 22시간 — 예전 20시간 셈은 넘겼지만 같은 언어 묶음은 24시간
  const au = [{ account: 'au', platform: 'youtube', language: 'en', group: 'en', ms: T.zonedMs('2026-11-20', '13:00', 'Australia/Sydney') }];
  assert.equal(돌림.clashes(au, accounts.nz, T.zonedMs('2026-11-21', '13:00', 'Pacific/Auckland'), 돌림.DEFAULTS), true);
  assert.equal(돌림.clashes(au, accounts.nz, T.zonedMs('2026-11-22', '13:00', 'Pacific/Auckland'), 돌림.DEFAULTS), false);
  assert.equal(돌림.clashes(au, accounts.ph, T.zonedMs('2026-11-20', '13:00', 'Asia/Manila'), 돌림.DEFAULTS), true, '필리핀도 영어 묶음');
  assert.equal(돌림.clashes(au, accounts.th, T.zonedMs('2026-11-20', '13:00', 'Asia/Bangkok'), 돌림.DEFAULTS), false, '말이 다른 유튜브 판은 같은 날 된다');
  const keys = ['US', 'CA', 'AU', 'NZ', 'PH', 'TH', 'MX', 'PY'];
  const { originals, existing } = seeded(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'], '이야기', keys);
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 6 });
  const filled = r.cells.filter((c) => c.original && c.format === '이야기');
  let pairs = 0;
  for (const x of filled) for (const y of filled) {
    if (x === y || x.original !== y.original || !돌림.sameGroup(accounts[x.account], accounts[y.account], 'youtube')) continue;
    pairs += 1;
    assert.ok(Math.abs(x.ms - y.ms) >= 24 * HOUR, `${x.account} · ${y.account} ${x.original}: ${Math.abs(x.ms - y.ms) / HOUR}시간`);
  }
  assert.ok(pairs > 0, '같은 원본을 묶음의 여러 계정이 (날을 띄워) 받는다');
  assert.ok(filled.some((c) => c.account === 'ph'));
  assert.deepEqual(돌림.overlaps(r.plates, accounts), []);
  // 원본 여덟 · 엿새면 영어 다섯 곳의 이야기 서른 칸 가운데 스물아홉이 찬다(24시간을 띄우느라 동쪽 계정으로 넘어가는 차례에서 하루를 쉰다 —
  // 새 원본이 날마다 들어오는 실제 흐름에서는 처음 재고 여섯부터 다 찬다: 11-10 재 본 값 70/70)
  assert.ok(filled.filter((c) => 돌림.groupOf(accounts[c.account]) === 'en').length >= 27);
  // overlaps — 24시간 안이거나 같은 파일인 짝만(말이 다른 계정은 같은 파일이어도 넘어간다)
  const ov = 돌림.overlaps([{ original: 'x', account: 'us', ms: 0, file: 'f1' }, { original: 'x', account: 'ca', ms: 30 * HOUR, file: 'f1' }, { original: 'x', account: 'au', ms: 60 * HOUR, file: 'f2' },
    { original: 'x', account: 'nz', ms: 70 * HOUR, file: 'f3' }, { original: 'x', account: 'th', ms: 0, file: 'f1' }, { original: 'y', account: 'ph', ms: 0, file: 'f1' }], accounts);
  assert.deepEqual(ov.map((o) => `${o.a}·${o.b}:${o.hours}:${o.sameFile}`), ['us·ca:30:true', 'au·nz:10:false']);
});

test('같은 언어 묶음 — 같은 파일(같은 판본 지문 · 같은 판본 키)은 날이 달라도 둘이 받지 않는다', () => {
  const en = (versionKey, timeZone) => acct('youtube', versionKey, timeZone, { language: 'en' });
  const seed = acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' });
  const existing = [{ original: 'x1', account: 'seed-ig', time: '2026-10-10T21:00:00+09:00' }];
  // 미국 · 캐나다 판본이 같은 파일(지문 aaa), 호주는 다른 파일
  const x1 = { id: 'x1', format: '이야기', versions: { US: { ready: true, sha: 'aaa' }, CA: { ready: true, sha: 'aaa' }, AU: { ready: true, sha: 'bbb' } } };
  const p = 돌림.plan({ accounts: { us: en('US', 'America/New_York'), ca: en('CA', 'America/Toronto'), au: en('AU', 'Australia/Sydney'), 'seed-ig': seed }, originals: [x1], existing, from: '2026-11-20', days: 5 });
  const got = p.cells.filter((c) => c.original === 'x1').map((c) => c.account).sort();
  assert.deepEqual(got, ['au', 'us'], '캐나다는 미국과 같은 파일이라 끝까지 못 받는다');
  assert.ok(p.cells.some((c) => c.account === 'ca' && /같은 파일/.test(c.why || '')));
  // 지문이 없어도 같은 판본 키를 둘이 쓰면 같은 파일이다
  const x2 = { id: 'x2', format: '이야기', versions: ver(['EN']) };
  const q = 돌림.plan({ accounts: { a: en('EN', 'America/New_York'), b: en('EN', 'Europe/London'), 'seed-ig': seed }, originals: [x2], existing: [{ original: 'x2', account: 'seed-ig', time: '2026-10-10T21:00:00+09:00' }], from: '2026-11-20', days: 5 });
  assert.equal(q.cells.filter((c) => c.original === 'x2').length, 1);
  // 이미 있는 판의 지문(existing file)도 센다 — 손으로 단 미국 판과 같은 파일인 캐나다 판본
  const x3 = { id: 'x3', format: '이야기', versions: { CA: { ready: true, sha: 'ccc' } } };
  const r = 돌림.plan({ accounts: { us: en('US', 'America/New_York'), ca: en('CA', 'America/Toronto'), 'seed-ig': seed }, originals: [x3],
    existing: [{ original: 'x3', account: 'seed-ig', time: '2026-10-10T21:00:00+09:00' }, { original: 'x3', account: 'us', time: '2026-11-01T13:00:00-05:00', file: 'ccc' }], from: '2026-11-20', days: 3 });
  assert.equal(r.cells.filter((c) => c.original === 'x3').length, 0);
});

test('씨앗 판이 걸리지 않은 채 지나갔으면 씨앗 첫 판으로 세지 않는다 — 나가지 않은 판의 24시간 뒤를 다른 계정의 문으로 삼지 않는다(11-11 P3-1)', () => {
  const accounts = { th: acct('youtube', 'TH', 'Asia/Bangkok'), 'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
    'seed-fb': acct('facebook', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }) };
  const originals = [{ id: 'a', format: '이야기', versions: ver(['TH', 'MN']) }];
  const th = (existing) => 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 2 }).cells.filter((c) => c.account === 'th' && c.format === '이야기');
  const seedPlate = (extra) => ({ original: 'a', account: 'seed-ig', time: '2026-11-18T21:00:00+09:00', ...extra });
  assert.equal(th([seedPlate({ booked: true })])[0].original, 'a', '나간 씨앗 판은 씨앗 첫 판이다');
  assert.equal(th([seedPlate({})])[0].original, 'a', '걸렸는지 모르는 판(옛 꼴)은 예전처럼 센다');
  const missed = th([seedPlate({ booked: false })]);
  assert.equal(missed.some((c) => c.original), false, '걸리지 않은 채 지나간 씨앗 판뿐이면 다른 계정은 기다린다');
  assert.match(missed[0].why, /씨앗 계정이 아직/);
  // 다른 씨앗 판이 나갔으면 그 판이 씨앗 첫 판이다 — 11-19 13:00에 나간 판의 24시간 뒤 첫 14시(11-20 14:00) 뒤 칸부터
  const other = th([seedPlate({ booked: false }), { original: 'a', account: 'seed-fb', time: '2026-11-19T13:00:00+09:00', booked: true }]);
  assert.deepEqual(other.map((c) => [c.day, c.original]), [['2026-11-20', 'a'], ['2026-11-21', null]]);
});

test('연재 — 같은 차례 번호의 옛 곡을 받은 계정은 그 번호의 고친 곡을 다시 받지 않는다(11-11 P3-4)', () => {
  const accounts = { th: songAcct('youtube', 'TH', 'Asia/Bangkok', { language: 'th' }), jp: songAcct('youtube', 'JP', 'Asia/Tokyo', { language: 'ja' }),
    'seed-ig': songAcct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }) };
  const base = songs(3, ['TH', 'JP']);
  // 둘째 곡을 고쳤다 — 옛 곡 n2는 멈춤, 새 원본 n2b를 같은 차례 번호로
  const originals = [base[0], { ...base[1], stopped: true }, { id: 'n2b', format: '노래', versions: ver(['TH', 'JP']), series: { id: '한글노래', order: 2 } }, base[2]];
  const existing = [...seedPlates(['n1', 'n2', 'n2b', 'n3']),
    { original: 'n1', account: 'th', time: '2026-11-18T21:00:00+07:00' }, { original: 'n2', account: 'th', time: '2026-11-19T21:00:00+07:00' }];
  const got = (k) => 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 4 }).cells.filter((c) => c.account === k && c.format === '노래');
  // 옛 둘째 곡을 받은 태국 채널: 셋째 곡으로 넘어가고 고친 둘째 곡은 받지 않는다
  assert.deepEqual(got('th').map((c) => c.original), ['n3', null, null, null]);
  assert.equal(got('th')[1].why, '이 계정이 노래 원본을 다 올림');
  // 둘째 차례에 아직 안 온 일본 채널: 1 → 고친 둘째 곡 → 3
  assert.deepEqual(got('jp').map((c) => c.original), ['n1', 'n2b', 'n3', null]);
});

test('돌림표 명령 --묶음 — 묶음표 · 나라별판이 같은 파일인 원본 · 판 겹침(--장부도 같이 본다)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => {
    acc['lab-us-youtube'] = { ...acc['lab-th-youtube'], countryCode: 'US', language: 'en', timeZone: 'America/New_York' };
    acc['lab-ca-youtube'] = { ...acc['lab-th-youtube'], countryCode: 'CA', language: 'en', timeZone: 'America/Toronto' };
  });
  const 판본더하기 = (name, key, body) => {
    const dir = path.join(m.root, name);
    fs.mkdirSync(path.join(dir, '게시', '판본', key), { recursive: true });
    const video = path.join(dir, '게시', '판본', key, 'video.mp4');
    const text = path.join(dir, '게시', '판본', key, '글.json');
    fs.writeFileSync(video, body);
    fs.writeFileSync(text, JSON.stringify({ 줄: [`${name} ${key}`] }));
    원고쓰기(dir, key, 'en');
    const prep = 읽기(m, name);
    prep.돌림.판본[key] = { 언어: 'en', 파일: `게시/판본/${key}/video.mp4`, 글: `게시/판본/${key}/글.json`, 원고: { youtube: `게시/판본/${key}/원고.json` },
      검수: { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) } } };
    적기(m, name, '준비.json', prep);
  };
  판본더하기(G, 'US', '영어판 한 파일');
  판본더하기(G, 'CA', '영어판 한 파일'); // 나라별판을 따로 안 만들고 같은 파일을 둘에 넣었다
  판본더하기(N, 'US', '나-미국판');
  판본더하기(N, 'CA', '나-캐나다판');
  const range = ['--부터', '2026-11-20', '--일수', '4'];
  const bad = m.run('--묶음', ...range);
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stdout, /youtube · en\(2\): lab-us-youtube\[US\] · lab-ca-youtube\[CA\]/);
  assert.match(bad.stdout, /나라별판이 같은 파일인 원본 1: LAB_가_mn_20261101 US = CA/);
  assert.match(bad.stdout, /판 겹침.* 0$/m, '셈은 같은 파일을 둘에 주지 않는다');
  const cells = JSON.parse(m.run(...range, '--json').stdout).cells.filter((c) => c.original);
  assert.equal(cells.filter((c) => c.original === G && /-(us|ca)-/.test(c.account)).length, 1, '같은 파일인 가 편은 미국 · 캐나다 가운데 한 곳만');
  assert.equal(cells.filter((c) => c.original === N && /-(us|ca)-/.test(c.account)).length, 2);
  // 캐나다판을 따로 만들면 풀린다
  판본더하기(G, 'CA', '가-캐나다판');
  const ok = m.run('--묶음', ...range);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /나라별판이 같은 파일인 원본 0/);
  assert.equal(m.run(...range, '--쓰기').status, 0);
  const ledger = m.run(...range, '--장부', '--json');
  assert.equal(ledger.status, 0, ledger.stderr);
  assert.deepEqual(JSON.parse(ledger.stdout).sameLanguage, []);
  // 누가 손으로 캐나다 판 시각을 미국 판과 같은 때로 옮기면 장부 · 묶음 확인이 잡는다
  const prep = 읽기(m, G);
  const us = prep.판.find((p) => p.계정 === 'lab-us-youtube');
  const ca = prep.판.find((p) => p.계정 === 'lab-ca-youtube');
  assert.ok(us && ca, '가 편에 미국 · 캐나다 판이 있다');
  assert.ok(Math.abs(Date.parse(us.시각) - Date.parse(ca.시각)) >= 24 * HOUR);
  ca.시각 = us.시각;
  적기(m, G, '준비.json', prep);
  const clash = m.run(...range, '--장부');
  assert.equal(clash.status, 1);
  assert.match(clash.stdout, /! 같은 언어 묶음 겹침: LAB_가_mn_20261101: lab-(us|ca)-youtube · lab-(us|ca)-youtube\(youtube · en · 0시간\)/);
  const again = m.run('--묶음', ...range);
  assert.equal(again.status, 1);
  assert.match(again.stdout, /판 겹침.* 1: LAB_가_mn_20261101/);
});

// ── 나라별 계정은 이야기 칸부터 연다(11-10 유호님 「지금 길로 열어」 뒤) — 퀴즈 칸은 dailyFormatsFrom {퀴즈: 「미정」}으로 닫아 둔다 ──
test('형식마다 여는 날 — 퀴즈 칸을 닫아 둔 계정은 이야기 칸만 받는다(첫 판 시험과 함께 — 판 하나)', () => {
  const closed = { dailyFormatsFrom: { 퀴즈: '미정' } };
  const accounts = {
    'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
    th: acct('youtube', 'TH', 'Asia/Bangkok', closed), jp: acct('youtube', 'JP', 'Asia/Tokyo', { ...closed, trial: true }), vn: acct('youtube', 'VN', 'Asia/Ho_Chi_Minh'),
  };
  const story = seeded(['a', 'b'], '이야기', ['TH', 'JP', 'VN']);
  const quiz = seeded(['q1', 'q2'], '퀴즈', ['TH', 'JP', 'VN']);
  const r = 돌림.plan({ accounts, originals: [...story.originals, ...quiz.originals], existing: [...story.existing, ...quiz.existing], from: '2026-11-20', days: 2 });
  const of = (k) => r.cells.filter((c) => c.account === k);
  assert.deepEqual([...new Set(of('th').map((c) => c.format))], ['이야기']);
  assert.equal(of('th').filter((c) => c.original).length, 2);
  assert.deepEqual(of('jp').map((c) => [c.format, Boolean(c.original)]), [['이야기', true], ['이야기', false]], '첫 판 시험 계정은 이야기 한 판만');
  assert.equal(of('vn').filter((c) => c.format === '퀴즈' && c.original).length, 2, '닫지 않은 계정은 퀴즈 칸도 받는다');
});

test('돌림표 명령 — 퀴즈 칸을 닫아 둔 계정은 「닫힌 칸이 있는 계정」에 보이고 퀴즈 칸이 없다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { acc['lab-th-youtube'].dailyFormatsFrom = { 퀴즈: '미정' }; });
  const j = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--json').stdout);
  assert.deepEqual(j.closedStory, [{ account: 'lab-th-youtube', closed: ['21:00 퀴즈'] }]);
  assert.deepEqual([...new Set(j.cells.filter((c) => c.account === 'lab-th-youtube').map((c) => c.slot))], ['13:00']);
  assert.deepEqual([...new Set(j.cells.filter((c) => c.account === 'lab-jp-youtube').map((c) => c.slot))].sort(), ['13:00', '21:00']);
  // --준비무시는 닫힌 형식 칸도 셈에 넣어 본다
  const loose = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--준비무시', '--json').stdout);
  assert.ok(loose.cells.some((c) => c.account === 'lab-th-youtube' && c.slot === '21:00'));
});

// ── 21:00 노래 칸 · 연재(차례 고정) · 이미받음(11-10 밤 — 유호님 「초보자에게는 노래」, 한글 노래 여섯 곡의 나라별판으로 연다) ──
const songs = (n, keys, extra = {}) => Array.from({ length: n }, (_, i) => ({ id: `n${i + 1}`, format: '노래', versions: ver(keys), series: { id: '한글노래', order: i + 1 }, ...extra }));
const seedPlates = (ids) => ids.map((id, i) => ({ original: id, account: 'seed-ig', time: `2026-10-${String(10 + i).padStart(2, '0')}T21:00:00+09:00` }));
const songAcct = (platform, key, zone, extra = {}) => acct(platform, key, zone, { dailyFormats: ['이야기', '노래'], ...extra });

test('형식 — 이야기 · 노래 · 퀴즈(21:00 칸은 노래)', () => {
  assert.deepEqual([...돌림.FORMATS], ['이야기', '노래', '퀴즈']);
});

test('연재(차례 고정) — 틱톡 다섯 곳이 1 → 6 차례로만 받고, 첫 곡을 하루에 한 곳씩 받아 시작 날이 어긋난다', () => {
  const zones = ['Asia/Bangkok', 'Asia/Jakarta', 'Asia/Ho_Chi_Minh', 'Asia/Almaty', 'America/Mexico_City'];
  const accounts = Object.fromEntries(zones.map((z, i) => [`tt${i}`, songAcct('tiktok', `C${i}`, z)]));
  accounts['seed-ig'] = songAcct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' });
  const originals = songs(6, zones.map((_, i) => `C${i}`));
  const existing = seedPlates(originals.map((o) => o.id));
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 12 });
  const song = r.cells.filter((c) => c.format === '노래' && c.original);
  const starts = [];
  for (const k of Object.keys(accounts).filter((x) => x.startsWith('tt'))) {
    const mine = song.filter((c) => c.account === k).sort((x, y) => x.ms - y.ms).map((c) => c.original);
    assert.deepEqual(mine, ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].slice(0, mine.length), `${k}: 1 → 6 차례(건너뛰지 않는다)`);
    assert.ok(mine.length >= 5, `${k}: 12일 안에 다섯 곡 넘게 받는다(${mine.length})`);
    starts.push(song.find((c) => c.account === k && c.original === 'n1').day);
  }
  assert.equal(new Set(starts).size, starts.length, `첫 곡 받는 날이 계정마다 다르다(${starts.join(' · ')})`);
  // 같은 플랫폼에서 같은 원본은 20시간 안에 둘이 안 나간다(①은 그대로)
  for (const x of song) for (const y of song) if (x !== y && x.original === y.original) assert.ok(Math.abs(x.ms - y.ms) >= 20 * HOUR, `${x.account}·${y.account} ${x.original}`);
  // 같은 입력이면 늘 같은 표
  assert.deepEqual(돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 12 }).cells.map((c) => c.original), r.cells.map((c) => c.original));
});

test('연재 — 앞 차례 판본이 검수 전이면 기다리고, 멈춘 차례는 건너뛰고, 뒤에 걸린 앞 차례보다 먼저 받지 않는다', () => {
  const accounts = { th: songAcct('youtube', 'TH', 'Asia/Bangkok', { language: 'th' }), 'seed-ig': songAcct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }) };
  const base = songs(3, ['TH']);
  const existing = seedPlates(['n1', 'n2', 'n3']);
  const got = (originals, more = []) => 돌림.plan({ accounts, originals, existing: [...existing, ...more], from: '2026-11-20', days: 4 }).cells.filter((c) => c.account === 'th' && c.format === '노래');
  assert.deepEqual(got(base).map((c) => c.original), ['n1', 'n2', 'n3', null]);
  // 둘째 곡의 태국 판본이 검수 전 — 셋째로 건너뛰지 않고 기다린다
  const noSecond = base.map((o) => (o.id === 'n2' ? { ...o, versions: {} } : o));
  const waited = got(noSecond);
  assert.deepEqual(waited.map((c) => c.original), ['n1', null, null, null]);
  assert.match(waited[1].why, /연재 「한글노래」 2번째를 먼저/);
  // 뒤 곡이 모두 검수 전이면 「다 올림」이 아니라 어느 차례의 판본이 검수 전인지 말한다(11-11 Fable 검수)
  const noRest = got(base.map((o) => (o.id === 'n1' ? o : { ...o, versions: {} })));
  assert.deepEqual(noRest.map((c) => c.original), ['n1', null, null, null]);
  assert.equal(noRest[1].why, '안 받은 노래 원본 2편이 아직 못 나간다 — 연재 「한글노래」 2번째 판본부터 · TH 판본이 아직 못 듦 2편(판본 없음)');
  // 둘째 곡이 멈춤(비상 정지) — 그 차례는 건너뛴다(한 곡의 정지가 연재를 세우지 않는다)
  assert.deepEqual(got(base.map((o) => (o.id === 'n2' ? { ...o, stopped: true } : o))).map((c) => c.original), ['n1', 'n3', null, null]);
  // 첫 곡이 사흘째 칸에 이미 걸려 있다 — 그 앞 날에는 둘째 곡을 받지 않는다
  const later = got(base, [{ original: 'n1', account: 'th', time: '2026-11-22T21:00:00+07:00' }]);
  assert.deepEqual(later.map((c) => [c.day.slice(8), c.original]), [['20', null], ['21', null], ['22', null], ['23', 'n2']]);
  assert.match(later[0].why, /1번째를 먼저/);
  // 연재가 아닌 노래는 차례와 상관없이 받는다
  const mixed = [...noSecond, { id: 'free', format: '노래', versions: ver(['TH']) }];
  assert.deepEqual(got(mixed, seedPlates(['free'])).map((c) => c.original).filter(Boolean).sort(), ['free', 'n1']);
});

test('이미받음 · 같은이야기의 때(seenAt) — 다른 길로 올린 계정은 다시 받지 않고, 때가 있는 씨앗은 씨앗 첫 판으로 센다', () => {
  const accounts = { th: songAcct('youtube', 'TH', 'Asia/Bangkok', { language: 'th' }), us: songAcct('youtube', 'US', 'America/New_York', { language: 'en' }),
    'seed-ig': songAcct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }) };
  const originals = songs(1, ['TH', 'US', 'MN']);
  const cells = (existing) => 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 2 }).cells.filter((c) => c.format === '노래');
  // 씨앗이 다른 길로 올렸지만 때를 모른다 — 씨앗 첫 판이 없어 다른 계정은 기다린다
  const blind = cells([{ original: 'n1', account: 'seed-ig', gone: true }]);
  assert.equal(blind.some((c) => c.original), false);
  assert.match(blind.find((c) => c.account === 'th').why, /씨앗 계정이 아직/);
  // 때를 적으면 씨앗 첫 판으로 센다 · 이미 받은 미국 채널은 받지 않는다
  const seen = cells([{ original: 'n1', account: 'seed-ig', gone: true, seenAt: '2026-10-06T21:00:00+09:00' }, { original: 'n1', account: 'us', gone: true }]);
  assert.deepEqual(seen.filter((c) => c.original).map((c) => c.account), ['th']);
  assert.equal(seen.some((c) => c.account === 'us' && c.original), false);
});

test('돌림표 명령 — 원고에 게시글 고칠 것(상대 날짜)이 있거나 원고 파일이 없는 판본은 돌림에 안 든다(그 원고가 판이 되면 올리기 전 검사가 편 전체를 막는다)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원고쓰기(path.join(m.root, G), 'TH', 'en', { pinnedComment: 'Which one did you use this week?' });
  fs.rmSync(path.join(m.root, N, '게시', '판본', 'TH', '원고.json'));
  const j = JSON.parse(m.run('--부터', '2026-11-20', '--일수', '2', '--json').stdout);
  assert.match(j.versions[G].TH.why, /원고 고칠 것 — youtube 고정 댓글: 상대 날짜 「this week」/);
  assert.match(j.versions[N].TH.why, /원고 고칠 것 — youtube: 원고 파일이 없다/);
  assert.equal(j.versions[G].JP.ready, true, '다른 판본은 그대로 든다');
  assert.equal(j.cells.some((c) => c.account === 'lab-th-youtube' && c.original), false);
  assert.ok(j.cells.some((c) => c.account === 'lab-jp-youtube' && c.original === G));
});

test('다른 길로 올린 판(seenAt)도 같은 원본의 판이다 — 같은 언어 묶음 24시간 · 같은 플랫폼 20시간 창에 든다(11-11: @synkkorean의 지마 영어판이 창 밖이었다)', () => {
  const accounts = {
    'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
    glob: acct('youtube', 'EN', 'Asia/Seoul', { language: 'en', seed: true, dailyFrom: '2099-01-01' }), // 다른 편 폴더로 영어판을 올린 전 세계 채널
    au: acct('youtube', 'AU', 'Australia/Sydney', { language: 'en' }),
    th: acct('youtube', 'TH', 'Asia/Bangkok', { language: 'th' }),
    mm: acct('tiktok', 'MM', 'Asia/Yangon', { language: 'my', dailyFrom: '2099-01-01' }), // 다른 편 폴더로 버마어판을 올린 틱톡
    vn: acct('tiktok', 'VN', 'Asia/Ho_Chi_Minh', { language: 'vi' }),
  };
  const originals = [{ id: 's1', format: '이야기', versions: ver(['MN', 'EN', 'AU', 'TH', 'MM', 'VN']) }];
  const old = { original: 's1', account: 'seed-ig', time: '2026-10-31T13:00:00+08:00' }; // 씨앗 첫 판 — 점검은 오래전에 지났다
  const at = '2026-11-19T21:00:00+09:00';
  const story = (existing) => 돌림.plan({ accounts, originals, existing: [old, ...existing], from: '2026-11-20', days: 2 }).cells.filter((c) => c.format === '이야기');
  const dayOf = (cells, k) => (cells.find((c) => c.account === k && c.original === 's1') || {}).day || null;
  // 때를 모르는 「이미 받음」은 예전 그대로 — 그 계정만 다시 받지 않는다
  const blind = story([{ original: 's1', account: 'glob', gone: true }, { original: 's1', account: 'mm', gone: true }]);
  assert.deepEqual([dayOf(blind, 'au'), dayOf(blind, 'th'), dayOf(blind, 'vn')], ['2026-11-20', '2026-11-20', '2026-11-20']);
  // 때가 있으면 그 판과 창을 띄운다: 호주(같은 말 유튜브 — 11-20 13:00 시드니는 14시간 뒤) · 베트남 틱톡(같은 플랫폼 — 18시간 뒤)은 하루 미룬다.
  // 태국 유튜브는 말이 달라 그날 받는다
  const seen = story([{ original: 's1', account: 'glob', gone: true, seenAt: at }, { original: 's1', account: 'mm', gone: true, seenAt: at }]);
  assert.deepEqual([dayOf(seen, 'au'), dayOf(seen, 'th'), dayOf(seen, 'vn')], ['2026-11-21', '2026-11-20', '2026-11-21']);
  // 그 계정은 다시 받지 않고, 칸도 차지하지 않는다(그 칸은 그 편 폴더의 판이 따로 채운다)
  assert.equal(seen.some((c) => ['glob', 'mm'].includes(c.account) && c.original), false);
  // 겹침 확인(overlaps)도 그 판을 본다 — 손으로 24시간 안에 단 판이 있으면 짝으로 나온다
  const r = 돌림.plan({ accounts, originals, existing: [old, { original: 's1', account: 'glob', gone: true, seenAt: at }, { original: 's1', account: 'au', time: '2026-11-20T13:00:00+11:00' }], from: '2026-11-20', days: 1 });
  assert.deepEqual(돌림.overlaps(r.plates, accounts).map((o) => [o.a, o.b, o.hours, o.sameFile].join('|')), ['glob|au|14|false']);
});

test('돌림표 명령 — 원장의 여는 날 · 형식 열쇠 꼴이 틀리면 셈을 멈춘다(조용히 칸이 닫히거나 열리지 않게 — 11-11 P2-13)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const run = () => m.run('--부터', '2026-11-20', '--일수', '2', '--json');
  assert.equal(run().status, 0);
  원장고침(m, (acc) => { acc['lab-th-youtube'].dailyFrom = '2026-11-3'; });
  const bad = run();
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /계정 원장\(sns-계정\.json\)의 칸 · 여는 날 꼴이 틀렸다[\s\S]*lab-th-youtube: dailyFrom 「2026-11-3」/);
  원장고침(m, (acc) => { acc['lab-th-youtube'].dailyFrom = '2026-11-03'; acc['lab-jp-youtube'].dailyFormatsFrom = { '퀴즈 ': '미정' }; });
  assert.match(run().stderr, /lab-jp-youtube: dailyFormatsFrom 열쇠 「퀴즈 」/);
  원장고침(m, (acc) => { acc['lab-jp-youtube'].dailyFormatsFrom = { 퀴즈: '미정' }; });
  assert.equal(run().status, 0);
  assert.equal(m.run('--점검', '--json').status, 0);
});

test('돌림표 명령 --장부 — 같은 이야기를 다른 편 폴더로 낸 판도 같은 언어 묶음 겹침에서 그 원본의 판으로 짝을 짓는다(11-11 P3-5)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => {
    acc['lab-us-youtube'] = { ...acc['lab-th-youtube'], countryCode: 'US', language: 'en', timeZone: 'America/New_York' };
    acc['lab-ca-youtube'] = { ...acc['lab-th-youtube'], countryCode: 'CA', language: 'en', timeZone: 'America/Toronto' };
  });
  // 가 편의 영어판을 다른 폴더(LAB_가_20261102)로 미국 채널에 걸어 둠 · 가 편의 돌림 판이 같은 때 캐나다 채널에 달려 있음
  const 짝 = 'LAB_가_20261102';
  fs.mkdirSync(path.join(m.root, 짝, '게시'), { recursive: true });
  적기(m, 짝, '준비.json', { 브랜드: 'LAB', 슬롯: '2026-11-20', 판: [{ 계정: 'lab-us-youtube', 파일: 'us.mp4', 시각: '2026-11-20T13:00:00-05:00', AI표시: false }] });
  적기(m, 짝, '게시결과.json', { 판: [{ 계정: 'lab-us-youtube', 상태: '예약됨', 게시물ID: 'yt-us' }] });
  const prep = 읽기(m, G);
  prep.판.push({ 계정: 'lab-ca-youtube', 파일: '게시/판본/TH/video.mp4', 시각: '2026-11-20T13:00:00-05:00', 돌림: true });
  적기(m, G, '준비.json', prep);
  const range = ['--부터', '2026-11-20', '--일수', '2'];
  const before = m.run('--장부', ...range);
  assert.doesNotMatch(before.stdout, /같은 언어 묶음 겹침/, '같은이야기를 적기 전에는 다른 폴더의 판과 짝을 못 짓는다');
  prep.돌림.같은이야기 = [짝];
  적기(m, G, '준비.json', prep);
  const after = m.run('--장부', ...range);
  assert.equal(after.status, 1, after.stdout + after.stderr);
  assert.match(after.stdout, /! 같은 언어 묶음 겹침: LAB_가_mn_20261101: lab-(us|ca)-youtube · lab-(us|ca)-youtube\(youtube · en · 0시간/);
});

test('돌림표 명령 — 이미받음의 「때」 · 같은이야기 편의 걸린 때가 씨앗 첫 판으로 든다(seenAt — 11-11: 이 변환을 지워도 시험이 통과했다)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const got = () => {
    const r = m.run('--부터', '2026-11-20', '--일수', '3', '--json');
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout).cells.filter((c) => c.account === 'lab-jp-youtube' && c.original === G).length;
  };
  assert.equal(got(), 1, '씨앗이 이 폴더로 올린 편은 일본 채널이 받는다');
  // 가 편: 씨앗(인스타 @synk.mn)이 이 폴더로는 올린 적이 없다 — 판 · 게시결과를 비운다
  const prep = 읽기(m, G);
  prep.판 = [];
  적기(m, G, '준비.json', prep);
  적기(m, G, '게시결과.json', { 판: [] });
  assert.equal(got(), 0, '씨앗 첫 판이 없으면 다른 계정은 못 받는다');
  // ① 이미받음 — 때 없이 적으면 씨앗 첫 판으로 못 세고, 때를 적으면 센다
  prep.돌림.이미받음 = ['lab-instagram'];
  적기(m, G, '준비.json', prep);
  assert.equal(got(), 0);
  prep.돌림.이미받음 = [{ 계정: 'lab-instagram', 때: '2026-11-01T13:00:00+09:00' }];
  적기(m, G, '준비.json', prep);
  assert.equal(got(), 1, '때를 적은 씨앗은 씨앗 첫 판이다');
  // ② 같은이야기 — 그 편에 걸린 씨앗 판의 시각이 씨앗 첫 판이다(게시결과에 시각이 없으면 판 시각)
  delete prep.돌림.이미받음;
  const 짝 = 'LAB_가_20261102';
  fs.mkdirSync(path.join(m.root, 짝, '게시'), { recursive: true });
  적기(m, 짝, '준비.json', { 브랜드: 'LAB', 슬롯: '2026-11-06', 판: [{ 계정: 'lab-instagram', 파일: 'y.mp4', 시각: '2026-11-06T13:00:00+09:00', AI표시: false }] });
  적기(m, 짝, '게시결과.json', { 판: [{ 계정: 'lab-instagram', 상태: '게시됨', 게시물ID: 'ig-짝' }] });
  prep.돌림.같은이야기 = [짝];
  적기(m, G, '준비.json', prep);
  assert.equal(got(), 1, '같은이야기 편의 씨앗 판 시각이 씨앗 첫 판이다');
  // 그 편이 취소됐으면 씨앗 첫 판이 아니다
  적기(m, 짝, '게시결과.json', { 판: [{ 계정: 'lab-instagram', 상태: '취소됨' }] });
  assert.equal(got(), 0, '취소된 같은이야기 판은 씨앗 첫 판으로 세지 않는다');
});

test('돌림표 명령 — 노래 원본의 연재 · 이미받음을 읽고, 꼴이 틀리거나 원장에 없는 계정이면 셈을 멈춘다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { for (const k of ['lab-instagram', 'lab-th-youtube', 'lab-jp-youtube']) acc[k].dailyFormats = ['이야기', '노래']; });
  // 가 편을 노래 원본으로(연재 1번) — 태국 채널은 다른 길로 이미 올렸다
  const prep = 읽기(m, G);
  prep.돌림.형식 = '노래';
  prep.돌림.연재 = { 이름: '한글노래', 차례: 1 };
  prep.돌림.이미받음 = ['lab-th-youtube'];
  prep.판[0].시각 = '2026-11-01T21:00:00+09:00';
  적기(m, G, '준비.json', prep);
  const run = () => m.run('--부터', '2026-11-20', '--일수', '3', '--json');
  // 쓸날 없는 노래 원본은 셈에서 빠진다(판을 받지 않는다 — 11-11: 씨앗의 빈 21:00 칸에 바로 달려 그날 줄 편과 같은 칸에 두 번 걸린다) · 셈은 멈추지 않고
  // 알린다(11-12 — 던지면 만들던 노래 원본 하나가 돌림표의 모든 명령을 세운다). 날짜 꼴이 아닌 쓸날은 전처럼 멈춘다
  const noDay = run();
  assert.equal(noDay.status, 0, noDay.stderr);
  assert.match(noDay.stderr, /^! 쓸날 없는 노래 원본 1 — 셈에서 뺐다/);
  const noDayJson = JSON.parse(noDay.stdout);
  assert.deepEqual(noDayJson.waiting, [{ piece: G, why: '노래 원본에 「돌림」.쓸날이 없다' }]);
  assert.deepEqual(noDayJson.cells.filter((c) => c.original === G), [], '쓸날 없는 노래 원본은 칸을 받지 않는다');
  assert.ok(noDayJson.cells.some((c) => c.original === N), '다른 원본(이야기)의 셈은 그대로 돈다');
  prep.돌림.쓸날 = '11-20';
  적기(m, G, '준비.json', prep);
  assert.match(run().stderr, /쓸날은 YYYY-MM-DD 꼴이다/);
  prep.돌림.쓸날 = '2026-11-20';
  적기(m, G, '준비.json', prep);
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  const cells = JSON.parse(ok.stdout).cells.filter((c) => c.original === G);
  assert.deepEqual([...new Set(cells.map((c) => c.account))], ['lab-jp-youtube'], '이미 받은 태국 채널은 빼고 일본 채널만');
  assert.equal(cells[0].format, '노래');
  // 버린 편은 꼴 검사를 하지 않는다 — 원장에서 빠진 계정이 버린 편의 이미받음에 남아 있어도 돌림표가 죽지 않는다(11-11)
  const dead = 읽기(m, N);
  dead.상태 = '버림 — 시험';
  dead.돌림.이미받음 = ['lab-없는계정'];
  적기(m, N, '준비.json', dead);
  const withDead = run();
  assert.equal(withDead.status, 0, withDead.stderr);
  assert.equal(JSON.parse(withDead.stdout).cells.some((c) => c.original === N), false, '버린 편은 돌림에 안 든다');
  // 원장에 없는 계정 이름 · 틀린 연재 꼴은 조용히 넘기지 않는다
  prep.돌림.이미받음 = ['lab-없는계정'];
  적기(m, G, '준비.json', prep);
  const bad = run();
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /이미받음/);
  prep.돌림.이미받음 = [{ 계정: 'lab-th-youtube', 때: '2026-10-06T21:00:00+09:00' }];
  prep.돌림.연재 = { 이름: '한글노래' };
  적기(m, G, '준비.json', prep);
  const bad2 = run();
  assert.notEqual(bad2.status, 0);
  assert.match(bad2.stderr, /연재/);
});

test('판본검수 「현지어」(11-11 P2-4) — 현지어 대조 기록은 「글」 파일 지문으로 묶인다: 없거나 · 통과가 아니거나 · 글이 바뀌면 못 든다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '돌림표-현지어-'));
  try {
    fs.mkdirSync(path.join(dir, '게시', '판본', 'TH'), { recursive: true });
    const video = path.join(dir, '게시', '판본', 'TH', 'video.mp4');
    const text = path.join(dir, '게시', '판본', 'TH', '글.json');
    fs.writeFileSync(video, 'v');
    fs.writeFileSync(text, '{"줄":[]}');
    const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    const v = { 파일: '게시/판본/TH/video.mp4', 글: '게시/판본/TH/글.json', 검수: { 뜻: { 결과: '통과', 지문: sha(text) }, 글자: { 결과: '통과', 지문: sha(video) } } };
    const { versionState, localCheckState } = require('../tools/돌림표.js');
    const need = ['뜻', '글자', '현지어'];
    assert.equal(versionState(dir, v, ['뜻', '글자']).ready, true, '판본검수에 없으면 조건이 아니다');
    assert.match(versionState(dir, v, need).why, /현지어 검수 전/);
    assert.deepEqual(localCheckState(dir, v), { ok: false, why: '현지어 대조 기록이 없다' });
    v.검수.현지어 = { 결과: '검수 필요', 지문: sha(text) };
    assert.match(versionState(dir, v, need).why, /현지어 검수 검수 필요/);
    assert.equal(localCheckState(dir, v).ok, false);
    v.검수.현지어 = { 결과: '통과', 지문: sha(video) }; // 영상 지문으로 적힌 기록은 안 맞는다 — 글 지문으로 본다
    assert.match(versionState(dir, v, need).why, /현지어 검수 뒤 글이 바뀜/);
    v.검수.현지어 = { 결과: '통과', 지문: sha(text), 판정줄: [{ 줄: 'p1', 까닭: '현지 구어에서 흔한 어순' }] };
    assert.equal(versionState(dir, v, need).ready, true);
    assert.equal(localCheckState(dir, v).ok, true);
    assert.equal(localCheckState(dir, v).판정줄.length, 1);
    fs.writeFileSync(text, '{"줄":["고침"]}');
    assert.match(versionState(dir, v, ['글자', '현지어']).why, /현지어 검수 뒤 글이 바뀜/);
    assert.equal(localCheckState(dir, v).why, '현지어 대조 뒤 글이 바뀌었다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('시험관 수(11-11 P1-넷1 · P2-넷2) — 넷이어야 할 때 넷보다 적은 시험관으로 통과한 판본은 돌림에 못 들고, 뒤에 다른 편이 통과해도 저절로 넉넉해지지 않는다', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '돌림표-시험관-'));
  const { versionState, bookedVersionProblem, 뜻기록비우기 } = require('../tools/돌림표.js');
  const 뜻검사 = require('../tools/뜻검사.js');
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const 넷 = ['sonnet', 'haiku', 'opus', 'gpt'], 둘 = ['sonnet', 'haiku'];
  // 편 하나 — 판본마다 영상 · 글 파일과 뜻 · 글자 통과 기록(뜻 기록의 시험관 · 시각 · 처음통과를 받는다)
  const 편쓰기 = (name, 판본들) => {
    const dir = path.join(root, name);
    const out = {};
    for (const [key, { 언어, 시험관, 시각, 처음통과 }] of Object.entries(판본들)) {
      fs.mkdirSync(path.join(dir, '게시', '판본', key), { recursive: true });
      const video = path.join(dir, '게시', '판본', key, 'video.mp4'), text = path.join(dir, '게시', '판본', key, '글.json');
      fs.writeFileSync(video, `v-${name}-${key}`);
      fs.writeFileSync(text, JSON.stringify({ 줄: [`${name}-${key}`] }));
      const 뜻 = { 결과: '통과', 지문: sha(text), 시각, 언어, 틀: '이야기' };
      if (시험관) 뜻.시험관 = 시험관;
      if (처음통과) 뜻.처음통과 = 처음통과;
      out[key] = { 언어, 파일: `게시/판본/${key}/video.mp4`, 글: `게시/판본/${key}/글.json`, 검수: { 뜻, 글자: { 결과: '통과', 지문: sha(video) } } };
    }
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 돌림: { 형식: '이야기', 판본: out } }, null, 2));
    뜻기록비우기();
    return { dir, 판본: out };
  };
  const 상태 = (편, key) => versionState(편.dir, 편.판본[key], ['뜻', '글자'], key);
  try {
    // 첫 원본 「가」 — 스페인어 · 영어 판본을 넷으로 통과(11-10)
    const 가 = 편쓰기('LAB_가', { MX: { 언어: 'es', 시험관: 넷, 시각: '2026-11-10T10:00:00+09:00' }, US: { 언어: 'en', 시험관: 넷, 시각: '2026-11-10T10:05:00+09:00' } });
    assert.equal(상태(가, 'MX').ready, true);
    // 둘째 원본 「나」 — 파라과이판을 시험관 둘로 통과(11-10 18시): 라틴 문자 첫 3편 안이라 넷이어야 한다
    let 나 = 편쓰기('LAB_나', { PY: { 언어: 'es', 시험관: 둘, 시각: '2026-11-10T18:00:00+09:00' } });
    const 모자람 = 상태(나, 'PY');
    assert.equal(모자람.ready, false);
    assert.match(모자람.why, /뜻 검수 시험관 2명\(sonnet · haiku\)으로 통과 — 넷이어야 한다\(문자 체계\(라틴\) 첫 3편 — 이 편 앞에 통과한 편 1\)/);
    assert.match(모자람.why, /뜻검사\.js 판본 <편 폴더> PY/);
    assert.ok(모자람.sha, '영상 지문은 그대로 준다(걸린 판 대조에 쓴다)');
    assert.equal(versionState(나.dir, 나.판본.PY, ['뜻', '글자']).ready, true, '판본 키를 안 주는 옛 부름은 시험관 수를 묻지 않는다');
    assert.equal(versionState(나.dir, 나.판본.PY, ['글자'], 'PY').ready, true, '판본검수에 뜻이 없으면 묻지 않는다');
    // 걸린 판이면 예약큐 · ⑩이 쓰는 bookedVersionProblem이 같은 까닭을 준다(걸린 뒤 넷으로 다시 세게 된 판)
    const 걸린 = bookedVersionProblem(나.dir, { 돌림: { 판본: 나.판본 } }, { 계정: 'lab-py-youtube', 돌림: true }, { 계정: 'lab-py-youtube', 상태: '예약됨', 지문: 모자람.sha },
      { accounts: { 'lab-py-youtube': { countryCode: 'PY' } } });
    assert.match(걸린.why, /시험관 2명/);
    assert.equal(걸린.changed, false);
    // P2-넷2 — 뒤에(11-11 · 11-12) 다른 편 둘이 통과해도, 아무도 다시 받지 않은 「나」 PY는 그대로 모자라다
    편쓰기('LAB_다', { MX: { 언어: 'es', 시험관: 넷, 시각: '2026-11-11T10:00:00+09:00' } });
    편쓰기('LAB_라', { MX: { 언어: 'es', 시험관: 넷, 시각: '2026-11-12T10:00:00+09:00' } });
    assert.equal(상태(나, 'PY').ready, false, '뒤에 통과한 편은 그때의 셈에 들지 않는다');
    assert.equal(뜻검사.넷판단({ 언어: 'es', 틀: '이야기', 편: 'LAB_나', 기록: 뜻검사.지난기록(root).filter((r) => !(r.편 === 'LAB_나' && r.판본 === 'PY')) }).넷, false,
      '지금 기록 전부로 세면 넉넉해 보인다 — 그래서 그때의 셈으로 본다');
    // 넷으로 다시 받으면 든다
    나 = 편쓰기('LAB_나', { PY: { 언어: 'es', 시험관: 넷, 시각: '2026-11-12T12:00:00+09:00' } });
    assert.equal(상태(나, 'PY').ready, true);
    // 넷째 원본 「마」(11-13) — 앞에 통과한 편이 셋(가 · 다 · 라)이라 시험관 둘로 된다
    let 마 = 편쓰기('LAB_마', { PY: { 언어: 'es', 시험관: 둘, 시각: '2026-11-13T10:00:00+09:00' } });
    assert.equal(상태(마, 'PY').ready, true);
    // 앞 편 판본을 뒤에 다시 통과로 적어도(시각이 뒤로 감) 처음통과를 이어받으면 「먼저 통과한 편」으로 남는다 — 없으면 나중 것이 되어 세지 않는다
    const 마기록 = { 결과: '통과', 시험관: 둘, 시각: '2026-11-13T10:00:00+09:00', 언어: 'es', 틀: '이야기' };
    const 앞셋 = (가시각, 가처음) => [
      { 편: 'LAB_가', 판본: 'MX', 언어: 'es', 틀: '이야기', 결과: '통과', 시각: 가시각, 처음통과: 가처음 },
      { 편: 'LAB_다', 판본: 'MX', 언어: 'es', 틀: '이야기', 결과: '통과', 시각: '2026-11-11T10:00:00+09:00' },
      { 편: 'LAB_라', 판본: 'MX', 언어: 'es', 틀: '이야기', 결과: '통과', 시각: '2026-11-12T10:00:00+09:00' },
    ];
    assert.equal(뜻검사.시험관모자람(마기록, { 편: 'LAB_마', 판본: 'PY', 기록: 앞셋('2026-11-10T10:00:00+09:00', null) }), null);
    assert.equal(뜻검사.시험관모자람(마기록, { 편: 'LAB_마', 판본: 'PY', 기록: 앞셋('2026-11-14T10:00:00+09:00', '2026-11-10T10:00:00+09:00') }), null, '처음통과를 이어받은 기록은 먼저 통과한 편으로 남는다');
    assert.match(뜻검사.시험관모자람(마기록, { 편: 'LAB_마', 판본: 'PY', 기록: 앞셋('2026-11-14T10:00:00+09:00', null) }).까닭.join(' '), /이 편 앞에 통과한 편 2/, '처음통과도 없고 시각도 뒤면 먼저라고 볼 수 없다');
    // 시험관 칸이 없는 옛 기록은 묻지 않는다 · 기록을 직접 주면 편 폴더를 읽지 않는다
    마 = 편쓰기('LAB_마', { PY: { 언어: 'es', 시각: '2026-11-13T10:00:00+09:00' } });
    assert.equal(상태(마, 'PY').ready, true);
    마 = 편쓰기('LAB_마', { PY: { 언어: 'es', 시험관: 둘, 시각: '2026-11-13T10:00:00+09:00' } });
    assert.match(versionState(마.dir, 마.판본.PY, ['뜻', '글자'], 'PY', { 뜻기록: [] }).why, /새 언어/);
    // 시험관모자람 — 시각이 없는 다른 기록은 세지 않고, 이 기록에 시각이 없으면 지금 기록 전부로 센다
    const 셋편 = ['가', '다', '라'].map((n) => ({ 편: `LAB_${n}`, 판본: 'MX', 언어: 'es', 틀: '이야기', 결과: '통과', 시각: '' }));
    assert.match(뜻검사.시험관모자람({ 결과: '통과', 시험관: 둘, 시각: '2026-11-13T10:00:00+09:00', 언어: 'es', 틀: '이야기' }, { 편: 'LAB_마', 판본: 'PY', 기록: 셋편 }).까닭.join(' '), /새 언어/);
    assert.equal(뜻검사.시험관모자람({ 결과: '통과', 시험관: 둘, 언어: 'es', 틀: '이야기' }, { 편: 'LAB_마', 판본: 'PY', 기록: 셋편 }), null);
    assert.equal(뜻검사.시험관모자람({ 결과: '통과', 시험관: 넷, 시각: '2026-11-13T10:00:00+09:00', 언어: 'es' }, { 편: 'LAB_마', 판본: 'PY', 기록: [] }), null);
  } finally { 뜻기록비우기(); fs.rmSync(root, { recursive: true, force: true }); }
});

// ── 11-12 Fable 5.2 장부 고침 다시 검수 P2-모2 · 모3 ──
const 그때 = (m, now, ...args) => spawnSync(process.execPath, [tool, '--폴더', m.root, '--지금', now, ...args], { encoding: 'utf8', env: { ...process.env, SYNK_ROTATION_DIR: m.cache } });
const 돌림판들 = (m) => [G, N].flatMap((name) => 읽기(m, name).판.filter((p) => p.돌림).map((p) => `${name}|${p.계정}|${p.시각}`)).sort();

test('돌림표 --다시 — 지난 판 · 무효 판만 빼고, 시각이 남은 유효한 안 건 판은 제자리에 둔다(P2-모2) · --다시모두는 안 건 판을 모두 빼고 다시 짠다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기').status, 0);
  const first = 돌림판들(m);
  const th20 = first.find((x) => x.endsWith('lab-th-youtube|2026-11-20T13:00:00+07:00')); // 한국 15:00
  const th21 = first.find((x) => x.endsWith('lab-th-youtube|2026-11-21T13:00:00+07:00'));
  assert.ok(th20 && th21, first.join(' '));
  const 때 = (x) => Date.parse(x.split('|')[2]);

  // ① 한국 11-20 14:00 — 태국 11-20 판은 한 시간 남았다(셈 첫날은 내일 11-21). 지난 판(있으면 일본 11-20 13:00)만 빠지고 남은 판은 제자리다
  const now1 = '2026-11-20T14:00:00+09:00';
  const r1 = 그때(m, now1, '--일수', '2', '--다시', '--쓰기');
  assert.equal(r1.status, 0, r1.stderr);
  const after1 = 돌림판들(m);
  for (const x of first.filter((p) => 때(p) > Date.parse(now1))) assert.ok(after1.includes(x), `시각이 남은 판은 제자리에 둔다: ${x}\n${after1.join('\n')}`);
  for (const x of first.filter((p) => 때(p) <= Date.parse(now1))) assert.equal(after1.includes(x), false, `지난 판은 뺀다: ${x}`);
  assert.ok(after1.includes(th20), '태국 11-20 판(아직 한 시간 남음)이 그대로 있다');

  // ② 한국 11-20 15:30 — 태국 11-20 판이 걸리지 않은 채 지나갔다: 그 판만 빠지고(까닭이 보인다) 11-21 판은 제자리, 빠진 원본은 뒤 칸에 다시 달린다
  const now2 = '2026-11-20T15:30:00+09:00';
  const before2 = 돌림판들(m);
  const r2 = 그때(m, now2, '--일수', '2', '--다시', '--쓰기');
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /뺀 안 건 돌림 판 \d+: .*lab-th-youtube 2026-11-20T13:00\(판 시각이 지났다\)/);
  const after2 = 돌림판들(m);
  assert.equal(after2.includes(th20), false, '지난 판은 빠진다');
  for (const x of before2.filter((p) => 때(p) > Date.parse(now2))) assert.ok(after2.includes(x), `시각이 남은 판은 제자리에 둔다: ${x}`);
  assert.ok(after2.includes(th21));
  const [gone] = th20.split('|');
  assert.ok(after2.some((x) => x.startsWith(`${gone}|lab-th-youtube|2026-11-22`)), `빠진 원본은 그 계정의 뒤 칸(11-22)에 다시 달린다\n${after2.join('\n')}`);

  // ③ 무효 판 — 태국 11-21 판의 판본 영상을 다시 구웠다(글자 검수 지문과 달라짐): 그 판만 빠지고 다시 달리지 않는다
  const [bad] = th21.split('|');
  fs.writeFileSync(path.join(m.root, bad, '게시', '판본', 'TH', 'video.mp4'), '다시 구운 영상');
  const before3 = 돌림판들(m);
  const r3 = 그때(m, '2026-11-20T15:40:00+09:00', '--일수', '2', '--다시', '--쓰기');
  assert.equal(r3.status, 0, r3.stderr);
  assert.match(r3.stdout, new RegExp(`뺀 안 건 돌림 판 1: ${bad} lab-th-youtube 2026-11-21T13:00`));
  const after3 = 돌림판들(m);
  assert.equal(after3.includes(th21), false);
  assert.equal(after3.some((x) => x.startsWith(`${bad}|lab-th-youtube|`)), false, '검수가 안 선 판본은 다시 달리지 않는다');
  for (const x of before3.filter((p) => p !== th21)) assert.ok(after3.includes(x), `다른 판은 그대로다: ${x}`);

  // ④ --다시모두는 예전처럼 안 건 돌림 판을 모두 빼고 다시 짠다 — 태국의 11-22 판이 빈 11-21 칸으로 당겨진다
  const r4 = 그때(m, '2026-11-20T15:50:00+09:00', '--일수', '2', '--다시모두', '--쓰기');
  assert.equal(r4.status, 0, r4.stderr);
  const after4 = 돌림판들(m);
  assert.ok(after4.some((x) => x === `${gone}|lab-th-youtube|2026-11-21T13:00:00+07:00`), after4.join('\n'));
  assert.equal(after4.some((x) => x.startsWith(`${gone}|lab-th-youtube|2026-11-22`)), false);
});

test('첫 판 시험 — 「걸리지 않은 채 지나간 판」은 지금 시각으로 가른다: 셈 첫날 전이어도 아직 안 지난 안 건 판은 첫 판 그대로다(P2-모3)', () => {
  const accounts = { 'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }), th: acct('youtube', 'TH', 'Asia/Bangkok', { trial: true }) };
  const s = seeded(['a', 'b', 'c'], '이야기', ['TH']);
  const run = (now) => 돌림.plan({ accounts, originals: s.originals, existing: [...s.existing, { original: 'a', account: 'th', time: '2026-11-19T13:00:00+07:00', booked: false }], from: '2026-11-20', days: 3, now })
    .cells.filter((c) => c.account === 'th' && c.original).map((c) => c.original);
  // 지금 = 한국 11-19 12:00(방콕 10:00) — 판(방콕 13:00)은 세 시간 남았다: 지나간 판이 아니다 → 새 칸을 받지 않는다
  assert.deepEqual(run(Date.parse('2026-11-19T12:00:00+09:00')), []);
  // 지금 = 방콕 13:01 — 걸리지 않은 채 지나갔다: 다른 원본으로 새 첫 판을 받는다
  const after = run(Date.parse('2026-11-19T13:01:00+07:00'));
  assert.equal(after.length, 1);
  assert.notEqual(after[0], 'a');
  // now를 안 주면 옛 셈(셈 첫날의 현지 자정)
  assert.equal(run(undefined).length, 1);
});

test('돌림표 명령 — 첫 판 시험 계정의 아직 안 지난 안 건 판은 지나간 판으로 세지 않는다(셈 첫날이 내일이어도 — P2-모3)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { acc['lab-th-youtube'].postRouteVerified = '첫판'; });
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기').status, 0);
  const plates = () => [G, N].flatMap((name) => 읽기(m, name).판.filter((p) => p.계정 === 'lab-th-youtube'));
  assert.deepEqual(plates().map((p) => p.시각), ['2026-11-20T13:00:00+07:00']);
  // 한국 11-20 10:00 — 그 판(한국 15:00)은 다섯 시간 남았다. 셈 첫날은 내일(11-21)이다: 판을 더 받지 않는다
  const r1 = 그때(m, '2026-11-20T10:00:00+09:00', '--일수', '2', '--쓰기');
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(plates().length, 1, '아직 안 지난 첫 판이 있으면 판을 하나 더 받지 않는다');
  // 한국 11-20 15:30 — 그 판이 걸리지 않은 채 지나갔다: 다른 원본으로 새 첫 판을 받는다
  const r2 = 그때(m, '2026-11-20T15:30:00+09:00', '--일수', '2', '--쓰기');
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(plates().length, 2);
});

test('돌림표 --다시 — 「같은 칸 두 번」의 안 건 돌림 판도 뺀다: 같은 칸에 다른 편의 판(손으로 단 안 건 판 — 칸 표에 줄 없음)이 있으면 그 돌림 판만 다른 칸으로 옮긴다(14시 지시문 1-0 · P2-모2 뒤 빈틈)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '2', '--쓰기').status, 0);
  const first = 돌림판들(m);
  const th21 = first.find((x) => x.endsWith('lab-th-youtube|2026-11-21T13:00:00+07:00'));
  const th20 = first.find((x) => x.endsWith('lab-th-youtube|2026-11-20T13:00:00+07:00'));
  assert.ok(th20 && th21, first.join(' '));
  const [moved] = th21.split('|');
  // 다른 편(돌림 원본이 아닌 손으로 만든 편)이 같은 계정 · 같은 칸에 판을 달았다 — 아직 안 걸어 칸 표(칸.json)에는 줄이 없다
  const hand = 'LAB_손_mn_20261103';
  fs.mkdirSync(path.join(m.root, hand, '게시'), { recursive: true });
  fs.writeFileSync(path.join(m.root, hand, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB', 슬롯: '2026-11-21',
    판: [{ 계정: 'lab-th-youtube', 파일: 'x.mp4', 시각: '2026-11-21T13:00:00+07:00', AI표시: false }] }, null, 2));
  const now = '2026-11-20T10:00:00+09:00'; // 두 판 모두 시각이 남았고 판본도 멀쩡하다 — 지난 판 · 검수 무효가 아니다
  const 장부 = () => 그때(m, now, '--일수', '3', '--장부');
  assert.match(장부().stdout, /같은 칸 두 번: lab-th-youtube\|2026-11-21\|13:00/);

  const r = 그때(m, now, '--일수', '3', '--다시', '--쓰기');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`뺀 안 건 돌림 판 1: ${moved} lab-th-youtube 2026-11-21T13:00(같은 칸에 ${hand}의 판이 있다`), r.stdout);
  const after = 돌림판들(m);
  assert.equal(after.includes(th21), false, '겹친 칸의 돌림 판은 빠진다');
  assert.ok(after.includes(th20), '다른 칸의 판은 제자리다');
  const again = after.filter((x) => x.startsWith(`${moved}|lab-th-youtube|`));
  assert.equal(again.length, 1, `빠진 원본은 그 계정의 다른 칸에 다시 달린다\n${after.join('\n')}`);
  assert.notEqual(again[0].split('|')[2].slice(0, 10), '2026-11-21');
  assert.deepEqual(읽기(m, hand).판.map((p) => p.시각), ['2026-11-21T13:00:00+07:00'], '손으로 단 판은 건드리지 않는다');
  assert.doesNotMatch(장부().stdout, /같은 칸 두 번/);
});

test('돌림표 명령 — 쓸날 없는 노래 원본은 셈에서 빠져 씨앗 계정의 빈 노래 칸에도 달리지 않고, 다른 원본의 셈 · 쓰기 · 장부 · 점검 · 묶음은 그대로 돈다(11-12 — 노래 세 편이 돌림 전체를 세움)', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { for (const k of ['lab-instagram', 'lab-th-youtube', 'lab-jp-youtube']) acc[k].dailyFormats = ['이야기', '노래']; });
  // 새 노래 원본(만드는 중 — 판본은 검수까지 섰지만 여는 날이 미정이라 쓸날이 없다 · 아직 어느 계정에도 판이 없다)
  const 노래 = 'LAB_노래_다_20261111';
  fs.cpSync(path.join(m.root, G), path.join(m.root, 노래), { recursive: true });
  const prep = 읽기(m, 노래);
  prep.돌림.형식 = '노래';
  delete prep.돌림.쓸날;
  prep.판 = [];
  // 씨앗 계정(몽골)의 판본도 서 있다 — 쓸날만 있으면 씨앗의 빈 노래 칸에 바로 달릴 수 있는 원본이다(11-11 P3-4가 막으려던 꼴)
  fs.cpSync(path.join(m.root, 노래, '게시', '판본', 'TH'), path.join(m.root, 노래, '게시', '판본', 'MN'), { recursive: true });
  prep.돌림.판본.MN = JSON.parse(JSON.stringify(prep.돌림.판본.TH).split('/판본/TH/').join('/판본/MN/'));
  // 씨앗 계정(인스타)이 받으려면 그 플랫폼 원고가 판본에 있어야 한다(12-03 versionReadyFor)
  원고쓰기(path.join(m.root, 노래), 'MN', 'mn', { platform: 'instagram' }, '원고_instagram.json');
  prep.돌림.판본.MN.원고.instagram = '게시/판본/MN/원고_instagram.json';
  적기(m, 노래, '준비.json', prep);
  적기(m, 노래, '게시결과.json', { 판: [] });
  const 판수 = () => 읽기(m, 노래).판.length;

  // 사람 읽는 출력 — 맨 위 줄이 알림이고 셈은 종료 0이다. --쓰기는 다른 원본의 판만 단다
  const w = m.run('--부터', '2026-11-20', '--일수', '3', '--쓰기');
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /^! 쓸날 없는 노래 원본 1 — 셈에서 뺐다\(이 원본들은 판을 받지 않는다\): LAB_노래_다_20261111 — /);
  assert.equal(판수(), 0, '쓸날 없는 노래 원본에는 판이 써지지 않는다(씨앗의 빈 노래 칸 포함)');
  assert.ok(돌림판들(m).length > 0, '이야기 원본의 판은 달린다');
  // 장부 · 점검 · 묶음도 멈추지 않는다
  for (const mode of ['--장부', '--점검', '--묶음']) {
    const r = m.run('--부터', '2026-11-20', '--일수', '3', mode);
    assert.doesNotMatch(r.stderr, /쓸날이 없다 — 21:00/, mode);
    assert.match(r.stdout, /^! 쓸날 없는 노래 원본 1/, mode);
  }
  // 쓸날을 적으면 그날부터 판을 받는다 — 씨앗 계정의 노래 칸부터(위에서 칸을 못 받은 것이 쓸날 때문이었다)
  prep.돌림.쓸날 = '2026-11-20';
  적기(m, 노래, '준비.json', prep);
  const ok = m.run('--부터', '2026-11-20', '--일수', '3', '--json');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stderr, '');
  const j = JSON.parse(ok.stdout);
  assert.deepEqual(j.waiting, []);
  const cells = j.cells.filter((c) => c.original === 노래);
  assert.ok(cells.some((c) => c.account === 'lab-instagram' && c.format === '노래'), `쓸날이 있으면 씨앗의 노래 칸에 달린다\n${JSON.stringify(cells)}`);
  // 판을 받은 뒤 쓸날이 지워지면 그 안 건 돌림 판은 무효다 — --다시가 뺀다
  assert.equal(m.run('--부터', '2026-11-20', '--일수', '3', '--쓰기').status, 0);
  assert.ok(판수() > 0);
  const again = 읽기(m, 노래);
  delete again.돌림.쓸날;
  적기(m, 노래, '준비.json', again);
  const re = m.run('--부터', '2026-11-20', '--일수', '3', '--다시', '--쓰기');
  assert.equal(re.status, 0, re.stderr);
  assert.ok(re.stdout.includes('(노래 원본에 「돌림」.쓸날이 없다)'), re.stdout);
  assert.equal(읽기(m, 노래).판.filter((p) => p.돌림).length, 0, '쓸날이 없어진 노래 원본의 안 건 돌림 판은 빠진다');
});

// 노래 칸이 열린 마당과 노래 원본 만들기(씨앗 판본까지 검수가 선 원본 — 쓸날만 있으면 씨앗의 빈 노래 칸에 바로 달린다)
function 노래마당(t) {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { for (const k of ['lab-instagram', 'lab-th-youtube', 'lab-jp-youtube']) acc[k].dailyFormats = ['이야기', '노래']; });
  const 노래원본 = (name, 고침) => {
    fs.cpSync(path.join(m.root, G), path.join(m.root, name), { recursive: true });
    const prep = 읽기(m, name);
    prep.돌림.형식 = '노래';
    delete prep.돌림.쓸날;
    prep.판 = [];
    fs.cpSync(path.join(m.root, name, '게시', '판본', 'TH'), path.join(m.root, name, '게시', '판본', 'MN'), { recursive: true });
    prep.돌림.판본.MN = JSON.parse(JSON.stringify(prep.돌림.판본.TH).split('/판본/TH/').join('/판본/MN/'));
    // 씨앗 계정(인스타)이 받으려면 그 플랫폼 원고가 판본에 있어야 한다(12-03 versionReadyFor)
    원고쓰기(path.join(m.root, name), 'MN', 'mn', { platform: 'instagram' }, '원고_instagram.json');
    prep.돌림.판본.MN.원고.instagram = '게시/판본/MN/원고_instagram.json';
    고침(prep);
    적기(m, name, '준비.json', prep);
    적기(m, name, '게시결과.json', { 판: [] });
  };
  const 쓸날적기 = (name, 값) => { const p = 읽기(m, name); if (값 === undefined) delete p.돌림.쓸날; else p.돌림.쓸날 = 값; 적기(m, name, '준비.json', p); };
  const 셈 = (...더) => { const r = m.run('--부터', '2026-11-20', '--일수', '4', '--json', ...더); assert.equal(r.status, 0, r.stderr); return { j: JSON.parse(r.stdout), err: r.stderr }; };
  const 받은 = (j, name) => j.cells.filter((c) => c.original === name).map((c) => `${c.account} ${c.day}`);
  return { m, 노래원본, 쓸날적기, 셈, 받은 };
}

test('돌림표 명령 — 연재: 앞 차례가 쓸날 없이 기다리면 뒤 차례는 먼저 달리지 않는다 · 쓸날을 미룬 원본의 앞 날짜 판은 --다시가 뺀다(다시 검수 3 갈래 I)', (t) => {
  const { m, 노래원본, 쓸날적기, 셈, 받은 } = 노래마당(t);
  const 하나 = 'LAB_노래_하나_20261111', 둘 = 'LAB_노래_둘_20261111';
  // 1번째가 쓸날 없이 기다리면 2번째(쓸날 있음 · 판본 섬)는 먼저 달리지 않는다. 고치기 전: 1번째가 셈에서 빠져 「없는 차례」가 되고 2번째가 씨앗 칸에 달렸다
  노래원본(하나, (p) => { p.돌림.연재 = { 이름: '한글노래', 차례: 1 }; });
  노래원본(둘, (p) => { p.돌림.쓸날 = '2026-11-20'; p.돌림.연재 = { 이름: '한글노래', 차례: 2 }; });
  const 기다림 = 셈();
  assert.deepEqual(받은(기다림.j, 둘), [], '앞 차례가 기다리는 동안 뒤 차례는 달리지 않는다');
  assert.deepEqual(받은(기다림.j, 하나), []);
  const 빈칸 = 기다림.j.cells.find((c) => c.account === 'lab-instagram' && c.format === '노래');
  assert.match(빈칸.why, /연재 「한글노래」 1번째를 먼저 받아야 한다|쓸날 전/, 빈칸.why);
  const w = m.run('--부터', '2026-11-20', '--일수', '4', '--쓰기');
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /^! 쓸날 없는 노래 원본 1 — 셈에서 뺐다.*연재 원본이면 뒤 차례도 이 원본을 기다린다/);
  assert.deepEqual([읽기(m, 하나).판.length, 읽기(m, 둘).판.length], [0, 0], '--쓰기도 어느 쪽에도 판을 쓰지 않는다');
  // 1번째에 쓸날을 적으면 1 → 2 차례로 달린다
  쓸날적기(하나, '2026-11-20');
  const 열림 = 셈();
  const 씨앗 = (name) => 열림.j.cells.filter((c) => c.original === name && c.account === 'lab-instagram').map((c) => c.day);
  assert.equal(씨앗(하나).length, 1, JSON.stringify(열림.j.cells.filter((c) => c.format === '노래')));
  assert.ok(!씨앗(둘).length || 씨앗(둘)[0] > 씨앗(하나)[0], '2번째는 1번째 뒤에');
  assert.deepEqual(열림.j.waiting, []);

  // 판을 받은 뒤 쓸날을 미루면 그 앞 날짜의 안 건 돌림 판은 무효다 — --다시가 뺀다(걸기 · 올리기 전 검사 ⑩도 같은 셈으로 막는다)
  const now = '2026-11-19T10:00:00+09:00';
  assert.equal(그때(m, now, '--부터', '2026-11-20', '--일수', '4', '--쓰기').status, 0);
  assert.ok(읽기(m, 하나).판.length > 0);
  쓸날적기(하나, '2026-12-05');
  const 다시 = 그때(m, now, '--부터', '2026-11-20', '--일수', '4', '--다시', '--쓰기');
  assert.equal(다시.status, 0, 다시.stderr);
  assert.match(다시.stdout, /뺀 안 건 돌림 판 \d+: .*LAB_노래_하나_20261111 lab-instagram [^(]*\(판의 현지 날짜\(2026-11-2\d\)가 이 원본의 쓸날\(2026-12-05\) 전이다/);
  assert.equal(읽기(m, 하나).판.length, 0);
});

test('돌림표 명령 — 기다리는 노래 원본(쓸날 없음 · 빈 문자열 · 「미정」)은 --준비무시 · --다시모두 · --예비씀으로도 칸을 못 받는다 · 틀린 날짜는 멈춘다(쓸날 보강)', (t) => {
  const { m, 노래원본, 쓸날적기, 셈, 받은 } = 노래마당(t);
  const 하나 = 'LAB_노래_하나_20261111';

  // ① 쓸날 없는 노래 원본 하나 — 준비 · 예비 · 다시모두 어느 길로도 칸을 못 받고, 씨앗의 노래 칸은 빈 채다
  노래원본(하나, (p) => { p.돌림.예비 = true; });
  for (const 길 of [[], ['--준비무시'], ['--다시모두'], ['--예비씀'], ['--예비씀', '--준비무시']]) {
    const { j, err } = 셈(...길);
    assert.deepEqual(받은(j, 하나), [], `쓸날 없는 노래 원본은 칸을 못 받는다(${길.join(' ') || '기본'})`);
    assert.equal(j.cells.some((c) => c.account === 'lab-instagram' && c.format === '노래' && c.original), false, `씨앗의 노래 칸은 비어 있다(${길.join(' ') || '기본'})`);
    assert.deepEqual(j.waiting, [{ piece: 하나, why: '노래 원본에 「돌림」.쓸날이 없다' }]);
    assert.match(err, /^! 쓸날 없는 노래 원본 1 — 셈에서 뺐다\(이 원본들은 판을 받지 않는다\): LAB_노래_하나_20261111 — /);
  }
  // ② 빈 문자열 · 「미정」도 기다림이다(고치기 전: 「쓸날은 YYYY-MM-DD 꼴이다」로 돌림표가 섰다). 틀린 날짜는 계속 멈춘다
  for (const 값 of ['', '미정', null]) {
    쓸날적기(하나, 값);
    const { j } = 셈('--예비씀');
    assert.deepEqual([받은(j, 하나), j.waiting.map((x) => x.piece)], [[], [하나]], `쓸날 ${JSON.stringify(값)}`);
  }
  for (const 틀린 of ['11-20', '2026-13-40', '2026-02-30', '곧']) {
    쓸날적기(하나, 틀린);
    const bad = m.run('--부터', '2026-11-20', '--일수', '4', '--json');
    assert.equal(bad.status, 1, `틀린 쓸날 ${틀린}`);
    assert.match(bad.stderr, /쓸날은 YYYY-MM-DD 꼴이다/);
  }
  // 이야기 원본의 쓸날 「미정」도 기다림이다(줄이 따로 뜬다) — 판을 받지 않는다
  const 이야기쓸날 = 읽기(m, N).돌림.쓸날;
  쓸날적기(하나, undefined);
  쓸날적기(N, '미정');
  const 미정 = 셈();
  assert.deepEqual(받은(미정.j, N), []);
  assert.match(미정.err, /! 쓸날 「미정」인 원본 1 — 판을 받지 않는다: /);
  쓸날적기(N, 이야기쓸날);
});

test('끝 줄 겹침(⑧ · 11-23) — 끝 줄이 같은 두 원본은 한 계정에서 사이에 다른 이야기 두 편이 나간 뒤에만 잇는다', () => {
  const accounts = { tt: acct('tiktok', 'C1', 'Asia/Ulaanbaatar'), 'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }) };
  const { originals, existing } = seeded(['a', 'b', 'c', 'd'], '이야기', ['C1']);
  existing.push({ original: 'a', account: 'tt', time: '2026-11-19T13:00:00+08:00' });
  const endClash = (x, y) => [x, y].sort().join() === 'a,b';
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 3, endClash });
  const got = r.range.map((day) => r.cells.find((c) => c.account === 'tt' && c.day === day && c.format === '이야기').original);
  assert.ok(!got.slice(0, 2).includes('b'), `a 바로 뒤 두 칸에 b가 오지 않는다: ${got}`);
  assert.equal(got[2], 'b', `사이에 두 편이 나간 뒤 b: ${got}`);
  // 받을 수 있는 원본이 겹치는 것뿐이면 칸을 비우고 까닭 코드를 단다
  const only = 돌림.plan({ accounts, originals: originals.slice(0, 2), existing: [existing[0], existing[1], existing[4]], from: '2026-11-20', days: 1, endClash });
  const cell = only.cells.find((c) => c.account === 'tt' && c.format === '이야기');
  assert.equal(cell.original, null);
  assert.equal(cell.whyCode, 돌림.WHY_CODES.ENDING);
  // endClash를 안 주면 옛 셈 그대로 — b가 바로 다음 칸에 올 수 있다
  const old = 돌림.plan({ accounts, originals: originals.slice(0, 2), existing: [existing[0], existing[1], existing[4]], from: '2026-11-20', days: 1 });
  assert.equal(old.cells.find((c) => c.account === 'tt' && c.format === '이야기').original, 'b');
});

// 12-03 — lab-np-youtube · lab-uz-youtube가 열리자 페이스북 · 인스타 원고만 있는 NP · UZ 판본이 「든다」로 셈해져 원고 없는 유튜브 판이 달렸고,
// 올리기 전 검사가 게시글 · 제목 · 아동용 칸 없음으로 그 편 전체를 막았다. 판본이 들어도 그 계정 플랫폼의 원고가 있어야 받는다(versionReadyFor).
test('판본 원고가 없는 플랫폼(12-03) — NP 판본에 페이스북 원고만 있으면 lab-np-facebook은 받고 lab-np-youtube는 「youtube 원고 없음」(판본 코드)으로 빈다', () => {
  const accounts = {
    'lab-np-facebook': acct('facebook', 'NP', 'Asia/Kathmandu'),
    'lab-np-youtube': acct('youtube', 'NP', 'Asia/Kathmandu'),
    'seed-ig': acct('instagram', 'MN', 'Asia/Ulaanbaatar', { seed: true, dailyFrom: '2099-01-01' }),
  };
  const originals = [{ id: 'w', format: '이야기', versions: { NP: { ready: true, platforms: ['facebook'] } } }];
  const existing = [{ original: 'w', account: 'seed-ig', time: '2026-10-10T21:00:00+09:00' }];
  const story = (r, k) => r.cells.find((c) => c.account === k && c.format === '이야기');
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-12-04', days: 1 });
  assert.equal(story(r, 'lab-np-facebook').original, 'w', '원고가 있는 페이스북은 받는다');
  const yt = story(r, 'lab-np-youtube');
  assert.equal(yt.original, null, '원고가 없는 유튜브는 받지 않는다');
  assert.equal(yt.whyCode, 돌림.WHY_CODES.VERSION);
  assert.match(yt.why, /youtube 원고 없음/);
  assert.equal(yt.why, 'NP 판본이 검수를 넘긴 이야기 원본 없음 — NP 판본이 아직 못 듦 1편(youtube 원고 없음)');
  assert.ok(!r.received['lab-np-youtube'].includes('w'), '받지 않은 원본은 received에 없다 — 판본할일이 후보로 본다');

  // versionReadyFor — platforms를 모르면(옛 꼴 · 시험 목) ready만 본다
  assert.equal(돌림.versionReadyFor(originals[0], { versionKey: 'NP', platform: 'facebook' }), true);
  assert.equal(돌림.versionReadyFor(originals[0], { versionKey: 'NP', platform: 'youtube' }), false);
  assert.equal(돌림.versionReadyFor({ versions: { NP: { ready: true } } }, { versionKey: 'NP', platform: 'youtube' }), true);
  assert.equal(돌림.versionReadyFor({ versions: { NP: { ready: false, platforms: ['youtube'] } } }, { versionKey: 'NP', platform: 'youtube' }), false);

  // 유튜브 원고를 채우면 유튜브도 받는다
  const filled = [{ ...originals[0], versions: { NP: { ready: true, platforms: ['facebook', 'youtube'] } } }];
  assert.equal(story(돌림.plan({ accounts, originals: filled, existing, from: '2026-12-04', days: 1 }), 'lab-np-youtube').original, 'w');
});

test('staleWhy(12-03) — 이미 달려 있던 원고 없는 안 건 돌림 판(lab-np-youtube)은 무효, 원고가 있는 플랫폼 판 · platforms를 모르는 옛 꼴은 그대로', () => {
  const { staleWhy } = require('../tools/돌림표.js');
  const L = (platform) => ({ platform, versionKey: 'NP', timeZone: 'Asia/Kathmandu', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], blocked: null });
  const rotation = { 'lab-np-youtube': L('youtube'), 'lab-np-facebook': L('facebook') };
  const piece = (v) => ({ name: 'LAB_와요한낱말_mn_20261030', dead: false, waiting: null, prep: { 돌림: { 형식: '이야기', 쓸날: '2026-10-30' } },
    original: { 형식: '이야기', 판본: { NP: { 파일: '게시/판본/NP/video.mp4' } } }, versions: { NP: v } });
  const plate = (계정) => ({ 계정, 파일: '게시/판본/NP/video.mp4', 시각: '2026-12-04T13:00:00+05:45', 돌림: true, 지문: 'abc' });
  const now = Date.parse('2026-12-03T12:00:00+09:00');
  const 페북만 = piece({ ready: true, sha: 'abc', platforms: ['facebook'] });
  assert.equal(staleWhy(페북만, plate('lab-np-youtube'), { rotation, now }), '판본 NP에 youtube 원고가 없다');
  assert.equal(staleWhy(페북만, plate('lab-np-facebook'), { rotation, now }), null, '원고가 있는 플랫폼 판은 제자리');
  assert.equal(staleWhy(piece({ ready: true, sha: 'abc' }), plate('lab-np-youtube'), { rotation, now }), null, 'platforms를 모르면 옛 셈 그대로');
  assert.equal(staleWhy(piece({ ready: true, sha: 'abc', platforms: [] }), plate('lab-np-youtube'), { rotation, now }), '판본 NP에 youtube 원고가 없다', '원고가 하나도 없으면 막는다');
});

test('돌림표 명령(12-03) — 판본에 그 플랫폼 원고가 없으면 칸을 안 받고(--json platforms), 이미 달린 판은 --다시 --쓰기가 빼며, 원고를 채우면 받는다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  원장고침(m, (acc) => { acc['lab-th-facebook'] = { ...acc['lab-th-youtube'], platform: 'facebook', postRoute: 'meta' }; });
  const 셈 = () => { const r = m.run('--부터', '2026-11-20', '--일수', '2', '--json'); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const j = 셈();
  assert.deepEqual(j.versions[G].TH.platforms, ['youtube'], '원고 파일이 있는 플랫폼만');
  const fb = j.cells.filter((c) => c.account === 'lab-th-facebook' && c.format === '이야기');
  assert.equal(fb.length, 2);
  assert.ok(fb.every((c) => !c.original && c.whyCode === 'version' && /facebook 원고 없음/.test(c.why)), JSON.stringify(fb));
  assert.ok(j.cells.some((c) => c.account === 'lab-th-youtube' && c.original), '원고가 있는 유튜브는 그대로 받는다');

  // 고치기 전에 달린 원고 없는 안 건 돌림 판 — --다시 --쓰기가 까닭과 함께 뺀다(다시 달지 않는다)
  const prep = 읽기(m, G);
  prep.판.push({ 계정: 'lab-th-facebook', 파일: '게시/판본/TH/video.mp4', 시각: '2026-11-21T13:00:00+07:00', 언어: 'th', 돌림: true, 지문: sha(path.join(m.root, G, '게시', '판본', 'TH', 'video.mp4')) });
  적기(m, G, '준비.json', prep);
  const re = m.run('--부터', '2026-11-20', '--일수', '2', '--다시', '--쓰기');
  assert.equal(re.status, 0, re.stderr);
  assert.match(re.stdout, new RegExp(`뺀 안 건 돌림 판 \\d+: .*${G} lab-th-facebook 2026-11-21T13:00\\(판본 TH에 facebook 원고가 없다\\)`));
  assert.equal(읽기(m, G).판.some((p) => p.계정 === 'lab-th-facebook'), false);
  assert.equal(읽기(m, N).판.some((p) => p.계정 === 'lab-th-facebook'), false);

  // 페이스북 원고를 채우면 그 판본을 받는다
  for (const name of [G, N]) {
    원고쓰기(path.join(m.root, name), 'TH', 'th', { platform: 'facebook' }, '원고_facebook.json');
    const p = 읽기(m, name);
    p.돌림.판본.TH.원고.facebook = '게시/판본/TH/원고_facebook.json';
    적기(m, name, '준비.json', p);
  }
  const after = 셈();
  assert.deepEqual(after.versions[G].TH.platforms, ['youtube', 'facebook']);
  assert.ok(after.cells.some((c) => c.account === 'lab-th-facebook' && c.original), JSON.stringify(after.cells.filter((c) => c.account === 'lab-th-facebook')));
});


// 12-03 교차 검수(lab-automation-4tracks-20261203) GA1 · CA2 — 원고 없이 달린 안 건 돌림 판에 뒤에 판본 원고가 더해져도 무효로 잡고,
// 플랫폼을 모르는 계정은 원고 플랫폼 셈으로 빼지 않는다(tools/lib/돌림.js versionReadyFor와 같은 셈).
test('staleWhy(GA1 · CA2) — 판에 달린 원고가 판본의 그 플랫폼 원고와 다르면 무효, 플랫폼을 모르는 계정은 원고 플랫폼 셈으로 빼지 않는다', () => {
  const { staleWhy } = require('../tools/돌림표.js');
  const L = (platform) => ({ ...(platform ? { platform } : {}), versionKey: 'NP', timeZone: 'Asia/Kathmandu', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], blocked: null });
  const rotation = { 'lab-np-youtube': L('youtube'), 'lab-np-facebook': L('facebook'), 'lab-np-x': L(null) };
  const piece = (v, 원고) => ({ name: 'LAB_와요한낱말_mn_20261030', dead: false, waiting: null, prep: { 돌림: { 형식: '이야기', 쓸날: '2026-10-30' } },
    original: { 형식: '이야기', 판본: { NP: { 파일: '게시/판본/NP/video.mp4', ...(원고 ? { 원고 } : {}) } } }, versions: { NP: v } });
  const plate = (계정, extra = {}) => ({ 계정, 파일: '게시/판본/NP/video.mp4', 시각: '2026-12-04T13:00:00+05:45', 돌림: true, 지문: 'abc', ...extra });
  const now = Date.parse('2026-12-03T12:00:00+09:00');
  const 둘다 = piece({ ready: true, sha: 'abc', platforms: ['facebook', 'youtube'] }, { facebook: '게시/판본/NP/원고_facebook.json', youtube: '게시/판본/NP/원고_youtube.json' });

  // 원고 없이 달렸던 유튜브 판 — 뒤에 원고_youtube.json이 판본에 더해졌다
  assert.equal(staleWhy(둘다, plate('lab-np-youtube'), { rotation, now }), '판 원고가 판본 NP의 youtube 원고와 다르다');
  assert.equal(staleWhy(둘다, plate('lab-np-youtube', { 원고: '게시/판본/NP/원고.json' }), { rotation, now }), '판 원고가 판본 NP의 youtube 원고와 다르다', '옛 원고를 단 판도 무효');
  assert.equal(staleWhy(둘다, plate('lab-np-youtube', { 원고: '게시/판본/NP/원고_youtube.json' }), { rotation, now }), null, '같은 원고면 제자리');
  assert.equal(staleWhy(둘다, plate('lab-np-youtube', { 원고: '게시\\판본\\NP\\원고_youtube.json' }), { rotation, now }), null, '역슬래시 꼴도 같은 원고');
  assert.equal(staleWhy(둘다, plate('lab-np-facebook', { 원고: '게시/판본/NP/원고_facebook.json' }), { rotation, now }), null);
  // 게시글(.txt) 원고는 판의 「게시글」 칸으로 단다
  const 글판본 = piece({ ready: true, sha: 'abc', platforms: ['youtube'] }, { youtube: '게시/판본/NP/게시글_youtube.txt' });
  assert.equal(staleWhy(글판본, plate('lab-np-youtube', { 게시글: '게시/판본/NP/게시글_youtube.txt' }), { rotation, now }), null);
  assert.equal(staleWhy(글판본, plate('lab-np-youtube'), { rotation, now }), '판 원고가 판본 NP의 youtube 원고와 다르다');
  // 판본에 그 플랫폼 원고 칸이 없으면(옛 꼴) 원고를 견주지 않는다
  assert.equal(staleWhy(piece({ ready: true, sha: 'abc' }), plate('lab-np-youtube'), { rotation, now }), null);

  // CA2 — 플랫폼을 모르는 계정은 platforms로 빼지 않는다(「판본 NP에 undefined 원고가 없다」로 지우던 것)
  assert.equal(staleWhy(piece({ ready: true, sha: 'abc', platforms: ['facebook'] }), plate('lab-np-x'), { rotation, now }), null);
  assert.equal(staleWhy(둘다, plate('lab-np-x'), { rotation, now }), null, '플랫폼을 모르면 원고도 견주지 않는다');
  assert.equal(돌림.versionReadyFor({ versions: { NP: { ready: true, platforms: ['facebook'] } } }, { versionKey: 'NP' }), true, 'versionReadyFor와 같은 셈');
});

test('돌림표 명령(GA1) — 원고 없이 달렸던 안 건 유튜브 판은 판본에 원고_youtube.json을 더하면 --다시 --쓰기가 빼고 원고가 달린 판으로 다시 단다', (t) => {
  const m = 마당();
  t.after(m.cleanup);
  const video = path.join(m.root, G, '게시', '판본', 'TH', 'video.mp4');
  // 원고 플랫폼 셈이 생기기 전에 원고 없이 달렸던 판(원고 · 게시글 칸 없음)
  const prep = 읽기(m, G);
  prep.판.push({ 계정: 'lab-th-youtube', 파일: '게시/판본/TH/video.mp4', 시각: '2026-11-21T13:00:00+07:00', 언어: 'th', 돌림: true, 지문: sha(video) });
  // 그 뒤 판본에 유튜브 원고를 따로 더했다
  원고쓰기(path.join(m.root, G), 'TH', 'th', {}, '원고_youtube.json');
  prep.돌림.판본.TH.원고 = { youtube: '게시/판본/TH/원고_youtube.json' };
  적기(m, G, '준비.json', prep);

  const re = m.run('--부터', '2026-11-20', '--일수', '2', '--다시', '--쓰기');
  assert.equal(re.status, 0, re.stderr);
  assert.match(re.stdout, new RegExp(`뺀 안 건 돌림 판 \\d+: .*${G} lab-th-youtube 2026-11-21T13:00\\(판 원고가 판본 TH의 youtube 원고와 다르다\\)`));
  const th = [G, N].flatMap((name) => 읽기(m, name).판.filter((p) => p.계정 === 'lab-th-youtube' && p.돌림).map((p) => ({ name, p })));
  assert.ok(th.length >= 1, '태국 유튜브 판이 다시 달려야 한다');
  for (const { name, p } of th) assert.equal(p.원고, name === G ? '게시/판본/TH/원고_youtube.json' : '게시/판본/TH/원고.json', `${name} 판에 판본 원고가 달려야 한다`);
  assert.ok(th.some(({ name }) => name === G), `${G}의 태국 유튜브 판이 원고와 함께 다시 달린다`);

  // 다시 돌려도 원고가 맞는 판은 빼지 않는다
  const again = m.run('--부터', '2026-11-20', '--일수', '2', '--다시', '--쓰기');
  assert.equal(again.status, 0, again.stderr);
  assert.doesNotMatch(again.stdout, /판 원고가 판본/);
});

test('몽골 하루 3편 B안(12-07) — 손글씨이름 · 오팔린실사 칸은 12-08부터 열리고, 돌림 셈은 그 칸을 만들지 않으며 원장 검사는 통과한다', () => {
  const a = { brand: 'LAB', platform: 'instagram', language: 'mn', timeZone: 'Asia/Ulaanbaatar', seed: true,
    dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'], dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' } };
  assert.deepEqual(T.checkAccount('lab-instagram', a), []);
  assert.deepEqual(T.slotsOn(a, '2026-12-07').map((s) => s.format), ['이야기']);
  assert.deepEqual(T.slotsOn(a, '2026-12-08').map((s) => s.format), ['손글씨이름', '오팔린실사', '이야기']);
  assert.equal(T.slotFor('2026-12-08T14:00:00+09:00', a).format, '오팔린실사'); // 한국 14:00 = 울란바토르 13:00
  assert.equal(T.slotFor('2026-12-08T09:00:00+09:00', a).format, '손글씨이름');
  assert.equal(T.slotKey('lab-instagram', a, T.allSlots(a)[1]), 'lab-instagram 오팔린실사');
  // 12-09: 참여그래픽 · 댓글참여도 계정이 직접 만드는 돌림 밖 칸
  assert.deepEqual(돌림.OWN_FORMATS, ['손글씨이름', 'PULSE실사', '오팔린실사', '참여그래픽', '댓글참여']);
  const r = 돌림.plan({ accounts: { 'lab-instagram': a }, originals: [], from: '2026-12-08', days: 2 });
  assert.deepEqual(r.cells.map((c) => `${c.day} ${c.format}`), ['2026-12-08 이야기', '2026-12-09 이야기'], '앞 두 칸은 돌림 칸이 아니다');
  const b = { ...a, dailyFormats: ['손글씨이름', 'PULSE실사', '이야기'], dailyFormatsFrom: { 손글씨이름: '2026-12-08', PULSE실사: '2026-12-08' } };
  const rb = 돌림.plan({ accounts: { 'lab-instagram': b }, originals: [], from: '2026-12-08', days: 2 });
  assert.deepEqual(rb.cells.map((c) => `${c.day} ${c.format}`), ['2026-12-08 이야기', '2026-12-09 이야기'], 'PULSE실사 칸도 돌림 칸이 아니다');
});

test('12-07 교차 검수 GB3 — 시간표 전환(dailyHistory) 경계: 12-07은 옛 이야기 · 노래 칸, 12-08은 이야기 칸만이고, 전환일 새벽 판은 앞 날 20:00 노래 칸을 막는다', () => {
  const 이력 = [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' }];
  const a = { platform: 'instagram', language: 'mn', versionKey: 'MN', timeZone: 'Asia/Ulaanbaatar', seed: true,
    dailyTimes: ['08:00', '13:00', '20:00'], dailyFormats: ['손글씨이름', '오팔린실사', '이야기'], dailyTimesFrom: '2026-11-13',
    dailyFormatsFrom: { 손글씨이름: '2026-12-08', 오팔린실사: '2026-12-08' }, dailyHistory: 이력 };
  const originals = [...['s1', 's2', 's3'].map((id) => ({ id, format: '이야기', versions: ver(['MN']) })), ...['n1', 'n2'].map((id) => ({ id, format: '노래', versions: ver(['MN']) }))];
  const 칸 = (r) => r.cells.map((c) => `${c.day} ${c.slot} ${c.format}${c.taken ? ' 찬 칸' : ''}`);
  const r = 돌림.plan({ accounts: { 'lab-instagram': a }, originals, from: '2026-12-07', days: 2 });
  assert.deepEqual(칸(r), ['2026-12-07 12:00 이야기', '2026-12-07 20:00 노래', '2026-12-08 20:00 이야기']);
  assert.ok(r.cells.every((c) => c.original), '세 칸 모두 원본을 받는다');
  // 한국 12-08 01:15(울란바토르 12-08 00:15)에 나간 노래 판 — 그 현지 날짜의 새 08:00 칸이 아니라 12-07 20:00 노래 칸을 차지한다(같은 칸 두 편을 막는다)
  const 새벽 = 돌림.plan({ accounts: { 'lab-instagram': a }, originals, from: '2026-12-07', days: 2,
    existing: [{ original: 'n1', account: 'lab-instagram', time: '2026-12-08T01:15:00+09:00' }] });
  assert.deepEqual(칸(새벽), ['2026-12-07 12:00 이야기', '2026-12-07 20:00 노래 찬 칸', '2026-12-08 20:00 이야기']);
  assert.equal(새벽.cells.find((c) => c.slot === '20:00' && c.day === '2026-12-07').original, null, 'n2가 같은 칸에 또 달리지 않는다');
  // 돌림표 명령의 계정 셈도 원장의 dailyHistory를 넘긴다
  const 원장 = { 'lab-instagram': { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', rotationSeed: true, timeZone: 'Asia/Ulaanbaatar',
    dailyTimes: a.dailyTimes, dailyFormats: a.dailyFormats, dailyTimesFrom: a.dailyTimesFrom, dailyFormatsFrom: a.dailyFormatsFrom, dailyHistory: 이력 } };
  assert.deepEqual(require('../tools/돌림표.js').rotationAccounts(원장).rotation['lab-instagram'].dailyHistory, 이력);
});

// 12-07 v2 확인 검수 GC1 · GC2 · GC22 — staleWhy 칸 형식, 자정 넘긴 판의 칸 셈(돌림 · cellOwners · staleWhy · ledgerRows가 같은 T.slotAt), --준비무시의 이력 항목
test('12-07 v2 확인 검수 GC1 — staleWhy: 그 칸의 지금 형식이 원본 형식과 다르면(옛 21:00 노래 판이 새 21:00 이야기 칸에) 무효, 닫힌 칸 판도 그대로 무효', () => {
  const { staleWhy } = require('../tools/돌림표.js');
  // 시간표가 바뀌어 21:00 칸이 노래에서 이야기로, 13:00 칸이 노래로
  const rotation = { 'lab-np-youtube': { platform: 'youtube', versionKey: 'NP', timeZone: 'Asia/Kathmandu', dailyTimes: ['13:00', '21:00'], dailyFormats: ['노래', '이야기'], blocked: null } };
  const piece = (형식) => ({ name: 'LAB_시험노래_20261030', dead: false, waiting: null, prep: { 돌림: { 형식, 쓸날: '2026-10-30' } },
    original: { 형식, 판본: { NP: { 파일: '게시/판본/NP/video.mp4' } } }, versions: { NP: { ready: true, sha: 'abc' } } });
  const plate = (시각) => ({ 계정: 'lab-np-youtube', 파일: '게시/판본/NP/video.mp4', 시각, 돌림: true, 지문: 'abc' });
  const now = Date.parse('2026-12-03T12:00:00+09:00');
  assert.equal(staleWhy(piece('노래'), plate('2026-12-04T21:00:00+05:45'), { rotation, now }), '현지 2026-12-04 21:00 칸은 이야기 칸이다(원본은 노래)');
  assert.equal(staleWhy(piece('노래'), plate('2026-12-04T13:00:00+05:45'), { rotation, now }), null, '노래 칸이면 제자리');
  assert.equal(staleWhy(piece('이야기'), plate('2026-12-04T21:00:00+05:45'), { rotation, now }), null);
  // 앞 칸이 닫힌 계정(dailyTimesFrom 「미정」) — 13:00 판은 열린 21:00 칸으로 옮겨 세지 않고 닫힌 칸으로 본다
  const 닫힘 = { 'lab-np-youtube': { ...rotation['lab-np-youtube'], dailyTimesFrom: '미정' } };
  assert.equal(staleWhy(piece('노래'), plate('2026-12-04T13:00:00+05:45'), { rotation: 닫힘, now }), '현지 2026-12-04 13:00 칸이 닫혀 있다');
});

test('12-07 v2 확인 검수 GC2 — 자정 넘긴 판(울란바토르 00:10)은 돌림 셈 · cellOwners · staleWhy · ledgerRows 모두 앞 날 20:00 칸', () => {
  const { staleWhy, cellOwners, ledgerRows } = require('../tools/돌림표.js');
  const a = { platform: 'instagram', language: 'mn', versionKey: 'MN', timeZone: 'Asia/Ulaanbaatar', seed: true, blocked: null,
    dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '2026-11-13' };
  const rotation = { 'lab-instagram': a };
  const 새벽 = '2026-12-08T01:10:00+09:00'; // 울란바토르 12-08 00:10
  const at = T.slotAt(새벽, a, { 돌아서: true, 열린칸만: true });
  assert.deepEqual([at.day, at.slot.time, at.rawDay, at.rawTime], ['2026-12-07', '20:00', '2026-12-08', '00:10']);
  // 돌림 셈 — 그 판이 12-07 20:00 노래 칸을 차지한다
  const originals = ['n1', 'n2'].map((id) => ({ id, format: '노래', versions: ver(['MN']) }));
  const r = 돌림.plan({ accounts: rotation, originals, from: '2026-12-07', days: 2, existing: [{ original: 'n1', account: 'lab-instagram', time: 새벽 }] });
  assert.ok(r.cells.find((c) => c.day === '2026-12-07' && c.slot === '20:00').taken, '앞 날 20:00 칸이 찬 칸');
  assert.equal(r.cells.find((c) => c.day === '2026-12-08' && c.slot === '20:00').taken, undefined, '그 현지 날짜(12-08) 칸은 비어 있다');
  // cellOwners — 같은 칸 열쇠
  const 손판 = { name: 'LAB_손으로단편_20261207', dead: false, prep: { 판: [{ 계정: 'lab-instagram', 시각: 새벽 }] }, stateOf: () => null };
  const shared = cellOwners([손판], rotation);
  assert.deepEqual([...shared.keys()], ['lab-instagram|2026-12-07|20:00']);
  // staleWhy — 12-07 20:00 칸에 달린 안 건 돌림 판은 그 손판과 같은 칸 두 번
  const piece = { name: 'LAB_돌림노래_20261030', dead: false, waiting: null, prep: { 돌림: { 형식: '노래', 쓸날: '2026-10-30' } },
    original: { 형식: '노래', 판본: { MN: { 파일: '게시/판본/MN/video.mp4' } } }, versions: { MN: { ready: true, sha: 'abc' } } };
  const plate = { 계정: 'lab-instagram', 파일: '게시/판본/MN/video.mp4', 시각: '2026-12-07T21:00:00+09:00', 돌림: true, 지문: 'abc' };
  assert.equal(staleWhy(piece, plate, { rotation, now: Date.parse('2026-12-06T12:00:00+09:00'), shared }), `같은 칸에 ${손판.name}의 판이 있다(같은 칸 두 번)`);
  // ledgerRows — 현지날짜 · 칸도 같은 셈(그 현지 날짜 12-08이 아니라 12-07 20:00)
  const run = { pieces: [손판], accounts: { 'lab-instagram': { ...a, brand: 'LAB' } }, rotation, holds: null, cfg: {} };
  const { rows } = ledgerRows(run, { from: '2026-12-07', days: 2 });
  assert.deepEqual(rows.map((x) => [x.현지날짜, x.칸, x.형식]), [['2026-12-07', '20:00', '노래']]);
});

test('12-07 v2 확인 검수 GC22 — --준비무시는 dailyHistory 항목의 dailyTimesFrom · dailyFormatsFrom 「미정」도 푼다', () => {
  const { rotationAccounts } = require('../tools/돌림표.js');
  const 이력 = [{ before: '2026-12-08', dailyTimes: ['12:00', '20:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: '미정', dailyFormatsFrom: { 노래: '미정' } }];
  const 원장 = { 'lab-instagram': { brand: 'LAB', platform: 'instagram', dailyLine: 'LAB 몽골', rotationSeed: true, timeZone: 'Asia/Ulaanbaatar',
    dailyTimes: ['08:00', '20:00'], dailyFormats: ['손글씨이름', '이야기'], dailyTimesFrom: '2026-11-13', dailyHistory: 이력 } };
  const 그대로 = rotationAccounts(원장).rotation['lab-instagram'];
  assert.deepEqual(그대로.dailyHistory, 이력, '--준비무시 없이는 원장 값 그대로');
  assert.deepEqual(T.slotsOn(그대로, '2026-12-05'), [], '옛 시간표 날 — 앞 칸 미정 · 노래 미정이라 칸 없음');
  const 풂 = rotationAccounts(원장, { ignoreReady: true }).rotation['lab-instagram'];
  assert.equal(풂.dailyHistory[0].dailyTimesFrom, '', '「미정」은 여는 날 없음(지금 값을 물려받지 않게 빈 글자)');
  assert.deepEqual(풂.dailyHistory[0].dailyFormatsFrom, { 노래: undefined });
  assert.deepEqual(T.slotsOn(풂, '2026-12-05').map((s) => `${s.time} ${s.format}`), ['12:00 이야기', '20:00 노래']);
  assert.equal(이력[0].dailyTimesFrom, '미정', '원장 값은 고치지 않는다');
  // 이력의 날짜 여는 날은 그대로 둔다
  const 날짜 = rotationAccounts({ 'lab-instagram': { ...원장['lab-instagram'], dailyHistory: [{ ...이력[0], dailyTimesFrom: '2026-12-01', dailyFormatsFrom: { 노래: '2026-12-03' } }] } }, { ignoreReady: true });
  assert.deepEqual([날짜.rotation['lab-instagram'].dailyHistory[0].dailyTimesFrom, 날짜.rotation['lab-instagram'].dailyHistory[0].dailyFormatsFrom], ['2026-12-01', { 노래: '2026-12-03' }]);
});

test('GD12 — dailyTimesFrom 「미정」으로 닫힌 앞 칸은 요일 목록의 형식도 closedStory에 모두 적는다', () => {
  const { rotationAccounts } = require('../tools/돌림표.js');
  const a = { brand: 'LAB', dailyLine: true, platform: 'instagram', rotationSeed: true, timeZone: 'Asia/Tokyo', dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyTimesFrom: T.PENDING,
    dailyWeekdayFormats: { mon: ['손글씨이름', '노래'], sun: ['참여그래픽', '노래'], tue: ['이야기', '노래'] } };
  const { closedStory } = rotationAccounts({ 'lab-jp-instagram': a });
  assert.equal(closedStory.length, 1);
  assert.deepEqual([...closedStory[0].closed].sort(), ['13:00 손글씨이름', '13:00 이야기', '13:00 참여그래픽'].sort());
  assert.ok(!closedStory[0].closed.some((x) => x.startsWith('21:00')), '맨 끝 칸은 닫히지 않는다');
});

test('몽골 4계정은 12-16부터 낮과 밤에 편성하고 수요일 손글씨이름을 뺀 주 13칸을 돌린다', () => {
  const { rotationAccounts } = require('../tools/돌림표.js');
  const { accounts } = require('../docs/마케팅/sns-계정.json');
  const { rotation } = rotationAccounts(accounts);
  for (const key of ['lab-instagram', 'lab-facebook', 'lab-tiktok', 'lab-youtube']) {
    const 칸 = (day) => T.slotsOn(rotation[key], day).map((s) => s.time);
    assert.deepEqual(칸('2026-12-15'), ['08:00', '13:00', '20:00'], key);
    assert.deepEqual(칸('2026-12-16'), ['12:00', '20:00'], key);
    assert.deepEqual(칸('2026-12-17'), ['12:00', '20:00'], key);
    assert.deepEqual(칸('2026-12-19'), ['12:00', '20:00'], key);
    const { cells } = 돌림.plan({ accounts: { [key]: rotation[key] }, originals: [], from: '2026-12-16', days: 7 });
    assert.equal(cells.length, 13, key);
    assert.ok(cells.every((c) => c.format === '이야기'), key);
    assert.deepEqual(cells.filter((c) => c.day === '2026-12-16').map((c) => c.slot), ['20:00'], key);
  }
});
