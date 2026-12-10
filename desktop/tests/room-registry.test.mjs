// 렌더러 방 등록부(솔리오 통합 합류 설계 5-6절)와 이어 하기 화면의 꺼진 상태(3-4절). 자료와 제품은 모두 시험용 가짜다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomRegistry, gateApi, readAuthKey, sameAuthKey, axisRoomOf, STATUS_CELLS, STATUS_ROOM } from '../renderer/room-registry.mjs';
import { createRelayUi, RELAY_UI_ON, relaySay } from '../renderer/relay-ui.mjs';
import { PRODUCT_ROOMS } from '../renderer/products/index.mjs';

const KEY = { generation: 3, member: 'm-1' };
function setup(over = {}) {
  const log = [], calls = [], binds = [], subs = new Set();
  const make = (key, slot, extra = {}) => ({ key, slot, able: s => s?.member === true, keywords: [key + '-낱말'], mount: ctx => { log.push(['mount', key]); made[key] = ctx; return { unmount: () => log.push(['unmount', key]) }; }, ...extra });
  const made = {};
  const bindOf = key => ({ bind: authKey => { binds.push([key, authKey]); return { go: async v => { calls.push([key, v]); return { ok: true }; }, onProgress: cb => { subs.add(cb); return () => subs.delete(cb); } }; } });
  const bridge = { proof: bindOf('proof'), think: bindOf('think'), other: bindOf('other') };
  const closed = [];
  const registry = createRoomRegistry({
    products: [make('proof', 'talk'), make('other', 'talk'), make('think', 'overlay'), ...(over.products || [])],
    menu: [{ product: 'proof', key: 'proof', label: 'Solio Proof', desc: '설명', keywords: ['증명'] }, { product: 'think', key: 'think', label: 'Solio Think', desc: '설명', keywords: [] }],
    bridge: () => bridge, getDoc: () => null, onClosed: (slot, key) => closed.push([slot, key]), log: () => {},
  });
  return { registry, log, calls, binds, subs, made, closed, bridge, state: { member: true } };
}

test('0단계의 제품 목록은 비어 있다', () => {
  assert.deepEqual([...PRODUCT_ROOMS], []);
  assert.deepEqual(createRoomRegistry().items({}), []);
});

test('방을 여는 순간의 열쇠로 묶고, 닫으면 정리 함수를 부르고 다리를 끊는다', async () => {
  const x = setup();
  assert.equal(x.registry.open('proof', { state: x.state, authKey: KEY }), true);
  assert.deepEqual(x.binds, [['proof', KEY]]);
  const { api } = x.made.proof, heard = [];
  await api.go(1);
  api.onProgress(v => heard.push(v));
  const inner = [...x.subs][0];
  inner('하나');
  assert.equal(x.registry.close('talk'), true);
  assert.deepEqual(x.log, [['mount', 'proof'], ['unmount', 'proof']]);
  assert.deepEqual(x.closed, [['talk', 'proof']]);
  assert.equal(x.subs.size, 0, '걸어 둔 구독을 푼다');
  inner('둘');
  assert.deepEqual(heard, ['하나'], '닫힌 뒤의 알림은 방에 닿지 않는다');
  assert.deepEqual(await api.go(2), { ok: false, code: 'ROOM_CLOSED' });
  assert.deepEqual(x.calls, [['proof', 1]], '닫힌 방의 예약 콜백은 메인으로 가지 않는다');
  assert.equal(x.registry.close('talk'), false);
});

test('구독을 거는 순간 온 알림에서 방이 닫히면 그 구독도 바로 푼다', () => {
  let live = 0;
  const gate = gateApi({ onProgress: cb => { live += 1; cb('처음'); return () => { live -= 1; }; } });
  const off = gate.api.onProgress(() => gate.cut());
  assert.equal(live, 0); off(); assert.equal(live, 0);
});

test('대화 창과 오버레이는 자리가 다르고, 자리마다 하나만 연다', () => {
  const x = setup(), open = key => x.registry.open(key, { state: x.state, authKey: KEY });
  assert.deepEqual([open('proof'), open('other'), open('think')], [true, false, true]);
  assert.deepEqual([x.registry.openIn('talk'), x.registry.openIn('overlay')], ['proof', 'think']);
  x.made.proof.onClose();
  assert.deepEqual([x.registry.openIn('talk'), open('other')], [null, true]);
  x.made.proof.onClose();
  assert.equal(x.registry.openIn('talk'), 'other', '앞 방의 늦은 닫기가 다음 방을 닫지 않는다');
  assert.equal(x.registry.closeAll(), 2);
});

test('열 조건, 정착한 회원, 다리가 없으면 열지 않는다', () => {
  const x = setup();
  assert.equal(x.registry.open('proof', { state: { member: false }, authKey: KEY }), false);
  assert.equal(x.registry.open('proof', { state: x.state, authKey: { generation: 3, member: null } }), false);
  assert.equal(x.registry.open('proof', { state: x.state, authKey: null }), false);
  assert.equal(x.registry.open('nothing', { state: x.state, authKey: KEY }), false);
  delete x.bridge.proof;
  assert.equal(x.registry.open('proof', { state: x.state, authKey: KEY }), false);
  assert.deepEqual(x.log, []);
});

test('계정 열쇠가 바뀌거나 정착한 회원이 없어지면 닫고, 같은 열쇠의 알림에서는 남는다', () => {
  for (const [next, left] of [[{ ...KEY }, 'proof'], [{ generation: 4, member: 'm-1' }, null], [{ generation: 3, member: 'm-2' }, null], [{ generation: 3, member: null }, null], [null, null]]) {
    const x = setup();
    x.registry.open('proof', { state: x.state, authKey: KEY });
    x.registry.keyChanged(next);
    assert.equal(x.registry.openIn('talk'), left, JSON.stringify(next));
  }
});

test('꺼진 제품은 메뉴에서 숨고 열린 방이 닫힌다', () => {
  const x = setup();
  x.registry.open('proof', { state: x.state, authKey: KEY });
  x.registry.open('think', { state: x.state, authKey: KEY });
  assert.deepEqual(x.registry.items(x.state).map(i => [i.key, i.keywords]), [['proof', ['증명', 'proof-낱말']], ['think', ['think-낱말']]]);
  assert.equal(x.registry.setDisabled(['proof']), true);
  assert.equal(x.registry.setDisabled(['proof']), false);
  assert.deepEqual([x.registry.openIn('talk'), x.registry.openIn('overlay')], [null, 'think']);
  assert.deepEqual(x.registry.items(x.state).map(i => i.key), ['think']);
  assert.equal(x.registry.open('proof', { state: x.state, authKey: KEY }), false);
});

test('틀린 제품과 여는 중에 오류를 낸 제품만 빠진다', () => {
  const x = setup({ products: [{ key: 'bad', slot: 'window', mount() {} }, { key: 'proof', slot: 'talk', mount() {} }, null, { key: 'boom', slot: 'talk', bridge: 'other', mount() { throw new Error('boom'); } }] });
  assert.deepEqual(x.registry.keys(), ['proof', 'other', 'think', 'boom']);
  assert.equal(x.registry.open('boom', { state: x.state, authKey: KEY }), false);
  assert.equal(x.registry.openIn('talk'), null);
  assert.equal(x.registry.open('proof', { state: x.state, authKey: KEY }), true);
});

test('계정 열쇠 읽기와 옛 사무실 키의 별칭', () => {
  assert.deepEqual([readAuthKey(null), readAuthKey({ generation: 2 }), readAuthKey({ generation: 2, member: '' })], [null, { generation: 2, member: null }, { generation: 2, member: null }]);
  assert.equal(sameAuthKey(KEY, { ...KEY }), true);
  assert.equal(sameAuthKey(null, null), false);
  assert.deepEqual(STATUS_CELLS.map(axisRoomOf), [STATUS_ROOM, STATUS_ROOM, STATUS_ROOM]);
  assert.equal(axisRoomOf('office'), 'office');
  const g = gateApi({ a: { b: () => 1 } });
  assert.equal(g.api.a.b(), 1);
});

/* ── 이어 하기 화면: 0단계에는 꺼져 있다 ── */
const trap = name => new Proxy({}, { get: (_t, k) => { throw new Error(`${name}.${String(k)}에 닿았다`); } });
test('이어 하기 화면은 꺼져 있고, 꺼진 동안 화면과 채널에 닿지 않는다', () => {
  assert.equal(RELAY_UI_ON, false);
  let bridged = 0, hosted = 0;
  const ui = createRelayUi({ doc: trap('document'), bridge: () => { bridged += 1; return trap('relay'); }, host: () => { hosted += 1; return trap('host'); } });
  assert.deepEqual([ui.on, ui.start(), ui.openSheet({ targets: [{ to: 'think', label: '생각' }] }), ui.waiting()], [false, false, false, 0]);
  ui.clear(); ui.dispose();
  assert.deepEqual([bridged, hosted], [0, 0]);
});

function fakeDoc() {
  const node = tag => {
    const n = { tag, children: [], attrs: {}, on: {}, parentNode: null, className: '', disabled: false,
      setAttribute(k, v) { n.attrs[k] = v; }, addEventListener(k, f) { n.on[k] = f; }, showModal() { n.open = true; }, close() { n.open = false; },
      append(...c) { for (const x of c) { x.parentNode = n; n.children.push(x); } }, replaceChildren(...c) { n.children = []; n.append(...c); },
      remove() { if (n.parentNode) n.parentNode.children = n.parentNode.children.filter(x => x !== n); n.parentNode = null; } };
    return n;
  };
  return { createElement: node, body: node('body') };
}
const textOf = n => [n.textContent, ...n.children.map(textOf)].filter(Boolean).join(' ');
const tick = () => new Promise(r => setImmediate(r));
test('켜면 비어 있는 방은 바로 열고, 차 있으면 표시를 세워 묻고, 보낸 결과를 한 줄로 알린다', async () => {
  const doc = fakeDoc(), host = doc.createElement('div'), opened = [], offers = [];
  let busyNow = true, arrive = null;
  const ui = createRelayUi({ on: true, doc, host: () => host, busy: () => busyNow, openRoom: (to, id) => { opened.push([to, id]); return true; }, shutRoom: () => { busyNow = false; },
    bridge: () => ({ pending: async () => [{ relayId: 'r1', to: 'proof' }], onArrived: cb => { arrive = cb; return () => { arrive = null; }; }, offer: async v => { offers.push(v); return offers.length > 1 ? { ok: true, state: 'opened' } : { ok: false, code: 'RELAY_SENSITIVE' }; } }) });
  assert.equal(ui.start(), true);
  await tick();
  assert.equal(ui.waiting(), 1);
  assert.match(textOf(host), /이어 받을 일 1건/);
  host.children[0].children[0].on.click();
  assert.match(textOf(host), /지금 창을 닫고/);
  host.children[0].children[1].on.click();
  assert.deepEqual([opened, ui.waiting(), host.children.length], [[['proof', 'r1']], 0, 0]);
  arrive({ relayId: 'r2', to: 'think' });
  assert.deepEqual(opened.at(-1), ['think', 'r2']);
  assert.equal(ui.openSheet({ targets: [{ to: 'proof', label: '증명', desc: '설명' }], input: { kind: 'text' } }), true);
  const sheet = doc.body.children[0], row = sheet.children[2];
  await row.on.click();
  assert.equal(sheet.children[1].textContent, relaySay('RELAY_SENSITIVE'));
  assert.equal(row.disabled, false, '고쳐서 다시 보낼 수 있다');
  await row.on.click();
  assert.deepEqual(offers.at(-1), { kind: 'text', to: 'proof' });
  assert.equal(sheet.children[1].textContent, '보냈습니다.');
  ui.dispose();
  assert.deepEqual([doc.body.children.length, arrive], [0, null]);
});
