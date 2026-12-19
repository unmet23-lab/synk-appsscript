'use strict';
// 플로우영상(tools/플로우영상.js) 점검 — LAB 편 전체 영상의 샷 계획 · 지시문 · 시작 그림을 굽기 전에 본다(브라우저 · 크레딧 없음).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { pathToFileURL } = require('node:url');
const {
  점검, jpg크기, 계정고르기, 다음다시참, 계정메일, 메일해시, 상태읽기상세, 상태적기,
  판기록찾기, 사케대상파싱, 업스케일계정검사, pick4kMenuItem, isValid4kDims, hasUpscaleErrorText,
  미과금확정, 제출흔적있음, 세션재부팅, 공간잡기, 공간놓기,
} = require('../tools/플로우영상.js');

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

test('칸에 ratio "16:9"를 적으면 가로 시작 그림을 받고 세로 그림을 걸며, 정하지 않은 비율 값은 걸린다(12-15 가면 토론 장면판)', () => {
  const { base, 편폴더 } = 편({ S1: 칸({ start: 'wide', ratio: '16:9' }), S2: 칸({ start: 's1', ratio: '16:9', key: 'tall shot' }), S3: 칸({ start: 'wide', ratio: '4:3', key: 'odd shot' }) },
    { 공통, 클립: [{ id: 'S1', prompt: 'Mongle jumps up in shock.' }, { id: 'S2', prompt: 'A tall shot.' }, { id: 'S3', prompt: 'An odd shot.' }] }, { s1: [1080, 1920], wide: [1920, 1080] });
  try {
    const r = 점검(편폴더).문제.join('\n');
    assert.doesNotMatch(r, /S1: 시작 그림이/);
    assert.match(r, /S2: 시작 그림이 16:9이 아님\(1080x1920\)/);
    assert.match(r, /S3: ratio는 "9:16"이나 "16:9"\(지금 4:3\)/);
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
  const 없음 = 편({ S1: 칸() }, { 공통: 'MONGLE is the coral-pink felt blob with two bead eyes.', 클립: 글().클립 });
  try {
    // 12-09 정본(「no nose and no mouth, ever, even when its feeling changes」)은 문제 · 알림 모두 없다
    assert.match(공통, /no nose and no mouth, ever, even when its feeling changes/);
    const 정본 = 점검(편폴더);
    assert.deepEqual(정본.문제, []);
    assert.deepEqual(정본.알림, []);
    const r = 점검(옛.편폴더);
    assert.deepEqual(r.문제, []);
    assert.match(r.알림.join('\n'), /S1: 옛 입 허용 글/);
    // 코 · 입 없음 글이 아예 빠진 글은 여전히 문제로 걸린다
    assert.match(점검(없음.편폴더).문제.join('\n'), /S1: 지시문에 몽글의 기본 얼굴\(코 · 입 없음\) 글이 없음/);
  } finally { for (const x of [{ base }, 옛, 없음]) fs.rmSync(x.base, { recursive: true, force: true }); }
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

test('Flow 계정 고르기 — 이번 실행 경고 · 바닥 · 로컬 메일 미설정을 빼고 먼저 다시 차는 계정부터(unmet25 메일 미설정 때 77yuhbs · unmet23 · yuhobuilds)', () => {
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
  // 12-10 유호님: 기록된 경고는 이력일 뿐, 한 번이든 같은 날 두 번이든 쉬지 않고 바로 쓴다(24 · 48시간 쉼 폐지)
  const r = 계정고르기(24, now, 경고둘, null, 메일맵);
  assert.equal(r.계정, '77yuhbs');
  assert.doesNotMatch(r.까닭, /비정상적인 활동|쉼|보호/);
  const 한번 = { ...셋다, '77yuhbs': { ...셋다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] } };
  assert.equal(계정고르기(24, now, 한번, null, 메일맵).계정, '77yuhbs');
  assert.equal(계정고르기(24, now, 한번, '77yuhbs', 메일맵).계정, '77yuhbs');
  assert.equal(계정고르기(24, now, 한번, 'unmet23', 메일맵).계정, 'unmet23');
  assert.equal(계정고르기(24, now, 한번, 'yuhobuilds', 메일맵).계정, 'yuhobuilds');
  // 로컬 메일 미설정 · 상태 파일 속 옛 메일 무시(GA4) · 잘못된 메일 · 기본 계정과 중복된 메일은 모두 제외한다(GPT GA1)
  const rNoMail = 계정고르기(24, now, { ...한번, yuhobuilds: { 메일: TEST_MAIL, 크레딧: 25050, 크레딧때: now } }, null, {}, new Set(['77yuhbs']));
  assert.equal(rNoMail.계정, 'unmet23');
  assert.match(rNoMail.까닭, /yuhobuilds 로컬 메일 미설정/);
  assert.equal(계정고르기(24, now, 한번, 'yuhobuilds', {}).계정, null);
  assert.equal(계정고르기(24, now, 한번, 'yuhobuilds', { yuhobuilds: 'not-an-email' }).계정, null);
  const rDup = 계정고르기(24, now, 한번, 'yuhobuilds', { yuhobuilds: '77yuhbs@gmail.com' });
  assert.equal(rDup.계정, null);
  assert.match(rDup.까닭, /중복/);
  assert.equal(계정메일('unknown', { unknown: TEST_MAIL }), null);
  // 이번 실행에서 경고가 난 계정(메모리 제외 목록)만 빼고 다음 정상 계정을 고른다(12-10 유호님)
  const rExcl = 계정고르기(24, now, 셋다, null, 메일맵, new Set(['77yuhbs']));
  assert.equal(rExcl.계정, 'yuhobuilds');
  assert.match(rExcl.까닭, /77yuhbs 이번 실행에서 「비정상적인 활동」 — 세션 재부팅 후 건너뜀/);
  assert.equal(계정고르기(24, now, 셋다, '77yuhbs', 메일맵, new Set(['77yuhbs'])).계정, null);
  assert.equal(계정고르기(24, now, 셋다, 'unmet23', 메일맵, new Set(['77yuhbs'])).계정, 'unmet23');
  assert.equal(계정고르기(24, now, 셋다, null, 메일맵, new Set(['77yuhbs', 'yuhobuilds'])).계정, 'unmet23');
  assert.equal(계정고르기(24, now, 셋다, null, 메일맵, new Set(['77yuhbs', 'yuhobuilds', 'unmet23'])).계정, null);
  assert.equal(계정고르기(24, now, 셋다, null, 메일맵, new Set()).계정, '77yuhbs');
  // 24시간 안에 두 계정이 경고 났어도 전체를 막지 않는다
  const 두계정최근경고 = {
    ...셋다,
    '77yuhbs': { ...셋다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] },
    yuhobuilds: { ...셋다.yuhobuilds, 경고: [t('2026-11-26T07:10:00')] },
  };
  assert.equal(계정고르기(24, now, 두계정최근경고, null, 메일맵).계정, '77yuhbs');
  for (const x of ['77yuhbs', 'yuhobuilds', 'unmet23']) assert.equal(계정고르기(24, now, 두계정최근경고, x, 메일맵).계정, x);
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
  // unmet29는 매월 10일 00:30 KST(= 9일 15:30 UTC)에 다시 찬다
  assert.equal(new Date(다음다시참('unmet29', t('2026-12-10T00:29:00'))).toISOString(), '2026-12-09T15:30:00.000Z');
  assert.equal(new Date(다음다시참('unmet29', t('2026-12-10T00:31:00'))).toISOString(), '2027-01-09T15:30:00.000Z');
});

test('계정 명령은 상태 파일을 읽어 여섯 계정과 지금 고를 계정을 보인다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우계정-'));
  const f = path.join(base, 'flow_계정.json');
  const mf = path.join(base, 'flow_메일.json');
  const now = Date.now();
  const TEST_MAIL5 = '77unmet@example.com';
  const TEST_MAIL6 = 'unmet29@example.com';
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
    assert.match(r.stdout, /^77unmet\s+크레딧 모름.*로컬 메일 미설정/m);
    assert.match(r.stdout, /^unmet29\s+크레딧 모름.*로컬 메일 미설정/m);
    assert.match(r.stdout, /지금 고를 계정: unmet23/);
    fs.writeFileSync(mf, JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4, '77unmet': TEST_MAIL5, unmet29: TEST_MAIL6 }));
    fs.writeFileSync(f, JSON.stringify({
      '77yuhbs': { 크레딧: 100, 크레딧때: now },
      unmet23: { 크레딧: 100, 크레딧때: now },
      yuhobuilds: { 크레딧: 25050, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL) },
      unmet25: { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL4) },
      '77unmet': { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL5) },
      unmet29: { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL6) },
    }));
    const r2 = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(r2.status, 0);
    assert.doesNotMatch(r2.stdout, /메일 미설정/);
    assert.doesNotMatch(r2.stdout, /@example\.com/);
    assert.match(r2.stdout, /^yuhobuilds\s+크레딧 25050/m);
    assert.match(r2.stdout, /^unmet25\s+크레딧 100/m);
    assert.match(r2.stdout, /^77unmet\s+크레딧 100/m);
    assert.match(r2.stdout, /^unmet29\s+크레딧 100/m);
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
    fs.writeFileSync(f, `\uFEFF${JSON.stringify({ unmet25: { 자동제외: true }, yuhobuilds: { 크레딧: 25050, 크레딧때: 1000, 메일해시: 메일해시(TEST_MAIL) } })}`, 'utf8');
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
    assert.equal(replayed.값.unmet25.자동제외, true, '자동 제외 설정은 사용 기록을 재생해도 그대로 남는다');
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

test('Flow 4계정(unmet25) — 초기화 순서 · 경계 · 이번 실행 경고 계정만 제외', () => {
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

  const 이전후 = 바닥({ ...넷다, unmet25: { ...넷다.unmet25, 자동제외: true } }, '77yuhbs', 'yuhobuilds');
  assert.equal(계정고르기(24, now, 이전후, null, 메일맵).계정, 'unmet23');
  assert.equal(계정고르기(24, now, 이전후, 'unmet25', 메일맵).계정, 'unmet25');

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

  // 4. 24시간 안에 두 계정(77yuhbs · yuhobuilds) 경고 이력이 있어도 네 계정을 모두 그대로 쓴다(12-10 유호님)
  const 두계정경고 = {
    ...넷다,
    '77yuhbs': { ...넷다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] },
    yuhobuilds: { ...넷다.yuhobuilds, 경고: [t('2026-11-26T07:10:00')] },
  };
  assert.equal(계정고르기(24, now, 두계정경고, null, 메일맵).계정, '77yuhbs');
  for (const 고정 of ['77yuhbs', 'yuhobuilds', 'unmet25', 'unmet23']) assert.equal(계정고르기(24, now, 두계정경고, 고정, 메일맵).계정, 고정);
  // 이번 실행에서 경고 난 계정만 빼고 다음 계정으로 넘어간다
  assert.equal(계정고르기(24, now, 두계정경고, null, 메일맵, new Set(['77yuhbs'])).계정, 'yuhobuilds');
  assert.equal(계정고르기(24, now, 두계정경고, null, 메일맵, new Set(['77yuhbs', 'yuhobuilds'])).계정, 'unmet25');
  assert.equal(계정고르기(24, now, 두계정경고, 'unmet25', 메일맵, new Set(['yuhobuilds'])).계정, 'unmet25');
  // 제외해도 바닥은 그대로 지킨다
  assert.equal(계정고르기(24, now, 바닥(두계정경고, 'yuhobuilds', 'unmet25'), null, 메일맵, new Set(['77yuhbs'])).계정, 'unmet23');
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
    assert.deepEqual(parsed.names, ['77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25', '77unmet', 'unmet29']);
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

test('Flow 6계정(unmet25 · 77unmet · unmet29) — 계정 명령은 여섯 계정을 보이고 메일 원문을 내지 않는다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우계정4-'));
  const f = path.join(base, 'flow_계정.json');
  const now = Date.now();
  const TEST_MAIL5 = '77unmet@example.com';
  const TEST_MAIL6 = 'unmet29@example.com';
  fs.writeFileSync(path.join(base, 'flow_메일.json'), JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4, '77unmet': TEST_MAIL5, unmet29: TEST_MAIL6 }));
  fs.writeFileSync(f, JSON.stringify({
    '77yuhbs': { 크레딧: 100, 크레딧때: now },
    unmet23: { 크레딧: 100, 크레딧때: now },
    yuhobuilds: { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL) },
    unmet25: { 크레딧: 25050, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL4) },
    '77unmet': { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL5) },
    unmet29: { 크레딧: 100, 크레딧때: now, 메일해시: 메일해시(TEST_MAIL6) },
  }));
  try {
    const r = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(r.status, 0, r.stderr);
    for (const 이름 of ['77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25', '77unmet', 'unmet29']) assert.match(r.stdout, new RegExp(`^${이름}\\s+크레딧`, 'm'));
    assert.match(r.stdout, /^unmet25\s+크레딧 25050/m);
    assert.match(r.stdout, /지금 고를 계정: unmet25/);
    assert.doesNotMatch(r.stdout, /메일 미설정/);
    assert.doesNotMatch(`${r.stdout}${r.stderr}`, /@example\.com/);
    // --계정 unmet25 · 77unmet · unmet29는 받아들이고, 모르는 계정은 거절한다
    const okArg = spawnSync(process.execPath, [TOOL, '점검', base, '--계정', 'unmet29'], { encoding: 'utf8' });
    assert.doesNotMatch(okArg.stderr, /--계정은/);
    assert.match(okArg.stderr, /편 폴더가 아님/);
    const badArg = spawnSync(process.execPath, [TOOL, '점검', base, '--계정', 'unmet27'], { encoding: 'utf8' });
    assert.equal(badArg.status, 2);
    assert.match(badArg.stderr, /unmet29/);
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

test('Flow 경고 이력(12-10 유호님) — 한 번 · 거듭 · 여러 계정 경고가 있어도 24 · 48시간 쉼이나 전체 잠금 없이 바로 고른다', () => {
  const now = Date.parse('2026-11-27T10:00:00+09:00');
  const 분 = 60_000, 시 = 3600_000;
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const ok = (값) => ({ ok: true, 값 });
  const 넉넉 = { 크레딧: 25050, 크레딧때: now - 48 * 시 };
  for (const 경고 of [[now], [now - 분], [now - 23 * 시], [now - 2 * 분, now - 분], [now - 35 * 시, now - 시], [now - 48 * 시, now - 분]]) {
    const 하나 = { '77yuhbs': { ...넉넉, 경고 }, unmet23: 넉넉, yuhobuilds: 넉넉, unmet25: 넉넉 };
    const 모두 = Object.fromEntries(계정넷.map((x) => [x, { ...넉넉, 경고 }]));
    for (const 상태 of [하나, 모두]) {
      assert.ok(계정고르기(24, now, 상태, null, 메일맵).계정);
      for (const x of 계정넷) {
        assert.deepEqual(계정고르기(24, now, 상태, x, 메일맵), { 계정: x, 까닭: '' });
        assert.deepEqual(업스케일계정검사(x, now, ok(상태), ok(메일맵)), { ok: true, 까닭: null });
      }
    }
  }
});

test('Flow 분산(12-06 교차 검수) — 쓸 수 있는 계정 가운데 가장 오래 쉰 계정(한 번도 안 쓴 unmet25 먼저), 같으면 먼저 다시 차는 계정', () => {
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
  // 이번 실행에서 경고가 난 계정은 오래 쉬었어도 고르지 않는다
  assert.equal(계정고르기(24, now, 실제, null, 메일맵, new Set(['unmet25'])).계정, 'yuhobuilds');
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
 * FAKE_FLOW = { log, 공간log, 경고: [접두], 받고: [접두], 실패: [접두], 중복: [접두], 잠: ms } — 접두는 「종류:계정:칸」(예: "clip:", "r01:", "up:77yuhbs")
 * 공간log를 주면 공간 닫기(listTaskSpaces) 호출과 닫으려는 공간 이름을 그 파일에 따로 남긴다(호출 log의 기존 셈은 그대로)
 * 닫기실패: true면 공간 닫기가 종료 1로 끝난다. 닫기stderr: 'closed' | 'no space'면 실제 ego-browser처럼 stdout은 비우고 stderr로만 결과를 내고 종료 0.
 * 제출뒤경고: [접두]는 clip이 생성 시작을 누른 뒤 판 결과 없이 경고로 멈추고(모호 — 과금됐을 수 있음),
 * 전판실패경고: [접두]는 실제 Flow처럼 판 결과(모든 판 실패) · 받을 판 없음 · 끝(모든 판 실패)을 내고 종료 0(확정 미과금) */
const 가짜브라우저 = `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const code = process.argv[4] || '';
const cfg = JSON.parse(process.env.FAKE_FLOW || '{}');
if (/listTaskSpaces/.test(code)) {
  if (cfg.공간log) fs.appendFileSync(cfg.공간log, JSON.stringify({ 종류: '공간닫기', 이름: (code.match(/x\\.name==="([^"]+)"/) || [])[1] || null, t: Date.now() }) + '\\n');
  if (cfg.닫기실패) { console.error('Error: listTaskSpaces failed'); process.exit(1); }
  if (cfg.닫기stderr) { process.stderr.write(cfg.닫기stderr === 'closed' ? 'closed 1\\r\\n' : 'no space\\r\\n'); process.exit(0); }
  console.log('no space');
  process.exit(0);
}
const 라운드 = fs.readFileSync(fileURLToPath(code.match(/import\\('([^']+)'\\)/)[1]), 'utf8');
const v4 = JSON.parse(라운드.match(/^globalThis\\.V4 = (.*);$/m)[1]);
const 종류 = (라운드.match(/\\/(clip|r01|up|up4k)\\.mjs/) || [])[1];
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
  if (걸림(cfg.제출뒤경고)) { out({ step: '생성 시작 누름' }); 경고줄(); process.exit(1); }
  // 진짜 clip.mjs처럼 누르기 직전 디스크 흔적(submit.lock · submittedMs)만 남기고, stdout에는 「생성 시작 누름」 없이 경고만 낸다(줄 빠짐 흉내)
  if (걸림(cfg.흔적잠금경고) || 걸림(cfg.흔적기록경고)) {
    const flow = path.join(v4.편, '영상칸', 'flow');
    if (걸림(cfg.흔적잠금경고)) fs.writeFileSync(path.join(flow, v4.run + '.submit.lock'), '');
    else {
      const f = path.join(flow, 'results.json');
      const res = JSON.parse(fs.readFileSync(f, 'utf8'));
      res[v4.run] = { ...(res[v4.run] || {}), id: v4.id, submittedMs: Date.now() };
      fs.writeFileSync(f, JSON.stringify(res));
    }
    경고줄();
    process.exit(1);
  }
  if (걸림(cfg.전판실패경고)) {
    const fails = ['비정상적인 활동이 감지되었습니다'];
    out({ step: '생성 시작 누름' });
    out({ step: '판 결과 ' + v4.run, titles: [], failTitles: 1, fails, videos: 0 });
    out({ step: '받을 판 없음 ' + v4.run, fails });
    out({ step: '끝', run: v4.run, stop: '모든 판 실패 ' + v4.run });
    process.exit(0);
  }
  if (걸림(cfg.경고)) {
    if (걸림(cfg.받고)) { out({ step: '생성 시작 누름' }); out({ step: '받음 ' + v4.id }); }
    경고줄();
    process.exit(1);
  }
  out({ step: '생성 시작 누름' });
  out({ step: '받음 ' + v4.id });
} else if (종류 === 'up4k') {
  // 가짜 4K: 라운드 중복 · 경고 · 실패를 흉내 내거나, 시험이 ffmpeg로 만든 mp4(2160×3840 또는 720×1280)를 destPath로 복사한다.
  // 중복은 진짜 up4k처럼 공간을 열지 않고 한 줄만 낸다. 실패는 _4k.mp4를 남기지 않는다
  if (걸림(cfg.중복)) { out({ step: '중복 — 그만둠' }); process.exit(0); }
  out({ step: '작업 공간 엶', space: 'fake' });
  if (걸림(cfg.경고)) { 경고줄(); out({ step: '끝', stop: '비정상적인 활동' }); process.exit(1); }
  if (걸림(cfg.실패)) { out({ step: '오류', e: '멈춤 — 4K 업스케일 항목이 없음' }); out({ step: '끝', stop: '실패' }); process.exit(1); }
  if (cfg.가짜4k원본) fs.copyFileSync(cfg.가짜4k원본, v4.destPath);
  if (cfg.크레딧뒤 != null) out({ step: '크레딧 업스케일 끝 ' + v4.id + '_' + v4.판, credits: cfg.크레딧뒤, account: v4.account, emailOk: true, email: v4.account === '77yuhbs' ? '77yuhbs@gmail.com' : v4.account === 'unmet23' ? 'unmet23@gmail.com' : null });
  out({ step: '4K 받음 ' + v4.id + '_' + v4.판, dest: v4.destPath });
  out({ step: '끝' });
}
`;
const 계정넷 = ['77yuhbs', 'unmet23', 'yuhobuilds', 'unmet25'];
/** 그 편의 ego 작업 공간 이름(lib.mjs SPACE와 같은 셈) */
const 공간이름 = (편폴더) => `flowvid-${require('node:crypto').createHash('sha1').update(path.resolve(편폴더).split(path.sep).join('/')).digest('hex').slice(0, 10)}`;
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
  const 공간log = path.join(base, '공간.log');
  const f = path.join(상태칸, 'flow_계정.json');
  const 돌려 = (args, cfg = {}, 더env = {}) => spawnSync(process.execPath, [TOOL, ...args, 편폴더], {
    encoding: 'utf8',
    env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f, SYNK_FLOW_EGO_BROWSER: 가짜, FAKE_FLOW: JSON.stringify({ log, 공간log, ...cfg }), ...더env },
  });
  const 줄들 = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const 호출 = () => 줄들(log);
  const 공간닫음 = () => 줄들(공간log);
  const 기록 = () => 줄들(`${f}.jsonl`);
  const 경고적기 = (계정, 때) => fs.appendFileSync(`${f}.jsonl`, `${JSON.stringify({ 계정, 경고: 때 })}\n`);
  const 치우기 = () => fs.rmSync(base, { recursive: true, force: true });
  return { base, 편폴더, f, 돌려, 호출, 공간닫음, 기록, 경고적기, 치우기 };
}
const 출력 = (r) => `${r.stdout}${r.stderr}`;

const 경고계정들 = (판) => 판.기록().filter((x) => Number.isFinite(x.경고)).map((x) => x.계정);
const 흐름 = (판) => 판.호출().map((x) => `${x.종류}:${x.계정}${x.id ? `:${x.id}` : ''}`);

test('Flow 굽기(12-10 유호님) — 계정 A에서 「비정상적인 활동」이 뜨면 이 편 공간만 닫아 재부팅하고, 그 샷과 남은 샷을 계정 B로 이어 구워 종료 0', () => {
  const 판 = 굽기판({ 샷: 3 });
  try {
    const A = 계정고르기(12, Date.now(), {}, null, { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }).계정;
    // S2에서 A가 경고 — S1은 A로 이미 받았다
    const r = 판.돌려(['굽기'], { 경고: [`clip:${A}:S2`] });
    assert.equal(r.status, 0, 출력(r));
    const 호출 = 판.호출();
    const B = 호출[2].계정;
    assert.notEqual(B, A);
    assert.deepEqual(흐름(판), [`clip:${A}:S1`, `clip:${A}:S2`, `clip:${B}:S2`, `clip:${B}:S3`], r.stdout);
    assert.match(r.stdout, new RegExp(`S2 ${A} 「비정상적인 활동」 — 해당 Flow ego 세션 재부팅 후 다음 정상 계정으로 전환`));
    assert.doesNotMatch(r.stdout, /받지 못함/);
    // 경고 직후(B로 다시 굽기 전) 한 번 재부팅하고, 실행 끝에 한 번 닫는다. 둘 다 이 편의 공간 이름만 쓴다
    const 닫음 = 판.공간닫음();
    assert.deepEqual(닫음.map((x) => x.이름), [공간이름(판.편폴더), 공간이름(판.편폴더)]);
    assert.ok(호출[1].t <= 닫음[0].t && 닫음[0].t <= 호출[2].t, '재부팅은 A의 경고와 B의 다시 굽기 사이');
    assert.ok(닫음[1].t >= 호출[3].t);
    assert.deepEqual(경고계정들(판), [A]);
    // 경고 시각은 「계정」에 이력으로 남는다
    const 보기 = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: 판.f } });
    assert.match(보기.stdout, new RegExp(`^${A} .*경고 \\d\\d-\\d\\d \\d\\d:\\d\\d`, 'm'));
    assert.doesNotMatch(보기.stdout, /시간 쉼|보호를 위해/);
  } finally { 판.치우기(); }
});

test('Flow 굽기(12-10 유호님) — 준비(r01 · up)에서 계정 A가 경고 나면 더 올리지 않고 재부팅한 뒤 계정 B로 준비부터 이어 끝까지 굽는다', () => {
  // up: 네 계정 모두 프로젝트만 있다. A의 그림 올리기에서 경고
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const A = 계정고르기(12, Date.now(), {}, null, 메일맵).계정;
  const B = 계정고르기(12, Date.now(), {}, null, 메일맵, new Set([A])).계정;
  for (const 단계 of ['up', 'r01']) {
    // r01: A의 프로젝트가 없어 만들기부터(B 프로젝트는 「준비」 관문용)
    const 판 = 굽기판({ 샷: 2, 준비된: [], 프로젝트만: 단계 === 'up' ? 계정넷 : 계정넷.filter((x) => x !== A) });
    try {
      const r = 판.돌려(['굽기'], { 경고: [`${단계}:${A}`] });
      assert.equal(r.status, 0, 출력(r));
      assert.deepEqual(흐름(판), [`${단계}:${A}`, `up:${B}`, `clip:${B}:S1`, `clip:${B}:S2`], r.stdout);
      assert.match(r.stdout, new RegExp(`S1 ${A} 준비 중 「비정상적인 활동」 — 다음 정상 계정으로 전환`));
      assert.equal(r.stdout.split('해당 Flow ego 세션 재부팅').length - 1, 1, '재부팅은 한 번만');
      assert.deepEqual(판.공간닫음().map((x) => x.이름), [공간이름(판.편폴더), 공간이름(판.편폴더)]);
      const [닫음] = 판.공간닫음(), 호출 = 판.호출();
      assert.ok(호출[0].t <= 닫음.t && 닫음.t <= 호출[1].t);
      const res = JSON.parse(fs.readFileSync(path.join(판.편폴더, '영상칸', 'flow', 'results.json'), 'utf8'));
      const 올림 = (x) => res[x === '77yuhbs' ? '_올림' : `_올림@${x}`];
      assert.equal(올림(A), undefined, '경고 난 계정의 그림은 올린 것으로 적지 않는다');
      assert.deepEqual(올림(B), ['s1']);
      assert.deepEqual(경고계정들(판), [A]);
    } finally { 판.치우기(); }
  }
  // 「준비」 명령은 한 계정만 준비하므로 재부팅하고 종료 1 — 기록된 경고가 막지 않아 바로 다시 된다
  const 판2 = 굽기판({ 준비된: [] });
  try {
    const r = 판2.돌려(['준비', '--계정', 'unmet23'], { 경고: ['r01:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(흐름(판2), ['r01:unmet23']);
    assert.match(r.stdout, /해당 Flow ego 세션 재부팅/);
    assert.ok(판2.공간닫음().length >= 1 && 판2.공간닫음().every((x) => x.이름 === 공간이름(판2.편폴더)));
    const 다시 = 판2.돌려(['준비', '--계정', 'unmet23']);
    assert.equal(다시.status, 0, 출력(다시));
    assert.deepEqual(흐름(판2), ['r01:unmet23', 'up:unmet23']);
  } finally { 판2.치우기(); }
});

test('Flow 굽기 --계정(12-10 유호님) — 고정 계정에서 경고가 뜨면 재부팅하되 다른 계정으로 넘기지 않고 종료 1', () => {
  for (const [준비된, 프로젝트만, 경고, 기대] of [[계정넷, [], 'clip:', 'clip:unmet23:S1'], [[], ['77yuhbs'], 'r01:', 'r01:unmet23'], [[], 계정넷, 'up:', 'up:unmet23']]) {
    const 판 = 굽기판({ 샷: 2, 준비된, 프로젝트만 });
    try {
      const r = 판.돌려(['굽기', '--계정', 'unmet23'], { 경고: [경고] });
      assert.equal(r.status, 1, 출력(r));
      assert.deepEqual(흐름(판), [기대], r.stdout);
      assert.match(r.stdout, /S1 unmet23 .*「비정상적인 활동」 — .*고정 계정 중단/);
      assert.doesNotMatch(r.stdout, /다음 정상 계정으로 전환/);
      assert.match(r.stdout, /해당 Flow ego 세션 재부팅$/m);
      assert.ok(판.공간닫음().every((x) => x.이름 === 공간이름(판.편폴더)));
    } finally { 판.치우기(); }
  }
});

test('Flow 굽기(12-10 유호님) — 쓸 수 있는 모든 계정이 연달아 경고 나면 계정마다 한 번만 쓰고 종료 1(무한 루프 없음)', () => {
  const 판 = 굽기판({ 샷: 3 });
  try {
    const r = 판.돌려(['굽기'], { 경고: ['clip:'] });
    assert.equal(r.status, 1, 출력(r));
    const 호출 = 판.호출();
    assert.equal(호출.length, 4, r.stdout);
    assert.ok(호출.every((x) => x.id === 'S1'), 'S2 · S3은 낼 계정이 없어 브라우저를 부르지 않는다');
    assert.deepEqual(호출.map((x) => x.계정).sort(), [...계정넷].sort());
    assert.deepEqual(경고계정들(판).sort(), [...계정넷].sort());
    assert.match(r.stdout, /S2 낼 Flow 계정이 없음 — .*이번 실행에서 「비정상적인 활동」/);
    // 막힌 것은 그 실행뿐이다 — 다시 부르면 바로 굽는다
    const 다시 = 판.돌려(['굽기']);
    assert.equal(다시.status, 0, 출력(다시));
  } finally { 판.치우기(); }
});

test('Flow 세션 재부팅(GPT 6.2 Sol r2 P1) — 같은 편의 다른 실행 holder가 살아 있으면 그 공간을 닫지 않고 보존하되, 재부팅 못한 공간으로 다음 계정에 넘기지 않고 clip · r01 · up · 준비 모두 종료 1', () => {
  const A = 계정고르기(12, Date.now(), {}, null, { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }).계정;
  const 남holder = (판) => {
    const 칸 = path.join(판.편폴더, '영상칸', 'flow', '_space_holders');
    fs.mkdirSync(칸, { recursive: true });
    const 남 = `h_${process.pid}_${Date.now()}_abcd1234.lock`;
    fs.writeFileSync(path.join(칸, 남), '{}');
    return { 칸, 남 };
  };
  // clip 경고
  const 판 = 굽기판({ 샷: 2 });
  try {
    const { 칸, 남 } = 남holder(판);
    const r = 판.돌려(['굽기'], { 경고: [`clip:${A}:S1`] });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(흐름(판), [`clip:${A}:S1`], '다음 계정 · 다음 칸을 열지 않는다');
    assert.deepEqual(판.공간닫음(), [], '다른 실행이 쓰는 공간은 닫지 않는다');
    assert.match(r.stdout, /다른 실행 1개가 작업 공간을 쓰는 중 — 해당 Flow ego 세션 재부팅 건너뜀/);
    assert.match(r.stderr, new RegExp(`S1 ${A} 「비정상적인 활동」 — 세션 재부팅 못함\\(같은 편의 다른 실행 1개가 작업 공간을 쓰는 중\\)으로 다른 계정으로 넘기지 않고 멈춤`));
    assert.match(r.stderr, /작업 공간을 다시 열 수 없어 굽기를 멈춤/);
    assert.doesNotMatch(r.stdout, /다음 정상 계정으로 전환/);
    assert.deepEqual(fs.readdirSync(칸), [남], '제 holder만 지우고 남의 것은 둔다');
  } finally { 판.치우기(); }
  // 굽기 안의 준비(r01 · up) 경고
  for (const 단계 of ['up', 'r01']) {
    const 판2 = 굽기판({ 샷: 2, 준비된: [], 프로젝트만: 단계 === 'up' ? 계정넷 : 계정넷.filter((x) => x !== A) });
    try {
      const { 칸, 남 } = 남holder(판2);
      const r = 판2.돌려(['굽기'], { 경고: [`${단계}:${A}`] });
      assert.equal(r.status, 1, 출력(r));
      assert.deepEqual(흐름(판2), [`${단계}:${A}`], r.stdout);
      assert.deepEqual(판2.공간닫음(), []);
      assert.match(r.stderr, new RegExp(`S1 ${A} 준비 중 「비정상적인 활동」 — 세션 재부팅 못함\\(같은 편의 다른 실행 1개가 작업 공간을 쓰는 중\\)으로 다른 계정으로 넘기지 않고 멈춤`));
      assert.doesNotMatch(r.stdout, /다음 정상 계정으로 전환/);
      assert.deepEqual(fs.readdirSync(칸), [남]);
    } finally { 판2.치우기(); }
  }
  // 「준비」 명령도 공간을 닫지 않고 종료 1
  const 판3 = 굽기판({ 준비된: [] });
  try {
    남holder(판3);
    const r = 판3.돌려(['준비', '--계정', 'unmet23'], { 경고: ['r01:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(흐름(판3), ['r01:unmet23']);
    assert.deepEqual(판3.공간닫음(), []);
  } finally { 판3.치우기(); }
});

/* ── GPT 6.2 Sol r1 — 생성 시작 뒤 경고의 중복 과금 · 공간 잠금 · 재부팅 실패 ── */
const 첫계정 = () => 계정고르기(12, Date.now(), {}, null, { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }).계정;
const 공간잠금 = (판) => path.join(판.편폴더, '영상칸', 'flow', '_space.lock.sqlite');
const holder칸 = (판) => path.join(판.편폴더, '영상칸', 'flow', '_space_holders');
/** 공간 잠금이 풀려 있는가 — 잠금 파일은 늘 남으므로 있고 없음이 아니라 바로 잡히는지로 본다 */
function 잠금풀림(판) {
  const db = new DatabaseSync(공간잠금(판));
  try { db.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE; ROLLBACK;'); return true; } catch { return false; } finally { db.close(); }
}
/** 공간 잠금을 실제로 쥐는 다른 프로세스. 쥔 뒤에 돌아온다.
 *  시작(ms)을 부르면 그 ms 뒤에 ROLLBACK · close로 풀고 종료 0, 죽기()를 부르면 풀지 않고 process.exit(99)로 끝난다. 푼때()는 풀기 직전 시각 */
async function 잠금쥔자식(판) {
  const 신호 = path.join(판.base, `잠금신호_${Math.random().toString(16).slice(2)}`);
  fs.mkdirSync(path.dirname(공간잠금(판)), { recursive: true });
  const proc = spawn(process.execPath, ['-e', `
    const fs = require('node:fs');
    const { DatabaseSync } = require('node:sqlite');
    const [잠금, 신호] = process.argv.slice(1);
    const db = new DatabaseSync(잠금);
    db.exec('BEGIN EXCLUSIVE');
    const 틱 = setInterval(() => {
      let 글 = '';
      try { 글 = fs.readFileSync(신호, 'utf8'); } catch { return; }
      if (!글.endsWith(';')) return;
      clearInterval(틱);
      if (글 === '죽기;') process.exit(99);
      setTimeout(() => { fs.writeFileSync(신호 + '.푼때', String(Date.now())); db.exec('ROLLBACK'); db.close(); }, parseInt(글, 10));
    }, 10);
    process.stdout.write('쥠');
  `, 공간잠금(판), 신호], { stdio: ['ignore', 'pipe', 'pipe'] });
  let 오류 = '';
  proc.stderr.on('data', (d) => { 오류 += d; });
  const 끝 = new Promise((res) => proc.on('close', (code, signal) => res({ code, signal })));
  await Promise.race([
    new Promise((res) => proc.stdout.once('data', res)),
    끝.then(() => { throw new Error(`잠금 자식이 쥐지 못하고 끝남: ${오류}`); }),
  ]);
  return {
    proc, 끝,
    시작: (ms) => fs.writeFileSync(신호, `${ms};`),
    죽기: () => fs.writeFileSync(신호, '죽기;'),
    푼때: () => Number(fs.readFileSync(`${신호}.푼때`, 'utf8')),
    치우기: async () => { if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL'); await 끝; },
  };
}
/** 이 프로세스 env를 잠깐 바꿔 fn을 돌리고 되돌린다(도구가 부를 때마다 env를 읽는다) */
function env잠깐(값, fn) {
  const 옛 = Object.fromEntries(Object.keys(값).map((k) => [k, process.env[k]]));
  Object.assign(process.env, 값);
  try { return fn(); } finally {
    for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}
const 가짜env = (판, cfg = {}) => ({
  SYNK_FLOW_ACCOUNTS: 판.f, SYNK_FLOW_EGO_BROWSER: path.join(판.base, 'fake-ego-browser.cjs'),
  FAKE_FLOW: JSON.stringify({ log: path.join(판.base, '호출.log'), 공간log: path.join(판.base, '공간.log'), ...cfg }),
});

test('미과금확정(GPT 6.2 Sol r1 P0) — 누르기 전 · Flow가 모든 판 실패를 확정한 때만 true, 받음 · 시간 넘김 · 끊김 · 판 결과 모자람은 false(단위)', () => {
  const 누름 = { step: '생성 시작 누름' };
  const 판결과 = (o = {}) => ({ step: '판 결과 S1-1', titles: [], failTitles: 1, videos: 0, fails: ['비정상적인 활동이 감지되었습니다'], ...o });
  const 없음 = { step: '받을 판 없음 S1-1' };
  const 끝 = (stop) => ({ step: '끝', run: 'S1-1', stop });
  assert.equal(미과금확정([]), false, '줄이 비면(크래시 · 끊김) 미확정');
  assert.equal(미과금확정([{ step: '작업 공간 엶' }]), false, '오류 · 끝 · 경고 없이 끊김');
  assert.equal(미과금확정([{ step: '오류', e: '비정상적인 활동이 감지되었습니다' }]), true, '누르기 전 경고');
  assert.equal(미과금확정([{ step: '끝', stop: '멈춤 — 크레딧 바닥' }]), true, '누르기 전 끝');
  for (const 뒤 of ['접수 확인 S1', '크레딧 접수 뒤 S1', '기다림 S1']) {
    assert.equal(미과금확정([{ step: 뒤 }, { step: '오류', e: '비정상적인 활동' }]), false, `${뒤} — 누른 뒤에만 나오는 줄`);
  }
  assert.equal(미과금확정([누름, 판결과(), 없음, 끝('모든 판 실패 S1-1')]), true);
  assert.equal(미과금확정([누름, { step: '오류', e: '비정상적인 활동' }]), false, '누른 뒤 판 결과 없이 경고');
  assert.equal(미과금확정([누름, { step: '오류', e: 'TimeoutError: 기다림 시간 넘김' }, 끝('TimeoutError')]), false);
  assert.equal(미과금확정([누름, { step: '받음 S1' }, 판결과(), 없음, 끝('모든 판 실패 S1-1')]), false, '받았으면 false');
  assert.equal(미과금확정([누름, 판결과({ titles: ['a'] }), 없음, 끝('모든 판 실패 S1-1')]), false, '제목이 있음');
  assert.equal(미과금확정([누름, 판결과({ videos: 1 }), 없음, 끝('모든 판 실패 S1-1')]), false, '영상이 있음');
  assert.equal(미과금확정([누름, 판결과({ titles: undefined }), 없음, 끝('모든 판 실패 S1-1')]), false, 'titles가 배열이 아님');
  assert.equal(미과금확정([누름, 판결과({ failTitles: 1 }), 없음, 끝('모든 판 실패 S1-1')], 2), false, '실패 판이 기대 판 수보다 적음');
  assert.equal(미과금확정([누름, 판결과({ failTitles: 2 }), 없음, 끝('모든 판 실패 S1-1')], 2), true);
  assert.equal(미과금확정([누름, 판결과(), 끝('모든 판 실패 S1-1')]), false, '받을 판 없음 줄이 없음');
  assert.equal(미과금확정([누름, 판결과(), 없음]), false, '끝 줄이 없음');
  assert.equal(미과금확정([누름, 판결과(), 없음, 끝('TimeoutError')]), false, '끝 stop이 모든 판 실패가 아님');
  assert.equal(미과금확정([누름, 판결과(), 없음, 끝(null)]), false);
  assert.equal(미과금확정([누름, 판결과(), 없음, 끝('모든 판 실패 S1-1'), 끝('Error: 끊김')]), false, '마지막 끝 줄을 본다');
});

test('Flow 굽기 P0(GPT 6.2 Sol r1) — 생성 시작 뒤 판 결과 없이 「비정상적인 활동」이면 그 칸은 다른 계정으로 다시 굽지 않고, 재부팅 뒤 남은 칸만 계정 B로 굽고 종료 1', () => {
  const 판 = 굽기판({ 샷: 2 });
  try {
    const A = 첫계정();
    const r = 판.돌려(['굽기'], { 제출뒤경고: [`clip:${A}:S1`] });
    assert.equal(r.status, 1, 출력(r));
    const 호출 = 판.호출();
    assert.equal(호출.length, 2, r.stdout);
    const B = 호출[1].계정;
    assert.notEqual(B, A);
    assert.deepEqual(흐름(판), [`clip:${A}:S1`, `clip:${B}:S2`], 'S1은 B로 다시 내지 않는다(중복 과금 방지)');
    assert.match(r.stdout, new RegExp(`✗ S1 ${A} 생성 시작 뒤 「비정상적인 활동」\\(미과금 미확정\\) — 중복 과금을 막으려고 이 칸은 다른 계정으로 자동 재시도하지 않음`));
    assert.match(r.stdout, /✗ S1 받지 못함/);
    assert.doesNotMatch(r.stdout, /S2 받지 못함/);
    // 재부팅은 A의 경고 뒤 · B의 S2 앞에서 한 번, 끝에서 한 번
    const 닫음 = 판.공간닫음();
    assert.equal(닫음.length, 2);
    assert.ok(호출[0].t <= 닫음[0].t && 닫음[0].t <= 호출[1].t);
    assert.deepEqual(경고계정들(판), [A]);
    assert.ok(잠금풀림(판), '공간 잠금은 끝나면 풀려 있다');
    assert.deepEqual(fs.readdirSync(holder칸(판)), [], 'holder 칸에는 아무것도 남지 않는다');
  } finally { 판.치우기(); }
});

test('Flow 굽기 P0(GPT 6.2 Sol r1) — Flow가 모든 판 실패(환불)를 확정한 경고면 재부팅 뒤 그 칸과 남은 칸을 계정 B로 이어 구워 종료 0', () => {
  const 판 = 굽기판({ 샷: 2 });
  try {
    const A = 첫계정();
    const r = 판.돌려(['굽기'], { 전판실패경고: [`clip:${A}:S1`] });
    assert.equal(r.status, 0, 출력(r));
    const B = 판.호출()[1].계정;
    assert.notEqual(B, A);
    assert.deepEqual(흐름(판), [`clip:${A}:S1`, `clip:${B}:S1`, `clip:${B}:S2`], r.stdout);
    assert.match(r.stdout, new RegExp(`S1 ${A} 「비정상적인 활동」 — 해당 Flow ego 세션 재부팅 후 다음 정상 계정으로 전환`));
    assert.doesNotMatch(r.stdout, /미과금 미확정|받지 못함/);
    assert.equal(판.공간닫음().length, 2);
    assert.ok(잠금풀림(판));
  } finally { 판.치우기(); }
});

test('Flow 세션 재부팅 실패(GPT 6.2 Sol r1 P1) — 공간을 닫지 못하면 clip · r01 · up 경고 모두 다음 계정으로 넘기지 않고 바로 종료 1', () => {
  const A = 첫계정();
  // clip 경고
  const 판 = 굽기판({ 샷: 2 });
  try {
    const r = 판.돌려(['굽기'], { 경고: [`clip:${A}:S1`], 닫기실패: true });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(흐름(판), [`clip:${A}:S1`], '오염된 공간으로 다른 계정 · 다음 칸을 열지 않는다');
    assert.match(r.stdout, /해당 Flow ego 세션 재부팅 실패 — 작업 공간을 닫지 못함/);
    assert.match(r.stderr, /세션 재부팅 실패.*다른 계정으로 넘기지 않고 멈춤/);
    assert.match(r.stderr, /작업 공간을 다시 열 수 없어 굽기를 멈춤/);
    assert.doesNotMatch(r.stdout, /다음 정상 계정으로 전환/);
    assert.ok(잠금풀림(판));
  } finally { 판.치우기(); }
  // 준비(r01 · up) 경고
  for (const 단계 of ['up', 'r01']) {
    const 판2 = 굽기판({ 샷: 2, 준비된: [], 프로젝트만: 단계 === 'up' ? 계정넷 : 계정넷.filter((x) => x !== A) });
    try {
      const r = 판2.돌려(['굽기'], { 경고: [`${단계}:${A}`], 닫기실패: true });
      assert.equal(r.status, 1, 출력(r));
      assert.deepEqual(흐름(판2), [`${단계}:${A}`], r.stdout);
      assert.match(r.stderr, new RegExp(`S1 ${A} 준비 중 「비정상적인 활동」 — 세션 재부팅 실패로 다른 계정으로 넘기지 않고 멈춤`));
      assert.doesNotMatch(r.stdout, /다음 정상 계정으로 전환/);
    } finally { 판2.치우기(); }
  }
  // 단위 — 세 가지 결과 모양
  const 판3 = 굽기판({ 샷: 1 });
  try {
    assert.deepEqual(env잠깐(가짜env(판3), () => 세션재부팅(판3.편폴더, null)), { 상태: '재부팅됨' });
    assert.deepEqual(env잠깐(가짜env(판3, { 닫기실패: true }), () => 세션재부팅(판3.편폴더, null)), { 상태: '실패', 이유: '작업 공간을 닫지 못함' });
    const 칸 = holder칸(판3);
    fs.mkdirSync(칸, { recursive: true });
    fs.writeFileSync(path.join(칸, `h_${process.pid}_${Date.now()}_abcd1234.lock`), '{}');
    assert.deepEqual(env잠깐(가짜env(판3), () => 세션재부팅(판3.편폴더, null)), { 상태: '공유건너뜀', 남은: 1 });
    assert.equal(판3.공간닫음().length, 2, '공유건너뜀은 공간을 닫지 않는다');
    assert.ok(잠금풀림(판3));
  } finally { 판3.치우기(); }
});

test('Flow 세션 재부팅 — 실제 ego-browser처럼 닫기 결과가 stdout은 비고 stderr로만 나와도 재부팅됨으로 보고 다음 계정으로 넘어간다', () => {
  // 단위 — closed / no space 둘 다
  const 판 = 굽기판({ 샷: 1 });
  try {
    for (const 모드 of ['closed', 'no space']) {
      assert.deepEqual(env잠깐(가짜env(판, { 닫기stderr: 모드 }), () => 세션재부팅(판.편폴더, null)), { 상태: '재부팅됨' }, 모드);
    }
    assert.ok(잠금풀림(판));
  } finally { 판.치우기(); }
  // 굽기 — clip 경고 뒤 계정 B로 이어 굽고 종료 0
  for (const 모드 of ['closed', 'no space']) {
    const 판2 = 굽기판({ 샷: 2 });
    try {
      const A = 첫계정();
      const r = 판2.돌려(['굽기'], { 경고: [`clip:${A}:S1`], 닫기stderr: 모드 });
      assert.equal(r.status, 0, 출력(r));
      const B = 판2.호출()[1].계정;
      assert.notEqual(B, A);
      assert.deepEqual(흐름(판2), [`clip:${A}:S1`, `clip:${B}:S1`, `clip:${B}:S2`], r.stdout);
      assert.match(r.stdout, /다음 정상 계정으로 전환/);
      assert.doesNotMatch(r.stdout, /작업 공간을 닫지 못함/);
      assert.ok(잠금풀림(판2));
    } finally { 판2.치우기(); }
  }
});

/* ── GPT 6.2 Sol r3 P1 — 공간 잠금을 node:sqlite BEGIN EXCLUSIVE(운영체제 파일 잠금)로. 모두 실제 다른 프로세스가 쥔 잠금으로 본다 ── */
const 못잡음 = /작업 공간 잠금을 시간 안에 못 잡음/;
test('Flow 공간 잠금(GPT 6.2 Sol r3 P1) — 다른 프로세스가 BEGIN EXCLUSIVE를 쥔 동안 공간잡기 · 세션재부팅 · 공간놓기 · 굽기 · 준비가 시간 안에 fail-closed로 끝나고 브라우저를 부르지 않는다', async () => {
  const 판 = 굽기판({ 샷: 1 });
  let 자식;
  try {
    자식 = await 잠금쥔자식(판);
    const 짧게 = { SYNK_FLOW_SPACE_LOCK_WAIT_MS: '200' };
    env잠깐({ ...가짜env(판), ...짧게 }, () => {
      const t0 = Date.now();
      assert.throws(() => 공간잡기(판.편폴더), 못잡음);
      const 걸린 = Date.now() - t0;
      assert.ok(걸린 >= 190 && 걸린 < 3000, `대기 200ms 안팎에서 끝나야 함(${걸린}ms)`);
      assert.deepEqual(세션재부팅(판.편폴더, null), { 상태: '실패', 이유: '작업 공간 잠금을 시간 안에 못 잡음' });
      // 공간놓기는 잠금을 못 잡아도 제 holder만 지우고 공간은 닫지 않는다
      fs.mkdirSync(holder칸(판), { recursive: true });
      const 내것 = path.join(holder칸(판), `h_${process.pid}_${Date.now()}_00ff00ff.lock`);
      fs.writeFileSync(내것, '{}');
      assert.equal(공간놓기(판.편폴더, 내것, true), false);
      assert.ok(!fs.existsSync(내것));
      // '0'은 기본 50초로 덮이지 않고 한 번만 해 본다
      process.env.SYNK_FLOW_SPACE_LOCK_WAIT_MS = '0';
      const t1 = Date.now();
      assert.throws(() => 공간잡기(판.편폴더), 못잡음);
      assert.ok(Date.now() - t1 < 2000, "대기 '0'은 바로 끝난다");
    });
    for (const args of [['굽기'], ['준비', '--계정', 'unmet23']]) {
      const r = 판.돌려(args, {}, 짧게);
      assert.equal(r.status, 1, 출력(r));
      assert.match(r.stderr, 못잡음);
    }
    assert.deepEqual(판.호출(), [], '잠금을 못 잡으면 브라우저를 부르지 않는다');
    assert.deepEqual(판.공간닫음(), [], '잠금 밖에서 공간을 닫지 않는다');
    assert.deepEqual(fs.readdirSync(holder칸(판)), [], 'holder를 남기지 않는다');
    assert.equal(자식.proc.exitCode, null);
    assert.ok(!잠금풀림(판), '남의 잠금은 그대로');
  } finally { if (자식) await 자식.치우기(); 판.치우기(); }
});

test('Flow 공간 잠금(GPT 6.2 Sol r3 P1) — 다른 프로세스가 잠금을 풀면 기다리던 공간잡기 · 굽기가 그 뒤에 직렬로 지나간다', async () => {
  const 판 = 굽기판({ 샷: 1 });
  const 자식들 = [];
  try {
    const 자식 = await 잠금쥔자식(판);
    자식들.push(자식);
    env잠깐({ ...가짜env(판), SYNK_FLOW_SPACE_LOCK_WAIT_MS: '3000' }, () => {
      자식.시작(300);
      const h = 공간잡기(판.편폴더);
      assert.ok(fs.existsSync(h));
      const 잡은때 = JSON.parse(fs.readFileSync(h, 'utf8')).t;
      assert.ok(잡은때 >= 자식.푼때(), '풀린 뒤에 holder를 남긴다');
      assert.deepEqual(fs.readdirSync(holder칸(판)), [path.basename(h)], 'holder 칸에는 h_*.lock만 있다');
      공간놓기(판.편폴더, h, false);
    });
    assert.deepEqual(await 자식.끝, { code: 0, signal: null });

    // CLI — 굽기가 떠서 잠금에 닿을 때까지 쥐고 있다가 푼다
    const 자식2 = await 잠금쥔자식(판);
    자식들.push(자식2);
    자식2.시작(1500);
    const r = 판.돌려(['굽기'], {}, { SYNK_FLOW_SPACE_LOCK_WAIT_MS: '10000' });
    assert.equal(r.status, 0, 출력(r));
    assert.equal(판.호출().length, 1);
    assert.ok(판.호출()[0].t >= 자식2.푼때(), '풀린 뒤에 굽는다');
    assert.ok(잠금풀림(판));
    assert.deepEqual(fs.readdirSync(holder칸(판)), []);
  } finally { for (const x of 자식들) await x.치우기(); 판.치우기(); }
});

test('Flow 공간 잠금(GPT 6.2 Sol r3 P1) — 쥔 프로세스가 풀지 않고 죽으면(SIGKILL · process.exit(99)) 운영체제가 잠금을 풀어, 회수 없이 바로 잡고 굽기도 지나간다', async () => {
  const 판 = 굽기판({ 샷: 1 });
  const 자식들 = [];
  try {
    for (const 죽음 of ['SIGKILL', 'exit99']) {
      const 자식 = await 잠금쥔자식(판);
      자식들.push(자식);
      assert.ok(!잠금풀림(판), `${죽음} — 죽기 전에는 쥐고 있다`);
      if (죽음 === 'SIGKILL') process.kill(자식.proc.pid, 'SIGKILL'); else 자식.죽기();
      const 끝 = await 자식.끝;
      // Windows는 process.kill로 끝낸 프로세스를 신호 없이 종료 1로 알린다
      if (죽음 === 'SIGKILL') assert.ok(끝.signal === 'SIGKILL' || 끝.code === 1, JSON.stringify(끝)); else assert.equal(끝.code, 99);
      assert.throws(() => 자식.푼때(), /ENOENT/, '스스로 풀지 않았다');
      env잠깐({ ...가짜env(판), SYNK_FLOW_SPACE_LOCK_WAIT_MS: '3000' }, () => {
        const t0 = Date.now();
        const h = 공간잡기(판.편폴더);
        const 걸린 = Date.now() - t0;
        assert.ok(걸린 < 1500, `${죽음} — 지체 없이 잡는다(${걸린}ms)`);
        공간놓기(판.편폴더, h, false);
        assert.deepEqual(세션재부팅(판.편폴더, null), { 상태: '재부팅됨' });
      });
    }
    const r = 판.돌려(['굽기'], {}, { SYNK_FLOW_SPACE_LOCK_WAIT_MS: '3000' });
    assert.equal(r.status, 0, 출력(r));
    assert.equal(판.호출().length, 1);
    assert.deepEqual(fs.readdirSync(holder칸(판)), []);
    assert.deepEqual(fs.readdirSync(path.dirname(공간잠금(판))).filter((x) => /^_space\./.test(x)), ['_space.lock.sqlite'], '잠금 파일 하나 말고 .evict · journal이 남지 않는다');
  } finally { for (const x of 자식들) await x.치우기(); 판.치우기(); }
});

test('Flow 공간 잠금(GPT 6.2 Sol r3 P1) — 잠금 DB가 깨졌거나 holder 칸을 읽지 못하면 기다리지 않고 fail-closed로 끝나며 공간을 닫지 않는다', () => {
  const 판 = 굽기판({ 샷: 1 });
  try {
    fs.writeFileSync(공간잠금(판), 'not a database '.repeat(400));
    const t0 = Date.now();
    env잠깐(가짜env(판), () => {
      assert.throws(() => 공간잡기(판.편폴더), /not a database/);
      const r = 세션재부팅(판.편폴더, null);
      assert.equal(r.상태, '실패');
      assert.match(r.이유, /not a database/);
    });
    assert.ok(Date.now() - t0 < 10000, '잠금 경합이 아닌 오류는 50초를 기다리지 않는다');
    const r = 판.돌려(['굽기']);
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판.호출(), []);
    assert.deepEqual(판.공간닫음(), []);
  } finally { 판.치우기(); }
  const 판2 = 굽기판({ 샷: 1 });
  try {
    fs.writeFileSync(holder칸(판2), 'not a dir');
    env잠깐(가짜env(판2), () => {
      assert.equal(세션재부팅(판2.편폴더, null).상태, '실패', '다른 실행 수를 모르면 닫지 않는다');
      assert.equal(공간놓기(판2.편폴더, null, true), false);
    });
    assert.deepEqual(판2.공간닫음(), []);
    assert.ok(잠금풀림(판2), '안에서 던져도 잠금은 풀린다');
  } finally { 판2.치우기(); }
});

/* ── GPT 6.2 Sol r2 — 디스크 제출 흔적 · holder fail-closed ── */
test('미과금확정 P0(GPT 6.2 Sol r2) — stdout에 「생성 시작 누름」이 빠져도 submit.lock · results.json submittedMs · submittedAt · accepted가 있으면 미확정이고, 굽기는 그 칸을 다른 계정으로 다시 굽지 않는다', () => {
  const 경고만 = [{ step: '오류', e: '비정상적인 활동이 감지되었습니다' }];
  const 판 = 굽기판({ 샷: 1 });
  try {
    const flow = path.join(판.편폴더, '영상칸', 'flow');
    const resf = path.join(flow, 'results.json');
    const 처음 = fs.readFileSync(resf, 'utf8');
    assert.equal(제출흔적있음(판.편폴더, 'S1'), false);
    assert.equal(미과금확정(경고만, 1, { 편: 판.편폴더, run: 'S1' }), true, '흔적이 없으면 누르기 전 경고');
    fs.writeFileSync(path.join(flow, 'S1.submit.lock'), '');
    assert.equal(제출흔적있음(판.편폴더, 'S1'), true);
    assert.equal(제출흔적있음(판.편폴더, 'S1r2'), false, '다른 run의 흔적은 보지 않는다');
    assert.equal(미과금확정(경고만, 1, { 편: 판.편폴더, run: 'S1' }), false, 'submit.lock');
    assert.equal(미과금확정([], 1, { 편: 판.편폴더, run: 'S1' }), false);
    fs.unlinkSync(path.join(flow, 'S1.submit.lock'));
    for (const 흔적 of [{ submittedMs: Date.now() }, { submittedAt: '2026-12-10 10:00:00' }, { accepted: true }]) {
      fs.writeFileSync(resf, JSON.stringify({ ...JSON.parse(처음), S1: { id: 'S1', ...흔적 } }));
      assert.equal(제출흔적있음(판.편폴더, 'S1'), true, JSON.stringify(흔적));
      assert.equal(미과금확정(경고만, 1, { 편: 판.편폴더, run: 'S1' }), false, JSON.stringify(흔적));
    }
    fs.writeFileSync(resf, JSON.stringify({ ...JSON.parse(처음), S1: { id: 'S1', submittedMs: 'x' } }));
    assert.equal(제출흔적있음(판.편폴더, 'S1'), false, '숫자가 아닌 submittedMs는 흔적이 아니다');
    // 제출 뒤 엄격 검증은 그대로 — 흔적이 있어도 Flow가 모든 판 실패를 확정하면 true
    fs.writeFileSync(path.join(flow, 'S1.submit.lock'), '');
    const 확정 = [{ step: '판 결과 S1', titles: [], failTitles: 1, videos: 0 }, { step: '받을 판 없음 S1' }, { step: '끝', stop: '모든 판 실패 S1' }];
    assert.equal(미과금확정(확정, 1, { 편: 판.편폴더, run: 'S1' }), true);
  } finally { 판.치우기(); }
  // CLI — submit.lock만 / results.json submittedMs만 남고 stdout은 경고뿐
  for (const 종류 of ['흔적잠금경고', '흔적기록경고']) {
    const 판2 = 굽기판({ 샷: 2 });
    try {
      const A = 첫계정();
      const r = 판2.돌려(['굽기'], { [종류]: [`clip:${A}:S1`] });
      assert.equal(r.status, 1, 출력(r));
      const 호출 = 판2.호출();
      assert.equal(호출.length, 2, r.stdout);
      const B = 호출[1].계정;
      assert.notEqual(B, A);
      assert.deepEqual(흐름(판2), [`clip:${A}:S1`, `clip:${B}:S2`], `${종류} — S1은 B로 다시 내지 않는다`);
      assert.match(r.stdout, new RegExp(`✗ S1 ${A} 생성 시작 뒤 「비정상적인 활동」\\(미과금 미확정\\)`));
      assert.match(r.stdout, /✗ S1 받지 못함/);
    } finally { 판2.치우기(); }
  }
});

test('Flow holder fail-closed(GPT 6.2 Sol r2 P1) — h_*.lock을 못 남기면 공간잡기가 null 대신 던지고, 굽기 · 준비 · 4k는 브라우저를 열지 않고 종료 1', () => {
  // 단위 — holder 쓰기만 실패
  const 판 = 굽기판({ 샷: 1 });
  const 원write = fs.writeFileSync;
  try {
    const 칸 = holder칸(판);
    fs.writeFileSync = (p, ...a) => { if (/[\\/]h_\d+_\d+_[0-9a-f]+\.lock$/.test(String(p))) { const e = new Error('EACCES: permission denied'); e.code = 'EACCES'; throw e; } return 원write(p, ...a); };
    try {
      env잠깐(가짜env(판), () => assert.throws(() => 공간잡기(판.편폴더), /작업 공간 holder를 못 남김\(EACCES.*작업 공간에 들어가지 않음/));
    } finally { fs.writeFileSync = 원write; }
    assert.deepEqual(fs.readdirSync(칸), [], 'holder가 남지 않는다');
    assert.ok(잠금풀림(판), '안에서 던져도 잠금은 풀린다');
  } finally { fs.writeFileSync = 원write; 판.치우기(); }
  // CLI — _space_holders 자리를 파일로 막는다
  const 막기 = (편폴더) => fs.writeFileSync(path.join(편폴더, '영상칸', 'flow', '_space_holders'), 'not a dir');
  const 판2 = 굽기판({ 샷: 1 });
  try {
    막기(판2.편폴더);
    const r = 판2.돌려(['굽기']);
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판2.호출(), [], '굽기는 브라우저를 열지 않는다');
    const r2 = 판2.돌려(['준비', '--계정', 'unmet23']);
    assert.equal(r2.status, 1, 출력(r2));
    assert.deepEqual(판2.호출(), [], '준비도 브라우저를 열지 않는다');
    assert.deepEqual(판2.공간닫음(), []);
  } finally { 판2.치우기(); }
  const 판3 = 사케판();
  try {
    막기(판3.편폴더);
    const r = 판3.돌려(['4k', 판3.편폴더, 'S1:a']);
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판3.호출(), [], '4k도 브라우저를 열지 않는다');
    const r2 = 판3.돌려(['넣기', 판3.편폴더, 'S1']);
    assert.equal(r2.status, 1, 출력(r2));
    assert.deepEqual(판3.호출(), []);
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

test('Flow 경고 종료 코드(12-10 유호님) — 경고와 함께 샷을 받았으면 다시 굽지 않고 다음 샷부터 다른 계정으로 넘겨 종료 0', () => {
  const 판 = 굽기판({ 샷: 2 });
  try {
    const r = 판.돌려(['굽기'], { 경고: ['clip:77yuhbs:S1', 'clip:unmet23:S1', 'clip:yuhobuilds:S1', 'clip:unmet25:S1'], 받고: ['clip:'] });
    assert.equal(r.status, 0, 출력(r));
    assert.doesNotMatch(r.stdout, /받지 못함/);
    const 호출 = 판.호출();
    assert.deepEqual(호출.map((x) => x.id), ['S1', 'S2'], '받은 S1은 다시 굽지 않는다');
    assert.notEqual(호출[0].계정, 호출[1].계정);
  } finally { 판.치우기(); }
  // 고정 계정이면 받은 샷은 두고 남은 샷은 내지 않아 종료 1
  const 판2 = 굽기판({ 샷: 2 });
  try {
    const r = 판2.돌려(['굽기', '--계정', 'unmet23'], { 경고: ['clip:'], 받고: ['clip:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(흐름(판2), ['clip:unmet23:S1']);
    assert.match(r.stdout, /S2 받지 못함/);
  } finally { 판2.치우기(); }
});

test('Flow 준비 --계정(12-10 유호님) — 그 계정이나 두 계정 이상에 방금 난 경고 이력이 있어도 쉬지 않고 그 계정으로 준비한다', () => {
  for (const 경고난 of [['unmet23'], ['unmet23', 'unmet23'], ['77yuhbs', 'yuhobuilds'], 계정넷, []]) {
    const 판 = 굽기판({ 준비된: [] });
    try {
      for (const x of 경고난) 판.경고적기(x, Date.now() - 60_000);
      const r = 판.돌려(['준비', '--계정', 'unmet23']);
      assert.equal(r.status, 0, 출력(r));
      assert.deepEqual(흐름(판), ['r01:unmet23', 'up:unmet23']);
    } finally { 판.치우기(); }
  }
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

test('Flow 경고만 남은 계정(Fable 5.2 P3-2) — 경고 시각이 마지막 사용이 되어 미사용 계정처럼 맨 먼저 골리지 않는다', () => {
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
    // 미사용(0)으로 맨 먼저 골리지 않고, 가장 오래 쉰 77yuhbs가 먼저다
    assert.equal(계정고르기(12, now).계정, '77yuhbs');
  } finally {
    if (prev === undefined) delete process.env.SYNK_FLOW_ACCOUNTS;
    else process.env.SYNK_FLOW_ACCOUNTS = prev;
    fs.rmSync(base, { recursive: true, force: true });
  }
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

/* ── 4K 업스케일(12-09) — 넣기 기본 4K · 캐시 · 무음 강등 차단 · 4k 배치 · 안전 관문 ── */

test('4K 메뉴 고르기 — 값 적힌 4K 업스케일 하나만, 「원본」 · 1080p · 상한 넘음 · 중복은 거절, 업스케일링됨은 무료 재다운로드', () => {
  const ok = pick4kMenuItem(['720p 원본 크기', '1080p 업스케일링됨', '4K 업스케일 · 50크레딧']);
  assert.equal(ok.ok, true);
  assert.equal(ok.index, 2);
  assert.equal(ok.cost, 50);
  assert.equal(ok.alreadyUpscaled, false);
  assert.equal(pick4kMenuItem(['4K   업스케일\n50 크레딧']).cost, 50, '줄바꿈 · 여러 칸은 하나로');
  assert.equal(pick4kMenuItem(['4K 원본 크기']).ok, false, '외부 업로드의 가짜 4K 원본');
  assert.equal(pick4kMenuItem(['1080p 업스케일링됨']).ok, false);
  const 비쌈 = pick4kMenuItem(['4K 업스케일 · 100크레딧']);
  assert.equal(비쌈.ok, false);
  assert.match(비쌈.reason, /상한 50크레딧을 넘음/);
  assert.equal(pick4kMenuItem(['4K 업스케일 · 1,000크레딧']).ok, false);
  const 무료 = pick4kMenuItem(['720p 원본 크기', '4K 업스케일링됨']);
  assert.deepEqual({ ok: 무료.ok, cost: 무료.cost, alreadyUpscaled: 무료.alreadyUpscaled }, { ok: true, cost: 0, alreadyUpscaled: true });
  assert.equal(pick4kMenuItem(['4K 업스케일']).ok, false, '값도 업스케일링됨도 없는 항목');
  assert.equal(pick4kMenuItem(['4K 업스케일 · 50크레딧', '4K 업스케일링됨']).ok, false, '후보 둘');
  assert.equal(pick4kMenuItem(['4K 업스케일 · 50크레딧 · 업그레이드']).ok, false);
  assert.equal(pick4kMenuItem(['AI 크레딧 추가 · 4K 업스케일 50크레딧']).ok, false);
  assert.equal(pick4kMenuItem([]).ok, false);
  assert.equal(isValid4kDims(2160, 3840), true);
  assert.equal(isValid4kDims(720, 1280), false);
  assert.equal(isValid4kDims(1080, 1920), false);
  assert.equal(isValid4kDims(3840, 2160), false, '16:9 가로');
  assert.equal(isValid4kDims(NaN, 3840), false);
  assert.equal(hasUpscaleErrorText('비정상적인 활동이 감지되었습니다').kind, 'abnormal');
  assert.equal(hasUpscaleErrorText('AI 크레딧 추가').kind, 'creditBand');
  assert.equal(hasUpscaleErrorText('동영상 업스케일에 실패했습니다').kind, 'upscaleError');
  assert.equal(hasUpscaleErrorText('Failed to upscale video').kind, 'upscaleError');
  assert.equal(hasUpscaleErrorText('업스케일 중…'), null);
});

test('판기록찾기 — 새 기록(계정 · 주소 · 받은 파일), 다계정 편, 구형 단일 프로젝트, 구형 다계정은 steps.jsonl로 복원하고 모호하면 거절', () => {
  const 새 = {
    _projects: { omni: 'P77', 'omni@unmet23': 'PU23' },
    s1: { id: 's1', key: 'k1', titles: ['T1'], account: '77yuhbs', projectUrl: 'URL77', destFile: 's1_a.mp4', submittedMs: 1 },
    s1r2: { id: 's1', key: 'k2', titles: ['T2'], account: 'unmet23', projectUrl: 'URL23', destFile: 's1_b.mp4', submittedMs: 2 },
  };
  const a = 판기록찾기(새, 's1', 'a');
  assert.deepEqual({ ok: a.ok, run: a.run, account: a.account, projectUrl: a.projectUrl, key: a.key, titles: a.titles }, { ok: true, run: 's1', account: '77yuhbs', projectUrl: 'URL77', key: 'k1', titles: ['T1'] });
  const b = 판기록찾기(새, 's1', 'b');
  assert.deepEqual({ run: b.run, account: b.account, projectUrl: b.projectUrl }, { run: 's1r2', account: 'unmet23', projectUrl: 'URL23' });
  assert.equal(판기록찾기(새, 's1', 'c').ok, false);
  assert.match(판기록찾기(새, 's1', 'a', { 고정계정: 'unmet23' }).오류, /77yuhbs 계정에서 구운 판 — --계정 unmet23와 다름/);
  // 구형(계정 기록 없음) 단일 프로젝트 — download.dest(Windows 경로) 또는 run = id 폴백
  const 구형 = { _projects: { omni: 'P77' }, s1: { id: 's1', key: 'k1', download: { dest: 'C:\\편\\영상칸\\받음\\s1_a.mp4' } } };
  const g = 판기록찾기(구형, 's1', 'a');
  assert.deepEqual({ ok: g.ok, account: g.account, projectUrl: g.projectUrl }, { ok: true, account: '77yuhbs', projectUrl: 'P77' });
  assert.equal(판기록찾기({ _projects: { omni: 'P77' }, s1: { id: 's1', key: 'k1' } }, 's1', 'a').ok, true);
  assert.equal(판기록찾기({ _projects: { omni: 'P77' }, s1: { id: 's1', key: 'k1', destFile: 's1_b.mp4' } }, 's1', 'a').ok, false, '다른 판 파일로 묶인 기록은 a판으로 치지 않음');
  assert.match(판기록찾기({ _projects: { omni: 'P77' }, s1: { id: 's1', destFile: 's1_a.mp4' } }, 's1', 'a').오류, /key도 판 제목도 없음/);
  // 구형 다계정 — steps.jsonl의 같은 round 줄 계정으로 복원, 없으면 거절, --계정이 있으면 그 계정
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우4k기록-'));
  try {
    const steps = path.join(base, 'steps.jsonl');
    fs.writeFileSync(steps, [
      { round: 's0-0800', step: '크레딧 접수 전 s0', account: '77yuhbs' },
      { round: 's1-0900', step: '클립', id: 's1' },
      { round: 's1-0900', step: '크레딧 접수 전 s1', account: 'unmet23' },
    ].map((x) => JSON.stringify(x)).join('\n'));
    const 다 = { _projects: { omni: 'P77', 'omni@unmet23': 'PU23' }, s1: { id: 's1', key: 'k1', round: 's1-0900', download: { dest: '/편/영상칸/받음/s1_a.mp4' } } };
    const d = 판기록찾기(다, 's1', 'a', { stepsPath: steps });
    assert.deepEqual({ ok: d.ok, account: d.account, projectUrl: d.projectUrl }, { ok: true, account: 'unmet23', projectUrl: 'PU23' });
    const 모호 = 판기록찾기(다, 's1', 'a');
    assert.equal(모호.ok, false);
    assert.match(모호.오류, /어느 계정에서 구웠는지 모름/);
    assert.equal(판기록찾기(다, 's1', 'a', { 고정계정: '77yuhbs' }).account, '77yuhbs');
    assert.equal(판기록찾기(다, 's1', 'a', { stepsPath: steps, 고정계정: '77yuhbs' }).ok, false, 'steps가 가리킨 계정과 --계정이 다르면 충돌');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('사케대상파싱 — 칸 하나 · 「칸 판」 · 「칸:판」 여럿 · 칸 여럿을 가른다', () => {
  const { base, 편폴더 } = 편({ s1: 칸(), s2: 칸({ key: 'second' }) }, null);
  try {
    assert.deepEqual(사케대상파싱(편폴더, ['s1']), [{ id: 's1', 판: 'a' }]);
    assert.deepEqual(사케대상파싱(편폴더, ['s1', 'b']), [{ id: 's1', 판: 'b' }]);
    assert.deepEqual(사케대상파싱(편폴더, ['s1:b', 's2:a']), [{ id: 's1', 판: 'b' }, { id: 's2', 판: 'a' }]);
    assert.deepEqual(사케대상파싱(편폴더, ['s1:', 's2']), [{ id: 's1', 판: 'a' }, { id: 's2', 판: 'a' }]);
    assert.deepEqual(사케대상파싱(편폴더, ['s1', 's2']), [{ id: 's1', 판: 'a' }, { id: 's2', 판: 'a' }]);
    assert.throws(() => 사케대상파싱(편폴더, ['s1:B']), /판은 소문자 한 글자/);
    assert.throws(() => 사케대상파싱(편폴더, ['../x']), /칸 이름/);
    assert.throws(() => 사케대상파싱(편폴더, []), /하나 이상/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
  // 계획에 「b」라는 칸이 있으면 「s1 b」는 칸 둘로 본다
  const 둘 = 편({ s1: 칸(), b: 칸({ key: 'bee' }) }, null);
  try { assert.deepEqual(사케대상파싱(둘.편폴더, ['s1', 'b']), [{ id: 's1', 판: 'a' }, { id: 'b', 판: 'a' }]); }
  finally { fs.rmSync(둘.base, { recursive: true, force: true }); }
});

test('업스케일계정검사 — 메일 · 바닥은 지키고 일일 상한(12샷)과 지난 경고 이력은 보지 않는다(단위)', () => {
  const now = Date.now();
  const ok = (값) => ({ ok: true, 값 });
  const 오늘12 = Array.from({ length: 12 }, (_, i) => now - i * 10);
  assert.equal(업스케일계정검사('77yuhbs', now, ok({ '77yuhbs': { 크레딧: 5000, 크레딧때: now, 사용: 오늘12 } }), ok({})).ok, true);
  assert.match(업스케일계정검사('77yuhbs', now, ok({ '77yuhbs': { 크레딧: 340, 크레딧때: now } }), ok({})).까닭, /4K 50을 쓰면 바닥 300 밑/);
  assert.equal(업스케일계정검사('77yuhbs', now, ok({ '77yuhbs': { 경고: [now - 3600_000, now] } }), ok({})).ok, true);
  assert.equal(업스케일계정검사('77yuhbs', now, ok({ unmet23: { 경고: [now - 60_000] }, yuhobuilds: { 경고: [now - 120_000] } }), ok({})).ok, true);
  assert.match(업스케일계정검사('77yuhbs', now, ok({ '77yuhbs': { 크레딧: 340, 크레딧때: now, 경고: [now] } }), ok({})).까닭, /바닥 300 밑/);
  assert.match(업스케일계정검사('yuhobuilds', now, ok({}), ok({})).까닭, /로컬 메일 미설정/);
  assert.equal(업스케일계정검사('77yuhbs', now, { ok: false, 오류: '깨짐' }, ok({})).까닭, '깨짐');
});

let 가짜영상캐시 = null;
/** ffmpeg로 1프레임 mp4 둘(2160×3840 · 720×1280)을 한 번만 만든다 */
function 가짜영상() {
  if (가짜영상캐시) return 가짜영상캐시;
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '플로우4k영상-'));
  const 만들기 = (w, h) => {
    const f = path.join(d, `${w}x${h}.mp4`);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=gray:s=${w}x${h}:d=0.1`, '-frames:v', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f], { encoding: 'utf8' });
    assert.equal(r.status, 0, `ffmpeg 실패: ${r.stderr}`);
    return f;
  };
  가짜영상캐시 = { d, k4: 만들기(2160, 3840), p720: 만들기(720, 1280) };
  return 가짜영상캐시;
}
process.on('exit', () => { if (가짜영상캐시) fs.rmSync(가짜영상캐시.d, { recursive: true, force: true }); });

/** 4K 시험 편 — 샷마다 받음/<칸>_a.mp4(720p)와 새 꼴 굽기 기록(계정 · 주소 · 받은 파일)을 둔다 */
function 사케판({ 샷들 = ['S1'], 계정 = '77yuhbs' } = {}) {
  const v = 가짜영상();
  const 계획 = Object.fromEntries(샷들.map((id) => [id, 칸({ key: `key ${id}` })]));
  const { base, 편폴더 } = 편(계획, { 공통, 클립: 샷들.map((id) => ({ id, prompt: `Mongle waits, key ${id}.` })) });
  const 받음 = path.join(편폴더, '영상칸', '받음');
  fs.mkdirSync(받음, { recursive: true });
  fs.mkdirSync(path.join(편폴더, '영상칸', 'flow'), { recursive: true });
  const res = { _projects: { omni: 'https://flow.example/p77', 'omni@unmet23': 'https://flow.example/p23' } };
  // 720p 판은 10분 전에 받은 것으로 둔다 — Windows copyFileSync는 원본 수정 시각을 옮겨, 캐시 4K가 720p보다 옛것으로 잘못 보일 수 있다(GA7 신선도 검사)
  const 예전 = new Date(Date.now() - 600_000);
  for (const id of 샷들) {
    fs.copyFileSync(v.p720, path.join(받음, `${id}_a.mp4`));
    fs.utimesSync(path.join(받음, `${id}_a.mp4`), 예전, 예전);
    res[id] = { id, run: id, key: `key ${id}`, titles: [`제목 ${id}`], account: 계정, projectUrl: res._projects[계정 === '77yuhbs' ? 'omni' : `omni@${계정}`], destFile: `${id}_a.mp4`, round: `${id}-0900`, accepted: true };
  }
  fs.writeFileSync(path.join(편폴더, '영상칸', 'flow', 'results.json'), JSON.stringify(res));
  const 상태칸 = path.join(base, '상태');
  fs.mkdirSync(상태칸);
  fs.writeFileSync(path.join(상태칸, 'flow_메일.json'), JSON.stringify({ yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 }));
  const f = path.join(상태칸, 'flow_계정.json');
  const 가짜 = path.join(base, 'fake-ego-browser.cjs');
  fs.writeFileSync(가짜, 가짜브라우저, 'utf8');
  const log = path.join(base, '호출.log');
  const 공간log = path.join(base, '공간.log');
  const 돌려 = (args, cfg = {}) => spawnSync(process.execPath, [TOOL, ...args], {
    encoding: 'utf8',
    env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: f, SYNK_FLOW_EGO_BROWSER: 가짜, FAKE_FLOW: JSON.stringify({ log, 공간log, ...cfg }) },
  });
  const 줄들 = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const 호출 = () => 줄들(log);
  const 공간닫음 = () => 줄들(공간log);
  const 기록 = () => 줄들(`${f}.jsonl`);
  const 적기 = (o) => fs.appendFileSync(`${f}.jsonl`, `${JSON.stringify(o)}\n`);
  const resf = path.join(편폴더, '영상칸', 'flow', 'results.json');
  const 장부 = () => JSON.parse(fs.readFileSync(resf, 'utf8'));
  const 장부쓰기 = (res) => fs.writeFileSync(resf, JSON.stringify(res));
  const vid = (id = 'S1') => path.join(편폴더, 'remotion', 'public', 'vid', `${id}.mp4`);
  const 치우기 = () => fs.rmSync(base, { recursive: true, force: true });
  return { base, 편폴더, 받음, 돌려, 호출, 공간닫음, 기록, 적기, 장부, 장부쓰기, vid, 치우기, v };
}

test('넣기 기본은 4K — _4k.mp4가 없으면 up4k로 받아 2160×3840을 확인하고 vid에 넣으며, 크레딧은 적되 오늘 샷 수는 늘리지 않는다', () => {
  const 판 = 사케판();
  try {
    const r = 판.돌려(['넣기', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.k4, 크레딧뒤: 4950 });
    assert.equal(r.status, 0, 출력(r));
    assert.match(r.stdout, /넣음 remotion\/public\/vid\/S1\.mp4 ← S1_a_4k\.mp4 \(2160x3840 · 4K\)/);
    assert.deepEqual(판.호출().map((x) => `${x.종류}:${x.계정}:${x.id}`), ['up4k:77yuhbs:S1']);
    assert.equal(fs.statSync(판.vid()).size, fs.statSync(판.v.k4).size);
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')));
    const 기록 = 판.기록();
    assert.equal(기록.length, 1, JSON.stringify(기록));
    assert.equal(기록[0].계정, '77yuhbs');
    assert.equal(기록[0].크레딧, 4950);
    assert.equal(기록[0].샷, undefined, '4K 업스케일은 일일 샷 수에 들지 않는다');
    // 라운드 파일에 그 판을 구운 계정 · 프로젝트 · key · 제목 · 4K 경로가 넘어간다
    const 라운드 = fs.readdirSync(path.join(판.편폴더, '영상칸', 'flow')).find((n) => /^_라운드_4k-S1_a-/.test(n));
    const v4 = JSON.parse(fs.readFileSync(path.join(판.편폴더, '영상칸', 'flow', 라운드), 'utf8').match(/^globalThis\.V4 = (.*);$/m)[1]);
    assert.deepEqual({ run: v4.run, 판: v4.판, key: v4.key, titles: v4.titles, projectUrl: v4.projectUrl, cost: v4.cost }, { run: 'S1', 판: 'a', key: 'key S1', titles: ['제목 S1'], projectUrl: 'https://flow.example/p77', cost: 50 });
    assert.match(v4.destPath, /영상칸\/받음\/S1_a_4k\.mp4$/);
  } finally { 판.치우기(); }
});

test('넣기 캐시 — 유효한 S1_a_4k.mp4가 있으면 브라우저 없이(0크레딧) 그대로 넣는다', () => {
  const 판 = 사케판();
  try {
    fs.copyFileSync(판.v.k4, path.join(판.받음, 'S1_a_4k.mp4'));
    const r = 판.돌려(['넣기', 판.편폴더, 'S1', 'a']);
    assert.equal(r.status, 0, 출력(r));
    assert.match(r.stdout, /← S1_a_4k\.mp4 \(2160x3840 · 4K 캐시\)/);
    assert.deepEqual(판.호출(), []);
    assert.ok(fs.existsSync(판.vid()));
    // 4k 명령도 캐시를 쓰고 브라우저를 열지 않는다
    const r2 = 판.돌려(['4k', 판.편폴더, 'S1']);
    assert.equal(r2.status, 0, 출력(r2));
    assert.match(r2.stdout, /이미 4K 있음 S1_a_4k\.mp4 \(2160x3840\) — 캐시 씀\(0크레딧\)/);
    assert.deepEqual(판.호출(), []);
  } finally { 판.치우기(); }
});

test('넣기 무음 강등 차단 — 4K가 실패하거나 720p가 _4k로 오면 종료 1로 vid를 만들지 않고, --원본 · --720p만 720p를 넣는다', () => {
  const 판 = 사케판();
  try {
    const r = 판.돌려(['넣기', 판.편폴더, 'S1'], { 실패: ['up4k:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stderr, /4K 업스케일 실패로 넣기를 멈춤\(긴급히 720p 원본만 넣으려면 --원본\)/);
    assert.equal(fs.existsSync(판.vid()), false);
    const r2 = 판.돌려(['넣기', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.p720 });
    assert.equal(r2.status, 1, 출력(r2));
    assert.match(r2.stderr, /S1_a_4k\.mp4를 못 받음\(받은 파일 720x1280 — 4K로 치지 않음\)/);
    assert.equal(fs.existsSync(판.vid()), false);
    // 720p가 _4k 자리에 남아도 다음 넣기가 4K로 치지 않는다
    const r3 = 판.돌려(['넣기', 판.편폴더, 'S1']);
    assert.equal(r3.status, 1, 출력(r3));
    assert.match(r3.stderr, /4K 9:16이 아님\(720x1280\)/);
    assert.equal(fs.existsSync(판.vid()), false);
    const 앞호출 = 판.호출().length;
    for (const 깃 of ['--원본', '--720p']) {
      fs.rmSync(판.vid(), { force: true });
      const o = 판.돌려(['넣기', 판.편폴더, 'S1', 깃]);
      assert.equal(o.status, 0, 출력(o));
      assert.match(o.stdout, /넣음 remotion\/public\/vid\/S1\.mp4 ← S1_a\.mp4 \(720x1280 · 720p 원본\)/);
      assert.equal(fs.statSync(판.vid()).size, fs.statSync(판.v.p720).size);
    }
    assert.equal(판.호출().length, 앞호출, '--원본 · --720p는 브라우저를 열지 않는다');
    // --원본은 넣기에만, 모르는 깃발은 사용법 오류
    assert.equal(판.돌려(['4k', 판.편폴더, 'S1', '--원본']).status, 2);
    assert.equal(판.돌려(['점검', 판.편폴더, '--720p']).status, 2);
    assert.equal(판.돌려(['넣기', 판.편폴더, 'S1', '--4k']).status, 2);
  } finally { 판.치우기(); }
});

test('4k 배치 — 판을 차례로 받고, 첫 판에서 「비정상적인 활동」이 뜨면 세션을 재부팅하고 둘째 판을 부르지 않으며(경고 기록), 바로 다시 실행하면 쉼 없이 받는다', () => {
  const 판 = 사케판({ 샷들: ['S1', 'S2'] });
  try {
    const r = 판.돌려(['4k', 판.편폴더, 'S1:a', 'S2:a'], { 가짜4k원본: 판.v.k4 });
    assert.equal(r.status, 0, 출력(r));
    assert.deepEqual(판.호출().map((x) => x.id), ['S1', 'S2']);
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')) && fs.existsSync(path.join(판.받음, 'S2_a_4k.mp4')));
  } finally { 판.치우기(); }
  const 판2 = 사케판({ 샷들: ['S1', 'S2'] });
  try {
    const r = 판2.돌려(['4k', 판2.편폴더, 'S1:a', 'S2:a'], { 경고: ['up4k:77yuhbs:S1'], 가짜4k원본: 판2.v.k4 });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판2.호출().map((x) => x.id), ['S1']);
    assert.match(r.stdout, /S1_a 77yuhbs 「비정상적인 활동」 — 해당 Flow ego 세션 재부팅 후 이번 4K 묶음을 멈춤/);
    assert.deepEqual(판2.공간닫음().map((x) => x.이름), [공간이름(판2.편폴더)], '이 편 공간만 한 번 닫는다(끝에서 또 닫지 않음)');
    assert.equal(판2.기록().filter((x) => x.계정 === '77yuhbs' && Number.isFinite(x.경고)).length, 1);
    assert.equal(fs.existsSync(path.join(판2.받음, 'S2_a_4k.mp4')), false);
    const 다시 = 판2.돌려(['4k', 판2.편폴더, 'S1:a', 'S2:a'], { 가짜4k원본: 판2.v.k4 });
    assert.equal(다시.status, 0, 출력(다시));
    assert.deepEqual(판2.호출().map((x) => x.id), ['S1', 'S1', 'S2']);
  } finally { 판2.치우기(); }
});

test('4k 안전 관문 — 바닥(340 − 50 < 300) · 다른 계정 고정은 브라우저 없이 막고, 오늘 12샷을 다 썼거나 경고 이력이 있는 계정은 4K를 허용한다', () => {
  const now = Date.now();
  const 막힘 = (준비, 글, 더 = []) => {
    const 판 = 사케판();
    try {
      준비(판);
      const r = 판.돌려(['4k', 판.편폴더, 'S1', ...더], { 가짜4k원본: 판.v.k4 });
      assert.equal(r.status, 1, 출력(r));
      assert.match(r.stderr, 글);
      assert.deepEqual(판.호출(), []);
      assert.equal(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')), false);
    } finally { 판.치우기(); }
  };
  막힘((판) => 판.적기({ 계정: '77yuhbs', 크레딧: 340, 크레딧때: now }), /77yuhbs 크레딧 340 — 4K 50을 쓰면 바닥 300 밑/);
  // 기록의 계정과 --계정이 다르면 추정하지 않고 막는다
  막힘(() => {}, /77yuhbs 계정에서 구운 판/, ['--계정', 'unmet23']);
  const 판 = 사케판();
  try {
    판.적기({ 계정: '77yuhbs', 크레딧: 5000, 크레딧때: now });
    for (let i = 0; i < 12; i += 1) 판.적기({ 계정: '77yuhbs', 사용때: now - i * 10, 샷: 1 });
    for (const x of ['77yuhbs', '77yuhbs', 'unmet23', 'yuhobuilds']) 판.적기({ 계정: x, 경고: now - 60_000 });
    const r = 판.돌려(['4k', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.k4 });
    assert.equal(r.status, 0, 출력(r));
    assert.deepEqual(판.호출().map((x) => x.종류), ['up4k']);
    assert.match(r.stdout, /4K 받음 S1_a_4k\.mp4 \(2160x3840\)/);
  } finally { 판.치우기(); }
});

/* ── GPT 6.2 Sol 교차 검수 GA1~GA14 회귀(12-09) ── */
const 매치 = require('../tools/플로우영상/up4k-match.cjs');
const { 캐시4k검사, matchesExpected4kDownloadName, mp4머리확인 } = require('../tools/플로우영상.js');
const UP4K_URL = pathToFileURL(path.join(__dirname, '..', 'tools', '플로우영상', 'up4k.mjs')).href;
const 기대제목 = 'Mongle squashes flat at table';
const 기대4k이름 = 'Mongle_squashes_flat_at_table_39d22114_4K.mp4';

test('GA11 · GA13 · GA1 — 빈칸 천 단위 값 · 결제 낱말은 거절, 4K는 2160×3840 비율 오차 0.002 안, 다운로드 이름은 「_4K」와 제목이 맞아야 한다(단위)', () => {
  const 빈칸 = pick4kMenuItem(['4K 업스케일 · 1 050크레딧']);
  assert.equal(빈칸.ok, false, '「1 050」을 50으로 읽지 않는다');
  assert.match(빈칸.reason, /상한 50크레딧을 넘음/);
  assert.equal(pick4kMenuItem(['4K 업스케일 · 1\u00A0050크레딧']).ok, false, 'NBSP 천 단위');
  assert.equal(pick4kMenuItem(['4K 업스케일 · 1\u202F050 credits']).ok, false, '좁은 NBSP 천 단위');
  assert.equal(pick4kMenuItem(['4K 업스케일 · 1.050크레딧']).ok, false, '점 천 단위(모호)는 1.05로 읽지 않는다');
  assert.equal(pick4kMenuItem(['4K 업스케일 · 50크레딧 · 결제']).ok, false);
  for (const 말 of ['구매', '충전', 'Buy', 'Pay now', 'Billing', 'purchase']) assert.equal(pick4kMenuItem([`4K upscale · 50 credits · ${말}`]).ok, false, 말);
  assert.equal(pick4kMenuItem(['4K 업스케일 · 30크레딧 · 50크레딧']).ok, false, '값이 둘이면 모호');
  assert.equal(pick4kMenuItem(['4K 업스케일 · 50크레딧']).cost, 50);
  assert.equal(pick4kMenuItem(['4K upscale · 50 credits']).cost, 50);
  assert.equal(isValid4kDims(2160, 3840), true);
  assert.equal(isValid4kDims(2160, 3800), false, '40px 모자람(비율 차 0.0059)');
  assert.equal(isValid4kDims(2140, 3840), false);
  assert.equal(isValid4kDims(3840, 2160), false, '가로형');
  assert.equal(isValid4kDims(4320, 7680), true, '8K 세로도 4K 이상 9:16');
  assert.equal(matchesExpected4kDownloadName(기대4k이름, [기대제목]), true);
  assert.equal(matchesExpected4kDownloadName('Mongle_squashes_flat_at_table_39d22114_4K (1).mp4', [기대제목]), true, '겹친 이름');
  assert.equal(matchesExpected4kDownloadName('other_clip_4K.mp4', [기대제목]), false, '다른 샷의 4K');
  assert.equal(matchesExpected4kDownloadName('unrelated.mp4', [기대제목]), false);
  assert.equal(matchesExpected4kDownloadName('unrelated.mp4', []), false, '「_4K」 없는 mp4는 제목이 없어도 아님');
  assert.equal(matchesExpected4kDownloadName('anything_4K.mp4', []), true, '제목이 없으면 「_4K」 표식만');
  assert.equal(matchesExpected4kDownloadName('Mongle_squashes_flat_at_table_4K.mp4.crdownload', [기대제목]), false);
  // 상세 주소의 카드 id — 앞의 프로젝트 uuid를 집지 않는다(GA3)
  const 프로젝트 = '11111111-2222-3333-4444-555555555555';
  const 카드 = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  assert.equal(매치.editIdFromUrl(`https://labs.google/fx/ko/tools/flow/project/${프로젝트}/edit/${카드}?x=1`), 카드);
  assert.equal(매치.editIdFromUrl(`https://labs.google/fx/ko/tools/flow/project/${프로젝트}`), null);
  assert.equal(매치.MIN_4K_LONG_SIDE, 3840);
  // mp4 머리
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '플로우머리-'));
  try {
    const a = path.join(d, 'a.mp4'); const b = path.join(d, 'b.mp4'); const c = path.join(d, 'c.mp4');
    fs.writeFileSync(a, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)]));
    fs.writeFileSync(b, Buffer.from('PK\u0003\u0004 not mp4'));
    fs.writeFileSync(c, Buffer.alloc(3));
    assert.deepEqual([mp4머리확인(a), mp4머리확인(b), mp4머리확인(c), mp4머리확인(path.join(d, '없음.mp4'))], [true, false, false, false]);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

/** lib.mjs를 자식 프로세스에서 불러 code를 돌린다(시험용 받기 잠금 자리) */
function lib돌리기(편폴더, code, env = {}) {
  return spawnSync(process.execPath, ['--input-type=module', '-e',
    `globalThis.V4 = { 편: ${JSON.stringify(편폴더)} }; const L = await import(${JSON.stringify(LIB_URL)}); ${code}`,
  ], { encoding: 'utf8', env: { ...깨끗한env(), ...env } });
}

test('20분 넘게 끊긴 실행은 잠금을 더는 갱신하지 못한다(2026-12-14 E66 s3 — 남은 실행이 받기 잠금을 47분 쥠)', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우잠금-'));
  const lock = path.join(base, 'notes', 'ego_받기.lock');
  try {
    const r = lib돌리기(base, `
      const fs = await import('node:fs');
      const 쥠 = (분) => { const t = 'flow4k-1-' + (Date.now() - 분 * 60000) + '-ab12'; fs.mkdirSync(L.DL_LOCK.replace(/[^/]+$/, ''), { recursive: true }); fs.writeFileSync(L.DL_LOCK, 'labvt ' + t + ' s3_b x'); return t; };
      const 젊음 = L.touchDlLock(쥠(10));
      const 늙음 = L.touchDlLock(쥠(30));
      console.log('@@' + JSON.stringify({ 젊음, 늙음 }));
    `, { SYNK_FLOW_DL_LOCK: lock });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout.split('\n').find((l) => l.startsWith('@@')).slice(2)), { 젊음: true, 늙음: false });
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('GA4 — 받기 잠금은 실행마다 고유 토큰이고, 다른 토큰의 잠금은 지우지 않는다(lib.mjs 단위)', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우잠금-'));
  const lock = path.join(base, 'notes', 'ego_받기.lock');
  try {
    const r = lib돌리기(base, `
      const fs = await import('node:fs');
      const page = { waitForTimeout: async () => {} };
      const out = {};
      out.dl = L.DL_LOCK;
      const t1 = await L.takeDlLock(page, 'r', 'S1');
      out.t1 = t1;
      // 720p 받기가 늦게 끝나 finally를 돌 때 이미 다른 실행(4K)이 잠금을 쥐고 있는 경우를 흉내: 잠금 글을 다른 토큰으로 바꾼다
      fs.writeFileSync(L.DL_LOCK, 'labvt flow4k-other-1 S1_a 2026-12-09');
      out.drop1 = L.dropDlLock(t1);
      out.drop0 = L.dropDlLock();
      out.exists = fs.existsSync(L.DL_LOCK);
      out.touchOther = L.touchDlLock(t1);
      // 남이 쥔 잠금을 2초(한 번) 기다려도 못 잡으면 false
      out.wait = await L.takeDlLock(page, 'r', 'S2', null, 2);
      out.drop2 = L.dropDlLock('flow4k-other-1');
      out.gone = !fs.existsSync(L.DL_LOCK);
      const t2 = await L.takeDlLock(page, 'r', 'S3');
      out.t2 = t2;
      out.head = fs.readFileSync(L.DL_LOCK, 'utf8').split(' ').slice(0, 3).join(' ');
      out.drop3 = L.dropDlLock(t2);
      console.log('@@' + JSON.stringify(out));
    `, { SYNK_FLOW_DL_LOCK: lock });
    assert.equal(r.status, 0, r.stderr);
    const o = JSON.parse(r.stdout.split('\n').find((l) => l.startsWith('@@')).slice(2));
    assert.equal(path.resolve(o.dl), path.resolve(lock), '시험은 실제 공유 잠금을 건드리지 않는다');
    assert.match(o.t1, /^flow-\d+-\d+-[a-z0-9]+$/);
    assert.notEqual(o.t1, o.t2);
    assert.equal(o.drop1, false, '지난 토큰의 finally가 새 4K 잠금을 지우지 않는다');
    assert.equal(o.drop0, false, '토큰 없는 해제는 아무것도 지우지 않는다');
    assert.equal(o.exists, true);
    assert.equal(o.touchOther, false);
    assert.equal(o.wait, false);
    assert.equal(o.drop2, true);
    assert.equal(o.gone, true);
    assert.equal(o.head, `labvt ${o.t2} S3`);
    assert.equal(o.drop3, true);
    assert.equal(fs.existsSync(lock), false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('GA6 — saveResKey는 여러 실행이 동시에 써도 자기 키만 합쳐 다른 샷의 upscale4k와 기록을 지우지 않는다(lib.mjs 단위)', async () => {
  const { spawn } = require('node:child_process');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우장부-'));
  const flow = path.join(base, '영상칸', 'flow');
  fs.mkdirSync(flow, { recursive: true });
  const resf = path.join(flow, 'results.json');
  fs.writeFileSync(resf, JSON.stringify({ _projects: { omni: 'P' }, S1: { id: 'S1' }, S2: { id: 'S2', upscale4k: { dest: 'old' } } }));
  const 시작 = Date.now() + 1500;
  const 일꾼 = (code) => new Promise((resolve) => {
    const c = spawn(process.execPath, ['--input-type=module', '-e',
      `globalThis.V4 = { 편: ${JSON.stringify(base)} }; const L = await import(${JSON.stringify(LIB_URL)}); while (Date.now() < ${시작}); ${code}`,
    ], { env: 깨끗한env() });
    let err = '';
    c.stderr.on('data', (b) => { err += b; });
    c.on('close', (status) => resolve({ status, err }));
  });
  const N = 40;
  try {
    const rs = await Promise.all([
      // clip처럼 S1을 거듭 고쳐 쓴다
      일꾼(`for (let i = 0; i < ${N}; i++) L.saveResKey('S1', (cur) => ({ ...(cur || {}), n: ((cur && cur.n) || 0) + 1 }));`),
      // up4k처럼 S2에 upscale4k만 합친 뒤 S2를 거듭 고친다
      일꾼(`L.saveResKey('S2', (cur) => ({ ...(cur || {}), upscale4k: { dest: 'S2_a_4k.mp4', size: 7 } })); for (let i = 0; i < ${N}; i++) L.saveResKey('S2', (cur) => ({ ...(cur || {}), m: ((cur && cur.m) || 0) + 1 }));`),
      일꾼(`for (let i = 0; i < ${N}; i++) L.saveResKey('S3', (cur) => ({ ...(cur || {}), n: ((cur && cur.n) || 0) + 1 }));`),
    ]);
    for (const r of rs) assert.equal(r.status, 0, r.err);
    const res = JSON.parse(fs.readFileSync(resf, 'utf8'));
    assert.deepEqual(res._projects, { omni: 'P' });
    assert.equal(res.S1.n, N);
    assert.equal(res.S3.n, N);
    assert.equal(res.S2.m, N);
    assert.deepEqual(res.S2.upscale4k, { dest: 'S2_a_4k.mp4', size: 7 }, '다른 실행이 쓴 upscale4k가 남는다');
    assert.deepEqual(fs.readdirSync(flow).filter((n) => /\.lock$|\.tmp$/.test(n)), [], '잠금 · 임시 파일이 남지 않는다');
    // 15초 넘은 주인 없는 잠금은 치우고 쓴다
    fs.writeFileSync(`${resf}.lock`, 'dead');
    const 옛 = new Date(Date.now() - 20_000);
    fs.utimesSync(`${resf}.lock`, 옛, 옛);
    const ok = lib돌리기(base, `L.saveResKey('S4', () => ({ id: 'S4' })); console.log('ok');`);
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(JSON.parse(fs.readFileSync(resf, 'utf8')).S4.id, 'S4');
    // 깨진 장부는 {}로 읽고 덮지 않는다 — 던지고 그대로 둔다
    fs.writeFileSync(resf, '{"S1": {"id": "S1"');
    const bad = lib돌리기(base, `try { L.saveResKey('S5', () => ({ id: 'S5' })); console.log('wrote'); } catch (e) { console.log('threw ' + e.message); }`);
    assert.match(bad.stdout, /threw .*results\.json을 못 읽어 덮지 않음/);
    assert.equal(fs.readFileSync(resf, 'utf8'), '{"S1": {"id": "S1"');
    assert.equal(fs.existsSync(`${resf}.lock`), false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

/* 진짜 tools/플로우영상/up4k.mjs를 모의 taskSpace · page로 돌린다(GA14 · GA1 · GA3 · GA8 · GA10 · GA12).
 * 모의 page.evaluate는 넘어온 함수 글의 고유 낱말로 어느 화면 읽기인지 가려 정해 둔 답을 준다. 장면(JSON):
 *   { v4, 크레딧, 크레딧뒤, 메뉴, editUrl, 상세단추, 본문: { project, detail, wait }, 받기: { 종류: '사건' | '폴더', 파일, 파일들: [{ 이름, 원본 }] }, 자라는파일, 가상시계 } */
const up4k모의 = `
import fs from 'node:fs';
import path from 'node:path';
const sc = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const 기록 = { clicks: [], keys: [], detailPolls: 0, unknown: [], accountOpens: 0, 잠금중크레딧: [], 크레딧잠금중: [], 상세본문: 0, 순서: [] };
const 크레딧잠금 = path.join(path.dirname(process.env.SYNK_FLOW_DL_LOCK), 'flow_credit_77yuhbs.lock');
const 진짜때 = Date.now.bind(Date);
let 가상 = 0;
if (sc.가상시계) Date.now = () => 진짜때() + 가상;
let 국면 = 'project';
let 사건풀기 = null;
const 사건 = new Promise((r) => { 사건풀기 = r; });
const 받기폴더 = path.join(process.env.USERPROFILE, 'Downloads');
const 자라기 = () => {
  if (!sc.자라는파일 || 국면 !== 'wait') return;
  const f = path.join(받기폴더, sc.자라는파일);
  fs.appendFileSync(f, Buffer.alloc(1024));
  const t = new Date(Date.now());
  fs.utimesSync(f, t, t);
};
const 누름 = () => {
  국면 = 'wait';
  const b = sc.받기 || {};
  if (b.종류 === '사건') 사건풀기({ suggestedFilename: () => path.basename(b.파일), saveAs: async (p) => fs.copyFileSync(b.파일, p) });
  if (b.종류 === '폴더') for (const x of b.파일들 || []) { const p = path.join(받기폴더, x.이름); fs.copyFileSync(x.원본, p); const t = new Date(Date.now()); fs.utimesSync(p, t, t); }
  if (sc.자라는파일) { fs.writeFileSync(path.join(받기폴더, sc.자라는파일), Buffer.alloc(300000)); 자라기(); }
};
const page = {
  label: 'p1',
  async cdp(method) {
    if (method === 'Browser.getWindowForTarget') return { windowId: 1, bounds: { windowState: 'normal' } };
    if (method === 'Page.captureScreenshot') return { data: '' };
    return {};
  },
  async goto(u) { if (u === sc.v4.projectUrl) 국면 = 국면 === 'wait' ? 'back' : 'project'; },
  async waitForLoadState() {},
  async screenshot() {},
  async waitForTimeout(ms) {
    기록.순서.push('wait:' + ms + ':' + 국면);
    if (sc.가상시계) { 가상 += ms; 자라기(); await new Promise((r) => setImmediate(r)); }
    else await new Promise((r) => setTimeout(r, Math.min(ms, 2)));
  },
  keyboard: { async press(k) { 기록.keys.push(k); } },
  mouse: { async click() {}, async move() {} },
  waitForEvent() { return 사건; },
  async click(sel) {
    기록.clicks.push(sel);
    기록.순서.push('click:' + sel);
    if (sel === '[data-synk-open-edit="1"]') 국면 = 'detail';
    if (sel === '[data-synk-dlmenu="1"]') 국면 = 'menu';
    if (sel === '[data-synk-up4k="1"]') 누름();
  },
  async evaluate(fn) {
    const s = String(fn);
    const 한줄 = s.replace(/\\s+/g, '');
    if (s.includes('window.__synkHits = []')) return undefined;
    if (한줄 === '()=>innerHeight') return 900;
    if (s.includes('__synkHits.length')) return false;
    if (s.includes('[role=alert]')) {
      if (국면 === 'detail') { 기록.상세본문 += 1; if (sc.본문늦게 != null && 기록.상세본문 <= sc.본문늦게) return ''; }
      return (sc.본문 || {})[국면] || '';
    }
    if (s.includes('data-synk-open-edit')) return sc.카드 || { ok: true, n: 1, mode: 'classic', batches: 1 };
    if (s.includes('div.batch-container') && s.includes('설정 트리거')) return true;
    if (s.includes('프레임 이미지 선택')) return false;
    if (s.includes('creditBand') && s.includes('location.href')) return { creditBand: false, dialogs: 0, url: sc.v4.projectUrl };
    if (s.includes('data-synk-acct')) { 기록.accountOpens += 1; return { n: 1, list: [] }; }
    if (s.includes('Google Flow 크레딧')) {
      기록.잠금중크레딧.push(fs.existsSync(process.env.SYNK_FLOW_DL_LOCK));
      기록.크레딧잠금중.push(fs.existsSync(크레딧잠금));
      const c = 기록.accountOpens >= 2 && sc.크레딧뒤 != null ? sc.크레딧뒤 : sc.크레딧;
      return { email: '77yuhbs@gmail.com', credits: String(c), watermark: null, watermarkText: false, closeBtn: 1, dialogs: 0, creditBand: false };
    }
    if (s.includes('계정 패널 닫기') && s.includes('.length')) return 1;
    if (s.includes('[role=dialog]') && s.includes('.length')) return 0;
    if (s.includes('scrollBy')) return undefined;
    if (s.includes('location.href') && s.includes('미디어 다운로드')) {
      기록.detailPolls += 1;
      return { url: 국면 === 'detail' ? sc.editUrl : sc.v4.projectUrl, dl: sc.상세단추 !== false };
    }
    if (s.includes('data-synk-dlmenu')) return sc.메뉴단추 == null ? 1 : sc.메뉴단추;
    if (s.includes('data-synk-up4k')) return { ok: true };
    if (s.includes('[role=menuitem]')) { 기록.순서.push('menuRead'); return sc.메뉴 || []; }
    기록.unknown.push(s.slice(0, 80));
    return undefined;
  },
};
globalThis.taskSpace = async () => ({ spaceId: 'fake-space', pages: async () => [page], page: () => page, finish: async () => {} });
globalThis.V4 = sc.v4;
await import(sc.up4k);
console.log('@@' + JSON.stringify(기록));
`;

/** 4K 실행기 모의 편 — 받음/S1_a.mp4(720p) · 결과 장부 · 다운로드 폴더 · 시험용 받기 잠금을 둔다 */
function up4k판() {
  const v = 가짜영상();
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우up4k-'));
  const 편폴더 = path.join(base, 'LAB_가_mn_20261209');
  const 받음 = path.join(편폴더, '영상칸', '받음');
  const flow = path.join(편폴더, '영상칸', 'flow');
  const 집 = path.join(base, 'home');
  const 받기폴더 = path.join(집, 'Downloads');
  for (const d of [받음, flow, 받기폴더]) fs.mkdirSync(d, { recursive: true });
  fs.copyFileSync(v.p720, path.join(받음, 'S1_a.mp4'));
  fs.copyFileSync(v.p720, path.join(받음, 'S1_b.mp4'));
  const projectUrl = 'https://labs.google/fx/ko/tools/flow/project/11111111-2222-3333-4444-555555555555';
  const 카드id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const editUrl = `${projectUrl}/edit/${카드id}`;
  fs.writeFileSync(path.join(flow, 'results.json'), JSON.stringify({ _projects: { omni: projectUrl }, S1: { id: 'S1', destFile: 'S1_a.mp4' }, S1r2: { id: 'S1', destFile: 'S1_b.mp4' }, S2: { id: 'S2' } }));
  // 업스케일 크기 문턱(200KB)을 넘게 4K mp4 뒤에 free 상자를 붙인다(mp4로 그대로 읽힌다)
  const 큰4k = path.join(base, 'big4k.mp4');
  const 덧 = Buffer.alloc(260000);
  덧.writeUInt32BE(덧.length, 0);
  덧.write('free', 4, 'latin1');
  fs.writeFileSync(큰4k, Buffer.concat([fs.readFileSync(v.k4), 덧]));
  const 모의 = path.join(base, 'up4k모의.mjs');
  fs.writeFileSync(모의, up4k모의, 'utf8');
  const lock = path.join(base, 'notes', 'ego_받기.lock');
  let n = 0;
  const 돌려 = (장면) => {
    n += 1;
    const 판 = 장면.판 || 'a';
    const v4 = {
      편: 편폴더.split(path.sep).join('/'), round: `4k-S1_${판}-t${n}`, id: 'S1', 판, run: 장면.run || 'S1', key: 'key S1', titles: [기대제목],
      account: '77yuhbs', projectUrl, destPath: path.join(받음, `S1_${판}_4k.mp4`).split(path.sep).join('/'), cost: 50,
      ...(장면.downloadName ? { downloadName: 장면.downloadName } : {}),
    };
    const 장면파일 = path.join(base, `장면${n}.json`);
    fs.writeFileSync(장면파일, JSON.stringify({ editUrl, 크레딧: 5000, 메뉴: ['720p 원본 크기', '4K 업스케일 · 50크레딧'], ...장면, v4, up4k: UP4K_URL }));
    const r = spawnSync(process.execPath, [모의, 장면파일], {
      encoding: 'utf8', timeout: 120000,
      env: { ...깨끗한env(), USERPROFILE: 집, HOME: 집, SYNK_FLOW_DL_LOCK: lock, SYNK_FLOW_ACCOUNTS: path.join(base, '상태', 'flow_계정.json') },
    });
    const 줄 = r.stdout.split(/\r?\n/).filter((l) => l.startsWith('{')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const 기록줄 = r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@'));
    return { r, 줄, 기록: 기록줄 ? JSON.parse(기록줄.slice(2)) : null, 끝: 줄.find((s) => s.step === '끝') || {}, 오류: (줄.find((s) => s.step === '오류') || {}).e || '' };
  };
  const 장부 = () => JSON.parse(fs.readFileSync(path.join(flow, 'results.json'), 'utf8'));
  const 치우기 = () => fs.rmSync(base, { recursive: true, force: true });
  return { base, 편폴더, 받음, flow, 받기폴더, 큰4k, 카드id, editUrl, projectUrl, lock, 돌려, 장부, 치우기, v };
}
const 모의출력 = (x) => `${x.r.stdout}\n${x.r.stderr}`;

test('GA14 — 진짜 up4k.mjs: 720p가 4K 자리로 받아지면 임시 파일을 치우고(섞임 보존) destPath를 만들지 않으며 받기 잠금을 푼다', () => {
  const 판 = up4k판();
  try {
    const x = 판.돌려({ 받기: { 종류: '사건', 파일: 판.v.p720 } });
    assert.equal(x.r.status, 0, 모의출력(x));
    assert.deepEqual(x.기록.unknown, [], '모의가 모르는 화면 읽기가 없어야 함');
    assert.match(x.오류, /받은 파일이 4K 9:16이 아님\(720x1280\)/, 모의출력(x));
    assert.equal(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')), false);
    assert.deepEqual(fs.readdirSync(판.받음).filter((n) => /\.tmp/.test(n)), [], '임시 파일이 남지 않는다');
    assert.equal(fs.readdirSync(path.join(판.flow, 'zip')).filter((n) => /^_섞임_4k_S1_a_/.test(n)).length, 1, '섞인 파일은 진단용으로 zip에 보존');
    assert.equal(fs.existsSync(판.lock), false, '받기 잠금을 푼다');
    assert.ok(x.줄.some((s) => s.step === '작업 공간 엶'), 'GA5 판별용 「작업 공간 엶」 줄');
    // 크레딧 읽기는 받기 잠금 안에서(GA2): 계정 창을 읽는 순간 잠금이 있고, 「프로젝트」 확인 뒤에 읽는다
    assert.deepEqual(x.기록.잠금중크레딧, [true]);
    const 순서 = x.줄.map((s) => s.step);
    assert.ok(순서.indexOf('크레딧 업스케일 전 S1_a') > 순서.indexOf('프로젝트'));
    assert.equal(판.장부().S1.upscale4k, undefined);
  } finally { 판.치우기(); }
});

test('GA3 · GA6 · GA7 — 진짜 up4k.mjs: 같은 카드(/edit/<id>)를 다른 판 이름으로 다시 유료로 누르지 않고, 받은 4K는 장부 키에 원본 지문과 함께 합쳐 적는다', () => {
  const 판 = up4k판();
  try {
    const a = 판.돌려({ 받기: { 종류: '사건', 파일: 판.큰4k }, 크레딧뒤: 4950 });
    assert.equal(a.r.status, 0, 모의출력(a));
    assert.equal(a.오류, '', 모의출력(a));
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')));
    assert.ok(fs.existsSync(path.join(판.flow, `edit_${판.카드id}_4k.submit.lock`)), '카드 id 접수 잠금');
    assert.ok(fs.existsSync(path.join(판.flow, 'S1_a_4k.submit.lock')), '옛 판 이름 잠금도 남긴다(무료 다시 받기 판별)');
    assert.equal(fs.existsSync(path.join(판.flow, '11111111-2222-3333-4444-555555555555_4k.submit.lock')), false);
    const res = 판.장부();
    assert.deepEqual(Object.keys(res).sort(), ['S1', 'S1r2', 'S2', '_projects'].sort(), '다른 키를 지우지 않는다');
    const u = res.S1.upscale4k;
    assert.equal(res.S1.destFile, 'S1_a.mp4');
    assert.deepEqual({ w: u.width, h: u.height, cost: u.costQuoted, editUuid: u.editUuid, before: u.creditsBefore, after: u.creditsAfter },
      { w: 2160, h: 3840, cost: 50, editUuid: 판.카드id, before: 5000, after: 4950 });
    assert.equal(u.sourceSize, fs.statSync(path.join(판.받음, 'S1_a.mp4')).size);
    assert.ok(Number.isFinite(u.sourceMtimeMs));
    assert.equal(fs.existsSync(판.lock), false);
    assert.deepEqual(a.기록.잠금중크레딧, [true, true], '업스케일 전 · 끝 크레딧 모두 받기 잠금 안에서 읽는다(GA2)');
    // 같은 카드를 판 b(S1r2) 이름으로 다시 — 유료 메뉴면 누르지 않고 멈춘다
    const b = 판.돌려({ 판: 'b', run: 'S1r2', 받기: { 종류: '사건', 파일: 판.큰4k } });
    assert.equal(b.r.status, 0, 모의출력(b));
    assert.match(b.오류, /이미 4K 업스케일을 한 번 누름\(중복 과금 방지\).*edit_aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee_4k\.submit\.lock/);
    assert.equal(b.기록.clicks.includes('[data-synk-up4k="1"]'), false, '두 번째 판에서는 4K 항목을 누르지 않는다');
    assert.equal(fs.existsSync(path.join(판.받음, 'S1_b_4k.mp4')), false);
    assert.equal(fs.existsSync(판.lock), false);
  } finally { 판.치우기(); }
});

test('GA8 — 진짜 up4k.mjs: 상세 화면에 다운로드 단추 없이 「비정상적인 활동」이 뜨면 20초 시간 넘김 전에 그 경고로 멈춘다', () => {
  const 판 = up4k판();
  try {
    const x = 판.돌려({ 상세단추: false, 본문: { detail: '비정상적인 활동이 감지되었습니다. 잠시 후 다시 시도하세요.' } });
    assert.equal(x.r.status, 0, 모의출력(x));
    assert.match(x.오류, /멈춤 — 「비정상적인 활동」\(상세 대기\)/, 모의출력(x));
    assert.doesNotMatch(x.오류, /20초 안에/);
    assert.ok(x.기록.detailPolls <= 2, `상세 대기 ${x.기록.detailPolls}번 — 2초 안에 멈춰야 함`);
    assert.equal(x.기록.clicks.includes('[data-synk-up4k="1"]'), false);
    assert.equal(fs.existsSync(판.lock), false);
    // 상세는 열렸는데 메뉴 단추가 가려져(0개) 그때 경고가 뜨면 「단추가 0개」 대신 경고로 멈춘다
    // 상세 하이드레이션 2500ms 대기 뒤 「상세 안정화」 점검이 메뉴 열기보다 먼저 경고를 읽으므로, 그 단계에서 멈추는 것도 정상이다
    const y = 판.돌려({ 메뉴단추: 0, 본문늦게: 1, 본문: { detail: '비정상적인 활동이 감지되었습니다' } });
    assert.match(y.오류, /멈춤 — 「비정상적인 활동」\((상세 안정화|메뉴 열기)\)/, 모의출력(y));
    assert.doesNotMatch(y.오류, /단추가 0개/);
  } finally { 판.치우기(); }
});

test('진짜 up4k.mjs: 상세가 열린 뒤 하이드레이션 2500ms를 기다린 다음 메뉴를 열고, 메뉴가 읽힌 뒤 500ms 안정화를 거쳐 4K를 눌러 정상으로 받는다', () => {
  const 판 = up4k판();
  try {
    const x = 판.돌려({ 받기: { 종류: '사건', 파일: 판.큰4k }, 크레딧뒤: 4950 });
    assert.equal(x.r.status, 0, 모의출력(x));
    assert.equal(x.오류, '', 모의출력(x));
    const 순 = x.기록.순서;
    const 상세대기 = 순.indexOf('wait:2500:detail');
    const 메뉴열기 = 순.indexOf('click:[data-synk-dlmenu="1"]');
    const 첫읽기 = 순.indexOf('menuRead');
    const 누름 = 순.indexOf('click:[data-synk-up4k="1"]');
    assert.ok(상세대기 >= 0, `상세 하이드레이션 2500ms 대기가 없음: ${순.join(' ')}`);
    assert.ok(상세대기 < 메뉴열기, '2500ms 대기는 메뉴 단추를 누르기 전');
    assert.ok(첫읽기 > 메뉴열기 && 누름 > 첫읽기, 순.join(' '));
    assert.deepEqual(순.slice(첫읽기 + 1, 누름).filter((e) => e.startsWith('wait:')), ['wait:500:menu'], '메뉴가 읽힌 뒤 4K를 누르기 전에 500ms 안정화 한 번');
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')), '4K 파일을 받는다');
    assert.equal(판.장부().S1.upscale4k.width, 2160);
    assert.equal(fs.existsSync(판.lock), false);
  } finally { 판.치우기(); }
});

test('GA10 — 진짜 up4k.mjs: 잔액 300에서 「4K 업스케일링됨」(0크레딧)은 바닥에 막히지 않고 받아 저장하며, 50크레딧 항목은 누르기 전에 바닥으로 멈춘다', () => {
  const 판 = up4k판();
  try {
    const 유료 = 판.돌려({ 크레딧: 300, 받기: { 종류: '사건', 파일: 판.큰4k } });
    assert.match(유료.오류, /Flow 크레딧 바닥\(77yuhbs\): 남은 300 − 4K 50 < 300/, 모의출력(유료));
    assert.equal(유료.기록.clicks.includes('[data-synk-up4k="1"]'), false);
    assert.equal(fs.existsSync(path.join(판.flow, `edit_${판.카드id}_4k.submit.lock`)), false, '누르지 않았으니 접수 잠금도 없다');
    const 무료 = 판.돌려({ 크레딧: 300, 메뉴: ['720p 원본 크기', '4K 업스케일링됨'], 받기: { 종류: '사건', 파일: 판.큰4k } });
    assert.equal(무료.오류, '', 모의출력(무료));
    assert.ok(무료.기록.clicks.includes('[data-synk-up4k="1"]'));
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')));
    assert.equal(판.장부().S1.upscale4k.costQuoted, 0);
    assert.equal(fs.existsSync(path.join(판.flow, `edit_${판.카드id}_4k.submit.lock`)), false, '무료 다시 받기는 접수 잠금을 만들지 않는다');
  } finally { 판.치우기(); }
});

test('GA1 — 진짜 up4k.mjs: 다운로드 폴더의 관계없는 mp4 · 다른 샷 4K는 고르지도 지우지도 않고 이 판 4K 이름만 옮긴다', () => {
  const 판 = up4k판();
  try {
    fs.copyFileSync(판.큰4k, path.join(판.받기폴더, 'old.mp4'));
    const x = 판.돌려({
      받기: { 종류: '폴더', 파일들: [
        { 이름: 'unrelated.mp4', 원본: 판.큰4k },
        { 이름: 'other_clip_4K.mp4', 원본: 판.큰4k },
        { 이름: 기대4k이름, 원본: 판.큰4k },
      ] },
    });
    assert.equal(x.r.status, 0, 모의출력(x));
    assert.equal(x.오류, '', 모의출력(x));
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')));
    // 720p 받은 이름(downloadName)이 없어 제목으로만 맞춘 파일은 복사만 하고 다운로드 폴더 원본은 지우지 않는다(r2 GA3 안전 규칙)
    assert.deepEqual(fs.readdirSync(판.받기폴더).sort(), ['old.mp4', 'other_clip_4K.mp4', 'unrelated.mp4', 기대4k이름].sort(), '관계없는 파일은 그대로, 제목만 맞은 4K 원본도 남김');
    assert.ok(x.줄.some((s) => /^다운로드 폴더 원본 남김/.test(s.step || '')));
  } finally { 판.치우기(); }
});

test('GA12 — 진짜 up4k.mjs: 크기가 계속 바뀌는 파일이 있어도 누른 때부터 실제 시계 360초에서 멈춘다(720초로 늘지 않음)', () => {
  const 판 = up4k판();
  try {
    const x = 판.돌려({ 가상시계: true, 자라는파일: 기대4k이름 });
    assert.equal(x.r.status, 0, 모의출력(x));
    assert.match(x.오류, /360초 안에 4K 파일을 못 받음/, 모의출력(x));
    const 끝 = x.줄.find((s) => /^4K 기다림 끝 /.test(s.step || ''));
    assert.ok(끝 && 끝.waitedSec >= 359 && 끝.waitedSec <= 362, `기다린 시간 ${끝 && 끝.waitedSec}초`);
    assert.equal(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')), false);
    assert.equal(fs.existsSync(판.lock), false);
  } finally { 판.치우기(); }
});

test('GA7 · GA13 — 캐시4k검사: 같은 이름으로 새로 구운 판의 옛 4K · 불량 4K는 쓰지 않고 넣기 · 4k가 종료 1로 막는다', () => {
  const 판 = 사케판();
  const k4 = path.join(판.받음, 'S1_a_4k.mp4');
  const src = path.join(판.받음, 'S1_a.mp4');
  const 때 = (p, ms) => { const t = new Date(ms); fs.utimesSync(p, t, t); };
  try {
    assert.deepEqual(캐시4k검사(판.편폴더, 'S1', 'a'), { 상태: '없음' });
    fs.copyFileSync(판.v.k4, k4);
    때(k4, Date.now());
    assert.equal(캐시4k검사(판.편폴더, 'S1', 'a').상태, '유효');
    // 1) 720p가 4K보다 새로 쓰였다
    때(k4, Date.now() - 3_600_000);
    때(src, Date.now());
    const 새판 = 캐시4k검사(판.편폴더, 'S1', 'a');
    assert.deepEqual({ 상태: 새판.상태, 이유: 새판.이유 }, { 상태: '오래됨', 이유: '새로 구운 판이 기존 4K보다 최신임' });
    for (const 명령 of [['넣기', 판.편폴더, 'S1'], ['4k', 판.편폴더, 'S1']]) {
      const r = 판.돌려(명령);
      assert.equal(r.status, 1, 출력(r));
      assert.match(r.stderr, /S1_a_4k\.mp4는 옛 4K임 — 새로 구운 판이 기존 4K보다 최신임/);
    }
    assert.equal(fs.existsSync(판.vid()), false, '옛 4K를 vid에 넣지 않는다');
    assert.deepEqual(판.호출(), [], '옛 4K가 있으면 브라우저도 열지 않는다');
    // 2) 최신 굽기 기록(submittedMs)이 4K보다 뒤
    때(src, Date.now() - 7_200_000);
    때(k4, Date.now() - 3_600_000);
    const res = 판.장부();
    판.장부쓰기({ ...res, S1: { ...res.S1, submittedMs: Date.now() - 60_000 } });
    assert.equal(캐시4k검사(판.편폴더, 'S1', 'a').이유, '최신 굽기 기록이 기존 4K보다 최신임');
    // 3) 4K 기록의 원본 크기와 지금 720p 크기가 다름
    판.장부쓰기({ ...res, S1: { ...res.S1, upscale4k: { dest: k4, sourceSize: 12345 } } });
    assert.equal(캐시4k검사(판.편폴더, 'S1', 'a').이유, '원본 판 파일 크기가 4K 기록과 다름');
    판.장부쓰기({ ...res, S1: { ...res.S1, upscale4k: { dest: k4, sourceSize: fs.statSync(src).size } } });
    assert.equal(캐시4k검사(판.편폴더, 'S1', 'a').상태, '유효', '원본 크기가 맞으면 쓴다');
    // 4) 지금 판 기록(S1r2)에는 4K가 없고, 이전 run(S1)이 같은 _4k.mp4를 만들었다
    판.장부쓰기({ ...res, S1: { ...res.S1, submittedMs: 1000, upscale4k: { dest: k4.split(path.sep).join('/'), sourceSize: 1 } }, S1r2: { id: 'S1', run: 'S1r2', key: 'key S1 again', destFile: 'S1_a.mp4', account: '77yuhbs', projectUrl: 'https://flow.example/p77', submittedMs: 2000 } });
    assert.equal(캐시4k검사(판.편폴더, 'S1', 'a').이유, '기존 4K가 이전 굽기 판의 결과임');
    const r4 = 판.돌려(['넣기', 판.편폴더, 'S1']);
    assert.equal(r4.status, 1, 출력(r4));
    assert.match(r4.stderr, /옛 4K임 — 기존 4K가 이전 굽기 판의 결과임/);
    assert.equal(fs.existsSync(판.vid()), false);
    // 불량: 머리가 mp4가 아닌 _4k.mp4
    판.장부쓰기(res);
    fs.writeFileSync(k4, Buffer.from('not an mp4 at all'));
    const 불량 = 캐시4k검사(판.편폴더, 'S1', 'a');
    assert.deepEqual({ 상태: 불량.상태, 이유: 불량.이유 }, { 상태: '불량', 이유: 'mp4 머리(ftyp)가 아님' });
    const r5 = 판.돌려(['4k', 판.편폴더, 'S1']);
    assert.equal(r5.status, 1, 출력(r5));
    assert.match(r5.stderr, /S1_a_4k\.mp4가 있지만 mp4 머리\(ftyp\)가 아님/);
    assert.deepEqual(판.호출(), []);
  } finally { 판.치우기(); }
});

test('GA9 — 4k 배치는 한 판이 실패하면 남은 판(유료)을 부르지 않고 바로 종료 1', () => {
  const 판 = 사케판({ 샷들: ['S1', 'S2'] });
  try {
    const r = 판.돌려(['4k', 판.편폴더, 'S1:a', 'S2:a'], { 실패: ['up4k:77yuhbs:S1'], 가짜4k원본: 판.v.k4 });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판.호출().map((x) => x.id), ['S1'], 'S2는 부르지 않는다');
    assert.equal(fs.existsSync(path.join(판.받음, 'S2_a_4k.mp4')), false);
    assert.match(r.stderr, /실패 1건/);
  } finally { 판.치우기(); }
  // 해상도가 틀린 4K(720p)가 와도 같다
  const 판2 = 사케판({ 샷들: ['S1', 'S2'] });
  try {
    const r = 판2.돌려(['4k', 판2.편폴더, 'S1:a', 'S2:a'], { 가짜4k원본: 판2.v.p720 });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판2.호출().map((x) => x.id), ['S1']);
  } finally { 판2.치우기(); }
  // 브라우저 전 검사(받은 판 없음)에서 걸려도 다음 판으로 가지 않는다
  const 판3 = 사케판({ 샷들: ['S1', 'S2'] });
  try {
    fs.rmSync(path.join(판3.받음, 'S1_a.mp4'));
    const r = 판3.돌려(['4k', 판3.편폴더, 'S1:a', 'S2:a'], { 가짜4k원본: 판3.v.k4 });
    assert.equal(r.status, 1, 출력(r));
    assert.deepEqual(판3.호출(), []);
  } finally { 판3.치우기(); }
});

test('GA5 — up4k가 「중복 — 그만둠」으로 돌아오면 같은 편 작업 공간을 닫지 않고, 공간을 연 실행만 닫는다', () => {
  const 판 = 사케판();
  try {
    const r = 판.돌려(['4k', 판.편폴더, 'S1'], { 중복: ['up4k:'] });
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stderr, /S1_a_4k\.mp4를 못 받음\(같은 라운드가 이미 도는 중 — 그만둠\)/);
    assert.deepEqual(판.공간닫음(), [], '다른 실행이 쓰는 공간을 닫지 않는다');
    const ok = 판.돌려(['4k', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.k4 });
    assert.equal(ok.status, 0, 출력(ok));
    assert.equal(판.공간닫음().length, 1, '공간을 연 실행은 끝에 닫는다');
    // 캐시를 쓰면 브라우저도 공간 닫기도 없다
    const 캐시 = 판.돌려(['4k', 판.편폴더, 'S1']);
    assert.equal(캐시.status, 0, 출력(캐시));
    assert.equal(판.공간닫음().length, 1);
  } finally { 판.치우기(); }
});

test('GA10 — 이미 업스케일한 판(기록 · 옛 판 이름 접수 잠금)은 잔액 300에서도 무료 다시 받기로 부르고, 처음 판은 바닥으로 막는다', () => {
  const now = Date.now();
  const 처음 = 사케판();
  try {
    처음.적기({ 계정: '77yuhbs', 크레딧: 300, 크레딧때: now });
    const r = 처음.돌려(['4k', 처음.편폴더, 'S1'], { 가짜4k원본: 처음.v.k4 });
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stderr, /77yuhbs 크레딧 300 — 4K 50을 쓰면 바닥 300 밑/);
    assert.deepEqual(처음.호출(), []);
  } finally { 처음.치우기(); }
  for (const 표시 of ['기록', '잠금']) {
    const 판 = 사케판();
    try {
      판.적기({ 계정: '77yuhbs', 크레딧: 300, 크레딧때: now });
      if (표시 === '기록') {
        const res = 판.장부();
        판.장부쓰기({ ...res, S1: { ...res.S1, upscale4k: { dest: path.join(판.받음, 'S1_a_4k.mp4'), sourceSize: fs.statSync(path.join(판.받음, 'S1_a.mp4')).size } } });
      } else fs.writeFileSync(path.join(판.편폴더, '영상칸', 'flow', 'S1_a_4k.submit.lock'), '');
      const r = 판.돌려(['4k', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.k4 });
      assert.equal(r.status, 0, `${표시}: ${출력(r)}`);
      assert.match(r.stdout, /S1_a → 4K 업스케일\(77yuhbs · 이미 업스케일한 판 — 무료 다시 받기 확인\)/);
      assert.deepEqual(판.호출().map((x) => x.종류), ['up4k']);
    } finally { 판.치우기(); }
  }
});
/* ── GPT 6.2 Sol r2 재검수 GA1~GA12 회귀(12-09) ── */
const 기대720이름 = 'Mongle_squashes_flat_at_table_39d22114.mp4';
const 다른해시4k = 'Mongle_squashes_flat_at_table_aaaaaaaa_4K.mp4';
const 결과줄 = (r) => JSON.parse(r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@')).slice(2));

test('r2 GA12 — 「1’050」 · 「1\'050」 · 「1_050」 · 「2,50」 같은 낯선 천 단위 구분자는 끝자리만 읽지 않고 거절, 「50크레딧」 · 「50 credits」만 통과(단위)', () => {
  for (const t of ['4K upscale · 1’050 credits', "4K upscale · 1'050 credits", '4K 업스케일 · 1_050크레딧', '4K 업스케일 · 2,50크레딧', '4K upscale · 1`050 credits', '4K 업스케일 · 1·050크레딧', '4K 업스케일 · 1•050크레딧', '4K 업스케일 · 1/050크레딧', '4K 업스케일 · 050크레딧']) {
    const r = pick4kMenuItem([t]);
    assert.equal(r.ok, false, t);
  }
  assert.equal(pick4kMenuItem(['4K 업스케일 · 1.5크레딧']).ok, false, '소수점 값도 표준 꼴이 아니라 거절');
  assert.match(pick4kMenuItem(['4K upscale · 1’050 credits']).reason, /상한 50크레딧을 넘음|하나로 못 읽음/);
  assert.equal(pick4kMenuItem(['4K 업스케일 · 1,050크레딧']).ok, false, '표준 쉼표 천 단위는 1050으로 읽어 상한 초과');
  assert.match(pick4kMenuItem(['4K 업스케일 · 1,050크레딧']).reason, /상한 50크레딧을 넘음/);
  assert.deepEqual([pick4kMenuItem(['4K 업스케일 · 50크레딧']).cost, pick4kMenuItem(['4K upscale · 50 credits']).cost, pick4kMenuItem(['4K 업스케일 (50크레딧)']).cost], [50, 50, 50]);
  assert.equal(pick4kMenuItem(['720p 원본 크기', '4K upscale · 1’050 credits', '4K 업스케일링됨']).alreadyUpscaled, true, '비싼 낯선 값 항목은 후보가 아니고 무료 항목만 남는다');
});

test('r2 GA3 — downloadName을 주면 「_4K」 앞 밑이름이 720p 이름과 해시까지 같아야 하고, 같은 제목 · 다른 해시 4K는 진짜 up4k.mjs가 고르지도 지우지도 않는다', () => {
  assert.equal(matchesExpected4kDownloadName(기대4k이름, [기대제목], 기대720이름), true);
  assert.equal(matchesExpected4kDownloadName('Mongle_squashes_flat_at_table_39d22114_4K (1).mp4', [기대제목], 기대720이름), true, '겹친 이름 꼬리');
  assert.equal(matchesExpected4kDownloadName(기대4k이름, [], 'C:\\Users\\x\\Downloads\\' + 기대720이름), true, '경로가 붙어도 밑이름만');
  assert.equal(matchesExpected4kDownloadName(기대4k이름, [], 'Mongle_squashes_flat_at_table_39d22114 (1).mp4'), true, '720p 이름의 겹침 꼬리는 뺀다');
  assert.equal(matchesExpected4kDownloadName(다른해시4k, [기대제목], 기대720이름), false, '같은 제목 · 다른 해시');
  assert.equal(matchesExpected4kDownloadName(다른해시4k, [기대제목]), true, 'downloadName이 없으면 제목만 본다(옛 규칙)');
  assert.equal(matchesExpected4kDownloadName('Mongle_squashes_flat_at_table_39d22114.mp4', [기대제목], 기대720이름), false, '「_4K」 표식 없는 720p 자체');
  // 판기록찾기가 720p 받은 이름(mp4만)을 돌려준다
  const res = { _projects: { omni: 'P' }, s1: { id: 's1', key: 'k', account: '77yuhbs', projectUrl: 'U', destFile: 's1_a.mp4', download: { name: 기대720이름 } } };
  assert.equal(판기록찾기(res, 's1', 'a').downloadName, 기대720이름);
  assert.equal(판기록찾기({ ...res, s1: { ...res.s1, download: { name: 'row.zip' } } }, 's1', 'a').downloadName, null, 'zip 이름은 넘기지 않는다');
  assert.equal(판기록찾기({ ...res, s1: { ...res.s1, download: null } }, 's1', 'a').downloadName, null);

  // 진짜 up4k.mjs — 같은 제목 · 다른 해시 파일과 맞는 해시 파일이 함께 들어오면 맞는 것만 옮기고 그 원본만 지운다
  const 판 = up4k판();
  try {
    const x = 판.돌려({ downloadName: 기대720이름, 받기: { 종류: '폴더', 파일들: [{ 이름: 다른해시4k, 원본: 판.큰4k }, { 이름: 기대4k이름, 원본: 판.큰4k }] } });
    assert.equal(x.오류, '', 모의출력(x));
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')));
    assert.deepEqual(fs.readdirSync(판.받기폴더), [다른해시4k], '다른 해시 파일은 남고, 해시가 맞은 원본만 정리');
  } finally { 판.치우기(); }
  // 다른 해시 파일만 들어오면 채택하지 않고(360초 마감) 지우지도 않는다
  const 판2 = up4k판();
  try {
    const x = 판2.돌려({ downloadName: 기대720이름, 가상시계: true, 받기: { 종류: '폴더', 파일들: [{ 이름: 다른해시4k, 원본: 판2.큰4k }] } });
    assert.match(x.오류, /360초 안에 4K 파일을 못 받음/, 모의출력(x));
    assert.equal(fs.existsSync(path.join(판2.받음, 'S1_a_4k.mp4')), false);
    assert.deepEqual(fs.readdirSync(판2.받기폴더), [다른해시4k]);
  } finally { 판2.치우기(); }
  // 넣기 · 4k가 기록의 download.name을 up4k에 넘긴다
  const 판3 = 사케판();
  try {
    const res3 = 판3.장부();
    판3.장부쓰기({ ...res3, S1: { ...res3.S1, download: { name: 기대720이름, dest: 'x' } } });
    const r = 판3.돌려(['4k', 판3.편폴더, 'S1'], { 가짜4k원본: 판3.v.k4 });
    assert.equal(r.status, 0, 출력(r));
    const 라운드 = fs.readdirSync(path.join(판3.편폴더, '영상칸', 'flow')).find((n) => /^_라운드_4k-S1_a-/.test(n));
    const v4 = JSON.parse(fs.readFileSync(path.join(판3.편폴더, '영상칸', 'flow', 라운드), 'utf8').match(/^globalThis\.V4 = (.*);$/m)[1]);
    assert.equal(v4.downloadName, 기대720이름);
  } finally { 판3.치우기(); }
});

test('r2 GA1 — tryEvictStaleLock은 .evict 안에서 나이를 다시 보고, 새 잠금 · 남이 쥔 .evict는 건드리지 않으며, 만료 잠금 경합에서도 S1 · S2 기록이 모두 남는다(lib.mjs)', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우evict-'));
  try {
    const r = lib돌리기(base, `
      const fs = await import('node:fs');
      const lk = ${JSON.stringify(path.join(base, 'x.lock'))};
      const 옛 = (p, s) => { const t = new Date(Date.now() - s * 1000); fs.utimesSync(p, t, t); };
      const out = {};
      fs.writeFileSync(lk, 'new');
      out.fresh = L.tryEvictStaleLock(lk, 15000); out.freshKept = fs.existsSync(lk);
      옛(lk, 20);
      fs.writeFileSync(lk + '.evict', 'other'); // 다른 실행이 치우는 중
      out.held = L.tryEvictStaleLock(lk, 15000); out.heldKept = fs.existsSync(lk) && fs.existsSync(lk + '.evict');
      옛(lk + '.evict', 40); // 치우다 죽은 .evict
      out.deadEvict = L.tryEvictStaleLock(lk, 15000); out.deadEvictGone = !fs.existsSync(lk + '.evict');
      out.stale = L.tryEvictStaleLock(lk, 15000); out.staleGone = !fs.existsSync(lk);
      out.none = L.tryEvictStaleLock(lk, 15000);
      out.left = fs.readdirSync(${JSON.stringify(base)}).filter((n) => /^x\\.lock/.test(n));
      console.log('@@' + JSON.stringify(out));
    `);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(결과줄(r), { fresh: false, freshKept: true, held: false, heldKept: true, deadEvict: false, deadEvictGone: true, stale: true, staleGone: true, none: true, left: [] });
  } finally { fs.rmSync(base, { recursive: true, force: true }); }

  // 20초 된 results.json.lock을 두 실행이 동시에 보고 치우려 해도, 한쪽이 새로 잡은 잠금을 다른 쪽이 지우지 않는다 — S1 · S2 기록이 다 남는다
  const { spawn } = require('node:child_process');
  for (let 회 = 0; 회 < 3; 회 += 1) {
    const b2 = fs.mkdtempSync(path.join(os.tmpdir(), '플로우evict경합-'));
    const flow = path.join(b2, '영상칸', 'flow');
    fs.mkdirSync(flow, { recursive: true });
    const resf = path.join(flow, 'results.json');
    fs.writeFileSync(resf, JSON.stringify({ _projects: { omni: 'P' } }));
    fs.writeFileSync(`${resf}.lock`, 'dead');
    const 옛 = new Date(Date.now() - 20_000);
    fs.utimesSync(`${resf}.lock`, 옛, 옛);
    const 시작 = Date.now() + 1200;
    const 일꾼 = (k) => new Promise((resolve) => {
      const c = spawn(process.execPath, ['--input-type=module', '-e',
        `globalThis.V4 = { 편: ${JSON.stringify(b2)} }; const L = await import(${JSON.stringify(LIB_URL)}); while (Date.now() < ${시작}); for (let i = 0; i < 15; i++) L.saveResKey('${k}', (cur) => ({ ...(cur || {}), n: ((cur && cur.n) || 0) + 1 }));`,
      ], { env: 깨끗한env() });
      let err = '';
      c.stderr.on('data', (d) => { err += d; });
      c.on('close', (status) => resolve({ status, err }));
    });
    try {
      const rs = await Promise.all([일꾼('S1'), 일꾼('S2'), 일꾼('S3')]);
      for (const x of rs) assert.equal(x.status, 0, x.err);
      const res = JSON.parse(fs.readFileSync(resf, 'utf8'));
      assert.deepEqual([res.S1 && res.S1.n, res.S2 && res.S2.n, res.S3 && res.S3.n], [15, 15, 15], `회 ${회}: ${JSON.stringify(res)}`);
      assert.deepEqual(fs.readdirSync(flow).filter((n) => n !== 'results.json' && n !== 'steps.jsonl' && n !== 'zip'), [], '잠금 · .evict · 무덤 · 임시 파일이 남지 않는다');
    } finally { fs.rmSync(b2, { recursive: true, force: true }); }
  }
});

test('r2 GA2 — 진짜 up4k.mjs: 4K를 받은 뒤 results.json 기록이 실패하면 삼키지 않고 「오류」로 멈추며(부르는 쪽 종료 1) 4K 파일은 남긴다', () => {
  const 판 = up4k판();
  try {
    const resf = path.join(판.flow, 'results.json');
    fs.writeFileSync(resf, '{"S1": {"id": "S1"');
    const x = 판.돌려({ 받기: { 종류: '사건', 파일: 판.큰4k } });
    assert.equal(x.r.status, 0, 모의출력(x));
    assert.match(x.오류, /4K는 받았지만 results\.json에 기록 못 함/, 모의출력(x));
    assert.ok(x.끝.stop, '끝 줄에 멈춤 까닭이 있다');
    assert.equal(x.줄.some((s) => /^4K 받음 /.test(s.step || '')), false, '「4K 받음」(성공)으로 치지 않는다');
    assert.ok(fs.existsSync(path.join(판.받음, 'S1_a_4k.mp4')), '돈 내고 받은 4K 파일은 지우지 않는다');
    assert.equal(fs.readFileSync(resf, 'utf8'), '{"S1": {"id": "S1"', '깨진 장부를 덮지 않는다');
    assert.equal(fs.existsSync(판.lock), false);
  } finally { 판.치우기(); }
  // 부르는 쪽은 up4k의 「오류」 줄을 실패로 보고 종료 1
  const 사 = 사케판();
  try {
    const r = 사.돌려(['4k', 사.편폴더, 'S1'], { 실패: ['up4k:'] });
    assert.equal(r.status, 1, 출력(r));
  } finally { 사.치우기(); }
});

test('r2 GA4 — 계정별 크레딧 잠금: 토큰 · 만료(180초) · 계정 분리, up4k는 두 크레딧 읽기를 잠금 안에서 하고 남(굽기)이 쥐면 기다리다 누르지 않으며, clip은 접수 전~접수 뒤만 쥔다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우크레딧잠금-'));
  const lock = path.join(base, 'notes', 'ego_받기.lock');
  try {
    const r = lib돌리기(base, `
      const fs = await import('node:fs');
      const path = await import('node:path');
      const page = { waitForTimeout: async () => {} };
      const out = {};
      out.path = L.creditLockPath('77yuhbs');
      out.sameDir = path.resolve(path.dirname(out.path)) === path.resolve(path.dirname(L.DL_LOCK));
      const t1 = await L.takeCreditLock(page, 'r', '77yuhbs');
      out.t1 = !!t1;
      out.second = await L.takeCreditLock(page, 'r', '77yuhbs', null, 2);
      const tOther = await L.takeCreditLock(page, 'r', 'unmet23', null, 2);
      out.other = !!tOther;
      out.dropWrong = L.dropCreditLock('77yuhbs', 'nope');
      out.touchWrong = L.touchCreditLock('77yuhbs', 'nope');
      out.touch = L.touchCreditLock('77yuhbs', t1);
      out.drop = L.dropCreditLock('77yuhbs', t1);
      out.dropOther = L.dropCreditLock('unmet23', tOther);
      // 주인이 죽어 200초 갱신되지 않은 잠금은 치우고 잡는다
      fs.writeFileSync(out.path, 'credit dead-token 77yuhbs x');
      const 옛 = new Date(Date.now() - 200000); fs.utimesSync(out.path, 옛, 옛);
      const t3 = await L.takeCreditLock(page, 'r', '77yuhbs', 'mine-1', 4);
      out.t3 = t3;
      out.head = fs.readFileSync(out.path, 'utf8').split(' ').slice(0, 3).join(' ');
      out.drop3 = L.dropCreditLock('77yuhbs', 'mine-1');
      console.log('@@' + JSON.stringify(out));
    `, { SYNK_FLOW_DL_LOCK: lock });
    assert.equal(r.status, 0, r.stderr);
    const o = 결과줄(r);
    assert.equal(path.resolve(o.path), path.resolve(path.join(base, 'notes', 'flow_credit_77yuhbs.lock')), '시험 잠금 자리로 함께 격리');
    assert.deepEqual({ ...o, path: undefined }, { path: undefined, sameDir: true, t1: true, second: false, other: true, dropWrong: false, touchWrong: false, touch: true, drop: true, dropOther: true, t3: 'mine-1', head: 'credit mine-1 77yuhbs', drop3: true });
  } finally { fs.rmSync(base, { recursive: true, force: true }); }

  // 진짜 up4k.mjs — 업스케일 전 · 끝 크레딧 둘 다 크레딧 잠금 안에서 읽고, 끝나면 푼다
  const 판 = up4k판();
  try {
    const a = 판.돌려({ 받기: { 종류: '사건', 파일: 판.큰4k }, 크레딧뒤: 4950 });
    assert.equal(a.오류, '', 모의출력(a));
    assert.deepEqual(a.기록.크레딧잠금중, [true, true]);
    assert.equal(fs.existsSync(path.join(path.dirname(판.lock), 'flow_credit_77yuhbs.lock')), false, '크레딧 잠금을 푼다');
  } finally { 판.치우기(); }
  // 같은 계정 굽기(clip)가 크레딧 잠금을 쥐고 있으면 잔액을 읽지도 누르지도 않고 멈춘다(남의 잠금은 그대로)
  const 판2 = up4k판();
  try {
    const 남 = path.join(path.dirname(판2.lock), 'flow_credit_77yuhbs.lock');
    fs.mkdirSync(path.dirname(남), { recursive: true });
    fs.writeFileSync(남, 'credit credit-clip-1 77yuhbs 2026-12-09');
    const b = 판2.돌려({ 받기: { 종류: '사건', 파일: 판2.큰4k } });
    assert.match(b.오류, /크레딧 잠금을 400초 안에 못 잡음/, 모의출력(b));
    assert.equal(b.기록.accountOpens, 0, '잔액을 읽지 않는다');
    assert.equal(b.기록.clicks.includes('[data-synk-up4k="1"]'), false);
    assert.equal(fs.readFileSync(남, 'utf8'), 'credit credit-clip-1 77yuhbs 2026-12-09');
    assert.equal(fs.existsSync(판2.lock), false, '받기 잠금은 잡지도 않았다');
  } finally { 판2.치우기(); }
  // clip.mjs — 크레딧 잠금을 「접수 전」 크레딧 앞에서 잡고 「접수 뒤」 크레딧 뒤 finally에서 놓는다(생성 기다림 · 받기 잠금 전에)
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '플로우영상', 'clip.mjs'), 'utf8');
  const 자리 = (s) => { const i = 글.indexOf(s); assert.ok(i >= 0, s); return i; };
  const 순서 = [자리('L.takeCreditLock(page, R, L.ACCOUNT)'), 자리('"접수 전 " + run'), 자리('button[aria-label="생성 시작"]\', {'), 자리('"접수 뒤 " + run'), 자리('L.dropCreditLock(L.ACCOUNT, creditToken)'), 자리('L.downloadRow(page, R, id, KEY)')];
  assert.deepEqual([...순서].sort((p, q) => p - q), 순서, '잠금 → 접수 전 → 생성 시작 → 접수 뒤 → 풂 → 받기');
  assert.match(글, /touchCreditLock\(L\.ACCOUNT, creditToken\), 30000/);
});

test('r2 GA5 — 진짜 up4k.mjs: 옛 판 S1이 남긴 S1_a_4k.submit.lock만 있어도 같은 key의 S1r2 b 판은 다른 카드 주소로 열려도 유료 메뉴를 누르지 않는다', () => {
  const 판 = up4k판();
  try {
    const resf = path.join(판.flow, 'results.json');
    const 다른카드 = `${판.projectUrl}/edit/bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee`;
    fs.writeFileSync(resf, JSON.stringify({ _projects: { omni: 판.projectUrl }, S1: { id: 'S1', key: 'key S1', destFile: 'S1_a.mp4' }, S1r2: { id: 'S1', key: 'key S1', destFile: 'S1_b.mp4' } }));
    fs.writeFileSync(path.join(판.flow, 'S1_a_4k.submit.lock'), '');
    const b = 판.돌려({ 판: 'b', run: 'S1r2', editUrl: 다른카드, 받기: { 종류: '사건', 파일: 판.큰4k } });
    assert.match(b.오류, /이미 4K 업스케일을 한 번 누름\(중복 과금 방지\).*S1_a_4k\.submit\.lock/, 모의출력(b));
    assert.equal(b.기록.clicks.includes('[data-synk-up4k="1"]'), false);
    assert.equal(fs.existsSync(path.join(판.flow, 'edit_bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee_4k.submit.lock')), false);
    assert.equal(fs.existsSync(path.join(판.받음, 'S1_b_4k.mp4')), false);
    // 형제가 아닌(key · 제목이 다른) 판의 잠금은 막지 않는다
    fs.writeFileSync(resf, JSON.stringify({ _projects: { omni: 판.projectUrl }, S1: { id: 'S1', key: 'key 다른', destFile: 'S1_a.mp4' }, S1r2: { id: 'S1', key: 'key S1', destFile: 'S1_b.mp4' } }));
    const c = 판.돌려({ 판: 'b', run: 'S1r2', editUrl: 다른카드, 받기: { 종류: '사건', 파일: 판.큰4k } });
    assert.equal(c.오류, '', 모의출력(c));
    assert.ok(c.기록.clicks.includes('[data-synk-up4k="1"]'));
  } finally { 판.치우기(); }
});

test('r2 GA6 — downloadRow는 받기 잠금을 쥔 동안 30초 하트비트로 갱신하고 끝에 풀며, takeDlLock의 만료 정리는 .evict를 쥔 다른 실행이 있으면 지우지 않는다(lib.mjs)', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우하트비트-'));
  const lock = path.join(base, 'notes', 'ego_받기.lock');
  try {
    const r = lib돌리기(base, `
      const fs = await import('node:fs');
      const out = { ms: [] };
      const 진짜 = globalThis.setInterval;
      globalThis.setInterval = (fn, ms) => {
        out.ms.push(ms);
        const 옛 = new Date(Date.now() - 170000); fs.utimesSync(L.DL_LOCK, 옛, 옛);
        fn();
        out.ageAfterBeat = Math.round((Date.now() - fs.statSync(L.DL_LOCK).mtimeMs) / 1000);
        return 진짜(() => {}, 1e9);
      };
      const page = { waitForTimeout: async () => {}, evaluate: async () => ({ err: '줄 0' }) };
      out.r = await L.downloadRow(page, 'r', 'S1', 'k');
      globalThis.setInterval = 진짜;
      out.gone = !fs.existsSync(L.DL_LOCK);
      // 200초 된 받기 잠금 + 다른 실행이 쥔 .evict → 2초 기다려도 지우지 않는다
      fs.writeFileSync(L.DL_LOCK, 'labvt dead S0 x');
      const 옛 = new Date(Date.now() - 200000); fs.utimesSync(L.DL_LOCK, 옛, 옛);
      fs.writeFileSync(L.DL_LOCK + '.evict', 'other');
      out.blocked = await L.takeDlLock(page, 'r', 'S2', null, 2);
      out.kept = fs.readFileSync(L.DL_LOCK, 'utf8');
      fs.unlinkSync(L.DL_LOCK + '.evict');
      const t = await L.takeDlLock(page, 'r', 'S3', null, 4);
      out.took = !!t && fs.readFileSync(L.DL_LOCK, 'utf8').startsWith('labvt ' + t + ' S3');
      L.dropDlLock(t);
      console.log('@@' + JSON.stringify(out));
    `, { SYNK_FLOW_DL_LOCK: lock });
    assert.equal(r.status, 0, r.stderr);
    const o = 결과줄(r);
    assert.deepEqual(o.ms, [30000], '30초 하트비트');
    assert.ok(o.ageAfterBeat <= 2, `하트비트가 잠금 시각을 새로 함(${o.ageAfterBeat}초)`);
    assert.match(o.r.err, /받기 단추/);
    assert.equal(o.gone, true, '끝나면 잠금을 푼다');
    assert.equal(o.blocked, false);
    assert.equal(o.kept, 'labvt dead S0 x', '.evict를 남이 쥐면 만료 잠금도 지우지 않는다');
    assert.equal(o.took, true, '.evict가 풀리면 만료 잠금을 치우고 잡는다');
    assert.equal(fs.existsSync(lock), false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('r2 GA7 — 같은 편의 다른 실행 holder가 살아 있으면 먼저 끝난 4k 실행은 작업 공간을 닫지 않고, 죽은 holder는 치운 뒤 닫는다', () => {
  const 판 = 사케판();
  const 칸 = path.join(판.편폴더, '영상칸', 'flow', '_space_holders');
  try {
    fs.mkdirSync(칸, { recursive: true });
    const 남 = path.join(칸, `h_${process.pid}_${Date.now()}_abcd1234.lock`);
    fs.writeFileSync(남, '{}');
    const r = 판.돌려(['4k', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.k4 });
    assert.equal(r.status, 0, 출력(r));
    assert.deepEqual(판.공간닫음(), [], '다른 실행(4k S2 등)이 쓰는 공간을 닫지 않는다');
    assert.match(r.stdout, /다른 실행 1개가 작업 공간을 쓰는 중 — 공간을 닫지 않음/);
    assert.deepEqual(fs.readdirSync(칸), [path.basename(남)], '제 holder만 지우고 남의 것은 둔다');
    // 죽은 pid holder만 남으면 치우고 닫는다
    fs.unlinkSync(남);
    const 죽은 = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' });
    const 죽은pid = Number(죽은.stdout.trim());
    fs.writeFileSync(path.join(칸, `h_${죽은pid}_${Date.now()}_dead0001.lock`), '{}');
    fs.rmSync(path.join(판.받음, 'S1_a_4k.mp4'));
    const r2 = 판.돌려(['4k', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.k4 });
    assert.equal(r2.status, 0, 출력(r2));
    assert.equal(판.공간닫음().length, 1);
    assert.deepEqual(fs.readdirSync(칸), []);
    // 30분 넘게 갱신되지 않은 holder도 살아 있는 것으로 치지 않는다
    const 옛h = path.join(칸, `h_${process.pid}_1_a1d00001.lock`);
    fs.writeFileSync(옛h, '{}');
    const 옛 = new Date(Date.now() - 31 * 60_000);
    fs.utimesSync(옛h, 옛, 옛);
    fs.rmSync(path.join(판.받음, 'S1_a_4k.mp4'));
    const r3 = 판.돌려(['4k', 판.편폴더, 'S1'], { 가짜4k원본: 판.v.k4 });
    assert.equal(r3.status, 0, 출력(r3));
    assert.equal(판.공간닫음().length, 2);
    assert.deepEqual(fs.readdirSync(칸), [], '30분 넘은 holder는 치운다');
  } finally { 판.치우기(); }
});

test('r2 GA8 — saveRes(res)는 잠금 안에서 최신 디스크본과 합쳐, 다른 실행이 쓴 upscale4k · 샷 키 · 프로젝트 · 올림 목록을 지우지 않는다(lib.mjs)', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우saveRes-'));
  try {
    const flow = path.join(base, '영상칸', 'flow');
    fs.mkdirSync(flow, { recursive: true });
    fs.writeFileSync(path.join(flow, 'results.json'), JSON.stringify({ _projects: { omni: 'P' }, _올림: ['s1'], S1: { id: 'S1', accepted: false }, S9: { id: 'S9', upscale4k: { dest: 'S9_a_4k.mp4' } } }));
    const r = lib돌리기(base, `
      const res = L.loadRes();                       // r01 · up 같은 옛 실행기가 처음에 읽은 사본
      // 그사이 다른 실행(clip · up4k)이 쓴 것
      L.saveResKey('S1', (cur) => ({ ...cur, accepted: true, download: { name: 'a.mp4' }, upscale4k: { dest: 'S1_a_4k.mp4' } }));
      L.saveResKey('S2', () => ({ id: 'S2' }));
      L.saveResKey('_projects', (cur) => ({ ...cur, 'omni@unmet23': 'U' }));
      L.saveResKey('_올림', (cur) => [...cur, 's2']);
      // 옛 실행기가 제 몫만 바꾸고 통째로 저장
      res._projects['omni@yuhobuilds'] = 'Y';
      res._올림 = ['s1', 's3'];
      res._videoModels = ['Omni 1.2 Flash'];
      res.S9 = { id: 'S9', note: '고침' };       // 제가 바꾼 샷 키(upscale4k는 모름)
      L.saveRes(res);
      res._creditsStart = 1000;                    // 두 번째 저장도 그사이 쓴 것을 되돌리지 않는다
      L.saveResKey('S3', () => ({ id: 'S3' }));
      L.saveRes(res);
      console.log('@@ok');
    `);
    assert.equal(r.status, 0, r.stderr);
    const res = JSON.parse(fs.readFileSync(path.join(flow, 'results.json'), 'utf8'));
    assert.deepEqual(res.S1, { id: 'S1', accepted: true, download: { name: 'a.mp4' }, upscale4k: { dest: 'S1_a_4k.mp4' } }, '옛 사본의 S1(accepted: false)로 되돌리지 않는다');
    assert.deepEqual(res.S2, { id: 'S2' });
    assert.deepEqual(res.S3, { id: 'S3' });
    assert.deepEqual(res.S9, { id: 'S9', note: '고침', upscale4k: { dest: 'S9_a_4k.mp4' } }, '바꾼 샷 키에도 디스크의 upscale4k를 남긴다');
    assert.deepEqual(res._projects, { omni: 'P', 'omni@unmet23': 'U', 'omni@yuhobuilds': 'Y' });
    assert.deepEqual([...res._올림].sort(), ['s1', 's2', 's3']);
    assert.deepEqual(res._videoModels, ['Omni 1.2 Flash']);
    assert.equal(res._creditsStart, 1000);
    assert.deepEqual(fs.readdirSync(flow).filter((n) => /\.lock|\.evict|\.tmp|\.stale/.test(n)), []);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('r2 GA9 — 캐시4k검사: 720p를 옮겨도 새 굽기 기록(S1r2)이 있으면 옛 S1의 4K를 「오래됨」으로 거절하고, 기록된 원본 수정 시각이 다르면 거절한다', () => {
  const 판 = 사케판();
  const k4 = path.join(판.받음, 'S1_a_4k.mp4');
  const src = path.join(판.받음, 'S1_a.mp4');
  try {
    fs.copyFileSync(판.v.k4, k4);
    const 지금 = Date.now();
    fs.utimesSync(k4, new Date(지금 - 3_600_000), new Date(지금 - 3_600_000));
    const res = 판.장부();
    const 옛4k = { dest: k4.split(path.sep).join('/'), sourceSize: fs.statSync(src).size, sourceMtimeMs: fs.statSync(src).mtimeMs };
    // 720p를 다른 곳으로 옮김
    fs.renameSync(src, path.join(판.base, 'S1_a_옮김.mp4'));
    const 새기록 = { id: 'S1', run: 'S1r2', key: 'key S1 again', destFile: 'S1_a.mp4', account: '77yuhbs', projectUrl: 'https://flow.example/p77' };
    판.장부쓰기({ ...res, S1: { ...res.S1, submittedMs: 지금 - 7_200_000, upscale4k: 옛4k }, S1r2: { ...새기록, submittedMs: 지금 - 60_000 } });
    assert.deepEqual(pick(캐시4k검사(판.편폴더, 'S1', 'a')), { 상태: '오래됨', 이유: '최신 굽기 기록이 기존 4K보다 최신임' });
    판.장부쓰기({ ...res, S1: { ...res.S1, submittedMs: 지금 - 7_200_000, upscale4k: 옛4k }, S1r2: { ...새기록, submittedMs: 지금 - 7_199_000 } });
    assert.deepEqual(pick(캐시4k검사(판.편폴더, 'S1', 'a')), { 상태: '오래됨', 이유: '기존 4K가 이전 굽기 판의 결과임' });
    const r = 판.돌려(['넣기', 판.편폴더, 'S1']);
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stderr, /옛 4K임/);
    assert.equal(fs.existsSync(판.vid()), false);
    // 720p가 있고 4K 기록의 원본 수정 시각이 다르면 거절(크기는 같아도)
    fs.renameSync(path.join(판.base, 'S1_a_옮김.mp4'), src);
    const st = fs.statSync(src);
    fs.utimesSync(k4, new Date(지금), new Date(지금));
    판.장부쓰기({ ...res, S1: { ...res.S1, upscale4k: { ...옛4k, sourceSize: st.size, sourceMtimeMs: st.mtimeMs - 5000 } } });
    assert.deepEqual(pick(캐시4k검사(판.편폴더, 'S1', 'a')), { 상태: '오래됨', 이유: '원본 판 파일 수정 시각이 4K 기록과 다름' });
    판.장부쓰기({ ...res, S1: { ...res.S1, upscale4k: { ...옛4k, sourceSize: st.size, sourceMtimeMs: st.mtimeMs } } });
    assert.equal(캐시4k검사(판.편폴더, 'S1', 'a').상태, '유효');
  } finally { 판.치우기(); }
  function pick(x) { return { 상태: x.상태, 이유: x.이유 }; }
});

test('r2 GA10 — 진짜 up4k.mjs: 다운로드 메뉴와 함께 「비정상적인 활동」 · 「크레딧 추가」가 뜨면 유료 항목이 있어도 고르지도 누르지도 않고 경고로 멈춘다', () => {
  for (const [글, 꼴] of [['비정상적인 활동이 감지되었습니다', /멈춤 — 「비정상적인 활동」\(다운로드 메뉴\)/], ['AI 크레딧 추가', /멈춤 — 「크레딧 추가」 띠\(다운로드 메뉴\)/]]) {
    const 판 = up4k판();
    try {
      const x = 판.돌려({ 본문: { menu: 글 }, 받기: { 종류: '사건', 파일: 판.큰4k } });
      assert.equal(x.r.status, 0, 모의출력(x));
      assert.match(x.오류, 꼴, 모의출력(x));
      assert.equal(x.기록.clicks.includes('[data-synk-up4k="1"]'), false, '4K 항목을 누르지 않는다');
      assert.ok(x.기록.keys.includes('Escape'), '메뉴를 닫는다');
      assert.equal(x.줄.some((s) => /^4K 누름 /.test(s.step || '')), false);
      assert.deepEqual(fs.readdirSync(판.flow).filter((n) => /4k\.submit\.lock$/.test(n)), [], '접수 잠금도 만들지 않는다');
      assert.equal(fs.existsSync(판.lock), false);
    } finally { 판.치우기(); }
  }
});

test('r2 GA11 — 같은 key의 형제 판(S1 a)이 이미 업스케일한 카드를 S1r2 b로 요청하면 잔액 300에서도 무료 다시 받기 확인으로 브라우저를 열고, 형제가 아니면 바닥으로 막는다', () => {
  const now = Date.now();
  const 준비 = (판, { 형제 = true, 표시 = '기록' } = {}) => {
    판.적기({ 계정: '77yuhbs', 크레딧: 300, 크레딧때: now });
    fs.copyFileSync(판.v.p720, path.join(판.받음, 'S1_b.mp4'));
    const 예전 = new Date(now - 600_000);
    fs.utimesSync(path.join(판.받음, 'S1_b.mp4'), 예전, 예전);
    const res = 판.장부();
    const S1 = 표시 === '기록' ? { ...res.S1, upscale4k: { dest: 'S1_a_4k.mp4', editUuid: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' } } : res.S1;
    if (표시 === '잠금') fs.writeFileSync(path.join(판.편폴더, '영상칸', 'flow', 'S1_a_4k.submit.lock'), '');
    판.장부쓰기({ ...res, S1, S1r2: { id: 'S1', run: 'S1r2', key: 형제 ? 'key S1' : 'key 다른', titles: [형제 ? '제목 S1' : '제목 다른'], account: '77yuhbs', projectUrl: 'https://flow.example/p77', destFile: 'S1_b.mp4', accepted: true, submittedMs: now - 300_000 } });
  };
  for (const 표시 of ['기록', '잠금']) {
    const 판 = 사케판();
    try {
      준비(판, { 표시 });
      const r = 판.돌려(['4k', 판.편폴더, 'S1', 'b'], { 가짜4k원본: 판.v.k4 });
      assert.equal(r.status, 0, `${표시}: ${출력(r)}`);
      assert.match(r.stdout, /S1_b → 4K 업스케일\(77yuhbs · 이미 업스케일한 판 — 무료 다시 받기 확인\)/);
      assert.deepEqual(판.호출().map((x) => `${x.종류}:${x.id}`), ['up4k:S1']);
    } finally { 판.치우기(); }
  }
  const 판 = 사케판();
  try {
    준비(판, { 형제: false });
    const r = 판.돌려(['4k', 판.편폴더, 'S1', 'b'], { 가짜4k원본: 판.v.k4 });
    assert.equal(r.status, 1, 출력(r));
    assert.match(r.stderr, /77yuhbs 크레딧 300 — 4K 50을 쓰면 바닥 300 밑/);
    assert.deepEqual(판.호출(), []);
  } finally { 판.치우기(); }
});

test('r3 GA12 · GA2 — 초당 요율 · 통화 기호 메뉴는 거절하고, 다른 계정의 같은 key 접수 잠금은 새 계정 첫 4K를 막지 않는다', () => {
  assert.equal(pick4kMenuItem(['4K upscale · 50 credits/sec']).ok, false);
  assert.equal(pick4kMenuItem(['4K 업스케일 · 50크레딧/초']).ok, false);
  assert.equal(pick4kMenuItem(['4K upscaled · $9.99']).ok, false);
  assert.equal(pick4kMenuItem(['4K 업스케일링됨 · 9,900원']).ok, false);
  assert.equal(pick4kMenuItem(['4K 업스케일 · 50크레딧']).ok, true);
  const 판 = up4k판();
  try {
    const resf = path.join(판.flow, 'results.json');
    fs.writeFileSync(path.join(판.flow, 'S1_a_4k.submit.lock'), '');
    // S1은 unmet23 계정(다른 프로젝트)에서 구운 같은 key 판이고, 지금 요청은 77yuhbs 계정의 S1r2 b판이다
    fs.writeFileSync(resf, JSON.stringify({
      _projects: { omni: 판.projectUrl, 'omni@unmet23': 'https://flow.google.com/u/1/project/22222222-2222-2222-2222-222222222222' },
      S1: { id: 'S1', key: 'key S1', account: 'unmet23', projectUrl: 'https://flow.google.com/u/1/project/22222222-2222-2222-2222-222222222222', destFile: 'S1_a.mp4' },
      S1r2: { id: 'S1', key: 'key S1', account: '77yuhbs', projectUrl: 판.projectUrl, destFile: 'S1_b.mp4' },
    }));
    const c = 판.돌려({ 판: 'b', run: 'S1r2', editUrl: 'https://flow.google.com/u/2/project/11111111-1111-1111-1111-111111111111/edit/cccccccc-cccc-cccc-cccc-cccccccccccc', 받기: { 종류: '사건', 파일: 판.큰4k } });
    assert.equal(c.오류, '', 모의출력(c));
    assert.ok(c.기록.clicks.includes('[data-synk-up4k="1"]'));
  } finally { 판.치우기(); }
});

/* ── 12-09 실전 버그 3건(openAccount 하이드레이션 대기 · up4k 준비 오탐 · r01 null · 덮개) ── */
/** openAccount를 가짜 DOM · 가짜 page로 자식 프로세스에서 돌린다. 장면: { url, 나타남(아바타가 붙는 회차, 0=안 붙음), 던짐(던질 회차들), 실명 } */
function 계정창모의(장면) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우계정창-'));
  try {
    const r = lib돌리기(base, `
      const sc = ${JSON.stringify(장면)};
      const 기록 = { evals: 0, waits: [], clicks: [], cdp: [] };
      const 요소 = (tag, label, href, x) => {
        const at = { 'aria-label': label };
        if (href) at.href = href;
        return { tagName: tag, getBoundingClientRect: () => ({ x, y: 10, width: 32, height: 32 }),
          getAttribute: (k) => (k in at ? at[k] : null), setAttribute: (k, v) => { at[k] = v; }, removeAttribute: (k) => { delete at[k]; },
          hasAttr: (k) => k in at };
      };
      const 링크 = 요소('A', 'Google 계정: ' + sc.실명 + ' (secret@example.com)', 'https://accounts.google.com/SignOutOptions', 1100);
      const 아바타 = 요소('DIV', '계정 세부정보', null, 1150);
      let 지금 = [];
      globalThis.innerWidth = 1280;
      globalThis.document = {
        body: {},
        querySelectorAll: (sel) => sel === '[data-synk-acct]' ? 지금.filter((e) => e.hasAttr('data-synk-acct')) : 지금,
      };
      const page = {
        url: async () => sc.url,
        async evaluate(fn, arg) {
          기록.evals += 1;
          if ((sc.던짐 || []).includes(기록.evals)) throw new Error('Execution context was destroyed');
          지금 = sc.나타남 && 기록.evals >= sc.나타남 ? [링크, 아바타] : [링크];
          return fn(arg);
        },
        async waitForTimeout(ms) { 기록.waits.push(ms); },
        async click(sel) { 기록.clicks.push(sel); },
        async cdp(m) { 기록.cdp.push(m); return { data: '' }; },
        async screenshot() {},
      };
      let 오류 = '';
      try { await L.openAccount(page, 'tA'); } catch (e) { 오류 = String(e.message || e); }
      console.log('@@' + JSON.stringify({ ...기록, 오류 }));
    `);
    const 줄 = (r.stdout || '').split('\n').find((x) => x.startsWith('@@'));
    assert.ok(줄, (r.stdout || '') + (r.stderr || ''));
    let steps = '';
    try { steps = fs.readFileSync(path.join(base, '영상칸', 'flow', 'steps.jsonl'), 'utf8'); } catch {}
    return { ...JSON.parse(줄.slice(2)), stdout: r.stdout, steps };
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
}
const 프로젝트주소 = 'https://labs.google/fx/ko/tools/flow/project/11111111-1111-1111-1111-111111111111';

test('12-09 openAccount — 프로젝트 화면에서 처음 2번은 「Google 계정」 링크만 있다가 3회차에 「계정 세부정보」가 붙으면 그때 누르고, 실명은 기록에 남지 않는다', () => {
  const x = 계정창모의({ url: 프로젝트주소, 나타남: 3, 실명: '홍길동실명' });
  assert.equal(x.오류, '', x.stdout);
  assert.equal(x.evals, 3);
  assert.deepEqual(x.clicks, ['[data-synk-acct="1"]']);
  assert.deepEqual(x.waits, [1000, 1000, 2500], '회당 1초 두 번 기다린 뒤 누르고 2.5초');
  assert.equal(x.cdp.length, 0, '4회차 전이라 깨우지 않음');
  assert.doesNotMatch(x.stdout + x.steps, /홍길동실명|secret@example\.com/);
});

test('12-09 openAccount — 프로젝트 화면에서 끝내 아바타가 없으면 15번 보고(4·9회차 깨우기) 기존 멈춤 문구로 멈추며, 링크 라벨은 「Google 계정: (가림)」으로 적는다', () => {
  const x = 계정창모의({ url: 프로젝트주소, 나타남: 0, 실명: '홍길동실명' });
  assert.equal(x.오류, '멈춤 — 계정 창 단추를 하나로 못 좁힘');
  assert.equal(x.evals, 15);
  assert.deepEqual(x.waits, Array(14).fill(1000));
  assert.deepEqual(x.cdp, ['Page.bringToFront', 'Page.captureScreenshot', 'Page.bringToFront', 'Page.captureScreenshot'], '4·9회차에 한 번씩 깨운다');
  assert.equal(x.clicks.length, 0);
  assert.match(x.stdout, /아바타 후보/);
  assert.match(x.stdout, /Google 계정: \(가림\)/);
  assert.doesNotMatch(x.stdout + x.steps, /홍길동실명|secret@example\.com/);
});

test('12-09 openAccount — Flow 첫 화면(프로젝트 밖)은 3번만 보고 같은 문구로 멈춰 r01이 계정 링크 경로로 넘어가게 둔다', () => {
  const x = 계정창모의({ url: 'https://labs.google/fx/ko/tools/flow?authuser=a%40example.com', 나타남: 0, 실명: '홍길동실명' });
  assert.equal(x.오류, '멈춤 — 계정 창 단추를 하나로 못 좁힘');
  assert.equal(x.evals, 3);
  assert.deepEqual(x.waits, [1000, 1000]);
  assert.equal(x.cdp.length, 0);
  assert.doesNotMatch(x.stdout + x.steps, /홍길동실명/);
});

test('12-09 openAccount — 리다이렉트 중 evaluate가 던지면(DOM 미준비) 다음 회차에 다시 본다', () => {
  const x = 계정창모의({ url: 프로젝트주소, 나타남: 2, 던짐: [1], 실명: '홍길동실명' });
  assert.equal(x.오류, '', x.stdout);
  assert.equal(x.evals, 2);
  assert.deepEqual(x.clicks, ['[data-synk-acct="1"]']);
});

/** up4k gotoProject의 준비 판정 함수(페이지 안 함수)를 꺼내 가짜 document로 돌린다 */
function up4k준비판정(dom) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'tools', '플로우영상', 'up4k.mjs'), 'utf8');
  const m = src.match(/const ready = await page\.evaluate\((\(\) => \{[\s\S]*?\r?\n {10}\})\)\.catch\(\(\) => false\);/);
  assert.ok(m, 'gotoProject 준비 판정 함수를 찾지 못함');
  return new Function('document', `return (${m[1]})();`)(dom);
}
function 가짜문서({ body = true, sel = [], 단추 = [] } = {}) {
  return {
    body: body ? {} : null,
    querySelector: (s) => (sel.includes(s) ? {} : null),
    querySelectorAll: (s) => (s === '[role=button]' ? 단추 : []),
  };
}
const 그림단추 = (tag, href) => ({ tagName: tag, getAttribute: (k) => (k === 'href' ? href || null : null), querySelector: () => ({}) });

test('12-09 up4k gotoProject — 상단 「Google 계정」 링크(A + img)만 뜬 화면을 준비로 오탐하지 않는다', () => {
  assert.equal(up4k준비판정(가짜문서({ 단추: [그림단추('A', 'https://accounts.google.com/SignOutOptions')] })), false);
  assert.equal(up4k준비판정(가짜문서({ 단추: [그림단추('A', null)] })), false, 'A는 href 없어도 뺀다');
  assert.equal(up4k준비판정(가짜문서({ 단추: [그림단추('DIV', 'https://x')] })), false, 'href 단추도 뺀다');
  assert.equal(up4k준비판정(가짜문서({ body: false })), false, 'body 없음');
  // 카드(그림 단추)는 「계정 세부정보」 아바타가 함께 떠야 준비
  assert.equal(up4k준비판정(가짜문서({ 단추: [그림단추('DIV')] })), false);
  assert.equal(up4k준비판정(가짜문서({ sel: ['[aria-label="계정 세부정보"]'], 단추: [그림단추('DIV')] })), true);
  // 본문이 뜨면 준비(아바타는 openAccount가 기다린다)
  assert.equal(up4k준비판정(가짜문서({ sel: ['div.batch-container'] })), true);
  assert.equal(up4k준비판정(가짜문서({ sel: ['[role=textbox], [contenteditable=true]'] })), true);
  assert.equal(up4k준비판정(가짜문서({ sel: ['button[aria-label="설정 트리거"]'] })), true);
});

const R01 = path.join(__dirname, '..', 'tools', '플로우영상', 'r01.mjs');
test('12-09 r01 · up4k · lib — 구문 검사가 통과한다', () => {
  for (const f of ['r01.mjs', 'up4k.mjs', 'lib.mjs']) {
    const r = spawnSync(process.execPath, ['--check', path.join(__dirname, '..', 'tools', '플로우영상', f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, f + ': ' + r.stderr);
  }
});

test('12-09 r01 — 첫 화면 읽기는 body null을 견디고, 「새 프로젝트」를 누르기 전에 덮개를 닫고 가운데로 끌어오며 가려짐엔 Escape · 재탐색 · DOM 클릭으로 넘어간다', () => {
  const s = fs.readFileSync(R01, 'utf8');
  assert.match(s, /document\.body && document\.body\.innerText \|\| ""/);
  assert.doesNotMatch(s, /test\(document\.body\.innerText/);
  const 누름 = s.indexOf(`await page.click('[data-synk-np="1"]', { label: "create new project" })`);
  assert.ok(누름 > 0);
  const 앞 = s.slice(0, 누름);
  assert.ok(앞.lastIndexOf('await closeOverlays(page)') > 앞.lastIndexOf('const np = await page.evaluate(findNp)'), '덮개 닫기는 단추를 좁힌 뒤 · 누르기 전');
  assert.ok(앞.lastIndexOf('await scrollNp(page)') > 앞.lastIndexOf('await closeOverlays(page)'));
  assert.match(s, /scrollIntoView\(\{ block: "center" \}\)/);
  const 뒤 = s.slice(누름);
  assert.match(뒤, /none can receive input/);
  assert.match(뒤, /press\("Escape"\)/);
  assert.match(뒤, /await page\.evaluate\(findNp\)/);
  assert.match(뒤, /el\.click\(\)/);
  assert.match(s, /\[role="dialog"\], \[aria-modal="true"\], \[role="alertdialog"\]/);
  assert.match(s, /for \(let i = 0; i < 3; i\+\+\)[\s\S]{0,40}let hit/);
  assert.match(s, /waitForTimeout\(800\)/);
});

test('12-09 r01 덮개 단추 글귀 — 닫기 · 동의 · 시작하기류만 맞고 결제 · 계정 · 로그아웃 쪽은 맞지 않는다', () => {
  const s = fs.readFileSync(R01, 'utf8');
  const m = s.match(/const OVERLAY_BTN = "([^"]+)";/);
  assert.ok(m);
  const re = new RegExp(m[1], 'i');
  for (const ok of ['확인', '동의', '모두 수락', '건너뛰기', '닫기', '계속', '시작하기', '동의하고 계속', 'Got it', 'Accept all', 'Close', 'Continue', 'Get started', 'Skip', 'OK']) assert.ok(re.test(ok), ok);
  for (const no of ['AI 크레딧 추가', '업그레이드', '로그아웃', '계정 전환', '새 프로젝트', '구독', '확인 후 결제', 'Sign out']) assert.equal(re.test(no), false, no);
});

test('12-10 --두계정보호건너뜀 — 옛 호출 호환용으로 받기만 하고, 있으나 없으나 결과가 같으며 바닥은 그대로 지킨다', () => {
  for (const 옵션 of [[], ['--두계정보호건너뜀']]) {
    const 판 = 굽기판();
    try {
      for (const x of 계정넷) 판.경고적기(x, Date.now() - 60_000);
      const r = 판.돌려(['굽기', '--계정', 'unmet23', ...옵션]);
      assert.equal(r.status, 0, 출력(r));
      assert.deepEqual(흐름(판), ['clip:unmet23:S1']);
    } finally { 판.치우기(); }
    const 판2 = 굽기판();
    try {
      fs.writeFileSync(판2.f, JSON.stringify({ unmet23: { 크레딧: 305, 크레딧때: Date.now() } }));
      const r = 판2.돌려(['굽기', '--계정', 'unmet23', ...옵션]);
      assert.equal(r.status, 1, 출력(r));
      assert.deepEqual(판2.호출(), []);
      assert.match(r.stdout, /unmet23 크레딧 305 — 바닥 300/);
    } finally { 판2.치우기(); }
  }
});

test('12-10 --두계정보호건너뜀 — 준비 · 굽기 · 4k · 넣기 밖의 명령(계정 · 점검 · 띠)에 주면 종료 2', () => {
  for (const args of [['계정'], ['점검', '아무폴더'], ['띠', '아무폴더', 's01']]) {
    const r = spawnSync(process.execPath, [TOOL, ...args, '--두계정보호건너뜀'], { encoding: 'utf8', env: 깨끗한env() });
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /--두계정보호건너뜀은 준비 · 굽기 · 4k · 넣기에만/);
  }
  const 앞 = spawnSync(process.execPath, [TOOL, '--두계정보호건너뜀', '계정'], { encoding: 'utf8', env: 깨끗한env() });
  assert.equal(앞.status, 2);
  // 허용 명령은 옵션 검사를 통과하고 다음 관문(편 폴더 없음)에서 멈춘다 — 브라우저 · 크레딧 없음
  const 허용 = spawnSync(process.execPath, [TOOL, '준비', path.join(os.tmpdir(), '없는편_두계정'), '--두계정보호건너뜀'], { encoding: 'utf8', env: 깨끗한env() });
  assert.equal(허용.status, 2);
  assert.match(허용.stderr, /편 폴더가 아님/);
});

/* ── 12-10 이미지 사용 권리 1회 동의(유호님 상시 확정 「동의 앞으로 니가 눌러」) ──
 * consent.mjs 판정은 바로 부르고, up.mjs는 모의 taskSpace · page로 진짜 파일을 돌려 동의 한 번 · 다시 올리기 한 번 분기를 본다(브라우저 · 크레딧 없음). */
const CONSENT_URL = pathToFileURL(path.join(__dirname, '..', 'tools', '플로우영상', 'consent.mjs')).href;
const UP_URL = pathToFileURL(path.join(__dirname, '..', 'tools', '플로우영상', 'up.mjs')).href;
const 동의한글 = '이 이미지를 사용할 권리 업로드하는 모든 콘텐츠에 대해 필요한 권리를 보유하고 있는지 확인하세요. Flow를 사용할 때는 Google의 금지된 사용 정책 을 준수해야 합니다. 취소 동의';
const 동의영문 = "Rights to use this image Make sure you have the required rights to any content you upload. When using Flow, you must comply with Google's Prohibited Use Policy. Cancel Agree";
const 단추 = (...xs) => xs.map((x, index) => (typeof x === 'string' ? { index, text: x } : { index, ...x }));

test('12-10 consent — unmet29 한글 · 영문 이미지 권리 동의 창은 동의 단추 하나만 고른다', async () => {
  const C = await import(CONSENT_URL);
  assert.deepEqual(C.classifyFlowConsentDialog(동의한글), { matched: true, kind: 'image-rights', reason: 'matched' });
  assert.deepEqual(C.classifyFlowConsentDialog(동의영문), { matched: true, kind: 'image-rights', reason: 'matched' });
  assert.deepEqual(C.classifyFlowConsentDialog(''), { matched: false, kind: null, reason: 'empty' });
  assert.deepEqual(C.classifyFlowConsentDialog('   '), { matched: false, kind: null, reason: 'empty' });
  assert.deepEqual(C.classifyFlowConsentDialog(null), { matched: false, kind: null, reason: 'empty' });
  const 한 = C.decideFlowConsentAction([{ index: 0, text: 동의한글, buttons: 단추('취소', '동의') }]);
  assert.equal(한.action, 'click');
  assert.equal(한.dialogIndex, 0);
  assert.equal(한.buttonIndex, 1);
  assert.equal(한.buttonText, '동의');
  assert.equal(한.dialogText, 동의한글.slice(0, 200));
  const 영 = C.decideFlowConsentAction([{ index: 3, text: 동의영문, buttons: 단추('Cancel', { text: '', ariaLabel: 'Agree' }) }]);
  assert.deepEqual([영.action, 영.dialogIndex, 영.buttonIndex, 영.buttonText], ['click', 3, 1, 'Agree']);
  // 줄바꿈 · 겹 공백이 섞인 단추 글도 정규화해 맞춘다
  assert.equal(C.pickConsentAgreeButton(단추(' 동의하고\n 계속 ')).button.label, '동의하고 계속');
  assert.equal(C.decideFlowConsentAction([]).action, 'none');
});

test('12-10 consent — 결제 · 크레딧 · 삭제 · 로그아웃 · 비정상 활동 글귀가 섞인 창은 반드시 멈춘다', async () => {
  const C = await import(CONSENT_URL);
  const 차단 = [
    'AI 크레딧 추가 크레딧을 더 구매하세요 동의',
    '결제 수단을 확인하세요 동의',
    'Google AI Pro 구독 요금제 업그레이드 동의',
    '계정을 영구 삭제하시겠습니까? 동의',
    '로그아웃하시겠습니까? 동의',
    '비정상적인 활동이 감지되었습니다 확인',
    'Add credits to continue Agree',
    'Update your billing information Accept',
    'Sign out of Flow? Agree',
    'We detected unusual activity Agree',
    'Permanently delete this project? Accept',
    `${동의한글} 크레딧 추가`,
    `${동의영문} Buy credits`,
  ];
  for (const text of 차단) {
    assert.equal(C.classifyFlowConsentDialog(text).reason, 'blocked-keyword', text);
    const d = C.decideFlowConsentAction([{ index: 0, text, buttons: 단추('취소', '동의', 'Agree') }]);
    assert.equal(d.action, 'stop', text);
    assert.equal(d.reason, 'non-consent-dialog', text);
    assert.equal(d.detail.reason, 'blocked-keyword', text);
  }
});

test('12-10 consent — 모르는 창 · 동의 창과 모르는 창 동시 · 동의 단추 0개 · 2개 · 비활성은 멈춘다(fail-closed)', async () => {
  const C = await import(CONSENT_URL);
  const 오류창 = C.decideFlowConsentAction([{ index: 0, text: '문제가 발생했습니다. 다시 시도하세요. 확인', buttons: 단추('확인') }]);
  assert.deepEqual([오류창.action, 오류창.reason, 오류창.detail.reason], ['stop', 'non-consent-dialog', 'unmatched']);
  const 동시 = C.decideFlowConsentAction([
    { index: 0, text: 동의한글, buttons: 단추('취소', '동의') },
    { index: 1, text: '새로운 기능을 소개합니다 확인', buttons: 단추('확인') },
  ]);
  assert.deepEqual([동시.action, 동시.reason, 동시.dialogIndex], ['stop', 'non-consent-dialog', 1]);
  const 둘다동의 = C.decideFlowConsentAction([
    { index: 0, text: 동의한글, buttons: 단추('취소', '동의') },
    { index: 1, text: 동의영문, buttons: 단추('Cancel', 'Agree') },
  ]);
  assert.deepEqual(둘다동의, { action: 'stop', reason: 'multiple-dialogs', count: 2 });
  const 없음 = C.decideFlowConsentAction([{ index: 0, text: 동의한글, buttons: 단추('취소', '닫기') }]);
  assert.deepEqual(없음, { action: 'stop', reason: 'no-agree-button', count: 0 });
  const 둘 = C.decideFlowConsentAction([{ index: 0, text: 동의한글, buttons: 단추('동의', 'Agree', '취소') }]);
  assert.deepEqual(둘, { action: 'stop', reason: 'ambiguous-agree-button', count: 2 });
  const 비활성 = C.decideFlowConsentAction([{ index: 0, text: 동의한글, buttons: 단추('취소', { text: '동의', disabled: true }) }]);
  assert.deepEqual(비활성, { action: 'stop', reason: 'no-agree-button', count: 0 });
  // 부정 · 비슷한 글은 동의로 보지 않는다(정확 일치만)
  assert.equal(C.pickConsentAgreeButton(단추('동의 안 함', '동의하지 않음 취소', 'Agree and buy', 'Close')).ok, false);
  assert.equal(C.pickConsentAgreeButton(undefined).reason, 'no-agree-button');
});

/* 페이지 안에서 도는 진짜 함수(up.mjs 올리기 감시 · r01.mjs 덮개 닫기 · lib.mjs 동의 판정 · 재검사)를 그대로 돌릴 아주 작은 가짜 DOM.
 * 자식 프로세스 안으로 toString()으로 옮겨 쓰므로 바깥 변수에 기대지 않는다. 선택자는 이 도구들이 쓰는 꼴(태그 · .클래스 · [속성=값] · 「A *」 · 쉼표)만 안다. */
function 가짜DOM() {
  const 눌림 = [];
  const 풀기 = (part) => {
    const p = part.trim();
    const sp = p.split(/\s+/);
    if (sp.length === 2 && sp[1] === '*') return { anc: 풀기(sp[0]) };
    const m = p.match(/^([a-zA-Z]*)((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/);
    if (!m) throw new Error('가짜 DOM이 모르는 선택자: ' + p);
    const attrs = [...m[3].matchAll(/\[([\w-]+)((\*?)=("?)([^"\]]*)\4)?\]/g)].map((a) => ({ k: a[1], v: a[2] ? a[5] : null, 품: a[3] === '*' }));
    return { tag: m[1].toUpperCase(), cls: m[2].split('.').filter(Boolean), attrs };
  };
  const 한맞음 = (e, s) => (!s.tag || e.tagName === s.tag) && s.cls.every((c) => e.cls.includes(c))
    && s.attrs.every((a) => (a.v === null ? a.k in e.attrs : a.품 ? String(e.attrs[a.k] ?? '').includes(a.v) : e.attrs[a.k] === a.v));
  const 맞음 = (e, sel) => sel.split(',').some((part) => {
    const s = 풀기(part);
    if (!s.anc) return 한맞음(e, s);
    for (let x = e.parentElement; x; x = x.parentElement) if (한맞음(x, s.anc)) return true;
    return false;
  });
  class El {
    constructor(tag, o = {}, kids = []) {
      this.tagName = tag.toUpperCase();
      this.attrs = { ...(o.attrs || {}) };
      this.cls = o.cls || [];
      this.own = o.text || '';
      this.css = { visibility: 'visible', display: 'block', position: 'static', ...(o.css || {}) };
      this.rect = { left: 0, top: 300, width: 200, height: 40, ...(o.rect || {}) };
      this.disabled = !!o.disabled;
      this.onClick = o.onClick || null;
      this.children = [];
      this.parentElement = null;
      for (const k of kids) this.append(k);
    }
    append(k) { k.parentElement = this; this.children.push(k); return k; }
    get innerText() { return [this.own, ...this.children.map((c) => c.innerText)].filter(Boolean).join(' '); }
    get textContent() { return this.innerText; }
    getAttribute(k) { return k in this.attrs ? String(this.attrs[k]) : null; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    removeAttribute(k) { delete this.attrs[k]; }
    contains(o) { for (let x = o; x; x = x.parentElement) if (x === this) return true; return false; }
    closest(sel) { for (let x = this; x; x = x.parentElement) if (맞음(x, sel)) return x; return null; }
    아래() { const out = []; const walk = (e) => { for (const c of e.children) { out.push(c); walk(c); } }; walk(this); return out; }
    querySelectorAll(sel) { return this.아래().filter((e) => 맞음(e, sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    getBoundingClientRect() { const r = this.rect; return { ...r, right: r.left + r.width, bottom: r.top + r.height }; }
    click() { 눌림.push(this.innerText || this.getAttribute('aria-label') || ''); if (this.onClick) this.onClick(this); }
    scrollIntoView() {}
  }
  const h = (tag, o, kids) => new El(tag, o, kids);
  const 놓기 = (body) => {
    globalThis.document = {
      body,
      querySelectorAll: (sel) => [body, ...body.아래()].filter((e) => 맞음(e, sel)),
      querySelector: (sel) => [body, ...body.아래()].find((e) => 맞음(e, sel)) || null,
      getElementById: (id) => [body, ...body.아래()].find((e) => e.attrs.id === id) || null,
    };
    globalThis.getComputedStyle = (e) => e.css;
    globalThis.innerHeight = 900;
    globalThis.innerWidth = 1600;
    globalThis.location = { href: 'https://labs.google/fx/ko/tools/flow' };
    return body;
  };
  return { h, 놓기, 눌림 };
}

/* 진짜 tools/플로우영상/up.mjs를 모의 page로 돌린다. 장면:
 *   { 동의때: 'chooser' | 'poll' | null, 창글, 창단추, 동의뒤비움, 다시도안됨, 다시도창, 안닫힘, 창폴링, 퍼센트까지, 퍼센트잔존 }
 *   동의때 chooser = 「업로드」를 누르면 파일 고르기 창 대신 동의 창, poll = 파일을 넣은 뒤 올리는 중에 동의 창
 *   창폴링 = n번째 올리기 감시 폴링 때 동의 창이 뜬다, 퍼센트까지 = n번째 폴링 전까지 마지막 행에 「50%」, 퍼센트잔존 = 첫 행 「50%」가 동의 뒤에도 남는다
 *   동의 단추는 lib.mjs가 재검사와 같은 page.evaluate 안에서 누르므로, 모의는 그 evaluate를 「누름」으로 친다 */
const up모의 = `
import fs from 'node:fs';
const sc = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const 기록 = { clicks: [], setFiles: 0, consentClicks: 0, unknown: [], recheck: [] };
let rows = sc.처음행 || 0, 창 = null, 동의함 = false, 고르기 = null, 폴링 = 0;
const 창열기 = () => { 창 = { text: sc.창글, buttons: sc.창단추 || ['취소', '동의'] }; };
${가짜DOM.toString()}
const D = 가짜DOM();
// 지금 상태로 화면을 다시 짓는다 — 올리기 감시(up.mjs) · 덮개 닫기(r01.mjs)의 진짜 페이지 함수가 이 화면을 읽는다
//   처음행 = 이전 묶음 행, 이전퍼센트 = 동의 전까지 첫 행에 남은 「50%」, 숨김창 = visibility:hidden 대화상자, 덮개 = { text, 단추 }
const 화면 = () => {
  const { h } = D;
  const kids = [];
  const 퍼센트 = (i) => (i === 0 && ((sc.이전퍼센트 && !동의함) || sc.퍼센트잔존)) || (i === rows - 1 && sc.퍼센트까지 && 폴링 < sc.퍼센트까지);
  // 그리드 = 새 계정 기본 「그리드 보기」: batch-container 없이 /asb/ 그림 타일만(작은 /asb/ 아이콘은 세지 않아야 한다)
  if (sc.그리드) {
    kids.push(h('img', { attrs: { src: 'https://labs.google/fx/api/asb/icon', alt: '' }, rect: { width: 24, height: 24 } }));
    for (let i = 0; i < rows; i++) kids.push(h('img', { attrs: { src: 'https://labs.google/fx/api/asb/m' + i, alt: '사용자 이미지를 표시하는 타일' }, rect: { width: 160, height: 160 } }));
  } else for (let i = 0; i < rows; i++) kids.push(h('div', { cls: ['batch-container'] }, [h('span', { text: 퍼센트(i) ? '50%' : '그림 ' + (i + 1) })]));
  if (창) kids.push(h('div', { attrs: { role: 'dialog' }, text: 창.text }));
  if (sc.숨김창) kids.push(h('div', { attrs: { role: 'dialog', 'aria-modal': 'true' }, css: { visibility: 'hidden' }, text: '숨김 알림 확인' }));
  if (sc.덮개) {
    // 덮개 = { text, 단추, attrs(덮개 속성: aria-label · aria-labelledby), 라벨(id → 글, 화면 어딘가의 제목 요소), 조상({ text, attrs } 바깥 대화상자) }
    for (const [id, t] of Object.entries(sc.덮개.라벨 || {})) kids.push(h('h2', { attrs: { id }, text: t }));
    //   단추는 글 하나 또는 { text, attrs } — 조상.단추는 바깥 대화상자에 바로 딸린 단추
    const 단추짓기 = (t) => (typeof t === 'string' ? h('button', { text: t }) : h('button', t));
    let box = h('div', { attrs: { role: 'dialog', ...(sc.덮개.attrs || {}) } }, [h('p', { text: sc.덮개.text }), ...sc.덮개.단추.map(단추짓기)]);
    if (sc.덮개.조상) box = h('div', { attrs: { role: 'dialog', ...(sc.덮개.조상.attrs || {}) } }, [h('p', { text: sc.덮개.조상.text || '' }), box, ...(sc.덮개.조상.단추 || []).map(단추짓기)]);
    kids.push(box);
  }
  return D.놓기(h('body', {}, kids));
};
const 동의누름 = () => {
  기록.consentClicks += 1;
  동의함 = true;
  if (!sc.안닫힘) {
    창 = null;
    // 동의 창이 닫히며 Flow가 직전 파일 고르기를 비우지 않은 경우에는 그 파일이 이어서 올라간다
    if ((sc.동의때 === 'poll' || sc.창폴링) && !sc.동의뒤비움 && 기록.setFiles === 1) rows += 1;
  }
};
const 넣기 = () => {
  기록.setFiles += 1;
  const n = 기록.setFiles;
  if (sc.동의때 === 'poll' && !동의함) { 창열기(); return; }
  if (n >= 2 && sc.다시도창) { 창열기(); return; }
  if (n >= 2 && sc.다시도안됨) return;
  // 첫넣기안됨 = 고르기 전에 동의한 뒤 첫 파일 넣기가 Flow에 닿지 않는다(행이 늘지 않음)
  if (n === 1 && sc.첫넣기안됨) return;
  rows += 1;
};
const page = {
  label: 'p1',
  async cdp(method) { if (method === 'Browser.getWindowForTarget') return { windowId: 1, bounds: { windowState: 'normal' } }; return {}; },
  async goto() {},
  async waitForLoadState() {},
  async waitForTimeout() {},
  keyboard: { async press() {} },
  mouse: { async click() {}, async move() {} },
  waitForFileChooser() { return new Promise((res, rej) => { 고르기 = { res, rej }; }); },
  async click(sel) {
    기록.clicks.push(sel);
    if (sel.includes('업로드')) {
      if (sc.동의때 === 'chooser' && !동의함) { 창열기(); 고르기.rej(new Error('TimeoutError: waitForFileChooser 15000ms')); return; }
      고르기.res({ async setFiles() { 넣기(); } });
    }
  },
  async evaluate(fn, arg) {
    const s = String(fn);
    const 한줄 = s.replace(/\\s+/g, '');
    if (s.includes('window.__synkHits = []')) return undefined;
    if (한줄 === '()=>innerHeight') return 900;
    if (s.includes('__synkHits.length')) return false;
    if (s.includes('설정 트리거')) return true;
    if (s.includes('프레임 이미지 선택')) return false;
    if (s.includes('data-synk-plus')) return { n: 1 };
    if (s.includes('[role=menuitem]')) return ['업로드', '애셋에서 선택'];
    if (s.includes('targetBtn.click()')) { 기록.recheck.push(arg); if (!창) return { ok: false, why: 'dialogs 0' }; 동의누름(); return { ok: true }; }
    if (s.includes('outer.map')) return 창 ? [{ index: 0, text: 창.text, buttons: 창.buttons.map((t, i) => ({ index: i, text: t, ariaLabel: '', disabled: false })) }] : [];
    if (s.includes('filter(vis).length')) return 창 ? 1 : 0;
    if (s.includes('pl.length')) { 폴링 += 1; 기록.polls = 폴링; if (sc.창폴링 === 폴링) 창열기(); 화면(); return fn(arg); }
    if (s.includes('data-synk-ov')) { 화면(); return fn(arg); }
    if (s.includes('새 프로젝트') && s.includes('home:')) return { url: 'https://labs.google/fx/ko/tools/flow', home: false };
    if (s.includes('grid_view')) return { n: 0 }; // 12-15 새 첫 화면의 「프로젝트」 탭 찾기 — 가짜 화면엔 탭이 없다
    if (s.includes('data-synk-tour')) return 0; // 12-16 skipTour — 가짜 화면엔 투어 · 변경 로그 안내 창이 없다
    if (s.includes('/asb/')) { 화면(); return fn(arg); }
    if (s.includes('div.batch-container')) return rows;
    기록.unknown.push(s.slice(0, 80));
    return undefined;
  },
};
globalThis.taskSpace = async () => ({ spaceId: 'fake-space', pages: async () => [page], page: () => page, newPage: async () => page });
globalThis.V4 = sc.v4;
await import(sc.up);
console.log('@@' + JSON.stringify({ ...기록, domClicks: D.눌림 }));
`;

function up판() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우up동의-'));
  const 편폴더 = path.join(base, 'LAB_가_mn_20261210');
  const flow = path.join(편폴더, '영상칸', 'flow');
  fs.mkdirSync(flow, { recursive: true });
  fs.writeFileSync(path.join(flow, 'results.json'), JSON.stringify({ _projects: { omni: 'https://labs.google/fx/ko/tools/flow/project/x' } }));
  const 그림 = [1, 2].map((i) => { const f = path.join(base, `s${i}.jpg`); fs.writeFileSync(f, 'x'); return f.split(path.sep).join('/'); });
  fs.mkdirSync(path.join(base, '상태'), { recursive: true });
  fs.writeFileSync(path.join(base, '상태', 'flow_메일.json'), JSON.stringify({ unmet29: 'unmet29@example.com' }));
  const 모의 = path.join(base, 'up모의.mjs');
  fs.writeFileSync(모의, up모의, 'utf8');
  let n = 0;
  const 돌려 = (장면) => {
    n += 1;
    const v4 = { 편: 편폴더.split(path.sep).join('/'), round: `up-t${n}`, files: 그림, proj: 장면.proj || 'omni', account: 'unmet29' };
    const 장면파일 = path.join(base, `장면${n}.json`);
    fs.writeFileSync(장면파일, JSON.stringify({ 창글: 동의한글, up: UP_URL, ...장면, v4 }));
    const r = spawnSync(process.execPath, [모의, 장면파일], { encoding: 'utf8', timeout: 60000, env: { ...깨끗한env(), SYNK_FLOW_ACCOUNTS: path.join(base, '상태', 'flow_계정.json') } });
    const 줄 = r.stdout.split(/\r?\n/).filter((l) => l.startsWith('{')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const 기록줄 = r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@'));
    return { r, 줄, 단계: 줄.map((s) => s.step), 기록: 기록줄 ? JSON.parse(기록줄.slice(2)) : null, 오류: (줄.find((s) => s.step === '오류') || {}).e || '' };
  };
  return { 돌려, 치우기: () => fs.rmSync(base, { recursive: true, force: true }) };
}

test('12-10 up.mjs — 이미지 권리 동의는 한 번만 누르고, 동의 뒤 비워진 묶음은 딱 한 번만 다시 올린다', () => {
  const 판 = up판();
  try {
    // ① 파일을 넣은 뒤 동의 창 → 동의 → Flow가 파일을 비움 → 같은 묶음 다시 한 번 → 올라감
    const a = 판.돌려({ 동의때: 'poll', 동의뒤비움: true });
    assert.equal(a.r.status, 0, a.r.stderr);
    assert.equal(a.오류, '', JSON.stringify(a.줄));
    assert.deepEqual(a.기록.unknown, []);
    assert.equal(a.기록.consentClicks, 1);
    assert.equal(a.기록.setFiles, 2);
    assert.deepEqual([a.기록.recheck[0].buttonIndex, a.기록.recheck[0].buttonText, a.기록.recheck[0].expectedFullText], [1, '동의', 동의한글]);
    assert.deepEqual(a.단계.filter((s) => /동의|올리기 끝|파일 넣음/.test(s)), ['파일 넣음', '이미지 권리 동의 누름', '올리기 끝', '동의 뒤 다시 올리기', '파일 넣음', '올리기 끝']);
    // ② 동의 뒤 Flow가 이어서 올리면 다시 올리지 않는다
    const b = 판.돌려({ 동의때: 'poll', 동의뒤비움: false });
    assert.equal(b.오류, '');
    assert.equal(b.기록.consentClicks, 1);
    assert.equal(b.기록.setFiles, 1);
    assert.ok(!b.단계.includes('동의 뒤 다시 올리기'));
    // ③ 「업로드」를 누르자 파일 고르기 창 대신 동의 창 → 동의 → + · 업로드 · 파일 넣기를 한 번 더
    const c = 판.돌려({ 동의때: 'chooser' });
    assert.equal(c.오류, '', JSON.stringify(c.줄));
    assert.equal(c.기록.consentClicks, 1);
    assert.equal(c.기록.setFiles, 1);
    assert.equal(c.기록.clicks.filter((x) => x.includes('업로드')).length, 2);
    assert.equal(c.기록.clicks.filter((x) => x === '[data-synk-plus="1"]').length, 2);
    // ④ 영문 창(Cancel · Agree)도 같은 길
    const d = 판.돌려({ 동의때: 'poll', 동의뒤비움: true, 창글: 동의영문, 창단추: ['Cancel', 'Agree'] });
    assert.equal(d.오류, '');
    assert.equal(d.기록.recheck[0].buttonText, 'Agree');
  } finally { 판.치우기(); }
});

test('12-10 up.mjs — 다시 올리기에서도 안 되거나 창이 또 뜨거나, 동의 창이 아니면 누르지 않고 멈춘다(fail-closed)', () => {
  const 판 = up판();
  try {
    const a = 판.돌려({ 동의때: 'poll', 동의뒤비움: true, 다시도안됨: true });
    assert.match(a.오류, /동의 뒤 다시 올려도 올라가지 않음/);
    assert.equal(a.기록.consentClicks, 1);
    assert.equal(a.기록.setFiles, 2);
    const b = 판.돌려({ 동의때: 'poll', 동의뒤비움: true, 다시도창: true });
    assert.match(b.오류, /올리는 중 창이 뜸/);
    assert.equal(b.기록.consentClicks, 1);
    assert.equal(b.기록.setFiles, 2);
    // 결제 · 크레딧 글귀 창: 누르지 않고 멈춤
    const c = 판.돌려({ 동의때: 'poll', 창글: 'AI 크레딧 추가 결제 수단을 확인하세요 취소 동의' });
    assert.match(c.오류, /올리는 중 창이 뜸/);
    assert.equal(c.기록.consentClicks, 0);
    assert.ok(!c.기록.clicks.includes('[data-synk-consent-ok="1"]'));
    // 고르기 창 대신 모르는 창: 원래 오류 그대로 던지고 누르지 않는다
    const d = 판.돌려({ 동의때: 'chooser', 창글: '문제가 발생했습니다 확인', 창단추: ['확인'] });
    assert.match(d.오류, /TimeoutError/);
    assert.equal(d.기록.consentClicks, 0);
    assert.equal(d.기록.setFiles, 0);
    // 동의 단추가 두 개면 멈춤
    const e = 판.돌려({ 동의때: 'poll', 창단추: ['동의', 'Agree'] });
    assert.match(e.오류, /올리는 중 창이 뜸/);
    assert.equal(e.기록.consentClicks, 0);
    // 눌러도 창이 안 닫히면 동의로 치지 않는다
    const f = 판.돌려({ 동의때: 'poll', 안닫힘: true });
    assert.match(f.오류, /올리는 중 창이 뜸/);
    assert.equal(f.기록.consentClicks, 1);
    assert.ok(f.단계.includes('이미지 권리 동의 누름'));
  } finally { 판.치우기(); }
});

test('12-10 consent 연결 — lib re-export · 실행기 문법 · 요약 로그 글귀', async () => {
  const C = await import(CONSENT_URL);
  const r = lib돌리기(os.tmpdir(), `console.log(JSON.stringify({ a: typeof L.acceptImageRightsConsent, b: typeof L.classifyFlowConsentDialog, c: typeof L.pickConsentAgreeButton, d: typeof L.decideFlowConsentAction, same: L.decideFlowConsentAction([]).action }));`);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split(/\r?\n/).pop()), { a: 'function', b: 'function', c: 'function', d: 'function', same: C.decideFlowConsentAction([]).action });
  for (const f of ['consent.mjs', 'lib.mjs', 'up.mjs', 'r01.mjs']) {
    const k = spawnSync(process.execPath, ['--check', path.join(__dirname, '..', 'tools', '플로우영상', f)], { encoding: 'utf8' });
    assert.equal(k.status, 0, `${f} ${k.stderr}`);
  }
  const 도구 = fs.readFileSync(TOOL, 'utf8');
  assert.match(도구, /이미지 권리 동의 누름\|동의 뒤 다시 올리기\|덮개 닫음/);
  const r01 = fs.readFileSync(path.join(__dirname, '..', 'tools', '플로우영상', 'r01.mjs'), 'utf8');
  assert.match(r01, /Agree\|I agree/);
  assert.match(r01, /if \(i === 2 \|\| i === 6\) await closeOverlays\(page\)/);
});

/* ── 12-10 GPT 6.2 Sol r1 교차 검수 반영(P0 3건 · P1 3건) ──
 * 페이지 함수는 가짜 DOM 위에서 진짜로 돌린다(r01.mjs · up.mjs는 모의 page로 진짜 파일을, lib.mjs는 acceptImageRightsConsent를 바로). 브라우저 · 크레딧 없음. */
const R01_URL = pathToFileURL(R01).href;
const 긴동의 = "Rights to use this image Make sure you have the required rights to any content you upload. When using Flow, you must comply with Google's Prohibited Use Policy. Please review the policy carefully before uploading images to this project so everything stays within the rules.";

/** 진짜 lib.mjs의 acceptImageRightsConsent를 가짜 DOM 위에서 부른다. 본문은 box를 짓고 D.놓기로 화면에 둔다(page.뒤(n)는 n번째 evaluate 직전에 불린다) */
function lib동의(본문) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), '플로우lib동의-'));
  try {
    const r = lib돌리기(base, `${가짜DOM.toString()}
const D = 가짜DOM();
const { h } = D;
const page = {
  n: 0, 뒤: null, clicks: [],
  async evaluate(fn, arg) { this.n += 1; if (this.뒤) this.뒤(this.n); return fn(arg); },
  async click(sel) { this.clicks.push(sel); const e = document.querySelector(sel); if (e) e.click(); },
  async waitForTimeout() {},
};
const 긴동의 = ${JSON.stringify(긴동의)};
${본문}
const r = await L.acceptImageRightsConsent(page, 'lib-t');
console.log('@@' + JSON.stringify({ r, clicks: page.clicks, dom: D.눌림 }));`);
    const 줄 = r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@'));
    assert.ok(줄, r.stderr + r.stdout);
    return JSON.parse(줄.slice(2));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
}

test('12-10 r1 P0-2 consent — 「Delete this project? See the Prohibited Use Policy.」 + Accept은 막고, 이미지 사용 권리 글이 있어야 동의 창으로 본다', async () => {
  const C = await import(CONSENT_URL);
  const 삭제창 = 'Delete this project? See the Prohibited Use Policy.';
  assert.equal(C.classifyFlowConsentDialog(삭제창).reason, 'blocked-keyword');
  const d = C.decideFlowConsentAction([{ index: 0, text: `${삭제창} Accept`, buttons: 단추('Accept') }]);
  assert.deepEqual([d.action, d.reason, d.detail.reason], ['stop', 'non-consent-dialog', 'blocked-keyword']);
  for (const t of ['이 프로젝트를 삭제할까요? 이 이미지를 사용할 권리 동의', 'Remove this image? Rights to use this image Agree', 'Erase all files? Rights to use these files Agree', '이미지를 제거합니다 이 이미지를 사용할 권리 동의', `${동의영문} Delete`]) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'blocked-keyword', t);
  }
  // 정책 글만 있는 창은 동의 창이 아니다(「profile」 속 file처럼 낱말 안 글자도 근거로 치지 않는다)
  for (const t of ['See the Prohibited Use Policy. Accept', 'Flow를 사용할 때는 Google의 금지된 사용 정책을 준수해야 합니다. 동의', 'Prohibited Use Policy profile Agree']) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'unmatched', t);
  }
  // 12-10 r2 P1-1: 정책 안내 창은 업로드 · 이미지 낱말이 섞여도 동의 창이 아니다(r2 시험에서 따로 본다)
  for (const t of ['Make sure you have the required rights to any content you upload. Agree', 'Rights to use these files Agree', 긴동의]) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'matched', t);
  }
  // r01 덮개 닫기는 consent.mjs의 같은 상수를 쓴다(드리프트 없음)
  assert.ok(C.CONSENT_BLOCK_RE instanceof RegExp);
  const r01 = fs.readFileSync(R01, 'utf8');
  assert.match(r01, /const OVERLAY_SKIP = CONSENT_BLOCK_RE\.source;/);
  assert.match(r01, /import\(new URL\("\.\/consent\.mjs", import\.meta\.url\)\.href\)/);
});

test('12-10 r1 P0-1 r01 — closeOverlays는 「Delete this project?」 덮개의 Agree를 누르지 않고, 같은 꼴의 환영 덮개 Agree만 누른다(진짜 r01.mjs · 가짜 DOM)', () => {
  const 판 = up판();
  try {
    const 삭제 = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개: { text: 'Delete this project? This cannot be undone.', 단추: ['Agree'] } });
    assert.ok(삭제.단계.includes('첫 화면'), JSON.stringify(삭제.줄));
    assert.match(삭제.오류, /Flow 첫 화면이 아님/);
    assert.deepEqual(삭제.기록.domClicks, []);
    assert.ok(!삭제.단계.includes('덮개 닫음'));
    assert.deepEqual(삭제.기록.unknown, []);
    // 대조: 같은 자리 · 같은 단추라도 막을 글이 없으면 누른다(가짜 DOM에서 진짜 closeOverlays가 돌았음을 보인다)
    const 환영 = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개: { text: 'Welcome to Flow', 단추: ['Agree'] } });
    assert.ok(환영.기록.domClicks.length > 0 && 환영.기록.domClicks.every((t) => t === 'Agree'), JSON.stringify(환영.기록));
    assert.ok(환영.단계.includes('덮개 닫음'));
  } finally { 판.치우기(); }
});

test('12-10 r1 P0-3 lib — 판정 뒤 200자 너머에 「Payment authorization」이 덧붙으면 consent-recheck-failed로 누르지 않는다', () => {
  assert.ok(긴동의.length > 200);
  const 짓기 = `
const box = h('div', { attrs: { role: 'dialog' } }, [h('p', { text: 긴동의 }), h('button', { text: 'Cancel' }), h('button', { text: 'Agree', onClick: () => { box.css.display = 'none'; } })]);
D.놓기(h('body', {}, [box]));`;
  const 덧붙음 = lib동의(`${짓기}
page.뒤 = (n) => { if (n === 2) box.append(h('p', { text: 'Payment authorization required before continuing' })); };`);
  assert.equal(덧붙음.r.acted, false);
  assert.equal(덧붙음.r.reason, 'consent-recheck-failed');
  assert.equal(덧붙음.r.why, 'dialog text changed');
  assert.deepEqual(덧붙음.clicks, []);
  assert.deepEqual(덧붙음.dom, []);
  // 대조: 글이 그대로면 그 동의 단추 하나만 누른다
  const 그대로 = lib동의(짓기);
  assert.equal(그대로.r.acted, true, JSON.stringify(그대로.r));
  assert.deepEqual(그대로.clicks, []); // r2 P0-2: page.click 왕복 없이 재검사와 같은 evaluate 안에서 동기로 누른다
  assert.deepEqual(그대로.dom, ['Agree']);
});

test('12-10 r1 P1-1 lib — 바깥 동의 role=dialog 안 모르는 role=alertdialog에만 Agree가 있으면 누르지 않고 nested-dialog로 멈춘다', async () => {
  for (const 안쪽 of [{ role: 'alertdialog' }, { 'aria-modal': 'true' }]) {
    const r = lib동의(`
const box = h('div', { attrs: { role: 'dialog' } }, [h('p', { text: 긴동의 }), h('button', { text: 'Cancel' }),
  h('div', { attrs: ${JSON.stringify(안쪽)} }, [h('p', { text: 'Notice' }), h('button', { text: 'Agree' })])]);
D.놓기(h('body', {}, [box]));`);
    assert.equal(r.r.acted, false, JSON.stringify(안쪽));
    assert.equal(r.r.reason, 'nested-dialog', JSON.stringify(r.r));
    assert.deepEqual(r.clicks, []);
    assert.deepEqual(r.dom, []);
  }
  // 안쪽 창 단추는 바깥 창 단추 목록에도 들지 않는다(바깥 창엔 Cancel뿐) — 판정 함수도 nested가 있으면 멈춘다
  const C = await import(CONSENT_URL);
  assert.deepEqual(C.decideFlowConsentAction([{ index: 0, text: 긴동의, nested: 1, buttons: 단추('Cancel', 'Agree') }]), { action: 'stop', reason: 'nested-dialog', dialogIndex: 0, count: 1 });
});

test('12-10 r1 P1-2 up.mjs — visibility:hidden 숨김 대화상자가 있어도 올리는 중 창으로 보지 않아 정상 올리기가 멈추지 않는다', () => {
  const 판 = up판();
  try {
    const a = 판.돌려({ 동의때: null, 숨김창: true });
    assert.equal(a.r.status, 0, a.r.stderr);
    assert.equal(a.오류, '', JSON.stringify(a.줄));
    assert.deepEqual(a.기록.unknown, []);
    assert.equal(a.기록.setFiles, 1);
    assert.equal(a.기록.consentClicks, 0);
    assert.ok(!a.단계.includes('올리는 중 창 — 동의 창 아님'));
    const 끝 = a.줄.find((s) => s.step === '올리기 끝');
    assert.deepEqual(끝.dialogs, []);
    assert.equal(끝.rows, 1);
  } finally { 판.치우기(); }
});

test('12-10 r1 P1-3 up.mjs — 동의 전 첫 폴링에 이전 묶음 50%가 보였어도 동의 뒤 행 수가 그대로면 같은 묶음을 한 번 다시 올린다', () => {
  const 판 = up판();
  try {
    const a = 판.돌려({ 동의때: 'poll', 동의뒤비움: true, 처음행: 1, 이전퍼센트: true });
    assert.equal(a.오류, '', JSON.stringify(a.줄));
    assert.deepEqual(a.기록.unknown, []);
    assert.equal(a.기록.consentClicks, 1);
    assert.equal(a.기록.setFiles, 2);
    const 첫끝 = a.줄.find((s) => s.step === '올리기 끝');
    assert.equal(첫끝.rows, 1);
    const 다시 = a.줄.find((s) => s.step === '동의 뒤 다시 올리기');
    assert.ok(다시, JSON.stringify(a.단계));
    assert.deepEqual([다시.rowsBefore, 다시.baseRows, 다시.rowsAfter], [1, 1, 1]);
    const 끝 = a.줄.filter((s) => s.step === '올리기 끝').pop();
    assert.deepEqual([끝.retry, 끝.rows], [true, 2]);
    // 대조: 동의 창이 닫히며 Flow가 이어 올리면(행이 곧바로 늚) 다시 올리지 않는다
    const b = 판.돌려({ 동의때: 'poll', 동의뒤비움: false, 처음행: 1, 이전퍼센트: true });
    assert.equal(b.오류, '');
    assert.equal(b.기록.setFiles, 1);
    assert.ok(!b.단계.includes('동의 뒤 다시 올리기'));
  } finally { 판.치우기(); }
});

/* ── 12-10 GPT 6.2 Sol r2 재검수 반영(P0 2건 · P1 4건) ── 진짜 r01.mjs · up.mjs · lib.mjs를 가짜 DOM · 모의 page로 돌린다(브라우저 · 크레딧 없음). */

test('12-10 r2 P0-1 r01 — 덮개 aria-label · aria-labelledby · 조상 대화상자의 삭제 글귀가 있으면 OK를 누르지 않는다', () => {
  const 판 = up판();
  try {
    const 장면들 = {
      'aria-label': { text: 'Are you sure?', 단추: ['OK'], attrs: { 'aria-label': 'Delete this project?' } },
      'aria-labelledby': { text: 'Are you sure?', 단추: ['OK'], attrs: { 'aria-labelledby': 'ttl' }, 라벨: { ttl: 'Delete this project?' } },
      '조상 글': { text: 'Notice', 단추: ['OK'], 조상: { text: 'Delete this project? This cannot be undone.' } },
      '조상 aria-label': { text: 'Notice', 단추: ['OK'], 조상: { attrs: { 'aria-label': 'Remove all files' } } },
      '조상 aria-labelledby': { text: 'Notice', 단추: ['OK'], 조상: { attrs: { 'aria-labelledby': 'ttl2' } }, 라벨: { ttl2: '프로젝트를 삭제할까요?' } },
    };
    for (const [이름, 덮개] of Object.entries(장면들)) {
      const r = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개 });
      assert.ok(r.단계.includes('첫 화면'), 이름 + JSON.stringify(r.줄));
      assert.deepEqual(r.기록.domClicks, [], 이름);
      assert.ok(!r.단계.includes('덮개 닫음'), 이름);
      assert.deepEqual(r.기록.unknown, [], 이름);
    }
    // 대조: 라벨 · 조상이 평범한 환영 글이면 같은 꼴의 OK는 누른다(가짜 DOM에서 새 검사 길이 실제로 돌았음을 보인다)
    const 환영 = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개: { text: 'Notice', 단추: ['OK'], attrs: { 'aria-labelledby': 'w' }, 라벨: { w: 'Welcome' }, 조상: { text: 'Welcome to Flow', attrs: { 'aria-label': 'Welcome' } } } });
    assert.ok(환영.기록.domClicks.length > 0 && 환영.기록.domClicks.every((t) => t === 'OK'), JSON.stringify(환영.기록));
    assert.ok(환영.단계.includes('덮개 닫음'));
  } finally { 판.치우기(); }
});

test('12-10 r2 P1-1 consent — 「Prohibited Use Policy ... upload images」 같은 일반 정책 안내 창은 동의 창으로 보지 않고 멈춘다', async () => {
  const C = await import(CONSENT_URL);
  const 정책창 = [
    'Prohibited Use Policy. Do not upload images that violate our rules. Agree',
    'When using Flow, comply with the Prohibited Use Policy for uploaded images. Agree',
    'Google 금지된 사용 정책 안내: 이미지를 업로드할 때 규칙을 지키세요 동의',
    '금지된 사용 정책을 지켜 업로드하세요 동의',
  ];
  for (const t of 정책창) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'unmatched', t);
    const d = C.decideFlowConsentAction([{ index: 0, text: t, buttons: 단추('Agree') }]);
    assert.deepEqual([d.action, d.reason, d.detail.reason], ['stop', 'non-consent-dialog', 'unmatched'], t);
  }
  // 실제 권리 동의 글은 그대로 통과(정책 문장이 함께 있어도)
  assert.equal(C.classifyFlowConsentDialog(동의영문).reason, 'matched');
  assert.equal(C.classifyFlowConsentDialog(동의한글).reason, 'matched');
  assert.ok(C.AGREE_RE instanceof RegExp && C.NEGATIVE_RE instanceof RegExp);
});

test('12-10 r2 P0-2 · P1-2 lib — 재검사 때 두 번째 Agree가 활성화되거나 200자 뒤 결제 글이 붙으면 누르지 않고, 그대로면 같은 evaluate 안에서 btn.click()으로 누른다', () => {
  const 짓기 = `
const box = h('div', { attrs: { role: 'dialog' } }, [h('p', { text: 긴동의 }), h('button', { text: 'Cancel' }),
  h('button', { text: 'Agree', onClick: () => { box.css.display = 'none'; } }), h('button', { text: 'Agree', disabled: true })]);
const 둘째 = box.children[3];
D.놓기(h('body', {}, [box]));`;
  // 첫 판정 때는 둘째 Agree가 비활성이라 동의 단추 하나 — 재검사(두 번째 evaluate) 직전에 켜지면 멈춘다
  const 켜짐 = lib동의(`${짓기}
page.뒤 = (n) => { if (n === 2) 둘째.disabled = false; };`);
  assert.equal(켜짐.r.acted, false);
  assert.equal(켜짐.r.reason, 'consent-recheck-failed');
  assert.equal(켜짐.r.why, 'agree buttons 2');
  assert.deepEqual(켜짐.clicks, []);
  assert.deepEqual(켜짐.dom, []);
  // aria-disabled로 막혀 있던 둘째가 풀려도 같다
  const 아리아 = lib동의(`
const box = h('div', { attrs: { role: 'dialog' } }, [h('p', { text: 긴동의 }), h('button', { text: 'Cancel' }), h('button', { text: 'Agree' }), h('button', { text: 'Agree', attrs: { 'aria-disabled': 'true' } })]);
D.놓기(h('body', {}, [box]));
page.뒤 = (n) => { if (n === 2) box.children[3].removeAttribute('aria-disabled'); };`);
  assert.deepEqual([아리아.r.acted, 아리아.r.reason, 아리아.r.why], [false, 'consent-recheck-failed', 'agree buttons 2']);
  assert.deepEqual(아리아.dom, []);
  // 200자 뒤에 결제 글이 붙으면 멈춘다
  const 결제 = lib동의(`${짓기}
page.뒤 = (n) => { if (n === 2) box.append(h('p', { text: 'Payment authorization required before continuing' })); };`);
  assert.deepEqual([결제.r.acted, 결제.r.reason, 결제.r.why], [false, 'consent-recheck-failed', 'dialog text changed']);
  assert.deepEqual(결제.dom, []);
  // 단추 차례가 바뀌면(앞에 다른 단추가 끼면) 멈춘다
  const 밀림 = lib동의(`${짓기}
page.뒤 = (n) => { if (n === 2) { const x = h('button', { text: '' , attrs: { 'aria-label': 'Help' } }); x.parentElement = box; box.children.splice(1, 0, x); } };`);
  assert.equal(밀림.r.acted, false);
  assert.equal(밀림.r.reason, 'consent-recheck-failed');
  assert.deepEqual(밀림.dom, []);
  // 대조: 그대로면 page.click 없이(재검사~누르기 사이 비동기 틈 0) 그 동의 단추 하나만 DOM click으로 누른다
  const 그대로 = lib동의(짓기);
  assert.equal(그대로.r.acted, true, JSON.stringify(그대로.r));
  assert.deepEqual(그대로.clicks, []);
  assert.deepEqual(그대로.dom, ['Agree']);
  // 실제 코드에도 page.click으로 누르는 길이 남아 있지 않다
  const lib = fs.readFileSync(path.join(__dirname, '..', 'tools', '플로우영상', 'lib.mjs'), 'utf8');
  assert.ok(!lib.includes('data-synk-consent-ok'));
  assert.match(lib, /targetBtn\.scrollIntoView\(\{ block: "center" \}\); targetBtn\.click\(\);/);
});

test('12-10 r2 P1-3 up.mjs — 동의 뒤에도 이전 묶음 50%가 남아 있고 행 수가 그대로면 진행으로 치지 않고 같은 묶음을 딱 한 번 다시 올린다', () => {
  const 판 = up판();
  try {
    const a = 판.돌려({ 동의때: 'poll', 동의뒤비움: true, 처음행: 1, 퍼센트잔존: true });
    assert.equal(a.오류, '', JSON.stringify(a.줄));
    assert.deepEqual(a.기록.unknown, []);
    assert.equal(a.기록.consentClicks, 1);
    assert.equal(a.기록.setFiles, 2);
    const 첫끝 = a.줄.find((s) => s.step === '올리기 끝');
    assert.deepEqual([첫끝.rows, 첫끝.pct], [1, 1]);
    const 다시 = a.줄.filter((s) => s.step === '동의 뒤 다시 올리기');
    assert.equal(다시.length, 1, JSON.stringify(a.단계));
    assert.deepEqual([다시[0].baseRows, 다시[0].rowsAfter], [1, 1]);
    const 끝 = a.줄.filter((s) => s.step === '올리기 끝').pop();
    assert.deepEqual([끝.retry, 끝.rows], [true, 2]);
    // 대조: 50%가 남아도 동의 직후 새 행이 늘면(Flow가 이어 올림) 다시 올리지 않는다
    const b = 판.돌려({ 동의때: 'poll', 동의뒤비움: false, 처음행: 1, 퍼센트잔존: true });
    assert.equal(b.오류, '', JSON.stringify(b.줄));
    assert.equal(b.기록.setFiles, 1);
    assert.ok(!b.단계.includes('동의 뒤 다시 올리기'));
  } finally { 판.치우기(); }
});

test('12-10 r2 P1-4 up.mjs — 30번째 폴링에서 동의 창을 닫아도 닫힌 뒤 화면을 다시 읽고 정상으로 끝난다', () => {
  const 판 = up판();
  try {
    const a = 판.돌려({ 동의때: null, 창폴링: 30, 퍼센트까지: 30 });
    assert.equal(a.r.status, 0, a.r.stderr);
    assert.equal(a.오류, '', JSON.stringify(a.줄));
    assert.deepEqual(a.기록.unknown, []);
    assert.equal(a.기록.consentClicks, 1);
    assert.equal(a.기록.setFiles, 1);
    assert.ok(a.기록.polls > 30, String(a.기록.polls));
    assert.ok(a.기록.polls <= 40, String(a.기록.polls));
    const 끝 = a.줄.find((s) => s.step === '올리기 끝');
    assert.deepEqual(끝.dialogs, []);
    assert.equal(끝.rows, 2);
    assert.ok(!a.단계.includes('동의 뒤 다시 올리기'));
  } finally { 판.치우기(); }
});

/* ── 12-10 GPT 6.2 Sol r3 재검수 반영(핵심 4건) ── 진짜 r01.mjs · lib.mjs · consent.mjs · up.mjs를 가짜 DOM · 모의 page로 돌린다(브라우저 · 크레딧 없음). */

test('12-10 r3 r01 — 평범한 바깥 덮개 안에 든 삭제 aria-label 창의 OK와, 단추 자신에 삭제 글귀가 있는 OK는 누르지 않는다', () => {
  const 판 = up판();
  try {
    const 장면들 = {
      // 바깥 덮개는 막을 글이 없지만 그 안의 중첩 창이 「Delete this project?」 — 바깥 덮개 차례에서 안쪽 OK를 고르면 안 된다
      '중첩 삭제 창': { text: 'Are you sure?', 단추: ['OK'], attrs: { 'aria-label': 'Delete this project?' }, 조상: { text: 'Welcome to Flow' } },
      '단추 aria-label': { text: 'Welcome to Flow', 단추: [{ text: 'OK', attrs: { 'aria-label': 'Delete project' } }] },
      '단추 글': { text: 'Welcome to Flow', 단추: [{ text: 'OK', attrs: { 'aria-label': 'Remove all files and continue' } }] },
    };
    for (const [이름, 덮개] of Object.entries(장면들)) {
      const r = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개 });
      assert.ok(r.단계.includes('첫 화면'), 이름 + JSON.stringify(r.줄));
      assert.deepEqual(r.기록.domClicks, [], 이름);
      assert.ok(!r.단계.includes('덮개 닫음'), 이름);
      assert.deepEqual(r.기록.unknown, [], 이름);
    }
    // 대조: 바깥 덮개에 바로 딸린 「Got it」은 누르고, 안쪽 삭제 창의 OK는 끝내 누르지 않는다
    const 바깥 = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개: { text: 'Are you sure?', 단추: ['OK'], attrs: { 'aria-label': 'Delete this project?' }, 조상: { text: 'Welcome to Flow', 단추: ['Got it'] } } });
    assert.ok(바깥.기록.domClicks.length > 0 && 바깥.기록.domClicks.every((t) => t === 'Got it'), JSON.stringify(바깥.기록));
    assert.ok(바깥.단계.includes('덮개 닫음'));
  } finally { 판.치우기(); }
});

test('12-10 r3 lib — aria-label · aria-labelledby 제목에만 「Delete this project?」가 있으면 본문이 권리 동의 글이어도 누르지 않는다', () => {
  const 본문 = 'Make sure you have the rights to use this image before uploading.';
  const 라벨 = lib동의(`
const box = h('div', { attrs: { role: 'dialog', 'aria-label': 'Delete this project?' } }, [h('p', { text: ${JSON.stringify(본문)} }), h('button', { text: 'Cancel' }), h('button', { text: 'Agree' })]);
D.놓기(h('body', {}, [box]));`);
  assert.deepEqual([라벨.r.acted, 라벨.r.reason, 라벨.r.detail && 라벨.r.detail.reason], [false, 'non-consent-dialog', 'blocked-keyword'], JSON.stringify(라벨.r));
  assert.deepEqual(라벨.dom, []);
  const 제목 = lib동의(`
const box = h('div', { attrs: { role: 'dialog', 'aria-labelledby': 'ttl' } }, [h('p', { text: ${JSON.stringify(본문)} }), h('button', { text: 'Cancel' }), h('button', { text: 'Agree' })]);
D.놓기(h('body', {}, [h('h2', { attrs: { id: 'ttl' }, text: 'Delete this project?' }), box]));`);
  assert.deepEqual([제목.r.acted, 제목.r.reason, 제목.r.detail && 제목.r.detail.reason], [false, 'non-consent-dialog', 'blocked-keyword'], JSON.stringify(제목.r));
  assert.deepEqual(제목.dom, []);
  // 재검사도 같은 fullText를 본다: 판정 뒤 aria-label에만 삭제 글이 붙으면 멈춘다
  const 붙음 = lib동의(`
const box = h('div', { attrs: { role: 'dialog' } }, [h('p', { text: ${JSON.stringify(본문)} }), h('button', { text: 'Cancel' }), h('button', { text: 'Agree' })]);
D.놓기(h('body', {}, [box]));
page.뒤 = (n) => { if (n === 2) box.setAttribute('aria-label', 'Delete this project?'); };`);
  assert.deepEqual([붙음.r.acted, 붙음.r.reason, 붙음.r.why], [false, 'consent-recheck-failed', 'dialog text changed']);
  assert.deepEqual(붙음.dom, []);
  // 대조: 제목이 「Rights to use this image」면 판정 · 재검사가 같은 fullText로 맞아 그 Agree 하나만 누른다
  const 정상 = lib동의(`
const box = h('div', { attrs: { role: 'dialog', 'aria-labelledby': 'ttl' } }, [h('p', { text: 'Make sure you have the required rights to any content you upload.' }), h('button', { text: 'Cancel' }), h('button', { text: 'Agree', onClick: () => { box.css.display = 'none'; } })]);
D.놓기(h('body', {}, [h('h2', { attrs: { id: 'ttl' }, text: 'Rights to use this image' }), box]));`);
  assert.equal(정상.r.acted, true, JSON.stringify(정상.r));
  assert.deepEqual(정상.dom, ['Agree']);
});

test('12-10 r3 consent — 「If you do not have the required rights, do not upload images.」 정책 안내문은 동의 창으로 보지 않는다', async () => {
  const C = await import(CONSENT_URL);
  for (const t of [
    'If you do not have the required rights, do not upload images. Agree',
    'Users without the required rights to these files must not upload them. Accept',
    'You need the necessary rights for any content you upload. Agree',
  ]) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'unmatched', t);
    const d = C.decideFlowConsentAction([{ index: 0, text: t, buttons: 단추('Agree') }]);
    assert.deepEqual([d.action, d.reason], ['stop', 'non-consent-dialog'], t);
  }
  // 실제 확인 요청 문구는 그대로 받는다
  for (const t of ['Make sure you have the required rights to any content you upload. Agree', 'Make sure you have necessary rights to these images. Agree', 동의영문, 동의한글]) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'matched', t);
  }
});

test('12-10 r3 up.mjs — 고르기 전 동의 · 다시 올리기에서 이전 묶음 50%가 남아도 행이 늘지 않으면 진행으로 치지 않는다', () => {
  const 판 = up판();
  try {
    // 고르기 전에 동의 → 첫 넣기가 닿지 않음(행 그대로, 이전 묶음 50% 잔존) → 4회 무응답 뒤 같은 묶음을 한 번 다시 올려 성공
    const a = 판.돌려({ 동의때: 'chooser', 첫넣기안됨: true, 처음행: 1, 퍼센트잔존: true });
    assert.equal(a.r.status, 0, a.r.stderr);
    assert.equal(a.오류, '', JSON.stringify(a.줄));
    assert.deepEqual(a.기록.unknown, []);
    assert.equal(a.기록.consentClicks, 1);
    assert.equal(a.기록.setFiles, 2);
    const 다시 = a.줄.filter((s) => s.step === '동의 뒤 다시 올리기');
    assert.equal(다시.length, 1, JSON.stringify(a.단계));
    assert.deepEqual([다시[0].baseRows, 다시[0].rowsAfter], [1, 1]);
    const 첫끝 = a.줄.find((s) => s.step === '올리기 끝');
    assert.deepEqual([첫끝.rows, 첫끝.pct], [1, 1]);
    const 끝 = a.줄.filter((s) => s.step === '올리기 끝').pop();
    assert.deepEqual([끝.retry, 끝.rows], [true, 2]);
    // 다시 올려도 행이 늘지 않으면 50%가 남아 있어도 성공으로 치지 않고 멈춘다 — 두 감시 모두 폴링 2회 + 무응답 4회(6회)씩만 본다
    const b = 판.돌려({ 동의때: 'chooser', 첫넣기안됨: true, 다시도안됨: true, 처음행: 1, 퍼센트잔존: true });
    assert.match(b.오류, /동의 뒤 다시 올려도 올라가지 않음/);
    assert.equal(b.기록.consentClicks, 1);
    assert.equal(b.기록.setFiles, 2);
    assert.equal(b.기록.polls, 12);
    // 대조: 고르기 전 동의 뒤 첫 넣기가 닿으면(행이 늚) 다시 올리지 않는다
    const c = 판.돌려({ 동의때: 'chooser', 처음행: 1, 퍼센트잔존: true });
    assert.equal(c.오류, '', JSON.stringify(c.줄));
    assert.equal(c.기록.setFiles, 1);
    assert.ok(!c.단계.includes('동의 뒤 다시 올리기'));
  } finally { 판.치우기(); }
});

/* ── 12-10 unmet29 실측(그리드 보기) · GPT 6.2 Sol r4 남은 2건 ── 진짜 up.mjs · r01.mjs · consent.mjs를 모의 page · 가짜 DOM으로 돌린다(브라우저 · 크레딧 없음). */

test('12-10 r4 up.mjs — 그리드 보기(batch-container 0개)에서 동의 뒤 /asb/ 타일이 하나 늘면 다시 올리지 않고 성공한다', () => {
  const 판 = up판();
  try {
    for (const 장면 of [{ 동의때: 'poll', 동의뒤비움: false }, { 동의때: 'chooser' }, { 동의때: null }]) {
      const r = 판.돌려({ 그리드: true, ...장면 });
      const 이름 = JSON.stringify(장면);
      assert.equal(r.r.status, 0, r.r.stderr);
      assert.equal(r.오류, '', 이름 + JSON.stringify(r.줄));
      assert.deepEqual(r.기록.unknown, [], 이름);
      assert.equal(r.기록.setFiles, 1, 이름);
      assert.ok(!r.단계.includes('동의 뒤 다시 올리기'), 이름);
      const 끝 = r.줄.find((s) => s.step === '올리기 끝');
      assert.deepEqual([끝.rows, 끝.tiles], [1, 1], 이름);
    }
    // 대조: 그리드 보기에서 동의 뒤 타일이 늘지 않으면 같은 묶음을 한 번만 다시 올려 성공한다
    const b = 판.돌려({ 그리드: true, 동의때: 'poll', 동의뒤비움: true });
    assert.equal(b.오류, '', JSON.stringify(b.줄));
    assert.equal(b.기록.setFiles, 2);
    assert.equal(b.줄.filter((s) => s.step === '동의 뒤 다시 올리기').length, 1);
    assert.equal(b.줄.filter((s) => s.step === '올리기 끝').pop().tiles, 1);
  } finally { 판.치우기(); }
});

test('12-10 r4 r01 — 단추의 aria-labelledby가 바깥 삭제 문구를 가리키면 OK를 누르지 않는다', () => {
  const 판 = up판();
  try {
    const r = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개: { text: 'Welcome to Flow', 단추: [{ text: 'OK', attrs: { 'aria-labelledby': 'del' } }], 라벨: { del: 'Delete this project?' } } });
    assert.ok(r.단계.includes('첫 화면'), JSON.stringify(r.줄));
    assert.deepEqual(r.기록.domClicks, []);
    assert.ok(!r.단계.includes('덮개 닫음'));
    // 대조: 같은 단추가 평범한 라벨을 가리키면 누른다
    const ok = 판.돌려({ up: R01_URL, proj: 'r01새', 덮개: { text: 'Welcome to Flow', 단추: [{ text: 'OK', attrs: { 'aria-labelledby': 'w' } }], 라벨: { w: 'Welcome' } } });
    assert.ok(ok.기록.domClicks.includes('OK'), JSON.stringify(ok.기록));
  } finally { 판.치우기(); }
});

test('12-10 r4 consent — 「If you do not have the right to use these images, do not upload them.」는 동의 창으로 보지 않는다', async () => {
  const C = await import(CONSENT_URL);
  for (const t of [
    'If you do not have the right to use these images, do not upload them. Agree',
    "If you don't have the rights to use this image, do not upload it. Accept",
  ]) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'unmatched', t);
    const d = C.decideFlowConsentAction([{ index: 0, text: t, buttons: 단추('Agree') }]);
    assert.deepEqual([d.action, d.reason], ['stop', 'non-consent-dialog'], t);
  }
  for (const t of ['Make sure you have the rights to use these images. Agree', 동의영문, 동의한글]) {
    assert.equal(C.classifyFlowConsentDialog(t).reason, 'matched', t);
  }
});

test('12-15부터 가장 긴 줄만 초당 13자로 재고, 계획과 편 코드에 1.8~3.5초를 적용한다', (t) => {
  function 검사(초, 변경 = {}, 편초 = 초, 날짜 = '20261215') {
    const { base, 편폴더 } = 배움편([말({ 초, ...변경 })], 날짜);
    t.after(() => fs.rmSync(base, { recursive: true, force: true }));
    const src = path.join(편폴더, 'remotion', 'src');
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'data.ts'), `{key: '얼어 죽겠다', at: 0, to: ${편초}}`);
    return 점검(편폴더).문제.join('\n');
  }
  assert.equal(검사(1.8), '');
  assert.equal(검사(3.5), '');
  assert.match(검사(1.7), /칸이 1\.8초/);
  for (const 키 of ['한글', '읽기', '뜻']) {
    assert.match(검사(1.8, { [키]: '가'.repeat(24) }), /글 24자가 초당 .*1\.9초로 늘림/);
  }
  assert.match(검사(3.6, {}, 3.5), /배우는 말 칸이 3\.6초로 너무 김/);
  assert.match(검사(3.5, {}, 3.6), /편 코드.*3\.6초로 너무 김/);
  assert.equal(검사(1.8, {}, 1.8, '20261215b'), '');
  assert.match(검사(3.6, {}, 3.6, '20261215B'), /배우는 말 칸이 3\.6초로 너무 김/);
  assert.equal(검사(3.6, {}, 3.6, '20261214b'), '');
  assert.match(검사(1.8, {}, 1.8, '20261214'), /칸이 2초/);
  assert.match(검사(2, {}, 2, '20261214'), /자가 초당/);
  assert.equal(검사(3.6, {}, 3.6, '20261214'), '');
});

test('Flow 계정 고르기(12-19) — 해지한 Ultra 구독이 끝난 계정은 끝나는 날 0시(서울)부터 자동으로 고르지 않고, --계정 고정은 그대로(날은 SYNK_GEMINI_SUB_NOW)', (t) => {
  const 앞때 = process.env.SYNK_GEMINI_SUB_NOW;
  t.after(() => { if (앞때 === undefined) delete process.env.SYNK_GEMINI_SUB_NOW; else process.env.SYNK_GEMINI_SUB_NOW = 앞때; });
  const 서울 = (s) => { process.env.SYNK_GEMINI_SUB_NOW = `${s}+09:00`; return Date.parse(`${s}+09:00`); };
  const 메일맵 = { yuhobuilds: TEST_MAIL, unmet25: TEST_MAIL4 };
  const 상태 = (now) => ({
    '77yuhbs': { 크레딧: 310, 크레딧때: now },
    unmet23: { 크레딧: 310, 크레딧때: now },
    yuhobuilds: { 크레딧: 25050, 크레딧때: now },
    unmet25: { 크레딧: 310, 크레딧때: now },
  });
  const 전 = 서울('2027-01-03T23:59:00');
  assert.equal(계정고르기(24, 전, 상태(전), null, 메일맵).계정, 'yuhobuilds', '끝나기 전에는 남은 크레딧을 쓴다');
  const 후 = 서울('2027-01-04T00:00:00');
  const r = 계정고르기(24, 후, 상태(후), null, 메일맵);
  assert.equal(r.계정, null, '남은 계정이 모두 바닥이어도 끝난 yuhobuilds로 넘어가지 않는다');
  assert.match(r.까닭, /yuhobuilds 구독 끝남\(2027-01-04부터 자동 선택 제외\)/);
  assert.equal(계정고르기(24, 후, 상태(후), 'yuhobuilds', 메일맵).계정, 'yuhobuilds', '--계정 고정은 그대로');
});

test('업스케일계정검사(12-19) — 구독이 끝난 계정으로 구운 판은 끝나는 날 0시(서울)부터 4K로 올리지 않는다(날은 SYNK_GEMINI_SUB_NOW)', (t) => {
  const 앞때 = process.env.SYNK_GEMINI_SUB_NOW;
  t.after(() => { if (앞때 === undefined) delete process.env.SYNK_GEMINI_SUB_NOW; else process.env.SYNK_GEMINI_SUB_NOW = 앞때; });
  const 서울 = (s) => { process.env.SYNK_GEMINI_SUB_NOW = `${s}+09:00`; return Date.parse(`${s}+09:00`); };
  const ok = (값) => ({ ok: true, 값 });
  const 메일맵 = ok({ yuhobuilds: TEST_MAIL });
  const 전 = 서울('2027-01-03T23:59:00');
  assert.deepEqual(업스케일계정검사('yuhobuilds', 전, ok({ yuhobuilds: { 크레딧: 5000, 크레딧때: 전 } }), 메일맵), { ok: true, 까닭: null });
  const 후 = 서울('2027-01-04T00:00:00');
  const r = 업스케일계정검사('yuhobuilds', 후, ok({ yuhobuilds: { 크레딧: 5000, 크레딧때: 후 } }), 메일맵);
  assert.equal(r.ok, false);
  assert.match(r.까닭, /yuhobuilds 구독 끝남\(2027-01-04부터\) — 그 계정으로 구운 판은 4K로 올리지 않는다/);
  assert.equal(업스케일계정검사('77yuhbs', 후, ok({ '77yuhbs': { 크레딧: 5000, 크레딧때: 후 } }), ok({})).ok, true, '유지 계정은 그대로');
});
