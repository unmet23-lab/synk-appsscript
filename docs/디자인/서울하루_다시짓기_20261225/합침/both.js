/* 서울 하루, 모형과 칸을 합친 판.
   언제와 어디는 종이 서울에서, 무엇을은 사진에서 고른다. 다 짠 하루는 모형 위의 길과 사진이 한 시계로 함께 흐른다.
   색은 고른 것과 지금 있는 곳(가는 동안에는 가는 곳)에만 남고 나머지는 종이처럼 흑백으로 물러난다 */
import { PLACES, PLACE } from '../공통/places.mjs';
import * as E from '../공통/engine.mjs';
import * as W from '../공통/words.mjs';
import { sun } from '../공통/sun.mjs';
import { City, LAMP } from '../공통/city.mjs';
import { picture, pictureOf, ANSWER } from '../공통/pictures.mjs';
import { Sound } from '../공통/sound.mjs';
import { Taste } from '../공통/taste-profile.mjs';
import { fold, trip as openTrip } from '../공통/trip.mjs';
import { find as findSheet, counter } from '../공통/sheets.mjs';
import { Screen } from './screen.mjs';

const $ = s => document.querySelector(s), app = $('#app'), side = $('#side'), table = $('#table'), tags = $('#tags'), wire = $('#wire'), clock = $('#clock');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wide = () => innerWidth >= 860;
const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const clamp = (a, b, v) => Math.max(a, Math.min(b, v)), mix = (a, b, f) => a + (b - a) * f, num = s => `<span class="num">${s}</span>`, name = s => PLACE[s.id].name;
const city = new City(table.querySelector('canvas'), { calm, phone: !wide() }), wall = new Screen($('#screen'), { calm }), main = wall.row(), sound = new Sound(), taste = new Taste();

/* ---------- 오늘 ---------- */
const kst = new Date(Date.now() + 9 * 3600e3), plus = n => new Date(kst.getTime() + n * 864e5).toISOString().slice(0, 10), minute = kst.getUTCHours() * 60 + kst.getUTCMinutes(), late = minute > 1080, STEP = 30;
const S = { scene: '', step: 'from', q: '', t: E.blank(plus(late ? 1 : 0)), shift: late ? 1 : 0, asked: [], past: [], day: null, stops: [], pts: [], tags: [], opts: [], panes: [], rows: [], on: {}, hover: null, mood: .5, m: 600, goal: 600, pace: 9, snap: 600, cur: -1, row: -1, sel: -1, draw: 1, drawTo: 1, play: null, hold: null, changed: 0, busy: false, all: false, uid: 0, tall: '' };
const dateText = () => { const d = new Date(`${S.t.date}T12:00:00Z`); return `${['오늘', '내일', '모레'][S.shift]} ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`; };

/* ---------- 말 ---------- */
let turning = 0, settled = 0;
function press(a) { if (a.node) return a.node; const b = make('button', a.kind || 'side', a.text); b.type = 'button'; b.onclick = () => { sound.wake(); a.run(); }; return b; }
function tell(bold, light, sub = '', does = [], quick = false) {
  const put = () => { $('#bold').innerHTML = bold; $('#light').innerHTML = light; $('#sub').innerHTML = sub; $('#sub').hidden = !sub; $('#do').replaceChildren(...does.filter(Boolean).map(press)); side.classList.remove('turn'); };
  clearTimeout(turning); if (quick || calm) return put(); side.classList.add('turn'); turning = setTimeout(put, 180);
}
/* 장면이 바뀔 때는 옛 말과 새 말이 섞이지 않게 한꺼번에 바꾸고 함께 들어온다 */
function fresh() { if (calm) return true; clearTimeout(settled); side.classList.remove('fresh'); void side.offsetWidth; side.classList.add('fresh'); settled = setTimeout(() => side.classList.remove('fresh'), 1300); return true; }

/* ---------- 시각을 고르는 자 ---------- */
const ruler = {
  n: $('#ruler'), a: 480, b: 1380, w: 1,
  set(a, b) { Object.assign(this, { a, b }); this.w = this.n.clientWidth || 1; const per = this.w / ((b - a) / 60), every = per > 46 ? 1 : per > 23 ? 2 : 3, first = Math.ceil(a / 60); this.n.querySelector('.hours').replaceChildren(...Array.from({ length: Math.floor(b / 60) - first + 1 }, (_, i) => first + i).filter(x => (x - first) % every === 0).map(x => Object.assign(make('span', '', String(x)), { style: `left:${(x * 60 - a) / (b - a) * 100}%` }))); this.n.setAttribute('aria-valuemin', a); this.n.setAttribute('aria-valuemax', b); },
  span(list) { this.n.querySelector('.spans').replaceChildren(...list.map(([x, y]) => Object.assign(make('i'), { style: `left:${(x - this.a) / (this.b - this.a) * 100}%;width:${Math.max(0, y - x) / (this.b - this.a) * 100}%` }))); },
  put(m) { this.n.querySelector('.me').style.transform = `translateX(${clamp(0, 1, (m - this.a) / (this.b - this.a)) * this.w}px)`; this.n.setAttribute('aria-valuenow', Math.round(m)); this.n.setAttribute('aria-valuetext', W.clock(m)); },
  show(on) { this.n.classList.toggle('off', !on); this.n.tabIndex = on ? 0 : -1; },
  rate() { return wide() ? (this.b - this.a) / this.w : Math.min((this.b - this.a) / this.w, 1.5); },
};

/* ---------- 자리: 병풍의 키와 카메라 ---------- */
const panel = () => wide() ? side.offsetWidth : 0, say = () => wide() ? 0 : parseFloat(getComputedStyle(app).getPropertyValue('--say')) || 252;
const TALL = { ask: h => wide() ? h : (h - say()) * .57, day: h => wide() ? clamp(230, 380, h * .36) : (h - say()) * .42, many: h => wide() ? clamp(330, 580, h * .6) : (h - say()) * (h < 700 ? .56 : .64) };
function stand(kind, now) { S.tall = app.dataset.tall = kind; wall.left = panel(); wall.foot.to = say(); wall.tall.to = TALL[kind](wall.sh); if (now || calm) for (const s of [wall.tall, wall.foot]) { s.x = s.to; s.v = 0; } app.style.setProperty('--tall', `${wall.tall.to}px`); wall.go(); }
function frame(now) {
  if (!city.w) return; if (S.scene === 'day') return fitDay(now); const { w, h } = city;
  /* 사진이 서 있는 동안 모형은 왼쪽 위로, 휴대폰에서는 위로 비켜선다 */
  if (S.scene === 'ask' && S.q !== 'area') { const pts = S.draft?.to; if (!pts?.length) return wide() ? city.look(15.2, 10.4, panel() / 18.8, [panel() / 2 / w, (76 + h - 350) / 2 / h], now) : city.look(15.15, 10.4, w / 19.2, [.5, (54 + h - say() - TALL.ask(h)) / 2 / h], now); return wide() ? city.fit(pts, [128, w - panel() + 64, 392, 64], 58, now) : city.fit(pts, [92, 64, say() + TALL.ask(h) + 34, 64], 44, now); }
  if (wide()) { const left = panel() + 34, room = w - left, k = Math.min((room - 10) / 25.8, h * .9 / 18.9); city.look(Math.min(14.33, room / 2 / k), 11.9, k, [(left + room / 2) / w, S.scene === 'time' ? .47 : .5], now); } else { const time = S.scene === 'time', k = time ? Math.min(w / 19.2, (h - 340) / 18.9) : w / 19.2; city.look(w / k > 27 ? 14.33 : 15.15, 10.9, k, [.5, time ? clamp(.3, .37, (h - 300) / 2 / h + .04) : .39], now); }
}
function fitDay(now) { if (!S.pts.length) return; const low = say() + TALL[S.versus ? 'many' : 'day'](city.h), room = city.h - low, big = wide(); city.fit(S.pts, big ? [clamp(96, 168, room * .34), 120, low + clamp(30, 70, room * .14), panel() + 96] : [clamp(64, 112, room * .38), 56, low + clamp(18, 48, room * .16), 56], big ? 150 : 104, now); }

/* ---------- 시간: 그림자를 밀어 고른다 ---------- */
const SCENE = {};
/* 그 시각에 문을 연 곳이 많은 동네일수록 밝다 */
const openAt = m => { const v = {}; let max = 1; for (const a in LAMP) { v[a] = PLACES.filter(p => p.area === a && p.close > m + 30 && p.open <= m).length; max = Math.max(max, v[a]); } for (const a in v) v[a] = .1 + .72 * v[a] / max; return v; };
SCENE.time = {
  low: () => S.step === 'to' ? S.t.from + 120 : S.shift ? 480 : Math.min(1200, Math.max(480, Math.ceil((minute + 20) / STEP) * STEP)), high: () => S.step === 'to' ? 1380 : 1200,
  enter(step = 'from') {
    S.scene = app.dataset.scene = 'time'; S.q = app.dataset.q = ''; S.step = step; S.play = null; S.versus = false; S.draft = null; $('#here').hidden = true; clearTags(); sink(); city.prepare([]); city.light({}); city.dark(null); ruler.set(480, 1380); ruler.show(true); S.pace = 9;
    if (step === 'to') { S.snap = S.m = S.goal = S.t.to; city.time(S.m, true); this.word(fresh()); frame(); return city.go(); }
    const to = clamp(this.low(), this.high(), 600); S.snap = to; S.m = S.goal = calm ? to : 482; city.time(S.m, true); ruler.put(S.m); if (!calm) S.snap = 480; S.play = { a: 482, b: to, dur: 2.8, p: 0 }; this.word(fresh()); frame(); city.go();
  },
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

/* ---------- 병풍에 칸 걸기 ---------- */
const busy = ms => { S.busy = true; wall.forget('busy'); wall.after(ms, () => { S.busy = false; }, 'busy'); };
function button(o) {
  const b = make('button', 'pane'); b.type = 'button'; b.append(make('span', 'v', o.label)); if (o.hint) b.append(make('span', 'hint', o.hint)); if (o.at) b.prepend(make('span', 'at', o.at)); b.style.setProperty('--n', [...o.label].length); b.setAttribute('aria-label', o.say || o.label);
  b.addEventListener('click', e => { if (e.detail === 0 && !S.busy) SCENE[S.scene].tap(S.panes.indexOf(b.pane)); }); b.addEventListener('focus', () => { if (b.matches(':focus-visible') && S.scene === 'ask') SCENE.ask.over(S.panes.indexOf(b.pane)); }); wall.layer.append(b); return b;
}
const drop = list => { for (const p of list) p.el?.remove(); main.panes = main.panes.filter(p => !list.includes(p)); };
/* how: rise 바닥에서 하나씩 올라선다, doors 오른쪽에서 미닫이로 들어온다, split 지금 채운 사진이 여러 칸으로 갈라진다 */
function hang(list, how) {
  const old = main.panes, keep = old.filter(p => p.w.x > .01).sort((a, b) => b.w.x - a.w.x)[0];
  const made = list.map(o => { const p = wall.pane({ ...o, from: how === 'doors' ? 0 : o.w ?? 1, low: how === 'rise' ? 0 : 1 }); p.id = o.id; p.pic?.done.then(() => wall.go()); p.el = button(o); p.el.pane = p; const hint = p.el.querySelector('.hint'); if (hint) p.need = hint.offsetLeft + hint.offsetWidth + 8; return p; }); S.panes = made; S.hover = null;
  if (how === 'doors') {
    for (const p of old) { p.w.to = 0; p.el?.classList.add('gone'); } main.panes = [...old, ...made]; made.forEach((p, i) => wall.after(i * 62, () => { p.w.to = p.to; if (i % 2 === 0) sound.slide(.26); })); wall.after(made.length * 62 + 300, () => sound.tok(.8)); wall.after(made.length * 62 + 620, () => drop(old));
  } else {
    drop(old); main.panes = made; if (how === 'rise') { made.forEach((p, i) => wall.after(140 + i * 78, () => { p.up.to = 1; if (i % 2 === 0) sound.slide(.3); })); wall.after(140 + made.length * 78 + 330, () => sound.tok(.9)); }
    if (how === 'split' && keep) { made.forEach((p, i) => { p.was = { pic: keep.pic, mode: 'stage', fy: .5 }; p.mix.x = p.mix.to = 0; p.el.classList.add('hush'); wall.after(240 + i * 90, () => { p.mix.to = 1; sound.tick(); }); wall.after(400 + i * 90, () => p.el.classList.remove('hush')); }); sound.slide(.3); wall.after(330, () => sound.tok(.7)); }
  }
  wall.go();
}
/* 고르지 않은 칸이 닫히고 고른 칸이 병풍을 채운다 */
function close(keep, then) { busy(900); S.panes.forEach((p, i) => { p.w.to = keep(p, i) ? 1 : 0; p.dim.to = 0; p.el.classList.add('gone'); }); $('.grip')?.remove(); sound.slide(.36); wall.after(400, () => sound.tok()); wall.after(calm ? 60 : 560, then); }
/* 병풍이 바닥 아래로 내려간다 */
function sink() { const old = main.panes; S.panes = []; S.tall = ''; delete app.dataset.tall; $('.grip')?.remove(); wall.lid.to = 0; old.forEach((p, i) => { p.el?.classList.add('gone'); wall.after(i * 44, () => { p.up.to = 0; }); }); if (old.length) { sound.slide(.34); wall.after(old.length * 44 + 640, () => drop(old)); } }

/* ---------- 묻는 장면: 동네는 모형에서, 나머지는 사진에서. 답할 때마다 동네 불이 달라진다 ---------- */
const TEXT = { area: ['어느 동네가', '좋으세요'], do: ['무엇을', '하고 싶으세요'], food: ['무엇을', '먹고 싶으세요'], sub: ['', '무엇이 좋으세요'], mood: ['어떤 하루가', '좋으세요'], who: ['누구와', '함께 가세요'] };
const MOOD = ['아주 조용한', '조용한', '적당히 붐비는', '북적이는', '아주 북적이는'], WHO = { one: '혼', two: '둘', friends: '친', kid: '아' };
const suits = { do: (p, k) => p.kind === k || p.also === k, food: (p, k) => E.cuisine(p) === k, sub: (p, k) => p.sub === k, mood: (p, k) => k === 'quiet' ? p.quiet >= .65 : p.quiet <= .35, who: (p, k) => p.who.includes(WHO[k]) };
/* 좁은 칸에는 이름이 짧은 곳만 보기로 든다 */
const samples = test => PLACES.filter(p => test(p) && (wide() || p.name.length <= 7)).map(p => ({ p, v: E.fit(p, S.t).score })).sort((a, b) => b.v - a.v).slice(0, 3).map(x => x.p.name).join('\n');
const HINT = { do: k => samples(p => suits.do(p, k)), food: k => samples(p => suits.food(p, k)), sub: k => samples(p => suits.sub(p, k)), mood: k => samples(p => !E.cuisine(p) && suits.mood(p, k)) };
const choices = q => Object.entries(q === 'area' ? E.AREA : q === 'do' ? E.DO : q === 'food' ? E.FOOD : q === 'who' ? E.WHO : q === 'sub' ? E.SUB[E.top(S.t.food)] : { quiet: '조용함', lively: '북적임' }).map(([id, label]) => ({ id, label, hint: HINT[q]?.(id) }));
const side5 = () => clamp(0, 4, Math.floor(S.mood * 5)), chosen = () => S.q === 'mood' ? (S.mood < .4 ? ['quiet'] : S.mood > .6 ? ['lively'] : []) : Object.keys(S.on);
/* 고른 일이 잘 되는 동네일수록 밝다 */
function glow() {
  const picks = [...chosen(), ...(S.hover && !S.on[S.hover] && S.q !== 'mood' ? [S.hover] : [])], v = {}, own = Object.keys(S.t.area); if (S.q === 'area') { for (const a in LAMP) v[a] = S.on[a] ? 1 : S.hover === a ? .46 : .06; return v; }
  for (const a in LAMP) v[a] = picks.length ? PLACES.filter(p => p.area === a && picks.some(k => suits[S.q](p, k))).length : 0;
  /* 고른 동네에 맞는 곳이 있으면 그 동네가 가장 밝고, 하나도 없으면 가까운 다른 동네가 밝아진다 */
  const hit = own.some(a => v[a]), max = Math.max(1, ...Object.keys(v).filter(a => !hit || S.t.area[a]).map(a => v[a])); for (const a in v) { const mine = !!S.t.area[a]; v[a] = picks.length ? (v[a] ? .16 + .84 * Math.min(1, v[a] / max) ** .9 : .04) * (mine || !hit ? 1 : .2) : mine ? .8 : .12; } return v;
}
function shine() { const v = glow(), pick = S.q === 'area'; city.light(v); for (const b of tags.querySelectorAll('.town')) { const a = b.dataset.area; b.classList.toggle('small', !pick); b.classList.toggle('dim', !pick && v[a] < .5); b.tabIndex = pick ? 0 : -1; b.setAttribute('aria-pressed', pick && !!S.on[a]); } }
/* 동네 이름표. 불 자리에서 조금 비켜 선다 */
const OFF = { jongno: [6, -34, 0], seochon: [-6, -22, 1], euljiro: [14, 2, 0], seongsu: [0, -36, .5], hongdae: [0, -36, .5], hannam: [0, 30, .5], gangnam: [0, 30, .5], jamsil: [0, 32, .5], yeouido: [0, 34, .5] };
function towns() { if (tags.querySelector('.town')) return; for (const a in LAMP) { const b = make('button', 'town', city.w >= 1600 ? E.AREA[a] : W.SHORT[a]); b.type = 'button'; b.dataset.area = a; b.onclick = () => town(a); b.onpointerenter = e => { if (e.pointerType === 'mouse' && S.q === 'area') { S.hover = a; shine(); } }; b.onpointerleave = () => { if (S.q === 'area') { S.hover = null; shine(); } }; tags.append(b); setTimeout(() => b.classList.add('show'), calm ? 0 : 420); } }
function town(a) { if (S.q !== 'area') return; if (S.on[a]) delete S.on[a]; else S.on[a] = 1; sound.tok(S.on[a] ? .9 : .4); S.hover = null; shine(); SCENE.ask.word(true); }
function clearTags() { tags.replaceChildren(); S.tags = []; }
/* 지금까지의 답으로 짠 하루를 작은 모형 위에 실로 놓는다. 답할 때마다 새 길로 옮겨 간다 */
function sketch(day) { const to = day.stops.map(s => city.spot(s.id)), old = S.draft?.to; if (old && old.length === to.length && old.every((p, i) => p === to[i])) return; S.draft = { from: old || null, to, f: calm ? 1 : 0 }; city.go(); }
/* 아직 「다음」을 누르기 전에도 고른 대로 길을 바꿔 보인다 */
function tryout() { clearTimeout(S.trying); S.trying = setTimeout(() => { if (S.scene !== 'ask' || S.busy || S.q === 'area') return; sketch(E.plan(answer(S.on), { width: 6, combos: 3 })); frame(); }, 260); }

function ask(force, was) {
  let q = force; if (!q) { const left = E.nextAsk(S.t, S.asked, S.day); for (const x of left) if (x.id === 'sub' && S.asked.at(-1) === 'food') x.change += 2; left.sort((a, b) => b.change - a.change); if (!left.length || (S.asked.length >= 3 && left[0].change < .9) || S.asked.length >= 5) return showDay(); q = left[0].id; }
  const enter = S.scene !== 'ask', known = taste.known(q), plain = q === 'area' || q === 'sub' || q === 'who'; S.scene = app.dataset.scene = 'ask'; S.q = app.dataset.q = q; S.opts = choices(q); S.hover = null; S.play = null; S.moved = !!was?.moved; $('.grip')?.remove(); ruler.show(false); city.dark(1);
  S.on = was ? { ...was.on } : Object.fromEntries(S.opts.filter(o => known[o.id]).map(o => [o.id, !plain && known[o.id] > .8 ? 2 : 1])); S.mood = was?.mood ?? (known.quiet ? .24 : known.lively ? .76 : .5); S.before = !was && Object.keys(S.on).length > 0; towns();
  if (q === 'area') { if (S.panes.length) sink(); for (const k of ['do', 'food']) for (const x in k === 'do' ? E.DO : E.FOOD) picture(ANSWER[x]); }
  else {
    const how = !S.panes.length ? 'rise' : q === 'sub' && S.asked.at(-1) === 'food' && !was && Object.keys(S.t.food).length === 1 ? 'split' : 'doors'; stand('ask', how === 'rise'); wall.lid.to = 0;
    hang(S.opts.map(o => ({ key: o.id, id: o.id, pic: picture(ANSWER[o.id]), label: o.label, hint: o.hint })), how); busy(how === 'rise' ? 860 : 740); wall.after(how === 'rise' ? 760 : 700, () => { if (S.scene === 'ask' && S.q === q) { SCENE.ask.lay(); if (q === 'mood') grip(); } }); soon();
  }
  SCENE.ask.word(enter && fresh()); shine(); frame();
}
/* 다음에 물을 만한 것의 사진을 미리 부른다 */
function soon() { for (const g of { do: [E.FOOD, { quiet: 1, lively: 1 }], food: [...Object.values(E.SUB), E.WHO], sub: [E.WHO, { quiet: 1, lively: 1 }], mood: [E.FOOD, E.WHO] }[S.q] || []) for (const k in g) picture(ANSWER[k]); }
const much = (picks, n) => picks.length === 1 || n === 2 ? 1 : .6;
function answer(on) { const q = S.q, picks = Object.entries(on), t = { ...S.t }; if (picks.length && q !== 'who') t[q] = Object.fromEntries(picks.map(([k, n]) => [k, q === 'area' ? 1 : much(picks, n)])); if (q === 'who' && picks.length) t.who = picks[0][0]; if (q === 'mood' && (!S.skip || S.moved)) t.mood = S.mood; return t; }
SCENE.ask = {
  word(quick) {
    const q = S.q, any = q === 'mood' || Object.keys(S.on).length > 0, [b, l] = q === 'mood' && S.moved ? [MOOD[side5()], '하루로 짭니다'] : TEXT[q], bold = q === 'sub' ? `${E.FOOD[E.top(S.t.food)]} 중에서` : b;
    const sub = S.before ? '지난번에 저장해 둔 답을 미리 골라 놓았습니다.' : q === 'area' ? '끌리는 동네를 누르세요. 여러 곳도 됩니다.' : q === 'do' ? `${W.bits('맞는 곳이 많은 동네일수록 밝아집니다.')}<br>${W.bits('한 번 더 누르면 하루에 더 많이 넣습니다.')}` : q === 'mood' ? '가운데 선을 옆으로 밀어 고르세요.' : S.changed ? `방금 선택으로 ${W.count(S.day.stops.length)} 곳 중 <em>${W.count(S.changed)} 곳</em>이 바뀌었습니다.` : '';
    tell(bold, l, sub, [{ kind: q === 'who' ? 'side' : 'main', text: any && q !== 'who' ? '다음' : '상관없음', run: () => this.done(q === 'who') }, q === 'area' && { text: '꼭 갈 곳 찾기', run: find }, { kind: 'bare', text: '이전', run: back }, q !== 'area' && { kind: 'bare', text: '바로 코스 짜기', run: () => { S.skip = true; this.done(q === 'mood' ? !S.moved : !Object.keys(S.on).length); } }], quick);
  },
  lay() {
    if (S.q === 'mood') { const [a, b] = S.panes; a.w.to = 1 - S.mood; b.w.to = S.mood; const lean = clamp(-1, 1, (S.mood - .5) * 3.2); a.dim.to = Math.max(0, lean) * .3; b.dim.to = Math.max(0, -lean) * .3; a.tone.to = Math.max(0, lean); b.tone.to = Math.max(0, -lean); return wall.go(); }
    const any = Object.keys(S.on).length > 0; S.panes.forEach(p => { const n = S.on[p.id] || 0, h = S.hover === p.id; p.w.to = [any ? .8 : 1, wide() ? 2.1 : 2.7, wide() ? 3.5 : 4.2][n] * (h ? (n ? 1.05 : 1.6) : 1); p.dim.to = n || h || !any ? 0 : .42; p.tone.to = n || h || !any ? 0 : 1; p.zoom.to = h ? 1.025 : 1; p.el.setAttribute('aria-pressed', !!n); }); wall.go();
  },
  over(i) { const id = S.panes[i]?.id ?? null; if (S.q === 'mood' || id === S.hover) return; S.hover = id; if (id && sound.ctx) sound.tick(); this.lay(); shine(); },
  tap(i) {
    const p = S.panes[i]; if (!p) return; if (S.q === 'mood') { this.slide(clamp(.14, .86, S.mood + (i ? .24 : -.24))); sound.slide(.2); return sound.tok(.6, .16); }
    if (S.q === 'who') { S.on = { [p.id]: 2 }; sound.tok(.7); this.lay(); shine(); busy(300); return wall.after(260, () => this.done()); }
    const n = ((S.on[p.id] || 0) + 1) % (S.q === 'sub' ? 2 : 3); if (n) S.on[p.id] = n; else delete S.on[p.id]; if (n) sound.slide(.2); sound.tok(n ? .8 : .45, n ? .17 : 0); this.lay(); shine(); this.word(true); tryout();
  },
  slide(m) { const was = side5(); S.mood = clamp(.12, .88, m); S.moved = true; if (side5() !== was) { sound.tick(); tryout(); } this.lay(); shine(); this.word(true); },
  done(none) {
    if (S.scene !== 'ask') return; clearTimeout(S.trying); const q = S.q, before = S.day, on = none ? {} : S.on, picks = Object.entries(on), t = answer(on); S.past.push({ q, t: S.t, asked: [...S.asked], day: S.day, changed: S.changed, on: { ...S.on }, mood: S.mood, moved: S.moved });
    const mood = q === 'mood' && (!S.skip || S.moved); if (q !== 'mood' || mood) taste.clear(q);
    for (const [k, n] of picks) taste.learn(q, k, 'picked', much(picks, n)); if (mood && Math.abs(S.mood - .5) > .1) taste.learn('mood', S.mood < .5 ? 'quiet' : 'lively', 'picked', Math.abs(S.mood - .5) * 2);
    S.t = t; S.asked.push(q); S.day = E.plan(t); S.changed = E.moved(before, S.day); S.before = false; sketch(S.day); if (q === 'area') { sound.tok(.8); city.prepare(Object.keys(t.area).slice(0, 3), t.from, t.to); } const end = S.skip; S.skip = false, S.hover = null; const next = () => end ? showDay() : ask();
    if (q === 'area') return next(); close((p, i) => q === 'mood' ? i === (S.mood > .5 ? 1 : 0) : !picks.length || !!on[p.id], next);
  },
};
function back() { if (S.busy) return; sound.tok(.5); const p = S.past.pop(); if (!p) return SCENE.time.enter('to'); Object.assign(S, { t: p.t, asked: p.asked, day: p.day, changed: p.changed }); if (p.q === 'area') S.draft = null; else sketch(p.day); ask(p.q, p); }
/* 조용함과 북적임 사이의 손잡이 */
function grip() {
  $('.grip')?.remove(); const g = make('button', 'grip'); g.type = 'button'; g.innerHTML = '<svg viewBox="0 0 26 26" aria-hidden="true"><path d="M9 7l-6 6 6 6M17 7l6 6-6 6"/></svg>'; g.setAttribute('role', 'slider'); g.setAttribute('aria-label', '조용함과 북적임 사이'); g.setAttribute('aria-valuemin', 0); g.setAttribute('aria-valuemax', 100); wall.layer.append(g);
  g.onkeydown = e => { const d = { ArrowLeft: -.08, ArrowRight: .08 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); SCENE.ask.slide(S.mood - d); } }; wall.onframe();
}

/* ---------- 다 짠 하루: 병풍이 내려앉아 하루의 시간표가 되고, 뒤에 있던 모형에 길이 놓인다 ---------- */
const BASE = .42, share = (stay, avg) => BASE + (1 - BASE) * stay / avg, mean = st => st.reduce((n, s) => n + s.stay, 0) / st.length;
const key = s => ({ ...s, key: s.key || `s${S.uid += 1}`, stay: s.stay ?? s.leave - s.arrive });
const stopPane = s => ({ key: s.key, id: s.key, pic: picture(pictureOf(PLACE[s.id])), label: name(s), at: W.clock(s.arrive), say: `${W.clock(s.arrive)} ${name(s)}` });
const lamps = () => Object.fromEntries(Object.keys(LAMP).map(k => [k, S.pts.areas.includes(k) ? .9 : .1]));
function showDay() {
  S.scene = app.dataset.scene = 'day'; S.q = app.dataset.q = ''; S.stops = S.day.stops.map(key); S.sel = S.cur = S.row = -1; S.hover = null; ruler.show(false); $('.grip')?.remove(); if (!S.stops.length) return none();
  const st = S.stops, n = st.length, avg = mean(st), old = main.panes; S.draw = S.drawTo = 0; S.all = !calm; build(); S.m = 484; S.goal = st[0].arrive; S.pace = 2.4; S.play = null; city.time(484, true); city.light(lamps()); city.fly = 2.2; city.dark(null); SCENE.day.word(fresh()); sound.slide(.5); stand('day', !old.length); wall.lid.to = 1;
  /* 넓은 화면은 사진과 왼쪽 칸이 모형을 다 가린 사이에 하루 자리로 옮겨 두고, 병풍이 내려가며 드러낸다 */
  const veil = wide() && old.length > 0 && !calm; if (veil) { wall.tall.to = wall.tall.x; wall.after(240, () => { if (S.scene !== 'day') return; stand('day'); frame(true); city.cam.k *= .92; arrange(); city.go(); }); } else { frame(); arrange(); }
  for (const p of old) p.el?.classList.add('gone'); const made = st.map(s => { const o = stopPane(s), p = wall.pane({ ...o, w: share(s.stay, avg), from: old.length ? 0 : share(s.stay, avg), low: old.length ? 1 : 0 }); p.id = o.id; p.pic.done.then(() => wall.go()); p.el = button(o); p.el.pane = p; return p; }); S.panes = made; main.panes = [...old, ...made];
  /* 사진이 하나 놓일 때마다 길도 그곳까지 이어진다 */
  const lead = calm ? 0 : veil ? 960 : old.length ? 760 : 420, gap = calm ? 0 : 200; busy(lead + n * gap + 700);
  made.forEach((p, i) => wall.after(lead + i * gap, () => { if (!i) for (const q of old) q.w.to = 0; p.w.to = p.to; p.up.to = 1; S.tags[i]?.classList.add('show'); S.drawTo = n > 1 ? i / (n - 1) : 1; sound.tok(.55 + i * .05); city.go(); }));
  wall.after(lead + n * gap + 640, () => { drop(old); city.fly = 0; }); if (!calm) wall.after(lead + n * gap + 1300, play, 'play'); else S.drawTo = S.draw = 1; ahead();
}
function none() { sink(); city.dark(1); S.pts = []; S.scene = app.dataset.scene = 'none'; clearTags(); tell('고르신 시간에는', '영업 중인 곳이 없습니다', '시간을 바꾸면 코스를 짤 수 있습니다.', [{ kind: 'main', text: '시간 바꾸기', run: restart }], fresh()); }
/* 하루가 저절로 한 번 흐른다. 손을 대면 멈춘다 */
function play() { if (S.scene !== 'day' || S.versus || S.hold || S.sel >= 0) return; S.all = false; SCENE.day.lay(); S.play = { a: S.m, b: S.stops.at(-1).leave, dur: 1.6 + S.stops.length * 1.15, p: 0, even: true }; city.go(); }
/* 자리와 이름표를 지금 하루에 맞춘다 */
function build() {
  const st = S.stops; S.pts = st.map(s => city.spot(s.id)); S.pts.areas = [...new Set(st.map(s => PLACE[s.id].area))]; city.prepare(S.pts.areas.slice(0, 3), st[0].arrive, st.at(-1).leave); clearTags();
  S.tags = st.map((s, i) => { const g = make('div', 'stop'), stem = make('i'), b = make('button', '', name(s)); b.type = 'button'; b.setAttribute('aria-label', `${W.clock(s.arrive)} ${name(s)}`); b.onclick = () => { sound.wake(); if (!S.busy && !S.versus) SCENE.day.tap(i); }; g.append(stem, b); g.button = b; g.stem = stem; tags.append(g); return g; });
}
/* 이름표가 서로 겹치지 않게 줄기 길이와 좌우를 고른다. 앞쪽부터 짧게 세운다 */
function arrange() {
  const c = city.camTo || city.cam, at = city.atTo, L = panel() + 12, R = city.w - 10, T = wide() ? 18 : 46, done = [], pts = S.pts.map((p, i) => ({ i, p: city.put(...p, c, at), g: S.tags[i] }));
  for (const o of [...pts].sort((a, b) => b.p[1] - a.p[1])) {
    const w = o.g.button.offsetWidth, h = o.g.button.offsetHeight, [x, y] = o.p; let best = null, cost = 1e9, alone = null, least = 1e9;
    for (const [k, stem] of [h + 12, h + 34, h + 58, h + 84, h + 112, h + 142, h + 174].entries()) for (const left of [false, true]) { const r = [left ? x - w : x, y - stem, left ? x : x + w, y - stem + h]; let v = k * 1.1 + (left ? .3 : 0); if (r[0] < L || r[2] > R) v += 60; if (r[1] < T) v += 40; const own = v; for (const q of done) if (r[0] < q[2] + 6 && r[2] > q[0] - 6 && r[1] < q[3] + 4 && r[3] > q[1] - 4) v += 30; for (const q of pts) if (q !== o && q.p[0] > r[0] - 3 && q.p[0] < r[2] + 3 && q.p[1] > r[1] && q.p[1] - 40 < r[3]) v += 1.6; if (v < cost) { cost = v; best = { r, stem, left }; } if (own < least) { least = own; alone = { r, stem, left }; } }
    /* 설 자리가 없는 이름표는 겹쳐 세우지 않고 점만 남긴다 */ const lost = cost >= 30; if (lost) best = alone; else done.push(best.r); o.g.classList.toggle('lost', lost); o.g.classList.toggle('left', best.left); o.g.stem.style.height = `${best.stem}px`; o.g.button.style.cssText = `${best.left ? 'right' : 'left'}:0;bottom:${best.stem - h}px`; o.g.rect = best.r; o.g.at = o.p;
  }
  under();
}
/* 시각 m에 어디 있는가: 머무는 곳 번호와, 옮기는 길이면 얼마나 왔는지 */
function where(m) { const st = S.stops; for (let i = 0; i < st.length; i += 1) { if (i && m < st[i].arrive) return { i, f: clamp(0, 1, (m - st[i - 1].leave) / Math.max(1, st[i].arrive - st[i - 1].leave)), going: true }; if (m <= st[i].leave || i === st.length - 1) return { i, f: 1 }; } return { i: 0, f: 1 }; }
/* 걷는 길은 바닥에 붙은 실, 타는 길은 공중에 걸린 실 */
function path(i, f) { const a = S.pts[i - 1], b = S.pts[i], ride = S.stops[i].go?.how !== 'walk', far = Math.hypot(b[0] - a[0], b[1] - a[1]); return [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f) + .03 + (ride ? Math.sin(Math.PI * f) * Math.min(1.5, .1 + far * .2) : 0)]; }
const spotAt = m => { const at = where(m); return city.put(...(at.i && at.f < 1 ? path(at.i, at.f) : S.pts[at.i])); };
/* 시각과 사진 위의 가로 자리를 서로 바꾼다 */
const xAt = m => { const at = where(m), p = S.panes[at.i], s = S.stops[at.i]; return at.going ? p.x0 : mix(p.x0, p.x1, clamp(0, 1, (m - s.arrive) / Math.max(1, s.leave - s.arrive))); };
const mAt = x => { const k = S.panes.findIndex(p => x < p.x1), i = k < 0 ? S.panes.length - 1 : k, p = S.panes[i], s = S.stops[i]; return mix(s.arrive, s.leave, clamp(0, 1, (x - p.x0) / Math.max(1, p.x1 - p.x0))); };
function under() { const { rect: n, at: d } = S.tags[S.cur] || {}, hit = (r, a, b, c, e) => r[0] < c && r[2] > a && r[1] < e && r[3] > b; S.tags.forEach((g, i) => { const r = g.rect; g.classList.toggle('under', !!n && !!r && i !== S.cur && (hit(r, n[0] - 2, n[1] - 2, n[2] + 2, n[3] + 2) || hit(r, d[0] - 11, d[1] - 11, d[0] + 11, d[1] + 11))); }); }
function follow() {
  const at = where(S.m), now = at.going ? -1 : at.i; if (now === S.cur && at.i === S.row) return; if (now !== S.cur && now >= 0 && !S.busy) S.play ? sound.tick() : sound.page(); S.cur = now; S.row = at.i; S.tags.forEach((g, i) => { g.classList.toggle('now', i === now); g.style.zIndex = i === now ? 50 : ''; }); under(); if (!S.versus) { SCENE.day.lay(); card(); }
}
/* 지금 시각의 사진과 지금 있는 자리를 한 줄로 잇는다 */
function link() {
  const on = S.scene === 'day' && !S.versus && !S.busy && S.panes.length > 0 && S.panes.length === S.stops.length && S.draw === 1; wire.classList.toggle('on', on); clock.classList.toggle('on', on); if (!on) return;
  const at = where(S.m), x = xAt(S.m), y = Math.min(S.panes[at.i].y0, at.going ? S.panes[at.i - 1].y0 : 1e9), [a, b] = spotAt(S.m), l = wire.firstChild, w = clock.w || (clock.w = clock.offsetWidth), left = clamp(wall.left, wall.sw - w, x - w / 2); l.setAttribute('x1', x); l.setAttribute('y1', y); l.setAttribute('x2', a); l.setAttribute('y2', b); clock.textContent = W.clock(clamp(S.stops[0].arrive, S.stops.at(-1).leave, S.m)); clock.style.transform = `translate(${left}px, ${y}px)`;
}
function stepper(s) { const d = make('div', 'stay'), a = make('button', 'sq', '−'), b = make('b', '', W.span(s.stay)), c = make('button', 'sq', '+'); a.type = c.type = 'button'; a.setAttribute('aria-label', '15분 짧게'); c.setAttribute('aria-label', '15분 길게'); a.onclick = () => SCENE.day.more(-15); c.onclick = () => SCENE.day.more(15); d.append(a, b, c); return { node: d }; }
const legs = st => { const sum = how => st.reduce((n, s) => n + (s.go && (s.go.how === 'walk') === how ? s.go.min : 0), 0), walk = sum(true), ride = sum(false); return walk || ride ? `${walk ? `걸어서 ${W.span(walk)}` : ''}${walk && ride ? ', ' : ''}${ride ? `대중교통 ${W.span(ride)}` : ''}입니다.` : ''; };
/* 답 하나를 바꾸면 어디가 들어오고 어디가 빠지는지 */
function differ(r) {
  const a = S.rows[0].stops.map(s => s.id), b = r.stops.map(s => s.id), put = b.filter(x => !a.includes(x)), out = a.filter(x => !b.includes(x)), names = l => { const n = l.map(id => PLACE[id].name); return n.length > 2 ? `${n[0]} 등 ${W.count(n.length)} 곳이` : W.josa(n.length === 2 ? `${W.josa(n[0], '과')} ${n[1]}` : n[0], '이'); };
  return put.length === b.length ? `${W.count(b.length)} 곳이 모두 바뀝니다.` : put.length && out.length ? `${names(put)} 들어오고 ${names(out)} 빠집니다.` : put.length ? `${names(put)} 들어옵니다.` : out.length ? `${names(out)} 빠집니다.` : '가는 곳은 같고 순서와 시각이 달라집니다.';
}
const acts = i => [{ kind: wide() ? 'side' : 'main', text: '다른 곳 보기', run: () => SCENE.day.swap(1) }, S.stops.length > 2 && { text: '빼기', run: () => SCENE.day.drop() }, stepper(S.stops[i])].filter(Boolean);
/* 휴대폰의 열린 칸에는 세 줄까지만 적는다. 넘치면 덜 중요한 말부터 뺀다 */
function brief(note, why, no, go) {
  const probe = make('p', 'sub'), html = list => W.bits(`<em>${note}.</em>`, ...list.filter(Boolean).map(x => `${x}.`)); probe.style.cssText = 'position:absolute;visibility:hidden;left:20px;right:20px'; side.append(probe);
  const fits = list => { probe.innerHTML = html(list); return probe.offsetHeight < parseFloat(getComputedStyle(probe).lineHeight) * 3.4; }, pick = [[why[0], no || why[1], go], no ? [why[0], no] : [why[0], go], [no || why[0]]].find(fits) || []; probe.remove(); return html(pick);
}
/* 왼쪽 아래에 지금 있는 곳을 적는다. 칸을 눌러 열면 고치는 단추가 붙는다 */
function card() {
  const box = $('#here'), i = S.sel >= 0 ? S.sel : S.row; box.hidden = !wide() || S.scene !== 'day' || (!S.versus && i < 0); if (box.hidden) return;
  if (S.versus) { const r = S.rows[S.nth], st = r.stops, head = make('div', 'head'), b = make('b'), text = make('p'); head.append(make('time', '', `${W.clock(st[0].arrive)}부터 ${W.clock(st.at(-1).leave)}까지`), make('small', '', `${W.count(st.length)} 곳`)); b.innerHTML = r.say ? W.bits(`<i>${r.say[0]} 대신</i>`, r.say[1]) : '지금 내 코스'; text.innerHTML = W.bits(r.say && differ(r), legs(st)); return box.replaceChildren(head, b, text); }
  const s = S.stops[i], p = PLACE[s.id], why = W.because(s, S.t, sun(S.t.date)), no = W.but(s, S.t), head = make('div', 'head'), text = make('p');
  head.append(make('time', '', W.clock(s.arrive)), make('small', '', s.go ? `${W.GO[s.go.how]} ${s.go.min}분` : '')); text.innerHTML = W.bits(...[p.note, ...why, no].filter(Boolean).map(x => `${x}.`)); box.replaceChildren(head, make('b', '', p.name), text); if (S.sel < 0) return box.append(make('small', 'tip', '사진을 누르면 다른 곳으로 바꾸거나 뺄 수 있습니다.')); const d = make('div', 'do'); d.append(...acts(i).map(press)); box.append(d);
}
SCENE.day = {
  word(quick) {
    const st = S.stops, i = S.sel; if (i >= 0 && !wide()) { const s = st[i], p = PLACE[s.id], why = W.because(s, S.t, sun(S.t.date)), go = s.go && !why.some(x => x.startsWith('앞 장소')) ? `앞 장소에서 ${W.GO[s.go.how]} ${s.go.min}분입니다` : ''; return tell(p.name, `${num(W.clock(s.arrive))}부터 ${W.span(s.stay)}`, brief(p.note, why, W.but(s, S.t), go), acts(i), quick); }
    const [a, b] = W.title(S.t, st);
    tell(`${a} `, b, `${W.bits(`${num(W.clock(st[0].arrive))}부터 ${num(W.clock(st.at(-1).leave))}까지 ${W.count(st.length)} 곳입니다.`, legs(st))}${wide() ? '' : `<br>${W.bits('사진을 누르면 다른 곳으로 바꿀 수 있습니다.')}`}`, [{ kind: 'main', text: '이대로 출발', run: trip }, { text: '답 하나만 바꾸면', run: () => SCENE.versus.enter() }], quick);
  },
  lay() {
    const st = S.stops, n = st.length, avg = mean(st), open = S.sel, r = wide() ? .36 : .56; if (S.panes.length !== n) return;
    S.panes.forEach((p, i) => { const own = share(st[i].stay, avg), now = i === S.cur && !S.pulling, h = S.hover === p.id; if (S.busy && !p.w.to) return; p.w.to = p.to = open < 0 ? own * (now ? 1.42 : 1) : i === open ? n * r / (1 - r) * .94 : own * (h ? 1.3 : 1); if (p.up.to) p.up.to = i === open ? 1.24 : now && open < 0 ? 1.1 : 1; p.dim.to = open < 0 || i === open || h ? 0 : .5; p.tone.to = S.all || i === open || h || (open < 0 && i === S.row) ? 0 : 1; p.el.querySelector('.at').textContent = W.clock(st[i].arrive); p.el.setAttribute('aria-expanded', i === open); }); wall.go();
  },
  hold() { S.play = null; wall.forget('play'); S.draw = S.drawTo = 1; for (const g of S.tags) g.classList.add('show'); if (S.all) { S.all = false; this.lay(); } },
  scrub(x) { this.hold(); S.goal = mAt(x); S.pace = 13; city.go(); },
  over(i) { const id = S.panes[i]?.id ?? null; if (id === S.hover) return; S.hover = id; if (S.sel >= 0) this.lay(); },
  tap(i) { this.hold(); S.sel = S.sel === i ? -1 : i; S.hover = null; const s = S.stops[i]; S.goal = s.arrive + Math.min(12, s.stay / 3); S.pace = 4; city.ahead(S.goal); sound.slide(.24); sound.tok(.8, .2); this.lay(); this.word(); card(); city.go(); },
  go(d) { const i = clamp(0, S.stops.length - 1, (S.sel >= 0 ? S.sel : S.row) + d); if (S.sel >= 0) { if (i !== S.sel) this.tap(i); return; } this.hold(); S.goal = S.stops[i].arrive + Math.min(12, S.stops[i].stay / 3); S.pace = 3.4; city.ahead(S.goal); sound.tok(.6); city.go(); },
  /* 바꾼 뒤의 시각과 자리를 모형, 사진, 말에 한꺼번에 맞춘다 */
  again(i) { const at = clamp(0, S.stops.length - 1, i); S.cur = S.row = -1; build(); for (const g of S.tags) g.classList.add('show'); S.goal = S.stops[at].arrive + 5; S.pace = 6; city.ahead(S.goal); city.light(lamps()); frame(); arrange(); follow(); this.lay(); this.word(true); card(); ahead(); city.go(); },
  time() { S.stops = E.retime(S.stops, S.t).map(s => ({ ...s, stay: s.leave - s.arrive })); },
  /* 두 칸 사이의 선을 밀면 앞 칸의 시간이 뒤 칸으로 옮겨 간다 */
  pull(e, x) {
    this.hold(); S.pulling = true; const a = S.stops[e - 1], b = S.stops[e], n = S.stops.length, m = Math.round(((x - S.panes[e - 1].x0) / wall.W * n - BASE) / (1 - BASE) * mean(S.stops) / 5) * 5, both = a.stay + b.stay, v = Math.min(both - 20, Math.max(20, m)); if (v !== a.stay) { a.stay = v; b.stay = both - v; a.mine = b.mine = true; sound.tick(); for (const p of S.panes) p.w.k = 26; this.time(); }
    S.goal = S.stops[e].arrive; S.pace = 14; this.lay(); city.go(); const cut = S.stops; tell(`${name(cut[e - 1])} ${W.span(cut[e - 1].stay)}`, `${name(cut[e])} ${W.span(cut[e].stay)}`, '선을 놓으면 이대로 정해집니다.', [], true);
  },
  rest(e) { S.pulling = false; for (const p of S.panes) p.w.k = 11; sound.tok(.7); const s = S.stops[e - 1]; if (s.stay > PLACE[s.id].stay * 1.3) taste.learn('place', s.id, 'longer'); S.cur = S.row = -1; follow(); this.word(true); },
  more(d) { const s = S.stops[S.sel]; if (!s) return; s.stay = clamp(20, 300, s.stay + d); s.mine = true; sound.tick(); this.time(); this.lay(); this.word(true); card(); },
  /* 같은 자리에 어울리는 다음 곳이 올라온다. 모형 위의 길도 그곳으로 옮겨 간다 */
  swap(way) {
    const i = S.sel, s = S.stops[i], p = S.panes[i]; if (!s || p.next) return; s.pool = s.pool || [s.id, ...E.others(S.stops, i, S.t, 6).map(x => x.id)]; if (s.pool.length < 2) return; s.nth = ((s.nth ?? 0) + way + s.pool.length) % s.pool.length; const q = PLACE[s.pool[s.nth]], pic = picture(pictureOf(q)); taste.learn('place', s.id, 'swapped');
    pic.done.then(() => { if (S.stops[i] !== s) return; Object.assign(p, { next: pic, way }); p.roll.x = 0; p.roll.to = way; const b = p.el; b.querySelector('.v').textContent = q.name; b.style.setProperty('--n', [...q.name].length); b.setAttribute('aria-label', q.name); s.far = Object.keys(S.t.area).length > 0 && !S.t.area[q.area]; s.id = q.id; s.why = E.fit(q, S.t).why; s.stay = Math.max(30, Math.round(q.stay * 1.1 / 5) * 5); s.mine = false; S.stops = E.ease(S.stops, S.t); sound.page(); sound.tok(.5, .3); this.again(i); wall.after(600, () => { p.pic = pic; p.was = p.next = null; p.roll.x = p.roll.to = 0; p.mode = 'own'; }); });
  },
  drop() { const i = S.sel, s = S.stops[i], p = S.panes[i]; if (!s) return; taste.learn('place', s.id, 'removed'); S.t = { ...S.t, skip: [...S.t.skip, s.id] }; S.stops.splice(i, 1); S.panes.splice(i, 1); p.w.to = 0; p.el.classList.add('gone'); wall.after(560, () => drop([p])); S.sel = -1; sound.slide(.3); S.stops = E.ease(S.stops, S.t); this.again(Math.min(i, S.stops.length - 1)); },
};

/* ---------- 답 하나만 바꾸면: 여러 하루를 줄로 세우고, 고른 줄의 길을 모형에 놓아 본다 ---------- */
function lay({ t, stops }) { S.t = t; S.stops = stops; S.cur = S.row = -1; S.draw = 0; S.drawTo = 1; build(); S.m = S.goal = clamp(S.stops[0].arrive, S.stops.at(-1).leave, S.m); city.light(lamps()); frame(); arrange(); S.tags.forEach((g, i) => setTimeout(() => g.classList.add('show'), calm ? 0 : 320 + i * 60)); city.go(); }
/* 다른 하루는 손이 멈춘 사이에 미리 짜고 사진도 불러 둔다. 그래야 단추를 누르자마자 갈라진다 */
function others() { if (S.alt?.t !== S.t) { S.alt = { t: S.t, list: E.versus(S.t).slice(0, 3) }; for (const r of S.alt.list) for (const s of r.stops) picture(pictureOf(PLACE[s.id])); } return S.alt.list; }
const ahead = () => { clearTimeout(S.idle); S.idle = setTimeout(() => { if (S.scene !== 'day' || S.versus) return; if (S.play || S.hold || S.busy) return ahead(); (globalThis.requestIdleCallback || setTimeout)(() => S.scene === 'day' && others()); }, 700); };
SCENE.versus = {
  enter() {
    if (S.busy) return; SCENE.day.hold(); S.sel = -1; S.versus = true; app.dataset.versus = 'true'; busy(720); const list = others().map(r => ({ ...r, stops: r.stops.map(key) })), n = list.length + 1; S.nth = 0; S.rows = [{ row: main, t: S.t, stops: S.stops }];
    const avg = mean(S.stops); S.panes.forEach((p, i) => { p.el.classList.add('gone'); p.up.to = 1; p.dim.to = 0; p.w.to = share(S.stops[i].stay, avg); }); stand('many'); wall.lid.to = 0; main.h.to = 1 / n;
    list.forEach((r, i) => { /* 지금 줄이 줄어드는 만큼 새 줄이 바닥에서 자라, 한 줄이 여러 줄로 갈라져 보인다 */ const row = wall.row({ y: 1, h: 0 }), own = mean(r.stops); row.y.to = (i + 1) / n; row.h.to = 1 / n; row.panes = r.stops.map(s => { const pic = picture(pictureOf(PLACE[s.id])); pic.done.then(() => wall.go()); return wall.pane({ key: s.key, pic, w: share(s.stay, own) }); }); S.rows.push({ row, ...r }); }); sound.slide(.32);
    S.rows.forEach((r, i) => { const b = make('button', 'lane'), x = make('b'); b.type = 'button'; x.innerHTML = i ? `<i>${r.say[0]} 대신</i> ${r.say[1]}` : '지금 내 코스'; b.append(x); b.setAttribute('aria-pressed', !i); b.onclick = () => this.show(i); wall.layer.append(b); r.tag = b; wall.after(420 + i * 90, () => b.classList.add('on')); }); this.dim(); this.word(fresh()); card(); frame(); arrange();
  },
  word(quick) { tell('답 하나가 달라지면', '하루도 달라집니다', S.nth && !wide() ? W.bits(differ(S.rows[S.nth])) : '줄을 누르면 모형 위의 길이 바뀝니다.', S.nth ? [{ kind: 'main', text: '이 코스로 바꾸기', run: () => this.leave(S.nth) }, { text: '원래 코스로', run: () => this.leave(0) }] : [{ kind: 'main', text: '원래 코스로', run: () => this.leave(0) }], quick); },
  dim() { S.rows.forEach((r, i) => { r.tag.setAttribute('aria-pressed', i === S.nth); for (const p of r.row.panes) { p.dim.to = i === S.nth ? 0 : .5; p.tone.to = i === S.nth ? 0 : 1; } }); wall.go(); },
  show(i) { if (S.busy || i === S.nth) return; S.nth = i; sound.wake(); sound.slide(.26); sound.tok(.8, .2); this.dim(); lay(S.rows[i]); this.word(true); card(); },
  leave(i) {
    if (S.busy) return; busy(700); const r = S.rows[i], from = S.nth; S.versus = false; delete app.dataset.versus; S.t = r.t; if (i !== from) lay(r); S.day = { ...S.day, stops: r.stops }; for (const x of S.rows) x.tag.classList.remove('on'); for (const p of r.row.panes) p.dim.to = 0; S.rows.forEach((x, k) => { x.row.y.to = k > i ? 1 : 0; x.row.h.to = x === r ? 1 : 0; }); stand('day'); wall.lid.to = 1; sound.slide(.34); sound.tok(1, .3); const rows = S.rows; S.rows = [];
    if (r.row !== main) { for (const p of main.panes) p.el?.remove(); r.row.panes.forEach((p, k) => { const o = stopPane(r.stops[k]); p.id = o.id; p.el = button(o); p.el.pane = p; }); S.panes = r.row.panes; } for (const p of S.panes) { p.el.classList.remove('gone'); p.el.classList.add('hush'); } wall.after(300, () => { for (const p of S.panes) p.el.classList.remove('hush'); }); S.cur = S.row = -1; follow();
    wall.after(560, () => { for (const x of rows) x.tag.remove(); main.panes = S.panes; wall.rows = [main]; main.y.x = main.y.to = 0; main.h.x = main.h.to = 1; main.y.v = main.h.v = 0; S.cur = S.row = -1; follow(); wall.go(); }); SCENE.day.word(fresh()); frame(); arrange(); city.go();
  },
};
const trip = () => { SCENE.day.hold(); openTrip({ host: $('#trip'), t: S.t, stops: S.stops, sound, calm, again: restart, dark: city.night > .5 }); };
const find = () => findSheet({ host: $('#find'), t: S.t, has: S.t.must, sound, pick: p => { S.t = { ...S.t, must: [...S.t.must, p.id] }; S.on[p.area] = 1; sound.tok(.9); shine(); SCENE.ask.word(true); $('#sub').innerHTML = `<em>${W.josa(p.name, '을')}</em> 꼭 넣겠습니다.`; $('#sub').hidden = false; } });
function restart() { Object.assign(S, { asked: [], past: [], t: E.blank(S.t.date), changed: 0, draw: 1, drawTo: 1, sel: -1, cur: -1, row: -1, pts: [], stops: [] }); SCENE.time.enter(); }

/* ---------- 매 순간 ---------- */
const soft = p => p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2, even = p => { const e = .08, v = 1 / (1 - e); return p < e ? v * p * p / (2 * e) : p > 1 - e ? 1 - v * (1 - p) ** 2 / (2 * e) : v * (p - e / 2); };
city.tick = dt => {
  city.browTo = S.scene === 'day' && !wide() ? 92 : 0; if (S.scene === 'ask' && S.draft && S.draft.f < 1) { S.draft.f = Math.min(1, S.draft.f + dt / .8); return true; } if (S.scene !== 'time' && S.scene !== 'day') return false; let more = false;
  if (S.play) { const p = S.play; p.p = Math.min(1, p.p + dt / p.dur); S.m = S.goal = mix(p.a, p.b, (p.even ? even : soft)(p.p)); more = true; if (p.p === 1) S.play = null; } else if (Math.abs(S.goal - S.m) > .15) { S.m += (S.goal - S.m) * (1 - Math.exp(-dt * S.pace)); more = true; } else S.m = S.goal;
  if (S.scene === 'day' && S.draw < S.drawTo) { S.draw = Math.min(S.drawTo, S.draw + dt / (S.versus ? .9 : Math.max(.5, S.stops.length * .2))); more = true; }
  city.minute = city.minuteTo = S.m; S.scene === 'time' ? SCENE.time.put() : follow(); return more;
};
let night = null, desk = '';
city.over = (ctx, c) => {
  if (S.open && !app.dataset.ready) app.dataset.ready = 'true';
  /* 글자는 바탕이 밝으면 검게, 어두우면 희게. 둘 다 잘 읽히는 회색에서 바꾼다 */
  const [r, g, b] = c.paper, gray = r * .2126 + g * .7152 + b * .0722, n = gray < (night ? 123 : 113); if (n !== night) { night = n; app.dataset.night = n; } const rgb = `rgb(${c.paper.join(', ')})`; if (rgb !== desk) { desk = rgb; document.documentElement.style.setProperty('--desk', rgb); $('meta[name=theme-color]').content = rgb; }
  if (S.scene === 'ask') {
    const f = clamp(.76, 1, c.cam.k / (wide() ? 34 : 20)), k = wide() ? f : .8, route = [], pts = S.q !== 'area' && S.draft ? S.draft.to.map(p => c.put(...p)) : []; pts.forEach((p, i) => { for (let q = 0; q < 12; q += 1) { const b = pts[i + 1] || p; route.push([mix(p[0], b[0], q / 12), mix(p[1], b[1], q / 12)]); } });
    for (const x of tags.querySelectorAll('.town')) {
      const a = x.dataset.area, [px, py] = c.put(...c.spot(`@${a}`)), [dx, dy, at] = OFF[a], w = (x.w || (x.w = x.offsetWidth)) * f, h = 44 * f, left = px + dx * k - w * at; let y = py + dy * k - h / 2;
      /* 길에 걸리면 걸린 데 위로 올라선다 */ for (let n = 0; n < 4; n += 1) for (const [rx, ry] of route) if (rx > left && rx < left + w && ry > y + 3 && ry < y + h + 3) y = ry - h - 3; x.style.transform = `translate(${left}px, ${y}px) scale(${f})`;
    }
  }
  if (S.scene === 'ask' && S.q !== 'area' && S.draft) {
    const { from, to, f } = S.draft, thread = (pts, a) => { if (a < .02 || !pts?.length) return; const q = pts.map(p => c.put(...p)); ctx.globalAlpha = a; ctx.lineJoin = 'round'; ctx.beginPath(); q.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,20,22,.5)'; ctx.stroke(); ctx.lineWidth = 1.4; ctx.strokeStyle = '#fff'; ctx.stroke(); for (const [x, y] of q) { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(20,20,22,.7)'; ctx.stroke(); } ctx.globalAlpha = 1; };
    if (from && from.length === to.length) thread(to.map((p, i) => p.map((v, k) => mix(from[i][k], v, soft(f)))), 1); else { thread(from, 1 - f); thread(to, f); }
  }
  if (S.scene !== 'day' || !S.pts.length) return; S.tags.forEach((t, i) => { const [x, y] = c.put(...S.pts[i]); t.style.left = `${x}px`; t.style.top = `${y}px`; });
  const ink = n ? '#fff' : '#0a0a0a', at = where(S.m), legs = S.pts.length - 1, full = S.draw * legs, big = wide(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (i, a, z, w) => { if (z <= a) return; ctx.beginPath(); for (let q = 0; q <= 22; q += 1) { const [x, y] = c.put(...path(i, mix(a, z, q / 22))); q ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.lineWidth = w + 3; ctx.strokeStyle = n ? 'rgba(20,20,22,.42)' : 'rgba(255,255,255,.62)'; ctx.stroke(); ctx.lineWidth = w; ctx.strokeStyle = ink; ctx.stroke(); };
  for (let i = 1; i <= legs; i += 1) { line(i, 0, clamp(0, 1, full - (i - 1)), big ? 1.6 : 1.3); if (S.draw === 1) line(i, 0, i < at.i ? 1 : i === at.i ? at.f : 0, big ? 4 : 3); }
  ctx.fillStyle = ink; S.pts.forEach((p, i) => { if (i > full + .01) return; const [x, y] = c.put(...p); ctx.beginPath(); ctx.arc(x, y, big ? 3.4 : 2.8, 0, 7); ctx.fill(); });
  if (S.draw > .02) { const [x, y] = spotAt(S.m); ctx.beginPath(); ctx.arc(x, y, big ? 9 : 7.5, 0, 7); ctx.fillStyle = '#fed027'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#0a0a0a'; ctx.stroke(); } link();
};
wall.onframe = () => {
  const g = $('.grip'), H = wall.tall.x, top = wall.floor - H; if (g && S.panes[1]) { g.style.transform = `translate3d(${S.panes[1].x0}px,${top + H / 2}px,0)`; g.setAttribute('aria-valuenow', Math.round(S.mood * 100)); }
  for (const r of S.rows) if (r.tag) { const s = r.tag.style; s.left = `${wall.left}px`; s.width = `${wall.W}px`; s.top = `${top + r.row.y.x * H}px`; s.height = `${r.row.h.x * H}px`; } link();
};
city.onsize = () => { ruler.set(ruler.a, ruler.b); for (const b of tags.querySelectorAll('.town')) b.w = 0; if (S.scene === 'time' && S.step === 'to') ruler.span([[S.t.from, S.m]]); ruler.put(S.m); frame(true); if (S.scene === 'day') arrange(); };
let was = wide(); wall.onsize = () => { clock.w = 0; if (S.tall) stand(S.tall, true); if (wide() === was) return; was = wide(); if (S.scene === 'day' && !S.versus) { card(); SCENE.day.lay(); SCENE.day.word(true); } };

/* ---------- 손끝 ---------- */
const range = () => S.scene === 'time' ? [SCENE.time.low(), SCENE.time.high()] : [S.stops[0].arrive, S.stops.at(-1).leave], flows = () => S.scene === 'time' || (S.scene === 'day' && !S.busy);
/* 모형과 시각 자를 밀면 시간이 흐른다 */
function grab(e, exact) { if (e.button || !flows()) return; sound.wake(); const el = e.currentTarget; el.setPointerCapture(e.pointerId); S.play = null; if (S.scene === 'day') SCENE.day.hold(); S.hold = { id: e.pointerId, x: e.clientX, m: S.m, moved: exact, exact }; city.held = true; if (exact) { const r = ruler.n.getBoundingClientRect(); S.hold.m = ruler.a + (e.clientX - r.left) / r.width * (ruler.b - ruler.a); slide(e); } }
function slide(e) { const h = S.hold; if (!h || h.id !== e.pointerId) return; const dx = e.clientX - h.x; if (!h.moved && Math.abs(dx) < 5) return; h.moved = true; const [lo, hi] = range(); S.goal = clamp(lo, hi, h.m + dx * (h.exact ? (ruler.b - ruler.a) / ruler.w : S.scene === 'day' ? (hi - lo) / wall.W : ruler.rate())); S.pace = 22; city.go(); }
function let_(e) { const h = S.hold; if (!h || h.id !== e.pointerId) return; S.hold = null; city.held = false; if (h.moved && S.scene === 'time') SCENE.time.settle(); city.go(); }
for (const [n, on] of [[table, false], [ruler.n, true]]) { n.addEventListener('pointerdown', e => { if (!e.target.closest('button')) grab(e, on); }); n.addEventListener('pointermove', slide); n.addEventListener('pointerup', let_); n.addEventListener('pointercancel', let_); }

/* 사진: 누르면 열리고, 밀면 시간이 흐르고, 칸 사이의 선을 밀면 머무는 시간이 옮겨 간다 */
const layer = wall.layer; let hold = null, spotted = [0, 0];
const edgeAt = (hit, reach) => { if (S.scene !== 'day' || S.sel >= 0 || S.versus) return -1; const k = S.panes.findIndex((p, i) => i && Math.abs(p.x0 - hit.x) <= reach); return k > 0 ? k : -1; };
layer.addEventListener('pointerdown', e => {
  if (S.busy || e.button || S.versus) return; const hit = wall.at(e.clientX, e.clientY); if (!hit) return; sound.wake(); const i = S.panes.indexOf(hit.row.panes[hit.i]); hold = { id: e.pointerId, i, x: e.clientX, y: e.clientY, edge: edgeAt(hit, e.pointerType === 'mouse' ? 8 : 14), moved: false, grip: !!e.target.closest?.('.grip') }; layer.setPointerCapture(e.pointerId);
});
layer.addEventListener('pointermove', e => {
  if (S.versus) return; const x = e.clientX, y = e.clientY;
  if (!hold) { if (e.pointerType !== 'mouse' || S.busy || Math.hypot(x - spotted[0], y - spotted[1]) < 3) return; spotted = [x, y]; const hit = wall.at(x, y); if (!hit) return; const edge = edgeAt(hit, 8); layer.style.cursor = edge > 0 ? 'ew-resize' : ''; const i = S.panes.indexOf(hit.row.panes[hit.i]); SCENE[S.scene]?.over?.(i); if (S.scene === 'day' && S.sel < 0 && edge < 0) SCENE.day.scrub(hit.x); return; }
  if (hold.id !== e.pointerId) return; const dx = x - hold.x, dy = y - hold.y; if (!hold.moved) { if (Math.hypot(dx, dy) < 7) return; hold.moved = true; hold.up = Math.abs(dy) > Math.abs(dx) * 1.2; }
  const at = clamp(wall.left + 1, wall.sw - 1, x - wall.box.getBoundingClientRect().left); if (S.scene === 'day') { if (hold.edge > 0) return SCENE.day.pull(hold.edge, at); if (S.sel >= 0) { hold.dy = dy; return; } return SCENE.day.scrub(at); }
  if (S.q === 'mood') { for (const p of S.panes) p.w.k = 30; return SCENE.ask.slide(1 - (at - wall.left) / wall.W); } const k = S.panes.findIndex(p => at >= p.x0 && at < p.x1); if (k >= 0) { hold.now = k; SCENE.ask.over(k); }
});
const up = e => {
  if (!hold) return; const h = hold; hold = null; if (S.busy) return; if (e.type === 'pointercancel') { S.hover = null; if (h.edge > 0 && h.moved) return SCENE.day.rest(h.edge); return SCENE[S.scene]?.lay?.(); }
  if (S.scene === 'day') { if (h.edge > 0 && h.moved) return SCENE.day.rest(h.edge); if (!h.moved) return SCENE.day.tap(h.i); if (h.up && S.sel >= 0 && Math.abs(h.dy || 0) > 36) SCENE.day.swap(h.dy < 0 ? 1 : -1); return; }
  if (S.scene !== 'ask') return; if (e.pointerType !== 'mouse') S.hover = null; if (!h.moved) return h.grip ? null : SCENE.ask.tap(h.i); if (S.q === 'mood') { for (const p of S.panes) p.w.k = 11; return sound.tok(.6); } S.hover = null; SCENE.ask.tap(h.now ?? h.i);
};
layer.addEventListener('pointerup', up); layer.addEventListener('pointercancel', up); layer.addEventListener('pointerleave', () => { if (!hold && S.hover && !S.busy && S.q !== 'area') SCENE[S.scene]?.over?.(-1); });
/* 휠을 굴려도 하루가 흐른다 */
let rolled = 0; addEventListener('wheel', e => { if (!flows() || e.ctrlKey || S.sel >= 0 || S.versus || e.target.closest('.sheet')) return; e.preventDefault(); S.play = null; if (S.scene === 'day') SCENE.day.hold(); const [lo, hi] = range(); S.goal = clamp(lo, hi, S.goal + (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * .32); S.pace = 10; city.go(); clearTimeout(rolled); if (S.scene === 'time') rolled = setTimeout(() => SCENE.time.settle(), 180); }, { passive: false });
addEventListener('keydown', e => {
  const open = [...document.querySelectorAll('.sheet')].find(n => !n.hidden); if (e.key === 'Escape') { if (open) fold(open); else if (S.versus) SCENE.versus.leave(0); else if (S.scene === 'day' && S.sel >= 0) SCENE.day.tap(S.sel); return; } if (open) return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || S.versus || !flows()) return; e.preventDefault();
  if (S.scene === 'time') { S.play = null; S.goal = clamp(...range(), Math.round(S.goal / STEP) * STEP + d * STEP); S.pace = 9; sound.tick(); city.go(); } else SCENE.day.go(d);
});
const ear = $('#ear'); ear.onclick = () => { sound.on = !sound.on; ear.setAttribute('aria-pressed', sound.on); if (sound.on) sound.tok(); };

sound.warm(); taste.start(); counter($('#mini'), { host: $('#know'), taste, sound });
city.open(calm ? 600 : 482).then(() => { SCENE.time.enter(); frame(true); S.open = true; city.go(); });
globalThis.seoul = { S, city, wall, taste, ruler, ask, trip, showDay, SCENE, jump(t) { S.t = { ...S.t, ...t }; S.day = E.plan(S.t); S.asked = ['area', 'do', 'food']; showDay(); } };
