// 오프닝 셔터(2026-12-15 J 아키텍처 셔터 + I 공간 포털). 정본 글자 모양, 길이표, 재생 · 열림 · 멈춤 뒤 캔버스가 비는지 본다.
// requestAnimationFrame이 없는 Node에서도 열림이 타이머로 끝나 phase가 off가 되고 onDone이 불리는지 함께 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SIGNATURE_MARKS, SIGNATURE_TIMING, createOrbSignature } from '../renderer/orb-signature.mjs';

const svgD = name => /<path[^>]*\sd="([^"]+)"/.exec(fs.readFileSync(new URL(`../../docs/디자인/브랜드로고_정본_20261209/svg/${name}`, import.meta.url), 'utf8'))?.[1];
const wait = ms => new Promise(r => setTimeout(r, ms));

/* 그린 것을 적기만 하는 가짜 캔버스. clearRect 뒤에 그린 것이 없으면 비어 있는 것으로 본다 */
function fakeCanvas({ withRaf = false } = {}) {
  const log = { fills: 0, clears: 0, texts: [], dirty: false };
  const ctx = {
    fillStyle: '', font: '', textBaseline: '', textAlign: '', globalAlpha: 1,
    setTransform() {}, save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, rect() {}, clip() {},
    clearRect() { log.clears++; log.dirty = false; },
    fillRect() { log.fills++; log.dirty = true; },
    fill() { log.fills++; log.dirty = true; },
    fillText(t) { log.texts.push(t); log.dirty = true; },
    measureText() { return { width: 9 }; },
  };
  const view = { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, performance: { now: () => Date.now() }, Path2D: class { constructor(d) { this.d = d; } } };
  if (withRaf) { view.requestAnimationFrame = fn => setTimeout(fn, 16); view.cancelAnimationFrame = id => clearTimeout(id); }
  const canvas = { width: 0, height: 0, style: {}, ownerDocument: { defaultView: view }, parentElement: null, getContext: () => ctx };
  return { canvas, log };
}

test('the timing table keeps the full, quick and reduced lengths', () => {
  assert.deepEqual({ ...SIGNATURE_TIMING.full }, { line: 240, at: 140, reveal: 340, tune: 480, hold: 200, fold: 140, open: 480 });
  assert.deepEqual({ ...SIGNATURE_TIMING.quick }, { line: 90, at: 60, reveal: 130, tune: 220, hold: 70, fold: 70, open: 260 });
  const r = SIGNATURE_TIMING.reduced;
  assert.equal(r.tune + r.hold, 260, 'reduced motion is a still 260ms change');
  assert.equal(r.line + r.at + r.reveal + r.fold, 0, 'no line, rise or fold when motion is reduced');
  assert.ok(Object.isFrozen(SIGNATURE_TIMING) && Object.isFrozen(SIGNATURE_TIMING.full));
});

test('the lockup paths are the 12-09 canonical symbol and wordmark, embedded as written', () => {
  assert.equal(SIGNATURE_MARKS.symbol.d, svgD('synk-symbol-white.svg'));
  assert.equal(SIGNATURE_MARKS.wordmark.d, svgD('synk-wordmark-white.svg'));
  assert.deepEqual([...SIGNATURE_MARKS.symbol.viewBox], [0, 0, 240, 240]);
  assert.deepEqual([...SIGNATURE_MARKS.wordmark.viewBox], [-16, -16, 392.47, 121.61]);
  assert.equal(SIGNATURE_MARKS.lockup.symbolH, 1.181);
  assert.equal(SIGNATURE_MARKS.lockup.gap, 0.379);
  const src = fs.readFileSync(new URL('../renderer/orb-signature.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /fetch\(|\.svg['"]\)/, 'no fetch at run time');
});

test('play(full) draws the line, lockup and space label, fires the tick once and resolves holding the cover', async () => {
  const { canvas, log } = fakeCanvas();
  const sig = createOrbSignature(canvas);
  let ticks = 0;
  const t = Date.now();
  await sig.play('full', { spaceLabel: 'pulse', onTick: () => ticks++ });
  const took = Date.now() - t;
  assert.ok(took >= 640 && took < 1500, 'full play takes about tune + hold (' + took + 'ms)');
  assert.equal(ticks, 1);
  assert.equal(sig.phase, 'hold');
  assert.equal(sig.active, true);
  assert.equal(canvas.width, 1280); assert.equal(canvas.height, 800);
  assert.ok(log.texts.join('').includes('PULSE'), 'the space label is drawn in capitals');
  assert.equal(log.dirty, true, 'the cover stays on screen until fade');
  sig.stop();
});

test('play(quick) is shorter and reduced motion skips the tick', async () => {
  const { canvas } = fakeCanvas();
  const sig = createOrbSignature(canvas);
  let ticks = 0, t = Date.now();
  await sig.play('quick', { onTick: () => ticks++ });
  const quick = Date.now() - t;
  assert.ok(quick >= 280 && quick < 900, 'quick ' + quick + 'ms');
  assert.equal(ticks, 1);
  sig.stop();

  const r = createOrbSignature(fakeCanvas().canvas, { getReducedMotion: () => true });
  ticks = 0; t = Date.now();
  await r.play('full', { onTick: () => ticks++ });
  const still = Date.now() - t;
  assert.ok(still >= 250 && still < 800, 'reduced ' + still + 'ms');
  assert.equal(ticks, 0, 'no tick when motion is reduced');
  r.stop();
});

for (const withRaf of [false, true]) {
  test(`fade opens the shutter, calls onOpen then onDone once and leaves the canvas empty (${withRaf ? 'with' : 'without'} requestAnimationFrame)`, async () => {
    const { canvas, log } = fakeCanvas({ withRaf });
    const sig = createOrbSignature(canvas);
    await sig.play('quick');
    const calls = [];
    let lightRead = 0;
    assert.equal(sig.fade({ light: () => { lightRead++; return true; }, onOpen: () => calls.push('open'), onDone: () => calls.push('done') }), true);
    assert.equal(sig.phase, 'out');
    await wait(SIGNATURE_TIMING.quick.fold * 0.55 + SIGNATURE_TIMING.quick.open + 260);
    assert.deepEqual(calls, ['open', 'done']);
    assert.equal(lightRead, 1, 'light is read once, when the shutter opens');
    assert.equal(sig.phase, 'off');
    assert.equal(sig.active, false);
    assert.equal(log.dirty, false, 'nothing is left on the canvas');
  });
}

test('fade still finishes by timer when animation frames never come', async () => {
  const { canvas, log } = fakeCanvas({ withRaf: true });
  canvas.ownerDocument.defaultView.requestAnimationFrame = () => 1;   // 숨은 창처럼 그리기 틀이 오지 않는다
  const sig = createOrbSignature(canvas);
  let ticks = 0;
  await sig.play('quick', { onTick: () => ticks++ });
  assert.equal(ticks, 1, 'the tick still sounds once when the timer finishes the play');
  const calls = [];
  sig.fade({ onOpen: () => calls.push('open'), onDone: () => calls.push('done') });
  await wait(SIGNATURE_TIMING.quick.fold * 0.55 + SIGNATURE_TIMING.quick.open + 300);
  assert.deepEqual(calls, ['open', 'done']);
  assert.equal(sig.phase, 'off');
  assert.equal(log.dirty, false);
});

test('fade without a cover only calls onDone', () => {
  const sig = createOrbSignature(fakeCanvas().canvas);
  let done = 0;
  assert.equal(sig.fade({ onDone: () => done++ }), false);
  assert.equal(done, 1);
  assert.equal(sig.phase, 'off');
});

test('stop clears everything at once: the waiting play resolves, the canvas is empty and onDone is not called', async () => {
  const { canvas, log } = fakeCanvas();
  const sig = createOrbSignature(canvas);
  let ticks = 0;
  const p = sig.play('full', { onTick: () => ticks++ });
  assert.equal(log.dirty, true);
  sig.stop();
  assert.equal(log.dirty, false);
  assert.equal(sig.phase, 'off');
  await p;
  await wait(SIGNATURE_TIMING.full.tune + 100);
  assert.equal(ticks, 0, 'no tick after stop');
  assert.equal(log.dirty, false, 'no frame paints after stop');

  await sig.play('quick');
  let done = 0;
  sig.fade({ onDone: () => done++ });
  sig.stop();
  await wait(SIGNATURE_TIMING.quick.fold * 0.55 + SIGNATURE_TIMING.quick.open + 260);
  assert.equal(done, 0, 'a stopped shutter does not report done');
  assert.equal(sig.phase, 'off');
  assert.equal(log.dirty, false);
});

test('show(ms) paints a still frame for checking, and show() wipes it', () => {
  const { canvas, log } = fakeCanvas();
  const sig = createOrbSignature(canvas);
  assert.equal(sig.show(400, { spaceLabel: 'workspace' }), 1);
  assert.equal(log.dirty, true);
  assert.ok(log.texts.join('').includes('WORKSPACE'));
  assert.equal(sig.phase, 'off', 'a still frame is not an active play');
  assert.equal(sig.show(900, { light: true }), 1, 'a frame from the opening shutter');
  assert.equal(log.dirty, true);
  assert.equal(sig.show(), 0);
  assert.equal(log.dirty, false);
  assert.equal(sig.show('x'), 0);
});

test('without a canvas nothing throws and play still resolves', async () => {
  const sig = createOrbSignature(null);
  await sig.play('quick');
  let done = 0;
  sig.fade({ onDone: () => done++ });
  await wait(SIGNATURE_TIMING.quick.fold * 0.55 + SIGNATURE_TIMING.quick.open + 260);
  assert.equal(done, 1);
  sig.stop();
  assert.equal(sig.show(10), 1);
});

// When animation frames stall, reduced motion still observes the specified
// hold and fade durations. A replaced transition cannot finish its successor.
test('reduced shutter finishes within one extra frame even without animation frames', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { canvas, log } = fakeCanvas({ withRaf: true });
  canvas.ownerDocument.defaultView.requestAnimationFrame = () => 1;
  const sig = createOrbSignature(canvas, { getReducedMotion: () => true });
  let ticks = 0, ends = 0;
  const opts = { onTick: () => ticks++ };
  const first = sig.play('quick', opts);
  t.mock.timers.tick(100);
  const second = sig.play('full', opts);
  await first;
  t.mock.timers.tick(259);
  assert.equal(sig.phase, 'in');
  t.mock.timers.tick(17);
  assert.equal(sig.phase, 'hold');
  await second;
  assert.equal(ticks, 0);
  const fade = () => sig.fade({ onDone: () => ends++ });
  assert.equal(fade(), true);
  t.mock.timers.tick(139);
  assert.equal(sig.phase, 'out');
  sig.stop();
  const third = sig.play('quick', opts);
  t.mock.timers.tick(276);
  assert.equal(sig.phase, 'hold');
  await third;
  assert.equal(ends, 0);
  assert.equal(fade(), true);
  t.mock.timers.tick(139);
  assert.equal(sig.phase, 'out');
  t.mock.timers.tick(17);
  assert.equal(sig.phase, 'off');
  assert.equal(log.dirty, false);
  t.mock.timers.tick(1000);
  assert.equal(ends, 1);
});
