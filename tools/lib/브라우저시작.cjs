'use strict';

const { execFile, spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { 공용임시 } = require('./공용임시.js');
const { setTimeout: pause } = require('node:timers/promises');
const { promisify } = require('node:util');
const run = promisify(execFile);

// Windows에서 CLI 콘솔을 감추는 것과 Chromium의 첫 창을 최소화하는 것은 별개다.
// 새 프로세스 한 번에만 SW_SHOWMINNOACTIVE(7)를 준다. 실행 중인 창이나 프로필은 건드리지 않는다.
// 세션과 예약은 일부러 낮은 차례로 돌고, 새 프로세스는 그 차례를 물려받는다. 그대로 켜면 브라우저까지 밀려 PC가 붐빌 때 답을 못 한다(12-25).
// 그래서 켜기 직전에 이 조각이 CPU(0x20), 디스크(33번에 2), 메모리(5)를 보통으로 올린다. 올리지 못해도 켜기는 한다.
const startMinimized = [
  'import subprocess as sp, sys',
  'try:',
  '  import ctypes as c',
  '  k, n, me = c.windll.kernel32, c.windll.ntdll, c.c_void_p(-1)',
  '  k.SetPriorityClass(me, 0x20)',
  '  n.NtSetInformationProcess(me, 33, c.byref(c.c_ulong(2)), 4)',
  '  k.SetProcessInformation(me, 0, c.byref(c.c_ulong(5)), 4)',
  'except Exception: pass',
  'si = sp.STARTUPINFO()',
  'si.dwFlags |= sp.STARTF_USESHOWWINDOW',
  'si.wShowWindow = 7',
  'sp.Popen(sys.argv[1:], startupinfo=si, stdin=sp.DEVNULL, stdout=sp.DEVNULL, stderr=sp.DEVNULL, creationflags=sp.DETACHED_PROCESS)',
].join('\n');

async function startBrowser(exe, args, { platform = process.platform, execute = run, launch = spawn } = {}) {
  if (platform === 'win32') {
    try {
      await execute('python', ['-I', '-S', '-c', startMinimized, exe, ...args],
        { windowsHide: true, timeout: 15000 });
      return;
    } catch (e) {
      // Python 실행 자체가 안 된 PC에서만 원래 실행 경로를 쓴다. 시작 여부가 모호하면 두 번 띄우지 않는다.
      if (e.code !== 'ENOENT') throw e;
    }
  }
  await new Promise((resolve, reject) => {
    const child = launch(exe, args, { windowsHide: true, detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function running(exe, { platform = process.platform, execute = run } = {}) {
  if (platform !== 'win32') return false;
  const { stdout } = await execute('tasklist.exe', ['/FI', 'IMAGENAME eq ' + exe, '/FO', 'CSV', '/NH'],
    { windowsHide: true, timeout: 5000 });
  const prefix = '"' + exe.toLowerCase() + '",';
  return stdout.split(/\r?\n/).some(line => line.trim().toLowerCase().startsWith(prefix));
}

// 브라우저와 CLI의 파일 이름이 같다. 데몬이 응답하지 않을 때만 실행 경로로 구분한다.
// 경로를 읽을 수 없는 프로세스는 기존 창을 보호하기 위해 실행 중으로 본다.
async function asideRunning({ platform = process.platform, execute = run } = {}) {
  if (platform !== 'win32') return false;
  try {
    const { stdout } = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Get-Process -Name Aside -ErrorAction SilentlyContinue | ForEach-Object { if ($_.Path) { $_.Path } else { "?" } }; exit 0'],
    { windowsHide: true, timeout: 10000 });
    return stdout.split(/\r?\n/).some(line => line.trim() && !/[\\/]Aside[\\/]CLI[\\/]/i.test(line));
  } catch {
    return running('Aside.exe', { platform, execute });
  }
}

// 브라우저가 꺼진 순간에 다른 작업이 함께 시작돼도 첫 작업만 프로세스를 만든다.
function startLock(app) {
  return require('./OS잠금.js').OS잠금(path.join(공용임시(), 'synk-' + app + '-start.lock.sqlite'));
}

function egoReady() {
  return fs.readdirSync('\\\\.\\pipe\\').some(name => /^mojo\.CitroLabs\.(?:egolite|ego)\.\d+(?:\.\d+)+$/i.test(name));
}

// 기본 브라우저와 이름이 붙은 서버는 각각 하나씩만 시작한다.
async function startEgoService({ ready, lock, launch, active = () => false,
  wait = pause, attempts = 20, interval = 250 }) {
  if (ready()) return false;
  const hold = lock();
  let started = false;
  try {
    if (!hold.busy && !ready() && !(await active()) && !ready()) {
      await launch();
      started = true;
    }
    for (let i = 0; i < attempts && !ready(); i++) await wait(interval);
    return started;
  } finally {
    if (!hold.busy) hold.풀기();
  }
}

// CLI가 기본 브라우저까지 처음 켤 때 빈 창이 뜬다. 이미 실행 중이면 CLI의 연결만 사용한다.
// 별도 서버, 다른 경로의 설치본, 프로필을 직접 여는 작업에는 이 준비를 쓰지 않는다.
async function prepareEgo({ platform = process.platform, ready = egoReady, exists = fs.existsSync,
  active = () => running('ego.exe'), start = startBrowser, wait = pause,
  lock = () => startLock('ego') } = {}) {
  if (platform !== 'win32') return;
  const exe = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Citro Labs', 'ego lite', 'Application', 'ego.exe');
  if (!exists(exe)) return;
  await startEgoService({ ready, lock, active, wait, launch: () => start(exe, ['--startup-ego-browser-service']) });
}

// 호출자가 기존 동기 실행 순서를 유지한다. 열린 브라우저에는 별도 준비 프로세스를 쓰지 않는다.
// 이 단계에서 CLI 명령이나 실제 작업을 실행하지 않아 준비가 실패해도 게시가 중복되지 않는다.
function prepareEgoSync({ platform = process.platform, test = process.env.NODE_TEST_CONTEXT,
  ready = egoReady, prepare = spawnSync } = {}) {
  if (platform !== 'win32' || test) return;
  try {
    if (!ready()) prepare(process.execPath, [path.join(__dirname, '..', '브라우저준비.cjs'), 'ego'],
      { windowsHide: true, stdio: 'ignore', timeout: 25000 });
  } catch { /* 준비가 안 되면 호출자가 기존 CLI로 연결한다. */ }
}

module.exports = { startBrowser, startLock, asideRunning, egoReady, prepareEgo, startEgoService,
  prepareEgoSync };
