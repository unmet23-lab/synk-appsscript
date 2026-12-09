// SYNK Filter 비식별 품질 지표 종점 (WaveC v0.6 2.6절, 6.3절)
// POST /filter/metrics : { events: [{ eventId, eventCode, numbers }] } 닫힌 숫자 스키마만 받는다.
// - eventCode는 닫힌 목록, numbers 값은 유한한 숫자만(문자열 인자는 VALUE), batchSize ≤ 20
// - session_summary는 numbers.totalItems 또는 numbers.keptCards(유한한 숫자) 중 하나가 있어야 한다
// - IP는 원문을 저장하지 않고 HMAC로만 세어 분당 30회 · 하루 200회 상한(파일 저장소면 재시작 뒤에도 이어지고, 지난 칸은 지운다)
// - 허용 밖 Origin은 403, JSON이 아니면 415(한도 차감 전)
// - eventId는 불투명 형식만 받아 HMAC로 24시간 멱등 중복 제거, 집계는 30일 보관(리포트도 30일 밖 사건은 뺀다)
// - report(): 유효 표본 30세션 미만이면 「판정 보류 · 표본 부족」
// - CORS: https://filter.synk.im · https://synk.im 출처만, OPTIONS 204 사전 요청, credentials 미허용
// - 저장소: createMemoryMetricsStore(기본) · createSqliteMetricsStore(파일, 단독 실행은 METRICS_DB_PATH)

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createHmac, randomBytes } from 'node:crypto';
import { dayKeyOf } from '../core/budget.mjs';
import { LimitWindow, createSqliteWindow, openSqlite, trustedClientIp } from './meta-fetcher.mjs';

export const METRIC_CODES = Object.freeze(['session_summary', 'card_useful', 'card_discard', 'rescue', 'brief_open', 'refine_used']);
export const METRIC_NUMBER_KEYS = Object.freeze(['read', 'kept', 'dropped', 'rescued', 'useful', 'discarded', 'cardsWithFeedback', 'digestSec', 'blocked', 'unreadable', 'count', 'n', 'totalItems', 'keptCards']);
export const METRICS_LIMITS = Object.freeze({ batch: 20, perMinute: 30, perDay: 200, dedupeMs: 24 * 3600 * 1000, keepDays: 30, minSessions: 30, bodyBytes: 16 * 1024 });
export const SAMPLE_SHORT = '판정 보류 · 표본 부족';
export const ALLOWED_ORIGINS = Object.freeze(['https://filter.synk.im', 'https://synk.im']);
const DAY_MS = 24 * 3600 * 1000;
/** 불투명 사건 번호: 전화번호처럼 읽히는 하이픈 · 9~15자리 숫자열은 받지 않는다 */
const EVENT_ID_RE = /^(?=.{8,64}$)(?:ev|mv|evt|sess)_(?:[a-z]{1,12}_)?(?!\d{9,15}$)[0-9a-f]{2,32}$/;
const JSON_TYPE = /^application\/(?:[\w.-]+\+)?json\s*(?:;|$)/i;

const fail = (status, errorCode) => Object.assign(new Error(errorCode), { status, errorCode });
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** 닫힌 모양 검사. 통과하면 정리된 사건 배열, 아니면 VALUE */
export function validateMetrics(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => k !== 'events')) throw fail(400, 'VALUE');
  const ev = body.events;
  if (!Array.isArray(ev) || !ev.length || ev.length > METRICS_LIMITS.batch) throw fail(400, 'VALUE');
  return ev.map((e) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw fail(400, 'VALUE');
    if (Object.keys(e).some((k) => !['eventId', 'eventCode', 'numbers'].includes(k))) throw fail(400, 'VALUE');
    if (typeof e.eventId !== 'string' || !EVENT_ID_RE.test(e.eventId)) throw fail(400, 'VALUE');
    if (!METRIC_CODES.includes(e.eventCode)) throw fail(400, 'VALUE');
    const n = e.numbers;
    if (!n || typeof n !== 'object' || Array.isArray(n)) throw fail(400, 'VALUE');
    const out = {};
    for (const [k, v] of Object.entries(n)) {
      if (!METRIC_NUMBER_KEYS.includes(k) || !finite(v) || v < 0 || v > 1e6) throw fail(400, 'VALUE');
      out[k] = v;
    }
    if (e.eventCode === 'session_summary' && !finite(out.totalItems) && !finite(out.keptCards)) throw fail(400, 'VALUE');
    return { eventId: e.eventId, eventCode: e.eventCode, numbers: out };
  });
}

/**
 * 저장소 꼴: hasSeen(id, 앞 판이 평문으로 적은 eventId), markSeen(id, ts), pruneSeen(beforeTs), add({ ts, dayKey, eventCode, numbers }),
 *           pruneBefore(beforeTs), since(ts) → 사건 배열, count(), close(),
 *           minute · day(한도 카운터), secret(HMAC 키, 파일 저장소는 파일과 수명이 같다)
 */
export function createMemoryMetricsStore() {
  const seen = new Map();
  const events = [];
  return {
    minute: new LimitWindow(), day: new LimitWindow(), secret: randomBytes(32),
    hasSeen: (id, plain = id) => seen.has(id) || seen.has(plain),
    markSeen: (id, ts) => { seen.set(id, ts); },
    pruneSeen: (before) => { for (const [id, ts] of seen) if (ts < before) seen.delete(id); },
    add: (e) => { events.push(e); },
    pruneBefore: (before) => { for (let i = events.length - 1; i >= 0; i -= 1) if (events[i].ts < before) events.splice(i, 1); },
    since: (ts) => events.filter((e) => e.ts >= ts),
    count: () => events.length,
    close() {},
  };
}

/** 파일 저장소(node:sqlite). 표는 없으면 만든다. 숫자 꾸러미와 사건 코드 · 날짜만 저장(IP · 주소 0). */
export function createSqliteMetricsStore(filePath) {
  if (!filePath || typeof filePath !== 'string') throw new Error('METRICS_DB_PATH');
  const sql = openSqlite(filePath);
  sql.exec('CREATE TABLE IF NOT EXISTS metric_events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, day_key TEXT NOT NULL, event_code TEXT NOT NULL, numbers TEXT NOT NULL)');
  sql.exec('CREATE INDEX IF NOT EXISTS metric_events_ts ON metric_events (ts)');
  sql.exec('CREATE TABLE IF NOT EXISTS metric_seen (event_id TEXT PRIMARY KEY, ts INTEGER NOT NULL) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS metric_key (id INTEGER PRIMARY KEY CHECK (id = 1), k TEXT NOT NULL)');
  sql.prepare('INSERT OR IGNORE INTO metric_key (id, k) VALUES (1, ?)').run(randomBytes(32).toString('hex'));
  const q = {
    hasSeen: sql.prepare('SELECT 1 AS x FROM metric_seen WHERE event_id = ? OR event_id = ?'),
    markSeen: sql.prepare('INSERT INTO metric_seen (event_id, ts) VALUES (?, ?) ON CONFLICT(event_id) DO UPDATE SET ts = excluded.ts'),
    pruneSeen: sql.prepare('DELETE FROM metric_seen WHERE ts < ?'),
    add: sql.prepare('INSERT INTO metric_events (ts, day_key, event_code, numbers) VALUES (?, ?, ?, ?)'),
    pruneBefore: sql.prepare('DELETE FROM metric_events WHERE ts < ?'),
    since: sql.prepare('SELECT ts, day_key, event_code, numbers FROM metric_events WHERE ts >= ? ORDER BY id'),
    count: sql.prepare('SELECT COUNT(*) AS n FROM metric_events'),
  };
  return {
    minute: createSqliteWindow(sql, 'metric_minute'), day: createSqliteWindow(sql, 'metric_day'),
    secret: Buffer.from(sql.prepare('SELECT k FROM metric_key').get().k, 'hex'),
    hasSeen: (id, plain = id) => q.hasSeen.get(id, plain) !== undefined,
    markSeen: (id, ts) => { q.markSeen.run(id, ts); },
    pruneSeen: (before) => { q.pruneSeen.run(before); },
    add: (e) => { q.add.run(e.ts, e.dayKey, e.eventCode, JSON.stringify(e.numbers)); },
    pruneBefore: (before) => { q.pruneBefore.run(before); },
    since: (ts) => q.since.all(ts).map((r) => ({ ts: r.ts, dayKey: r.day_key, eventCode: r.event_code, numbers: JSON.parse(r.numbers) })),
    count: () => q.count.get().n,
    /** 여러 쓰기를 한 트랜잭션으로 */
    batch: (fn) => { sql.exec('BEGIN IMMEDIATE'); try { const out = fn(); sql.exec('COMMIT'); return out; } catch (e) { try { sql.exec('ROLLBACK'); } catch { /* 이미 끝남 */ } throw e; } },
    close: () => sql.close(),
    filePath,
  };
}

const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function createMetricsEndpoint({ now = () => Date.now(), ipOf = (req) => req.socket?.remoteAddress || '0.0.0.0', log = () => {}, store = createMemoryMetricsStore(), allowedOrigins = ALLOWED_ORIGINS } = {}) {
  const origins = new Set(allowedOrigins);
  const hash = (kind, v) => createHmac('sha256', store.secret).update(`${kind}:${v}`).digest('hex');
  const { minute, day } = store;
  const atomic = (fn) => (store.batch ? store.batch(fn) : fn());
  const keepMs = METRICS_LIMITS.keepDays * DAY_MS;

  const limit = (h) => atomic(() => {
    const t = now(), mi = Math.floor(t / 60000), d = dayKeyOf(t);
    minute.evict(mi); day.evict(d);
    if (minute.count(h, mi) >= METRICS_LIMITS.perMinute || day.count(h, d) >= METRICS_LIMITS.perDay) return false;
    minute.add(h, mi); day.add(h, d);
    return true;
  });

  /** 받은 사건을 넣는다 → { accepted, duplicates } */
  function ingest(events) {
    return atomic(() => {
      const t = now();
      store.pruneSeen(t - METRICS_LIMITS.dedupeMs);
      store.pruneBefore(t - keepMs);
      const d = dayKeyOf(t);
      let accepted = 0, duplicates = 0;
      for (const e of events) {
        const id = hash('ev', e.eventId);
        // 앞 판은 eventId를 평문으로 적었다. 판을 바꾼 뒤 24시간은 그 행도 중복으로 본다(정리되면 저절로 사라진다)
        if (store.hasSeen(id, e.eventId)) { duplicates += 1; continue; }
        store.markSeen(id, t);
        store.add({ ts: t, dayKey: d, eventCode: e.eventCode, numbers: e.numbers });
        accepted += 1;
      }
      return { accepted, duplicates };
    });
  }

  /** 30일 집계 리포트(지금부터 30일 밖 사건은 넣지 않는다) */
  function report() {
    const sessions = store.since(now() - keepMs).filter((e) => e.eventCode === 'session_summary');
    if (sessions.length < METRICS_LIMITS.minSessions) return { verdict: SAMPLE_SHORT, sessions: sessions.length };
    // 읽은 수는 read 또는 totalItems, 떨어진 수는 dropped 또는 (읽은 수 - keptCards). 재지 않은 표본과 분모 0은 빼고, 남는 것이 없으면 null
    const readOf = (n) => n.read ?? n.totalItems;
    const dropOf = (n) => n.dropped ?? (readOf(n) != null && n.keptCards != null ? Math.max(0, readOf(n) - n.keptCards) : undefined);
    const rate = (top, bottom) => {
      let a = 0, b = 0;
      for (const { numbers: n } of sessions) if (top(n) != null && bottom(n) > 0) { a += top(n); b += bottom(n); }
      return b ? a / b : null;
    };
    return {
      verdict: 'ok', sessions: sessions.length,
      rescueRate: rate((n) => n.rescued, dropOf),
      usefulRate: rate((n) => n.useful, (n) => n.cardsWithFeedback),
      medianDigestSec: median(sessions.map((e) => e.numbers.digestSec).filter((x) => typeof x === 'number')),
      dropRate: rate(dropOf, readOf),
    };
  }

  function corsHeaders(req) {
    const o = req.headers.origin;
    if (!origins.has(o)) return {};
    return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' };
  }
  const send = (req, res, status, body) => {
    res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin', ...corsHeaders(req) });
    res.end(body == null ? '' : JSON.stringify(body));
  };

  async function handle(req, res) {
    try {
      if (req.method === 'OPTIONS') return send(req, res, 204, null);
      if (req.method !== 'POST') throw fail(405, 'VALUE');
      if (req.headers.cookie != null) throw fail(400, 'VALUE');
      if (req.headers.origin != null && !origins.has(req.headers.origin)) throw fail(403, 'VALUE');
      if (!JSON_TYPE.test(String(req.headers['content-type'] || ''))) throw fail(415, 'VALUE');
      if (!limit(hash('ip', ipOf(req)))) throw fail(429, 'RATE_LIMIT');
      const raw = await new Promise((resolve, reject) => {
        const chunks = []; let n = 0;
        req.on('data', (c) => { n += c.length; if (n > METRICS_LIMITS.bodyBytes) { reject(fail(413, 'VALUE')); req.destroy(); } else chunks.push(c); });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', () => reject(fail(400, 'VALUE')));
      });
      let body;
      try { body = JSON.parse(raw); } catch { throw fail(400, 'VALUE'); }
      const events = validateMetrics(body);
      const r = ingest(events);
      log({ code: 'METRICS', n: r.accepted });
      return send(req, res, 200, r);
    } catch (e) {
      return send(req, res, e.status || 500, { errorCode: e.errorCode || 'VALUE' });
    }
  }

  return { handle, ingest, report, stored: () => store.count(), counterKeys: () => [...minute.keys(), ...day.keys()], store };
}

/** 단독 실행: node experiences/synk-filter/server/metrics-endpoint.mjs [포트] (Cloud Run은 PORT, 저장 파일은 METRICS_DB_PATH, 없으면 메모리) */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const store = process.env.METRICS_DB_PATH ? createSqliteMetricsStore(process.env.METRICS_DB_PATH) : createMemoryMetricsStore();
  const m = createMetricsEndpoint({ store, ipOf: (req) => trustedClientIp(req), log: (e) => console.log(JSON.stringify(e)) });
  const port = Number(process.env.PORT || process.argv[2] || 8080);
  http.createServer((req, res) => {
    const path = (req.url || '').split('?')[0];
    if (path !== '/filter/metrics') { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); return; }
    m.handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500, { 'Cache-Control': 'no-store' }); res.end(); });
  }).listen(port);
}
