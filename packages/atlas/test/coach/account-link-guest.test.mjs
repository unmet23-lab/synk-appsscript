// 손님 책(계정 잇기 설계 D5 · 5절 — docs/디자인/몽글앱_계정잇기_20261218/README.md). 손님 코치는 이 앱 사건의 줄에 책 이름을 적고(뿌리는 그
// 탭의 지금 책, 자손은 뿌리의 책), 옮김 표지(app-mark)는 한 책에 하나이며, 표지가 있는 책의 사건은 그 계정 몫이라 손님 보기에 접히지 않고
// 손님의 비우기 둘이 지우지 않는다. 낡은 탭의 늦은 쓰기도 옮긴 책이면 막이에 걸리지 않는다(6-GA7). 옮긴 책의 사본을 지울 때 이름 없는 자손에는
// 책 이름을 적는다(6-GA6). 계정 쪽 넣기 · 비우기는 account-link.test.mjs, 옛 엔진 탭과 함께 쓰는 것은 old-engine-books.test.mjs가 본다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EVENT_TYPES,
  eventIds,
  eventsOf,
  gated,
  M_ITEMS,
  MONGLE,
  MONGLE_KEYS,
  mongleFolded,
  newKey,
  practise,
  RIGHT,
  rowsOf,
  W_ITEMS,
  WORLD,
  world,
} from '../support/app-reset.mjs';
import { installKeyRange } from '../support/fake-idb.mjs';
import { subject } from '../support/subject.mjs';

installKeyRange();
const { acquireHost, releaseHost } = await subject('coach/host.mjs');
const { PARAMS } = await subject('params.mjs');
const { createEvent, eventId } = await subject('record/events.mjs');

const VARIANTS = ['walk', 'homework', 'more'];
const ACCOUNT = 'acct-link';
const moveOf = (book, extra = {}) => ({
  id: `move-${book}`,
  account: ACCOUNT,
  revision: 1,
  gen: 0,
  book,
  ...extra,
});

// 그 저장소의 사건 줄마다 책 이름(없으면 null).
const booksIn = async port =>
  new Map((await rowsOf(port, 'event')).map(row => [row.value.event.id, row.value.book ?? null]));
const marksIn = async port => (await rowsOf(port, 'app-mark')).map(row => row.value);
// 기록부의 손님 요약(메모리 요약 — 접은 몫)에 든 미리 서울 문항.
const foldedMongle = record =>
  [...(record.summary?.lines.item.keys() ?? [])].filter(key => MONGLE_KEYS.has(key)).sort();
// 기록부가 든(아직 접지 않은) 미리 서울 제시의 문항.
const heldMongle = record =>
  record
    .heldEvents()
    .filter(event => event.type === EVENT_TYPES.presented && MONGLE_KEYS.has(event.itemKey))
    .map(event => event.itemKey)
    .sort();
const keysOf = items => items.map(item => item.itemKey).sort();
// 그 문서(key)의 호스트 — 시험이 기록부를 직접 들여다본다. 다 쓴 뒤 놓는다.
const hostOf = (w, key) => acquireHost({ key, params: PARAMS, now: w.time.now, guest: true });

test('손님 사건 줄에 책 이름이 서고 자손은 뿌리의 이름을 단다 — 다른 탭의 LEVEL 코치가 단 제외도, 판 도중에 책이 바뀌어도 그 판의 마침 · 응답은 결정의 이름이다', async () => {
  const w = world('memory');
  const port = await w.store.connect();
  const mongle = await w.tab({ port, book: 'b1', setVariants: VARIANTS });
  const otherKey = newKey();
  const other = await w.tab({ port, game: WORLD, key: otherKey });
  mongle.startSet({ length: 3, variant: 'walk' });
  const first = await practise(mongle, [M_ITEMS[0]], w.time); // 첫 제시에 결정(b1)
  mongle.setBook('b2');
  const second = await practise(mongle, [M_ITEMS[1]], w.time); // 새 뿌리 제시 — 지금 책 b2
  const set = mongle.finishSet();
  assert.equal(await set.folded, true);
  const response = mongle.feedback(set, 'helpful');
  w.time.advance();
  const stated = mongle.tell(M_ITEMS[2].units[0], 'known'); // 혼자 서는 선언 — 지금 책 b2
  const worldIds = await practise(other, [W_ITEMS[0]], w.time);
  await w.idle();
  // 다른 탭(새 엔진의 LEVEL 코치)이 꼬리를 읽은 뒤 미리 서울 답을 겨눈 제외 — 부모의 책 이름을 적는다
  const otherHost = await hostOf(w, otherKey);
  await otherHost.trail.refresh();
  w.time.advance();
  const late = other.exclude(first[1]);
  await w.idle();
  const book = await booksIn(port);
  assert.equal(book.get(set.decisionId), 'b1', '판 결정은 그때의 책');
  for (const id of first) assert.equal(book.get(id), 'b1');
  for (const id of second) assert.equal(book.get(id), 'b2', '바뀐 뒤의 뿌리는 새 책');
  assert.equal(book.get(set.completionId), 'b1', '마침은 결정의 책이다(판 도중에 책이 바뀌어도)');
  assert.equal(book.get(response.id), 'b1', '응답은 마침(결정)의 책이다');
  assert.equal(book.get(stated.id), 'b2');
  assert.equal(book.get(late.id), 'b1', '다른 탭의 LEVEL 코치가 단 제외도 뿌리의 이름을 적는다');
  for (const id of worldIds) assert.equal(book.get(id), null, '다른 체험 사건에는 책 이름이 없다');
  // 사건 자체에는 책 이름을 싣지 않는다(서버로 가지 않는다 — D8)
  for (const row of await rowsOf(port, 'event')) assert.equal('book' in row.value.event, false);
  releaseHost(otherHost);
  w.close();
});

for (const kind of ['memory', 'indexedDB']) {
  test(`${kind} — 옮김 표지는 두 탭이 함께 써도 한 책에 하나이고, 표지를 쓰는 트랜잭션이 이름 없는 줄과 옛 이름을 단 줄에 지금 책 이름을 적는다. 책 읽기는 그 이름의 이 앱 사건만 센다`, async () => {
    const w = world(kind);
    const shared = await w.store.connect();
    const plain = await w.tab({ port: shared }); // 책 이름 없이 짓는 탭(이 기능 전의 기록 흉내)
    const unnamed = await practise(plain, [M_ITEMS[0]], w.time);
    const before = await w.tab({ port: shared, book: 'b0' }); // 비운 직후 옛 이름을 단 줄 흉내
    const older = await practise(before, [M_ITEMS[1]], w.time);
    const a = await w.tab({ port: await w.store.connect(), book: 'b1' });
    const b = await w.tab({ port: await w.store.connect(), book: 'b1' });
    const own = await practise(a, [M_ITEMS[2], M_ITEMS[3]], w.time);
    const level = await w.tab({ port: shared, game: WORLD });
    const worldIds = await practise(level, [W_ITEMS[0]], w.time);
    await w.idle();
    const ahead = await a.books();
    assert.equal(ahead.current.count, unnamed.length + older.length + own.length);
    assert.equal(ahead.current.last, own.at(-1));
    assert.deepEqual(ahead.marked, []);
    const results = await Promise.all([a.moveBook(moveOf('b1')), b.moveBook(moveOf('b1'))]);
    assert.deepEqual(
      results.map(r => r.ok),
      [true, true],
    );
    assert.deepEqual(results.map(r => r.existing).sort(), [false, true], '하나만 새로 썼다');
    assert.deepEqual(results[0].mark, results[1].mark, '나중 탭은 먼저 쓴 표지를 돌려받는다');
    await w.idle();
    const marks = await marksIn(await w.store.connect());
    assert.equal(marks.length, 1, '한 책에 표지 하나');
    assert.deepEqual(
      { app: marks[0].app, id: marks[0].id, account: marks[0].account, book: marks[0].book },
      { app: MONGLE, id: 'move-b1', account: ACCOUNT, book: 'b1' },
    );
    assert.equal(
      'summary' in marks[0] || 'name' in marks[0],
      false,
      '표지에 진도 · 이름을 싣지 않는다',
    );
    const book = await booksIn(await w.store.connect());
    for (const id of [...unnamed, ...older, ...own]) assert.equal(book.get(id), 'b1', id);
    for (const id of worldIds) assert.equal(book.get(id), null);
    // 같은 책을 다시 옮겨도 표지는 그대로다
    const again = await a.moveBook(moveOf('b1', { id: 'move-again' }));
    assert.equal(again.existing, true);
    assert.equal(again.mark.id, 'move-b1');
    // 책 읽기 — 옮긴 책은 그 표지 몫, 지금 책은 비었다. 다른 체험 사건은 세지 않는다
    a.setBook('b2');
    const next = await practise(a, [M_ITEMS[4]], w.time);
    const after = await b.books();
    assert.deepEqual(after.current, { count: next.length, last: next.at(-1) });
    assert.equal(after.marked.length, 1);
    assert.equal(after.marked[0].book, 'b1');
    assert.equal(after.marked[0].count, unnamed.length + older.length + own.length);
    assert.equal(after.marked[0].last, own.at(-1));
    assert.ok(Object.isFrozen(after) && Object.isFrozen(after.marked[0]));
    w.close();
  });

  test(`${kind} — 표지가 있는 책의 사건은 손님 보기에 들지 않는다. 다른 탭은 꼬리에서 새 표지를 읽으면 통째로 다시 읽어 그 책을 뺀다`, async () => {
    const w = world(kind);
    const keyA = newKey();
    const keyB = newKey();
    const a = await w.tab({ port: await w.store.connect(), key: keyA, book: 'b1' });
    await w.tab({ port: await w.store.connect(), key: keyB, game: WORLD });
    await practise(a, M_ITEMS.slice(0, 2), w.time);
    await w.idle();
    const hostA = await hostOf(w, keyA);
    const hostB = await hostOf(w, keyB);
    await hostB.trail.refresh();
    assert.deepEqual(heldMongle(hostB.trail.record), keysOf(M_ITEMS.slice(0, 2)), 'B도 들었다');
    assert.equal((await a.moveBook(moveOf('b1'))).existing, false);
    assert.deepEqual(heldMongle(hostA.trail.record), [], '옮긴 책은 손님 보기에서 빠진다');
    assert.deepEqual(foldedMongle(hostA.trail.record), []);
    await hostB.trail.refresh();
    assert.deepEqual(heldMongle(hostB.trail.record), [], 'B도 표지를 읽고 뺐다');
    assert.deepEqual(foldedMongle(hostB.trail.record), []);
    // 새 책의 사건은 그대로 든다
    a.setBook('b2');
    await practise(a, [M_ITEMS[2]], w.time);
    await hostB.trail.refresh();
    assert.deepEqual(heldMongle(hostB.trail.record), keysOf([M_ITEMS[2]]));
    for (const host of [hostA, hostB]) releaseHost(host);
    w.close();
  });

  test(`${kind} — 표지를 쓴 탭이 자기 요약 사본을 저장하기 전에 닫혀 표지 전에 접힌 사본이 가장 새 사본이어도, 연 탭은 적힌 표지 수가 모자란 사본을 믿지 않고 다시 접는다`, async () => {
    const w = world(kind);
    const port = await w.store.connect();
    const a = await w.tab({ port, book: 'b1', setVariants: VARIANTS });
    a.startSet({ length: 3, variant: 'walk' });
    await practise(a, M_ITEMS.slice(0, 2), w.time);
    assert.equal(await a.finishSet().folded, true);
    await w.idle();
    const before = (await rowsOf(port, 'local')).at(-1).value;
    assert.deepEqual(
      mongleFolded(before).sort(),
      keysOf(M_ITEMS.slice(0, 2)),
      '표지 전 사본에는 접혀 있다',
    );
    assert.equal(before.marks ?? 0, 0);
    // 다른 탭이 표지를 쓰고 사본을 저장하기 전에 닫혔다
    w.time.advance();
    await port.append([
      {
        kind: 'app-mark',
        mark: 'moved',
        app: MONGLE,
        id: 'move-b1',
        account: ACCOUNT,
        revision: 1,
        gen: 0,
        book: 'b1',
        at: w.time.now(),
      },
    ]);
    const keyC = newKey();
    await w.tab({ port: await w.store.connect(), key: keyC, game: WORLD });
    const hostC = await hostOf(w, keyC);
    assert.deepEqual(foldedMongle(hostC.trail.record), [], '새로 연 탭의 손님 보기에 들지 않는다');
    assert.deepEqual(heldMongle(hostC.trail.record), []);
    await w.idle();
    const after = (await rowsOf(port, 'local')).at(-1).value;
    assert.deepEqual(mongleFolded(after), [], '다시 접은 사본을 저장했다');
    assert.equal(after.marks, 1, '그 사본에는 읽은 표지 수를 적는다');
    releaseHost(hostC);
    w.close();
  });

  test(`${kind} — 이 앱만 비우기와 손님 전체 비우기는 옮긴 책의 사건과 이 앱 표지를 남기고 나머지를 지운다(5-GA6 · 5-GA7)`, async () => {
    const w = world(kind);
    const port = await w.store.connect();
    const key = newKey();
    const a = await w.tab({ port, key, book: 'b1' });
    const level = await w.tab({ port, key, game: WORLD });
    const moved = await practise(a, M_ITEMS.slice(0, 2), w.time);
    const worldIds = await practise(level, [W_ITEMS[0]], w.time);
    await a.moveBook(moveOf('b1'));
    a.setBook('b2');
    const fresh = await practise(a, [M_ITEMS[2]], w.time);
    const appReset = await a.reset({ scope: 'app' });
    assert.equal(appReset.ok, true);
    assert.equal(appReset.dropped, fresh.length, '지금 책의 사건만 지웠다');
    await w.idle();
    let left = await eventIds(await w.store.connect());
    for (const id of moved) assert.ok(left.has(id), `옮긴 책은 남는다 ${id}`);
    for (const id of fresh) assert.equal(left.has(id), false, `지금 책은 지운다 ${id}`);
    for (const id of worldIds) assert.ok(left.has(id), '다른 체험은 그대로다');
    assert.equal((await marksIn(await w.store.connect())).length, 1);
    const more = await practise(a, [M_ITEMS[3]], w.time);
    const whole = await a.reset();
    assert.equal(whole.ok, true);
    await w.idle();
    left = await eventIds(await w.store.connect());
    assert.deepEqual([...left].sort(), [...moved].sort(), '전체 비우기도 옮긴 책만 남긴다');
    for (const id of [...more, ...worldIds]) assert.equal(left.has(id), false);
    assert.equal((await marksIn(await w.store.connect())).length, 1, '표지도 남는다');
    const host = await hostOf(w, key);
    assert.equal(host.trail.record.heldEvents().length, 0, '남은 옮긴 책은 손님 보기에 없다');
    assert.equal((await a.books()).marked[0].count, moved.length);
    releaseHost(host);
    w.close();
  });

  test(`${kind} — 낡은 탭이 앞선 저장을 기다리는 사이 다른 탭이 책을 옮기고 손님 기록을 비워도 옮긴 책의 답은 막이에 걸리지 않고 남는다. 표지가 없는 책의 답은 지금처럼 막힌다(6-GA7)`, async () => {
    for (const markFirst of [true, false]) {
      const w = world(kind);
      const slow = gated(await w.store.connect());
      const stale = await w.tab({ port: slow, book: 'b1' });
      const other = await w.tab({ port: await w.store.connect(), book: 'b1' });
      const early = await practise(stale, [M_ITEMS[0]], w.time);
      slow.hold();
      w.time.advance();
      const pid = stale.present(M_ITEMS[1]);
      w.time.advance();
      const answer = stale.answer(pid, RIGHT);
      await slow.caught();
      if (markFirst) assert.equal((await other.moveBook(moveOf('b1'))).ok, true);
      assert.equal((await other.reset()).ok, true, '손님 전체 비우기');
      slow.open();
      const stored = await answer.stored;
      await w.idle();
      const left = await eventIds(await w.store.connect());
      if (markFirst) {
        assert.equal(stored, true, '옮긴 책의 답은 지금 자리로 다시 써 남는다');
        for (const id of [...early, pid, answer.eventId]) assert.ok(left.has(id), id);
        const book = await booksIn(await w.store.connect());
        assert.equal(book.get(answer.eventId), 'b1');
      } else {
        assert.equal(stored, false, '표지가 없는 책은 지금처럼 막힌다');
        for (const id of [...early, pid, answer.eventId]) assert.equal(left.has(id), false, id);
      }
      w.close();
    }
  });
}

test('옮긴 책의 사본을 지울 때 지우는 사건을 부모나 겨눈 대상으로 둔 이름 없는 줄(옛 엔진이 단 자손)에 그 책 이름을 적는다 — 부모가 지워진 뒤에도 그 책 몫이다(6-GA6)', async () => {
  const w = world('memory');
  const port = await w.store.connect();
  const key = newKey();
  const a = await w.tab({ port, key, book: 'b1' });
  const [pid, aid] = await practise(a, [M_ITEMS[0]], w.time);
  await a.moveBook(moveOf('b1'));
  // 표지 뒤에 옛 엔진 탭이 그 답을 겨눈 제외를 책 이름 없이 쓴다
  w.time.advance();
  const atMs = w.time.now();
  const late = createEvent(
    EVENT_TYPES.excluded,
    { targetId: aid },
    { id: eventId(atMs, 0, 'oldtab01'), atMs, revision: 0 },
  );
  await port.append([{ kind: 'event', event: late }]);
  const host = await hostOf(w, key);
  const dropped = await host.turn('move', () => host.trail.record.dropCopies([pid, aid]));
  assert.equal(dropped, 2);
  const book = await booksIn(port);
  assert.equal(book.has(aid), false);
  assert.equal(book.get(late.id), 'b1', '이름 없는 자손에 책 이름이 적혔다');
  const books = await a.books();
  assert.equal(books.marked[0].count, 1, '남은 자손은 여전히 옮긴 책 몫이다');
  assert.equal(books.current.count, 0, '지금 손님 책에 들지 않는다');
  assert.equal((await marksIn(port)).length, 1, '표지는 남는다');
  releaseHost(host);
  w.close();
});

test('판 도중에 그 책이 옮겨지고 서버가 받아 결정 사본이 지워진 뒤 마쳐도, 새 책에 새 결정을 짓지 않고 옮긴 책의 그 결정에 마침을 단다(GPT 화면 GD2)', async () => {
  const w = world('memory');
  const port = await w.store.connect();
  const key = newKey();
  const a = await w.tab({ port, key, book: 'b1', setVariants: VARIANTS });
  a.startSet({ length: 2, variant: 'walk' });
  const first = await practise(a, [M_ITEMS[0]], w.time); // 첫 제시에 결정(b1)
  await w.idle();
  const decision = (await eventsOf(port)).find(event => event.type === EVENT_TYPES.setDecided);
  assert.ok(decision, '첫 제시에 결정을 썼다');
  assert.equal((await a.moveBook(moveOf('b1'))).ok, true);
  // 계정 코치가 넣고 서버가 받아 손님 저장소의 사본(결정과 제시, 답)을 지웠다
  const host = await hostOf(w, key);
  await host.turn('move', () => host.trail.record.dropCopies([decision.id, ...first]));
  releaseHost(host);
  a.setBook('b2');
  const set = a.finishSet();
  assert.equal(await set.folded, true);
  await w.idle();
  const events = await eventsOf(port);
  assert.deepEqual(
    events.filter(event => event.type === EVENT_TYPES.setDecided),
    [],
    '새 결정을 짓지 않았다',
  );
  const done = events.filter(event => event.type === EVENT_TYPES.setCompleted);
  assert.equal(done.length, 1);
  assert.equal(done[0].decisionId, decision.id, '옮긴 책의 그 결정에 단다');
  assert.equal((await booksIn(port)).get(done[0].id), 'b1', '마침은 옮긴 책의 몫이다');
  const books = await a.books();
  assert.equal(books.current.count, 0, '새 책에는 아무것도 들지 않는다');
  assert.equal(books.marked[0].count, 1, '마침이 옮긴 책에 들어 다음 넣기에서 그 계정으로 간다');
  w.close();
});

for (const kind of ['memory', 'indexedDB']) {
  test(`${kind} — 낡은 탭의 판 마침 저장을 기다리는 사이 다른 탭이 책을 옮기고 손님 기록을 비워도 옮긴 책의 판 마침은 지금 자리로 다시 써 남는다. 표지가 없는 책의 판 마침은 지금처럼 막힌다(GPT 화면 GD3)`, async () => {
    for (const markFirst of [true, false]) {
      const w = world(kind);
      const slow = gated(await w.store.connect());
      const stale = await w.tab({ port: slow, book: 'b1', setVariants: VARIANTS });
      const other = await w.tab({ port: await w.store.connect(), book: 'b1' });
      stale.startSet({ length: 2, variant: 'walk' });
      const first = await practise(stale, [M_ITEMS[0]], w.time); // 첫 제시에 결정(b1)
      await w.idle();
      slow.hold();
      const set = stale.finishSet();
      await slow.caught();
      if (markFirst) assert.equal((await other.moveBook(moveOf('b1'))).ok, true);
      assert.equal((await other.reset()).ok, true, '손님 전체 비우기');
      slow.open();
      const stored = await set.folded;
      await w.idle();
      const left = await eventIds(await w.store.connect());
      if (markFirst) {
        assert.equal(stored, true, '옮긴 책의 판 마침은 지금 자리로 다시 써 남는다');
        for (const id of [...first, set.decisionId, set.completionId]) assert.ok(left.has(id), id);
        const book = await booksIn(await w.store.connect());
        assert.equal(book.get(set.completionId), 'b1');
      } else {
        assert.equal(stored, false, '표지가 없는 책의 판 마침은 지금처럼 막힌다');
        for (const id of [...first, set.completionId]) assert.equal(left.has(id), false, id);
      }
      w.close();
    }
  });
}

test('책 이름 · 표지의 꼴 — setBook은 appTag 손님 코치만, 빈 이름 · 틀린 표지 칸은 틀림이다', async () => {
  const w = world('memory');
  const port = await w.store.connect();
  const a = await w.tab({ port, book: 'b1' });
  const level = await w.tab({ port, game: WORLD });
  assert.throws(() => level.setBook('x'), TypeError);
  assert.throws(() => a.setBook(''), TypeError);
  for (const bad of [
    { book: '' },
    { id: '' },
    { account: '' },
    { revision: -1 },
    { gen: 1.5 },
    { revision: '1' },
  ])
    await assert.rejects(a.moveBook(moveOf('b1', bad)), TypeError, JSON.stringify(bad));
  await assert.rejects(level.moveBook(moveOf('b1')), TypeError);
  assert.equal(await level.books(), null);
  await assert.rejects(a.dropBooks({ account: ACCOUNT, gen: 0 }), TypeError);
  await assert.rejects(a.takeMoved(), TypeError, '손님 코치는 넣지 않는다');
  assert.equal((await marksIn(port)).length, 0, '아무것도 쓰지 않았다');
  w.close();
});
