// 서울행 앱 쪽(seoul-entry.mjs)을 실제 모듈 그대로 돌려 「링크로 들어올 때마다 첫 장면」의 저장 규칙과 로그인하고 돌아온 판의 학생증 묻기를 본다.
// 틀(iframe)은 흉내만 두고 부모 통로(window.SYNKSeoulHost)를 직접 불러 틀이 하는 저장을 흉내 낸다. 계정 setArrival은 실제처럼 앞 기록과 합친다.
import test from 'node:test';
import assert from 'node:assert/strict';

class Store {
  #m = new Map();
  getItem(k) { return this.#m.has(k) ? this.#m.get(k) : null; }
  setItem(k, v) { this.#m.set(k, String(v)); }
  removeItem(k) { this.#m.delete(k); }
  clear() { this.#m.clear(); }
  key(i) { return [...this.#m.keys()][i] ?? null; }
  get length() { return this.#m.size; }
}
const node = () => ({
  open: false, isConnected: true, style: {}, classList: { add() {}, remove() {} },
  append() {}, remove() {}, setAttribute() {}, addEventListener() {}, removeEventListener() {},
  show() { this.open = true; }, showModal() { this.open = true; }, close() { this.open = false; },
});
const panel = node();
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
define('localStorage', new Store());
define('sessionStorage', new Store());
define('location', { search: '', hostname: 'synk.im', pathname: '/world/' });
define('document', { body: node(), createElement: () => node(), querySelector: sel => sel === '#world-panel' ? panel : null });
define('window', globalThis);

const { createSeoulEntry, GUEST_ARRIVAL_KEY, roadKey, seoulText } = await import('../experiences/synk-world-app/seoul-entry.mjs');
const { readArrival } = await import('../experiences/synk-world-app/seoul-record.mjs');
const SEEN = 'synk.brand-opening.v1.seen';
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(res => setImmediate(res)); };

// 한 판: 타이틀 전 → 타이틀 누름 → 돌리기 → (묻기에 답) → 틀의 저장 두 번(꿈 고르기 · 이름) → 떠남
async function play(t, c) {
  // 틀을 기다리는 15초 타이머가 시험을 붙잡지 않게 setTimeout만 흉내 낸다(기다림은 setImmediate로)
  t.mock.timers.reset();   // 한 시험에서 두 판을 돌릴 수 있게
  t.mock.timers.enable({ apis: ['setTimeout'] });
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem('synk.world.lang', 'ko');
  sessionStorage.setItem(SEEN, '1');   // 이 탭에서 오프닝을 이미 봤다
  location.search = c.search || '';
  if (c.guest) localStorage.setItem(GUEST_ARRIVAL_KEY, JSON.stringify({ version: 1, ...c.guest }));
  let acc = c.acc ? readArrival({ version: 1, ...c.acc }) : null;
  const writes = [], starts = [], asked = [];
  const life = {
    ensure: async () => {},
    progress: {
      status: () => ({ scoped: true }),
      arrival: () => acc ? structuredClone(acc) : null,
      // 실제 setArrival과 같은 합침(life-progress: readArrival({...state.arrival, ...patch, version:1, updatedAt}))
      setArrival: patch => { writes.push(structuredClone(patch)); acc = readArrival({ ...(acc || {}), ...patch, version: 1, updatedAt: Date.now() }); return { arrival: acc }; },
      selectedTutor: () => !!c.tutor,
    },
  };
  const api = { start: o => starts.push(structuredClone(o || {})), begin() {}, unlock() {}, setLang() {}, wake() {} };
  const entry = createSeoulEntry({
    dramaPending: () => false, restored: Promise.resolve({}), life,
    client: () => ({ snapshot: c.owner === 'guest' ? null : { accountId: c.owner }, generation: 1 }),
    home: { tutor: () => ({ tutor: false }), toast() {}, state: { reduced: true } },
    worldUrl: () => 'about:blank', launchGame: async () => {}, show: title => asked.push(title), close() {}, selectLanguage() {},
    tutorStatus: () => ({ blocked: false }), native: () => false,
  });
  const rearmed = entry.beforeTitle();
  const seen = sessionStorage.getItem(SEEN);
  const host = globalThis.SYNKSeoulHost;
  assert.ok(host, '타이틀 아래에 틀을 미리 받는다');
  host.ready(api);
  await settle();
  const tapped = entry.tap();
  const running = entry.run();
  await settle();
  if (c.answer) { assert.equal(asked.length, 1, '학생증 저장을 묻는다'); entry.moveChoice(c.answer); await settle(); }
  const readGuestCopy = () => JSON.parse(localStorage.getItem(GUEST_ARRIVAL_KEY) || 'null');
  const guestBefore = readGuestCopy();
  // 학생증 전까지의 저장(꿈 고르기 · 이름)을 하고 그때의 기록을 적어 둔 뒤, card면 학생증이 나온 저장까지 한다
  let mid = null;
  if (globalThis.SYNKSeoulHost === host) {
    host.save({ stage: 'dream', dream: 'idol' });
    host.save({ name: '새학생', nameEn: 'New', sign: null });
    mid = { writes: writes.length, acc: acc && structuredClone(acc), guest: readGuestCopy() };
    if (c.card) host.save({ stage: 'card', issuedAt: 5000 });
    host.leave();
  }
  const how = await running;
  return { how, tapped, seen, rearmed, starts, writes, acc, asked, guestBefore, mid, guest: readGuestCopy() };
}
const fresh = r => { assert.equal(r.tapped, true, '타이틀 누름으로 바로 잇는다'); assert.equal(r.starts[0]?.at, 'title'); assert.equal(r.starts[0]?.arrival, undefined, '앞 기록을 틀에 싣지 않는다'); assert.equal(r.seen, null, '오프닝을 처음처럼 다시 보인다'); assert.equal(r.rearmed, true, '본 표시를 지웠다고 알려 안내 띠를 다시 붙이게 한다'); };
const FINISHED = { stage: 'left', dream: 'idol', name: '볼로르', look: 'mn_f', issuedAt: 1000, lights: 40, scenes: [{ id: 's1e01.wrap', at: 2000, lines: 4 }] };

test('링크로 다시 들어온 계정: 서울행을 끝낸 학생은 첫 장면부터 보여 주되 학생증이 나와도 기록을 덮지 않는다', async t => {
  const r = await play(t, { owner: 'a', acc: FINISHED, card: true });
  fresh(r);
  assert.equal(r.writes.length, 0);
  assert.equal(r.acc.stage, 'left'); assert.equal(r.acc.name, '볼로르'); assert.equal(r.acc.issuedAt, 1000);
  assert.equal(r.how, 'done');
});

test('링크로 다시 들어온 계정: 학생증을 받고 튜터를 고른 학생도 쓰지 않는다', async t => {
  const r = await play(t, { owner: 'a', tutor: true, acc: { ...FINISHED, stage: 'card' }, card: true });
  fresh(r);
  assert.equal(r.writes.length, 0);
  assert.equal(r.acc.name, '볼로르'); assert.equal(r.acc.issuedAt, 1000);
});

// 저장하지 않으면 이 학생이 1화를 마쳐도 2화를 열 학생증이 남지 않는다(장 261215-LIFE-seoul-drama-ep2-play 「1화를 마친 사실」 다섯째 줄)
test('링크로 다시 들어온 계정: 튜터만 고르고 학생증이 없는 학생은 이번 판을 저장한다', async t => {
  const none = await play(t, { owner: 'a', tutor: true, card: true });
  fresh(none);
  assert.deepEqual(none.writes[0], { stage: 'dream', dream: 'idol' }, '기록이 없으면 처음 온 학생처럼 곧바로 쓴다');
  assert.equal(none.acc.stage, 'card'); assert.equal(none.acc.name, '새학생'); assert.equal(none.acc.issuedAt, 5000);
  for (const stage of ['prologue', 'dream']) {
    const stopped = await play(t, { owner: 'a', tutor: true, acc: { stage, dream: 'actor', name: '볼로르' }, card: true });
    fresh(stopped);
    assert.equal(stopped.mid.writes, 0, `${stage}: 새 학생증 전에는 앞 기록이 그대로다`); assert.equal(stopped.mid.acc.name, '볼로르');
    assert.equal(stopped.writes.length, 1);
    assert.equal(stopped.acc.stage, 'card'); assert.equal(stopped.acc.dream, 'idol'); assert.equal(stopped.acc.issuedAt, 5000);
  }
});

const UNFINISHED = { stage: 'card', dream: 'actor', name: '볼로르', look: 'mn_f', issuedAt: 1000, photo: 'me', scenes: [{ id: 'x.y', at: 1500 }] };
test('링크로 다시 들어온 계정: 끝내지 않은 기록은 새 학생증이 나올 때 비우고 한 번에 쓴다', async t => {
  const r = await play(t, { owner: 'a', acc: UNFINISHED, card: true });
  fresh(r);
  assert.equal(r.mid.writes, 0, '학생증 전에는 쓰지 않는다');
  assert.equal(r.mid.acc.name, '볼로르'); assert.equal(r.mid.acc.issuedAt, 1000);
  assert.equal(r.writes.length, 1);
  assert.equal(r.acc.stage, 'card'); assert.equal(r.acc.dream, 'idol'); assert.equal(r.acc.name, '새학생'); assert.equal(r.acc.issuedAt, 5000);
  assert.equal(r.acc.photo, null); assert.equal(r.acc.look, null); assert.deepEqual(r.acc.scenes, []);
});

test('새 학생증 전에 끝난 판은 계정의 앞 기록을 남긴다', async t => {
  const a = await play(t, { owner: 'a', acc: UNFINISHED });
  assert.equal(a.writes.length, 0); assert.equal(a.acc.name, '볼로르'); assert.equal(a.acc.issuedAt, 1000); assert.equal(a.acc.photo, 'me');
});

test('새 학생증 전에 끝난 판은 손님의 앞 사본을 남긴다', async t => {
  const g = await play(t, { owner: 'guest', guest: FINISHED });
  assert.equal(g.guest.stage, 'left'); assert.equal(g.guest.name, '볼로르'); assert.equal(g.guest.lights, 40);
});

// 2화 지원서를 낸 기록(그룹 합류 설계 4절). 끝내지 않은 서울행(stage card)이어도 새 판이 덮지 않는다
const JOINED = { stage: 'card', dream: 'idol', name: '볼로르', call: '언니', team: 'rivet', addr: '언니', door: 'idol', issuedAt: 1000, epOpen: { s1e02: 10 }, epDone: { s1e02: 20 },
  room: [{ 쪽: '합류', id: 's1e05-r1', 때: 31, 값: null }], scenes: [{ id: 's1e01.wrap', at: 5 }] };
const kept = (a, why) => { for (const k of ['team', 'addr', 'door', 'epOpen', 'epDone', 'room', 'name', 'issuedAt', 'call']) assert.deepEqual(a[k], JOINED[k], `${why}: ${k}`); };

test('지원서를 낸 학생이 링크로 다시 들어와 새 학생증까지 가도 계정과 손님 사본의 진도가 남고, 틀은 그 기록(held)을 받는다', async t => {
  const a = await play(t, { owner: 'a', acc: JOINED, card: true });
  fresh(a); assert.equal(a.writes.length, 0); kept(a.acc, '계정'); kept(a.starts[0].held, '계정 held');
  const g = await play(t, { owner: 'guest', guest: JOINED, card: true });
  fresh(g); kept(g.guest, '손님'); kept(g.starts[0].held, '손님 held');
});

test('이어 가는 판(?seoul=1)과 손님 학생증 옮기기도 진도 칸을 잃지 않는다', async t => {
  const a = await play(t, { owner: 'a', search: '?seoul=1', acc: JOINED });
  assert.ok(a.writes.length > 0);
  for (const k of ['team', 'addr', 'door', 'epOpen', 'epDone', 'room']) { assert.deepEqual(a.acc[k], JOINED[k], k); assert.deepEqual(a.starts[0].arrival[k], JOINED[k], `틀 ${k}`); }
  const m = await play(t, { owner: 'a', guest: { ...JOINED, stage: 'left' }, answer: 'yes' });
  kept(m.acc, '옮긴 계정'); assert.equal(m.guest, null);
});

test('「내 길」 문 이름은 진도 기록을 따른다', () => {
  assert.equal(roadKey(null), 'road'); assert.equal(roadKey(readArrival({ version: 1, dream: 'idol' })), 'road');
  assert.equal(roadKey(readArrival({ version: 1, ...JOINED })), 'roadIdol'); assert.equal(roadKey(readArrival({ version: 1, ...JOINED, door: 'actor' })), 'roadActor');
  for (const lang of ['ko', 'en', 'mn']) for (const k of ['road', 'roadIdol', 'roadActor', 'roadMine']) assert.notEqual(seoulText(k, lang), k);
});

test('기록 없는 계정: 비우는 칸 없이 그대로 쓴다', async t => {
  const r = await play(t, { owner: 'a' });
  fresh(r);
  assert.deepEqual(r.writes[0], { stage: 'dream', dream: 'idol' });
  assert.equal(r.writes.length, 2);
});

test('링크로 다시 들어온 손님: 끝낸 사본은 새 학생증이 나올 때까지 그대로고, 그때 새로 쓴다', async t => {
  const r = await play(t, { owner: 'guest', guest: FINISHED, card: true });
  fresh(r);
  assert.equal(r.guestBefore?.stage, 'left', '누른 뒤에도 앞 사본이 남는다');
  assert.equal(r.mid.guest?.stage, 'left', '꿈을 고르고 이름을 써도 학생증 전에는 앞 사본 그대로'); assert.equal(r.mid.guest?.name, '볼로르');
  assert.equal(r.guest.stage, 'card'); assert.equal(r.guest.dream, 'idol'); assert.equal(r.guest.name, '새학생'); assert.equal(r.guest.issuedAt, 5000);
  assert.equal(r.guest.lights, 0); assert.equal(r.guest.look, null); assert.deepEqual(r.guest.scenes, []);
});

test('?seoul=1은 지금처럼 이어 간다(기록을 틀에 싣고 합쳐 쓴다)', async t => {
  const r = await play(t, { owner: 'a', search: '?seoul=1', acc: { stage: 'card', dream: 'actor', name: '볼로르', issuedAt: 1000 } });
  assert.equal(r.seen, '1', '오프닝 본 표시를 지우지 않는다'); assert.equal(r.rearmed, false, '안내 띠를 다시 붙이지 않는다');
  assert.equal(r.starts[0]?.at, 'road'); assert.equal(r.starts[0]?.arrival?.issuedAt, 1000);
  assert.equal(r.acc.issuedAt, 1000); assert.equal(r.acc.name, '새학생');
});

test('손님으로 하다 로그인하고 돌아오면(쿼리 없음) 학생증 저장을 먼저 묻고, 저장하면 이어 간다', async t => {
  const r = await play(t, { owner: 'a', guest: { stage: 'card', dream: 'actor', name: '볼로르', issuedAt: 1000 }, answer: 'yes' });
  assert.equal(r.tapped, false, '빈 학생으로 바로 열지 않는다');
  assert.equal(r.writes[0]?.name, '볼로르', '손님 학생증을 계정에 옮긴다');
  assert.equal(r.guest, null, '옮긴 뒤 이 기기 사본은 지운다');
  assert.equal(r.starts[0]?.at, 'road'); assert.equal(r.starts[0]?.arrival?.issuedAt, 1000, '옮긴 학생증으로 내 길을 연다');
  assert.equal(r.acc.issuedAt, 1000, '이어 가는 판은 기록을 비우지 않는다');
});

test('서울행을 끝낸 손님이 로그인하고 돌아와 저장하면 서울행 없이 관문으로 간다', async t => {
  const r = await play(t, { owner: 'a', guest: FINISHED, answer: 'yes' });
  assert.equal(r.how, 'skipped');
  assert.equal(r.acc.stage, 'left'); assert.equal(r.acc.issuedAt, 1000); assert.equal(r.guest, null);
});

test('저장을 거절하면 사본을 지우고 빈 학생으로 처음부터 연다', async t => {
  const r = await play(t, { owner: 'a', guest: { stage: 'card', dream: 'actor', name: '볼로르', issuedAt: 1000 }, answer: 'no' });
  assert.equal(r.guest, null);
  assert.equal(r.starts[0]?.at, 'title'); assert.equal(r.starts[0]?.arrival, null);
  assert.deepEqual(r.writes[0], { stage: 'dream', dream: 'idol' }, '옮기지 않았으니 처음 쓰기다');
});
