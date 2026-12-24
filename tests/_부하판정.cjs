'use strict';
// 시간 목표가 있는 시험의 판정 기준(12-16 S390에서 시작해 12-17에 넓혔다).
// 설계 v4 「빌드와 실행 확인」 3은 단독 실행과 부하 중의 결과를 나누고, 판정하지 않은 판을 통과로 세지 않는다.
// 목표를 채우면 통과다. 못 채웠을 때만 측정 앞, 측정하는 동안, 측정 뒤의 부하를 보고, 어느 때든 바빴으면 그 목표를 판정하지 않고 건너뛴다.
// 조건별 로컬 검사는 이 건너뜀을 통과로 세지 않는다. 셋 다 한가했는데 못 채우면 실패다.
// 측정하는 동안도 보는 까닭(12-17): 앞뒤로 1초씩만 재면 바쁜 PC의 CPU가 잠깐 35~43%로 내려간 틈에 걸릴 수 있다.
// 그러면 측정 내내 붐볐던 판을 한가한 판으로 보고 실패로 판정해 push를 막는다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

/** 모든 코어가 지금까지 쓴 CPU 시간(ms)의 합 → { idle, all } */
function cpuTimes() {
  return os.cpus().reduce((sum, { times: x }) =>
    ({ idle: sum.idle + x.idle, all: sum.all + x.user + x.nice + x.sys + x.idle + x.irq }), { idle: 0, all: 0 });
}

/** 부하를 한 번 잰다. 시험 안에서 부르므로 던지지 않는다.
 *  cpu: 이 프로세스가 1초 쉬는 동안의 전체 CPU 사용률(%)이라 다른 프로세스의 몫이다.
 *  fsync: 임시 볼륨에 쓴 작은 파일 다섯의 fsync 중앙값(ms)이라 디스크가 밀리는지 보여 준다.
 *  spawn: 요청한 때만 Windows에서 where.exe를 다섯 번 띄운 시간의 중앙값(ms)을 더한다.
 *  io: 요청한 때만 Windows에서 이 프로세스의 디스크 우선순위(2가 보통, 1이 낮음)를 더한다.
 *  못 잰 값은 null이고 바쁘다고 치지 않는다. 그래서 그 판에서 못 채운 목표는 건너뛰지 않고 실패로 남는다. */
function machineLoad({ spawn = false, io = false } = {}) {
  const a = cpuTimes();
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  const b = cpuTimes();
  const cpu = b.all > a.all ? Math.round(100 * (1 - (b.idle - a.idle) / (b.all - a.all))) : null;
  const load = { cpu, fsync: middle(fsyncTimes(5)) };
  if (spawn) load.spawn = middle(spawnTimes(5));
  if (io) load.io = ioPriority();
  return load;
}

/** 측정하는 동안 다른 프로세스가 쓴 CPU 몫을 재기 시작한다. 돌려준 함수를 부르면 그때까지의 { cpu, fsync: null }을 준다.
 *  cpu: 모든 코어가 바빴던 시간에서 이 프로세스(모든 스레드)가 쓴 CPU 시간을 뺀 몫(%)이다. 이 프로세스가 띄운 자식 프로세스의 몫은
 *  빼지 못해 조금 크게 잡히지만, 시험은 자식을 하나씩 기다리므로 24코어에서 4% 남짓이다. 흐른 시간이 없으면 null이다.
 *  fsync는 측정을 흔들지 않으려고 재지 않는다(앞뒤의 machineLoad가 잰다).
 *  times · own: 모든 코어의 CPU 시간과 이 프로세스의 CPU 사용량(µs)을 읽는 함수 — 이 도우미의 시험이 셈을 고정할 때만 바꾼다. */
function cpuWindow({ times = cpuTimes, own = () => process.cpuUsage() } = {}) {
  const a = times();
  const ownA = own();
  return () => {
    const ownB = own();
    const b = times();
    const all = b.all - a.all;
    if (!(all > 0)) return { cpu: null, fsync: null };
    const ownMs = (ownB.user - ownA.user + ownB.system - ownA.system) / 1000;
    const others = all - (b.idle - a.idle) - ownMs;
    return { cpu: Math.min(100, Math.max(0, Math.round(100 * others / all))), fsync: null };
  };
}

/** 파일 하나를 저장할 때 우리 엔진이 아니어도 드는 시간(ms): 프로세스를 하나 띄우고, 임시 볼륨에 fsync를 flushes번 차례로 한다. 못 재면 null이다.
 *  다른 일이 같은 디스크에 큰 파일을 몰아 쓰면 fsync는 몇 번에 한 번만 15~65ms씩 걸린다(12-24에 작업 사본을 만드는 동안 잰 값).
 *  다섯 번의 중앙값은 2~5ms로 멀쩡해 보이지만, 여러 번을 차례로 기다리는 저장은 거의 매번 걸린다. 그래서 재는 사이사이에 같은 일을 해 본다. */
function bareSave(flushes) {
  const start = spawnTimes(1);
  const times = start && fsyncTimes(flushes);
  return times ? times.reduce((sum, ms) => sum + ms, start[0]) : null;
}

const middle = (times) => times && times.sort((x, y) => x - y)[Math.floor(times.length / 2)];

function fsyncTimes(count) {
  let dir = null;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-load-'));
    return Array.from({ length: count }, (_, i) => {
      const fd = fs.openSync(path.join(dir, 'probe-' + i), 'wx');
      try {
        fs.writeSync(fd, 'probe');
        const start = performance.now();
        fs.fsyncSync(fd);
        return performance.now() - start;
      } finally { fs.closeSync(fd); }
    });
  } catch {
    return null;
  } finally {
    // 바이러스 검사 따위가 방금 닫은 파일을 쥐어 지우기가 끝내 실패해도 재기 결과는 그대로 쓴다 — 남은 빈 임시 폴더는 해가 없다.
    if (dir) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* 남겨 둔다 */ }
  }
}

// 우리 바이너리나 Node만 느려진 판은 실패로 남겨야 해서 Windows에 딸린 where.exe로 잰다.
function spawnTimes(count) {
  const root = process.env.SystemRoot;
  if (process.platform !== 'win32' || !root || !/^[a-z]:[\\/]/i.test(root)) return null;
  try {
    const exe = path.join(root, 'System32', 'where.exe');
    const times = [];
    for (let i = 0; i < count; i++) {
      const start = performance.now();
      const result = spawnSync(exe, ['/?'], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
      if (result.error || result.status === null) return null;
      times.push(performance.now() - start);
    }
    return times;
  } catch {
    return null;
  }
}

// tools/세션우선순위.js는 앱의 글자 입력이 밀리지 않게 AI 세션이 띄운 일의 디스크 우선순위를 「낮음」으로 내린다. 시험이 도는 도중에도 내린다.
// 낮으면 파일을 나란히 저장하는 시간이 2.4~4배로 늘지만 CPU와 fsync 값에는 나타나지 않는다(12-24 S390). Node에는 읽는 함수가 없어 PowerShell로 읽는다.
function ioPriority() {
  const root = process.env.SystemRoot;
  if (process.platform !== 'win32' || !root || !/^[a-z]:[\\/]/i.test(root)) return null;
  const script = "$ErrorActionPreference='Stop'; Add-Type -Namespace Synk -Name Io -MemberDefinition '"
    + '[DllImport("ntdll.dll")] public static extern int NtQueryInformationProcess(IntPtr h, int c, ref int v, int l, ref int r);'
    + "'; $v=-1; $r=0; if ([Synk.Io]::NtQueryInformationProcess((Get-Process -Id " + process.pid + ").Handle, 33, [ref]$v, 4, [ref]$r) -eq 0) { $v }";
  try {
    const result = spawnSync(path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, encoding: 'utf8', timeout: 30000 });
    return result.status === 0 && /^[0-4]$/.test(result.stdout.trim()) ? Number(result.stdout) : null;
  } catch {
    return null;
  }
}

// 이 PC에서 두 시간 동안 CPU가 95% 이상일 때는 178번 중 166번이 50ms 이상이었다.
// CPU가 80% 미만일 때는 10번 중 한 번뿐이었고 나머지는 24~40ms였다.
// bare는 우리 엔진 없이 같은 일을 한 시간이고 goal은 그 시험의 목표다. 엔진이 없어도 목표를 넘기는 순간이면 엔진을 판정할 수 없다.
const loaded = (load) => load.cpu >= 50 || load.fsync >= 20 || load.spawn >= 50 || load.io === 0 || load.io === 1 || load.bare >= load.goal;
const loadText = (load) => 'cpu ' + (load.cpu ?? '?') + '%, fsync ' + (load.fsync?.toFixed(1) ?? '?') + ' ms'
  + ('spawn' in load ? ', spawn ' + (load.spawn?.toFixed(1) ?? '?') + ' ms' : '')
  + ('io' in load ? ', disk priority ' + (load.io ?? '?') : '');

/** 시간을 재기 직전에 부른다. 측정 앞의 부하를 재고(1초), 측정하는 동안 다른 프로세스가 쓰는 CPU 몫을 재기 시작한다.
 *  missed(): 목표를 못 채운 그 자리에서 부른다. 측정하는 동안의 CPU 몫을 거기서 끊고 측정 뒤의 부하를 잰다(1초). 두 번째부터는 하는 일이 없다.
 *  skipIfLoaded(t, 무엇): 목표를 못 채웠을 때만, 다른 확인을 다 마친 맨 끝에서 부른다. missed()를 아직 안 불렀으면 여기서 부르고,
 *  진단 줄에 앞, 동안, 뒤의 값을 남긴다. 어느 때든 바빴으면 t.skip을 부르고 true를 돌려준다. 부른 쪽은 판정 없이 끝낸다.
 *  셋 다 한가했으면 false이고, 부른 쪽이 그 목표를 그대로 확인해 실패로 판정한다. t.skip 뒤에 깨진 확인은 TAP에 건너뜀으로 찍혀
 *  실패가 가려지므로, 못 채운 자리 뒤에도 확인이 남았으면 그 자리에서 missed()를 먼저 부르고 판정은 끝에서 한다.
 *  sample은 앞뒤의 부하를 재고(기본 machineLoad), 뒤에서만 더 볼 것이 있으면 ending을 따로 준다. meter는 측정하는 동안의 CPU 몫을 잰다(기본 cpuWindow).
 *  재는 사이사이에 bareSave를 불렀으면 meter가 그 중앙값을 bare로, 목표를 goal로 함께 돌려준다. */
function loadWatch({ sample = machineLoad, ending = sample, meter = cpuWindow } = {}) {
  const before = sample();
  const stop = meter();
  let closed = false;
  let during = null;
  let after = null;
  const missed = () => {
    if (closed) return;
    closed = true;
    during = stop();
    after = ending();
  };
  return {
    before,
    missed,
    skipIfLoaded(t, what) {
      missed();
      const busy = loaded(before) || loaded(during) || loaded(after);
      const text = (busy ? 'loaded' : 'standalone') + ', before ' + loadText(before)
        + ', during cpu ' + (during.cpu ?? '?') + '%'
        + ('bare' in during ? ', same work without the engine ' + (during.bare?.toFixed(1) ?? '?') + ' ms' : '') + ', after ' + loadText(after);
      t.diagnostic(what + ' missed; ' + text);
      if (busy) t.skip(what + ' not judged in a loaded run: ' + text);
      return busy;
    },
  };
}

module.exports = { machineLoad, cpuWindow, bareSave, loaded, loadText, loadWatch };
