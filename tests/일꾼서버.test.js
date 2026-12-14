'use strict';
// 일꾼서버 주소얻기 · 잠깐 · ssh확인의 AbortSignal 지원(opus-worker-remote-default-20261205 GA4).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const 일꾼서버 = require('../tools/일꾼서버.js');

test('새 시험 서버는 워커 파일 권한 보존에 필요한 getfacl과 setfacl을 설치한다', () => {
  assert.match(일꾼서버.시작스크립트, /apt-get install -y git [^\n]* acl /);
});

/** addEventListener · removeEventListener 횟수를 세는 signal 감시. */
function 감시(signal) {
  const 셈 = { 붙임: 0, 뗌: 0 };
  const 붙 = signal.addEventListener.bind(signal);
  const 뗌 = signal.removeEventListener.bind(signal);
  signal.addEventListener = (...a) => { if (a[0] === 'abort') 셈.붙임++; return 붙(...a); };
  signal.removeEventListener = (...a) => { if (a[0] === 'abort') 셈.뗌++; return 뗌(...a); };
  return 셈;
}

/** 가짜 ssh 자식 — kill되면 기록하고, 스스로는 끝나지 않는다(끝내기()로만 끝난다). */
function 가짜자식() {
  const c = new EventEmitter();
  c.exitCode = null;
  c.killed = false;
  c.죽은수 = 0;
  c.kill = () => { c.죽은수++; c.killed = true; setImmediate(() => c.emit('exit', null, 'SIGTERM')); return true; };
  c.끝내기 = (code) => { c.exitCode = code; c.emit('exit', code, null); };
  return c;
}

const 켜진서버 = { 존: 'asia-northeast3-a', j: { id: '1', status: 'RUNNING', networkInterfaces: [{ accessConfigs: [{ natIP: '9.9.9.9' }] }] } };

test('잠깐 · 이미 중단된 signal이면 곧바로 AbortError로 거절한다', async () => {
  const ac = new AbortController();
  ac.abort();
  const 시작 = Date.now();
  await assert.rejects(일꾼서버.잠깐(5000, ac.signal), { name: 'AbortError' });
  assert.ok(Date.now() - 시작 < 200);
});

test('잠깐 · 기다리는 중 중단되면 타이머를 치우고 곧바로 거절한다, 정상 종료면 리스너를 뗀다', async () => {
  const ac = new AbortController();
  const 셈 = 감시(ac.signal);
  const 시작 = Date.now();
  const p = 일꾼서버.잠깐(5000, ac.signal);
  setTimeout(() => ac.abort(), 20);
  await assert.rejects(p, { name: 'AbortError' });
  assert.ok(Date.now() - 시작 < 1000, '5초를 기다리지 않는다');
  assert.equal(셈.붙임, 1);

  const ac2 = new AbortController();
  const 셈2 = 감시(ac2.signal);
  await 일꾼서버.잠깐(5, ac2.signal);
  assert.equal(셈2.붙임, 1);
  assert.equal(셈2.뗌, 1, '정상 종료 때 abort 리스너를 뗀다');
  await 일꾼서버.잠깐(1); // signal 없이도 그대로 돈다
});

test('ssh확인 · 종료 0이면 true, 시간 초과면 자식을 죽이고 false, 중단이면 자식을 죽이고 AbortError', async () => {
  const 자식들 = [];
  const spawnImpl = (cmd, args, opts) => {
    assert.equal(cmd, 'ssh');
    assert.equal(args[args.length - 1], 'true');
    assert.equal(opts.windowsHide, true);
    const c = 가짜자식();
    자식들.push(c);
    return c;
  };
  const 됨 = 일꾼서버.ssh확인('1.2.3.4', { timeoutMs: 5000, spawnImpl });
  setImmediate(() => 자식들[0].끝내기(0));
  assert.equal(await 됨, true);

  const 시작 = Date.now();
  assert.equal(await 일꾼서버.ssh확인('1.2.3.4', { timeoutMs: 30, spawnImpl }), false);
  assert.ok(Date.now() - 시작 < 1000);
  assert.equal(자식들[1].죽은수, 1);

  const ac = new AbortController();
  const 셈 = 감시(ac.signal);
  const p = 일꾼서버.ssh확인('1.2.3.4', { timeoutMs: 20000, signal: ac.signal, spawnImpl });
  setTimeout(() => ac.abort(), 20);
  await assert.rejects(p, { name: 'AbortError' });
  assert.equal(자식들[2].죽은수, 1, '중단 때 ssh 자식을 죽인다');
  assert.equal(셈.뗌, 1, '중단 뒤 리스너를 뗀다');

  const 미리 = new AbortController();
  미리.abort();
  await assert.rejects(일꾼서버.ssh확인('1.2.3.4', { signal: 미리.signal, spawnImpl }), { name: 'AbortError' });
  assert.equal(자식들.length, 3, '이미 중단이면 ssh를 띄우지 않는다');
});

test('ssh확인 · 실제 자식 프로세스도 중단하면 곧바로 죽인다', async () => {
  const { spawn } = require('node:child_process');
  let 자식 = null;
  const spawnImpl = (_cmd, _args, opts) => { 자식 = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], opts); return 자식; };
  const ac = new AbortController();
  const 시작 = Date.now();
  const p = 일꾼서버.ssh확인('1.2.3.4', { timeoutMs: 20000, signal: ac.signal, spawnImpl });
  setTimeout(() => ac.abort(), 100);
  await assert.rejects(p, { name: 'AbortError' });
  await new Promise((r) => (자식.exitCode !== null || 자식.signalCode !== null ? r() : 자식.once('exit', r)));
  assert.ok(Date.now() - 시작 < 5000);
  assert.ok(자식.killed);
});

test('주소얻기 · 이미 중단된 signal이면 토큰조차 부르지 않고 AbortError', async () => {
  const ac = new AbortController();
  ac.abort();
  let 부름 = 0;
  await assert.rejects(일꾼서버.주소얻기({ signal: ac.signal }, { 토큰: async () => { 부름++; return 't'; } }), { name: 'AbortError' });
  assert.equal(부름, 0);
});

test('주소얻기 · 켜기 대기 중 중단되면 5초 대기를 기다리지 않고 곧바로 멈춘다', async () => {
  const ac = new AbortController();
  let 찾음 = 0;
  const 덧 = {
    토큰: async ({ signal }) => { assert.equal(signal, ac.signal); return 't'; },
    서버찾기: async (_tok, { signal }) => { assert.equal(signal, ac.signal); 찾음++; return { ...켜진서버, j: { ...켜진서버.j, status: 'STAGING' } }; },
    부르기: async () => ({ ok: true, j: {} }),
  };
  const 시작 = Date.now();
  const p = 일꾼서버.주소얻기({ 켜기: true, 최대기다림초: 60, signal: ac.signal }, 덧);
  setTimeout(() => ac.abort(), 30);
  await assert.rejects(p, { name: 'AbortError' });
  assert.ok(Date.now() - 시작 < 1000);
  assert.equal(찾음, 1);
});

test('주소얻기 · SSH 확인 중 중단되면 ssh 자식을 죽이고 곧바로 멈춘다', async () => {
  const ac = new AbortController();
  const 자식들 = [];
  const spawnImpl = () => { const c = 가짜자식(); 자식들.push(c); return c; };
  const 덧 = {
    토큰: async () => 't',
    서버찾기: async () => 켜진서버,
    열쇠지문고정: async (_t, _s, { signal }) => { assert.equal(signal, ac.signal); return true; },
    ssh확인: (주소, o) => {
      assert.equal(주소, '9.9.9.9');
      assert.ok(o.timeoutMs <= 20000 && o.timeoutMs >= 1000);
      return 일꾼서버.ssh확인(주소, { ...o, spawnImpl });
    },
  };
  const 시작 = Date.now();
  const p = 일꾼서버.주소얻기({ 최대기다림초: 60, signal: ac.signal }, 덧);
  setTimeout(() => ac.abort(), 30);
  await assert.rejects(p, { name: 'AbortError' });
  assert.ok(Date.now() - 시작 < 1000);
  assert.equal(자식들.length, 1);
  assert.equal(자식들[0].죽은수, 1);
});

test('주소얻기 · signal 없이 켜진 서버면 주소를 내고, 서버가 없거나 꺼졌으면 null이다', async () => {
  const 덧 = { 토큰: async () => 't', 서버찾기: async () => 켜진서버, 열쇠지문고정: async () => true, ssh확인: async () => true };
  assert.equal(await 일꾼서버.주소얻기({}, 덧), '9.9.9.9');
  assert.equal(await 일꾼서버.주소얻기({}, { ...덧, 서버찾기: async () => null }), null);
  assert.equal(await 일꾼서버.주소얻기({}, { ...덧, 서버찾기: async () => ({ ...켜진서버, j: { ...켜진서버.j, status: 'TERMINATED' } }) }), null);
});

test('잠깐 · 중단하면 타이머를 실제로 치워 자식 프로세스가 5초를 기다리지 않고 끝난다(GPT GA6)', async () => {
  const { spawn } = require('node:child_process');
  const 경로 = require.resolve('../tools/일꾼서버.js');
  const 코드 = `const t0 = Date.now(); const { 잠깐 } = require(${JSON.stringify(경로)}); const ac = new AbortController();
    const s = Date.now(); 잠깐(5000, ac.signal).catch(() => {}); setTimeout(() => ac.abort(), 20);
    process.on('exit', () => process.stdout.write(String(Date.now() - s)));`;
  const c = spawn(process.execPath, ['-e', 코드], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  let 출력 = '';
  c.stdout.on('data', (d) => { 출력 += d; });
  const 끝 = await new Promise((resolve) => {
    const 감시 = setTimeout(() => { c.kill(); resolve('시간초과'); }, 4000);
    c.on('exit', (code) => { clearTimeout(감시); resolve(code); });
  });
  assert.equal(끝, 0, '자식이 스스로 끝난다');
  const 걸린 = Number(출력);
  assert.ok(Number.isFinite(걸린) && 걸린 < 1000, `잠깐 뒤 ${출력}ms에 끝났다`);
});

test('토큰 · 응답 본문을 읽는 중 중단되면 AbortError를 그대로 던지고, JSON 오류만 갱신 실패로 본다(GPT GA5)', async () => {
  const 자격 = { client_id: 'c', client_secret: 's', refresh_token: 'r' };
  const ac = new AbortController();
  const fetchImpl = async (_url, opt) => ({
    status: 200,
    json: () => new Promise((_, reject) => {
      opt.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e); }, { once: true });
    }),
  });
  const p = 일꾼서버.토큰({ signal: ac.signal, fetchImpl, 자격 });
  setTimeout(() => ac.abort(), 10);
  await assert.rejects(p, { name: 'AbortError' });

  // signal은 멀쩡한데 fetch 구현이 AbortError를 던져도 삼키지 않는다
  const 던짐 = async () => ({ status: 200, json: async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; } });
  await assert.rejects(일꾼서버.토큰({ fetchImpl: 던짐, 자격 }), { name: 'AbortError' });

  const 깨진 = async () => ({ status: 200, json: async () => { throw new SyntaxError('bad json'); } });
  await assert.rejects(일꾼서버.토큰({ fetchImpl: 깨진, 자격 }), /토큰 갱신 실패 200/);
  const 됨 = async () => ({ status: 200, json: async () => ({ access_token: 'tok' }) });
  assert.equal(await 일꾼서버.토큰({ fetchImpl: 됨, 자격 }), 'tok');
});
