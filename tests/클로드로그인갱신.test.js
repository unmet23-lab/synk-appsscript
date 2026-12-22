'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { acquireActiveSession, acquireAuthLock } = require('../desktop/src/claude-auth-lock.cjs');
const { OS잠금 } = require('../tools/lib/OS잠금.js');
const { 갱신대상선별, 보드줄갱신, 매직링크검증, 이메일별칭, 상태갱신계산, 인자파싱, 실행,
  OAuth주소검증, CLI환경, ego원고, ego스크립트, 화면, 메일시각, 구독쉬나 } = require('../tools/클로드로그인갱신.js');

const tool = path.resolve(__dirname, '../tools/클로드로그인갱신.js');
const now = Date.parse('2026-12-12T00:00:00Z');
const day = 86400_000;
const date = n => new Date(now + day * n).toISOString();
const row = name => ({ folder: 'sub-' + name, email: name + '@example.com', service: 'claude', source: 'auto',
  state: 'needs-login', stateMessage: '로그인 필요', plan: 'old', live: { untouched: 3 } });
const alice = row('alice');
const bob = row('bob');
const auth = (days, r = alice) => ({ loggedIn: true, email: r.email.toUpperCase(), loginExpiresAt: date(days) });
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data));

function fixture(t, rows = [alice, bob]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-renew-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'renew');
  const board = path.join(root, 'board.json');
  const state = path.join(dir, 'state.json');
  write(board, { rows, other: 1 });
  const calls = { ego: 0, renew: [], auth: 0, alerts: [] };
  const deps = {
    env: { SYNK_CLAUDE_SUBS_DIR: root, SYNK_CLAUDE_RENEW_DIR: dir, NODE_TEST_CONTEXT: 'test' },
    nowImpl: () => now,
    statusImpl({ row }) { calls.auth++; return auth(calls.renew.includes(row.folder) ? 29 : 5, row); },
    async egoImpl(opts, run) { assert.equal(opts.tag, 'claude-login-renew'); calls.ego++; return run(); },
    async renewImpl({ row }) { calls.renew.push(row.folder); return { status: 'ok' }; },
    async notifyImpl(text, options) { calls.alerts.push({ text, options }); return { ok: true }; },
  };
  return { root, dir, board, state, calls, deps, run: (args = []) => 실행(args, deps) };
}

test('인자, 별칭, 잘못된 값의 종료 코드와 비공개 출력', () => {
  assert.deepEqual(인자파싱(['--드라이런', '--강제', '--만료임박일', '60', '--계정', 'ALICE, sub-bob',
    '--프로필', 'Profile 3', '--무알림', '--json']),
  { dryRun: true, force: true, threshold: 60, accounts: ['alice', 'sub-bob'], profileId: 'Profile 3', silent: true, json: true });
  assert.equal(인자파싱(['--dry-run']).threshold, 23);
  assert.equal(이메일별칭(alice.email), 'alice');
  assert.equal(이메일별칭(null, 'folder'), 'folder');
  for (const v of ['0', '61', '1.5', 'NaN', '-1', '']) assert.throws(() => 인자파싱(['--만료임박일', v]));
  for (const args of [['--계정', 'a,'], ['--계정', alice.email], ['--프로필', '--json'], ['--unknown']]) {
    assert.throws(() => 인자파싱(args));
  }
  const r = spawnSync(process.execPath, [tool, '--만료임박일', '61'], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /1~60/);
  assert.equal(r.stdout, '');
});

test('자동 계정 선별은 23일 미만, 로그아웃, 기한 없음, 강제와 계정 필터를 구분한다', () => {
  const pick = (a, opts, r = alice) => 갱신대상선별(r, a, opts, now);
  assert.ok(pick({ ...auth(30), loggedIn: false }));
  assert.ok(pick({ loggedIn: true, loginExpiresAt: null }));
  assert.ok(pick(auth(22.99)));
  assert.ok(!pick(auth(23)));
  assert.ok(!pick(auth(30)));
  assert.ok(!pick({ loggedIn: true, loginExpiresAt: date(30) }));
  assert.ok(pick(auth(30, bob)));
  assert.ok(pick({ ...auth(30), authMethod: 'console' }));
  assert.ok(!pick(auth(10), { threshold: 5 }));
  assert.ok(pick(auth(30), { force: true, accounts: ['alice'] }));
  assert.ok(pick(auth(30), { force: true, accounts: ['sub-alice'] }));
  assert.ok(!pick(auth(2), { force: true, accounts: ['bob'] }));
  for (const patch of [{ service: 'gpt' }, { source: 'manual' }, { active: false }, { disabled: true }]) {
    assert.ok(!pick(auth(1), { force: true }, { ...alice, ...patch }));
  }
});

function 메일함화면(title, buttons = [], signOut = null) {
  const render = new Function('document', 'location', 'return (' + 화면.toString() + ')({ action: "mailbox" })');
  const document = {
    title,
    querySelector: selector => selector === 'a[href*="accounts.google.com/SignOutOptions"]' ? signOut : null,
    querySelectorAll: selector => selector === 'a[aria-label],button[aria-label]' ? buttons : [],
  };
  return render(document, new URL('https://mail.google.com/mail/u/2/'));
}

test('Gmail과 한영 Workspace 제목 끝에서 로그아웃 링크 없이 메일함 계정을 찾는다', () => {
  for (const title of [
    '받은편지함 (121) - founder@example.org - Synk 메일',
    'Inbox (5) - founder@example.org - Synk Mail',
    'sender@example.net - Gmail 안내 – Founder@example.org – Gmail',
  ]) {
    assert.deepEqual(메일함화면(title), { idx: '2', mailbox: 'founder@example.org' }, title);
  }
});

test('제목이 Gmail이면 로딩을 기다리고 스레드에서는 기존 로그아웃 링크를 우선한다', () => {
  const signOut = { getAttribute: () => '이름 (founder@example.org)' };
  assert.deepEqual(메일함화면('Gmail', [], signOut), { idx: '2', title: 'Gmail' });
  const buttons = [{ getAttribute: () => 'Google 계정: 다른 이름 (other@example.org)' }];
  assert.equal(메일함화면('열린 스레드', buttons, signOut).mailbox, 'founder@example.org');
});

test('스레드 제목 속 주소를 무시하고 한영 Google 계정 버튼에서 메일함을 찾는다', () => {
  for (const label of ['Google 계정: 이름\n(founder@example.org)', 'Google Account: Name (Founder@example.org)']) {
    const buttons = [
      { getAttribute: () => '받는 사람 (sender@example.net)' },
      { getAttribute: key => key === 'aria-label' ? label : null },
    ];
    assert.equal(메일함화면('문의 sender@example.net - Gmail 관련 답변', buttons).mailbox, 'founder@example.org');
  }
});

test('메일 행과 본문의 라벨은 읽지 않고 일반 버튼의 발신자 주소도 계정으로 쓰지 않는다', () => {
  const buttons = ['tr.zA', '.a3s'].map(area => ({
    closest: selector => selector.includes(area) ? {} : null,
    getAttribute: () => assert.fail('메일 영역의 aria-label을 읽음'),
  }));
  buttons.push({ getAttribute: () => '보낸 사람: sender@example.net' });
  assert.deepEqual(메일함화면('문의 sender@example.net - Gmail', buttons), { idx: '2', mailbox: undefined });
});

test('Gmail 받은 시각은 한국어 오전과 오후, 영어, 숫자 형식을 구분한다', () => {
  assert.equal(메일시각('2026년 12월 12일 (토) 오후 8:01'), +new Date(2026, 11, 12, 20, 1));
  assert.equal(메일시각('2026-12-12 20:01:59'), +new Date(2026, 11, 12, 20, 1, 59));
  assert.equal(메일시각('2026. 12. 12. (토) 오후 4:20'), +new Date(2026, 11, 12, 16, 20));
  assert.equal(메일시각('2026년 12월 12일 오전 12:20'), +new Date(2026, 11, 12, 0, 20));
  assert.equal(메일시각('Dec 12, 2026, 4:20 PM'), +new Date(2026, 11, 12, 16, 20));
  assert.equal(메일시각('', String(now)), now);
  assert.ok(Number.isNaN(메일시각('')));
});

test('ego가 stdout을 비우고 stderr에만 기록해도 마지막 RENEW 줄을 읽는다', async () => {
  const mock = (cmd, args, options) => {
    assert.equal(cmd, 'ego-browser');
    assert.deepEqual(args, ['nodejs']);
    assert.deepEqual(options.stdio, ['pipe', 'pipe', 'pipe']);
    return spawn(process.execPath, ['-'], options);
  };
  const script = [
    'console.error("x".repeat(40000));',
    'console.error("RENEW={}");',
    'process.stderr.write("REN");',
    'console.error("EW=" + JSON.stringify({ result: { status: "ok" } }));',
    'console.error("done");',
  ].join('\n');
  assert.deepEqual(await ego스크립트(script, 10000, mock), { result: { status: 'ok' } });
  assert.deepEqual(await ego스크립트('process.stdout.write("RENEW={}");', 10000, mock), {});
  await assert.rejects(ego스크립트('console.error("RENEW={}"); process.exitCode = 1;', 10000, mock),
    { code: 'browser_failed' });
});

test('ego는 두 스트림에서 나뉘어 들어온 줄을 섞지 않고 마지막 결과를 택한다', async () => {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
  });
  const pending = ego스크립트('', 10000, () => child);
  child.stderr.write('RENEW={"old":true}\r\n');
  child.stdout.write('RENEW={"result":"');
  child.stderr.write('diagnostic\n');
  child.stdout.end('ok"}');
  child.stderr.end();
  child.emit('close', 0);
  assert.deepEqual(await pending, { result: 'ok' });
});

function 모의프로세스(t, outcome, rows = [alice]) {
  const fixtureData = fixture(t, rows);
  const { root, deps } = fixtureData;
  for (const r of rows) fs.mkdirSync(path.join(root, 'accounts', r.folder), { recursive: true });
  delete deps.statusImpl;
  delete deps.renewImpl;
  const events = [];
  const scripts = [];
  let cli, capture;
  const child = () => Object.assign(new EventEmitter(), {
    pid: 123456789, exitCode: null, signalCode: null,
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
    finish(code) { this.exitCode = code; this.emit('close', code); },
    kill() { events.push('kill'); this.finish(1); },
  });
  deps.captureHelperImpl = dir => path.join(dir, 'fake-capture.exe');
  deps.spawnSyncImpl = (cmd, args, { env }) => {
    const name = path.basename(env.CLAUDE_CONFIG_DIR);
    events.push([cmd, ...args, name]);
    const r = rows.find(r => r.folder === name);
    return { status: 0, stdout: JSON.stringify(auth(cli?.exitCode === 0 ? 29 : 5, r)) };
  };
  deps.spawnImpl = (cmd, args, { env }) => {
    const proc = child();
    if (cmd === 'claude') {
      events.push([cmd, ...args, path.basename(env.BROWSER)]);
      cli = proc;
      capture = env.CAPTURE_URL_OUT;
      fs.writeFileSync(capture, 'https://claude.ai/oauth/authorize?redirect_uri=http%3A%2F%2Flocalhost%3A1234%2Fcallback\n');
      return proc;
    }
    let script = '';
    proc.stdin.on('data', chunk => { script += chunk; });
    proc.stdin.on('end', () => {
      scripts.push(script);
      const cleanup = !script.includes('const job = ');
      events.push([cmd, ...args, cleanup ? 'cleanup' : 'renew']);
      if (cleanup) {
        proc.stderr.end('RENEW={}\n');
        proc.finish(outcome === 'cleanup_failed' ? 1 : 0);
      } else if (outcome === 'browser_failed') {
        proc.finish(1);
      } else {
        proc.stderr.end('RENEW={"result":{"status":"ok"},"cache":[1],"gmailLabel":"p4"}\n');
        proc.finish(0);
        cli.finish(outcome === 'login_failed' ? 1 : 0);
      }
    });
    return proc;
  };
  return { ...fixtureData, events, scripts, captureExists: () => fs.existsSync(capture) };
}

test('주입한 CLI와 ego로 주소 캡처, stderr 결과, 로그인 종료, 사후 확인과 공간 닫기를 실행한다', async t => {
  const { run, events, scripts, captureExists } = 모의프로세스(t, 'ok');
  const result = await run();
  assert.equal(result.renewed, 1);
  assert.equal(result.status, 'ok');
  const status = ['claude', 'auth', 'status', '--json', alice.folder];
  assert.deepEqual(events, [status, ['claude', 'auth', 'login', '--claudeai', '--email', alice.email, 'fake-capture.exe'],
    ['ego-browser', 'nodejs', 'renew'], status, ['ego-browser', 'nodejs', 'cleanup']]);
  assert.match(scripts[0], /"opened":true/);
  assert.match(scripts[0], /"oauthUrl":"https:\/\/claude.ai\/oauth\/authorize\?/);
  assert.match(scripts[1], /finish\(\{ keep: \[\] \}\)/);
  assert.equal(captureExists(), false);
});

test('CLI 비정상 종료나 브라우저 실패 시 남은 자식과 주소 파일, 작업 공간을 정리한다', async t => {
  for (const reason of ['login_failed', 'browser_failed']) {
    const { run, events, captureExists, board } = 모의프로세스(t, reason);
    const result = await run();
    assert.equal(result.status, 'error');
    assert.equal(result.accounts.alice.reason, reason);
    assert.deepEqual(read(board).rows, [alice]);
    assert.equal(events.includes('kill'), reason === 'browser_failed');
    assert.deepEqual(events.at(-1), ['ego-browser', 'nodejs', 'cleanup']);
    assert.equal(captureExists(), false);
  }
});

test('공간을 닫지 못하면 계정 성공은 유지하고 전체 실패 이력을 남긴다', async t => {
  const { run, state } = 모의프로세스(t, 'cleanup_failed');
  const result = await run();
  assert.equal(result.renewed, 1);
  assert.equal(result.reason, 'cleanup_failed');
  assert.equal(result.status, 'partial');
  assert.equal(read(state).consecutiveFailures, 1);
});

test('모의 프로세스가 일부만 주어지면 호스트 명령을 실행하지 않는다', async t => {
  for (const key of ['spawnImpl', 'spawnSyncImpl', 'captureHelperImpl']) {
    const { deps, run, events } = 모의프로세스(t, 'ok');
    delete deps[key];
    await assert.rejects(run(), { code: 'TEST_ISOLATION' });
    assert.deepEqual(events, []);
  }
});

test('두 번째 계정의 시간 여유가 없으면 첫 결과와 미시작 사유를 저장하고 공간을 닫는다', async t => {
  const { run, deps, state, board, root, events } = 모의프로세스(t, 'ok', [alice, bob]);
  const file = path.join(root, 'accounts', bob.folder, '.credentials.json');
  write(file, { untouched: true });
  deps.budgetMs = 100;
  deps.accountReserveMs = 40;
  deps.nowImpl = () => now + (events.some(e => e.at(-1) === 'renew') ? 61 : 0);
  const result = await run();
  assert.equal(result.status, 'partial');
  assert.equal(result.renewed, 1);
  assert.equal(events.filter(e => e[2] === 'login').length, 1);
  assert.deepEqual(events.at(-1), ['ego-browser', 'nodejs', 'cleanup']);
  const saved = read(state);
  assert.equal(saved.accounts.alice.status, 'ok');
  assert.equal(saved.accounts.bob.status, 'error');
  assert.equal(saved.accounts.bob.reason, 'time_budget_exceeded');
  assert.equal(saved.consecutiveFailures, 1);
  assert.deepEqual(read(board).rows[1], bob);
  assert.deepEqual(read(file), { untouched: true });
});

test('환경변수의 시간 예산은 60초 이상 정수만 적용하고 계정 여유 시간과 같으면 시작한다', async t => {
  for (const [budget, starts] of [['60000', false], ['240000', true], ['59999', true], ['60000.5', true], ['bad', true]]) {
    const { run, deps, calls } = fixture(t, [alice]);
    deps.env.SYNK_CLAUDE_RENEW_BUDGET_MS = budget;
    const result = await run();
    assert.equal(calls.renew.length, starts ? 1 : 0);
    assert.equal(result.accounts.alice.reason, starts ? null : 'time_budget_exceeded');
  }
});

test('발신자와 링크를 각각 검증하고 로컬 콜백만 허용한다', () => {
  const sender = 'login@mail.anthropic.com';
  const href = 'https://claude.ai/magic-link?example';
  assert.ok(매직링크검증(sender, href));
  assert.ok(매직링크검증('login@anthropic.com', 'https://claude.com/magic-link/abc'));
  for (const bad of ['alice@example.com', 'a@b.anthropic.com', 'a@anthropic.com.example.com']) {
    assert.ok(!매직링크검증(bad, href));
  }
  for (const host of ['evil.example.com', 'url8792.mail.anthropic.com', 'claude.ai.evil.example.com', 'evil@claude.ai']) {
    assert.ok(!매직링크검증(sender, 'https://' + host + '/magic-link'));
  }
  assert.ok(!매직링크검증(sender, 'https://claude.ai/login'));
  assert.ok(!매직링크검증(sender, 'http://claude.ai/magic-link'));
  const url = 'https://claude.com/oauth/authorize?redirect_uri=' + encodeURIComponent('http://localhost:1234/callback');
  assert.ok(OAuth주소검증(url));
  assert.ok(!OAuth주소검증(url.replace('localhost', 'localhost.example.com')));
  assert.ok(!OAuth주소검증(url.replace('claude.com', 'claude.com.example.com')));
  assert.ok(!OAuth주소검증(url + '&redirect_uri=x'));
});

test('CLI에는 실제 폴더와 키를 제거한 환경만 넘긴다', t => {
  const { root } = fixture(t);
  const env = { PATH: 'example', CLAUDE_CONFIG_DIR: 'old', ANTHROPIC_API_KEY: 'dummy', CLAUDE_API_KEY: 'dummy',
    ANTHROPIC_AUTH_TOKEN: 'dummy', ANTHROPIC_BASE_URL: 'dummy', CLAUDE_CODE_OAUTH_TOKEN: 'dummy', BROWSER: 'old' };
  assert.deepEqual(CLI환경(env, root), { PATH: 'example', CLAUDE_CONFIG_DIR: fs.realpathSync.native(root) });
  assert.equal(env.CLAUDE_CONFIG_DIR, 'old');
});

test('검증한 줄만 바꾸고, 보드 모양과 planTier가 없는 기존 요금제를 보존한다', () => {
  const rows = [alice, bob];
  const result = 보드줄갱신(rows, alice, auth(29), now);
  assert.deepEqual(result[0], { ...alice, state: 'ok', stateMessage: null, stateAt: now, loginUntil: now + 29 * day });
  assert.equal(result[1], bob);
  assert.equal(rows[0].state, 'needs-login');
  const board = 보드줄갱신({ rows, extra: 42 }, alice, { ...auth(30), planTier: 'max' }, now);
  assert.equal(board.extra, 42);
  assert.equal(board.rows[0].plan, 'max');
  assert.throws(() => 보드줄갱신([{ ...alice, email: bob.email }], alice, auth(29), now), /board_changed/);
});

test('로그인과 무관한 보드 오류는 기한과 요금제를 갱신해도 보존한다', () => {
  const original = { ...alice, state: 'error', stateAt: now - day, stateMessage: '별도 오류' };
  const [updated] = 보드줄갱신([original], alice, { ...auth(30), planTier: 'max' }, now);
  assert.deepEqual(updated, { ...original, loginUntil: now + day * 30, plan: 'max' });
  for (const state of ['ok', '', undefined]) {
    const [entry] = 보드줄갱신([{ ...original, state }], alice, auth(29), now);
    assert.deepEqual(entry, { ...alice, state: 'ok', stateMessage: null, stateAt: now, loginUntil: now + 29 * day });
  }
});

test('실제 auth status JSON에서 claude.ai 구독 기한과 요금제를 반영하고 다른 인증 방식은 거절한다', () => {
  const status = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty',
    loginExpiresAt: date(29), email: alice.email, orgId: '00000000-0000-4000-8000-000000000001',
    orgName: 'Example', subscriptionType: 'max', storedClaudeAiLogin: true, planTier: 'max' };
  const [updated] = 보드줄갱신([alice], alice, status, now);
  assert.equal(updated.loginUntil, Date.parse(status.loginExpiresAt));
  assert.equal(updated.plan, status.planTier);
  assert.equal(updated.state, 'ok');
  for (const authMethod of ['console', 'api_key', null, '']) {
    assert.throws(() => 보드줄갱신([alice], alice, { ...status, authMethod }, now), { code: 'auth_mismatch' });
  }
});

test('드라이런은 잠금과 상태를 읽지 않고 계정별 기한과 대상 여부만 공개한다', async t => {
  const { dir, calls, deps, run } = fixture(t, [alice, bob, { ...bob, service: 'gpt' }]);
  deps.lockImpl = () => assert.fail('잠금 금지');
  const result = await run(['--드라이런', '--json']);
  assert.equal(result.targets, 2);
  assert.deepEqual(result.accounts.alice, { folder: alice.folder, loggedIn: true, daysLeft: 5, loginExpiresAt: date(5), target: true });
  assert.doesNotMatch(JSON.stringify(result), /@/);
  assert.equal(fs.existsSync(dir), false);
  assert.deepEqual(calls, { ego: 0, renew: [], auth: 2, alerts: [] });
});

test('상태를 읽지 못한 계정을 로그아웃으로 추정하지 않고 드라이런에서 오류를 드러낸다', async t => {
  const { deps, run, dir } = fixture(t);
  deps.statusImpl = ({ row }) => {
    if (row.email === alice.email) throw new Error(alice.email);
    return auth(24, row);
  };
  const result = await run(['--dry-run', '--json']);
  assert.equal(result.status, 'partial');
  assert.equal(result.accounts.alice.loggedIn, null);
  assert.equal(result.accounts.alice.target, false);
  assert.equal(result.targets, 0);
  assert.doesNotMatch(JSON.stringify(result), /@/);
  assert.equal(fs.existsSync(dir), false);
});

test('계정 이름이 하나라도 틀리면 드라이런과 실제 실행 모두 이력을 그대로 둔다', async t => {
  const { dir, state, calls, run } = fixture(t, [alice, { ...bob, source: 'manual' }]);
  fs.mkdirSync(dir);
  write(state, { status: 'error', consecutiveFailures: 3, lastSuccessAt: date(-4) });
  const before = fs.readFileSync(state);
  for (const names of ['alcie', 'sub-alice,alcie', 'alice,bob']) {
    const args = ['--계정', names];
    const error = { status: 'error', reason: 'UNKNOWN_ACCOUNT', accounts: {} };
    assert.deepEqual(await run(['--드라이런', ...args]), { ...error, dryRun: true });
    assert.deepEqual(await run(args), error);
    assert.deepEqual(fs.readFileSync(state), before);
  }
  assert.deepEqual(calls, { ego: 0, renew: [], auth: 0, alerts: [] });
  const lock = OS잠금(path.join(dir, 'renew.lock'));
  try {
    assert.equal((await run(['--계정', 'alcie'])).reason, 'UNKNOWN_ACCOUNT');
    assert.deepEqual(fs.readFileSync(state), before);
  } finally { lock.풀기(); }
});

test('CLI에서 없는 계정을 지정하면 오류 코드로 종료하고 상태 파일을 만들지 않는다', t => {
  const { root, dir, state } = fixture(t, []);
  const result = spawnSync(process.execPath, [tool, '--계정', 'alcie', '--무알림', '--json'], {
    windowsHide: true, encoding: 'utf8', timeout: 10000,
    env: { PATH: root, SYNK_CLAUDE_SUBS_DIR: root, SYNK_CLAUDE_RENEW_DIR: dir },
  });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(JSON.parse(result.stdout).reason, 'UNKNOWN_ACCOUNT');
  assert.equal(fs.existsSync(state), false);
});

test('기한이 남아 있어도 계정이나 인증 방식이 다르면 보드 주소로 갱신하고 재검증한다', async t => {
  const { deps, run, calls } = fixture(t);
  deps.statusImpl = ({ row }) => calls.renew.includes(row.folder) ? auth(29, row) :
    row.folder === alice.folder ? auth(30, bob) : { ...auth(30, bob), authMethod: 'console' };
  assert.equal((await run(['--드라이런'])).targets, 2);
  const result = await run();
  assert.equal(result.renewed, 2);
  assert.deepEqual(calls.renew, [alice.folder, bob.folder]);
});

test('임박한 기한이 늘지 않으면 성공으로 기록하거나 보드를 바꾸지 않는다', async t => {
  const { deps, run, board, state } = fixture(t, [alice]);
  const before = fs.readFileSync(board);
  deps.statusImpl = () => auth(5);
  const result = await run();
  assert.equal(result.status, 'error');
  assert.equal(result.accounts.alice.reason, 'expiry_not_extended');
  assert.equal(result.renewed, 0);
  assert.deepEqual(fs.readFileSync(board), before);
  assert.equal(read(state).lastSuccessAt, null);
});

test('대상이 없으면 ego 없이 성공 시각을 기록한다', async t => {
  const { state, calls, deps, run } = fixture(t);
  deps.statusImpl = ({ row }) => auth(23, row);
  const result = await run();
  assert.equal(result.status, 'ok');
  assert.equal(result.skipped, 2);
  assert.equal(result.renewed, 0);
  assert.equal(calls.ego, 0);
  assert.equal(read(state).lastSuccessAt, date(0));
  assert.equal(read(state).schema, 'synk-claude-login-renew/v1');
});

test('구독이 끝난 계정은 상태도 묻지 않고 건너뛰어 수동 확인으로 알리지 않고, 이름을 대면 시도한다', async t => {
  const { root, state, calls, deps, run } = fixture(t);
  const dir = path.join(root, 'accounts', alice.folder);
  fs.mkdirSync(dir, { recursive: true });
  write(path.join(dir, '.claude.json'), { oauthAccount: { billingType: 'none', profileFetchedAt: now - 3600_000 } });
  deps.renewImpl = async ({ row }) => {
    calls.renew.push(row.folder);
    return row.email === alice.email ? { status: 'needs_manual', reason: 'approval_unavailable' } : { status: 'ok' };
  };
  const dry = await run(['--드라이런']);
  assert.equal(dry.targets, 1);
  assert.deepEqual(dry.accounts.alice, { folder: alice.folder, status: 'skipped', reason: 'subscription_ended', daysLeftBefore: null,
    daysLeftAfter: null, loginExpiresAt: null, loggedIn: null, daysLeft: null, target: false });
  const result = await run(['--강제']);
  assert.equal(result.status, 'ok');
  assert.equal(result.skipped, 1);
  assert.deepEqual(calls.renew, [bob.folder]);
  assert.deepEqual(read(state).needsManualAliases, []);
  assert.equal(calls.alerts.length, 0);
  assert.deepEqual((await run(['--계정', 'alice'])).needsManualAliases, ['alice']);
  assert.deepEqual(calls.renew, [bob.folder, alice.folder]);
  // 앞서 남은 수동 확인은 다음 정기 회차에서 지워지고, 연속 실패로도 세지 않는다
  assert.deepEqual(read(state).needsManualAliases, ['alice']);
  assert.equal((await run()).status, 'ok');
  assert.deepEqual(read(state).needsManualAliases, []);
  assert.equal(read(state).accounts.alice.reason, 'subscription_ended');
  assert.equal(read(state).consecutiveFailures, 0);
});

test('살아 있는 계정이 쓰이는 중이라 양보해도 끝난 계정의 옛 수동 확인은 지우고 나머지 이력은 둔다', () => {
  const previous = { status: 'partial', consecutiveFailures: 1, lastRunAt: date(-1), lastSuccessAt: date(-2), firstSeenAt: date(-9),
    needsManualAliases: ['alice', 'bob'], accounts: { alice: { status: 'needs_manual' }, bob: { status: 'needs_manual', reason: 'mail_timeout' } } };
  const ended = { status: 'skipped', reason: 'subscription_ended' };
  const next = 상태갱신계산(previous, { status: 'busy', accounts: { alice: ended, bob: { status: 'skipped', reason: 'account_busy' } } }, now);
  assert.deepEqual(next, { ...previous, status: 'needs_manual', needsManualAliases: ['bob'], accounts: { alice: ended, bob: previous.accounts.bob },
    lastSkippedAt: date(0), lastSkipReason: 'busy' });
  assert.deepEqual(상태갱신계산(previous, { status: 'busy' }, now), { ...previous, lastSkippedAt: date(0), lastSkipReason: 'busy' });
  // 끝난 계정 하나만 남아 있었으면 회차 상태도 「직접 확인」에서 벗어난다. 오류로 끝난 상태는 양보가 덮지 않는다.
  const only = { ...previous, status: 'needs_manual', needsManualAliases: ['alice'], accounts: { alice: { status: 'needs_manual' } } };
  const cleared = 상태갱신계산(only, { status: 'busy', accounts: { alice: ended } }, now);
  assert.deepEqual([cleared.status, cleared.needsManualAliases], ['ok', []]);
  assert.equal(상태갱신계산({ ...only, status: 'error' }, { status: 'busy', accounts: { alice: ended } }, now).status, 'error');
});

test('첫 계정 수동 확인 후 두 번째만 갱신하며 도중에 바뀐 보드와 개인정보를 보호한다', async t => {
  const { board, state, calls, deps, run } = fixture(t);
  deps.renewImpl = async ({ row }) => {
    calls.renew.push(row.folder);
    if (row.email === alice.email) return { status: 'needs_manual', reason: 'captcha' };
    write(board, { ...read(board), other: 2 });
    return { status: 'ok' };
  };
  const result = await run();
  assert.equal(result.status, 'partial');
  assert.equal(result.renewed, 1);
  assert.equal(calls.ego, 1);
  assert.deepEqual(calls.renew, [alice.folder, bob.folder]);
  assert.deepEqual(read(board), { other: 2, rows: [alice, { ...bob, state: 'ok', stateMessage: null, stateAt: now, loginUntil: now + 29 * day }] });
  assert.deepEqual(read(state).needsManualAliases, ['alice']);
  assert.equal(read(state).lastSuccessAt, date(0));
  assert.equal(read(state).consecutiveFailures, 0);
  assert.equal(read(state).accounts.alice.reason, 'captcha');
  assert.equal(read(state).accounts.bob.daysLeftAfter, 29);
  assert.equal(calls.alerts.length, 1);
  assert.deepEqual(calls.alerts[0].options, { silent: true });
  assert.equal(read(state).lastAlertAt, date(0));
  assert.doesNotMatch(JSON.stringify([read(state), result, calls.alerts]), /@/);
  await run(['--강제']);
  assert.equal(calls.alerts.length, 1);
  assert.equal(read(state).consecutiveFailures, 0);
});

function 원본계정(root, row) {
  const folder = path.join(root, 'accounts', row.folder);
  fs.mkdirSync(folder, { recursive: true });
  const credentials = path.join(folder, '.credentials.json');
  const original = Buffer.from('\uFEFF{ "dummy": true }\r\n');
  fs.writeFileSync(credentials, original);
  return { folder, credentials, original };
}

test('활성 세션이 유일한 대상을 쓰면 자격 파일을 백업하지 않고 회차 전체를 양보한다', async t => {
  const { root, state, calls, run } = fixture(t, [alice]);
  const { folder, credentials, original } = 원본계정(root, alice);
  // 백업을 먼저 시도하면 디렉터리를 파일로 읽다가 backup_failed가 된다.
  fs.mkdirSync(path.join(folder, '.claude.json'));
  const session = await acquireActiveSession(folder);
  assert.ok(session.ok);
  try {
    const result = await run();
    assert.equal(result.status, 'busy');
    assert.equal(result.reason, 'account_busy');
    assert.equal(result.skipped, 1);
    assert.equal(result.renewed, 0);
    assert.deepEqual(result.needsManualAliases, []);
    assert.deepEqual(result.accounts.alice, { folder: alice.folder, status: 'skipped', reason: 'account_busy',
      daysLeftBefore: 5, daysLeftAfter: 5, loginExpiresAt: date(5) });
    assert.deepEqual(fs.readFileSync(credentials), original);
    assert.deepEqual(calls, { ego: 1, renew: [], auth: 1, alerts: [] });
    const saved = read(state);
    assert.equal(saved.lastSuccessAt, null);
    assert.equal(saved.consecutiveFailures, 0);
    assert.equal(saved.lastSkippedAt, date(0));
    assert.equal(saved.lastSkipReason, 'busy');
  } finally { await session.release(); }
});

test('alice의 사전 상태 조회가 실패하면 유일한 갱신 대상 bob이 사용 중이어도 실패로 기록한다', async t => {
  const { root, state, deps, run } = fixture(t);
  deps.statusImpl = ({ row }) => {
    if (row.folder === alice.folder) throw new Error('status');
    return auth(5, row);
  };
  const { folder } = 원본계정(root, bob);
  const session = await acquireActiveSession(folder);
  assert.ok(session.ok);
  try {
    const result = await run();
    assert.equal(result.status, 'error');
    assert.equal(result.accounts.alice.status, 'error');
    assert.equal(result.accounts.alice.reason, 'status_failed');
    assert.equal(result.accounts.bob.status, 'skipped');
    assert.equal(result.accounts.bob.reason, 'account_busy');
    const saved = read(state);
    assert.equal(saved.status, 'error');
    assert.equal(saved.consecutiveFailures, 1);
  } finally { await session.release(); }
});

test('다른 인증 작업으로 대기 시간이 끝나면 이전 실패 이력은 보존하고 알림은 보내지 않는다', async t => {
  const { root, dir, state, calls, deps, run } = fixture(t, [alice]);
  const { folder, credentials, original } = 원본계정(root, alice);
  fs.mkdirSync(dir);
  const old = 상태갱신계산({ lastSuccessAt: date(-3), consecutiveFailures: 1 }, { status: 'error' }, now - day);
  write(state, old);
  deps.authLockTimeoutMs = 0;
  const lock = await acquireAuthLock(folder, { purpose: 'usage', now: deps.nowImpl });
  assert.ok(lock.ok);
  try {
    const result = await run();
    assert.equal(result.status, 'busy');
    assert.equal(result.accounts.alice.reason, 'account_busy');
    assert.deepEqual(read(state), { ...old, lastSkippedAt: date(0), lastSkipReason: 'busy' });
    assert.deepEqual(calls.renew, []);
    assert.deepEqual(calls.alerts, []);
    assert.deepEqual(fs.readFileSync(credentials), original);
  } finally { await lock.release(); }
});

test('활성 세션이 쓰는 alice만 양보하고 bob은 갱신한다', async t => {
  const { root, board, state, calls, run } = fixture(t);
  const { folder, credentials, original } = 원본계정(root, alice);
  const session = await acquireActiveSession(folder);
  assert.ok(session.ok);
  try {
    const result = await run();
    assert.equal(result.status, 'ok');
    assert.equal(result.skipped, 1);
    assert.equal(result.renewed, 1);
    assert.equal(result.accounts.alice.status, 'skipped');
    assert.equal(result.accounts.alice.reason, 'account_busy');
    assert.equal(result.accounts.bob.status, 'ok');
    assert.deepEqual(fs.readFileSync(credentials), original);
    assert.deepEqual(read(board).rows[0], alice);
    assert.equal(read(state).lastSuccessAt, date(0));
    assert.deepEqual(calls, { ego: 1, renew: [bob.folder], auth: 3, alerts: [] });
  } finally { await session.release(); }
});

test('로그인 실패 시 두 파일의 원본 바이트를 복원한 뒤 인증 잠금을 반납한다', async t => {
  const { root, deps, run } = fixture(t, [alice]);
  const { folder, credentials, original } = 원본계정(root, alice);
  const config = path.join(folder, '.claude.json');
  const settings = Buffer.from('{\n  "local": "원본"\n}\n');
  fs.writeFileSync(config, settings);
  let atRelease, duringLogin, options;
  deps.authLockImpl = async (dir, opts) => {
    options = opts;
    const lock = await acquireAuthLock(dir, opts);
    if (!lock.ok) return lock;
    return { ...lock, async release() {
      try { atRelease = [fs.readFileSync(credentials), fs.readFileSync(config)]; }
      finally { await lock.release(); }
    } };
  };
  deps.renewImpl = async () => {
    duringLogin = await acquireAuthLock(folder, { timeoutMs: 0, now: deps.nowImpl });
    if (duringLogin.ok) await duringLogin.release();
    fs.writeFileSync(credentials, 'broken');
    fs.unlinkSync(config);
    throw new Error('interrupted');
  };
  const result = await run();
  assert.equal(result.accounts.alice.reason, 'login_failed');
  assert.deepEqual(duringLogin, { ok: false, reason: 'timeout' });
  assert.equal(options.purpose, 'login-replace');
  assert.equal(options.timeoutMs, 5_000);
  assert.equal(options.now(), now);
  assert.deepEqual(atRelease, [original, settings]);
  const next = await acquireAuthLock(folder, { timeoutMs: 0, now: deps.nowImpl });
  assert.ok(next.ok);
  await next.release();
});

test('인증 잠금 예외와 비정상 거절은 양보하지 않고 auth_lock_failed로 기록한다', async t => {
  for (const acquire of [() => { throw new Error('sqlite'); }, async () => ({ ok: false, reason: 'unsafe-root' })]) {
    const { deps, run, calls, state } = fixture(t, [alice]);
    deps.authLockImpl = acquire;
    const result = await run();
    assert.equal(result.status, 'error');
    assert.equal(result.skipped, 0);
    assert.equal(result.accounts.alice.status, 'error');
    assert.equal(result.accounts.alice.reason, 'auth_lock_failed');
    assert.equal(read(state).accounts.alice.reason, 'auth_lock_failed');
    assert.equal(read(state).consecutiveFailures, 1);
    assert.deepEqual(calls.renew, []);
  }
});

test('기존 로그인 파일은 갱신과 사후 검증에 성공했을 때만 교체된 채 남는다', async t => {
  for (const outcome of ['auth_mismatch', 'status_failed', 'board_changed', 'needs_manual', 'login_failed', 'ok']) {
    const { root, deps, run, board, state } = fixture(t, [alice]);
    const folder = path.join(root, 'accounts', alice.folder);
    fs.mkdirSync(folder, { recursive: true });
    const credentials = path.join(folder, '.credentials.json');
    const config = path.join(folder, '.claude.json');
    const original = Buffer.from('\uFEFF{ "dummy": true }\r\n');
    const settings = Buffer.from('{\n  "local": "원본"\n}\n');
    fs.writeFileSync(credentials, original);
    fs.writeFileSync(config, settings);
    let attempted = false;
    deps.statusImpl = () => {
      if (!attempted) return auth(1);
      if (outcome === 'status_failed') throw new Error('status');
      return auth(29, outcome === 'auth_mismatch' ? bob : alice);
    };
    deps.renewImpl = async () => {
      attempted = true;
      fs.writeFileSync(credentials, '{"dummy":"new"}');
      fs.unlinkSync(config);
      if (outcome === 'board_changed') write(board, { rows: [bob] });
      if (outcome === 'needs_manual') return { status: 'needs_manual', reason: 'captcha' };
      if (outcome === 'login_failed') throw new Error('interrupted');
      return { status: 'ok' };
    };
    const result = await run();
    const entry = result.accounts.alice;
    if (outcome === 'ok') {
      assert.equal(entry.status, 'ok');
      assert.equal(read(credentials).dummy, 'new');
      assert.equal(fs.existsSync(config), false);
    } else {
      assert.equal(entry.reason, outcome === 'needs_manual' ? 'captcha' : outcome);
      assert.deepEqual(fs.readFileSync(credentials), original);
      assert.deepEqual(fs.readFileSync(config), settings);
      assert.deepEqual(fs.readdirSync(folder).sort(), ['.claude.json', '.credentials.json']);
    }
    assert.doesNotMatch(fs.readFileSync(state, 'utf8'), /dummy|원본/);
  }
});

test('만료 계정도 실패하면 원본을 복원하고 새로 생긴 파일만 지운다', async t => {
  for (const changed of [true, false]) {
    const { root, deps, run, calls } = fixture(t, [alice]);
    const folder = path.join(root, 'accounts', alice.folder);
    fs.mkdirSync(folder, { recursive: true });
    const credentials = path.join(folder, '.credentials.json');
    const config = path.join(folder, '.claude.json');
    const original = Buffer.from('\uFEFF{"dummy":true}\r\n');
    fs.writeFileSync(credentials, original);
    fs.utimesSync(credentials, new Date(now - day), new Date(now - day));
    const mtime = fs.statSync(credentials).mtimeMs;
    deps.statusImpl = () => calls.renew.length ? auth(29, bob) : { loggedIn: false };
    deps.renewImpl = async () => {
      calls.renew.push(alice.folder);
      if (changed) write(credentials, { dummy: false });
      write(config, { new: true });
      return { status: 'ok' };
    };
    assert.equal((await run()).accounts.alice.reason, 'auth_mismatch');
    assert.deepEqual(fs.readFileSync(credentials), original);
    if (!changed) assert.equal(fs.statSync(credentials).mtimeMs, mtime);
    assert.equal(fs.existsSync(config), false);
  }
});

test('만료 계정의 백업 읽기 오류는 파일 부재와 구분하고 로그인을 시작하지 않는다', async t => {
  const { root, deps, run, calls } = fixture(t, [alice]);
  fs.mkdirSync(path.join(root, 'accounts', alice.folder, '.claude.json'), { recursive: true });
  deps.statusImpl = () => ({ loggedIn: false });
  assert.equal((await run()).accounts.alice.reason, 'backup_failed');
  assert.deepEqual(calls.renew, []);
});

test('사후 로그아웃, 다른 계정, 기한 누락, 지난 기한이면 파일 바이트를 유지한다', async t => {
  for (const bad of [{ ...auth(28), loggedIn: false }, auth(28, bob), { ...auth(28), loginExpiresAt: null }, auth(-1)]) {
    const { board, deps, run, calls } = fixture(t, [alice]);
    const before = fs.readFileSync(board);
    deps.statusImpl = () => calls.renew.length ? bad : auth(1);
    const result = await run();
    assert.equal(result.status, 'error');
    assert.equal(result.accounts.alice.reason, 'auth_mismatch');
    assert.deepEqual(fs.readFileSync(board), before);
  }
});

test('킬 스위치는 실제 경로 조회와 잠금 전에 끝난다', async () => {
  for (const value of ['off', '0', 'false', '끔']) {
    assert.deepEqual(await 실행([], { env: { SYNK_CLAUDE_RENEW_ENABLED: value } }), { status: 'disabled' });
  }
});

test('손상된 상태는 덮어쓰지 않으며 잠금을 풀고 끝낸다', async t => {
  const { dir, state, run, calls } = fixture(t);
  fs.mkdirSync(dir);
  for (const raw of ['{', '[]', '{"accounts":[]}', '{"schema":"unknown"}']) {
    fs.writeFileSync(state, raw);
    await assert.rejects(run(), { code: 'STATE_CORRUPT' });
    assert.equal(fs.readFileSync(state, 'utf8'), raw);
  }
  assert.equal(calls.auth, 0);
  const lock = OS잠금(path.join(dir, 'renew.lock'));
  assert.ok(!lock.busy);
  lock.풀기();
});

test('실제 OS 잠금 경합은 성공 시각과 연속 실패를 보존하고 양보 시각만 적는다', async t => {
  const { dir, state, calls, run } = fixture(t);
  const lock = OS잠금(path.join(dir, 'renew.lock'));
  try {
    const old = 상태갱신계산({ lastSuccessAt: date(-3) }, { status: 'error' }, now - day);
    write(state, old);
    assert.equal((await run()).status, 'busy');
    assert.deepEqual(read(state), { ...old, lastSkippedAt: date(0), lastSkipReason: 'busy' });
    assert.equal(calls.auth, 0);
  } finally { lock.풀기(); }
});

test('실패 두 번부터 알리고 발송 실패, 무알림에는 쿨다운을 시작하지 않는다', async t => {
  const { state, deps, run } = fixture(t, [alice]);
  deps.renewImpl = async () => { throw new Error(alice.email); };
  let count = 0;
  deps.notifyImpl = async () => ({ ok: ++count > 1 });
  await run();
  assert.equal(count, 0);
  await run();
  assert.equal(count, 1);
  assert.equal(read(state).lastAlertAt, null);
  await run(['--무알림']);
  assert.equal(count, 1);
  await run();
  assert.equal(read(state).lastAlertAt, date(0));
  assert.doesNotMatch(fs.readFileSync(state, 'utf8'), /@/);
  await run();
  assert.equal(count, 2);
  deps.nowImpl = () => now + day;
  await run();
  assert.equal(count, 3);
});

test('Windows 설치기 미리보기는 작업 등록 없이 매주 일요일 04:20과 숨김 실행 한도를 보여 준다', t => {
  const script = path.resolve(__dirname, '../tools/클로드로그인갱신설치.ps1');
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /-Weekly -DaysOfWeek Sunday/);
  assert.match(source, /Resolve-SynkHiddenRunAction .* -LimitSeconds 1800/);
  assert.match(source, /-LogonType Interactive -RunLevel Limited/);
  assert.match(source, /-Minutes 35\) -MultipleInstances IgnoreNew/);
  if (process.platform !== 'win32') return;
  const { root } = fixture(t);
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', script, '-DryRun', '-RepoRoot', path.dirname(path.dirname(script))],
  { windowsHide: true, encoding: 'utf8', timeout: 30000, env: { ...process.env, LOCALAPPDATA: root, APPDATA: root } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\[DryRun\].*Sunday 04:20/);
  assert.match(r.stdout, /1800/);
});

function 모의받은편지함(fn, args, unread = true, subjectSelector) {
  // 실제 evaluate처럼 Node의 바깥 변수를 볼 수 없는 곳에서 실행한다.
  const evaluate = new Function('document', 'location', 'getComputedStyle', 'Date', 'args', 'return (' + fn.toString() + ')(args)');
  const since = +new Date(2026, 11, 12, 20, 2, 59);
  class FixedDate extends Date { static now() { return since + 5000; } }
  const clicks = [];
  const subject = { click: () => clicks.push('subject') };
  const row = {
    innerText: 'Claude의 보안 링크가 도착했습니다 | 2026-12-12 20:01:58',
    getBoundingClientRect: () => ({ width: 100, height: 60 }),
    classList: { contains: name => name === (unread ? 'zE' : 'zA') },
    querySelector(selector) {
      if (selector === 'td.xW span[title]') return { title: '2026년 12월 12일 (토) 오후 8:01' };
      if (selector === '[data-time]') return { dataset: { time: String(since - day) } };
      return selector.split(/,\s*/).includes(subjectSelector) ? subject : null;
    },
    click: () => clicks.push('row'),
  };
  const document = { title: alice.email + ' - Gmail', querySelectorAll: s => s === 'tr.zE, tr.zA' ? [row] : [] };
  const inspect = () => evaluate(document, new URL('https://mail.google.com/mail/u/1/#inbox'),
    () => ({}), FixedDate, { ...args, since });
  assert.deepEqual(inspect(), { opened: false });
  row.innerText = 'Claude의 보안 링크가 도착했습니다 | 2026-12-12 20:01:59';
  const result = inspect();
  assert.deepEqual(clicks, [subjectSelector ? 'subject' : 'row'], subjectSelector);
  return result;
}

async function 모의갱신(branch, session = { emails: [alice.email, bob.email], cache: [] }, subjectSelector) {
  const AsyncFunction = (async () => {}).constructor;
  const events = [];
  const pages = {};
  let clock = now;
  class MockDate extends Date { static now() { return clock; } }
  const visits = [];
  const submissions = [];
  const inboxSince = [];
  const messageTimes = [];
  const expired = ['expired', 'pwd', 'totp'].includes(branch);
  let checks = 0;
  const retry = ['initial', 'after', 'repeat'].includes(branch);
  let phase = branch === 'initial' ? 'reauth' : retry ? 'verified' : 'switch';
  let attempts = 0;
  let polls = 0;
  let index = 0;
  const mailViews = [];
  let view = '';
  const page = label => ({
    label,
    async goto(url, options) {
      events.push([label, 'goto', url, options]);
      if (branch === 'legacyGoto' && arguments.length > 1) throw new TypeError('goto expects one argument');
      if (branch === 'gotoFailure') throw new Error('connection refused');
      if (branch === 'gotoTypeError') throw new TypeError('fetch failed');
      if (label === 'p4') {
        index = Number(url.match(/\/u\/(\d+)/)[1]);
        visits.push(index);
        mailViews.push(url);
        view = url;
      }
      if (label === 'p4' && ['gmailTimeout', 'legacyGoto'].includes(branch)) {
        throw new Error('PageNavigationTimeoutError: page.goto timed out after 15000ms waiting for load; ' +
          'navigation committed at "' + url + '" with document.readyState="interactive"');
      }
    },
    async cdp(method, params) {
      if (method !== 'Page.navigate') return events.push([label, method]);
      events.push([label, method, params.url]);
      if (branch === 'gmailTimeout') throw new Error('unsupported');
      index = Number(params.url.match(/\/u\/(\d+)/)[1]);
      visits.push(index);
      view = params.url;
    },
    async close() { events.push([label, 'close']); },
    async click(selector) {
      events.push([label, selector]);
      phase = branch === 'repeat' || (['after', 'consumed', 'consumedTabbed'].includes(branch) && !attempts) ? 'reauth' : 'success';
    },
    async evaluate(fn, args) {
      const { action } = args;
      events.push([label, action]);
      if (branch === 'captcha') return { manual: 'captcha' };
      if (action === 'inspect') {
        if (phase === 'reauth') return { reauth: true };
        if (phase === 'switch') return { authorize: true, matched: false };
        if (phase === 'success') return { success: true };
        if (phase === 'verified' || label === 'p5') return { ready: true, matched: true, authorize: true,
          approveLabel: retry ? 'Authorize' : '승인' };
        if (branch === 'leftLogin' && submissions.length) return { login: false };
        if (branch === 'noForm' && submissions.length) return { login: true, form: false, sent: false };
        if (branch === 'lateSent' && submissions.length) return { login: true, form: true, sent: clock - submissions[0] >= 11900 };
        const sent = branch !== 'notSent' && submissions.length >= (branch === 'resend' ? 2 : 1) &&
          (!['sentBeforeEmail', 'sentBeforeContinue'].includes(branch) || phase === 'sent');
        return { login: true, form: true, other: phase === 'other', sent };
      }
      if (action === 'logout') phase = 'other';
      if (action === 'reauth') { attempts++; phase = 'login'; }
      if (action === 'other') phase = 'login';
      if (submissions.length && ((branch === 'sentBeforeEmail' && action === 'email') ||
          (branch === 'sentBeforeContinue' && action === 'continue'))) phase = 'sent';
      if (phase === 'sent' && ['email', 'continue'].includes(action)) {
        const document = { body: { innerText: '이메일 확인' }, querySelectorAll: () => [] };
        return new Function('document', 'location', 'args', 'return (' + fn.toString() + ')(args)')(
          document, new URL('https://claude.ai/login'), args);
      }
      if (action === 'continue') submissions.push(clock);
      if (action === 'mailbox') {
        if (index === 1 && (expired || (branch === 'loading' && ++checks < 6))) {
          const route = branch === 'expired' ? 'confirmidentifier' : 'challenge/' + branch;
          const url = expired ? 'https://accounts.google.com/v3/signin/' + route : 'https://mail.google.com/mail/u/1/#inbox';
          const password = { getBoundingClientRect: () => ({ width: 200, height: 30 }) };
          const document = { title: 'Gmail',
            querySelectorAll: s => branch === 'pwd' && s === 'input[type="password"]' ? [password] : [],
            querySelector: () => ({ getAttribute: () => bob.email }) };
          return new Function('document', 'location', 'getComputedStyle', 'args', 'return (' + fn.toString() + ')(args)')(
            document, new URL(url), () => ({}), args);
        }
        if (branch === 'stalled' && index === 1) return { title: 'Gmail', idx: '1' };
        if (branch === 'end' && index === 3) return { idx: '0', mailbox: bob.email };
        const target = expired || branch === 'stalled' ? 2 : ['gmail', 'end'].includes(branch) ? -1 : 1;
        return { idx: String(index), mailbox: index === target ? alice.email : bob.email };
      }
      if (action === 'inbox') {
        inboxSince.push(args.since);
        if (retry && ++polls <= 3) return { opened: false };
        const searches = mailViews.filter(url => url.includes('#search/')).length;
        const onSearch = view.includes('#search/');
        if (branch === 'noMail' || (branch === 'tabbed' && !onSearch) ||
            (branch === 'lateTabbed' && !(onSearch && searches === 2)) ||
            (['noticeFirst', 'spoofedSearch'].includes(branch) && !searches)) return { opened: false };
        return 모의받은편지함(fn, args, branch !== 'consumed' || inboxSince.length !== 2, subjectSelector);
      }
      if (action === 'message') {
        messageTimes.push(clock);
        if (branch === 'messageRetry' && inboxSince.length === 1) return {};
        if (branch === 'badLink') return { sender: 'login@anthropic.com', links: ['https://example.org/magic-link'] };
      }
      if (action === 'message' && view.includes('#search/') && ['noticeFirst', 'spoofedSearch'].includes(branch)) {
        return { sender: branch === 'noticeFirst' ? 'no-reply@mail.anthropic.com' : bob.email, links: ['https://support.claude.com/articles/1'] };
      }
      if (branch === 'consumedTabbed' && action === 'message') {
        // 첫 메일은 받은편지함에 읽은 채 남고, 재로그인 뒤 둘째 메일은 업데이트 탭으로 가서 검색에만 보인다.
        return { sender: 'login@anthropic.com', links: ['https://claude.ai/magic-link?' + (view.includes('#search/') ? 'second' : 'first')] };
      }
      if (branch === 'consumed' && action === 'message') {
        const id = inboxSince.length <= 2 ? 'first' : 'second';
        return { sender: 'login@anthropic.com', links: ['https://claude.ai/magic-link?' + id] };
      }
      if (action === 'message') return { sender: branch === 'untrusted' ? bob.email : 'login@anthropic.com',
        links: ['https://claude.ai/magic-link?old', 'https://claude.com/magic-link?new'] };
      if (action === 'magic') return ['code', 'consumed', 'consumedTabbed'].includes(branch) ? { code: '123456' } : { authorize: true };
      if (action === 'verify') phase = 'verified';
      return { done: true };
    },
  });
  pages.p1 = page('p1');
  const task = {
    page: label => pages[label],
    tabs: async () => Object.keys(pages).map(label => ({ label, targetId: label })),
    cdp: async (method, { targetId }) => events.push([targetId, method]),
    newPage: async () => {
      const label = pages.p4 ? 'p5' : 'p4';
      pages[label] = page(label);
      if (branch === 'legacyGoto' && label === 'p4') delete pages[label].cdp;
      return pages[label];
    },
  };
  const script = ego원고({ ...session, email: alice.email, oauthUrl: 'https://claude.ai/oauth/authorize' });
  const run = new AsyncFunction('profiles', 'listTaskSpaces', 'taskSpace', 'setTimeout', 'console', 'Date', script);
  const name = 'claude-login-renew';
  const spaces = [{ name, id: 1, ownership: 'user', profileId: 'dummy' }];
  if (branch === 'reuse' || branch === 'replace') {
    spaces.push({ name, id: 2, ownership: 'agent', profileId: branch === 'reuse' ? 'dummy' : 'old' });
  }
  const calls = [];
  let output;
  await run(async () => [{ name: '유호', id: 'dummy' }], async () => spaces, async (...args) => {
    calls.push(args);
    if (args[0] === 2 && branch === 'replace') return { finish: async opts => calls.push(['finish', opts]) };
    return task;
  }, (fn, ms) => { events.push(['timer', 'sleep', ms]); clock += ms; fn(); }, { log: s => { output = s; } }, MockDate);
  const create = [name, { profileId: 'dummy' }];
  assert.deepEqual(calls, branch === 'reuse' ? [[2]] :
    branch === 'replace' ? [[2], ['finish', { keep: [] }], create] : [create]);
  assert.doesNotMatch(output, /@|123456|magic-link/);
  return { ...JSON.parse(output.slice(6)), events, pages, attempts, polls, retry, visits, submissions, inboxSince, messageTimes, mailViews, checks, clock };
}

const 최근발신자검색 = 'https://mail.google.com/mail/u/1/#search/from%3Aanthropic.com+newer_than%3A1d';

test('Gmail 받은편지함에 제목 셀이 있으면 행 대신 제목 셀만 클릭한다', async () => {
  for (const selector of ['.bog', '.y6', 'td.a4W']) {
    const { result } = await 모의갱신('redirect', undefined, selector);
    assert.equal(result.status, 'ok', selector);
  }
});

test('Gmail 본문이 8초 동안 열리지 않으면 다음 받은편지함 조회에서 다시 클릭한다', async () => {
  const { result, submissions, inboxSince, messageTimes } = await 모의갱신('messageRetry');
  assert.equal(result.status, 'ok');
  assert.equal(submissions.length, 1);
  assert.deepEqual(inboxSince, [submissions[0], submissions[0]]);
  assert.equal(messageTimes.at(-2) - messageTimes[0], 8000);
});

test('Gmail 본문에서 신뢰할 수 없는 발신자나 링크를 확인하면 재시도 없이 차단한다', async () => {
  for (const branch of ['untrusted', 'badLink']) {
    const { result, inboxSince, messageTimes, pages } = await 모의갱신(branch);
    assert.deepEqual(result, { status: 'needs_manual', reason: 'untrusted_link' });
    assert.equal(inboxSince.length, 1);
    assert.equal(messageTimes.length, 1);
    assert.ok(!pages.p5);
  }
});

for (const branch of ['code', 'redirect', 'captcha', 'gmail', 'untrusted', 'initial', 'after', 'repeat',
  'reuse', 'replace', 'gmailTimeout', 'legacyGoto', 'gotoFailure', 'gotoTypeError']) {
  test(`모의 탭에서 클로드 로그인 갱신 (${branch})`, async () => {
    const { result, cache, events, pages, attempts, polls, retry, visits } = await 모의갱신(branch);
    const clicks = events.filter(([, action]) => action.startsWith('loc='));
    const moves = events.filter(([, action]) => action === 'goto');
    if (branch === 'gotoFailure' || branch === 'gotoTypeError') {
      assert.deepEqual(result, { status: 'error', reason: 'browser_failed' });
      assert.equal(moves.length, 1);
      return;
    }
    if (branch === 'legacyGoto') {
      assert.deepEqual(moves.map(([label, , , opts]) => [label, !!opts]),
        ['p1', 'p4', 'p4', 'p5'].flatMap(label => [[label, true], [label, false]]));
    } else {
      for (const move of moves) assert.deepEqual(move[3], { waitUntil: 'domcontentloaded', timeout: 25000 });
    }
    if (branch === 'gmailTimeout') {
      assert.deepEqual(moves.map(m => m[0]), ['p1', 'p4', 'p4', 'p5']);
      for (const move of moves.filter(([label]) => label === 'p4')) {
        const i = events.indexOf(move);
        assert.deepEqual(events.slice(i + 1, i + 3), [['timer', 'sleep', 1200], ['p4', 'mailbox']]);
      }
      assert.ok(events.some(([label, action]) => label === 'p4' && action === 'message'));
    }
    if (['captcha', 'gmail', 'untrusted'].includes(branch)) {
      if (branch === 'gmail') assert.deepEqual(visits, Array.from({ length: 12 }, (_, i) => i));
      assert.equal(result.status, 'needs_manual');
      assert.equal(result.reason, { captcha: 'captcha', gmail: 'gmail_not_logged_in', untrusted: 'untrusted_link' }[branch]);
      assert.equal(clicks.length, 0);
      assert.ok(!pages.p5);
      return;
    }
    if (retry) {
      assert.equal(attempts, 1);
      assert.equal(polls, 4);
      assert.equal(events.filter(([l, a, url]) => l === 'p4' && ['goto', 'Page.navigate'].includes(a) &&
        url === 'https://mail.google.com/mail/u/1/#inbox').length, 1);
      assert.equal(events.filter(([l, a, url]) => l === 'p4' && a === 'goto' && url === 최근발신자검색).length, 1);
      assert.deepEqual(events.filter(([, a]) => ['reauth', 'email', 'continue'].includes(a)).map(e => e[1]),
        ['reauth', 'email', 'continue']);
      assert.equal(clicks.length, branch === 'initial' ? 1 : 2);
      assert.ok(clicks.every(([, a]) => a === 'loc=role:button[name="Authorize"]'));
      assert.deepEqual(result, branch === 'repeat' ? { status: 'needs_manual', reason: 'reauth_required' } : { status: 'ok' });
      return;
    }
    assert.equal(result.status, 'ok', JSON.stringify(result));
    assert.deepEqual(cache, [1, 0]);
    assert.equal(moves.filter(([l]) => l === 'p1').length, branch === 'legacyGoto' ? 2 : 1);
    assert.equal(events.find(([l, a]) => l === 'p5' && a === 'goto')[2], 'https://claude.com/magic-link?new');
    const approved = branch === 'code' ? 'p1' : 'p5';
    assert.deepEqual(clicks, [[approved, 'loc=role:button[name="승인"]']]);
    const i = events.indexOf(clicks[0]);
    assert.deepEqual(events.slice(i - 4, i), ['Target.activateTarget', 'Page.setWebLifecycleState',
      'Page.bringToFront', 'inspect'].map(action => [approved, action]));
    assert.deepEqual(events.filter(([, a]) => ['logout', 'other', 'email', 'continue', 'enter', 'code', 'verify'].includes(a)).map(e => e[1]),
      ['logout', 'other', 'email', 'continue', ...(branch === 'code' ? ['enter', 'code', 'verify'] : [])]);
  });
}

test('보안 메일이 업데이트 탭으로 나뉘어 받은편지함에 없으면 같은 메일함의 최근 하루 발신자 검색에서 찾는다', async () => {
  const { result, mailViews, inboxSince, submissions } = await 모의갱신('tabbed');
  assert.deepEqual(result, { status: 'ok' });
  assert.deepEqual(mailViews, [최근발신자검색]);
  assert.equal(inboxSince.length, 4);
  assert.ok(inboxSince.every(since => since === submissions[0]));
});

test('메일이 늦게 오면 받은편지함과 검색을 번갈아 다시 열어 새 결과를 본다', async () => {
  const { result, mailViews } = await 모의갱신('lateTabbed');
  assert.deepEqual(result, { status: 'ok' });
  assert.deepEqual(mailViews, [최근발신자검색, 'https://mail.google.com/mail/u/1/#inbox', 최근발신자검색]);
});

test('이미 쓴 메일이 받은편지함에 남아 있어도 검색으로 넘어가 두 번째 링크를 찾는다', async () => {
  const { result, mailViews, events } = await 모의갱신('consumedTabbed');
  assert.deepEqual(result, { status: 'ok' });
  assert.deepEqual(mailViews, [최근발신자검색]);
  assert.deepEqual(events.filter(([, a, url]) => a === 'goto' && /magic-link/.test(url)).map(e => e[2]),
    ['https://claude.ai/magic-link?first', 'https://claude.ai/magic-link?second']);
});

test('검색에서 Anthropic 안내 메일이 먼저 열려도 지나가고, 뒤에 온 로그인 메일로 갱신한다', async () => {
  const { result, mailViews } = await 모의갱신('noticeFirst');
  assert.deepEqual(result, { status: 'ok' });
  assert.deepEqual(mailViews, [최근발신자검색, 'https://mail.google.com/mail/u/1/#inbox']);
});

test('검색 결과라도 발신자가 Anthropic이 아니면 바로 막는다', async () => {
  const { result, pages } = await 모의갱신('spoofedSearch');
  assert.deepEqual(result, { status: 'needs_manual', reason: 'untrusted_link' });
  assert.ok(!pages.p5);
});

test('메일이 끝내 오지 않으면 45초 안팎에서 메일 대기로 끝내고 다른 탭을 열지 않는다', async () => {
  const { result, mailViews, clock, submissions, pages } = await 모의갱신('noMail');
  assert.deepEqual(result, { status: 'needs_manual', reason: 'mail_timeout' });
  assert.ok(clock - submissions[0] < 60_000);
  assert.ok(mailViews.length >= 4);
  assert.ok(mailViews.every((url, i) => url === (i % 2 ? 'https://mail.google.com/mail/u/1/#inbox' : 최근발신자검색)));
  assert.ok(!pages.p5);
});

test('Gmail 1번의 본인인증 화면을 건너뛰어 2번에서 갱신한다', async () => {
  const { result, visits, events, cache } = await 모의갱신('expired');
  assert.deepEqual(result, { status: 'ok' });
  assert.deepEqual(visits, [0, 1, 2]);
  assert.deepEqual(cache, [2, 0]);
  const moves = events.filter(([label, action]) => label === 'p4' && action === 'Page.navigate');
  assert.equal(moves.length, 3);
  for (const move of moves) assert.deepEqual(events[events.indexOf(move) + 1], ['timer', 'sleep', 2500]);
});

test('1번이 Google 비밀번호나 2단계 인증 화면으로 이동해도 2번의 대상 메일함을 찾는다', async () => {
  for (const branch of ['pwd', 'totp']) {
    const { result, visits, cache } = await 모의갱신(branch);
    assert.deepEqual(result, { status: 'ok' });
    assert.deepEqual(visits, [0, 1, 2]);
    assert.deepEqual(cache, [2, 0]);
  }
});

test('재로그인 중 이미 읽은 1차 메일만 보이면 목록으로 돌아가 2차 링크를 기다린다', async () => {
  const { result, events, submissions, inboxSince, attempts } = await 모의갱신('consumed');
  assert.deepEqual(result, { status: 'ok' });
  assert.equal(attempts, 1);
  assert.equal(submissions.length, 2);
  assert.deepEqual(inboxSince, [submissions[0], submissions[1], submissions[1]]);
  assert.deepEqual(events.filter(([l, a]) => l === 'p5' && a === 'goto').map(e => e[2]),
    ['https://claude.ai/magic-link?first', 'https://claude.ai/magic-link?second']);
  assert.deepEqual(events.filter(([l, a]) => l === 'p4' && ['message', 'goto'].includes(a)).map(e => e[1]),
    ['message', 'message', 'goto', 'message']);
});

test('Gmail 3번에서 0번으로 돌아오면 순차 탐색을 마친다', async () => {
  const { result, visits } = await 모의갱신('end');
  assert.deepEqual(visits, [0, 1, 2, 3]);
  assert.deepEqual(result, { status: 'needs_manual', reason: 'gmail_not_logged_in' });
});

test('캐시 번호에서 0번으로 돌아오거나 다른 계정이 열리면 0번부터 다시 찾는다', async () => {
  for (const idx of [3, 2]) {
    const { result, visits, cache } = await 모의갱신('end', { emails: [alice.email], cache: [idx] });
    assert.deepEqual(visits, [idx, 0, 1, 2, 3]);
    assert.deepEqual(cache, [null]);
    assert.equal(result.reason, 'gmail_not_logged_in');
  }
});

test('Gmail 로딩이 늦으면 기다리고 8초 동안 끝나지 않으면 다음 번호를 찾는다', async () => {
  const loaded = await 모의갱신('loading');
  assert.equal(loaded.checks, 6);
  assert.deepEqual(loaded.visits, [0, 1]);
  assert.equal(loaded.result.status, 'ok');
  const stalled = await 모의갱신('stalled');
  assert.deepEqual(stalled.visits, [0, 1, 2]);
  assert.equal(stalled.events.filter(([, action, ms]) => action === 'sleep' && ms === 500).length, 16);
  assert.equal(stalled.result.status, 'ok');
});

test('첫 발송이 누락되면 12초 뒤 이메일을 다시 입력하고 발송 확인 뒤 Gmail을 연다', async () => {
  const { result, events, submissions, inboxSince } = await 모의갱신('resend');
  assert.equal(result.status, 'ok');
  assert.equal(submissions[1] - submissions[0], 12000);
  assert.deepEqual(inboxSince, [submissions[1]]);
  assert.deepEqual(events.map(e => e[1]).filter(a => ['email', 'continue', 'mailbox'].includes(a)),
    ['email', 'continue', 'email', 'continue', 'mailbox', 'mailbox']);
});

test('12초 직전에 발송 확인 화면이 열리면 재발송하지 않는다', async () => {
  const { result, submissions } = await 모의갱신('lateSent');
  assert.equal(result.status, 'ok');
  assert.equal(submissions.length, 1);
});

test('재입력이나 계속 버튼 클릭 직전에 이메일 확인 화면으로 바뀌면 재발송 없이 통과한다', async () => {
  for (const branch of ['sentBeforeEmail', 'sentBeforeContinue']) {
    const { result, submissions, events, inboxSince } = await 모의갱신(branch);
    assert.deepEqual(result, { status: 'ok' });
    assert.equal(submissions.length, 1);
    assert.deepEqual(inboxSince, [submissions[0]]);
    const actions = events.map(e => e[1]).filter(a => ['email', 'continue'].includes(a));
    assert.deepEqual(actions, branch === 'sentBeforeEmail' ? ['email', 'continue', 'email'] :
      ['email', 'continue', 'email', 'continue']);
  }
});

test('재시도 후 8초가 지나거나 로그인 양식이 사라지면 Gmail을 열지 않는다', async () => {
  for (const branch of ['notSent', 'leftLogin', 'noForm']) {
    const { result, pages, submissions, clock } = await 모의갱신(branch);
    assert.equal(submissions.length, branch === 'notSent' ? 2 : 1);
    assert.equal(clock - submissions[0], branch === 'notSent' ? 20000 : 12000);
    assert.deepEqual(result, { status: 'needs_manual', reason: 'form_unavailable' });
    assert.ok(!pages.p4);
  }
});

test('Gmail 번호는 주소 해시로만 보관하며 다음 회차에는 0번을 거치지 않는다', async t => {
  const { dir, deps, run } = fixture(t, [alice]);
  const file = path.join(dir, 'gmail-index.json');
  fs.mkdirSync(dir);
  fs.writeFileSync(file, '{broken');
  const visits = [];
  let branch = 'expired';
  let verified = false;
  deps.statusImpl = () => {
    const result = auth(verified ? 29 : 5);
    verified = false;
    return result;
  };
  deps.renewImpl = async ({ session }) => {
    const reply = await 모의갱신(branch, session);
    verified = reply.result.status === 'ok';
    visits.push(reply.visits);
    session.cache = reply.cache;
    return reply.result;
  };
  assert.equal((await run()).renewed, 1);
  const key = createHash('sha256').update(alice.email).digest('hex');
  assert.deepEqual(read(file), { [key]: 2 });
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /alice|@/);
  assert.equal((await run()).renewed, 1);
  assert.deepEqual(visits, [[0, 1, 2], [2]]);
  branch = 'redirect';
  assert.equal((await run()).renewed, 1);
  assert.deepEqual(visits[2], [2, 0, 1]);
  assert.deepEqual(read(file), { [key]: 1 });
});

test('로그인 화면에서만 한국어와 영어 발송 확인 문구를 인식한다', () => {
  const render = new Function('document', 'location', 'return (' + 화면.toString() + ')({ action: "inspect" })');
  const inspect = (innerText, route = '/login') => render({ body: { innerText }, querySelectorAll: () => [] },
    new URL('https://claude.ai' + route));
  for (const text of ['이메일 확인', '이메일 주소 확인', '인증 코드 입력', 'Check your email',
    'Enter verification code', 'Sent to your email']) {
    assert.equal(inspect(text).sent, true);
    assert.equal(inspect(text, '/oauth/authorize').sent, false);
  }
  assert.equal(inspect('이메일로 계속하기').sent, false);
});

function 코드화면(title, label, route = '/login', hasContinue = true) {
  const render = new Function('document', 'location', 'getComputedStyle', 'HTMLInputElement', 'args',
    'return (' + 화면.toString() + ')(args)');
  const getBoundingClientRect = () => ({ width: 100, height: 40 });
  class Input {
    type = 'text';
    events = [];
    set value(value) { this.code = value; }
    dispatchEvent(event) { this.events.push(event.type); }
  }
  const input = Object.assign(new Input(), { id: 'code', dataset: { testid: 'code' }, autocomplete: 'one-time-code', getBoundingClientRect });
  const button = { innerText: label, clicks: 0, click() { this.clicks++; }, getAttribute: () => null, getBoundingClientRect };
  const elements = {
    'input[autocomplete="one-time-code"],input[name*="otp" i]': [input],
    'input#code,input[data-testid="code"]': [input],
    'button,a,[role=button]': [button],
    '[data-testid="continue"]': hasContinue ? [button] : [],
  };
  const document = { body: { innerText: title + '\n' + label }, querySelectorAll: s => elements[s] || [] };
  const act = action => render(document, new URL('https://claude.ai' + route), () => ({}), Input, { action, code: '012345' });
  return { act, input, button };
}

test('이메일 코드 칸이 이미 열렸으면 바로 입력하고 확인 버튼만 한 번 누른다', () => {
  for (const [title, label, hasContinue] of [
    ['이메일 확인', '이메일 주소 확인', true],
    ['Check your email', 'Verify email address', true],
    ['Check your email', 'Verify email address', false],
    ['Enter verification code', 'Verify email', false],
    ['Enter code', 'Verify', false],
    ['인증 코드 입력', 'Continue', false],
    ['이메일 확인', '다음', true],
  ]) {
    const { act, input, button } = 코드화면(title, label, '/login', hasContinue);
    assert.deepEqual(act('enter'), { done: true }, title);
    assert.deepEqual(act('code'), { done: true }, title);
    assert.equal(input.code, '012345');
    assert.deepEqual(input.events, ['input', 'change']);
    assert.equal(button.clicks, 0);
    assert.deepEqual(act('verify'), { done: true }, label);
    assert.equal(button.clicks, 1);
  }
});

test('이메일 코드 문구가 있어도 2단계 인증 안내나 로그인 밖의 일회용 코드 칸에서는 멈춘다', () => {
  for (const [title, route] of [
    ['이메일 확인 2단계 인증', '/login'],
    ['Enter code from your authenticator app', '/login/'],
    ['Check your email', '/oauth/authorize'],
  ]) {
    const { act, input, button } = 코드화면(title, 'Continue', route);
    for (const action of ['enter', 'code', 'verify']) assert.deepEqual(act(action), { manual: 'two_factor' });
    assert.equal(input.code, undefined);
    assert.equal(button.clicks, 0);
  }
});

test('화면에서 대상 이메일 전체와 버튼 상태를 함께 확인하고 보안 입력이 보이면 동작을 중단한다', () => {
  const render = new Function('document', 'location', 'window', 'getComputedStyle', 'args', 'return (' + 화면.toString() + ')(args)');
  let busy = false;
  let clicked = 0;
  const button = { innerText: '승인', getAttribute: key => key === 'aria-busy' ? String(busy) : null,
    click: () => clicked++, getBoundingClientRect: () => ({ width: 100, height: 60, y: 0 }) };
  const elements = { 'button,a,[role=button]': [button] };
  const document = { body: { innerText: 'x' + alice.email }, querySelectorAll: s => elements[s] || [] };
  const inspect = (action = 'approve') => render(document, new URL('https://claude.ai/oauth/authorize'), { innerHeight: 300 },
    () => ({}), { action, email: alice.email });
  assert.equal(inspect().done, false);
  document.body.innerText = alice.email;
  busy = true;
  assert.equal(inspect().done, false);
  busy = false;
  elements.iframe = [{ ...button, src: 'https://example.com/turnstile' }];
  assert.equal(inspect().manual, 'captcha');
  elements.iframe = [];
  elements['input[type="password"]'] = [button];
  assert.equal(inspect().manual, 'password');
  elements['input[type="password"]'] = [];
  document.body.innerText += ' 2단계 인증';
  assert.equal(inspect().manual, 'two_factor');
  assert.equal(clicked, 0);
  document.body.innerText = alice.email;
  assert.equal(inspect().done, true);
  assert.equal(clicked, 1);
  button.innerText = 'Authorize';
  assert.equal(inspect().done, true);
  for (const label of ['다시 로그인', 'Sign in again', 'Log in again']) {
    button.innerText = label;
    const before = clicked;
    assert.deepEqual(inspect('inspect'), { reauth: true });
    assert.equal(clicked, before);
    assert.equal(inspect('reauth').done, true);
    assert.equal(clicked, before + 1);
  }
});

test('폴더가 잘못된 한 줄은 CLI를 호출하지 않고 다른 계정의 갱신을 계속한다', async t => {
  const { run, calls, board } = fixture(t, [{ ...alice, folder: '../bad' }, bob]);
  const result = await run();
  assert.equal(result.status, 'partial');
  assert.equal(result.accounts.alice.reason, 'invalid_account');
  assert.equal(result.accounts.alice.folder, null);
  assert.deepEqual(calls.renew, [bob.folder]);
  assert.equal(calls.auth, 2);
  assert.equal(read(board).rows[1].state, 'ok');
});

test('특정 계정만 재시도할 때 나머지 계정의 수동 확인 기록을 보존한다', async t => {
  const { run, deps, state } = fixture(t);
  const renew = deps.renewImpl;
  deps.renewImpl = async () => ({ status: 'needs_manual', reason: 'gmail_not_logged_in' });
  assert.equal((await run()).status, 'needs_manual');
  assert.equal(read(state).consecutiveFailures, 0);
  assert.equal(read(state).lastSuccessAt, date(0));
  deps.renewImpl = renew;
  deps.nowImpl = () => now + day;
  assert.equal((await run(['--계정', 'sub-bob'])).renewed, 1);
  assert.deepEqual(read(state).needsManualAliases, ['alice']);
  assert.equal(read(state).accounts.alice.reason, 'gmail_not_logged_in');
  assert.equal(read(state).status, 'partial');
  assert.equal(read(state).consecutiveFailures, 0);
  assert.equal(read(state).lastSuccessAt, date(1));
});

test('부분 재시도는 다른 오류가 남으면 실패 횟수를 유지하고 마지막 오류를 해소해야 성공 시각을 바꾼다', async t => {
  const { run, deps, state, dir } = fixture(t);
  fs.mkdirSync(dir);
  write(state, { status: 'error', consecutiveFailures: 2, lastSuccessAt: date(-7),
    accounts: { alice: { status: 'error' }, bob: { status: 'error' } } });
  const check = (status, failures, success) => {
    const saved = read(state);
    assert.equal(saved.status, status);
    assert.equal(saved.consecutiveFailures, failures);
    assert.equal(saved.lastSuccessAt, success);
    assert.deepEqual(saved.needsManualAliases, []);
  };
  await run(['--계정', 'bob']);
  check('partial', 2, date(-7));
  assert.equal(read(state).accounts.alice.status, 'error');
  const renew = deps.renewImpl;
  deps.renewImpl = async () => ({ status: 'error', reason: 'login_failed' });
  await run(['--계정', 'alice']);
  check('partial', 3, date(-7));
  deps.renewImpl = renew;
  await run(['--계정', 'alice']);
  check('ok', 0, date(0));
});

test('계정 밖의 시스템 오류는 실패로 세며 부분 재시도에 남은 오류는 최소 한 번으로 기록한다', () => {
  const old = { lastSuccessAt: date(-2), consecutiveFailures: 0, accounts: { alice: { status: 'error' } } };
  const result = { status: 'ok', accounts: { bob: { status: 'ok' } } };
  const merged = 상태갱신계산(old, result, now, true);
  assert.equal(merged.status, 'partial');
  assert.equal(merged.consecutiveFailures, 1);
  assert.equal(merged.lastSuccessAt, date(-2));
  const failed = 상태갱신계산(merged, { ...result, status: 'partial', reason: 'cleanup_failed' }, now);
  assert.equal(failed.consecutiveFailures, 2);
  assert.equal(failed.lastSuccessAt, date(-2));
});

test('끊은 계정은 결제 정보가 낡았어도 쉬고, 끊은 날 뒤에 새로 적힌 구독 정보가 있으면 돌아온다', t => {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-rest-'));
  t.after(() => fs.rmSync(자리, { recursive: true, force: true }));
  const 때 = 글 => Date.parse(글 + '+09:00');
  const 적기 = (종류, 적힌때) => fs.writeFileSync(path.join(자리, '.claude.json'), JSON.stringify({ oauthAccount: { billingType: 종류, profileFetchedAt: 적힌때 } }));
  const 쉬나 = (이름, now) => 구독쉬나(자리, `${이름}@example.com`, { now, 표: { gone: '2026-12-22' } });
  const 뒤 = 때('2027-01-10T04:20:00');
  assert.equal(쉬나('gone', 뒤), true, '정보가 없으면 표를 따른다');
  적기('stripe_subscription', 때('2026-12-19T09:00:00'));
  assert.equal(쉬나('GONE', 뒤), true, '끊기 전에 적힌 구독 중은 믿지 않는다');
  적기('stripe_subscription', 때('2026-12-22T23:59:00'));
  assert.equal(쉬나('gone', 뒤), true, '끊은 날에 적힌 것도 믿지 않는다');
  적기('stripe_subscription', 때('2027-02-01T00:00:00'));
  assert.equal(쉬나('gone', 뒤), true, '앞날로 적힌 것은 믿지 않는다');
  적기('stripe_subscription', 때('2027-01-09T00:00:00'));
  assert.equal(쉬나('gone', 뒤), false, '다시 구독하면 돌아온다');
  assert.equal(쉬나('other', 뒤), false);
  assert.equal(쉬나('toString', 뒤), false);
  적기('none', 뒤 - 3600e3);
  assert.equal(쉬나('other', 뒤), true, '표에 없어도 구독이 끝났으면 쉰다');
  // 폴더에 다른 계정의 정보가 남아 있으면 끝났다고도, 돌아왔다고도 보지 않는다
  const 남의것 = (종류, 적힌때) => fs.writeFileSync(path.join(자리, '.claude.json'),
    JSON.stringify({ oauthAccount: { emailAddress: 'old@example.com', billingType: 종류, profileFetchedAt: 적힌때 } }));
  남의것('none', 뒤 - 3600e3);
  assert.equal(쉬나('other', 뒤), false);
  남의것('stripe_subscription', 뒤 - 3600e3);
  assert.equal(쉬나('gone', 뒤), true);
  assert.equal(구독쉬나(null, 'gone@example.com', { now: 뒤, 표: { gone: '2026-12-22' } }), false);
});
