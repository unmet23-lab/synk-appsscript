// 수명주기 버스와 종료 차례(솔리오 통합 합류 설계 5-2절, 6-4절 0단계 줄).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {createLifecycle} = require('../src/lifecycle.cjs');
const {createQuitSequence} = require('../src/quit-sequence.cjs');

const signed = (generation, id) => ({status: 'signed-in', signedIn: true, account: {synk_user_id: id}, sessionGeneration: generation});
const empty = (generation, status = 'restoring') => ({status, signedIn: false, account: null, sessionGeneration: generation});
function bench({registry = null, renewing = () => null} = {}) {
  const log = [], sent = [];
  let state = empty(0);
  const bus = createLifecycle({readAuth: () => state, readRenewing: renewing, registry, log: () => {},
    handWired: (s, o) => log.push(['hand', s.account?.synk_user_id ?? null, o.accountData]),
    deliver: (channel, value) => { sent.push([channel, value]); log.push(['send', channel]); },
    relay: {clear: () => log.push(['relay'])}, workTable: {clear: () => log.push(['work'])}, companions: {closeStale: key => log.push(['close', key.generation])}});
  return {bus, log, sent, go(next) { state = next; bus.publish(next); }, set(next) { state = next; }};
}

test('세대가 바뀌면 1~7이 한 자리에서 차례대로 돌고 알림에 authKey와 disabledProducts가 실린다', () => {
  const b = bench();
  b.go(signed(1, 'A'));
  assert.deepEqual(b.log, [['relay'], ['work'], ['close', 1], ['hand', 'A', true], ['send', 'synk:auth-changed']]);
  const value = b.sent[0][1];
  assert.deepEqual(value.authKey, {generation: 1, member: 'A'});
  assert.deepEqual(value.disabledProducts, []);
  assert.equal(value.account.synk_user_id, 'A');
});

test('같은 세대의 확인 중은 열쇠가 그대로라 계정 자료 함수를 부르지 않고, 우편과 창도 그대로 둔다', () => {
  let renew = null;
  const b = bench({renewing: () => renew});
  b.go(signed(1, 'A')); b.log.length = 0;
  renew = 'A'; b.go(empty(1));
  assert.deepEqual(b.log, [['hand', null, false], ['send', 'synk:auth-changed']]);
  assert.deepEqual(b.sent.at(-1)[1].authKey, {generation: 1, member: 'A'});
  b.log.length = 0; renew = null; b.go(signed(1, 'A'));
  assert.deepEqual(b.log, [['hand', 'A', true], ['send', 'synk:auth-changed']]);
});

test('확인 중에 세대가 오른 뒤 같은 세대에서 정착하면 지우지 않고 5~7만 돌고, 같은 회원의 재로그인은 1~7을 돈다', () => {
  const seen = [];
  const b = bench({registry: {wipeVolatile: () => seen.push('wipe'), accountChanged: (s, k) => { seen.push(k.member); return null; }, disabled: () => []}});
  b.go(empty(2)); b.go(signed(2, 'A'));
  assert.deepEqual(seen, ['wipe', null, 'A']);
  b.go(signed(3, 'A'));
  assert.deepEqual(seen, ['wipe', null, 'A', 'wipe', 'A']);
});

test('6번이 기다리는 동안 온 상태는 합치지 않고 차례대로 돌고, 손 배선 호출은 끝까지 걸리며, 알림과 응답은 7번 뒤에 온다', async () => {
  const gates = [];
  const b = bench({registry: {wipeVolatile() {}, accountChanged: () => new Promise(r => gates.push(r)), disabled: () => ['x']}});
  b.go(signed(1, 'A'));
  b.bus.send('synk:office-changed', 1);
  assert.equal(b.sent.length, 0);
  assert.equal(b.bus.switching(), true);
  b.bus.ack({generation: 1, member: 'A'});
  assert.equal(b.bus.handRefusal(), 'AUTH_CHANGED');
  b.go(signed(2, 'B'));
  let settled = false; const done = b.bus.settled().then(() => { settled = true; });
  gates.shift()(); await new Promise(setImmediate);
  assert.deepEqual(b.sent.map(([c, v]) => [c, v.authKey?.member ?? v]), [['synk:auth-changed', 'A'], ['synk:office-changed', 1]], '모아 둔 알림은 그 상태의 7번 바로 뒤에 온다');
  assert.equal(b.bus.handRefusal(), 'AUTH_CHANGED'); assert.equal(settled, false);
  gates.shift()(); await done;
  assert.deepEqual(b.sent.map(([c]) => c), ['synk:auth-changed', 'synk:office-changed', 'synk:auth-changed']);
  assert.deepEqual(b.sent[0][1].disabledProducts, ['x']);
  assert.equal(b.bus.handRefusal(), 'AUTH_CHANGED', '창이 새 열쇠를 확인하기 전');
  b.bus.ack({generation: 2, member: 'B'});
  assert.equal(b.bus.handRefusal(), null);
});

test('앞 계정과 앞 세대에서 시작한 알림은 버리고, 열쇠가 없는 알림은 보낸다', () => {
  const b = bench();
  b.go(signed(1, 'A'));
  const key = b.bus.live();
  b.go(signed(2, 'A')); b.sent.length = 0;
  b.bus.send('synk:p', 1, key); b.bus.send('synk:p', 2, b.bus.live()); b.bus.send('synk:p', 3);
  assert.deepEqual(b.sent.map(([, v]) => v), [2, 3]);
});

test('새 창은 첫 열쇠를 받은 것이 확인을 겸하고, 알림마다의 확인이 그 뒤를 잇는다', () => {
  const b = bench();
  b.go(signed(1, 'A'));
  assert.equal(b.bus.handRefusal(), 'AUTH_CHANGED');
  assert.equal(b.bus.handRefusal({fromWindow: false}), null);
  assert.deepEqual(b.bus.firstKey().authKey, {generation: 1, member: 'A'});
  assert.equal(b.bus.handRefusal(), null);
  b.go(signed(2, 'B'));
  assert.equal(b.bus.handRefusal(), 'AUTH_CHANGED', '아직 새 알림을 확인하지 않은 창의 호출');
  b.bus.ack({generation: 2, member: 'B'});
  assert.equal(b.bus.handRefusal(), null);
});

test('이 세대에서 정착하기 전에는 auth가 이어 주는 회원이 있어도 열쇠에 싣지 않는다(화면이 아직 모르는 번호)', () => {
  let state = {signedIn: false, status: 'restoring', sessionGeneration: 3, account: null};
  const keys = [];
  const bus = createLifecycle({readAuth: () => state, readRenewing: () => 'A', deliver: (_channel, value) => keys.push(value.authKey), log: () => {}});
  bus.publish(state);
  state = signed(3, 'A'); bus.publish(state);
  state = {signedIn: false, status: 'restoring', sessionGeneration: 3, account: null}; bus.publish(state);
  assert.deepEqual(keys, [{generation: 3, member: null}, {generation: 3, member: 'A'}, {generation: 3, member: 'A'}]);
});

test('다 뜬 창이 첫 열쇠를 놓쳤으면 마지막 알림을 한 번 더 보내고, 이미 같으면 보내지 않는다', () => {
  const sent = []; const state = signed(1, 'A');
  const bus = createLifecycle({readAuth: () => state, readRenewing: () => null, deliver: (c, v) => sent.push(v.authKey), log: () => {}});
  assert.equal(bus.greet(), false, '아직 알린 상태가 없다');
  bus.publish(state);
  assert.equal(bus.greet(), true);
  bus.ack(sent.at(-1));
  assert.equal(bus.greet(), false);
  assert.deepEqual(sent, [{generation: 1, member: 'A'}, {generation: 1, member: 'A'}]);
});

test('5번이 오류를 내도 7번은 나가고 다음 상태도 돈다', () => {
  const sent = []; let state = signed(1, 'A');
  const bus = createLifecycle({readAuth: () => state, readRenewing: () => null, handWired: () => { throw Error('boom'); }, deliver: (c, v) => sent.push(v.authKey.generation), log: () => {}});
  bus.publish(state); state = signed(2, 'B'); bus.publish(state);
  assert.deepEqual(sent, [1, 2]);
});

test('메인 창이 지금 열쇠를 확인한 뒤에만 확인 소식을 낸다', async () => {
  let state = signed(1, 'A'), heard = 0; const bus = createLifecycle({readAuth: () => state, readRenewing: () => null, deliver() {}, log() {}}); bus.onAcked(() => { heard++; });
  const turn = () => new Promise(resolve => setTimeout(resolve, 0));
  bus.publish(state); await turn(); assert.equal(heard, 0);
  bus.ack(bus.announced()); await turn(); assert.equal(heard, 1);
  const old = bus.announced(); state = signed(2, 'B'); bus.publish(state); bus.ack(old); await turn(); assert.equal(heard, 1, '앞 열쇠의 확인');
  bus.ack(bus.announced()); await turn(); assert.equal(heard, 2);
});

test('계정이 바뀔 때 5번이 끝까지 돌지 못하면 다시 끝까지 돌 때까지 손 배선 호출을 닫아 둔다', () => {
  let state = signed(1, 'A'), bad = false; const runs = [];
  const bus = createLifecycle({readAuth: () => state, readRenewing: () => null, handWired: (_s, o) => { runs.push(o.accountData); if (bad) throw Error('boom'); }, deliver() {}, log() {}});
  const go = () => { bus.publish(state); bus.ack(bus.announced()); };
  go(); assert.equal(bus.handRefusal(), null);
  bad = true; go(); assert.equal(bus.handRefusal(), null, '같은 열쇠 안의 오류로는 닫지 않는다');
  state = signed(2, 'B'); go(); assert.equal(bus.handRefusal(), 'NOT_AVAILABLE');
  go(); assert.equal(bus.handRefusal(), 'NOT_AVAILABLE');
  bad = false; go(); assert.equal(bus.handRefusal(), null);
});

const event = () => ({stopped: false, preventDefault() { this.stopped = true; }});
test('종료 정리는 한 번만 돌고, 정리 중에 온 요청은 멈춰 두며, 끝나면 quit를 다시 부른다', async () => {
  const ran = []; let quits = 0, release, ended; const quit = new Promise(r => { ended = r; });
  const seq = createQuitSequence({quit: () => { quits++; ended(); }, log: () => {}, steps: () => [
    {key: 'core', stage: 3, run: () => { ran.push('core'); }}, {key: 'slow', stage: 0, run: () => { ran.push('slow'); return new Promise(r => { release = r; }); }}, {key: 'bad', stage: 2, run: () => { ran.push('bad'); throw Error('x'); }}]});
  const first = event(); assert.equal(seq.hold(first), true); assert.equal(first.stopped, true); assert.equal(seq.accepting(), false);
  const again = event(); assert.equal(seq.hold(again), true); assert.equal(again.stopped, true);
  assert.deepEqual(ran, ['slow']); release();
  await quit;
  assert.deepEqual(ran, ['slow', 'bad', 'core']); assert.equal(quits, 1);
  const last = event(); assert.equal(seq.hold(last), false); assert.equal(last.stopped, false);
  seq.reset(); assert.equal(seq.accepting(), true);
  assert.equal(seq.hold(event()), true, '되돌린 뒤 다음 종료에서 정리가 다시 돈다');
});

test('끝나지 않는 정리는 제품마다의 상한에서 넘어간다', {timeout: 30000}, async () => {
  let quits = 0, ended; const quit = new Promise(r => { ended = r; });
  const seq = createQuitSequence({quit: () => { quits++; ended(); }, stepMs: 20, totalMs: 60, log: () => {}, steps: () => [{key: 'hang', run: () => new Promise(() => {})}, {key: 'hang2', stage: 1, run: () => new Promise(() => {})}]});
  seq.hold(event());
  await quit;  // 상한이 없으면 여기서 시험 시간이 다한다
  assert.equal(quits, 1);
});

test('꼭 끝내야 하는 정리는 자기 상한까지 먼저 기다리고, 그 시간을 나머지 정리에서 빼지 않는다', async () => {
  const waits = [], ran = []; let ended; const quit = new Promise(r => { ended = r; }), slow = name => new Promise(r => setTimeout(() => { ran.push(name); r(); }, 30));
  const seq = createQuitSequence({quit: () => ended(), stepMs: 1000, totalMs: 20, log: () => {}, setTimer: (fire, ms) => { waits.push(ms); return setTimeout(fire, ms); }, steps: () => [
    {key: 'rest', stage: 0, run: () => { ran.push('rest'); return Promise.resolve(); }}, {key: 'reply', stage: -1, ms: 15000, run: () => slow('reply')}]});
  seq.hold(event());
  await quit;
  assert.deepEqual([ran, waits], [['reply', 'rest'], [15000, 20]]);
});
