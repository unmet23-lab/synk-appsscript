/* 화면을 덮는 흰 종이 한 장. 닫기, 뒤로 가기, Esc가 모두 같은 길로 닫힌다 */
import { app, make, sound, calm, city } from '../stage.mjs';
import * as nav from '../nav.mjs';

const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>', open = [];
let uid = 0;

/* head는 제목의 굵은 줄, light는 가는 줄. foot은 아래에 붙는 것들, onclose는 닫힌 뒤 한 번 불린다 */
export function sheet({ name, head = '', light = '', foot = [], onclose }) {
  const n = make('dialog', `sheet ${name}`), top = make('div', 'top'), body = make('div', 'body'), f = make('div', 'foot');
  const h = make('h2'), shut = make('button', 'shut'), ear = make('p', 'live'), id = `sheet-${uid += 1}`;
  h.id = id;
  h.tabIndex = -1;
  h.innerHTML = head;
  if (light) h.append(' ', make('span', '', light));
  n.setAttribute('aria-labelledby', id);
  shut.innerHTML = X;
  shut.setAttribute('aria-label', '닫기');
  shut.onclick = nav.back;
  n.addEventListener('cancel', e => { e.preventDefault(); nav.back(); });
  n.addEventListener('keydown', e => e.stopPropagation());
  top.append(h, shut);
  f.append(...foot.filter(Boolean));
  /* 종이가 펴진 동안 화면 읽기는 종이 안의 말만 듣는다 */
  ear.setAttribute('role', 'status');
  n.append(top, body, f, ear);
  app.append(n);
  const it = { n, h, body, foot: f, shut, onclose, close: nav.back };
  open.push(it);
  nav.push('sheet');
  n.showModal();
  /* 처음 초점은 제목에 둔다. 화면 읽기가 제목부터 읽고, 자판은 바로 다음 것으로 간다 */
  h.focus({ preventScroll: true });
  sound.page();
  /* 종이에 가린 모형은 쉬게 한다 */
  city.rested = true;
  return it;
}
nav.teach('sheet', () => {
  const it = open.pop();
  if (!it) return;
  const off = () => { it.n.close(); it.n.remove(); };
  city.rested = open.length > 0;
  if (calm()) off();
  else { it.n.classList.add('away'); setTimeout(off, 180); }
  it.onclose?.();
  city.go();
});
export const covered = () => open.length > 0;
/* 펴 둔 채 시간이 흐른 종이는 스스로 지금에 맞춘다 */
export const wake = () => open.at(-1)?.wake?.();
/* 목록을 다시 그려도 글쇠로 누르던 자리를 지킨다. 줄과 단추의 이름으로 같은 자리를 찾고, 없어졌으면 되돌리기로, 그것도 없으면 제목으로 간다 */
const called = b => `${b.closest('li')?.querySelector('b')?.textContent || ''} ${b.getAttribute('aria-label') || b.textContent}`;
export function redraw(it, draw) {
  const on = document.activeElement, was = it.n.contains(on) && on !== it.h ? called(on) : null;
  draw();
  if (was === null) return;
  const same = [...it.n.querySelectorAll('button')].find(b => called(b) === was);
  (same || it.foot.querySelector('.was button') || it.h).focus({ preventScroll: true });
}
/* 종이 안에서 쓰는 작은 것들 */
export const act = (text, kind, run) => {
  const b = make('button', kind, text);
  b.onclick = () => { sound.wake(); run(b); };
  return b;
};
export const link = (text, href, kind = '') => {
  const a = make('a', kind, text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
};
export const thumb = src => {
  const i = make('img');
  Object.assign(i, { alt: '', loading: 'lazy', decoding: 'async', src });
  return i;
};
export { X };
