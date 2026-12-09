// SYNK Filter 카드 4줄, 3분 대본, 다듬기 꾸러미와 Fact-Lock (WaveC v0.6 2.5절)
// - 카드: why 90자(닫힌 틀 + 날짜 마디), 사실 0~2줄(각 60자, 고위험 조언 차단), 닫힌 행동 6종
// - 대본: N = D + K, 여는 말 + 소식 블록 K개(각 300음절) + 닫는 말, 최대 1,000음절(초당 5.5음절, 182초)
// - 다듬기 꾸러미: 특징 꾸러미만(URL 없음), idempotencyKey rf_<UUID>, 카드당 450자 · 합계 1,350자, 카드별 넌스 ⟪PII_<nonce>:종류:n⟫
// - Fact-Lock(서버와 화면 2중): 목표 표시 이름 · 출처 · 수치 · 단위 · 날짜 · 고유명사 · 방향성 뒤집기 · 이음말 새 사실 · 타 카드 넌스 · 고위험 · 금지 기호
// 순수 함수. DOM · Node 의존 없음.

import { FILTER_COPY, fill, copyViolations } from './copy.mjs';
import { isHighRisk, findDates, FACT_CHARS, stripJosa } from './extract.mjs';
import { hasUrlText } from './url-guard.mjs';

export const BRIEF = Object.freeze({ WHY_MAX: 90, FACT_MAX: 2, FACT_CHARS, ACTION_MAX: 40, BLOCK_SYL: 300, OPEN_SYL: 40, CLOSE_SYL: 60, TOTAL_SYL: 1000, SYL_PER_SEC: 5.5, CARD_CHARS: 450, TOTAL_CHARS: 1350, TOPIC_MAX: 80 });

const ACTION_CODES = Object.freeze({ decide: 'todo', deadline: 'todo', checkImpact: 'todo', prepare: 'todo', useForThinking: 'think', openNumbers: 'open' });

function dateLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : '';
}
function fitWhy(kind, goalName, dateHit) {
  const tmpl = FILTER_COPY.why[kind] || FILTER_COPY.why.none;
  let clause = '';
  if (dateHit && dateHit.daysDiff >= 0) {
    const label = dateLabel(dateHit.iso);
    if (label) clause = dateHit.kind === 'deadline' ? fill(FILTER_COPY.why.dateApply, { 날짜: label }) : fill(FILTER_COPY.why.dateEffective, { 날짜: label });
  }
  let name = String(goalName || '');
  const make = () => [fill(tmpl, { 목표: name }), clause].filter(Boolean).join(' ');
  let why = make();
  if (why.length > BRIEF.WHY_MAX) { clause = ''; why = make(); }
  while (why.length > BRIEF.WHY_MAX && name.length > 2) { name = name.slice(0, -1); why = make(); }
  return why.slice(0, BRIEF.WHY_MAX);
}

/** 사실 후보 거르기: 60자 이내, 고위험 조언 제외, 최대 2줄 */
export function safeFacts(list) {
  return (list || []).map((f) => String(f).trim()).filter((f) => f && f.length <= BRIEF.FACT_CHARS && !isHighRisk(f)).slice(0, BRIEF.FACT_MAX);
}

function pickAction(kind, dateHit, hasFacts, hasUrl) {
  let key;
  if (kind === 'opportunity') key = dateHit && dateHit.daysDiff >= 0 && dateHit.kind === 'deadline' ? 'deadline' : 'decide';
  else if (kind === 'risk') key = dateHit && dateHit.daysDiff >= 0 && dateHit.kind === 'effective' ? 'prepare' : 'checkImpact';
  else if (kind === 'evidence') key = 'useForThinking';
  else key = hasUrl ? 'openNumbers' : 'useForThinking';
  if (!hasFacts && hasUrl && kind === 'none') key = 'openNumbers';
  return { code: ACTION_CODES[key], key, line: FILTER_COPY.actions[key] };
}

/**
 * buildCard(decision, { goals }) → Card
 * decision: cap3-selector의 Decision (title, siteName, url, kind, goalId, explain, cardPreview, sensitivity, thirdParty, itemKind)
 */
export function buildCard(d, { goals = [] } = {}) {
  const goal = goals.find((g) => g.goalId === d.goalId) || goals[0] || { text: '' };
  const kind = ['opportunity', 'risk', 'evidence'].includes(d.kind) ? d.kind : 'none';
  const dateHit = d.explain?.dateHit || d.scoreTerms?.signals?.dateHit || null;
  const facts = safeFacts(d.cardPreview?.facts);
  const hasUrl = !!d.url && d.itemKind !== 'text';
  const action = pickAction(kind, dateHit, facts.length > 0, hasUrl);
  const why = fitWhy(kind, goal.text, dateHit);
  return {
    cardId: `cd_${d.itemId.slice(3)}`,
    itemId: d.itemId,
    goalId: d.goalId,
    kind,
    title: String(d.title || '').slice(0, 160),
    why,
    facts,
    localWhy: why, // 다듬기가 되돌려질 때 돌아갈 로컬 원문
    localFacts: facts,
    noFactsLine: facts.length ? null : (d.itemKind === 'text' ? FILTER_COPY.noFacts.text : FILTER_COPY.noFacts.link),
    sourceUrl: hasUrl && /^https:\/\//.test(d.url) ? d.url : null,
    siteName: d.siteName || '',
    action: { code: action.code, line: action.line.slice(0, BRIEF.ACTION_MAX) },
    composedBy: 'local',
    factLock: 'ok',
    sensitivity: d.sensitivity || 'daily_taste',
    goalSensitivity: goal.sensitivity || 'daily_taste',
    thirdParty: d.thirdParty === true || goal.thirdParty === true,
    urlVerdict: d.urlVerdict || 'safe',
  };
}

/** 음절 수: 한글 음절 + 숫자 한 자리씩 + 영문 두 글자당 1 */
export function syllables(text) {
  const s = String(text ?? '');
  const hangul = (s.match(/[가-힣]/g) || []).length;
  const digits = (s.match(/\d/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  return hangul + digits + Math.ceil(latin / 2);
}

/**
 * buildScript({ cards, N, D, dayKey, scriptId }) → { scriptId, dayKey, segments, totalSyllables, estSec, minutes } | null (K=0)
 * N은 읽은 글만 센다(unreadable · blocked · pending 제외). 늘 N = D + K.
 */
export function buildScript({ cards = [], N = 0, D = 0, dayKey = '', scriptId = 'sc_local' } = {}) {
  const K = Math.min(3, cards.length);
  if (K === 0) return null;
  if (N !== D + K) throw new Error('N = D + K');
  const blocks = cards.slice(0, K).map((c, i) => {
    const parts = [`${String(i + 1).padStart(2, '0')}. ${c.title}`, c.why, ...c.facts, c.action.line];
    return { card: c, parts };
  });
  const blockText = (b) => b.parts.join(' ');
  for (const b of blocks) while (syllables(blockText(b)) > BRIEF.BLOCK_SYL && b.parts.length > 3) b.parts.splice(b.parts.length - 2, 1);
  const open = fill(FILTER_COPY.script.open, { N, K });
  const close = fill(FILTER_COPY.script.close, { D });
  const total = () => syllables(open) + syllables(close) + blocks.reduce((n, b) => n + syllables(blockText(b)), 0);
  // 넘치면 사실 둘째 줄부터 뒤 블록부터 덜어 낸다. 사실 0줄 블록은 억지로 채우지 않는다.
  for (let pass = 0; pass < 2 && total() > BRIEF.TOTAL_SYL; pass += 1) {
    for (let i = blocks.length - 1; i >= 0 && total() > BRIEF.TOTAL_SYL; i -= 1) {
      const b = blocks[i];
      if (b.parts.length > 3) b.parts.splice(b.parts.length - 2, 1);
    }
  }
  while (total() > BRIEF.TOTAL_SYL) {
    const b = blocks.reduce((x, y) => (syllables(blockText(y)) > syllables(blockText(x)) ? y : x));
    b.parts[0] = b.parts[0].slice(0, Math.max(10, b.parts[0].length - 20));
  }
  const seg = (kind, text, cardId = null, i = 0) => ({ segId: `${kind}${i ? `_${i}` : ''}`, kind, cardId, text, syllables: syllables(text), estSec: Math.round((syllables(text) / BRIEF.SYL_PER_SEC) * 10) / 10 });
  const segments = [seg('open', open), ...blocks.map((b, i) => seg('item', blockText(b), b.card.cardId, i + 1)), seg('close', close)];
  const totalSyllables = segments.reduce((n, s) => n + s.syllables, 0);
  const estSec = Math.round(totalSyllables / BRIEF.SYL_PER_SEC);
  return { scriptId, dayKey, segments, totalSyllables, estSec, minutes: Math.max(1, Math.round(estSec / 60)), estimateLine: fill(FILTER_COPY.script.estimate, { M: Math.max(1, Math.round(estSec / 60)) }) };
}

// ── 다듬기 꾸러미 ──
const LABEL_KINDS = { 이메일: 'email', 주민번호: 'rrn', 사업자번호: 'bizno', 계좌: 'account', 연락처: 'phone', 주소: 'address', 회사: 'company', 고객사: 'client', 대표: 'person', 사람: 'name', 가림: 'extra' };
const LABEL_RE = /\[(이메일|주민번호|사업자번호|계좌|연락처|주소|회사|고객사|대표|사람|가림)(?: ([0-9A-Z]{1,3}))?\]/g;
const NONCE_RE = /⟪PII_([0-9a-f]{8}):([a-z]+):(\d+)⟫/g;
const URL_IN_TEXT = /(?<![A-Za-z])(?:https?|ftp):\/\/\S+|(?<![A-Za-z])www\.\S+|www\.[a-z0-9-]+\.[a-z]{2,}\S*/gi;

function uuidFrom(rng) {
  const h = Array.from({ length: 32 }, () => Math.floor(rng() * 16).toString(16));
  h[12] = '4'; h[16] = ['8', '9', 'a', 'b'][Math.floor(rng() * 4)];
  return `${h.slice(0, 8).join('')}-${h.slice(8, 12).join('')}-${h.slice(12, 16).join('')}-${h.slice(16, 20).join('')}-${h.slice(20).join('')}`;
}
const nonceFrom = (rng) => Array.from({ length: 8 }, () => Math.floor(rng() * 16).toString(16)).join('');

/** 사람 표기([연락처 1])를 카드 고유 넌스 토큰으로 바꾸고, 되살림 표를 돌려준다. */
function nonceMask(text, nonce, table) {
  return String(text ?? '').replace(URL_IN_TEXT, '').replace(LABEL_RE, (m) => {
    if (!table.has(m)) table.set(m, `⟪PII_${nonce}:${LABEL_KINDS[m.slice(1).split(' ')[0].replace(']', '')] || 'extra'}:${table.size + 1}⟫`);
    return table.get(m);
  });
}

const SENSITIVE = new Set(['sensitive_raw', 'sensitive_derived']);
/** 다듬기로 보낼 수 있는 카드인가(sensitive_raw · sensitive_derived · thirdParty 금지, 민감 목표 금지). goal을 주면 그 목표도 본다. */
export function canRefineCard(card, goal = null) {
  if (!card || typeof card !== 'object') return false;
  if (SENSITIVE.has(card.sensitivity) || SENSITIVE.has(card.goalSensitivity) || card.thirdParty === true) return false;
  if (goal && !canRefineGoal(goal)) return false;
  return true;
}
/** 지금 목표 목록의 최신 목표가 다듬기에 보내도 되는가(일상 취향 목표만) */
export function canRefineGoal(goal) {
  return !!goal && goal.sensitive !== true && goal.sensitivity === 'daily_taste' && goal.thirdParty !== true;
}

/** 넌스 토큰(⟪PII_…⟫) 한가운데를 자르지 않는다. 걸치면 그 토큰 앞에서 자른다. */
export function slicePreservingNonces(text, max) {
  const s = String(text ?? '');
  if (s.length <= max) return s;
  let cut = Math.max(0, max);
  for (const m of s.matchAll(/⟪[^⟫]*(?:⟫|$)/g)) {
    const start = m.index, end = m.index + m[0].length;
    if (start < cut && cut < end) { cut = start; break; }
    if (start >= cut) break;
  }
  return s.slice(0, cut);
}

/**
 * buildRefinePayload({ cards, goals, rng, gen }) → { payload: { idempotencyKey, cards: [{ sid, kind, goalName, title, siteName, facts, sensitivity, thirdParty }] }, restore, skipped }
 * gen: 만든 시점의 세대 { subjectId, wipeEpoch, dayKey }. payload.gen(열거 · 직렬화되지 않음)으로 붙어 egress.refine이 전송 · 반영 직전에 대조한다.
 * URL 필드는 만들지 않는다. 카드당 450자, 합계 1,350자.
 */
export function buildRefinePayload({ cards = [], goals = [], rng = Math.random, gen = null } = {}) {
  const idempotencyKey = `rf_${uuidFrom(rng)}`;
  const out = [], restore = {}, skipped = [];
  let total = 0;
  for (const c of cards.slice(0, 3)) {
    // 카드에 박힌 목표 민감도는 낡을 수 있다. 지금 목표 목록에서 최신 목표를 찾아 함께 본다.
    const goal = goals.find((g) => g.goalId === c.goalId);
    if (!goal || !canRefineCard(c, goal)) { skipped.push({ cardId: c.cardId, code: 'SENSITIVE_BLOCKED' }); continue; }
    const nonce = nonceFrom(rng);
    const table = new Map();
    const item = {
      sid: c.cardId, kind: c.kind, goalName: nonceMask(goal.text, nonce, table), title: slicePreservingNonces(nonceMask(c.title, nonce, table), 160),
      siteName: slicePreservingNonces(nonceMask(c.siteName, nonce, table), 40), facts: (Array.isArray(c.localFacts ?? c.facts) ? c.localFacts ?? c.facts : []).slice(0, 2).map((f) => nonceMask(f, nonce, table)), sensitivity: c.sensitivity, thirdParty: c.thirdParty === true,
    };
    // 서버 관문과 같은 셈: sid · kind · sensitivity 글자도 카드 글자 수에 넣는다.
    const fixed = () => String(item.sid || '').length + String(item.kind || '').length + String(item.sensitivity || '').length;
    const size = () => fixed() + item.goalName.length + item.title.length + item.siteName.length + item.facts.join('').length;
    while (size() > BRIEF.CARD_CHARS && item.facts.length) item.facts.pop();
    if (size() > BRIEF.CARD_CHARS) item.title = slicePreservingNonces(item.title, Math.max(10, BRIEF.CARD_CHARS - fixed() - item.goalName.length - item.siteName.length));
    // 목표 이름이 길어 제목을 줄여도 넘치면 목표 이름도 줄여 카드당 상한을 지킨다.
    if (size() > BRIEF.CARD_CHARS) item.goalName = slicePreservingNonces(item.goalName, Math.max(0, BRIEF.CARD_CHARS - fixed() - item.title.length - item.siteName.length));
    // 그래도 넘치면(고정 글자가 비정상적으로 긴 카드) 보내지 않는다.
    if (size() > BRIEF.CARD_CHARS) { skipped.push({ cardId: c.cardId, code: 'VALUE' }); continue; }
    while (total + size() > BRIEF.TOTAL_CHARS && item.facts.length) item.facts.pop();
    if (total + size() > BRIEF.TOTAL_CHARS) { skipped.push({ cardId: c.cardId, code: 'VALUE' }); continue; }
    total += size();
    out.push(item);
    restore[c.cardId] = { nonce, table: Object.fromEntries([...table.entries()].map(([label, tok]) => [tok, label])) };
  }
  const payload = { idempotencyKey, cards: out };
  if (gen) for (const k of ['gen', '_gen']) Object.defineProperty(payload, k, { value: Object.freeze({ ...gen }) });
  return { payload, restore, skipped, chars: total };
}

// ── Fact-Lock ──
const UNIT_MULT = { 십만: 1e5, 백만: 1e6, 천만: 1e7, 십억: 1e9, 백억: 1e10, 천억: 1e11, 천: 1e3, 만: 1e4, 억: 1e8, 조: 1e12, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, k: 1e3, m: 1e6, bn: 1e9 };
// 통화 · 비율 · 세는 단위를 모두 값과 함께 열쇠로 남긴다(10달러 ↔ 10원, 5% ↔ 5%p, 10만 원 ↔ 10만 명을 잡는다).
const UNIT_KEY = { 원: '원', '₩': '원', 달러: '달러', $: '달러', 유로: '유로', '€': '유로', 엔: '엔', '¥': '엔', '%': '%', 퍼센트: '%', '%p': '%p', 퍼센트포인트: '%p', 포인트: '%p',
  percent: '%', dollar: '달러', dollars: '달러', people: '명', users: '명', day: '일', days: '일', hour: '시간', hours: '시간', month: '개월', months: '개월', year: '년', years: '년' };
for (const u of ['명', '건', '개', '일', '시간', '개월', '년', '배', '분', '월', '주']) UNIT_KEY[u] = u;
const KO_MULT = '(?:[십백천]?[만억]|조|천)';
const KO_COMPOUND = new RegExp(`\\d+(?:\\.\\d+)?\\s*${KO_MULT}(?:\\s*\\d+(?:\\.\\d+)?\\s*${KO_MULT})+`, 'g');
/**
 * 글의 수치를 정규화한 열쇠 집합. 열쇠는 「값」 또는 「값:단위」.
 * 영한 단위 정규화(1.5 billion ↔ 15억), 같은 단위의 만 · 억 · 조 환산(1,500,000원 ↔ 150만 원)은 같은 열쇠다. 음수 부호는 보존한다.
 */
export function numbersOf(text) {
  let s = String(text ?? '').replace(NONCE_RE, ' ').replace(/(?<=\d),(?=\d{3}(?:,\d{3})*(?!\d))/g, '');
  const out = new Set();
  // 날짜는 통째로 걷어 월 · 일 · 년 열쇠로만 남기고, 「15억 3천만」처럼 이어진 단위는 한 값으로 더한다
  const dates = findDates(s, Date.UTC(2026, 0, 1));
  for (const d of [...dates].reverse()) s = `${s.slice(0, d.index)} ${s.slice(d.index + d.len)}`;
  for (const d of dates) { out.add(`${d.m}:월`); out.add(`${d.d}:일`); if (d.yearGiven) out.add(`${d.y}:년`); }
  s = s.replace(KO_COMPOUND, (m) => String([...m.matchAll(/(\d+(?:\.\d+)?)\s*([십백천]?[만억]|조|천)/g)].reduce((n, x) => n + Number(x[1]) * UNIT_MULT[x[2]], 0)));
  const re = /(?:(?<![\dA-Za-z가-힣])([-−]|마이너스\s*))?([$€¥₩])?\s*(\d+(?:\.\d+)?)\s*([십백천]?[만억]|조|천|thousand|million|billion|trillion|bn|k\b|m\b)?\s*(퍼센트포인트|퍼센트|포인트|%p|%|원|달러|유로|엔|명|개월|개|건|배|일|시간|분|년|월|주|(?:percent|dollars?|people|users|days?|hours?|months?|years?)\b)?/gi;
  for (const m of s.matchAll(re)) {
    let v = Number(m[3]);
    const mult = (m[4] || '').toLowerCase();
    if (mult && UNIT_MULT[mult]) v *= UNIT_MULT[mult];
    if (m[1]) v = -v;
    const unit = UNIT_KEY[m[2] || ''] || UNIT_KEY[(m[5] || '').toLowerCase()] || '';
    const val = String(Math.round(v * 1000) / 1000);
    out.add(unit ? `${val}:${unit}` : val);
  }
  return out;
}
/** 날짜 정규화 집합: 연도를 적었으면 YYYY-MM-DD, 아니면 MM-DD */
export function datesOf(text) {
  const p2 = (n) => String(n).padStart(2, '0');
  return new Set(findDates(String(text ?? '').replace(NONCE_RE, ' '), Date.UTC(2026, 0, 1)).map((d) => `${d.yearGiven ? `${d.y}-` : ''}${p2(d.m)}-${p2(d.d)}`));
}
/** 연도를 적은 날짜는 원문과 똑같아야 하고, 연도를 뺀 날짜는 원문에 같은 월일이 한 해뿐일 때만 안다고 본다. */
function dateKnown(key, src) {
  if (key.length > 5) return src.has(key);
  const same = [...src].filter((k) => k.endsWith(key));
  return same.length > 0 && same.filter((k) => k.length > 5).length <= 1;
}
const latinNames = (s) => new Set((String(s ?? '').replace(NONCE_RE, ' ').match(/\b[A-Z][A-Za-z0-9]+(?:\s+[A-Z][A-Za-z0-9]+)*/g) || []).flatMap((x) => x.split(/\s+/)).map((x) => x.toLowerCase()));
const quoted = (s) => new Set((String(s ?? '').match(/「[^」]+」|『[^』]+』/g) || []));
const DIRECTION = [['연장', '단축'], ['증가', '감소'], ['인상', '인하'], ['상승', '하락'], ['확대', '축소'], ['허용', '금지'], ['시작', '중단'], ['출시', '종료'],
  // 결정 조건의 반대말
  ['유료', '무료'], ['필수', '선택'], ['가능', '불가'], ['포함', '제외'], ['찬성', '반대'], ['승인', '거절'], ['유지', '폐지'], ['개방', '제한']];
// 「오늘」 · 「줄 수 있는」에 걸리지 않게 늘다 · 줄다는 활용형으로만 본다.
const DIRECTION_RE = {
  가능: /(?<!불)가능/g, 거절: /거절|반려/g, 폐지: /폐지|중단/g, 제한: /제한|차단/g,
  증가: /(?:증가|늘어난|늘어|늘렸|늘리|늘었|늘린|늘고)/g,
  감소: /(?:감소|줄어든|줄어|줄였|줄이|줄었|줄인|줄고)/g,
};
const NEG_AFTER = /^[가-힣]{0,3}?(?:하지\s*않|되지\s*않|지\s*않|지\s*못|\s?안\s|\s*없|못|아닌|아니)/;
const NEG_BEFORE = /(?:^|[\s,])(?:안|못)\s*$|[미비무불]$/;
function directions(text) {
  const s = String(text ?? '');
  const found = new Set();
  for (const [a, b] of DIRECTION) {
    for (const word of [a, b]) {
      const re = DIRECTION_RE[word] || new RegExp(word, 'g');
      re.lastIndex = 0;
      for (const m of s.matchAll(re)) {
        const end = m.index + m[0].length;
        // 부정은 반대말로 뭉개지 않고 따로 적는다: 증가하지 않았습니다 → 증가:neg(감소와 다르다)
        const negated = NEG_AFTER.test(s.slice(end, end + 8)) || NEG_BEFORE.test(s.slice(Math.max(0, m.index - 3), m.index));
        found.add(negated ? `${word}:neg` : word);
      }
    }
  }
  return found;
}
// 한국어 고유명사(기관 · 지명 · 회사) 근사
const KO_PROPER_RE = /^[가-힣]{2,}(?:시|군|구|도|청|부|원|처|공사|공단|위원회|은행|그룹|재단|협회|대학교|연구소)$/;
function koreanProperNouns(text) {
  const out = new Set();
  for (const m of String(text ?? '').replace(NONCE_RE, ' ').matchAll(/[가-힣]+/g)) {
    const w = stripJosa(m[0]);
    if (KO_PROPER_RE.test(w)) out.add(w);
  }
  return out;
}
// 새 사실: 원문에 없는 내용 낱말. 문장 틀 낱말(GENERIC)과 수 단위는 뺀다.
const GENERIC = new Set('소식 자료 변화 근거 참고 영향 고민 사례 정보 내용 기회 방법 도움 판단 결정 준비 확인 검토 활용 관련 직접 바로 오늘 지금 이번 먼저 미리 목표 일정 조건 안내 때문 그리고 하지만 또한 필요 중요 가장 함께 모두 경우'.split(' '));
const WHY_GENERIC = new Set([...GENERIC, '신청', '적용']);
const GENERIC_RE = /^(?:있|없|않|됩니|됐습|되었|되는|합니|했습|하는|하기|입니|위한|위해|대한|대해|통해|통한|따라|쓸|쓰|볼|봅니|보는|좋은|좋습)|^(?:[십백천]?[만억조천]|원|달러|유로|엔|명|건|개|배|일|월|년|개월|시간|분|퍼센트|포인트)(?:[은는이가을를의에도만로]|까지|부터|으로|에서|보다)?$/;
// 같은 방향의 동의어: 한 줄이 한 활용 무리이고, 뒤 배열은 그 말이 뜻할 수 있는 방향 낱말이다(「늘렸다」는 증가 · 연장 · 확대).
const UP = ['증가', '인상', '확대', '연장', '상승'], DOWN = ['감소', '인하', '축소', '단축', '하락'];
const SYNONYMS = [
  ...[...UP, ...DOWN].map((w) => [new RegExp(w, 'g'), [w], w]),
  [/늘어|늘었|늘고|늘지/g, ['증가']], [/늘렸|늘린|늘리/g, ['증가', '연장', '확대']],
  [/줄어|줄었|줄고|줄지/g, ['감소']], [/줄였|줄인|줄이/g, ['감소', '축소', '단축']],
  [/올랐|올라|오른(?!쪽|손|발|팔)/g, ['인상', '상승']], [/올렸|올린|올리(?!브)/g, ['인상']],
  [/(?<!(?:결정|판단|결론|조치|처분|명령|지시|진단)[을를]?\s*)(?:내렸|내린|내리|내려)/g, ['인하', '하락']],
  [/넓혔|넓힌|넓히|넓어/g, ['확대']], [/앞당/g, ['단축']],
];
/** 글 속 방향 낱말 → [{ row, index, tags(부정이면 「:neg」), noun }] */
function synonymsIn(text) {
  const out = [];
  SYNONYMS.forEach(([re, tags, noun = null], row) => {
    for (const m of text.matchAll(re)) {
      const end = m.index + m[0].length;
      const neg = NEG_AFTER.test(text.slice(end, end + 8)) || NEG_BEFORE.test(text.slice(Math.max(0, m.index - 3), m.index)) ? ':neg' : '';
      out.push({ row, index: m.index, tags: tags.map((t) => t + neg), noun });
    }
  });
  return out;
}
/** 응답의 방향 낱말이 원문과 같은 뜻인가. 같은 활용 무리면 통과하고, 다른 낱말로 바꾼 것은 원문이 한쪽 방향만 말할 때만 통과한다(오르내림이 섞인 원문에서는 무엇이 올랐는지 가릴 수 없다). */
function sameDirection(hits, srcHits) {
  const srcTags = new Set(srcHits.flatMap((h) => h.tags)), has = (list) => list.some((t) => srcTags.has(t) || srcTags.has(`${t}:neg`));
  const mixed = has(UP) && has(DOWN);
  return hits.every((h) => srcHits.some((s) => s.row === h.row && s.tags[0] === h.tags[0]) || (!mixed && h.tags.some((t) => srcTags.has(t))));
}
function hasNewFact(rawLine, source, generic) {
  const line = rawLine.replace(NONCE_RE, ' '), srcFlat = source.replace(/\s+/g, '');
  const lineHits = synonymsIn(line), srcHits = synonymsIn(source.replace(NONCE_RE, ' '));
  for (const { 0: w, index } of line.matchAll(/(?<![\d가-힣])[가-힣]{2,}/g)) {
    if (srcFlat.includes(w) || GENERIC_RE.test(w)) continue;
    // 방향을 말하는 동사(「늘었다」 「내렸다」)와 방향 명사 그대로(「증가했다」 「인하」)는 첫 글자가 아니라 뜻으로 견준다
    const stem = /^([가-힣]{2,}?)(?:하|되|했|됐|합|됩|한|된|할|될|해|돼|입니|이다|이며|였|이었)/.exec(w)?.[1] || stripJosa(w);
    const hits = lineHits.filter((h) => h.index === index && (!h.noun || h.noun === stem));
    if (hits.length) { if (sameDirection(hits, srcHits)) continue; return true; }
    const noun = /^([가-힣]{2,}?)(?:하|되|했|됐|합|됩|한|된|할|될|해|돼|드립|드리|시킵|시켰|입니|이다|이며|였|이었)/.exec(w)?.[1];
    const base = noun || stripJosa(w);
    if (srcFlat.includes(base) || generic.has(base)) continue;
    // 짧은 용언의 활용(받습니다 ↔ 받는다)은 첫 글자로 본다
    if (!noun && (/(?:니다|[았었는]다|[어아세]요)$/.test(w) || /^[가-힣][는은을]$/.test(w)) && srcFlat.includes(w[0])) continue;
    return true;
  }
  return false;
}
/** 「12일→20일」, 「12일에서 20일로」 같은 순서 쌍 */
function orderedPairs(text) {
  const s = String(text ?? '').replace(NONCE_RE, ' ');
  const out = new Set();
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*[가-힣%]{0,3}\s*(?:→|->|에서)\s*(\d+(?:\.\d+)?)/g)) out.add(`${m[1]}>${m[2]}`);
  return out;
}

/**
 * 카드 한 장 Fact-Lock 검사. sent: 보낸 꾸러미의 카드, got: 응답 카드 { sid, why, facts }
 * → { ok, reason }
 */
export function factLockCard(sent, got, { allNonces = [] } = {}) {
  if (!got || got.sid !== sent.sid) return { ok: false, reason: 'sid' };
  if (!Array.isArray(got.facts) || got.facts.some((f) => typeof f !== 'string')) return { ok: false, reason: 'invalid_facts' };
  if (typeof got.why !== 'string') return { ok: false, reason: 'invalid_facts' };
  const why = got.why, facts = got.facts.slice();
  const text = [why, ...facts].join('\n');
  const source = [sent.goalName, sent.title, sent.siteName, ...sent.facts].join('\n');
  // 사실 줄은 목표 이름을 뺀 원문하고만 견준다(목표 「금리 인하」로 원문 「금리 인상」을 뒤집지 못하게)
  const src = [sent.title, sent.siteName, ...sent.facts].join('\n'), factText = facts.join('\n');
  if (why.length > BRIEF.WHY_MAX || facts.length > BRIEF.FACT_MAX || facts.some((f) => f.length > BRIEF.FACT_CHARS)) return { ok: false, reason: 'length' };
  if (isHighRisk(text)) return { ok: false, reason: 'high_risk' };
  // 목표 이름(「UI/UX 전환율 개선」)은 사용자가 적은 글이라 문구 규칙에서 뺀다
  if (copyViolations(sent.goalName ? text.split(sent.goalName).join('목표') : text).length) return { ok: false, reason: 'copy_rule' };
  // 넌스: 내 카드 넌스만, 보낸 토큰만, 깨진 조각 없음
  const sentTokens = new Set(source.match(NONCE_RE) || []);
  const myNonce = (sent.goalName + sent.title + sent.siteName + sent.facts.join('')).match(/⟪PII_([0-9a-f]{8})/)?.[1] || null;
  for (const m of text.matchAll(NONCE_RE)) {
    if (m[1] !== myNonce || !sentTokens.has(m[0])) return { ok: false, reason: allNonces.includes(m[1]) ? 'foreign_nonce' : 'unknown_nonce' };
  }
  if (/⟪|⟫|PII_/.test(text.replace(NONCE_RE, ''))) return { ok: false, reason: 'broken_nonce' };
  // 목표 표시 이름은 그대로 남아야 한다
  if (sent.goalName && !why.includes(sent.goalName)) return { ok: false, reason: 'goal_name' };
  // why에는 목표 이름이 한 번 들어가야 하므로 그 자리 하나만 지우고 견준다(낱말 중간 「20달러」의 「달러」는 목표 이름이 아니다). 사실 줄은 그대로 견준다
  const goalAt = sent.goalName ? [...why.matchAll(new RegExp(sent.goalName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))].find((m) => !/[\dA-Za-z가-힣]/.test(why[m.index - 1] || '')) : null;
  const whyBody = goalAt ? `${why.slice(0, goalAt.index)}목표${why.slice(goalAt.index + sent.goalName.length)}` : why;
  const body = `${whyBody}\n${factText}`;
  // 수치 · 단위 · 날짜 · 고유명사
  const srcNums = numbersOf(src);
  for (const n of numbersOf(body)) if (!srcNums.has(n)) return { ok: false, reason: 'number' };
  const srcDates = datesOf(src);
  for (const d of datesOf(body)) if (!dateKnown(d, srcDates)) return { ok: false, reason: 'date' };
  for (const [part, from] of [[why, source], [factText, src]]) {
    const srcNames = latinNames(from), srcQuoted = quoted(from);
    for (const n of latinNames(part)) if (!srcNames.has(n)) return { ok: false, reason: 'proper_noun' };
    for (const n of koreanProperNouns(part)) if (!from.includes(n)) return { ok: false, reason: 'proper_noun' };
    for (const q of quoted(part)) if (!srcQuoted.has(q)) return { ok: false, reason: 'proper_noun' };
  }
  if (hasUrlText(body)) return { ok: false, reason: 'url' };
  // 방향 · 결정 조건: 원문이 같은 쌍을 말하는데 응답이 원문에 없는 쪽(반대말 · 부정)을 말하면 거절
  const sd = directions(src), td = directions(body);
  for (const [a, b] of DIRECTION) {
    const tags = [a, b, `${a}:neg`, `${b}:neg`];
    if (tags.some((t) => sd.has(t)) && tags.some((t) => td.has(t) && !sd.has(t))) return { ok: false, reason: 'direction' };
  }
  // 목표 이름에만 있는 방향 낱말을 why에서 한 번 더 말하면 원문의 사실처럼 읽힌다
  const gd = directions(sent.goalName), wd = directions(whyBody);
  if ([...wd].some((t) => gd.has(t) && !sd.has(t))) return { ok: false, reason: 'direction' };
  const sp = orderedPairs(src);
  for (const p of orderedPairs(body)) if (!sp.has(p)) return { ok: false, reason: 'direction' };
  if (hasNewFact(whyBody, source, WHY_GENERIC) || facts.some((x) => hasNewFact(x, src, GENERIC))) return { ok: false, reason: 'new_fact' };
  return { ok: true, reason: null };
}

// 이음말은 구조 전환만 허용한다(새 사실 · 사건 낱말 금지). 닫힌 낱말 목록 밖의 낱말이 하나라도 있으면 새 사실로 본다.
export const BRIDGE_MAX = 40;
const BRIDGE_EVENT_RE = /취소|중단|연기|마감|변경|인상|인하|승인|거절|철회|확정|발표|폐지|개정|시행|출시|종료|도입|합의|체결|선정|발견|사망|사고|증가|감소|상승|하락|연장|단축|확대|축소|금지|허용|규제|소송|유출|인수|합병|파산/;
const BRIDGE_WORDS = new Set(['다음', '소식', '소식입니다', '소식으로', '소식은', '소식도', '소식이에요', '소식을', '이어서', '이어', '먼저', '마지막으로', '마지막', '끝으로', '다음으로', '그다음', '그다음은', '이번에는', '이번', '계속해서', '하나', '더', '남은', '번째', '번째로', '번째는', '첫', '두', '세', '넘어갑니다', '넘어가겠습니다', '넘어가', '넘어가요', '볼게요', '보겠습니다', '봅니다', '갑니다', '가겠습니다', '입니다', '이에요', '살펴봅니다', '이야기입니다', '이야기로', '카드', '카드입니다', '카드로', '카드는', '건', '건입니다', '자', '그럼', '이제', '오늘의', '마치겠습니다', '마칩니다', '정리합니다', '정리하겠습니다']);
/** 대본 이음말: 구조 전환만(다음 소식, 이어서, 먼저, 마지막으로 …, 40자 이내). 새 숫자 · 날짜 · 고유명사 · 사건 낱말 · 넌스 금지 */
export function checkBridge(text) {
  const s = String(text ?? '').trim();
  if (!s) return { ok: false, reason: 'copy_rule' };
  if (/\d/.test(s) || /[A-Za-z]{2,}/.test(s) || /「|『|⟪|PII_/.test(s)) return { ok: false, reason: 'new_fact' };
  if (BRIDGE_EVENT_RE.test(s)) return { ok: false, reason: 'new_fact' };
  if (isHighRisk(s) || copyViolations(s).length || s.length > BRIDGE_MAX) return { ok: false, reason: 'copy_rule' };
  if (/[^가-힣\s.,…]/.test(s)) return { ok: false, reason: 'new_fact' };
  for (const w of s.match(/[가-힣]+/g) || []) if (!BRIDGE_WORDS.has(w)) return { ok: false, reason: 'new_fact' };
  return { ok: true, reason: null };
}

/**
 * verifyRefined(sentPayload, response) → { cards: { [sid]: { ok, reason, why, facts } }, bridges: string[] }
 * 서버 관문과 화면이 같은 함수를 쓴다(2중 검사).
 */
export function verifyRefined(sentPayload, response) {
  const allNonces = sentPayload.cards.map((c) => (c.goalName + c.title + c.siteName + c.facts.join('')).match(/⟪PII_([0-9a-f]{8})/)?.[1]).filter(Boolean);
  const got = new Map((response?.cards || []).map((c) => [c?.sid, c]));
  const cards = {};
  for (const sent of sentPayload.cards) {
    const g = got.get(sent.sid);
    const r = factLockCard(sent, g, { allNonces });
    cards[sent.sid] = r.ok ? { ok: true, reason: null, why: g.why, facts: g.facts.slice() } : { ok: false, reason: r.reason };
  }
  const bridges = (Array.isArray(response?.bridges) ? response.bridges : []).filter((b) => typeof b === 'string' && checkBridge(b).ok);
  return { cards, bridges };
}

/** 검증 결과를 로컬 카드에 합친다. 실패 카드는 (앞선 다듬기가 성공했더라도) 처음 로컬 문장으로 되돌린다. */
export function mergeRefined(cards, verified, restore) {
  return cards.map((c) => {
    const v = verified.cards[c.cardId];
    if (!v) return c;
    const local = { localWhy: c.localWhy ?? c.why, localFacts: c.localFacts ?? c.facts };
    if (!v.ok) return { ...c, ...local, why: local.localWhy, facts: local.localFacts, composedBy: 'local', factLock: 'reverted' };
    const back = (s) => String(s).replace(NONCE_RE, (m) => restore?.[c.cardId]?.table?.[m] || '');
    return { ...c, ...local, why: back(v.why), facts: v.facts.map(back), composedBy: 'refined', factLock: 'ok' };
  });
}

/** 할 일 문장(복사용) */
export function todoLine(card) {
  return `${card.title} ${card.action.line}`.trim();
}
