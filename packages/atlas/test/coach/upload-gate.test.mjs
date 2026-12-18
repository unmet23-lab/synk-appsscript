// 올리기 문(미리 서울 기록 약속 개정안 5-2 「올리기 문(엔진 전체)」, 8절 「올리기 문」). 올리기(coach/sync.mjs)는 코치의 appTag와 상관없이
// 사건 자체를 본다. 체험 표시가 실린 몫(app 칸이 있는 사건과 그 자손)은 서버가 받기(GET) 답에 받는 문 accepts: ['app-gen']을 알린 뒤에만
// 올리고(계정 잇기 설계 D7 — 개정안 5-2의 옛 문 'app'은 열지 않는다, 5-A6), 그 전에는 대기열에 둔 채 다른 사건만 올린다. 표시 없는 옛 몫(체험
// 표시를 켠 게임의 app 없는 사건과 그 자손)은 accepts 뒤에도 올리지 않는다. 받기 답에서 그 문을 처음 알면 실패가 없었어도 올리기를 다시 깨운다. 보류한 사건은 계정 비우기의 「지금 보낼 수 없는 사건」(unsentHeld)에 들어, 계정 비우기는
// 그 수를 보이고 확인을 받은 뒤 지운다. 서버 쪽 묶음 검사(partitionLinks)는 accepts를 넘기지 않으면 app이 실린 사건(과 그 자손)만 돌려보낸다.
// 가짜 서버는 셋이다. 옛 서버는 받기 답에 accepts가 없고, 모르는 칸이 실린 묶음을 옛 사건 검사처럼 번호 없는 400으로 돌려보낸다(문이 새면 기기가
// 반씩 나눠 가려내다 SIFT_CAP을 넘겨 다른 체험의 올리기까지 쉰다). accepts: [] 서버는 묶음 검사가 app 사건을 EVENT_LINK로 돌려보낸다(문이 새면
// 기기가 그것을 버린다). accepts: ['app-gen'] 서버는 모두 받는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { rng } from '../support/seeds.mjs';
import { subject } from '../support/subject.mjs';
import { bankOf, clock, createCoach, fakeMap, memoryPort, PARAMS, STEP, T0 } from './support.mjs';

const { acquireHost, releaseHost } = await subject('coach/host.mjs');
const { SIFT_CAP, UPLOAD_DELAY_MS } = await subject('coach/sync.mjs');
const { clampedOf } = await subject('record/server.mjs');
const { checkLinks, createEvent, EVENT_TYPES, eventId, partitionLinks } =
  await subject('record/events.mjs');
const { setIdOf } = await subject('coach/set-id.mjs');
const { createServer } = await import('../support/trail-sync.mjs');

const APP = 'mongle-app';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let stores = 0;
const keyOf = tag => `synk-atlas:gate-${process.pid}-${tag}-${(stores += 1)}`;
const indexOfMap = map => ({ edition: 'index-t', lookup: key => map.item(key) });
const fault = (status, code) =>
  Object.assign(new Error(code), { status, code, retryable: status >= 500 });
const idsOf = events => new Set(events.map(event => event.id));
const carriesApp = event => event.app !== undefined;
const onServer = w => new Set(w.server.server.log().map(row => row.event.id));

// trail-sync의 post와 같은 받기(같은 번호는 한 번, 부모와 답 차례 규칙, 접기)에 accepts만 더 넘긴다.
async function take(server, events, since, accepts) {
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
    accepts,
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

// 나르개 — accepts가 null이면 옛 서버, 배열이면 새 서버(받기 답에 알리는 값과 묶음 검사에 넘기는 값이 같다 — 개정안 5-2 「한 곳에서 정한다」).
function routeOf(server) {
  const route = {
    accepts: null,
    posts: [],
    async post(events, since) {
      route.posts.push(events);
      if (route.accepts == null && events.some(carriesApp)) throw fault(400, 'INVALID_EVENTS');
      return take(server, events, since, route.accepts ?? []);
    },
    async get(since) {
      const answer = { summary: await server.summary(since), serverTime: server.now };
      if (route.accepts == null) return answer;
      // 문(app-gen)을 연 서버는 체험 표시 앱마다의 세대를 함께 싣는다(서버 doors()와 같다). gens가 false면 세대를 뺀 답이다(GPT 화면 GC6).
      const gens =
        route.accepts.includes('app-gen') && route.gens !== false
          ? { apps: { [APP]: { gen: 0 } } }
          : {};
      return { ...answer, accepts: [...route.accepts], ...gens };
    },
  };
  return route;
}

function world(seed, accepts) {
  const bank = bankOf(rng(seed), { items: 12 });
  // 문항 열쇠가 「mongle-app.」으로 시작하는 문항 — 표시 없는 코치가 내면 옛 미리 서울 몫이다.
  const legacyItem = Object.freeze({ ...bank[11], itemKey: 'mongle-app.word.0' });
  const items = [...bank.slice(0, 11), legacyItem];
  const map = fakeMap(items);
  const server = createServer({ random: rng(seed + 1), index: indexOfMap(map) });
  const route = routeOf(server);
  route.accepts = accepts;
  return { items, legacyItem, map, server, route, time: clock(), port: memoryPort() };
}

async function openOn(w, key, gameId, extra = {}) {
  const coach = createCoach({
    gameId,
    map: w.map,
    seed: 's',
    dayOffset: 0,
    ...extra,
    host: {
      guest: false,
      account: 'acct-gate',
      revision: 1,
      key,
      port: w.port,
      transport: w.route,
      now: w.time.now,
    },
  });
  await coach.ready;
  return coach;
}

async function practise(w, coach, items) {
  const ids = [];
  for (const item of items) {
    const pid = coach.present(item);
    const answered = coach.answer(pid, { correct: true, assessable: true });
    assert.equal(await answered.stored, true);
    ids.push(pid, answered.eventId);
    w.time.advance(STEP);
  }
  return ids;
}

// 번호들이 모두 포트에 들 때까지 — 제외와 본인 말은 저장 약속을 돌려주지 않는다.
async function inPort(port, ids) {
  for (let i = 0; i < 400; i += 1) {
    const have = new Set(
      (await port.read()).map(row => row.value?.event?.id).filter(id => id != null),
    );
    if (ids.every(id => have.has(id))) return;
    await sleep(5);
  }
  assert.fail(`포트에 들지 않았다: ${ids.join(' · ')}`);
}

// 서버에 들 때까지 기다린다 — 올리기를 부르지 않는다(호스트가 스스로 잡은 올리기만).
async function landed(w, ids, waitMs = 5000) {
  for (let waited = 0; waited <= waitMs; waited += 100) {
    const have = onServer(w);
    if (ids.every(id => have.has(id))) return true;
    await sleep(100);
  }
  return false;
}

// 한 계정 저장소에 세 코치 — 미리 서울(appTag), WORLD(표시 없음), 옛 미리 서울(같은 게임 이름이지만 appTag 없음 — 지금 앱이 쌓은 꼴).
async function scene(w) {
  const key = keyOf('scene');
  const mongle = await openOn(w, key, APP, { appTag: true });
  const other = await openOn(w, key, 'world-mock');
  const old = await openOn(w, key, APP);
  const handle = await acquireHost({ key, params: PARAMS, now: w.time.now, guest: false });
  // 체험 표시가 실린 몫 — 제시와 답, 본인 말, 판 결정과 마침, 판 응답(SIFT_CAP을 넘는 수)
  const answers = await practise(w, mongle, w.items.slice(0, 5));
  const stated = mongle.tell(w.items[0].units[0], 'known');
  const set = mongle.finishSet({ kind: 'short' });
  assert.equal(await set.folded, true);
  const response = mongle.feedback(set, 'helpful');
  // WORLD 코치가 미리 서울의 답을 겨눈 표시 없는 제외 — 부모를 따라 체험 표시 몫이다
  const onTagged = other.exclude(answers[1]);
  // 표시 없는 옛 몫 — 옛 미리 서울 코치의 제시와 답(판 번호의 게임), WORLD가 낸 「mongle-app.」 문항, 옛 답을 겨눈 WORLD의 제외
  const oldIds = await practise(w, old, w.items.slice(5, 7));
  const byKey = await practise(w, other, [w.legacyItem]);
  const onLegacy = other.exclude(oldIds[1]);
  // 다른 체험
  const worldIds = await practise(w, other, w.items.slice(7, 10));
  const worldStated = other.tell(w.items[7].units[0], 'relearn');
  const own = [...answers, stated.id, set.decisionId, set.completionId, response.id];
  const s = {
    handle,
    coaches: [mongle, other, old],
    mongle,
    other,
    answers,
    own: new Set(own),
    tagged: new Set([...own, onTagged.id]),
    legacy: new Set([...oldIds, ...byKey, onLegacy.id]),
    world: new Set([...worldIds, worldStated.id]),
  };
  await inPort(w.port, [...s.tagged, ...s.legacy, ...s.world]);
  return s;
}

function close(s) {
  releaseHost(s.handle);
  for (const coach of s.coaches) coach.dispose();
}

// 체험 표시 몫과 옛 몫이 대기열에 그대로 있고(버리지 않음) 한 번도 보내지 않았으며, 다른 체험 사건은 올라갔고 올리기가 쉬지 않는다.
function assertHeld(w, s, label) {
  const posted = w.route.posts.flat();
  assert.deepEqual(posted.filter(carriesApp), [], `${label}: app이 실린 사건을 보내지 않았다`);
  const sent = idsOf(posted);
  for (const id of [...s.tagged, ...s.legacy])
    assert.equal(sent.has(id), false, `${label}: 보내지 않았다 ${id}`);
  const stored = onServer(w);
  for (const id of s.world) assert.ok(stored.has(id), `${label}: 다른 체험 사건은 올라갔다 ${id}`);
  const status = s.handle.syncStatus();
  assert.equal(status.paused, false, `${label}: 다른 체험의 올리기가 쉬지 않는다`);
  assert.equal(status.skipped, 0, `${label}: 가려낸 사건이 없다`);
  assert.equal(s.handle.unsentLeft(), 0, `${label}: 보낼 수 있는 것은 다 보냈다`);
  assert.equal(s.handle.unsentHeld(), s.tagged.size + s.legacy.size, `${label}: 보류한 수`);
  assert.deepEqual(
    idsOf(s.handle.trail.unsent(Number.POSITIVE_INFINITY)),
    new Set([...s.tagged, ...s.legacy]),
    `${label}: 버리지 않고 대기열에 둔다`,
  );
}

test('accepts를 알리지 않는 서버(옛 서버 · accepts: [] 서버) — 체험 표시 몫(다른 코치가 겨눈 표시 없는 제외 포함)과 옛 몫은 올라가지 않고 대기열에 남으며, 다른 체험 사건은 올라가고 SIFT_CAP을 넘는 몫이 있어도 올리기가 쉬지 않는다', async () => {
  for (const [seed, accepts, label] of [
    [601, null, '옛 서버'],
    [603, [], 'accepts: [] 서버'],
  ]) {
    const w = world(seed, accepts);
    const s = await scene(w);
    assert.ok(s.tagged.size > SIFT_CAP, '체험 표시 몫이 SIFT_CAP보다 많다');
    await s.handle.pull({ force: true });
    await s.handle.upload();
    assertHeld(w, s, label);
    // 한 번 더 불러도 같다
    assert.equal(await s.handle.upload(), null, `${label}: 보낼 것이 없다`);
    assertHeld(w, s, label);
    close(s);
  }
});

test("받기 답에서 accepts: ['app-gen']을 처음 받으면 새 쓰기와 올리기 부름 없이도 미뤄 둔 몫이 올라간다 — 옛 문 'app'은 열지 않고, 받기 전에는 올리기를 불러도 가지 않고, 표시 없는 옛 몫은 그 뒤에도 올라가지 않는다", async () => {
  const w = world(605, []);
  const s = await scene(w);
  await s.handle.pull({ force: true });
  await s.handle.upload();
  await sleep(UPLOAD_DELAY_MS + 300); // 쓰기마다 잡힌 올리기가 모두 지나간 뒤
  assertHeld(w, s, '받기 전');
  // 개정안 5-2의 옛 문만 알리는 서버 — 새 엔진도 이 앱 사건을 올리지 않는다(계정 잇기 설계 5-A6)
  w.route.accepts = ['app'];
  await s.handle.pull({ force: true });
  await s.handle.upload();
  await sleep(UPLOAD_DELAY_MS + 300);
  assertHeld(w, s, "옛 문 'app'");
  // 서버는 받을 수 있게 됐지만 기기는 아직 받기 답을 못 봤다
  w.route.accepts = ['app-gen'];
  const posts = w.route.posts.length;
  assert.equal(await s.handle.upload(), null);
  assert.equal(w.route.posts.length, posts, '받기 전에는 올리기를 불러도 보내지 않는다');
  await s.handle.pull({ force: true });
  assert.ok(await landed(w, [...s.tagged]), '받기 답 하나로 미뤄 둔 몫이 올라갔다');
  const rows = w.server.server.log().filter(row => s.own.has(row.event.id));
  assert.equal(rows.length, s.own.size);
  for (const row of rows) assert.equal(row.event.app, APP, '서버에 app 칸 그대로 든다');
  const sent = idsOf(w.route.posts.flat());
  for (const id of s.legacy) assert.equal(sent.has(id), false, `옛 몫은 보내지 않는다 ${id}`);
  assert.equal(s.handle.unsentLeft(), 0);
  assert.equal(s.handle.unsentHeld(), s.legacy.size, '보류한 수에는 옛 몫만 남는다');
  assert.deepEqual(idsOf(s.handle.trail.unsent(Number.POSITIVE_INFINITY)), s.legacy);
  assert.equal(s.handle.syncStatus().paused, false);
  close(s);
});

test("받기 답이 받는 문 'app-gen'을 알려도 체험 표시 앱마다의 세대(apps)를 싣지 않으면 문을 열지 않고 그 몫을 대기열에 둔다 — 세대가 함께 오면 그 받기 답으로 올라간다(계정 잇기 설계 10절 한계 잣대 3, GPT 화면 GC6)", async () => {
  const w = world(609, ['app-gen']);
  w.route.gens = false;
  const s = await scene(w);
  await s.handle.pull({ force: true });
  await s.handle.upload();
  await sleep(UPLOAD_DELAY_MS + 300);
  assertHeld(w, s, '세대 없는 답');
  w.route.gens = true;
  await s.handle.pull({ force: true });
  assert.ok(await landed(w, [...s.tagged]), '세대가 함께 온 받기 답으로 올라갔다');
  close(s);
});

test('올리기 문은 마지막 받기 답의 값을 따르고, 이미 올라간 체험 표시 사건을 겨눠 다른 코치가 남긴 표시 없는 제외도 기록부 전체에서 부모를 찾아 같은 몫으로 막는다', async () => {
  const w = world(607, ['app-gen']);
  const s = await scene(w);
  await s.handle.pull({ force: true });
  await s.handle.upload();
  assert.ok(await landed(w, [...s.tagged, ...s.world]), 'accepts를 아는 서버에는 몫이 올라간다');
  const parent = s.answers[3];
  assert.ok(s.handle.trail.record.acked(parent), '부모는 이미 올라갔다');
  // 서버가 다시 받지 않는다고 알린다(마지막 받기 답의 값을 따른다)
  w.route.accepts = [];
  await s.handle.pull({ force: true });
  const late = s.other.exclude(parent);
  await inPort(w.port, [late.id]);
  const closed = idsOf(s.handle.trail.unsent(Number.POSITIVE_INFINITY, null, { accepts: [] }));
  const old = idsOf(s.handle.trail.unsent(Number.POSITIVE_INFINITY, null, { accepts: ['app'] }));
  const open = idsOf(
    s.handle.trail.unsent(Number.POSITIVE_INFINITY, null, { accepts: ['app-gen'] }),
  );
  assert.equal(closed.has(late.id), false, '부모가 묶음 밖(이미 올라감)이어도 막는다');
  assert.equal(old.has(late.id), false, "옛 문 'app'은 열지 않는다");
  assert.equal(open.has(late.id), true, "'app-gen'을 받으면 연다");
  await s.handle.upload();
  await sleep(UPLOAD_DELAY_MS + 300);
  assert.equal(idsOf(w.route.posts.flat()).has(late.id), false, '보내지 않았다');
  assert.equal(s.handle.unsentHeld(), s.legacy.size + 1);
  w.route.accepts = ['app-gen'];
  await s.handle.pull({ force: true });
  assert.ok(await landed(w, [late.id]), "'app-gen'을 다시 알자 그 제외도 올라갔다");
  assert.equal(s.handle.unsentHeld(), s.legacy.size);
  close(s);
});

test('계정 비우기 — 보류한 사건은 「지금 보낼 수 없는 사건」(UNSENT_SKIPPED)으로 그 수를 알리고 서버를 비우지 않는다. 그 수를 확인하면 비운다', async () => {
  const w = world(609, null);
  const s = await scene(w);
  await s.handle.pull({ force: true });
  await s.handle.upload();
  const held = s.tagged.size + s.legacy.size;
  assert.equal(s.handle.unsentHeld(), held);
  const calls = [];
  const clear = async () => {
    calls.push('clear');
    return { ok: true, revision: 2 };
  };
  const asked = await s.other.reset({ clear });
  assert.deepEqual(asked, {
    ok: false,
    path: 'upload',
    step: 'upload',
    code: 'UNSENT_SKIPPED',
    known: true,
    skipped: held,
  });
  assert.deepEqual(calls, [], '확인 전에는 서버를 부르지 않는다');
  assert.equal(s.handle.unsentHeld(), held, '보류한 사건은 그대로 대기열에 있다');
  assert.equal((await s.other.reset({ clear, allowSkipped: held - 1 })).code, 'UNSENT_SKIPPED');
  assert.deepEqual(calls, [], '덜 확인했으면 다시 묻는다');
  const done = await s.other.reset({ clear, allowSkipped: held });
  assert.equal(done.ok, true);
  assert.equal(done.revision, 2);
  assert.deepEqual(calls, ['clear'], '확인한 뒤 비운다');
  close(s);
});

// 묶음 검사의 사건들 — 서버에 이미 저장된 다른 체험 제시(stored) 하나와 이번 묶음.
let seq = 0;
function make(type, fields) {
  seq += 1;
  const atMs = T0 + seq * 1000;
  return createEvent(type, fields, { id: eventId(atMs, seq, 'gatechk0'), atMs, revision: 1 });
}
const shown = (setId, itemKey) => ({
  setId,
  itemKey,
  familyKey: `${itemKey}.f`,
  skillId: 'ko.reading.s0',
  difficulty: 1,
  responseFormat: 'single-choice',
  modality: 'reading',
  audioRequired: false,
  confounded: false,
  units: ['ko.word.u0'],
  firstExposure: true,
  editions: {
    params: 'params-1',
    memory: 'memory-1',
    ability: 'ability-1',
    select: 'select-1',
    index: 'index-0',
  },
  expected: { floor: 0.25, memory: 1, skill: 0.6 },
  arm: 'adaptive',
  reason: { code: 'unit.new', slots: {}, evidence: {}, target: null, tier: 0, introduced: [] },
});
const answerTo = presented => ({
  presentationId: presented.id,
  attemptNo: 1,
  verdict: 'correct',
  errorTags: [],
});

function batch() {
  const mongleSet = setIdOf(APP, T0, 'gate01', 1);
  const worldSet = setIdOf('world-mock', T0, 'gate01', 1);
  const stored = make('practice.presented', shown(worldSet, 'w.i0'));
  const tp = make('practice.presented', { ...shown(mongleSet, 'm.i0'), app: APP });
  const ta = make('practice.attempted', { ...answerTo(tp), app: APP });
  const tx = make('record.excluded', { targetId: ta.id }); // 표시 없는 자손
  const ts = make('unit.stated', { unit: 'ko.word.u0', say: 'known', app: APP });
  const wp = make('practice.presented', shown(worldSet, 'w.i1'));
  const wa = make('practice.attempted', answerTo(wp));
  const wx = make('record.excluded', { targetId: wa.id });
  const tw = make('record.excluded', { targetId: wa.id, app: APP }); // 표시가 실린 제외 — 부모는 받는다
  const sa = make('practice.attempted', answerTo(stored)); // 부모가 서버에 이미 있다(find)
  const ws = make('unit.stated', { unit: 'ko.word.u1', say: 'relearn' });
  // 표시 없는 옛 미리 서울 제시 — 기기는 보내지 않지만(올리기 문) 서버 검사는 app 칸만 본다
  const lp = make('practice.presented', shown(mongleSet, 'm.i1'));
  const events = [tp, ta, tx, ts, wp, wa, wx, tw, sa, ws, lp];
  return {
    events,
    find: id => (id === stored.id ? stored : null),
    refused: idsOf([tp, ta, tx, ts, tw]),
    kept: idsOf([wp, wa, wx, sa, ws, lp]),
  };
}

test("묶음 검사(partitionLinks) — accepts를 넘기지 않거나 'app'이 없는 목록이면 app이 실린 사건(과 부모를 잃은 그 자손)만 돌려보내고 나머지는 받는다. accepts에 'app'이 있으면 모두 받는다", () => {
  const b = batch();
  const contexts = [
    {},
    { accepts: [] },
    { accepts: ['other'] },
    { accepts: null },
    { accepts: 'app-gen' },
    { accepts: ['app'] }, // 개정안 5-2의 옛 문 — 계정 잇기 설계 5-A6
  ];
  for (const context of contexts) {
    const { ok, rejected } = partitionLinks(b.events, { find: b.find, ...context });
    const label = JSON.stringify(context);
    assert.deepEqual(new Set(rejected), b.refused, `${label} 돌려보낸 것`);
    assert.deepEqual(idsOf(ok), b.kept, `${label} 받은 것`);
  }
  for (const accepts of [['app-gen'], ['other', 'app-gen'], ['app', 'app-gen']]) {
    const { ok, rejected } = partitionLinks(b.events, { find: b.find, accepts });
    assert.deepEqual(rejected, [], JSON.stringify(accepts));
    assert.deepEqual(
      ok.map(event => event.id),
      b.events.map(event => event.id),
    );
  }
  assert.throws(() => checkLinks(b.events, { find: b.find }), {
    name: 'TypeError',
    message: /부모가 없거나 차례가 맞지 않는다/,
  });
  assert.doesNotThrow(() => checkLinks(b.events, { find: b.find, accepts: ['app-gen'] }));
  const kept = b.events.filter(event => b.kept.has(event.id));
  assert.doesNotThrow(() => checkLinks(kept, { find: b.find }), 'app이 없는 묶음은 그대로 받는다');
});
