/* 병풍에 사진 칸을 걸고, 갈라지게 하고, 닫는다 */
import { S, wall, row, sound, make, calm, busy, free, drop } from '../stage.mjs';
import { seen } from './pictures.mjs';

/* 띄어쓰기 없이 긴 이름은 이 앞에서 나눠 두 줄로 세운다 */
const JOINT = new RegExp(`(${[
  '..박물관', '..미술관', '디자인플라자', '한강공원', '한옥마을', '수산시장', '베이킹스튜디오', '잘하는집', '커리하우스', '감자탕',
  '플라스틱', '테이블', '이태리', '브라더스', '리퍼블릭', '데브라질', '7017',
].join('|')})$`);
export const stand = name => ([...name].length > 5 && !name.includes(' ') ? name.replace(JOINT, '\u200b$1') : name);

/* 이름이 서는 높이를 칸에 알려, 사진 위의 어두움이 이름의 머리까지 닿게 한다 */
const tall = new ResizeObserver(list => {
  for (const { target: v } of list) if (v.parentNode?.pane) v.parentNode.pane.rise = v.parentNode.clientHeight - v.offsetTop;
  wall.go();
});
/* 칸마다 얹는 진짜 단추. tap은 화면 읽기나 음성으로 눌렀을 때도 듣는다. 손끝으로 누른 것은 손끝 쪽에서 먼저 처리한다 */
export const touch = { at: 0 };
export function button(o, tap, over) {
  const b = make('button', 'pane');
  b.append(make('span', 'at', o.at || ''), make('span', 'v', stand(o.label)));
  if (o.hint) b.append(make('span', 'hint', o.hint));
  if (o.why !== undefined) b.append(make('span', 'why', o.why));
  b.style.setProperty('--n', [...o.label].length);
  b.setAttribute('aria-label', o.say || o.label);
  b.addEventListener('click', () => {
    if (performance.now() - touch.at < 500) return;
    sound.wake();
    free(() => tap(S.panes.indexOf(b.pane)));
  });
  b.addEventListener('focus', () => { if (over && b.matches(':focus-visible')) over(S.panes.indexOf(b.pane)); });
  wall.layer.append(b);
  tall.observe(b.querySelector('.v'));
  return b;
}
/* 칸을 만들어 단추와 짝짓는다. o는 { key, id, pic, label, hint, at, say, w } */
function pane(o, first, tap, over, hush) {
  const p = wall.pane({ ...o, ...first });
  p.id = o.id;
  if (p.pic) seen(p.pic, () => wall.go());
  p.el = button(o, tap, over);
  if (hush) p.el.classList.add('hush');
  p.el.pane = p;
  const hint = p.el.querySelector('.hint');
  if (hint) p.need = hint.offsetLeft + hint.offsetWidth + 8;
  return p;
}

/* how: rise 바닥에서 하나씩 올라선다, doors 오른쪽에서 미닫이로 들어온다, split 지금 채운 사진이 여러 칸으로 갈라진다 */
export function hang(list, how, tap, over) {
  const old = row.panes, keep = old.filter(p => p.w.x > .01).sort((a, b) => b.w.x - a.w.x)[0];
  const made = list.map(o => pane(o, { from: how === 'doors' ? 0 : o.w ?? 1, low: how === 'rise' ? 0 : 1 }, tap, over, how === 'split' && !!keep));
  S.panes = made;
  S.hover = null;
  if (how === 'doors') {
    for (const p of old) { p.w.to = 0; p.el?.classList.add('gone'); }
    row.panes = [...old, ...made];
    made.forEach((p, i) => wall.after(i * 62, () => { p.w.to = p.to; if (i % 2 === 0) sound.slide(.26); }));
    wall.after(made.length * 62 + 300, () => sound.tok(.8));
    wall.after(made.length * 62 + 620, () => drop(old));
    return wall.go();
  }
  drop(old);
  row.panes = made;
  if (how === 'rise') {
    made.forEach((p, i) => wall.after(140 + i * 78, () => { p.up.to = 1; if (i % 2 === 0) sound.slide(.3); }));
    wall.after(140 + made.length * 78 + 330, () => sound.tok(.9));
  }
  if (how === 'split' && keep) {
    made.forEach((p, i) => {
      p.was = { pic: keep.pic, mode: 'stage' };
      p.mix.x = p.mix.to = 0;
      p.el.classList.add('hush');
      wall.after(240 + i * 90, () => { p.mix.to = 1; sound.tick(); });
      wall.after(400 + i * 90, () => p.el.classList.remove('hush'));
    });
    sound.slide(.3);
    wall.after(330, () => sound.tok(.7));
  }
  wall.go();
}
/* 고르지 않은 칸이 닫히고 고른 칸이 병풍을 채운다. 다 닫히면 풀린다 */
export function close(keep) {
  busy(900);
  S.panes.forEach((p, i) => {
    p.w.to = keep(p, i) ? 1 : 0;
    p.dim.to = 0;
    p.el.classList.add('gone');
  });
  sound.slide(.36);
  wall.after(400, () => sound.tok());
  return new Promise(ok => wall.after(calm() ? 60 : 560, ok));
}
