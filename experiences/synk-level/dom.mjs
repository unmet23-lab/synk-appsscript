// 화면 마디를 만드는 도우미. 문(app.mjs)과 공부 화면(study.mjs)이 함께 쓴다.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'vars') for (const [name, v] of Object.entries(value)) el.style.setProperty(name, v);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
const SHAPES = {
  next: ['M7.5 4l6 6-6 6'], back: ['M12.5 4l-6 6 6 6'], check: ['M3.5 10.5l4.5 4.5 8.5-10'], menu: ['M3 6.25h14M3 13.75h14'], close: ['M4.5 4.5l11 11M15.5 4.5l-11 11'],
  edit: ['M12.8 4.2l3 3-8.6 8.6-3.7.7.7-3.7z'],
  play: ['M6.5 4.2v11.6l9.6-5.8z', true], stop: ['M5.5 5.5h9v9h-9z', true],
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path'), [d, solid] = SHAPES[name];
  for (const [k, v] of Object.entries({ viewBox: '0 0 20 20', 'aria-hidden': 'true', focusable: 'false', fill: solid ? 'currentColor' : 'none', stroke: solid ? 'none' : 'currentColor', 'stroke-width': '1.7' })) svg.setAttribute(k, v);
  path.setAttribute('d', d); svg.append(path);
  return svg;
}
export const button = (label, onclick, props = {}) => h('button', { type: 'button', class: 'btn', onclick, ...props }, label);
export const quiet = (label, onclick, props = {}) => button(label, onclick, { class: 'btn quiet', ...props });
export const go = (label, href, props = {}) => h('a', { class: 'btn', href, ...props }, label);
/** 검은 단추 아래에 글만 두는 둘째 길의 글. 화살표가 있어야 누르는 것으로 보인다 */
export const onward = (label) => [label, icon('next')];
export const quietLink = (label, href) => go(onward(label), href, { class: 'btn quiet' });
