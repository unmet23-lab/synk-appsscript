// 브리프 생성기 — 수집 서버 카드(v2 · v1) 정규화 · 토론 입력 게이트 · policy 발표일 경계 · 4종 충돌 소스 · 500자 맞춤 지시문 · glossary.json.
// 설계 정본: docs/마케팅/synkbrief_AI토론라디오_설계.md (v4) §2 · §3 · §4. 수집 서버(tools/수집서버)는 읽기만 한다.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { REPO_ROOT, sha256, readJson, writeFileAtomic } from './공용.mjs';
import { buildFactAnchors, extractOrgs } from './사실.mjs';

export const CARD_SCHEMA_PATH = path.join(REPO_ROOT, 'tools', '수집서버', '카드스키마.json');
export const FIT_VALUES = ['strong', 'some', 'weak'];
export const FOCUS_PROMPT_MAX = 500;
export const SOURCE_FILES = ['01_global_tech_facts.txt', '02_korea_policy_global_comparison.txt', '03_side_a_speed_deregulation.txt', '04_side_b_safety_sovereignty.txt'];

// 기본 4부 + 예비 5부(설계 §2 표)
export const DEFAULT_CORNERS = [
  { index: 1, role: 'briefing', title: '금주의 AI·오픈소스 브리핑', format: '심층 분석', length: '짧게' },
  { index: 2, role: 'industry', title: '산업 충격 빅매치 토론', format: '토론', length: '기본값' },
  { index: 3, role: 'policy', title: '한국 AI 정책 & 글로벌 비교 토론', format: '토론', length: '기본값' },
  { index: 4, role: 'reflection', title: 'AI 시대 고찰과 내일의 액션', format: '비평', length: '짧게' },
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

const cardScore = (c) => officialKeyFacts(c).length * 3 + (c.debate?.sideA || []).filter(hasUrl).length + (c.debate?.sideB || []).filter(hasUrl).length + splitPolicy(c).official.length * 2;

/** 예비 5부: 쓰지 않은 카드 가운데 토론 게이트를 통과한 fit=strong 차순위 후보. */
export function selectReserveCorner(cards, { usedTitles = [], format = '토론' } = {}) {
  const used = new Set(usedTitles);
  const candidates = cards.filter((c) => !used.has(c.title) && c.debate?.fit === 'strong' && evaluateCornerGate(c, { format }).status === 'ok');
  candidates.sort((a, b) => cardScore(b) - cardScore(a));
  return candidates[0] ? { ...RESERVE_CORNER, format, card: candidates[0], gate: { status: 'ok', reasons: [] } } : null;
}

/** 카드들을 기본 4부에 배정한다. 맞는 카드가 없는 코너는 held로 남긴다. */
export function assignCorners(cards) {
  const used = new Set();
  const pick = (corner) => {
    const pool = cards.filter((c) => !used.has(c.title) && c.debate?.motion);
    const passing = pool.filter((c) => evaluateCornerGate(c, corner).status === 'ok').sort((a, b) => cardScore(b) - cardScore(a));
    const card = passing[0] || null;
    if (card) used.add(card.title);
    const gate = card ? { status: 'ok', reasons: [] } : { status: 'held', reasons: pool.length ? [...new Set(pool.flatMap((c) => evaluateCornerGate(c, corner).reasons))] : ['no_candidate'] };
    return { ...corner, card, gate };
  };
  // 조건이 가장 까다로운 3부(정책) → 2부 → 1부 → 4부 순으로 고른다
  const byRole = {};
  for (const role of ['policy', 'industry', 'briefing', 'reflection']) byRole[role] = pick(DEFAULT_CORNERS.find((c) => c.role === role));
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

// ── 4종 충돌 소스 · 맞춤 지시문 · glossary ─────────────────────────────
const bullet = (x) => `- ${x.text}${x.date ? ` (발표일 ${x.date})` : ''}${x.url ? `\n  원문: ${x.url}` : ''}`;
const nation = { kr: '한국', us: '미국', cn: '중국', eu: 'EU', jp: '일본', other: '그 밖' };

export function buildSources(card, { collectedAt = null, communityOpinions = [], listenerOpinions = [] } = {}) {
  const d = card.debate || {};
  const { official, background } = splitPolicy(card, { collectedAt });
  const opinions = [...communityOpinions.map((t) => anonymizeOpinion(t, '커뮤니티 의견')), ...listenerOpinions.map((t) => anonymizeOpinion(t, '청취자 의견'))];
  const headline = `안건: ${d.motion || card.title}`;
  return {
    [SOURCE_FILES[0]]: [`# 글로벌 기술 · 오픈소스 공식 팩트`, headline, '', `주제: ${card.title}${card.officialUrl ? `\n공식 원문: ${card.officialUrl}` : ''}`, '',
      ...officialKeyFacts(card).map(bullet), '', ...(card.facts || []).filter((f) => f.value).map((f) => `- ${f.name}: ${f.value}${f.sourceUrl ? `\n  원문: ${f.sourceUrl}` : ''}`)].join('\n').trim() + '\n',
    [SOURCE_FILES[1]]: ['# 한국 정책 · 글로벌 비교', headline, '', '## 공식 정책 팩트(발표일 확인)', ...(official.length ? official.map((p) => `- ${nation[p.where] ? `${nation[p.where]}: ` : ''}${p.text} (발표일 ${p.date})\n  원문: ${p.url}`) : ['- (없음)']),
      '', `## 참고 배경(발표일 미확인 · 수집 기준일 ${collectedAt || '기록 없음'})`, ...(background.length ? background.map((p) => `- ${nation[p.where] ? `${nation[p.where]}: ` : ''}${p.text}\n  원문: ${p.url}`) : ['- (없음)'])].join('\n') + '\n',
    [SOURCE_FILES[2]]: ['# 입장 A: 속도전 · 과감한 도입 · 규제 완화 · 오픈소스 활용', headline, '', ...(d.sideA || []).filter(hasUrl).map(bullet),
      ...(opinions.length ? ['', '## 익명 의견', ...opinions] : [])].join('\n') + '\n',
    [SOURCE_FILES[3]]: ['# 입장 B: 신중론 · 안전망 · 빅테크 종속 경계 · 한국형 생태계 보호', headline, '', ...(d.sideB || []).filter(hasUrl).map(bullet)].join('\n') + '\n',
  };
}

/** Notebook 맞춤 지시문. UTF-16 코드 단위 500자 초과면 하드 오류(제출 중단). */
export function buildFocusPrompt({ format, motion, title }) {
  const subject = String(motion || title || '').trim();
  const common = '"패러다임의 전환", "양날의 검" 같은 추상어 대신 구체적 국가·법안·기업·오픈소스 이름과 원문 수치를 그대로 대며 말하세요. 수치·날짜·법안명은 소스에 적힌 그대로만 쓰고 지어내지 마세요. 특정 정당·정치인 비난은 하지 마세요. 영어 인사 없이 첫 마디부터 한국어로 시작하세요.';
  const text = format === '토론'
    ? `두 진행자는 찬반으로 갈라 토론하세요. 한 명은 03_side_a(속도전·규제 완화) 근거로, 다른 한 명은 04_side_b(안전망·빅테크 종속 경계) 근거로 맞서고 서로의 근거를 직접 반박하세요. 안건: ${subject}. 01·02 소스의 공식 팩트로 주장을 받치고 한국이 취할 전략을 미국·중국·EU·일본과 비교하세요. ${common}`
    : `두 진행자는 중립 진행으로 핵심을 정리하세요. 주제: ${subject}. 01·02 소스의 공식 팩트를 중심으로 일·교육·창작에 주는 의미와 시청자가 이번 주 해볼 행동을 짚으세요. ${common}`;
  if (text.length > FOCUS_PROMPT_MAX) {
    const error = new Error(`맞춤 지시문이 ${text.length}자로 500자(UTF-16) 상한을 넘었습니다 — 제출하지 않습니다.`);
    error.code = 'FOCUS_PROMPT_TOO_LONG';
    throw error;
  }
  return text;
}

/** 소스 파일에 실제로 실린 본문(주소 줄은 뺀다). 여기에 없는 수치는 사실 기준이 될 수 없다. */
export const sourceTexts = (files) => Object.values(files).map((body) => body.split('\n').filter((line) => !/^\s*(원문|공식 원문): /.test(line)).join('\n'));

/** glossary.json: 발음 변형 사전(자동 치환 허용)과 원문 사실 기준표(비교만)를 분리해 담는다. 기준표는 소스 파일에 실린 글에서만 뽑는다. */
export function buildGlossary(cards, { pronunciationMap = DEFAULT_PRONUNCIATION, collectedAt = null } = {}) {
  for (const [from, to] of Object.entries(pronunciationMap)) {
    if (/\d/.test(from) || /\d/.test(to)) throw new Error(`발음 사전에 숫자는 넣지 않습니다: ${from} → ${to}`);
  }
  return { schema: 'synkbrief-radio-glossary/v1', pronunciationMap, factAnchors: buildFactAnchors(cards.flatMap((card) => sourceTexts(buildSources(card, { collectedAt })))) };
}

/** 회차 브리프를 폴더에 쓴다: brief/corner_0N/(4종 소스 · focus_prompt.txt · corner.json), glossary.json, brief.json. */
export function writeEpisodeBrief(outDir, cards, { collectedAt = null, episodeId = path.basename(outDir), reserve = false } = {}) {
  const corners = assignCorners(cards);
  if (reserve) {
    const r = selectReserveCorner(cards, { usedTitles: corners.filter((c) => c.card).map((c) => c.card.title) });
    corners.push(r || { ...RESERVE_CORNER, card: null, gate: { status: 'held', reasons: ['no_reserve_candidate'] } });
  }
  // 모든 코너의 소스 · 지시문(500자 한도) · 용어집을 먼저 다 만들고 검사한 뒤에만 파일을 쓴다(중간에 멈춰 새것과 옛것이 섞이지 않게).
  const out = [], writes = [], stale = [];
  for (const c of corners) {
    const dir = path.join(outDir, 'brief', `corner_${String(c.index).padStart(2, '0')}`);
    const entry = { index: c.index, role: c.role, title: c.title, format: c.format, length: c.length, reserve: !!c.reserve, gate: c.gate, cardTitle: c.card?.title || null, motion: c.card?.debate?.motion || null };
    if (c.card && c.gate.status === 'ok') {
      const files = buildSources(c.card, { collectedAt });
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
  const glossary = buildGlossary(corners.filter((c) => c.card).map((c) => c.card), { collectedAt });
  const brief = { schema: 'synkbrief-radio-brief/v1', episodeId, collectedAt, corners: out, held: out.filter((c) => c.gate.status !== 'ok').map((c) => ({ index: c.index, reasons: c.gate.reasons })) };
  writes.push([path.join(outDir, 'glossary.json'), `${JSON.stringify(glossary, null, 2)}\n`], [path.join(outDir, 'brief.json'), `${JSON.stringify(brief, null, 2)}\n`]);
  for (const [file, body] of writes) writeFileAtomic(file, body);
  for (const file of stale) fs.rmSync(file, { force: true });
  return brief;
}
