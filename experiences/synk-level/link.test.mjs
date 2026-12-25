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
  assert.equal((await changed.link.post('world-teacher', {})).status, 401);
  assert.deepEqual([kept(other), changed.sent().length], [mine, 0], '앞사람이 쓴 글을 다음 사람의 이름으로 보내지 않는다');
  const refused = memory(live({ expires_at: 5 }));
  const late = make({ tab: refused, tokens: [() => { refused.setItem(LEVEL_SESSION, JSON.stringify(mine)); return reply(400, {}); }] });
  await late.link.post('world-teacher', {});
  assert.deepEqual(kept(refused), mine, '앞 로그인의 갱신이 거절돼도 새 로그인을 지우지 않는다');
});

test('답을 기다리는 사이 나갔거나 다른 사람이 로그인했으면 그 답을 넘기지 않는다. 새 토큰을 받은 것은 같은 로그인이다', async () => {
  const answer = reply(200, { ok: true, status: 'ok', fixes: ['앞사람의 답'] }), out = { status: 401, data: null };
  const left = memory(live()), gone = make({ tab: left, answers: [() => { left.removeItem(LEVEL_SESSION); return answer; }] });
  assert.deepEqual(await gone.link.post('world-teacher', { action: 'fix' }), out);
  const tab = memory(live()), mine = live({ access_token: 'other-1' });
  const changed = make({ tab, answers: [() => { tab.setItem(LEVEL_SESSION, JSON.stringify(mine)); return answer; }, reply(200, { ok: true })] });
  assert.equal(changed.link.post.seat(), 1);
  assert.deepEqual([await changed.link.post('world-teacher', { action: 'fix' }), changed.link.post.seat()], [out, 2], '지금은 다른 로그인이 있다');
  assert.deepEqual(kept(tab), mine);
  assert.equal((await changed.link.post('world-teacher', { action: 'status' })).status, 200, '새 로그인은 그대로 쓴다');
  // 먼저 보낸 글을 기다리는 사이 다른 요청이 새 토큰을 받는다
  const again = [reply(401, {}), reply(200, { ok: true })], other = () => both.link.post('world-writing', { action: 'status' });
  const same = memory(live()), both = make({ tab: same, tokens: ['token-2', 'token-3'], answers: [async () => { await other(); await other(); return answer; }, ...again, ...again] });
  assert.equal((await both.link.post('world-teacher', { action: 'fix' })).status, 200);
  assert.equal(kept(same).access_token, 'token-3', '두 번 새로 받아도 같은 로그인이다');
});

test('한 이야기의 글은 그 이야기를 처음 보낸 로그인으로만 나간다', async () => {
  const m = make({ session: live({ expires_at: Date.now() + 20000 }), tokens: ['token-2', 'token-3'], answers: [undefined, reply(401, {})] });
  const ask = async (story) => [(await m.link.post('world-teacher', { action: 'talk' }, { story })).status, m.sent().length], mine = {}, early = {}, login = (name) => m.tab.setItem(LEVEL_SESSION, JSON.stringify(live({ access_token: name })));
  assert.deepEqual([await ask(mine), await ask(mine)], [[200, 1], [200, 3]], '새 토큰을 받은 것은 같은 로그인이다');
  m.tab.removeItem(LEVEL_SESSION);
  assert.deepEqual([await ask(mine), await ask(early)], [[401, 3], [401, 3]]);
  login('B');
  assert.deepEqual([await ask(mine), await ask(early), await ask({}), await ask()], [[401, 3], [401, 3], [200, 4], [200, 5]]);
});

test('이야기 가운데 다른 사람이 로그인하면, 앞사람이 쓴 말은 어느 순간에도 다음 사람의 이름으로 나가지 않는다', async () => {
  const asks = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `q${n}`, say: '네?', easy: '네?' }));
  // 답을 기다리는 사이, 그 요청이 끊긴 사이, 답을 받은 뒤, 받은 뒤 화면이 열렸는지 새로 물었을 때
  const run = async (at, when) => {
    const tab = memory(live({ access_token: 'A' })), names = [], swap = () => tab.setItem(LEVEL_SESSION, JSON.stringify(live({ access_token: 'B' })));
    const fetcher = async (url, options) => {
      if (String(url).endsWith('/account/config.json')) return reply(200, CONFIG);
      const body = JSON.parse(options.body), accountId = options.headers.Authorization.slice(7);
      if (body.action === 'status') return reply(200, { accountId, open: { talk: true }, left: { talk: 5 }, content_hash: 'T' });
      names.push(accountId);
      if (body.turn === at && when === 'wait') swap();
      if (body.turn === at && when === 'cut') { swap(); throw new TypeError('끊김'); }
      return reply(200, { accountId, status: 'ok', ask_id: asks[body.turn]?.id, say: '네.', say_easy: '네.', fixes: [] });
    };
    const t = createTeacher({ post: createLink({ tab: () => tab, fetcher, base: () => PAGE, go() {} }).post, hash: { teacher: 'T', essay: 'E' }, scenes: [{ id: 's', asks }] }), story = t.talk('s'), ways = [];
    await t.open();
    for (let turn = 1; turn <= 5; turn += 1) {
      ways.push((await story.answer(`말 ${turn}`))?.why ?? 'ok');
      if (turn === at && when === 'after') swap();
      if (turn === at && when === 'asked') { swap(); await t.open({ fresh: true }); assert.equal(t.account(), 'B'); }
    }
    return [names.join(''), ways.join(' ')];
  };
  for (const at of [1, 2, 3, 4]) {
    for (const when of ['wait', 'cut', 'after']) assert.deepEqual(await run(at, when), ['A'.repeat(at), 'ok ok ok ok ok'], `${at} ${when}`);
    assert.deepEqual(await run(at, 'asked'), ['A'.repeat(at), [...Array(at).fill('ok'), 'account', ...Array(4 - at).fill('ok')].join(' ')]);
  }
  for (const when of ['wait', 'cut']) assert.deepEqual(await run(5, when), ['AAAAA', 'ok ok ok ok ok'], '다섯째 답을 다시 보내지 않는다');
});

/** 진짜 통로와 선생님을 잇고 서버만 대역으로 둔다. 토큰의 첫 글자가 계정이다. 붙잡은 요청은 놓아 줄 때까지 답이 오지 않는다 */
function pair() {
  const tab = memory(), held = [], sent = [], asks = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `q${n}`, say: '네?', easy: '네?' }));
  let n = 0, hold = null, broken = 0;
  const fetcher = async (url, options) => {
    if (String(url).endsWith('/account/config.json')) return reply(200, CONFIG);
    const body = JSON.parse(options.body), accountId = options.headers.Authorization.slice(7)[0];
    sent.push(accountId + body.action);
    if (broken) { broken -= 1; throw new TypeError('끊김'); }
    if (body.action === hold) await new Promise((go, cut) => { held.push({ go, cut: () => cut(new TypeError('끊김')) }); });
    return reply(200, { accountId, open: { fix: true, talk: true }, left: { fix: 9, talk: 9 }, content_hash: 'T', enabled: true, bankHash: 'E', status: 'ok', covers: [], fixes: [], ask_id: `q${body.turn + 1}`, say: '네.', say_easy: '네.', feedback: { kind: 'essay' } });
  };
  const t = createTeacher({ post: createLink({ tab: () => tab, fetcher, base: () => PAGE, go() {} }).post, hash: { teacher: 'T', essay: 'E' }, scenes: [{ id: 's', asks }] });
  return { t, sent, held, login: (who) => tab.setItem(LEVEL_SESSION, JSON.stringify(live({ access_token: `${who}${n += 1}` }))), logout: () => tab.removeItem(LEVEL_SESSION), fresh: () => t.open({ fresh: true }), cut: () => { broken += 1; },
    /** 하나를 보내고 붙잡아 둔다 → 놓아 주고 답을 받는 함수. 「열려 있는지」는 두 곳에 묻으므로 n이 2다 */
    async slow(action, send, n = 1) { hold = action; const answer = send(); while (held.length < n) await new Promise(setImmediate); hold = null; return () => { held.splice(0).forEach((h) => h.go()); return answer; }; } };
}
test('account()는 지금 로그인한 계정이다. 앞 로그인의 일은 지우지 못하고, 이 로그인이 끝나면 null이다', async () => {
  const fix = (w) => w.slow('fix', () => w.t.fixer('u13-3')(['글']));
  for (const [name, want, run] of [
    ['나갔다 다시 로그인한 뒤, 나가기 전에 보낸 글의 답이 온다', 'A', async (w) => { w.login('A'); await w.fresh(); const late = await fix(w); w.logout(); await w.fresh(); w.login('A'); await w.fresh(); await late(); }],
    ['A, B, A로 바뀐 뒤 첫 A 때 보낸 글의 답이 온다', 'A', async (w) => { w.login('A'); await w.fresh(); const late = await fix(w); w.login('B'); await w.fresh(); w.login('A'); await w.fresh(); await late(); }],
    ['A, B, A로 바뀐 뒤 첫 A 때의 이야기를 잇는다', 'A', async (w) => { w.login('A'); await w.fresh(); const talk = w.t.talk('s'); await talk.answer('하나'); w.login('B'); await w.fresh(); w.login('A'); await w.fresh(); await talk.answer('둘'); }],
    ['A의 늦은 답은 B의 계정을 지우지 않는다', 'B', async (w) => { w.login('A'); await w.fresh(); const late = await fix(w); w.login('B'); await w.fresh(); await late(); }],
    ['계정을 알기 전에 보낸 A의 늦은 답도 B의 계정을 지우지 않는다', 'B', async (w) => { w.login('A'); const late = await fix(w); w.login('B'); await w.fresh(); await late(); }],
    ['계정을 알기 전에 보낸 글을 기다리는 사이 계정을 알았고, 그 뒤 나갔다', null, async (w) => { w.login('A'); const late = await fix(w); await w.fresh(); w.logout(); await late(); }],
    ['묻지 않은 채 바뀌었어도 새 사람이 보낸 첫 글의 답은 그 사람에게 보이고, 그 답으로 계정을 안다', 'B', async (w) => { w.login('A'); await w.fresh(); w.login('B'); assert.equal((await w.t.fixer('u13-3')(['글'])).way, 'ok'); }],
    ['같은 사람이 다시 로그인한 뒤 앞 로그인 때의 이야기를 잇는다', 'A', async (w) => { w.login('A'); const talk = w.t.talk('s'); await talk.answer('하나'); w.login('A'); await w.fresh(); await talk.answer('둘'); }],
    ['첫 답이 끊긴 이야기를 다른 사람이 로그인한 뒤에 잇는다', 'B', async (w) => { w.login('A'); const talk = w.t.talk('s'); w.cut(); await talk.answer('하나'); w.login('B'); await w.fresh(); await talk.answer('둘'); }],
    ['계정을 안 뒤 다른 사람이 로그인했다. 아직 아무것도 묻지 않았다', null, async (w) => { w.login('A'); await w.fresh(); w.login('B'); }],
    ['다른 사람이 로그인한 뒤 새로 물었는데 연결이 끊겼다', null, async (w) => { w.login('A'); await w.fresh(); w.login('B'); w.cut(); w.cut(); await w.fresh(); }],
    ['계정을 안 뒤 로그인이 없어졌다', null, async (w) => { w.login('A'); await w.fresh(); w.logout(); }],
    ['묻지 않은 채 다른 사람이 로그인했으면 누구인지 모른다', null, async (w) => { w.login('A'); await w.fresh(); const late = await fix(w); w.login('B'); await late(); }],
    ['A 때 물은 「열려 있는지」의 늦은 답은 글의 답으로 안 B를 지우지 않는다', 'B', async (w) => { w.login('A'); const late = await w.slow('status', w.fresh, 2); w.login('B'); await w.t.fixer('u13-3')(['글']); assert.deepEqual(await late(), { fix: false, talk: false, essay: false }); }],
    ['A 때 물은 둘 가운데 하나는 일찍 오고 하나는 B를 안 뒤에 끊겼다', 'B', async (w) => { w.login('A'); const late = await w.slow('status', w.fresh, 2); w.held.shift().go(); await new Promise(setImmediate); w.login('B'); await w.t.fixer('u13-3')(['글']); w.held.shift().cut(); assert.deepEqual(await late(), { fix: false, talk: false, essay: false }); }],
    ['같은 사람이 다시 로그인한 뒤 앞 로그인 때 물은 답이 온다', 'A', async (w) => { w.login('A'); await w.fresh(); const late = await w.slow('status', w.fresh, 2); w.logout(); w.login('A'); await w.t.fixer('u13-3')(['글']); await late(); }],
    ['새로 물은 것은 끊기고, 앞서 물은 것의 답만 온다', 'A', async (w) => { w.login('A'); const late = await w.slow('status', w.fresh, 2); w.cut(); w.cut(); await w.fresh(); assert.deepEqual(await late(), { fix: true, talk: true, essay: true }); }],
  ]) { const w = pair(); await run(w); assert.equal(w.t.account(), want, name); }
});
test('앞 로그인 때 물은 답이 새 사람의 글보다 먼저 와도, 새 사람이 보낸 글의 답은 그대로 보인다', async () => {
  for (const who of ['A', 'B']) for (const [action, send] of [['fix', (t) => t.fixer('u13-3')(['글'])], ['feedback', (t) => t.essay('w53-level-orders', '글')], ['talk', (t) => t.talk('s').answer('하나')]]) {
    const w = pair(); w.login('A'); await w.fresh();
    const asked = await w.slow('status', w.fresh, 2), old = w.held.splice(0);
    w.logout(); w.login(who);
    const mine = await w.slow(action, () => send(w.t));
    old.forEach((h) => h.go());
    assert.deepEqual(await asked(), { fix: false, talk: false, essay: false });
    assert.deepEqual([(await mine()).way, w.t.account()], ['ok', who], `${who} ${action}`);
  }
});
test('열려 있는지는 지금 로그인의 것만 돌려준다. 로그인이 바뀌었으면 fresh를 주지 않아도 새로 묻는다', async () => {
  const all = { fix: true, talk: true, essay: true }, none = { fix: false, talk: false, essay: false }, asked = (w) => w.sent.filter((s) => s.endsWith('status')).join(' ');
  const w = pair(); w.login('A');
  assert.deepEqual([await w.t.open(), await w.t.open(), asked(w)], [all, all, 'Astatus Astatus'], '한 로그인에는 한 번만 묻는다');
  w.logout();
  assert.deepEqual([await w.t.open(), w.t.account(), asked(w)], [none, null, 'Astatus Astatus']);
  w.login('B');
  assert.deepEqual([await w.t.open(), w.t.account(), asked(w)], [all, 'B', 'Astatus Astatus Bstatus Bstatus']);
  // 앞 로그인의 물음이 아직 떠 있어도 그 물음을 함께 쓰지 않는다
  const x = pair(); x.login('A'); const late = await x.slow('status', () => x.t.open(), 2); x.login('B');
  assert.deepEqual([await x.t.open(), await late(), x.t.account()], [all, none, 'B']);
});
test('이야기: 계정이 바뀐 것을 알았으면 언제 알았든 그 자리에서 끝낸다', async () => {
  const closed = { way: 'own', why: 'account' };
  for (const at of [1, 2, 3, 4, 5]) {
    // at째 답을 기다리는 사이에 바뀌고, 화면이 새로 물어 알았다
    const w = pair(); w.login('A'); await w.fresh();
    const talk = w.t.talk('s'); for (let i = 1; i < at; i += 1) await talk.answer(`말 ${i}`);
    const late = await w.slow('talk', () => talk.answer(`말 ${at}`)); w.login('B'); await w.fresh();
    assert.deepEqual(await late(), closed, `${at}`);
    assert.equal(w.sent.filter((s) => s === 'Btalk').length, 0);
  }
  // 열렸는지 묻지 않고 시작한 이야기
  const v = pair(); v.login('A'); const early = v.t.talk('s'); await early.answer('하나'); v.login('B'); await v.fresh();
  assert.deepEqual([await early.answer('둘'), await early.answer('셋'), v.t.account()], [closed, null, 'B']);
  // 짧은 글이나 53번 글의 답으로 바뀐 것을 알았을 때
  for (const learn of [(t) => t.fixer('u13-3')(['글']), (t) => t.essay('w53-level-orders', '글')]) {
    const x = pair(); x.login('A'); await x.fresh(); const talk = x.t.talk('s'); await talk.answer('하나'); x.login('B');
    assert.deepEqual([(await learn(x.t)).way, await talk.answer('둘'), x.sent.filter((s) => s === 'Btalk').length], ['ok', closed, 0]);
  }
  // 바뀐 것을 안 뒤에 앞사람이 보낸 요청이 끊겨도 물음을 하나 더 주지 않는다
  for (const at of [1, 2, 3, 4, 5]) {
    const z = pair(); z.login('A'); await z.fresh(); const talk = z.t.talk('s'); for (let i = 1; i < at; i += 1) await talk.answer(`말 ${i}`);
    const late = await z.slow('talk', () => talk.answer(`말 ${at}`)), [mine] = z.held.splice(0); z.login('B'); await z.fresh(); mine.cut();
    assert.deepEqual([await late(), z.sent.filter((s) => s === 'Btalk').length], [closed, 0], `${at}`);
  }
  // 앞 로그인 때 물은 「열려 있는지」의 답이 늦게 와도, 새 사람이 하던 이야기는 선생님과 이어진다
  const y = pair(); y.login('A'); const asked = await y.slow('status', y.fresh, 2); y.login('B'); const theirs = y.t.talk('s'); await theirs.answer('하나'); await asked();
  assert.deepEqual([(await theirs.answer('둘')).by, y.sent.filter((s) => s === 'Btalk').length], ['teacher', 2]);
  // 로그인이 끝나 원고로 잇던 이야기도, 다른 사람인 것을 알면 끝낸다. 같은 사람이면 원고로 마저 잇는다
  for (const [who, want] of [['B', closed], ['A', { way: 'ok', by: 'own', ask: { id: 'q3', say: '네?', easy: '네?' } }]]) {
    const u = pair(); u.login('A'); await u.fresh(); const talk = u.t.talk('s'); u.logout();
    assert.equal((await talk.answer('하나')).by, 'own');
    u.login(who); await u.fresh();
    assert.deepEqual([await talk.answer('둘'), u.sent.filter((s) => s.endsWith('talk')).length], [want, 0]);
  }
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
