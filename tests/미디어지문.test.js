'use strict';
// 미디어지문(tools/미디어지문.js) — earshot · 노래검수.py 없이(리눅스 CI 포함) 모든 갈래를 본다. 장면 · 소리는 합성이고,
// ffmpeg가 있으면 작은 합성 영상(무음 + 삑 소리)으로 끝까지 돌린다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const 지문 = require('../tools/미디어지문.js');

const W = 54, H = 96, SR = 16000;
const 임시 = () => fs.mkdtempSync(path.join(os.tmpdir(), '미디어지문-'));

// 한 색 장면들 — 밝기 목록(0.1초마다) → 회색 버퍼
const 장면 = (밝기들) => Buffer.concat(밝기들.map((b) => Buffer.alloc(W * H, b)));
// 1초마다 크기(0~1, 0이면 무음) → s16le 모노 16kHz
function 소리(초크기) {
  const buf = Buffer.alloc(초크기.length * SR * 2);
  초크기.forEach((a, s) => { for (let k = 0; k < SR; k += 1) buf.writeInt16LE(Math.round(a * 32767 * Math.sin((2 * Math.PI * 440 * k) / SR)), (s * SR + k) * 2); });
  return buf;
}

const earshotJSON = {
  has_audio: true, duration: 12,
  loudness: { momentary: { t0: 0, dt: 0.1, lufs: Array.from({ length: 120 }, () => -20) } },
  sections: [{ start: 0, end: 12, music_genre: [{ tag: 'pop', z: 2.1 }], instruments: [], voice: [] }],
  events: [
    { t: 0.4, length_ms: 300, kind: 'WHOOSH', label: 'whoosh', tags: [{ tag: 'a fast whoosh', z: 2.4 }] },
    { t: 2.05, length_ms: 120, kind: 'UI', label: 'chat message pop', tags: [{ tag: 'a chat message pop', z: 1.6 }] },
    { t: 3.0, length_ms: 900, kind: 'VOICE', label: 'speech (AST 0.91)', tags: [] },
    { t: 5.0, length_ms: 400, kind: 'NOTE', label: 'piano note', tags: [] },
    { t: 6.0, length_ms: 200, kind: 'FOLEY', label: 'a vocal chop', tags: [] },
    { t: 7.0, length_ms: 50, kind: '-', label: '', tags: [] },
    { t: 9.1, length_ms: 200, kind: 'HIT', label: 'impact', tags: [{ tag: 'a heavy impact', z: 5 }] },
  ],
};

// 모든 밖 일을 가짜로 바꾼 지문뽑기 옵션
function 가짜(over = {}) {
  return {
    probe실행: () => ({ 길이초: 12, 폭: 1080, 높이: 1920, fps: 30, 오디오있음: true }),
    프레임실행: () => 장면([...Array(20).fill(40), ...Array(70).fill(200), ...Array(30).fill(90)]),
    오디오실행: () => 소리([0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.2, 0.05, 0.6, 0.6]),
    음량실행: () => -14.24,
    earshot실행: () => earshotJSON,
    지금: () => Date.parse('2026-12-07T00:00:00Z'),
    ...over,
  };
}

function 빈영상() {
  const dir = 임시();
  const f = path.join(dir, 'a.mp4');
  fs.writeFileSync(f, 'not really a video');
  return { dir, f };
}

test('파일해시 — 64자 소문자 sha256', () => {
  const { dir, f } = 빈영상();
  try {
    fs.writeFileSync(f, 'abc');
    assert.equal(지문.파일해시(f), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(지문.fileSha256, 지문.파일해시);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('earshot JSON — 말 · 노래 · 악기 · 태그 없는 봉우리는 사건에서 빼고, 효과음만 남긴다', () => {
  const r = 지문.earshot결과읽기(earshotJSON, { 길이초: 12, 컷: [0, 2, 8] });
  assert.equal(r.분석가능, true);
  assert.deepEqual(r.사건.map((e) => e.태그), ['whoosh', 'chat message pop', 'impact']);
  assert.deepEqual(r.사건[0], { 시작초: 0.4, 끝초: 0.7, 태그: 'whoosh', 종류: 'WHOOSH', 신뢰도: 0.6 });
  assert.equal(r.사건[2].신뢰도, 1, 'z가 커도 1을 넘지 않는다');
  assert.equal(r.사건수, 3);
  assert.equal(r.분당밀도, 15);
  assert.equal(r.첫3초소리사건있음, true);
  assert.equal(r.컷인근소리비율, 0.5, '컷 2초 · 8초 가운데 2초 곁(0.25초)에만 소리');
  // 음악 비율 — 0.1초 칸 120개 모두 소리 나고 음악 구간 안, 말 사건(3.0~3.9초) 칸만 빠진다
  assert.ok(r.음악비율 > 0.9 && r.음악비율 < 1, String(r.음악비율));
  assert.ok(지문.EARSHOT_SFX_EXCLUDE_RE.test('Singing') && 지문.EARSHOT_SFX_EXCLUDE_RE.test('Narration') && !지문.EARSHOT_SFX_EXCLUDE_RE.test('Whoosh, swoosh, swish'));
});

test('음악 비율 분모 — 소리 난 칸만 센다: 음악 8초 + 무음 2초 + 효과음 0이면 1.0이고 BGM 의존 의심(12-07 교차 검수 P2)', () => {
  // momentary가 있을 때 — 0.1초 칸 100개 중 80칸 음악(−20), 20칸 무음(−70)
  const 음악무음 = {
    has_audio: true, duration: 10,
    loudness: { momentary: { t0: 0, dt: 0.1, lufs: Array.from({ length: 100 }, (_, i) => (i < 80 ? -20 : -70)) } },
    sections: [{ start: 0, end: 8, music_genre: [{ tag: 'pop', z: 2.1 }], instruments: [], voice: [] }, { start: 8, end: 10, music_genre: [], instruments: [], voice: [] }],
    events: [],
  };
  assert.equal(지문.earshot결과읽기(음악무음, { 길이초: 10 }).음악비율, 1);
  // 소리가 한 칸도 안 났으면 0
  assert.equal(지문.earshot결과읽기({ ...음악무음, loudness: { momentary: { t0: 0, dt: 0.1, lufs: Array(100).fill(-80) } } }, { 길이초: 10 }).음악비율, 0);
  // momentary가 없을 때 — 음악 사건 8초 ÷ 소리 난 8초(모르면 전체 10초)
  const 사건만 = { has_audio: true, events: [{ t: 0, length_ms: 8000, kind: 'NOTE', label: 'synth', tags: [] }] };
  assert.equal(지문.earshot결과읽기(사건만, { 길이초: 10, 소리난초: 8 }).음악비율, 1);
  assert.equal(지문.earshot결과읽기(사건만, { 길이초: 10 }).음악비율, 0.8, '소리 난 길이를 모르면 전체 길이로 나눈다');
  assert.equal(지문.음악비율셈({}, 10, [], [], 0), 0, '소리 난 길이가 0이면 0');
  // 지문뽑기 끝까지 — 1초 크기 8초 음악 + 2초 무음, 효과음 0
  const { dir, f } = 빈영상();
  try {
    const 열초 = { probe실행: () => ({ 길이초: 10, 폭: 1080, 높이: 1920, fps: 30, 오디오있음: true }), 프레임실행: () => 장면(Array(100).fill(120)), 오디오실행: () => 소리([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0, 0]) };
    const fp = 지문.지문뽑기(f, 가짜({ ...열초, earshot실행: () => 음악무음 }));
    assert.equal(fp.효과음.사건수, 0);
    assert.equal(fp.효과음.음악비율, 1);
    assert.equal(fp.효과음.BGM의존의심, true);
    const 폴백 = 지문.지문뽑기(f, 가짜({ ...열초, earshot실행: () => 사건만 }));
    assert.deepEqual(폴백.음향.무음구간, [{ 시작: 8, 끝: 10, 길이: 2 }]);
    assert.equal(폴백.효과음.음악비율, 1, 'momentary가 없어도 무음 2초를 분모에서 뺀다');
    assert.equal(폴백.효과음.BGM의존의심, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('UTF-8 BOM JSON — 큐 파일 · 비교 CLI 모두 읽는다(12-07 교차 검수 P2)', () => {
  const dir = 임시();
  try {
    const 큐 = { events: [{ id: 'e01', atSec: 0.5, layer: '사건' }] };
    const qf = path.join(dir, 'sfx_큐.json');
    fs.writeFileSync(qf, '﻿' + JSON.stringify(큐), 'utf8');
    assert.deepEqual(지문.큐읽기(qf), 큐);
    assert.equal(지문.큐대조하기([{ 시작초: 0.4 }], qf).일치수, 1);
    const { f } = { f: path.join(dir, 'a.mp4') };
    fs.writeFileSync(f, 'x');
    const fp = 지문.지문뽑기(f, 가짜());
    const a = path.join(dir, '원본.json'), b = path.join(dir, '우리.json');
    fs.writeFileSync(a, '﻿' + JSON.stringify(fp), 'utf8');
    fs.writeFileSync(b, '﻿' + JSON.stringify(지문.소리악보요약(fp)), 'utf8');
    const c = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '미디어지문.js'), '비교', a, b, '--json'], { encoding: 'utf8', windowsHide: true });
    assert.equal(c.status, 0, c.stderr);
    assert.equal(JSON.parse(c.stdout).길이비, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('비교 CLI 인자 부족 — 「비교」를 영상 이름으로 잡지 않고 사용법 · 종료 2(12-07 교차 검수 P3)', () => {
  const 도구 = path.join(__dirname, '..', 'tools', '미디어지문.js');
  for (const args of [['비교'], ['비교', 'a.json']]) {
    const r = spawnSync(process.execPath, [도구, ...args], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /사용: node tools\/미디어지문\.js 비교/);
    assert.doesNotMatch(r.stderr, /ffprobe|ENOENT|no such file/i);
  }
});

test('earshot 글 출력(옛 판) — TRANSCRIPT 줄을 읽고 GAP · CUT은 건너뛴다', () => {
  const 글 = [
    'TRANSCRIPT   time  kind   what (CLAP tag / runner-up)                     peak  over bed  length  centroid  | sync',
    ' 0:00.00  GAP    near silence 2.00 s (< -70 LUFS) = lead-in',
    ' 0:02.00  UI     chat message pop / bubble pop                   -18.0 dBFS   silent   300 ms   880 Hz',
    ' 0:02.30  FOLEY? bubble pop / chat message pop                   -37.4 dBFS  +0.0 dB     7 ms   915 Hz  | strong accent (summary)',
    ' 1:04.50  WHOOSH whoosh / swish                                  -12.0 dBFS  +9.0 dB   400 ms  2000 Hz',
    ' 0:06.00  CUT     no onset or level peak within 250 ms  <- NO HIT',
  ].join('\n');
  const r = 지문.earshot결과읽기(글, { 길이초: 70 });
  assert.deepEqual(r.사건.map((e) => [e.시작초, e.끝초, e.태그]), [[2, 2.3, 'chat message pop'], [2.3, 2.31, 'bubble pop'], [64.5, 64.9, 'whoosh']]);
  assert.equal(r.음악비율, 0, 'sections가 없으면 음악 사건 길이로 어림');
});

test('지문뽑기 — 스키마 v1 키, 시각 · 음향 · 효과음 · BGM 의존 아님', () => {
  const { dir, f } = 빈영상();
  try {
    const fp = 지문.지문뽑기(f, 가짜());
    assert.deepEqual(Object.keys(fp), ['판', '도구', '측정시각', '파일', '시각', '음향', '효과음', '큐대조']);
    assert.equal(fp.판, 1);
    assert.equal(fp.도구, 'tools/미디어지문.js');
    assert.equal(fp.측정시각, '2026-12-07T09:00:00+09:00');
    assert.deepEqual(Object.keys(fp.파일), ['경로', '바이트', 'sha256', '길이초', '폭', '높이', 'fps', '오디오있음']);
    assert.match(fp.파일.sha256, /^[0-9a-f]{64}$/);
    assert.deepEqual(Object.keys(fp.시각), ['컷', '박자', '컷수', '컷간격중앙초', '첫컷초', '첫0_1초차이', '첫0_2초차이', '첫3초평균변화']);
    assert.deepEqual(fp.시각.컷, [0, 2, 9]);
    assert.equal(fp.시각.컷수, 3);
    assert.equal(fp.시각.첫컷초, 2);
    assert.equal(fp.시각.컷간격중앙초, 3, '간격 2 · 7 · 3의 중앙');
    assert.equal(fp.시각.첫0_1초차이, 0);
    assert.equal(fp.시각.첫0_2초차이, 0.63);
    assert.ok(fp.시각.첫3초평균변화 > 0 && fp.시각.첫3초평균변화 < 0.1);
    assert.deepEqual(Object.keys(fp.음향), ['음량LUFS', '봉우리dBFS', '구간에너지1초', '무음구간', '무음비율', '최장단조구간초', '단조구간']);
    assert.equal(fp.음향.음량LUFS, -14.2);
    assert.equal(fp.음향.구간에너지1초.length, 12);
    assert.deepEqual(fp.음향.무음구간, [{ 시작: 0, 끝: 2, 길이: 2 }]);
    assert.equal(fp.음향.무음비율, 0.17);
    // 2~8초 0.5 크기로 평평하지만 2.05초에 효과음이 있어 3~8초만 단조(5초)
    assert.deepEqual(fp.음향.단조구간, [{ 시작: 3, 끝: 8, 길이: 5 }]);
    assert.equal(fp.음향.최장단조구간초, 5);
    assert.deepEqual(Object.keys(fp.효과음), ['분석가능', '보컬분리됨', '까닭', '사건', '사건수', '분당밀도', '첫3초소리사건있음', '음악비율', 'BGM의존의심', '컷인근소리비율']);
    assert.equal(fp.효과음.BGM의존의심, false, '음악이 깔려도 효과음이 분당 15개면 밈 허수가 아니다');
    assert.equal(fp.큐대조, null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('BGM 의존 의심 — 음악만 깔리고 효과음이 분당 1개 밑, 5초 넘는 영상', () => {
  const { dir, f } = 빈영상();
  try {
    const 음악만 = { ...earshotJSON, events: [{ t: 1, length_ms: 4000, kind: 'NOTE', label: 'synth', tags: [] }] };
    const fp = 지문.지문뽑기(f, 가짜({ earshot실행: () => JSON.stringify(음악만) }));
    assert.equal(fp.효과음.사건수, 0);
    assert.equal(fp.효과음.음악비율, 1);
    assert.equal(fp.효과음.BGM의존의심, true);
    assert.equal(fp.효과음.첫3초소리사건있음, false);
    const 짧음 = 지문.지문뽑기(f, 가짜({ earshot실행: () => 음악만, probe실행: () => ({ 길이초: 4, 폭: 1, 높이: 1, fps: 30, 오디오있음: true }) }));
    assert.equal(짧음.효과음.BGM의존의심, false, '5초 밑은 의심하지 않는다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('보컬 분리 성공 — 바탕 갈래를 earshot에 넘기고 임시 폴더는 끝나자마자 지운다', () => {
  const { dir, f } = 빈영상();
  let 받은임시 = null, 들은 = null, 영상 = null;
  try {
    const fp = 지문.지문뽑기(f, 가짜({
      보컬분리: true, 임시폴더: dir,
      보컬분리실행: ({ 영상: v, 임시폴더 }) => { 받은임시 = 임시폴더; assert.equal(v, f); const p = path.join(임시폴더, '원음_바탕.wav'); fs.writeFileSync(p, 'stem'); return p; },
      earshot실행: (x) => { 들은 = x.파일; 영상 = x.영상; assert.ok(fs.existsSync(x.파일), '듣는 동안에는 있다'); return earshotJSON; },
    }));
    assert.equal(fp.효과음.보컬분리됨, true);
    assert.equal(fp.효과음.까닭, null);
    assert.ok(받은임시.startsWith(dir) && path.basename(받은임시).startsWith('synk-fp-'));
    assert.equal(들은, path.join(받은임시, '원음_바탕.wav'));
    assert.equal(영상, f, '컷은 원본 영상에서');
    assert.equal(fs.existsSync(받은임시), false, '소리 갈래는 남기지 않는다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('보컬 분리 실패 — 원음으로 듣고 까닭을 남기며, 임시 폴더는 그래도 지운다', () => {
  const { dir, f } = 빈영상();
  let 받은임시 = null, 들은 = null;
  try {
    const fp = 지문.지문뽑기(f, 가짜({
      보컬분리: true, 임시폴더: dir,
      보컬분리실행: ({ 임시폴더 }) => { 받은임시 = 임시폴더; fs.writeFileSync(path.join(임시폴더, '원음.wav'), 'half'); throw new Error('Space 몫 밖'); },
      earshot실행: (x) => { 들은 = x.파일; return earshotJSON; },
    }));
    assert.equal(fp.효과음.분석가능, true);
    assert.equal(fp.효과음.보컬분리됨, false);
    assert.match(fp.효과음.까닭, /보컬 분리 실패.*Space 몫 밖/);
    assert.equal(들은, f);
    assert.equal(fs.existsSync(받은임시), false);
    // earshot까지 실패해도 임시 폴더는 지우고 throw하지 않는다
    const 둘다 = 지문.지문뽑기(f, 가짜({ 보컬분리: true, 임시폴더: dir, 보컬분리실행: ({ 임시폴더 }) => { 받은임시 = 임시폴더; return path.join(임시폴더, '없음.wav'); }, earshot실행: () => { throw new Error('earshot 없음'); } }));
    assert.equal(둘다.효과음.분석가능, false);
    assert.equal(fs.existsSync(받은임시), false);
    assert.deepEqual(fs.readdirSync(dir), ['a.mp4']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('우아한 폴백 — earshot 없음 · 고른 earshot없음 · 소리 없는 영상 · 못 읽는 출력은 throw 없이 분석가능 false', () => {
  const { dir, f } = 빈영상();
  try {
    const 없음 = 지문.지문뽑기(f, 가짜({ earshot실행: () => { throw new Error('earshot 없음'); } }));
    assert.deepEqual([없음.효과음.분석가능, 없음.효과음.까닭, 없음.효과음.BGM의존의심, 없음.효과음.사건수], [false, 'earshot 없음', null, 0]);
    assert.ok(없음.음향.단조구간.length > 0, '효과음을 못 들어도 소리 흐름은 잰다');
    let 불림 = false;
    const 끔 = 지문.지문뽑기(f, 가짜({ earshot없음: true, earshot실행: () => { 불림 = true; } }));
    assert.equal(끔.효과음.분석가능, false);
    assert.equal(불림, false);
    const 무성 = 지문.지문뽑기(f, 가짜({ probe실행: () => ({ 길이초: 12, 폭: 1, 높이: 1, fps: 30, 오디오있음: false }), 오디오실행: () => { throw new Error('부르면 안 됨'); } }));
    assert.equal(무성.효과음.까닭, '소리 없음');
    assert.equal(무성.음향.음량LUFS, null);
    assert.equal(무성.파일.오디오있음, false);
    const 엉망 = 지문.지문뽑기(f, 가짜({ earshot실행: () => ({ has_audio: false }) }));
    assert.equal(엉망.효과음.분석가능, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('큐 대조 — 바탕 큐는 빼고, 가장 가까운 사건과 ms 어긋남, ±500ms 안만 일치, 추정치 안내', () => {
  const 사건 = [{ 시작초: 0.4, 끝초: 0.7, 태그: 'whoosh' }, { 시작초: 2.05, 끝초: 2.2, 태그: 'pop' }];
  const 큐 = { events: [
    { id: 'b01', atSec: 0, durSec: 8, layer: '바탕' },
    { id: 'e01', atSec: 0.5, durSec: 0.3, layer: '사건' },
    { id: 'f01', atSec: 2.0, durSec: 0.2, layer: '연출' },
    { id: 'e02', atSec: 6.0, durSec: 0.2, layer: '사건' },
  ] };
  const r = 지문.큐대조하기(사건, 큐);
  assert.equal(r.추정치안내, 'earshot 타임라인 기반 추정치이며 정밀 싱크는 렌더 큐 기준으로 확정');
  assert.deepEqual(r.항목.map((x) => [x.id, x.오차ms, x.일치]), [['e01', -100, true], ['f01', 50, true], ['e02', -3950, false]]);
  assert.deepEqual([r.대상수, r.일치수, r.일치비율, r.중앙오차ms], [3, 2, 0.67, 75]);
  // 파일 경로로 준 큐 · 배열 꼴 · 지문뽑기 --큐
  const { dir, f } = 빈영상();
  try {
    const qf = path.join(dir, 'sfx_큐.json');
    fs.writeFileSync(qf, JSON.stringify(큐));
    assert.equal(지문.matchCues(사건, qf).대상수, 3);
    assert.equal(지문.큐대조하기(사건, 큐.events).대상수, 3);
    const fp = 지문.지문뽑기(f, 가짜({ 큐: qf }));
    assert.equal(fp.큐대조.항목[0].실제초, 0.4);
    assert.equal(fp.큐대조.추정치안내, 지문.추정치안내);
    assert.equal(지문.큐대조하기([], 큐).항목[0].실제초, null, '사건이 없으면 짝도 없다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('소리악보요약 — 숫자 · 초 · 태그 갈래 수만, 태그 글은 담지 않는다', () => {
  const { dir, f } = 빈영상();
  try {
    const fp = 지문.지문뽑기(f, 가짜());
    const s = 지문.scoreSummary(fp);
    assert.equal(s.판, 1);
    assert.equal(s.sha256, fp.파일.sha256);
    assert.deepEqual(s.컷, [0, 2, 9]);
    assert.deepEqual(s.효과음.갈래수, { WHOOSH: 1, UI: 1, HIT: 1 });
    assert.deepEqual(s.효과음.사건초, [[0.4, 0.7], [2.05, 2.17], [9.1, 9.3]]);
    assert.deepEqual(s.무음구간, [[0, 2]]);
    const 글 = JSON.stringify(s);
    for (const 낱말 of ['whoosh', 'chat message pop', 'impact', 'a.mp4']) assert.ok(!글.includes(낱말), 낱말);
    assert.equal(지문.소리악보요약(null), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('지문비교 — 전체 지문과 소리악보 요약을 같은 꼴로 견주고 한 줄 요약', () => {
  const { dir, f } = 빈영상();
  try {
    const 원본 = 지문.지문뽑기(f, 가짜({ earshot실행: () => ({ ...earshotJSON, events: [{ t: 1, length_ms: 4000, kind: 'NOTE', label: 'synth' }] }) }));
    const 우리 = 지문.지문뽑기(f, 가짜({ probe실행: () => ({ 길이초: 15, 폭: 1, 높이: 1, fps: 30, 오디오있음: true }) }));
    const r = 지문.지문비교(지문.소리악보요약(원본), 우리);
    assert.equal(r.길이비, 1.25);
    assert.equal(r.분당밀도차, 12, '원본 0 · 우리 3개 ÷ 15초 = 분당 12');
    assert.deepEqual(r.BGM의존, { 원본: true, 우리: false });
    assert.equal(r.무음비율차, 0);
    assert.equal(r.첫3초변화비, 1);
    assert.match(r.요약줄, /길이 125%/);
    assert.match(r.요약줄, /원본은 음악에 기댄 밈 꼴/);
    assert.deepEqual(지문.compareFingerprints(원본, 원본).분당밀도차, 0);
    const 못들음 = 지문.지문비교(원본, 지문.지문뽑기(f, 가짜({ earshot없음: true })));
    assert.equal(못들음.분당밀도차, null);
    assert.match(못들음.요약줄, /한쪽을 못 들었다/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('무음 · 단조 구간 셈', () => {
  assert.deepEqual(지문.무음구간찾기([-20, -40, -20, -40, -40, -50, -10]), [{ 시작: 0.75, 끝: 1.5, 길이: 0.75 }], '0.25초 한 칸(0.3초 밑)은 무음이 아니다');
  assert.deepEqual(지문.단조구간찾기([-20, -21, -20.5, -19, -10, -10, -11, -11]), [{ 시작: 0, 끝: 4, 길이: 4 }, { 시작: 4, 끝: 8, 길이: 4 }], '−10dB로 뛴 뒤 다시 평평하면 새 구간');
  assert.deepEqual(지문.단조구간찾기([-20, -20, -20, -20, -20, -20, -20], [{ 시작초: 3.5 }]), [{ 시작: 0, 끝: 3, 길이: 3 }, { 시작: 4, 끝: 7, 길이: 3 }]);
  assert.deepEqual(지문.단조구간찾기([-90, -90, -90, -90]), [], '아주 조용한 자리는 무음 칸이 맡는다');
});

test('임시 뿌리 — 지정하면 만들고, 없으면 D:\\tmp 또는 OS 임시 폴더', () => {
  const dir = 임시();
  try {
    const p = path.join(dir, '안', '쪽');
    assert.equal(지문.임시뿌리(p), p);
    assert.ok(fs.existsSync(p));
    const 기본 = 지문.임시뿌리();
    assert.ok(기본 === 'D:\\tmp' || 기본 === os.tmpdir());
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const ffmpeg있음 = spawnSync('ffmpeg', ['-version'], { windowsHide: true }).status === 0;
function 합성영상(dir) {
  // 검정 2초 → 흰색 2초 → 무늬 2초, 소리는 2초 자리에 0.3초 880Hz 삑 하나 · 나머지 무음
  const file = path.join(dir, '합성.mp4');
  const r = spawnSync('ffmpeg', ['-y', '-v', 'error',
    '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=2', '-f', 'lavfi', '-i', 'color=c=white:s=108x192:r=30:d=2', '-f', 'lavfi', '-i', 'testsrc2=s=108x192:r=30:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=880:duration=0.3:sample_rate=44100',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];[3:a]adelay=2000|2000,apad,atrim=0:6[a]',
    '-map', '[v]', '-map', '[a]', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-t', '6', file], { windowsHide: true, encoding: 'utf8' });
  assert.equal(r.status, 0, String(r.stderr));
  return file;
}

test('합성 영상 끝까지(실제 ffmpeg) — 컷 · 무음 · 해시, earshot 없이', () => {
  const dir = 임시();
  try {
    const file = 합성영상(dir);
    const fp = 지문.지문뽑기(file, { earshot없음: true });
    assert.equal(fp.파일.sha256, crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    assert.equal(fp.파일.오디오있음, true);
    assert.equal(fp.파일.폭, 108);
    assert.ok(Math.abs(fp.파일.길이초 - 6) < 0.1, String(fp.파일.길이초));
    assert.deepEqual(fp.시각.컷, [0, 2, 4]);
    assert.equal(fp.시각.첫0_1초차이, 0);
    assert.ok(fp.시각.첫0_2초차이 > 0.9, String(fp.시각.첫0_2초차이));
    assert.ok(fp.음향.무음구간.length >= 2, JSON.stringify(fp.음향.무음구간));
    assert.equal(fp.음향.무음구간[0].시작, 0);
    assert.ok(fp.음향.무음비율 > 0.8, String(fp.음향.무음비율));
    assert.ok(Number.isFinite(fp.음향.음량LUFS));
    assert.ok(fp.음향.봉우리dBFS > -30 && fp.음향.봉우리dBFS <= 0, String(fp.음향.봉우리dBFS));
    assert.equal(fp.효과음.분석가능, false);
    assert.equal(fp.효과음.까닭, 'earshot없음 선택');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('합성 영상 + 가짜 earshot + 큐 파일(실제 ffmpeg) — CLI도 JSON을 쓴다', () => {
  const dir = 임시();
  try {
    const file = 합성영상(dir);
    const fp = 지문.지문뽑기(file, { earshot실행: () => ({ has_audio: true, events: [{ t: 2.0, length_ms: 300, kind: 'UI', label: 'notification ding', tags: [{ tag: 'x', z: 2 }] }] }),
      큐: { events: [{ id: 'e01', atSec: 2.1, layer: '사건' }] } });
    assert.equal(fp.효과음.사건수, 1);
    assert.equal(fp.효과음.컷인근소리비율, 0.5, '2초 컷에만 소리');
    assert.equal(fp.큐대조.항목[0].오차ms, -100);
    // CLI — earshot 없이 --출력
    const out = path.join(dir, '지문.json');
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '미디어지문.js'), file, '--earshot없음', '--출력', out], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).판, 1);
    const c = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '미디어지문.js'), '비교', out, out, '--json'], { encoding: 'utf8', windowsHide: true });
    assert.equal(c.status, 0, c.stderr);
    assert.equal(JSON.parse(c.stdout).길이비, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------- 12-07 2차 교차 검수(GPT 6.2 R2) 회귀 ----------------

test('earshot events가 배열이 아니면({} · 글 · null) 넘어지지 않고 「events 형식이 잘못됨」으로 돌린다', () => {
  for (const events of [{}, 'x', null, 3]) {
    const r = 지문.earshot결과읽기({ has_audio: true, events }, { 길이초: 10 });
    assert.equal(r.분석가능, false, JSON.stringify(events));
    assert.equal(r.까닭, 'earshot events 형식이 잘못됨');
    assert.deepEqual(r.사건, []);
  }
  assert.equal(지문.earshot결과읽기(JSON.stringify({ has_audio: true, events: {} }), { 길이초: 10 }).분석가능, false, 'JSON 글로 와도 같다');
  // 지문뽑기 끝까지 — 던지지 않고 BGM 의존은 모름(null)
  const { dir, f } = 빈영상();
  try {
    const fp = 지문.지문뽑기(f, 가짜({ earshot실행: () => ({ has_audio: true, events: {} }) }));
    assert.equal(fp.효과음.분석가능, false);
    assert.equal(fp.효과음.BGM의존의심, null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('음악 비율 폴백 — 겹친 음악 사건은 합친 구간으로 세고(5초 NOTE + 5초 DRUM ≠ 10초), 분모는 오디오 트랙 길이 − 무음', () => {
  assert.equal(지문.구간합([[0, 5], [0, 5]]), 5);
  assert.equal(지문.구간합([[0, 3], [2, 5], [7, 8]]), 6);
  assert.ok(Math.abs(지문.구간합([[1, 1]]) - 0.1) < 1e-9, '길이 0 사건은 0.1초로 친다');
  assert.equal(지문.구간합([]), 0);
  // 10초 영상 · 소리 10초 모두 남 · 0~5초에 NOTE와 DRUM이 겹침 → 5/10 = 0.5(예전 합산은 1.0)
  const 겹침 = { has_audio: true, events: [{ t: 0, length_ms: 5000, kind: 'NOTE', label: 'synth' }, { t: 0, length_ms: 5000, kind: 'DRUM', label: 'drum loop' }] };
  assert.equal(지문.earshot결과읽기(겹침, { 길이초: 10, 소리난초: 10 }).음악비율, 0.5);
  // 10초 영상에 8초 오디오 트랙(무음 없음) · 음악 8초 → 분모는 PCM 8초라 1.0
  const { dir, f } = 빈영상();
  try {
    const 팔초 = { has_audio: true, events: [{ t: 0, length_ms: 8000, kind: 'NOTE', label: 'synth' }] };
    const fp = 지문.지문뽑기(f, 가짜({
      probe실행: () => ({ 길이초: 10, 폭: 1080, 높이: 1920, fps: 30, 오디오있음: true }),
      프레임실행: () => 장면(Array(100).fill(120)),
      오디오실행: () => 소리([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]),
      earshot실행: () => 팔초,
    }));
    assert.deepEqual(fp.음향.무음구간, []);
    assert.equal(fp.효과음.음악비율, 1, '오디오가 끝난 뒤 2초는 분모가 아니다');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('지문비교 — 원본 BGM이 null(못 들음)이면 「우리만 음악에 기댄 꼴」을 내지 않는다', () => {
  const 판 = (BGM) => ({ 길이초: 10, 효과음: { 분석가능: BGM !== null, 분당밀도: 5, BGM의존의심: BGM } });
  assert.doesNotMatch(지문.지문비교(판(null), 판(true)).요약줄, /음악에 기댄/);
  assert.match(지문.지문비교(판(false), 판(true)).요약줄, /우리만 음악에 기댄 꼴/);
  assert.match(지문.지문비교(판(true), 판(true)).요약줄, /둘 다 음악에 기댄 꼴/);
  assert.match(지문.지문비교(판(true), 판(false)).요약줄, /원본은 음악에 기댄 밈 꼴/);
  assert.doesNotMatch(지문.지문비교(판(false), 판(null)).요약줄, /음악에 기댄/);
});
