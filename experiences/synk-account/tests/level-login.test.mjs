// SYNK LEVEL의 공부 화면(/level/) 로그인 갈래 — WORLD 클라이언트의 콜백에서만 돌아가고, 세션은 SYNK LEVEL의 칸 하나를 쓰며, 같은 탭의 HANGUL 365 쓰임과 섞이지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { finishLevelLogin, LEVEL_HOME, LEVEL_INTENT, LEVEL_SESSION, levelIntent, rememberLevelLogin } from '../src/level-login.mjs';
import { finishMongleLogin, MONGLE_INTENT, MONGLE_SESSION, mongleIntent, rememberMongleLogin } from '../src/mongle-login.mjs';
import { createLink } from '../../synk-level/lib/link.mjs';
import { createWorldAccount } from '../../synk-world-app/world-account.mjs';

const memory = () => {
  const map = new Map();
  return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); }, map };
};
const T = 1_800_000_000_000, STATE = 's'.repeat(40), OTHER = 'o'.repeat(40);
const CALLBACK = 'https://synk.im/account/client.html?product=world';
const pending = (storage, extra = {}) => storage.setItem('synk.oauth.pending.world', JSON.stringify({
  product: 'world', state: STATE, verifier: 'v'.repeat(43), clientId: 'world-client', redirectUri: CALLBACK, createdAt: T, ...extra,
}));
const at = (query) => `${CALLBACK}&${query}`;
const began = () => { const storage = memory(); pending(storage); rememberLevelLogin(storage, { now: T }); return storage; };

test('/level/이 시작한 로그인의 콜백에서만 쓰임을 돌려주고, 다른 로그인의 콜백이 오면 버린다', () => {
  assert.throws(() => rememberLevelLogin(memory(), { now: T }), /다시 시작/);
  const late = memory(); pending(late);
  assert.throws(() => rememberLevelLogin(late, { now: T + 600001 }), /다시 시작/);
  const storage = began(), intent = { v: 1, state: STATE, createdAt: T, redirectUri: CALLBACK, clientId: 'world-client' };
  assert.deepEqual(levelIntent({ storage, url: at(`code=c&state=${STATE}`), product: 'world', now: T + 2000 }), intent);
  assert.equal(levelIntent({ storage, url: at(`code=c&state=${STATE}`), product: 'platform', now: T + 2000 }), null);
  assert.equal(levelIntent({ storage, url: CALLBACK, product: 'world', now: T + 2000 }), null, '콜백이 아닌 주소로 연 SYNK LEVEL 계정 화면은 가로채지 않는다');
  assert.deepEqual(levelIntent({ storage, url: at(`error=access_denied&state=${STATE}`), product: 'world', now: T + 2000 }), intent, '취소해도 쓰임은 남는다');
  assert.equal(levelIntent({ storage, url: at(`code=c&state=${OTHER}`), product: 'world', now: T + 2000 }), null);
  assert.equal(storage.getItem(LEVEL_INTENT), null);
  const old = began();
  assert.equal(levelIntent({ storage: old, url: at(`code=c&state=${STATE}`), product: 'world', now: T + 600001 }), null, '10분이 지나면 버린다');
  assert.equal(old.getItem(LEVEL_INTENT), null);
});

test('받은 세션은 SYNK LEVEL의 칸에 받은 그대로 두고 /level/로만 돌아간다', () => {
  const storage = began(), session = { access_token: 'a', refresh_token: 'r', expires_at: T + 3600000 };
  const intent = levelIntent({ storage, url: at(`code=c&state=${STATE}`), product: 'world', now: T + 1000 });
  assert.throws(() => finishLevelLogin(storage, { access_token: '' }, intent), /다시 시작/);
  assert.equal(finishLevelLogin(storage, session, intent), LEVEL_HOME);
  assert.equal(LEVEL_HOME, '/level/');
  assert.deepEqual([...storage.map.keys()], ['synk.oauth.pending.world', LEVEL_SESSION], '교환을 마친 요청은 consumeCallback이 지운다');
  assert.equal(LEVEL_SESSION, 'synk.oauth.session.world');
  assert.deepEqual(JSON.parse(storage.getItem(LEVEL_SESSION)), session);
  assert.throws(() => finishLevelLogin(storage, session, intent), /바뀌었어요/, '끝난 쓰임으로 다시 마치지 못한다');
});

test('같은 탭에 HANGUL 365의 쓰임이 남아 있어도 저마다 제 콜백에서만 돌아간다', () => {
  const storage = memory();
  pending(storage); rememberMongleLogin(storage, { now: T });
  pending(storage, { state: OTHER, createdAt: T + 1000 }); rememberLevelLogin(storage, { now: T + 1000 });
  const url = at(`code=c&state=${OTHER}`);
  assert.equal(mongleIntent({ storage, url, product: 'world', now: T + 2000 }), null, '계정 화면은 HANGUL 365의 쓰임부터 본다');
  assert.equal(storage.getItem(MONGLE_INTENT), null);
  const intent = levelIntent({ storage, url, product: 'world', now: T + 2000 });
  finishLevelLogin(storage, { access_token: 'a', refresh_token: null, expires_at: T + 1 }, intent);
  assert.equal(storage.getItem(MONGLE_SESSION), null);
  const back = memory();
  pending(back); rememberLevelLogin(back, { now: T });
  pending(back, { state: OTHER, createdAt: T + 1000 }); rememberMongleLogin(back, { now: T + 1000 });
  finishMongleLogin(back, { access_token: 'a' }, mongleIntent({ storage: back, url, product: 'world', now: T + 2000 }), { now: T + 2000 });
  assert.equal(back.getItem(LEVEL_SESSION), null);
  assert.equal(levelIntent({ storage: back, url, product: 'world', now: T + 2000 }), null);
});

test('계정 화면은 HANGUL 365의 갈래가 아닐 때만 /level/의 쓰임을 보고, 그 문서의 다시 시작만 기억한다', () => {
  const src = fs.readFileSync(new URL('../src/client.mjs', import.meta.url), 'utf8');
  assert.match(src, /const levelEntry=product==='world'&&!studyEntry&&!mongleEntry&&!!\(pendingExchange&&levelReturn\|\|levelDoc\|\|levelIntent\(\{storage:sessionStorage,url:location\.href,product\}\)\);\s*if\(levelEntry\)levelDoc=true;/);
  assert.match(src, /levelReturn = studyReturn \|\| mongleReturn \? null : levelIntent\(/);
  assert.equal((src.match(/mongleReturn = null;/g) || []).length, (src.match(/levelReturn = null;/g) || []).length, '남은 쓰임을 비우는 자리가 같다');
});

/** 진짜 계정 화면(client.mjs)을 이 탭의 콜백 주소로 연다 → 떠난 주소들 */
async function openAccount(href, tab, fetcher) {
  const node = () => ({ dataset: {}, classList: { add() {}, remove() {} }, hidden: false, disabled: false, textContent: '', append() {}, replaceChildren() {}, before() {}, setAttribute() {}, querySelector: () => null, addEventListener() {}, focus() {}, remove() {} });
  const nodes = new Map(), get = (id) => nodes.get(id) ?? nodes.set(id, node()).get(id), gone = [];
  const location = { href, assign: (url) => gone.push(String(url)), replace: (url) => gone.push(String(url)), reload() {} };
  const document = { body: node(), documentElement: node(), visibilityState: 'visible', createElement: node, getElementById: get, querySelector: get, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} };
  const { text } = buildSync({ entryPoints: [fileURLToPath(new URL('../src/client.mjs', import.meta.url))], bundle: true, write: false, format: 'iife', platform: 'browser' }).outputFiles[0];
  vm.runInContext(text, vm.createContext({ document, window: { addEventListener() {}, removeEventListener() {} }, location, history: { replaceState: (_state, _title, url) => { location.href = String(url); } },
    sessionStorage: tab, localStorage: memory(), fetch: fetcher, URL, URLSearchParams, AbortController, AbortSignal, Response, Blob, TextEncoder, setTimeout, clearTimeout, btoa, atob, crypto: webcrypto, console }));
  for (let i = 0; i < 400 && !gone.length; i += 1) await new Promise((done) => setTimeout(done, 5));
  return gone;
}

test('플랫폼에서 연 /world/에서 로그아웃한 탭도 /level/에서 다시 로그인하면 /world/까지 로그인되어 있다', async () => {
  const id = '11111111-1111-4111-8111-111111111111', tab = memory();
  const settings = (redirectUri) => ({ version: 1, supabaseUrl: 'https://auth.example.test', supabasePublishableKey: 'sb_publishable_synthetic', portalUrl: 'https://synk.im/id/', clients: { world: { clientId: 'world-web', redirectUri } } });
  const fetcher = async (url) => String(url).endsWith('config.json') ? Response.json(settings(CALLBACK))
    : Response.json(String(url).includes('/oauth/token') ? { access_token: 'token-1', refresh_token: 'renew-1', expires_in: 3600 } : { ok: true });
  const world = (url = 'https://synk.im/world/') => createWorldAccount({ config: settings('https://synk.im/world/'), storage: tab, fetcher, bridge: null, getUrl: () => url, replaceUrl: (next) => { url = next; }, navigate: () => {},
    accountFactory: () => ({ load: async () => ({ ok: true, account: { synk_user_id: id, status: 'active' }, sessions: [] }), revokeSession: async () => ({ ok: true }) }) });
  tab.setItem(LEVEL_SESSION, JSON.stringify({ access_token: 'token-0', refresh_token: 'renew-0', expires_at: Date.now() + 3600000 }));
  const first = world(`https://synk.im/world/#synk-platform-account=${id}`);
  assert.equal(await first.restore(), true);
  await first.logout();
  assert.equal(tab.getItem(LEVEL_SESSION), null);
  let to = null;
  const link = createLink({ tab: () => tab, fetcher, base: () => 'https://synk.im/level/', go: (url) => { to = url; } });
  assert.equal(await link.login(), true);
  assert.deepEqual(await openAccount(at(`code=c&state=${new URL(to).searchParams.get('state')}`), tab, fetcher), [LEVEL_HOME]);
  assert.equal(link.signedIn(), true);
  assert.equal(await world().restore(), true);
});
