// 다른 체험의 손님 기록 옮기기는 이 앱 몫을 옮기지 않는다(미리 서울 기록 약속 개정안 5-2, 8절 「손님 기록 옮기기」). WORLD 같은 다른 체험이
// 손님 기록을 계정으로 옮길 때(coach/move.mjs의 moveGuest가 부르는 기록부 guestUpload) 체험 표시를 켠 게임의 몫(표시가 실린 것, 옛 표시 없는
// 것과 그 자손, 다른 코치가 그 몫을 겨눈 표시 없는 제외)은 고르지 않고 손님 저장소에 남긴다. 다른 체험 기록은 지금처럼 옮긴다. 옮김 표지의
// 읽은 자리(until)는 남긴 몫까지 지나가고, 표지의 번호(ids)에는 그 몫이 들지 않아 그 계정의 비우기(dropMoved)가 남긴 몫을 지우지 않는다.
// 그래서 미리 서울의 손님 비우기(reset({ scope: 'app' }))가 그 몫을 모두 지울 수 있다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { rng } from '../support/seeds.mjs';
import { subject } from '../support/subject.mjs';
import { bankOf, clock, createCoach, fakeMap, memoryPort, PARAMS, STEP } from './support.mjs';

const { acquireHost, installHostMaker, releaseHost } = await subject('coach/host.mjs');
const { storeName } = await subject('record/port.mjs');
const { createServer } = await import('../support/trail-sync.mjs');

const APP = 'mongle-app';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const indexOfMap = map => ({ edition: 'index-t', lookup: key => map.item(key) });
const origin = { origin: 'https://synk.test' };
// 시험마다 자기 창(등록부) — 손님 저장소 이름(synk-atlas:guest)이 시험끼리 겹치지 않게.
function topWindow() {
  const top = { location: origin, addEventListener() {}, removeEventListener() {} };
  top.parent = top;
  installHostMaker(top, { openPort: () => memoryPort() });
  return top;
}

function world(seed) {
  const bank = bankOf(rng(seed), { items: 10 });
  // 문항 열쇠가 「mongle-app.」으로 시작하는 문항 — 표시 없는 코치가 내면 옛 미리 서울 몫이다.
  const legacyItem = Object.freeze({ ...bank[9], itemKey: 'mongle-app.word.0' });
  const items = [...bank.slice(0, 9), legacyItem];
  const map = fakeMap(items);
  const server = createServer({ random: rng(seed + 1), index: indexOfMap(map) });
  const route = {
    async post(events, since) {
      return server.post(events, since);
    },
    async get(since) {
      return { summary: await server.summary(since), serverTime: server.now };
    },
  };
  return {
    items,
    legacyItem,
    map,
    server,
    route,
    time: clock(),
    top: topWindow(),
    guestPort: memoryPort(),
  };
}

async function open(w, gameId, host, extra = {}) {
  const coach = createCoach({
    gameId,
    map: w.map,
    seed: 's',
    dayOffset: 0,
    scope: w.top,
    ...extra,
    host: { now: w.time.now, ...host },
  });
  await coach.ready;
  return coach;
}
const asGuest = w => ({ guest: true, key: storeName({}), port: w.guestPort });

async function practise(w, coach, items, { help = false } = {}) {
  const ids = [];
  for (const item of items) {
    const pid = coach.present(item);
    ids.push(pid);
    if (help) ids.push(coach.help(pid, 'hint').id);
    const answered = coach.answer(pid, { correct: true, assessable: true });
    assert.equal(await answered.stored, true);
    ids.push(answered.eventId);
    w.time.advance(STEP);
  }
  return ids;
}

const rowsOf = async port => (await port.read()).filter(row => row.value?.kind === 'event');
const eventIdsOf = async port => new Set((await rowsOf(port)).map(row => row.value.event.id));
async function inPort(port, ids) {
  for (let i = 0; i < 400; i += 1) {
    const have = await eventIdsOf(port);
    if (ids.every(id => have.has(id))) return;
    await sleep(5);
  }
  assert.fail(`포트에 들지 않았다: ${ids.join(' · ')}`);
}
async function uploaded(w, ids, waitMs = 5000) {
  for (let waited = 0; waited <= waitMs; waited += 100) {
    const have = new Set(w.server.server.log().map(row => row.event.id));
    if (ids.every(id => have.has(id))) return true;
    await sleep(100);
  }
  return false;
}

// 손님 기기 하나에 세 코치 — 미리 서울(appTag), 옛 미리 서울(같은 게임 이름이지만 appTag 없음 — 지금 앱이 쌓은 꼴), WORLD(표시 없음).
// 미리 서울 몫을 겨눈 WORLD의 제외와 「mongle-app.」 문항은 맨 뒤에 써서, 읽은 자리가 남긴 몫까지 지나가는지 보이게 한다.
async function practiseAsGuest(w) {
  const mongle = await open(w, APP, asGuest(w), { appTag: true });
  const old = await open(w, APP, asGuest(w));
  const other = await open(w, 'world-mock', asGuest(w));
  const answers = await practise(w, mongle, w.items.slice(0, 2));
  const stated = mongle.tell(w.items[0].units[0], 'known');
  const set = mongle.finishSet({ kind: 'short' });
  assert.equal(await set.folded, true);
  const response = mongle.feedback(set, 'helpful');
  const oldIds = await practise(w, old, w.items.slice(2, 4), { help: true });
  const worldIds = await practise(w, other, w.items.slice(4, 7));
  const worldStated = other.tell(w.items[4].units[0], 'relearn');
  const worldSelf = other.exclude(worldIds[1]);
  const byKey = await practise(w, other, [w.legacyItem]);
  const onTagged = other.exclude(answers[1]);
  const onLegacy = other.exclude(oldIds[2]);
  const onResponse = other.exclude(response.id);
  const share = new Set([
    ...answers,
    stated.id,
    set.decisionId,
    set.completionId,
    response.id,
    ...oldIds,
    ...byKey,
    onTagged.id,
    onLegacy.id,
    onResponse.id,
  ]);
  const moving = new Set([...worldIds, worldStated.id, worldSelf.id]);
  await inPort(w.guestPort, [...share, ...moving]);
  for (const coach of [mongle, old, other]) coach.dispose();
  return { share, moving };
}

async function accountCoach(w, account) {
  const port = memoryPort();
  const coach = await open(w, 'world-mock', {
    guest: false,
    account,
    revision: 1,
    key: storeName({ account, revision: 1 }),
    port,
    transport: w.route,
  });
  return { coach, port };
}

const shareIn = (ids, share) => [...ids].filter(id => share.has(id));
const lastKeyOf = async (port, share) =>
  Math.max(
    ...(await rowsOf(port)).filter(row => share.has(row.value.event.id)).map(row => row.key),
  );
const movedMark = async port =>
  (await port.read()).find(row => row.value?.kind === 'mark' && row.value.mark === 'moved')
    ?.value ?? null;

test('다른 체험의 손님 기록 옮기기는 미리 서울 몫(표시가 실린 것, 옛 표시 없는 것과 그 자손, 그 몫을 겨눈 다른 코치의 제외)을 고르지 않고 손님 저장소에 남긴다 — 다른 체험 기록은 지금처럼 옮겨 올리고, 읽은 자리(until)는 남긴 몫까지 지나간다', async () => {
  const w = world(701);
  const { share, moving } = await practiseAsGuest(w);
  const { coach: account, port } = await accountCoach(w, 'A');
  const recs = await account.guestRecords({ port: w.guestPort });
  const plan = await recs.plan();
  assert.deepEqual(idsOfEvents(plan.current), moving, '다른 체험 기록만 고른다');
  assert.deepEqual(plan.legacy, []);
  assert.deepEqual(plan.legacyExclusions, []);
  const shareEnd = await lastKeyOf(w.guestPort, share);
  assert.ok(plan.until >= shareEnd, `읽은 자리(${plan.until})가 남긴 몫(${shareEnd})을 지난다`);
  const moved = await recs.move();
  assert.equal(moved.ok, true);
  assert.equal(moved.current, moving.size);
  assert.ok(moved.until >= shareEnd);
  const inAccount = await eventIdsOf(port);
  for (const id of moving) assert.ok(inAccount.has(id), `계정 저장소로 옮겼다 ${id}`);
  assert.deepEqual(shareIn(inAccount, share), [], '계정 저장소에 미리 서울 몫이 없다');
  const mark = await movedMark(w.guestPort);
  assert.ok(mark, '옮김 표지');
  assert.deepEqual(shareIn(mark.ids, share), [], '옮김 표지의 번호에 미리 서울 몫이 없다');
  for (const id of moving) assert.ok(mark.ids.includes(id), `표지에 옮긴 번호 ${id}`);
  assert.ok(mark.until >= shareEnd, '표지의 읽은 자리도 남긴 몫을 지난다');
  const inGuest = await eventIdsOf(w.guestPort);
  for (const id of share) assert.ok(inGuest.has(id), `손님 저장소에 남았다 ${id}`);
  assert.ok(await uploaded(w, [...moving]), '옮긴 다른 체험 기록은 올라간다');
  const onServer = new Set(w.server.server.log().map(row => row.event.id));
  assert.deepEqual(shareIn(onServer, share), [], '미리 서울 몫은 서버로 가지 않았다');
  assert.deepEqual((await recs.plan()).current, [], '다시 골라도 옮길 것이 없다');
  assert.equal((await recs.move()).current, 0);
  recs.close();
  account.dispose();
});

test('그 계정의 비우기(dropMoved)는 옮긴 다른 체험 기록만 손님 저장소에서 지우고 남긴 미리 서울 몫은 지우지 않는다 — 그 몫은 미리 서울의 손님 비우기가 모두 지운다', async () => {
  const w = world(703);
  const { share, moving } = await practiseAsGuest(w);
  const { coach: account } = await accountCoach(w, 'A');
  const recs = await account.guestRecords({ port: w.guestPort });
  assert.equal((await recs.move()).ok, true);
  recs.close();
  assert.ok(await uploaded(w, [...moving]));
  const done = await account.reset({
    guestPort: w.guestPort,
    clear: async () => ({ ok: true, revision: 2 }),
  });
  assert.equal(done.ok, true);
  assert.equal(done.guest.ok, true);
  assert.equal(done.guest.dropped, moving.size, '옮긴 것만 지웠다');
  const inGuest = await eventIdsOf(w.guestPort);
  for (const id of moving) assert.equal(inGuest.has(id), false, `옮긴 기록은 지웠다 ${id}`);
  for (const id of share) assert.ok(inGuest.has(id), `미리 서울 몫은 남았다 ${id}`);
  account.dispose();
  // 남긴 몫은 미리 서울의 손님 비우기가 모두 지운다
  const mongle = await open(w, APP, asGuest(w), { appTag: true });
  const cleared = await mongle.reset({ scope: 'app' });
  assert.equal(cleared.ok, true);
  assert.equal(cleared.dropped, share.size);
  assert.deepEqual([...(await eventIdsOf(w.guestPort))], [], '손님 저장소에 사건이 남지 않는다');
  mongle.dispose();
});

// 옛 엔진이 이 계정으로 옮겨 둔 자리 — 그때는 몫을 가르지 않아 옛 미리 서울 제시와 답도 옮김 표지(ids)에 들었다. 옮긴 사건은 손님 저장소에
// 남는다(그 계정의 비우기 전까지).
async function oldMove(w, account, ids) {
  const handle = await acquireHost(
    { key: storeName({}), guest: true, port: w.guestPort, now: w.time.now, params: PARAMS },
    w.top,
  );
  const until = Math.max(...(await w.guestPort.read()).map(row => row.key));
  await handle.turn('move', () =>
    handle.trail.record.mark({ mark: 'moved', account, revision: 1, until, ids }),
  );
  releaseHost(handle);
}

test('옛 엔진이 이미 옮겨 둔 옛 미리 서울 사건에 뒤에 달린 자식(같은 제시의 다음 답, 다른 코치의 제외)도 부모를 손님 저장소 전체에서 찾아 몫으로 보고 옮기지 않는다 — 옮겨 간 부모를 따라가는 규칙보다 몫이 먼저다', async () => {
  const w = world(705);
  const old = await open(w, APP, asGuest(w));
  const other = await open(w, 'world-mock', asGuest(w));
  const pid = old.present(w.items[0]);
  const first = old.answer(pid, { correct: false, assessable: true });
  assert.equal(await first.stored, true);
  await oldMove(w, 'A', [pid, first.eventId]);
  w.time.advance(STEP);
  const again = old.answer(pid, { correct: true, assessable: true });
  assert.equal(await again.stored, true);
  const onOld = other.exclude(first.eventId);
  const worldIds = await practise(w, other, w.items.slice(4, 6));
  const share = [pid, first.eventId, again.eventId, onOld.id];
  await inPort(w.guestPort, [...share, ...worldIds]);
  old.dispose();
  other.dispose();
  const { coach: account, port } = await accountCoach(w, 'A');
  const recs = await account.guestRecords({ port: w.guestPort });
  const plan = await recs.plan();
  assert.deepEqual(idsOfEvents(plan.current), new Set(worldIds), '다른 체험 기록만 고른다');
  const moved = await recs.move();
  assert.equal(moved.ok, true);
  assert.equal(moved.current, worldIds.length);
  assert.deepEqual(shareIn(await eventIdsOf(port), new Set(share)), [], '계정 저장소에 몫이 없다');
  const inGuest = await eventIdsOf(w.guestPort);
  for (const id of share) assert.ok(inGuest.has(id), `손님 저장소에 남았다 ${id}`);
  recs.close();
  account.dispose();
});

function idsOfEvents(events) {
  return new Set(events.map(event => event.id));
}
