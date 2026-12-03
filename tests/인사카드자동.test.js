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
      'lab-br-youtube': 활성계정('BR'),
      'lab-instagram': 활성계정('MN', { rotationSeed: true }),
      'synk-mx': { brand: 'SYNK', status: 'active', countryCode: 'AU' },
    },
  };
  assert.deepEqual(인사.activeGreetingKeys(원장), ['MX']);
  assert.deepEqual(인사.activeGreetingKeys(원장.accounts), ['MX'], 'accounts 묶음만 줘도 된다');
  assert.deepEqual(인사.GREETING_KEYS, ['AU', 'CA', 'NZ', 'US', 'MX', 'PY']);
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
    assert.throws(() => 인사.buildGreeting({ dir, key: 'BR', word: '잔', romanized: 'Jan' }), /인사 키가 아니다/);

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
