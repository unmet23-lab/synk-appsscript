// 지난 일주일. 물결 일곱 줄이 하루씩이고 오늘이 가장 가까이 온다. 쉰 날은 잔잔한 물결이고, 쉬지 않은 날은 빈자리다. 세거나 견주지 않는다.
import { UX_COPY, getRoom } from '../core/index.mjs';
import { esc, put } from '../ui/dom.mjs';
import { createWater } from './water.mjs';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const [FIRST, LAST] = [0.1, 0.88]; // 가장 먼 물결과 오늘의 물결이 놓이는 높이

const nameOf = ({ day, ago }) => ['오늘', '어제'][ago] ?? `${DAYS[new Date(`${day}T12:00`).getDay()]}요일`;

export function mountRecords(app) {
  const body = app.root.querySelector('#recordsDrawerBody');
  body.innerHTML = '<p class="part-hint week-say"></p><div class="week"><canvas aria-hidden="true"></canvas><ul></ul></div>';
  const box = body.querySelector('.week');
  const list = box.querySelector('ul');
  const water = createWater(box.querySelector('canvas'), { still: () => app.still, buzz: (ms) => app.device.buzz(ms) });
  let shown = '';

  function lay() {
    const week = app.storage.getWeek();
    const key = JSON.stringify(week);
    if (key === shown) return;
    shown = key;
    put(body.querySelector('.week-say'), week.some((d) => d.rested) ? UX_COPY.weekRested : UX_COPY.weekEmpty);
    // 먼 물결은 촘촘하고 가까운 물결은 벌어진다
    const rows = week.map((d, i) => { const near = i / (week.length - 1); return { near, y: FIRST + (LAST - FIRST) * near ** 1.2, rested: d.rested }; });
    list.innerHTML = week.map((d, i) => {
      const rooms = d.rooms.map((id) => getRoom(id).name).join(', ');
      return `<li class="${d.rested ? 'is-rested' : ''}" style="--y:${rows[i].y.toFixed(4)};--near:${rows[i].near.toFixed(3)}"><b>${nameOf(d)}</b><span>${esc(rooms)}</span><span class="whole">${d.rested ? '쉬었어요' : '빈자리'}</span></li>`;
    }).join('');
    water.lay(rows);
  }

  // ---------------------------------------------------------------- 손끝
  // 아이폰은 세로로 쓸면 화면을 미는 줄 알고 손끝을 거둔다. 손가락은 거두지 않는 touch로 읽는다
  let was = null;
  const at = (e) => { const b = box.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const go = (e) => { const p = at(e); if (was) water.touch(...was, ...p); was = p; };
  const off = () => { was = null; water.lift(); };
  box.addEventListener('touchstart', (e) => { was = at(e.touches[0]); water.tap(...was); }, { passive: true });
  box.addEventListener('touchmove', (e) => go(e.touches[0]), { passive: true });
  for (const end of ['touchend', 'touchcancel']) box.addEventListener(end, off, { passive: true });
  box.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') water.tap(...at(e)); });
  box.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') go(e); });
  box.addEventListener('pointerleave', off);
  new ResizeObserver(() => { if (app.sheets.open === 'records') water.fit(); }).observe(box);

  return {
    open() {
      shown = '';
      lay();
      body.scrollTop = body.scrollHeight; // 낮은 화면에서는 오늘부터 보인다
      water.fit();
      water.play();
    },
    /** 펴 둔 사이에 숨이 끝났다 */
    sync: lay,
    close: () => water.rest(),
  };
}
