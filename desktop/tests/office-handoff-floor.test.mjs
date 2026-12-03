// 사무실 책상 정리(문맥 80% 자동 인계) 화면: 그림의 단계 · 말풍선 대사, 직원 줄의 문맥 막대와 「지금 인계하기」, 본체 triggerHandoff 부름. DOM 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { officeState, officeReduce } from '../renderer/office-model.mjs';
import { officeRoom, officeFloorScene, createOfficeRoom, officeHandoffOf, HANDOFF_STATE_SAY, HANDOFF_CODE_SAY } from '../renderer/office-room.mjs';
import { createOfficeFloor, floorHandoffPhase, floorHandoffSay, pickHandoff, HANDOFF_SAY, FLOOR_HANDOFF } from '../renderer/office-floor.mjs';
import fs from 'node:fs';

const NOW = Date.UTC(2026, 11, 3, 3, 0, 0), S = 1e3;
const MKT = 'C:\\work\\마케팅', DEV = 'C:\\work\\dev';
const DEPTS = [{ id: 'dmkt', name: '마케팅부', folder: MKT }, { id: 'ddev', name: '개발부', folder: DEV }];
const hook = (event, sessionId, cwd, at, extra = {}) => ({ kind: 'hook', event, sessionId, cwd, at, ...extra });
const STATE = [hook('PostToolUse', 'sess-mkt-0001', MKT, NOW - 20 * S, { toolName: 'Write', toolDetail: '블로그.md' }),
  hook('PostToolUse', 'sess-dev-0002', DEV, NOW - 30 * S, { toolName: 'Edit', toolDetail: 'app.js' })].reduce((s, e) => officeReduce(s, e), officeState());
const snapOf = handoff => ({ ok: true, available: true, state: STATE, departments: DEPTS, assignments: {}, settings: {}, roots: {}, pc: null, readAt: NOW, ...(handoff ? { handoff } : {}) });
const deptRow = (room, id) => room.rows.find(r => r.key === 'd:' + id);
const gauges = row => row.more.filter(m => m[0] === 'gauge');
const acts = row => [...row.more.filter(m => m[0] === 'acts').flatMap(m => m[1]), ...gauges(row).map(g => g[4]).filter(Array.isArray)].map(a => a[1]);
const notes = row => row.more.filter(m => m[0] === 'note').map(m => m[1]);

test('단계: 사용률 80% 또는 정리 상태면 과열 → 정리 → 옮김 → 마침, 마침은 막 끝났을 때만', () => {
  assert.equal(floorHandoffPhase(null), null);
  assert.equal(floorHandoffPhase({ ratio: 0.5, state: 'idle' }), null);
  assert.equal(floorHandoffPhase({ ratio: 0.82, state: 'idle' }), 'heat');
  assert.equal(floorHandoffPhase({ ratio: 0.6, state: 'threshold_reached' }), 'heat');
  assert.equal(floorHandoffPhase({ ratio: 0.9, state: 'writing_handoff' }), 'tidy');
  assert.equal(floorHandoffPhase({ ratio: 0.9, state: 'handoff_verified' }), 'tidy');
  assert.equal(floorHandoffPhase({ ratio: 0.9, state: 'spawning_next' }), 'move');
  assert.equal(floorHandoffPhase({ ratio: 0.9, state: 'completed', fresh: true }), 'done');
  assert.equal(floorHandoffPhase({ ratio: 0.9, state: 'completed', fresh: false }), null, '오래전에 끝난 정리는 그리지 않는다');
  assert.equal(floorHandoffPhase({ ratio: 0.95, state: 'failed_fallback' }), null, '실패는 그림이 아니라 줄의 글이 말한다');
  assert.equal(FLOOR_HANDOFF.gold, '217,194,154');
});

test('말풍선 대사: 단계마다 정해진 말', () => {
  assert.equal(floorHandoffSay({ ratio: 0.81, state: 'threshold_reached' }), '잠깐 과열됐어요! 잠시만 책상 정리 좀 할게요');
  assert.equal(floorHandoffSay({ ratio: 0.85, state: 'idle' }), '잠깐 과열됐어요! 잠시만 책상 정리 좀 할게요');
  assert.equal(floorHandoffSay({ ratio: 0.9, state: 'writing_handoff' }), '지금까지 한 일을 인계문으로 정리하고 있어요');
  assert.equal(floorHandoffSay({ ratio: 0.9, state: 'handoff_verified' }), '깨끗한 새 책상으로 옮겨서 바로 이어갈게요');
  assert.equal(floorHandoffSay({ ratio: 0.9, state: 'spawning_next' }), '깨끗한 새 책상으로 옮겨서 바로 이어갈게요');
  assert.equal(floorHandoffSay({ ratio: 0.9, state: 'completed', fresh: true }), '정리 끝! 새 책상에서 그대로 이어가고 있어요');
  assert.equal(floorHandoffSay({ ratio: 0.3, state: 'idle' }), '');
  assert.equal(Object.keys(HANDOFF_SAY).length, 5);
});

test('직원 줄: 작업 기억 막대(80% 이상 금색)와 퍼센트, 단추가 한 줄의 고정 열에 서고 상태 글은 그 아래 한 줄', () => {
  const room = officeRoom(snapOf({ 'sess-mkt-0001': { ratio: 0.82, state: 'threshold_reached', updatedAt: NOW }, 'sess-dev-0002': { ratio: 0.42, state: 'idle', updatedAt: NOW } }), {}, NOW);
  const mkt = deptRow(room, 'dmkt'), dev = deptRow(room, 'ddev');
  assert.deepEqual(gauges(mkt), [['gauge', '작업 기억', 82, '82%', ['지금 인계하기', 'handoff-now', 'sess-mkt-0001', ''], 'handoff hot']]);
  assert.ok(notes(mkt).includes(HANDOFF_STATE_SAY.threshold_reached));
  assert.match(HANDOFF_STATE_SAY.threshold_reached, /^작업 기억이 80%를 넘어/);
  assert.deepEqual(gauges(dev), [['gauge', '작업 기억', 42, '42%', '', 'handoff']]);
  assert.ok(!acts(dev).includes('handoff-now'), '인계할 때가 아니면 단추가 없다');
});

test('퍼센트는 내림해 80% 표시와 금색 기준(0.8 도달)이 정확히 맞는다(R2B1-P2-1)', () => {
  for (const [ratio, pct, hot] of [[0.799, 79, false], [0.7999, 79, false], [0.8, 80, true], [0.57, 57, false], [0.29, 29, false], [0.999, 99, false], [1, 100, true]]) {
    const room = officeRoom(snapOf({ 'sess-dev-0002': { ratio, state: 'idle', updatedAt: NOW } }), {}, NOW);
    const [g] = gauges(deptRow(room, 'ddev'));
    assert.deepEqual([g[2], g[3], g[5].includes('hot')], [pct, pct + '%', hot || pct >= 80], String(ratio));
    assert.equal(g[2] >= 80, ratio >= 0.8, '80% 이상 표시는 0.8 도달과 같다: ' + ratio);
  }
});

test('「지금 인계하기」는 threshold_reached에서만 선다(B1-P2-1)', () => {
  for (const [state, ratio, shown] of [['threshold_reached', 0.81, true], ['idle', 0.75, false], ['idle', 0.86, false], ['writing_handoff', 0.9, false],
    ['handoff_verified', 0.9, false], ['spawning_next', 0.9, false], ['completed', 0.9, false], ['failed_fallback', 0.9, false]]) {
    const room = officeRoom(snapOf({ 'sess-mkt-0001': { ratio, state, updatedAt: NOW } }), {}, NOW);
    assert.equal(acts(deptRow(room, 'dmkt')).includes('handoff-now'), shown, state);
    assert.equal(gauges(deptRow(room, 'dmkt')).length, 1, state + ': 막대 줄은 늘 하나');
  }
  const busy = officeRoom(snapOf({ 'sess-mkt-0001': { ratio: 0.9, state: 'threshold_reached', updatedAt: NOW } }), { busy: 'x' }, NOW);
  assert.equal(gauges(deptRow(busy, 'dmkt'))[0][4][3], 'off', '다른 일을 하는 동안은 누를 수 없다');
  const writing = officeRoom(snapOf({ 'sess-mkt-0001': { ratio: 0.9, state: 'writing_handoff', updatedAt: NOW } }), {}, NOW);
  assert.ok(notes(deptRow(writing, 'dmkt')).includes('지금까지 한 일을 인계문으로 정리하고 있습니다.'));
});

test('화면 글에 문맥 · 가운뎃점 · 줄표를 쓰지 않는다', () => {
  for (const text of [...Object.values(HANDOFF_STATE_SAY), ...Object.values(HANDOFF_CODE_SAY), ...Object.values(HANDOFF_SAY)]) {
    assert.doesNotMatch(text, /문맥|·|—|세션/, text);
  }
  assert.equal(HANDOFF_CODE_SAY.AUTH_CHANGED, '계정이 바뀌어 인계하지 않았습니다.');
  assert.match(HANDOFF_CODE_SAY.SPAWN_FAILED, /같은 폴더에서 직접 이어/);
  assert.equal(HANDOFF_CODE_SAY.NO_SPAWN_ADAPTER, HANDOFF_CODE_SAY.SPAWN_FAILED);
});

test('말풍선 초점: 지금 인계할 직원과 고른 부서의 직원을 먼저, 말하는 직원은 건너뛴다', () => {
  const a = { id: 'a', zone: 'd:x', state: 'writing_handoff', say: '정리' }, b = { id: 'b', zone: 'd:y', state: 'threshold_reached', say: '과열' };
  const c = { id: 'c', zone: 'd:x', state: 'threshold_reached', say: '과열' };
  assert.equal(pickHandoff([a, b]).id, 'b');
  assert.equal(pickHandoff([a, b], { zone: 'd:x' }).id, 'b', '인계할 때가 먼저다');
  assert.equal(pickHandoff([a, b, c], { zone: 'd:x' }).id, 'c', '둘 다 인계할 때면 고른 부서');
  assert.equal(pickHandoff([b, c], { zone: 'all' }).id, 'b');
  assert.equal(pickHandoff([a, { ...b, say: '' }], { zone: 'd:y' }).id, 'a');
  assert.equal(pickHandoff([b], { talking: 'b' }), null);
  assert.equal(pickHandoff([]), null);
});

test('작업 기억 줄은 고정 열 격자이고, 그림의 인계 서류는 밝은 종이에 금빛 테두리를 두른다', () => {
  const css = fs.readFileSync(new URL('../renderer/office-handoff.css', import.meta.url), 'utf8');
  assert.match(css, /\.row\.sub\.handoff\{[^}]*grid-template-columns:76px minmax\(64px,1fr\) 44px 116px/);
  assert.doesNotMatch(css, /ofc-idea/);
  const floor = fs.readFileSync(new URL('../renderer/office-floor.mjs', import.meta.url), 'utf8');
  assert.match(floor, /rgba\(243,241,236,\$\{\(0\.72 \+ i \* 0\.12\)/);
  assert.match(floor, /strokeRect\(-w \/ 2, -h \/ 2, w, h\)/);
});

test('사용률을 모르는 판에서는 직원 줄이 그대로다', () => {
  const room = officeRoom(snapOf(null), {}, NOW);
  assert.deepEqual(gauges(deptRow(room, 'dmkt')), []);
  assert.equal(room.floor.zones.flatMap(z => z.staff).some(s => 'handoff' in s), false);
});

test('그림 자료: 정리 중인 직원만 단계를 싣고, 마침은 1분 안에만', () => {
  const room = officeRoom(snapOf({ 'sess-mkt-0001': { ratio: 0.88, state: 'spawning_next', updatedAt: NOW }, 'sess-dev-0002': { ratio: 0.9, state: 'completed', updatedAt: NOW - 120 * S } }), {}, NOW);
  const staff = room.floor.zones.flatMap(z => z.staff);
  assert.deepEqual(staff.find(s => s.id === 'sess-mkt-0001').handoff, { ratio: 0.88, state: 'spawning_next', fresh: false });
  assert.equal('handoff' in staff.find(s => s.id === 'sess-dev-0002'), false);
  assert.equal(officeHandoffOf({ id: 'x' }, { x: { ratio: 0.9, state: 'completed', updatedAt: NOW - 10 * S } }, NOW).fresh, true);
  assert.equal(officeFloorScene({ departments: DEPTS, list: [], cap: 4 }).zones.length, 2);
});

function fakeCanvas(width = 900, height = 520) {
  const calls = new Map(), props = {};
  const ctx = new Proxy(props, {
    get(target, name) {
      if (name in target) return target[name];
      if (name === 'createRadialGradient' || name === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (name === 'measureText') return text => ({ width: String(text).length * 7 });
      return (...args) => { calls.set(name, (calls.get(name) || 0) + 1); };
    },
    set(target, name, value) { target[name] = value; return true; },
  });
  return { width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }), parentElement: { getBoundingClientRect: () => ({ width, height }) }, calls };
}
const zone = (key, staff) => ({ key, kind: 'dept', name: key, urgent: false, staff });
const person = (id, extra = {}) => ({ id, status: 'working', alert: false, subagents: 0, provider: 'claude', zone: 'd:a', hat: null, picked: false, ...extra });

test('그림: 정리 중인 직원의 머리 자리와 대사를 알리고, 움직임 줄이기에서도 대사는 선다', () => {
  for (const still of [false, true]) {
    let t = 1000, frames = [], told = null;
    const win = { performance: { now: () => t }, requestAnimationFrame: fn => { frames.push(fn); return frames.length; }, cancelAnimationFrame() {}, devicePixelRatio: 1 };
    const canvas = fakeCanvas();
    const floor = createOfficeFloor(canvas, { win, reduced: () => still, onHandoff: list => { told = list; } });
    floor.setScene({ view: 'tilted', viewSeq: 0, skin: 'black', skinSeq: 0, seats: 2, zones: [zone('d:a', [person('s1', { handoff: { ratio: 0.83, state: 'threshold_reached' } }), person('s2')])] });
    floor.show(true);
    assert.deepEqual(floor.handoffs(), [{ id: 's1', phase: 'heat', say: '잠깐 과열됐어요! 잠시만 책상 정리 좀 할게요' }]);
    assert.equal(told.length, 1);
    assert.ok(Number.isFinite(told[0].x) && Number.isFinite(told[0].y) && told[0].r > 0);
    if (!still) { t += 500; const run = frames; frames = []; for (const fn of run) fn(t); assert.ok((canvas.calls.get('bezierCurveTo') || 0) > 0, '열기 곡선을 그린다'); }
    else assert.equal(canvas.calls.get('bezierCurveTo') || 0, 0, '움직임 줄이기에서는 열기 곡선을 그리지 않는다');
    floor.setScene({ view: 'tilted', viewSeq: 0, skin: 'black', skinSeq: 0, seats: 2, zones: [zone('d:a', [person('s1'), person('s2')])] });
    assert.deepEqual(told, [], '정리가 끝나면 빈 목록을 알린다');
    floor.dispose();
  }
});

test('「지금 인계하기」는 세션 번호 · 도구 · 요약만 본체 triggerHandoff로 보내고, 거절 까닭을 그 부서 줄에 쓴다', async () => {
  const sent = [];
  let answer = { ok: false, code: 'NOT_READY', state: 'idle' };
  const snap = snapOf({ 'sess-mkt-0001': { ratio: 0.75, state: 'idle', updatedAt: NOW } });
  const room = createOfficeRoom({ api: { triggerHandoff: input => { sent.push(input); return Promise.resolve(answer); } }, snapshot: () => snap });
  room.scene(snap, NOW, null);
  await room.handle({ room: 'solio-office', key: 'd:dmkt', act: 'handoff-now', arg: 'sess-mkt-0001' });
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0]).sort(), ['changedFiles', 'nextSteps', 'provider', 'sessionId', 'summary']);
  assert.equal(sent[0].sessionId, 'sess-mkt-0001');
  assert.equal(sent[0].provider, 'claude');
  assert.match(sent[0].summary, /^마케팅부 Claude Code 세션에서 하던 일을 이어 갑니다\./);
  const live = r => r.rows.find(x => x.key === 'd:dmkt').more.find(m => m[0] === 'live')[1];
  assert.equal(live(room.scene(snap, NOW, null)), HANDOFF_CODE_SAY.NOT_READY);
  answer = { ok: true, sessionId: 'sess-mkt-0001', state: 'completed' };
  await room.handle({ room: 'solio-office', key: 'd:dmkt', act: 'handoff-now', arg: 'sess-mkt-0001' });
  assert.equal(live(room.scene(snap, NOW, null)), '인계를 마쳤습니다. 새 책상에서 이어서 일합니다.');
  answer = { ok: false, sessionId: 'sess-mkt-0001', state: 'failed_fallback', code: 'NO_SPAWN_ADAPTER' };
  await room.handle({ room: 'solio-office', key: 'd:dmkt', act: 'handoff-now', arg: 'sess-mkt-0001' });
  assert.equal(live(room.scene(snap, NOW, null)), HANDOFF_CODE_SAY.NO_SPAWN_ADAPTER);
  answer = { ok: false, code: 'AUTH_CHANGED' };
  await room.handle({ room: 'solio-office', key: 'd:dmkt', act: 'handoff-now', arg: 'sess-mkt-0001' });
  assert.equal(live(room.scene(snap, NOW, null)), '계정이 바뀌어 인계하지 않았습니다.');
  await room.handle({ room: 'solio-office', key: 'd:dmkt', act: 'handoff-now', arg: 'sess-none' });
  assert.equal(sent.length, 4, '모르는 세션은 보내지 않는다');
});
