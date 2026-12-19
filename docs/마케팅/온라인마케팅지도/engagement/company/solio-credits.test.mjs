import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';
import { Store, hash } from './store.mjs';
import { SOLIO_CREDITS } from './solio-plans.mjs';
import { createSolioCredits } from './solio-credits.mjs';

const USER = 'aaaa1111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
const AT = Date.parse('2026-12-16T23:59:59.999+09:00'), DAY = 86400000;
const PC = 'ab'.repeat(32), SALT = 'test-salt';
// 기한 뒤에 돌아온 몫의 기한: 돌아온 날로부터 days일째 날이 끝날 때(한국 시각 자정)
const returnedUntil = (at, days) => (Math.floor((at + 9 * 3600000) / DAY) + days + 1) * DAY - 9 * 3600000;
const KINDS = ['solioCredits', 'solioCreditLog', 'solioCreditDue', 'solioGiftPcs', 'solioGiftDays'];

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'synk-solio-credits-'));
  const store = new Store(directory);
  t.after(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const clock = { t: AT };
  const open = (mode, salt = SALT, at = store) => createSolioCredits({ store: at, now: () => clock.t, mode, salt });
  const credits = open('LIVE');
  const wallet = (user = USER) => store.get('solioCredits', user);
  const dump = () => KINDS.map(kind => store.all(kind));
  const give = (id, kind, n, until = AT + DAY, pay = null) => credits.give(USER, { id, kind, n, until, pay });
  const hold = (id, n, options = {}) => credits.hold(USER, { id, what: 'scene', n, ...options });
  const settle = (id, used) => credits.settle(USER, { id, used, why: '완료' });
  return { store, directory, clock, open, credits, wallet, dump, give, hold, settle };
}

function inWallet(title, run) {
  test(title, t => {
    const s = setup(t);
    s.store.transaction(() => run(s));
  });
}

test('크레딧 기준은 하위 항목과 충전 목록까지 바꿀 수 없다', () => {
  assert.deepEqual(SOLIO_CREDITS, {
    won: 100, name: '크레딧', plan: { free: 0, basic: 100, ultra: 600 },
    gift: { n: 30, days: 365, perDay: 300 }, packs: [100, 300, 1000, 3000],
    boughtDays: 365, returnedDays: { plan: 7, gift: 7, bought: 30 }, prices: { scene: 30, review: 50 },
  });
  assert.ok(Object.isFrozen(SOLIO_CREDITS));
  for (const value of Object.values(SOLIO_CREDITS)) assert.ok(Object.isFrozen(value));
});

inWallet('holdLots는 판매 설정과 무관하게 잡은 차례대로 결제와 얼림, 닫힘을 읽고 잡기가 없으면 null이다', ({ credits, give, hold, settle, open, dump }) => {
  const other = open('TEST'), id = 'o:sample';
  assert.equal(credits.holdLots(USER, id), null);
  give('later', 'bought', 100, AT + 2 * DAY, 'second');
  give('first', 'bought', 80, AT + DAY, 'one');
  hold(id, 120, { what: 'order', only: 'bought' });
  const parts = [{ lot: 'first', n: 80, pay: 'one', frozen: false, closed: false },
    { lot: 'later', n: 40, pay: 'second', frozen: false, closed: false }];
  assert.deepEqual(credits.holdLots(USER.toUpperCase(), id), parts);
  assert.equal(credits.holdLots(OTHER, id), null);
  credits.freeze(USER, { pay: 'second', id: 'freeze' });
  credits.closePay(USER, { pay: 'one', id: 'close' });
  const before = dump();
  assert.deepEqual(other.holdLots(USER, id), [{ ...parts[0], closed: true }, { ...parts[1], frozen: true }]);
  assert.deepEqual(dump(), before);
  settle(id, 0);
  assert.equal(other.holdLots(USER, id), null);
});

inWallet('조회는 장부를 쓰지 않고 없어지는 날과 종류와 들어온 차례로 묶음을 고른다', ({ credits, give, hold, wallet, dump, clock }) => {
  assert.deepEqual(credits.view(USER), { left: 0, held: 0, frozen: 0, soon: null, lots: [] });
  assert.equal(wallet(), null);
  give('b', 'bought', 10);
  give('g', 'gift', 20);
  give('p1', 'plan', 30);
  clock.t++;
  give('p2', 'plan', 40);
  // 같은 12월 17일에 없어지면 시각이 이른 충전보다 딸린 것과 가입을 먼저 쓴다. 다음 날 없어지는 딸린 것은 그 뒤다.
  give('first', 'bought', 15, AT + 1000);
  give('next', 'plan', 5, AT + 2 * DAY);
  // [1218d J1] 50개는 1ms 뒤에 없어진다. 마지막 지급 뒤에 시각이 그만큼 흘러, 정리되지 않은 채 날짜가 지난 묶음이 지갑에 남은 채로 조회한다
  give('past', 'gift', 50, clock.t + 1);
  // 12월 18일 0시 정각에 끝나는 충전은 12월 17일이 끝날 때 없어지니 12월 17일 몫이고, 12월 18일 오전 10시에 끝나는 딸린 것보다 먼저 쓴다
  give('midnight', 'bought', 12, AT + DAY + 1);
  give('morning', 'plan', 8, AT + DAY + 1 + 10 * 3600000);
  clock.t++;
  assert.equal(wallet().lots.find(lot => lot.id === 'past')?.left, 50);
  const before = dump(), view = credits.view(USER.toUpperCase());
  assert.equal(view.left, 140);
  // 곧 없어지는 수는 가장 이른 12월 17일에 없어지는 여섯 묶음을 모두 더한다(30 + 40 + 20 + 15 + 10 + 12)
  assert.deepEqual(view.soon, { n: 127, until: AT + 1000 });
  assert.deepEqual(view.lots.map(lot => lot.id), ['p1', 'p2', 'g', 'first', 'b', 'midnight', 'morning', 'next']);
  assert.deepEqual(view.lots[3], { id: 'first', kind: 'bought', left: 15, until: AT + 1000, at: clock.t - 1 });
  assert.deepEqual(hold('work', 145), { ok: false, short: 5 });
  assert.deepEqual(dump(), before);
  assert.deepEqual(hold('work', 130), { ok: true, again: false });
  assert.deepEqual(wallet().holds, [{
    id: 'work', what: 'scene', n: 130, at: clock.t, until: null, mode: 'LIVE',
    parts: [{ lot: 'p1', n: 30 }, { lot: 'p2', n: 40 }, { lot: 'g', n: 20 }, { lot: 'first', n: 15 }, { lot: 'b', n: 10 },
      { lot: 'midnight', n: 12 }, { lot: 'morning', n: 3 }],
  }]);
  assert.equal(credits.view(USER).held, 130);
  assert.equal(credits.view(USER).left, 10);
});

inWallet('같은 일의 다섯 동작을 다시 불러도 처음 결과와 장부를 지킨다', ({ credits, give, hold, settle, store, dump }) => {
  const twice = (fn, expected = {}) => {
    assert.deepEqual(fn(), { ok: true, ...expected, again: false });
    const before = dump();
    assert.deepEqual(fn(), { ok: true, ...expected, again: true });
    assert.deepEqual(dump(), before);
  };
  const id = 'job.A:2_-';
  twice(() => give(id, 'plan', 100, AT + DAY, 'pay.1'));
  twice(() => hold(id, 50, { until: AT + 100 }));
  twice(() => settle(id, 20), { used: 20, back: 30 });
  const done = dump();
  assert.deepEqual(hold(id, 50), { ok: true, again: true });
  assert.deepEqual(settle(id, 0), { ok: true, used: 20, back: 30, again: true });
  assert.deepEqual(dump(), done);
  twice(() => credits.freeze(USER, { pay: 'pay.1', id, why: '바깥 취소' }), { n: 80 });
  twice(() => credits.unfreeze(USER, { pay: 'pay.1', id, why: '확인함' }), { n: 80, less: 0 });
  twice(() => credits.closeLot(USER, { lot: id, id, why: '종료' }), { lost: 80 });
  // 닫을 묶음이 없는 일은 적지 않는다. 아직 넣지 못한 결제의 일은 넣은 뒤 같은 번호로 다시 해야 한다
  const idle = dump();
  for (let i = 0; i < 2; i++) assert.deepEqual(credits.closePay(USER, { pay: 'pay.1', id, why: '환불' }), { ok: true, n: 0, again: false });
  assert.deepEqual(dump(), idle);
  const acts = ['give', 'hold', 'settle', 'freeze', 'unfreeze', 'close'];
  for (const [i, act] of acts.entries()) {
    const row = store.get('solioCreditLog', hash(USER).slice(0, 32) + ':' + id + ':' + act);
    assert.equal(row.v, 1);
    assert.equal(row.user, hash(USER));
    assert.equal(row.id, id);
    assert.equal(row.act, act);
    assert.equal(row.at, AT);
    assert.equal(row.rev, Math.min(i + 1, 6));
  }
  assert.equal(store.all('solioCreditLog').length, 6);
  assert.equal(store.all('solioCreditDue').length, 0);
  assert.equal(credits.give(OTHER, { id, kind: 'gift', n: 1, until: AT + DAY }).again, false);
});

inWallet('50개를 잡고 20개를 쓰면 기한이 이른 묶음부터 쓰고 나머지를 돌려준다', ({ credits, give, hold, settle, dump }) => {
  give('late', 'plan', 50, AT + 2 * DAY);
  give('early', 'bought', 15, AT + 100, 'pay');
  hold('review', 50, { what: 'review' });
  const before = dump();
  assert.throws(() => settle('review', 51), TypeError);
  assert.deepEqual(settle('missing', 1), { ok: false, code: 'NONE' });
  assert.deepEqual(dump(), before);
  assert.deepEqual(settle('review', 20), { ok: true, used: 20, back: 30, again: false });
  assert.deepEqual(credits.lotOf(USER, 'early'), {
    id: 'early', kind: 'bought', mode: 'LIVE', given: 15, left: 0, used: 15, held: 0, until: AT + 100, at: AT,
    pay: 'pay', frozen: 0, closed: 0, from: null,
  });
  assert.equal(credits.lotOf(USER, 'late').used, 5);
  assert.equal(credits.lotOf(USER, 'late').left, 45);
});

for (const [kind, days] of [['plan', 7], ['gift', 7], ['bought', 30]]) {
  inWallet(kind + ' 묶음의 기한을 두 번 넘겨도 돌려받은 수와 결제 번호가 유지된다', ({ credits, give, hold, settle, clock, dump }) => {
    // 가입 크레딧은 결제 번호 없이 들어오고, 돌아온 몫도 번호 없이 이어진다
    let lot = 'start';
    const pay = kind === 'gift' ? null : 'pay-1';
    give(lot, kind, 50, AT + 1, pay);
    for (const id of ['first', 'second']) {
      const left = credits.view(USER).left;
      hold(id, left);
      clock.t = credits.lotOf(USER, lot).until;
      const used = id === 'first' ? 20 : 0;
      assert.deepEqual(settle(id, used), { ok: true, used, back: 30, again: false });
      // 날짜가 지나고 잡은 일이 없는 원래 묶음은 끝내는 거래가 바로 정리한다
      assert.equal(credits.lotOf(USER, lot), null);
      const from = lot;
      lot += '~' + id;
      assert.deepEqual(credits.lotOf(USER, lot), {
        id: lot, kind, mode: 'LIVE', given: 30, left: 30, held: 0, used: 0,
        at: clock.t, until: returnedUntil(clock.t, days), pay, frozen: 0, closed: 0, from,
      });
      assert.equal(credits.expire(USER), 0);
      const before = dump();
      assert.deepEqual(settle(id, 0), { ok: true, used, back: 30, again: true });
      assert.equal(credits.expire(USER), 0);
      assert.deepEqual(dump(), before);
      assert.equal(credits.view(USER).left, 30);
    }
  });
}

inWallet('같은 묶음에서 두 일이 기한을 넘기고 그 사이 남은 수가 만료돼도 실제 사용량만 센다', ({ credits, give, hold, settle, clock, store }) => {
  give('plan', 'plan', 100, AT + 1);
  hold('a', 40);
  hold('b', 30);
  clock.t++;
  assert.equal(credits.view(USER).left, 0);
  settle('a', 10);
  // 첫 끝내기가 날짜가 지난 남은 30개를 함께 정리했다
  assert.equal(credits.expire(USER), 0);
  assert.equal(credits.lotOf(USER, 'plan').held, 30);
  settle('b', 20);
  assert.equal(credits.lotOf(USER, 'plan'), null);
  assert.deepEqual([credits.lotOf(USER, 'plan~a').given, credits.lotOf(USER, 'plan~a').used], [40, 0]);
  assert.equal(credits.view(USER).left, 40);
  const sum = act => store.all('solioCreditLog').filter(row => row.act === act).reduce((n, row) => n + row.n, 0);
  assert.equal(sum('settle'), 30);
  assert.equal(sum('expire'), 70);
});

inWallet('긴 번호가 같은 글자로 시작해도 한 일에서 돌려받은 묶음을 구별한다', ({ credits, give, hold, settle, clock }) => {
  const prefix = 'a'.repeat(79);
  give(prefix + 'b', 'bought', 10, AT + 1, 'pay-b');
  give(prefix + 'c', 'bought', 20, AT + 1, 'pay-c');
  hold('d'.repeat(80), 30);
  clock.t++;
  settle('d'.repeat(80), 0);
  const lots = credits.view(USER).lots;
  assert.equal(lots.length, 2);
  assert.notEqual(lots[0].id, lots[1].id);
  for (const { id, left } of lots) {
    assert.ok(id.length <= 80);
    assert.equal(credits.lotOf(USER, id).given, left);
  }
  // 돌아온 묶음은 원래 묶음의 결제를 물려받아, 결제마다 돌려받은 수가 따로 남는다
  assert.deepEqual(lots.map(({ id }) => credits.lotOf(USER, id)).map(lot => [lot.from, lot.pay, lot.given]).sort(),
    [[prefix + 'b', 'pay-b', 10], [prefix + 'c', 'pay-c', 20]]);
  assert.deepEqual([credits.payInfo(USER, 'pay-b').left, credits.payInfo(USER, 'pay-c').left], [10, 20]);
});

inWallet('닫은 뒤 돌려온 몫은 기한이 지나도 다시 쓸 수 없다', ({ credits, give, hold, settle, wallet, clock, store }) => {
  give('p', 'plan', 60, AT + 1);
  hold('a', 50);
  assert.deepEqual(credits.closeLot(USER, { lot: 'p', id: 'c' }), { ok: true, lost: 10, again: false });
  assert.equal(credits.lotOf(USER, 'p').held, 50);
  clock.t++;
  assert.deepEqual(settle('a', 20), { ok: true, used: 20, back: 0, again: false });
  // 돌아온 묶음이 생기지 않고, 날짜가 지난 닫힌 묶음은 끝내는 거래가 정리한다
  assert.deepEqual(wallet().lots, []);
  assert.deepEqual(store.all('solioCreditLog').find(row => row.act === 'settle').parts, [{ lot: 'p', n: 50, used: 20, back: 0 }]);
  assert.equal(credits.view(USER).left, 0);
});

inWallet('얼린 결제의 묶음은 고르지 않고 돌아오는 몫도 언 채로 돌아가며 풀면 다시 쓴다', ({ credits, give, hold, settle, clock, wallet, dump, store }) => {
  give('b', 'bought', 60, AT + 1, 'pay');
  give('other', 'bought', 10, AT + DAY, 'other');
  hold('h', 50);
  assert.deepEqual(credits.freeze(USER, { pay: 'pay', id: 'f1', why: '바깥 취소' }), { ok: true, n: 10, again: false });
  assert.deepEqual(credits.view(USER), {
    left: 10, held: 50, frozen: 10, soon: { n: 10, until: AT + DAY },
    lots: [{ id: 'other', kind: 'bought', left: 10, until: AT + DAY, at: AT }],
  });
  const frozen = dump();
  assert.deepEqual(hold('more', 11), { ok: false, short: 1 });
  assert.deepEqual(credits.freeze(USER, { pay: 'pay', id: 'f2' }), { ok: true, n: 0, again: false });
  assert.equal(wallet().lots[0].frozen, AT);
  assert.deepEqual(wallet().lots, frozen[0][0].lots);
  clock.t++;
  assert.equal(settle('h', 20).back, 30);
  // 끝내는 거래가 날짜가 지난 원래 묶음의 남은 10개를 함께 정리한다(돌아간 30개와 함께 기한 지남으로 적힌다).
  assert.equal(store.all('solioCreditLog').filter(entry => entry.act === 'expire').reduce((n, entry) => n + entry.n, 0), 40);
  assert.equal(credits.expire(USER), 0);
  assert.deepEqual(wallet().lots.map(({ id, frozen, from, left }) => ({ id, frozen, from, left })), [
    { id: 'other', frozen: 0, from: null, left: 10 },
    { id: 'b~h', frozen: AT, from: 'b', left: 30 },
  ]);
  assert.deepEqual(credits.payInfo(USER, 'pay'), { lots: 1, live: 1, left: 0, stuck: 30, held: 0, frozen: true, until: 0 });
  assert.equal(credits.view(USER).frozen, 30);
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u1', why: '확인함' }), { ok: true, n: 30, less: 0, again: false });
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u1', why: '확인함' }), { ok: true, n: 30, less: 0, again: true });
  assert.deepEqual([credits.view(USER).left, credits.view(USER).frozen], [40, 0]);
  assert.deepEqual(credits.freeze(USER, { pay: 'pay', id: 'f3' }), { ok: true, n: 30, again: false });
  assert.equal(credits.view(USER).left, 10);
});

inWallet('풀기는 사람이 적은 수만큼 날짜가 이른 묶음부터 빼고 나머지를 푼다', ({ credits, give, clock, wallet, dump, store }) => {
  // 기한이 늦은 묶음(b2)을 먼저 넣어도 날짜가 이른 묶음(b1)부터 뺀다
  give('b2', 'bought', 50, AT + 2 * DAY, 'pay');
  give('b1', 'bought', 30, AT + DAY, 'pay');
  give('other', 'bought', 10, AT + DAY, 'other');
  assert.deepEqual(credits.freeze(USER, { pay: 'pay', id: 'f1' }), { ok: true, n: 80, again: false });
  const frozen = dump();
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u1', less: 81 }), { ok: false, code: 'SHORT', short: 1 });
  assert.deepEqual(dump(), frozen);
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u1', why: '바깥에서 일부 씀', less: 40 }), { ok: true, n: 40, less: 40, again: false });
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u1', why: '바깥에서 일부 씀', less: 40 }), { ok: true, n: 40, less: 40, again: true });
  // 풀기 기록에는 날짜가 이른 묶음부터 묶음마다 뺀 수와 풀린 남은 수가 남는다
  const log = store.get('solioCreditLog', hash(USER).slice(0, 32) + ':u1:unfreeze');
  assert.deepEqual([log.n, log.parts, log.why], [40, [{ lot: 'b1', n: 0, less: 30 }, { lot: 'b2', n: 40, less: 10 }], '바깥에서 일부 씀']);
  assert.deepEqual(wallet().lots.map(({ id, left, gone, frozen }) => ({ id, left, gone, frozen })), [
    { id: 'b2', left: 40, gone: 10, frozen: 0 },
    { id: 'b1', left: 0, gone: 30, frozen: 0 },
    { id: 'other', left: 10, gone: 0, frozen: 0 },
  ]);
  assert.equal(credits.view(USER).left, 50);
  assert.equal(credits.lotOf(USER, 'b1').used, 0);
  assert.throws(() => credits.unfreeze(USER, { pay: 'pay', id: 'u2', less: -1 }), TypeError);
  // 얼린 묶음이 하나도 없으면 뺄 수를 보기 전에 「얼린 것 없음」으로 답하고 아무것도 적지 않는다
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u2', less: 1 }), { ok: false, code: 'NOT_FROZEN' });
  clock.t = AT + DAY;
  assert.deepEqual(credits.freeze(USER, { pay: 'pay', id: 'f2' }), { ok: true, n: 40, again: false });
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u3' }), { ok: true, n: 40, less: 0, again: false });
});

inWallet('자리 보기는 날짜가 지난 묶음을 정리하고 새 묶음이 들어갈 자리가 있는지 알린다', ({ credits, give, clock, wallet }) => {
  assert.equal(credits.room(USER), true);
  assert.equal(wallet(), null);
  for (let i = 0; i < 120; i++) give('b' + i, 'bought', 1, AT + DAY + i, 'pay' + i);
  assert.equal(credits.room(USER), false);
  assert.deepEqual(give('over', 'bought', 1, AT + 2 * DAY), { ok: false, code: 'FULL' });
  assert.equal(wallet().lots.length, 120);
  clock.t = AT + DAY + 1;
  assert.equal(credits.room(USER), true);
  assert.equal(wallet().lots.length, 118);
  assert.equal(credits.lotOf(USER, 'b0'), null);
  assert.deepEqual(give('over', 'bought', 1, AT + 2 * DAY), { ok: true, again: false });
});

inWallet('한 결제를 닫으면 남은 수가 없어지고 잡혀 있던 몫도 돌아오지 않으며 다른 결제는 그대로다', ({ credits, open, give, hold, settle }) => {
  give('b', 'bought', 60, AT + DAY, 'pay');
  give('other', 'bought', 10, AT + 2 * DAY, 'other');
  give('g', 'gift', 5, AT + 3 * DAY);
  const test = open('TEST');
  test.give(USER, { id: 'test', kind: 'bought', n: 50, until: AT + DAY, pay: 'pay' });
  hold('h', 20);
  assert.deepEqual(credits.payInfo(USER, 'pay'), { lots: 1, live: 1, left: 40, held: 20, stuck: 0, frozen: false, until: AT + DAY });
  assert.deepEqual(credits.payInfo(USER, 'none'), { lots: 0, live: 0, left: 0, held: 0, stuck: 0, frozen: false, until: 0 });
  assert.deepEqual(credits.closePay(USER, { pay: 'pay', id: 'r1', why: 'refund' }), { ok: true, n: 40, again: false });
  assert.deepEqual(credits.closePay(USER, { pay: 'pay', id: 'r1', why: 'refund' }), { ok: true, n: 40, again: true });
  assert.deepEqual(credits.freeze(USER, { pay: 'pay', id: 'f1' }), { ok: true, n: 0, again: false });
  assert.deepEqual(settle('h', 5), { ok: true, used: 5, back: 0, again: false });
  assert.deepEqual(credits.payInfo(USER, 'pay'), { lots: 1, live: 0, left: 0, held: 0, stuck: 0, frozen: false, until: 0 });
  assert.equal(credits.lotOf(USER, 'b').used, 5);
  assert.equal(credits.view(USER).left, 15);
  assert.equal(test.view(USER).left, 55);
  assert.deepEqual(test.payInfo(USER, 'pay'), { lots: 1, live: 1, left: 50, held: 0, stuck: 0, frozen: false, until: AT + DAY });
});

inWallet('판매 설정을 바꿔도 시험용 묶음은 따로 남고 가입 몫은 함께 쓴다', ({ credits, open, wallet, clock }) => {
  const trial = open('TEST'), none = open(null);
  for (const kind of ['plan', 'bought']) {
    const args = { id: kind, kind, n: 10, until: AT + 1 };
    assert.throws(() => none.give(USER, args), TypeError);
    trial.give(USER, args);
  }
  assert.deepEqual(none.gift(USER, PC), { ok: true, n: 30 });
  assert.equal(wallet().lots[2].mode, 'LIVE');
  assert.equal(trial.view(USER).left, 50);
  assert.equal(credits.view(USER).left, 30);
  assert.equal(none.view(USER).left, 30);
  assert.equal(credits.lotOf(USER, 'bought'), null);
  assert.deepEqual(credits.hold(USER, { id: 'live', what: 'scene', n: 40 }), { ok: false, short: 10 });
  trial.hold(USER, { id: 'test', what: 'scene', n: 10, only: 'bought' });
  assert.equal(credits.view(USER).held, 0);
  assert.equal(open('TEST').view(USER).held, 10);
  clock.t++;
  credits.settle(USER, { id: 'test', used: 0 });
  assert.equal(trial.lotOf(USER, 'bought~test').mode, 'TEST');
  assert.equal(credits.view(USER).left, 30);
  assert.equal(trial.view(USER).left, 40);
  trial.give(USER, { id: 'extra', kind: 'gift', n: 5, until: AT + DAY });
  assert.equal(none.lotOf(USER, 'extra').mode, 'TEST');
  assert.equal(credits.view(USER).left, 35);
});

inWallet('충전한 것만 쓸 때는 다른 종류로 부족분을 채우지 않는다', ({ credits, give, hold, wallet }) => {
  give('p', 'plan', 100);
  give('g', 'gift', 30);
  give('b', 'bought', 50);
  const options = { only: 'bought', what: 'order' };
  assert.deepEqual(hold('order', 51, options), { ok: false, short: 1 });
  assert.equal(credits.view(USER).left, 180);
  hold('order', 50, options);
  assert.deepEqual(wallet().holds[0].parts, [{ lot: 'b', n: 50 }]);
});

inWallet('계정마다 40개까지 잡고 한 일이 끝나면 빈자리에 새로 잡는다', ({ credits, give, hold, settle, dump }) => {
  give('p', 'plan', 100);
  for (let i = 0; i < 40; i++) assert.equal(hold('h' + i, 1).ok, true);
  const before = dump();
  assert.deepEqual(hold('h40', 1), { ok: false, code: 'BUSY' });
  assert.deepEqual(hold('h0', 1), { ok: true, again: true });
  assert.deepEqual(dump(), before);
  settle('h0', 0);
  assert.equal(hold('h40', 1).ok, true);
  assert.equal(credits.view(USER).held, 40);
});

inWallet('기한이 된 잡기만 모든 계정에서 오래된 순으로 찾고 끝내면 빠진다', ({ credits, store, give, hold, settle, clock }) => {
  give('p', 'plan', 100);
  hold('undated', 10);
  hold('h', 10, { until: AT });
  hold('later', 10, { until: AT + 1 });
  credits.give(OTHER, { id: 'p', kind: 'gift', n: 20, until: AT + DAY });
  credits.hold(OTHER, { id: 'h', what: 'order', n: 10, until: AT - 1 });
  assert.ok(store.get('solioCreditDue', AT + ':' + USER + ':h'));
  const older = { user: OTHER, id: 'h', what: 'order' }, latest = { user: USER, id: 'h', what: 'scene' };
  const all = store.all.bind(store);
  store.all = kind => {
    assert.equal(kind, 'solioCreditDue');
    return all(kind);
  };
  assert.deepEqual(credits.overdue(1), [older]);
  assert.deepEqual(credits.overdue(), [older, latest]);
  settle('h', 3);
  assert.equal(store.get('solioCreditDue', AT + ':' + USER + ':h'), null);
  clock.t++;
  assert.deepEqual(credits.overdue(), [older, { ...latest, id: 'later' }]);
  // 계정 번호가 뒤인 USER(aaaa…)가 나중에 잡았어도 기한이 가장 이르면 한도 하나에 그 잡기부터 돌려준다. 기한은 글자가 아니라 숫자로 견주어
  // 자릿수가 적은 900이 1797…보다 앞서고, 기한이 아직 오지 않은 잡기는 빼되 다른 기한 지난 잡기는 빠뜨리지 않는다
  hold('ancient', 10, { until: 900 });
  hold('tomorrow', 10, { until: AT + DAY });
  const ancient = { user: USER, id: 'ancient', what: 'scene' };
  assert.deepEqual(credits.overdue(1), [ancient]);
  assert.deepEqual(credits.overdue(), [ancient, older, { ...latest, id: 'later' }]);
});

inWallet('가입은 PC와 계정마다 한 번이고 소금이 없을 때는 아무것도 남기지 않는다', ({ store, credits, open, wallet, dump, clock }) => {
  const before = dump();
  for (const salt of [null, '', '  ']) assert.deepEqual(open('TEST', salt).gift(USER, PC), { ok: false, code: 'CLOSED' });
  assert.deepEqual(createSolioCredits({ store }).gift(USER, PC), { ok: false, code: 'CLOSED' });
  assert.deepEqual(dump(), before);
  assert.deepEqual(credits.gift(USER.toUpperCase(), PC.toUpperCase()), { ok: true, n: 30 });
  assert.equal(wallet().lots[0].id, 'gift');
  assert.equal(wallet().lots[0].until, AT + 365 * DAY);
  const key = createHmac('sha256', SALT).update(PC).digest('hex');
  assert.deepEqual(store.get('solioGiftPcs', key), { v: 1, user: hash(USER), at: AT });
  assert.equal(store.get('solioGiftPcs', PC), null);
  assert.deepEqual(credits.gift(OTHER, PC), { ok: false, code: 'TAKEN' });
  assert.deepEqual(credits.gift(USER, hash(PC)), { ok: false, code: 'TAKEN' });
  assert.deepEqual(store.get('solioGiftDays', '2026-12-16'), { n: 1 });
  clock.t += 766 * DAY;
  credits.expire(USER);
  assert.equal(credits.lotOf(USER, 'gift'), null);
  assert.deepEqual(credits.gift(USER, hash(PC)), { ok: false, code: 'TAKEN' });
});

inWallet('한국 날짜로 300번째까지 지급하고 301번째는 자정부터 받을 수 있다', ({ store, credits, clock }) => {
  for (let i = 1; i <= 300; i++) {
    const user = String(i).padStart(8, '0') + '-1111-4111-8111-111111111111';
    assert.deepEqual(credits.gift(user, hash(String(i))), { ok: true, n: 30 });
  }
  assert.deepEqual(store.get('solioGiftDays', '2026-12-16'), { n: 300 });
  assert.deepEqual(credits.gift(USER, PC), { ok: false, code: 'LATER' });
  assert.equal(store.get('solioCredits', USER), null);
  clock.t++;
  assert.deepEqual(credits.gift(USER, PC), { ok: true, n: 30 });
  assert.deepEqual(store.get('solioGiftDays', '2026-12-17'), { n: 1 });
});

test('거래가 취소되면 가입과 잡기 기록이 사라지고 끝내기를 취소하면 잡기가 다시 남는다', t => {
  const { store, credits, hold, settle, dump } = setup(t);
  const before = dump();
  const start = () => {
    assert.equal(credits.gift(USER, PC).ok, true);
    assert.equal(hold('h', 20, { until: AT }).ok, true);
  };
  assert.throws(() => store.transaction(() => {
    start();
    throw new Error('거래 취소');
  }), /거래 취소/);
  assert.deepEqual(dump(), before);
  store.transaction(start);
  const held = dump();
  assert.throws(() => store.transaction(() => {
    settle('h', 10);
    throw new Error('끝내기 취소');
  }), /끝내기 취소/);
  assert.deepEqual(dump(), held);
  assert.equal(store.transaction(() => settle('h', 10)).again, false);
});

inWallet('날짜가 지난 묶음은 잡힌 것만 남기고 지우며 지운 번호로 다시 주지 않는다', ({ credits, give, hold, settle, clock, wallet }) => {
  give('a', 'plan', 10, AT + 1);
  give('b', 'plan', 20, AT + 1);
  hold('h', 5);
  clock.t = AT + 1;
  assert.equal(credits.expire(USER), 25);
  assert.deepEqual(wallet().lots.map(lot => lot.id), ['a']);
  assert.equal(credits.expire(USER), 0);
  assert.equal(credits.lotOf(USER, 'b'), null);
  assert.equal(credits.lotOf(USER, 'a').held, 5);
  assert.equal(give('b', 'plan', 20, clock.t + DAY).again, true);
  settle('h', 0);
  credits.expire(USER);
  assert.deepEqual(wallet().lots.map(lot => lot.id), ['a~h']);
});

inWallet('크레딧을 넣을 때 날짜가 지난 묶음부터 정리하고 기록을 남긴다', ({ credits, give, clock, wallet, store }) => {
  give('old', 'bought', 12, AT + 1, 'pay');
  clock.t = AT + 1;
  assert.equal(give('new', 'gift', 3).again, false);
  assert.deepEqual(wallet().lots.map(lot => lot.id), ['new']);
  const losses = store.all('solioCreditLog').filter(entry => entry.act === 'expire');
  assert.deepEqual(losses.map(({ n, parts }) => [n, parts]), [[12, [{ lot: 'old', n: 12 }]]]);
  assert.equal(credits.view(USER).left, 3);
});

inWallet('120개를 넘기면 잡힌 몫을 남기고 빈 묶음 중 가장 오래된 것부터 지운다', ({ credits, give, hold, settle, clock, wallet, dump }) => {
  for (let i = 0; i < 120; i++) {
    give('p' + i, 'plan', 1);
    clock.t++;
  }
  const full = dump();
  assert.deepEqual(give('new', 'gift', 1), { ok: false, code: 'FULL' });
  assert.deepEqual(dump(), full);
  hold('h', 1);
  hold('spent', 2);
  settle('spent', 2);
  assert.equal(give('new', 'gift', 1).again, false);
  assert.equal(wallet().lots.length, 120);
  assert.equal(credits.lotOf(USER, 'p0').held, 1);
  assert.equal(credits.lotOf(USER, 'p1'), null);
  assert.equal(credits.lotOf(USER, 'p2').used, 1);
  assert.equal(give('p1', 'gift', 1).again, true);
});

test('지갑을 건네받은 쪽이 시험과 실제를 견줄 수 있다', t => {
  const { store, open } = setup(t);
  assert.deepEqual(['TEST', 'LIVE', null].map(mode => open(mode).mode), ['TEST', 'LIVE', null]);
  assert.equal(createSolioCredits({ store }).mode, null);
});

inWallet('꼴이 틀리면 중복 처리보다 먼저 거절하고 장부를 그대로 둔다', ({ store, credits, give, hold, settle, dump }) => {
  give('a', 'plan', 1000000);
  hold('h', 1);
  // [1218d J2] 끝내기, 얼리기, 풀기, 결제 닫기, 묶음 닫기를 한 번씩 끝내 기록을 남긴다. 같은 번호로 꼴이 틀린 값이 와도 앞 결과를 돌려주지 않고 거절한다
  give('paid', 'bought', 10, AT + DAY, 'pay');
  give('shut', 'gift', 1);
  hold('done', 1);
  for (const first of [settle('done', 1), credits.freeze(USER, { pay: 'pay', id: 'f' }), credits.unfreeze(USER, { pay: 'pay', id: 'u' }),
    credits.closePay(USER, { pay: 'pay', id: 'cp' }), credits.closeLot(USER, { lot: 'shut', id: 'cl' })]) assert.equal(first.ok, true);
  const before = dump();
  for (const fn of [
    () => createSolioCredits({ store, mode: 'live' }),
    () => createSolioCredits({ store, mode: '' }),
    () => createSolioCredits({ store, salt: 1 }),
    () => createSolioCredits({ store, now: 1 }),
    () => createSolioCredits({ store, now: () => NaN }).view(USER),
    () => createSolioCredits({ store: {} }),
    () => credits.view('user'),
    () => credits.expire([USER]),
    () => give('', 'plan', 1),
    () => give('a~b', 'plan', 1),
    () => give('a', 'unknown', 1),
    () => give('a', 'plan', 1, 1.5),
    () => give('a', 'plan', 1, AT, {}),
    () => hold('h', 1, { what: 'other' }),
    () => hold('h', 1, { only: 'plan' }),
    () => hold('h', 1, { until: '1' }),
    () => hold('x'.repeat(81), 1),
    () => settle('h', -1),
    () => settle('h', 1.1),
    () => settle('h', 2),
    () => credits.freeze(USER, { pay: 'a/b', id: 'x' }),
    () => credits.unfreeze(USER, { pay: 'a', id: 'x/' }),
    () => credits.closePay(USER, { pay: 'a', id: 'c', why: {} }),
    () => credits.closePay(USER, { pay: 'a~b', id: 'c' }),
    () => credits.payInfo(USER, null),
    () => credits.lotOf(USER, null),
    () => credits.closeLot(USER, { lot: 'a', id: 'c', why: {} }),
    () => settle('done', -1),
    () => settle('done', 1.5),
    () => settle('done', 2),
    () => credits.settle(USER, { id: 'done', used: 1, why: {} }),
    () => credits.freeze(USER, { pay: 'a/b', id: 'f' }),
    () => credits.freeze(USER, { pay: 'pay', id: 'f', why: {} }),
    () => credits.unfreeze(USER, { pay: 'a~b', id: 'u' }),
    () => credits.unfreeze(USER, { pay: 'pay', id: 'u', less: -1 }),
    () => credits.unfreeze(USER, { pay: 'pay', id: 'u', less: 0.5 }),
    () => credits.closePay(USER, { pay: 'a~b', id: 'cp' }),
    () => credits.closePay(USER, { pay: 'pay', id: 'cp', why: {} }),
    () => credits.closeLot(USER, { lot: null, id: 'cl' }),
    () => credits.closeLot(USER, { lot: 'shut', id: 'cl', why: {} }),
    () => credits.gift(USER, 'z'.repeat(64)),
    () => credits.gift(USER, PC.slice(1)),
  ]) assert.throws(fn, TypeError);
  for (const n of [0, -1, 1.1, 1000001, Infinity, NaN, '1', null]) {
    assert.throws(() => give('a', 'plan', n), TypeError);
    assert.throws(() => hold('h', n), TypeError);
    assert.throws(() => credits.overdue(n), TypeError);
  }
  assert.deepEqual(dump(), before);
});

inWallet('고정한 씨앗으로 2,000번 섞어 매번 묶음별 수량과 모든 잡기의 합을 대조한다', ({ credits, give, hold, settle, wallet, clock, store }) => {
  let seed = 0x5a17c0de;
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * n);
  };
  const pick = list => list[random(list.length)];
  const used = new Map(), expired = new Map(), untils = new Map();
  const add = (map, id, n) => map.set(id, (map.get(id) || 0) + n);
  const total = (rows, f) => rows.reduce((n, row) => n + f(row), 0);
  const logOf = (id, act) => store.get('solioCreditLog', hash(USER).slice(0, 32) + ':' + id + ':' + act);
  // 닫힌 묶음에 돌아가지 못한 몫(shut)과 풀 때 뺀 수(cut)도 기록과 따로 호출 인수에서 센다
  let shut = 0, cut = 0;

  // 끝내기 기록과 별도로 잡았던 차례와 호출 인수에서 사용량을 센다.
  // 돌려줄 몫도 따로 셈한다. 닫힌 묶음 몫만 사라지고, 나머지는 쓸 수 있는 자리(언 묶음 몫은 언 자리)로 돌아와야 한다
  function finish(before, entry) {
    const asked = random(entry.n + 1);
    const was = credits.view(USER), result = settle(entry.id, asked), now = credits.view(USER);
    assert.equal(result.used, asked);
    let rest = asked, live = 0, cold = 0;
    const parts = [];
    for (const part of entry.parts) {
      const lot = before.lots.find(row => row.id === part.lot);
      const spent = Math.min(rest, part.n), back = lot.closed ? 0 : part.n - spent;
      add(used, part.lot, spent);
      rest -= spent;
      if (!lot.closed && clock.t >= lot.until) add(expired, part.lot, back);
      if (lot.closed) shut += part.n - spent;
      else if (lot.frozen) cold += back;
      else live += back;
      parts.push({ lot: part.lot, n: part.n, used: spent, back });
    }
    assert.equal(result.back, live + cold);
    assert.deepEqual([now.left - was.left, now.frozen - was.frozen], [live, cold]);
    // 끝내기 기록도 호출 인수에서 센 사용량과 묶음마다 쓴 수, 돌려준 몫을 그대로 적는다
    const log = logOf(entry.id, 'settle');
    assert.deepEqual([log.n, log.parts.map(part => ({ lot: part.lot, n: part.n, used: part.used, back: part.back }))], [asked, parts]);
  }

  function verify() {
    const row = wallet(), held = new Map();
    // 새로 넣은 묶음은 240개를, 그 가운데 결제 번호가 없는 묶음은 120개를 넘지 않는다. 그 밖에 자리를 넘는 것은 기한 뒤에 돌아온 몫(from)뿐이다(설계 6-3).
    const fresh = row.lots.filter(lot => !lot.from);
    assert.ok(fresh.length <= 240 && fresh.filter(lot => !lot.pay).length <= 120 && row.holds.length <= 40);
    assert.equal(new Set(row.lots.map(lot => lot.id)).size, row.lots.length);
    for (const entry of row.holds) {
      let n = 0;
      for (const part of entry.parts) {
        assert.ok(part.n > 0 && row.lots.some(lot => lot.id === part.lot));
        add(held, part.lot, part.n);
        n += part.n;
      }
      assert.equal(n, entry.n);
    }
    for (const { id, given, left, gone } of row.lots) {
      const spent = used.get(id) || 0, busy = held.get(id) || 0, lost = expired.get(id) || 0;
      for (const n of [given, left, gone, spent, busy, lost]) assert.ok(Number.isSafeInteger(n) && n >= 0);
      assert.equal(given, left + spent + busy + gone + lost, id);
    }
    // 묶음 하나의 기한은 한 번 정해지면 바뀌지 않는다(같은 날 돌아온 몫은 기한이 같을 때만 합친다)
    for (const { id, until } of row.lots) {
      if (untils.has(id)) assert.equal(until, untils.get(id), id);
      else untils.set(id, until);
    }
    // 지갑 전체로도 수가 보존된다: 준 수 = 쓴 수 + 없어진 수 + 지금 남은 수 + 지금 잡힌 수.
    // 기한 뒤 돌아온 몫을 새 묶음으로 옮긴 만료 줄(to)은 없어진 것이 아니다. 쓴 수와 닫힌 묶음에 돌아가지 못한 몫, 풀 때 뺀 수는
    // 기록 대신 호출 인수에서 센 값으로 더해, 기록이 틀려도 다른 항에서 메워져 맞아 보이는 일이 없게 한다
    const log = store.all('solioCreditLog'), of = act => log.filter(row => row.act === act);
    assert.equal(total(of('unfreeze'), row => total(row.parts, part => part.less)), cut);
    const lost = total(of('expire'), row => (row.parts.some(part => part.to) ? 0 : row.n))
      + total(of('close'), row => row.n) + total(of('close-pay'), row => row.n) + shut + cut;
    assert.equal(total(of('give'), row => row.n),
      total([...used.values()], n => n) + lost + total(row.lots, lot => lot.left) + total(row.holds, entry => entry.n));
    const sample = pick(row.lots);
    if (sample) assert.equal(credits.lotOf(USER, sample.id).used, used.get(sample.id) || 0);
    assert.equal(credits.view(USER).held, row.holds.reduce((n, entry) => n + entry.n, 0));
    return row;
  }

  // 넣기 한 번. 종류, 수, 기한(지금부터 longest 안)을 차례로 뽑아 넣고 자리를 대조한다. 자리가 차 넣지 못한 횟수를 결제 번호 유무로 센다
  const full = { free: 0, paid: 0 };
  function grantOne(id, pay, longest) {
    const kind = pick(['plan', 'gift', 'bought']), n = random(90) + 1, until = clock.t + random(longest), paid = kind === 'gift' ? null : pay;
    const result = give(id, kind, n, until, paid);
    // 넣었으면 자리를 넘지 않고, 넣지 못했으면 정리한 뒤에도 자리가 차 있었다. 결제 번호가 붙은 묶음의 자리는 240개다
    const cap = kind === 'gift' ? 120 : 240;
    if (result.ok) {
      assert.ok(wallet().lots.length <= cap);
      // 넣은 묶음과 지급 기록은 요청한 수, 기한, 결제 번호 그대로다
      const made = wallet().lots.find(item => item.id === id), log = logOf(id, 'give');
      assert.deepEqual([made.kind, made.given, made.left, made.until, made.pay], [kind, n, n, until, paid]);
      assert.deepEqual([log.n, log.parts], [n, [{ lot: id, n, kind, mode: 'LIVE', pay: paid }]]);
    } else {
      assert.ok(result.code === 'FULL' && wallet().lots.length >= cap);
      full[paid ? 'paid' : 'free']++;
    }
  }

  give('start', 'plan', 100);
  let row = verify();
  for (let i = 0; i < 2000; i++) {
    clock.t += random(8 * 3600000);
    const id = 'job' + i, lot = pick(row.lots), action = random(100), pay = 'pay' + random(5);
    // 얼리기와 풀기 가운데 무엇인지는 미리 뽑는다(아래 갈래에서 뽑던 것을 앞당겨, 뽑는 차례는 그대로다).
    // 풀기는 그 결제에 언 묶음이 없으면 아무것도 적지 않아 날짜가 지난 묶음도 정리하지 않는다
    const thaw = !!lot && action >= 44 && action < 74 && !(action < 65 && row.holds.length) && !random(2);
    const idle = thaw && !row.lots.some(item => item.pay === pay && item.frozen && !item.closed);
    // 잡기와 할 일 없는 풀기 말고는 모두(끝내기 포함) 날짜가 지난 묶음의 남은 수부터 없앤다
    if (action < 19 || !lot || (action >= 44 && !idle)) {
      for (const item of row.lots) if (clock.t >= item.until) add(expired, item.id, item.left);
    }
    if (action < 19 || !lot) {
      grantOne(id, pay, 5 * DAY);
    } else if (action < 44) {
      const n = 1 + random(70), what = pick(['scene', 'review', 'order']), until = clock.t + DAY, only = random(5) ? null : 'bought';
      // 잡기의 답은 열린 잡기 수와 지금 쓸 수 있는 묶음(날짜가 남고 얼지도 닫히지도 않은 것, 충전한 것만 쓸 때는 충전)만으로 정해진다
      const free = total(row.lots.filter(item => !item.frozen && !item.closed && clock.t < item.until && (!only || item.kind === only)), item => item.left);
      const want = row.holds.length >= 40 ? { ok: false, code: 'BUSY' } : n > free ? { ok: false, short: n - free } : { ok: true, again: false };
      assert.deepEqual(hold(id, n, { what, until, only }), want);
      // 잡은 일은 요청한 수와 용도, 기한 그대로 열리고 잡지 못한 일은 남지 않는다
      const entry = wallet().holds.find(item => item.id === id);
      if (want.ok) assert.deepEqual([entry.n, entry.what, entry.until, entry.mode, total(entry.parts, part => part.n)], [n, what, until, 'LIVE', n]);
      else assert.equal(entry, undefined);
    } else if (action < 65 && row.holds.length) {
      finish(row, pick(row.holds));
    } else if (action < 74) {
      // 풀 때는 사람이 적은 수만큼 빼기도 한다. 그 결제의 얼린 남은 수보다 하나 많은 수까지 고르고, 뺄 수가 더 많으면 아무것도 바꾸지 않는다
      if (!thaw) credits.freeze(USER, { pay, id });
      else {
        const frozenLots = row.lots.filter(item => item.pay === pay && item.frozen && !item.closed);
        const stuck = total(frozenLots.filter(item => clock.t < item.until), item => item.left);
        const less = random(stuck + 2);
        // 날짜가 지나 정리하면 지워질 묶음뿐이면 풀 것이 없고, 뺄 수가 얼린 남은 수보다 많으면 모자란 수를 알린다.
        // 풀면 얼린 남은 수에서 뺀 수를 덜고 나머지를 푼다. 기록에도 풀린 수와 뺀 수를 따로 적는다
        const held = new Set(row.holds.flatMap(entry => entry.parts.map(part => part.lot)));
        const want = !frozenLots.some(item => clock.t < item.until || held.has(item.id)) ? { ok: false, code: 'NOT_FROZEN' }
          : less > stuck ? { ok: false, code: 'SHORT', short: less - stuck } : { ok: true, n: stuck - less, less, again: false };
        assert.deepEqual(credits.unfreeze(USER, { pay, id, less }), want);
        if (want.ok) {
          cut += less;
          const log = logOf(id, 'unfreeze');
          assert.deepEqual([log.n, total(log.parts, part => part.n), total(log.parts, part => part.less)], [stuck - less, stuck - less, less]);
        }
      }
    } else if (action < 78) {
      credits.closePay(USER, { pay, id });
    } else if (action < 84) {
      credits.closeLot(USER, { lot: lot.id, id });
    } else {
      credits.expire(USER);
    }
    row = verify();
  }
  // [1218d J3] 위의 섞기는 걸음마다 시각이 평균 네 시간씩 흘러 살아 있는 묶음이 수십 개에 머물고, 자리 끝(FULL)에 닿지 않는다.
  // 같은 씨앗을 이어 쓰며 시각을 1분 안쪽으로만 옮기고 30일 안쪽까지 남는 묶음을 넣는 구간을 덧붙여, 결제 번호 없는 묶음의 120개와
  // 결제 번호가 붙은 묶음의 240개 자리 끝까지 채운다. 끝에 닿은 뒤에도 몇 번 더 넣어 FULL을 거듭 보고, 걸음마다 대조한다
  const mixed = { ...full };
  for (let i = 0; i < 600 && full.paid - mixed.paid < 5; i++) {
    clock.t += random(60000);
    for (const item of row.lots) if (clock.t >= item.until) add(expired, item.id, item.left);
    grantOne('fill' + i, 'pay' + random(5), 30 * DAY);
    row = verify();
  }
  assert.ok(full.free > mixed.free && full.paid > mixed.paid, JSON.stringify({ mixed, full }));
  // 남은 잡기를 끝낼 때도 끝내기가 날짜가 지난 묶음의 남은 수부터 없앤다(마지막 걸음이 잡기였으면 그 뒤에 지난 묶음이 남아 있다)
  while (row.holds.length) {
    for (const item of row.lots) if (clock.t >= item.until) add(expired, item.id, item.left);
    finish(row, row.holds[0]);
    row = verify();
  }
  assert.equal(credits.view(USER).held, 0);
  assert.equal(store.all('solioCreditDue').length, 0);
  assert.ok(used.size > 100 && expired.size > 100);
  // 닫힌 묶음으로 돌아가지 못한 몫과 풀 때 뺀 수도 섞는 동안 실제로 생긴다
  assert.ok(shut > 0 && cut > 0, JSON.stringify({ shut, cut }));
});

inWallet('지갑이 가득 차면 돌려줄 때 날짜가 지난 묶음부터 정리하고 돌아온 몫도 원래 결제로 닫는다', ({ credits, give, hold, settle, clock, wallet, store }) => {
  give('root', 'bought', 80, AT + 1, 'pay');
  hold('h', 50);
  for (let i = 0; i < 119; i++) give('other' + i, 'plan', 1);
  clock.t++;
  assert.equal(settle('h', 10).back, 40);
  assert.equal(wallet().lots.length, 120);
  assert.equal(credits.lotOf(USER, 'root'), null);
  assert.equal(credits.lotOf(USER, 'root~h').left, 40);
  const losses = store.all('solioCreditLog').filter(entry => entry.act === 'expire');
  assert.equal(losses.reduce((n, entry) => n + entry.n, 0), 70);
  assert.deepEqual(credits.payInfo(USER, 'pay'), { lots: 1, live: 1, left: 40, held: 0, stuck: 0, frozen: false, until: returnedUntil(clock.t, 30) });
  assert.deepEqual(credits.closePay(USER, { pay: 'pay', id: 'refund' }), { ok: true, n: 40, again: false });
  assert.equal(credits.lotOf(USER, 'root~h').left, 0);
});

inWallet('한 묶음을 나눠 잡은 일들이 기한 뒤에 돌아오면 같은 날 돌아온 묶음 하나로 모으고, 넘친 동안에는 새로 넣지 않는다', ({ credits, give, hold, settle, clock, wallet, dump }) => {
  give('p', 'plan', 60, AT + 1);
  hold('first', 30, { until: AT + 1 });
  hold('second', 30);
  for (let i = 0; i < 119; i++) give('other' + i, 'gift', 1);
  clock.t++;
  assert.deepEqual(settle('first', 0), { ok: true, used: 0, back: 30, again: false });
  // 원래 묶음은 아직 두 번째 일이 잡고 있어 지울 수 없다. 자리가 넘쳐도 돌려주기는 끝난다.
  assert.equal(wallet().lots.length, 121);
  // 121개로 넘친 동안에는 충전 자리가 없고 결제 번호 없는 지급도 기다리며, 지갑은 바뀌지 않는다
  const over = dump();
  assert.equal(credits.room(USER), false);
  assert.deepEqual(give('late', 'plan', 1), { ok: false, code: 'FULL' });
  assert.deepEqual(dump(), over);
  assert.deepEqual(settle('second', 0), { ok: true, used: 0, back: 30, again: false });
  assert.deepEqual(credits.overdue(), []);
  assert.equal(credits.lotOf(USER, 'p~first').left, 60);
  assert.equal(credits.lotOf(USER, 'p~first').used, 0);
  assert.equal(credits.lotOf(USER, 'p~second'), null);
  assert.equal(wallet().lots.length, 120);
  assert.equal(credits.view(USER).left, 60 + 119);
  assert.equal(credits.room(USER), false);
  assert.deepEqual(give('late', 'plan', 1), { ok: false, code: 'FULL' });
});

inWallet('돌아온 묶음이 상한을 크게 넘겨 쌓여 있어도 돌려주기는 예외 없이 끝나고 새 지급만 기다린다', ({ credits, give, hold, settle, clock, wallet, store }) => {
  give('src', 'bought', 40, AT + 1, 'src');
  for (let i = 0; i < 40; i++) assert.equal(hold('h' + i, 1).ok, true);
  for (let i = 0; i < 119; i++) give('o' + i, 'bought', 1, AT + 400 * DAY, 'o' + i);
  // [1218d J4] 결제가 서로 달라 하나로 모으지 못한 채 다른 날 돌아온 묶음이 125개 쌓여, 돌려주기 전부터 결제 번호가 붙은 묶음의 자리(240개)도 넘친 지갑
  const row = wallet();
  for (let i = 0; i < 125; i++) {
    row.lots.push({ id: 'back' + i, kind: 'bought', mode: 'LIVE', given: 1, left: 1, until: AT + (i + 2) * DAY, at: AT, pay: 'b' + i, frozen: 0, closed: 0, gone: 0, from: 'x' + i });
  }
  store.put('solioCredits', USER, row);
  assert.equal(wallet().lots.length, 245);
  clock.t = AT + 1;
  for (let i = 0; i < 40; i++) assert.deepEqual(settle('h' + i, 0), { ok: true, used: 0, back: 1, again: false });
  assert.equal(credits.lotOf(USER, 'src~h0').left, 40);
  assert.equal(credits.lotOf(USER, 'src'), null);
  assert.equal(credits.view(USER).held, 0);
  assert.equal(wallet().lots.length, 245);
  assert.equal(credits.room(USER), false);
  // 결제 번호가 없는 지급도, 결제 번호가 붙은 충전과 구독 지급도 자리가 날 때까지 기다린다
  assert.deepEqual(give('late', 'plan', 1), { ok: false, code: 'FULL' });
  assert.deepEqual(give('late-bought', 'bought', 1, AT + DAY, 'late-pay'), { ok: false, code: 'FULL' });
  assert.deepEqual(give('late-plan', 'plan', 1, AT + DAY, 'late-sub'), { ok: false, code: 'FULL' });
  assert.equal(wallet().lots.length, 245);
});

inWallet('넘친 지갑에 넣지 못할 때도 자리 비우기가 지운 빈 묶음은 저장한다', ({ give, wallet, store }) => {
  for (let i = 0; i < 120; i++) give('o' + i, 'bought', 1, AT + 400 * DAY, 'o' + i);
  // 다 쓴 빈 묶음 둘과 남은 수가 있는 돌아온 묶음 다섯을 더해 127개로 넘친 지갑
  const row = wallet();
  for (let i = 0; i < 2; i++) {
    row.lots.push({ id: 'empty' + i, kind: 'bought', mode: 'LIVE', given: 1, left: 0, until: AT + 400 * DAY, at: AT - 1, pay: 'e' + i, frozen: 0, closed: 0, gone: 0, from: null });
  }
  for (let i = 0; i < 5; i++) {
    row.lots.push({ id: 'back' + i, kind: 'bought', mode: 'LIVE', given: 1, left: 1, until: AT + (i + 2) * DAY, at: AT, pay: 'b' + i, frozen: 0, closed: 0, gone: 0, from: 'x' + i });
  }
  store.put('solioCredits', USER, row);
  const rev = wallet().rev;
  // 빈 묶음 둘을 지워도 125개라 결제 번호 없는 지급은 넣지 못하지만, 지운 것은 저장한다(tidy, room과 같다)
  assert.deepEqual(give('late', 'plan', 1), { ok: false, code: 'FULL' });
  assert.equal(wallet().lots.length, 125);
  assert.deepEqual(wallet().lots.filter(lot => lot.id.startsWith('empty')), []);
  assert.equal(wallet().rev, rev + 1);
});

inWallet('시험에서 잡은 번호로는 실제에서 잡거나 쓰지 못하고, 돌려주기만 원래 묶음으로 간다', ({ credits, open, clock }) => {
  const trial = open('TEST');
  trial.give(USER, { id: 'bought', kind: 'bought', n: 30, until: AT + DAY, pay: 'pay' });
  assert.deepEqual(trial.hold(USER, { id: 'h', what: 'scene', n: 30 }), { ok: true, again: false });
  assert.deepEqual(credits.hold(USER, { id: 'h', what: 'scene', n: 30 }), { ok: false, code: 'TAKEN' });
  assert.deepEqual(credits.settle(USER, { id: 'h', used: 30 }), { ok: false, code: 'MODE' });
  assert.equal(trial.view(USER).held, 30);
  assert.deepEqual(credits.settle(USER, { id: 'h', used: 0 }), { ok: true, used: 0, back: 30, again: false });
  assert.equal(trial.view(USER).left, 30);
  assert.deepEqual(credits.settle(USER, { id: 'h', used: 30 }), { ok: false, code: 'MODE' });
});

inWallet('시험용 묶음이 자리를 다 차지해도 실제 지급과 충전 자리는 막히지 않는다', ({ credits, open, give, wallet }) => {
  const trial = open('TEST');
  // [1218d J5] 시험용 결제 묶음을 결제 번호가 붙은 묶음의 자리(240개) 끝까지 채워, 시험 쪽은 어떤 지급도 더 넣지 못한다
  for (let i = 0; i < 240; i++) assert.equal(trial.give(USER, { id: 'test' + i, kind: 'bought', n: 1, until: AT + 30 * DAY, pay: 'pay' + i }).ok, true);
  assert.deepEqual(trial.give(USER, { id: 'test-more', kind: 'bought', n: 1, until: AT + 30 * DAY, pay: 'pay-more' }), { ok: false, code: 'FULL' });
  assert.deepEqual(trial.give(USER, { id: 'test-plan', kind: 'plan', n: 1, until: AT + 30 * DAY, pay: null }), { ok: false, code: 'FULL' });
  assert.equal(trial.room(USER), false);
  // 실제 쪽은 자리를 시험용 묶음과 따로 센다. 결제 번호 없는 지급도, 결제 번호가 붙은 충전과 구독 지급도 들어간다
  assert.equal(credits.room(USER), true);
  assert.deepEqual(give('live', 'plan', 100), { ok: true, again: false });
  assert.deepEqual(give('live-bought', 'bought', 10, AT + DAY, 'live-pay'), { ok: true, again: false });
  assert.deepEqual(give('live-plan', 'plan', 20, AT + DAY, 'live-sub'), { ok: true, again: false });
  assert.equal(credits.view(USER).left, 130);
  // 실제 쪽 묶음이 120개 자리를 다 채운 뒤의 충전은 240개 자리로 들어간다. 그 자리도 실제 쪽 묶음만 세므로 시험용 240개 때문에 막히지 않는다
  for (let i = 0; i < 117; i++) assert.equal(give('live-fill' + i, 'plan', 1).ok, true);
  assert.equal(credits.room(USER), false);
  assert.deepEqual(give('live-more', 'bought', 1, AT + DAY, 'live-more-pay'), { ok: true, again: false });
  // 실제 쪽이 자리를 보고 넣는 동안 시험용 묶음을 지워 자리를 만들지 않는다. 시험용 240개와 그 잔액은 그대로다
  assert.equal(wallet().lots.filter(lot => lot.mode === 'TEST').length, 240);
  assert.equal(trial.view(USER).left, 240);
});

inWallet('얼린 충전이 기한 뒤 돌아온 몫만 풀었다고 적는다(지난 잔액은 세지 않는다)', ({ credits, give, hold, settle, clock }) => {
  give('b', 'bought', 100, AT + 1, 'pay');
  hold('h', 30);
  credits.freeze(USER, { pay: 'pay', id: 'f1', why: '바깥 취소' });
  clock.t++;
  assert.equal(settle('h', 0).back, 30);
  assert.deepEqual(credits.payInfo(USER, 'pay'), { lots: 1, live: 1, left: 0, stuck: 30, held: 0, frozen: true, until: 0 });
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay', id: 'u1', why: '확인함' }), { ok: true, n: 30, less: 0, again: false });
  assert.equal(credits.view(USER).left, 30);
});

inWallet('기한 뒤 같은 날 돌아온 몫도 원래 묶음이 다르면 따로 두어 출처가 섞이지 않는다', ({ credits, give, hold, settle, clock }) => {
  give('ga', 'gift', 15, AT + 1);
  give('gb', 'gift', 15, AT + 1);
  hold('j', 30);
  clock.t++;
  assert.equal(settle('j', 0).back, 30);
  const back = credits.view(USER).lots.map(({ id }) => credits.lotOf(USER, id)).map(lot => [lot.from, lot.given]).sort();
  assert.deepEqual(back, [['ga', 15], ['gb', 15]]);
});

test('다른 MODE의 지갑에서 부른 풀기는 아무것도 적지 않아, 맞는 MODE에서 같은 번호로 다시 풀 수 있다', t => {
  const { store, open, dump } = setup(t);
  const live = open('LIVE'), trial = open('TEST');
  store.transaction(() => {
    trial.give(USER, { id: 'b', kind: 'bought', n: 100, until: AT + DAY, pay: 'pay' });
    assert.deepEqual(trial.freeze(USER, { pay: 'pay', id: 'f1' }), { ok: true, n: 100, again: false });
    const before = dump();
    assert.deepEqual(live.unfreeze(USER, { pay: 'pay', id: 'u1' }), { ok: false, code: 'NOT_FROZEN' });
    // 지갑의 판 번호(rev)도 기록도 그대로다
    assert.deepEqual(dump(), before);
    assert.deepEqual(trial.unfreeze(USER, { pay: 'pay', id: 'u1' }), { ok: true, n: 100, less: 0, again: false });
  });
});

test('[1218d GI1] 얼리기, 결제 닫기, 풀기의 같은 일 번호가 다른 MODE나 다른 결제에서 있었으면 이 결제를 바꾼 것이 아니다', t => {
  const { store, open } = setup(t);
  const live = open('LIVE'), trial = open('TEST');
  store.transaction(() => {
    trial.give(USER, { id: 't', kind: 'bought', n: 10, until: AT + DAY, pay: 'T' });
    live.give(USER, { id: 'l', kind: 'bought', n: 100, until: AT + DAY, pay: 'L' });
    live.give(USER, { id: 'm', kind: 'bought', n: 50, until: AT + DAY, pay: 'M' });
    assert.deepEqual(trial.freeze(USER, { pay: 'T', id: 'freeze-1' }), { ok: true, n: 10, again: false });
    // 시험에서 얼린 번호로 실제 결제를 얼리라는 일은 앞 결과를 돌려주지 않는다. 실제 몫은 그대로 쓸 수 있다
    assert.deepEqual(live.freeze(USER, { pay: 'L', id: 'freeze-1' }), { ok: false, code: 'TAKEN' });
    assert.deepEqual([live.payInfo(USER, 'L').left, live.payInfo(USER, 'L').frozen], [100, false]);
    // 같은 MODE에서도 다른 결제의 번호면 같다
    assert.deepEqual(live.freeze(USER, { pay: 'L', id: 'freeze-2' }), { ok: true, n: 100, again: false });
    assert.deepEqual(live.freeze(USER, { pay: 'M', id: 'freeze-2' }), { ok: false, code: 'TAKEN' });
    assert.deepEqual(live.freeze(USER, { pay: 'L', id: 'freeze-2' }), { ok: true, n: 100, again: true });
    assert.equal(live.payInfo(USER, 'M').frozen, false);
    // 풀기와 결제 닫기도 같다
    assert.deepEqual(trial.unfreeze(USER, { pay: 'T', id: 'free-1' }), { ok: true, n: 10, less: 0, again: false });
    assert.deepEqual(live.unfreeze(USER, { pay: 'L', id: 'free-1' }), { ok: false, code: 'TAKEN' });
    assert.equal(live.payInfo(USER, 'L').frozen, true);
    assert.deepEqual(trial.closePay(USER, { pay: 'T', id: 'close-1' }), { ok: true, n: 10, again: false });
    assert.deepEqual(live.closePay(USER, { pay: 'L', id: 'close-1' }), { ok: false, code: 'TAKEN' });
    assert.deepEqual([live.payInfo(USER, 'L').stuck, live.payInfo(USER, 'M').left], [100, 50]);
    // [1218e 카본 A3] 결제는 같고 MODE만 다른 같은 번호도 세 일 모두 거절한다
    assert.deepEqual(live.freeze(USER, { pay: 'T', id: 'freeze-1' }), { ok: false, code: 'TAKEN' });
    assert.deepEqual(live.unfreeze(USER, { pay: 'T', id: 'free-1' }), { ok: false, code: 'TAKEN' });
    assert.deepEqual(live.closePay(USER, { pay: 'T', id: 'close-1' }), { ok: false, code: 'TAKEN' });
    // 같은 MODE에서 결제만 다른 같은 번호는 풀기와 결제 닫기도 거절한다
    assert.deepEqual(live.unfreeze(USER, { pay: 'L', id: 'free-2' }), { ok: true, n: 100, less: 0, again: false });
    assert.deepEqual(live.unfreeze(USER, { pay: 'M', id: 'free-2' }), { ok: false, code: 'TAKEN' });
    assert.deepEqual(live.closePay(USER, { pay: 'M', id: 'close-2' }), { ok: true, n: 50, again: false });
    assert.deepEqual(live.closePay(USER, { pay: 'L', id: 'close-2' }), { ok: false, code: 'TAKEN' });
    assert.deepEqual([live.payInfo(USER, 'L').left, live.payInfo(USER, 'L').frozen], [100, false]);
  });
});

test('[1218d GI2] 가입 크레딧에는 결제 번호를 붙이지 못한다', t => {
  const { credits, store } = setup(t);
  store.transaction(() => {
    assert.throws(() => credits.give(USER, { id: 'g', kind: 'gift', n: 30, until: AT + DAY, pay: 'test-pay' }), TypeError);
    assert.equal(store.get('solioCredits', USER), null);
    assert.equal(credits.give(USER, { id: 'g', kind: 'gift', n: 30, until: AT + DAY }).ok, true);
  });
});

inWallet('[1218d GI3] 얼린 적 없는 결제를 풀라는 일은 다른 묶음의 기한 정리도 적지 않는다', ({ credits, give, store, clock, wallet }) => {
  give('p', 'bought', 1, AT + 1, 'P');
  give('q', 'bought', 10, AT + DAY, 'Q');
  clock.t++;
  const before = JSON.stringify([wallet(), store.all('solioCreditLog')]);
  assert.deepEqual(credits.unfreeze(USER, { pay: 'Q', id: 'u1' }), { ok: false, code: 'NOT_FROZEN' });
  assert.equal(JSON.stringify([wallet(), store.all('solioCreditLog')]), before);
});

inWallet('기한이 지난 몫은 닫기와 풀기가 먼저 와도 닫은 수가 아니라 기한 지남으로 적는다', ({ credits, give, store, clock }) => {
  give('b', 'bought', 100, AT + 1, 'pay');
  give('c', 'bought', 70, AT + 1, 'pay2');
  give('p', 'plan', 50, AT + 1);
  credits.freeze(USER, { pay: 'pay2', id: 'f1' });
  clock.t++;
  assert.deepEqual(credits.closePay(USER, { pay: 'pay', id: 'c1' }), { ok: true, n: 0, again: false });
  assert.deepEqual(credits.unfreeze(USER, { pay: 'pay2', id: 'u1', less: 0 }), { ok: false, code: 'NOT_FROZEN' });
  assert.deepEqual(credits.closeLot(USER, { lot: 'p', id: 'c2' }), { ok: false, code: 'NONE' });
  const lost = store.all('solioCreditLog').filter(entry => entry.act === 'expire').map(entry => [entry.parts[0].lot, entry.n]).sort();
  assert.deepEqual(lost, [['b', 100], ['c', 70], ['p', 50]]);
});

test('기한이 지난 몫은 결제 닫기, 풀기, 묶음 닫기가 지갑의 첫 동작이어도 기한 지남으로만 적는다', t => {
  for (const [name, act, want, more] of [
    ['결제 닫기', credits => credits.closePay(USER, { pay: 'pay', id: 'c1' }), { ok: true, n: 0, again: false }, []],
    ['풀기', credits => credits.unfreeze(USER, { pay: 'pay', id: 'u1', less: 0 }), { ok: false, code: 'NOT_FROZEN' }, []],
    ['묶음 닫기', credits => credits.closeLot(USER, { lot: 'b', id: 'c2' }), { ok: false, code: 'NONE' }, []],
  ]) {
    const s = setup(t);
    s.store.transaction(() => {
      s.give('b', 'bought', 100, AT + 1, 'pay');
      s.credits.freeze(USER, { pay: 'pay', id: 'f1' });
      s.clock.t++;
      assert.deepEqual(act(s.credits), want, name);
      const written = s.store.all('solioCreditLog').filter(row => !['give', 'freeze'].includes(row.act)).map(row => [row.act, row.n]).sort();
      assert.deepEqual(written, [['expire', 100], ...more], name);
    });
  }
});

inWallet('긴 일 번호를 줄인 값과 같은 일 번호가 있어도 반환 묶음을 합치지 않는다', ({ credits, give, hold, settle, clock }) => {
  const long = 'x'.repeat(80);
  give('p', 'plan', 50, AT + 1);
  hold(long, 20);
  hold(hash('p~' + long + ':0').slice(0, 32), 30);
  clock.t++;
  settle(long, 0);
  clock.t += DAY;
  settle(hash('p~' + long + ':0').slice(0, 32), 0);
  const [first, second] = credits.view(USER).lots;
  assert.notEqual(first.id, second.id);
  assert.equal(credits.lotOf(USER, first.id).given, 20);
  assert.equal(credits.lotOf(USER, second.id).given, 30);
});

inWallet('잡기 기한은 앞당길 수만 있고, 용도를 주면 그 용도의 기한 지난 잡기만 돌려준다', s => {
  s.give('pack', 'bought', 100, AT + 30 * DAY, 'pay-1');
  assert.equal(s.hold('a', 10, { until: AT + DAY }).ok, true);
  assert.equal(s.credits.hold(USER, { id: 'b', what: 'review', n: 10, until: AT + DAY }).ok, true);
  const due = () => s.store.all('solioCreditDue').map(row => [row.id, row.until]).sort();
  assert.deepEqual(s.credits.soon(USER, { id: 'a', until: AT + 2 * DAY }), { ok: true, again: true });
  // 늦추는 요청은 받지 않는다. 잡기의 기한도, 기한 목록의 열쇠도 그대로다
  assert.deepEqual(s.credits.holdsOf(USER, 'scene').map(row => row.until), [AT + DAY]);
  assert.deepEqual(due(), [['a', AT + DAY], ['b', AT + DAY]]);
  assert.deepEqual(s.credits.soon(USER, { id: 'a', until: AT + 60000 }), { ok: true, again: false });
  assert.deepEqual(s.credits.holdsOf(USER, 'scene').map(row => row.until), [AT + 60000]);
  assert.deepEqual(due(), [['a', AT + 60000], ['b', AT + DAY]]);
  assert.deepEqual(s.credits.soon(USER, { id: 'none', until: AT }), { ok: false, code: 'NONE' });
  assert.throws(() => s.credits.soon(USER, { id: 'a', until: -1 }), TypeError);
  s.clock.t = AT + 60000;
  assert.deepEqual(s.credits.overdue(), [{ user: USER, id: 'a', what: 'scene' }]);
  s.clock.t = AT + DAY;
  assert.deepEqual(s.credits.overdue(10, 'review'), [{ user: USER, id: 'b', what: 'review' }]);
  // 기한이 더 이른 장면 잡기가 한도 하나를 먼저 차지해도 심사 잡기를 막지 않는다(용도를 먼저 거르고 한도를 센다)
  assert.deepEqual(s.credits.overdue(1, 'review'), [{ user: USER, id: 'b', what: 'review' }]);
  assert.deepEqual(s.credits.overdue(1), [{ user: USER, id: 'a', what: 'scene' }]);
  assert.deepEqual(s.credits.overdue(10, 'scene'), [{ user: USER, id: 'a', what: 'scene' }]);
  assert.throws(() => s.credits.overdue(10, 'gift'), TypeError);
  // 끝내면 앞당긴 기한도 함께 지운다
  assert.equal(s.settle('a', 10).ok, true);
  assert.deepEqual(s.credits.overdue(), [{ user: USER, id: 'b', what: 'review' }]);
});

test('두 서버가 같은 장부 파일을 열어도 쓰기 거래가 줄을 서서 같은 잔액을 두 번 잡거나 같은 잡기를 두 번 끝내지 않는다', t => {
  const s = setup(t);
  const store2 = new Store(s.directory);
  try {
    store2.db.exec('PRAGMA busy_timeout=50');
    const other = s.open('LIVE', SALT, store2);
    s.store.transaction(() => s.give('pack', 'bought', 50, AT + 30 * DAY, 'pay-1'));
    s.store.transaction(() => {
      assert.equal(s.credits.view(USER).left, 50);
      // 이 거래가 끝나기 전에는 둘째 서버가 쓰기 거래를 열지 못한다. 여는 자리에서 막혀 잔액을 읽거나 잡으러 들어가지도 않는다
      let entered = false;
      assert.throws(() => store2.transaction(() => {
        entered = true;
        return other.hold(USER, { id: 'b', what: 'scene', n: 50 });
      }), /locked|busy/i);
      assert.equal(entered, false);
      assert.equal(s.hold('a', 50).ok, true);
    });
    assert.deepEqual(store2.transaction(() => other.hold(USER, { id: 'b', what: 'scene', n: 50 })), { ok: false, short: 50 });
    assert.equal(store2.transaction(() => other.settle(USER, { id: 'a', used: 50, why: null })).again, false);
    assert.deepEqual(s.store.transaction(() => s.settle('a', 50)), { ok: true, used: 50, back: 0, again: true });
    assert.deepEqual([s.credits.view(USER).left, other.view(USER).left, other.view(USER).held], [0, 0, 0]);
  } finally {
    store2.close();
  }
});

inWallet('기한 뒤 같은 날 돌아온 몫은 처음부터 기한이 같아 한 묶음에 모아도 어느 몫의 기한도 늘지 않고, 다른 날 돌아온 몫은 따로 남는다', ({ credits, give, hold, settle, clock }) => {
  give('p', 'bought', 150, AT + 1, 'pay');
  for (const id of ['a', 'b', 'c']) hold(id, 50);
  // 원래 기한이 지난 날 10시와 18시에 돌아온 몫은 둘 다 30일째 날이 끝날 때까지다
  clock.t = Date.parse('2026-12-17T10:00:00+09:00');
  settle('a', 0);
  clock.t = Date.parse('2026-12-17T18:00:00+09:00');
  settle('b', 0);
  const end = Date.parse('2027-01-17T00:00:00+09:00');
  assert.deepEqual([credits.lotOf(USER, 'p~a').left, credits.lotOf(USER, 'p~a').until, credits.lotOf(USER, 'p~b')], [100, end, null]);
  // 다음 날 돌아온 몫은 하루 늦은 기한으로 따로 남는다
  clock.t = Date.parse('2026-12-18T09:00:00+09:00');
  settle('c', 0);
  assert.deepEqual([credits.lotOf(USER, 'p~c').left, credits.lotOf(USER, 'p~c').until], [50, end + DAY]);
  clock.t = end - 1;
  assert.equal(credits.payInfo(USER, 'pay').left, 150);
  clock.t = end;
  assert.equal(credits.payInfo(USER, 'pay').left, 50);
});

inWallet('다른 날 돌아온 몫으로 자리가 120개를 넘으면 새 지급과 충전만 기다리고, 빈 묶음이 생기면 그 자리부터 다시 받는다', ({ credits, give, hold, settle, clock, wallet }) => {
  give('p', 'plan', 60, AT + 1);
  hold('first', 30);
  hold('second', 30);
  for (let i = 0; i < 119; i++) give('other' + i, 'gift', 1, AT + 400 * DAY);
  clock.t = AT + 1;
  settle('first', 0);
  clock.t += DAY;
  settle('second', 0);
  // 원래 묶음은 지워지고 서로 다른 날 돌아온 두 묶음이 남아 121개다. 넘친 동안에는 새로 넣지 않는다
  assert.deepEqual([wallet().lots.length, credits.lotOf(USER, 'p'), credits.lotOf(USER, 'p~first').left, credits.lotOf(USER, 'p~second').left], [121, null, 30, 30]);
  assert.equal(credits.room(USER), false);
  assert.deepEqual(give('late', 'plan', 1), { ok: false, code: 'FULL' });
  // 돌아온 두 묶음을 다 써서 비우면 끝내는 거래가 넘친 자리를 치우고, 그다음 지급이 들어간다
  assert.deepEqual(hold('use', 60), { ok: true, again: false });
  assert.equal(settle('use', 60).used, 60);
  assert.equal(wallet().lots.length, 120);
  assert.equal(credits.room(USER), true);
  assert.deepEqual(give('late', 'plan', 1), { ok: true, again: false });
  assert.equal(wallet().lots.length, 120);
});

test('열린 잡기 목록은 용도별로 번호와 크레딧 수와 기한을 돌려주고, 끝낸 잡기는 빼며 지갑을 바꾸지 않는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'synk-credits-holds-'));
  const store = new Store(dir);
  try {
    const credits = createSolioCredits({ store, now: () => AT, mode: 'TEST' });
    store.transaction(() => {
      assert.equal(credits.give(USER, { id: 'pack-h', kind: 'bought', n: 100, until: AT + 30 * DAY, pay: 'pay-h' }).ok, true);
      assert.equal(credits.hold(USER, { id: 'review:a', what: 'review', n: 50, until: AT + DAY }).ok, true);
      assert.equal(credits.hold(USER, { id: 'scene:b', what: 'scene', n: 30 }).ok, true);
    });
    const before = JSON.stringify(store.get('solioCredits', USER));
    assert.deepEqual(credits.holdsOf(USER, 'review'), [{ id: 'review:a', n: 50, what: 'review', until: AT + DAY, mode: 'TEST' }]);
    assert.deepEqual(credits.holdsOf(USER).map(h => h.id), ['review:a', 'scene:b']);
    assert.equal(JSON.stringify(store.get('solioCredits', USER)), before);
    store.transaction(() => assert.equal(credits.settle(USER, { id: 'review:a', used: 50 }).ok, true));
    assert.deepEqual([credits.holdsOf(USER, 'review'), credits.holdsOf(OTHER)], [[], []]);
    // 모르는 용도는 다른 꼴 오류처럼 TypeError로 거절한다
    assert.throws(() => credits.holdsOf(USER, 'other'), TypeError);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

inWallet('시험에서 잡기 40개가 열려 있어도 실제에서 잡을 수 있고, 열린 잡기 목록은 잡은 판매 설정을 함께 알린다', ({ credits, open, give, hold }) => {
  const trial = open('TEST');
  trial.give(USER, { id: 'test-pack', kind: 'bought', n: 100, until: AT + 30 * DAY, pay: 'test-pay' });
  for (let i = 0; i < 40; i++) assert.equal(trial.hold(USER, { id: 't' + i, what: 'order', n: 1 }).ok, true);
  assert.deepEqual(trial.hold(USER, { id: 't40', what: 'order', n: 1 }), { ok: false, code: 'BUSY' });
  give('live-pack', 'bought', 100, AT + 30 * DAY, 'live-pay');
  assert.deepEqual(hold('live', 30), { ok: true, again: false });
  assert.equal(credits.view(USER).held, 30);
  assert.equal(trial.view(USER).held, 40);
  const count = {};
  for (const entry of credits.holdsOf(USER)) count[entry.mode] = (count[entry.mode] || 0) + 1;
  assert.deepEqual(count, { TEST: 40, LIVE: 1 });
});

inWallet('자리를 비울 때 얼린 결제의 빈 묶음은 지우지 않아 사람이 그 결제를 풀거나 닫을 수 있다', ({ credits, give, hold, settle, wallet }) => {
  give('f', 'bought', 10, AT + 30 * DAY, 'frozen-pay');
  hold('use', 10, { only: 'bought' });
  settle('use', 10);
  credits.freeze(USER, { pay: 'frozen-pay', id: 'f1', why: '바깥 취소' });
  for (let i = 0; i < 119; i++) give('o' + i, 'bought', 1, AT + 30 * DAY, 'o' + i);
  // 빈 묶음이 얼린 것 하나뿐이라 비울 자리가 없다. 그 묶음은 남고 결제는 여전히 얼어 있다
  assert.equal(credits.room(USER), false);
  assert.equal(wallet().lots.length, 120);
  assert.deepEqual(credits.payInfo(USER, 'frozen-pay'), { lots: 1, live: 1, left: 0, held: 0, stuck: 0, frozen: true, until: 0 });
  assert.deepEqual(credits.unfreeze(USER, { pay: 'frozen-pay', id: 'u1', why: '확인함' }), { ok: true, n: 0, less: 0, again: false });
  // 풀고 나면 빈 묶음이라 자리를 비울 때 지울 수 있다
  assert.equal(credits.room(USER), true);
  assert.deepEqual(credits.payInfo(USER, 'frozen-pay'), { lots: 0, live: 0, left: 0, held: 0, stuck: 0, frozen: false, until: 0 });
});

inWallet('닫힌 묶음은 얼어 있어도 자리를 비울 때 지운다', ({ credits, give, hold, settle, wallet }) => {
  give('f', 'bought', 10, AT + 30 * DAY, 'frozen-pay');
  hold('use', 10, { only: 'bought' });
  settle('use', 10);
  credits.freeze(USER, { pay: 'frozen-pay', id: 'f1', why: '바깥 취소' });
  for (let i = 0; i < 119; i++) give('o' + i, 'bought', 1, AT + 30 * DAY, 'o' + i);
  assert.equal(credits.room(USER), false);
  assert.equal(wallet().lots.length, 120);
  // 사람이 닫은 결제는 묶음이 얼어 있어도 이미 처리한 것이라 비울 수 있다
  assert.deepEqual(credits.closePay(USER, { pay: 'frozen-pay', id: 'c1', why: '닫기' }), { ok: true, n: 0, again: false });
  assert.equal(credits.room(USER), true);
  assert.equal(credits.payInfo(USER, 'frozen-pay').lots, 0);
});

inWallet('넣기 전에 얼리라는 일은 적지 않아 넣은 뒤 같은 번호로 얼릴 수 있다', ({ credits, give }) => {
  assert.deepEqual(credits.freeze(USER, { pay: 'later', id: 'out-1', why: '바깥 취소' }), { ok: true, n: 0, again: false });
  give('later', 'bought', 40, AT + DAY, 'later');
  assert.deepEqual(credits.freeze(USER, { pay: 'later', id: 'out-1', why: '바깥 취소' }), { ok: true, n: 40, again: false });
  assert.deepEqual(credits.freeze(USER, { pay: 'later', id: 'out-1', why: '바깥 취소' }), { ok: true, n: 40, again: true });
  assert.deepEqual([credits.payInfo(USER, 'later').frozen, credits.payInfo(USER, 'later').left, credits.payInfo(USER, 'later').stuck], [true, 0, 40]);
});

for (const [kind, end] of [['plan', '2026-12-25T00:00:00+09:00'], ['bought', '2027-01-17T00:00:00+09:00']]) {
  inWallet(kind + ' 돌아온 몫은 돌아온 날의 남은 시간에 더해 다음 날부터 센 온전한 날수의 마지막 날이 끝날 때까지 쓴다', ({ credits, give, hold, settle, clock }) => {
    // 한국 시각 12월 17일 0시에 돌아와도, 그날 23시 59분에 돌아와도 기한은 같다
    for (const [id, at] of [['dawn', '2026-12-17T00:00:00+09:00'], ['night', '2026-12-17T23:59:59.999+09:00']]) {
      clock.t = Date.parse(at) - 1000;
      give(id, kind, 10, Date.parse(at), 'pay-' + id);
      hold(id + '-job', 10);
      clock.t = Date.parse(at);
      assert.deepEqual(settle(id + '-job', 0), { ok: true, used: 0, back: 10, again: false });
      assert.equal(credits.lotOf(USER, id + '~' + id + '-job').until, Date.parse(end), id);
    }
  });
}

inWallet('곧 없어지는 수는 가장 이른 한국 날짜에 없어지는 묶음을 종류와 시각에 상관없이 모두 더한다', ({ credits, give }) => {
  const end = AT + 5 * DAY;
  give('p', 'plan', 10, end);
  give('b', 'bought', 20, end - 3600000, 'pay');
  give('later', 'bought', 5, end + DAY, 'pay2');
  // 12월 21일 23시 59분에 끝나는 p와 자정을 넘겨 12월 22일 0시 1분에 끝나는 묶음은 다른 날이다. 가장 이른 기한에서 24시간 안이어도 다음 날 몫은 더하지 않는다
  give('dawn', 'plan', 7, end + 1 + 60000);
  assert.deepEqual(credits.view(USER).soon, { n: 30, until: end - 3600000 });
});

inWallet('돈을 낸 묶음은 자리가 차도 240개까지 들어가고, 번호 없는 지급과 충전 자리 보기는 그대로 기다린다', ({ credits, give, clock, wallet }) => {
  for (let i = 0; i < 120; i++) give('g' + i, 'gift', 1, AT + DAY + i);
  assert.equal(credits.room(USER), false);
  assert.deepEqual(give('gift-over', 'gift', 1), { ok: false, code: 'FULL' });
  // 결제 번호가 붙은 충전과 딸린 크레딧은 자리가 차 있어도 넣는다. 돈을 받고 크레딧을 넣지 못하는 일이 없게 한다
  assert.deepEqual(give('paid-0', 'bought', 1, AT + 2 * DAY, 'pay-0'), { ok: true, again: false });
  assert.deepEqual(give('plan-0', 'plan', 1, AT + 2 * DAY, 'pay-1'), { ok: true, again: false });
  for (let i = 2; i < 120; i++) give('paid-' + i, 'bought', 1, AT + 2 * DAY, 'pay-' + i);
  assert.equal(wallet().lots.length, 240);
  // 240개 너머에서는 돈을 낸 묶음도 기다린다(결제 장부가 사람이 볼 목록에 올린다)
  assert.deepEqual(give('paid-over', 'bought', 1, AT + 2 * DAY, 'pay-over'), { ok: false, code: 'FULL' });
  // 자리를 넘은 동안 번호 없는 지급과 새 충전 자리는 기다린다
  assert.equal(credits.room(USER), false);
  assert.deepEqual(give('gift-over', 'gift', 1, AT + 3 * DAY), { ok: false, code: 'FULL' });
  // 지급 묶음의 날짜가 지나 빈 묶음이 정리되면 돈을 낸 묶음은 다시 들어가고, 120개를 넘는 동안 지급은 계속 기다린다
  clock.t = AT + DAY + 120;
  assert.deepEqual(give('paid-over', 'bought', 1, AT + 2 * DAY, 'pay-over'), { ok: true, again: false });
  assert.equal(wallet().lots.length, 121);
  assert.deepEqual(give('gift-over', 'gift', 1, AT + 3 * DAY), { ok: false, code: 'FULL' });
  clock.t = AT + 2 * DAY;
  assert.equal(credits.room(USER), true);
  assert.deepEqual(give('gift-over', 'gift', 1, AT + 3 * DAY), { ok: true, again: false });
});

inWallet('잡기가 가리키는 묶음이 지갑에 없으면 holdLots는 멈추지 않고 null이다', ({ store, credits, give, hold, wallet }) => {
  const id = 'o:missing';
  give('first', 'bought', 80, AT + DAY, 'one');
  give('later', 'bought', 100, AT + 2 * DAY, 'second');
  hold(id, 120, { what: 'order', only: 'bought' });
  const w = wallet();
  store.put('solioCredits', USER, { ...w, lots: w.lots.filter(lot => lot.id !== 'later') });
  assert.equal(credits.holdLots(USER, id), null);
});
