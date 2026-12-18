#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import 운영 from './lib/판단운영.js';
import { formatKstDate } from './lib/cortex-common.mjs';

export const PROVIDER_HARD_CAP_USD = 3;
export const MONTHLY_CAP_USD = 2.75;
// 월 합계는 같은 SQLite 원장을 사용하는 호출과 기기에 적용된다.
const UNITS = 1_000_000_000;
export const 전체상한 = 100;
export const 기기상한 = Object.freeze({ pc: 50, collect: 50 });
// 두 기기는 장부를 공유하지 않는다. 기기별 상한을 반씩 고정하고 미등록 원장은 원래 기준을 지킨다.
const 월상한 = opts => (!opts.stateDir && 기기상한[운영.운영자리()]) || MONTHLY_CAP_USD;
export function 월배정확인() {
  const role = 운영.운영자리();
  if (!role) return null;
  try { return getHostLease(); }
  catch (e) {
    if (e.code !== 'DECISION_UNREGISTERED_HOST') throw e;
    return registerHostLease({ hostCapUsd: 기기상한[role] });
  }
}
const REQUEST_CAP = 0.05 * UNITS;
const EXPIRE_MS = 300_000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[47][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const ID = /^[\w.:-]{1,128}$/;
const AUDIT = /^판단장부-(\d{4}-\d{2})\.jsonl$/;
const rollbackCode = 'BUDGET_LEDGER_ROLLBACK_OR_SPLIT_BRAIN';
const auditWriteCode = 'DECISION_AUDIT_IO_FAILED';
let cachedAudit = { dir: null, months: new Map() };
const error = (code) => Object.assign(new Error(code), { code, exitCode: 2 });
const requireThat = (valid, code = 'DECISION_BUDGET_INVALID_ARGUMENT') => {
  if (!valid) throw error(code);
};

const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

function inputs(opts) {
  const defaultDir = path.resolve(os.homedir(), 'SYNK_보안', '판단예산');
  const override = opts.stateDir ?? process.env.SYNK_DECISION_STATE_DIR;
  requireThat(override === undefined || (typeof override === 'string' && override.trim()));
  const dir = path.resolve(override ?? defaultDir);
  if (process.env.NODE_TEST_CONTEXT) {
    requireThat(override && !samePath(dir, defaultDir), 'DECISION_TEST_STATE_DIR_REQUIRED');
    if (fs.existsSync(dir) && fs.existsSync(defaultDir)) {
      requireThat(!samePath(fs.realpathSync(dir), fs.realpathSync(defaultDir)), 'DECISION_TEST_STATE_DIR_REQUIRED');
    }
  }
  const identity = path.join(samePath(dir, defaultDir) ? path.dirname(dir) : dir, '기기식별자.txt');
  const now = opts.nowMs ?? Date.now();
  requireThat(Number.isSafeInteger(now) && now >= 0 && now <= 253_402_268_399_999);
  // 원장 발급과 누적은 같은 KST 월을 사용한다.
  const month = formatKstDate(now).slice(0, 7);
  return { dir, identity, now, month, flag: path.join(dir, '판단멈춤.json') };
}

function units(usd) {
  requireThat(typeof usd === 'number' && Number.isFinite(usd) && usd >= 0);
  const value = Math.ceil(Number((usd * UNITS).toPrecision(12)));
  requireThat(Number.isSafeInteger(value));
  return value;
}

function readIfPresent(file, encoding = 'utf8') {
  try { return fs.readFileSync(file, encoding); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return null;
  }
}

function flagExists(flag) {
  return fs.lstatSync(flag, { throwIfNoEntry: false }) !== undefined;
}

function haltCode(value) {
  if (typeof value !== 'string') return undefined;
  return value.trim().replace(/[^\w.:-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 128) || undefined;
}

function haltDetail({ now }, { reason, provider, reqId }) {
  return JSON.stringify({ reason: haltCode(reason) ?? 'DECISION_CIRCUIT_HALTED',
    provider: haltCode(provider), reqId: haltCode(reqId), haltedAt: now });
}

function writeHaltFlag({ flag }, detail) {
  try {
    fs.writeFileSync(flag, detail + '\n', { flag: 'wx', mode: 0o600, flush: true });
    return true;
  } catch (e) {
    return e.code === 'EEXIST';
  }
}

function recordHalt({ db }, detail) {
  db.prepare('INSERT OR IGNORE INTO settings VALUES (?, ?)').run('halt', detail);
}

function halt(ctx, fields) {
  const detail = haltDetail(ctx, fields);
  writeHaltFlag(ctx, detail);
  recordHalt(ctx, detail);
}

function halted({ db, flag }) {
  return flagExists(flag) || Boolean(db.prepare("SELECT 1 FROM settings WHERE key = 'halt'").get());
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS hosts (uuid TEXT PRIMARY KEY, lastSeq INTEGER NOT NULL DEFAULT 0) STRICT;
  CREATE TABLE IF NOT EXISTS leases (
    uuid TEXT NOT NULL REFERENCES hosts(uuid), month TEXT NOT NULL, version TEXT NOT NULL,
    cap INTEGER NOT NULL, signature TEXT NOT NULL, PRIMARY KEY (uuid, month)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS requests (
    reqId TEXT PRIMARY KEY, uuid TEXT NOT NULL REFERENCES hosts(uuid), month TEXT NOT NULL,
    seq INTEGER NOT NULL, provider TEXT NOT NULL, token TEXT NOT NULL,
    reservedAt INTEGER NOT NULL, worst INTEGER NOT NULL, billed INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('reserved', 'settled', 'canceled', 'expired')),
    dispatched INTEGER NOT NULL DEFAULT 0, UNIQUE (uuid, seq)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS active_requests ON requests(status, reservedAt, uuid);
  CREATE INDEX IF NOT EXISTS monthly_host_requests ON requests(month, uuid);
  CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, month TEXT NOT NULL, line TEXT NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS monthly_audit ON audit(month, id);
`;

function audit({ db }, month, event) {
  db.prepare('INSERT INTO audit (month, line) VALUES (?, ?)').run(month, JSON.stringify(event));
}

const auditFile = (dir, month) => path.join(dir, '판단장부-' + month + '.jsonl');

function auditStamp(file, tail) {
  const stat = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  return JSON.stringify([tail?.id, tail?.line, stat && [stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].map(String)]);
}

function appendAudit(ctx, file, data) {
  try {
    fs.appendFileSync(file, data, { mode: 0o600, flush: true });
  } catch (cause) {
    writeHaltFlag(ctx, haltDetail(ctx, { reason: auditWriteCode }));
    throw Object.assign(error(auditWriteCode), { cause });
  }
}

// 이전 원장에서 커밋만 된 줄은 이어 쓴다. 파일이 DB보다 앞서거나 다르면 정지한다.
function verifyAudit(ctx, stamps) {
  const { db, dir } = ctx;
  const months = new Set(db.prepare('SELECT DISTINCT month FROM audit').all().map((r) => r.month));
  for (const file of fs.readdirSync(dir)) {
    const match = AUDIT.exec(file);
    if (match) months.add(match[1]);
  }
  const tailRow = db.prepare('SELECT id, line FROM audit WHERE month = ? ORDER BY id DESC LIMIT 1');
  const rows = db.prepare('SELECT line FROM audit WHERE month = ? ORDER BY id');
  const previous = cachedAudit.dir === dir ? cachedAudit.months : null;
  for (const month of months) {
    const file = auditFile(dir, month);
    const tail = tailRow.get(month);
    const stamp = auditStamp(file, tail);
    if (previous?.get(month) === stamp) {
      stamps.set(month, stamp);
      continue;
    }
    const recorded = readIfPresent(file, null) ?? Buffer.alloc(0);
    const expected = Buffer.from(rows.all(month).map(({ line }) => line + '\n').join(''));
    if (!expected.subarray(0, recorded.length).equals(recorded)) {
      halt(ctx, { reason: rollbackCode });
      return error(rollbackCode);
    }
    if (recorded.length !== expected.length) appendAudit(ctx, file, expected.subarray(recorded.length));
    stamps.set(month, recorded.length === expected.length ? stamp : auditStamp(file, tail));
  }
  return null;
}

function flushAudit(ctx, before, stamps) {
  const { db, dir } = ctx;
  const pending = db.prepare('SELECT id, month, line FROM audit WHERE id > ? ORDER BY id').all(before);
  for (const [month, rows] of Map.groupBy(pending, row => row.month)) {
    const file = auditFile(dir, month);
    appendAudit(ctx, file, rows.map(({ line }) => line + '\n').join(''));
    stamps.set(month, auditStamp(file, rows.at(-1)));
  }
}

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = work();
    db.exec('COMMIT');
    return value;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function withLedger(opts, work, { checkHalt = false, reconcile = true } = {}) {
  const config = inputs(opts);
  if (checkHalt && flagExists(config.flag)) throw error('DECISION_CIRCUIT_HALTED');
  fs.mkdirSync(config.dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(config.dir, '판단예산.sqlite'), { timeout: 5_000 });
  const ctx = { ...config, db };
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;');
    const stamps = new Map();
    const value = transaction(db, () => {
      db.exec(SCHEMA);
      if (checkHalt && halted(ctx)) return error('DECISION_CIRCUIT_HALTED');
      if (!reconcile) return work(ctx);
      const failure = verifyAudit(ctx, stamps);
      if (failure) return failure;
      if (checkHalt && flagExists(config.flag)) return error('DECISION_CIRCUIT_HALTED');
      const before = db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM audit').get().id;
      const result = work(ctx);
      flushAudit(ctx, before, stamps);
      if (ctx.resuming) {
        try { fs.unlinkSync(ctx.flag); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      }
      return result;
    });
    if (reconcile && value?.code !== rollbackCode) cachedAudit = { dir: config.dir, months: stamps };
    if (value instanceof Error) throw value;
    return value;
  } catch (e) {
    if (e.code === auditWriteCode) {
      const detail = haltDetail(ctx, { reason: auditWriteCode });
      writeHaltFlag(ctx, detail);
      try { transaction(db, () => { db.exec(SCHEMA); recordHalt(ctx, detail); }); } catch {
        // 다른 프로세스가 원장을 먼저 열어도 정지 파일을 확인한다.
      }
    }
    throw e;
  } finally {
    db.close();
  }
}

function localUuid({ identity }, create = false, preferred) {
  let uuid = readIfPresent(identity)?.trim();
  if (uuid === undefined && create) {
    try {
      fs.writeFileSync(identity, (preferred ?? randomUUID()) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    uuid = readIfPresent(identity)?.trim();
  }
  requireThat(typeof uuid === 'string' && UUID.test(uuid), 'DECISION_UNREGISTERED_HOST');
  return uuid.toLowerCase();
}

function uuidOf(ctx, uuid) {
  if (uuid === undefined) return localUuid(ctx);
  requireThat(typeof uuid === 'string' && UUID.test(uuid), 'DECISION_UNREGISTERED_HOST');
  return uuid.toLowerCase();
}

function signature(db, uuid, month, version, cap) {
  const key = db.prepare("SELECT value FROM settings WHERE key = 'leaseSigningKey'").get()?.value;
  requireThat(key && /^[a-f0-9]{64}$/.test(key), 'DECISION_UNREGISTERED_HOST');
  return createHmac('sha256', Buffer.from(key, 'hex')).update(JSON.stringify([uuid, month, version, cap])).digest('hex');
}

function hostLease({ db, month }, uuid) {
  const lease = db.prepare(`
    SELECT l.*, h.lastSeq FROM leases l JOIN hosts h ON h.uuid = l.uuid WHERE l.uuid = ? AND l.month = ?
  `).get(uuid, month);
  requireThat(lease && /^[a-f0-9]{64}$/.test(lease.signature), 'DECISION_UNREGISTERED_HOST');
  const expected = signature(db, uuid, month, lease.version, lease.cap);
  requireThat(timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(lease.signature, 'hex')), 'DECISION_UNREGISTERED_HOST');
  return { machineUuid: uuid, month, leaseVersion: lease.version, hostCapUsd: lease.cap / UNITS, lastSeq: lease.lastSeq, signature: lease.signature };
}

function issued(db, month) {
  return db.prepare('SELECT COALESCE(SUM(cap), 0) AS amount FROM leases WHERE month = ?').get(month).amount;
}

export function registerHostLease(opts = {}) {
  if (opts.revoke || opts.reallocate) throw error('MID_MONTH_REALLOCATION_FORBIDDEN');
  const cap = units(opts.hostCapUsd);
  requireThat(cap > 0);
  return withLedger(opts, (ctx) => {
    const { db, month, now } = ctx;
    const explicitUuid = opts.machineUuid === undefined ? undefined : uuidOf(ctx, opts.machineUuid);
    const local = localUuid(ctx, true, explicitUuid);
    const uuid = explicitUuid ?? local;
    const version = String(opts.leaseVersion ?? month);
    requireThat(ID.test(version));
    const existing = db.prepare('SELECT version, cap FROM leases WHERE uuid = ? AND month = ?').get(uuid, month);
    if (existing) {
      requireThat(existing.cap === cap && existing.version === version, 'MID_MONTH_REALLOCATION_FORBIDDEN');
      return hostLease(ctx, uuid);
    }
    requireThat(cap <= 월상한(opts) * UNITS - issued(db, month), 'BUDGET_CAP_EXCEEDED');
    db.prepare("INSERT OR IGNORE INTO settings VALUES ('leaseSigningKey', ?)").run(randomBytes(32).toString('hex'));
    db.prepare('INSERT OR IGNORE INTO hosts (uuid) VALUES (?)').run(uuid);
    db.prepare('INSERT INTO leases VALUES (?, ?, ?, ?, ?)').run(uuid, month, version, cap, signature(db, uuid, month, version, cap));
    audit(ctx, month, { type: 'issue', machineUuid: uuid, leaseVersion: version, hostCapUsd: cap / UNITS, at: now });
    return hostLease(ctx, uuid);
  });
}

export function getHostLease(opts = {}) {
  return withLedger(opts, (ctx) => hostLease(ctx, uuidOf(ctx, opts.machineUuid)), { checkHalt: true });
}

function expire(ctx, now) {
  const update = ctx.db.prepare("UPDATE requests SET status = 'expired' WHERE status = 'reserved' AND reservedAt <= ? RETURNING *");
  for (const row of update.all(now - EXPIRE_MS)) {
    audit(ctx, row.month, { type: 'expire', reqId: row.reqId, billedUsd: row.worst / UNITS, at: now });
  }
}

export function reserveDecisionBudget(opts = {}) {
  const { reqId, provider, expectedPrevSeq, leaseVersion } = opts;
  const worst = units(opts.worstCaseUsd);
  requireThat(typeof reqId === 'string' && ID.test(reqId) && typeof provider === 'string' && ID.test(provider));
  requireThat(expectedPrevSeq === undefined ||
    (Number.isSafeInteger(expectedPrevSeq) && expectedPrevSeq >= 0 && expectedPrevSeq < Number.MAX_SAFE_INTEGER));
  return withLedger(opts, (ctx) => {
    const { db, month, now } = ctx;
    const uuid = uuidOf(ctx, opts.machineUuid);
    const lease = hostLease(ctx, uuid);
    requireThat(leaseVersion === undefined || lease.leaseVersion === String(leaseVersion), 'DECISION_UNREGISTERED_HOST');
    if (expectedPrevSeq !== undefined && lease.lastSeq !== expectedPrevSeq) {
      halt(ctx, { reason: rollbackCode, provider, reqId });
      return error(rollbackCode);
    }
    expire(ctx, now);
    if (db.prepare('SELECT 1 FROM requests WHERE reqId = ?').get(reqId)) return error('DECISION_DUPLICATE_REQUEST');
    const active = db.prepare("SELECT COUNT(*) AS count FROM requests WHERE uuid = ? AND status = 'reserved'").get(uuid).count;
    if (active >= 4) return error('DECISION_CONCURRENCY_EXCEEDED');
    const globalTotal = db.prepare('SELECT COALESCE(SUM(billed), 0) AS amount FROM requests WHERE month = ?').get(month).amount;
    const hostTotal = db.prepare('SELECT COALESCE(SUM(billed), 0) AS amount FROM requests WHERE month = ? AND uuid = ?').get(month, uuid).amount;
    const cap = db.prepare('SELECT cap FROM leases WHERE uuid = ? AND month = ?').get(uuid, month).cap;
    if (opts.worstCaseUsd > 0.05 || worst > REQUEST_CAP || worst > 월상한(opts) * UNITS - globalTotal || worst > cap - hostTotal) {
      return error('DECISION_BUDGET_EXHAUSTED');
    }
    const seq = lease.lastSeq + 1;
    requireThat(Number.isSafeInteger(seq));
    const token = randomUUID();
    const changed = db.prepare('UPDATE hosts SET lastSeq = ? WHERE uuid = ? AND lastSeq = ?').run(seq, uuid, lease.lastSeq);
    if (changed.changes !== 1) {
      halt(ctx, { reason: rollbackCode, provider, reqId });
      return error(rollbackCode);
    }
    db.prepare("INSERT INTO requests VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', 0)")
      .run(reqId, uuid, month, seq, provider, token, now, worst, worst);
    audit(ctx, month, { type: 'reserve', reqId, machineUuid: uuid, leaseVersion: lease.leaseVersion, seq, provider, reservedAt: now, reservedWorstCaseUsd: worst / UNITS });
    return { token, reqId, machineUuid: uuid, leaseVersion: lease.leaseVersion, seq, month, reservedWorstCaseUsd: worst / UNITS };
  }, { checkHalt: true });
}

function request(db, opts) {
  requireThat(typeof opts.reqId === 'string' && ID.test(opts.reqId));
  const row = db.prepare('SELECT * FROM requests WHERE reqId = ?').get(opts.reqId);
  requireThat(row && (opts.token === undefined || row.token === opts.token), 'DECISION_RESERVATION_UNKNOWN');
  return row;
}

export function markDecisionBudgetDispatched(opts = {}) {
  return withLedger(opts, (ctx) => {
    expire(ctx, ctx.now);
    const row = request(ctx.db, opts);
    if (row.status !== 'reserved' || row.dispatched || row.month !== ctx.month) return error('DECISION_RESERVATION_INACTIVE');
    ctx.db.prepare('UPDATE requests SET dispatched = 1 WHERE reqId = ?').run(row.reqId);
    return { dispatched: true };
  }, { checkHalt: true });
}

function closeRequest(opts, status) {
  return withLedger(opts, (ctx) => {
    const { db, now } = ctx;
    expire(ctx, now);
    const row = request(db, opts);
    const late = row.status === 'expired' && status === 'settled';
    if (row.status !== 'reserved' && !late) return { noop: true, status: row.status };
    if (status === 'canceled' && (row.dispatched || opts.beforeSend === false)) {
      return error('DECISION_CANNOT_CANCEL_AFTER_SEND');
    }
    const billed = status === 'settled' ? units(opts.actualUsd) : 0;
    if (late && billed <= row.billed) return { noop: true, status: row.status };
    const exceeded = status === 'settled' && billed > row.worst;
    if (exceeded) halt(ctx, { reason: 'DECISION_COST_ESTIMATE_EXCEEDED', provider: row.provider, reqId: row.reqId });
    const nextStatus = late ? row.status : status;
    db.prepare('UPDATE requests SET status = ?, billed = ? WHERE reqId = ?').run(nextStatus, billed, row.reqId);
    const type = status === 'settled' ? 'settle' : 'cancel';
    audit(ctx, row.month, { type, reqId: row.reqId, billedUsd: billed / UNITS, at: now });
    return { noop: false, status: nextStatus, billedUsd: billed / UNITS, halted: exceeded };
  });
}

export const settleDecisionBudget = (opts = {}) => closeRequest(opts, 'settled');
export const cancelDecisionBudget = (opts = {}) => closeRequest(opts, 'canceled');

export function haltDecisionCircuit(opts = {}) {
  const config = inputs(opts);
  fs.mkdirSync(config.dir, { recursive: true, mode: 0o700 });
  const detail = haltDetail(config, opts);
  const saved = writeHaltFlag(config, detail);
  try {
    return withLedger(opts, (ctx) => {
      recordHalt(ctx, detail);
      return { halted: true };
    }, { reconcile: false });
  } catch (e) {
    if (!saved) throw e;
    return { halted: true };
  }
}

export function inspectDecisionBudget(opts = {}) {
  return withLedger(opts, (ctx) => {
    const { db, month, now } = ctx;
    expire(ctx, now);
    const total = db.prepare('SELECT COALESCE(SUM(billed), 0) AS amount FROM requests WHERE month = ?').get(month).amount;
    return { month, halted: halted(ctx), sumIssuedThisMonthUsd: issued(db, month) / UNITS, sumBilledThisMonthUsd: total / UNITS,
      monthlyCapUsd: 월상한(opts), providerHardCapUsd: 월상한(opts)===MONTHLY_CAP_USD ? PROVIDER_HARD_CAP_USD : null };
  });
}

export function resumeDecisionCircuit(opts = {}) {
  requireThat(typeof opts.reason === 'string');
  const reason = opts.reason.trim();
  requireThat(reason && reason.length <= 500);
  return withLedger(opts, (ctx) => {
    if (!halted(ctx)) return { noop: true, halted: false };
    ctx.db.prepare("DELETE FROM settings WHERE key = 'halt'").run();
    audit(ctx, ctx.month, { type: 'resume', reason, at: ctx.now });
    ctx.resuming = true;
    return { halted: false };
  });
}

function cli(args) {
  const [command, ...rest] = args;
  const values = new Map();
  for (let i = 0; i < rest.length; i += 2) {
    const key = rest[i], value = rest[i + 1];
    requireThat(key.startsWith('--') && value?.trim() && !value.startsWith('--') && !values.has(key));
    values.set(key, value);
  }
  const allowed = {
    점검: ['--상태폴더'],
    기기등록: ['--상태폴더', '--기기', '--상한', '--리스버전'],
    멈춤해제: ['--상태폴더', '--사유'],
  };
  requireThat(Object.hasOwn(allowed, command) && [...values.keys()].every((k) => allowed[command].includes(k)));
  const options = { stateDir: values.get('--상태폴더') };
  if (command === '점검') return inspectDecisionBudget(options);
  if (command === '멈춤해제') return resumeDecisionCircuit({ ...options, reason: values.get('--사유') });
  return registerHostLease({ ...options, machineUuid: values.get('--기기'), hostCapUsd: Number(values.get('--상한')), leaseVersion: values.get('--리스버전') });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    console.log(JSON.stringify(cli(process.argv.slice(2))));
  } catch (e) {
    console.error(e.code || 'DECISION_BUDGET_FAILED');
    process.exitCode = 2;
  }
}
