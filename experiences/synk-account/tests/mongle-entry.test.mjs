// SYNK HANGUL 365의 계정 입구(src/mongle.mjs → dist/mongle.js, 계정 잇기 설계 D2 · D3 · D6 · D7) — 공개 설정 읽기, 로그인 시작과 다시 로그인 길,
// 토큰 갱신이 받은 시각을 지키는 것, 계정 클라이언트의 제품 값과 판, 앱 문서와 이 앱만 비우기 부름의 모양.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, mongleClient, MONGLE_APP_VERSION, refreshMongleSession, startMongleLogin } from '../src/mongle.mjs';
import { MONGLE_INTENT, MONGLE_RELOGIN } from '../src/mongle-login.mjs';

const memory = () => {
  const map = new Map();
  return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); }, map };
};
const CONFIG = {
  version: 1, supabaseUrl: 'https://auth.example.test', supabasePublishableKey: 'sb_publishable_synthetic', accountApiUrl: 'https://api.example.test',
  portalUrl: 'https://synk.im/id/', clients: { world: { clientId: 'world-web', redirectUri: 'https://synk.im/account/client.html?product=world' } },
};
const json = body => ({ ok: true, json: async () => body });

test('공개 설정은 /account/config.json에서 읽고, WORLD 클라이언트가 없거나 읽지 못하면 null이다(앱은 손님으로만 쓴다)', async () => {
  const asked = [];
  const config = await loadConfig({ base: 'https://synk.im/korean/mongle/', fetcher: async (url, options) => { asked.push([String(url), options]); return json(CONFIG); } });
  assert.equal(asked[0][0], 'https://synk.im/account/config.json');
  assert.deepEqual(asked[0][1], { cache: 'no-store', credentials: 'omit' });
  assert.equal(config.clients.world.clientId, 'world-web');
  assert.equal(await loadConfig({ base: 'https://synk.im/', fetcher: async () => json({ ...CONFIG, clients: {} }) }), null);
  assert.equal(await loadConfig({ base: 'https://synk.im/', fetcher: async () => { throw new TypeError('offline'); } }), null);
  assert.equal(await loadConfig({ base: 'https://synk.im/', fetcher: async () => ({ ok: false, json: async () => null }) }), null);
  assert.equal(await loadConfig({ base: 'https://synk.im/', fetcher: async () => json({ ...CONFIG, supabasePublishableKey: 'sb_secret_x' }) }), null, '비밀 키가 든 설정은 받지 않는다');
});

test('로그인 시작은 WORLD 요청에 이 앱의 쓰임을 묶고, 「다시 확인」 표시가 있으면 포털의 다시 로그인 주소를 준다(D3)', async () => {
  const config = await loadConfig({ base: 'https://synk.im/', fetcher: async () => json(CONFIG) });
  const tab = memory(), local = memory();
  const plain = new URL(await startMongleLogin({ config, storage: tab, local }));
  assert.equal(plain.origin + plain.pathname, 'https://auth.example.test/auth/v1/oauth/authorize');
  assert.equal(plain.searchParams.get('client_id'), 'world-web');
  const intent = JSON.parse(tab.getItem(MONGLE_INTENT));
  assert.equal(intent.state, plain.searchParams.get('state'));
  assert.equal('relogin' in intent, false);
  local.setItem(MONGLE_RELOGIN, JSON.stringify({ at: 1 }));
  const again = new URL(await startMongleLogin({ config, storage: tab, local }));
  assert.equal(again.origin + again.pathname, 'https://synk.im/id/');
  assert.deepEqual([...again.searchParams.keys()], ['reauth', 'next']);
  const next = new URL(again.searchParams.get('next'));
  assert.equal(JSON.parse(tab.getItem(MONGLE_INTENT)).state, next.searchParams.get('state'));
  assert.equal(JSON.parse(tab.getItem(MONGLE_INTENT)).relogin, true);
});

test('토큰 갱신은 새 토큰을 받되 처음 받은 시각과 다시 로그인 표시를 지킨다', async () => {
  const config = await loadConfig({ base: 'https://synk.im/', fetcher: async () => json(CONFIG) });
  await assert.rejects(refreshMongleSession(config, { access_token: 'a' }), { code: 'AUTH_REQUIRED' });
  let body = null;
  const fetcher = async (url, options) => { body = Object.fromEntries(options.body); return { ok: true, status: 200, json: async () => ({ access_token: 'b', expires_in: 3600, token_type: 'bearer' }), text: async () => JSON.stringify({ access_token: 'b', expires_in: 3600, token_type: 'bearer' }) }; };
  const next = await refreshMongleSession(config, { access_token: 'a', refresh_token: 'r', at: 5, relogin: true }, fetcher);
  assert.deepEqual(body, { grant_type: 'refresh_token', client_id: 'world-web', refresh_token: 'r' });
  assert.equal(next.access_token, 'b');
  assert.equal(next.refresh_token, 'r', '새 갱신 토큰이 없으면 앞의 것을 둔다');
  assert.equal(next.at, 5);
  assert.equal(next.relogin, true);
});

test('계정 클라이언트는 WORLD 제품 값과 앱 판을 싣고, 앱 문서와 이 앱만 비우기를 그 앱 이름으로 부른다(D2 · D6 · D7)', async () => {
  const config = await loadConfig({ base: 'https://synk.im/', fetcher: async () => json(CONFIG) });
  const calls = [];
  const fetcher = async (url, options) => { calls.push({ url, options }); return { status: 200, ok: true, json: async () => ({ ok: true }) }; };
  const client = mongleClient(config, { getAccessToken: () => 'synthetic-token', guard: () => {}, fetcher });
  await client.trail.appState({ revision: 3, app: 'mongle-app' });
  await client.trail.saveAppState({ revision: 3, app: 'mongle-app', gen: 1, version: 2, doc: { v: 1 } });
  await client.trail.clearApp({ revision: 3, app: 'mongle-app', gen: 1 });
  await client.trail.post({ revision: 3, events: [], apps: { 'mongle-app': 1 } });
  assert.equal(MONGLE_APP_VERSION, '0.2.0');
  for (const { options } of calls) {
    assert.equal(options.headers['X-SYNK-Product'], 'world');
    assert.equal(options.headers['X-SYNK-App-Version'], '0.2.0');
    assert.equal(options.headers.Authorization, 'Bearer synthetic-token');
  }
  assert.equal(calls[0].url, 'https://api.example.test/functions/v1/synk-learning?view=app-state&revision=3&app=mongle-app');
  assert.deepEqual(JSON.parse(calls[1].options.body), { revision: 3, app: 'mongle-app', gen: 1, version: 2, doc: { v: 1 } });
  assert.equal(calls[2].url, 'https://api.example.test/functions/v1/synk-learning?view=trail-clear-app');
  assert.deepEqual(JSON.parse(calls[2].options.body), { revision: 3, app: 'mongle-app', gen: 1 });
  assert.deepEqual(JSON.parse(calls[3].options.body), { revision: 3, events: [], apps: { 'mongle-app': 1 } });
});
