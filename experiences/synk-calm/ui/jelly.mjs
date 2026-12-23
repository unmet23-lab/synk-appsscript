// 고르는 줄: 홈 하나 안에 흰 젤리 하나. 누른 쪽 끝이 먼저 닿고 뒤쪽 끝이 따라온다. 늘어난 만큼 납작해지고,
// 홈의 끝에 부딪히면 밖으로 넘치지 않고 통통하게 눌렸다가 제 모양으로 돌아온다.
import { createSpring } from '../stage/springs.mjs';
import { reduceMotion, run } from './soft-motion.mjs';
import { esc, clamp } from './dom.mjs';

export function jellyMarkup({ id = '', label, items, active = 0, role = 'group', itemRole = '', className = '' }) {
  return `
    <div class="jelly ${className}" ${id ? `id="${id}"` : ''} role="${role}" aria-label="${esc(label)}">
      <span class="jelly-thumb" aria-hidden="true"></span>
      ${items.map((it, i) => `<button type="button" class="jelly-btn" ${itemRole ? `role="${itemRole}"` : ''} ${it.attr || ''} data-on="${i === active}"><span data-label="${esc(it.text)}">${esc(it.text)}</span></button>`).join('')}
    </div>`;
}

export function createJelly(node) {
  const thumb = node.querySelector('.jelly-thumb');
  const left = createSpring(0);
  const right = createSpring(0);
  const press = createSpring(0, { hz: 5, zeta: 0.4 });
  let index = -1;
  let wall = [-1e4, 1e4];
  const buttons = () => Array.from(node.querySelectorAll('.jelly-btn'));

  const item = {
    step(dt) {
      left.step(dt); right.step(dt); press.step(dt);
      if (left.x < wall[0]) { left.x = wall[0]; left.v = Math.abs(left.v) * 0.3; }
      if (right.x > wall[1]) { right.x = wall[1]; right.v = -Math.abs(right.v) * 0.3; }
    },
    paint() {
      const rest = Math.max(1, right.to - left.to);
      const w = Math.max(rest * 0.5, right.x - left.x);
      const flat = clamp(Math.sqrt(rest / w), 0.8, 1.08) * (1 - press.x * 0.07);
      thumb.style.width = `${(w * (1 + press.x * 0.02)).toFixed(2)}px`;
      thumb.style.transform = `translate3d(${(left.x - w * press.x * 0.01).toFixed(2)}px, 0, 0) scaleY(${flat.toFixed(4)})`;
      return !(left.resting(0.02) && right.resting(0.02) && press.resting(2e-3));
    },
  };

  function place(i, immediate) {
    const list = buttons();
    const b = list[i];
    if (!b || !b.offsetWidth) return;
    const end = list[list.length - 1];
    wall = [list[0].offsetLeft - 2, end.offsetLeft + end.offsetWidth + 2];
    const l = b.offsetLeft;
    const r = l + b.offsetWidth;
    const first = index < 0 || !right.to;
    const forward = l > left.to;
    left.to = l; right.to = r;
    if (immediate || first || reduceMotion()) { left.jump(l); right.jump(r); press.jump(0); item.paint(); thumb.classList.add('is-on'); return; }
    const lead = forward ? right : left;
    const tail = forward ? left : right;
    lead.hz = 3.1; lead.zeta = 0.46;
    tail.hz = 2.15; tail.zeta = 0.62;
    run(item);
  }

  node.addEventListener('pointerdown', (e) => {
    if (reduceMotion() || !e.target.closest('.jelly-btn[data-on="true"]')) return;
    press.to = 1; run(item);
  });
  const lift = () => { if (press.to) { press.to = 0; run(item); } };
  node.addEventListener('pointerup', lift);
  node.addEventListener('pointerleave', lift);
  node.addEventListener('pointercancel', lift);
  new ResizeObserver(() => { if (index >= 0) place(index, true); }).observe(node);

  return {
    set(i, { immediate = false } = {}) {
      const list = buttons();
      list.forEach((b, k) => { b.dataset.on = String(k === i); });
      if (i === index && !immediate) return;
      place(i, immediate);
      index = i;
    },
    refresh() { place(index, true); },
    get index() { return index; },
  };
}
