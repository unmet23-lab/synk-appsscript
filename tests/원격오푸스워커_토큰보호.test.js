'use strict';
const test = require('node:test');
const os = require('node:os');
const 인증 = require('../desktop/src/claude-auth-lock.cjs');
const { assert, fs, path, 원격, 오푸스, 무대, 해시, 방, 쓰기, 끝까지, 비밀샘없음, 가짜claude, 조용히 } = require('./lib/원격오푸스워커_무대.js');

const 파일 = 계정 => path.join(계정.configDir, '.credentials.json');
const 원본 = 계정 => fs.readFileSync(파일(계정));
const 저장 = (계정, accessToken, expiresAt = Date.now() + 6 * 3600_000) => {
  쓰기(계정.configDir, '.credentials.json', JSON.stringify({ claudeAiOauth: { accessToken, refreshToken: 'ref-private', expiresAt } }, null, 2));
};
const 계정만들기 = (t, 이름 = 'aaa') => {
  const 계정 = { 이름, configDir: path.join(방(t, 'auth'), 'accounts', 이름), 사용률: 10,
    email: 이름 + '@example.com', orgName: 이름, orgId: 'org-' + 이름 };
  저장(계정, 'tok-' + 이름);
  return 계정;
};
const 전송값 = 로그인 => JSON.parse(로그인.파일들['.credentials.json']).claudeAiOauth;
const 지시들 = 판 => 판.기록().filter(x => x.prompt);
function 보낸토큰들(판) {
  const 목록 = 판.명령들.filter(c => c.input.startsWith('{".credentials.json"'))
    .map(c => 전송값({ 파일들: JSON.parse(c.input) }));
  for (const oauth of 목록) assert.equal(oauth.refreshToken, '');
  assert.ok(!판.명령들.some(c => c.input.includes('ref-')));
  assert.ok(!판.명령들.some(c => c.명령.includes('@@PULL_OK')));
  return 목록.map(x => x.accessToken);
}

test('기본 전송본은 accessToken만 쓰고 서버의 역동기화 시도는 원본을 한 바이트도 바꾸지 못한다', t => {
  const 계정 = 계정만들기(t);
  const before = 원본(계정);
  const 로그인 = 원격.로그인읽기(계정);
  assert.equal(로그인.원격갱신없음, true);
  assert.equal(로그인.보낸토큰지문, 해시('tok-aaa'));
  assert.equal(로그인.만료시각, JSON.parse(before).claudeAiOauth.expiresAt);
  assert.equal(전송값(로그인).accessToken, 'tok-aaa');
  assert.equal(전송값(로그인).refreshToken, '');
  assert.ok(!JSON.stringify(로그인).includes('ref-private'));
  const 받은 = Buffer.from(JSON.stringify({ claudeAiOauth: { accessToken: 'other', refreshToken: 'other-refresh', expiresAt: Date.now() + 90000000 } }));
  for (const v of [받은, null, Buffer.alloc(0)]) assert.equal(원격.로그인역동기화(로그인, v), '무전송생략');
  assert.deepEqual(원본(계정), before);
  const 호환 = 원격.로그인읽기(계정, { 원격갱신허용: true });
  delete 호환.원격갱신없음;
  assert.equal(원격.로그인역동기화(호환, 받은), '반영');
});

test('주간 사용률이 같을 때만 만료가 먼 후보가 앞서고 고정 계정과 소진 순위는 유지된다', t => {
  const a = 계정만들기(t), b = 계정만들기(t, 'bbb');
  저장(a, 'tok-aaa', Date.now() + 3600_000);
  assert.deepEqual(원격.만료순보조([a, b]), [b, a]);
  const 고정 = { kind: 'dir', configDir: a.configDir, subHash: 오푸스.계정지문(a) };
  assert.deepEqual(원격.만료순보조([a, b], 고정), [a, b]);
  b.세션사용률 = 100;
  assert.deepEqual(원격.만료순보조([a, b]), [a, b]);
  b.세션사용률 = 10;
  b.사용률 = 20;
  assert.deepEqual(원격.만료순보조([a, b]), [a, b]);
  const c = 계정만들기(t, 'ccc'), d = 계정만들기(t, 'ddd');
  const now = Date.now();
  저장(b, 'tok-bbb', now + 600_000);
  저장(c, 'tok-ccc', now + 700_000);
  저장(d, 'tok-ddd', now + 700_000);
  for (const x of [a, b, c, d]) Object.assign(x, { 상태: 'ok', 사용률: 50 });
  b.사용률 = null;
  const 차례 = 오푸스.계정차례({}, { 검사: [c, b, d, a] });
  assert.deepEqual(원격.만료순보조(차례), [c, b, a, d]);
  assert.deepEqual(차례, [c, b, d, a]);
  c.사용률 = null;
  assert.deepEqual(원격.만료순보조([b, c, a, d]), [b, c, a, d]);
  c.사용률 = 50;
  assert.deepEqual(원격.만료순보조([c, d, a]), [a, c, d]);
  b.사용률 = 80;
  assert.deepEqual(원격.만료순보조([b, c, d]), [b, c, d]);
  c.세션사용률 = 100;
  assert.deepEqual(원격.만료순보조([c, a]), [c, a]);
});

test('만료 판정은 실패한 요청의 인증 문맥만 보고 정상 출력이나 단독 숫자 401을 무시한다', () => {
  for (const 결과 of ['HTTP status: 401', 'API Error: 401', '401 Unauthorized', 'authentication_error',
    'access token has expired', 'OAuth token expired', 'token expired', 'invalid access token', '구독 토큰 만료', 'needs-login',
    '401 OAuth access token has been revoked.', 'Failed to authenticate: OAuth token revoked. Log in again.',
    'Failed to authenticate: OAuth token revoked. Please log in again or contact your administrator.']) {
    assert.equal(오푸스.토큰만료인가({ code: 1, 결과 }), true, 결과);
    assert.equal(오푸스.토큰만료인가({ code: 0, 결과 }), false, 결과);
  }
  for (const 막힘사유 of ['401', '401 tokens used', 'API 키로 돈다', '조직이 다르다', 'email이 처음과 다르다', 'claude.ai 구독이 아니다']) {
    assert.equal(오푸스.토큰만료인가({ code: 1, 막힘: '인증', 막힘사유 }), false);
  }
});

test('/usage가 정상 종료한 숫자 401과 실제 로그인 오류를 구분한다', async t => {
  const folder = 방(t, 'usage');
  쓰기(folder, 'usage.js', 'console.log(process.env.OUTPUT); process.exitCode = Number(process.env.RC);');
  for (const [RC, OUTPUT, reason] of [
    [0, '401 tokens used'], [0, 'not logged in', 'needs-login'], [1, '401 tokens used', 'refresh-error'],
    [1, 'HTTP 401', 'needs-login'], [1, 'API error: 401', 'needs-login'], [1, 'network error', 'refresh-error'],
  ]) {
    const env = { ...process.env, SYNK_CLAUDE_BIN: path.join(folder, 'usage.js'), RC, OUTPUT };
    assert.deepEqual(await 오푸스.사용량으로갱신(folder, { env }), reason ? { ok: false, reason } : { ok: true });
  }
});

test('사전 갱신은 만료 시각 누락과 5분 이하에서만 락 안에서 한 번 실행한다', async t => {
  const 계정 = 계정만들기(t);
  const now = Date.now();
  for (const expiresAt of [now + 300_001, now + 300_000, now - 1, null, 'invalid']) {
    저장(계정, 'tok-aaa', expiresAt);
    let 횟수 = 0;
    const 로그인 = 원격.로그인읽기(계정);
    const result = await 원격.로컬토큰사전갱신(계정, 로그인, {
      now: () => now,
      acquireAuthLock(folder, options) {
        assert.equal(options.purpose, 'remote-pre-refresh');
        assert.equal(options.waitForSessions, false);
        return 인증.acquireAuthLock(folder, options);
      },
      async 사용량으로갱신(folder, options) {
        횟수++;
        assert.equal(folder, 계정.configDir);
        assert.equal(options.timeoutMs, 오푸스.제어대기ms);
        assert.equal((await 인증.acquireActiveSession(folder, { timeoutMs: 0 })).reason, 'timeout');
        저장(계정, 'tok-aaa-new');
        return { ok: true };
      },
    });
    assert.ok(result.ok);
    assert.equal(횟수, expiresAt === now + 300_001 ? 0 : 1);
    assert.equal(전송값(result.로그인).accessToken, 횟수 ? 'tok-aaa-new' : 'tok-aaa');
    assert.equal(전송값(result.로그인).refreshToken, '');
  }
});

test('사전 갱신 busy와 timeout은 CLI를 부르지 않고 만료가 그대로이거나 needs-login이면 보내지 않는다', async t => {
  const 계정 = 계정만들기(t);
  저장(계정, 'tok-aaa', 0);
  const before = 원본(계정), 로그인 = 원격.로그인읽기(계정);
  for (const reason of ['busy', 'timeout']) {
    let calls = 0;
    const r = await 원격.로컬토큰사전갱신(계정, 로그인, {
      acquireAuthLock: () => ({ ok: false, reason }), 사용량으로갱신: () => { calls++; },
    });
    assert.deepEqual(r, { ok: false, reason });
    assert.equal(calls, 0);
    assert.deepEqual(원본(계정), before);
  }
  for (const 결과 of [{ ok: true }, { ok: false, reason: 'needs-login' }]) {
    const r = await 원격.로컬토큰사전갱신(계정, 로그인, { 사용량으로갱신: () => 결과 });
    assert.equal(r.ok, false);
    assert.equal(await 인증.withAuthLock(계정.configDir, { timeoutMs: 0 }, () => 'free'), 'free');
  }
});

test('재발급 락을 기다리는 사이 다른 프로세스가 바꾼 새 토큰은 재확인 후 즉시 재사용한다', async t => {
  const 계정 = 계정만들기(t);
  let 반복 = 0, 해제 = 0;
  const r = await 원격.로컬토큰재발급(계정, 해시('tok-aaa'), {
    acquireAuthLock: () => {
      저장(계정, 'tok-aaa-other');
      return { ok: true, release() { 해제++; } };
    },
    사용량으로갱신() { 반복++; },
  });
  assert.ok(r.ok);
  assert.equal(전송값(r.로그인).accessToken, 'tok-aaa-other');
  assert.equal(전송값(r.로그인).refreshToken, '');
  assert.deepEqual([반복, 해제], [0, 1]);
});

for (const 선행 of [true, false]) {
  test(선행 ? '원격 401 이후 로컬 선행 갱신을 락 없이 재사용해 이어간다' : '원격 401 이후 락 안에서 로컬 재발급 후 원래 폴더에서 이어간다', 끝까지, async t => {
    const 판 = 무대(t), 계정 = 판.계정들[0];
    const 횟수 = { 락: 0, 갱신: 0 };
    const 로컬 = 선행 ? { [파일(계정)]: JSON.stringify({ claudeAiOauth: {
      accessToken: 'tok-aaa-other', refreshToken: 'ref-new', expiresAt: Date.now() + 6 * 3600_000,
    } }) } : null;
    const r = await 판.돌기({ aaa: { expiredAttempts: 1, local: 로컬, noTools: 선행 } }, { 덧: {
      acquireAuthLock(folder, options) {
        횟수.락++;
        assert.equal(options.purpose, 'remote-reissue');
        assert.equal(options.waitForSessions, false);
        return 인증.acquireAuthLock(folder, options);
      },
      async 사용량으로갱신(folder, options) {
        횟수.갱신++;
        assert.equal(options.timeoutMs, 오푸스.제어대기ms);
        assert.equal((await 인증.acquireAuthLock(folder, { timeoutMs: 0 })).reason, 'timeout');
        저장(계정, 'tok-aaa-other');
        return { ok: true };
      },
    } });
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(횟수, 선행 ? { 락: 0, 갱신: 0 } : { 락: 1, 갱신: 1 });
    assert.deepEqual(보낸토큰들(판), ['tok-aaa', 'tok-aaa-other']);
    const 지시 = 지시들(판);
    assert.deepEqual(지시.map(x => x.who), ['aaa', 'aaa']);
    if (선행) assert.equal(지시[1].prompt, '원래 지시');
    else assert.ok(지시[1].prompt.startsWith(오푸스.이어하기머리말));
    assert.ok(지시[1].prompt.includes('원래 지시'));
    assert.equal(new Set(판.기록().filter(x => x.run).map(x => x.cwd)).size, 1);
    assert.deepEqual(판.로그인들(), []);
    비밀샘없음(판, r);
  });
}

test('원격 API 키 혼입과 조직 불일치는 재발급 없이 원래 사유를 남긴다', 끝까지, async t => {
  const 판 = 무대(t);
  let 횟수 = 0;
  const r = await 판.돌기({ aaa: { account: { apiKeySource: 'apiKeyHelper' } }, bbb: { account: { organization: 'other' } } },
    { 덧: { 사용량으로갱신() { 횟수++; return { ok: false, reason: 'needs-login' }; } } });
  assert.equal(r.code, 3, r.stderr);
  assert.equal(횟수, 0);
  assert.match(r.stderr, /aaa 건너뜀 .*인증\(API 키로 돈다/);
  assert.match(r.stderr, /bbb 건너뜀 .*인증\(실행 계정의 조직/);
  assert.doesNotMatch(r.stderr, /재발급|재인증/);
  assert.deepEqual(지시들(판), []);
});

for (const reason of ['토큰 지문 불변', 'busy', 'timeout', 'refresh-timeout', 'refresh-error', 'needs-login']) {
  test(`원격 401 재발급 실패(${reason})는 원본을 보존하고 다음 계정으로 넘긴다`, 끝까지, async t => {
    const 판 = 무대(t), 계정 = 판.계정들[0];
    const before = 원본(계정);
    let calls = 0;
    const 양보 = ['busy', 'timeout'].includes(reason);
    const r = await 판.돌기({ aaa: { expiredAttempts: 1 } }, { 덧: {
      acquireAuthLock: 양보 ? () => ({ ok: false, reason }) : 인증.acquireAuthLock,
      사용량으로갱신: () => { calls++; return reason === '토큰 지문 불변' ? { ok: true } : { ok: false, reason }; },
    } });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(calls, 양보 ? 0 : 1);
    assert.ok(r.stderr.includes(reason));
    const 확정 = ['토큰 지문 불변', 'needs-login'].includes(reason);
    assert.match(r.stderr, 확정 ? /인증\(로컬 재발급 중단.*재인증/ : /확인실패\(로컬 재발급 중단/);
    if (!확정) assert.doesNotMatch(r.stderr, /재인증/);
    assert.equal(오푸스.고정계정읽기(판.상태파일).alias, 확정 ? 'bbb' : 'aaa');
    assert.deepEqual(보낸토큰들(판), ['tok-aaa', 'tok-bbb']);
    assert.deepEqual(지시들(판).map(x => x.who), ['aaa', 'bbb']);
    assert.deepEqual(원본(계정), before);
    비밀샘없음(판, r);
  });
}

for (const reason of ['busy', 'timeout', 'refresh-timeout', 'refresh-error', 'needs-login']) {
  test(`사전 갱신 실패(${reason})는 확정 인증 오류일 때만 고정을 지운다`, 끝까지, async t => {
    const 판 = 무대(t), 계정 = 판.계정들[0];
    저장(계정, 'tok-aaa', 0);
    const before = 원본(계정);
    assert.ok(오푸스.고정계정저장(판.상태파일, 계정));
    const pin = 오푸스.고정계정읽기(판.상태파일);
    const 양보 = ['busy', 'timeout'].includes(reason);
    const r = await 판.돌기({}, { 덧: {
      acquireAuthLock: 양보 ? () => ({ ok: false, reason }) : 인증.acquireAuthLock,
      사용량으로갱신: () => ({ ok: false, reason }),
    } });
    assert.equal(r.code, 0, r.stderr);
    const 확정 = reason === 'needs-login';
    assert.ok(r.stderr.includes(reason), r.stderr);
    assert.match(r.stderr, 확정 ? /인증\(로컬 사전 갱신 실패.*재인증/ : /확인실패\(로컬 사전 갱신 실패/);
    if (!확정) assert.doesNotMatch(r.stderr, /재인증/);
    const 고정 = 오푸스.고정계정읽기(판.상태파일);
    if (확정) assert.equal(고정.alias, 'bbb');
    else assert.equal(고정.pinId, pin.pinId);
    assert.deepEqual(보낸토큰들(판), ['tok-bbb']);
    assert.deepEqual(원본(계정), before);
    비밀샘없음(판, r);
  });
}

test('재발급 두 번을 소진하고 다시 401이면 재인증을 안내하고 종료 3으로 끝낸다', 끝까지, async t => {
  const 판 = 무대(t);
  판.계정들.pop();
  let calls = 0;
  const r = await 판.돌기({ aaa: { expiredAttempts: 5 } }, { 덧: {
    사용량으로갱신: () => { 저장(판.계정들[0], 'tok-aaa-' + ++calls); return { ok: true }; },
  } });
  assert.equal(r.code, 3, r.stderr);
  assert.equal(calls, 2);
  assert.deepEqual(보낸토큰들(판), ['tok-aaa', 'tok-aaa-1', 'tok-aaa-2']);
  assert.match(r.stderr, /재발급 상한 2회.*재인증/);
  assert.equal(오푸스.고정계정읽기(판.상태파일), null);
  assert.deepEqual(r.로컬부름, []);
  비밀샘없음(판, r);
});

test('스팟 연결이 끊겨도 원본을 유지하고 갱신 토큰을 보내지 않는다', 끝까지, async t => {
  const 판 = 무대(t);
  const before = 원본(판.계정들[0]);
  const r = await 판.돌기({ aaa: { die: 255 } }, { 인자: [] });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(보낸토큰들(판), ['tok-aaa']);
  assert.deepEqual(원본(판.계정들[0]), before);
  비밀샘없음(판, r);
});

test('로컬 워커는 만료 임박 시 한 번만 갱신해 격리하고 --resume, --continue, -c는 원본을 배타 등록한다', async t => {
  const 계정 = 계정만들기(t);
  const root = 방(t, 'fake-cli');
  const dbPath = 인증.defaultDbPath(계정.configDir);
  const log = path.join(root, 'calls.jsonl');
  const cli = path.join(root, 'cli.js');
  쓰기(root, 'cli.js', `
    const db = new (require('node:sqlite').DatabaseSync)(process.env.TEST_DB);
    const count = t => db.prepare('SELECT count(*) AS n FROM ' + t).get().n;
    const dir = process.env.CLAUDE_CONFIG_DIR;
    const f = require('node:path').join(dir, '.credentials.json');
    const j = JSON.parse(require('node:fs').readFileSync(f, 'utf8'));
    const usage = process.argv[2] === '-p' && process.argv[3] === '/usage';
    require('node:fs').appendFileSync(process.env.CALLS, JSON.stringify({
      dir, usage, refresh: !!j.claudeAiOauth.refreshToken, locks: count('auth_locks'), sessions: count('active_sessions'),
      exclusive: db.prepare('SELECT exclusive FROM active_sessions').get()?.exclusive,
    }) + '\\n');
    db.close();
    if (usage) {
      j.claudeAiOauth.accessToken = 'tok-aaa-new';
      j.claudeAiOauth.expiresAt = Date.now() + 3600000;
      require('node:fs').writeFileSync(f, JSON.stringify(j));
      process.exit(0);
    }
    ${가짜claude}`);
  저장(계정, 'tok-aaa', 1);
  const env = { ...process.env, SYNK_CLAUDE_BIN: cli, TEST_DB: dbPath, CALLS: log, FAKE_LOG: path.join(root, 'fake.jsonl') };
  const 실행 = 넘길 => 조용히(() => 오푸스.한번돌리기({ 계정, 옵션: { model: 'm', 넘길, 작업폴더: root }, env, 지시문: 'test' }));
  const a = await 실행([]);
  assert.equal(a.code.code, 0, a.stderr + a.code.남은글);
  const before = 원본(계정);
  for (const 인자 of [['--resume', 'abc'], ['--continue'], ['-c']]) {
    const b = await 실행(인자);
    assert.equal(b.code.code, 0, b.stderr + b.code.남은글);
  }
  const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map(x => JSON.parse(x));
  assert.equal(calls.length, 9);
  assert.deepEqual(calls[0], { dir: 계정.configDir, usage: true, refresh: true, locks: 1, sessions: 0 });
  for (const x of calls.slice(1, 3)) {
    assert.ok(!x.refresh && !x.sessions && !x.locks);
    assert.equal(x.dir, calls[1].dir);
    assert.notEqual(x.dir, 계정.configDir);
    assert.ok(!fs.existsSync(x.dir));
  }
  for (const x of calls.slice(3)) assert.deepEqual(x, { dir: 계정.configDir, usage: false, refresh: true, locks: 0, sessions: 1, exclusive: 1 });
  assert.equal(await 인증.withAuthLock(계정.configDir, { timeoutMs: 0 }, () => 'free'), 'free');
  assert.deepEqual(원본(계정), before);
});

function 로컬무대(t, 계정, plan, usage = '') {
  const cwd = 방(t, 'local-cli');
  const env = { ...process.env, SYNK_CLAUDE_BIN: path.join(cwd, 'cli.js'), FAKE_LOG: path.join(cwd, 'calls.jsonl'),
    FAKE_PLAN: JSON.stringify({ aaa: plan }) };
  쓰기(cwd, 'cli.js', `
    if (process.argv[3] === '/usage') {
      const fs = require('node:fs'), path = require('node:path');
      const dir = process.env.CLAUDE_CONFIG_DIR;
      const file = path.join(dir, '.credentials.json');
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ usage: true, dir }) + '\\n');
      ${usage}
      process.exit(0);
    }
    ${가짜claude}`);
  const 옵션 = { model: 'm', 넘길: [], 작업폴더: cwd };
  return {
    env, 옵션,
    기록: () => fs.readFileSync(env.FAKE_LOG, 'utf8').trim().split('\n').map(l => JSON.parse(l)),
    실행: async (넘길 = [], 인증옵션) => (await 조용히(() => 오푸스.한번돌리기({
      계정, env, 지시문: '처음 지시', 옵션: { ...옵션, 넘길 }, 인증옵션,
    }))).code,
  };
}

const 갱신코드 = `
  if (!j.claudeAiOauth.refreshToken) throw Error('missing refresh token');
  j.claudeAiOauth.accessToken += '-next';
  j.claudeAiOauth.expiresAt = Date.now() + 3600_000;
  fs.writeFileSync(file, JSON.stringify(j));`;

test('기본 계정은 홈의 .claude.json에서 oauthAccount만 격리 사본에 복사해 초기화점검을 통과한다', async t => {
  const home = 방(t, 'cli-home');
  const dir = path.join(home, '.claude');
  const 계정 = { ...계정만들기(t), configDir: null };
  const oauthAccount = { emailAddress: 계정.email, organizationName: 계정.orgName };
  저장({ configDir: dir }, 'tok-aaa');
  쓰기(home, '.claude.json', JSON.stringify({ oauthAccount, private: true }));
  const 판 = 로컬무대(t, 계정, {});
  판.env.USERPROFILE = 판.env.HOME = home;
  쓰기(판.옵션.작업폴더, 'cli.js', `
    const dir = process.env.CLAUDE_CONFIG_DIR;
    const settings = JSON.parse(require('node:fs').readFileSync(require('node:path').join(dir, '.claude.json'), 'utf8'));
    const { emailAddress, organizationName } = settings.oauthAccount;
    process.env.FAKE_PLAN = JSON.stringify({ aaa: { account: { email: emailAddress, organization: organizationName } } });
    require('node:fs').appendFileSync(process.env.FAKE_LOG, JSON.stringify({ dir, settings }) + '\\n');
    ${가짜claude}`);
  const result = await 판.실행();
  assert.equal(result.code, 0, result.막힘사유 || result.남은글);
  const [copy] = 판.기록();
  assert.equal(path.dirname(copy.dir), path.join(인증.normalizeAccountDir(dir), '.synk-ephemeral-read'));
  assert.deepEqual(copy.settings, { oauthAccount });
  assert.equal(fs.existsSync(copy.dir), false);
});

test('기본 계정도 격리하고 projects만 동기화해 다음 --resume이 원본의 대화를 읽는다', async t => {
  const home = 방(t, 'local-home');
  t.mock.method(os, 'homedir', () => home);
  const 계정 = 계정만들기(t);
  const dir = path.join(home, '.claude');
  저장({ configDir: dir }, 'tok-aaa');
  쓰기(dir, '.claude.json', '{"oauthAccount":{"emailAddress":"aaa@example.com"},"private":1}');
  쓰기(dir, 'projects/other/keep.jsonl', 'keep');
  const before = fs.readFileSync(path.join(dir, '.credentials.json'));
  const settings = fs.readFileSync(path.join(dir, '.claude.json'));
  const 판 = 로컬무대(t, { ...계정, configDir: null }, { session: true, link: home });
  // 모의 CLI는 환경변수로 원본 위치를 알아낸다. 첫 실행은 격리 폴더를 명시해야 한다.
  판.env.USERPROFILE = 판.env.HOME = home;
  const first = await 판.실행();
  assert.equal(first.code, 0, first.남은글);
  assert.equal(first.session_id, 's-aaa');
  assert.ok(오푸스.세션있음(null, first.session_id));
  assert.equal(fs.existsSync(path.join(dir, 'projects', 'workspace', 'alias')), false);
  assert.equal(fs.readFileSync(path.join(dir, 'projects', 'other', 'keep.jsonl'), 'utf8'), 'keep');
  const second = await 판.실행(['--resume', first.session_id]);
  assert.equal(second.code, 0, second.남은글);
  const sessions = 판.기록().filter(x => x.session);
  assert.deepEqual(sessions.map(x => [x.resumed, x.refresh]), [[false, false], [true, true]]);
  assert.equal(path.dirname(sessions[0].dir), path.join(인증.normalizeAccountDir(dir), '.synk-ephemeral-read'));
  assert.equal(fs.existsSync(sessions[0].dir), false);
  assert.deepEqual(fs.readFileSync(path.join(dir, '.credentials.json')), before);
  assert.deepEqual(fs.readFileSync(path.join(dir, '.claude.json')), settings);
});

test('로컬 401 뒤 원본 잠금 안에서만 갱신하고 새 격리 폴더에 세션을 복원해 이어간다', async t => {
  const 계정 = 계정만들기(t);
  const 판 = 로컬무대(t, 계정, { session: true, expiredAttempts: 1 }, `
    const db = new (require('node:sqlite').DatabaseSync)(process.env.DB);
    const lock = db.prepare('SELECT purpose FROM auth_locks').get();
    db.close();
    if (lock?.purpose !== 'opus-reissue') throw Error('missing lock');
    ${갱신코드}`);
  판.env.DB = 인증.defaultDbPath(계정.configDir);
  const r = await 판.실행();
  assert.equal(r.code, 0, r.막힘사유 || r.남은글);
  assert.equal(r.도구수, 2);
  const 기록 = 판.기록(), sessions = 기록.filter(x => x.session);
  assert.deepEqual(기록.filter(x => x.usage).map(x => x.dir), [계정.configDir]);
  assert.deepEqual(sessions.map(x => [x.resumed, x.refresh]), [[false, false], [true, false]]);
  assert.notEqual(sessions[0].dir, sessions[1].dir);
  for (const x of sessions) assert.equal(fs.existsSync(x.dir), false);
  assert.ok(기록.filter(x => x.prompt)[1].prompt.startsWith(오푸스.이어하기머리말));
  const file = path.join(계정.configDir, 'projects', 'workspace', 's-aaa.jsonl');
  assert.deepEqual(fs.readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l).resumed), [false, true]);
  assert.equal(JSON.parse(원본(계정)).claudeAiOauth.refreshToken, 'ref-private');
});

// 취소는 12-25 아침에 계정을 함께 쓰던 회차 넷이 받은 글이다. 앞 토큰이 취소됐으면 새 토큰이 이미 적혀 있으니 그대로 이어 가면 된다.
for (const [무엇, expiredText] of [['만료'], ['취소', 'Failed to authenticate: OAuth token revoked. Log in again.']])
test(`로컬 ${무엇} 직후 선행 갱신이 있으면 잠금과 /usage를 건너뛰고 도구를 쓰기 전 지시를 그대로 보낸다`, async t => {
  const 계정 = 계정만들기(t);
  const local = { [파일(계정)]: JSON.stringify({ claudeAiOauth: { accessToken: 'tok-aaa-new',
    expiresAt: Date.now() + 3600_000, refreshToken: 'ref-private' } }) };
  const 판 = 로컬무대(t, 계정, { expiredAttempts: 1, expiredText, noTools: true, local });
  await 인증.withActiveSession(계정.configDir, {}, async () => {
    const r = await 판.실행();
    assert.equal(r.code, 0, r.막힘사유);
    assert.equal(판.기록().some(x => x.usage), false);
    assert.deepEqual(판.기록().filter(x => x.prompt).map(x => x.prompt), ['처음 지시', '처음 지시']);
  });
});

test('로컬 재발급도 타 세션에 양보하고 지문 불변과 상한 도달은 인증으로 남긴다', async t => {
  const 계정 = 계정만들기(t);
  const before = 원본(계정);
  const 판 = 로컬무대(t, 계정, { expiredAttempts: 5 });
  await 인증.withActiveSession(계정.configDir, {}, async () => {
    const r = await 판.실행();
    assert.equal(r.막힘, '확인실패');
    assert.match(r.막힘사유, /busy/);
    assert.equal(r.도구수, 1);
    assert.equal(판.기록().some(x => x.usage), false);
  });
  const 불변 = await 판.실행();
  assert.equal(불변.막힘, '인증');
  assert.match(불변.막힘사유, /토큰 지문 불변/);
  assert.deepEqual(원본(계정), before);
  const 반복 = 로컬무대(t, 계정, { expiredAttempts: 5 }, 갱신코드);
  const 상한 = await 반복.실행();
  assert.equal(상한.막힘, '인증');
  assert.match(상한.막힘사유, /재발급 상한 2회/);
  assert.equal(반복.기록().filter(x => x.usage).length, 2);
});

// 한 계정을 회차 셋까지 함께 쓴다. 토큰은 8시간마다 끝나는데 서로의 자리를 「쓰는 중」으로 읽어, 12-25 아침에 아무도 새로 받지 못하고 일하던 회차가 끊겼다.
test('함께 쓰는 회차가 있어도 끝난 토큰은 하나가 새로 받아 이어 가고, 아직 살아 있는 토큰은 건드리지 않는다', async t => {
  const 계정 = 계정만들기(t);
  const legacyLeaseDbPath = path.join(방(t, 'lease'), 'opus-worker-active.sqlite');
  const 남 = require('../tools/lib/계정임대.cjs').계정임대잡기(legacyLeaseDbPath, { 후보목록: [계정], 작업ID: 'local-1-other', pid: process.ppid, 시작시각조회: () => new Map(), env: {} });
  assert.ok(남.계정);
  const 판 = 로컬무대(t, 계정, { expiredAttempts: 1 }, 갱신코드);
  const r = await 판.실행([], { legacyLeaseDbPath });
  assert.equal(r.code, 0, r.막힘사유);
  assert.equal(판.기록().filter(x => x.usage).length, 1);
  저장(계정, 'tok-aaa', Date.now() + 180_000);
  const 물러섬 = await 로컬무대(t, 계정, {}, 갱신코드).실행([], { legacyLeaseDbPath });
  assert.match(물러섬.막힘사유, /busy/, '3분 남은 토큰을 새로 받으면 함께 쓰던 회차가 끊긴다');
});

test('구독 차례에서 잡은 실제 계정 임대가 만료 임박 사전 갱신을 막지 않는다', async t => {
  const 계정 = 계정만들기(t);
  저장(계정, 'tok-aaa', 1);
  const 판 = 로컬무대(t, 계정, {}, `
    const db = new (require('node:sqlite').DatabaseSync)(process.env.SYNK_OPUS_WORKER_STATE);
    try {
      // 부모가 방금 띄운 자식의 PID를 장부에 적는 동안에는 실제 임대 장부와 같은 시간만큼 기다린다.
      db.exec('PRAGMA busy_timeout = 5000');
      const lease = db.prepare('SELECT lease_id, pid FROM account_leases').get();
      if (lease?.lease_id !== process.env.SYNK_OPUS_PARENT_LEASE_ID || lease.pid !== process.ppid) throw Error('missing lease');
    } finally { db.close(); }
    ${갱신코드}`);
  const root = path.dirname(path.dirname(계정.configDir));
  Object.assign(판.env, { CLAUDE_CONFIG_DIR: 계정.configDir, SYNK_CLAUDE_NO_ROTATE: '1',
    SYNK_OPUS_WORKER_STATE: path.join(root, 'opus-worker-active.sqlite'), SYNK_OPUS_NO_LEASE: '0' });
  const 걸림 = [];
  const r = await 조용히(() => 오푸스.구독차례돌리기(판.옵션, '실행', 판.env, 걸림, {}));
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(걸림, []);
  assert.equal(판.기록().filter(x => x.usage).length, 1);
  assert.equal(JSON.parse(원본(계정)).claudeAiOauth.accessToken, 'tok-aaa-next');
});
