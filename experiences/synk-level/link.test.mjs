// /level/에서 SYNK ID로 선생님을 부르는 통로(lib/link.mjs)와 로그인하고 돌아오는 길
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLink } from './lib/link.mjs';
import { createTeacher } from './lib/teacher.mjs';
import { finishLevelLogin, LEVEL_HOME, LEVEL_INTENT, LEVEL_SESSION, levelIntent } from '../synk-account/src/level-login.mjs';
import { createWorldAccount } from '../synk-world-app/world-account.mjs';
import worldApp from '../../tools/synk-id/world-app-public-provision.cjs';
import accountScreen from '../../tools/synk-id/world-public-provision.cjs';

const T = 1_800_000_000_000, HOUR = 3600000, PAGE = 'https://synk.im/level/';
// 두 화면의 공개 설정은 돌아올 주소만 다르다. /level/은 계정 화면의 것(/account/config.json)을, /world/는 제 것(world-config.json)을 읽는다
const CALLBACK = accountScreen.CALLBACK;
const settings = (redirectUri) => ({ version: 1, supabaseUrl: 'https://auth.example.test', supabasePublishableKey: 'sb_publishable_synthetic', portalUrl: 'https://synk.im/id/', clients: { world: { clientId: 'world-web', redirectUri } } });
const CONFIG = settings(CALLBACK);
/** 같은 탭에서 /world/를 연다. seen에는 그 화면이 서버에 낸 토큰이 쌓인다 */
function openWorld(tab, { url = worldApp.CALLBACK, fetcher, go = () => {}, seen = [] } = {}) {
  const id = '11111111-1111-4111-8111-111111111111';
  return createWorldAccount({ config: settings(worldApp.CALLBACK), storage: tab, fetcher, bridge: null, getUrl: () => url, replaceUrl: (next) => { url = next; }, navigate: go,
    accountFactory: ({ getAccessToken }) => ({ load: async () => { seen.push(getAccessToken()); return { ok: true, account: { synk_user_id: id, status: 'active' }, sessions: [] }; } }) });
}
const memory = (session) => {
  const map = new Map(session === undefined ? [] : [[LEVEL_SESSION, typeof session === 'string' ? session : JSON.stringify(session)]]);
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); }, removeItem: (key) => { map.delete(key); }, map };
};
const reply = (status, data) => ({ ok: status < 300, status, json: async () => { if (data === undefined) throw new SyntaxError('빈 답'); return data; } });
const live = (more = {}) => ({ access_token: 'token-1', refresh_token: 'renew-1', expires_at: Date.now() + HOUR, ...more });
const kept = (tab) => JSON.parse(tab.getItem(LEVEL_SESSION));

/** answers: 함수를 부를 때마다 차례로 줄 답, tokens: 토큰을 새로 받을 때의 답. 글자면 그 이름의 새 토큰이다 */
function make({ session, answers = [], tokens = [], config = CONFIG, tab = memory(session), ...more } = {}) {
  const calls = [], gone = [];
  const fetcher = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/account/config.json')) { if (config instanceof Error) throw config; return config ? reply(200, config) : reply(404, null); }
    const next = (String(url).endsWith('/auth/v1/oauth/token') ? tokens : answers).shift(), made = typeof next === 'function' ? await next(options) : next;
    if (made instanceof Error) throw made;
    return typeof made === 'string' ? reply(200, { access_token: made, expires_in: 3600 }) : made ?? reply(200, { ok: true });
  };
  const link = createLink({ tab: () => tab, fetcher, base: () => PAGE, go: (url) => { gone.push(url); }, ...more });
  const to = (part) => calls.filter((c) => c.url.includes(part));
  return { link, tab, calls, gone, sent: () => to('/functions/v1/'), renewed: () => to('/oauth/token') };
}

test('로그인하지 않았으면 아무 데도 묻지 않고 로그인이 필요하다고 답한다', async () => {
  const m = make();
  assert.equal(m.link.signedIn(), false);
  assert.deepEqual(await m.link.post('world-teacher', { action: 'status' }), { status: 401, data: null });
  assert.equal(m.calls.length, 0);
  const t = createTeacher({ post: m.link.post, hash: { teacher: 'T', essay: 'E' } });
  assert.deepEqual(await t.open(), { fix: false, talk: false, essay: false });
  assert.deepEqual(await t.fixer('u13-3')(['글']), { way: 'own', why: 'login', login: true });
});

test('두 함수를 SYNK LEVEL의 이름표로 부르고, 토큰은 머리에만 싣는다. 모르는 곳으로는 보내지 않는다', async () => {
  const m = make({ session: live(), answers: [reply(200, { ok: true, open: {} }), reply(200, { ok: true })] });
  assert.equal(m.link.signedIn(), true);
  assert.deepEqual(await m.link.post('world-teacher', { action: 'status' }), { status: 200, data: { ok: true, open: {} } });
  await m.link.post('world-writing', { action: 'status', bank_hash: 'E' });
  assert.deepEqual(m.sent().map((c) => c.url), ['https://auth.example.test/functions/v1/world-teacher', 'https://auth.example.test/functions/v1/world-writing/feedback']);
  const { options } = m.sent()[1];
  assert.deepEqual(options.headers, { apikey: 'sb_publishable_synthetic', Authorization: 'Bearer token-1', 'Content-Type': 'application/json', 'X-SYNK-Product': 'world', 'X-SYNK-Contract': '1', 'X-SYNK-App-Version': '1.0.0' });
  assert.deepEqual([options.method, options.credentials, options.cache, options.redirect, options.body], ['POST', 'omit', 'no-store', 'error', '{"action":"status","bank_hash":"E"}']);
  assert.ok(m.calls.every((c) => !c.url.includes('token-1') && !c.url.includes('renew-1')));
  assert.equal(m.calls.filter((c) => c.url.endsWith('config.json')).length, 1, '설정은 한 번만 읽는다');
  await assert.rejects(m.link.post('https://evil.example', {}), TypeError);
  assert.equal(m.sent().length, 2);
});

test('곧 끝나는 토큰은 먼저 새로 받는다. 둘이 함께 불러도 한 번만 받고, 새 세션은 /world/가 그대로 읽는다', async () => {
  const m = make({ session: live({ expires_at: Date.now() + 20000 }), tokens: ['token-2'] });
  await Promise.all([m.link.post('world-teacher', { action: 'status' }), m.link.post('world-writing', { action: 'status' })]);
  assert.equal(m.renewed().length, 1);
  assert.deepEqual(Object.fromEntries(m.renewed()[0].options.body), { grant_type: 'refresh_token', client_id: 'world-web', refresh_token: 'renew-1' });
  assert.deepEqual(m.sent().map((c) => c.options.headers.Authorization), ['Bearer token-2', 'Bearer token-2']);
  const { access_token, refresh_token, expires_at } = kept(m.tab);
  assert.deepEqual([access_token, refresh_token], ['token-2', 'renew-1'], '새 갱신 토큰이 없으면 앞의 것을 둔다');
  assert.ok(expires_at > Date.now() + HOUR / 2);
  const seen = [];
  assert.equal(await openWorld(m.tab, { seen }).restore(), true);
  assert.deepEqual(seen, ['token-2']);
});

test('/world/와 /level/을 오가도 로그인은 하나다. 어느 쪽에서 로그인했든, 어느 쪽이 새 토큰을 받았든 다른 쪽이 그대로 쓴다', async () => {
  assert.notEqual(worldApp.CALLBACK, CALLBACK);
  const m = make({ tokens: ['token-1', 'token-2', 'token-3', 'token-4'] }), fetcher = async (url, options) => {
    m.calls.push({ url: String(url), options });
    return reply(200, { access_token: `world-${m.calls.length}`, refresh_token: 'renew-w', expires_in: 3600 });
  };
  const hour = () => m.tab.setItem(LEVEL_SESSION, JSON.stringify({ ...kept(m.tab), expires_at: Date.now() - 1 }));
  const ask = async () => (await m.link.post('world-teacher', { action: 'status' })).status;
  const world = (more) => openWorld(m.tab, { fetcher, ...more });
  let to = null;
  await world({ go: (url) => { to = url; } }).signIn();
  assert.equal(await world({ url: `${worldApp.CALLBACK}?code=c&state=${new URL(to).searchParams.get('state')}` }).restore(), true);
  const { configKey } = kept(m.tab);
  assert.match(configKey, /\|https:\/\/synk\.im\/world\/$/);
  assert.equal(await ask(), 200, '/world/에서 로그인하고 /level/로');
  hour();
  assert.equal(await ask(), 200, '/level/에서 한 시간이 지나 새 토큰을 받는다');
  assert.deepEqual([m.renewed().length, kept(m.tab).configKey], [2, configKey], '표는 앞의 것 그대로다');
  assert.equal(await world().restore(), true, '그 세션으로 /world/가 열린다');
  hour();
  assert.equal(await world().restore(), true, '/world/에서 새 토큰을 받는다');
  assert.equal(await ask(), 200, '다시 /level/로');
  // 계정 화면에서 로그인한 세션에는 표가 없다. /level/이 새 토큰을 받아도 표를 지어 붙이지 않는다
  m.tab.setItem(LEVEL_SESSION, JSON.stringify(live({ expires_at: 5 })));
  assert.equal(await ask(), 200);
  assert.equal('configKey' in kept(m.tab), false);
  assert.equal(await world().restore(), true);
  assert.equal(m.link.signedIn(), true);
});

test('토큰이 거절되면 새로 받아 같은 요청을 한 번만 다시 보내고, 또 거절되면 로그인이 끝난 것이다', async () => {
  const m = make({ session: live(), answers: [reply(401, {}), reply(200, { ok: true, status: 'ok' })], tokens: ['token-2'] });
  assert.equal((await m.link.post('world-teacher', { action: 'fix', request_id: 'r1' })).status, 200);
  assert.deepEqual(m.sent().map((c) => [c.options.headers.Authorization, c.options.body]), [['Bearer token-1', '{"action":"fix","request_id":"r1"}'], ['Bearer token-2', '{"action":"fix","request_id":"r1"}']]);
  const again = make({ session: live(), answers: [reply(401, {}), reply(401, {}), reply(200, {})], tokens: ['token-2', 'token-3'] });
  assert.equal((await again.link.post('world-teacher', {})).status, 401);
  assert.deepEqual([again.sent().length, again.renewed().length, again.link.signedIn()], [2, 1, false]);
  const early = make({ session: live({ expires_at: 5 }), answers: [reply(401, {}), reply(200, {})], tokens: ['token-2', 'token-3'] });
  assert.equal((await early.link.post('world-teacher', {})).status, 401);
  assert.deepEqual([early.sent().length, early.renewed().length, early.link.signedIn()], [1, 1, false], '방금 새로 받은 토큰까지 거절되면 더 묻지 않는다');
});

test('갱신이 거절되면 로그인이 끝난 것이고, 연결이 끊긴 것이면 로그인을 지키고 던진다', async () => {
  const over = make({ session: live({ expires_at: 5 }), tokens: [reply(400, { error: 'invalid_grant' })] });
  assert.equal((await over.link.post('world-teacher', {})).status, 401);
  assert.deepEqual([over.sent().length, over.link.signedIn()], [0, false]);
  for (const broken of [new TypeError('끊김'), reply(503, {}), reply(429, {})]) {
    const m = make({ session: live({ expires_at: 5 }), tokens: [broken] });
    await assert.rejects(m.link.post('world-teacher', {}));
    assert.deepEqual([m.sent().length, m.link.signedIn()], [0, true]);
  }
  const none = make({ session: live({ expires_at: 5, refresh_token: null }) });
  assert.equal((await none.link.post('world-teacher', {})).status, 401);
  assert.deepEqual([none.renewed().length, none.link.signedIn()], [0, false]);
});

test('새 토큰을 기다리는 사이 로그아웃하면 되살리지 않고, 다른 로그인으로 바뀌었으면 덮지 않는다', async () => {
  const tab = memory(live({ expires_at: 5 }));
  const out = make({ tab, tokens: [() => { tab.removeItem(LEVEL_SESSION); return 'token-2'; }] });
  assert.equal((await out.link.post('world-teacher', {})).status, 401);
  assert.deepEqual([tab.getItem(LEVEL_SESSION), out.sent().length], [null, 0]);
  const other = memory(live({ expires_at: 5 })), mine = live({ access_token: 'other-1' });
  const changed = make({ tab: other, tokens: [() => { other.setItem(LEVEL_SESSION, JSON.stringify(mine)); return 'token-2'; }] });
  await changed.link.post('world-teacher', {});
  assert.deepEqual(kept(other), mine);
  const refused = memory(live({ expires_at: 5 }));
  const late = make({ tab: refused, tokens: [() => { refused.setItem(LEVEL_SESSION, JSON.stringify(mine)); return reply(400, {}); }] });
  await late.link.post('world-teacher', {});
  assert.deepEqual(kept(refused), mine, '앞 로그인의 갱신이 거절돼도 새 로그인을 지우지 않는다');
});

test('꼴이 다르거나 다른 서버에서 받은 세션은 없는 것으로 보고, 저장이 막힌 브라우저에서도 던지지 않는다', async () => {
  for (const bad of ['{', 'null', live({ access_token: '' }), live({ expires_at: 'x' }), live({ refresh_token: 3 })]) {
    const m = make({ session: bad });
    assert.deepEqual([m.link.signedIn(), (await m.link.post('world-teacher', {})).status, m.calls.length], [false, 401, 0]);
  }
  for (const configKey of ['다른 서버', `https://other.example.test|https://other.example.test|world-web|${CALLBACK}`, `https://auth.example.test|https://auth.example.test|other-app|${CALLBACK}`]) {
    const far = make({ session: live({ configKey }) });
    assert.equal((await far.link.post('world-teacher', {})).status, 401);
    assert.equal(far.sent().length, 0);
  }
  const shut = createLink({ tab: () => { throw new Error('SecurityError'); }, fetcher: async () => reply(200, CONFIG), base: () => PAGE, go: () => assert.fail('갈 수 없다') });
  assert.deepEqual([shut.signedIn(), (await shut.post('world-teacher', {})).status, await shut.login()], [false, 401, false]);
});

test('설정을 못 읽으면 던지고, 다음에 부를 때 다시 읽는다', async () => {
  for (const config of [null, new TypeError('끊김'), { ...CONFIG, clients: {} }, { ...CONFIG, supabasePublishableKey: 'sb_secret_x' }]) {
    const m = make({ session: live(), config });
    await assert.rejects(m.link.post('world-teacher', {}));
    await assert.rejects(m.link.post('world-teacher', {}));
    assert.deepEqual([m.calls.length, m.sent().length, m.link.signedIn(), await m.link.login(), m.gone.length], [2, 0, true, false, 0]);
  }
});

test('답이 200이 아니거나 글이 아니어도 상태를 그대로 전한다', async () => {
  const m = make({ session: live(), answers: [reply(503, { ok: false }), reply(200, undefined), new TypeError('끊김')] });
  assert.deepEqual(await m.link.post('world-teacher', {}), { status: 503, data: { ok: false } });
  assert.deepEqual(await m.link.post('world-teacher', {}), { status: 200, data: null });
  await assert.rejects(m.link.post('world-teacher', {}), /끊김/);
});

test('멈추라는 신호는 보내는 요청까지 간다', async () => {
  const stop = new AbortController();
  const m = make({ session: live(), answers: [(options) => new Promise((_, no) => { options.signal.addEventListener('abort', () => no(new Error('멈춤'))); stop.abort(); })] });
  await assert.rejects(m.link.post('world-teacher', {}, { signal: stop.signal }), /멈춤/);
});

test('로그인은 계정 화면을 거쳐 /level/로 돌아오고, 그 뒤에는 바로 부를 수 있다. 두 번 눌러도 요청은 하나다', async () => {
  let clock = T;
  const m = make({ now: () => clock });
  assert.deepEqual(await Promise.all([m.link.login(), m.link.login()]), [true, true]);
  assert.equal(m.gone.length, 1);
  const to = new URL(m.gone[0]), state = to.searchParams.get('state');
  assert.deepEqual([to.origin + to.pathname, to.searchParams.get('client_id'), to.searchParams.get('redirect_uri')], ['https://auth.example.test/auth/v1/oauth/authorize', 'world-web', CALLBACK]);
  assert.equal(JSON.parse(m.tab.getItem(LEVEL_INTENT)).state, state);
  // 계정 화면(client.mjs)이 콜백에서 하는 일
  const back = levelIntent({ storage: m.tab, url: `${CALLBACK}&code=c&state=${state}`, product: 'world', now: T + 1000 });
  assert.equal(finishLevelLogin(m.tab, { access_token: 'token-9', refresh_token: 'renew-9', expires_at: T + HOUR }, back), LEVEL_HOME);
  assert.equal(new URL(LEVEL_HOME, PAGE).href, PAGE);
  assert.equal(m.link.signedIn(), true);
  assert.equal((await m.link.post('world-teacher', {})).status, 200);
  assert.equal(m.sent()[0].options.headers.Authorization, 'Bearer token-9');
  clock += 6000; // 뒤로 돌아와 다시 누르면 새로 시작한다
  await m.link.login();
  assert.equal(m.gone.length, 2);
  assert.notEqual(new URL(m.gone[1]).searchParams.get('state'), state);
});

test('선생님을 부르던 화면에서 연결이 끊기면 로그인은 false를 돌려주고 화면을 떠나지 않는다. 이어지면 다시 갈 수 있다', async () => {
  let online = true;
  const tab = memory(live()), gone = [];
  const link = createLink({ tab: () => tab, base: () => PAGE, go: (url) => gone.push(url), fetcher: async (url) => {
    if (!online) throw new TypeError('끊김');
    return String(url).endsWith('config.json') ? reply(200, CONFIG) : reply(200, { ok: true });
  } });
  assert.equal((await link.post('world-teacher', {})).status, 200, '설정은 이미 읽었다');
  online = false;
  assert.deepEqual([await link.login(), gone.length, tab.getItem(LEVEL_INTENT)], [false, 0, null]);
  online = true;
  assert.deepEqual([await link.login(), gone.length], [true, 1]);
});

test('설정이 늦게 와도 이어 누른 로그인은 하나이고, 떠났다가 뒤로 돌아오면 다시 누를 수 있다', async () => {
  let clock = T, open;
  const tab = memory(), gone = [], asked = [];
  const link = createLink({ tab: () => tab, base: () => PAGE, go: (url) => gone.push(url), now: () => clock, fetcher: (url) => { asked.push(String(url)); return new Promise((done) => { open = () => done(reply(200, CONFIG)); }); } });
  const first = link.login();
  clock += 7000;
  const second = link.login();
  open();
  assert.deepEqual([await first, await second, gone.length, asked.length], [true, true, 1, 1]);
  clock += 1000;
  assert.deepEqual([await link.login(), gone.length], [true, 1], '아직 떠나는 중이다');
  clock += 2000;
  const back = link.login();
  open();
  assert.deepEqual([await back, gone.length], [true, 2]);
  assert.equal(JSON.parse(tab.getItem(LEVEL_INTENT)).state, new URL(gone[1]).searchParams.get('state'));
});
