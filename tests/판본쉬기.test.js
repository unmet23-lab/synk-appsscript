'use strict';
// 판본 쉬기(오리진 판 261214-ALL-lab-version-prune) — 경계(가운데값 9 · 10회, 최고 199 · 200회, 7 · 8편), 8채널 보호, 관측 0편,
// 몽골 본 계정 제외, 되살리기 뒤 원래 값과 같음, 원장 파일의 줄끝 · 다른 칸 보존.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 쉬기 = require('../tools/판본쉬기.js');

const TOOL = path.resolve(__dirname, '..', 'tools', '판본쉬기.js');
const NOW = Date.parse('2026-12-17T03:00:00Z'); // 한국 12-17 12:00
const DAY = 86400000;

const 나라계정 = (over = {}) => ({ brand: 'LAB', platform: 'youtube', countryCode: 'MX', language: 'es', dailyLine: 'LAB 나라별', timeZone: 'America/Mexico_City',
  dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], postRoute: 'workspace', dailyFrom: '2026-11-12', ...over });

// 계정 하나의 게시물들 — 조회 목록 하나에 게시물 하나, 게시는 하루씩 앞으로
function 게시물(account, views, { age = 1, point = '7d', 시작 = 0 } = {}) {
  return views.map((v, i) => {
    const pub = NOW - (age + i) * DAY;
    return { kind: '판정', at: new Date(pub + 8 * DAY).toISOString(), post: `youtube:${account}-${시작 + i}`, point, account, brand: 'LAB',
      publishedAt: new Date(pub).toISOString(), observedAt: new Date(pub + 7 * DAY).toISOString(), metrics: { views: v } };
  });
}
const 같은값 = (n, v) => Array.from({ length: n }, () => v);
const 표 = (accounts, rows, now = NOW) => 쉬기.판정표({ accounts, ledgerRows: rows, now });
const 줄 = (out, key) => out.표.find((r) => r.계정 === key);

test('가운데값 9회는 쉼, 10회는 유지(8편 · 최고는 문턱 아래)', () => {
  const accounts = { 'lab-a': 나라계정(), 'lab-b': 나라계정() };
  const out = 표(accounts, [...게시물('lab-a', 같은값(8, 9)), ...게시물('lab-b', 같은값(8, 10))]);
  assert.equal(줄(out, 'lab-a').가운데값, 9);
  assert.equal(줄(out, 'lab-a').판정, '쉼');
  assert.equal(줄(out, 'lab-b').가운데값, 10);
  assert.equal(줄(out, 'lab-b').판정, '유지');
});

test('가운데값은 반올림하지 않는다 — 짝수 편의 9.5회는 10회 미만이라 쉼', () => {
  assert.equal(쉬기.가운데([9, 9, 9, 9, 10, 10, 10, 10]), 9.5);
  const out = 표({ 'lab-a': 나라계정() }, 게시물('lab-a', [9, 9, 9, 9, 10, 10, 10, 10]));
  assert.equal(줄(out, 'lab-a').판정, '쉼');
});

test('최고 199회는 쉼, 200회는 유지(가운데값은 문턱 아래)', () => {
  const accounts = { 'lab-a': 나라계정(), 'lab-b': 나라계정() };
  const out = 표(accounts, [...게시물('lab-a', [...같은값(7, 1), 199]), ...게시물('lab-b', [...같은값(7, 1), 200])]);
  assert.equal(줄(out, 'lab-a').최고, 199);
  assert.equal(줄(out, 'lab-a').판정, '쉼');
  assert.equal(줄(out, 'lab-b').최고, 200);
  assert.equal(줄(out, 'lab-b').판정, '유지');
});

test('7편은 관측 부족, 8편은 쉼', () => {
  const accounts = { 'lab-a': 나라계정(), 'lab-b': 나라계정() };
  const out = 표(accounts, [...게시물('lab-a', 같은값(7, 1)), ...게시물('lab-b', 같은값(8, 1))]);
  assert.equal(줄(out, 'lab-a').편수, 7);
  assert.equal(줄(out, 'lab-a').판정, '관측 부족');
  assert.equal(줄(out, 'lab-b').편수, 8);
  assert.equal(줄(out, 'lab-b').판정, '쉼');
});

test('관측 0편은 게시 확인 — 8채널이어도 시험 중보다 먼저 보인다', () => {
  const accounts = { 'lab-np-youtube': 나라계정({ countryCode: 'NP' }), 'lab-vn-instagram': 나라계정({ platform: 'instagram', countryCode: 'VN' }) };
  const out = 표(accounts, 게시물('lab-np-youtube', [3], { age: 40 })); // 28일 밖의 옛 게시물 하나
  assert.equal(줄(out, 'lab-np-youtube').편수, 0);
  assert.equal(줄(out, 'lab-np-youtube').판정, '게시 확인');
  assert.ok(줄(out, 'lab-np-youtube').마지막게시, '28일 밖이어도 마지막 관측 게시는 보인다');
  assert.equal(줄(out, 'lab-vn-instagram').판정, '게시 확인');
});

test('28일 밖 게시물은 세지 않고, 게시물마다 가장 늦은 관측 하나만 본다', () => {
  const 옛 = 게시물('lab-a', 같은값(8, 1), { age: 30 }); // 모두 28일 밖
  const 새 = 게시물('lab-a', 같은값(8, 1), { point: '24h', 시작: 100 });
  // 같은 게시물의 7일 관측이 뒤에 와서 300회 — 24시간 값 1회가 아니라 300회로 센다
  const 늦은 = { ...새[0], point: '7d', observedAt: new Date(Date.parse(새[0].observedAt) + 6 * DAY).toISOString(), metrics: { views: 300 } };
  const out = 표({ 'lab-a': 나라계정() }, [...옛, ...새, 늦은]);
  assert.equal(줄(out, 'lab-a').편수, 8);
  assert.equal(줄(out, 'lab-a').최고, 300);
  assert.equal(줄(out, 'lab-a').판정, '유지');
});

test('12-09 결정의 8채널은 12-29까지 시험 중(적용 안 함), 12-30부터 기준대로 판정한다', () => {
  assert.equal(쉬기.시험채널.length, 8);
  const accounts = Object.fromEntries(쉬기.시험채널.map((k) => [k, 나라계정()]));
  const rows = 쉬기.시험채널.flatMap((k) => 게시물(k, 같은값(10, 1)));
  const 시험 = 표(accounts, rows, Date.parse('2026-12-29T14:59:00Z')); // 한국 12-29 23:59
  for (const k of 쉬기.시험채널) {
    assert.equal(줄(시험, k).판정, '시험 중', k);
    assert.equal(줄(시험, k).기준대로, '쉼', k);
  }
  const ledger = { accounts: structuredClone(accounts) };
  const r = 쉬기.쉬기적용(ledger, 시험.표, 시험.오늘);
  assert.deepEqual(r.바꿈, []);
  assert.deepEqual(ledger.accounts, accounts, '시험 중 8채널은 원장이 그대로다');
  const 끝난뒤 = 표(accounts, rows, Date.parse('2026-12-29T15:00:00Z')); // 한국 12-30 00:00
  for (const k of 쉬기.시험채널) assert.equal(줄(끝난뒤, k).판정, '쉼', k);
});

test('몽골 본 계정과 텔레그램은 판정 표에 없고 적용도 안 된다', () => {
  const accounts = {
    'lab-instagram': 나라계정({ platform: 'instagram', countryCode: 'MN', dailyLine: 'LAB 몽골', rotationSeed: true }),
    'lab-x-telegram': 나라계정({ platform: 'telegram' }),
    'lab-mx-youtube': 나라계정(),
  };
  const rows = Object.keys(accounts).flatMap((k) => 게시물(k, 같은값(10, 1)));
  const out = 표(accounts, rows);
  assert.deepEqual(out.표.map((r) => r.계정), ['lab-mx-youtube']);
  assert.deepEqual(out.뺀계정.sort(), ['lab-instagram', 'lab-x-telegram']);
  const ledger = { accounts: structuredClone(accounts) };
  쉬기.쉬기적용(ledger, out.표, out.오늘);
  assert.deepEqual(ledger.accounts['lab-instagram'], accounts['lab-instagram']);
  assert.deepEqual(ledger.accounts['lab-x-telegram'], accounts['lab-x-telegram']);
});

test('적용은 12-03과 같은 꼴(dailyLine 자리에 previousDailyLine, dailyOff · dailyBlocked에 날짜 · 숫자 · 되살리는 법), 되살리기는 칸 차례까지 원래대로', () => {
  const 원래 = 나라계정();
  const ledger = { accounts: { 'lab-mx-youtube': structuredClone(원래) } };
  const out = 표(ledger.accounts, 게시물('lab-mx-youtube', [...같은값(11, 1), 19]));
  const r = 쉬기.쉬기적용(ledger, out.표, out.오늘);
  assert.deepEqual(r.바꿈.map((x) => x.계정), ['lab-mx-youtube']);
  const a = ledger.accounts['lab-mx-youtube'];
  assert.equal(a.dailyLine, undefined);
  assert.equal(a.previousDailyLine, 'LAB 나라별');
  assert.equal(a.dailyOff, a.dailyBlocked);
  assert.match(a.dailyBlocked, /^2026-12-17 판본 쉼\(tools\/판본쉬기\.js/);
  assert.match(a.dailyBlocked, /28일 12편 · 조회 가운데값 1회 · 최고 19회/);
  assert.match(a.dailyBlocked, /되살리기: node tools\/판본쉬기\.js --되살리기 lab-mx-youtube$/);
  // 옛 줄은 dailyLine이 있던 자리에, 두 까닭 칸은 바로 뒤에 — 나머지 칸 차례는 그대로
  const keys = Object.keys(a);
  assert.deepEqual(keys.slice(keys.indexOf('previousDailyLine'), keys.indexOf('previousDailyLine') + 3), ['previousDailyLine', 'dailyOff', 'dailyBlocked']);
  assert.deepEqual(keys.filter((k) => !['previousDailyLine', 'dailyOff', 'dailyBlocked'].includes(k)), Object.keys(원래).filter((k) => k !== 'dailyLine'));
  // 쉬는 계정은 판정 표에서 빠지고 「쉬는 계정」에 숫자와 함께 남는다
  const 뒤 = 표(ledger.accounts, 게시물('lab-mx-youtube', [...같은값(11, 1), 19]));
  assert.equal(뒤.표.length, 0);
  assert.deepEqual(뒤.쉬는중.map((x) => x.계정), ['lab-mx-youtube']);
  // 되살리기
  쉬기.되살리기(ledger, 'lab-mx-youtube');
  assert.equal(JSON.stringify(ledger.accounts['lab-mx-youtube']), JSON.stringify(원래), '되살린 계정은 칸 차례까지 원래와 같다');
});

test('이미 막혔거나 옛 줄이 있는 계정은 적용하지 않고, 이 도구가 쉬게 하지 않은 계정은 되살리지 않는다', () => {
  const accounts = {
    'lab-a': 나라계정({ dailyBlocked: '플랫폼 경고' }),
    'lab-b': 나라계정({ previousDailyLine: 'LAB 영어' }),
    'lab-old': { ...나라계정(), previousDailyLine: 'LAB 나라별', dailyOff: '2026-12-03 발행 중단', dailyBlocked: '2026-12-03 발행 중단' },
  };
  delete accounts['lab-old'].dailyLine; // 12-03에 손으로 멈춘 계정 — 줄 칸이 없다
  const ledger = { accounts: structuredClone(accounts) };
  const out = 표(ledger.accounts, [...게시물('lab-a', 같은값(8, 1)), ...게시물('lab-b', 같은값(8, 1))]);
  const r = 쉬기.쉬기적용(ledger, out.표, out.오늘);
  assert.deepEqual(r.바꿈, []);
  assert.deepEqual(r.건너뜀.map((x) => x.계정).sort(), ['lab-a', 'lab-b']);
  assert.deepEqual(ledger.accounts, accounts);
  assert.throws(() => 쉬기.되살리기(ledger, 'lab-old'), /이 도구가 쉬게 한 계정이 아니다/);
  assert.throws(() => 쉬기.되살리기(ledger, 'lab-a'), /이미 매일 줄/);
  assert.throws(() => 쉬기.되살리기(ledger, 'lab-none'), /원장에 없는 계정/);
});

test('검수 GA5 — 관측 시각은 글자가 아니라 순간으로 견준다(+09:00과 Z가 섞여도 실제로 늦은 관측)', () => {
  const rows = 게시물('lab-a', 같은값(8, 1));
  const 이른 = { ...rows[0], observedAt: '2026-12-15T12:00:00+09:00', metrics: { views: 1 } }; // = 03:00Z
  const 늦은 = { ...rows[0], observedAt: '2026-12-15T04:00:00Z', metrics: { views: 300 } };
  const 시각없음 = { ...rows[0], observedAt: '', at: '2099-01-01T00:00:00Z', metrics: { views: 2 } };
  const latest = 쉬기.게시물별최신([늦은, 이른, 시각없음]);
  assert.equal(latest.get(rows[0].post).metrics.views, 300);
  const out = 표({ 'lab-a': 나라계정() }, [...rows.slice(1), 이른, 늦은]);
  assert.equal(줄(out, 'lab-a').최고, 300);
  assert.equal(줄(out, 'lab-a').판정, '유지');
});

test('검수 GA3 — 쉬게 한 뒤 dailyBlocked에 다른 까닭이 덧붙었거나 dailyOff가 바뀌면 되살리지 않는다', () => {
  const make = () => {
    const ledger = { accounts: { 'lab-mx-youtube': 나라계정() } };
    const out = 표(ledger.accounts, 게시물('lab-mx-youtube', 같은값(8, 1)));
    쉬기.쉬기적용(ledger, out.표, out.오늘);
    return ledger;
  };
  const 덧붙임 = make();
  덧붙임.accounts['lab-mx-youtube'].dailyBlocked += ' · 12-20 플랫폼 경고';
  assert.throws(() => 쉬기.되살리기(덧붙임, 'lab-mx-youtube'), /이 도구가 쓴 글 그대로가 아니다/);
  const 앞에 = make();
  앞에.accounts['lab-mx-youtube'].dailyBlocked = `플랫폼 경고 · ${앞에.accounts['lab-mx-youtube'].dailyBlocked}`;
  앞에.accounts['lab-mx-youtube'].dailyOff = 앞에.accounts['lab-mx-youtube'].dailyBlocked;
  assert.throws(() => 쉬기.되살리기(앞에, 'lab-mx-youtube'), /이 도구가 쓴 글 그대로가 아니다/);
  const 끔만 = make();
  끔만.accounts['lab-mx-youtube'].dailyOff = '12-20 다른 까닭으로 매일 판 밖';
  assert.throws(() => 쉬기.되살리기(끔만, 'lab-mx-youtube'), /이 도구가 쓴 글 그대로가 아니다/);
  const 괄호안 = make(); // 다시 검수 GA3 — 두 칸 모두 기준 괄호 안에 까닭을 끼워도 받지 않는다
  괄호안.accounts['lab-mx-youtube'].dailyBlocked = 괄호안.accounts['lab-mx-youtube'].dailyBlocked.replace('최고 200회 미만)', '최고 200회 미만 · 플랫폼 경고)');
  괄호안.accounts['lab-mx-youtube'].dailyOff = 괄호안.accounts['lab-mx-youtube'].dailyBlocked;
  assert.notEqual(괄호안.accounts['lab-mx-youtube'].dailyBlocked, make().accounts['lab-mx-youtube'].dailyBlocked);
  assert.throws(() => 쉬기.되살리기(괄호안, 'lab-mx-youtube'), /이 도구가 쓴 글 그대로가 아니다/);
  const 숫자고침 = make();
  숫자고침.accounts['lab-mx-youtube'].dailyBlocked = 숫자고침.accounts['lab-mx-youtube'].dailyBlocked.replace('28일 8편', '28일 8편(손으로 확인함)');
  숫자고침.accounts['lab-mx-youtube'].dailyOff = 숫자고침.accounts['lab-mx-youtube'].dailyBlocked;
  assert.throws(() => 쉬기.되살리기(숫자고침, 'lab-mx-youtube'), /이 도구가 쓴 글 그대로가 아니다/);
  const 남의계정 = make();
  assert.throws(() => 쉬기.되살리기({ accounts: { 'lab-np-facebook': 남의계정.accounts['lab-mx-youtube'] } }, 'lab-np-facebook'), /이 도구가 쓴 글 그대로가 아니다/, '다른 계정 이름의 되살리기 글이면 받지 않는다');
  assert.doesNotThrow(() => 쉬기.되살리기(make(), 'lab-mx-youtube'));
});

test('검수 GA7 — 빈 글자 dailyOff · null previousDailyLine도 있는 칸으로 보고 적용하지 않는다', () => {
  const accounts = { 'lab-a': 나라계정({ dailyOff: '' }), 'lab-b': 나라계정({ previousDailyLine: null }) };
  const ledger = { accounts: structuredClone(accounts) };
  const out = 표(ledger.accounts, [...게시물('lab-a', 같은값(8, 1)), ...게시물('lab-b', 같은값(8, 1))]);
  const r = 쉬기.쉬기적용(ledger, out.표, out.오늘);
  assert.deepEqual(r.바꿈, []);
  assert.deepEqual(ledger.accounts, accounts);
});

test('검수 GA2 — 고치는 동안 다른 쓰기가 원장을 바꾸면 새 판을 다시 읽어 얹고, 남이 바꾼 칸을 지우지 않는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본쉬기-경합-'));
  const file = path.join(dir, 'sns-계정.json');
  try {
    fs.writeFileSync(file, `${JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정(), 'lab-tw-youtube': 나라계정({ countryCode: 'TW' }) } }, null, 2)}\n`);
    let 번 = 0;
    쉬기.원장고치기(file, (ledger) => {
      번 += 1;
      if (번 === 1) { // 첫 고침 도중 다른 프로세스가 대만 계정을 바꿔 저장한 것처럼
        const other = JSON.parse(fs.readFileSync(file, 'utf8'));
        other.accounts['lab-tw-youtube'].postRouteVerified = true;
        fs.writeFileSync(file, `${JSON.stringify(other, null, 2)}\n`);
      }
      ledger.accounts['lab-mx-youtube'].memo = '고침';
      return { 바뀜: true };
    });
    const 뒤 = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(번, 2, '바뀐 판을 다시 읽어 한 번 더 얹었다');
    assert.equal(뒤.accounts['lab-tw-youtube'].postRouteVerified, true, '남이 바꾼 칸이 남는다');
    assert.equal(뒤.accounts['lab-mx-youtube'].memo, '고침');
    assert.deepEqual(fs.readdirSync(dir), ['sns-계정.json'], '임시 파일이 남지 않는다');
    assert.throws(() => 쉬기.원장고치기(file, (ledger) => { fs.writeFileSync(file, `${JSON.stringify({ ...ledger, n: Math.random() })}\n`); return { 바뀜: true }; }), /연달아 바뀌었다/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(쉬기.잠금파일(file), { force: true });
  }
});

test('다시 검수 GA2 — 다른 판본쉬기가 같은 원장을 잡고 있으면 기다리다 쓰지 않고 멈추고, 풀린 뒤에는 고친다', () => {
  const { OS잠금 } = require('../tools/lib/OS잠금');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본쉬기-잠금-'));
  const file = path.join(dir, 'sns-계정.json');
  const 처음 = `${JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정() } }, null, 2)}\n`;
  const 고침 = (ledger) => { ledger.accounts['lab-mx-youtube'].memo = '고침'; return { 바뀜: true }; };
  try {
    fs.writeFileSync(file, 처음);
    const 남 = OS잠금(쉬기.잠금파일(file));
    assert.ok(!남.busy);
    try {
      assert.throws(() => 쉬기.원장고치기(file, 고침, { 기다림ms: 50 }), /다른 판본쉬기가/);
      assert.equal(fs.readFileSync(file, 'utf8'), 처음, '잠긴 동안 원장을 쓰지 않는다');
    } finally { 남.풀기(); }
    쉬기.원장고치기(file, 고침, { 기다림ms: 50 });
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).accounts['lab-mx-youtube'].memo, '고침');
    const 다시 = OS잠금(쉬기.잠금파일(file));
    assert.equal(다시.busy, undefined, '고친 뒤 잠금을 풀어 둔다');
    다시.풀기();
  } finally {
    fs.rmSync(쉬기.잠금파일(file), { force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('검수 GA4 · GA6 — 값 없는 옵션 · 모르는 인자 · 못 읽는 성과 줄이면 멈추고 원장을 바꾸지 않는다, BOM으로 시작하는 성과 파일은 읽는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본쉬기-인자-'));
  const 원장 = path.join(dir, 'sns-계정.json');
  const 성과 = path.join(dir, '성과.jsonl');
  const 처음 = `${JSON.stringify({ accounts: { 'lab-mx-youtube': 나라계정() } }, null, 2)}\n`;
  fs.writeFileSync(원장, 처음);
  const rows = 게시물('lab-mx-youtube', 같은값(8, 1));
  const 큰 = { ...게시물('lab-mx-youtube', [300], { 시작: 99 })[0] };
  const run = (...args) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
  try {
    // 값을 빠뜨린 --원장이 실제 원장으로 새지 않는다
    assert.equal(run('--적용', '--성과', 성과, '--원장').status, 2);
    assert.equal(run('--원장', '--적용', '--성과', 성과).status, 2);
    assert.equal(run('--적용', '--원장', 원장, '--원장', 원장).status, 2);
    assert.equal(run('--적용', '--원장', 원장, '--모름').status, 2);
    // 다시 검수 GA1 · GA4 — 빈 글 값도 값이 없는 것으로 본다(빈 --원장이 실제 원장으로, 빈 --되살리기가 --적용으로 새지 않는다)
    fs.writeFileSync(성과, '');
    for (const args of [['--적용', '--성과', 성과, '--원장', ''], ['--적용', '--성과', 성과, '--원장', '  '], ['--되살리기', '', '--적용', '--원장', 원장, '--성과', 성과], ['--원장', 원장, '--성과', 성과, '--되살리기', '']]) {
      const r = run(...args);
      assert.equal(r.status, 2, JSON.stringify(args));
      assert.match(r.stderr, /값이 없거나/);
    }
    assert.equal(fs.readFileSync(원장, 'utf8'), 처음);
    // 못 읽는 줄(300회 줄이 깨짐)이 있으면 판정하지 않는다
    fs.writeFileSync(성과, `${JSON.stringify(큰).slice(0, -1)}\n${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
    const 깨짐 = run('--적용', '--원장', 원장, '--성과', 성과, '--지금', new Date(NOW).toISOString());
    assert.equal(깨짐.status, 2);
    assert.match(깨짐.stderr, /못 읽는 줄 1개\(1번째 줄/);
    assert.equal(fs.readFileSync(원장, 'utf8'), 처음);
    // BOM으로 시작해도 첫 줄(300회)을 읽어 유지로 본다
    fs.writeFileSync(성과, `﻿${[큰, ...rows].map((r) => JSON.stringify(r)).join('\n')}\n`);
    const bom = run('--적용', '--원장', 원장, '--성과', 성과, '--지금', new Date(NOW).toISOString());
    assert.equal(bom.status, 0, bom.stderr);
    assert.match(bom.stdout, /\| lab-mx-youtube \| MX \| youtube \| 9 \| 1 \| 300 \| 유지 \|/);
    assert.equal(fs.readFileSync(원장, 'utf8'), 처음);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('명령 — 기본은 읽기만, --적용은 쉼 계정 칸만 바꾸고 CRLF를 지키며, --되살리기 뒤 파일이 바이트까지 처음과 같다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본쉬기-'));
  const 원장 = path.join(dir, 'sns-계정.json');
  const 성과 = path.join(dir, '성과.jsonl');
  const ledger = { version: 1, updatedAt: '2026-12-15', accounts: {
    'lab-mx-youtube': 나라계정(),
    'lab-tw-youtube': 나라계정({ countryCode: 'TW' }),
    'lab-br-youtube': 나라계정({ countryCode: 'BR' }),
    'lab-youtube': 나라계정({ countryCode: 'MN', dailyLine: 'LAB 몽골', rotationSeed: true }),
  } };
  const 처음 = `${JSON.stringify(ledger, null, 2)}\n`.replace(/\n/g, '\r\n');
  fs.writeFileSync(원장, 처음);
  const rows = [...게시물('lab-mx-youtube', [...같은값(11, 1), 19]), ...게시물('lab-tw-youtube', 같은값(16, 128)), ...게시물('lab-br-youtube', 같은값(15, 3)), ...게시물('lab-youtube', 같은값(40, 2))];
  fs.writeFileSync(성과, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const run = (...args) => spawnSync(process.execPath, [TOOL, '--원장', 원장, '--성과', 성과, '--지금', new Date(NOW).toISOString(), ...args], { encoding: 'utf8' });
  try {
    const 읽기 = run();
    assert.equal(읽기.status, 0, 읽기.stderr);
    assert.match(읽기.stdout, /\| lab-mx-youtube \| MX \| youtube \| 12 \| 1 \| 19 \| 쉼 \|/);
    assert.match(읽기.stdout, /\| lab-br-youtube \| BR \| youtube \| 15 \| 3 \| 3 \| 시험 중 \| 2026-12-29까지 시험\(기준대로면 쉼\) \|/);
    assert.match(읽기.stdout, /판정 밖\(몽골 본 계정 · 텔레그램\): lab-youtube/);
    assert.equal(fs.readFileSync(원장, 'utf8'), 처음, '기본은 읽기만 한다');

    const 적용 = run('--적용');
    assert.equal(적용.status, 0, 적용.stderr);
    assert.match(적용.stdout, /쉬게 함 1: lab-mx-youtube/);
    const 뒤 = fs.readFileSync(원장, 'utf8');
    assert.ok(뒤.includes('\r\n') && !/[^\r]\n/.test(뒤), 'CRLF 그대로');
    const 뒤값 = JSON.parse(뒤);
    for (const k of ['lab-tw-youtube', 'lab-br-youtube', 'lab-youtube']) assert.deepEqual(뒤값.accounts[k], ledger.accounts[k], `${k}는 그대로`);
    assert.equal(뒤값.updatedAt, '2026-12-15');
    assert.equal(뒤값.accounts['lab-mx-youtube'].previousDailyLine, 'LAB 나라별');

    const 다시 = run('--적용');
    assert.match(다시.stdout, /쉬게 할 계정 없음/);
    assert.match(다시.stdout, /쉬는 계정 1[^\n]*\n- lab-mx-youtube: 28일 12편 · 가운데값 1 · 최고 19 → node tools\/판본쉬기\.js --되살리기 lab-mx-youtube/);
    assert.equal(fs.readFileSync(원장, 'utf8'), 뒤, '두 번 돌려도 같다');

    const 살림 = run('--되살리기', 'lab-mx-youtube');
    assert.equal(살림.status, 0, 살림.stderr);
    assert.equal(fs.readFileSync(원장, 'utf8'), 처음, '되살린 뒤 파일이 바이트까지 처음과 같다');

    assert.equal(run('--되살리기', 'lab-tw-youtube').status, 2);
    assert.equal(run('--되살리기').status, 2);
    assert.equal(run('--적용', '--되살리기', 'lab-mx-youtube').status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
