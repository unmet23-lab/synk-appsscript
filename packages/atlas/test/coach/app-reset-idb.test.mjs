// 손님 기기의 이 앱만 비우기와 옛 엔진 탭(미리 서울 기록 약속 개정안 5-2 · 8절 「저장소 전체 비우기와 섞일 때」). 옛 엔진의 IndexedDB 포트는
// 앱 머리 기록(열쇠 -1)을 모른다. 세대를 올릴 때 열쇠 0을 { kind: 'gen', gen }으로 통째로 다시 쓰고, 전체 비우기는 store.clear()로 열쇠 -1까지
// 지운다. 메모리 포트는 옛 엔진처럼 앱 차례를 잃을 길이 없어 IndexedDB 포트(가짜)에서만 본다. 옛 엔진의 쓰기는 같은 가짜 DB에 트랜잭션을 직접
// 열어 흉내 낸다(support/app-reset.mjs oldEngine).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  headsOf,
  M_ITEMS,
  MONGLE,
  newKey,
  oldEngine,
  practise,
  rowsOf,
  spy,
  T0,
  world,
} from '../support/app-reset.mjs';
import { installKeyRange } from '../support/fake-idb.mjs';

installKeyRange();

const appsHead = turn => ({ kind: 'apps', turns: { [MONGLE]: turn } });
const genHead = gen => ({ kind: 'gen', gen });
const marker = gen => ({ kind: 'cleared', gen, at: T0, legacy: null, carried: null });
const retiredBy = calls => calls.map(detail => [detail.kind, detail.code]);

test('IndexedDB — 옛 엔진 탭이 세대를 올리며 열쇠 0을 { kind, gen }으로 통째로 다시 써도 앱 차례(열쇠 -1)는 남는다. 비운 자리는 { gen: 1, turn: 1 }이고 그 뒤의 미리 서울 답이 막히지 않는다', async () => {
  const w = world('indexedDB');
  const reader = await w.store.connect();
  const retired = spy();
  const mine = await w.tab({ onAccount: retired });
  await practise(mine, [M_ITEMS[0]], w.time);
  assert.deepEqual((await mine.reset({ scope: 'app' })).point, { gen: 0, turn: 1 });
  await practise(mine, [M_ITEMS[1]], w.time);
  await w.idle();
  // 옛 엔진 탭: 머리 기록 말고 든 기록을 하나씩 지우고, 열쇠 0을 다시 쓰고, 비움 표지를 덧붙인다.
  const keys = (await reader.read()).filter(row => row.key > 0).map(row => row.key);
  await oldEngine(w.store.fake, store => {
    for (const key of keys) store.delete(key);
    store.put(genHead(1), 0);
    store.add(marker(1));
  });
  assert.deepEqual(await headsOf(reader), { apps: appsHead(1), gen: genHead(1) });
  assert.deepEqual(await mine.clearPoint(), { gen: 1, turn: 1 });
  assert.deepEqual(retiredBy(retired.calls), [['store', 'STORE_CLEARED']], '지금처럼 은퇴 알림');
  // 이 기록부(같은 문서)와 새로 연 탭 모두 그 뒤의 미리 서울 답이 막히지 않는다.
  assert.equal((await practise(mine, [M_ITEMS[2]], w.time)).length, 2);
  const next = await w.tab();
  assert.deepEqual(await next.clearPoint(), { gen: 1, turn: 1 });
  assert.equal((await practise(next, [M_ITEMS[3]], w.time)).length, 2);
  w.close();
});

test('IndexedDB — 옛 엔진 탭의 전체 비우기(store.clear())가 앱 머리 기록까지 지워 차례가 0이 되어도, 차례 1을 알던 기록부가 새 답을 막지 않고 to로 차례를 다시 올릴 수 있다', async () => {
  const w = world('indexedDB');
  const reader = await w.store.connect();
  const retired = spy();
  const key = newKey();
  const port = await w.store.connect();
  const mine = await w.tab({ port, key, onAccount: retired });
  await practise(mine, [M_ITEMS[0]], w.time);
  assert.deepEqual((await mine.reset({ scope: 'app' })).point, { gen: 0, turn: 1 });
  await w.idle();
  await oldEngine(w.store.fake, store => {
    store.clear();
    store.put(genHead(1), 0);
    store.add(marker(1));
  });
  assert.deepEqual(await headsOf(reader), { apps: null, gen: genHead(1) });
  // 통째로 다시 읽으며 차례를 머리 기록의 값(없으면 0)으로 새로 든다. 앞에서 알던 차례 1을 남기면 새 답이 영영 막힌다.
  assert.deepEqual(await mine.clearPoint(), { gen: 1, turn: 0 });
  assert.deepEqual(retiredBy(retired.calls), [['store', 'STORE_CLEARED']], '지금처럼 은퇴 알림');
  const fresh = await practise(mine, [M_ITEMS[1]], w.time);
  const same = await w.tab({ port, key }); // 셸이 같은 문서에 다시 세운 코치
  const more = await practise(same, [M_ITEMS[2]], w.time);
  // 앱은 진도의 바닥(1)이 엔진 차례(0)보다 큰 것을 보고 엔진을 바닥까지 올린다(개정안 5-6 엔진 따라잡기).
  const lifted = await same.reset({ scope: 'app', to: 1 });
  assert.deepEqual(lifted, {
    ok: true,
    dropped: fresh.length + more.length,
    point: { gen: 1, turn: 1 },
  });
  assert.deepEqual((await headsOf(reader)).apps, appsHead(1));
  assert.deepEqual(
    (await rowsOf(reader, 'app-cleared')).map(row => row.value.turn),
    [1],
    '비운 줄은 차례 1 하나',
  );
  assert.deepEqual(await mine.clearPoint(), { gen: 1, turn: 1 });
  w.close();
});
