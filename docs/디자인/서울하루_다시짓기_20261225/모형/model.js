/* 서울 하루 「모형」. 종이로 지은 서울이다. 그림자를 밀어 시간을 고르고, 불을 켜 동네를 고르고, 다 짠 하루는 모형 위를 걸어 본다 */
import { PLACES, PLACE } from '../공통/places.mjs';
import * as E from '../공통/engine.mjs';
import * as W from '../공통/words.mjs';
import { sun } from '../공통/sun.mjs';
import { City, LAMP } from '../공통/city.mjs';
import { picture, pictureOf, src } from '../공통/pictures.mjs';
import { Sound } from '../공통/sound.mjs';
import { Taste } from '../공통/taste-profile.mjs';
import { fold, trip as openTrip } from '../공통/trip.mjs';
import { find as findSheet, counter } from '../공통/sheets.mjs';

const $ = s => document.querySelector(s), app = $('#app'), side = $('#side'), table = $('#table'), tags = $('#tags'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wide = () => innerWidth >= 860;
const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }, clamp = (a, b, v) => Math.max(a, Math.min(b, v)), mix = (a, b, f) => a + (b - a) * f, num = s => `<span class="num">${s}</span>`;
const city = new City(table.querySelector('canvas'), { calm, phone: !wide() }), sound = new Sound(), taste = new Taste();

/* ---------- 오늘 ---------- */
const kst = new Date(Date.now() + 9 * 3600e3), plus = n => new Date(kst.getTime() + n * 864e5).toISOString().slice(0, 10), minute = kst.getUTCHours() * 60 + kst.getUTCMinutes(), late = minute > 1080, STEP = 30;
const S = { scene: '', step: 'from', t: E.blank(plus(late ? 1 : 0)), shift: late ? 1 : 0, asked: [], day: null, stops: [], pts: [], tags: [], opts: [], on: {}, m: 600, goal: 600, pace: 9, snap: 600, cur: -1, draw: 1, play: null, hold: null, hover: null, changed: 0 };
const dateText = () => { const d = new Date(`${S.t.date}T12:00:00Z`); return `${['오늘', '내일', '모레'][S.shift]} ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`; };

/* ---------- 말 ---------- */
let turning = 0;
function tell(bold, light, sub = '', does = [], quick = false) {
  const put = () => { $('#bold').innerHTML = bold; $('#light').innerHTML = light; $('#sub').innerHTML = sub; $('#sub').hidden = !sub; $('#do').replaceChildren(...does.filter(Boolean).map(a => { const b = make('button', a.kind || 'side', a.text); b.type = 'button'; b.onclick = () => { sound.wake(); a.run(); }; return b; })); side.classList.remove('turn'); };
  clearTimeout(turning); if (quick || calm) return put(); side.classList.add('turn'); turning = setTimeout(put, 180);
}

/* 장면이 바뀔 때는 옛 말과 새 차례가 섞이지 않게 한꺼번에 바꾸고 함께 들어온다 */
let settled = 0;
function fresh() { if (calm) return true; clearTimeout(settled); side.classList.remove('fresh'); void side.offsetWidth; side.classList.add('fresh'); settled = setTimeout(() => side.classList.remove('fresh'), 1300); return true; }

/* ---------- 시각을 나타내는 자 ---------- */
const ruler = {
  n: $('#ruler'), a: 480, b: 1380, w: 1,
  set(a, b, spans = []) { Object.assign(this, { a, b, spans }); this.w = this.n.clientWidth || 1; const per = this.w / ((b - a) / 60), every = per > 46 ? 1 : per > 23 ? 2 : 3, first = Math.ceil(a / 60), h = this.n.querySelector('.hours'); h.replaceChildren(...Array.from({ length: Math.floor(b / 60) - first + 1 }, (_, i) => first + i).filter(x => (x - first) % every === 0).map(x => Object.assign(make('span', '', String(x)), { style: `left:${(x * 60 - a) / (b - a) * 100}%` }))); this.n.setAttribute('aria-valuemin', a); this.n.setAttribute('aria-valuemax', b); this.span(spans); },
  span(list) { this.n.querySelector('.spans').replaceChildren(...list.map(([x, y]) => Object.assign(make('i'), { style: `left:${(x - this.a) / (this.b - this.a) * 100}%;width:${Math.max(0, y - x) / (this.b - this.a) * 100}%` }))); },
  put(m) { this.n.querySelector('.me').style.transform = `translateX(${clamp(0, 1, (m - this.a) / (this.b - this.a)) * this.w}px)`; this.n.setAttribute('aria-valuenow', Math.round(m)); this.n.setAttribute('aria-valuetext', W.clock(m)); },
  show(on) { this.n.classList.toggle('off', !on); this.n.tabIndex = on ? 0 : -1; },
  rate() { return wide() ? (this.b - this.a) / this.w : Math.min((this.b - this.a) / this.w, 1.5); },
};

/* ---------- 카메라 자리 ---------- */
const panel = () => wide() ? side.offsetWidth : 0;
function frame(now) {
  if (!city.w) return; if (S.scene === 'day') return fitDay(now); const { w, h } = city;
  if (wide()) { const left = panel() + 34, room = w - left, k = Math.min((room - 10) / 25.8, h * .9 / 18.9); city.look(Math.min(14.33, room / 2 / k), 11.9, k, [(left + room / 2) / w, S.scene === 'time' ? .47 : .5], now); } else { const k = w / 19.2; city.look(15.15, 10.9, k, [.5, S.scene === 'time' ? clamp(.3, .37, 304 / h) : S.q === 'area' ? .39 : .325], now); }
}
function fitDay(now) { const pts = S.pts; if (!pts.length) return; wide() ? city.fit(pts, [270, 170, 130, panel() + 120], 150, now) : city.fit(pts, [172, 74, side.offsetHeight + (S.versus ? 34 : 60), 62], 104, now); }

/* ---------- 시간: 그림자를 밀어 고른다 ---------- */
const SCENE = {};
/* 그 시각에 문을 연 곳이 많은 동네일수록 밝다 */
const openAt = m => { const v = {}; let max = 1; for (const a in LAMP) { v[a] = PLACES.filter(p => p.area === a && p.close > m + 30 && p.open <= m).length; max = Math.max(max, v[a]); } for (const a in v) v[a] = .1 + .72 * v[a] / max; return v; };
SCENE.time = {
  low: () => S.step === 'to' ? S.t.from + 120 : S.shift ? 480 : Math.min(1200, Math.max(480, Math.ceil((minute + 20) / STEP) * STEP)), high: () => S.step === 'to' ? 1380 : 1200,
  enter() { S.scene = app.dataset.scene = 'time'; S.step = 'from'; S.play = null; for (const x of [$('#words'), $('#list')]) x.hidden = true; clearTags(); city.prepare([]); city.dark(null); ruler.set(480, 1380); ruler.show(true); S.pace = 9; const to = clamp(this.low(), this.high(), 600); S.snap = to; S.m = S.goal = calm ? to : 482; city.time(S.m, true); ruler.put(S.m); if (!calm) S.snap = 480; S.play = { a: 482, b: to, dur: 2.8, p: 0 }; this.word(fresh()); frame(); city.go(); },
  word(quick) {
    const { set } = sun(S.t.date), at = num(W.clock(S.snap)); if (S.step === 'from') return tell(at, '출발합니다', `${W.bits('몇 가지만 고르면 서울 하루 코스를 짜 줍니다.')}<br>${W.bits(`${dateText()}, 옆으로 밀어 떠날 시각을 정합니다.`)}`, [{ kind: 'main', text: '이때 출발하기', run: () => this.done() }, { text: S.shift ? '오늘로' : '내일로', run: () => { S.shift = S.shift ? (late ? (S.shift === 1 ? 2 : 1) : 0) : 1; S.t.date = plus(S.shift); sound.tok(.5); S.goal = clamp(this.low(), this.high(), S.goal); this.word(true); city.go(); } }], quick);
    tell(at, '돌아옵니다', `${num(W.clock(S.t.from))}부터 ${W.span(S.snap - S.t.from)} 동안입니다.${S.snap >= set ? '<br>불빛이 밝은 동네일수록 그 시각에 연 곳이 많습니다.' : ''}`, [{ kind: 'main', text: '이때 돌아오기', run: () => this.done() }, { kind: 'bare', text: '출발 시각 바꾸기', run: () => { S.step = 'from'; S.play = null; S.goal = S.t.from; S.pace = 3; this.word(); city.go(); } }], quick);
  },
  put() { const m = S.m, s = clamp(S.play ? 480 : this.low(), this.high(), Math.round(m / STEP) * STEP); if (s !== S.snap) { S.snap = s; if (S.hold || S.play) sound.tick(); this.word(true); } ruler.put(m); ruler.span(S.step === 'to' ? [[S.t.from, m]] : []); if (m > 1000) city.lampTo = { ...city.lampTo, ...openAt(m) }; else for (const a in LAMP) city.lampTo[a] = 0; },
  settle() { S.goal = S.snap; S.pace = 9; sound.tok(.5); city.go(); },
  done() {
    if (S.step === 'from') { S.t.from = S.snap; S.step = 'to'; sound.tok(.9); const to = Math.min(1380, Math.max(S.snap + 180, Math.min(1260, S.snap + 720))); this.word(); S.play = { a: S.m, b: to, dur: calm ? .01 : 2.6, p: 0 }; return city.go(); }
    S.t.to = S.snap; S.day = E.plan(S.t); sound.tok(.9); ask();
  },
};

/* ---------- 묻는 장면: 답할 때마다 동네 불이 달라진다 ---------- */
const TEXT = { area: ['어느 동네가', '좋으세요'], do: ['무엇을', '하고 싶으세요'], food: ['무엇을', '먹고 싶으세요'], sub: ['', '무엇이 좋으세요'], mood: ['어떤 하루가', '좋으세요'], who: ['누구와', '함께 가세요'] };
const WHO = { one: '혼', two: '둘', friends: '친', kid: '아' };
const choices = q => Object.entries(q === 'area' ? E.AREA : q === 'do' ? E.DO : q === 'food' ? E.FOOD : q === 'who' ? E.WHO : q === 'sub' ? E.SUB[E.top(S.t.food)] : { quiet: '조용한 하루', lively: '북적이는 하루' }).map(([id, label]) => ({ id, label }));
const suits = { do: (p, k) => p.kind === k || p.also === k, food: (p, k) => E.cuisine(p) === k, sub: (p, k) => p.sub === k, mood: (p, k) => k === 'quiet' ? p.quiet >= .65 : p.quiet <= .35, who: (p, k) => p.who.includes(WHO[k]) };
function glow() { /* 고른 일이 잘 되는 동네일수록 밝다 */
  const picks = [...Object.keys(S.on), ...(S.hover && !S.on[S.hover] ? [S.hover] : [])], v = {}, chosen = Object.keys(S.t.area); if (S.q === 'area') { for (const a in LAMP) v[a] = S.on[a] ? 1 : S.hover === a ? .46 : .06; return v; }
  for (const a in LAMP) v[a] = picks.length ? PLACES.filter(p => p.area === a && picks.some(k => suits[S.q](p, k))).length : 0;
  /* 고른 동네에 맞는 곳이 있으면 그 동네가 가장 밝고, 하나도 없으면 가까운 다른 동네가 밝아진다 */
  const hit = chosen.some(a => v[a]), max = Math.max(1, ...Object.keys(v).filter(a => !hit || S.t.area[a]).map(a => v[a])); for (const a in v) { const own = !!S.t.area[a]; v[a] = picks.length ? (v[a] ? .16 + .84 * Math.min(1, v[a] / max) ** .9 : .04) * (own || !hit ? 1 : .2) : own ? .8 : .12; } return v;
}
function shine() { const v = glow(); city.light(v); for (const b of tags.querySelectorAll('.town')) { const a = b.dataset.area; b.setAttribute('aria-pressed', !!(S.q === 'area' && S.on[a])); } }
function ask(force) {
  const left = E.nextAsk(S.t, S.asked, S.day); for (const q of left) if (q.id === 'sub' && S.asked.at(-1) === 'food') q.change += 2; left.sort((a, b) => b.change - a.change); const q = force ? { id: force, change: 9 } : left[0]; if (!q || (!force && ((S.asked.length >= 3 && q.change < .9) || S.asked.length >= 5))) return showDay();
  const enter = S.scene !== 'ask'; S.scene = app.dataset.scene = 'ask'; S.q = q.id; app.dataset.q = q.id; S.opts = choices(q.id); S.on = {}; S.hover = null; S.play = null; ruler.show(false); city.dark(1); const known = taste.known(q.id); for (const o of S.opts) if (known[o.id]) S.on[o.id] = 1; S.before = Object.keys(S.on).length > 0; clearTags(); if (q.id === 'area') towns();
  setTimeout(() => { const box = $('#words'); box.hidden = q.id === 'area'; box.replaceChildren(...(q.id === 'area' ? [] : S.opts).map(o => { const b = make('button', '', o.label); b.type = 'button'; b.setAttribute('aria-pressed', !!S.on[o.id]); b.onclick = () => pick(o.id, b); b.onpointerenter = e => { if (e.pointerType === 'mouse') { S.hover = o.id; shine(); } }; b.onpointerleave = () => { S.hover = null; shine(); }; return b; })); }, calm || enter ? 0 : 180); SCENE.ask.word(enter && fresh()); shine(); frame();
}
SCENE.ask = {
  word(quick) {
    const q = S.q, any = Object.keys(S.on).length, [b, l] = TEXT[q], bold = q === 'sub' ? `${E.FOOD[E.top(S.t.food)]} 중에서` : b;
    const sub = S.before ? '지난번에 저장해 둔 답을 미리 골라 놓았습니다.' : S.asked.length && S.changed ? `방금 선택으로 ${W.count(S.day.stops.length)} 곳 중 <em>${W.count(S.changed)} 곳</em>이 바뀌었습니다.` : q === 'area' ? '끌리는 동네를 누르세요. 여러 곳도 됩니다.' : q === 'do' || q === 'food' ? '맞는 곳이 많은 동네일수록 밝아집니다.' : '';
    tell(bold, l, sub, [{ kind: q === 'who' ? 'side' : 'main', text: any ? '다음' : '상관없음', run: () => this.done() }, q === 'area' && { text: '꼭 갈 곳 찾기', run: find }, S.asked.length > 0 && { kind: 'bare', text: '바로 코스 짜기', run: () => { S.on = {}; S.skip = true; this.done(); } }], quick);
  },
  done() {
    const q = S.q, before = S.day, picks = Object.keys(S.on), t = { ...S.t }; if (q !== 'mood' || picks.length) taste.clear(q); if (picks.length && !['who', 'mood'].includes(q)) t[q] = Object.fromEntries(picks.map(k => [k, 1])); if (q === 'who' && picks.length) t.who = picks[0]; if (q === 'mood' && picks.length) t.mood = picks.length > 1 ? .5 : picks[0] === 'quiet' ? .12 : .88;
    for (const k of picks) taste.learn(q, k, 'picked', 1); S.t = t; S.asked.push(q); S.day = E.plan(t); S.changed = E.moved(before, S.day); const end = S.skip; S.skip = false; sound.tok(.8); end ? showDay() : ask();
  },
};
function pick(id, b) {
  if (S.q === 'who') { S.on = { [id]: 1 }; for (const x of $('#words').children) x.setAttribute('aria-pressed', x === b); sound.tok(.8); shine(); return setTimeout(() => SCENE.ask.done(), 420); }
  if (S.on[id]) delete S.on[id]; else if (S.q === 'mood') { S.on = { [id]: 1 }; for (const x of $('#words').children) x.setAttribute('aria-pressed', x === b); } else S.on[id] = 1; b.setAttribute('aria-pressed', !!S.on[id]); sound.tok(S.on[id] ? .9 : .4); S.hover = null; shine(); SCENE.ask.word(true);
}
/* 동네 이름표. 불 자리에서 조금 비켜 선다 */
const OFF = { jongno: [6, -34, 0], seochon: [-6, -22, 1], euljiro: [14, 2, 0], seongsu: [0, -36, .5], hongdae: [0, -36, .5], hannam: [0, 30, .5], gangnam: [0, 30, .5], jamsil: [0, 32, .5], yeouido: [0, 34, .5] };
function towns() { for (const a in LAMP) { const b = make('button', 'town', city.w >= 1600 ? E.AREA[a] : W.SHORT[a]); b.type = 'button'; b.dataset.area = a; b.onclick = () => pick(a, b); b.onpointerenter = e => { if (e.pointerType === 'mouse') { S.hover = a; shine(); } }; b.onpointerleave = () => { S.hover = null; shine(); }; tags.append(b); setTimeout(() => b.classList.add('show'), calm ? 0 : 420); } }
function clearTags() { tags.replaceChildren(); S.tags = []; }

/* ---------- 다 짠 하루: 모형 위를 걸어 본다 ---------- */
const key = s => ({ ...s, stay: s.stay ?? s.leave - s.arrive });
function showDay() {
  S.scene = app.dataset.scene = 'day'; $('#words').hidden = true; S.stops = S.day.stops.map(key); if (!S.stops.length) { S.scene = app.dataset.scene = 'none'; city.dark(1); return tell('고르신 시간에는', '영업 중인 곳이 없습니다', '시간을 바꾸면 코스를 짤 수 있습니다.', [{ kind: 'main', text: '시간 바꾸기', run: restart }], fresh()); }
  S.cur = -1; S.draw = 0; build(); const a = S.stops[0].arrive, b = S.stops.at(-1).leave; S.m = 484; S.goal = a; S.pace = 2.4; city.time(484, true); city.light(lamps()); city.fly = 2.4; city.dark(null); ruler.show(true); SCENE.day.word(fresh()); sound.slide(.5); frame();
  clearTimeout(S.wait); S.wait = setTimeout(() => { city.fly = 0; S.tags.forEach((g, i) => setTimeout(() => { g.classList.add('show'); sound.tick(); }, i * 110)); S.drawing = true; city.go(); if (!calm) S.wait = setTimeout(() => { if (S.scene !== 'day' || S.hold) return; S.play = { a: S.m, b, dur: 1.6 + S.stops.length * 1.05, p: 0, end: () => { S.play = { a: b, b: a + 1, dur: 1.5, p: 0 }; city.go(); } }; city.go(); }, 1500); }, calm ? 60 : 1500);
}
const lamps = () => Object.fromEntries(Object.keys(LAMP).map(k => [k, S.pts.areas.includes(k) ? .9 : .1]));
/* 자리, 이름표, 차례, 시각 자를 지금 하루에 맞춘다 */
function build() {
  const st = S.stops; S.pts = st.map(s => city.spot(s.id)); S.pts.areas = [...new Set(st.map(s => PLACE[s.id].area))]; city.prepare(S.pts.areas.slice(0, 3), st[0].arrive, st.at(-1).leave); clearTags(); const a = Math.floor(st[0].arrive / 60) * 60, b = Math.ceil(st.at(-1).leave / 60) * 60; app.dataset.scene = 'day'; ruler.set(a, b, st.map(s => [s.arrive, s.leave]));
  S.tags = st.map((s, i) => { const p = PLACE[s.id], g = make('div', 'stop'), stem = make('i'), b = make('button'), card = make('div', 'card'), u = make('u'); b.type = 'button'; b.append(make('b', '', W.clock(s.arrive)), make('em', '', p.name)); b.onclick = () => goto(i); u.style.backgroundImage = `url("${src(pictureOf(p))}")`; card.append(u); g.append(stem, card, b); g.button = b; g.stem = stem; tags.append(g); return g; });
  const list = $('#list'), light = sun(S.t.date); list.hidden = !!S.versus; list.replaceChildren(...st.map((s, i) => { const p = PLACE[s.id], li = make('li'), b = make('button'), d = make('div'), no = W.but(s, S.t); li.style.setProperty('--i', i); b.type = 'button'; b.append(make('time', '', W.clock(s.arrive)), make('b', '', p.name), make('small', '', s.go ? `${W.GO[s.go.how]} ${s.go.min}분` : '')); const say = make('p'); say.innerHTML = W.bits(...[p.note, ...W.because(s, S.t, light), no].filter(Boolean).map(x => `${x}.`)); d.append(say); b.onclick = () => goto(i);
    const acts = make('div', 'acts'), act = (text, way) => { const x = make('button', '', text); x.type = 'button'; x.dataset.way = way; x.onclick = e => { sound.wake(); SCENE.day[way](i); if (!e.detail) $('#list').children[S.row]?.querySelector(`[data-way=${way}]`)?.focus({ preventScroll: true }); }; acts.append(x); }; act('다른 곳 보기', 'swap'); if (st.length > 2) act('빼기', 'drop'); d.append(acts); li.append(b, d); return li; }));
}
function goto(i) { S.play = null; clearTimeout(S.wait); S.goal = S.stops[i].arrive + Math.min(12, S.stops[i].stay / 3); S.pace = 3.4; city.ahead(S.goal); S.drawing = true; sound.wake(); sound.tok(.6); for (const g of S.tags) g.classList.add('show'); city.go(); }
/* 이름표가 서로 겹치지 않게 줄기 길이와 좌우를 고른다. 앞쪽부터 짧게 세운다 */
function arrange() {
  const c = city.camTo || city.cam, at = city.atTo, L = panel() + 12, R = city.w - 10, T = wide() ? 84 : 58, done = [], pts = S.pts.map((p, i) => ({ i, p: city.put(...p, c, at), g: S.tags[i] }));
  for (const o of [...pts].sort((a, b) => b.p[1] - a.p[1])) { const w = o.g.button.offsetWidth, h = o.g.button.offsetHeight, [x, y] = o.p; let best = null, cost = 1e9; for (const [k, stem] of [h + 14, h + 40, h + 66, h + 94, h + 124, h + 156, h + 190].entries()) for (const left of [false, true]) { const r = [left ? x - w : x, y - stem, left ? x : x + w, y - stem + h]; let v = k * 1.1 + (left ? .3 : 0); if (r[0] < L || r[2] > R) v += 60; if (r[1] < T) v += 40; for (const q of done) if (r[0] < q[2] + 6 && r[2] > q[0] - 6 && r[1] < q[3] + 4 && r[3] > q[1] - 4) v += 30; for (const q of pts) if (q !== o && q.p[0] > r[0] - 3 && q.p[0] < r[2] + 3 && q.p[1] > r[1] && q.p[1] - 60 < r[3]) v += 1.6; if (v < cost) { cost = v; best = { r, stem, left }; } }
    /* 설 자리가 없는 이름표는 겹쳐 세우지 않고 점만 남긴다 */ const lost = cost >= 30; if (!lost) done.push(best.r); o.g.classList.toggle('lost', lost); o.g.classList.toggle('left', best.left); o.g.stem.style.height = `${best.stem}px`; o.g.button.style.cssText = `${best.left ? 'right' : 'left'}:0;bottom:${best.stem - h}px`; o.g.rect = best.r; o.g.at = o.p; }
}
/* 시각 m에 어디 있는가: 머무는 곳 번호와, 옮기는 길이면 얼마나 왔는지 */
function where(m) { const st = S.stops; for (let i = 0; i < st.length; i += 1) { if (i && m < st[i].arrive) return { i, f: clamp(0, 1, (m - st[i - 1].leave) / Math.max(1, st[i].arrive - st[i - 1].leave)), going: true }; if (m <= st[i].leave || i === st.length - 1) return { i, f: 1 }; } return { i: 0, f: 1 }; }
/* 걷는 길은 바닥에 붙은 실, 타는 길은 공중에 걸린 실 */
function path(i, f) { const a = S.pts[i - 1], b = S.pts[i], ride = S.stops[i].go?.how !== 'walk', far = Math.hypot(b[0] - a[0], b[1] - a[1]); return [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f) + .03 + (ride ? Math.sin(Math.PI * f) * Math.min(1.5, .1 + far * .2) : 0)]; }
function follow() {
  const at = where(S.m), now = at.going ? -1 : at.i, row = at.i; ruler.put(S.m); if (now === S.cur && row === S.row) return; if (now !== S.cur && now >= 0) S.play ? sound.tick() : sound.page(); S.cur = now; S.row = row; [...$('#list').children].forEach((li, i) => { li.classList.toggle('on', i === row); li.firstChild.setAttribute('aria-expanded', i === row); }); if (wide()) reveal(row); if (S.drawing || calm) hush();
}
/* 차례가 길어 다 안 보이면 지금 줄이 보이는 데까지만 민다 */
function reveal(i) { clearTimeout(S.seek); S.seek = setTimeout(() => { const l = $('#list'), li = l.children[i]; if (!li || l.scrollHeight <= l.clientHeight + 1) return; const a = li.offsetTop - l.offsetTop, b = a + li.offsetHeight; if (b > l.scrollTop + l.clientHeight) l.scrollTo({ top: b - l.clientHeight, behavior: calm ? 'auto' : 'smooth' }); else if (a < l.scrollTop) l.scrollTo({ top: a, behavior: calm ? 'auto' : 'smooth' }); }, 480); }
function hush() { const n = S.cur, g = S.tags[n], half = wide() ? 76 : 42, tall = wide() ? 230 : 126; S.tags.forEach((x, i) => { x.classList.toggle('now', i === n); const r = x.rect, c = g?.at; x.classList.toggle('hush', !!(g && i !== n && r && r[0] < c[0] + half + 4 && r[2] > c[0] - half - 4 && r[1] < c[1] - 10 && r[3] > c[1] - tall)); x.style.zIndex = i === n ? 50 : ''; }); }
SCENE.day = {
  word(quick) {
    const st = S.stops, [a, b] = W.title(S.t, st), walk = st.reduce((n, s) => n + (s.go?.how === 'walk' ? s.go.min : 0), 0), ride = st.reduce((n, s) => n + (s.go && s.go.how !== 'walk' ? s.go.min : 0), 0);
    tell(`${a} `, b, wide() ? `${num(W.clock(st[0].arrive))}부터 ${num(W.clock(st.at(-1).leave))}까지 ${W.count(st.length)} 곳입니다.<br>${walk ? `걸어서 ${W.span(walk)}` : ''}${walk && ride ? ', ' : ''}${ride ? `대중교통 ${W.span(ride)}` : ''}입니다.` : '', [{ kind: 'main', text: '이대로 출발', run: trip }, { text: '답 하나만 바꾸면', run: () => SCENE.versus.enter() }], quick);
  },
  hold() { S.play = null; clearTimeout(S.wait); S.drawing = true; S.draw = 1; for (const g of S.tags) g.classList.add('show'); },
  swap(i = S.row ?? 0) {
    this.hold(); const s = S.stops[i]; s.pool = s.pool || [s.id, ...E.others(S.stops, i, S.t, 6).map(x => x.id)]; if (s.pool.length < 2) return; s.nth = ((s.nth ?? 0) + 1) % s.pool.length; const q = PLACE[s.pool[s.nth]]; taste.learn('place', s.id, 'swapped'); picture(pictureOf(q)); s.far = Object.keys(S.t.area).length > 0 && !S.t.area[q.area]; s.id = q.id; s.why = E.fit(q, S.t).why; s.stay = Math.max(30, Math.round(q.stay * 1.1 / 5) * 5); sound.page(); this.again(i);
  },
  drop(i = S.row ?? 0) { this.hold(); const s = S.stops[i]; taste.learn('place', s.id, 'removed'); S.t.skip = [...S.t.skip, s.id]; S.stops.splice(i, 1); sound.slide(.3); this.again(Math.min(i, S.stops.length - 1)); },
  again(i) { S.stops = E.ease(S.stops, S.t); S.cur = S.row = -1; build(); for (const g of S.tags) g.classList.add('show'); S.goal = S.stops[i].arrive + 5; S.pace = 6; city.ahead(S.goal); frame(); arrange(); this.word(true); follow(); city.go(); },
};
/* ---------- 답 하나만 바꾸면: 같은 모형 위에 다른 하루를 얹어 본다 ---------- */
function lay({ t, stops }) { S.t = t; S.stops = stops.map(key); S.cur = S.row = -1; S.draw = 0; S.drawing = true; build(); S.m = S.goal = clamp(S.stops[0].arrive, S.stops.at(-1).leave, S.m); city.light(lamps()); frame(); setTimeout(() => S.tags.forEach((g, i) => setTimeout(() => g.classList.add('show'), calm ? 0 : i * 70)), calm ? 0 : 420); city.go(); }
SCENE.versus = {
  enter() {
    SCENE.day.hold(); S.versus = true; app.dataset.versus = 'true'; S.rows = [{ t: S.t, stops: S.stops }, ...E.versus(S.t).slice(0, innerHeight < 720 ? 3 : 4)]; S.nth = 0; $('#list').hidden = true; const box = $('#others'); box.hidden = false;
    box.replaceChildren(...S.rows.map((r, i) => { const b = make('button'), n = make('b'); b.type = 'button'; b.style.setProperty('--i', i); b.setAttribute('aria-pressed', !i); for (const s of r.stops) { const x = make('i'); x.style.flexGrow = s.leave - s.arrive; x.style.backgroundImage = `url("${src(pictureOf(PLACE[s.id]))}")`; b.append(x); } n.innerHTML = i ? `<span>${r.say[0]} 대신</span> ${r.say[1]}` : '지금 내 코스'; b.append(n); b.onclick = () => this.show(i); return b; })); sound.page(); this.word(fresh()); frame(); arrange(); hush();
  },
  word(quick) { tell('답 하나가 달라지면', '하루도 달라집니다', '줄을 누르면 모형 위의 길이 바뀝니다.', S.nth ? [{ kind: 'main', text: '이 코스로 바꾸기', run: () => this.leave(true) }, { text: '원래 코스로', run: () => this.leave() }] : [{ kind: 'main', text: '원래 코스로', run: () => this.leave() }], quick); },
  show(i) { if (i === S.nth) return; S.nth = i; [...$('#others').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); sound.wake(); sound.slide(.26); sound.tok(.8, .2); lay(S.rows[i]); this.word(true); },
  leave(keep) { S.versus = false; delete app.dataset.versus; $('#others').hidden = true; if (!keep && S.nth) lay(S.rows[0]); else { $('#list').hidden = false; S.cur = S.row = -1; follow(); } S.day = { ...S.day, stops: S.stops }; sound.tok(.9); SCENE.day.word(fresh()); frame(); arrange(); hush(); },
};
const trip = () => { SCENE.day.hold(); openTrip({ host: $('#trip'), t: S.t, stops: S.stops, sound, calm, again: restart, dark: city.night > .5 }); };
const find = () => findSheet({ host: $('#find'), t: S.t, has: S.t.must, sound, pick: p => { S.t = { ...S.t, must: [...S.t.must, p.id] }; S.on[p.area] = 1; sound.tok(.9); shine(); SCENE.ask.word(true); $('#sub').innerHTML = `<em>${W.josa(p.name, '을')}</em> 꼭 넣겠습니다.`; } });
function restart() { S.asked = []; S.t = E.blank(S.t.date); S.changed = 0; S.draw = 1; SCENE.time.enter(); }

/* ---------- 매 순간 ---------- */
const ease = p => p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
city.tick = dt => {
  city.browTo = S.scene === 'day' ? 92 : 0;
  if (S.scene !== 'time' && S.scene !== 'day') return false; let more = false;
  if (S.play) { const p = S.play; p.p = Math.min(1, p.p + dt / p.dur); S.m = S.goal = mix(p.a, p.b, ease(p.p)); more = true; if (p.p === 1) { S.play = null; p.end?.(); } } else if (Math.abs(S.goal - S.m) > .15) { S.m += (S.goal - S.m) * (1 - Math.exp(-dt * S.pace)); more = true; } else S.m = S.goal;
  if (S.scene === 'day' && S.drawing && S.draw < 1) { S.draw = Math.min(1, S.draw + dt / 1.3); more = true; if (S.draw === 1) hush(); }
  city.minute = city.minuteTo = S.m; S.scene === 'time' ? SCENE.time.put() : follow(); return more;
};
let night = null, desk = '';
city.over = (ctx, c) => {
  /* 글자는 바탕이 밝으면 검게, 어두우면 희게. 둘 다 잘 읽히는 회색에서 바꾼다 */
  const [r, g, b] = c.paper, gray = r * .2126 + g * .7152 + b * .0722, n = gray < (night ? 123 : 113); if (n !== night) { night = n; app.dataset.night = n; } const rgb = `rgb(${c.paper.join(', ')})`; if (rgb !== desk) { desk = rgb; document.documentElement.style.setProperty('--desk', rgb); $('meta[name=theme-color]').content = rgb; }
  if (S.scene === 'ask' && S.q === 'area') for (const b of tags.children) { const a = b.dataset.area, [x, y] = c.put(...c.spot(`@${a}`)), [dx, dy, side] = OFF[a], w = b.w || (b.w = b.offsetWidth), k = wide() ? 1 : .8; b.style.transform = `translate(${x + dx * k - w * side}px, ${y + dy * k - 22}px)`; }
  if (S.scene !== 'day' || !S.pts.length) return; const moving = c.camTo && Math.abs(c.camTo.k - c.cam.k) > .5; if (!S.tags[0]?.rect && c.camTo) arrange(); S.tags.forEach((g, i) => { const [x, y] = c.put(...S.pts[i]); g.style.left = `${x}px`; g.style.top = `${y}px`; });
  const ink = n ? '#fff' : '#0a0a0a', at = where(S.m), legs = S.pts.length - 1, full = S.draw * legs; ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (i, a, b, w) => { if (b <= a) return; ctx.lineWidth = w; ctx.beginPath(); for (let q = 0; q <= 22; q += 1) { const [x, y] = c.put(...path(i, mix(a, b, q / 22))); q ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.lineWidth = w + 3; ctx.strokeStyle = n ? 'rgba(20,20,22,.42)' : 'rgba(255,255,255,.62)'; ctx.stroke(); ctx.lineWidth = w; ctx.strokeStyle = ink; ctx.stroke(); };
  for (let i = 1; i <= legs; i += 1) { line(i, 0, clamp(0, 1, full - (i - 1)), wide() ? 1.6 : 1.3); if (S.draw === 1) line(i, 0, i < at.i ? 1 : i === at.i ? at.f : 0, wide() ? 4 : 3); }
  ctx.fillStyle = ink; S.pts.forEach((p, i) => { if (i > full + .01) return; const [x, y] = c.put(...p); ctx.beginPath(); ctx.arc(x, y, wide() ? 3.4 : 2.8, 0, 7); ctx.fill(); });
  if (S.draw > .02) { const [x, y] = c.put(...(at.i && at.f < 1 ? path(at.i, at.f) : S.pts[at.i])); ctx.beginPath(); ctx.arc(x, y, wide() ? 9 : 7.5, 0, 7); ctx.fillStyle = '#fed027'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#0a0a0a'; ctx.stroke(); }
  if (moving) return;
};
city.onsize = () => { ruler.set(ruler.a, ruler.b, ruler.spans); for (const b of tags.children) b.w = 0; if (S.scene === 'time' && S.step === 'to') ruler.span([[S.t.from, S.m]]); ruler.put(S.m); frame(true); if (S.scene === 'day') { arrange(); hush(); } };

/* ---------- 손끝 ---------- */
function grab(e, onRuler) { if (e.button || (S.scene !== 'time' && S.scene !== 'day')) return; sound.wake(); const el = e.currentTarget; el.setPointerCapture(e.pointerId); S.play = null; if (S.scene === 'day') SCENE.day.hold(); S.hold = { id: e.pointerId, x: e.clientX, m: S.m, moved: onRuler }; city.held = true; if (onRuler) { const r = ruler.n.getBoundingClientRect(); S.hold.m = ruler.a + (e.clientX - r.left) / r.width * (ruler.b - ruler.a); S.hold.exact = true; slide(e); } }
function slide(e) { const h = S.hold; if (!h || h.id !== e.pointerId) return; const dx = e.clientX - h.x; if (!h.moved && Math.abs(dx) < 5) return; h.moved = true; const lo = S.scene === 'time' ? SCENE.time.low() : S.stops[0].arrive, hi = S.scene === 'time' ? SCENE.time.high() : S.stops.at(-1).leave; S.goal = clamp(lo, hi, h.m + dx * (h.exact ? (ruler.b - ruler.a) / ruler.w : ruler.rate())); S.pace = 22; city.go(); }
function drop(e) { const h = S.hold; if (!h || h.id !== e.pointerId) return; S.hold = null; city.held = false; if (h.moved && S.scene === 'time') SCENE.time.settle(); city.go(); }
for (const [n, on] of [[table, false], [ruler.n, true]]) { n.addEventListener('pointerdown', e => { if (!e.target.closest('button')) grab(e, on); }); n.addEventListener('pointermove', slide); n.addEventListener('pointerup', drop); n.addEventListener('pointercancel', drop); }
/* 휠을 굴려도 하루가 흐른다. 차례가 길어 안에서 밀리는 자리는 그대로 둔다 */
let rolled = 0; addEventListener('wheel', e => {
  if ((S.scene !== 'time' && S.scene !== 'day') || e.ctrlKey || e.target.closest('.sheet')) return; const l = e.target.closest('#list'); if (l && l.scrollHeight > l.clientHeight + 1) return; e.preventDefault(); S.play = null; if (S.scene === 'day') SCENE.day.hold();
  const [lo, hi] = S.scene === 'time' ? [SCENE.time.low(), SCENE.time.high()] : [S.stops[0].arrive, S.stops.at(-1).leave]; S.goal = clamp(lo, hi, S.goal + (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * .32); S.pace = 10; city.go(); clearTimeout(rolled); if (S.scene === 'time') rolled = setTimeout(() => SCENE.time.settle(), 180);
}, { passive: false });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { const open = [...document.querySelectorAll('.sheet')].find(n => !n.hidden); if (open) fold(open); else if (S.versus) SCENE.versus.leave(); return; } if ([...document.querySelectorAll('.sheet')].some(n => !n.hidden)) return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return;
  if (S.scene === 'time') { e.preventDefault(); S.play = null; S.goal = clamp(SCENE.time.low(), SCENE.time.high(), Math.round(S.goal / STEP) * STEP + d * STEP); S.pace = 9; sound.tick(); city.go(); } else if (S.scene === 'day') { e.preventDefault(); SCENE.day.hold(); goto(clamp(0, S.stops.length - 1, (S.row ?? 0) + d)); }
});
const ear = $('#ear'); ear.onclick = () => { sound.on = !sound.on; ear.setAttribute('aria-pressed', sound.on); if (sound.on) sound.tok(); };

sound.warm(); taste.start(); counter($('#mini'), { host: $('#know'), taste, sound });
city.open(calm ? 600 : 482).then(() => { SCENE.time.enter(); frame(true); app.dataset.ready = 'true'; });
globalThis.seoul = { S, city, taste, ruler, ask, trip, showDay, SCENE, jump(t) { S.t = { ...S.t, ...t }; S.day = E.plan(S.t); S.asked = ['area', 'do', 'food']; showDay(); } };
