'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize, collect } = require('../tools/cortex-cold-times.cjs');

test('새 실행의 전체 시간과 실제 한 건의 확정 시간에 각각 엄격한 기준을 적용한다', () => {
  const result = summarize([
    { scanMs: 200, scanEngineMs: 50, singleMs: 4, singleWithFixtureMs: 120 },
    { scanMs: 300, scanEngineMs: 100, singleMs: 5, singleWithFixtureMs: 150 },
    { scanMs: 290, scanEngineMs: 160, singleMs: 7, singleWithFixtureMs: 185 },
    { scanMs: 390, scanEngineMs: 110, singleMs: 3, singleWithFixtureMs: 195 },
  ]);
  assert.equal(result.ok, false);
  assert.deepEqual(result.scan, { limit: 300, under: 2, samples: 4, median: 295, p95: 390, max: 390 });
  assert.deepEqual(result.single, { limit: 5, under: 2, samples: 4, median: 4.5, p95: 7, max: 7 });
  assert.equal(summarize([{ scanMs: 299.9999, singleMs: 4.9999 }]).ok, true);
  assert.equal(summarize([{ scanMs: 300, singleMs: 4 }]).ok, false);
  assert.equal(summarize([{ scanMs: 29, singleMs: 5 }]).ok, false);
});

test('반올림하거나 느린 표본을 버리지 않고 누락된 측정값을 거부한다', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ scanMs: 100 + i, singleMs: i === 0 ? 40 : 1 }));
  const r = summarize(rows);
  assert.equal(r.single.p95, 1);
  assert.equal(r.single.max, 40);
  assert.equal(r.single.under, 19);
  assert.equal(r.ok, false);
  assert.throws(() => summarize([]));
  for (const bad of [0, -1, Infinity, NaN, null, undefined, '4']) {
    assert.throws(() => summarize([{ scanMs: bad, singleMs: 1 }]));
    assert.throws(() => summarize([{ scanMs: 1, singleMs: bad }]));
  }
});

test('단건 시간 초과 직전까지의 표본과 미실행 횟수를 명시하고 다시 실행하지 않는다', () => {
  let calls = 0;
  const result = collect(5, progress => {
    if (++calls === 2) {
      progress.step = 'wal-commit';
      progress.scanMs = 311;
      throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
    }
    return { scanMs: 320, singleMs: 9 };
  }, () => assert.fail('incomplete'));
  assert.equal(calls, 2);
  assert.equal(result.ok, false);
  assert.equal(result.completed, 1);
  assert.equal(result.notStarted, 3);
  assert.deepEqual(result.rows, [{ scanMs: 320, singleMs: 9 }]);
  assert.equal(result.failed.code, 'ETIMEDOUT');
  assert.equal(result.failed.scanMs, 311);
  assert.equal(result.failed.step, 'wal-commit');
  assert.equal(result.single, undefined);
});

test('측정이 끝나도 최종 대조가 실패하면 전 회차 통과로 보지 않는다', () => {
  const take = () => ({ scanMs: 200, singleMs: 4, cpuPercent: 90 });
  const result = collect(1, take, () => { throw Error('changed'); });
  assert.equal(result.failed.step, 'verify');
  assert.equal(result.ok, false);
  assert.equal(result.notStarted, 0);
  assert.equal(result.rows.length, 1);
  assert.equal(collect(1, take, () => {}).cpuAtLeast90.ok, true);
});

test('측정 명령은 격리 검사 중단을 목표 미달과 구분해 종료 코드 2로 보고한다', t => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'cold-exit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cli = path.join(dir, 'cortex-cold-times.cjs');
  fs.copyFileSync(require.resolve('../tools/cortex-cold-times.cjs'), cli);
  fs.mkdirSync(path.join(dir, 'lib'));
  fs.mkdirSync(path.join(dir, 'cortex-native'));
  const hash = require('node:crypto').createHash('sha256').update('fixture').digest('hex');
  const digest = process.platform === 'linux' ? 'solio-index-linux.sha256' : 'solio-index.sha256';
  fs.writeFileSync(path.join(dir, 'cortex-native', digest), hash);
  fs.writeFileSync(path.join(dir, 'lib', 'fixture.refs'), 'fixture');
  fs.writeFileSync(path.join(dir, 'lib', 'cortex-native-bridge.cjs'),
    "exports.verifyPinnedBinary = () => ({ available: true, binPath: __dirname + '/fixture' });");
  fs.writeFileSync(path.join(dir, 'check-solio-isolation.mjs'), 'process.exitCode = 23;');
  const child = require('node:child_process').spawnSync(process.execPath, [cli, '3'],
    { cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(child.status, 2, child.stderr);
  const report = JSON.parse(child.stdout);
  assert.equal(report.failed.step, 'solio-isolation');
  assert.equal(report.failed['solio-isolation'].status, 23);
  assert.equal(report.completed, 0);
  assert.equal(report.notStarted, 2);
  assert.equal(report.ok, false);
});

test('단발 진단은 새 검사 한 건의 시간만 추가하고 기본 응답과 판정은 유지한다', t => {
  const { check } = require('../tools/lib/solio-check.cjs');
  const bridge = require('../tools/lib/cortex-native-bridge.cjs');
  const cp = require('node:child_process');
  let spawned = 0;
  t.mock.method(cp, 'spawnSync', () => { spawned++; return { status: 0 }; });
  const meta = { engine: 'rust', elapsedMs: 1 };
  t.mock.method(bridge, 'runNativeCommandSync', o => {
    assert.equal(o.cmd, 'solio-isolation');
    assert.equal(o.payload.skipSource, false);
    (o.spawnImpl ?? cp.spawnSync)();
    return { ok: true, exitCode: 0, result: {
      ok: true, violations: [], scannedSourceFiles: 3, code: 0 }, meta };
  });
  const input = { repoRoot: process.cwd(), bundlePaths: [], skipSource: false };
  const basic = check(input, {});
  const traced = check(input, { SYNK_SOLIO_COLD_TIMES: '1' });
  assert.equal(spawned, 2);
  assert.ok(BigInt(traced.meta.timing.spawnAtNs) <= BigInt(traced.meta.timing.returnAtNs));
  assert.ok(!basic.meta.timing);
  for (const key of ['readyMs', 'setupMs', 'childMs']) {
    assert.ok(Number.isFinite(traced.meta.timing[key]) && traced.meta.timing[key] >= 0);
  }
  assert.deepEqual({ ...traced, meta: { engine: traced.meta.engine, elapsedMs: traced.meta.elapsedMs } }, basic);
});

test('새 원장 프로세스는 실제 한 건의 전체 시간 안에서만 세부 구간을 측정한다', t => {
  const { pin, native } = require('./_cortex-native.cjs');
  if (!pin.available && native.skip) return t.skip(String(native.skip));
  const { execFileSync } = require('node:child_process');
  const json = execFileSync(process.execPath, [require.resolve('../tools/cortex-cold-times.cjs'), '--one'],
    { encoding: 'utf8', timeout: 95000, windowsHide: true });
  const { timing, ms, pid } = JSON.parse(json);
  assert.ok(pid > 0 && pid !== process.pid);
  assert.ok(Object.values(timing).every(x => Number.isFinite(x) && x >= 0));
  assert.ok(timing.childMs > 0 && timing.engineMs >= 0 && timing.nodeCpuMs >= 0);
  assert.ok(Math.abs(ms - (timing.setupMs + timing.childMs + timing.completionMs)) < 0.001);
});

test('새 프로세스 측정은 부모 안의 구간만 사용하고 잘못된 시각과 원시 시각을 버린다', () => {
  const { scanIntervals } = require('../tools/cortex-cold-times.cjs');
  const local = { childMs: 80, readyMs: 8, setupMs: 2 };
  const timing = { ...local, spawnAtNs: '21000000', returnAtNs: '101000000' };
  const get = changes => scanIntervals({ ...timing, ...changes }, 1000000n, 111000000n, 110);
  assert.deepEqual(get({}), { ...local, beforeNativeMs: 20, afterNativeMs: 10 });
  for (const bad of [{ spawnAtNs: '999999' }, { returnAtNs: '111000001' },
    { spawnAtNs: 'x' }, { spawnAtNs: undefined }, { returnAtNs: '20000000' },
    { returnAtNs: '31000000' }]) assert.deepEqual(get(bad), local);
  assert.deepEqual(scanIntervals(local, 0n, 110000000n, 110), local);
});

test('검사 도중 또는 회차 사이 우선순위가 바뀌면 해당 기록을 보존하고 다음 쓰기를 시작하지 않는다', () => {
  for (const changed of [{ priorityAtStart: 10 }, { priorityAfterScan: 10 },
    { priorityAtStart: 10, priorityAfterScan: 10, priority: 10 }]) {
    const saved = [];
    const result = collect(4, ({ attempt }) => ({
      scanMs: 200, singleMs: 2, priorityAtStart: 0, priorityAfterScan: 0, priority: 0,
      ...(attempt === 2 ? changed : {})
    }), () => assert.fail('no aggregate'), {}, row => saved.push(row));
    assert.equal(result.failed.step, 'priority');
    assert.equal(result.completed, 2);
    assert.equal(result.notStarted, 2);
    assert.deepEqual(result.rows, saved);
    assert.equal(result.ok, false);
  }
});
