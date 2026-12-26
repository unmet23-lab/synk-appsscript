// 끝 장면. 달린 길이 펠트 지도(./map.mjs) 위에 실땀 한 줄로 놓이고, 알아들은 자리마다 종이등이 켜지며 그 둘레의 동네가 환해진다.
// 놓친 자리는 어두운 채로 남는다. 누르면 그 말을 다시 들려주고 뜻을 보인다. 점수표는 없다.
import { clamp, smooth } from './road.mjs';
import { WORDS, keysOf, text } from './words.mjs';
import { onPress } from './input.mjs';
import { H, W, chart } from './map.mjs';
export { WAY, sew, trace } from './map.mjs';

const PATIENCE = 2.5, NOTE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];          // PATIENCE: 지도 그림을 기다려 주는 시간(초)

export function ending(el, { lap, g, lang, calm, dict, sound, all, time, before, ahead, onAgain, onLeave, keyed }) {
  const T = text(lang), box = document.createElement('div'), clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; box.className = 'r-end'; box.innerHTML = `<div class="r-map"><canvas></canvas></div><div class="r-foot"><p class="r-line" aria-live="polite"></p><button type="button" class="r-again"></button><p class="r-time"></p></div>`; el.append(box);
  const board = box.querySelector('.r-map'), line = box.querySelector('.r-line'), btn = box.querySelector('.r-again'), foot = box.querySelector('.r-foot'), map = chart(board, { lap, g, calm, ready: () => size() }), { rows, level, pins } = map; btn.textContent = ahead || T(all ? 'next' : 'again');          // 공부 가운데 앉은 판이면 앱이 건넨 말이 큰 단추가 되고, 「한 번 더」는 그 아래 작은 글로 내려간다
  box.querySelector('.r-time').textContent = `${T('time')} ${clock(time)}${before ? `   ${T('last')} ${clock(before)}` : ''}`; onPress(btn, () => (ahead ? onLeave() : onAgain())); if (onLeave) { const b = document.createElement('button'); b.type = 'button'; b.className = 'r-out'; b.textContent = T(ahead ? 'again' : 'leave'); onPress(b, () => (ahead ? onAgain() : onLeave())); foot.append(b); } foot.inert = true;          // 글이 나타나기 전에는 글쇠로도 닿지 않는다
  let held = 0, done = false, late = 0, passedAt = 0;
  const hint = T(all ? 'full' : 'tap'), fill = (into, p) => { into.className = 'r-line word'; into.replaceChildren(...keysOf(p).map((key) => { const pair = document.createElement('span'), b = document.createElement('b'), s = document.createElement('span'); pair.className = 'r-pair'; b.className = 'r-ko'; b.textContent = WORDS[key].ko; s.textContent = dict.mean(key); pair.append(b, s); return pair; })); };          // 말과 뜻은 한 덩이라, 줄은 덩이 사이에서만 바뀐다
  /** 글 칸은 이 판에서 가장 긴 말과 뜻에 맞춰 미리 잡고, 지도는 남은 자리에 맞춘다. 등을 누를 때마다 단추가 오르내리거나 글에 덮이지 않는다 */
  function room() { const probe = document.createElement('p'); probe.style.cssText = `position:absolute;visibility:hidden;min-height:0;width:${foot.clientWidth}px`; probe.className = 'r-line'; probe.textContent = hint; foot.append(probe); const tall = () => Math.ceil(probe.getBoundingClientRect().height); let top = tall(); for (const p of new Map(rows.map((r) => [keysOf(r.part).join(), r.part])).values()) { fill(probe, p); top = Math.max(top, tall()); } probe.remove(); line.style.minHeight = `${top}px`; const s = getComputedStyle(box); return foot.offsetHeight + ['paddingTop', 'paddingBottom', 'rowGap'].reduce((n, k) => n + (parseFloat(s[k]) || 0), 6); }
  function size() { if (!foot.clientWidth || box.inert) return; const wide = el.clientWidth > el.clientHeight * 1.05, under = room(); map.fit(wide ? Math.min(el.clientWidth * 0.5, (el.clientHeight * 0.92 * W) / H) : Math.min(el.clientWidth * 0.94, ((el.clientHeight - under) * W) / H)); held = -1; }
  const ro = new ResizeObserver(() => map.im && size()); ro.observe(el);
  /** 등 하나를 눌렀다: 그 말을 다시 들려주고 뜻을 보인다 */
  function ask(i) { map.pick(i); held = -1; const p = rows[i].part, call = lap.calls[p.call], S = sound(); let n = 0; while (S?.data.vm[`${call.id}.${n}.calm`]) n++; S?.say(`${call.id}.${n ? (map.passed + i) % n : 0}.calm`, { strong: true }); fill(line, p); }
  pins.className = 'r-pins'; map.names(hint, (i) => keysOf(rows[i].part).map((q) => WORDS[q].ko).join(' '), 'r-pin', ask);
  return {
    box, get covered() { return box.dataset.on === '1' && !!map.im; }, ask, rows,
    step(u, dt) {
      if (!map.im && u - late > 1.8) { late = Math.min(PATIENCE, u - 1.8); if (late === PATIENCE) { map.bare(); size(); } } u -= late;          // 지도 그림이 아직이면 두 친구가 조금 더 기뻐하며 기다린다. 너무 늦으면 땀과 등만 놓고, 뒤늦게 온 그림은 온 때 끼운다
      const come = calm ? clamp((u - 1.9) / 0.3, 0, 1) : clamp((u - 1.9) / 0.75, 0, 1), e = 1 - (1 - come) ** 3; box.style.opacity = come > 0 ? '1' : '0'; board.style.transform = calm ? '' : `translateY(${((1 - e) * 108).toFixed(2)}%)`; box.style.background = `rgb(7 11 32 / ${e.toFixed(3)})`; if (come >= 1 && map.im) box.dataset.on = '1'; if (!map.im || come <= 0) return;
      const long = Math.min(6.2, 1.6 + rows.length * 0.21), at = clamp((u - 2.85) / long, 0, 1) * rows.length, S = sound();
      const moving = map.run(at, dt, (i, ok, n) => { if (ok) { S?.shot('note', { gain: 0.5 + 0.2 * level[i], rate: 2 ** (NOTE[n % NOTE.length] / 12), pan: (rows[i].lamp[0] / 10 - 0.5) * 0.9, len: 1.3 }); S?.shot(`lamp${i % 3}`, { gain: 0.3 }); } else S?.shot('pat', { gain: 0.35, rate: 0.8 }); }) || come < 1;
      if (at >= rows.length && !done) { done = true; passedAt = u; box.dataset.done = '1'; line.textContent = hint; S?.say(all ? 'all.0' : 'left.0', { strong: true }); foot.inert = pins.inert = false; if (keyed?.()) btn.focus({ preventScroll: true }); }
      if (moving || held !== 0 || (all && u - passedAt < 1.4)) { map.paint(at, all && done ? smooth((u - passedAt) / 1.2) : 0); held = 0; } foot.style.opacity = done ? String(smooth((u - passedAt) / 0.35).toFixed(3)) : '0';
    },
    /** 나가는 동안 세워 둔다. 더는 눌리지도, 자리에 맞춰 다시 그려지지도 않는다 */
    still() { ro.disconnect(); box.inert = pins.inert = true; },
    close() { ro.disconnect(); map.close(); box.remove(); },
  };
}
