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

test('영상 공통 글은 표정을 막지 않고, 「NO mouth … ever」가 든 글은 멈추지 않고 알린다(11-25 유호님)', () => {
  const { base, 편폴더 } = 편({ S1: 칸() }, 글());
  const 옛 = 편({ S1: 칸() }, { 공통: 'Mongle has NO mouth, NO arms, NO legs, NO hands and NO neck, ever.', 클립: 글().클립 });
  try {
    assert.deepEqual(점검(편폴더).알림, []);
    const r = 점검(옛.편폴더);
    assert.deepEqual(r.문제, []);
    assert.match(r.알림.join('\n'), /S1: 「NO mouth … ever」가 표정을 막는다/);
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
  assert.match(r.까닭, /오늘 「비정상적인 활동」 두 번/);
  assert.equal(계정고르기(24, t('2026-11-27T08:00:00'), 경고둘, null, 메일맵).계정, '77yuhbs'); // 다음 날은 다시 쓴다
  const 한번 = { ...셋다, '77yuhbs': { ...셋다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] } };
  assert.equal(계정고르기(24, now, 한번, null, 메일맵).계정, 'yuhobuilds'); // 3시간 안 경고 → 다음으로 먼저 차는 yuhobuilds
  assert.equal(계정고르기(24, now, 한번, '77yuhbs', 메일맵).계정, null); // --계정으로 고정해도 3시간 안 경고면 내지 않는다(11-29 M75)
  assert.equal(계정고르기(24, now, 한번, 'unmet23', 메일맵).계정, 'unmet23');
  assert.equal(계정고르기(24, now, 한번, 'yuhobuilds', 메일맵).계정, 'yuhobuilds');
  assert.equal(계정고르기(24, t('2026-11-26T10:00:00'), 한번, null, 메일맵).계정, '77yuhbs');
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
  // 파일 기록 실패와 무관하게 같은 실행에서 경고 난 계정은 메모리 제외 목록으로 차단하고, 3시간 안 2계정 경고 시 남은 계정도 보호한다(Fable P1)
  const rExcl = 계정고르기(24, now, 셋다, null, 메일맵, new Set(['77yuhbs']));
  assert.equal(rExcl.계정, 'yuhobuilds');
  assert.match(rExcl.까닭, /이번 실행에서/);
  assert.equal(계정고르기(24, now, 셋다, '77yuhbs', 메일맵, new Set(['77yuhbs'])).계정, null);
  const 두계정최근경고 = {
    ...셋다,
    '77yuhbs': { ...셋다['77yuhbs'], 경고: [t('2026-11-26T06:30:00')] },
    yuhobuilds: { ...셋다.yuhobuilds, 경고: [t('2026-11-26T07:10:00')] },
  };
  const rProtect = 계정고르기(24, now, 두계정최근경고, null, 메일맵);
  assert.equal(rProtect.계정, null);
  assert.match(rProtect.까닭, /남은 계정 보호/);
  assert.equal(계정고르기(24, now, 두계정최근경고, 'unmet23', 메일맵).계정, null);
  // 3시간이 지나 한 계정 쉼이 풀리면 정상 재개한다
  assert.equal(계정고르기(24, t('2026-11-26T09:40:00'), 두계정최근경고, null, 메일맵).계정, '77yuhbs');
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
    const r = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: f } });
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
    const r2 = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: f } });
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
    ], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: filePath } });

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
    const dupCli = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: path.join(dupDir, 'flow_계정.json') } });
    assert.match(`${dupCli.stdout}${dupCli.stderr}`, /yuhobuilds 메일이 기본 계정과 중복/);
    assert.doesNotMatch(`${dupCli.stdout}${dupCli.stderr}`, /@gmail\.com|@example\.com/i);

    // 6. flow_계정.json이 깨진 JSON이면 fail-closed: 계정고르기 null(77yuhbs 미선택), 계정 명령 종료 1, 상태적기 false 반환 및 덮어쓰기 금지
    const brokenRaw = '{"77yuhbs": {"경고": [1]}, ';
    fs.writeFileSync(f, brokenRaw, 'utf8');
    const badPick = 계정고르기(24);
    assert.equal(badPick.계정, null);
    assert.match(badPick.까닭, /JSON 파싱 실패/);
    const cliErr = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: f } });
    assert.equal(cliErr.status, 1);
    assert.match(cliErr.stderr, /JSON 파싱 실패/);
    assert.doesNotMatch(`${cliErr.stdout}${cliErr.stderr}`, /@gmail\.com|@example\.com/i);
    assert.equal(상태적기('77yuhbs', [{ step: '크레딧 끝', credits: 1000, email: '77yuhbs@gmail.com' }], 4000), false);
    assert.equal(fs.readFileSync(f, 'utf8'), brokenRaw);

    // 7. 깨진 flow_메일.json 오류에 메일 원문 조각(앞부분 포함)이 새지 않는다(GA7 · r2 GA3 · CA2)
    const badMailDir = path.join(base, 'badmail');
    fs.mkdirSync(badMailDir, { recursive: true });
    fs.writeFileSync(path.join(badMailDir, 'flow_메일.json'), 'secret-leak@example.com', 'utf8');
    const badMailCli = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: path.join(badMailDir, 'flow_계정.json') } });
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

  // 4. 3시간 안에 두 계정(77yuhbs · yuhobuilds) 경고면 남은 두 계정(unmet25 · unmet23)을 모두 보호한다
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
  // 기록된 경고 하나 + 이번 실행 제외 하나도 같은 잣대로 접는다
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
      ], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: path.join(dir, 'flow_계정.json') } });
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
    const r = spawnSync(process.execPath, [TOOL, '계정'], { encoding: 'utf8', env: { ...process.env, SYNK_FLOW_ACCOUNTS: f } });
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
