'use strict';
// 판본 할 일(tools/판본할일.js) — 돌림표 미리 보기에서 「판본이 없어 비는 이야기 칸」을 채울 (원본, 키)를 줄 세우는 셈.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 할일, 갈래, 한국시각, 원본읽기 } = require('../tools/판본할일.js');

const TOOL = path.join(__dirname, '..', 'tools', '판본할일.js');
const 못듦 = (key, n) => `안 받은 이야기 원본 ${n}편이 아직 못 나간다 — ${key} 판본이 아직 못 듦 ${n}편(판본 없음 · 뜻 검수 전)`;
const 첫판 = '첫 판 확인 전 — 건 첫 판을 예약 목록에서 확인하고 postRouteVerified를 true로 바꾸면 다음 칸을 받는다';
const 다올림 = '이 계정이 이야기 원본을 다 올림';
const cell = (account, time, why, more = {}) => ({ account, day: time.slice(0, 10), slot: '13:00', format: '이야기', time, original: null, why, ...more });

const 원장 = {
  accounts: {
    'lab-br-youtube': { countryCode: 'BR', language: 'pt-BR' },
    'lab-my-youtube': { countryCode: 'MY', language: 'ms' },
    'lab-kg-youtube': { countryCode: 'KG', language: 'ky' },
    'lab-au-youtube': { countryCode: 'AU', language: 'en-AU' },
    'lab-youtube': { rotationVersion: 'EN', language: 'en' },
    'lab-br-tiktok': { countryCode: 'BR', language: 'pt-BR' },
    'lab-instagram': { countryCode: 'MN', language: 'mn', rotationSeed: true },
    'lab-xx-youtube': { language: 'xx' },
  },
};
const 원본들 = new Map([
  ['LAB_가_mn_20261031', { 형식: '이야기', 쓸날: '2026-11-11', 멈춤: false, 예비: false }],
  ['LAB_나_mn_20261101', { 형식: '이야기', 쓸날: '2026-11-12', 멈춤: false, 예비: false }],
  ['LAB_다_mn_20261102', { 형식: '이야기', 쓸날: '2026-11-14', 멈춤: false, 예비: false }],
  ['LAB_노래_라_20261111', { 형식: '노래', 쓸날: '2026-12-31', 멈춤: false, 예비: false }],
  ['LAB_멈춘_mn_20261103', { 형식: '이야기', 쓸날: '2026-11-12', 멈춤: true, 예비: false }],
  ['LAB_예비_mn_20261104', { 형식: '이야기', 쓸날: '2026-11-12', 멈춤: false, 예비: true }],
  ['LAB_미정_mn_20261105', { 형식: '이야기', 쓸날: '미정', 멈춤: false, 예비: false }],
]);
const versions = {
  'LAB_가_mn_20261031': { BR: { ready: true, why: null }, MY: { ready: true, why: null }, KG: { ready: true, why: null }, AU: { ready: true, why: null } },
  'LAB_나_mn_20261101': { BR: { ready: false, why: '뜻 검수 전' }, MY: { ready: false, why: '뜻 검수 전' }, KG: { ready: false, why: '뜻 검수 전' }, AU: { ready: true, why: null } },
  'LAB_다_mn_20261102': { AU: { ready: true, why: null } },
  'LAB_노래_라_20261111': { BR: { ready: false, why: '뜻 검수 전' } },
  'LAB_멈춘_mn_20261103': {},
  'LAB_예비_mn_20261104': {},
  'LAB_미정_mn_20261105': {},
};
const 표 = {
  from: '2026-11-14',
  days: 5,
  versions,
  cells: [
    cell('lab-my-youtube', '2026-11-14T13:00:00+08:00', 못듦('MY', 2)),
    cell('lab-br-youtube', '2026-11-14T13:00:00-03:00', 못듦('BR', 2)),
    cell('lab-br-youtube', '2026-11-15T13:00:00-03:00', 못듦('BR', 2)),
    cell('lab-kg-youtube', '2026-11-14T13:00:00+06:00', 첫판),
    cell('lab-au-youtube', '2026-11-14T13:00:00+11:00', '이미 찬 칸', { taken: true }),
    cell('lab-au-youtube', '2026-11-17T13:00:00+11:00', 다올림),
    cell('lab-instagram', '2026-11-16T12:00:00+08:00', 다올림),
    cell('lab-br-tiktok', '2026-11-16T13:00:00-03:00', 못듦('BR', 2)),
    cell('lab-xx-youtube', '2026-11-14T13:00:00+00:00', 못듦('XX', 2)),
    { account: 'lab-br-youtube', day: '2026-11-14', slot: '21:00', format: '노래', time: '2026-11-14T21:00:00-03:00', original: null, why: 'BR 판본이 검수를 넘긴 노래 원본 없음' },
    cell('lab-youtube', '2026-11-14T13:00:00+09:00', null, { original: 'LAB_가_mn_20261031', version: 'EN' }),
  ],
};

test('갈래 · 한국 시각', () => {
  assert.equal(갈래(못듦('BR', 4)), '판본');
  assert.equal(갈래(첫판), '첫판');
  assert.equal(갈래(다올림), '원본');
  assert.equal(갈래('이미 찬 칸'), '그밖');
  assert.equal(갈래(null), '그밖');
  assert.equal(한국시각('2026-11-14T13:00:00-03:00'), '11-15 01:00');
  assert.equal(한국시각('2026-11-14T13:00:00+08:00'), '11-14 14:00');
  assert.equal(한국시각('엉뚱한 값'), '?');
});

test('빈 칸이 이른 계정부터 · 계정 차례로 하나씩 · 검수만 남은 판본을 앞에', () => {
  const out = 할일({ 표, 원장, 원본들, 상한: 10 });
  const got = out.줄.map((r) => `${r.편.split('_')[1]}/${r.키}`);
  // 말레이시아 칸(한국 11-14 14:00)이 브라질 칸(한국 11-15 01:00)보다 이르다. 첫 판 확인 전인 키르기스는 판본 계정들 뒤.
  assert.deepEqual(got, ['나/MY', '나/BR', '나/KG', '다/MY', '다/BR', '다/KG']);
  assert.equal(out.줄[0].상태, '뜻 검수 전');
  assert.match(out.줄[0].다음, /^확인부터/);
  assert.equal(out.줄[3].상태, '판본 없음');
  assert.match(out.줄[3].다음, /^글부터/);
  assert.equal(out.줄[0].한국, '11-14 14:00');
  assert.equal(out.줄[0].언어, 'ms');
  assert.equal(out.줄[2].갈래, '첫판');
  assert.equal(out.남은, 0);
});

test('같은 (원본, 키)는 한 번만 — 그 판본을 기다리는 계정을 함께 적는다', () => {
  const out = 할일({ 표, 원장, 원본들, 상한: 10 });
  const br = out.줄.filter((r) => r.키 === 'BR');
  assert.equal(br.length, 2);
  for (const r of br) assert.deepEqual(r.계정들, ['lab-br-youtube', 'lab-br-tiktok']);
});

test('이야기 원본만 — 노래 · 멈춘 편 · 예비 · 쓸날이 날짜가 아닌 편은 후보가 아니다', () => {
  const out = 할일({ 표, 원장, 원본들, 상한: 50 });
  const pieces = new Set(out.줄.map((r) => r.편));
  assert.deepEqual([...pieces].sort(), ['LAB_나_mn_20261101', 'LAB_다_mn_20261102']);
});

test('돌 원본이 없는 계정은 따로 알리고, 씨앗 계정 · 찬 칸 · 판을 받는 칸은 세지 않는다', () => {
  const out = 할일({ 표, 원장, 원본들, 상한: 10 });
  assert.deepEqual(out.원본없음.map((r) => r.계정), ['lab-au-youtube']);
  assert.equal(out.원본없음[0].한국, '11-17 11:00');
  assert.deepEqual(out.첫판전, ['lab-kg-youtube']);
  assert.deepEqual(out.키없음, ['lab-xx-youtube']);
  assert.ok(!out.줄.some((r) => r.계정들.includes('lab-instagram') || r.계정들.includes('lab-youtube') || r.계정들.includes('lab-au-youtube')));
});

test('상한 — 앞에서부터 자르고 남은 줄 수를 알린다', () => {
  const out = 할일({ 표, 원장, 원본들, 상한: 4 });
  assert.equal(out.줄.length, 4);
  assert.equal(out.남은, 2);
  assert.deepEqual(out.줄.map((r) => r.키), ['MY', 'BR', 'KG', 'MY']);
  const none = 할일({ 표: { ...표, cells: [] }, 원장, 원본들, 상한: 4 });
  assert.deepEqual(none.줄, []);
  assert.equal(none.남은, 0);
});

test('명령줄 — --표 · --원장 · --폴더로 돌림표를 부르지 않고 셈한다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본할일-'));
  try {
    for (const [piece, r] of 원본들) {
      fs.mkdirSync(path.join(dir, piece, '게시'), { recursive: true });
      fs.writeFileSync(path.join(dir, piece, '게시', '준비.json'), JSON.stringify({ 돌림: { 형식: r.형식, 쓸날: r.쓸날, 멈춤: r.멈춤 ? { 날: '2026-11-12', 까닭: '시험' } : null, 예비: r.예비 } }));
    }
    fs.mkdirSync(path.join(dir, 'LAB_깨진_mn_20261106', '게시'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'LAB_깨진_mn_20261106', '게시', '준비.json'), '{ 깨진 JSON');
    const read = 원본읽기(dir, [...원본들.keys(), 'LAB_깨진_mn_20261106', 'LAB_없는_mn_20261107']);
    assert.equal(read.size, 원본들.size);
    assert.equal(read.get('LAB_멈춘_mn_20261103').멈춤, true);

    const 표파일 = path.join(dir, '표.json');
    const 원장파일 = path.join(dir, '원장.json');
    fs.writeFileSync(표파일, JSON.stringify(표));
    fs.writeFileSync(원장파일, JSON.stringify(원장));
    const run = (...more) => spawnSync(process.execPath, [TOOL, '--표', 표파일, '--원장', 원장파일, '--폴더', dir, ...more], { encoding: 'utf8' });

    const json = run('--상한', '3', '--json');
    assert.equal(json.status, 0, json.stderr);
    const parsed = JSON.parse(json.stdout);
    assert.equal(parsed.상한, 3);
    assert.deepEqual(parsed.줄.map((r) => `${r.편}|${r.키}`), ['LAB_나_mn_20261101|MY', 'LAB_나_mn_20261101|BR', 'LAB_나_mn_20261101|KG']);
    assert.equal(parsed.남은, 3);

    const text = run();
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /^LAB 판본 할 일 · 2026-11-14부터 5일 · 상한 6/);
    assert.match(text.stdout, /1\. LAB_나_mn_20261101 {2}MY\(ms\) {2}lab-my-youtube {2}빈 칸 11-14 14:00\(한국\) {2}뜻 검수 전/);
    assert.match(text.stdout, /돌 원본이 없는 계정 1.*lab-au-youtube 11-17 11:00/);
    assert.match(text.stdout, /첫 판 확인 전 계정 1.*lab-kg-youtube/);

    const bad = run('--상한', '0');
    assert.equal(bad.status, 2);
    const missing = spawnSync(process.execPath, [TOOL, '--표', path.join(dir, '없는표.json'), '--원장', 원장파일, '--폴더', dir], { encoding: 'utf8' });
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /판본 할 일을 셈하지 못했다/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 11-15 Fable 5.2 판본 회차 검수 지적 4 · 5 · 6 — 까닭 코드 · 뒤 칸 · 받은 원본
test('갈래 — 칸의 까닭 코드로 가르고, 코드가 없을 때만 까닭 글로 가른다', () => {
  assert.equal(갈래({ whyCode: 'version', why: '글이 바뀌어도' }), '판본');
  assert.equal(갈래({ whyCode: 'trial' }), '첫판');
  assert.equal(갈래({ whyCode: 'exhausted' }), '원본');
  assert.equal(갈래({ whyCode: 'overlap', why: 못듦('BR', 2) }), '그밖', '코드가 글보다 앞선다');
  assert.equal(갈래({ whyCode: 'seed' }), '그밖');
  assert.equal(갈래({ why: 첫판 }), '첫판');
  assert.equal(갈래({}), '그밖');
});

test('가장 이른 빈 칸이 겹침 · 씨앗 대기여도 뒤 칸의 판본 까닭을 본다 — 판본과 상관없는 계정은 기다림으로', () => {
  const 겹침 = '같은 플랫폼 20시간(같은 언어 묶음은 24시간) 겹침';
  const t = {
    ...표,
    cells: [
      cell('lab-my-youtube', '2026-11-14T13:00:00+08:00', 겹침, { whyCode: 'overlap' }),
      cell('lab-my-youtube', '2026-11-16T13:00:00+08:00', 못듦('MY', 2), { whyCode: 'version' }),
      cell('lab-br-youtube', '2026-11-14T13:00:00-03:00', '씨앗 계정이 아직 안 올렸거나 14시 점검 전', { whyCode: 'seed' }),
      cell('lab-br-youtube', '2026-11-15T13:00:00-03:00', 겹침, { whyCode: 'overlap' }),
    ],
  };
  const out = 할일({ 표: t, 원장, 원본들, 상한: 10 });
  assert.deepEqual([...new Set(out.줄.map((r) => r.키))], ['MY']);
  assert.equal(out.줄[0].한국, '11-16 14:00', '줄의 빈 칸은 판본 까닭이 있는 칸이다');
  assert.deepEqual(out.기다림.map((r) => `${r.계정} ${r.한국}`), ['lab-br-youtube 11-15 01:00']);
  assert.match(out.기다림[0].까닭, /씨앗/);
});

test('그 줄 계정이 모두 받은 원본은 후보에서 뺀다 — 한 계정이라도 안 받았으면 남긴다', () => {
  const t = { ...표, received: { 'lab-br-youtube': ['LAB_나_mn_20261101', 'LAB_다_mn_20261102'], 'lab-br-tiktok': ['LAB_다_mn_20261102'], 'lab-my-youtube': ['LAB_나_mn_20261101'] } };
  const out = 할일({ 표: t, 원장, 원본들, 상한: 50 });
  const of = (key) => out.줄.filter((r) => r.키 === key).map((r) => r.편.split('_')[1]);
  assert.deepEqual(of('BR'), ['나'], 'BR 줄: 나는 틱톡이 안 받았다, 다는 둘 다 받았다');
  assert.deepEqual(of('MY'), ['다'], 'MY 줄: 나는 이미 받았다');
  assert.deepEqual(of('KG'), ['나', '다'], 'received에 없는 계정은 아무것도 안 받은 것으로 본다');
});

test('실제 돌림.plan 출력 — whyCode · received를 그대로 읽어 받은 원본의 낡은 판본을 후보로 내지 않는다', () => {
  const 돌림 = require('../tools/lib/돌림.js');
  const accounts = {
    'seed-ig': { platform: 'instagram', language: 'mn', versionKey: 'MN', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['13:00'], dailyFormats: ['이야기'], seed: true, dailyFrom: '2099-01-01' },
    'yt-br': { platform: 'youtube', language: 'pt-BR', versionKey: 'BR', timeZone: 'America/Sao_Paulo', dailyTimes: ['13:00'], dailyFormats: ['이야기'] },
  };
  const originals = [
    { id: 'LAB_가_mn_20261031', format: '이야기', versions: { BR: { ready: true } } },
    { id: 'LAB_나_mn_20261101', format: '이야기', versions: { BR: { ready: false, why: '뜻 검수 전' } } },
    { id: 'LAB_다_mn_20261102', format: '이야기', versions: { BR: { ready: false, why: '뜻 검수 전' } } },
  ];
  const existing = [
    ...originals.map((o, i) => ({ original: o.id, account: 'seed-ig', time: `2026-10-1${i}T13:00:00+08:00` })),
    { original: 'LAB_가_mn_20261031', account: 'yt-br', time: '2026-11-01T13:00:00-03:00' },
    { original: 'LAB_다_mn_20261102', account: 'yt-br', time: '2026-11-02T13:00:00-03:00' }, // 받은 뒤 판본이 낡았다
  ];
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 2 });
  const empty = r.cells.filter((c) => c.account === 'yt-br' && !c.original);
  assert.equal(empty.length, 2);
  for (const c of empty) assert.equal(c.whyCode, 돌림.WHY_CODES.VERSION, c.why);
  assert.deepEqual(r.received['yt-br'], ['LAB_가_mn_20261031', 'LAB_다_mn_20261102']);

  const versions = Object.fromEntries(originals.map((o) => [o.id, o.versions]));
  const 원장2 = { accounts: { 'seed-ig': { countryCode: 'MN', rotationSeed: true }, 'yt-br': { countryCode: 'BR', language: 'pt-BR' } } };
  const out = 할일({ 표: { from: '2026-11-20', days: 2, versions, cells: r.cells, received: r.received }, 원장: 원장2, 원본들, 상한: 10 });
  assert.deepEqual(out.줄.map((x) => `${x.편}|${x.키}`), ['LAB_나_mn_20261101|BR']);
  assert.equal(out.줄[0].갈래, '판본');
});

test('판본 까닭이 없어도 — 판본이 못 든 안 받은 원본이 있으면 「판본」 줄로, 다 들었으면 기다림으로(11-15 Opus 5.5 대체 검수 P2-1)', () => {
  const 겹침 = '같은 플랫폼 20시간(같은 언어 묶음은 24시간) 겹침';
  const t = {
    ...표,
    received: { 'lab-my-youtube': ['LAB_가_mn_20261031'], 'lab-br-youtube': ['LAB_나_mn_20261101', 'LAB_다_mn_20261102'] },
    cells: [
      cell('lab-my-youtube', '2026-11-14T13:00:00+08:00', 겹침, { whyCode: 'overlap' }),
      cell('lab-br-youtube', '2026-11-14T13:00:00-03:00', '씨앗 계정이 아직 안 올렸거나 14시 점검 전', { whyCode: 'seed' }),
    ],
  };
  const out = 할일({ 표: t, 원장, 원본들, 상한: 10 });
  assert.deepEqual(out.줄.map((r) => `${r.편.split('_')[1]}/${r.키}`), ['나/MY', '다/MY'], '나 · 다의 MY 판본이 못 들었다 — 만들면 칸이 찰 수 있다');
  assert.equal(out.줄[0].갈래, '판본');
  assert.deepEqual(out.기다림.map((r) => r.계정), ['lab-br-youtube'], 'BR은 안 받은 가의 BR 판본이 들었다 — 판본으로 못 푼다');
  // 받은 원본을 모르는 옛 출력에서는 이 셈을 하지 않는다
  const 옛 = 할일({ 표: { ...t, received: undefined }, 원장, 원본들, 상한: 10 });
  assert.deepEqual(옛.줄, []);
  assert.equal(옛.기다림.length, 2);
});

test('돌림 received — 걸지 않은 돌림 판의 원본은 받은 원본에서 뺀다(--다시가 뺄 수 있다), 걸린 판 · 사람이 단 판은 넣는다(11-15 P3-4)', () => {
  const 돌림 = require('../tools/lib/돌림.js');
  const accounts = {
    'seed-ig': { platform: 'instagram', language: 'mn', versionKey: 'MN', timeZone: 'Asia/Ulaanbaatar', dailyTimes: ['13:00'], dailyFormats: ['이야기'], seed: true, dailyFrom: '2099-01-01' },
    'yt-br': { platform: 'youtube', language: 'pt-BR', versionKey: 'BR', timeZone: 'America/Sao_Paulo', dailyTimes: ['13:00'], dailyFormats: ['이야기'] },
  };
  const originals = ['LAB_가_mn_20261031', 'LAB_나_mn_20261101', 'LAB_다_mn_20261102'].map((id) => ({ id, format: '이야기', versions: { BR: { ready: true } } }));
  const existing = [
    ...originals.map((o, i) => ({ original: o.id, account: 'seed-ig', time: `2026-10-1${i}T13:00:00+08:00`, booked: true })),
    { original: 'LAB_가_mn_20261031', account: 'yt-br', time: '2026-11-21T13:00:00-03:00', generated: true, booked: true },
    { original: 'LAB_나_mn_20261101', account: 'yt-br', time: '2026-11-22T13:00:00-03:00', generated: true, booked: false },
    { original: 'LAB_다_mn_20261102', account: 'yt-br', time: '2026-11-01T13:00:00-03:00', generated: false, booked: false },
  ];
  const r = 돌림.plan({ accounts, originals, existing, from: '2026-11-20', days: 3 });
  assert.deepEqual(r.received['yt-br'], ['LAB_가_mn_20261031', 'LAB_다_mn_20261102']);
});

test('새 원본이 필요한 계정(11-23) — 「고칠 것」에서 멈춘 판본은 재고로 세지 않고, 재고가 세 편 아래인 나라 계정만 낸다', () => {
  const 표 = {
    cells: [],
    versions: {
      'LAB_가_mn_20261031': { BR: { ready: false, why: '뜻 검수 고칠 것' }, MY: { ready: true, why: null } },
      'LAB_나_mn_20261101': { BR: { ready: false, why: '뜻 검수 전' }, MY: { ready: false, why: '글자 검수 고칠 것' } },
      'LAB_다_mn_20261102': { MY: { ready: true, why: null } },
    },
    received: { 'lab-br-youtube': [], 'lab-my-youtube': [], 'lab-instagram': [] },
  };
  const out = 할일({ 표, 원장, 원본들 });
  // BR: 안 받은 셋 가운데 가(고칠 것)를 빼면 둘 — 모자람. MY: 나(글자 고칠 것)를 빼면 둘 — 모자람. 씨앗(lab-instagram)은 세지 않는다
  assert.deepEqual(out.재고모자람.map((r) => [r.계정, r.재고, r.멈춤]), [
    ['lab-br-youtube', 2, ['LAB_가_mn_20261031']],
    ['lab-my-youtube', 2, ['LAB_나_mn_20261101']],
  ]);
  // 멈춘 판본이 없고 셋이 남으면 낼 것이 없다
  const 넉넉 = 할일({ 표: { ...표, versions: { 'LAB_가_mn_20261031': {}, 'LAB_나_mn_20261101': {}, 'LAB_다_mn_20261102': {} } }, 원장, 원본들 });
  assert.deepEqual(넉넉.재고모자람.filter((r) => r.계정 === 'lab-br-youtube'), []);
  // received를 모르는 옛 출력에서는 세지 않는다
  assert.deepEqual(할일({ 표: { cells: [], versions: 표.versions }, 원장, 원본들 }).재고모자람, []);
});

// 12-03 인사 카드 — 인사 나라 키(MX …)인데 인사 기능이 있는 편에 public/greet/<키>.jpg · .wav가 없으면 표시하고 tools/인사카드자동.js 명령을 앞에 붙인다
test('인사 카드 — 그림 · 목소리가 없는 MX 판본은 「인사카드없음」과 인사카드자동.js 안내, 있는 판본 · 인사 없는 편 · 다른 키는 그대로', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본할일-인사-'));
  try {
    const 편 = (name, { greeting = true, greet = [] } = {}) => {
      if (greeting) { fs.mkdirSync(path.join(dir, name, 'remotion', 'src', 'film'), { recursive: true }); fs.writeFileSync(path.join(dir, name, 'remotion', 'src', 'film', 'Greeting.tsx'), '// 인사\n'); }
      fs.mkdirSync(path.join(dir, name, 'remotion', 'public', 'greet'), { recursive: true });
      for (const f of greet) fs.writeFileSync(path.join(dir, name, 'remotion', 'public', 'greet', f), f);
    };
    편('LAB_가_mn_20261031');
    편('LAB_나_mn_20261101', { greet: ['MX.jpg', 'MX.wav', 'pop.wav'] });
    편('LAB_다_mn_20261102', { greeting: false });
    const 원장3 = { accounts: { ...원장.accounts, 'lab-mx-youtube': { countryCode: 'MX', language: 'es-MX' }, 'lab-jp-youtube': { countryCode: 'JP', language: 'ja' } } };
    const v = (ready, why) => ({ ready, why });
    const t = {
      from: '2026-11-14', days: 5,
      versions: {
        'LAB_가_mn_20261031': { MX: v(false, '뜻 검수 전'), JP: v(false, '뜻 검수 전') },
        'LAB_나_mn_20261101': { JP: v(false, '뜻 검수 전') },
        'LAB_다_mn_20261102': {},
      },
      cells: [
        cell('lab-mx-youtube', '2026-11-14T13:00:00-06:00', 못듦('MX', 3)),
        cell('lab-jp-youtube', '2026-11-14T13:00:00+09:00', 못듦('JP', 3)),
      ],
    };
    const 원본3 = new Map([...원본들].filter(([p]) => ['LAB_가_mn_20261031', 'LAB_나_mn_20261101', 'LAB_다_mn_20261102'].includes(p)));
    const out = 할일({ 표: t, 원장: 원장3, 원본들: 원본3, 상한: 10, 폴더: dir });
    const of = (편이름, 키) => out.줄.find((r) => r.편 === 편이름 && r.키 === 키);

    const 없음 = of('LAB_가_mn_20261031', 'MX');
    assert.equal(없음.인사카드없음, true);
    assert.deepEqual(없음.빠진인사파일, ['MX.jpg', 'MX.wav', 'pop.wav']);
    assert.match(없음.다음, /^인사 카드 없음 → node tools\/인사카드자동\.js --편 \S*LAB_가_mn_20261031 --키 MX --말 "<낱말>" --로마자 "<로마자>" --실행 뒤 확인부터/);
    const 있음 = of('LAB_나_mn_20261101', 'MX');
    assert.equal(있음.인사카드없음, undefined, '그림 · 목소리가 있으면 붙이지 않는다');
    assert.match(있음.다음, /^글부터/);
    assert.equal(of('LAB_다_mn_20261102', 'MX').인사카드없음, undefined, '인사 기능이 없는 옛 편은 보지 않는다');
    assert.ok(out.줄.filter((r) => r.키 === 'JP').every((r) => r.인사카드없음 === undefined && !/인사 카드/.test(r.다음)), '인사 나라가 아닌 키는 그대로');
    // 줄 차례 · 상한 · 반환 키는 그대로(일본 칸 UTC 4시가 멕시코 칸 UTC 19시보다 이르다 — BR은 12-03부터 인사 나라라 인사 나라 아닌 키는 JP로 본다)
    assert.deepEqual(out.줄.map((r) => `${r.편.split('_')[1]}/${r.키}`), ['가/JP', '가/MX', '나/JP', '나/MX', '다/JP', '다/MX']);
    assert.deepEqual(Object.keys(out).sort(), ['기다림', '남은', '원본없음', '재고모자람', '줄', '첫판전', '키없음'].sort());
    // 시험용 점검기를 바꿔 끼울 수 있다 — 그림이 있다고 하면 붙이지 않는다
    const 다있음 = 할일({ 표: t, 원장: 원장3, 원본들: 원본3, 상한: 10, 폴더: dir, 인사점검: () => ({ runtimeReady: true, missingFiles: [] }) });
    assert.ok(다있음.줄.every((r) => !r.인사카드없음));

    // 명령줄 — 글 출력에 [인사카드없음]이 보인다
    for (const [piece, r] of 원본3) {
      fs.mkdirSync(path.join(dir, piece, '게시'), { recursive: true });
      fs.writeFileSync(path.join(dir, piece, '게시', '준비.json'), JSON.stringify({ 돌림: { 형식: r.형식, 쓸날: r.쓸날 } }));
    }
    const 표파일 = path.join(dir, '표.json');
    const 원장파일 = path.join(dir, '원장.json');
    fs.writeFileSync(표파일, JSON.stringify(t));
    fs.writeFileSync(원장파일, JSON.stringify(원장3));
    const text = spawnSync(process.execPath, [TOOL, '--표', 표파일, '--원장', 원장파일, '--폴더', dir], { encoding: 'utf8' });
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /\n2\. LAB_가_mn_20261031 {2}MX\(es-MX\) {2}lab-mx-youtube .*뜻 검수 전 {2}\[인사카드없음\] 빠진 MX\.jpg · MX\.wav · pop\.wav\n {3}→ 인사 카드 없음 → node tools\/인사카드자동\.js/);
    assert.match(text.stdout, /\[인사카드없음\] 1줄/);
    const json = spawnSync(process.execPath, [TOOL, '--표', 표파일, '--원장', 원장파일, '--폴더', dir, '--json'], { encoding: 'utf8' });
    assert.equal(json.status, 0, json.stderr);
    const parsed = JSON.parse(json.stdout);
    assert.equal(parsed.줄.filter((r) => r.인사카드없음).length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 12-05 — 12-03부터 LAB 편 폴더의 새 jpg · wav는 git 밖이라 회차 사본에는 없고 공용 작업본에만 있다. 사본에서 돈 판본할일이 이미 구운 카드를
// 「인사카드없음」으로 다시 굽게 했다. 공용 작업본(.git 폴더)과 회차 사본(.git 파일 → worktrees/<이름> → commondir) 모양만 만든다.
test('인사 카드 — 회차 사본에 없어도 공용 작업본 같은 자리에 그림 · 목소리 · pop.wav가 있으면 「인사카드없음」을 달지 않고, 공용에도 없는 파일만 짚는다(12-05)', () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '판본할일-사본-'));
  try {
    const 공용 = path.join(방, '공용');
    const 사본 = path.join(방, '사본');
    fs.mkdirSync(path.join(공용, '.git', 'worktrees', '회차'), { recursive: true });
    fs.writeFileSync(path.join(공용, '.git', 'worktrees', '회차', 'commondir'), '../..\n');
    fs.mkdirSync(사본, { recursive: true });
    fs.writeFileSync(path.join(사본, '.git'), `gitdir: ${path.join(공용, '.git', 'worktrees', '회차')}\n`);
    const piece = 'LAB_가_mn_20261031';
    const 편 = (뿌리) => path.join(뿌리, 'docs', '마케팅', piece);
    for (const 뿌리 of [공용, 사본]) {
      fs.mkdirSync(path.join(편(뿌리), 'remotion', 'src', 'film'), { recursive: true });
      fs.writeFileSync(path.join(편(뿌리), 'remotion', 'src', 'film', 'Greeting.tsx'), '// 인사\n');
    }
    const greet = path.join(편(공용), 'remotion', 'public', 'greet');
    fs.mkdirSync(greet, { recursive: true });
    for (const f of ['VN.jpg', 'VN.wav', 'pop.wav']) fs.writeFileSync(path.join(greet, f), f);
    const 원장6 = { accounts: { 'lab-vn-youtube': { countryCode: 'VN', language: 'vi' } } };
    const t = { from: '2026-12-05', days: 5, versions: { [piece]: { VN: { ready: false, why: '판본 없음' } } }, cells: [cell('lab-vn-youtube', '2026-12-05T13:00:00+07:00', 못듦('VN', 1))] };
    const 원본6 = new Map([[piece, 원본들.get(piece)]]);
    const 폴더 = path.join(사본, 'docs', '마케팅');
    const out = 할일({ 표: t, 원장: 원장6, 원본들: 원본6, 폴더 });
    assert.equal(out.줄.length, 1);
    assert.equal(out.줄[0].인사카드없음, undefined, '공용 작업본에 구운 카드를 다시 굽게 하지 않는다');
    assert.doesNotMatch(out.줄[0].다음, /인사 카드 없음/);
    // 공용 작업본에도 pop.wav가 없으면 그것만 짚는다(정본 복사 안내)
    fs.rmSync(path.join(greet, 'pop.wav'));
    const 팝 = 할일({ 표: t, 원장: 원장6, 원본들: 원본6, 폴더 }).줄[0];
    assert.equal(팝.인사카드없음, true);
    assert.deepEqual(팝.빠진인사파일, ['pop.wav']);
    assert.doesNotMatch(팝.다음, /인사카드자동\.js --편/);
    // 그림까지 없으면 굽는 명령
    fs.rmSync(path.join(greet, 'VN.jpg'));
    const 그림 = 할일({ 표: t, 원장: 원장6, 원본들: 원본6, 폴더 }).줄[0];
    assert.deepEqual(그림.빠진인사파일, ['VN.jpg', 'pop.wav']);
    assert.match(그림.다음, /^인사 카드 없음 → node tools\/인사카드자동\.js --편 \S*LAB_가_mn_20261031 --키 VN /);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

// 12-03 교차 검수 GB9 — MX.jpg · MX.wav는 있는데 pop.wav만 빠진 편도 렌더에서 효과음이 빈다. 「인사카드없음」으로 알리되 다시 굽지 않고 정본 복사를 안내한다
test('인사 카드 pop.wav만 빠짐(GB9) — 「인사카드없음: true」 · 빠진인사파일 [pop.wav] · 정본 복사 안내(제작 명령 아님)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본할일-팝-'));
  try {
    const piece = 'LAB_가_mn_20261031';
    fs.mkdirSync(path.join(dir, piece, 'remotion', 'src', 'film'), { recursive: true });
    fs.writeFileSync(path.join(dir, piece, 'remotion', 'src', 'film', 'Greeting.tsx'), '// 인사\n');
    fs.mkdirSync(path.join(dir, piece, 'remotion', 'public', 'greet'), { recursive: true });
    for (const f of ['MX.jpg', 'MX.wav']) fs.writeFileSync(path.join(dir, piece, 'remotion', 'public', 'greet', f), f);
    const 원장5 = { accounts: { 'lab-mx-youtube': { countryCode: 'MX', language: 'es-MX' } } };
    const t = { from: '2026-11-14', days: 5, versions: { [piece]: { MX: { ready: false, why: '뜻 검수 전' } } }, cells: [cell('lab-mx-youtube', '2026-11-14T13:00:00-06:00', 못듦('MX', 1))] };
    const 원본5 = new Map([[piece, 원본들.get(piece)]]);
    const out = 할일({ 표: t, 원장: 원장5, 원본들: 원본5, 폴더: dir });
    assert.equal(out.줄.length, 1);
    const 줄 = out.줄[0];
    assert.equal(줄.인사카드없음, true, 'pop.wav만 빠져도 알린다');
    assert.deepEqual(줄.빠진인사파일, ['pop.wav']);
    assert.match(줄.다음, /^인사 카드 없음 → pop\.wav를 \S*인사카드\/정본\/pop\.wav에서 \S*LAB_가_mn_20261031\/remotion\/public\/greet\/로 복사\(그림 · 목소리는 있다 — 다시 굽지 않는다\) 뒤 확인부터/);
    assert.doesNotMatch(줄.다음, /인사카드자동\.js --편/, '그림 · 목소리가 있으면 다시 굽는 명령을 내지 않는다');

    // pop.wav까지 있으면 붙이지 않는다
    fs.writeFileSync(path.join(dir, piece, 'remotion', 'public', 'greet', 'pop.wav'), 'pop');
    assert.equal(할일({ 표: t, 원장: 원장5, 원본들: 원본5, 폴더: dir }).줄[0].인사카드없음, undefined);
    fs.rmSync(path.join(dir, piece, 'remotion', 'public', 'greet', 'pop.wav'));

    // 명령줄 글 — [인사카드없음] 빠진 pop.wav
    fs.mkdirSync(path.join(dir, piece, '게시'), { recursive: true });
    fs.writeFileSync(path.join(dir, piece, '게시', '준비.json'), JSON.stringify({ 돌림: { 형식: '이야기', 쓸날: '2026-11-11' } }));
    const 표파일 = path.join(dir, '표.json');
    const 원장파일 = path.join(dir, '원장.json');
    fs.writeFileSync(표파일, JSON.stringify(t));
    fs.writeFileSync(원장파일, JSON.stringify(원장5));
    const text = spawnSync(process.execPath, [TOOL, '--표', 표파일, '--원장', 원장파일, '--폴더', dir], { encoding: 'utf8' });
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /\[인사카드없음\] 빠진 pop\.wav\n {3}→ 인사 카드 없음 → pop\.wav를 /);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 12-03 — 페이스북 · 인스타 원고만 있는 NP · UZ 판본이 「든다」(ready)로만 보여, 새로 연 lab-np-youtube · lab-uz-youtube가 못 받는 편을 할 일에서 놓쳤다.
// 돌림표 --json versions의 platforms(원고 파일이 있는 플랫폼)로 계정마다 「든다」를 본다.
test('원고가 없는 플랫폼(12-03) — NP 판본에 페이스북 원고만 있으면 lab-np-youtube 줄에 그 편이 들고 「원고가 없는 플랫폼: youtube」 · 확인부터로 선다', () => {
  const 와요 = 'LAB_와요한낱말_mn_20261030';
  const 가 = 'LAB_가_mn_20261031';
  const 나 = 'LAB_나_mn_20261101';
  const 원장4 = { accounts: {
    'lab-np-facebook': { countryCode: 'NP', language: 'ne', platform: 'facebook' },
    'lab-np-youtube': { countryCode: 'NP', language: 'ne', platform: 'youtube' },
    'lab-uz-youtube': { countryCode: 'UZ', language: 'uz', platform: 'youtube' },
    'lab-youtube': { countryCode: 'MN', language: 'mn', platform: 'youtube', rotationSeed: true },
  } };
  const 원본4 = new Map([
    [와요, { 형식: '이야기', 쓸날: '2026-10-30', 멈춤: false, 예비: false }],
    [가, { 형식: '이야기', 쓸날: '2026-11-11', 멈춤: false, 예비: false }],
    [나, { 형식: '이야기', 쓸날: '2026-11-12', 멈춤: false, 예비: false }],
  ]);
  const t = {
    from: '2026-12-04', days: 5,
    versions: {
      [와요]: { NP: { ready: true, why: null, platforms: ['facebook'] }, UZ: { ready: true, why: null, platforms: ['instagram'] }, MN: { ready: true, why: null, platforms: ['instagram'] } },
      [가]: { NP: { ready: true, why: null, platforms: ['facebook', 'youtube'] }, UZ: { ready: true, why: null, platforms: ['instagram', 'youtube'] } },
      [나]: { NP: { ready: false, why: '뜻 검수 전', platforms: ['facebook', 'youtube'] } },
    },
    received: { 'lab-np-facebook': [가], 'lab-np-youtube': [가], 'lab-uz-youtube': [가], 'lab-youtube': [] },
    cells: [
      // 돌림이 「판본」 까닭을 낸 칸(versionReadyFor — youtube 원고 없음 · 뜻 검수 전)
      cell('lab-np-youtube', '2026-12-04T13:00:00+05:45', 'NP 판본이 검수를 넘긴 이야기 원본 없음 — NP 판본이 아직 못 듦 2편(youtube 원고 없음 · 뜻 검수 전)', { whyCode: 'version' }),
      cell('lab-np-facebook', '2026-12-05T13:00:00+05:45', '안 받은 이야기 원본 1편이 아직 못 나간다 — NP 판본이 아직 못 듦 1편(뜻 검수 전)', { whyCode: 'version' }),
      // 판본과 상관없어 보이는 까닭(겹침)이어도 안 받은 원본의 그 플랫폼 원고가 없으면 「판본」 줄로 넣는다(① 못든)
      cell('lab-uz-youtube', '2026-12-04T13:00:00+05:00', '같은 플랫폼 20시간(같은 언어 묶음은 24시간) 겹침', { whyCode: 'overlap' }),
      // 씨앗(MN lab-youtube)은 줄 편이 채운다 — 세지 않는다
      cell('lab-youtube', '2026-12-04T13:00:00+09:00', 'MN 판본이 검수를 넘긴 이야기 원본 없음 — MN 판본이 아직 못 듦 1편(youtube 원고 없음)', { whyCode: 'version' }),
    ],
  };
  // 이 시험은 플랫폼 원고만 본다 — NP · UZ가 12-03부터 인사 나라라, 실제 저장소 와요 편의 인사 그림 유무와 떼어 놓는다(인사 카드는 「인사 카드」 시험들이 본다)
  const 인사다있음 = () => ({ runtimeReady: true, missingFiles: [] });
  const out = 할일({ 표: t, 원장: 원장4, 원본들: 원본4, 상한: 10, 인사점검: 인사다있음 });
  const of = (편, 키) => out.줄.find((r) => r.편 === 편 && r.키 === 키);

  const np = of(와요, 'NP');
  assert.ok(np, JSON.stringify(out.줄));
  assert.deepEqual(np.계정들, ['lab-np-youtube', 'lab-np-facebook']);
  assert.equal(np.갈래, '판본');
  assert.equal(np.상태, '원고가 없는 플랫폼: youtube', '페이스북은 원고가 있어 빠진 플랫폼에 안 든다');
  assert.match(np.다음, /^확인부터 — node tools\/판본글잇기\.js 확인/);
  // 원고는 다 있는데 검수 전인 판본도 그대로 후보다
  assert.equal(of(나, 'NP').상태, '뜻 검수 전');
  // 받은 편(가)은 후보가 아니다
  assert.equal(of(가, 'NP'), undefined);

  const uz = of(와요, 'UZ');
  assert.ok(uz, '겹침 칸이어도 안 받은 편의 유튜브 원고가 없으면 「판본」 줄');
  assert.equal(uz.갈래, '판본');
  assert.equal(uz.상태, '원고가 없는 플랫폼: youtube');
  assert.match(uz.다음, /^확인부터/);
  assert.equal(out.기다림.length, 0);

  // 씨앗 계정(MN lab-youtube)은 그대로 빠진다
  assert.ok(!out.줄.some((r) => r.키 === 'MN' || r.계정들.includes('lab-youtube')));
  // 같은 키 안에서는 원고만 빠진 판본(확인부터)이 판본 없는 편(글부터)보다 앞
  const uzLane = out.줄.filter((r) => r.키 === 'UZ').map((r) => `${r.편.split('_')[1]} ${r.다음.split(' ')[0]}`);
  assert.deepEqual(uzLane, ['와요한낱말 확인부터', '나 글부터']);

  // platforms를 모르는 옛 출력 — 든 판본은 후보가 아니다(옛 셈 그대로)
  const 옛 = JSON.parse(JSON.stringify(t));
  for (const vs of Object.values(옛.versions)) for (const v of Object.values(vs)) delete v.platforms;
  const old = 할일({ 표: 옛, 원장: 원장4, 원본들: 원본4, 상한: 10, 인사점검: 인사다있음 });
  assert.equal(old.줄.some((r) => r.편 === 와요), false);
  assert.deepEqual(old.줄.filter((r) => r.키 === 'UZ').map((r) => r.편), [나], 'UZ는 판본이 아예 없는 편(나)만 남는다');
});
// 12-03 인사 나라 확장 — VN · NP · UZ · BR 판본도 인사 기능이 있는 편에 그 키 그림 · 목소리가 없으면 그 키 제작 명령을 앞에 붙인다(인사 나라가 아닌 JP는 그대로)
test('인사 카드 5개국 확장(12-03) — VN · NP · UZ · BR 판본에 그 키 그림 · 목소리가 없으면 「인사카드없음」과 --키 <KEY> 제작 명령, 다 있는 키 · JP는 그대로', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '판본할일-다섯-'));
  try {
    const piece = 'LAB_가_mn_20261031';
    const film = path.join(dir, piece, 'remotion', 'src', 'film');
    fs.mkdirSync(film, { recursive: true });
    fs.writeFileSync(path.join(film, 'Greeting.tsx'), '// 인사\n');
    const greet = path.join(dir, piece, 'remotion', 'public', 'greet');
    fs.mkdirSync(greet, { recursive: true });
    for (const f of ['MX.jpg', 'MX.wav', 'BR.jpg', 'BR.wav', 'pop.wav']) fs.writeFileSync(path.join(greet, f), f);
    const 키들 = ['VN', 'NP', 'UZ', 'BR', 'MX', 'JP'];
    const 말 = { VN: 'vi', NP: 'ne', UZ: 'uz', BR: 'pt-BR', MX: 'es-MX', JP: 'ja' };
    const 시간대 = { VN: '+07:00', NP: '+05:45', UZ: '+05:00', BR: '-03:00', MX: '-06:00', JP: '+09:00' };
    const 원장6 = { accounts: Object.fromEntries(키들.map((k) => [`lab-${k.toLowerCase()}-youtube`, { countryCode: k, language: 말[k] }])) };
    const t = {
      from: '2026-12-04', days: 5,
      versions: { [piece]: Object.fromEntries(키들.map((k) => [k, { ready: false, why: '뜻 검수 전' }])) },
      cells: 키들.map((k) => cell(`lab-${k.toLowerCase()}-youtube`, `2026-12-04T13:00:00${시간대[k]}`, 못듦(k, 1))),
    };
    const 원본6 = new Map([[piece, 원본들.get(piece)]]);
    const out = 할일({ 표: t, 원장: 원장6, 원본들: 원본6, 상한: 10, 폴더: dir });
    const of = (k) => out.줄.find((r) => r.키 === k);
    assert.deepEqual(out.줄.map((r) => r.키).sort(), [...키들].sort(), '여섯 키 모두 줄에 선다');
    for (const k of ['VN', 'NP', 'UZ']) {
      assert.equal(of(k).인사카드없음, true, k);
      assert.deepEqual(of(k).빠진인사파일, [`${k}.jpg`, `${k}.wav`], `${k} — pop.wav는 있다`);
      assert.match(of(k).다음, new RegExp(`^인사 카드 없음 → node tools/인사카드자동\\.js --편 \\S*${piece} --키 ${k} --말 "<낱말>" --로마자 "<로마자>" --실행 뒤 `));
    }
    for (const k of ['BR', 'MX', 'JP']) assert.equal(of(k).인사카드없음, undefined, `${k}는 그대로(BR · MX는 그림 · 목소리가 있고 JP는 인사 나라가 아니다)`);
    // BR 그림이 빠지면 BR도 붙는다
    fs.rmSync(path.join(greet, 'BR.jpg'));
    const br = 할일({ 표: t, 원장: 원장6, 원본들: 원본6, 상한: 10, 폴더: dir }).줄.find((r) => r.키 === 'BR');
    assert.equal(br.인사카드없음, true);
    assert.deepEqual(br.빠진인사파일, ['BR.jpg']);
    assert.match(br.다음, /--키 BR /);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
