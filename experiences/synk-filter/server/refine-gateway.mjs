// SYNK Filter 다듬기 관문 (WaveC v0.6 2.5절)
// POST /filter/refine           : 로그인 전용, Origin(https://filter.synk.im · https://synk.im) + X-SYNK-Filter-Client: 1 (CSRF 차단), URL 미수신,
//                                 sensitivity 닫힌 목록 · sensitive_raw · sensitive_derived · thirdParty 독립 거절, 카드 글 평문 개인정보 재검사,
//                                 idempotencyKey는 `${memberHash}:${idempotencyKey}` 범위 10분 휘발 멱등 표(환불된 실패 · 429는 표에서 빼 재시도 허용),
//                                 DB 트랜잭션 원자 선점(memberHash 고정 열쇠, 1인 일 ₩100 · 월 ₩1,500 · 하루 2회, 전체 일 ₩5,000),
//                                 명확 미과금 오류(연결 거절 · 504를 뺀 4xx · 5xx)만 reservationId 1회 멱등 환불, 타임아웃 비환불,
//                                 응답은 verifyRefined(Fact-Lock)로 서버에서 먼저 검사. 요청 · 응답 저장 0.
// POST /internal/account-deleted : 계정 탈퇴 훅. memberHash 행 즉시 삭제, 진행 중 예약은 memberHash만 지운 금액 참조로 남겨
//                                 전체 합계 환불이 정확히 맞게 한다. 당일 전체 합계 숫자만 비식별 유지.
//                                 탈퇴 표식(해시)을 남겨, 본문을 받던 옛 세션의 예약도 트랜잭션 안에서 401로 거절한다.
// 장부: createMemoryLedgerDb(시험) · createSqliteLedgerDb(파일, 단독 실행 필수 LEDGER_DB_PATH)

import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { dayKeyOf, monthKeyOf, BUDGET } from '../core/budget.mjs';
import { verifyRefined } from '../core/brief-script.mjs';
import { hasUrlText } from '../core/url-guard.mjs';
import { hasPlainPii } from '../vendor/synk-pii-rules.mjs';

export { hasPlainPii };

export const REFINE_LIMITS = Object.freeze({ cards: 3, cardChars: 450, totalChars: 1350, facts: 2, bodyBytes: 32 * 1024, idemTtlMs: 10 * 60 * 1000, providerTimeoutMs: 20000, maxInputTokens: 3000, maxOutputTokens: 1200, sidChars: 32 });
export const ALLOWED_ORIGINS = Object.freeze(['https://filter.synk.im', 'https://synk.im']);
/** 하위 호환: 예전 단일 허용 출처 */
export const ALLOWED_ORIGIN = 'https://synk.im';
/** 카드 종류(core/extract.mjs buildCardPreview) */
export const CARD_KINDS = Object.freeze(['opportunity', 'risk', 'evidence', 'none']);
/** 민감도 닫힌 목록(core/intake.mjs SENSITIVITIES). 다듬기로 보낼 수 있는 것은 BLOCKED 밖만. */
export const CARD_SENSITIVITIES = Object.freeze(['daily_taste', 'work_strength', 'sensitive_derived', 'sensitive_raw']);
const BLOCKED_SENSITIVITIES = new Set(['sensitive_raw', 'sensitive_derived']);
const CARD_KEYS = new Set(['sid', 'kind', 'goalName', 'title', 'siteName', 'facts', 'sensitivity', 'thirdParty']);
const SID_RE = /^[a-zA-Z0-9_-]+$/;
const URL_KEYS = /^(?:url|urls|sourceurl|source_url|link|links|href|canonicalurl|finalurl|fetchurl|displayurl)$/i;
/** 서버 독립 민감 주제 검사: 화면이 daily_taste로 잘못 표시해도 건강 · 법률 · 금융 비밀은 내보내지 않는다 */
const SENSITIVE_TOPIC = /진료|처방|진단서|우울증|공황\s?장애|정신과|병가|휴직\s?신청|소송|고소장|이혼|개인\s?회생|(?:계좌|통장|카드)\s?비밀\s?번호/;
const DAY_MS = 24 * 3600 * 1000;
const SESSION_MAX_MS = 30 * DAY_MS;
const fail = (status, errorCode) => Object.assign(new Error(errorCode), { status, errorCode });

/** 끝난(커밋 · 롤백) 트랜잭션의 tx를 뒤늦게 부르면 자동 커밋으로 새지 않게 바로 던진다 */
const guardTx = (tx, isClosed) => Object.fromEntries(Object.entries(tx).map(([name, fn]) => [name, (...args) => { if (isClosed()) throw new Error('transaction closed'); return fn(...args); }]));

/** 메모리 원가 장부(시험용). transaction(fn)은 직렬화되고, fn이 던지면 바뀐 것을 버린다. */
export function createMemoryLedgerDb() {
  const rows = new Map();
  let chain = Promise.resolve();
  function transaction(fn) {
    const run = chain.then(async () => {
      const staged = new Map();
      const deleted = new Set();
      let closed = false;
      const tx = guardTx({
        get: (k) => (deleted.has(k) ? undefined : staged.has(k) ? staged.get(k) : rows.get(k)),
        set: (k, v) => { deleted.delete(k); staged.set(k, v); },
        delete: (k) => { staged.delete(k); deleted.add(k); },
        keys: () => [...new Set([...rows.keys(), ...staged.keys()])].filter((k) => !deleted.has(k)),
      }, () => closed);
      let out;
      try { out = await fn(tx); } finally { closed = true; }
      for (const k of deleted) rows.delete(k);
      for (const [k, v] of staged) rows.set(k, v);
      return out;
    });
    chain = run.catch(() => {});
    return run;
  }
  return { transaction, rows, close() {} };
}

/**
 * 파일 원가 장부(node:sqlite). 메모리 장부와 같은 꼴: transaction(fn(tx{get,set,delete,keys})), rows(읽기 전용 보기), close().
 * 표는 없으면 만든다. 트랜잭션은 프로세스 안에서 직렬화하고, 첫 조회 전에 BEGIN IMMEDIATE로 쓰기 잠금을 잡아
 * 조회 · 판정 · 기록 · COMMIT이 다른 연결과도 원자다. fn은 동기 함수여야 하고, 던지면 되돌린다. 끝난 뒤의 tx 호출은 「transaction closed」로 던진다.
 */
export function createSqliteLedgerDb(filePath) {
  if (!filePath || typeof filePath !== 'string') throw new Error('LEDGER_DB_PATH');
  if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true });
  const sql = new DatabaseSync(filePath);
  sql.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
  sql.exec('CREATE TABLE IF NOT EXISTS ledger (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID');
  const qGet = sql.prepare('SELECT v FROM ledger WHERE k = ?');
  const qKeys = sql.prepare('SELECT k FROM ledger');
  const qAll = sql.prepare('SELECT k, v FROM ledger');
  const qCount = sql.prepare('SELECT COUNT(*) AS n FROM ledger');
  const qPut = sql.prepare('INSERT INTO ledger (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v');
  const qDel = sql.prepare('DELETE FROM ledger WHERE k = ?');
  const read = (k) => { const r = qGet.get(k); return r ? JSON.parse(r.v) : undefined; };
  let chain = Promise.resolve();
  function transaction(fn) {
    const run = chain.then(() => {
      let closed = false;
      const tx = guardTx({ get: read, set: (k, v) => { qPut.run(k, JSON.stringify(v)); }, delete: (k) => { qDel.run(k); }, keys: () => qKeys.all().map((r) => r.k) }, () => closed);
      sql.exec('BEGIN IMMEDIATE');
      try {
        const out = fn(tx);
        if (typeof out?.then === 'function') throw new TypeError('ledger transaction must be sync');
        sql.exec('COMMIT');
        return out;
      } catch (e) {
        try { sql.exec('ROLLBACK'); } catch { /* 이미 끝남 */ }
        throw e;
      } finally { closed = true; }
    });
    chain = run.catch(() => {});
    return run;
  }
  const rows = {
    get: (k) => read(k),
    has: (k) => qGet.get(k) !== undefined,
    keys: () => qKeys.all().map((r) => r.k)[Symbol.iterator](),
    values: () => qAll.all().map((r) => JSON.parse(r.v))[Symbol.iterator](),
    entries: () => qAll.all().map((r) => [r.k, JSON.parse(r.v)])[Symbol.iterator](),
    get size() { return qCount.get().n; },
  };
  return { transaction, rows, close: () => sql.close(), filePath };
}

const kDay = (m, d) => `m:${m}:d:${d}`;
const kMonth = (m, mo) => `m:${m}:mo:${mo}`;
const kGlobal = (d) => `g:d:${d}`;
const kRes = (id) => `r:${id}`;
/** 탈퇴 표식 열쇠: memberHash를 다시 해시해 장부에 남기지 않는다 */
const kGone = (m) => `x:${createHash('sha256').update(`deleted:${m}`).digest('hex')}`;

/** 세션 · 탈퇴 훅 공용 memberHash 정규화(16~128자). 16진수는 소문자로 맞추고, base64url은 대소문자가 다른 회원을 뜻하므로 그대로 둔다. 모양이 틀리면 null */
export function normalizeMemberHash(v) {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(v)) return null;
  return /^[0-9a-f]+$/i.test(v) ? v.toLowerCase() : v;
}

/**
 * 계정 탈퇴 훅: memberHash 행을 즉시 지우고 전체 합계(g:)만 남긴다. → { deleted }
 * 아직 환불되지 않은 예약은 memberHash · 월 열쇠를 지운 금액 참조(dayKey, krw)로 남겨, 진행 중 호출이 나중에
 * 명확 미과금 오류로 끝나도 전체 합계(g:d:…)를 정확히 돌려줄 수 있게 한다. 탈퇴 표식은 세션 최대 수명 뒤 치운다.
 */
export async function purgeMemberCostLedger(db, rawHash, at = Date.now()) {
  if (typeof rawHash !== 'string' || !rawHash) return { deleted: 0 };
  // 정규화 앞뒤 열쇠를 모두, 대소문자까지 똑같은 행만 지운다(대소문자만 다른 base64url 회원의 행은 건드리지 않는다)
  const hashes = new Set([rawHash, normalizeMemberHash(rawHash) ?? rawHash]);
  return db.transaction((tx) => {
    let deleted = 0;
    for (const h of hashes) tx.set(kGone(h), { deletedAt: at });
    for (const k of tx.keys()) {
      if ([...hashes].some((h) => k.startsWith(`m:${h}:`))) { tx.delete(k); deleted += 1; continue; }
      if (k.startsWith('r:')) {
        const r = tx.get(k);
        if (!r || !hashes.has(r.memberHash)) continue;
        tx.set(k, { memberHash: null, dayKey: r.dayKey, krw: r.krw });
        deleted += 1;
      }
    }
    return { deleted };
  });
}

/** URL 필드 유입 검사(키 이름 또는 값에 주소) */
export function hasUrl(v, depth = 0) {
  if (depth > 6) return true;
  if (typeof v === 'string') return hasUrlText(v);
  if (Array.isArray(v)) return v.some((x) => hasUrl(x, depth + 1));
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => URL_KEYS.test(k) || hasUrl(x, depth + 1));
  return false;
}

function validatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail(400, 'VALUE');
  const keys = Object.keys(body);
  if (keys.some((k) => k !== 'idempotencyKey' && k !== 'cards')) throw fail(400, 'VALUE');
  if (typeof body.idempotencyKey !== 'string' || !/^rf_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.idempotencyKey)) throw fail(400, 'VALUE');
  const cards = body.cards;
  if (!Array.isArray(cards) || !cards.length || cards.length > REFINE_LIMITS.cards) throw fail(400, 'VALUE');
  let total = 0;
  const sids = new Set();
  for (const c of cards) {
    if (!c || typeof c !== 'object' || Array.isArray(c) || Object.keys(c).some((k) => !CARD_KEYS.has(k))) throw fail(400, 'VALUE');
    if (typeof c.thirdParty !== 'boolean') throw fail(400, 'VALUE');
    for (const k of ['sid', 'kind', 'goalName', 'title', 'siteName', 'sensitivity']) if (typeof c[k] !== 'string') throw fail(400, 'VALUE');
    if (!c.sid || c.sid.length > REFINE_LIMITS.sidChars || !SID_RE.test(c.sid) || sids.has(c.sid)) throw fail(400, 'VALUE');
    sids.add(c.sid);
    if (!CARD_KINDS.includes(c.kind)) throw fail(400, 'VALUE');
    if (!CARD_SENSITIVITIES.includes(c.sensitivity)) throw fail(400, 'VALUE');
    if (!Array.isArray(c.facts) || c.facts.length > REFINE_LIMITS.facts || c.facts.some((f) => typeof f !== 'string')) throw fail(400, 'VALUE');
    const size = c.sid.length + c.kind.length + c.sensitivity.length + c.goalName.length + c.title.length + c.siteName.length + c.facts.join('').length;
    if (size > REFINE_LIMITS.cardChars) throw fail(400, 'VALUE');
    total += size;
  }
  if (total > REFINE_LIMITS.totalChars) throw fail(400, 'VALUE');
  // 관문이 독립으로 다시 본다(화면 판정을 믿지 않는다)
  if (cards.some((c) => BLOCKED_SENSITIVITIES.has(c.sensitivity) || c.thirdParty === true)) throw fail(422, 'SENSITIVE_BLOCKED');
  if (cards.some((c) => [c.goalName, c.title, c.siteName, ...c.facts].some((s) => hasPlainPii(s) || SENSITIVE_TOPIC.test(s)))) throw fail(422, 'SENSITIVE_BLOCKED');
  return { idempotencyKey: body.idempotencyKey, cards: cards.map((c) => ({ sid: c.sid, kind: c.kind, goalName: c.goalName, title: c.title, siteName: c.siteName, facts: [...c.facts], sensitivity: c.sensitivity, thirdParty: c.thirdParty })) };
}

/**
 * HMAC 세션 쿠키 검증기. 쿠키 synk_session = base64url(JSON { memberHash, exp(ms) }) + '.' + base64url(HMAC-SHA256(secret, 앞부분))
 * exp는 지금부터 30일 안이어야 한다(탈퇴 표식 보관 기간과 맞춘다).
 */
export function createSessionVerifier({ secret, now = () => Date.now() }) {
  return async (req) => {
    const raw = /(?:^|;\s*)synk_session=([\w-]+)\.([\w-]+)(?:;|$)/.exec(String(req.headers.cookie || ''));
    if (!raw) return null;
    const want = createHmac('sha256', secret).update(raw[1]).digest(), got = Buffer.from(raw[2], 'base64url');
    if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
    let p;
    try { p = JSON.parse(Buffer.from(raw[1], 'base64url').toString('utf8')); } catch { return null; }
    const left = typeof p?.exp === 'number' ? p.exp - now() : 0;
    return left > 0 && left <= SESSION_MAX_MS ? { memberHash: p.memberHash } : null;
  };
}

/** HTTP JSON 공급자: POST { cards, maxInputTokens, maxOutputTokens } → { cards, bridges }. 연결 자체가 안 된 오류만 connect_refused. */
export function createHttpProvider(url, fetchImpl = fetch) {
  return async ({ signal, ...body }) => {
    let res;
    try {
      res = await fetchImpl(url, { method: 'POST', redirect: 'error', signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
    } catch (e) {
      const kind = signal?.aborted ? 'timeout' : /^(?:ECONNREFUSED|ENOTFOUND|EAI_AGAIN)$/.test(e?.cause?.code) ? 'connect_refused' : 'unknown';
      throw Object.assign(new Error('provider'), { kind });
    }
    if (!res.ok) throw Object.assign(new Error('provider'), { kind: 'http', status: res.status });
    return res.json();
  };
}

/** 공급자를 주지 않은 시험 호출: 명확 미과금(연결 거절)으로 끝나 즉시 환불된다. */
const unconfiguredProvider = async () => { throw Object.assign(new Error('provider not configured'), { kind: 'connect_refused' }); };

/**
 * createRefineGateway(deps)
 * deps: db(createMemoryLedgerDb · createSqliteLedgerDb 꼴), provider({ cards, maxInputTokens, maxOutputTokens, signal }) → { cards, bridges }
 *       (실패 시 Error에 kind: 'connect_refused' | 'http'(status) | 'timeout'), verifySession(req) → { memberHash } | null,
 *       internalSecret(탈퇴 훅), now(), log({ code, n }), allowedOrigins
 */
export function createRefineGateway({ db = createMemoryLedgerDb(), provider = unconfiguredProvider, verifySession = async () => null, internalSecret = '', now = () => Date.now(), log = () => {}, providerTimeoutMs = REFINE_LIMITS.providerTimeoutMs, newId = () => randomUUID(), allowedOrigins = ALLOWED_ORIGINS } = {}) {
  const idem = new Map();
  const cost = BUDGET.refineCostKrw;
  const origins = new Set(allowedOrigins);
  const idemKey = (memberHash, key) => `${memberHash}:${key}`;

  function sweep() { const t = now(); for (const [k, v] of idem) if (v.expiresAt <= t) idem.delete(k); }

  let cleanedDay = '';
  /** 하루 한 번: 끝을 못 본 묵은 예약, 지난달 개인 행, 세션 수명이 지난 탈퇴 표식을 치운다 */
  function cleanLedger(tx, t) {
    const oldDay = dayKeyOf(t - 2 * DAY_MS), oldMember = dayKeyOf(t - 31 * DAY_MS);
    for (const k of tx.keys()) {
      const day = /^m:.*:d:(.+)$/.exec(k)?.[1], month = /^m:.*:mo:(.+)$/.exec(k)?.[1];
      if ((day && day < oldMember) || (month && month < oldMember.slice(0, 7))) tx.delete(k);
      else if (k.startsWith('r:') && tx.get(k).dayKey < oldDay) tx.delete(k);
      else if (k.startsWith('x:') && tx.get(k).deletedAt < t - SESSION_MAX_MS - DAY_MS) tx.delete(k);
    }
  }

  async function reserve(memberHash) {
    const t = now(), d = dayKeyOf(t), mo = monthKeyOf(t);
    return db.transaction((tx) => {
      if (tx.get(kGone(memberHash))) throw fail(401, 'LOGIN_REQUIRED');
      if (cleanedDay !== d) { cleanLedger(tx, t); cleanedDay = d; }
      const day = tx.get(kDay(memberHash, d)) || { krw: 0, count: 0 };
      const month = tx.get(kMonth(memberHash, mo)) || { krw: 0 };
      const global = tx.get(kGlobal(d)) || { krw: 0 };
      if (month.krw + cost > BUDGET.perMonthKrw) return { ok: false, code: 'BUDGET_MONTHLY_LIMIT' };
      if (day.count >= BUDGET.refinePerDay || day.krw + cost > BUDGET.perDayKrw) return { ok: false, code: 'BUDGET_DAILY_LIMIT' };
      if (global.krw + cost > BUDGET.globalDayKrw) return { ok: false, code: 'BUDGET_GLOBAL_LIMIT' };
      const reservationId = `rs_${newId()}`;
      tx.set(kDay(memberHash, d), { krw: day.krw + cost, count: day.count + 1 });
      tx.set(kMonth(memberHash, mo), { krw: month.krw + cost });
      tx.set(kGlobal(d), { krw: global.krw + cost });
      tx.set(kRes(reservationId), { memberHash, dayKey: d, monthKey: mo, krw: cost });
      return { ok: true, reservationId };
    });
  }
  /** 명확 미과금 오류만 1회 멱등 환불. 탈퇴로 memberHash가 지워진 예약은 전체 합계만 돌려준다. */
  async function refund(reservationId) {
    return db.transaction((tx) => {
      const r = tx.get(kRes(reservationId));
      if (!r || r.refunded) return { refunded: false }; // 앞 판이 환불 표시만 남긴 행도 다시 빼지 않는다
      if (r.memberHash) {
        const day = tx.get(kDay(r.memberHash, r.dayKey));
        if (day) tx.set(kDay(r.memberHash, r.dayKey), { krw: Math.max(0, day.krw - r.krw), count: Math.max(0, day.count - 1) });
        const month = tx.get(kMonth(r.memberHash, r.monthKey));
        if (month) tx.set(kMonth(r.memberHash, r.monthKey), { krw: Math.max(0, month.krw - r.krw) });
      }
      const g = tx.get(kGlobal(r.dayKey));
      if (g) tx.set(kGlobal(r.dayKey), { krw: Math.max(0, g.krw - r.krw) });
      tx.delete(kRes(reservationId)); // 끝난 예약은 남기지 않는다(다시 환불해도 행이 없어 0)
      return { refunded: true };
    });
  }

  /** 과금이 확정된 예약 행을 지운다(합계는 그대로) */
  const settle = (reservationId) => db.transaction((tx) => { tx.delete(kRes(reservationId)); });

  async function callProvider(payload) {
    let timer;
    const ac = new AbortController();
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ac.abort(); rej(Object.assign(new Error('timeout'), { kind: 'timeout' })); }, providerTimeoutMs); });
    try {
      return await Promise.race([provider({ cards: payload.cards, maxInputTokens: REFINE_LIMITS.maxInputTokens, maxOutputTokens: REFINE_LIMITS.maxOutputTokens, signal: ac.signal }), timeout]);
    } finally { clearTimeout(timer); }
  }

  /** 핵심 처리(HTTP 밖에서도 부를 수 있다) → { status, body } */
  async function refine({ memberHash: rawHash, body }) {
    const memberHash = normalizeMemberHash(rawHash) ?? String(rawHash);
    if (hasUrl(body)) throw fail(400, 'VALUE');
    const payload = validatePayload(body);
    sweep();
    const key = idemKey(memberHash, payload.idempotencyKey);
    // 같은 열쇠로 다른 본문이 오면 앞선 결과를 주지 않고 충돌로 답한다
    const print = createHash('sha256').update(JSON.stringify(payload.cards)).digest('hex');
    const prior = idem.get(key);
    if (prior) return prior.print === print ? prior.promise : { status: 409, body: { errorCode: 'VALUE' } };
    // 공급자에는 화면 sid 대신 임시 번호만 보낸다
    const sent = { ...payload, cards: payload.cards.map((c, i) => ({ ...c, sid: `c${i + 1}` })) };
    const promise = (async () => {
      const r = await reserve(memberHash);
      if (!r.ok) return { status: 429, body: { errorCode: r.code } };
      let resp;
      try {
        resp = await callProvider(sent);
      } catch (e) {
        if (e && e.kind === 'timeout') { await settle(r.reservationId); log({ code: 'REFINE_TIMEOUT', n: 1 }); return { status: 504, body: { errorCode: 'TIMEOUT', refunded: false } }; }
        const clear = e && (e.kind === 'connect_refused' || (e.kind === 'http' && e.status >= 400 && e.status < 600 && e.status !== 504));
        const rf = clear ? await refund(r.reservationId) : { refunded: false };
        if (!clear) await settle(r.reservationId);
        log({ code: 'REFINE_PROVIDER_FAILED', n: 1 });
        return { status: 502, body: { errorCode: 'FETCH_FAILED', refunded: rf.refunded } };
      }
      await settle(r.reservationId);
      const v = verifyRefined(sent, resp);
      const cards = payload.cards.map((c, i) => {
        const x = v.cards[sent.cards[i].sid];
        return x && x.ok ? { sid: c.sid, factLock: 'ok', why: x.why, facts: x.facts } : { sid: c.sid, factLock: 'reverted', reason: x ? x.reason : 'missing' };
      });
      log({ code: 'REFINE_OK', n: cards.filter((c) => c.factLock === 'ok').length });
      return { status: 200, body: { idempotencyKey: payload.idempotencyKey, cards, bridges: v.bridges } };
    })();
    const entry = { promise, print, expiresAt: now() + REFINE_LIMITS.idemTtlMs };
    idem.set(key, entry);
    // 환불된 명확 실패와 일시적 429는 같은 열쇠로 다시 시도할 수 있게 표에서 뺀다(지금 기다리는 중복 요청은 같은 결과를 받는다)
    promise.then((out) => {
      if (out.status === 429 || out.body?.refunded === true) { if (idem.get(key) === entry) idem.delete(key); }
    }, () => { if (idem.get(key) === entry) idem.delete(key); });
    return promise;
  }

  function corsHeaders(req) {
    const o = req.headers.origin;
    if (!origins.has(o)) return {};
    return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type, X-SYNK-Filter-Client', 'Access-Control-Max-Age': '600' };
  }
  const send = (req, res, status, body) => {
    res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin', ...corsHeaders(req) });
    res.end(body == null ? '' : JSON.stringify(body));
  };
  function readBody(req, max) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', (d) => { n += d.length; if (n > max) { reject(fail(413, 'VALUE')); req.destroy(); } else chunks.push(d); });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', () => reject(fail(400, 'VALUE')));
    });
  }

  async function handleRefine(req, res) {
    try {
      if (req.method === 'OPTIONS') return send(req, res, 204, null);
      if (req.method !== 'POST') throw fail(405, 'VALUE');
      if (!origins.has(req.headers.origin) || req.headers['x-synk-filter-client'] !== '1') throw fail(403, 'CSRF');
      const session = await verifySession(req);
      const memberHash = normalizeMemberHash(session?.memberHash);
      if (!memberHash) throw fail(401, 'LOGIN_REQUIRED');
      let body;
      try { body = JSON.parse(await readBody(req, REFINE_LIMITS.bodyBytes)); } catch (e) { throw e.status ? e : fail(400, 'VALUE'); }
      const out = await refine({ memberHash, body });
      return send(req, res, out.status, out.body);
    } catch (e) {
      return send(req, res, e.status || 500, { errorCode: e.errorCode || 'VALUE' });
    }
  }

  async function handleAccountDeleted(req, res) {
    try {
      if (req.method !== 'POST') throw fail(405, 'VALUE');
      const got = Buffer.from(String(req.headers['x-synk-internal'] || ''));
      const want = Buffer.from(String(internalSecret || ''));
      if (!want.length || got.length !== want.length || !timingSafeEqual(got, want)) throw fail(403, 'VALUE');
      let body;
      try { body = JSON.parse(await readBody(req, 4096)); } catch { throw fail(400, 'VALUE'); }
      const memberHash = normalizeMemberHash(body?.memberHash);
      if (!memberHash) throw fail(400, 'VALUE');
      const r = await purgeMemberCostLedger(db, memberHash, now());
      for (const k of [...idem.keys()]) if (k.startsWith(`${memberHash}:`)) idem.delete(k);
      log({ code: 'ACCOUNT_PURGED', n: r.deleted });
      // 내부 훅은 브라우저가 부르지 않는다: CORS 머리말 없이 답한다
      res.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      return res.end(JSON.stringify({ ok: true, deleted: r.deleted }));
    } catch (e) {
      res.writeHead(e.status || 500, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      return res.end(JSON.stringify({ errorCode: e.errorCode || 'VALUE' }));
    }
  }

  /** 단일 입구: 경로로 나눈다 */
  async function handle(req, res) {
    const path = (req.url || '').split('?')[0];
    if (path === '/filter/refine') return handleRefine(req, res);
    if (path === '/internal/account-deleted') return handleAccountDeleted(req, res);
    return send(req, res, 404, { errorCode: 'VALUE' });
  }

  return { handle, handleRefine, handleAccountDeleted, refine, reserve, refund, db, idemSize: () => idem.size };
}

/** 단독 실행 필수 환경변수. 하나라도 없거나 비밀이 32바이트보다 짧으면 듣기 전에 끝낸다 */
export const REQUIRED_ENV = Object.freeze(['SYNK_SESSION_SECRET', 'REFINE_PROVIDER_URL', 'SYNK_INTERNAL_SECRET', 'LEDGER_DB_PATH']);
export function badEnv(env) {
  return REQUIRED_ENV.filter((k) => !env[k] || (k.endsWith('_SECRET') && Buffer.byteLength(env[k]) < 32) || (k === 'REFINE_PROVIDER_URL' && !/^https?:\/\/[^/]/.test(env[k])));
}

/** 단독 실행: node experiences/synk-filter/server/refine-gateway.mjs [포트] (Cloud Run은 PORT) */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env, bad = badEnv(env);
  if (bad.length) { console.error(`환경변수 확인: ${bad.join(', ')}`); process.exit(1); }
  const gw = createRefineGateway({
    db: createSqliteLedgerDb(env.LEDGER_DB_PATH), provider: createHttpProvider(env.REFINE_PROVIDER_URL),
    verifySession: createSessionVerifier({ secret: env.SYNK_SESSION_SECRET }), internalSecret: env.SYNK_INTERNAL_SECRET, log: (e) => console.log(JSON.stringify(e)),
  });
  const port = Number(env.PORT || process.argv[2] || 8080);
  http.createServer((req, res) => { gw.handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' }); res.end(); }); }).listen(port);
}
