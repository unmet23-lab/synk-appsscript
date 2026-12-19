'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const childProcess = require('node:child_process');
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

// 같은 번호를 쓰는 다른 공급자의 이벤트를 섞지 않는다. 원문은 프로세스 밖으로 내보내지 않는다.
function readWindowsPowerEvents({ nowMs = Date.now(), lookbackDays = 90 } = {}) {
  if (process.platform !== 'win32' || !count(nowMs) || !count(lookbackDays) || !lookbackDays) return null;
  try {
    const since = nowMs - lookbackDays * DAY;
    if (!Number.isSafeInteger(since)) return null;
    const script = `
      $ErrorActionPreference = 'Stop'
      $start = [DateTimeOffset]::FromUnixTimeMilliseconds(${since}).LocalDateTime
      $events = @(Get-WinEvent -FilterHashtable @{ LogName='System'; StartTime=$start; Id=@(12,13,41,6005,6006,6008) } |
        Where-Object {
          ($_.ProviderName -ceq 'Microsoft-Windows-Kernel-General' -and $_.Id -in 12,13) -or
          ($_.ProviderName -ceq 'EventLog' -and $_.Id -in 6005,6006,6008) -or
          ($_.ProviderName -ceq 'Microsoft-Windows-Kernel-Power' -and $_.Id -eq 41)
        } | ForEach-Object {
          @{ ts=([DateTimeOffset]$_.TimeCreated).ToUnixTimeMilliseconds(); id=$_.Id }
        })
      ConvertTo-Json -InputObject $events -Compress`;
    const r = childProcess.spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', windowsHide: true, timeout: 8000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.error || r.status !== 0) return null;
    const events = JSON.parse(r.stdout.replace(/^\uFEFF/, ''));
    return Array.isArray(events) ? events : null;
  } catch { return null; }
}

const powerStates = new Map([[12, 'ON'], [6005, 'ON'], [13, 'CLEAN_OFF'], [6006, 'CLEAN_OFF'],
  [41, 'CRASH'], [6008, 'CRASH']]);
const powerPairMs = 180_000;

// powerEvents는 공급자를 확인한 { ts: UTC 밀리초, id: 이벤트 번호 } 목록이다.
function coveredSecondsWithPower(row, now, uptimeSeconds, { powerEvents, hasPrevDayUsage } = {}) {
  const base = coveredSeconds(row, now, uptimeSeconds);
  const start = Date.parse(row.date + 'T00:00:00Z');
  const end = Math.min(now, start + DAY);
  if (!count(row.native) || row.native < 1 || row.fallback !== 0 || hasPrevDayUsage !== true ||
      !Number.isFinite(start) || utcDate(start) !== row.date || !count(now) || end <= start ||
      !Number.isFinite(uptimeSeconds) || uptimeSeconds < 0 ||
      !Array.isArray(powerEvents) || !powerEvents.length) return base;

  for (const e of powerEvents) if (!count(e?.ts) || !powerStates.has(e.id)) return base;
  const events = powerEvents.slice().sort((a, b) => a.ts - b.ts);
  // 41·6008은 다음 부팅 때 남기는 보고다. 어제의 마지막 보고가 오늘의 전원 상태를 바꾸지 않는다.
  const transitions = events.filter(e => powerStates.get(e.id) !== 'CRASH');
  const prior = transitions.findLastIndex(e => e.ts < start);
  if (prior < 0) return base;
  let state = powerStates.get(transitions[prior].id);
  // 자정 양쪽에 걸친 한 쌍도 허용하되 이미 병합한 쌍에 세 번째 기록을 붙이지 않는다.
  const previous = transitions[prior - 1], current = transitions[prior];
  let paired = prior > 0 && powerStates.get(previous.id) === state && previous.id !== current.id &&
    current.ts - previous.ts <= powerPairMs &&
    !events.some(e => e.ts >= previous.ts && e.ts <= current.ts && powerStates.get(e.id) === 'CRASH');
  let cursor = start, onMs = 0, offMs = 0;
  const observedWhileOff = until => [row.firstObservedAtMs, row.lastObservedAtMs].some(t => t >= cursor && t < until);
  for (let i = prior + 1; i < transitions.length; i++) {
    const { ts, id } = transitions[i];
    if (ts > now || (ts >= end && state === 'ON')) break;
    const next = powerStates.get(id);
    if (next === state) {
      const previous = transitions[i - 1];
      if (paired || previous.id === id || ts - previous.ts > powerPairMs) return base;
      paired = true;
      continue;
    }
    paired = false;
    if (state === 'ON') onMs += ts - cursor;
    else {
      // 자정을 넘긴 종료 구간도 다음 부팅이 확인된 만큼만 그날 몫으로 센다.
      const until = Math.min(ts, end);
      if (observedWhileOff(until)) return base;
      offMs += until - cursor;
    }
    cursor = Math.min(ts, end);
    if (ts >= end) break;
    state = next;
  }
  if (state === 'CLEAN_OFF' && cursor < end) return base;
  if (events.some(e => e.ts >= start && e.ts < end && powerStates.get(e.id) === 'CRASH')) return base;
  if (state === 'ON') {
    // 정전 보고는 몇 시간 뒤 재부팅 때도 온다. 첫 정상 종료까지만 전날 세션에 속한다.
    const first = events.find(e => e.ts >= end && e.ts <= now);
    if (first ? powerStates.get(first.id) !== 'CLEAN_OFF' : now - Math.floor(uptimeSeconds * 1000) > end) return base;
    onMs += end - cursor;
  }
  if (!onMs) return base; // 하루 내내 꺼져 있었다면 네이티브 실행과 모순된다.
  const coveredSec = Math.floor((onMs + offMs) / 1000);
  return Math.max(base, Math.min(86400, Math.floor((end - start) / 1000), coveredSec));
}

function walDays(source, { dir = telemetryDir(), now = Date.now(), uptime = os.uptime(), powerEvents,
  useSystemPowerEvents = !process.env.NODE_TEST_CONTEXT && dir === telemetryDir() } = {}) {
  if (!dir) return [];
  const pc = source === 'pc/wal';
  if (pc && powerEvents === undefined) {
    powerEvents = useSystemPowerEvents === true ? readWindowsPowerEvents({ nowMs: now }) : null;
  }
  let previous = pc && Array.isArray(powerEvents) && powerEvents.length && readUsage(dir, utcDate(now - 21 * DAY));
  const rows = [];
  for (let i = 20; i >= 0; i--) {
    const date = utcDate(now - i * DAY);
    const r = readUsage(dir, date);
    const hasPrevDayUsage = Boolean(previous);
    previous = r;
    if (!r || r.lastObservedAtMs > now) continue;
    const { native, fallback, firstObservedAtMs, lastObservedAtMs } = r;
    rows.push({ source, date, native, fallback, firstObservedAtMs, lastObservedAtMs,
      coveredSeconds: pc ? coveredSecondsWithPower(r, now, uptime, { powerEvents, hasPrevDayUsage })
        : coveredSeconds(r, now, uptime) });
  }
  return rows;
}

module.exports = { telemetryDir, recordWalUsage, readUsage, probeWal, coveredSeconds, readWindowsPowerEvents,
  coveredSecondsWithPower, walDays };

if (require.main === module) {
  if (process.argv.length !== 3 || process.argv[2] !== '--probe' || !telemetryDir()) {
    process.exitCode = 2;
  } else {
    probeWal();
    console.log(JSON.stringify(walDays('synk-auto-1/wal')));
  }
}
