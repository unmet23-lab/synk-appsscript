#!/usr/bin/env node
// node tools/은퇴판정.mjs [--관측 <세 경로의 일별 집계.json>]
// 읽기 전용. 0 = 별도 삭제 검토 가능, 1 = 보류, 2 = 조회/입력 실패. 삭제·권한 복원은 하지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tier4Reader, failRead } from './lib/tier4-read.mjs';

const HOUR = 3600_000;
const DAY = HOUR * 24;
export const targets = [
  'engine.synk_fortune_state', 'engine.synk_modern_town_state', 'engine.synk_modern_town_commands',
  'engine.synk_academy_towns', 'engine.synk_academy_town_memberships', 'engine.synk_academy_town_activity',
  'ops.synkbrief_drive_sync_state',
];
export const retiredTargets = targets.slice(0, 6);
export const conditionalTargets = ['ops.synkbrief_drive_sync_state'];
// 읽기 전용 관리 역할은 상태 함수를 실행하지 못하므로 c21 상태 함수의 SELECT만 사용한다.
// 원본 행을 읽지 않고 관측 당시 통계와 권한을 대조한다.
export const statusSql = `with sample as (
      select clock_timestamp() as checked_at, current_setting('track_counts', true) = 'on' as track_counts_on,
             (select stats_reset from pg_stat_database where datname = current_database()) as stats_reset
    ), observations as (
      select w.table_reg, w.quarantine_active, w.started_at, w.due_at,
             extract(epoch from (d.checked_at - w.started_at)) / 3600 as elapsed_hours,
             d.track_counts_on,
             (w.db_stats_reset_at_start is not distinct from d.stats_reset) as stats_reset_valid,
             coalesce(s.seq_scan, 0) - w.baseline_seq_scan as seq_scan_delta,
             coalesce(s.idx_scan, 0) - w.baseline_idx_scan as idx_scan_delta,
             (coalesce(s.seq_scan, 0) - w.baseline_seq_scan)
               + (coalesce(s.idx_scan, 0) - w.baseline_idx_scan) as read_delta,
             (coalesce(s.n_tup_ins, 0) - w.baseline_tup_ins)
               + (coalesce(s.n_tup_upd, 0) - w.baseline_tup_upd)
               + (coalesce(s.n_tup_del, 0) - w.baseline_tup_del) as write_delta,
             -- 표·열의 명시 부여는 PUBLIC(0)까지 모두 센다. 암묵 권한 제외는 상속 검사에만 적용한다.
             (select count(*) from (
                select a.grantee from aclexplode(c.relacl) a where a.grantee <> c.relowner
                union
                select a.grantee from pg_attribute x cross join lateral aclexplode(x.attacl) a
                 where x.attrelid = c.oid and x.attnum > 0 and not x.attisdropped and a.grantee <> c.relowner
                union
                select r.oid from pg_roles r
                 where r.oid <> c.relowner and not r.rolsuper
                   and not pg_has_role(r.oid, c.relowner, 'MEMBER')
                   and (to_regrole('pg_read_all_data') is null or not pg_has_role(r.oid, 'pg_read_all_data', 'MEMBER'))
                   and (to_regrole('pg_write_all_data') is null or not pg_has_role(r.oid, 'pg_write_all_data', 'MEMBER'))
                   and (has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                     or has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
              ) subjects) as non_owner_grant_leaks
        from ops.phase2r_scream_test_watches w cross join sample d
        join pg_class c on c.oid = to_regclass(w.table_reg) and c.relkind = 'r'
        left join pg_stat_user_tables s on s.relid = c.oid
    ), verdicts as (
      select o.*, (o.quarantine_active and (select checked_at from sample) >= o.due_at
                and o.track_counts_on and o.stats_reset_valid and o.read_delta = 0 and o.write_delta = 0
                and o.non_owner_grant_leaks = 0) as drop_eligible
        from observations o
    )
    select jsonb_build_object(
      'all_drop_eligible', count(*) = 7 and bool_and(v.drop_eligible),
      'checked_at', (select checked_at from sample),
      'tables', coalesce(jsonb_agg(to_jsonb(v) order by v.table_reg), '[]'::jsonb)
    ) as status from verdicts v`;
const pattern = targets.map(x => x.split('.')[1]).join('|');
// 집계만 받는다. 이름이 누락된 스키마 거부도 무사고로 해석하지 않는다.
export const logSql = `select count() as events, uniqExact(toStartOfHour(timestamp)) as hours,
  countIf(log_attributes['parsed.error_severity'] in ('ERROR','FATAL','PANIC') and
    match(concat(event_message,' ',log_attributes['parsed.query'],' ',log_attributes['parsed.detail']),'(?i)(${pattern})')) as errors,
  countIf(log_attributes['parsed.sql_state_code']='42501' and
    match(event_message,'(?i)(schema (engine|ops)|${pattern})')) as denied
  from logs where source='postgres_logs'`;

const count = x => Number.isSafeInteger(x) && x >= 0;
const epoch = value => typeof value === 'string' ? Date.parse(value) : value;
const hourBuckets = (from, to) => Math.ceil(to / HOUR) - Math.floor(from / HOUR);
const validLog = (r, from, to) => [r?.events, r?.hours, r?.errors, r?.denied].every(count)
  && (r.events === 0 || r.hours > 0) && r.events >= r.hours && r.hours <= hourBuckets(from, to);
const quietHours = (r, from, to) => hourBuckets(from, to) - r.hours;

// 정각에서만 버킷이 완전히 분리된다. 경계 양쪽의 중복 활동이 다른 묶음의 유휴 시간을 지우지 않게 한다.
function partitionQuietHours(pieces) {
  let quiet = 0, clusterFrom, active = 0;
  for (const { from, to, hours } of pieces) {
    clusterFrom ??= from;
    active += hours;
    if (to % HOUR === 0 || to === pieces.at(-1).to) {
      quiet += Math.max(0, hourBuckets(clusterFrom, to) - active);
      clusterFrom = undefined;
      active = 0;
    }
  }
  return quiet;
}

export function logReceipt(row) {
  const from = epoch(row?.from), to = epoch(row?.to);
  if (!count(from) || !count(to) || from >= to || to - from > DAY ||
      !validLog(row, from, to)) throw Error('TIER4_EVIDENCE_INVALID');
  const { events, hours, errors, denied } = row;
  return { from, to, events, hours, errors, denied };
}

// 시작·끝이 모두 일치하는 영수증만 이어 붙인다. 조회 실패나 실측 오류는 보관본으로 지우지 않는다.
function archivedRange(windows, from, to) {
  const total = { events: 0, errors: 0, denied: 0 };
  const pieces = [];
  let cursor = from;
  for (const w of windows) {
    if (w.from < from || w.to > to) continue;
    if (w.from !== cursor || !w.hours) return null;
    pieces.push({ from: w.from, to: w.to, hours: w.hours });
    total.events += w.events;
    total.errors += w.errors;
    total.denied += w.denied;
    cursor = w.to;
  }
  if (cursor === from || !Object.values(total).every(count)) return null;
  return { to: cursor, ...total, pieces, quietHours: partitionQuietHours(pieces) };
}

function archivedLog(windows, from, to) {
  const range = archivedRange(windows, from, to);
  return range?.to === to ? range : null;
}

export async function checkLogs(logs, start, end, archivedWindows = [], { clock } = {}) {
  return (await inspectLogs(logs, start, end, archivedWindows, { clock })).report;
}

async function inspectLogs(logs, start, end, archivedWindows, { clock = Date.now, wallStart = clock() } = {}) {
  const report = { windows: 0, gaps: 0, pending: 0, errors: 0, denied: 0, quietHours: 0, restored: 0 };
  const archive = archivedWindows.map(logReceipt).sort((a, b) => a.from - b.from);
  const firstReceipt = archive.find(w => w.from < end)?.from;
  let expired = 0, cleanStreakHours = 0;
  for (let i = start; i < end; i += DAY) {
    const until = Math.min(i + DAY, end);
    report.windows++;
    const r = await logs(logSql, i, until);
    // 서버 기준 시각에 상태 조회와 로그 조회 시간을 더한다. 응답이 올 때까지 만료된 구간은 보관본으로 입증한다.
    const elapsed = Math.max(0, clock() - wallStart);
    const effectiveRetentionStart = end + elapsed - DAY;
    const hours = (until - i) / HOUR;
    if (!validLog(r, i, until)) throw Error('TIER4_LOGS_INCOMPLETE');
    // 전체를 복원하기 부족한 영수증이라도 이미 확인한 오류를 지울 수 없다.
    const overlap = archive.filter(w => w.to > i && w.from < until);
    let windowErrors = Math.max(r.errors, overlap.reduce((n, w) => n + w.errors, 0));
    let windowDenied = Math.max(r.denied, overlap.reduce((n, w) => n + w.denied, 0));
    let hasGap = false, isPending = false;
    if (i < effectiveRetentionStart) {
      // 첫 버킷에 로그가 남아 있어도 보존 경계 이전의 사고까지 확인한 것은 아니다.
      const range = archivedRange(archive, i, until);
      const saved = range?.to === until ? range : null;
      const prefix = range && range.to < until ? range : null;
      let restoredQuietHours = saved?.quietHours ?? null;
      if (prefix && prefix.to >= effectiveRetentionStart) {
        const tail = await logs(logSql, prefix.to, until);
        const tailRetentionStart = end + Math.max(0, clock() - wallStart) - DAY;
        if (!validLog(tail, prefix.to, until)) throw Error('TIER4_LOGS_INCOMPLETE');
        windowErrors = Math.max(windowErrors, prefix.errors + tail.errors);
        windowDenied = Math.max(windowDenied, prefix.denied + tail.denied);
        if (prefix.to >= tailRetentionStart && tail.hours > 0) {
          restoredQuietHours = partitionQuietHours([...prefix.pieces, { from: prefix.to, to: until, hours: tail.hours }]);
        }
      }
      if (restoredQuietHours !== null) {
        report.restored++;
        report.quietHours += restoredQuietHours;
      } else {
        hasGap = true;
        report.gaps++;
        // 첫 보관 시각을 입증할 수 없는 공백이나 보관 시작 뒤 누락은 만료로 단정하지 않는다.
        // 첫 영수증이 창 중간에 시작했다면 그 이후부터 끝까지의 보관 기록도 빠짐없이 있어야 한다.
        if (i < firstReceipt && (until <= firstReceipt || archivedLog(archive, firstReceipt, until))) expired++;
      }
    } else if (r.hours > 0) {
      report.quietHours += quietHours(r, i, until);
    } else if (until - i < HOUR) {
      isPending = true;
      report.pending++;
    } else {
      hasGap = true;
      report.gaps++;
    }
    report.errors += windowErrors;
    report.denied += windowDenied;
    if (!hasGap && !isPending && windowErrors === 0 && windowDenied === 0) cleanStreakHours += Math.floor(hours);
    else cleanStreakHours = 0;
  }
  const active = report.gaps - expired;
  const logExpiredGaps = { hasGaps: report.gaps > 0, expired, active,
    reason: active ? 'ACTIVE_LOG_GAPS' : expired ? 'PRE_ARCHIVER_RETENTION_EXPIRED' : null };
  report.verifiedCleanHours = cleanStreakHours;
  report.rolling168hVerified = report.windows > 0 && logExpiredGaps.active === 0 &&
    logExpiredGaps.reason === 'PRE_ARCHIVER_RETENTION_EXPIRED' && report.pending === 0 &&
    report.errors === 0 && report.denied === 0 && report.verifiedCleanHours >= 168;
  return { report, logExpiredGaps };
}

// 독립 수집기가 제공한 UTC 일별 집계만 판독한다. 없는 날은 0회가 아니다.
export const sources = ['pc/wal', 'synk-auto-1/wal', 'company/dr-python'];
export function fallbackStatus(evidence, now) {
  const end = Math.floor(now / DAY) * DAY;
  return sources.map(source => {
    const days = new Set();
    let uses = 0, invalid = false;
    for (const x of evidence ?? []) {
      if (x?.source !== source) continue;
      const from = Date.parse(x.date + 'T00:00:00Z');
      if (!Number.isFinite(from) || new Date(from).toISOString().slice(0, 10) !== x.date) { invalid = true; continue; }
      if (from < end - 14 * DAY || from >= end) continue;
      if (days.has(from) || x.coveredSeconds !== 86400 || !count(x.native) || !count(x.fallback) ||
          x.native + x.fallback === 0) { invalid = true; continue; }
      days.add(from);
      uses += x.fallback;
    }
    return { source, days: days.size, uses: days.size ? uses : null, complete: !invalid && days.size === 14 };
  });
}

export function walDependency() {
  return ['워커검수루프.js','worker-loop/runner.cjs','worker-loop/cli.cjs']
    .some(file => fs.readFileSync(new URL(file, import.meta.url), 'utf8').includes('win32-wal-legacy.'));
}

export function exitFor(report) { return report.decision === 'REVIEW' ? 0 : 1; }

function fallbackBlockers(fallbacks, evidence, now) {
  const end = Math.floor(now / DAY) * DAY;
  // complete는 관측 일수만 나타낸다. 14일이 다 차도 폴백을 쓴 날이 있으면 보류다.
  return fallbacks.filter(x => !x.complete || x.uses > 0).map(({ source, days, uses }) => {
    const rows = evidence.filter(x => {
      if (x?.source !== source) return false;
      const from = Date.parse(x.date + 'T00:00:00Z');
      return from >= end - 14 * DAY && from < end && new Date(from).toISOString().slice(0, 10) === x.date;
    });
    const reason = !rows.length ? 'NO_EVIDENCE'
      : rows.some(x => count(x.fallback) && x.fallback > 0) ? 'FALLBACK_NONZERO'
      : rows.some(x => count(x.coveredSeconds) && x.coveredSeconds < 86400) ? 'UNDER_24H_CONTINUOUS_UPTIME'
      : 'INSUFFICIENT_14_DAYS';
    return { source, days, uses, reason };
  });
}

export async function retirement({ query, logs }, evidence = [], isImported = walDependency, archivedWindows = [], { clock = Date.now } = {}) {
  if (!Array.isArray(evidence)) ({ evidence, logWindows: archivedWindows } = parseEvidence(evidence));
  const wallStart = clock();
  const [{ status } = {}] = await query(statusSql);
  const now = Date.parse(status?.checked_at);
  const rows = status?.tables;
  if (!Number.isFinite(now) || !Array.isArray(rows) || rows.length !== targets.length ||
      !targets.every(t => rows.some(x => x.table_reg === t))) throw Error('TIER4_WATCH_INVALID');
  const times = rows.map(r => Date.parse(r.started_at));
  const due = rows.map(r => Date.parse(r.due_at));
  if (times.some((t, i) => !(t <= now && due[i] - t === 168 * HOUR)) || Math.max(...times) - Math.min(...times) > HOUR)
    throw Error('TIER4_WATCH_INTERVAL_INVALID');
  const tables = rows.map((r, i) => {
    const active = r.quarantine_active === true;
    const statsValid = r.track_counts_on === true && r.stats_reset_valid === true;
    const intact = now >= due[i] && active && statsValid && r.non_owner_grant_leaks === 0;
    const ok = r.drop_eligible === true && intact && r.read_delta === 0 && r.write_delta === 0;
    const isConditional = conditionalTargets.includes(r.table_reg);
    const seqScanDelta = r.seq_scan_delta ?? null, idxScanDelta = r.idx_scan_delta ?? null;
    const readPattern = idxScanDelta > 0 ? 'idx_scan_detected' : seqScanDelta > 0 ? 'seq_scan_only' : 'none';
    return {
      table: r.table_reg, reads: r.read_delta, writes: r.write_delta, grants: r.non_owner_grant_leaks,
      seqScanDelta, idxScanDelta, readPattern,
      group: retiredTargets.includes(r.table_reg) ? 'retired_genie_town' : 'conditional_drive_sync',
      statsValid, active, due: r.due_at, ok,
      retainedActive: isConditional && !ok && intact && count(r.read_delta) && count(r.write_delta),
    };
  });
  // 운영 관측 창은 collectLogWindows가 보관하는 시작 정각에 맞춘다.
  const logStart = Math.floor(Math.min(...times) / HOUR) * HOUR;
  const { report: log, logExpiredGaps } = await inspectLogs(logs, logStart, now, archivedWindows, { clock, wallStart });
  const fallbacks = fallbackStatus(evidence, now);
  const logsClear = (log.windows > 0 && log.gaps === 0 && log.pending === 0 && log.errors === 0 && log.denied === 0)
    || log.rolling168hVerified === true;
  const database = status.all_drop_eligible === true && tables.every(x => x.ok) && logsClear;
  const retiredDatabase = logsClear && tables.every(x => x.ok || x.retainedActive);
  const dropEligibleTables = tables.filter(x => x.ok).map(x => x.table);
  const retainActiveTables = tables.filter(x => x.retainedActive).map(x => x.table);
  const usageClear = fallbacks.every(x => x.complete && x.uses === 0);
  const walStillImported = isImported() !== false;
  const report = { checkedAt: status.checked_at, reviewOnly: true, database, retiredDatabase, dropEligibleTables,
    retainActiveTables, tables, log, fallbacks, usageClear, walStillImported,
    decision: (database || retiredDatabase) && usageClear && !walStillImported ? 'REVIEW' : 'HOLD' };
  report.diagnostics = {
    retiredNonZeroReads: tables.filter(x => retiredTargets.includes(x.table) && x.reads > 0)
      .map(({ table, reads, writes, seqScanDelta, idxScanDelta, readPattern }) =>
        ({ table, reads, writes, seqScanDelta, idxScanDelta, readPattern })),
    logExpiredGaps,
    fallbackBlockers: fallbackBlockers(fallbacks, evidence, now),
  };
  return report;
}

export const evidenceFile = path.join(os.homedir(), 'SYNK_보안', '폴백관측_일별집계.json');
export const evidenceSchema = 'synk-fallback-evidence/v1';

export function parseEvidence(input) {
  const data = Array.isArray(input) ? { evidence: input, logWindows: [] } : input;
  if ((data?.schema !== undefined && data.schema !== evidenceSchema) || !Array.isArray(data?.evidence)
      || !Array.isArray(data.logWindows)) throw Error('TIER4_EVIDENCE_INVALID');
  for (const r of data.evidence) {
    const day = Date.parse(r?.date + 'T00:00:00Z');
    if (!sources.includes(r?.source) || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== r.date ||
        ![r.native, r.fallback, r.coveredSeconds].every(count) || r.coveredSeconds > 86400) throw Error('TIER4_EVIDENCE_INVALID');
  }
  return { evidence: data.evidence, logWindows: data.logWindows.map(logReceipt) };
}

export function readEvidence(file = evidenceFile, optional = false, { preserve = false } = {}) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const parsed = parseEvidence(data);
    return preserve && !Array.isArray(data) ? data : parsed;
  } catch (e) {
    if (optional && e.code === 'ENOENT') return { evidence: [], logWindows: [] };
    throw Error('TIER4_EVIDENCE_INVALID');
  }
}

if (typeof import.meta.main !== 'boolean') throw Error('TIER4_NODE_RUNTIME_UNSUPPORTED');
if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--관측')) throw Error('TIER4_BAD_ARGS');
    const { evidence, logWindows } = readEvidence(args[1], !args.length);
    const report = await retirement(tier4Reader(), evidence, walDependency, logWindows);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = exitFor(report);
  } catch (e) { failRead(e); }
}
