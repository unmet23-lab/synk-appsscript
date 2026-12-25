// 찍은 말의 몸짓 한눈에 보기: http://127.0.0.1:5531/qa/acts 문장을 누르면 움직인다. ?film=이름,이름 이면 때마다 멈춘 그림을 옆으로 늘어놓는다(&n=8 &unit=u13)
import { h } from '../../dom.mjs';
import { createActs } from '../acts.mjs';
import { inkWord, printIn, sentence } from '../paper.mjs';
import { createSound } from '../sound.mjs';

const ask = new URLSearchParams(location.search), main = document.querySelector('main'), units = await Promise.all(['u13', 'u14'].map((u) => fetch(`/units/${u}.json`).then((r) => r.json())));
await Promise.all([document.fonts.load("800 30px 'Level SUIT'", '회의'), document.fonts.load("350 30px 'Level SUIT'", '회의'), document.fonts.load("800 30px 'Level Inter'", 'A')]); const { prepare } = await import('../paper.mjs'); await prepare('/art/');
const sound = createSound({ url: '/art/foley.wav' }); sound.gather(); addEventListener('pointerdown', () => sound.open(true));
const acts = createActs({ sound, paper: { jolt() {} }, calm: () => false, buzz() {} }), asked = units.flatMap((u) => [...(u.recall ?? []), ...(u.fill ?? []), ...u.days.flatMap((d) => d.drill ?? [])]).filter((q) => q.ko?.includes('[['));
const said = (q) => (Array.isArray(q.options) ? q.options[q.answer] : q.accept?.[0]);
function lineOf(q) { const { kids, slots } = sentence(q.ko, { wide: 3 }), line = h('h1', { class: 'line', lang: 'ko' }, kids); return { line, ink() { if (slots[0]) printIn(slots[0], said(q), { ink: inkWord(said(q), parseFloat(getComputedStyle(slots[0]).fontSize), { wet: false }) }); } }; }
const film = ask.get('film'), n = Number(ask.get('n') ?? 8);
if (film !== null) {
  main.className = 'film'; main.style.setProperty('--n', n); const names = film ? film.split(',') : acts.names;
  for (const name of names) {
    const q = name.startsWith('u1') ? asked.find((x) => x.id === name) : asked.find((x) => acts.of(x).some(([a]) => a === name)); if (!q) { main.append(h('p', { vars: { 'grid-column': '1 / -1' } }, `${name}: 쓰는 문장이 없다`)); continue; }
    const list = name.startsWith('u1') ? acts.of(q) : acts.of(q).filter(([a]) => a === name).map(([a, on]) => [a, on, 0]);
    for (let i = 0; i < n; i += 1) { const { line, ink } = lineOf(q), cell = h('div', { class: 'in demo' }, h('small', {}, i ? '' : `${name} ${q.id}`), line); main.append(cell); ink(); const long = acts.freeze(line, list, 0); acts.freeze(line, list, long * (i + .35) / n); cell.querySelector('small').append(` ${(long * (i + .35) / n).toFixed(2)}`); }
  }
} else for (const q of asked.filter((x) => !ask.get('unit') || x.id.startsWith(ask.get('unit')))) { const { line, ink } = lineOf(q), cell = h('div', { class: 'in demo' }, h('small', {}, `${q.id} ${acts.of(q).map(([a, on, at]) => [a, on, at || ''].filter(Boolean).join(' ')).join(' + ')}`), line); main.append(cell); ink(); cell.addEventListener('click', () => acts.play(line, acts.of(q))); }
document.documentElement.dataset.ready = '1'; globalThis.acts = acts;
