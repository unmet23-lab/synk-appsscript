// 포스터 한눈에 보기: http://127.0.0.1:5531/qa/posters?from=0&many=12 (?at=.5 이면 몸짓의 그때에 멈춘 모습, ?ids=이름,이름, ?edge=22 이면 몸짓이 종이 밖으로 나가는 포스터를 세어 globalThis.cutoff에 적는다)
import { h } from '../../dom.mjs';
import { createActs } from '../acts.mjs';
import { inkLine, prepare } from '../paper.mjs';
import { setLine } from '../setting.mjs';
import { FACE, widthOf } from '../stage.mjs';
import { view } from '../view.mjs';

const ask = new URLSearchParams(location.search), main = document.querySelector('main'), THIN = FACE.replace('800', '300'), wide = (text, hot) => widthOf(text, hot ? FACE : THIN), W = 346, H = 392;
const units = await Promise.all(['u13', 'u14'].map((u) => fetch(`/units/${u}.json`).then((r) => r.json())));
await Promise.all([800, 300].map((w) => document.fonts.load(`${w} 30px 'Level SUIT'`, '회의'))); await prepare('/art/');
const acts = createActs({ sound: {}, paper: { jolt() {} }, calm: () => false, buzz() {} }), all = units.flatMap((u) => [...(u.recall ?? []), ...(u.fill ?? []), ...u.days.flatMap((d) => d.drill ?? [])]).filter((q) => q.ko?.includes('[['));
const full = (q) => q.ko.replace(/\[\[\s*(.*?)\s*\]\]/, (_, x) => `[[${x || (Array.isArray(q.options) ? q.options[q.answer] : q.accept[0])}]]`), plain = (q) => full(q).replace(/\[\[|\]\]/g, '');
const good = ask.get('ids') ? ask.get('ids').split(',').map((id) => all.find((q) => q.id === id)) : all.filter((q) => plain(q).length <= 28 && (plain(q).match(/[.?!](?=\s|$)/g) ?? []).length < 2 && !/[“”‘’"「」(),]/.test(plain(q))).slice(Number(ask.get('from') ?? 0), Number(ask.get('from') ?? 0) + Number(ask.get('many') ?? 12));
main.style.setProperty('--n', ask.get('n') ?? 4); view.k = 1; const edge = Number(ask.get('edge') ?? 0), cutoff = globalThis.cutoff = [];
/** 몸짓이 도는 동안 글자가 포스터 양옆으로 edge(px)보다 더 나간 가장 먼 거리 */
function strayOf(box, list) {
  let most = 0, when = 0; const long = acts.freeze(box, list, 0);
  for (let i = 1; i < 16; i += 1) {
    acts.freeze(box, list, long * i / 16); const c = box.querySelector('canvas.act'), left = parseFloat(c.style.left), k = c.width / parseFloat(c.style.width), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (const [from, to, far] of [[0, Math.max(0, Math.floor((-edge - left) * k)), (x) => -edge - left - x / k], [Math.ceil((W + edge - left) * k), c.width, (x) => x / k + left - W - edge]]) for (let x = from; x < to; x += 1) { let ink = 0; for (let y = 0; y < c.height; y += 1) if (d[(y * c.width + x) * 4 + 3] > 90) ink += 1; if (ink > 2 && far(x) > most) { most = far(x); when = i / 16; } }
  }
  return [most, when];
}
for (const q of good) {
  const plan = setLine(full(q), W, H, wide), box = h('div', { class: 'poster' }); main.append(h('figure', {}, h('figcaption', {}, `${q.id} ${acts.of(q).map(([a]) => a).join('+')} ${plan.bad.toFixed(1)}`), box));
  for (const row of plan.rows) { const el = inkLine(row.bits.map((b) => ({ ...b, font: b.hot ? FACE : THIN })), row.px, row.width, row.tall); el.style.top = `${row.y}px`; box.append(el); }
  if (edge) { const [far, when] = strayOf(box, acts.of(q)); if (far > .5) cutoff.push([q.id, acts.of(q).map(([a]) => a).join('+'), Math.round(far * 10) / 10, when, plain(q)]); box.closest('figure').remove(); continue; }
  if (ask.get('at')) { const long = acts.freeze(box, acts.of(q), 0); acts.freeze(box, acts.of(q), long * Number(ask.get('at'))); }
}
document.documentElement.dataset.ready = '1';
