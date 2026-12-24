'use strict';
// 관문 본보기 창고(tools/관문본보기.js) — 장 docs/오리진/판/261205-ALL-video-gate-hear-and-compare.md 「시험 계획」의 관문본보기 창고 갈래(더하기 · 점검 · 뽑기)와
// 마감귀가 쓰는 고르기 · 편표식 · 창고자리. 창고는 늘 이 시험이 만든 임시 폴더다(실제 창고 %LOCALAPPDATA%\synk\관문본보기, 회고 자료, 편 폴더는 열지 않는다).
// 그림은 이 시험이 지은 작은 단색 png, 소리는 지은 사인파 wav, 영상은 ffmpeg lavfi로 지은 2초짜리다. 바깥 모델은 부르지 않는다.
// 뽑기와 영상 · 소리 더하기는 ffmpeg가 있어야 돈다(없으면 건너뛴다. CI의 syntax-check와 wide-tests는 ffmpeg를 깐다).
// 뽑기가 뜬 장은 단색이라 첫 화소의 색으로 어느 원본에서 왔는지 가린다(열쇠와 실제 파일이 맞는지 본다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { 공용임시 } = require('../tools/lib/공용임시.js');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

// 인자를 빠뜨린 호출도 실제 창고에 닿지 않게, 도구를 불러오기 전에 환경 변수를 임시 폴더로 세운다(자식 프로세스도 물려받는다)
const 바깥 = fs.mkdtempSync(path.join(os.tmpdir(), '관문창고-시험-'));   // 이름에 「본보기」를 넣지 않는다(새는 낱말 검사에 걸린다)
const 옛환경 = process.env.SYNK_관문본보기;
process.env.SYNK_관문본보기 = path.join(바깥, '환경창고');
const 본보기 = require('../tools/관문본보기.js');

const 도구 = path.join(__dirname, '..', 'tools', '관문본보기.js');
test.after(() => {
  if (옛환경 === undefined) delete process.env.SYNK_관문본보기; else process.env.SYNK_관문본보기 = 옛환경;
  fs.rmSync(바깥, { recursive: true, force: true });
});

const ffmpeg있음 = (() => { const r = spawnSync('ffmpeg', ['-hide_banner', '-version'], { windowsHide: true, stdio: 'ignore' }); return !r.error && r.status === 0; })();
const ffprobe있음 = (() => { const r = spawnSync('ffprobe', ['-hide_banner', '-version'], { windowsHide: true, stdio: 'ignore' }); return !r.error && r.status === 0; })();
const ffmpeg필요 = { skip: ffmpeg있음 ? false : 'ffmpeg가 없다' };
const ffmpeg와ffprobe필요 = { skip: ffmpeg있음 && ffprobe있음 ? false : 'ffmpeg와 ffprobe가 없다' };
let 셈 = 0;
const 새폴더 = (이름) => { const d = path.join(바깥, `${이름}-${(셈 += 1)}`); fs.mkdirSync(d, { recursive: true }); return d; };
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const 편이름 = '시험편_가_20261205';   // 지어낸 편 이름
const 다른편 = '/편들/다른편_20261101';
const 실행 = (인자, 옵션 = {}) => spawnSync(process.execPath, [도구, ...인자], { encoding: 'utf8', windowsHide: true, ...옵션 });

/* ── 지은 그림 · 소리 ── */

const 색 = (i) => [(i * 67 + 30) % 256, (i * 139 + 90) % 256, (i * 29 + 200) % 256];
const crc표 = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crc표[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function 덩이(종류, 몸) {
  const 길이 = Buffer.alloc(4); 길이.writeUInt32BE(몸.length);
  const 종 = Buffer.from(종류, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([종, 몸])));
  return Buffer.concat([길이, 종, 몸, crc]);
}

/** 단색 png. 글덩이를 주면 IHDR 뒤에 tEXt 메타데이터 덩이를 끼운다(뽑기가 걷어 내는지 본다) */
function 단색png(파일, 너비, 높이, rgb색, { 글덩이 = null } = {}) {
  const rgb = Buffer.alloc(너비 * 높이 * 3);
  for (let i = 0; i < 너비 * 높이; i += 1) { rgb[i * 3] = rgb색[0]; rgb[i * 3 + 1] = rgb색[1]; rgb[i * 3 + 2] = rgb색[2]; }
  let png = 본보기.png글(너비, 높이, rgb);
  if (글덩이) png = Buffer.concat([png.subarray(0, 33), 덩이('tEXt', Buffer.from(`Comment\0${글덩이}`, 'latin1')), png.subarray(33)]);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, png);
  return 파일;
}

/** png의 덩이 종류 · 크기 · 첫 화소(어느 거름이든 첫 화소는 0에서 예측하니 풀린 값 그대로다) */
function png읽기(파일) {
  const b = fs.readFileSync(파일);
  assert.deepEqual([...b.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `${파일}은(는) png가 아니다`);
  const 덩이들 = [], idat = [];
  let 너비 = 0, 높이 = 0;
  for (let i = 8; i < b.length;) {
    const n = b.readUInt32BE(i), 종류 = b.toString('ascii', i + 4, i + 8), 몸 = b.subarray(i + 8, i + 8 + n);
    덩이들.push(종류);
    if (종류 === 'IHDR') { 너비 = 몸.readUInt32BE(0); 높이 = 몸.readUInt32BE(4); }
    if (종류 === 'IDAT') idat.push(몸);
    i += 12 + n;
  }
  const 풀린 = zlib.inflateSync(Buffer.concat(idat));
  return { 덩이들, 너비, 높이, 첫화소: [풀린[1], 풀린[2], 풀린[3]], 바이트: b };
}

/** 색 → 이름(가장 가까운 것, 12 안쪽이어야 한다) */
function 색이름(rgb색, 표) {
  let 이름 = null, 거리 = Infinity;
  for (const [k, c] of 표) { const d = Math.hypot(c[0] - rgb색[0], c[1] - rgb색[1], c[2] - rgb색[2]); if (d < 거리) { 거리 = d; 이름 = k; } }
  assert.ok(거리 < 12, `색 ${rgb색}에 맞는 원본이 없다(가장 가까운 ${이름} · 거리 ${거리.toFixed(1)})`);
  return 이름;
}

function 사인wav(파일, { 표본율 = 48000, 채널 = 2, 초 = 1, 주파수 = 440, 크기 = 0.3 } = {}) {
  const n = Math.round(표본율 * 초);
  const 몸 = Buffer.alloc(n * 채널 * 2);
  for (let i = 0; i < n; i += 1) {
    const v = Math.round(Math.sin((2 * Math.PI * 주파수 * i) / 표본율) * 크기 * 32767);
    for (let c = 0; c < 채널; c += 1) 몸.writeInt16LE(v, (i * 채널 + c) * 2);
  }
  const 머리 = Buffer.alloc(44);
  머리.write('RIFF', 0, 'ascii'); 머리.writeUInt32LE(36 + 몸.length, 4); 머리.write('WAVE', 8, 'ascii'); 머리.write('fmt ', 12, 'ascii');
  머리.writeUInt32LE(16, 16); 머리.writeUInt16LE(1, 20); 머리.writeUInt16LE(채널, 22); 머리.writeUInt32LE(표본율, 24);
  머리.writeUInt32LE(표본율 * 채널 * 2, 28); 머리.writeUInt16LE(채널 * 2, 32); 머리.writeUInt16LE(16, 34); 머리.write('data', 36, 'ascii'); 머리.writeUInt32LE(몸.length, 40);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, Buffer.concat([머리, 몸]));
  return 파일;
}

/** wav 머리와 표본(16비트만) */
function wav읽기(파일) {
  const b = fs.readFileSync(파일);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WAVE');
  let i = 12, 형식 = null, 표본 = null;
  const 덩이들 = [];
  while (i + 8 <= b.length) {
    const 종류 = b.toString('ascii', i, i + 4), n = b.readUInt32LE(i + 4), 몸 = b.subarray(i + 8, i + 8 + n);
    덩이들.push(종류);
    if (종류 === 'fmt ') 형식 = { 부호: 몸.readUInt16LE(0), 채널: 몸.readUInt16LE(2), 표본율: 몸.readUInt32LE(4), 비트: 몸.readUInt16LE(14) };
    if (종류 === 'data') 표본 = 몸;
    i += 8 + n + (n % 2);
  }
  const 수 = 표본.length / (형식.채널 * 2);
  const 값 = (k) => 표본.readInt16LE(k * 형식.채널 * 2) / 32768;   // 첫 채널
  const 세기 = (가, 나) => { let s = 0; for (let k = 가; k < 나; k += 1) s += 값(k) ** 2; return Math.sqrt(s / Math.max(1, 나 - 가)); };
  return { ...형식, 덩이들, 초: 수 / 형식.표본율, 수, 세기 };
}

/* ── 창고 짓기 ── */

/** 더하기로 단색 그림 한 장을 올린다 → 번호. 원천 폴더 이름에 PATHMARK를 넣어 경로가 새는지 본다 */
function 그림올리기(창고, 원천폴더, 판, { 칸 = '감정 자리', 쪽, 단계 = '시작 그림', 컨셉 = '공통', 편 = 다른편, 크기 = [32, 18], 짝, 시험용, 바뀐것, 글덩이 } = {}) {
  const k = (셈 += 1);
  const 파일 = 단색png(path.join(원천폴더, `원천-${k}.png`), 크기[0], 크기[1], 색(k), { 글덩이 });
  const r = 본보기.더하기({ 창고, 칸, 쪽, 단계, 컨셉, 편, 출처: `지적열쇠-ZQX-${k}`, 그림: 파일, 바뀐것: 바뀐것 || 'QQ-바뀐것표지', ...(짝 != null ? { 짝 } : {}), ...(시험용 != null ? { 시험용 } : {}) });
  assert.equal(r.ok, true);
  assert.equal(r.있음, undefined, '새 그림인데 이미 있다고 했다');
  판.set(`창고:${r.번호}`, 색(k));
  return r.번호;
}

/** 잴 장(이 편의 장면) — 편 폴더/정지/<컷>.png */
function 잴장짓기(편폴더, 컷들, 판, 크기 = [40, 30]) {
  return 컷들.map((컷) => {
    const k = (셈 += 1);
    const 파일 = 단색png(path.join(편폴더, '정지', `${컷}.png`), 크기[0], 크기[1], 색(k));
    판.set(`잴:${컷}`, 색(k));
    return { 컷, 경로: 파일, 지문: sha256(fs.readFileSync(파일)) };
  });
}

/** 색인을 손으로 짓는다(고르기 · 수 · 점검 시험 — ffmpeg 없이). 매체는 무작위 바이트다 */
function 손창고(창고, 줄들) {
  for (const d of ['열쇠', '되돌려', '뺀것']) fs.mkdirSync(path.join(창고, d), { recursive: true });
  const 색인줄 = 줄들.map((s, i) => {
    const 번호 = s.번호 ?? i + 1;
    const 칸 = s.칸 ?? '말소리';
    const 파일 = `${번호}.${칸 === '말소리' ? 'wav' : 'png'}`;
    const 내용 = s.내용 ?? crypto.randomBytes(64);
    fs.writeFileSync(path.join(창고, 파일), 내용);
    return {
      번호, 칸, 컨셉: s.컨셉 ?? '공통', 쪽: s.쪽, 단계: s.단계 ?? (칸 === '말소리' ? '최종본에서 자른 소리' : '시작 그림'), 파일, 지문: sha256(내용),
      출처: `지적열쇠-ZQX-${번호}`, 편표식: 본보기.편표식(s.편 ?? 다른편), 뽑은자리: { 경로: path.join(바깥, '원천-PATHMARK', `${번호}.wav`), 시작: 1, 끝: 2 },
      짝: s.짝 ?? null, 바뀐것: 'QQ-바뀐것표지', 등급: s.등급 ?? null, 만든것: s.만든것 ?? false, 흠갈래: s.흠 ?? null, 시험용: s.시험용 ?? false, 올린날: '2026-12-05',
    };
  });
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify({ 판: 1, 다음번호: Math.max(0, ...색인줄.map((x) => x.번호)) + 1, 줄: 색인줄 }, null, 2));
  return 색인줄;
}

const 색인 = (창고) => JSON.parse(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'));
const 줄 = (창고, 번호) => 색인(창고).줄.find((x) => x.번호 === 번호);

function 파일들(뿌리) {
  const 결과 = [];
  const 걷기 = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) 걷기(p); else 결과.push(path.relative(뿌리, p).split(path.sep).join('/')); } };
  if (fs.existsSync(뿌리)) 걷기(뿌리);
  return 결과.sort();
}

function 요청짓기(창고, 판뿌리, { 편 = path.join(판뿌리, 편이름), 컨셉 = '공통', 소금 = '회차-1', 칸 }) {
  return { 창고, 편, 컨셉, 소금, 판폴더: path.join(판뿌리, '검수', '굽기전_1', '판', '견줌'), 실림: path.join(판뿌리, '검수', '굽기전_1', '견줌실림.json'), 칸 };
}

const 열쇠읽기 = (창고, 실림) => JSON.parse(fs.readFileSync(path.join(창고, '열쇠', `${sha256(fs.readFileSync(실림))}.json`), 'utf8'));
const 열쇠수 = (창고) => (fs.existsSync(path.join(창고, '열쇠')) ? fs.readdirSync(path.join(창고, '열쇠')).length : 0);

/* ── 자리와 편표식 ── */

test('창고자리 — 인자가 먼저, 다음 환경 변수 SYNK_관문본보기, 그것도 없으면 %LOCALAPPDATA%\\synk\\관문본보기(자리만 셈하고 열지 않는다)', () => {
  const 인자 = path.join(바깥, '인자창고');
  assert.equal(본보기.창고자리({ 창고: 인자 }), path.resolve(인자));
  assert.equal(본보기.창고자리(), path.resolve(path.join(바깥, '환경창고')));
  assert.equal(본보기.창고자리({}), path.resolve(path.join(바깥, '환경창고')));
  const 둔 = process.env.SYNK_관문본보기;
  delete process.env.SYNK_관문본보기;
  try {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    assert.equal(본보기.창고자리(), path.join(base, 'synk', '관문본보기'));
  } finally { process.env.SYNK_관문본보기 = 둔; }
});

test('편표식 — 편 폴더 이름(마지막 마디)을 NFC로 고른 글의 sha256 앞 12자라 사본마다 경로가 달라도 같다', () => {
  const 기대 = sha256(편이름.normalize('NFC')).slice(0, 12);
  assert.match(기대, /^[0-9a-f]{12}$/);
  for (const v of [편이름, `C:\\Users\\누구\\Documents\\SYNK\\docs\\마케팅\\${편이름}`, `D:/SYNK-worktrees/가지/docs/마케팅/${편이름}/`, `/home/runner/work/${편이름.normalize('NFD')}`, `${편이름}\\\\`]) {
    assert.equal(본보기.편표식(v), 기대, v);
  }
  assert.notEqual(본보기.편표식('시험편_나_20261205'), 기대);
  assert.throws(() => 본보기.편표식(''), TypeError);
});

/* ── 더하기 · 고치기 · 빼기 ── */

test('더하기 — 그림을 <번호>.<확장자> 사본으로 올리고 색인에 장 1부의 칸을 적는다. 같은 지문 · 칸 · 단계는 다시 더하지 않는다', () => {
  const 창고 = path.join(새폴더('창고뿌리'), '창고');
  const 원천 = 단색png(path.join(새폴더('원천-PATHMARK'), '보기.png'), 20, 10, 색(1));
  const 편 = path.join(바깥, '어딘가', 편이름);
  const r = 본보기.더하기({ 창고, 칸: '감정자리', 쪽: '나쁨', 단계: '시작그림', 컨셉: '공통', 출처: '지적열쇠-ZQX-1', 편, 그림: 원천, 등급: '다시굽기', 바뀐것: '눈길이 카메라 쪽으로' });
  assert.deepEqual(r, { ok: true, 번호: 1 });
  assert.deepEqual(fs.readdirSync(창고).sort(), ['1.png', '되돌려', '뺀것', '색인.json', '열쇠'].sort());
  assert.deepEqual(fs.readFileSync(path.join(창고, '1.png')), fs.readFileSync(원천), '그림은 받은 그대로 사본으로 둔다');
  const 첫 = 줄(창고, 1);
  assert.deepEqual(Object.keys(첫).sort(), ['번호', '칸', '컨셉', '쪽', '단계', '파일', '지문', '출처', '편표식', '뽑은자리', '짝', '바뀐것', '등급', '만든것', '흠갈래', '시험용', '올린날'].sort());
  assert.equal(첫.칸, '감정 자리');
  assert.equal(첫.단계, '시작 그림');
  assert.equal(첫.등급, '다시 굽기');
  assert.equal(첫.지문, sha256(fs.readFileSync(원천)));
  assert.equal(첫.편표식, 본보기.편표식(편이름));
  assert.deepEqual(첫.뽑은자리, { 경로: path.resolve(원천) });
  assert.equal(첫.시험용, false);
  assert.equal(첫.만든것, false);
  assert.match(첫.올린날, /^\d{4}-\d{2}-\d{2}$/);

  // 같은 파일 · 같은 칸 · 같은 단계면 더하지 않고 그 번호를 알린다. 단계가 다르면 다른 줄이다
  assert.deepEqual(본보기.더하기({ 창고, 칸: '감정 자리', 쪽: '좋음', 단계: '시작 그림', 컨셉: '컨셉가', 출처: '다른', 편: 편이름, 그림: 원천 }), { ok: true, 번호: 1, 있음: true });
  assert.equal(색인(창고).줄.length, 1);
  assert.deepEqual(본보기.더하기({ 창고, 칸: '감정 자리', 쪽: '나쁨', 단계: '영상에서 뜬 장', 컨셉: '공통', 출처: '지적열쇠-ZQX-2', 편: 편이름, 그림: 원천 }), { ok: true, 번호: 2 });
  assert.equal(색인(창고).다음번호, 3);
});

test('더하기 — 모르는 칸 · 단계 · 쪽 · 흠, 칸과 맞지 않는 단계나 원천, 맞지 않는 짝은 거절하고 색인을 건드리지 않는다', () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천-PATHMARK');
  const 판 = new Map();
  const 첫 = 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  const 그림 = 단색png(path.join(원천폴더, '새.png'), 8, 8, 색(30));
  const 소리 = 사인wav(path.join(원천폴더, '말.wav'), { 초: 0.2 });
  const 전 = fs.readFileSync(path.join(창고, '색인.json'), 'utf8');
  const 바탕 = { 창고, 칸: '감정 자리', 쪽: '나쁨', 단계: '시작 그림', 컨셉: '공통', 출처: '지적열쇠-ZQX-x', 편: 편이름, 그림 };
  const 걸림 = [
    [{ 칸: '손짓' }, /모르는 칸/],
    [{ 단계: '중간 그림' }, /모르는 단계/],
    [{ 쪽: '보통' }, /모르는 쪽/],
    [{ 칸: '말소리', 단계: '섞기 전 목소리', 그림: undefined, 소리, 흠: '느림' }, /모르는 흠/],
    [{ 흠: '억양' }, /말소리 칸의 나쁜 줄에만/],
    [{ 칸: '말소리' }, /단계가 없다/],
    [{ 칸: '말소리', 단계: '섞기 전 목소리' }, /말소리 칸에는 소리를/],
    [{ 출처: '첫 줄\n둘째 줄' }, /한 줄/],
    [{ 출처: undefined }, /--출처/],
    [{ 컨셉: undefined }, /--컨셉/],
    [{ 편: undefined }, /--편/],
    [{ 등급: '보통' }, /모르는 등급/],
    [{ 짝: 99 }, /짝 99번이 색인에 없다/],
    [{ 쪽: '좋음', 짝: 첫 }, /짝 .*번도 좋음/],
    [{ 그림: path.join(원천폴더, '없는.png') }, /원천 파일이 없다/],
    [{ 소리 }, /하나만/],
  ];
  for (const [바꿈, 무늬] of 걸림) {
    assert.throws(() => 본보기.더하기({ ...바탕, ...바꿈 }), (e) => e instanceof 본보기.사용오류 && 무늬.test(e.message), `${JSON.stringify(바꿈)} → ${무늬}`);
  }
  assert.equal(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'), 전, '거절한 더하기는 색인을 건드리지 않는다');
  assert.deepEqual(fs.readdirSync(창고).filter((n) => !['색인.json', '열쇠', '되돌려', '뺀것'].includes(n)), [`${첫}.png`], '거절한 더하기는 매체를 남기지 않는다');
});

test('고치기 · 빼기 — 정해진 칸만 고치고 짝은 양쪽을 잇고 비우며, 뺀 줄의 매체는 뺀것\\으로 옮기고 번호는 다시 쓰지 않는다', () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천-PATHMARK');
  const 판 = new Map();
  const 좋음 = 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  const 나쁨 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 짝: 좋음 });
  assert.equal(줄(창고, 좋음).짝, 나쁨, '짝은 양쪽에 적힌다');
  assert.equal(줄(창고, 나쁨).짝, 좋음);

  assert.throws(() => 본보기.고치기(좋음, { 창고, 칸: '겉의 결' }), /고칠 수 없는 칸/);
  assert.throws(() => 본보기.고치기(좋음, { 창고, 지문: 'x' }), /고칠 수 없는 칸/);
  assert.throws(() => 본보기.고치기(나쁨, { 창고, 흠: '억양' }), /말소리 칸의 나쁜 줄에만/);
  assert.throws(() => 본보기.고치기(99, { 창고, 등급: '다시 굽기' }), /색인에 없다/);
  assert.deepEqual(본보기.고치기(좋음, { 창고, 등급: '그대로 마감', 바뀐것: '입꼬리', 컨셉: '컨셉가', 출처: '만족-7', 시험용: '참' }), { ok: true, 번호: 좋음 });
  const 고친 = 줄(창고, 좋음);
  assert.equal(고친.등급, '그대로 마감');
  assert.equal(고친.컨셉, '컨셉가');
  assert.equal(고친.출처, '만족-7');
  assert.equal(고친.시험용, true);
  본보기.고치기(좋음, { 창고, 짝: '없음', 시험용: '거짓', 등급: '없음' });
  assert.equal(줄(창고, 좋음).짝, null);
  assert.equal(줄(창고, 나쁨).짝, null, '짝을 비우면 상대 쪽도 비운다');
  assert.equal(줄(창고, 좋음).등급, null);
  본보기.고치기(나쁨, { 창고, 짝: String(좋음) });
  assert.equal(줄(창고, 좋음).짝, 나쁨);

  const 뺌 = 본보기.빼기(나쁨, { 창고 });
  assert.deepEqual(뺌, { ok: true, 번호: 나쁨, 매체옮김: true, 풀린짝: [좋음] });
  assert.equal(줄(창고, 나쁨), undefined);
  assert.equal(줄(창고, 좋음).짝, null, '뺀 줄을 가리키던 짝은 비운다');
  assert.equal(fs.existsSync(path.join(창고, `${나쁨}.png`)), false);
  assert.ok(fs.existsSync(path.join(창고, '뺀것', `${나쁨}.png`)), '매체는 지우지 않고 뺀것으로 옮긴다');
  assert.equal(JSON.parse(fs.readFileSync(path.join(창고, '뺀것', `${나쁨}.json`), 'utf8')).번호, 나쁨);
  const 새 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  assert.equal(새, 나쁨 + 1, '뺀 번호는 다시 쓰지 않는다');
  assert.throws(() => 본보기.빼기(나쁨, { 창고 }), /색인에 없다/);
});

test('깨진 색인은 덮지 않고 멈춘다 — 더하기 · 고치기 · 빼기는 던지고, 고르기 · 뽑기 · 점검 · 수는 까닭을 돌려준다', () => {
  for (const 깨진글 of ['{"판":1,"다음번호":', JSON.stringify({ 판: 1, 다음번호: 3, 줄: [{ 번호: 1, 파일: '1.png', 지문: 'a' }, { 번호: 1, 파일: '2.png', 지문: 'b' }] }), JSON.stringify({ 판: 1, 다음번호: 2, 줄: [{ 번호: 1, 파일: '../밖.png', 지문: 'a' }] })]) {
    const 창고 = 새폴더('창고');
    fs.writeFileSync(path.join(창고, '색인.json'), 깨진글);
    const 그림 = 단색png(path.join(새폴더('원천'), 'a.png'), 4, 4, 색(2));
    assert.throws(() => 본보기.더하기({ 창고, 칸: '감정 자리', 쪽: '좋음', 단계: '시작 그림', 컨셉: '공통', 출처: 'x', 편: 편이름, 그림 }), /색인\.json/);
    assert.throws(() => 본보기.고치기(1, { 창고, 등급: '다시 굽기' }), /색인\.json/);
    assert.throws(() => 본보기.빼기(1, { 창고 }), /색인\.json/);
    assert.equal(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'), 깨진글, '깨진 색인을 덮지 않는다');
    const 골라 = 본보기.고르기({ 창고, 칸: '말소리', 단계: '최종본에서 자른 소리' });
    assert.equal(골라.ok, false);
    assert.match(골라.까닭, /색인\.json/);
    assert.equal(본보기.뽑기({ 창고, 편: 편이름, 소금: 'a', 판폴더: path.join(창고, '판'), 실림: path.join(창고, '실림.json'), 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: [] }] }).ok, false);
    assert.equal(본보기.점검({ 창고 }).ok, false);
    assert.equal(본보기.수({ 창고 }).ok, false);
    assert.deepEqual(fs.readdirSync(창고), ['색인.json'], '아무것도 쓰지 않는다');
  }
});

/* ── 점검 ── */

test('점검 — 없는 파일 · 지문 다름 · 모르는 칸 · 끊긴 짝 · 열쇠 속 시험용 번호를 흠으로 걸고 끝 코드 1, 흠이 없으면 0과 칸 · 단계마다 수와 「물을 수 있음」', () => {
  const 창고 = 새폴더('창고');
  const 줄들 = 손창고(창고, [
    { 칸: '감정 자리', 쪽: '좋음' }, { 칸: '감정 자리', 쪽: '좋음' }, { 칸: '감정 자리', 쪽: '좋음' },
    { 칸: '감정 자리', 쪽: '나쁨' }, { 칸: '감정 자리', 쪽: '나쁨' }, { 칸: '감정 자리', 쪽: '나쁨', 만든것: true },
    { 칸: '감정 자리', 쪽: '좋음', 시험용: true },
    { 칸: '말소리', 쪽: '나쁨', 흠: '억양' },
  ]);
  const 깨끗 = 본보기.점검({ 창고 });
  assert.equal(깨끗.ok, true, 깨끗.흠.join('\n'));
  const 감정 = 깨끗.칸.find((x) => x.칸 === '감정 자리' && x.단계 === '시작 그림');
  assert.deepEqual({ 좋음: 감정.좋음, 나쁨: 감정.나쁨, 시험용: 감정.시험용, 물을수있음: 감정.물을수있음 }, { 좋음: 3, 나쁨: { 실제: 2, 만든: 1 }, 시험용: 1, 물을수있음: true });
  const 말 = 깨끗.칸.find((x) => x.칸 === '말소리' && x.단계 === '최종본에서 자른 소리');
  assert.equal(말.물을수있음, false);
  assert.equal(깨끗.칸.length, 8, '칸 넷 × 그 칸의 단계 둘');
  const 깨끗CLI = 실행(['점검', '--창고', 창고]);
  assert.equal(깨끗CLI.status, 0, 깨끗CLI.stderr);
  assert.match(깨끗CLI.stdout, /흠 없음/);
  assert.match(깨끗CLI.stdout, /감정 자리 · 시작 그림: 좋음 3 · 나쁨 3\(실제 2 · 만든 1\) · 시험용 1 — 물을 수 있음: 예/);

  fs.rmSync(path.join(창고, 줄들[0].파일));
  fs.writeFileSync(path.join(창고, 줄들[1].파일), 'bytes that differ');
  const 고친 = 색인(창고);
  고친.줄[2].칸 = '손짓';
  고친.줄[3].짝 = 99;
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(고친));
  fs.writeFileSync(path.join(창고, '열쇠', 'a'.repeat(64) + '.json'), JSON.stringify({ 쓴번호: [4, 7], 칸: [] }));
  const 흠 = 본보기.점검({ 창고 });
  assert.equal(흠.ok, false);
  const 흠글 = 흠.흠.join('\n');
  assert.match(흠글, /1번: 파일이 없다/);
  assert.match(흠글, /2번: 파일의 지문이 색인과 다르다/);
  assert.match(흠글, /3번: 모르는 칸이다\(손짓\)/);
  assert.match(흠글, /4번: 짝 99번이 색인에 없다/);
  assert.match(흠글, /열쇠 a{64}\.json에 시험용 줄 7번이 있다/);
  const 흠CLI = 실행(['점검', '--창고', 창고]);
  assert.equal(흠CLI.status, 1);
  assert.match(흠CLI.stdout, /흠 5:/);
  assert.equal(본보기.점검({ 창고: path.join(바깥, '없는창고') }).ok, false);
});

/* ── 고르기 ── */

test('고르기 — 시험용 줄과 지금 편에서 나온 줄은 빼고(편 폴더 경로가 달라도), 같은 단계끼리, 같은 컨셉 먼저 모자라면 공통, 다른 컨셉은 쓰지 않는다', () => {
  const 창고 = 새폴더('창고');
  const 지금편 = (n) => [`C:\\사본가\\docs\\마케팅\\${편이름}`, `/home/runner/사본나/${편이름}/`][n];
  손창고(창고, [
    { 번호: 1, 쪽: '좋음' },
    { 번호: 2, 쪽: '좋음', 편: 지금편(0) },
    { 번호: 3, 쪽: '좋음', 시험용: true },
    { 번호: 4, 쪽: '좋음', 컨셉: '컨셉가' },
    { 번호: 5, 쪽: '좋음', 컨셉: '컨셉나' },
    { 번호: 6, 쪽: '좋음', 단계: '섞기 전 목소리' },
    { 번호: 7, 쪽: '나쁨', 흠: '빠르기' },
    { 번호: 8, 쪽: '나쁨', 편: 지금편(1), 흠: '억양' },
    { 번호: 9, 쪽: '나쁨', 컨셉: '컨셉가', 흠: '억양', 만든것: true },
    { 번호: 10, 쪽: '나쁨', 시험용: true, 흠: '억양' },
    { 번호: 11, 쪽: '나쁨', 컨셉: '컨셉나', 흠: '억양' },
  ]);
  const 이편 = 본보기.편표식(path.join(바깥, '또다른사본', 편이름));
  const 바탕 = { 창고, 칸: '말소리', 단계: '최종본에서 자른 소리', 편표식: 이편 };
  for (const 소금 of ['가', '나', '다', '라', '마']) {
    const r = 본보기.고르기({ ...바탕, 컨셉: '컨셉가', 소금, 좋음: 2, 나쁨: 2 });
    assert.equal(r.ok, true, r.까닭);
    assert.deepEqual(r.좋음.map((x) => x.번호), [4, 1], '같은 컨셉 먼저, 모자라면 공통');
    assert.deepEqual(r.나쁨.map((x) => x.번호), [9, 7]);
    assert.equal(r.공통씀, true);
    assert.equal(r.좋음[0].파일, path.join(창고, '4.wav'));
    assert.deepEqual(Object.keys(r.나쁨[0]).sort(), ['번호', '파일', '지문', '흠갈래', '만든것'].sort());
    assert.deepEqual({ 흠갈래: r.나쁨[0].흠갈래, 만든것: r.나쁨[0].만든것 }, { 흠갈래: '억양', 만든것: true });
  }
  const 공통만 = 본보기.고르기({ ...바탕, 소금: '가', 좋음: 2, 나쁨: 1 });
  assert.equal(공통만.ok, false, '공통 좋음은 하나뿐이다(2는 지금 편, 3은 시험용)');
  assert.match(공통만.까닭, /본보기가 모자라다/);
  assert.match(공통만.까닭, /시험용 \d/);
  assert.match(공통만.까닭, /지금 편 \d/);
  const 하나씩 = 본보기.고르기({ ...바탕, 소금: '가', 좋음: 1, 나쁨: 1 });
  assert.deepEqual([하나씩.좋음[0].번호, 하나씩.나쁨[0].번호, 하나씩.공통씀], [1, 7, true]);
  // 나쁨조건
  assert.deepEqual(본보기.고르기({ ...바탕, 컨셉: '컨셉가', 나쁨조건: { 흠갈래: ['억양'] } }).나쁨.map((x) => x.번호), [9]);
  assert.deepEqual(본보기.고르기({ ...바탕, 컨셉: '컨셉가', 좋음: 1, 나쁨조건: { 만든것: false } }).나쁨.map((x) => x.번호), [7]);
  assert.equal(본보기.고르기({ ...바탕, 컨셉: '컨셉가', 나쁨조건: { 흠갈래: ['억양'], 만든것: false } }).ok, false);
  // 편표식을 주지 않으면 지금 편 줄도 후보다
  const 편없이 = 본보기.고르기({ 창고, 칸: '말소리', 단계: '최종본에서 자른 소리', 소금: '가', 좋음: 2, 나쁨: 2 });
  assert.deepEqual(편없이.좋음.map((x) => x.번호).sort(), [1, 2]);
  // 같은 단계끼리
  const 섞기전 = 본보기.고르기({ 창고, 칸: '말소리', 단계: '섞기 전 목소리', 좋음: 1, 나쁨: 0 });
  assert.deepEqual(섞기전.좋음.map((x) => x.번호), [6]);
  assert.equal(본보기.고르기({ 창고, 칸: '말소리', 단계: '섞기 전 목소리', 좋음: 2, 나쁨: 0 }).ok, false);
});

test('고르기 — 짝이 있는 줄 먼저, 소금이 같으면 같은 답, 묶음지문은 고른 줄로만 정해지고, 파일이 없거나 지문이 다른 줄은 고르지 않는다', () => {
  const 창고 = 새폴더('창고');
  손창고(창고, [
    { 번호: 1, 쪽: '좋음', 내용: Buffer.from('sample-order-1') }, { 번호: 2, 쪽: '좋음', 내용: Buffer.from('sample-order-2') }, { 번호: 3, 쪽: '좋음', 짝: 6, 내용: Buffer.from('sample-order-3') },
    { 번호: 4, 쪽: '나쁨', 내용: Buffer.from('sample-order-4') }, { 번호: 5, 쪽: '나쁨', 내용: Buffer.from('sample-order-5') }, { 번호: 6, 쪽: '나쁨', 짝: 3, 내용: Buffer.from('sample-order-6') },
  ]);
  const 바탕 = { 창고, 칸: '말소리', 단계: '최종본에서 자른 소리' };
  for (let i = 0; i < 10; i += 1) {
    const r = 본보기.고르기({ ...바탕, 소금: `소금-${i}`, 좋음: 1, 나쁨: 1 });
    assert.deepEqual([r.좋음[0].번호, r.나쁨[0].번호], [3, 6], '짝이 있는 줄 먼저');
  }
  const 가 = 본보기.고르기({ ...바탕, 소금: '같은 소금', 좋음: 3, 나쁨: 3 });
  assert.deepEqual(본보기.고르기({ ...바탕, 소금: '같은 소금', 좋음: 3, 나쁨: 3 }), 가, '소금이 같으면 같은 답');
  const 차례들 = new Set();
  // 고정 내용 지문으로 소금 차례를 결정적으로 검증한다(무작위 지문 1/2^k 간헐 실패 제거)
  for (let i = 0; i < 32; i += 1) {
    const r = 본보기.고르기({ ...바탕, 소금: `차례-${i}`, 좋음: 3, 나쁨: 3 });
    차례들.add(r.좋음.map((x) => x.번호).join(','));
    assert.equal(r.묶음지문, 가.묶음지문, '같은 줄을 골랐으면 차례가 달라도 묶음지문이 같다');
  }
  assert.ok(차례들.size > 1, '소금이 다르면 짝 없는 줄의 차례가 바뀐다');
  const 색인줄 = new Map(색인(창고).줄.map((x) => [x.번호, x]));
  const 기대 = sha256([...가.좋음.map((x) => `좋음:${x.번호}:${색인줄.get(x.번호).지문}`), ...가.나쁨.map((x) => `나쁨:${x.번호}:${색인줄.get(x.번호).지문}`)].sort().join('\n'));
  assert.equal(가.묶음지문, 기대);
  assert.notEqual(본보기.고르기({ ...바탕, 소금: 'x', 좋음: 1, 나쁨: 1 }).묶음지문, 가.묶음지문);

  fs.rmSync(path.join(창고, '3.wav'));
  fs.writeFileSync(path.join(창고, '1.wav'), 'changed');
  const 남은 = 본보기.고르기({ ...바탕, 소금: 'y', 좋음: 1, 나쁨: 3 });
  assert.equal(남은.ok, true);
  assert.equal(남은.좋음[0].번호, 2, '파일이 없거나(3) 지문이 다른(1) 줄은 고르지 않는다');
  assert.equal(본보기.고르기({ ...바탕, 좋음: 2, 나쁨: 0 }).ok, false);
});

test('고르기 — 무엇을 받아도 던지지 않고 { ok: false, 까닭 }을 돌려준다', () => {
  const 창고 = 새폴더('창고');
  손창고(창고, [{ 쪽: '좋음' }, { 쪽: '나쁨' }]);
  const 파일창고 = path.join(창고, '1.wav');
  const 바탕 = { 창고, 칸: '말소리', 단계: '최종본에서 자른 소리' };
  for (const 옵션 of [undefined, null, {}, { 칸: '손짓' }, { 칸: '말소리' }, { 칸: '말소리', 단계: '시작 그림' }, { ...바탕, 창고: path.join(바깥, '없는창고') },
    { ...바탕, 창고: 파일창고 }, { ...바탕, 편표식: '편 이름' }, { ...바탕, 좋음: -1 }, { ...바탕, 나쁨: 1.5 }, { ...바탕, 좋음: 5 }]) {
    let r;
    assert.doesNotThrow(() => { r = 본보기.고르기(옵션); }, JSON.stringify(옵션));
    assert.equal(r.ok, false, JSON.stringify(옵션));
    assert.equal(typeof r.까닭, 'string');
  }
  assert.equal(본보기.고르기({ ...바탕, 편표식: '', 좋음: 1, 나쁨: 1 }).ok, true, '빈 편표식은 주지 않은 것과 같다');
});

/* ── 수 ── */

test('수 — 칸 · 단계 · 컨셉마다 좋음 · 나쁨 수와 물을 수 있는지만 내고 경로 · 출처 · 바뀐것은 한 글자도 내지 않는다', () => {
  const 창고 = 새폴더('창고-PATHMARK');
  손창고(창고, [
    { 칸: '감정 자리', 쪽: '좋음' }, { 칸: '감정 자리', 쪽: '좋음' }, { 칸: '감정 자리', 쪽: '좋음', 컨셉: '컨셉가' },
    { 칸: '감정 자리', 쪽: '나쁨' }, { 칸: '감정 자리', 쪽: '나쁨' }, { 칸: '감정 자리', 쪽: '나쁨', 컨셉: '컨셉가' },
    { 칸: '감정 자리', 쪽: '나쁨', 시험용: true },
    { 칸: '겉의 결', 쪽: '좋음', 단계: '영상에서 뜬 장' },
    { 칸: '말소리', 쪽: '나쁨', 만든것: true, 흠: '먹먹함' },
  ]);
  const 금지 = [path.basename(창고), path.basename(바깥), 'PATHMARK', 'ZQX', 'QQ', '바뀐것표지', '.png', '.wav', ':\\', '/home', '/tmp'];
  const 글 = 실행(['수', '--창고', 창고]);
  assert.equal(글.status, 0, 글.stderr);
  const 제이슨 = 실행(['수', '--json', '--창고', 창고]);
  assert.equal(제이슨.status, 0, 제이슨.stderr);
  for (const 출력 of [글.stdout + 글.stderr, 제이슨.stdout + 제이슨.stderr]) {
    for (const 낱 of 금지) assert.ok(!출력.includes(낱), `수의 출력에 「${낱}」이(가) 있다`);
  }
  const 수 = JSON.parse(제이슨.stdout);
  assert.deepEqual(Object.keys(수), ['칸']);
  assert.equal(수.칸.length, 8);
  const 감정 = 수.칸.find((x) => x.칸 === '감정 자리' && x.단계 === '시작 그림');
  assert.deepEqual(감정, {
    칸: '감정 자리', 단계: '시작 그림', 좋음: 3, 나쁨: { 실제: 3, 만든: 0 }, 시험용: 1, 물을수있음: true, 물을수있는컨셉: ['컨셉가'],
    컨셉: [
      { 컨셉: '공통', 좋음: 2, 나쁨: { 실제: 2, 만든: 0 }, 물을수있음: false },
      { 컨셉: '컨셉가', 좋음: 1, 나쁨: { 실제: 1, 만든: 0 }, 물을수있음: true },
    ],
  });
  assert.deepEqual(수.칸.find((x) => x.칸 === '말소리' && x.단계 === '최종본에서 자른 소리').나쁨, { 실제: 0, 만든: 1 });
  assert.match(글.stdout, /감정 자리 · 시작 그림: 좋음 3 · 나쁨 3\(실제 3 · 만든 0\) · 시험용 1 — 물을 수 있음: 예/);
  const 없음 = 실행(['수', '--창고', path.join(바깥, '없는창고')]);
  assert.equal(없음.status, 1);
});

test('명령 줄 — 견줌 명령(채점 · 정하기 · 열린줄 · 되돌려셈 · 사본)도 모르는 깃발 · 값 없는 깃발 · 모자란 위치 인자를 입력 오류(1)로 거절한다', () => {
  const 없는폴더 = path.join(바깥, '없는-검수-폴더');
  const 거절 = [
    [['채점', 없는폴더, '--경로', 'x'], /--경로/],
    [['채점'], /채점 <검수 폴더>/],
    [['채점', 없는폴더], /검수 폴더가 없다/],
    [['정하기', 없는폴더, '견줌-감정자리-C1'], /정하기 <검수 폴더>/],
    [['정하기', 없는폴더, '견줌-감정자리-C1', '유지', '--고칠곳'], /--고칠곳에 값을 준다/],
    [['열린줄', 없는폴더], /--관문 굽기전\|마감/],
    [['열린줄', 없는폴더, '--관문'], /--관문에 값을 준다/],
    [['열린줄', 없는폴더, '--관문', '굽기전'], /편 폴더가 없다/],
    [['열린줄', 바깥, '--관문', '편집'], /--관문은 굽기전 · 마감/],
    [['되돌려셈'], /되돌려셈 <폴더>/],
    [['되돌려셈', 없는폴더, '--창고', 'x'], /--창고/],
    [['사본'], /사본 <폴더>/],
    [['사본', 없는폴더, '--json'], /--json/],
  ];
  for (const [인자, 꼴] of 거절) {
    const r = 실행(인자);
    assert.equal(r.status, 1, `${인자.join(' ')} → ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, 꼴, 인자.join(' '));
  }
  const 모름 = 실행(['수', '--창고', 새폴더('창고'), '--경로']);
  assert.equal(모름.status, 1);
  assert.match(모름.stderr, /--경로/);
  const 빈값 = 실행(['더하기', '--칸', '--쪽', '좋음']);
  assert.equal(빈값.status, 1);
  assert.match(빈값.stderr, /--칸에 값을 준다/);
  assert.equal(실행([]).status, 1);
});

/* ── 뽑기(ffmpeg) ── */

test('뽑기 — 본보기 한 쌍과 숨은 장 한 쌍을 차림 둘로 같은 길로 다시 뜨고, 사본 이름 · 판 폴더 · 견줌실림.json · 돌려준 값에 출처 · 경로 · 열쇠가 새지 않으며, 본보기가 모자란 칸은 까닭만 낸다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천-PATHMARK');
  const 판 = new Map();
  const g = [
    그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 크기: [32, 18] }),
    그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 크기: [18, 32] }),
    그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 크기: [100, 60] }),
  ];
  const b = [
    그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 크기: [50, 50], 글덩이: 'SECRET-SOURCE-MARK' }),
    그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 크기: [2000, 1000] }),
  ];
  그림올리기(창고, 원천폴더, 판, { 칸: '겉의 결', 쪽: '좋음' });
  그림올리기(창고, 원천폴더, 판, { 칸: '겉의 결', 쪽: '나쁨' });
  const 뿌리 = 새폴더('QQ-편뿌리'); // 임시 폴더 이름에 출처 표지와 같은 글자가 우연히 들어간 경우
  const 편 = path.join(뿌리, 편이름);
  const 잴 = 잴장짓기(편, ['C1', 'C2', 'C3'], 판);
  const 요청 = 요청짓기(창고, 뿌리, { 편, 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴 }, { 칸: '겉의 결', 단계: '시작 그림', 잴장: 잴.slice(0, 1) }] });
  const r = 본보기.뽑기(요청);
  assert.equal(r.ok, true, r.까닭);
  assert.equal(r.견줌.length, 1);
  assert.deepEqual(r.못뜬칸.map((x) => [x.칸, x.단계]), [['겉의 결', '시작 그림']]);
  assert.match(r.못뜬칸[0].까닭, /본보기가 모자라다: 같은 단계에서 쓸 수 있는 좋음 1 · 나쁨 1/);

  // 판 폴더: 이름은 ㄱ · ㄴ · 장NN뿐이고, 모든 장이 긴 변 1568 · IHDR/IDAT/IEND만 든 png다
  const 놓인 = 파일들(요청.판폴더);
  const 장이름 = ['ㄱ.png', 'ㄴ.png', '장01.png', '장02.png', '장03.png', '장04.png', '장05.png'];
  assert.deepEqual(놓인, ['1', '2'].flatMap((c) => 장이름.map((n) => `감정자리/${c}/1/${n}`)).sort());
  const 읽은 = new Map(놓인.map((p) => [p, png읽기(path.join(요청.판폴더, p))]));
  for (const [p, x] of 읽은) {
    assert.deepEqual(x.덩이들, ['IHDR', 'IDAT', 'IEND'], `${p}에 메타데이터 덩이가 있다`);
    assert.equal(Math.max(x.너비, x.높이), 1568, `${p}의 긴 변`);
    assert.ok(!x.바이트.includes('SECRET-SOURCE-MARK'), `${p}에 원본의 메타데이터가 남았다`);
  }

  // 열쇠는 창고의 열쇠\<실림 지문>.json에만 있다
  const 열쇠 = 열쇠읽기(창고, 요청.실림);
  const 칸열쇠 = 열쇠.칸[0];
  assert.ok(g.includes(칸열쇠.본보기.좋음) && b.includes(칸열쇠.본보기.나쁨));
  assert.ok(g.includes(칸열쇠.숨은장.좋음) && b.includes(칸열쇠.숨은장.나쁨));
  assert.notEqual(칸열쇠.숨은장.좋음, 칸열쇠.본보기.좋음);
  assert.notEqual(칸열쇠.숨은장.나쁨, 칸열쇠.본보기.나쁨);
  assert.deepEqual(new Set(칸열쇠.차림.map((c) => c.좋은쪽)), new Set(['ㄱ', 'ㄴ']), '두 차림은 ㄱ · ㄴ 자리를 바꾼다');
  assert.deepEqual(열쇠.쓴번호, [칸열쇠.본보기.좋음, 칸열쇠.본보기.나쁨, 칸열쇠.숨은장.좋음, 칸열쇠.숨은장.나쁨].sort((x, y) => x - y));

  // 실제 파일이 열쇠대로 놓였는지 색으로 본다
  const 순서들 = [];
  for (const c of 칸열쇠.차림) {
    const 폴더 = `감정자리/${c.차림}/1`;
    const 좋은 = `창고:${칸열쇠.본보기.좋음}`, 나쁜 = `창고:${칸열쇠.본보기.나쁨}`;
    assert.equal(색이름(읽은.get(`${폴더}/ㄱ.png`).첫화소, 판), c.좋은쪽 === 'ㄱ' ? 좋은 : 나쁜);
    assert.equal(색이름(읽은.get(`${폴더}/ㄴ.png`).첫화소, 판), c.좋은쪽 === 'ㄱ' ? 나쁜 : 좋은);
    const 순서 = c.묶음[0].장.map((x) => {
      const 실제 = 색이름(읽은.get(`${폴더}/${x.이름}`).첫화소, 판);
      assert.equal(실제, x.컷 ? `잴:${x.컷}` : `창고:${x.번호}`, `${폴더}/${x.이름}`);
      if (x.숨은장) assert.equal(x.번호, 칸열쇠.숨은장[x.숨은장]);
      return 실제;
    });
    assert.deepEqual([...순서].sort(), ['잴:C1', '잴:C2', '잴:C3', `창고:${칸열쇠.숨은장.좋음}`, `창고:${칸열쇠.숨은장.나쁨}`].sort());
    순서들.push(순서);
  }
  assert.notDeepEqual(순서들[0], 순서들[1], '두 차림은 장 순서를 바꾼다');
  const 같은장 = (가, 나) => assert.deepEqual(읽은.get(가).바이트, 읽은.get(나).바이트, `${가} · ${나}`);
  같은장('감정자리/1/1/ㄱ.png', '감정자리/2/1/ㄴ.png');
  같은장('감정자리/1/1/ㄴ.png', '감정자리/2/1/ㄱ.png');

  // 견줌실림.json — 칸 · 단계 · 잴 컷과 지문 · 컷마다 묶음 · 차림과 묶음 수 · 쓴 본보기 번호 · 답 파일만
  const 실림글 = fs.readFileSync(요청.실림, 'utf8');
  const 실림 = JSON.parse(실림글);
  assert.deepEqual(Object.keys(실림), ['판', '회차', '칸']);
  assert.deepEqual(실림.칸, [{
    칸: '감정 자리', 단계: '시작 그림', 차림수: 2, 묶음수: 1,
    잴장: 잴.map((j) => ({ 컷: j.컷, 지문: j.지문, 묶음: 1 })),
    쓴번호: 열쇠.쓴번호,
    답파일: [{ 차림: '1', 묶음: 1, 파일: '메모/견줌_감정자리_1_1.txt' }, { 차림: '2', 묶음: 1, 파일: '메모/견줌_감정자리_2_1.txt' }],
  }]);
  // 경로는 JSON 안에서 역슬래시가 겹쳐 적히니 폴더 이름(마지막 마디)으로 찾는다
  const 새면안됨 = [path.basename(창고), path.basename(원천폴더), 'PATHMARK', 'ZQX', 'QQ', '바뀐것표지', 'SECRET', '좋은쪽', '숨은', '열쇠', '본보기'];
  for (const 낱 of [...새면안됨, 'ㄱ', 'ㄴ', '.png']) assert.ok(!실림글.includes(낱), `견줌실림.json에 「${낱}」이(가) 있다`);
  // 요청한 실림 파일과 위에서 검증한 14장만 출력 경로로 인정한다. 다른 문자열의 표지는 그대로 검사한다.
  const 출력경로 = [요청.실림, ...놓인.map((p) => path.join(요청.판폴더, p))];
  const 받은경로 = [r.실림, ...r.견줌[0].차림.flatMap((c) => c.묶음.flatMap((b) => [b.ㄱ, b.ㄴ, ...b.장]))];
  assert.deepEqual(받은경로.sort(), 출력경로.sort());
  const 돌림글 = JSON.stringify(r, (_, 값) => 출력경로.includes(값) ? path.relative(뿌리, 값) : 값);
  for (const 낱 of 새면안됨.filter((x) => x !== '본보기')) assert.ok(!돌림글.includes(낱), `돌려준 값에 「${낱}」이(가) 있다`);
  assert.ok(!JSON.stringify(r.견줌).includes('본보기'), '판목록에 실을 견줌에 「본보기」가 있다(못뜬칸의 까닭 「본보기가 모자라다」만 괜찮다)');
  assert.deepEqual(Object.keys(r).sort(), ['견줌', '못뜬칸', 'ok', '실림', '알림'].sort());
  // 잴 장은 가로인데 가로 나쁨이 하나뿐이라 숨은 나쁨은 정사각을 썼다 — 알림은 칸 이름만 적는다
  assert.deepEqual(r.알림, ['방향이 다른 본보기를 썼다(감정 자리)']);
  const 묶음 = r.견줌[0].차림[0].묶음[0];
  assert.deepEqual(Object.keys(묶음).sort(), ['ㄱ', 'ㄴ', '답파일', '묶음', '장'].sort());
  assert.equal(묶음.장.length, 5);
  assert.equal(묶음.답파일, '메모/견줌_감정자리_1_1.txt');
  assert.equal(path.dirname(묶음.ㄱ), path.join(요청.판폴더, '감정자리', '1', '1'));

  // 명령 줄로도 같은 요청을 받는다(뜨지 못한 칸이 있으면 끝 코드 2)
  const 요청파일 = path.join(뿌리, '요청.json');
  const 둘째뿌리 = 새폴더('편뿌리');
  fs.writeFileSync(요청파일, JSON.stringify({ ...요청짓기(창고, 둘째뿌리, { 편, 칸: 요청.칸 }), 창고: undefined }));
  const cli = 실행(['뽑기', '--요청', 요청파일, '--json', '--창고', 창고]);
  assert.equal(cli.status, 2, cli.stderr);
  const cli결과 = JSON.parse(cli.stdout);
  assert.equal(cli결과.ok, true);
  assert.equal(cli결과.못뜬칸.length, 1);
  assert.ok(fs.existsSync(path.join(둘째뿌리, '검수', '굽기전_1', '견줌실림.json')));
});

test('뽑기 — 시험용 줄과 지금 편에서 나온 줄은 편 폴더 경로가 달라도 뽑히지 않고, 빼고 나서 모자라면 그 칸은 뜨지 않는다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 시험용: true });
  그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 편: `C:\\사본가\\docs\\마케팅\\${편이름}` });
  const g1 = 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  const g2 = 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 시험용: true });
  그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 편: `/home/runner/사본나/${편이름}/` });
  const b1 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  const b2 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  for (const 소금 of ['가', '나']) {
    const 뿌리 = 새폴더('편뿌리');
    const 편 = path.join(뿌리, 편이름);
    const 요청 = 요청짓기(창고, 뿌리, { 편, 소금, 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴장짓기(편, ['C1'], 판) }] });
    const r = 본보기.뽑기(요청);
    assert.equal(r.ok, true, r.까닭);
    assert.deepEqual(r.못뜬칸, []);
    assert.deepEqual(열쇠읽기(창고, 요청.실림).쓴번호, [g1, g2, b1, b2].sort((x, y) => x - y), `소금 ${소금}`);
  }
  본보기.고치기(g2, { 창고, 시험용: true });
  const 뿌리 = 새폴더('편뿌리');
  const 편 = path.join(뿌리, 편이름);
  const 열쇠전 = 열쇠수(창고);
  const 요청 = 요청짓기(창고, 뿌리, { 편, 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴장짓기(편, ['C1'], 판) }] });
  const r = 본보기.뽑기(요청);
  assert.equal(r.ok, true);
  assert.deepEqual(r.견줌, []);
  assert.equal(r.실림, null);
  assert.match(r.못뜬칸[0].까닭, /좋음 1 · 나쁨 2.*시험용 3 · 지금 편 2/);
  assert.equal(fs.existsSync(요청.실림), false, '뜬 칸이 없으면 실림을 쓰지 않는다');
  assert.equal(fs.existsSync(요청.판폴더), false);
  assert.equal(열쇠수(창고), 열쇠전);
});

test('뽑기 — 같은 컨셉 먼저(모자라면 공통), 짝 먼저, 같은 단계끼리 고른다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  const ag = 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 컨셉: '컨셉가' });
  const ab = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 컨셉: '컨셉가' });
  const cg1 = 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  const cg2 = 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  const cb1 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  const cb2 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 짝: cg2 });
  const 안쓸 = [
    그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 컨셉: '컨셉나' }),
    그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 컨셉: '컨셉나' }),
    그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 컨셉: '컨셉가', 단계: '영상에서 뜬 장' }),
    그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 컨셉: '컨셉가', 단계: '영상에서 뜬 장' }),
  ];
  const 뽑아보기 = (컨셉, 소금) => {
    const 뿌리 = 새폴더('편뿌리');
    const 편 = path.join(뿌리, 편이름);
    const 요청 = 요청짓기(창고, 뿌리, { 편, 컨셉, 소금, 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴장짓기(편, ['C1'], 판) }] });
    const r = 본보기.뽑기(요청);
    assert.equal(r.ok, true, r.까닭);
    assert.equal(r.견줌.length, 1, JSON.stringify(r.못뜬칸));
    return 열쇠읽기(창고, 요청.실림);
  };
  for (const 소금 of ['가', '나']) {
    const 열쇠 = 뽑아보기('컨셉가', 소금);
    assert.deepEqual(열쇠.칸[0].본보기, { 좋음: ag, 나쁨: ab }, '같은 컨셉이 먼저 본보기가 된다');
    assert.deepEqual(열쇠.칸[0].숨은장, { 좋음: cg2, 나쁨: cb2 }, '모자란 숨은 장은 공통에서, 짝이 있는 줄 먼저');
    for (const n of 안쓸) assert.ok(!열쇠.쓴번호.includes(n), `다른 컨셉 · 다른 단계 ${n}번을 썼다`);
  }
  const 공통 = 뽑아보기('공통', '가');
  assert.deepEqual(공통.칸[0].본보기, { 좋음: cg2, 나쁨: cb2 }, '같은 층에서 서로 짝인 둘이 본보기가 된다');
  assert.deepEqual(공통.칸[0].숨은장, { 좋음: cg1, 나쁨: cb1 });
});

test('뽑기 — 소금이 같으면 같은 차림, 다르면 다른 차림이 나오고, 열쇠는 회차마다 따로 남는다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 3; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' }); }
  const 편 = path.join(새폴더('편'), 편이름);
  const 잴 = 잴장짓기(편, ['C1', 'C2', 'C3'], 판);
  const 뽑아보기 = (소금) => {
    const 뿌리 = 새폴더('편뿌리');
    const 요청 = 요청짓기(창고, 뿌리, { 편, 소금, 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴 }] });
    const r = 본보기.뽑기(요청);
    assert.equal(r.ok, true, r.까닭);
    const 목록 = 파일들(요청.판폴더);
    return { 요청, 목록, 바이트: 목록.map((p) => sha256(fs.readFileSync(path.join(요청.판폴더, p)))), 그림: 목록.map((p) => 색이름(png읽기(path.join(요청.판폴더, p)).첫화소, 판)) };
  };
  const 가 = 뽑아보기('소금-가'), 또가 = 뽑아보기('소금-가'), 나 = 뽑아보기('소금-나');
  assert.deepEqual(또가.목록, 가.목록);
  assert.deepEqual(또가.바이트, 가.바이트, '소금이 같으면 같은 자리에 같은 장이 같은 바이트로 놓인다');
  assert.deepEqual(나.목록, 가.목록);
  assert.notDeepEqual(나.그림, 가.그림, '소금이 다르면 차림이 다르다');
  const 실림가 = JSON.parse(fs.readFileSync(가.요청.실림, 'utf8')), 실림또가 = JSON.parse(fs.readFileSync(또가.요청.실림, 'utf8'));
  assert.deepEqual(실림또가.칸, 실림가.칸);
  assert.notEqual(실림또가.회차, 실림가.회차, '실림이 같은 글이 되어 앞 회차의 열쇠를 덮지 않게 회차 값이 다르다');
  assert.ok(fs.existsSync(path.join(창고, '열쇠', `${sha256(fs.readFileSync(가.요청.실림))}.json`)));
  assert.ok(fs.existsSync(path.join(창고, '열쇠', `${sha256(fs.readFileSync(또가.요청.실림))}.json`)));
});

test('뽑기 — 잴 장이 넷을 넘으면 같은 본보기 쌍과 숨은 장 쌍으로 묶음을 나눈다(다섯이면 묶음 둘, 셋 · 둘)', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 2; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 칸: '겉의 결', 단계: '영상에서 뜬 장' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 칸: '겉의 결', 단계: '영상에서 뜬 장' }); }
  const 뿌리 = 새폴더('편뿌리');
  const 편 = path.join(뿌리, 편이름);
  const 잴 = 잴장짓기(편, ['C1', 'C2', 'C3', 'C4', 'C5'], 판, [48, 27]);
  const 요청 = 요청짓기(창고, 뿌리, { 편, 칸: [{ 칸: '겉의 결', 단계: '영상에서 뜬 장', 잴장: 잴 }] });
  const r = 본보기.뽑기(요청);
  assert.equal(r.ok, true, r.까닭);
  const 실림 = JSON.parse(fs.readFileSync(요청.실림, 'utf8')).칸[0];
  assert.equal(실림.묶음수, 2);
  assert.deepEqual(실림.잴장.map((j) => [j.컷, j.묶음]), [['C1', 1], ['C2', 1], ['C3', 1], ['C4', 2], ['C5', 2]]);
  assert.deepEqual(실림.답파일.map((x) => x.파일), ['메모/견줌_겉의결_1_1.txt', '메모/견줌_겉의결_1_2.txt', '메모/견줌_겉의결_2_1.txt', '메모/견줌_겉의결_2_2.txt']);
  assert.deepEqual(r.견줌[0].차림.map((c) => c.묶음.map((b) => b.장.length)), [[5, 4], [5, 4]]);
  const 열쇠 = 열쇠읽기(창고, 요청.실림).칸[0];
  for (const c of 열쇠.차림) {
    assert.equal(c.묶음.length, 2);
    c.묶음.forEach((b, bi) => {
      const 숨 = b.장.filter((x) => x.숨은장).map((x) => x.번호).sort((x, y) => x - y);
      assert.deepEqual(숨, [열쇠.숨은장.좋음, 열쇠.숨은장.나쁨].sort((x, y) => x - y), '묶음마다 같은 숨은 장 쌍');
      assert.deepEqual(b.장.filter((x) => x.컷).map((x) => x.컷).sort(), bi === 0 ? ['C1', 'C2', 'C3'] : ['C4', 'C5']);
    });
    const ㄱ1 = fs.readFileSync(path.join(요청.판폴더, '겉의결', c.차림, '1', 'ㄱ.png'));
    assert.deepEqual(fs.readFileSync(path.join(요청.판폴더, '겉의결', c.차림, '2', 'ㄱ.png')), ㄱ1, '묶음마다 같은 본보기 쌍');
  }
});

test('뽑기 — 판 폴더 아래 파일이나 메모 답 파일이 저장소에 올라가는 자리면 아무것도 쓰지 않는다(아직 없는 폴더는 그 아래 파일 경로로 묻는다)', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 2; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' }); }
  const 저장소 = 새폴더('저장소');
  const 초기화 = spawnSync('git', ['init', '-q', 저장소], { encoding: 'utf8', windowsHide: true });
  assert.equal(초기화.status, 0, 초기화.stderr);
  fs.writeFileSync(path.join(저장소, '.gitignore'), 'docs/마케팅/**/검수/*/판/\ndocs/마케팅/**/검수/*/메모/\n');
  const 편 = path.join(저장소, 'docs', '마케팅', 편이름);
  const 잴 = 잴장짓기(편, ['C1'], 판);
  const 칸 = [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴 }];
  const 검수 = (n) => path.join(편, '검수', `굽기전_${n}`);

  // 함정: 아직 없는 「판/」 폴더 자체를 물으면 폴더 꼴 무시 규칙이 걸리지 않는다. 그 아래 파일 경로로 물어야 걸린다
  const 묻기 = (p) => spawnSync('git', ['-C', 저장소, 'check-ignore', '-q', path.relative(저장소, p).split(path.sep).join('/')], { windowsHide: true }).status;
  assert.equal(묻기(path.join(검수(1), '판')), 1);
  assert.equal(묻기(path.join(검수(1), '판', '견줌', '감정자리', '1', '1', 'ㄱ.png')), 0);

  const 되는 = 본보기.뽑기({ 창고, 편, 컨셉: '공통', 소금: '가', 판폴더: path.join(검수(1), '판', '견줌'), 실림: path.join(검수(1), '견줌실림.json'), 칸 });
  assert.equal(되는.ok, true, 되는.까닭);
  assert.equal(되는.견줌.length, 1);
  assert.ok(fs.existsSync(path.join(검수(1), '판', '견줌', '감정자리', '1', '1', 'ㄱ.png')));

  const 열쇠전 = 열쇠수(창고);
  const 막힘들 = [
    { 판폴더: path.join(검수(2), '올라감'), 실림: path.join(검수(2), '견줌실림.json') },   // 판 폴더가 무시되지 않는 자리
    { 판폴더: path.join(검수(3), '판', '견줌'), 실림: path.join(편, '견줌실림.json') },      // 메모(편/메모/)가 무시되지 않는 자리
  ];
  for (const 자리 of 막힘들) {
    const r = 본보기.뽑기({ 창고, 편, 컨셉: '공통', 소금: '가', ...자리, 칸 });
    assert.equal(r.ok, false);
    assert.match(r.까닭, /올라갈 수 있다/);
    assert.match(r.까닭, /아무것도 쓰지 않았다/);
    assert.equal(fs.existsSync(자리.판폴더), false, '판 폴더를 만들지 않는다');
    assert.equal(fs.existsSync(자리.실림), false, '실림을 쓰지 않는다');
    assert.equal(열쇠수(창고), 열쇠전, '열쇠를 쓰지 않는다');
  }
  // 칸 폴더가 이미 있으면 덮지 않는다
  const 다시 = 본보기.뽑기({ 창고, 편, 컨셉: '공통', 소금: '나', 판폴더: path.join(검수(1), '판', '견줌'), 실림: path.join(검수(1), '견줌실림.json'), 칸 });
  assert.equal(다시.ok, false);
  assert.match(다시.까닭, /이미 있다/);
});

/* ── 더하기: 영상과 소리(ffmpeg) ── */

test('더하기 — 영상의 한 장은 그 초에서, 소리 구간은 원본 표본율 · 채널 그대로 wav(pcm_s16le)로 뜬다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 영상 = path.join(원천폴더, '영상.mp4');
  const 지음 = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-nostdin', '-y',
    '-f', 'lavfi', '-i', 'color=c=red:d=1:s=64x48:r=25', '-f', 'lavfi', '-i', 'color=c=blue:d=1:s=64x48:r=25',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=1', '-f', 'lavfi', '-i', 'sine=f=440:r=44100:d=1',
    '-filter_complex', '[0][1]concat=n=2:v=1:a=0[v];[2][3]concat=n=2:v=0:a=1[a]', '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 영상], { encoding: 'utf8', windowsHide: true });
  assert.equal(지음.status, 0, 지음.stderr);
  const 바탕 = { 창고, 컨셉: '공통', 출처: '지적열쇠-ZQX-v', 편: 편이름, 영상 };
  const 장 = (초) => 본보기.더하기({ ...바탕, 칸: '감정 자리', 쪽: '나쁨', 단계: '영상에서 뜬 장', 초 });
  const 빨강 = 장(0.96), 파랑 = 장('0:01.04');
  for (const [번호, 기대] of [[빨강.번호, [255, 0, 0]], [파랑.번호, [0, 0, 255]]]) {
    const x = png읽기(path.join(창고, `${번호}.png`));
    assert.deepEqual(x.덩이들, ['IHDR', 'IDAT', 'IEND']);
    assert.deepEqual([x.너비, x.높이], [64, 48], '창고에는 원래 크기로 둔다');
    assert.ok(Math.hypot(...x.첫화소.map((v, i) => v - 기대[i])) < 40, `${번호}번 색 ${x.첫화소}`);
  }
  assert.deepEqual(줄(창고, 파랑.번호).뽑은자리, { 경로: path.resolve(영상), 초: 1.04 });
  assert.throws(() => 장(5), /뜰 장이 없다/);

  const 소리 = (시작, 끝, 더) => 본보기.더하기({ ...바탕, 칸: '말소리', 쪽: '나쁨', 단계: '최종본에서 자른 소리', 흠: '빠르기', 시작, 끝, ...더 });
  const 말 = wav읽기(path.join(창고, `${소리(1.25, 1.75).번호}.wav`));
  assert.deepEqual([말.부호, 말.채널, 말.표본율, 말.비트], [1, 1, 44100, 16]);
  assert.deepEqual(말.덩이들, ['fmt ', 'data'], '메타데이터 덩이가 없다');
  assert.ok(Math.abs(말.초 - 0.5) < 0.03, `길이 ${말.초}`);
  for (let k = 0; k + 2205 <= 말.수; k += 2205) assert.ok(말.세기(k, k + 2205) > 0.03, `${(k / 44100).toFixed(2)}초 언저리가 조용하다(소리 구간이 밀렸다)`);
  const 고요 = wav읽기(path.join(창고, `${소리(0.25, 0.75).번호}.wav`));
  assert.ok(고요.세기(0, 고요.수) < 0.005, '말 없는 구간은 조용해야 한다');

  const 목소리 = 사인wav(path.join(원천폴더, '목소리.wav'), { 표본율: 48000, 채널: 2, 초: 1 });
  const 둘 = 본보기.더하기({ 창고, 칸: '말소리', 쪽: '좋음', 단계: '섞기 전 목소리', 컨셉: '공통', 출처: 'x', 편: 편이름, 소리: 목소리, 시작: 0.2, 끝: 0.7 });
  const 둘읽음 = wav읽기(path.join(창고, `${둘.번호}.wav`));
  assert.deepEqual([둘읽음.채널, 둘읽음.표본율, 둘읽음.비트], [2, 48000, 16], '원본 표본율 · 채널을 지킨다');
  assert.ok(Math.abs(둘읽음.초 - 0.5) < 0.01);
  const 통째 = wav읽기(path.join(창고, `${본보기.더하기({ 창고, 칸: '말소리', 쪽: '좋음', 단계: '섞기 전 목소리', 컨셉: '공통', 출처: 'y', 편: 편이름, 소리: 목소리 }).번호}.wav`));
  assert.ok(Math.abs(통째.초 - 1) < 0.01);
  assert.throws(() => 본보기.더하기({ ...바탕, 칸: '말소리', 쪽: '나쁨', 단계: '최종본에서 자른 소리', 시작: 1 }), /--시작 <초> --끝 <초>/);

  // 명령 줄(값 없이 준 --시험용은 참). 0.5초의 장은 0.96초와 같은 빨강이라 같은 칸 · 단계로는 「이미 있다」다
  const 줄수 = 색인(창고).줄.length;
  const 같은장 = 실행(['더하기', '--창고', 창고, '--칸', '감정 자리', '--쪽', '나쁨', '--단계', '영상에서 뜬 장', '--컨셉', '공통', '--출처', '만족-3', '--편', 편이름, '--영상', 영상, '--초', '0.5']);
  assert.equal(같은장.status, 0, 같은장.stderr);
  assert.match(같은장.stdout, new RegExp(`이미 있다: ${빨강.번호}번`));
  assert.equal(색인(창고).줄.length, 줄수);
  const cli = 실행(['더하기', '--창고', 창고, '--칸', '겉의 결', '--쪽', '좋음', '--단계', '영상에서 뜬 장', '--컨셉', '공통', '--출처', '만족-3', '--편', 편이름, '--영상', 영상, '--초', '0.5', '--시험용']);
  assert.equal(cli.status, 0, cli.stderr);
  const 번호 = Number((cli.stdout.match(/더했다: (\d+)번/) || [])[1]);
  assert.equal(줄(창고, 번호).시험용, true);
  assert.equal(본보기.점검({ 창고 }).ok, true);
});

test('긴 영상에서 뽑은 장은 가변 간격, 시작 시각, TS 확장자 오표기에서도 순서대로 푼 화소와 같다', ffmpeg필요, () => {
  const 원천 = 새폴더('탐색'), 창고 = 새폴더('창고');
  function 실행인자(인자) {
    const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', ...인자], { windowsHide: true });
    assert.equal(r.status, 0, String(r.stderr));
    return r.stdout;
  }
  for (const [이름, 형식] of [['가변.mp4', 'mp4'], ['방송.mp4', 'mpegts']]) {
    const 영상 = path.join(원천, 이름);
    실행인자(['-f', 'lavfi', '-i', 'testsrc2=size=96x64:rate=25:duration=9',
      '-vf', "select='not(mod(n,3))+gte(n,135)'", '-fps_mode', 'vfr', '-c:v', 'libx264',
      '-g', '48', '-output_ts_offset', '3', '-f', 형식, 영상]);
    for (const 초 of [3.001, 5.39, 5.4, 7.011, 8.92]) {
      const rgb = 실행인자(['-i', 영상, '-ss', String(초), '-frames:v', '1', '-an', '-sn',
        '-vf', 'format=rgb24', '-f', 'rawvideo', 'pipe:1']);
      assert.equal(rgb.length, 96 * 64 * 3);
      const 장 = 본보기.더하기({ 창고, 컨셉: '공통', 출처: '시험', 편: 편이름,
        칸: '감정 자리', 쪽: '좋음', 단계: '영상에서 뜬 장', 영상, 초 });
      assert.deepEqual(fs.readFileSync(path.join(창고, 장.번호 + '.png')), 본보기.png글(96, 64, rgb), 이름 + ' ' + 초);
    }
  }
});

/* ── 견줌: 답 풀기 · 채점 · 정하기 · 열린줄(장 3부 「줄의 상태와 잇기」 · 「닫히는 길」 · 「확인 풀기」) ──
 * 편 폴더 · 검수 폴더 · 견줌실림.json · 열쇠 · 메모 답 파일은 tests/fixtures/견줌나무/나무.js가 지어낸다(그림은 가짜 png 바이트, 뽑기를 거치지 않는다). */

const 나무 = require('./fixtures/견줌나무/나무.js');
const 파이썬있음 = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys'], { windowsHide: true, stdio: 'ignore' }).status === 0;
const 파이썬필요 = { skip: 파이썬있음 ? false : '파이썬이 없다' };
const 감정칸이름 = '감정 자리';
const 유지글 = { 고칠곳: '인물 얼굴 크기', 고칠법: '카메라를 가슴 위로 다가간다', 본것: '인물이 화면 아래에 작게 있다' };
const 줄표 = (편, 덧 = {}) => { const r = 본보기.열린줄({ 편, 관문: '굽기전', ...덧 }); assert.equal(r.ok, true, r.까닭); return r; };
const 상태표 = (r) => Object.fromEntries(r.줄.map((z) => [z.컷, z.상태]));
const 견결읽기 = (폴더) => JSON.parse(fs.readFileSync(path.join(폴더, '견줌결과.json'), 'utf8'));
const 줄찾기 = (결과, 컷, 칸 = 감정칸이름) => 결과.줄.find((z) => z.컷 === 컷 && z.칸 === 칸);

/** 같은 편 폴더를 파이썬(tools/컷연속성검사.py)으로 읽는다 → { 열린: {컷: 상태}, 관문: 관문결과검사의 [(등급, 글)] } */
function 파이썬읽기(편, 컷, 판수 = 3) {
  const 스크립트 = [
    'import sys, json',
    'sys.path.insert(0, sys.argv[1])',
    'import 컷연속성검사 as k',
    'a = json.load(sys.stdin)',
    'seq = json.load(open(a["표"], encoding="utf-8"))',
    'print(json.dumps({"열린": k._견줌열린줄(a["편"], "굽기전", a["컷"]), "관문": k.관문결과검사(seq, a["표"], a["컷"], a["판수"])}, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', 스크립트, path.join(__dirname, '..', 'tools')],
    { input: JSON.stringify({ 편, 표: path.join(편, '컷표.json'), 컷, 판수 }), encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 24 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('답 풀기 — 빈칸 · 전각 쌍점 · 전각 세로줄 · 목록 표시는 너그럽게, 쪽 글자 · 물은 장 · 첫 줄 · 장마다 까닭(GPT 검수 GB12)은 엄하게 읽고, 숨은 장을 틀리거나 「가를 수 없음」이라 하면 그 차림을 버린다', () => {
  const 물은 = [{ 이름: '장01.png', 컷: 'C1' }, { 이름: '장02.png', 숨은장: '좋음', 번호: 3 }, { 이름: '장03.png', 숨은장: '나쁨', 번호: 4 }];
  const 풀기 = (글, 좋은쪽 = 'ㄱ') => 본보기.답풀기(글, 물은, 좋은쪽);
  const r = 풀기('﻿ㄱ은 가깝고 ㄴ은 멀다\r\n\r\n장01: ㄴ | 인물이 멀다\r\n- 장 02.png ： ㄱ ｜ 가깝다\r\n장3:ㄴ|멀다\r\n');
  assert.equal(r.받음, true);
  assert.deepEqual([...r.쪽], [['장01.png', 'ㄴ'], ['장02.png', 'ㄱ'], ['장03.png', 'ㄴ']]);
  assert.equal(풀기('차이 한 줄\n장01: 가를 수 없음 | 모르겠다\n장02: ㄴ | 가깝다\n장03: ㄱ | 멀다', 'ㄴ').쪽.get('장01.png'), '모름', '잴 장의 「가를 수 없음」은 받는다');
  const 깨짐 = [
    '장01: ㄱ\n장02: ㄱ\n장03: ㄴ',                       // 차이 줄이 없다(첫 줄이 장 줄)
    '차이\n장01: ㄱ쪽\n장02: ㄱ\n장03: ㄴ',               // 쪽 글자가 다르다
    '차이\n장01: ᄀ\n장02: ㄱ\n장03: ㄴ',             // 첫소리 자모(U+1100)는 ㄱ이 아니다
    '차이\n장01: ㄱ\n장02: ㄱ',                           // 물은 장이 빠졌다
    '차이\n장01: ㄱ\n장02: ㄱ\n장03: ㄴ\n장04: ㄱ',       // 묻지 않은 장
    '차이\n장01: ㄱ\n장01: ㄴ\n장02: ㄱ\n장03: ㄴ',       // 한 장에 두 번
    '차이\n장01: ㄱ\n장02: ㄱ\n장03: ㄴ\n잘 모르겠다',     // 장 줄이 아닌 줄
    '차이 한 줄',                                         // 장 줄이 없다
    '차이\n장01: ㄱ | 가\n장02: ㄱ\n장03: ㄴ | 다',       // 까닭이 빠진 장 줄(GPT 검수 GB12)
    '차이\n장01: ㄱ | 가\n장02: ㄱ |   \n장03: ㄴ | 다',   // 세로줄 뒤가 빈 까닭
  ];
  for (const 글 of 깨짐) assert.deepEqual(풀기(글), { 받음: false, 갈래: '꼴 깨짐' }, JSON.stringify(글));
  for (const 글 of ['차이\n장01: ㄱ | 가\n장02: ㄴ | 나\n장03: ㄴ | 다', '차이\n장01: ㄱ | 가\n장02: ㄱ | 나\n장03: ㄱ | 다', '차이\n장01: ㄱ | 가\n장02: 가를 수 없음 | 나\n장03: ㄴ | 다']) {
    assert.deepEqual(풀기(글), { 받음: false, 갈래: '숨은 장 틀림' }, JSON.stringify(글));
  }
});

test('채점 — 실림이 없으면 아무것도 쓰지 않고 0, 열쇠가 없거나 답 파일이 하나도 없으면 아무것도 쓰지 않고 2, 실림이나 그 회차의 견줌결과가 깨졌으면 덮지 않고 1', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const 폴더 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const 보고전 = fs.readFileSync(path.join(폴더, '보고.md'));
  const 그대로 = () => {
    assert.equal(fs.existsSync(path.join(폴더, '견줌결과.json')), false, '견줌결과를 쓰지 않는다');
    assert.deepEqual(fs.readFileSync(path.join(폴더, '보고.md')), 보고전, '보고를 고치지 않는다');
  };
  const 없음 = 본보기.채점({ 출력: 폴더, 창고 });
  assert.equal(없음.코드, 0);
  assert.match(없음.글.join('\n'), /실린 것이 없다/);
  그대로();
  const { 열쇠 } = 나무.싣기(폴더, null, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
  나무.답쓰기(폴더, 열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  const 열쇠없음 = 본보기.채점({ 출력: 폴더, 창고 });
  assert.equal(열쇠없음.코드, 2);
  assert.match(열쇠없음.글.join('\n'), /열쇠가 없다.*아무것도 쓰지 않았다/);
  그대로();
  assert.equal(실행(['채점', 폴더, '--창고', 창고]).status, 2);
  // 열쇠를 놓고 메모를 지우면 답 파일이 하나도 없다
  fs.mkdirSync(path.join(창고, '열쇠'), { recursive: true });
  fs.writeFileSync(path.join(창고, '열쇠', `${열쇠.실림지문}.json`), JSON.stringify(열쇠));
  fs.rmSync(path.join(폴더, '메모'), { recursive: true });
  const 답없음 = 본보기.채점({ 출력: 폴더, 창고 });
  assert.equal(답없음.코드, 2);
  assert.match(답없음.글.join('\n'), /답 파일이 하나도 없다/);
  그대로();
  // 깨진 견줌결과 · 깨진 실림은 덮지 않는다(1)
  나무.답쓰기(폴더, 열쇠, {});
  fs.writeFileSync(path.join(폴더, '견줌결과.json'), '{ 깨진');
  assert.throws(() => 본보기.채점({ 출력: 폴더, 창고 }), (e) => e instanceof 본보기.사용오류 && /견줌결과.json이 깨졌다/.test(e.message));
  assert.equal(fs.readFileSync(path.join(폴더, '견줌결과.json'), 'utf8'), '{ 깨진');
  fs.rmSync(path.join(폴더, '견줌결과.json'));
  const 실림파일 = path.join(폴더, '견줌실림.json');
  const 실림바이트 = fs.readFileSync(실림파일);
  fs.writeFileSync(실림파일, '[');
  const 깨진실림 = 실행(['채점', 폴더, '--창고', 창고]);
  assert.equal(깨진실림.status, 1);
  assert.match(깨진실림.stderr, /견줌실림.json이 깨졌다/);
  그대로();
  fs.writeFileSync(실림파일, 실림바이트);
  const 됨 = 실행(['채점', 폴더, '--창고', 창고, '--json']);
  assert.equal(됨.status, 0, 됨.stderr);
  assert.equal(JSON.parse(됨.stdout).코드, 0);
});

test('채점 — 답 파일 일부 없음 · 꼴 깨짐 · 숨은 장 틀림은 그 묶음의 그 차림만 버리고, 둘 다 나쁜 쪽(감정 자리는 확인 · 겉의 결은 P2) · 갈림 · 한 차림 · 믿을 수 없음을 가른다. 결과.json은 한 바이트도 바꾸지 않고, 숨은 장의 답과 까닭은 견줌결과와 보고에 싣지 않는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 컷 = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];
  const 편 = 나무.편짓기(뿌리, { 컷 });
  const 폴더 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: 컷, 견줌칸: [...나무.견줌칸(감정칸이름, 3), ...나무.견줌칸('겉의 결')] });
  const { 열쇠 } = 나무.싣기(폴더, 창고, [
    { 칸: 감정칸이름, 잴장: [{ 컷: 'C1', 묶음: 1 }, { 컷: 'C2', 묶음: 1 }, { 컷: 'C3', 묶음: 2 }, { 컷: 'C4', 묶음: 2 }, { 컷: 'C5', 묶음: 3 }] },
    { 칸: '겉의 결', 잴장: [{ 컷: 'C6' }, { 컷: 'C7' }] },
  ]);
  나무.답쓰기(폴더, 열쇠, {
    [감정칸이름]: { C1: ['나쁨', '나쁨'], C2: ['좋음', '나쁨'], C3: ['나쁨', '나쁨'], C4: ['좋음', '좋음'], C5: ['나쁨', '나쁨'] },
    '겉의 결': { C6: ['나쁨', '나쁨'], C7: ['모름', '모름'] },
  }, { [`${감정칸이름}|2|2`]: '없음', [`${감정칸이름}|1|3`]: '꼴깨짐', [`${감정칸이름}|2|3`]: '숨은틀림' });
  const 결과전 = fs.readFileSync(path.join(폴더, '결과.json'));
  const r = 본보기.채점({ 출력: 폴더, 창고 });
  assert.equal(r.코드, 0, r.글.join('\n'));
  const 글 = r.글.join('\n');
  assert.match(글, /채점했다: 감정 자리 — 차림 받음 3\/6\(버림: 답 없음 1 · 꼴 깨짐 1 · 숨은 장 틀림 1\)/);
  assert.match(글, /채점했다: 겉의 결 — 차림 받음 2\/2\n/);
  assert.match(글, /확인 C1 — .*장0\d\.png\(견준 두 장은 같은 폴더의 ㄱ\.png · ㄴ\.png, 까닭은 메모\/견줌_감정자리_1_1\.txt\)/);
  assert.match(글, /겉의 결 고칠 목록\(P2\): C6/);
  assert.deepEqual(fs.readFileSync(path.join(폴더, '결과.json')), 결과전, '채점은 결과.json을 바꾸지 않는다');

  const 결 = 견결읽기(폴더);
  assert.deepEqual(Object.keys(결), ['판', '실림지문', '묶음', '줄', '못가린줄']);
  assert.deepEqual(결.묶음.map((m) => [m.칸, m.묶음, m.차림, m.받음, m.버린갈래]), [
    [감정칸이름, 1, '1', true, null], [감정칸이름, 1, '2', true, null],
    [감정칸이름, 2, '1', true, null], [감정칸이름, 2, '2', false, '답 없음'],
    [감정칸이름, 3, '1', false, '꼴 깨짐'], [감정칸이름, 3, '2', false, '숨은 장 틀림'],
    ['겉의 결', 1, '1', true, null], ['겉의 결', 1, '2', true, null],
  ]);
  const 나 = '나쁜 쪽', 좋 = '좋은 쪽';
  assert.deepEqual(결.줄.map((z) => [z.칸, z.컷, z.가린쪽, z.상태]), [
    [감정칸이름, 'C1', [나, 나], '확인'],
    [감정칸이름, 'C2', [좋, 나], null],
    [감정칸이름, 'C3', [나, null], null],
    [감정칸이름, 'C4', [좋, null], null],
    [감정칸이름, 'C5', [null, null], null],
    ['겉의 결', 'C6', [나, 나], null],
    ['겉의 결', 'C7', ['가를 수 없음', '가를 수 없음'], null],
  ]);
  assert.equal(줄찾기(결, 'C1').이름, '견줌-감정자리-C1');
  assert.equal(줄찾기(결, 'C1').장지문, 나무.그림지문(편, 'C1'));
  assert.deepEqual(결.못가린줄, []);
  // 한 차림 · 갈림 · 믿을 수 없음은 줄의 상태로 적지 않는다. 다만 두 차림을 다 받지 못했고 앞 상태도 없는 컷(C3 · C4 한 차림, C5 둘 다 버림)은
  // 판정이 하나도 없으니 열린 줄에서 빠지지 않고 채점 전으로 선다(GPT 6.2 재검수 GC4). 두 차림을 다 받아 갈린 C2는 서지 않는다
  assert.deepEqual(상태표(줄표(편)), { C1: '확인', C3: '채점 전', C4: '채점 전', C5: '채점 전' });

  // 보고.md — 워크플로가 쓴 본문은 그대로 두고 맨 위 한 줄과 견줌 절만 쓴다
  const 보고 = fs.readFileSync(path.join(폴더, '보고.md'), 'utf8');
  assert.match(보고, /^# 굽기 전 검수\n견줌으로 서 있는 컷 4: C1\(확인\) · C3\(채점 전\) · C4\(채점 전\) · C5\(채점 전\) <!-- 견줌 맨위 -->\n\n워크플로가 쓴 본문\.\n/);
  assert.match(보고, /<!-- 견줌 절 시작 -->\n## 견줌\n/);
  assert.match(보고, /\| 견줌-감정자리-C1 \| 나쁜 쪽 · 나쁜 쪽 \| 확인 \|/);
  assert.match(보고, /겉의 결 고칠 목록\(P2, 두 차림 모두 나쁜 쪽\): C6/);
  assert.match(보고, /참고\(한 차림만 받았거나 두 차림이 갈림\): 감정 자리 C2 · 감정 자리 C3 · 감정 자리 C4 · 겉의 결 C7/);
  assert.match(보고, /믿을 수 없음\(두 차림이 모두 버려짐\): 감정 자리 C5/);
  const 결글 = fs.readFileSync(path.join(폴더, '견줌결과.json'), 'utf8');
  for (const [이름, 값] of [['견줌결과.json', 결글], ['보고.md', 보고]]) {
    for (const 낱 of ['지어낸 까닭', '인물이 멀다', 'ㄱ', 'ㄴ', '숨은장', '"번호"', '좋은쪽']) assert.ok(!값.includes(낱), `${이름}에 「${낱}」이(가) 있다`);
  }
  // 다시 돌려도 한 벌이다
  assert.equal(본보기.채점({ 출력: 폴더, 창고 }).코드, 0);
  assert.equal(fs.readFileSync(path.join(폴더, '보고.md'), 'utf8'), 보고);
});

test('채점 — 앞 상태가 확인이면 둘 다 좋은 쪽에 닫힘, 유지인 줄은 닫지도 확인으로 되돌리지도 않고 「고쳐진 것으로 보임」만 붙이며, 다시 물어 못 가린 줄은 상태를 적지 않고 「못가린줄」에 남긴다. 다시 돌려도 정하기가 적은 줄은 남는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 컷 = ['C1', 'C2', 'C3', 'C4'];
  const 편 = 나무.편짓기(뿌리, { 컷 });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: 컷, 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: 컷.map((c) => ({ 컷: c })) }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: Object.fromEntries(컷.map((c) => [c, ['나쁨', '나쁨']])) });
  assert.equal(본보기.채점({ 출력: f1, 창고 }).코드, 0);
  assert.deepEqual(상태표(줄표(편)), { C1: '확인', C2: '확인', C3: '확인', C4: '확인' });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', 상태: '유지', ...유지글 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C3', 상태: '유지', ...유지글 });
  for (const c of 컷) 나무.그림바꾸기(편, c);
  const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 앞결과: path.join(f1, '결과.json'), 컷별: 컷, 견줌칸: 나무.견줌칸(감정칸이름) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: 컷.map((c) => ({ 컷: c })) }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C1: ['좋음', '좋음'], C2: ['좋음', '좋음'], C3: ['나쁨', '나쁨'], C4: ['좋음', '나쁨'] } });
  const r = 본보기.채점({ 출력: f2, 창고 });
  assert.match(r.글.join('\n'), /다시 물었으나 못 가린 줄\(앞 상태 그대로\): 견줌-감정자리-C4/);
  const 결 = 견결읽기(f2);
  assert.deepEqual(결.줄.map((z) => [z.컷, z.상태, z.붙임]), [['C1', '닫힘', null], ['C2', '유지', '고쳐진 것으로 보임'], ['C3', '유지', null], ['C4', null, null]]);
  for (const c of ['C2', 'C3']) for (const [k, v] of Object.entries(유지글)) assert.equal(줄찾기(결, c)[k], v, `${c}의 ${k}는 유지 줄에서 옮겨 적는다`);
  assert.deepEqual(결.못가린줄, ['견줌-감정자리-C4']);
  const 열림 = 줄표(편);
  assert.deepEqual(열림.줄.map((z) => [z.컷, z.상태, z.열림, z.폴더]), [
    ['C1', '닫힘', false, '굽기전_20261205-1200'], ['C2', '유지', true, '굽기전_20261205-1200'],
    ['C3', '유지', true, '굽기전_20261205-1200'], ['C4', '확인', true, '굽기전_20261205-1000'],
  ]);
  assert.equal(열림.줄[1].붙임, '고쳐진 것으로 보임');
  // 검수 세션이 새 장을 열어 고쳐졌다고 정한다 — 다시 채점해도 정하기의 값이 남는다
  const 정 = 본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C2', 상태: '고쳐짐' });
  assert.equal(정.줄.상태, '고쳐짐');
  assert.equal(정.줄.정한길, '채점 뒤');
  assert.equal(정.줄.고칠곳, 유지글.고칠곳, '고쳐짐은 유지 줄의 고칠 곳을 옮겨 적는다');
  assert.equal(본보기.채점({ 출력: f2, 창고 }).코드, 0);
  const 또 = 줄찾기(견결읽기(f2), 'C2');
  assert.equal(또.상태, '고쳐짐');
  assert.equal(또.정한때, 정.줄.정한때);
  assert.deepEqual(또.가린쪽, ['좋은 쪽', '좋은 쪽'], '장 지문과 가린 쪽은 이번 채점의 값');
  assert.deepEqual(상태표(줄표(편)), { C1: '닫힘', C2: '고쳐짐', C3: '유지', C4: '확인' });
  // 앞 회차에 정하면 뒤 회차가 적은 줄이라 거절하고, 유지는 기각으로 바로 닫지 않는다
  assert.throws(() => 본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' }), /뒤 회차 굽기전_20261205-1200/);
  assert.throws(() => 본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C3', 상태: '기각' }), /지금 상태는 유지/);
});

test('채점 — 줄끝이 CRLF로 바뀌거나 BOM이 붙은 실림도 같은 지문으로 열쇠를 찾고, 열린줄도 그 회차를 채점한 것으로 읽는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const 폴더 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s = 나무.싣기(폴더, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }], { 줄끝: 'CRLF' });
  const 실림파일 = path.join(폴더, '견줌실림.json');
  assert.ok(fs.readFileSync(실림파일, 'utf8').includes('\r\n'));
  fs.writeFileSync(실림파일, `﻿${fs.readFileSync(실림파일, 'utf8')}`);
  assert.equal(본보기.실림글지문(fs.readFileSync(실림파일, 'utf8')), s.실림지문);
  나무.답쓰기(폴더, s.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  assert.equal(본보기.채점({ 출력: 폴더, 창고 }).코드, 0);
  assert.equal(견결읽기(폴더).실림지문, s.실림지문);
  assert.deepEqual(상태표(줄표(편)), { C1: '확인' });
});

test('정하기 — 유지에는 고칠 곳 · 고칠 법 · 본 것을 모두 받고, 고칠 곳 · 고칠 법은 유지에만, 고쳐짐은 유지에서만 닫는다. ㄱ · ㄴ 홑낱자나 「본보기」가 든 글과 여러 줄 글은 받지 않는다(1)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  const 이름 = '견줌-감정자리-C1';
  const 정 = (덧) => 본보기.정하기({ 출력: f1, 줄이름: 이름, ...덧 });
  const 거절 = [
    [{ 상태: '유지', 고칠곳: 유지글.고칠곳, 고칠법: 유지글.고칠법 }, /유지에는 --고칠곳 · --고칠법 · --본것/],
    [{ 상태: '유지', ...유지글, 고칠곳: 'ㄱ 쪽처럼 얼굴을 키운다' }, /ㄱ · ㄴ 홑낱자나 「본보기」/],
    [{ 상태: '유지', ...유지글, 본것: 'ㄴ이 더 가깝다' }, /ㄱ · ㄴ 홑낱자나 「본보기」/],
    [{ 상태: '유지', ...유지글, 고칠법: '본 보기처럼 다가간다' }, /ㄱ · ㄴ 홑낱자나 「본보기」/],
    [{ 상태: '유지', ...유지글, 고칠법: '한 줄\n두 줄' }, /한 줄로/],
    [{ 상태: '기각', 고칠곳: '얼굴' }, /유지에만/],
    [{ 상태: '고쳐짐' }, /고쳐짐는 지금 상태가 유지일 때만/],
    [{ 상태: '닫힘' }, /유지 · 기각 · 고쳐짐/],
  ];
  const 전 = fs.readFileSync(path.join(f1, '견줌결과.json'));
  for (const [덧, 꼴] of 거절) {
    assert.throws(() => 정(덧), (e) => e instanceof 본보기.사용오류 && 꼴.test(e.message), JSON.stringify(덧));
    assert.deepEqual(fs.readFileSync(path.join(f1, '견줌결과.json')), 전, '거절하면 쓰지 않는다');
  }
  assert.throws(() => 본보기.정하기({ 출력: f1, 줄이름: '견줌-겉의결-C1', 상태: '기각' }), /감정 자리 줄만/);
  const 막힘 = 실행(['정하기', f1, 이름, '유지', '--고칠곳', '본보기 쪽으로', '--고칠법', '다가간다', '--본것', '멀다']);
  assert.equal(막힘.status, 1);
  assert.match(막힘.stderr, /정하지 않았다/);
  // 명령 줄로 유지 → 상태와 글이 남는다
  const 유 = 실행(['정하기', f1, 이름, '유지', '--고칠곳', 유지글.고칠곳, '--고칠법', 유지글.고칠법, '--본것', 유지글.본것]);
  assert.equal(유.status, 0, 유.stderr);
  assert.match(유.stdout, /정했다: 견줌-감정자리-C1 → 유지\(채점 뒤, 앞 상태 확인\)/);
  const 유줄 = 줄찾기(견결읽기(f1), 'C1');
  assert.deepEqual(Object.fromEntries(Object.keys(유지글).map((k) => [k, 유줄[k]])), 유지글);
  assert.deepEqual(유줄.가린쪽, ['나쁜 쪽', '나쁜 쪽'], '채점이 적은 가린 쪽은 그대로 둔다');
  assert.throws(() => 정({ 상태: '기각' }), /지금 상태는 유지/);
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', 상태: '기각' });
  assert.deepEqual(상태표(줄표(편)), { C1: '유지', C2: '기각' });
  const 고 = 정({ 상태: '고쳐짐', 본것: '얼굴이 화면 절반을 채운다' });
  assert.equal(고.줄.고칠곳, 유지글.고칠곳);
  assert.equal(고.줄.본것, '얼굴이 화면 절반을 채운다');
  assert.deepEqual(줄표(편).열린컷, []);
  assert.equal(실행(['열린줄', 편, '--관문', '굽기전']).status, 0);
  const 보고 = fs.readFileSync(path.join(f1, '보고.md'), 'utf8');
  assert.match(보고, /견줌으로 서 있는 컷 없음 <!-- 견줌 맨위 -->/);
  assert.match(보고, /\| 견줌-감정자리-C1 \| 나쁜 쪽 · 나쁜 쪽 \| 고쳐짐, 정하기 채점 뒤 \| 인물 얼굴 크기 \|/);
});

test('정하기 — 견줌결과가 없는 회차에는 새로 만들되 실림 지문을 적지 않아 정하지 않은 컷의 채점 전은 풀리지 않고, 뒤 회차가 지금 상태를 적은 줄은 그 회차에 정하라고 한다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f1, null, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전', C2: '채점 전' });
  const 정 = 본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '유지', ...유지글 });
  assert.equal(정.줄.정한길, '그림만');
  assert.deepEqual(정.줄.가린쪽, [null, null]);
  assert.equal(정.줄.장지문, 나무.그림지문(편, 'C1'));
  assert.equal('실림지문' in 견결읽기(f1), false);
  assert.deepEqual(상태표(줄표(편)), { C1: '유지', C2: '채점 전' });
  // 뒤 회차가 C2를 다시 실었다 — 앞 회차에는 정하지 않는다
  const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 컷별: ['C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f2, null, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C2' }] }]);
  assert.throws(() => 본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', 상태: '기각' }), /뒤 회차 굽기전_20261205-1200/);
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C2', 상태: '기각' });
  assert.deepEqual(상태표(줄표(편)), { C1: '유지', C2: '기각' });
  // 결과.json이 없는 폴더에는 정하지 않는다(열린줄은 결과가 있는 폴더만 읽는다)
  const 빈 = path.join(편, '검수', '굽기전_20261205-1300');
  fs.mkdirSync(빈);
  assert.throws(() => 본보기.정하기({ 출력: 빈, 줄이름: '견줌-감정자리-C1', 상태: '기각' }), /결과\.json\)가 없다/);
});

test('열린줄 — 다시 적히지 않은 줄은 그대로, 닫힘 · 기각 · 고쳐짐만 닫고, 실림 지문이 달라지면 적히지 않은 컷은 채점 전, 겉의 결만 실린 컷과 지금 컷표에 없는 컷은 세우지 않는다. 열린 줄이 있으면 끝 코드 2', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2', 'C3', 'C4', 'C5'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2', 'C3', 'C4', 'C5', 'C9'], 견줌칸: [...나무.견줌칸(감정칸이름, 2), ...나무.견줌칸('겉의 결')] });
  const s1 = 나무.싣기(f1, 창고, [
    { 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }, { 컷: 'C3' }, { 컷: 'C4', 묶음: 2 }, { 컷: 'C9', 지문: 'a'.repeat(64), 묶음: 2 }] },
    { 칸: '겉의 결', 잴장: [{ 컷: 'C5' }] },
  ]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: Object.fromEntries(['C1', 'C2', 'C3', 'C4', 'C9'].map((c) => [c, ['나쁨', '나쁨']])), '겉의 결': { C5: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', 상태: '기각' });
  assert.deepEqual(상태표(줄표(편)), { C1: '확인', C2: '기각', C3: '확인', C4: '확인' }, 'C5(겉의 결만)와 지금 컷표에 없는 C9는 세지 않는다');
  // 컷표를 따로 주면 그 표의 컷과 차례로 센다
  const 옛표 = path.join(뿌리, '옛컷표.json');
  fs.writeFileSync(옛표, JSON.stringify({ detail: [{ cut: 'C9' }, { cut: 'C1' }] }));
  assert.deepEqual(줄표(편, { 컷표: 옛표 }).줄.map((z) => [z.컷, z.상태]), [['C9', '확인'], ['C1', '확인']]);
  // 다시 회차 — C1은 둘 다 좋은 쪽(닫힘), C3은 갈림(적히지 않음 · 앞 상태 그대로), C4는 묻지 않음(그대로)
  for (const c of ['C1', 'C3']) 나무.그림바꾸기(편, c);
  const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 앞결과: path.join(f1, '결과.json'), 컷별: ['C1', 'C3'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C3' }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C1: ['좋음', '좋음'], C3: ['좋음', '나쁨'] } });
  본보기.채점({ 출력: f2, 창고 });
  const 둘째 = 줄표(편);
  assert.deepEqual(상태표(둘째), { C1: '닫힘', C2: '기각', C3: '확인', C4: '확인' });
  assert.deepEqual(둘째.회차, ['굽기전_20261205-1000', '굽기전_20261205-1200']);
  // 가린 장 — 새것부터, 그 실림으로 채점해 두 차림이 모두 받아진 장만(판 도구가 이어갈 장을 고를 때 읽는다)
  assert.deepEqual(둘째.가린장[감정칸이름].C1.map((x) => [x.폴더, x.지문 === 나무.그림지문(편, 'C1'), x.상태, x.가린쪽]), [
    ['굽기전_20261205-1200', true, '닫힘', ['좋은 쪽', '좋은 쪽']], ['굽기전_20261205-1000', false, '확인', ['나쁜 쪽', '나쁜 쪽']],
  ]);
  assert.equal(둘째.가린장['겉의 결'].C5.length, 1);
  // 채점 뒤 실림이 바뀌었다(지문이 다르다) — 앞 채점이 적은 C1의 닫힘도 새 실림의 상태가 아니라 C1 · C3 모두 채점 전(GPT 검수 GB8)
  const 실림파일 = path.join(f2, '견줌실림.json');
  fs.writeFileSync(실림파일, fs.readFileSync(실림파일, 'utf8').replace('"판": 1', '"판": 1 '));
  const r = 줄표(편);
  assert.deepEqual(상태표(r), { C1: '채점 전', C2: '기각', C3: '채점 전', C4: '확인' });
  assert.deepEqual(r.열린컷, [{ 컷: 'C1', 까닭: '채점 전', 줄: ['견줌-감정자리-C1'] }, { 컷: 'C3', 까닭: '채점 전', 줄: ['견줌-감정자리-C3'] }, { 컷: 'C4', 까닭: '확인', 줄: ['견줌-감정자리-C4'] }]);
  const cli = 실행(['열린줄', 편, '--관문', '굽기전', '--json']);
  assert.equal(cli.status, 2, cli.stderr);
  assert.deepEqual(Object.keys(JSON.parse(cli.stdout)).sort(), ['가린장', '관문', '열린컷', '줄', '회차'].sort());
  const 글 = 실행(['열린줄', 편, '--관문', '굽기전']);
  assert.equal(글.status, 2);
  assert.match(글.stdout, /견줌으로 서 있는 컷 3: C1\(채점 전\) · C3\(채점 전\) · C4\(확인\)/);
  // 남은 셋을 정하면 끝 코드 0
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C3', 상태: '기각' });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C4', 상태: '기각' });
  assert.equal(실행(['열린줄', 편, '--관문', '굽기전']).status, 0);
  assert.equal(실행(['열린줄', 편, '--관문', '마감']).status, 0, '마감 관문 폴더가 없으면 열린 줄도 없다');
});

test('열린줄 — 결과에 견줌 칸(감정 자리 항목, 또는 잇기만 한 회차의 빈 목록)이 있는데 실림이 없으면 그 결과의 컷을 견줌 파일 없음으로 세우고, 견줌을 실은 전체 회차가 오면 풀린다. 다시 회차는 실어 채점해 두 차림이 받아진 컷만 푼다. 겉의 결 항목만 있어도 세운다(감정 자리가 이어감으로만 실렸을 수 있다 — GPT 검수 GE6)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 컷 = ['C1', 'C2', 'C3'];
  const 편 = 나무.편짓기(뿌리, { 컷 });
  나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: 컷, 견줌칸: 나무.견줌칸(감정칸이름) });   // 견줌실림.json이 올라가지 않았다
  assert.deepEqual(상태표(줄표(편)), { C1: '견줌 파일 없음', C2: '견줌 파일 없음', C3: '견줌 파일 없음' });
  // 다시 회차가 C1 · C2를 실어 채점 — C1은 두 차림이 받아져 풀리고 C2는 한 차림이 버려져 그대로
  const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름, 2) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2', 묶음: 2 }] }]);
  나무.답쓰기(f2, s2.열쇠, {}, { [`${감정칸이름}|2|2`]: '없음' });
  본보기.채점({ 출력: f2, 창고 });
  assert.deepEqual(상태표(줄표(편)), { C2: '견줌 파일 없음', C3: '견줌 파일 없음' });
  // 견줌을 실은 전체 회차가 오면 견줌 파일 없음은 모두 풀린다(그 회차에 실렸는데 채점하지 않은 C3은 채점 전)
  const f3 = 나무.회차(편, { 이름: '굽기전_20261205-1400', 컷별: 컷, 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f3, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C3' }] }]);
  assert.deepEqual(상태표(줄표(편)), { C3: '채점 전' });
  // 검수자 없이 잇기만 한 회차의 빈 「견줌」도 실은 회차라는 표식이다 · 겉의 결 항목만 있어도 실림이 없으면 세운다(GE6) · 「견줌」이 없으면 견줌 흔적도 없다
  const 둘째 = 나무.편짓기(뿌리, { 컷, 폴더이름: '둘째편' });
  나무.회차(둘째, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: [] });
  assert.deepEqual(상태표(줄표(둘째)), { C1: '견줌 파일 없음', C2: '견줌 파일 없음' });
  const 셋째 = 나무.편짓기(뿌리, { 컷, 폴더이름: '셋째편' });
  나무.회차(셋째, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸('겉의 결') });
  assert.deepEqual(상태표(줄표(셋째)), { C1: '견줌 파일 없음', C2: '견줌 파일 없음' });
  assert.equal(줄표(셋째).견줌있음, true);
  const 넷째 = 나무.편짓기(뿌리, { 컷, 폴더이름: '넷째편' });
  나무.회차(넷째, { 이름: '굽기전_20261205-1000', 컷별: ['C1'] });
  assert.deepEqual(줄표(넷째).줄, []);
  assert.equal(줄표(넷째).견줌있음, false);
});

test('본보기 나무 — 여섯 길(다시 적히지 않음 · 못 가림 · 닫힘 · 유지에 「고쳐진 것으로 보임」 · 기각 뒤 다시 확인 · 줄 없음)과 채점 전 · 견줌 파일 없음을 열린줄(Node)과 내기 관문의 관문결과검사(파이썬)가 같은 답으로 읽는다', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 컷 = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'];
  const 편 = 나무.편짓기(뿌리, { 컷 });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: 컷.slice(0, 6), 견줌칸: 나무.견줌칸(감정칸이름, 2) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map((c, i) => ({ 컷: c, 묶음: i < 3 ? 1 : 2 })) }], { 줄끝: 'CRLF' });
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'], C3: ['좋음', '좋음'], C4: ['나쁨', '나쁨'], C5: ['나쁨', '나쁨'], C6: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C5', 상태: '유지', ...유지글 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C6', 상태: '기각' });
  for (const c of ['C2', 'C4', 'C5', 'C6']) 나무.그림바꾸기(편, c);
  const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 앞결과: path.join(f1, '결과.json'), 컷별: ['C2', 'C4', 'C5', 'C6'], 견줌칸: 나무.견줌칸(감정칸이름, 2) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C2', 묶음: 1 }, { 컷: 'C4', 묶음: 2 }, { 컷: 'C5', 묶음: 2 }, { 컷: 'C6', 묶음: 2 }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C2: ['좋음', '좋음'], C4: ['좋음', '좋음'], C5: ['좋음', '좋음'], C6: ['나쁨', '나쁨'] } }, { [`${감정칸이름}|2|1`]: '숨은틀림' });
  본보기.채점({ 출력: f2, 창고 });
  const f3 = 나무.회차(편, { 이름: '굽기전_20261205-1400', 다시: true, 앞결과: path.join(f2, '결과.json'), 컷별: ['C7'], 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f3, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C7' }] }]);   // 채점하지 않았다
  const f4 = 나무.회차(편, { 이름: '굽기전_20261205-1600', 다시: true, 앞결과: path.join(f3, '결과.json'), 컷별: ['C8'], 견줌칸: 나무.견줌칸(감정칸이름) });   // 실림이 빠졌다

  const 기대 = { C1: '확인', C2: '확인', C4: '닫힘', C5: '유지', C6: '확인', C7: '채점 전', C8: '견줌 파일 없음' };
  const 노드 = 줄표(편);
  assert.deepEqual(상태표(노드), 기대);
  assert.equal(노드.줄.find((z) => z.컷 === 'C5').붙임, '고쳐진 것으로 보임');
  const 파 = 파이썬읽기(편, 컷);
  assert.deepEqual(파.열린, 기대, '파이썬이 같은 편 폴더를 같은 상태로 읽는다');
  assert.equal(파.관문.length, 1);
  const [등급, 글] = 파.관문[0];
  assert.equal(등급, '걸림');
  assert.ok(글.includes('견줌으로 서 있는 컷 C1(확인) · C2(확인) · C5(유지) · C6(확인) — 확인은 검수 세션이 그 장과 견준 두 장을 열어 tools/관문본보기.js 정하기로'), 글);
  assert.ok(글.includes('견줌 채점 전인 컷 C7 — 검수 세션에 넘겨 tools/관문본보기.js 채점 <검수 폴더>를'), 글);
  assert.ok(글.includes('견줌 파일이 없는 컷 C8 — 검수 세션에 넘긴다'), 글);
  assert.equal(파이썬읽기(편, 컷, 2).관문[0][0], '주의', '판 둘 이하는 주의');
  assert.deepEqual(노드.열린컷.map((x) => x.컷), ['C1', 'C2', 'C5', 'C6', 'C7', 'C8']);

  // 모두 정한 뒤에는 두 구현 모두 서 있는 컷이 없다
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', 상태: '기각' });
  // f1의 기각은 바꾸기 전 장(첫 그림)에 내린 판정이다 — f2에 실린 새 장은 한 차림만 받아 아무도 가리지 않았으니 채점 전으로 선다(GPT 검수 GC3)
  assert.equal(상태표(줄표(편)).C2, '채점 전');
  assert.equal(파이썬읽기(편, 컷).열린.C2, '채점 전');
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C2', 상태: '기각' });
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C5', 상태: '고쳐짐' });
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C6', 상태: '유지', ...유지글 });
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C6', 상태: '고쳐짐' });
  본보기.정하기({ 출력: f3, 줄이름: '견줌-감정자리-C7', 상태: '기각' });
  본보기.정하기({ 출력: f4, 줄이름: '견줌-감정자리-C8', 상태: '기각' });
  const 닫힌 = { C1: '기각', C2: '기각', C4: '닫힘', C5: '고쳐짐', C6: '고쳐짐', C7: '기각', C8: '기각' };
  assert.deepEqual(상태표(줄표(편)), 닫힌);
  const 파2 = 파이썬읽기(편, 컷);
  assert.deepEqual(파2.열린, 닫힌);
  assert.deepEqual(파2.관문, []);
});

test('뽑기 — 잴 장이 비고 이어갈 장만 있는 칸은 뜨지 않고(ffmpeg 없이) 차림이 빈 견줌으로 싣고, 채점이 그 장에 내려진 가장 나중 판정을 앞 회차에서 찾아 잇는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  손창고(창고, []);
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const 첫그림 = fs.readFileSync(path.join(편, '정지', 'C1.png'));
  const 첫지문 = 나무.그림지문(편, 'C1');
  const f1 = 나무.회차(편, { 이름: '굽기전_20261205-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  나무.그림바꾸기(편, 'C1');
  const f2 = 나무.회차(편, { 이름: '굽기전_20261205-1200', 다시: true, 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f2, s2.열쇠, {});
  본보기.채점({ 출력: f2, 창고 });
  assert.deepEqual(상태표(줄표(편)), { C1: '닫힘', C2: '확인' });
  // 그림을 첫 판으로 되돌렸다 — 판 도구는 가린 장(새것부터)에서 같은 지문을 찾아 이어갈 장으로만 넘긴다
  fs.writeFileSync(path.join(편, '정지', 'C1.png'), 첫그림);
  const 가린 = 줄표(편).가린장[감정칸이름].C1;
  assert.deepEqual(가린.map((x) => x.상태), ['닫힘', '확인']);
  const 앞 = 가린.find((x) => x.지문 === 첫지문);
  assert.equal(앞.폴더, '굽기전_20261205-1000');
  const f3 = 나무.회차(편, { 이름: '굽기전_20261205-1400', 다시: true, 컷별: ['C1'], 견줌칸: [] });
  const 요청 = {
    창고, 편, 컨셉: '공통', 소금: path.basename(f3), 판폴더: path.join(f3, '판', '견줌'), 실림: path.join(f3, '견줌실림.json'),
    칸: [{ 칸: 감정칸이름, 단계: '시작 그림', 잴장: [], 이어갈장: [{ 컷: 'C1', 지문: 앞.지문 }] }],
  };
  const 요청파일 = path.join(뿌리, '이어감요청.json');
  fs.writeFileSync(요청파일, JSON.stringify(요청));
  const cli = 실행(['뽑기', '--요청', 요청파일]);
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /실었다\(묻지 않음\): 감정 자리 · 시작 그림 · 이어간 컷 1/);
  assert.equal(fs.existsSync(요청.판폴더), false, '뜰 장이 없으니 판 폴더를 만들지 않는다');
  assert.deepEqual(JSON.parse(fs.readFileSync(요청.실림, 'utf8')).칸, [{ 칸: 감정칸이름, 단계: '시작 그림', 차림수: 0, 묶음수: 0, 잴장: [], 쓴번호: [], 답파일: [], 이어감: [{ 컷: 'C1', 지문: 앞.지문 }] }]);
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전', C2: '확인' }, '실렸는데 채점하지 않았다');
  const r = 본보기.채점({ 출력: f3, 창고 });
  assert.equal(r.코드, 0, r.글.join('\n'));
  assert.match(r.글.join('\n'), /이어간 컷 C1: 그 장의 앞 판정\(확인\)을 이어 적었다/);
  assert.deepEqual(줄찾기(견결읽기(f3), 'C1'), { 이름: '견줌-감정자리-C1', 칸: 감정칸이름, 컷: 'C1', 장지문: 앞.지문, 가린쪽: [], 상태: '확인', 붙임: null });
  const 끝 = 줄표(편);
  assert.deepEqual(상태표(끝), { C1: '확인', C2: '확인' });
  assert.equal(끝.줄[0].폴더, '굽기전_20261205-1400');
  // 견줌 파일이 빠진 잇기만 한 회차(결과의 견줌이 빈 목록)는 견줌 파일 없음
  const 견결파일 = path.join(f3, '견줌결과.json');
  for (const p of [요청.실림, 견결파일]) fs.renameSync(p, `${p}.빠짐`);
  assert.equal(상태표(줄표(편)).C1, '견줌 파일 없음');
  for (const p of [요청.실림, 견결파일]) fs.renameSync(`${p}.빠짐`, p);
  // 모듈로 부르면 차림이 빈 견줌 항목을 돌려준다
  const 또 = 본보기.뽑기({ ...요청, 판폴더: path.join(뿌리, '또', '판'), 실림: path.join(뿌리, '또', '견줌실림.json') });
  assert.equal(또.ok, true, 또.까닭);
  assert.deepEqual(또.견줌, [{ 칸: 감정칸이름, 단계: '시작 그림', 차림: [], 이어감: [{ 컷: 'C1', 지문: 앞.지문 }] }]);
  assert.deepEqual([또.못뜬칸, 또.알림], [[], []]);
  // 잴 장과 이어갈 장에 같은 컷이 있으면 그 칸은 뜨지 않는다
  const 겹침 = 본보기.뽑기({ ...요청, 판폴더: path.join(뿌리, '겹', '판'), 실림: path.join(뿌리, '겹', '견줌실림.json'), 칸: [{ ...요청.칸[0], 잴장: [{ 컷: 'C1', 경로: path.join(편, '정지', 'C1.png'), 지문: 첫지문 }] }] });
  assert.match(겹침.못뜬칸[0].까닭, /잴 장과 이어갈 장에 함께/);
});

test('뽑기 — 잴 장과 같은 방향(가로 · 세로 · 정사각)의 본보기를 먼저 쓰고, 모자라 다른 방향을 쓰면 「알림」에 칸 이름만 적는다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  const 방향들 = new Map();
  const 올려 = (곳, 쪽, 크기, 방향) => { const n = 그림올리기(곳, 원천폴더, 판, { 쪽, 크기 }); 방향들.set(`${곳}|${n}`, 방향); return n; };
  for (let i = 0; i < 2; i += 1) {
    올려(창고, '좋음', [64, 36], '가로'); 올려(창고, '좋음', [36, 64], '세로'); 올려(창고, '나쁨', [64, 36], '가로'); 올려(창고, '나쁨', [36, 64], '세로');
  }
  for (const [잴크기, 방향] of [[[40, 30], '가로'], [[30, 40], '세로']]) {
    for (const 소금 of ['가', '나', '다']) {
      const 뿌리 = 새폴더('편뿌리');
      const 편 = path.join(뿌리, 편이름);
      const 요청 = 요청짓기(창고, 뿌리, { 편, 소금, 칸: [{ 칸: 감정칸이름, 단계: '시작 그림', 잴장: 잴장짓기(편, ['C1', 'C2'], 판, 잴크기) }] });
      const r = 본보기.뽑기(요청);
      assert.equal(r.ok, true, r.까닭);
      assert.deepEqual(r.알림, []);
      const k = 열쇠읽기(창고, 요청.실림).칸[0];
      assert.deepEqual([k.본보기.좋음, k.본보기.나쁨, k.숨은장.좋음, k.숨은장.나쁨].map((n) => 방향들.get(`${창고}|${n}`)), [방향, 방향, 방향, 방향], `잴 장 ${방향} · 소금 ${소금}`);
      const ㄱ = png읽기(path.join(요청.판폴더, '감정자리', '1', '1', 'ㄱ.png'));
      assert.equal(ㄱ.너비 > ㄱ.높이, 방향 === '가로');
    }
  }
  // 모자라면 다른 방향을 쓰고 알린다 — 본보기 한 쌍은 될 수 있으면 같은 방향끼리
  const 둘째 = 새폴더('창고');
  올려(둘째, '좋음', [64, 36], '가로'); 올려(둘째, '좋음', [36, 64], '세로'); 올려(둘째, '좋음', [36, 64], '세로');
  올려(둘째, '나쁨', [64, 36], '가로'); 올려(둘째, '나쁨', [64, 36], '가로');
  const 뿌리 = 새폴더('편뿌리');
  const 편 = path.join(뿌리, 편이름);
  const 요청 = 요청짓기(둘째, 뿌리, { 편, 칸: [{ 칸: 감정칸이름, 단계: '시작 그림', 잴장: 잴장짓기(편, ['C1'], 판, [40, 30]) }] });
  const r = 본보기.뽑기(요청);
  assert.equal(r.ok, true, r.까닭);
  assert.deepEqual(r.알림, ['방향이 다른 본보기를 썼다(감정 자리)']);
  const k = 열쇠읽기(둘째, 요청.실림).칸[0];
  assert.deepEqual([k.본보기.좋음, k.본보기.나쁨].map((n) => 방향들.get(`${둘째}|${n}`)), ['가로', '가로'], '본보기 한 쌍은 같은 방향');
  assert.equal(방향들.get(`${둘째}|${k.숨은장.좋음}`), '세로');
  const 둘째뿌리 = 새폴더('편뿌리');
  const 요청파일 = path.join(둘째뿌리, '요청.json');
  fs.writeFileSync(요청파일, JSON.stringify(요청짓기(둘째, 둘째뿌리, { 편, 칸: 요청.칸 })));
  const cli = 실행(['뽑기', '--요청', 요청파일]);
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /알림: 방향이 다른 본보기를 썼다\(감정 자리\)/);
});

test('되돌려 재는 길 — 편과 잴 장 없이 좋음 셋 · 나쁨 셋을 세 쌍으로 묶어 돌림마다 자리를 바꾸고(세 돌림이면 여섯 장이 저마다 한 번씩 잴 장), 잴 장의 쪽은 열쇠에만 둔다. 검수/ 아래는 거절하고, 채점은 줄의 상태를 만들지 않고 수만 센다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  const 좋 = [], 나 = [];
  for (let i = 0; i < 3; i += 1) { 좋.push(그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' })); 나.push(그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' })); }
  그림올리기(창고, 원천폴더, 판, { 쪽: '좋음', 시험용: true });
  const 여섯 = [...좋, ...나].sort((x, y) => x - y);
  const 뿌리 = 새폴더('되돌려');
  const 폴더 = (돌림) => path.join(뿌리, `돌림${돌림}`);
  const 요청 = (돌림, 덧 = {}) => ({ 창고, 되돌려: { 돌림 }, 컨셉: '공통', 소금: '되돌려-가', 판폴더: path.join(폴더(돌림), '판', '견줌'), 실림: path.join(폴더(돌림), '견줌실림.json'), 칸: [{ 칸: 감정칸이름, 단계: '시작 그림' }], ...덧 });
  const 잴번호 = [], 열쇠들 = [];
  for (const 돌림 of [1, 2, 3]) {
    const q = 요청(돌림);
    const r = 본보기.뽑기(q);
    assert.equal(r.ok, true, r.까닭);
    assert.deepEqual([r.못뜬칸, r.알림], [[], []]);
    const 열쇠 = 열쇠읽기(창고, q.실림);
    열쇠들.push(열쇠);
    assert.deepEqual([열쇠.되돌려, 열쇠.돌림, 열쇠.편표식], [true, 돌림, null]);
    assert.deepEqual(열쇠.쓴번호, 여섯, '돌림마다 같은 여섯 장(시험용은 빼고)');
    const k = 열쇠.칸[0];
    assert.deepEqual(k.잴장쪽.map((j) => j.컷), ['되1', '되2']);
    assert.deepEqual(k.잴장쪽.map((j) => j.쪽).sort(), ['나쁨', '좋음']);
    for (const j of k.잴장쪽) assert.ok((j.쪽 === '좋음' ? 좋 : 나).includes(j.번호), `${j.컷}의 쪽`);
    잴번호.push(...k.잴장쪽.map((j) => j.번호));
    assert.equal(new Set([k.본보기.좋음, k.본보기.나쁨, k.숨은장.좋음, k.숨은장.나쁨, ...k.잴장쪽.map((j) => j.번호)]).size, 6, '본보기 · 숨은 장 · 잴 장이 겹치지 않는다');
    // 실림에는 잴 장의 쪽 · 번호와 되돌려 표시가 없다. 잴 장의 지문은 다시 뜬 장의 sha256
    const 글 = fs.readFileSync(q.실림, 'utf8');
    for (const 낱 of ['좋음', '나쁨', '되돌려', '잴장쪽', '"쪽"']) assert.ok(!글.includes(낱), `실림에 「${낱}」이(가) 있다`);
    const 실린 = JSON.parse(글).칸[0];
    assert.deepEqual(실린.잴장.map((j) => [j.컷, j.묶음]), [['되1', 1], ['되2', 1]]);
    const 자리 = k.차림[0].묶음[0].장.findIndex((x) => x.컷 === '되1');
    assert.equal(실린.잴장[0].지문, sha256(fs.readFileSync(path.join(q.판폴더, '감정자리', '1', '1', `장0${자리 + 1}.png`))));
  }
  assert.deepEqual([...잴번호].sort((x, y) => x - y), 여섯, '세 돌림이면 여섯 장이 저마다 한 번씩 잴 장');
  // 검수 폴더 아래는 거절 · 돌림은 1 · 2 · 3
  const 검수자리 = path.join(뿌리, '편', '검수', '굽기전_되돌려');
  for (const 덧 of [{ 판폴더: path.join(검수자리, '판', '견줌') }, { 실림: path.join(검수자리, '견줌실림.json') }]) {
    const r = 본보기.뽑기(요청(1, 덧));
    assert.equal(r.ok, false);
    assert.match(r.까닭, /검수\/ 아래에 두지 않는다/);
  }
  assert.equal(fs.existsSync(검수자리), false);
  for (const 돌림 of [0, 4, '1', null]) assert.match(본보기.뽑기({ ...요청(1), 되돌려: { 돌림 } }).까닭, /되돌려\.돌림은 1 · 2 · 3/);
  // 채점 — 돌림 1은 모두 맞게 가렸고, 돌림 2는 차림 2의 숨은 장을 틀렸고, 돌림 3은 차림 1의 답이 없다
  const 쪽대로 = (열쇠) => ({ [감정칸이름]: Object.fromEntries(열쇠.칸[0].잴장쪽.map((j) => [j.컷, [j.쪽, j.쪽]])) });
  나무.답쓰기(폴더(1), 열쇠들[0], 쪽대로(열쇠들[0]));
  나무.답쓰기(폴더(2), 열쇠들[1], 쪽대로(열쇠들[1]), { [`${감정칸이름}|2|1`]: '숨은틀림' });
  나무.답쓰기(폴더(3), 열쇠들[2], 쪽대로(열쇠들[2]), { [`${감정칸이름}|1|1`]: '없음' });
  const r1 = 본보기.채점({ 출력: 폴더(1), 창고 });
  assert.equal(r1.코드, 0, r1.글.join('\n'));
  assert.equal(r1.글[0], '감정 자리 · 시작 그림: 지적본 1 가운데 둘 다 나쁜 쪽 1(100%) · 만족 사례 1 가운데 둘 다 나쁜 쪽 0(0%) · 버린 차림(꼴 깨짐 0 · 숨은 장 틀림 0 · 답 없음 0) · 갈림 0');
  const 결1 = 견결읽기(폴더(1));
  assert.equal(결1.되돌려, true);
  assert.equal('줄' in 결1, false, '되돌려 잰 회차는 줄의 상태를 만들지 않는다');
  for (const j of 결1.잴장) assert.equal(j.받음, true);
  for (const n of [2, 3]) assert.equal(본보기.채점({ 출력: 폴더(n), 창고 }).코드, 0);
  // 되돌려셈 — 같은 실림은 한 번만, 되돌려 잰 견줌결과가 아닌 폴더는 건넌다
  const 셈 = 본보기.되돌려셈([폴더(1), 폴더(2), 폴더(3), 폴더(1), 새폴더('빈')]);
  assert.deepEqual([셈.회차수, 셈.겹침, 셈.건넌], [3, 1, 1]);
  assert.deepEqual(셈.칸, [{ 칸: 감정칸이름, 단계: '시작 그림', 지적본: { 수: 3, 둘다나쁨: 1 }, 만족사례: { 수: 3, 둘다나쁨: 0 }, 버린차림: { 꼴깨짐: 0, 숨은장틀림: 1, 답없음: 1 }, 갈림: 0 }]);
  const cli = 실행(['되돌려셈', 폴더(1), 폴더(2), 폴더(3), '--json']);
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).회차수, 3);
  const 글 = 실행(['되돌려셈', 폴더(1), 폴더(2), 폴더(3)]);
  assert.match(글.stdout, /되돌려 잰 회차 3개를 합쳤다/);
  assert.ok(!글.stdout.includes(뿌리) && !/\d+번/.test(글.stdout), '경로 · 번호를 내지 않는다');
  // 되돌려 잰 회차를 편의 검수 폴더로 옮겨 채점하면 거절한다
  const 옮김 = path.join(뿌리, '편', '검수', '굽기전_옮김');
  fs.cpSync(폴더(1), 옮김, { recursive: true });
  assert.throws(() => 본보기.채점({ 출력: 옮김, 창고 }), /검수\/ 아래에서 채점하지 않는다/);
});

test('사본 — 창고의 색인 · 매체 · 뺀것을 그 폴더에 잇고(없거나 다른 것만 복사), 그 폴더에만 있는 파일은 지우지 않고 세며, 열쇠 · 되돌려는 옮기지 않는다. 창고 안 · 바깥이나 무시되지 않는 git 작업 폴더는 거절한다', () => {
  const 창고 = 새폴더('창고');
  const 줄들 = 손창고(창고, [{ 쪽: '좋음' }, { 쪽: '나쁨' }, { 쪽: '좋음', 칸: '감정 자리' }]);
  fs.writeFileSync(path.join(창고, '뺀것', '9.json'), '{"번호":9}');
  fs.writeFileSync(path.join(창고, '열쇠', 'abc.json'), '{}');
  fs.writeFileSync(path.join(창고, '되돌려', '메모.txt'), 'x');
  const 대상 = 새폴더('사본');
  const r = 본보기.사본({ 폴더: 대상, 창고 });
  assert.deepEqual([r.코드, r.복사, r.그대로, r.대상에만], [0, 5, 0, 0]);
  assert.deepEqual(파일들(대상), ['1.wav', '2.wav', '3.png', '뺀것/9.json', '색인.json'].sort());
  for (const x of 줄들) assert.deepEqual(fs.readFileSync(path.join(대상, x.파일)), fs.readFileSync(path.join(창고, x.파일)));
  assert.deepEqual(fs.readFileSync(path.join(대상, '색인.json')), fs.readFileSync(path.join(창고, '색인.json')));
  const 또 = 본보기.사본({ 폴더: 대상, 창고 });
  assert.deepEqual([또.복사, 또.그대로, 또.대상에만], [0, 5, 0]);
  fs.writeFileSync(path.join(대상, '2.wav'), '다른 바이트');
  fs.writeFileSync(path.join(대상, '내것.txt'), '그 폴더에만 있는 파일');
  const 셋 = 실행(['사본', 대상, '--창고', 창고]);
  assert.equal(셋.status, 0, 셋.stderr);
  assert.match(셋.stdout, /복사 1 · 그대로 4 · 그 폴더에만 있는 파일 1/);
  assert.equal(fs.readFileSync(path.join(대상, '내것.txt'), 'utf8'), '그 폴더에만 있는 파일');
  assert.deepEqual(fs.readFileSync(path.join(대상, '2.wav')), fs.readFileSync(path.join(창고, '2.wav')));
  // 거절 — 창고 자신 · 창고 안 · 창고를 품은 폴더, 무시되지 않는 git 작업 폴더
  for (const 곳 of [창고, path.join(창고, '안'), path.dirname(창고)]) assert.throws(() => 본보기.사본({ 폴더: 곳, 창고 }), /창고 자신이거나 창고 안 · 바깥/);
  const 저장소 = 새폴더('저장소');
  assert.equal(spawnSync('git', ['init', '-q', 저장소], { windowsHide: true }).status, 0);
  const 막힌 = path.join(저장소, '백업');
  assert.throws(() => 본보기.사본({ 폴더: 막힌, 창고 }), /올라갈 수 있다.*본보기 사본은 저장소 밖에 둔다/);
  assert.equal(fs.existsSync(막힌), false);
  fs.writeFileSync(path.join(저장소, '.gitignore'), '백업/\n');
  assert.equal(본보기.사본({ 폴더: 막힌, 창고 }).코드, 0);
  // 원본이 색인의 지문과 다르면 그 파일을 건너고 2
  fs.writeFileSync(path.join(창고, '1.wav'), '바뀐 원본');
  const 넷 = 본보기.사본({ 폴더: 새폴더('사본'), 창고 });
  assert.equal(넷.코드, 2);
  assert.deepEqual(넷.못읽음, ['1.wav']);
  assert.equal(실행(['사본', 새폴더('사본'), '--창고', 창고]).status, 2);
});

/* ── GPT 백엔드 검수(origin-261205-video-gate-b) 회귀 — GB1~GB13 · GC1~GC4 · GA2 ── */

const 깃초기화 = (폴더) => { const r = spawnSync('git', ['init', '-q', 폴더], { encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stderr); };
const 더할값 = (창고, 그림) => ({ 창고, 칸: '감정 자리', 쪽: '좋음', 단계: '시작 그림', 컨셉: '공통', 출처: '만족-1', 편: 편이름, 그림 });
/** 전역 git 설정 · 무시 파일을 비운 채 돌린다(사람의 전역 무시 규칙이 *.tmp 따위를 덮어 결과가 PC마다 달라지지 않게) */
function 깃전역없이(할일) {
  const 키 = ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'XDG_CONFIG_HOME'];
  const 옛 = Object.fromEntries(키.map((k) => [k, process.env[k]]));
  const 빈 = 새폴더('깃설정');
  fs.writeFileSync(path.join(빈, 'gitconfig'), '');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(빈, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', XDG_CONFIG_HOME: 빈 });
  try { return 할일(); } finally { for (const k of 키) { if (옛[k] === undefined) delete process.env[k]; else process.env[k] = 옛[k]; } }
}

test('GB1 — --창고나 환경 변수가 git 작업 폴더 안의 무시되지 않는 자리면 더하기 · 고치기 · 빼기 · 뽑기가 아무것도 쓰지 않고, 무시되는 자리는 받는다', () => {
  깃전역없이(() => {
    const 저장소 = 새폴더('창고저장소');
    깃초기화(저장소);
    const 창고 = path.join(저장소, 'docs', '창고');
    const 그림 = 단색png(path.join(새폴더('원천'), 'a.png'), 8, 8, [10, 20, 30]);
    assert.throws(() => 본보기.더하기(더할값(창고, 그림)), (e) => e instanceof 본보기.사용오류 && /저장소에 올라갈 수 있다/.test(e.message));
    assert.equal(fs.existsSync(창고), false, '창고 폴더 하나 만들지 않는다');
    // 환경 변수로 준 자리도 같다(명령 줄)
    const cli = 실행(['더하기', '--칸', '감정 자리', '--쪽', '좋음', '--단계', '시작 그림', '--컨셉', '공통', '--출처', '만족-1', '--편', 편이름, '--그림', 그림],
      { env: { ...process.env, SYNK_관문본보기: 창고 } });
    assert.equal(cli.status, 1, cli.stderr);
    assert.match(cli.stderr, /저장소에 올라갈 수 있다/);
    assert.equal(fs.existsSync(창고), false);
    // 무시되는 자리면 받는다
    fs.writeFileSync(path.join(저장소, '.gitignore'), 'docs/창고/\n');
    assert.equal(본보기.더하기(더할값(창고, 그림)).번호, 1);
    // 무시 규칙이 빠지면 고치기 · 빼기 · 뽑기도 쓰지 않는다
    fs.writeFileSync(path.join(저장소, '.gitignore'), '');
    const 색인전 = fs.readFileSync(path.join(창고, '색인.json'));
    assert.throws(() => 본보기.고치기(1, { 창고, 시험용: '참' }), /저장소에 올라갈 수 있다/);
    assert.throws(() => 본보기.빼기(1, { 창고 }), /저장소에 올라갈 수 있다/);
    assert.ok(fs.readFileSync(path.join(창고, '색인.json')).equals(색인전), '색인을 바꾸지 않는다');
    const 뿌리 = 새폴더('편뿌리');
    const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
    const 검 = path.join(편, '검수', '굽기전_1');
    const r = 본보기.뽑기({ 창고, 편, 컨셉: '공통', 소금: '가', 판폴더: path.join(검, '판', '견줌'), 실림: path.join(검, '견줌실림.json'), 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 이어갈장: [{ 컷: 'C1', 지문: 'a'.repeat(64) }] }] });
    assert.equal(r.ok, false);
    assert.match(r.까닭, /저장소에 올라갈 수 있다/);
    assert.equal(fs.existsSync(path.join(검, '견줌실림.json')), false);
    assert.equal(열쇠수(창고), 0, '열쇠를 쓰지 않는다');
  });
});

test('GB2 — git rev-parse가 「저장소가 아니다」가 아닌 까닭(소유권 경고 따위)으로 실패하면 저장소 밖으로 읽지 않고 쓰지 않는다', { skip: process.platform === 'win32' && '가짜 git은 sh 꼴이다' }, () => {
  const 가짜 = 새폴더('가짜깃');
  const 짓기 = (말) => fs.writeFileSync(path.join(가짜, 'git'), `#!/bin/sh\necho "${말}" >&2\nexit 128\n`, { mode: 0o755 });
  const 옛길 = process.env.PATH;
  process.env.PATH = `${가짜}${path.delimiter}${옛길}`;
  try {
    짓기("fatal: detected dubious ownership in repository at '/x'");
    const 창고 = path.join(새폴더('소유권'), '창고');
    const 그림 = 단색png(path.join(새폴더('원천'), 'a.png'), 8, 8, [1, 2, 3]);
    assert.throws(() => 본보기.더하기(더할값(창고, 그림)), /확인하지 못했다.*dubious ownership/);
    assert.equal(fs.existsSync(path.join(창고, '색인.json')), false);
    짓기('fatal: not a git repository (or any of the parent directories): .git');
    assert.equal(본보기.더하기(더할값(창고, 그림)).번호, 1, '「저장소가 아니다」는 저장소 밖이다');
  } finally { process.env.PATH = 옛길; }
});

test('GB3 — 더하기는 자물쇠를 먼저 쥐고 그 안에서 창고를 준비한다(다른 실행이 쥔 빈 창고에 빈 색인을 만들지 않는다)', () => {
  const 창고 = 새폴더('경쟁창고');
  fs.writeFileSync(path.join(창고, '색인.lock'), '다른실행.토큰 2026-12-06T00:00:00.000Z\n');
  const 그림 = 단색png(path.join(새폴더('원천'), 'a.png'), 8, 8, [4, 5, 6]);
  assert.throws(() => 본보기.더하기(더할값(창고, 그림)), /쥐고 있다/);
  assert.deepEqual(fs.readdirSync(창고), ['색인.lock'], '색인 · 열쇠 · 뺀것을 자물쇠 밖에서 만들지 않는다');
  fs.rmSync(path.join(창고, '색인.lock'));
  assert.equal(본보기.더하기(더할값(창고, 그림)).번호, 1);
  assert.ok(!fs.existsSync(path.join(창고, '색인.lock')), '제 자물쇠는 풀었다');
});

test('GB4 — 자물쇠에는 실행마다 다른 토큰을 적고, 오래된 남의 자물쇠만 넘겨받으며, 풀 때는 제 토큰인 자물쇠만 걷는다', () => {
  const 폴더 = 새폴더('자물쇠');
  const 자물쇠 = path.join(폴더, 'x.lock');
  const 토큰 = () => fs.readFileSync(자물쇠, 'utf8').split(/\s+/)[0];
  fs.writeFileSync(자물쇠, '옛.토큰 t\n');
  assert.throws(() => 본보기.자물쇠쥐기(자물쇠, '시험'), /쥐고 있다/, '오래되지 않은 남의 자물쇠는 넘겨받지 않는다');
  const 옛때 = new Date(Date.now() - 11 * 60_000);
  fs.utimesSync(자물쇠, 옛때, 옛때);
  const 풀기 = 본보기.자물쇠쥐기(자물쇠, '시험');
  const 내것 = 토큰();
  assert.notEqual(내것, '옛.토큰');
  assert.match(내것, new RegExp(`^${process.pid}\\.[0-9a-f]{16}$`));
  // 그 사이 다른 실행이 (끊긴 것으로 보고) 넘겨받아 새로 쥐었다 — 풀기가 그 자물쇠를 지우지 않는다
  fs.writeFileSync(자물쇠, '남.토큰 t\n');
  풀기();
  assert.equal(토큰(), '남.토큰');
  fs.rmSync(자물쇠);
  const 둘째 = 본보기.자물쇠쥐기(자물쇠, '시험');
  assert.notEqual(토큰(), 내것, '실행마다 토큰이 다르다');
  둘째();
  둘째();
  assert.deepEqual(fs.readdirSync(폴더), [], '제 자물쇠는 걷히고 옆 파일도 남지 않는다');
});

test('GB5 — 같은 판 폴더에 겹친 뽑기가 실패해도 이 실행이 만든 파일과 폴더만 걷는다(남의 파일은 지우지 않는다)', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 2; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' }); }
  const 뿌리 = 새폴더('편뿌리');
  const 요청 = 요청짓기(창고, 뿌리, { 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴장짓기(path.join(뿌리, 편이름), ['C1'], 판) }] });
  const 칸마디 = `${path.sep}감정자리${path.sep}`;
  const 원래 = fs.openSync;
  let n = 0, 남의 = null;
  fs.openSync = function (p, flag, ...나머지) {
    if (flag === 'wx' && String(p).includes(칸마디)) {
      n += 1;
      if (n === 1) { 남의 = path.join(path.dirname(String(p)), '남의.png'); fs.writeFileSync(남의, '먼저 쓴 다른 뽑기'); }
      if (n === 3) { const e = new Error('EEXIST: 다른 뽑기가 먼저 썼다'); e.code = 'EEXIST'; throw e; }
    }
    return 원래.call(fs, p, flag, ...나머지);
  };
  let r;
  try { r = 본보기.뽑기(요청); } finally { fs.openSync = 원래; }
  assert.equal(r.ok, true, r.까닭);
  assert.deepEqual(r.못뜬칸.map((x) => x.칸), ['감정 자리']);
  assert.ok(fs.existsSync(남의), '먼저 쓴 다른 뽑기의 파일을 지우지 않는다');
  assert.deepEqual(fs.readdirSync(path.dirname(남의)), ['남의.png'], '이 실행이 쓴 ㄱ · ㄴ만 걷는다');
});

test('GB6 — 실림 자리가 결과.json 같은 다른 산출물이거나, 있는 파일이 견줌 실림 꼴이 아니면 덮지 않는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  손창고(창고, []);
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const 검 = path.join(편, '검수', '굽기전_1');
  fs.mkdirSync(검, { recursive: true });
  const 칸 = [{ 칸: '감정 자리', 단계: '시작 그림', 이어갈장: [{ 컷: 'C1', 지문: 'a'.repeat(64) }] }];
  const 뽑 = (실림) => 본보기.뽑기({ 창고, 편, 컨셉: '공통', 소금: '가', 판폴더: path.join(검, '판', '견줌'), 실림, 칸 });
  const 결과 = path.join(검, '결과.json');
  fs.writeFileSync(결과, '{"관문":"굽기전","컷별":[]}\n');
  const a = 뽑(결과);
  assert.equal(a.ok, false);
  assert.match(a.까닭, /다른 파일 이름/);
  assert.equal(fs.readFileSync(결과, 'utf8'), '{"관문":"굽기전","컷별":[]}\n');
  const 남 = path.join(검, '견줌실림.json');
  fs.writeFileSync(남, '{"지적":[]}\n');
  const b = 뽑(남);
  assert.equal(b.ok, false);
  assert.match(b.까닭, /견줌 실림이 아닌 파일/);
  assert.equal(fs.readFileSync(남, 'utf8'), '{"지적":[]}\n');
  assert.equal(열쇠수(창고), 0);
  // 앞 뽑기가 쓴 실림(꼴이 맞다)은 다시 뽑아 갈아 끼운다
  fs.rmSync(남);
  assert.equal(뽑(남).ok, true);
  assert.equal(뽑(남).ok, true);
});

test('GB7 — 메모에 앞 실림의 답 파일이 남아 있으면 새 판 폴더로 다시 뽑지 않는다(옛 메모가 새 장의 답으로 채점되지 않게)', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 2; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' }); }
  const 뿌리 = 새폴더('편뿌리');
  const 잴 = 잴장짓기(path.join(뿌리, 편이름), ['C1'], 판);
  const 요청 = 요청짓기(창고, 뿌리, { 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴 }] });
  assert.equal(본보기.뽑기(요청).ok, true);
  const 메모 = path.join(path.dirname(요청.실림), '메모');
  fs.mkdirSync(메모, { recursive: true });
  fs.writeFileSync(path.join(메모, '견줌_감정자리_1_1.txt'), '차이\n장01: ㄱ | 옛 장\n');
  const 실림전 = fs.readFileSync(요청.실림, 'utf8');
  const 열쇠전 = 열쇠수(창고);
  const 다시 = 본보기.뽑기({ ...요청, 판폴더: path.join(path.dirname(요청.판폴더), '견줌2') });
  assert.equal(다시.ok, false);
  assert.match(다시.까닭, /앞 실림의 답 파일이 남아 있다/);
  assert.equal(fs.readFileSync(요청.실림, 'utf8'), 실림전, '실림을 갈아 끼우지 않는다');
  assert.equal(열쇠수(창고), 열쇠전);
  assert.equal(fs.existsSync(path.join(path.dirname(요청.판폴더), '견줌2')), false);
});

test('GB9 — 다시 채점할 때 정하기 판정은 같은 장(장 지문)에만 잇고, 장이 바뀐 새 실림에는 이번 채점 값을 둔다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', 상태: '기각' });
  // C1만 그림이 바뀌어 같은 폴더에 새 실림이 섰다 — 다시 채점
  나무.그림바꾸기(편, 'C1');
  const s2 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
  나무.답쓰기(f1, s2.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  const 줄 = Object.fromEntries(견결읽기(f1).줄.map((z) => [z.컷, z]));
  assert.equal(줄.C1.상태, '확인', '바뀐 장에는 옛 기각을 잇지 않는다');
  assert.equal(줄.C1.장지문, 나무.그림지문(편, 'C1'));
  assert.equal(줄.C1.정한때, undefined);
  assert.equal(줄.C2.상태, '기각', '같은 장의 정하기 판정은 잇는다');
  assert.ok(줄.C2.정한때);
  assert.deepEqual(상태표(줄표(편)), { C1: '확인', C2: '기각' });
});

test('GB10 · GB11 — 채점했어도 두 차림 모두 답이 없는 묶음의 컷은 채점 전, 꼴이 깨진 실림({})은 견줌 파일 없음이다(파이썬도 같다)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 컷 = ['C1', 'C2', 'C3'];
  const 편 = 나무.편짓기(뿌리, { 컷 });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름, 2) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1', 묶음: 1 }, { 컷: 'C2', 묶음: 2 }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } }, { [`${감정칸이름}|1|2`]: '없음', [`${감정칸이름}|2|2`]: '없음' });
  assert.equal(본보기.채점({ 출력: f1, 창고 }).코드, 0);
  assert.equal(견결읽기(f1).실림지문, s1.실림지문, '실림 지문이 찍혔어도');
  const 기대 = { C1: '확인', C2: '채점 전' };
  assert.deepEqual(상태표(줄표(편)), 기대);
  if (파이썬있음) assert.deepEqual(파이썬읽기(편, 컷).열린, 기대, '파이썬이 같은 상태로 읽는다');
  // 꼴이 깨진 실림 — 결과에 「견줌」이 없어도 견줌 파일 없음
  const 둘째 = 나무.편짓기(뿌리, { 컷, 폴더이름: '둘째편' });
  const f2 = 나무.회차(둘째, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C3'] });
  fs.writeFileSync(path.join(f2, '견줌실림.json'), '{}\n');
  const 깨진 = { C1: '견줌 파일 없음', C3: '견줌 파일 없음' };
  assert.deepEqual(상태표(줄표(둘째)), 깨진);
  if (파이썬있음) assert.deepEqual(파이썬읽기(둘째, 컷).열린, 깨진);
});

test('GB8 · GE5 · GE6 — 실림이 바뀌면 앞 채점의 닫힘을 잇지 않고, 감정 자리가 이어감으로만 실리고 겉의 결만 답한 회차에서 실림이 빠져도 견줌 파일 없음이다(파이썬도 같다)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 컷 = ['C1', 'C2'];
  const 편 = 나무.편짓기(뿌리, { 컷 });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: 컷, 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C1: ['좋음', '좋음'] } });
  본보기.채점({ 출력: f2, 창고 });
  assert.deepEqual(상태표(줄표(편)), { C1: '닫힘' });
  // 같은 폴더의 실림이 새로 섰다(채점 전) — 앞 채점의 닫힘은 이 실림의 상태가 아니다
  나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' });
  if (파이썬있음) assert.deepEqual(파이썬읽기(편, 컷).열린, { C1: '채점 전' });
  // 감정 자리는 이어감만(검수자 없음) · 겉의 결만 검수자 답 — 결과 「견줌」에는 겉의 결 항목만 남는다. 실림이 빠지면 견줌 파일 없음
  const 둘째 = 나무.편짓기(뿌리, { 컷, 폴더이름: '둘째편' });
  나무.회차(둘째, { 이름: '굽기전_20261206-1000', 컷별: 컷, 견줌칸: 나무.견줌칸('겉의 결') });
  const 없음 = { C1: '견줌 파일 없음', C2: '견줌 파일 없음' };
  assert.deepEqual(상태표(줄표(둘째)), 없음);
  if (파이썬있음) assert.deepEqual(파이썬읽기(둘째, 컷).열린, 없음);
});

test('GB13 · GC3 — 채점과 정하기는 검수 폴더를 쥐고 견줌결과.json을 읽고 고쳐 쓴다(다른 실행이 쥐고 있으면 덮지 않고 멈춘다)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  const 자물쇠 = path.join(f1, '메모', '.견줌결과.lock');
  fs.writeFileSync(자물쇠, '다른실행.토큰 t\n');
  const 전 = fs.readFileSync(path.join(f1, '견줌결과.json'));
  assert.throws(() => 본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' }), /쥐고 있다/);
  assert.throws(() => 본보기.채점({ 출력: f1, 창고 }), /쥐고 있다/);
  assert.ok(fs.readFileSync(path.join(f1, '견줌결과.json')).equals(전), '견줌결과를 덮지 않는다');
  fs.rmSync(자물쇠);
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  본보기.채점({ 출력: f1, 창고 });
  assert.equal(견결읽기(f1).줄[0].상태, '기각', '정하기 뒤 채점이 그 판정을 지우지 않는다');
  assert.equal(fs.existsSync(자물쇠), false, '자물쇠를 풀었다');
});

test('GC1 — 정하기는 이어감으로 실린 장의 지문을 적는다(앞 판정의 지문이 아니다)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  const 이어간지문 = 'b'.repeat(64);
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1'], 견줌칸: [] });
  나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [], 이어감: [{ 컷: 'C1', 지문: 이어간지문 }] }]);
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' });
  const r = 본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  assert.equal(r.줄.장지문, 이어간지문);
  assert.notEqual(r.줄.장지문, 나무.그림지문(편, 'C1'));
  assert.deepEqual(상태표(줄표(편)), { C1: '기각' });
});

test('GA2 — 결과.json 「견줌」에 못 연 그림이 있다고 적힌 검수자의 답 파일은 「못 연 그림」으로 버린다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const 견줌칸 = 나무.견줌칸(감정칸이름).map((x) => (x.차림 === '1' ? { ...x, 못연그림수: 2 } : x));
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸 });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  const 결과전 = fs.readFileSync(path.join(f1, '결과.json'));
  본보기.채점({ 출력: f1, 창고 });
  const 결 = 견결읽기(f1);
  assert.deepEqual(결.묶음.map((m) => [m.차림, m.받음, m.버린갈래]), [['1', false, '못 연 그림'], ['2', true, null]]);
  assert.equal(결.줄[0].상태, null, '한 차림만 남으면 확인으로 세우지 않는다');
  assert.ok(fs.readFileSync(path.join(f1, '결과.json')).equals(결과전), '결과.json은 읽기만 한다');
  // 두 차림 모두 못 연 그림이면 그 묶음은 아직 채점 전이다
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름).map((x) => ({ ...x, 못연그림수: 1 })) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f2, 창고 });
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' });
});

test('GC2 — 사본은 원본 창고를 쥐고 색인과 매체를 한 번에 뜨며, 원본 매체를 못 읽으면 그 폴더의 정상 색인을 덮지 않는다', () => {
  const 창고 = 새폴더('창고');
  손창고(창고, [{ 쪽: '좋음' }, { 쪽: '나쁨' }]);
  const 대상 = path.join(새폴더('사본'), '본보기');
  assert.equal(본보기.사본({ 폴더: 대상, 창고 }).코드, 0);
  const 정상색인 = fs.readFileSync(path.join(대상, '색인.json'));
  // 원본에 새 줄이 섰는데 그 매체가 색인의 지문과 다르다(읽다 깨짐)
  const 색인 = JSON.parse(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'));
  fs.writeFileSync(path.join(창고, '3.wav'), '깨진 매체');
  색인.줄.push({ ...색인.줄[0], 번호: 3, 파일: '3.wav', 지문: 'c'.repeat(64) });
  색인.다음번호 = 4;
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(색인, null, 2));
  const r = 본보기.사본({ 폴더: 대상, 창고 });
  assert.equal(r.코드, 2);
  assert.deepEqual(r.못읽음, ['3.wav']);
  assert.ok(fs.readFileSync(path.join(대상, '색인.json')).equals(정상색인), '정상 사본의 색인을 덮지 않는다');
  // 다른 고침이 원본 색인을 쥐고 있으면 뜨지 않는다
  fs.writeFileSync(path.join(창고, '색인.lock'), '다른실행.토큰 t\n');
  assert.throws(() => 본보기.사본({ 폴더: path.join(새폴더('사본'), '둘째'), 창고 }), /쥐고 있다/);
  assert.equal(fs.readFileSync(path.join(창고, '색인.lock'), 'utf8'), '다른실행.토큰 t\n', '남의 자물쇠를 걷지 않는다');
});

test('GC4 — 사본은 임시 파일 이름까지 무시되는 자리인지 묻고, 이름 바꾸기가 실패하면 임시 파일을 남기지 않는다', () => {
  const 창고 = 새폴더('창고');
  손창고(창고, [{ 쪽: '좋음' }, { 쪽: '나쁨' }]);
  깃전역없이(() => {
    const 저장소 = 새폴더('사본저장소');
    깃초기화(저장소);
    fs.writeFileSync(path.join(저장소, '.gitignore'), '사본/*.wav\n사본/색인.json\n사본/뺀것/\n');   // 최종 이름만 무시된다
    const 대상 = path.join(저장소, '사본');
    assert.throws(() => 본보기.사본({ 폴더: 대상, 창고 }), /올라갈 수 있다/);
    assert.equal(fs.existsSync(대상), false, '아무것도 쓰지 않는다');
    fs.writeFileSync(path.join(저장소, '.gitignore'), '사본/\n');
    assert.equal(본보기.사본({ 폴더: 대상, 창고 }).코드, 0, '폴더째 무시되면 받는다');
  });
  const 대상 = path.join(새폴더('사본'), '본보기');
  fs.mkdirSync(path.join(대상, '2.wav', '막는폴더'), { recursive: true });   // 매체 자리에 폴더가 있어 이름 바꾸기가 실패한다
  assert.throws(() => 본보기.사본({ 폴더: 대상, 창고 }));
  const 남은 = [];
  const 훑 = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) 훑(p); else 남은.push(path.relative(대상, p)); } };
  훑(대상);
  assert.ok(!남은.some((x) => /\.tmp$/.test(x)), `임시 파일이 남았다: ${남은.join(', ')}`);
  assert.ok(!fs.existsSync(path.join(창고, '색인.lock')), '원본 자물쇠를 풀었다');
});

/* ── GPT 6.2 재검수(origin-261205-video-gate-c) 회귀 — GB1~GB8 · GC4 ── */

test('GB1(재검수) — 견본 이름(1.png 따위)만 무시되고 실제로 쓸 매체(1.jpg) · 열쇠 이름이 무시되지 않으면 더하기가 쓰지 않는다', () => {
  깃전역없이(() => {
    const 저장소 = 새폴더('견본저장소');
    깃초기화(저장소);
    const 창고 = path.join(저장소, 'docs', '창고');
    // 창고자리확인의 견본(1.png · 1.wav · 색인 · 자물쇠 · 열쇠/ · 뺀것/ · 되돌려/)과 임시 파일만 무시된다 — 실제로 쓸 1.jpg는 무시되지 않는다
    fs.writeFileSync(path.join(저장소, '.gitignore'), ['docs/창고/1.png', 'docs/창고/1.wav', 'docs/창고/색인.json', 'docs/창고/색인.lock', 'docs/창고/열쇠/', 'docs/창고/뺀것/', 'docs/창고/되돌려/', 'docs/창고/.더하기-*', '*.tmp', ''].join('\n'));
    const 그림 = path.join(새폴더('원천'), 'a.jpg');
    fs.writeFileSync(그림, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
    assert.throws(() => 본보기.더하기(더할값(창고, 그림)), (e) => e instanceof 본보기.사용오류 && /1\.jpg.*저장소에 올라갈 수 있다|저장소에 올라갈 수 있다.*1\.jpg/s.test(e.message));
    assert.equal(fs.existsSync(path.join(창고, '1.jpg')), false, '실제 매체를 쓰지 않는다');
    assert.deepEqual(색인(창고).줄, [], '색인에 줄을 더하지 않는다');
    // 실제 이름까지 무시되면 받는다
    fs.appendFileSync(path.join(저장소, '.gitignore'), 'docs/창고/*.jpg\n');
    assert.equal(본보기.더하기(더할값(창고, 그림)).번호, 1);
  });
});

test('GB2(재검수) — 잴장 · 이어감이 없는 껍데기 칸({ 칸: "감정 자리" })만 든 실림은 깨진 실림이다(채점은 1, 열린줄은 견줌 파일 없음, 파이썬도 같다)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  for (const 껍데기 of [{ 판: 1, 칸: [{ 칸: 감정칸이름 }] }, { 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [] }] }, { 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: {} }] }, { 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [], 이어감: 'C1' }] }]) {
    fs.writeFileSync(path.join(f1, '견줌실림.json'), JSON.stringify(껍데기));
    assert.throws(() => 본보기.채점({ 출력: f1, 창고 }), /견줌실림.json이 깨졌다/, JSON.stringify(껍데기));
    assert.deepEqual(상태표(줄표(편)), { C1: '견줌 파일 없음', C2: '견줌 파일 없음' }, JSON.stringify(껍데기));
    if (파이썬있음) assert.deepEqual(파이썬읽기(편, ['C1', 'C2']).열린, { C1: '견줌 파일 없음', C2: '견줌 파일 없음' }, JSON.stringify(껍데기));
  }
  // 이어감만 있는 칸(잴장 빈 목록)은 바른 실림이다
  fs.writeFileSync(path.join(f1, '견줌실림.json'), JSON.stringify({ 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [], 이어감: [{ 컷: 'C1', 지문: 'a'.repeat(64) }] }] }));
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' });
});

test('GB3(재검수) — 다시 채점할 때 새 줄이 서지 않은 컷의 정하기 줄은 지금 실림 이어감의 같은 장(장지문)일 때만 잇는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '유지', ...유지글 });
  const 옛지문 = 나무.그림지문(편, 'C1');
  // 같은 폴더에 새 실림 — C1은 다른 장(지문)을 이어감으로만 싣고 C2를 잰다
  const 실어채점 = (이어지문) => {
    const s = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C2' }], 이어감: [{ 컷: 'C1', 지문: 이어지문 }] }]);
    나무.답쓰기(f1, s.열쇠, { [감정칸이름]: { C2: ['좋음', '좋음'] } });
    assert.equal(본보기.채점({ 출력: f1, 창고 }).코드, 0);
    return 견결읽기(f1);
  };
  const 다른 = 실어채점('b'.repeat(64));
  assert.equal(줄찾기(다른, 'C1'), undefined, '다른 장의 유지를 새 실림 아래로 옮기지 않는다');
  assert.notEqual(상태표(줄표(편)).C1, '유지');
  // 앞 채점에서 걸러진 줄은 되살아나지 않는다 — 같은 장을 다시 이어 실어도 이번 견줌결과에는 그 정하기 줄이 없다
  const 같은 = 실어채점(옛지문);
  assert.equal(줄찾기(같은, 'C1'), undefined);
  // 정하기 줄이 남아 있는 견줌결과를 같은 장의 이어감으로 다시 채점하면 잇는다
  fs.writeFileSync(path.join(f1, '견줌결과.json'), JSON.stringify({ ...같은, 줄: [...같은.줄, { 이름: '견줌-감정자리-C1', 칸: 감정칸이름, 컷: 'C1', 장지문: 옛지문, 가린쪽: [], 상태: '유지', 붙임: null, ...유지글, 정한때: '2026-12-06T00:00:00.000Z' }] }));
  assert.equal(본보기.채점({ 출력: f1, 창고 }).코드, 0);
  assert.equal(줄찾기(견결읽기(f1), 'C1').상태, '유지');
  assert.equal(상태표(줄표(편)).C1, '유지');
});

test('GB4(재검수) — 실림 지문이 달라 상태에서 뺀 앞 회차의 자동 판정은 이력에도 남지 않아 다시 회차의 이어감이 되살리지 않는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  assert.equal(줄찾기(견결읽기(f1), 'C1').상태, '확인');
  // 그 뒤 같은 폴더에 실림만 새로 섰다(채점하지 않음) — 견줌결과의 자동 판정은 지금 실림의 것이 아니다
  나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 앞결과: path.join(f1, '결과.json'), 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [], 이어감: [{ 컷: 'C1', 지문: 나무.그림지문(편, 'C1') }] }]);
  const r = 본보기.채점({ 출력: f2, 창고 });
  assert.equal(r.코드, 0, r.글.join('\n'));
  assert.match(r.글.join('\n'), /이어간 컷 C1의 그 장에 내려진 앞 판정을 찾지 못했다/);
  assert.equal(줄찾기(견결읽기(f2), 'C1'), undefined, '무효 자동 판정(확인)을 이어 적지 않는다');
  // 정하기 줄(같은 장)은 실림이 달라도 이력으로 남아 잇는다
  const 결1 = 견결읽기(f1);
  fs.writeFileSync(path.join(f1, '견줌결과.json'), JSON.stringify({ ...결1, 줄: 결1.줄.map((z) => (z.컷 === 'C1' ? { ...z, 상태: '기각', 정한때: '2026-12-06T00:00:00.000Z' } : z)) }));
  assert.equal(본보기.채점({ 출력: f2, 창고 }).코드, 0);
  assert.deepEqual(상태표(줄표(편)), { C1: '기각' }, '같은 장의 정하기 판정은 잇는다');
});

test('GB5(재검수) — 뽑기는 회차 자물쇠를 쥐고 돌며, 판을 뜨는 사이 생긴 답 파일이 있으면 실림 · 열쇠를 쓰지 않고 뜬 판을 걷는다. 채점은 실림보다 앞서 쓰인 답을 옛 답으로 버린다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 2; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' }); }
  const 뿌리 = 새폴더('편뿌리');
  const 잴 = 잴장짓기(path.join(뿌리, 편이름), ['C1'], 판);
  const 요청 = 요청짓기(창고, 뿌리, { 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴 }] });
  const 검 = path.dirname(요청.실림);
  const 메모 = path.join(검, '메모');
  // (1) 회차 자물쇠를 남이 쥐었으면 뜨지 않는다
  fs.mkdirSync(메모, { recursive: true });
  fs.writeFileSync(path.join(메모, '.견줌결과.lock'), '다른실행.토큰 t\n');
  const 쥠 = 본보기.뽑기(요청);
  assert.equal(쥠.ok, false);
  assert.match(쥠.까닭, /쥐고 있다/);
  assert.equal(fs.existsSync(요청.실림), false);
  assert.equal(fs.existsSync(요청.판폴더), false);
  fs.rmSync(path.join(메모, '.견줌결과.lock'));
  // (2) 판을 뜨는 사이(첫 ㄱ.png를 놓을 때) 앞 판 검수자가 답 파일을 썼다
  const 옛열기 = fs.openSync;
  let 끼움 = false;
  fs.openSync = function 끼운열기(파일, ...나머지) {
    if (!끼움 && String(파일).endsWith(`${path.sep}ㄱ.png`)) { 끼움 = true; fs.writeFileSync(path.join(메모, '견줌_감정자리_1_1.txt'), '차이\n장01: ㄱ | 옛 판의 답\n'); }
    return 옛열기.call(this, 파일, ...나머지);
  };
  let 중간;
  try { 중간 = 본보기.뽑기(요청); } finally { fs.openSync = 옛열기; }
  assert.equal(끼움, true);
  assert.equal(중간.ok, false);
  assert.match(중간.까닭, /앞 실림의 답 파일이 남아 있다.*판을 뜨는 사이에 생겼다/);
  assert.equal(fs.existsSync(요청.실림), false, '실림을 쓰지 않는다');
  assert.equal(열쇠수(창고), 0, '열쇠를 쓰지 않는다');
  assert.deepEqual(파일들(요청.판폴더), [], '뜬 판을 걷었다');
  assert.ok(!fs.existsSync(path.join(메모, '.견줌결과.lock')), '회차 자물쇠를 풀었다');
  fs.rmSync(path.join(메모, '견줌_감정자리_1_1.txt'));
  // (3) 바르게 뜬 뒤 — 열쇠에 실림시각이 있고, 그보다 앞서 쓰인 답 파일은 옛 답으로 버린다(지금 쓴 답은 읽는다)
  const 됨 = 본보기.뽑기(요청);
  assert.equal(됨.ok, true, 됨.까닭);
  const 열쇠 = 열쇠읽기(창고, 요청.실림);
  assert.equal(typeof 열쇠.실림시각, 'number');
  const 답1 = path.join(메모, '견줌_감정자리_1_1.txt'), 답2 = path.join(메모, '견줌_감정자리_2_1.txt');
  fs.writeFileSync(답1, '차이\n장01: ㄱ | 옛 답\n');
  fs.writeFileSync(답2, '차이\n장01: ㄱ | 새 답이지만 꼴이 모자라다\n');
  const 옛때 = new Date(열쇠.실림시각 - 60_000);
  fs.utimesSync(답1, 옛때, 옛때);
  fs.writeFileSync(path.join(검, '결과.json'), JSON.stringify({ 관문: '굽기전', 컷별: [{ cut: 'C1', 판정: '그대로' }], 견줌: 나무.견줌칸(감정칸이름) }));
  const r = 본보기.채점({ 출력: 검, 창고 });
  assert.equal(r.코드, 0, r.글.join('\n'));
  const 묶 = 견결읽기(검).묶음.map((m) => [m.차림, m.받음, m.버린갈래]);
  assert.deepEqual(묶, [['1', false, '옛 답'], ['2', false, '꼴 깨짐']]);
  assert.deepEqual(상태표(본보기.열린줄({ 편: 뿌리, 관문: '굽기전' })), { C1: '채점 전' }, '옛 답과 깨진 답뿐인 묶음은 채점 전이다');
});

test('GB6(재검수) — 자물쇠를 stat하다 ENOENT(막 풀림)면 오래된 것으로 치지 않아, 그 사이 다른 실행이 새로 쥔 자물쇠를 빼앗지 않는다', () => {
  const 폴더 = 새폴더('자물쇠');
  const 자물쇠 = path.join(폴더, 'x.lock');
  fs.writeFileSync(자물쇠, '앞실행.토큰 t\n');
  // 시각 · 토큰은 한 번 연 fd에서 읽는다(GPT 검수 GB4) — 읽으려고 여는 자리(flag 'r')에 끼운다
  const 옛열기 = fs.openSync;
  const 읽기열기인가 = (p, 깃) => String(p) === 자물쇠 && (깃 === 'r' || 깃 === undefined);
  let 끼움 = 0;
  fs.openSync = function 끼운열기(p, 깃, ...나머지) {
    if (읽기열기인가(p, 깃) && !끼움) {
      끼움 += 1;
      fs.rmSync(자물쇠);                                   // 앞 실행이 풀었다
      fs.writeFileSync(자물쇠, '새실행.토큰 t\n');         // 곧바로 다른 실행이 새로 쥐었다
      const e = new Error('ENOENT'); e.code = 'ENOENT'; throw e;
    }
    return 옛열기.call(this, p, 깃, ...나머지);
  };
  try {
    assert.throws(() => 본보기.자물쇠쥐기(자물쇠, '시험'), /쥐고 있다/);
  } finally { fs.openSync = 옛열기; }
  assert.equal(끼움, 1);
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), '새실행.토큰 t\n', '새로 쥔 남의 자물쇠를 빼앗지 않는다');
  // 막 풀려 아무도 다시 쥐지 않았으면 다음 차례에 wx로 쥔다
  fs.writeFileSync(자물쇠, '앞실행.토큰 t\n');
  끼움 = 0;
  fs.openSync = function 끼운열기2(p, 깃, ...나머지) {
    if (읽기열기인가(p, 깃) && !끼움) { 끼움 += 1; fs.rmSync(자물쇠); const e = new Error('ENOENT'); e.code = 'ENOENT'; throw e; }
    return 옛열기.call(this, p, 깃, ...나머지);
  };
  let 풀기;
  try { 풀기 = 본보기.자물쇠쥐기(자물쇠, '시험'); } finally { fs.openSync = 옛열기; }
  assert.match(fs.readFileSync(자물쇠, 'utf8'), new RegExp(`^${process.pid}\\.`));
  풀기();
  assert.equal(fs.existsSync(자물쇠), false);
});

test('GB7 · GB8(재검수) — 사본은 원본과 대상 창고를 함께 쥐고, 원본 매체를 모두 읽은 뒤에만 대상을 쓴다(하나라도 못 읽으면 대상 매체도 한 바이트 덮지 않는다)', () => {
  const 창고 = 새폴더('창고');
  손창고(창고, [{ 쪽: '좋음' }, { 쪽: '나쁨' }]);
  const 대상 = path.join(새폴더('사본'), '본보기');
  assert.equal(본보기.사본({ 폴더: 대상, 창고 }).코드, 0);
  assert.ok(!fs.existsSync(path.join(대상, '색인.lock')) && !fs.existsSync(path.join(창고, '색인.lock')), '두 자물쇠를 풀었다');
  const 대상1 = fs.readFileSync(path.join(대상, '1.wav'));
  const 대상색인 = fs.readFileSync(path.join(대상, '색인.json'));
  // GB8 — 원본에서 1번 매체가 고쳐졌고(색인 지문도 맞다) 새 3번 매체는 깨졌다
  const 색 = JSON.parse(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'));
  const 새1 = crypto.randomBytes(64);
  fs.writeFileSync(path.join(창고, '1.wav'), 새1);
  색.줄[0].지문 = sha256(새1);
  fs.writeFileSync(path.join(창고, '3.wav'), '깨진 매체');
  색.줄.push({ ...색.줄[1], 번호: 3, 파일: '3.wav', 지문: 'c'.repeat(64) });
  색.다음번호 = 4;
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(색, null, 2));
  const r = 본보기.사본({ 폴더: 대상, 창고 });
  assert.equal(r.코드, 2);
  assert.deepEqual(r.못읽음, ['3.wav']);
  assert.equal(r.복사, 0);
  assert.ok(fs.readFileSync(path.join(대상, '1.wav')).equals(대상1), '못 읽은 매체가 있으면 다른 매체도 덮지 않는다');
  assert.ok(fs.readFileSync(path.join(대상, '색인.json')).equals(대상색인));
  // GB7 — 대상 창고를 다른 고침(더하기 따위)이 쥐고 있으면 뜨지 않고, 남의 자물쇠를 걷지 않는다
  fs.rmSync(path.join(창고, '3.wav'));
  색.줄.pop(); 색.다음번호 = 3;
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(색, null, 2));
  fs.writeFileSync(path.join(대상, '색인.lock'), '대상더하기.토큰 t\n');
  assert.throws(() => 본보기.사본({ 폴더: 대상, 창고 }), /쥐고 있다/);
  assert.equal(fs.readFileSync(path.join(대상, '색인.lock'), 'utf8'), '대상더하기.토큰 t\n');
  assert.ok(fs.readFileSync(path.join(대상, '1.wav')).equals(대상1));
  assert.ok(!fs.existsSync(path.join(창고, '색인.lock')), '먼저 쥔 원본 자물쇠는 풀었다');
  fs.rmSync(path.join(대상, '색인.lock'));
  assert.equal(본보기.사본({ 폴더: 대상, 창고 }).코드, 0);
  assert.ok(fs.readFileSync(path.join(대상, '1.wav')).equals(새1));
  // 사본 도중 대상의 더하기는 대상 자물쇠에 막힌다(대상 색인을 덮지 않는다) — 사본이 쥔 자리를 같은 자물쇠로 확인
  const 그림 = 단색png(path.join(새폴더('원천'), 'a.png'), 8, 8, [7, 8, 9]);
  const 풀기 = 본보기.자물쇠쥐기(path.join(대상, '색인.lock'), '사본 흉내');
  try { assert.throws(() => 본보기.더하기(더할값(대상, 그림)), /쥐고 있다/); } finally { 풀기(); }
});

test('GC4(재검수) — 첫 회차에 한 차림만 받았거나 두 차림을 모두 버린 컷은 채점 전으로 서고(Node · 파이썬 같다), 앞 상태가 있으면 그대로 둔다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 컷 = ['C1', 'C2', 'C3'];
  const 편 = 나무.편짓기(뿌리, { 컷 });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: 컷, 견줌칸: 나무.견줌칸(감정칸이름, 3) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1', 묶음: 1 }, { 컷: 'C2', 묶음: 2 }, { 컷: 'C3', 묶음: 3 }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['좋음', '좋음'], C2: ['좋음', '좋음'], C3: ['나쁨', '나쁨'] } },
    { [`${감정칸이름}|2|2`]: '없음', [`${감정칸이름}|1|3`]: '꼴깨짐', [`${감정칸이름}|2|3`]: '숨은틀림' });
  assert.equal(본보기.채점({ 출력: f1, 창고 }).코드, 0);
  const 기대 = { C2: '채점 전', C3: '채점 전' };   // C1은 두 차림을 받아 좋은 쪽 — 서지 않는다
  assert.deepEqual(상태표(줄표(편)), 기대);
  if (파이썬있음) assert.deepEqual(파이썬읽기(편, 컷).열린, 기대, '파이썬이 같은 상태로 읽는다');
});

/* ── GPT 검수(origin-261205-video-gate-d) 회귀 — GB1~GB9 · GC1 · GC3 · GC4 ── */

/** 임시 git 저장소 — 이름 있는 사용자로 커밋할 수 있게 한다 */
function 임시저장소(무시글 = '') {
  const 저장소 = 새폴더('저장소');
  assert.equal(spawnSync('git', ['init', '-q', 저장소], { windowsHide: true }).status, 0);
  if (무시글) fs.writeFileSync(path.join(저장소, '.gitignore'), 무시글);
  return 저장소;
}
const 깃 = (저장소, ...인자) => spawnSync('git', ['-C', 저장소, '-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...인자], { encoding: 'utf8', windowsHide: true });

test('GB1 — 검수자에게 답을 물은 실림이 있거나 앞 뽑기 표식이 남은 검수 폴더에는 다시 뽑지 않는다(같은 소금 · 같은 컷 이름의 재뽑기에 앞 판의 늦은 답이 붙지 않게)', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 2; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' }); }
  const 뿌리 = 새폴더('편뿌리');
  const 잴 = 잴장짓기(path.join(뿌리, 편이름), ['C1'], 판);
  const 요청 = 요청짓기(창고, 뿌리, { 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴 }] });
  assert.equal(본보기.뽑기(요청).ok, true);
  const 메모 = path.join(path.dirname(요청.실림), '메모');
  assert.ok(fs.existsSync(path.join(메모, '.견줌뽑음.json')), '뽑음 표식을 남긴다');
  const 실림전 = fs.readFileSync(요청.실림, 'utf8');
  const 열쇠전 = 열쇠수(창고);
  // 그림만 바꿔 같은 소금 · 같은 컷 이름으로 같은 검수 폴더에 다시 뽑는다(앞 판 검수자는 아직 답을 쓰지 않았다)
  const 잴2 = 잴장짓기(path.join(뿌리, 편이름), ['C1'], 판);
  const 다시 = 본보기.뽑기({ ...요청, 판폴더: path.join(path.dirname(요청.판폴더), '견줌2'), 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴2 }] });
  assert.equal(다시.ok, false);
  assert.match(다시.까닭, /표식|답을 물은 실림/);
  assert.match(다시.까닭, /새 검수 폴더/);
  assert.equal(fs.readFileSync(요청.실림, 'utf8'), 실림전, '실림을 갈아 끼우지 않는다');
  assert.equal(열쇠수(창고), 열쇠전, '새 열쇠를 쓰지 않는다');
  assert.equal(fs.existsSync(path.join(path.dirname(요청.판폴더), '견줌2')), false, '새 판을 뜨지 않는다');
  // 실림을 지워도 표식이 남아 다시 뽑지 않는다
  fs.rmSync(요청.실림);
  const 지운뒤 = 본보기.뽑기({ ...요청, 판폴더: path.join(path.dirname(요청.판폴더), '견줌3'), 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴2 }] });
  assert.equal(지운뒤.ok, false);
  assert.match(지운뒤.까닭, /앞 뽑기의 표식/);
  // 표식 없이 앞 실림(답을 물은 것)만 있어도 막는다 — 표식이 생기기 전에 뽑은 폴더
  fs.writeFileSync(요청.실림, 실림전);
  fs.rmSync(path.join(메모, '.견줌뽑음.json'));
  const 옛폴더 = 본보기.뽑기({ ...요청, 판폴더: path.join(path.dirname(요청.판폴더), '견줌4'), 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴2 }] });
  assert.equal(옛폴더.ok, false);
  assert.match(옛폴더.까닭, /답을 물은 실림이 있다/);
  // 새 검수 폴더에는 뽑는다
  const 새검수 = path.join(뿌리, '검수', '굽기전_2');
  const 됨 = 본보기.뽑기({ ...요청, 판폴더: path.join(새검수, '판', '견줌'), 실림: path.join(새검수, '견줌실림.json'), 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴2 }] });
  assert.equal(됨.ok, true, 됨.까닭);
});

test('GB2 · GC4 — 잴장 · 이어감에 컷이 없는 장({} · 빈 컷)이 든 실림은 깨진 실림이라 Node · 파이썬 모두 「견줌 파일 없음」을 세우고, 채점은 덮지 않는다', 파이썬필요, () => {
  for (const 칸값 of [{ 잴장: [{}] }, { 잴장: [{ 컷: '  ' }] }, { 잴장: [{ 컷: 'C1' }, { 묶음: 1 }] }, { 잴장: [], 이어감: [{}] }, { 잴장: [{ 컷: 'C1' }], 이어감: [{ 컷: 3 }] }]) {
    assert.equal(본보기.실림꼴인가({ 판: 1, 칸: [{ 칸: 감정칸이름, ...칸값 }] }), false, JSON.stringify(칸값));
  }
  assert.equal(본보기.실림꼴인가({ 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }], 이어감: [{ 컷: 'C2', 지문: null }] }] }), true);
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  fs.writeFileSync(path.join(f1, '견줌실림.json'), `${JSON.stringify({ 판: 1, 회차: 'x', 칸: [{ 칸: 감정칸이름, 단계: '시작 그림', 차림수: 2, 잴장: [{}] }] })}\n`);
  assert.deepEqual(상태표(줄표(편)), { C1: '견줌 파일 없음' });
  assert.deepEqual(파이썬읽기(편, ['C1']).열린, { C1: '견줌 파일 없음' }, '파이썬도 같은 깨짐으로 읽는다');
  assert.throws(() => 본보기.채점({ 출력: f1, 창고 }), /견줌실림\.json이 깨졌다/);
  assert.equal(fs.existsSync(path.join(f1, '견줌결과.json')), false);
});

test('GB3 — 앞 회차 실림이 빠져 「견줌 파일 없음」인 컷을 다음 회차에 이어감으로 싣고 채점해도, 앞 판정을 못 찾으면 못이은컷에 적어 Node · 파이썬 모두 채점 전으로 둔다', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });   // 실림이 빠졌다
  assert.deepEqual(상태표(줄표(편)), { C1: '견줌 파일 없음' });
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C2' }], 이어감: [{ 컷: 'C1', 지문: 나무.그림지문(편, 'C1') }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C2: ['좋음', '좋음'] } });
  const r = 본보기.채점({ 출력: f2, 창고 });
  assert.equal(r.코드, 0, r.글.join('\n'));
  assert.match(r.글.join('\n'), /이어간 컷 C1의 그 장에 내려진 앞 판정을 찾지 못했다 — 채점 전으로 둔다/);
  assert.deepEqual(견결읽기(f2).못이은컷, ['C1']);
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' }, '실림 지문만으로 C1의 대기가 풀리지 않는다');
  assert.deepEqual(파이썬읽기(편, ['C1', 'C2']).열린, { C1: '채점 전' });
  // 검수 세션이 그 장을 열어 정하면 닫힌다
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  assert.deepEqual(상태표(줄표(편)), { C1: '기각' });
  assert.deepEqual(파이썬읽기(편, ['C1', 'C2']).열린, { C1: '기각' });
});

test('GB4 — 오래된 자물쇠의 시각과 토큰은 한 번 연 fd에서 읽는다(stat 뒤 바뀐 자물쇠의 토큰을 오래된 시각과 짝지어 빼앗지 않는다)', () => {
  const 폴더 = 새폴더('자물쇠');
  const 자물쇠 = path.join(폴더, 'x.lock');
  fs.writeFileSync(자물쇠, '끊긴실행.토큰 t\n');
  const 옛때 = new Date(Date.now() - 3600_000);
  fs.utimesSync(자물쇠, 옛때, 옛때);
  const 옛열기 = fs.openSync, 옛닫기 = fs.closeSync, 옛stat = fs.statSync;
  let 바꿈 = 0, stat부름 = 0, 열린fd = null;
  fs.statSync = function 지켜본stat(p, ...나머지) { if (String(p) === 자물쇠) stat부름 += 1; return 옛stat.call(this, p, ...나머지); };
  fs.openSync = function 끼운열기(p, 깃, ...나머지) {
    const fd = 옛열기.call(this, p, 깃, ...나머지);
    if (String(p) === 자물쇠 && 깃 === 'r' && !바꿈 && 열린fd === null) 열린fd = fd;
    return fd;
  };
  fs.closeSync = function 끼운닫기(fd, ...나머지) {
    const r = 옛닫기.call(this, fd, ...나머지);
    if (fd === 열린fd && !바꿈) {
      바꿈 += 1;
      열린fd = null;
      // 단일 fd에서 시각과 토큰을 함께 읽은 직후 다른 실행이 새 자물쇠를 세웠다(Windows에서도 열림 충돌 없이 갈아 끼움)
      const 새 = `${자물쇠}.새`;
      fs.writeFileSync(새, '새실행.토큰 t\n');
      fs.renameSync(새, 자물쇠);
    }
    return r;
  };
  try {
    assert.throws(() => 본보기.자물쇠쥐기(자물쇠, '시험'), /쥐고 있다/);
  } finally { fs.openSync = 옛열기; fs.closeSync = 옛닫기; fs.statSync = 옛stat; }
  assert.equal(바꿈, 1);
  assert.equal(stat부름, 0, '자물쇠 이름으로 따로 stat하지 않는다');
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), '새실행.토큰 t\n', '새로 선 남의 자물쇠를 빼앗지 않는다');
  // 끼어든 것이 없으면 끊긴 자물쇠를 넘겨받는다
  fs.writeFileSync(자물쇠, '끊긴실행.토큰 t\n');
  fs.utimesSync(자물쇠, 옛때, 옛때);
  const 풀기 = 본보기.자물쇠쥐기(자물쇠, '시험');
  assert.match(fs.readFileSync(자물쇠, 'utf8'), new RegExp(`^${process.pid}\\.`));
  풀기();
});

test('GB5 — 이번 실림에 없는 컷(앞 회차 컷)을 이 폴더에 정하기로 기각한 줄은 다시 채점해도 지워지지 않는다(Node · 파이썬 같다)', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  assert.deepEqual(상태표(줄표(편)), { C1: '확인' });
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C2' }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C2: ['좋음', '좋음'] } });
  본보기.채점({ 출력: f2, 창고 });
  본보기.정하기({ 출력: f2, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  assert.deepEqual(상태표(줄표(편)), { C1: '기각' });
  const 다시 = 본보기.채점({ 출력: f2, 창고 });
  assert.equal(다시.코드, 0, 다시.글.join('\n'));
  const 줄 = 줄찾기(견결읽기(f2), 'C1');
  assert.ok(줄 && 줄.상태 === '기각' && 줄.정한때, '정하기 줄이 남는다');
  assert.deepEqual(상태표(줄표(편)), { C1: '기각' });
  assert.deepEqual(파이썬읽기(편, ['C1', 'C2']).열린, { C1: '기각' });
});

test('GB6 — 채점은 실림 · 열쇠를 읽기 전에 회차 자물쇠를 쥔다(쥐지 못하면 실림 · 열쇠를 한 번도 읽지 않고 멈춘다)', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  fs.writeFileSync(path.join(f1, '메모', '.견줌결과.lock'), '다른채점.토큰 t\n');
  const 옛읽기 = fs.readFileSync;
  const 읽은 = [];
  fs.readFileSync = function 지켜본읽기(p, ...나머지) {
    if (typeof p === 'string' && (p.endsWith('견줌실림.json') || p.includes(`${path.sep}열쇠${path.sep}`))) 읽은.push(p);
    return 옛읽기.call(this, p, ...나머지);
  };
  try {
    assert.throws(() => 본보기.채점({ 출력: f1, 창고 }), /쥐고 있다/);
  } finally { fs.readFileSync = 옛읽기; }
  assert.deepEqual(읽은, [], '자물쇠를 쥐기 전에 실림 · 열쇠를 읽지 않았다');
  assert.equal(fs.existsSync(path.join(f1, '견줌결과.json')), false);
  fs.rmSync(path.join(f1, '메모', '.견줌결과.lock'));
  assert.equal(본보기.채점({ 출력: f1, 창고 }).코드, 0);
  assert.ok(!fs.existsSync(path.join(f1, '메모', '.견줌결과.lock')), '자물쇠를 풀었다');
});

test('GB7 — 사본이 대상 매체를 덮은 뒤 색인 쓰기에 실패하면 이미 쓴 대상 파일을 원래대로 되돌린다(덮은 것은 원 바이트로, 새로 만든 것은 지운다)', () => {
  const 창고 = 새폴더('창고');
  손창고(창고, [{ 쪽: '좋음' }, { 쪽: '나쁨' }]);
  const 대상 = path.join(새폴더('사본'), '본보기');
  assert.equal(본보기.사본({ 폴더: 대상, 창고 }).코드, 0);
  const 대상1 = fs.readFileSync(path.join(대상, '1.wav'));
  const 대상색인 = fs.readFileSync(path.join(대상, '색인.json'));
  // 원본에서 1번이 고쳐지고 3번이 새로 생겼다
  const 색 = JSON.parse(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'));
  const 새1 = crypto.randomBytes(64), 새3 = crypto.randomBytes(64);
  fs.writeFileSync(path.join(창고, '1.wav'), 새1);
  색.줄[0].지문 = sha256(새1);
  fs.writeFileSync(path.join(창고, '3.wav'), 새3);
  색.줄.push({ ...색.줄[1], 번호: 3, 파일: '3.wav', 지문: sha256(새3) });
  색.다음번호 = 4;
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(색, null, 2));
  const 옛이름 = fs.renameSync;
  let 막음 = 0;
  fs.renameSync = function 막은이름(가, 나, ...나머지) {
    if (String(나) === path.join(대상, '색인.json') && !막음) { 막음 += 1; const e = new Error('EIO 시험'); e.code = 'EIO'; throw e; }
    return 옛이름.call(this, 가, 나, ...나머지);
  };
  try {
    assert.throws(() => 본보기.사본({ 폴더: 대상, 창고 }), /사본을 쓰다 실패했다\(EIO\)\. 쓴 대상 파일은 모두 원래대로 되돌렸다/);
  } finally { fs.renameSync = 옛이름; }
  assert.equal(막음, 1);
  assert.ok(fs.readFileSync(path.join(대상, '1.wav')).equals(대상1), '덮었던 매체를 원 바이트로 되돌렸다');
  assert.equal(fs.existsSync(path.join(대상, '3.wav')), false, '새로 만든 매체를 지웠다');
  assert.ok(fs.readFileSync(path.join(대상, '색인.json')).equals(대상색인), '색인은 그대로다');
  assert.ok(!fs.readdirSync(대상).some((n) => n.endsWith('.tmp')), '임시 파일이 남지 않는다');
  assert.ok(!fs.existsSync(path.join(대상, '색인.lock')) && !fs.existsSync(path.join(창고, '색인.lock')), '자물쇠를 풀었다');
  // 다시 돌리면 끝까지 쓴다
  assert.equal(본보기.사본({ 폴더: 대상, 창고 }).코드, 0);
  assert.ok(fs.readFileSync(path.join(대상, '3.wav')).equals(새3));
});

test('GB8 — 저장소 바로 아래 「..본보기」 같은 폴더는 저장소 안으로 읽어 무시 규칙을 묻는다', () => {
  const 저장소 = 임시저장소();
  const 파일 = path.join(저장소, '..본보기', '색인.json');
  assert.equal(path.relative(저장소, 파일).startsWith('..'), true, '함정: 상대 경로가 「..」로 시작한다');
  const r = 본보기.안올라가는지([파일]);
  assert.equal(r.ok, false);
  assert.match(r.까닭, /올라갈 수 있다/);
  // 고치는 명령도 막힌다
  assert.throws(() => 본보기.더하기({ 창고: path.join(저장소, '..본보기'), 칸: '감정 자리', 쪽: '좋음', 단계: '시작 그림', 컨셉: '공통', 편: 다른편, 출처: '지적열쇠-1', 그림: 단색png(path.join(새폴더('원천'), 'a.png'), 4, 4, [1, 2, 3]) }), /올라갈 수 있다/);
  assert.equal(fs.existsSync(파일), false);
  fs.writeFileSync(path.join(저장소, '.gitignore'), '/..본보기/\n');
  assert.equal(본보기.안올라가는지([파일]).ok, true, '무시 규칙에 걸리면 받는다');
  // 진짜 바깥(../x)은 여전히 저장소 밖이다
  assert.equal(본보기.안올라가는지([path.join(path.dirname(저장소), '바깥창고', '색인.json')]).ok, true);
});

test('GB9 — 최종 색인.json만 무시되는 저장소 안 창고에서는 고치기 · 빼기가 실제 임시 파일(색인.json.<pid>.<nonce>.tmp) 자리까지 묻고 쓰지 않는다', () => {
  const 저장소 = 임시저장소(['창고/색인.json', '창고/색인.lock', '창고/*.png', '창고/*.wav', '창고/열쇠/', '창고/뺀것/', '창고/되돌려/', ''].join('\n'));
  const 창고 = path.join(저장소, '창고');
  손창고(창고, [{ 쪽: '좋음' }, { 쪽: '나쁨' }]);
  const 색인전 = fs.readFileSync(path.join(창고, '색인.json'));
  assert.throws(() => 본보기.고치기(1, { 창고, 바뀐것: '새 한 줄' }), /올라갈 수 있다/);
  assert.throws(() => 본보기.빼기(2, { 창고 }), /올라갈 수 있다/);
  assert.ok(fs.readFileSync(path.join(창고, '색인.json')).equals(색인전), '색인을 고치지 않았다');
  assert.ok(!fs.readdirSync(창고).some((n) => n.endsWith('.tmp')), '임시 파일을 만들지 않았다');
  assert.equal(fs.existsSync(path.join(창고, '2.wav')), true, '빼기가 매체를 옮기지 않았다');
  // 임시 파일까지 무시되면 고친다
  fs.appendFileSync(path.join(저장소, '.gitignore'), '창고/*.tmp\n');
  assert.equal(본보기.고치기(1, { 창고, 바뀐것: '새 한 줄' }).ok, true);
  assert.equal(줄(창고, 1).바뀐것, '새 한 줄');
});

test('GC1 — 무시되는 폴더 안의 쓸 파일이 추적 파일(또는 무시되지 않는 자리)을 가리키는 심볼릭 링크면 막는다(깨진 링크도 대상까지 푼다)', { skip: process.platform === 'win32' && '심볼릭 링크 권한' }, () => {
  const 저장소 = 임시저장소('무시/\n');
  fs.writeFileSync(path.join(저장소, '추적.json'), '{"추적": true}\n');
  assert.equal(깃(저장소, 'add', '추적.json', '.gitignore').status, 0);
  assert.equal(깃(저장소, 'commit', '-q', '-m', '시험').status, 0);
  fs.mkdirSync(path.join(저장소, '무시'));
  assert.equal(본보기.안올라가는지([path.join(저장소, '무시', '귀.json')]).ok, true, '보통 파일은 받는다');
  fs.symlinkSync(path.join(저장소, '추적.json'), path.join(저장소, '무시', '색인.json'));
  const r = 본보기.안올라가는지([path.join(저장소, '무시', '색인.json')]);
  assert.equal(r.ok, false, '추적 파일을 가리키는 링크');
  assert.match(r.까닭, /추적\.json|올라갈 수 있다/);
  // 깨진 링크 — 아직 없는 무시되지 않는 자리를 가리킨다(상대 경로 링크)
  fs.symlinkSync(path.join('..', '새자리', '열쇠.json'), path.join(저장소, '무시', '열쇠.json'));
  assert.equal(본보기.안올라가는지([path.join(저장소, '무시', '열쇠.json')]).ok, false, '깨진 링크도 대상까지 푼다');
  // 무시되는 자리를 가리키는 링크는 받는다
  fs.symlinkSync(path.join(저장소, '무시', '귀.json'), path.join(저장소, '무시', '귀링크.json'));
  assert.equal(본보기.안올라가는지([path.join(저장소, '무시', '귀링크.json')]).ok, true);
  // 고치기도 링크로 된 색인을 덮지 않는다
  const 창고 = path.join(저장소, '무시', '창고');
  손창고(창고, [{ 쪽: '좋음' }]);
  fs.rmSync(path.join(창고, '색인.json'));
  const 진짜색인 = path.join(저장소, '추적색인.json');
  fs.writeFileSync(진짜색인, JSON.stringify({ 판: 1, 다음번호: 2, 줄: [{ ...JSON.parse('{}'), 번호: 1, 칸: '말소리', 컨셉: '공통', 쪽: '좋음', 단계: '최종본에서 자른 소리', 파일: '1.wav', 지문: 'a'.repeat(64) }] }));
  fs.symlinkSync(진짜색인, path.join(창고, '색인.json'));
  const 전 = fs.readFileSync(진짜색인, 'utf8');
  assert.throws(() => 본보기.고치기(1, { 창고, 바뀐것: '덮기' }), /올라갈 수 있다/);
  assert.equal(fs.readFileSync(진짜색인, 'utf8'), 전);
});

test('GC3 — 앞 장에서 기각된 컷을 새 장으로 바꿔 실었는데 한 차림만 받아 판정 줄이 없으면 Node · 파이썬 모두 채점 전이다(같은 장이면 기각 그대로)', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }, { 컷: 'C2' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'], C2: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C2', 상태: '기각' });
  assert.deepEqual(상태표(줄표(편)), { C1: '기각', C2: '기각' });
  // C1만 새 장으로 바꿨다. 다음 회차에 C1(새 장) · C2(같은 장)를 다시 싣고 두 묶음 모두 차림 2의 답이 오지 않았다
  나무.그림바꾸기(편, 'C1');
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름, 2) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1', 묶음: 1 }, { 컷: 'C2', 묶음: 2 }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C1: ['좋음'], C2: ['좋음'] } }, { [`${감정칸이름}|2|1`]: '없음', [`${감정칸이름}|2|2`]: '없음' });
  assert.equal(본보기.채점({ 출력: f2, 창고 }).코드, 0);
  const 기대 = { C1: '채점 전', C2: '기각' };
  assert.deepEqual(상태표(줄표(편)), 기대);
  assert.deepEqual(파이썬읽기(편, ['C1', 'C2']).열린, 기대, '파이썬도 새 장의 C1만 채점 전으로 읽는다');
  const 관 = 파이썬읽기(편, ['C1', 'C2']).관문;
  assert.ok(관.length && 관[0][1].includes('견줌 채점 전인 컷 C1'), JSON.stringify(관));
});

/* ── GPT 검수(origin-261205-video-gate-e) 회귀 — GC1 · GD1 · GC2 · GC3 · GC4 · GC5 ── */
test('GC1 · GD1(e) — 칸이 빈 목록인 실림({ 판: 1, 칸: [] })은 Node · 파이썬 모두 깨진 실림이다', 파이썬필요, () => {
  assert.equal(본보기.실림꼴인가({ 판: 1, 칸: [] }), false);
  const r = spawnSync('python', ['-I', '-X', 'utf8', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import 컷연속성검사 as k; print(k._견실림꼴({"판": 1, "칸": []}))', path.join(__dirname, '..', 'tools')], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'False');
});

test('GC2(e) — 앞 판정(S)이 없는 「견줌 파일 없음」 컷은 다음 회차 이어감을 채점해 못이은컷에 없어도 Node · 파이썬 모두 덮개를 걷지 않는다', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1', 'C2'] });
  나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });   // 실림이 빠졌다
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1', 'C2'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s2 = 나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C2' }], 이어감: [{ 컷: 'C1', 지문: 나무.그림지문(편, 'C1') }] }]);
  나무.답쓰기(f2, s2.열쇠, { [감정칸이름]: { C2: ['좋음', '좋음'] } });
  본보기.채점({ 출력: f2, 창고 });
  // 채점이 C1을 이었다고 적었어도(못이은컷 없음) 열린줄이 읽는 앞 판정은 없다
  const 견결 = 견결읽기(f2);
  fs.writeFileSync(path.join(f2, '견줌결과.json'), JSON.stringify({ ...견결, 못이은컷: [] }, null, 1));
  assert.deepEqual(상태표(줄표(편)), { C1: '견줌 파일 없음' });
  assert.deepEqual(파이썬읽기(편, ['C1', 'C2']).열린, { C1: '견줌 파일 없음' });
});

test('GC3(e) — 이어감만 뽑는 요청도 앞 뽑기가 있는 검수 폴더에는 다시 뽑지 않아 채점한 실림을 덮지 않는다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  for (let i = 0; i < 2; i += 1) { 그림올리기(창고, 원천폴더, 판, { 쪽: '좋음' }); 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' }); }
  const 뿌리 = 새폴더('편뿌리');
  const 잴 = 잴장짓기(path.join(뿌리, 편이름), ['C1'], 판);
  const 요청 = 요청짓기(창고, 뿌리, { 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 잴장: 잴 }] });
  assert.equal(본보기.뽑기(요청).ok, true);
  const 실림전 = fs.readFileSync(요청.실림, 'utf8');
  const 다시 = 본보기.뽑기({ ...요청, 판폴더: path.join(path.dirname(요청.판폴더), '견줌2'), 칸: [{ 칸: '감정 자리', 단계: '시작 그림', 이어갈장: [{ 컷: 'C1', 지문: 'a'.repeat(64) }] }] });
  assert.equal(다시.ok, false);
  assert.match(다시.까닭, /앞 뽑기의 표식/);
  assert.equal(fs.readFileSync(요청.실림, 'utf8'), 실림전);
});

test('GC4(e) — 오래된 자물쇠의 넘겨받기는 토큰별 .takeover 문지기로 줄 세운다(다른 실행이 넘겨받는 중이면 빼앗지 않고, 끝나면 .takeover를 남기지 않는다)', () => {
  const 폴더 = 새폴더('자물쇠');
  const 자물쇠 = path.join(폴더, 'x.lock');
  const 옛때 = new Date(Date.now() - 3600_000);
  fs.writeFileSync(자물쇠, '끊긴실행.토큰 t\n');
  fs.utimesSync(자물쇠, 옛때, 옛때);
  const 문지기 = `${자물쇠}.${sha256('끊긴실행.토큰').slice(0, 16)}.takeover`;
  fs.writeFileSync(문지기, '다른실행.토큰 t\n');   // 다른 실행이 넘겨받는 중
  assert.throws(() => 본보기.자물쇠쥐기(자물쇠, '시험'), /쥐고 있다/);
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), '끊긴실행.토큰 t\n', '넘겨받는 중인 자물쇠를 건드리지 않는다');
  fs.rmSync(문지기);
  const 풀기 = 본보기.자물쇠쥐기(자물쇠, '시험');
  assert.match(fs.readFileSync(자물쇠, 'utf8'), new RegExp(`^${process.pid}\\.`));
  assert.equal(fs.existsSync(문지기), false);
  풀기();
});

test('GC5(e) — 물려받은 깨진 GIT_DIR이 있어도 저장소 안의 무시되지 않는 자리를 저장소 밖으로 읽지 않는다', () => {
  const 저장소 = 임시저장소();
  const 옛 = process.env.GIT_DIR;
  process.env.GIT_DIR = path.join(저장소, '없는깃');
  try {
    assert.equal(본보기.안올라가는지([path.join(저장소, '공개', '메모', '견줌_감정자리_1_1.txt')]).ok, false);
  } finally { if (옛 === undefined) delete process.env.GIT_DIR; else process.env.GIT_DIR = 옛; }
});

/* ── GPT 델타 검수(origin-261205-video-gate-e-r2) 회귀 — GA2 · GA11 · GA12 · GA13 · GA14 · GA15 ── */
const 못이은없이 = (f) => fs.writeFileSync(path.join(f, '견줌결과.json'), JSON.stringify({ ...견결읽기(f), 못이은컷: [] }, null, 1));

test('GA2(e-r2) — 두 차림 모두 좋은 쪽이라 상태 없이 끝난 장은 미채점 이어감 뒤 같은 장의 이어감을 채점하면 Node · 파이썬 모두 「채점 전」을 걷는다', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, {});
  본보기.채점({ 출력: f1, 창고 });
  const 이어감 = [{ 컷: 'C1', 지문: 나무.그림지문(편, 'C1') }];
  const f2 = 나무.회차(편, { 이름: '굽기전_20261206-1100', 다시: true, 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f2, 창고, [{ 칸: 감정칸이름, 이어감 }]);
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' });
  const f3 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f3, 창고, [{ 칸: 감정칸이름, 이어감 }]);
  본보기.채점({ 출력: f3, 창고 });
  못이은없이(f3);
  assert.deepEqual(상태표(줄표(편)), {});
  assert.deepEqual(파이썬읽기(편, ['C1']).열린, {});
});

test('GA12(e-r2) — 장 A의 기각이 있어도 장 B의 첫 실림이 빠져 「견줌 파일 없음」이면 장 B 이어감 채점만으로 Node · 파이썬 모두 걷지 않는다', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  const s1 = 나무.싣기(f1, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
  나무.답쓰기(f1, s1.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
  본보기.채점({ 출력: f1, 창고 });
  본보기.정하기({ 출력: f1, 줄이름: '견줌-감정자리-C1', 상태: '기각' });
  나무.그림바꾸기(편, 'C1');
  나무.회차(편, { 이름: '굽기전_20261206-1100', 다시: true, 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });   // 장 B의 첫 실림이 빠졌다
  const f3 = 나무.회차(편, { 이름: '굽기전_20261206-1200', 다시: true, 컷별: ['C1'], 견줌칸: 나무.견줌칸(감정칸이름) });
  나무.싣기(f3, 창고, [{ 칸: 감정칸이름, 이어감: [{ 컷: 'C1', 지문: 나무.그림지문(편, 'C1') }] }]);
  본보기.채점({ 출력: f3, 창고 });
  못이은없이(f3);
  assert.deepEqual(상태표(줄표(편)), { C1: '견줌 파일 없음' });
  assert.deepEqual(파이썬읽기(편, ['C1']).열린, { C1: '견줌 파일 없음' });
});

test('GA15(e-r2) — 결과에 감정 자리 견줌 기록이 있는데 실림에 감정 자리 칸이 없으면(겉의 결만) Node · 파이썬 모두 「견줌 파일 없음」이다', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const f1 = 나무.회차(편, { 이름: '굽기전_20261206-1000', 컷별: ['C1'], 견줌칸: [...나무.견줌칸(감정칸이름), ...나무.견줌칸('겉의 결')] });
  나무.싣기(f1, 창고, [{ 칸: '겉의 결', 잴장: [{ 컷: 'C1' }] }]);
  assert.deepEqual(상태표(줄표(편)), { C1: '견줌 파일 없음' });
  assert.deepEqual(파이썬읽기(편, ['C1']).열린, { C1: '견줌 파일 없음' });
});

test('GA11(e-r2) — 결과.json 「견줌」에 받지 않는 모델 · 빈 모델 · 응답 없음으로 적힌 차림의 답은 미열람 0장이어도 채점에 쓰지 않는다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  for (const [i, 바꿈] of [{ 모델: 'gpt-5' }, { 모델: '' }, { 응답없음: true }].entries()) {
    const 견줌칸 = 나무.견줌칸(감정칸이름).map((x) => (x.차림 === '1' ? { ...x, ...바꿈 } : x));
    const f = 나무.회차(편, { 이름: `굽기전_20261206-10${i}0`, 컷별: ['C1'], 견줌칸 });
    const s = 나무.싣기(f, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
    나무.답쓰기(f, s.열쇠, {});
    본보기.채점({ 출력: f, 창고 });
    const 묶음 = 견결읽기(f).묶음;
    assert.equal(묶음.find((m) => m.차림 === '1').버린갈래, '받지 않는 모델', JSON.stringify(바꿈));
    assert.equal(묶음.find((m) => m.차림 === '2').받음, true);
  }
});

test('GA13(e-r2)·GB5(close) — 새 .takeover 문지기는 건드리지 않되, 10분 넘은 끊긴 .takeover(빈 파일 포함)는 같은 길로 걷어 영구 막힘을 푼다', () => {
  const 폴더 = 새폴더('자물쇠');
  const 자물쇠 = path.join(폴더, 'x.lock');
  const 옛때 = new Date(Date.now() - 3600_000);
  fs.writeFileSync(자물쇠, '끊긴실행.토큰 t\n');
  fs.utimesSync(자물쇠, 옛때, 옛때);
  const 문지기 = `${자물쇠}.${sha256('끊긴실행.토큰').slice(0, 16)}.takeover`;
  // (1) 방금 만든 .takeover는 걷지 않는다
  fs.writeFileSync(문지기, '');
  assert.throws(() => 본보기.자물쇠쥐기(자물쇠, '시험'), /쥐고 있다/);
  assert.equal(fs.existsSync(문지기), true);
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), '끊긴실행.토큰 t\n');
  // (2) 10분 넘게 남은 끊긴 .takeover(빈 파일 포함)는 걷고 새 자물쇠를 쥔다(GB5)
  fs.utimesSync(문지기, 옛때, 옛때);
  const 풀기 = 본보기.자물쇠쥐기(자물쇠, '시험');
  assert.match(fs.readFileSync(자물쇠, 'utf8'), new RegExp(`^${process.pid}\\.`));
  assert.equal(fs.existsSync(문지기), false);
  풀기();
});

test('GA14(e-r2) — 물려받은 GIT_CEILING_DIRECTORIES가 있어도 저장소 안의 무시되지 않는 자리를 저장소 밖으로 읽지 않는다', () => {
  const 저장소 = 임시저장소();
  fs.mkdirSync(path.join(저장소, '공개', '메모'), { recursive: true });
  const 옛 = process.env.GIT_CEILING_DIRECTORIES;
  process.env.GIT_CEILING_DIRECTORIES = 저장소;
  try {
    assert.equal(본보기.안올라가는지([path.join(저장소, '공개', '메모', '견줌_감정자리_1_1.txt')]).ok, false);
  } finally { if (옛 === undefined) delete process.env.GIT_CEILING_DIRECTORIES; else process.env.GIT_CEILING_DIRECTORIES = 옛; }
});

/* ── 화면 · 발표물 칸과 화면본보기 · 등급본보기(2026-12-06 회고 장부 15행) ── */

/** 화면 칸 그림 한 장을 더한다 → 번호 */
function 화면올리기(창고, 원천폴더, 판, { 칸 = '화면 시안', 쪽, 단계, 참고앱, 편 = 다른편, 컨셉 = '공통', 크기 = [40, 30], 시험용, 바뀐것 } = {}) {
  const k = (셈 += 1);
  const 파일 = 단색png(path.join(원천폴더, `원천-${k}.png`), 크기[0], 크기[1], 색(k), { 글덩이: 'PATHMARK-meta' });
  const r = 본보기.더하기({ 창고, 칸, 쪽, ...(단계 ? { 단계 } : { 단계: 본보기.화면칸단계[칸] ?? 칸 }), 컨셉, 편, 출처: `만족-ZQX-${k}`, 그림: 파일, 바뀐것: 바뀐것 || 'QQ-바뀐것표지', ...(참고앱 != null ? { 참고앱 } : {}), ...(시험용 != null ? { 시험용 } : {}) });
  assert.equal(r.ok, true);
  판.set(`창고:${r.번호}`, 색(k));
  return r.번호;
}

test('화면 칸 — 별칭(화면 · 발표물)과 제 단계만 받고, --참고앱은 좋은 줄에만 색인에 참고앱: true로 적으며, 고치기 --참고앱 참|거짓을 받는다', () => {
  const 창고 = 새폴더('창고');
  const 원천 = 단색png(path.join(새폴더('원천'), 'a.png'), 8, 6, 색(1));
  const 바탕 = { 창고, 컨셉: '공통', 출처: '만족-1', 편: 편이름, 그림: 원천 };
  const 가 = 본보기.더하기({ ...바탕, 칸: '화면', 쪽: '좋음', 단계: '완성 화면', 참고앱: true });
  assert.equal(줄(창고, 가.번호).칸, '화면 시안');
  assert.equal(줄(창고, 가.번호).참고앱, true);
  const 원천2 = 단색png(path.join(새폴더('원천'), 'b.png'), 8, 6, 색(2));
  const 나 = 본보기.더하기({ ...바탕, 그림: 원천2, 칸: '발표물', 쪽: '나쁨', 단계: '장표 첫 시안' });
  assert.equal(줄(창고, 나.번호).칸, '발표물 첫 시안');
  assert.equal('참고앱' in 줄(창고, 나.번호), false, '참고앱이 아닌 줄에는 칸을 더하지 않는다');
  assert.throws(() => 본보기.더하기({ ...바탕, 그림: 원천2, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 참고앱: true }), /좋은 줄에만/);
  assert.throws(() => 본보기.더하기({ ...바탕, 그림: 원천2, 칸: '감정 자리', 쪽: '좋음', 단계: '시작 그림', 참고앱: true }), /칸에만 단다/);
  assert.throws(() => 본보기.더하기({ ...바탕, 그림: 원천2, 칸: '화면 시안', 쪽: '좋음', 단계: '시작 그림' }), /완성 화면 단계/);
  assert.throws(() => 본보기.더하기({ ...바탕, 그림: 원천2, 칸: '화면 시안', 쪽: '좋음', 단계: '장표 첫 시안' }), /단계가 없다/);
  assert.throws(() => 본보기.더하기({ ...바탕, 그림: 원천2, 칸: '감정 자리', 쪽: '좋음', 단계: '완성 화면' }), /단계가 없다/);
  // 명령 줄 — --참고앱은 값 없이 받는다
  const 원천3 = 단색png(path.join(새폴더('원천'), 'c.png'), 8, 6, 색(3));
  const 명령 = 실행(['더하기', '--창고', 창고, '--칸', '화면', '--쪽', '좋음', '--단계', '완성 화면', '--컨셉', '공통', '--출처', '만족-3', '--편', 편이름, '--그림', 원천3, '--참고앱']);
  assert.equal(명령.status, 0, 명령.stderr);
  const 셋 = Number(/(\d+)번/.exec(명령.stdout)[1]);
  assert.equal(줄(창고, 셋).참고앱, true);
  const 나쁜참고 = 실행(['더하기', '--창고', 창고, '--칸', '화면', '--쪽', '나쁨', '--단계', '완성 화면', '--컨셉', '공통', '--출처', '지적-4', '--편', 편이름, '--그림', 원천3, '--참고앱']);
  assert.equal(나쁜참고.status, 1);
  assert.match(나쁜참고.stderr, /좋은 줄에만/);
  // 고치기
  본보기.고치기(셋, { 창고, 참고앱: '거짓' });
  assert.equal('참고앱' in 줄(창고, 셋), false);
  본보기.고치기(셋, { 창고, 참고앱: '참' });
  assert.equal(줄(창고, 셋).참고앱, true);
  assert.throws(() => 본보기.고치기(나.번호, { 창고, 참고앱: '참' }), /좋은 줄에만/);
  const 고침명령 = 실행(['고치기', String(셋), '--창고', 창고, '--참고앱', '거짓']);
  assert.equal(고침명령.status, 0, 고침명령.stderr);
  assert.equal('참고앱' in 줄(창고, 셋), false);
  assert.equal(본보기.점검({ 창고 }).ok, true, 본보기.점검({ 창고 }).흠.join('\n'));
});

test('수 · 점검 — 화면 칸 줄이 있을 때만 그 칸 · 단계를 싣고 참고 앱 수를 세며, 영상 칸의 줄 꼴은 그대로다. 참고앱 값이 틀리면 흠', () => {
  const 창고 = 새폴더('창고');
  손창고(창고, [
    { 칸: '감정 자리', 쪽: '좋음' }, { 칸: '감정 자리', 쪽: '나쁨' },
    { 칸: '화면 시안', 단계: '완성 화면', 쪽: '좋음' }, { 칸: '화면 시안', 단계: '완성 화면', 쪽: '좋음' }, { 칸: '화면 시안', 단계: '완성 화면', 쪽: '나쁨' },
    { 칸: '화면 시안', 단계: '완성 화면', 쪽: '좋음', 시험용: true },
  ]);
  const 고친 = 색인(창고);
  고친.줄[3].참고앱 = true;
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(고친));
  const r = 본보기.수({ 창고 });
  assert.equal(r.칸.length, 9, '영상 칸 여덟 + 화면 시안 · 완성 화면');
  const 화면 = r.칸.find((x) => x.칸 === '화면 시안');
  assert.deepEqual({ 단계: 화면.단계, 좋음: 화면.좋음, 참고앱: 화면.참고앱, 나쁨: 화면.나쁨, 시험용: 화면.시험용 }, { 단계: '완성 화면', 좋음: 2, 참고앱: 1, 나쁨: { 실제: 1, 만든: 0 }, 시험용: 1 });
  assert.equal(r.칸.some((x) => x.칸 === '발표물 첫 시안'), false, '줄이 없는 화면 칸은 싣지 않는다');
  assert.equal('참고앱' in r.칸.find((x) => x.칸 === '감정 자리' && x.단계 === '시작 그림'), false, '영상 칸의 꼴은 그대로다');
  const 글 = 실행(['수', '--창고', 창고]);
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /화면 시안 · 완성 화면: 좋음 2\(참고 앱 1\) · 나쁨 1/);
  assert.match(글.stdout, /감정 자리 · 시작 그림: 좋음 1 · 나쁨 1\(실제 1/);
  assert.equal(본보기.점검({ 창고 }).ok, true);
  고친.줄[4].참고앱 = true;   // 나쁜 줄의 참고앱
  고친.줄[0].참고앱 = '예';   // 영상 칸 · 참 · 거짓이 아님
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(고친));
  const 흠 = 본보기.점검({ 창고 }).흠.join('\n');
  assert.match(흠, /5번: 참고앱은 화면 칸의 좋은 줄에만/);
  assert.match(흠, /1번: 참고앱이 참 · 거짓이 아니다/);
});

test('화면본보기뽑기 — 만족 사례 · 참고 앱 · 지적본을 하나씩, 시험용과 지금 편은 빼고, 중립 이름의 메타데이터 없는 png로 뜬다(같은 소금이면 같은 답)', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천-PATHMARK');
  const 판 = new Map();
  const 만족 = 화면올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  const 참고 = 화면올리기(창고, 원천폴더, 판, { 쪽: '좋음', 참고앱: true });
  const 지적 = 화면올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  const 시험 = 화면올리기(창고, 원천폴더, 판, { 쪽: '좋음', 시험용: true });
  const 지금 = 화면올리기(창고, 원천폴더, 판, { 쪽: '나쁨', 편: path.join('/어딘가', 편이름) });
  화면올리기(창고, 원천폴더, 판, { 칸: '발표물 첫 시안', 쪽: '좋음' });   // 다른 칸
  const 판폴더 = path.join(새폴더('판뿌리'), '본보기판');
  const r = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 편표식: 본보기.편표식(편이름), 소금: '가', 판폴더 });
  assert.equal(r.ok, true, r.까닭);
  assert.equal(r.칸, '화면 시안');
  assert.equal(r.단계, '완성 화면');
  assert.deepEqual(r.부족구분, []);
  assert.deepEqual(r.항목.map((x) => x.구분).sort(), ['만족 사례', '지적본', '참고 앱'].sort());
  const 번호 = Object.fromEntries(r.항목.map((x) => [x.구분, x.번호]));
  assert.deepEqual(번호, { '만족 사례': 만족, '참고 앱': 참고, 지적본: 지적 });
  assert.ok(![시험, 지금].some((n) => r.항목.some((x) => x.번호 === n)), '시험용 · 지금 편 줄은 쓰지 않는다');
  assert.deepEqual(fs.readdirSync(판폴더).sort(), ['본보기_01.png', '본보기_02.png', '본보기_03.png']);
  for (const x of r.항목) {
    assert.equal(path.dirname(x.파일), path.resolve(판폴더));
    const p = png읽기(x.파일);
    assert.deepEqual(p.덩이들, ['IHDR', 'IDAT', 'IEND'], '메타데이터 덩이를 싣지 않는다');
    assert.ok(!p.바이트.includes(Buffer.from('PATHMARK')));
    assert.equal(x.방향, '가로');
    assert.equal(색이름(p.첫화소, 판), `창고:${x.번호}`);
  }
  // 같은 소금이면 같은 차례
  const 또 = 본보기.화면본보기뽑기({ 창고, 칸: '화면', 편표식: 본보기.편표식(편이름), 소금: '가', 판폴더: path.join(path.dirname(판폴더), '또') });
  assert.deepEqual(또.항목.map((x) => [path.basename(x.파일), x.번호]), r.항목.map((x) => [path.basename(x.파일), x.번호]));
  // 명령 줄(--json) — 끝 코드 0, 출처 · 원천 경로가 실리지 않는다
  const 명령 = 실행(['화면본보기', '--창고', 창고, '--칸', '화면 시안', '--편', 편이름, '--소금', '가', '--판폴더', path.join(path.dirname(판폴더), '명령'), '--json']);
  assert.equal(명령.status, 0, 명령.stderr);
  for (const 낱 of ['ZQX', 'PATHMARK', 편이름]) assert.ok(!명령.stdout.includes(낱), `출력에 「${낱}」이(가) 있다`);
  assert.equal(JSON.parse(명령.stdout).항목.length, 3);
});

test('화면본보기뽑기 — 모자란 구분은 부족구분에 적고, 쓸 본보기가 없으면 ok: false(명령 줄 2), 창고가 없어도 던지지 않는다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  화면올리기(창고, 원천폴더, 판, { 칸: '발표물 첫 시안', 쪽: '나쁨' });
  화면올리기(창고, 원천폴더, 판, { 칸: '발표물 첫 시안', 쪽: '좋음', 시험용: true });
  화면올리기(창고, 원천폴더, 판, { 칸: '발표물 첫 시안', 쪽: '좋음', 참고앱: true, 편: 편이름 });
  const 뿌리 = 새폴더('판뿌리');
  const r = 본보기.화면본보기뽑기({ 창고, 칸: '발표물', 편표식: 본보기.편표식(편이름), 소금: 'x', 판폴더: path.join(뿌리, '가') });
  assert.equal(r.ok, true, r.까닭);
  assert.equal(r.단계, '장표 첫 시안');
  assert.deepEqual(r.항목.map((x) => x.구분), ['지적본']);
  assert.deepEqual(r.부족구분, ['만족 사례', '참고 앱']);
  const 없음 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 소금: 'x', 판폴더: path.join(뿌리, '나') });
  assert.equal(없음.ok, false);
  assert.deepEqual(없음.부족구분, ['만족 사례', '참고 앱', '지적본']);
  assert.equal(fs.existsSync(path.join(뿌리, '나')), false, '판폴더를 만들지 않는다');
  const 명령 = 실행(['화면본보기', '--창고', 창고, '--칸', '화면 시안', '--판폴더', path.join(뿌리, '다')]);
  assert.equal(명령.status, 2);
  const 빈창고 = 본보기.화면본보기뽑기({ 창고: path.join(바깥, '없는창고'), 칸: '화면 시안', 판폴더: path.join(뿌리, '라') });
  assert.equal(빈창고.ok, false);
  assert.equal(본보기.화면본보기뽑기({ 창고, 칸: '감정 자리', 판폴더: path.join(뿌리, '마') }).ok, false);
  assert.equal(실행(['화면본보기', '--창고', 창고, '--칸', '감정 자리', '--판폴더', path.join(뿌리, '마')]).status, 1);
  assert.equal(실행(['화면본보기', '--창고', 창고, '--칸', '화면 시안', '--방향', '비스듬', '--판폴더', path.join(뿌리, '마')]).status, 1);
});

test('화면본보기 · 등급본보기 — 판폴더가 저장소 안의 무시되지 않는 자리면 아무것도 쓰지 않고 거절한다(명령 줄 1)', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  화면올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  const 등급 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  본보기.고치기(등급, { 창고, 등급: '다시 굽기' });
  const 저장소 = 임시저장소('무시됨/\n');
  const 화면 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 판폴더: path.join(저장소, '공개', '판') });
  assert.equal(화면.ok, false);
  assert.match(화면.까닭, /공개 저장소에 올라갈 수 있다/);
  const 등 = 본보기.등급본보기뽑기({ 창고, 단계: '시작 그림', 판폴더: path.join(저장소, '공개', '등급') });
  assert.equal(등.ok, false);
  assert.match(등.까닭, /공개 저장소에 올라갈 수 있다/);
  assert.deepEqual(fs.readdirSync(저장소).sort(), ['.git', '.gitignore'], '아무것도 쓰지 않는다');
  assert.equal(실행(['등급본보기', '--창고', 창고, '--단계', '시작 그림', '--판폴더', path.join(저장소, '공개', '등급')]).status, 1);
  // 무시되는 자리는 쓴다
  const 됨 = 본보기.등급본보기뽑기({ 창고, 단계: '시작 그림', 판폴더: path.join(저장소, '무시됨', '등급') });
  assert.equal(됨.ok, true, 됨.까닭);
  assert.ok(fs.existsSync(path.join(저장소, '무시됨', '등급', '등급_다시굽기_1.png')));
});

test('등급본보기뽑기 — 등급이 적힌 지적본만, 시험용 · 지금 편 · 좋은 줄 · 다른 단계는 빼고, 서로 다른 칸 · 바뀐것을 먼저 고르며 출처 · 편 · 경로를 돌려주지 않는다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천-PATHMARK');
  const 판 = new Map();
  const 올려 = (덧, 등급) => { const n = 그림올리기(창고, 원천폴더, 판, 덧); if (등급) 본보기.고치기(n, { 창고, 등급 }); return n; };
  const 감정1 = 올려({ 쪽: '나쁨', 칸: '감정 자리', 바뀐것: '눈빛이 비었다' }, '다시 굽기');
  const 감정2 = 올려({ 쪽: '나쁨', 칸: '감정 자리', 바뀐것: '눈빛이 비었다' }, '다시 굽기');
  const 겉 = 올려({ 쪽: '나쁨', 칸: '겉의 결', 바뀐것: '손가락이 녹았다' }, '다시 굽기');
  const 마감 = 올려({ 쪽: '나쁨', 칸: '글자의 결' }, '그대로 마감');
  본보기.고치기(마감, { 창고, 바뀐것: '없음' });
  const 시험 = 올려({ 쪽: '나쁨', 칸: '겉의 결', 시험용: true }, '그대로 마감');
  const 지금 = 올려({ 쪽: '나쁨', 칸: '겉의 결', 편: 편이름 }, '그대로 마감');
  const 좋음 = 올려({ 쪽: '좋음', 칸: '감정 자리' }, '그대로 마감');
  const 다른단계 = 올려({ 쪽: '나쁨', 칸: '감정 자리', 단계: '영상에서 뜬 장' }, '다시 굽기');
  올려({ 쪽: '나쁨', 칸: '감정 자리' }, null);   // 등급 없음
  const 판폴더 = path.join(새폴더('판뿌리'), '등급본보기');
  const r = 본보기.등급본보기뽑기({ 창고, 단계: '시작 그림', 편표식: 본보기.편표식(편이름), 소금: '굽기전_1', 판폴더 });
  assert.equal(r.ok, true, r.까닭);
  assert.equal(r.단계, '시작 그림');
  assert.equal(r.다시굽기.length, 2);
  assert.deepEqual(r.다시굽기.map((x) => x.칸).sort(), ['감정 자리', '겉의 결'], '서로 다른 칸을 먼저');
  assert.deepEqual(r.다시굽기.map((x) => x.흠요약).sort(), ['눈빛이 비었다', '손가락이 녹았다'].sort());
  assert.deepEqual(r.그대로마감, [{ 칸: '글자의 결', 단계: '시작 그림', 그림: path.join(판폴더, '등급_그대로마감_1.png'), 흠요약: '글자의 결 기준 흠' }]);
  assert.deepEqual(r.부족등급, ['그대로 마감']);
  assert.deepEqual(fs.readdirSync(판폴더).sort(), ['등급_그대로마감_1.png', '등급_다시굽기_1.png', '등급_다시굽기_2.png']);
  const 쓴번호 = new Set();
  for (const x of [...r.다시굽기, ...r.그대로마감]) {
    assert.deepEqual(Object.keys(x), ['칸', '단계', '그림', '흠요약']);
    const p = png읽기(x.그림);
    assert.deepEqual(p.덩이들, ['IHDR', 'IDAT', 'IEND']);
    쓴번호.add(Number(색이름(p.첫화소, 판).split(':')[1]));
  }
  for (const n of [시험, 지금, 좋음, 다른단계]) assert.equal(쓴번호.has(n), false, `${n}번은 쓰지 않는다`);
  assert.ok(쓴번호.has(겉) && 쓴번호.has(마감) && (쓴번호.has(감정1) || 쓴번호.has(감정2)));
  // 같은 소금이면 같은 답
  const 또 = 본보기.등급본보기뽑기({ 창고, 단계: '시작 그림', 편표식: 본보기.편표식(편이름), 소금: '굽기전_1', 판폴더: path.join(path.dirname(판폴더), '또') });
  assert.deepEqual(또.다시굽기.map((x) => x.흠요약), r.다시굽기.map((x) => x.흠요약));
  // 명령 줄 — 출처 · 편 이름 · 원천 경로를 싣지 않는다
  const 명령 = 실행(['등급본보기', '--창고', 창고, '--단계', '시작 그림', '--편', path.join('/편들', 편이름), '--소금', '굽기전_1', '--판폴더', path.join(path.dirname(판폴더), '명령'), '--상한', '1', '--json']);
  assert.equal(명령.status, 0, 명령.stderr);
  for (const 낱 of ['ZQX', 'PATHMARK', 편이름, '출처', '편표식']) assert.ok(!명령.stdout.includes(낱), `출력에 「${낱}」이(가) 있다`);
  const j = JSON.parse(명령.stdout);
  assert.deepEqual(Object.keys(j), ['ok', '단계', '다시굽기', '그대로마감', '부족등급']);
  assert.equal(j.다시굽기.length, 1);
  assert.deepEqual(j.부족등급, []);
});

test('등급본보기뽑기 — 창고가 없거나 등급 본보기가 없으면 두 등급 모두 비운 ok: false(명령 줄 2), 단계가 틀리면 1', () => {
  const 뿌리 = 새폴더('판뿌리');
  const 없음 = 본보기.등급본보기뽑기({ 창고: path.join(바깥, '없는창고'), 단계: '시작 그림', 판폴더: path.join(뿌리, '가') });
  assert.equal(없음.ok, false);
  assert.deepEqual({ 다시굽기: 없음.다시굽기, 그대로마감: 없음.그대로마감, 부족등급: 없음.부족등급 }, { 다시굽기: [], 그대로마감: [], 부족등급: ['다시 굽기', '그대로 마감'] });
  const 창고 = 새폴더('창고');
  손창고(창고, [{ 칸: '감정 자리', 쪽: '나쁨' }, { 칸: '감정 자리', 쪽: '나쁨', 등급: '다시 굽기', 시험용: true }, { 칸: '말소리', 쪽: '나쁨', 등급: '다시 굽기' }]);
  const 빈 = 본보기.등급본보기뽑기({ 창고, 단계: '시작 그림', 판폴더: path.join(뿌리, '나') });
  assert.equal(빈.ok, false);
  assert.deepEqual(빈.부족등급, ['다시 굽기', '그대로 마감']);
  assert.equal(fs.existsSync(path.join(뿌리, '나')), false);
  const 명령 = 실행(['등급본보기', '--창고', 창고, '--단계', '시작 그림', '--판폴더', path.join(뿌리, '다'), '--json']);
  assert.equal(명령.status, 2);
  assert.equal(JSON.parse(명령.stdout).ok, false);
  assert.equal(실행(['등급본보기', '--창고', 창고, '--단계', '완성 화면', '--판폴더', path.join(뿌리, '라')]).status, 1);
  assert.equal(실행(['등급본보기', '--창고', 창고, '--단계', '시작 그림', '--판폴더', path.join(뿌리, '라'), '--상한', '둘']).status, 1);
  assert.equal(본보기.등급본보기뽑기({ 창고, 단계: '섞기 전 목소리', 판폴더: path.join(뿌리, '라') }).ok, false);
});

test('GA1 — 같은 판폴더에 화면본보기 · 등급본보기를 다시 뽑으면 앞 회차의 본보기를 덮거나 지우지 않고 거절하며, 변환이 실패해도 기존 파일은 한 바이트도 바뀌지 않는다', ffmpeg필요, () => {
  const 창고 = 새폴더('창고');
  const 원천폴더 = 새폴더('원천');
  const 판 = new Map();
  화면올리기(창고, 원천폴더, 판, { 쪽: '좋음' });
  화면올리기(창고, 원천폴더, 판, { 쪽: '좋음', 참고앱: true });
  화면올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  const 등급 = 그림올리기(창고, 원천폴더, 판, { 쪽: '나쁨' });
  본보기.고치기(등급, { 창고, 등급: '다시 굽기' });
  const 판폴더 = path.join(새폴더('판뿌리'), '판');
  const 첫 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 소금: '가', 판폴더 });
  assert.equal(첫.ok, true, 첫.까닭);
  const 첫장 = path.join(판폴더, '본보기_01.png');
  const 원래 = fs.readFileSync(첫장);
  // 다시 뽑기 — 거절, 기존 파일은 그대로
  const 또 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 소금: '나', 판폴더 });
  assert.equal(또.ok, false);
  assert.match(또.까닭, /덮어쓰지 않는다/);
  assert.ok(Buffer.compare(fs.readFileSync(첫장), 원래) === 0, '본보기_01.png가 그대로다');
  assert.deepEqual(fs.readdirSync(판폴더).sort(), ['본보기_01.png', '본보기_02.png', '본보기_03.png']);
  // 01만 남긴 채(02 · 03을 치운 뒤) ffmpeg 없이 다시 부르면 — 01이 있어 거절, 01은 그대로, 새 파일도 없다
  fs.rmSync(path.join(판폴더, '본보기_02.png'));
  fs.rmSync(path.join(판폴더, '본보기_03.png'));
  // ffmpeg가 든 PATH 칸만 뺀다(git은 남겨 올라가는 자리 검사는 그대로 돈다) — 변환 자체가 실패하는 회차
  const 경로키 = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const ffmpeg없는 = String(process.env[경로키] || '').split(path.delimiter).filter((d) => d && !['ffmpeg', 'ffmpeg.exe'].some((f) => fs.existsSync(path.join(d, f)))).join(path.delimiter);
  const 빈PATH = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH')), [경로키]: ffmpeg없는 };
  const 명령 = 실행(['화면본보기', '--창고', 창고, '--칸', '화면 시안', '--소금', '가', '--판폴더', 판폴더], { env: 빈PATH });
  assert.notEqual(명령.status, 0);
  assert.ok(Buffer.compare(fs.readFileSync(첫장), 원래) === 0);
  assert.deepEqual(fs.readdirSync(판폴더), ['본보기_01.png']);
  // 변환이 실패하는 회차(ffmpeg 없음) — 남의 파일이 든 새 판폴더에 아무것도 쓰지 않고 남의 파일도 지우지 않는다
  const 남폴더 = path.join(새폴더('판뿌리'), '남');
  fs.mkdirSync(남폴더);
  fs.writeFileSync(path.join(남폴더, '남의.png'), 'x');
  const 실패 = 실행(['화면본보기', '--창고', 창고, '--칸', '화면 시안', '--판폴더', 남폴더], { env: 빈PATH });
  assert.notEqual(실패.status, 0);
  assert.match(실패.stderr + 실패.stdout, /ffmpeg/, '변환(ffmpeg) 단계에서 실패했다');
  assert.deepEqual(fs.readdirSync(남폴더), ['남의.png']);
  // 등급본보기도 같다
  const 등폴더 = path.join(새폴더('판뿌리'), '등급');
  assert.equal(본보기.등급본보기뽑기({ 창고, 단계: '시작 그림', 판폴더: 등폴더 }).ok, true);
  const 등첫 = path.join(등폴더, '등급_다시굽기_1.png');
  const 등원래 = fs.readFileSync(등첫);
  const 등또 = 본보기.등급본보기뽑기({ 창고, 단계: '시작 그림', 소금: '다른', 판폴더: 등폴더 });
  assert.equal(등또.ok, false);
  assert.ok(Buffer.compare(fs.readFileSync(등첫), 등원래) === 0);
});

test('GA3 — --칸 constructor · toString 같은 원형 이름은 칸으로 받지 않고 색인도 바뀌지 않는다', () => {
  const 창고 = 새폴더('창고');
  const 원천 = 단색png(path.join(새폴더('원천'), 'a.png'), 8, 6, 색(1));
  const 바탕 = { 창고, 컨셉: '공통', 출처: '만족-1', 편: 편이름, 그림: 원천, 쪽: '좋음' };
  const 됨 = 본보기.더하기({ ...바탕, 칸: '화면', 단계: '완성 화면' });
  assert.equal(됨.ok, true);
  const 전 = fs.readFileSync(path.join(창고, '색인.json'), 'utf8');
  for (const 칸 of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    assert.throws(() => 본보기.더하기({ ...바탕, 칸, 단계: '시작 그림' }), /모르는 칸이다/, 칸);
    const r = 실행(['더하기', '--창고', 창고, '--칸', 칸, '--쪽', '좋음', '--단계', '시작 그림', '--컨셉', '공통', '--출처', '만족-1', '--편', 편이름, '--그림', 원천]);
    assert.equal(r.status, 1, `${칸}: ${r.stderr}`);
    assert.equal(본보기.화면본보기뽑기({ 창고, 칸, 판폴더: path.join(바깥, 'x') }).ok, false);
  }
  assert.equal(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'), 전, '색인이 바뀌지 않는다');
});

/* ── GPT 재검수(origin-261205-전체-video-gate-hear-and-compare-close-r2) 회귀 — GA3 · GA8 · GA9 · GA10 · GA15 ── */
// 손으로 짓는 회차 — 실림 글의 sha256이 실림지문이다(BOM · CR이 없으면 Node 실림글지문 · 파이썬 _견실림지문과 같다)
function 손회차(편, 이름, { 다시 = false, 견줌칸 = 나무.견줌칸(감정칸이름), 실림, 줄 = [], 묶음 = null, 덧 = {} }) {
  const f = 나무.회차(편, { 이름, 다시, 컷별: ['C1'], 견줌칸 });
  const 글 = JSON.stringify(실림);
  fs.writeFileSync(path.join(f, '견줌실림.json'), 글);
  const 받은묶음 = 묶음 || ['1', '2'].map((차림) => ({ 칸: 감정칸이름, 묶음: 1, 차림, 받음: true, 버린갈래: null }));
  fs.writeFileSync(path.join(f, '견줌결과.json'), JSON.stringify({ 판: 1, 실림지문: sha256(글), 묶음: 받은묶음, 줄, 못가린줄: [], ...덧 }));
  return f;
}
const 손줄 = (컷, 장지문, 가린쪽, 상태) => ({ 이름: `견줌-감정자리-${컷}`, 칸: 감정칸이름, 컷, 장지문, 가린쪽, 상태, 붙임: null });

test('GA8(close-r2) — 장 A 닫힘 → 새 장 B 갈림(채점 전) → B 이어감: 채점은 갈린 기록을 앞 판정으로 잇지 않아 못이은컷에 넣고, 열린줄(Node · 파이썬)은 옛 장 A의 닫힘으로 덮개를 걷지 않는다', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const A = 'a'.repeat(64), B = 'b'.repeat(64);
  손회차(편, '굽기전_20261207-1000', { 실림: { 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1', 지문: A, 묶음: 1 }] }] }, 줄: [손줄('C1', A, ['나쁜 쪽', '나쁜 쪽'], '닫힘')] });
  손회차(편, '굽기전_20261207-1100', { 다시: true, 실림: { 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1', 지문: B, 묶음: 1 }] }] }, 줄: [손줄('C1', B, ['좋은 쪽', '나쁜 쪽'], null)] });
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' }, '새 장이 갈렸으면 채점 전');
  assert.deepEqual(파이썬읽기(편, ['C1']).열린, { C1: '채점 전' });
  // 셋째 회차 — 장 B를 이어감으로만 실어 채점한다
  const f3 = 나무.회차(편, { 이름: '굽기전_20261207-1200', 다시: true, 컷별: ['C1'], 견줌칸: [] });
  나무.싣기(f3, 창고, [{ 칸: 감정칸이름, 잴장: [], 이어감: [{ 컷: 'C1', 지문: B }] }]);
  본보기.채점({ 출력: f3, 창고 });
  const 결 = 견결읽기(f3);
  assert.deepEqual(결.못이은컷, ['C1'], '갈린(참고) 기록은 유효한 앞 판정이 아니다');
  assert.ok(!결.줄.some((z) => z.컷 === 'C1' && z.상태 === '닫힘'), JSON.stringify(결.줄));
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' });
  assert.deepEqual(파이썬읽기(편, ['C1']).열린, { C1: '채점 전' });
  // 옛 채점이 못이은컷을 비워 두었어도(읽기 쪽 덮개) 다른 장의 닫힘으로 채점 전을 걷지 않는다
  fs.writeFileSync(path.join(f3, '견줌결과.json'), JSON.stringify({ ...결, 못이은컷: [] }));
  assert.deepEqual(상태표(줄표(편)), { C1: '채점 전' });
  assert.deepEqual(파이썬읽기(편, ['C1']).열린, { C1: '채점 전' });
});

test('GA15(close-r2) — 채점 뒤 바뀐 실림에서 다른 감정 자리 컷(C02)은 남고 C01만 빠지면 C01은 견줌 파일 없음이다(앞 회차 닫힘이 되살아나지 않는다 · Node · 파이썬 같다)', 파이썬필요, () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C01', 'C02'] });
  const A = 'a'.repeat(64), B = 'b'.repeat(64), X = 'c'.repeat(64);
  손회차(편, '굽기전_20261207-1000', { 실림: { 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C01', 지문: A, 묶음: 1 }] }] }, 줄: [손줄('C01', A, ['나쁜 쪽', '나쁜 쪽'], '닫힘')] });
  const f2 = 손회차(편, '굽기전_20261207-1100', {
    다시: true,
    실림: { 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C01', 지문: B, 묶음: 1 }, { 컷: 'C02', 지문: X, 묶음: 1 }] }] },
    줄: [손줄('C01', B, ['나쁜 쪽', '나쁜 쪽'], '확인'), 손줄('C02', X, ['나쁜 쪽', '나쁜 쪽'], '확인')],
  });
  assert.deepEqual(상태표(줄표(편)), { C01: '확인', C02: '확인' });
  // 실림을 C02만 남긴 파일로 바꿨다 — 지문이 달라 채점한 실림이 아니다
  fs.writeFileSync(path.join(f2, '견줌실림.json'), JSON.stringify({ 판: 1, 칸: [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C02', 지문: X, 묶음: 1 }] }] }));
  const 기대 = { C01: '견줌 파일 없음', C02: '채점 전' };
  assert.deepEqual(상태표(줄표(편)), 기대);
  assert.deepEqual(파이썬읽기(편, ['C01', 'C02']).열린, 기대);
});

test('GA10(close-r2) — 결과.json 「견줌」 행에 못연그림수 · 답한장수가 비음수 정수로 적히지 않았으면(빠짐 · null · 글) 그 차림의 답을 「받지 않는 모델」로 버린다', () => {
  const 뿌리 = 새폴더('견줌뿌리');
  const 창고 = path.join(뿌리, '창고');
  const 편 = 나무.편짓기(뿌리, { 컷: ['C1'] });
  const 경우 = [
    ['못연그림수 빠짐', (x) => { const y = { ...x }; delete y.못연그림수; return y; }],
    ['못연그림수 null', (x) => ({ ...x, 못연그림수: null })],
    ['못연그림수 글', (x) => ({ ...x, 못연그림수: '0' })],
    ['못연그림수 음수', (x) => ({ ...x, 못연그림수: -1 })],
    ['답한장수 빠짐', (x) => { const y = { ...x }; delete y.답한장수; return y; }],
    ['답한장수 글', (x) => ({ ...x, 답한장수: '3' })],
  ];
  경우.forEach(([이름, 고침], i) => {
    const 견줌칸 = 나무.견줌칸(감정칸이름).map((x) => (x.차림 === '1' ? 고침(x) : x));
    const f = 나무.회차(편, { 이름: `굽기전_20261207-${String(1000 + i)}`, 다시: i > 0, 컷별: ['C1'], 견줌칸 });
    const s = 나무.싣기(f, 창고, [{ 칸: 감정칸이름, 잴장: [{ 컷: 'C1' }] }]);
    나무.답쓰기(f, s.열쇠, { [감정칸이름]: { C1: ['나쁨', '나쁨'] } });
    본보기.채점({ 출력: f, 창고 });
    assert.deepEqual(견결읽기(f).묶음.map((m) => [m.차림, m.받음, m.버린갈래]), [['1', false, '받지 않는 모델'], ['2', true, null]], 이름);
  });
});

test('GA3(close-r2) — Windows에서는 대소문자만 다른 회차 폴더(마감_…_A와 --출력의 마감_…_a)를 한 폴더로 세어 한 번만 쥔다', () => {
  const 뿌리 = 새폴더('대소문자');
  const 편 = path.join(뿌리, '편');
  const 큰 = path.join(편, '검수', '마감_20261207-1040_A');
  fs.mkdirSync(큰, { recursive: true });
  fs.writeFileSync(path.join(큰, '결과.json'), '{}');
  const 옛 = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'win32' });
  let 풀기;
  try { 풀기 = 본보기.편회차잠그기(path.join(편, '검수', '마감_20261207-1040_a')); } finally { Object.defineProperty(process, 'platform', 옛); }
  assert.deepEqual(fs.readdirSync(path.join(편, '검수')), ['마감_20261207-1040_A'], '대소문자만 다른 둘째 폴더를 따로 만들거나 쥐지 않는다');
  assert.ok(fs.existsSync(path.join(큰, '메모', '.견줌결과.lock')));
  풀기();
  assert.equal(fs.existsSync(path.join(큰, '메모', '.견줌결과.lock')), false);
});

test('GA9(close-r2) — 자물쇠 쥐기 · 넘겨받기 · 풀기는 OS 커널 잠금(node:sqlite BEGIN IMMEDIATE) 안에서만 자물쇠를 고친다: 임계 구역을 쥔 실행이 있으면 기다리거나 손대지 않고, 자물쇠 폴더에는 자물쇠 말고 남는 파일이 없다', async (t) => {
  const { spawn } = require('node:child_process');
  const 폴더 = 새폴더('자물쇠');
  const 자물쇠 = path.join(폴더, 'x.lock');
  const 절대자물쇠 = path.resolve(자물쇠);
  const 열쇠경로 = process.platform === 'win32' ? 절대자물쇠.toLowerCase() : 절대자물쇠;
  const 잠금파일 = path.join(공용임시(), 'synk-gate-locks', `${sha256(열쇠경로).slice(0, 24)}.sqlite`);
  // 다른 실행이 임계 구역 안에서 멈춘 것과 같다 — 그 실행이 OS 잠금을 쥔 채 ms 동안, ms가 없으면 stdin을 닫을 때까지 머문다.
  // 놓은 때를 적어 두고 견준다. 벽시계로 재면 PC가 밀린 날 5초 기다리기가 7초를 넘겨 흔들렸다(12-25)
  const 놓은때 = path.join(새폴더('자물쇠-놓은때'), '때.txt');
  const 쥔실행 = (ms) => new Promise((풀림, 실패) => {
    const 몸 = `const { OS잠금 } = require(${JSON.stringify(path.join(__dirname, '..', 'tools', 'lib', 'OS잠금.js'))});
const 잠금 = OS잠금(${JSON.stringify(잠금파일)}, { 기다림ms: 0 });
if (잠금.busy) { console.log('busy'); process.exit(1); }
console.log('ready');
const 놓기 = () => { require('node:fs').writeFileSync(${JSON.stringify(놓은때)}, String(Date.now())); 잠금.풀기(); process.exit(0); };
${ms ? `setTimeout(놓기, ${ms})` : "process.stdin.on('end', 놓기).resume()"};`;
    const c = spawn(process.execPath, ['-e', 몸], { stdio: ['pipe', 'pipe', 'inherit'] });
    t.after(() => c.kill()); // 시험이 깨져도 잠금을 쥔 채 남지 않게
    let 글 = '';
    c.stdout.on('data', (d) => { 글 += d; if (글.includes('ready')) 풀림(c); else if (글.includes('busy')) 실패(new Error('busy')); });
    c.on('error', 실패);
  });
  const 끝남 = (c) => new Promise((r) => (c.exitCode !== null ? r() : c.on('exit', r)));
  const 옛때 = new Date(Date.now() - 3600_000);
  // ① 짧게 쥔 실행 — 끝날 때까지 기다렸다가 끊긴 자물쇠를 넘겨받는다
  fs.writeFileSync(자물쇠, '끊긴실행.토큰 t\n');
  fs.utimesSync(자물쇠, 옛때, 옛때);
  const 짧은 = await 쥔실행(1200);
  const 풀기 = 본보기.자물쇠쥐기(자물쇠, '시험');
  const 쥔때 = Date.now();
  assert.ok(fs.existsSync(놓은때) && 쥔때 >= Number(fs.readFileSync(놓은때, 'utf8')), '임계 구역이 비기를 기다렸다가 쥔다');
  assert.match(fs.readFileSync(자물쇠, 'utf8'), new RegExp(`^${process.pid}\\.[0-9a-f]{16} `));
  await 끝남(짧은);
  // ② 풀기도 임계 구역 안에서만 — 다른 실행이 쥔 동안에는 기다렸다가 제 토큰일 때만 걷는다
  const 또 = await 쥔실행(800);
  풀기();
  assert.equal(fs.existsSync(자물쇠), false);
  await 끝남(또);
  // ③ 임계 구역을 5초 넘게 쥐고 있으면 끊긴 자물쇠라도 손대지 않고 멈춘다(토큰을 읽고 멈춘 다른 실행의 자물쇠를 옮기지 않는다)
  fs.writeFileSync(자물쇠, '끊긴실행.토큰 t\n');
  fs.utimesSync(자물쇠, 옛때, 옛때);
  const 긴 = await 쥔실행();
  assert.throws(() => 본보기.자물쇠쥐기(자물쇠, '시험'), /잠금 문을 5초 안에 잡지 못했다/);
  assert.equal(fs.readFileSync(자물쇠, 'utf8'), '끊긴실행.토큰 t\n');
  긴.stdin.end();
  await 끝남(긴);
  const 셋째 = 본보기.자물쇠쥐기(자물쇠, '시험');
  셋째();
  assert.deepEqual(fs.readdirSync(폴더), [], '.takeover · .걷기 같은 옆 파일이 남지 않는다');
});

/* ── 화면 맹검 자기 지적본 자동 제외(12-08 — 1차 README 폴더 · 2차 격자 지문 거리) ── */

function 무늬png(파일, 너비, 높이, 색함수) {
  const rgb = Buffer.alloc(너비 * 높이 * 3);
  for (let y = 0; y < 높이; y += 1) {
    for (let x = 0; x < 너비; x += 1) {
      const [r, g, b] = 색함수(x, y, 너비, 높이);
      const o = (y * 너비 + x) * 3;
      rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
    }
  }
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, 본보기.png글(너비, 높이, rgb));
  return 파일;
}

test('그림눈.격자거리 · 격자가까움 — 수정본은 잡고, 서로 다른 어두운 화면 · 비슷 구도 타 화면 · 깨진 입력은 가른다', () => {
  const 그림눈 = require('../tools/lib/그림눈.js');
  const 격 = (fn) => {
    const b = Buffer.alloc(4096);
    for (let y = 0; y < 64; y += 1) for (let x = 0; x < 64; x += 1) b[y * 64 + x] = Math.max(0, Math.min(255, Math.round(fn(x, y))));
    return b.toString('base64');
  };
  // 기본 UI 화면 A(상단 바 + 좌측 밝은 히어로 + 우측 어두운 패널)
  const a1 = 격((x, y) => (y < 8 ? 220 : x < 36 ? 200 : 30));
  // 수정본 A2(같은 뼈대, 우측 하단 작은 영역만 살짝 바뀜 → 평균차이 작고 상관 높음)
  const a2 = 격((x, y) => (y < 8 ? 220 : x < 36 ? 200 : (y > 46 && x > 48 ? 150 : 30)));
  assert.equal(그림눈.격자가까움(a1, a1), true);
  const d수정 = 그림눈.격자거리(a1, a2);
  assert.ok(d수정.평균차이 <= 14 && d수정.상관 >= 0.65, JSON.stringify(d수정));
  assert.equal(그림눈.격자가까움(a1, a2), true);

  // 서로 다른 어두운 화면 둘(배경은 둘 다 10이지만 밝은 카드 자리가 완전히 다름 → 평균차이 <= 14여도 상관 낮아 거짓)
  const dark1 = 격((x, y) => (x >= 4 && x < 24 && y >= 8 && y < 22 ? 100 : 10));
  const dark2 = 격((x, y) => (x >= 38 && x < 58 && y >= 40 && y < 54 ? 100 : 10));
  const d어둠 = 그림눈.격자거리(dark1, dark2);
  assert.ok(d어둠.평균차이 <= 14 && d어둠.상관 < 0.2, JSON.stringify(d어둠));
  assert.equal(그림눈.격자가까움(dark1, dark2), false, '서로 다른 어두운 화면을 같은 화면으로 오탐하지 않는다');

  // 비슷한 레이아웃이지만 전체 밝기가 크게 다른 화면(상관 높지만 평균차이 큼 → 거짓)
  const shifted = 격((x, y) => (y < 8 ? 160 : x < 36 ? 140 : 10));
  const d이동 = 그림눈.격자거리(a1, shifted);
  assert.ok(d이동.상관 > 0.9 && d이동.평균차이 > 30, JSON.stringify(d이동));
  assert.equal(그림눈.격자가까움(a1, shifted), false);

  // 단색: 같은 색은 참, 다른 색 · 패턴 대비는 거짓
  const 단1 = 격(() => 80), 단2 = 격(() => 200);
  assert.equal(그림눈.격자가까움(단1, 단1), true);
  assert.equal(그림눈.격자가까움(단1, 단2), false);
  assert.equal(그림눈.격자가까움(단1, a1), false);

  // 깨진 입력 · 길이 오류 · 비정규 base64는 null/false
  for (const 나쁨 of [null, '', 'abc', Buffer.alloc(100).toString('base64'), `${a1.slice(0, -1)}!`]) {
    assert.equal(그림눈.격자버퍼(나쁨), null);
    assert.equal(그림눈.격자거리(나쁨, a1), null);
    assert.equal(그림눈.격자가까움(나쁨, a1), false);
  }
});

test('그림편이름 · 그림편표식 — 가장 가까운 README.md 폴더 이름을 쓰되 저장소 뿌리 · 임시 폴더에서는 멈춘다', () => {
  const 저장소 = 새폴더('그림편저장소');
  fs.mkdirSync(path.join(저장소, '.git'), { recursive: true });
  fs.writeFileSync(path.join(저장소, 'README.md'), '# root\n');
  // 저장소 뿌리 아래 README.md 없는 그림은 뿌리 README에 닿아 멈추므로 null
  const 뿌리직하 = path.join(저장소, 'shots', '01.png');
  fs.mkdirSync(path.dirname(뿌리직하), { recursive: true });
  fs.writeFileSync(뿌리직하, 'x');
  assert.equal(본보기.그림편이름(뿌리직하), null);
  assert.equal(본보기.그림편표식(뿌리직하), null);

  // 전용 시안 폴더에 README.md가 있으면 가장 가까운 폴더 이름을 NFC로 반환
  const 시안폴더 = path.join(저장소, 'docs', '디자인', '캐스팅북_시안');
  const 시안그림 = path.join(시안폴더, 'shots', 'v2', '01.png');
  fs.mkdirSync(path.dirname(시안그림), { recursive: true });
  fs.writeFileSync(path.join(시안폴더, 'README.md'), '# 시안\n');
  fs.writeFileSync(시안그림, 'x');
  assert.equal(본보기.그림편이름(시안그림), '캐스팅북_시안');
  assert.equal(본보기.그림편표식(시안그림), 본보기.편표식('캐스팅북_시안'));

  // .tmp 자체에 README.md가 있어도 일반 임시 폴더 이름은 건너뛰고 저장소 뿌리에서 멈춘다
  const 임시폴더그림 = path.join(저장소, '.tmp', 'run1', '01.png');
  fs.mkdirSync(path.dirname(임시폴더그림), { recursive: true });
  fs.writeFileSync(path.join(저장소, '.tmp', 'README.md'), '# tmp\n');
  fs.writeFileSync(임시폴더그림, 'x');
  assert.equal(본보기.그림편이름(임시폴더그림), null);

  // 워크트리(.git 파일)에서도 뿌리 README에서 멈춘다
  const 워크트리 = 새폴더('워크트리');
  fs.writeFileSync(path.join(워크트리, '.git'), 'gitdir: ../main/.git/worktrees/w1\n');
  fs.writeFileSync(path.join(워크트리, 'README.md'), '# wt\n');
  const wt그림 = path.join(워크트리, 'sub', 'a.png');
  fs.mkdirSync(path.dirname(wt그림), { recursive: true });
  fs.writeFileSync(wt그림, 'x');
  assert.equal(본보기.그림편이름(wt그림), null);

  // A1 · GA3: 하위 패키지에 README.md가 있어도 그 아래 .tmp/ 그림은 .tmp에서 즉시 멈춘다
  const 하위앱 = path.join(저장소, 'apps', 'web');
  const 하위임시그림 = path.join(하위앱, '.tmp', 'cap', '01.png');
  fs.mkdirSync(path.dirname(하위임시그림), { recursive: true });
  fs.writeFileSync(path.join(하위앱, 'README.md'), '# web\n');
  fs.writeFileSync(하위임시그림, 'x');
  assert.equal(본보기.그림편이름(하위임시그림), null, '.tmp는 상위 패키지 README를 물려받지 않는다');

  // CA1: 저장소 1단계 우산 폴더(desktop/README.md)와 범용 묶음 폴더(docs/디자인/README.md)는 개별 시안 표식으로 쓰지 않는다
  const 데스크톱그림 = path.join(저장소, 'desktop', 'shots', 'cockpit.png');
  fs.mkdirSync(path.dirname(데스크톱그림), { recursive: true });
  fs.writeFileSync(path.join(저장소, 'desktop', 'README.md'), '# desktop\n');
  fs.writeFileSync(데스크톱그림, 'x');
  assert.equal(본보기.그림편이름(데스크톱그림), null);
  const 범용그림 = path.join(저장소, 'docs', '디자인', '무명시안', '01.png');
  fs.mkdirSync(path.dirname(범용그림), { recursive: true });
  fs.writeFileSync(path.join(저장소, 'docs', '디자인', 'README.md'), '# design\n');
  fs.writeFileSync(범용그림, 'x');
  assert.equal(본보기.그림편이름(범용그림), null);

  // r2 GA3: 범용 우산 폴더가 아닌 저장소 직하 전용 시안 폴더(StandaloneMockup/README.md)는 그대로 인식한다
  const 단독시안 = path.join(저장소, 'StandaloneMockup', 'shots', 'a.png');
  fs.mkdirSync(path.dirname(단독시안), { recursive: true });
  fs.writeFileSync(path.join(저장소, 'StandaloneMockup', 'README.md'), '# standalone\n');
  fs.writeFileSync(단독시안, 'x');
  assert.equal(본보기.그림편이름(단독시안), 'StandaloneMockup');

  // GA7: Windows에서 대소문자만 다른 경로도 실제 디스크 폴더명으로 정규화돼 같은 그림편표식이 나온다
  if (process.platform === 'win32') {
    const 대소문자폴더 = path.join(저장소, 'docs', '디자인', 'DraftCaseA');
    const 파일원 = path.join(대소문자폴더, 'shots', '01.png');
    fs.mkdirSync(path.dirname(파일원), { recursive: true });
    fs.writeFileSync(path.join(대소문자폴더, 'README.md'), '# case\n');
    fs.writeFileSync(파일원, 'x');
    const 파일소문자 = 파일원.replace('DraftCaseA', 'draftcasea');
    assert.equal(본보기.그림편이름(파일원), 'DraftCaseA');
    assert.equal(본보기.그림편이름(파일소문자), 'DraftCaseA');
    assert.equal(본보기.그림편표식(파일원), 본보기.그림편표식(파일소문자));
  }
});

test('화면 칸 더하기 · 화면본보기뽑기 — 1차 README 폴더(편표식 · 그림편표식)와 2차 격자 지문 거리 · sha256으로 자기 지적본을 자동 제외한다', ffmpeg필요, () => {
  const 창고 = 새폴더('화면자기제외창고');
  const 저장소 = 새폴더('화면작업저장소');
  fs.mkdirSync(path.join(저장소, '.git'), { recursive: true });
  fs.writeFileSync(path.join(저장소, 'README.md'), '# root\n');

  // 1) README.md 폴더 A: --편 생략해도 더하기가 자동 편표식 · 격자를 저장한다
  const 폴더A = path.join(저장소, 'docs', '디자인', '화면A_20261208');
  fs.mkdirSync(path.join(폴더A, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(폴더A, 'README.md'), '# A\n');
  const a지적 = 무늬png(path.join(폴더A, 'shots', 'v1.png'), 128, 128, (x, y) => (y < 24 ? [230, 230, 230] : x < 64 ? [190, 190, 190] : [25, 25, 25]));
  const a새판 = 무늬png(path.join(폴더A, 'shots', 'v2.png'), 128, 128, (x, y) => (y < 24 ? [40, 40, 40] : [245, 245, 245])); // 완전히 바꾼 시안 — 폴더 이름으로만 걸려야 함
  const rA = 본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적-A', 그림: a지적 });
  assert.equal(rA.번호, 1);

  // 2) README.md 폴더 B: --편에 딴 이름을 줬어도 그림편표식이 함께 저장된다
  const 폴더B = path.join(저장소, 'docs', '디자인', '화면B_20261208');
  fs.mkdirSync(path.join(폴더B, 'shots'), { recursive: true });
  fs.writeFileSync(path.join(폴더B, 'README.md'), '# B\n');
  const b지적 = 무늬png(path.join(폴더B, 'shots', 'v1.png'), 128, 128, (x, y) => (x < 32 ? [240, 240, 240] : [35, 35, 35]));
  const b새판 = 무늬png(path.join(폴더B, 'shots', 'v2.png'), 128, 128, (x, y) => (y > 96 ? [240, 240, 240] : [20, 20, 20]));
  const rB = 본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적-B', 편: '임의이름_B', 그림: b지적 });
  assert.equal(rB.번호, 2);

  // 3) .tmp(README 없음): --편 없이 더하기는 거절, 영상 칸도 README 아래에서 --편 생략 거절
  const 임시폴더 = path.join(저장소, '.tmp', '임시시안');
  const t지적원본 = 무늬png(path.join(임시폴더, 'tmp_v1.png'), 128, 128, (x, y) => (y < 20 ? [220, 220, 220] : x < 72 ? [185, 185, 185] : [30, 30, 30]));
  const t수정본 = 무늬png(path.join(임시폴더, 'tmp_v2.png'), 128, 128, (x, y) => (y < 20 ? [220, 220, 220] : x < 72 ? [185, 185, 185] : (y > 96 && x > 96 ? [160, 160, 160] : [30, 30, 30])));
  assert.throws(() => 본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적-T', 그림: t지적원본 }), /--편을 준다/);
  assert.throws(() => 본보기.더하기({ 창고, 칸: '감정 자리', 쪽: '나쁨', 단계: '시작 그림', 컨셉: '공통', 출처: '지적-V', 그림: a지적 }), /--편을 준다/);
  const rT = 본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적-T', 편: '임시편_T', 그림: t지적원본 });
  assert.equal(rT.번호, 3);

  // 4) 다른 어두운 화면 D(배경 어둡고 카드 위치 다름) + 독립 만족 사례 M
  const d어둠 = 무늬png(path.join(임시폴더, 'dark_other.png'), 128, 128, (x, y) => (x >= 76 && x < 116 && y >= 80 && y < 108 ? [150, 150, 150] : [12, 12, 12]));
  const m만족 = 무늬png(path.join(임시폴더, 'good_other.png'), 128, 128, (x, y) => ((x + y) % 32 < 16 ? [240, 240, 240] : [60, 60, 60]));
  const rD = 본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '지적-D', 편: '타화면_D', 그림: d어둠 });
  const rM = 본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '좋음', 단계: '완성 화면', 컨셉: '공통', 출처: '만족-M', 편: '타화면_M', 그림: m만족 });
  assert.equal(rD.번호, 4);
  assert.equal(rM.번호, 5);

  // 색인 점검 통과 + 그림편표식 · 격자 저장 확인
  const 점 = 본보기.점검({ 창고 });
  assert.equal(점.ok, true, 점.흠.join('\n'));
  const 색인 = 본보기.색인읽기(창고).색인;
  assert.equal(색인.줄[0].편표식, 본보기.편표식('화면A_20261208'));
  assert.equal(색인.줄[1].그림편표식, 본보기.편표식('화면B_20261208'));
  assert.ok(typeof 색인.줄[0].격자 === 'string' && 색인.줄[0].격자.length > 4000);

  // 1차 제외: A · B 시안 그림을 대상파일들로 넘기면 --편 없이도 1번(편표식) · 2번(그림편표식) 모두 제외된다
  const 뽑1 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상파일들: [a새판, b새판], 소금: 's1', 판폴더: 새폴더('판1') });
  assert.equal(뽑1.ok, true, 뽑1.까닭);
  assert.equal(뽑1.제외.지금편, 2);
  const 지적1 = 뽑1.항목.find((x) => x.구분 === '지적본');
  assert.ok(지적1 && 지적1.번호 !== 1 && 지적1.번호 !== 2, `1 · 2번이 빠져야 한다: ${지적1?.번호}`);

  // 2차 제외(임시 폴더 · --편 없음): t수정본은 3번(t지적원본)을 격자 거리로 빼고, 1 · 2번 빼고도 4번(어두운 타화면)은 살린다
  const 뽑2 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상파일들: [t수정본], 편표식들: [본보기.편표식('화면A_20261208'), 본보기.편표식('화면B_20261208')], 소금: 's2', 판폴더: 새폴더('판2') });
  assert.equal(뽑2.ok, true, 뽑2.까닭);
  assert.equal(뽑2.제외.비슷한화면, 1);
  assert.equal(뽑2.항목.find((x) => x.구분 === '지적본')?.번호, 4, '자기 지적본(3번)은 빼고 다른 어두운 화면(4번)을 뽑는다');

  // 2차 제외(옛 색인 — 격자 칸이 비어 있어도 창고 파일에서 지연 계산해 뺀다)
  const 옛색인 = JSON.parse(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'));
  delete 옛색인.줄[2].격자;
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(옛색인, null, 2));
  const 뽑2지연 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상파일들: [t수정본], 편표식들: [본보기.편표식('화면A_20261208'), 본보기.편표식('화면B_20261208')], 소금: 's2b', 판폴더: 새폴더('판2b') });
  assert.equal(뽑2지연.ok, true, 뽑2지연.까닭);
  assert.equal(뽑2지연.제외.비슷한화면, 1);
  assert.equal(뽑2지연.항목.find((x) => x.구분 === '지적본')?.번호, 4);

  // 2차 제외(완전 동일 파일 sha256 일치 → 같은그림)
  const 뽑3 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상파일들: [t지적원본], 편표식들: [본보기.편표식('화면A_20261208'), 본보기.편표식('화면B_20261208')], 소금: 's3', 판폴더: 새폴더('판3') });
  assert.equal(뽑3.ok, true, 뽑3.까닭);
  assert.equal(뽑3.제외.같은그림, 1);
  assert.equal(뽑3.항목.find((x) => x.구분 === '지적본')?.번호, 4);

  // 유일 지적본이 자기 화면이면 지적본만 부족구분으로 두고 만족 사례는 정상 반환
  const 뽑4 = 본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상파일들: [t수정본, d어둠], 편표식들: [본보기.편표식('화면A_20261208'), 본보기.편표식('화면B_20261208')], 소금: 's4', 판폴더: 새폴더('판4') });
  assert.equal(뽑4.ok, true, 뽑4.까닭);
  assert.ok(뽑4.부족구분.includes('지적본'));
  assert.deepEqual(뽑4.항목.map((x) => x.번호), [5]);

  // CLI --대상 지원 및 잘못된 입력 거절
  const cli = 실행(['화면본보기', '--칸', '화면', '--창고', 창고, '--대상', t수정본, '--대상', a새판, '--판폴더', 새폴더('판cli'), '--json']);
  assert.equal(cli.status, 0, cli.stderr);
  const cliJson = JSON.parse(cli.stdout);
  assert.equal(cliJson.제외.지금편, 1);
  assert.equal(cliJson.제외.비슷한화면, 1);
  assert.equal(본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 편표식들: ['bad'], 판폴더: 새폴더('판오류1') }).입력오류, true);
  assert.equal(본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상지문들: ['short'], 판폴더: 새폴더('판오류2') }).입력오류, true);
  assert.equal(본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상격자들: ['not-a-grid'], 판폴더: 새폴더('판오류3') }).입력오류, true);
  assert.equal(본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 격자문턱: { 상관: 2 }, 판폴더: 새폴더('판오류4') }).입력오류, true);

  // 깨진 그림편표식 · 격자는 점검()이 흠으로 잡는다
  const 깨짐색인 = JSON.parse(fs.readFileSync(path.join(창고, '색인.json'), 'utf8'));
  깨짐색인.줄[0].그림편표식 = 'bad';
  깨짐색인.줄[0].격자 = 'broken';
  fs.writeFileSync(path.join(창고, '색인.json'), JSON.stringify(깨짐색인, null, 2));
  const 깨짐점검 = 본보기.점검({ 창고 });
  assert.equal(깨짐점검.ok, false);
  assert.ok(깨짐점검.흠.some((m) => /그림편표식/.test(m)));
  assert.ok(깨짐점검.흠.some((m) => /격자 지문/.test(m)));

  // GA6 · CA2: 없는 대상 파일은 입력 오류, 격자 실패 수는 격자실패로 드러난다
  assert.equal(본보기.화면본보기뽑기({ 창고, 칸: '화면 시안', 대상파일들: [path.join(임시폴더, '없는파일.png')], 판폴더: 새폴더('판없음') }).입력오류, true);
  const 없는CLI = 실행(['화면본보기', '--칸', '화면', '--창고', 창고, '--대상', path.join(임시폴더, '없는파일.png'), '--판폴더', 새폴더('판없음cli')]);
  assert.equal(없는CLI.status, 1);

  // GA5 · CA3: 옛 색인(그림편표식 · 격자 없음)도 뽑은자리.경로로 1차 제외되고, 점검이 알림을 내며, 같은 파일을 다시 더하면 보완된다
  const 옛창고 = 새폴더('옛색인창고');
  assert.equal(본보기.더하기({ 창고: 옛창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '옛-B', 편: '옛이름_B', 그림: b지적 }).번호, 1);
  assert.equal(본보기.더하기({ 창고: 옛창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '옛-D', 편: '타화면_D', 그림: d어둠 }).번호, 2);
  const 옛색인원 = JSON.parse(fs.readFileSync(path.join(옛창고, '색인.json'), 'utf8'));
  delete 옛색인원.줄[0].그림편표식;
  delete 옛색인원.줄[0].격자;
  fs.writeFileSync(path.join(옛창고, '색인.json'), JSON.stringify(옛색인원, null, 2));
  const 알림점검 = 본보기.점검({ 창고: 옛창고 });
  assert.equal(알림점검.ok, true);
  assert.ok(알림점검.알림.some((m) => /격자 지문이 비어 있는 화면 줄 1개/.test(m)));
  const 옛뽑 = 본보기.화면본보기뽑기({ 창고: 옛창고, 칸: '화면 시안', 대상파일들: [b새판], 소금: 'old1', 판폴더: 새폴더('판옛1') });
  assert.equal(옛뽑.ok, true);
  assert.equal(옛뽑.제외.지금편, 1, '그림편표식이 비어 있는 옛 줄도 뽑은자리.경로로 1차 제외한다');
  assert.deepEqual(옛뽑.항목.map((x) => x.번호), [2]);
  // 격자 계산이 실패하면 격자실패에 기록된다(CA2)
  const 실패뽑 = 본보기.화면본보기뽑기({ 창고: 옛창고, 칸: '화면 시안', 대상파일들: [t수정본], 격자함수: () => { throw new Error('boom'); }, 소금: 'fail1', 판폴더: 새폴더('판실패1') });
  assert.equal(실패뽑.ok, true);
  assert.equal(실패뽑.격자실패.대상, 1);
  // r2 GA1: 같은 파일을 다른 README 폴더(폴더A)에 복사해 재등록해도 기존 줄의 원래 뽑은자리.경로(폴더B) 표식으로 보완되고 폴더A 표식으로 오염되지 않는다
  const 다른폴더복사 = path.join(폴더A, 'shots', 'copied_b.png');
  fs.copyFileSync(b지적, 다른폴더복사);
  assert.deepEqual(본보기.더하기({ 창고: 옛창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '복사-A', 편: '복사이름_A', 그림: 다른폴더복사 }), { ok: true, 번호: 1, 있음: true });
  const 보완색인 = 본보기.색인읽기(옛창고).색인;
  assert.equal(보완색인.줄[0].그림편표식, 본보기.편표식('화면B_20261208'), '기존 줄의 원래 경로(화면B)로만 보완돼야 한다');
  assert.ok(typeof 보완색인.줄[0].격자 === 'string' && 보완색인.줄[0].격자.length > 4000);
  // 폴더A 시안으로 뽑을 때는 1번(원래 폴더B)이 잘못 제외되지 않아야 한다
  const 복사뒤A뽑 = 본보기.화면본보기뽑기({ 창고: 옛창고, 칸: '화면 시안', 대상파일들: [a새판], 소금: 'oldA', 판폴더: 새폴더('판옛A') });
  assert.equal(복사뒤A뽑.제외.지금편, 0, '다른 폴더 재등록이 1번을 폴더A로 오염시키지 않는다');
  // 폴더B 시안으로 뽑을 때는 1번(원래 폴더B)이 정상 제외돼야 한다
  const 복사뒤B뽑 = 본보기.화면본보기뽑기({ 창고: 옛창고, 칸: '화면 시안', 대상파일들: [b새판], 소금: 'oldB', 판폴더: 새폴더('판옛B') });
  assert.equal(복사뒤B뽑.제외.지금편, 1);
  assert.deepEqual(복사뒤B뽑.항목.map((x) => x.번호), [2]);
});

test('더하기(GA1) — 격자 계산은 색인 잠금 밖에서 돌아 동시 고치기를 덮지 않는다', ffmpeg필요, () => {
  const 창고 = 새폴더('잠금경쟁창고');
  const 그림1 = 무늬png(path.join(창고 + '-src', 'a.png'), 96, 96, (x) => (x < 48 ? [220, 220, 220] : [30, 30, 30]));
  const 그림2 = 무늬png(path.join(창고 + '-src', 'b.png'), 96, 96, (_, y) => (y < 48 ? [220, 220, 220] : [30, 30, 30]));
  assert.equal(본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '원래출처', 편: '편1', 그림: 그림1 }).번호, 1);

  const 그림눈 = require('../tools/lib/그림눈.js');
  let 잠금없었음 = false;
  const r2 = 본보기.더하기({
    창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '둘째출처', 편: '편2', 그림: 그림2,
    격자함수: (파일) => {
      // 격자 계산 시점에는 색인.lock을 쥐고 있지 않아야 하고, 다른 세션의 고치기가 그대로 살아야 한다
      잠금없었음 = !fs.existsSync(path.join(창고, '색인.lock'));
      본보기.고치기(1, { 창고, 출처: '동시수정한출처' });
      return 그림눈.격자(파일);
    },
  });
  assert.equal(잠금없었음, true, '격자 계산은 색인 잠금 밖에서 실행돼야 한다');
  assert.equal(r2.번호, 2);
  const 줄들 = 본보기.색인읽기(창고).색인.줄;
  assert.equal(줄들.length, 2);
  assert.equal(줄들[0].출처, '동시수정한출처', '동시 고치기가 옛 색인으로 덮이지 않는다');
});

test('화면본보기 --화면영상 --대상(A2 · GA4 · CA4 · r2 GA2) — 임시 폴더 클립과 기추출 8칸 띠 PNG 모두 자기 지적본을 제외한다', ffmpeg와ffprobe필요, () => {
  const 창고 = 새폴더('화면영상제외창고');
  const 클립폴더 = 새폴더('화면영상클립');
  const 클립만들기 = (이름, w, h, fn) => {
    const 파일 = path.join(클립폴더, 이름);
    const 프레임들 = Array.from({ length: 12 }, (_, i) => {
      const b = Buffer.alloc(w * h * 3);
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const [r, g, bl] = fn(x, y, i, w, h);
        const o = (y * w + x) * 3;
        b[o] = r; b[o + 1] = g; b[o + 2] = bl;
      }
      return b;
    });
    const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', `${w}x${h}`, '-framerate', '6', '-i', 'pipe:0', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 파일], { input: Buffer.concat(프레임들), windowsHide: true });
    assert.equal(r.status, 0, String(r.stderr));
    return 파일;
  };
  const 자기클립 = 클립만들기('self.mp4', 24, 32, (x, y, i) => (y < 10 ? [220, 220, 220] : [20 + i * 8, 20 + i * 8, 20 + i * 8]));
  const 다른클립 = 클립만들기('other.mp4', 24, 32, (x, y, i) => (x >= 12 ? [230 - i * 6, 230 - i * 6, 230 - i * 6] : [18, 18, 18]));
  assert.equal(본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '자기클립', 편: '임시클립1', 화면영상: 자기클립 }).번호, 1);
  assert.equal(본보기.더하기({ 창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '타클립', 편: '임시클립2', 화면영상: 다른클립 }).번호, 2);

  const cli = 실행(['화면본보기', '--칸', '화면', '--창고', 창고, '--화면영상', '--대상', 자기클립, '--판폴더', 새폴더('영상판cli'), '--json']);
  assert.equal(cli.status, 0, cli.stderr);
  const j = JSON.parse(cli.stdout);
  assert.equal(j.ok, true);
  assert.equal(j.제외.같은그림, 1, '8칸 띠 sha256으로 자기 화면 영상 지적본을 뺀다');
  assert.deepEqual(j.항목.map((x) => x.번호), [2]);

  // r2 GA2 · r4 GA2: 기추출 8칸 띠 PNG는 --대상띠로 넘기면 재타일링하지 않고 직접 격자로 자기 지적본(1번)만 뺀다(다른 클립 B가 1번의 띠를 한 화면에 띄워도 오탐 제외하지 않는다)
  const 수정띠 = path.join(클립폴더, 'tweaked_strip.png');
  const tRes = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', path.join(창고, '1.png'), '-vf', 'eq=brightness=0.03', 수정띠], { windowsHide: true });
  assert.equal(tRes.status, 0, String(tRes.stderr));
  const 띠표시클립 = path.join(클립폴더, 'shows_strip_a.mp4');
  const bRes = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-loop', '1', '-i', 수정띠, '-t', '1', '-r', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 띠표시클립], { windowsHide: true });
  assert.equal(bRes.status, 0, String(bRes.stderr));
  const 띠창고 = 새폴더('대상띠전용창고');
  assert.equal(본보기.더하기({ 창고: 띠창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '자기클립', 편: '임시클립1', 화면영상: 자기클립 }).번호, 1);
  assert.equal(본보기.더하기({ 창고: 띠창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '띠표시클립B', 편: '임시클립B', 화면영상: 띠표시클립 }).번호, 2);
  const cli띠 = 실행(['화면본보기', '--칸', '화면', '--창고', 띠창고, '--화면영상', '--대상띠', 수정띠, '--판폴더', 새폴더('영상판띠cli'), '--json']);
  assert.equal(cli띠.status, 0, cli띠.stderr);
  const j띠 = JSON.parse(cli띠.stdout);
  assert.equal(j띠.ok, true);
  assert.equal(j띠.제외.비슷한화면, 1, '기추출 8칸 띠 수정본은 --대상띠로 자기 지적본(1번)만 제외한다');
  assert.equal(j띠.제외.같은그림, 0, '재타일링하지 않으므로 띠를 화면에 띄운 별도 클립 B(2번)를 같은그림으로 오탐하지 않는다');
  assert.deepEqual(j띠.항목.map((x) => x.번호), [2]);
  assert.equal(본보기.화면본보기뽑기({ 창고: 띠창고, 칸: '화면 시안', 대상띠파일들: [수정띠], 판폴더: 새폴더('대상띠오류') }).입력오류, true);

  // r3 GA1: 1568×640 단일 화면 캡처가 정지 클립으로 등록돼 있어도 8칸 띠 변환을 함께 돌려 같은그림으로 제외한다
  const 단일창고 = 새폴더('단일1568창고');
  const 단일1568 = 무늬png(path.join(클립폴더, 'wide_1568x640.png'), 1568, 640, (x, y) => (y < 120 ? [230, 230, 230] : x < 700 ? [180, 180, 180] : [22, 22, 22]));
  const 정지클립 = path.join(클립폴더, 'wide_1568x640.mp4');
  const sRes = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-loop', '1', '-i', 단일1568, '-t', '1', '-r', '6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 정지클립], { windowsHide: true });
  assert.equal(sRes.status, 0, String(sRes.stderr));
  assert.equal(본보기.더하기({ 창고: 단일창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '정지1568', 편: '정지1568편', 화면영상: 정지클립 }).번호, 1);
  assert.equal(본보기.더하기({ 창고: 단일창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '타클립', 편: '임시클립2', 화면영상: 다른클립 }).번호, 2);
  const cli단일 = 실행(['화면본보기', '--칸', '화면', '--창고', 단일창고, '--화면영상', '--대상', 단일1568, '--판폴더', 새폴더('단일1568판'), '--json']);
  assert.equal(cli단일.status, 0, cli단일.stderr);
  const j단일 = JSON.parse(cli단일.stdout);
  assert.equal(j단일.ok, true);
  assert.ok(j단일.제외.같은그림 === 1 || j단일.제외.비슷한화면 === 1, `1568×640 단일 캡처도 정지 클립 지적본을 제외해야 한다: ${JSON.stringify(j단일.제외)}`);
  assert.deepEqual(j단일.항목.map((x) => x.번호), [2]);

  // r4 GA4: 임시 strip.png 쓰기 오류(ENOSPC 등)가 나도 전체 조회가 실패하지 않고 격자실패.대상으로 기록하며 남은 본보기를 고른다
  const 원래쓰기 = fs.writeFileSync;
  let 주입함 = false;
  fs.writeFileSync = (p, ...rest) => {
    if (!주입함 && String(p).includes('관문대상띠-') && String(p).endsWith('strip.png')) {
      주입함 = true;
      const err = new Error('ENOSPC'); err.code = 'ENOSPC'; throw err;
    }
    return 원래쓰기.call(fs, p, ...rest);
  };
  let 쓰기실패결과;
  try {
    쓰기실패결과 = 본보기.화면본보기뽑기({ 창고: 단일창고, 칸: '화면 시안', 화면영상: true, 대상파일들: [단일1568], 판폴더: 새폴더('쓰기실패판') });
  } finally {
    fs.writeFileSync = 원래쓰기;
  }
  assert.equal(주입함, true);
  assert.equal(쓰기실패결과.ok, true, '임시 strip.png 쓰기 실패로 전체 조회가 깨지지 않는다');
  assert.equal(쓰기실패결과.격자실패.대상, 1);

  // r4 GA3: 다중 비디오 트랙 MP4에서도 그림눈.격자는 화면띠뜨기와 동일하게 첫 트랙(0:v:0)을 읽는다
  const 트랙0 = 클립만들기('track0_low.mp4', 24, 24, (_, y) => (y < 12 ? [240, 240, 240] : [15, 15, 15]));
  const 트랙1 = 클립만들기('track1_high.mp4', 64, 48, (x) => (x < 32 ? [15, 15, 15] : [240, 240, 240]));
  const 다중클립 = path.join(클립폴더, 'multi_track.mp4');
  const mRes = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', 트랙0, '-i', 트랙1, '-map', '0:v:0', '-map', '1:v:0', '-c', 'copy', 다중클립], { windowsHide: true });
  assert.equal(mRes.status, 0, String(mRes.stderr));
  const 그림눈 = require('../tools/lib/그림눈.js');
  const g0 = 그림눈.격자(트랙0);
  const g1 = 그림눈.격자(트랙1);
  const g다중 = 그림눈.격자(다중클립);
  assert.equal(그림눈.격자가까움(g다중, g0), true, '첫 비디오 트랙(0:v:0)과 일치해야 한다');
  assert.equal(그림눈.격자가까움(g다중, g1), false, '고해상도 둘째 트랙(0:v:1)을 고르지 않아야 한다');

  // Fable 5.2 설계 검토 1번(판형별 목록): --그림 낱장 지적본이 창고에 있어도 --화면영상 --대상 클립이 첫 장 격자로 자기 낱장 지적본을 제외한다
  const 교차창고 = 새폴더('영상낱장교차창고');
  const 자기첫장 = path.join(클립폴더, 'self_frame0.png');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', 자기클립, '-frames:v', '1', 자기첫장], { windowsHide: true }).status, 0);
  const 타첫장 = path.join(클립폴더, 'other_frame0.png');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-i', 다른클립, '-frames:v', '1', 타첫장], { windowsHide: true }).status, 0);
  assert.equal(본보기.더하기({ 창고: 교차창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '자기낱장', 편: '낱장편1', 그림: 자기첫장 }).번호, 1);
  assert.equal(본보기.더하기({ 창고: 교차창고, 칸: '화면 시안', 쪽: '나쁨', 단계: '완성 화면', 컨셉: '공통', 출처: '타낱장', 편: '낱장편2', 그림: 타첫장 }).번호, 2);
  const cli교차 = 실행(['화면본보기', '--칸', '화면', '--창고', 교차창고, '--화면영상', '--대상', 자기클립, '--판폴더', 새폴더('영상낱장판'), '--json']);
  assert.equal(cli교차.status, 0, cli교차.stderr);
  const j교차 = JSON.parse(cli교차.stdout);
  assert.equal(j교차.ok, true);
  assert.equal(j교차.제외.비슷한화면, 1, '화면영상 클립이 창고의 자기 낱장 지적본(1번)을 낱장격자목록으로 제외한다');
  assert.deepEqual(j교차.항목.map((x) => x.번호), [2]);
});
