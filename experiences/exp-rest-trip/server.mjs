// 기억의 소풍 체험 서버: 인터넷 없는 기관 프로그램실 LAN에서 도는 HTTP/HTTPS + WebSocket 한 벌
// 실행: node experiences/exp-rest-trip/server.mjs [--port 4178] [--host 127.0.0.1] [--tls-key key.pem --tls-cert cert.pem]

import http from 'node:http';
import https from 'node:https';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync, mkdirSync, existsSync, createReadStream } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  RestTripRoom, SafetyGate, DEFAULT_COURSES, HEARTBEAT_TIMEOUT_MS, calculateSeniorTripQuote, QuoteError, dayKey,
  validateSurveyBody, summarizeSurvey, stopReasonsOf, isSubmissionId, SURVEY_OPTIONS, SURVEY_WINDOW_DAYS, nextSafetyLock, lockHasSurvey,
} from './src/rest-engine.mjs';
import { attachWebSocket, OPEN } from './src/ws-minimal.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const PUBLIC_DIR = path.join(HERE, 'public');
const ENGINE_FILE = path.join(HERE, 'src', 'rest-engine.mjs');
const PARK_ASSETS = path.join(REPO, 'experiences', 'synk-park', 'assets');
const FONTS_DIR = path.join(PARK_ASSETS, 'fonts');
export const DEFAULT_DATA_FILE = path.join(HERE, '.data', 'rest-survey.sqlite');
export const BGM_FILE = path.join(REPO, 'docs', '홍보물', 'BGM', '따뜻_118.wav');
export const BGM_PATH = '/shared-bgm/rest-ambient.wav';
export const DEFAULT_PORT = 4178;
// 진행자 화면의 좌석별 QR 입장 카드가 쓰는 QR 생성기(런처와 같은 원본 파일 하나를 고정 주소로 내보낸다)
export const QR_MODULE_FILE = path.join(REPO, 'experiences', 'exp-launcher', 'src', 'qr-svg.mjs');
export const QR_MODULE_PATH = '/shared-qr/qr-svg.mjs';

// 저장소에 이미 있는 정본 자산을 복사하지 않고 고정 주소 하나에 파일 하나만 잇는다
export const PARK_ASSET_MAP = Object.freeze({
  '/shared-park/looks/A/scene.webp': path.join(PARK_ASSETS, 'looks', 'A', 'scene.webp'),
  '/shared-park/looks/A/depth.bin': path.join(PARK_ASSETS, 'looks', 'A', 'depth.bin'),
  '/shared-park/brief/show-village.webp': path.join(PARK_ASSETS, 'brief', 'show-village.webp'),
  '/shared-park/brief/show-river.webp': path.join(PARK_ASSETS, 'brief', 'show-river.webp'),
  '/shared-park/brief/bye.webp': path.join(PARK_ASSETS, 'brief', 'bye.webp'),
});
// 풍경 세 곳은 길 안내 체험이 이미 가진 실제 고궁과 한옥 사진을 그대로 쓴다(저작자 표시는 experiences/path-travel/places-v2.mjs)
const PLACES_DIR = path.join(REPO, 'experiences', 'path-travel', 'assets', 'places');
export const PLACE_ASSET_MAP = Object.freeze({
  '/shared-places/hanok.jpg': path.join(PLACES_DIR, 'bukchon-hanok.jpg'),
  '/shared-places/pavilion.jpg': path.join(PLACES_DIR, 'gyeongbokgung.jpg'),
  '/shared-places/walk.jpg': path.join(PLACES_DIR, 'changgyeonggung.jpg'),
});
export const SIWOO_PATH = '/shared-artist/siwoo.webp';
export const SIWOO_FILES = Object.freeze([
  path.join(REPO, 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'public', 'pulse-app', 'assets', 'request', 'model-scene-m08-l.webp'),
  path.join(REPO, 'experiences', 'path-cafe-vr', 'assets', 'cinema', 'poster_siwoo.webp'),
]);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.bin': 'application/octet-stream',
  '.wav': 'audio/wav', '.png': 'image/png', '.jpg': 'image/jpeg',
};

export { dayKey };

// ───── 익명 설문 저장소(SQLite WAL). 이름, 시각, 주소, 좌석 번호 없이 날짜와 보기 셋만 남긴다.
// 제출 번호는 원문 대신 SHA-256 해시만 남긴다(재전송 판정에만 쓴다).
const hashSubmissionId = (v) => createHash('sha256').update(v).digest('hex');
const SCHEMA = `
CREATE TABLE IF NOT EXISTS responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  answered_before_60d TEXT NOT NULL CHECK (answered_before_60d IN ('no', 'yes')),
  comfort_after TEXT NOT NULL,
  discomfort TEXT NOT NULL,
  submission_id TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  participants INTEGER NOT NULL CHECK (participants BETWEEN 1 AND 40),
  submission_id TEXT
);
CREATE TABLE IF NOT EXISTS safety_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  locked INTEGER NOT NULL CHECK (locked IN (0, 1)),
  source TEXT NOT NULL,
  reasons TEXT NOT NULL,
  at_ms INTEGER NOT NULL,
  cleared_at_ms INTEGER,
  lock_seq INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL DEFAULT '[]',
  cleared_response_id INTEGER NOT NULL DEFAULT 0
);`;
const SAFETY_COLUMNS = [
  ['lock_seq', "INTEGER NOT NULL DEFAULT 0"],
  ['sources', "TEXT NOT NULL DEFAULT '[]'"],
  ['cleared_response_id', 'INTEGER NOT NULL DEFAULT 0'],
];

const isSurveyReason = (r) => typeof r === 'string' && (r.startsWith('comfortAfter:') || r.startsWith('discomfort:'));
const MIGRATE_TABLES = { responses: ['answered_before_60d', 'comfort_after', 'discomfort'], sessions: ['participants'] };

// 원문으로 남은 제출 번호를 해시로 바꾼다. 하나라도 바꿨으면 true
// 같은 번호 계보(원문과 그 해시)를 한 묶음으로 모은 뒤 내용이 같은 줄끼리 합친다. 줄 순서와 무관하게 같은 결과가 나온다
function hashPlainSubmissionIds(db) {
  let rewrote = false;
  for (const [table, cols] of Object.entries(MIGRATE_TABLES)) {
    const put = db.prepare(`UPDATE ${table} SET submission_id = ? WHERE id = ?`);
    const del = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
    const buckets = new Map();
    for (const row of db.prepare(`SELECT id, submission_id AS raw, ${cols.join(', ')} FROM ${table} WHERE submission_id IS NOT NULL ORDER BY id ASC`).all()) {
      const isHex = /^[0-9a-f]{64}$/.test(row.raw);
      const key = isHex ? row.raw : hashSubmissionId(row.raw);
      let bucket = buckets.get(key);
      if (!bucket) buckets.set(key, (bucket = { key, rawPlain: null, rows: [] }));
      if (!isHex) bucket.rawPlain = row.raw;
      bucket.rows.push({ ...row, isHex });
    }
    for (const b of buckets.values()) {
      if (b.rawPlain === null && b.rows.length === 1) continue;
      rewrote = true;
      // 전화번호처럼 규격 밖의 번호는 원문도, 원문에서 바로 만든 해시도 남기지 않는다
      const valid = b.rawPlain === null ? true : isSubmissionId(b.rawPlain);
      const groups = [];
      const byContent = new Map();
      for (const r of b.rows) {
        const ck = JSON.stringify(cols.map((c) => r[c]));
        const g = byContent.get(ck);
        if (g) { g.dups.push(r); if (r.isHex) g.hasHex = true; }
        else { const ng = { keeper: r, dups: [], hasHex: r.isHex }; byContent.set(ck, ng); groups.push(ng); }
      }
      // 같은 내용은 먼저 들어온 한 줄만 남긴다. 고유 색인이 이미 있는 파일에서도 부딪히지 않도록 지우기부터 한다
      for (const g of groups) for (const dup of g.dups) del.run(dup.id);
      // 이미 해시로 받아 둔 내용을 대표로 삼고, 같은 번호의 다른 내용은 따로 떼어 둔다
      const primary = groups.find((g) => g.hasHex) ?? groups[0];
      for (const g of groups) if (g !== primary) put.run(hashSubmissionId(`conflict:${table}:${g.keeper.id}`), g.keeper.id);
      const primarySid = valid ? b.key : hashSubmissionId(`scrubbed:${table}:${primary.keeper.id}`);
      if (primary.keeper.raw !== primarySid) put.run(primarySid, primary.keeper.id);
    }
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${table}_submission ON ${table} (submission_id)`);
  }
  return rewrote;
}

function repairSafetyState(db, version) {
  db.exec("UPDATE safety_state SET lock_seq = 1 WHERE locked = 1 AND lock_seq = 0");
  db.exec("UPDATE safety_state SET sources = json_array(source) WHERE sources = '[]'");
  const row = db.prepare('SELECT locked, reasons, sources, cleared_at_ms AS clearedAt, cleared_response_id AS clearedId, lock_seq AS lockSeq FROM safety_state WHERE id = 1').get();
  if (!row) {
    // 안전 잠금 표가 생기기 전 판의 파일: 남아 있는 불편 응답으로 잠금을 되살려 다시 켜자마자 막는다
    const cards = db.prepare('SELECT comfort_after AS comfortAfter, discomfort FROM responses ORDER BY id').all();
    const reasons = [...new Set(cards.flatMap((r) => stopReasonsOf(r)))];
    if (reasons.length) {
      db.prepare(`INSERT INTO safety_state (id, locked, source, sources, reasons, at_ms, cleared_at_ms, lock_seq, cleared_response_id)
        VALUES (1, 1, 'survey', '["survey"]', ?, ?, NULL, 1, 0)`).run(JSON.stringify(reasons), Date.now());
    }
    return;
  }
  // 즉시 중단에 설문 사유가 합쳐졌는데 출처에는 설문이 빠진 앞선 판의 잠금을 바로잡는다
  let reasons = [], sources = null;
  try { reasons = JSON.parse(row.reasons); sources = JSON.parse(row.sources); } catch {} // 깨진 값은 읽을 때 잠긴 것으로 처리된다
  if (Array.isArray(reasons) && Array.isArray(sources) && reasons.some(isSurveyReason) && !sources.includes('survey')) {
    db.prepare('UPDATE safety_state SET sources = ? WHERE id = 1').run(JSON.stringify([...sources, 'survey']));
  }
  // 해제까지 끝난 앞선 판의 파일에는 해제 시점 응답 번호가 없다. 앞선 판에서도 불편 응답은 언제나 잠금을 함께 걸었으므로,
  // 풀린 상태로 남은 불편 카드는 그 해제 때 함께 해결된 것이다. 시계를 뒤로 고친 뒤 해제했어도 빠뜨리지 않는다
  if (version < 2 && row.locked === 0 && Number(row.clearedId) === 0) {
    const cards = db.prepare('SELECT id, day, comfort_after AS comfortAfter, discomfort FROM responses ORDER BY id ASC').all();
    if (row.clearedAt != null) {
      const clearedDay = dayKey(Number(row.clearedAt));
      const resolved = cards.reduce((max, r) => (r.day <= clearedDay || stopReasonsOf(r).length > 0 ? Math.max(max, r.id) : max), 0);
      db.prepare('UPDATE safety_state SET cleared_response_id = ? WHERE id = 1').run(resolved);
    } else {
      // 해제한 적이 없는데 풀린 채로 깨진 파일에 불편 카드가 남아 있으면 잠금을 되살린다
      const stopReasons = [...new Set(cards.flatMap((r) => stopReasonsOf(r)))];
      if (stopReasons.length) {
        db.prepare(`UPDATE safety_state SET locked = 1, source = 'survey', sources = '["survey"]', reasons = ?, lock_seq = ? WHERE id = 1`)
          .run(JSON.stringify(stopReasons), Math.max(Number(row.lockSeq) || 0, 1));
      }
    }
  }
}

/**
 * 앞선 판의 파일을 지금 규칙으로 옮긴다. user_version 1은 원문을 덮어썼지만 파일 청소가 아직인 상태, 2는 끝난 상태다.
 * 청소 도중 꺼져도 1이 남아 다음에 켤 때 이어서 끝낸다.
 */
function migrateStore(db, isFile) {
  let needsVacuum;
  db.exec('BEGIN IMMEDIATE');
  try {
    const version = Number(db.prepare('PRAGMA user_version').get().user_version) || 0;
    const rewrote = hashPlainSubmissionIds(db);
    repairSafetyState(db, version);
    needsVacuum = rewrote || version === 1;
    if (rewrote) db.exec('PRAGMA user_version = 1');
    else if (version === 0) db.exec('PRAGMA user_version = 2');
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  if (!needsVacuum || !isFile) return;
  try {
    db.exec('VACUUM');
    // 다른 연결이 파일을 쥐고 있으면 예외 없이 busy로 돌아온다. 그때는 1을 남겨 다음에 다시 청소한다
    if (Number(db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy) !== 0) throw new Error('다른 연결이 파일을 쓰고 있습니다');
    db.exec('PRAGMA user_version = 2');
  } catch (e) { console.error(`옛 제출 번호의 파일 청소를 마치지 못했습니다. 다음에 켤 때 다시 합니다: ${e.message}`); }
}

/**
 * @param {{ dataFile?: string|null }} opts dataFile이 null이면 ':memory:'(시험용), 빼면 DEFAULT_DATA_FILE
 */
export function createRestSurveyStore({ dataFile } = {}) {
  const file = dataFile === undefined ? DEFAULT_DATA_FILE : dataFile;
  if (typeof file === 'string') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(typeof file === 'string' ? file : ':memory:');
  db.exec('PRAGMA secure_delete = ON'); // 지우거나 덮어쓴 글자가 파일 빈 자리에 남지 않게 한다
  db.exec('PRAGMA busy_timeout = 2000');
  if (typeof file === 'string') {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
  }
  db.exec(SCHEMA);
  for (const table of ['responses', 'sessions']) {
    // 앞선 판에서 만든 파일에는 재전송 구분 칸이 없다
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === 'submission_id')) db.exec(`ALTER TABLE ${table} ADD COLUMN submission_id TEXT`);
  }
  // 앞선 판의 안전 잠금 표에는 잠금 차례, 출처 목록, 해제 시점 응답 번호 칸이 없다
  const safetyCols = new Set(db.prepare('PRAGMA table_info(safety_state)').all().map((c) => c.name));
  for (const [name, type] of SAFETY_COLUMNS) if (!safetyCols.has(name)) db.exec(`ALTER TABLE safety_state ADD COLUMN ${name} ${type}`);
  try { migrateStore(db, typeof file === 'string'); } catch (e) { db.close(); throw e; }
  const insResponse = db.prepare('INSERT INTO responses (day, answered_before_60d, comfort_after, discomfort, submission_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT (submission_id) DO NOTHING');
  const insSession = db.prepare('INSERT INTO sessions (day, participants, submission_id) VALUES (?, ?, ?) ON CONFLICT (submission_id) DO NOTHING');
  const SELECT_RESPONSE = 'SELECT answered_before_60d AS answeredBefore60d, comfort_after AS comfortAfter, discomfort FROM responses';
  const allResponses = db.prepare(`${SELECT_RESPONSE} ORDER BY id`);
  const windowResponses = db.prepare('SELECT id, answered_before_60d AS answeredBefore60d, comfort_after AS comfortAfter, discomfort FROM responses WHERE day BETWEEN ? AND ? ORDER BY id');
  const sameResponse = db.prepare(`${SELECT_RESPONSE} WHERE submission_id = ?`);
  const sameSession = db.prepare('SELECT participants FROM sessions WHERE submission_id = ?');
  const sumSessions = db.prepare('SELECT COALESCE(SUM(participants), 0) AS p FROM sessions WHERE day BETWEEN ? AND ?');
  const getSafetyRow = db.prepare('SELECT locked, source, sources, reasons, at_ms AS atMs, lock_seq AS lockSeq, cleared_response_id AS clearedResponseId FROM safety_state WHERE id = 1');
  const putSafety = db.prepare(`INSERT INTO safety_state (id, locked, source, sources, reasons, at_ms, cleared_at_ms, lock_seq) VALUES (1, 1, ?, ?, ?, ?, NULL, ?)
    ON CONFLICT (id) DO UPDATE SET locked = 1, source = excluded.source, sources = excluded.sources, reasons = excluded.reasons, at_ms = excluded.at_ms, cleared_at_ms = NULL, lock_seq = excluded.lock_seq`);
  // 이미 풀린 잠금은 다시 건드리지 않는다(처음 해제한 시각과 해제 시점 응답 번호를 지킨다)
  const offSafety = db.prepare('UPDATE safety_state SET locked = 0, cleared_at_ms = ?, cleared_response_id = (SELECT COALESCE(MAX(id), 0) FROM responses) WHERE id = 1 AND locked = 1 AND lock_seq = ?');
  let closed = false;
  let seqFloor = 0; // 저장에 실패해 메모리에만 남았던 잠금 번호. 다음 잠금은 이 번호도 건너뛴다

  // 최근 60일 관찰 창(오늘 포함)의 첫날과 마지막 날
  const windowOf = (nowMs) => [dayKey(nowMs - (SURVEY_WINDOW_DAYS - 1) * 86400_000), dayKey(nowMs)];
  const cumulativeParticipants = (nowMs = Date.now()) => Number(sumSessions.get(...windowOf(nowMs)).p);
  const lockOf = (r) => {
    const sources = JSON.parse(r.sources);
    return { lockSeq: Number(r.lockSeq), source: r.source, sources: sources.length ? sources : [r.source], reasons: JSON.parse(r.reasons), atMs: Number(r.atMs) };
  };
  // 잠금 걸기는 이 한 곳만 쓴다. 이미 열린 트랜잭션(설문 저장) 안이면 그 안에서, 아니면 스스로 묶는다
  function raiseLock({ source, reasons = [], atMs }) {
    const own = !db.isTransaction;
    if (own) db.exec('BEGIN IMMEDIATE');
    try {
      const row = getSafetyRow.get();
      const next = nextSafetyLock(row && row.locked === 1 ? lockOf(row) : null, Math.max(row ? Number(row.lockSeq) : 0, seqFloor), { source, reasons, atMs: Math.round(atMs) });
      putSafety.run(next.source, JSON.stringify(next.sources), JSON.stringify(next.reasons), next.atMs, next.lockSeq);
      if (own) db.exec('COMMIT');
      return next;
    } catch (e) { if (own) { try { db.exec('ROLLBACK'); } catch {} } throw e; }
  }
  const safetyStore = {
    load() { const r = getSafetyRow.get(); return r && r.locked === 1 ? lockOf(r) : null; },
    raise: raiseLock,
    // 번호가 같은 잠금만 한 문장으로 푼다. 확인과 해제 사이에 새 잠금이 끼어들 틈이 없다
    clear(lockSeq, nowMs) { return Number(offSafety.run(Math.round(nowMs), lockSeq).changes) > 0; },
    lastSeq: () => Number(getSafetyRow.get()?.lockSeq ?? 0),
    noteSeq(seq) { seqFloor = Math.max(seqFloor, seq); },
  };

  return {
    file: typeof file === 'string' ? file : null,
    safetyStore,
    /** 응답 한 장. 허용된 세 키 밖의 키가 하나라도 있으면 1바이트도 남기지 않고 400 */
    submit(body, nowMs = Date.now()) {
      const v = validateSurveyBody(body);
      if (!v.ok) return { status: 400, body: { ok: false, stored: false, error: v.error, fields: v.fields } };
      if (closed) return { status: 503, body: { ok: false, stored: false, error: 'store_closed' } };
      const reasons = stopReasonsOf(v.value);
      const result = { ok: true, stored: true, countedAsValid: v.value.answeredBefore60d !== 'yes', immediateStopTriggered: reasons.length > 0, reasons };
      const id = hashSubmissionId(body.submissionId);
      let added;
      db.exec('BEGIN IMMEDIATE');
      try {
        added = insResponse.run(dayKey(nowMs), v.value.answeredBefore60d, v.value.comfortAfter, v.value.discomfort, id).changes > 0;
        // 불편 응답과 안전 잠금은 함께 남거나 함께 남지 않는다
        if (added && reasons.length) raiseLock({ source: 'survey', reasons, atMs: nowMs });
        db.exec('COMMIT');
      } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
      if (added) return { status: 201, body: result };
      // 같은 번호로 다시 온 카드: 내용이 같으면 앞선 결과를 돌려주고, 다르면 조용히 버리지 않고 알린다
      const prev = sameResponse.get(id);
      if (Object.keys(v.value).some((k) => prev[k] !== v.value[k])) return { status: 409, body: { ok: false, stored: false, error: 'submission_conflict' } };
      return { status: 200, body: { ...result, deduplicated: true } };
    },
    /** 회차 참가 인원(누적 분모). 받는 키는 participants와 submissionId뿐이다 */
    addSession(body, nowMs = Date.now()) {
      if (!body || typeof body !== 'object' || Array.isArray(body)) return { status: 400, body: { ok: false, error: 'bad_body' } };
      const extra = Object.keys(body).filter((k) => k !== 'participants' && k !== 'submissionId');
      if (extra.length) return { status: 400, body: { ok: false, error: 'forbidden_field', fields: extra } };
      if (body.submissionId == null || !isSubmissionId(body.submissionId)) return { status: 400, body: { ok: false, error: 'bad_value', fields: ['submissionId'] } };
      const p = body.participants;
      if (!Number.isInteger(p) || p < 1 || p > 40) return { status: 400, body: { ok: false, error: 'bad_value', fields: ['participants'] } };
      const id = hashSubmissionId(body.submissionId);
      if (insSession.run(dayKey(nowMs), p, id).changes > 0) return { status: 201, body: { ok: true, cumulativeParticipants: cumulativeParticipants(nowMs) } };
      if (Number(sameSession.get(id).participants) !== p) return { status: 409, body: { ok: false, error: 'submission_conflict' } };
      return { status: 200, body: { ok: true, deduplicated: true, cumulativeParticipants: cumulativeParticipants(nowMs) } };
    },
    listResponses: () => allResponses.all().map((r) => ({ ...r })),
    cumulativeParticipants,
    /**
     * 최근 60일 응답과 참가 인원만 센다. 안전 잠금은 기간과 상관없이 풀릴 때까지 함께 알린다.
     * 불편 응답 수는 누적 그대로 보이되, 즉시 멈춤 경보는 리허설 통과로 풀린 뒤 새 불편 응답이 없으면 내린다.
     */
    summary({ nowMs = Date.now() } = {}) {
      const rows = windowResponses.all(...windowOf(nowMs));
      const s = summarizeSurvey(rows.map(({ id, ...r }) => r), cumulativeParticipants(nowMs));
      const lock = safetyStore.load();
      const clearedId = Number(getSafetyRow.get()?.clearedResponseId ?? 0);
      const unresolved = rows.some((r) => Number(r.id) > clearedId && stopReasonsOf(r).length > 0);
      return { ...s, immediateStopTriggered: unresolved || lockHasSurvey(lock), safetyLock: lock };
    },
    close() { if (!closed) { closed = true; db.close(); } },
  };
}

// ───── 작은 도우미
function newRoomId(rooms) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const id = 'RS' + Array.from(randomBytes(4), (x) => A[x % A.length]).join('');
    if (!rooms.has(id)) return id;
  }
}
function safeEq(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && timingSafeEqual(x, y);
}
const SEAT_RE = /^[1-4]$/;
const httpError = (status, code) => Object.assign(new Error(code), { status });

function readJson(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0, done = false; const chunks = [];
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) { done = true; reject(httpError(413, 'body_too_large')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      if (!chunks.length) return resolve({});
      let v;
      try { v = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reject(httpError(400, 'invalid_json')); }
      if (!v || typeof v !== 'object' || Array.isArray(v)) return reject(httpError(400, 'invalid_body'));
      resolve(v);
    });
    req.on('error', (e) => { if (!done) { done = true; reject(e); } });
  });
}

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(text);
}
function notFound(res) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('없는 주소입니다'); }

// 고정 파일 하나를 통째로 보낸다(요청 경로로 파일을 고르지 않는다)
async function sendFixedFile(res, file, method, cache = 'public, max-age=86400') {
  try {
    const st = await stat(file);
    if (!st.isFile()) return false;
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff',
    });
    res.end(method === 'HEAD' ? undefined : data);
    return true;
  } catch { return false; }
}

// 정해진 폴더 밖으로 나가는 경로를 막고 보낸다
async function serveFromDir(res, root, rel, method) {
  let decoded;
  try { decoded = decodeURIComponent(rel); } catch { return false; }
  if (decoded.includes('\0') || decoded.includes('\\')) return false;
  const file = path.resolve(root, '.' + path.posix.normalize('/' + decoded));
  if (!file.startsWith(root + path.sep)) return false;
  return sendFixedFile(res, file, method, 'no-cache');
}

// 배경음 하나를 Range(206)까지 받아 스트리밍한다
async function serveMedia(req, res, file, method, contentType) {
  let st;
  try { st = await stat(file); } catch { return false; }
  if (!st.isFile() || st.size <= 0) return false;
  const size = st.size;
  const headers = { 'Content-Type': contentType, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' };
  let start = 0, end = size - 1, status = 200;
  const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
  if (r && (r[1] || r[2])) {
    if (r[1]) { start = Number(r[1]); end = r[2] ? Math.min(Number(r[2]), size - 1) : size - 1; }
    else start = Math.max(0, size - Number(r[2]));
    if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return true; }
    status = 206; headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(status, headers);
  if (method === 'HEAD') { res.end(); return true; }
  // 듣던 기기가 도중에 연결을 끊어도 파일이 열린 채 남지 않게 스트림을 함께 닫는다
  const stream = createReadStream(file, { start, end });
  res.on('close', () => stream.destroy());
  stream.on('error', () => res.destroy()).pipe(res);
  return true;
}

/**
 * @param {{ tls?: {key, cert}, now?: () => number, tickMs?: number, dataFile?: string|null, bgmFile?: string, siwooFiles?: string[] }} options
 */
export function createRestTripServer(options = {}) {
  // 운영체제 시계가 보정돼도 480초 상한, 30초 휴식, 5초 두절 판정이 흔들리지 않게 단조 시계를 쓴다
  const baseWall = Date.now(), basePerf = performance.now();
  const monoNow = () => Math.round(baseWall + (performance.now() - basePerf));
  const now = options.now || monoNow;
  // 설문과 회차 날짜, 안전 해제 시각은 보정된 벽시계를 따른다(시험에서 now를 넣으면 둘 다 그 시계를 쓴다)
  const wallNow = options.wallNow || options.now || (() => Date.now());
  const rooms = new Map(); // id → { room, hostKey, sentRev, lostSentAtMs }
  const survey = createRestSurveyStore({ dataFile: options.dataFile });
  const safety = new SafetyGate(survey.safetyStore, { wallNow });
  const bgmFile = options.bgmFile || BGM_FILE;
  const siwooFiles = options.siwooFiles || SIWOO_FILES;
  let ws;
  let closing = null;

  const handler = async (req, res) => {
    const method = req.method;
    try {
      const url = new URL(req.url, 'http://local');
      const p = url.pathname;

      // ── 방
      if (p === '/api/rooms' && method === 'POST') {
        const body = await readJson(req);
        const extra = Object.keys(body).filter((k) => k !== 'courses');
        if (extra.length) return send(res, 400, { ok: false, error: 'forbidden_field', fields: extra });
        let room;
        const id = newRoomId(rooms);
        try { room = new RestTripRoom({ id, courses: body.courses ?? DEFAULT_COURSES, nowMs: now(), safety }); }
        catch (e) { return send(res, 400, { ok: false, error: e.message }); }
        const hostKey = randomBytes(12).toString('base64url');
        rooms.set(id, { room, hostKey, sentRev: 0, lostSentAtMs: null });
        return send(res, 201, { ok: true, id, hostKey, maxSeats: room.maxSeats, links: linksFor(id, hostKey) });
      }
      let m;
      if ((m = /^\/api\/rooms\/([A-Z0-9]{4,12})\/(view|action)$/.exec(p))) {
        const entry = rooms.get(m[1]);
        if (!entry) return send(res, 404, { ok: false, error: 'no_room' });
        if (m[2] === 'view' && method === 'GET') {
          const role = url.searchParams.get('role') || 'seat';
          if (!['host', 'seat', 'tv'].includes(role)) return send(res, 400, { ok: false, error: 'invalid_role' });
          if (role === 'host' && !safeEq(url.searchParams.get('key'), entry.hostKey)) return send(res, 403, { ok: false, error: 'host_key' });
          const seat = url.searchParams.get('seat') || '';
          if (role === 'seat' && !SEAT_RE.test(seat)) return send(res, 400, { ok: false, error: 'invalid_seat' });
          return send(res, 200, { ok: true, view: viewFor({ role, roomId: m[1], seat: role === 'seat' ? Number(seat) : null }, entry) });
        }
        if (m[2] === 'action' && method === 'POST') {
          const body = await readJson(req);
          const r = runAction(m[1], body.actor, body.key, body.action);
          return send(res, r.status, r.body);
        }
        return send(res, 405, { ok: false, error: 'method' });
      }

      // ── 기관 가견적
      if (p === '/api/quote' && method === 'POST') {
        const body = await readJson(req);
        try { return send(res, 200, calculateSeniorTripQuote(body)); }
        catch (e) {
          if (!(e instanceof QuoteError)) throw e;
          return send(res, 400, { ok: false, error: e.code, field: e.field ?? null, ...(e.fields && { fields: e.fields }), ...(e.minimumSupply && { minimumSupply: e.minimumSupply }) });
        }
      }

      // ── 무기명 질문지
      if (p === '/api/survey/responses' && method === 'POST') {
        const body = await readJson(req);
        const r = survey.submit(body, wallNow());
        if (r.status === 201 && r.body.immediateStopTriggered) stopAllForSurvey(r.body.reasons);
        return send(res, r.status, r.body);
      }
      if (p === '/api/survey/sessions' && method === 'POST') {
        const body = await readJson(req);
        const r = survey.addSession(body, wallNow());
        return send(res, r.status, r.body);
      }
      if (p === '/api/survey/summary' && method === 'GET') {
        // 분모는 등록된 회차 참가 인원만 쓴다. 주소로 바꿔 넣을 수 없다
        const extra = [...new Set(url.searchParams.keys())];
        if (extra.length) return send(res, 400, { ok: false, error: 'unknown_query', fields: extra });
        return send(res, 200, survey.summary({ nowMs: wallNow() }));
      }
      // ── 안전 잠금 풀기: 방이 없을 때도 원인 확인과 안전 리허설 통과를 남기고 연다
      if (p === '/api/safety/clear' && method === 'POST') {
        const body = await readJson(req);
        const extra = Object.keys(body).filter((k) => !['causeChecked', 'rehearsalPassed', 'lockSeq'].includes(k));
        if (extra.length) return send(res, 400, { ok: false, error: 'forbidden_field', fields: extra });
        const r = safety.clear(body);
        if (r.ok) for (const id of rooms.keys()) broadcastRoom(id);
        return send(res, r.ok ? 200 : 409, r);
      }
      if (p === '/api/survey/options' && method === 'GET') return send(res, 200, { ok: true, options: SURVEY_OPTIONS });
      if (p.startsWith('/api/')) return send(res, 404, { ok: false, error: 'not_found' });

      // ── 정적 파일
      if (method !== 'GET' && method !== 'HEAD') return send(res, 405, { ok: false, error: 'method' });
      if (p === '/engine/rest-engine.mjs') { if (await sendFixedFile(res, ENGINE_FILE, method, 'no-cache')) return; return notFound(res); }
      if (p.startsWith('/shared-qr/')) {
        if (p === QR_MODULE_PATH && await sendFixedFile(res, QR_MODULE_FILE, method, 'no-cache')) return;
        return notFound(res);
      }
      if (p.startsWith('/shared-fonts/')) {
        const name = p.slice('/shared-fonts/'.length);
        if (/^[A-Za-z0-9_-]+\.woff2$/.test(name) && await serveFromDir(res, FONTS_DIR, name, method)) return;
        return notFound(res);
      }
      if (p.startsWith('/shared-park/')) {
        const file = Object.hasOwn(PARK_ASSET_MAP, p) ? PARK_ASSET_MAP[p] : null;
        if (file && await sendFixedFile(res, file, method)) return;
        return notFound(res);
      }
      if (p.startsWith('/shared-places/')) {
        const file = Object.hasOwn(PLACE_ASSET_MAP, p) ? PLACE_ASSET_MAP[p] : null;
        if (file && await sendFixedFile(res, file, method)) return;
        return notFound(res);
      }
      if (p.startsWith('/shared-artist/')) {
        if (p === SIWOO_PATH) {
          const file = siwooFiles.find((f) => existsSync(f));
          if (file && await sendFixedFile(res, file, method)) return;
        }
        return notFound(res);
      }
      if (p.startsWith('/shared-bgm/')) {
        if (p === BGM_PATH && await serveMedia(req, res, bgmFile, method, 'audio/wav')) return;
        return notFound(res);
      }
      const rel = p === '/' ? 'index.html' : p.slice(1);
      if (await serveFromDir(res, PUBLIC_DIR, rel, method)) return;
      notFound(res);
    } catch (e) {
      if (res.headersSent) { res.destroy(); return; }
      if (e instanceof TypeError && e.code === 'ERR_INVALID_URL') return send(res, 400, { ok: false, error: 'bad_url' });
      send(res, e.status || 500, { ok: false, error: e.status ? e.message : 'server_error' });
    }
  };

  const server = options.tls ? https.createServer({ key: options.tls.key, cert: options.tls.cert }, handler) : http.createServer(handler);

  function linksFor(id, hostKey) {
    return {
      host: `/?room=${id}&role=host&key=${hostKey}`,
      seats: Object.fromEntries([1, 2, 3, 4].map((n) => [n, `/?room=${id}&role=seat&seat=${n}`])),
      tv: `/?room=${id}&role=tv`,
    };
  }

  function presenceOf(roomId) {
    const out = { host: 0, tv: 0, seats: { 1: 0, 2: 0, 3: 0, 4: 0 } };
    for (const c of ws.clients) {
      if (c.roomId !== roomId) continue;
      if (c.role === 'host') out.host++;
      else if (c.role === 'tv') out.tv++;
      else if (c.role === 'seat' && !c.seatReleased) out.seats[c.seat]++;
    }
    return out;
  }
  const hostConnected = (roomId) => { for (const c of ws.clients) if (c.roomId === roomId && c.role === 'host') return true; return false; };

  function viewFor(conn, entry) {
    const isSeat = conn.role === 'seat';
    // 좌석은 자기 번호로 조회한다(2부 도중 안부 확인 전 좌석은 휴식 막으로 받는다)
    const v = entry.room.getView(now(), { role: conn.role, seat: isSeat ? Number(conn.seat) : null });
    if (conn.role === 'host') { v.presence = presenceOf(conn.roomId); v.links = linksFor(entry.room.id, entry.hostKey); }
    if (isSeat) v.seat = conn.seat;
    return v;
  }

  // 같은 방의 기기마다 먼저 알릴 일(events)과 그 기기 몫의 화면을 보낸다
  function broadcastRoom(roomId, ...events) {
    const entry = rooms.get(roomId);
    if (!entry) return 0;
    const { room } = entry;
    const t = now();
    room.tick(t);
    // 두절 판정은 조회나 늦은 신호가 먼저 잡기도 하므로, 어느 길로 왔든 한 번만 알린다
    if (room.hostDisconnectedVeil && entry.lostSentAtMs !== room.haltedAtMs) {
      entry.lostSentAtMs = room.haltedAtMs;
      events.unshift({ type: 'host_lost', hostDisconnectedVeil: true, muted: true, serverNowMs: t });
    }
    entry.sentRev = room.rev;
    let n = 0;
    for (const c of ws.clients) {
      if (c.roomId !== roomId) continue;
      for (const e of events) c.sendJson(e);
      c.sendJson({ type: 'state', view: viewFor(c, entry) });
      n++;
    }
    return n;
  }

  function runAction(roomId, actor, key, action) {
    const entry = rooms.get(roomId);
    if (!entry) return { status: 404, body: { ok: false, error: 'no_room' } };
    if (actor !== 'host' || !safeEq(key, entry.hostKey)) return { status: 403, body: { ok: false, error: 'host_only' } };
    const t = now();
    noteHost(entry, t);
    const lockBefore = JSON.stringify(safety.lock);
    const result = entry.room.apply('host', action, t);
    broadcastRoom(roomId, ...(result.ok && action.type === 'emergency_stop' ? [emergencyEvent(t)] : []));
    // 안전 잠금은 서버 전체에 걸리므로, 바뀌었으면 열려 있는 다른 방의 진행자와 기기에도 바로 알린다
    if (JSON.stringify(safety.lock) !== lockBefore) for (const id of rooms.keys()) if (id !== roomId) broadcastRoom(id);
    return { status: result.ok ? 200 : (result.error === 'unknown_action' ? 400 : 409), body: result };
  }

  const emergencyEvent = (t) => ({ type: 'emergency_stop', veilActive: true, muted: true, serverNowMs: t });
  // 이미 5초를 넘긴 늦은 신호가 보호 중단을 덮어쓰지 못하게, 먼저 시각을 판정한 뒤 심장박동을 적는다
  function noteHost(entry, t) { entry.room.tick(t); entry.room.noteHostHeartbeat(t); }

  // 질문지 불편 응답: 재생 중인 모든 방을 그 자리에서 멈추고 좌석, TV, 진행자 모두에게 알린다.
  // 다음 시작은 저장소에 남은 안전 잠금이 막는다(나중에 만든 방도 같다).
  function stopAllForSurvey(reasons) {
    const t = now();
    for (const [id, entry] of rooms) {
      const halted = entry.room.haltForSurvey(t);
      broadcastRoom(id, ...(halted ? [emergencyEvent(t)] : []), { type: 'survey_stop_alert', reasons, serverNowMs: t });
    }
  }

  // 좌석 연결 하나를 방에서 내린다(두 번 내리지 않는다). 다시 붙으면 안부 확인을 새로 받는다
  function releaseSeat(conn) {
    if (conn.role !== 'seat' || conn.seatReleased) return;
    conn.seatReleased = true;
    rooms.get(conn.roomId)?.room.disconnectSeat(conn.seat, now());
  }

  // 같은 좌석 번호에 이미 살아 있는 연결이 있는가. 5초 넘게 아무 신호가 없는 연결은 끊긴 것으로 보고 치운다
  // (무선이 잠깐 끊긴 헤드셋이 제자리로 돌아오지 못하는 일을 막는다).
  function seatTaken(roomId, seat) {
    let taken = false;
    for (const c of ws.clients) {
      if (c.roomId !== roomId || c.role !== 'seat' || c.seat !== seat || c.readyState !== OPEN || c.seatReleased) continue;
      if (now() - c.lastSeenAtMs >= HEARTBEAT_TIMEOUT_MS) { releaseSeat(c); c.terminate(); }
      else taken = true;
    }
    return taken;
  }

  ws = attachWebSocket(server, {
    path: '/ws',
    verify(req, url) {
      const entry = rooms.get(url.searchParams.get('room') || '');
      if (!entry) return 404;
      // 점검용 우회 연결은 두지 않는다. 모든 좌석은 1~4번 자리 하나씩만 쓴다
      if (url.searchParams.has('debug')) return 400;
      const role = url.searchParams.get('role') || '';
      if (role === 'host') return safeEq(url.searchParams.get('key'), entry.hostKey) ? 0 : 403;
      if (role === 'tv') return 0;
      if (role !== 'seat') return 400;
      const seat = url.searchParams.get('seat') || '';
      if (!SEAT_RE.test(seat)) return 400;
      return seatTaken(url.searchParams.get('room'), Number(seat)) ? 409 : 0;
    },
    onConnection(conn, req, url) {
      const roomId = url.searchParams.get('room');
      const entry = rooms.get(roomId);
      conn.roomId = roomId;
      conn.role = url.searchParams.get('role');
      conn.seat = conn.role === 'seat' ? Number(url.searchParams.get('seat')) : null;
      conn.lastSeenAtMs = now();
      const hostKey = url.searchParams.get('key');
      if (conn.role === 'host') noteHost(entry, now());
      const recheck = conn.role === 'seat' && entry.room.connectSeat(conn.seat, now());
      conn.on('message', (text) => {
        conn.lastSeenAtMs = now();
        let msg; try { msg = JSON.parse(text); } catch { return; }
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') {
          // 진행자 심장박동은 진행자 연결에서 온 것만 센다
          if (conn.role === 'host') { noteHost(entry, now()); if (entry.room.rev !== entry.sentRev) broadcastRoom(roomId); }
          conn.sendJson({ type: 'pong', t: msg.t, serverNowMs: now() });
          return;
        }
        if (msg.type === 'action' && msg.action && typeof msg.action === 'object') {
          if (conn.role !== 'host') { conn.sendJson({ type: 'result', id: msg.id, ok: false, error: 'host_only' }); return; }
          const r = runAction(roomId, 'host', hostKey, msg.action);
          conn.sendJson({ type: 'result', id: msg.id, action: msg.action.type, ...r.body });
        }
      });
      conn.on('close', () => { releaseSeat(conn); tickRoom(roomId); broadcastRoom(roomId); });
      broadcastRoom(roomId, ...(recheck ? [{ type: 'mid_check_invalidated', seat: conn.seat, serverNowMs: now() }] : []));
    },
  });

  function tickRoom(roomId) {
    const entry = rooms.get(roomId);
    if (!entry) return;
    entry.room.tick(now(), { hostConnected: hostConnected(roomId) });
    // HTTP 조회가 먼저 바꿔 놓은 단계도 놓치지 않고 모두에게 알린다
    if (entry.room.rev !== entry.sentRev) broadcastRoom(roomId);
  }

  // 225초 중간 휴식, 480초 종료, 진행자 두절 보호막은 아무도 누르지 않아도 서버가 판정해 알린다
  const ticker = setInterval(() => { for (const id of rooms.keys()) tickRoom(id); }, options.tickMs || 100);
  ticker.unref?.();

  return {
    server, rooms, survey, safety,
    get ws() { return ws; },
    broadcastRoom, tickRoom,
    listen(port = DEFAULT_PORT, host = '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          const a = server.address();
          const h = host.includes(':') ? `[${host}]` : host;
          resolve({ port: a.port, host, url: `${options.tls ? 'https' : 'http'}://${h}:${a.port}`, wsUrl: `${options.tls ? 'wss' : 'ws'}://${h}:${a.port}/ws` });
        });
      });
    },
    close() {
      if (closing) return closing;
      clearInterval(ticker);
      ws.closeAll();
      for (const c of ws.clients) c.terminate();
      closing = new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.(); }).then(() => survey.close());
      return closing;
    },
  };
}

export function parseArgs(argv) {
  const o = { port: DEFAULT_PORT, host: '127.0.0.1' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = argv[i + 1];
    if (a === '--port') { o.port = Number(v); i++; }
    else if (a === '--host') { o.host = v; i++; }
    else if (a === '--tls-key') { o.key = v; i++; }
    else if (a === '--tls-cert') { o.cert = v; i++; }
  }
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const o = parseArgs(process.argv.slice(2));
  if (Boolean(o.key) !== Boolean(o.cert)) { console.error('--tls-key와 --tls-cert는 함께 넣어 주세요.'); process.exit(2); }
  const tls = o.key ? { key: readFileSync(o.key), cert: readFileSync(o.cert) } : undefined;
  const app = createRestTripServer({ tls });
  const { url } = await app.listen(o.port, o.host).catch(async (e) => { await app.close(); throw e; });
  console.log(`기억의 소풍 체험 서버: ${url}/`);
  console.log(`진행자 제어판: ${url}/?role=host`);
  if (!tls) console.log('헤드셋 몰입 보기는 HTTPS가 필요합니다. --tls-key와 --tls-cert로 다시 켜 주세요.');
  const stop = () => app.close().then(() => process.exit(0));
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
