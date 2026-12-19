#!/usr/bin/env node
// node tools/폴백관측집계.mjs [--json] [--pc만]  PC에서만 실행한다. 서버에 관리 토큰을 전달하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { 미디어경로 } from './lib/공용작업본.js';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tier4Reader, failRead } from './lib/tier4-read.mjs';
import { assertNoSymlinkChain, writeJsonAtomicSync } from './lib/cortex-common.mjs';
import wal from './worker-loop/wal-telemetry.cjs';
import locks from './worker-loop/wal-lock.cjs';
import { evidenceFile, evidenceSchema, parseEvidence, readEvidence, sources, statusSql, logSql, logReceipt } from './은퇴판정.mjs';

const HOUR = 3600000, DAY = 24 * HOUR;
const [PC, AUTO, COMPANY] = sources;
export const coveredSeconds = wal.coveredSeconds;

// 원천 파일은 누적 계수다. 같은 날의 재수집과 재부팅 전 자료를 합산하지 않는다.
export function mergeEvidence(previous, incoming, now = Date.now()) {
  const rows = new Map();
  for (const r of parseEvidence([...previous, ...incoming]).evidence) {
    const { source, date } = r;
    const start = Date.parse(date + 'T00:00:00Z');
    if (start > now) continue;
    const seconds = r.native + r.fallback ? Math.min(r.coveredSeconds, Math.floor((now - start) / 1000)) : 0;
    const key = source + ':' + date;
    const old = rows.get(key);
    rows.set(key, { source, date, coveredSeconds: Math.max(old?.coveredSeconds ?? 0, seconds),
      native: Math.max(old?.native ?? 0, r.native), fallback: Math.max(old?.fallback ?? 0, r.fallback) });
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.source.localeCompare(b.source));
}

function remote(args, input) {
  const r = spawnSync('ssh', args, { input, encoding: 'utf8', windowsHide: true, timeout: 30000, maxBuffer: 256 * 1024 });
  if (r.error || r.status !== 0) throw Error('SSH_FAILED');
  return JSON.parse(r.stdout);
}

async function autoExport() {
  const { currentAddress, pullSshArgs, PULL_KEY, KNOWN } = await import('./자동화서버/노드.mjs');
  if (![PULL_KEY, KNOWN].every(f => fs.existsSync(f))) throw Error('NO_PULL_KEY');
  const rel = 'telemetry/synk-auto-1-wal.json';
  const result = remote(pullSshArgs(await currentAddress()), JSON.stringify({
    mode: 'read', rels: [rel], maxFiles: 1, fileLimit: 65536, cap: 65536,
  }));
  const [file] = result.files;
  const bytes = Buffer.from(file.body, 'base64');
  if (file.rel !== rel || file.size !== bytes.length || file.sha256 !== createHash('sha256').update(bytes).digest('hex'))
    throw Error('INVALID_EXPORT');
  return JSON.parse(bytes);
}

// 공용 작업본의 서버 도우미가 primary의 인스턴스와 주소를 확인한 뒤 sudo python3로 읽는다.
const companyRead = String.raw`
import json, re, runpy, sys
from pathlib import Path

sys.dont_write_bytecode = True
env = Path('/etc/synk/company.env')
bridge = Path('/opt/synk/company-dr/bridge.py')
disabled = r"""(?im)^[ \t]*(?:export[ \t]+)?SYNK_COMPANY_DR_NATIVE[ \t]*=[ \t]*['"]?off['"]?[ \t]*(?:#.*)?$"""
if env.is_file() and re.search(disabled, env.read_text(encoding='utf8')):
    result = {'ok': False, 'code': 'COMPANY_DR_NATIVE_DISABLED'}
else:
    read = runpy.run_path(str(bridge)).get('read_evidence') if bridge.is_file() else None
    if callable(read):
        result = {'ok': True, 'ready': True, 'evidence': read()}
        try: result['deployWired'] = 'company_dr' in Path('/opt/synk/current/docs/마케팅/온라인마케팅지도/engagement/company/deploy/backup-media.py').read_text(encoding='utf8')
        except (OSError, UnicodeError): result['deployWired'] = None
    else:
        result = {'ok': False, 'code': 'COMPANY_DR_TELEMETRY_NOT_INSTALLED'}
print(json.dumps(result))
`;

export async function companyExport(run) {
  if (!run) {
    const helper = 미디어경로(path.join(import.meta.dirname, '../.tmp/platform-ha-20261011/remote-app-current-v1.cjs'));
    run = createRequire(import.meta.url)(helper);
  }
  const prior = process.env.PATH;
  try {
    if (process.platform === 'win32') {
      const ssh = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'OpenSSH');
      process.env.PATH = ssh + path.delimiter + prior;
    }
    return await run('primary', companyRead, 30000);
  } finally {
    if (process.platform === 'win32') process.env.PATH = prior;
  }
}

async function exported(source, file) {
  let value;
  if (file) {
    try { value = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { if (source !== COMPANY || e.code !== 'ENOENT') throw e; }
  }
  if (value === undefined) value = source === AUTO ? await autoExport() : await companyExport();
  if (value?.ok === false) throw Error(value.code || 'INVALID_EXPORT');
  const rows = parseEvidence(Array.isArray(value) ? value : value.evidence).evidence;
  const ready = source === COMPANY && value?.ready === true && Array.isArray(value.evidence);
  if ((!rows.length && !ready) || rows.some(r => r.source !== source)) throw Error('INVALID_EXPORT');
  return { evidence: rows, deployWired: value.deployWired };
}

function keepIncidents(target, other) {
  target.errors = Math.max(target.errors, other.errors);
  target.denied = Math.max(target.denied, other.denied);
}

// 겹친 집계의 일부 시간만 잘라서 배분할 수 없다. 확정된 창을 먼저 고르고 사고 수는 한 번만 보존한다.
function normalizeWindows(previous, start, end, isSettled) {
  const archive = previous.map(logReceipt).sort((a, b) => a.from - b.from || a.to - b.to);
  const settled = [];
  for (const w of archive) {
    if (w.from < start || w.to > end || !isSettled(w)) continue;
    const last = settled.at(-1);
    if (last && last.to > w.from) keepIncidents(last, w);
    else settled.push(w);
  }
  let index = 0, pending;
  return archive.filter(w => {
    if (w.from < start) return w.to <= start;
    if (w.to > end) return true;
    while (index < settled.length && settled[index].to <= w.from) index++;
    const fixed = settled[index];
    if (isSettled(w)) return fixed === w;
    if (fixed && fixed.from < w.to) {
      keepIncidents(fixed, w);
      return false;
    }
    if (pending && pending.to > w.from) {
      keepIncidents(pending, w);
      return false;
    }
    pending = w;
    return true;
  });
}

// 04:15, 16:15 KST의 수집은 UTC 자정과 일치하지 않는다. 아직 보존되는 온전한 시간만
// 질의하고, c21의 시작 정각에 맞춰 24시간 단위로 끊는다. 끊긴 두 조각은 합치지 않는다.
export async function collectLogWindows(reader, previous, now) {
  const [{ status } = {}] = await reader.query(statusSql);
  const start = Math.floor(Math.min(...status.tables.map(t => Date.parse(t.started_at))) / HOUR) * HOUR;
  const end = Math.floor(now / HOUR) * HOUR;
  if (!Number.isFinite(start) || start > now) throw Error('TIER4_WATCH_INVALID');
  const floor = Math.ceil((now - DAY) / HOUR) * HOUR;
  const isSettled = w => w.hours > 0 || w.to - w.from >= DAY || w.from < floor;
  const archive = normalizeWindows(previous, start, end, isSettled);
  const settled = archive.filter(w => w.from >= start && w.to <= end && isSettled(w));
  const settledTo = settled.reduce((max, w) => Math.max(max, w.to), start);
  let from = Math.max(start, floor, settledTo);
  while (from < end) {
    const boundary = start + (Math.floor((from - start) / DAY) + 1) * DAY;
    const to = Math.min(end, boundary);
    const r = logReceipt({ ...await reader.logs(logSql, from, to), from, to });
    // 재조회 구간과 겹친 임시 영수증은 교체하되 이미 관측한 사고 건수는 잃지 않는다.
    for (let i = archive.length - 1; i >= 0; i--) {
      const w = archive[i];
      if (!w.hours && w.from >= from && w.from < to && w.to > from) {
        keepIncidents(r, w);
        archive.splice(i, 1);
      }
    }
    const next = archive.findIndex(w => w.from >= from);
    const index = next < 0 ? archive.length : next;
    const last = archive[index - 1];
    if (last?.to === from && last.from >= boundary - DAY) {
      last.to = to;
      for (const key of ['events', 'hours', 'errors', 'denied']) last[key] += r[key];
    } else archive.splice(index, 0, r);
    from = to;
  }
  let cursor = start;
  for (const w of archive) {
    if (w.from < start || w.to > end) continue;
    if (!(w.from < w.to && cursor <= w.from)) throw Error('TIER4_EVIDENCE_INVALID');
    cursor = w.to;
  }
  return archive;
}

async function updateEvidence(file, collect) {
  const dir = path.dirname(path.resolve(file));
  assertNoSymlinkChain(path.parse(dir).root, file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = locks.acquireWalLock(dir, path.basename(file) + '.lock');
  if (!lock) throw Error('TIER4_COLLECTOR_BUSY');
  try {
    const { issues, ...result } = await collect();
    writeJsonAtomicSync(file, result, { rootDir: dir, mode: 0o600 });
    if (process.platform !== 'win32') {
      const fd = fs.openSync(dir, 'r');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    }
    return { ...result, issues };
  } finally { locks.releaseWalLock(lock); }
}

function pcRows({ now, checkpoint, pcDir, uptime, probe, powerEvents }, issues) {
  try {
    if (pcDir && !wal.readUsage(pcDir, new Date(now).toISOString().slice(0, 10))) probe();
  } catch { issues.push('pc/probe'); }
  try {
    return wal.walDays(PC, { dir: pcDir, now: checkpoint ?? Date.now(), uptime, powerEvents });
  } catch { issues.push(PC); return []; }
}

export async function collectPcWalEvidence({ file = evidenceFile, now: checkpoint,
    pcDir = wal.telemetryDir(), uptime, probe = wal.probeWal, powerEvents } = {}) {
  const now = checkpoint ?? Date.now();
  return updateEvidence(file, () => {
    // 원격 행과 보관 영수증은 검증만 한다. 시각 표기, 부가 필드와 직전 원격 오류도 그대로 둔다.
    const prior = readEvidence(file, true, { preserve: true });
    const issues = [];
    const rows = pcRows({ now, checkpoint, pcDir, uptime, probe, powerEvents }, issues);
    const pc = mergeEvidence(prior.evidence.filter(r => r.source === PC), rows, now);
    const remote = prior.evidence.filter(r => r.source !== PC);
    const previousIssues = Array.isArray(prior.lastIssues) ? prior.lastIssues.filter(x => x !== PC && x !== 'pc/probe') : [];
    return { ...prior, schema: evidenceSchema, updatedAt: new Date(now).toISOString(),
      evidence: [...remote, ...pc], lastIssues: [...previousIssues, ...issues], issues };
  });
}

export async function collectEvidence({ file = evidenceFile, now: checkpoint, reader,
    pcDir = wal.telemetryDir(), uptime, probe = wal.probeWal, powerEvents, fetchSource = exported,
    autoFile = process.env.SYNK_AUTO_WAL_EXPORT, companyFile = process.env.SYNK_COMPANY_DR_EXPORT } = {}) {
  const now = checkpoint ?? Date.now();
  return updateEvidence(file, async () => {
    const prior = readEvidence(file, true);
    const issues = [];
    const incoming = pcRows({ now, checkpoint, pcDir, uptime, probe, powerEvents }, issues);
    const diagnostics = { companyDrEvidenceCount: 0, companyDrDeployWired: null };
    let logWindows = prior.logWindows;
    try { logWindows = await collectLogWindows(reader ?? tier4Reader(), prior.logWindows, now); }
    catch { issues.push('postgres_logs'); }
    for (const [source, location] of [[AUTO, autoFile], [COMPANY, companyFile]]) {
      try {
        const value = await fetchSource(source, location);
        const rows = Array.isArray(value) ? value : value?.evidence;
        if (value?.ok === false || !Array.isArray(rows) || rows.some(r => r.source !== source)) throw Error('INVALID_EXPORT');
        incoming.push(...parseEvidence(rows).evidence);
        if (source === COMPANY) {
          // 이전 날짜의 누적 증빙이 남아 있어도 이번 읽기가 비었는지 드러낸다.
          diagnostics.companyDrEvidenceCount = rows.length;
          if (typeof value.deployWired === 'boolean') diagnostics.companyDrDeployWired = value.deployWired;
        }
      } catch { issues.push(source); }
    }
    return { schema: evidenceSchema, updatedAt: new Date(now).toISOString(),
      evidence: mergeEvidence(prior.evidence, incoming, now), logWindows, lastIssues: issues, diagnostics, issues };
  });
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (new Set(args).size !== args.length || args.some(x => !['--json', '--pc만'].includes(x))) throw Error('TIER4_BAD_ARGS');
    const collect = args.includes('--pc만') ? collectPcWalEvidence : collectEvidence;
    const { evidence, logWindows, issues, diagnostics } = await collect();
    console.log(JSON.stringify({ evidence: evidence.length, logWindows: logWindows.length, issues,
      diagnostics: args.includes('--pc만') ? undefined : diagnostics }));
    if (issues.length) process.exitCode = 1;
  } catch (e) { failRead(e); }
}
