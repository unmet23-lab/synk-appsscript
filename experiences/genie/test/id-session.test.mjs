import test from 'node:test';
import assert from 'node:assert/strict';
import { createIdSession, pageIdSession } from '../public/id-session.mjs';
import { GenieCloudAdapter } from '../public/cloud-adapter.mjs';

const apiBase = 'https://engine.invalid/functions/v1/synk-genie';
const authUrl = 'https://project.invalid';
const apikey = 'synthetic-publishable-key';
const ownerA = '00000000-1111-4222-8333-aaaaaaaaaaaa', ownerB = '00000000-1111-4222-8333-bbbbbbbbbbbb';
const session = (name, token = name) => ({ user: { id: 'auth-' + name }, access_token: 'synthetic-' + token });

function fixture(initial, resolveOwner = async () => Response.json({ owner: ownerA }), replace = {}, timeoutMs = 8000) {
  let notify, stopped = false;
  const storage = new Map(), calls = [];
  const auth = {
    getSession: async () => ({ data: { session: initial } }),
    onAuthStateChange(cb) { notify = cb; return { data: { subscription: { unsubscribe() { stopped = true; } } } }; },
    ...replace,
  };
  const options = {
    timeoutMs,
    storage: { setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) },
    createClient(url, publicKey, options) {
      assert.equal(url, authUrl);
      assert.equal(publicKey, apikey);
      assert.equal(options.auth.detectSessionInUrl, false);
      assert.equal(options.auth.autoRefreshToken, true);
      assert.equal(options.auth.storageKey, undefined);
      return { auth };
    },
    fetcher(url, request) {
      assert.equal(url, apiBase + '/session');
      assert.equal(request.redirect, 'error');
      assert.equal(request.headers.apikey, apikey);
      calls.push(request.headers.Authorization);
      return resolveOwner(request);
    },
  };
  const provider = createIdSession({ apiBase, authUrl, apikey }, options);
  return { provider, calls, emit: (event, s) => notify(event, s), stopped: () => stopped, storage };
}
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { resolve, promise }; }
async function settle() { await new Promise(resolve => setImmediate(resolve)); }

test('첫 로그인은 계정 포털이 SYNK ID를 연결하는 동안만 확인을 재시도한다', {timeout:4000}, async () => {
  let linked = false;
  const f = fixture(null, async () => linked
    ? Response.json({owner:ownerA})
    : Response.json({error:'SYNK_ID_REQUIRED'},{status:403}));
  await f.provider.open();
  const authenticated = new Promise(resolve => f.provider.subscribeSession(() => {
    if (f.provider.status === 'authenticated') resolve();
  }));
  f.emit('SIGNED_IN', session('a'));
  await settle();
  assert.equal(f.provider.status,'checking');
  assert.throws(() => f.provider.getSession());
  linked = true;
  await authenticated;
  assert.deepEqual(f.calls,['Bearer synthetic-a','Bearer synthetic-a']);
  assert.deepEqual(f.provider.getSession(),{owner:ownerA,accessToken:'synthetic-a'});
  f.provider.dispose();
});

test('계정 연결을 기다리는 동안 로그아웃하면 이전 토큰으로 재요청하지 않는다', async () => {
  let signal;
  const f = fixture(null, async req => {
    signal = req.signal;
    return Response.json({error:'SYNK_ID_REQUIRED'},{status:403});
  });
  await f.provider.open();
  f.emit('SIGNED_IN', session('a'));
  await settle();
  f.emit('SIGNED_OUT', null);
  assert.equal(signal.aborted,true);
  await new Promise(resolve => setTimeout(resolve,350));
  assert.equal(f.provider.getSession(),null);
  assert.equal(f.calls.length,1);
  f.provider.dispose();
});

test('다른 계정을 연결하는 동안 이전 계정 권한을 닫고 새 토큰만 확인한다', {timeout:4000}, async () => {
  let linked = false, firstSignal;
  const waiting = deferred();
  const f = fixture(session('a'), async req => {
    const token = req.headers.Authorization;
    if (token === 'Bearer synthetic-a') return Response.json({owner:ownerA});
    if (token === 'Bearer synthetic-b') { firstSignal = req.signal; waiting.resolve(); }
    return linked && token === 'Bearer synthetic-b-new'
      ? Response.json({owner:ownerB})
      : Response.json({error:'SYNK_ID_REQUIRED'},{status:403});
  });
  await f.provider.open();
  const authenticated = new Promise(resolve => f.provider.subscribeSession(() => {
    if (f.provider.status === 'authenticated') resolve();
  }));
  f.emit('SIGNED_IN', session('b'));
  await waiting.promise;
  assert.equal(f.provider.status,'checking');
  assert.throws(() => f.provider.getSession());
  linked = true;
  f.emit('TOKEN_REFRESHED', session('b','b-new'));
  await authenticated;
  assert.equal(firstSignal.aborted,true);
  assert.deepEqual(f.calls,['Bearer synthetic-a','Bearer synthetic-b','Bearer synthetic-b-new']);
  assert.deepEqual(f.provider.getSession(),{owner:ownerB,accessToken:'synthetic-b-new'});
  f.provider.dispose();
});

test('계정이 연결되지 않으면 전체 확인 시간 안에 종료하고 토큰을 사용하지 않는다', async () => {
  const f = fixture(session('a'), async () => Response.json({error:'SYNK_ID_REQUIRED'},{status:403}), {}, 60);
  await assert.rejects(f.provider.open(),/SYNK_ID_SESSION_UNAVAILABLE/);
  assert.equal(f.provider.status,'error');
  assert.equal(f.calls.length,1);
  assert.throws(() => f.provider.getSession());
  f.provider.dispose();
});

test('공식 중앙 세션을 계정 번호로 검증하고 같은 주인의 토큰 갱신만 조용히 반영한다', async () => {
  const f = fixture(session('a'));
  await f.provider.open();
  assert.deepEqual(f.provider.getSession(), { owner: ownerA, accessToken: 'synthetic-a' });
  let notices = 0;
  f.provider.subscribeSession(() => notices++);
  f.emit('TOKEN_REFRESHED', session('a', 'renewed'));
  await settle();
  assert.deepEqual(f.provider.getSession(), { owner: ownerA, accessToken: 'synthetic-renewed' });
  assert.equal(notices, 0);
  assert.deepEqual(f.calls, ['Bearer synthetic-a', 'Bearer synthetic-renewed']);
  assert.equal(f.storage.size, 0);
});
test('세션 없음과 중앙 오류를 구분하며 계정 확인 실패는 게스트로 돌아가지 않는다', async () => {
  const guest = fixture(null);
  await guest.provider.open();
  assert.equal(guest.provider.getSession(), null);
  assert.equal(guest.calls.length, 0);
  for (const status of [401, 403, 503]) {
    const f = fixture(session('a'), async () => new Response(null, { status }));
    await assert.rejects(f.provider.open());
    assert.throws(() => f.provider.getSession());
    assert.equal(f.provider.status, 'error');
    assert.equal(f.calls.length,1);
  }
  const f = fixture(null, undefined, { getSession: async () => ({ data: { session: null }, error: new Error('storage error') }) });
  const opening = f.provider.open();
  f.emit('INITIAL_SESSION', null);
  await assert.rejects(opening);
  assert.throws(() => f.provider.getSession());
});
test('정상 로그아웃과 계정 전환이 이전 주인의 늦은 확인 응답보다 우선한다', async () => {
  const late = deferred();
  const f = fixture(session('a'), async request => request.headers.Authorization === 'Bearer synthetic-b'
    ? (await late.promise).clone() : Response.json({ owner: ownerA }));
  await f.provider.open();
  f.emit('SIGNED_IN', session('b'));
  assert.throws(() => f.provider.getSession());
  f.emit('SIGNED_OUT', null);
  late.resolve(Response.json({ owner: ownerB }));
  await settle();
  assert.equal(f.provider.getSession(), null);
  f.emit('SIGNED_IN', session('b'));
  await settle();
  assert.equal(f.provider.getSession().owner, ownerB);
  f.provider.dispose();
  assert.ok(f.stopped());
  assert.throws(() => f.provider.getSession());
});
test('부팅 중 새 인증 알림 뒤 도착한 이전 getSession 결과를 버린다', async () => {
  const old = deferred();
  const f = fixture(null, async () => Response.json({ owner: ownerB }), { getSession: () => old.promise });
  const ready = f.provider.open();
  f.emit('SIGNED_IN', session('b'));
  old.resolve({ data: { session: null } });
  await ready;
  assert.equal(f.provider.getSession().owner, ownerB);
  assert.equal(f.calls.length, 1);
});

test('같은 주인의 토큰 확인이 잠시 실패하고 옛 요청이 401이어도 미전송 변경은 새 토큰으로 이어 보낸다', async () => {
  let available = false;
  const f = fixture(session('a'), async req => req.headers.Authorization.endsWith('renewed') && !available
    ? new Response(null, {status: 503}) : Response.json({ owner: ownerA }));
  await f.provider.open();
  const oldPush = deferred(), started = deferred(), seen = [];
  const adapter = new GenieCloudAdapter(f.provider, { fetcher: async (url, req) => {
    const pushed = url.endsWith('/push');
    const events = pushed ? JSON.parse(req.body).events : [];
    if (pushed) {
      seen.push([req.headers.Authorization, events.map(e => e.id)]);
      if (seen.length === 1) { started.resolve(); return oldPush.promise; }
    }
    return Response.json({ owner: ownerA, server_rev: pushed ? 1 : 0, reset_rev: 0, full: true, events });
  } });
  await adapter.connect();
  function add(id) {
    const {rev, settings, events} = adapter.load();
    assert.equal(adapter.save({ events: [...events, { id, seq: events.length + 1 }], settings }, rev).ok, true);
  }
  add('pending-before-refresh');
  const sending = adapter.sync();
  await started.promise;
  f.emit('TOKEN_REFRESHED', session('a', 'renewed'));
  await settle();
  assert.equal(f.provider.status, 'offline');
  oldPush.resolve(Response.json({ error: 'UNAUTHORIZED' }, { status: 401 }));
  await assert.rejects(sending);
  add('added-while-offline');
  await assert.rejects(adapter.sync());
  assert.equal(adapter.ready, true);
  assert.equal(seen.length, 1);
  available = true;
  await adapter.sync();
  assert.equal(f.provider.status, 'authenticated');
  assert.deepEqual(seen[1], ['Bearer synthetic-renewed', ['pending-before-refresh','added-while-offline']]);
  assert.deepEqual([...adapter.pending], []);
});

test('같은 주인의 새 토큰을 중앙이 명시적으로 거부하면 이전 검증 상태도 닫는다', async () => {
  const f = fixture(session('a'), async req => req.headers.Authorization.endsWith('revoked')
    ? Response.json({error:'SYNK_ID_REQUIRED'},{status:403}) : Response.json({ owner: ownerA }));
  await f.provider.open();
  f.emit('TOKEN_REFRESHED', session('a', 'revoked'));
  await settle();
  assert.equal(f.provider.status, 'error');
  assert.throws(() => f.provider.getSession());
  await assert.rejects(f.provider.sessionForRequest());
  assert.equal(f.calls.length,2);
});
test('토큰 갱신에서 서버가 소유자 없는 200 응답을 주면 계정 확인 오류를 표시한다', async () => {
  for (const invalid of [null, {owner: [ownerA]}]) {
    const f = fixture(session('a'), async req => Response.json(
      req.headers.Authorization.endsWith('renewed') ? invalid : {owner: ownerA},
    ));
    await f.provider.open();
    f.emit('TOKEN_REFRESHED', session('a', 'renewed'));
    await settle();
    assert.equal(f.provider.status, 'error');
    assert.throws(() => f.provider.getSession());
    await assert.rejects(f.provider.sessionForRequest());
    f.provider.dispose();
  }
});
test('메타 없는 로컬 앱과 설정 일부 누락을 구분한다', () => {
  const doc = value => ({ querySelector: sel => value[sel] ? { content: value[sel] } : null });
  assert.equal(pageIdSession(doc({})), null);
  assert.throws(() => pageIdSession(doc({ 'meta[name="genie-auth-url"]': authUrl })));
  let sdkCalls = 0;
  const blocked = new Error('storage unavailable');
  assert.throws(() => createIdSession({ apiBase, authUrl, apikey }, {
    createClient() { sdkCalls++; },
    storage: { setItem() { throw blocked; } },
  }), error => error === blocked);
  assert.equal(sdkCalls, 0);
});
