/* 하루 짜기. 답지 한 장으로 하루를 짜고, 넣지 못한 것은 까닭과 넣을 방법을 함께 말한다 */
import { PLACES, PLACE } from './places.mjs';
import { plus } from './calendar.mjs';
import { rest } from './hours.mjs';
import { chosen, sheet } from './names.mjs';
import { board, card, meets, barred, doors, tidy, over } from './score.mjs';
import { survey, seek, polish, wedge, grow, reach, apart } from './search.mjs';

/* quick은 고르는 동안 길을 미리 놓아 볼 때 쓰는 가벼운 셈, fix는 못 넣은 것마다 넣을 방법까지 찾아볼지, hold는 지키고 싶은 곳(번호 → 머무는 시간) */
export function plan(raw, { quick = false, fix = true, hold } = {}) {
  const t = sheet(raw), b = board(t, hold);
  /* 고른 동네에서도 실내에서도 첫 곳을 찾지 못하면, 이웃 동네와 비 오는 바깥까지 열어 본다 */
  let st = seek(b, survey(b), { quick }) || seek(b, survey(b, true, true), { quick, wide: true });
  if (st && !quick) st = fill(b, widen(b, st));
  const stops = st ? stopsOf(st, t) : [], areas = [...new Set(stops.map(s => PLACE[s.id].area))];
  const missing = wantsOf(t).filter(m => !holds(stops, m)).map(m => ({ ...m, ...reason(b, m), fix: null }));
  if (fix && !quick) advise(t, b, stops, missing);
  return { stops, areas, light: b.light, score: st?.value ?? 0, missing };
}

function stopsOf(st, t) {
  const list = [];
  for (let pad = 0; st.x; pad = st.pad, st = st.prev) {
    const { x, role, from, go } = st;
    list.unshift({
      id: x.id, role, arrive: from, leave: st.at + pad, stay: st.stay + pad, go, wait: st.wait - st.pad, why: x.why, far: x.far && !t.must.includes(x.id),
    });
  }
  return list;
}

/* 고른 동네에 갈 곳이 모자라 하루가 일찍 끝나거나 끼니를 거르면 이웃 동네까지 열어 보고, 그렇게 해서 빈 데가 줄면 그 하루를 쓴다.
   빈 데는 거른 끼니 하나와 두 시간을 저마다 1로 센다 */
const holes = (b, st) => (b.lunchDue && !st.lunch) + (b.dinnerDue && !st.dinner) + over(b.t.to - 45, st.at) / 120;
function widen(b, st) {
  const now = holes(b, st);
  if (b.wide || !b.goals.length || now < .45) return st;
  const more = seek(b, survey(b, true), { wide: true });
  if (more && holes(b, more) < now - .4) return more;
  b.wide = false;
  return st;
}

/* 갈 수 있는데도 빠진 것이 있으면 더 찾아본다. 이때부터는 곳을 둘까지 더 두며 평소만큼만 머물고, 고른 음식은 끼니때가 아니어도 먹으러 간다.
   동네의 차례를 풀어 처음부터 다시 짜 보고, 먼저 짠 하루와 다시 짠 하루에 저마다 빠진 것을 끼워 넣어 나은 쪽을 고른다.
   끼워 넣기는 어느 하루에서 시작하느냐에 따라 막히는 데가 달라서, 그래도 빠진 것이 있으면 다르게 짠 하루 둘에서 더 해 본다.
   끝내 더 채우지 못했으면 하루만 바빠진 것이라 먼저 짠 하루를 그대로 준다 */
function fill(b, st) {
  const all = [
    ...b.musts.map((_, i) => ['must', 'must', 1 << i, b.need]),
    ...b.wants.map(w => ['got', 'meets', w.bit, b.full]),
  ].filter(([, , mask, open]) => open & mask);
  const lacks = s => all.filter(([has, , mask]) => !(s[has] & mask));
  if (!lacks(st).length) return st;
  const lists = survey(b, b.wide), cards = [...b.cards.values()].filter(x => x.span);
  b.most += 2;
  for (const x of cards) {
    x.stay = x.base;
    if (x.eat && x.meets) x.off = true;
  }
  /* 하나를 넣느라 다른 것이 밀려나거나 다듬다가 새 자리가 나기도 해서, 더 나아지지 않을 때까지 되풀이한다. 짧은 하루면 빠진 것부터 두고 다시 짠다 */
  const patch = now => {
    for (let round = 0, was = null; round < 3 && now !== was; round += 1) {
      was = now;
      for (const [, meet, mask] of lacks(now)) {
        const list = cards.filter(x => x[meet] & mask), more = wedge(b, now, list) || b.most < 5 && grow(b, list, cards);
        if (more && more.value > now.value + .02) now = more;
      }
      if (now !== was) now = polish(b, now, cards.filter(x => x.area & (now.left | now.x.area)), 5);
    }
    return now;
  };
  const from = ways => ways.map(way => seek(b, lists, way)).filter(Boolean).map(patch), better = (a, s) => s.value > a.value ? s : a;
  let now = [patch(st), ...from([{ loose: true }])].reduce(better);
  if (lacks(now).length) now = from([{ quick: true }, {}]).reduce(better, now);
  const gaps = s => {
    const stops = stopsOf(s, b.t);
    return wantsOf(b.t).filter(m => !holds(stops, m)).reduce((n, m) => n + (m.ask === 'must' ? 3 : 1), 0);
  };
  return gaps(now) < gaps(st) ? now : st;
}

/* ---------- 넣지 못한 것 ---------- */
const wantsOf = t => [
  ...[...new Set(t.must)].filter(id => PLACE[id] && !t.skip.includes(id)).map(what => ({ ask: 'must', what })),
  ...['area', 'do', 'food', 'sub'].flatMap(ask => chosen(t[ask]).map(what => ({ ask, what }))),
];
const suits = (p, { ask, what }) => ask === 'must' ? p.id === what : ask === 'area' ? p.area === what : meets(p, ask, what);
/* 고른 것 하나(m)가 이 하루에 들어 있는가. 손으로 고친 뒤에도 못 넣은 것이 아직 빠져 있는지 화면이 묻는다 */
export const holds = (stops, m) => stops.some(s => suits(PLACE[s.id], m));
const able = (t, m) => PLACES.filter(p => suits(p, m) && !t.skip.includes(p.id));

function reason(b, m) {
  const { t } = b, all = able(t, m), list = all.filter(p => !barred(p, t));
  if (!list.length) {
    const keys = all.map(p => barred(p, t)), many = k => keys.filter(x => x === k).length;
    return keys.length ? { why: 'none', because: keys.reduce((a, k) => many(k) > many(a) ? k : a) } : { why: 'none' };
  }
  if (list.every(p => rest(p, t.date))) return { why: 'closed' };
  const cards = list.map(p => card(b, p)), open = cards.filter(x => reach(b, x));
  if (!open.length) return { why: cards.every(x => x.least > t.to - t.from) ? 'time' : 'hours' };
  if (m.ask === 'area') return { why: 'time' };
  /* 고른 동네나 꼭 갈 곳에서 모두 멀리 떨어진 것이면 시간이 아니라 거리 탓이다 */
  const base = [...b.goals, ...b.musts.filter(id => id !== m.what).map(id => PLACE[id].area)];
  return { why: base.length && open.every(x => base.every(k => apart(k, x.p.area) > 30)) ? 'far' : 'time' };
}

/* ---------- 이렇게 바꾸면 들어간다 ---------- */
const HALF = 30, EARLY = 360, END = 1560, SOON = 14;
const change = (t, f) => {
  if (!f.drop) return { ...t, ...f };
  const next = { ...t, must: t.must.filter(id => id !== f.drop) };
  for (const g of ['area', 'do', 'food', 'sub']) next[g] = Object.fromEntries(Object.entries(t[g]).filter(([k]) => k !== f.drop));
  return next;
};
/* 해 볼 만한 것을 적게 바꾸는 차례로. 한 시간을 1로 치고, 날을 바꾸거나 고른 것 하나를 빼는 것은 한 시간 반쯤으로 본다 */
function tries(b, m, stops) {
  const { t } = b, list = [], put = (fix, cost) => list.push({ fix, cost }), places = able(t, m).filter(p => !barred(p, t));
  const later = to => { if (to > t.to && to <= END) put({ to }, (to - t.to) / 60); };
  const sooner = from => { if (from < t.from && from >= EARLY) put({ from }, (t.from - from) / 60 + .3); };
  if (m.why === 'hours') {
    /* 가장 먼저 들어갈 수 있게 되는 끝 시각과 시작 시각. 옮겨 가는 시간이 더 들 수 있어 조금 더 늘린 것도 본다 */
    let to = Infinity, from = -1;
    for (const p of places) {
      const x = card(b, p);
      for (const [open, until, last] of x.open) {
        const at = tidy(Math.max(open, t.from)), end = Math.min(last, until - x.least);
        if (at <= end) to = Math.min(to, at + x.least);
        if (end < t.from && open <= end) from = Math.max(from, end);
      }
    }
    for (const k of [0, 1, 2]) {
      later(Math.ceil(to / HALF + k) * HALF);
      sooner(Math.floor(from / HALF - k) * HALF);
    }
  }
  if (m.why === 'closed' || m.why === 'hours') {
    const inTime = ([open, until, last]) => Math.max(open, t.from) <= Math.min(last, until - 20, t.to - 20);
    const opens = date => places.some(p => !rest(p, date) && doors(p, date).some(inTime));
    let found = 0;
    for (let n = 1; n <= SOON && found < 3; n += 1) {
      const date = plus(t.date, n);
      if (!opens(date)) continue;
      put({ date }, 1.5 + n * .1);
      found += 1;
    }
  }
  if (m.why === 'time' || m.why === 'far') {
    for (const k of [60, 120, 180]) {
      later(t.to + k);
      sooner(t.from - k);
    }
    /* 하나를 빼야 한다면 같은 갈래에서 고른 것부터 */
    const mates = wantsOf(t).filter(w => w.what !== m.what && holds(stops, w)).sort((a, c) => (c.ask === m.ask) - (a.ask === m.ask));
    mates.slice(0, 3).forEach((w, i) => put({ drop: w.what }, 1.5 + i * .4));
  }
  return list.sort((a, c) => a.cost - c.cost).slice(0, 6);
}
/* 가볍게 짜 보아 될 만한 것만 제대로 다시 짜 본다. 정말로 들어가고, 넣느라 다른 것이 새로 빠지지 않는 것만 권한다.
   제대로 짜 보는 것은 열 번까지다. 빠진 것이 여덟을 넘으면 애초에 하루에 다 넣을 수 없게 고르신 것이라, 앞의 셋만 세 번까지 찾아본다 */
function advise(t, b, stops, missing) {
  const made = new Map(), lost = new Set(missing.map(m => m.what)), many = missing.length > 8;
  let left = many ? 3 : 10;
  const day = (f, quick) => {
    const key = JSON.stringify(f) + quick;
    if (!made.has(key)) made.set(key, !quick && (left -= 1) < 0 ? null : plan(change(t, f), { quick, fix: false }));
    return made.get(key);
  };
  for (const m of many ? missing.slice(0, 3) : missing) {
    m.fix = tries(b, m, stops).find(({ fix }) => {
      if (!holds(day(fix, true).stops, m)) return false;
      const d = day(fix, false);
      return d && holds(d.stops, m) && d.missing.every(x => lost.has(x.what));
    })?.fix ?? null;
  }
}
