import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import childProcess, { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { companyExport, collectEvidence, collectPcWalEvidence, coveredSeconds, mergeEvidence, collectLogWindows } from '../tools/폴백관측집계.mjs';
import telemetry from '../tools/worker-loop/wal-telemetry.cjs';
import locks from '../tools/worker-loop/wal-lock.cjs';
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
const fixedClock = { clock: () => 0 };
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

function usage(dir, at, native = 1, fallback = 0) {
  json(path.join(dir, 'wal-usage-' + date(at) + '.json'),
    { date: date(at), firstObservedAtMs: at, lastObservedAtMs: at, native, fallback });
}

test('PC 전원 이력은 자정 직전 상태부터 검증하고 정상 종료와 다음 부팅 사이만 이어 센다', () => {
  const start = today - day;
  const sample = row(sources[0], start);
  const boot = { ts: start - hour, id: 12 }, off = { ts: start + hour + 555, id: 6006 };
  const restart = { ts: start + 9 * hour + 777, id: 6005 };
  const calculate = (powerEvents, patch = {}, hasPrevDayUsage = true, at = now) =>
    telemetry.coveredSecondsWithPower({ ...sample, ...patch }, at, 15 * 3600, { powerEvents, hasPrevDayUsage });
  const timeline = [restart, off, boot];
  assert.equal(calculate(timeline), 86400);
  assert.equal(timeline[0], restart);
  assert.equal(calculate([{ ts: start - hour, id: 13 }, restart]), 86400);
  assert.equal(calculate(timeline, {}, true, start + 16 * hour + 999), 16 * 3600);
  const base = coveredSeconds(sample, now, 15 * 3600);
  assert.equal(base, 2700);
  assert.equal(calculate(timeline, {}, false), base);
  assert.equal(calculate(timeline, { fallback: 1 }), base);
  assert.equal(calculate(timeline, { native: 0, fallback: 1 }), base);
  assert.equal(calculate(timeline, { firstObservedAtMs: start + 2 * hour }), base);
  for (const events of [null, {}, [], [off, restart], [boot, restart], [boot, off], [boot, off, { ...restart, id: 13 }],
    [boot, { ts: NaN, id: 13 }], [boot, { id: 999, ts: start }], [null], [{ ...boot, id: 6008 }, restart]]) {
    assert.equal(calculate(events), base);
  }
  for (const id of [41, 6008]) {
    for (const ts of [start, start + hour, today, today + hour]) assert.equal(calculate([...timeline, { ts, id }]), base);
  }
  if (process.platform !== 'win32') assert.equal(telemetry.readWindowsPowerEvents({ nowMs: now }), null);
});

test('Windows 실측 순서에서 사후 장애 보고는 당일만 막고 두 공급자의 정상 재부팅은 이어 센다', () => {
  const at = time => Date.parse('2026-12-' + time + 'Z');
  const events = [
    ['16T01:40:37', 12], ['16T01:40:40', 41], ['16T01:40:56', 6005], ['16T01:40:56', 6008],
    ['17T01:50:00', 6006], ['17T01:50:07', 13], ['17T01:50:22', 12], ['17T01:50:40', 6005],
    ['19T00:27:00', 6006], ['19T00:27:08', 13], ['19T00:27:23', 12], ['19T00:27:40', 6005],
  ].map(([time, id]) => ({ ts: at(time), id }));
  const measured = at('19T02:00:00'), uptime = (measured - at('19T00:27:23')) / 1000;
  // 16일도 이전 상태가 있어야 장애 보고 때문에 보정이 거절됐는지 확인할 수 있다.
  const powerEvents = [{ ts: at('15T23:00:00'), id: 13 }, ...events];
  const seconds = d => telemetry.coveredSecondsWithPower(row(sources[0], at(d + 'T12:00:00')), measured, uptime,
    { powerEvents, hasPrevDayUsage: true });
  assert.equal(seconds(16), telemetry.coveredSeconds(row(sources[0], at('16T12:00:00')), measured, uptime));
  assert.equal(seconds(17), 86400);
  assert.equal(seconds(18), 86400);
  powerEvents.reverse(); // 같은 시각의 6008과 6005가 역순으로 도착해도 같다.
  assert.equal(seconds(17), 86400);
});

test('전원 쌍은 다른 공급자끼리 180초까지 한 번만 합치고 자정 뒤 첫 부팅의 지연 보고를 확인한다', () => {
  const start = today - day, sample = row(sources[0], start);
  const base = telemetry.coveredSeconds(sample, now, 15 * 3600);
  const calc = (...entries) => telemetry.coveredSecondsWithPower(sample, now, 15 * 3600,
    { hasPrevDayUsage: true, powerEvents: entries.map(([id, ts]) => ({ id, ts })) });
  const boot = [12, start - hour], off = [13, start + hour], on = [12, start + 2 * hour];
  for (const [a, b] of [[12, 6005], [6005, 12], [13, 6006], [6006, 13]]) {
    const isBoot = a === 12 || a === 6005;
    const prefix = isBoot ? [boot, off] : [boot];
    const suffix = isBoot ? [] : [[12, start + 4 * hour]];
    const pair = (id, ms, ...extra) => calc(...prefix, [a, on[1]], [id, on[1] + ms], ...extra, ...suffix);
    assert.equal(pair(b, 180_000), 86400);
    assert.equal(pair(b, 180_001), base);
    assert.equal(pair(a, 1), base);
    assert.equal(pair(b, 1000, [a, on[1] + 2000]), base);
  }
  assert.equal(calc([12, start - 1000], [6005, start + 1000]), 86400);
  assert.equal(calc(boot, [6006, today - 1000], [13, today + 1000], [12, today + hour]), 86400);
  for (const id of [41, 6008]) {
    assert.equal(calc(boot, off, on, [12, today], [id, today + 600_000]), base);
    assert.equal(calc(boot, off, on, [12, today], [id, today + 600_001]), base);
    assert.equal(calc(boot, off, on, [id, today + hour]), base);
    assert.equal(calc(boot, off, on, [6006, today], [12, today + 5000], [id, today + 8000]), 86400);
    assert.equal(calc(boot, [id, start - 1], off, on), 86400);
  }
});

test('자정에 켜져 있던 세션은 다음 날 첫 종료 또는 연속 가동이 확인돼야 하루를 채운다', () => {
  const start = today - day, sample = row(sources[0], start);
  const boot = { id: 12, ts: start - day + 10 * hour };
  const restart = today + 8 * hour;
  const calc = (after, lastBoot = restart) => telemetry.coveredSecondsWithPower(sample, now, (now - lastBoot) / 1000,
    { hasPrevDayUsage: true, powerEvents: [boot, ...after] });
  for (const id of [12, 6005]) {
    const on = { id, ts: restart };
    assert.equal(calc([on]), 0);
    for (const crash of [41, 6008]) {
      const report = { id: crash, ts: restart + 3000 };
      assert.equal(calc([report]), 0);
      assert.equal(calc([on, report]), 0);
      for (const off of [13, 6006]) assert.equal(calc([{ id: off, ts: restart - hour }, on, report]), 86400);
    }
  }
  assert.equal(calc([]), 0);
  assert.equal(calc([{ id: 13, ts: now + 1 }]), 0);
  assert.equal(calc([], today), 86400);
  assert.equal(calc([], today - hour), 86400);
});

test('자정 직전의 오래된 부팅, 같은 ID, 중간 장애는 새 부팅 쌍을 소진하지 않는다', () => {
  const start = today - day, sample = row(sources[0], start);
  const calc = (...before) => telemetry.coveredSecondsWithPower(sample, now, 15 * 3600, {
    hasPrevDayUsage: true, powerEvents: [...before, { id: 12, ts: start - 2000 }, { id: 6005, ts: start + 5000 }],
  });
  const morning = { id: 6005, ts: start - 14 * hour };
  assert.equal(calc(morning, { id: 41, ts: start - 8 * hour }), 86400);
  assert.equal(calc(morning), 86400);
  assert.equal(calc({ id: 12, ts: start - 5000 }), 86400);
  const close = { id: 6005, ts: start - 5000 };
  assert.equal(calc(close, { id: 6008, ts: start - 3000 }), 86400);
  assert.equal(calc(close), telemetry.coveredSeconds(sample, now, 15 * 3600));
});

test('시험과 임시 경로에서는 호스트 전원 이력을 자동으로 읽지 않는다', t => {
  const dir = temp(t);
  usage(dir, now);
  const powershell = t.mock.method(childProcess, 'spawnSync', () => ({ status: 1 }));
  const context = process.env.NODE_TEST_CONTEXT, originalDir = process.env.SYNK_CORTEX_TELEMETRY_DIR;
  t.after(() => {
    if (context === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = context;
    if (originalDir === undefined) delete process.env.SYNK_CORTEX_TELEMETRY_DIR;
    else process.env.SYNK_CORTEX_TELEMETRY_DIR = originalDir;
  });
  process.env.NODE_TEST_CONTEXT = 'child-v8';
  process.env.SYNK_CORTEX_TELEMETRY_DIR = dir;
  const opts = { dir, now, uptime: 3600 };
  assert.equal(telemetry.walDays(sources[0], opts).at(-1).coveredSeconds, 3600);
  delete process.env.NODE_TEST_CONTEXT;
  process.env.SYNK_CORTEX_TELEMETRY_DIR = path.join(dir, 'other');
  assert.equal(telemetry.walDays(sources[0], opts).at(-1).coveredSeconds, 3600);
  assert.equal(powershell.mock.callCount(), 0);
});

test('Windows 전원 조회는 90일 안의 직전 상태를 한 번 읽고 실패하거나 시간 초과이면 기존 계산을 쓴다', t => {
  const dir = temp(t);
  usage(dir, now - day);
  usage(dir, now);
  const original = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'win32' });
  t.after(() => Object.defineProperty(process, 'platform', original));
  const events = [{ ts: today - 30 * day, id: 12 }, { ts: today + hour, id: 13 }, { ts: today + 2 * hour, id: 6005 }];
  const powershell = t.mock.method(childProcess, 'spawnSync', () => ({ status: 0, stdout: JSON.stringify(events) }));
  const opts = { dir, now, uptime: 3600, useSystemPowerEvents: true };
  assert.equal(telemetry.walDays(sources[0], opts).at(-1).coveredSeconds, 51300);
  for (const source of sources.slice(1)) assert.equal(telemetry.walDays(source, opts).at(-1).coveredSeconds, 3600);
  assert.equal(powershell.mock.callCount(), 1);
  const [exe, args, options] = powershell.mock.calls[0].arguments;
  assert.equal(exe, 'powershell.exe');
  assert.equal(options.timeout, 8000);
  assert.deepEqual(args.slice(0, 4), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command']);
  const script = args.at(-1);
  assert.ok(script.includes(String(now - 90 * day)));
  const since = now - 21 * day;
  assert.equal(telemetry.walDays(sources[0], { ...opts, powerEvents: events.filter(e => e.ts >= since) })
    .at(-1).coveredSeconds, 3600);
  for (const rule of ["'Microsoft-Windows-Kernel-General' -and $_.Id -in 12,13",
    "'EventLog' -and $_.Id -in 6005,6006,6008", "'Microsoft-Windows-Kernel-Power' -and $_.Id -eq 41"]) {
    assert.ok(script.includes(rule));
  }
  for (const result of [{ status: 1 }, { status: 0, error: { code: 'ETIMEDOUT' }, stdout: JSON.stringify(events) },
    { status: 0, stdout: 'bad' }, { status: 0, stdout: '{}' }]) {
    powershell.mock.mockImplementation(() => result);
    assert.equal(telemetry.readWindowsPowerEvents({ nowMs: now }), null);
    assert.equal(telemetry.walDays(sources[0], opts).at(-1).coveredSeconds, 3600);
  }
});

test('PC만 전날 사용 파일을 요구하고 서버 둘은 전원 이력을 주어도 가동 시간만 사용한다', t => {
  const dir = temp(t);
  const at = today - day + hour;
  const opts = { dir, now, uptime: 15 * 3600, powerEvents: [
    { id: 12, ts: today - day - hour }, { id: 13, ts: at + hour }, { id: 12, ts: today + hour },
  ] };
  usage(dir, at);
  usage(dir, at - 2 * day);
  assert.equal(telemetry.walDays(sources[0], opts).at(-1).coveredSeconds, 2700);
  usage(dir, at - day);
  for (const source of sources) {
    assert.deepEqual(telemetry.walDays(source, opts).at(-1), { ...row(source, at),
      firstObservedAtMs: at, lastObservedAtMs: at, coveredSeconds: source === sources[0] ? 86400 : 2700 });
  }
});

test('매일 종료한 PC는 첫 사용일 이후 검증된 14일만 채우고 비정상 종료일이 끼면 보류한다', t => {
  const dir = temp(t);
  const powerEvents = [];
  for (let i = 15; i >= 0; i--) {
    const start = today - i * day;
    usage(dir, start + 6 * hour);
    powerEvents.push({ ts: start + 2 * hour, id: 12 });
    if (i) powerEvents.push({ ts: start + 22 * hour, id: 13 });
  }
  const opts = { dir, now, uptime: (now - today - 2 * hour) / 1000 };
  const status = events => fallbackStatus(telemetry.walDays(sources[0], { ...opts, powerEvents: events }), now)[0];
  assert.equal(status(null).days, 0);
  assert.deepEqual(status(powerEvents), { source: sources[0], days: 14, uses: 0, complete: true });
  assert.deepEqual(status([...powerEvents, { ts: today - 6 * day + 12 * hour, id: 41 }]),
    { source: sources[0], days: 13, uses: 0, complete: false });
});

test('PC 전용 수집은 같은 잠금을 쓰고 PC만 봉인하며 서버 행과 영수증, 과거 원격 오류를 유지한다', async t => {
  const dir = temp(t), file = path.join(dir, 'evidence.json');
  const remote = [{ ...row(sources[2], today), native: 5, extra: 15 }, row(sources[1], today - day, 2)];
  const logWindows = [{ ...empty, from: iso(start), to: iso(start + hour), errors: 1 }];
  const diagnostics = { companyDrEvidenceCount: 1, companyDrDeployWired: false };
  json(file, { evidence: [...remote, { ...row(sources[0], today - day), coveredSeconds: 62000 }],
    logWindows, diagnostics, lastIssues: ['postgres_logs', 'pc/probe'] });
  usage(dir, now - 2 * day);
  usage(dir, now - day);
  let probes = 0;
  const opts = { file, now, pcDir: dir, uptime: 3600, probe() { probes++; usage(dir, now); },
    powerEvents: [{ ts: now - 2 * day, id: 12 }, { ts: today - hour, id: 13 }, { ts: today + hour, id: 12 }] };
  const lock = locks.acquireWalLock(dir, path.basename(file) + '.lock');
  try { await assert.rejects(collectPcWalEvidence(opts), /TIER4_COLLECTOR_BUSY/); }
  finally { locks.releaseWalLock(lock); }
  const first = await collectPcWalEvidence(opts);
  assert.deepEqual(await collectPcWalEvidence(opts), first);
  assert.equal(probes, 1);
  const saved = JSON.parse(fs.readFileSync(file));
  assert.deepEqual(saved.evidence.filter(r => r.source !== sources[0]), remote);
  assert.deepEqual(saved.logWindows, logWindows);
  assert.deepEqual(saved.diagnostics, diagnostics);
  assert.deepEqual(saved.lastIssues, ['postgres_logs']);
  assert.deepEqual(first.issues, []);
  assert.equal(saved.evidence.find(r => r.source === sources[0] && r.date === date(now - day)).coveredSeconds, 86400);
  assert.ok(!fs.readdirSync(dir).some(n => n.endsWith('.lock') || n.endsWith('.tmp')));
  fs.writeFileSync(file, '{');
  await assert.rejects(collectPcWalEvidence(opts), /TIER4_EVIDENCE_INVALID/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{');
});

test('--pc만과 --json을 함께 써도 원격과 관리 API를 조회하지 않고 로컬 사용량만 저장한다', t => {
  const home = temp(t), dir = path.join(home, 'SYNK_보안');
  fs.mkdirSync(dir);
  const file = path.join(dir, '폴백관측_일별집계.json');
  const remote = [row(sources[2], today - day, 1), row(sources[1], today - day)];
  const logWindows = [{ ...empty, from: start, to: start + hour }];
  json(file, { evidence: remote, logWindows, diagnostics: { extra: 'RAW_PRIVATE_TEXT' } });
  usage(dir, Date.now(), 6);
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/폴백관측집계.mjs', import.meta.url)), '--pc만', '--json'],
    { encoding: 'utf8', windowsHide: true, env: { ...process.env, USERPROFILE: home, HOME: home,
      DRAMA_PILOT_PROJECT_REF: 'offline-test', SYNK_CORTEX_TELEMETRY_DIR: dir,
      SYNK_COMPANY_DR_EXPORT: file, SYNK_AUTO_WAL_EXPORT: file } });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /RAW_PRIVATE_TEXT/);
  assert.deepEqual(JSON.parse(r.stdout).issues, []);
  const saved = readEvidence(file);
  assert.deepEqual(saved.logWindows, logWindows);
  assert.deepEqual(saved.evidence.filter(x => x.source !== sources[0]), remote);
  assert.equal(saved.evidence.find(x => x.source === sources[0]).native, 6);
});

test('드레인 CLI는 Windows에서 직접 실행할 때만 PC 수집을 한 번 시도하고 수집 실패를 출력에 섞지 않는다', t => {
  const home = temp(t);
  const marker = path.join(home, 'pc');
  const drain = fileURLToPath(new URL('../tools/원장드레인.mjs', import.meta.url));
  const fake = `import fs from 'node:fs'; export async function collectPcWalEvidence() {
    fs.appendFileSync(${JSON.stringify(marker)}, '1'); throw Error('RAW_PRIVATE_TEXT');
  }`;
  for (const [platform, dryRun, testing, expected] of [
    ['win32', false, false, '1'], ['win32', true, false, ''], ['win32', false, true, ''], ['linux', false, false, ''],
  ]) {
    fs.writeFileSync(marker, '');
    const preload = `
      import { registerHooks } from 'node:module';
      Object.defineProperty(process, 'platform', {value: '${platform}'});
      registerHooks({ resolve(specifier, context, next) {
        if (decodeURI(specifier).endsWith('/폴백관측집계.mjs')) {
          return { shortCircuit: true, url: 'data:text/javascript,${encodeURIComponent(fake).replaceAll("'", "%27")}' };
        }
        return next(specifier, context);
      } });`;
    const env = { ...process.env, SYNK_TIER4_TRACE_V1: 'off', HOME: home, USERPROFILE: home, NODE_TEST_CONTEXT: 'test' };
    if (!testing) delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload),
      drain, '--json', ...(dryRun ? ['--드라이런'] : [])], { encoding: 'utf8', env, windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    assert.deepEqual(JSON.parse(r.stdout), { ok: true, skipped: true, reason: 'switch_off' });
    assert.equal(fs.readFileSync(marker, 'utf8'), expected);
  }
});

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
  assert.equal((await checkLogs(async () => empty, start, start + 2 * day, archive, fixedClock)).gaps, 1);
});

test('보존 중인 조용한 7시간과 만료로 잘린 창을 구분하고 사라진 창은 일치하는 실측 기록만 복원한다', async () => {
  const quiet = { events: 18, hours: 17, errors: 0, denied: 0 };
  const to = start + 2 * day;
  const receipt = { from: iso(start), to: iso(start + day), ...quiet };
  const current = async (_, from) => from === start ? empty : quiet;
  assert.equal((await checkLogs(current, start, to, [], fixedClock)).gaps, 1);
  assert.equal((await checkLogs(async () => quiet, start, to, [], fixedClock)).gaps, 1);
  const good = await checkLogs(current, start, to, [receipt], fixedClock);
  assert.deepEqual([good.gaps, good.quietHours, good.restored], [0, 14, 1]);
  assert.equal((await checkLogs(current, start, to, [{ ...receipt, from: start + hour }], fixedClock)).gaps, 1);
  assert.equal((await checkLogs(current, start, to, [{ ...receipt, denied: 1 }], fixedClock)).denied, 1);
  assert.equal((await checkLogs(async () => ({ ...empty, errors: 1 }), start, to, [receipt], fixedClock)).errors, 2);
  await assert.rejects(checkLogs(async () => ({ ...quiet, events: 1 }), start, to, [], fixedClock), /INCOMPLETE/);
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
# 조회 시각과 부팅 후 경과 시간을 함께 고정한다. 두 조회 사이에 초가 바뀌어도 같은 표본이다.
from unittest.mock import patch
read_text = Path.read_text
def snapshot(path, *args, **kwargs):
    if str(path) == '/proc/uptime':
        return '3600.00 0.00'
    return read_text(path, *args, **kwargs)
with patch.object(Path, 'read_text', snapshot), patch('time.monotonic', return_value=3600.0):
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
  assert.deepEqual(rows.map(x => x.coveredSeconds), [0, 3600]);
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
