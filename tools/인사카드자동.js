#!/usr/bin/env node
'use strict';
/* 인사 카드 자동(2026-12-03) — LAB 나라 판본 첫머리의 인사 카드(그림 한 장 · 몽글 목소리 · 판본 글 인사 칸)를 편마다 한 번에 만들고, 빠진 곳을 찾는다.
 * 만드는 법의 정본은 docs/마케팅/LAB_하루두편_설계_20261110/인사카드/README.md(「편마다의 인사」 · 「새 나라를 더할 때」)다. 이 도구는 그 손일을 잇는다.
 *
 *   node tools/인사카드자동.js --점검 [--편 <편 폴더>] [--키 <키,…>] [--폴더 <docs/마케팅>] [--원장 <sns-계정.json>] [--자산 <인사카드 폴더>] [--json]
 *       읽기만 한다. 대상 편(--편 하나, 없으면 --폴더 아래 살아 있는 LAB 이야기 원본 — 준비.json 「돌림」.형식 이야기 · 멈춤 · 버림 아님) × 대상 키
 *       (--키, 없으면 원장에서 지금 이야기 칸을 받는 인사 나라 — activeGreetingKeys)를 보고, 빠진 곳마다 바로 칠 제작 명령을 보인다.
 *       인사 기능이 없는 옛 편(remotion/src에 Greeting.tsx가 없고 판본지도.json에 「인사」가 없다)은 건너뛴다.
 *       --자산(두 쓰임 같음)은 인사카드 자산 뿌리다 — 없으면 위 인사카드 폴더. 시험은 임시 뿌리를 줘 저장소의 인사카드 미디어를 열지 않는다.
 *   node tools/인사카드자동.js --편 <편 폴더> --키 <KEY> --말 "<한글 낱말>" --로마자 "<로마자>" [--장난 "<장면 설명>"] [--원문 "<_원문.hello>"] [--임시 <폴더>] [--자산 <인사카드 폴더>] [--실행] [--json]
 *       기본은 미리보기 — 파일을 쓰지 않고 유료 호출도 없이 만들 글자(hello · helloName · helloRead · helloVo)와 단계 · 대상 경로만 보인다.
 *       --실행이면: ⓪ 판본 글이 있으면 먼저 읽어 표지 초(coverAt)를 셈할 수 있는지 보고, 못 하면 굽기 · 설치 전에 멈춘다
 *       ① 임시 음성 폴더의 이 키 옛 줄을 지우고 소진 목소리를 normal 씨앗 넷으로 굽고(tools/나레이션굽기.mjs --굽기 --최대 200) 최고 음높이 560Hz 이하 ·
 *       엉킴 15% 미만(tools/목소리엉킴.py — 엉킴을 못 잰 판은 뺀다) 가운데 가장 짧은 것을 고른다 ② 조판 원고(인사카드/조판.py) ③ 지시문(인사카드/지시문/인사_<KEY>.txt의 Line 1~3 ·
 *       --장난이면 Action)을 짜 GPT 이미지로 굽는다(tools/그림굽기.js) ④ tools/lib/인사카드맞춤.py --자동으로 글자를 안전선 안에 넣는다(가장자리
 *       얇은 띠로만 채운다 — 옛 거울 이음처럼 꼬리 · 소품이 여백에 비치지 않는다) ⑤ 편 remotion/public/greet/<KEY>.jpg · .wav(pop.wav가 없으면
 *       정본에서)와 인사카드/편별/<편 짧은 이름>/<KEY>.jpg · .wav에 넣는다 ⑥ 판본 글 <판본폴더>/<KEY>.json의 인사 칸과 coverAt을 고친다.
 *
 * 판본 글 칸(실제 편의 MX.json 그대로 — 11-14부터 모든 편): hello = 「¡」(스페인어권) + 로마자 + 「,」 · helloName = 「멕시코!」(느낌표까지 —
 *   그림에 구운 둘째 줄 그대로) · helloRead = 「mek-si-ko」 · helloVo = 「<낱말>, 멕시코!」 · helloSec = 목소리 길이 + 한 박(0.05초 단위, 최소 +0.10초)
 *   · _원문.hello = --원문 또는 「<낱말> — 이 편의 낱말」(지도의 원문 「안녕」을 그대로 두면 현지어 대조가 「Sorry,」를 「안녕」과 견준다 — README).
 * coverAt: 인사 없는 판본의 표지 초(base)에 helloSec을 더한다. base는 그 판본 글의 coverAt(인사가 이미 켜져 있었으면 옛 helloSec을 뺀 값)이고,
 *   판본 글에 coverAt이 없을 때만 같은 폴더 MN.json의 coverAt이다 — 판본마다 표지 장면을 따로 고른 편이 있어서다(형오빠 MX 9.33 + 1.4 ·
 *   MN 7.4, 미안죄송합니다 MX 1.8 + 1.45 · MN 11.6). 다시 돌려도 옛 helloSec을 빼고 더하니 두 번 더해지지 않는다.
 * 판본 글 틀(<KEY>.json)이 아직 없는 편은 그림 · 목소리만 넣고 인사 칸은 건너뛰며 알린다(틀은 판본 지도 쪽 일이다 — 판본글잇기.js 채우기).
 * 시험용 이음매: buildGreeting(opts, deps)의 deps(bakeVoice · measureVoice · typeset · bakeImage · fitImage)를 바꿔 끼운다 · 환경 SYNK_PYTHON ·
 *   SYNK_FFPROBE_EXE. 종료 코드: 0 = 점검 · 미리보기 · 만들기 끝 · 1 = 만들다 멈춤(목소리 후보 없음 · 안전선 밖 …) · 2 = 사용법 · 인자 오류.
 * 시험: node --test tests/인사카드자동.test.js tests/판본할일.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 판본글 = require('./lib/판본글.js');
const T = require('./lib/계정시간.js');
const { 미디어경로 } = require('./lib/공용작업본.js');

const REPO = path.resolve(__dirname, '..');
const 마케팅 = path.join(REPO, 'docs', '마케팅');
const 인사뿌리 = path.join(마케팅, 'LAB_하루두편_설계_20261110', '인사카드');
const PY = process.env.SYNK_PYTHON || 'python';
const FFPROBE = process.env.SYNK_FFPROBE_EXE || 'ffprobe';

// 12-03 확장 — 베트남 · 네팔 · 우즈베키스탄 · 브라질(기본 장 인사말 Xin chào · Namaste · Salom · Olá, 지시문 틀 인사_<KEY>.txt).
// secondSize = 조판 둘째 줄(한글 나라 이름) 시작 크기 — 없으면 넉 자 이상 260px · 그 아래 기본(330px). 우즈베키스탄(여섯 자)은 220px
const GREETING_KEYS = ['AU', 'CA', 'NZ', 'US', 'MX', 'PY', 'VN', 'NP', 'UZ', 'BR'];
// 12-04 시범 — 몽골(MN)은 유일 언어 주력 원본 채널이라 새 몽골 원본 2편에만 --키 MN으로 명시해 A/B 시험했다(인사카드/README 「몽골 2편 시범 테스트」).
// 12-07 시범 조기 중단(유호님 승인): 1편 「하얘졌어」 3초 유지 39.9% · 페북 483회로 새 몽골 원본에는 더 이상 붙이지 않으며, 기존 MN.json baseCoverAt 호환과 테스트만 유지한다.
// GREETING_KEYS에 넣지 않으니 activeGreetingKeys() · 기본 --점검 · tools/판본할일.js는 기존 편에서 MN을 빠짐으로 띄우지 않는다.
const TRIAL_GREETING_KEYS = ['MN'];
const ALL_GREETING_KEYS = [...GREETING_KEYS, ...TRIAL_GREETING_KEYS];
const GREETING_INFO = {
  AU: { name: '호주', read: 'ho-ju', prefix: '', template: '인사_AU.txt' },
  CA: { name: '캐나다', read: 'kae-na-da', prefix: '', template: '인사_CA.txt' },
  NZ: { name: '뉴질랜드', read: 'nyu-jil-laen-deu', prefix: '', template: '인사_NZ.txt' },
  US: { name: '미국', read: 'mi-guk', prefix: '', template: '인사_US.txt' },
  MX: { name: '멕시코', read: 'mek-si-ko', prefix: '¡', template: '인사_MX.txt' },
  PY: { name: '파라과이', read: 'pa-ra-gwa-i', prefix: '¡', template: '인사_PY.txt' },
  VN: { name: '베트남', read: 'be-teu-nam', prefix: '', template: '인사_VN.txt' },
  NP: { name: '네팔', read: 'ne-pal', prefix: '', template: '인사_NP.txt' },
  UZ: { name: '우즈베키스탄', read: 'u-jeu-be-ki-seu-tan', prefix: '', template: '인사_UZ.txt', secondSize: 220 },
  BR: { name: '브라질', read: 'beu-ra-jil', prefix: '', template: '인사_BR.txt' },
  MN: { name: '몽골', read: 'mong-gol', prefix: '', template: '인사_MN.txt', trial: true },
};
/** 조판 둘째 줄 시작 크기 — GREETING_INFO secondSize가 먼저, 없으면 한글 넉 자 이상(뉴질랜드 · 파라과이) 260px, 그 아래는 null(조판.py 기본) */
const 둘째크기셈 = (info) => (Number.isFinite(info.secondSize) && info.secondSize > 0 ? info.secondSize : [...info.name].filter((c) => /[가-힣]/.test(c)).length >= 4 ? 260 : null);
// 몽글 목소리 — 소진(인사카드/음성/계획.json과 같은 목소리). 「배」 편부터 normal 판이 낱말을 더 또렷하게 냈다(README 「목소리 고르기」)
const VOICE = { id: 'tc_666a9871abcf27a5169850d0', name: '소진' };
const VOICE_SEEDS = [1031, 1033, 1035, 1037];
const VOICE_DEFAULTS = { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: 1, seed: VOICE_SEEDS[0], lufs: -16 };
const VOICE_MAX_CHARS = 200;
const TOP_HZ_MAX = 560;
const GLITCH_MAX = 15;
const HELLO_SEC_MAX = 3; // tools/lib/판본잇기.js 인사초가 받는 범위(0~3초)
const JSON_FIELDS = ['hello', 'helloName', 'helloRead', 'helloVo', 'helloSec', '_원문.hello'];

const readJson = (file) => 판본글.readJson(file);
const readJsonSafe = (file) => { try { return readJson(file); } catch { return null; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const 슬래시 = (p) => p.split(path.sep).join('/');
/** 보이는 경로 — 저장소 안이면 저장소 기준 상대 경로 */
function 표시(p) {
  if (!p) return p;
  const rel = path.relative(REPO, path.resolve(p));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? 슬래시(rel) : 슬래시(path.resolve(p));
}
/** 편 폴더 짧은 이름 — LAB_수고하세요_mn_20261109 → 수고하세요(인사카드/편별/의 이름 꼴) */
const 짧은이름 = (piece) => String(piece).replace(/^LAB_/, '').replace(/_mn_\d{8}$|_\d{8}$/, '');

// ── 원장 ────────────────────────────────────────────────────────────────
/** 그 계정이 지금 이야기 칸을 받는가 — tools/돌림표.js rotationAccounts와 같은 셈(dailyTimesFrom 「미정」은 마지막 칸만, dailyFormatsFrom 「미정」은 그 형식 칸을 닫음).
 *  칸 정보(dailyTimes · dailyFormats)가 없는 행은 막지 않는다. */
function 이야기칸열림(a) {
  if (!Array.isArray(a.dailyFormats) || !Array.isArray(a.dailyTimes)) return true;
  if (T.notStarted(a)) return false;
  let slots = T.allSlots(a);
  if (a.dailyTimesFrom === T.PENDING) slots = slots.slice(-1);
  return slots.some((s) => s.format === '이야기' && !(a.dailyFormatsFrom && a.dailyFormatsFrom[s.format] === T.PENDING));
}

/** 지금 인사 카드가 필요한 나라 키 — LAB · status 활성(없으면 활성으로 본다) · 막히지 않음 · 씨앗 아님 · 이야기 칸이 열린 계정의 rotationVersion || countryCode
 *  가운데 GREETING_KEYS에 드는 것(중복 없이 정렬). 원장 전체나 accounts 묶음을 받는다.
 *  시범 키(TRIAL_GREETING_KEYS — MN)는 일부러 보지 않는다: 몽골 계정이 활성이어도 여기에 들지 않아, 기존 편 일괄 점검 · 판본할일에 MN이 빠짐으로 뜨지 않는다. */
function activeGreetingKeys(input) {
  const accounts = input && input.accounts && typeof input.accounts === 'object' ? input.accounts : (input || {});
  const keys = new Set();
  for (const a of Object.values(accounts)) {
    if (!a || typeof a !== 'object' || a.brand !== 'LAB') continue;
    if (a.status !== undefined && a.status !== 'active') continue;
    if (a.dailyBlocked || a.rotationSeed) continue;
    const key = String(a.rotationVersion || a.countryCode || '').toUpperCase();
    if (!GREETING_KEYS.includes(key) || !이야기칸열림(a)) continue;
    keys.add(key);
  }
  return [...keys].sort();
}

// ── 편 보기 ──────────────────────────────────────────────────────────────
function 찾기(뿌리, 맞나, 깊이 = 6) {
  const out = [];
  const 걷기 = (d, n) => {
    let 안;
    try { 안 = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of 안) {
      const p = path.join(d, e.name);
      if (맞나(e, p)) out.push(p);
      if (e.isDirectory() && n > 0 && e.name !== 'node_modules' && !e.name.startsWith('.')) 걷기(p, n - 1);
    }
  };
  걷기(뿌리, 깊이);
  return out.sort();
}

/** 인사 기능이 있는 편 — remotion/src 어딘가에 Greeting.tsx가 있거나 판본지도.json에 「인사」가 있다 */
function supportsGreeting(dir) {
  if (찾기(path.join(dir, 'remotion', 'src'), (e) => e.isFile() && e.name === 'Greeting.tsx').length) return true;
  const 지도 = readJsonSafe(path.join(dir, '판본지도.json'));
  return Boolean(지도 && typeof 지도 === 'object' && Object.prototype.hasOwnProperty.call(지도, '인사'));
}

/** 판본 글 폴더 — 판본지도.json 「판본폴더」, 없으면 remotion/src 아래 「판본」 폴더 가운데 MN.json이 든 것(없으면 첫 것) */
function 판본폴더(dir) {
  const 지도 = readJsonSafe(path.join(dir, '판본지도.json'));
  if (지도 && typeof 지도.판본폴더 === 'string') {
    const p = path.join(dir, 지도.판본폴더);
    if (isDir(p)) return p;
  }
  const 폴더들 = 찾기(path.join(dir, 'remotion', 'src'), (e) => e.isDirectory() && e.name === '판본');
  return 폴더들.find((d) => isFile(path.join(d, 'MN.json'))) || 폴더들[0] || null;
}

const 빈글 = (v) => typeof v !== 'string' || !v.trim();
/** 판본 지도 「인사」 줄 hello의 원문 — 판본 글 _원문.hello가 비면 tools/lib/판본잇기.js가 이 값으로 대신한다(기본 장 「Hello」 · 「¡Hola」 = 「안녕」) */
function 지도인사원문(dir) {
  const 지도 = readJsonSafe(path.join(dir, '판본지도.json'));
  const 줄 = 지도 && 지도.인사 && Array.isArray(지도.인사.줄) ? 지도.인사.줄.find((z) => z && z.값 === 'hello') : null;
  return 줄 && !빈글(줄.원문) ? 줄.원문.trim() : null;
}
function 빠진칸(j, 대신원문 = null) {
  if (!j || typeof j !== 'object') return JSON_FIELDS.slice();
  const out = [];
  for (const k of ['hello', 'helloName', 'helloRead', 'helloVo']) if (빈글(j[k])) out.push(k);
  if (!(typeof j.helloSec === 'number' && Number.isFinite(j.helloSec) && j.helloSec > 0)) out.push('helloSec');
  if (빈글(j._원문 && j._원문.hello) && !대신원문) out.push('_원문.hello');
  return out;
}

/**
 * 한 편 · 한 키의 인사 카드 상태.
 * artReady = public/greet/<KEY>.jpg · .wav가 있다(다시 굽지 않아도 된다) · runtimeReady = artReady에 pop.wav까지 있다(렌더에 드는 파일 셋 —
 * 판본할일.js가 쓰는 기준, pop.wav만 빠져도 거짓이다 — 12-03 교차 검수 GB9) · ready = runtimeReady · 판본 글 인사 칸이 다 찼다.
 * opts.greetRoot = 인사카드 자산 뿌리(보관 편별/ 자리 — 기본 인사카드 폴더) · opts.publicGreet = 편의 greet 폴더(기본 <편>/remotion/public/greet)
 * 그림 · 목소리 · pop.wav와 편별 보관은 이 사본에 없으면 공용 작업본의 같은 자리에서 찾는다(12-05 — 12-03부터 LAB 편 폴더의 새 jpg · wav는 git 밖이라
 * 회차 사본에 없다. 그 사본에서 돈 판본할일 · --점검이 공용 작업본에 이미 구운 카드를 「없음」으로 보고 다시 구우라고 했다).
 */
function inspectGreeting(dir, key, { greetRoot = 인사뿌리, publicGreet = null } = {}) {
  const k = String(key || '').toUpperCase();
  const greet = publicGreet || path.join(dir, 'remotion', 'public', 'greet');
  const 있나 = (f) => isFile(미디어경로(path.join(greet, f)));
  const missingFiles = [`${k}.jpg`, `${k}.wav`, 'pop.wav'].filter((f) => !있나(f));
  const artReady = 있나(`${k}.jpg`) && 있나(`${k}.wav`);
  const runtimeReady = artReady && 있나('pop.wav');
  const 폴더 = 판본폴더(dir);
  const jsonPath = 폴더 && isFile(path.join(폴더, `${k}.json`)) ? path.join(폴더, `${k}.json`) : null;
  const missingJsonFields = 빠진칸(jsonPath ? readJsonSafe(jsonPath) : null, 지도인사원문(dir));
  const 보관 = path.join(greetRoot, '편별', 짧은이름(path.basename(dir)));
  return {
    piece: path.basename(dir),
    dir,
    key: k,
    supported: supportsGreeting(dir),
    ready: runtimeReady && missingJsonFields.length === 0,
    artReady,
    runtimeReady,
    missingFiles,
    missingJsonFields,
    jsonPath,
    archiveReady: isFile(미디어경로(path.join(보관, `${k}.jpg`))) && isFile(미디어경로(path.join(보관, `${k}.wav`))),
  };
}

/** 이 편의 낱말 · 로마자를 판본 글에서 읽는다 — 대상 키의 <key>.json을 먼저 보고, 거기 값이 없을 때만 다른 나라 판본 글을 본다
 *  (12-03 교차 검수 GB6: 형오빠 US 「언니, 미국!」이 빠졌을 때 AU 「오빠」를 내던 것). 제작 명령을 채우는 데만 쓴다. */
function 제안값(dir, key = null) {
  const 폴더 = 판본폴더(dir);
  if (!폴더) return null;
  const 대상 = key ? String(key).toUpperCase() : null;
  const 차례 = 대상 ? [대상, ...GREETING_KEYS.filter((k) => k !== 대상)] : GREETING_KEYS;
  for (const k of 차례) {
    const j = readJsonSafe(path.join(폴더, `${k}.json`));
    // 편마다의 인사(「¡Jan,」처럼 끝 쉼표)만 — 기본 장 「Hello」 · 「¡Hola」는 나라마다 말이 달라 이 편의 낱말이 아니다
    if (!j || 빈글(j.hello) || 빈글(j.helloVo) || !j.hello.trim().endsWith(',')) continue;
    const romanized = j.hello.trim().replace(/^¡/, '').replace(/,$/, '').trim();
    const word = j.helloVo.split(',')[0].trim();
    if (romanized && word) return { word, romanized, original: 빈글(j._원문 && j._원문.hello) ? null : j._원문.hello.trim() };
  }
  return null;
}

/** 바로 칠 제작 명령 — 낱말 · 로마자를 이 키(없으면 다른 나라)의 판본 글에서 읽을 수 있으면 채우고, 없으면 빈칸 표시 */
function 제작명령(dir, key, 제안 = 제안값(dir, key)) {
  const word = (제안 && 제안.word) || '<낱말>';
  const romanized = (제안 && 제안.romanized) || '<로마자>';
  return `node tools/인사카드자동.js --편 ${표시(dir)} --키 ${String(key).toUpperCase()} --말 "${word}" --로마자 "${romanized}" --실행`;
}

/** pop.wav만 빠진 편의 안내 — 정본을 편 greet 폴더로 복사한다(그림 · 목소리는 다시 굽지 않는다) */
function pop복사안내(dir) {
  return `pop.wav를 ${표시(path.join(인사뿌리, '정본', 'pop.wav'))}에서 ${표시(path.join(dir, 'remotion', 'public', 'greet'))}/로 복사`;
}

/** 그림 · 목소리는 있고 pop.wav나 판본 글 칸만 빈 판본 — 다시 굽지 않고 채울 것 */
function 손볼것(dir, g) {
  const out = [];
  if (g.missingFiles.includes('pop.wav')) out.push(pop복사안내(dir));
  if (!g.jsonPath) out.push(`판본 글 ${g.key}.json 틀이 생기면 인사 칸을 채운다`);
  else if (g.missingJsonFields.length) out.push(`${표시(g.jsonPath)}의 ${g.missingJsonFields.join(' · ')}를 채운다(그림 · 목소리는 있다 — 다시 굽지 않는다)`);
  return out.join(' · ');
}

/** --폴더 아래 살아 있는 LAB 이야기 원본(준비.json 「돌림」.형식 이야기 · 멈춤 아님 · 상태 「버림…」 아님 — tools/돌림표.js와 같은 셈) */
function 이야기원본들(root) {
  let 안 = [];
  try { 안 = fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of 안) {
    if (!e.isDirectory() || !e.name.startsWith('LAB_')) continue;
    const r = readJsonSafe(path.join(root, e.name, '게시', '준비.json'));
    if (r && /^버림/.test(String(r.상태 || ''))) continue; // 버린 편에 제작 명령을 내지 않는다(12-03 교차 검수 CB3)
    const 돌림 = r && r.돌림;
    if (돌림 && 돌림.형식 === '이야기' && !돌림.멈춤) out.push(path.join(root, e.name));
  }
  return out.sort();
}

/** --점검 — 읽기만 한다 */
function 점검({ 편 = null, 키 = null, 폴더 = 마케팅, 원장 = path.join(마케팅, 'sns-계정.json'), greetRoot = 인사뿌리 } = {}) {
  const ledger = readJson(원장);
  const activeKeys = activeGreetingKeys(ledger);
  const keys = (키 && 키.length ? 키 : activeKeys).map((k) => String(k).toUpperCase());
  // --키로 명시하면 시범 키(MN)도 받는다. --키를 생략한 기본 activeKeys에는 MN이 들지 않는다
  for (const k of keys) if (!ALL_GREETING_KEYS.includes(k)) throw new Error(`인사 키가 아니다: ${k}(${ALL_GREETING_KEYS.join(' · ')})`);
  const dirs = 편 ? [path.resolve(편)] : 이야기원본들(path.resolve(폴더));
  if (편 && !isDir(dirs[0])) throw new Error(`편 폴더가 없다: ${편}`);
  const items = [];
  const skipped = [];
  for (const dir of dirs) {
    if (!supportsGreeting(dir)) { skipped.push(path.basename(dir)); continue; }
    for (const k of keys) {
      const g = inspectGreeting(dir, k, { greetRoot });
      // 그림 · 목소리가 없으면 굽는 명령, 있으면(pop.wav · 판본 글 칸만 빔) 다시 굽지 않고 채울 것
      items.push({ ...g, dir: 표시(dir), jsonPath: g.jsonPath ? 표시(g.jsonPath) : null, command: g.ready || g.artReady ? null : 제작명령(dir, k, 제안값(dir, k)), fix: g.ready || !g.artReady ? null : 손볼것(dir, g) });
    }
  }
  return {
    activeKeys,
    keys,
    pieces: dirs.length,
    supported: dirs.length - skipped.length,
    skipped,
    ready: items.filter((x) => x.ready).length,
    missing: items.filter((x) => !x.ready).length,
    items,
  };
}

// ── 만들기 ────────────────────────────────────────────────────────────────
/** 판본 글 인사 칸 글자 */
function 인사글(key, word, romanized, original) {
  const info = GREETING_INFO[key];
  let rom = String(romanized || '').trim();
  if (info.prefix && rom.startsWith(info.prefix)) rom = rom.slice(info.prefix.length).trim();
  const w = String(word || '').trim();
  return {
    hello: `${info.prefix}${rom}${rom.endsWith(',') ? '' : ','}`,
    helloName: `${info.name}!`,
    helloRead: info.read,
    helloVo: `${w}, ${info.name}!`,
    원문: original && String(original).trim() ? String(original).trim() : `${w} — 이 편의 낱말`,
  };
}

/** 인사 길이 — 목소리 길이 + 한 박, 0.05초 단위(최소 +0.10초) */
const helloSecOf = (wavSec) => Math.max(+(wavSec + 0.1).toFixed(2), Math.round((wavSec + 0.13) * 20) / 20);

/** 목소리 계획(tools/나레이션굽기.mjs 꼴) — 씨앗 넷, 출력은 계획 옆 vo/ */
function 목소리계획(key, text, piece) {
  return {
    note: `인사 카드 자동(tools/인사카드자동.js) — ${piece} ${key} 「${text}」. 소진 normal 씨앗 넷을 구워 최고 음높이 ${TOP_HZ_MAX}Hz 이하 · 엉킴 ${GLITCH_MAX}% 미만에서 가장 짧은 판을 고른다.`,
    voice: VOICE,
    defaults: VOICE_DEFAULTS,
    out: 'vo',
    trim: 'both',
    lines: VOICE_SEEDS.map((seed) => ({ id: `${key}_${seed}`, text, seed })),
  };
}

/** 후보 고르기 — 있음 · 길이 · 최고 음높이 560Hz 이하 · 엉킴 15% 미만 → 가장 짧은 것(같으면 엉킴이 낮은 것).
 *  엉킴을 못 잰 후보(glitchPct가 수가 아님 — 목소리엉킴.py 실패 · 못 읽음)는 15% 미만을 확인할 수 없어 뺀다(12-03 교차 검수 GB8 · CB1). */
function 목소리고르기(후보들) {
  const 판정 = 후보들.map((c) => {
    let why = null;
    if (!c.exists) why = '파일 없음';
    else if (!(Number.isFinite(c.sec) && c.sec > 0)) why = '길이를 못 잼';
    else if (!Number.isFinite(c.topHz)) why = '최고 음높이를 못 잼';
    else if (c.topHz > TOP_HZ_MAX) why = `최고 음높이 ${Math.round(c.topHz)}Hz > ${TOP_HZ_MAX}Hz`;
    else if (!Number.isFinite(c.glitchPct)) why = `엉킴 측정 실패 — ${GLITCH_MAX}% 미만 확인 불가${c.glitchError ? `(${c.glitchError})` : ''}`;
    else if (c.glitchPct >= GLITCH_MAX) why = `엉킴 ${c.glitchPct}% >= ${GLITCH_MAX}%`;
    return { ...c, ok: !why, why };
  });
  const 통과 = 판정.filter((c) => c.ok).sort((a, b) => a.sec - b.sec || a.glitchPct - b.glitchPct || a.seed - b.seed);
  return { candidates: 판정, chosen: 통과[0] || null };
}

/** 지시문 짜기 — 기본 장 지시문의 Line 1~3 글자를 이 편 글자로, --장난이면 Action 절을 바꾼다. 못 찾은 줄이 있으면 던진다(틀이 바뀐 것) */
function 지시문짓기(src, 글, gag) {
  let out = String(src);
  const 못찾음 = [];
  [글.hello, 글.helloName, 글.helloRead].forEach((value, i) => {
    const re = new RegExp(`(Line ${i + 1}: )(.+?)( — )`);
    if (!re.test(out)) 못찾음.push(`Line ${i + 1}`);
    else out = out.replace(re, (_, a, _옛, c) => `${a}${value}${c}`);
  });
  if (gag && String(gag).trim()) {
    const re = /^(Action \([^)]*\): ).*$/m;
    if (!re.test(out)) 못찾음.push('Action');
    else out = out.replace(re, (_, a) => `${a}${String(gag).trim()}`);
  }
  if (못찾음.length) throw new Error(`지시문 틀에서 ${못찾음.join(' · ')} 줄을 못 찾았다 — 틀 꼴이 바뀌었는지 본다`);
  return out;
}

function 실행(cmd, args, { 보임 = false, cwd = REPO } = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: 보임 ? ['ignore', 2, 2] : ['ignore', 'pipe', 'pipe'] });
  if (r.error) throw new Error(`${path.basename(cmd)}을 띄우지 못했다 — ${r.error.message}`);
  if (r.status !== 0) {
    const 꼬리 = String(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-4).join(' / ');
    throw new Error(`${args.map((a) => path.basename(String(a))).slice(0, 2).join(' ')}이 종료 ${r.status}로 끝났다${꼬리 ? ` — ${꼬리}` : ''}`);
  }
  return r;
}

/** tools/목소리엉킴.py 실행 결과(spawnSync 꼴) → { glitchPct, topHz, glitchError }.
 *  띄우지 못함 · 0이 아닌 종료 · 엉킴 퍼센트를 못 읽음(「모음 없음」 …)은 glitchPct null과 까닭(glitchError)으로 낸다 — 조용히 넘기지 않는다(GB8). */
function 엉킴읽기(g) {
  const 꼬리 = (t) => String(t || '').trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' / ');
  if (!g || g.error) return { glitchPct: null, topHz: null, glitchError: `목소리엉킴.py를 띄우지 못했다${g && g.error ? ` — ${g.error.message}` : ''}` };
  if (g.status !== 0) return { glitchPct: null, topHz: null, glitchError: `목소리엉킴.py가 종료 ${g.status}로 끝났다${꼬리(g.stderr || g.stdout) ? ` — ${꼬리(g.stderr || g.stdout)}` : ''}` };
  const 줄 = String(g.stdout || '');
  const m1 = /엉킨 프레임\s+([\d.]+)%/.exec(줄);
  const m2 = /최고 음높이 (\d+(?:\.\d+)?)Hz/.exec(줄);
  const topHz = m2 ? Number(m2[1]) : null;
  const glitchPct = m1 ? Number(m1[1]) : NaN;
  if (!Number.isFinite(glitchPct)) return { glitchPct: null, topHz, glitchError: `엉킴 퍼센트를 못 읽었다${꼬리(줄) ? ` — ${꼬리(줄)}` : ''}` };
  return { glitchPct, topHz, glitchError: null };
}

/** 목소리 엉킴 재기 — 도구가 없으면(실제 저장소에는 늘 있다) 그것도 측정 실패로 낸다 */
function 엉킴재기(wav, { repo = REPO } = {}) {
  const 도구 = path.join(repo, 'tools', '목소리엉킴.py');
  if (!isFile(도구)) return { glitchPct: null, topHz: null, glitchError: `목소리엉킴.py가 없다: ${표시(도구)}` };
  return 엉킴읽기(spawnSync(PY, ['-X', 'utf8', 도구, wav], { encoding: 'utf8', windowsHide: true }));
}

/** 실제로 굽고 재는 실행기 — 시험은 이것을 바꿔 끼운다 */
const 기본실행기 = {
  bakeVoice({ planPath, repo = REPO }) {
    실행(process.execPath, [path.join(repo, 'tools', '나레이션굽기.mjs'), planPath, '--굽기', '--최대', String(VOICE_MAX_CHARS)], { 보임: true, cwd: repo });
  },
  measureVoice(wav, { repo = REPO } = {}) {
    const r = 실행(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]);
    const sec = Number(String(r.stdout).trim());
    const 엉킴 = 엉킴재기(wav, { repo });
    let topHz = 엉킴.topHz;
    const { glitchPct, glitchError } = 엉킴;
    if (topHz === null) { // 나레이션굽기가 줄마다 적은 최고 음높이
      const j = readJsonSafe(wav.replace(/\.wav$/i, '.json'));
      if (j && j.level && Number.isFinite(j.level.topPitchHz)) topHz = j.level.topPitchHz;
    }
    return { sec, topHz, glitchPct, glitchError };
  },
  typeset({ script, out, lines, secondSize = null }) {
    실행(PY, ['-X', 'utf8', script, out, ...lines, ...(secondSize ? ['--둘째크기', String(secondSize)] : [])]);
  },
  bakeImage({ workDir, prompt, name, refs, repo = REPO }) {
    const 판 = path.join(workDir, '판');
    const 전 = new Set(isDir(판) ? fs.readdirSync(판) : []);
    실행(process.execPath, [path.join(repo, 'tools', '그림굽기.js'), workDir, prompt, name, ...refs], { 보임: true, cwd: repo });
    const 새 = (isDir(판) ? fs.readdirSync(판) : [])
      .filter((f) => !전.has(f) && f.startsWith(`${name}_`) && /\.(png|jpe?g|webp)$/i.test(f))
      .map((f) => path.join(판, f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs || a.localeCompare(b));
    if (!새.length) throw new Error(`구운 그림을 못 찾았다: ${표시(판)}/${name}_*`);
    return 새[0];
  },
  fitImage({ src, out, repo = REPO }) {
    const r = spawnSync(PY, ['-X', 'utf8', path.join(repo, 'tools', 'lib', '인사카드맞춤.py'), src, out, '--자동', '--json'], { encoding: 'utf8', windowsHide: true });
    if (r.error) throw new Error(`인사카드맞춤.py를 띄우지 못했다 — ${r.error.message}`);
    const 줄 = String(r.stdout || '').trim().split(/\r?\n/).filter(Boolean).pop();
    if (r.status === 2 || !줄) throw new Error(`인사카드맞춤.py가 종료 ${r.status}로 끝났다 — ${String(r.stderr || '').trim().split(/\r?\n/).slice(-2).join(' / ')}`);
    return JSON.parse(줄);
  },
};

function 복사(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const part = `${dst}.${process.pid}.part`;
  fs.copyFileSync(src, part);
  fs.renameSync(part, dst);
}

/** 칸 값이 유한한 수(빈 글 · null 아님)인가 */
const 수칸 = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));

/** 인사 없는 표지 초(base) — 판본 글 coverAt(인사가 켜져 있었으면 옛 helloSec을 뺀 값), 없을 때만 같은 폴더 MN.json coverAt.
 *  셈할 곳이 없거나 값이 유한한 수가 아니면 던진다 — buildGreeting이 굽기 전(단계 0)에 불러 유료 굽기 · 설치를 막는다(GB7 · CB2). */
function 기본표지시각(jsonPath, j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error(`판본 글이 JSON 객체가 아니다: ${표시(jsonPath)}`);
  const 켜져있었나 = !빈글(j.hello);
  const 옛초 = Number(j.helloSec);
  let base;
  let baseFrom;
  if (수칸(j.coverAt)) {
    base = 켜져있었나 && Number.isFinite(옛초) ? +(Number(j.coverAt) - 옛초).toFixed(2) : +Number(j.coverAt).toFixed(2);
    baseFrom = 켜져있었나 ? `판본 글 coverAt ${j.coverAt} − 옛 helloSec ${옛초}` : `판본 글 coverAt ${j.coverAt}(인사 없음)`;
  } else if (path.basename(jsonPath) === 'MN.json') {
    // 시범 키 MN — 판본 글이 곧 MN.json이라 자기 자신으로 되돌아가 셈하지 않는다
    throw new Error(`표지 초를 셈할 곳이 없다 — ${표시(jsonPath)}(몽골 원본 판본 글)에 coverAt이 없다(굽기 전에 멈춤 — coverAt을 먼저 채운다)`);
  } else {
    const mn = readJsonSafe(path.join(path.dirname(jsonPath), 'MN.json'));
    if (!(mn && 수칸(mn.coverAt))) throw new Error(`표지 초를 셈할 곳이 없다 — ${표시(jsonPath)}와 같은 폴더 MN.json 모두 coverAt이 없다(굽기 전에 멈춤 — 판본 글 coverAt을 먼저 채운다)`);
    const mn켜짐 = !빈글(mn.hello);
    const mn옛초 = Number(mn.helloSec);
    if (mn켜짐 && (!수칸(mn.helloSec) || mn옛초 <= 0)) throw new Error(`표지 초를 셈할 수 없다 — MN.json에 인사(hello)가 켜져 있는데 helloSec이 없거나 0 이하(${mn.helloSec})다(굽기 전에 멈춤)`);
    base = mn켜짐 ? +(Number(mn.coverAt) - mn옛초).toFixed(2) : +Number(mn.coverAt).toFixed(2);
    if (base < 0) throw new Error(`표지 초가 0 아래다: ${표시(jsonPath)} — MN.json coverAt ${mn.coverAt} − MN helloSec ${mn옛초}`);
    baseFrom = mn켜짐 ? `MN.json coverAt ${mn.coverAt} − MN helloSec ${mn옛초}` : `MN.json coverAt ${mn.coverAt}`;
  }
  if (!Number.isFinite(base)) throw new Error(`표지 초가 수가 아니다: ${표시(jsonPath)} — ${baseFrom}`);
  return { base, baseFrom };
}

/** 판본 글 인사 칸 · coverAt — 고친 글을 만들기만 한다(쓰지 않는다). 설치 복사 전에 불러, 던질 일은 파일을 건드리기 전에 다 던진다 */
function 판본글준비(jsonPath, 글, helloSec) {
  const j = readJson(jsonPath);
  const { base, baseFrom } = 기본표지시각(jsonPath, j);
  const 옛 = { hello: j.hello, helloName: j.helloName, helloRead: j.helloRead, helloVo: j.helloVo, helloSec: j.helloSec, coverAt: j.coverAt, 원문: j._원문 && j._원문.hello };
  j.hello = 글.hello;
  j.helloName = 글.helloName;
  j.helloRead = 글.helloRead;
  j.helloVo = 글.helloVo;
  j.helloSec = helloSec;
  j._원문 = { ...(j._원문 && typeof j._원문 === 'object' ? j._원문 : {}), hello: 글.원문 };
  j.coverAt = +(base + helloSec).toFixed(2);
  if (!Number.isFinite(j.coverAt)) throw new Error(`새 coverAt이 수가 아니다: ${표시(jsonPath)} — ${baseFrom} + ${helloSec}`);
  JSON.stringify(j); // 직렬화도 복사 전에(판본글.writeJson과 같은 꼴)
  return { data: j, result: { path: jsonPath, updated: true, baseCoverAt: base, baseFrom, coverAt: j.coverAt, before: 옛 } };
}

/** 판본 글 인사 칸 · coverAt 고치기(머리말 「coverAt」) */
function 판본글고치기(jsonPath, 글, helloSec) {
  const { data, result } = 판본글준비(jsonPath, 글, helloSec);
  판본글.writeJson(jsonPath, data);
  return result;
}

/**
 * 인사 카드 한 장(한 편 · 한 키)을 만든다. opts.execute가 없으면 미리보기 — 파일을 쓰지 않고 유료 호출도 없다.
 * opts: { dir, key, word, romanized, gag?, original?, tmp?, execute?, assetRoot?(인사카드 폴더), repo? }
 * deps: { bakeVoice, measureVoice, typeset, bakeImage, fitImage } — 없는 것은 기본실행기
 */
function buildGreeting(opts, deps = {}) {
  const run = { ...기본실행기, ...deps };
  const repo = opts.repo || REPO;
  const key = String(opts.key || '').toUpperCase();
  const word = String(opts.word || '').trim();
  const romanized = String(opts.romanized || '').trim();
  const 인자틀림 = (말) => Object.assign(new Error(말), { 사용법: true });
  if (!opts.dir) throw 인자틀림('--편(편 폴더)이 없다');
  if (!GREETING_INFO[key]) throw 인자틀림(`인사 키가 아니다: ${opts.key || '(없음)'} — ${ALL_GREETING_KEYS.join(' · ')}`);
  if (!word) throw 인자틀림('--말(한글 낱말)이 없다');
  if (!romanized) throw 인자틀림('--로마자가 없다');
  const dir = path.resolve(opts.dir);
  const piece = path.basename(dir);
  const short = 짧은이름(piece);
  const assetRoot = path.resolve(opts.assetRoot || 인사뿌리);
  const info = GREETING_INFO[key];
  const 글 = 인사글(key, word, romanized, opts.original);
  const work = path.resolve(opts.tmp || path.join(repo, '.tmp', '인사카드자동', `${piece}_${key}`));
  const 폴더 = isDir(dir) ? 판본폴더(dir) : null;
  const jsonPath = 폴더 && isFile(path.join(폴더, `${key}.json`)) ? path.join(폴더, `${key}.json`) : null;
  const greetDir = path.join(dir, 'remotion', 'public', 'greet');
  const paths = {
    dir,
    work,
    plan: path.join(work, '음성', '계획.json'),
    voiceOut: path.join(work, '음성', 'vo'),
    typeset: path.join(work, `조판_${key}.jpg`),
    template: path.join(assetRoot, '지시문', info.template),
    prompt: path.join(work, `지시문_${key}.txt`),
    mongle: path.join(assetRoot, '조판', '몽글_정본.jpg'),
    typesetScript: path.join(assetRoot, '조판.py'),
    fitted: path.join(work, `${key}_맞춤.jpg`),
    greetJpg: path.join(greetDir, `${key}.jpg`),
    greetWav: path.join(greetDir, `${key}.wav`),
    greetPop: path.join(greetDir, 'pop.wav'),
    popSource: path.join(assetRoot, '정본', 'pop.wav'),
    archiveJpg: path.join(assetRoot, '편별', short, `${key}.jpg`),
    archiveWav: path.join(assetRoot, '편별', short, `${key}.wav`),
    json: jsonPath,
  };
  const problems = [];
  if (!isDir(dir)) problems.push(`편 폴더가 없다: ${표시(dir)}`);
  else if (!supportsGreeting(dir)) problems.push(`인사 기능이 없는 옛 편이다(remotion/src에 Greeting.tsx도, 판본지도.json에 「인사」도 없다): ${piece}`);
  for (const [이름, p] of [['지시문 틀', paths.template], ['몽글 정본 그림', paths.mongle], ['조판 도구', paths.typesetScript]]) if (!isFile(p)) problems.push(`${이름}이 없다: ${표시(p)}`);
  // 단계 0 — 판본 글을 미리 읽어 표지 초(coverAt)를 셈할 수 있는지 본다. 못 하면 --실행이어도 목소리 · 그림을 굽거나 파일을 넣기 전에 멈춘다(GB7 · CB2)
  if (jsonPath) {
    try { 기본표지시각(jsonPath, readJson(jsonPath)); } catch (e) { problems.push(e.message); }
  }
  const notes = [];
  if (!jsonPath) notes.push(`판본 글 ${key}.json이 아직 없다 — 그림 · 목소리만 넣고 인사 칸은 판본 글 틀이 생긴 뒤 채운다`);
  const 둘째크기 = 둘째크기셈(info);
  const steps = [
    `목소리 — 소진 「${글.helloVo}」 normal 씨앗 ${VOICE_SEEDS.join(' · ')}(Typecast --최대 ${VOICE_MAX_CHARS}자) → 최고 ${TOP_HZ_MAX}Hz 이하 · 엉킴 ${GLITCH_MAX}% 미만에서 가장 짧은 판`,
    `조판 — ${글.hello} / ${글.helloName} / ${글.helloRead}${둘째크기 ? ` (둘째 줄 ${둘째크기}px)` : ''}`,
    `그림 — ${info.template}에서 Line 1~3${opts.gag ? '과 Action(--장난)' : ''}을 이 편 것으로 바꿔 GPT 이미지로 굽기(참고: 조판 · 몽글 정본)`,
    '안전선 맞춤 — tools/lib/인사카드맞춤.py --자동(가장자리 얇은 띠로만 채움)',
    `설치 — ${표시(paths.greetJpg)} · .wav${isFile(paths.greetPop) ? '' : ' · pop.wav'} · 보관 ${표시(path.dirname(paths.archiveJpg))}/`,
    jsonPath ? `판본 글 — ${표시(jsonPath)} 인사 칸 · _원문.hello · coverAt` : `판본 글 — 건너뜀(${key}.json 없음)`,
  ];
  const base = { piece, dir, key, country: info.name, execute: Boolean(opts.execute), text: 글, steps, paths, problems, notes, voice: { voice: VOICE.name, seeds: VOICE_SEEDS.slice(), text: 글.helloVo } };
  if (!opts.execute) return base;
  if (problems.length) throw 인자틀림(problems.join(' · '));

  // ① 목소리 — 임시 음성 폴더에 남은 이 키의 옛 줄(<KEY>_*.wav · .json)을 먼저 지운다. 다른 낱말로 구운 옛 판이 이번 굽기에서 빠진 씨앗 자리에
  //    남아 후보로 뽑히지 않게(CB5) — 임시 작업 폴더 안의 파일만 지운다
  fs.mkdirSync(path.dirname(paths.plan), { recursive: true });
  if (isDir(paths.voiceOut)) {
    for (const f of fs.readdirSync(paths.voiceOut)) {
      if (f.startsWith(`${key}_`) && /\.(wav|json)$/i.test(f)) fs.rmSync(path.join(paths.voiceOut, f), { force: true });
    }
  }
  const 계획 = 목소리계획(key, 글.helloVo, piece);
  fs.writeFileSync(paths.plan, JSON.stringify(계획, null, 2) + '\n');
  run.bakeVoice({ planPath: paths.plan, outDir: paths.voiceOut, plan: 계획, repo });
  const 후보 = 계획.lines.map((l) => {
    const wav = path.join(paths.voiceOut, `${l.id}.wav`);
    if (!isFile(wav)) return { id: l.id, seed: l.seed, wav, exists: false };
    return { id: l.id, seed: l.seed, wav, exists: true, ...run.measureVoice(wav, { repo }) };
  });
  const 고름 = 목소리고르기(후보);
  if (!고름.chosen) {
    throw new Error(`통과한 목소리 후보가 없다(최고 ${TOP_HZ_MAX}Hz 이하 · 엉킴 ${GLITCH_MAX}% 미만) — ${고름.candidates.map((c) => `${c.id} ${c.why}`).join(' · ')}. 씨앗 · 감정을 바꿔 인사카드/음성/계획.json으로 손으로 굽는다`);
  }
  const wavSec = 고름.chosen.sec;
  const helloSec = helloSecOf(wavSec);
  if (helloSec > HELLO_SEC_MAX) throw new Error(`인사 길이 ${helloSec}초가 ${HELLO_SEC_MAX}초를 넘는다(목소리 ${wavSec}초) — 낱말을 줄인다`);

  // ② 조판 ③ 지시문 · 그림
  run.typeset({ script: paths.typesetScript, out: paths.typeset, lines: [글.hello, 글.helloName, 글.helloRead], secondSize: 둘째크기, repo });
  fs.writeFileSync(paths.prompt, 지시문짓기(fs.readFileSync(paths.template, 'utf8'), 글, opts.gag));
  const baked = run.bakeImage({ workDir: work, prompt: paths.prompt, name: `인사_${key}`, refs: [paths.typeset, paths.mongle], repo });
  if (!isFile(baked)) throw new Error(`구운 그림이 없다: ${표시(baked)}`);

  // ④ 안전선 맞춤
  const fit = run.fitImage({ src: baked, out: paths.fitted, repo });
  if (!fit || fit.safeOk !== true || !isFile(paths.fitted)) {
    throw new Error(`안전선 맞춤이 글자를 안전선 안에 못 넣었다 — 전 ${JSON.stringify(fit && fit.beforeBox)} · 후 ${JSON.stringify(fit && fit.afterBox)} · ${fit && fit.reason}. 구운 그림 ${표시(baked)}를 보고 「글자 묶음을 작게」 고쳐 굽는다(README 「다시 구운 것」)`);
  }
  if (fit.foregroundOk === false) notes.push(`얼굴 기준선이 1384px 아래로 갔다(${fit.faceLineAfter}) — ${표시(paths.greetJpg)}에서 얼굴이 1384px 위인지 눈으로 본다`);

  // ⑤ 설치 · 보관 — 던질 수 있는 일(판본 글 다시 읽기 · 표지 초 셈 · 직렬화, pop.wav 정본 확인)을 복사 전에 모두 끝낸다(반쪽 반영 막기)
  const 판본글새 = jsonPath ? 판본글준비(jsonPath, 글, helloSec) : null;
  const popNeeded = !isFile(paths.greetPop);
  if (popNeeded && !isFile(paths.popSource)) throw new Error(`pop.wav 정본이 없다: ${표시(paths.popSource)}`);
  복사(paths.fitted, paths.greetJpg);
  복사(고름.chosen.wav, paths.greetWav);
  let popCopied = false;
  if (popNeeded) {
    복사(paths.popSource, paths.greetPop);
    popCopied = true;
  }
  복사(paths.fitted, paths.archiveJpg);
  복사(고름.chosen.wav, paths.archiveWav);

  // ⑥ 판본 글
  if (판본글새) 판본글.writeJson(jsonPath, 판본글새.data);
  const json = 판본글새 ? 판본글새.result : { path: null, updated: false, why: `${key}.json 없음` };
  return {
    ...base,
    notes,
    voice: { ...base.voice, candidates: 고름.candidates, chosen: 고름.chosen, wavSec, helloSec },
    image: { baked, fit },
    installed: { jpg: paths.greetJpg, wav: paths.greetWav, pop: paths.greetPop, popCopied, archiveJpg: paths.archiveJpg, archiveWav: paths.archiveWav },
    json,
  };
}

// ── 명령줄 ────────────────────────────────────────────────────────────────
const 쓰는법 = [
  '쓰는 법:',
  '  node tools/인사카드자동.js --점검 [--편 <편 폴더>] [--키 <키,…>] [--폴더 <docs/마케팅>] [--원장 <sns-계정.json>] [--자산 <인사카드 폴더>] [--json]',
  '  node tools/인사카드자동.js --편 <편 폴더> --키 <KEY> --말 "<한글 낱말>" --로마자 "<로마자>" [--장난 "<장면 설명>"] [--원문 "<_원문.hello>"] [--임시 <폴더>] [--자산 <인사카드 폴더>] [--실행] [--json]',
  '  --자산은 인사카드 자산 뿌리(지시문 · 조판 · 정본 · 편별 보관)다. 없으면 docs/마케팅/LAB_하루두편_설계_20261110/인사카드.',
].join('\n');

function 인자읽기(argv) {
  const 깃발 = new Set(['--점검', '--실행', '--json']);
  const 값 = new Set(['--편', '--키', '--말', '--로마자', '--장난', '--원문', '--임시', '--폴더', '--원장', '--자산']);
  const o = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (깃발.has(a)) o[a.slice(2)] = true;
    else if (값.has(a)) {
      const v = argv[i + 1];
      if (v === undefined || 깃발.has(v) || 값.has(v)) throw new Error(`${a} 뒤에 값이 없다`);
      o[a.slice(2)] = v;
      i += 1;
    } else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

function 점검글(r) {
  const out = [];
  out.push(`인사 카드 점검 — 활성 인사 키 ${r.activeKeys.join(' · ') || '없음'}${r.keys.join(',') !== r.activeKeys.join(',') ? ` · 본 키 ${r.keys.join(' · ')}` : ''}`);
  out.push(`편 ${r.pieces}(인사 지원 ${r.supported}${r.skipped.length ? ` · 인사 없는 옛 편 ${r.skipped.length} 건너뜀` : ''}) · 완비 ${r.ready} · 빠짐 ${r.missing}`);
  for (const x of r.items.filter((i) => !i.ready)) {
    const 빠진 = [];
    if (x.missingFiles.length) 빠진.push(`빠진 파일 ${x.missingFiles.join(' · ')}`);
    if (!x.jsonPath) 빠진.push(`판본 글 ${x.key}.json 없음`);
    else if (x.missingJsonFields.length) 빠진.push(`빈 칸 ${x.missingJsonFields.join(' · ')}`);
    out.push(`✗ ${x.piece} ${x.key} — ${빠진.join(' · ')}`);
    out.push(`   → ${x.command || x.fix}`);
  }
  const 완비 = r.items.filter((i) => i.ready);
  if (완비.length) out.push(`✓ 완비: ${완비.map((x) => `${짧은이름(x.piece)} ${x.key}`).join(' · ')}`);
  return out.join('\n');
}

function 만들기글(r) {
  const out = [];
  out.push(`인사 카드 ${r.execute ? '만듦' : '미리보기(파일 · 유료 호출 없음)'} — ${r.piece} · ${r.key}(${r.country})`);
  out.push(`  글자   ${r.text.hello} / ${r.text.helloName} / ${r.text.helloRead}`);
  out.push(`  목소리 「${r.text.helloVo}」 · _원문.hello 「${r.text.원문}」`);
  if (r.execute) {
    out.push(`  고른 목소리 ${r.voice.chosen.id} ${r.voice.wavSec}초 · ${Math.round(r.voice.chosen.topHz)}Hz${Number.isFinite(r.voice.chosen.glitchPct) ? ` · 엉킴 ${r.voice.chosen.glitchPct}%` : ''} → 인사 길이 ${r.voice.helloSec}초`);
    for (const c of r.voice.candidates.filter((x) => !x.ok)) out.push(`    뺀 후보 ${c.id} — ${c.why}`);
    out.push(`  맞춤   배율 ${r.image.fit.scale} · 위 ${r.image.fit.yOff} · 밀기 ${r.image.fit.dx} · 글자 ${r.image.fit.afterBox ? `${r.image.fit.afterBox.left}~${r.image.fit.afterBox.right}px · 윗변 ${r.image.fit.afterBox.top}` : '?'}`);
    out.push(`  넣음   ${표시(r.installed.jpg)} · ${path.basename(r.installed.wav)}${r.installed.popCopied ? ' · pop.wav' : ''} · 보관 ${표시(path.dirname(r.installed.archiveJpg))}/`);
    out.push(r.json.updated ? `  판본 글 ${표시(r.json.path)} — coverAt ${r.json.coverAt}(${r.json.baseFrom} + ${r.voice.helloSec})` : `  판본 글 건너뜀 — ${r.json.why}`);
  } else {
    out.push('  단계');
    r.steps.forEach((s, i) => out.push(`   ${i + 1}. ${s}`));
    if (r.paths.json) out.push(`  판본 글 ${표시(r.paths.json)}`);
    if (r.problems.length) out.push(`  막힘   ${r.problems.join(' · ')}`);
    out.push('  → --실행을 붙이면 굽는다(Typecast 목소리 넷 · GPT 이미지 한 장)');
  }
  for (const n of r.notes) out.push(`  ⚠ ${n}`);
  return out.join('\n');
}

/** --json으로 낼 때 경로를 저장소 기준으로 */
function 경로표시(v) {
  if (typeof v === 'string' && path.isAbsolute(v)) return 표시(v);
  if (Array.isArray(v)) return v.map(경로표시);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, 경로표시(x)]));
  return v;
}

function main(argv) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(`[인사카드자동] ${e.message}\n${쓰는법}`); return 2; }
  if (o.점검) {
    let r;
    try {
      r = 점검({ 편: o.편 || null, 키: o.키 ? o.키.split(',').map((k) => k.trim()).filter(Boolean) : null, 폴더: o.폴더 ? path.resolve(o.폴더) : 마케팅, 원장: o.원장 ? path.resolve(o.원장) : path.join(마케팅, 'sns-계정.json'), greetRoot: o.자산 ? path.resolve(o.자산) : 인사뿌리 });
    } catch (e) { console.error(`[인사카드자동] 점검하지 못했다 — ${e.message}`); return 2; }
    console.log(o.json ? JSON.stringify(경로표시(r), null, 2) : 점검글(r));
    return 0;
  }
  if (!o.편 || !o.키 || !o.말 || !o.로마자) { console.error(`[인사카드자동] --편 · --키 · --말 · --로마자가 모두 있어야 한다\n${쓰는법}`); return 2; }
  if (o.키.includes(',')) { console.error('[인사카드자동] 만들기는 키 하나씩 — --키 MX'); return 2; }
  let r;
  try {
    r = buildGreeting({ dir: o.편, key: o.키, word: o.말, romanized: o.로마자, gag: o.장난, original: o.원문, tmp: o.임시, assetRoot: o.자산 ? path.resolve(o.자산) : undefined, execute: Boolean(o.실행) });
  } catch (e) {
    console.error(`[인사카드자동] ${e.message}`);
    return e.사용법 ? 2 : 1;
  }
  console.log(o.json ? JSON.stringify(경로표시(r), null, 2) : 만들기글(r));
  return !r.execute && r.problems.length ? 2 : 0;
}

module.exports = {
  GREETING_KEYS, TRIAL_GREETING_KEYS, ALL_GREETING_KEYS, GREETING_INFO, VOICE, VOICE_SEEDS, TOP_HZ_MAX, GLITCH_MAX, JSON_FIELDS,
  activeGreetingKeys, supportsGreeting, inspectGreeting, buildGreeting, 점검, 제작명령, 제안값, pop복사안내, 판본폴더, 인사글, helloSecOf,
  목소리고르기, 엉킴읽기, 엉킴재기, 지시문짓기, 기본표지시각, 판본글고치기, 짧은이름, 표시, 둘째크기셈,
  _글: { 점검: 점검글, 만들기: 만들기글 },
};
if (require.main === module) process.exit(main(process.argv.slice(2)));
