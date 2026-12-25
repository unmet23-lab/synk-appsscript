'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { startBrowser, asideRunning, prepareEgo, startEgoService } = require('../tools/lib/브라우저시작.cjs');
const { 작업탭그리기 } = require('../tools/lib/작업탭.cjs');
const { isAsideOpen, ensureAsideReady, isAsideProfileConnected, waitAsideProfile } = require('../tools/네이버클립/lib/설정.js');

test('일반 작업은 공용 창 복원, 앞세우기, 다른 탭 활성화를 요청하지 않는다', () => {
  for (const relative of ['아르곤웹.mjs', '아르곤스튜디오.mjs', '수요스캔/카본조사/보내기.mjs',
    '수요스캔/카본조사/읽기.mjs', '플로우영상/lib.mjs', 'lib/작업탭.cjs']) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'tools', relative), 'utf8');
    assert.doesNotMatch(source, /Browser\.setWindowBounds|Page\.bringToFront|Target\.activateTarget|\.bringToFront\(/, relative);
  }
});

test('작업 탭 한 곳만 다시 그리며, 화면이 늦어도 재시도나 창 복원을 하지 않는다', async () => {
  const calls = [];
  const page = { async cdp(...args) { calls.push(args); throw new Error('timeout'); } };
  await 작업탭그리기(page);
  assert.deepEqual(calls, [['Page.captureScreenshot', {
    format: 'jpeg', quality: 10, clip: { x: 0, y: 0, width: 8, height: 8, scale: 1 },
  }, { timeout: 1500 }]]);
});

test('Windows에서 실행 경로와 프로필을 개별 인수로 전달하고 새 창에만 최소화를 지정한다', async () => {
  const calls = [];
  const exe = 'C:/Test & Dev/Aside.exe';
  await startBrowser(exe, ['--profile-directory=Default'], {
    platform: 'win32', execute: async (...args) => { calls.push(args); }, launch: assert.fail,
  });
  assert.equal(calls.length, 1);
  const [[name, argv, options]] = calls;
  assert.equal(name, 'python');
  assert.deepEqual(argv.slice(-2), [exe, '--profile-directory=Default']);
  assert.match(argv[3], /si\.wShowWindow = 7/);
  // 켜 주는 세션과 예약은 낮은 차례로 돈다. 켜기 전에 CPU, 디스크, 메모리를 모두 보통으로 올려야 브라우저가 그 차례를 물려받지 않는다.
  assert.match(argv[3], /SetPriorityClass\(me, 0x20\)[^]*NtSetInformationProcess\(me, 33, [^\n]*c_ulong\(2\)[^]*SetProcessInformation\(me, 0, [^\n]*c_ulong\(5\)[^]*except Exception: pass\n[^]*sp\.Popen\(/);
  assert.equal(options.windowsHide, true);
  assert.ok(!options.shell);
});

test('실행 결과가 모호하면 중복으로 열지 않고 Python 자체가 없을 때만 기존 방식으로 한 번 시작한다', async () => {
  const calls = [];
  const launch = (...args) => {
    const child = new EventEmitter();
    child.unref = () => {};
    calls.push(args);
    queueMicrotask(() => child.emit('spawn'));
    return child;
  };
  const start = code => startBrowser('ego.exe', ['--ego-server-name=sample'], {
    platform: 'win32', execute: async () => { throw Object.assign(new Error(code), { code }); }, launch,
  });
  await assert.rejects(start('ETIMEDOUT'), /ETIMEDOUT/);
  assert.equal(calls.length, 0);
  await start('ENOENT');
  assert.deepEqual(calls, [['ego.exe', ['--ego-server-name=sample'], { windowsHide: true, detached: true, stdio: 'ignore' }]]);
});

test('Aside 명령줄과 브라우저의 실행 파일 이름이 같아도 구분한다', async () => {
  const check = stdout => asideRunning({ platform: 'win32', execute: async () => ({ stdout }) });
  const cli = 'C:\\Local\\Aside\\CLI\\current\\aside.exe';
  assert.equal(await check(''), false);
  assert.equal(await check(cli + '\r\n'), false);
  assert.equal(await check(cli + '\r\nC:\\Program Files\\Aside\\Application\\Aside.exe'), true);
  assert.equal(await check('?'), true);
  const fallback = stdout => asideRunning({ platform: 'win32', execute: async (exe) => {
    if (exe === 'powershell.exe') throw new Error('unavailable');
    assert.equal(exe, 'tasklist.exe');
    return { stdout };
  } });
  assert.equal(await fallback('"AsideTray.exe","20"\r\n"aside-daemon.exe","30"'), false);
  assert.equal(await fallback('"Aside.exe","40"'), true);
});

function fakeAside(responses, isOpen) {
  const calls = [];
  const options = {
    lock: () => ({ 풀기() {} }),
    exePath: process.execPath, open: () => true, alive: async () => responses.shift(), pause: async () => calls.push('wait'),
    running: async () => { calls.push('inspect'); return isOpen; },
    prepare: () => { calls.push('prepare'); return { changed: false }; },
    start: async (...args) => { calls.push(args); },
  };
  return { calls, options };
}
test('Aside가 준비되어 있으면 새 프로세스나 프로필 검사가 필요 없다', async () => {
  const { calls, options } = fakeAside([true], true);
  assert.deepEqual(await ensureAsideReady(options), { alreadyRunning: true });
  assert.deepEqual(calls, []);
});

test('열린 Aside의 데몬이 늦으면 프로필과 창을 그대로 두고 기다린다', async () => {
  const { calls, options } = fakeAside([false, false, true], true);
  assert.deepEqual(await ensureAsideReady(options), { alreadyRunning: true });
  assert.deepEqual(calls, ['inspect', 'wait', 'wait']);
  const stalled = fakeAside([false], true);
  await assert.rejects(ensureAsideReady({ ...stalled.options, waitMs: 0 }), /답하지 않았습니다/);
  assert.deepEqual(stalled.calls, ['inspect']);
});

const asideArgs = ['--profile-directory=Default', '--disable-renderer-backgrounding'];
test('꺼진 Aside만 기존 프로필로 한 번 시작하고, 뒤에 있는 탭의 차례를 낮추지 않게 한다', async () => {
  const { calls, options } = fakeAside([false, true], false);
  assert.deepEqual(await ensureAsideReady(options), { alreadyRunning: false, started: true });
  assert.deepEqual(calls, ['inspect', 'prepare', [process.execPath, asideArgs], 'wait']);
});

test('본체는 꺼지고 데몬만 남아 답하면 켜진 것으로 보지 않고 켠다', async () => {
  const { calls, options } = fakeAside([true], false);
  assert.deepEqual(await ensureAsideReady({ ...options, open: () => false }), { alreadyRunning: false, started: true });
  assert.deepEqual(calls, ['inspect', 'prepare', [process.execPath, asideArgs], 'wait']);
  // 표시를 못 찾아도 본체 프로세스가 있으면 두 번 켜지 않는다
  const kept = fakeAside([true], true);
  assert.deepEqual(await ensureAsideReady({ ...kept.options, open: () => false }), { alreadyRunning: true });
  assert.deepEqual(kept.calls, ['inspect', 'wait']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-aside-open-'));
  const at = { platform: 'win32', statePath: path.join(dir, 'Local State') };
  try {
    assert.equal(isAsideOpen(at), false);
    fs.writeFileSync(path.join(dir, 'lockfile'), '');
    assert.equal(isAsideOpen(at), true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.equal(isAsideOpen({ ...at, platform: 'linux' }), true, '다른 운영체제에서는 데몬의 답만 본다');
});

test('데몬이 답해도 그 프로필이 붙을 때까지 기다리고, 끝내 안 붙으면 까닭을 밝혀 그만둔다', async () => {
  let clock = 0;
  const calls = [];
  const options = (answers) => ({
    waitMs: 20000, now: () => clock, pause: async (ms) => { calls.push(ms); clock += ms; },
    ensure: async ({ waitMs, prepare }) => { assert.equal(prepare, null); calls.push(['준비', waitMs]); },
    connected: async (account) => { assert.equal(account, 'u0:me'); return answers.length > 1 ? answers.shift() : answers[0]; },
  });
  await waitAsideProfile('u0:me', options([false, false, true]));
  assert.deepEqual(calls, [['준비', 20000], 5000, 5000]);
  calls.length = 0;
  await assert.rejects(waitAsideProfile('u0:me', options([false])), { code: 'ASIDE_PROFILE_OFFLINE' });
  assert.deepEqual(calls, [['준비', 20000], 5000, 5000, 5000, 5000]);
  // 물을 수 없을 때(조회 실패, 답 꼴이 바뀜)는 기다려 보되 막지는 않는다
  calls.length = 0;
  await waitAsideProfile('u0:me', options([null]));
  assert.deepEqual(calls, [['준비', 20000], 5000, 5000, 5000, 5000]);
  // 데몬부터 안 뜨면 프로필을 묻지 않고 그 까닭을 그대로 넘긴다
  await assert.rejects(waitAsideProfile('u0:me', { ...options([true]), connected: assert.fail,
    ensure: async () => { throw new Error('답하지 않았습니다'); } }), /답하지 않았습니다/);
});

test('프로필이 붙었는지는 계정에 적힌 그 프로필로만 본다', async () => {
  const profiles = [{ profileId: 'other', connected: true }, { profileId: 'me', connected: false }];
  const asked = [];
  const execute = async (...args) => { asked.push(args); return { stdout: JSON.stringify({ host: 'local', profiles }) }; };
  assert.equal(await isAsideProfileConnected('u0:me', { execute }), false);
  assert.deepEqual(asked[0].slice(0, 2), ['aside', ['host', 'profiles', '--account', 'u0:me', '--json']]);
  profiles[1].connected = true;
  assert.equal(await isAsideProfileConnected('u0:me', { execute }), true);
  assert.equal(await isAsideProfileConnected('u0:none', { execute }), null);
  assert.equal(await isAsideProfileConnected('u0:me', { execute: async () => { throw new Error('시간 초과'); } }), null);
  for (const stdout of ['깨진 글', '{}', '{"profiles":[{"profileId":"me","status":"connected"}]}']) {
    assert.equal(await isAsideProfileConnected('u0:me', { execute: async () => ({ stdout }) }), null, stdout);
  }
});

test('일반 브라우저 준비는 네이버 전용 프로필 정리를 하지 않는다', async () => {
  const { calls, options } = fakeAside([false, true], false);
  await ensureAsideReady({ ...options, prepare: null });
  assert.deepEqual(calls, ['inspect', [process.execPath, asideArgs], 'wait']);
});

test('다른 작업이 먼저 시작한 Aside와 Ego는 그 연결을 기다리고 두 번째 창을 열지 않는다', async () => {
  const { calls, options } = fakeAside([false, true], false);
  const lock = () => ({ busy: true });
  assert.deepEqual(await ensureAsideReady({ ...options, lock }), { alreadyRunning: true });
  assert.deepEqual(calls, ['wait']);
  let ready = false;
  await prepareEgo({ platform: 'win32', exists: () => true, ready: () => ready, lock,
    active: assert.fail, start: assert.fail, wait: async () => { ready = true; } });
  assert.ok(ready);
});

test('Ego가 열려 있으면 건드리지 않고, 꺼졌으면 기본 서비스만 최소화해서 시작한다', async () => {
  let ready = true, existing = true, released = 0;
  const starts = [];
  const options = { platform: 'win32', exists: () => true, ready: () => ready,
    lock: () => ({ 풀기() { released++; } }), active: async () => existing,
    start: async (exe, args) => { starts.push([path.basename(exe), args]); },
    wait: async () => { ready = true; } };
  await prepareEgo(options);
  assert.equal(released, 0);
  ready = false;
  await prepareEgo(options);
  assert.equal(starts.length, 0);
  assert.equal(ready, true, '열려 있는 브라우저가 준비될 때까지 기다린다');
  ready = false;
  existing = false;
  await prepareEgo(options);
  assert.deepEqual(starts, [['ego.exe', ['--startup-ego-browser-service']]]);
  assert.equal(released, 2);
  assert.equal(ready, true);
  ready = false;
  await assert.rejects(prepareEgo({ ...options, start: async () => { throw new Error('offline'); } }), /offline/);
  assert.equal(released, 3);
});

test('별도 Ego 서버도 시작 중인 세션과 경합하면 새로 열지 않고 통로를 기다린다', async () => {
  let ready = false, released = 0, launches = 0;
  const options = {
    ready: () => ready, attempts: 60, interval: 500, launch: () => { launches++; },
    lock: () => ({ 풀기: () => { released++; } }),
    wait: async ms => { assert.equal(ms, 500); ready = true; },
  };
  assert.equal(await startEgoService({ ...options, lock: () => ({ busy: true }) }), false);
  assert.equal(ready, true);
  assert.equal(await startEgoService(options), false);
  ready = false;
  assert.equal(await startEgoService({ ...options, active: async () => { ready = true; return false; } }), false);
  assert.equal(launches, 0);
  ready = false;
  assert.equal(await startEgoService(options), true);
  assert.equal(launches, 1);
  assert.equal(released, 2);
});

test('예약과 수집 도구가 이미 열린 Ego를 쓰면 준비 프로세스를 만들지 않는다', () => {
  const { prepareEgoSync } = require('../tools/lib/브라우저시작.cjs');
  const calls = [];
  const opts = { platform: 'win32', test: false, ready: () => true, prepare: (...args) => calls.push(args) };
  prepareEgoSync(opts);
  prepareEgoSync({ ...opts, ready: () => false, platform: 'linux' });
  prepareEgoSync({ ...opts, ready: () => false, test: true });
  assert.equal(calls.length, 0);
  prepareEgoSync({ ...opts, ready: () => false });
  assert.deepEqual(calls, [[process.execPath, [path.resolve(__dirname, '../tools/브라우저준비.cjs'), 'ego'],
    { windowsHide: true, stdio: 'ignore', timeout: 25000 }]]);
  let attempts = 0;
  prepareEgoSync({ ...opts, ready: () => false, prepare: () => { attempts++; throw Error('timeout'); } });
  assert.equal(attempts, 1);
});

test('통계를 읽을 때 Aside가 응답 중이거나 대상이 원격이면 이 PC의 창을 열지 않는다', async () => {
  const { prepareAsideForAccount } = require('../tools/브라우저준비.cjs');
  const launches = [], probes = [];
  let running = true, open = true, host = 'local';
  const opts = {
    platform: 'win32', test: false,
    browser: { isAsideOpen: () => open, isAsideAlive: async () => running, ensureAsideReady: async arg => launches.push(arg) },
    execute: async (cmd, args, options) => {
      probes.push([cmd, args, options.windowsHide]);
      return { stdout: JSON.stringify({ host: { spec: host } }) };
    },
  };
  await prepareAsideForAccount('u0:sample', undefined, opts);
  running = false;
  await prepareAsideForAccount('u0:sample', AbortSignal.abort(), opts);
  await prepareAsideForAccount('u0:sample', undefined, { ...opts, platform: 'linux' });
  assert.equal(probes.length, 0);
  host = 'remote';
  await prepareAsideForAccount('u0:sample', undefined, opts);
  await prepareAsideForAccount('u0:sample', undefined, { ...opts, execute: async () => ({ stdout: 'invalid' }) });
  assert.equal(launches.length, 0);
  host = 'local';
  await prepareAsideForAccount('u0:sample', undefined, opts);
  assert.deepEqual(probes[1], ['aside', ['host', 'status', '--account', 'u0:sample', '--json'], true]);
  assert.deepEqual(launches, [{ prepare: null }]);
  running = true;
  open = false;
  await prepareAsideForAccount('u0:sample', undefined, opts);
  assert.equal(launches.length, 2, '데몬만 남았으면 본체를 켠다');
});

test('계정 통계, 수집, 예약 게시에서 기본 브라우저의 첫 실행을 준비한다', () => {
  for (const name of ['계정통계예약/capture-routes.cjs', '수집서버/대화복구.cjs', '브라우저예약.mjs',
    '링크드인공개확인.js', '메타댓글자동화.js', 'sns댓글소통/lib/틱톡.js', '스레드예약/게시.js',
    '수요스캔/릴스.js', '그록마케팅/웹봇호출.mjs', '오리지널5종게시.js', '업종브리핑/브리핑.js',
    'path자료/원문대조.mjs', '공모지도동기화.cjs', 'lib/contest-pilot.cjs', '오마주.js', '플로우영상.js']) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'tools', name), 'utf8');
    assert.match(source, /\bprepareEgo(?:Sync)?\(\)/, name);
    if (name.startsWith('계정통계예약/')) assert.match(source, /prepareAsideForAccount\(ctx\.profile\.account,/);
  }
});
