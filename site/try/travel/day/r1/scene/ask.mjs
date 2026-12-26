/* 무엇을. 동네는 모형에서, 나머지는 사진에서 고른다. 답할 때마다 작은 모형 위의 길과 동네 불이 달라진다 */
import { S, city, wall, sound, change, calm, tall, busy, isBusy, stand, sink, frame, make, $ } from '../stage.mjs';
import { ruler } from '../view/ruler.mjs';
import { towns, signs, townName } from '../view/labels.mjs';
import { tell, fresh, speak, headline } from '../view/say.mjs';
import { hang, close } from '../view/panes.mjs';
import { clamp } from '../view/spring.mjs';
import { picture } from '../view/pictures.mjs';
import { pictureFor } from '../view/album.mjs';
import { LAMP } from '../view/city.mjs';
import { PLACES, PLACE } from '../core/places.mjs';
import { rest } from '../core/hours.mjs';
import { now } from '../core/calendar.mjs';
import { forward } from '../core/when.mjs';
import { barred } from '../core/score.mjs';
import * as E from '../core/engine.mjs';
import * as W from '../core/words.mjs';
import * as nav from '../nav.mjs';
import { brain, taste } from '../mind.mjs';
import { notices } from '../notes.mjs';
import { store } from '../draft.mjs';
import { scene } from './index.mjs';

/* ---------- 고를 것과 보기 ---------- */
const WHO = { one: '혼', two: '둘', friends: '친', kid: '아' };
const suits = {
  do: (p, k) => p.kind === k || p.also === k, food: (p, k) => E.cuisine(p) === k, sub: (p, k) => p.sub === k,
  mood: (p, k) => k === 'quiet' ? p.quiet >= .65 : p.quiet <= .35, who: (p, k) => p.who.includes(WHO[k]),
};
/* 그날 여는 곳 가운데 가장 맞는 셋을 보기로 든다. 좁은 칸에는 이름이 짧은 곳만 */
const samples = (t, test) => PLACES.filter(p => test(p) && (!tall() || p.name.length <= 7) && !rest(p, t.date) && !barred(p, t))
  .map(p => ({ p, v: E.fit(p, S.t).score })).sort((a, b) => b.v - a.v).slice(0, 3).map(x => x.p.name).join('\n');
/* 보기의 갈래는 고르신 것으로 치고 찾는다. 늘 피하신다는 갈래라도 오늘 고르시면 가는 곳이다 */
const example = (q, k) => q === 'who' || q === 'area' ? ''
  : samples(q === 'mood' ? S.t : { ...S.t, [q]: { [k]: 1 } }, p => (q !== 'mood' || !E.cuisine(p)) && suits[q](p, k));
const TABLE = { area: E.AREA, do: E.DO, food: E.FOOD, who: E.WHO, mood: { quiet: '조용함', lively: '북적임' } };
const table = q => q === 'sub' ? E.SUB[E.top(S.t.food)] : TABLE[q];
const choices = q => Object.entries(table(q)).map(([id, label]) => (
  { key: id, id, label, hint: example(q, id), pic: q === 'area' ? null : picture(pictureFor(id)) }));
const chosen = () => S.q === 'mood' ? (S.mood < .4 ? ['quiet'] : S.mood > .6 ? ['lively'] : []) : Object.keys(S.on);

/* ---------- 동네 불 ---------- */
/* 고른 일이 잘 되는 동네일수록 밝다. 고른 동네에 맞는 곳이 있으면 그 동네가 가장 밝고, 하나도 없으면 가까운 다른 동네가 밝아진다 */
function glow() {
  const v = {}, picks = [...chosen(), ...(S.hover && !S.on[S.hover] && S.q !== 'mood' ? [S.hover] : [])], own = Object.keys(S.t.area);
  if (S.q === 'area') {
    for (const a in LAMP) v[a] = S.on[a] ? 1 : S.hover === a ? .5 : .14;
    return v;
  }
  for (const a in LAMP) v[a] = picks.length ? PLACES.filter(p => p.area === a && picks.some(k => suits[S.q](p, k))).length : 0;
  const hit = own.some(a => v[a]), max = Math.max(1, ...Object.keys(v).filter(a => !hit || S.t.area[a]).map(a => v[a]));
  for (const a in v) {
    const mine = !!S.t.area[a];
    v[a] = !picks.length ? (mine ? .8 : own.length ? .12 : .4) : (v[a] ? .16 + .84 * Math.min(1, v[a] / max) ** .9 : .04) * (mine || !hit ? 1 : .2);
  }
  return v;
}
/* 불빛을 끝까지 올리면 그 동네의 골목이 하얗게 날아간다 */
const FULL = .78;
function shine() {
  const v = glow();
  city.light(Object.fromEntries(Object.entries(v).map(([a, x]) => [a, x * FULL])));
  towns.shine(v, S.q === 'area', S.on);
}
function town(a) {
  if (S.q !== 'area' || S.scene !== 'ask') return;
  if (S.on[a]) delete S.on[a]; else S.on[a] = 1;
  sound.wake();
  sound.tok(S.on[a] ? .9 : .4);
  S.hover = null;
  shine();
  ask.word(true);
  store();
  speak(`${townName(a)} ${S.on[a] ? '고름' : '빼기'}`);
}
const overTown = a => { if (S.q === 'area') { S.hover = a; shine(); } };

/* ---------- 모형 위의 실 ---------- */
/* 지금까지의 답으로 짠 하루를 작은 모형 위에 실로 놓는다. 답할 때마다 새 길로 옮겨 간다 */
export function sketch(day) {
  const to = day.stops.map(s => city.spot(s.id)), old = S.draft?.to;
  if (old && old.length === to.length && old.every((p, i) => p[0] === to[i][0] && p[1] === to[i][1])) return;
  S.draft = { from: old || null, to, f: calm() ? 1 : 0 };
  city.go();
}
/* 아직 「다음」을 누르기 전에도 고른 대로 길을 바꿔 보인다 */
let trying = 0;
function tryout() {
  clearTimeout(trying);
  const { turn, q } = S;
  trying = setTimeout(async () => {
    const day = await brain.sketch(answer(S.on));
    if (!day || S.scene !== 'ask' || S.turn !== turn || S.q !== q || isBusy() || q === 'area') return;
    sketch(day);
    frame();
  }, 220);
}

/* ---------- 답 ---------- */
const much = (picks, n) => picks.length === 1 || n === 2 ? 1 : .6;
/* 분위기의 선은 늘 어딘가에 서 있다. 미셨거나 앞서 고르신 답을 그대로 두셨을 때만 답으로 친다 */
const leaning = () => S.moved || S.before || (!!S.edit && S.t.mood !== null);
const picked = () => S.q === 'mood' ? leaning() : Object.keys(S.on).length > 0;
/* 고른 것이 없으면 그 물음은 「상관없음」이다. 고치러 와서 모두 끄셨을 때도 앞서 고르신 것이 남지 않게 비운다 */
function answer(on) {
  const q = S.q, picks = Object.entries(on), t = { ...S.t };
  if (q === 'mood') return { ...t, mood: leaning() ? S.mood : null };
  if (q === 'who') return { ...t, who: picks[0]?.[0] ?? null };
  t[q] = Object.fromEntries(picks.map(([k, n]) => [k, q === 'area' ? 1 : much(picks, n)]));
  /* 음식을 바꾸면 그 음식에 딸린 것도 다시 고른다 */
  if (q === 'food') t.sub = Object.fromEntries(Object.entries(S.t.sub).filter(([k]) => Object.keys(t.food).some(f => E.SUB[f] && k in E.SUB[f])));
  return t;
}
/* 다음 물음은 하루가 가장 많이 달라지는 것부터. 다섯 번 안에서 끝낸다 */
async function think(t, asked, end) {
  const day = await brain.plan(t);
  if (end || S.edit) return { day, next: null };
  const left = await brain.next(t, asked, day), best = left[0];
  return { day, next: !best || asked.length >= 5 || (asked.length >= 3 && best.change < .9) ? null : best.id };
}
/* 다음에 물을 만한 것의 사진을 미리 부른다 */
function soon() {
  const { DO, FOOD, WHO: who, SUB } = E, { mood } = TABLE;
  const then = { area: [DO, FOOD], do: [FOOD, mood], food: [...Object.values(SUB), who], sub: [who, mood], mood: [FOOD, who] };
  for (const g of then[S.q] || []) for (const k in g) picture(pictureFor(k));
}

export const ask = {
  /* 어떤 물음이든 여기로 들어온다. was는 되돌아올 때의 그때 답 */
  async enter(q, was, { push = true } = {}) {
    if (!q) {
      const mine = S.turn = (S.turn || 0) + 1;
      const r = await think(S.t, S.asked);
      if (S.turn !== mine) return;
      S.day = r.day;
      if (!r.next) return scene.day();
      q = r.next;
    }
    const first = S.scene !== 'ask', known = q === 'mood' ? {} : taste.known(q), plain = q === 'area' || q === 'sub' || q === 'who', lean = taste.known('mood');
    S.turn = (S.turn || 0) + 1;
    change('ask', q);
    if (first) { signs.clear(); S.tags = []; $('#here').hidden = true; }
    S.opts = choices(q);
    Object.assign(S, { hover: null, play: null, moved: !!was?.moved, skip: false, sel: -1, versus: false, rush: null, leaving: false });
    S.on = was ? { ...was.on } : S.edit ? had(q) : Object.fromEntries(S.opts.filter(o => known[o.id]).map(o => [o.id, !plain && known[o.id] > .8 ? 2 : 1]));
    S.mood = was?.mood ?? (S.edit ? S.t.mood : lean) ?? .5;
    S.before = was ? !!was.before : !S.edit && (q === 'mood' ? lean !== null && lean !== undefined : Object.keys(S.on).length > 0);
    if (push) nav.push(S.edit ? 'edit' : 'ask');
    $('.grip')?.remove();
    ruler.show(false);
    city.dark(1);
    towns.show(town, overTown);
    if (q === 'area') { if (S.panes.length) sink(); }
    else {
      /* 음식 하나를 고르셨으면 그 사진이 갈라지며 딸린 것들이 나온다 */
      const split = q === 'sub' && S.asked.at(-1) === 'food' && !was && Object.keys(S.t.food).length === 1;
      const how = !S.panes.length || first ? 'rise' : split ? 'split' : 'doors';
      wall.lid.to = 0;
      stand('ask', how === 'rise');
      hang(S.opts, how, i => ask.tap(i), i => ask.over(i));
      busy(how === 'rise' ? 860 : 740);
      const { turn } = S;
      wall.after(how === 'rise' ? 760 : 700, () => {
        if (S.turn !== turn) return;
        ask.lay();
        if (q === 'mood') grip();
      });
    }
    soon();
    ask.word(first && fresh());
    notices();
    shine();
    frame();
    store();
    speak(headline, 900);
  },
  word(quick) {
    const q = S.q, any = picked(), last = q === 'who' || S.edit, must = S.t.must.length;
    const [b, l] = q === 'mood' && S.moved ? [W.MOOD[W.mood5(S.mood)], '하루로 짭니다'] : W.ASK[q], bold = q === 'sub' ? `${E.FOOD[E.top(S.t.food)]} 중에서` : b;
    const sub = S.before ? W.HINT.before : q === 'area' ? W.HINT.area : q === 'do' ? W.HINT.do.map(x => W.bits(x)).join('<br>') : q === 'mood' ? W.HINT.mood
      : this.turned();
    tell(bold, l, sub, [
      { key: 'go', kind: q === 'who' && !any ? 'side' : 'main', text: any ? (S.edit ? '이렇게 바꾸기' : '다음') : '상관없음', run: () => ask.done() },
      q === 'area' && { key: 'find', text: must ? `꼭 갈 곳 ${must}` : '꼭 갈 곳 찾기', say: must ? `꼭 갈 곳 ${W.count(must)} 곳 담음, 더 찾기` : '', run: () => scene.find() },
      { key: 'back', kind: 'bare', text: S.edit ? '그만두기' : '이전', run: () => nav.back() },
      !last && q !== 'area' && { key: 'end', kind: 'bare', text: '바로 코스 짜기', run: () => { S.skip = true; ask.done(); } },
    ], quick);
  },
  /* 방금 답으로 하루가 얼마나 달라졌는지. 첫 답 앞의 하루는 보신 적이 없으니 둘째 답부터 말한다. 고치러 오셨을 때는 방금 답이 없다 */
  turned() {
    if (S.edit || !S.changed || !S.day || S.asked.length < 2) return '';
    if (S.news.length) return W.news(S.news);
    return `방금 고르신 것으로 코스${S.changed < S.day.stops.length ? `의 <em>${W.count(S.changed)} 곳</em>이` : '가 <em>모두</em>'} 바뀌었습니다.`;
  },
  /* 고른 칸은 넓어지고 색이 남는다. 두 번 고른 칸은 더 넓다 */
  lay() {
    if (S.q === 'mood') {
      const [a, b] = S.panes, lean = clamp(-1, 1, (S.mood - .5) * 3.2);
      a.w.to = 1 - S.mood;
      b.w.to = S.mood;
      a.dim.to = Math.max(0, lean) * .3;
      b.dim.to = Math.max(0, -lean) * .3;
      a.tone.to = Math.max(0, lean);
      b.tone.to = Math.max(0, -lean);
      return wall.go();
    }
    const any = Object.keys(S.on).length > 0;
    wall.lid.to = Object.values(S.on).includes(2) && S.q !== 'who' ? 1 : 0;
    S.panes.forEach(p => {
      const n = S.on[p.id] || 0, h = S.hover === p.id, label = p.el.querySelector('.v').textContent;
      p.w.to = [any ? .8 : 1, tall() ? 2.7 : 2.1, tall() ? 4.2 : 3.5][n] * (h ? (n ? 1.05 : 1.6) : 1);
      p.dim.to = n || h || !any ? 0 : .42;
      p.tone.to = n || h || !any ? 0 : 1;
      p.zoom.to = h ? 1.025 : 1;
      p.el.setAttribute('aria-pressed', !!n);
      p.el.setAttribute('aria-label', n === 2 && S.q !== 'who' ? `${label}, 더 많이` : label);
      p.el.querySelector('.at').textContent = n === 2 && S.q !== 'who' ? '더 많이' : '';
    });
    wall.go();
  },
  over(i) {
    const id = S.panes[i]?.id ?? null;
    if (S.q === 'mood' || S.q === 'area' || id === S.hover) return;
    S.hover = id;
    if (id && sound.ctx) sound.tick();
    this.lay();
    shine();
  },
  tap(i) {
    const p = S.panes[i];
    if (!p || S.scene !== 'ask') return;
    if (S.q === 'mood') {
      this.slide(clamp(.14, .86, S.mood + (i ? .24 : -.24)));
      sound.slide(.2);
      return sound.tok(.6, .16);
    }
    if (S.q === 'who') {
      S.on = { [p.id]: 2 };
      sound.tok(.7);
      this.lay();
      shine();
      busy(300);
      return wall.after(320, () => this.done());
    }
    const n = ((S.on[p.id] || 0) + 1) % (S.q === 'sub' ? 2 : 3);
    if (n) S.on[p.id] = n; else delete S.on[p.id];
    if (n) sound.slide(.2);
    sound.tok(n ? .8 : .45, n ? .17 : 0);
    S.before = false;
    this.lay();
    shine();
    this.word(true);
    tryout();
    store();
    speak(`${p.el.querySelector('.v').textContent} ${['빼기', '고름', '더 많이'][n]}`);
  },
  slide(m) {
    const was = W.mood5(S.mood);
    S.mood = clamp(.12, .88, m);
    S.moved = true;
    S.before = false;
    if (W.mood5(S.mood) !== was) { sound.tick(); tryout(); speak(`${W.MOOD[W.mood5(S.mood)]} 하루`); }
    this.lay();
    shine();
    this.word(true);
    store();
  },
  /* 손짓이 끊겨 밀기 전의 분위기로 돌아간다 */
  settle(was) {
    Object.assign(S, was);
    this.lay();
    shine();
    this.word(true);
    tryout();
  },
  /* 답을 정한다. 셈은 뒤에서 하고, 그동안 고른 사진이 병풍을 채운다 */
  async done() {
    if (S.scene !== 'ask' || isBusy() || S.leaving) return;
    S.leaving = true;
    clearTimeout(trying);
    const q = S.q, before = S.day, t = answer(S.on), on = S.on, any = picked(), end = S.skip, asked = S.asked.includes(q) ? S.asked : [...S.asked, q];
    if (!S.edit) {
      const { asked: had, day, changed, news, mood, moved, before: known } = S;
      S.past.push({ q, t: S.t, asked: had, day, changed, news, on: { ...on }, mood, moved, before: known });
    }
    const turn = S.turn += 1;
    S.t = t;
    S.asked = asked;
    S.hover = null;
    sound.tok(.8);
    $('.grip')?.remove();
    if (q === 'area') { busy(260); city.prepare(Object.keys(t.area).slice(0, 3), t.from, t.to); }
    const shut = q === 'area' ? Promise.resolve() : close((p, i) => !any || (q === 'mood' ? i === (S.mood > .5 ? 1 : 0) : !!on[p.id]));
    const work = think(t, asked, end).then(r => { if (S.turn === turn && !S.edit) sketch(r.day); return r; });
    const [r] = await Promise.all([work, shut]);
    if (S.turn !== turn) return;
    S.day = r.day;
    S.changed = before ? E.moved(before, r.day) : 0;
    S.news = before ? r.day.stops.filter(s => !before.stops.some(b => b.id === s.id)).map(s => PLACE[s.id].name) : [];
    if (S.edit) return scene.remake(r.day);
    r.next ? this.enter(r.next) : scene.day();
  },
  redraw() { shine(); this.word(true); notices(); },
  /* 못 드시는 것이 바뀌면 사진에 적힌 보기와 모형 위의 길을 새로 고른다 */
  refresh() {
    S.opts = choices(S.q);
    for (const p of S.panes) {
      const hint = p.el.querySelector('.hint'), o = S.opts.find(x => x.id === p.id);
      if (hint && o) hint.textContent = o.hint;
    }
    tryout();
    notices();
    store();
    /* 다음 답이 무엇을 바꾸었는지는 새 답지로 짠 하루와 견준다 */
    const { turn } = S;
    if (S.day && !S.edit) brain.plan(S.t).then(d => { if (S.turn === turn) S.day = d; });
  },
  /* 켜 둔 채 두신 사이에 날짜나 시작 시각이 지났으면 앞으로 옮기고 그렇게 말한다. 고치기 전의 하루는 그대로 둔다 */
  wake() {
    const was = S.t, t = S.leaving ? null : forward(was);
    if (!t) return;
    const { date, from } = S.t = t;
    for (const p of S.past) p.t = { ...p.t, date, from };
    this.refresh();
    notices({ key: 'forward', text: W.forwarded(was, t, now().date) });
  },
};
/* 답을 고치러 왔을 때는 지금 하루의 답을 그대로 켜 둔다 */
function had(q) {
  if (q === 'who') return S.t.who ? { [S.t.who]: 2 } : {};
  const all = Object.entries(S.t[q] || {});
  return Object.fromEntries(all.map(([k, v]) => [k, q !== 'area' && q !== 'sub' && all.length > 1 && v > .8 ? 2 : 1]));
}
/* 앞 물음으로 되돌아간다. 그때 고른 것까지 그대로 */
function undo(more) {
  const p = S.past.pop();
  S.turn = (S.turn || 0) + 1;
  if (!p) return more ? null : scene.time(nav.has('to') ? 'to' : 'from');
  Object.assign(S, { t: p.t, asked: p.asked, day: p.day, changed: p.changed, news: p.news || [] });
  if (more) return null;
  sound.tok(.5);
  if (p.q === 'area') S.draft = null; else if (p.day) sketch(p.day);
  return ask.enter(p.q, p, { push: false });
}
nav.teach('ask', undo);
nav.teach('day', more => { S.edits = []; undo(more); });

/* ---------- 조용함과 북적임 사이의 손잡이 ---------- */
function grip() {
  $('.grip')?.remove();
  const g = make('button', 'grip');
  g.innerHTML = '<svg viewBox="0 0 26 26" aria-hidden="true"><path d="M9 7l-6 6 6 6M17 7l6 6-6 6"/></svg>';
  for (const [k, v] of Object.entries({ role: 'slider', 'aria-label': '하루의 분위기', 'aria-valuemin': 0, 'aria-valuemax': 100 })) g.setAttribute(k, v);
  /* 글쇠로는 한 번에 한 단계씩 옮긴다. 누를 때마다 말이 달라져 얼마나 옮겼는지 안다 */
  g.onkeydown = e => {
    const to = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -4, End: 4 }[e.key];
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    ask.slide((clamp(0, 4, W.mood5(S.mood) + to) + .5) / 5);
  };
  wall.layer.append(g);
  place();
}
/* 손잡이는 두 사진 사이의 선을 따라다닌다. 왼쪽이 조용함이라 손잡이가 왼쪽으로 가면 북적임이 넓어진다 */
export function place() {
  const g = $('.grip');
  if (!g || !S.panes[1]) return;
  const H = wall.tall.x;
  g.style.transform = `translate3d(${S.panes[1].x0}px,${wall.floor - H / 2}px,0)`;
  g.setAttribute('aria-valuenow', Math.round(S.mood * 100));
  g.setAttribute('aria-valuetext', `${W.MOOD[W.mood5(S.mood)]} 하루`);
}
