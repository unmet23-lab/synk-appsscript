/* 서울 하루 「칸」. 고를 것도, 다 짠 하루도 세로로 선 사진 칸이다. 칸을 열고 밀고 닫는 것이 곧 고르는 일이다 */
import { PLACES, PLACE } from '../공통/places.mjs';
import * as E from '../공통/engine.mjs';
import * as W from '../공통/words.mjs';
import { sun } from '../공통/sun.mjs';
import { Wall } from '../공통/wall.mjs';
import { picture, pictureOf, ANSWER, src } from '../공통/pictures.mjs';
import { Sound } from '../공통/sound.mjs';
import { Taste } from '../공통/taste-profile.mjs';
import { fold, trip as openTrip } from '../공통/trip.mjs';
import { counter, find as findSheet, know as knowSheet } from '../공통/sheets.mjs';

const $ = s => document.querySelector(s), app = $('#app'), box = $('#wall'), say = $('#say'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wall = new Wall(box, { calm }), main = wall.row({ id: 'main' }), sound = new Sound(), taste = new Taste();
const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const wide = () => box.clientWidth >= 860;
/* 머문 시간을 너비로. 짧은 곳도 이름이 보일 만큼은 준다 */
const BASE = .42, share = (stay, avg) => BASE + (1 - BASE) * stay / avg;

/* ---------- 오늘 ---------- */
const kst = new Date(Date.now() + 9 * 3600e3), iso = d => d.toISOString().slice(0, 10), plus = n => iso(new Date(kst.getTime() + n * 864e5)), minute = kst.getUTCHours() * 60 + kst.getUTCMinutes();
const DAYS = ['일', '월', '화', '수', '목', '금', '토'], late = minute > 1080;
const S = { scene: '', t: E.blank(plus(late ? 1 : 0)), shift: late ? 1 : 0, asked: [], day: null, stops: [], level: [], hover: -1, sel: -1, changed: 0, busy: false, uid: 0, must: [], opts: [], panes: [] };
const dateText = () => { const d = new Date(`${S.t.date}T12:00:00Z`); return `${['오늘', '내일', '모레'][S.shift]} ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${DAYS[d.getUTCDay()]}요일`; };
function hours() {
  const { set } = sun(S.t.date), half = m => Math.round(m / 30) * 30, a = half(set - 45), b = half(set + 40);
  return [['t08', '아침', 540, 660], ['t13', '한낮', 660, 840], ['t16', '오후', 840, a], ['t17', '노을', a, b], ['t19', '저녁', b, Math.max(b + 60, 1200)], ['t21', '밤', Math.max(b + 60, 1200), 1320]].map(([id, name, from, to]) => ({ id, name, from, to }));
}

/* ---------- 말 ---------- */
let turning = 0;
function tell(bold, light, sub = '', does = [], quick = false) {
  const put = () => { $('#bold').innerHTML = bold; $('#light').innerHTML = light; $('#sub').innerHTML = sub; acts(does); say.classList.remove('turn'); };
  clearTimeout(turning); if (quick || calm) return put(); say.classList.add('turn'); turning = setTimeout(put, 170);
}
function acts(list) { $('#do').replaceChildren(...list.filter(Boolean).map(a => { if (a.node) return a.node; const b = make('button', a.kind || 'side', a.text); b.type = 'button'; if (a.label) b.setAttribute('aria-label', a.label); b.onclick = () => { sound.wake(); a.run(); }; return b; })); }
const num = s => `<span class="num">${s}</span>`;

/* ---------- 칸 걸기 ---------- */
function button(o, i) {
  const b = make('button', `pane${o.blank ? ' blank' : ''}`); b.type = 'button'; b.append(make('span', 'v', o.label || '')); if (o.hint) b.append(make('span', 'hint', o.hint)); if (o.at) b.prepend(make('span', 'at', o.at)); b.setAttribute('aria-label', o.say || o.label || '칸');
  b.addEventListener('click', e => { if (e.detail === 0 && !S.busy) SCENE[S.scene]?.tap?.(S.panes.indexOf(b.pane)); }); b.addEventListener('focus', () => { if (b.matches(':focus-visible')) SCENE[S.scene]?.over?.(S.panes.indexOf(b.pane)); }); wall.layer.append(b); return b;
}
/* how: 'doors' 오른쪽에서 미닫이로 들어온다, 'split' 지금 채운 사진이 여러 칸으로 갈라진다, 'cut' 바로 */
function hang(list, how = 'doors') {
  const old = main.panes, keep = old.filter(p => p.w.x > .01).sort((a, b) => b.w.x - a.w.x)[0];
  const made = list.map((o, i) => { const p = main.pane({ ...o, from: how === 'doors' ? 0 : o.w ?? 1 }); p.data = o; p.el = button(o, i); p.el.pane = p; return p; }); S.panes = made; S.hover = -1;
  if (how === 'doors') {
    for (const p of old) { p.w.to = 0; p.el?.classList.add('gone'); } main.panes = [...old, ...made];
    made.forEach((p, i) => wall.after(i * 62, () => { p.w.to = p.to; if (i % 2 === 0) sound.slide(.26); })); wall.after(made.length * 62 + 300, () => sound.tok(.8));
    wall.after(made.length * 62 + 620, () => { for (const p of old) p.el?.remove(); main.panes = main.panes.filter(p => !old.includes(p)); });
  } else {
    for (const p of old) p.el?.remove(); main.panes = made;
    if (how === 'split' && keep) { wall.lines.x = 0; wall.lines.to = 0; made.forEach((p, i) => { p.was = { pic: keep.pic, mode: 'stage', fy: .5 }; p.mix.x = 0; p.mix.to = 0; p.el.classList.add('hush'); wall.after(260 + i * 90, () => { p.mix.to = 1; sound.tick(); }); wall.after(420 + i * 90, () => p.el.classList.remove('hush')); }); wall.after(60, () => { wall.lines.to = 1; sound.slide(.3); }); wall.after(330, () => sound.tok(.7)); }
  }
  wall.go();
}
const busy = ms => { S.busy = true; wall.after(ms, () => { S.busy = false; wall.onframe(); }); };
const mini = $('#mini');
function sketch(stops) { /* 머리줄의 작은 하루. 답할 때마다 다시 짜인다 */
  mini.hidden = !stops.length; const have = [...mini.children]; stops.forEach((s, i) => { const n = have[i] || mini.appendChild(make('i')); n.className = s.id ? '' : 'blank'; n.style.flexGrow = s.leave - s.arrive; n.style.backgroundImage = s.id ? `url("${src(pictureOf(PLACE[s.id]))}")` : 'none'; }); have.slice(stops.length).forEach(n => n.remove());
}

/* ---------- 첫 장면: 경회루 한 장을 아침부터 밤까지로 가른다 ---------- */
const SCENE = {};
SCENE.time = {
  enter() {
    const list = hours(), now = Math.max(0, list.findIndex(h => minute < h.to)); const at = late ? 0 : now; S.first = Math.min(at, 3); S.last = Math.max(4, S.first); S.intro = true;
    hang(list.map((h, i) => ({ key: h.id, pic: picture(`${h.id}-${wide() ? 'l' : 'p'}`), mode: 'stage', fy: wide() ? .22 : .62, label: h.name, w: i === (late ? 5 : now) ? 1 : 0, say: `${h.name} ${W.clock(h.from)}부터 ${W.clock(h.to)}까지` })), 'cut');
    wall.shade.x = 0; wall.lines.x = 0; for (const p of S.panes) p.el.classList.add('hush'); this.word(); say.classList.add('turn');
    Promise.all(S.panes.map(p => p.pic.done)).then(() => { wall.go(); app.classList.add('ready'); wall.after(700, () => { wall.lines.to = 1; S.panes.forEach((p, i) => { p.w.k = 5.2; wall.after(i * 70, () => { p.w.to = 1; }); }); }); wall.after(1500, () => { S.intro = false; for (const p of S.panes) { p.w.k = 11; p.el.classList.remove('hush'); } wall.shade.to = 1; this.lay(); say.classList.remove('turn'); }); });
  },
  range() { const h = hours(); let from = h[S.first].from, to = h[S.last].to; if (!S.shift && from < minute + 20) from = Math.min(to - 60, Math.ceil((minute + 20) / 30) * 30); return [from, to]; },
  word(quick) {
    const [a, b] = this.range(), { set } = sun(S.t.date);
    tell('서울 하루', `${num(W.clock(a))}부터 ${num(W.clock(b))}까지`, `${W.bits('몇 가지만 고르면 서울 하루 코스를 짜 줍니다.')}<br>${W.bits(`${dateText()}, 칸을 밀어 나갈 시간을 정합니다.`)}`, [{ kind: 'main', text: '이 시간으로', run: () => this.done() }, { text: S.shift ? '오늘로' : '내일로', run: () => { if (S.shift && late) S.shift = S.shift === 1 ? 2 : 1; else S.shift = S.shift ? 0 : 1; S.t.date = plus(S.shift); sound.tok(.5); this.word(true); } }], quick);
  },
  lay() { S.panes.forEach((p, i) => { const on = i >= S.first && i <= S.last; p.w.to = (on ? 1.3 : .72) * (S.hover === i ? 1.3 : 1); p.dim.to = on ? 0 : .66; p.el.setAttribute('aria-pressed', on); }); wall.go(); },
  over(i) { if (S.intro || i === S.hover) return; S.hover = i; this.lay(); },
  tap(i) { if (S.intro) return; if (i < S.first) S.first = i; else if (i > S.last) S.last = i; else if (i === S.first && i !== S.last) S.first += 1; else if (i === S.last && i !== S.first) S.last -= 1; else if (S.first !== S.last) S.first = S.last = i; sound.tok(.6); this.lay(); this.word(true); },
  drag(a, i) { if (S.intro) return; const lo = Math.min(a, i), hi = Math.max(a, i); if (lo === S.first && hi === S.last) return; S.first = lo; S.last = hi; sound.tick(); this.lay(); this.word(true); },
  drop() { sound.tok(.6); },
  done() { [S.t.from, S.t.to] = this.range(); S.day = E.plan(S.t); sketch(S.day.stops); close((p, i) => i >= S.first && i <= S.last, () => ask()); },
};

/* 고르지 않은 칸이 닫히고 고른 칸이 벽을 채운다 */
function close(keep, then) { busy(820); S.panes.forEach((p, i) => { const on = keep(p, i); p.w.to = on ? 1 : 0; p.dim.to = 0; p.el.classList.add('gone'); }); wall.shade.to = 0; sound.slide(.36); wall.after(400, () => sound.tok()); wall.after(calm ? 60 : 560, () => { wall.shade.to = 1; then(); }); wall.go(); }

/* ---------- 묻는 장면 ---------- */
const TEXT = { area: ['가고 싶은 곳', '원하는 동네를 모두 고르세요'], do: ['하고 싶은 것', '원하는 것을 모두 고르세요'], food: ['먹고 싶은 것', '원하는 것을 모두 고르세요'], sub: ['', '무엇이 좋으세요'], mood: ['오늘의 분위기', '선을 좌우로 밀어 고르세요'], who: ['함께할 사람', '하나만 고르세요'] };
const samples = (test, t = S.t) => PLACES.filter(test).map(p => ({ p, v: E.fit(p, t).score })).sort((a, b) => b.v - a.v).slice(0, 3).map(x => x.p.name).join('\n');
function choices(q) {
  if (q === 'area') return Object.keys(E.AREA).map(k => ({ id: k, label: E.AREA[k], hint: samples(p => p.area === k && !E.cuisine(p)) })); if (q === 'do') return Object.keys(E.DO).map(k => ({ id: k, label: E.DO[k], hint: samples(p => p.kind === k) })); if (q === 'food') return Object.keys(E.FOOD).map(k => ({ id: k, label: E.FOOD[k], hint: samples(p => E.cuisine(p) === k) }));
  if (q === 'sub') return Object.entries(E.SUB[E.top(S.t.food)]).map(([k, label]) => ({ id: k, label, hint: samples(p => p.sub === k) })); if (q === 'who') return Object.keys(E.WHO).map(k => ({ id: k, label: E.WHO[k] })); return [{ id: 'quiet', label: '조용함', hint: samples(p => p.quiet >= .7 && !E.cuisine(p)) }, { id: 'lively', label: '북적임', hint: samples(p => p.quiet <= .3 && !E.cuisine(p)) }];
}
function ask(force) {
  const left = E.nextAsk(S.t, S.asked, S.day); for (const q of left) if (q.id === 'sub' && S.asked.at(-1) === 'food') q.change += 2; left.sort((a, b) => b.change - a.change);
  const q = force || left[0]; if (!q || (S.asked.length >= 3 && q.change < .9) || S.asked.length >= 5) return showDay(); S.scene = 'ask'; S.q = q.id; app.dataset.scene = 'ask'; S.opts = choices(q.id); S.level = S.opts.map(() => 0); S.must = [];
  const known = taste.known(q.id); S.opts.forEach((o, i) => { if (known[o.id]) { S.level[i] = known[o.id] > .8 ? 2 : 1; S.fromBefore = true; } }); if (!Object.keys(known).length) S.fromBefore = false;
  if (q.id === 'mood') S.level = [0, 0], S.mood = known.quiet ? .24 : known.lively ? .76 : .5;
  for (const o of S.opts) picture(ANSWER[o.id]); const split = q.id === 'sub' && S.asked.at(-1) === 'food' && Object.keys(S.t.food).length === 1;
  hang(S.opts.map(o => ({ key: o.id, pic: picture(ANSWER[o.id]), label: o.label, hint: o.hint, w: 1 })), split ? 'split' : 'doors'); busy(split ? 700 : 760); wall.after(700, () => SCENE.ask.lay()); SCENE.ask.word(); if (q.id === 'mood') wall.after(560, () => grip()); preload();
}
function preload() { const next = { do: ['food', 'mood'], food: ['sub', 'who'], mood: ['food', 'who'] }[S.q] || []; for (const g of next) for (const k of g === 'food' ? Object.keys(E.FOOD) : g === 'who' ? Object.keys(E.WHO) : g === 'mood' ? ['quiet', 'lively'] : []) picture(ANSWER[k]); }
const MOOD = ['아주 조용하게', '대체로 조용하게', '적당히', '대체로 북적이게', '아주 북적이게'];
SCENE.ask = {
  word(quick) {
    const q = S.q, any = S.level.some(Boolean) || S.must.length, [b, l] = TEXT[q], bold = q === 'sub' ? `${E.FOOD[E.top(S.t.food)]} 중에서` : q === 'mood' ? (S.mood === .5 && !S.moved ? b : MOOD[Math.min(4, Math.floor(S.mood * 5))]) : b;
    const sub = S.fromBefore ? '지난번에 저장해 둔 답을 미리 골라 놓았습니다.' : S.asked.length && S.changed ? `방금 선택으로 ${W.count(S.day.stops.length)} 곳 중 <em>${W.count(S.changed)} 곳</em>이 바뀌었습니다.` : q === 'area' ? W.bits('여러 곳을 골라도 됩니다.', '서로 먼 동네는 하루 두 곳까지만 넣습니다.') : q === 'do' ? '한 번 더 누르면 칸이 넓어지고 일정에 더 많이 넣습니다.' : '';
    tell(bold, l, sub, [q !== 'who' && { kind: 'main', text: any || q === 'mood' ? '다음' : '상관없음', run: () => this.done() }, q === 'who' && { kind: 'side', text: '상관없음', run: () => this.done() }, q === 'area' && { text: '꼭 갈 곳 찾기', run: find }, S.asked.length > 0 && { kind: 'bare', text: '바로 코스 짜기', run: () => { S.level = S.level.map(() => 0); S.skip = true; this.done(); } }], quick);
  },
  lay() {
    if (S.q === 'mood') { S.panes[0].w.to = 1 - S.mood; S.panes[1].w.to = S.mood; S.panes[0].dim.to = Math.max(0, S.mood - .5) * .9; S.panes[1].dim.to = Math.max(0, .5 - S.mood) * .9; return wall.go(); }
    const any = S.level.some(Boolean); S.panes.forEach((p, i) => { const n = S.level[i] || (p.data.must ? 1 : 0), h = S.hover === i; p.w.to = [any ? .8 : 1, 2.1, 3.5][n] * (h ? (n ? 1.05 : 1.6) : 1); p.dim.to = n || h || !any ? 0 : .52; p.zoom.to = h ? 1.025 : 1; p.el.setAttribute('aria-pressed', !!n); }); wall.go();
  },
  over(i) { if (S.q === 'mood' || i === S.hover) return; S.hover = i; if (i >= 0) sound.ctx && sound.tick(); this.lay(); },
  tap(i) {
    if (S.q === 'mood') { S.mood = i ? Math.min(.86, S.mood + .24) : Math.max(.14, S.mood - .24); S.moved = true; sound.slide(.2); sound.tok(.6, .16); this.lay(); return this.word(true); }
    if (S.q === 'who') { S.level = S.level.map((_, k) => k === i ? 2 : 0); sound.tok(.7); this.lay(); return wall.after(240, () => this.done()); }
    if (S.panes[i].data.must) { S.must = S.must.filter(id => id !== S.panes[i].data.must); const p = S.panes[i]; p.w.to = 0; p.el.classList.add('gone'); S.panes.splice(i, 1); S.level.splice(i, 1); wall.after(420, () => { p.el.remove(); main.panes = main.panes.filter(x => x !== p); }); sound.slide(.24); this.lay(); return this.word(true); }
    S.level[i] = (S.level[i] + 1) % (S.q === 'sub' || S.q === 'area' ? 2 : 3); if (S.level[i]) sound.slide(.2); sound.tok(S.level[i] ? .8 : .45, S.level[i] ? .17 : 0); this.lay(); this.word(true);
  },
  drag(a, i, x) { if (S.q === 'mood') { const m = Math.min(.88, Math.max(.12, 1 - x / wall.W)); const k = Math.floor((1 - m) * 5), was = Math.floor(S.mood * 5); S.mood = 1 - m; S.mood = Math.min(.88, Math.max(.12, S.mood)); S.moved = true; if (k !== was) sound.tick(); for (const p of S.panes) p.w.k = 30; this.lay(); this.word(true); return; } this.over(i); },
  drop(i) { if (S.q === 'mood') { sound.tok(.6); for (const p of S.panes) p.w.k = 11; return; } S.hover = -1; this.tap(i); },
  done() {
    const q = S.q, before = S.day, picks = S.opts.map((o, i) => [o.id, S.level[i]]).filter(x => x[1]), t = { ...S.t }; $('.grip')?.remove(); if (q !== 'mood') taste.clear(q);
    if (picks.length && q !== 'who') t[q] = Object.fromEntries(picks.map(([k, n]) => [k, picks.length === 1 || n === 2 ? 1 : .6])); if (q === 'who' && picks.length) t.who = picks[0][0]; if (q === 'mood' && !S.skip) t.mood = S.mood; if (S.must.length) t.must = [...S.must];
    for (const [k, n] of picks) taste.learn(q, k, 'picked', n === 2 || picks.length === 1 ? 1 : .6); if (q === 'mood' && !S.skip && Math.abs(S.mood - .5) > .1) { taste.clear('mood'); taste.learn('mood', S.mood < .5 ? 'quiet' : 'lively', 'picked', Math.abs(S.mood - .5) * 2); }
    S.t = t; S.asked.push(q); S.day = E.plan(t); S.changed = E.moved(before, S.day); sketch(S.day.stops); const end = S.skip; S.skip = false;
    const chosen = p => q === 'mood' ? p === S.panes[S.mood > .5 ? 1 : 0] : !picks.length && !S.must.length ? true : S.level[S.panes.indexOf(p)] > 0 || p.data.must; close(chosen, () => end ? showDay() : ask());
  },
};
/* 조용함과 북적임 사이의 손잡이 */
function grip() {
  $('.grip')?.remove(); const g = make('button', 'grip'); g.type = 'button'; g.innerHTML = '<svg viewBox="0 0 26 26" aria-hidden="true"><path d="M9 7l-6 6 6 6M17 7l6 6-6 6"/></svg>'; g.setAttribute('role', 'slider'); g.setAttribute('aria-label', '조용함과 북적임 사이'); g.setAttribute('aria-valuemin', 0); g.setAttribute('aria-valuemax', 100); box.append(g);
  g.onkeydown = e => { const d = { ArrowLeft: -.08, ArrowRight: .08 }[e.key]; if (!d) return; e.preventDefault(); S.mood = Math.min(.88, Math.max(.12, S.mood - d)); S.moved = true; sound.tick(); SCENE.ask.lay(); SCENE.ask.word(true); }; wall.draw(); wall.onframe();
}
wall.onframe = () => { const g = $('.grip'); if (g && S.panes?.[1]) { g.style.transform = `translate3d(${S.panes[1].x0}px,0,0)`; g.setAttribute('aria-valuenow', Math.round(S.mood * 100)); } if (S.scene === 'match') tagsAt(); tabsAt(); };
/* 밀 수 있는 자리마다 선 끝에 손잡이를 단다. 첫 장면은 고른 시간의 두 끝, 다 짠 하루는 칸 사이 */
const tabs = $('#tabs');
function tabsAt() {
  const p = S.panes || [], at = S.busy || !p.length ? [] : S.scene === 'time' && !S.intro ? [[p[S.first]?.x0, 'from'], [p[S.last]?.x1, 'to']] : S.scene === 'day' && S.sel < 0 ? p.slice(1).map((q, i) => [q.x0, i + 1]) : [];
  while (tabs.children.length < at.length) tabs.append(make('i')); [...tabs.children].forEach((n, i) => { const on = i < at.length; n.classList.toggle('on', on); if (on) { n.what = at[i][1]; n.style.transform = `translate3d(${Math.max(3, Math.min(wall.W - 3, at[i][0]))}px,0,0)`; } });
}
tabs.addEventListener('pointerdown', e => { const n = e.target.closest('i'); if (!n || S.busy || e.button) return; e.preventDefault(); sound.wake(); n.setPointerCapture(e.pointerId); n.classList.add('hold'); n.held = n.what; });
tabs.addEventListener('pointermove', e => {
  const n = e.target.closest('i'); if (!n || n.held === undefined) return; const b = box.getBoundingClientRect(), x = Math.min(wall.W - 1, Math.max(1, e.clientX - b.left)); if (S.scene === 'day') return SCENE.day.pull(n.held, x);
  if (S.scene !== 'time') return; const p = S.panes, from = n.held === 'from', mid = q => (q.x0 + q.x1) / 2; let i = from ? p.findIndex(q => x < mid(q)) : p.findLastIndex(q => x > mid(q)); if (i < 0) i = from ? p.length - 1 : 0; i = from ? Math.min(i, S.last) : Math.max(i, S.first); if (i === (from ? S.first : S.last)) return; if (from) S.first = i; else S.last = i; sound.tick(); SCENE.time.lay(); SCENE.time.word(true);
});
for (const k of ['pointerup', 'pointercancel']) tabs.addEventListener(k, e => { const n = e.target.closest('i'); if (!n || n.held === undefined) return; n.classList.remove('hold'); const was = n.held; n.held = undefined; if (S.scene === 'day') SCENE.day.rest(was); else sound.tok(.6); });

/* ---------- 다 짠 하루 ---------- */
const stopPane = s => { const p = s.id && PLACE[s.id]; return { key: s.key, pic: p ? picture(pictureOf(p)) : null, blank: !p, label: p ? p.name : '쉬는 시간', at: W.clock(s.arrive), w: 1, say: p ? `${W.clock(s.arrive)} ${p.name}` : `${W.clock(s.arrive)} 비워 둔 시간` }; };
const key = s => ({ ...s, key: s.key || `s${S.uid += 1}`, stay: s.stay ?? s.leave - s.arrive });
function showDay(how = 'doors') {
  S.scene = 'day'; app.dataset.scene = 'day'; S.sel = -1; S.stops = S.day.stops.map(s => key({ ...s, stay: s.leave - s.arrive })); $('.grip')?.remove(); const total = S.stops.reduce((n, s) => n + s.stay, 0);
  hang(S.stops.map(s => ({ ...stopPane(s), w: share(s.stay, total / S.stops.length) })), how); wall.lid.to = 1; busy(760); wall.after(700, () => SCENE.day.lay()); SCENE.day.word(); sketch(S.stops);
}
SCENE.day = {
  word(quick) {
    const st = S.stops, light = sun(S.t.date); if (!st.length) return tell('고르신 시간에는', '영업 중인 곳이 없습니다', '시간을 바꾸면 코스를 짤 수 있습니다.', [{ kind: 'main', text: '시간 바꾸기', run: restart }], quick);
    if (S.sel < 0) { const [a, b] = W.title(S.t, st), walk = st.reduce((n, s) => n + (s.go?.how === 'walk' ? s.go.min : 0), 0), ride = st.reduce((n, s) => n + (s.go && s.go.how !== 'walk' ? s.go.min : 0), 0);
      return tell(a, b, `${W.bits(`${num(W.clock(st[0].arrive))}부터 ${num(W.clock(st.at(-1).leave))}까지 ${W.count(st.filter(s => s.id).length)} 곳입니다.`, (walk || ride) && `${walk ? `걸어서 ${W.span(walk)}` : ''}${walk && ride ? ', ' : ''}${ride ? `대중교통 ${W.span(ride)}` : ''}입니다.`)}<br>${W.bits('칸을 눌러 살펴보고 선을 밀어 시간을 바꾸세요.')}`, [{ kind: 'main', text: '이대로 출발', run: trip }, { text: '답 하나만 바꾸면', run: match }], quick); }
    const s = st[S.sel], stay = { node: stepper(s) }; if (!s.id) return tell('비워 둔 시간', `${num(W.clock(s.arrive))}부터 ${W.span(s.stay)}`, '이 시간은 그대로 비워 두거나 다른 곳으로 채울 수 있습니다.', [{ kind: 'main', text: '다른 곳 넣기', run: () => this.swap(1) }, stay], quick);
    const p = PLACE[s.id], why = W.because(s, S.t, light), no = W.but(s, S.t), go = s.go ? `${W.GO[s.go.how]} ${s.go.min}분 와서 ` : '';
    tell(p.name, `${num(W.clock(s.arrive))}부터 ${W.span(s.stay)}`, `<em>${p.note}.</em> ${go}${why.join('. ')}.${no ? ` ${no}.` : ''}`, [{ kind: 'main', text: '다른 곳 보기', run: () => this.swap(1) }, { text: '빼기', run: () => this.drop0() }, stay], quick);
  },
  lay() {
    const st = S.stops, total = st.reduce((n, s) => n + s.stay, 0), n = st.length; S.panes.forEach((p, i) => { const own = share(st[i].stay, total / n), open = S.sel; p.w.to = open < 0 ? own * (S.hover === i ? 1.3 : 1) : i === open ? n * (wide() ? .46 : .6) / (1 - (wide() ? .46 : .6)) * .94 : own * (S.hover === i ? 1.35 : 1); p.dim.to = open < 0 || i === open || S.hover === i ? 0 : .5; p.zoom.to = i === open ? 1.03 : 1; p.el.querySelector('.at').textContent = W.clock(st[i].arrive); p.el.setAttribute('aria-expanded', i === open); }); sketch(st); wall.go();
  },
  over(i) { if (i === S.hover) return; S.hover = i; this.lay(); },
  tap(i) { S.sel = S.sel === i ? -1 : i; S.hover = -1; sound.slide(.24); sound.tok(.8, .2); this.lay(); this.word(); },
  time() { S.stops = E.retime(S.stops, S.t).map(s => ({ ...s, stay: s.leave - s.arrive })); },
  /* 두 칸 사이의 선을 밀면 앞 칸의 시간이 뒤 칸으로 옮겨 간다 */
  pull(e, x) { const a = S.stops[e - 1], b = S.stops[e], total = S.stops.reduce((n, s) => n + s.stay, 0), left = S.panes[e - 1].x0, avg = total / S.stops.length, m = Math.round(((x - left) / wall.W * S.stops.length - BASE) / (1 - BASE) * avg / 5) * 5, both = a.stay + b.stay, v = Math.min(both - 20, Math.max(20, m)); if (v === a.stay) return; a.stay = v; b.stay = both - v; a.mine = b.mine = true; sound.tick(); for (const p of S.panes) p.w.k = 26; this.time(); this.lay();
    tell(`${(a.id ? PLACE[a.id].name : '쉬는 시간')} ${num(v)}분`, `${(b.id ? PLACE[b.id].name : '쉬는 시간')} ${num(both - v)}분`, '', [], true); say.classList.add('pulling'); },
  rest(e) { for (const p of S.panes) p.w.k = 11; sound.tok(.7); say.classList.remove('pulling'); const s = S.stops[e - 1]; if (s.id && s.stay > PLACE[s.id].stay * 1.3) taste.learn('place', s.id, 'longer'); this.word(true); },
  more(d) { const s = S.stops[S.sel]; s.stay = Math.max(20, Math.min(300, s.stay + d)); s.mine = true; sound.tick(); this.time(); this.lay(); this.word(true); },
  /* 위아래로 밀면 같은 자리에 어울리는 다음 곳이 올라온다 */
  swap(way) {
    const i = S.sel, s = S.stops[i], p = S.panes[i]; if (i < 0 || p.next) return; s.pool = s.pool || [s.id, ...E.others(S.stops, i, S.t, 6).map(x => x.id)].filter(Boolean); if (s.pool.length < 2 && s.id) return; s.nth = ((s.nth ?? (s.id ? 0 : -1)) + way + s.pool.length) % s.pool.length; const q = PLACE[s.pool[s.nth]], pic = picture(pictureOf(q)); if (s.id) taste.learn('place', s.id, 'swapped');
    pic.done.then(() => { p.next = pic; p.way = way; p.roll.x = 0; p.roll.to = way; if (p.blank) { p.blank = false; p.el.classList.remove('blank'); } p.el.querySelector('.v').textContent = q.name; p.el.setAttribute('aria-label', q.name); s.far = Object.keys(S.t.area).length > 0 && !S.t.area[q.area]; s.id = q.id; s.role = s.role || 'see'; s.why = E.fit(q, S.t).why; s.stay = s.role === 'rest' ? s.stay : Math.max(30, Math.round(q.stay * 1.15 / 5) * 5); s.mine = false; S.stops = E.ease(S.stops, S.t); sound.page(); sound.tok(.5, .3); this.lay(); this.word(); wall.after(620, () => { p.pic = pic; p.was = null; p.next = null; p.roll.x = p.roll.to = 0; p.mode = 'own'; }); });
  },
  drop0() { const i = S.sel, s = S.stops[i], p = S.panes[i]; taste.learn('place', s.id, 'removed'); S.t.skip = [...S.t.skip, s.id]; S.stops[i] = { ...s, id: null, pool: null, nth: undefined, why: {}, role: s.role }; p.blank = true; p.el.classList.add('blank'); p.el.querySelector('.v').textContent = '쉬는 시간'; sound.slide(.3); sound.tok(.9, .24); this.time(); this.lay(); this.word(); },
};
function stepper(s) { const d = make('div', 'stay'); const a = make('button', 'sq', '−'), b = make('b', '', W.span(s.stay)), c = make('button', 'sq', '+'); a.type = c.type = 'button'; a.setAttribute('aria-label', '15분 짧게'); c.setAttribute('aria-label', '15분 길게'); a.onclick = () => SCENE.day.more(-15); c.onclick = () => SCENE.day.more(15); d.append(a, b, c); return d; }
function restart() { S.asked = []; S.t = E.blank(S.t.date); S.changed = 0; wall.lid.to = 0; mini.hidden = true; app.dataset.scene = 'time'; S.scene = 'time'; SCENE.time.enter(); }

/* ---------- 답 하나만 바꾸면: 여러 하루를 위아래로 견준다 ---------- */
function match() {
  const list = E.versus(S.t).map(r => ({ ...r, stops: r.stops.map(s => key({ ...s, stay: s.leave - s.arrive })) }));
  S.scene = 'match'; app.dataset.scene = 'match'; S.sel = -1; busy(700); const rows = list.slice(0, wide() ? 3 : 4), n = rows.length + 1; for (const p of S.panes) p.el.classList.add('gone'); wall.lid.to = 0; wall.shade.to = 1; main.h.to = 1 / n; S.rows = [{ row: main, mine: true }]; box.querySelectorAll('.tag').forEach(x => x.remove());
  rows.forEach((r, i) => { const row = wall.row({ y: 1, h: 1 / n }); row.shade = 1.3; const sum = r.stops.reduce((m, s) => m + s.stay, 0); row.set(r.stops.map(s => { const p = row.pane({ key: s.key, pic: picture(pictureOf(PLACE[s.id])), w: share(s.stay, sum / r.stops.length) }); p.pic.done.then(() => wall.go()); return p; })); wall.after(120 + i * 90, () => { row.y.to = (i + 1) / n; sound.slide(.22); }); wall.after(420 + i * 90, () => sound.tok(.6)); S.rows.push({ row, ...r }); });
  S.rows.forEach((r, i) => { const b = make('button', 'tag'); b.type = 'button'; const same = i ? r.stops.filter(s => S.stops.some(x => x.id === s.id)).length : 0; b.append(make('b', '', '')); b.firstChild.innerHTML = i ? `<i>${r.say[0]} 대신</i> ${r.say[1]}` : '지금 내 코스'; b.setAttribute('aria-label', i ? `${r.say[0]} 대신 ${r.say[1]} 코스 보기` : '지금 내 코스로 돌아가기'); b.addEventListener('click', e => { if (e.detail === 0) adopt(i); }); b.row = r.row; r.same = same; box.append(b); r.tag = b; wall.after(500 + i * 90, () => b.classList.add('on')); });
  tell('답 하나가 달라지면', '하루도 달라집니다', `${W.bits('줄마다 선택을 하나씩 바꿔 짰습니다.')}<br>${W.bits('마음에 드는 줄을 누르면 그 코스로 바뀝니다.')}`, [{ kind: 'main', text: '원래 코스로', run: () => adopt(0) }]);
}
function tagsAt() { for (const r of S.rows || []) if (r.tag) { r.tag.style.top = `${r.row.y.x * wall.H}px`; r.tag.style.height = `${r.row.h.x * wall.H}px`; } }
function adopt(i) {
  if (S.busy) return; busy(760); const r = S.rows[i], rest = S.rows.filter(x => x !== r); for (const x of S.rows) { x.tag.classList.remove('on'); wall.after(300, () => x.tag.remove()); } sound.slide(.34); sound.tok(1, .3); r.row.y.to = 0; r.row.h.to = 1; const at = S.rows.indexOf(r); rest.forEach(x => { const k = S.rows.indexOf(x); x.row.y.to = k < at ? -.3 : 1.05; }); wall.lid.to = 1;
  if (i) { S.t = r.t; S.stops = r.stops; S.day = { ...S.day, stops: r.stops }; }
  wall.after(560, () => { wall.rows = [main]; main.y.x = main.y.to = 0; main.h.x = main.h.to = 1; if (i) { for (const p of main.panes) p.el?.remove(); main.panes = r.row.panes; S.panes = main.panes; S.panes.forEach((p, k) => { const o = stopPane(S.stops[k]); p.data = o; p.el = button(o, k); p.el.pane = p; }); } else for (const p of S.panes) p.el.classList.remove('gone'); S.rows = []; S.scene = 'day'; app.dataset.scene = 'day'; SCENE.day.lay(); }); S.scene = 'day'; S.sel = -1; SCENE.day.word(); wall.go();
}
SCENE.match = { over() {}, tap() {} };

/* ---------- 덮이는 종이: 꼭 갈 곳 찾기, 알게 된 것, 길 ---------- */
addEventListener('keydown', e => { if (e.key !== 'Escape') return; const open = [...document.querySelectorAll('.sheet')].find(n => !n.hidden); if (open) fold(open); else if (S.scene === 'day' && S.sel >= 0) SCENE.day.tap(S.sel); else if (S.scene === 'match') adopt(0); });
const find = () => findSheet({ host: $('#find'), t: S.t, has: S.must, sound, pick: pin });
function pin(p) { S.must.push(p.id); const o = { key: p.id, must: p.id, pic: picture(pictureOf(p)), label: p.name, hint: p.note, w: 1, say: `꼭 갈 곳 ${p.name}` }, q = main.pane({ ...o, from: 0 }); q.data = o; q.el = button(o); q.el.pane = q; main.panes.push(q); S.panes.push(q); S.level.push(0); sound.slide(.26); sound.tok(.8, .24); q.pic.done.then(() => wall.go()); SCENE.ask.lay(); SCENE.ask.word(true); }
const know = () => knowSheet({ host: $('#know'), taste, sound });
mini.onclick = () => { sound.wake(); know(); };
const trip = () => openTrip({ host: $('#trip'), t: S.t, stops: S.stops, sound, calm, again: restart });

/* ---------- 손끝 ---------- */
let hold = null;
box.addEventListener('pointerdown', e => {
  if (S.busy || e.button) return; const hit = wall.at(e.clientX, e.clientY, e.pointerType === 'mouse' ? 9 : 16); if (!hit) return; sound.wake(); if (S.scene === 'match') { hold = { match: S.rows.findIndex(r => r.row === hit.row) }; return; }
  const inner = S.panes.indexOf(hit.row.panes[hit.i]); hold = { id: e.pointerId, i: inner, now: inner, x: e.clientX, y: e.clientY, edge: S.scene === 'day' && S.sel < 0 && hit.edge > 0 ? hit.edge : -1, moved: false, grip: !!e.target.closest?.('.grip') }; box.setPointerCapture?.(e.pointerId);
});
box.addEventListener('pointermove', e => {
  if (!hold) { if (e.pointerType !== 'mouse' || S.busy) return; const hit = wall.at(e.clientX, e.clientY, 9); if (!hit) return; const line = S.scene === 'day' && S.sel < 0 && hit.edge > 0; box.style.cursor = line ? 'ew-resize' : ''; if (S.scene !== 'match' && !line) SCENE[S.scene]?.over?.(S.panes.indexOf(hit.row.panes[hit.i])); return; }
  if (hold.match !== undefined || hold.id !== e.pointerId) return; const dx = e.clientX - hold.x, dy = e.clientY - hold.y; if (!hold.moved && Math.hypot(dx, dy) < 7) return; if (!hold.moved) hold.dir = Math.abs(dy) > Math.abs(dx) * 1.2 ? 'v' : 'h'; hold.moved = true; const b = box.getBoundingClientRect(), x = e.clientX - b.left, sc = SCENE[S.scene];
  if (hold.edge > 0) return sc.pull(hold.edge, x); if (S.scene === 'day' && S.sel >= 0 && hold.dir === 'v') { hold.dy = dy; return; } if (S.scene === 'ask' && S.q === 'mood') return sc.drag(hold.i, 0, x); const hit = wall.at(Math.min(b.right - 1, Math.max(b.left + 1, e.clientX)), b.top + b.height / 2), i = hit ? S.panes.indexOf(hit.row.panes[hit.i]) : -1; if (i < 0) return; hold.now = i; if (sc.drag) sc.drag(hold.i, i, x); else sc.over?.(i);
});
const up = e => {
  if (!hold) return; const h = hold; hold = null; if (h.match !== undefined) { if (e.type === 'pointerup' && h.match >= 0) adopt(h.match); return; } const sc = SCENE[S.scene]; if (e.type === 'pointercancel') { S.hover = -1; return sc.lay?.(); }
  if (h.edge > 0 && h.moved) return sc.rest(h.edge); if (!h.moved) { if (e.pointerType !== 'mouse') S.hover = -1; return h.grip ? null : sc.tap(h.i); } if (h.dir === 'v' && S.scene === 'day' && S.sel >= 0) { if (Math.abs(h.dy) > 36) sc.swap(h.dy < 0 ? 1 : -1); return; } if (sc.drop) return sc.drop(h.now); if (S.scene === 'day') { S.hover = -1; if (h.now !== S.sel) sc.tap(h.now); }
};
box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('pointerleave', () => { if (!hold && S.hover >= 0 && !S.busy) { SCENE[S.scene]?.over?.(-1); } });
box.addEventListener('wheel', e => { if (S.scene === 'day' && S.sel >= 0 && Math.abs(e.deltaY) > 20 && !S.wheel) { S.wheel = true; setTimeout(() => { S.wheel = false; }, 620); SCENE.day.swap(e.deltaY > 0 ? 1 : -1); } }, { passive: true });

const ear = $('#ear'); ear.onclick = () => { sound.on = !sound.on; ear.setAttribute('aria-pressed', sound.on); if (sound.on) sound.tok(); };
let was = wide(); wall.onsize = () => { if (wide() === was) return; was = wide(); if (S.scene === 'time') S.panes.forEach((p, i) => { p.pic = picture(`${hours()[i].id}-${was ? 'l' : 'p'}`); p.fy = was ? .22 : .62; p.pic.done.then(() => wall.go()); }); else SCENE[S.scene]?.lay?.(); };
sound.warm(); taste.start(); counter($('#count'), { host: $('#know'), taste, sound }); S.scene = 'time'; SCENE.time.enter(); globalThis.seoul = { S, wall, taste, trip, match, find, know, jump(t) { S.t = { ...S.t, ...t }; S.day = E.plan(S.t); S.asked = ['area', 'do', 'food']; showDay('cut'); } };
