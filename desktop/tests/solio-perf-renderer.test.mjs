// 솔리오 PC 앱 렌더러 성능 회귀 시험(2026-12-09 트랙 1).
// 들어온 뒤 작은 구(home)와 쉬는 사무실은 움직일 것이 없으면 장을 걸지 않고(0장) 필요할 때만 깨어난다.
// 손이 움직일 때마다 자리를 다시 재지 않고, 불투명한 로비 카드는 뒤를 흐리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createOrbStage } from '../renderer/orb-stage.mjs';
import { createOfficeFloor } from '../renderer/office-floor.mjs';
import { createMiniWindow, MiniMouseEvent } from './fixtures/mini-dom.mjs';

/* ── 검정 구 ── */
function orbWorld({ eyes = true } = {}) {
  const frames = [], timers = [];
  let t = 1000, homeReads = 0;
  const win = {
    devicePixelRatio: 1,
    requestAnimationFrame: fn => { frames.push(fn); return frames.length; },
    cancelAnimationFrame() {},
    performance: { now: () => t },
    setTimeout: (fn, ms) => { const id = timers.length + 1; timers.push({ id, fn, ms, live: true }); return id; },
    clearTimeout: id => { const x = timers.find(q => q.id === id); if (x) x.live = false; },
  };
  const host = { getBoundingClientRect: () => ({ width: 1200, height: 800 }) };
  const canvas = {
    ownerDocument: { defaultView: win }, parentElement: host, parentNode: host, dataset: {}, width: 0, height: 0,
    style: { setProperty() {}, getPropertyValue: () => '' },
    getContext: () => null, addEventListener() {}, removeEventListener() {},
  };
  const stage = createOrbStage(canvas, { eyes, getHome: () => { homeReads++; return { x: 40, y: 40 }; } });
  /* 걸린 장을 차례로 돌린다. 장이 더 걸리지 않으면(잠들면) 멈춘다 */
  const run = (n, dt = 16) => { let ran = 0; for (let i = 0; i < n && frames.length; i++) { t += dt; frames.shift()(t); ran++; } return ran; };
  const liveTimers = () => timers.filter(x => x.live);
  const fire = x => { x.live = false; t = Math.max(t, t + 0); x.fn(); };
  return { stage, frames, run, liveTimers, fire, homeReads: () => homeReads, setT: v => { t = v; }, now: () => t };
}

test('the small orb at home stops drawing once it has settled and keeps one blink timer instead', async () => {
  const w = orbWorld();
  try {
    w.stage.eyesCalm({ instant: true });
    w.stage.snap('home');
    const ran = w.run(600);
    assert.ok(ran < 600, 'the home orb kept drawing every frame: ' + ran);
    assert.equal(w.frames.length, 0, 'no frame is pending while it sleeps');
    assert.equal(w.stage.sleeping, true);
    const timers = w.liveTimers();
    assert.equal(timers.length, 1, 'one blink timer: ' + JSON.stringify(timers.map(x => x.ms)));
    assert.ok(timers[0].ms >= 120, 'the blink timer waits at least 120 ms');
    // 타이머가 깨우면 깜빡이고(눈꺼풀이 닫혔다 완전히 열린 뒤) 다시 잠든다
    w.setT(w.now() + timers[0].ms + 20);
    w.fire(timers[0]);
    assert.equal(w.frames.length, 1, 'the blink timer wakes the stage');
    let shut = 1;
    let sawReopen = false;
    for (let i = 0; i < 400 && w.frames.length; i++) {
      w.run(1);
      await Promise.resolve();
      const open = w.stage.state().eyes.open;
      shut = Math.min(shut, open);
      if (shut < 0.2 && open > 0.9) sawReopen = true;
    }
    assert.ok(shut < 0.5, 'the eyes blinked shut: ' + shut);
    assert.equal(sawReopen, true, 'the eyes reopened before going back to sleep');
    assert.equal(w.stage.state().eyes.open, 1, 'eyes are fully open when asleep again');
    assert.equal(w.frames.length, 0, 'asleep again after the blink');
    assert.equal(w.liveTimers().length, 1, 'the next blink is booked');
  } finally { w.stage.dispose(); }
  assert.equal(w.liveTimers().length, 0, 'dispose clears the blink timer');
});

test('a sleeping home orb wakes at once for the fan, for a nearby hand and for a mood; far hands are throttled', async () => {
  const w = orbWorld();
  const settle = async (n = 600) => { for (let i = 0; i < n && w.frames.length; i++) { w.run(1); await Promise.resolve(); } };
  try {
    w.stage.eyesCalm({ instant: true });
    w.stage.snap('home');
    await settle();
    assert.equal(w.frames.length, 0);
    // 멀리 있는 손: 처음 한 번은 깨우고, 80ms 안의 작은 움직임은 타이머 하나로 미룬다
    w.stage.setPointer(0.9, 0.9);
    assert.equal(w.frames.length, 1, 'the first far move wakes the stage');
    await settle();
    assert.equal(w.frames.length, 0);
    const before = w.liveTimers().length;
    w.stage.setPointer(0.905, 0.905);
    assert.equal(w.frames.length, 0, 'a small far move inside 80 ms does not wake the stage');
    assert.equal(w.liveTimers().length, before + 1, 'it books one trailing wake');
    w.stage.setPointer(0.91, 0.91);
    assert.equal(w.liveTimers().length, before + 1, 'still one trailing wake');
    // 구 가까이의 손은 바로 깨운다
    w.stage.setPointer(40 / 1200, 40 / 800);
    assert.equal(w.frames.length, 1, 'a hand near the orb wakes it at once');
    await settle();
    // 펼침과 표정도 바로 깨운다
    void w.stage.tween('fan', 440);
    assert.equal(w.frames.length, 1, 'the fan wakes the stage');
    w.run(60);
    assert.ok(w.frames.length > 0, 'the fan pose keeps drawing');
    w.stage.snap('home'); await settle();
    assert.equal(w.frames.length, 0);
    void w.stage.setMood('smile');
    assert.equal(w.frames.length, 1, 'a mood wakes the stage');
  } finally { w.stage.dispose(); }
});

test('poses other than home keep drawing as before', () => {
  const w = orbWorld();
  try {
    for (const pose of ['void', 'rest', 'ask', 'sw']) {
      w.stage.snap(pose);
      assert.equal(w.run(200), 200, pose + ' stopped drawing');
      assert.equal(w.frames.length, 1, pose);
    }
  } finally { w.stage.dispose(); }
});

test('drawing does not read the home point from the page every frame', () => {
  const w = orbWorld();
  try {
    const start = w.homeReads();
    w.stage.snap('rest');
    void w.stage.tween('home', 900);
    w.run(200);
    w.stage.setVisiblePlaces(['solio']);
    void w.stage.tween('fan', 440);
    w.run(200);
    assert.ok(w.homeReads() - start <= 4, 'home was read ' + (w.homeReads() - start) + ' times over 400 frames');
  } finally { w.stage.dispose(); }
});

/* ── 얼굴: 손이 움직일 때 자리 재기 ── */
test('fifty pointer moves over the stage measure the page only a few times', async t => {
  const { window, document } = createMiniWindow();
  globalThis.document = document; globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div'); root.id = 'portal-entry'; document.body.append(root);
  const face = mountOrbFace(root, { initialState: { status: 'restoring' }, getReducedMotion: () => false });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  await new Promise(r => setTimeout(r, 30));
  const stageEl = root.querySelector('.orb-stage');
  assert.ok(stageEl, 'the stage is mounted');
  let proto = Object.getPrototypeOf(stageEl);
  while (proto && !Object.hasOwn(proto, 'getBoundingClientRect')) proto = Object.getPrototypeOf(proto);
  const orig = proto.getBoundingClientRect;
  let reads = 0;
  proto.getBoundingClientRect = function () { reads++; return { x: 0, y: 0, left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 }; };
  try {
    for (let i = 0; i < 50; i++) stageEl.dispatchEvent(new MiniMouseEvent('pointermove', { bubbles: true, clientX: 300 + i * 7, clientY: 200 + i * 3, pointerType: 'mouse' }));
  } finally { proto.getBoundingClientRect = orig; }
  assert.ok(reads > 0, 'the stage was measured at least once');
  assert.ok(reads <= 6, 'fifty moves measured the page ' + reads + ' times');
  await new Promise(r => setTimeout(r, 40));
});

/* ── 로비 카드 ── */
test('the opaque lobby and first-run cards no longer blur what is behind them', () => {
  for (const name of ['solio-lobby.css', 'solio-firstrun.css']) {
    const css = fs.readFileSync(new URL('../renderer/' + name, import.meta.url), 'utf8');
    assert.doesNotMatch(css, /backdrop-filter:\s*saturate\(180%\) blur\(28px\)/, name);
    assert.doesNotMatch(css, /blur\(28px\)/, name);
  }
  const lobby = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  // 카드의 바탕 · 모서리 · 그림자는 그대로다
  assert.match(lobby, /\.badge\{position:relative;width:100%;display:flex;flex-direction:column;align-items:stretch;text-align:left;background:var\(--lobby-glass\);color:var\(--lobby-label\);border-radius:26px;/);
  assert.match(lobby, /background:var\(--lobby-back\);color:var\(--lobby-label\);border-radius:24px;box-shadow:var\(--lobby-lift\);/);
});

/* ── 사무실 바닥 ── */
class FakeCtx2D {}
function officeWorld({ real = false } = {}) {
  let t = 1000, frames = [];
  const counts = { main: new Map(), layer: new Map() };
  const ctxOf = bag => new Proxy(real ? Object.create(FakeCtx2D.prototype) : {}, {
    get(target, name) {
      if (typeof name !== 'string') return undefined;
      if (name in target && name !== 'constructor') return target[name];
      if (name === 'createRadialGradient' || name === 'createLinearGradient') return () => ({ addColorStop() {} });
      if (name === 'measureText') return text => ({ width: String(text).length * 7 });
      return () => { bag.set(name, (bag.get(name) || 0) + 1); };
    },
    set(target, name, value) { target[name] = value; return true; },
  });
  const ctx = ctxOf(counts.main);
  const win = {
    performance: { now: () => t }, devicePixelRatio: 1,
    requestAnimationFrame: fn => { frames.push(fn); return frames.length; }, cancelAnimationFrame() { frames = []; },
    ...(real ? { CanvasRenderingContext2D: FakeCtx2D } : {}),
  };
  const canvas = {
    width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 500 }), parentElement: { getBoundingClientRect: () => ({ width: 900, height: 500 }) },
    ownerDocument: { createElement: () => ({ width: 0, height: 0, getContext: () => ctxOf(counts.layer) }) },
  };
  const floor = createOfficeFloor(canvas, { win, reduced: () => false });
  const tick = ms => { t += ms; const run = frames; frames = []; for (const fn of run) fn(t); };
  return { floor, tick, frames: () => frames.length, counts };
}
const staff = (n, zone, status) => Array.from({ length: n }, (_, i) => ({ id: `${zone}-${i}`, status, alert: false, subagents: 0, provider: 'claude', zone, hat: null, picked: false }));
const officeScene = status => ({ view: 'tilted', viewSeq: 0, skin: 'black', skinSeq: 0, deskSeq: 0, seats: 3, zones: [{ key: 'd:mkt', kind: 'dept', name: 'mkt', urgent: false, desk: {}, held: 0, staff: staff(3, 'd:mkt', status) }] });

test('a resting office stops drawing, and a working one starts again at once', () => {
  const w = officeWorld();
  try {
    w.floor.setScene(officeScene('resting'));
    w.floor.show(true);
    for (let i = 0; i < 200 && w.frames(); i++) w.tick(34);
    assert.equal(w.frames(), 0, 'no frame is pending for a resting office');
    assert.equal(w.floor.resting(), true);
    for (const status of ['quiet', 'done']) {
      w.floor.setScene(officeScene(status));
      for (let i = 0; i < 200 && w.frames(); i++) w.tick(34);
      assert.equal(w.floor.resting(), true, status + ' staff let the office rest');
    }
    w.floor.setScene(officeScene('working'));
    assert.equal(w.frames(), 1, 'working staff wake the office at once');
    for (let i = 0; i < 100; i++) w.tick(34);
    assert.equal(w.frames(), 1, 'working staff keep the office drawing');
    assert.equal(w.floor.resting(), false);
  } finally { w.floor.dispose(); }
});

test('the floor, desks and names are painted once into a kept layer while staff keep moving on top', () => {
  const w = officeWorld({ real: true });
  try {
    w.floor.setScene(officeScene('working'));
    w.floor.show(true);
    for (let i = 0; i < 30; i++) w.tick(34);
    const layerFills = w.counts.layer.get('fill') || 0, copies = w.counts.main.get('drawImage') || 0;
    assert.ok(layerFills > 0, 'the still layer was painted');
    for (let i = 0; i < 30; i++) w.tick(34);
    assert.equal(w.counts.layer.get('fill') || 0, layerFills, 'the kept layer is not painted again while nothing under the staff changes');
    assert.ok((w.counts.main.get('drawImage') || 0) >= copies + 25, 'each frame copies the kept layer');
    // 배치가 바뀌면 다시 그린다
    w.floor.setScene({ ...officeScene('working'), zones: [{ ...officeScene('working').zones[0], staff: staff(4, 'd:mkt', 'working') }] });
    for (let i = 0; i < 80; i++) w.tick(34);
    assert.ok((w.counts.layer.get('fill') || 0) > layerFills, 'a new layout repaints the kept layer');
  } finally { w.floor.dispose(); }
});

test('an office emptied mid-lamp-fade clears lampBusy and enters 0-FPS rest', () => {
  const w = officeWorld();
  try {
    w.floor.setScene(officeScene('resting'));
    w.floor.show(true);
    for (let i = 0; i < 200 && w.frames(); i++) w.tick(34);
    assert.equal(w.frames(), 0, 'resting office settles first');
    // Start a lamp fade by switching to working, advance 1 frame (lampBusy === true), then empty zones
    w.floor.setScene(officeScene('working'));
    w.tick(34);
    w.floor.setScene({ ...officeScene('resting'), zones: [] });
    for (let i = 0; i < 40 && w.frames(); i++) w.tick(34);
    assert.equal(w.frames(), 0, 'empty office stops scheduling frames');
    assert.equal(w.floor.resting(), true, 'empty office enters resting state');
  } finally { w.floor.dispose(); }
});

test('syncDragGap skips caching on zero-width .here and re-measures when bandClose or seg tabs visibility changes', async t => {
  const { window, document } = createMiniWindow();
  globalThis.document = document; globalThis.window = window;
  const { createOrbFaceView } = await import('../renderer/orb-face-view.mjs');
  const root = document.createElement('div'); root.id = 'portal-entry'; document.body.append(root);
  const view = createOrbFaceView(root, { getReducedMotion: () => false });
  t.after(() => { view.dispose(); delete globalThis.document; delete globalThis.window; });

  const here = root.querySelector('.here');
  assert.ok(here, '.here element exists');
  let hereWidth = 0, hereReads = 0;
  root.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 });
  here.getBoundingClientRect = () => { hereReads++; return { left: 16, top: 12, right: 16 + hereWidth, bottom: 44, width: hereWidth, height: 32 }; };

  const baseScene = (over = {}) => ({
    mode: 'app', layer: 'app', phase: 'app', active: true, authStatus: 'signed-in',
    space: 'solio', places: ['solio'], bandClose: false,
    ask: { actions: [] },
    fan: null,
    room: {
      space: 'solio',
      seg: { on: 'work', tabs: ['work', 'office'] },
      solio: { say: '', then: '', rows: [], read: '' },
    },
    ...over,
  });

  // 1) 폭 0인 .here에서는 --orb-here-w를 쓰지 않고 dragGapKey도 캐시하지 않는다
  view.render(baseScene());
  assert.equal(root.style.getPropertyValue('--orb-here-w'), '', 'zero-width .here must not write --orb-here-w');
  const readsAfterZero = hereReads;
  assert.ok(readsAfterZero >= 1);

  // 2) 같은 장면이라도 폭이 생기면 캐시에 막히지 않고 즉시 다시 재서 --orb-here-w를 적는다
  hereWidth = 280;
  view.render(baseScene());
  assert.ok(hereReads > readsAfterZero, 'zero-width render must not poison dragGapKey');
  assert.ok(root.style.getPropertyValue('--orb-here-w').endsWith('px'), 'non-zero .here writes --orb-here-w');
  const readsAfterValid = hereReads;

  // 3) 완전히 같은 장면 재그리기에서는 캐시 히트로 .here를 다시 재지 않는다
  view.render(baseScene());
  assert.equal(hereReads, readsAfterValid, 'identical scene hits dragGapKey cache');

  // 4) bandClose 표시가 바뀌면 다시 잰다
  hereWidth = 340;
  view.render(baseScene({ bandClose: true }));
  assert.ok(hereReads > readsAfterValid, 'bandClose toggle invalidates dragGapKey');
  const readsAfterBand = hereReads;

  // 5) 젤리 홈(segBtns) 표시 탭이 바뀌면 다시 잰다
  hereWidth = 220;
  view.render(baseScene({
    bandClose: true,
    room: { space: 'solio', seg: { on: 'work', tabs: ['work'] }, solio: { say: '', then: '', rows: [], read: '' } },
  }));
  assert.ok(hereReads > readsAfterBand, 'segBtns visibility change invalidates dragGapKey');
});

test('launcher.mjs focus throttle skips within 5s, runs immediately for urgent auth states, and recovers on clock rollback', async () => {
  const vm = await import('node:vm');
  const src = fs.readFileSync(new URL('../renderer/launcher.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const lines = src.split('\n');
  const idx = lines.findIndex(l => l.startsWith('let lastFocusRefreshAt='));
  assert.ok(idx >= 0, 'focus throttle declaration found');
  const snippet = lines.slice(idx, idx + 2).join('\n');

  let onFocus = null, clock = 100_000, refreshes = 0, authRefreshes = 0;
  const auth = { status: 'signed-in' };
  const ctx = {
    window: { addEventListener: (ev, fn) => { if (ev === 'focus') onFocus = fn; } },
    Date: { now: () => clock },
    auth,
    refresh: () => { refreshes++; },
    refreshAuth: () => { authRefreshes++; },
  };
  vm.createContext(ctx);
  vm.runInContext(snippet, ctx);
  assert.equal(typeof onFocus, 'function');

  // 1) 첫 focus는 즉시 둘 다 실행
  onFocus();
  assert.equal(refreshes, 1); assert.equal(authRefreshes, 1);

  // 2) 5초 안 두 번째 focus(정상 로그인)는 둘 다 건너뜀
  clock += 3000; onFocus();
  assert.equal(refreshes, 1); assert.equal(authRefreshes, 1);

  // 3) error / signing-in / restoring 상태는 5초 안이라도 auth를 즉시 다시 확인
  for (const st of ['error', 'signing-in', 'restoring']) {
    auth.status = st;
    onFocus();
  }
  assert.equal(refreshes, 1); assert.equal(authRefreshes, 4);

  // 4) 시스템 시계가 뒤로 가면(elapsed < 0) 5초에 갇히지 않고 즉시 다시 읽음
  auth.status = 'signed-in';
  clock -= 60_000; onFocus();
  assert.equal(refreshes, 2); assert.equal(authRefreshes, 5);
});

test('a resting office keeps animating while a staff member is talking (talkId) and rests again after', () => {
  const w = officeWorld();
  try {
    w.floor.setScene(officeScene('resting'));
    w.floor.show(true);
    for (let i = 0; i < 200 && w.frames(); i++) w.tick(34);
    assert.equal(w.frames(), 0, 'resting office settles first');
    w.floor.talk('d:mkt-0');
    for (let i = 0; i < 60; i++) w.tick(34);
    assert.equal(w.frames(), 1, 'talking resting staff keeps office loop alive');
    assert.equal(w.floor.resting(), false);
    w.floor.talk(null);
    for (let i = 0; i < 200 && w.frames(); i++) w.tick(34);
    assert.equal(w.frames(), 0, 'office rests again once talk ends');
    assert.equal(w.floor.resting(), true);
  } finally { w.floor.dispose(); }
});
