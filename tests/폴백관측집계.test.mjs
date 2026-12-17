import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { companyExport, collectEvidence, coveredSeconds, mergeEvidence, collectLogWindows } from '../tools/폴백관측집계.mjs';
import { checkLogs, retirement, readEvidence, sources, targets, retiredTargets, conditionalTargets,
  statusSql, logSql, fallbackStatus } from '../tools/은퇴판정.mjs';

const hour = 3600000, day = hour * 24;
const now = Date.parse('2026-12-20T14:15:00Z');
const today = Math.floor(now / day) * day;
const iso = ms => new Date(ms).toISOString();
const date = ms => iso(ms).slice(0, 10);
const row = (source, ms, fallback = 0) => ({ source, date: date(ms), native: 1, fallback, coveredSeconds: 86400 });
const all = sources.flatMap(source => Array.from({ length: 14 }, (_, i) => row(source, today - day * (i + 1))));
const start = today - 7 * day + 12 * hour;
const watch = () => ({ checked_at: iso(now), all_drop_eligible: false,
  tables: targets.map(table_reg => ({ table_reg, started_at: iso(start), due_at: iso(start + day * 7),
    quarantine_active: true, stats_reset_valid: true, track_counts_on: true, read_delta: 0, write_delta: 0,
    drop_eligible: true, non_owner_grant_leaks: 0 })) });
const logs = async (sql, from, to) => {
  assert.equal(sql, logSql);
  return { events: 100, hours: Math.ceil((to - from) / hour), errors: 0, denied: 0 };
};
const empty = { events: 0, hours: 0, errors: 0, denied: 0 };
function reader(status = watch(), get = logs) {
  return { query: async sql => { assert.equal(sql, statusSql); return [{ status }]; }, logs: get };
}
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-telemetry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}
function json(file, value) { fs.writeFileSync(file, JSON.stringify(value)); }

test('완료된 UTC 날짜만 하루로 센다. 재부팅 전후, 오늘, 무실행과 중복 관측은 합산하지 않는다', () => {
  const yesterday = row('pc/wal', now - day);
  assert.equal(coveredSeconds(yesterday, now, 48 * 3600), 86400);
  assert.equal(coveredSeconds(yesterday, now, 15 * 3600), 2700);
  assert.equal(coveredSeconds(yesterday, now, 2 * 3600), 0);
  assert.equal(coveredSeconds({ ...yesterday, native: 0 }, now, 864000), 0);
  assert.equal(coveredSeconds(row('pc/wal', now), now, 864000), 51300);
  const sample = [{ ...yesterday, coveredSeconds: 60000, fallback: 2 }, row('pc/wal', now)];
  const merged = mergeEvidence(sample, [{ ...yesterday, coveredSeconds: 40000 }, ...sample], now);
  assert.deepEqual(merged, [sample[0], { ...sample[1], coveredSeconds: 51300 }]);
  assert.deepEqual(mergeEvidence(merged, sample, now), merged);
  assert.equal(fallbackStatus(merged, now)[0].complete, false);
});

test('PC와 두 서버의 누적 결과를 한 번씩 저장하고 원격 실패와 재집계 뒤에도 폴백을 보존한다', async t => {
  const dir = temp(t);
  const file = path.join(dir, 'evidence.json'), autoFile = path.join(dir, 'auto.json'), companyFile = path.join(dir, 'company.json');
  const at = now - day;
  json(path.join(dir, 'wal-usage-' + date(at) + '.json'), { date: date(at), firstObservedAtMs: at, lastObservedAtMs: at, native: 4, fallback: 0 });
  json(path.join(dir, 'wal-' + date(at) + '.json'), row('pc/wal', at, 9)); // 다른 브리지의 카운터
  json(autoFile, { evidence: [row(sources[1], at, 3)] });
  json(companyFile, [row(sources[2], at), row(sources[2], now)]);
  const opts = { file, now, pcDir: dir, uptime: 48 * 3600, autoFile, companyFile, reader: reader(), probe: () => {} };
  const first = await collectEvidence(opts);
  assert.deepEqual(first.issues, []);
  assert.equal(first.evidence.length, 4);
  assert.equal(first.evidence.find(x => x.source === 'pc/wal').native, 4);
  assert.equal(first.evidence.find(x => x.source === 'pc/wal').fallback, 0);
  assert.equal(first.evidence.find(x => x.date === date(now)).coveredSeconds, 51300);
  assert.equal(first.evidence.filter(x => x.coveredSeconds === 86400).length, 3);
  assert.equal(first.logWindows.length, 2);
  assert.deepEqual(await collectEvidence(opts), first);
  fs.unlinkSync(autoFile);
  const again = await collectEvidence({ ...opts, reader: { query() { throw Error('offline'); } } });
  assert.deepEqual(again.issues, ['postgres_logs', sources[1]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).lastIssues, again.issues);
  assert.deepEqual(again.evidence, first.evidence);
  assert.equal(again.evidence.find(x => x.source === sources[1]).fallback, 3);
  assert.deepEqual(readEvidence(file), { evidence: first.evidence, logWindows: first.logWindows });
  assert.ok(!fs.readdirSync(dir).some(n => n.endsWith('.lock') || n.endsWith('.tmp')));
});

test('12시간 실측 두 번을 관측 시작 정각에 맞춰 이어 24시간 보관 영수증으로 만든다', async () => {
  const query = reader();
  const t = start + 7 * hour + 900000;
  let archive = await collectLogWindows(query, [], t);
  assert.equal(archive[0].hours, 7);
  archive = await collectLogWindows(query, archive, t + 12 * hour);
  archive = await collectLogWindows(query, archive, t + day);
  assert.deepEqual(archive[0], { from: start, to: start + day, events: 300, hours: 24, errors: 0, denied: 0 });
  assert.equal(archive[1].hours, 7);
  assert.deepEqual(await collectLogWindows(query, archive, t + day), archive);
  assert.equal((await checkLogs(async () => empty, start, start + 2 * day, archive)).gaps, 1);
});

test('보존 중인 조용한 7시간과 만료로 잘린 창을 구분하고 사라진 창은 일치하는 실측 기록만 복원한다', async () => {
  const quiet = { events: 18, hours: 17, errors: 0, denied: 0 };
  const to = start + 2 * day;
  const receipt = { from: iso(start), to: iso(start + day), ...quiet };
  const current = async (_, from) => from === start ? empty : quiet;
  assert.equal((await checkLogs(current, start, to)).gaps, 1);
  assert.equal((await checkLogs(async () => quiet, start, to)).gaps, 1);
  const good = await checkLogs(current, start, to, [receipt]);
  assert.deepEqual([good.gaps, good.quietHours, good.restored], [0, 14, 1]);
  assert.equal((await checkLogs(current, start, to, [{ ...receipt, from: start + hour }])).gaps, 1);
  assert.equal((await checkLogs(current, start, to, [{ ...receipt, denied: 1 }])).denied, 1);
  assert.equal((await checkLogs(async () => ({ ...empty, errors: 1 }), start, to, [receipt])).errors, 2);
  await assert.rejects(checkLogs(async () => ({ ...quiet, events: 1 }), start, to), /INCOMPLETE/);
});

test('은퇴 여섯 표와 사용 중인 동기화 표를 분리하며 보관 로그, 통계, 차단 건수와 14일 폴백을 모두 확인한다', async () => {
  const status = watch();
  Object.assign(status.tables.at(-1), { write_delta: 536, drop_eligible: false });
  const logWindows = Array.from({ length: 7 }, (_, i) => ({ from: start + i * day, to: start + (i + 1) * day,
    events: 100, hours: 17, errors: 0, denied: 0 }));
  const archived = reader(status, async (...args) => args[1] < start + day * 7 ? empty : logs(...args));
  const evidence = { evidence: all, logWindows };
  const r = await retirement(archived, evidence);
  assert.equal(r.database, false);
  assert.equal(r.retiredDatabase, true);
  assert.equal(r.decision, 'REVIEW');
  assert.deepEqual(r.dropEligibleTables, retiredTargets);
  assert.deepEqual(r.retainActiveTables, conditionalTargets);
  assert.equal(r.tables.at(-1).group, 'conditional_drive_sync');
  assert.equal(r.tables[0].group, 'retired_genie_town');
  assert.equal((await retirement(archived, all)).decision, 'HOLD');
  assert.equal((await retirement(archived, { ...evidence, evidence: [{ ...all[0], fallback: 1 }, ...all.slice(1)] })).decision, 'HOLD');
  for (const patch of [{ non_owner_grant_leaks: 1 }, { track_counts_on: false }, { read_delta: null },
    { write_delta: -1 }, { quarantine_active: false }, { stats_reset_valid: false }]) {
    const original = status.tables.at(-1);
    status.tables[6] = { ...original, ...patch };
    assert.equal((await retirement(archived, evidence)).decision, 'HOLD');
    status.tables[6] = original;
  }
  logWindows[0].errors = 1;
  assert.equal((await retirement(archived, evidence)).decision, 'HOLD');
  logWindows[0].errors = 0;
  status.tables[0].read_delta = 1;
  assert.equal((await retirement(archived, evidence)).decision, 'HOLD');
});

test('잘못된 관측 파일과 잘못된 기본 파일은 관리 API를 열기 전에 종료 2로 거절한다', t => {
  const home = temp(t);
  const dir = path.join(home, 'SYNK_보안');
  fs.mkdirSync(dir);
  const file = path.join(dir, '폴백관측_일별집계.json');
  json(file, all);
  assert.deepEqual(readEvidence(file), { evidence: all, logWindows: [] });
  for (const value of [{ evidence: all, logWindows: {} }, { evidence: [{}], logWindows: [] }, 'bad']) {
    json(file, value);
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/은퇴판정.mjs', import.meta.url)),
      ...(value === 'bad' ? [] : ['--관측', file])], { encoding: 'utf8', windowsHide: true,
      env: { ...process.env, USERPROFILE: home, HOME: home } });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /TIER4_EVIDENCE_INVALID/);
  }
});

test('브리지는 로드만으로 레거시를 읽지 않고 commit과 recover를 각각 한 번씩 세며 관측 실패에도 복구한다', t => {
  const root = temp(t);
  const r = spawnSync(process.execPath, ['-e', [
    "const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');",
    "const wal = require('./tools/worker-loop/wal-bridge.cjs');",
    "wal.protectRunDir('.', 'linux'); wal.bridgeSpec(); wal.daclOnlyOwner('', 'S-1-1-0');",
    "assert.equal(require.cache[require.resolve('./tools/worker-loop/win32-wal-legacy.cjs')], undefined);",
    "const repoRoot = process.env.SYNK_CORTEX_TELEMETRY_DIR;",
    "assert.equal(wal.commitWithWal({repoRoot,runId:'empty'}).code,0);",
    "assert.equal(wal.recoverOrRollbackWal({repoRoot,runId:'empty'}).code,0);",
    "const n = fs.readdirSync(repoRoot).filter(f => /^wal-usage-.*json$/.test(f));",
    "assert.equal(n.length,1);const usage=JSON.parse(fs.readFileSync(path.join(repoRoot,n[0])));",
    "assert.deepEqual([usage.native, usage.fallback],[0,2]);",
    "process.env.SYNK_CORTEX_TELEMETRY_DIR = path.join(repoRoot,n[0]);",
    "assert.equal(wal.recoverOrRollbackWal({repoRoot,runId:'missing'}).code,0);",
  ].join('\n')], { cwd: new URL('../', import.meta.url), encoding: 'utf8', windowsHide: true,
    env: { ...process.env, SYNK_CORTEX_NATIVE: 'off', SYNK_CORTEX_TELEMETRY_DIR: root } });
  assert.equal(r.status, 0, r.stderr);
});

test('자동화 서버 프로브가 실제 한 파일을 반입하고, 전용 일별 파일과 21일 내보내기에 한 번만 센다', async t => {
  const root = temp(t);
  const p = { state: path.join(root, 'state'), exports: path.join(root, 'exports') };
  const dir = path.join(p.state, 'telemetry', 'wal');
  const { exportWal } = await import('../tools/자동화서버/jobs/nightly-qa.mjs');
  const { 돌리기 } = await import('../tools/자동화서버/lib/공통.mjs');
  p.repo = fileURLToPath(new URL('../', import.meta.url));
  const previous = { ...process.env };
  process.env.SYNK_CORTEX_TELEMETRY_DIR = dir;
  process.env.SYNK_CORTEX_NATIVE = 'off';
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const n of [1, 21]) {
      const at = Date.now() - n * day;
      json(path.join(dir, 'wal-usage-' + date(at) + '.json'), { date: date(at), firstObservedAtMs: at,
        lastObservedAtMs: at, native: 7, fallback: 1 });
    }
    const other = path.join(dir, 'wal-' + date(Date.now() - day) + '.json');
    json(other, { otherBridge: true });
    await exportWal({ p, node: process.execPath, run: 돌리기, childEnv: opts => ({ ...process.env, ...opts }) });
    const { evidence } = JSON.parse(fs.readFileSync(path.join(p.exports, 'telemetry', 'synk-auto-1-wal.json')));
    assert.equal(evidence.length, 2);
    assert.equal(evidence[0].native, 7);
    const { coveredSeconds: seconds, ...daily } = evidence[1];
    assert.equal(daily.source, 'synk-auto-1/wal');
    assert.deepEqual([daily.native, daily.fallback], [0, 1]);
    assert.ok(seconds < 86400);
    assert.deepEqual(JSON.parse(fs.readFileSync(other)), { otherBridge: true });
    const bridgeRow = JSON.parse(fs.readFileSync(path.join(dir, 'wal-' + daily.date + '.json')));
    assert.deepEqual([bridgeRow.source, bridgeRow.fallback], ['wal', 1]);
    const usage = JSON.parse(fs.readFileSync(path.join(dir, 'wal-usage-' + daily.date + '.json')));
    assert.deepEqual({ source: daily.source, ...usage }, daily);
  } finally {
    for (const key of ['SYNK_CORTEX_TELEMETRY_DIR', 'SYNK_CORTEX_NATIVE']) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

const bridgePath = fileURLToPath(new URL('../docs/마케팅/온라인마케팅지도/engagement/company/deploy/company-dr-rs/bridge.py', import.meta.url));
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

test('회사 DR은 실사용 일자만 21일까지 읽고 재조회해도 수치와 파일이 그대로다', t => {
  const root = temp(t);
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', `
import json, runpy, sys
from pathlib import Path
lib = runpy.run_path(sys.argv[1])
record, read = lib['record_usage'], lib['read_evidence']
now = ${now}
root = Path(sys.argv[2])
assert read(now) == [] and not list(root.iterdir())
record('native', now - 21 * 86400000)
record('native', now - 20 * 86400000)
record('fallback', now)
record('native', now - 1000)
before = {f.name: f.read_bytes() for f in root.iterdir()}
rows = read(now)
assert rows == read(now) and before == {f.name: f.read_bytes() for f in root.iterdir()}
print(json.dumps(rows))
`, bridgePath, root], { encoding: 'utf8', windowsHide: true, env: { ...process.env, SYNK_DR_TELEMETRY_DIR: root } });
  assert.equal(r.status, 0, r.stderr || String(r.error));
  assert.equal(r.stderr, '');
  const rows = JSON.parse(r.stdout);
  assert.deepEqual(rows.map(x => [x.date, x.source, x.native, x.fallback]), [
    [date(now - 20 * day), sources[2], 1, 0], [date(now), sources[2], 1, 1],
  ]);
  assert.ok(rows[1].coveredSeconds >= 0 && rows[1].coveredSeconds <= 51300);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'dr-' + date(now) + '.json'))),
    { source: sources[2], date: date(now), native: 1, fallback: 1, firstObservedAtMs: now - 1000, lastObservedAtMs: now });
});

test('회사 서버 읽기는 primary에서 비활성, 미설치, 설치 직후를 구별하고 합성 실행을 하지 않는다', async t => {
  const dir = temp(t), env = path.join(dir, 'company.env'), bridge = path.join(dir, 'bridge.py');
  const before = process.env.PATH;
  const run = async (role, source) => {
    assert.equal(role, 'primary');
    if (process.platform === 'win32') assert.match(process.env.PATH.split(';')[0], /OpenSSH$/i);
    const input = source.replace('/etc/synk/company.env', env.replaceAll('\\', '/'))
      .replace('/opt/synk/current/docs/마케팅/온라인마케팅지도/engagement/company/deploy/backup-media.py', path.join(dir, 'backup-media.py').replaceAll('\\', '/'))
      .replace('/opt/synk/company-dr/bridge.py', bridge.replaceAll('\\', '/'));
    const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-'], { input, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(await companyExport(run), { ok: false, code: 'COMPANY_DR_TELEMETRY_NOT_INSTALLED' });
  fs.writeFileSync(bridge, 'def read_evidence(): return []\ndef resolve(*args): raise AssertionError()\n');
  fs.writeFileSync(env, 'export SYNK_COMPANY_DR_NATIVE="off" # disabled\n');
  const disabled = await companyExport(run);
  assert.deepEqual(disabled, { ok: false, code: 'COMPANY_DR_NATIVE_DISABLED' });
  fs.writeFileSync(env, 'SYNK_COMPANY_DR_NATIVE=auto\n');
  const ready = await companyExport(run);
  assert.deepEqual(ready, { ok: true, ready: true, evidence: [], deployWired: null });
  assert.equal(process.env.PATH, before);
  const autoFile = path.join(dir, 'auto'), companyFile = path.join(dir, 'company');
  const opts = { file: path.join(dir, 'data'), pcDir: dir, probe() {}, reader: reader(), now, autoFile, companyFile };
  json(autoFile, [row(sources[1], today - day)]);
  json(companyFile, ready);
  const first = await collectEvidence(opts);
  assert.deepEqual(first.issues, []);
  assert.equal(first.evidence.filter(r => r.source === sources[2]).length, 0);
  for (const invalid of [disabled, { evidence: [] }, { ...ready, evidence: [row(sources[1], now)] }]) {
    json(companyFile, invalid);
    assert.deepEqual((await collectEvidence(opts)).issues, [sources[2]]);
  }
  json(autoFile, ready);
  json(companyFile, ready);
  assert.deepEqual((await collectEvidence(opts)).issues, [sources[1]]);
});

test('07시부터 정오까지 무트래픽이어도 전날 정오 창을 닫고 19시까지 이어 받는다', async () => {
  const seven = start + 19 * hour, noon = start + day, end = noon + 7 * hour;
  const previous = [{ from: start, to: seven, ...empty, events: 20, hours: 19 }];
  const calls = [];
  const archive = await collectLogWindows(reader(watch(), async (sql, from, to) => {
    calls.push([from, to]);
    return from === seven ? empty : logs(sql, from, to);
  }), previous, end);
  assert.deepEqual(calls, [[seven, noon], [noon, end]]);
  assert.deepEqual(archive, [{ ...previous[0], to: noon }, { from: noon, to: end, ...empty, hours: 7, events: 100 }]);
});

test('무트래픽 영수증 시작이 보존 하한을 지나면 07시부터 이어 받아 정오에 24시간 창을 닫는다', async () => {
  const yesterday = start + day, noon = start + 2 * day;
  const seven = noon - 5 * hour, end = noon + 7 * hour;
  const previous = [{ from: yesterday, to: seven, ...empty }];
  const calls = [];
  const archive = await collectLogWindows(reader(watch(), async (sql, from, to) => {
    calls.push([from, to]);
    return from === seven ? { ...empty, hours: 3, events: 3 } : logs(sql, from, to);
  }), previous, end + 15 * 60000);
  assert.deepEqual(calls, [[seven, noon], [noon, end]]);
  assert.deepEqual(archive, [
    { from: yesterday, to: noon, ...empty, hours: 3, events: 3 },
    { from: noon, to: end, ...empty, hours: 7, events: 100 },
  ]);
});

test('07시 기준으로 무트래픽이 이틀 이어져도 완성된 하루와 보존 하한을 지난 12시간을 다시 읽지 않는다', async () => {
  const zero = today + 7 * hour, one = zero + day, two = one + day, three = two + day;
  const evening = two + 12 * hour, quarter = 15 * 60000;
  const calls = [];
  const query = reader({ tables: [{ started_at: iso(zero) }] }, async (_, from, to) => {
    calls.push([from, to]);
    return empty;
  });
  const full = { ...empty, from: one, to: two };
  const first = await collectLogWindows(query, [], two);
  assert.deepEqual(first, [full]);
  assert.deepEqual(calls.splice(0), [[one, two]]);
  const second = await collectLogWindows(query, first, evening + quarter);
  assert.deepEqual(calls.splice(0), [[two, evening]]);
  assert.deepEqual(second, [full, { ...empty, from: two, to: evening }]);
  const last = await collectLogWindows(query, second, three + quarter);
  assert.deepEqual(calls, [[evening, three]]);
  assert.deepEqual(last, [full, { ...empty, from: two, to: three }]);
});

test('기존 겹침은 확정된 앞 창에 사고 최댓값만 남기고 관측 시작을 가로지르는 옛 창을 버린다', async () => {
  const end = start + 36 * hour, noon = start + day;
  const previous = { ...empty, from: start - day, to: start };
  const full = { ...empty, from: start, to: noon, errors: 1 };
  const active = { ...empty, from: noon + hour, to: end, hours: 5, events: 7 };
  const windows = [
    active,
    { ...empty, from: noon, to: end, denied: 3 },
    { ...empty, from: start + 13 * hour, to: noon, errors: 4, denied: 1 },
    { ...empty, from: start + 12 * hour, to: noon, errors: 2, denied: 2, events: 5, hours: 2 },
    full, { ...empty, from: start - hour, to: start + hour }, previous,
  ];
  const query = reader(watch(), () => assert.fail('확정된 구간을 재조회했다'));
  const fixed = await collectLogWindows(query, windows, end + 900000);
  assert.deepEqual(fixed, [previous, { ...full, errors: 4, denied: 2 }, { ...active, denied: 3 }]);
  assert.deepEqual(await collectLogWindows(query, fixed, end + 900000), fixed);
  await assert.rejects(collectLogWindows(query, [{ ...full, to: start }], end), /TIER4_EVIDENCE_INVALID/);
});

test('미완료 유휴 구간 앞에 남아 있는 조회 가능한 빈 시간도 다시 채운다', async () => {
  const first = start + 3 * hour, end = first + 5 * hour;
  const windows = [{ ...empty, from: start, to: first, hours: 2, events: 2 },
    { ...empty, from: first + hour, to: end, errors: 2 }];
  const query = reader(watch(), async (_, from, to) => {
    assert.deepEqual([from, to], [first, end]);
    return { ...empty, hours: 5, events: 7, errors: 1 };
  });
  assert.deepEqual(await collectLogWindows(query, windows, end),
    [{ ...empty, from: start, to: end, hours: 7, events: 9, errors: 2 }]);
});

test('미완료 유휴 구간은 시작부터 재조회하고 겹친 오류와 거부는 한 번만 센다', async () => {
  const t1 = start + 4 * hour, t2 = t1 + hour, t3 = t2 + 2 * hour;
  const initial = { ...watch(), tables: [{ started_at: iso(t1) }] };
  const first = await collectLogWindows(reader(initial, async () => ({ ...empty, errors: 1, denied: 2 })), [], t2);
  const prior = { ...empty, from: start, to: t1, events: 4, hours: 4 };
  assert.deepEqual(first, [{ ...empty, errors: 1, denied: 2, from: t1, to: t2 }]);
  const retry = reader(watch(), async (_, from, to) => {
    assert.deepEqual([from, to], [t1, t3]);
    return { ...empty, events: 5, hours: 2, errors: 1, denied: 1 };
  });
  assert.deepEqual(await collectLogWindows(retry, [prior, ...first], t3),
    [{ from: start, to: t3, events: 9, hours: 6, errors: 1, denied: 2 }]);
});

test('CLI는 일부 원천 실패를 종료 1로 알리고 저장한 증빙은 은퇴 판정에서 다시 읽힌다', t => {
  const home = temp(t), auto = path.join(home, 'auto.json'), company = path.join(home, 'company.json');
  json(auto, [row(sources[1], Date.now() - day)]);
  json(company, { ok: false, code: 'COMPANY_DR_NATIVE_DISABLED' });
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/폴백관측집계.mjs', import.meta.url)), '--json'],
    { encoding: 'utf8', windowsHide: true, env: { ...process.env, USERPROFILE: home, HOME: home, NODE_TEST_CONTEXT: 'test',
      DRAMA_PILOT_PROJECT_REF: 'offline-test', SYNK_AUTO_WAL_EXPORT: auto,
      SYNK_COMPANY_DR_EXPORT: company, SYNK_CORTEX_TELEMETRY_DIR: '' } });
  assert.equal(r.status, 1, r.stderr);
  const file = path.join(home, 'SYNK_보안', '폴백관측_일별집계.json');
  const { issues } = JSON.parse(r.stdout);
  assert.ok(issues.includes(sources[2]));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).lastIssues, issues);
  assert.equal(readEvidence(file).evidence[0].source, sources[1]);
});
