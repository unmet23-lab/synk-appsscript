// 맞춤 앞면 다리(createFrontEntry)의 「내 사진」 받기를 동작으로 본다: 가짜 me2Photo · 가짜 시계 · 가짜 틀 api로 다리를 그대로 돌려,
// 다리가 틀에 넘기는 state의 student.face를 본다. 브라우저 시험(experiences/world-front/qa/내사진.mjs)이 화면을, 이 시험이 시간 규칙을 맡는다.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {createFrontEntry} from '../experiences/synk-world-app/world-front-entry.mjs';

const URL_A = 'https://qiwxeddwwnzkwalpsuty.supabase.co/storage/v1/object/sign/me2-media/qa/a.jpg?token=1';
const URL_A2 = 'https://qiwxeddwwnzkwalpsuty.supabase.co/storage/v1/object/sign/me2-media/qa/a.jpg?token=2';
const URL_B = 'https://qiwxeddwwnzkwalpsuty.supabase.co/storage/v1/object/sign/me2-media/qa/b.jpg?token=1';

// 다리가 부르는 브라우저 전역(틀 dialog · iframe · 주소)만 흉내 낸다
function fakeElement() {
  return {id: '', className: '', title: '', src: '', open: false, isConnected: true, setAttribute() {}, append() {}, addEventListener() {}, removeEventListener() {},
    showModal() { this.open = true; }, show() { this.open = true; }, close() { this.open = false; }, remove() { this.isConnected = false; }};
}
function installGlobals() {
  globalThis.window = {addEventListener() {}, removeEventListener() {}};
  globalThis.document = {createElement: () => fakeElement(), body: {append() {}}, querySelector: () => null};
  globalThis.location = {hostname: 'synk.im', search: '', href: 'https://synk.im/world/'};
}

// 가짜 me2Photo: 부를 때마다 약속 하나를 만들고, 시험이 그 약속을 원하는 때에 푼다
function photoSource() {
  const asks = [];
  const me2Photo = () => new Promise(resolve => asks.push(resolve));
  return {me2Photo, asks};
}

function makeEntry({me2Photo, account = {id: 'A'}}) {
  const night = Date.now() - 90e3;
  const arrival = {version: 1, stage: 'left', dream: 'idol', name: '볼로르', nameEn: 'Bolor', call: '언니', from: '몽골', look: null, photo: 'me',
    best: {s1e01: {n: 3, t2: true, tr: false}}, scenes: [{id: 's1e01.wrap', at: night, lines: 4}], momAnswer: 'fix', momAt: night, updatedAt: night};
  const store = new Map();
  const storage = {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)};
  const client = {snapshot: {accountId: account.id}};
  const entry = createFrontEntry({client: () => client, life: {progress: {arrival: () => arrival}, education: null}, home: {state: {reduced: false}, planLabel: e => e?.label || ''},
    worldUrl: p => `https://synk.im/world/${p}`, launchGame() {}, openLife() {}, signIn() {}, openStory() {}, profile() {}, storage,
    hangulReading: async () => ({answer: 'reads'}), setHangulReading: async () => {}, me2Photo});
  const shown = [];
  const api = {setLang() {}, show: state => shown.push(state)};
  return {entry, client, shown, api};
}
// 틀을 올리고(enter) 틀이 준비됐다고 알린다. 다리는 그 뒤 첫 state를 짓는다.
function open(entry, api) { const p = entry.enter(); window.SYNKFrontHost.ready(api); return p; }
// 가짜 시계는 setTimeout만 바꾼다. setImmediate로 몇 바퀴 돌려 걸린 약속 사슬을 다 풀고, 그래도 안 끝나면 「기다린다」로 본다.
const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const HANG = Symbol('hang');
const now = async (p, what = '시계를 움직이지 않아도 바로 나와야 한다') => { const v = await Promise.race([p, flush().then(() => HANG)]); assert.notEqual(v, HANG, what); return v; };

test.beforeEach(() => { installGlobals(); mock.timers.enable({apis: ['setTimeout', 'Date'], now: 1_790_000_000_000}); });
test.afterEach(() => { mock.timers.reset(); });

test('사진을 바로 받으면 얼굴 원에 쓰고, 4분 안에는 다시 묻지 않으며, 4분이 지나면 새 주소를 받는다', async () => {
  const src = photoSource(), {entry, shown, api} = makeEntry({me2Photo: src.me2Photo});
  const opened = open(entry, api);
  await flush(); assert.equal(src.asks.length, 1, '처음 그릴 때 한 번 묻는다');
  src.asks[0](URL_A);
  assert.equal(await now(opened), true);
  assert.equal(shown.at(-1).student.face, URL_A);
  assert.deepEqual(shown.at(-1).student.faceCrop, {fx: .5, fy: .36, fw: .34, w: 1152, h: 1536});
  mock.timers.tick(3 * 60e3);
  const again = await now(entry.host.more());
  assert.equal(again.student.face, URL_A, '4분 안에는 받은 주소를 다시 쓴다');
  assert.equal(src.asks.length, 1);
  mock.timers.tick(61e3);
  const later = entry.host.more();
  await flush(); assert.equal(src.asks.length, 2, '4분이 지나면 다시 묻는다');
  src.asks[1](URL_A2);
  assert.equal((await now(later)).student.face, URL_A2);
  entry.drop();
});

test('사진을 못 받으면 얼굴 없이 그리고, 1분 동안은 다시 묻지 않는다', async () => {
  const src = photoSource(), {entry, shown, api} = makeEntry({me2Photo: src.me2Photo});
  const opened = open(entry, api);
  await flush(); src.asks[0](null);
  await now(opened);
  assert.equal(shown.at(-1).student.face, null);
  mock.timers.tick(30e3);
  assert.equal((await now(entry.host.more())).student.face, null);
  assert.equal(src.asks.length, 1, '1분 안에는 다시 묻지 않는다');
  mock.timers.tick(31e3);
  const later = entry.host.more();
  await flush(); assert.equal(src.asks.length, 2, '1분이 지나면 다시 묻는다');
  src.asks[1](URL_A);
  assert.equal((await now(later)).student.face, URL_A);
  entry.drop();
});

test('사진이 늦으면 2.5초만 한 번 기다리고, 늦게 와도 틀에 다시 그리라고 하지 않으며, 다음에 지을 때 쓴다', async () => {
  const src = photoSource(), {entry, shown, api} = makeEntry({me2Photo: src.me2Photo});
  const opened = open(entry, api);
  await flush();
  mock.timers.tick(2500);
  assert.equal(await now(opened), true);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].student.face, null, '2.5초 안에 못 받으면 얼굴 없이 먼저 그린다');
  // 아직 걸린 요청은 다시 기다리지 않는다 — 시계를 움직이지 않아도 state가 바로 나온다
  const quick = await now(entry.host.more(), '걸린 요청은 다시 기다리지 않는다');
  assert.equal(quick.student.face, null);
  assert.equal(src.asks.length, 1, '걸린 요청을 두고 새로 묻지 않는다');
  src.asks[0](URL_A);
  await flush();
  assert.equal(shown.length, 1, '늦게 온 사진으로 틀에 다시 그리라고 하지 않는다');
  assert.equal((await now(entry.host.more())).student.face, URL_A, '받은 사진은 다음에 지을 때 들어간다');
  assert.equal(src.asks.length, 1);
  entry.drop();
});

test('계정이 바뀌면 앞 계정의 사진 주소를 쓰지 않고 새 계정 것을 묻는다', async () => {
  const src = photoSource(), {entry, client, shown, api} = makeEntry({me2Photo: src.me2Photo});
  const first = open(entry, api);
  await flush(); src.asks[0](URL_A);
  await now(first);
  assert.equal(shown.at(-1).student.face, URL_A);
  client.snapshot = {accountId: 'B'};
  assert.equal(await now(entry.host.more()), null, '앞 계정의 틀은 새 계정에 state를 주지 않는다');
  const second = open(entry, api);
  await flush();
  assert.equal(src.asks.length, 2, '새 계정은 새로 묻는다');
  src.asks[1](URL_B);
  await now(second);
  assert.equal(shown.at(-1).student.face, URL_B);
  entry.drop();
});

test('손님은 묻지 않고 얼굴 없이 그린다', async () => {
  const src = photoSource(), {entry, client, shown, api} = makeEntry({me2Photo: src.me2Photo});
  client.snapshot = null;
  // 손님 기록은 guestArrival에서 온다 — 이 시험은 계정 기록 함수만 주므로 손님에게도 같은 기록을 보이게 다시 만든다
  const guest = createFrontEntry({client: () => client, life: {progress: {arrival: () => null}, education: null}, home: {state: {reduced: false}},
    guestArrival: () => ({version: 1, stage: 'left', dream: 'idol', name: '볼로르', look: null, photo: 'me', scenes: [], updatedAt: Date.now() - 90e3}),
    worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, openStory() {}, profile() {},
    storage: {getItem: () => null, setItem() {}, removeItem() {}}, hangulReading: async () => null, setHangulReading: async () => {}, me2Photo: src.me2Photo});
  const opened = open(guest, api);
  await flush();
  assert.equal(src.asks.length, 0, '손님은 서버에 묻지 않는다');
  assert.equal(await now(opened), true);
  assert.equal(shown.at(-1).student.face, null);
  guest.drop(); entry.drop();
});
