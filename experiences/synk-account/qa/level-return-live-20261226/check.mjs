#!/usr/bin/env node
// 공개본과 후보에 같은 일을 시켜 본다: node check.mjs <공개본 폴더> <후보 폴더>
//   SYNK LEVEL의 공부 화면에서 온 로그인이 아니면 떠나는 주소, 남기는 칸, 화면의 글, 부르는 서버까지 똑같아야 한다. /level/에서 온 로그인은 /level/로 돌아가야 한다.
//   흉내 화면과 흉내 서버로만 돈다. 진짜 브라우저로는 experiences/synk-level/qa/link.mjs에 --account=<후보 폴더>를 주어 눌러 본다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const [liveDir, nextDir] = process.argv.slice(2);
if (!nextDir) { console.error('쓰기: node check.mjs <공개본 폴더> <후보 폴더>'); process.exit(2); }
const TAG = /<[a-z][\w-]*\s[^>]*\bid="([^"]+)"[^>]*>/g, has = (tag, word) => new RegExp(`\\s${word}(?=[\\s=>])`).test(tag); // 쪽이 처음부터 가리거나 막아 둔 것도 그대로 옮긴다
const code = Object.fromEntries([['공개본', liveDir], ['후보', nextDir]].map(([name, dir]) => [name, { script: new vm.Script(fs.readFileSync(path.join(dir, 'dist/client.js'), 'utf8')), first: new Map([...fs.readFileSync(path.join(dir, 'client.html'), 'utf8').matchAll(TAG)].map(([tag, id]) => [id, { hidden: has(tag, 'hidden'), disabled: has(tag, 'disabled') }])) }]));
const HOME = 'https://synk.im/account/client.html', S = 's'.repeat(43), O = 'o'.repeat(43), ID = '11111111-1111-4111-8111-111111111111', T = 1_800_000_000_000;
const CONFIG = { version: 1, supabaseUrl: 'https://auth.example.test', supabasePublishableKey: 'sb_publishable_synthetic', portalUrl: 'https://synk.im/id/', clients: Object.fromEntries(['world', 'platform', 'messenger'].map((p) => [p, { clientId: `${p}-web`, redirectUri: `${HOME}?product=${p}` }])) };
const pending = (product, state = S, at = T - 1000) => [`synk.oauth.pending.${product}`, { product, state, verifier: 'v'.repeat(43), clientId: `${product}-web`, redirectUri: `${HOME}?product=${product}`, createdAt: at }];
const intent = (key, product = 'world', state = S, more = {}) => [key, { v: 1, state, createdAt: T - 1000, redirectUri: `${HOME}?product=${product}`, clientId: `${product}-web`, ...more }];
const LEVEL = 'synk.level.login.intent', STUDY = 'synk.study.login.intent', signed = (p) => [`synk.oauth.session.${p}`, { access_token: 'token-0', refresh_token: 'renew-0', expires_at: T + 3600000 }];
const back = (product, query) => `${HOME}?product=${product}&${query}`;
// 흉내 서버: 주소가 한 글자라도 다르면 닿지 않는다. 계정과 반의 답은 진짜 서버(SYNK-talk lib/synk-server.js, lib/synk-classroom-server.js)와 같은 칸이다. 칸이 모자라면 로그인이 끝까지 가지 않아 견줄 것이 없어진다
const ANSWERS = {
  'https://synk.im/account/config.json': CONFIG, [`${CONFIG.supabaseUrl}/auth/v1/oauth/token`]: { access_token: 'token-1', refresh_token: 'renew-1', expires_in: 3600 },
  [`${CONFIG.supabaseUrl}/functions/v1/synk-account`]: { ok: true, account: { synk_user_id: ID, status: 'active', display_name: '시험', providers: ['google'] }, memberships: [], entitlements: [], learning: { enabled: false, revision: 1 }, sessions: [], dataRequests: [], myInfo: null, capabilities: { learningSync: false, entitlementPurchase: false, deletion: 'request', export: 'account-and-learning', aiExport: true } },
  [`${CONFIG.supabaseUrl}/functions/v1/synk-classroom/api/classes`]: { mode: 'account-linked', classes: [], learnerId: null, staffId: null },
};

/** 묶음을 한 쪽으로 연다 → 사람이 하는 일(acts)을 차례로 하고 남은 것을 모두 적는다 */
async function open({ script, first }, { url, tab = [], disk = [], server = {}, acts = [] }) {
  const memory = (rows) => { const m = new Map(rows.map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, m }; };
  const session = memory(tab), local = memory(disk), nodes = new Map(), gone = [], asked = [], thrown = [], heard = {};
  const node = (name = '') => ({ name, set id(v) { nodes.set(v, this); }, dataset: {}, style: { setProperty() {}, removeProperty() {} }, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, hidden: false, disabled: false, ...first.get(name), textContent: '', innerHTML: '', value: '', children: [], childNodes: [], append() {}, prepend() {}, appendChild() {}, replaceChildren() {}, before() {}, after() {}, remove() {}, focus() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, hasAttribute: () => false, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], closest: () => null, contains: () => false });
  const get = (id) => nodes.get(id) ?? nodes.set(id, node(id)).get(id), location = { href: url, get hash() { return new URL(this.href).hash; }, get search() { return new URL(this.href).search; }, get pathname() { return new URL(this.href).pathname; }, origin: 'https://synk.im', assign: (u) => { gone.push(`간다 ${u}`); }, replace: (u) => { gone.push(`바꾼다 ${u}`); }, reload: () => { gone.push('다시 연다'); } };
  const document = { body: node(), head: node(), documentElement: node(), visibilityState: 'visible', readyState: 'complete', createElement: node, createTextNode: node, createDocumentFragment: node, getElementById: get, querySelector: get, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} };
  const listen = { addEventListener: (type, fn) => { (heard[type] ??= []).push(fn); }, removeEventListener() {} };
  const fetcher = async (to, init = {}) => {
    const u = new URL(String(to), url), what = u.pathname.split('/').pop(), known = ANSWERS[u.origin + u.pathname], say = server[what]?.length ? server[what].shift() : 'ok', headers = new Headers(init.headers); asked.push(`${init.method || 'GET'} ${u.href} ${JSON.stringify([...headers])} ${typeof init.body === 'object' && init.body ? String(init.body) : init.body ?? ''}`);
    if (say === '끊김' || !known) throw new TypeError('fetch failed');
    if (say !== 'ok') return Response.json({ error: 'invalid_grant' }, { status: say });
    if (u.pathname.startsWith('/functions/') && !/^Bearer token-\d$/.test(headers.get('authorization') ?? '')) return Response.json({ error: 'unauthorized' }, { status: 401 });
    return Response.json(known);
  };
  let n = 7; const crypto = { subtle: webcrypto.subtle, randomUUID: () => ID, getRandomValues: (a) => { for (let i = 0; i < a.length; i += 1) a[i] = (n = (n * 1103515245 + 12345) % 2147483648) & 255; return a; } };
  const window = { ...listen, matchMedia: () => ({ matches: true, addEventListener() {} }), requestAnimationFrame: () => 0, cancelAnimationFrame() {} };
  const quiet = Object.fromEntries(['log', 'info', 'warn', 'error', 'debug'].map((k) => [k, () => {}]));
  const context = vm.createContext({ document, window, location, history: { replaceState: (_a, _b, u) => { location.href = new URL(String(u), location.href).href; } }, navigator: { language: 'ko-KR', languages: ['ko-KR'], onLine: true, userAgent: 'check' }, sessionStorage: session, localStorage: local, fetch: fetcher, URL, URLSearchParams, AbortController, AbortSignal, Response, Blob, TextEncoder, TextDecoder, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, queueMicrotask, btoa, atob, crypto, console: quiet, MutationObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, matchMedia: window.matchMedia, ...listen });
  vm.runInContext(`Date.now = () => ${T}`, context);
  const settle = async () => { let was = ''; for (let i = 0, same = 0; i < 200 && same < 12; i += 1) { await new Promise((ok) => setTimeout(ok, 2)); const now = `${gone.length} ${asked.length} ${get('notice').textContent}`; same = now === was ? same + 1 : 0; was = now; } };
  try { script.runInContext(context); } catch (error) { thrown.push(String(error.message)); }
  await settle();
  for (const act of acts) { try { if (act === '숨김') for (const f of heard.pagehide ?? []) f({}); else { assert.ok(typeof get(act).onclick === 'function' && !get(act).hidden && !get(act).disabled, `누를 수 없다: ${act}`); get(act).onclick({ preventDefault() {} }); } } catch (error) { if (error.code === 'ERR_ASSERTION') throw error; thrown.push(String(error.message)); } await settle(); }
  const seen = ['notice', 'product-label', 'product-copy', 'connect', 'retry-connect', 'setup', 'learning-link', '.footer-links a[href="https://synk.im/world/"]'].map((id) => { const x = get(id); return [id, x.textContent, x.hidden, x.disabled, x.href ?? null]; });
  local.m.delete('synk.id.lang.v1'); // 로그인 화면의 말(../languages-20261226)을 얹은 후보는 고르신 말을 이 기기에 하루 적어 둔다. 로그인에는 쓰지 않으니 견주지 않는다
  return { gone, url: location.href, tab: Object.fromEntries([...session.m].sort()), disk: Object.fromEntries([...local.m].sort()), asked, seen, thrown };
}
const both = async (scene) => [await open(code.공개본, structuredClone(scene)), await open(code.후보, structuredClone(scene))];

// 1. LEVEL에서 온 것이 아닌 로그인은 공개본과 같다. end는 공개본이 거기까지 가야 하는 안내다. 못 가면 견준 것이 아니다
const cut = { token: ['끊김'] }, end = '로그인했어요', same = {
  '그냥 연 SYNK LEVEL 계정': { url: `${HOME}?product=world` }, '눌러서 로그인 시작': { url: `${HOME}?product=world`, acts: ['connect'] }, '로그인되어 있음': { url: `${HOME}?product=world`, tab: [signed('world')], end },
  '로그인하고 돌아옴': { url: back('world', `code=c&state=${S}`), tab: [pending('world')], end }, '취소하고 돌아옴': { url: back('world', `error=access_denied&state=${S}`), tab: [pending('world')], acts: ['connect'] },
  '다른 표로 돌아옴': { url: back('world', `code=c&state=${O}`), tab: [pending('world')] }, '시작한 적 없음': { url: back('world', `code=c&state=${S}`) }, '늦게 돌아옴': { url: back('world', `code=c&state=${S}`), tab: [pending('world', S, T - 700000)] },
  '토큰을 받다 끊김': { url: back('world', `code=c&state=${S}`), tab: [pending('world')], server: cut, acts: ['retry-connect'], end }, '토큰을 거절당함': { url: back('world', `code=c&state=${S}`), tab: [pending('world')], server: { token: [400] } },
  '설정을 못 읽음': { url: `${HOME}?product=world`, server: { 'config.json': ['끊김'] } }, '설정이 없음': { url: `${HOME}?product=world`, server: { 'config.json': [404] } },
  '설정을 못 읽다가 이어짐': { url: `${HOME}?product=world`, tab: [signed('world')], server: { 'config.json': ['끊김'] }, acts: ['retry-connect'], end }, '계정을 못 읽다가 이어짐': { url: back('world', `code=c&state=${S}`), tab: [pending('world')], server: { 'synk-account': ['끊김'] }, acts: ['retry-connect'], end }, '로그인이 끝나 새로 받음': { url: `${HOME}?product=world`, tab: [signed('world')], server: { classes: [401] }, end }, '플랫폼에서 넘어옴': { url: `${HOME}?product=world#synk-platform-account=${ID}` },
  '한국어 공부': { url: back('world', `code=c&state=${S}`), tab: [pending('world'), intent(STUDY)] }, '한국어 공부를 취소': { url: back('world', `error=access_denied&state=${S}`), tab: [pending('world'), intent(STUDY)], acts: ['connect'] }, '한국어 공부가 끊김': { url: back('world', `code=c&state=${S}`), tab: [pending('world'), intent(STUDY)], server: cut, acts: ['retry-connect'] },
  '내 홈': { url: `${HOME}?product=platform` }, '내 홈으로 돌아옴': { url: back('platform', `code=c&state=${S}`), tab: [pending('platform')], end }, '내 홈이 시작한 로그인': { url: back('platform', `code=c&state=${S}`), tab: [pending('platform'), intent('synk.platform.login.intent', 'platform', S, { product: 'platform', method: 'google', route: '#home' })] },
  '내 홈이 취소됨': { url: back('platform', `error=access_denied&state=${S}`), tab: [pending('platform'), intent('synk.platform.login.intent', 'platform', S, { product: 'platform', method: 'google', route: '#home' })] }, '메신저': { url: `${HOME}?product=messenger` }, '모르는 앱': { url: `${HOME}?product=zzz` }, '쪽을 떠남': { url: `${HOME}?product=world`, acts: ['숨김'] },
};
let checks = 0; const kinds = new Set();
const equal = (name, a, b, end) => {
  if (end) assert.ok(a.seen[0][1].includes(end), `${name}: 공개본이 끝까지 가지 못했다. 흉내 서버의 답을 본다: ${a.seen[0][1]}`);
  assert.equal(JSON.stringify(b) === JSON.stringify(a), true, `${name}: 공개본과 다르다\n공개본 ${JSON.stringify(a).slice(0, 900)}\n후보   ${JSON.stringify(b).slice(0, 900)}`); checks += 1;
};
for (const [name, scene] of Object.entries(same)) { const [a, b] = await both(scene); equal(name, a, b, scene.end); kinds.add(JSON.stringify([a.gone.map((x) => x.split('?')[0]), a.seen[0]])); }
assert.ok(kinds.size >= 12, `흉내 화면이 갈래를 나누지 못한다: ${kinds.size}`);

// 2. /level/에서 온 로그인은 /level/로 돌아간다
const slot = 'synk.oauth.session.world', copy = (r, id) => r.seen.find(([x]) => x === id), done = (r, name) => { assert.equal(r.gone.at(-1), '바꾼다 /level/', name); assert.equal(JSON.parse(r.tab[slot]).access_token, 'token-1', name); assert.deepEqual(Object.keys(r.tab), [slot], `${name}: 쓰고 난 표가 남는다`); assert.deepEqual(r.thrown, [], name); checks += 1; };
const from = (query, more = {}) => ({ url: back('world', query), tab: [pending('world'), intent(LEVEL)], ...more });
const [was] = await both(from(`code=c&state=${S}`)); assert.deepEqual(was.gone, [], '공개본은 계정 화면에 머문다'); // 이 길이 필요한 까닭
done(await open(code.후보, from(`code=c&state=${S}`)), '돌아옴');
done(await open(code.후보, from(`code=c&state=${S}`, { server: { token: ['끊김'] }, acts: ['retry-connect'] })), '끊겼다가 다시');
const no = await open(code.후보, from(`error=access_denied&state=${S}`)); assert.match(copy(no, 'product-copy')[1], /SYNK LEVEL로 돌아가요/); assert.equal(copy(no, '.footer-links a[href="https://synk.im/world/"]')[4], '/level/'); assert.equal(copy(no, 'connect')[2], false); checks += 1;
const again = await open(code.후보, from(`error=access_denied&state=${S}`, { acts: ['connect'] })), to = new URL(again.gone.at(-1).slice(3)); assert.equal(to.pathname, '/auth/v1/oauth/authorize'); assert.equal(JSON.parse(again.tab[LEVEL]).state, to.searchParams.get('state'), '다시 시작한 로그인에도 LEVEL의 표가 붙는다');
done(await open(code.후보, { url: back('world', `code=c&state=${to.searchParams.get('state')}`), tab: Object.entries(again.tab) }), '취소하고 다시');
// 끊겼다가 다시 이은 뒤에 거절당해도, 이 쪽이 살아 있는 동안은 LEVEL에서 온 것을 기억한다
const refused = await open(code.후보, from(`code=c&state=${S}`, { server: { token: ['끊김', 400] }, acts: ['retry-connect', 'connect'] })), anew = new URL(refused.gone.at(-1).slice(3)).searchParams.get('state');
assert.match(copy(refused, 'product-copy')[1], /SYNK LEVEL로 돌아가요/); assert.equal(JSON.parse(refused.tab[LEVEL]).state, anew); checks += 1;
// 플랫폼에서 연 SYNK LEVEL에서 로그아웃한 탭이어도 돌아가고, 그 표시도 푼다
const ENTRY = 'synk.platform.entry.world', left = await open(code.후보, { url: back('world', `code=c&state=${S}`), tab: [pending('world'), intent(LEVEL), [ENTRY, { version: 1, accountId: ID, attempted: true, cancelled: true }]] });
assert.equal(left.gone.at(-1), '바꾼다 /level/'); assert.equal(JSON.parse(left.tab[ENTRY]).cancelled, false); assert.equal(JSON.parse(left.tab[slot]).access_token, 'token-1'); checks += 1;
// 남은 표가 다른 로그인을 가로채지 않는다
for (const [name, scene] of Object.entries({
  '다른 로그인의 콜백': { url: back('world', `code=c&state=${O}`), tab: [pending('world', O), intent(LEVEL)], end }, '10분이 지난 표': { url: back('world', `code=c&state=${S}`), tab: [pending('world'), [LEVEL, { ...intent(LEVEL)[1], createdAt: T - 700000 }]], end },
  '콜백이 아닌 쪽': { url: `${HOME}?product=world`, tab: [intent(LEVEL)] }, '이미 로그인된 탭': { url: `${HOME}?product=world`, tab: [signed('world'), intent(LEVEL)], end }, '내 홈의 로그인': { url: back('platform', `code=c&state=${S}`), tab: [pending('platform'), intent(LEVEL)], end },
  '한국어 공부가 먼저': { url: back('world', `code=c&state=${S}`), tab: [pending('world'), intent(STUDY), intent(LEVEL)] },
})) { const [a, b] = await both(scene); for (const r of [a, b]) delete r.tab[LEVEL]; equal(`LEVEL의 남은 표, ${name}`, a, b, scene.end); }
console.log(`통과 ${checks}가지(다른 로그인 ${Object.keys(same).length}가지는 공개본과 같다, 화면 갈래 ${kinds.size})`);
