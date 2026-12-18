// 손님 기기의 이 앱만 비우기(미리 서울 기록 약속 개정안 5-2 · 8절). 코치의 reset({ scope: 'app', to })와 clearPoint()가 손님 저장소에서 이 앱
// (mongle-app)의 몫만 막이 트랜잭션 하나로 지우고 그 앱의 차례를 올리며, 저장소의 세대는 올리지 않는지 본다. 다른 탭, 같은 문서, 다른 체험이
// 어떻게 되는지, 저장소 전체 비우기와 섞일 때, 앱 차례를 모르는 포트를 메모리 포트와 IndexedDB 포트(가짜) 둘 다에서 보고, 틀린 인자와 계정
// 기록부의 거절을 본다. 옛 엔진 탭(앱 머리 기록을 모른다)이 섞이는 장면은 app-reset-idb.test.mjs에 있다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beforeSwap,
  createCoach,
  EVENT_TYPES,
  eventIds,
  eventsOf,
  flaky,
  gated,
  headsOf,
  idle,
  isEventWrite,
  isSummaryWrite,
  M_ITEMS,
  MAP,
  MONGLE,
  memoryPort,
  mongleFolded,
  newKey,
  practise,
  RIGHT,
  rowsOf,
  STORES,
  spy,
  storageFailed,
  storeName,
  T0,
  W_ITEMS,
  WORLD,
  world,
} from '../support/app-reset.mjs';
import { installKeyRange } from '../support/fake-idb.mjs';
import { rng } from '../support/seeds.mjs';
import { subject } from '../support/subject.mjs';
import { clock } from './support.mjs';

installKeyRange();

const { createFlowMemory, FLOW_MEMORY_PREFIX, FLOW_CLEARED_SUFFIX } =
  await subject('coach/flow-memory.mjs');
const { createServer } = await import('../support/trail-sync.mjs');

const turnsOf = async port => (await rowsOf(port, 'app-cleared')).map(row => row.value.turn);
const appsHead = turn => ({ kind: 'apps', turns: { [MONGLE]: turn } });
const outcomeOf = (port, values) => port.outcomes.find(outcome => outcome.values === values);
const wroteEvent = (port, id) =>
  port.outcomes.find(outcome => outcome.values.some(value => value?.event?.id === id));
const retiredBy = calls => calls.map(detail => [detail.kind, detail.code]);
// 옛 엔진의 손님 로그가 바쁘다(STORAGE_BUSY). 전체 비우기는 일부만 비움이고 비움 표지에 바닥이 남는다.
const busyLegacy = () => ({
  read: () => ({ log: [], ledger: null, epoch: 'e1' }),
  clear: async () => {
    throw Object.assign(new Error('옛 엔진이 바쁘다'), { code: 'STORAGE_BUSY' });
  },
});

for (const kind of Object.keys(STORES)) {
  test(`${kind} — 다른 체험의 사건은 남고 미리 서울 몫은 모두 지운다(체험 표시 사건, 표시 없는 옛 사건, 그 자손인 도움과 답, 다른 체험 코치가 겨눈 제외까지). 손님 요약 사본도 모두 지우고 비운 줄을 덧붙인다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mine = await w.tab();
    const legacy = await w.tab({ appTag: false }); // 표시 없는 옛 미리 서울 코치
    const other = await w.tab({ game: WORLD });
    const mongle = new Set();
    w.time.advance();
    const pid = mine.present(M_ITEMS[0]);
    mongle.add(pid);
    mongle.add(mine.help(pid, 'hint').id);
    const helped = mine.answer(pid, RIGHT);
    assert.equal(await helped.stored, true);
    mongle.add(helped.eventId);
    for (const id of await practise(mine, [M_ITEMS[1]], w.time)) mongle.add(id);
    for (const id of await practise(legacy, M_ITEMS.slice(2, 4), w.time)) mongle.add(id);
    const worldIds = await practise(other, W_ITEMS.slice(0, 2), w.time);
    await w.idle();
    // 다른 체험 코치의 표시 없는 제외. 미리 서울 답을 겨눈 것은 부모를 따라 미리 서울 몫이고, 제 답을 겨눈 것은 다른 체험 몫이다.
    mongle.add(other.exclude(helped.eventId).id);
    const kept = new Set([...worldIds, other.exclude(worldIds[1]).id]);
    await w.idle();
    const before = await eventIds(reader);
    for (const id of [...mongle, ...kept]) assert.ok(before.has(id), `비우기 전에 저장됐다: ${id}`);
    const summaries = (await rowsOf(reader, 'local')).map(row => row.key);
    assert.ok(summaries.length > 0, '비우기 전에 손님 요약 사본이 있다');

    const result = await mine.reset({ scope: 'app' });
    assert.deepEqual(result, { ok: true, dropped: mongle.size, point: { gen: 0, turn: 1 } });
    await w.idle();
    assert.deepEqual(await eventIds(reader), kept, '다른 체험의 사건만 남는다');
    const lines = await rowsOf(reader, 'app-cleared');
    assert.equal(lines.length, 1);
    const { at, ...line } = lines[0].value;
    assert.deepEqual(line, { kind: 'app-cleared', app: MONGLE, turn: 1 });
    assert.ok(Number.isFinite(at));
    assert.deepEqual((await headsOf(reader)).apps, appsHead(1));
    // 비우기 전의 요약 사본은 모두 지웠다. 남은 사본은 비운 뒤 남은 기록으로 다시 접은 것이다.
    for (const row of await rowsOf(reader, 'local')) {
      assert.equal(summaries.includes(row.key), false, '비우기 전의 요약 사본이 남았다');
      assert.ok(row.key > lines[0].key, '비운 뒤에 다시 접은 요약이다');
      assert.deepEqual(mongleFolded(row.value), [], '다시 접은 요약에 지운 문항이 없다');
    }
    w.close();
  });

  test(`${kind} — 저장소의 세대(열쇠 0)와 비움 표지와 옛 로그의 바닥은 그대로다(전체 비우기로 세대 1이 된 저장소에서 이 앱만 비운다)`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const other = await w.tab({ game: WORLD });
    const full = await other.reset({ legacy: busyLegacy() });
    assert.deepEqual(full, { ok: true, path: 'guest', gen: 1, legacy: 'busy' });
    const mine = await w.tab();
    await practise(mine, M_ITEMS.slice(0, 2), w.time);
    await practise(other, W_ITEMS.slice(0, 1), w.time);
    await w.idle();
    const gen = (await headsOf(reader)).gen;
    const markers = await rowsOf(reader, 'cleared');
    assert.deepEqual(gen, { kind: 'gen', gen: 1 });
    assert.equal(markers.length, 1);
    assert.equal(markers[0].value.legacy?.epoch, 'e1', '비움 표지에 옛 로그의 바닥이 있다');

    const result = await mine.reset({ scope: 'app' });
    assert.deepEqual([result.ok, result.point], [true, { gen: 1, turn: 1 }]);
    await w.idle();
    assert.deepEqual((await headsOf(reader)).gen, gen, '세대 기록을 다시 쓰지 않는다');
    assert.deepEqual(
      await rowsOf(reader, 'cleared'),
      markers,
      '비움 표지(바닥 포함)를 쓰거나 지우지 않는다',
    );
    assert.equal(mine.summary().storage.generation, 1);
    assert.equal(other.summary().storage.generation, 1);
    w.close();
  });

  test(`${kind} — 꼬리를 읽은 뒤 비우기 트랜잭션 앞에 다른 탭이 단 미리 서울 제시와 답도 그 트랜잭션이 읽은 줄에서 골라 지운다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const other = await w.tab();
    let late = [];
    const port = beforeSwap(await w.store.connect(), async () => {
      late = await practise(other, [M_ITEMS[1]], w.time);
    });
    const mine = await w.tab({ port });
    const early = await practise(mine, [M_ITEMS[0]], w.time);
    const result = await mine.reset({ scope: 'app' });
    assert.equal(late.length, 2, '비우기 트랜잭션 앞에 다른 탭이 썼다');
    assert.deepEqual([result.ok, result.dropped], [true, early.length + late.length]);
    const left = await eventIds(reader);
    for (const id of [...early, ...late]) assert.equal(left.has(id), false, id);
    w.close();
  });

  test(`${kind} — 저장 중이던 미리 서울 답은 비운 뒤 늦게 쓰이지 않는다(그 앱의 차례 막이 APP_CLEARED). 그 탭의 같은 게임 판은 onAppCleared를 받는다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mine = await w.tab();
    const port = gated(await w.store.connect());
    const told = spy();
    const other = await w.tab({ port, onAppCleared: told });
    const done = await practise(other, [M_ITEMS[0]], w.time);
    w.time.advance();
    const pid = other.present(M_ITEMS[1]);
    await w.idle();
    port.hold();
    w.time.advance();
    const late = other.answer(pid, RIGHT);
    await port.caught();
    const result = await mine.reset({ scope: 'app' });
    assert.deepEqual([result.ok, result.dropped], [true, done.length + 1]);
    port.open();
    assert.equal(await late.stored, false, '비운 뒤에 쓰이지 않는다');
    assert.equal(wroteEvent(port, late.eventId)?.code, 'APP_CLEARED');
    await w.idle();
    const left = await eventsOf(reader);
    assert.equal(
      left.some(event => event.id === late.eventId || event.presentationId === pid),
      false,
      '지운 제시에 이어 쓴 답이 없다',
    );
    assert.deepEqual(told.calls, [{ app: MONGLE }]);
    w.close();
  });

  test(`${kind} — 지울 사건이 없어도 차례는 올라, 저장 중이던 제시와 답이 비운 뒤에 쓰이지 않는다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mine = await w.tab();
    const port = gated(await w.store.connect());
    const other = await w.tab({ port });
    port.hold();
    w.time.advance();
    const pid = other.present(M_ITEMS[0]);
    const late = other.answer(pid, RIGHT);
    await port.caught();
    const result = await mine.reset({ scope: 'app' });
    assert.deepEqual(result, { ok: true, dropped: 0, point: { gen: 0, turn: 1 } });
    assert.deepEqual((await headsOf(reader)).apps, appsHead(1), '지울 것이 없어도 차례를 올린다');
    port.open();
    assert.equal(await late.stored, false);
    assert.equal(wroteEvent(port, pid)?.code, 'APP_CLEARED', '제시가 막이에 걸렸다');
    await w.idle();
    assert.deepEqual(await eventsOf(reader), []);
    w.close();
  });

  test(`${kind} — 다른 탭의 다른 체험 코치가 미리 서울 답을 겨눠 비우기 전에 지은 제외는 비운 뒤 늦게 쓰이지 않는다(사건의 몫으로 건 막이). 그 탭은 은퇴하지 않는다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mine = await w.tab();
    const [, answerId] = await practise(mine, [M_ITEMS[0]], w.time);
    const port = gated(await w.store.connect());
    const retired = spy();
    // 미리 서울 답이 저장된 뒤에 연 탭이라 그 답을 읽어 들고 있다.
    const other = await w.tab({ game: WORLD, port, onAccount: retired });
    port.hold();
    const cut = other.exclude(answerId);
    await port.caught();
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    port.open();
    await w.idle();
    assert.equal(wroteEvent(port, cut.id)?.code, 'APP_CLEARED');
    const left = await eventsOf(reader);
    assert.equal(
      left.some(event => event.type === EVENT_TYPES.excluded),
      false,
      '부모 없는 제외가 남지 않는다',
    );
    assert.deepEqual(retired.calls, []);
    w.close();
  });

  test(`${kind} — 같은 문서의 다른 체험 코치가 비운 뒤(다시 읽은 기록부) 지운 미리 서울 답을 겨눠 지은 제외는 부모 검사가 막는다(지은 때의 차례). 그 코치의 판은 이어 간다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const notes = [];
    const health = { note: (what, outcome) => notes.push({ what, ...outcome }) };
    const key = newKey();
    const port = await w.store.connect();
    const mine = await w.tab({ port, key, health });
    const side = await w.tab({ port, key, game: WORLD });
    const [, answerId] = await practise(mine, [M_ITEMS[0]], w.time);
    w.time.advance();
    const open = side.present(W_ITEMS[0]);
    await w.idle();
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    side.exclude(answerId);
    await w.idle();
    const left = await eventsOf(reader);
    assert.equal(
      left.some(event => event.type === EVENT_TYPES.excluded),
      false,
      '부모 없는 제외가 남지 않는다',
    );
    assert.ok(
      notes.some(note => note.code === 'PARENT_CLEARED'),
      '부모 검사가 막았다(계기에 남는다)',
    );
    w.time.advance();
    assert.equal(await side.answer(open, RIGHT).stored, true, '다른 게임의 판은 이어 간다');
    w.close();
  });

  test(`${kind} — 비운 것을 모르는 탭이 접은 손님 요약은 저장되지 않는다. 그 앱의 첫 비우기(차례 0에서 1, 앱 머리 기록이 아직 없다)도 요약 쓰기의 막이에 걸린다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mine = await w.tab();
    await practise(mine, M_ITEMS.slice(0, 2), w.time);
    const port = gated(await w.store.connect());
    const retired = spy();
    const other = await w.tab({ game: WORLD, port, onAccount: retired });
    await practise(other, W_ITEMS.slice(0, 1), w.time);
    await w.idle();
    assert.equal((await headsOf(reader)).apps, null, '첫 비우기다');
    port.hold(isSummaryWrite);
    await other.finishSet({ kind: 'short', record: false }).folded; // 다시 접어 요약 저장을 건다
    await port.caught();
    const [stale] = port.held;
    assert.ok(mongleFolded(stale[0]).length > 0, '붙잡은 요약에 미리 서울 문항이 접혀 있다');
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    await w.idle();
    port.open();
    await w.idle();
    assert.equal(
      outcomeOf(port, stale)?.code,
      'APP_CLEARED',
      '비우기 전에 접은 요약은 막이에 걸린다',
    );
    const [marker] = await rowsOf(reader, 'app-cleared');
    for (const row of await rowsOf(reader, 'local')) {
      assert.ok(row.key > marker.key, '비우기 전의 요약 사본이 남았다');
      assert.deepEqual(mongleFolded(row.value), [], '지운 사건이 든 요약이 되살아났다');
    }
    assert.deepEqual(retired.calls, [], '은퇴 알림은 없다');
    w.close();
  });

  test(`${kind} — 요약 쓰기가 막이에 걸린 탭은 통째로 다시 읽고 다시 접은 요약을 쓴다(비운 탭의 요약 저장이 실패해 저장소에 요약 사본이 없을 때)`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const own = flaky(await w.store.connect(), isSummaryWrite);
    const mine = await w.tab({ port: own });
    await practise(mine, M_ITEMS.slice(0, 2), w.time);
    const port = gated(await w.store.connect());
    const other = await w.tab({ game: WORLD, port });
    await practise(other, W_ITEMS.slice(0, 1), w.time);
    await w.idle();
    port.hold(isSummaryWrite);
    await other.finishSet({ kind: 'short', record: false }).folded;
    await port.caught();
    const [stale] = port.held;
    own.fail(); // 비운 탭이 비운 뒤 다시 접은 요약은 저장되지 않는다
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    await w.idle();
    assert.deepEqual(await rowsOf(reader, 'local'), [], '저장소에 요약 사본이 없다');
    port.open();
    await w.idle();
    const at = port.outcomes.indexOf(outcomeOf(port, stale));
    assert.equal(port.outcomes[at]?.code, 'APP_CLEARED');
    const refolded = port.outcomes
      .slice(at + 1)
      .filter(outcome => outcome.kinds.includes('local') && outcome.code === null);
    assert.ok(refolded.length > 0, '막이에 걸린 탭이 다시 접은 요약을 쓰지 않았다');
    const rows = await rowsOf(reader, 'local');
    assert.ok(rows.length > 0, '저장소에 다시 접은 요약이 있다');
    for (const row of rows) assert.deepEqual(mongleFolded(row.value), []);
    w.close();
  });

  test(`${kind} — 저장소가 비우기 트랜잭션 안에서 실패하면 아무것도 지우지 않고 { ok: false, code }다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const base = await w.store.connect();
    // 지울 것을 고른 뒤 트랜잭션 안에서 던진다. 그 트랜잭션은 되돌려진다.
    const port = {
      ...base,
      swap: options =>
        options.app == null
          ? base.swap(options)
          : base.swap({
              ...options,
              plan: (...args) => {
                options.plan(...args);
                throw storageFailed();
              },
            }),
    };
    const mine = await w.tab({ port });
    await practise(mine, M_ITEMS.slice(0, 2), w.time);
    await w.idle();
    const before = await reader.read();
    assert.deepEqual(await mine.reset({ scope: 'app' }), { ok: false, code: 'STORAGE_FAILED' });
    await w.idle();
    assert.deepEqual(await reader.read(), before, '아무것도 지우거나 쓰지 않았다');
    assert.deepEqual(await mine.clearPoint(), { gen: 0, turn: 0 });
    w.close();
  });

  test(`${kind} — 막이를 세 번 넘지 못하면(다른 탭이 거듭 세대를 올린다) 아무것도 지우지 않고 { ok: false, code: 'CLEARED' }다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const base = await w.store.connect();
    let raised = 0;
    const port = {
      ...base,
      async swap(options) {
        if (options.app != null) {
          // 이 탭이 꼬리를 읽은 뒤 다른 탭이 세대를 올렸다(지우지 않고 비움 표지만 덧붙인다).
          raised += 1;
          const gen = ((await headsOf(base)).gen?.gen ?? 0) + 1;
          const marker = { kind: 'cleared', gen, at: T0, legacy: null, carried: null };
          await base.swap({ expect: gen - 1, gen, remove: [], append: [marker] });
        }
        return base.swap(options);
      },
    };
    const mine = await w.tab({ port });
    const ids = await practise(mine, M_ITEMS.slice(0, 2), w.time);
    assert.deepEqual(await mine.reset({ scope: 'app' }), { ok: false, code: 'CLEARED' });
    assert.equal(raised, 3, '세 번 해 보고 멈춘다');
    const left = await eventIds(reader);
    for (const id of ids) assert.ok(left.has(id), `지우지 않았다: ${id}`);
    assert.equal((await headsOf(reader)).apps, null, '차례를 올리지 않았다');
    assert.deepEqual(await rowsOf(reader, 'app-cleared'), []);
    w.close();
  });

  test(`${kind} — 결과의 point와 clearPoint()가 비운 뒤의 같은 자리(얼림)를 낸다. 다른 탭은 비운 줄을 읽기 전에는 알림이 없다가, clearPoint()가 꼬리를 먼저 읽어 같은 자리와 onAppCleared 한 번을 낸다`, async () => {
    const w = world(kind);
    const mineTold = spy();
    const otherTold = spy();
    const mine = await w.tab({ onAppCleared: mineTold });
    const other = await w.tab({ onAppCleared: otherTold });
    const plain = await w.tab({ game: WORLD });
    await practise(other, [M_ITEMS[0]], w.time);
    await w.idle();
    const start = await mine.clearPoint();
    assert.deepEqual(start, { gen: 0, turn: 0 });
    assert.ok(Object.isFrozen(start));
    assert.deepEqual(await other.clearPoint(), { gen: 0, turn: 0 });

    const result = await mine.reset({ scope: 'app' });
    assert.deepEqual([result.ok, result.point], [true, { gen: 0, turn: 1 }]);
    assert.ok(Object.isFrozen(result.point));
    const point = await mine.clearPoint();
    assert.deepEqual(point, result.point);
    assert.ok(Object.isFrozen(point));
    await w.idle();
    assert.deepEqual(otherTold.calls, [], '다른 탭은 아직 비운 줄을 읽지 않았다');
    assert.deepEqual(await other.clearPoint(), result.point, '꼬리를 먼저 읽어 새 자리를 낸다');
    assert.deepEqual(otherTold.calls, [{ app: MONGLE }]);
    assert.deepEqual(await other.clearPoint(), result.point);
    assert.equal(otherTold.calls.length, 1, '같은 비우기는 한 번만 알린다');
    assert.deepEqual(mineTold.calls, [], '스스로 비운 코치에는 오지 않는다');
    assert.equal(await plain.clearPoint(), null, 'appTag 없는 코치는 null');
    w.close();
  });

  test(`${kind} — clearPoint(): 꼬리 읽기가 실패하면 null이다`, async () => {
    const w = world(kind);
    const base = await w.store.connect();
    let failing = false;
    const port = {
      ...base,
      async range(after) {
        if (failing) throw storageFailed();
        return base.range(after);
      },
    };
    const mine = await w.tab({ port });
    failing = true;
    assert.equal(await mine.clearPoint(), null);
    failing = false;
    assert.deepEqual(await mine.clearPoint(), { gen: 0, turn: 0 });
    w.close();
  });

  test(`${kind} — 꼬리를 읽은 뒤 비우기 트랜잭션 앞에 다른 탭이 이 앱을 비워도, 비운 줄과 결과의 차례는 그 트랜잭션이 읽은 차례에 하나를 더한 머리 기록의 차례다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const otherTold = spy();
    const other = await w.tab({ onAppCleared: otherTold });
    let first = null;
    const port = beforeSwap(await w.store.connect(), async () => {
      first = await other.reset({ scope: 'app' });
    });
    const mine = await w.tab({ port });
    await practise(mine, [M_ITEMS[0]], w.time);
    await practise(other, [M_ITEMS[1]], w.time);
    const result = await mine.reset({ scope: 'app' });
    assert.deepEqual(first?.point, { gen: 0, turn: 1 }, '다른 탭이 트랜잭션 앞에 비웠다');
    assert.deepEqual(result, { ok: true, dropped: 0, point: { gen: 0, turn: 2 } });
    assert.deepEqual(
      await turnsOf(reader),
      [2],
      '앞 비운 줄은 지우고 머리 기록과 같은 차례의 줄 하나',
    );
    assert.deepEqual((await headsOf(reader)).apps, appsHead(2));
    assert.deepEqual(await mine.clearPoint(), result.point);
    assert.deepEqual(await other.clearPoint(), result.point);
    assert.deepEqual(otherTold.calls, [{ app: MONGLE }], '다른 탭은 둘째 비우기를 한 번 알린다');
    w.close();
  });

  test(`${kind} — 커밋 뒤 통째로 다시 읽기가 실패해도 비우기는 된 것이다: { ok: true, point }를 내고, 지운 제시에 답이 이어 쓰이지 않으며, 다음 꼬리 읽기가 통째로 다시 읽어 같은 자리를 낸다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const base = await w.store.connect();
    let failRead = false;
    const port = {
      ...base,
      async read() {
        if (!failRead) return base.read();
        failRead = false;
        throw storageFailed();
      },
      async swap(options) {
        const keys = await base.swap(options);
        if (options.app != null) failRead = true; // 커밋 바로 뒤의 다시 읽기만 실패한다
        return keys;
      },
    };
    const notes = [];
    const health = { note: (what, outcome) => notes.push({ what, ...outcome }) };
    const mine = await w.tab({ port, health });
    const done = await practise(mine, [M_ITEMS[0]], w.time);
    w.time.advance();
    const open = mine.present(M_ITEMS[1]);
    await w.idle();
    const result = await mine.reset({ scope: 'app' });
    assert.deepEqual(result, { ok: true, dropped: done.length + 1, point: { gen: 0, turn: 1 } });
    assert.ok(
      notes.some(note => note.code === 'CLEAR_RELOAD'),
      '다시 읽기 실패는 계기에 남는다',
    );
    assert.deepEqual(await eventsOf(reader), []);
    let stored = null;
    try {
      w.time.advance();
      stored = await mine.answer(open, RIGHT).stored;
    } catch (error) {
      assert.equal(error.code, 'PRESENTATION_GONE');
    }
    assert.notEqual(stored, true, '지운 제시에 답을 이어 쓰지 않는다');
    assert.deepEqual(
      await mine.clearPoint(),
      { gen: 0, turn: 1 },
      '다음 꼬리 읽기가 같은 자리를 낸다',
    );
    assert.deepEqual(await eventsOf(reader), []);
    w.close();
  });

  test(`${kind} — to를 주면 새 차례는 그 값이다. 트랜잭션 안에서 읽은 차례보다 크지 않은 to는 아무것도 지우지 않고 지금 자리로 답한다(그사이 다른 탭이 쌓은 새 답이 남는다)`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mine = await w.tab();
    await practise(mine, [M_ITEMS[0]], w.time);
    const set = await mine.reset({ scope: 'app', to: 3 });
    assert.deepEqual(set, { ok: true, dropped: 2, point: { gen: 0, turn: 3 } });
    assert.deepEqual((await headsOf(reader)).apps, appsHead(3));
    assert.deepEqual(await turnsOf(reader), [3]);
    // 이 탭이 꼬리를 읽은 뒤 트랜잭션 앞에 다른 탭이 차례 5로 비우고 새 답을 쌓았다. 같은 to(5)는 지울 것이 없다.
    let fresh = [];
    const port = beforeSwap(await w.store.connect(), async () => {
      assert.equal((await mine.reset({ scope: 'app', to: 5 })).ok, true);
      fresh = await practise(mine, [M_ITEMS[1]], w.time);
    });
    const late = await w.tab({ port });
    const again = await late.reset({ scope: 'app', to: 5 });
    assert.equal(fresh.length, 2, '트랜잭션 앞에 새 답이 쌓였다');
    assert.deepEqual(again, { ok: true, dropped: 0, point: { gen: 0, turn: 5 } });
    const lower = await late.reset({ scope: 'app', to: 4 });
    assert.deepEqual(lower, { ok: true, dropped: 0, point: { gen: 0, turn: 5 } });
    const left = await eventIds(reader);
    for (const id of fresh) assert.ok(left.has(id), `새 답이 남는다: ${id}`);
    assert.deepEqual(await turnsOf(reader), [5]);
    assert.deepEqual((await headsOf(reader)).apps, appsHead(5));
    w.close();
  });

  test(`${kind} — 단추를 두 번 누르면 둘째는 지울 것 없이 차례만 오르고, 그 앱의 앞 비운 줄은 지워 비운 줄은 하나만 남는다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mine = await w.tab();
    const ids = await practise(mine, M_ITEMS.slice(0, 2), w.time);
    const first = await mine.reset({ scope: 'app' });
    assert.deepEqual(first, { ok: true, dropped: ids.length, point: { gen: 0, turn: 1 } });
    const second = await mine.reset({ scope: 'app' });
    assert.deepEqual(second, { ok: true, dropped: 0, point: { gen: 0, turn: 2 } });
    assert.deepEqual(await turnsOf(reader), [2]);
    assert.deepEqual((await headsOf(reader)).apps, appsHead(2));
    w.close();
  });

  test(`${kind} — 다른 체험은 그대로다: 옆 탭의 다른 체험 코치는 은퇴하지 않고 판과 쓰기(비우는 동안 저장 중이던 답 포함)를 이어 가며, 같은 문서의 다른 게임 판도 이어 간다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const key = newKey();
    const shared = await w.store.connect();
    const mineRetired = spy();
    const sideTold = spy();
    const mine = await w.tab({ port: shared, key, onAccount: mineRetired });
    const side = await w.tab({ port: shared, key, game: WORLD, onAppCleared: sideTold });
    const port = gated(await w.store.connect());
    const retired = spy();
    const otherTold = spy();
    const other = await w.tab({ game: WORLD, port, onAccount: retired, onAppCleared: otherTold });
    await practise(mine, [M_ITEMS[0]], w.time);
    const done = await practise(other, [W_ITEMS[0]], w.time);
    w.time.advance();
    const open = other.present(W_ITEMS[1]);
    w.time.advance();
    const sideOpen = side.present(W_ITEMS[2]);
    await w.idle();
    port.hold();
    w.time.advance();
    const inflight = other.answer(open, RIGHT);
    await port.caught();
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    port.open();
    assert.equal(await inflight.stored, true, '비우는 동안 저장 중이던 다른 체험의 답');
    w.time.advance();
    assert.equal(await side.answer(sideOpen, RIGHT).stored, true, '같은 문서의 다른 게임 판');
    const next = await practise(other, [W_ITEMS[3]], w.time);
    const cut = other.exclude(done[1]);
    await w.idle();
    const left = await eventIds(reader);
    for (const id of [...done, open, inflight.eventId, sideOpen, ...next, cut.id])
      assert.ok(left.has(id), `다른 체험의 기록: ${id}`);
    assert.deepEqual(retired.calls, [], '옆 탭의 다른 체험 코치는 은퇴하지 않는다');
    assert.deepEqual(mineRetired.calls, [], '입구(onAccount)에는 알리지 않는다');
    assert.deepEqual([otherTold.calls, sideTold.calls], [[], []], '다른 게임의 판은 버리지 않는다');
    assert.equal((await headsOf(reader)).gen, null, '세대 기록을 쓰지 않았다(세대 0 그대로)');
    assert.equal(other.summary().storage.generation, 0);
    w.close();
  });

  test(`${kind} — 세대가 그대로라 세대를 열쇠로 쓰는 곁 기록이 버려지지 않는다: 순간 맞춤 내용 기억이 그대로 읽히고 비운 세대 표지도 서지 않는다`, async () => {
    const w = world(kind);
    const values = new Map();
    const storage = {
      getItem: name => (values.has(name) ? values.get(name) : null),
      setItem: (name, value) => values.set(name, String(value)),
      removeItem: name => values.delete(name),
    };
    const key = newKey();
    const base = `${FLOW_MEMORY_PREFIX}${key}`;
    const mine = await w.tab({ key, prefs: { storage } });
    storage.setItem(
      base,
      JSON.stringify({ v: 1, gen: 0, seeded: true, contents: { a: { at: 'x' } }, declined: {} }),
    );
    const kept = storage.getItem(base);
    await practise(mine, [M_ITEMS[0]], w.time);
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    assert.equal(mine.summary().storage.generation, 0, '세대는 그대로다');
    assert.equal(storage.getItem(base), kept, '내용 기억 열쇠를 건드리지 않는다');
    assert.equal(
      storage.getItem(`${base}${FLOW_CLEARED_SUFFIX}`),
      null,
      '비운 세대 표지를 쓰지 않는다',
    );
    const flow = createFlowMemory({
      storage,
      store: key,
      generation: () => mine.summary().storage.generation,
    });
    assert.deepEqual(flow.memory('a'), { at: 'x' }, '비우기 전 내용 기억이 그대로 읽힌다');
    w.close();
  });

  test(`${kind} — 같은 게임의 코치는 열린 판과 학습자 상태를 버리고 비운 기록으로 새로 연다. 스스로 비운 코치에는 onAppCleared가 오지 않고, 같은 문서와 다른 탭의 같은 게임 코치에는 비운 줄을 읽은 뒤 한 번 온다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const key = newKey();
    const shared = await w.store.connect();
    const mineTold = spy();
    const sameTold = spy();
    const otherTold = spy();
    const mine = await w.tab({ port: shared, key, onAppCleared: mineTold });
    const same = await w.tab({ port: shared, key, onAppCleared: sameTold });
    const other = await w.tab({ onAppCleared: otherTold });
    await practise(mine, [M_ITEMS[0]], w.time);
    const opens = [mine, same, other].map((coach, i) => {
      w.time.advance();
      const item = M_ITEMS[1 + i];
      return { coach, item, next: M_ITEMS[5 + i], pid: coach.present(item) };
    });
    await w.idle();
    const setOf = async pid => (await eventsOf(reader)).find(event => event.id === pid)?.setId;
    for (const open of opens) {
      open.setId = await setOf(open.pid);
      assert.equal(open.coach.exposure(open.item).seen, true);
    }
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    assert.deepEqual(mineTold.calls, [], '스스로 비운 코치에는 오지 않는다');
    assert.deepEqual(sameTold.calls, [{ app: MONGLE }], '같은 문서의 같은 게임 코치');
    assert.deepEqual(otherTold.calls, [], '다른 탭은 아직 비운 줄을 읽지 않았다');
    await other.clearPoint();
    assert.deepEqual(otherTold.calls, [{ app: MONGLE }]);
    for (const open of opens) {
      assert.throws(() => open.coach.answer(open.pid, RIGHT), { code: 'PRESENTATION_GONE' });
      assert.equal(open.coach.exposure(open.item).seen, false, '비운 기록으로 다시 세웠다');
      const [pid] = await practise(open.coach, [open.next], w.time);
      assert.notEqual(await setOf(pid), open.setId, '새 판을 연다');
    }
    assert.deepEqual(mineTold.calls, [], '스스로 비운 코치에는 끝까지 오지 않는다');
    w.close();
  });

  test(`${kind} — 마침을 못 쓴 판도 버린다: 스스로 비운 코치와 다른 탭의 같은 게임 코치가 다음 판을 열어도 비우기 전 판의 결정과 마침을 다시 쓰지 않는다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const lost = [];
    const coaches = [];
    for (const item of M_ITEMS.slice(0, 2)) {
      const port = flaky(await w.store.connect());
      const coach = await w.tab({ port, setVariants: ['walk'] });
      const { setId } = coach.startSet({ length: 1, variant: 'walk' });
      w.time.advance();
      assert.equal(await coach.answer(coach.present(item), RIGHT).stored, true);
      port.fail();
      assert.equal(await coach.finishSet().folded, false, '마침을 못 쓴 판');
      port.heal();
      lost.push(setId);
      coaches.push(coach);
    }
    const [mine, other] = coaches;
    assert.equal((await mine.reset({ scope: 'app' })).ok, true);
    await other.clearPoint(); // 다른 탭이 비운 줄을 읽는다
    for (const [i, coach] of coaches.entries()) {
      coach.startSet({ length: 1, variant: 'walk' }); // 마침을 못 쓴 판이 남았다면 여기서 다시 쓴다
      w.time.advance();
      assert.equal(await coach.answer(coach.present(M_ITEMS[2 + i]), RIGHT).stored, true);
      assert.equal(await coach.finishSet().folded, true);
    }
    await w.idle();
    const events = await eventsOf(reader);
    for (const setId of lost)
      assert.deepEqual(
        events.filter(event => event.setId === setId).map(event => event.type),
        [],
        `비우기 전 판(${setId})의 결정과 마침이 되살아났다`,
      );
    w.close();
  });

  test(`${kind} — 이 앱만 비운 뒤 다른 체험이 저장소 전체를 비우면 모든 코치가 지금처럼 은퇴한다. 앱 차례는 그대로 남아 그 뒤의 미리 서울 답이 막히지 않는다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const mineRetired = spy();
    const otherRetired = spy();
    const mine = await w.tab({ onAccount: mineRetired });
    const other = await w.tab({ onAccount: otherRetired });
    const plain = await w.tab({ game: WORLD });
    await practise(mine, [M_ITEMS[0]], w.time);
    await practise(plain, [W_ITEMS[0]], w.time);
    assert.deepEqual((await mine.reset({ scope: 'app' })).point, { gen: 0, turn: 1 });
    // 인자 없는 reset()은 지금 그대로 저장소 전체를 비운다.
    assert.deepEqual(await plain.reset(), { ok: true, path: 'guest', gen: 1, legacy: 'none' });
    assert.deepEqual(await headsOf(reader), { apps: appsHead(1), gen: { kind: 'gen', gen: 1 } });
    assert.deepEqual(await eventsOf(reader), []);
    for (const [coach, retired] of [
      [mine, mineRetired],
      [other, otherRetired],
    ]) {
      assert.deepEqual(await coach.clearPoint(), { gen: 1, turn: 1 });
      assert.deepEqual(
        retiredBy(retired.calls),
        [['store', 'STORE_CLEARED']],
        '지금처럼 은퇴 알림을 한 번 받는다',
      );
    }
    // 셸이 새로 세운 코치. 앱 차례 1이 그대로이고 그 뒤의 미리 서울 답이 막히지 않는다.
    const next = await w.tab();
    assert.deepEqual(await next.clearPoint(), { gen: 1, turn: 1 });
    assert.equal((await practise(next, [M_ITEMS[1]], w.time)).length, 2);
    w.close();
  });

  test(`${kind} — 앱 차례를 모르는 포트(제품이 준 옛 꼴로 appTurns를 알리지 않거나 바꿔 쓰기가 없다)에서는 STORAGE_UNSUPPORTED로 아무것도 지우지 않는다`, async () => {
    const w = world(kind);
    const reader = await w.store.connect();
    const base = await w.store.connect();
    const old = [
      { ...base, appTurns: undefined },
      { ...base, appTurns: false },
      { ...base, swap: undefined },
    ];
    for (const [i, port] of old.entries()) {
      const coach = await w.tab({ port });
      await practise(coach, [M_ITEMS[i]], w.time);
      await w.idle();
      const before = await reader.read();
      assert.deepEqual(await coach.reset({ scope: 'app' }), {
        ok: false,
        code: 'STORAGE_UNSUPPORTED',
      });
      await w.idle();
      assert.deepEqual(await reader.read(), before, '아무것도 지우지 않았다');
    }
    w.close();
  });
}

test("거절 — 모르는 scope, appTag 없는 코치의 scope: 'app', scope 없는 to, 1 이상의 정수가 아닌 to는 아무것도 하기 전에 TypeError다(저장소 전체 비우기로 새지 않는다)", async () => {
  const w = world('memory');
  const reader = await w.store.connect();
  const mine = await w.tab();
  const plain = await w.tab({ game: WORLD });
  const legacy = await w.tab({ appTag: false });
  await practise(mine, [M_ITEMS[0]], w.time);
  await practise(plain, [W_ITEMS[0]], w.time);
  await w.idle();
  const before = await reader.read();
  for (const scope of ['all', 'APP', 'App', '', null, 0, false, {}])
    await assert.rejects(mine.reset({ scope }), TypeError, `scope ${String(scope)}`);
  await assert.rejects(mine.reset({ to: 2 }), TypeError, 'scope 없는 to');
  for (const to of [0, -1, 1.5, '2', Number.NaN, Number.POSITIVE_INFINITY, null, 2 ** 53, true])
    await assert.rejects(mine.reset({ scope: 'app', to }), TypeError, `to ${String(to)}`);
  await assert.rejects(plain.reset({ scope: 'app' }), TypeError, 'appTag 없는 다른 체험 코치');
  await assert.rejects(legacy.reset({ scope: 'app' }), TypeError, 'appTag 없는 mongle-app 코치');
  await w.idle();
  assert.deepEqual(await reader.read(), before, '아무것도 지우거나 쓰지 않았다');
  assert.deepEqual(await mine.clearPoint(), { gen: 0, turn: 0 });
  w.close();
});

test("계정 기록부의 appTag 코치 — 기기 길 계정의 reset({ scope: 'app' })은 { ok: false, code: 'APP_RESET_UNAVAILABLE' }, 올리는 계정은 서버 비우기(trailClearApp)가 없으면 NO_CLEAR이고 인자 없는 reset()도 전체 비우기를 부르지 않고 NO_CLEAR다(계정 잇기 설계 F4). 아무것도 지우지 않고 clearPoint()는 null이다", async () => {
  const time = clock();
  const server = createServer({
    random: rng(71),
    index: { edition: 'index-t', lookup: key => MAP.item(key) },
  });
  const cleared = spy();
  const transport = {
    post: (events, since) => server.post(events, since),
    get: async since => ({ summary: await server.summary(since), serverTime: server.now }),
    clear: async () => {
      cleared('clear');
      return { ok: true, revision: 2 };
    },
  };
  const account = `app-reset-${process.pid}`;
  const hosts = [
    { guest: false, account, revision: 1, key: storeName({ account, revision: 1 }), transport },
    { guest: true, account, revision: 1, key: storeName({ account, revision: 1, local: true }) },
  ];
  const unavailable = { ok: false, code: 'APP_RESET_UNAVAILABLE' };
  const noClear = { ok: false, path: 'upload', step: 'clear', code: 'NO_CLEAR', known: true };
  for (const host of hosts) {
    const port = memoryPort();
    const coach = createCoach({
      gameId: MONGLE,
      appTag: true,
      map: MAP,
      seed: 'app-reset',
      dayOffset: 0,
      host: { ...host, port, now: time.now },
    });
    await coach.ready;
    const ids = await practise(coach, [M_ITEMS[0]], time);
    await idle();
    if (host.guest) {
      assert.deepEqual(await coach.reset({ scope: 'app' }), unavailable);
      assert.deepEqual(await coach.reset({ scope: 'app', to: 3 }), unavailable);
    } else {
      // to를 준 계정 비우기는 서버가 이미 비운 세대로 기기를 마저 지운다 — 계정 잇기 시험(account-link.test.mjs)이 본다
      assert.deepEqual(await coach.reset({ scope: 'app' }), noClear);
      assert.deepEqual(await coach.reset(), noClear, '인자 없는 reset()');
    }
    await idle();
    const left = await eventIds(port);
    for (const id of ids) assert.ok(left.has(id), `지우지 않았다: ${id}`);
    assert.deepEqual(await rowsOf(port, 'app-cleared'), []);
    assert.deepEqual(await headsOf(port), { apps: null, gen: null });
    assert.equal(await coach.clearPoint(), null);
    coach.dispose();
  }
  assert.deepEqual(cleared.calls, [], '서버 비우기를 부르지 않는다');
});

test('IndexedDB — 비우기 트랜잭션이 이 앱 몫을 지우는 요청을 낸 뒤 앱 머리 기록을 쓰다 실패해도 트랜잭션째 되돌려 아무것도 지우지 않는다(엔진 검수 GPT GB3)', async () => {
  // 앱 머리 기록 쓰기(put { kind: 'apps' })는 idb.mjs issueSwap이 지우기(delete)를 다 낸 뒤에 낸다. 메모리 포트는 던질 수 있는 일(복제)을
  // 모두 바꾸기 전에 해서 지운 뒤의 실패가 없다(port.mjs swap).
  let failing = false;
  let deletes = 0;
  const w = world('indexedDB', {
    failOn: (name, value) => {
      if (!failing) return false;
      if (name === 'delete') deletes += 1;
      return name === 'put' && value?.kind === 'apps';
    },
  });
  const reader = await w.store.connect();
  const mine = await w.tab();
  const other = await w.tab({ game: WORLD });
  await practise(mine, M_ITEMS.slice(0, 2), w.time);
  await practise(other, W_ITEMS.slice(0, 1), w.time);
  await w.idle();
  const before = await reader.read();
  failing = true;
  const got = await mine.reset({ scope: 'app' });
  failing = false;
  assert.equal(got.ok, false);
  assert.equal(typeof got.code, 'string');
  assert.ok(deletes > 0, '실패는 이 앱 몫을 지우는 요청을 낸 뒤였다');
  await w.idle();
  assert.deepEqual(await reader.read(), before, '낸 지우기까지 되돌렸다');
  assert.deepEqual(await mine.clearPoint(), { gen: 0, turn: 0 });
  // 저장소가 다시 쓰이면 비우기가 된다
  assert.equal((await mine.reset({ scope: 'app' })).ok, true);
  await w.idle();
  const left = await eventsOf(reader);
  assert.ok(
    left.length > 0 && left.every(event => !String(event.itemKey ?? '').startsWith(`${MONGLE}.`)),
  );
  w.close();
});

test('시험 감싸개 — gated는 판의 결정과 마침(값 없는 꼬리 계획 덧붙이기)도 사건 쓰기로 붙잡고, 다시 hold()하면 새로 붙잡을 때까지 caught()가 기다린다(엔진 검수 GPT GC1 · GC2)', async () => {
  const port = gated(memoryPort());
  port.hold();
  const planned = port.append([], { plan: () => [{ kind: 'event', event: { id: 'e1' } }] });
  await port.caught();
  assert.equal(port.held.length, 1, '값 없는 꼬리 계획 덧붙이기를 붙잡았다');
  port.open();
  await planned;
  port.hold();
  let caught = false;
  const second = port.caught().then(() => {
    caught = true;
  });
  await idle(10);
  assert.equal(caught, false, '앞 hold()에서 붙잡은 것으로 풀리지 않는다');
  const next = port.append([{ kind: 'event', event: { id: 'e2' } }]);
  await second;
  assert.equal(caught, true);
  port.open();
  await next;
  const failing = flaky(memoryPort(), isEventWrite);
  failing.fail();
  await assert.rejects(
    failing.append([], { plan: () => [] }),
    error => error.code === 'STORAGE_FAILED',
  );
  assert.deepEqual(await failing.append([{ kind: 'local' }]), [1], '고르지 않은 쓰기는 그대로다');
});
