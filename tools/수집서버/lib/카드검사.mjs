// 수집 카드 검사(설계 6-6). 세 도구의 답을 같은 꼴로 맞춘다. GPT · 그록은 도구가 스키마를 강제하지만
// Gemini 문서는 남이 쓴 글이라 여기서 꼴을 다시 본다(믿지 않는 입력). 모르는 칸은 버리고, 길이를 자르고, 주소를 정리한다.
import { createRequire } from 'node:module';
import { 한줄, 여러줄, 칸들 } from './바탕.mjs';

const require = createRequire(import.meta.url);
const 그록 = require('../../lib/grok-contests.cjs');

export const 카드한도 = Object.freeze({ cards: 60, facts: 16, title: 200, name: 40, value: 300, quote: 300, summary: 400, whyUs: 200, organizer: 120, round: 80, eligibility: 300, report: 20000, unavailable: 40,
  debateText: 200, keyFacts: 5, policy: 5, debateSide: 3, mediaRefs: 5, mediaLabel: 200, sourceName: 80 });
export const 미디어갈래 = Object.freeze(['video', 'gif', 'image']);
/** 화면 자료 주소에 남기는 자리: 영상의 재생 구간(#t=10,20)과 문서의 쪽(#page=4). 같은 파일의 다른 자리는 다른 자료다(다른 # 조각은 지운다). */
const 자리조각 = /#((?:t|page)=[\d.:,hms]{1,40})(?:&.*)?$/i;
/** X 게시물의 몇째 그림 · 영상인가. 주소()는 게시물 번호만 남기므로 #photo=2처럼 자리로 잇는다(GB7). */
const X자리 = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/\w{1,20}\/status\/\d{5,25}\/(photo|video)\/(\d{1,2})(?![\w/])/i;
const 자리읽기 = (url) => {
  const x = X자리.exec(url);
  return x ? `${x[1].toLowerCase()}=${x[2]}` : 자리조각.exec(url)?.[1] ?? null;
};
const 확장자갈래 = [[/\.gif$/i, 'gif'], [/\.(mp4|webm|mov|m4v)$/i, 'video'], [/\.(png|jpe?g|webp|svg|avif)$/i, 'image']];

/**
 * 영상 조립용 화면 자료(12-04 유호님 「mediaRefs」) → [{ url, type, label, sourceName }](5개까지, 같은 주소의 같은 자리는 한 번).
 * 주소와 무슨 화면인지가 없으면 뺀다. 갈래는 주소의 확장자가 아는 파일이면 확장자를 따른다(.mp4에 image라고 적어도 영상, GPT K4).
 * 확장자로 모를 때만 적은 갈래를 쓰고, 그것도 틀리면 뺀다. 출처 이름이 없으면 사이트 이름으로 두고, 어느 쪽이든 80자까지다(GPT K5).
 * 파일은 받지 않는다(PC 제작이 받는다).
 */
export function 미디어맞추기(list) {
  const out = [], 본 = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    if (out.length >= 카드한도.mediaRefs) break;
    if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
    const 바탕 = 주소(x.url), 자리 = 바탕 && 자리읽기(x.url.trim()), label = 한줄(x.label, 카드한도.mediaLabel);
    const url = 자리 ? `${바탕}#${자리}` : 바탕;
    if (!url || !label || 본.has(url)) continue;
    const 적은 = typeof x.type === 'string' ? x.type.trim().toLowerCase() : '';
    let u;
    try { u = new URL(url); } catch { continue; }
    const type = 확장자갈래.find(([꼴]) => 꼴.test(u.pathname))?.[1] || (미디어갈래.includes(적은) ? 적은 : null);
    if (!type) continue;
    본.add(url);
    out.push({ url, type, label, sourceName: 한줄(x.sourceName, 카드한도.sourceName) || 한줄(u.hostname.replace(/^www\./, ''), 카드한도.sourceName) });
  }
  return out;
}
export const AI판정 = Object.freeze(['allowed', 'conditional', 'prohibited', 'unconfirmed']);
export const 토론적합 = Object.freeze(['strong', 'some', 'weak']);
export const 정책나라 = Object.freeze(['kr', 'us', 'cn', 'eu', 'jp', 'other']);
const 나라표 = [['kr', /^(kr|kor|korea|southkorea|한국|대한민국|국내)$/], ['us', /^(us|usa|unitedstates|미국)$/], ['cn', /^(cn|china|중국)$/],
  ['eu', /^(eu|europe|europeanunion|유럽|유럽연합)$/], ['jp', /^(jp|japan|일본)$/]];
/** 정책 비교 포인트의 나라 → kr · us · cn · eu · jp, 그 밖의 이름은 other, 비면 null. */
export function 정책나라맞추기(value) {
  if (typeof value !== 'string') return null;
  const key = value.normalize('NFKC').toLowerCase().replace(/[\s._-]+/g, '');
  if (!key) return null;
  for (const [code, 꼴] of 나라표) if (꼴.test(key)) return code;
  return 'other';
}

/**
 * 토론 소재(synkbrief 롱폼 라디오, 12-04 유호님 「도화선 × 본론」 구조) → { motion, keyFacts, policy, sideA, sideB, fit, fitWhy } | null.
 * ① 핵심 사실(5개)은 공식 원문 주소가 있어야 남기고 발표일은 날짜 꼴만, ② 정책 비교(5개)는 나라를 맞추고, ③ 입장 A · ④ 입장 B(3개씩)는 글(200자)과 주소만 남긴다.
 * 안건도 근거도 적합도 없으면 null(채우지 않은 카드). 「찬반이 뚜렷함」(strong)은 양쪽에 주소 있는 근거가 있을 때만 남기고, 아니면 some으로 낮춘다.
 */
export function 토론맞추기(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const 목록 = (list, n, 꼴, 남길 = (x) => Boolean(x.text)) => (Array.isArray(list) ? list : [])
    .map((x) => (x && typeof x === 'object' && !Array.isArray(x) ? 꼴(x) : null))
    .filter((x) => x && 남길(x)).slice(0, n);
  const 근거 = (x) => ({ text: 한줄(x.text, 카드한도.debateText), url: 주소(x.url) });
  const keyFacts = 목록(raw.keyFacts, 카드한도.keyFacts, (x) => ({ ...근거(x), date: 날짜만(x.date) }), (x) => Boolean(x.text && x.url));
  const policy = 목록(raw.policy, 카드한도.policy, (x) => ({ where: 정책나라맞추기(x.where), ...근거(x) }));
  const sideA = 목록(raw.sideA, 카드한도.debateSide, 근거), sideB = 목록(raw.sideB, 카드한도.debateSide, 근거);
  const 적은 = typeof raw.fit === 'string' && 토론적합.includes(raw.fit.trim().toLowerCase()) ? raw.fit.trim().toLowerCase() : null;
  const fit = 적은 === 'strong' && ![sideA, sideB].every((쪽) => 쪽.some((x) => x.url)) ? 'some' : 적은;
  const motion = 한줄(raw.motion, 카드한도.debateText);
  const d = { motion, keyFacts, policy, sideA, sideB, fit, fitWhy: fit ? 한줄(raw.fitWhy, 카드한도.debateText) : null };
  return motion || keyFacts.length || policy.length || sideA.length || sideB.length || fit ? d : null;
}

const X글 = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/\w{1,20}\/status\/(\d{5,25})(?:[/?].*)?$/i;
/**
 * 주소 정리(grok-contests와 같은 규칙: http · https, 추적 꼬리 · # 지움, 질의 정렬). 안 되면 null.
 * X 게시물은 계정 이름이 든 주소 대신 번호만 든 주소(x.com/i/status/<번호>)로 적는다 — 같은 글이 열리고 개인 계정 이름이 남지 않는다.
 */
export function 주소(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const u = 그록.주소(value) || null;
  const x = u && X글.exec(u);
  return x ? `https://x.com/i/status/${x[1]}` : u;
}

/** 'YYYY-MM-DD'(또는 그 날짜로 시작하는 시각)에서 날짜만. 없는 날이면 null. */
export function 날짜만(value) {
  if (typeof value !== 'string') return null;
  const m = /^\s*(\d{4}-\d{2}-\d{2})/.exec(value);
  return m && 그록.날짜(m[1]) ? m[1] : null;
}

// 사실 이름을 한 꼴로(공모 지도 · 1단계 거르기가 이름으로 찾는다).
const 이름표 = [
  ['마감', /^(마감|마감일|마감일시|접수마감|신청마감|모집마감|deadline)$/],
  ['AI 조항', /^(ai조항|ai사용|생성형ai|ai사용조항|aiclause|ai)$/],
  ['제출물', /^(제출물|제출서류|제출서류목록|deliverables)$/],
  ['공고번호', /^(공고번호|noticeid)$/],
  ['응모 자격', /^(응모자격|신청자격|참가자격|자격|eligibility)$/],
  ['갈래', /^(갈래|종류|kind)$/],
  ['영상', /^(영상|영상공모|video)$/],
  ['트랙', /^(트랙|track)$/],
  ['접수 상태', /^(접수상태|모집상태|신청상태|accepting|registrationstatus)$/],
  ['바뀐 점', /^(바뀐점|정정|변경사항|changes?)$/],
  // 공모 가성비 사실(12-08): 키는 위에서 공백을 지운 뒤 비교하므로 \s*는 원문 꼴을 그대로 보여 주는 표기다.
  ['비용', /^(비용|참가비|유료\s*여부|cost)$/],
  ['수상 규모', /^(수상\s*규모|시상\s*규모|수상\s*편수|시상\s*내역)$/],
  ['권리', /^(권리|저작권|rights)$/],
];
export function 사실이름(name) {
  const s = 한줄(name, 카드한도.name);
  if (!s) return null;
  const key = s.normalize('NFKC').toLowerCase().replace(/[\s·_-]+/g, '');
  for (const [이름, 꼴] of 이름표) if (꼴.test(key)) return 이름;
  return s;
}

/**
 * 카드 하나를 맞춘다. 쓸 수 없으면 null.
 * 토론 칸(debate)과 화면 자료(mediaRefs)는 라디오 일(목록의 export가 radio-md)의 카드에서만 남긴다. 부르는 쪽이 { 라디오: true }로 알린다.
 * 다른 일의 카드에 두 칸이 와도 null과 빈 배열로 비운다(공모 칸에 토론 줄이 뜨거나 사실 16줄 한도에서 사실이 밀리지 않게, GPT K2).
 */
export function 카드맞추기(raw, 칸, { 라디오 = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.section != null && raw.section !== 칸) return null;
  const title = 한줄(raw.title, 카드한도.title);
  if (!title) return null;
  const facts = [];
  for (const f of Array.isArray(raw.facts) ? raw.facts : []) {
    if (!f || typeof f !== 'object') continue;
    const name = 사실이름(f.name);
    if (!name) continue;
    const fact = { name, value: 한줄(typeof f.value === 'number' ? String(f.value) : f.value, 카드한도.value), sourceUrl: 주소(f.sourceUrl), quote: 한줄(f.quote, 카드한도.quote) };
    if (fact.value == null && fact.sourceUrl == null) continue;
    facts.push(fact);
    if (facts.length >= 카드한도.facts) break;
  }
  const ai = typeof raw.aiClause === 'string' ? raw.aiClause.trim().toLowerCase() : null;
  return {
    section: 칸,
    title,
    url: 주소(raw.url),
    officialUrl: 주소(raw.officialUrl),
    organizer: 한줄(raw.organizer, 카드한도.organizer),
    round: 한줄(raw.round, 카드한도.round),
    summary: 여러줄(raw.summary, 카드한도.summary),
    facts,
    deadline: 날짜만(raw.deadline),
    eligibility: 한줄(raw.eligibility, 카드한도.eligibility),
    aiClause: AI판정.includes(ai) ? ai : null,
    whyUs: 여러줄(raw.whyUs, 카드한도.whyUs),
    debate: 라디오 === true ? 토론맞추기(raw.debate) : null,
    mediaRefs: 라디오 === true ? 미디어맞추기(raw.mediaRefs) : [],
  };
}

/** 답 하나(카드스키마 꼴)를 검사한다 → { 됨, 까닭, report, unavailable, cards, 버린수 }. 라디오 일의 답이면 { 라디오: true }(카드맞추기와 같다). */
export function 답검사(raw, 칸, { 라디오 = false } = {}) {
  if (!칸들.includes(칸)) throw Error('모르는 칸: ' + 칸);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.cards)) return { 됨: false, 까닭: 'cards 배열이 없다', report: null, unavailable: [], cards: [], 버린수: 0 };
  const cards = [];
  let 버린수 = 0;
  for (const c of raw.cards) {
    const card = cards.length < 카드한도.cards ? 카드맞추기(c, 칸, { 라디오 }) : null;
    if (card) cards.push(card); else 버린수 += 1;
  }
  const unavailable = (Array.isArray(raw.unavailable) ? raw.unavailable : []).map((x) => 한줄(x, 300)).filter(Boolean).slice(0, 카드한도.unavailable);
  return { 됨: true, 까닭: null, report: 여러줄(raw.report, 카드한도.report), unavailable, cards, 버린수 };
}
