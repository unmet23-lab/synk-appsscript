'use strict';
// 플로우영상(tools/플로우영상.js) 점검 — LAB 편 전체 영상의 샷 계획 · 지시문 · 시작 그림을 굽기 전에 본다(브라우저 · 크레딧 없음).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { 점검, jpg크기, 계정고르기, 다음다시참, 계정메일, 메일해시, 상태읽기상세, 상태적기 } = require('../tools/플로우영상.js');

const TOOL = path.join(__dirname, '..', 'tools', '플로우영상.js');
const LIB_URL = pathToFileURL(path.join(__dirname, '..', 'tools', '플로우영상', 'lib.mjs')).href;
const TEST_MAIL = 'yuhobuilds@example.com';
const TEST_MAIL4 = 'unmet25@example.com';
// 바깥 셸의 일일 상한 설정이 기본 12샷 검증에 새지 않게 한다(상한 시험은 스스로 넣고 되돌린다)
delete process.env.SYNK_FLOW_DAILY_CAP;
/** 자식 CLI env — 바깥 SYNK_FLOW_DAILY_CAP · 가짜 브라우저 설정을 지운다(GPT 6.2 P3-2) */
function 깨끗한env() {
  const e = { ...process.env };
  for (const k of ['SYNK_FLOW_DAILY_CAP', 'SYNK_FLOW_EGO_BROWSER', 'FAKE_FLOW']) delete e[k];
  return e;
}
const 공통 = fs.readFileSync(path.join(__dirname, '..', 'docs', '마케팅', 'LAB_하루두편_설계_20261110', '영상_공통글.txt'), 'utf8').trim();

/** 가로 · 세로만 맞춘 최소 JPEG(SOI + SOF0 + EOI) */
function jpeg(w, h) {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]);
}

function 편(계획, 지시, 그림 = { s1: [1080, 1920] }, 날짜 = '20261125') {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우영상-'));
  const 편폴더 = path.join(base, `LAB_가_mn_${날짜}`);
  fs.mkdirSync(path.join(편폴더, 'remotion'), { recursive: true });
  fs.mkdirSync(path.join(편폴더, '영상칸', '시작'), { recursive: true });
  for (const [이름, [w, h]] of Object.entries(그림)) fs.writeFileSync(path.join(편폴더, '영상칸', '시작', `${이름}.jpg`), jpeg(w, h));
  if (계획) fs.writeFileSync(path.join(편폴더, '영상칸', '계획.json'), JSON.stringify(계획));
  if (지시) fs.writeFileSync(path.join(편폴더, '영상칸', '지시문.json'), JSON.stringify(지시));
  return { base, 편폴더 };
}
const 칸 = (over = {}) => ({ model: 'Omni 1.2 Flash', n: 1, cost: '12', dur: '4초', proj: 'omni', start: 's1', key: 'jumps up in shock', ...over });
const 글 = (id = 'S1', prompt = 'Mongle jumps up in shock.') => ({ 공통, 클립: [{ id, prompt }] });

test('맞는 계획은 걸림 없이 지나가고 합과 예산(기본 360)을 센다', () => {
  const { base, 편폴더 } = 편({ S1: 칸() }, 글());
  try {
    const r = 점검(편폴더);
    assert.deepEqual(r.문제, []);
    assert.deepEqual(r.칸, ['S1']);
    assert.equal(r.합, 12);
    assert.equal(r.예산, 360);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('Omni가 아닌 모델 · 길이와 맞지 않는 값 · 예산 넘침은 걸린다', () => {
  const { base, 편폴더 } = 편({ _예산: 20, S1: 칸({ model: 'Veo 3.1 - Lite', cost: '100' }), S2: 칸({ dur: '8초', cost: '12', key: 'second shot' }) },
    { 공통, 클립: [{ id: 'S1', prompt: 'Mongle jumps up in shock.' }, { id: 'S2', prompt: 'Mongle waits, second shot.' }] });
  try {
    const r = 점검(편폴더).문제.join('\n');
    assert.match(r, /S1: 모델이 Omni 1\.2 Flash가 아님/);
    assert.match(r, /S1: cost가 12이어야 함/);
    assert.match(r, /S2: cost가 24이어야 함/);
    assert.match(r, /계획 합 112이 편 예산 20을 넘음/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('시작 · 끝 그림이 없거나 9:16이 아니면 걸린다', () => {
  const { base, 편폴더 } = 편({ S1: 칸({ start: 's1', end: 'e1' }), S2: 칸({ start: 'wide', key: 'wide shot' }) },
    { 공통, 클립: [{ id: 'S1', prompt: 'Mongle jumps up in shock.' }, { id: 'S2', prompt: 'A wide shot.' }] }, { s1: [1080, 1920], wide: [1920, 1080] });
  try {
    const r = 점검(편폴더).문제.join('\n');
    assert.match(r, /S1: 끝 그림 영상칸\/시작\/e1\.jpg가 없음/);
    assert.match(r, /S2: 시작 그림이 9:16이 아님\(1920x1080\)/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('key는 제 글에 한 번만, 다른 칸 글에는 없어야 하고, 몽글 기본 얼굴(코 · 입 없음) 글이 있어야 한다', () => {
  const { base, 편폴더 } = 편({ S1: 칸({ key: 'shock' }), S2: 칸({ key: 'missing phrase' }) },
    { 공통: 'No text.', 클립: [{ id: 'S1', prompt: 'Mongle jumps up in shock.' }, { id: 'S2', prompt: 'Friends laugh in shock.' }] });
  try {
    const r = 점검(편폴더).문제.join('\n');
    assert.match(r, /S1: key가 S2 글에도 있음/);
    assert.match(r, /S2: key가 이 칸 글에 한 번이 아님/);
    assert.match(r, /S1: 지시문에 몽글의 기본 얼굴\(코 · 입 없음\) 글이 없음/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('영상 공통 글은 12-09 몽글 입 없음 정본으로 알림이 없고, 옛 입 허용 글이 들면 멈추지 않고 알린다', () => {
  const { base, 편폴더 } = 편({ S1: 칸() }, 글());
  const 옛 = 편({ S1: 칸() }, { 공통: 'MONGLE has no nose and no mouth at rest; a small simple felt mouth may open when feeling changes.', 클립: 글().클립 });
  try {
    assert.deepEqual(점검(편폴더).알림, []);
    const r = 점검(옛.편폴더);
    assert.deepEqual(r.문제, []);
    assert.match(r.알림.join('\n'), /S1: 옛 입 허용 글/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); fs.rmSync(옛.base, { recursive: true, force: true }); }
});

test('계획 · 지시문이 없으면 읽기 걸림만 내고, 명령줄 「점검」은 종료 1 · 맞으면 0', () => {
  const { base, 편폴더 } = 편(null, null);
  try {
    assert.match(점검(편폴더).문제.join('\n'), /계획\.json을 못 읽음/);
    assert.equal(spawnSync(process.execPath, [TOOL, '점검', 편폴더], { encoding: 'utf8' }).status, 1);
    fs.writeFileSync(path.join(편폴더, '영상칸', '계획.json'), JSON.stringify({ S1: 칸() }));
    fs.writeFileSync(path.join(편폴더, '영상칸', '지시문.json'), JSON.stringify(글()));
    const ok = spawnSync(process.execPath, [TOOL, '점검', 편폴더], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.equal(spawnSync(process.execPath, [TOOL, '모르는명령', 편폴더], { encoding: 'utf8' }).status, 2);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('jpg크기는 SOF 머리에서 가로 · 세로를 읽는다', () => {
  const f = path.join(os.tmpdir(), `플로우영상-${process.pid}.jpg`);
  try {
    fs.writeFileSync(f, jpeg(1080, 1920));
    assert.deepEqual(jpg크기(f), { w: 1080, h: 1920 });
    fs.writeFileSync(f, Buffer.from('not a jpeg'));
    assert.equal(jpg크기(f), null);
  } finally { fs.rmSync(f, { force: true }); }
});

// 배우는 말 칸은 천천히(11-26 유호님 「너무 빨라서 조금만 천천히」 → 「넣어 줘」)
const 말 = (over = {}) => ({ 말: '얼어 죽겠다', 한글: '얼어 죽겠다!', 읽기: 'өрө жуккэтта!', 뜻: 'Хөлдөж үхлээ!', 초: 3.5, 칸: ['S1'], 음성: ['f5', 'f5b'], ...over });
const 배움편 = (말들, 날짜 = '20261126') => 편({ ...(말들 === undefined ? {} : { _배우는말: 말들 }), S1: 칸() }, 글(), undefined, 날짜);

test('11-26 편부터 _배우는말이 없으면 걸리고, 그 앞 편은 지나간다', () => {
  const 새 = 배움편(undefined); const 옛 = 배움편(undefined, '20261125'); const 빈 = 배움편([]);
  try {
    assert.match(점검(새.편폴더).문제.join('\n'), /_배우는말이 없음/);
    assert.deepEqual(점검(옛.편폴더).문제, []);
    assert.match(점검(빈.편폴더).문제.join('\n'), /_배우는말이 빈 목록/);
  } finally { for (const x of [새, 옛, 빈]) fs.rmSync(x.base, { recursive: true, force: true }); }
});

test('규칙에 맞는 배우는 말 칸은 걸림 없이 지나가고, 아직 못 잰 목소리는 알리기만 한다', () => {
  const { base, 편폴더 } = 배움편([말()]);
  try {
    const r = 점검(편폴더);
    assert.deepEqual(r.문제, []);
    assert.deepEqual(r.칸, ['S1']);
    assert.match(r.알림.join('\n'), /목소리 f5를 아직 못 잼/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('「추울 때」 옛 칸(2.8초 · 뜻 두 줄 · 초당 25자)은 걸리고 필요한 길이를 알려 준다', () => {
  const { base, 편폴더 } = 배움편([
    말({ 초: 2.8, 뜻: 'Хөлдөж үхлээ!\n(= аймаар хүйтэн — хэтрүүлж хэлдэг үг)' }),
    말({ 말: '이불 밖은', 한글: '이불 밖은 위험해…', 읽기: 'ибул баккын вихөмхэ…', 뜻: 'Хөнжлөөс гарвал аюултай…', 초: 3.5 }),
  ]);
  try {
    const r = 점검(편폴더).문제.join('\n');
    assert.match(r, /「얼어 죽겠다」: 칸이 3\.5초 넘어야 함\(지금 2\.8\)/);
    assert.match(r, /「얼어 죽겠다」: 글 72자가 초당 25\.71자/);
    assert.match(r, /「얼어 죽겠다」: 뜻은 한 줄만/);
    assert.match(r, /「이불 밖은」: 글 54자가 초당 15\.43자 — 13자 안이 되게 글을 줄이거나 4\.2초로 늘림/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('칸은 계획의 샷이어야 하고 샷 합보다 길 수 없으며, 목소리는 두 줄을 적는다', () => {
  const { base, 편폴더 } = 배움편([말({ 칸: ['S9'] }), 말({ 말: '손', 초: 4.5 }), 말({ 말: '발', 음성: 'f5' })]);
  try {
    const r = 점검(편폴더).문제.join('\n');
    assert.match(r, /「얼어 죽겠다」: 칸에 계획의 샷 이름을 적음\(없는 샷: S9\)/);
    assert.match(r, /「손」: 4\.5초인데 샷\(S1\)은 4초/);
    assert.match(r, /「발」: 음성에 첫째와 천천히 한 번 더/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// 목소리 속도(12-02 유호님 「속도가 너무 늦어지면서 음성이 너무 이상해졌거든」 → 「전부 자연스럽게 타입캐스트로」):
// 초당 음절 상한은 없애고, ffmpeg atempo 감속(speed < 1)과 Typecast tempo 0.8 미만, 둘째가 첫째보다 빠른 것만 막는다
/** 나레이션굽기가 남기는 줄 기록(remotion/public/vo/<id>.json)의 source 부분만 */
const 줄기록 = (vo, id, tempo, speed = 1) => fs.writeFileSync(path.join(vo, `${id}.json`), JSON.stringify({ tool: 'tools/나레이션굽기.mjs', id, source: { settings: { tempo }, speed } }));
function 목소리편(말들, { 코드 = null, 줄들 = null, 기록 = {}, 계획 = null } = {}) {
  const x = 배움편(말들);
  const vo = path.join(x.편폴더, 'remotion', 'public', 'vo');
  if (코드) { fs.mkdirSync(path.join(x.편폴더, 'remotion', 'src', 'film'), { recursive: true }); fs.writeFileSync(path.join(x.편폴더, 'remotion', 'src', 'film', 'data.ts'), 코드.join('\n')); }
  if (줄들) { fs.mkdirSync(vo, { recursive: true }); fs.writeFileSync(path.join(vo, 'vo.json'), JSON.stringify({ lines: 줄들 })); }
  for (const [id, [tempo, speed]] of Object.entries(기록)) { fs.mkdirSync(vo, { recursive: true }); 줄기록(vo, id, tempo, speed); }
  if (계획) { fs.mkdirSync(path.join(x.편폴더, '음성'), { recursive: true }); fs.writeFileSync(path.join(x.편폴더, '음성', '계획.json'), JSON.stringify(계획)); }
  return x;
}

test('자연스러운 Typecast 속도(첫째 tempo 0.9~1.0 · 둘째 0.8~0.9)는 초당 6음절이 넘어도 지나간다', () => {
  const { base, 편폴더 } = 목소리편([말(), 말({ 말: '깜짝이야', 한글: '깜짝이야!', 음성: ['m1', 'm1b'] })], {
    줄들: [
      { id: 'f5', text: '얼어 죽겠다!', dur: 0.85, syllablesPerSec: 5.88 }, { id: 'f5b', text: '얼어… 죽겠다!', dur: 0.9, syllablesPerSec: 5.56 },
      // 둘째가 짧은 낱말이라 초당 음절은 더 높게 나와도 tempo가 낮으면 천천히 한 번 더로 본다
      { id: 'm1', text: '깜짝이야!', dur: 0.66, syllablesPerSec: 6.06 }, { id: 'm1b', text: '깜짝이야!', dur: 0.6, syllablesPerSec: 6.67 },
    ],
    기록: { f5: [1, 1], f5b: [0.85, 1], m1: [0.95, 1], m1b: [0.85, 1] },
  });
  try {
    const r = 점검(편폴더);
    assert.deepEqual(r.문제, []);
    assert.doesNotMatch(r.알림.join('\n'), /못 잼/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('구운 목소리의 atempo 감속(speed < 1) · tempo 0.8 미만 · 둘째가 빠름은 걸린다 — 편 코드 at · to도 본다', () => {
  const { base, 편폴더 } = 목소리편([
    말(), 말({ 말: '깜짝이야', 한글: '깜짝이야!', 음성: ['m1', 's1'] }), 말({ 말: '엄마야', 한글: '엄마야!', 음성: ['m3', 'm3b'] }), 말({ 말: '아이고', 한글: '아이고!', 음성: ['a1', 'a1b'] }),
  ], {
    코드: [
      "export const P = [",
      "  { at: 14.4, to: 17.2, ko: ['얼어 죽겠다!'], key: '얼어 죽겠다', x: 650, y: 618 },",
      "  { n: 1, at: 1.1, to: 4.7, ko: '깜짝이야!', key: '깜짝이야', tip: [815, 1110] },",
      "  { at: 20, to: 24, ko: '아이고!', key: '아이고' },",
      "];",
      "export const STAFF = { at: 17.15, to: 19.05, key: '깜짝이야' };",
    ],
    줄들: [
      { id: 'f5', text: '얼어 죽겠다!', dur: 0.9, syllablesPerSec: 5.56 }, { id: 'f5b', text: '얼어… 죽겠다!', dur: 1.0, syllablesPerSec: 5 },
      { id: 'm1', text: '깜짝이야!', dur: 1.3, syllablesPerSec: 3.08 }, { id: 's1', text: '깜짝이야!', dur: 1.5, syllablesPerSec: 2.67 },
      { id: 'm3', text: '엄마야!', dur: 1.2, syllablesPerSec: 2.5 }, { id: 'm3b', text: '엄마야!', dur: 0.9, syllablesPerSec: 3.33 },
      { id: 'a1', text: '아이고!', dur: 0.6, syllablesPerSec: 5 }, { id: 'a1b', text: '아이고!', dur: 0.55, syllablesPerSec: 5.45 },
    ],
    // m1은 12-02에 망가진 판 그대로(tempo 0.75 위에 atempo 0.66). a1b는 tempo가 첫째보다 높다
    기록: { f5: [1, 1], f5b: [0.85, 1], m1: [0.75, 0.66], s1: [0.85, 1], a1: [0.85, 1], a1b: [0.95, 1] },
    // 계획은 이미 고쳤어도 구운 소리가 그대로면 다시 구우라고 막는다
    계획: { voice: { id: 'tc_666a9871abcf27a5169850d0' }, defaults: { tempo: 1 }, lines: [{ id: 'm1', text: '깜짝이야!', tempo: 0.95 }, { id: 's1', text: '깜짝이야!', tempo: 0.85 }] },
  });
  try {
    const r = 점검(편폴더);
    const 글 = r.문제.join('\n');
    assert.match(글, /「얼어 죽겠다」: 편 코드의 칸이 2\.8초 — 3\.5초 넘게/);
    assert.doesNotMatch(글, /「얼어 죽겠다」: 목소리/);
    assert.doesNotMatch(글, /음절 — /, '초당 음절 상한은 없다');
    assert.match(글, /「깜짝이야」: 목소리 m1에 ffmpeg atempo 감속\(speed 0\.66\)이 들어감 — speed를 빼고 Typecast tempo\(0\.8~1\.0\)로 다시 구움/);
    assert.match(글, /「깜짝이야」: 목소리 m1의 Typecast tempo가 0\.75 — 0\.8 이상으로 자연스럽게 구움/);
    assert.doesNotMatch(글, /「깜짝이야」: 편 코드/);
    assert.doesNotMatch(글, /「깜짝이야」: 둘째/, 'm1이 이미 걸렸으면 둘째와 견주지 않는다');
    assert.match(글, /「엄마야」: 둘째 목소리가 첫째보다 빠름\(3\.33 > 2\.5음절\)/);
    assert.match(글, /「아이고」: 둘째 목소리가 첫째보다 빠름\(Typecast tempo 0\.95 > 0\.85\)/);
    assert.match(r.알림.join('\n'), /「엄마야」: 편 코드에서 key가 이 말인 칸의 at · to\(숫자\)를 못 찾음/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('굽기 전에도 음성/계획.json의 speed 감속 · 낮은 tempo · 거꾸로 된 tempo를 잡는다(판 계획 · 기본값 포함)', () => {
  const { base, 편폴더 } = 목소리편([말(), 말({ 말: '손', 음성: ['h1', 'h1b'] }), 말({ 말: '발', 음성: ['k1', 'k1b'] })], {
    계획: { voice: { id: 'tc_666a9871abcf27a5169850d0' }, defaults: { tempo: 1 },
      versions: { 기본: { defaults: { tempo: 0.95 }, lines: [
        { id: 'f5', text: '얼어 죽겠다!' }, { id: 'f5b', text: '얼어… 죽겠다!', speed: 0.7, tempo: 0.75 },
        { id: 'h1', text: '손!', tempo: 0.85 }, { id: 'h1b', text: '손!' },
        { id: 'k1', text: '발!' }, { id: 'k1b', text: '발!', tempo: 0.85, speed: 1.05 },
      ] } } },
  });
  try {
    const r = 점검(편폴더);
    const 글 = r.문제.join('\n');
    assert.match(글, /「얼어 죽겠다」: 목소리 f5b에 ffmpeg atempo 감속\(speed 0\.7\)/);
    assert.match(글, /「얼어 죽겠다」: 목소리 f5b의 Typecast tempo가 0\.75/);
    assert.doesNotMatch(글, /목소리 f5에|목소리 f5의/);
    assert.match(글, /「손」: 둘째 목소리가 첫째보다 빠름\(Typecast tempo 0\.95 > 0\.85\)/);
    assert.doesNotMatch(글, /「발」/, '가속 speed 1.05는 쓸 수 있고 0.85 × 1.05 < 0.95');
    assert.match(r.알림.join('\n'), /목소리 f5를 아직 못 잼/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('synkbrief · yuhobuilds 편은 몽글 · 배우는 말 규칙을 몽글이 나오는 샷에만 건다(11-26)', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우영상-'));
  const 편폴더 = path.join(base, 'yuhobuilds_시험_20261127');
  fs.mkdirSync(path.join(편폴더, 'remotion'), { recursive: true });
  fs.mkdirSync(path.join(편폴더, '영상칸', '시작'), { recursive: true });
  fs.writeFileSync(path.join(편폴더, '영상칸', '시작', 's1.jpg'), jpeg(1080, 1920));
  fs.writeFileSync(path.join(편폴더, '영상칸', '계획.json'), JSON.stringify({ S1: 칸({ key: 'opens the laptop' }), S2: 칸({ key: 'waves hello' }) }));
  fs.writeFileSync(path.join(편폴더, '영상칸', '지시문.json'), JSON.stringify({ 공통: 'Camera locked off.', 클립: [{ id: 'S1', prompt: 'A desk; a hand opens the laptop.' }, { id: 'S2', prompt: 'MONGLE waves hello.' }] }));
  try {
    const r = 점검(편폴더).문제.join('\n');
    assert.doesNotMatch(r, /_배우는말/);
    assert.doesNotMatch(r, /S1: 지시문에 몽글/);
    assert.match(r, /S2: 지시문에 몽글의 기본 얼굴/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('Flow 계정 고르기 — 경고 · 바닥 · 로컬 메일 미설정을 빼고 먼저 다시 차는 계정부터(unmet25 메일 미설정 때 77yuhbs · unmet23 · yuhobuilds)', () => {
  const t = (s) => Date.parse(`${s}+09:00`);
  const now = t('2026-11-26T08:00:00');
  const 메일맵 = { yuhobuilds: TEST_MAIL };
  const 셋다 = {
    '77yuhbs': { 크레딧: 5923, 크레딧때: now },
    unmet23: { 크레딧: 25050, 크레딧때: now },
    yuhobuilds: { 크레딧: 25050, 크레딧때: now },
  };
  // 11-26 08:00 기준 초기화 순서: 77yuhbs(12-01) → yuhobuilds(12-04) → unmet23(12-26)
  assert.equal(계정고르기(24, now, 셋다, null, 메일맵).계정, '77yuhbs');
  assert.equal(계정고르기(24, now, {}).계정, '77yuhbs');
  const 경고둘 = { ...셋다, '77yuhbs': { ...셋다['77yuhbs'], 경고: [t('2026-11-26T00:04:00'), t('2026-11-26T03:52:00')] } };
  const r = 계정고르기(24, now, 경고둘, null, 메일맵);
  assert.equal(r.계정, 'yuhobuilds');
  assert.match(r.까닭, /오늘 「비정상적인 활동」 두 번 — 마지막 경고부터 48시간 쉼/);
  // 12-06 교차 검수: 48시간 안에 두 번이면 다음 날에도 쓰지 않고 마지막 경고(11-26 03:52)부터 48시간 쉰다(예전 「다음 날은 다시 쓴다」를 바꿈)
  const r다음날 = 계정고르기(24, t('2026-11-27T08:00:00'), 경고둘, null, 메일맵);
  assert.equal(r다음날.계정, 'yuhobuilds');
  assert.match(r다음날.까닭, /77yuhbs 48시간 안에 「비정상적인 활동」 두 번/);
  assert.equal(계정고르기(24, t('2026-11-28T03:51:00'), 경고둘, null, 메일맵).계정, 'yuhobuilds');
  assert.equal(계정고르기(24, t('2026-11-28T03:52:00'), 경고둘, null, 메일맵).계정, '77yuhbs');
  const 한번 = { ...셋다, '77yuhbs': { ...셋다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] } };
  assert.equal(계정고르기(24, now, 한번, null, 메일맵).계정, 'yuhobuilds'); // 24시간 안 경고 → 다음으로 먼저 차는 yuhobuilds
  assert.equal(계정고르기(24, now, 한번, '77yuhbs', 메일맵).계정, null); // --계정으로 고정해도 24시간 안 경고면 내지 않는다(11-29 M75)
  assert.equal(계정고르기(24, now, 한번, 'unmet23', 메일맵).계정, 'unmet23');
  assert.equal(계정고르기(24, now, 한번, 'yuhobuilds', 메일맵).계정, 'yuhobuilds');
  // 12-06 교차 검수: 경고 한 번은 3시간이 아니라 24시간 쉰다(예전 10:00 재개를 바꿈)
  assert.equal(계정고르기(24, t('2026-11-26T10:00:00'), 한번, null, 메일맵).계정, 'yuhobuilds');
  assert.match(계정고르기(24, t('2026-11-27T06:29:00'), 한번, '77yuhbs', 메일맵).까닭, /24시간 안에 「비정상적인 활동」/);
  assert.equal(계정고르기(24, t('2026-11-27T06:30:00'), 한번, null, 메일맵).계정, '77yuhbs');
  // 로컬 메일 미설정 · 상태 파일 속 옛 메일 무시(GA4) · 잘못된 메일 · 기본 계정과 중복된 메일은 모두 제외한다(GPT GA1)
  const rNoMail = 계정고르기(24, now, { ...한번, yuhobuilds: { 메일: TEST_MAIL, 크레딧: 25050, 크레딧때: now } }, null, {});
  assert.equal(rNoMail.계정, 'unmet23');
  assert.match(rNoMail.까닭, /yuhobuilds 로컬 메일 미설정/);
  assert.equal(계정고르기(24, now, 한번, 'yuhobuilds', {}).계정, null);
  assert.equal(계정고르기(24, now, 한번, 'yuhobuilds', { yuhobuilds: 'not-an-email' }).계정, null);
  const rDup = 계정고르기(24, now, 한번, 'yuhobuilds', { yuhobuilds: '77yuhbs@gmail.com' });
  assert.equal(rDup.계정, null);
  assert.match(rDup.까닭, /중복/);
  assert.equal(계정메일('unknown', { unknown: TEST_MAIL }), null);
  // 파일 기록 실패와 무관하게 같은 실행에서 경고가 한 번이라도 나면(메모리 제외 목록) 어느 계정도 고르지 않는다(12-06 아스트라 — 예전에는 다음 계정으로 넘겼다),
  // 기록된 상태에서 24시간 안 2계정 경고면 남은 계정도 보호한다(Fable P1)
  const rExcl = 계정고르기(24, now, 셋다, null, 메일맵, new Set(['77yuhbs']));
  assert.equal(rExcl.계정, null);
  assert.match(rExcl.까닭, /이번 실행에서 77yuhbs 「비정상적인 활동」 — 다른 계정으로 번지지 않게/);
  assert.equal(계정고르기(24, now, 셋다, '77yuhbs', 메일맵, new Set(['77yuhbs'])).계정, null);
  assert.equal(계정고르기(24, now, 셋다, 'unmet23', 메일맵, new Set(['77yuhbs'])).계정, null);
  assert.equal(계정고르기(24, now, 셋다, null, 메일맵, new Set()).계정, '77yuhbs');
  const 두계정최근경고 = {
    ...셋다,
    '77yuhbs': { ...셋다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] },
    yuhobuilds: { ...셋다.yuhobuilds, 경고: [t('2026-11-26T07:10:00')] },
  };
  const rProtect = 계정고르기(24, now, 두계정최근경고, null, 메일맵);
  assert.equal(rProtect.계정, null);
  assert.match(rProtect.까닭, /남은 계정 보호/);
  assert.equal(계정고르기(24, now, 두계정최근경고, 'unmet23', 메일맵).계정, null);
  // 24시간이 지나 한 계정 쉼이 풀리면 정상 재개한다(12-06 — 3시간에서 24시간으로)
  assert.equal(계정고르기(24, t('2026-11-26T09:40:00'), 두계정최근경고, null, 메일맵).계정, null);
  const r풀림 = 계정고르기(24, t('2026-11-27T06:31:00'), 두계정최근경고, null, 메일맵);
  assert.equal(r풀림.계정, '77yuhbs');
  assert.match(r풀림.까닭, /yuhobuilds 24시간 안에/);
  const 바닥둘 = { ...셋다, '77yuhbs': { 크레딧: 310, 크레딧때: now }, yuhobuilds: { 크레딧: 310, 크레딧때: now } };
  assert.equal(계정고르기(24, now, 바닥둘, null, 메일맵).계정, 'unmet23');
  const 바닥셋 = {
    '77yuhbs': { 크레딧: 310, 크레딧때: now },
    unmet23: { 크레딧: 310, 크레딧때: now },
    yuhobuilds: { 크레딧: 310, 크레딧때: now },
  };
  // 초기화 경계 검증: 77yuhbs(12-01 21:29) · yuhobuilds(12-04 06:15) 직전에는 바닥 유지, 경계 시각부터 옛 잔액 무시
  assert.equal(계정고르기(24, t('2026-12-01T21:28:00'), 바닥셋, null, 메일맵).계정, null);
  assert.equal(계정고르기(24, t('2026-12-01T21:29:00'), 바닥셋, null, 메일맵).계정, '77yuhbs');
  assert.equal(계정고르기(24, t('2026-12-04T06:14:00'), 바닥셋, 'yuhobuilds', 메일맵).계정, null);
  assert.equal(계정고르기(24, t('2026-12-04T06:15:00'), 바닥셋, 'yuhobuilds', 메일맵).계정, 'yuhobuilds');
  const yuhobuilds만다시참 = {
    '77yuhbs': { 크레딧: 310, 크레딧때: t('2026-12-02T00:00:00') },
    unmet23: { 크레딧: 310, 크레딧때: now },
    yuhobuilds: { 크레딧: 310, 크레딧때: now },
  };
  assert.equal(계정고르기(24, t('2026-12-04T06:14:00'), yuhobuilds만다시참, null, 메일맵).계정, null);
  assert.equal(계정고르기(24, t('2026-12-04T06:15:00'), yuhobuilds만다시참, null, 메일맵).계정, 'yuhobuilds');
  // 12-05 08:00 기준(77yuhbs·yuhobuilds 초기화 후): 다음 초기화가 가장 빠른 unmet23(12-26) 선택
  assert.equal(계정고르기(24, t('2026-12-05T08:00:00'), 바닥둘, null, 메일맵).계정, 'unmet23');
  assert.equal(계정고르기(24, now, {
    '77yuhbs': { 크레딧: 100, 크레딧때: now },
    unmet23: { 크레딧: 200, 크레딧때: now },
    yuhobuilds: { 크레딧: 150, 크레딧때: now },
  }, null, 메일맵).계정, null);
  assert.equal(new Date(다음다시참('77yuhbs', t('2026-12-01T21:30:00'))).toISOString(), '2027-01-01T12:29:00.000Z');
  assert.equal(new Date(다음다시참('yuhobuilds', t('2026-12-04T06:16:00'))).toISOString(), '2027-01-03T21:15:00.000Z');
});

test('계정 명령은 상태 파일을 읽어 네 계정과 지금 고를 계정을 보인다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우계정-'));
  const f = path.join(base, 'flow_계정.json');
  const mf = path.join(base, 'flow_메일.json');
  const now = Date.now();
  fs.writeFileSync(f, JSON.stringify({
    '77yuhbs': { 크레딧: 100, 크레딧때: now },
    yuhobuilds: { 크레딧: 100, 크레딧때: now },
  }));
  try {
    const r = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /^77yuhbs\s+크레딧 100/m);
    assert.match(r.stdout, /^unmet23\s+크레딧 모름/m);
    // 메일 미설정인 비기본 계정은 flow_계정.json에 잔액이 있어도 해시를 맞출 수 없어 「크레딧 모름」으로 본다(GPT 6.2 P1)
    assert.match(r.stdout, /^yuhobuilds\s+크레딧 모름.*로컬 메일 미설정/m);
    assert.match(r.stdout, /^unmet25\s+크레딧 모름.*로컬 메일 미설정/m);
    assert.match(r.stdout, /지금 고를 계정: unmet23/);
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }));
    fs.writeFileSync(f, JSON.stringify({
      '77yuhbs': { 크레딧: 100, 크레딧때: now },
      unmet23: { 크레딧: 100, 크레딧때: now },
      yuhobuilds: { 크레딧: 25050, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL) },
      unmet25: { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL4) },
    }));
    const r2 = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(r2.status, 0);
    assert.doesNotMatch(r2.stdout, /메일 미설정/);
    assert.doesNotMatch(r2.stdout, /@example\.com/);
    assert.match(r2.stdout, /^yuhobuilds\s+크레딧 25050/m);
    assert.match(r2.stdout, /^unmet25\s+크레딧 100/m);
    assert.match(r2.stdout, /지금 고를 계정: yuhobuilds/);
    const bad = spawnSync(process.execPath, [TOOL, '점검', base, '--계정', 'founder'], { encoding: 'utf8' });
    assert.equal(bad.status, 2);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('로컬 flow_메일.json · flow_계정.json 분리, 중복 차단, BOM 및 깨진 JSON fail-closed', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우메일-'));
  const f = path.join(base, 'flow_계정.json');
  const mf = path.join(base, 'flow_메일.json');
  const prev = process.env.SYNK_FLOW_ACCOUNTS;
  process.env.SYNK_FLOW_ACCOUNTS = f;
  try {
    // 1. UTF-8 BOM이 붙은 flow_메일.json과 flow_계정.json을 정상 파싱한다
    fs.writeFileSync(mf, `\uFEFF${JSON.stringify({ yuhobuilds: `  ${TEST_MAIL.toUpperCase()}  ` })}`, 'utf8');
    fs.writeFileSync(f, `\uFEFF${JSON.stringify({ yuhobuilds: { 크레딧: 25050, 크레딧때: 1000, 메일해시: 메일해시(TEST_MAIL) } })}`, 'utf8');
    assert.equal(상태읽기상세().값.yuhobuilds.크레딧, 25050);
    assert.equal(계정메일('yuhobuilds'), TEST_MAIL);

    // 2. 상태적기는 다른 메일·emailOk:false·해시 불일치를 무시하고, 해시가 일치하는 기록만 덧붙이기 전용 .jsonl에 남긴다(GPT r2 GA2·GA4·GA6)
    const mailRawBefore = fs.readFileSync(mf, 'utf8');
    const stateRawBefore = fs.readFileSync(f, 'utf8');
    assert.equal(상태적기('yuhobuilds', [{ step: '크레딧 끝', credits: 999, email: 'other@example.com' }], 2000), true);
    assert.equal(상태읽기상세().값.yuhobuilds.크레딧, 25050);
    assert.equal(상태적기('yuhobuilds', [{ step: '크레딧 끝', credits: 888, account: 'yuhobuilds', emailOk: false, emailHash: 메일해시(TEST_MAIL), email: null }], 2500), true);
    assert.equal(상태읽기상세().값.yuhobuilds.크레딧, 25050);
    // flow_메일.json의 주소와 다른 해시(예: 주소 교체 직전 자식의 결과)는 거절한다(GA2)
    assert.equal(상태적기('yuhobuilds', [{ step: '크레딧 끝', credits: 777, account: 'yuhobuilds', emailOk: true, emailHash: 메일해시('old@example.com'), email: null }], 2800), true);
    assert.equal(상태읽기상세().값.yuhobuilds.크레딧, 25050);
    assert.equal(상태적기('yuhobuilds', [{ step: '크레딧 끝', credits: 24800, account: 'yuhobuilds', emailOk: true, emailHash: 메일해시(TEST_MAIL), email: null }], 3000), true);
    assert.equal(상태적기('unmet23', [{ step: '비정상적인 활동' }], 3200), true);
    // 같은 밀리초 경고 두 건도 하나로 합치지 않는다(GPT r3 GA2)
    assert.equal(상태적기('unmet23', [{ step: '비정상적인 활동' }], 3200), true);
    const replayed = 상태읽기상세();
    assert.equal(replayed.ok, true);
    assert.equal(replayed.값.yuhobuilds.크레딧, 24800);
    assert.equal(replayed.값.yuhobuilds.크레딧때, 3000);
    assert.deepEqual(replayed.값.unmet23.경고, [3200, 3200]);
    // flow_메일.json의 주소가 새 주소로 바뀌면 .jsonl 기록뿐 아니라 flow_계정.json의 이전 잔액도 쓰지 않는다(GPT r3 GA5 · GPT 6.2 P1)
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: 'new-owner@example.com' }), 'utf8');
    assert.equal(상태읽기상세().값.yuhobuilds.크레딧, undefined);
    assert.equal(상태읽기상세().값.yuhobuilds.크레딧때, undefined);
    fs.writeFileSync(mf, mailRawBefore, 'utf8');
    assert.equal(fs.readFileSync(mf, 'utf8'), mailRawBefore);
    assert.equal(fs.readFileSync(f, 'utf8'), stateRawBefore);

    // 2-b. SYNK_FLOW_ACCOUNTS가 flow_메일.json을 가리켜도 덮어쓰기를 거절한다(GA3·GA5)
    process.env.SYNK_FLOW_ACCOUNTS = mf;
    assert.equal(상태적기('yuhobuilds', [{ step: '비정상적인 활동' }], 3500), false);
    assert.equal(계정고르기(24).계정, null);
    assert.equal(fs.readFileSync(mf, 'utf8'), mailRawBefore);
    process.env.SYNK_FLOW_ACCOUNTS = f;

    // 3. lib.mjs가 flow_메일.json(BOM 포함)에서만 메일을 읽고 EMAIL · FLOW_HOME을 구성한다
    const runLib = (account, filePath) => spawnSync(process.execPath, [
      '--input-type=module', '-e',
      `globalThis.V4 = { 편: ${JSON.stringify(base)}, account: ${JSON.stringify(account)} }; const L = await import(${JSON.stringify(LIB_URL)}); console.log(JSON.stringify({ email: L.EMAIL, home: L.FLOW_HOME }));`,
    ], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: filePath } });

    const ok = runLib('yuhobuilds', f);
    assert.equal(ok.status, 0, ok.stderr);
    const parsed = JSON.parse(ok.stdout.trim());
    assert.equal(parsed.email, TEST_MAIL);
    assert.equal(parsed.home, `https://labs.google/fx/ko/tools/flow?authuser=${encodeURIComponent(TEST_MAIL)}`);

    // 4. flow_계정.json에만 메일을 넣어도 lib.mjs는 읽지 않고 fail-closed로 멈춘다
    const stateOnlyDir = path.join(base, 'state-only');
    fs.mkdirSync(stateOnlyDir, { recursive: true });
    const stateOnlyFile = path.join(stateOnlyDir, 'flow_계정.json');
    fs.writeFileSync(stateOnlyFile, JSON.stringify({ yuhobuilds: { 메일: TEST_MAIL, 크레딧: 25050 } }));
    const stateOnlyRes = runLib('yuhobuilds', stateOnlyFile);
    assert.notEqual(stateOnlyRes.status, 0);
    assert.match(stateOnlyRes.stderr, /로컬 flow_메일\.json 없음/);

    // 5. 기본 계정 메일을 별칭에 중복 등록하면 lib.mjs도 거절한다
    const dupDir = path.join(base, 'dup');
    fs.mkdirSync(dupDir, { recursive: true });
    fs.writeFileSync(path.join(dupDir, 'flow_메일.json'), JSON.stringify({ yuhobuilds: '77yuhbs@gmail.com' }));
    const dupRes = runLib('yuhobuilds', path.join(dupDir, 'flow_계정.json'));
    assert.notEqual(dupRes.status, 0);
    assert.match(dupRes.stderr, /겹침/);
    assert.doesNotMatch(`${dupRes.stdout}${dupRes.stderr}`, /77yuhbs@gmail\.com/i);
    // 계정 명령(CLI)도 중복 메일을 거절할 때 입력한 메일 원문을 내지 않는다(GPT 6.2 P2)
    const dupCli = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: path.join(dupDir, 'flow_계정.json') } });
    assert.match(`${dupCli.stdout}${dupCli.stderr}`, /yuhobuilds 메일이 기본 계정과 중복/);
    assert.doesNotMatch(`${dupCli.stdout}${dupCli.stderr}`, /@gmail\.com|@example\.com/i);

    // 6. flow_계정.json이 깨진 JSON이면 fail-closed: 계정고르기 null(77yuhbs 미선택), 계정 명령 종료 1, 상태적기 false 반환 및 덮어쓰기 금지
    const brokenRaw = '{"77yuhbs": {"경고": [1]}, ';
    fs.writeFileSync(f, brokenRaw, 'utf8');
    const badPick = 계정고르기(24);
    assert.equal(badPick.계정, null);
    assert.match(badPick.까닭, /JSON 파싱 실패/);
    const cliErr = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(cliErr.status, 1);
    assert.match(cliErr.stderr, /JSON 파싱 실패/);
    assert.doesNotMatch(`${cliErr.stdout}${cliErr.stderr}`, /@gmail\.com|@example\.com/i);
    assert.equal(상태적기('77yuhbs', [{ step: '크레딧 끝', credits: 1000, email: '77yuhbs@gmail.com' }], 4000), false);
    assert.equal(fs.readFileSync(f, 'utf8'), brokenRaw);

    // 7. 깨진 flow_메일.json 오류에 메일 원문 조각(앞부분 포함)이 새지 않는다(GA7 · r2 GA3 · CA2)
    const badMailDir = path.join(base, 'badmail');
    fs.mkdirSync(badMailDir, { recursive: true });
    fs.writeFileSync(path.join(badMailDir, 'flow_메일.json'), 'secret-leak@example.com', 'utf8');
    const badMailCli = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: path.join(badMailDir, 'flow_계정.json') } });
    assert.equal(badMailCli.status, 0);
    assert.doesNotMatch(`${badMailCli.stdout}${badMailCli.stderr}`, /secret-lea/i);
    const badMailLib = runLib('yuhobuilds', path.join(badMailDir, 'flow_계정.json'));
    assert.notEqual(badMailLib.status, 0);
    assert.doesNotMatch(`${badMailLib.stdout}${badMailLib.stderr}`, /secret-lea/i);

    // 8. flow_메일.json에 키가 없거나 파일이 없으면 fail-closed로 멈추고, 기본 내장 계정(77yuhbs)은 로컬 파일이 없어도 동작한다
    const emptyDir = path.join(base, 'empty');
    fs.mkdirSync(emptyDir, { recursive: true });
    fs.writeFileSync(path.join(emptyDir, 'flow_메일.json'), JSON.stringify({}));
    const missing = runLib('yuhobuilds', path.join(emptyDir, 'flow_계정.json'));
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /Flow 계정 메일이 없다/);
    const def = runLib('77yuhbs', path.join(base, 'absent', 'flow_계정.json'));
    assert.equal(def.status, 0, def.stderr);
    assert.equal(JSON.parse(def.stdout.trim()).email, '77yuhbs@gmail.com');
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('Flow 4계정(unmet25) — 초기화 순서 · 경계 · 남은 계정 보호', () => {
  const t = (s) => Date.parse(`${s}+09:00`);
  const now = t('2026-11-26T08:00:00');
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const 넷다 = {
    '77yuhbs': { 크레딧: 5923, 크레딧때: now },
    unmet23: { 크레딧: 25050, 크레딧때: now },
    yuhobuilds: { 크레딧: 25050, 크레딧때: now },
    unmet25: { 크레딧: 25050, 크레딧때: now },
  };
  // 1. 11-26 08:00 기준 초기화 순서: 77yuhbs(12-01 21:29) → yuhobuilds(12-04 06:15) → unmet25(12-05 18:38) → unmet23(12-26 06:37)
  assert.equal(new Date(다음다시참('77yuhbs', now)).toISOString(), '2026-12-01T12:29:00.000Z');
  assert.equal(new Date(다음다시참('yuhobuilds', now)).toISOString(), '2026-12-03T21:15:00.000Z');
  assert.equal(new Date(다음다시참('unmet25', now)).toISOString(), '2026-12-05T09:38:00.000Z');
  assert.equal(new Date(다음다시참('unmet23', now)).toISOString(), '2026-12-25T21:37:00.000Z');
  const 바닥 = (상태, ...이름) => ({ ...상태, ...Object.fromEntries(이름.map((n) => [n, { 크레딧: 310, 크레딧때: now }])) });
  assert.equal(계정고르기(24, now, 넷다, null, 메일맵).계정, '77yuhbs');
  assert.equal(계정고르기(24, now, 바닥(넷다, '77yuhbs'), null, 메일맵).계정, 'yuhobuilds');
  assert.equal(계정고르기(24, now, 바닥(넷다, '77yuhbs', 'yuhobuilds'), null, 메일맵).계정, 'unmet25');
  assert.equal(계정고르기(24, now, 바닥(넷다, '77yuhbs', 'yuhobuilds', 'unmet25'), null, 메일맵).계정, 'unmet23');
  assert.equal(계정고르기(24, now, 바닥(넷다, '77yuhbs', 'yuhobuilds', 'unmet25', 'unmet23'), null, 메일맵).계정, null);
  assert.equal(계정고르기(24, now, 넷다, 'unmet25', 메일맵).계정, 'unmet25');

  // 2. unmet25 초기화 경계: 18:37은 바닥 유지, 18:38부터 옛 잔액을 무시한다
  const 바닥넷 = 바닥({}, '77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25');
  assert.equal(계정고르기(24, t('2026-12-05T18:37:00'), 바닥넷, 'unmet25', 메일맵).계정, null);
  assert.equal(계정고르기(24, t('2026-12-05T18:38:00'), 바닥넷, 'unmet25', 메일맵).계정, 'unmet25');
  const unmet25만다시참 = {
    '77yuhbs': { 크레딧: 310, 크레딧때: t('2026-12-02T00:00:00') },
    yuhobuilds: { 크레딧: 310, 크레딧때: t('2026-12-05T00:00:00') },
    unmet23: { 크레딧: 310, 크레딧때: now },
    unmet25: { 크레딧: 310, 크레딧때: now },
  };
  assert.equal(계정고르기(24, t('2026-12-05T18:37:00'), unmet25만다시참, null, 메일맵).계정, null);
  assert.equal(계정고르기(24, t('2026-12-05T18:38:00'), unmet25만다시참, null, 메일맵).계정, 'unmet25');
  assert.equal(new Date(다음다시참('unmet25', t('2026-12-05T18:39:00'))).toISOString(), '2027-01-05T09:38:00.000Z');

  // 3. 12-05 19:00(77yuhbs · yuhobuilds · unmet25 모두 초기화 뒤): 다음 초기화가 가장 빠른 unmet23(12-26)
  const 셋찼다 = { ...바닥넷, unmet23: { 크레딧: 25050, 크레딧때: now } };
  assert.equal(계정고르기(24, t('2026-12-05T19:00:00'), 셋찼다, null, 메일맵).계정, 'unmet23');
  assert.equal(계정고르기(24, t('2026-12-05T19:00:00'), 넷다, null, 메일맵).계정, 'unmet23');

  // 4. 24시간 안에 두 계정(77yuhbs · yuhobuilds) 경고면 남은 두 계정(unmet25 · unmet23)을 모두 보호한다
  const 두계정경고 = {
    ...넷다,
    '77yuhbs': { ...넷다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] },
    yuhobuilds: { ...넷다.yuhobuilds, 경고: [t('2026-11-26T07:10:00')] },
  };
  const rProtect = 계정고르기(24, now, 두계정경고, null, 메일맵);
  assert.equal(rProtect.계정, null);
  assert.match(rProtect.까닭, /남은 계정 보호/);
  for (const 고정 of ['unmet25', 'unmet23']) {
    const r = 계정고르기(24, now, 두계정경고, 고정, 메일맵);
    assert.equal(r.계정, null);
    assert.match(r.까닭, /남은 계정 보호/);
  }
  // 이번 실행 제외가 하나라도 있으면(기록된 경고와 상관없이) 접는다
  const 한계정경고 = { ...넷다, '77yuhbs': { ...넷다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] } };
  const rMixed = 계정고르기(24, now, 한계정경고, null, 메일맵, new Set(['yuhobuilds']));
  assert.equal(rMixed.계정, null);
  assert.match(rMixed.까닭, /남은 계정 보호/);
  assert.equal(계정고르기(24, now, 한계정경고, 'unmet25', 메일맵, new Set(['yuhobuilds'])).계정, null);
  // 한 계정만 경고면 다음으로 먼저 차는 계정으로 넘어간다
  assert.equal(계정고르기(24, now, 바닥(한계정경고, 'yuhobuilds'), null, 메일맵).계정, 'unmet25');
});

test('Flow 4계정(unmet25) — 로컬 메일 미설정 · 형식 오류 · 중복 거절(계정고르기 · 계정메일 · lib.mjs)', () => {
  const t = (s) => Date.parse(`${s}+09:00`);
  const now = t('2026-11-26T08:00:00');
  const 넷다 = {
    '77yuhbs': { 크레딧: 310, 크레딧때: now },
    unmet23: { 크레딧: 25050, 크레딧때: now },
    yuhobuilds: { 크레딧: 310, 크레딧때: now },
    unmet25: { 크레딧: 25050, 크레딧때: now },
  };
  const 경우 = [
    ['미설정', { yuhobuilds: TEST_MAIL }, /unmet25 로컬 메일 미설정/],
    ['형식 오류', { yuhobuilds: TEST_MAIL, unmet25: 'not-an-email' }, /unmet25 로컬 메일 형식 오류/],
    ['기본 계정 중복', { yuhobuilds: TEST_MAIL, unmet25: '77yuhbs@gmail.com' }, /unmet25 메일이 기본 계정과 중복/],
    ['비기본 계정 중복', { yuhobuilds: TEST_MAIL, unmet25: ` ${TEST_MAIL.toUpperCase()} ` }, /unmet25 메일이 yuhobuilds와 중복/],
  ];
  for (const [이름, 맵, 까닭] of 경우) {
    const auto = 계정고르기(24, now, 넷다, null, 맵);
    assert.equal(auto.계정, 'unmet23', 이름);
    assert.match(auto.까닭, 까닭, 이름);
    const fixed = 계정고르기(24, now, 넷다, 'unmet25', 맵);
    assert.equal(fixed.계정, null, 이름);
    assert.match(fixed.까닭, 까닭, 이름);
    assert.equal(계정메일('unmet25', 맵), null, 이름);
  }
  // 비기본 계정끼리 같은 메일이면 양쪽(yuhobuilds도) 다 거절한다
  assert.equal(계정메일('yuhobuilds', { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL }), null);
  assert.equal(계정고르기(24, now, { ...넷다, yuhobuilds: { 크레딧: 25050, 크레딧때: now } }, 'yuhobuilds', { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL }).계정, null);
  // 맞는 메일은 정규화해 돌려준다
  assert.equal(계정메일('unmet25', { yuhobuilds: TEST_MAIL, unmet25: `  ${TEST_MAIL4.toUpperCase()} ` }), TEST_MAIL4);
  assert.equal(계정고르기(24, now, 넷다, null, { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }).계정, 'unmet25');

  // lib.mjs resolveAccountEmail도 같은 경우를 모두 거절한다
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우메일4-'));
  try {
    const runLib = (account, mailMap) => {
      const dir = fs.mkdtempSync(path.join(base, 'c-'));
      if (mailMap) fs.writeFileSync(path.join(dir, 'flow_메일.json'), JSON.stringify(mailMap));
      return spawnSync(process.execPath, [
        '--input-type=module', '-e',
        `globalThis.V4 = { 편: ${JSON.stringify(base)}, account: ${JSON.stringify(account)} }; const L = await import(${JSON.stringify(LIB_URL)}); console.log(JSON.stringify({ email: L.EMAIL, names: L.ACCOUNT_NAMES, accounts: Object.keys(L.ACCOUNTS), key: L.projKey('omni') }));`,
      ], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: path.join(dir, 'flow_계정.json') } });
    };
    const ok = runLib('unmet25', { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 });
    assert.equal(ok.status, 0, ok.stderr);
    const parsed = JSON.parse(ok.stdout.trim());
    assert.equal(parsed.email, TEST_MAIL4);
    assert.deepEqual(parsed.names, ['77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25']);
    assert.deepEqual(parsed.accounts, ['77yuhbs', 'unmet23']);
    assert.equal(parsed.key, 'omni@unmet25');
    const noFile = runLib('unmet25', null);
    assert.notEqual(noFile.status, 0);
    assert.match(noFile.stderr, /로컬 flow_메일\.json 없음/);
    const missing = runLib('unmet25', { yuhobuilds: TEST_MAIL });
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /Flow 계정 메일이 없다\(unmet25\)/);
    const bad = runLib('unmet25', { unmet25: 'not-an-email' });
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /Flow 계정 메일이 잘못됨\(unmet25\)/);
    const dupDefault = runLib('unmet25', { unmet25: '77YUHBS@gmail.com' });
    assert.notEqual(dupDefault.status, 0);
    assert.match(dupDefault.stderr, /기본 계정과 겹침\(unmet25\)/);
    const dupOther = runLib('unmet25', { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL });
    assert.notEqual(dupOther.status, 0);
    assert.match(dupOther.stderr, /unmet25 ↔ yuhobuilds/);
    const dupOtherRev = runLib('yuhobuilds', { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL });
    assert.notEqual(dupOtherRev.status, 0);
    assert.match(dupOtherRev.stderr, /yuhobuilds ↔ unmet25/);
    for (const r of [noFile, missing, bad, dupDefault, dupOther, dupOtherRev]) assert.doesNotMatch(`${r.stdout}${r.stderr}`, /@example\.com|77yuhbs@gmail\.com/i);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('Flow 4계정(unmet25) — 계정 명령은 네 계정을 보이고 메일 원문을 내지 않는다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우계정4-'));
  const f = path.join(base, 'flow_계정.json');
  const now = Date.now();
  fs.writeFileSync(path.join(base, 'flow_메일.json'), JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }));
  fs.writeFileSync(f, JSON.stringify({
    '77yuhbs': { 크레딧: 100, 크레딧때: now },
    unmet23: { 크레딧: 100, 크레딧때: now },
    yuhobuilds: { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL) },
    unmet25: { 크레딧: 25050, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL4) },
  }));
  try {
    const r = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(r.status, 0, r.stderr);
    for (const 이름 of ['77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25']) assert.match(r.stdout, new RegExp(`^${이름}\\s+크레딧`, 'm'));
    assert.match(r.stdout, /^unmet25\s+크레딧 25050/m);
    assert.match(r.stdout, /지금 고를 계정: unmet25/);
    assert.doesNotMatch(r.stdout, /메일 미설정/);
    assert.doesNotMatch(`${r.stdout}${r.stderr}`, /@example\.com/);
    // --계정 unmet25는 받아들이고, 모르는 계정은 거절한다
    const okArg = spawnSync(process.execPath, [TOOL, '점검', base, '--계정', 'unmet25'], { encoding: 'utf8' });
    assert.doesNotMatch(okArg.stderr, /--계정은/);
    assert.match(okArg.stderr, /편 폴더가 아님/);
    const badArg = spawnSync(process.execPath, [TOOL, '점검', base, '--계정', 'unmet27'], { encoding: 'utf8' });
    assert.equal(badArg.status, 2);
    assert.match(badArg.stderr, /unmet25/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('Flow 4계정(unmet25) — 상태적기 · 상태읽기상세의 메일 해시 일치 · 불일치 · 메일 교체 재생 차단', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우상태4-'));
  const f = path.join(base, 'flow_계정.json');
  const mf = path.join(base, 'flow_메일.json');
  const prev = process.env.SYNK_FLOW_ACCOUNTS;
  process.env.SYNK_FLOW_ACCOUNTS = f;
  try {
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }), 'utf8');
    fs.writeFileSync(f, JSON.stringify({ unmet25: { 크레딧: 25050, 크레딧때: 1000, 메일해시: 메일해시(TEST_MAIL4) } }), 'utf8');
    const 줄 = (credits, over = {}) => [{ step: '크레딧 끝', credits, account: 'unmet25', emailOk: true, emailHash: 메일해시(TEST_MAIL4), email: null, ...over }];
    // 불일치: 다른 계정의 해시 · 다른 메일 원문 · emailOk false · account 다름은 모두 무시
    assert.equal(상태적기('unmet25', 줄(111, { emailHash: 메일해시(TEST_MAIL) })), true);
    assert.equal(상태적기('unmet25', 줄(222, { emailHash: undefined, email: TEST_MAIL })), true);
    assert.equal(상태적기('unmet25', 줄(333, { emailOk: false })), true);
    assert.equal(상태적기('unmet25', 줄(444, { account: 'yuhobuilds' })), true);
    assert.equal(상태읽기상세().값.unmet25.크레딧, 25050);
    // 일치: 해시가 맞는 기록만 남는다
    assert.equal(상태적기('unmet25', 줄(24900), 3000), true);
    let s = 상태읽기상세();
    assert.equal(s.ok, true);
    assert.equal(s.값.unmet25.크레딧, 24900);
    assert.equal(s.값.unmet25.크레딧때, 3000);
    assert.equal(상태적기('unmet25', [{ step: '비정상적인 활동' }], 3100), true);
    assert.deepEqual(상태읽기상세().값.unmet25.경고, [3100]);
    // unmet25 기록은 yuhobuilds 상태에 섞이지 않는다
    assert.equal(상태읽기상세().값.yuhobuilds, undefined);
    // 메일을 바꾸면 이전 해시로 남긴 잔액(.jsonl · flow_계정.json 둘 다)은 쓰지 않는다(경고는 계정 단위로 남긴다)
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: 'new-owner25@example.com' }), 'utf8');
    s = 상태읽기상세();
    assert.equal(s.값.unmet25.크레딧, undefined);
    assert.deepEqual(s.값.unmet25.경고, [3100]);
    // 메일이 다른 계정과 겹치게 바뀌어도 잔액을 쓰지 않는다
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL }), 'utf8');
    assert.equal(상태읽기상세().값.unmet25.크레딧, undefined);
    assert.equal(상태적기('unmet25', 줄(100, { emailHash: 메일해시(TEST_MAIL) }), 3500), true);
    assert.equal(상태읽기상세().값.unmet25.크레딧, undefined);
    // 원래 메일로 돌리면 해시가 맞는 기록이 다시 보인다
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }), 'utf8');
    assert.equal(상태읽기상세().값.unmet25.크레딧, 24900);
    // 상태 기록에 메일 원문이 남지 않는다
    const 기록 = fs.readdirSync(base).filter((n) => n.startsWith('flow_계정')).map((n) => fs.readFileSync(path.join(base, n), 'utf8')).join('\n');
    assert.doesNotMatch(기록, /@example\.com/);
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('Flow 비기본 계정 — flow_계정.json 기본 잔액도 메일 해시가 맞을 때만 쓴다(GPT 6.2 P1 재현)', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우기본잔액-'));
  const f = path.join(base, 'flow_계정.json');
  const mf = path.join(base, 'flow_메일.json');
  const prev = process.env.SYNK_FLOW_ACCOUNTS;
  process.env.SYNK_FLOW_ACCOUNTS = f;
  const t = (s) => Date.parse(`${s}+09:00`);
  const now = t('2026-11-26T08:00:00');
  const 새메일 = 'unmet25-new@example.com';
  try {
    for (const [이름, 옛잔액] of [
      ['해시 없음', { 크레딧: 310, 크레딧때: now }],
      ['옛 메일 해시', { 크레딧: 310, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL4) }],
    ]) {
      fs.writeFileSync(f, JSON.stringify({
        '77yuhbs': { 크레딧: 310, 크레딧때: now },
        unmet23: { 크레딧: 310, 크레딧때: now },
        yuhobuilds: { 크레딧: 310, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL) },
        unmet25: { ...옛잔액, 경고: [t('2026-11-20T00:00:00')] },
      }), 'utf8');
      fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: 새메일 }), 'utf8');
      const s = 상태읽기상세();
      assert.equal(s.ok, true, 이름);
      assert.equal(s.값.unmet25.크레딧, undefined, 이름);
      assert.equal(s.값.unmet25.크레딧때, undefined, 이름);
      // 경고는 기기·IP 보호용이라 그대로 남는다
      assert.deepEqual(s.값.unmet25.경고, [t('2026-11-20T00:00:00')], 이름);
      // 해시가 맞는 yuhobuilds 기본 잔액은 그대로 쓴다
      assert.equal(s.값.yuhobuilds.크레딧, 310, 이름);
      const r = 계정고르기(24, now, s.값, null, { yuhobuilds: TEST_MAIL, unmet25: 새메일 });
      assert.equal(r.계정, 'unmet25', 이름);
      assert.equal(계정고르기(24, now, s.값, 'unmet25', { yuhobuilds: TEST_MAIL, unmet25: 새메일 }).계정, 'unmet25', 이름);
      // 상태 파일을 직접 읽는 기본 경로도 바닥 310에 막히지 않는다
      assert.equal(계정고르기(24, now).계정, 'unmet25', 이름);
    }
    // 새 메일 해시로 적은 기본 잔액은 다시 쓴다
    fs.writeFileSync(f, JSON.stringify({ unmet25: { 크레딧: 310, 크레딧때: now, 메일해시: 메일해시(새메일) } }), 'utf8');
    assert.equal(상태읽기상세().값.unmet25.크레딧, 310);
    // .jsonl의 해시 없는 비기본 계정 기록도 적용하지 않는다(기본 계정은 해시 없는 옛 기록을 그대로 받는다)
    fs.writeFileSync(`${f}.jsonl`, `${JSON.stringify({ 계정: 'unmet25', 크레딧: 50, 크레딧때: now + 1 })}\n${JSON.stringify({ 계정: '77yuhbs', 크레딧: 5000, 크레딧때: now + 1 })}\n`, 'utf8');
    const s2 = 상태읽기상세();
    assert.equal(s2.값.unmet25.크레딧, 310);
    assert.equal(s2.값['77yuhbs'].크레딧, 5000);
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('Flow 경고 쉼(12-06 교차 검수) — 한 번은 24시간, 48시간 안 두 번은 마지막 경고부터 48시간', () => {
  const t = (s) => Date.parse(`${s}+09:00`);
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const 넉넉 = { 크레딧: 25050, 크레딧때: t('2026-11-25T00:00:00') };
  const 상태 = (경고) => ({ '77yuhbs': { ...넉넉, 경고 }, unmet23: 넉넉, yuhobuilds: 넉넉, unmet25: 넉넉 });
  // 한 번: 23시간 59분 뒤까지 빼고 24시간 뒤부터 쓴다
  const 한번 = 상태([t('2026-11-26T10:00:00')]);
  assert.equal(계정고르기(24, t('2026-11-27T09:59:00'), 한번, '77yuhbs', 메일맵).계정, null);
  assert.equal(계정고르기(24, t('2026-11-27T10:00:00'), 한번, '77yuhbs', 메일맵).계정, '77yuhbs');
  // 날을 넘겨 35시간 사이로 두 번: 같은 날 규칙에는 안 걸려도 48시간 규칙으로 마지막 경고(11-27 10:00)부터 48시간 쉰다
  const 이틀 = 상태([t('2026-11-25T23:00:00'), t('2026-11-27T10:00:00')]);
  const r = 계정고르기(24, t('2026-11-28T12:00:00'), 이틀, '77yuhbs', 메일맵);
  assert.equal(r.계정, null);
  assert.match(r.까닭, /77yuhbs 48시간 안에 「비정상적인 활동」 두 번 — 마지막 경고부터 48시간 쉼/);
  assert.equal(계정고르기(24, t('2026-11-29T09:59:00'), 이틀, '77yuhbs', 메일맵).계정, null);
  assert.equal(계정고르기(24, t('2026-11-29T10:00:00'), 이틀, '77yuhbs', 메일맵).계정, '77yuhbs');
  // 48시간 넘게 떨어진 두 경고는 거듭 경고가 아니라 마지막 경고의 24시간 쉼만 받는다
  const 떨어진 = 상태([t('2026-11-24T08:00:00'), t('2026-11-26T10:00:00')]);
  const r2 = 계정고르기(24, t('2026-11-26T12:00:00'), 떨어진, '77yuhbs', 메일맵);
  assert.equal(r2.계정, null);
  assert.match(r2.까닭, /24시간 안에 「비정상적인 활동」 — 24시간 쉼/);
  assert.equal(계정고르기(24, t('2026-11-27T10:00:00'), 떨어진, '77yuhbs', 메일맵).계정, '77yuhbs');
  // 아직 오지 않은(미래) 경고 시각은 쉼에 넣지 않는다
  assert.equal(계정고르기(24, t('2026-11-26T08:00:00'), 상태([t('2026-11-26T09:00:00')]), '77yuhbs', 메일맵).계정, '77yuhbs');
});

test('Flow 분산(12-06 교차 검수) — 경고 없는 계정 가운데 가장 오래 쉰 계정(한 번도 안 쓴 unmet25 먼저), 같으면 먼저 다시 차는 계정', () => {
  const t = (s) => Date.parse(`${s}+09:00`);
  const now = t('2026-12-06T09:00:00');
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  // 12-06 현황 재현: unmet23(12-26)과 77yuhbs(01-01)만 쓰였고 yuhobuilds는 오래 전, unmet25는 한 번도 안 씀
  const 실제 = {
    '77yuhbs': { 크레딧: 20000, 크레딧때: t('2026-12-06T08:00:00'), 마지막사용때: t('2026-12-06T08:00:00') },
    unmet23: { 크레딧: 20000, 크레딧때: t('2026-12-06T08:30:00'), 마지막사용때: t('2026-12-06T08:30:00') },
    yuhobuilds: { 크레딧: 20000, 크레딧때: t('2026-12-01T08:00:00'), 마지막사용때: t('2026-12-01T08:00:00') },
    unmet25: {},
  };
  assert.equal(계정고르기(24, now, 실제, null, 메일맵).계정, 'unmet25');
  // unmet25를 쓰고 나면 다음으로 오래 쉰 yuhobuilds, 그다음 77yuhbs
  const 다음 = { ...실제, unmet25: { 크레딧: 20000, 크레딧때: t('2026-12-06T08:50:00'), 마지막사용때: t('2026-12-06T08:50:00') } };
  assert.equal(계정고르기(24, now, 다음, null, 메일맵).계정, 'yuhobuilds');
  assert.equal(계정고르기(24, now, { ...다음, yuhobuilds: { ...다음.yuhobuilds, 마지막사용때: t('2026-12-06T08:55:00') } }, null, 메일맵).계정, '77yuhbs');
  // 경고 쉼인 계정은 오래 쉬었어도 고르지 않는다
  assert.equal(계정고르기(24, now, { ...실제, unmet25: { 경고: [t('2026-12-06T07:00:00')] } }, null, 메일맵).계정, 'yuhobuilds');
  // 쉰 때가 같으면(둘 다 안 씀) 먼저 다시 차는 계정 → 그다음 크레딧이 많은 계정
  const 같음 = { '77yuhbs': { 크레딧: 5000 }, unmet23: { 크레딧: 9000 }, yuhobuilds: { 크레딧: 9000 }, unmet25: { 크레딧: 9000 } };
  assert.equal(계정고르기(24, now, 같음, null, 메일맵).계정, 'unmet23'); // 12-06 기준 unmet23(12-26)이 가장 먼저 다시 찬다
});

test('Flow 일일 상한 — 오늘(KST) 낸 샷이 상한(기본 12 · SYNK_FLOW_DAILY_CAP, 0이면 없음)이면 뺀다', () => {
  const t = (s) => Date.parse(`${s}+09:00`);
  const now = t('2026-12-06T21:00:00');
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const 샷들 = (n, 날 = '2026-12-06') => Array.from({ length: n }, (_, i) => t(`${날}T${String(8 + i).padStart(2, '0')}:00:00`));
  const 상태 = {
    '77yuhbs': { 크레딧: 20000, 마지막사용때: 1 },
    unmet23: { 크레딧: 20000, 마지막사용때: 2 },
    yuhobuilds: { 크레딧: 20000, 마지막사용때: 3 },
    unmet25: { 크레딧: 20000, 마지막사용때: 4 },
  };
  const prev = process.env.SYNK_FLOW_DAILY_CAP;
  try {
    delete process.env.SYNK_FLOW_DAILY_CAP;
    const 열둘 = { ...상태, '77yuhbs': { ...상태['77yuhbs'], 사용: 샷들(12) } };
    const r = 계정고르기(24, now, 열둘, null, 메일맵);
    assert.equal(r.계정, 'unmet23');
    assert.match(r.까닭, /77yuhbs 오늘 12샷 — 일일 상한 12/);
    assert.equal(계정고르기(24, now, 열둘, '77yuhbs', 메일맵).계정, null); // --계정 고정도 상한을 지킨다
    // 열한 샷이면 아직 쓴다 · 어제 샷은 세지 않는다 · 사용 목록이 없으면 오늘사용 수를 쓴다
    assert.equal(계정고르기(24, now, { ...상태, '77yuhbs': { ...상태['77yuhbs'], 사용: 샷들(11) } }, null, 메일맵).계정, '77yuhbs');
    assert.equal(계정고르기(24, now, { ...상태, '77yuhbs': { ...상태['77yuhbs'], 사용: 샷들(12, '2026-12-05') } }, null, 메일맵).계정, '77yuhbs');
    assert.equal(계정고르기(24, now, { ...상태, '77yuhbs': { ...상태['77yuhbs'], 오늘사용: 12 } }, null, 메일맵).계정, 'unmet23');
    process.env.SYNK_FLOW_DAILY_CAP = '3';
    assert.equal(계정고르기(24, now, { ...상태, '77yuhbs': { ...상태['77yuhbs'], 사용: 샷들(3) } }, null, 메일맵).계정, 'unmet23');
    process.env.SYNK_FLOW_DAILY_CAP = '0';
    assert.equal(계정고르기(24, now, 열둘, null, 메일맵).계정, '77yuhbs');
    process.env.SYNK_FLOW_DAILY_CAP = 'abc'; // 잘못된 값은 기본 12
    assert.equal(계정고르기(24, now, 열둘, null, 메일맵).계정, 'unmet23');
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_DAILY_CAP;
    else process.env.SYNK_FLOW_DAILY_CAP = prev;
  }
});

test('Flow 사용 기록 — 상태적기가 사용때 · 샷을 덧붙이고 상태읽기상세가 마지막사용때 · 오늘사용을 세며 계정 명령이 보인다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우사용-'));
  const f = path.join(base, 'flow_계정.json');
  const prev = process.env.SYNK_FLOW_ACCOUNTS;
  process.env.SYNK_FLOW_ACCOUNTS = f;
  const t = (s) => Date.parse(`${s}+09:00`);
  try {
    fs.writeFileSync(path.join(base, 'flow_메일.json'), JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }), 'utf8');
    fs.writeFileSync(f, JSON.stringify({ unmet23: { 크레딧: 25050, 크레딧때: t('2026-12-01T09:00:00') } }), 'utf8');
    const 크레딧줄 = (credits) => ({ step: '크레딧 끝', credits, email: '77yuhbs@gmail.com' });
    // 아무 일도 없는 줄은 기록하지 않는다
    assert.equal(상태적기('77yuhbs', [{ step: '새 프로젝트' }], t('2026-12-05T10:00:00')), true);
    assert.equal(fs.existsSync(`${f}.jsonl`), false);
    // 어제 한 샷 · 오늘 두 샷(생성 시작 누름 · 받음) · 크레딧만 읽은 준비
    assert.equal(상태적기('77yuhbs', [{ step: '생성 시작 누름' }, 크레딧줄(9000), { step: '받음 s1' }], t('2026-12-05T23:00:00')), true);
    assert.equal(상태적기('77yuhbs', [{ step: '생성 시작 누름' }, 크레딧줄(8988)], t('2026-12-06T08:00:00')), true);
    assert.equal(상태적기('77yuhbs', [{ step: '받음 s2' }], t('2026-12-06T09:00:00')), true);
    assert.equal(상태적기('77yuhbs', [크레딧줄(8976)], t('2026-12-06T09:30:00')), true);
    const 줄들 = fs.readFileSync(`${f}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(줄들.length, 4);
    assert.deepEqual(줄들.map((x) => x.샷 || 0), [1, 1, 1, 0]);
    assert.ok(줄들.every((x) => Number.isFinite(x.사용때)));
    // 기존 크레딧 · 크레딧때 필드는 그대로 남는다(하위 호환)
    assert.equal(줄들[3].크레딧, 8976);
    assert.equal(줄들[3].크레딧때, t('2026-12-06T09:30:00'));
    const s = 상태읽기상세(t('2026-12-06T12:00:00'));
    assert.equal(s.ok, true);
    assert.equal(s.값['77yuhbs'].크레딧, 8976);
    assert.equal(s.값['77yuhbs'].마지막사용때, t('2026-12-06T09:30:00'));
    assert.equal(s.값['77yuhbs'].오늘사용, 2);
    // 사용 기록이 없는 계정은 크레딧때를 마지막 사용으로 본다 · 한 번도 안 쓴 계정은 마지막사용때가 없다
    assert.equal(s.값.unmet23.마지막사용때, t('2026-12-01T09:00:00'));
    assert.equal(s.값.unmet23.오늘사용, 0);
    assert.equal(s.값.unmet25, undefined);
    // 경고만 난 줄은 샷으로 세지 않지만, 마지막 사용 시각에는 넣는다(Fable 5.2 P3-2 — 미사용으로 맨 먼저 골리지 않게)
    assert.equal(상태적기('unmet25', [{ step: '오류', e: '비정상적인 활동' }], t('2026-12-06T10:00:00')), true);
    assert.equal(상태읽기상세(t('2026-12-06T12:00:00')).값.unmet25.마지막사용때, t('2026-12-06T10:00:00'));
    assert.equal(상태읽기상세(t('2026-12-06T12:00:00')).값.unmet25.오늘사용, 0);
    const cli = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, /^77yuhbs\s+크레딧 8976\(.*\) · 마지막 사용 12-06 09:30 · 오늘 사용 \d+\/12샷/m);
    assert.match(cli.stdout, /^unmet25\s+크레딧 모름\(—.*\) · 마지막 사용 12-06 10:00 · 오늘 사용 0\/12샷/m);
    assert.doesNotMatch(`${cli.stdout}${cli.stderr}`, /@example\.com|@gmail\.com/);
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

/* ── 가짜 ego-browser로 굽기 · 준비를 끝까지 돌리는 시험(Windows · Linux 모두 건너뜀 없이) ──
 * SYNK_FLOW_EGO_BROWSER에 .cjs를 주면 도구가 그 파일을 지금 node로 돌린다. Windows의 .cmd 래퍼는 shell 없이 spawn할 수 없어 쓰지 않는다.
 * FAKE_FLOW = { log, 경고: [접두], 받고: [접두], 잠: ms } — 접두는 「종류:계정:칸」(예: "clip:", "r01:", "up:77yuhbs") */
const 가짜브라우저 = `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const code = process.argv[4] || '';
if (/listTaskSpaces/.test(code)) { console.log('no space'); process.exit(0); }
const cfg = JSON.parse(process.env.FAKE_FLOW || '{}');
const 라운드 = fs.readFileSync(fileURLToPath(code.match(/import\\('([^']+)'\\)/)[1]), 'utf8');
const v4 = JSON.parse(라운드.match(/^globalThis\\.V4 = (.*);$/m)[1]);
const 종류 = (라운드.match(/\\/(clip|r01|up)\\.mjs/) || [])[1];
const t = Date.now();
fs.appendFileSync(cfg.log, JSON.stringify({ 종류, 계정: v4.account, id: v4.id || null, t }) + '\\n');
if (cfg.잠) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, cfg.잠);
const 걸림 = (목록) => (목록 || []).some((p) => (종류 + ':' + v4.account + ':' + (v4.id || '')).startsWith(p));
const out = (o) => console.log(JSON.stringify(o));
const 경고줄 = () => out({ step: '오류', e: '비정상적인 활동이 감지되었습니다' });
if (종류 === 'r01') {
  const f = path.join(v4.편, '영상칸', 'flow', 'results.json');
  const res = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  res._projects = { ...(res._projects || {}), [v4.proj]: 'proj-' + v4.account };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(res));
  out({ step: '새 프로젝트' });
  if (걸림(cfg.경고)) 경고줄();
  out({ step: '끝' });
} else if (종류 === 'up') {
  if (걸림(cfg.경고)) 경고줄();
  out({ step: '올리기 끝' });
  out({ step: '끝' });
} else if (종류 === 'clip') {
  if (걸림(cfg.경고)) {
    if (걸림(cfg.받고)) { out({ step: '생성 시작 누름' }); out({ step: '받음 ' + v4.id }); }
    경고줄();
    process.exit(1);
  }
  out({ step: '생성 시작 누름' });
  out({ step: '받음 ' + v4.id });
}
`;
const 계정넷 = ['77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25'];
const 샷글 = ['first shot', 'second shot', 'third shot'];

/** 샷 수 · 준비된 계정(프로젝트+그림) · 프로젝트만 있는 계정을 받아 편과 상태 칸, 가짜 브라우저를 만든다 */
function 굽기판({ 샷 = 1, 준비된 = 계정넷, 프로젝트만 = [] } = {}) {
  const ids = 샷글.slice(0, 샷).map((_, i) => `S${i + 1}`);
  const 계획 = Object.fromEntries(ids.map((id, i) => [id, 칸({ key: 샷글[i] })]));
  const { base, 편폴더 } = 편(계획, { 공통, 클립: ids.map((id, i) => ({ id, prompt: `Mongle waits, ${샷글[i]}.` })) });
  const res = { _projects: {} };
  for (const 계정 of [...준비된, ...프로젝트만]) {
    const k = 계정 === '77yuhbs' ? '' : `@${계정}`;
    res._projects[`omni${k}`] = `proj${k}`;
    if (준비된.includes(계정)) res[`_올림${k}`] = ['s1'];
  }
  fs.mkdirSync(path.join(편폴더, '영상칸', 'flow'), { recursive: true });
  fs.writeFileSync(path.join(편폴더, '영상칸', 'flow', 'results.json'), JSON.stringify(res));
  const 상태칸 = path.join(base, '상태');
  fs.mkdirSync(상태칸);
  fs.writeFileSync(path.join(상태칸, 'flow_메일.json'), JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }));
  const 가짜 = path.join(base, 'fake-ego-browser.cjs');
  fs.writeFileSync(가짜, 가짜브라우저, 'utf8');
  const log = path.join(base, '호출.log');
  const f = path.join(상태칸, 'flow_계정.json');
  const 돌려 = (args, cfg = {}, 더env = {}) => spawnSync(process.execPath, [TOOL, ...args, 편폴더], {
    encoding: 'utf8',
    env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f, SYNK_FLOW_EGO_BROWSER: 가짜, FAKE_FLOW: JSON.stringify({ log, ...cfg }), ...더env },
  });
  const 호출 = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const 기록 = () => (fs.existsSync(`${f}.jsonl`) ? fs.readFileSync(`${f}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const 경고적기 = (계정, 때) => fs.appendFileSync(`${f}.jsonl`, `${JSON.stringify({ 계정, 경고: 때 })}\n`);
  const 치우기 = () => fs.rmSync(base, { recursive: true, force: true });
  return { base, 편폴더, f, 돌려, 호출, 기록, 경고적기, 치우기 };
}
const 출력 = (r) => `${r.stdout}${r.stderr}`;

test('Flow 굽기 — 어느 계정이든 「비정상적인 활동」이 한 번 뜨면 다른 계정으로 넘기지 않고 남은 샷까지 바로 접는다(12-06 아스트라 · 모든 플랫폼)', () => {
  const 판 = 굽기판({ 샷: 2 });
  try {
    const r = 판.돌려(['굽기'], { 경고: ['clip:'] });
    assert.equal(r.status, 1, 출력(r));
    const 굽기호출 = 판.호출();
    assert.equal(굽기호출.length, 1, `한 번만 굽고 멈춰야 함:\n${r.stdout}`); // 계정 2로도 S2로도 넘기지 않는다
    assert.match(r.stdout, /S1 \S+ 「비정상적인 활동」 — 다른 계정으로 넘기지 않고 남은 샷까지 접음\(24시간 쉼\)/);
    assert.doesNotMatch(r.stdout, /^S2 →/m);
    // 경고는 그 계정 하나에만 한 번 기록된다
    assert.equal(판.기록().filter((x) => Number.isFinite(x.경고)).length, 1);
  } finally { 판.치우기(); }
});

test('Flow 준비 경고(GPT 6.2 P1-1 · Fable 5.2 P2-3) — r01에서 경고가 나면 프로젝트가 생겨도 그림을 올리지 않고 굽기 · 준비 모두 접는다', () => {
  // 굽기: unmet23은 프로젝트가 없어 r01부터 — 경고 줄과 함께 프로젝트가 생겨도 up · clip으로 가지 않는다(77yuhbs 프로젝트는 「준비」 관문용)
  const 판 = 굽기판({ 샷: 2, 준비된: [], 프로젝트만: ['77yuhbs'] });
  try {
    const r = 판.돌려(['굽기', '--계정', 'unmet23'], { 경고: ['r01:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판.호출().map((x) => `${x.종류}:${x.계정}`), ['r01:unmet23'], r.stdout);
    assert.match(r.stdout, /S1 unmet23 준비 중 「비정상적인 활동」 — 다른 계정으로 넘기지 않고 남은 샷까지 접음\(24시간 쉼\)/);
    const res = JSON.parse(fs.readFileSync(path.join(판.편폴더, '영상칸', 'flow', 'results.json'), 'utf8'));
    assert.ok(res._projects['omni@unmet23']); // 프로젝트는 생겼다
  } finally { 판.치우기(); }
  // 준비 명령도 같다
  const 판2 = 굽기판({ 준비된: [] });
  try {
    const r = 판2.돌려(['준비'], { 경고: ['r01:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판2.호출().map((x) => x.종류), ['r01']);
  } finally { 판2.치우기(); }
  // 프로젝트는 있고 그림 올리기(up)에서 경고가 나도 굽지 않고 접는다
  const 판3 = 굽기판({ 샷: 2, 준비된: [], 프로젝트만: 계정넷 });
  try {
    const r = 판3.돌려(['굽기'], { 경고: ['up:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판3.호출().map((x) => x.종류), ['up'], r.stdout);
    assert.match(r.stdout, /준비 중 「비정상적인 활동」/);
  } finally { 판3.치우기(); }
});

test('Flow 실행 단위 계정(Fable 5.2 P2-2) — 한 실행의 샷은 처음 고른 계정으로 이어 굽고, 생성 직전 시각을 사용때로 남긴다(GPT 6.2 P2-3)', () => {
  // 네 계정 모두 프로젝트만 있고 그림은 안 올렸다 — 샷마다 계정이 바뀌면 그림 올리기가 되풀이된다
  const 판 = 굽기판({ 샷: 3, 준비된: [], 프로젝트만: 계정넷 });
  try {
    const r = 판.돌려(['굽기'], { 잠: 30 });
    assert.equal(r.status, 0, 출력(r));
    const 호출 = 판.호출();
    const 굽기 = 호출.filter((x) => x.종류 === 'clip');
    assert.deepEqual(굽기.map((x) => x.id), ['S1', 'S2', 'S3']);
    assert.equal(new Set(굽기.map((x) => x.계정)).size, 1, r.stdout);
    // 그림 올리기도 그 계정 한 번뿐이다
    assert.deepEqual(호출.filter((x) => x.종류 !== 'clip').map((x) => `${x.종류}:${x.계정}`), [`up:${굽기[0].계정}`]);
    // 샷 기록의 사용때는 가짜 브라우저가 불린 때(생성 직전)보다 늦지 않다 — 끝난 뒤 시각이 아니다
    const 샷기록 = 판.기록().filter((x) => x.샷 === 1);
    assert.equal(샷기록.length, 3);
    샷기록.forEach((x, i) => {
      assert.equal(x.계정, 굽기[i].계정);
      assert.ok(x.사용때 <= 굽기[i].t, `${x.사용때} <= ${굽기[i].t}`);
    });
  } finally { 판.치우기(); }
});

test('Flow 일일 상한 · 기록 실패(GPT 6.2 P1-2) — 상태를 못 적어도 이번 실행 샷 수로 상한을 지키고 그때만 다음 계정으로 넘긴다', () => {
  const 판 = 굽기판({ 샷: 3 });
  const 기록파일 = `${판.f}.jsonl`;
  try {
    // 덧붙이기만 실패하게 만든다 — POSIX는 없는 칸을 가리키는 링크(root여도 막힌다), Windows는 읽기 전용 속성
    if (process.platform === 'win32') { fs.writeFileSync(기록파일, ''); fs.chmodSync(기록파일, 0o444); }
    else fs.symlinkSync(path.join(판.base, '없는칸', 'x.jsonl'), 기록파일);
    const r = 판.돌려(['굽기'], {}, { SYNK_FLOW_DAILY_CAP: '2' });
    assert.equal(r.status, 0, 출력(r));
    assert.match(r.stdout, /계정 상태 기록 실패 — 이번 실행 안의 샷 수로 일일 상한을 센다/);
    const 계정 = 판.호출().filter((x) => x.종류 === 'clip').map((x) => x.계정);
    assert.equal(계정.length, 3);
    assert.equal(계정[0], 계정[1]);
    assert.notEqual(계정[2], 계정[0], r.stdout);
    assert.match(r.stdout, new RegExp(`${계정[0]}에서 ${계정[2]}로 넘김 — .*${계정[0]} 오늘 2샷 — 일일 상한 2`));
  } finally {
    if (process.platform === 'win32' && fs.existsSync(기록파일)) fs.chmodSync(기록파일, 0o666);
    판.치우기();
  }
  // 기록이 되는 때도 상한(2)에 닿으면 그때만 넘긴다
  const 판2 = 굽기판({ 샷: 3 });
  try {
    const r = 판2.돌려(['굽기'], {}, { SYNK_FLOW_DAILY_CAP: '2' });
    assert.equal(r.status, 0, 출력(r));
    const 계정 = 판2.호출().filter((x) => x.종류 === 'clip').map((x) => x.계정);
    assert.equal(계정[0], 계정[1]);
    assert.notEqual(계정[2], 계정[0]);
  } finally { 판2.치우기(); }
});

test('Flow 경고 종료 코드(GPT 6.2 P2-1 · Fable 5.2 P3-1) — 그 샷을 받았어도 경고로 접으면 종료 1', () => {
  const 판 = 굽기판({ 샷: 2 });
  try {
    const r = 판.돌려(['굽기'], { 경고: ['clip:'], 받고: ['clip:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.doesNotMatch(r.stdout, /받지 못함/);
    assert.match(r.stdout, /S1 \S+ 「비정상적인 활동」/);
    assert.equal(판.호출().length, 1);
  } finally { 판.치우기(); }
});

test('Flow 준비 --계정(GPT 6.2 P2-2) — 고정 계정도 경고 쉼과 두 계정 보호를 지키고, 걸리지 않으면 그 계정으로 준비한다', () => {
  const 판 = 굽기판({ 준비된: [] });
  try {
    판.경고적기('77yuhbs', Date.now() - 3600_000);
    const r = 판.돌려(['준비', '--계정', '77yuhbs']);
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stdout, /77yuhbs 24시간 안에 「비정상적인 활동」 — 24시간 쉼/);
    assert.deepEqual(판.호출(), []);
  } finally { 판.치우기(); }
  const 판2 = 굽기판({ 준비된: [] });
  try {
    판2.경고적기('unmet23', Date.now() - 3600_000);
    판2.경고적기('yuhobuilds', Date.now() - 1800_000);
    const r = 판2.돌려(['준비', '--계정', '77yuhbs']);
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stdout, /두 계정 이상\(unmet23 · yuhobuilds\)/);
    assert.deepEqual(판2.호출(), []);
  } finally { 판2.치우기(); }
  const 판3 = 굽기판({ 준비된: [] });
  try {
    const r = 판3.돌려(['준비', '--계정', 'unmet23']);
    assert.equal(r.status, 0, 출력(r));
    assert.deepEqual(판3.호출().map((x) => `${x.종류}:${x.계정}`), ['r01:unmet23', 'up:unmet23']);
  } finally { 판3.치우기(); }
});

test('Flow 경고 로그(Fable 5.2 P3-3) — 앞선 경고가 48시간 안이면 실제 쉼 48시간을 찍는다', () => {
  const 판 = 굽기판({ 샷: 2 });
  try {
    판.경고적기('77yuhbs', Date.now() - 30 * 3600_000); // 24시간 쉼은 지났지만 48시간 창 안
    const r = 판.돌려(['굽기', '--계정', '77yuhbs'], { 경고: ['clip:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stdout, /S1 77yuhbs 「비정상적인 활동」 — 다른 계정으로 넘기지 않고 남은 샷까지 접음\(48시간 쉼\)/);
  } finally { 판.치우기(); }
});

test('Flow 실행 옵션 — 이번 실행 계정을 우선 잇고, 이번 실행 샷 수 · 이미 써 본 계정을 센다(단위)', () => {
  const t = (s) => Date.parse(`${s}+09:00`);
  const now = t('2026-12-06T12:00:00');
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const 상태 = {
    '77yuhbs': { 크레딧: 20000, 마지막사용때: t('2026-12-01T00:00:00') },
    unmet23: { 크레딧: 20000, 마지막사용때: t('2026-12-06T11:00:00') },
    yuhobuilds: { 크레딧: 20000, 마지막사용때: t('2026-12-02T00:00:00') },
    unmet25: { 크레딧: 20000, 마지막사용때: t('2026-12-03T00:00:00') },
  };
  assert.equal(계정고르기(12, now, 상태, null, 메일맵).계정, '77yuhbs');
  // 방금 쓴 unmet23이 이번 실행 계정이면 그대로 잇는다
  assert.equal(계정고르기(12, now, 상태, null, 메일맵, null, { 우선: 'unmet23' }).계정, 'unmet23');
  // 이번 실행 샷 수가 상한에 닿으면(디스크 기록이 0이어도) 다음 가장 오래 쉰 계정으로
  const 열둘 = Array.from({ length: 12 }, (_, i) => now - (i + 1) * 60_000);
  const r = 계정고르기(12, now, 상태, null, 메일맵, null, { 우선: 'unmet23', 샷수: new Map([['unmet23', 열둘]]) });
  assert.equal(r.계정, '77yuhbs');
  assert.match(r.까닭, /unmet23 오늘 12샷 — 일일 상한 12/);
  assert.equal(계정고르기(12, now, 상태, 'unmet23', 메일맵, null, { 샷수: new Map([['unmet23', 열둘]]) }).계정, null);
  // 어제(KST) 낸 이번 실행 샷은 오늘 상한에 넣지 않는다
  const 어제 = 열둘.map((x) => x - 24 * 3600_000);
  assert.equal(계정고르기(12, now, 상태, null, 메일맵, null, { 우선: 'unmet23', 샷수: new Map([['unmet23', 어제]]) }).계정, 'unmet23');
  // 디스크에 11샷이 있고 12번째 기록이 실패해 미기록 1샷이 쌓이면 합계 12샷으로 차단한다(GPT 6.2 r2 P1)
  const 열하나상태 = { ...상태, unmet23: { ...상태.unmet23, 오늘사용: 11 } };
  const r미기록 = 계정고르기(12, now, 열하나상태, null, 메일맵, null, { 우선: 'unmet23', 미기록샷수: new Map([['unmet23', [now - 10_000]]]) });
  assert.equal(r미기록.계정, '77yuhbs');
  assert.match(r미기록.까닭, /unmet23 오늘 12샷 — 일일 상한 12/);
  // 크레딧 바닥이면 우선 계정도 넘긴다 · 이번 샷에서 써 본 계정은 건너뛴다
  assert.equal(계정고르기(12, now, { ...상태, unmet23: { ...상태.unmet23, 크레딧: 305, 크레딧때: now } }, null, 메일맵, null, { 우선: 'unmet23' }).계정, '77yuhbs');
  assert.equal(계정고르기(12, now, 상태, null, 메일맵, null, { 건너뜀: ['77yuhbs'] }).계정, 'yuhobuilds');
});

test('Flow 자정 경계(GPT 6.2 P2-3) — 상태적기의 사용때 옵션으로 23:59에 시작한 샷은 그날 상한에만 든다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우자정-'));
  const f = path.join(base, 'flow_계정.json');
  const prev = process.env.SYNK_FLOW_ACCOUNTS;
  process.env.SYNK_FLOW_ACCOUNTS = f;
  const t = (s) => Date.parse(`${s}+09:00`);
  try {
    assert.equal(상태적기('77yuhbs', [{ step: '생성 시작 누름' }, { step: '받음 S1' }], t('2026-12-07T00:02:00'), { 사용때: t('2026-12-06T23:59:00'), 샷: 1 }), true);
    const 줄 = JSON.parse(fs.readFileSync(`${f}.jsonl`, 'utf8').trim());
    assert.equal(줄.사용때, t('2026-12-06T23:59:00'));
    assert.equal(상태읽기상세(t('2026-12-07T00:30:00')).값['77yuhbs'].오늘사용, 0);
    assert.equal(상태읽기상세(t('2026-12-06T23:59:30')).값['77yuhbs'].오늘사용, 1);
    // 옵션 없이 끝난 시각으로 적으면 다음 날로 센다(옛 동작 — 비교용)
    assert.equal(상태적기('unmet23', [{ step: '받음 S1' }], t('2026-12-07T00:02:00')), true);
    assert.equal(상태읽기상세(t('2026-12-07T00:30:00')).값.unmet23.오늘사용, 1);
    // 샷: 0이면 받음 줄이 있어도 샷으로 세지 않는다
    assert.equal(상태적기('77yuhbs', [{ step: '받음 S2' }], t('2026-12-07T01:00:00'), { 사용때: t('2026-12-07T00:59:00'), 샷: 0 }), true);
    assert.equal(상태읽기상세(t('2026-12-07T02:00:00')).값['77yuhbs'].오늘사용, 0);
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('Flow 메일 교체(GPT 6.2 P2-4) — 옛 메일로 남긴 마지막 사용 · 오늘 샷은 새 메일 계정을 막지 않는다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우메일교체-'));
  const f = path.join(base, 'flow_계정.json');
  const mf = path.join(base, 'flow_메일.json');
  const prev = process.env.SYNK_FLOW_ACCOUNTS;
  process.env.SYNK_FLOW_ACCOUNTS = f;
  const now = Date.now();
  try {
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }), 'utf8');
    for (let i = 0; i < 12; i += 1) assert.equal(상태적기('unmet25', [{ step: '받음 S1' }], now - (i + 1) * 10), true);
    let a = 상태읽기상세(now).값.unmet25;
    assert.equal(a.오늘사용, 12);
    assert.ok(Number.isFinite(a.마지막사용때));
    assert.equal(계정고르기(12, now, undefined, 'unmet25').계정, null);
    // 메일을 바꾸면 옛 사용 기록이 섞이지 않는다
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: 'unmet25-new@example.com' }), 'utf8');
    a = 상태읽기상세(now).값.unmet25;
    assert.equal(a.오늘사용, 0);
    assert.equal(a.마지막사용때, undefined);
    assert.equal(계정고르기(12, now, undefined, 'unmet25').계정, 'unmet25');
    // flow_계정.json 기본 칸의 옛 사용 기록도 해시가 다르면 지운다
    fs.writeFileSync(f, JSON.stringify({ unmet25: { 마지막사용때: now - 5, 사용: [now - 5], 메일해시: 메일해시(TEST_MAIL4) } }), 'utf8');
    a = 상태읽기상세(now).값.unmet25;
    assert.equal(a.마지막사용때, undefined);
    assert.equal(a.오늘사용, 0);
    // 원래 메일로 돌리면 다시 보인다
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }), 'utf8');
    assert.equal(상태읽기상세(now).값.unmet25.오늘사용, 13);
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('Flow 경고만 남은 계정 · 48시간 경계(Fable 5.2 P3-2 · GPT 6.2 P3-1) — 경고 시각이 마지막 사용이 되고, 꼭 48시간 사이 두 경고도 48시간 쉰다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우경고만-'));
  const f = path.join(base, 'flow_계정.json');
  const prev = process.env.SYNK_FLOW_ACCOUNTS;
  process.env.SYNK_FLOW_ACCOUNTS = f;
  const now = Date.now();
  const 시 = 3600_000;
  try {
    fs.writeFileSync(path.join(base, 'flow_메일.json'), JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }), 'utf8');
    assert.equal(상태적기('77yuhbs', [{ step: '받음 S1' }], now - 50 * 시), true);
    assert.equal(상태적기('unmet23', [{ step: '받음 S1' }], now - 49 * 시), true);
    assert.equal(상태적기('yuhobuilds', [{ step: '받음 S1' }], now - 48 * 시), true);
    assert.equal(상태적기('unmet25', [{ step: '오류', e: '비정상적인 활동' }], now - 30 * 시), true);
    const 상태 = 상태읽기상세(now).값;
    assert.equal(상태.unmet25.마지막사용때, now - 30 * 시);
    // 경고 쉼(24시간)은 지났어도 미사용(0)으로 맨 먼저 골리지 않고, 가장 오래 쉰 77yuhbs가 먼저다
    assert.equal(계정고르기(12, now).계정, '77yuhbs');
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
  const t0 = Date.parse('2026-11-20T10:00:00+09:00');
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const 경계 = { '77yuhbs': { 크레딧: 25050, 경고: [t0, t0 + 48 * 시] } };
  const r = 계정고르기(24, t0 + 73 * 시, 경계, '77yuhbs', 메일맵);
  assert.equal(r.계정, null);
  assert.match(r.까닭, /48시간 안에 「비정상적인 활동」 두 번 — 마지막 경고부터 48시간 쉼/);
  assert.equal(계정고르기(24, t0 + 96 * 시, 경계, '77yuhbs', 메일맵).계정, '77yuhbs');
  // 48시간을 1밀리초라도 넘긴 두 경고는 24시간 쉼만
  assert.equal(계정고르기(24, t0 + 73 * 시, { '77yuhbs': { 크레딧: 25050, 경고: [t0, t0 + 48 * 시 + 1] } }, '77yuhbs', 메일맵).계정, '77yuhbs');
});

test('12-07 이후 LAB 편 — 배우는 말 최소 초 2.0초 · 자연스러운 1회 음성 통과, speed 감속 · tempo 0.8 미만 차단은 유지', () => {
  const 한회말 = { 말: '잠깐만', 한글: '잠깐만!', 읽기: 'жамкканман', 뜻: 'Түр хүлээ!', 초: 2.2, 칸: ['S1'], 음성: ['m1'] };
  const 통과 = 배움편([한회말], '20261207');
  const 감속 = 배움편([한회말], '20261207');
  const 빈음성 = 배움편([{ ...한회말, 초: 1.8, 음성: [] }], '20261207');
  try {
    fs.mkdirSync(path.join(통과.편폴더, 'remotion', 'public', 'vo'), { recursive: true });
    fs.writeFileSync(path.join(통과.편폴더, 'remotion', 'public', 'vo', 'vo.json'), JSON.stringify({ lines: [{ id: 'm1', text: '잠깐만!', dur: 0.6 }] }));
    줄기록(path.join(통과.편폴더, 'remotion', 'public', 'vo'), 'm1', 0.95, 1);
    assert.deepEqual(점검(통과.편폴더).문제, []);

    fs.mkdirSync(path.join(감속.편폴더, 'remotion', 'public', 'vo'), { recursive: true });
    fs.writeFileSync(path.join(감속.편폴더, 'remotion', 'public', 'vo', 'vo.json'), JSON.stringify({ lines: [{ id: 'm1', text: '잠깐만!', dur: 0.9 }] }));
    줄기록(path.join(감속.편폴더, 'remotion', 'public', 'vo'), 'm1', 0.75, 0.7);
    const 감속문제 = 점검(감속.편폴더).문제.join('\n');
    assert.match(감속문제, /ffmpeg atempo 감속\(speed 0\.7\)/);
    assert.match(감속문제, /Typecast tempo가 0\.75/);

    const 빈문제 = 점검(빈음성.편폴더).문제.join('\n');
    assert.match(빈문제, /칸이 2초 넘어야 함\(지금 1\.8\)/);
    assert.match(빈문제, /음성에 목소리 줄을 하나 이상 적음/);
  } finally {
    for (const x of [통과, 감속, 빈음성]) fs.rmSync(x.base, { recursive: true, force: true });
  }
});
