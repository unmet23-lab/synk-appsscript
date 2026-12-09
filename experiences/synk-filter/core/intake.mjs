// SYNK Filter 입력 나누기와 정규화 (WaveC v0.6 2.1절 intake.mjs)
// - 주소마다 항목 하나, 주소 바로 윗줄(120자 이하)은 titleHint, 주소 없는 글 덩이는 80자 이상만 text 항목
// - fetchUrl(읽기용)과 dedupeKey(중복용) 분리, 유튜브는 yt:<영상 ID>
// - sourceKey: 일반 eTLD+1, 네이버 · 다음 포털은 경로의 언론사 ID(없으면 호스트명), 유튜브 ytch:<채널명>, text는 null
// - 목표와 항목은 저장 전 synk-pii-rules로 가리고, 신원 번호가 나오면 sensitive_raw로 올린다.
// - 붙여 넣은 text는 「내가 직접 쓴 메모」를 고르지 않으면 thirdParty: true
// - 한 번 50항목, 하루(세션) 100항목, 글 덩이 20,000자, 주소 2,048자
// DOM · Node 의존 없음. 시각 now와 난수 rng를 인자로 받는다.

import { maskFilterText, sha256Hex } from '../vendor/synk-pii-rules.mjs';
import { guardUrl, normalizeFetchUrl, registrableDomain, maskBlockedUrl, hasIdNumberInUrl } from './url-guard.mjs';
import { extractFeatures, toScoreTerms, buildCardPreview } from './extract.mjs';
import { dayKeyOf } from './budget.mjs';

export const INTAKE_LIMITS = Object.freeze({ perDrop: 50, perDay: 100, chars: 20000, urlChars: 2048, titleHint: 120, textMin: 80, goals: 3, goalText: [2, 40], keywords: 8, keyword: 20, excludeTerms: 8 });
export const SENSITIVITIES = Object.freeze(['daily_taste', 'work_strength', 'sensitive_derived', 'sensitive_raw']);
/** 더 민감한 등급(모르는 값은 daily_taste로 본다) */
const stricter = (a, b) => SENSITIVITIES[Math.max(0, SENSITIVITIES.indexOf(a), SENSITIVITIES.indexOf(b))];

const URL_RE = /(?:https?|ftp|file|javascript|data|blob|chrome|intent|about):[^\s<>"'「」]+/gi;
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'music.youtube.com']);

/** it_ + 16진수 12자리 */
export function newItemId(rng = Math.random) {
  let s = '';
  for (let i = 0; i < 12; i += 1) s += Math.floor(rng() * 16).toString(16);
  return `it_${s}`;
}

export function youtubeId(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!YT_HOSTS.has(host)) return null;
  if (host === 'youtu.be') return u.pathname.split('/')[1] || null;
  if (u.pathname === '/watch') return u.searchParams.get('v');
  const m = /^\/(?:shorts|embed|live)\/([^/?#]+)/.exec(u.pathname);
  return m ? m[1] : null;
}

/** 중복 판정용 열쇠: 정규화 + www. · m. 떼기 + AMP 꼴 정리, 유튜브는 yt:<ID> */
export function dedupeKeyOf(fetchUrl) {
  const yt = youtubeId(fetchUrl);
  if (yt) return `yt:${yt}`;
  let u;
  try { u = new URL(fetchUrl); } catch { return String(fetchUrl); }
  let host = u.hostname.toLowerCase().replace(/^(?:www|m|amp|mobile)\./, '');
  let path = u.pathname.replace(/\/amp(?=\/|$)/, '').replace(/\.amp(?=\.html?$|$)/, '').replace(/\/+$/, '') || '/';
  u.searchParams.delete('amp'); u.searchParams.delete('outputType');
  const q = [...u.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${host}${path}${q ? `?${q}` : ''}`;
}

export function isPortalHost(host) {
  const h = String(host || '').toLowerCase();
  return /(^|\.)(news\.naver\.com|naver\.me)$/.test(h) || /(^|\.)(v\.daum\.net|news\.daum\.net)$/.test(h);
}

/** 출처 열쇠 */
export function sourceKeyOf({ url = null, kind = 'url', author = null } = {}) {
  if (kind === 'text' || !url) return null;
  if (kind === 'youtube') {
    const a = String(author ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    return a ? `ytch:${a}` : null;
  }
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (/(^|\.)news\.naver\.com$/.test(host)) {
    const m = /\/(?:article|mnews\/article)\/(\d{3})\//.exec(u.pathname) || [null, u.searchParams.get('oid')];
    return m[1] ? `naver:${m[1]}` : host;
  }
  if (/(^|\.)daum\.net$/.test(host)) {
    const m = /\/v\/[^/]*?(?:press|cp)=?([a-z0-9]+)/i.exec(u.pathname + u.search);
    return m ? `daum:${m[1]}` : host;
  }
  return registrableDomain(host);
}

/** 목표 판본: 정규화된 (text, sorted(keywords), sorted(excludeTerms))의 SHA-256 앞 12자 */
export function goalVersionOf({ text = '', keywords = [], excludeTerms = [] } = {}) {
  const n = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const body = JSON.stringify([n(text), [...keywords].map(n).filter(Boolean).sort(), [...excludeTerms].map(n).filter(Boolean).sort()]);
  return sha256Hex(body).slice(0, 12);
}

const cleanList = (list, max, each) => [...new Set((Array.isArray(list) ? list : String(list ?? '').split(/[,，\n]/)).map((x) => String(x ?? '').trim()).filter(Boolean))].slice(0, max).map((x) => x.slice(0, each));

/**
 * normalizeGoal(input, { now, index }) → { goal } | { error: 'VALUE' }
 * input: { goalId?, text, keywords, excludeTerms, sensitive?: boolean, thirdParty?: boolean, sensitivity? }
 */
export function normalizeGoal(input = {}, { now = Date.now(), index = 0 } = {}) {
  const rawText = String(input.text ?? '').replace(/\s+/g, ' ').trim();
  const masked = maskFilterText(rawText);
  const kwRaw = cleanList(input.keywords, INTAKE_LIMITS.keywords, INTAKE_LIMITS.keyword);
  const exRaw = cleanList(input.excludeTerms, INTAKE_LIMITS.excludeTerms, INTAKE_LIMITS.keyword);
  let sensitive = masked.hasIdNumber;
  const maskList = (list) => list.map((k) => { const r = maskFilterText(k); if (r.hasIdNumber) sensitive = true; return r.text; });
  const text = masked.text;
  if (text.length < INTAKE_LIMITS.goalText[0] || text.length > INTAKE_LIMITS.goalText[1]) return { error: 'VALUE' };
  const keywords = maskList(kwRaw), excludeTerms = maskList(exRaw);
  // 신원 번호 > 명시적 민감 표시 > 기존 등급
  const sensitivity = stricter(input.sensitivity, sensitive ? 'sensitive_raw' : input.sensitive === true ? 'sensitive_derived' : 'daily_taste');
  const goalId = /^g[1-3]$/.test(input.goalId) ? input.goalId : `g${index + 1}`;
  return { goal: Object.freeze({ goalId, text, keywords, excludeTerms, sensitivity, sensitive: sensitivity.startsWith('sensitive_'), thirdParty: input.thirdParty === true, goalVersion: goalVersionOf({ text, keywords, excludeTerms }), updatedAt: new Date(now).toISOString() }) };
}

const goalBody = (g) => JSON.stringify([g.text, g.keywords || [], g.excludeTerms || [], g.sensitivity, g.thirdParty === true]);
/**
 * 목표 목록 정리. 4개 이상이면 TOO_MANY_GOALS, 0개면 NO_GOALS
 * prev: 이전 목표 배열. 넘겼을 때만 내용을 대조해 그대로인 목표의 예전 updatedAt을 지키고, 없으면 새 updatedAt을 준다.
 */
export function normalizeGoals(list, { now = Date.now(), prev = null } = {}) {
  const raw = (Array.isArray(list) ? list : []).filter((g) => String(g?.text ?? '').trim());
  if (raw.length > INTAKE_LIMITS.goals) return { error: 'TOO_MANY_GOALS', goals: [] };
  if (!raw.length) return { error: 'NO_GOALS', goals: [] };
  // 이미 가진 goalId(g1~g3, 겹치지 않는 것)는 그대로 두고, 없는 목표만 빈 칸을 앞에서부터 채운다.
  const ids = new Array(raw.length).fill(null);
  const used = new Set();
  raw.forEach((g, i) => { const id = g?.goalId; if (/^g[1-3]$/.test(id) && !used.has(id)) { ids[i] = id; used.add(id); } });
  const free = ['g1', 'g2', 'g3'].filter((id) => !used.has(id));
  for (let i = 0; i < raw.length; i += 1) if (!ids[i]) ids[i] = free.shift();
  const goals = [];
  for (let i = 0; i < raw.length; i += 1) {
    const r = normalizeGoal({ ...raw[i], goalId: ids[i] }, { now, index: i });
    if (r.error) return { error: r.error, goals: [] };
    const old = (Array.isArray(prev) ? prev : []).find((g) => g?.goalId === ids[i] && g.updatedAt && g.goalVersion === r.goal.goalVersion && goalBody(g) === goalBody(r.goal));
    goals.push(old ? Object.freeze({ ...r.goal, updatedAt: old.updatedAt }) : r.goal);
  }
  return { goals };
}

/** 막은 주소의 가린 열쇠: 평문 호스트 · 경로 · 질의 없이 같은 주소끼리만 같은 값 */
export const blockedKeyOf = (raw) => `blocked:${sha256Hex(String(raw ?? '')).slice(0, 16)}`;
/** 막은 항목의 주소 칸: 보이는 주소는 가린 꼴, 읽기 주소 없음, 중복 · 출처 열쇠는 해시 */
function blockedUrlFields(raw, reasonCode) {
  const masked = maskBlockedUrl(raw);
  const key = blockedKeyOf(raw);
  return { url: masked, displayUrl: masked, fetchUrl: null, canonicalUrl: null, canonicalKey: undefined, dedupeKey: key, sourceKey: key, isPortal: false, urlVerdict: 'block', fetchState: 'blocked', reasonCode };
}
const stripUndef = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o; };

/** 줄 끝 문장부호 떼기. 닫는 괄호는 주소 안에 짝이 되는 여는 괄호가 있으면 남긴다(위키백과 Foo_(bar) 등). */
export function trimUrlTail(url) {
  let s = String(url);
  for (;;) {
    const last = s[s.length - 1];
    if (last === '.' || last === ',') { s = s.slice(0, -1); continue; }
    if (last === ')' || last === ']') {
      const open = last === ')' ? '(' : '[';
      const opens = s.split(open).length - 1, closes = s.split(last).length - 1;
      if (opens >= closes) break;
      s = s.slice(0, -1); continue;
    }
    break;
  }
  return s;
}

function urlItem(rawUrl, { titleHint, now, rng, dayKey }) {
  const g = guardUrl(rawUrl, { upgradeHttp: true });
  const base = { itemId: newItemId(rng), dayKey, enteredAt: now, kind: 'url', canonicalUrl: null, siteName: '', title: '', publishedAt: null, sensitivity: 'daily_taste', thirdParty: false, titleHint: null };
  if (titleHint) {
    const h = maskFilterText(titleHint);
    base.titleHint = h.text.slice(0, INTAKE_LIMITS.titleHint);
    if (h.hasIdNumber) base.sensitivity = 'sensitive_raw';
  }
  // 신원 번호가 주소나 바로 윗줄에 있으면(sensitive_raw) 읽으러 나가지 않고 입력 단계에서 막음으로 분류한다.
  let urlText = String(rawUrl);
  try { urlText = `${urlText} ${decodeURIComponent(urlText)}`; } catch { /* 깨진 퍼센트 꼴은 원문만 본다 */ }
  if (maskFilterText(urlText).hasIdNumber || (g.reasonCode === 'url_pii_or_token' && hasIdNumberInUrl(rawUrl))) base.sensitivity = 'sensitive_raw';
  if (!g.ok || base.sensitivity === 'sensitive_raw') return stripUndef({ ...base, ...blockedUrlFields(rawUrl, g.ok ? 'url_pii_or_token' : g.reasonCode) });
  const fetchUrl = normalizeFetchUrl(new URL(g.url));
  const yt = youtubeId(fetchUrl);
  return {
    ...base,
    kind: yt ? 'youtube' : 'url',
    url: fetchUrl,
    displayUrl: fetchUrl,
    fetchUrl,
    dedupeKey: dedupeKeyOf(fetchUrl),
    sourceKey: yt ? null : sourceKeyOf({ url: fetchUrl, kind: 'url' }),
    isPortal: isPortalHost(new URL(fetchUrl).hostname),
    urlVerdict: g.verdict,
    fetchState: 'pending',
    reasonCode: null,
  };
}

/** 붙여 넣은 글 항목. 본문은 가린 뒤 바로 특징만 뽑고 버린다(pastedText는 이 함수 밖으로 나가지 않는다). */
export function textItem(block, { mine = false, now = Date.now(), rng = Math.random, dayKey = dayKeyOf(now) } = {}) {
  const raw = String(block ?? '').slice(0, INTAKE_LIMITS.chars);
  const masked = maskFilterText(raw);
  const thirdParty = mine !== true;
  const x = extractFeatures({ text: masked.text, kind: 'text', thirdParty, now });
  const item = {
    itemId: newItemId(rng), dayKey, enteredAt: now, kind: 'text', url: null, displayUrl: null, fetchUrl: null, dedupeKey: null, canonicalUrl: null, sourceKey: null,
    siteName: '', title: x.title, titleHint: null, publishedAt: null, urlVerdict: 'safe', fetchState: 'not_needed', reasonCode: null,
    sensitivity: masked.hasIdNumber || x.sensitivity === 'sensitive_raw' ? 'sensitive_raw' : 'daily_taste',
    thirdParty, lede: x.lede, features: x.features,
  };
  item.scoreTerms = toScoreTerms(item.features);
  item.cardPreview = buildCardPreview(item);
  return item;
}

/**
 * splitInput(raw, { mine, now, rng, todayCount }) → { items, errors, accepted, droppedCount }
 * errors: 'TOO_MANY_ITEMS' | 'DAILY_LIMIT' | 'VALUE'(2,048자 넘는 주소)
 */
export function splitInput(raw, { mine = false, now = Date.now(), rng = Math.random, todayCount = 0 } = {}) {
  const errors = new Set();
  let text = String(raw ?? '').replace(/\r\n?/g, '\n');
  if (text.length > INTAKE_LIMITS.chars) { text = text.slice(0, INTAKE_LIMITS.chars); errors.add('VALUE'); }
  const dayKey = dayKeyOf(now);
  const lines = text.split('\n');
  const pieces = [];
  let block = [];
  const flush = () => {
    const b = block.join('\n').trim();
    if (b.replace(/\s+/g, '').length >= INTAKE_LIMITS.textMin || b.length >= INTAKE_LIMITS.textMin) pieces.push({ type: 'text', body: b });
    block = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const urls = [...line.matchAll(URL_RE)].map((m) => trimUrlTail(m[0]));
    if (!urls.length) { block.push(line); continue; }
    // 주소 바로 윗줄(120자 이하, 주소 없음)은 titleHint
    let hint = null;
    const prev = block.length ? block[block.length - 1].trim() : '';
    if (prev && prev.length <= INTAKE_LIMITS.titleHint) { hint = prev; block.pop(); }
    const rest = line.replace(URL_RE, ' ').trim();
    if (!hint && rest && rest.length <= INTAKE_LIMITS.titleHint) hint = rest;
    flush();
    for (const u of urls) pieces.push({ type: 'url', url: u, hint });
  }
  flush();
  const items = [];
  let dropped = 0;
  for (const p of pieces) {
    if (items.length >= INTAKE_LIMITS.perDrop) { errors.add('TOO_MANY_ITEMS'); dropped += 1; continue; }
    if (todayCount + items.length >= INTAKE_LIMITS.perDay) { errors.add('DAILY_LIMIT'); dropped += 1; continue; }
    if (p.type === 'url') {
      if (p.url.length > INTAKE_LIMITS.urlChars) { errors.add('VALUE'); dropped += 1; continue; }
      items.push(urlItem(p.url, { titleHint: p.hint, now, rng, dayKey }));
    } else {
      items.push(textItem(p.body, { mine, now, rng, dayKey }));
    }
  }
  return { items, errors: [...errors], accepted: items.length, droppedCount: dropped };
}

/**
 * 서버 메타 응답 한 건을 항목에 합친다. blocked면 마스킹 주소만, 읽기 실패면 unreadable.
 * result: { displayUrl, fetchState, urlVerdict, reasonCode, sensitivity, finalUrl, canonicalUrl, siteName, title, publishedAt, lede, features, errorCode }
 */
export function applyMetaResult(item, result) {
  const next = { ...item, sensitivity: stricter(item.sensitivity, result.sensitivity) };
  if (result.fetchState === 'blocked') {
    // 평문 호스트 · 경로 · 질의가 남지 않게 주소 칸과 열쇠를 모두 가린 값으로 덮는다.
    const raw = item.fetchUrl || item.url || result.displayUrl || '';
    const masked = blockedUrlFields(raw, result.reasonCode || 'redirect_blocked');
    if (result.displayUrl) masked.url = masked.displayUrl = maskBlockedUrl(result.displayUrl);
    const out = stripUndef({ ...next, ...masked, features: null, lede: '', scoreTerms: null, cardPreview: null });
    delete out.canonicalKey;
    return out;
  }
  if (result.fetchState === 'unreadable') {
    return { ...next, fetchState: 'unreadable', reasonCode: result.reasonCode || 'fetch_failed', urlVerdict: result.urlVerdict || next.urlVerdict, title: next.title || next.titleHint || '' };
  }
  const title = maskFilterText(result.title || '').text.slice(0, 160) || next.titleHint || '';
  const siteName = maskFilterText(result.siteName || '').text.slice(0, 40);
  Object.assign(next, {
    title, siteName, publishedAt: result.publishedAt || null, lede: result.lede || '', features: result.features || null,
    canonicalUrl: result.canonicalUrl || null, fetchState: result.fetchState === 'meta_only' ? 'meta_only' : 'ok', urlVerdict: result.urlVerdict || next.urlVerdict,
    reasonCode: null,
  });
  if (next.kind === 'youtube') next.sourceKey = sourceKeyOf({ url: next.url, kind: 'youtube', author: result.siteName });
  else if (result.finalUrl) {
    // 줄임 주소 · 넘겨주기를 거친 글은 실제 도착 주소의 출처로 묶는다.
    let fu = null;
    try { fu = new URL(result.finalUrl); } catch { fu = null; }
    if (fu && fu.protocol === 'https:') { const sk = sourceKeyOf({ url: fu.toString(), kind: 'url' }); if (sk) { next.sourceKey = sk; next.isPortal = isPortalHost(fu.hostname); } }
  }
  if (result.canonicalUrl) next.canonicalKey = dedupeKeyOf(result.canonicalUrl);
  next.scoreTerms = toScoreTerms(next.features);
  next.cardPreview = buildCardPreview(next);
  return next;
}
