// SYNK HANGUL 365 로그인 갈래(계정 잇기 설계 D2 · D3) — WORLD 클라이언트를 빌린 쓰임의 결속, 받은 시각과 함께 두는 세션, 콜백 오류 뒤에도 남는 쓰임,
// 「다시 확인」 표시와 포털의 다시 로그인 주소.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registrationFields } from '../src/google-auth.mjs';
import {
  finishMongleLogin, MONGLE_HOME, MONGLE_INTENT, MONGLE_RELOGIN, MONGLE_SESSION, mongleIntent, mongleRelogin, mongleTrip, reloginAddress, rememberMongleLogin,
} from '../src/mongle-login.mjs';

const memory = () => {
  const map = new Map();
  return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); }, map };
};
const T = 1_800_000_000_000;
const STATE = 's'.repeat(40);
const CALLBACK = 'https://synk.im/account/client.html?product=world';
const pending = (storage, extra = {}) => storage.setItem('synk.oauth.pending.world', JSON.stringify({
  product: 'world', state: STATE, verifier: 'v'.repeat(43), clientId: 'world-client', redirectUri: CALLBACK, createdAt: T, ...extra,
}));
const at = (query) => `${CALLBACK}&${query}`;

test('앱이 시작한 WORLD 로그인에 쓰임을 묶고, 그 콜백에서만 이 갈래로 돌아간다', () => {
  const storage = memory();
  assert.throws(() => rememberMongleLogin(storage, { now: T }), /다시 시작/);
  pending(storage);
  const intent = rememberMongleLogin(storage, { now: T + 1000 });
  assert.deepEqual(intent, { v: 1, state: STATE, createdAt: T, redirectUri: CALLBACK, clientId: 'world-client' });
  assert.deepEqual(mongleIntent({ storage, url: at(`code=c&state=${STATE}`), product: 'world', now: T + 2000 }), intent);
  assert.equal(mongleIntent({ storage, url: at(`code=c&state=${STATE}`), product: 'platform', now: T + 2000 }), null, '다른 제품은 보지 않는다');
  // 다른 로그인의 콜백(state가 다름)은 이 갈래가 아니다 — 쓰임을 지운다
  assert.equal(mongleIntent({ storage, url: at(`code=c&state=${'o'.repeat(40)}`), product: 'world', now: T + 2000 }), null);
  assert.equal(storage.getItem(MONGLE_INTENT), null);
});

test('콜백이 취소나 오류로 끝나도 쓰임을 지우지 않는다 — 로그인 단추가 새 state에 다시 묶고, 콜백이 아닌 주소로 새로 연 화면은 가로채지 않는다(5-A8 · 카본 화면 B2)', () => {
  const storage = memory();
  pending(storage);
  rememberMongleLogin(storage, { now: T });
  assert.ok(mongleIntent({ storage, url: at(`error=access_denied&state=${STATE}`), product: 'world', now: T + 1000 }));
  storage.removeItem('synk.oauth.pending.world'); // consumeCallback이 요청을 쓰고 지운 뒤
  // 주소를 비운 뒤의 「연결 다시 확인」은 그 문서가 기억한다(client.mjs mongleDoc). 같은 탭에서 SYNK LEVEL 계정 화면을 새로 열면 쓰임을 보지 않되 지우지도 않는다
  assert.equal(mongleIntent({ storage, url: CALLBACK, product: 'world', now: T + 2000 }), null, '콜백이 아닌 주소는 가로채지 않는다');
  assert.notEqual(storage.getItem(MONGLE_INTENT), null, '쓰임은 남는다');
  const next = 'n'.repeat(40);
  pending(storage, { state: next, createdAt: T + 3000 });
  const again = rememberMongleLogin(storage, { now: T + 3000 });
  assert.equal(again.state, next);
  assert.deepEqual(mongleIntent({ storage, url: at(`code=c&state=${next}`), product: 'world', now: T + 4000 }), again);
  // 쓰임은 시작한 뒤 10분까지만 산다
  assert.equal(mongleIntent({ storage, url: at(`error=access_denied&state=${next}`), product: 'world', now: T + 3000 + 600001 }), null);
  assert.equal(storage.getItem(MONGLE_INTENT), null);
});

test('취소한 뒤 같은 탭에서 새로 연 WORLD 로그인은 앞 쓰임을 이어받지 않는다 — 새 요청의 콜백은 코드든 취소든 state가 달라 쓰임을 버린다(GPT 화면 GB9)', () => {
  for (const callback of ['code=c', 'error=access_denied']) {
    const storage = memory();
    pending(storage);
    rememberMongleLogin(storage, { now: T });
    assert.ok(mongleIntent({ storage, url: at(`error=access_denied&state=${STATE}`), product: 'world', now: T + 1000 }), '취소한 콜백은 이 앱 갈래다');
    storage.removeItem('synk.oauth.pending.world'); // consumeCallback이 요청을 쓰고 지운 뒤
    // 같은 탭에서 일반 WORLD 연결 주소를 새로 연다 — 콜백이 아니라 가로채지 않고, WORLD가 새 요청을 적는다(쓰임은 다시 묶지 않는다)
    assert.equal(mongleIntent({ storage, url: CALLBACK, product: 'world', now: T + 2000 }), null);
    const world = 'w'.repeat(40);
    pending(storage, { state: world, createdAt: T + 2000 });
    assert.equal(mongleTrip(storage, null, T + 2500), false, '포털도 이 앱의 이름을 쓰지 않는다');
    assert.equal(mongleIntent({ storage, url: at(`${callback}&state=${world}`), product: 'world', now: T + 3000 }), null, `${callback}: 새 요청의 콜백은 이 앱 갈래가 아니다`);
    assert.equal(storage.getItem(MONGLE_INTENT), null, `${callback}: 앞 쓰임을 버렸다`);
  }
});

test('계정 화면은 쓰임을 콜백 주소에서만 읽고, 그 문서의 다시 시작만 기억해 이 앱으로 돌아간다(카본 화면 B2)', () => {
  const src = fs.readFileSync(new URL('../src/client.mjs', import.meta.url), 'utf8');
  assert.match(src, /^let mongleDoc = false;\r?$/m);
  assert.match(src, /const mongleEntry=product==='world'&&!studyEntry&&!!\(pendingExchange&&mongleReturn\|\|mongleDoc\|\|mongleIntent\(\{storage:sessionStorage,url:location\.href,product\}\)\);\s*if\(mongleEntry\)mongleDoc=true;/);
});

test('코드 콜백은 요청과 쓰임의 클라이언트와 돌아온 주소가 같아야 한다', () => {
  const storage = memory();
  pending(storage);
  rememberMongleLogin(storage, { now: T });
  pending(storage, { clientId: 'other-client' });
  assert.equal(mongleIntent({ storage, url: at(`code=c&state=${STATE}`), product: 'world', now: T + 1000 }), null);
  for (const bad of ['{', JSON.stringify({ v: 2, state: STATE, createdAt: T, clientId: 'c', redirectUri: CALLBACK }), JSON.stringify({ v: 1, state: 'short', createdAt: T, clientId: 'c', redirectUri: CALLBACK })]) {
    storage.setItem(MONGLE_INTENT, bad);
    assert.equal(mongleIntent({ storage, url: CALLBACK, product: 'world', now: T }), null, bad);
    assert.equal(storage.getItem(MONGLE_INTENT), null);
  }
});

test('받은 세션은 받은 시각과 함께 이 앱의 탭 세션 칸에 두고, 돌아갈 곳은 /korean/mongle/ 하나다', () => {
  const storage = memory();
  pending(storage);
  const intent = rememberMongleLogin(storage, { now: T });
  assert.throws(() => finishMongleLogin(storage, { access_token: '' }, intent, { now: T + 5 }), /다시 시작/);
  assert.equal(finishMongleLogin(storage, { access_token: 'a', refresh_token: 'r', expires_at: T + 3600000 }, intent, { now: T + 5 }), MONGLE_HOME);
  assert.deepEqual(JSON.parse(storage.getItem(MONGLE_SESSION)), { access_token: 'a', refresh_token: 'r', expires_at: T + 3600000, at: T + 5 });
  assert.equal(storage.getItem(MONGLE_INTENT), null);
  assert.equal(storage.getItem('synk.oauth.session.world'), null, 'SYNK LEVEL의 세션 칸에는 두지 않는다');
  // 이미 끝난 쓰임으로 다시 마치지 못한다
  assert.throws(() => finishMongleLogin(storage, { access_token: 'b' }, intent, { now: T + 6 }), /바뀌었어요/);
});

test('「다시 확인」 표시가 있으면 포털의 다시 로그인 길로 간다 — 주소는 설정의 포털 자리에 reauth와 next만 싣는다', t => {
  const local = memory();
  assert.equal(mongleRelogin(local), false);
  local.setItem(MONGLE_RELOGIN, JSON.stringify({ at: T }));
  assert.equal(mongleRelogin(local), true);
  local.setItem(MONGLE_RELOGIN, '{');
  assert.equal(mongleRelogin(local), false);
  assert.equal(mongleRelogin(null), false);
  // 저장소를 주지 않으면 이 창의 localStorage를 읽고, 그 접근이 막힌 브라우저에서는 없는 것으로 친다
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
  const marked = memory();
  marked.setItem(MONGLE_RELOGIN, JSON.stringify({ at: T }));
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => marked });
  assert.equal(mongleRelogin(), true);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('SecurityError'); } });
  assert.equal(mongleRelogin(), false);
  const authorize = 'https://auth.example.test/auth/v1/oauth/authorize?response_type=code&client_id=world-client&state=x';
  for (const portal of ['https://synk.im/id/', 'https://synk.im/id/?view=signup#top']) {
    const href = new URL(reloginAddress(authorize, portal));
    assert.equal(href.origin + href.pathname, 'https://synk.im/id/');
    assert.deepEqual([...href.searchParams.keys()], ['reauth', 'next']);
    assert.equal(href.searchParams.get('next'), authorize);
    assert.equal(href.hash, '');
  }
});

test('다시 로그인 길로 간 쓰임은 relogin을 남기고, 받은 세션에도 relogin이 붙는다 — 그냥 로그인한 세션에는 붙지 않는다(5-A8)', () => {
  const storage = memory();
  pending(storage);
  const plain = rememberMongleLogin(storage, { now: T });
  assert.equal('relogin' in plain, false);
  finishMongleLogin(storage, { access_token: 'a' }, plain, { now: T + 1 });
  assert.equal('relogin' in JSON.parse(storage.getItem(MONGLE_SESSION)), false);
  const again = rememberMongleLogin(storage, { now: T + 2, relogin: true });
  assert.equal(again.relogin, true);
  assert.deepEqual(mongleIntent({ storage, url: at(`code=c&state=${STATE}`), product: 'world', now: T + 3 }), again);
  finishMongleLogin(storage, { access_token: 'b' }, again, { now: T + 4 });
  assert.deepEqual(JSON.parse(storage.getItem(MONGLE_SESSION)), { access_token: 'b', at: T + 4, relogin: true });
  // relogin 칸에 다른 값이 든 쓰임은 깨진 꼴이다
  storage.setItem(MONGLE_INTENT, JSON.stringify({ ...again, relogin: 'yes' }));
  assert.equal(mongleIntent({ storage, url: CALLBACK, product: 'world', now: T + 5 }), null);
});

test('포털이 이 앱의 이름을 쓰는 것은 살아 있는 쓰임이 지금 진행 중인 WORLD 요청에 묶여 있을 때뿐이다', () => {
  const storage = memory();
  assert.equal(mongleTrip(storage, null, T), false);
  assert.equal(mongleTrip(null, null, T), false);
  pending(storage);
  rememberMongleLogin(storage, { now: T });
  assert.equal(mongleTrip(storage, null, T + 1), true);
  assert.equal(mongleTrip(storage, 'world-client', T + 1), true);
  assert.equal(mongleTrip(storage, 'other-client', T + 1), false);
  assert.equal(mongleTrip(storage, null, T + 600001), false, '10분이 지난 쓰임');
  // 포털이 따라갈 authorize 주소의 state를 주면 그 주소도 같은 요청이어야 한다(GPT 화면 GC7)
  assert.equal(mongleTrip(storage, 'world-client', T + 1, STATE), true);
  assert.equal(mongleTrip(storage, 'world-client', T + 1, 'x'.repeat(40)), false);
  // 같은 탭에서 SYNK LEVEL 로그인을 새로 시작하면(요청의 state가 바뀜) 이 앱의 길이 아니다
  pending(storage, { state: 'l'.repeat(40) });
  assert.equal(mongleTrip(storage, null, T + 1), false);
});

// D1 — 이 앱에서 들어간 계정 만들기도 SYNK 계정의 지금 규칙 그대로다(가입 화면은 제품마다 다르지 않다). 확인란 없이 이메일 가입이 안 되는 것은
// tests/portal-rate-limit.test.mjs 「만 14세」가 본다.
test('가입 화면은 이메일 가입에 만 14세 확인란을 두고, 어디에도 생년월일 칸이 없으며, Google 가입은 만 14세 미만을 받지 않는다(D1)', () => {
  const pages = ['index.html', 'client.html'].map(name => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
  assert.match(pages[0], /<input id="signup-age" type="checkbox">/);
  for (const page of pages) {
    assert.doesNotMatch(page, /type="date"|birth|생년월일을 (?:입력|적어|골라)/i, '생년월일을 묻는 칸이 없다');
  }
  const base = { country: 'MN', gender: 'unspecified', privacyAccepted: true };
  assert.throws(() => registrationFields({ ...base, age: '13' }), /14세 이상/);
  const fields = registrationFields({ ...base, age: '14' });
  assert.equal(fields.age, 14);
  assert.equal(Object.keys(fields).some(key => /birth/i.test(key)), false);
});
