// 벽: 하루를 마칠 때마다 내가 고른 문장이 한 장씩 걸린다. 그림이 아니라 문장만 남기고 볼 때 다시 짠다. 펼치면 그 말이 제 뜻대로 움직인다.
import { dayLong, dayOf } from '../copy.mjs';
import { h } from '../dom.mjs';
import { fill, paint, plainOf, save } from './poster.mjs';

const KEY = 'synk.level.posters';
export const hung = (keep) => { try { const all = JSON.parse(keep.get(KEY)); return Array.isArray(all) ? all.filter((p) => typeof p?.ko === 'string' && p.on) : []; } catch { return []; } };
/** 오늘 것을 건다. 같은 날은 새것으로 바꾼다 */
export function hang(keep, poster) { keep.set(KEY, JSON.stringify([...hung(keep).filter((p) => p.on !== poster.on), poster].slice(-120))); }

export function createWall(k) {
  const { T, ui } = k;
  const show = (p) => {
    const day = dayLong(p.on, ui.lang), n = T('k_day_n', { n: p.n }), box = h('div', { class: 'poster', role: 'img', 'aria-label': plainOf(p.ko) }), move = (late = 0) => k.acts.play(box, k.acts.of(p), { late });
    k.open(T('k_wall'), null, [h('div', { class: 'big' }, h('button', { type: 'button', class: 'page', onclick: () => move() }, box, h('span', { class: 'imprint', lang: ui.lang }, h('b', {}, day), h('span', {}, n)))), h('button', { type: 'button', class: 'keep', lang: ui.lang, onclick: () => { k.sound.play('key'); save(p.ko, { day, n, title: T('k_wall') }); } }, T('k_keep'))], null, true, ui.lang);
    fill(box, p.ko); move(.55);
  };
  return async function wall() {
    k.where = ['wall']; k.back = () => k.jump('today'); k.bar({ close: () => k.jump('today'), dark: true });
    const all = hung(k.keep).reverse(), grid = h('div', { class: 'wall' }, all.map((p) => h('button', { type: 'button', 'aria-label': `${dayOf(p.on, ui.lang)} ${plainOf(p.ko)}`, onclick: () => show(p) }, paint(p.ko, { X: 380 }), h('span', { lang: ui.lang }, dayOf(p.on, ui.lang)))));
    await k.lay(h('section', { class: 'sheet s-wall', tabindex: '-1' }, h('div', { class: 'in' }, h('h1', { lang: ui.lang }, T('k_wall'), h('span', {}, T('k_wall_n', { n: all.length }))), grid)), 'tall', { dark: true });
    await k.go(T('k_to_today')); return ['today'];
  };
}
