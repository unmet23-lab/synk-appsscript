'use strict';
/**
 * 오리진 판 카드의 공유 원자 선점(2026-12-07 Wave 2A). 서로 다른 워크트리 · 프로세스의 구현 회차가 같은 장을 함께 집지 않게,
 * 공용 작업본의 SQLite 한 파일(node:sqlite DatabaseSync)에 BEGIN IMMEDIATE 트랜잭션(OS 파일 잠금)으로 선점을 적는다.
 *
 *   선점하기({ dbPath, cardId, owner, track, ttlMs, nowMs })  → { ok: true, cardId, owner, lease_id, lease_version, expires_at, 승계, 갱신 } | { ok: false, holder }
 *     새로 집거나 승계하면 고유 lease_id를 새로 낸다(갱신은 같은 lease_id를 지킨다). 실패 롤백은 이 lease_id로 푼다.
 *     비었으면 lease_version 1로 집는다. 같은 owner가 다시 부르면 만료를 늘린다(갱신). 만료된 선점은 lease_version + 1로 승계한다.
 *     살아 있는 다른 owner가 쥐고 있으면 즉시 거절한다(holder에 owner · track · lease_version · expires_at).
 *   체크포인트({ dbPath, cardId, owner, checkpoint, ttlMs, nowMs })  → { ok, holder? }  쥔 owner만 남긴다. 만료도 다시 늘린다.
 *   해제하기({ dbPath, cardId, owner, leaseId, force, nowMs })  → { ok, released, 지움 } | { ok: false, released: false, reason: 'OWNER_MISMATCH', holder }
 *     살아 있는(미만료) 선점은 force가 아니면 leaseId나 owner가 맞을 때만 푼다. 다른 살아 있는 주인의 선점은 절대 지우지 않는다.
 *     만료된 선점은 누가 불러도 정리한다. 선점해제(cardId, { dbPath, owner, leaseId, force })는 같은 일의 다른 꼴이다.
 *   선점목록({ dbPath, nowMs })  → 살아 있는 선점 [{ card_id, owner, track, lease_version, acquired_at, expires_at, checkpoint }]
 *   원장전부읽기({ dbPath })  → { card_states, leases } 두 표의 모든 행(만료 포함). 읽기 전용으로 열고 파일 · 표를 만들지 않는다.
 *
 * 장의 마지막 상태 원장(card_states, 2026-12-07 Wave 2 r2 P1-3): 오래된 워크트리는 판 파일이 낡아 이미 검수중 · 반영됨으로 간 장을
 * 기획됨으로 알고 다시 집을 수 있다. 그래서 상태를 옮길 때마다 공유 원장에 마지막 상태와 늘어나는 version을 남기고, 선점하기에
 * 앞상태(이 워크트리가 아는 지금 상태)를 주면 같은 BEGIN IMMEDIATE 안에서 대조한다.
 *   선점하기({ …, 앞상태, 다시 })  → 공유 상태가 검수중 · 반영됨 · 닫음 · 보류 · 버림이고 앞상태와 다르면 { ok: false, reason: 'STALE_CARD_STATE', state }.
 *     다시(--다시)면 공유 상태가 없거나 검수중 · 반영됨일 때만 받는다. 받으면 card_states를 만드는중으로 올린다.
 *   카드상태기록({ dbPath, cardId, status, owner, nowMs })  → { card_id, status, version, owner, updated_at }(version + 1)
 *   카드상태보기({ dbPath, cardId })  → 그 행이나 null
 *   카드상태전환({ dbPath, cardId, status, owner, 앞상태, nowMs })  → 기획됨 · 설계중으로 옮길 때 공유가 이미 만드는중 · 검수중 · 반영됨 · 닫음이고
 *     앞상태와 다르면 { ok: false, reason: 'STALE_CARD_STATE' }(덮어쓰지 않는다), 아니면 같은 트랜잭션에서 적고 { ok: true, 카드상태, 앞카드상태 }.
 *   적기 --이어받음은 선점하기에 앞상태 '만드는중'을 주어, 공유가 검수중 · 반영됨 · 닫음 · 보류 · 버림이면 새 임대를 내지 않는다(STALE_CARD_STATE).
 *
 * 자리: 옵션 dbPath > 환경변수 SYNK_ORIGIN_LEASE_DB > <공용 작업본>/.tmp/오리진/선점.sqlite. 시험은 dbPath나 환경변수로 따로 둔다.
 * 기본 만료는 3시간(180분, 한 회차 한도 2시간 + 여유)이다. 시각은 모두 ms 정수다.
 * 시험: node --test tests/wave2_e2e_rehearsal.test.js
 */
const fs = require('node:fs');
const path = require('node:path');

const 기본만료ms = 180 * 60 * 1000;
const 기다림ms = 5000;

function 기본경로() {
  if (process.env.SYNK_ORIGIN_LEASE_DB) return path.resolve(process.env.SYNK_ORIGIN_LEASE_DB);
  const { 공용작업본 } = require('./공용작업본.js');
  return path.join(공용작업본(path.resolve(__dirname, '..', '..')), '.tmp', '오리진', '선점.sqlite');
}

function 열기(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  const 자리 = path.resolve(dbPath || 기본경로());
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  const db = new DatabaseSync(자리, { timeout: 기다림ms });
  db.exec(`PRAGMA busy_timeout = ${기다림ms};`);
  db.exec(`CREATE TABLE IF NOT EXISTS leases (
    card_id TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    track TEXT,
    lease_version INTEGER NOT NULL,
    acquired_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    checkpoint TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS card_states (
    card_id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    owner TEXT,
    updated_at TEXT NOT NULL
  )`);
  // 옛 원장(lease_id 칸이 없음)은 칸을 더한다. 두 회차가 함께 더하려 하면 뒤 회차의 duplicate column 오류는 무시한다.
  const 칸들 = db.prepare('PRAGMA table_info(leases)').all().map((r) => r.name);
  if (!칸들.includes('lease_id')) {
    try { db.exec('ALTER TABLE leases ADD COLUMN lease_id TEXT'); } catch (e) { if (!/duplicate column/i.test(String(e?.message))) throw e; }
  }
  return db;
}

/** db를 열고 BEGIN IMMEDIATE로 감싼 일을 한 번 한다. 던지면 되돌리고, 늘 닫는다. */
function 트랜잭션(dbPath, 일) {
  const db = 열기(dbPath);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = 일(db);
      db.exec('COMMIT');
      return r;
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* 이미 풀렸다 */ }
      throw e;
    }
  } finally {
    db.close();
  }
}

const 글값 = (이름, v) => {
  if (typeof v !== 'string' || !v.trim()) throw new TypeError(`${이름}이 필요하다`);
  return v.trim();
};
const 시각 = (v) => (Number.isFinite(v) ? Math.trunc(v) : Date.now());
const 행 = (r) => (r ? { card_id: r.card_id, owner: r.owner, track: r.track ?? null, lease_id: r.lease_id ?? null, lease_version: Number(r.lease_version), acquired_at: Number(r.acquired_at), expires_at: Number(r.expires_at), checkpoint: r.checkpoint ?? null } : null);
const 새아이디 = () => require('node:crypto').randomUUID();
const 쥔이 = (앞) => ({ owner: 앞.owner, track: 앞.track, lease_id: 앞.lease_id, lease_version: 앞.lease_version, expires_at: 앞.expires_at });

const 상태행 = (r) => (r ? { card_id: r.card_id, status: r.status, version: Number(r.version), owner: r.owner ?? null, updated_at: r.updated_at } : null);
const 상태읽기 = (db, id) => 상태행(db.prepare('SELECT * FROM card_states WHERE card_id = ?').get(id));
function 상태쓰기(db, id, status, owner, 지금) {
  const 앞 = 상태읽기(db, id);
  const version = 앞 ? 앞.version + 1 : 1;
  const 때 = new Date(지금).toISOString();
  db.prepare(`INSERT INTO card_states (card_id, status, version, owner, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(card_id) DO UPDATE SET status = excluded.status, version = excluded.version, owner = excluded.owner, updated_at = excluded.updated_at`)
    .run(id, status, version, owner ?? null, 때);
  return { card_id: id, status, version, owner: owner ?? null, updated_at: 때 };
}
// --다시로 만드는중에 돌아올 수 있는 공유 상태(검수 지적 · 반영 뒤 지적).
const 다시받는상태 = new Set(['검수중', '반영됨']);
// 일반 진입(--다시 아님)에서 공유 원장에 이 상태가 남아 있고 이 워크트리가 다른 상태로 알면 낡은 워크트리다.
const 앞선상태 = new Set(['검수중', '반영됨', '닫음', '보류', '버림']);

/**
 * 앞상태(이 워크트리가 아는 상태)와 공유 원장의 마지막 상태를 대조한다. 낡았으면 거절 글, 아니면 null.
 * 공유 상태가 없으면(옛 장 · 처음 쓰는 원장) 막지 않는다. 공유 상태가 만드는중이면 선점(leases)이 가린다(만료면 승계).
 */
function 낡은상태(공유, 앞상태, 다시) {
  if (!공유) return null;
  if (다시) return 다시받는상태.has(공유.status) ? null : `공유 상태가 ${공유.status}라 --다시로 돌아올 수 없다(검수중 · 반영됨에서만 돌아온다)`;
  // 이어받음(앞상태 만드는중, 검수 r4 P1-3): 공유 상태가 있는데 만드는중이 아니면(설계중 · 기획됨 · 검수중 · 반영됨 · 닫음 · 보류 · 버림)
  // 이 워크트리의 만드는중 사본은 낡았다 — 설계중으로 되돌아간 장을 오래된 만드는중 사본이 이어받아 다시 만드는중으로 올리지 못한다.
  if (앞상태 === '만드는중' && 공유.status !== '만드는중') {
    return `이 워크트리는 이 장을 만드는중으로 알지만 공유 원장의 마지막 상태는 ${공유.status}(${공유.version}판, ${공유.owner || '누군지 모름'})라 이어받지 않는다`;
  }
  // 앞선 상태(만드는 손을 뗀 뒤의 상태)만 막는다. 설계중 · 유호님께 · 기획됨은 장이 다시 기획으로 돌아간 것이라 판 파일이 더 새로울 수 있다.
  if (공유.status === 앞상태 || !앞선상태.has(공유.status)) return null;
  return `이 워크트리는 이 장을 ${앞상태}로 알지만 공유 원장의 마지막 상태는 ${공유.status}(${공유.version}판, ${공유.owner || '누군지 모름'})다`;
}

function 선점하기({ dbPath, cardId, owner, track = null, ttlMs = 기본만료ms, nowMs, 앞상태, 다시 = false } = {}) {
  const id = 글값('cardId', cardId), 누가 = 글값('owner', owner);
  const 지금 = 시각(nowMs), 만료 = 지금 + (Number.isFinite(ttlMs) && ttlMs > 0 ? Math.trunc(ttlMs) : 기본만료ms);
  const 상태봄 = typeof 앞상태 === 'string' && 앞상태 !== '';
  return 트랜잭션(dbPath, (db) => {
    let 앞카드상태 = null;
    if (상태봄) {
      앞카드상태 = 상태읽기(db, id);
      const 까닭 = 낡은상태(앞카드상태, 앞상태, 다시 === true);
      if (까닭) return { ok: false, cardId: id, reason: 'STALE_CARD_STATE', state: 앞카드상태, 까닭 };
    }
    const r = 선점잡기(db, { id, 누가, track, 지금, 만료 });
    if (r.ok && 상태봄) { r.카드상태 = 상태쓰기(db, id, '만드는중', 누가, 지금); r.앞카드상태 = 앞카드상태; }
    return r;
  });
}

function 선점잡기(db, { id, 누가, track, 지금, 만료 }) {
  const 앞 = 행(db.prepare('SELECT * FROM leases WHERE card_id = ?').get(id));
  if (!앞) {
    const leaseId = 새아이디();
    db.prepare('INSERT INTO leases (card_id, owner, track, lease_id, lease_version, acquired_at, expires_at, checkpoint) VALUES (?, ?, ?, ?, 1, ?, ?, NULL)').run(id, 누가, track, leaseId, 지금, 만료);
    return { ok: true, cardId: id, owner: 누가, lease_id: leaseId, lease_version: 1, expires_at: 만료, 승계: false, 갱신: false };
  }
  if (앞.owner === 누가 && 앞.expires_at > 지금) {
    const leaseId = 앞.lease_id || 새아이디();
    db.prepare('UPDATE leases SET expires_at = ?, track = COALESCE(?, track), lease_id = ? WHERE card_id = ?').run(만료, track, leaseId, id);
    return { ok: true, cardId: id, owner: 누가, lease_id: leaseId, lease_version: 앞.lease_version, expires_at: 만료, 승계: false, 갱신: true };
  }
  if (앞.expires_at > 지금) return { ok: false, cardId: id, holder: 쥔이(앞) };
  const 판 = 앞.lease_version + 1;
  const leaseId = 새아이디();
  db.prepare('UPDATE leases SET owner = ?, track = ?, lease_id = ?, lease_version = ?, acquired_at = ?, expires_at = ?, checkpoint = NULL WHERE card_id = ? AND lease_version = ?')
    .run(누가, track, leaseId, 판, 지금, 만료, id, 앞.lease_version);
  return { ok: true, cardId: id, owner: 누가, lease_id: leaseId, lease_version: 판, expires_at: 만료, 승계: true, 갱신: false, 앞주인: 앞.owner };
}

// 검수 r4 P1-3: 보류 · 버림도 오래된 설계중 · 기획됨 사본이 덮어쓰지 못한다(이 워크트리도 보류로 알아 정당하게 보류를 푸는 경우만 지나간다).
const 기획뒤상태 = new Set(['만드는중', '검수중', '반영됨', '닫음', '보류', '버림']);

/**
 * 공유 상태 전환을 검증하고 적는다(한 BEGIN IMMEDIATE 안). 기획됨 · 설계중으로 옮기는데 공유 card_states가 이미 만드는중 · 검수중 · 반영됨 · 닫음 · 보류 · 버림이고
 * 이 워크트리가 아는 앞상태와 다르면(오래된 설계중 · 기획됨 사본) 덮어쓰지 않고 { ok: false, reason: 'STALE_CARD_STATE', state, 까닭 }.
 * 정당한 되돌림(공유도 검수중인 장을 검수중 → 설계중)은 공유 상태가 앞상태와 같으니 지나간다. 받으면 { ok: true, 카드상태, 앞카드상태 }.
 */
function 카드상태전환({ dbPath, cardId, status, owner = null, 앞상태, nowMs } = {}) {
  const id = 글값('cardId', cardId), 상태 = 글값('status', status);
  return 트랜잭션(dbPath, (db) => {
    const 앞카드상태 = 상태읽기(db, id);
    // 검수 r5 P1-2: 기획 쪽만이 아니라 모든 전환에서 대조한다. 공유 상태가 기획 뒤(만드는중 · 검수중 · 반영됨 · 닫음 · 보류 · 버림)이거나
    // 이 워크트리가 만드는중 · 검수중으로 아는데 공유 상태가 다르면 낡은 사본이다(오래된 만드는중 사본이 공유 보류 · 버림을 검수중으로 덮지 않게).
    if (앞카드상태 && 앞카드상태.status !== 앞상태 && (기획뒤상태.has(앞카드상태.status) || 앞상태 === '만드는중' || 앞상태 === '검수중')) {
      return {
        ok: false, cardId: id, reason: 'STALE_CARD_STATE', state: 앞카드상태,
        까닭: `이 워크트리는 이 장을 ${앞상태 || '모름'}으로 알지만 공유 원장의 마지막 상태는 ${앞카드상태.status}(${앞카드상태.version}판, ${앞카드상태.owner || '누군지 모름'})라 ${상태}로 덮어쓰지 않는다`,
      };
    }
    return { ok: true, cardId: id, 카드상태: 상태쓰기(db, id, 상태, typeof owner === 'string' ? owner.trim() || null : null, 시각(nowMs)), 앞카드상태 };
  });
}

/** 장의 마지막 상태를 공유 원장에 적는다(version + 1). 상태를 옮긴 회차가 판 파일을 쓴 뒤 부른다. */
function 카드상태기록({ dbPath, cardId, status, owner = null, nowMs } = {}) {
  const id = 글값('cardId', cardId), 상태 = 글값('status', status);
  return 트랜잭션(dbPath, (db) => 상태쓰기(db, id, 상태, typeof owner === 'string' ? owner.trim() || null : null, 시각(nowMs)));
}

/**
 * 판 파일 쓰기가 실패했을 때 이 회차가 올린 공유 상태만 되돌린다(CAS · 검수 Astra P1). 한 BEGIN IMMEDIATE 안에서 지금 행을 읽어
 * 그 version이 이 회차가 쓴 expectedVersion과 다르면(그 사이 다른 회차가 전환했으면) 아무것도 바꾸지 않고 { ok: false, reverted: false, reason: 'VERSION_CHANGED', state }.
 * 같을 때만: 앞카드상태가 있으면 그 status · owner로 되돌리고(version + 1), 없으면 그 행을 지운다(처음 쓴 공유 상태였다).
 */
function 카드상태되돌리기({ dbPath, cardId, expectedVersion, 앞카드상태 = null, nowMs } = {}) {
  const id = 글값('cardId', cardId);
  return 트랜잭션(dbPath, (db) => {
    const 지금행 = 상태읽기(db, id);
    if (!지금행 || 지금행.version !== expectedVersion) return { ok: false, cardId: id, reverted: false, reason: 'VERSION_CHANGED', state: 지금행 };
    if (앞카드상태 && typeof 앞카드상태.status === 'string' && 앞카드상태.status) {
      const 때 = new Date(시각(nowMs)).toISOString();
      const version = 지금행.version + 1;
      db.prepare('UPDATE card_states SET status = ?, owner = ?, version = ?, updated_at = ? WHERE card_id = ? AND version = ?')
        .run(앞카드상태.status, 앞카드상태.owner ?? null, version, 때, id, 지금행.version);
      return { ok: true, cardId: id, reverted: true, 지움: false, state: { card_id: id, status: 앞카드상태.status, version, owner: 앞카드상태.owner ?? null, updated_at: 때 } };
    }
    db.prepare('DELETE FROM card_states WHERE card_id = ? AND version = ?').run(id, 지금행.version);
    return { ok: true, cardId: id, reverted: true, 지움: true, state: null };
  });
}

function 카드상태보기({ dbPath, cardId } = {}) {
  const id = 글값('cardId', cardId);
  const db = 열기(dbPath);
  try { return 상태읽기(db, id); } finally { db.close(); }
}

function 체크포인트({ dbPath, cardId, owner, checkpoint = null, ttlMs = 기본만료ms, nowMs } = {}) {
  const id = 글값('cardId', cardId), 누가 = 글값('owner', owner);
  const 지금 = 시각(nowMs);
  return 트랜잭션(dbPath, (db) => {
    const 앞 = 행(db.prepare('SELECT * FROM leases WHERE card_id = ?').get(id));
    if (!앞 || 앞.owner !== 누가) return { ok: false, cardId: id, holder: 앞 && 쥔이(앞) };
    const 만료 = 지금 + (Number.isFinite(ttlMs) && ttlMs > 0 ? Math.trunc(ttlMs) : 기본만료ms);
    db.prepare('UPDATE leases SET checkpoint = ?, expires_at = ? WHERE card_id = ?').run(checkpoint === null ? null : String(checkpoint).slice(0, 2000), 만료, id);
    return { ok: true, cardId: id, owner: 누가, lease_version: 앞.lease_version, expires_at: 만료 };
  });
}

/** 지금 이 장을 쥔 선점(만료된 것도 그대로) → 행이나 null. 쓰기 전에 주인을 견줄 때 쓴다(바꾸지 않는다). */
function 선점보기({ dbPath, cardId } = {}) {
  const id = 글값('cardId', cardId);
  const db = 열기(dbPath);
  try { return 행(db.prepare('SELECT * FROM leases WHERE card_id = ?').get(id)); } finally { db.close(); }
}

/** 이 요청이 그 선점을 풀 수 있나: 만료됐거나, force이거나, leaseId · owner가 맞을 때. */
function 풀수있나(앞, { owner, leaseId, force, 지금 }) {
  if (!앞 || 앞.expires_at <= 지금 || force === true) return true;
  if (typeof leaseId === 'string' && leaseId && 앞.lease_id === leaseId) return true;
  return typeof owner === 'string' && owner.trim() !== '' && 앞.owner === owner.trim();
}

function 해제하기({ dbPath, cardId, owner, leaseId, force = false, nowMs } = {}) {
  const id = 글값('cardId', cardId);
  const 지금 = 시각(nowMs);
  return 트랜잭션(dbPath, (db) => {
    const 앞 = 행(db.prepare('SELECT * FROM leases WHERE card_id = ?').get(id));
    if (!앞) return { ok: true, cardId: id, released: false, 지움: false };
    if (!풀수있나(앞, { owner, leaseId, force, 지금 })) {
      return { ok: false, cardId: id, released: false, 지움: false, reason: 'OWNER_MISMATCH', holder: 쥔이(앞) };
    }
    // lease_version까지 맞춰 지운다(같은 트랜잭션 안이라 늘 맞지만, 다른 판의 선점을 지우지 않는다는 뜻을 남긴다).
    const r = db.prepare('DELETE FROM leases WHERE card_id = ? AND lease_version = ?').run(id, 앞.lease_version);
    const 지움 = Number(r.changes) > 0;
    return { ok: true, cardId: id, released: 지움, 지움, 만료정리: 앞.expires_at <= 지금 };
  });
}

/** 설계 문서의 꼴: 선점해제(cardId, { dbPath, owner, leaseId, force, nowMs }). */
const 선점해제 = (cardId, 옵션 = {}) => 해제하기({ ...옵션, cardId });

function 선점목록({ dbPath, nowMs } = {}) {
  const 지금 = 시각(nowMs);
  const db = 열기(dbPath);
  try {
    return db.prepare('SELECT * FROM leases WHERE expires_at > ? ORDER BY card_id').all(지금).map(행);
  } finally {
    db.close();
  }
}

/**
 * 원장 전체를 읽기만 한다(2026-12-11 판 밖 자취 알림): card_states 모든 행과 leases 모든 행(만료된 것 포함) → { card_states, leases }.
 * 파일을 만들지 않고(없으면 ENOENT로 던진다) 읽기 전용으로 열며, 표를 만들거나 칸을 더하지 않는다. 표가 아직 없는 빈 원장은 빈 목록이다.
 * 깨진 파일은 sqlite 오류를 그대로 던진다. 보기 · 다음은 던지면 알림 없이 「원장을 읽지 못해 판 밖 자취를 보지 않았다」 한 줄만 더한다.
 */
function 원장전부읽기({ dbPath } = {}) {
  const 자리 = path.resolve(dbPath || 기본경로());
  if (!fs.statSync(자리).isFile()) throw new Error(`원장이 파일이 아니다: ${자리}`);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(자리, { readOnly: true, timeout: 기다림ms });
  try {
    const 표들 = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    const card_states = 표들.has('card_states') ? db.prepare('SELECT * FROM card_states ORDER BY card_id').all().map(상태행) : [];
    const leases = 표들.has('leases') ? db.prepare('SELECT * FROM leases ORDER BY card_id').all().map(행) : [];
    return { card_states, leases };
  } finally {
    db.close();
  }
}

module.exports = { 원장전부읽기, 선점하기, 카드상태기록, 카드상태전환, 카드상태되돌리기, 카드상태보기, 체크포인트, 해제하기, 선점해제, 선점보기, 풀수있나, 선점목록, 기본경로, 기본만료ms };
