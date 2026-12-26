/* 고치기. 손님이 정한 차례와 곳은 지키고 시각과 머무는 시간을 하루에 맞춘다. 화면에서 바로 불러도 될 만큼 가볍다 */
import { PLACES, PLACE } from './places.mjs';
import { move } from './move.mjs';
import { chosen, sheet } from './names.mjs';
import { board, doors, fit, timing, hunger, idle, trip, hollow, range, barred, tidy, five, over, WAIT, GAP, LUNCH, DINNER } from './score.mjs';
import { fits } from './hours.mjs';
import { pick } from './search.mjs';

const TIMES = { lunch: LUNCH, dinner: DINNER };
const clamp = (a, b, v) => Math.max(a, Math.min(b, v));

/* ---------- 시각 매기기 ---------- */
/* 문 앞에 door에 닿아 stay만큼 머물려 할 때 들어가는 시각과 어긋난 까닭, 어긋난 분. early는 그때까지 기다리려는 시각이다.
   까닭은 rest(온종일 쉰다), closed(닫은 뒤에 닿는다), last(마지막 입장이나 주문을 넘긴다), short(닫을 때까지 다 머물지 못한다)이다.
   아직 열지 않았으면 열 때까지 기다린다. 한 곳을 빼면 그 자리가 빌 뿐이고, 나머지는 제때를 지켜야 한다.
   어긋나도 그때 들어간 것으로 치고 다음 곳의 시각을 센다 */
function land(p, date, door, stay, early) {
  const at = tidy(Math.max(door, early)), list = doors(p, date);
  let bad = null;
  for (const [from, until, last] of list) {
    if (until <= early) continue;
    const go = Math.max(at, from);
    /* 점심 영업을 놓쳤다고 저녁 영업까지 기다리지는 않는다 */
    if (bad && go - at > WAIT) break;
    if (at >= until) { bad = { at, late: 'closed', by: at - until + stay }; continue; }
    if (go <= last && go + stay <= until) return { at: go, late: null, by: 0 };
    bad = go > last ? { at: go, late: 'last', by: go - last } : { at: go, late: 'short', by: go + stay - until };
  }
  return bad || { at, late: list.length ? 'closed' : 'rest', by: 60 };
}

/* 식당에서 드는 끼니의 이름. 새로 넣은 곳(auto)이면 닿는 때를 보고 정한다 */
function mealOf(role, door, had) {
  if (role !== 'auto') return role;
  const near = time => door <= time.to && door >= time.from - WAIT && !had.has(time.role);
  return near(LUNCH) ? 'lunch' : near(DINNER) ? 'dinner' : 'meal';
}

/* 하루의 머리. 하루 전체의 첫 곳에는 앞 길이 없다. 앞의 곳을 빼서 옛 길이 남아 있어도 정하신 시각에 여기서 시작한다.
   하루의 뒷부분만 받는 셈(retime, shelter)은 첫 곳에 적힌 앞 길과 시각을 그대로 이어받는다 */
const whole = t => ({ door: t.from, go: null });
const headOf = (stops, t) => stops[0]?.go ? { door: stops[0].arrive - stops[0].wait, go: stops[0].go } : whole(t);

/* 줄에 시각을 매기며 값과 어긋난 수(bad), 점심과 저녁 말고 더 먹는 끼니의 수(more)를 센다. out을 주면 매긴 시각을 적어 넣는다 */
function run(b, line, head, out) {
  const { t } = b, had = new Set();
  let at = head.door, prev = null, value = 0, fed = -GAP, bad = 0, eats = 0;
  for (const s of line) {
    const { p, stay } = s, eat = p.kind === 'eat', go = prev ? move(prev.id, p.id) : head.go, door = prev ? at + go.min : head.door;
    const role = eat ? mealOf(s.role, door, had) : s.role, time = TIMES[role];
    /* 끼니때까지, 그리고 앞 끼니 뒤 세 시간까지 기다린다 */
    const seat = land(p, t.date, door, stay, eat ? Math.max(fed + GAP, time ? time.from : 0) : 0);
    const wait = seat.at - door, leave = seat.at + stay, late = seat.late || (leave > t.to ? 'over' : null);
    if (late) {
      bad += 1;
      value -= seat.late ? 60 + seat.by * .05 : 3 + (leave - t.to) * .03;
    }
    value += timing(p, seat.at, leave, b);
    if (wait > 4) value -= idle(wait) * (go ? 1 : 3);
    if (prev) value -= trip(b, go, at);
    if (eat) {
      value += hunger(b, role, seat.at, had.has('dinner'));
      if (time) value -= over(seat.at, time.to) * .03;
      fed = leave;
      eats += 1;
      had.add(role);
    }
    if (prev?.kind === 'cafe' && (p.kind === 'cafe' || eat)) value -= 1.2;
    const r = stay / p.stay;
    value -= r < 1 ? .6 * (1 - r) : .15 * over(r, 1.1) ** 2;
    if (out) {
      /* 끼니때를 한 시간 넘게 지난 밥은 점심이나 저녁이라고 부르지 않는다 */
      const name = time && seat.at > time.to + 60 ? 'meal' : role;
      out.push({ ...s.stop, id: p.id, role: name, go, wait, arrive: seat.at, stay, leave, late });
    }
    at = leave;
    prev = p;
  }
  const more = over(eats, Math.max(1, had.has('lunch') + had.has('dinner')));
  return { value: value - hollow(b, at) - more * 2.5, bad, more };
}

/* 화면의 줄을 셈하는 줄로. 다른 갈래의 곳으로 바꾼 자리에는 앞 곳의 구실이 남아 있을 수 있어 갈래를 보고 다시 정한다 */
const roleOf = (p, role) => p.kind === 'eat' ? (role in TIMES || role === 'meal' ? role : 'auto') : p.kind === 'cafe' ? 'cafe' : 'see';
const lineOf = stops => stops.map(stop => {
  const p = PLACE[stop.id], [least, most] = range(p), stay = stop.stay ?? stop.leave - stop.arrive;
  return { stop, p, role: roleOf(p, stop.role), mine: !!stop.mine, stay, least, most };
});
const write = (b, line, head) => {
  const out = [];
  run(b, line, head, out);
  return out;
};

/* 머무는 시간을 조금씩 바꿔 보며 가장 나은 데서 멈춘다. 손으로 정한 시간은 건드리지 않는다 */
function settle(b, line, head) {
  const free = line.filter(s => !s.mine);
  for (const s of free) s.stay = clamp(s.least, s.most, five(s.stay));
  let now = run(b, line, head).value;
  const better = () => {
    const { value } = run(b, line, head);
    if (value <= now + 1e-6) return false;
    now = value;
    return true;
  };
  for (let k = 0, moved = true; k < 30 && moved; k += 1) {
    moved = false;
    for (const s of free) {
      for (const d of [30, 15, 5, -5, -15, -30]) {
        const old = s.stay;
        s.stay = clamp(s.least, s.most, old + d);
        if (s.stay !== old && better()) moved = true;
        else s.stay = old;
      }
    }
    if (!moved) moved = trade(free, better);
  }
  return now;
}
/* 하나씩 바꿔서는 나아지지 않을 때, 한 곳의 시간을 다른 곳으로 옮겨 본다 */
function trade(free, better) {
  let moved = false;
  for (const a of free) {
    for (const c of free) {
      if (a === c || a.stay + 15 > a.most || c.stay - 15 < c.least) continue;
      a.stay += 15;
      c.stay -= 15;
      if (better()) {
        moved = true;
      } else {
        a.stay -= 15;
        c.stay += 15;
      }
    }
  }
  return moved;
}

const squeeze = line => line.map(s => s.mine ? s : { ...s, stay: s.least });
/* 머무는 시간을 맞춘 줄과 그 값. 지금 시간에서 맞춰 어긋나면, 모두 가장 짧게 한 데서 다시 늘려 본다 */
function tune(b, line, head) {
  const one = line.map(s => ({ ...s })), value = settle(b, one, head);
  if (!run(b, one, head).bad) return { line: one, value };
  const two = squeeze(line).map(s => ({ ...s })), other = settle(b, two, head);
  return other > value ? { line: two, value: other } : { line: one, value };
}

/* 차례와 머무는 시간은 그대로 두고 시각만 다시 센다. 어긋난 곳에는 late에 까닭이 붙는다.
   land의 까닭 넷에, 하루를 끝낼 시각을 넘기는 over까지 다섯이다 */
export function retime(stops, raw) {
  const t = sheet(raw);
  return write(board(t), lineOf(stops), headOf(stops, t));
}

/* 차례를 지키며 끼니때와 해 지는 때가 흐트러지지 않게 머무는 시간을 고친다 */
export function ease(stops, raw) {
  const t = sheet(raw);
  return fitted(stops, t, whole(t));
}
function fitted(stops, t, head) {
  const b = board(t);
  return write(b, tune(b, lineOf(stops), head).line, head);
}

/* ---------- 다른 곳 ---------- */
/* 뒤의 곳들이 몇 분 늦어져도 괜찮은가 */
function slack(b, stops) {
  if (!stops.length) return 0;
  const line = lineOf(stops).map(s => ({ ...s, stay: s.mine ? s.stay : Math.min(s.stay, Math.max(s.least, s.stay - 15)) }));
  let most = 0;
  for (let m = 5; m <= 60 && !run(b, line, { door: stops[0].arrive + m, go: null }).bad; m += 5) most = m;
  return most;
}

/* i번째 자리에 올 수 있는 곳을 맞는 차례로. 그 시각에 들어갈 수 있고, 앞뒤 곳에서 가깝고, 뒤의 시각을 흐트러뜨리지 않는 곳만.
   옮기는 시간이 스무 분 넘게 느는 곳은 권하지 않는다. 고르신 동네 밖은 열 분까지만 보고, 안에 있는 곳보다 늘 뒤에 둔다 */
function rivals(b, stops, i, head, test = () => true) {
  const { t } = b, s = stops[i], old = PLACE[s.id], eat = old.kind === 'eat', time = TIMES[s.role];
  const used = new Set([...stops.map(x => x.id), ...t.skip]), rest = stops.filter((_, k) => k !== i).map(x => PLACE[x.id]);
  const after = stops[i + 1], next = after && PLACE[after.id], due = after ? after.arrive : Infinity, room = slack(b, stops.slice(i + 1));
  const { door, go } = head;
  /* 하루의 뒷부분만 받았으면 앞 곳을 모르니, 지금 곳까지 온 다음 거기서 옮겨 가는 것으로 넉넉히 센다 */
  const before = stops[i - 1] || (go ? s : null), from = stops[i - 1] ? before.leave : door;
  const was = (i ? s.go.min : 0) + (after ? after.go.min : 0), cafe = i > 0 && PLACE[stops[i - 1].id].kind === 'cafe';
  const list = [];
  for (const p of PLACES) {
    if (used.has(p.id) || (p.kind === 'eat') !== eat || barred(p, t) || !test(p)) continue;
    if (eat && rest.some(q => q.sub === p.sub)) continue;
    if (p.kind === 'cafe' && (cafe || next && next.kind !== p.kind && next.kind === 'eat' || next?.kind === 'cafe')) continue;
    const come = before && move(before.id, p.id), leave = after && move(p.id, after.id), a = come?.min ?? 0, c = leave?.min ?? 0;
    const away = b.goals.length > 0 && !t.area[p.area] && !s.far;
    if (a > 40 || c > 40 || a + c > was + (away ? 10 : 20)) continue;
    const at = from + a, [least, most] = range(p), span = five((after ? due - c : t.to) - tidy(at));
    const stay = clamp(least, most, Math.min(span, Math.max(p.stay, s.stay)));
    const seat = land(p, t.date, at, stay, time ? time.from : 0), out = seat.at + stay, push = over(out + c, due);
    if (seat.late || seat.at - at > WAIT || out > t.to || push > room || time && (seat.at < time.from || seat.at > time.to)) continue;
    let v = fit(p, t).score + timing(p, seat.at, out, b) - (come ? trip(b, come, from) : 0) - (leave ? trip(b, leave, out) : 0) - push * .01;
    /* 쉬던 자리에는 다른 카페가 먼저 */
    if (p.kind === old.kind) v += p.kind === 'cafe' ? .6 : .12;
    if (p.kind === 'cafe' && rest.some(q => q.kind === 'cafe')) v -= .6;
    v -= rest.filter(q => q.sub === p.sub).length * .3;
    if (away) v -= 1.5;
    list.push({ id: p.id, sub: p.sub, kind: p.kind, score: v });
  }
  return list.sort((x, y) => y.score - x.score);
}
/* 첫째는 가장 잘 맞는 곳, 그 뒤로는 앞에 나온 것과 결이 다른 곳을 섞는다 */
export function others(stops, i, raw, n = 6) {
  const t = sheet(raw), left = rivals(board(t), stops, i, whole(t)), out = [];
  const alike = (x, k) => out.filter(o => o[k] === x[k]).length, own = x => x.score - alike(x, 'sub') * .5 - alike(x, 'kind') * .08;
  while (out.length < n && left.length) {
    const next = left.reduce((a, x) => own(x) > own(a) ? x : a);
    out.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return out.map(({ id, score }) => ({ id, score }));
}

/* ---------- 넣고 빼기 ---------- */
/* 떠난 동네로 되돌아가는 수 */
const back = line => line.reduce((n, s, i) => {
  const here = s.p.area;
  return n + (i > 1 && here !== line[i - 1].p.area && line.slice(0, i - 1).some(x => x.p.area === here));
}, 0);
/* 하나하나 머무는 시간까지 맞춰 보고 가장 나은 것을 고른다 */
function choose(b, found) {
  const tried = found.map(f => {
    const { line, value } = tune(b, f.line, f.head);
    return { ...f, line, value: value - f.loss };
  });
  return tried.reduce((a, f) => f.value > a.value ? f : a);
}
const rough = (a, c) => c.value - a.value;

/* 찾아 넣은 곳을 가장 좋은 자리에 넣는다. 시간이 모자라면 다른 곳을 짧게 하고, 그래도 모자라면 덜 맞는 곳부터 뺀다.
   그 곳이 닫혀 있거나 셋을 빼도 들어가지 않으면 i가 -1이다 */
/* 한 곳을 빼서 빈 자리(room)의 앞뒤 곳 사이에 다녀올 수 있으면 앞 곳에서 가는 길을 준다. 끼니 사이라 식당은 넣지 않는다 */
const LEAST = 30, NEAR = 20;
export function between(stops, room, p, t) {
  const before = stops[room.i - 1], after = stops[room.i];
  if (p.kind === 'eat' || stops.some(s => s.id === p.id)) return null;
  const come = move(before.id, p.id), leave = move(p.id, after.id);
  if (come.min > NEAR || leave.min > NEAR || come.min + LEAST + leave.min > room.min + after.go.min) return null;
  return fits(p, t.date, room.from + come.min, LEAST, 10) && !barred(p, t) ? come : null;
}
/* at은 비어 있어 채우러 오신 자리다. 거기 그대로 들어가면 다른 곳의 차례는 건드리지 않는다 */
export function insert(stops, id, raw, at = -1) {
  const t = sheet(raw), b = board(t), p = PLACE[id], old = stops.findIndex(s => s.id === id);
  const none = { stops, i: old, cut: [], late: stops.some(s => s.late) };
  if (!p || old >= 0) return none;
  const line = lineOf(stops), head = whole(t), [least, most] = range(p), held = new Set(t.must);
  const far = b.goals.length > 0 && !t.area[p.area] && !held.has(id);
  const one = { stop: { why: fit(p, t).why, far }, p, role: roleOf(p), stay: p.stay, least, most };
  /* 명절에 여는지 모른다는 까닭만으로 끼니를 먼저 빼지는 않는다 */
  const price = p => { const { score, why } = fit(p, t); return score - (why.unsure || 0); };
  const worth = new Map(line.map(s => [s, price(s.p)])), able = line.filter(s => !s.mine && !held.has(s.p.id));
  const was = run(b, line, head);
  const tryOut = (size, strict, only = -1) => {
    const found = [];
    for (const cut of pick(able, size)) {
      const left = line.filter(s => !cut.includes(s)), lost = cut.reduce((v, s) => v + worth.get(s), 0);
      for (let i = 0; i <= left.length; i += 1) {
        if (only >= 0 && i !== only) continue;
        const next = [...left.slice(0, i), one, ...left.slice(i)], loss = lost + .85 * back(next), tight = run(b, squeeze(next), head);
        if (tight.bad > was.bad || strict && tight.more > was.more) continue;
        found.push({ line: next, cut, head, loss, value: Math.max(tight.value, run(b, next, head).value) - loss });
      }
    }
    return found;
  };
  const put = found => {
    const best = choose(b, found.sort(rough).slice(0, 5)), out = write(b, best.line, head);
    return { stops: out, i: out.findIndex(s => s.id === id), cut: best.cut.map(s => s.p.id), late: out.some(s => s.late) };
  };
  const gap = at < 0 ? [] : tryOut(0, true, at);
  if (gap.length) return put(gap);
  /* 식당을 넣으시면 그 끼니의 식당과 바꾸는 것이 먼저다. 바꿀 수 없을 때만 한 끼를 더한다 */
  for (const strict of p.kind === 'eat' ? [true, false] : [false]) {
    for (let size = 0; size <= Math.min(3, able.length); size += 1) {
      const found = tryOut(size, strict);
      if (found.length) return put(found);
    }
  }
  return none;
}

/* ---------- 나선 뒤에 늦었을 때 ---------- */
/* at번째 앞은 그대로 두고 남은 하루를 다시 맞춘다. now가 그곳에 닿기로 한 때를 지났으면 지금 닿는 것으로, 아직이면 지금 앞 곳에서 나서는 것으로 본다.
   꼭 갈 곳과 끼니는 끝까지 지키고, 나머지를 짧게 하거나 뺀다 */
export function late(stops, raw, { now, at = 0 }) {
  const t = sheet(raw), b = board(t), done = stops.slice(0, at), line = lineOf(stops.slice(at)), prev = done.at(-1), first = line[0];
  if (!first) return { stops, cut: [], short: [], end: stops.at(-1)?.leave ?? now };
  const held = new Set(t.must), gone = prev && now >= first.stop.arrive ? now - move(prev.id, first.p.id).min : now;
  const headFor = s => {
    const go = prev ? move(prev.id, s.p.id) : null;
    return { door: go ? gone + go.min : now, go };
  };
  const price = s => held.has(s.p.id) ? 40 : s.p.kind === 'eat' ? 14 : s.mine ? 4 : 1.2 + fit(s.p, t).score;
  const found = [];
  for (let size = 0; size < line.length; size += 1) {
    for (const cut of pick(line, size)) {
      const left = line.filter(s => !cut.includes(s)), head = headFor(left[0]), loss = cut.reduce((v, s) => v + price(s), 0);
      const value = Math.max(run(b, left, head).value, run(b, squeeze(left), head).value) - loss;
      found.push({ line: left, cut, head, loss, value });
    }
  }
  /* 하나나 둘까지 빼는 것은 모두 맞춰 보고, 더 많이 빼는 것은 거칠게 보아 나은 몇만 맞춰 본다 */
  const few = found.filter(f => f.cut.length < 3), many = found.filter(f => f.cut.length > 2).sort(rough).slice(0, 6);
  const best = choose(b, [...few, ...many]), rest = write(b, best.line, best.head), was = new Map(line.map(s => [s.p.id, s.stay]));
  const short = rest.filter(s => s.stay < was.get(s.id)).map(s => s.id);
  return { stops: [...done, ...rest], cut: best.cut.map(s => s.p.id), short, end: rest.at(-1).leave };
}

/* ---------- 비가 올 때 ---------- */
/* 바깥인 곳을 가까운 실내로 바꾼다. 꼭 갈 곳과 손으로 정한 곳은 그대로 둔다. 하루의 뒷부분만 주어도 된다 */
export function shelter(stops, raw) {
  const t = { ...sheet(raw), rain: true }, b = board(t), swap = [];
  let list = stops;
  for (let i = 0; i < stops.length; i += 1) {
    const s = list[i], p = PLACE[s.id];
    if (p.inside || s.mine || t.must.includes(p.id)) continue;
    const to = rivals(b, list, i, headOf(list, t), q => q.inside)[0];
    if (!to) continue;
    const q = PLACE[to.id], more = i || !s.go ? 0 : move(p.id, q.id).min;
    const next = {
      id: q.id, role: roleOf(q, s.role), stay: clamp(...range(q), s.stay), why: fit(q, t).why, far: b.goals.length > 0 && !t.area[q.area],
      arrive: s.arrive, wait: s.wait - more, go: more ? { how: s.go.how, min: s.go.min + more } : s.go,
    };
    list = list.map((x, k) => k === i ? next : x);
    list = fitted(list, t, headOf(list, t));
    swap.push({ from: p.id, to: q.id });
  }
  return { stops: list, swap, t };
}
