'use strict';
// 티스토리 카카오 간편로그인 세션 유지(tools/티스토리세션유지.js)와 아침 점검의 두 건강 점검. Aside는 모의 객체로 바꾼다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const T = require('../tools/티스토리세션유지.js');
const 아침점검 = require('../tools/아침점검.js');
const { OS잠금 } = require('../tools/lib/OS잠금.js');

const FAKE_UUID = '0f0f0f0f-1111-2222-3333-444444444444';
const ACC = `u0:${FAKE_UUID}`;

function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-티스토리-'));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function noCli() { throw new Error('aside 없음'); }

test('계정 해석: 인자 > 환경 > tistory_keepalive.json > naver_clip_accounts.json > aside host profiles', () => {
  const t = tmp();
  try {
    const home = t.dir;
    const sec = path.join(home, 'SYNK_보안');
    fs.mkdirSync(sec);
    const base = { homeDir: home, env: {}, spawnSyncImpl: noCli };
    assert.equal(T.resolveAsideAccount(base).error, 'no_account');

    const r0 = T.resolveAsideAccount({ ...base, spawnSyncImpl: () => ({ status: 0, stdout: `ACCOUNT  NAME  STATUS\nu1:aaaa-bbbb  다른  connected\nu0:${FAKE_UUID}  기본  connected\nu2:cccc  x  disconnected\n` }) });
    assert.equal(r0.account, ACC);
    assert.equal(r0.source, 'aside host profiles');

    const rBare = T.resolveAsideAccount({ ...base, spawnSyncImpl: () => ({ status: 0, stdout: `PROFILE\tLABEL\tSTATUS\n${FAKE_UUID}\t사용자\tconnected\n11111111-2222-3333-4444-555555555555\tProfile 0\tdisconnected\n` }) });
    assert.equal(rBare.account, ACC);
    assert.equal(rBare.source, 'aside host profiles');

    fs.writeFileSync(path.join(sec, 'naver_clip_accounts.json'), JSON.stringify({ channels: { shift: { asideAccount: 'u1:zzz' }, brief: { asideAccount: 'u0:clip-1' } } }));
    assert.equal(T.resolveAsideAccount(base).account, 'u0:clip-1');

    fs.writeFileSync(path.join(sec, 'tistory_keepalive.json'), JSON.stringify({ asideAccount: 'u0:conf-1', blogHost: 'example-blog.tistory.com' }));
    let r = T.resolveAsideAccount(base);
    assert.equal(r.account, 'u0:conf-1');
    assert.equal(r.blogHost, 'example-blog.tistory.com');

    r = T.resolveAsideAccount({ ...base, env: { SYNK_TISTORY_ASIDE_ACCOUNT: 'u0:env-1' } });
    assert.equal(r.account, 'u0:env-1');
    r = T.resolveAsideAccount({ ...base, env: { SYNK_TISTORY_ASIDE_ACCOUNT: 'u0:env-1' }, account: ACC, blogHost: 'yuhobuilds.tistory.com' });
    assert.equal(r.account, ACC);
    assert.equal(r.masked, 'u0:****');
    assert.equal(r.source, 'arg');
    assert.equal(r.blogHost, 'yuhobuilds.tistory.com');
  } finally { t.cleanup(); }
});

test('계정 해석: 잘못된 계정 · 호스트를 거절하고 마스킹한다', () => {
  const base = { homeDir: os.tmpdir(), env: {}, spawnSyncImpl: noCli };
  assert.equal(T.resolveAsideAccount({ ...base, account: 'u0:abc; rm -rf /' }).error, 'bad_account');
  assert.equal(T.resolveAsideAccount({ ...base, account: 'x0:abc' }).error, 'bad_account');
  assert.equal(T.resolveAsideAccount({ ...base, account: ACC, blogHost: 'evil.com' }).error, 'bad_host');
  assert.equal(T.resolveAsideAccount({ ...base, account: ACC, blogHost: 'a.tistory.com.evil.com' }).error, 'bad_host');
  assert.equal(T.resolveAsideAccount({ ...base, account: ACC }).blogHost, 'yuhobuilds.tistory.com');
  assert.equal(T.maskAccount(ACC), 'u0:****');
  assert.equal(T.maskAccount('u0'), 'u0');
  assert.throws(() => T.buildKeepaliveAsideScript('https://x.tistory.com'), /호스트 형식/);
});

test('네이버 클립 잠금: 20분 안이면 살아 있고, 넘었거나 없으면 아니다', () => {
  const t = tmp();
  try {
    const lock = path.join(t.dir, 'synk-naver-clip.lock');
    const now = Date.now();
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), false);
    fs.writeFileSync(lock, '{}');
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), true);
    const old = new Date(now - 21 * 60_000);
    fs.utimesSync(lock, old, old);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), false);
  } finally { t.cleanup(); }
});

test('Aside 스크립트: post-lifetime과 같은 안전 가드를 담고 비밀값은 싣지 않는다', () => {
  const s = T.buildKeepaliveAsideScript('yuhobuilds.tistory.com');
  for (const needle of [
    '삭제하시겠습니까', 'input[type=password]', '인증번호', 'captcha', '보안문자', 'elementFromPoint', "closest('button')", 'closeTab',
    'dismiss', 'a.btn_login.link_kakao_id', 'a.wrap_profile', '새로운 계정', 'accounts.kakao.com', '/login/simple/', 'SYNK_TISTORY_KEEPALIVE',
    'found.length !== 1',
  ]) assert.ok(s.includes(needle), needle);
  assert.ok(s.includes(encodeURIComponent('https://yuhobuilds.tistory.com/manage/posts')));
  assert.doesNotMatch(s, /\.fill\(|\.type\(|keyboard|password'\s*\)|value\s*=/, '아무것도 입력하지 않는다');
  assert.doesNotMatch(s, /u0:|@gmail|cookie/i);
  // 문법이 맞는지(Aside는 최상위 await를 쓰므로 async 함수로 감싸 본다)
  assert.doesNotThrow(() => new Function(`return (async () => { ${s} });`));
});

function keepaliveEnv() {
  const t = tmp();
  const sent = [];
  let now = Date.parse('2026-12-06T00:15:00Z');
  let next = { alive: true, stdout: '' };
  const calls = { run: 0, ensure: 0, wait: 0 };
  const opts = (extra = {}) => ({
    account: ACC,
    blogHost: 'yuhobuilds.tistory.com',
    stateDir: path.join(t.dir, 'state'),
    clipLockPath: path.join(t.dir, 'clip.lock'),
    homeDir: t.dir,
    env: {},
    spawnSyncImpl: noCli,
    nowImpl: () => now,
    notifyImpl: async (text, o) => { sent.push({ text, o }); return { ok: true }; },
    asideImpl: {
      isAsideAlive: async () => next.alive,
      ensureAsideReady: async () => { calls.ensure += 1; if (!next.canStart) throw new Error('못 띄움'); },
      waitAsideProfile: async (accountId, { ensure }) => {
        calls.wait += 1;
        assert.equal(accountId, ACC);
        if (next.ensureAgain) await ensure({});
        if (next.offline) throw Object.assign(new Error('연결이 돌아오지 않았습니다'), { code: 'ASIDE_PROFILE_OFFLINE' });
      },
      runAsideScript: async ({ accountId, scriptText }) => {
        calls.run += 1;
        assert.equal(accountId, ACC);
        assert.match(scriptText, /SYNK_TISTORY_KEEPALIVE/);
        return next.runs ? next.runs.shift() : { code: 0, stdout: next.stdout, stderr: '', timedOut: false };
      },
    },
    ...extra,
  });
  const result = (r) => `log\nSYNK_TISTORY_KEEPALIVE ${JSON.stringify({ result: r, step: 'x', ms: 10 })}\n`;
  const state = () => JSON.parse(fs.readFileSync(path.join(t.dir, 'state', 'state.json'), 'utf8'));
  return { t, sent, calls, opts, result, state, set: (v) => { next = v; }, advance: (ms) => { now += ms; } };
}

test('세션 유지: already · relogged는 성공 — 연속 실패만 0으로, 알림 쿨다운은 남긴다(GB17)', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, stdout: e.result('already') });
    let r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.status, 'already');
    assert.equal(r.exitCode, 0);
    assert.equal(r.account, 'u0:****');
    let s = e.state();
    assert.equal(s.consecutiveFailures, 0);
    assert.ok(s.lastOkAt);
    assert.equal(s.account, 'u0:****');
    assert.doesNotMatch(JSON.stringify(s), new RegExp(FAKE_UUID));

    e.set({ alive: true, stdout: e.result('need_password') });
    await T.runTistoryKeepalive(e.opts());
    assert.ok(e.state().lastPasswordAlertAt);
    assert.equal(e.state().lastAlertAt, undefined);
    e.set({ alive: true, stdout: e.result('relogged') });
    const alertAt = e.state().lastPasswordAlertAt;
    r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.status, 'relogged');
    s = e.state();
    assert.equal(s.lastPasswordAlertAt, alertAt, '성공해도 24시간 쿨다운 판정용 시각은 지우지 않는다');
    assert.ok(s.firstSeenAt);
    assert.equal(s.consecutiveFailures, 0);
    assert.equal(s.byHost['yuhobuilds.tistory.com'].status, 'relogged');
  } finally { e.t.cleanup(); }
});

test('세션 유지: need_password는 무음 1통, 24시간 안에는 다시 알리지 않는다', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, stdout: e.result('need_password') });
    let r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.status, 'need_password');
    assert.equal(r.exitCode, 1);
    assert.equal(e.sent.length, 1);
    assert.equal(e.sent[0].o.silent, true);
    assert.match(e.sent[0].text, /티스토리 카카오 비밀번호 다시 로그인 필요/);
    assert.doesNotMatch(e.sent[0].text, new RegExp(FAKE_UUID));
    e.advance(6 * 3600_000);
    await T.runTistoryKeepalive(e.opts());
    assert.equal(e.sent.length, 1);
    e.advance(19 * 3600_000);
    r = await T.runTistoryKeepalive(e.opts());
    assert.equal(e.sent.length, 2);
    assert.equal(r.consecutiveFailures, 3);
  } finally { e.t.cleanup(); }
});

test('세션 유지: Aside 꺼짐은 연속 3회부터 알린다(자동기동안함 · 기동 실패)', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: false });
    let r = await T.runTistoryKeepalive(e.opts({ noAutoStart: true }));
    assert.equal(r.status, 'aside_offline');
    assert.equal(e.calls.ensure, 0);
    r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.status, 'aside_offline');
    assert.equal(e.calls.ensure, 1);
    assert.equal(e.sent.length, 0);
    r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.consecutiveFailures, 3);
    assert.equal(e.sent.length, 1);
    assert.match(e.sent[0].text, /3번 연속/);
    assert.equal(e.calls.run, 0);
    // 결과 줄이 없으면 error
    e.set({ alive: true, stdout: 'nothing' });
    r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.status, 'error');
    assert.equal(r.step, 'no_result');
  } finally { e.t.cleanup(); }
});

test('세션 유지: 네이버 클립이 돌면 busy_clip으로 양보하고, 낡은 잠금은 지나간다', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, stdout: e.result('already') });
    const lock = e.opts().clipLockPath;
    fs.writeFileSync(lock, '{}');
    const nowMs = Date.now();
    let r = await T.runTistoryKeepalive(e.opts({ nowImpl: () => nowMs }));
    assert.equal(r.status, 'busy_clip');
    assert.equal(r.exitCode, 0);
    assert.equal(e.calls.run, 0);
    assert.equal(e.state().consecutiveFailures || 0, 0);
    const old = new Date(nowMs - 25 * 60_000);
    fs.utimesSync(lock, old, old);
    r = await T.runTistoryKeepalive(e.opts({ nowImpl: () => nowMs }));
    assert.equal(r.status, 'already');
  } finally { e.t.cleanup(); }
});

test('세션 유지: 자체 잠금이 잡혀 있으면 busy, 드라이런은 Aside를 부르지 않는다', async () => {
  const e = keepaliveEnv();
  try {
    const o = e.opts();
    const lock = OS잠금(path.join(o.stateDir, 'keepalive.lock.sqlite'));
    try {
      const r = await T.runTistoryKeepalive(o);
      assert.equal(r.status, 'busy');
      assert.equal(r.exitCode, 0);
    } finally { lock.풀기(); }
    const r = await T.runTistoryKeepalive(e.opts({ dryRun: true }));
    assert.equal(r.status, 'dry_run');
    assert.equal(r.account, 'u0:****');
    assert.equal(e.calls.run, 0);
    assert.equal((await T.runTistoryKeepalive(e.opts({ blogHost: 'bad host' }))).status, 'bad_host');
  } finally { e.t.cleanup(); }
});

test('결과 줄 읽기: 마지막 줄 · 모르는 결과 거절', () => {
  assert.equal(T.parseResult('SYNK_TISTORY_KEEPALIVE {"result":"already"}\nSYNK_TISTORY_KEEPALIVE {"result":"relogged","step":"landing"}').result, 'relogged');
  assert.equal(T.parseResult('SYNK_TISTORY_KEEPALIVE {"result":"rm -rf"}'), null);
  assert.equal(T.parseResult('SYNK_TISTORY_KEEPALIVE not-json'), null);
  assert.equal(T.parseResult(''), null);
});

// ───────────────────────── 아침 점검 ─────────────────────────

test('아침 점검: 클로드 예약 — 미설치 빈 배열, 정상 0건, 전부 한도 · 연속 실패 · 정지 파일', () => {
  const t = tmp();
  try {
    const f = path.join(t.dir, 'state.json');
    assert.deepEqual(아침점검.클로드예약건강점검({ 상태파일: f }), []);
    fs.writeFileSync(f, JSON.stringify({ tasks: { a: { lastExitCode: 0, consecutiveFailures: 0 } } }));
    assert.deepEqual(아침점검.클로드예약건강점검({ 상태파일: f }), []);
    const 최근 = new Date(Date.now() - 3600_000).toISOString();
    fs.writeFileSync(f, JSON.stringify({ tasks: {
      a: { lastExitCode: 3, consecutiveFailures: 1, lastFailExitCode: 3, lastFailAt: 최근 },
      b: { lastExitCode: 1, consecutiveFailures: 2 },
      c: { lastExitCode: 1, consecutiveFailures: 1 },
      d: { lastExitCode: 1, consecutiveFailures: 5 },
      e: { lastExitCode: 3, consecutiveFailures: 1, lastRunAt: 최근 },
    } }));
    const 문제 = 아침점검.클로드예약건강점검({ 상태파일: f });
    assert.equal(문제.length, 4);
    assert.match(문제[0], /a: 구독 계정이 모두 한도/);
    assert.match(문제[1], /b: 2번 연속 실패/);
    assert.match(문제[3], /1건 더/);
    fs.rmSync(f);
    fs.writeFileSync(path.join(t.dir, 'disabled.flag'), '');
    assert.match(아침점검.클로드예약건강점검({ 상태파일: f })[0], /전체 정지/);
  } finally { t.cleanup(); }
});

test('아침 점검: 티스토리 — 미설치 빈 배열, need_password, 30시간 넘게 성공 없음, 연속 3회', () => {
  const t = tmp();
  try {
    const f = path.join(t.dir, 'state.json');
    const 지금 = new Date('2026-12-06T09:00:00Z');
    const 쓰기 = (v) => fs.writeFileSync(f, JSON.stringify(v));
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), []);
    쓰기({ status: 'already', lastOkAt: '2026-12-06T06:15:00Z', consecutiveFailures: 0 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), []);
    쓰기({ status: 'need_password', lastOkAt: '2026-12-06T06:15:00Z', consecutiveFailures: 1 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), ['티스토리 카카오 비밀번호 다시 로그인 필요']);
    쓰기({ status: 'aside_offline', lastOkAt: '2026-12-05T00:00:00Z', consecutiveFailures: 1 });
    assert.match(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 })[0], /33시간째 성공 없음/);
    쓰기({ status: 'error', lastOkAt: '2026-12-06T06:15:00Z', consecutiveFailures: 3 });
    assert.match(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 })[0], /연속 실패 3회/);
  } finally { t.cleanup(); }
});

// ───────────────────────── r2 보완(GB1~GB9 · CB1~CB7 · GA15) ─────────────────────────

test('프로필 고르기: u0만 — u1 · u2만 connected면 null, bare UUID는 첫 connected 행(GB2 · CB6)', () => {
  assert.equal(T.parseAsideProfiles(`ACCOUNT  NAME  STATUS\nu1:aaaa-bbbb  다른  connected\nu2:cccc  x  connected\n`), null);
  assert.equal(T.parseAsideProfiles(`ACCOUNT  NAME  STATUS\nu1:aaaa  다른  connected\nu0:${FAKE_UUID}  기본  disconnected\n`), null);
  assert.equal(T.parseAsideProfiles(`u1:aaaa  다른  connected\nu0:${FAKE_UUID}  기본  connected\n`), ACC);
  assert.equal(T.parseAsideProfiles(`PROFILE\tLABEL\tSTATUS\n11111111-2222-3333-4444-555555555555\tP\tdisconnected\n${FAKE_UUID}\t사용자\tconnected\n`), ACC);
  assert.equal(T.parseAsideProfiles(''), null);
  const base = { homeDir: os.tmpdir(), env: {} };
  assert.equal(T.resolveAsideAccount({ ...base, spawnSyncImpl: () => ({ status: 0, stdout: 'u1:zz  x  connected\n' }) }).error, 'no_account');
});

test('세션 유지: Aside를 먼저 준비한 뒤에만 aside host profiles를 부른다(GB3 · CB5)', async () => {
  const e = keepaliveEnv();
  try {
    const order = [];
    e.set({ alive: false, canStart: true, stdout: e.result('already') });
    const o = e.opts({
      account: undefined,
      spawnSyncImpl: (cmd, args, opt) => { order.push('cli'); assert.equal(opt.timeout, 15_000); return { status: 0, stdout: `u0:${FAKE_UUID}  기본  connected\n` }; },
    });
    const isAlive = o.asideImpl.isAsideAlive;
    const ensure = o.asideImpl.ensureAsideReady;
    o.asideImpl.isAsideAlive = async () => { order.push('alive'); return isAlive(); };
    o.asideImpl.ensureAsideReady = async (x) => { order.push('ensure'); assert.equal(x.waitMs, 240_000); return ensure(x); };
    const r = await T.runTistoryKeepalive(o);
    assert.equal(r.status, 'already');
    assert.deepEqual(order, ['alive', 'ensure', 'cli']);
    // 기동에 실패하면 CLI를 부르지 않는다
    order.length = 0;
    e.set({ alive: false, canStart: false });
    const r2 = await T.runTistoryKeepalive(o);
    assert.equal(r2.status, 'aside_offline');
    assert.deepEqual(order, ['alive', 'ensure']);
  } finally { e.t.cleanup(); }
});

test('세션 유지: --드라이런은 계정 없음 · 잘못된 호스트 · 클립 잠금 · Aside 꺼짐에도 상태 · 알림 · Aside를 건드리지 않는다(GB5 · CB3)', async () => {
  const e = keepaliveEnv();
  try {
    let cliCalls = 0;
    const cli = () => { cliCalls += 1; return { status: 0, stdout: '' }; };
    e.set({ alive: false });
    fs.writeFileSync(e.opts().clipLockPath, '{}');
    const cases = [
      e.opts({ dryRun: true, account: undefined, spawnSyncImpl: cli }),
      e.opts({ dryRun: true, blogHost: 'evil.com' }),
      e.opts({ dryRun: true, account: 'x0:bad' }),
      e.opts({ dryRun: true }),
    ];
    const rs = [];
    for (const o of cases) rs.push(await T.runTistoryKeepalive(o));
    assert.ok(rs.every((r) => r.status === 'dry_run'));
    assert.equal(rs[0].error, 'no_account_static');
    assert.equal(rs[1].error, 'bad_host');
    assert.equal(rs[1].exitCode, 2);
    assert.equal(rs[2].error, 'bad_account');
    assert.equal(rs[2].exitCode, 2, '잘못된 계정도 종료 코드 2(GC15)');
    assert.equal(rs[3].clipBusy, true);
    assert.equal(rs[3].account, 'u0:****');
    assert.equal(fs.existsSync(path.join(e.t.dir, 'state')), false, '상태 폴더조차 만들지 않는다');
    assert.equal(e.sent.length, 0);
    assert.equal(cliCalls, 0);
    assert.deepEqual(e.calls, { run: 0, ensure: 0, wait: 0 });
  } finally { e.t.cleanup(); }
});

test('세션 유지: busy_clip · busy 양보는 need_password 상태와 연속 실패를 덮지 않는다(GB6 · CB4)', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, stdout: e.result('need_password') });
    await T.runTistoryKeepalive(e.opts());
    const o = e.opts();
    fs.writeFileSync(o.clipLockPath, '{}');
    const nowMs = Date.parse('2026-12-06T00:15:00Z');
    fs.utimesSync(o.clipLockPath, new Date(nowMs), new Date(nowMs));
    let r = await T.runTistoryKeepalive(o);
    assert.equal(r.status, 'busy_clip');
    let s = e.state();
    assert.equal(s.status, 'need_password');
    assert.equal(s.consecutiveFailures, 1);
    assert.equal(s.lastSkipReason, 'busy_clip');
    assert.ok(s.lastSkippedAt);
    fs.rmSync(o.clipLockPath);
    const lock = OS잠금(path.join(o.stateDir, 'keepalive.lock.sqlite'));
    try { r = await T.runTistoryKeepalive(o); } finally { lock.풀기(); }
    assert.equal(r.status, 'busy');
    s = e.state();
    assert.equal(s.status, 'need_password');
    assert.equal(s.lastSkipReason, 'busy');
    assert.equal(아침점검.티스토리세션건강점검({ 상태파일: path.join(o.stateDir, 'state.json'), 지금: new Date(nowMs) })[0], '티스토리 카카오 비밀번호 다시 로그인 필요');
  } finally { e.t.cleanup(); }
});

test('세션 유지: 블로그마다 byHost에 따로 두고 다른 블로그를 돌려도 기본 블로그 요약이 덮이지 않는다(GB7)', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, stdout: e.result('need_password') });
    await T.runTistoryKeepalive(e.opts());
    e.set({ alive: true, stdout: e.result('already') });
    const r = await T.runTistoryKeepalive(e.opts({ blogHost: 'other-blog.tistory.com' }));
    assert.equal(r.status, 'already');
    const s = e.state();
    assert.equal(s.blogHost, 'yuhobuilds.tistory.com');
    assert.equal(s.status, 'need_password');
    assert.equal(s.consecutiveFailures, 1);
    assert.equal(s.byHost['other-blog.tistory.com'].status, 'already');
    assert.equal(s.byHost['yuhobuilds.tistory.com'].status, 'need_password');
    // 옛 판 상태(최상위만)는 기본 블로그 칸으로 옮긴다
    fs.writeFileSync(path.join(e.t.dir, 'state', 'state.json'), JSON.stringify({ status: 'need_password', blogHost: 'yuhobuilds.tistory.com', consecutiveFailures: 4, lastAlertAt: '2026-12-06T00:00:00Z' }));
    await T.runTistoryKeepalive(e.opts({ blogHost: 'other-blog.tistory.com' }));
    const s2 = e.state();
    assert.equal(s2.byHost['yuhobuilds.tistory.com'].consecutiveFailures, 4);
    assert.equal(s2.byHost['yuhobuilds.tistory.com'].lastPasswordAlertAt, '2026-12-06T00:00:00Z');
    assert.equal(s2.lastAlertAt, undefined);
  } finally { e.t.cleanup(); }
});

test('세션 유지: 알림이 실패하거나 { ok: false }면 쿨다운을 쓰지 않고, 비밀번호 · 오류 쿨다운은 따로 센다(GB8 · CB1 · CB2)', async () => {
  const e = keepaliveEnv();
  try {
    const logs = [];
    let reply = { ok: false, description: 'chat not found' };
    const sent = [];
    const o = (extra = {}) => e.opts({ log: (m) => logs.push(m), notifyImpl: async (text) => { sent.push(text); if (reply instanceof Error) throw reply; return reply; }, ...extra });
    e.set({ alive: true, stdout: e.result('need_password') });
    let r = await T.runTistoryKeepalive(o());
    assert.equal(r.notified, false);
    assert.equal(e.state().lastPasswordAlertAt, undefined);
    assert.match(logs.join('\n'), /알림 실패: chat not found/);
    reply = new Error('network');
    e.advance(3600_000);
    r = await T.runTistoryKeepalive(o());
    assert.equal(r.notified, false);
    reply = { ok: true };
    e.advance(3600_000);
    r = await T.runTistoryKeepalive(o());
    assert.equal(r.notified, true);
    assert.ok(e.state().lastPasswordAlertAt);
    assert.equal(sent.length, 3);
    e.advance(3600_000);
    await T.runTistoryKeepalive(o());
    assert.equal(sent.length, 3, '비밀번호 알림은 24시간 쉰다');
    // 오류(연속 3회 이상)는 비밀번호 쿨다운과 따로 — 바로 알린다
    e.set({ alive: false });
    e.advance(3600_000);
    r = await T.runTistoryKeepalive(o({ noAutoStart: true }));
    assert.equal(r.status, 'aside_offline');
    assert.equal(sent.length, 4);
    assert.match(sent[3], /연속 실패/);
    assert.ok(e.state().lastErrorAlertAt);
  } finally { e.t.cleanup(); }
});

test('네이버 클립 잠금: pid가 살아 있으면 20분이 지나도 양보하고, 죽었으면 20분 안이라도 낡은 잠금(GB9)', () => {
  const t = tmp();
  try {
    const lock = path.join(t.dir, 'synk-naver-clip.lock');
    const now = Date.now();
    const at = (min) => { const d = new Date(now - min * 60_000); fs.utimesSync(lock, d, d); };
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    at(25);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), true, '살아 있는 pid(나 자신)');
    at(130);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), false, '120분 넘으면 pid를 믿지 않는다');
    fs.writeFileSync(lock, JSON.stringify({ pid: 424242 }));
    at(1);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now, { pidAliveImpl: () => false }), false);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now, { pidAliveImpl: () => true }), true);
    // 실제로 끝난 프로세스의 pid(ESRCH)
    const dead = require('node:child_process').spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    fs.writeFileSync(lock, JSON.stringify({ pid: Number(dead.stdout) }));
    at(1);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), false);
    // pid 없음 · 깨진 JSON은 예전처럼 수정 시각
    fs.writeFileSync(lock, 'not json');
    at(5);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), true);
    at(21);
    assert.equal(T.isNaverClipLockAlive(lock, 20 * 60_000, now), false);
  } finally { t.cleanup(); }
});

test('Aside 실행: 공백이 든 경로에서도 --file이 잘리지 않고 셸 없이 돈다(GB4)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tistory-gb4-'));
  const t = { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
  try {
    const spaced = path.join(t.dir, 'tmp dir with spaces');
    const binDir = path.join(t.dir, 'aside bin dir');
    fs.mkdirSync(spaced);
    fs.mkdirSync(binDir);
    const fakeJs = path.join(binDir, 'fake aside.js');
    const out = path.join(t.dir, 'aside-args.json');
    fs.writeFileSync(fakeJs, `const fs = require('fs'); const a = process.argv.slice(2); const f = a[a.indexOf('--file') + 1];
fs.writeFileSync(process.env.FAKE_ASIDE_OUT, JSON.stringify({ argv: a, exists: fs.existsSync(f), head: fs.readFileSync(f, 'utf8').slice(0, 9) }));
console.log('SYNK_TISTORY_KEEPALIVE {"result":"already","step":"","ms":1}');`);
    let bin;
    if (process.platform === 'win32') {
      bin = path.join(binDir, 'aside.cmd');
      fs.writeFileSync(bin, `@"${process.execPath}" "${fakeJs}" %*\r\n`);
    } else {
      bin = path.join(binDir, 'aside');
      fs.writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${fakeJs}" "$@"\n`, { mode: 0o755 });
    }
    const r = await T.runAsideScriptSafe({ accountId: ACC, scriptText: 'const D=1;', asideBin: bin, tmpRoot: spaced, env: { ...process.env, FAKE_ASIDE_OUT: out } });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(T.parseResult(r.stdout).result, 'already');
    const got = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(got.argv.slice(0, 4), ['repl', '--account', ACC, '--file']);
    assert.ok(got.argv[4].startsWith(path.join(spaced, 'synk-tistory-')), got.argv[4]);
    assert.equal(got.argv.length, 5, '경로가 여러 인자로 잘리지 않는다');
    assert.equal(got.exists, true);
    assert.equal(got.head, 'const D=1');
    assert.deepEqual(fs.readdirSync(spaced), [], '임시 폴더를 지운다');
    await assert.rejects(async () => T.runAsideScriptSafe({ accountId: 'u0:bad; rm', scriptText: 'x', asideBin: bin, tmpRoot: spaced }), /계정 형식/);
  } finally { t.cleanup(); }
});

test('Aside 실행: Windows .cmd는 cmd.exe /d /s /c에 따옴표로 묶어 verbatim으로 넘긴다(GB4)', () => {
  const b = T.buildAsideSpawn('C:\\Program Files\\Aside\\aside.cmd', ['repl', '--account', ACC, '--file', 'C:\\Users\\A B\\AppData\\Local\\Temp\\synk-tistory-x\\run.js'], { platform: 'win32', env: { ComSpec: 'C:\\Windows\\system32\\cmd.exe' } });
  assert.equal(b.command, 'C:\\Windows\\system32\\cmd.exe');
  assert.deepEqual(b.args.slice(0, 3), ['/d', '/s', '/c']);
  assert.equal(b.args[3], `""C:\\Program Files\\Aside\\aside.cmd" "repl" "--account" "${ACC}" "--file" "C:\\Users\\A B\\AppData\\Local\\Temp\\synk-tistory-x\\run.js""`);
  assert.equal(b.options.shell, false);
  assert.equal(b.options.windowsVerbatimArguments, true);
  assert.throws(() => T.buildAsideSpawn('C:\\a\\aside.cmd', ['--file', 'C:\\%PATH%\\x'], { platform: 'win32', env: {} }), /cmd가 다르게 읽을/);
  const exe = T.buildAsideSpawn('C:\\Program Files\\Aside\\aside.exe', ['repl'], { platform: 'win32', env: {} });
  assert.equal(exe.command, 'C:\\Program Files\\Aside\\aside.exe');
  assert.equal(exe.options.shell, false);
  const found = T.findAsideOnWindows({ spawnSyncImpl: () => ({ status: 0, stdout: 'C:\\x\\aside\r\nC:\\x\\aside.cmd\r\n' }) });
  assert.equal(found, 'C:\\x\\aside.cmd');
});

// ── 실제 Aside 스크립트를 모의 DOM에서 돌린다(GA15) ──

function mockPage(scenario) {
  const st = { url: '', clicks: [], blocked: 0, deleteClicks: 0, closed: 0, dismissed: 0, logs: [], last: null };
  let els = [];
  let text = '';
  const mkEl = (spec) => {
    const el = {
      sel: spec.sel, innerText: spec.text || '', attrs: {}, offsetParent: spec.hidden ? null : {}, isConnected: true, isDelete: Boolean(spec.isDelete),
      getBoundingClientRect() { st.last = el; return { left: 0, top: 0, width: 10, height: 10 }; },
      contains(x) { return x === el; },
      closest(q) { return (el.isDelete && /button/.test(q)) || (spec.roleButton && /role=button/.test(q)) ? el : null; },
      getAttribute(k) { return el.attrs[k] ?? null; },
      setAttribute(k, v) { el.attrs[k] = v; },
    };
    return el;
  };
  const go = (url) => {
    st.url = url;
    const u = new URL(url);
    const screen = scenario.screen(`${u.hostname}${u.pathname}`) || { els: [], text: '' };
    els = screen.els.map(mkEl);
    text = screen.text || '';
  };
  const listeners = {};
  const window = {
    addEventListener(t, fn) { (listeners[t] ||= []).push(fn); },
    removeEventListener(t, fn) { listeners[t] = (listeners[t] || []).filter((x) => x !== fn); },
  };
  const document = {
    readyState: 'complete',
    get body() { const d = scenario.dynamicText && scenario.dynamicText(els, st); return { innerText: d ?? text }; },
    querySelectorAll(sel) {
      const m = /^\[data-synk-relogin=(\w+)\]$/.exec(sel);
      return m ? els.filter((e) => e.attrs['data-synk-relogin'] === m[1]) : els.filter((e) => e.sel === sel);
    },
    // 가운데 점에 있는 요소 — 시나리오가 가림막을 줄 수 있다(GA7)
    elementFromPoint() { return (scenario.hit && scenario.hit(st.last, mkEl)) || st.last; },
  };
  const location = {
    get hostname() { return new URL(st.url).hostname; },
    get pathname() { return new URL(st.url).pathname; },
  };
  const p = {
    url: () => st.url,
    on(ev, h) {
      if (ev === 'dialog' && scenario.dialogOnOpen) queueMicrotask(() => h({ dismiss: async () => { st.dismissed += 1; } }));
    },
    waitForFunction: async () => {},
    evaluate: async (fn, arg) => fn(arg),
    // 실제 브라우저처럼 그 순간 가운데 점에 있는 요소로 pointerdown → mousedown → click을 보낸다(캡처 가드가 막을 수 있다).
    async click(selector) {
      const m = /data-synk-relogin=(\w+)/.exec(selector);
      const el = m && els.find((e) => e.attrs['data-synk-relogin'] === m[1]);
      if (!el) throw new Error(`누를 것 없음 ${selector}`);
      const target = (scenario.clickTarget && scenario.clickTarget(m[1], el, mkEl)) || el;
      let prevented = false;
      st.dispatching = true;
      // clickAfterPrevent: 실제 브라우저처럼 pointerdown이 취소돼도 click은 따로 보낸다 — click 가드가 click 자체를 막는지 본다(GB15).
      for (const t of ['pointerdown', 'mousedown', 'click']) {
        let mine = false;
        const ev = { type: t, target, preventDefault() { prevented = true; mine = true; }, stopImmediatePropagation() {} };
        for (const fn of [...(listeners[t] || [])]) fn(ev);
        if (mine) (st.preventedTypes ||= []).push(t);
        if (prevented && !(scenario.clickAfterPrevent && t !== 'click')) break;
      }
      st.dispatching = false;
      if (prevented) { st.blocked += 1; return; }
      if (target.isDelete) { st.deleteClicks += 1; return; }
      st.clicks.push(m[1]);
      go(scenario.onClick(m[1]));
    },
  };
  const env = {
    openTab: async (url) => {
      assert.equal(url, 'about:blank');
      p.goto = async (dest, options) => {
        assert.equal(options.waitUntil, 'domcontentloaded');
        go(scenario.start || dest);
      };
      return p;
    },
    closeTab: async () => { st.closed += 1; },
    sleep: async () => {},
    console: { log: (s) => st.logs.push(String(s)) },
    document,
    location,
    window,
  };
  return { st, env, listeners };
}

async function runInMock(scenario) {
  const script = T.buildKeepaliveAsideScript('yuhobuilds.tistory.com');
  const { st, env, listeners } = mockPage(scenario);
  const AsyncFunction = (async () => {}).constructor;
  const fn = new AsyncFunction('openTab', 'closeTab', 'sleep', 'console', 'document', 'location', 'window', script);
  await fn(env.openTab, env.closeTab, env.sleep, env.console, env.document, env.location, env.window);
  const leftGuards = Object.values(listeners).reduce((n, l) => n + l.length, 0);
  return { ...st, leftGuards, result: T.parseResult(st.logs.join('\n')) };
}

const LOGIN = 'www.tistory.com/auth/login';
const SIMPLE = 'accounts.kakao.com/login/simple/';
const MANAGE = 'https://yuhobuilds.tistory.com/manage/posts';
const kakaoBtn = { sel: 'a.btn_login.link_kakao_id', text: '카카오계정으로 로그인' };
const row = (email) => ({ sel: 'a.wrap_profile', text: `${email}\n유호` });

test('모의 DOM ①: 이미 관리 화면이면 누르지 않고 already, 탭을 닫는다', async () => {
  const r = await runInMock({ start: MANAGE, screen: () => ({ els: [] }) });
  assert.equal(r.result.result, 'already');
  assert.deepEqual(r.clicks, []);
  assert.equal(r.closed, 1);
});

test('모의 DOM ②: 확인 창(dialog)이 뜨면 취소로 닫고 아무것도 누르지 않는다(GB1)', async () => {
  const r = await runInMock({ dialogOnOpen: true, screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : null), onClick: () => MANAGE });
  assert.equal(r.result.result, 'need_password');
  assert.equal(r.result.step, 'dialog_dismissed');
  assert.deepEqual(r.clicks, []);
  assert.equal(r.dismissed, 1);
  assert.equal(r.closed, 1);
});

test('모의 DOM ③: 비밀번호 칸이 보이면 누르지 않고 need_password', async () => {
  const r = await runInMock({ screen: (k) => (k === LOGIN ? { els: [kakaoBtn, { sel: 'input[type=password]' }] } : null), onClick: () => MANAGE });
  assert.equal(r.result.result, 'need_password');
  assert.equal(r.result.step, 'relogin_password');
  assert.deepEqual(r.clicks, []);
  assert.equal(r.closed, 1);
});

test('모의 DOM ④: 카카오 단추 하나 + 이메일 계정 줄 하나면 정확히 두 번 누르고 관리 화면으로 돌아와 relogged', async () => {
  const r = await runInMock({
    screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : k === SIMPLE ? { els: [row('user@example.com'), { sel: 'a.wrap_profile', text: '새로운 계정으로 로그인' }] } : null),
    onClick: (mark) => (mark === 'kakao' ? 'https://accounts.kakao.com/login/simple/?continue=x' : MANAGE),
  });
  assert.equal(r.result.result, 'relogged');
  assert.deepEqual(r.clicks, ['kakao', 'row']);
  assert.equal(r.url, MANAGE);
  assert.equal(r.closed, 1);
  assert.equal(r.blocked, 0);
  assert.equal(r.leftGuards, 0, '캡처 가드는 누른 뒤 뗀다');
});

test('모의 DOM ⑤: 간편로그인 계정 줄이 둘이면 계정 줄을 누르지 않고 stopped_*', async () => {
  const r = await runInMock({
    screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : k === SIMPLE ? { els: [row('a@example.com'), row('b@example.com')] } : null),
    onClick: (mark) => (mark === 'kakao' ? 'https://accounts.kakao.com/login/simple/' : MANAGE),
  });
  assert.match(r.result.result, /^stopped_/);
  assert.equal(r.result.result, 'stopped_rows');
  assert.deepEqual(r.clicks, ['kakao'], '계정 줄 클릭 0회');
  assert.equal(r.closed, 1);
});

test('아침 점검: 클로드 예약 — 일부러 끈 작업은 연속 실패로 알리지 않고, 실패 코드는 lastFailExitCode, 환경변수 폴더를 먼저 본다(GA10 · CA3)', () => {
  const t = tmp();
  const before = { c: process.env.SYNK_CLAUDE_SCHED_DIR, k: process.env.SYNK_TISTORY_KEEPALIVE_DIR };
  try {
    const f = path.join(t.dir, 'state.json');
    fs.writeFileSync(f, JSON.stringify({ tasks: {
      a: { lastExitCode: 1, consecutiveFailures: 3, lastStatus: 'failed' },
      b: { lastExitCode: 1, consecutiveFailures: 3, lastStatus: 'disabled' },
      c: { lastExitCode: 0, lastFailExitCode: 124, consecutiveFailures: 2, lastStatus: 'skipped_slot_busy' },
    } }));
    fs.writeFileSync(path.join(t.dir, 'disabled-a.flag'), 'disabled x\n');
    // 옛 lastStatus: 'disabled'만으로는 끈 작업이 아니다(CB3) — 실제 정지 파일이 있어야 한다
    assert.equal(아침점검.클로드예약건강점검({ 상태파일: f }).length, 2);
    fs.writeFileSync(path.join(t.dir, 'restored-b.flag'), 'restored x\n');
    const 문제 = 아침점검.클로드예약건강점검({ 상태파일: f });
    assert.equal(문제.length, 1, 문제.join(' / '));
    assert.match(문제[0], /c: 2번 연속 실패\(종료 124\)/);
    // 상태 파일을 주지 않으면 SYNK_CLAUDE_SCHED_DIR · SYNK_TISTORY_KEEPALIVE_DIR을 먼저 본다
    process.env.SYNK_CLAUDE_SCHED_DIR = t.dir;
    assert.deepEqual(아침점검.클로드예약건강점검(), 문제);
    const k = path.join(t.dir, 'tk');
    fs.mkdirSync(k);
    fs.writeFileSync(path.join(k, 'state.json'), JSON.stringify({ status: 'need_password' }));
    process.env.SYNK_TISTORY_KEEPALIVE_DIR = k;
    assert.deepEqual(아침점검.티스토리세션건강점검(), ['티스토리 카카오 비밀번호 다시 로그인 필요']);
  } finally {
    for (const [name, v] of [['SYNK_CLAUDE_SCHED_DIR', before.c], ['SYNK_TISTORY_KEEPALIVE_DIR', before.k]]) {
      if (v === undefined) delete process.env[name]; else process.env[name] = v;
    }
    t.cleanup();
  }
});

// ───────────────────────── r3 보완(2차 교차 검수: GB9~GB17 · GA6 · GA7 · CA5 · CB7) ─────────────────────────

test('계정: 인자 · 환경 · 설정 · 네이버 클립 · aside host profiles 모두 u0:만 허용한다(GB9)', () => {
  const t = tmp();
  try {
    const sec = path.join(t.dir, 'SYNK_보안');
    fs.mkdirSync(sec);
    const base = { homeDir: t.dir, env: {}, spawnSyncImpl: noCli };
    for (const bad of ['u1:abcdef', 'u2:0f0f0f0f', 'u0', 'u0:', 'u0:ab', 'u0:abc def', `u0:${'a'.repeat(129)}`, 'U0:abcd']) {
      assert.equal(T.resolveAsideAccount({ ...base, account: bad }).error, 'bad_account', `인자 ${bad}`);
      assert.equal(T.resolveAsideAccount({ ...base, env: { SYNK_TISTORY_ASIDE_ACCOUNT: bad } }).error, 'bad_account', `환경 ${bad}`);
    }
    fs.writeFileSync(path.join(sec, 'tistory_keepalive.json'), JSON.stringify({ asideAccount: 'u1:conf-1' }));
    assert.equal(T.resolveAsideAccount(base).error, 'bad_account', '설정 파일 u1');
    fs.rmSync(path.join(sec, 'tistory_keepalive.json'));
    fs.writeFileSync(path.join(sec, 'naver_clip_accounts.json'), JSON.stringify({ channels: { a: { asideAccount: 'u1:clip-1' } } }));
    assert.equal(T.resolveAsideAccount(base).error, 'no_account', '네이버 클립의 u1은 고르지 않는다');
    assert.ok(T.ACCOUNT_RE.test(ACC));
    assert.ok(T.ACCOUNT_RE.test('u0:abc_d-1'));
    assert.equal(T.parseAsideProfiles('u1:aaaa-bbbb  x  connected\nu0:ab  y  connected\n'), null, '형식이 짧은 u0도 고르지 않는다');
  } finally { t.cleanup(); }
});

test('Aside 실행: runAsideScriptSafe 진입 직전에 u0가 아니면 BAD_ACCOUNT_NOT_U0로 띄우지 않는다(GB9)', async () => {
  let spawned = 0;
  for (const bad of ['u1:abcdef', 'u0', undefined, 'u0:ab']) {
    await assert.rejects(async () => T.runAsideScriptSafe({ accountId: bad, scriptText: 'x', asideBin: '/no/aside', spawnImpl: () => { spawned += 1; throw new Error('띄우면 안 됨'); } }), /BAD_ACCOUNT_NOT_U0/);
  }
  assert.equal(spawned, 0);
});

test('모의 DOM ⑥: 가운데 점에 다른 가림막이 있으면 누르지 않는다(GA7)', async () => {
  const r = await runInMock({
    screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : null),
    hit: (_el, mk) => mk({ sel: 'div.overlay', text: '광고' }),
    onClick: () => MANAGE,
  });
  assert.equal(r.result.result, 'stopped_target');
  assert.deepEqual(r.clicks, []);
  assert.equal(r.closed, 1);
});

test('모의 DOM ⑦: 표시를 단 뒤 계정 줄 가운데에 삭제 단추가 나타나면 캡처 가드가 막고 stopped_click_guarded(GB10)', async () => {
  const r = await runInMock({
    screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : k === SIMPLE ? { els: [row('user@example.com')] } : null),
    clickTarget: (mark, _el, mk) => (mark === 'row' ? mk({ sel: 'button.btn_del', text: '삭제', isDelete: true }) : null),
    onClick: (mark) => (mark === 'kakao' ? 'https://accounts.kakao.com/login/simple/' : MANAGE),
  });
  assert.equal(r.result.result, 'stopped_click_guarded');
  assert.deepEqual(r.clicks, ['kakao'], '계정 줄 클릭이 일어나지 않았다');
  assert.equal(r.deleteClicks, 0, '삭제 단추 클릭 0회');
  assert.equal(r.blocked, 1);
  assert.equal(r.leftGuards, 0);
  assert.equal(r.closed, 1);
});

test('모의 DOM ⑧: 표시를 단 뒤 누르기 직전 재검사에서 인증번호 화면이 보이면 가드도 달지 않고 누르지 않는다(GB10)', async () => {
  const r = await runInMock({
    screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : null),
    // 카카오 단추에 표시가 달린 바로 뒤부터 인증번호 문구가 뜬다
    dynamicText: (els) => (els.some((e) => e.attrs['data-synk-relogin'] === 'kakao') ? '인증번호를 입력하세요' : null),
    onClick: () => MANAGE,
  });
  assert.equal(r.result.result, 'need_password');
  assert.equal(r.result.step, 'relogin_password');
  assert.deepEqual(r.clicks, []);
  assert.equal(r.blocked, 0);
  assert.equal(r.leftGuards, 0);
  const s = T.buildKeepaliveAsideScript('yuhobuilds.tistory.com');
  for (const needle of ['__synkClickBlocked', 'stopImmediatePropagation', 'preventDefault', 'capture: true', 'removeEventListener', 'isConnected', 'stopped_click_guarded']) {
    assert.ok(s.includes(needle), needle);
  }
});

test('모의 DOM ⑨: 주소가 /manage여도 비밀번호 칸이 보이면 already가 아니라 need_password(GC9)', async () => {
  const r = await runInMock({ start: MANAGE, screen: () => ({ els: [{ sel: 'input[type=password]' }] }) });
  assert.equal(r.result.result, 'need_password');
  assert.deepEqual(r.clicks, []);
});

test('모의 DOM ⑩: pointerdown이 취소돼도 따로 오는 click을 click 가드가 막아 삭제 단추가 눌리지 않는다(GB15)', async () => {
  const r = await runInMock({
    clickAfterPrevent: true,
    screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : k === SIMPLE ? { els: [row('user@example.com')] } : null),
    clickTarget: (mark, _el, mk) => (mark === 'row' ? mk({ sel: 'button.btn_del', text: '삭제', isDelete: true }) : null),
    onClick: (mark) => (mark === 'kakao' ? 'https://accounts.kakao.com/login/simple/' : MANAGE),
  });
  assert.equal(r.result.result, 'stopped_click_guarded');
  assert.deepEqual(r.preventedTypes, ['pointerdown', 'mousedown', 'click'], 'click 이벤트 자체도 막는다');
  assert.equal(r.deleteClicks, 0);
  assert.equal(r.leftGuards, 0);
});

test('모의 DOM ⑪: 누르는 순간 인증번호 화면이면 가드 까닭이 need_password로 남는다(GC12)', async () => {
  const r = await runInMock({
    screen: (k) => (k === LOGIN ? { els: [kakaoBtn] } : null),
    dynamicText: (_els, st) => (st.dispatching ? '인증번호를 입력하세요' : null),
    onClick: () => MANAGE,
  });
  assert.equal(r.result.result, 'need_password');
  assert.equal(r.result.step, 'click_guard');
  assert.deepEqual(r.clicks, []);
});

test('모의 DOM ⑫: 본문 다른 곳의 「탈퇴」 안내와 role=button인 대상 자신은 막지 않는다(CC5)', async () => {
  const r = await runInMock({
    screen: (k) => (k === LOGIN ? { els: [{ ...kakaoBtn, roleButton: true }], text: '회원탈퇴 안내 · 고객센터' } : k === SIMPLE ? { els: [row('user@example.com')] } : null),
    onClick: (mark) => (mark === 'kakao' ? 'https://accounts.kakao.com/login/simple/' : MANAGE),
  });
  assert.equal(r.result.result, 'relogged');
  assert.deepEqual(r.clicks, ['kakao', 'row']);
});

test('세션 유지: byHost가 배열이면 Aside를 띄우기 전에 STATE_CORRUPT로 멈춘다(GC14 · CC4)', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: false, canStart: true, stdout: e.result('already') });
    const dir = path.join(e.t.dir, 'state');
    fs.mkdirSync(dir, { recursive: true });
    for (const bad of ['{"byHost": []}', '{"byHost": {"yuhobuilds.tistory.com": []}}']) {
      fs.writeFileSync(path.join(dir, 'state.json'), bad);
      await assert.rejects(() => T.runTistoryKeepalive(e.opts()), (err) => err.code === 'STATE_CORRUPT');
      assert.equal(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'), bad);
    }
    assert.deepEqual(e.calls, { run: 0, ensure: 0, wait: 0 }, 'Aside를 띄우지도 누르지도 않는다');
  } finally { e.t.cleanup(); }
});

test('세션 유지: 깨진 state.json(JSON · 배열 · 폴더)은 덮지 않고 STATE_CORRUPT로 멈춘다(GB11)', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, stdout: e.result('already') });
    const dir = path.join(e.t.dir, 'state');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'state.json');
    for (const bad of ['{"status": "need_password"', '[1,2]', 'null', '"x"']) {
      fs.writeFileSync(file, bad);
      await assert.rejects(() => T.runTistoryKeepalive(e.opts()), (err) => err.code === 'STATE_CORRUPT');
      assert.equal(fs.readFileSync(file, 'utf8'), bad, '기존 바이트 보존');
    }
    fs.rmSync(file);
    fs.mkdirSync(file);
    await assert.rejects(() => T.runTistoryKeepalive(e.opts()), (err) => err.code === 'STATE_CORRUPT');
    assert.ok(fs.statSync(file).isDirectory());
    fs.rmSync(file, { recursive: true });
    // 파일이 없을 때만 새로 시작한다
    const r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.status, 'already');
    assert.equal(T.readState(dir, { strict: true }).status, 'already');
    // 자체 잠금은 풀려 있다
    const l = OS잠금(path.join(dir, 'keepalive.lock.sqlite'));
    assert.equal(l.busy, undefined);
    l.풀기();
  } finally { e.t.cleanup(); }
});

test('세션 유지: 알림은 { ok: true }일 때만 성공 — undefined · {} 는 쿨다운을 쓰지 않는다(GB16 · CA5)', async () => {
  const e = keepaliveEnv();
  try {
    let reply;
    const sent = [];
    const o = () => e.opts({ log: () => {}, notifyImpl: async (t) => { sent.push(t); return reply; } });
    e.set({ alive: true, stdout: e.result('need_password') });
    for (const v of [undefined, {}, { ok: 1 }]) {
      reply = v;
      const r = await T.runTistoryKeepalive(o());
      assert.equal(r.notified, false, JSON.stringify(v));
      assert.equal(e.state().lastPasswordAlertAt, undefined);
      e.advance(3600_000);
    }
    reply = { ok: true };
    assert.equal((await T.runTistoryKeepalive(o())).notified, true);
    assert.equal(sent.length, 4);
  } finally { e.t.cleanup(); }
});

test('세션 유지: 성공 뒤 24시간 안에 다시 need_password면 쿨다운이 남아 또 울리지 않고, firstSeenAt은 처음 값 그대로(GB17)', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, stdout: e.result('need_password') });
    await T.runTistoryKeepalive(e.opts());
    const first = e.state().firstSeenAt;
    assert.equal(e.sent.length, 1);
    e.advance(2 * 3600_000);
    e.set({ alive: true, stdout: e.result('relogged') });
    await T.runTistoryKeepalive(e.opts());
    e.advance(2 * 3600_000);
    e.set({ alive: true, stdout: e.result('need_password') });
    await T.runTistoryKeepalive(e.opts());
    assert.equal(e.sent.length, 1, '성공으로 쿨다운을 지우지 않는다');
    assert.equal(e.state().firstSeenAt, first);
    assert.equal(e.state().byHost['yuhobuilds.tistory.com'].firstSeenAt, first);
  } finally { e.t.cleanup(); }
});

test('Aside 실행: Windows는 시간 초과 때 taskkill /PID /T /F로 트리를 끄고, close가 안 와도 3초 유예 뒤 끝내며 임시 파일을 지운다(GB14 · CB7)', async () => {
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const t = tmp();
  try {
    const kills = [];
    let child;
    const spawnImpl = (cmd, args, opts) => {
      child = new EventEmitter();
      child.pid = 4242;
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = () => {};
      child.spawnOpts = opts;
      return child;
    };
    const spawnSyncImpl = (cmd, args) => { kills.push([cmd, ...args]); return { status: 0 }; };
    const t0 = Date.now();
    const r = await T.runAsideScriptSafe({ accountId: ACC, scriptText: 'x', asideBin: 'C:\\aside\\aside.exe', platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, tmpRoot: t.dir, spawnImpl, spawnSyncImpl, timeoutMs: 50, closeGraceMs: 100 });
    assert.equal(r.timedOut, true);
    assert.equal(r.code, 124);
    assert.deepEqual(kills, [['C:\\Windows\\System32\\taskkill.exe', '/PID', '4242', '/T', '/F']]);
    assert.ok(child.stdout.destroyed && child.stderr.destroyed, '파이프를 끊는다');
    assert.ok(Date.now() - t0 < 3000);
    assert.equal(child.spawnOpts.detached, false);
    assert.deepEqual(fs.readdirSync(t.dir), [], '임시 폴더를 바로 지운다');
    // exit만 오고 close가 안 와도(손자가 파이프를 쥠) 유예 뒤 그 코드로 끝난다
    const p = T.runAsideScriptSafe({ accountId: ACC, scriptText: 'x', asideBin: '/x/aside', platform: 'linux', tmpRoot: t.dir, spawnImpl, spawnSyncImpl, timeoutMs: 10_000, closeGraceMs: 100 });
    child.stdout.write('SYNK_TISTORY_KEEPALIVE {"result":"already","step":"","ms":1}\n');
    setTimeout(() => child.emit('exit', 0, null), 20);
    const r2 = await p;
    assert.equal(r2.code, 0);
    assert.equal(r2.timedOut, false);
    assert.equal(T.parseResult(r2.stdout).result, 'already');
    assert.equal(child.spawnOpts.detached, true, 'POSIX는 그룹째 끌 수 있게 detached');
    assert.deepEqual(fs.readdirSync(t.dir), []);
  } finally { t.cleanup(); }
});

test('Aside 실행: POSIX 실제 프로세스 — 시간 초과면 그룹 SIGKILL로 손자까지 끈다(GB14)', { skip: process.platform === 'win32' && 'POSIX 전용' }, async () => {
  const t = tmp();
  let kidPid = null;
  try {
    const fakeJs = path.join(t.dir, 'hang.js');
    const pidFile = path.join(t.dir, 'kid.pid');
    fs.writeFileSync(fakeJs, `const cp = require('child_process'); const k = cp.spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'inherit' }); require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(k.pid)); setInterval(() => {}, 1000);`);
    const bin = path.join(t.dir, 'aside');
    fs.writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${fakeJs}" "$@"\n`, { mode: 0o755 });
    const work = path.join(t.dir, 'work');
    fs.mkdirSync(work);
    const r = await T.runAsideScriptSafe({ accountId: ACC, scriptText: 'x', asideBin: bin, tmpRoot: work, timeoutMs: 800, closeGraceMs: 500 });
    assert.equal(r.code, 124);
    kidPid = Number(fs.readFileSync(pidFile, 'utf8'));
    const alive = () => { try { process.kill(kidPid, 0); return true; } catch { return false; } };
    const until = Date.now() + 5000;
    while (alive() && Date.now() < until) await new Promise((res) => setTimeout(res, 100));
    assert.equal(alive(), false, '손자도 꺼졌다');
    assert.deepEqual(fs.readdirSync(work), []);
  } finally {
    if (kidPid) { try { process.kill(kidPid, 'SIGKILL'); } catch { /* 이미 끝 */ } }
    t.cleanup();
  }
});

// ───────────────────────── 12-08 계정 찾기 재시도 · 아침 점검 즉시 감지 ─────────────────────────

test('세션 유지: Aside 기동 직후 aside host profiles가 disconnected면 기다렸다 다시 묻고, 3회째 connected면 정상 진행한다(12-08)', async () => {
  const e = keepaliveEnv();
  try {
    let 물음 = 0;
    const 쉼 = [];
    e.set({ alive: false, canStart: true, stdout: e.result('already') });
    const r = await T.runTistoryKeepalive(e.opts({
      account: undefined,
      profileRetryDelayMs: 10,
      sleepImpl: async (ms) => { 쉼.push(ms); },
      spawnSyncImpl: () => { 물음 += 1; return { status: 0, stdout: `ACCOUNT  NAME  STATUS\nu0:${FAKE_UUID}  기본  ${물음 >= 3 ? 'connected' : 'disconnected'}\n` }; },
    }));
    assert.equal(r.status, 'already');
    assert.equal(물음, 3);
    assert.deepEqual(쉼, [10, 10]);
    assert.equal(e.calls.run, 1);
  } finally { e.t.cleanup(); }
});

test('세션 유지: 모든 재시도가 disconnected면 예전처럼 no_account로 적는다(12-08)', async () => {
  const e = keepaliveEnv();
  try {
    let 물음 = 0;
    e.set({ alive: true, stdout: e.result('already') });
    const r = await T.runTistoryKeepalive(e.opts({
      account: undefined,
      profileRetryDelayMs: 0,
      spawnSyncImpl: () => { 물음 += 1; return { status: 0, stdout: `u0:${FAKE_UUID}  기본  disconnected\n` }; },
    }));
    assert.equal(r.status, 'error');
    assert.equal(r.step, 'no_account');
    assert.equal(물음, 5, '처음 한 번 + 기본 4회 재시도');
    assert.equal(e.calls.run, 0);
    // 횟수를 주면 그만큼만 다시 묻는다
    물음 = 0;
    await T.runTistoryKeepalive(e.opts({ account: undefined, profileRetryCount: 1, sleepImpl: async () => {}, spawnSyncImpl: () => { 물음 += 1; return { status: 1, stdout: '' }; } }));
    assert.equal(물음, 2);
    // 동기 resolveCliAsideAccount는 예전처럼 한 번만 묻는다
    물음 = 0;
    assert.equal(T.resolveCliAsideAccount({ env: {}, spawnSyncImpl: () => { 물음 += 1; return { status: 0, stdout: '' }; } }), null);
    assert.equal(물음, 1);
  } finally { e.t.cleanup(); }
});

test('아침 점검: 티스토리 no_account · bad_account는 연속 2회면 바로 알리고, 다른 오류는 예전처럼 3회부터(12-08)', () => {
  const t = tmp();
  try {
    const f = path.join(t.dir, 'state.json');
    const 지금 = new Date('2026-12-06T09:00:00Z');
    const 쓰기 = (v) => fs.writeFileSync(f, JSON.stringify({ lastOkAt: '2026-12-06T00:15:00Z', ...v }));
    쓰기({ status: 'error', step: 'no_account', consecutiveFailures: 2, consecutiveAccountFailures: 2 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), ['티스토리 세션 유지 계정 찾기 실패(연속 2회, no_account)']);
    쓰기({ status: 'error', step: 'bad_account', consecutiveFailures: 4, consecutiveAccountFailures: 4 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), ['티스토리 세션 유지 계정 찾기 실패(연속 4회, bad_account)']);
    쓰기({ status: 'error', step: 'no_account', consecutiveFailures: 1, consecutiveAccountFailures: 1 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), []);
    쓰기({ status: 'error', step: 'timeout', consecutiveFailures: 2 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), []);
    쓰기({ status: 'error', step: 'timeout', consecutiveFailures: 3 });
    assert.match(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 })[0], /연속 실패 3회/);
  } finally { t.cleanup(); }
});

// ───────────────────────── GPT 6.2 r1 GA2 · GA4 ─────────────────────────

test('GA2 세션 유지: 프로필 재시도 대기 중 네이버 클립 잠금이 생기면 계정을 찾아도 실행하지 않고 busy_clip으로 양보한다', async () => {
  const e = keepaliveEnv();
  try {
    let 물음 = 0;
    const lock = e.opts().clipLockPath;
    e.set({ alive: true, stdout: e.result('already') });
    const r = await T.runTistoryKeepalive(e.opts({
      account: undefined,
      nowImpl: () => Date.now(),
      profileRetryDelayMs: 10,
      sleepImpl: async () => { fs.writeFileSync(lock, '{}'); }, // 기다리는 사이 네이버 클립이 잠금을 잡는다
      spawnSyncImpl: () => { 물음 += 1; return { status: 0, stdout: `u0:${FAKE_UUID}  기본  ${물음 >= 2 ? 'connected' : 'disconnected'}\n` }; },
    }));
    assert.equal(물음, 2);
    assert.equal(r.status, 'busy_clip');
    assert.equal(r.exitCode, 0);
    assert.equal(e.calls.run, 0);
  } finally { e.t.cleanup(); }
});

test('GA2 세션 유지: profileRetryBudgetMs를 넘기면 남은 재시도를 그만두고 no_account로 끝난다', async () => {
  const e = keepaliveEnv();
  try {
    let 시계 = Date.parse('2026-12-06T00:15:00Z');
    let 물음 = 0;
    const 쉼 = [];
    e.set({ alive: true, stdout: e.result('already') });
    const r = await T.runTistoryKeepalive(e.opts({
      account: undefined,
      nowImpl: () => 시계,
      profileRetryCount: 4,
      profileRetryDelayMs: 100,
      profileRetryBudgetMs: 20_000,
      sleepImpl: async (ms) => { 쉼.push(ms); 시계 += ms; },
      spawnSyncImpl: () => { 물음 += 1; 시계 += 15_000; return { status: 0, stdout: `u0:${FAKE_UUID}  기본  disconnected\n` }; }, // 조회마다 15초 시간 초과
    }));
    assert.equal(r.status, 'error');
    assert.equal(r.step, 'no_account');
    assert.equal(물음, 2, '15초 + 15.1초에서 한도 20초를 넘겨 멈춘다(기본 5회까지 가지 않는다)');
    assert.deepEqual(쉼, [100]);
    assert.equal(e.calls.run, 0);
    // 직접 호출: 첫 조회는 늘 하고, 한도 0이면 쉬지 않고 null
    물음 = 0;
    쉼.length = 0;
    const 답 = await T.resolveCliAsideAccountAsync({ env: {}, profileRetryBudgetMs: 0, nowImpl: () => 0, sleepImpl: async (ms) => { 쉼.push(ms); }, spawnSyncImpl: () => { 물음 += 1; return { status: 1, stdout: '' }; } });
    assert.equal(답, null);
    assert.equal(물음, 1);
    assert.deepEqual(쉼, []);
  } finally { e.t.cleanup(); }
});

function ga4Env() {
  const e = keepaliveEnv();
  let 다음 = { stdout: e.result('already'), timedOut: false };
  const base = e.opts();
  const opts = (extra = {}) => e.opts({
    asideImpl: {
      ...base.asideImpl,
      runAsideScript: async () => { e.calls.run += 1; return { code: 0, stdout: 다음.stdout, stderr: '', timedOut: 다음.timedOut }; },
    },
    ...extra,
  });
  e.set({ alive: true });
  return { ...e, opts, 다음: (v) => { 다음 = v; } };
}
const 계정없음 = { account: undefined, profileRetryCount: 0, spawnSyncImpl: noCli };

test('GA4 세션 유지: timeout 1회 뒤 no_account 1회는 consecutiveFailures 2지만 계정 실패는 1회라 아침 점검이 알리지 않는다', async () => {
  const e = ga4Env();
  try {
    let r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.status, 'already');
    e.advance(60_000);
    e.다음({ stdout: '', timedOut: true });
    r = await T.runTistoryKeepalive(e.opts());
    assert.equal(r.step, 'timeout');
    assert.equal(e.state().consecutiveAccountFailures, 0);
    e.advance(60_000);
    r = await T.runTistoryKeepalive(e.opts(계정없음));
    assert.equal(r.step, 'no_account');
    const s = e.state();
    assert.equal(s.consecutiveFailures, 2);
    assert.equal(s.consecutiveAccountFailures, 1);
    assert.equal(s.byHost['yuhobuilds.tistory.com'].consecutiveAccountFailures, 1);
    const 지금 = new Date(Date.parse(s.lastRunAt) + 3600_000);
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: path.join(e.t.dir, 'state', 'state.json'), 지금 }), []);
  } finally { e.t.cleanup(); }
});

test('GA4 세션 유지: no_account 2회 연속이면 계정 실패 2회로 아침 점검이 알리고, 양보는 덮지 않으며 성공하면 0으로 돌아간다', async () => {
  const e = ga4Env();
  try {
    await T.runTistoryKeepalive(e.opts());
    e.advance(60_000);
    await T.runTistoryKeepalive(e.opts(계정없음));
    e.advance(60_000);
    // 자체 잠금 양보(busy)는 계정 실패 칸을 덮지 않는다
    const lock = OS잠금(path.join(e.t.dir, 'state', 'keepalive.lock.sqlite'), { 기다림ms: 0 });
    try { assert.equal((await T.runTistoryKeepalive(e.opts(계정없음))).status, 'busy'); } finally { lock.풀기(); }
    assert.equal(e.state().consecutiveAccountFailures, 1);
    e.advance(60_000);
    const r = await T.runTistoryKeepalive(e.opts(계정없음));
    assert.equal(r.consecutiveAccountFailures, 2);
    const s = e.state();
    assert.equal(s.consecutiveAccountFailures, 2);
    const f = path.join(e.t.dir, 'state', 'state.json');
    const 지금 = new Date(Date.parse(s.lastRunAt) + 3600_000);
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), ['티스토리 세션 유지 계정 찾기 실패(연속 2회, no_account)']);
    e.advance(60_000);
    e.다음({ stdout: e.result('relogged'), timedOut: false });
    await T.runTistoryKeepalive(e.opts());
    assert.equal(e.state().consecutiveAccountFailures, 0);
  } finally { e.t.cleanup(); }
});

test('GA4 아침 점검: consecutiveAccountFailures가 없는 옛 state.json은 「계정 찾기 연속」으로 과장하지 않고 전체 연속 실패로 알린다', () => {
  const t = tmp();
  try {
    const f = path.join(t.dir, 'state.json');
    const 지금 = new Date('2026-12-06T09:00:00Z');
    const 쓰기 = (v) => fs.writeFileSync(f, JSON.stringify({ lastOkAt: '2026-12-06T00:15:00Z', ...v }));
    쓰기({ status: 'error', step: 'no_account', consecutiveFailures: 2 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), ['티스토리 세션 유지 계정 찾기 실패(no_account, 연속 실패 2회)']);
    쓰기({ status: 'error', step: 'bad_account', consecutiveFailures: 3 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), ['티스토리 세션 유지 계정 찾기 실패(bad_account, 연속 실패 3회)']);
    쓰기({ status: 'error', step: 'no_account', consecutiveFailures: 1 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), []);
    // 새 판: 계정 실패 1회면 전체 실패가 2회여도 계정 경보는 없다
    쓰기({ status: 'error', step: 'no_account', consecutiveFailures: 2, consecutiveAccountFailures: 1 });
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: f, 지금 }), []);
  } finally { t.cleanup(); }
});

/** 업그레이드 직전 판 state.json — consecutiveAccountFailures 키가 아예 없다(최상위 요약 + 호스트 칸 둘 다). */
function 옛상태쓰기(e, step) {
  const 칸 = { status: 'error', step, consecutiveFailures: 1, lastOkAt: '2026-12-05T18:15:00Z', lastRunAt: '2026-12-06T00:00:00Z' };
  fs.mkdirSync(path.join(e.t.dir, 'state'), { recursive: true });
  fs.writeFileSync(path.join(e.t.dir, 'state', 'state.json'), JSON.stringify({ blogHost: 'yuhobuilds.tistory.com', ...칸, byHost: { 'yuhobuilds.tistory.com': { ...칸 } } }));
}

test('r2 GA1 세션 유지: 옛 state.json이 no_account 1회였다가 no_account가 한 번 더 나면 계정 실패 2회로 이어 세어 아침 점검이 바로 알린다', async () => {
  const e = ga4Env();
  try {
    옛상태쓰기(e, 'no_account');
    const r = await T.runTistoryKeepalive(e.opts(계정없음));
    assert.equal(r.status, 'error');
    assert.equal(r.step, 'no_account');
    assert.equal(r.consecutiveAccountFailures, 2);
    const s = e.state();
    assert.equal(s.consecutiveFailures, 2);
    assert.equal(s.consecutiveAccountFailures, 2);
    assert.equal(s.byHost['yuhobuilds.tistory.com'].consecutiveAccountFailures, 2);
    const 지금 = new Date(Date.parse(s.lastRunAt) + 3600_000);
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: path.join(e.t.dir, 'state', 'state.json'), 지금 }), ['티스토리 세션 유지 계정 찾기 실패(연속 2회, no_account)']);
  } finally { e.t.cleanup(); }
});

test('r2 GA1 세션 유지: 옛 state.json이 timeout 1회였다가 no_account가 나면 계정 실패는 1회라 아침 점검이 알리지 않는다', async () => {
  const e = ga4Env();
  try {
    옛상태쓰기(e, 'timeout');
    const r = await T.runTistoryKeepalive(e.opts(계정없음));
    assert.equal(r.step, 'no_account');
    assert.equal(r.consecutiveAccountFailures, 1);
    const s = e.state();
    assert.equal(s.consecutiveFailures, 2);
    assert.equal(s.consecutiveAccountFailures, 1);
    assert.equal(s.byHost['yuhobuilds.tistory.com'].consecutiveAccountFailures, 1);
    const 지금 = new Date(Date.parse(s.lastRunAt) + 3600_000);
    assert.deepEqual(아침점검.티스토리세션건강점검({ 상태파일: path.join(e.t.dir, 'state', 'state.json'), 지금 }), []);
  } finally { e.t.cleanup(); }
});

test('r2 GA2 resolveCliAsideAccountAsync: 조회 15초 + 쉼 2.5초 + 조회 7초(24.5초)면 25초 한도 안이라도 3차 조회를 시작하지 않는다', async () => {
  const disconnected = { status: 0, stdout: `u0:${FAKE_UUID}  기본  disconnected\n` };
  // GPT 재현 사례 그대로
  let 시계 = 0;
  let 물음 = 0;
  const 쉼 = [];
  const 조회시간 = [15_000, 7_000, 1_000, 1_000, 1_000];
  let 답 = await T.resolveCliAsideAccountAsync({
    env: {}, profileRetryCount: 4, profileRetryDelayMs: 2_500, profileRetryBudgetMs: 25_000,
    nowImpl: () => 시계,
    sleepImpl: async (ms) => { 쉼.push(ms); 시계 += ms; },
    spawnSyncImpl: () => { 시계 += 조회시간[물음]; 물음 += 1; return disconnected; },
  });
  assert.equal(답, null);
  assert.equal(물음, 2, '24.5초에서 2.5초를 더 쉬면 한도 25초에 닿으므로 3차 조회는 없다');
  assert.deepEqual(쉼, [2_500]);
  assert.equal(시계, 24_500);
  // sleep이 OS 타이머 지연으로 길어져 쉰 직후 한도를 넘기면 추가 조회 없이 null
  시계 = 0;
  물음 = 0;
  쉼.length = 0;
  답 = await T.resolveCliAsideAccountAsync({
    env: {}, profileRetryCount: 4, profileRetryDelayMs: 2_500, profileRetryBudgetMs: 25_000,
    nowImpl: () => 시계,
    sleepImpl: async (ms) => { 쉼.push(ms); 시계 += ms + 10_000; }, // 2.5초를 부탁했는데 12.5초 쉼
    spawnSyncImpl: () => { 시계 += 15_000; 물음 += 1; return disconnected; },
  });
  assert.equal(답, null);
  assert.equal(물음, 1, '쉰 뒤 27.5초 — 한도를 넘겼으니 2차 조회를 하지 않는다');
  assert.deepEqual(쉼, [2_500]);
});

// ───────────────────────── 프로필 연결(12-25) ─────────────────────────
const 회차 = (stdout, stderr = '', timedOut = false) => ({ code: stdout ? 0 : 1, stdout, stderr, timedOut });
const 안붙음 = `Error: Aside Browser profile for account u0 — a***@example.com ("Profile 0") is not connected to the daemon. ${ACC}`;
const 결과줄 = (result, step) => `SYNK_TISTORY_KEEPALIVE ${JSON.stringify({ result, step, ms: 45_000 })}\n`;

test('세션 유지: 프로필이 붙은 뒤에 돌리고, 누르기 전에 끊긴 회차는 다시 해서 마친다', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, runs: [회차('', 안붙음), 회차(결과줄('stopped_error', 'navigate')), 회차(e.result('already'))] });
    const r = await T.runTistoryKeepalive(e.opts());
    assert.deepEqual([r.status, r.exitCode], ['already', 0]);
    assert.deepEqual([e.calls.wait, e.calls.run], [3, 3], '시도마다 연결부터 다시 본다');
    const h = e.state().byHost['yuhobuilds.tistory.com'];
    assert.equal(h.consecutiveFailures, 0);
    assert.deepEqual(h.recent.map((x) => [x.status, x.step]), [['already', 'x']]);
  } finally { e.t.cleanup(); }
});

test('세션 유지: 세 번 모두 끊기면 실패 한 번으로 적고, Aside가 낸 까닭을 계정과 이메일 없이 남긴다', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, runs: [회차('', '', true), 회차('', 'Error: Could not connect to Aside at http://127.0.0.1:21420'), 회차('', 안붙음)] });
    const r = await T.runTistoryKeepalive(e.opts());
    assert.deepEqual([r.status, r.step, r.exitCode, r.consecutiveFailures], ['error', 'profile_offline', 1, 1]);
    assert.equal(e.calls.run, 3);
    const [last] = e.state().byHost['yuhobuilds.tistory.com'].recent;
    assert.match(last.detail, /not connected to the daemon/);
    assert.doesNotMatch(last.detail, /@|[0-9a-f]{8}-/);
    for (const [run, step] of [[회차('', '', true), 'timeout'], [회차('', 'Error: Timed out after 120000ms'), 'timeout'],
      [회차('', 'Error: Could not connect to Aside'), 'daemon_offline'], [회차(''), 'no_result']]) {
      e.set({ alive: true, runs: [run, run, run] });
      assert.equal((await T.runTistoryKeepalive(e.opts({ noNotify: true }))).step, step);
    }
    for (let i = 0; i < 12; i += 1) { e.set({ alive: true, stdout: e.result('already') }); await T.runTistoryKeepalive(e.opts()); }
    assert.equal(e.state().byHost['yuhobuilds.tistory.com'].recent.length, 12, '최근 열두 회차만 남긴다');
  } finally { e.t.cleanup(); }
});

test('세션 유지: 화면을 본 회차는 결과가 나쁘더라도 다시 하지 않는다', async () => {
  const e = keepaliveEnv();
  try {
    for (const [result, step] of [['need_password', 'relogin_password'], ['stopped_rows', 'account_row'], ['stopped_error', 'landing']]) {
      e.calls.run = 0;
      e.set({ alive: true, runs: [회차(결과줄(result, step)), 회차(e.result('already'))] });
      const r = await T.runTistoryKeepalive(e.opts({ noNotify: true }));
      assert.deepEqual([r.status, r.step, e.calls.run], [result, step, 1]);
    }
  } finally { e.t.cleanup(); }
});

test('세션 유지: 프로필이 끝내 안 붙으면 돌리지 않고, 알림은 껐다 켜라고 알려 준다', async () => {
  const e = keepaliveEnv();
  try {
    e.set({ alive: true, offline: true });
    for (let i = 1; i <= 3; i += 1) {
      const r = await T.runTistoryKeepalive(e.opts());
      assert.deepEqual([r.status, r.step, r.consecutiveFailures], ['error', 'profile_offline', i]);
    }
    assert.equal(e.calls.run, 0);
    assert.equal(e.sent.length, 1);
    assert.match(e.sent[0].text, /껐다 켜면 풀려요/);
    // 스스로 켜지 말라고 하면 연결을 기다릴 때도 켜지 않는다
    e.set({ alive: true, ensureAgain: true, stdout: e.result('already') });
    assert.equal((await T.runTistoryKeepalive(e.opts({ noAutoStart: true }))).status, 'already');
    assert.equal(e.calls.ensure, 0);
    e.set({ alive: true, ensureAgain: true, canStart: false });
    assert.equal((await T.runTistoryKeepalive(e.opts())).step, 'daemon_offline');
    assert.equal(e.calls.ensure, 1);
  } finally { e.t.cleanup(); }
});

test('세션 유지: 바깥 한도는 안에서 다시 해 보는 시간보다 길다', () => {
  const ps1 = fs.readFileSync(path.join(__dirname, '..', 'tools', '티스토리세션예약설치.ps1'), 'utf8');
  const 바깥 = Number(/--한도 (\d+) /.exec(ps1)[1]);
  const 예약 = Number(/-ExecutionTimeLimit \(New-TimeSpan -Minutes (\d+)\)/.exec(ps1)[1]);
  assert.ok(바깥 * 1000 >= T.RUN_BUDGET_MS + T.SCRIPT_TIMEOUT_MS + 60_000, `${바깥}초`);
  assert.ok(예약 * 60 > 바깥, `${예약}분`);
});
