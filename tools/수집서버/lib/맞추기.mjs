// 맞추기(설계 6-6 · 6-7 1): 원문의 카드를 칸별 카드 파일에 합친다. id는 처음 본 카드의 것을 남기고,
// 사라지는 id와 열쇠는 aliases.json에 적어 같은 공고가 다시 들어와도 처음 카드에 붙는다(「안 씀」이 끊기지 않는다).
// 다만 사람 판단이 사라질 쪽에만 붙어 있으면 그쪽 id를 남긴다 — 워크스페이스는 줄 id로 판단을 맞추기 때문이다(3판).
// 사람 판단이 둘 다 붙은 카드끼리는 합치지 않는다(합치면 한쪽 판단이 화면에서 떨어진다).
//
// 합침은 같음으로만 한다. 뗄 말을 뗀 제목이 글자까지 같아야 하고, 거기에 더해 아래 셋 가운데 하나가 있어야 한다.
//   1. 주최와 공고번호가 같다(마감 칸: 공모전 · 강사 모집).
//   2. 열쇠(안내 주소와 해)가 같다.
//   3. grok-contests.cjs의 동일공고가 맞다고 한다(마감 칸).
// 한 공고의 부문들은 공고번호와 안내 주소를 함께 쓰므로 제목이 다르면 합치지 않는다(공모전 요청문은 부문마다 제목에 부문 이름을 넣으라고 한다.
// 강사 모집은 분야마다 마감이 달라도 한 글이면 한 카드이고, deadline은 가장 늦은 마감이다).
// 강사 모집도 예외가 없다(12-18 설계 검토): 카드 하나는 공식 글 하나라, 따로 올라온 연장 · 취소 공지는 제 제목으로 새 카드가 되고 사람이 처음 카드와 함께 본다.
// 따로 올라온 글이 처음 글과 제목까지 같아도, 두 카드의 공식 글 주소가 모두 있고 서로 다르며 마감도 다르면 다른 글이라 합치지 않는다(다른글, 12-18 설계
// 넷째 회차) — 일부 분야만 연장한 글이 처음 카드의 마감을 덮어 아직 열린 분야를 숨기지 않게. 주소만 다르고 기관과 마감이 같은 포털 사본은 합친다.
// 기관이 다르게 적힌 두 카드도 공식 글 주소가 같지 않으면 다른 글이다(12-18 수집 서버 검수 b GB3) — 한 포털 목록에서 찾은 두 기관의 같은 제목 모집이
// 같은 안내 주소로 한 카드가 되어 한쪽 모집이 숨지 않게. 들어온 카드와 공식 글 주소가 같은 카드가 있으면 그 카드에 붙는다(GB4).
// 그런 카드와 같은 안내 주소 · 같은 공고번호를 함께 쓰는 카드에는 선별이 이웃 딱지를 단다(이웃찾기). 합치지 않아 남는 겹침은 판정(GPT)이 본다.
// 표시(회차 · 공고번호 · 모집 연도)가 서로 다르게 적힌 카드는 어느 칸이든 근거가 무엇이든 합치지 않는다. 한쪽만 적었으면 합친다.
// 들어온 카드가 서로 표시가 다른 후보 여럿과 맞으면 어느 것인지 몰라 그 후보들에는 붙이지 않는다.
// 후보가 여럿이면 근거가 가장 센 카드(위 차례, 같으면 먼저 본 카드)에 붙이고, 그 카드와 직접 같은 후보만 함께 합친다.
// 마감 · AI 조항 · 사실 값은 고르기 하나로 고른다. 들어온 카드를 붙이는 길과 쌓인 두 카드를 합치는 길이 같은 카드붙이기를 쓴다.
// 다만 정정 공지(`바뀐 점`)에서 온 마감은 정정이 아닌 관측에 지지 않고, 정정끼리는 정정을 늦게 본 쪽이 이긴다(카드붙이기의 정정편, 12-18).
// 같은 글이 제자리에서 고쳐졌거나 공식 글 주소를 모르는 카드가 합쳐졌을 때, 옛 글을 다시 읽어도 정정된 마감과 모집 분야가 덮이지 않게 하는 안전망이다.
// 정정 표시가 생기기 전 판이 쓴 카드 파일(version 1)은 선별이 처음 읽을 때 한 번 앞판정정채우기로 표시를 채운다(GB5).
// 강사 모집은 정정의 빈 마감(상시 분야 추가)도 값이다 — 상시 분야가 열린 채 지난 마감으로 숨지 않게.
import { createRequire } from 'node:module';
import { sha256, iso, 마감칸들 } from './바탕.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

const 출처한도 = 20;
const 사실한도 = 16;
const 미디어한도 = 5; // 카드검사의 카드한도.mediaRefs와 같다.
// 마감이 있는 칸(공모전 · 강사 모집, 12-18): 해가 붙은 주소 열쇠, 공고번호로 묶기, 같은 공고 어림 대조, 이웃 색인을 함께 쓴다.
const 마감칸 = new Set(마감칸들);
// 먼저 채운 값을 남기는 칸(빈칸만 채운다). debate(토론 소재)는 한 덩이로 다닌다 — 안건과 입장 A · B 근거를 두 카드에서 섞지 않는다.
const 글칸 = ['url', 'officialUrl', 'organizer', 'round', 'summary', 'eligibility', 'whyUs', 'debate'];
// 정정 관측이 마감과 함께 지키는 사실(12-18 수집 서버 검수 GA3): 분야별 마감은 「모집 분야」에 있다.
const 정정사실 = new Set(['마감', '모집 분야']);
// 정정의 빈 마감을 값으로 치는 칸(GA1): 강사 모집은 상시 분야가 하나라도 있으면 마감을 비운다. 공모전의 빈 마감은 「모름」이라 값이 아니다.
const 빈마감정정칸 = new Set(['lecturer']);
// 사실 한도(16개)에 걸려도 버리지 않는 사실(GA7 · 카본 A1): 정정의 까닭과 마감 · 분야별 마감이 화면에서 빠지지 않게, 한도가 차면 뒤쪽 다른 사실이 자리를 내준다.
const 지킬사실 = new Set(['바뀐 점', ...정정사실]);

// 강사 모집은 제목에 모집 연도가 하나만 적혔으면 마감 연도보다 그 해를 쓴다. 「2027년 겨울방학 AI 강사 모집」의 마감이 12월 31일에서 1월 7일로
// 연장돼도 같은 카드에 붙어, 사람 판단과 정정이 새 카드로 갈라지지 않게 한다(12-18 수집 서버 d 검수 GPT C). 제목에 해가 없으면 예전처럼
// 마감 연도이고(한계: 한 모집 여러 카드), 공모전 칸은 이미 쌓인 카드의 열쇠가 갈리지 않게 예전 그대로 둔다.
// 제목의 해는 해를 밝힌 글(「2027년 · 2027년도 · 2027학년도 · 2027 상반기 · 2027 1학기 · 2027 겨울방학」)만 친다. 「2030세대 재무교육」,
// 「한글 2020」 같은 숫자는 모집 해가 아니다. 마감이 있으면 마감 해와 한 해 안쪽일 때만 쓴다 — 「2030년 탄소중립 교육 강사 모집」처럼 목표 해를
// 밝힌 제목이 해마다 같은 주소로 올라와도 해마다 다른 카드다(12-18 수집 서버 d r2 검수 GPT GA2). 어긋나면 예전처럼 마감 해다.
const 제목해칸 = new Set(['lecturer']);
const 제목해꼴 = /(?<!\d)(20\d{2})(?=\s*(?:년|학년도|상반기|하반기|[12]\s*학기|(?:봄|여름|가을|겨울)\s*(?:학기|방학)?))/g;
const 제목해 = (title, deadline) => {
  const 해들 = new Set(Array.from(String(title || '').matchAll(제목해꼴), (m) => m[1]));
  if (해들.size !== 1) return '';
  const 해 = [...해들][0], 마감해 = /^(20\d{2})-/.exec(deadline || '')?.[1];
  return !마감해 || Math.abs(Number(해) - Number(마감해)) <= 1 ? 해 : '';
};
/** 모집 해: 회차 글의 연도, (강사 모집은 제목의 한 연도,) 없으면 마감 연도 → y2026. 없으면 ''. 한 주소를 해마다 다시 쓰는 공고를 열쇠가 가른다(회차 번호는 표시가 가른다). */
function 해열쇠(card) {
  const 해 = /(?<!\d)(20\d{2})(?!\d)/.exec(card.round || '')?.[1] || (제목해칸.has(card.section) ? 제목해(card.title, card.deadline) : '')
    || /^(20\d{2})-/.exec(card.deadline || '')?.[1];
  return 해 ? 'y' + 해 : '';
}

/** 카드의 합침 열쇠들(앞이 주 열쇠). */
export function 열쇠들(card) {
  const 칸 = card.section;
  const 주소들 = [...new Set((마감칸.has(칸) ? [card.officialUrl, card.url] : [card.url, card.officialUrl]).filter(Boolean))];
  if (마감칸.has(칸)) {
    const rk = 해열쇠(card);
    if (주소들.length) return 주소들.map((u) => `${칸}|${u}|${rk}`);
    return [`${칸}|t:${그록.비교글(card.title, 200)}|${그록.비교글(card.organizer || '', 80)}|${rk}`];
  }
  if (칸 === 'content') return [`content|${그록.비교글(card.organizer || '', 80)}|${그록.비교글(card.title, 200)}`];
  if (주소들.length) return 주소들.map((u) => `${칸}|${u}`);
  return [`${칸}|t:${그록.비교글(card.title, 200)}`];
}

export const 아이디 = (칸, 열쇠) => `${칸}:${sha256(열쇠).slice(0, 24)}`;

/** 별칭을 끝까지 따라간다(없으면 그대로). */
export function 따라가기(aliases, x) {
  let cur = x;
  const seen = new Set();
  while (Object.hasOwn(aliases, cur) && aliases[cur] !== cur && !seen.has(cur)) { seen.add(cur); cur = aliases[cur]; }
  return cur;
}

/**
 * 「마감이나 내용이 바뀌었으면 새로 보인다 · 다시 판정한다」를 재는 해시(요약 · 문장은 도구마다 달라서 넣지 않는다).
 * 판정에 쓰이는 근거(사실마다 근거 주소 · 인용 · 공식 원문에서 확인됐나)도 넣는다 — 근거를 바꾸거나 확인이 달라지면 앞 판정을 받지 않는다.
 * 토론 칸은 판정 눈가림에 실리는 안건(motion) 한 줄만 넣는다 — 안건이 처음 생기거나 바뀌면 앞 판정을 받지 않는다.
 * 확인한 때 · 횟수 · 확인 못 한 까닭, 토론의 근거 · 입장, 화면 자료처럼 판정에 보이지 않는 것은 넣지 않는다.
 */
export function 내용해시(card) {
  const facts = (card.facts || []).map((f) => [f.name, f.value, f.sourceUrl ?? null, f.quote ?? null, f.check === '확인됨'])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const 바탕 = [card.deadline, card.aiClause, card.officialUrl, card.eligibility, facts];
  const 안건 = typeof card.debate?.motion === 'string' && card.debate.motion ? card.debate.motion : null; // 판정.mjs 눈가림과 같은 조건
  return sha256(JSON.stringify(안건 ? [...바탕, { motion: 안건 }] : 바탕)).slice(0, 16);
}

const 사실값 = (card, 이름) => card.facts?.find((f) => f.name === 이름)?.value || '';

// 제목 비교 꼴. 뗄 말은 닫힌 목록이다: 연도(2026 · 2026년 · 2026년도), 회차(제N회 · 제N기 · 제N차 · 1st…),
// 머리의 대괄호 말([공고] · 【모집】처럼 아래 여섯 말만), 제목 끝의 「공고 · 모집 · 모집공고 · 안내 · 접수 · 신청」.
// 항목을 가르는 말(트랙 · 부문 · 분야 · 전형 · 유형 · 상반기 · 하반기 · 학부 · 대학원 · 추가 · N차)은 떼지 않는다.
// 넣을지 망설여지는 말은 넣지 않는다 — 떼는 말이 늘면 서로 다른 항목이 같은 제목이 되어 한 카드로 합쳐진다.
// 회차 번호는 제목에서 떼지만 표시가 따로 가른다(「제1차 장학생 모집」과 「제2차 장학생 모집」은 합치지 않는다).
const 뗄말 = '(?:모집\\s*공고|공고|모집|안내|접수|신청)';
const 머리말 = new RegExp(`^(?:\\s*[\\[【]\\s*${뗄말}\\s*[\\]】])+`, 'u');
// 꼬리말은 낱말 하나씩 되풀이한다. 「모집 공고」는 모집과 공고 두 번으로 맞으므로 뗄말의 「모집\s*공고」를 넣지 않는다 — 넣으면 「모집공고」가
// 되풀이된 제목 하나에서 나누는 길이 두 배씩 늘어 맞추기가 멈춘다(12-18 수집 서버 d 검수 GPT C: 24번 되풀이에 2초, 220자에서는 끝나지 않는다).
const 꼬리말 = /(?:\s*(?:공고|모집|안내|접수|신청))+$/u;
const 회차말 = /(?<!\d)20\d{2}\s*(?:년도|년)?(?!\d)|제\s*\d{1,3}\s*(?:회|기|차)|\b\d{1,3}(?:st|nd|rd|th)\b/giu;
/** 뗄 말을 뗀 제목의 비교 꼴(글자 · 숫자만). */
export function 제목글(v) {
  const 글 = String(v || '').normalize('NFKC').trim().replace(머리말, ' ').replace(회차말, ' ').replace(/[\s\p{P}\p{S}]+$/u, '').replace(꼬리말, '');
  return 그록.비교글(글, 200);
}
/** 제목이 같나: 뗄 말을 뗀 비교 꼴이 글자까지 같다(빈 꼴끼리는 같지 않다). */
export function 제목같음(a, b) {
  const x = 제목글(a);
  return Boolean(x) && x === 제목글(b);
}
/** 한쪽 제목이 다른 쪽을 품기만 하나(같지는 않고, 네 글자 이상인 짧은 쪽이 긴 쪽에 통째로 든다). 합치지 않고 딱지만 단다. */
export function 제목품음(a, b) {
  const x = 제목글(a), y = 제목글(b);
  if (!x || !y || x === y) return false;
  const [짧은, 긴] = x.length <= y.length ? [x, y] : [y, x];
  return 짧은.length >= 4 && 긴.includes(짧은);
}
// 주최 이름에서 떼는 괄호는 법인 꼴뿐이다. 지부 · 부서 · 영문 이름(「지역문화재단 (동부지부)」 · 「한국과학기술원 (KAIST) 창업원」)은 괄호표만 지우고 글을 남긴다.
// 동일공고에도 이 이름을 넘긴다(동일공고는 첫 괄호부터 끝까지 잘라 부서명을 지우므로 괄호를 남겨 넘기지 않는다).
const 법인괄호 = /\(\s*(?:주|사|재|유|학|복|의|주식회사|유한회사|재단법인|사단법인|학교법인|의료법인|사회복지법인|협동조합)\s*\)/g;
const 주최이름 = (v) => String(v || '').normalize('NFKC').replace(법인괄호, ' ').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
const 주최글 = (v) => 그록.비교글(주최이름(v), 120);

// 표시 --------------------------------------------------------------------------------------------------------------------
// 카드가 적은 표시(회차 · 공고번호 · 모집 연도)가 서로 다르면 다른 것이다. 근거(열쇠 · 제목 · 동일공고)가 무엇이든 합치지 않는다.
// 합친 카드에는 제목 · 회차 글이 먼저 본 카드의 것만 남고 사실도 16개까지라, 표시는 marks에 따로 모아 다음 합침이 견준다.

// 제목에서는 「제N회 · 제N기 · 제N차」와 영문 서수만 회차로 읽는다(제목의 「N차」는 항목 이름일 수 있다).
// 회차 글(round)은 「제」 없이 적은 번호(1차 · 3기 · 2회차 · 1학기 · 2분기)와 반기 · 계절도 읽는다.
const 제목차례 = /제\s*(\d{1,3})\s*(회차|회|기|차)|(\d{1,3})(?:st|nd|rd|th)\b/g;
const 회차차례 = /(?<![\d.])(?:제\s*)?(\d{1,3})\s*(회차|회|기|차|학기|분기)|(\d{1,3})(?:st|nd|rd|th)\b|(상반기|하반기|봄|가을|여름|겨울|spring|fall|autumn|summer|winter)/g;
const 때차례 = { 상반기: 1, 하반기: 2, 봄: 1, 가을: 2, 여름: 3, 겨울: 4, spring: 1, fall: 2, autumn: 2, summer: 3, winter: 4 };
/** 카드가 적은 회차들(「1 차」 · 「10 기」처럼 수와 종류). */
function 회차들(card) {
  const s = new Set(card.marks?.rounds || []);
  for (const [글, 꼴] of [[card.title, 제목차례], [card.round, 회차차례]]) {
    for (const m of String(글 || '').normalize('NFKC').toLowerCase().matchAll(꼴)) {
      if (m[4]) s.add(`${때차례[m[4]]} 때`);
      else s.add(`${Number(m[1] || m[3])} ${!m[2] || m[2] === '회차' ? '회' : m[2]}`);
    }
  }
  return s;
}
/**
 * 두 쪽이 적은 회차가 다른가: 함께 적은 종류(회 · 기 · 차 …)마다 한쪽의 수가 다른 쪽에 다 있어야 하고(「제1차 · 제10차 사업」과 「제2차 · 제10차 사업」은 다르다),
 * 함께 적은 종류가 없으면 수라도 하나 겹쳐야 같다.
 */
function 회차다름(a, b) {
  const 풀기 = (s) => { const m = new Map(); for (const x of s) { const [n, 종류] = x.split(' '); m.set(종류, (m.get(종류) || new Set()).add(n)); } return m; };
  const 겹침 = (p, q) => [...p].some((n) => q.has(n));
  const 다들음 = (p, q) => (p.size <= q.size ? [...p].every((n) => q.has(n)) : [...q].every((n) => p.has(n)));
  const x = 풀기(a), y = 풀기(b);
  const 함께 = [...x.keys()].filter((종류) => y.has(종류));
  if (함께.length) return 함께.some((종류) => !다들음(x.get(종류), y.get(종류)));
  const 수 = (m) => new Set([...m.values()].flatMap((p) => [...p]));
  return !겹침(수(x), 수(y));
}
/**
 * 공고번호의 비교 꼴: 한글 표기(공고 · 제 · 호 · 기관 이름)와 숫자 앞 0을 떼고 영문 · 숫자 마디를 남긴다
 * (「공고 제2026-015호」 → 2026-15, 「AI-2026-015」 → ai-2026-15). 마디가 없으면 글 그대로, 없으면 ''.
 */
function 공고번호글(card) {
  if (card.marks?.notice) return card.marks.notice;
  const v = 사실값(card, '공고번호');
  const 마디 = (String(v).normalize('NFKC').toLowerCase().match(/[a-z]+|\d+/g) || []).filter((x) => x !== 'no').map((x) => x.replace(/^0+(?=\d)/, ''));
  return 마디.length ? 마디.join('-') : 그록.비교글(v, 80);
}
/** 카드가 적은 모집 연도들(제목 · 회차 글의 20xx). 제목 비교는 연도를 떼므로 연도는 여기서 따로 견준다. */
function 연도들(card) {
  const s = new Set(card.marks?.years || []);
  for (const v of [card.title, card.round]) for (const m of String(v || '').normalize('NFKC').matchAll(/(?<!\d)(20\d{2})(?!\d)/g)) s.add(m[1]);
  return s;
}
const 표시 = (card) => ({ 회차: 회차들(card), 공고: 공고번호글(card), 해: 연도들(card) });
const 같은모음 = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
/**
 * 두 표시가 서로 다르게 적혔나: 회차가 다르거나, 공고번호가 다르거나, 모집 연도 모음이 다르다(한쪽만 적었으면 다르지 않다).
 * 공고번호는 주최를 견주지 않는다 — 공고번호가 다르게 적힌 두 카드는 같은 공고라고 볼 수 없어 합치지 않는다.
 */
const 표시다름 = (a, b) => (a.회차.size > 0 && b.회차.size > 0 && 회차다름(a.회차, b.회차))
  || (Boolean(a.공고) && Boolean(b.공고) && a.공고 !== b.공고) || (a.해.size > 0 && b.해.size > 0 && !같은모음(a.해, b.해));
/** 제목이 같은 두 공고가 다른 것이라고 또렷이 적혔나: 회차 · 공고번호 · 모집 연도가 다르거나, 주최가 둘 다 적혔는데 어느 이름도 다른 이름을 품지 않는다(목록보기.mjs가 쓴다). */
export function 다른공고인가(a, b) {
  const p = 주최글(a.organizer), q = 주최글(b.organizer);
  return 표시다름(표시(a), 표시(b)) || Boolean(p && q && !p.includes(q) && !q.includes(p));
}
/** 합친 표시(한쪽만 적은 표시는 적은 쪽을 따른다). */
const 표시더하기 = (a, b) => ({ 회차: new Set([...a.회차, ...b.회차]), 공고: a.공고 || b.공고, 해: a.해.size ? a.해 : b.해 });
/** 카드에 적어 둘 꼴. */
const 표시적기 = (t) => ({ rounds: [...t.회차].sort(), notice: t.공고 || null, years: [...t.해].sort() });

/** 같은 주최의 같은 공고번호인가(마감 칸끼리, 같은 칸만). 주최는 이름이 같아야 한다 — 품는 이름(「서울시」와 「서울시 강남구」)은 같은 꼴의 공고번호를 따로 쓴다. */
function 공고번호같음(a, b) {
  if (a.section !== b.section || !마감칸.has(a.section)) return false;
  const x = 공고번호글(a), p = 주최글(a.organizer);
  return Boolean(x) && Boolean(p) && x === 공고번호글(b) && p === 주최글(b.organizer);
}

/** 관측 때(ISO). 모르면 ''. */
const 때 = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : '');

/** 동일공고가 읽는 꼴(grok-contests 기존공고와 같은 칸). edition에는 모집 해만 넣는다(연도 표기가 달라도 같은 해면 같게, 회차는 표시가 견준다). */
export function 동일공고꼴(card) {
  return {
    title: card.title, organizer: 주최이름(card.organizer), edition: 해열쇠(card), noticeId: 공고번호글(card),
    officialUrl: card.officialUrl || '', discoveryUrl: card.url || '', urls: (card.sources || []).map((s) => s.url),
  };
}

// 값 고르기 ---------------------------------------------------------------------------------------------------------------

const 빈값 = (v) => v == null || v === '';
/** 값의 무게: 빈 값 0, AI 조항의 「unconfirmed」 1(빈 값처럼 아는 값에 늘 진다), 아는 값 2. */
const 무게 = (v, 조항) => (빈값(v) ? 0 : 조항 && v === 'unconfirmed' ? 1 : 2);
/** 관측 때를 견줄 수로. 모르면 가장 오래된 것으로 친다. */
const 시각 = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : -Infinity; };
const 늦은때 = (a, b) => (시각(b) > 시각(a) ? b : a) || null;

/**
 * 값 고르기(마감 · AI 조항 · 사실이 함께 쓴다): 옛 · 새 관측 { 값, 때, …근거 } → 남길 관측. 넣는 차례가 답을 바꾸지 않는다.
 * - 빈 값은 아는 값에 늘 진다. AI 조항의 「unconfirmed」도 빈 값으로 친다(빈칸은 채운다).
 * - 값이 다르면 늦게 본 쪽이 이긴다. 때가 같으면(둘 다 모르면) 값의 글자 차례가 뒤인 쪽이다.
 * - 값이 같으면 값은 그대로 두고 늦은 때를 남긴다. 근거는 근거고르기(옛, 새)가 고른다.
 * 남는 때는 고른 값의 때뿐이다 — 다른 값의 때를 빌려 오지 않는다. 근거는 값과 함께 다닌다.
 */
export function 고르기(옛, 새, { 조항 = false, 근거고르기 = (a) => a } = {}) {
  const a = 무게(옛.값, 조항), b = 무게(새.값, 조항);
  if (a !== b) return a > b ? 옛 : 새;
  if (a && 옛.값 !== 새.값) {
    const x = 시각(옛.때), y = 시각(새.때);
    if (x !== y) return x > y ? 옛 : 새;
    return String(옛.값) > String(새.값) ? 옛 : 새;
  }
  return { ...근거고르기(옛, 새), 값: a ? 옛.값 : null, 때: 늦은때(옛.때, 새.때) };
}

const 근거열쇠 = (f) => JSON.stringify([f.sourceUrl ?? null, f.quote ?? null]);
/** 근거를 본 때(적지 않았으면 관측 때). */
const 근거때 = (f) => f.evidenceAt ?? f.observedAt ?? null;
/** 같은 근거(주소 · 인용)의 확인 기록 둘 → 더 아는 쪽(확인됨 → 늦게 확인한 쪽 → 더 여러 번 연 쪽). 근거를 본 때는 늦은 것. */
function 확인합치기(옛, 새) {
  const 차례 = (f) => [f.check === '확인됨' ? 1 : 0, 시각(f.checkedAt), f.tries || 0, String(f.check ?? '')];
  const x = 차례(옛), y = 차례(새);
  const i = x.findIndex((v, k) => v !== y[k]);
  return { ...(i < 0 || x[i] > y[i] ? 옛 : 새), evidenceAt: 늦은때(근거때(옛), 근거때(새)) };
}
/** 근거를 확인할 수 있는 정도: 근거 주소와 대조할 인용(본문 꼴로 다섯 자 이상 — 근거확인이 대조하는 꼴)이 있으면 하나씩. */
const 쓸근거 = (f) => (f.sourceUrl ? 1 : 0) + (그록.본문(f.quote || '').length >= 5 ? 1 : 0);
/**
 * 같은 값의 근거 둘 → 남길 근거. 같은 근거면 확인 기록을 합친다. 다르면 주소 · 인용을 갖춘 쪽이 빈 근거보다 먼저고
 * (늦게 본 빈 근거가 먼저 본 공식 인용을 밀어내 확인할 기회를 잃지 않게), 그다음 「확인됨」인 쪽, 그다음 늦게 본 쪽
 * (때도 같으면 주소 · 인용의 글자 차례)이다. 앞 근거가 확인되지 않았고 더 늦게 본 새 근거가 오면 새 근거로 바꿔 다시 확인한다.
 * 한계: 근거는 지금 값의 것만 남긴다. 사이에 다른 값을 본 관측이 끼면, 글이 도착한 차례에 따라 같은 값의 근거가 남기도 빠지기도 한다.
 * 빠진 사실은 확인되지 않은 것이 되어 코드가 거르지 않고 GPT 판정이 본다(GPT collect-server-backend-20261204b GO9, 한계 잣대).
 */
function 근거고르기(옛, 새) {
  if (근거열쇠(옛) === 근거열쇠(새)) return 확인합치기(옛, 새);
  const u = 쓸근거(옛), v = 쓸근거(새);
  if (u !== v) return u > v ? 옛 : 새;
  const a = 옛.check === '확인됨', b = 새.check === '확인됨';
  if (a !== b) return a ? 옛 : 새;
  const x = 시각(근거때(옛)), y = 시각(근거때(새));
  if (x !== y) return x > y ? 옛 : 새;
  return 근거열쇠(옛) > 근거열쇠(새) ? 옛 : 새;
}
/** 같은 이름의 사실 둘 → 남길 사실(값 · 근거 · 확인이 함께 다닌다). */
function 사실고르기(옛, 새) {
  const 붙임 = (f) => ({ ...f, evidenceAt: 근거때(f) });
  const r = 고르기({ 값: 옛.value, 때: 옛.observedAt, 사실: 붙임(옛) }, { 값: 새.value, 때: 새.observedAt, 사실: 붙임(새) },
    { 근거고르기: (x, y) => ({ 사실: 근거고르기(x.사실, y.사실) }) });
  return { ...r.사실, value: 빈값(r.값) ? null : r.값, observedAt: 때(r.때) || null };
}
/**
 * 정정 카드의 사실을 이긴 정정 쪽 사실(새)로 바꾼다. 값과 근거(주소 · 인용)가 같으면 확인 기록을 합쳐(확인합치기) 같은 정정을 다시 읽어도
 * 「확인됨」과 연 횟수를 잃지 않고, 본 때는 늦은 쪽이다(12-18 수집 서버 d 검수 GPT C: 다시 읽은 정정이 확인을 지워 지난 마감 공고가
 * 거르기에서 빠지지 않고 근거를 다시 열었다). 물려받은 표시(inherited)는 새 쪽을 따른다.
 * 물려받은 값(일반 관측)을 정정 쪽 사실로 바꿀 때는 본 때도 정정 쪽 것이다. 일반 관측의 늦은 때를 정정 사실에 물려주면 그 뒤에 온 더 늦은
 * 정정이 그 때에 져, 같은 관측들이 도착한 차례에 따라 분야가 갈린다(12-18 수집 서버 d r2 검수 GPT GA1: 08시 정정 → 15시 일반 A → 10시 정정 A →
 * 12시 정정 B에서 A가 15시로 남아 B를 이겼다). 둘 다 정정에서 왔으면 같은 값의 늦은 때다.
 */
function 정정사실바꾸기(옛, 새) {
  const 같음 = String(옛.value ?? '') === String(새.value ?? '') && 근거열쇠(옛) === 근거열쇠(새);
  const 본때 = 옛.inherited === true && 새.inherited !== true ? (새.observedAt ?? null) : 늦은때(옛.observedAt ?? null, 새.observedAt ?? null);
  const 바꿈 = 같음 ? { ...확인합치기(옛, 새), value: 새.value, observedAt: 본때 } : { ...새 };
  if (새.inherited === true) 바꿈.inherited = true; else delete 바꿈.inherited;
  return 바꿈;
}
/**
 * 정정 카드의 「모집 분야」 둘 → 남길 사실. 일반 관측에서 온 값은 물려받은 값(inherited)이다. 정정에서 온 값이 물려받은 값을 늘 이기고,
 * 둘 다 정정에서 왔으면 늦게 본 쪽(때를 모르거나 같으면 이긴 정정 쪽), 둘 다 물려받았으면 일반 카드끼리처럼 사실고르기다. 그래서 정정과
 * 일반 관측이 어떤 차례로 도착해도 같은 분야가 남는다(12-18 수집 서버 d 검수 GPT C: 08시 정정 → 15시 일반 → 12시 정정 차례에서
 * 15시 일반 관측의 분야가 12시 정정의 분야를 이겨, 카드 마감과 분야별 마감이 갈렸다).
 */
function 분야고르기(옛, 새, 정정편) {
  const 옛물림 = 옛.inherited === true, 새물림 = 새.inherited === true;
  if (옛물림 !== 새물림) return 옛물림 ? 정정사실바꾸기(옛, 새) : 옛;
  if (옛물림) return { ...사실고르기(옛, 새), inherited: true };
  const 그때 = 시각(새.observedAt), 이때 = 시각(옛.observedAt);
  if (Number.isFinite(그때) && Number.isFinite(이때) && 그때 !== 이때) return 그때 > 이때 ? 정정사실바꾸기(옛, 새) : 옛;
  return 정정편 === 'gone' ? 정정사실바꾸기(옛, 새) : 옛;
}

// 카드 만들기 · 붙이기 ---------------------------------------------------------------------------------------------------

function 출처들(c, who) {
  return [...new Set([c.url, c.officialUrl].filter(Boolean))].map((url) => ({ url, who }));
}
const 새사실 = (f, 본때) => ({
  name: f.name, value: f.value, sourceUrl: f.sourceUrl, quote: f.quote, check: null, checkedAt: null, checkedUrl: null, tries: 0,
  observedAt: 본때 || null, evidenceAt: 본때 || null,
});

function 새카드(c, { id, keys, who, at, 본때 }) {
  const card = {
    id, section: c.section, keys: [...keys], title: c.title, url: c.url, officialUrl: c.officialUrl, organizer: c.organizer, round: c.round,
    summary: c.summary, facts: 사실자르기(c.facts).map((f) => 새사실(f, 본때)), deadline: c.deadline, eligibility: c.eligibility, aiClause: c.aiClause, whyUs: c.whyUs,
    debate: c.debate ?? null,
    mediaRefs: Array.isArray(c.mediaRefs) ? c.mediaRefs.slice(0, 미디어한도) : [],
    observed: {
      ...(c.deadline ? { deadline: 본때 } : {}), ...(마감정정인가(c) ? { deadlineFix: true, ...(때(본때) ? { deadlineFixAt: 본때 } : {}) } : {}),
      ...(c.aiClause ? { aiClause: 본때 } : {}),
    },
    marks: 표시적기(표시(c)), foundBy: [who], sources: 출처들(c, who), firstSeenAt: at, lastSeenAt: at, changedAt: at, contentSha: null,
    screen: null, judgedSha: null, batch: null, decision: null, labels: [], seen: 1,
  };
  card.contentSha = 내용해시(card);
  return card;
}

function 출처더하기(card, list) {
  for (const s of list) if (card.sources.length < 출처한도 && !card.sources.some((x) => x.url === s.url)) card.sources.push(s);
}

/** 정정 공지에서 온 카드인가: `바뀐 점` 사실에 값이 있다(요청문이 정정 공지에만 적게 한다). */
const 정정카드 = (c) => Array.isArray(c?.facts) && c.facts.some((f) => f?.name === '바뀐 점' && !빈값(f.value));

/** 들어온 카드의 마감이 정정 관측인가: 정정 공지이고 마감이 있거나, 빈 마감도 값인 칸(강사 모집)이다. */
const 마감정정인가 = (c) => 정정카드(c) && (!빈값(c.deadline) || 빈마감정정칸.has(c.section));

/**
 * 앞 판 카드의 정정 표시 채우기(12-18 수집 서버 검수 b GB5) → 채웠나. 공모전 요청문은 앞 판부터 정정 공지에 `바뀐 점`을 적게 했지만 정정 표시
 * (observed.deadlineFix)는 이번 판에 생겼다. 선별은 앞 판이 쓴 카드 파일(version 1)을 처음 읽을 때 카드마다 한 번 부른다. 값 있는 `바뀐 점`이 있고
 * 마감을 정정 값으로 칠 수 있으면(새카드와 같은 조건) 정정 표시와 정정 때(그 `바뀐 점`을 본 때)를 채운다 — 늦게 본 옛 글이 연장 마감을 덮지 않게.
 * 앞 판 카드는 마감이 어느 관측에서 왔는지 남기지 않았으므로 이것은 짐작이다. 날짜 마감은 마감을 본 때가 `바뀐 점`을 본 때와 같거나 뒤일 때 정정
 * 값으로 친다. 마감을 `바뀐 점`보다 앞서 본 뒤 다시 보지 않은 카드(마감 없는 정정 공지가 일반 마감 카드에 붙은 경우)는 채우지 않는다(12-18 수집 서버
 * 검수 b 둘째 회차 GA1). 다만 같은 값을 다시 보면 마감을 본 때가 늦춰지므로(위 합치기), 정정 공지 뒤에 같은 마감을 다시 본 카드는 정정에서 오지 않은
 * 마감도 채운다(예: 12-03 마감 12-20 → 12-05 마감 없는 「심사 일정 변경」 → 12-06 같은 마감 재관측). 그 뒤 `바뀐 점` 없이 다른 마감을 가져온 일반
 * 관측은 다음 정정 관측이 올 때까지 진다. 설계 7절 「수집 서버 대화 받기 · 앞 판 옮기기 잣대」의 한계 4로 두고 시험으로 고정했다(규칙은 바꾸지 않는다 —
 * 채우기를 걷으면 연장 마감이 다시 읽은 옛 글에 덮이고, `바뀐 점` 글로 좁히면 짐작이 하나 는다). 두 때 가운데 하나라도 없으면 가를 수 없어 채우지 않는다.
 * 빈 마감(강사 모집)은 본 때를 적지 않으므로 `바뀐 점`의 때만 본다 — 앞 판 카드 파일에는 강사 모집 칸이 없어 실제로는 오지 않는다.
 * 새 판이 쓴 파일(version 2)은 표시가 없으면 정정이 아니라 부르지 않는다.
 */
export function 앞판정정채우기(card) {
  if (!card || typeof card !== 'object' || !마감정정인가(card)) return false;
  const 본 = 본때칸(card);
  if (Object.hasOwn(본, 'deadlineFix')) return false;
  const t = 때(card.facts.find((f) => f?.name === '바뀐 점' && !빈값(f.value))?.observedAt);
  if (!t) return false;
  if (!빈값(card.deadline)) {
    const 마감때 = 때(본.deadline);
    if (!마감때 || 시각(마감때) < 시각(t)) return false;
  }
  본.deadlineFix = true;
  본.deadlineFixAt = t;
  return true;
}

/**
 * 두 카드 가운데 마감이 이기는 쪽 → 'kept' | 'gone'(한쪽이라도 정정일 때만 부른다). 한쪽만 정정이면 그쪽이다. 둘 다 정정이면 정정을 늦게 본 쪽이다 —
 * 정정 때(observed.deadlineFixAt)는 정정 관측의 때라 같은 마감을 본 일반 관측이 늦추지 못한다(GA2). 때도 같으면 마감 글자 차례가 뒤인 쪽이다.
 */
function 정정편고르기(kept, 본, gone, 그본) {
  const a = 본.deadlineFix === true, b = 그본.deadlineFix === true;
  if (a !== b) return a ? 'kept' : 'gone';
  const x = 시각(본.deadlineFixAt), y = 시각(그본.deadlineFixAt);
  if (x !== y) return x > y ? 'kept' : 'gone';
  return String(kept.deadline ?? '') >= String(gone.deadline ?? '') ? 'kept' : 'gone';
}

/** 사실 목록을 한도까지 자른다. 한도 밖에 지킬 사실(값이 있고 앞에 없는 이름)이 있으면 뒤쪽 다른 사실이 자리를 내준다(GA7 · 카본 A1). */
function 사실자르기(facts) {
  const 앞 = facts.slice(0, 사실한도);
  for (const f of facts.slice(사실한도)) {
    if (!지킬사실.has(f?.name) || 빈값(f.value) || 앞.some((x) => x?.name === f.name)) continue;
    const j = 앞.findLastIndex((x) => !지킬사실.has(x?.name));
    if (j < 0) break;
    앞[j] = f;
  }
  return 앞;
}
/** 사실 하나를 한도 안에서 더한다. 한도가 찼으면 지킬 사실만 뒤쪽 다른 사실의 자리를 받는다(GA7 · 카본 A1). */
function 사실넣기(facts, f) {
  if (facts.length < 사실한도) { facts.push({ ...f }); return; }
  if (!지킬사실.has(f.name) || 빈값(f.value)) return;
  const j = facts.findLastIndex((x) => !지킬사실.has(x.name));
  if (j >= 0) facts[j] = { ...f };
}

/**
 * 강사 모집의 다른 글인가(12-18 설계 넷째 회차 GA1 · 수집 서버 검수 b GB3). 카드 하나는 공식 글 하나라 제목과 공고번호가 같아도 합치지 않는다.
 * - 공식 글 주소가 같으면 같은 글이다.
 * - 기관이 둘 다 적혔고 다르면 다른 글이다(한 포털 목록에서 찾은 두 기관의 같은 제목 모집이 같은 안내 주소로 합쳐지지 않게).
 * - 공식 글 주소가 둘 다 있고 서로 다르면 기관이 둘 다 같게 적히고 마감도 같을 때만 포털 사본이라 합친다.
 * 한쪽 주소를 모르면 위 둘째 규칙만 본다(같음 근거로 합친다).
 */
function 다른글(a, b) {
  if (a.section !== 'lecturer' || b.section !== 'lecturer') return false;
  if (!빈값(a.officialUrl) && a.officialUrl === b.officialUrl) return false;
  const p = 주최글(a.organizer), q = 주최글(b.organizer);
  if (p && q && p !== q) return true;
  if (빈값(a.officialUrl) || 빈값(b.officialUrl)) return false;
  return !p || !q || (a.deadline ?? null) !== (b.deadline ?? null);
}

/** 카드의 마감 · AI 조항을 본 때를 담는 칸. 마감이 정정 공지에서 왔으면 deadlineFix(참)와 정정 때(deadlineFixAt)도 둔다(내용 해시에는 들지 않는다). */
const 본때칸 = (card) => (card.observed && typeof card.observed === 'object' && !Array.isArray(card.observed) ? card.observed : (card.observed = {}));

/**
 * 카드 둘을 합친다(gone → kept) → 내용이 바뀌었나. 들어온 카드도 새 카드 꼴로 만들어 이 길로 붙인다 — 두 길이 같은 답을 낸다.
 * 글 칸은 빈칸만 채우고, 마감 · AI 조항 · 사실은 고르기로 고른다. 내용 해시가 바뀌면 바뀐 때를 at으로 적는다.
 */
function 카드붙이기(kept, gone, { at }) {
  const marks = 표시적기(표시더하기(표시(kept), 표시(gone)));
  for (const k of 글칸) if (빈값(kept[k]) && !빈값(gone[k])) kept[k] = gone[k];
  const 본 = 본때칸(kept), 그본 = gone.observed && typeof gone.observed === 'object' ? gone.observed : {};
  // 정정 마감(12-18 강사 모집 설계 GA3 · 수집 서버 검수 GA1~GA3): 한쪽만 정정 공지(`바뀐 점`)에서 왔으면 그쪽 마감이 이긴다. 기관이 옛 공고 글을
  // 둔 채 정정을 알리면 다음 수집이 옛 글만 다시 보고 늦게 본 옛 마감으로 정정을 덮을 수 있어서다. 둘 다 정정이면 정정을 늦게 본 쪽이다(정정편고르기).
  // 둘 다 아니면 예전처럼 고르기다. 강사 모집은 정정의 빈 마감(상시 분야 추가)도 값이라 아는 날짜에 지지 않는다.
  // 사실 「마감」 · 「모집 분야」도 이긴 정정 쪽에 있으면 그쪽을 따른다(화면의 마감 · 분야별 마감과 차례의 마감이 갈리지 않게).
  const 옛정정 = 본.deadlineFix === true, 새정정 = 그본.deadlineFix === true;
  const 정정편 = 옛정정 || 새정정 ? 정정편고르기(kept, 본, gone, 그본) : null;
  const 이긴마감사실 = !정정편 || Boolean((정정편 === 'gone' ? gone : kept).facts?.some((x) => x?.name === '마감'));
  // 이긴 정정 쪽에 사실 「마감」이 없으면 진 쪽의 「마감」은 이긴 마감과 날짜가 같을 때만 남긴다(이긴 마감이 비었으면 남기지 않는다, GA1).
  const 마감맞음 = (f) => !빈값(kept.deadline) && String(f?.value ?? '').slice(0, 10) === String(kept.deadline).slice(0, 10);
  for (const [칸, 조항] of [['deadline', false], ['aiClause', true]]) {
    if (칸 === 'deadline' && 정정편) {
      const 같음 = (kept.deadline ?? null) === (gone.deadline ?? null), 이긴본 = 정정편 === 'gone' ? 그본 : 본;
      // 본 때는 고르기처럼 고른 값의 때(같은 값이면 늦은 때)이고, 정정 때는 이긴 정정의 때(둘 다 같은 값의 정정이면 늦은 때)다.
      const 본때값 = 같음 ? 늦은때(때(본.deadline) || null, 때(그본.deadline) || null) : 때(이긴본.deadline) || null;
      const 정정때값 = 옛정정 && 새정정 && 같음 ? 늦은때(때(본.deadlineFixAt) || null, 때(그본.deadlineFixAt) || null) : 때(이긴본.deadlineFixAt) || null;
      if (정정편 === 'gone') kept.deadline = gone.deadline ?? null;
      if (!빈값(kept.deadline) && 본때값) 본.deadline = 본때값; else delete 본.deadline;
      본.deadlineFix = true;
      if (정정때값) 본.deadlineFixAt = 정정때값; else delete 본.deadlineFixAt;
      continue;
    }
    const r = 고르기({ 값: kept[칸] ?? null, 때: 때(본[칸]) || null }, { 값: gone[칸] ?? null, 때: 때(그본[칸]) || null }, { 조항 });
    kept[칸] = 빈값(r.값) ? null : r.값;
    if (때(r.때) && !빈값(r.값)) 본[칸] = r.때; else delete 본[칸];
    if (칸 === 'deadline') { delete 본.deadlineFix; delete 본.deadlineFixAt; }
  }
  // 진 쪽 「마감」은 합치기 전에 걸러 사실 16개 한도의 자리를 잠깐이라도 빼앗지 않게 한다(카본 b B1).
  if (!이긴마감사실) {
    const j = kept.facts.findIndex((x) => x.name === '마감');
    if (j >= 0 && !마감맞음(kept.facts[j])) kept.facts.splice(j, 1);
  }
  // 일반 관측에서 온 「모집 분야」는 정정 카드 안에서 물려받은 값(inherited)으로 둔다. 일반 카드에 정정이 이기면 그 카드의 분야가 그렇게 되고,
  // 정정 카드에 일반 관측의 분야를 채울 때도 그렇다(아래). 둘 다 정정이면 물려받은 분야는 정정에서 온 분야에 늘 지고, 본 때는 같은 종류끼리만 견준다
  // (12-18 수집 서버 d 검수 GPT C: 08시 정정 → 15시 일반 → 12시 정정 차례에서 분야가 15시 일반 값으로 남아 마감과 분야별 마감이 갈렸다).
  if (정정편 === 'gone' && !옛정정) for (const x of kept.facts) if (x?.name === '모집 분야') x.inherited = true;
  for (const f of gone.facts || []) {
    if (!이긴마감사실 && f.name === '마감' && !마감맞음(f)) continue;
    const i = kept.facts.findIndex((x) => x.name === f.name);
    if (정정편 && 정정사실.has(f.name)) {
      // 이긴 정정 쪽의 사실이 남는다. 이긴 쪽에 없는 사실은 다른 쪽 것으로 채운다(「마감」은 아래에서 이긴 마감과 맞춘다).
      // 「모집 분야」는 분야고르기다: 정정에서 온 값이 일반 관측에서 물려받은 값을 늘 이기고, 둘 다 정정에서 왔으면 그 사실을 늦게 본 쪽이다
      // (이긴 정정이 분야를 말하지 않아 앞 정정에서 물려받은 값이면, 늦게 도착한 사이 정정의 분야가 그 값에 지지 않게 — 수집 서버 c 검수 GC2).
      // 「마감」은 카드 마감과 갈리지 않게 이긴 정정 쪽을 그대로 따른다. 바꿀 때 값과 근거가 같으면 확인 기록을 합친다(정정사실바꾸기).
      const 들어온 = f.name === '모집 분야' && !새정정 ? { ...f, inherited: true } : f;
      if (i < 0) 사실넣기(kept.facts, 들어온);
      else if (f.name === '모집 분야') kept.facts[i] = 분야고르기(kept.facts[i], 들어온, 정정편);
      else if (정정편 === 'gone') kept.facts[i] = 정정사실바꾸기(kept.facts[i], 들어온);
    } else if (i >= 0) kept.facts[i] = 사실고르기(kept.facts[i], f);
    else 사실넣기(kept.facts, f);
  }
  for (const w of gone.foundBy || []) if (!kept.foundBy.includes(w)) kept.foundBy.push(w);
  // 화면 자료는 찾은 쪽마다 모아 5개까지 둔다(같은 주소는 한 번). 내용 해시에 넣지 않아 다시 판정하지 않는다.
  const 화면 = Array.isArray(kept.mediaRefs) ? kept.mediaRefs : (kept.mediaRefs = []);
  for (const m of Array.isArray(gone.mediaRefs) ? gone.mediaRefs : []) if (화면.length < 미디어한도 && m?.url && !화면.some((x) => x.url === m.url)) 화면.push({ ...m });
  출처더하기(kept, gone.sources || []);
  for (const k of gone.keys || []) if (!kept.keys.includes(k)) kept.keys.push(k);
  if (gone.firstSeenAt < kept.firstSeenAt) kept.firstSeenAt = gone.firstSeenAt;
  if (gone.lastSeenAt > kept.lastSeenAt) kept.lastSeenAt = gone.lastSeenAt;
  if (!kept.decision && gone.decision) kept.decision = gone.decision;
  kept.marks = marks;
  kept.seen = (kept.seen || 1) + (gone.seen || 1);
  const sha = 내용해시(kept);
  if (sha === kept.contentSha) return false;
  kept.contentSha = sha;
  kept.changedAt = at;
  return true;
}

/** 들어온 카드를 있는 카드에 붙인다 → 내용이 바뀌었나(본때는 이 원문을 본 때 — 편지함을 도는 차례가 값을 정하지 않게). */
function 들어온것붙이기(kept, c, { who, at, 본때 }) {
  return 카드붙이기(kept, 새카드(c, { id: kept.id, keys: 열쇠들(c), who, at, 본때 }), { at });
}

/**
 * 열쇠를 카드에 잇는다. 그 열쇠가 이미 살아 있는 다른 카드를 가리키면 그대로 둔다 — 한 주소를 여러 항목이 함께 쓰면
 * 별칭은 먼저 잡은 카드를 가리키고, 나머지는 카드의 keys로 찾는다(합치기가 모든 카드의 keys를 본다).
 */
function 열쇠잇기({ cards, aliases }, k, id) {
  const 지금 = Object.hasOwn(aliases, k) ? 따라가기(aliases, k) : null;
  if (지금 === null || 지금 === id || !cards[지금]) aliases[k] = id;
}

const 차례 = (a, b) => String(a.firstSeenAt).localeCompare(String(b.firstSeenAt)) || a.id.localeCompare(b.id);

/**
 * 카드 하나를 합친다 → { id, 새카드, 바뀜 }.
 * 묶음 = { cards: {id: card}(그 칸), aliases: {열쇠|옛 id: id}(모든 칸) }. 판단있음(id)는 사람 판단 사본에 그 id가 있는지다
 * (카드에 붙은 decision도 판단으로 본다). 관측은 이 카드를 본 때(ISO, 원문 회차의 끝난 때)이고 없으면 now다.
 */
export function 합치기(묶음, c, { who, now, 판단있음 = () => false, 관측 } = {}) {
  const { cards, aliases } = 묶음;
  const keys = 열쇠들(c);
  const 공모 = 마감칸.has(c.section); // 마감 칸이면 같은 공고 어림 대조(동일공고)도 쓴다
  const at = iso(now);
  const 본때 = 때(관측) ? new Date(Date.parse(관측)).toISOString() : at;
  const 모든카드 = Object.values(cards);

  // 같은 자리의 카드: 별칭과 카드의 keys로 같은 열쇠를 찾는다(한 주소를 여러 항목이 함께 쓰면 별칭은 그중 한 카드만 가리킨다).
  const 열쇠모음 = new Set(keys), 같은자리 = new Set();
  for (const k of keys) {
    const id = Object.hasOwn(aliases, k) ? 따라가기(aliases, k) : 아이디(c.section, k);
    if (cards[id]) 같은자리.add(id);
  }
  for (const card of 모든카드) if (Array.isArray(card.keys) && card.keys.some((k) => 열쇠모음.has(k))) 같은자리.add(card.id);

  // 근거의 세기(같음으로만, 늘 같은 제목에 더해): 3 같은 주최의 같은 공고번호, 2 같은 자리, 1 동일공고(공모).
  // 주소 · 공고번호가 같아도 제목이 글자까지 같지 않으면 다른 항목(부문 · 트랙)이다 — 의심스러우면 합치지 않는다.
  const 꼴 = 공모 ? 동일공고꼴(c) : null;
  const 내제목 = 제목글(c.title);
  const 내표시 = 표시(c);
  const 해뗀 = (k) => k.replace(/\|[^|]*$/, '');
  const 내주소 = new Set(keys.map(해뗀));
  const 맞은 = [];
  for (const card of 모든카드) {
    if (!내제목 || 내제목 !== 제목글(card.title)) continue;
    if (다른글(c, card)) continue; // 강사 모집: 공식 글 주소와 마감이 모두 다른 글(12-18 설계 넷째 회차)
    if (표시다름(내표시, 표시(card))) continue; // 회차 · 공고번호 · 모집 연도가 서로 다르게 적혔다
    // 동일공고인데 안내 주소까지 같으면 해를 몰라 열쇠만 갈린 것이다 — 같은 자리로 친다(마감이 빈 2차 대신 해를 아는 1차에 2차 소식이 붙지 않게).
    const s = 공고번호같음(c, card) ? 3 : 같은자리.has(card.id) ? 2
      : 공모 && 그록.동일공고(꼴, 동일공고꼴(card)) ? ((card.keys || []).some((k) => 내주소.has(해뗀(k))) ? 2 : 1) : 0;
    if (s) 맞은.push({ card, s });
  }
  // 들어온 카드가 서로 갈리는 후보들(표시나 모집 해가 다르다)과 맞으면 어느 것인지 모른다 — 같거나 더 센 다른 후보와 갈리는 후보는 뺀다.
  const 갈림 = (a, b) => 표시다름(표시(a), 표시(b)) || (Boolean(해열쇠(a)) && Boolean(해열쇠(b)) && 해열쇠(a) !== 해열쇠(b));
  const 세기 = new Map(맞은.filter((x) => !맞은.some((y) => y !== x && y.s >= x.s && 갈림(x.card, y.card))).map((x) => [x.card.id, x.s]));

  if (!세기.size) {
    // 지운 카드 · 남은 카드(같은 주소를 함께 쓰는 다른 항목 포함)의 id를 다시 쓰지 않는다. 이 카드의 열쇠 별칭이 다른 카드를 가리키고 있으면
    // 별칭은 그대로 두고, 다음에 같은 항목이 오면 카드의 keys로 찾는다.
    let id = 아이디(c.section, keys[0]);
    for (let n = 1; Object.hasOwn(aliases, id) || cards[id]; n += 1) id = 아이디(c.section, `${keys[0]}#${at}${n > 1 ? `#${n}` : ''}`);
    cards[id] = 새카드(c, { id, keys, who, at, 본때 });
    for (const k of keys) 열쇠잇기(묶음, k, id);
    return { id, 새카드: true, 바뀜: true };
  }

  // 붙일 곳은 근거가 가장 센 카드(닻)다. 남은 후보는 제목이 모두 같고 서로 갈리지 않으며, 그 가운데 닻이나 들어온 카드와 같은 자리이거나
  // 닻과 공고번호 · 동일공고로 같은 것만 함께 합친다(두 자리를 잇는 원문).
  const 후보 = [...세기.keys()].map((id) => cards[id]);
  // 강사 모집은 들어온 카드와 공식 글 주소가 같은 카드가 그 글의 카드다 — 근거가 같아도 다른 주소의 카드보다 먼저 닻이 된다(GB4). 다른 주소의 카드가
  // 닻이 되면 같은 글의 정정이 다른 글에 붙고 정작 그 글의 카드는 옛 마감으로 남는다.
  const 같은글 = (x) => (c.section === 'lecturer' && !빈값(c.officialUrl) && x.officialUrl === c.officialUrl ? 1 : 0);
  const 닻 = [...후보].sort((a, b) => 같은글(b) - 같은글(a) || 세기.get(b.id) - 세기.get(a.id) || 차례(a, b))[0];
  const 무리 = 후보.filter((x) => x === 닻 || (!다른글(닻, x) && (같은자리.has(x.id) || x.keys.some((k) => 닻.keys.includes(k)) || 공고번호같음(닻, x)
    || (공모 && 그록.동일공고(동일공고꼴(닻), 동일공고꼴(x)))))).sort(차례);
  // 남길 id: 처음 본 카드, 사람 판단이 붙은 카드가 있으면 그 카드(판단이 닻에 붙었으면 닻).
  const 판단됨 = (card) => Boolean(card.decision) || 판단있음(card.id);
  const kept = 판단됨(닻) ? 닻 : 무리.find(판단됨) || 무리[0];
  let 판단붙음 = 판단됨(kept), 바뀜 = false;
  for (const card of [닻, ...무리.filter((x) => x !== 닻)]) { // 닻부터 합친다(닻이 늘 들어간다)
    if (card === kept) continue;
    const 그판단 = 판단됨(card);
    if (판단붙음 && 그판단) continue; // 사람 판단이 둘 다 붙었으면 합치지 않는다(어느 판단도 화면에서 떨어지지 않게)
    카드붙이기(kept, card, { at });
    delete cards[card.id];
    aliases[card.id] = kept.id;
    for (const k of card.keys || []) 열쇠잇기(묶음, k, kept.id);
    판단붙음 = 판단붙음 || 그판단;
    바뀜 = true;
  }
  if (들어온것붙이기(kept, c, { who, at, 본때 })) 바뀜 = true;
  for (const k of [...keys, ...열쇠들(kept)]) { if (!kept.keys.includes(k)) kept.keys.push(k); 열쇠잇기(묶음, k, kept.id); }
  return { id: kept.id, 새카드: false, 바뀜 };
}

// 이웃 --------------------------------------------------------------------------------------------------------------------

/**
 * 이웃을 찾는 자리: 안내 주소(공모 열쇠에서 해를 뗀다 — 마감을 한쪽만 알아도 찾게)와 같은 주최의 공고번호(공모).
 * 해 · 회차 · 공고번호가 서로 다르게 적힌 카드는 이웃찾기가 뺀다.
 */
const 자리열쇠들 = (card) => {
  const 마감 = 마감칸.has(card.section);
  const keys = (Array.isArray(card.keys) && card.keys.length ? card.keys : 열쇠들(card)).map((k) => (마감 ? k.replace(/\|[^|]*$/, '') : k));
  const 번호 = 마감 ? 공고번호글(card) : '', 주최 = 주최글(card.organizer);
  return [...new Set(번호 && 주최 ? [...keys, `${card.section}|no:${주최}|${번호}`] : keys)];
};

/** 칸 하나의 카드로 자리 색인(열쇠 → 카드들)을 만든다. 선별이 바퀴마다 한 번 만들어 이웃찾기에 준다. */
export function 자리색인(cards) {
  const 색인 = new Map();
  for (const card of cards) for (const k of 자리열쇠들(card)) {
    if (!색인.has(k)) 색인.set(k, []);
    색인.get(k).push(card);
  }
  return 색인;
}

/**
 * 카드와 같은 자리(열쇠)를 함께 쓰는 다른 카드 → { 안씀, 품음, 같은쪽 }(먼저 본 차례). 표시(회차 번호 · 공고번호 · 모집 연도)가 서로 다른 카드는 이웃이 아니다.
 * 안씀: 사람이 「안 씀」으로 고른 카드(제목이 달라 합쳐지지 않았다 — 「안 씀」이 제목 표기 차이로 끊기지 않게 판정이 견준다).
 * 품음: 한쪽 제목이 다른 쪽을 품는 카드(같은 안내 쪽의 다른 항목일 수 있다).
 * 같은쪽: 그 밖에 같은 안내 주소를 함께 쓰는 카드(한 안내 쪽의 다른 항목은 두 카드로 두고 딱지로 잇는다 — 설계 6-7 1).
 */
export function 이웃찾기(색인, card) {
  const 안씀 = [], 품음 = [], 같은쪽 = [], 본 = new Set([card.id]);
  const 내표시 = 표시(card);
  for (const k of 자리열쇠들(card)) for (const x of 색인.get(k) || []) {
    if (본.has(x.id)) continue;
    본.add(x.id);
    if (표시다름(내표시, 표시(x))) continue;
    if (x.decision?.status === '안 씀') 안씀.push(x);
    else if (제목품음(card.title, x.title)) 품음.push(x);
    else 같은쪽.push(x);
  }
  return { 안씀: 안씀.sort(차례), 품음: 품음.sort(차례), 같은쪽: 같은쪽.sort(차례) };
}

/** 시험 자리: 쌓인 두 카드를 합치는 길(합치기 안에서도 쓰는 그 함수). */
export const 시험 = Object.freeze({ 카드붙이기, 사실고르기 });
