'use strict';
// 인사 카드 자동(tools/인사카드자동.js) · 인사 카드 맞춤(tools/lib/인사카드맞춤.py) — 활성 인사 키 · 점검 · 안전선 맞춤(가장자리 띠 채움) · 만들기(미리보기 · 실행).
// 유료 호출(Typecast · GPT 이미지)은 하지 않는다 — 목소리 · 조판 · 그림 실행기는 바꿔 끼우고, 맞춤만 진짜 Python으로 돈다(Pillow · NumPy — CI도 깐다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 인사 = require('../tools/인사카드자동.js');

const REPO = path.join(__dirname, '..');
const TOOL = path.join(REPO, 'tools', '인사카드자동.js');
const FIT = path.join(REPO, 'tools', 'lib', '인사카드맞춤.py');
const PY = process.env.SYNK_PYTHON || 'python';
const 진짜지시문 = path.join(REPO, 'docs', '마케팅', 'LAB_하루두편_설계_20261110', '인사카드', '지시문', '인사_MX.txt');

const 임시 = (머리) => fs.mkdtempSync(path.join(os.tmpdir(), 머리));
const 쓰기 = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data, null, 2) + '\n'); };
const 읽기 = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
function 파이썬(code, args = []) {
  const dir = 임시('인사py-');
  try {
    const f = path.join(dir, 'run.py');
    fs.writeFileSync(f, code);
    const r = spawnSync(PY, ['-X', 'utf8', f, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// 합성 인사 그림 — 하늘색 펠트 · 아래 28% 나무 탁자 · 위 글자 세 줄(윗변 150 · 오른쪽 끝 960) · 몽글 · 오른쪽 가장자리 근처의 새빨간 소품(x 990~1050)
const 합성그림 = `import sys
from PIL import Image, ImageDraw
W, H = 1080, 1920
im = Image.new('RGB', (W, H), (110, 170, 225))
d = ImageDraw.Draw(im)
d.rectangle([0, 1382, W - 1, H - 1], fill=(160, 110, 70))
d.rectangle([300, 150, 780, 230], fill=(245, 235, 215))
d.rectangle([150, 262, 960, 390], fill=(240, 120, 100))
d.rectangle([380, 420, 700, 455], fill=(245, 235, 215))
d.ellipse([380, 1000, 640, 1380], fill=(235, 125, 105))
d.rectangle([990, 1150, 1050, 1300], fill=(255, 0, 0))
im.save(sys.argv[1])
`;
// 낸 그림 보기 — 꼴 · 크기 · 오른쪽 여백(x 1050~1079)의 새빨간 화소 수 · 그림 안 새빨간 화소 수 · 여백의 하늘 · 탁자 색
const 그림보기 = `import sys, json
import numpy as np
from PIL import Image
im = Image.open(sys.argv[1])
a = np.asarray(im.convert('RGB')).astype(int)
red = (a[:, :, 0] > 180) & (a[:, :, 1] < 90) & (a[:, :, 2] < 90)
print(json.dumps({'format': im.format, 'size': list(im.size), 'redMargin': int(red[:, 1050:].sum()), 'redInside': int(red[:, 850:1050].sum()),
  'marginSky': a[600, 1070].tolist(), 'marginWood': a[1800, 1070].tolist()}))
`;
const 합성만들기 = (file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); 파이썬(합성그림, [file]); return file; };
const 그림재기 = (file) => JSON.parse(파이썬(그림보기, [file]));
// 도형 그림 — { size, bg, rects: [[x0, y0, x1, y1, [r, g, b]]], ellipses: […] }를 그려 저장(확장자로 꼴)
const 도형그림 = `import sys, json
from PIL import Image, ImageDraw
spec = json.loads(open(sys.argv[2], encoding='utf-8').read())
im = Image.new('RGB', tuple(spec['size']), tuple(spec.get('bg', [110, 170, 225])))
d = ImageDraw.Draw(im)
for x0, y0, x1, y1, c in spec.get('rects', []):
    d.rectangle([x0, y0, x1, y1], fill=tuple(c))
for x0, y0, x1, y1, c in spec.get('ellipses', []):
    d.ellipse([x0, y0, x1, y1], fill=tuple(c))
im.save(sys.argv[1])
`;
function 도형만들기(file, spec) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const specFile = `${file}.spec.json`;
  fs.writeFileSync(specFile, JSON.stringify(spec));
  try { 파이썬(도형그림, [file, specFile]); } finally { fs.rmSync(specFile, { force: true }); }
  return file;
}
// 초록 원 재기 — 낸 그림의 크기 · 초록 화소 상자 · 위 · 아래 · 왼쪽 · 오른쪽 가장자리 색
const 원보기 = `import sys, json
import numpy as np
from PIL import Image
im = Image.open(sys.argv[1])
a = np.asarray(im.convert('RGB')).astype(int)
g = (a[:, :, 1] > 150) & (a[:, :, 0] < 100) & (a[:, :, 2] < 100)
ys, xs = np.where(g)
print(json.dumps({'size': list(im.size), 'box': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
  'top': a[3, 540].tolist(), 'bottom': a[1916, 540].tolist(), 'left': a[960, 3].tolist(), 'right': a[960, 1076].tolist()}))
`;
const 원재기 = (file) => JSON.parse(파이썬(원보기, [file]));
const 하늘 = [110, 170, 225];
const 나무 = [160, 110, 70];
const 크림 = [245, 235, 215];
const 빨강 = [240, 120, 100];
const 인형색 = [235, 125, 105];
const 초록 = [40, 200, 60];
const 맞춤 = (...args) => spawnSync(PY, ['-X', 'utf8', FIT, ...args], { encoding: 'utf8' });
const 끝줄 = (r) => JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop());
const 가깝다 = (a, b, d = 20) => a.every((v, i) => Math.abs(v - b[i]) < d);

/** 시험 편 하나 — Greeting.tsx · 판본 글(MN · MX) · public/greet · 게시/준비.json */
function 편만들기(root, name, { greeting = true, files = [], mx = {}, mn = { coverAt: 4.4 }, 돌림 = { 형식: '이야기' }, mxJson = true, 지도 = null } = {}) {
  const dir = path.join(root, name);
  if (greeting) 쓰기(path.join(dir, 'remotion', 'src', 'film', 'Greeting.tsx'), '// 인사\n');
  쓰기(path.join(dir, 'remotion', 'src', 'film', '판본', 'MN.json'), { lang: 'mn', hook: '몽골 물음', hello: '', helloSec: 1, ...mn });
  if (mxJson) {
    쓰기(path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json'), {
      _설명: { hello: '(선택) 인사말' }, lang: 'es-MX', hook: '¿Qué pasa?', coverAt: 4.4,
      hello: '', helloName: '', helloRead: '', helloVo: '', helloSec: 1, _원문: { hook: '무슨 일?' }, ...mx,
    });
  }
  for (const f of files) 쓰기(path.join(dir, 'remotion', 'public', 'greet', f), `파일 ${f}`);
  if (돌림) 쓰기(path.join(dir, '게시', '준비.json'), { 돌림 });
  if (지도) 쓰기(path.join(dir, '판본지도.json'), 지도);
  return dir;
}
const 다찬MX = { hello: '¡Jan,', helloName: '멕시코!', helloRead: 'mek-si-ko', helloVo: '잔, 멕시코!', helloSec: 1.1, coverAt: 5.85, _원문: { hello: '잔(컵) — 이 편의 낱말' } };

/** 인사카드 자산 뿌리 흉내 — 지시문 틀(진짜 MX 틀) · 몽글 정본 · 조판.py · pop.wav 정본 */
function 자산만들기(root) {
  const a = path.join(root, '인사카드');
  쓰기(path.join(a, '지시문', '인사_MX.txt'), fs.readFileSync(진짜지시문, 'utf8'));
  쓰기(path.join(a, '조판', '몽글_정본.jpg'), '몽글');
  쓰기(path.join(a, '조판.py'), '# 시험에서는 부르지 않는다\n');
  쓰기(path.join(a, '정본', 'pop.wav'), 'pop 정본');
  return a;
}

const 활성계정 = (key, more = {}) => ({ brand: 'LAB', platform: 'youtube', status: 'active', countryCode: key, ...more });

test('activeGreetingKeys — AU · CA · NZ · US · PY가 막혔고 MX만 활성이면 [MX]', () => {
  const 원장 = {
    accounts: {
      'lab-au-youtube': 활성계정('AU', { dailyBlocked: '2026-12-03 발행 중단' }),
      'lab-ca-youtube': 활성계정('CA', { dailyBlocked: '2026-12-03 발행 중단' }),
      'lab-nz-youtube': 활성계정('NZ', { dailyBlocked: '2026-12-03 발행 중단' }),
      'lab-us-youtube': 활성계정('US', { dailyBlocked: '2026-12-03 발행 중단' }),
      'lab-py-youtube': 활성계정('PY', { dailyBlocked: '2026-12-03 발행 중단' }),
      'lab-mx-youtube': 활성계정('MX'),
      'lab-mx-tiktok': 활성계정('MX', { platform: 'tiktok' }),
      'lab-jp-youtube': 활성계정('JP'), // 인사 나라가 아닌 활성 계정
      'lab-instagram': 활성계정('MN', { rotationSeed: true }),
      'synk-mx': { brand: 'SYNK', status: 'active', countryCode: 'AU' },
    },
  };
  assert.deepEqual(인사.activeGreetingKeys(원장), ['MX']);
  assert.deepEqual(인사.activeGreetingKeys(원장.accounts), ['MX'], 'accounts 묶음만 줘도 된다');
  assert.deepEqual(인사.GREETING_KEYS, ['AU', 'CA', 'NZ', 'US', 'MX', 'PY', 'VN', 'NP', 'UZ', 'BR']);
});

test('activeGreetingKeys — 12-03 원장 꼴: 인사 나라 열 곳 가운데 열린 다섯(BR · MX · NP · UZ · VN)만', () => {
  const 칸 = { dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-12' };
  const 막힘 = { dailyBlocked: '2026-12-03 발행 중단' };
  const accounts = {
    'lab-au-youtube': 활성계정('AU', 막힘),
    'lab-ca-youtube': 활성계정('CA', 막힘),
    'lab-nz-youtube': 활성계정('NZ', 막힘),
    'lab-py-youtube': 활성계정('PY', 막힘),
    'lab-us-youtube': { brand: 'LAB', countryCode: 'US', ...칸, dailyTimesFrom: '미정', dailyFormatsFrom: { 노래: '2026-11-22' } }, // 13시 이야기 칸이 닫혔다
    'lab-mx-youtube': 활성계정('MX'),
    'lab-mx-tiktok': 활성계정('MX', { platform: 'tiktok', ...막힘 }),
    'lab-br-youtube': 활성계정('BR'),
    'lab-vn-tiktok': 활성계정('VN', { platform: 'tiktok', ...막힘 }),
    'lab-vn-youtube': 활성계정('VN'),
    'lab-vn-instagram': 활성계정('VN', { platform: 'instagram' }),
    'lab-np-facebook': 활성계정('NP', { platform: 'facebook' }),
    'lab-np-youtube': 활성계정('NP'),
    'lab-uz-telegram': 활성계정('UZ', { platform: 'telegram', ...막힘 }),
    'lab-uz-youtube': 활성계정('UZ'),
    'lab-uz-instagram': 활성계정('UZ', { platform: 'instagram' }),
    'lab-jp-youtube': 활성계정('JP'),
    'lab-tw-youtube': 활성계정('TW'),
    'lab-youtube': 활성계정('MN', { rotationSeed: true }),
  };
  assert.deepEqual(인사.activeGreetingKeys({ accounts }), ['BR', 'MX', 'NP', 'UZ', 'VN']);
  // 한 나라라도 다 막히면 빠진다
  const 우즈벡막힘 = Object.fromEntries(Object.entries(accounts).map(([k, a]) => [k, a.countryCode === 'UZ' ? { ...a, ...막힘 } : a]));
  assert.deepEqual(인사.activeGreetingKeys({ accounts: 우즈벡막힘 }), ['BR', 'MX', 'NP', 'VN']);
});

test('activeGreetingKeys — 지금 원장 꼴: status가 없으면 활성, 이야기 칸이 닫힌 계정(영어 줄 · 형식 「미정」)은 뺀다', () => {
  const 칸 = { dailyTimes: ['13:00', '21:00'], dailyFormats: ['이야기', '노래'], dailyFrom: '2026-11-12' };
  const accounts = {
    'lab-mx-youtube': { brand: 'LAB', countryCode: 'MX', ...칸, dailyFormatsFrom: { 노래: '미정' } },
    'lab-us-youtube': { brand: 'LAB', countryCode: 'US', ...칸, dailyTimesFrom: '미정', dailyFormatsFrom: { 노래: '2026-11-22' } },
    'lab-nz-youtube': { brand: 'LAB', countryCode: 'NZ', ...칸, dailyFormatsFrom: { 이야기: '미정' } },
    'lab-ca-youtube': { brand: 'LAB', countryCode: 'CA', ...칸, dailyFrom: '미정' },
    'lab-py-youtube': { brand: 'LAB', countryCode: 'PY', ...칸, status: 'paused' },
    'lab-au-youtube': { brand: 'LAB', rotationVersion: 'au', ...칸 },
  };
  assert.deepEqual(인사.activeGreetingKeys({ accounts }), ['AU', 'MX'], 'rotationVersion은 대문자로 본다 · US는 13시 이야기 칸이 닫혔다');
});

test('--점검 — 완비 편은 빠짐 0, 그림 · 목소리 · 판본 글 칸이 빠진 편은 정확히 짚고, Greeting.tsx 없는 옛 편은 건너뛴다', () => {
  const root = 임시('인사점검-');
  try {
    편만들기(root, 'LAB_완비_mn_20261201', { files: ['MX.jpg', 'MX.wav', 'pop.wav'], mx: 다찬MX });
    편만들기(root, 'LAB_빠짐_mn_20261202', { files: ['MX.jpg'], mx: { ...다찬MX, _원문: {} } });
    편만들기(root, 'LAB_칸만_mn_20261203', { files: ['MX.jpg', 'MX.wav', 'pop.wav'], mx: { ...다찬MX, helloRead: '', helloSec: 0 } });
    편만들기(root, 'LAB_틀없음_mn_20261204', { mxJson: false });
    편만들기(root, 'LAB_옛편_mn_20261031', { greeting: false });
    편만들기(root, 'LAB_멈춘_mn_20261105', { 돌림: { 형식: '이야기', 멈춤: { 날: '2026-12-01' } } });
    편만들기(root, 'LAB_노래_20261111', { 돌림: { 형식: '노래' } });
    // 지도의 인사 원문이 있으면 _원문.hello가 비어도 된다(판본잇기.js가 지도 원문으로 대신한다 — 기본 장 ¡Hola = 안녕)
    편만들기(root, 'LAB_기본장_mn_20261206', { files: ['MX.jpg', 'MX.wav', 'pop.wav'], mx: { ...다찬MX, hello: '¡Hola', helloVo: '올라, 멕시코!', _원문: {} }, 지도: { 판본폴더: 'remotion/src/film/판본', 인사: { 켬: 'hello', 줄: [{ id: 'hello', 값: 'hello', 원문: '안녕' }] } } });
    const 원장 = path.join(root, 'sns-계정.json');
    쓰기(원장, { accounts: { 'lab-mx-youtube': 활성계정('MX'), 'lab-us-youtube': 활성계정('US', { dailyBlocked: '중단' }) } });
    const greetRoot = path.join(root, '인사카드');
    쓰기(path.join(greetRoot, '편별', '완비', 'MX.jpg'), 'j');
    쓰기(path.join(greetRoot, '편별', '완비', 'MX.wav'), 'w');

    const r = 인사.점검({ 폴더: root, 원장, greetRoot });
    assert.deepEqual(r.activeKeys, ['MX']);
    assert.deepEqual(r.keys, ['MX']);
    assert.equal(r.pieces, 6, '멈춘 편 · 노래 편은 대상이 아니다');
    assert.deepEqual(r.skipped, ['LAB_옛편_mn_20261031']);
    const of = (piece) => r.items.find((x) => x.piece === piece);
    const 완비 = of('LAB_완비_mn_20261201');
    assert.equal(완비.ready, true);
    assert.equal(완비.runtimeReady, true);
    assert.deepEqual(완비.missingFiles, []);
    assert.deepEqual(완비.missingJsonFields, []);
    assert.equal(완비.archiveReady, true);
    assert.equal(완비.command, null);
    assert.equal(of('LAB_기본장_mn_20261206').ready, true, '지도 원문이 _원문.hello를 대신한다');

    const 빠짐 = of('LAB_빠짐_mn_20261202');
    assert.equal(빠짐.ready, false);
    assert.equal(빠짐.runtimeReady, false);
    assert.deepEqual(빠짐.missingFiles, ['MX.wav', 'pop.wav']);
    assert.deepEqual(빠짐.missingJsonFields, ['_원문.hello']);
    assert.match(빠짐.command, /^node tools\/인사카드자동\.js --편 \S*LAB_빠짐_mn_20261202 --키 MX --말 "잔" --로마자 "Jan" --실행$/, '낱말 · 로마자는 그 편의 인사 칸에서 읽는다');

    const 칸만 = of('LAB_칸만_mn_20261203');
    assert.equal(칸만.runtimeReady, true);
    assert.equal(칸만.ready, false);
    assert.deepEqual(칸만.missingJsonFields, ['helloRead', 'helloSec']);
    assert.equal(칸만.command, null, '그림 · 목소리가 있으면 다시 굽지 않는다');
    assert.match(칸만.fix, /helloRead · helloSec를 채운다/);

    const 틀없음 = of('LAB_틀없음_mn_20261204');
    assert.equal(틀없음.jsonPath, null);
    assert.deepEqual(틀없음.missingFiles, ['MX.jpg', 'MX.wav', 'pop.wav']);
    assert.deepEqual(틀없음.missingJsonFields, 인사.JSON_FIELDS);
    assert.match(틀없음.command, /--말 "<낱말>" --로마자 "<로마자>" --실행$/, '읽을 인사 칸이 없으면 빈칸 표시');
    assert.equal(r.ready, 2);
    assert.equal(r.missing, 3);

    // 명령줄 — --json과 글. --자산으로 임시 뿌리를 줘 저장소의 인사카드 미디어(편별 · 조판)를 열지 않는다(CI 희소 체크아웃에 없다)
    const run = (...more) => spawnSync(process.execPath, [TOOL, '--점검', '--폴더', root, '--원장', 원장, '--자산', greetRoot, ...more], { encoding: 'utf8' });
    const json = run('--json');
    assert.equal(json.status, 0, json.stderr);
    const parsed = JSON.parse(json.stdout);
    assert.deepEqual(parsed.activeKeys, ['MX']);
    assert.equal(parsed.items.length, 5);
    assert.equal(parsed.items.find((x) => x.piece === 'LAB_완비_mn_20261201').archiveReady, true, '--점검도 --자산의 편별 보관을 본다');
    const text = run();
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, /활성 인사 키 MX/);
    assert.match(text.stdout, /✗ LAB_빠짐_mn_20261202 MX — 빠진 파일 MX\.wav · pop\.wav · 빈 칸 _원문\.hello\n {3}→ node tools\/인사카드자동\.js --편 /);
    assert.match(text.stdout, /인사 없는 옛 편 1 건너뜀/);
    const 한편 = spawnSync(process.execPath, [TOOL, '--점검', '--편', path.join(root, 'LAB_옛편_mn_20261031'), '--원장', 원장, '--자산', greetRoot, '--json'], { encoding: 'utf8' });
    assert.equal(한편.status, 0, 한편.stderr);
    assert.deepEqual(JSON.parse(한편.stdout).items, [], '옛 편 하나만 줘도 건너뛴다');
    const 틀린키 = run('--키', 'XX');
    assert.equal(틀린키.status, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('인사카드맞춤.py --자동 — 글자를 안전선 안에 넣고, 오른쪽 여백에 가장자리 소품이 거울로 비치지 않는다', () => {
  const dir = 임시('인사맞춤-');
  try {
    const src = 합성만들기(path.join(dir, '구운.png'));
    const out = path.join(dir, '맞춤.jpg');
    const r = spawnSync(PY, ['-X', 'utf8', FIT, src, out, '--자동', '--json'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const j = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
    assert.equal(j.safeOk, true);
    assert.equal(j.width, 1080);
    assert.equal(j.height, 1920);
    assert.equal(j.stripPx, 20);
    assert.equal(j.skyStripPx, 20);
    assert.ok(j.scale >= 0.85 && j.scale <= 1, `배율 ${j.scale}`);
    assert.ok(j.yOff >= 0);
    assert.equal(j.beforeBox.top, 150);
    assert.equal(j.beforeBox.right, 960);
    assert.ok(j.afterBox.top >= 272 && j.afterBox.left >= 65 && j.afterBox.right <= 920, JSON.stringify(j.afterBox));
    assert.ok(j.faceLineAfter <= 1384, `얼굴 기준선 ${j.faceLineAfter}`);
    assert.ok(j.dx > 0, '오른쪽으로 넓은 글자는 왼쪽으로 민다 — 오른쪽에 여백이 생긴다');
    assert.equal(path.resolve(j.outPath), path.resolve(out));

    const m = 그림재기(out);
    assert.equal(m.format, 'JPEG');
    assert.deepEqual(m.size, [1080, 1920]);
    assert.ok(m.redInside > 500, `소품은 그림 안에 그대로 있다(${m.redInside})`);
    assert.equal(m.redMargin, 0, '패딩된 오른쪽 여백(x 1050~1079)에 빨간 소품이 비치면 안 된다');
    // 여백은 가장자리 띠(하늘 · 탁자)로만 찼다
    const 가깝다 = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 20);
    assert.ok(가깝다(m.marginSky, [110, 170, 225]), `여백 위는 하늘 ${m.marginSky}`);
    assert.ok(가깝다(m.marginWood, [160, 110, 70]), `여백 아래는 탁자 ${m.marginWood}`);

    // 검사만 — 파일을 쓰지 않고 지금 상태 · 추천을 낸다
    const 검사 = spawnSync(PY, ['-X', 'utf8', FIT, src, '--검사만', '--json'], { encoding: 'utf8' });
    assert.equal(검사.status, 0, 검사.stderr);
    const c = JSON.parse(검사.stdout.trim());
    assert.equal(c.safeOk, false);
    assert.deepEqual(c.letteringBox, j.beforeBox);
    assert.equal(c.recommendSafeOk, true);
    assert.deepEqual([c.scale, c.yOff, c.dx], [j.scale, j.yOff, j.dx]);
    assert.equal(c.outPath, null);

    // 이미 안전선 안이면 그대로(배율 1 · 위 0 · 밀기 0)
    const 그대로 = spawnSync(PY, ['-X', 'utf8', FIT, out, path.join(dir, '다시.jpg'), '--자동', '--json'], { encoding: 'utf8' });
    assert.equal(그대로.status, 0, 그대로.stderr);
    const g = JSON.parse(그대로.stdout.trim());
    assert.deepEqual([g.scale, g.yOff, g.dx, g.safeOk], [1, 0, 0, true]);

    // 인자 오류 · 없는 입력은 종료 2
    for (const args of [[path.join(dir, '없는.png'), path.join(dir, 'x.jpg'), '--자동'], [src], [src, out, '--자동', '--배율', '0.9'], [src, out, '--모르는']]) {
      const bad = spawnSync(PY, ['-X', 'utf8', FIT, ...args], { encoding: 'utf8' });
      assert.equal(bad.status, 2, `${args.join(' ')} → ${bad.status} ${bad.stdout}`);
      assert.ok(bad.stderr.trim(), '까닭을 stderr에 적는다');
    }
    assert.ok(!fs.existsSync(path.join(dir, 'x.jpg')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('buildGreeting 미리보기 — 파일을 쓰지 않고 글자 · 단계 · 대상 경로만 낸다', () => {
  const root = 임시('인사미리-');
  try {
    const assetRoot = 자산만들기(root);
    const dir = 편만들기(root, 'LAB_계세요_mn_20261122');
    const 전 = fs.readFileSync(path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json'));
    const tmp = path.join(root, '작업');
    const 부르면안됨 = new Proxy({}, { get: (_, k) => () => { throw new Error(`미리보기에서 ${String(k)}를 불렀다`); } });
    const deps = Object.fromEntries(['bakeVoice', 'measureVoice', 'typeset', 'bakeImage', 'fitImage'].map((k) => [k, 부르면안됨[k]]));
    const r = 인사.buildGreeting({ dir, key: 'mx', word: '계세요', romanized: 'Gyeseyo', tmp, assetRoot }, deps);
    assert.equal(r.execute, false);
    assert.deepEqual(r.problems, []);
    assert.equal(r.text.hello, '¡Gyeseyo,');
    assert.equal(r.text.helloName, '멕시코!');
    assert.equal(r.text.helloRead, 'mek-si-ko');
    assert.equal(r.text.helloVo, '계세요, 멕시코!');
    assert.equal(r.text.원문, '계세요 — 이 편의 낱말');
    assert.equal(r.paths.greetJpg, path.join(dir, 'remotion', 'public', 'greet', 'MX.jpg'));
    assert.equal(r.paths.greetWav, path.join(dir, 'remotion', 'public', 'greet', 'MX.wav'));
    assert.equal(r.paths.archiveJpg, path.join(assetRoot, '편별', '계세요', 'MX.jpg'));
    assert.equal(r.paths.json, path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json'));
    assert.equal(r.steps.length, 6);
    assert.deepEqual(r.voice.seeds, [1031, 1033, 1035, 1037]);
    assert.ok(!fs.existsSync(tmp), '작업 폴더를 만들지 않는다');
    assert.ok(!fs.existsSync(path.join(dir, 'remotion', 'public', 'greet')));
    assert.ok(!fs.existsSync(path.join(assetRoot, '편별')));
    assert.deepEqual(fs.readFileSync(path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json')), 전);

    // 글자 — 이미 붙은 「¡」 · 「,」는 겹치지 않고, 영어권은 「¡」가 없다
    assert.equal(인사.인사글('MX', '잔', '¡Jan,').hello, '¡Jan,');
    assert.equal(인사.인사글('AU', '잔', 'Jan').hello, 'Jan,');
    assert.equal(인사.인사글('NZ', '잔', 'Jan', '잔(컵)').원문, '잔(컵)');
    assert.equal(인사.helloSecOf(1.32), 1.45);
    assert.equal(인사.helloSecOf(0.95), 1.1);
    // 옛 편 · 틀린 키는 막힌다
    const 옛 = 편만들기(root, 'LAB_화날때_mn_20261031', { greeting: false });
    assert.match(인사.buildGreeting({ dir: 옛, key: 'MX', word: '화나', romanized: 'Hwana', assetRoot }).problems[0], /인사 기능이 없는 옛 편/);
    assert.throws(() => 인사.buildGreeting({ dir: 옛, key: 'MX', word: '화나', romanized: 'Hwana', assetRoot, execute: true }, deps), /옛 편/);
    assert.throws(() => 인사.buildGreeting({ dir, key: 'JP', word: '잔', romanized: 'Jan' }), /인사 키가 아니다/);

    // 명령줄 미리보기
    const cli = spawnSync(process.execPath, [TOOL, '--편', dir, '--키', 'MX', '--말', '계세요', '--로마자', 'Gyeseyo', '--임시', tmp, '--자산', assetRoot, '--json'], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    const j = JSON.parse(cli.stdout);
    assert.equal(j.text.hello, '¡Gyeseyo,');
    assert.equal(j.execute, false);
    assert.ok(!fs.existsSync(tmp));
    const 모자람 = spawnSync(process.execPath, [TOOL, '--편', dir, '--키', 'MX', '--말', '계세요', '--자산', assetRoot], { encoding: 'utf8' });
    assert.equal(모자람.status, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildGreeting --실행 — 목소리 고르기 · 설치 · 보관 · 판본 글, 두 번 돌려도 coverAt이 두 번 더해지지 않는다', () => {
  const root = 임시('인사실행-');
  try {
    const assetRoot = 자산만들기(root);
    const dir = 편만들기(root, 'LAB_계세요_mn_20261122');
    const tmp = path.join(root, '작업');
    const 잰값 = {
      MX_1031: { sec: 0.8, topHz: 601, glitchPct: 0 }, // 가장 짧지만 560Hz를 넘는다
      MX_1033: { sec: 0.85, topHz: 500, glitchPct: 20 }, // 엉킴 15% 이상
      MX_1035: { sec: 1.02, topHz: 480, glitchPct: 3 },
      MX_1037: { sec: 0.95, topHz: 520, glitchPct: 0 }, // 통과한 것 가운데 가장 짧다
    };
    const 부름 = { voice: [], typeset: [], image: [] };
    const deps = {
      bakeVoice({ planPath, outDir }) {
        const plan = 읽기(planPath);
        부름.voice.push(plan);
        for (const l of plan.lines) 쓰기(path.join(outDir, `${l.id}.wav`), `wav-${l.seed}`);
      },
      measureVoice: (wav) => ({ ...잰값[path.basename(wav, '.wav')] }),
      typeset({ out, lines, secondSize }) { 부름.typeset.push({ lines, secondSize }); 쓰기(out, '조판'); },
      bakeImage({ workDir, prompt, name, refs }) {
        부름.image.push({ prompt: fs.readFileSync(prompt, 'utf8'), name, refs });
        return 합성만들기(path.join(workDir, '판', `${name}_000000.png`));
      },
      // fitImage는 진짜 tools/lib/인사카드맞춤.py
    };
    const opts = { dir, key: 'MX', word: '계세요', romanized: 'Gyeseyo', gag: 'The axolotl waves goodbye while Mongle bows politely.', tmp, assetRoot, execute: true };
    const r = 인사.buildGreeting(opts, deps);

    // ① 목소리 — 소진 normal 씨앗 넷 · 560Hz 넘는 판 · 엉킴 15% 넘는 판은 빼고 가장 짧은 판
    const plan = 부름.voice[0];
    assert.equal(plan.voice.id, 'tc_666a9871abcf27a5169850d0');
    assert.deepEqual(plan.lines.map((l) => l.seed), [1031, 1033, 1035, 1037]);
    assert.ok(plan.lines.every((l) => l.text === '계세요, 멕시코!'));
    assert.deepEqual({ model: plan.defaults.model, lang: plan.defaults.lang, emotion: plan.defaults.emotion, intensity: plan.defaults.intensity, tempo: plan.defaults.tempo, lufs: plan.defaults.lufs },
      { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: 1, lufs: -16 });
    assert.equal(r.voice.chosen.id, 'MX_1037');
    assert.deepEqual(r.voice.candidates.filter((c) => !c.ok).map((c) => c.id), ['MX_1031', 'MX_1033']);
    assert.match(r.voice.candidates.find((c) => c.id === 'MX_1031').why, /601Hz/);
    assert.match(r.voice.candidates.find((c) => c.id === 'MX_1033').why, /엉킴 20%/);
    assert.equal(r.voice.helloSec, 1.1);

    // ② 조판 ③ 지시문 — Line 1~3 · Action을 이 편 것으로
    assert.deepEqual(부름.typeset[0].lines, ['¡Gyeseyo,', '멕시코!', 'mek-si-ko']);
    const 지시 = 부름.image[0].prompt;
    assert.match(지시, /Line 1: ¡Gyeseyo, — /);
    assert.match(지시, /Line 2: 멕시코! — /);
    assert.match(지시, /Line 3: mek-si-ko — /);
    assert.match(지시, /^Action \(one clear gag, readable in one second\): The axolotl waves goodbye while Mongle bows politely\.$/m);
    assert.doesNotMatch(지시, /¡Hola/);
    assert.equal(부름.image[0].name, '인사_MX');
    assert.deepEqual(부름.image[0].refs, [path.join(tmp, '조판_MX.jpg'), path.join(assetRoot, '조판', '몽글_정본.jpg')]);

    // ④ 맞춤 ⑤ 설치 · 보관
    assert.equal(r.image.fit.safeOk, true);
    const greet = path.join(dir, 'remotion', 'public', 'greet');
    const m = 그림재기(path.join(greet, 'MX.jpg'));
    assert.equal(m.format, 'JPEG');
    assert.deepEqual(m.size, [1080, 1920]);
    assert.equal(m.redMargin, 0);
    assert.equal(fs.readFileSync(path.join(greet, 'MX.wav'), 'utf8'), 'wav-1037');
    assert.equal(fs.readFileSync(path.join(greet, 'pop.wav'), 'utf8'), 'pop 정본');
    assert.equal(r.installed.popCopied, true);
    const 보관 = path.join(assetRoot, '편별', '계세요');
    assert.deepEqual(fs.readFileSync(path.join(보관, 'MX.jpg')), fs.readFileSync(path.join(greet, 'MX.jpg')));
    assert.equal(fs.readFileSync(path.join(보관, 'MX.wav'), 'utf8'), 'wav-1037');

    // ⑥ 판본 글 — 인사 칸 · _원문.hello · coverAt(인사 없던 판본 4.4 + 1.1), 다른 칸은 그대로
    const jsonPath = path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json');
    let j = 읽기(jsonPath);
    assert.equal(j.hello, '¡Gyeseyo,');
    assert.equal(j.helloName, '멕시코!');
    assert.equal(j.helloRead, 'mek-si-ko');
    assert.equal(j.helloVo, '계세요, 멕시코!');
    assert.equal(j.helloSec, 1.1);
    assert.equal(j._원문.hello, '계세요 — 이 편의 낱말');
    assert.equal(j._원문.hook, '무슨 일?', '다른 원문은 그대로');
    assert.equal(j.coverAt, 5.5);
    assert.equal(j.hook, '¿Qué pasa?');
    assert.deepEqual(Object.keys(j).slice(0, 3), ['_설명', 'lang', 'hook'], '칸 차례는 그대로');
    const 글 = 인사._글.만들기(r);
    assert.match(글, /고른 목소리 MX_1037 0\.95초 · 520Hz · 엉킴 0% → 인사 길이 1\.1초/);
    assert.match(글, /뺀 후보 MX_1031 — 최고 음높이 601Hz > 560Hz/);
    assert.match(글, /coverAt 5\.5\(판본 글 coverAt 4\.4\(인사 없음\) \+ 1\.1\)/);

    // 두 번째 — 같은 결과, coverAt은 5.5 그대로(옛 helloSec을 빼고 더한다)
    fs.writeFileSync(path.join(greet, 'pop.wav'), '편에 있던 pop');
    const r2 = 인사.buildGreeting(opts, deps);
    j = 읽기(jsonPath);
    assert.equal(j.coverAt, 5.5);
    assert.equal(j.helloSec, 1.1);
    assert.equal(r2.installed.popCopied, false);
    assert.equal(fs.readFileSync(path.join(greet, 'pop.wav'), 'utf8'), '편에 있던 pop', '편에 있는 pop.wav는 덮지 않는다');
    // 세 번째 — 목소리가 바뀌면(1037이 길어짐 → 1035 1.02초) 인사 길이만 바뀌고 표지 바탕(4.4)은 그대로
    잰값.MX_1037 = { sec: 1.3, topHz: 520, glitchPct: 0 };
    const r3 = 인사.buildGreeting({ ...opts, original: '계세요(가게에 들어가며 부르는 말)' }, deps);
    j = 읽기(jsonPath);
    assert.equal(r3.voice.chosen.id, 'MX_1035');
    assert.equal(j.helloSec, 1.15);
    assert.equal(j.coverAt, 5.55);
    assert.equal(j._원문.hello, '계세요(가게에 들어가며 부르는 말)');
    assert.equal(fs.readFileSync(path.join(greet, 'MX.wav'), 'utf8'), 'wav-1035');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildGreeting --실행 — 통과한 목소리가 없거나 맞춤이 안전선 밖이면 멈추고 편에 아무것도 넣지 않는다', () => {
  const root = 임시('인사멈춤-');
  try {
    const assetRoot = 자산만들기(root);
    const dir = 편만들기(root, 'LAB_계세요_mn_20261122');
    const jsonPath = path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json');
    const 전 = fs.readFileSync(jsonPath);
    const base = {
      bakeVoice({ planPath, outDir }) { for (const l of 읽기(planPath).lines) 쓰기(path.join(outDir, `${l.id}.wav`), 'w'); },
      typeset({ out }) { 쓰기(out, '조판'); },
      bakeImage({ workDir, name }) { const f = path.join(workDir, '판', `${name}_000000.png`); 쓰기(f, 'png'); return f; },
      fitImage({ out }) { 쓰기(out, 'jpg'); return { safeOk: true, scale: 1, yOff: 0, dx: 0 }; },
    };
    const opts = { dir, key: 'MX', word: '계세요', romanized: 'Gyeseyo', tmp: path.join(root, '작업'), assetRoot, execute: true };
    assert.throws(() => 인사.buildGreeting(opts, { ...base, measureVoice: () => ({ sec: 1, topHz: 600, glitchPct: 0 }) }), /통과한 목소리 후보가 없다.*600Hz/);
    assert.throws(() => 인사.buildGreeting(opts, { ...base, measureVoice: () => ({ sec: 1, topHz: 500, glitchPct: 0 }), fitImage: () => ({ safeOk: false, beforeBox: { left: 50 }, afterBox: null, reason: '글자 묶음이 너무 넓어' }) }), /안전선 안에 못 넣었다/);
    assert.ok(!fs.existsSync(path.join(dir, 'remotion', 'public', 'greet')));
    assert.ok(!fs.existsSync(path.join(assetRoot, '편별')));
    assert.deepEqual(fs.readFileSync(jsonPath), 전);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('판본 글 coverAt — 판본마다 고른 표지(판본 글 coverAt − 옛 helloSec)를 지키고, 판본 글에 coverAt이 없을 때만 MN.json으로', () => {
  const root = 임시('인사표지-');
  try {
    const 글 = 인사.인사글('MX', '오빠', 'Oppa');
    // 형오빠 MX 꼴 — 인사가 켜진 판본(10.73 = 9.33 + 1.4), MN은 7.4
    const dir = 편만들기(root, 'LAB_형오빠_mn_20261030', { mn: { coverAt: 7.4 }, mx: { hello: '¡Oppa,', helloSec: 1.4, coverAt: 10.73 } });
    const f = path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json');
    const a = 인사.판본글고치기(f, 글, 1.25);
    assert.equal(a.baseCoverAt, 9.33);
    assert.equal(읽기(f).coverAt, 10.58);
    인사.판본글고치기(f, 글, 1.25);
    assert.equal(읽기(f).coverAt, 10.58, '다시 돌려도 같다');
    // 인사가 꺼진 판본(hello 빈 글)의 helloSec 1은 표지에 든 적이 없다 — 빼지 않는다
    const dir2 = 편만들기(root, 'LAB_이름뜻_mn_20261113', { mn: { coverAt: 1.6 }, mx: { coverAt: 1.6, hello: '', helloSec: 1 } });
    const f2 = path.join(dir2, 'remotion', 'src', 'film', '판본', 'MX.json');
    인사.판본글고치기(f2, 글, 1.3);
    assert.equal(읽기(f2).coverAt, 2.9);
    // 판본 글에 coverAt이 없으면 MN.json
    const dir3 = 편만들기(root, 'LAB_새편_mn_20261201', { mn: { coverAt: 3.2 } });
    const f3 = path.join(dir3, 'remotion', 'src', 'film', '판본', 'MX.json');
    const raw = 읽기(f3);
    delete raw.coverAt;
    쓰기(f3, raw);
    const c = 인사.판본글고치기(f3, 글, 1.1);
    assert.match(c.baseFrom, /MN\.json/);
    assert.equal(읽기(f3).coverAt, 4.3);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('지시문짓기 — 진짜 인사_MX.txt 틀의 세 줄을 바꾸고, 줄을 못 찾으면 멈춘다', () => {
  const src = fs.readFileSync(진짜지시문, 'utf8');
  const out = 인사.지시문짓기(src, 인사.인사글('MX', '배', 'Bae'), null);
  assert.match(out, /Line 1: ¡Bae, — thick cream-white/);
  assert.match(out, /Action \(one clear gag, readable in one second\): Mongle is doing an impression of an axolotl/, '--장난이 없으면 기본 장난 그대로');
  assert.equal(out.split('\n').length, src.split('\n').length);
  assert.throws(() => 인사.지시문짓기('Line 1 없음', 인사.인사글('MX', '배', 'Bae'), null), /Line 1 · Line 2 · Line 3/);
});

// ── 12-03 확장 — 베트남 · 네팔 · 우즈베키스탄 · 브라질 ─────────────────────────────────────────────
const 지시문폴더 = path.dirname(진짜지시문);
const 새나라 = { VN: 'Xin chào', NP: 'Namaste', UZ: 'Salom', BR: 'Olá' };
const 줄들 = (s) => String(s).split(/\r?\n/);
// 틀마다 바뀌는 줄 — 장난(Action) · 글자 세 줄 · 자리(Layout). 나머지 줄은 MX 틀과 글자까지 같아야 한다(S53 규칙을 그대로 잇는다)
const 바뀌는줄 = /^(Action \(|\s+- Line [123]: |Layout: )/;

test('지시문 틀(12-03) — 인사_VN · NP · UZ · BR이 MX 틀과 같은 짜임이고 지시문짓기를 통과한다', () => {
  const mx = 줄들(fs.readFileSync(진짜지시문, 'utf8'));
  for (const [key, 인사말] of Object.entries(새나라)) {
    const info = 인사.GREETING_INFO[key];
    assert.equal(info.template, `인사_${key}.txt`);
    const src = fs.readFileSync(path.join(지시문폴더, info.template), 'utf8');
    const 틀 = 줄들(src);
    // 짜임 — 줄 수 · 바뀌는 줄 자리가 MX와 같고, 나머지 줄은 글자까지 같다
    assert.equal(틀.length, mx.length, `${key} 줄 수`);
    틀.forEach((l, i) => {
      assert.equal(바뀌는줄.test(l), 바뀌는줄.test(mx[i]), `${key} ${i + 1}번 줄 자리`);
      if (!바뀌는줄.test(mx[i])) assert.equal(l, mx[i], `${key} ${i + 1}번 줄은 MX 틀과 같아야 한다`);
    });
    // 기본 장 글자 세 줄은 GREETING_INFO와 같다
    assert.match(src, new RegExp(`Line 1: ${인사말} — `));
    assert.ok(src.includes(`Line 2: ${info.name}! — `), `${key} Line 2`);
    assert.ok(src.includes(`Line 3: ${info.read} — `), `${key} Line 3`);
    // S53 규칙 — 하늘색 펠트 · 아래 28% 탁자 · 팔다리 손 없음 · 검은 구슬 눈 · 글자 64% 폭 18~36% 높이 · 좌우 여백 · 국기 로고 말풍선 구름 금지
    for (const 규칙 of ['plain sky-blue wool felt backdrop', 'bottom 28% of the image', 'Mongle has no arms, no legs, no hands', 'glossy solid-black bead eyes (no whites)',
      'no wider than 64% of the image width', 'top edge is at about 18%', 'bottom edge at about 36%', 'inside the central 76% of the width',
      'No other text, letters, numbers, logos, flags or speech bubbles anywhere. No clouds.']) assert.ok(src.includes(규칙), `${key}: ${규칙}`);
    // 지시문짓기 — 이 편 낱말로 세 줄과 장난을 바꾸고, 줄 수는 그대로
    const out = 인사.지시문짓기(src, 인사.인사글(key, '졸려', 'Jol-lyeo'), 'Mongle yawns sleepily.');
    assert.match(out, /Line 1: Jol-lyeo, — /);
    assert.ok(out.includes(`Line 2: ${info.name}! — `));
    assert.ok(out.includes(`Line 3: ${info.read} — `));
    assert.match(out, /^Action \(one clear gag, readable in one second\): Mongle yawns sleepily\.\r?$/m);
    assert.doesNotMatch(out, new RegExp(`Line 1: ${인사말} — `), `${key} 기본 인사말이 남으면 안 된다`);
    assert.equal(줄들(out).length, 틀.length);
    // 기본 장(장난 그대로)도 통과한다
    assert.doesNotThrow(() => 인사.지시문짓기(src, 인사.인사글(key, '안녕', 인사말), null));
  }
  // 나라마다 상징이 하나씩 — 장난 줄이 그 나라 것이다
  const 장난 = (key) => 줄들(fs.readFileSync(path.join(지시문폴더, `인사_${key}.txt`), 'utf8')).find((l) => l.startsWith('Action ('));
  assert.match(장난('VN'), /nón lá/);
  assert.match(장난('VN'), /water buffalo/);
  assert.match(장난('NP'), /red panda/);
  assert.match(장난('UZ'), /doʻppi/);
  assert.match(장난('UZ'), /Bactrian camel/);
  assert.match(장난('BR'), /toucan/);
});

test('조판 둘째 줄 크기(12-03) — UZ는 secondSize 220을 조판에 넘기고, 넉 자 이상(NZ · PY)은 260, 나머지는 기본', () => {
  assert.deepEqual(Object.fromEntries(인사.GREETING_KEYS.map((k) => [k, 인사.둘째크기셈(인사.GREETING_INFO[k])])),
    { AU: null, CA: null, NZ: 260, US: null, MX: null, PY: 260, VN: null, NP: null, UZ: 220, BR: null });
  assert.equal(인사.GREETING_INFO.UZ.secondSize, 220);
  assert.equal(인사.둘째크기셈({ name: '가나다라', secondSize: 0 }), 260, 'secondSize가 0이나 틀린 값이면 넉 자 규칙으로');

  const root = 임시('인사둘째-');
  try {
    const assetRoot = 자산만들기(root);
    for (const key of ['UZ', 'NZ', 'VN', 'BR']) 쓰기(path.join(assetRoot, '지시문', `인사_${key}.txt`), fs.readFileSync(path.join(지시문폴더, `인사_${key}.txt`), 'utf8'));
    const dir = 편만들기(root, 'LAB_피곤할때_mn_20261109');
    쓰기(path.join(dir, 'remotion', 'src', 'film', '판본', 'UZ.json'), { lang: 'uz', hook: 'Nima?', coverAt: 3.2, hello: '', helloName: '', helloRead: '', helloVo: '', helloSec: 1, _원문: { hook: '뭐?' } });

    // 미리보기 — 단계 글에 둘째 줄 크기가 보이고, 글자는 우즈베키스탄
    const 미리 = 인사.buildGreeting({ dir, key: 'uz', word: '졸려', romanized: 'Jol-lyeo', tmp: path.join(root, '작업', 'UZ'), assetRoot });
    assert.deepEqual(미리.problems, []);
    assert.equal(미리.steps[1], '조판 — Jol-lyeo, / 우즈베키스탄! / u-jeu-be-ki-seu-tan (둘째 줄 220px)');
    assert.equal(미리.text.helloVo, '졸려, 우즈베키스탄!');
    assert.equal(미리.text.hello, 'Jol-lyeo,', '스페인어권이 아니라 「¡」가 붙지 않는다');

    // --실행 — 기본 실행기(typeset)가 조판.py에 넘긴 인자. 자산 뿌리의 조판.py를 인자를 그대로 적는 녹음기로 바꿔 끼운다
    쓰기(path.join(assetRoot, '조판.py'), 'import sys, json\nopen(sys.argv[1], "w", encoding="utf8").write(json.dumps(sys.argv[2:], ensure_ascii=False))\n');
    const deps = {
      bakeVoice({ planPath, outDir }) { for (const l of 읽기(planPath).lines) 쓰기(path.join(outDir, `${l.id}.wav`), `wav-${l.seed}`); },
      measureVoice: () => ({ sec: 1.0, topHz: 420, glitchPct: 0 }),
      bakeImage({ workDir, name }) { const f = path.join(workDir, '판', `${name}_000000.png`); 쓰기(f, '그림'); return f; },
      fitImage({ src, out }) { fs.copyFileSync(src, out); return { safeOk: true, foregroundOk: true }; },
    };
    const 받은 = {};
    for (const key of ['UZ', 'NZ', 'VN', 'BR']) {
      const tmp = path.join(root, '작업', key);
      인사.buildGreeting({ dir, key, word: '졸려', romanized: 'Jol-lyeo', tmp, assetRoot, execute: true }, deps);
      받은[key] = 읽기(path.join(tmp, `조판_${key}.jpg`));
    }
    assert.deepEqual(받은.UZ, ['Jol-lyeo,', '우즈베키스탄!', 'u-jeu-be-ki-seu-tan', '--둘째크기', '220']);
    assert.deepEqual(받은.NZ, ['Jol-lyeo,', '뉴질랜드!', 'nyu-jil-laen-deu', '--둘째크기', '260'], '뉴질랜드(넉 자)는 옛 규칙 그대로');
    assert.deepEqual(받은.VN, ['Jol-lyeo,', '베트남!', 'be-teu-nam'], '기본 크기는 --둘째크기를 넘기지 않는다');
    assert.deepEqual(받은.BR, ['Jol-lyeo,', '브라질!', 'beu-ra-jil']);
    // 판본 글 — UZ.json 인사 칸과 coverAt(3.2 + 인사 길이 1.15 — 목소리 1.0초 + 한 박)
    const uz = 읽기(path.join(dir, 'remotion', 'src', 'film', '판본', 'UZ.json'));
    assert.equal(uz.helloName, '우즈베키스탄!');
    assert.equal(uz.helloRead, 'u-jeu-be-ki-seu-tan');
    assert.equal(uz.helloVo, '졸려, 우즈베키스탄!');
    assert.equal(uz.helloSec, 1.15);
    assert.equal(uz.coverAt, 4.35);
    assert.ok(fs.existsSync(path.join(dir, 'remotion', 'public', 'greet', 'UZ.jpg')));
    assert.ok(fs.existsSync(path.join(assetRoot, '편별', '피곤할때', 'VN.wav')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('조판.py(12-03) — SUIT에 없는 à · á 줄은 InterTight Bold로, 긴 나라 이름은 한 줄에, 한글 줄은 두부 대신 멈춘다', () => {
  const 조판 = path.join(지시문폴더, '..', '조판.py');
  const root = 임시('인사조판-');
  try {
    const 찍기 = (name, lines, more = []) => spawnSync(PY, ['-X', 'utf8', 조판, path.join(root, `${name}.jpg`), ...lines, ...more], { encoding: 'utf8' });
    const 글꼴 = (r) => (String(r.stdout).match(/글꼴 \[(.+)\]/) || [])[1] || '';
    const 크기 = (r) => JSON.parse((String(r.stdout).match(/크기 (\[[\d, ]+\])/) || [])[1] || 'null');
    const 넓이 = (r) => JSON.parse((String(r.stdout).match(/\.jpg (\[[\d, ]+\])/) || [])[1] || 'null');

    const vn = 찍기('VN', ['Xin chào', '베트남!', 'be-teu-nam']);
    assert.equal(vn.status, 0, vn.stderr);
    assert.equal(글꼴(vn), "'InterTight-Bold.ttf', 'SUIT-Heavy.otf', 'SUIT-ExtraBold.otf'");
    assert.ok(크기(vn)[0] > 190, '대문자 높이를 SUIT에 맞춰 조금 키운다');
    const br = 찍기('BR', ['Olá', '브라질!', 'beu-ra-jil']);
    assert.equal(br.status, 0, br.stderr);
    assert.match(글꼴(br), /^'InterTight-Bold\.ttf'/);
    for (const [name, lines] of [['NP', ['Namaste', '네팔!', 'ne-pal']], ['MX', ['¡Hola', '멕시코!', 'mek-si-ko']]]) {
      const r = 찍기(name, lines);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(글꼴(r), "'SUIT-ExtraBold.otf', 'SUIT-Heavy.otf', 'SUIT-ExtraBold.otf'", `${name}는 SUIT 그대로(「¡」는 뒤집은 「!」)`);
    }
    const uz = 찍기('UZ', ['Salom', '우즈베키스탄!', 'u-jeu-be-ki-seu-tan'], ['--둘째크기', '220']);
    assert.equal(uz.status, 0, uz.stderr);
    assert.equal(크기(uz)[1], 220);
    assert.ok(넓이(uz).every((w) => w <= 1300), `한 줄 폭 1300px 안: ${넓이(uz)}`);
    assert.ok(fs.statSync(path.join(root, 'UZ.jpg')).size > 0);
    // 한글 줄에 SUIT에 없는 글자가 섞이면 InterTight(한글 없음)로 넘기지 않고 멈춘다
    const 두부 = 찍기('bad', ['Olá', '브라질é!', 'beu-ra-jil']);
    assert.notEqual(두부.status, 0);
    assert.match(두부.stderr, /글꼴에 없는 글자가 있다/);
    assert.ok(!fs.existsSync(path.join(root, 'bad.jpg')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── 12-03 교차 검수(lab-automation-4tracks-20261203) 회귀 ───────────────────────────────────────────

test('인사카드맞춤.py 글자 묶음(GA2) — 줄 사이가 60px보다 넓은 둘째 줄도 재고, 42% 끝에 닿아 아래로 이어지는 인형만 뺀다', () => {
  const dir = 임시('인사줄사이-');
  try {
    // 첫 줄 325~400 · 둘째 줄 480~540(사이 80px > 60, x 200~970) · 인형 640부터 탁자까지(x 120~1000 — 42% 끝 805를 넘어 이어진다)
    const src = 도형만들기(path.join(dir, '넓은줄.png'), { size: [1080, 1920], rects: [
      [0, 1382, 1079, 1919, 나무], [300, 325, 780, 400, 크림], [200, 480, 970, 540, 빨강], [120, 640, 1000, 1380, 인형색]] });
    const 검사 = 맞춤(src, '--검사만', '--json');
    assert.equal(검사.status, 0, 검사.stderr);
    const c = 끝줄(검사);
    assert.deepEqual(c.letteringBox, { left: 200, top: 325, right: 970, bottom: 540 }, '둘째 줄이 들고 인형(x 120~1000)은 빠진다');
    assert.equal(c.safeOk, false, '둘째 줄 오른쪽 끝 970은 903 밖이다 — 옛 셈은 첫 줄만 재 안이라고 했다');
    assert.equal(c.recommendSafeOk, true);

    const out = path.join(dir, '맞춤.jpg');
    const r = 맞춤(src, out, '--자동', '--json');
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const j = 끝줄(r);
    assert.deepEqual(j.beforeBox, c.letteringBox);
    assert.ok(j.scale < 1 || j.dx > 0, `둘째 줄 때문에 줄이거나 민다 — 배율 ${j.scale} · 밀기 ${j.dx}`);
    assert.equal(j.safeOk, true);
    assert.ok(j.afterBox.left >= 82 && j.afterBox.right <= 903 && j.afterBox.top >= 272, JSON.stringify(j.afterBox));
    assert.ok(j.afterBox.bottom >= 480 && j.afterBox.bottom < 640, `저장한 그림에서도 둘째 줄까지 재고 인형은 뺀다 — ${JSON.stringify(j.afterBox)}`);

    // 손으로 그대로(배율 1 · 밀기 0) 쓰면 둘째 줄이 안전선 밖 — safeOk false · 종료 1
    const 그대로 = 맞춤(src, path.join(dir, '그대로.jpg'), '--배율', '1', '--json');
    assert.equal(그대로.status, 1, 그대로.stderr);
    assert.equal(끝줄(그대로).safeOk, false);

    // 42% 끝에 걸려 잘린 셋째 줄(760~830)은 아래로 곧 끝나므로 인형으로 보지 않고 남긴다 — 인형(900~)과 사이 하늘이 넓다
    const 셋째 = 도형만들기(path.join(dir, '셋째줄.png'), { size: [1080, 1920], rects: [
      [0, 1382, 1079, 1919, 나무], [300, 325, 780, 400, 크림], [200, 480, 880, 600, 빨강], [150, 760, 930, 830, 크림], [300, 900, 800, 1380, 인형색]] });
    const c3 = 맞춤(셋째, '--검사만', '--json');
    assert.equal(c3.status, 0, c3.stderr);
    assert.deepEqual(끝줄(c3).letteringBox, { left: 150, top: 325, right: 930, bottom: 805 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('인사카드맞춤.py 저장(GA3) — 입력 이름이 「<출력>.part.jpg」여도 입력을 덮거나 지우지 않고, 임시 파일도 남기지 않는다', () => {
  const dir = 임시('인사임시-');
  try {
    const src = 합성만들기(path.join(dir, 'MX.jpg.part.jpg'));
    const 전 = fs.readFileSync(src);
    const out = path.join(dir, 'MX.jpg');
    const r = 맞춤(src, out, '--자동', '--json');
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.ok(fs.existsSync(src), '입력이 사라지면 안 된다');
    assert.deepEqual(fs.readFileSync(src), 전, '입력이 덮이면 안 된다');
    assert.equal(그림재기(out).format, 'JPEG');
    assert.notDeepEqual(fs.readFileSync(out), 전);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['MX.jpg', 'MX.jpg.part.jpg'], '임시 파일(.greet-fit-*)이 남지 않는다');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('인사카드맞춤.py 인자(GA5) — --위 · --배율 · --왼쪽 · --얼굴에 inf · nan을 주면 OverflowError 없이 종료 2', () => {
  const dir = 임시('인사무한-');
  try {
    const src = 합성만들기(path.join(dir, '구운.png'));
    const out = path.join(dir, 'x.jpg');
    for (const more of [['--위', 'inf'], ['--배율', 'nan'], ['--왼쪽', '-inf'], ['--얼굴', 'inf'], ['--얼굴', 'nan'], ['--위', '1e400']]) {
      const r = 맞춤(src, out, ...more);
      assert.equal(r.status, 2, `${more.join(' ')} → ${r.status} ${r.stderr}`);
      assert.match(r.stderr, /유한한 수/);
      assert.doesNotMatch(r.stderr, /Traceback/);
    }
    const 검사 = 맞춤(src, '--검사만', '--얼굴', 'inf');
    assert.equal(검사.status, 2, 검사.stderr);
    assert.ok(!fs.existsSync(out));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('인사카드맞춤.py --얼굴(CA1) — 글자가 이미 안전선 안이어도 얼굴이 1384 아래면 배율을 줄여 얼굴까지 넣는다', () => {
  const dir = 임시('인사얼굴-');
  try {
    const src = 도형만들기(path.join(dir, '안.png'), { size: [1080, 1920], rects: [
      [0, 1382, 1079, 1919, 나무], [250, 320, 830, 400, 크림], [300, 450, 780, 600, 빨강]], ellipses: [[380, 1000, 640, 1380, 인형색]] });
    const 그냥 = 끝줄(맞춤(src, '--검사만', '--json'));
    assert.deepEqual([그냥.scale, 그냥.yOff, 그냥.dx, 그냥.safeOk, 그냥.foregroundOk], [1, 0, 0, true, true], '얼굴을 안 주면 그대로');

    const out = path.join(dir, '얼굴.jpg');
    const r = 맞춤(src, out, '--자동', '--얼굴', '1450', '--json');
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const j = 끝줄(r);
    assert.equal(j.faceLineBefore, 1450);
    assert.ok(j.scale < 1, `얼굴 1450 때문에 줄인다 — 배율 ${j.scale}`);
    assert.equal(j.foregroundOk, true);
    assert.ok(j.faceLineAfter <= 1384, `얼굴 ${j.faceLineAfter}`);
    assert.equal(j.safeOk, true);
    assert.deepEqual(그림재기(out).size, [1080, 1920]);
    const c = 끝줄(맞춤(src, '--검사만', '--얼굴', '1450', '--json'));
    assert.deepEqual([c.scale, c.yOff, c.dx, c.foregroundOk], [j.scale, j.yOff, j.dx, true]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('인사카드맞춤.py 비율(CA3) — 2:3(1024x1536) · 더 길쭉한 그림을 늘리지 않고 띠로 채워 원이 원으로 남는다', () => {
  const dir = 임시('인사비율-');
  try {
    // 2:3 — 폭 1080에 맞추면 높이 1620, 위아래 150px씩 띠
    const 넓은 = 도형만들기(path.join(dir, '2대3.png'), { size: [1024, 1536], rects: [[0, 1150, 1023, 1535, 나무]], ellipses: [[312, 500, 712, 900, 초록]] });
    const out = path.join(dir, '2대3.jpg');
    const r = 맞춤(넓은, out, '--json');
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const j = 끝줄(r);
    assert.deepEqual(j.inputSize, [1024, 1536]);
    assert.deepEqual(j.inputPad, { top: 150, bottom: 150, left: 0, right: 0 });
    const m = 원재기(out);
    assert.deepEqual(m.size, [1080, 1920]);
    const [x0, y0, x1, y1] = m.box;
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    assert.ok(Math.abs(w - h) <= 4, `원이 찌그러지면 안 된다 — 폭 ${w} · 높이 ${h}(옛 늘리기는 높이가 약 18% 컸다)`);
    assert.ok(Math.abs(w - 401 * 1080 / 1024) <= 5, `폭 ${w}`);
    assert.ok(Math.abs((y0 + y1) / 2 - (150 + 700 * 1080 / 1024)) <= 4, `가운데 높이 ${(y0 + y1) / 2}`);
    assert.ok(가깝다(m.top, 하늘), `위 띠는 하늘 ${m.top}`);
    assert.ok(가깝다(m.bottom, 나무), `아래 띠는 탁자 ${m.bottom}`);

    // 더 길쭉한 그림(900x1800) — 높이 1920에 맞추면 폭 960, 좌우 60px씩 띠
    const 긴 = 도형만들기(path.join(dir, '긴.png'), { size: [900, 1800], rects: [[0, 1400, 899, 1799, 나무]], ellipses: [[300, 600, 600, 900, 초록]] });
    const out2 = path.join(dir, '긴.jpg');
    const r2 = 맞춤(긴, out2, '--json');
    assert.equal(r2.status, 0, r2.stderr || r2.stdout);
    assert.deepEqual(끝줄(r2).inputPad, { top: 0, bottom: 0, left: 60, right: 60 });
    const m2 = 원재기(out2);
    assert.deepEqual(m2.size, [1080, 1920]);
    const w2 = m2.box[2] - m2.box[0] + 1;
    const h2 = m2.box[3] - m2.box[1] + 1;
    assert.ok(Math.abs(w2 - h2) <= 4, `폭 ${w2} · 높이 ${h2}`);
    assert.ok(Math.abs((m2.box[0] + m2.box[2]) / 2 - 540) <= 4, '좌우 띠가 고르다');
    assert.ok(가깝다(m2.left, 하늘) && 가깝다(m2.right, 하늘), `좌우 띠는 하늘 ${m2.left} · ${m2.right}`);

    // 비율 차 3% 안(1100x1920 — 1.9%)은 그대로 1080x1920으로 맞춘다
    const 거의 = 도형만들기(path.join(dir, '거의.png'), { size: [1100, 1920], rects: [[0, 1400, 1099, 1919, 나무]] });
    const r3 = 맞춤(거의, path.join(dir, '거의.jpg'), '--json');
    assert.ok([0, 1].includes(r3.status), r3.stderr);
    const j3 = 끝줄(r3);
    assert.match(j3.inputFit, /1080x1920으로 맞춤/);
    assert.equal(j3.inputPad, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('--점검 제안값(GB6) — 대상 키의 판본 글(US.json 「언니」)을 먼저 읽고, 거기 편 인사가 없을 때만 다른 나라(AU.json 「오빠」)를 본다', () => {
  const root = 임시('인사제안-');
  try {
    const dir = 편만들기(root, 'LAB_형오빠_mn_20261030', { files: ['AU.jpg', 'AU.wav', 'US.wav', 'pop.wav'] });
    const 판본 = path.join(dir, 'remotion', 'src', 'film', '판본');
    쓰기(path.join(판본, 'AU.json'), { lang: 'en-AU', coverAt: 5, hello: 'Oppa,', helloName: '호주!', helloRead: 'ho-ju', helloVo: '오빠, 호주!', helloSec: 1.2, _원문: { hello: '오빠' } });
    쓰기(path.join(판본, 'US.json'), { lang: 'en-US', coverAt: 5, hello: 'Unnie,', helloName: '미국!', helloRead: 'mi-guk', helloVo: '언니, 미국!', helloSec: 1.2, _원문: { hello: '언니' } });
    const 원장 = path.join(root, 'sns-계정.json');
    쓰기(원장, { accounts: { 'lab-us-youtube': 활성계정('US'), 'lab-au-youtube': 활성계정('AU') } });
    const greetRoot = path.join(root, '인사카드');

    const r = 인사.점검({ 편: dir, 원장, greetRoot });
    assert.deepEqual(r.keys, ['AU', 'US']);
    const us = r.items.find((x) => x.key === 'US');
    assert.deepEqual(us.missingFiles, ['US.jpg']);
    assert.match(us.command, /--키 US --말 "언니" --로마자 "Unnie" --실행$/, 'AU의 「오빠」가 아니라 US 자기 낱말');
    assert.equal(r.items.find((x) => x.key === 'AU').ready, true);
    assert.deepEqual(인사.제안값(dir, 'US'), { word: '언니', romanized: 'Unnie', original: '언니' });
    assert.equal(인사.제안값(dir, 'AU').word, '오빠');
    assert.match(인사.제작명령(dir, 'US'), /--말 "언니" --로마자 "Unnie"/, '제작명령도 기본으로 대상 키부터 본다(판본할일.js가 쓴다)');
    const cli = spawnSync(process.execPath, [TOOL, '--점검', '--편', dir, '--원장', 원장, '--키', 'US', '--자산', greetRoot], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, /--키 US --말 "언니" --로마자 "Unnie" --실행/);

    // 대상 키 판본 글에 편 인사가 없으면(기본 장 「Hello」) 다른 나라 판본 글에서 읽는다
    쓰기(path.join(판본, 'US.json'), { lang: 'en-US', coverAt: 5, hello: 'Hello', helloVo: '헬로, 미국!' });
    assert.equal(인사.제안값(dir, 'US').word, '오빠');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildGreeting --실행 사전 검증(GB7 · CB2) — 판본 글 · MN.json 모두 coverAt이 없으면 목소리 · 그림을 굽지 않고 greet에 아무것도 쓰지 않는다', () => {
  const root = 임시('인사표지없음-');
  try {
    const assetRoot = 자산만들기(root);
    const dir = 편만들기(root, 'LAB_계세요_mn_20261122', { mn: {}, mx: { coverAt: undefined } });
    const jsonPath = path.join(dir, 'remotion', 'src', 'film', '판본', 'MX.json');
    const mnPath = path.join(dir, 'remotion', 'src', 'film', '판본', 'MN.json');
    assert.equal(읽기(jsonPath).coverAt, undefined);
    assert.equal(읽기(mnPath).coverAt, undefined);
    const 전 = fs.readFileSync(jsonPath);
    const 부름 = [];
    const deps = Object.fromEntries(['bakeVoice', 'measureVoice', 'typeset', 'bakeImage', 'fitImage'].map((k) => [k, () => { 부름.push(k); throw new Error(`${k}를 불렀다`); }]));
    const tmp = path.join(root, '작업');
    const opts = { dir, key: 'MX', word: '계세요', romanized: 'Gyeseyo', tmp, assetRoot, execute: true };
    assert.throws(() => 인사.buildGreeting(opts, deps), (e) => /표지 초를 셈할 곳이 없다/.test(e.message) && e.사용법 === true);
    assert.deepEqual(부름, [], '유료 굽기(목소리 · 그림)를 한 번도 부르지 않는다');
    const greet = path.join(dir, 'remotion', 'public', 'greet');
    assert.ok(!fs.existsSync(greet), 'remotion/public/greet/에 아무것도 쓰지 않는다');
    assert.ok(!fs.existsSync(path.join(tmp, '음성')), '목소리 계획도 쓰지 않는다');
    assert.ok(!fs.existsSync(path.join(assetRoot, '편별')));
    assert.deepEqual(fs.readFileSync(jsonPath), 전);
    // 미리보기는 막힘으로 보이고 명령줄은 종료 2(미리보기라 유료 호출 없음)
    assert.match(인사.buildGreeting({ ...opts, execute: false }, deps).problems.join(' · '), /coverAt/);
    const cli = spawnSync(process.execPath, [TOOL, '--편', dir, '--키', 'MX', '--말', '계세요', '--로마자', 'Gyeseyo', '--임시', tmp, '--자산', assetRoot], { encoding: 'utf8' });
    assert.equal(cli.status, 2, cli.stderr);
    assert.match(cli.stdout, /막힘 .*coverAt/);

    // 굽는 사이 판본 글 · MN.json의 coverAt이 사라져도 설치 복사 전에 멈춘다 — greet · 보관에 반쪽만 들지 않는다
    const dir2 = 편만들기(root, 'LAB_사이_mn_20261123');
    const json2 = path.join(dir2, 'remotion', 'src', 'film', '판본', 'MX.json');
    const mn2 = path.join(dir2, 'remotion', 'src', 'film', '판본', 'MN.json');
    const 지우기 = (f) => { const raw = 읽기(f); delete raw.coverAt; 쓰기(f, raw); };
    const deps2 = {
      bakeVoice({ planPath, outDir }) { for (const l of 읽기(planPath).lines) 쓰기(path.join(outDir, `${l.id}.wav`), 'w'); },
      measureVoice: () => ({ sec: 1, topHz: 500, glitchPct: 0 }),
      typeset({ out }) { 쓰기(out, '조판'); },
      bakeImage({ workDir, name }) { 지우기(json2); 지우기(mn2); const f = path.join(workDir, '판', `${name}_000000.png`); 쓰기(f, 'png'); return f; },
      fitImage({ out }) { 쓰기(out, 'jpg'); return { safeOk: true, scale: 1, yOff: 0, dx: 0 }; },
    };
    assert.throws(() => 인사.buildGreeting({ ...opts, dir: dir2, tmp: path.join(root, '작업2') }, deps2), /표지 초를 셈할 곳이 없다/);
    assert.ok(!fs.existsSync(path.join(dir2, 'remotion', 'public', 'greet')), '그림 · 목소리 · pop.wav 어느 것도 넣지 않는다');
    assert.ok(!fs.existsSync(path.join(assetRoot, '편별')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('목소리 엉킴 측정 실패(GB8 · CB1) — 못 잰 후보는 15% 미만을 확인할 수 없어 빼고, 모두 못 재면 멈춘다', () => {
  const 후보 = (id, sec, glitchPct, more = {}) => ({ id, seed: Number(id.split('_')[1]), wav: `${id}.wav`, exists: true, sec, topHz: 500, glitchPct, ...more });
  const r = 인사.목소리고르기([후보('MX_1031', 0.93, null, { glitchError: '목소리엉킴.py가 종료 1로 끝났다' }), 후보('MX_1033', 1.1, 0)]);
  assert.equal(r.chosen.id, 'MX_1033', '더 짧아도 엉킴을 못 잰 0.93초 판은 고르지 않는다');
  const 뺀 = r.candidates.find((c) => c.id === 'MX_1031');
  assert.equal(뺀.ok, false);
  assert.match(뺀.why, /^엉킴 측정 실패 — 15% 미만 확인 불가\(목소리엉킴\.py가 종료 1로 끝났다\)$/);
  assert.equal(인사.목소리고르기([후보('MX_1031', 0.93, null), 후보('MX_1033', 1.1, undefined), 후보('MX_1035', 1, NaN)]).chosen, null);

  // 엉킴읽기 — 띄우기 실패 · 0이 아닌 종료 · 못 읽음은 glitchPct null과 까닭
  assert.deepEqual(인사.엉킴읽기({ status: 0, stdout: 'a.wav\t엉킨 프레임   3.2% · 최악 3프레임 0.40 · 중앙 0.10 · 프레임 40 · 최고 음높이 512Hz · 중앙 기본음 250Hz\n' }), { glitchPct: 3.2, topHz: 512, glitchError: null });
  for (const [g, re] of [
    [{ error: new Error('ENOENT') }, /띄우지 못했다 — ENOENT/],
    [{ status: 1, stdout: '', stderr: 'Traceback\nValueError: 깨짐\n' }, /종료 1로 끝났다 — Traceback \/ ValueError: 깨짐/],
    [{ status: 0, stdout: 'a.wav\t모음 없음\n' }, /엉킴 퍼센트를 못 읽었다 — a\.wav\t모음 없음/],
  ]) {
    const m = 인사.엉킴읽기(g);
    assert.equal(m.glitchPct, null);
    assert.match(m.glitchError, re);
  }
  // 엉킴재기 — 도구가 없거나(시험 저장소) 실패하면(진짜 Python) 측정 실패로
  const repo = 임시('인사엉킴-');
  try {
    assert.match(인사.엉킴재기(path.join(repo, 'a.wav'), { repo }).glitchError, /목소리엉킴\.py가 없다/);
    쓰기(path.join(repo, 'tools', '목소리엉킴.py'), 'import sys\nprint("부서짐", file=sys.stderr)\nsys.exit(3)\n');
    const m = 인사.엉킴재기(path.join(repo, 'a.wav'), { repo });
    assert.equal(m.glitchPct, null);
    assert.match(m.glitchError, /종료 3로 끝났다 — 부서짐/);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }

  // buildGreeting — 모든 후보가 미측정이면 멈추고 편에 아무것도 넣지 않는다 · 하나만 쟀으면 그것을 고른다
  const root = 임시('인사엉킴멈춤-');
  try {
    const assetRoot = 자산만들기(root);
    const dir = 편만들기(root, 'LAB_계세요_mn_20261122');
    const base = {
      bakeVoice({ planPath, outDir }) { for (const l of 읽기(planPath).lines) 쓰기(path.join(outDir, `${l.id}.wav`), `wav-${l.seed}`); },
      typeset({ out }) { 쓰기(out, '조판'); },
      bakeImage({ workDir, name }) { const f = path.join(workDir, '판', `${name}_000000.png`); 쓰기(f, 'png'); return f; },
      fitImage({ out }) { 쓰기(out, 'jpg'); return { safeOk: true, scale: 1, yOff: 0, dx: 0 }; },
    };
    const opts = { dir, key: 'MX', word: '계세요', romanized: 'Gyeseyo', tmp: path.join(root, '작업'), assetRoot, execute: true };
    assert.throws(() => 인사.buildGreeting(opts, { ...base, measureVoice: () => ({ sec: 0.93, topHz: 500, glitchPct: null, glitchError: '목소리엉킴.py가 종료 1로 끝났다' }) }),
      /통과한 목소리 후보가 없다.*MX_1031 엉킴 측정 실패/);
    assert.ok(!fs.existsSync(path.join(dir, 'remotion', 'public', 'greet')));
    const r2 = 인사.buildGreeting(opts, { ...base, measureVoice: (wav) => (path.basename(wav) === 'MX_1035.wav' ? { sec: 1.1, topHz: 500, glitchPct: 0 } : { sec: 0.93, topHz: 500, glitchPct: null }) });
    assert.equal(r2.voice.chosen.id, 'MX_1035');
    assert.equal(fs.readFileSync(path.join(dir, 'remotion', 'public', 'greet', 'MX.wav'), 'utf8'), 'wav-1035');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('--점검 버린 편(CB3) — 준비.json 상태가 「버림…」인 편은 대상이 아니라 제작 명령을 내지 않는다', () => {
  const root = 임시('인사버림-');
  try {
    편만들기(root, 'LAB_산_mn_20261201');
    const 버린 = 편만들기(root, 'LAB_버린_mn_20261202', { 돌림: null });
    쓰기(path.join(버린, '게시', '준비.json'), { 상태: '버림(중복)', 돌림: { 형식: '이야기' } });
    const 원장 = path.join(root, 'sns-계정.json');
    쓰기(원장, { accounts: { 'lab-mx-youtube': 활성계정('MX') } });
    const r = 인사.점검({ 폴더: root, 원장, greetRoot: path.join(root, '인사카드') });
    assert.equal(r.pieces, 1);
    assert.deepEqual(r.items.map((x) => x.piece), ['LAB_산_mn_20261201']);
    const cli = spawnSync(process.execPath, [TOOL, '--점검', '--폴더', root, '--원장', 원장, '--자산', path.join(root, '인사카드')], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    assert.doesNotMatch(cli.stdout, /LAB_버린/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildGreeting --실행 옛 목소리(CB5) — 임시 음성 폴더에 다른 낱말로 구운 옛 .wav가 남아 있어도 고르지 않는다', () => {
  const root = 임시('인사옛소리-');
  try {
    const assetRoot = 자산만들기(root);
    const dir = 편만들기(root, 'LAB_계세요_mn_20261122');
    const tmp = path.join(root, '작업');
    const vo = path.join(tmp, '음성', 'vo');
    for (const seed of 인사.VOICE_SEEDS) {
      쓰기(path.join(vo, `MX_${seed}.wav`), `옛-${seed}`);
      쓰기(path.join(vo, `MX_${seed}.json`), { text: '잔, 멕시코!' });
    }
    쓰기(path.join(vo, 'AU_1031.wav'), '다른 키');
    const deps = {
      // 이번 굽기는 1035만 냈다(나머지 셋은 캐시 없음 · 실패로 빠짐) — 옛 1031 · 1033 · 1037이 남아 있으면 더 짧아 뽑혔다
      bakeVoice({ outDir }) { assert.equal(outDir, vo); 쓰기(path.join(outDir, 'MX_1035.wav'), '새-1035'); },
      measureVoice: (wav) => (fs.readFileSync(wav, 'utf8').startsWith('옛') ? { sec: 0.5, topHz: 400, glitchPct: 0 } : { sec: 1, topHz: 400, glitchPct: 0 }),
      typeset({ out }) { 쓰기(out, '조판'); },
      bakeImage({ workDir, name }) { const f = path.join(workDir, '판', `${name}_000000.png`); 쓰기(f, 'png'); return f; },
      fitImage({ out }) { 쓰기(out, 'jpg'); return { safeOk: true, scale: 1, yOff: 0, dx: 0 }; },
    };
    const r = 인사.buildGreeting({ dir, key: 'MX', word: '계세요', romanized: 'Gyeseyo', tmp, assetRoot, execute: true }, deps);
    assert.equal(r.voice.chosen.id, 'MX_1035');
    assert.deepEqual(r.voice.candidates.filter((c) => !c.exists).map((c) => c.id), ['MX_1031', 'MX_1033', 'MX_1037']);
    assert.equal(fs.readFileSync(path.join(dir, 'remotion', 'public', 'greet', 'MX.wav'), 'utf8'), '새-1035');
    assert.deepEqual(fs.readdirSync(vo).sort(), ['AU_1031.wav', 'MX_1035.wav'], '이 키의 옛 줄만 지우고 다른 키 파일은 둔다');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('pop.wav만 빠짐(GB9) — runtimeReady는 거짓, 점검은 다시 굽지 않고 정본 복사를, 판본할일은 「인사카드없음」 · 빠진인사파일 [pop.wav]를 낸다', () => {
  const root = 임시('인사팝-');
  try {
    const piece = 'LAB_팝_mn_20261201';
    const dir = 편만들기(root, piece, { files: ['MX.jpg', 'MX.wav'], mx: 다찬MX });
    const greetRoot = path.join(root, '인사카드');
    const g = 인사.inspectGreeting(dir, 'MX', { greetRoot });
    assert.deepEqual([g.artReady, g.runtimeReady, g.ready], [true, false, false]);
    assert.deepEqual(g.missingFiles, ['pop.wav']);

    const 원장 = path.join(root, 'sns-계정.json');
    쓰기(원장, { accounts: { 'lab-mx-youtube': 활성계정('MX') } });
    const it = 인사.점검({ 폴더: root, 원장, greetRoot }).items[0];
    assert.equal(it.command, null, '그림 · 목소리가 있으면 다시 굽지 않는다');
    assert.match(it.fix, /^pop\.wav를 \S*인사카드\/정본\/pop\.wav에서 \S*LAB_팝_mn_20261201\/remotion\/public\/greet\/로 복사$/);

    const { 할일 } = require('../tools/판본할일.js');
    const out = 할일({
      표: { versions: { [piece]: { MX: { ready: false, why: '뜻 검수 전' } } }, cells: [{ account: 'lab-mx-youtube', format: '이야기', time: '2026-12-04T13:00:00-06:00', original: null, whyCode: 'version', why: 'MX 판본이 아직 못 듦' }] },
      원장: { accounts: { 'lab-mx-youtube': { countryCode: 'MX', language: 'es-MX' } } },
      원본들: new Map([[piece, { 형식: '이야기', 쓸날: '2026-12-01', 멈춤: false, 예비: false }]]),
      폴더: root,
      인사점검: (d, k) => 인사.inspectGreeting(d, k, { greetRoot }), // 저장소 인사카드/편별을 재지 않는다
    });
    assert.equal(out.줄.length, 1);
    assert.equal(out.줄[0].인사카드없음, true);
    assert.deepEqual(out.줄[0].빠진인사파일, ['pop.wav']);
    assert.match(out.줄[0].다음, /^인사 카드 없음 → pop\.wav를 \S+에서 \S+\/로 복사\(그림 · 목소리는 있다 — 다시 굽지 않는다\) 뒤 확인부터/);
    assert.doesNotMatch(out.줄[0].다음, /인사카드자동\.js --편/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// 12-05 — 12-03부터 LAB 편 폴더의 새 jpg · wav는 git 밖이라 공용 작업본에만 있다. 회차 사본에서 돈 --점검 · 판본할일이 그 카드를 「없음」으로 보고
// 다시 구우라고 했다. 공용 작업본(.git 폴더)과 회차 사본(.git 파일 → worktrees/<이름> → commondir) 모양만 만든다 — git은 부르지 않는다.
test('회차 사본(12-05) — 그림 · 목소리 · pop.wav · 편별 보관이 공용 작업본 같은 자리에만 있어도 다 갖춘 카드로 보고, 공용에도 없는 파일만 짚는다', () => {
  const 방 = 임시('인사사본-');
  try {
    const 공용 = path.join(방, '공용');
    const 사본 = path.join(방, '사본');
    쓰기(path.join(공용, '.git', 'worktrees', '회차', 'commondir'), '../..\n');
    쓰기(path.join(사본, '.git'), `gitdir: ${path.join(공용, '.git', 'worktrees', '회차')}\n`);
    const 마케팅 = (뿌리) => path.join(뿌리, 'docs', '마케팅');
    const piece = 'LAB_사본_mn_20261205';
    const VN = { hello: 'Jan,', helloName: '베트남!', helloRead: 'be-teu-nam', helloVo: '잔, 베트남!', helloSec: 1.1, _원문: { hello: '잔(컵) — 이 편의 낱말' } };
    // git에 든 것(Greeting.tsx · 판본 글 · 준비.json)은 두 쪽에, git 밖 그림 · 소리와 편별 보관은 공용에만
    편만들기(마케팅(공용), piece, { files: ['VN.jpg', 'VN.wav', 'pop.wav'] });
    const dir = 편만들기(마케팅(사본), piece);
    for (const 뿌리 of [공용, 사본]) 쓰기(path.join(마케팅(뿌리), piece, 'remotion', 'src', 'film', '판본', 'VN.json'), VN);
    const greetRoot = (뿌리) => path.join(마케팅(뿌리), 'LAB_하루두편_설계_20261110', '인사카드');
    쓰기(path.join(greetRoot(공용), '편별', '사본', 'VN.jpg'), 'j');
    쓰기(path.join(greetRoot(공용), '편별', '사본', 'VN.wav'), 'w');

    // 지나가야 할 경우 — 사본에서 봐도 다 갖췄다
    const g = 인사.inspectGreeting(dir, 'VN', { greetRoot: greetRoot(사본) });
    assert.deepEqual([g.artReady, g.runtimeReady, g.ready, g.archiveReady], [true, true, true, true]);
    assert.deepEqual(g.missingFiles, []);
    assert.ok(!fs.existsSync(path.join(dir, 'remotion', 'public', 'greet')), '점검은 사본에 아무것도 쓰지 않는다');
    const 원장 = path.join(방, 'sns-계정.json');
    쓰기(원장, { accounts: { 'lab-vn-youtube': 활성계정('VN') } });
    const r = 인사.점검({ 폴더: 마케팅(사본), 원장, greetRoot: greetRoot(사본) });
    assert.deepEqual([r.ready, r.missing], [1, 0]);
    assert.equal(r.items[0].command, null, '공용 작업본에 이미 구운 카드를 다시 굽게 하지 않는다');

    // 걸려야 할 경우 — 공용 작업본에도 목소리가 없으면 그것만 짚고 굽는 명령을 낸다
    fs.rmSync(path.join(마케팅(공용), piece, 'remotion', 'public', 'greet', 'VN.wav'));
    const 빠짐 = 인사.inspectGreeting(dir, 'VN', { greetRoot: greetRoot(사본) });
    assert.deepEqual([빠짐.artReady, 빠짐.runtimeReady], [false, false]);
    assert.deepEqual(빠짐.missingFiles, ['VN.wav']);
    const r2 = 인사.점검({ 폴더: 마케팅(사본), 원장, greetRoot: greetRoot(사본) });
    assert.match(r2.items[0].command, /^node tools\/인사카드자동\.js --편 \S*LAB_사본_mn_20261205 --키 VN --말 "잔" --로마자 "Jan" --실행$/);
    // 공용 작업본 자체에서 보면 전과 같다(사본을 보지 않는다)
    assert.deepEqual(인사.inspectGreeting(path.join(마케팅(공용), piece), 'VN', { greetRoot: greetRoot(공용) }).missingFiles, ['VN.wav']);
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

// ── 12-03 교차 검수(lab-quality4) GA17 · CA9: 조판.py 글리프 검사 ──
test('GA17 · CA9: 조판.py — 줄 가운데 「¡」(Hola, ¡amigo!)는 SUIT로 두부를 찍지 않고 InterTight로, 데바나가리(नमस्ते)는 fontTools가 있든 없든 멈춘다', () => {
  const 조판 = path.join(REPO, 'docs', '마케팅', 'LAB_하루두편_설계_20261110', '인사카드', '조판.py');
  const root = 임시('인사조판글리프-');
  // fontTools를 못 부르는 판 — PYTHONPATH 앞에 ImportError를 내는 가짜 fontTools를 둔다
  const 막힘 = path.join(root, '막힘');
  쓰기(path.join(막힘, 'fontTools', '__init__.py'), 'raise ImportError("시험: fontTools 없음")\n');
  try {
    for (const [판, env] of [['fontTools 있음', process.env], ['fontTools 없음', { ...process.env, PYTHONPATH: 막힘 + path.delimiter + (process.env.PYTHONPATH || '') }]]) {
      const 찍기 = (name, lines) => spawnSync(PY, ['-X', 'utf8', 조판, path.join(root, `${name}.jpg`), ...lines], { encoding: 'utf8', env });
      const 글꼴 = (r) => (String(r.stdout).match(/글꼴 \[(.+)\]/) || [])[1] || '';
      // 맨 앞 「¡」 하나는 뒤집은 「!」 — SUIT 그대로
      const mx = 찍기(`MX_${판}`, ['¡Hola', '멕시코!', 'mek-si-ko']);
      assert.equal(mx.status, 0, `${판} ${mx.stderr}`);
      assert.match(글꼴(mx), /^'SUIT-ExtraBold\.otf'/, 판);
      // 줄 가운데 「¡」는 SUIT에 없다 — InterTight로 넘긴다(두부 대신)
      const 가운데 = 찍기(`ES_${판}`, ['Hola, ¡amigo!', '스페인!', 'seu-pe-in']);
      assert.equal(가운데.status, 0, `${판} ${가운데.stderr}`);
      assert.match(글꼴(가운데), /^'InterTight-Bold\.ttf'/, `${판}: 줄 가운데 ¡는 SUIT로 찍지 않는다`);
      // 데바나가리 · 태국어는 InterTight에도 없다 — 멈춘다(jpg를 만들지 않는다). 키릴은 InterTight cmap에 있어 fontTools가 있으면 찍고,
      // fontTools가 없으면 허용 라틴 범위 밖이라 멈춘다(CA9 — 모르면 멈추는 쪽)
      const 멈출줄 = [['NP', 'नमस्ते'], ['TH', 'สวัสดี'], ...(판 === 'fontTools 없음' ? [['RU', 'Привет'], ['KO', '안녕é']] : [])];
      for (const [name, 첫줄] of 멈출줄) {
        const r = 찍기(`${name}_${판}`, [첫줄, '네팔!', 'ne-pal']);
        assert.notEqual(r.status, 0, `${판} ${name}`);
        assert.match(r.stderr, /글꼴에 없는 글자가 있다/, `${판} ${name}`);
        assert.ok(!fs.existsSync(path.join(root, `${name}_${판}.jpg`)), `${판} ${name}`);
      }
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── 12-03 교차 검수(lab-quality4) CA7 · GA15 · CA8 · GA14 · GA16: Remotion 본보기 안전선 ──
// esbuild로 tsx를 묶고 react · remotion · 글자 폭 재기를 흉내로 바꿔 끼워 실제 배치 셈을 돌린다(글자 폭: 한글 1em, 라틴 0.55em)
const 본보기뿌리 = path.join(REPO, 'docs', '마케팅', 'LAB_하루두편_설계_20261110');
const 흉내 = {
  react: 'module.exports = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }), Fragment: "frag" };',
  remotion: 'const g = () => globalThis.__본보기; module.exports = { useCurrentFrame: () => g().frame, useVideoConfig: () => g().cfg, interpolate: (x, i, o) => o[o.length - 1], Easing: { out: (f) => f, back: () => (t) => t }, spring: () => 1, random: () => 0.5 };',
  '@remotion/layout-utils': 'module.exports = { measureText: ({ text, fontSize }) => ({ width: [...String(text)].reduce((s, c) => s + (c.charCodeAt(0) > 0x1100 ? 1 : 0.55) * fontSize, 0), height: fontSize }) };',
  '../lib/fonts': 'module.exports = { EN: "Inter Tight", KO: "SUIT" };',
};
const 글폭흉내 = (text, size) => [...String(text)].reduce((s, c) => s + (c.charCodeAt(0) > 0x1100 ? 1 : 0.55) * size, 0);
function loadEsbuild() {
  try { return require('esbuild'); } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e;
    const common = require('node:child_process').execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: REPO, encoding: 'utf8' }).trim();
    const mainRoot = path.resolve(REPO, common, '..');
    return require(path.join(mainRoot, 'node_modules', 'esbuild'));
  }
}
async function 본보기(상대, 이름) {
  const esbuild = loadEsbuild();
  const r = await esbuild.build({
    entryPoints: [path.join(본보기뿌리, 상대)], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'transform', logLevel: 'silent',
    plugins: [{ name: '흉내', setup(b) {
      b.onResolve({ filter: /^(react|remotion|@remotion\/layout-utils|\.\.\/lib\/fonts)$/ }, (a) => ({ path: a.path, namespace: '흉내' }));
      b.onLoad({ filter: /.*/, namespace: '흉내' }, (a) => ({ contents: 흉내[a.path], loader: 'js' }));
    } }],
  });
  const m = { exports: {} };
  new Function('module', 'exports', 'require', r.outputFiles[0].text)(m, m.exports, require);
  return m.exports[이름];
}
const 판 = (width, height) => { globalThis.__본보기 = { frame: 60, cfg: { width, height, fps: 30 } }; };

test('CA7 · GA15: 말풍선 — 세로는 폭/1080 비율 65~920px, 가로는 SMPTE 90% 안전선 안. 긴 한글 줄은 최소 42px까지 줄고 몸 폭은 안전선 폭을 넘지 않는다', async () => {
  const 말풍선 = await 본보기('본보기_말풍선_20261126/말풍선.tsx', '말풍선');
  const 그림 = (w) => 말풍선({ w: { at: 0, to: 5, 표정먼저: 0, y: 1200, ...w } });
  const 안 = (el, 왼, 오른, 글) => {
    const { left, width } = el.props.style;
    assert.ok(left >= 왼 - 0.5, `${글}: left ${left} ≥ ${왼}`);
    assert.ok(left + width <= 오른 + 0.5, `${글}: 오른끝 ${left + width} ≤ ${오른}`);
  };
  const 한글크기 = (el) => el.children[1].children[0][0].props.style.fontSize;
  // 세로 1080 — 열여섯 자 한글 줄(86px이면 1376px)은 줄여 820 안에 든다
  판(1080, 1920);
  let el = 그림({ ko: ['아주아주긴한글줄이에요정말로깁니다'], mean: 'Hello', x: 900, 꼬리x: 900 });
  안(el, 65, 920, '세로 긴 한글');
  assert.ok(한글크기(el) < 86 && 한글크기(el) >= 42, `한글 크기 ${한글크기(el)}`);
  // 마흔 자 한글 줄 — 42px에서도 넘으면 몸 폭을 안전선 폭(855)으로 묶는다
  el = 그림({ ko: ['가'.repeat(40)], mean: 'Hello', x: 540, 꼬리x: 540 });
  assert.equal(한글크기(el), 42);
  assert.ok(el.props.style.width <= 855, `몸 폭 ${el.props.style.width}`);
  안(el, 65, 920, '세로 아주 긴 한글');
  // 세로 720 판 — 비율 안전선 43~613
  판(720, 1280);
  el = 그림({ ko: ['안녕하세요'], mean: 'A very long translated meaning line here', x: 700, 꼬리x: 700 });
  안(el, 43, 613, '세로 720');
  // 가로 1920 — SMPTE 90%(96~1824). 오른쪽 끝(x 1900)에 둬도 안으로 민다
  판(1920, 1080);
  el = 그림({ ko: ['안녕하세요'], mean: 'Hello there, nice to meet you all today', x: 1900, 꼬리x: 1900 });
  안(el, 96, 1824, '가로');
  el = 그림({ ko: ['안녕하세요'], mean: 'Hello', x: 10, 꼬리x: 10 });
  안(el, 96, 1824, '가로 왼쪽');
});

test('CA8 · GA14: 튀는글자 — 실제 그린 폭으로 가운데 x를 안전선 안에 묶는다(x 540에 800px 뜻 줄이 와도 오른끝 920 안)', async () => {
  const 튀는글자 = await 본보기('본보기_글씨_20261125/튀는글자.tsx', '튀는글자');
  const 그림 = (w) => 튀는글자({ w: { at: 0, to: 5, 표정먼저: 0, y: 1400, 감정: '담담', ko: ['안녕'], ...w } });
  판(1080, 1920);
  const 뜻 = 'abcdefghijklmnopqrstuvwxyz0'; // 54px에서 802px + 테두리 22px
  const 뜻폭 = 글폭흉내(뜻, 54) + 54 * 0.4;
  assert.ok(뜻폭 > 800 && 뜻폭 <= 840);
  let el = 그림({ mean: 뜻, x: 540 });
  const cx = el.props.style.left;
  assert.ok(cx + 뜻폭 / 2 <= 920 + 1e-6, `오른끝 ${cx + 뜻폭 / 2} ≤ 920`);
  assert.ok(cx - 뜻폭 / 2 >= 65 - 1e-6, `왼끝 ${cx - 뜻폭 / 2} ≥ 65`);
  assert.ok(Math.abs(cx - (920 - 뜻폭 / 2)) < 1e-6, '오른쪽 안전선에 붙인다');
  // 왼쪽으로 치우친 x도 안으로
  el = 그림({ mean: 뜻, x: 100 });
  assert.ok(el.props.style.left - 뜻폭 / 2 >= 65 - 1e-6);
  // 좁은 덩어리는 적은 x 그대로
  el = 그림({ mean: 'Hi', x: 540 });
  assert.equal(el.props.style.left, 540);
  // 가로 1920 — 폭의 5%~95%(96~1824)
  판(1920, 1080);
  el = 그림({ mean: 뜻, x: 1900 });
  assert.ok(el.props.style.left + 뜻폭 / 2 <= 1824 + 1e-6, `가로 오른끝 ${el.props.style.left + 뜻폭 / 2}`);
});

test('GA16: 코믹자막 — 48px에서도 넘는 긴 외국어 줄은 허용폭(maxWidth) 안에서 줄을 바꾼다', async () => {
  const 코믹자막 = await 본보기('본보기_자막_20261203/코믹자막.tsx', '코믹자막');
  판(1080, 1920);
  const el = 코믹자막({ w: { at: 0, to: 5, 표정먼저: 0, 줄: ['Đây là một câu tiếng Việt rất dài không thể nằm gọn trong một dòng duy nhất được đâu'] } });
  const 줄 = el.children[0][0].props.style;
  // 12-04 r2: 48px에서 세 줄로 접히는 한 줄 자막은 두 줄에 들 때까지 28px 쪽으로 더 줄인다
  assert.ok(줄.fontSize < 48 && 줄.fontSize >= 28, `크기 ${줄.fontSize}`);
  assert.ok(Math.ceil((글폭흉내(el.children[0][0].children[0][0].children[0], 줄.fontSize) * 1.04) / 840) <= 2, '접힌 줄이 두 줄 이하');
  assert.equal(줄.WebkitLineClamp, 2);
  assert.equal(줄.whiteSpace, 'pre-wrap');
  assert.equal(줄.wordBreak, 'keep-all');
  assert.equal(줄.overflowWrap, 'break-word');
  assert.equal(줄.maxWidth, 840);
  assert.ok(el.props.style.left + 줄.maxWidth <= 920 + 15, '허용폭이 안전선 띠 안이다');
  assert.ok(줄.maxWidth <= el.props.style.width);
});

// ── 12-04 r2 교차 검수: 조판 NFC · 오키나, 본보기 세 개의 마지막 줄 폭 · 접힘 높이 · 두 줄 상한 ──
test('r2: 조판.py — 풀어 쓴 「Xin cha\\u0300o」는 NFC로 모아 「Xin chào」와 같게 찍고, 우즈베크어 오키나 ʻ · ʼ는 fontTools가 없어도 InterTight로 찍는다', () => {
  const 조판 = path.join(REPO, 'docs', '마케팅', 'LAB_하루두편_설계_20261110', '인사카드', '조판.py');
  const root = 임시('인사조판NFC-');
  const 막힘 = path.join(root, '막힘');
  쓰기(path.join(막힘, 'fontTools', '__init__.py'), 'raise ImportError("시험: fontTools 없음")\n');
  try {
    for (const [판, env] of [['fontTools 있음', process.env], ['fontTools 없음', { ...process.env, PYTHONPATH: 막힘 + path.delimiter + (process.env.PYTHONPATH || '') }]]) {
      const 찍기 = (name, lines) => spawnSync(PY, ['-X', 'utf8', 조판, path.join(root, `${name}.jpg`), ...lines], { encoding: 'utf8', env });
      const 결과 = (r) => String(r.stdout).replace(/^.*?\.jpg /, '');
      const 모음 = 찍기(`VN모음_${판}`, ['Xin chào', '베트남!', 'be-teu-nam']);
      const 풀음 = 찍기(`VN풀음_${판}`, ['Xin chào', '베트남!', 'be-teu-nam']);
      assert.equal(모음.status, 0, `${판} ${모음.stderr}`);
      assert.equal(풀음.status, 0, `${판} ${풀음.stderr}`);
      assert.equal(결과(풀음), 결과(모음), `${판}: NFC로 모아 같은 폭 · 크기 · 글꼴`);
      assert.match(결과(풀음), /'InterTight-Bold\.ttf'/);
      for (const [name, 첫줄] of [['UZ오키나', 'Oʻzbekiston'], ['UZ아포', 'Salomʼ']]) {
        const r = 찍기(`${name}_${판}`, [첫줄, '우즈베키스탄!', 'u-jeu-be-ki-seu-tan']);
        assert.equal(r.status, 0, `${판} ${name} ${r.stderr}`);
        assert.match(결과(r), /글꼴 \['InterTight-Bold\.ttf'/, `${판} ${name}`);
      }
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('r2 CA8 · GA14: 튀는글자 — 두 줄 한글의 마지막 줄은 그릴 때처럼 1.15배로 재서 줄이고, 읽기 · 뜻 줄은 가로안전폭 안에서 접힌다', async () => {
  const 튀는글자 = await 본보기('본보기_글씨_20261125/튀는글자.tsx', '튀는글자');
  판(1080, 1920);
  const 둘째 = '가나다라마바사아'; // 118px × 1.15 = 136 → 여덟 자 1088px + 테두리 — 1.15배로 재야 840 안에 든다
  const el = 튀는글자({ w: { at: 0, to: 5, 표정먼저: 0, y: 1400, 감정: '담담', ko: ['가나다', 둘째], mean: 'Hi', x: 540 } });
  const 끝줄크기 = el.children[0][1].children[0][0].props.size;
  assert.ok(글폭흉내(둘째, 끝줄크기) + 끝줄크기 * 0.14 <= 840 + 1e-6, `마지막 줄 ${글폭흉내(둘째, 끝줄크기) + 끝줄크기 * 0.14} ≤ 840`);
  // 아주 긴 뜻 · 읽기 줄 — 최소 크기에서도 넘으면 840 안에서 접는다(덩어리 가운데도 안전선 안)
  const 긴 = 'a'.repeat(80);
  const 긴판 = 튀는글자({ w: { at: 0, to: 5, 표정먼저: 0, y: 1400, 감정: '담담', ko: ['안녕'], read: 긴, mean: 긴, x: 900 } });
  const [읽기, 뜻] = 긴판.children[1].children;
  for (const [이름, 줄] of [['읽기', 읽기], ['뜻', 뜻]]) {
    assert.equal(줄.props.style.maxWidth, 840, 이름);
    assert.equal(줄.props.style.whiteSpace, 'pre-wrap', 이름);
    assert.equal(줄.props.style.overflowWrap, 'anywhere', 이름);
  }
  assert.equal(뜻.props.style.fontSize, 34);
  assert.equal(읽기.props.style.fontSize, 30);
  const cx = 긴판.props.style.left;
  assert.ok(cx - 420 >= 65 - 1e-6 && cx + 420 <= 920 + 1e-6, `가운데 ${cx}`);
});

test('r2 GA15: 말풍선 — 몸 폭은 최대폭 안, 최소 크기에서 여러 줄로 접히면 그만큼 몸 높이를 키운다', async () => {
  const 말풍선 = await 본보기('본보기_말풍선_20261126/말풍선.tsx', '말풍선');
  판(1080, 1920);
  const 그림 = (w) => 말풍선({ w: { at: 0, to: 5, 표정먼저: 0, y: 1500, x: 540, 꼬리x: 540, ...w } });
  // 마흔 자 한글(42px 1680px)과 긴 뜻 줄(34px)이 몸 안에서 여러 줄로 접힌다
  const 뜻 = 'This is a very long translated meaning line that will need to wrap inside the bubble body for sure';
  const el = 그림({ ko: ['가'.repeat(40)], mean: 뜻 });
  const W = el.props.style.width;
  const H = el.props.style.height - 40;
  assert.ok(W <= 820, `몸 폭 ${W} ≤ 최대폭 820`);
  const 줄폭 = W - 72;
  const 한글줄 = Math.ceil((글폭흉내('가'.repeat(40), 42) * 1.08) / 줄폭);
  const 뜻줄 = Math.ceil((글폭흉내(뜻, 34) * 1.08) / 줄폭);
  assert.ok(한글줄 >= 2 && 뜻줄 >= 2, `접힘 ${한글줄} · ${뜻줄}`);
  assert.ok(H >= 한글줄 * 42 * 1.12 + 뜻줄 * 34 * 1.18 + 34 - 1, `몸 높이 ${H}`);
  // 최대폭을 작게 적으면 그 안
  assert.ok(그림({ ko: ['가'.repeat(40)], mean: 'Hi', 최대폭: 600 }).props.style.width <= 600);
  // 접히지 않는 짧은 말은 예전 높이 그대로(한 줄씩)
  const 짧은 = 그림({ ko: ['안녕'], mean: 'Hi' });
  assert.equal(짧은.props.style.height - 40, Math.ceil(86 * 1.12 + 52 * 1.18 + 34));
  assert.equal(짧은.props.style.width, Math.ceil(글폭흉내('안녕', 86) * 1.08) + 72);
});

test('r2 GPT 신규 P2: 코믹자막 — 두 줄 자막은 접힌 줄을 더해 두 줄 이하가 될 때까지 28px까지 줄이고, 줄마다 한 줄로 자른다', async () => {
  const 코믹자막 = await 본보기('본보기_자막_20261203/코믹자막.tsx', '코믹자막');
  판(1080, 1920);
  const 그림 = (줄) => 코믹자막({ w: { at: 0, to: 5, 표정먼저: 0, 줄 } });
  // 마흔 자 라틴 두 줄 — 48px에서 줄마다 두 줄(넷)로 접히니 한 줄씩 들 때까지 줄인다
  const 중간 = 'a'.repeat(40);
  let el = 그림([중간, 중간]);
  let s = el.children[0][0].props.style;
  assert.ok(s.fontSize < 48 && s.fontSize >= 28, `크기 ${s.fontSize}`);
  assert.ok(Math.ceil((글폭흉내(중간, s.fontSize) * 1.04) / 840) === 1, '줄마다 한 줄');
  // 예순 자 두 줄 — 28px에서도 넘으면 28px에서 멈추고 줄마다 한 줄로 자른다(보이는 줄 모두 둘)
  el = 그림(['b'.repeat(60), 'c'.repeat(60)]);
  for (const 줄 of el.children[0]) {
    s = 줄.props.style;
    assert.equal(s.fontSize, 28);
    assert.equal(s.display, '-webkit-box');
    assert.equal(s.WebkitBoxOrient, 'vertical');
    assert.equal(s.WebkitLineClamp, 1);
    assert.equal(s.overflow, 'hidden');
  }
  // 짧은 두 줄은 기본 68px 그대로
  assert.equal(그림(['안녕하세요', '반가워요']).children[0][0].props.style.fontSize, 68);
});

// ── 12-04 r3 교차 검수(GPT 6.2 · Claude Fable 5.2): 본보기 세 개의 폭 기준 · 요청 크기 상한 · 줄바꿈 높이 · 외곽선 · 최소 하한 ──
test('r3 Claude P1 #1 · GPT P2 #3: 튀는글자 — 덩어리 폭은 max-content, 한글 줄도 가로안전폭 안에서 접히고, 요청 크기보다 커지지 않는다', async () => {
  const 튀는글자 = await 본보기('본보기_글씨_20261125/튀는글자.tsx', '튀는글자');
  판(1080, 1920);
  const 그림 = (w) => 튀는글자({ w: { at: 0, to: 5, 표정먼저: 0, y: 1400, 감정: '담담', mean: 'Hi', x: 540, ...w } });
  let el = 그림({ ko: ['안녕'] });
  assert.equal(el.props.style.width, 'max-content', '절대 위치 덩어리가 1080 − cx로 좁아지지 않는다');
  // 한글 줄 — maxWidth 840 · pre-wrap · anywhere(최소 60px에서도 넘는 긴 줄)
  el = 그림({ ko: ['가'.repeat(20)], x: 900 });
  const 한글줄 = el.children[0][0];
  assert.equal(한글줄.props.style.maxWidth, 840);
  assert.equal(한글줄.props.style.whiteSpace, 'pre-wrap');
  assert.equal(한글줄.props.style.overflowWrap, 'anywhere');
  assert.equal(한글줄.children[0][0].props.size, 60, '최소 60px');
  const cx = el.props.style.left;
  assert.ok(cx - 420 >= 65 - 1e-6 && cx + 420 <= 920 + 1e-6, `접힌 한글 덩어리 가운데 ${cx}`);
  // 요청 크기 40이면 긴 줄이라도 최소 60으로 키우지 않는다
  el = 그림({ ko: ['가'.repeat(30)], 크기: 40 });
  assert.equal(el.children[0][0].children[0][0].props.size, 40);
  el = 그림({ ko: ['안녕'], 크기: 40 });
  assert.equal(el.children[0][0].children[0][0].props.size, 40);
});

test('r3 GPT P2 #4 · #5 · Claude P2: 말풍선 — 요청 크기 상한 · 공백 단위 줄바꿈으로 몸 높이 · 외곽선까지 안전선 안', async () => {
  const 말풍선 = await 본보기('본보기_말풍선_20261126/말풍선.tsx', '말풍선');
  판(1080, 1920);
  const 그림 = (w) => 말풍선({ w: { at: 0, to: 5, 표정먼저: 0, y: 1500, x: 540, 꼬리x: 540, ...w } });
  // 요청 크기보다 커지지 않는다 — 긴 한글 30px · 긴 뜻 20px은 최소(42 · 34)로 키우지 않는다
  let el = 그림({ ko: ['가'.repeat(40)], 크기: 30, mean: 'x'.repeat(200), 뜻크기: 20 });
  assert.equal(el.children[1].children[0][0].props.style.fontSize, 30);
  assert.equal(el.children[1].children[2][0].props.style.fontSize, 20);
  // 라틴 문장 — 낱말이 줄 끝에 남긴 빈자리까지 세는 탐욕적 줄바꿈으로 높이를 잡는다(전체 폭 ÷ 줄폭은 줄 수를 적게 셌다)
  const 뜻 = 'Tomorrow everyone together goes swimming beautifully, wonderful afternoons everywhere, unforgettable conversations, extraordinary friendships, breathtaking scenery throughout';
  el = 그림({ mean: 뜻 });
  const W = el.props.style.width;
  const H = el.props.style.height - 40;
  const 줄폭 = W - 72;
  const 크 = el.children[1].children[2][0].props.style.fontSize;
  const 잼 = (t) => 글폭흉내(t, 크) * 1.08;
  let 줄 = 1, 지금 = '';
  for (const 낱말 of 뜻.split(' ')) {
    const 이어 = 지금 ? `${지금} ${낱말}` : 낱말;
    if (잼(이어) <= 줄폭) { 지금 = 이어; continue; }
    줄 += 1; 지금 = 낱말;
  }
  const 나눗셈 = Math.ceil(잼(뜻) / 줄폭);
  assert.ok(줄 > 나눗셈, `탐욕 ${줄}줄 > 나눗셈 ${나눗셈}줄 — 이 문장은 옛 셈이 줄 수를 적게 센다`);
  assert.equal(H, Math.ceil(줄 * 크 * 1.18 + 34), `몸 높이 ${H} = ${줄}줄`);
  // 오른쪽 끝 x 920 · 왼쪽 끝 x 0에 붙여도 외곽선(굵기 5의 절반 → 3px)까지 안전선 65~920 안
  for (const x of [920, 1080, 0]) {
    el = 그림({ ko: ['안녕'], mean: 'Hello there', x, 꼬리x: x });
    const { left, width } = el.props.style;
    assert.ok(left - 3 >= 65 - 1e-6, `x ${x}: 외곽선 왼끝 ${left - 3}`);
    assert.ok(left + width + 3 <= 920 + 1e-6, `x ${x}: 외곽선 오른끝 ${left + width + 3}`);
  }
});

test('r3 GPT P2 #6 · Claude P2: 코믹자막 — 적은 「최소」는 절대 하한(56이면 56 아래로 안 줄고 두 줄에서 자름), 요청 크기보다 커지지 않는다', async () => {
  const 코믹자막 = await 본보기('본보기_자막_20261203/코믹자막.tsx', '코믹자막');
  판(1080, 1920);
  const 그림 = (w) => 코믹자막({ w: { at: 0, to: 5, 표정먼저: 0, ...w } });
  let el = 그림({ 줄: ['b'.repeat(60), 'c'.repeat(60)], 최소: 56 });
  for (const 줄 of el.children[0]) {
    assert.equal(줄.props.style.fontSize, 56);
    assert.equal(줄.props.style.WebkitLineClamp, 1);
    assert.equal(줄.props.style.overflow, 'hidden');
  }
  el = 그림({ 줄: ['a'.repeat(120)], 최소: 56 });
  assert.equal(el.children[0][0].props.style.fontSize, 56);
  assert.equal(el.children[0][0].props.style.WebkitLineClamp, 2);
  // 최소를 적지 않으면 예전처럼 28px까지
  assert.equal(그림({ 줄: ['b'.repeat(60), 'c'.repeat(60)] }).children[0][0].props.style.fontSize, 28);
  // 요청 크기 40 — 최소 48(기본)이나 56으로 키우지 않는다
  assert.ok(그림({ 줄: ['a'.repeat(40)], 크기: 40 }).children[0][0].props.style.fontSize <= 40);
  assert.equal(그림({ 줄: ['안녕하세요'], 크기: 40, 최소: 56 }).children[0][0].props.style.fontSize, 40);
});

// ── 12-04 r4 교차 검수(GPT 6.2 · Claude Fable 5.2): 당황 글자 여백 · 눈송이 여유 · 긴 낱말 글자 단위 접힘 · 코믹자막 탐욕적 줄바꿈 ──
test('r4 Claude P1-1: 튀는글자 「당황」 — 글자마다 붙는 오른쪽 여백(크기 × 0.05)까지 재서 줄이니 끝 글자가 접히지 않는다', async () => {
  const 튀는글자 = await 본보기('본보기_글씨_20261125/튀는글자.tsx', '튀는글자');
  판(1080, 1920);
  const ko = '가'.repeat(6); // 135px — 여백 없이 829px(840 안), 여백(6 × 6.75)을 더하면 869px
  const 그림 = (감정) => 튀는글자({ w: { at: 0, to: 5, 표정먼저: 0, y: 1400, 감정, ko: [ko], 크기: 135, mean: 'Hi', x: 540 } });
  const 크기of = (el) => el.children[0][0].children[0][0].props.size;
  assert.equal(크기of(그림('담담')), 135, '여백 없는 감정은 그대로');
  const s = 크기of(그림('당황'));
  assert.ok(s < 135, `당황 크기 ${s}`);
  assert.ok(글폭흉내(ko, s) + s * 0.14 + 6 * s * 0.05 <= 840 + 1e-6, `여백 포함 줄 폭 ${글폭흉내(ko, s) + s * 0.14 + 6 * s * 0.05} ≤ 840`);
});

test('r4 GPT P2: 튀는글자 눈송이 — x 920에 둬도 배우는 낱말 끝 글자 오른쪽의 눈송이 여유(크기 × 0.7)까지 안전선 안', async () => {
  const 튀는글자 = await 본보기('본보기_글씨_20261125/튀는글자.tsx', '튀는글자');
  판(1080, 1920);
  const w = { at: 0, to: 5, 표정먼저: 0, y: 1400, 감정: '담담', ko: ['손 시려'], key: '시려', mean: 'Cold', x: 920 };
  const 한글폭 = 글폭흉내('손 시려', 130) + 130 * 0.14;
  const 여유 = Math.round(130 * 0.7);
  const cx = 튀는글자({ w: { ...w, 그림: '눈송이' } }).props.style.left;
  assert.ok(cx + 한글폭 / 2 + 여유 <= 920 + 1e-6, `눈송이 오른끝 ${cx + 한글폭 / 2 + 여유} ≤ 920`);
  assert.ok(cx - 한글폭 / 2 >= 65 - 1e-6);
  // 그림이 없으면 예전처럼 덩어리 오른끝을 920에 붙인다
  assert.ok(Math.abs(튀는글자({ w }).props.style.left - (920 - 한글폭 / 2)) < 1e-6);
});

test('r4 GPT P2: 말풍선 래핑줄수 — 줄폭을 넘는 낱말은 한 줄에 드는 글자 수로 센다(「internationalization」 · 줄폭 60 → 두 자씩 열 줄)', async () => {
  const 래핑줄수 = await 본보기('본보기_말풍선_20261126/말풍선.tsx', '래핑줄수');
  // 흉내 글자 폭 0.55 × 40 × 1.08 = 23.76px → 줄폭 60에 두 자
  assert.equal(래핑줄수('internationalization', 40, 60, 'Courier New'), 10);
  assert.ok(Math.ceil((글폭흉내('internationalization', 40) * 1.08) / 60) < 10, '폭 비로는 적게 센다');
  // 잘린 낱말의 마지막 조각(두 자) 뒤에 짧은 낱말이 같은 줄에 붙지 못하면 한 줄 더
  assert.equal(래핑줄수('internationalization a', 40, 60, 'Courier New'), 11);
  assert.equal(래핑줄수('ab cd', 40, 60, 'Courier New'), 2);
});

test('r4 Claude P2 · GPT P2: 코믹자막 — 접힌 줄을 탐욕적 낱말 줄바꿈으로 세어, 실제 두 줄에 들 때까지 줄이니 끝 낱말이 잘리지 않는다', async () => {
  const 코믹자막 = await 본보기('본보기_자막_20261203/코믹자막.tsx', '코믹자막');
  const 래핑줄수 = await 본보기('본보기_자막_20261203/코믹자막.tsx', '래핑줄수');
  판(1080, 1920);
  // 아홉 자 낱말 여섯 + 「a」 — 48px에서 전체 폭 ÷ 840은 두 줄이지만 한 줄에 세 낱말씩이라 실제로는 「a」가 셋째 줄로 간다
  const 글 = `${Array(6).fill('abcdefghi').join(' ')} a`;
  assert.equal(Math.ceil((글폭흉내(글, 48) * 1.04) / 840), 2);
  assert.equal(래핑줄수(글, 48, 840), 3);
  const s = 코믹자막({ w: { at: 0, to: 5, 표정먼저: 0, 줄: [글] } }).children[0][0].props.style;
  assert.ok(s.fontSize < 48 && s.fontSize >= 28, `크기 ${s.fontSize}`);
  assert.ok(래핑줄수(글, s.fontSize, 840) <= 2, '실제 두 줄 안');
  assert.equal(s.WebkitLineClamp, 2);
});
// ── 12-04 몽골 2편 시범(MN) — 시범 키는 명시 호출에서만, 기존 편 일괄 점검 · 판본할일에는 들지 않는다 ─────────────────
const MN지시문 = path.join(지시문폴더, '인사_MN.txt');

test('MN 시범 키(12-04) — TRIAL_GREETING_KEYS에만 있고, 활성 인사 키(진짜 원장 · 비씨앗 MN 가상 계정)에 들지 않는다', () => {
  assert.deepEqual(인사.TRIAL_GREETING_KEYS, ['MN']);
  assert.ok(!인사.GREETING_KEYS.includes('MN'), 'GREETING_KEYS에 MN이 들면 기존 17편에 일괄 빠짐이 뜬다');
  assert.deepEqual(인사.ALL_GREETING_KEYS, [...인사.GREETING_KEYS, 'MN']);
  assert.deepEqual(인사.GREETING_INFO.MN, { name: '몽골', read: 'mong-gol', prefix: '', template: '인사_MN.txt', trial: true });
  const 진짜원장 = 읽기(path.join(REPO, 'docs', '마케팅', 'sns-계정.json'));
  assert.ok(!인사.activeGreetingKeys(진짜원장).includes('MN'), '진짜 원장');
  const 가상 = { accounts: { ...진짜원장.accounts, 'lab-mn-youtube-시험': 활성계정('MN'), 'lab-mn-tiktok-시험': 활성계정('MN', { platform: 'tiktok', rotationVersion: 'MN' }), 'lab-mx-youtube-시험': 활성계정('MX') } };
  const keys = 인사.activeGreetingKeys(가상);
  assert.ok(!keys.includes('MN'), '씨앗이 아닌 활성 몽골 계정이 있어도 MN은 빠진다');
  assert.ok(keys.includes('MX'), '정식 키는 그대로 잡힌다');
});

test('인사_MN.txt(12-04) — MX 틀과 같은 짜임, Sain uu / 몽골! / mong-gol과 아기 야크, 조판.py로 기본 장 · 편 장이 찍힌다', () => {
  const src = fs.readFileSync(MN지시문, 'utf8');
  const mx = 줄들(fs.readFileSync(진짜지시문, 'utf8'));
  const 틀 = 줄들(src);
  assert.equal(틀.length, mx.length);
  틀.forEach((l, i) => {
    assert.equal(바뀌는줄.test(l), 바뀌는줄.test(mx[i]), `${i + 1}번 줄 자리`);
    if (!바뀌는줄.test(mx[i])) assert.equal(l, mx[i], `${i + 1}번 줄은 MX 틀과 같아야 한다`);
  });
  assert.match(src, /Line 1: Sain uu — /);
  assert.ok(src.includes('Line 2: 몽골! — '));
  assert.ok(src.includes('Line 3: mong-gol — '));
  const 장난 = 틀.find((l) => l.startsWith('Action ('));
  assert.match(장난, /baby Mongolian yak/);
  assert.match(장난, /blue-and-gold Mongolian felt cap/);
  for (const 다른 of [/buffalo/, /red panda/, /camel/, /toucan/, /axolotl/]) assert.doesNotMatch(장난, 다른);
  const out = 인사.지시문짓기(src, 인사.인사글('MN', '오빠', 'Oppa'), null);
  assert.match(out, /Line 1: Oppa, — /);
  assert.equal(줄들(out).length, 틀.length);

  const 조판 = path.join(지시문폴더, '..', '조판.py');
  const root = 임시('인사조판MN-');
  try {
    for (const [name, lines] of [['MN', ['Sain uu', '몽골!', 'mong-gol']], ['MN_오빠', ['Oppa,', '몽골!', 'mong-gol']]]) {
      const file = path.join(root, `${name}.jpg`);
      const r = spawnSync(PY, ['-X', 'utf8', 조판, file, ...lines], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      const 크기 = JSON.parse(파이썬('import sys, json\nfrom PIL import Image\nprint(json.dumps(list(Image.open(sys.argv[1]).size)))\n', [file]));
      assert.deepEqual(크기, [1400, 1000], `${name} 조판 크기(조판.py 고정 1400x1000)`);
      const 넓이 = JSON.parse((String(r.stdout).match(/\.jpg (\[[\d, ]+\])/) || [])[1] || 'null');
      assert.ok(넓이 && 넓이.every((w) => w <= 1300), `${name} 줄마다 한 줄 폭 1300px 안: ${넓이}`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildGreeting MN(12-04) — 미리보기, MN.json이 없으면 그림 · 목소리만 넣고, 있으면 coverAt을 두 번 더하지 않는다', () => {
  const root = 임시('인사MN-');
  try {
    const assetRoot = 자산만들기(root);
    쓰기(path.join(assetRoot, '지시문', '인사_MN.txt'), fs.readFileSync(MN지시문, 'utf8'));
    const deps = {
      bakeVoice({ planPath, outDir }) { for (const l of 읽기(planPath).lines) 쓰기(path.join(outDir, `${l.id}.wav`), `wav-${l.seed}`); },
      measureVoice: (wav) => ({ sec: path.basename(wav) === 'MN_1033.wav' ? 0.9 : 1.1, topHz: 500, glitchPct: 0 }),
      typeset({ out }) { 쓰기(out, '조판'); },
      bakeImage({ workDir, name }) { const f = path.join(workDir, '판', `${name}_000000.png`); 쓰기(f, 'png'); return f; },
      fitImage({ out }) { 쓰기(out, 'jpg'); return { safeOk: true, scale: 1, yOff: 0, dx: 0 }; },
    };
    const 기본 = { key: 'MN', word: '오빠', romanized: 'Oppa', assetRoot };

    // 미리보기 — 파일을 쓰지 않는다
    const dir0 = 편만들기(root, 'LAB_미리_mn_20261205', { mn: { coverAt: 4.4 } });
    const p = 인사.buildGreeting({ ...기본, dir: dir0, tmp: path.join(root, '작업0') });
    assert.deepEqual(p.problems, []);
    assert.equal(p.country, '몽골');
    assert.deepEqual([p.text.hello, p.text.helloName, p.text.helloRead, p.text.helloVo], ['Oppa,', '몽골!', 'mong-gol', '오빠, 몽골!']);
    assert.ok(!fs.existsSync(path.join(dir0, 'remotion', 'public', 'greet')));

    // MN.json이 없는 새 몽골 원본 — 그림 · 목소리 · pop만 넣고 판본 글은 건너뛴다
    const dir1 = 편만들기(root, 'LAB_새몽골_mn_20261206', { mxJson: false });
    fs.rmSync(path.join(dir1, 'remotion', 'src', 'film', '판본', 'MN.json'));
    const r1 = 인사.buildGreeting({ ...기본, dir: dir1, tmp: path.join(root, '작업1'), execute: true }, deps);
    assert.equal(r1.json.updated, false);
    assert.match(r1.json.why, /MN\.json 없음/);
    for (const f of ['MN.jpg', 'MN.wav', 'pop.wav']) assert.ok(fs.existsSync(path.join(dir1, 'remotion', 'public', 'greet', f)), f);
    assert.equal(fs.readFileSync(path.join(dir1, 'remotion', 'public', 'greet', 'MN.wav'), 'utf8'), 'wav-1033');

    // MN.json이 있는 편 — coverAt 4.4 + 인사 길이, 다시 돌려도 같다
    const dir2 = 편만들기(root, 'LAB_있는몽골_mn_20261207', { mn: { coverAt: 4.4 } });
    const mnPath = path.join(dir2, 'remotion', 'src', 'film', '판본', 'MN.json');
    const r2 = 인사.buildGreeting({ ...기본, dir: dir2, tmp: path.join(root, '작업2'), execute: true }, deps);
    assert.equal(r2.voice.helloSec, 1.05);
    assert.equal(r2.json.baseCoverAt, 4.4);
    const 한번 = 읽기(mnPath);
    assert.equal(한번.coverAt, 5.45);
    assert.deepEqual([한번.hello, 한번.helloName, 한번.helloRead, 한번.helloVo, 한번.helloSec], ['Oppa,', '몽골!', 'mong-gol', '오빠, 몽골!', 1.05]);
    assert.equal(한번.lang, 'mn', '다른 칸은 그대로');
    인사.buildGreeting({ ...기본, dir: dir2, tmp: path.join(root, '작업2'), execute: true }, deps);
    assert.equal(읽기(mnPath).coverAt, 5.45, '두 번 돌려도 옛 helloSec을 빼고 더한다');

    // MN.json에 coverAt이 없으면 자기 자신으로 되돌아가지 않고 굽기 전에 멈춘다
    const dir3 = 편만들기(root, 'LAB_표지없음_mn_20261208', { mn: {} });
    const 부름 = [];
    const 막힘 = Object.fromEntries(Object.keys(deps).map((k) => [k, () => { 부름.push(k); throw new Error(k); }]));
    assert.throws(() => 인사.buildGreeting({ ...기본, dir: dir3, tmp: path.join(root, '작업3'), execute: true }, 막힘), /몽골 원본 판본 글.*coverAt이 없다/);
    assert.deepEqual(부름, []);

    // 교차 검수 P1(GPT · Claude): MN 시범 인사를 켠 뒤 coverAt이 없는 MX 판본을 만들면 MN helloSec을 빼고 원본 base(4.4)에서 센다
    const mxPath = path.join(dir2, 'remotion', 'src', 'film', '판본', 'MX.json');
    쓰기(mxPath, { lang: 'es', hello: '', helloName: '', helloRead: '', helloVo: '', helloSec: 0, _원문: {} });
    const rMx = 인사.buildGreeting({ ...기본, key: 'MX', dir: dir2, tmp: path.join(root, '작업4'), execute: true }, deps);
    assert.equal(rMx.json.baseCoverAt, 4.4, 'MN.json에 인사가 켜져 있으면 MN helloSec을 빼고 base를 잡는다');
    assert.equal(읽기(mxPath).coverAt, +(4.4 + rMx.voice.helloSec).toFixed(2), '4.4 + MX helloSec(두 번 밀리지 않는다)');

    // MN.json에 hello가 켜져 있는데 helloSec이 비어 있거나 0 이하이면 굽기 전에 멈춘다
    const dir4 = 편만들기(root, 'LAB_깨진MN_mn_20261209', { mn: { coverAt: 5.45, hello: 'Oppa,', helloSec: null }, mx: { lang: 'es', coverAt: null } });
    assert.throws(() => 인사.buildGreeting({ ...기본, key: 'MX', dir: dir4, tmp: path.join(root, '작업5'), execute: true }, 막힘), /helloSec이 없거나/);
    const dir5 = 편만들기(root, 'LAB_음수MN_mn_20261209', { mn: { coverAt: 5.45, hello: 'Oppa,', helloSec: -1.05 }, mx: { lang: 'es', coverAt: null } });
    assert.throws(() => 인사.buildGreeting({ ...기본, key: 'MX', dir: dir5, tmp: path.join(root, '작업6'), execute: true }, 막힘), /helloSec이 없거나/);
    assert.deepEqual(부름, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('--점검 MN(12-04) — --키 MN으로 부르면 짚고, 키 없는 기본 점검에는 MN이 들지 않는다', () => {
  const root = 임시('인사점검MN-');
  try {
    const dir = 편만들기(root, 'LAB_시범_mn_20261205', { files: ['MX.jpg', 'MX.wav', 'pop.wav'], mx: 다찬MX });
    const 원장 = path.join(root, 'sns-계정.json');
    쓰기(원장, { accounts: { 'lab-mx-youtube': 활성계정('MX'), 'lab-mn-youtube': 활성계정('MN') } });
    const greetRoot = path.join(root, '인사카드');

    const 기본 = 인사.점검({ 폴더: root, 원장, greetRoot });
    assert.deepEqual(기본.activeKeys, ['MX']);
    assert.deepEqual(기본.keys, ['MX']);
    assert.ok(기본.items.every((x) => x.key !== 'MN'), '기본 점검에 MN 줄이 없다');

    const mn = 인사.점검({ 편: dir, 키: ['mn'], 원장, greetRoot });
    assert.deepEqual(mn.keys, ['MN']);
    assert.equal(mn.items.length, 1);
    assert.equal(mn.items[0].key, 'MN');
    assert.equal(mn.items[0].ready, false);
    assert.match(mn.items[0].command, /--키 MN/);
    assert.throws(() => 인사.점검({ 편: dir, 키: ['XX'], 원장, greetRoot }), /인사 키가 아니다: XX\(.*MN\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
