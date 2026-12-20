'use strict';
/* 관련시험 몰이 — tools/관련시험.js 돌리기가 띄우고, 고른 시험 파일마다 `node --test`를 따로 돌린다 (2026-11-26).
 *
 * 왜 파일마다인가: 한 실행기로 여러 파일을 나란히 돌리면 TAP은 파일 이름순으로만 나온다. 그래서 15분 한도에 끊기면 이미 깨진 뒤 파일의
 *   실패가 TAP에 없어 「시간만 넘김」으로 올라갔다. 파일마다 따로 돌리면 끝난 파일의 TAP과 종료 코드가 곧 Node의 판정이다.
 *   Node의 실패 셈을 흉내 내지 않는다(GPT 검수 두 회차 P1이 모두 그 흉내에서 나왔다 — Fable 5.2 설계 재검토).
 * 쓰는 법: node tools/lib/관련시험몰이.cjs <일 파일>. 일 파일(JSON)은 { 시험: [...], 동시, 한도ms, 폴더, 고정: [...] }다. 이 PC 판에는 앞수 · 시간장부 ·
 *   서버초(부모가 차례를 정한 재료)가, 차례를 다시 세운 판에는 앞차례가, 시간 재는 시험도 함께 띄우는 판에는 선행함께가 더 붙는다(아래 차례 · 선행).
 *   cwd와 환경은 띄운 쪽 것을 그대로 물려준다. 시험 목록을 파일로 받으니 Windows 명령 길이 한도에 걸리지 않는다.
 * 장부: <폴더>/장부.jsonl. 줄마다 appendFileSync로 써서, 몰이가 강제로 끝나도 앞 줄은 남는다.
 *   첫 줄 {"몰이판":1,"수":N} · 띄우기 직전 {"번호":i,"시작":true} · 스스로 끝나면 {"번호":i,"종료":status,"신호":signal} ·
 *   띄우지 못하면 {"번호":i,"오류":code} · 한도에 닿으면 {"끊김":true} · 마지막 {"끝":true}.
 * 무늬(12-15): 일 파일의 무늬 { <번호>: [이름 무늬…] }가 있으면 그 파일은 그 이름의 시험만 돈다 — 일꾼 서버가 나머지를 이미 본 파일이다
 *   (관련시험.js 이PC몫). 이름으로 돌아 깨지거나(앞 시험이 남긴 상태에 기대는 시험) 그 이름이 안 나오거나(시험 글이 서버가 본 커밋과 다르다)
 *   그 판에 다시 건너뛴 시험이 하나라도 있으면(같은 이름으로 함께 돈 다른 시험 — 2회차 GPT GA2) 파일 전체를 다시 돌고 그 결과만 적는다. 이름만으로
 *   끝난 줄에는 "이름만":true가 붙는다.
 * 빼고(12-17): 일 파일의 빼고 { <번호>: { 뺄: 무늬, 볼: [이름 무늬…] } }가 있으면 그 파일은 먼저 찾는 판을 돈다. 뺄 무늬(서버에서 몸이 돈 시험)와
 *   볼 이름(서버에서 건너뛴 시험)을 모두 --test-skip-pattern으로 빼고 돌아, 서버 TAP에 흔적이 없는 시험(윈도우에서만 등록하는 시험)이 있는지만 본다.
 *   시험이 하나도 안 나오고 종료 0이면 숨은 시험이 없다. 그때 볼 이름이 있으면 그 TAP을 지우고 무늬와 같은 이름 돌기로 넘기고, 없으면 "이름만":true로
 *   끝낸다 — 서버가 본 시험의 셈은 서버 것을 쓴다. 시험이 하나라도 나오거나(이 PC에서 건너뛴 것도) 깨지면 파일 전체를 다시 돌고 그 결과만 적는다.
 *   찾는 판의 통과는 어느 시험의 통과로도 쓰지 않는다. 빼는 무늬는 속 시험(t.test)의 제 이름에도 걸려서, 서버가 건너뛴 시험 안의 속 시험이 서버에서
 *   돈 시험과 이름이 같으면 찾는 판에서는 말없이 빠지기 때문이다(Fable 설계 검토 12-17). 좁힌 명령줄을 띄우지 못해도 파일 전체를 돈다.
 *   찾는 판에는 훅 지켜봄(훅지켜봄.cjs)을 싣는다. 그 판에서 node:test 훅이 하나라도 걸렸거나, 지켜봄이 실린 프로세스마다 끝날 때 남기는 「끝 0」이
 *   없으면 시험이 안 나왔어도 파일 전체다 — 찾는 판의 훅은 앞 시험이 남길 상태 없이 돌아 그 통과가 훅의 통과가 못 된다(3 · 4회차 GPT, 새 사슬 1회차
 *   GPT GA1). 찾는 판 뒤의 이름 돌기에 서버가 건너뛴 그 시험 말고 다른 시험이 나와도(제 이름이 볼 이름과 같은 윈도우 전용 시험) 파일 전체다(카본 A3).
 *   찾는 판만으로 끝난 줄에는 "찾기만":true도 붙는다 — 시험을 하나도 돌지 않았으니 한도에 끊긴 판에서 확인한 시험 결과로 세지 않는다(GPT GB1).
 *   빼고의 뺄이 비었으면(빈 무늬는 모든 이름에 맞아 숨은 시험까지 뺀다) 찾는 판 없이 파일 전체다(카본 A2).
 * 한도: 끊김을 먼저 적고 도는 실행기를 SIGKILL한다. 그 뒤에 오는 끝은 적지 않는다(Windows 강제 종료의 종료 코드 1을 깨짐으로 읽지 않게).
 *   실행기가 죽으면 그 실행기가 띄운 시험 파일 프로세스도 Windows에서는 함께 끝난다(지금과 같은 범위).
 * 차례(12-19): 일 파일에 앞차례(앞 묶음 번호를 꼭 한 번씩 담은 목록)가 있으면 앞 묶음을 그 차례로 띄우고 뒤 묶음은 받은 차례 그대로다. 앞차례는
 *   부모(관련시험.js)가 받은 차례로는 앞 묶음이 한도 안에 못 끝날 것으로 보일 때만 싣는다(차례정하기). 없거나 꼴이 틀리면 받은 차례 그대로다.
 *   앞수는 이PC몫이 앞에 둔 묶음(꼭 볼 것과 서버가 깨뜨린 것)의 크기다. 몰이는 시간장부를 읽지 않고, 파일 전체를 돈 판이 끝나면 걸린 시간을,
 *   한도에 끊기면 그때까지 돈 시간을 끊김 칸에 남긴다(시간남기기). 순서와 장부만 바꾸고 장부.jsonl의 줄과 판정은 그대로다.
 * 선행(12-15): Windows에서는 시간을 재는 두 파일을 맨 먼저 하나씩 혼자 돌린다(선행가르기). 일 파일에 선행함께가 있으면(12-19) 맨 먼저 띄우는 것은
 *   그대로이고, 끝나기를 기다리지 않고 남은 자리에 나머지도 바로 띄운다. 부모가 이 PC가 이미 바쁜 판에만 싣는다(선행함께할까). 앞차례는 두 판이 같다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Windows 로컬만 제한한다. 일꾼의 동시 수와 명시적으로 더 작은 묶음은 보존한다.
function 로컬상한(env = process.env, platform = process.platform) {
  if (platform !== 'win32') return Infinity;
  const n = Number(env.SYNK_LOCAL_TEST_CONCURRENCY);
  return Number.isSafeInteger(n) && n >= 1 && n <= 64 ? n : 4;
}
function 로컬인자(env = process.env, platform = process.platform) {
  const n = 로컬상한(env, platform);
  return Number.isFinite(n) ? ['--test-concurrency=' + n] : [];
}

// ── 이 PC 판의 차례와 시간장부(12-19) ─────────────────────────────────────────────
// 이PC몫은 꼭 볼 것을 앞에 두되 그 안에서는 고른 차례(경로 이름 차례)로 넘긴다. 그래서 이름이 뒤쪽인 무거운 파일이 마지막에 시작해 15분 한도에
// 걸렸다 — 12-18 저녁 이 PC 몫 40파일 가운데 39개가 한도 안에 끝났는데, 37번째로 시작한 tests/클로드예약.test.js(바쁜 PC에서 혼자 돌려도 638초)가
// 시작 8분쯤 뒤에 들어가 74/97에서 끊겼다.
// 차례는 받은 차례로 돌면 앞 묶음이 한도 안에 못 끝날 것으로 보일 때만 바꾼다(차례정하기, Fable 설계 검토). 한도와 자리 수가 그대로인데 앞 묶음을
// 더 돌게 하면 뒤 묶음이 자리를 얻는 때가 늦어져, 받은 차례로는 한도 안에 잡던 뒤 묶음의 실패가 끊김 주의로 바뀔 수 있다(아스트라 핵심 GA1 ·
// 다시 GA1 · GA2). 그래서 부모(관련시험.js)가 차례를 정해 일 파일의 앞차례로 싣고, 차례를 바꾼 판이 한도에 끊기면 무엇이 끊겼든 멈춘다.
// 차례를 바꿔 올라가는 판은 고른 파일이 모두 끝까지 돌아 통과한 판뿐이다. 앞차례가 없으면 몰이는 받은 차례 그대로 돈다(바탕과 같은 길).
// 시간장부: <git 공통 폴더>/synk-관련시험/이PC시간.json { 판: 1, 시험: { 경로: { 초?, 때?, 끊김초?, 끊김때?, 앞끊김? } } } — 이 저장소의
// 워크트리 모두가 같이 쓴다. 차례를 정하는 참고일 뿐이라 못 읽거나 못 써도 몰이와 판정은 그대로 간다(못 읽으면 차례를 바꾸지 않는다).
const 시간판 = 1, 시간보관ms = 30 * 24 * 3600e3, 시간최대 = 5000;
const 경로키 = (p) => (typeof p === 'string' ? p.replace(/\\/g, '/') : '');
const 표인가 = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const 초인가 = (x) => Number.isFinite(x) && x >= 0;
const 살았나 = (때, 지금ms) => { const t = Date.parse(때); return Number.isFinite(t) && 지금ms - t <= 시간보관ms; };
/** 앞 묶음 크기 — 양의 안전한 정수가 아니면 0(앞 묶음 없음) */
const 앞경계 = (앞수) => (Number.isSafeInteger(앞수) && 앞수 > 0 ? 앞수 : 0);

/** 장부 줄 하나에서 살아 있는 칸만 남긴다 → { 초?, 때?, 끊김초?, 끊김때?, 앞끊김? } | null.
 *  초 · 때는 파일 전체를 끝까지 돈 판의 시간이고, 끊김초 · 끊김때는 한도에 끊긴 판이 그때까지 돈 시간(적어도 그만큼 걸린다)이며, 앞끊김은 그 끊긴 판이
 *  이 PC 몫의 앞 묶음이었다는 표시다. 두 칸은 따로 30일이 지나면 없는 것으로 본다. */
function 줄다듬기(v, 지금ms) {
  if (!표인가(v)) return null;
  const 끝 = 초인가(v.초) && 살았나(v.때, 지금ms) ? { 초: v.초, 때: v.때 } : {};
  const 끊 = 초인가(v.끊김초) && 살았나(v.끊김때, 지금ms) ? { 끊김초: v.끊김초, 끊김때: v.끊김때, ...(v.앞끊김 === true ? { 앞끊김: true } : {}) } : {};
  const 줄 = { ...끝, ...끊 };
  return Object.keys(줄).length ? 줄 : null;
}
const 표다듬기 = (시험표, 지금ms) => Object.fromEntries(Object.entries(시험표).flatMap(([키, v]) => {
  const 줄 = 줄다듬기(v, 지금ms);
  return 줄 ? [[키, 줄]] : [];
}));

/** 시간장부를 읽는다 → { 경로: 살아 있는 칸만 남긴 줄 }. 없거나 못 읽거나 판이 다르면 빈 표(차례를 바꾸지 않는다). */
function 시간읽기(자리, 지금ms = Date.now()) {
  if (typeof 자리 !== 'string' || !자리) return {};
  try {
    const 값 = JSON.parse(fs.readFileSync(자리, 'utf8'));
    return 표인가(값) && 값.판 === 시간판 && 표인가(값.시험) ? 표다듬기(값.시험, 지금ms) : {};
  } catch { return {}; }
}

/** 몰이가 쓰는 동시 수 — 일의 동시 수를 그 PC의 상한까지만. 몰기와 차례정하기가 같은 셈을 쓴다. */
const 몰이동시 = (일, env = process.env, platform = process.platform) => Math.min(로컬상한(env, platform), Math.max(1, Math.floor(일.동시) || 1));

/** 먼저 하나씩 혼자 도는 번호(선행)와 나머지(일반, 받은 차례). Windows에서 동시에 둘 넘게 띄울 때 저장 · 기억 검사와 사본 전환 검사는 같은 묶음의
 *  다른 시험과 디스크를 다투지 않게 먼저 혼자 돈다(일의 선행함께면 먼저 띄우되 혼자는 아니다). 몰기와 차례정하기가 같은 가르기를 쓴다. */
function 선행가르기(일, 동시, platform = process.platform) {
  const 선행 = [], 일반 = [];
  const 단독 = platform === 'win32' && 동시 > 1 ? new Set([
    'tests/cortex-wave3c-wal-and-memory.test.mjs',
    'tests/cortex-wave8b-warmpool.test.mjs',
  ].map(file => path.win32.resolve(file).toLowerCase())) : null;
  for (let i = 0; i < 일.시험.length; i++) {
    if (단독?.has(path.win32.resolve(일.시험[i]).toLowerCase())) 선행.push(i);
    else 일반.push(i);
  }
  return { 선행, 일반 };
}

/** 이 판에서 선행을 혼자 두지 않고 나머지와 함께 띄울까(12-19) — 부모(관련시험.js)가 자리를 얻고 일 파일을 쓰기 바로 앞에 한 번 부른다.
 *  선행을 혼자 돌리는 까닭은 시간을 바르게 재려는 것뿐인데, 이 PC가 이미 바쁘면 두 시험은 시간 목표를 판정하지 않고 건너뛴다(tests/_부하판정.cjs).
 *  그때는 혼자 돌려도 얻는 것 없이 나머지가 그만큼 늦게 시작한다 — 12-19 낮 다른 회차에서 저장 · 기억 검사가 혼자 450초를 도는 동안 49개가 기다렸고,
 *  시간을 재는 시험 다섯은 CPU 100%로 모두 건너뛰었다. 선행은 그대로 맨 먼저 띄우고 앞 묶음의 차례도 똑같이 정하므로(차례정하기는 이것을 보지
 *  않는다), 혼자 돌릴 때보다 늦게 시작하는 파일이 없고 멈춤 규칙도 같다.
 *  잣대는 두 시험과 같은 loaded다. 세 번 이어 재어 모두 바쁠 때만 참이다 — 잠깐 튄 부하로 한가한 PC의 시간 재기를 놓치지 않게. 선행이 없거나 못 재면
 *  거짓이다(지금처럼 혼자 먼저). 재기: 부하를 한 번 재는 함수(기본 machineLoad, 1초) — 시험이 한가함과 바쁨을 고정할 때만 바꾼다. */
function 선행함께할까(일, { env = process.env, platform = process.platform, 재기 } = {}) {
  if (!선행가르기(일, 몰이동시(일, env, platform), platform).선행.length) return false;
  try {
    const { machineLoad, loaded } = require('../../tests/_부하판정.cjs');
    for (let 번째 = 0; 번째 < 3; 번째++) if (!loaded((재기 || machineLoad)())) return false;
    return true;
  } catch { return false; }
}

/** 몰이처럼 빈자리마다 다음 번호를 바로 띄운다고 볼 때 번호들 가운데 마지막이 끝나는 초. 모든 자리는 시작초(선행이 다 끝난 때)에 빈다. */
function 흉내끝(번호들, 초, 동시, 시작초 = 0) {
  const 자리 = new Array(Math.max(1, Math.floor(동시) || 1)).fill(시작초);
  let 끝 = 시작초;
  for (const i of 번호들) {
    let k = 0;
    for (let j = 1; j < 자리.length; j++) if (자리[j] < 자리[k]) k = j;
    자리[k] += 초(i);
    if (자리[k] > 끝) 끝 = 자리[k];
  }
  return 끝;
}

/** 이 PC 판의 앞 묶음을 다시 세울지와 그 차례(12-19, Fable 설계 검토) → { 앞차례: [번호], 까닭: '앞끊김' | '흉내', 받은끝초, 바꾼끝초 } | null(받은 차례).
 *  한도가 있고 앞 묶음(선행을 뺀 번호 < 앞수)이 둘 넘고 서버 판(크기순)이 아닐 때, 둘 가운데 하나면 다시 세운다.
 *  ① 앞 묶음에서 이번에 파일 전체로 도는 파일의 장부 줄에 살아 있는 앞끊김이 있다(지난번 이 PC 몫의 앞 묶음에서 돌다 한도에 끊겼다).
 *  ② 받은 차례를 몰이처럼 흉내 내면(선행은 하나씩 먼저, 그다음 동시 수만큼 빈자리 채우기) 앞 묶음의 마지막 파일이 한도 뒤에 끝난다. 흉내의 초는 이 PC에서
 *     끝까지 잰 초, 없으면 끊긴 초이고, 줄이 없거나 좁혀 도는 판은 0초다 — 짧게 보는 쪽이라 모르면 받은 차례를 지킨다. 서버 초는 리눅스에서 윈도우
 *     시험을 건너뛰어 뜻이 다르니 쓰지 않는다. ②로만 걸렸는데 세운 차례의 흉내가 더 일찍 끝나지 않으면 받은 차례 그대로다(긴 것부터가 늘 빠르지는 않다).
 *  세우는 차례: 앞끊김 파일(끊긴 초가 긴 것부터) → 이 PC 초도 서버 초도 없는 파일(받은 차례) → 이 PC 초, 없으면 서버 초와 끊긴 초 가운데 긴 쪽이 긴 것부터 → 좁혀 도는 판
 *  (받은 차례). 같으면 받은 차례다. 세운 차례가 받은 차례와 같으면 null이다. 뒤 묶음과 선행은 손대지 않는다.
 *  선행함께인 판도 선행을 하나씩 먼저 돌린다고 보고 똑같이 정한다. 함께 띄운다고 흉내를 짧게 잡으면 차례를 안 바꾸게 되는 판이 생기고, 그 판은 끊겨도
 *  멈추지 않아 바꿨으면 한도 안에 잡았을 뒤 묶음의 실패가 주의로 넘어간다(12-19 아스트라 함께 GA1). */
function 차례정하기(일, 시간표, { env = process.env, platform = process.platform } = {}) {
  const 앞수 = 앞경계(일 && 일.앞수);
  if (!앞수 || !(일.한도ms > 0) || 일.크기순 || !Array.isArray(일.시험) || !표인가(시간표)) return null;
  const 동시 = 몰이동시(일, env, platform), { 선행, 일반 } = 선행가르기(일, 동시, platform);
  const 앞들 = 일반.filter((i) => i < 앞수);
  if (앞들.length < 2) return null;
  const 좁힘 = (i) => Boolean(일.무늬?.[i] || 일.빼고?.[i]);
  const 줄 = (i) => { const 키 = 경로키(일.시험[i]); return Object.hasOwn(시간표, 키) && 표인가(시간표[키]) ? 시간표[키] : {}; };
  const 흉내초 = (i) => { if (좁힘(i)) return 0; const v = 초인가(줄(i).초) ? 줄(i).초 : 줄(i).끊김초; return 초인가(v) ? v : 0; };
  const 시작초 = 선행.reduce((합, i) => 합 + 흉내초(i), 0), 한도초 = 일.한도ms / 1000;
  const 받은끝초 = 흉내끝(앞들, 흉내초, 동시, 시작초);
  const 앞끊긴 = 앞들.some((i) => !좁힘(i) && 줄(i).앞끊김 === true && 초인가(줄(i).끊김초));
  if (!앞끊긴 && !(받은끝초 > 한도초)) return null;
  const 서버 = (i) => { const v = 표인가(일.서버초) && Object.hasOwn(일.서버초, String(i)) ? 일.서버초[i] : null; return 초인가(v) ? v : null; };
  const 자리매김 = (i) => {
    if (좁힘(i)) return { 칸: 3, 값: 0 };
    if (줄(i).앞끊김 === true && 초인가(줄(i).끊김초)) return { 칸: 0, 값: 줄(i).끊김초 };
    // 끝까지 잰 초가 없으면 서버 초다 — 이 PC에서 그보다 오래 돌다 끊긴 적이 있으면 적어도 그만큼으로 본다(흉내초와 같은 바닥, 카본 A2)
    const 예상 = 초인가(줄(i).초) ? 줄(i).초 : 서버(i) === null ? null : Math.max(서버(i), 흉내초(i));
    return 예상 === null ? { 칸: 1, 값: 0 } : { 칸: 2, 값: 예상 };
  };
  const 앞차례 = 앞들.map((i, 차례) => ({ i, 차례, ...자리매김(i) }))
    .sort((a, b) => a.칸 - b.칸 || b.값 - a.값 || a.차례 - b.차례).map((x) => x.i);
  if (앞차례.every((i, k) => i === 앞들[k])) return null;
  const 바꾼끝초 = 흉내끝(앞차례, 흉내초, 동시, 시작초);
  if (!앞끊긴 && !(바꾼끝초 < 받은끝초)) return null;
  return { 앞차례, 까닭: 앞끊긴 ? '앞끊김' : '흉내', 받은끝초, 바꾼끝초 };
}

/** 일 파일의 앞차례를 쓴 일반 차례 — 앞차례가 일반 가운데 앞 묶음 번호를 꼭 한 번씩 담았을 때만 [앞차례, 뒤 묶음(받은 차례)]이고, 아니면 null(받은 차례). */
function 앞차례쓰기(일, 일반) {
  const 앞수 = 앞경계(일.앞수), 받은 = 일.앞차례;
  if (!앞수 || !Array.isArray(받은)) return null;
  const 남은 = new Set(일반.filter((i) => i < 앞수));
  if (받은.length !== 남은.size) return null;
  for (const i of 받은) if (!남은.delete(i)) return null;
  return [...받은, ...일반.filter((i) => i >= 앞수)];
}

/** 시간남기기가 합칠 바탕 — 장부가 없으면 빈 표다. 판이 다른 장부이거나 지금 읽지 못하면(잠깐 막힘, 폴더 따위) null이라 쓰지 않는다 — 다른 판의
 *  장부나 잠깐 못 읽은 장부를 이번 판의 줄만으로 덮어 다른 워크트리가 쌓은 시간을 지우지 않게(GPT GA2). 끝까지 읽었는데 JSON이 깨졌거나 판 칸이 없거나
 *  시험 칸이 표가 아니면 이미 잃은 장부라 빈 표에서 다시 쌓는다(그대로 두면 장부가 영영 서지 않는다). */
function 합칠바탕(자리) {
  let 글;
  try { 글 = fs.readFileSync(자리, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? {} : null; }
  let 값;
  try { 값 = JSON.parse(글); } catch { return {}; }
  if (!표인가(값) || !Object.hasOwn(값, '판')) return {};
  if (값.판 !== 시간판) return null;
  return 표인가(값.시험) ? { ...값.시험 } : {};
}

/** 이 판에서 잰 시간을 시간장부에 더한다 — 잰: Map 번호 → { ms, 끊김?, 앞? }. 다른 몰이가 그사이 쓴 줄을 지우지 않게 쓰기 바로 앞에 다시 읽어
 *  합치고(합칠바탕), 임시 파일을 옮겨 쓴다. 끝까지 돈 파일은 초 · 때를 새로 쓰고 끊김 칸(앞끊김까지)을 지운다. 한도에 끊긴 파일은 초 · 때를 그대로
 *  두고 끊김초(살아 있는 끊김초와 이번에 돈 초 가운데 긴 쪽) · 끊김때를 늘 쓰며, 이번 판이 이 PC 몫의 앞 묶음이었으면(앞) 앞끊김을 단다. 뒤 묶음이나
 *  일꾼 없는 판에서 끊긴 것은 앞끊김을 새로 달지 않고 있던 것은 그대로 둔다 — 늦게 띄워져 끊긴 것은 앞 묶음을 못 끝낸다는 증거가 아니다. 끊긴 시간이
 *  적힌 시간보다 짧아도 흔적을 남겨 다시 올릴 때 같은 자리에서 또 끊기지 않게 한다(Fable 설계 검토). 30일 지난 칸은 치운다. 썼으면 참, 못 썼으면
 *  거짓이다(던지지 않는다). 옮기기는 시험이 막힌 옮기기를 흉내 내는 자리다. */
function 시간남기기(자리, 시험, 잰, 지금ms = Date.now(), { 옮기기 = fs.renameSync } = {}) {
  if (typeof 자리 !== 'string' || !자리 || !(잰 instanceof Map) || !잰.size) return false;
  let 임시 = null;
  try {
    const 바탕 = 합칠바탕(자리), 때 = new Date(지금ms).toISOString();
    if (!바탕) return false;
    const 표 = 표다듬기(바탕, 지금ms);
    for (const [번호, 값] of 잰) {
      const 키 = 경로키(시험[번호]), ms = 값 && 값.ms;
      if (!키 || !초인가(ms)) continue;
      const 초 = Math.round(ms / 100) / 10, 전 = Object.hasOwn(표, 키) ? 표[키] : {};
      if (!값.끊김) { 표[키] = { 초, 때 }; continue; }
      표[키] = { ...(초인가(전.초) ? { 초: 전.초, 때: 전.때 } : {}), 끊김초: Math.max(초인가(전.끊김초) ? 전.끊김초 : 0, 초), 끊김때: 때,
        ...(값.앞 || 전.앞끊김 === true ? { 앞끊김: true } : {}) };
    }
    const 마지막 = (v) => Math.max(Date.parse(v.때) || 0, Date.parse(v.끊김때) || 0);
    const 남길 = Object.entries(표).sort((a, b) => 마지막(b[1]) - 마지막(a[1])).slice(0, 시간최대)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    fs.mkdirSync(path.dirname(자리), { recursive: true });
    임시 = `${자리}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(임시, JSON.stringify({ 판: 시간판, 시험: Object.fromEntries(남길) }));
    // Windows에서는 다른 몰이가 막 읽는 중이면 옮기기가 잠깐 막힌다 — 짧게 두 번 더 해 본다
    for (let 번째 = 0; ; 번째++) {
      try { 옮기기(임시, 자리); break; } catch (e) {
        if (번째 >= 2) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
    }
    임시 = null;
    return true;
  } catch { return false; } finally {
    if (임시) { try { fs.rmSync(임시, { force: true }); } catch { /* 임시 파일만 남는다 */ } }
  }
}

const 탭자리 = (일, 번호) => path.join(일.폴더, `${번호}.tap`);
/** 찾는 판의 훅 지켜봄 기록 자리(시험이 작업 폴더를 옮겨도 같은 곳이게 절대 경로 — 카본 A4)와 그 preload */
const 훅자리 = (일, 번호) => path.resolve(일.폴더, `${번호}.훅`);
const 훅지켜봄 = path.join(__dirname, '훅지켜봄.cjs');
/** 번호째 시험 파일을 돌리는 실행기 인자 — TAP은 <폴더>/<번호>.tap에 쓴다. 무늬를 주면 그 이름의 시험만, 뺄을 주면 그 무늬에 걸리는 시험을 빼고 돈다. */
function 자식명령(일, 번호, 무늬 = [], 뺄 = []) {
  return [...일.고정, ...무늬.map((x) => `--test-name-pattern=${x}`), ...뺄.map((x) => `--test-skip-pattern=${x}`),
    `--test-reporter-destination=${탭자리(일, 번호)}`, 일.시험[번호]];
}
/** 좁혀 돈 판이 바라던 대로 끝났나. 이름 돌기는 그 이름이 모두 끝까지 돈 것으로 TAP에 나왔고(맞는 시험이 없어도 종료 0에 「통과 1건」이 나온다)
 *  다시 건너뛰거나 할 일로 남은 시험이 없다. 찾는 판 뒤의 이름 돌기(숨은봄)는 그 이름의 시험 말고 다른 시험도 나오지 않았다(이름판밖). 찾는 판(빼고)은
 *  시험이 하나도 나오지 않았다 — 뺄 무늬와 볼 이름을 다 뺐으니 나온 시험은 서버 TAP에 흔적이 없던 시험이다. 시험이 모두 빠지면 Node가 파일 이름으로
 *  적는 통과 한 줄은 세지 않는다. 찾는 판은 훅 지켜봄 기록이 「실림」과 「끝 0」뿐이고 둘의 수가 같아야 한다 — 훅이 걸렸거나 끝을 못 남겼거나 기록을
 *  못 읽으면 거짓이다. */
function 좁혀다봤나(일, 번호, 무늬, 빼고, 숨은봄 = false) {
  try {
    const { 못나온무늬, 볼것밖, 다돈판, 이름판밖 } = require('./서버못본시험.cjs');
    const 글 = fs.readFileSync(탭자리(일, 번호), 'utf8');
    if (!빼고) return !못나온무늬(무늬, 글).length && 다돈판(글) && !(숨은봄 && 이름판밖(무늬, 글));
    const 줄들 = fs.readFileSync(훅자리(일, 번호), 'utf8').split('\n').filter(Boolean);
    const 실림 = 줄들.filter((줄) => 줄 === '실림').length;
    return !볼것밖([], 글, 일.시험[번호]) && 실림 > 0 && 줄들.length === 실림 * 2 && 줄들.every((줄) => 줄 === '실림' || 줄 === '끝 0');
  } catch { return false; }
}

/** 일을 끝까지(또는 한도까지) 몬다. 장부를 다 쓰면 풀린다. */
function 몰기(일, { 띄우기 = spawn, 끝기다림ms = 3000, platform = process.platform } = {}) {
  const 장부 = path.join(일.폴더, '장부.jsonl');
  const 적기 = (값) => fs.appendFileSync(장부, `${JSON.stringify(값)}\n`);
  const 수 = 일.시험.length, 동시 = 몰이동시(일, process.env, platform);
  // Windows의 저장·프로세스 기동·사본 전환 시간 측정은 같은 묶음의 다른 시험과 디스크를 다투지 않게 한다(선행가르기).
  // 순서만 바꾼다. TAP 경로와 장부, 한도와 종료 판정은 원래 번호를 그대로 쓴다. 부모가 선행함께를 실은 판은 먼저 띄우기만 하고 혼자 두지 않는다.
  const { 선행, 일반 } = 선행가르기(일, 동시, platform);
  // 크기순(일꾼 서버의 일.json): 큰 시험 파일부터 띄운다. 오래 걸리는 파일이 이름 차례로 맨 뒤에 몰리면 판 전체가 그만큼 늘어진다 —
  // 실제 push 83건을 서버 시간으로 채워 보면 열에 아홉째 판이 469초에서 358초가 된다(12-15).
  // 이 PC는 받은 차례(이PC몫이 정한 묶음, 꼭 볼 것부터)로 돈다. 부모가 앞차례를 실은 판만 앞 묶음을 그 차례로 띄운다(12-19, 앞차례쓰기).
  if (일.크기순) {
    const 크기 = new Map(일반.map((i) => { try { return [i, fs.statSync(일.시험[i]).size]; } catch { return [i, 0]; } }));
    일반.sort((a, b) => 크기.get(b) - 크기.get(a) || a - b);
  } else {
    const 바꾼 = 앞차례쓰기(일, 일반);
    if (바꾼) 일반.splice(0, 일반.length, ...바꾼);
  }
  const 순서 = 선행.concat(일반);
  const 도는 = new Map();
  // 파일 전체로 도는 번호 → 띄운 때(ms), 이 판에서 잰 시간(번호 → { ms, 끊김? }) — 시간장부에 남긴다(12-19)
  const 띄운때 = new Map(), 잰 = new Map();
  let 다음 = 0, 끊김 = false, 마침 = false, 한도시계 = null, 끝시계 = null;
  적기({ 몰이판: 1, 수 });
  // 서버 등에서 몰이만 직접 부른 경우에도 같은 격리를 적용한다. 부모가 준 경로는 정리하지 않는다.
  const env = { ...process.env };
  const 임시통계 = !env.SYNK_CORTEX_TELEMETRY_DIR && path.resolve(일.폴더, 'wal-telemetry');
  if (임시통계) {
    fs.mkdirSync(임시통계, { recursive: true, mode: 0o700 });
    env.SYNK_CORTEX_TELEMETRY_DIR = 임시통계;
  }
  return new Promise((풀기) => {
    const 마치기 = () => {
      if (마침) return;
      마침 = true;
      clearTimeout(한도시계); clearTimeout(끝시계);
      적기({ 끝: true });
      // 장부를 다 쓴 뒤에 남긴다 — 시간장부를 못 써도 장부와 판정은 그대로다
      if (일.시간장부) { try { 시간남기기(일.시간장부, 일.시험, 잰); } catch { /* 다음 판이 다시 잰다 */ } }
      풀기();
    };
    const 끝보기 = () => { if (!도는.size && (끊김 || 다음 >= 수)) 마치기(); };
    // 무늬: 그 이름만 돈다 · 빼고: { 뺄, 볼 } 둘 다 빼고 돌아 숨은 시험을 찾는다. 둘 다 없으면 파일 전체다. 숨은봄: 찾는 판 뒤의 이름 돌기다.
    const 돌기 = (번호, 무늬, 빼고, 숨은봄 = false) => {
      if (빼고 && !빼고.뺄) { 무늬 = undefined; 빼고 = undefined; } // 빈 뺄 무늬는 모든 이름에 맞는다 — 파일 전체(카본 A2)
      const 좁힘 = Boolean(무늬 || 빼고), 볼이름 = 빼고 ? 빼고.볼 || [] : [];
      let 자식;
      try {
        const 인자 = 자식명령(일, 번호, 무늬, 빼고 ? [빼고.뺄, ...볼이름] : []), 띄울것 = { stdio: 'ignore', windowsHide: true, env };
        if (빼고) {
          // 찾는 판은 훅 지켜봄을 싣는다. 앞 기록을 먼저 지우고, 그 파일을 도는 자식만 적게 파일 자리를 함께 준다
          fs.rmSync(훅자리(일, 번호), { force: true });
          자식 = 띄우기(process.execPath, [`--require=${훅지켜봄}`, ...인자],
            { ...띄울것, env: { ...env, SYNK_HOOK_WATCH: 훅자리(일, 번호), SYNK_HOOK_WATCH_FILE: path.resolve(일.시험[번호]) } });
        } else 자식 = 띄우기(process.execPath, 인자, 띄울것);
      } catch (e) {
        if (좁힘) 돌기(번호); // 무늬가 든 명령줄을 띄우지 못하면(ENAMETOOLONG 따위) 파일 전체를 돈다(GPT GA4)
        else 적기({ 번호, 오류: e.code || e.message });
        return;
      }
      도는.set(번호, 자식);
      // 파일 전체 판만 잰다 — 이름으로 좁힌 판이나 찾는 판의 시간은 그 파일의 무게가 아니다
      if (!좁힘) 띄운때.set(번호, performance.now());
      let 닫힘 = false;
      const 닫기 = (줄) => {
        if (닫힘) return;
        닫힘 = true;
        도는.delete(번호);
        const 띄운 = 띄운때.get(번호);
        띄운때.delete(번호);
        // 통과로 끝난 판만 끝까지 돈 시간이다(신호 · 띄우기 오류 · 깨진 판은 아니다 — 불러오다 곧바로 깨진 판이 지난번 시간과 앞끊김을 지우지 않게,
        // 카본 A1). 끊긴 뒤의 끝은 한도시계가 이미 끊김으로 쟀다.
        if (!끊김 && 띄운 !== undefined && 줄.종료 === 0 && !줄.신호) 잰.set(번호, { ms: performance.now() - 띄운 });
        if (좁힘 && !끊김) {
          const 됨 = 줄.종료 === 0 && !줄.신호 && 좁혀다봤나(일, 번호, 무늬, 빼고, 숨은봄);
          // 찾는 판만으로 끝나면 돈 시험이 없다 — 확인한 시험 결과로 세지 않게 표시한다(GPT GB1)
          if (됨 && !볼이름.length) 적기({ 번호, ...줄, 이름만: true, ...(빼고 ? { 찾기만: true } : {}) });
          else {
            // 판정은 다음 판의 결과다. 앞 판의 TAP을 먼저 지운다 — 다음 판이 끊기거나 못 뜨면 그 TAP이 다음 판의 결과로 읽힌다(카본 A4)
            try { fs.rmSync(탭자리(일, 번호), { force: true }); } catch { /* 다음 판이 같은 자리를 새로 쓴다 */ }
            // 찾는 판에 숨은 시험이 없었으면 서버가 건너뛴 이름은 이름 돌기로 판정한다(12-16 R1과 같은 판). 그 판에 다른 시험이 함께 나오면 파일 전체다.
            if (됨) 돌기(번호, 볼이름, undefined, true);
            else 돌기(번호);
          }
        } else if (!끊김) 적기({ 번호, ...줄 });
        채우기();
        끝보기();
      };
      자식.on('error', (e) => 닫기({ 오류: e.code || e.message }));
      자식.on('close', (status, signal) => 닫기({ 종료: status, 신호: signal }));
    };
    const 채우기 = () => {
      while (!끊김 && 도는.size < 동시 && 다음 < 수) {
        if (일.선행함께 !== true && 도는.size && 다음 <= 선행.length) return; // 마지막 선행 시험이 닫혀야 일반 시험을 채운다.
        const 번호 = 순서[다음++];
        적기({ 번호, 시작: true });
        돌기(번호, 일.무늬?.[번호], 일.빼고?.[번호]);
      }
    };
    if (일.한도ms > 0) 한도시계 = setTimeout(() => {
      끊김 = true;
      // 돌던 파일 전체 판은 적어도 지금까지 돈 만큼 걸린다 — 끊김 칸에 남기고, 이 PC 몫의 앞 묶음이었으면 앞끊김을 단다(다음 판의 차례정하기가 본다)
      const 지금 = performance.now(), 앞수 = 앞경계(일.앞수);
      for (const [번호, 띄운] of 띄운때) 잰.set(번호, { ms: 지금 - 띄운, 끊김: true, ...(번호 < 앞수 ? { 앞: true } : {}) });
      적기({ 끊김: true });
      for (const 자식 of 도는.values()) { try { 자식.kill('SIGKILL'); } catch { /* 이미 끝났다 */ } }
      끝시계 = setTimeout(마치기, 끝기다림ms); // 실행기가 다 닫히거나 기다림이 지나면 끝낸다
      끝보기();
    }, 일.한도ms);
    채우기();
    끝보기();
  }).finally(() => {
    if (임시통계) {
      try { fs.rmSync(임시통계, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
      catch { /* 임시 폴더 정리 실패가 몰기 완료 결과를 덮어쓰지 않는다 */ }
    }
  });
}

if (require.main === module) {
  const 일 = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  몰기(일).then(() => process.exit(0), (e) => { console.error(e && e.stack || e); process.exit(2); });
}

module.exports = { 자식명령, 몰기, 로컬상한, 로컬인자, 선행함께할까, 차례정하기, 흉내끝, 시간읽기, 시간남기기 };
