/* 여는 곳. 하던 하루가 있으면 이어 가고, 받은 하루가 있으면 그것부터 연다 */
import { S, city, app, sound, frame, letters, $ } from './stage.mjs';
import { signs } from './view/labels.mjs';
import { PLACE } from './core/places.mjs';
import { unpack, days } from './core/link.mjs';
import { load } from './core/move.mjs';
import { now, plus } from './core/calendar.mjs';
import { firstDay } from './core/when.mjs';
import { reopen, refill, shift, soonest } from './core/reopen.mjs';
import * as W from './core/words.mjs';
import * as nav from './nav.mjs';
import { brain, keep, weather, sheet, learn, sync } from './mind.mjs';
import * as synk from './synk.mjs';
import { draft } from './draft.mjs';
import { notices, recheck } from './notes.mjs';
import { time } from './scene/time.mjs';
import { ask, sketch } from './scene/ask.mjs';
import { day } from './scene/day.mjs';
import { versus } from './scene/versus.mjs';
import { build } from './scene/flow.mjs';
import { road } from './scene/now.mjs';
import { scene } from './scene/index.mjs';
import './scene/remake.mjs';
import { wake as wakeSheet } from './sheet/sheet.mjs';
import './sheet/dates.mjs';
import './sheet/find.mjs';
import './sheet/avoid.mjs';
import './sheet/taste.mjs';
import './sheet/place.mjs';
import './sheet/trip.mjs';
import './sheet/send.mjs';
import './sheet/source.mjs';
import { shapeUp } from './paint.mjs';
import './hand.mjs';

Object.assign(scene, {
  time: step => time.enter(step, { sweep: false }),
  ask: q => ask.enter(q),
  now: o => road.enter(o),
  versus,
  /* 물음이 끝나 하루가 짜인 순간이다. 고르신 취향은 이때 한 번만 적는다 */
  day(o) {
    learn();
    day.enter(o);
  },
});

/* ---------- 머리줄 ---------- */
const ear = $('#ear'), mini = $('#mini');
const hear = on => { sound.on = on; ear.setAttribute('aria-pressed', on); };
hear(synk.loud(keep.prefs.sound !== false));
ear.onclick = () => {
  hear(!sound.on);
  keep.prefs = { ...keep.prefs, sound: sound.on };
  synk.hear(sound.on);
  if (sound.on) { sound.wake(); sound.tok(); }
};
mini.onclick = () => { sound.wake(); scene.mine(S.asked.length || S.scene === 'day' || !keep.days.length ? 'taste' : 'days'); };

/* ---------- 하늘 ---------- */
/* 고른 날의 해와 날씨를 모형의 하늘에 옮기고, 비가 오면 알린다. 알림을 고를 때마다 부르지만 이미 받은 날이면 하는 일이 없다 */
let skyDate = '';
async function sky() {
  const { date } = S.t;
  if (date !== skyDate) {
    skyDate = date;
    S.sky = null;
    city.day(date);
    city.sky({ cloud: 0, wet: 0 });
  }
  if (S.sky) return;
  /* 지하철처럼 끊긴 데서 열었으면 받을 때까지 다시 묻는다. 너무 자주 부르지 않는 것은 weather가 지킨다 */
  const w = await weather.on(date);
  if (!w || S.sky || S.t.date !== date) return;
  S.sky = w;
  city.sky({ cloud: w.cloud, wet: w.kind === 'rain' ? w.wet : 0 });
  recheck();
}
scene.sky = sky;

/* ---------- 받은 하루 ---------- */
/* 받은 하루를 열면 고르던 자리가 그것으로 바뀐다. 짜 두고 저장하지 않은 하루는 먼저 「저장한 하루」에 넣는다.
   답 하나를 고치러 간 사이면 고치기 전의 하루(edit)를 넣고, 고치지 않은 받은 하루는 링크가 남아 있으니 넣지 않는다 */
function shelve() {
  const d = draft(), { t, stops: all = [], edits = [] } = d?.edit ?? d ?? {};
  if (!t || (d.scene !== 'day' && !d.edit) || t.date < now().date || (d.from === 'link' && !edits.length && !d.own?.length)) return false;
  const stops = all.filter(s => PLACE[s.id]);
  const kept = stops.length ? keep.save({ from: d.from, t, stops, title: W.titleText(t, stops), state: 'made', done: [] }) : null;
  /* 이미 저장한 그대로면 새로 넣은 것이 없다 */
  return !!kept && kept.id !== d.saved;
}
function arrive() {
  const got = unpack(location.hash);
  if (!location.hash.startsWith('#day=')) return false;
  nav.land();
  if (!got) {
    notices({ key: 'broken', text: '받은 링크가 잘려 있어 열지 못했습니다. 다시 받아 보세요.' });
    return false;
  }
  /* 어제 저녁에 시작해 자정을 넘겨 걷는 하루는 아직 지난 하루가 아니다 */
  const past = days(got.t) === 'past', date = past ? soonest(got.t) : got.t.date, t = { ...sheet(date), ...got.t, date }, kept = shelve();
  const moved = past && shift(got.stops, t);
  Object.assign(S, {
    t, asked: ['area', 'do', 'food', 'mood', 'who'], past: [], edits: [], back: null, hunch: null, edit: null, missed: null,
    saved: null, from: 'link', own: [], day: { stops: got.stops, missing: [] },
  });
  S.hushed.clear();
  day.enter({ stops: past ? moved.stops : reopen(got.stops, t), how: 'open' });
  const more = kept ? '짜던 하루는 「저장한 하루」에 넣어 두었습니다.' : past ? '' : '마음대로 고쳐 다시 보낼 수 있습니다.';
  notices({ key: 'got', text: W.bits('받은 하루입니다.', past && `날짜가 지나 ${W.dayFull(date)}로 옮겼습니다.`, past && W.shifted(moved, t), more) });
  return true;
}

/* ---------- 하던 하루 ---------- */
function resume() {
  const d = draft(), today = now().date;
  /* 첫 화면은 시각이나 날짜에 손을 대셨을 때만 잇는다 */
  if (!d || (d.scene === 'time' && !d.timed)) return false;
  /* 지난 하루는 잇지 않는다. 길 위에서 자정을 넘긴 하루와, 답만 고르던 자리는 어제 것까지 잇고 날짜는 wake가 옮긴다 */
  if (d.t.date < plus(today, -1) || (d.t.date < today && d.scene === 'day')) return false;
  Object.assign(S, {
    t: { ...sheet(d.t.date), ...d.t }, step: d.step, day: d.day, saved: d.saved, from: d.from, missed: new Set(d.missed),
    asked: d.asked || [], past: d.past || [], edits: d.edits || [], own: d.own || [], changed: d.changed || 0, news: d.news || [],
  });
  for (const k of d.hushed || []) S.hushed.add(k);
  const live = (d.stops || []).filter(s => PLACE[s.id]);
  if (d.edit) S.edit = { ...d.edit, day: d.day };
  /* 자리를 적은 뒤에 피하신다고 하신 것도 있다 */
  sync();
  if (d.scene === 'time') {
    nav.restore(d.trail);
    S.t = { ...S.t, [d.step]: d.goal };
    time.enter(d.step, { sweep: false });
    return true;
  }
  if (d.scene === 'ask') {
    nav.restore(d.trail);
    if (S.day?.stops) sketch(S.day);
    ask.enter(d.q, { on: d.on || {}, mood: d.mood, moved: d.moved, before: d.before }, { push: false }).catch(anew);
    return true;
  }
  if ((d.scene === 'day' || d.scene === 'now') && live.length) {
    nav.restore(d.trail);
    S.stops = live;
    if (d.scene === 'now') road.enter({ stops: live, push: false }); else day.enter({ stops: live, how: 'again', push: false, m: d.m });
    return true;
  }
  /* 갈 수 있는 곳이 없던 자리에서는 답을 그대로 두고 시각부터 다시 고른다 */
  scene.restart({ keep: true });
  return true;
}

/* ---------- 시작 ---------- */
/* 적어 둔 자리가 깨졌으면 버리고 새로 시작한다. 그대로 두면 새로 고쳐도 같은 데서 멈춘다 */
function anew() {
  keep.draft = null;
  scene.restart();
}
function begin() {
  if (arrive()) return;
  try {
    if (resume()) return void wake();
  } catch {
    anew();
    return;
  }
  nav.restore([]);
  time.enter('from');
}
S.t = sheet(firstDay());
shapeUp();
sound.warm();
/* 모형이 오기 전에도 말과 단추는 바로 쓸 수 있다 */
begin();
app.dataset.on = 'true';
mini.hidden = false;
const shown = city.open(S.m).then(() => {
  S.open = true;
  time.rise();
  /* 모형이 오기 전에 되살린 하루는 자리를 몰라 한가운데에 모여 있다. 이제 제자리에 놓는다 */
  if (S.pts.length) { build(); if (S.draw === 1) signs.show(); }
  if (S.draft) { S.draft = null; sketch(S.day); }
  frame(true);
  if (S.pts.length) signs.arrange();
  city.go();
  /* 곳 이름에만 쓰는 글자는 첫 화면이 선 뒤에 받아 둔다 */
  letters();
}).catch(() => {});
/* 글꼴이 늦게 오면 이름의 너비가 달라진다. 이름표를 다시 놓고 모형 위에 그린 이름도 다시 그린다 */
document.fonts.addEventListener('loadingdone', () => {
  if (S.open && S.pts.length) signs.arrange();
  city.go();
});
/* 길 자료는 첫 화면의 모형에 앞을 내주고 뒤이어 온다. 이미 짠 하루가 떠 있으면 기다리지 않고 부르고, 오면 실제 길로 다시 놓는다 */
const ways = new URL('./ways/', import.meta.url).href;
(S.stops.length ? Promise.resolve() : shown).then(() => load(ways)).then(() => brain.load(ways)).catch(() => null).then(() => {
  if (S.scene === 'day' && !S.versus) {
    const said = S.note;
    S.stops = reopen(S.stops, S.t);
    day.again(S.sel >= 0 ? S.sel : Math.max(0, S.row));
    /* 손님이 누른 것이 아니니 떠 있던 알림은 그대로 둔다 */
    if (said) notices(said);
  }
  if (S.scene === 'now') {
    S.stops = refill(S.stops);
    road.again();
  }
});
sky();

addEventListener('hashchange', () => { if (location.hash.startsWith('#day=')) arrive(); });
/* 켜 둔 채 두었다가 돌아오면 그사이 지난 날짜와 시각을 장면마다 맞추고, 펴 둔 종이도 따라 맞춘다 */
function wake() {
  if (S.hold) return;
  ({ time, ask, day })[S.scene]?.wake();
  wakeSheet();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  /* 다른 탭에서 피하신다고 하신 것도 있다 */
  sync();
  wake();
  sky();
  if (S.scene === 'now') road.step();
});
setInterval(wake, 60000);
keep.onchange = recheck;
