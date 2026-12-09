// SYNK Filter 중복 병합과 1차 탈락 (WaveC v0.6 2.2절)
// dedupe(items, { seen, profile, prevDecisions, now, today }) → { keep, drops, clusters, penalties }
// - itemId 정렬 뒤 처리해 입력 순서와 상관없이 같은 결과
// - 같은 주소(dup_url), 같은 소식(완전 연결: 제목 3-gram 자카드 ≥ 0.55 또는 ledeSimHash 해밍 ≤ 6 또는 세션 lede 자카드 ≥ 0.60,
//   48시간 이내, rescuedPairs 제외), 전날 노출 고리(seen_before), 광고 · 저품질 닫힌 규칙표
// - 대표: ⓪a 오늘 피드백 → ⓪b 오늘 메인 → ① 본문 → ② 원 출처 → ③ 먼저 낸 것 → ④ 작은 itemId
// - drops에도 scoreTerms · stats · ledeSimHash · cardPreview를 보존한다(원문 문장 0바이트).
// 순수 함수. DOM · Node 의존 없음.

import { gramsOf, jaccard, hamming, simHash64, normText, toScoreTerms, buildCardPreview, PROMO_VOCAB, PASTE_TITLE } from './extract.mjs';
import { dayDiff, dayKeyOf } from './budget.mjs';

export const DEDUPE = Object.freeze({ TITLE_JACCARD: 0.55, LEDE_HAMMING: 6, LEDE_JACCARD: 0.60, WINDOW_MS: 48 * 3600 * 1000, SEEN_HAMMING: 3, SEEN_DAYS: 14, SOFT_EACH: 0.15, SOFT_CAP: 0.30, PAIR_BUMP_CAP: 0.85 });

export const WIRE_DOMAINS = Object.freeze(['newswire.co.kr', 'prnewswire.com', 'businesswire.com', 'globenewswire.com', 'accesswire.com', 'einpresswire.com', 'prweb.com']);
export const AFFILIATE_HOSTS = Object.freeze(['link.coupang.com', 'coupa.ng', 'amzn.to', 'click.linksynergy.com', 'shopping.naver.com/affiliate', 'adcr.naver.com', 's.click.aliexpress.com', 'go.skimresources.com']);
const CLICKBAIT = ['충격', '경악', '소름', '역대급', '난리 난', '난리난', '모르면 손해', '이것만 알면', '의 정체', '결국 터졌다', '실화냐', '대박'];

/** 제목 끝 「 - 매체」 꼬리가 그 글의 실제 매체명 · 호스트와 맞는가(「구독료 비교 - 한국일보」처럼 비교 대상이 매체여도 그 글의 매체가 아니면 남긴다) */
function isSourceTail(tail, src) {
  const t = tail.trim(), site = normText(src?.siteName).trim(), flat = (s) => s.replace(/\s+/g, '');
  if (site && (flat(site) === flat(t) || site.startsWith(`${t} `) || t.startsWith(`${site} `))) return true;
  const host = hostOf(src?.url), dom = flat(t);
  return dom.length > 1 && !!host && (host === dom || host.endsWith(`.${dom}`) || dom === `www.${host}` || host.split('.').includes(dom));
}
/** 제목 정규화: NFKC, [단독] [속보] (종합), 그 글의 매체명 꼬리, 이모지, 문장부호 떼기. src: 매체명을 볼 항목 { siteName, url } */
export function cleanTitle(title, src = null) {
  return normText(title)
    .replace(/\[(?:단독|속보|종합|포토|영상|르포|인터뷰)[^\]]*\]|\((?:종합|상보|1보|2보)[^)]*\)/g, ' ')
    .replace(/\s[-|–]\s([^-|–]{1,20})$/, (m, tail) => (isSourceTail(tail, src) ? ' ' : m))
    .replace(/[\p{Extended_Pictographic}️]/gu, '')
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
/** 원문을 옮기지 않은 고정 표시 제목(「붙여 넣은 글」)인가. 이런 글끼리는 제목이 같아도 같은 글이 아니다 */
const isPasteTitle = (title, src) => !!src && src.thirdParty === true && title === PASTE_TITLE;
/** 본 소식 고리 · 새로움에 쓰는 해시. 고정 표시 제목이면 글 전체 해시(ledeSimHash)를 쓴다 */
export const titleHash = (title, src = null) => (isPasteTitle(title, src) ? (src.scoreTerms ?? src.features)?.ledeSimHash ?? null : simHash64(cleanTitle(title, src)));
/** 제목 3-gram 자카드. a · b는 제목 글 또는 항목. cache는 부르는 쪽이 한 번 쓰고 버리는 Map(모듈에 제목을 남기지 않는다) */
export function titleSim(a, b, cache = new Map()) {
  const grams = (x) => {
    if (!cache.has(x)) cache.set(x, isPasteTitle(x?.title, x) ? [] : gramsOf(typeof x === 'string' ? cleanTitle(x) : cleanTitle(x?.title, x), 3));
    return cache.get(x);
  };
  return jaccard(grams(a), grams(b));
}

const pairKeyOf = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const timeOf = (it) => (it.publishedAt ? Date.parse(it.publishedAt) : NaN);
const st = (it) => it.scoreTerms || toScoreTerms(it.features);
const bodyRead = (it) => it.fetchState !== 'meta_only' && (st(it).stats?.chars || 0) > 0;
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };
const pathOf = (url) => { try { return new URL(url).pathname; } catch { return ''; } };
/** 제휴 주소 판정: 호스트는 같은 도메인이거나 그 하위 도메인일 때만(이름 경계), 경로가 붙은 항목은 경로 앞머리까지 본다. */
export function isAffiliateUrl(url) {
  const host = hostOf(url);
  if (!host) return false;
  const path = pathOf(url);
  return AFFILIATE_HOSTS.some((entry) => {
    const i = entry.indexOf('/');
    const ah = i < 0 ? entry : entry.slice(0, i);
    const ap = i < 0 ? '' : entry.slice(i);
    if (!(host === ah || host.endsWith(`.${ah}`))) return false;
    return !ap || path === ap || path.startsWith(`${ap}/`);
  });
}

function repRank(it, prev, today) {
  const p = prev?.[it.itemId];
  const fb = p && p.dayKey === today && (p.pinnedByUser || p.userAction === 'user_discard' || p.userAction === 'useful') ? 0 : 1;
  const wm = p && p.dayKey === today && p.wasMainToday ? 0 : 1;
  return [fb, wm, bodyRead(it) ? 0 : 1, it.isPortal ? 1 : 0, Number.isFinite(timeOf(it)) ? timeOf(it) : Number.MAX_SAFE_INTEGER, it.itemId];
}
function cmpRank(a, b) {
  for (let i = 0; i < a.length; i += 1) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; }
  return 0;
}

function similarPair(a, b, { rescued, bumps, grams }) {
  if (rescued.has(pairKeyOf(a.itemId, b.itemId))) return false;
  const ta = timeOf(a), tb = timeOf(b);
  const ea = Number.isFinite(ta) ? ta : a.enteredAt, eb = Number.isFinite(tb) ? tb : b.enteredAt;
  if (Number.isFinite(ea) && Number.isFinite(eb) && Math.abs(ea - eb) > DEDUPE.WINDOW_MS) return false;
  const bump = bumps?.[pairKeyOf(a.sourceKey || '-', b.sourceKey || '-')] || 0;
  const th = Math.min(DEDUPE.PAIR_BUMP_CAP, DEDUPE.TITLE_JACCARD + bump);
  const ha = st(a).ledeSimHash, hb = st(b).ledeSimHash;
  // 제목이 고정 문구인 짧은 붙여 넣기끼리는 글 전체 해시로만 가린다(같은 인사말로 시작하는 다른 글을 합치지 않게)
  if (a.kind === 'text' && b.kind === 'text' && ha && hb && !bodyRead(a) && !bodyRead(b)) return hamming(ha, hb) <= DEDUPE.LEDE_HAMMING;
  if (titleSim(a, b, grams) >= th) return true;
  if (ha && hb && hamming(ha, hb) <= DEDUPE.LEDE_HAMMING) return true;
  if (a.lede && b.lede && jaccard(gramsOf(a.lede), gramsOf(b.lede)) >= Math.min(DEDUPE.PAIR_BUMP_CAP, DEDUPE.LEDE_JACCARD + bump)) return true;
  return false;
}

/** 광고 · 저품질 규칙 판정 → { hard: [ruleId], lq: [ruleId], soft: [ruleId] } */
export function promoRules(it, { exceptions = [] } = {}) {
  const s = st(it);
  const stats = s.stats || {};
  const title = String(it.title || '');
  const url = String(it.url || '');
  const host = hostOf(url);
  const hits = [];
  if (WIRE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`)) || /\/press-?release\//i.test(url)) hits.push('PR_WIRE');
  if (stats.promoFlags && (stats.promoFlags.inTitle || stats.promoFlags.inLead || stats.promoFlags.inTail)) hits.push('PR_DISCLOSURE');
  if (isAffiliateUrl(url) || /[?&](aff_id|affiliate|aff)=/i.test(url)) hits.push('PR_AFFILIATE');
  const termSet = new Set((s.terms || []).map((t) => t.term));
  const promoHits = PROMO_VOCAB.filter((w) => termSet.has(w) || title.includes(w)).length;
  const soft = [];
  if (promoHits >= 2) soft.push('PR_PROMO_VOCAB');
  const lq = [];
  const noBody = it.kind === 'youtube' || it.fetchState === 'meta_only' || stats.nosnippet === true;
  if (CLICKBAIT.some((w) => title.includes(w))) lq.push('LQ_CLICKBAIT');
  if (/[?？]\s*$/.test(title) && !/\d/.test(title) && !/[A-Z][a-z]+|「|"/.test(title)) lq.push('LQ_TEASER');
  if (!noBody) {
    const hasNumber = /\d/.test(title) || (s.terms || []).some((t) => /^\d/.test(t.term)) || !!s.signals?.dateHit;
    if (((stats.chars || 0) < 300 && title.length > 40) || (!hasNumber && !s.signals?.has3Entities)) lq.push('LQ_THIN');
    if (typeof stats.uniq3Ratio === 'number' && stats.uniq3Ratio < 0.35) lq.push('LQ_REPEAT');
    if ((stats.fillerPer1k || 0) >= 4) lq.push('LQ_AI_FILLER');
    if (it.kind !== 'text' && !stats.hasByline && !stats.hasDate && !stats.citations) lq.push('LQ_NO_SOURCE');
  }
  const exc = new Set(exceptions.filter((e) => e.sourceKey === it.sourceKey).map((e) => e.ruleId));
  const hard = [];
  for (const r of hits) (exc.has(r) ? soft : hard).push(r);
  // 출처 예외로 풀린 규칙만 soft로 빼고, 남은 저품질 규칙은 같은 기준으로 다시 본다.
  // 낚시성 · 내용 없는 글: 둘 이상, 또는 LQ_THIN + LQ_NO_SOURCE일 때만 탈락. LQ_NO_SOURCE 혼자는 soft
  const dropsBy = (rules) => rules.filter((r) => r !== 'LQ_NO_SOURCE').length >= 2 || (rules.includes('LQ_THIN') && rules.includes('LQ_NO_SOURCE'));
  const excused = lq.filter((r) => exc.has(r));
  const rest = lq.filter((r) => !exc.has(r));
  if (excused.length && dropsBy(lq)) soft.push(...excused);
  const lqDrop = dropsBy(rest);
  let lqHard = [];
  if (lqDrop) lqHard = rest;
  else if (rest.includes('LQ_NO_SOURCE') && rest.length === 1) soft.push('LQ_NO_SOURCE');
  return { hard, lq: lqHard, soft };
}

function dropOf(it, decision, reasonCode, extra = {}) {
  const s = st(it);
  return {
    itemId: it.itemId, decision, reasonCode, ruleIds: extra.ruleIds || [], clusterRef: extra.clusterRef || null, n: extra.n ?? null,
    scoreTerms: s, stats: s.stats, ledeSimHash: s.ledeSimHash, cardPreview: it.cardPreview || buildCardPreview(it), item: it,
  };
}

/**
 * dedupe(items, { seen, profile, prevDecisions, now, today })
 * seen: [{ hash, dayKey }] (14일 고리, 이전 날 메인 · 확인 항목의 제목 SimHash)
 * profile: { ruleExceptions, rescuedPairs, pairBumps }
 * prevDecisions: { [itemId]: { dayKey, pinnedByUser, wasMainToday, userAction } }
 */
export function dedupe(items, { seen = [], profile = {}, prevDecisions = {}, now = Date.now(), today = dayKeyOf(now) } = {}) {
  const list = [...items].sort((a, b) => (a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0));
  const drops = [];
  const dropped = new Set();
  const clusters = [];
  const penalties = {};
  const rescued = new Set((profile.rescuedPairs || []).filter((p) => !p.until || p.until > now).map((p) => p.pairKey));
  const bumps = profile.pairBumps || {};
  const pinned = (it) => { const p = prevDecisions[it.itemId]; return !!(p && p.dayKey === today && p.pinnedByUser); };

  // 1. 같은 주소
  // 열쇠(dedupeKey · canonicalKey)를 하나라도 나누면 같은 묶음. 여러 묶음에 걸치면 합친다(union-find).
  const parent = new Map(list.map((it) => [it.itemId, it.itemId]));
  const find = (x) => { let r = x; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(x) !== r) { const n = parent.get(x); parent.set(x, r); x = n; } return r; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) { if (ra < rb) parent.set(rb, ra); else parent.set(ra, rb); } };
  const byKey = new Map();
  for (const it of list) {
    for (const k of [it.dedupeKey, it.canonicalKey].filter(Boolean)) {
      if (byKey.has(k)) union(byKey.get(k), it.itemId); else byKey.set(k, it.itemId);
    }
  }
  const urlGroups = new Map();
  for (const it of list) { const g = find(it.itemId); if (!urlGroups.has(g)) urlGroups.set(g, []); urlGroups.get(g).push(it); }
  for (const members of urlGroups.values()) {
    if (members.length < 2) continue;
    members.sort((a, b) => cmpRank(repRank(a, prevDecisions, today), repRank(b, prevDecisions, today)));
    for (const m of members.slice(1)) { if (pinned(m)) continue; drops.push(dropOf(m, 'duplicate', 'dup_url', { clusterRef: members[0].itemId })); dropped.add(m.itemId); }
  }

  // 2. 같은 소식: 진짜 완전 연결
  const alive = list.filter((it) => !dropped.has(it.itemId));
  const groups = [];
  const grams = new Map();
  for (const it of alive) {
    let placed = false;
    for (const g of groups) {
      if (g.every((m) => similarPair(it, m, { rescued, bumps, grams }))) { g.push(it); placed = true; break; }
    }
    if (!placed) groups.push([it]);
  }
  for (const g of groups) {
    if (g.length < 2) continue;
    g.sort((a, b) => cmpRank(repRank(a, prevDecisions, today), repRank(b, prevDecisions, today)));
    const rep = g[0];
    clusters.push({ clusterId: rep.itemId, members: g.map((m) => m.itemId) });
    for (const m of g.slice(1)) { if (pinned(m)) continue; drops.push(dropOf(m, 'duplicate', 'dup_title', { clusterRef: rep.itemId, n: g.length })); dropped.add(m.itemId); }
  }

  // 3. 이미 본 소식 (이전 날짜 고리만, 당일 항목끼리는 적용하지 않는다)
  const ring = (seen || []).filter((s) => s && s.hash && s.dayKey < today && dayDiff(today, s.dayKey) <= DEDUPE.SEEN_DAYS);
  for (const it of list) {
    if (dropped.has(it.itemId) || pinned(it)) continue;
    if (it.dayKey && it.dayKey < today) continue;
    const h = titleHash(it.title, it);
    if (!h) continue;
    const hit = ring.filter((s) => hamming(h, s.hash) <= DEDUPE.SEEN_HAMMING).sort((a, b) => (a.dayKey > b.dayKey ? -1 : 1))[0];
    if (hit) { drops.push(dropOf(it, 'duplicate', 'seen_before', { n: dayDiff(today, hit.dayKey) })); dropped.add(it.itemId); }
  }

  // 4. 광고 · 낚시성 · 내용 없는 글
  for (const it of list) {
    if (dropped.has(it.itemId) || pinned(it)) continue;
    const r = promoRules(it, { exceptions: profile.ruleExceptions || [] });
    if (r.hard.length) {
      const first = r.hard[0];
      const reasonCode = first === 'PR_WIRE' ? 'promo_wire' : first === 'PR_AFFILIATE' ? 'promo_affiliate' : 'promo_disclosure';
      drops.push(dropOf(it, 'promo_lowq', reasonCode, { ruleIds: r.hard })); dropped.add(it.itemId); continue;
    }
    if (r.lq.length) {
      const reasonCode = r.lq.includes('LQ_CLICKBAIT') || r.lq.includes('LQ_TEASER') ? 'lowq_clickbait' : 'lowq_thin';
      drops.push(dropOf(it, 'promo_lowq', reasonCode, { ruleIds: r.lq })); dropped.add(it.itemId); continue;
    }
    if (r.soft.length) penalties[it.itemId] = { soft: Math.min(DEDUPE.SOFT_CAP, DEDUPE.SOFT_EACH * r.soft.length), ruleIds: r.soft };
  }

  const keep = list.filter((it) => !dropped.has(it.itemId));
  drops.sort((a, b) => (a.itemId < b.itemId ? -1 : 1));
  return { keep, drops, clusters, penalties };
}
