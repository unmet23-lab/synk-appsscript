/* 다시 짜기. 답을 고쳤을 때, 못 넣은 것을 넣을 때, 비가 올 때, 고치신 데서 무언가를 알아챘을 때 */
import { S, sound, free } from '../stage.mjs';
import * as E from '../core/engine.mjs';
import { reopen, shift, soonest } from '../core/reopen.mjs';
import { barred } from '../core/score.mjs';
import * as W from '../core/words.mjs';
import { PLACE } from '../core/places.mjs';
import { now } from '../core/calendar.mjs';
import { firstDay, since } from '../core/when.mjs';
import * as nav from '../nav.mjs';
import { brain, keep, taste, sheet, learn } from '../mind.mjs';
import * as synk from '../synk.mjs';
import { notices } from '../notes.mjs';
import { store } from '../draft.mjs';
import { time } from './time.mjs';
import { ask } from './ask.mjs';
import { day, keepsake } from './day.mjs';
import { road } from './now.mjs';
import { scene } from './index.mjs';

/* 셈이 끝났을 때 이미 다른 데로 갔으면 버린다 */
async function plan(t) {
  const turn = S.turn = (S.turn || 0) + 1, d = await brain.plan(t);
  return S.turn === turn ? d : null;
}
async function swap(t, text, edits = S.edits) {
  const was = S.scene === 'none' ? null : keepsake(text), d = await plan(t);
  if (!d) return;
  S.day = d;
  if (S.scene !== 'day' || !d.stops.length) {
    S.t = t;
    nav.forget('day');
    day.enter({ stops: d.stops });
    return;
  }
  day.change({ t, stops: d.stops, edits, was });
}

/* ---------- 답 하나 고치기 ---------- */
const edit = q => free(() => {
  S.edit = { q, t: S.t, stops: S.stops, edits: S.edits, day: S.day };
  S.back = null;
  if (q === 'time') { nav.push('edit'); time.enter('from', { sweep: false }); } else ask.enter(q);
});
nav.teach('edit', more => {
  const e = S.edit;
  S.edit = null;
  if (!e) return;
  Object.assign(S, { t: e.t, edits: e.edits, day: e.day || S.day });
  if (!more) day.enter({ stops: e.stops, how: 'again', push: false });
});
async function remake(done) {
  const e = S.edit, d = done || await plan(S.t);
  if (!d || !e) return;
  S.own = [...S.own, e.q];
  learn();
  S.edit = null;
  S.day = d;
  if (e.q === 'time') nav.forget('to');
  nav.forget('edit');
  const same = E.moved({ stops: e.stops }, d) === 0;
  day.enter({ stops: d.stops, push: false });
  if (!S.stops.length) return;
  const text = same ? '바꾸신 답으로도 가는 곳은 같습니다.' : W.fitted(e.q, S.t, E.moved({ stops: e.stops }, d));
  S.back = { text, t: e.t, stops: e.stops, edits: e.edits };
  notices();
}

/* ---------- 못 넣은 것을 넣기 ---------- */
function fix(m) {
  const f = m.fix, t = { ...S.t };
  if (f.date) { t.date = f.date; synk.going(f.date); }
  if (f.from !== undefined) t.from = f.from;
  if (f.to !== undefined) t.to = f.to;
  if (f.drop) {
    if (PLACE[f.drop]) t.must = t.must.filter(x => x !== f.drop);
    else for (const g of ['area', 'do', 'food', 'sub', 'avoid']) if (t[g]?.[f.drop]) { t[g] = { ...t[g] }; delete t[g][f.drop]; }
  }
  sound.tok(.7);
  return swap(t, W.fixed(f));
}
/* 못 드시는 것을 고친 뒤. 새로 고르신 것이 든 곳이 지금 하루에 없으면, 손으로 고쳐 두셨을 하루를 까닭 없이 흔들지 않고 그대로 둔다 */
function avoided(was) {
  const { t } = S, more = Object.keys(t.avoid).filter(k => !was[k]), less = Object.keys(was).filter(k => !t.avoid[k]);
  if (!more.length && !less.length) return null;
  if (more.length && !S.stops.some(s => barred(PLACE[s.id], t))) {
    store();
    return notices({ key: 'untouched', text: W.untouched(more) });
  }
  return swap(t, W.avoided(more, less));
}

/* ---------- 고치신 데서 알아챈 것 ---------- */
async function hunch() {
  if (S.edits.length < 2) return;
  const { edits } = S, h = await brain.hunch(S.t, edits, S.stops);
  if (!h || S.edits !== edits || S.hushed.has(h.key)) return;
  S.hunch = h;
  /* 방금 고친 것을 되돌릴 수 있게 잠깐 두었다가 여쭌다 */
  setTimeout(() => { if (S.hunch === h && S.scene === 'day') { S.back = null; notices(); } }, 2600);
}
function follow() {
  const h = S.hunch;
  if (!h) return null;
  S.hunch = null;
  S.hushed.add(h.key);
  return swap(h.t, '말씀대로 다시 짰습니다.', []);
}

/* ---------- 비 ---------- */
async function dry() {
  if (S.scene === 'now') return road.dry();
  const was = keepsake(''), { turn } = S, r = await brain.shelter(S.stops, S.t);
  if (S.turn !== turn || S.scene !== 'day') return null;
  S.hushed.add('rain');
  if (!r.swap.length) return notices({ key: 'dry', text: '가까운 실내에 바꿀 만한 곳이 없어 그대로 두었습니다. 우산을 챙겨 주세요.' });
  was.text = W.dried(r.swap);
  return day.change({ t: r.t, stops: r.stops, was });
}

/* ---------- 첫 곳의 시각이 지났을 때 ---------- */
/* 스무 분 뒤에 첫 곳에 닿는 것으로 보고, 남은 시간에 갈 수 있는 곳만 남긴다. go면 맞춘 대로 바로 나선다 */
async function hurry(go = false) {
  const was = keepsake(''), { turn } = S, start = Math.ceil((since(S.t.date) + 20) / 10) * 10;
  const r = await brain.late(S.stops, S.t, { now: start, at: 0 });
  if (S.turn !== turn || S.scene !== 'day') return;
  const t = { ...S.t, from: r.stops[0].arrive };
  was.text = `${W.without(r.cut)}${W.num(W.clock(t.from))}에 시작하도록 맞췄습니다.`;
  if (!go) return void day.change({ t, stops: r.stops, was });
  S.t = t;
  road.enter({ stops: r.stops });
  S.back = was;
  notices();
}

const undo = () => S.scene === 'now' ? road.undo() : day.undo();

/* ---------- 처음으로 ---------- */
function restart({ keep: same = false } = {}) {
  Object.assign(S, {
    t: same ? { ...S.t } : sheet(firstDay()), turn: (S.turn || 0) + 1, day: null, stops: [], pts: [], asked: [], past: [], edits: [], seen: same ? S.seen : [],
    back: null, hunch: null, note: null, edit: null, saved: null, from: null, own: [], missed: null,
    now: false, changed: 0, news: [], draw: 1, drawTo: 1, sel: -1, cur: -1, row: -1,
  });
  S.hushed.clear();
  nav.clear();
  time.enter('from');
  store();
}
/* 지난번 답으로 바로 짠다 */
async function same() {
  const from = time.at(), last = keep.days[0], length = last ? last.t.to - last.t.from : 660;
  const known = Object.fromEntries(['do', 'food', 'sub', 'mood'].map(group => [group, taste.known(group)]));
  S.play = null;
  S.t = { ...S.t, ...known, area: last?.t.area ?? S.t.area, from, to: Math.min(1560, from + length), who: last?.t.who ?? S.t.who };
  sound.tok(.9);
  const d = await plan(S.t);
  if (!d) return;
  S.day = d;
  scene.day({ stops: d.stops });
}
/* 저장해 둔 하루를 연다. 오늘 나선 하루면 바로 길 위로 */
function open(id) {
  const d = keep.day(id);
  if (!d) return;
  const stops = d.stops.filter(s => PLACE[s.id]), t = { ...sheet(d.t.date), ...d.t };
  Object.assign(S, {
    t, asked: ['area', 'do', 'food', 'mood', 'who'], past: [], edits: [], back: null, hunch: null,
    day: { stops, missing: [] }, saved: d.id, from: d.from, own: [], missed: new Set(d.missed),
  });
  const whole = reopen(stops, t);
  /* 다른 하루를 보다가 열었으면 그 하루의 방문 기록은 이어지지 않는다 */
  nav.clear();
  if (d.state === 'gone' && t.date === now().date) { S.stops = whole; nav.push('day'); road.enter({ stops: whole }); return; }
  day.enter({ stops: whole, how: 'open' });
}
/* 지난 하루를 가장 가까운 날로 옮겨 다시 간다. 지난 기록은 그대로 두고 새 하루로 저장한다 */
const ANSWERS = ['area', 'do', 'food', 'sub', 'mood', 'who', 'must'];
function revive() {
  const date = soonest(S.t), t = { ...sheet(date, S.t.from, S.t.to), ...Object.fromEntries(ANSWERS.map(k => [k, S.t[k]])) }, r = shift(S.stops, t);
  const text = [`${W.dayFull(date)}로 옮겼습니다.`, W.shifted(r, t)].filter(Boolean).join(' '), was = { ...keepsake(text), saved: S.saved };
  S.saved = S.missed = null;
  S.hushed.clear();
  synk.going(date);
  day.change({ t, stops: r.stops, was });
}
Object.assign(scene, { edit, remake, fix, avoided, hunch, follow, dry, hurry, undo, restart, same, open, revive });
