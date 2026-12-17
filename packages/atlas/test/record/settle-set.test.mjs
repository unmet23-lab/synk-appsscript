// 기록부 settleSet(미리 서울 기록 약속 개정안 5-1 「한 판에 결정 하나, 한 결정에 마침 하나」) — 판의 결정과 마침을 저장소의 쓰기 트랜잭션
// 안에서 꼬리까지 읽고 맞춘다. 차례나 탭 사이의 자물쇠 없이도 두 연결이 같은 판을 같은 때 맞춰도 하나씩만 남는지, 아직 읽지 않은 꼬리에만 있는
// 것도 다시 쓰지 않는지, 막이(세대 · 이 앱의 차례)에 걸리면 아무것도 쓰지 않는지를 메모리 포트와 IndexedDB 포트(가짜) 둘 다에서 본다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeIndexedDB, installKeyRange } from '../support/fake-idb.mjs';
import { subject } from '../support/subject.mjs';
import { memory, PARAMS } from '../support/trail-sync.mjs';
import { bank, indexOf, rng, T0 } from '../support/trail-world.mjs';

const { openRecord } = await subject('record/log.mjs');
const { memoryPort } = await subject('record/port.mjs');
const { idbPort } = await subject('record/idb.mjs');
const { EVENT_TYPES } = await subject('record/events.mjs');

installKeyRange();

const index = indexOf(bank(rng(7)), 'index-a');
const open = port =>
  openRecord({ port, guest: true, memory, params: PARAMS, index, now: () => T0 });

// 같은 저장소의 두 연결(두 탭) — 메모리 포트는 한 그릇을 함께 쓰고, IndexedDB는 같은 가짜 DB에 연결을 둘 연다.
const PORTS = {
  memory: async () => {
    const port = memoryPort();
    return [port, port];
  },
  indexedDB: async () => {
    const fake = fakeIndexedDB();
    return [await idbPort('t', { indexedDB: fake }), await idbPort('t', { indexedDB: fake })];
  },
};

const PLAIN = { experienceId: 'coach-test.set', setId: 'set1', variant: 'walk' };
const MINE = { experienceId: 'mongle-app.set', setId: 'set1', variant: 'walk', app: 'mongle-app' };

async function setRows(port, setId = 'set1') {
  const events = (await port.read())
    .filter(row => row.value.kind === 'event')
    .map(row => row.value.event);
  return {
    decisions: events.filter(e => e.type === EVENT_TYPES.setDecided && e.setId === setId),
    completions: events.filter(e => e.type === EVENT_TYPES.setCompleted && e.setId === setId),
  };
}

for (const [kind, ports] of Object.entries(PORTS)) {
  test(`${kind} — 결정이 없으면 결정을 쓰고, 마침을 맞추면 그 결정에 단다. 다시 맞추면 아무것도 쓰지 않고 있는 번호로 답한다`, async () => {
    const [port] = await ports();
    const record = await open(port);
    assert.equal(record.tailPlan, true);
    const first = record.settleSet({ ...PLAIN, complete: false });
    assert.equal(first.reserved.completionId, null, '결정만 맞출 때는 마침 번호를 잡지 않는다');
    const decided = await first.done;
    assert.equal(decided.ok, true);
    assert.deepEqual(decided.wrote, [first.reserved.decisionId]);
    assert.equal(decided.decisionId, first.reserved.decisionId);
    assert.equal(decided.completionId, null);

    const second = record.settleSet(PLAIN);
    const completed = await second.done;
    assert.equal(completed.ok, true);
    assert.equal(completed.decisionId, decided.decisionId, '있는 결정을 쓰지 않고 잇는다');
    assert.deepEqual(completed.wrote, [completed.completionId]);
    assert.equal(completed.completionId, second.reserved.completionId);

    const third = await record.settleSet(PLAIN).done;
    assert.deepEqual(third.wrote, [], '마침이 있으면 아무것도 쓰지 않는다');
    assert.equal(third.decisionId, decided.decisionId);
    assert.equal(third.completionId, completed.completionId);

    const { decisions, completions } = await setRows(port);
    assert.equal(decisions.length, 1);
    assert.equal(completions.length, 1);
    assert.equal(completions[0].decisionId, decisions[0].id);
    assert.equal(completions[0].variant, 'walk');
    assert.equal(completions[0].experienceId, PLAIN.experienceId);
  });

  test(`${kind} — 결정도 없는 판의 마침을 맞추면 variant로 결정부터 쓰고 마침을 달아 한 번에 쓴다(부모 없는 마침이 남지 않는다)`, async () => {
    const [port] = await ports();
    const record = await open(port);
    const run = record.settleSet({ ...PLAIN, variant: 'homework' });
    const result = await run.done;
    assert.equal(result.ok, true);
    assert.deepEqual(result.wrote, [run.reserved.decisionId, run.reserved.completionId]);
    const { decisions, completions } = await setRows(port);
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].variant, 'homework');
    assert.equal(completions.length, 1);
    assert.equal(completions[0].decisionId, decisions[0].id);
    assert.equal(completions[0].variant, 'homework');
  });

  test(`${kind} — 다른 연결이 방금 쓴 결정과 마침이 이 기록부가 아직 읽지 않은 꼬리에만 있어도 다시 쓰지 않고 그 번호로 답한다`, async () => {
    const [portA, portB] = await ports();
    const a = await open(portA);
    const b = await open(portB); // a가 쓰기 전에 열었다 — a의 결정과 마침을 읽은 적이 없다
    const wrote = await a.settleSet(PLAIN).done;
    assert.equal(wrote.wrote.length, 2);
    assert.ok(
      !b.heldEvents().some(event => event.setId === 'set1'),
      'b는 아직 a의 결정과 마침을 읽지 않았다',
    );
    const again = await b.settleSet(PLAIN).done;
    assert.equal(again.ok, true);
    assert.deepEqual(again.wrote, [], '꼬리에서 찾았으니 쓰지 않는다');
    assert.equal(again.decisionId, wrote.decisionId);
    assert.equal(again.completionId, wrote.completionId);
    const decidedOnly = await b.settleSet({ ...PLAIN, complete: false }).done;
    assert.equal(decidedOnly.decisionId, wrote.decisionId);
    const { decisions, completions } = await setRows(portA);
    assert.equal(decisions.length, 1);
    assert.equal(completions.length, 1);
  });

  test(`${kind} — 두 연결이 같은 판을 같은 때 맞춰도 자물쇠 없이 결정 하나 · 마침 하나다(늦은 쪽은 먼저 쓴 번호로 답한다)`, async () => {
    const [portA, portB] = await ports();
    const a = await open(portA);
    const b = await open(portB);
    const [one, two] = await Promise.all([a.settleSet(PLAIN).done, b.settleSet(PLAIN).done]);
    assert.equal(one.ok && two.ok, true);
    assert.equal(one.wrote.length + two.wrote.length, 2, '결정과 마침을 한 연결만 썼다');
    assert.equal(one.decisionId, two.decisionId);
    assert.equal(one.completionId, two.completionId);
    const { decisions, completions } = await setRows(portA);
    assert.equal(decisions.length, 1);
    assert.equal(completions.length, 1);
    assert.equal(completions[0].id, one.completionId);
  });

  test(`${kind} — 한 연결이 결정만 쓰는 사이 다른 연결이 마침을 맞추면 그 결정에 마침 하나만 단다`, async () => {
    const [portA, portB] = await ports();
    const a = await open(portA);
    const b = await open(portB);
    const [decided, completed] = await Promise.all([
      a.settleSet({ ...PLAIN, complete: false }).done,
      b.settleSet(PLAIN).done,
    ]);
    assert.equal(decided.ok && completed.ok, true);
    assert.equal(decided.decisionId, completed.decisionId);
    const { decisions, completions } = await setRows(portA);
    assert.equal(decisions.length, 1);
    assert.equal(completions.length, 1);
    assert.equal(completions[0].decisionId, decisions[0].id);
  });

  test(`${kind} — 막이: point의 세대가 저장소와 다르면(전체 비우기) 아무것도 쓰지 않고 STORE_CLEARED, 같으면 쓴다`, async () => {
    const [port] = await ports();
    const record = await open(port);
    await port.swap({ expect: 0, gen: 1, removeAll: true }); // 다른 체험(옛 엔진 포함)이 저장소 전체를 비웠다
    const stale = await record.settleSet({ ...PLAIN, point: { gen: 0, turn: 0 } }).done;
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'STORE_CLEARED');
    assert.deepEqual(stale.wrote, []);
    // 결정도 마침도 쓰지 않았다(엔진 검수 GPT GC4 — 거절을 돌려주며 마침만 쓴 결함을 잡는다)
    assert.deepEqual(await setRows(port), { decisions: [], completions: [] });
    const fresh = await record.settleSet({ ...PLAIN, point: { gen: 1, turn: 0 } }).done;
    assert.equal(fresh.ok, true);
    assert.equal(fresh.wrote.length, 2);
    const { decisions, completions } = await setRows(port);
    assert.equal(decisions.length, 1);
    assert.equal(completions.length, 1);
    assert.equal(completions[0].decisionId, decisions[0].id);
  });

  test(`${kind} — 막이: 이 앱의 차례가 point와 다르면(이 앱 비우기) 아무것도 쓰지 않고 APP_CLEARED, 지금 차례면 쓴다`, async () => {
    const [port] = await ports();
    const record = await open(port);
    await port.swap({ app: 'mongle-app' }); // 다른 탭이 이 앱만 비웠다(차례 0 → 1)
    const stale = await record.settleSet({ ...MINE, point: { gen: 0, turn: 0 } }).done;
    assert.equal(stale.ok, false);
    assert.equal(stale.code, 'APP_CLEARED');
    assert.deepEqual(
      await setRows(port),
      { decisions: [], completions: [] },
      '결정도 마침도 쓰지 않았다(GPT GC4)',
    );
    const fresh = await record.settleSet({ ...MINE, point: { gen: 0, turn: 1 } }).done;
    assert.equal(fresh.ok, true);
    const { decisions, completions } = await setRows(port);
    assert.equal(decisions.length, 1);
    assert.equal(completions.length, 1, '마침은 하나다');
    assert.equal(completions[0].decisionId, decisions[0].id, '마침이 그 판의 결정에 달렸다');
    assert.equal(decisions[0].app, 'mongle-app', '체험 표시를 싣는다');
    assert.equal(completions[0].app, 'mongle-app');
  });

  test(`${kind} — 결정 번호를 넘기면 그 결정을 잡은 세상(세대 · 이 앱의 차례)으로 막이를 건다: 그 뒤 저장소 전체가 비워졌으면 이 기록부가 새 세대를 읽었어도 아무것도 쓰지 않는다(카본 A1)`, async () => {
    const [port, other] = await ports();
    const record = await open(port);
    const first = await record.settleSet({ ...MINE, complete: false }).done;
    assert.equal(first.ok, true);
    await (await open(other)).clear(); // 다른 탭이 저장소 전체를 비웠다(비움 표지를 남긴다)
    await record.refresh(); // 이 기록부가 새 세대를 읽었다
    assert.deepEqual(record.appPoint('mongle-app'), { gen: 1, turn: 0 });
    const late = await record.settleSet({ ...MINE, decisionId: first.decisionId }).done;
    assert.equal(late.ok, false);
    assert.equal(late.code, 'STORE_CLEARED');
    assert.deepEqual(await setRows(port), { decisions: [], completions: [] });
    // 결정 번호 없이(갚을 마침이 아닌 새 판) 맞추면 지금 세대에 쓴다
    assert.equal((await record.settleSet(MINE).done).ok, true);
  });

  test(`${kind} — 포트: 앱 이름이 Object.prototype의 이름이어도(constructor · __proto__) 제 칸의 차례만 읽고 쓴다(카본 B1)`, async () => {
    const [port] = await ports();
    for (const app of ['constructor', '__proto__']) {
      await port.append([{ kind: 'local' }], { apps: { [app]: 0 } }); // 아직 비운 적 없는 앱 — 막이를 지난다
      await port.swap({ app });
      await assert.rejects(
        port.append([{ kind: 'local' }], { apps: { [app]: 0 } }),
        error => error.code === 'APP_CLEARED',
      );
      await port.append([{ kind: 'local' }], { apps: { [app]: 1 } });
    }
    const head = (await port.read()).find(row => row.value.kind === 'apps');
    assert.deepEqual(Object.entries(head.value.turns), [
      ['constructor', 1],
      ['__proto__', 1],
    ]);
  });

  test(`${kind} — 포트: 앱 차례는 안전한 정수만 쓴다 — 다음 차례가 넘치거나(2^53) 정수가 아니면 RangeError로 아무것도 쓰지 않는다(다시 읽으면 0이 되어 비우기 전 자리가 다시 맞았다 — 엔진 검수 GPT GB1)`, async () => {
    const [port] = await ports();
    await port.swap({ app: 'mongle-app', to: Number.MAX_SAFE_INTEGER });
    const before = await port.read();
    await assert.rejects(port.swap({ app: 'mongle-app' }), RangeError);
    await assert.rejects(port.swap({ app: 'other-app', to: 1.5 }), RangeError);
    assert.deepEqual(await port.read(), before, '아무것도 쓰지 않았다');
  });

  test(`${kind} — 포트: 꼬리 계획 안에서 부른 같은 포트의 쓰기는 그 쓰기가 끝난 뒤에 돈다 — 막이 확인과 쓰기 사이에 끼어 비운 세대에 비우기 전 쓰기를 남기지 않는다(엔진 검수 GPT GB2)`, async () => {
    const [port] = await ports();
    let nested = null;
    const keys = await port.append([], {
      expect: 0,
      plan: () => {
        nested = port.swap({ expect: 0, gen: 1, removeAll: true });
        return [{ kind: 'event', event: { id: 'late' } }];
      },
    });
    assert.equal(keys.length, 1, '계획이 고른 것은 막이를 지난 세대(0)에 썼다');
    await nested;
    const rows = await port.read();
    assert.deepEqual(
      rows.filter(row => row.value.kind === 'event'),
      [],
      '뒤에 돈 비우기가 지웠다',
    );
    assert.ok(rows.some(row => row.value.kind === 'gen' && row.value.gen === 1));
  });
}

test('쓰기가 실패하면 { ok: false, STORAGE_ERROR } — 잡아 둔 번호는 쓰지 않은 번호로 남고, 고친 뒤 다시 맞추면 새 번호로 하나씩 쓴다', async () => {
  const port = memoryPort();
  const record = await open(port);
  port.failNext(Object.assign(new Error('디스크 가득'), { name: 'QuotaExceededError' }));
  const failed = record.settleSet(PLAIN);
  const result = await failed.done;
  assert.deepEqual(result, {
    ok: false,
    decisionId: null,
    completionId: null,
    wrote: [],
    code: 'STORAGE_ERROR',
  });
  port.heal();
  // 쓰지 못한 마침을 겨눈 판 응답은 부모가 없으니 쓰지 않는다
  const response = record.add(EVENT_TYPES.feedback, {
    completionId: failed.reserved.completionId,
    decisionId: failed.reserved.decisionId,
    value: 'helpful',
  });
  assert.equal(await response.stored, false);
  const again = await record.settleSet(PLAIN).done;
  assert.equal(again.ok, true);
  assert.notEqual(again.decisionId, failed.reserved.decisionId);
  const { decisions, completions } = await setRows(port);
  assert.equal(decisions.length, 1);
  assert.equal(completions.length, 1);
});

test('갚을 마침(point를 준 맞추기)은 저장에 실패해도 잡은 결정 번호를 남겨 두지 않는다 — 그 번호를 돌려받아 다시 넘기는 길이 없어 거듭 실패하면 다시 쓰지 못할 번호만 쌓였다(다시 검수 GPT GA2)', async () => {
  const port = memoryPort();
  const record = await open(port);
  port.failNext(Object.assign(new Error('디스크 가득'), { name: 'QuotaExceededError' }));
  const owed = record.settleSet({ ...PLAIN, point: { gen: 0, turn: 0 } });
  assert.equal((await owed.done).code, 'STORAGE_ERROR');
  port.heal();
  // 세션의 맞추기처럼 그 번호를 넘겨도 잡아 둔 결정이 없으니 새 번호로 쓴다(세션이 잡은 번호는 그 번호로 쓴다 — 아래 시험)
  const next = await record.settleSet({ ...PLAIN, decisionId: owed.reserved.decisionId }).done;
  assert.equal(next.ok, true);
  assert.notEqual(next.decisionId, owed.reserved.decisionId);
  assert.equal((await setRows(port)).decisions.length, 1);
});

test('세션의 맞추기가 저장에 실패하면 잡은 결정 번호를 남겨 두고, 그 번호를 넘긴 다음 맞추기가 그 번호로 쓴다(엔진 검수 GPT GA5)', async () => {
  const port = memoryPort();
  const record = await open(port);
  port.failNext(Object.assign(new Error('디스크 가득'), { name: 'QuotaExceededError' }));
  const first = record.settleSet({ ...PLAIN, complete: false });
  assert.equal((await first.done).code, 'STORAGE_ERROR');
  port.heal();
  const next = await record.settleSet({ ...PLAIN, decisionId: first.reserved.decisionId }).done;
  assert.equal(next.ok, true);
  assert.equal(next.decisionId, first.reserved.decisionId);
});

test('메모리 포트 — 읽기와 쓰기는 부른 차례대로 돈다. 꼬리 계획 안에서 부른 쓰기가 기다리는 동안 뒤에 부른 비우기와 읽기는 그 쓰기를 앞지르지 않는다(다시 검수 GPT GA1)', async () => {
  const port = memoryPort();
  let inner = null;
  const outer = port.append([], {
    expect: 0,
    plan: () => {
      inner = port.append([{ kind: 'event', event: { id: 'inner' } }]);
      return [];
    },
  });
  // 바깥 쓰기가 돌아온 그 자리에서(기다리지 않고) 읽고 비운다
  const seen = port.read();
  const cleared = port.swap({ expect: 0, gen: 1, removeAll: true });
  await Promise.all([outer, inner, cleared]);
  assert.deepEqual(
    (await seen).filter(row => row.value.kind === 'event').map(row => row.value.event.id),
    ['inner'],
    '읽기는 먼저 부른 안쪽 쓰기 뒤에 돌았다',
  );
  assert.deepEqual(
    (await port.read()).filter(row => row.value.kind === 'event'),
    [],
    '비우기는 먼저 부른 안쪽 쓰기 뒤에 돌아 그것까지 지웠다',
  );
});

test('꼬리 계획을 모르는 포트(tailPlan 없음)의 기록부는 settleSet을 하지 않는다 — STORAGE_UNSUPPORTED 틀림, 아무것도 쓰지 않는다', async () => {
  const port = { ...memoryPort(), tailPlan: false };
  const record = await open(port);
  assert.equal(record.tailPlan, false);
  assert.throws(
    () => record.settleSet(PLAIN),
    error => error instanceof TypeError && error.code === 'STORAGE_UNSUPPORTED',
  );
  assert.equal((await setRows(port)).decisions.length, 0);
});
