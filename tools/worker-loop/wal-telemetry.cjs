'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { acquireWalLock, releaseWalLock } = require('./wal-lock.cjs');
const { assertNoSymlinkChain, writeJsonAtomicSync } = require('../lib/cortex-common.cjs');

const DAY = 86400000;
const utcDate = ms => new Date(ms).toISOString().slice(0, 10);
const count = x => Number.isSafeInteger(x) && x >= 0;

function telemetryDir(env = process.env) {
  if (env.SYNK_CORTEX_TELEMETRY_DIR) return path.resolve(env.SYNK_CORTEX_TELEMETRY_DIR);
  if (env.NODE_TEST_CONTEXT) return null;
  return process.platform === 'win32'
    ? path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SYNK', 'cortex-native', 'telemetry', 'wal')
    : '/srv/synk-auto/state/telemetry/wal';
}

function readUsage(dir, date) {
  const file = path.join(dir, 'wal-usage-' + date + '.json');
  assertNoSymlinkChain(path.parse(file).root, file);
  if (!fs.existsSync(file)) return null;
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (r.date !== date || ![r.native, r.fallback, r.firstObservedAtMs, r.lastObservedAtMs].every(count)
      || r.firstObservedAtMs > r.lastObservedAtMs || utcDate(r.firstObservedAtMs) !== date
      || utcDate(r.lastObservedAtMs) !== date) throw Error('WAL_USAGE_INVALID');
  return r;
}

// 이 파일만 WAL 실행 횟수의 원천이다. 공용 네이티브 브리지의 진단 통계는 세지 않는다.
function recordWalUsage(engine) {
  let lock;
  try {
    const dir = telemetryDir();
    if (!dir) return;
    const now = Date.now(), date = utcDate(now);
    const name = 'wal-usage-' + date + '.json';
    assertNoSymlinkChain(path.parse(dir).root, dir);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const wait = new Int32Array(new SharedArrayBuffer(4));
    for (let n = 0; n < 100 && !lock; n++) {
      lock = acquireWalLock(dir, name + '.lock');
      if (!lock) Atomics.wait(wait, 0, 0, 5);
    }
    if (!lock) return;
    const r = readUsage(dir, date) ?? { date, native: 0, fallback: 0, firstObservedAtMs: now, lastObservedAtMs: now };
    r[engine]++;
    r.firstObservedAtMs = Math.min(r.firstObservedAtMs, now);
    r.lastObservedAtMs = Math.max(r.lastObservedAtMs, now);
    writeJsonAtomicSync(path.join(dir, name), r, { rootDir: dir });
  } catch { /* 관측 실패는 반입이나 복구 결과를 바꾸지 않는다. */ }
  finally { releaseWalLock(lock); }
}

function probeWal() {
  const { commitWithWal } = require('./wal-bridge.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wal-probe-'));
  try {
    const sourcePath = path.join(root, 'input.txt'), rel = 'result.txt';
    const bytes = crypto.randomBytes(32);
    fs.writeFileSync(sourcePath, bytes, { mode: 0o600 });
    const sourceHash = crypto.createHash('sha256').update(bytes).digest('hex');
    const result = commitWithWal({ repoRoot: root, entries: [{ op: 'CREATE', rel, sourcePath, sourceHash }] });
    if (result.code !== 0 || !fs.readFileSync(path.join(root, rel)).equals(bytes)) throw Error('WAL_PROBE_FAILED');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}

// 현재 부팅 이후의 연속 구간만 센다. 재부팅 전후 구간을 이어 하루로 만들지 않는다.
function coveredSeconds(row, now, uptimeSeconds) {
  const start = Date.parse(row.date + 'T00:00:00Z');
  if (!count(row.native) || !count(row.fallback) || row.native + row.fallback < 1 ||
      !Number.isFinite(start) || utcDate(start) !== row.date || !Number.isFinite(uptimeSeconds) || uptimeSeconds < 0) return 0;
  const boot = now - Math.floor(uptimeSeconds * 1000);
  return Math.max(0, Math.floor((Math.min(now, start + DAY) - Math.max(start, boot)) / 1000));
}

function walDays(source, { dir = telemetryDir(), now = Date.now(), uptime = os.uptime() } = {}) {
  if (!dir) return [];
  const rows = [];
  for (let i = 20; i >= 0; i--) {
    const date = utcDate(now - i * DAY);
    const r = readUsage(dir, date);
    if (!r || r.lastObservedAtMs > now) continue;
    const { native, fallback, firstObservedAtMs, lastObservedAtMs } = r;
    rows.push({ source, date, native, fallback, firstObservedAtMs, lastObservedAtMs,
      coveredSeconds: coveredSeconds(r, now, uptime) });
  }
  return rows;
}

module.exports = { telemetryDir, recordWalUsage, readUsage, probeWal, coveredSeconds, walDays };

if (require.main === module) {
  if (process.argv.length !== 3 || process.argv[2] !== '--probe' || !telemetryDir()) {
    process.exitCode = 2;
  } else {
    probeWal();
    console.log(JSON.stringify(walDays('synk-auto-1/wal')));
  }
}
