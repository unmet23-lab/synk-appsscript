// SYNK Filter 단일 출구 (WaveC v0.6 0.1절 ②, 2.1절 링크 읽기 계약, 2.5절 다듬기)
// - 외부로 나가는 호출은 이 파일 한 곳에서만 한다(화면 다른 모듈은 fetch를 부르지 않는다).
// - 메타 읽기: 무쿠키 메타 호스트(credentials: 'omit', Bearer metaToken), 같은 호스트끼리 라운드 로빈 분산한 5건 소배치, 동시 배치 2개
// - FETCH_RATE_LIMIT_MINUTE: pending 유지, 15초 → 30초 백오프로 최대 2회 자동 재시도, 그래도 실패면 unreadable(rate_limited)
// - 전 배치 세대 펜스: 요청을 시작할 때의 (subjectId, wipeEpoch, dayKey)와 도착 때가 100% 같을 때만 반영
// - sensitive_raw · thirdParty: true는 외부 호출 0건(EGRESS_BLOCKED / SENSITIVE_BLOCKED)
// - PC 곁창(window.synkFilter 다리)이 있으면 web.read · ai.run으로 넘긴다.
// DOM 의존 없음. fetchImpl · sleep · now를 주입받는다.

import { ERROR_TO_REASON } from './copy.mjs';
import { canRefineCard } from './brief-script.mjs';
import { maskBlockedUrl, guardUrl, hasUrlText } from './url-guard.mjs';
import { hasPlainPii } from '../vendor/synk-pii-rules.mjs';
import { REPORT_CODES } from './storage.mjs';

export const EGRESS = Object.freeze({ BATCH: 5, CONCURRENT_BATCHES: 2, RETRY_DELAYS_SEC: Object.freeze([15, 30]), EARLY_MS: 20000, META_BASE: 'https://filter-meta.synk.im', API_BASE: 'https://synk.im' });

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
export const sameGeneration = (a, b) => !!a && !!b && a.subjectId === b.subjectId && a.wipeEpoch === b.wipeEpoch && a.dayKey === b.dayKey;

/** 같은 호스트끼리 라운드 로빈으로 흩어 5건 소배치를 만든다(한 배치 안에 같은 호스트가 몰리지 않게). */
export function planBatches(items, size = EGRESS.BATCH) {
  const byHost = new Map();
  for (const it of items) { const h = hostOf(it.fetchUrl || it.url); if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push(it); }
  const queues = [...byHost.values()];
  const order = [];
  for (let round = 0; order.length < items.length; round += 1) for (const q of queues) if (q[round]) order.push(q[round]);
  const batches = [];
  for (let i = 0; i < order.length; i += size) batches.push(order.slice(i, i + size));
  return batches;
}

/** 외부로 보내도 되는 항목인가(메타 읽기 대상: 공개 url · youtube, 민감 원문 · 민감 파생 · 제3자 아님) */
export const canFetchMeta = (it) => (it.kind === 'url' || it.kind === 'youtube') && it.fetchState === 'pending' && !!it.fetchUrl && it.sensitivity !== 'sensitive_raw' && it.sensitivity !== 'sensitive_derived' && it.thirdParty !== true;

/** 다듬기로 나가는 카드의 허용 칸 */
const REFINE_FIELDS = Object.freeze(['sid', 'kind', 'goalName', 'title', 'siteName', 'facts', 'sensitivity', 'thirdParty']);
/** 지표 한 건 화이트리스트: eventId(불투명 16진, 전화번호 꼴 불가) · eventCode(닫힌 목록) · numbers(사건별 허용 열쇠의 0~100만 숫자만). 글자는 브라우저 밖으로 나가지 않는다. */
const METRIC_ID_RE = /^(?:ev|mv)_(?!\d{9,15}$)[0-9a-f]{8,32}$/;
const SUMMARY_KEYS = Object.freeze(['totalItems', 'keptCards', 'read', 'kept', 'dropped', 'rescued', 'useful', 'discarded', 'cardsWithFeedback', 'digestSec', 'blocked', 'unreadable']);
const COUNT_KEYS = Object.freeze(['n', 'count']);
export function cleanMetric(ev) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return null;
  if (typeof ev.eventId !== 'string' || !METRIC_ID_RE.test(ev.eventId)) return null;
  if (typeof ev.eventCode !== 'string' || !REPORT_CODES.includes(ev.eventCode)) return null;
  const numbers = {};
  const src = ev.numbers && typeof ev.numbers === 'object' && !Array.isArray(ev.numbers) ? ev.numbers : {};
  for (const k of ev.eventCode === 'session_summary' ? SUMMARY_KEYS : COUNT_KEYS) { const v = src[k]; if (Object.hasOwn(src, k) && Number.isFinite(v) && v >= 0 && v <= 1e6) numbers[k] = v; }
  return { eventId: ev.eventId, eventCode: ev.eventCode, numbers };
}

/**
 * createEgress({ fetchImpl, sleep, now, getGeneration, metaBase, apiBase, bridge })
 * - getGeneration(): 지금의 { subjectId, wipeEpoch, dayKey }
 * - bridge: PC 곁창 window.synkFilter (없으면 웹)
 */
export function createEgress({ fetchImpl = globalThis.fetch?.bind(globalThis), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now(), getGeneration, metaBase = EGRESS.META_BASE, apiBase = EGRESS.API_BASE, bridge = null } = {}) {
  let metaToken = null;
  const calls = { meta: 0, token: 0, refine: 0, metrics: 0, blocked: 0, discarded: 0 };

  async function ensureToken() {
    if (metaToken && metaToken.expiresAt > now()) return metaToken.token;
    calls.token += 1;
    const res = await fetchImpl(`${metaBase}/filter/meta-token`, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    // 재발급 실패 때 만료된 토큰은 절대 되돌려 쓰지 않는다. 429는 RATE_LIMIT로 던져 백오프 재시도에 맡긴다.
    if (!res.ok) { metaToken = null; throw Object.assign(new Error('token'), { code: res.status === 429 ? 'FETCH_RATE_LIMIT_MINUTE' : 'FETCH_FAILED' }); }
    const j = await res.json().catch(() => ({}));
    const tok = j?.metaToken || j?.token; // 서버(meta-fetcher)는 metaToken으로 준다
    if (typeof tok !== 'string' || !tok) { metaToken = null; throw Object.assign(new Error('token'), { code: 'FETCH_FAILED' }); }
    metaToken = { token: tok, expiresAt: Date.parse(j.expiresAt) || now() + 3600000 };
    return metaToken.token;
  }

  /** startGen: 시작 세대. 토큰을 받은 뒤와 곁창 주소마다 다시 보고, 바뀌었으면 남은 전송을 멈춘다(호출자가 결과를 버린다). */
  async function postMeta(urls, startGen) {
    const stale = () => !sameGeneration(startGen, getGeneration());
    if (bridge?.web?.read) {
      const out = [];
      // 한 주소가 실패해도 배치 전체가 깨지지 않게 주소마다 따로 받는다.
      for (const url of urls) {
        if (stale()) break;
        try { const r = await bridge.web.read({ url }); out.push(r && typeof r === 'object' ? { ...r, url } : { url, fetchState: 'unreadable', reasonCode: 'fetch_failed', errorCode: 'FETCH_FAILED' }); }
        catch (e) { out.push({ url, ...(e?.code === 'FETCH_RATE_LIMIT_MINUTE' ? { errorCode: 'FETCH_RATE_LIMIT_MINUTE' } : { fetchState: 'unreadable', reasonCode: 'fetch_failed', errorCode: 'FETCH_FAILED' }) }); }
      }
      return { results: out };
    }
    const token = await ensureToken();
    if (stale()) return { results: [] };
    calls.meta += 1;
    const res = await fetchImpl(`${metaBase}/filter/meta`, {
      method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ urls }),
    });
    if (res.status === 429) {
      const retryAfterSec = Number(res.headers?.get?.('Retry-After')) || EGRESS.RETRY_DELAYS_SEC[0];
      return { results: urls.map((url) => ({ url, errorCode: 'FETCH_RATE_LIMIT_MINUTE', retryAfterSec })) };
    }
    if (!res.ok) return { results: urls.map((url) => ({ url, fetchState: 'unreadable', reasonCode: 'fetch_failed', errorCode: 'FETCH_FAILED' })) };
    return res.json();
  }

  /**
   * fetchMeta(items, { onResult, onDiscard }) — 결과가 도착할 때마다 onResult(itemId, result)를 부른다.
   * 세대가 바뀐 응답은 버리고 onDiscard(itemId)만 부른다.
   */
  async function fetchMeta(items, { onResult = () => {}, onDiscard = () => {} } = {}) {
    // 세대는 fetchMeta 시작 때 한 번만 잡는다. 뒤 배치 · 재시도도 모두 이 세대와 비교한다.
    const startGen = getGeneration();
    const targets = [];
    for (const it of items.filter(canFetchMeta)) {
      const g = guardUrl(it.fetchUrl, { upgradeHttp: false });
      // 추적 꼬리를 뗀 정규화 주소로만 보낸다
      if (g.ok) targets.push({ ...it, fetchUrl: g.url }); else onResult(it.itemId, { fetchState: 'blocked', reasonCode: g.reasonCode, displayUrl: g.displayUrl });
    }
    calls.blocked += items.length - targets.length;
    // pending인데 보낼 수 없는 항목(sensitive_raw · thirdParty 등)은 외부 호출 없이 바로 끝낸다(호출자가 pending에 묶이지 않게).
    for (const it of items) {
      if (it?.fetchState !== 'pending' || canFetchMeta(it)) continue;
      if (it.sensitivity === 'sensitive_raw') {
        onDiscard(it.itemId, 'SENSITIVE_BLOCKED');
        onResult(it.itemId, { fetchState: 'blocked', reasonCode: 'url_pii_or_token', displayUrl: maskBlockedUrl(it.url || it.fetchUrl || '') });
      } else {
        onDiscard(it.itemId, it.sensitivity === 'sensitive_derived' ? 'SENSITIVE_BLOCKED' : 'EGRESS_BLOCKED');
        onResult(it.itemId, { fetchState: 'unreadable', reasonCode: 'fetch_failed' });
      }
    }
    const batches = planBatches(targets);
    let next = 0;
    const runBatch = async (batch) => {
      const gen = startGen;
      let pending = batch;
      for (let attempt = 0; attempt <= EGRESS.RETRY_DELAYS_SEC.length && pending.length; attempt += 1) {
        if (attempt > 0) await sleep(EGRESS.RETRY_DELAYS_SEC[attempt - 1] * 1000);
        if (!sameGeneration(gen, getGeneration())) { for (const it of pending) { calls.discarded += 1; onDiscard(it.itemId); } return; }
        let body;
        try { body = await postMeta(pending.map((it) => it.fetchUrl), gen); } catch (e) {
          body = { results: pending.map((it) => ({ url: it.fetchUrl, fetchState: 'unreadable', reasonCode: e.code === 'FETCH_RATE_LIMIT_MINUTE' ? 'rate_limited' : 'fetch_failed', errorCode: e.code || 'FETCH_FAILED' })) };
        }
        if (!sameGeneration(gen, getGeneration())) { for (const it of pending) { calls.discarded += 1; onDiscard(it.itemId); } return; }
        const retry = [];
        for (let i = 0; i < pending.length; i += 1) {
          const it = pending[i];
          const hit = (Array.isArray(body?.results) ? body.results : []).find((x) => x && typeof x === 'object' && x.url === it.fetchUrl);
          const r = hit ? { ...hit } : { fetchState: 'unreadable', reasonCode: 'fetch_failed' };
          if (r.errorCode === 'FETCH_RATE_LIMIT_MINUTE') {
            if (attempt < EGRESS.RETRY_DELAYS_SEC.length) { retry.push(it); continue; }
            onResult(it.itemId, { ...r, fetchState: 'unreadable', reasonCode: 'rate_limited' });
            continue;
          }
          if (r.errorCode === 'FETCH_RATE_LIMIT_DAILY') { onResult(it.itemId, { ...r, fetchState: 'unreadable', reasonCode: 'rate_limited' }); continue; }
          if (r.errorCode && !r.reasonCode && ERROR_TO_REASON[r.errorCode]) r.reasonCode = ERROR_TO_REASON[r.errorCode];
          onResult(it.itemId, r);
        }
        pending = retry;
      }
    };
    const worker = async () => { while (next < batches.length) { const b = batches[next]; next += 1; await runBatch(b); } };
    await Promise.all(Array.from({ length: Math.min(EGRESS.CONCURRENT_BATCHES, batches.length) }, worker));
    return { batches: batches.length };
  }

  /** 다듬기: 민감 · 제3자 카드나 주소 · 평문 개인정보가 하나라도 있으면 호출 0으로 EGRESS_BLOCKED.
   * 꾸러미를 만든 세대(input.gen · input._gen)와 호출자가 넘긴 expectedGen 가운데 하나라도 지금과 다르면 보내지 않는다(모두 없으면 부른 때의 세대로 응답만 지킨다).
   * 서버 오류는 { ok: false, code, status, refunded? }: 503 환불과 504 비환불을 가릴 수 있다. */
  async function refine(input, { expectedGen = null } = {}) {
    const given = [expectedGen, input?.gen, input?._gen].filter(Boolean);
    const gens = given.length ? given : [getGeneration?.()];
    const changed = () => { if (!getGeneration) return false; const g = getGeneration(); return gens.some((x) => !sameGeneration(x, g)); };
    if (!Array.isArray(input?.cards) || !input.cards.length) return { ok: false, code: 'VALUE' };
    const payload = { idempotencyKey: input.idempotencyKey, cards: input.cards.map((c) => Object.fromEntries(REFINE_FIELDS.filter((k) => c?.[k] !== undefined).map((k) => [k, c[k]]))) };
    const texts = [payload.idempotencyKey, ...payload.cards.flatMap((c) => Object.values(c).flat())].filter((x) => typeof x !== 'boolean' && x !== undefined);
    if (input.cards.some((c) => !canRefineCard(c)) || texts.some((x) => typeof x !== 'string' || hasUrlText(x) || hasPlainPii(x))) { calls.blocked += 1; return { ok: false, code: 'EGRESS_BLOCKED' }; }
    if (changed()) return { ok: false, code: 'AUTH_CHANGED' };
    calls.refine += 1;
    if (bridge?.ai?.run) {
      let out;
      try { out = await bridge.ai.run({ destination: 'refine', purpose: 'filter.refine', payload }); } catch { return { ok: false, code: 'FETCH_FAILED' }; }
      if (changed()) return { ok: false, code: 'AUTH_CHANGED' };
      return out;
    }
    let res;
    try {
      res = await fetchImpl(`${apiBase}/filter/refine`, {
        method: 'POST', credentials: 'include', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-SYNK-Filter-Client': '1' },
        body: JSON.stringify(payload),
      });
    } catch { return { ok: false, code: 'FETCH_FAILED' }; }
    const j = await res.json().catch(() => ({}));
    // 응답을 쓰기 전에 세대(계정 · 지우기 · 날짜)가 그대로인지 본다.
    if (changed()) return { ok: false, code: 'AUTH_CHANGED' };
    if (!res.ok) return { ok: false, code: j?.errorCode || j?.code || 'VALUE', status: res.status, ...(typeof j?.refunded === 'boolean' ? { refunded: j.refunded } : {}) };
    return { ok: true, ...j };
  }

  /** 비식별 지표(Opt-in): 숫자만, 한 번에 20건. 지표 종점은 무쿠키 메타 호스트에 있고(deploy-manifest), 화면을 떠나는 순간에도 닿게 keepalive로 보낸다. */
  async function sendMetrics(events) {
    if (!Array.isArray(events) || !events.length) return { ok: true, sent: 0 };
    if (bridge) return { ok: true, sent: 0 };
    const clean = events.slice(0, 20).map(cleanMetric).filter(Boolean);
    if (!clean.length) return { ok: true, sent: 0 };
    calls.metrics += 1;
    let res;
    try { res = await fetchImpl(`${metaBase}/filter/metrics`, { method: 'POST', credentials: 'omit', cache: 'no-store', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events: clean }) }); } catch { return { ok: false, sent: 0 }; }
    return { ok: res.ok, sent: res.ok ? clean.length : 0 };
  }

  return { fetchMeta, refine, sendMetrics, calls, ensureToken };
}
