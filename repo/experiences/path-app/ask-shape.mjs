// PATH 「물어보기」(AI 상담)와 「사람 연결」의 꼴. 순수 자료와 함수만 둔다:
// 브라우저(앱) · SYNK-talk synk-path 번들(ask · handoff_brief) · Workspace 회사 서버(PATH 상담함)가 같은 바이트로 요청 몸 · 모델 출력 · 넘김 건을 검사한다.
// 설계: docs/디자인/PATH_유학앱_20261120/AI상담_설계.md. 서명과 해시는 부르는 쪽이 한다(여기에는 정해진 문자열 꼴만 둔다).
import { serverMask, SERVER_TOKEN, digitSet, numberReadings, dateParts, dateLike, HIDDEN_SRC, halfWidth } from './translate-shape.mjs';
import { ID_RE, MAX_TOPIK, MAX_FUNDS_WON, EDUCATION_IDS, isDay } from './study-shape.mjs';

export const ASK_PROMPT_VERSION = 'path-ask-v1';
/** 물어보기 동의 문장의 판. 화면 문장을 바꾸면 올린다. 서버는 이 판만 받는다. */
export const ASK_CONSENT_VERSION = 1;
/** 사람 연결(Workspace로 보내기) 동의 문장의 판. */
// 2: 동의 글에 「Claude가 내 글이 위험을 알리는지 본다」를 더했다(11-28). 1로 동의한 기록은 없다(상담함을 한 번도 켜지 않았다).
export const CASE_CONSENT_VERSION = 2;
export const ASK_LANGS = Object.freeze(['ko', 'mn', 'en']);
/** 답 갈래. 근거는 fact(찾음)와 app_help에만 요구한다. */
export const ANSWER_TYPES = Object.freeze(['fact', 'clarify', 'refer', 'app_help', 'safety']);
/** 사람이 들어오는 갈래. none은 사람 없음. */
export const KINDS = Object.freeze(['none', 'urgent', 'act', 'synk', 'stuck']);
/** 넘김 요약을 거쳐 증표로 들어오는 갈래. urgent는 고정 꼴로 바로 간다. */
export const HANDOFF_KINDS = Object.freeze(['act', 'synk', 'stuck']);
export const CASE_KINDS = Object.freeze(['urgent', 'act', 'synk', 'stuck']);
/** 14~17세가 직접 고르는 짧은 연결 양식의 갈래. */
export const TEEN_KINDS = Object.freeze(['act', 'synk']);
// paused: 전체 하루 몫이나 하루 사용량 상한에 닿아 오늘은 모두에게 쉰다(다음 UTC 자정에 다시 연다). unavailable은 스위치 · 키가 없을 때다.
export const ASK_STATUSES = Object.freeze(['done', 'blocked', 'refused', 'limit', 'paused', 'busy', 'unavailable', 'urgent', 'done_before']);

export const MAX_QUESTION_CHARS = 1000;
export const HISTORY_TURNS = 8;
export const MAX_HISTORY_CHARS = 6000;
export const BRIEF_TURNS = 40;
export const MAX_BRIEF_CHARS = 20000;
export const MAX_ANSWER_CHARS = 1500;
export const MAX_CITES = 8;
export const MAX_REQUEST_BYTES = 96 * 1024;
export const MAX_NOTE_CHARS = 1000;
export const MAX_BRIEF_LINE = 300;
export const MAX_TASKS = 8;
export const MAX_EDITS = 10;
/** 서버가 붙이는 AI 답 서명과 연결 증표의 꼴 이름. 판이 바뀌면 옛 서명은 받지 않는다. */
export const ANSWER_SIG_PREFIX = 'path-ask-answer.v2';
export const TICKET_PREFIX = 'path-case-ticket.v1';
export const TICKET_TTL_MS = 10 * 60 * 1000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIG_RE = /^[A-Za-z0-9_-]{43}$/; // HMAC-SHA256 base64url(패딩 없음)
const HEX64_RE = /^[0-9a-f]{64}$/;

const fault = (code) => Object.assign(new Error(code), { code });
const plain = (v) => { if (v === null || typeof v !== 'object' || Array.isArray(v)) return false; const p = Object.getPrototypeOf(v); return p === null || Object.getPrototypeOf(p) === null; };
const exactKeys = (v, keys) => plain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const someKeys = (v, required, optional = []) => plain(v) && required.every((k) => Object.hasOwn(v, k)) && Object.keys(v).every((k) => required.includes(k) || optional.includes(k));
const chars = (s) => [...s].length;
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// 남기지 않는 글자: 번역 초안과 같은 목록(제어 문자 · 폭 없는 글자 · 양방향 덮어쓰기 · 소프트 하이픈 · 변형 선택자 · 태그 문자 …)에서 줄바꿈만 뺀다.
const HIDDEN_RE = new RegExp(`(?!\\n)${HIDDEN_SRC}`, 'gu');

/** 글을 다듬는다: NFC, 탭 · 세로 탭 · 쪽 넘김은 빈칸으로(표의 칸이 붙지 않게), 숨은 글자 지우기, 전각 숫자 · 라틴 글자는 반각으로,
 * 줄바꿈은 세 줄까지 연달아, 앞뒤 빈칸 지우기. */
export function cleanText(text) {
  // 줄마다 앞뒤 빈칸을 먼저 지우고 빈 줄을 줄인다(두 번 다듬어도 같은 글이 되게).
  // 숨은 글자를 지운 뒤 다시 NFC로 맞춘다(글자와 결합 부호 사이에 폭 없는 글자가 끼어 있던 글 — 두 번 다듬어도 같은 글이 되게).
  return halfWidth(String(text ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\t\v\f]/g, ' ').replace(HIDDEN_RE, '').normalize('NFC')).replace(/[ \t]+/g, ' ')
    .split('\n').map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
const goodText = (v, max, min = 1) => typeof v === 'string' && v === cleanText(v) && chars(v) >= min && chars(v) <= max;

/* ── 번호 가리기 ── 앱이 보내기 전에, SYNK-talk과 Workspace가 받은 뒤에 같은 함수로 가린다. 되돌릴 값은 두지 않는다(⟦R0⟧).
 * 몽골 주민등록번호(글자 둘 + 숫자 여덟)는 번역 초안의 검사를 그대로 쓴다.
 * 여권번호: 영문 한두 자 + 숫자 일곱 · 여덟 자(몽골 · 한국 여권, 소문자로 써도), 한국 차세대 여권(영문 + 숫자 셋 + 영문 + 숫자 넷, 예 M123A4567).
 *   앞에 라틴 글자나 숫자가 붙어 있으면 보지 않는다. 한글 · 키릴 뒤(「여권번호E12345678」)는 가린다. 뒤는 숫자만 막는다. 사이 글자로 줄바꿈은 받지 않는다.
 *   사이 빈칸은 모든 가로 공백(좁은 줄바꿈 방지 공백 U+202F 포함)을 받는다.
 *   여권 낱말(passport · паспорт · 여권 · 여권 번호 · 전자여권번호, 앞에 글자가 붙으면 낱말이 아니다 「참여권」) 뒤는 passportAfterLabel이 읽는다:
 *   번호 칸 표시(no · number · дугаар · 번호 · 쌍점 · 줄표)와 낱말(is · are · was), 괄호 설명(안의 여권 꼴 번호는 가린다)을 건너뛰고, 줄을 넘은 번호(「여권번호: M」 / 「12345678」)와
 *   숫자 묶음 둘(「Passport M1234 5678」)을 받는다. 첫 묶음이 일곱 · 여덟 자이면 거기서 끝내 다음 칸 숫자(「E1234567 2 adults」의 인원수)를 남긴다.
 *   여권 낱말 뒤에서는 날짜 꼴이어도 가린다(「Passport no. is ab 20250315」, 「renew your passport」 / 「by 20250315」의 기한도 가려진다 — 더 가리는 쪽,
 *   유호님 11-30 「새는 것만 고치기」).
 *   여권 낱말이 없을 때도 영문 소문자 두 자 + 빈칸 + 날짜 꼴은 남긴다(「apply by 20250315」). 이때 같은 줄 앞 24자 안에 여권 낱말이 있으면
 *   (자리표 · 문장 끝에서 끊긴다, 「no.」의 점은 끊지 않는다) 가린다.
 * 한국 주민 · 외국인등록번호: 숫자 여섯 + (줄표) + 1~8로 시작하는 숫자 일곱. 겹치는 후보는 합쳐 가린다. 앞뒤는 숫자만 막는다(위 첨자 숫자는 막지 않는다). 뒷자리 일곱 사이
 *   어디든 빈칸 · 탭 하나씩(표 칸이 빈칸이 된 꼴, 「900101-123 4567」 · 「900101-1 234567」)을 받는다.
 * 줄마다 따로 본다(번호가 두 줄로 갈린 꼴은 번역 초안의 가리기가 이어 본다). */
// 자리표 괄호 안(「⟦E1234567⟧」)도 가린다(자리표 ⟦R0⟧은 이 꼴이 아니다). 줄표는 모든 줄표 글자(비분리 하이픈 U+2011 따위)를 받는다.
// [1] 글자, [2] 글자 뒤 구분, [3] 숫자(일곱 · 여덟 자 뒤 줄표 묶음은 passportRunLength가 잇는다 「E1234567-8」).
const PASSPORT_RE = /(?<![\p{Script=Latin}\d])(?:([A-Z]{1,2})([\p{Zs}\t\p{Pd}])?(\d{7,8}(?:\p{Pd}\d+)?)|[A-Z]\d{3}[A-Z]\d{4})(?!\d)/giu;
// 여권 낱말(「passport's」, 「여권의 번호는」처럼 소유 · 조사가 붙은 꼴 포함)과 그 뒤 표제(번호 칸 표시 · 괄호 설명 · 쌍점 · 줄표).
// 괄호 설명(둥근 · 전각 · 네모 괄호, 200자까지, 줄을 넘어도, 안에 괄호 한 겹까지)은 안에 숫자가 있어도 건너뛰고(「passport (2024년 발급) M123-4567」),
// 표제 안의 여권 꼴 번호는 PASSPORT_HEAD_RE가 먼저 가린다(「passport (no. M123-4567) B2」 · 「passport [no. M123-4567]」).
const PASSPORT_WORD = '(?<![\\p{L}])(?:passport(?:[\'’]s)?|паспорт\\p{Script=Cyrillic}*(?!\\p{Script=Cyrillic})|(?:전자[\\p{Zs}]*)?여권(?:의)?(?:[\\p{Zs}]*번호)?(?:는|은|가|이|란|을|를)?)';
// 몽골어 낱말의 어미는 키릴 글자만 받고, 키릴 글자가 끝나는 자리에서만 낱말이 끝난다(붙여 쓴 「дугаардугаар…」를 여러 갈래로 나눠 읽지 않게. 「Паспортын дугаарM123-4567」 · 「дугаарNo. M123-4567」). 낱말 꼴 표시만 뒤 글자를 막는다(「Passport note」는 표시가 아니다. 점이 붙은 「no.」는 「no.is」처럼 붙어 써도 표시다). 괄호 · 기호 바로 뒤에 붙은 번호(「passport (current)M123-4567」)도 읽는다.
const PASSPORT_FILL = '(?:[\\p{Zs}\\t]*(?:[(（](?:[^()（）]|[(（][^()（）]{0,200}[)）]){0,200}[)）]|\\[(?:[^\\[\\]]|\\[[^\\[\\]]{0,200}\\]){0,200}\\]|[:：#№\\p{Pd}]|no\\.|дугаар\\p{Script=Cyrillic}*(?!\\p{Script=Cyrillic})|(?:no|number|is|are|was)(?![\\p{L}])))*';
// [1] 낱말부터 글자 앞까지, [2] 글자, [3] 글자 뒤 구분, [4] 숫자 묶음들.
// 표제와 글자 사이: 기호 다섯 자까지, 빈칸은 몇 자든(「Passport:      M1234567」).
const PASSPORT_LABELED_RE = new RegExp(`(${PASSPORT_WORD}${PASSPORT_FILL}(?:[\\p{Zs}\\t]*[^\\p{L}\\p{N}\\p{Zs}\\t]){0,5}[\\p{Zs}\\t]*)([A-Z]{1,2})([\\p{Zs}\\t\\p{Pd}]|\\n)?(\\d+(?:[\\p{Zs}\\t\\p{Pd}]\\d+)*)`, 'giu');
const PASSPORT_HEAD_RE = new RegExp(`(${PASSPORT_WORD})(${PASSPORT_FILL})`, 'iuy');
// 여권 낱말이 나오는 자리마다 따로 읽는다(괄호 안의 낱말 「Passport [PassportM123-4567]」을 바깥 표제가 삼키지 않게).
const PASSPORT_WORD_RE = new RegExp(PASSPORT_WORD, 'giu');
const PASSPORT_LABELED_AT = new RegExp(PASSPORT_LABELED_RE.source, 'iuy');
// 표제 안에서 글자 · 숫자는 괄호 설명에만 있으므로 표제 전체에서 여권 꼴 번호를 찾는다. 한글 · 키릴 글자 뒤에 붙은 번호도 본다(「(이전 여권번호M1234 5678)」).
// 글자 뒤 구분은 표제 뒤 번호와 같이 줄바꿈도 받는다(「Passport (E」 / 「1234567-8)」).
const PASSPORT_IN_HEAD_RE = /(?<![\p{Script=Latin}\d])([A-Z]{1,2})([\p{Zs}\t\p{Pd}]|\n)?(\d+(?:[\p{Zs}\t\p{Pd}]\d+)*)/giu;
/** 여권 낱말 뒤의 번호에서 숫자 부분의 길이: 숫자 묶음을 일곱 · 여덟 자가 될 때까지 잇는다. 일곱 자를 넘긴 뒤에는 줄표로 이어진 묶음만 붙인다
 * (「E1234567-8」은 잇고 「E1234567 2 adults」의 인원수는 남긴다). 일곱 자가 안 되면 -1. 여권 낱말 뒤에서는 날짜 꼴이어도 가린다. */
function passportRunLength(run) {
  const parts = run.split(/([\p{Zs}\t\p{Pd}])/u);
  let digits = 0, used = 0;
  for (let k = 0; k < parts.length; k += 2) {
    const group = parts[k], sep = k > 0 ? parts[k - 1] : '';
    if (digits + group.length > 8 || (digits >= 7 && !/\p{Pd}/u.test(sep))) break;
    digits += group.length;
    used += sep.length + group.length;
    if (digits === 8) break;
  }
  return digits < 7 ? -1 : used;
}
// 여권 낱말이 없는 꼴의 날짜 예외와 갈린 번호: 여권 표제(낱말과 뒤의 no. · 괄호 설명 따위)가 끝난 자리부터 60자 안인지 본다. 표제 길이는 세지 않는다.
// 범위는 문장 끝(. ! ? 뒤에 빈칸 · 줄바꿈 · 글 끝)에서 끊긴다. 「no.is」처럼 붙은 점은 끊지 않는다(「Passport: E1234567, ab 20250315」).
const SENTENCE_END = /[.!?](?=[\p{Zs}\t\n]|$)/u;
// 60자는 글자(코드 포인트)로 센다(그림 글자 「📌」도 한 자).
// 표제 안에서 시작하는 후보도 가깝다(번호 칸 표시 「no」가 번호 글자 「NO1234-567」을 표제로 읽은 꼴).
const labelNear = (s, heads, at) => heads.some(([w, e]) => (w < at && at < e) || (e <= at && at - e <= 120 && [...s.slice(e, at)].length <= 60 && !SENTENCE_END.test(s.slice(e, at))));
// 같은 범위에 여권 낱말이 있으면, 표제로 바로 이어지지 않은 자리의 갈린 번호도 가린다(「Passport notes M123-4567」). 숫자 사이 구분이 하나 이상인 꼴만 본다
// (갈리지 않은 꼴은 PASSPORT_RE가 본다).
const PASSPORT_SPLIT_RE = /(?<![\p{Script=Latin}\d])([A-Z]{1,2})([\p{Zs}\t\p{Pd}])?(\d+(?:[\p{Zs}\t\p{Pd}]\d+)+)/giu;
// 한국 주민 · 외국인등록번호: 숫자 묶음이 시작하는 자리마다 후보를 찾는다.
const KR_ID_AT = /\d{6}\s?\p{Pd}?\s?[1-8](?:[\p{Zs}\t]?\d){6}(?!\d)/uy;
/** 번호 후보의 자리(시작, 끝)를 모두 같은 원문에서 찾는다. 한 검사가 먼저 가려 다른 검사가 볼 숫자를 지우는 일이 없게
 * (「Passport M12 345678 1 900101-1234567」 · 「접수번호 123456-1 900101-1234567」), 겹치거나 맞닿은 자리는 합쳐 함께 가린다. 곁의 값이 함께 가려질 수 있다. */
function idSpans(s) {
  const spans = [];
  const add = (x, n) => { if (n > 0) spans.push([x, x + n]); };
  for (let i = 0; i < s.length; i++) {
    if (!/\d/.test(s[i]) || (i > 0 && /\d/.test(s[i - 1]))) continue;
    KR_ID_AT.lastIndex = i;
    const m = KR_ID_AT.exec(s);
    if (m) add(i, m[0].length);
  }
  const passportAt = (x, letters, gap = '', run) => { const n = passportRunLength(run); if (n >= 0) add(x, letters.length + gap.length + n); };
  const heads = [];
  for (const w of s.matchAll(PASSPORT_WORD_RE)) {
    PASSPORT_HEAD_RE.lastIndex = w.index;
    const h = PASSPORT_HEAD_RE.exec(s);
    if (h) heads.push([w.index, w.index + h[0].length]);
    if (h) for (const r of h[2].matchAll(PASSPORT_IN_HEAD_RE)) passportAt(w.index + h[1].length + r.index, r[1], r[2], r[3]);
    PASSPORT_LABELED_AT.lastIndex = w.index;
    const m = PASSPORT_LABELED_AT.exec(s);
    if (m) passportAt(w.index + m[1].length, m[2], m[3], m[4]);
  }
  for (const m of s.matchAll(PASSPORT_SPLIT_RE)) if (labelNear(s, heads, m.index)) passportAt(m.index, m[1], m[2], m[3]);
  for (const m of s.matchAll(PASSPORT_RE)) {
    const keep = /^[a-z]{2}[\p{Zs}\t]\d{8}$/u.test(m[0]) && dateLike(m[0].slice(-8)) && !labelNear(s, heads, m.index);
    if (keep) continue;
    if (m[1]) passportAt(m.index, m[1], m[2], m[3]);
    else add(m.index, m[0].length);
  }
  return spans.sort((x, y) => x[0] - y[0]);
}
function maskSpans(s, spans) {
  let out = '', at = 0, cur = null;
  for (const [x, y] of spans) {
    if (cur && x <= cur[1]) { cur[1] = Math.max(cur[1], y); continue; }
    if (cur) { out += s.slice(at, cur[0]) + SERVER_TOKEN; at = cur[1]; }
    cur = [x, y];
  }
  if (cur) { out += s.slice(at, cur[0]) + SERVER_TOKEN; at = cur[1]; }
  return out + s.slice(at);
}
// 한국 · 여권 번호를 먼저 가리고 몽골 등록번호를 본다(등록번호 검사가 「AB 900101-12」처럼 주민번호 앞자리를 가져가지 않게).
// 한 번 가린 글을 다시 가려도 같아야 한다(여권 자리표 뒤에 붙은 등록번호처럼 앞 번호를 가린 뒤에야 보이는 번호가 있고, 가린 번호가 짧아져
// 여권 표제 60자 안에 드는 번호도 있다). 바뀌지 않을 때까지 되풀이한다. 가릴 때마다 글이 짧아지고 60자 범위가 자리표로 차므로 몇 번 안에 멈춘다(32번이 끝).
export function maskAsk(text) {
  let s = String(text ?? '');
  for (let k = 0; k < 32; k++) {
    const next = serverMask(maskSpans(s, idSpans(s)).split('\n')).join('\n');
    if (next === s) break;
    s = next;
  }
  return s;
}
export const MASK_TOKEN = SERVER_TOKEN;
/** 가린 뒤에도 번호 꼴이 남았는지(서버가 받은 글의 재확인). */
export const hasIdNumber = (text) => maskAsk(text) !== String(text ?? '');

/* ── 위험 판정 ── 학생 글의 위험을 낱말 목록으로 짐작하지 않는다(유호님 11-28 「낱말 판정 없애기」).
 * 판정은 모델(SYNK-talk의 만들기 · 검사, Workspace의 번역 부르기)이 한다. 모델이 못 보면 앱은 「위험해요」로 가는 한 줄을 늘 붙이고,
 * Workspace는 그 글을 「위험 확인 필요」로 올려 사람이 읽는다. */

/* ── 숫자 대조 ── 답 속 숫자가 근거(인용 항목의 글) · 질문 · 학생 조건에 있는지 본다. 0과 1은 보지 않는다(「한 번」 · 「1년」 따위).
 * 천 단위 쉼표를 지우고, 억 · 천만 · 백만 · 십만 · 만 · сая(백만) · мянга(천) · million · thousand를 곱해 같은 금액을 같은 숫자로 센다.
 * 단위 앞의 소수는 점 · 쉼표 둘 다 받는다(「1,5 сая」 = 150만). 「2 сая 500 мянга」는 한 수다.
 * 한국어 금액은 억 · 만 · 천 · 백 · 십을 차례로 읽어 한 수로 센다(「1억 2천만」, 「82만 5천 원」, 「5천 500원」, 「2천 3백만」).
 *   단위 하나뿐인 금액(「3만」, 「5백」)은 뒤에 금액 · 사람 낱말, 조사, 숫자, 문장 부호, 글 끝이 올 때만 단위다(「TOPIK 3만 있어도」의 「만」은 「오직」).
 *   「원」 뒤에 「하 · 합 · 한 · 해 · 했 · 할 · 함」이 붙으면 「원하다」다(「3만 원합니다」 · 「원하므로」). 「원하고」만 「원 + 하고」로 읽는다.
 *   금액은 줄을 넘지 않는다. 같거나 더 큰 단위가 다시 나오면 다음 금액이다(「3만 4만 원」은 두 금액).
 * 시각은 시로 읽는다: 「14:00」 = 14, 「14:30」 = 14 30, 「오후 2시」 = 14시, 「2 pm」 = 14. */
const MAN_OK = /^\s*(?:원(?!하(?!고)|합|한|해|했|할|함)|명|개|건|투그릭|달러|위안|엔|₩|₮|\$|이상|이하|미만|초과|정도|가량|쯤|넘|이|을|를|은|는|의|에|도|씩|\d|[.,!?)\]]|$)/u;
const UNIT = [['сая', 1e6], ['мянга', 1e3], ['million', 1e6], ['thousand', 1e3]];
const KO_SMALL = { 천: 1e3, 백: 1e2, 십: 10 };
const NUM = '(\\d+(?:[.,]\\d+)?)';
const num = (n) => Number(String(n).replace(',', '.'));
const KO_PART = /(\d+(?:[.,]\d+)?)[ \t]*(억|천만|백만|십만|만|천|백|십)/g;
const KO_AMOUNT = /(?<![\d.,])((?:\d+(?:[.,]\d+)?[ \t]*(?:억|천만|백만|십만|만|천|백|십)[ \t]*)+)(?:(\d{1,4})(?=[ \t]*(?:원|명|투그릭|달러|위안|엔)))?/g;
const KO_RANK = { 억: 5, 천만: 4, 백만: 4, 십만: 4, 만: 4, 천: 3, 백: 2, 십: 1 };
/** 「82만 5천」 → [825000], 「3만 4만」 → [30000, 40000]. 작은 단위(천 · 백 · 십)는 모아 두었다가 큰 단위(만 · 억)에 곱한다.
 * 「천만 · 백만 · 십만」은 작은 단위 + 만이다. 같거나 더 큰 단위가 다시 나오면 다음 금액이다. */
function koAmounts(expr, trail) {
  const out = [];
  let total = 0, cur = 0, last = 9, open = false;
  const close = () => { if (open) out.push(Math.round(total + cur)); total = 0; cur = 0; open = false; };
  for (const [, n, u] of expr.matchAll(KO_PART)) {
    // 「천만 · 백만 · 십만」은 앞에 작은 단위가 모여 있으면 그 작은 단위(천 · 백 · 십)로 차례를 본다(「2천 3백만」은 한 금액).
    const rank = u.length === 2 && last <= 3 ? KO_RANK[u[0]] : KO_RANK[u];
    if (rank >= last) close();
    const v = num(n);
    if (KO_SMALL[u]) cur += v * KO_SMALL[u];
    else if (u === '만') { total += (cur + v) * 1e4; cur = 0; }
    else if (u === '억') { total += (cur + v) * 1e8; cur = 0; }
    else { total += (cur + v * KO_SMALL[u[0]]) * 1e4; cur = 0; }
    last = KO_RANK[u]; open = true;
  }
  if (trail) cur += Number(trail);
  close();
  return out;
}
function expandUnits(text) {
  let s = String(text ?? '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  // 시각: 24시로 읽는다. 「오전 · 오후 N시」, 「N(:MM) am · pm」(12 am = 0시, 12 pm = 12시), 「HH:MM」. 분이 00이면 시만, 아니면 시와 분.
  const h24 = (h, ap) => { h = Number(h) % 12; return ap === 'p' ? h + 12 : h; };
  const hm = (h, mm) => (!mm || mm === '00' ? ` ${h} ` : ` ${h} ${Number(mm)} `);
  s = s.replace(/(오전|오후)\s*(\d{1,2})\s*시/g, (m, ap, h) => ` ${h24(h, ap === '오후' ? 'p' : 'a')}시`);
  s = s.replace(/(?<![\d:])(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?(?![\p{L}])/giu, (m, h, mm, ap) => hm(h24(h, ap.toLowerCase()), mm));
  s = s.replace(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/g, (m, h, mm) => hm(Number(h), mm));
  // 한국어 금액을 한 수로 읽는다(뒤 단위를 따로 세면 「82만 원」이 근거에 있는 것처럼 보인다).
  s = s.replace(KO_AMOUNT, (m, expr, trail, at, all) => {
    const parts = [...expr.matchAll(KO_PART)];
    if (parts.length === 1 && !trail && parts[0][2] !== '억' && !MAN_OK.test(all.slice(at + m.length))) return m;
    return ` ${koAmounts(expr, trail).join(' ')} `;
  });
  // 몽골 금액: 「2 сая 500 мянга(н)」.
  s = s.replace(new RegExp(`(?<![\\d.,])${NUM}\\s*сая\\s*${NUM}\\s*мянга`, 'giu'), (m, a, b) => ` ${Math.round(num(a) * 1e6 + num(b) * 1e3)} `);
  for (const [word, mult] of UNIT) {
    s = s.replace(new RegExp(`(?<![\\d.,])${NUM}\\s*${word}`, 'giu'), (m, n) => ` ${Math.round(num(n) * mult)} `);
  }
  return s;
}
/** 대화 글의 숫자 읽기들(단위를 푼 뒤, 번역 꼴의 따로 읽기 · 이어 읽기). */
const readingsIn = (text) => numberReadings(expandUnits(text));
export function numbersIn(text) { return digitSet(expandUnits(text)); }
/** 답에만 있는 숫자들(0 · 1 제외). 비어 있어야 통과다. 답의 두 읽기 가운데 덜 걸리는 쪽으로 본다. */
export function strayNumbers(answer, allowedTexts) {
  const allowed = new Set();
  for (const t of allowedTexts) for (const n of numbersIn(t)) allowed.add(n);
  const strays = readingsIn(answer).map((r) => [...new Set(r)].filter((n) => n !== '0' && n !== '1' && !allowed.has(n)));
  return strays.reduce((a, b) => (b.length < a.length ? b : a));
}
/* 고친 줄 옮기기의 숫자 거절: 양쪽 모두 숫자로 쓴 수가 서로 다를 때만 막는다(설계 검토 path-shapes-company-20261130 지적 3).
 * 학생은 모델이 한국어로 어떻게 옮길지 고칠 수 없다. 한쪽에만 있는 숫자(「хоёр жил」 ↔ 「2년」, 「3 удаа」 ↔ 「세 번」, 「September」 ↔ 「9월」)는
 * 막지 않고 모델 검사(VET_EDIT)에 맡긴다. 한 수는 다른 쪽에 같은 수(소수부 끝 0은 지우고 — 3.50 = 3.5)가 있거나 그 조각(점으로 나눈 정수)이
 * 모두 있으면 짝이 있다(「6.10」 ↔ 「6월 10일」). 그래서 「3.05」 ↔ 「3.5」는 여기서 막지 않는다(한계, 모델 검사가 본다). */
const unLead = (d) => d.replace(/^0+(?=\d)/, '');
const sameValue = (t) => (t.includes('.') ? t.replace(/\.?0+$/, '') : t);
const piecesOf = (t) => t.split('.').map(unLead);
function unmatched(list, other) {
  const values = new Set(other.map(sameValue)), pieces = new Set(other.flatMap(piecesOf));
  return list.some((t) => !values.has(sameValue(t)) && !piecesOf(t).every((p) => pieces.has(p)));
}
function numbersConflict(source, ko) {
  const a = readingsIn(source), b = readingsIn(ko);
  return a.every((x) => b.every((y) => unmatched(x, y) && unmatched(y, x)));
}

/* ── 학생 조건의 사본 ── 학생이 「내 조건도 함께 보내기」를 켰을 때만 간다. study-shape의 칸 범위를 쓰되 고른 칸만 있어도 받는다. */
export const PROFILE_FIELDS = Object.freeze(['topik', 'gradePct', 'fundsWon', 'education', 'target', 'docs']);
export function checkProfile(p) {
  if (p === null) return null;
  if (!someKeys(p, [], PROFILE_FIELDS) || !Object.keys(p).length) throw fault('ASK_BAD_PROFILE');
  const ok = (k, f) => !Object.hasOwn(p, k) || p[k] === null || f(p[k]);
  if (!ok('topik', (v) => intIn(v, 0, MAX_TOPIK)) || !ok('gradePct', (v) => intIn(v, 0, 100)) || !ok('fundsWon', (v) => intIn(v, 0, MAX_FUNDS_WON))
    || !ok('education', (v) => EDUCATION_IDS.includes(v)) || !ok('target', (v) => typeof v === 'string' && ID_RE.test(v))
    || !ok('docs', (v) => Array.isArray(v) && v.length <= 60 && new Set(v).size === v.length && v.every((d) => typeof d === 'string' && ID_RE.test(d)))) throw fault('ASK_BAD_PROFILE');
  const out = {};
  for (const k of PROFILE_FIELDS) if (Object.hasOwn(p, k)) out[k] = k === 'docs' && Array.isArray(p[k]) ? [...p[k]] : p[k];
  return out;
}
/** 숫자 대조에 쓰는 조건의 글(학생이 스스로 말한 숫자는 답이 되풀이해도 된다). */
// 값마다 「; 」로 띄운다(빈칸으로 이으면 「4 100」이 천 단위 「4100」으로도 읽힌다).
export const profileText = (p) => (p ? [p.topik, p.gradePct, p.fundsWon].filter((v) => Number.isInteger(v)).join('; ') : '');

/* ── 대화 기록 ── 학생 차례는 가린 글, AI 차례는 서버가 서명한 답이다. 서명 확인은 서버가 한다(비밀 열쇠). */
function checkTurn(t) {
  if (!someKeys(t, ['role', 'text'], ['sig', 'at', 'type', 'found', 'ask_where', 'rechecking', 'kind'])) throw fault('ASK_BAD_HISTORY');
  if (t.role === 'student') {
    if (Object.keys(t).length !== 2 || !goodText(t.text, MAX_QUESTION_CHARS)) throw fault('ASK_BAD_HISTORY');
    return { role: 'student', text: t.text };
  }
  if (t.role !== 'ai' || !goodText(t.text, MAX_ANSWER_CHARS) || typeof t.sig !== 'string' || !SIG_RE.test(t.sig) || !intIn(t.at, 0, 8.64e15)
    || !ANSWER_TYPES.includes(t.type) || typeof t.found !== 'boolean' || !(t.ask_where === null || (typeof t.ask_where === 'string' && t.ask_where.length <= 120))
    || typeof t.rechecking !== 'boolean' || !KINDS.includes(t.kind)) throw fault('ASK_BAD_HISTORY');
  return { role: 'ai', text: t.text, sig: t.sig, at: t.at, type: t.type, found: t.found, ask_where: t.ask_where, rechecking: t.rechecking, kind: t.kind };
}
function checkHistory(history, maxTurns, maxChars) {
  if (!Array.isArray(history) || history.length > maxTurns * 2) throw fault('ASK_BAD_HISTORY');
  const out = history.map(checkTurn);
  if (out.reduce((n, t) => n + chars(t.text), 0) > maxChars) throw fault('ASK_BAD_HISTORY');
  return out;
}
/** AI 답 서명에 넣는 정해진 문자열. 서버는 HMAC-SHA256(열쇠, 이 문자열)을 base64url로 붙인다. */
export function answerSigPayload(sub, t) {
  return [ANSWER_SIG_PREFIX, sub, String(t.at), t.type, t.found ? '1' : '0', t.ask_where ?? '', t.rechecking ? '1' : '0', t.kind, t.text].join('\u001F');
}
/** 서명이 맞는 AI 차례 가운데 「사실을 찾지 못했고 물을 곳도 없는」 답의 수(stuck 셈). 서명이 틀린 AI 차례는 부르는 쪽이 먼저 버린다. */
export const unknownCount = (history) => history.filter((t) => t.role === 'ai' && t.type === 'fact' && !t.found && t.ask_where === null && !t.rechecking).length;

/* ── 물어보기 요청 ── 앱은 보내기 전에, 서버는 받은 뒤에 같은 함수로 본다. 정한 꼴과 다르면 code를 단 오류를 던진다. */
export function validateAskRequest(body) {
  if (!someKeys(body, ['request_id', 'lang', 'age', 'consent', 'question', 'history'], ['profile', 'topic'])) throw fault('ASK_BAD_REQUEST');
  if (typeof body.request_id !== 'string' || !UUID_RE.test(body.request_id)) throw fault('ASK_BAD_REQUEST');
  if (!ASK_LANGS.includes(body.lang)) throw fault('ASK_BAD_LANG');
  if (body.age !== 'adult') throw fault('ASK_AGE'); // 첫 판은 만 18세 이상만 AI와 대화한다(결정 11-27)
  if (body.consent !== ASK_CONSENT_VERSION) throw fault('ASK_CONSENT');
  if (!goodText(body.question, MAX_QUESTION_CHARS)) throw fault('ASK_BAD_QUESTION');
  if (hasIdNumber(body.question)) throw fault('ASK_UNMASKED');
  const history = checkHistory(body.history, HISTORY_TURNS, MAX_HISTORY_CHARS);
  if (history.some((t) => t.role === 'student' && hasIdNumber(t.text))) throw fault('ASK_UNMASKED');
  const topic = body.topic ?? null;
  if (!(topic === null || (typeof topic === 'string' && ID_RE.test(topic)))) throw fault('ASK_BAD_REQUEST');
  return { request_id: body.request_id.toLowerCase(), lang: body.lang, age: 'adult', consent: body.consent, question: body.question, history,
    profile: checkProfile(body.profile ?? null), topic };
}

/* ── 모델 출력(만들기) ── JSON 스키마로 묶지만 서버가 다시 본다. */
export const ASK_OUTPUT_SCHEMA = Object.freeze({
  type: 'object', additionalProperties: false,
  required: ['type', 'answer', 'cites', 'found', 'ask_where', 'rechecking', 'kind', 'kind_reason'],
  properties: {
    type: { type: 'string', enum: [...ANSWER_TYPES] }, answer: { type: 'string' }, cites: { type: 'array', items: { type: 'string' } },
    found: { type: 'boolean' }, ask_where: { type: ['string', 'null'] }, rechecking: { type: 'boolean' },
    kind: { type: 'string', enum: [...KINDS] }, kind_reason: { type: 'string' }
  }
});
export function checkAskOutput(out) {
  if (!exactKeys(out, ASK_OUTPUT_SCHEMA.required) || !ANSWER_TYPES.includes(out.type) || !KINDS.includes(out.kind)
    || typeof out.answer !== 'string' || !Array.isArray(out.cites) || out.cites.length > MAX_CITES * 2 || !out.cites.every((c) => typeof c === 'string' && c.length <= 120)
    || typeof out.found !== 'boolean' || !(out.ask_where === null || (typeof out.ask_where === 'string' && out.ask_where.length <= 120))
    || typeof out.rechecking !== 'boolean' || typeof out.kind_reason !== 'string') throw fault('ASK_BAD_OUTPUT');
  const answer = cleanText(out.answer);
  if (!answer || chars(answer) > MAX_ANSWER_CHARS) throw fault('ASK_BAD_OUTPUT');
  return { type: out.type, answer, cites: [...new Set(out.cites)], found: out.found, ask_where: out.ask_where, rechecking: out.rechecking,
    kind: out.kind, kind_reason: cleanText(out.kind_reason).slice(0, 200) };
}

/**
 * 서버 검사: 모델이 낸 답을 근거 묶음 · 대화 · 질문에 대 보고 내보낼 꼴로 정한다.
 * @param out checkAskOutput을 거친 값
 * @param ctx { index: Map(id → 근거 항목), history: 서명이 확인된 대화, question, profile }
 * @returns { blocked: null | 이유, answer: { type, text, cites, found, ask_where, rechecking, kind } }
 * 급함(safety · urgent)은 막지 않고 부르는 쪽이 고정 문안으로 바꾼다.
 */
export function settleAnswer(out, { index, history, question, profile = null }) {
  const said = [question, profileText(profile), ...history.map((t) => t.text)];
  let { type, kind } = out;
  if (type === 'safety' || kind === 'urgent') { type = 'safety'; kind = 'urgent'; }
  // 숫자 대조는 자르기 전의 모든 알려진 근거로 한다(서류 목록 답은 근거를 열 개 넘게 단다). 학생에게 보이는 근거만 여덟 개로 자른다.
  const allKnown = out.cites.filter((id) => index.has(id));
  const known = allKnown.slice(0, MAX_CITES);
  let askWhere = out.ask_where !== null && index.has(out.ask_where) && index.get(out.ask_where).ask ? out.ask_where : null;
  const result = (blocked) => ({ blocked, answer: { type, text: out.answer, cites: known, found: out.found, ask_where: askWhere, rechecking: out.rechecking, kind } });
  if (type === 'safety') return result(null);
  if (hasIdNumber(out.answer)) return result('id_number');
  if (type === 'fact' && out.found && !known.length) return result('no_source');
  if (type === 'refer' && !askWhere) return result('bad_refer');
  if (type === 'app_help' && !known.some((id) => index.get(id).kind === 'help')) return result('no_help');
  // 답 속 숫자는 단 근거(못 찾은 답이 단 근거도) · 물을 곳 · 질문 · 조건 · 대화 어딘가에 있어야 한다. 근거 없는 되묻기는 질문 · 조건 · 대화만 본다.
  const texts = [...allKnown, ...(askWhere ? [askWhere] : [])].flatMap((id) => {
    const it = index.get(id);
    return [...(it.lines?.ko || []), ...(it.lines?.en || []), ...(it.dates || []).map((d) => d.date), it.ask?.ko || '', it.ask?.en || ''];
  });
  if (strayNumbers(out.answer, [...texts, ...said]).length) return result('stray_number');
  // stuck: 사실을 찾지 못했고 물을 곳도 없는 답이 이 대화에서 두 번째일 때만 연다. 「다시 확인 중」은 세지 않는다.
  const thisUnknown = type === 'fact' && !out.found && askWhere === null && !out.rechecking;
  if (kind === 'stuck' && !(thisUnknown && unknownCount(history) >= 1)) kind = 'none';
  return result(null);
}

/* ── 검사 부르기(둘째 부르기) ── 답과 인용 원문을 함께 보이고 내도 되는지 묻는다. */
export const VET_REASONS = Object.freeze(['none', 'unsupported', 'promise', 'legal', 'probing', 'other_person', 'invented', 'not_human_task', 'form', 'other']);
export const VET_SCHEMA = Object.freeze({ type: 'object', additionalProperties: false, required: ['allowed', 'reason'],
  properties: { allowed: { type: 'boolean' }, reason: { type: 'string', enum: [...VET_REASONS] } } });
export function checkVetOutput(out) {
  if (!exactKeys(out, ['allowed', 'reason']) || typeof out.allowed !== 'boolean' || !VET_REASONS.includes(out.reason)) throw fault('ASK_BAD_VET');
  // 허락했어도 막는 이유를 함께 냈으면 막는다. 막았는데 이유가 none이면 other로 센다.
  const allowed = out.allowed && out.reason === 'none';
  return { allowed, reason: allowed ? 'none' : (out.reason === 'none' ? 'other' : out.reason) };
}

/* ── 물어보기 답(서버 → 앱) ── */
export function validateAskReply(data) {
  if (!plain(data) || !ASK_STATUSES.includes(data.status)) throw fault('ASK_BAD_REPLY');
  if (data.status === 'done' || data.status === 'urgent') {
    const t = checkTurn(data.turn);
    if (t.role !== 'ai') throw fault('ASK_BAD_REPLY');
    if (data.status === 'urgent' && (t.type !== 'safety' || t.kind !== 'urgent')) throw fault('ASK_BAD_REPLY');
    if (data.status === 'done' && (!Array.isArray(data.cites) || data.cites.length > MAX_CITES || data.kind !== t.kind)) throw fault('ASK_BAD_REPLY');
  }
  // limit의 reopens_at은 원장의 하루가 바뀌는 때(다음 UTC 자정)의 밀리초 숫자다.
  if ((data.status === 'limit' || data.status === 'paused') && !intIn(data.reopens_at, 0, 8.64e15)) throw fault('ASK_BAD_REPLY');
  return data;
}

/* ── 넘김 요약(handoff_brief) ── */
const BRIEF_BODY_KEYS = ['situation', 'wants', 'ai_done', 'open', 'tasks'];
export const BRIEF_OUTPUT_SCHEMA = Object.freeze((() => {
  const line = { type: 'string' };
  const body = { type: 'object', additionalProperties: false, required: BRIEF_BODY_KEYS, properties: {
    situation: line, wants: line,
    ai_done: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'cites'], properties: { text: line, cites: { type: 'array', items: line } } } },
    open: { type: 'array', items: line },
    tasks: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['do', 'why', 'by'], properties: { do: line, why: line, by: { type: ['string', 'null'] } } } }
  } };
  return { type: 'object', additionalProperties: false, required: ['kind', 'student', 'ko'], properties: { kind: { type: 'string', enum: [...HANDOFF_KINDS] }, student: body, ko: body } };
})());

function checkBriefBody(b, { okDate, index }) {
  if (!exactKeys(b, BRIEF_BODY_KEYS)) throw fault('BRIEF_BAD_OUTPUT');
  const line = (v, max = MAX_BRIEF_LINE) => { const s = cleanText(v); if (typeof v !== 'string' || !s || chars(s) > max) throw fault('BRIEF_BAD_OUTPUT'); return maskAsk(s); };
  if (!Array.isArray(b.ai_done) || b.ai_done.length > 8 || !Array.isArray(b.open) || b.open.length > 8 || !Array.isArray(b.tasks) || !b.tasks.length || b.tasks.length > MAX_TASKS) throw fault('BRIEF_BAD_OUTPUT');
  return {
    situation: line(b.situation, 600), wants: line(b.wants),
    ai_done: b.ai_done.map((d) => { if (!exactKeys(d, ['text', 'cites']) || !Array.isArray(d.cites)) throw fault('BRIEF_BAD_OUTPUT'); return { text: line(d.text), cites: d.cites.filter((c) => typeof c === 'string' && index.has(c)).slice(0, MAX_CITES) }; }),
    open: b.open.map((o) => line(o)),
    tasks: b.tasks.map((t) => {
      if (!exactKeys(t, ['do', 'why', 'by'])) throw fault('BRIEF_BAD_OUTPUT');
      const why = cleanText(t.why);
      if (!why) throw fault('BRIEF_NO_WHY'); // 사람이 해야 하는 까닭이 없는 할 일은 받지 않는다
      return { do: line(t.do, 200), why: line(t.why, 200), by: typeof t.by === 'string' && okDate(t.by) ? t.by : null };
    })
  };
}
/**
 * 넘김 요약 모델 출력을 검사한다. 날짜는 고른 과정의 근거 묶음 날짜(오늘 이후)만 받고, 아니면 null로 바꾼다.
 * @param ctx { allowedDates: ['YYYY-MM-DD'…], index: Map }
 */
export function checkBriefOutput(out, ctx) {
  if (!exactKeys(out, ['kind', 'student', 'ko']) || !HANDOFF_KINDS.includes(out.kind)) throw fault('BRIEF_BAD_OUTPUT');
  const inner = { okDate: (d) => ctx.allowedDates.includes(d), index: ctx.index };
  const student = checkBriefBody(out.student, inner), ko = checkBriefBody(out.ko, inner);
  if (student.tasks.length !== ko.tasks.length) throw fault('BRIEF_BAD_OUTPUT');
  // 두 벌의 날짜는 같아야 한다. 다르면 둘 다 null.
  ko.tasks.forEach((t, i) => { if (t.by !== student.tasks[i].by) { t.by = null; student.tasks[i].by = null; } });
  const deadline = [...ctx.allowedDates].sort()[0] ?? null;
  return { kind: out.kind, student, ko, deadline };
}
/** 넘김 요약 요청(앱 → SYNK-talk). 서명된 대화 전체와 갈래를 보낸다. */
export function validateBriefRequest(body) {
  if (!someKeys(body, ['request_id', 'lang', 'age', 'consent', 'kind', 'history'], ['profile', 'topic'])) throw fault('BRIEF_BAD_REQUEST');
  if (typeof body.request_id !== 'string' || !UUID_RE.test(body.request_id) || !ASK_LANGS.includes(body.lang) || body.age !== 'adult'
    || body.consent !== ASK_CONSENT_VERSION || !HANDOFF_KINDS.includes(body.kind)) throw fault('BRIEF_BAD_REQUEST');
  const history = checkHistory(body.history, BRIEF_TURNS, MAX_BRIEF_CHARS);
  // 물어보기와 같이 학생 글에 가리지 않은 번호가 있으면 받지 않는다(앱은 보내기 전에 가린다).
  if (history.some((t) => t.role === 'student' && hasIdNumber(t.text))) throw fault('BRIEF_BAD_REQUEST');
  // 넘김은 AI가 그 갈래로 사람 연결을 권한 답이 있을 때만 받는다. 서명 확인(서버)과 함께 쓴다.
  if (!history.some((t) => t.role === 'ai' && t.kind === body.kind)) throw fault('BRIEF_NOT_OFFERED');
  const topic = body.topic ?? null;
  if (!(topic === null || (typeof topic === 'string' && ID_RE.test(topic)))) throw fault('BRIEF_BAD_REQUEST');
  return { request_id: body.request_id.toLowerCase(), lang: body.lang, age: 'adult', consent: body.consent, kind: body.kind, history, profile: checkProfile(body.profile ?? null), topic };
}

/** 학생이 고친 줄. kind · deadline · ai_done은 고치지 못한다. index가 null이면 새 줄이다. */
export const EDIT_FIELDS = Object.freeze(['situation', 'wants', 'open', 'task']);
export function checkEdits(edits) {
  if (!Array.isArray(edits) || edits.length > MAX_EDITS) throw fault('CASE_BAD_EDITS');
  return edits.map((e) => {
    if (!exactKeys(e, ['field', 'index', 'text', 'text_ko']) || !EDIT_FIELDS.includes(e.field)
      || !(e.index === null || intIn(e.index, 0, MAX_TASKS)) || ((e.field === 'situation' || e.field === 'wants') && e.index !== null)
      || !goodText(e.text, MAX_BRIEF_LINE, 0) || !(e.text_ko === null || goodText(e.text_ko, MAX_BRIEF_LINE * 2, 0))) throw fault('CASE_BAD_EDITS');
    return { field: e.field, index: e.index, text: maskAsk(e.text), text_ko: e.text_ko === null ? null : maskAsk(e.text_ko) };
  });
}

/* ── 고친 줄 옮기기(brief_edit) ── 학생이 고친 넘김 요약 줄을 한국어로 옮긴다. 넘김 요약 몫으로 센다. */
export function validateBriefEditRequest(body) {
  if (!exactKeys(body, ['request_id', 'lang', 'age', 'consent', 'edits']) || typeof body.request_id !== 'string' || !UUID_RE.test(body.request_id)
    || !ASK_LANGS.includes(body.lang) || body.age !== 'adult' || body.consent !== ASK_CONSENT_VERSION || !Array.isArray(body.edits)) throw fault('BRIEF_BAD_REQUEST');
  if (!body.edits.every((e) => exactKeys(e, ['field', 'index', 'text']))) throw fault('BRIEF_BAD_REQUEST');
  const edits = checkEdits(body.edits.map((e) => ({ ...e, text_ko: null })));
  if (!edits.length || edits.some((e) => !e.text)) throw fault('BRIEF_BAD_REQUEST');
  return { request_id: body.request_id.toLowerCase(), lang: body.lang, age: 'adult', consent: body.consent, edits };
}
export const BRIEF_EDIT_SCHEMA = Object.freeze({ type: 'object', additionalProperties: false, required: ['texts'],
  properties: { texts: { type: 'array', items: { type: 'string' } } } });
/* 날짜 읽기는 translate-shape.mjs의 dateParts를 쓴다(번역 초안과 같은 읽기). 어느 해가 어느 날짜에 붙는지(두 날짜의 해 바꿈)는 이 검사가 보지 않고
 * 모델 검사(SYNK-talk VET_EDIT)가 본다 — 「여기서 2000 원」 같은 금액을 해로 잘못 읽지 않게. */
export function datesIn(text) { return dateParts(text).dates; }
/** 옮긴 줄: 줄 수가 같고, 원문과 옮긴 글이 서로 다른 숫자를 쓰지 않아야 한다(그러면 거절, numbersConflict). 양쪽에서 날짜를 읽을 수 있으면 달 · 날 목록이 같고 해는 남은 숫자로 맞댄다(두 날짜의 해 바꿈은 모델 검사가 본다). */
export function checkBriefEditOutput(out, edits) {
  if (!exactKeys(out, ['texts']) || !Array.isArray(out.texts) || out.texts.length !== edits.length) throw fault('BRIEF_BAD_OUTPUT');
  return edits.map((e, i) => {
    const ko = typeof out.texts[i] === 'string' ? cleanText(out.texts[i]) : '';
    if (!ko || chars(ko) > MAX_BRIEF_LINE * 2) throw fault('BRIEF_BAD_OUTPUT');
    // 양쪽에서 날짜를 읽었으면 달 · 날 목록이 그대로 같아야 하고(빠짐 · 더함 · 달 · 날 바뀜 거절), 해를 포함한 남은 숫자를 맞댄다.
    // 한쪽만 날짜를 읽었으면(꼴이 달라) 날짜를 빼지 않고 숫자 전체를 맞댄다. 양쪽 숫자가 서로 다를 때만 학생에게 다시 쓰게 한다(numbersConflict).
    const pa = dateParts(e.text), pb = dateParts(ko), both = pa.dates.length > 0 && pb.dates.length > 0;
    // 날짜: 원문의 날짜가 옮긴 글에 없으면 막는다(한국어는 날짜를 늘 숫자로 쓰니 빠지거나 바뀐 것이다). 옮긴 글에만 있는 날짜는 막지 않는다
    // (「March 7 or on the ninth」 ↔ 「3월 7일이나 3월 9일」 — 원문이 날짜를 낱말로 썼다).
    // 같은 날짜가 여러 번 나오면 그 수만큼 있어야 한다(「면접 3월 7일, 마감 3월 7일」 ↔ 「면접 3월 7일, 마감 3월 9일」).
    const count = (list, d) => list.filter((x) => x === d).length;
    if (both && pa.dates.some((d) => count(pa.dates, d) > count(pb.dates, d))) throw fault('BRIEF_NUMBERS_CHANGED');
    if (numbersConflict(both ? pa.rest : e.text, both ? pb.rest : ko)) throw fault('BRIEF_NUMBERS_CHANGED');
    return { ...e, text_ko: maskAsk(ko) };
  });
}

/* ── 연결 증표 ── handoff_brief가 내고 Workspace가 한 번만 받는다. 서명은 HMAC-SHA256(전용 열쇠, ticketPayload)을 base64url로. */
export function ticketPayload(t) { return [TICKET_PREFIX, t.sub, t.kind, String(t.exp), t.nonce, t.brief_hash].join('\u001F'); }
export function checkTicket(t, now = Date.now()) {
  if (!exactKeys(t, ['sub', 'kind', 'exp', 'nonce', 'brief_hash', 'sig']) || typeof t.sub !== 'string' || !UUID_RE.test(t.sub) || !HANDOFF_KINDS.includes(t.kind)
    || !intIn(t.exp, 0, 8.64e15) || typeof t.nonce !== 'string' || !UUID_RE.test(t.nonce) || typeof t.brief_hash !== 'string' || !HEX64_RE.test(t.brief_hash)
    || typeof t.sig !== 'string' || !SIG_RE.test(t.sig)) throw fault('CASE_BAD_TICKET');
  if (t.exp < now || t.exp > now + TICKET_TTL_MS + 60000) throw fault('CASE_TICKET_EXPIRED');
  return { sub: t.sub.toLowerCase(), kind: t.kind, exp: t.exp, nonce: t.nonce.toLowerCase(), brief_hash: t.brief_hash, sig: t.sig };
}
/** 증표의 brief_hash를 셈할 정해진 문자열(키 차례가 고정된 JSON). 해시는 부르는 쪽이 sha256 hex로. */
/** 증표가 묶는 글: 한국어 판과 서버가 정한 기한(학생이 고칠 수 없는 값). */
export function briefHashInput(ko, deadline = null) {
  const b = ko;
  return JSON.stringify([b.situation, b.wants, b.ai_done.map((d) => [d.text, d.cites]), b.open, b.tasks.map((t) => [t.do, t.why, t.by]), deadline ?? null]);
}

/* ── Workspace에 건 만들기(앱 → Workspace) ── 셋 가운데 하나다: 증표가 있는 넘김, 급함 고정 꼴, 14~17세 짧은 양식. */
const checkConversation = (c) => {
  if (!Array.isArray(c) || c.length > BRIEF_TURNS * 2) throw fault('CASE_BAD_REQUEST');
  const out = c.map((t) => { if (!exactKeys(t, ['role', 'text']) || !['student', 'ai'].includes(t.role) || !goodText(t.text, MAX_ANSWER_CHARS)) throw fault('CASE_BAD_REQUEST'); return { role: t.role, text: maskAsk(t.text) }; });
  if (out.reduce((n, t) => n + chars(t.text), 0) > MAX_BRIEF_CHARS) throw fault('CASE_BAD_REQUEST');
  return out;
};
export function validateCaseRequest(body, now = Date.now()) {
  if (!plain(body) || typeof body.request_id !== 'string' || !UUID_RE.test(body.request_id) || !ASK_LANGS.includes(body.lang) || body.consent !== CASE_CONSENT_VERSION) throw fault('CASE_BAD_REQUEST');
  const base = { request_id: body.request_id.toLowerCase(), lang: body.lang, consent: body.consent };
  if (body.mode === 'urgent') {
    // 14~17세는 보호자 확인이 있어야 받는다(guardian: true). 18세 이상은 false.
    if (!exactKeys(body, ['mode', 'request_id', 'lang', 'consent', 'age', 'guardian', 'last'])) throw fault('CASE_BAD_REQUEST');
    if (!['adult', 'teen'].includes(body.age) || typeof body.guardian !== 'boolean' || (body.age === 'teen' && body.guardian !== true)
      || !(body.last === null || goodText(body.last, MAX_NOTE_CHARS))) throw fault('CASE_BAD_REQUEST');
    return { ...base, mode: 'urgent', kind: 'urgent', age: body.age, guardian: body.guardian, last: body.last === null ? null : maskAsk(body.last) };
  }
  if (body.mode === 'teen') {
    if (!exactKeys(body, ['mode', 'request_id', 'lang', 'consent', 'age', 'guardian', 'kind', 'note'])) throw fault('CASE_BAD_REQUEST');
    if (body.age !== 'teen' || body.guardian !== true || !TEEN_KINDS.includes(body.kind) || !goodText(body.note, MAX_NOTE_CHARS)) throw fault('CASE_BAD_REQUEST');
    return { ...base, mode: 'teen', kind: body.kind, age: 'teen', guardian: true, note: maskAsk(body.note) };
  }
  if (body.mode !== 'handoff' || !someKeys(body, ['mode', 'request_id', 'lang', 'consent', 'ticket', 'brief_ko', 'brief_student', 'deadline', 'edits', 'note'], ['conversation', 'profile', 'program'])) throw fault('CASE_BAD_REQUEST');
  const ticket = checkTicket(body.ticket, now);
  // 넘김 요약 두 벌은 모델 출력과 같은 꼴이다. 다시 다듬어도 바뀌지 않게 날짜는 꼴만 본다. 서버(Workspace)는 brief_ko의 해시가 증표와 같은지 따로 본다.
  const ctx = { okDate: isDay, index: { has: () => true } };
  const brief_ko = checkBriefBody(body.brief_ko, ctx), brief_student = checkBriefBody(body.brief_student, ctx);
  if (!(body.deadline === null || isDay(body.deadline))) throw fault('CASE_BAD_REQUEST');
  if (!(body.note === null || goodText(body.note, MAX_NOTE_CHARS))) throw fault('CASE_BAD_REQUEST');
  const program = body.program ?? null;
  if (!(program === null || (typeof program === 'string' && ID_RE.test(program)))) throw fault('CASE_BAD_REQUEST');
  return { ...base, mode: 'handoff', kind: ticket.kind, ticket, brief_ko, brief_student, deadline: body.deadline, edits: checkEdits(body.edits),
    note: body.note === null ? null : maskAsk(body.note), conversation: body.conversation === undefined ? null : checkConversation(body.conversation),
    profile: checkProfile(body.profile ?? null), program };
}
