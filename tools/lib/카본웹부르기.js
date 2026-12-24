'use strict';
/**
 * 카본 웹 부르기 — 화면 · 백엔드 검수를 Gemini Ultra 웹 「카본」(사고 수준 가장 높은 단계) 여덟 줄로 보낸다(12-17 g unmet23 · h unmet29를 더했다).
 *
 * 2026-12-16 유호님 「우리 제미나이 울트라 계정 6개인데 하나도 활용을 못하고있어. agy에 남겨야하는거 제외하고 일단 둘 다 옮겨줘」,
 * 같은 날 「백엔드 검수도 웹으로 옮기고 c줄 키고」. 그날 오전 카본 검수는 하루 270~420번이 agy(Antigravity CLI) 계정 몫으로만 나갔고,
 * 웹 카본 여섯 줄은 하루 18건만 받았다. 웹 몫은 계정마다 따로이고 agy 몫과 다른 주머니다(docs/AI_계정과_크레딧.md 「Gemini 웹(앱) 여덟 줄」).
 *
 * 무엇을 웹으로 보내나(통로고르기):
 *   - 화면 검수(후 캡처 그림을 4장까지 붙인다)와 백엔드 검수(검수묶음 카본)는 웹이 먼저다.
 *   - 영상 직시청 · 맞대결(영상직시청관문.mjs carbonWatchFiles)도 웹이 먼저다(12-16 오후 유호님 「권리 동의 창 뜨면 동의하도록 해서 웹으로 해」).
 *     웹에 영상을 붙이면 「동영상 제작에 관한 알림 · 동의」 창이 계정마다 되풀이해 뜨므로(12-16 a · c 줄, 11-15 a · b 줄) 영상 작업에는
 *     그 허락 원문(아르곤웹.js 기본영상동의허락)을 실어 페이지가 그 창의 「동의」만 누르게 한다. 맞대결의 업계 최상급 레퍼런스도 같다
 *     (같은 날 「래퍼런스 분석만하는거니까 이것도 카본으로 보내」).
 *     웹은 그림과 소리를 한꺼번에 물으면 소리를 못 받았다고 답한 적이 있어(11-05 · 11-15) 답에 소리를 받은 방식과 들은 증거를 함께 받고,
 *     직접 듣지 못했다는 답은 버리고 agy로 넘긴다(직시청웹부르기).
 *   - 글만 주고받는 PC 예약(주간 AI 레이더 · 오픈소스 조사 · 오리진 원천 수집 · 티스토리 주간 검사 · 콜드메일 초안 · 영업 메일 다시 쓰기)도
 *     웹이 먼저다(종류 「글」, 12-16 「이것도 전부 옮겨」). 자유 글 답은 받을꼴 「글」로 받는다.
 *   - 서버 예약 조사(리눅스, 브라우저 없음) · 카본이 파일을 직접 고치는 일 · 30분마다 숨어 도는 문의 답장 말 검사는 이 길을 쓰지 않는다.
 *   - SYNK_CARBON_ROUTE=agy면 모두 agy로 돌린다(웹 줄이 모두 막힌 날의 손 스위치).
 *   - 2027-01-03까지 검수(화면 · 백엔드 · 영상 직시청 · 현지어 대조 · 문항 검수 · 맹검)는 웹이 아니라 agy가 먼저 받는다 — 12-24 유호님 「너무 속도가 느리다.
 *     웹으로 하지말고 1월 3일까지는 agy검수 필요할때는 전부 cli 나 터미널로 빠르게 진행해」. 1월 4일 0시(서울)부터는 고치지 않아도 위 규칙으로 돌아온다.
 *     검수가 아닌 글(콜드메일 초안 · 조사 · 오리진 태스크)은 그동안에도 웹이 먼저다. 손으로 준 --통로 웹 · SYNK_CARBON_ROUTE=웹은 그대로 듣는다.
 * 웹이 막히면(못 보냄 두 번 · 제한 시간 · JSON이 아닌 답) 던진다 — 부르는 쪽이 한 번만 agy로 넘긴다.
 *
 * 보내는 법: tools/아르곤웹.js 보내기 <작업.json> --역할 카본검수(공용 차례 · 올리기 잠금 · 줄 쉼 · 계정 대조는 그쪽이 맡는다).
 *   의뢰 전문은 글 파일로 붙이고(웹 지시문은 4,300자 안), 답 꼴(JSON 스키마)도 글 파일로 붙인다. 답은 ```text 코드 블록 하나로 받는다
 *   (코드 블록 밖 마크다운은 화면에서 * · _ 를 먹어 JSON이 깨진다).
 * 같은 입력의 방(입력 해시)을 다시 쓴다 — 보내 놓고 답을 못 읽은 채 끝난 작업은 다음 부름이 다시 보내지 않고 읽는다(아르곤웹 보냄 표시).
 *   받은 답은 읽은 뒤 「답-<시각>.md」로 옮겨 다음 부름이 새로 묻게 한다.
 * AI 스튜디오 길(12-17, 곳 「스튜디오」): 같은 Ultra 계정의 Google AI Studio 놀이터 카본(사고 High · 출력 131,072)으로 보낸다(tools/아르곤스튜디오.js).
 *   Gemini 앱이 자주 놓친 100KB 넘는 검수 의뢰서를 6~9분에 받았다(스튜디오검수부르기 — 검수묶음 큰 백엔드 묶음이 먼저 쓴다). 글 자료만 받고(그림 · 영상 없음),
 *   지시 4,000자 한도가 없다. 임시 채팅이라 보낸 대화를 다시 읽을 길이 없어, 실행기가 줄을 바꿔 가며 세 번까지 보내고도 못 받으면 바로 던진다.
 *   무료 등급이라 프롬프트와 답이 검토 · 학습에 쓰일 수 있다 — 공개 저장소의 코드 · 문서 같은 공개 자료만 이 길로 보낸다.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const 웹모델 = 'gemini-4-carbon-web';
const 스튜디오모델 = 'gemini-4-carbon-studio'; // AI 스튜디오 놀이터 카본(사고 High — agy high와 같은 가장 높은 단계, 12-17)
const 지시한도 = 4000; // 아르곤웹 4,300자 − 작업 표식 · 여유
const 기본제한ms = 35 * 60_000;
// 폴더를 변수로 두는 까닭: 관련시험.js는 모듈에 적힌 __dirname 글자 경로를 따라가 시험을 고른다. 글자로 적었더니 이 모듈을 건너건너 부르는 시험 230여 개가
// 아르곤웹.js를 고칠 때마다 딸려 와(48 → 280개) push가 15분 한도에 막혔다(12-17). 그 시험들은 웹으로 나가지 않고(NODE_TEST_CONTEXT), 이 길은 아르곤웹.js를 바로 부르는 tests/카본웹부르기.test.js가 지킨다.
const 도구폴더 = path.dirname(__dirname);
const 아르곤웹경로 = path.join(도구폴더, '아르곤웹.js');
const 아르곤스튜디오경로 = path.join(도구폴더, '아르곤스튜디오.js');
const 스튜디오표시경로 = (out) => `${out}.스튜디오보냄.json`; // tools/아르곤스튜디오.js 보냄표시경로와 같다 — 실행을 누르기 직전에 쓰고 끝나면 지운다
const 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

/* 검수를 agy로 먼저 돌리는 기간의 끝(12-24 유호님 「1월 3일까지는」) — 이 시각부터 검수도 웹이 먼저인 옛 규칙이다 */
const 검수agy끝 = Date.parse('2027-01-04T00:00:00+09:00');

/* 그 기간인지를 볼 때의 지금(ms). SYNK_CARBON_NOW(날짜 · 시각 글)가 있으면 그 시각이다 — 넣어 준 env가 먼저, 없으면 이 프로세스의 환경. 시험(NODE_TEST_CONTEXT)
 * 안에서 둘 다 없으면 기간이 끝난 때로 본다 — 웹이 먼저인 규칙을 보는 시험이 이 두 주 동안에도 같은 답을 내게(제미나이역할.js 구독시계와 같은 꼴).
 * 실제 실행은 Date.now() */
function 검수시계(env = process.env) {
  for (const e of [env, process.env]) {
    const v = Date.parse(String(e.SYNK_CARBON_NOW || ''));
    if (Number.isFinite(v)) return v;
  }
  return env.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT ? 검수agy끝 : Date.now();
}

/** 손으로 고른 통로 — --통로(강제)가 먼저, 없으면 SYNK_CARBON_ROUTE. 고르지 않았으면 ''. 둘은 같은 뜻이다(검수묶음은 손으로 고른 웹을 줄 자리가 없어도 기다린다). */
function 손통로(강제 = null, env = process.env) {
  const 손 = String(강제 || '').trim().toLowerCase();
  if (손 && !['agy', '웹', 'web'].includes(손)) throw new Error(`--통로는 웹 · agy 가운데 하나(받음 ${강제})`);
  const 고른 = 손 || String(env.SYNK_CARBON_ROUTE || '').trim().toLowerCase();
  return 고른 === 'agy' ? 'agy' : 고른 === '웹' || 고른 === 'web' ? '웹' : '';
}

/** 웹으로 보낼까: 종류(화면 · 백엔드 · 영상 · 글)와 손 스위치(--통로 · SYNK_CARBON_ROUTE)로 정한다. 넷은 웹, 그 밖은 agy.
 *  검수(화면 · 백엔드 · 영상은 늘, 글은 부르는 쪽이 검수라고 준 것만)는 2027-01-03까지 agy다. */
function 통로고르기({ 종류 = '', 강제 = null, env = process.env, 검수 = ['화면', '백엔드', '영상'].includes(종류), 지금 = 검수시계(env) } = {}) {
  const 손 = 손통로(강제, env);
  if (손) return 손;
  if (!['화면', '백엔드', '영상', '글'].includes(종류)) return 'agy';
  return 검수 && Number(지금) < 검수agy끝 ? 'agy' : '웹';
}

/**
 * 지금 웹에 바로 설 수 있나(12-16, 12-17 줄로 바꿈) — 지금 비어 있는 gemini 줄 수에서 줄에 먼저 선 번호표 수를 빼 1 이상이면 웹.
 * 백엔드 묶음은 자리가 없으면 기다리지 않고 agy로 바로 보낸다 — 세션의 올리기가 늦지 않게. 화면 묶음은 그림을 보는 웹이 낫으니 기다린다(검수묶음 카본).
 * 12-16에는 ego 빈 자리(이 PC 동시 2, LoRA 학습 중 1 — tools/lib/ego차례.js)로 쟀다. 웹 한 건이 답을 기다리는 10~20분 내내 그 자리를 쥐어 줄 여섯보다
 * 자리 둘이 먼저 찼다. 12-17부터 아르곤웹.js가 탭을 열고 올리고 보내는 몇 분만 자리를 쥐고 답을 기다리는 동안은 돌려주므로, 이제는 줄이 먼저 찬다 —
 * 꺼지지도 쉬지도 않고 아무도 쥐지 않은 줄만 센다. 자리는 몇 분 안에 돌아오니 따지지 않는다. 줄을 읽지 못하면 옛 자리 셈으로, 그것도 못 읽으면 웹(옛길)으로 본다.
 * 자리 셈은 SYNK_EGO_WAIT_RELEASE=off(답 기다림에도 자리를 쥐는 옛길)일 때도 쓴다 — 그때는 자리 수와 빈 줄 수 가운데 적은 쪽이다.
 * 시험은 상태파일 · 큐폴더 · 상한 · pidAlive와 줄들([{ 줄, 꺼짐, 쥔이 }]) · 줄쉼(줄 → 쉼 기록 | null)을 넣는다.
 */
function 웹자리있나({ env = process.env, 지금 = Date.now(), 상태파일 = null, 큐폴더 = null, 상한 = null, pidAlive = null, 줄들 = null, 줄쉼 = null } = {}) {
  try {
    const ego = require('./ego차례.js');
    let 선표 = 0;
    const 큐 = 큐폴더 || path.join(path.dirname(env.SYNK_CHARYE_PY || path.join(os.homedir(), 'Documents', 'synk-vendor', '_공용차례', '차례.py')), 'gemini.queue');
    try {
      for (const f of fs.readdirSync(큐)) {
        if (!/^\d+_./.test(f)) continue;
        if (지금 - fs.statSync(path.join(큐, f)).mtimeMs < 5 * 60_000) 선표 += 1; // 5분 넘게 안 고친 번호표는 차례.py가 치우는 묵은 표
      }
    } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    const 빈줄 = 빈줄수({ 줄들, 줄쉼, 지금, env });
    const 기다림에도쥠 = /^(?:0|false|off|끔)$/i.test(String(env.SYNK_EGO_WAIT_RELEASE ?? '').trim());
    if (빈줄 != null && !기다림에도쥠) return 빈줄 - 선표 >= 1;
    if (상한 == null && ego.차례꺼짐(env)) return 빈줄 == null ? true : 빈줄 - 선표 >= 1;
    const 살아있나 = typeof pidAlive === 'function' ? pidAlive : ego.기본pidAlive;
    let 쥔 = 0;
    try {
      const j = JSON.parse(fs.readFileSync(상태파일 || path.join(ego.기본상태폴더(env), 'state.json'), 'utf8'));
      쥔 = (Array.isArray(j?.active) ? j.active : [])
        .filter((x) => x && 살아있나(Number(x.pid)) && !(지금 - Date.parse(x.startedAt) > 6 * 3_600_000)).length;
    } catch (e) { if (e?.code !== 'ENOENT') throw e; }
    const 자리 = (Number.isInteger(상한) && 상한 > 0 ? 상한 : ego.상한({ env })) - 쥔;
    return (빈줄 == null ? 자리 : Math.min(자리, 빈줄)) - 선표 >= 1;
  } catch { return true; }
}

/**
 * 지금 새 보내기를 받을 수 있는 gemini 줄 수 — 공용 차례의 줄 가운데 꺼지지 않고(.off) 아무도 쥐지 않았고 쉬지 않는(.쉼) 줄(12-17).
 * 줄들을 주지 않으면 tools/아르곤웹.js 줄들읽기(차례.py gemini 줄들, 1초 남짓)로 읽는다. 못 읽거나 줄이 하나도 없으면 null(모름).
 * 시험 맥락(NODE_TEST_CONTEXT)에서 줄들을 주지 않으면 실제 공용 차례를 읽지 않고 null이다.
 * 해지한 Ultra 구독이 끝난 계정의 줄은 끝나는 날 0시(서울)부터 세지 않는다(12-19 — 아르곤웹이 그 줄로 보내지 않는다, tools/lib/제미나이역할.js 구독끝).
 */
function 빈줄수({ 줄들 = null, 줄쉼 = null, 지금 = Date.now(), env = process.env } = {}) {
  try {
    if (!Array.isArray(줄들) && env && env.NODE_TEST_CONTEXT) return null;
    const 웹 = Array.isArray(줄들) && typeof 줄쉼 === 'function' ? null : require(아르곤웹경로);
    const 목록 = Array.isArray(줄들) ? 줄들 : 웹.줄들읽기();
    if (!Array.isArray(목록) || !목록.length) return null;
    const 쉼 = typeof 줄쉼 === 'function' ? 줄쉼 : (줄) => 웹.줄쉼(줄, 지금);
    const { 구독끝남 } = require('./제미나이역할.js');
    return 목록.filter((l) => l && l.줄 && !l.꺼짐 && !l.쥔이 && !쉼(l.줄) && !구독끝남(l.계정)).length;
  } catch { return null; }
}

/**
 * Gemini 웹이 JSON 코드 블록을 「JSON · Tree · 코드」 나무 보기로 그리면(12-16 c 줄 77unmet, 3천 자 답 — 같은 날 b 줄의 짧은 답은 보통 코드 블록),
 * 화면 글은 「Copy path / 키 / : / 값」 네 줄이 이어지고 닫는 괄호가 없다. 답꼴(JSON 스키마)로 키마다 어느 그릇에 드는지 가려 다시 짓는다:
 * 배열은 다음 번호만, 스키마 properties가 있는 객체는 그 안의 아직 없는 키만 받고, 못 받으면 바깥 그릇으로 올라간다. 못 지으면 null.
 */
function 나무JSON읽기(글, 스키마 = null) {
  // 스키마 없이는 「다음 키가 안쪽 객체 것인지 바깥 것인지」를 가를 수 없다 — 틀린 그릇에 넣느니 읽지 않는다(그러면 agy로 간다)
  if (!스키마 || typeof 스키마 !== 'object') return null;
  const 줄들 = String(글 || '').split(/\r?\n/).map((l) => l.trim());
  const 다음 = (i) => { let k = i; while (k < 줄들.length && !줄들[k]) k += 1; return k; };
  let i = 줄들.findIndex((l, n) => (l === '{' || l === '[') && 줄들[다음(n + 1)] === 'Copy path');
  if (i < 0) return null;
  const 뿌리 = 줄들[i] === '{' ? {} : [];
  const 쌓임 = [{ 그릇: 뿌리, 스키마 }];
  const 가진키 = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const 받나 = (틀, k) => {
    if (Array.isArray(틀.그릇)) return /^\d+$/.test(k) && Number(k) === 틀.그릇.length;
    if (가진키(틀.그릇, k)) return false;
    const p = 틀.스키마 && 틀.스키마.properties;
    return p && typeof p === 'object' ? 가진키(p, k) : true;
  };
  const 아래스키마 = (틀, k) => {
    const s = 틀.스키마;
    if (!s) return null;
    const 아래 = Array.isArray(틀.그릇) ? s.items : (s.properties && s.properties[k]);
    return 아래 && typeof 아래 === 'object' ? 아래 : null;
  };
  i = 다음(i + 1);
  while (i < 줄들.length) {
    if (줄들[i] !== 'Copy path') break; // 나무가 끝났다(뒤에 붙은 글은 읽지 않는다)
    const 키줄 = 다음(i + 1), 쌍점 = 다음(키줄 + 1), 값줄 = 다음(쌍점 + 1);
    if (키줄 >= 줄들.length) break; // 끝에 홀로 남은 「Copy path」
    if (줄들[쌍점] !== ':' || 값줄 >= 줄들.length) return null;
    const 키 = 줄들[키줄];
    while (쌓임.length && !받나(쌓임[쌓임.length - 1], 키)) 쌓임.pop();
    if (!쌓임.length) return null;
    const 틀 = 쌓임[쌓임.length - 1];
    const 넣기 = (v) => { if (Array.isArray(틀.그릇)) 틀.그릇.push(v); else 틀.그릇[키] = v; };
    const 값글 = 줄들[값줄];
    let 끝 = 값줄;
    if (값글 === '{' || 값글 === '[') {
      const 새 = 값글 === '{' ? {} : [];
      const 아래 = 아래스키마(틀, 키);
      넣기(새);
      쌓임.push({ 그릇: 새, 스키마: 아래 });
    } else if (값글 === '{}' || 값글 === '[]') {
      넣기(값글 === '{}' ? {} : []);
    } else {
      // 글 값은 한 줄 JSON 문자열이 보통이다 — 줄바꿈이 든 글이 여러 줄로 보이면 풀릴 때까지 잇는다(다음 「Copy path」 앞까지)
      let 글값 = 값글, v, 풀림 = false;
      for (;;) {
        try { v = JSON.parse(글값); 풀림 = true; break; } catch { /* 더 잇는다 */ }
        if (!글값.startsWith('"') || 끝 + 1 >= 줄들.length || 줄들[끝 + 1] === 'Copy path') break;
        끝 += 1;
        글값 += `\n${줄들[끝]}`;
      }
      if (!풀림) return null;
      넣기(v);
    }
    i = 다음(끝 + 1);
  }
  return 뿌리;
}

/** 웹 답 글에서 JSON 하나를 꺼낸다 — 코드 블록 우선, 없으면 첫 { ~ 마지막 }, 그래도 없으면 나무 보기 글(나무JSON읽기, 스키마가 있을 때만). 못 꺼내면 null. */
function JSON뽑기(글, 스키마 = null) {
  const t = String(글 || '');
  const 후보 = [];
  for (const m of t.matchAll(/```(?:json|JSON|text|txt)?[ \t]*\n([\s\S]*?)```/g)) 후보.push(m[1]);
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) 후보.push(t.slice(a, b + 1));
  // 코드 블록 머리 「JSON」 · 복사 단추 글이 앞에 붙어 읽힌 경우도 첫 { 부터 본다
  for (const c of [...후보]) { const i = c.indexOf('{'), j = c.lastIndexOf('}'); if (i > 0 && j > i) 후보.push(c.slice(i, j + 1)); }
  let 가장 = null;
  for (const c of 후보) {
    try {
      const v = JSON.parse(c.trim());
      if (v && typeof v === 'object' && (!가장 || c.length > 가장.길이)) 가장 = { 값: v, 길이: c.length };
    } catch { /* 다음 후보 */ }
  }
  return 가장 ? 가장.값 : 나무JSON읽기(t, 스키마);
}

/**
 * 자유 글 답(받을꼴 「글」)에서 본문만 꺼낸다. 저장된 답은 코드 블록을 울타리 없이 「언어 이름 줄 + 내용」으로 담는다
 * (12-16 답 파일: 「Gemini의 응답 / JSON / {…」). ``` 울타리가 있으면 가장 긴 블록 안만, 없으면 「Gemini의 응답」 머리와
 * 코드 블록 머리 줄(text · 텍스트 · 코드 · 복사 단추 글)을 떼고 돌려준다.
 */
function 글블록뽑기(글) {
  const t = String(글 || '').replace(/\r\n/g, '\n');
  const 울타리 = [...t.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]);
  if (울타리.length) return 울타리.sort((a, b) => b.length - a.length)[0].trim();
  const 줄 = t.split('\n');
  const 머리 = /^(?:text|txt|plain ?text|plaintext|텍스트|일반 텍스트|코드|code|copy|copy code|코드 복사|복사)$/i;
  while (줄.length && !줄[0].trim()) 줄.shift();
  if (/^Gemini의 응답$/.test((줄[0] || '').trim())) 줄.shift();
  while (줄.length && (!줄[0].trim() || 머리.test(줄[0].trim()))) 줄.shift();
  while (줄.length && (!줄[줄.length - 1].trim() || 머리.test(줄[줄.length - 1].trim()))) 줄.pop();
  return 줄.join('\n').trim();
}

function 방뿌리기본() { return path.join(os.tmpdir(), 'synk-carbonweb'); }

/**
 * tools/아르곤웹.js 보내기 한 번. 출력 꼬리를 돌려준다. 제한을 넘기면 끊는다.
 * 보냄 표시(표시파일)가 생기면 끊을 때를 「보낸뒤ms」 뒤로 늦춘다 — 생각 중인 대화의 창을 닫으면 대화가 저장되지 않아
 * 다음 번이 읽을 것이 없다(12-16 큰 묶음, [gemini 사진] 「생각 중까지 본 대화」). 보내기 전(줄 · 자리 기다림)에는 처음 제한대로 끊는다.
 */
function 아르곤웹돌리기({ 작업파일, 역할 = '카본검수', 제한ms = 기본제한ms, 알리기 = () => {}, 표시파일 = null, 보낸뒤ms = 0, 살핌ms = 5_000, 인자 = null, 곳 = '웹', 재검수시작 = 0 }) {
  return new Promise((resolve) => {
    // 곳 「스튜디오」면 tools/아르곤스튜디오.js(AI 스튜디오 놀이터)를 띄운다 — 같은 공용 차례 줄과 ego 자리를 쓴다
    const 도구 = 곳 === '스튜디오' ? 아르곤스튜디오경로 : 아르곤웹경로;
    const 자식 = spawn(process.execPath, 인자 || [도구, '보내기', 작업파일, '--역할', 역할], { // 인자: 시험이 가짜 아이를 띄울 때만
      cwd: path.join(__dirname, '..', '..'), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      // 여기까지 온 부름은 이미 웹으로 정해졌다 — 아이(아르곤웹.js 보내기)가 검수 역할을 보고 agy로 돌리지 않게 웹이라고 못박는다(12-24, 카본agy보내기.js)
      env: { ...process.env, SYNK_CARBON_ROUTE: '웹', SYNK_WEB_REVIEW_RETRY_SINCE: String(재검수시작) },
    });
    let 꼬리 = '';
    const 머리 = 곳 === '스튜디오' ? '카본 스튜디오' : '카본 웹';
    const 받기 = (b) => {
      const s = b.toString('utf8');
      꼬리 = (꼬리 + s).slice(-4000);
      for (const 줄 of s.split(/\r?\n/)) if (/보냄|받음|줄|쉼|막힘|실패|오류|차례/.test(줄) && 줄.trim()) 알리기(`${머리} · ${줄.trim().slice(0, 200)}`);
    };
    자식.stdout.on('data', 받기);
    자식.stderr.on('data', 받기);
    const 끊 = () => { try { 자식.kill(); } catch { /* 이미 끝남 */ } };
    const 시작 = Date.now();
    let 끊기 = setTimeout(끊, 제한ms);
    const 살핌 = 표시파일 && 보낸뒤ms > 0 ? setInterval(() => {
      if (!fs.existsSync(표시파일)) return;
      clearInterval(살핌);
      clearTimeout(끊기);
      끊기 = setTimeout(끊, Math.max(보낸뒤ms, 제한ms - (Date.now() - 시작)));
    }, 살핌ms) : null;
    const 끝 = () => { clearTimeout(끊기); if (살핌) clearInterval(살핌); };
    자식.on('close', (code) => { 끝(); resolve({ code, 꼬리 }); });
    자식.on('error', (e) => { 끝(); resolve({ code: -1, 꼬리: `${꼬리}\n${e.message}` }); });
  });
}

/**
 * 웹 카본에 한 번 묻고 JSON 답을 받는다.
 * @param {object} o
 * @param {string} o.지시 웹 입력창에 들어갈 짧은 지시(4,000자 안)
 * @param {Array<{이름: string, 글: string}>} [o.글자료] 글 파일로 붙일 자료(의뢰 전문 등) — 이름이 칩 이름이 되므로 서로 달라야 한다
 * @param {Array<string|{경로: string, 이름?: string}>} [o.첨부] 그림 · 영상(이름을 주면 그 이름으로 복사해 붙인다 — 블라인드)
 * @param {object} [o.스키마] 답 JSON 스키마(「답꼴」 글 파일로 붙인다)
 * @param {'json'|'글'|null} [o.받을꼴] 스키마 없이 받을 때의 꼴 — 'json'은 JSON 하나, '글'은 자유 글(값은 null, text가 답 글).
 *   둘 다 ```text 코드 블록 하나로 청한다(블록 밖 마크다운은 화면에서 * · _ 를 먹는다). 주지 않으면 옛길(스키마가 있을 때만 꼴 문구)
 * @param {string} [o.동의허락] 영상 권리 동의 창의 「동의」를 눌러도 된다는 유호님 허락 원문 — 영상 작업은 주지 않아도 아르곤웹.js가 기본영상동의허락을 붙인다
 * @param {boolean} [o.오류시간뺌] 보냈다가 큰 일 오류로 돌아온 차례에 쓴 시간을 제한에서 한 번 뺀다 — 바깥 한도가 없는 부름(검수)만 켠다. 예약은 카본웹먼저.js의
 *   「웹 최대 시간」(제한 + 보낸 뒤 기다림, 73분 · 큰 의뢰 83분)을 믿고 바깥 한도를 잡으니 켜지 않는다
 * @param {'웹'|'스튜디오'} [o.곳] 「스튜디오」면 AI 스튜디오 놀이터로 보낸다(tools/아르곤스튜디오.js, 12-17) — 글 자료만, 지시 한도 없음, 공개 자료만
 * @param {{모델?: string, 검색?: boolean}} [o.스튜디오] 스튜디오 설정(기본 gemini-4-carbon · 검색 근거 끔)
 * @returns {Promise<{ 값: object|null, text: string, 원문: string, 초: number, selectedModel: string, 방: string }>}
 */
async function 카본웹묻기({ 지시, 글자료 = [], 첨부 = [], 스키마 = null, 받을꼴 = null, 동의허락 = null, 역할 = '카본검수', 제한ms = 기본제한ms, 답분 = null,
  오류시간뺌 = false, 알리기 = () => {}, 실행 = 아르곤웹돌리기, 방뿌리 = null, 지금 = () => Date.now(), 쉼ms = 60_000, 곳 = '웹', 스튜디오 = null } = {}) {
  if (받을꼴 != null && 받을꼴 !== 'json' && 받을꼴 !== '글') throw new Error(`받을꼴은 json · 글 가운데 하나(받음 ${받을꼴})`);
  if (받을꼴 === '글' && 스키마) throw new Error('받을꼴 「글」에는 스키마를 주지 않는다');
  if (typeof 지시 !== 'string' || !지시.trim()) throw new Error('카본 웹 지시가 비었다');
  if (곳 !== '웹' && 곳 !== '스튜디오') throw new Error(`곳은 웹 · 스튜디오 가운데 하나(받음 ${곳})`);
  const 스튜디오길 = 곳 === '스튜디오';
  if (스튜디오길 && 첨부.length) throw new Error('카본 AI 스튜디오 길은 글 자료만 받는다 — 그림 · 영상은 Gemini 앱 길(곳 「웹」)로 보낸다');
  const 웹 = require(아르곤웹경로);
  const 붙임 = 첨부.map((x) => (typeof x === 'string' ? { 경로: x } : x));
  for (const f of 붙임) {
    if (!f?.경로 || !fs.existsSync(f.경로)) throw new Error(`카본 웹에 붙일 파일이 없다: ${path.basename(String(f?.경로 || ''))}`);
    if (!(fs.statSync(f.경로).size > 0)) throw new Error(`카본 웹에 붙일 파일이 비었다: ${path.basename(f.경로)}`);
  }
  // 입력 해시로 방을 정한다 — 같은 입력의 보냄 표시를 다음 부름이 읽게
  const h = crypto.createHash('sha256');
  if (스튜디오길) { h.update('스튜디오'); h.update('\0'); h.update(JSON.stringify(스튜디오 || {})); h.update('\0'); } // 웹 방(보냄 표시 · 답)과 섞이지 않게
  h.update(지시); h.update('\0');
  for (const g of 글자료) { h.update(String(g.이름)); h.update('\0'); h.update(String(g.글)); h.update('\0'); }
  for (const f of 붙임) { h.update(String(f.이름 || path.basename(f.경로))); h.update('\0'); h.update(String(fs.statSync(f.경로).size)); h.update(sha(fs.readFileSync(f.경로))); }
  if (스키마) h.update(JSON.stringify(스키마));
  const 방 = path.join(방뿌리 || 방뿌리기본(), h.digest('hex').slice(0, 20));
  fs.mkdirSync(방, { recursive: true });

  const files = [];
  for (const g of 글자료) {
    const p = path.join(방, `${g.이름}.txt`);
    fs.writeFileSync(p, String(g.글), 'utf8');
    files.push(p);
  }
  if (스키마) {
    const p = path.join(방, '답꼴.txt');
    fs.writeFileSync(p, JSON.stringify(스키마, null, 1), 'utf8');
    files.push(p);
  }
  for (const f of 붙임) {
    if (f.이름) {
      const p = path.join(방, f.이름);
      if (!fs.existsSync(p) || fs.statSync(p).size !== fs.statSync(f.경로).size) fs.copyFileSync(f.경로, p);
      files.push(p);
    } else files.push(path.resolve(f.경로));
  }
  // ```json 블록은 계정에 따라 화면이 나무 보기로 바꿔 그려 글이 깨진다(12-16 c 줄) — ```text 블록으로 받고, 그래도 나무로 오면 JSON뽑기가 다시 짓는다
  const 꼴글 = 스키마 ? '\n\n답은 첨부한 글 파일 「답꼴」의 JSON 스키마에 정확히 맞는 JSON 객체 하나만 ```text 로 여는 코드 블록 하나에 담아 보낸다(```json 표시는 쓰지 않는다). 코드 블록 밖에는 아무 글도 쓰지 않는다.'
    : 받을꼴 === 'json' ? '\n\n답은 JSON 하나만 ```text 로 여는 코드 블록 하나에 담아 보낸다(```json 표시는 쓰지 않는다). 코드 블록 밖에는 아무 글도 쓰지 않는다.'
      : 받을꼴 === '글' ? '\n\n답 전체를 ```text 로 여는 코드 블록 하나에 담아 보낸다. 코드 블록 밖에는 아무 글도 쓰지 않는다.' : '';
  const prompt = `${지시.trim()}${꼴글}`;
  if (!스튜디오길 && prompt.length > 지시한도) throw new Error(`카본 웹 지시가 ${prompt.length}자 — ${지시한도}자 안으로 줄이고 긴 글은 글자료로 붙인다`);
  const out = path.join(방, '답.md');
  const 작업파일 = path.join(방, '작업.json');
  const 스튜디오칸 = 스튜디오길 ? { 스튜디오: { 모델: String((스튜디오 && 스튜디오.모델) || 'gemini-4-carbon'), 검색: Boolean(스튜디오 && 스튜디오.검색) } } : {};
  fs.writeFileSync(작업파일, JSON.stringify({ files, prompt, out, head: 스튜디오길 ? '카본 스튜디오 답' : '카본 웹 답', ...(답분 ? { answerMin: 답분 } : {}),
    ...스튜디오칸, ...(동의허락 && String(동의허락).trim() ? { 동의허락: String(동의허락).trim() } : {}) }, null, 1), 'utf8');
  // 스튜디오는 고른 모델 이름에 -studio를 붙인다(카본이면 gemini-4-carbon-studio, 12-18 판본 대조의 하이드로젠이면 gemini-4-hydrogen-studio)
  const 답모델 = 스튜디오길 ? `${스튜디오칸.스튜디오.모델}-studio` : 웹모델;
  // 스튜디오는 임시 채팅이라 보낸 대화를 다시 읽지 않는다 — 실행기가 줄을 바꿔 세 번까지 보내고, 못 받고 끝나면 여기서 다시 부르지 않고 던진다
  const 표시파일 = 스튜디오길 ? 스튜디오표시경로(out) : 웹.표시경로(out);

  const 시작 = 지금();
  let 마감 = 시작 + 제한ms;
  // 줄 · ego 자리를 기다린 시간이 답 시간을 먹지 않게, 보낸 뒤에는 보낸 때부터 제한ms를 다시 센다 — 12-16 큰 묶음(144KB)은
  // 13분 기다려 보내고 12분 넘게 생각하는 동안 처음부터 센 35분 마감에 걸려, 다 쓴 웹 답을 두고 agy로 넘어갔다
  // 보낸 뒤에는 페이지가 답을 기다리는 동안(답분)과 아르곤웹.js의 마지막 그물(+18분)까지 아이를 끊지 않는다
  const 보낸뒤ms = ((Number(답분) || 웹.기본답분.보내기) + 18) * 60_000;
  let 보낸뒤늘림 = false;
  const 보낸뒤마감 = () => {
    if (보낸뒤늘림) return;
    보낸뒤늘림 = true;
    const t = 웹.보낸때(웹.표시읽기(out));
    마감 = Math.max(마감, (Number.isFinite(t) ? Math.min(t, 지금()) : 지금()) + Math.max(제한ms, 보낸뒤ms));
  };
  // 보냈다가 큰 일 오류로 돌아온 차례는 걸린 시간을 제한에서 한 번 뺀다(오류시간뺌) — 12-17 12:29 두 계정이 7분 · 16분 만에 오류를 내는 동안 처음부터 센 35분이 거의 다 가,
  // 세 번째 계정 줄에 선 지 4분 만에 끊겼다. 아르곤웹.js가 오류 난 줄을 적는 피할줄 파일이 그 차례에 바뀌었으면 보냈다가 돌아온 것이다
  const 오류적음 = () => { try { return fs.readFileSync(웹.피할줄경로(out), 'utf8'); } catch { return ''; } };
  let 오류늘림 = false;
  let 못보냄 = 0, 꼬리 = '';
  while (지금() < 마감) {
    const 부른때 = 지금(), 앞오류 = 오류적음();
    // 검수 한 번에 실행기를 두 번, 실행기마다 두 번까지 보낸다. 두 번째 실행기만 이번 검수의 앞선 오류를 합산한다.
    const 재검수시작 = 오류시간뺌 && !스튜디오길 && 못보냄 === 1 ? 시작 : 0;
    const r = await 실행({ 작업파일, 역할, 제한ms: Math.max(60_000, 마감 - 지금()), 알리기, 표시파일, 보낸뒤ms, 재검수시작, ...(스튜디오길 ? { 곳 } : {}) });
    꼬리 = r?.꼬리 || 꼬리;
    if (웹.답있음(out)) {
      const 원문 = fs.readFileSync(out, 'utf8');
      const 몸 = 웹.답파일몸(원문) ?? 원문;
      const 옮길곳 = path.join(방, `답-${new Date(지금()).toISOString().replace(/[:.]/g, '-')}.md`);
      try { fs.renameSync(out, 옮길곳); } catch { /* 옮기지 못해도 답은 쓴다 */ }
      if (받을꼴 === '글') {
        const 글 = 글블록뽑기(몸);
        if (!글.trim()) throw new Error(`카본 ${스튜디오길 ? '스튜디오' : '웹'} 답이 비었다 — ${옮길곳}`);
        return { 값: null, text: 글, 원문: 몸, 초: Math.round((지금() - 시작) / 1000), selectedModel: 답모델, 방 };
      }
      const 값 = JSON뽑기(몸, 스키마);
      if (!값) throw new Error(`카본 ${스튜디오길 ? '스튜디오' : '웹'} 답이 JSON이 아니다(${몸.trim().slice(0, 160).replace(/\s+/g, ' ')}) — ${옮길곳}`);
      return { 값, text: JSON.stringify(값), 원문: 몸, 초: Math.round((지금() - 시작) / 1000), selectedModel: 답모델, 방 };
    }
    if (스튜디오길) {
      fs.rmSync(표시파일, { force: true }); // 끊긴 실행이 남긴 표시 — 다음 부름이 「보냈다」로 잘못 기다리지 않게
      throw new Error(`카본 AI 스튜디오로 받지 못했다(실행기가 줄을 바꿔 보내고도 답이 없다) · ${꼬리.trim().split(/\r?\n/).slice(-3).join(' / ').slice(0, 400)}`);
    }
    if (fs.existsSync(웹.표시경로(out))) { 보낸뒤마감(); 못보냄 = 0; await 쉬기(Math.min(쉼ms, Math.max(0, 마감 - 지금()))); continue; }
    못보냄 += 1;
    if (못보냄 >= 2) break;
    if (오류시간뺌 && !오류늘림 && 오류적음() !== 앞오류) { 오류늘림 = true; 마감 += 지금() - 부른때; }
    await 쉬기(Math.min(쉼ms, Math.max(0, 마감 - 지금())));
  }
  const 보냄 = fs.existsSync(웹.표시경로(out));
  throw new Error(`카본 웹 ${보냄 ? `답이 보낸 뒤 ${Math.round(Math.max(제한ms, 보낸뒤ms) / 60_000)}분 안에 오지 않았다(보낸 대화는 남아 있다 — ${방})` : '으로 보내지 못했다(줄이 모두 막혔거나 꺼짐)'} · ${꼬리.trim().split(/\r?\n/).slice(-2).join(' / ').slice(0, 300)}`);
}

/** 검수묶음 카본 묶음 한 개를 웹으로. call 꼴({ prompt, schema, timeoutMs })로 받고 { text, selectedModel, … }을 돌려준다. */
/** 검수 의뢰서 크기로 웹 페이지가 답을 기다릴 분 — 백KB 넘으면 30분, 그 밖은 20분. */
function 검수답분(의뢰서) {
  return Buffer.byteLength(String(의뢰서 || ''), 'utf8') > 100_000 ? 30 : 20;
}

async function 검수웹부르기({ prompt, schema, timeoutMs = null, 그림들 = [], 알리기 = () => {}, 실행, 방뿌리, 쉼ms, 곳 = '웹' } = {}) {
  const 그림 = 곳 === '스튜디오' ? [] : 그림들.slice(0, 4);
  const 지시 = [
    '이 대화는 SYNK 코드 · 화면 변경의 검수 의뢰다. 첨부한 글 파일 「검수의뢰」가 의뢰서 전문이다. 처음부터 끝까지 읽고 그 안의 지시를 그대로 따르라.',
    그림.length ? `첨부한 그림 ${그림.length}장은 의뢰서 화면 항목의 「후」 캡처(바뀐 뒤 화면)다. 글로 적힌 넘침 · 오류와 함께 실제 화면을 눈으로 보고 판단하라.` : '',
    'seen · coverage · endMarker는 의뢰서가 시키는 대로 빠짐없이 적는다.',
  ].filter(Boolean).join('\n');
  // 페이지가 답을 기다리는 시간: 12-16 화면 묶음은 11분, 16KB 백엔드 묶음은 12분 가까이 걸렸고 144KB 묶음은 12분에 70자였다.
  // 기본 12분에 끊으면 생각 중인 대화가 저장되지 않아 다시 보내야 한다 — 백KB 넘는 의뢰서는 30분, 그 밖은 20분 기다린다
  const 답분 = 검수답분(prompt);
  const r = await 카본웹묻기({ 지시, 글자료: [{ 이름: '검수의뢰', 글: prompt }], 첨부: 그림, 스키마: schema, 답분, 오류시간뺌: true,
    제한ms: Math.max(기본제한ms, Number(timeoutMs) || 0), 알리기, ...(실행 ? { 실행 } : {}), ...(방뿌리 ? { 방뿌리 } : {}), ...(쉼ms != null ? { 쉼ms } : {}),
    ...(곳 === '스튜디오' ? { 곳 } : {}) });
  return { text: r.text, selectedModel: r.selectedModel, usage: null, invocationStarted: true, 통로: 곳 === '스튜디오' ? '스튜디오' : '웹', 방: r.방 };
}

/** 검수묶음 카본 묶음 한 개를 AI 스튜디오 놀이터로(12-17) — 100KB 넘는 백엔드 의뢰서가 먼저 쓴다. 의뢰서는 공개 저장소 변경이라 공개 자료다. 그림은 붙이지 않는다. */
function 스튜디오검수부르기(a = {}) {
  return 검수웹부르기({ ...a, 그림들: [], 곳: '스튜디오' });
}

// 웹 직시청 답에 더 받는 소리 칸 — 웹은 그림과 소리를 한꺼번에 물으면 「시각 프레임만 확인」 · 「오디오 미수신」으로 답한 적이 있다
// (11-05 모두의코스 55MB · 11-15 서울로 24.6MB, docs/현장노트/gemini_사진.md). 받은 방식과 들은 증거를 함께 받아, 소리가 있는 영상인데
// 직접 듣지 못했다는 답은 버리고 agy로 넘긴다. 이 두 칸은 돌려주기 전에 뗀다(직시청 답 꼴은 그대로).
const 소리칸 = Object.freeze({
  audioReceived: { type: 'string', enum: ['직접 들음', '받아쓰기만', '못 받음', '소리 없음'] },
  audioProof: { type: 'string' },
});
const 소리지시 = '답의 audioReceived에는 이 영상의 소리를 어떻게 받았는지 정직하게 적는다(직접 들음 · 받아쓰기만 · 못 받음 · 소리 없음 가운데 하나, 소리 없음은 영상에 소리 줄이 아예 없을 때만). '
  + 'audioProof에는 실제로 들은 증거로, 처음 들린 말소리의 시작 초와 그 말을 들린 그대로 적고, 말이 없으면 처음 들린 효과음이나 음악의 시작 초와 소리 종류를 적는다. 듣지 못했으면 지어내지 말고 못 받음이라고 적는다.';

/** 영상 직시청 · 맞대결을 웹으로. files: [{ videoPath, name }](블라인드 이름). 답 글(JSON)을 돌려준다. */
async function 직시청웹부르기({ request, files, timeoutMs = null, 알리기 = () => {}, 실행, 방뿌리, 쉼ms } = {}) {
  if (!request || typeof request.prompt !== 'string' || !request.prompt) throw new Error('직시청 요청(prompt)이 없다');
  const 이름들 = files.map((f) => f.name);
  // agy용 머리(작업 폴더 · read_file)를 웹 말로 바꾼다 — 첨부한 영상을 그대로 본다
  const 의뢰 = request.prompt
    .replace(/현재 작업 폴더의 (\S+?) 파일을 read_file 도구로 직접 열어/g, '첨부한 영상 $1을 열어')
    .replace(/read_file로 현재 (?:작업 )?폴더의 /g, '첨부한 영상 ')
    .replace(/read_file 도구로 /g, '')
    .replace(/ ?다른 (?:파일이나 )?도구는 쓰지 마라\.?/g, '');
  const 지시 = [
    `첨부한 영상 ${이름들.join(' · ')}을(를) 실제 재생 속도로 소리와 함께 처음부터 끝까지 보라. 정지 프레임 몇 장으로 판단하지 않는다.`,
    '첨부한 글 파일 「직시청의뢰」가 이번 의뢰서 전문이다. 그 안의 지시를 그대로 따르라.',
    소리지시,
  ].join('\n');
  const 바탕 = request.responseSchema || null;
  const 스키마 = 바탕 && 바탕.type === 'object'
    ? { ...바탕, properties: { ...(바탕.properties || {}), ...소리칸 }, required: [...new Set([...(바탕.required || []), 'audioReceived', 'audioProof'])] }
    : 바탕;
  const r = await 카본웹묻기({ 지시, 글자료: [{ 이름: '직시청의뢰', 글: 의뢰 }],
    첨부: files.map((f) => ({ 경로: f.videoPath, 이름: f.name })), 스키마, ...(스키마 ? {} : { 받을꼴: 'json' }), 동의허락: require(아르곤웹경로).기본영상동의허락,
    제한ms: Math.max(기본제한ms, Number(timeoutMs) || 0), 답분: 20, 알리기, ...(실행 ? { 실행 } : {}), ...(방뿌리 ? { 방뿌리 } : {}), ...(쉼ms != null ? { 쉼ms } : {}) });
  const 값 = r.값 && typeof r.값 === 'object' && !Array.isArray(r.값) ? r.값 : null;
  if (!값) throw new Error(`카본 웹 직시청 답이 JSON 객체가 아니다 — ${r.방}`);
  // 소리 줄이 있는 영상(직시청 요청의 media가 없다고 하지 않는 한)은 직접 들은 답만 받는다
  const 매체 = Array.isArray(request.media) ? request.media : [];
  const 소리있음 = !(매체.length && 매체.every((m) => m?.streams?.audio === false));
  const 받음 = String(값.audioReceived || '').trim();
  if (소리있음 && 받음 !== '직접 들음') {
    throw new Error(`카본 웹이 영상 소리를 직접 듣지 못했다(${받음 || '적지 않음'}${값.audioProof ? ` · ${String(값.audioProof).slice(0, 80)}` : ''}) — ${r.방}`);
  }
  알리기(`카본 웹 직시청: 소리 ${받음 || '적지 않음'}${값.audioProof ? ` · ${String(값.audioProof).slice(0, 120)}` : ''}`);
  const { audioReceived, audioProof, ...답 } = 값;
  return JSON.stringify(답);
}

module.exports = { 웹모델, 스튜디오모델, 지시한도, 기본제한ms, 검수agy끝, 검수시계, 손통로, 통로고르기, 웹자리있나, 빈줄수, JSON뽑기, 나무JSON읽기, 글블록뽑기, 검수답분, 아르곤웹돌리기, 카본웹묻기, 검수웹부르기,
  스튜디오검수부르기, 스튜디오표시경로, 직시청웹부르기 };
