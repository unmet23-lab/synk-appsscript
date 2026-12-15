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

// ── 메모리 보호와 멎음 가리기(장 261213-ALL-worker-memory-guard) ─────────────
test('메모리 보호 · 시작 스크립트가 earlyoom을 깔고 drop-in으로 문턱과 죽이지 않을 이름을 걸고, 실패는 켜짐.log에 남긴다', () => {
  const s = 일꾼서버.시작스크립트;
  assert.match(s, /apt-get [^\n]*install -y earlyoom/);
  assert.match(s, /\/etc\/systemd\/system\/earlyoom\.service\.d\/synk\.conf/);
  assert.match(s, /systemctl enable earlyoom && systemctl restart earlyoom/);
  assert.match(s, /memory_guard \|\| \{ echo "메모리 보호 켜기 실패 \$\(date -Is\)" >> \/opt\/synk-worker\/켜짐\.log; rc=1; \}/);
  // 쉬면 끄기 · 슬롯 정리 타이머 옆, 「켜짐」 줄 앞에서 매 부팅 돈다
  assert.ok(s.indexOf('synk-slot-gc.timer ||') < s.indexOf('memory_guard ||') && s.indexOf('memory_guard ||') < s.indexOf('echo "켜짐 $(date -Is)"'));
  const 명령 = 일꾼서버.메모리보호명령;
  assert.match(명령, /^\/usr\/bin\/earlyoom -r 0 -m 10,5 -s 100 /);
  // systemd ExecStart에서 $는 $$로 써야 글자 그대로 넘어간다
  const 무시 = /--ignore "([^"]+)"/.exec(명령)[1].replaceAll('$$', '$');
  const 미룸 = /--avoid "([^"]+)"/.exec(명령)[1].replaceAll('$$', '$');
  for (const 이름 of ['sshd', 'sshd-session', 'systemd', 'systemd-journal', 'systemd-logind', 'sudo', 'earlyoom']) assert.match(이름, new RegExp(무시), 이름);
  for (const 이름 of ['node', 'claude', 'chromium', 'python3', 'cargo', 'rustc', 'bash', 'sshd-x']) assert.doesNotMatch(이름, new RegExp(무시), 이름);
  for (const 이름 of ['bash', 'sh', 'ssh', 'dockerd']) assert.match(이름, new RegExp(미룸), 이름);
  assert.doesNotMatch('node', new RegExp(미룸));
  assert.ok(!/\$(?!\$)/.test(명령.replaceAll('$$', '')), '홑 $가 남으면 systemd가 변수로 읽는다');
});

test('주소얻기상세 · RUNNING인데 SSH가 대답하지 않으면 상태 RUNNING을 내고, 못씀글은 「대답이 없다」이지 스팟 자리 없음이 아니다', async () => {
  let 지금 = 0;
  const 덧 = { 토큰: async () => 't', 서버찾기: async () => 켜진서버, 열쇠지문고정: async () => true, ssh확인: async () => { 지금 += 20000; return false; }, 잠깐: async () => {} };
  const 원래now = Date.now;
  Date.now = () => 1e12 + 지금;
  try {
    const 상세 = await 일꾼서버.주소얻기상세({ 켜기: true, 최대기다림초: 60 }, 덧);
    assert.deepEqual(상세, { 주소: null, 상태: 'RUNNING', 켬: false, 켜기: true });
    const 글 = 일꾼서버.못씀글(상세);
    assert.match(글, /대답이 없다/);
    assert.match(글, /--다시켜기/);
    assert.doesNotMatch(글, /스팟/);
    assert.equal(await 일꾼서버.주소얻기({ 켜기: true, 최대기다림초: 60 }, 덧), null);
  } finally { Date.now = 원래now; }
});

test('주소얻기상세 · 켜기 시간을 다 써도 SSH는 한 번 묻는다, 꺼진 채면 「스팟 자리 없음일 수 있다」, 없으면 「없다」', async () => {
  let 물음 = 0;
  const 원래now = Date.now;
  let 지금 = 0;
  Date.now = () => 1e12 + 지금;
  try {
    const 켜짐 = { 토큰: async () => 't', 서버찾기: async () => 켜진서버, 열쇠지문고정: async () => true, ssh확인: async () => { 물음++; return true; }, 잠깐: async () => { 지금 += 999999; } };
    assert.equal((await 일꾼서버.주소얻기상세({ 최대기다림초: 0 }, 켜짐)).주소, '9.9.9.9');
    assert.equal(물음, 1);
    const 꺼진서버 = { ...켜진서버, j: { ...켜진서버.j, status: 'TERMINATED' } };
    const 시작부름 = [];
    const 꺼짐 = { ...켜짐, 서버찾기: async () => 꺼진서버, 부르기: async (_t, 방법, url) => { 시작부름.push(url); return { ok: true, j: {} }; } };
    const 상세 = await 일꾼서버.주소얻기상세({ 켜기: true, 최대기다림초: 10 }, 꺼짐);
    assert.deepEqual(상세, { 주소: null, 상태: 'TERMINATED', 켬: true, 켜기: true });
    assert.match(시작부름[0], /\/start$/);
    assert.match(일꾼서버.못씀글(상세), /켜지 못했다\(상태 TERMINATED · 스팟 자리 없음일 수 있다\)/);
    assert.match(일꾼서버.못씀글({ 주소: null, 상태: 'TERMINATED', 켬: false, 켜기: false }), /꺼져 있다/);
    assert.equal(일꾼서버.못씀글({ 주소: null, 상태: '없음' }), '일꾼 서버가 없다');
    // 이번에 켰는데 시간 안에 SSH가 안 받으면 부팅 중일 수 있다고 말한다(멎음으로 단정하지 않는다)
    assert.match(일꾼서버.못씀글({ 주소: null, 상태: 'RUNNING', 켬: true, 켜기: true }), /켰지만[^]*대답이 없다[^]*부팅 중/);
  } finally { Date.now = 원래now; }
});

test('들어가보기글 · SSH가 실패하면 「대답이 없다」(멎음)를 덧붙이고 스팟 말은 없다, 성공이면 메모리 보호 상태 줄을 낸다', () => {
  const 실패 = 일꾼서버.들어가보기글({ status: 255, stdout: '', stderr: 'ssh: connect to host 1.2.3.4 port 22: Connection timed out' });
  assert.equal(실패.성공, false);
  const 글 = 실패.줄.join('\n');
  assert.match(글, /들어가 보기: 실패 ssh: connect to host/);
  assert.match(글, /켜져 있지만 대답이 없다\(멎음\)/);
  assert.doesNotMatch(글, /스팟/);
  assert.match(일꾼서버.들어가보기글({ status: null, error: { code: 'ETIMEDOUT' }, stdout: '' }).줄.join('\n'), /실패 시간 초과[^]*대답이 없다/);
  const 성공 = 일꾼서버.들어가보기글({ status: 0, stdout: 'GPT\n준비 끝\n32코어 62GB\nactive\n@@OOM active\n@@KEEP \n', stderr: '' });
  assert.equal(성공.성공, true);
  assert.deepEqual(성공.줄.slice(0, 2), ['  들어가 보기: GPT · 준비 끝 · 32코어 62GB · active', '  메모리 보호(earlyoom): active']);
  assert.match(성공.줄[2], /상시 유지 꺼짐/);
});

test('다시켜기 · 멎은 서버면 reset을 부르고 작업을 기다린 뒤 SSH가 받을 때까지 기다린다, 대답하는 서버 · 꺼진 서버는 reset 하지 않는다', async () => {
  const 부름 = [];
  let reset됨 = false;
  let ssh물음 = 0;
  const 덧 = {
    토큰: async () => 't',
    서버찾기: async () => 켜진서버,
    열쇠지문고정: async () => true,
    부르기: async (_t, 방법, url) => { 부름.push(`${방법} ${url.split('/').pop()}`); if (url.endsWith('/reset')) reset됨 = true; return { ok: true, j: { selfLink: 'op' } }; },
    작업기다림: async (_t, op) => { 부름.push(`기다림 ${op.selfLink}`); },
    // reset 전에는 대답이 없고, reset 뒤 두 번째 물음에서야 받는다
    ssh확인: async () => { ssh물음++; return reset됨 && ssh물음 >= 3; },
    잠깐: async () => {},
  };
  const 알림 = [];
  assert.equal(await 일꾼서버.다시켜기({ 알림: (m) => 알림.push(m) }, 덧), '9.9.9.9');
  assert.deepEqual(부름, ['POST reset', '기다림 op']);
  assert.equal(ssh물음, 3);
  assert.match(알림.at(-1), /SSH가 받는다/);

  부름.length = 0;
  await assert.rejects(일꾼서버.다시켜기({ 알림: () => {} }, { ...덧, ssh확인: async () => true }), (e) => e.대답함 === true && /reset 하지 않는다/.test(e.message));
  assert.deepEqual(부름, []);
  await assert.rejects(일꾼서버.다시켜기({ 알림: () => {} }, { ...덧, 서버찾기: async () => ({ ...켜진서버, j: { ...켜진서버.j, status: 'TERMINATED' } }) }), /TERMINATED라 reset 하지 않는다/);
  assert.deepEqual(부름, []);
  // --강제면 대답해도 reset 한다
  reset됨 = false; ssh물음 = 0;
  assert.equal(await 일꾼서버.다시켜기({ 강제: true, 알림: () => {} }, { ...덧, ssh확인: async () => true }), '9.9.9.9');
  assert.deepEqual(부름, ['POST reset', '기다림 op']);
  // reset 뒤에도 끝내 받지 않으면 실패로 끝낸다
  await assert.rejects(일꾼서버.다시켜기({ 강제: true, 최대기다림초: 0, 알림: () => {} }, { ...덧, ssh확인: async () => false }), /reset 했지만 0초 안에 SSH가 대답이 없다/);
});
