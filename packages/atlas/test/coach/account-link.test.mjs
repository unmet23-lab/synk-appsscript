// 계정 잇기의 계정 쪽(계정 잇기 설계 D5 옮기기 6 · D7 — docs/디자인/몽글앱_계정잇기_20261218/README.md 5절 · 11절). 손님 저장소에 옮김 표지를
// 쓴 책은 그 계정의 계정 코치가 서면, 그리고 넣은 사본이 서버의 답을 기다리는 동안 받기 알림마다, 계정 저장소에 지금 판과 지금 세대로 들고(같은
// 번호는 한 번), 서버가 받은 사본만 손님 저장소에서 지운다. 결정 뒤에 그 계정이 이 앱을 비웠거나 전체 비우기가 있었던 표지의 책은 넣지 않고
// 지운다. 계정 코치의 이 앱만 비우기는 서버 비우기, 계정 저장소의 이 앱 몫 지우기, 손님 저장소의 낮은 세대 사본 지우기를 하고 일부만 된 결과를
// 가른다. 가짜 서버는 받기 · 올리기 답에 받는 문 app-gen과 이 앱 세대를 싣고, 세대가 다르거나 없는 이 앱 사건은 appRejected로 돌려주며, 판이
// 다른 묶음은 REVISION_CONFLICT로 막는다(SYNK-talk 서버 조각과 같은 약속).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCoach,
  EVENT_TYPES,
  eventIds,
  idle,
  M_ITEMS,
  MAP,
  memoryPort,
  MONGLE,
  mongleFolded,
  newKey,
  openTab,
  practise,
  rowsOf,
  storeName,
  T0,
  W_ITEMS,
  WORLD,
} from '../support/app-reset.mjs';
import { rng } from '../support/seeds.mjs';
import { subject } from '../support/subject.mjs';
import { createServer } from '../support/trail-sync.mjs';
import { clock } from './support.mjs';

const { acquireHost, installHostMaker, releaseHost } = await subject('coach/host.mjs');
const { PARAMS } = await subject('params.mjs');
const { appOf } = await subject('record/app.mjs');
const { partitionLinks } = await subject('record/events.mjs');
const { clampedOf } = await subject('record/server.mjs');

const ACCOUNT = 'acct-link';
const GUEST = storeName({});
const ACCEPTS = Object.freeze(['app-gen']);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const fault = (status, code, extra = {}) =>
  Object.assign(new Error(code), {
    status,
    code,
    retryable: status === 0 || status >= 500,
    ...extra,
  });
const moveOf = (book, extra = {}) => ({
  id: `move-${book}`,
  account: ACCOUNT,
  revision: 1,
  gen: 0,
  book,
  ...extra,
});

// 계정 코치가 옆으로 여는 손님 저장소가 있다고 알린다(coach/stores.mjs storeExists — 이 시험 파일의 프로세스 안에서만).
globalThis.indexedDB = { databases: async () => [{ name: GUEST }] };

// 받기(trail-sync · upload-gate와 같은 번호 한 번 · 부모와 답 차례 규칙 · 접기).
async function take(server, events, since) {
  server.tick(1000);
  const known = new Map(server.server.rawLog().map(row => [row.event.id, row]));
  const fresh = events.filter(event => !known.has(event.id));
  const visible = new Map(server.server.log().map(row => [row.event.id, row.event]));
  const answers = id =>
    [...visible.values()].filter(
      event => event.type === EVENT_TYPES.attempted && event.presentationId === id,
    ).length;
  const parts = partitionLinks(fresh, {
    find: id => visible.get(id) ?? null,
    attemptCount: answers,
    accepts: ACCEPTS,
  });
  for (const row of server.server.append(parts.ok, server.now)) known.set(row.event.id, row);
  await server.fold();
  const stored = events.filter(event => known.has(event.id));
  return {
    accepted: stored.map(event => ({ id: event.id, seq: known.get(event.id).seq })),
    clamped: clampedOf(stored.map(event => known.get(event.id))),
    ...(parts.rejected.length ? { rejected: parts.rejected, rejectedCode: 'EVENT_LINK' } : {}),
    summary: await server.summary(since),
    serverTime: server.now,
  };
}

// 서버의 이 앱만 비우기 — 엔진 appOf와 같은 규칙으로 이 앱 사건과 그 자손을 지우고, Trail 머리를 지워 다음 받기가 남은 사건으로 다시 접게 한다.
function clearServerApp(server) {
  const log = server.server.rawLog();
  const byId = new Map(log.map(row => [row.event.id, row.event]));
  const gone = new Set(
    log.filter(row => appOf(row.event, id => byId.get(id)) === MONGLE).map(row => row.event.id),
  );
  for (let i = log.length - 1; i >= 0; i -= 1) if (gone.has(log[i].event.id)) log.splice(i, 1);
  server.server.heads.clear();
}

// 나르개 — 받는 문과 이 앱 세대(gen), 판(revision), 올리기 붙잡기(hold · release), 쓰기 막힘(writesOff), 서버 비우기(trailClearApp)의 실패 꼭지,
// 받기 실패(getFault)와 세대와 상관없이 이 앱 사건을 돌려보내는 꼭지(forceRefuse — 그 까닭 코드).
function routeOf(server) {
  let gate = null;
  const doors = () => ({ accepts: [...ACCEPTS], apps: { [MONGLE]: { gen: route.gen } } });
  const route = {
    gen: 0,
    revision: 1,
    writesOff: false,
    posts: [], // { ids, apps }
    refused: [], // { ids, code }
    clears: [],
    clearFault: null,
    getFault: null,
    forceRefuse: null,
    onClear: null,
    hold() {
      if (gate) return;
      let open;
      const promise = new Promise(resolve => {
        open = resolve;
      });
      gate = { promise, open };
    },
    release() {
      gate?.open();
      gate = null;
    },
    async post(events, since, extra = {}) {
      route.posts.push({ ids: events.map(event => event.id), apps: extra?.apps ?? null });
      if (gate) await gate.promise;
      if (route.writesOff) throw fault(403, 'WRITES_DISABLED');
      if (events.some(event => event.revision !== route.revision))
        throw fault(409, 'REVISION_CONFLICT');
      const refusal = appRefusal(server, events, extra?.apps, route.gen, route.forceRefuse);
      if (refusal) route.refused.push({ ...refusal });
      const refused = new Set(refusal?.ids ?? []);
      const answer = await take(
        server,
        events.filter(event => !refused.has(event.id)),
        since,
      );
      return { ...answer, ...(refusal ? { appRejected: refusal } : {}), ...doors() };
    },
    async get(since) {
      if (route.getFault) throw route.getFault;
      await server.fold();
      return { summary: await server.summary(since), serverTime: server.now, ...doors() };
    },
    async trailClearApp({ revision, app, gen }) {
      route.clears.push({ revision, app, gen });
      if (route.clearFault) throw route.clearFault;
      if (app !== MONGLE) throw fault(400, 'INVALID_APP');
      if (revision !== route.revision) throw fault(409, 'REVISION_CONFLICT');
      if (gen !== route.gen) throw fault(409, 'APP_GEN', { gen: route.gen, retryable: false });
      clearServerApp(server);
      route.gen += 1;
      route.onClear?.();
      return { gen: route.gen };
    },
  };
  return route;
}

// 시험 서버의 이 앱 세대 검사(D7) — 묶음에 이 앱 사건(사슬로 가른 몫)이 들었는데 몸의 apps에 그 앱 세대가 없으면 APP_GEN_MISSING, 서버
// 세대와 다르면 APP_CLEARED로 그 사건을 모두 거절한다. forced를 주면 세대와 상관없이 그 코드로 거절한다. { ids, code } 또는 null.
function appRefusal(server, events, apps, gen, forced = null) {
  const visible = new Map(server.server.log().map(row => [row.event.id, row.event]));
  const batch = new Map(events.map(event => [event.id, event]));
  const find = id => batch.get(id) ?? visible.get(id) ?? null;
  const ids = events.filter(event => appOf(event, find) === MONGLE).map(event => event.id);
  if (!ids.length) return null;
  if (forced) return { ids, code: forced };
  const given = apps?.[MONGLE];
  if (!Number.isSafeInteger(given)) return { ids, code: 'APP_GEN_MISSING' };
  return given === gen ? null : { ids, code: 'APP_CLEARED' };
}

// 기기 하나 — 자기 창(호스트 등록부)과 손님 저장소. 계정 코치가 옆으로 여는 손님 저장소는 이 기기의 손님 포트다(guestFault가 있으면 못 연다).
function deviceOf(w) {
  const device = { guestPort: memoryPort(), guestFault: null };
  const top = {
    location: { origin: 'https://synk.test' },
    addEventListener() {},
    removeEventListener() {},
  };
  top.parent = top;
  installHostMaker(top, {
    openPort: key => {
      if (key !== GUEST) return memoryPort();
      if (device.guestFault) throw device.guestFault;
      return device.guestPort;
    },
  });
  device.top = top;
  // 손님 탭(이 기기의 손님 저장소를 연 다른 탭 — 저마다 문서가 따로다).
  device.guestTab = async ({ book, game = MONGLE, key = newKey() } = {}) => {
    const coach = await openTab(device.guestPort, {
      time: w.time,
      game,
      key,
      ...(book === undefined ? {} : { book }),
    });
    w.opened.push(coach);
    return coach;
  };
  // 계정 코치(서버 길). 같은 key면 같은 문서다.
  device.accountTab = async ({
    game = MONGLE,
    revision = 1,
    port,
    appGen,
    clearedRevision,
    key = `${storeName({ account: ACCOUNT, revision })}.${w.id}`,
  } = {}) => {
    const coach = createCoach({
      gameId: game,
      appTag: game === MONGLE,
      ...(appGen === undefined ? {} : { appGen }),
      ...(clearedRevision === undefined ? {} : { clearedRevision }),
      map: MAP,
      seed: 'link',
      dayOffset: 0,
      scope: top,
      host: {
        guest: false,
        account: ACCOUNT,
        revision,
        key,
        port,
        transport: w.route,
        now: w.time.now,
      },
    });
    await coach.ready;
    w.opened.push(coach);
    return coach;
  };
  return device;
}

// t가 끝나면(실패해도) 연 코치를 모두 놓고 붙잡은 올리기를 푼다 — Node의 Web Locks는 프로세스 하나에 하나라, 남은 올리기가 쥔 차례가 다음
// 시험의 같은 이름 저장소를 막지 않게 저장소 이름에도 세계 번호(id)를 단다.
function linkWorld(t, seed) {
  const server = createServer({
    random: rng(seed),
    index: { edition: 'index-t', lookup: key => MAP.item(key) },
  });
  const w = { id: seed, server, time: clock(T0), opened: [] };
  w.route = routeOf(server);
  w.device = () => deviceOf(w);
  const main = w.device();
  Object.assign(w, {
    guestPort: main.guestPort,
    guestTab: main.guestTab,
    accountTab: main.accountTab,
    main,
  });
  w.close = () => {
    w.route.release();
    for (const coach of w.opened.splice(0)) {
      try {
        coach.dispose();
      } catch {
        // 시험이 먼저 놓았다
      }
    }
  };
  t.after(w.close);
  return w;
}

const onServer = w => new Set(w.server.server.log().map(row => row.event.id));
const serverEvent = (w, id) => w.server.server.log().find(row => row.event.id === id)?.event;
// 조건이 설 때까지 기다린다(올리기는 UPLOAD_DELAY_MS 뒤에 돈다).
async function until(check, what, waitMs = 8000) {
  for (let waited = 0; waited <= waitMs; waited += 25) {
    if (await check()) return;
    await sleep(25);
  }
  assert.fail(`기다려도 서지 않았다: ${what}`);
}
const has = async (port, ids) => {
  const have = await eventIds(port);
  return ids.every(id => have.has(id));
};
const lacks = async (port, ids) => {
  const have = await eventIds(port);
  return ids.every(id => !have.has(id));
};
const timesIn = async (port, id) =>
  (await rowsOf(port, 'event')).filter(row => row.value.event.id === id).length;
// 그 저장소에 든 요약 사본(서버 요약 · 받은 표지의 요약)에 접힌 미리 서울 문항.
const summaryMongle = async port =>
  (await port.read()).filter(row => row.value?.summary).flatMap(row => mongleFolded(row.value));
const marksIn = async port => (await rowsOf(port, 'app-mark')).map(row => row.value);

test('옮긴 책은 그 계정 코치가 서면 계정 저장소에 들고, 서버가 받기 전에는 손님 저장소의 사본이 남는다. 같은 번호는 두 번 넣지 않고, 결정 뒤 낡은 탭이 그 책 이름으로 쓴 답도 다음 넣기에서 그 계정으로 간다. 서버가 받으면 사본을 지우고 표지는 남긴다(5-GA19 · 5-GA8)', async t => {
  const w = linkWorld(t, 801);
  const guest = await w.guestTab({ book: 'b1' });
  const stale = await w.guestTab({ book: 'b1' }); // 결정을 아직 읽지 않은 다른 탭
  const first = await practise(guest, M_ITEMS.slice(0, 2), w.time);
  assert.equal((await guest.moveBook(moveOf('b1'))).ok, true);
  w.route.hold();
  const port = memoryPort();
  const account = await w.accountTab({ port });
  // 선 뒤 스스로 돈 첫 넣기가 넣고, takeMoved는 그 바퀴가 끝난 뒤에 한 바퀴 더 돈다 — 같은 번호는 두 번 넣지 않는다(카본 화면 C2)
  const moved = await account.takeMoved();
  assert.deepEqual(
    { ok: moved.ok, imported: moved.imported, dropped: moved.dropped, waiting: moved.waiting },
    { ok: true, imported: 0, dropped: 0, waiting: first.length },
  );
  assert.ok(await has(port, first), '계정 저장소에 들었다');
  assert.ok(await has(w.guestPort, first), '서버가 받기 전에는 손님 사본이 남는다');
  for (const row of await rowsOf(port, 'event'))
    if (first.includes(row.value.event.id)) assert.equal(row.value.event.revision, 1);
  const books = await account.books();
  assert.equal(books.marked.length, 1);
  assert.equal(books.marked[0].book, 'b1');
  // 결정 뒤 낡은 탭의 답 — 그 탭의 지금 책 이름(b1)을 단다
  const late = await practise(stale, [M_ITEMS[2]], w.time);
  await idle();
  const again = await account.takeMoved();
  assert.equal(again.imported, late.length, '늦은 답만 새로 넣는다');
  for (const id of [...first, ...late]) assert.equal(await timesIn(port, id), 1, `한 번만 ${id}`);
  w.route.release();
  await until(
    async () => (await lacks(w.guestPort, [...first, ...late])) && (await has(port, late)),
    '서버가 받은 뒤 손님 사본 지움',
  );
  const server = onServer(w);
  for (const id of [...first, ...late]) assert.ok(server.has(id), `서버에 올랐다 ${id}`);
  assert.equal(serverEvent(w, first[0]).app, MONGLE);
  assert.deepEqual(w.route.refused, []);
  for (const post of w.route.posts)
    if (post.ids.some(id => [...first, ...late].includes(id)))
      assert.deepEqual(post.apps, { [MONGLE]: 0 }, '이 앱 세대를 싣는다');
  assert.equal((await marksIn(w.guestPort)).length, 1, '표지는 남는다');
});

test('계정 코치의 moveBook은 옆으로 연 손님 저장소에 제 계정 · 판으로 표지를 쓰고 곧 넣는다 — 다른 계정 · 판으로는 쓰지 않는다', async t => {
  const w = linkWorld(t, 802);
  const guest = await w.guestTab({ book: 'b1' });
  const ids = await practise(guest, M_ITEMS.slice(0, 2), w.time);
  const port = memoryPort();
  const account = await w.accountTab({ port });
  await assert.rejects(account.moveBook(moveOf('b1', { account: 'someone-else' })), TypeError);
  await assert.rejects(account.moveBook(moveOf('b1', { revision: 2 })), TypeError);
  const done = await account.moveBook(moveOf('b1'));
  assert.equal(done.ok, true);
  assert.equal(done.existing, false);
  assert.equal(done.mark.book, 'b1');
  assert.equal(done.moved.ok, true);
  assert.ok(await has(port, ids));
  await until(async () => lacks(w.guestPort, ids), '올라간 뒤 손님 사본 지움');
});

test('계정 코치가 이미 더 새 이 앱 세대를 알면 moveBook은 그 아래 세대의 표지를 쓰지 않는다 — 넣기에서 버려질 표지로 손님 기록을 잃지 않는다(GPT 화면 GC2)', async t => {
  const w = linkWorld(t, 819);
  w.route.gen = 1;
  const guest = await w.guestTab({ book: 'b1' });
  const ids = await practise(guest, M_ITEMS.slice(0, 2), w.time);
  const port = memoryPort();
  const account = await w.accountTab({ port, appGen: 1 });
  const refused = await account.moveBook(moveOf('b1', { gen: 0 }));
  assert.deepEqual(refused, { ok: false, code: 'GEN_CHANGED' });
  assert.deepEqual((await guest.books()).marked, [], '표지를 쓰지 않았다');
  assert.ok(await has(w.guestPort, ids), '손님 사본이 그대로다');
  const done = await account.moveBook(moveOf('b1', { gen: 1 }));
  assert.equal(done.ok, true);
  assert.equal(done.moved.ok, true);
  assert.ok(await has(port, ids), '새 세대의 표지로는 넣는다');
});

test('넣은 뒤 서버가 받기 전에 판이 올라 앞 판 계정 저장소가 버려져도, 다음에 연 새 판 계정 코치가 남은 사본을 새 판으로 다시 넣고 그사이 다른 탭이 단 늦은 자손도 함께 올라간다(6-GA8 · 6-GA16)', async t => {
  const w = linkWorld(t, 803);
  const guest = await w.guestTab({ book: 'b1' });
  const levelKey = newKey();
  const level = await w.guestTab({ game: WORLD, key: levelKey });
  const ids = await practise(guest, M_ITEMS.slice(0, 2), w.time);
  await guest.moveBook(moveOf('b1'));
  w.route.hold();
  const port1 = memoryPort();
  const old = await w.accountTab({ port: port1 });
  await old.takeMoved();
  assert.ok(await has(port1, ids));
  // 판이 오른다(동의를 껐다 켬) — 앞 판 저장소의 대기열은 서버가 받지 않는다
  w.route.revision = 2;
  old.dispose();
  w.route.release();
  // 늦은 자손 — 같은 기기의 다른 탭(새 엔진 LEVEL 코치)이 그 책의 답을 겨눈 제외
  const levelHost = await acquireHost({
    key: levelKey,
    params: PARAMS,
    now: w.time.now,
    guest: true,
  });
  await levelHost.trail.refresh();
  w.time.advance();
  const late = level.exclude(ids[1]);
  releaseHost(levelHost);
  await until(async () => has(w.guestPort, [late.id]), '늦은 제외가 손님 저장소에 든다');
  assert.ok(await has(w.guestPort, ids), '서버가 받지 않아 사본이 남았다');
  const port2 = memoryPort();
  await w.accountTab({ port: port2, revision: 2 });
  const all = [...ids, late.id];
  await until(async () => lacks(w.guestPort, all), '새 판으로 넣어 올린 뒤 사본 지움');
  for (const id of all) {
    const event = serverEvent(w, id);
    assert.ok(event, `서버에 올랐다 ${id}`);
    assert.equal(event.revision, 2, '지금 판으로 다시 찍었다');
  }
});

test('결정 뒤에 그 계정이 이 앱을 비운 표지(세대가 낮은 표지)와 결정 뒤 전체 비우기가 있은 표지의 책은 넣지 않고 손님 사본만 지운다. 표지는 남는다(5-GA1 · 5-A1)', async t => {
  for (const [seed, setup] of [
    [805, { serverGen: 1, appGen: 1, revision: 1 }],
    [806, { serverGen: 0, clearedRevision: 2, revision: 2 }],
  ]) {
    const w = linkWorld(t, seed);
    w.route.gen = setup.serverGen;
    w.route.revision = setup.revision;
    const guest = await w.guestTab({ book: 'b1' });
    const ids = await practise(guest, M_ITEMS.slice(0, 2), w.time);
    await guest.moveBook(moveOf('b1', { gen: 0, revision: 1 }));
    const port = memoryPort();
    const account = await w.accountTab({
      port,
      revision: setup.revision,
      ...(setup.appGen === undefined ? {} : { appGen: setup.appGen }),
      ...(setup.clearedRevision === undefined ? {} : { clearedRevision: setup.clearedRevision }),
    });
    await account.takeMoved();
    await idle();
    assert.ok(await lacks(port, ids), `${seed} 넣지 않았다`);
    assert.ok(await lacks(w.guestPort, ids), `${seed} 손님 사본을 지웠다`);
    assert.equal((await marksIn(w.guestPort)).length, 1, `${seed} 표지는 남는다`);
    await sleep(1800); // 올리기 한 바퀴
    for (const id of ids) assert.equal(onServer(w).has(id), false);
    w.close();
  }
});

test('새 기기 — 계정의 이 앱 세대가 1이면 계정 코치는 이 앱 차례를 1까지 맞춘 뒤에 서고, 옮긴 책과 선 뒤에 연 판의 답이 세대 1로 올라가 버려지지 않는다(2-A1 · 5-A3)', async t => {
  const w = linkWorld(t, 807);
  w.route.gen = 1;
  const guest = await w.guestTab({ book: 'b1' });
  const ids = await practise(guest, M_ITEMS.slice(0, 2), w.time);
  await guest.moveBook(moveOf('b1', { gen: 1 }));
  const port = memoryPort();
  const account = await w.accountTab({ port, appGen: 1 });
  const head = (await port.read()).find(row => row.value?.kind === 'apps')?.value;
  assert.deepEqual(head?.turns, { [MONGLE]: 1 }, '선 때 이미 세대 1이다');
  const own = await practise(account, [M_ITEMS[2]], w.time);
  await until(() => [...ids, ...own].every(id => onServer(w).has(id)), '세대 1로 올라간다');
  assert.deepEqual(w.route.refused, [], '버려진 이 앱 사건이 없다');
  await until(async () => lacks(w.guestPort, ids), '손님 사본 지움');
});

test('기기가 몫을 가르지 못한 사건도 세대를 싣는다 — 다른 기기의 표시 없는 코치가 이 앱 판 응답을 빼면, 그 기기는 겨눈 응답을 몰라 그 제외가 이 앱 몫인지 모르지만 서버는 사슬로 알아 세대가 없으면 버렸다(D7 · 올리기 몸의 apps)', async t => {
  const w = linkWorld(t, 808);
  const port = memoryPort();
  const account = await w.accountTab({ port });
  await practise(account, M_ITEMS.slice(0, 2), w.time);
  const set = account.finishSet({ kind: 'short' });
  assert.equal(await set.folded, true);
  const response = account.feedback(set, 'helpful');
  await until(() => onServer(w).has(response.id), '응답이 올라감');
  const other = w.device();
  const far = await other.accountTab({ port: memoryPort(), game: WORLD });
  const dropped = far.excludeResponse(response.id);
  assert.equal(dropped.app, undefined, '표시 없는 코치의 제외');
  await until(() => onServer(w).has(dropped.id), '다른 기기의 제외가 올라감');
  assert.deepEqual(w.route.refused, []);
  const post = w.route.posts.find(each => each.ids.includes(dropped.id));
  assert.deepEqual(post.apps, { [MONGLE]: 0 });
});

test('계정 코치의 이 앱만 비우기 — 서버와 이 기기의 계정 저장소에서 이 앱 몫만 지우고 판은 그대로이며 다른 체험은 남는다. 대기열에서 올라가던 이 앱 사건은 서버가 appRejected로 돌려보내고, 서버 요약 사본의 이 앱 몫도 버린다. 손님 쪽은 그 계정으로 옮긴 낮은 세대 책의 사본만 지우고 새 세대로 정한 책은 남긴다. 다른 기기는 답의 세대로 따라잡는다(D7 · 3-GB12 · 5-A13)', async t => {
  const w = linkWorld(t, 809);
  const guest = await w.guestTab({ book: 'b1' });
  const moved = await practise(guest, M_ITEMS.slice(0, 2), w.time);
  await guest.moveBook(moveOf('b1'));
  const port = memoryPort();
  const account = await w.accountTab({ port });
  const level = await w.accountTab({ port, game: WORLD });
  const ownM = await practise(account, [M_ITEMS[2]], w.time);
  const ownW = await practise(level, W_ITEMS.slice(0, 2), w.time);
  // 다른 기기의 같은 계정
  const other = w.device();
  const otherPort = memoryPort();
  const far = await other.accountTab({ port: otherPort });
  const farM = await practise(far, [M_ITEMS[3]], w.time);
  const before = [...moved, ...ownM, ...ownW, ...farM];
  await until(
    async () => before.every(id => onServer(w).has(id)) && (await lacks(w.guestPort, moved)),
    '모두 올라가고 옮긴 사본을 지움',
  );
  await until(
    async () => (await summaryMongle(port)).length > 0,
    '서버 요약 사본에 이 앱 몫이 든다',
  );
  // 비우기 전에 다른 탭이 정한 책 둘 — 낮은 세대(b3)와 새 세대(b4)
  const g3 = await w.guestTab({ book: 'b3' });
  const b3 = await practise(g3, [M_ITEMS[4]], w.time);
  await g3.moveBook(moveOf('b3'));
  const g4 = await w.guestTab({ book: 'b4' });
  const b4 = await practise(g4, [M_ITEMS[5]], w.time);
  await g4.moveBook(moveOf('b4', { gen: 1 }));
  // 올라가던 이 앱 답
  w.route.hold();
  const queued = await practise(account, [M_ITEMS[6]], w.time);
  await until(
    () => w.route.posts.some(post => queued.every(id => post.ids.includes(id))),
    '올라가는 중',
  );
  // 올리기는 POST 동안 차례를 쥔다 — 서버가 비운 뒤에 그 POST가 끝나야 기기 비우기가 차례를 얻는다(세대가 낮아 서버가 돌려보낸다)
  w.route.onClear = () => w.route.release();
  const done = await account.reset({ scope: 'app' });
  w.route.onClear = null;
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(done.path, 'upload');
  assert.equal(done.gen, 1);
  assert.deepEqual(done.guest, { ok: true, dropped: b3.length });
  assert.deepEqual(w.route.clears, [{ revision: 1, app: MONGLE, gen: 0 }]);
  // 서버와 이 기기 — 이 앱 몫만 지웠다
  const mongleIds = [...moved, ...ownM, ...farM, ...queued];
  for (const id of mongleIds) assert.equal(onServer(w).has(id), false, `서버에서 지웠다 ${id}`);
  for (const id of ownW) assert.ok(onServer(w).has(id), '다른 체험은 남는다');
  assert.ok(await lacks(port, [...moved, ...ownM, ...queued]), '계정 저장소의 이 앱 몫을 지웠다');
  assert.ok(await has(port, ownW));
  assert.equal(w.route.revision, 1, '판은 그대로다');
  for (const row of await rowsOf(port, 'event')) assert.equal(row.value.event.revision, 1);
  assert.deepEqual(await summaryMongle(port), [], '서버 요약 사본의 이 앱 몫을 버렸다');
  // 손님 쪽 — 낮은 세대 책만
  assert.ok(await lacks(w.guestPort, b3), '낮은 세대 책의 사본을 지웠다');
  assert.ok(await has(w.guestPort, b4), '새 세대로 정한 책은 남는다');
  assert.equal((await marksIn(w.guestPort)).length, 3, '표지는 모두 남는다');
  // 올라가던 이 앱 답 — 서버가 세대가 낮아 돌려보냈다
  await until(
    () =>
      w.route.refused.some(r => r.code === 'APP_CLEARED' && queued.every(id => r.ids.includes(id))),
    'appRejected',
  );
  await sleep(200);
  for (const id of queued) assert.equal(onServer(w).has(id), false);
  // 다른 기기 — 이 앱 답을 올리면 서버가 세대로 돌려보내고, 그 답의 세대로 따라잡아 이 앱 몫을 지운다
  const farLate = await practise(far, [M_ITEMS[7]], w.time);
  await until(async () => lacks(otherPort, [...farM, ...farLate]), '다른 기기가 따라잡아 지운다');
  const farHead = (await otherPort.read()).find(row => row.value?.kind === 'apps')?.value;
  assert.deepEqual(farHead?.turns, { [MONGLE]: 1 });
  for (const id of farLate) assert.equal(onServer(w).has(id), false);
  // 비운 뒤 새 세대의 답은 받는다
  const fresh = await practise(account, [M_ITEMS[8]], w.time);
  await until(() => fresh.every(id => onServer(w).has(id)), '새 세대의 답은 올라간다');
});

test('계정의 이 앱만 비우기는 서버 요약 사본의 이 앱 몫을 그 자리에서 버린다 — 비운 뒤 받기가 닿지 않아도 다음 판이 비우기 전 요약으로 고르지 않는다(5-A13)', async t => {
  const w = linkWorld(t, 815);
  const port = memoryPort();
  const account = await w.accountTab({ port });
  const level = await w.accountTab({ port, game: WORLD });
  const ownM = await practise(account, M_ITEMS.slice(0, 2), w.time);
  const ownW = await practise(level, W_ITEMS.slice(0, 2), w.time);
  await until(() => [...ownM, ...ownW].every(id => onServer(w).has(id)), '모두 올라감');
  await until(
    async () => (await summaryMongle(port)).length > 0,
    '서버 요약 사본에 이 앱 몫이 든다',
  );
  // 서버가 비운 뒤로는 받기가 닿지 않는다 — 기기 비우기가 요약 사본을 버리지 않으면 비우기 전 요약이 남는다
  w.route.onClear = () => {
    w.route.getFault = fault(503, 'UNAVAILABLE');
  };
  const done = await account.reset({ scope: 'app' });
  w.route.onClear = null;
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.deepEqual(await summaryMongle(port), [], '받기 전에도 서버 요약 사본의 이 앱 몫이 없다');
  assert.ok(await has(port, ownW), '다른 체험은 남는다');
  w.route.getFault = null;
});

test('서버가 세대 까닭으로 돌려보낸 이 앱 사건(appRejected)은 그 번호만 버려 다시 올리지 않는다 — 같은 저장소의 다른 체험 사건과 그 뒤의 이 앱 답은 그대로 오른다(D7)', async t => {
  const w = linkWorld(t, 817);
  const port = memoryPort();
  const account = await w.accountTab({ port });
  const level = await w.accountTab({ port, game: WORLD });
  w.route.forceRefuse = 'APP_GEN_MISSING';
  const refused = await practise(account, [M_ITEMS[0]], w.time);
  const ownW = await practise(level, [W_ITEMS[0]], w.time);
  await until(
    () => refused.every(id => w.route.refused.some(r => r.ids.includes(id))),
    '서버가 돌려보냄',
  );
  await until(() => ownW.every(id => onServer(w).has(id)), '다른 체험은 오른다');
  w.route.forceRefuse = null;
  const sent = w.route.posts.length;
  const fresh = await practise(account, [M_ITEMS[1]], w.time);
  await until(() => fresh.every(id => onServer(w).has(id)), '뒤의 답은 오른다');
  await sleep(200);
  for (const post of w.route.posts.slice(sent))
    for (const id of refused)
      assert.equal(post.ids.includes(id), false, `돌려보낸 사건을 다시 올리지 않는다 ${id}`);
  for (const id of refused) assert.equal(onServer(w).has(id), false);
});

test('learningSync만 꺼졌던 계정 — 쓰기가 막힌 동안 대기열에 남은 이 앱 답은, 그사이 계정 코치 없이 서버를 비우면 다음에 연 계정 코치가 세대를 따라잡으며 지워 서버로 가지 않는다(3-GB10)', async t => {
  const w = linkWorld(t, 811);
  const port = memoryPort();
  const account = await w.accountTab({ port });
  w.route.writesOff = true;
  const queued = await practise(account, [M_ITEMS[0]], w.time);
  await until(
    () => w.route.posts.some(post => queued.every(id => post.ids.includes(id))),
    '쓰기 막힘',
  );
  account.dispose();
  // D4 「계정에 남은 이 앱 기록 지우기」 — 계정 코치 없이 서버 비우기
  assert.deepEqual(await w.route.trailClearApp({ revision: 1, app: MONGLE, gen: 0 }), { gen: 1 });
  w.route.writesOff = false;
  const sent = w.route.posts.length;
  const again = await w.accountTab({ port, appGen: 1 });
  assert.ok(await lacks(port, queued), '열 때 세대를 따라잡으며 지웠다');
  const fresh = await practise(again, [M_ITEMS[1]], w.time);
  await until(() => fresh.every(id => onServer(w).has(id)), '새 답은 올라간다');
  for (const post of w.route.posts.slice(sent))
    for (const id of queued) assert.equal(post.ids.includes(id), false, '지운 답을 보내지 않는다');
  for (const id of queued) assert.equal(onServer(w).has(id), false);
});

test('계정 비우기의 일부만 된 결과 — 서버 답이 끊기면 known 거짓, 서버 세대가 다르면 APP_GEN과 지금 세대, 서버는 비웠는데 이 기기를 못 지우면 step device와 세대(같은 세대로 마저 하면 끝난다), 손님 저장소를 못 열면 guest.ok 거짓', async t => {
  const w = linkWorld(t, 813);
  const port = memoryPort();
  const account = await w.accountTab({ port });
  const first = await practise(account, [M_ITEMS[0]], w.time);
  await until(() => first.every(id => onServer(w).has(id)), '올라감');
  // 서버 답이 끊겼다
  w.route.clearFault = fault(0, 'NETWORK');
  assert.deepEqual(await account.reset({ scope: 'app' }), {
    ok: false,
    path: 'upload',
    step: 'clear',
    code: 'NETWORK',
    known: false,
  });
  // 다른 곳에서 먼저 비웠다
  w.route.clearFault = fault(409, 'APP_GEN', { gen: 4, retryable: false });
  assert.deepEqual(await account.reset({ scope: 'app' }), {
    ok: false,
    path: 'upload',
    step: 'clear',
    code: 'APP_GEN',
    known: true,
    gen: 4,
  });
  w.route.clearFault = null;
  assert.ok(await has(port, first), '서버가 비우지 않았으면 기기도 그대로다');
  // 서버는 비웠고 이 기기의 저장이 실패한다
  w.route.onClear = () => port.failNext(fault(0, 'QUOTA_EXCEEDED'));
  const half = await account.reset({ scope: 'app' });
  port.heal();
  w.route.onClear = null;
  assert.deepEqual(half, {
    ok: false,
    path: 'upload',
    step: 'device',
    gen: 1,
    code: 'QUOTA_EXCEEDED',
    known: true,
  });
  assert.ok(await has(port, first), '기기는 아직 못 지웠다');
  const rest = await account.reset({ scope: 'app', to: half.gen });
  assert.equal(rest.ok, true, JSON.stringify(rest));
  assert.equal(rest.gen, 1);
  assert.equal(w.route.clears.length, 3, '마저 하기는 서버를 다시 부르지 않는다');
  assert.ok(await lacks(port, first));
  // 손님 저장소를 못 연다
  const second = await practise(account, [M_ITEMS[1]], w.time);
  await until(() => second.every(id => onServer(w).has(id)), '새 세대로 올라감');
  w.main.guestFault = fault(0, 'STORAGE_BLOCKED');
  const partly = await account.reset({ scope: 'app' });
  assert.equal(partly.ok, true);
  assert.equal(partly.gen, 2);
  assert.equal(partly.guest.ok, false, '손님 쪽은 다음에 같은 세대로 지운다');
  assert.ok(await lacks(port, second));
  w.main.guestFault = null;
});

test('계정 코치가 이 앱 차례를 맞추는 사이 닫으면 계정 저장소를 놓고, ready는 DISPOSED로 거절한다(카본 화면 C1)', async t => {
  const w = linkWorld(t, 808);
  w.route.gen = 1;
  const port = memoryPort();
  const swap = port.swap.bind(port);
  let coach = null;
  // 이 앱 비우기(맞추기)의 저장 — 그 사이 코치를 닫는다
  port.swap = options => {
    if (options?.app === MONGLE) coach?.dispose();
    return swap(options);
  };
  const key = `${storeName({ account: ACCOUNT, revision: 1 })}.${w.id}`;
  coach = createCoach({
    gameId: MONGLE,
    appTag: true,
    appGen: 1,
    map: MAP,
    seed: 'link',
    dayOffset: 0,
    scope: w.main.top,
    host: {
      guest: false,
      account: ACCOUNT,
      revision: 1,
      key,
      port,
      transport: w.route,
      now: w.time.now,
    },
  });
  await assert.rejects(coach.ready, { code: 'DISPOSED' });
  await sleep(0);
  assert.equal(w.main.top.__synkAtlasHosts.has(key), false, '계정 저장소 자리가 남지 않는다');
});

test('넣기가 도는 사이 쓴 표지도 계정 코치의 moveBook이 넣은 결과를 돌려준다 — 도는 바퀴가 아니라 걸어 둔 다음 바퀴를 기다린다(카본 화면 C2)', async t => {
  const w = linkWorld(t, 809);
  const first = await w.guestTab({ book: 'b1' });
  const one = await practise(first, M_ITEMS.slice(0, 2), w.time);
  await first.moveBook(moveOf('b1'));
  const second = await w.guestTab({ book: 'b2' });
  const two = await practise(second, [M_ITEMS[2]], w.time);
  w.route.hold();
  const port = memoryPort();
  // 선 뒤 스스로 도는 첫 바퀴가 b1을 계정 저장소에 쓰다 멈춘다
  const append = port.append.bind(port);
  let gate = null;
  let open = null;
  port.append = (values, options) => {
    if (!gate && values.some(value => value.kind === 'event' && one.includes(value.event.id))) {
      gate = new Promise(resolve => {
        open = resolve;
      });
      return gate.then(() => append(values, options));
    }
    return append(values, options);
  };
  const account = await w.accountTab({ port });
  await until(() => gate !== null, '첫 바퀴가 b1을 넣다 멈춘다');
  const moving = account.moveBook(moveOf('b2'));
  await until(
    async () => (await marksIn(w.guestPort)).some(mark => mark.book === 'b2'),
    'b2 표지를 썼다',
  );
  open();
  const done = await moving;
  assert.equal(done.ok, true);
  assert.equal(done.moved.ok, true);
  assert.equal(done.moved.imported, two.length, '표지를 쓴 뒤에 돈 바퀴의 결과다');
  assert.ok(await has(port, [...one, ...two]), 'b2도 이미 계정 저장소에 들었다');
});

test('옮긴 책 넣기가 손님 저장소를 못 열어 실패해도, 다음 받기 알림에서 다시 돌아 넣는다(카본 화면 C2)', async t => {
  const w = linkWorld(t, 810);
  const guest = await w.guestTab({ book: 'b1' });
  const ids = await practise(guest, M_ITEMS.slice(0, 2), w.time);
  await guest.moveBook(moveOf('b1'));
  guest.dispose();
  w.main.guestFault = fault(0, 'STORAGE_BLOCKED');
  const port = memoryPort();
  const account = await w.accountTab({ port });
  await sleep(50); // 선 뒤 스스로 돈 첫 넣기는 손님 저장소를 못 열었다
  assert.ok(await lacks(port, ids), '첫 넣기는 실패했다');
  w.main.guestFault = null;
  // 계정 코치의 새 답이 올라가 받기 알림이 온다 — 그때 다시 돈다
  await practise(account, [M_ITEMS[2]], w.time);
  await until(async () => has(port, ids), '다음 받기 알림에서 넣었다');
});
