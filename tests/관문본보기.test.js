'use strict';
// 관문 본보기 창고(tools/관문본보기.js) — 장 docs/오리진/판/261205-전체-video-gate-hear-and-compare.md 「시험 계획」의 관문본보기 창고 갈래(더하기 · 점검 · 뽑기)와
// 마감귀가 쓰는 고르기 · 편표식 · 창고자리. 창고는 늘 이 시험이 만든 임시 폴더다(실제 창고 %LOCALAPPDATA%\synk\관문본보기, 회고 자료, 편 폴더는 열지 않는다).
// 그림은 이 시험이 지은 작은 단색 png, 소리는 지은 사인파 wav, 영상은 ffmpeg lavfi로 지은 2초짜리다. 바깥 모델은 부르지 않는다.
// 뽑기와 영상 · 소리 더하기는 ffmpeg가 있어야 돈다(없으면 건너뛴다. CI의 syntax-check와 wide-tests는 ffmpeg를 깐다).
// 뽑기가 뜬 장은 단색이라 첫 화소의 색으로 어느 원본에서 왔는지 가린다(열쇠와 실제 파일이 맞는지 본다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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
const ffmpeg필요 = { skip: ffmpeg있음 ? false : 'ffmpeg가 없다' };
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
    const 내용 = crypto.randomBytes(64);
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
    { 번호: 1, 쪽: '좋음' }, { 번호: 2, 쪽: '좋음' }, { 번호: 3, 쪽: '좋음', 짝: 6 },
    { 번호: 4, 쪽: '나쁨' }, { 번호: 5, 쪽: '나쁨' }, { 번호: 6, 쪽: '나쁨', 짝: 3 },
  ]);
  const 바탕 = { 창고, 칸: '말소리', 단계: '최종본에서 자른 소리' };
  for (let i = 0; i < 10; i += 1) {
    const r = 본보기.고르기({ ...바탕, 소금: `소금-${i}`, 좋음: 1, 나쁨: 1 });
    assert.deepEqual([r.좋음[0].번호, r.나쁨[0].번호], [3, 6], '짝이 있는 줄 먼저');
  }
  const 가 = 본보기.고르기({ ...바탕, 소금: '같은 소금', 좋음: 3, 나쁨: 3 });
  assert.deepEqual(본보기.고르기({ ...바탕, 소금: '같은 소금', 좋음: 3, 나쁨: 3 }), 가, '소금이 같으면 같은 답');
  const 차례들 = new Set();
  for (let i = 0; i < 12; i += 1) {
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

test('채점 · 정하기 · 열린줄은 아직 짓지 않았다고 찍고 끝 코드 2로 끝난다. 모르는 깃발과 값 없는 깃발은 거절한다', () => {
  for (const 명령 of ['채점', '정하기', '열린줄']) {
    const r = 실행([명령, '아무거나']);
    assert.equal(r.status, 2, 명령);
    assert.match(r.stderr, /아직 짓지 않았다\(견줌 덩이\)/);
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
  const 뿌리 = 새폴더('편뿌리');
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
  const 돌림글 = JSON.stringify(r);
  for (const 낱 of 새면안됨.filter((x) => x !== '본보기')) assert.ok(!돌림글.includes(낱), `돌려준 값에 「${낱}」이(가) 있다`);
  assert.ok(!JSON.stringify(r.견줌).includes('본보기'), '판목록에 실을 견줌에 「본보기」가 있다(못뜬칸의 까닭 「본보기가 모자라다」만 괜찮다)');
  assert.deepEqual(Object.keys(r).sort(), ['견줌', '못뜬칸', 'ok', '실림'].sort());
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

test('더하기 — 영상의 한 장은 그 초에서, 소리 구간은 원본 표본율 · 채널 그대로 wav(pcm_s16le)로 뜬다(-ss를 입력 뒤에 둬 밀리지 않게)', ffmpeg필요, () => {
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
