// 젤리를 만지는 손. 누르면 들어가고, 끌면 따라오고, 떼면 출렁인다. 구슬을 누르면 한 번 튄다.
// 첫 화면에서 옆으로 밀면 장면이 바뀌고, 「직접 호흡 맞추기」를 켠 세션에서는 누르는 동안 들이마신다.
import { SESSION_STATUS } from '../core/index.mjs';

export function attachTouch(app, surface) {
  const { session, sound } = app;
  const held = new Map();
  let swipe = null;
  let breathing = null;

  /** 높은 자리를 누르면 높은 음, 낮은 자리를 누르면 낮은 음이 짧게 난다(소리를 켰을 때만) */
  function tone(y) {
    if (!app.audible()) return;
    const chord = app.protocol().audioPreset.chordHz;
    const { spot } = app.stage;
    const k = Math.min(chord.length - 1, Math.max(0, Math.floor((1 - (y - spot.crest) / (spot.ppu * 4.6)) * chord.length)));
    sound.playSoftTouch(chord[k] * (chord[k] < 90 ? 2 : 1));
  }

  surface.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const { stage } = app;
    app.wake();
    if (app.view === 'home') swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
    if (!stage) return;
    surface.setPointerCapture?.(e.pointerId);
    if (stage.overBead(e.clientX, e.clientY)) { stage.hop(4.1); app.device.buzz(6); tone(stage.spot.crest); } else if (stage.press(e.pointerId, e.clientX, e.clientY)) { held.set(e.pointerId, true); app.device.buzz(5); tone(e.clientY); }
    if (app.view === 'session') {
      const state = session.getState();
      if (state.status === SESSION_STATUS.RUNNING && sound.getTelemetry().contextState === 'suspended') sound.resume();
      if (state.touchBreathEnabled) { breathing = e.pointerId; session.setTouchHolding(true); }
    }
  });
  surface.addEventListener('pointermove', (e) => {
    if (held.has(e.pointerId)) app.stage?.drag(e.pointerId, e.clientX, e.clientY);
    else if (e.pointerType === 'mouse' && !e.buttons) app.stage?.hover(e.clientX, e.clientY);
    if (!swipe || swipe.done || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(e.clientY - swipe.y) * 1.4) { swipe.done = true; app.focusScene(app.focus + (dx < 0 ? 1 : -1)); }
  });
  surface.addEventListener('pointerleave', () => app.stage?.hover(null));
  function lift(e) {
    if (held.delete(e.pointerId)) app.stage?.release(e.pointerId);
    if (swipe && swipe.id === e.pointerId) swipe = null;
    if (breathing === e.pointerId) { breathing = null; session.setTouchHolding(false); }
  }
  window.addEventListener('pointerup', lift);
  window.addEventListener('pointercancel', lift);
  window.addEventListener('blur', () => {
    for (const id of held.keys()) app.stage?.release(id);
    held.clear();
    if (breathing !== null) { breathing = null; session.setTouchHolding(false); }
  });
}
