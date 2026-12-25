/* 찾기. 갈 수 있는 곳을 추리고, 동네를 잇는 차례마다 곳을 하나씩 붙여 보고, 가장 나은 하루를 끝까지 다듬는다 */
import { PLACES, AREAS } from './places.mjs';
import { move } from './move.mjs';
import { card, step, start, total, count, golden, tidy, barred, LUNCH, DINNER } from './score.mjs';

const TOWNS = Object.keys(AREAS);
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 88);
/* 동네마다 한가운데에서 가장 가까운 곳. 동네 사이의 거리는 이곳끼리 잰다 */
const HUB = Object.fromEntries(TOWNS.map(k => [k, PLACES.filter(p => p.area === k).sort((a, b) => km(a, AREAS[k]) - km(b, AREAS[k]))[0]?.id]));
export const apart = (a, b) => a === b ? 0 : HUB[a] && HUB[b] ? move(HUB[a], HUB[b]).min : 60;
const beside = (a, b) => a !== b && km(AREAS[a], AREAS[b]) < 6;

/* ---------- 갈 수 있는 곳 ---------- */
/* 이 하루 안에서 들어갈 수 있는 가장 이른 때와 늦은 때. 없으면 null. 끼니때처럼 때를 좁혀 볼 수도 있다 */
export function reach(b, x, from = 0, to = Infinity) {
  let first = Infinity, last = -1;
  for (const [open, until, end] of x.open) {
    const a = tidy(Math.max(open, b.t.from, from)), z = Math.min(end, to, until - x.least, b.t.to - x.least);
    if (a > z) continue;
    first = Math.min(first, a);
    last = Math.max(last, z);
  }
  return last < 0 ? null : [first, last];
}
const seated = (b, x) => b.lunch && reach(b, x, LUNCH.from, LUNCH.to) || b.dinner && reach(b, x, DINNER.from, DINNER.to);

/* 그날 그 시간에 갈 수 있는 곳을 동네마다 추리고, 판(b)에 무엇을 채울 수 있는지 적는다. wide면 이웃 동네까지, wet이면 비 오는 바깥까지 열어 둔다 */
export function survey(b, wide = false, wet = false) {
  const { t } = b, skip = new Set(t.skip), able = [];
  b.wide = wide;
  for (const p of PLACES) {
    if (skip.has(p.id) || barred(p, t)) continue;
    const x = card(b, p);
    x.span = reach(b, x);
    if (x.span) able.push(x);
  }
  /* 끼니때에 여는 집이 없는 음식은 끼니때가 아니어도 먹으러 간다 */
  for (const w of b.wants) {
    const list = able.filter(x => x.eat && x.meets & w.bit);
    if (!list.some(x => seated(b, x))) for (const x of list) x.off = true;
  }
  const fed = able.filter(x => !x.eat || x.off || x.must || seated(b, x) || b.dawn || b.night < Infinity);
  /* 비가 오면 바깥은 고르셨을 때만 */
  const dry = fed.filter(x => x.must || !t.rain || wet || x.p.inside || t.do[x.kind] || t.do[x.p.also]), list = dry.length ? dry : fed;
  const near = list.filter(x => !x.far || x.must), local = near.reduce((m, x) => m | x.meets, 0), out = new Set();
  b.full = list.reduce((m, x) => m | x.meets, 0);
  b.need = list.reduce((m, x) => m | x.must, 0);
  b.towns = b.goals.filter(k => near.some(x => x.p.area === k)).length;
  /* 설날과 추석에는 이웃 동네라도 여는 것을 확인한 집에서 먹는다 */
  const lend = x => wide || b.feast && x.eat && !x.why.unsure;
  for (const x of list) if (x.far && lend(x) && b.goals.some(k => beside(k, x.p.area))) out.add(x);
  /* 고른 동네에 없는 것만 바깥에서 찾고, 그것도 가장 가까운 데까지만 나간다 */
  for (const w of b.wants) {
    if (!(b.full & ~local & w.bit)) continue;
    const away = list.filter(x => x.far && x.meets & w.bit).map(x => [x, Math.min(...b.goals.map(k => HUB[k] ? move(HUB[k], x.id).min : 60))]);
    const least = Math.min(...away.map(x => x[1]));
    for (const [x, min] of away) if (min <= least + 5) out.add(x);
  }
  const pool = near.length || out.size ? [...near, ...[...out].filter(x => !near.includes(x))] : list;
  /* 고르신 음식 하나밖에 먹을 곳이 없을 때만 같은 것을 두 끼 먹는다 */
  const subs = new Set(pool.filter(x => x.eat).map(x => x.sub));
  b.same = subs.size === 1 && !!t.sub[[...subs][0]];
  /* 때를 놓치면 다시 못 가는 것과 그 마지막 시각 */
  b.dues = [
    ...b.wants.filter(w => b.full & w.bit).map(w => [w.bit, Math.max(0, ...pool.filter(x => x.meets & w.bit).map(x => x.span[1])), false]),
    ...pool.filter(x => x.must).map(x => [x.must, x.span[1], true]),
  ];
  return Object.fromEntries(TOWNS.map(k => [k, pool.filter(x => x.p.area === k)]));
}

/* 동네마다 볼 만한 곳만 남긴다. 두 시간씩 나눠 어느 때에나 고를 것이 남게 하고, 고른 것에 드는 곳은 넉넉히 둔다 */
const ROOM = { see: 5, eat: 4, cafe: 2 }, LESS = { see: 3, eat: 2, cafe: 1 };
function trim(b, list, quick) {
  const room = quick ? LESS : ROOM, slots = {}, got = {}, floor = b.wide ? -.6 : b.goals.length ? -.2 : .05;
  /* 이미 보여 드렸다거나 자료가 덜 확인됐다는 까닭만으로 목록에서 빼지는 않는다 */
  const core = x => x.f - (x.why.seen || 0) - (x.why.sure || 0) - (x.why.unsure || 0);
  let sees = 0;
  return [...list].sort((a, c) => c.f - a.f).filter(x => {
    const type = x.eat ? 'eat' : x.cafe ? 'cafe' : 'see';
    let ok = !!x.must;
    for (const w of b.wants) {
      if (!(x.meets & w.bit) || (got[w.bit] ||= 0) >= room.see) continue;
      ok = true;
      got[w.bit] += 1;
    }
    if (type === 'see' && !ok && core(x) < floor && sees >= 3) return false;
    for (let s = Math.floor(x.span[0] / 120); s <= Math.floor((x.span[1] + x.stay) / 120); s += 1) {
      const key = type + s;
      if ((slots[key] ||= 0) >= room[type]) continue;
      ok = true;
      slots[key] += 1;
    }
    if (ok && type === 'see') sees += 1;
    return ok;
  });
}

/* ---------- 동네를 잇는 차례 ---------- */
export function* pick(list, size, from = 0) {
  if (!size) { yield []; return; }
  for (let i = from; i <= list.length - size; i += 1) for (const rest of pick(list, size - 1, i + 1)) yield [list[i], ...rest];
}
function orders(set) {
  if (set.length < 2) return [set];
  if (set.length < 6) return set.flatMap((k, i) => orders([...set.slice(0, i), ...set.slice(i + 1)]).map(rest => [k, ...rest]));
  /* 여섯이 넘으면 다 세지 않고, 저마다에서 시작해 가까운 데로 잇는다 */
  return set.map(first => {
    const path = [first], left = new Set(set.filter(k => k !== first));
    while (left.size) {
      const k = [...left].sort((a, c) => apart(path.at(-1), a) - apart(path.at(-1), c))[0];
      path.push(k);
      left.delete(k);
    }
    return path;
  });
}
const best = (list, n) => list.map(x => x.f).sort((a, c) => c - a).slice(0, n).reduce((a, c) => a + c, 0);

/* 가 볼 만한 동네의 차례를 좋은 것부터 most개 */
const SETS = 60;
function routes(b, lists, most, wide) {
  const live = TOWNS.filter(k => lists[k].length), need = live.filter(k => lists[k].some(x => x.must)), gets = {}, gaps = {};
  for (const k of live) {
    gets[k] = lists[k].reduce((m, x) => m | x.meets, 0);
    gaps[k] = Object.fromEntries(live.map(a => [a, apart(a, k)]));
  }
  const road = path => path.reduce((n, k, i) => i ? n + gaps[k][path[i - 1]] : 0, 0);
  const cover = set => set.reduce((m, k) => m | gets[k], 0);
  let sets;
  if (b.towns) {
    const own = b.goals.filter(k => live.includes(k) && !need.includes(k)), liked = need.filter(k => b.goals.includes(k)).length;
    sets = [...pick(own, Math.min(own.length, Math.max(0, b.reach - liked)))].map(s => [...need, ...s]);
    const outer = s => live.filter(k => !b.goals.includes(k) && !s.includes(k) && s.some(a => beside(a, k)));
    if (wide || b.feast) sets.push(...sets.flatMap(s => outer(s).map(k => [...s, k])));
  } else if (need.length) {
    sets = [need, ...live.filter(k => need.length < 3 && !need.includes(k) && need.some(a => beside(a, k))).map(k => [...need, k])];
  } else {
    sets = [...live.map(k => [k]), ...[...pick(live, 2)].filter(([a, c]) => beside(a, c))];
  }
  /* 고른 것이 빠지는 묶음에는 그것이 있는 가까운 동네를 이어 본다 */
  for (const set of [...sets]) {
    const lack = b.full & ~cover(set);
    if (!lack) continue;
    const rank = k => count(gets[k] & lack) * 40 - Math.min(...set.map(a => gaps[k][a]), 60);
    for (const k of live.filter(k => !set.includes(k) && gets[k] & lack).sort((a, c) => rank(c) - rank(a)).slice(0, 2)) {
      const more = [...set, k], left = b.full & ~cover(more);
      sets.push(more);
      const last = left && live.filter(q => !more.includes(q) && gets[q] & left)
        .sort((a, c) => count(gets[c] & left) - count(gets[a] & left) || gaps[a][k] - gaps[c][k])[0];
      if (last) sets.push([...more, last]);
    }
  }
  const meals = b.lunchDue + b.dinnerDue, seen = new Set(), worth = [];
  for (const set of sets) {
    const key = [...set].sort().join();
    if (!set.length || seen.has(key)) continue;
    seen.add(key);
    const all = set.flatMap(k => lists[k]);
    const value = best(all.filter(x => !x.food), Math.max(1, b.most - meals - 1)) + best(all.filter(x => x.eat), meals) + best(all.filter(x => x.cafe), 1) * .8
      + 2 * count(cover(set) & b.full) - .3 * set.length;
    worth.push([set, value]);
  }
  /* 동네를 모두 고르시면 묶음이 수백이다. 나은 묶음만 차례를 세어 본다 */
  const list = worth.sort((a, c) => c[1] - a[1]).slice(0, SETS)
    .flatMap(([set, value]) => orders(set).map(path => [path, value - road(path) * .025]).sort((a, c) => c[1] - a[1]).slice(0, 4));
  return list.sort((a, c) => c[1] - a[1]).slice(0, most).map(x => x[0]);
}

/* ---------- 붙여 보기 ---------- */
/* 때를 놓친 것은 끝에 가서가 아니라 놓친 자리에서 뺀다. 그래야 놓치지 않은 하루가 살아남는다 */
function missed(b, st) {
  let v = 0;
  if (b.lunchDue && !st.lunch && st.at > LUNCH.to - 5) v += b.hungry;
  if (b.dinnerDue && !st.dinner && st.at > DINNER.to - 5) v += b.hungry;
  for (const [mask, last, must] of b.dues) if (st.at > last && !((must ? st.must : st.got) & mask)) v += must ? 14 : 5;
  return v;
}
/* 고른 것을 채운 값은 하루가 갈수록 무겁게 친다. 처음부터 다 치면 좋은 곳이 모두 아침에 몰린다 */
const rank = (b, st) => st.base + st.gain * Math.min(1, st.n / b.most) - st.at * .0016 - missed(b, st);
const inOrder = (list, one, most, key) => {
  let i = list.length;
  while (i && list[i - 1][key] < one[key]) i -= 1;
  if (i < most) list.splice(i, 0, one);
  if (list.length > most) list.pop();
};

/* 한 차례를 따라가며 곳을 하나씩 붙이고, 그러는 동안 본 하루 가운데 나은 것 most개를 준다. width는 붙일 때마다 남기는 수이다.
   brief면 어디든 짧게 들르고, dusk면 노을이 좋은 곳을 해 질 때에만 둔다 */
function follow(b, path, lists, { width, most, brief, dusk }) {
  const finals = [], each = Math.max(1, Math.ceil(width / 3));
  let line = [start(b)];
  for (let n = 1; n <= b.most && line.length; n += 1) {
    /* 채운 것과 끼니가 같은 하루끼리 묶어 몇 개씩만 남긴다. 서로 다른 하루를 고루 키우려는 것이다 */
    const kinds = new Map();
    for (const st of line) {
      for (let i = Math.max(0, st.pos); i <= Math.min(st.pos + 1, path.length - 1); i += 1) {
        for (const x of lists[path[i]]) {
          if (st.at > x.span[1]) continue;
          const s = step(b, st, x, brief ? x.least : x.stay);
          if (!s || dusk && x.p.when === '노을' && !golden(s)) continue;
          s.pos = i;
          s.value = total(b, s);
          if (finals.length < most || s.value > finals.at(-1).value) inOrder(finals, s, most, 'value');
          s.rank = rank(b, s);
          const kind = ((s.got * 31 + s.must) * 31 + i) * 4 + s.lunch * 2 + s.dinner;
          let list = kinds.get(kind);
          if (!list) kinds.set(kind, list = []);
          if (list.length === each && list.at(-1).rank >= s.rank) continue;
          /* 같은 곳을 차례만 바꾼 것은 나은 것 하나만 */
          const twin = list.findIndex(o => o.x === x && o.set === s.set);
          if (twin >= 0 && list[twin].rank >= s.rank) continue;
          if (twin >= 0) list.splice(twin, 1);
          inOrder(list, s, each, 'rank');
        }
      }
    }
    line = [...kinds.values()].flat().sort((a, c) => c.rank - a.rank).slice(0, width);
  }
  return finals;
}

/* ---------- 다듬기 ---------- */
export function replay(b, list, st = start(b), from = 0) {
  for (let i = from; st && i < list.length; i += 1) st = step(b, st, list[i][0], list[i][1]);
  return st;
}
/* 짠 하루를 [곳, 머무는 시간]의 줄로. 기다리는 대신 앞 곳에 더 머물기로 한 만큼도 넣는다 */
function lineOf(st) {
  const list = [];
  for (let pad = 0; st.x; pad = st.pad, st = st.prev) list.unshift([st.x, st.stay + pad]);
  return list;
}
/* 한 곳씩 붙인 자리마다의 상태. 조금 바꾼 줄은 처음으로 달라지는 자리부터만 다시 센다.
   앞 곳에 더 머문 만큼 닿는 때가 늦어져 끼니의 이름이 바뀌면 이어지지 않을 수 있고, 그 뒤는 null이다 */
function headsOf(b, list) {
  const heads = [start(b)];
  for (const [x, stay] of list) heads.push(heads.at(-1) && step(b, heads.at(-1), x, stay));
  return heads;
}

/* 짠 하루에서 한 번에 바꿔 볼 수 있는 하루를 하나씩 look에 준다. 이어지지 않는 것은 null이다.
   shuffle은 한 곳을 빼거나 다른 자리로 옮기거나 둘을 맞바꾼 것이고, renew는 pool의 새 곳을 넣거나 있던 곳을 새 곳으로 간 것이다 */
function shuffle(b, list, heads, look) {
  const run = (line, from) => look(heads[from] && replay(b, line, heads[from], from));
  for (let i = 0; i < list.length; i += 1) {
    const rest = list.filter((_, k) => k !== i);
    run(rest, i);
    for (let j = 0; j < list.length; j += 1) {
      if (j !== i && j !== i - 1) run([...rest.slice(0, j), list[i], ...rest.slice(j)], Math.min(i, j));
      if (j > i + 1) run(list.map((s, k) => k === i ? list[j] : k === j ? list[i] : s), i);
    }
  }
}
/* 한 곳을 더 넣어도 되는가. 정한 수(most)보다 하나까지는 괜찮고, 끝이 두 시간 넘게 비면 둘까지 더한다. 아이와 함께면 한 시간 넘게 빌 때만 더한다 */
function roomy(b, list, heads) {
  const left = b.t.to - (heads.at(-1)?.at ?? b.t.to);
  return list.length < b.most + (left > 120 ? 2 : left > 60 || !b.kid ? 1 : 0);
}
/* 새 곳은 이미 들르는 동네에서 찾고, 끝이 한 시간 넘게 비었으면 다른 동네의 곳도 끝에 붙여 본다.
   새 곳을 두자마자 LOSS 넘게 나빠지면 뒤를 이어 보지 않는다. 빠져 있던 것이나 비어 있는 하루의 끝을 채우는 곳은 끝까지 본다 */
const LOSS = .6;
function renew(b, list, heads, pool, look) {
  const more = roomy(b, list, heads), used = new Set(list.map(s => s[0]));
  const towns = list.reduce((m, [x]) => m | x.area, 0), got = heads.at(-1)?.got ?? 0, early = more && heads.at(-1)?.at < b.t.to - 60;
  for (const x of pool) {
    const local = x.area & towns;
    if (used.has(x) || !local && !early) continue;
    const lacked = x.must || x.meets & ~got;
    for (let i = local ? 0 : list.length; i <= list.length && heads[i] && heads[i].at <= x.span[1]; i += 1) {
      const swap = i < list.length && list[i][0].eat === x.eat, st = more || swap ? step(b, heads[i], x, x.stay) : null;
      if (!st) continue;
      if (more && (lacked || i === list.length || st.base > heads[i].base - LOSS)) look(replay(b, list, st, i));
      if (swap && (lacked || !heads[i + 1] || st.base > heads[i + 1].base - LOSS)) look(replay(b, list, st, i + 1));
    }
  }
}
/* 둘을 번갈아 해 보며 둘 다 더 나아지지 않을 때까지 되풀이한다. met에는 앞서 다듬은 하루들이 거쳐 간 하루를 적는다.
   그 가운데 하나와 같아지면 거기서부터는 같은 길이라 그만두고 null을 준다 */
function climb(b, first, pool, rounds, met) {
  let now = first;
  now.value = total(b, now);
  const look = st => {
    if (!st?.x) return;
    st.value = total(b, st);
    if (st.value > now.value + .02) now = st;
  };
  for (let turn = 0, idle = 0; idle < 2 && turn < 2 * rounds; turn += 1) {
    const was = now, list = lineOf(now), heads = headsOf(b, list);
    if (turn % 2) renew(b, list, heads, pool, look);
    else shuffle(b, list, heads, look);
    idle = now === was ? idle + 1 : 0;
    if (!met || idle) continue;
    const key = now.set + ':' + now.value.toFixed(6);
    if (met.has(key)) return null;
    met.add(key);
  }
  return now;
}
export const polish = (b, first, pool, rounds) => stretch(b, climb(b, first, pool, rounds));

/* 한 곳을 다른 때로 옮기고, 난 자리를 새 곳으로 메워 본다. 옮기기만 해도 메우기만 해도 나빠지지만 함께 하면 나아지는 일은 climb으로 넘지 못한다.
   엉뚱한 때에 있는 노을 자리를 해 질 때로 옮기는 일이 그렇다. 나은 여덟을 한 번 더 다듬고, 그 가운데 셋은 머무는 시간까지 맞춰 가장 나은 하루를 준다 */
function refill(b, st, pool) {
  const list = lineOf(st), heads = headsOf(b, list), used = new Set(list.map(s => s[0])), found = [];
  const towns = list.reduce((m, [x]) => m | x.area, 0), fill = [null, ...pool.filter(x => !x.eat && x.area & towns && !used.has(x))];
  const more = roomy(b, list, heads);
  list.forEach(([x], i) => {
    if (x.eat) return;
    const rest = list.filter((_, k) => k !== i);
    for (let j = 0; j <= rest.length; j += 1) {
      const from = Math.min(i, j);
      if (!heads[from]) break;
      /* 옮겨 갈 자리에 있던 곳은 그대로 두거나 뺀다 */
      for (const cut of j < rest.length ? [0, 1] : [0]) {
        const next = [...rest.slice(0, j), [x, x.stay], ...rest.slice(j + cut)], gap = j < i && !cut ? i + 1 : i;
        for (const y of cut || more ? fill : [null]) {
          const s = replay(b, y ? [...next.slice(0, gap), [y, y.stay], ...next.slice(gap)] : next, heads[from], from);
          if (!s?.x) continue;
          s.value = total(b, s);
          const twin = found.findIndex(o => o.set === s.set);
          if (twin >= 0 && found[twin].value >= s.value) continue;
          if (twin >= 0) found.splice(twin, 1);
          inOrder(found, s, 8, 'value');
        }
      }
    }
  });
  const good = found.map(s => climb(b, s, pool, 1)).sort((a, c) => c.value - a.value).slice(0, 3);
  return good.map(s => stretch(b, s)).reduce((a, s) => s.value > a.value ? s : a, st);
}

/* 짠 하루에 list의 곳 하나를 끼워 넣는다. 머무는 시간을 줄여서라도 넣어 보고, 자리가 없으면 덜 아쉬운 곳을 하나, 그래도 없으면 둘까지 뺀다.
   넣어서 더 나아진 하루를 주고, 끝내 나아지지 않으면 null */
const TRY = [60, 14, 8];
export function wedge(b, st, list) {
  const line = lineOf(st).map(s => s[0]), rest = list.filter(x => !line.includes(x)).sort((a, c) => c.f - a.f);
  for (let size = 0; size <= Math.min(2, line.length); size += 1) {
    let top = null;
    for (const cut of pick(line, size)) {
      const left = line.filter(x => !cut.includes(x)), heads = [start(b)];
      for (const x of left) heads.push(heads.at(-1) && step(b, heads.at(-1), x, x.least));
      for (const x of rest.slice(0, TRY[size])) {
        for (let i = 0; i <= left.length && heads[i]; i += 1) {
          if (heads[i].at > x.span[1]) break;
          let s = step(b, heads[i], x, x.least);
          for (let k = i; s && k < left.length; k += 1) s = step(b, s, left[k], left[k].least);
          if (!s) continue;
          s.value = total(b, s);
          if (!top || s.value > top.value) top = s;
        }
      }
    }
    const best = top && stretch(b, top);
    if (best?.value > st.value + .02) return best;
  }
  return null;
}

/* 끼워 넣을 자리가 없는 짧은 하루에서는 거꾸로 list의 곳에서 시작한다. 그 앞이나 뒤에 가까운 곳을 하나 두어 가장 나은 둘을 찾고, 거기서 하루를 다시 키운다 */
const NEAR = 30;
export function grow(b, list, pool) {
  const firsts = new Map(pool.map(y => [y, step(b, start(b), y, y.least)]));
  let top = null;
  const look = st => {
    if (!st) return;
    st.value = total(b, st);
    if (!top || st.value > top.value) top = st;
  };
  for (const x of [...list].sort((a, c) => c.f - a.f).slice(0, 10)) {
    const one = firsts.get(x);
    look(one);
    for (const y of pool) {
      if (x === y || move(y.id, x.id).min > NEAR) continue;
      if (one) look(step(b, one, y, y.least));
      if (firsts.get(y)) look(step(b, firsts.get(y), x, x.least));
    }
  }
  return top && polish(b, top, pool, 5);
}

/* 남는 시간은 한 곳에 몰지 않고 고루 나눈다 */
function uneven(st) {
  let v = 0;
  for (let s = st; s.x; s = s.prev) v += .12 * Math.max(0, s.stay / s.x.base - 1.1) ** 2;
  return v;
}
/* 머무는 시간을 조금씩 늘리고 줄여 빈 시간과 기다림을 없애고, 끼니때와 해 지는 때에 맞춘다 */
function stretch(b, st) {
  let now = { st, value: total(b, st) - uneven(st) };
  for (let k = 0; k < 60; k += 1) {
    const list = lineOf(now.st), heads = headsOf(b, list), was = now.value;
    list.forEach(([x, stay], i) => {
      for (const d of [-15, -5, 5, 15]) {
        if (stay + d < x.least || stay + d > x.most || !heads[i]) continue;
        const s = replay(b, list.map((one, j) => j === i ? [x, stay + d] : one), heads[i], i);
        const value = s ? total(b, s) - uneven(s) : -Infinity;
        if (value > now.value + 1e-6) now = { st: s, value };
      }
    });
    if (now.value === was) break;
  }
  now.st.value = total(b, now.st);
  return now.st;
}

/* ---------- 찾기 ---------- */
const ranked = list => list.sort((a, c) => c.value - a.value);
/* 한 차례를 훑는다. 노을이 좋은 곳은 아침에 두어도 값이 커서 해 질 때까지 남아나지 않으므로, 해 질 때에만 두고 한 번 더 훑는다 */
function sweep(b, path, lists, width, most) {
  const list = follow(b, path, lists, { width, most });
  return b.t.rain ? list : [...list, ...follow(b, path, lists, { width, most, dusk: true })];
}

/* 훑은 하루(rough)에서 시작해 끝까지 다듬은 하루 여럿을 준다. 거친 값만 보고 고르면 다듬었을 때 더 좋아질 하루를 놓치므로 여럿(tries)을 한 번씩 다듬어 보고,
   나은 하루들에 나온 곳만 모아 한 번 더 넓게 훑는다. 곳을 추린 다음이라야 좋은 차례가 드러난다 */
function dig(b, paths, lists, near, rough, { tries = 20, brief = false } = {}) {
  const found = new Map(), core = new Set(), met = new Set(), all = Object.values(lists).flat();
  const keep = st => {
    if (!(found.get(st.set)?.value >= st.value)) found.set(st.set, st);
  };
  const first = n => ranked([...found.values()]).slice(0, n);
  rough.forEach(keep);
  const good = ranked(first(tries).map(st => climb(b, st, near, 1)));
  for (let st of good.slice(0, 8)) for (; st.x; st = st.prev) core.add(st.x);
  const few = Object.fromEntries(Object.entries(lists).map(([k, list]) => [k, list.filter(x => core.has(x))]));
  good.forEach(keep);
  for (const path of paths) follow(b, path, few, { width: 60, most: 40, brief }).forEach(keep);
  return first(8).map(st => climb(b, st, all, 5, met)).filter(Boolean).map(st => stretch(b, st));
}

/* 하루의 끝 상태를 준다. 갈 곳이 하나도 없으면 null.
   차례마다 가볍게 훑고, 같은 동네를 잇는 차례끼리 묶어 나은 묶음 셋을 깊이 판다. 훑기만 한 값은 다듬은 값과 차례가 자주 달라서,
   묶음이 많으면 하루씩 다듬어 보고 고른다. 묶음마다 따로 파야 한 동네의 하루가 다른 동네에 가려지지 않는다.
   loose면 동네의 차례를 미리 정하지 않고 어디서든 짧게 들르며 이어 붙인다. 느슨한 만큼 거칠고 오래 걸려서, 빠진 것이 있을 때만 쓴다.
   훑는 폭과 남기는 수는 서로 다른 답 수백 가지에서 하루의 값과 셈의 양을 견줘 고른 것이다 */
const GROUPS = 12, DEEP = 3;
export function seek(b, lists, { quick = false, wide = false, loose = false } = {}) {
  const small = Object.fromEntries(TOWNS.map(k => [k, trim(b, lists[k], quick || loose)])), near = Object.values(small).flat();
  const tried = loose ? [] : ranked(routes(b, small, quick ? 8 : 40, wide).flatMap(path => follow(b, path, small, { width: quick ? 2 : 3, most: 1 })
    .map(({ value }) => ({ path, value }))));
  const anywhere = (width, most) => follow(b, ['any'], { any: near }, { width, most, brief: loose });
  if (quick) {
    const [top] = tried.length ? follow(b, tried[0].path, small, { width: 4, most: 1 }) : anywhere(4, 1);
    return top ? polish(b, top, near, 1) : null;
  }

  const groups = new Map();
  for (const { path } of tried) {
    const key = [...path].sort().join(), group = groups.get(key) || [];
    if (group.length < 3) groups.set(key, [...group, path]);
  }
  const all = Object.values(lists).flat(), probe = ([path]) => climb(b, ranked(sweep(b, path, small, 6, 6))[0], all, 4).value;
  let sets = [...groups.values()].slice(0, GROUPS);
  if (sets.length > DEEP) sets = ranked(sets.map(paths => ({ paths, value: probe(paths) }))).slice(0, DEEP).map(x => x.paths);
  const tries = sets.length > 1 ? 12 : 20;
  const ends = ranked(sets.length ? sets.flatMap(paths => dig(b, paths, lists, near, paths.flatMap(path => sweep(b, path, small, 18, 20)), { tries }))
    : dig(b, [['any']], { any: all }, near, anywhere(120, 40), { brief: loose }));
  if (!ends.length) return null;
  /* 가장 나은 하루가 해 질 때를 놓쳤으면, 맞춘 하루 가운데 가장 나은 것도 함께 옮기고 메워 본다 */
  const sunset = st => !!st.x && (golden(st) || sunset(st.prev)), other = sunset(ends[0]) ? null : ends.find(sunset);
  return [ends[0], other].filter(Boolean).map(st => refill(b, st, all)).reduce((a, st) => st.value > a.value ? st : a);
}
