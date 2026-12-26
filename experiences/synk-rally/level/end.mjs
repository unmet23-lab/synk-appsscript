// 끝 장면. 달린 길이 흑백의 서울 지도(../map.mjs) 위에 노란 실땀 한 줄로 놓이고, 알아들은 문장마다 등이 켜지며 그 둘레의 창에 불이 든다.
// 놓친 등은 꺼진 채로 남는다. 누르면 그 문장을 다시 들려주고, 낱말을 다 들으면 불이 든다. 점수표는 없다.
// 아래에 남은 차가 그대로 「한 번 더」 단추다. 꾹 누르면 젤리에 불이 차오른다. 공부 가운데 앉은 판이면 젤리가 앱이 건넨 말을 싣고, 「한 번 더」는 작은 글로 내려간다.
import { lay, text } from './hud.mjs';
import { H, W, chart } from '../map.mjs';
import { clamp, smooth } from '../road.mjs';
import { onPress } from '../input.mjs';

const PATIENCE = 2.5, STEP = [0, 2, 4, 7, 9, 12, 14, 16], clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;          // PATIENCE: 지도 그림을 기다려 주는 시간(초)  STEP: 등이 하나 켜질 때마다 오르는 음

export function ending(el, { lap, g, lang, calm, dict, view, sound, all, time, before, ahead, onAgain, onLeave, keyed }) {
  const t = text(lang), big = ahead || t(all ? 'next' : 'again'), box = document.createElement('div'); box.className = 'l-end';
  box.innerHTML = `<div class="l-veil"></div><header class="l-head"><span>${t('arrive')} <b>${clock(time)}</b></span>${before ? `<small>${t('last')} ${clock(before)}</small>` : ''}</header><div class="l-map"><div class="l-board"><canvas></canvas></div></div><div class="l-tell" aria-live="polite"><p class="l-ko"></p><p class="l-mean"></p></div><button type="button" class="l-again"></button>`; el.append(box);
  const frame = box.querySelector('.l-map'), tell = box.querySelector('.l-tell'), ko = tell.firstChild, mean = tell.lastChild, key = box.querySelector('.l-again'), taps = [key], map = chart(box.querySelector('.l-board'), { lap, g, calm, base: new URL('./assets/', import.meta.url), gold: true, halo: [254, 200, 40], lamp: 0.86, faint: 0.6, ready: () => size() }), { rows, level, pins } = map, call = (i) => lap.calls[rows[i].part.call];
  if (onLeave) { const b = document.createElement('button'); b.type = 'button'; b.className = 'l-out'; b.textContent = t(ahead ? 'again' : 'leave'); onPress(b, () => (ahead ? onAgain() : onLeave())); box.append(b); taps.push(b); } for (const b of taps) b.inert = true;          // 지도가 다 떠오를 때까지는 단추가 보이지 않으니 눌리지도 않는다
  let held = false, hold = 0, ask = 0, stale = true, done = false, doneAt = 0, late = 0, wide = false, now = 0, S = null, hearing = null; for (const [e, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['pointerleave', false]]) key.addEventListener(e, () => { held = v; }); key.setAttribute('aria-label', big); onPress(key, () => (ahead ? onLeave() : onAgain()));
  for (let i = Math.max(0, Math.floor((g.s - 30) / 2)); i < g.lit.length; i++) g.lit[i] = 1;          // 시청 앞은 늘 불이 켜져 있다
  view.say(big);
  function size() { if (box.inert) return; wide = el.clientWidth > el.clientHeight * 1.05; const w = Math.min(frame.clientWidth, (frame.clientHeight * W) / H); if (w > 20) map.fit(w); stale = true; }
  /** 문장과 뜻을 칸에 써넣고, 들리는 대로 밝힐 낱말들을 준다 */
  const fill = (into, i) => { const c = call(i), [a, b] = into.children, form = document.createElement('b'), says = document.createElement('span'); into.className = 'l-tell line'; a.textContent = ''; a.lang = form.lang = 'ko'; form.textContent = dict.ko(c.form); says.textContent = dict.mean(c.form); b.replaceChildren(form, says); return lay(a, c); };
  /** 글 칸은 이 판에서 가장 긴 문장과 뜻에 맞춰 미리 잡는다. 등을 누를 때마다 지도가 움찔하거나, 긴 뜻이 젤리를 덮지 않는다. 앱이 아주 긴 풀이를 건네도 지도의 자리는 남기고, 넘치는 글은 칸 안에서 밀어 읽는다 */
  function room() { tell.style.minHeight = tell.style.maxHeight = ''; const probe = tell.cloneNode(true); Object.assign(probe.style, { position: 'absolute', left: 0, right: 0, height: 'auto', minHeight: 0, visibility: 'hidden' }); probe.removeAttribute('aria-live'); box.append(probe); let top = 0; for (const i of rows.keys()) { fill(probe, i); top = Math.max(top, probe.offsetHeight); } probe.remove(); const most = Math.round((frame.clientHeight + tell.offsetHeight) * 0.46); tell.style.maxHeight = `${most}px`; tell.style.minHeight = `${Math.min(top, most)}px`; }
  let was = ''; const ro = new ResizeObserver(() => { const now = `${el.clientWidth} ${el.clientHeight}`; if (now !== was) { was = now; room(); } if (map.im) size(); }); ro.observe(frame); ro.observe(el);
  const write = (cls, k = '', m = '') => { tell.className = `l-tell ${cls}`; ko.textContent = k; mean.textContent = m; ko.lang = cls === 'note' ? lang : 'ko'; };
  /** 등 하나를 눌렀다: 그 문장을 다시 들려준다. 들리는 낱말부터 환해지고, 놓쳤던 문장이면 다 들은 뒤에 등이 켜진다 */
  function hear(i) {
    if (!done) return; map.pick(i); stale = true; const id = `${call(i).id}.0.calm`, m = S?.data.vm[id], words = fill(tell, i); tell.scrollTop = 0;
    S?.say(id, { strong: true }); hearing = { i, at: now, words, when: words.map((_, k) => m?.w[k]?.[1] ?? k * 0.32), end: (m?.d ?? words.length * 0.32) - 0.1 };
  }
  pins.className = 'l-pins'; map.names(t(all ? 'full' : 'tap'), (i) => call(i).ko, 'l-pin', hear);
  return {
    box, rows, get covered() { return false; }, get done() { return done; }, hear,
    /** 무대에 넘길 것: 눈은 차 뒤에서 조금 물러나 지도 아래(넓은 화면은 옆)에 차를 온전히 담고, 젤리는 누르는 만큼 불이 찬다 */
    get scene() { const k = calm ? (now > 1.2 ? 1 : 0) : smooth(clamp((now - 0.5) / 1.5, 0, 1)); return { front: k, from: wide ? { turn: -167, far: 10, up: 3.1, aim: 1.5, side: 2.55, fov: 34 } : { turn: -170, far: 10.6, up: 4.6, aim: 3.72, side: 0, fov: 46 }, says: 0, hold: Math.max(hold, ask), joy: false, still: smooth(clamp((now - 1.2) / 0.5, 0, 1)) }; },
    step(u, dt) {
      if (!map.im && u - late > 1.4) { late = Math.min(PATIENCE, u - 1.4); if (late === PATIENCE) { map.bare(); size(); } } now = u -= late; S = sound(); hold += ((held ? 1 : 0) - hold) * (1 - Math.exp(-dt / 0.09));
      const come = smooth(clamp((u - 1.3) / 0.7, 0, 1)); box.style.opacity = come.toFixed(3); if (!calm) frame.style.transform = come < 1 ? `scale(${(1.05 - 0.05 * come).toFixed(4)})` : ''; if (!map.im || come <= 0) return; if (come >= 1 && key.inert) for (const b of taps) b.inert = false;
      const at = clamp((u - 2.1) / Math.min(6, 1 + rows.length * 0.46), 0, 1) * rows.length, moving = map.run(at, dt, (i, ok, n) => { write(ok ? 'flash' : 'flash off', call(i).hit); if (ok) { S?.shot?.('note', { gain: 0.42 + 0.2 * level[i], rate: 2 ** (STEP[n % STEP.length] / 12), pan: (rows[i].lamp[0] / 10 - 0.5) * 0.9, len: 1.3, loose: 0 }); S?.shot?.(`lamp${i % 3}`, { gain: 0.3 }); } else S?.shot?.('pat', { gain: 0.3, rate: 0.8 }); });
      if (at >= rows.length && !done && u > 2.5 + Math.min(6, 1 + rows.length * 0.46)) { done = true; doneAt = u; box.dataset.done = '1'; pins.inert = false; write('note', t(all ? 'full' : 'tap')); S?.say(all ? 'all' : 'left', { strong: true }); if (keyed?.()) key.focus({ preventScroll: true }); }
      if (hearing) { const h = hearing, q = u - h.at; for (const [k, n] of h.words.entries()) n.classList.toggle('in', q > h.when[k]); if (q > h.end) { hearing = null; if (!(level[h.i] > 0.3)) { map.mend(h.i); S?.shot?.('note', { gain: 0.5, len: 1.3, loose: 0 }); S?.shot?.('lamp1', { gain: 0.35 }); } } }
      { const q = done && !calm ? (u - doneAt - 0.5) / 1.5 : 9; ask = q > 0 && q < 2 ? 0.34 + Math.sin((q % 1) * Math.PI) ** 2 * 0.34 : 0; }          // 길을 다 이으면 젤리의 불이 두 번 부풀어, 누르는 것임을 알린다
      if (moving || stale || (all && done && u - doneAt < 1.4)) { map.paint(at, all && done ? smooth((u - doneAt) / 1.2) : 0); stale = false; }
    },
    /** 나가는 동안 세워 둔다. 더는 눌리지도, 자리에 맞춰 다시 그려지지도 않는다 */
    still() { ro.disconnect(); box.inert = pins.inert = true; },
    close() { ro.disconnect(); map.close(); box.remove(); },
  };
}
