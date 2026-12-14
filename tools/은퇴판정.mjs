#!/usr/bin/env node
// node tools/은퇴판정.mjs [--관측 <두 폴백의 일별 집계.json>]
// 읽기 전용. 0 = 별도 삭제 검토 가능, 1 = 보류, 2 = 조회/입력 실패. 삭제·권한 복원은 하지 않는다.
import fs from 'node:fs';
import { tier4Reader, failRead } from './lib/tier4-read.mjs';

const HOUR = 3600_000;
const DAY = HOUR * 24;
export const targets = [
  'engine.synk_fortune_state', 'engine.synk_modern_town_state', 'engine.synk_modern_town_commands',
  'engine.synk_academy_towns', 'engine.synk_academy_town_memberships', 'engine.synk_academy_town_activity',
  'ops.synkbrief_drive_sync_state',
];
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
export async function checkLogs(logs, start, end) {
  const report = { windows: 0, gaps: 0, pending: 0, errors: 0, denied: 0 };
  // 관리 API는 최대 24시간. 보존 기한으로 사라진 자료와 빈 시간대를 구분한다.
  for (let i = Math.floor(start / HOUR) * HOUR; i < end; i += DAY) {
    const until = Math.min(i + DAY, end);
    report.windows++;
    const r = await logs(logSql, i, until);
    if (![r?.events, r?.hours, r?.errors, r?.denied].every(count) || r.events < r.hours)
      throw Error('TIER4_LOGS_INCOMPLETE');
    report.errors += r.errors;
    report.denied += r.denied;
    const hours = (until - i) / HOUR;
    if (r.hours !== Math.ceil(hours)) {
      if (!Number.isInteger(hours) && r.hours === Math.floor(hours)) report.pending++;
      else report.gaps++;
    }
  }
  return report;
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

export async function retirement({ query, logs }, evidence = [], isImported = walDependency) {
  const [{ status } = {}] = await query(statusSql);
  const now = Date.parse(status?.checked_at);
  const rows = status?.tables;
  if (!Number.isFinite(now) || !Array.isArray(rows) || rows.length !== targets.length ||
      !targets.every(t => rows.some(x => x.table_reg === t))) throw Error('TIER4_WATCH_INVALID');
  const times = rows.map(r => Date.parse(r.started_at));
  const due = rows.map(r => Date.parse(r.due_at));
  if (times.some((t, i) => !(t <= now && due[i] - t === 168 * HOUR)) || Math.max(...times) - Math.min(...times) > HOUR)
    throw Error('TIER4_WATCH_INTERVAL_INVALID');
  const tables = rows.map((r, i) => ({
    table: r.table_reg, reads: r.read_delta, writes: r.write_delta, grants: r.non_owner_grant_leaks,
    statsValid: r.track_counts_on === true && r.stats_reset_valid === true,
    active: r.quarantine_active === true, due: r.due_at,
    ok: r.drop_eligible === true && now >= due[i] && r.quarantine_active === true &&
      r.track_counts_on === true && r.stats_reset_valid === true &&
      r.read_delta === 0 && r.write_delta === 0 && r.non_owner_grant_leaks === 0,
  }));
  const log = await checkLogs(logs, Math.min(...times), now);
  const fallbacks = fallbackStatus(evidence, now);
  const database = status.all_drop_eligible === true && tables.every(x => x.ok) &&
    log.windows > 0 && log.gaps === 0 && log.pending === 0 && log.errors === 0 && log.denied === 0;
  const usageClear = fallbacks.every(x => x.complete && x.uses === 0);
  // 폴백 파일에 네이티브 배분과 복구 진입점도 함께 있다. 실제 import가 남았으면 통째로 없앨 수 없다.
  const walStillImported = isImported() !== false;
  return { checkedAt: status.checked_at, reviewOnly: true, database, tables, log, fallbacks, usageClear, walStillImported,
    decision: database && usageClear && !walStillImported ? 'REVIEW' : 'HOLD' };
}

if (typeof import.meta.main !== 'boolean') throw Error('TIER4_NODE_RUNTIME_UNSUPPORTED');
if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--관측')) throw Error('TIER4_BAD_ARGS');
    const evidence = args.length ? JSON.parse(fs.readFileSync(args[1], 'utf8')) : [];
    if (!Array.isArray(evidence)) throw Error('TIER4_EVIDENCE_INVALID');
    const report = await retirement(tier4Reader(), evidence);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = exitFor(report);
  } catch (e) { failRead(e); }
}
