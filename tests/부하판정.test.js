'use strict';
// tests/_부하판정.cjs — 시간 목표를 못 채운 판은 측정 앞, 측정하는 동안, 측정 뒤가 모두 한가할 때만 실패로 판정하고, 어느 때든 바빴으면 건너뛴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { machineLoad, cpuWindow, bareSave, loaded, loadText, loadWatch } = require('./_부하판정.cjs');
const { measureBatches } = require('./_wal-batches.cjs');

test('S390 keeps both rounds on either side of the target and never retries a broken commit', () => {
  for (const ms of [4.49, 5.51]) assert.equal(measureBatches(() => ms).batches.length, 5);
  for (const ms of [4.5, 5, 5.5]) {
    const result = measureBatches(n => { assert.equal(n, 96); return ms; });
    assert.equal(result.batches.length, 10);
    assert.equal(result.avg, ms);
  }
  const from = (...values) => measureBatches(() => values.shift());
  assert.equal(from(4, 4, 5, 5, 30, 5, 5, 6, 6, 80).avg, 32 / 6);
  const spike = from(3.65, 4.37, 5.26, 5.64, 22.61, 4, 4, 4, 4, 4);
  assert.ok(spike.first > 5 && spike.avg < 5);
  let calls = 0;
  assert.throws(() => measureBatches(() => {
    if (++calls === 7) throw Error('byte mismatch');
    return 5;
  }), /byte mismatch/);
  assert.equal(calls, 7);
});

const 한가 = { cpu: 12, fsync: 1.5 };
const CPU바쁨 = { cpu: 50, fsync: 1.5 };
const 디스크바쁨 = { cpu: 12, fsync: 20 };
const 동안한가 = { cpu: 12, fsync: null };
const 동안바쁨 = { cpu: 50, fsync: null };

/** 잰 차례대로 값을 내주는 가짜 부하 — 몇 번 쟀는지도 센다. */
function 차례로(...값들) {
  const 잼 = () => { 잼.수 += 1; return 값들[Math.min(잼.수 - 1, 값들.length - 1)]; };
  잼.수 = 0;
  return 잼;
}
/** 측정하는 동안의 가짜 CPU 몫 — 재기 시작한 수와 끊은 수를 센다. */
function 동안(값) {
  const 시작 = () => { 시작.수 += 1; return () => { 시작.끊음 += 1; return 값; }; };
  시작.수 = 0;
  시작.끊음 = 0;
  return 시작;
}
/** t.skip과 t.diagnostic만 받아 적는 가짜 시험 문맥. */
function 가짜t() {
  return { 건너뜀: [], 진단: [], skip(글) { this.건너뜀.push(글); }, diagnostic(글) { this.진단.push(글); } };
}

test('CPU 50% 이상이나 fsync 20ms 이상이면 바쁘다고 보고, 못 잰 값은 바쁘다고 치지 않는다', () => {
  assert.equal(loaded(한가), false);
  assert.equal(loaded({ cpu: 49, fsync: 19.9 }), false);
  assert.equal(loaded(CPU바쁨), true);
  assert.equal(loaded(디스크바쁨), true);
  assert.equal(loaded({ cpu: null, fsync: 3 }), false);
  assert.equal(loaded({ cpu: null, fsync: 25 }), true);
  assert.equal(loadText({ cpu: null, fsync: 3 }), 'cpu ?%, fsync 3.0 ms');
  assert.equal(loaded({ cpu: 12, fsync: null }), false);
  assert.equal(loaded({ cpu: 80, fsync: null }), true);
  assert.equal(loaded({ cpu: null, fsync: null }), false);
  assert.equal(loadText({ cpu: 12, fsync: null }), 'cpu 12%, fsync ? ms');
});

test('프로세스를 띄우는 데 50ms 이상 걸리면 바쁘고, 재지 않은 값은 표시하지 않는다', () => {
  assert.equal(loaded({ ...한가, spawn: 49.9 }), false);
  assert.equal(loaded({ ...한가, spawn: 50 }), true);
  assert.equal(loaded({ ...한가, spawn: null }), false);
  assert.equal(loaded(한가), false);
  assert.equal(loadText({ ...한가, spawn: 24.12 }), 'cpu 12%, fsync 1.5 ms, spawn 24.1 ms');
  assert.equal(loadText({ ...한가, spawn: null }), 'cpu 12%, fsync 1.5 ms, spawn ? ms');
  assert.equal(loadText(한가), 'cpu 12%, fsync 1.5 ms');
});

test('디스크 우선순위가 보통보다 낮으면 바쁘고, 못 읽은 값은 바쁘다고 치지 않는다', () => {
  for (const [io, 바쁨] of [[0, true], [1, true], [2, false], [3, false], [null, false]]) assert.equal(loaded({ ...한가, io }), 바쁨, String(io));
  assert.equal(loadText({ ...한가, io: 1 }), 'cpu 12%, fsync 1.5 ms, disk priority 1');
  assert.equal(loadText({ ...한가, io: null }), 'cpu 12%, fsync 1.5 ms, disk priority ?');
});

test('ending을 주면 앞은 sample로, 못 채운 뒤에만 ending으로 재고 그 값도 판정에 쓴다', () => {
  for (const [io, 바쁨] of [[1, true], [2, false]]) {
    const 앞잼 = 차례로(한가), 뒤잼 = 차례로({ ...한가, io }), t = 가짜t();
    const 부하 = loadWatch({ sample: 앞잼, ending: 뒤잼, meter: 동안(동안한가) });
    assert.deepEqual([앞잼.수, 뒤잼.수], [1, 0]);
    assert.equal(부하.skipIfLoaded(t, '목표'), 바쁨);
    assert.deepEqual([앞잼.수, 뒤잼.수, t.건너뜀.length], [1, 1, 바쁨 ? 1 : 0]);
    assert.ok(t.진단[0].endsWith(', disk priority ' + io), t.진단[0]);
  }
});

test('디스크 우선순위를 요청하면 Windows에서만 이 프로세스의 값을 돌려주고, SystemRoot가 틀리면 null이다', () => {
  const { io } = machineLoad({ io: true });
  if (process.platform === 'win32') assert.ok(Number.isInteger(io) && io >= 0 && io <= 4, String(io));
  else assert.equal(io, null);
  const 옛 = process.env.SystemRoot;
  try {
    process.env.SystemRoot = path.join(os.tmpdir(), 'synk-load-missing-' + process.pid, 'inner');
    assert.equal(machineLoad({ io: true }).io, null);
  } finally {
    if (옛 === undefined) delete process.env.SystemRoot;
    else process.env.SystemRoot = 옛;
  }
});

test('임시 폴더를 못 쓰면 fsync를 null로 두고 던지지 않는다', () => {
  const 옛 = { TMPDIR: process.env.TMPDIR, TMP: process.env.TMP, TEMP: process.env.TEMP };
  const 없는곳 = path.join(os.tmpdir(), 'synk-load-missing-' + process.pid, 'inner');
  try {
    for (const 이름 of Object.keys(옛)) process.env[이름] = 없는곳;
    const 잰것 = machineLoad();
    assert.equal(잰것.fsync, null);
    assert.equal(loaded({ ...잰것, cpu: 0 }), false);
    assert.equal(bareSave(2), null);
  } finally {
    for (const [이름, 값] of Object.entries(옛)) { if (값 === undefined) delete process.env[이름]; else process.env[이름] = 값; }
  }
});

test('앞, 동안, 뒤가 모두 한가하면 건너뛰지 않고 false를 돌려 부른 쪽이 실패로 판정하게 한다', () => {
  const 잼 = 차례로(한가, 한가), 잼동안 = 동안(동안한가), t = 가짜t();
  const 부하 = loadWatch({ sample: 잼, meter: 잼동안 });
  assert.equal(부하.skipIfLoaded(t, '목표'), false);
  assert.deepEqual(t.건너뜀, []);
  assert.match(t.진단[0], /^목표 missed; standalone, before cpu 12%, fsync 1\.5 ms, during cpu 12%, after cpu 12%, fsync 1\.5 ms$/);
  assert.equal(잼.수, 2);
  assert.deepEqual([잼동안.수, 잼동안.끊음], [1, 1]);
});

test('앞, 동안, 뒤 가운데 한때만 바빠도 건너뛰고 true를 돌려준다', () => {
  for (const [앞, 사이, 뒤] of [[CPU바쁨, 동안한가, 한가], [한가, 동안한가, CPU바쁨], [한가, 동안한가, 디스크바쁨], [한가, 동안바쁨, 한가]]) {
    const t = 가짜t();
    assert.equal(loadWatch({ sample: 차례로(앞, 뒤), meter: 동안(사이) }).skipIfLoaded(t, '목표'), true);
    assert.equal(t.건너뜀.length, 1);
    assert.match(t.건너뜀[0], /^목표 not judged in a loaded run: loaded, before .+, during cpu \d+%, after /);
  }
});

test('앞이나 뒤에 프로세스 띄우기만 느려도 건너뛰고, 셋 다 한가하면 그대로 판정한다', () => {
  const 빠름 = { ...한가, spawn: 24.1 }, 느림 = { ...한가, spawn: 50 };
  for (const [앞, 뒤, 바쁨] of [[느림, 빠름, true], [빠름, 느림, true], [빠름, 빠름, false]]) {
    const t = 가짜t();
    const 부하 = loadWatch({ sample: 차례로(앞, 뒤), meter: 동안(동안한가) });
    assert.equal(부하.skipIfLoaded(t, '목표'), 바쁨);
    assert.equal(t.건너뜀.length, 바쁨 ? 1 : 0);
  }
});

test('앞뒤 1초가 한가한 틈에 걸려도 측정하는 동안 다른 프로세스가 CPU 절반 이상을 썼으면 건너뛴다(12-17 관문의 S390)', () => {
  for (const [사이, 바쁨] of [[{ cpu: 50, fsync: null }, true], [{ cpu: 49, fsync: null }, false], [{ cpu: null, fsync: null }, false]]) {
    const t = 가짜t();
    assert.equal(loadWatch({ sample: 차례로(한가, 한가), meter: 동안(사이) }).skipIfLoaded(t, '목표'), 바쁨, JSON.stringify(사이));
    assert.match(t.진단[0], new RegExp(', during cpu ' + (사이.cpu ?? '\\?') + '%, '));
  }
});

test('우리 엔진 없이 같은 일을 해도 목표를 넘기는 순간이면 건너뛰고, 목표 안이거나 못 쟀으면 그대로 판정한다(12-24 S390)', () => {
  for (const [bare, 바쁨, 글] of [[100, true, '100\\.0'], [99.9, false, '99\\.9'], [null, false, '\\?']]) {
    const t = 가짜t();
    const 부하 = loadWatch({ sample: 차례로(한가, 한가), meter: 동안({ ...동안한가, bare, goal: 100 }) });
    assert.equal(부하.skipIfLoaded(t, '목표'), 바쁨, String(bare));
    assert.equal(t.건너뜀.length, 바쁨 ? 1 : 0);
    assert.match(t.진단[0], new RegExp(', during cpu 12%, same work without the engine ' + 글 + ' ms, after cpu 12%, '));
  }
});

test('비우기가 네 번에 한 번만 멈추면 중앙값은 멀쩡하고, 여덟 번을 차례로 하는 맨몸 재기에만 나타난다', () => {
  const 옛 = fs.fsyncSync;
  let 수 = 0;
  try {
    fs.fsyncSync = () => { if (++수 % 4 === 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30); };
    assert.ok(machineLoad().fsync < 20);
    수 = 0;
    const 맨몸 = bareSave(8);
    assert.equal(수, process.platform === 'win32' ? 8 : 0);
    if (process.platform === 'win32') assert.ok(맨몸 >= 55, String(맨몸));
    else assert.equal(맨몸, null);
  } finally { fs.fsyncSync = 옛; }
});

test('missed()는 못 채운 그 자리에서 동안의 몫을 끊고 뒤를 한 번만 재며, 끝의 판정은 그 값을 쓴다', () => {
  // 못 채울 때는 바빴고 끝에서 판정할 때는 한가해졌다 — 끝에서 다시 재면 실패로 잘못 판정한다.
  const 잼 = 차례로(한가, CPU바쁨, 한가), 잼동안 = 동안(동안한가), t = 가짜t();
  const 부하 = loadWatch({ sample: 잼, meter: 잼동안 });
  assert.deepEqual([잼.수, 잼동안.수, 잼동안.끊음], [1, 1, 0]);
  부하.missed();
  부하.missed();
  assert.deepEqual([잼.수, 잼동안.끊음], [2, 1]);
  assert.equal(부하.skipIfLoaded(t, '목표'), true);
  assert.deepEqual([잼.수, 잼동안.끊음], [2, 1]);
});

test('측정하는 동안의 몫은 모든 코어의 바쁜 시간에서 이 프로세스의 CPU 시간을 뺀 비율이다', () => {
  const 셈 = (앞, 뒤, 내앞, 내뒤) => {
    const 시각 = 차례로(앞, 뒤), 내것 = 차례로(내앞, 내뒤);
    return cpuWindow({ times: 시각, own: 내것 })();
  };
  // 1000ms 가운데 600ms 바빴고 이 프로세스가 100ms(µs로 60000 + 40000)를 썼다 → 다른 프로세스 50%
  assert.deepEqual(셈({ idle: 0, all: 0 }, { idle: 400, all: 1000 }, { user: 0, system: 0 }, { user: 60000, system: 40000 }), { cpu: 50, fsync: null });
  // 이 프로세스가 바쁜 시간보다 더 쓴 것으로 읽혀도 0 아래로 내려가지 않는다.
  assert.deepEqual(셈({ idle: 0, all: 0 }, { idle: 900, all: 1000 }, { user: 0, system: 0 }, { user: 200000, system: 0 }), { cpu: 0, fsync: null });
  // 흐른 시간이 없으면 재지 못한 것으로 둔다.
  assert.deepEqual(셈({ idle: 5, all: 10 }, { idle: 5, all: 10 }, { user: 0, system: 0 }, { user: 0, system: 0 }), { cpu: null, fsync: null });
});

test('실제 부하 재기는 0~100의 CPU와 0 이상의 fsync를 돌려준다', () => {
  const 값 = machineLoad();
  assert.equal('spawn' in 값 || 'io' in 값, false);
  assert.ok(값.cpu === null || (Number.isInteger(값.cpu) && 값.cpu >= 0 && 값.cpu <= 100), JSON.stringify(값));
  assert.ok(Number.isFinite(값.fsync) && 값.fsync >= 0, JSON.stringify(값));
  const 끊기 = cpuWindow();
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  const 사이 = 끊기();
  assert.ok(사이.cpu === null || (Number.isInteger(사이.cpu) && 사이.cpu >= 0 && 사이.cpu <= 100), JSON.stringify(사이));
  assert.equal(사이.fsync, null);
});

test('프로세스 띄우기를 요청하면 Windows에서만 걸린 시간을 돌려준다', () => {
  const { spawn } = machineLoad({ spawn: true });
  if (process.platform === 'win32') assert.ok(Number.isFinite(spawn) && spawn > 0);
  else assert.equal(spawn, null);
});

test('SystemRoot가 없는 폴더를 가리키면 spawn을 null로 두고 던지지 않는다', () => {
  const 옛 = process.env.SystemRoot;
  try {
    process.env.SystemRoot = path.join(os.tmpdir(), 'synk-load-missing-' + process.pid, 'inner');
    assert.equal(machineLoad({ spawn: true }).spawn, null);
    assert.equal(bareSave(2), null);
  } finally {
    if (옛 === undefined) delete process.env.SystemRoot;
    else process.env.SystemRoot = 옛;
  }
});
