// 브리프 생성기 — 수집 서버 카드(v2 · v1) 정규화 · 토론 입력 게이트 · policy 발표일 경계 · 4종 충돌 소스 · 500자 맞춤 지시문 · glossary.json.
// 설계 정본: docs/마케팅/synkbrief_AI토론라디오_설계.md (v4) §2 · §3 · §4. 수집 서버(tools/수집서버)는 읽기만 한다.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { REPO_ROOT, sha256, readJson, writeFileAtomic } from './공용.mjs';
import { buildFactAnchors, extractOrgs } from './사실.mjs';
import { formatFeedbackSection, loadLatestBoredomFeedback } from './지루함지도.mjs';

export const CARD_SCHEMA_PATH = path.join(REPO_ROOT, 'tools', '수집서버', '카드스키마.json');
export const FIT_VALUES = ['strong', 'some', 'weak'];
export const FOCUS_PROMPT_MAX = 500;
// 00번은 사실이 아니라 진행 안내(청취자 눈높이 · 용어 풀이 · 기승전결)다. 사실 기준표(buildGlossary)에서는 뺀다(2026-12-06).
export const GUIDE_SOURCE_FILE = '00_listener_friendly_guide.txt';
export const FACT_SOURCE_FILES = ['01_global_tech_facts.txt', '02_korea_policy_global_comparison.txt', '03_side_a_speed_deregulation.txt', '04_side_b_safety_sovereignty.txt'];
export const SOURCE_FILES = [GUIDE_SOURCE_FILE, ...FACT_SOURCE_FILES];

// 기본 4부 + 예비 5부(설계 §2 표)
export const DEFAULT_CORNERS = [
  { index: 1, role: 'briefing', title: '금주의 AI·오픈소스 브리핑', format: '심층 분석', length: '짧게' },
  { index: 2, role: 'industry', title: '산업 충격 빅매치 토론', format: '토론', length: '기본값' },
  { index: 3, role: 'policy', title: '한국 AI 정책 & 글로벌 비교 토론', format: '토론', length: '기본값' },
  // 4부는 NotebookLM 「비평」 형식이 자료를 원고 초안처럼 첨삭("작성자님 수정해서 보내주세요")하는 문제가 있어 「심층 분석」을 쓴다(2026-12-06 실측).
  { index: 4, role: 'reflection', title: 'AI 시대 고찰과 내일의 액션', format: '심층 분석', length: '짧게' },
];
export const RESERVE_CORNER = { index: 5, role: 'reserve', title: '보강 토론·브리핑', format: '토론', length: '기본값', reserve: true };

// 동음 · 외래어 발음 변형만(숫자 · 법안명 · 기관명은 넣지 않는다)
export const DEFAULT_PRONUNCIATION = {
  '오퍼스': '오푸스', '기트허브': 'GitHub', '깃허브': 'GitHub', '에이아이': 'AI', '허깅 페이스': '허깅페이스',
  '라마': 'Llama', '클로드': 'Claude', '제미나이': 'Gemini', '챗지피티': 'ChatGPT', '오픈 소스': '오픈소스',
};

// ── 스키마 검사(카드스키마.json을 그대로 읽어 쓰는 작은 검사기) ─────────────────
const textUrl = (first = {}, last = {}) => {
  const properties = { ...first, text: { type: 'string' }, url: { type: ['string', 'null'] }, ...last };
  return { type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } };
};
// 수집 서버 카드스키마.json이 아직 라디오 v2 칸을 모르는 판일 때만 메모리에서 채우는 계약(서버 정본에 있으면 서버 것을 쓴다).
const RADIO_V2_PROPERTIES = {
  debate: {
    type: 'object', additionalProperties: false,
    required: ['motion', 'keyFacts', 'policy', 'sideA', 'sideB', 'fit', 'fitWhy'],
    properties: {
      motion: { type: ['string', 'null'] },
      keyFacts: textUrl({}, { date: { type: ['string', 'null'] } }),
      policy: textUrl({ where: { type: ['string', 'null'] } }),
      sideA: textUrl(),
      sideB: textUrl(),
      fit: { type: ['string', 'null'] },
      fitWhy: { type: ['string', 'null'] },
    },
  },
  mediaRefs: {
    type: 'array',
    items: {
      type: 'object', additionalProperties: false, required: ['url', 'type', 'label', 'sourceName'],
      properties: { url: { type: 'string' }, type: { type: 'string', enum: ['video', 'gif', 'image'] }, label: { type: 'string' }, sourceName: { type: 'string' } },
    },
  },
};
let schemaCache = null;
export function loadCardSchema() {
  if (schemaCache) return schemaCache;
  const raw = readJson(CARD_SCHEMA_PATH);
  const missing = Object.keys(RADIO_V2_PROPERTIES).filter((key) => !raw.properties.cards.items.properties[key]);
  if (!missing.length) return (schemaCache = raw);
  const schema = structuredClone(raw);
  const item = schema.properties.cards.items;
  for (const key of missing) item.properties[key] = structuredClone(RADIO_V2_PROPERTIES[key]);
  item.required = [...new Set([...(item.required || []), ...missing])];
  return (schemaCache = schema);
}
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v);
export function validateSchema(value, schema, where = '$') {
  const errors = [];
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const t = typeOf(value);
    if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) return [`${where}: ${types.join('|')} 필요(받음 ${t})`];
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${where}: ${schema.enum.join('|')} 가운데 하나여야 함(받음 ${JSON.stringify(value)})`);
  if (typeOf(value) === 'object') {
    for (const key of schema.required || []) if (!(key in value)) errors.push(`${where}.${key}: 필수 칸 없음`);
    if (schema.additionalProperties === false) for (const key of Object.keys(value)) if (!schema.properties?.[key]) errors.push(`${where}.${key}: 스키마에 없는 칸`);
    for (const [key, sub] of Object.entries(schema.properties || {})) if (key in value) errors.push(...validateSchema(value[key], sub, `${where}.${key}`));
  }
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => errors.push(...validateSchema(v, schema.items, `${where}[${i}]`)));
  return errors;
}

/** PC 입력 계층: v1(mediaRefs 없음) 카드를 v2로 정규화한 뒤 같은 스키마로 검사한다(설계 §3). */
export function normalizeAndValidateCard(card) {
  if (!card || typeof card !== 'object' || Array.isArray(card)) return { card, version: null, errors: ['$: 카드 객체가 아님'] };
  // 칸 자체가 없을 때만 v1이다. 칸이 있는데 배열이 아니면 버리지 않고 스키마 오류로 남긴다.
  const version = card.mediaRefs === undefined ? 'v1' : 'v2';
  const normalized = version === 'v1' ? { ...card, mediaRefs: [] } : { ...card };
  const errors = validateSchema(normalized, loadCardSchema().properties.cards.items);
  return { card: normalized, version, errors };
}

// ── 수집 서버 내보내기 읽기(JSON 세 꼴 + 보고서 md) ─────────────────────────
const NATION = { '한국': 'kr', '미국': 'us', '중국': 'cn', 'EU': 'eu', '일본': 'jp', '그 밖': 'other' };
const TOP_LABELS = { '공식 원문': 'officialUrl', '찾은 곳': 'url', '주최 · 기관 · 브랜드': 'organizer', '회차': 'round', '마감': 'deadline', '대상 · 자격': 'eligibility', '요약': 'summary', '우리에게': 'whyUs' };

/** 수집 서버 보고서md(tools/수집서버/lib/내보내기.mjs 「보고서md」 · 「토론md」 · 「화면자료md」)를 카드 배열로 되돌린다. */
export function parseReportMarkdown(md, { section = 'info' } = {}) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const reportStart = lines.findIndex((l) => l.trim() === '## 보고');
  const cardsStart = lines.findIndex((l) => l.trim() === '## 카드');
  const report = reportStart >= 0 ? lines.slice(reportStart + 1, cardsStart >= 0 ? cardsStart : undefined).join('\n').trim() : '';
  const cards = [];
  let card = null, group = null;
  const blank = () => ({ section, title: '', url: null, officialUrl: null, organizer: null, round: null, summary: null, facts: [], deadline: null, eligibility: null, aiClause: null, whyUs: null,
    debate: { motion: null, keyFacts: [], policy: [], sideA: [], sideB: [], fit: null, fitWhy: null }, mediaRefs: [] });
  const splitUrl = (s) => { const m = /^(.*?)(?: — (https?:\/\/\S+))?$/.exec(s); return { text: m[1].trim(), url: m[2] || null }; };
  for (const line of lines.slice(cardsStart >= 0 ? cardsStart + 1 : 0)) {
    const head = /^### \d+\. (.*)$/.exec(line);
    if (head) { card = blank(); card.title = head[1].trim(); cards.push(card); group = null; continue; }
    if (!card) continue;
    const sub = /^ {2}- (.*)$/.exec(line);
    if (sub && group) {
      const { text, url } = splitUrl(sub[1]);
      if (group === 'keyFacts') {
        const m = /^(.*) \((\d{4}-\d{2}-\d{2}) 발표\)$/.exec(text) || /^(.*) \(발표일 확인 필요\)$/.exec(text);
        card.debate.keyFacts.push({ text: (m ? m[1] : text).trim(), url, date: m?.[2] || null });
      } else if (group === 'policy') {
        const m = /^(한국|미국|중국|EU|일본|그 밖): (.*)$/.exec(text);
        card.debate.policy.push({ where: m ? NATION[m[1]] : null, text: m ? m[2] : text, url });
      } else if (group === 'mediaRefs') {
        const m = /^\[(video|gif|image)\] (.*) \(출처: (.*)\)$/.exec(text);
        if (m && url) card.mediaRefs.push({ url, type: m[1], label: m[2], sourceName: m[3] === '확인 필요' ? '' : m[3] });
      } else card.debate[group].push({ text, url });
      continue;
    }
    const top = /^- ([^:]+): ?(.*)$/.exec(line);
    if (!top) continue;
    const [, label, rest] = top;
    group = null;
    if (TOP_LABELS[label]) card[TOP_LABELS[label]] = rest.trim() || null;
    else if (label === '토론 안건') card.debate.motion = rest.trim();
    else if (label.startsWith('① ')) group = 'keyFacts';
    else if (label.startsWith('② ')) group = 'policy';
    else if (label.startsWith('③ ')) group = 'sideA';
    else if (label.startsWith('④ ')) group = 'sideB';
    else if (label.startsWith('화면 자료')) group = 'mediaRefs';
    else if (label.startsWith('⑤ ')) {
      const m = /\((strong|some|weak)\)(?:\. (.*))?$/.exec(rest);
      card.debate.fit = m ? m[1] : null;
      card.debate.fitWhy = m?.[2] || null;
    } else {
      const m = /^(.*?)(?: — (https?:\/\/\S+))?(?: 「(.*)」)?$/.exec(rest);
      card.facts.push({ name: label, value: m[1] === '확인 못 함' ? null : m[1], sourceUrl: m[2] || null, quote: m[3] || null });
    }
  }
  return { report, unavailable: [], cards };
}

/** 내보내기 파일 하나(radio json · {cards} · 카드 배열 · 보고서 md)를 읽어 정규화 · 검사한다. */
export function readCollection(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  let cards;
  if (/\.md$/i.test(file)) cards = parseReportMarkdown(raw).cards;
  else {
    const doc = JSON.parse(raw);
    cards = Array.isArray(doc) ? doc : Array.isArray(doc.answer?.cards) ? doc.answer.cards : Array.isArray(doc.cards) ? doc.cards : [doc];
  }
  const accepted = [], rejected = [];
  cards.forEach((c, i) => {
    const r = normalizeAndValidateCard(c);
    if (r.errors.length) rejected.push({ index: i, title: c?.title || null, errors: r.errors }); else accepted.push(r.card);
  });
  return { cards: accepted, rejected };
}

// ── 입력 게이트 ────────────────────────────────────────────────────────
export const isIsoDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.?$/i;
/** 열 수 있는 원문 주소인지: http(s)이고 호스트가 점 있는 도메인이거나 올바른 IP. */
export function isSourceUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\/[^\s/?#]\S*$/i.test(value.trim())) return false;
  let url;
  try { url = new URL(value.trim()); } catch { return false; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  return net.isIP(host) > 0 || HOST_RE.test(host);
}
const hasUrl = (x) => isSourceUrl(x?.url);
// 커뮤니티 · 포럼 · SNS 글은 날짜가 있어도 공식 원문이 아니다.
export const COMMUNITY_DOMAINS = ['reddit.com', 'redd.it', 'x.com', 'twitter.com', 'threads.net', 'threads.com', 'youtube.com', 'youtu.be', 'tiktok.com', 'instagram.com', 'facebook.com',
  'dcinside.com', 'fmkorea.com', 'clien.net', 'blind.com', 'teamblind.com', 'news.ycombinator.com'];
export function isOfficialUrl(value) {
  if (!isSourceUrl(value)) return false;
  const host = new URL(value.trim()).hostname.replace(/\.+$/, '').toLowerCase();
  return !COMMUNITY_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}
export const officialKeyFacts = (card) => (card?.debate?.keyFacts || []).filter((k) => isOfficialUrl(k?.url) && isIsoDate(k.date));

/** policy[] 발표일 경계: url 없는 항목 제외 → 발표일이 확인된 keyFacts와 같은 원문 주소로 짝지어진 것만 공식 정책 팩트. */
export function splitPolicy(card, { collectedAt = null } = {}) {
  const byUrl = new Map(officialKeyFacts(card).map((k) => [k.url.trim(), k]));
  const official = [], background = [], dropped = [];
  for (const p of card?.debate?.policy || []) {
    if (!hasUrl(p)) { dropped.push({ ...p, reason: 'no_url' }); continue; }
    const fact = byUrl.get(p.url.trim());
    if (fact) official.push({ where: p.where || null, text: p.text, url: p.url, date: fact.date, keyFact: fact.text });
    else background.push({ where: p.where || null, text: p.text, url: p.url, collectedAt });
  }
  return { official, background, dropped };
}

/**
 * 형식 기준 게이트(설계 §3): 안건이 빈 카드는 제외, 형식이 토론인 코너(2 · 3부 · 예비 5부 토론)는
 * fit=strong · 공식 url+date keyFacts 1건 이상 · sideA/sideB(URL 포함) 각 1건 이상, 3부 정책 토론은 공식 정책 팩트 1건 이상.
 */
export function evaluateCornerGate(card, { format = '토론', role = null } = {}) {
  const d = card?.debate;
  if (!d || typeof d.motion !== 'string' || !d.motion.trim()) return { status: 'excluded', reasons: ['no_motion'] };
  const reasons = [];
  if (d.fit !== null && d.fit !== undefined && !FIT_VALUES.includes(d.fit)) reasons.push(`invalid_fit:${d.fit}`);
  if (format === '토론') {
    if (d.fit !== 'strong') reasons.push('fit_not_strong');
    if (!officialKeyFacts(card).length) reasons.push('no_official_keyfact');
    if (!(d.sideA || []).some(hasUrl)) reasons.push('no_sideA');
    if (!(d.sideB || []).some(hasUrl)) reasons.push('no_sideB');
  }
  if (role === 'policy' && !splitPolicy(card).official.length) reasons.push('no_official_policy_fact');
  return reasons.length ? { status: 'held', reasons } : { status: 'ok', reasons: [] };
}

// ── 대중 공감 점수(2026-12-06 유호님 지적: 병원 · 어셈블리 같은 니치 주제는 90% 일반 청취자가 듣지 않는다) ──
const MASS_APPEAL_DAILY = /일자리|직장|직업|취업|과업|업무|공부|교육|학교|학생|청년|통역|번역|언어|영어|웰빙|숙련|습관|중독|일상|생활|창작|콘텐츠|영상|유튜브|저작권|가짜|표시|워터마크|초지능|인간\s*통제|안전|속도\s*조절|규제|무료|구독|요금|스마트폰|폰/gi;
const MASS_APPEAL_BRANDS = /openai|오픈ai|chatgpt|챗gpt|구글|google|gemini|제미나이|claude|클로드|anthropic|앤트로픽|애플|apple|메타|meta|ai\s*법|ai법/gi;
const NICHE_TOPICS = /병원|의료기기|임상|환자|진단|온프레미스|폐쇄망|어셈블리|베어메탈|llm\.asm|양자내성|암호\s*전환|crm|sov-omni|불변부분공간|lean\s*증명|화웨이\s*950|kv\s*캐시|n-gram|rust\s*3d|오케스트레이터|학술용\s*테라바이트|병렬\s*실행|단일\s*gpu\s*로컬\s*코딩/gi;
const countHits = (re, text) => (text.match(re) || []).length;
/** AI에 관심 있는 일반 대중(직장인 · 학생 · 창작자)에게 닿는 정도. 일상 · 친숙 브랜드는 +4씩(최대 +24), 특수 직군 · 개발자 니치는 -8씩(최대 -32). */
export function massAppealScore(card) {
  const text = [card?.title, card?.summary, card?.whyUs, card?.debate?.motion].filter(Boolean).join(' ').toLowerCase();
  const plus = Math.min(24, (countHits(MASS_APPEAL_DAILY, text) + countHits(MASS_APPEAL_BRANDS, text)) * 4);
  const minus = Math.min(32, countHits(NICHE_TOPICS, text) * 8);
  return plus - minus;
}
const factScore = (c) => officialKeyFacts(c).length * 3 + (c.debate?.sideA || []).filter(hasUrl).length + (c.debate?.sideB || []).filter(hasUrl).length + splitPolicy(c).official.length * 2;
/** 근거 점수 + 대중 공감 점수. 게이트(evaluateCornerGate)는 이 점수와 상관없이 그대로다. */
export const cardScore = (c) => factScore(c) + massAppealScore(c);

/** 예비 5부: 쓰지 않은 카드 가운데 토론 게이트를 통과한 fit=strong 차순위 후보. */
export function selectReserveCorner(cards, { usedTitles = [], format = '토론' } = {}) {
  const used = new Set(usedTitles);
  const candidates = cards.filter((c) => !used.has(c.title) && c.debate?.fit === 'strong' && evaluateCornerGate(c, { format }).status === 'ok');
  candidates.sort((a, b) => cardScore(b) - cardScore(a));
  return candidates[0] ? { ...RESERVE_CORNER, format, card: candidates[0], gate: { status: 'ok', reasons: [] } } : null;
}

/**
 * 카드들을 기본 4부에 배정한다. 맞는 카드가 없는 코너는 held로 남긴다.
 * 1부(회차 첫 코너이자 대표 제목)는 대중 공감 점수가 가장 높은 카드를 먼저 가져가되, 그 카드를 빼도
 * 3부(정책) · 2부(산업)가 채워지는 수가 줄지 않을 때만 가져간다. 그다음 3부 → 2부 → 4부 순으로 고른다.
 */
export function assignCorners(cards) {
  const corner = (role) => DEFAULT_CORNERS.find((c) => c.role === role);
  // 예비 5부 보호: 토론 통과 카드가 셋 이상이고 중립(토론 미통과) 카드가 있으면, 중립 코너(1 · 4부)가 토론 카드를 가져가
  // 남은 토론 통과 카드가 아직 비어 있는 토론 코너 수 + 예비 1장보다 적어지지 않게 한다.
  const isDebate = (x) => evaluateCornerGate(x, { format: '토론' }).status === 'ok';
  const withMotion = cards.filter((x) => x.debate?.motion);
  const protect = withMotion.filter(isDebate).length >= 3 && withMotion.some((x) => !isDebate(x));
  const allowedFor = (used, filledDebate) => {
    if (!protect) return () => true;
    const need = 2 - filledDebate + 1;
    const left = withMotion.filter((x) => !used.has(x.title) && isDebate(x)).length;
    return (x) => !isDebate(x) || left - 1 >= need;
  };
  // filled: 이미 채워진 토론 코너(2 · 3부) 수
  const pickFrom = (used, c, filled = 0) => {
    const pool = cards.filter((x) => !used.has(x.title) && x.debate?.motion);
    const passing = pool.filter((x) => evaluateCornerGate(x, c).status === 'ok').sort((a, b) => cardScore(b) - cardScore(a));
    const allowed = c.format === '토론' ? () => true : allowedFor(used, filled);
    const card = passing.find(allowed) || passing[0] || null;
    if (card) used.add(card.title);
    const gate = card ? { status: 'ok', reasons: [] } : { status: 'held', reasons: pool.length ? [...new Set(pool.flatMap((x) => evaluateCornerGate(x, c).reasons))] : ['no_candidate'] };
    return { ...c, card, gate };
  };
  // 3부 · 2부가 몇 개 채워지는지(1부가 card를 먼저 가져갔을 때)
  const debateFill = (taken) => {
    const used = new Set(taken ? [taken.title] : []);
    return ['policy', 'industry'].filter((role) => pickFrom(used, corner(role)).card).length;
  };
  const baseline = debateFill(null);
  const briefing = corner('briefing');
  const leadCandidates = cards.filter((c) => c.debate?.motion && evaluateCornerGate(c, briefing).status === 'ok')
    .sort((a, b) => massAppealScore(b) - massAppealScore(a) || cardScore(b) - cardScore(a));
  // 보호 중이면 토론 카드를 남기는 후보(대개 중립 카드) 가운데 대중 공감 최상위를 먼저, 없으면 전체 최상위
  const leadOk = allowedFor(new Set(), 0);
  const lead = leadCandidates.find((c) => leadOk(c) && debateFill(c) >= baseline) || leadCandidates.find((c) => debateFill(c) >= baseline) || null;
  const used = new Set();
  const byRole = {};
  if (lead) { used.add(lead.title); byRole.briefing = { ...briefing, card: lead, gate: { status: 'ok', reasons: [] } }; }
  const filled = () => ['policy', 'industry'].filter((r) => byRole[r]?.card).length;
  for (const role of ['policy', 'industry', 'briefing', 'reflection']) if (!byRole[role]) byRole[role] = pickFrom(used, corner(role), filled());
  return DEFAULT_CORNERS.map((c) => byRole[c.role]);
}

// ── 개인정보 경계 ─────────────────────────────────────────────────────
// 「님」 · 「씨」가 붙어도 사람 이름이 아닌 말
const TITLE_BEFORE_NIM = /(선생|부모|사장|대표|교수|의사|작가|회장|기자|고객|이용자|사용자|개발자|시청자|청취자|진행자|장관|대통령|총장|원장|실장|팀장|과장|부장|차장|국장|위원장?|의원|감독|기사|스승|아버|어머|할머|할아버|하느|하나|임금|주인|도련|며느|목사|신부|판사|검사|변호사|박사|간호사|강사|형|누)$/;
const WORD_BEFORE_SSI = /^(해바라기|복숭아|수박|사과|포도|참외|겨자|목화)$|(아저|아가|날|불|마음|맘|말|솜|글|맵|모습|홀)$/;
// 「김민수(레딧 댓글)」처럼 이름 뒤 괄호에 출처를 적은 꼴. 성씨로 시작하는 두세네 글자만 이름으로 본다.
export const SURNAME = '[김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국어은편용]';
const NAMED_COMMENT = `(?<![가-힣])${SURNAME}[가-힣]{1,3}\\s?(?:님|씨)?\\s?[(（](?=[^)）]{0,40}(?:레딧|reddit|댓글|커뮤니티|게시판|포럼|작성|유저|회원|사용자|이용자|글쓴이|블라인드|디시|클리앙|펨코|트위터|스레드|유튜브))[^)）]*[)）]`;
/** 출처 이름이 커뮤니티 작성자 개인을 가리키는지(큐시트 출처 배지에서 막는다). */
export const isNamedComment = (text) => new RegExp(NAMED_COMMENT, 'i').test(String(text || ''));
// 이름처럼 생겼지만 사람이 아닌 말(직군 · 기관 · 일반 명사)
const NOT_NAME = new Set(('전문가 전세계 전공자 전기차 정책가 정치인 정치권 정보원 정부안 정책안 정리글 조사원 장애인 장단점 임직원 임원진 한국인 한국어 한국형 한겨레 한국판 오늘은 서비스 서울시 '
  + '신세계 신기술 신제품 안전성 안정성 안전망 유저들 유튜버 유튜브 유럽은 전자책 고객사 고객님 고위험 고영향 고성능 문제점 문서화 문화재 노동자 노동부 노동계 하이브 하반기 성능은 성공률 차이점 차세대 '
  + '차별점 주도권 주의점 주최자 주주들 우려점 우리는 우리도 구독자 구글은 구매자 민주당 민간인 민원인 진행자 진보당 지자체 지지자 지원자 지원금 지방청 원작자 원저자 방송사 방송인 방통위 방문자 공무원 공공재 공정위 공급자 '
  + '공학자 현대차 현직자 현실은 변호사 변리사 연구자 연구원 연구소 연구진 여성가 위원회 위원장 기획자 기획사 기업인 기업은 기술자 기술진 기자단 기본법 기본값 기아차 반대측 반도체 반론은 라디오 금감원 금융위 금융권 금융사 인문학 인터뷰 인권위 '
  + '제작자 제작진 제조사 모델은 모바일 국회는 국민들 국정원 국가별 어르신 용산구 이용자 이공계 이론상 이메일 최고점 최종안 최신판 강사님 강연자 도입률 도우미 소비자 소액주 소방관 선생님 선도국 설명회 설계자 '
  + '표준안 명세서 길잡이 마케터 마스터 여론은 석박사 천문학 편집자 편의점 추천인 추진단 진흥원 배포자 배포판 백악관 심사자 심사관 손님은 황금기 홍보팀 권고안 박람회 박사님 유권자 유학생 의뢰자 엄마들 명문대 맹점은 '
  + '공정성 유연성 우수성 정체성 '
  + '이유 이점 이슈 이번 이후 이전 이상 이하 이름 이해 이익 이력 이론 이용 이념 최종 최신 최근 최고 최저 최대 최소 강점 강조 강의 강사 강력 김치 윤리 임금 임원 임시 권리 권한 권고 황금 홍보 박사 박수').split(' '));
// 이름에 흔한 글자. 두 글자가 모두 여기에 들면 이름으로, 아니면서 일반 명사의 끝 글자로 끝나면(정확도 · 연구팀 · 주식은) 이름이 아닌 것으로 본다.
export const GIVEN = '[민수지훈우연준영호진성은경희정숙혜윤태빈철석환규찬승현서원아람나미재주하예유동혁형]';
const GIVEN_NAME = new RegExp(`^.${GIVEN}{2}$`);
const NOUN_TAIL = /[률율도성력론료팀대은는점문형북능어값비법책측안제품군층학업가자들]$/;
const isPersonName = (name) => !NOT_NAME.has(name) && extractOrgs(name).length === 0 && (name.length !== 3 || GIVEN_NAME.test(name) || !NOUN_TAIL.test(name));
const PERSON_NOTE = new RegExp('^\\s*(?:직장인|회사원|대학생|고등학생|중학생|대학원생|학생|학부모|주부|프리랜서|자영업|취준생|개발자|엔지니어|디자이너|기획자|마케터|연구원|교사|교수|강사|의사|간호사|공무원|시민|독자|누리꾼|네티즌|\\d{1,2}\\s?(?:세|살|대)|\\d{1,2}\\s?년\\s?차)');
const PERSON_LABEL = new RegExp(`(?<![가-힣])(${SURNAME}[가-힣]{1,3})\\s?(?:님|씨)?\\s?[(（]([^)）]{1,20})[)）]`, 'g');
// 글 머리나 문장 머리의 「이름:」. 흔한 성 뒤 한 글자 이름(김훈)과 두 글자 성(남궁민수)도 본다.
const NAME_COLON = new RegExp(`(^|[\\n.!?…"'“”「]\\s*|\\s[-·|]\\s)(${SURNAME}[가-힣]{2}|[김이박최강윤임권황홍][가-힣]|(?:남궁|황보|선우|제갈|독고|사공|서문)[가-힣]{1,2})\\s?(?:님|씨)?\\s*[:：]\\s*`, 'g');
// 세 글자는 이름 꼴이면 사람으로 보되, 괄호가 영문 · 숫자 풀이(전문가(AI))면 아니다. 두 · 네 글자는 사람을 꾸미는 말일 때만 본다.
const personLabel = (name, note) => isPersonName(name) && (PERSON_NOTE.test(note) || (name.length === 3 && /[가-힣]/.test(note)));
/** 「김민수(직장인)」처럼 이름 뒤 괄호에 그 사람을 꾸미는 말을 적은 표기인지. */
export const isPersonLabel = (text) => [...String(text || '').matchAll(PERSON_LABEL)].some((m) => personLabel(m[1], m[2]));
// 글 머리의 By가 작성자 표시가 아닌 흔한 영어
const BY_HEAD = /(^|[\n.!?…]\s*|\s[-·|]\s)by\s+(?!(?:contrast|comparison|using|the|an|far|way|default|then|now|design|doing|making|itself|adding|running|training|law|and|20\d\d)\b)[A-Za-z0-9가-힣_.-]{2,}/gi;
const BY_AFTER = /\b(points|posted|submitted|written|comment(?:ed)?)\s+by\s+[A-Za-z0-9가-힣_.-]{2,}/gi;
const ID_WORD = /(?<![A-Za-z0-9_])ID(?:\s*[:：]\s*|\s+(?!(?:verification|cards?|checks?|numbers?|systems?|tokens?|fields?|and|or|is|for|the|of|to)\b))[A-Za-z0-9_.-]{2,}/g;
const NAME_TAIL = '(?:은|는|이|가|을|를|의|께서|께|도|과|와)?(?=[\\s,.:!?)」』\\]]|$)';
/** 커뮤니티 · 청취자 댓글에서 작성자 아이디 · 실명 꼴을 지운다. 일반 낱말(video · 아이디어 · 선생님 · 날씨)은 건드리지 않는다. */
export function anonymizeOpinion(text, label = '커뮤니티 의견') {
  const body = String(text || '')
    .replace(/\b\/?u\/[A-Za-z0-9_-]{2,}/g, '')
    .replace(/[\w.+%-]+@[\w가-힣-]+(?:\.[\w가-힣-]+)+/g, '')
    .replace(new RegExp(NAMED_COMMENT, 'gi'), '')
    .replace(/(^|[^A-Za-z0-9가-힣_.+-])@[A-Za-z0-9가-힣_.]{2,}/g, '$1')
    .replace(/(?<![A-Za-z0-9가-힣_])(?:작성자|글쓴이|닉네임|아이디)(?:\s*[:：]\s*|\s+)[^\s,.)]+/g, '')
    .replace(/(?<![A-Za-z0-9가-힣_])(?:작성자|글쓴이|닉네임|아이디)(?:은|는|이|가)\s+[A-Za-z0-9_.-]{3,}/g, '')
    .replace(/\b(?:ID|Author|Posted by)\s*[:：]\s*[^\s,.)]+/gi, '')
    .replace(ID_WORD, '')
    .replace(BY_AFTER, '$1')
    .replace(BY_HEAD, '$1')
    .replace(PERSON_LABEL, (all, name, note) => (personLabel(name, note) ? '' : all))
    .replace(NAME_COLON, (all, head, name) => (isPersonName(name) ? head : all))
    .replace(new RegExp(`(?<![가-힣])([가-힣]{2,4})\\s?님${NAME_TAIL}`, 'g'), (all, name) => (TITLE_BEFORE_NIM.test(name) ? all : ''))
    .replace(new RegExp(`(?<![가-힣])([가-힣]{2,3})\\s?씨${NAME_TAIL}`, 'g'), (all, name) => (WORD_BEFORE_SSI.test(name) ? all : ''))
    .replace(/\s{2,}/g, ' ').trim();
  return `[${label}] ${body}`;
}

// ── AI 전문 용어 쉬운 풀이 사전(2026-12-06: 설명 없는 용어가 쏟아진다는 지적) ─────────────
// plain에는 아라비아 숫자를 넣지 않는다(사실 기준표 숫자와 섞이지 않게).
export const AI_JARGON_GLOSSARY = [
  { pattern: /오픈\s?웨이트|개방형?\s?가중치|오픈\s?가중치|open[\s-]?weights?/i, term: '오픈웨이트', plain: 'AI의 두뇌 설계도와 학습 결과를 통째로 공개해 누구나 내려받아 쓸 수 있는 방식' },
  { pattern: /가중치|weights?\b/i, term: '가중치', plain: 'AI가 공부해서 얻은 지식이 숫자로 저장된 두뇌 속 기억 덩어리' },
  { pattern: /오픈\s?소스|open[\s-]?source/i, term: '오픈소스', plain: '설계도와 코드까지 모두 공개해 누구나 자유롭게 고쳐 쓸 수 있는 소프트웨어' },
  { pattern: /\bapi\b/i, term: 'API', plain: '프로그램끼리 기능을 주고받는 연결 통로(직접 무겁게 설치하지 않고 필요한 기능만 연결해 쓰는 방식)' },
  { pattern: /파라미터|매개변수|parameters?/i, term: '파라미터', plain: 'AI 두뇌 속 신경 연결망의 크기. 많을수록 지식을 많이 담지만 그만큼 무거워진다' },
  { pattern: /(?<![a-z])\d+(?:\.\d+)?\s?[tb](?![a-z])|테라\s?파라미터/i, term: '모델 크기 표기(B, T)', plain: 'B는 십억, T는 조 단위 파라미터 수. 숫자가 클수록 덩치 큰 두뇌라는 뜻' },
  { pattern: /온프레미스|on[\s-]?prem/i, term: '온프레미스', plain: '외부 클라우드에 올리지 않고 우리 회사 건물 안 서버에서만 직접 돌리는 방식' },
  { pattern: /로컬|온디바이스|on[\s-]?device|오프라인/i, term: '로컬 실행', plain: '인터넷 너머 서버가 아니라 내 컴퓨터나 휴대폰 안에서 직접 AI를 돌리는 방식' },
  { pattern: /폐쇄망/i, term: '폐쇄망', plain: '바깥 인터넷과 아예 선을 끊어 둔 사내 전용 네트워크' },
  { pattern: /클라우드|cloud/i, term: '클라우드', plain: '내 컴퓨터가 아니라 구글이나 아마존 같은 큰 회사의 인터넷 서버에서 처리하는 방식' },
  { pattern: /에이전트|agent/i, term: '에이전트', plain: '질문에 답만 하는 챗봇을 넘어 스스로 계획을 세우고 클릭, 검색, 작업까지 대신 해 주는 AI 비서' },
  { pattern: /음성\s?에이전트|voice\s?agent/i, term: '음성 에이전트', plain: '말로 부탁하면 알아듣고 직접 일을 처리해 주는 목소리 AI 비서' },
  { pattern: /오케스트레이터|orchestrat/i, term: '오케스트레이터', plain: '여러 AI 비서에게 일을 나눠 맡기고 지휘하는 반장 프로그램' },
  { pattern: /초지능|superintelligen/i, term: '초지능', plain: '거의 모든 분야에서 인류 최고 전문가보다 훨씬 똑똑한 단계의 AI' },
  { pattern: /\bagi\b|범용\s?인공지능/i, term: 'AGI', plain: '사람처럼 거의 모든 일을 두루 해내는 범용 인공지능' },
  { pattern: /프런티어|프론티어|frontier/i, term: '프런티어 모델', plain: '선두 AI 기업이 가장 최근에 내놓은 최정상급 모델' },
  { pattern: /기계\s?판독|워터마크|watermark|생성물\s?표시|ai\s?표시/i, term: '기계판독 표시(워터마크)', plain: '사람 눈엔 안 보여도 컴퓨터가 AI가 만든 콘텐츠임을 바로 알아보는 숨은 디지털 도장' },
  { pattern: /딥페이크|deepfake/i, term: '딥페이크', plain: 'AI로 진짜 사람처럼 꾸며 만든 가짜 얼굴, 목소리, 영상' },
  { pattern: /고위험|고영향|high[\s-]?risk/i, term: '고위험 AI', plain: '채용, 대출, 의료, 안전처럼 사람 인생에 큰 영향을 줘서 엄격한 심사가 필요한 AI' },
  { pattern: /기본권\s?영향\s?평가/i, term: '기본권 영향평가', plain: 'AI를 쓰기 전에 사람의 권리를 침해하지 않는지 미리 따져 보는 점검표' },
  { pattern: /생성형|generative/i, term: '생성형 AI', plain: '글, 그림, 음악, 영상을 새로 만들어 내는 AI' },
  { pattern: /파운데이션\s?모델|기반\s?모델|foundation\s?model/i, term: '파운데이션 모델', plain: '여러 작업의 바탕이 되는 커다란 기본 AI 모델' },
  { pattern: /\bllm\b|거대\s?언어\s?모델|대형\s?언어\s?모델/i, term: 'LLM', plain: '엄청난 양의 글을 읽고 배워 사람처럼 말하고 쓰는 AI' },
  { pattern: /멀티모달|multimodal/i, term: '멀티모달', plain: '글자뿐 아니라 목소리, 사진, 영상을 한꺼번에 이해하고 답하는 능력' },
  { pattern: /컨텍스트|context\s?window|문맥\s?창/i, term: '컨텍스트', plain: 'AI가 한 번에 기억하고 읽을 수 있는 대화와 문서의 분량' },
  { pattern: /토큰|token/i, term: '토큰', plain: 'AI가 글을 읽고 셀 때 쓰는 작은 단어 조각' },
  { pattern: /\bmoe\b|전문가\s?혼합|mixture\s?of\s?experts/i, term: 'MoE', plain: '질문마다 두뇌 전체가 아니라 꼭 필요한 전문가 구역만 골라 켜서 빠르게 답하는 구조' },
  { pattern: /벤치마크|benchmark/i, term: '벤치마크', plain: 'AI 모델끼리 실력을 겨루는 표준 모의고사' },
  { pattern: /할루시네이션|환각|hallucinat/i, term: '할루시네이션', plain: 'AI가 모르는 내용도 그럴듯하게 지어내 말하는 오류' },
  { pattern: /추론|inference|reasoning/i, term: '추론', plain: '다 배운 AI가 실제 질문을 받고 생각해서 답을 내놓는 단계' },
  { pattern: /학습|훈련|training|파인\s?튜닝|fine[\s-]?tun/i, term: '학습', plain: 'AI가 많은 자료를 읽으며 실력을 쌓는 공부 단계' },
  { pattern: /\bgpu\b|그래픽\s?카드/i, term: 'GPU', plain: 'AI 계산을 한꺼번에 빠르게 처리하는 고성능 연산 칩' },
  { pattern: /반도체|칩(?![가-힣A-Za-z])|\bnpu\b/i, term: 'AI 반도체', plain: 'AI의 두뇌 역할을 하는 계산용 칩. 나라마다 확보 경쟁이 치열하다' },
  { pattern: /라이선스|라이센스|license/i, term: '라이선스', plain: '남이 만든 소프트웨어를 어디까지 써도 되는지 정한 사용 허락 조건' },
  { pattern: /(?:아파치\s*2|Apache\s*2)/i, term: 'Apache 라이선스', plain: '회사에서 돈 벌이에 써도 되는 아주 너그러운 공개 사용 허락' },
  { pattern: /(?:MIT\s*라이선스|라이선스[^\n,.]{0,12}MIT)/i, term: 'MIT 라이선스', plain: '출처만 밝히면 거의 마음대로 쓸 수 있는 가장 짧고 너그러운 공개 사용 허락' },
  { pattern: /실시간\s?통역|동시\s?통역|live\s?translat|통번역/i, term: '실시간 통역', plain: '말하는 즉시 다른 나라 말로 바꿔 들려주는 기능' },
  { pattern: /\bstt\b|음성\s?인식|speech[\s-]?to[\s-]?text/i, term: 'STT', plain: '사람 말소리를 글자로 받아 적는 기술' },
  { pattern: /\btts\b|음성\s?합성|text[\s-]?to[\s-]?speech/i, term: 'TTS', plain: '글자를 사람 목소리로 읽어 주는 기술' },
  { pattern: /양자\s?내성|post[\s-]?quantum|pqc/i, term: '양자내성 암호', plain: '앞으로 나올 초고속 양자컴퓨터로도 뚫리지 않게 새로 짠 자물쇠 방식' },
  { pattern: /과업\s?재설계|직무\s?재설계/i, term: '과업 재설계', plain: '직업을 통째로 없애는 대신 한 사람이 하는 일 가운데 AI에 맡길 부분과 사람이 할 부분을 다시 나누는 것' },
  { pattern: /숙련\s?하락|deskill/i, term: '숙련 하락', plain: 'AI에 기대다 보니 사람이 스스로 익혀야 할 실력이 오히려 줄어드는 현상' },
  { pattern: /웰빙|well[\s-]?being/i, term: '웰빙 연구', plain: 'AI를 쓰는 사람의 마음 건강과 생활 만족이 어떻게 달라지는지 살피는 연구' },
  { pattern: /코딩\s?에이전트|coding\s?agent/i, term: '코딩 에이전트', plain: '말로 부탁하면 프로그램 코드를 스스로 짜고 고쳐 주는 AI 개발 도우미' },
  { pattern: /어셈블리|assembly/i, term: '어셈블리', plain: '컴퓨터 칩이 바로 알아듣는 가장 밑바닥 기계 말에 가까운 프로그래밍 언어' },
  { pattern: /베어\s?메탈|bare[\s-]?metal/i, term: '베어메탈', plain: '운영체제 같은 중간 층 없이 기계 위에서 프로그램을 바로 돌리는 방식' },
  { pattern: /데이터\s?센터|data\s?center/i, term: '데이터센터', plain: 'AI를 돌리는 컴퓨터 수만 대를 모아 둔 거대한 전산 창고' },
  { pattern: /오픈\s?모델|개방형\s?모델|open\s?model/i, term: '개방형 모델', plain: '누구나 내려받아 고쳐 쓸 수 있게 공개된 AI 모델' },
  { pattern: /AI\s*정렬|정렬\s*문제/i, term: '정렬(얼라인먼트)', plain: 'AI가 사람이 원하는 방향과 가치에 맞게 움직이도록 길들이는 일' },
  { pattern: /레드\s?팀|red[\s-]?team/i, term: '레드팀', plain: '일부러 공격자처럼 AI의 허점을 찾아내 미리 막는 점검 팀' },
  { pattern: /피지컬\s?ai|physical\s?ai|로봇/i, term: '피지컬 AI', plain: '화면 속에만 있지 않고 로봇처럼 몸을 갖고 현실에서 움직이는 AI' },
  { pattern: /\bcrm\b|고객\s?관리/i, term: 'CRM', plain: '회사가 고객 정보와 상담 기록을 모아 관리하는 프로그램' },
  { pattern: /증명\s?보조|\bLean\s*(?:증명|언어|4)/i, term: 'Lean 증명', plain: '수학 증명이 맞는지 컴퓨터가 한 줄 한 줄 검사해 주는 도구' },
];

/** 카드 본문(제목 · 요약 · 안건 · 근거)에 실제로 나온 전문 용어만 사전에서 골라(처음 나온 순서, 최대 max개) 돌려준다. */
export function detectJargon(card, { max = 10 } = {}) {
  const d = card?.debate || {};
  const text = [card?.title, card?.summary, card?.whyUs, d.motion, ...(d.keyFacts || []), ...(d.policy || []), ...(d.sideA || []), ...(d.sideB || []), ...(card?.facts || []).map((f) => ({ text: `${f?.name || ''} ${f?.value || ''}` }))]
    .map((x) => (typeof x === 'string' ? x : x?.text)).filter(Boolean).join('\n');
  const seen = new Set();
  return AI_JARGON_GLOSSARY.map((g) => ({ ...g, at: text.search(g.pattern) }))
    .filter((g) => g.at >= 0 && !seen.has(g.term) && seen.add(g.term))
    .sort((a, b) => a.at - b.at).slice(0, max).map(({ term, plain }) => ({ term, plain }));
}

/** 00_listener_friendly_guide.txt: 청취자 눈높이 · 이 코너에 나오는 용어 풀이표 · 기승전결 사람 대화 지침. 사실이 아니라 진행 안내다.
 * pacingFeedback(지난 회차 지루함 지도 되먹임)이 있으면 끝에 「## 5. 이전 회차 리듬 되먹임」 절을 덧붙인다. 없으면 예전과 한 바이트도 다르지 않다. */
export function buildListenerGuide(card, { format = '토론', title = '', pacingFeedback = null } = {}) {
  const terms = detectJargon(card);
  const debate = format === '토론';
  const base = [
    '# SYNK 브리핑 진행 안내(청취자 눈높이 · 용어 풀이 · 이야기 흐름)',
    `코너: ${title || card?.title || ''}`,
    `오늘 이야기: ${card?.debate?.motion || card?.title || ''}`,
    '이 문서는 사실 자료가 아니라 진행 방식 안내입니다. 사실과 수치는 01~04 소스에서만 가져옵니다.',
    '',
    '## 1. 청취자 눈높이',
    '- 이 방송은 AI에 관심은 있지만 개발자는 아닌 일반 직장인, 학생, 창작자를 위한 방송입니다.',
    '- 지금보다 훨씬 친절하고 쉽게, 친구에게 커피 한잔하며 설명하듯 말합니다.',
    '',
    '## 2. 전문 용어 풀이 규칙',
    '- 전문 AI 용어를 꺼내기 전이나 꺼낸 바로 직후에 반드시 쉬운 일상 비유로 뜻을 풀어 줍니다.',
    '- 토론 중에 어려운 말이 나오면 상대 진행자가 자연스럽게 "잠깐, 그게 쉽게 말하면 이런 거잖아요?" 하며 짚고 넘어갑니다.',
    '- 설명 없는 영문 약어, 모델 이름의 숫자 스펙, 벤치마크 점수 나열은 피합니다. 숫자는 듣는 사람 생활에 와닿는 뜻과 함께 말합니다.',
    '',
    '## 이 코너에 나오는 용어 쉬운 풀이',
    ...(terms.length ? terms.map((t) => `- ${t.term}: ${t.plain}`) : ['- (이 코너에는 따로 풀어 줄 전문 용어가 많지 않습니다. 그래도 낯선 말은 바로 풀어 주세요.)']),
    '',
    '## 3. 이야기 흐름(기승전결)과 진짜 사람 같은 대화',
    '- [기: 일상 공감과 가벼운 티키타카] "더 디베이트에 오신 것을 환영합니다" 같은 기계적 오프닝이나 다른 프로그램 이름은 절대 쓰지 않습니다. SYNK 브리핑 진행자로서 일상에서 누구나 겪는 상황, 가벼운 농담이나 재치 있는 말장난으로 문을 엽니다.',
    '- [승: 무슨 일이 있었는지 쉽게 풀기] 바로 논쟁에 뛰어들지 말고, 이번 주에 정확히 어떤 발표가 있었는지 친구에게 설명하듯 차근차근 들려주며 핵심 용어를 미리 풀어 줍니다.',
    debate
      ? '- [전: 살아 있는 찬반 공방] 자료를 로봇처럼 번갈아 읽지 말고, 상대 말에 웃고 놀라고 반박하며 직장, 공부, 지갑, 창작 같은 생활 밀착 예시로 생생하게 부딪힙니다.'
      : '- [전: 살아 있는 시선 주고받기] 중립 진행이라도 자료를 로봇처럼 번갈아 읽지 말고, 서로 묻고 놀라고 다른 시선을 내놓으며 직장, 공부, 지갑, 창작 같은 생활 밀착 예시로 생생하게 풀어 갑니다.',
    '- [결: 기억에 남는 한 줄 정리와 오늘의 액션] 양쪽 요지를 누구나 기억할 한 문장으로 정리하고, 시청자가 이번 주 바로 해 보거나 눈여겨볼 한 가지를 따뜻하게 남깁니다.',
    '',
    '## 4. 정확성',
    '- 원문 소스에 있는 사실과 수치만 쓰고 지어내지 않습니다.',
    '- 특정 정당이나 정치인을 비난하지 않습니다.',
  ].join('\n') + '\n';
  const pacing = pacingFeedback ? formatFeedbackSection(pacingFeedback) : '';
  return pacing ? `${base}\n${pacing}\n` : base;
}

// ── 충돌 소스(00 진행 안내 + 01~04 사실) · 맞춤 지시문 · glossary ─────────────────────
const bullet = (x) => `- ${x.text}${x.date ? ` (발표일 ${x.date})` : ''}${x.url ? `\n  원문: ${x.url}` : ''}`;
const nation = { kr: '한국', us: '미국', cn: '중국', eu: 'EU', jp: '일본', other: '그 밖' };

export function buildSources(card, { collectedAt = null, communityOpinions = [], listenerOpinions = [], format = '토론', title = '', pacingFeedback = null } = {}) {
  const d = card.debate || {};
  const { official, background } = splitPolicy(card, { collectedAt });
  const opinions = [...communityOpinions.map((t) => anonymizeOpinion(t, '커뮤니티 의견')), ...listenerOpinions.map((t) => anonymizeOpinion(t, '청취자 의견'))];
  const headline = `안건: ${d.motion || card.title}`;
  const [f1, f2, f3, f4] = FACT_SOURCE_FILES;
  return {
    [GUIDE_SOURCE_FILE]: buildListenerGuide(card, { format, title, pacingFeedback }),
    [f1]: [`# 글로벌 기술 · 오픈소스 공식 팩트`, headline, '', `주제: ${card.title}${card.officialUrl ? `\n공식 원문: ${card.officialUrl}` : ''}`, '',
      ...officialKeyFacts(card).map(bullet), '', ...(card.facts || []).filter((f) => f.value).map((f) => `- ${f.name}: ${f.value}${f.sourceUrl ? `\n  원문: ${f.sourceUrl}` : ''}`)].join('\n').trim() + '\n',
    [f2]: ['# 한국 정책 · 글로벌 비교', headline, '', '## 공식 정책 팩트(발표일 확인)', ...(official.length ? official.map((p) => `- ${nation[p.where] ? `${nation[p.where]}: ` : ''}${p.text} (발표일 ${p.date})\n  원문: ${p.url}`) : ['- (없음)']),
      '', `## 참고 배경(발표일 미확인 · 수집 기준일 ${collectedAt || '기록 없음'})`, ...(background.length ? background.map((p) => `- ${nation[p.where] ? `${nation[p.where]}: ` : ''}${p.text}\n  원문: ${p.url}`) : ['- (없음)'])].join('\n') + '\n',
    [f3]: ['# 입장 A: 속도전 · 과감한 도입 · 규제 완화 · 오픈소스 활용', headline, '', ...(d.sideA || []).filter(hasUrl).map(bullet),
      ...(opinions.length ? ['', '## 익명 의견', ...opinions] : [])].join('\n') + '\n',
    [f4]: ['# 입장 B: 신중론 · 안전망 · 빅테크 종속 경계 · 한국형 생태계 보호', headline, '', ...(d.sideB || []).filter(hasUrl).map(bullet)].join('\n') + '\n',
  };
}

/** Notebook 맞춤 지시문. UTF-16 코드 단위 500자 초과면 하드 오류(제출 중단). */
export function buildFocusPrompt({ format, motion, title }) {
  // 안건 끝 마침표는 떼고 틀에서 하나만 붙인다(「..」 방지). 고정 틀은 275~288자로 묶어 200자 안건도 500자 안에 든다.
  const subject = String(motion || title || '').trim().replace(/\.+$/, '');
  const common = '00_listener_friendly_guide의 기승전결(공감→배경·용어풀이→공방→정리)대로 사람처럼 티키타카·가벼운 말장난을 섞어 진행하세요. '
    + 'AI 전문용어는 쓰기 전이나 직후 쉬운 비유로 풀고, "더 디베이트" 등 남의 방송명 대신 SYNK 브리핑으로 진행하세요. '
    + '원문 수치·날짜·법안명만 쓰고 특정 정당·정치인 비난 금지. 영어 인사 없이 첫 마디부터 한국어로 시작하세요.';
  const text = format === '토론'
    ? `찬반으로 갈라 한 명은 03_side_a, 한 명은 04_side_b 근거로 반박하세요. 안건: ${subject}. 01·02 공식 팩트로 받치세요. ${common}`
    : `중립 진행으로 묻고 답하며 정리하세요. 주제: ${subject}. 01·02 공식 팩트로 일·공부·창작에 주는 의미와 이번 주 해볼 일을 짚으세요. ${common}`;
  if (text.length > FOCUS_PROMPT_MAX) {
    const error = new Error(`맞춤 지시문이 ${text.length}자로 500자(UTF-16) 상한을 넘었습니다 — 제출하지 않습니다.`);
    error.code = 'FOCUS_PROMPT_TOO_LONG';
    throw error;
  }
  return text;
}

/** 소스 파일에 실제로 실린 본문(주소 줄은 뺀다). 여기에 없는 수치는 사실 기준이 될 수 없다. */
export const sourceTexts = (files) => Object.values(files).map((body) => body.split('\n').filter((line) => !/^\s*(원문|공식 원문): /.test(line)).join('\n'));

/** 사실 소스(01~04)만 남긴다. 00 진행 안내는 사실 기준이 아니다. */
export const factSources = (files) => Object.fromEntries(Object.entries(files).filter(([name]) => name !== GUIDE_SOURCE_FILE));

/** glossary.json: 발음 변형 사전(자동 치환 허용)과 원문 사실 기준표(비교만)를 분리해 담는다. 기준표는 소스 파일에 실린 글에서만 뽑는다. */
export function buildGlossary(cards, { pronunciationMap = DEFAULT_PRONUNCIATION, collectedAt = null } = {}) {
  for (const [from, to] of Object.entries(pronunciationMap)) {
    if (/\d/.test(from) || /\d/.test(to)) throw new Error(`발음 사전에 숫자는 넣지 않습니다: ${from} → ${to}`);
  }
  return { schema: 'synkbrief-radio-glossary/v1', pronunciationMap, factAnchors: buildFactAnchors(cards.flatMap((card) => sourceTexts(factSources(buildSources(card, { collectedAt }))))) };
}

/** 지난 brief.json의 1~4부가 모두 통과(gate ok · briefHash · corner.json 카드)했으면 그 항목과 카드를, 아니면 null. */
function passedBaseCorners(outDir) {
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(path.join(outDir, 'brief.json'), 'utf8')); } catch { return null; }
  const base = DEFAULT_CORNERS.map((d) => (prev?.corners || []).find((c) => c.index === d.index && !c.reserve));
  if (base.some((c) => !c || c.gate?.status !== 'ok' || !c.briefHash || !c.sourcesDir)) return null;
  const withCards = base.map((entry) => {
    try { return { entry, card: JSON.parse(fs.readFileSync(path.join(outDir, entry.sourcesDir, 'corner.json'), 'utf8')).card || null }; } catch { return { entry, card: null }; }
  });
  return withCards.every((x) => x.card) ? { prev, base: withCards } : null;
}

/**
 * 회차 브리프를 폴더에 쓴다: brief/corner_0N/(00 진행 안내 + 4종 사실 소스 · focus_prompt.txt · corner.json), glossary.json, brief.json.
 * reserve=true이고 overwrite가 아니며 지난 brief.json에 통과한 1~4부가 있으면, 1~4부의 파일과 briefHash는 그대로 두고 예비 5부만 더한다
 * (이미 정규화된 1~4부가 다시 pending으로 돌아가지 않게).
 * pacingFeedback: 지난 회차 next_brief_feedback.json(경로 문자열이면 엄격히 읽어 없거나 깨지면 멈추고, 객체면 그대로)을 00 진행 안내에만 덧붙인다.
 *   안내 문장은 검증된 플래그로 고정 표에서 다시 지으며(외부 자유 문장은 쓰지 않음) 사실 기준표에는 들어가지 않는다.
 */
export function writeEpisodeBrief(outDir, cards, { collectedAt = null, episodeId = path.basename(outDir), reserve = false, overwrite = false, pacingFeedback = null } = {}) {
  const pacing = typeof pacingFeedback === 'string' ? loadLatestBoredomFeedback(pacingFeedback, { strict: true }) : pacingFeedback;
  const kept = reserve && !overwrite ? passedBaseCorners(outDir) : null;
  const corners = kept ? [] : assignCorners(cards);
  if (reserve) {
    const usedTitles = kept ? kept.base.map((x) => x.card.title) : corners.filter((c) => c.card).map((c) => c.card.title);
    const r = selectReserveCorner(cards, { usedTitles });
    corners.push(r || { ...RESERVE_CORNER, card: null, gate: { status: 'held', reasons: ['no_reserve_candidate'] } });
  }
  // 모든 코너의 소스 · 지시문(500자 한도) · 용어집을 먼저 다 만들고 검사한 뒤에만 파일을 쓴다(중간에 멈춰 새것과 옛것이 섞이지 않게).
  const out = kept ? kept.base.map((x) => x.entry) : [], writes = [], stale = [];
  for (const c of corners) {
    const dir = path.join(outDir, 'brief', `corner_${String(c.index).padStart(2, '0')}`);
    const entry = { index: c.index, role: c.role, title: c.title, format: c.format, length: c.length, reserve: !!c.reserve, gate: c.gate, cardTitle: c.card?.title || null, motion: c.card?.debate?.motion || null };
    if (c.card && c.gate.status === 'ok') {
      const files = buildSources(c.card, { collectedAt, format: c.format, title: c.title, pacingFeedback: pacing });
      entry.focusPrompt = buildFocusPrompt({ format: c.format, motion: c.card.debate?.motion, title: c.card.title });
      entry.sourcesDir = path.relative(outDir, dir).split(path.sep).join('/');
      entry.briefHash = sha256(JSON.stringify({ format: c.format, length: c.length, files, focusPrompt: entry.focusPrompt, glossary: buildGlossary([c.card], { collectedAt }) }));
      for (const [name, body] of Object.entries(files)) writes.push([path.join(dir, name), body]);
      writes.push([path.join(dir, 'focus_prompt.txt'), entry.focusPrompt]);
      writes.push([path.join(dir, 'corner.json'), `${JSON.stringify({ ...entry, card: c.card }, null, 2)}\n`]);
    } else {
      entry.briefHash = null;
      // 이번에 보류된 코너에 지난 브리프가 남아 있으면 옛 소스로 만들지 않게 치운다
      for (const name of [...SOURCE_FILES, 'focus_prompt.txt', 'corner.json']) stale.push(path.join(dir, name));
    }
    out.push(entry);
  }
  const glossary = buildGlossary([...(kept ? kept.base.map((x) => x.card) : []), ...corners.filter((c) => c.card).map((c) => c.card)], { collectedAt: kept ? kept.prev.collectedAt ?? collectedAt : collectedAt });
  const brief = { schema: 'synkbrief-radio-brief/v1', episodeId, collectedAt: kept ? kept.prev.collectedAt ?? collectedAt : collectedAt, corners: out, held: out.filter((c) => c.gate.status !== 'ok').map((c) => ({ index: c.index, reasons: c.gate.reasons })) };
  writes.push([path.join(outDir, 'glossary.json'), `${JSON.stringify(glossary, null, 2)}\n`], [path.join(outDir, 'brief.json'), `${JSON.stringify(brief, null, 2)}\n`]);
  for (const [file, body] of writes) writeFileAtomic(file, body);
  for (const file of stale) fs.rmSync(file, { force: true });
  return brief;
}
