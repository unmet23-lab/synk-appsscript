// 미리 서울 새 한글 주의 조립 · 진도 (2026-12-15)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assemble, built, keysOf, split, join } from '../experiences/mongle-app/lib/compose.mjs';
import * as C from '../experiences/mongle-app/lib/course.mjs';
import { createSound, fileOf } from '../experiences/mongle-app/sound.mjs';
import { ACCOUNT_INVITE_DAYS } from '../experiences/mongle-app/lib/progress.mjs';

const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h).getTime();
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };

test('누른 낱자가 두벌식 자판처럼 글자로 지어진다', () => {
  const seen = [];
  const keys = [];
  for (const k of keysOf('몽골')) { keys.push(k); seen.push(assemble(keys)); }
  assert.deepEqual(seen, ['ㅁ', '모', '몽', '몽ㄱ', '몽고', '몽골']);
  assert.equal(assemble([...'ㄱㅏㄴㅏ']), '가나');
  assert.equal(assemble([...'ㅇㅗㅏ']), '와');
  assert.equal(assemble([...'ㅎㅘㅈㅏㅇㅅㅣㄹ']), '화장실');
  assert.equal(assemble([...'ㅇㅣㄹㄱ']), '읽');
  assert.equal(assemble([...'ㅇㅣㄹㄱㅓ']), '일거');
  assert.equal(assemble([...'ㄸㅓㄱㅂㅗㄲㅇㅣ']), '떡볶이');
  assert.equal(assemble([...'ㅏㅁ']), 'ㅏㅁ');
});

test('낱말을 낱자 몇 개까지 지은 모습에서 뒤 글자의 첫소리가 앞 글자에 붙지 않는다', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => built('가나', n)), ['', 'ㄱ', '가', '가ㄴ', '가나', '가나']);
  assert.deepEqual([3, 4, 5, 6].map((n) => built('몽골', n)), ['몽', '몽ㄱ', '몽고', '몽골']);
  for (const w of ['몽골', '강남', '서울', '떡볶이', '와이파이', '한국어']) {
    assert.equal(built(w, keysOf(w).length), w);
    assert.equal([...w].map((c) => join(...split(c))).join(''), w);
  }
});

test('소리가 없는 글쇠를 눌러도 소리 찾기가 멈추지 않는다', () => {
  // 첫소리 ㅇ은 홀로 낼 소리가 없다. 「와이파이」의 ㅇ을 누를 때 여기서 멎던 적이 있다
  for (const key of [undefined, null, '', 'ㅇ', '⇧', '안 돼요']) assert.equal(fileOf(key), null, String(key));
  assert.equal(fileOf('나'), 'yvs.mp3');
  assert.match(fileOf('jinhee:어서 오세요.'), /^s\/jinhee\/[0-9a-z]{14}\.mp3$/);
  assert.equal(fileOf('nobody:어서 오세요.'), null);
});

test('지은 Day는 앞 Day를 마치는 대로 같은 날에도 열린다', () => {
  let s = C.fresh();
  const now = at(2027, 1, 4);
  assert.equal(C.currentDay(s, 7), 1);
  s = C.reach(s, 1, 4, now);
  assert.equal(C.stepOf(s, 1), 4);
  s = C.finish(s, 1, now);
  assert.equal(C.currentDay(s, 7), 2);
  s = C.finish(s, 2, now + 60000);
  assert.equal(C.currentDay(s, 7), 3);
  assert.equal(C.currentDay(s, 2), null);
  assert.deepEqual(s.dates, ['2027-01-04']);
});

test('일주일에 이틀까지 쉬어도 이어지고, 끊겨도 0만 남지 않는다', () => {
  let s = C.fresh();
  for (const d of [4, 5, 7, 8, 10]) s = C.touch(s, at(2027, 1, d));
  const r = C.rhythm(s, at(2027, 1, 10, 20));
  assert.equal(r.run, 5);
  assert.deepEqual(r.week, [true, true, false, true, true, false, true]);
  // 오늘 아직 하지 않았어도 이어진다
  assert.equal(C.rhythm(s, at(2027, 1, 11)).run, 5);
  assert.equal(C.rhythm(s, at(2027, 1, 11)).today, false);
  // 셋을 내리 쉬면 새로 시작하지만 공부한 날 모두는 남는다
  const gone = C.rhythm(s, at(2027, 1, 20));
  assert.equal(gone.run, 0);
  assert.equal(gone.total, 5);
});

test('새벽 4시 전은 어제로 친다', () => {
  assert.equal(C.dateOf(at(2027, 1, 5, 3)), '2027-01-04');
  assert.equal(C.dateOf(at(2027, 1, 5, 4)), '2027-01-05');
});

test('저장한 것을 그대로 읽고, 깨진 저장은 새로 시작한다', () => {
  const st = mem();
  let s = C.setPref(C.fresh(), 'language', 'mn');
  s = C.setName(C.finish(s, 1, at(2027, 1, 4)), '볼드', 'Болд');
  s = C.addAlley(s, { lit: 12, day: 1 }, at(2027, 1, 4)).state;
  C.save(st, s);
  assert.deepEqual(C.load(st), s);
  st.setItem(C.STORAGE_KEY, '{oops');
  assert.deepEqual(C.load(st), C.fresh());
  assert.throws(() => C.setPref(s, 'language', 'ko'), RangeError);
});

test('골목 읽기는 바로 앞 내 기록과만 견준다', () => {
  let s = C.fresh();
  let r = C.addAlley(s, { lit: 9, day: 1 }, at(2027, 1, 4));
  assert.equal(r.prev, null);
  r = C.addAlley(r.state, { lit: 14, day: 2 }, at(2027, 1, 5));
  assert.equal(r.prev, 9);
});

test('매일 알림 파일은 내일 그 시각부터 날마다 울린다', () => {
  const f = C.reminderFile({ minute: 21 * 60 + 5, title: 'Miri Seoul, Day 2', now: at(2027, 1, 4) });
  assert.match(f, /DTSTART:20270105T210500\r\n/);
  assert.match(f, /RRULE:FREQ=DAILY/);
  assert.match(f, /SUMMARY:Miri Seoul\\, Day 2/);
  assert.ok(f.split('\r\n').every((l) => !l.includes('\n')));
});

/* ── 비운 차례마다의 칸과 이 앱만 비우기(기록 약속 개정안 5-6) ── */
// 열쇠를 훑을 수 있는 저장소. fail에 열쇠를 넣으면 그 열쇠 쓰기가 던진다
const store = (init = {}) => {
  const m = new Map(Object.entries(init)); const fail = new Set();
  return { m, fail, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (fail.has(k)) throw new Error('쓰기 막힘'); m.set(k, String(v)); }, removeItem: (k) => m.delete(k), keys: () => m.keys() };
};
// 한 번에 하나만 쥐는 탭 사이 자물쇠(이름은 하나뿐임을 본다)
const fakeLocks = () => {
  let tail = Promise.resolve(); const names = [];
  return { names, request(name, fn) { names.push(name); const run = tail.then(() => fn()); tail = run.catch(() => {}); return run; } };
};
// 엔진의 이 앱 차례를 든 코치. reset({ scope: 'app', to })는 to가 지금보다 클 때만 지운다(개정안 5-2)
const engineCoach = ({ turn = 0, gen = 1, resetOk = true, point = 'ok', caps = true } = {}) => {
  const c = { turn, gen, resets: [], points: 0 };
  if (caps) c.capabilities = () => Object.freeze({ setVariants: true, appTag: true, appReset: true });
  c.clearPoint = async () => { c.points += 1; if (point === 'throw') throw new Error('읽기 막힘'); return point === 'null' ? null : Object.freeze({ gen: c.gen, turn: c.turn }); };
  c.reset = async (arg) => {
    c.resets.push(arg);
    if (!resetOk) return { ok: false, code: 'STORAGE_ERROR' };
    const dropped = arg.to > c.turn ? 3 : 0; if (arg.to > c.turn) c.turn = arg.to;
    return { ok: true, dropped, point: Object.freeze({ gen: c.gen, turn: c.turn }) };
  };
  return c;
};
const used = () => ({ ...C.setPref(C.fresh(), 'language', 'mn'), days: { 1: { step: 0, doneAt: 1 } }, dates: ['2026-12-15'], name: { ko: '사라', own: 'Сара' } });
const POINT = Object.freeze({ gen: 1, turn: 0 });

test('진도는 비운 차례마다 다른 칸에 두고, 바닥은 꼴이 틀리면 0이다', () => {
  assert.equal(C.slotKey(0), C.STORAGE_KEY);
  assert.equal(C.slotKey(3), `${C.STORAGE_KEY}@3`);
  for (const bad of [-1, 1.5, '2', null]) assert.throws(() => C.slotKey(bad), RangeError, String(bad));
  const st = store();
  assert.equal(C.readFloor(st), 0);
  for (const [raw, want] of [['2', 2], ['0', 0], ['x', 0], ['-1', 0], ['1e3', 0], ['', 0]]) { st.m.set(C.FLOOR_KEY, raw); assert.equal(C.readFloor(st), want, raw); }
  const s = C.finish(used(), 2, at(2027, 1, 4));
  C.save(st, s, 2);
  assert.deepEqual(C.load(st, 2), s);
  assert.deepEqual(C.load(st, 0), C.fresh(), '다른 차례의 칸은 읽지 않는다');
  assert.equal(st.m.has(`${C.STORAGE_KEY}@2`), true);
});

test('진도 저장은 자물쇠 안에서 바닥을 다시 보고, 갚을 마침을 먼저 적은 뒤 진도를 쓴다', async () => {
  const st = store(); const locks = fakeLocks();
  const order = []; const setItem = st.setItem; st.setItem = (k, v) => { order.push(k); setItem(k, v); };
  assert.equal(await C.persist({ storage: st, locks }, 0, used(), { setId: 'set-7', variant: 'homework', point: POINT }), true);
  assert.deepEqual(order, [`${C.OWED_PREFIX}set-7`, C.STORAGE_KEY]);
  assert.deepEqual(locks.names, [C.LOCK_NAME]);
  assert.deepEqual(C.owedAt(st, 0), [{ setId: 'set-7', variant: 'homework', point: { gen: 1, turn: 0 } }]);
  assert.deepEqual(C.owedAt(st, 1), [], '다른 차례의 갚을 마침은 고르지 않는다');
  // 바닥이 이 탭의 차례보다 크면(다른 탭이 비웠다) 진도도 갚을 마침도 쓰지 않는다 — 지난 칸이 다시 남지 않는다
  st.m.clear(); order.length = 0; st.m.set(C.FLOOR_KEY, '1');
  assert.equal(await C.persist({ storage: st, locks }, 0, used(), { setId: 'set-8', variant: 'night', point: POINT }), false);
  assert.deepEqual(order, []);
  assert.equal(st.m.has(C.STORAGE_KEY), false);
  // Web Locks가 없는 브라우저는 자물쇠 없이 바로 쓴다
  assert.equal(await C.persist({ storage: st, locks: null }, 1, used()), true);
  assert.equal(st.m.has(`${C.STORAGE_KEY}@1`), true);
  // 쓰기가 막히면 약속이 거절된다
  st.fail.add(`${C.STORAGE_KEY}@1`);
  await assert.rejects(C.persist({ storage: st, locks }, 1, used()));
  // 꼴이 틀린 갚을 마침 칸은 고르지 않고, 갚은 칸은 지운다
  st.m.set(`${C.OWED_PREFIX}bad`, '{oops'); st.m.set(`${C.OWED_PREFIX}set-9`, JSON.stringify({ turn: 1, variant: 'scene', point: { gen: 1 } }));
  st.m.set(`${C.OWED_PREFIX}set-10`, JSON.stringify({ turn: 1, variant: 'scene', point: { gen: 2, turn: 1 } }));
  assert.deepEqual(C.owedAt(st, 1), [{ setId: 'set-10', variant: 'scene', point: { gen: 2, turn: 1 } }]);
  C.dropOwed(st, 'set-10');
  assert.deepEqual(C.owedAt(st, 1), []);
});

test('같은 차례를 읽은 두 탭이 차례로 저장해도 늦게 쓴 탭의 낡은 진도가 앞선 진도를 덮지 않는다(늘기만 하는 칸은 합친다)', async () => {
  const st = store(); const locks = fakeLocks();
  const base = C.load(st, 1); // 두 탭이 같은 빈 칸(차례 1)에서 출발한다
  const now = at(2027, 1, 4);
  // A는 Day 1의 다섯째 걸음까지 걷고 Day 2를 마쳤다
  let a = C.reach(base, 1, 5, now); a = C.finish(a, 2, now); a = C.markShown(a, 'remind'); a = C.markSaid(a, 'open.n11');
  assert.equal(await C.persist({ storage: st, locks }, 1, a), true);
  // B는 처음 읽은 상태로 Day 1의 첫 걸음만 저장한다. 이름과 설정은 B가 고른 것이 남는다
  let b = C.reach(base, 1, 1, at(2027, 1, 5)); b = C.setName(b, '사라', 'Сара'); b = C.setPref(b, 'tutor', 'yuzu'); b = C.markSaid(b, 'open.y05');
  assert.equal(await C.persist({ storage: st, locks }, 1, b), true);
  const got = C.load(st, 1);
  assert.equal(C.stepOf(got, 1), 5, 'A의 걸음이 남는다');
  assert.equal(C.isDone(got, 2), true, 'A가 마친 Day가 남는다');
  assert.deepEqual(got.dates, [...new Set([...a.dates, ...b.dates])].sort(), '공부한 날은 합친다');
  assert.deepEqual(got.shown, ['remind']);
  assert.deepEqual(got.said, ['open.n11', 'open.y05']);
  assert.deepEqual(got.name, { ko: '사라', own: 'Сара' });
  assert.equal(got.prefs.tutor, 'yuzu');
  // 한쪽이 마친 Day는 다른 쪽의 걸음보다 앞선다. 걸음은 큰 쪽을 남긴다
  const m = C.merge({ ...C.fresh(), days: { 3: { step: 4, doneAt: null }, 4: { step: 0, doneAt: 7 } } }, { ...C.fresh(), days: { 3: { step: 2, doneAt: null }, 4: { step: 6, doneAt: null }, 5: { step: 1, doneAt: null } } });
  assert.deepEqual(m.days, { 3: { step: 4, doneAt: null }, 4: { step: 0, doneAt: 7 }, 5: { step: 1, doneAt: null } });
  // 고른 말은 걸음마다 따로다. 이 탭이 고르지 않은 걸음의 고른 말은 남고, 같은 걸음은 이 탭의 것이다
  assert.deepEqual(C.merge(C.keepMine(C.keepMine(C.fresh(), 'cafe', ['커피']), 'shop', ['물']), C.keepMine(C.fresh(), 'cafe', ['주스'])).mine, { cafe: ['주스'], shop: ['물'] });
  // 한 탭만 쓰면 합친 것이 그 탭의 진도와 같다
  assert.deepEqual(C.merge(C.fresh(), a), a);
});

test('바닥보다 작은 차례의 진도와 갚을 마침 칸만 지우고 다른 칸은 남긴다', () => {
  const owed = (turn) => JSON.stringify({ turn, variant: 'scene', point: { gen: 1, turn } });
  const st = store({ [C.STORAGE_KEY]: '{}', [`${C.STORAGE_KEY}@1`]: '{}', [`${C.STORAGE_KEY}@2`]: '{}', [`${C.STORAGE_KEY}@02`]: '{}', [`${C.OWED_PREFIX}a`]: owed(0), [`${C.OWED_PREFIX}b`]: owed(2), [`${C.OWED_PREFIX}c`]: 'x',
    [C.FLOOR_KEY]: '2', 'synk.mongle-day.v1': '{}', 'synk.miri-week.v1x': '{}', other: '1' });
  assert.equal(C.sweep(st, 2), 4);
  assert.deepEqual([...st.m.keys()].sort(), [C.FLOOR_KEY, `${C.STORAGE_KEY}@02`, `${C.STORAGE_KEY}@2`, `${C.OWED_PREFIX}b`, 'other', 'synk.miri-week.v1x', 'synk.mongle-day.v1'].sort());
});

test('이 앱만 비우기: 저장이 막혔거나 Web Locks가 없거나 엔진이 서지 않았으면 아무것도 지우지 않는다', async () => {
  const before = { [C.STORAGE_KEY]: JSON.stringify(used()), [`${C.OWED_PREFIX}s1`]: JSON.stringify({ turn: 0, variant: 'scene', point: POINT }) };
  const cases = [
    ['저장이 막힌 브라우저', { durable: false, locks: fakeLocks(), idb: true }, engineCoach(), 'no-storage'],
    ['Web Locks 없음', { durable: true, locks: null, idb: true }, engineCoach(), 'unsupported'],
    ['IndexedDB 없음에 저장 막힘', { durable: false, locks: fakeLocks(), idb: false }, null, 'no-storage'],
    ['저장 막힘에 Web Locks도 없음', { durable: false, locks: null, idb: true }, engineCoach(), 'no-storage'],
    ['엔진이 서지 않음', { durable: true, locks: fakeLocks(), idb: true }, null, 'no-engine'],
    ['옛 엔진(appReset을 알리지 않음)', { durable: true, locks: fakeLocks(), idb: true }, engineCoach({ caps: false }), 'no-engine'],
    ['비운 자리를 못 읽음', { durable: true, locks: fakeLocks(), idb: true }, engineCoach({ point: 'null' }), 'no-point'],
    ['비운 자리 읽기가 던짐', { durable: true, locks: fakeLocks(), idb: true }, engineCoach({ point: 'throw' }), 'no-point'],
  ];
  for (const [name, env, coach, why] of cases) {
    const st = store(before);
    const r = await C.clearApp({ storage: st, ...env }, coach);
    assert.deepEqual(r, { ok: false, why }, name);
    assert.deepEqual(Object.fromEntries(st.m), before, `${name}: 저장소 그대로`);
    assert.deepEqual(coach?.resets ?? [], [], `${name}: 엔진을 비우지 않는다`);
  }
  // 바닥 쓰기가 실패하면 진도도 엔진도 지우지 않는다
  const st = store(before); st.fail.add(C.FLOOR_KEY);
  const coach = engineCoach();
  assert.deepEqual(await C.clearApp({ storage: st, durable: true, locks: fakeLocks(), idb: true }, coach), { ok: false, why: 'floor' });
  assert.deepEqual(Object.fromEntries(st.m), before);
  assert.deepEqual(coach.resets, []);
});

test('이 앱만 비우기: 바닥을 먼저 올려 비우기를 정하고, 지난 칸을 지운 뒤 엔진을 그 차례로 비운다', async () => {
  const keep = { 'synk.mongle-day.v1': '{"day":3}', 'synk.world.guest': 'x' };
  const st = store({ ...keep, [C.STORAGE_KEY]: JSON.stringify(used()), [`${C.OWED_PREFIX}s1`]: JSON.stringify({ turn: 0, variant: 'scene', point: POINT }) });
  const locks = fakeLocks(); const coach = engineCoach({ turn: 0 });
  // 엔진을 비우는 동안 바닥은 이미 올라 있고 지난 칸은 없다
  const reset = coach.reset; coach.reset = async (arg) => { assert.equal(C.readFloor(st), 1); assert.equal(st.m.has(C.STORAGE_KEY), false); return reset(arg); };
  assert.deepEqual(await C.clearApp({ storage: st, durable: true, locks, idb: true }, coach), { ok: true, turn: 1, engine: 'cleared' });
  assert.deepEqual(coach.resets, [{ scope: 'app', to: 1 }]);
  assert.deepEqual(Object.fromEntries(st.m), { ...keep, [C.FLOOR_KEY]: '1' }, '다른 체험과 옛 화면의 칸은 그대로');
  assert.deepEqual(locks.names, [C.LOCK_NAME]);
  // 새 차례는 바닥과 엔진 차례 가운데 큰 값에 하나를 더한 값이다
  const ahead = engineCoach({ turn: 4 });
  assert.equal((await C.clearApp({ storage: st, durable: true, locks, idb: true }, ahead)).turn, 5);
  assert.equal(C.readFloor(st), 5);
  // 엔진 쪽이 실패해도 바닥은 되돌리지 않는다 — 진도는 비웠고 연습 기록은 엔진 따라잡기가 마저 지운다
  const broken = engineCoach({ turn: 5, resetOk: false });
  assert.deepEqual(await C.clearApp({ storage: st, durable: true, locks, idb: true }, broken), { ok: true, turn: 6, engine: 'pending' });
  assert.equal(C.readFloor(st), 6);
  // IndexedDB가 없는 기기는 엔진 기록이 있을 수 없어 바닥에 하나를 더하고 지난 칸만 지운다
  const bare = store({ [C.FLOOR_KEY]: '2', [`${C.STORAGE_KEY}@2`]: '{}', ...keep });
  assert.deepEqual(await C.clearApp({ storage: bare, durable: true, locks: fakeLocks(), idb: false }, null), { ok: true, turn: 3, engine: 'none' });
  assert.deepEqual(Object.fromEntries(bare.m), { [C.FLOOR_KEY]: '3', ...keep });
});

test('비우기 전 진도를 든 탭이 비운 뒤에 저장해도 지난 칸이 다시 남지 않는다', async () => {
  const st = store({ [C.STORAGE_KEY]: JSON.stringify(used()) }); const locks = fakeLocks(); const coach = engineCoach();
  const stale = C.load(st, 0);
  await C.clearApp({ storage: st, durable: true, locks, idb: true }, coach);
  assert.equal(await C.persist({ storage: st, locks }, 0, C.reach(stale, 1, 3, at(2027, 1, 4)), { setId: 'late', variant: 'scene', point: POINT }), false);
  assert.deepEqual([...st.m.keys()], [C.FLOOR_KEY]);
  // 같은 때 누른 두 탭의 저장과 비우기는 자물쇠 차례대로 돈다 — 비우기보다 먼저 쓴 진도는 비우기가 지운다
  const st2 = store(); const locks2 = fakeLocks();
  const wrote = C.persist({ storage: st2, locks: locks2 }, 0, used());
  const cleared = C.clearApp({ storage: st2, durable: true, locks: locks2, idb: true }, engineCoach());
  assert.equal(await wrote, true);
  assert.equal((await cleared).turn, 1);
  assert.equal(st2.m.has(C.STORAGE_KEY), false);
});

test('대조: 보는 차례는 바닥과 엔진 차례 가운데 큰 값이고, 바닥이 앞서면 엔진을 따라잡게 한다', async () => {
  const env = (st) => ({ storage: st, locks: fakeLocks() });
  // 코치가 없거나 비운 자리를 못 읽으면 바닥이 보는 차례이고 기록하지 않는다
  for (const coach of [null, engineCoach({ point: 'null' }), engineCoach({ point: 'throw' })]) {
    const st = store({ [C.FLOOR_KEY]: '2', [`${C.STORAGE_KEY}@1`]: '{}' });
    assert.deepEqual(await C.reconcile(env(st), coach), { view: 2, engine: null, point: null, behind: false });
    assert.equal(st.m.has(`${C.STORAGE_KEY}@1`), false, '바닥 아래 칸은 대조할 때마다 지운다');
  }
  // 엔진 차례가 바닥과 같으면 그대로 기록한다
  let st = store({ [C.FLOOR_KEY]: '2' });
  assert.deepEqual(await C.reconcile(env(st), engineCoach({ turn: 2, gen: 3 })), { view: 2, engine: 2, point: { gen: 3, turn: 2 }, behind: false });
  // 엔진 차례가 바닥보다 크면(진도 칸만 지워진 기기) 바닥을 엔진 차례로 올리고 그 아래 칸을 지운다
  st = store({ [C.FLOOR_KEY]: '1', [`${C.STORAGE_KEY}@1`]: '{}', [`${C.STORAGE_KEY}@3`]: '{}' });
  assert.deepEqual(await C.reconcile(env(st), engineCoach({ turn: 3 })), { view: 3, engine: 3, point: { gen: 1, turn: 3 }, behind: false });
  assert.equal(C.readFloor(st), 3);
  assert.deepEqual([...st.m.keys()].sort(), [C.FLOOR_KEY, `${C.STORAGE_KEY}@3`].sort());
  // 바닥이 엔진보다 크면(비우던 탭이 바닥을 쓴 뒤 닫혔다) 바닥까지 엔진을 비운다. 성공하면 기록하고, 실패하면 바닥을 보되 기록하지 않는다
  st = store({ [C.FLOOR_KEY]: '4' });
  const behind = engineCoach({ turn: 2 });
  assert.deepEqual(await C.reconcile(env(st), behind), { view: 4, engine: 4, point: { gen: 1, turn: 4 }, behind: false });
  assert.deepEqual(behind.resets, [{ scope: 'app', to: 4 }]);
  const stuck = engineCoach({ turn: 2, resetOk: false });
  // 따라잡기가 실패한 동안은 설정의 비우기 자리가 「마저 지우는 중」을 보인다
  assert.deepEqual(await C.reconcile(env(st), stuck), { view: 4, engine: null, point: null, behind: true });
  assert.deepEqual(stuck.resets, [{ scope: 'app', to: 4 }]);
  // 자물쇠 안에서 바닥을 다시 읽어, 그사이 다른 탭이 더 올린 바닥을 낡은 값으로 내려쓰지 않는다
  st = store({ [C.FLOOR_KEY]: '1' });
  const locks = fakeLocks(); const request = locks.request; locks.request = (name, fn) => { st.m.set(C.FLOOR_KEY, '9'); return request.call(locks, name, fn); };
  // 그때는 오른 바닥이 보는 차례이고, 엔진이 따라잡기 전이라 기록하지 않는다
  assert.deepEqual(await C.reconcile({ storage: st, locks }, engineCoach({ turn: 3 })), { view: 9, engine: null, point: null, behind: true });
  assert.equal(C.readFloor(st), 9);
  // Web Locks가 없는 브라우저는 바닥을 쓰지 않고 엔진 차례를 보는 차례로 삼기만 한다
  st = store();
  assert.deepEqual(await C.reconcile({ storage: st, locks: null }, engineCoach({ turn: 2 })), { view: 2, engine: 2, point: { gen: 1, turn: 2 }, behind: false });
  assert.equal(st.m.has(C.FLOOR_KEY), false);
  // 엔진의 자리를 읽는 사이 다른 탭이 비우며 바닥을 올리고 엔진을 비우기 전에 닫혔으면, 지난 차례를 기록할 차례로 돌려주지 않고 엔진을 바닥까지 따라잡게 한다
  st = store();
  const late = engineCoach({ turn: 0 }); const read = late.clearPoint; late.clearPoint = async () => { const p = await read(); st.m.set(C.FLOOR_KEY, '1'); return p; };
  assert.deepEqual(await C.reconcile(env(st), late), { view: 1, engine: 1, point: { gen: 1, turn: 1 }, behind: false });
  assert.deepEqual(late.resets, [{ scope: 'app', to: 1 }]);
});

test('이 앱만 비우기: 확인한 뒤 다른 탭이 먼저 비웠으면 다시 비우지 않고 그 차례를 알린다', async () => {
  const fresh = { [C.FLOOR_KEY]: '1', [`${C.STORAGE_KEY}@1`]: JSON.stringify(used()) }; // 다른 탭이 비운 뒤 새로 쌓은 진도
  const st = store(fresh); const coach = engineCoach({ turn: 1 });
  assert.deepEqual(await C.clearApp({ storage: st, durable: true, locks: fakeLocks(), idb: true }, coach, 0), { ok: false, why: 'moved', turn: 1 });
  assert.deepEqual(Object.fromEntries(st.m), fresh, '그 탭이 새로 쌓은 진도는 그대로');
  assert.deepEqual(coach.resets, []);
  const bare = store(fresh);
  assert.deepEqual(await C.clearApp({ storage: bare, durable: true, locks: fakeLocks(), idb: false }, null, 0), { ok: false, why: 'moved', turn: 1 });
  assert.deepEqual(Object.fromEntries(bare.m), fresh);
  // 보던 차례가 바닥과 같으면 그대로 비운다
  assert.deepEqual(await C.clearApp({ storage: st, durable: true, locks: fakeLocks(), idb: true }, coach, 1), { ok: true, turn: 2, engine: 'cleared' });
});

test('비우기 안내는 한 줄 알림에서 잘리지 않는다', () => {
  const week = fs.readFileSync(new URL('../experiences/mongle-app/week.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // 윈도우 작업 사본은 줄끝이 CRLF로 풀린다
  // 이 안내는 길어 한 줄 알림에서 잘리지 않게 줄을 바꾸고, 글 길이만큼 더 오래 보인다
  const css = fs.readFileSync(new URL('../experiences/mongle-app/week.css', import.meta.url), 'utf8');
  const toastCss = css.match(/^\.toast\{[^}]*\}/m)?.[0] ?? '';
  assert.doesNotMatch(toastCss, /nowrap/);
  assert.match(toastCss, /width:max-content;max-width:calc\(100% - 48px\)/);
  assert.match(week, /setTimeout\(\(\) => d\.remove\(\), Math\.min\(6000, Math\.max\(2200, msg\.length \* 60\)\)\)/);
});

test('계정 권유는 Day 1, 7, 21을 처음 닫을 때 한 번씩이고 그 사이에는 없다(옛 판과 같은 날)', () => {
  assert.deepEqual([...C.INVITE_DAYS], [...ACCOUNT_INVITE_DAYS]);
  let s = C.fresh();
  const due = [];
  for (let day = 1; day <= 21; day += 1) if (C.inviteDue(s, day)) due.push(day);
  assert.deepEqual(due, [1, 7, 21]);
  s = C.markShown(s, 'invite:7');
  assert.equal(C.inviteDue(s, 7), false, '이미 권한 날');
  assert.equal(C.inviteDue(s, 21), true);
  // 옮겨 온 기록에 표시가 있으면 다시 권하지 않는다
  assert.equal(C.inviteDue(C.load({ getItem: () => JSON.stringify({ ...C.fresh(), shown: ['invite:1'] }) }), 1), false);
});

test('소리 장치가 멈춰 끝났다는 소식이 오지 않아도 하루가 멈추지 않고, 다음 소리에서 길을 새로 연다', async (t) => {
  // 걷는 도중 PC의 소리 장치가 오류를 내자 앱이 소리가 끝나기를 끝없이 기다렸다(2026-12-20, Day 43)
  const made = [], was = globalThis.fetch;
  class Ctx {
    constructor() { this.state = 'running'; made.push(this); }
    decodeAudioData() { return Promise.resolve({ duration: .01 }); }
    createGain() { return { gain: {}, connect: (x) => x }; }
    createBufferSource() { const way = this, src = { connect: (x) => x, stop() {}, start() { if (!way.dead) setTimeout(() => src.onended(), 1); } }; return src; }
    close() { this.closed = true; return Promise.resolve(); }
  }
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
  t.after(() => { globalThis.fetch = was; });
  const sound = createSound({ AudioContext: Ctx, navigator: {} });
  assert.equal(await sound.play('가방'), true); assert.equal(made.length, 1);
  made[0].dead = true;
  assert.equal(await sound.play('가방'), false, '못 들은 것으로 하고 넘어간다'); assert.ok(made[0].closed);
  assert.equal(await sound.play('가방'), true, '새 길에서 다시 난다'); assert.equal(made.length, 2);
});
