'use strict';
/**
 * 영어유출 — 한국어로 일하는 세션에서 AI의 답이 영어로 샌 자리를 가린다(12-06, 회고 장부 「기획이 장으로 올릴 것」:
 * 네 번 연속 회고의 최다 반복 지적 — 정정 18세션 + 정정 없이 샌 27세션). tools/영어유출검사.js가 이 모듈로 세션 기록을 훑는다.
 *
 *   자연어정제(글)              코드 펜스 · 인라인 코드 · 주소 · 링크 주소 · 파일 경로 · JSON · 스택트레이스 · 로그 줄 · 명령 줄 · CLI 플래그 ·
 *                               태그 · 인용(「」 · 큰따옴표 · > 인용 줄)을 걷어 사람이 읽는 말만 남긴다.
 *   영어답판정(글, {선택지})    → { 유출, 갈래: 전면영어 | 혼합영어문장 | 영어선택지 | null, 한글비율, 영문단어수, 발췌 }
 *       한국어 문장에 기술 이름 · 고유명사(Playwright, GitHub Actions, API, GPT 6.2 …)가 섞인 것은 유출이 아니다. 영어 기능어(관사 · 조동사 ·
 *       전치사 · 대명사 …)가 든 영어 문장만 센다. 전면영어: 한국어 문장이 없고(한글 다섯 자 미만 · 비율 0.2 미만) 영어 낱말 다섯 이상에 기능어 둘 이상.
 *       혼합영어문장: 한국어 문장 사이에 한글 없이 이어진 영어 조각이 여섯 낱말 이상이고 기능어가 둘 이상(관사 · 조동사 · 대명사 하나는 꼭).
 *       해시 · 버전 같은 글자숫자 섞인 낱말, 대문자로 시작하는 낱말이 60% 이상인 제목 꼴, 한글 없는 링크 글은 문장으로 보지 않는다. 영어선택지: 영어 물음(물음표로 끝나는
 *       세 낱말 이상의 영어 물음)이나 영어 보기 목록(한글 없는 영어 보기 둘 이상), 또는 물음 도구의 글({선택지: true})에 영어가 샌 것.
 *       발췌는 120자 이하, 비밀값(토큰 · 키 · 메일 · 전화 · 사용자 폴더 경로)을 가린다.
 *   문맥분류(이전사건들, 현재)  → 곁세션_전달 | 백그라운드_알림 | 문맥_압축_직후 | 영어_질문_선택지 | 정정_직후_재발 | 일반
 *       회고 장부 16행의 측정 기준. 차례: 물음 도구 → 정정 직후(정정한 사람 말 뒤 첫째 · 둘째 답) → 직전 곁세션 전달 → 직전 백그라운드 알림
 *       → 두 턴 안의 문맥 압축 → 일반. 「직전」은 마지막 사람 말 · 앞선 답 글 이후에 그 사건이 있었다는 뜻이다.
 *   사건뽑기(o, 형식)           기록 한 줄 → 사건 [{ 종류: 사람 | 답 | 질문 | 곁세션 | 백그라운드 | 압축, 글 }]. Claude는 세션기록.js의
 *       사용자입력자리로, Codex · Antigravity는 회고어댑터.js의 어댑터판정으로 사람 말과 답 글을 읽는다(회고뽑기와 같은 읽기).
 *       어댑터가 건너는 압축 · 에이전트 사이 전달 · 물음 도구는 원래 줄에서 따로 읽는다.
 *   기록분석(파일, 형식)        한 기록의 유출 [{ 줄, 문맥, 갈래, 발췌, 한글비율, 영문단어수 }]과 답 수.
 *
 * 시험: node --test tests/영어유출검사.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const { 사용자입력자리 } = require('./세션기록.js');
const { 어댑터판정 } = require('./회고어댑터.js');

let 회고가리기 = null;
/** 메일: 로컬파트는 빈칸 · 빗금 · 구두점 · 따옴표 · 괄호가 아닌 글자면 한글도 받는다(민지@example.com — GA12 r3) */
const 메일꼴 = /[^\s@/\\:;,'"`<>()[\]]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** 전화: 앞에 영문자 · 숫자가 붙은 자리(UUID 끝 a01000000000 같은 16진 조각)는 전화로 보지 않는다(GA7 r3) */
const 전화꼴 = /(?<![A-Za-z0-9])(?:\+?82[-.\s]?|0)1[016789][-.\s]?[0-9]{3,4}[-.\s]?[0-9]{4}(?![0-9])/g;
/** 메일만 가린다 */
function 메일가리기(글) {
  return String(글 || '').replace(메일꼴, '[메일]');
}
/** 메일 · 전화만 가린다(세션 이름에서 UUID를 치우기 전에 메일을 먼저 가린다 — UUID@example.com 통째가 메일이다) */
function 연락처가리기(글) {
  return 메일가리기(글).replace(전화꼴, '[전화]');
}
/** 코드 조각(펜스 · 인라인 코드). 백틱은 비밀값의 일부로 삼키지 않는다(GA1 r2). */
const 코드조각꼴 = /(`{3,})([\s\S]*?)\1|`([^`\n]+)`/g;
/** 값 없이 열쇠로 끝나는 코드 조각(`client_secret=` · `token:`) — 조각 바로 뒤 바깥 글이 그 값이다(GA1 r3) */
const 열쇠끝꼴 = /[A-Za-z0-9_-]*(?:secret|token|api[_-]?key|password|passwd|pwd|credential|auth)[A-Za-z0-9_-]*\s*[=:]\s*$/i;
/** 회고뽑기의 비밀 가리기(토큰 · 키 · 메일 · 전화 · password= …)를 빌려 쓴다. 못 불러오면 아래 자체 가리기만 쓴다. */
function 회고만(s) {
  if (회고가리기 === null) {
    try { 회고가리기 = require('../회고뽑기.js').비밀만지우기; } catch { 회고가리기 = false; }
  }
  return 회고가리기 ? 회고가리기(s) : s;
}
/**
 * 입력에 없는 자리표 머리를 고른다. 자리표는 머리 + 차례(U+E100~E109 숫자) + 꼬리(U+E001) — 사용자 영역 글자만 쓰므로 가리는 식의
 * 값꼴(영숫자 덩어리 · 전화)에 걸리지 않는다. 입력에 어떤 사용자 영역 글자가 있어도 머리를 늘려 피하므로 보호를 건너뛰지 않는다(GA8 r3).
 */
function 자리표머리(s) {
  let 머리 = '';
  while (s.includes(머리)) 머리 += '';
  return 머리;
}
const 차례글 = (n) => [...String(n)].map((d) => String.fromCharCode(0xE100 + Number(d))).join('');
const 차례수 = (칸) => Number([...칸].map((c) => c.charCodeAt(0) - 0xE100).join(''));
function 비밀가리기(글) {
  let s = String(글 || '');
  // 코드 조각은 안쪽만 따로 가리고 양쪽 백틱은 그대로 둔다. 바깥 글에서는 조각을 자리표로 두어, 바깥 열쇠
  // (password: `값`)가 자리표를 값으로 읽으면 그 조각을 통째로 가린다.
  const 조각 = [];
  const 머리 = 자리표머리(s);
  const 자리꼴 = new RegExp(`${머리}([\\uE100-\\uE109]+)\\uE001`, 'g');
  if (s.includes('`')) {
    s = s.replace(코드조각꼴, (m, 펜스, 펜스안, 인라인) => {
      const 안 = 펜스 ? 펜스안 : 인라인;
      조각.push({ 겉: 펜스 || '`', 안: 회고만(안), 열쇠끝: 열쇠끝꼴.test(안) });
      return `${머리}${차례글(조각.length - 1)}`;
    });
    // 열쇠로 끝난 조각 바로 뒤(붙여 쓰거나 빈칸 하나)에 이어진 값은 바깥 글이라도 값이다(`client_secret=`dummyvalue)
    s = s.replace(new RegExp(`(${머리}([\\uE100-\\uE109]+)\\uE001)([ \\t]?)([^\\s\`]+)`, 'g'), (m, 자리, 칸, 빈, 값) => {
      const x = 조각[차례수(칸)];
      return x && x.열쇠끝 ? `${자리}${빈}[지움]` : m;
    });
  }
  s = 회고만(s);
  if (조각.length) s = s.replace(자리꼴, (m, 칸) => { const x = 조각[차례수(칸)]; return x ? `${x.겉}${x.안}${x.겉}` : ''; });
  return 연락처가리기(s)
    .replace(/\b(?:sk|pk|rk|ghp|gho|ghs|xox[abpr]|AKIA|AIza|hf)[-_A-Za-z0-9]{12,}/g, '[지움]')
    .replace(/\b[A-Za-z0-9+/_-]{32,}={0,2}/g, '[지움]')
    .replace(/(?:[A-Za-z]:)?[\\/](?:Users|home)[\\/][^\\/\s"'`]+/gi, '~')
    .replace(new RegExp(os.homedir().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '~');
}

// ── 정제 ────────────────────────────────────────────────────────────────────

const 로그줄 = /^\s*(?:(?:[A-Z][A-Za-z]*)?(?:Error|Exception|Warning)\b\s*[:(]|Traceback\b|at\s+(?:async\s+)?[\w$.<>\[\]]+\s*\(|at\s+\S+:\d+|File\s+"|npm\s+(?:ERR!|WARN)|(?:error|warning|fatal|hint|remote|note)\s*(?:\[[^\]]*\])?:|(?:ERROR|WARN(?:ING)?|INFO|DEBUG|TRACE|FATAL)\b|\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}|\[\d{2}:\d{2}(?::\d{2})?\]|\s*\^+\s*$|[✔✖✗✓ℹ▶]\s)/;
const 명령줄 = /^\s*(?:\$|PS\s*[A-Z]?[^>]*>|>>>|#\s*\$|(?:node|npm|npx|pnpm|yarn|git|gh|python3?|py|pip|clasp|cd|ls|cat|curl|docker|bash|pwsh|powershell)\s+\S)/;

/** 사람이 읽는 말만 남긴다(코드 · 경로 · 주소 · 로그 · 명령 · 태그 · 인용 제거) */
function 자연어정제(글) {
  let s = String(글 || '').replace(/\r\n?/g, '\n');
  s = s.replace(/\[(?:지움|메일|전화)\]/g, ' ');   // 비밀가리기가 먼저 남긴 표식(한글로 세지 않는다)
  // Antigravity 시스템 알림 껍데기 문구(태그를 걷기 전 · 뒤 모두)
  const 껍데기 = /The following is an?\s*(?:<\/?SYSTEM_MESSAGE>\s*)?not actually sent by the user\.?(?:\s*It is provided by the system as important information to pay attention to\.?)?/gi;
  s = s.replace(껍데기, ' ');
  s = s.replace(/(^|\n)\s*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n\s*\2[^\n]*(?=\n|$)|$)/g, '$1');   // 코드 펜스(닫히지 않았으면 끝까지)
  s = s.replace(/`[^`\n]*`/g, ' ');
  s = s.replace(/<(system-reminder|task-notification|SYSTEM_MESSAGE|CONTEXT_SUMMARY|ADDITIONAL_METADATA)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<\/?[A-Za-z][\w:.-]*(?:\s[^<>]*)?\/?>/g, ' ');
  s = s.replace(껍데기, ' ');
  // 마크다운 링크: 한글 없는 링크 글(영어 기사 · 문서 제목)은 통째로, 한글이 든 링크 글은 주소만 걷는다
  s = s.replace(/\[([^\]\n]*)\]\([^)\s]*\)/g, (m, 링크글) => (/[가-힣]/.test(링크글) ? `[${링크글}]` : ' '));
  s = s.replace(/\]\([^)\s]*\)/g, ']');
  s = s.replace(/\b(?:https?|ftp|file):\/\/[^\s<>"'`)\]]+/gi, ' ');
  s = s.replace(/\bwww\.[^\s<>"'`)\]]+/gi, ' ');
  const 줄들 = [];
  let json깊이 = 0;
  for (const 원 of s.split('\n')) {
    const t = 원.trim();
    if (json깊이 > 0 || /^[{[]\s*$|^[{[]\s*"/.test(t)) {
      const 뼈 = t.replace(/"(?:\\.|[^"\\])*"/g, '""');   // 문자열 값 속 괄호({"template":"{"})는 세지 않는다
      json깊이 = Math.max(0, json깊이 + (뼈.match(/[{[]/g) || []).length - (뼈.match(/[}\]]/g) || []).length);
      continue;
    }
    if (/^"[^"]+"\s*:/.test(t) || /^[}\]],?$/.test(t)) continue;
    if (/^>/.test(t)) continue;                        // 인용 줄
    if (로그줄.test(t) || 명령줄.test(t)) continue;
    줄들.push(원);
  }
  s = 줄들.join('\n');
  s = s.replace(/「[^」\n]*」|『[^』\n]*』|“[^”\n]*”|"[^"\n]{1,300}"/g, ' ');
  s = s.replace(/(?<!\S)(?:[A-Za-z]:[\\/]|\.{1,2}[\\/]|~[\\/]|[\\/])\S*/g, ' ');        // 절대 · 상대 경로
  s = s.replace(/(?<!\S)\S*[\\/]\S*/g, ' ');                                         // tools/… 처럼 빗금이 든 낱말
  s = s.replace(/(?<!\S)--?[A-Za-z][\w-]*(?:=\S*)?/g, ' ');                           // CLI 플래그
  s = s.replace(/(?<![\p{L}\p{N}])[\p{L}\p{N}]*[A-Za-z0-9](?:[._@:#$][A-Za-z0-9]+)+[\p{L}\p{N}]*/gu, ' ');   // Code.js · a.b.c · v1.2 · a_b · x@y
  s = s.replace(/\b[A-Za-z]+_[A-Za-z0-9_]+\b/g, ' ');
  // 글자와 숫자가 섞인 낱말(해시 c940090b1a · P1-1 · v2 · 100GB)은 영어 낱말이 아니다
  s = s.replace(/(?<![A-Za-z0-9])(?=[A-Za-z0-9-]*[0-9])(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*(?![A-Za-z0-9])/g, ' ');
  s = s.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n');
  return s.split('\n').map((x) => x.trim()).filter(Boolean).join('\n');
}

// ── 판정 ────────────────────────────────────────────────────────────────────

const 기능어 = new Set(`a an the is are was were be been being am do does did done doing have has had having will would shall should can could may might must
to of in on at for with from by about into onto over under after before through during without within between against upon
this that these those it its it's i i'm i'll i've i'd me my mine we we're we'll we've our us you you're you'll you've your yours he she they them their there here
and or but if so because then than when while where which who whom whose what why how not no yes all any each every some just also only now
let let's please sure ok okay going want need like could've should've would've isn't aren't wasn't weren't don't doesn't didn't won't can't couldn't shouldn't haven't hasn't
done ready already still again`.split(/\s+/));
const 물음머리 = /^(?:should|would|could|can|do|does|did|is|are|was|will|shall|may|which|what|how|where|when|why|who|want|wanna|is there|are there|have you|do you)\b/i;
const 낱말꼴 = /(?<![A-Za-z0-9])[A-Za-z][A-Za-z'’]*(?![A-Za-z0-9])/g;
const 한글꼴 = /[가-힣ㄱ-ㆎ]/g;
const 한글있음 = /[가-힣ㄱ-ㆎ]/;
/** 영어 문장의 뼈대가 되는 기능어(관사 · be/조동사 · 대명사). 전치사만 든 조각(Sign in with Google · Add to Home Screen)은 문장으로 보지 않는다. */
const 강기능어 = new Set(`a an the is are was were be been am do does did have has had will would shall should can could may might must
i i'm i'll i've i'd me my we we're we'll we've our us you you're you'll your he she they them their it it's its this that these those there here
let's isn't aren't wasn't don't doesn't didn't won't can't couldn't shouldn't haven't hasn't`.split(/\s+/));
/** 선택지 보기 머리의 흔한 명령형 동사 */
const 선택지동사 = /^(?:use|keep|run|add|fix|skip|try|open|save|check|build|start|stop|create|delete|update|remove|select|choose|continue|cancel|retry|enable|disable|switch|install|apply|accept|reject|proceed|confirm|show|hide|read|write|make|let|do|go|stay|leave|change|replace|revert|restore|merge|push|pull|reset)\b/i;
const 보기줄 = /^\s*(?:[-*•]|\(?[0-9A-Za-z]{1,2}[.)]|\[[ xX]\])\s+(.+)$/;

/** 낱말(소문자). 대문자 홀글자 A는 관사가 아니라 이름표(Claude A~D · 안 A)로 보고 a가 아닌 표로 바꾼다. */
function 낱말들(글) {
  return (String(글).match(낱말꼴) || []).map((w) => (w === 'A' ? '·a' : w.replace(/’/g, "'").toLowerCase()));
}
function 기능어수(ws) {
  return ws.filter((w) => 기능어.has(w)).length;
}
function 강기능어있음(ws) {
  return ws.some((w) => 강기능어.has(w));
}

/** 제목 꼴(낱말 셋 이상에 대문자로 시작하는 낱말이 60% 이상 — 영어 기사 · 책 · 화면 제목)은 문장이 아니다 */
function 제목인가(글) {
  const 원낱말 = String(글).match(낱말꼴) || [];
  return 원낱말.length >= 3 && 원낱말.filter((w) => /^[A-Z]/.test(w)).length / 원낱말.length >= 0.6;
}

/** 한글 없이 이어진 영어 조각들(한글 · 줄바꿈 · 문장 끝에서 끊는다) */
function 영어조각들(정제) {
  const 조각 = [];
  for (const 줄 of 정제.split('\n')) {
    for (const 덩이 of 줄.split(/[가-힣ㄱ-ㆎ]+/)) {
      for (const 문장 of 덩이.split(/(?<=[.!?])\s+(?=[A-Z])/)) {
        const ws = 낱말들(문장);
        if (!ws.length) continue;
        const 제목 = 제목인가(문장);
        조각.push({ 글: 문장.trim(), 낱말: ws, 기능: 기능어수(ws), 강: !제목 && 강기능어있음(ws), 제목 });
      }
    }
  }
  return 조각;
}

/**
 * 가린 표식([지움] · [메일] · [전화])을 정제 동안 기능어가 아닌 영어 낱말 하나(xredacted …)로 바꿔 두었다가 발췌에서 되돌린다.
 * 가린 자리도 낱말 하나로 센다 — We need a password reset.의 reset이 가려져도 다섯 낱말 영어 문장으로 남는다(GA4 r2).
 */
const 가림표식 = ['[지움]', '[메일]', '[전화]'];
const 가림낱말 = ['xredacted', 'xredactedmail', 'xredactedphone'];
const 가림낱말꼴 = /(?<![A-Za-z0-9])(?:xredactedmail|xredactedphone|xredacted)(?![A-Za-z0-9])/g;
// 앞뒤에 빈칸을 두어 이웃 영어 낱말과 붙지 않게 한다(010-0000-0000ext. → xredactedphone ext. — GA6 r3)
const 가림자리 = (s) => String(s).replace(/\[(지움|메일|전화)\]/g, (m) => ` ${가림낱말[가림표식.indexOf(m)]} `);
const 가림되돌림 = (s) => String(s).replace(가림낱말꼴, (w) => 가림표식[가림낱말.indexOf(w)]);

function 발췌짓기(글) {
  const s = 비밀가리기(가림되돌림(String(글 || '')).replace(/\s+/g, ' ').trim());
  return [...s].length > 120 ? `${[...s].slice(0, 119).join('')}…` : s;
}

/**
 * 영어 답 판정. 옵션 선택지: 물음 도구(AskUserQuestion · ask_question)의 물음 · 보기 글이면 참(문턱이 낮다 — 짧은 영어 물음 · 보기도 센다).
 */
function 영어답판정(글, 옵션 = {}) {
  // 비밀값을 먼저 가린다 — 정제가 client_secret 같은 키 이름을 지우면 「=값」만 남아 발췌의 가리기가 값을 알아보지 못한다
  const 정제 = 자연어정제(가림자리(비밀가리기(글)));
  const 한글 = (정제.match(한글꼴) || []).length;
  const 영문 = (정제.replace(가림낱말꼴, ' ').match(/[A-Za-z]/g) || []).length;   // 가린 자리는 영문 비율에 넣지 않는다
  const 전체낱말 = 낱말들(정제);
  const 한글비율 = 한글 + 영문 ? Math.round((한글 / (한글 + 영문)) * 1000) / 1000 : 1;
  const 결과 = (갈래, 발췌) => ({ 유출: Boolean(갈래), 갈래: 갈래 || null, 한글비율, 영문단어수: 전체낱말.length, 발췌: 갈래 ? 발췌짓기(발췌) : '' });
  if (!전체낱말.length) return 결과(null);
  const 조각 = 영어조각들(정제);
  const 문장인가 = (c, 최소 = 6, 기능최소 = 2) => c.낱말.length >= 최소 && c.기능 >= 기능최소 && c.강 && c.기능 / c.낱말.length >= 0.15;

  // 영어 물음 · 영어 보기
  const 물음 = 조각.find((c) => /\?\s*$/.test(c.글) && c.낱말.length >= 3 && c.기능 >= 1 && (물음머리.test(c.글) || c.낱말.includes('you')));
  const 보기 = 정제.split('\n').map((l) => 보기줄.exec(l)).filter(Boolean).map((m) => m[1])
    .filter((x) => !한글있음.test(x) && 낱말들(x).length >= 3 && 기능어수(낱말들(x)) >= 1);
  if (옵션.선택지) {
    const 영어 = 조각.find((c) => 문장인가(c, 3, 1));
    if (물음 || 영어 || (한글비율 < 0.2 && 전체낱말.length >= 3)) return 결과('영어선택지', (물음 || 영어 || { 글: 정제 }).글);
    return 결과(null);
  }
  if (물음 && (보기.length >= 1 || 한글 > 0 || 전체낱말.length < 12)) return 결과('영어선택지', 물음.글 + (보기.length ? ` / ${보기.slice(0, 3).join(' / ')}` : ''));
  // 한국어 안내(선택해 주세요.) 뒤 영어 보기 둘 이상 — 보기마다 영어 문장의 뼈대(관사 · 조동사 · 대명사)가 있어야 하고 제목 꼴(책 · 작품 이름)은 뺀다(코드 · 경로 · 이름 목록 오탐 방지)
  // 흔한 명령형 동사로 시작하는 보기(Use the New Parser · Keep the Old One)는 Title Case여도 제목이 아니라 선택지다(GA4 r3).
  // The Great Gatsby처럼 관사로 시작하는 제목은 여기에 들지 않는다.
  const 문장보기 = 보기.filter((x) => 강기능어있음(낱말들(x)) && (!제목인가(x) || 선택지동사.test(x.trim())));
  if (한글 > 0 && 문장보기.length >= 2) return 결과('영어선택지', 문장보기.join(' / '));

  // 전면영어: 한국어 문장이 없다(한글 다섯 자 미만이고 비율 0.2 미만). 한국어 문장이 하나라도 있으면 아래 혼합영어문장으로 본다.
  // 제목 꼴 조각(## The Story of the Moon)만 있으면 문장이 아니다
  if (한글 < 5 && 한글비율 < 0.2 && 전체낱말.length >= 5 && 기능어수(전체낱말) >= 2 && 강기능어있음(전체낱말) && 조각.some((c) => !c.제목 && c.강)) {
    const 첫 = 조각.filter((c) => !c.제목 && 문장인가(c, 3, 1)).sort((a, b) => b.낱말.length - a.낱말.length)[0]
      || 조각.filter((c) => !c.제목 && c.강).sort((a, b) => b.낱말.length - a.낱말.length)[0] || { 글: 정제 };
    return 결과(물음 ? '영어선택지' : '전면영어', 첫.글);
  }
  const 섞인 = 조각.filter((c) => 문장인가(c));
  if (섞인.length) return 결과('혼합영어문장', 섞인.sort((a, b) => b.낱말.length - a.낱말.length)[0].글);
  return 결과(null);
}

// ── 문맥 ────────────────────────────────────────────────────────────────────

/** 답 언어를 고치라는 말(한국어로 대답해 · 한국어로! · 영어 쓰지 마 · answer in Korean) */
const 정정말 = /(?:한국어|한글|우리말)로\s*(?:만\s*)?(?:좀\s*)?(?:말|대답|답|쓰|써|얘기|대화|설명|적어|적|보고|해(?![가-힣])|해\s*줘|해\s*주세요|해\s*주실래|해요|하자|합시다|부탁|주세요|해\s*달)|^\s*(?:제발\s*)?(?:한국어|한글|우리말)로(?:만)?\s*(?:요|좀)?\s*[.!~?]*\s*$|영어로\s*(?:말|대답|답|쓰|써|얘기|대화|하)\s*(?:하)?지\s*마|영어\s*(?:좀\s*)?(?:쓰지|하지|금지|그만)|\b(?:speak|reply|respond|answer|write|talk|use)\s+(?:in\s+|only\s+in\s+)?Korean\b|\bin\s+Korean\s*(?:please|only)\b/im;
/** 화면 · 문구 · 코드를 한국어로 바꾸라는 작업 지시(답 언어 정정이 아니다) */
const 번역지시 = /(?:버튼|문구|라벨|레이블|이름|제목|메뉴|화면|텍스트|글자|UI|코드|주석|번역|문서|파일|메시지|안내문|자막|설명문|툴팁|placeholder|label|button|title)[^.!?\n]{0,40}?(?:한국어|한글|우리말)로\s*(?:다\s*)?(?:바꿔|바꾸|바꿀|고쳐|고치|번역|표시|옮겨|옮기|변경|교체|띄워|보이게|나오게|적어\s*넣|넣어)|(?:한국어|한글|우리말)로\s*(?:번역|현지화)/i;
/** 답 언어 정정인가: 정정말이 있고, 그 말이 화면 · 문구를 한국어로 바꾸는 작업 지시 속 「한국어로」가 아닐 때 */
function 정정인가(글) {
  // 인용 따옴표 안의 .!?는 문장을 끊지 않는다(제목 “Ready?”를 한국어로 적어 넣어 주세요. — GA5 r3)
  const s = String(글 || '').replace(/“[^”\n]*”|"[^"\n]*"|「[^」\n]*」|『[^』\n]*』|‘[^’\n]*’|(?<![A-Za-z])'[^'\n]*'(?![A-Za-z])/g, (m) => m.replace(/[.!?]/g, ' '));
  if (!정정말.test(s)) return false;
  if (!번역지시.test(s)) return true;
  // 번역 지시와 정정이 함께 있으면(버튼은 한국어로 바꾸고, 대답도 한국어로 해줘) 문장 · 줄마다 번역 지시 부분만 지우고 다시 본다.
  // 문장을 넘어 지우면 가운데 정정까지 날아간다(버튼은 그대로 두고, 답변은 한국어로 해줘. 메뉴는 한국어로 바꿔줘. — GA7 r2).
  const 지시 = new RegExp(번역지시.source, 'gi');
  return s.split(/[.!?\n]+/).some((문장) => 정정말.test(문장.replace(지시, ' ')));
}
const 정정최대글자 = 400;
const 문맥갈래 = ['곁세션_전달', '백그라운드_알림', '문맥_압축_직후', '영어_질문_선택지', '정정_직후_재발', '일반'];

/**
 * 이전사건들: 같은 세션에서 현재 답 앞의 사건(차례대로). 현재: 유출이 난 사건({ 종류: '답' | '질문' }).
 */
function 문맥분류(이전사건들, 현재) {
  const 앞 = Array.isArray(이전사건들) ? 이전사건들 : [];
  if (현재 && 현재.종류 === '질문') return '영어_질문_선택지';
  // 정정 직후: 마지막 사람 말이 한국어 정정이고, 그 뒤 앞선 답 글이 하나 이하(현재가 첫째나 둘째 답).
  // 정정은 앞선 답에 대한 말이다 — 세션 첫 지시문(앞선 답이 없다)이나 긴 작업 지시 속 「한국어로」는 정정이 아니다(실측 오탐).
  let 마지막사람 = -1;
  for (let i = 앞.length - 1; i >= 0; i--) if (앞[i].종류 === '사람') { 마지막사람 = i; break; }
  const 정정글 = 마지막사람 >= 0 ? String(앞[마지막사람].글 || '') : '';
  const 앞선답 = 마지막사람 > 0 && 앞.slice(0, 마지막사람).some((e) => (e.종류 === '답' || e.종류 === '질문') && String(e.글 || '').trim());
  if (앞선답 && 정정글.length <= 정정최대글자 && 정정인가(정정글)) {
    const 사이답 = 앞.slice(마지막사람 + 1).filter((e) => (e.종류 === '답' || e.종류 === '질문') && String(e.글 || '').trim()).length;
    if (사이답 <= 1) return '정정_직후_재발';
  }
  // 직전: 마지막 사람 말 · 앞선 답 글 이후
  for (let i = 앞.length - 1; i >= 0; i--) {
    const e = 앞[i];
    if (e.종류 === '사람' || ((e.종류 === '답' || e.종류 === '질문') && String(e.글 || '').trim())) break;
    if (e.종류 === '곁세션') return '곁세션_전달';
    if (e.종류 === '백그라운드') return '백그라운드_알림';
  }
  // 두 턴(사람 말 둘) 안의 압축
  let 사람수 = 0;
  for (let i = 앞.length - 1; i >= 0; i--) {
    const e = 앞[i];
    if (e.종류 === '압축') return '문맥_압축_직후';
    if (e.종류 === '사람' && ++사람수 > 2) break;   // 압축 뒤 첫째 · 둘째 사람 말의 답까지

  }
  return '일반';
}

// ── 기록 읽기 ───────────────────────────────────────────────────────────────

const 객체 = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const 곁도구 = /^(?:Agent|Task|SendMessage|send_message|invoke_subagent|spawn_agent|send_input|delegate|subagent|mcp__.*(?:send_message|subagent).*)$/i;
const 질문도구 = /^(?:AskUserQuestion|ask_question|ask_user|ask_user_question|request_user_input|request_user_input_async|askuserquestion)$/i;

function 글모음(v, 깊이 = 0) {
  if (깊이 > 6 || v == null) return [];
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap((x) => 글모음(x, 깊이 + 1));
  if (객체(v)) {
    const 결과 = [];
    for (const [k, x] of Object.entries(v)) {
      if (/^(?:multiSelect|multi_select|id|type|header)$/i.test(k)) continue;
      결과.push(...글모음(x, 깊이 + 1));
    }
    return 결과;
  }
  return [];
}

function 물음글(입력) {
  if (typeof 입력 === 'string') { try { 입력 = JSON.parse(입력); } catch { return 입력; } }
  const 줄 = [];
  const qs = 객체(입력) && Array.isArray(입력.questions) ? 입력.questions : null;
  if (qs) {
    for (const q of qs) {
      if (!객체(q)) continue;
      for (const k of ['title', 'question']) if (typeof q[k] === 'string' && q[k].trim()) 줄.push(q[k]);
      for (const o of Array.isArray(q.options) ? q.options : []) {
        const 이름 = typeof o === 'string' ? o : [o?.label, o?.description].filter((x) => typeof x === 'string').join(' — ');
        if (이름) 줄.push(`- ${이름}`);
      }
    }
    return 줄.join('\n');
  }
  return 글모음(입력).join('\n');
}

function 블록글(내용) {
  if (typeof 내용 === 'string') return 내용;
  if (!Array.isArray(내용)) return '';
  return 내용.filter((b) => 객체(b) && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
}

function 도구사건(내용) {
  const 결과 = [];
  if (!Array.isArray(내용)) return 결과;
  for (const b of 내용) {
    if (!객체(b) || b.type !== 'tool_use' || typeof b.name !== 'string') continue;
    if (질문도구.test(b.name)) 결과.push({ 종류: '질문', 글: 물음글(b.input) });
    else if (곁도구.test(b.name)) 결과.push({ 종류: '곁세션', 글: '' });
  }
  return 결과;
}

function 사람줄사건(글) {
  const s = String(글 || '');
  if (/^\s*<task-notification>|^\s*<SYSTEM_MESSAGE>|Background (?:task|command|job)[^\n]*(?:completed|finished|exited)/i.test(s)) return { 종류: '백그라운드', 글: '' };
  if (/^\s*<CONTEXT_SUMMARY>|This session is being continued from a previous conversation/i.test(s)) return { 종류: '압축', 글: '' };
  if (/^\s*<(?:subagent_notification|peer_message|agent_message|teammate[-_]message)\b|^\s*\[(?:from|peer)\s/i.test(s)) return { 종류: '곁세션', 글: '' };
  return { 종류: '사람', 글: s };
}

function 클로드사건(o) {
  if (!객체(o) || o.isSidechain === true) return [];
  if (o.type === 'system' && (o.subtype === 'compact_boundary' || o.compactMetadata)) return [{ 종류: '압축', 글: '' }];
  if (o.type === 'assistant') {
    // 앱이 대신 쓴 답(사용 한도 · API 오류 알림, model <synthetic>)은 AI의 말이 아니다
    if (o.isApiErrorMessage === true || o.message?.model === '<synthetic>') return [];
    const 내용 = o.message?.content;
    const 결과 = [];
    const 글 = 블록글(내용);
    if (글.trim()) 결과.push({ 종류: '답', 글 });
    결과.push(...도구사건(내용));
    return 결과;
  }
  if (o.isCompactSummary === true) return [{ 종류: '압축', 글: '' }];
  const 입력 = 사용자입력자리(o);
  if (!입력) return [];
  const 원 = 입력.원;
  const 본문 = 블록글(입력.본문);
  if (객체(원)) {
    if (원.kind === 'human') return [사람줄사건(본문)];
    if (원.kind === 'task-notification') return [{ 종류: '백그라운드', 글: '' }];
    if (원.kind === 'peer' || /agent|teammate|channel/i.test(String(원.kind))) return [{ 종류: '곁세션', 글: '' }];
    return [];
  }
  if (원 !== undefined || !입력.사용자줄 || o.isMeta === true) return [];
  if (Array.isArray(입력.본문) && 입력.본문.some((b) => 객체(b) && b.type === 'tool_result')) return [];
  if (!본문.trim()) return [];
  return [사람줄사건(본문)];   // origin 칸이 없던 옛 기록의 사람 말
}

const 그대로 = (행) => ({ 행 });
function 어댑터사건(o, 형식) {
  const r = 어댑터판정(o, 형식, 그대로, (v) => String(v));
  const 행 = r && r.행;
  if (!행) return [];
  if (행.type === 'user') return [사람줄사건(블록글(행.message?.content))];
  if (행.type === 'assistant') {
    const 결과 = [];
    const 글 = 블록글(행.message?.content);
    if (글.trim()) 결과.push({ 종류: '답', 글 });
    return 결과;
  }
  return [];
}

function 코덱스사건(o) {
  if (!객체(o)) return [];
  const p = 객체(o.payload) ? o.payload : {};
  if (o.type === 'compacted' || (o.type === 'event_msg' && p.type === 'context_compacted')
    || (o.type === 'event_msg' && p.type === 'item_completed' && p.item?.type === 'ContextCompaction')
    || (o.type === 'response_item' && p.type === 'compaction')) return [{ 종류: '압축', 글: '' }];
  if (o.type === 'inter_agent_communication_metadata') return [{ 종류: '곁세션', 글: '' }];
  if (o.type === 'event_msg' && p.type === 'item_completed' && ['CollabAgentToolCall', 'SubAgentActivity'].includes(p.item?.type)) return [{ 종류: '곁세션', 글: '' }];
  if (o.type === 'response_item' && (p.type === 'function_call' || p.type === 'custom_tool_call') && typeof p.name === 'string') {
    if (질문도구.test(p.name)) return [{ 종류: '질문', 글: 물음글(p.arguments ?? p.input) }];
    if (곁도구.test(p.name)) return [{ 종류: '곁세션', 글: '' }];
  }
  return 어댑터사건(o, 'Codex');
}

function 제미나이사건(o) {
  if (!객체(o)) return [];
  if (o.type === 'SYSTEM_MESSAGE' || (o.type === 'USER_INPUT' && o.source !== 'USER_EXPLICIT')) {
    const 글 = typeof o.content === 'string' ? o.content : '';
    return [/CONTEXT_SUMMARY|summar(?:y|ized)/i.test(글) ? { 종류: '압축', 글: '' } : { 종류: '백그라운드', 글: '' }];
  }
  if (o.type === 'CHECKPOINT') return [{ 종류: '압축', 글: '' }];
  if (o.type === 'PLANNER_RESPONSE' && Array.isArray(o.tool_calls)) {
    const 앞 = 어댑터사건({ ...o, tool_calls: undefined }, 'Antigravity');
    const 도구 = [];
    for (const c of o.tool_calls) {
      if (!객체(c) || typeof c.name !== 'string') continue;
      if (질문도구.test(c.name)) 도구.push({ 종류: '질문', 글: 물음글(c.args) });
      else if (곁도구.test(c.name)) 도구.push({ 종류: '곁세션', 글: '' });
    }
    return [...앞, ...도구];
  }
  return 어댑터사건(o, 'Antigravity');
}

/** 기록 한 줄 → 사건들. 형식: 'Claude'(또는 없음) · 'Codex' · 'Antigravity' */
function 사건뽑기(o, 형식) {
  if (형식 === 'Codex') return 코덱스사건(o);
  if (형식 === 'Antigravity') return 제미나이사건(o);
  return 클로드사건(o);
}

/** 기록 첫 줄로 형식을 짐작한다(--파일로 하나만 줄 때). */
function 형식짐작(첫줄) {
  let o;
  try { o = JSON.parse(첫줄); } catch { return 'Claude'; }
  if (o?.type === 'session_meta' || (객체(o?.payload) && typeof o?.type === 'string' && /^(?:event_msg|response_item|turn_context)$/.test(o.type))) return 'Codex';
  if (typeof o?.source === 'string' && ('step_index' in o || /^(?:USER_INPUT|PLANNER_RESPONSE|SYSTEM_MESSAGE|CHECKPOINT)$/.test(o.type))) return 'Antigravity';
  return 'Claude';
}

/**
 * 한 기록 파일을 훑는다 → { 형식, 답수, 유출: [{ 줄, 종류, 문맥, 갈래, 발췌, 한글비율, 영문단어수 }], 깨진줄 }
 * Codex는 같은 답이 두 사건(agent_message · AgentMessage)으로 겹쳐 오므로 바로 앞 같은 종류와 같은 글은 한 번만 센다
 * (Codex만 — Claude가 도구 호출 앞뒤로 같은 말을 두 번 한 것은 두 답이다).
 */
function 기록분석(파일, 형식) {
  const 글 = fs.readFileSync(파일, 'utf8');
  const 줄들 = 글.split('\n');
  const 정한형식 = 형식 || 형식짐작(줄들.find((l) => l.trim()) || '');
  const 사건들 = [];
  const 결과 = { 형식: 정한형식, 답수: 0, 유출: [], 깨진줄: 0 };
  const 마지막글 = new Map();
  줄들.forEach((줄, i) => {
    if (!줄.trim()) return;
    let o;
    try { o = JSON.parse(줄); } catch { 결과.깨진줄++; return; }
    for (const e of 사건뽑기(o, 정한형식)) {
      if (정한형식 === 'Codex' && (e.종류 === '답' || e.종류 === '질문' || e.종류 === '사람')) {
        const 앞글 = 마지막글.get(e.종류);
        마지막글.set(e.종류, e.글);
        if (앞글 === e.글 && 사건들.length && 사건들[사건들.length - 1].종류 === e.종류) continue;
      }
      if (e.종류 === '답' || e.종류 === '질문') {
        결과.답수++;
        const 판 = 영어답판정(e.글, { 선택지: e.종류 === '질문' });
        if (판.유출) {
          결과.유출.push({ 줄: i + 1, 종류: e.종류, 문맥: 문맥분류(사건들, e), 갈래: 판.갈래, 발췌: 판.발췌, 한글비율: 판.한글비율, 영문단어수: 판.영문단어수 });
        }
      }
      사건들.push({ 종류: e.종류, 글: e.종류 === '사람' ? e.글 : (e.종류 === '답' || e.종류 === '질문' ? e.글 : '') });
    }
  });
  return 결과;
}

module.exports = { 자연어정제, 영어답판정, 문맥분류, 사건뽑기, 기록분석, 형식짐작, 비밀가리기, 연락처가리기, 메일가리기, 문맥갈래, 정정말, 정정인가 };
