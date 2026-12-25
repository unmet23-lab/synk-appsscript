/* 하루를 짜는 곳. 고른 것에 맞춰 장소마다 점수를 매기고, 여는 시각과 끼니때와 이동 시간을 지키며 이어 붙인다 */
import { PLACES, PLACE, AREAS, METRO } from './places.mjs';
import { sun } from './sun.mjs';

export const DO = { walk: '걷기', art: '전시', market: '시장', river: '강과 공원', shop: '가게 구경', view: '전망' };
export const FOOD = { k: '한식', j: '일식', w: '양식', c: '중식', a: '아시아', cafe: '카페' };
export const SUB = {
  k: { 'k-table': '밥상', 'k-soup': '국물', 'k-bbq': '고기', 'k-noodle': '면' },
  j: { 'j-sushi': '초밥', 'j-ramen': '라멘', 'j-tonkatsu': '돈카츠', 'j-noodle': '우동과 메밀', 'j-table': '가정식' },
  w: { 'w-pasta': '파스타', 'w-pizza': '피자', 'w-steak': '스테이크', 'w-burger': '버거' },
  c: { 'c-dimsum': '딤섬과 만두', 'c-noodle': '면', 'c-meat': '고기 요리' },
  a: { 'a-noodle': '쌀국수', 'a-thai': '태국 요리', 'a-curry': '커리' },
  cafe: { 'cf-coffee': '커피', 'cf-bread': '빵', 'cf-cake': '케이크', 'cf-tea': '차' },
};
export const WHO = { one: '혼자', two: '둘이', friends: '친구들과', kid: '아이와' };
const WHO_MARK = { one: '혼', two: '둘', friends: '친', kid: '아' };
/* 아무것도 고르지 않았을 때 먼저 떠오를 만한 곳 */
const KNOWN = new Set('gbg cdg bkc mca gjm dks nst ssp nmk lee ydh mwm gyl ddp sfd mwh cft hwg mdg tsc woo okd jin mon soi piz onA fri chb gwp bpo'.split(' '));
export const cuisine = p => p.kind === 'cafe' ? 'cafe' : p.kind === 'eat' ? p.sub[0] : null;

export const AREA = Object.fromEntries(Object.entries(AREAS).map(([k, a]) => [k, a.이름]));
export const blank = (date, from = 600, to = 1260) => ({ date, from, to, area: {}, do: {}, food: {}, sub: {}, mood: null, who: null, must: [], skip: [], rain: false });
export const weekday = date => new Date(`${date}T12:00:00+09:00`).getUTCDay();

/* 한 곳이 이 사람에게 얼마나 맞는가. 까닭을 이름별로 나눠 둔다 */
export function fit(p, t) {
  const why = {}, food = cuisine(p);
  if (KNOWN.has(p.id)) why.known = .14;
  if (t.must.includes(p.id)) why.must = 6;
  if (food && food !== 'cafe') {
    const any = Object.keys(t.food).some(k => k !== 'cafe');
    if (any) why.food = t.food[food] ? .35 + .75 * t.food[food] : -.55;
  } else if (food) { if (Object.keys(t.food).length) why.food = t.food.cafe ? .55 : -.12; }
  else if (Object.keys(t.do).length) why.do = t.do[p.kind] ? .45 + .65 * t.do[p.kind] : t.do[p.also] ? .35 + .5 * t.do[p.also] : -.42;
  if (food) { const subs = Object.keys(SUB[food]).filter(k => t.sub[k]); if (subs.length) why.sub = t.sub[p.sub] ? .75 : -.4; }
  if (Object.keys(t.area || {}).length) why.area = t.area[p.area] ? .4 : -.75;
  if (t.mood !== null) why.mood = (.42 - Math.abs(1 - p.quiet - t.mood)) * (food ? .7 : 1.05);
  if (t.who) why.who = p.who.includes(WHO_MARK[t.who]) ? .16 : t.who === 'kid' ? -.95 : -.38;
  if (t.rain) why.sky = p.inside ? .16 : -.6;
  let score = .34; for (const k in why) score += why[k];
  return { score, why };
}

const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 88);
export function move(a, b) {
  const d = km(a, b), walk = Math.max(3, Math.round(d * 1.28 / 4.4 * 60)), rail = METRO[`${a.area}-${b.area}`];
  if (walk <= 20) return { how: 'walk', min: walk };
  const bus = Math.round(9 + d * 3.4); if (a.area === b.area || !rail) return walk <= 26 ? { how: 'walk', min: walk } : { how: 'bus', min: bus };
  return bus < rail + 6 ? { how: 'bus', min: bus } : { how: 'metro', min: rail + 11, from: AREAS[a.area].역, to: AREAS[b.area].역 };
}

/* 그 시각에 가면 더 좋은가. 노을은 해가 질 때, 바깥은 어두워지기 전에 */
function timing(p, at, out, light) {
  const dark = light.set + 25; let s = 0;
  if (p.when === '노을') s += at <= light.set + 5 && out >= light.set - 25 ? .55 : at > dark ? (p.kind === 'view' && p.inside ? .1 : -.3) : -.14;
  else if (p.when === '밤') s += at >= light.set + 10 ? .5 : p.inside ? -.05 : -.45;
  else if (p.when === '아침') s += at < 660 ? .22 : 0;
  if (!p.inside && !['밤', '노을', '저녁'].includes(p.when) && out > dark) s -= .7 * Math.min(1, (out - dark) / (out - at));
  if (p.kind === 'eat') s += p.when === '저녁' ? (at > 1000 ? .1 : -.1) : at > 1000 ? -.06 : .06;
  return s;
}
const LUNCH = [675, 805], DINNER = [1020, 1185];
const tally = (o, k) => ({ ...o, [k]: (o[k] || 0) + 1 });

/* 고른 것(하고 싶은 것, 먹고 싶은 것, 그 세부)에 드는 곳인가 */
const meets = (p, [o, k]) => o === 'subs' ? p.sub === k : p.kind === k || p.also === k || cuisine(p) === k;
export function plan(t, { width = 12, combos = 5, pinned = false } = {}) {
  const light = sun(t.date), day = weekday(t.date), span = t.to - t.from, most = Math.max(1, Math.min(7, Math.round(span / 95 + .3))), pace = Math.max(1, Math.min(1.5, (span - most * 14) / (most * 62)));
  /* 고른 동네 밖은, 고른 것이 그 동네에 아예 없을 때만 본다 */
  const goes = Object.keys(t.area || {}), local = PLACES.filter(p => t.area?.[p.area] && !p.off.includes(day) && !t.skip.includes(p.id)), lacks = { do: Object.keys(t.do).filter(k => !local.some(p => p.kind === k || p.also === k)), food: Object.keys(t.food).filter(k => !local.some(p => cuisine(p) === k)), sub: Object.keys(t.sub).filter(k => !local.some(p => p.sub === k)) };
  const outside = p => goes.length > 0 && !t.area[p.area] && !t.must.includes(p.id) && !lacks.do.includes(p.kind) && !lacks.food.includes(cuisine(p)) && !lacks.sub.includes(p.sub);
  const pool = PLACES.filter(p => !outside(p) && (t.must.includes(p.id) || !t.skip.includes(p.id)) && !p.off.includes(day) && p.close > t.from + 20 && p.open < t.to - 20).map(p => { const f = fit(p, t); return { p, f: f.score, why: f.why }; });
  const lunch = t.from <= 760 && t.to >= 760, dinner = t.from <= 1130 && t.to >= 1110, meals = lunch + dinner, wantsDo = Object.keys(t.do), wantsFood = Object.keys(t.food).filter(k => k !== 'cafe');
  /* 어느 동네를 묶을지: 동네마다 가장 맞는 곳을 더해 보고 높은 묶음부터 */
  const keys = Object.keys(AREAS), need = [...new Set(t.must.map(id => PLACE[id].area))], group = {};
  for (const a of keys) group[a] = pool.filter(x => x.p.area === a);
  const worth = list => {
    const see = list.filter(x => !cuisine(x.p)).sort((a, b) => b.f - a.f), eat = list.filter(x => x.p.kind === 'eat').sort((a, b) => b.f - a.f), cafe = Math.max(0, ...list.filter(x => x.p.kind === 'cafe').map(x => x.f));
    let s = see.slice(0, Math.max(1, most - meals - 1)).reduce((n, x) => n + x.f, 0) + eat.slice(0, meals).reduce((n, x) => n + x.f, 0) + cafe * .8;
    for (const k of wantsDo) if (see.some(x => x.p.kind === k)) s += .5; for (const k of wantsFood) if (eat.some(x => cuisine(x.p) === k)) s += .45; return s;
  };
  let sets = []; for (let i = 0; i < keys.length; i += 1) for (let j = i; j < keys.length; j += 1) { const s = i === j ? [keys[i]] : [keys[i], keys[j]]; if (need.length <= 2 && !need.every(a => s.includes(a))) continue; sets.push({ s, v: worth(s.flatMap(a => group[a])) - (i === j ? 0 : .013 * METRO[`${keys[i]}-${keys[j]}`] + .18) }); }
  if (need.length > 2) sets = [{ s: need, v: 0 }];
  /* 가고 싶은 동네를 고르셨으면 그 안에서 짠다. 하나만 고르셨으면 가까운 이웃 한 곳까지는 살짝 열어 둔다 */
  if (goes.length && need.length <= 2) { const inside = sets.filter(x => x.s.every(a => t.area[a] || need.includes(a))), near = goes.length > 1 ? [] : sets.filter(x => x.s.includes(goes[0]) && !inside.includes(x) && METRO[`${x.s[0]}-${x.s[1]}`] <= 14).map(x => ({ ...x, v: x.v - 2.6 }));  sets = [...inside, ...near]; }
  /* 고른 동네에 없는 것은, 그것이 있는 가장 가까운 동네까지 이어 짠다. 둘이 없으면 한 동네에 둘 다 있는 곳부터 본다 */
  const lost = Object.entries(lacks).flatMap(([what, list]) => list.map(k => x => what === 'do' ? x.p.kind === k || x.p.also === k : what === 'food' ? cuisine(x.p) === k : x.p.sub === k)).filter(has => pool.some(has));
  if (goes.length && need.length <= 2 && lost.length) {
    const home = goes.slice(0, 2), out = keys.filter(a => !home.includes(a)), away = a => Math.min(...home.map(g => METRO[`${g}-${a}`])), covers = list => lost.every(has => list.some(a => group[a].some(has))), far = [];
    for (let i = 0; i < out.length; i += 1) for (let j = i; j < out.length; j += 1) { const l = i === j ? [out[i]] : [out[i], out[j]]; if (covers([...home, ...l])) far.push({ s: [...home, ...l], v: 90 - l.reduce((n, a) => n + away(a), 0) - l.length * 7 }); }
    sets.push(...far.sort((a, b) => b.v - a.v).slice(0, 2));
  }
  sets.sort((a, b) => b.v - a.v); { const seen = new Set(); sets = sets.filter(x => { const k = [...new Set(x.s)].sort().join(); return !seen.has(k) && seen.add(k); }); } const wants = [...[...wantsDo, ...Object.keys(t.food)].map(k => ['did', k]), ...Object.keys(t.sub).map(k => ['subs', k])];

  let best = null;
  for (const { s: areas } of sets.slice(0, combos)) {
    const list = areas.flatMap(a => group[a]); let beam = [{ at: t.from, last: null, score: 0, stops: [], ids: ' ', did: {}, subs: {}, lunch: !lunch, dinner: !dinner, cafe: 0, seen: [] }];
    for (let depth = 0; depth < most; depth += 1) {
      const nextBeam = [];
      for (const st of beam) {
        for (const x of list) {
          const p = x.p; if (st.ids.includes(` ${p.id} `)) continue;
          /* 떠난 동네로 되돌아가지 않는다. 고른 동네에 없는 것을 찾아 나갔다면 돌아올 수는 있지만, 하루의 앞이나 끝에 두는 쪽을 훨씬 좋게 본다 */
          const back = st.last && p.area !== st.last.area && st.seen.includes(p.area); if (back && !(t.area[p.area] && !t.area[st.last.area])) continue;
          const go = st.last ? move(st.last, p) : null; let at = st.at + (go ? go.min : 0), wait = 0; if (at < p.open) { wait = p.open - at; if (wait > 45) continue; at = p.open; }
          let role = 'see', stay = Math.round(p.stay * (p.kind === 'eat' ? Math.min(1.2, pace) : pace) / 5) * 5; if (role === 'see' && x.f < (goes.length ? -.2 : .05) && !t.must.includes(p.id)) continue;
          if (p.kind === 'eat') { if (!st.lunch && at >= LUNCH[0] && at <= LUNCH[1] + 20) role = 'lunch'; else if (st.lunch && !st.dinner && at >= DINNER[0] && at <= DINNER[1] + 25) role = 'dinner'; else continue; }
          else if (p.kind === 'cafe') { role = 'cafe'; if (st.cafe >= (t.food.cafe ? 2 : 1) || st.last?.kind === 'cafe' || (at > 640 && at < 770) || (at > 1020 && at < 1110)) continue; }
          const out = at + stay; if (out > Math.min(p.close, t.to + 12)) continue;
          if (role !== 'lunch' && !st.lunch && out > LUNCH[1]) continue; if (role !== 'dinner' && !st.dinner && out > DINNER[1] - 4) continue;
          let v = x.f + timing(p, at, out, light) - (role === 'dinner' ? Math.max(0, Math.min(1080, t.to - 90) - at) * .007 : 0) - (go ? go.min * .011 + Math.max(0, go.min - 24) * .03 : 0) - wait * .006;
          /* 고른 것을 처음 채우는 곳에 바로 점수를 준다. 고른 것은 하루에 꼭 하나는 들어간다 */
          if (t.sub[p.sub] && !st.subs[p.sub]) v += 1.6;
          if (role === 'see') { const n = st.did[p.kind] || 0; if (t.do[p.kind] && !n || t.do[p.also] && !st.did[p.also]) v += 1.3; v -= n * (wantsDo.length === 1 && t.do[p.kind] ? .1 : .26); }
          if (role === 'lunch' || role === 'dinner') { const c = cuisine(p); if (t.food[c] && !st.did[c]) v += 1; else if (st.did[c]) v -= wantsFood.length > 1 ? .5 : .12; }
          if (role === 'cafe' && t.food.cafe && !st.cafe) v += .4;
          if (dinner && st.dinner && role !== 'dinner') v += role === 'cafe' ? .2 : p.when === '밤' || p.when === '노을' || p.kind === 'view' ? .45 : .1;
          v -= (st.subs[p.sub] || 0) * (p.kind === 'eat' ? 1.5 : .34); if (st.last && p.area !== st.last.area) v -= back ? .85 : .16;
          nextBeam.push({ at: out, last: p, score: st.score + v, stops: [...st.stops, { id: p.id, role, arrive: at, leave: out, go, wait, v }], ids: `${st.ids}${p.id} `, did: tally(st.did, cuisine(p) || (t.do[p.also] && !t.do[p.kind] ? p.also : p.kind)), subs: tally(st.subs, p.sub), lunch: st.lunch || role === 'lunch', dinner: st.dinner || role === 'dinner', cafe: st.cafe + (role === 'cafe'), seen: st.last && st.last.area !== p.area ? [...st.seen, st.last.area] : st.seen });
        }
      }
      for (const st of nextBeam) {
        let end = st.score - Math.max(0, t.to - st.at - 45) * .008 - (st.lunch ? 0 : 2.4) - (st.dinner ? 0 : 2.4);
        for (const id of t.must) if (!st.ids.includes(` ${id} `)) end -= 9; if (goes.length) { const been = goes.filter(a => st.seen.includes(a) || st.last.area === a).length; end -= (Math.min(2, goes.length) - Math.min(2, been)) * 1.6; }
        if (!best || end > best.end) best = { ...st, end, areas };
      }
      /* 같은 곳을 순서만 바꾼 것은 하나만 남기고, 끼니와 채운 답과 동네가 서로 다른 하루를 골고루 남긴다 */
      nextBeam.sort((a, b) => (b.score - b.at * .0016) - (a.score - a.at * .0016)); const kept = [], same = new Set(), kinds = {}, each = Math.max(2, Math.round(Math.sqrt(width)));
      for (const st of nextBeam) { const k = st.ids.trim().split(' ').sort().join(); if (same.has(k)) continue; same.add(k); const kind = `${+st.lunch}${+st.dinner}${wants.filter(([o, w]) => st[o][w]).length}${st.last.area}${st.at > 900}${st.at > 975}`; if ((kinds[kind] = (kinds[kind] || 0) + 1) > each) continue; kept.push(st); if (kept.length >= width * 2) break; }
      beam = kept; if (!beam.length) break;
    }
  }
  /* 고른 것이 하나라도 빠졌으면 한 번 더 넓게 짜 보고, 그래도 빠지면 가장 잘 맞는 곳 하나를 박아 두고 나머지를 짠다 */
  const lack = best ? wants.find(w => !best.stops.some(s => meets(PLACE[s.id], w))) : wants[0];
  if (width < 34 && !pinned && (!best || lack)) { const wider = plan(t, { width: 34, combos: combos + 1 }); if (!best || wider.stops.length && (wider.score > best.end || wants.every(w => wider.stops.some(s => meets(PLACE[s.id], w))))) return wider; }
  else if (best && lack && !pinned) {
    const one = pool.filter(x => meets(x.p, lack)).sort((a, b) => b.f - a.f)[0], held = one && plan({ ...t, must: [...t.must, one.p.id] }, { width: 14, combos, pinned: true });
    if (held?.stops.some(s => s.id === one.p.id)) { for (const s of held.stops) { const p = PLACE[s.id]; s.why = fit(p, t).why; if (goes.length && !t.area[p.area] && !t.must.includes(p.id)) s.far = true; } held.score -= 6; return held; }
  }
  if (!best) return { stops: [], areas: [], light };
  best.stops = settle(best.stops, t, light);
  const made = { stops: best.stops, areas: [...new Set(best.stops.map(s => PLACE[s.id].area))], light, score: best.end };
  for (const s of made.stops) { const p = PLACE[s.id]; s.why = fit(p, t).why; if (goes.length && !t.area[p.area] && !t.must.includes(p.id)) s.far = true; } return made;
}

/* 다 짠 하루를 마지막으로 다듬는다. 차례를 바꿔 보아 해 지는 곳은 해 질 때, 가까운 곳은 이어서 가게 하고, 시간이 남으면 보는 곳에 조금씩 더 머문다 */
function settle(stops, t, light, turn = true) {
  const meal = s => s.role === 'lunch' || s.role === 'dinner', free = t.to - 45, best = Math.min(1080, t.to - 90);
  const feel = list => {
    let n = 0, last = null; const seen = [];
    for (const [i, s] of list.entries()) {
      const p = PLACE[s.id]; if (!p) continue; n += timing(p, s.arrive, s.leave, light) - s.wait * .006; if (s.late || s.wait > 45) n -= 9; if (s.go) n -= s.go.min * .011 + Math.max(0, s.go.min - 24) * .03;
      if (s.role === 'lunch') { if (s.arrive < LUNCH[0] || s.arrive > LUNCH[1] + 20) n -= 9; } else if (s.role === 'dinner') { if (s.arrive < DINNER[0] || s.arrive > DINNER[1] + 25) n -= 9; n -= Math.max(0, best - s.arrive) * .007 + Math.max(0, s.arrive - 1140) * .004; }
      else if (s.role === 'cafe' && (PLACE[list[i - 1]?.id]?.kind === 'cafe' || (s.arrive > 640 && s.arrive < 770) || (s.arrive > 1020 && s.arrive < 1110))) n -= .5;
      if (last && p.area !== last) { n -= seen.includes(p.area) ? .85 : .16; seen.push(last); } last = p.area;
    }
    const end = list.at(-1).leave; if (end > t.to + 12) n -= 9; return n - Math.max(0, free - end) * .008;
  };
  const again = list => retime(list, t, true), keep = s => ({ ...s, stay: s.leave - s.arrive }); let now = again(stops.map(keep)), mood = feel(now);
  const longer = () => { for (let k = 0; k < 40 && now.at(-1).leave < free; k += 1) {
    const slow = now.map((s, i) => [i, s.id ? s.stay / PLACE[s.id].stay : 9]).filter(([i, r]) => !meal(now[i]) && !now[i].mine && r < 1.65).sort((a, b) => a[1] - b[1]); let done = false;
    for (const [i] of slow) { const next = again(now.map((s, j) => j === i ? { ...s, stay: s.stay + 5 } : s)), f = feel(next); if (f > mood) { now = next; mood = f; done = true; break; } } if (!done) break;
  } };
  const order = () => { for (let k = 0; k < 6; k += 1) {
    let top = null; for (let i = 0; i < now.length; i += 1) for (let j = 0; j < now.length; j += 1) { if (i === j) continue; const list = now.slice(), [one] = list.splice(i, 1); list.splice(j, 0, one); const next = again(list), f = feel(next); if (f > mood + .05 && (!top || f > top.f)) top = { next, f }; if (j > i) { const pair = now.slice(); [pair[i], pair[j]] = [pair[j], pair[i]]; const n2 = again(pair), f2 = feel(n2); if (f2 > mood + .05 && (!top || f2 > top.f)) top = { next: n2, f: f2 }; } }
    if (!top) break; now = top.next; mood = top.f;
  } };
  /* 바꾼 곳이 길어 문 닫는 시각이나 돌아올 시각을 넘기면, 그 앞에 넉넉히 잡은 곳부터 조금씩 줄인다 */
  const shorter = () => { for (let k = 0; k < 60; k += 1) { const shut = now.findIndex(s => s.late), to = shut >= 0 ? shut : now.at(-1).leave > t.to + 5 ? now.length - 1 : -1; if (to < 0) break; const [i, r] = now.map((s, j) => [j, j <= to && s.id && !meal(s) && !s.mine ? s.stay / PLACE[s.id].stay : 0]).sort((a, b) => b[1] - a[1])[0]; if (r < .7) break; now = again(now.map((s, j) => j === i ? { ...s, stay: s.stay - 5 } : s)); mood = feel(now); } };
  if (!turn) shorter(); longer(); if (!turn) return now; order(); longer(); return now.map(({ stay, late, ...s }) => s);
}
/* 손으로 바꾸거나 뺀 뒤에 쓴다. 차례는 그대로 두고, 끼니때와 해 지는 때가 흐트러지지 않게 다른 곳에 머무는 시간만 고친다 */
export const ease = (stops, t) => settle(stops, t, sun(t.date), false);

/* 순서와 머무는 시간을 손으로 고친 뒤 시각을 다시 맞춘다. 닫는 시각을 넘기면 late로 알린다 */
export function retime(stops, t, meals = false) {
  let at = t.from, last = null; const day = weekday(t.date);
  return stops.map(s => {
    if (s.id === null) { const out = { ...s, arrive: at, leave: at + s.stay, go: null }; at = out.leave; return out; }
    const p = PLACE[s.id], go = last ? move(last, p) : null; let arrive = at + (go ? go.min : 0); const wait = Math.max(0, p.open - arrive, meals && s.role === 'dinner' ? Math.min(1035, t.to - 75) - arrive : 0, meals && s.role === 'lunch' ? LUNCH[0] - arrive : 0); arrive += wait;
    const leave = arrive + (s.stay ?? s.leave - s.arrive); at = leave; last = p; return { ...s, go, wait, arrive, leave, late: leave > p.close || p.off.includes(day) };
  });
}

/* i번째 자리에 대신 들어갈 만한 곳 */
export function others(stops, i, t, n = 5) {
  const s = stops[i], used = new Set(stops.map(x => x.id)), prev = stops.slice(0, i).reverse().find(x => x.id), next = stops.slice(i + 1).find(x => x.id), day = weekday(t.date), light = sun(t.date);
  const meal = s.role === 'lunch' || s.role === 'dinner', from = prev ? prev.leave : t.from;
  return PLACES.filter(p => !used.has(p.id) && !t.skip.includes(p.id) && !p.off.includes(day) && (meal ? p.kind === 'eat' && !stops.some((x, k) => k !== i && x.id && PLACE[x.id].sub === p.sub) : p.kind !== 'eat')).map(p => {
    const a = prev ? move(PLACE[prev.id], p).min : 0, b = next ? move(p, PLACE[next.id]).min : 0, at = Math.max(from + a, p.open), out = at + p.stay; if (out > p.close || a > 26 || b > 26 || p.open - from - a > 40) return null;
    let v = fit(p, t).score + timing(p, at, out, light) - (a + b) * .026; if (s.id && p.kind === PLACE[s.id].kind) v += .12; if (p.kind === 'cafe' && stops.some((x, k) => k !== i && x.id && PLACE[x.id].kind === 'cafe')) v -= .6; if (Object.keys(t.area).length && !t.area[p.area] && !s.far) v -= .9; return { id: p.id, v, a, b };
  }).filter(Boolean).sort((a, b) => b.v - a.v).slice(0, n);
}

/* 다음에 무엇을 물을까. 답에 따라 지금 하루가 가장 많이 바뀌는 물음부터 */
export const ASK = {
  area: { options: () => Object.keys(AREA), with: (t, k) => ({ ...t, area: { [k]: 1 } }), open: t => !Object.keys(t.area).length && !t.must.length },
  do: { options: () => Object.keys(DO), with: (t, k) => ({ ...t, do: { [k]: 1 } }), open: t => !Object.keys(t.do).length },
  food: { options: () => Object.keys(FOOD), with: (t, k) => ({ ...t, food: { [k]: 1 } }), open: t => !Object.keys(t.food).length && t.to - t.from >= 90 },
  sub: { options: t => Object.keys(SUB[top(t.food)] || {}), with: (t, k) => ({ ...t, sub: { [k]: 1 } }), open: t => Object.keys(t.food).length > 0 && !Object.keys(t.sub).length },
  mood: { options: () => [0, 1], with: (t, k) => ({ ...t, mood: k }), open: t => t.mood === null },
  who: { options: () => Object.keys(WHO), with: (t, k) => ({ ...t, who: k }), open: t => !t.who },
};
export const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0];
/* 답 하나만 바꾼 다른 하루들. 고른 답마다 결이 가장 다른 쪽으로 하나씩 바꿔 다시 짠다 */
const OTHER = { area: { jongno: 'seongsu', seochon: 'hannam', euljiro: 'hongdae', seongsu: 'jongno', hongdae: 'euljiro', hannam: 'seochon', gangnam: 'jongno', jamsil: 'hongdae', yeouido: 'seongsu' }, do: { walk: 'market', art: 'river', market: 'art', river: 'shop', shop: 'walk', view: 'art' }, food: { k: 'j', j: 'k', w: 'c', c: 'a', a: 'w', cafe: 'k' }, who: { one: 'friends', two: 'kid', friends: 'one', kid: 'two' } };
export function versus(t) {
  const list = [], put = (say, u) => { const d = plan(u); if (d.stops.length) list.push({ say, t: u, stops: d.stops }); }, g = top(t.area), a = top(t.do), f = top(t.food);
  if (g) { const b = OTHER.area[g]; put([AREA[g], AREA[b]], { ...t, area: { [b]: 1 } }); } if (a) { const b = OTHER.do[a]; put([DO[a], DO[b]], { ...t, do: { [b]: 1 } }); } if (f) { const b = OTHER.food[f]; put([FOOD[f], FOOD[b]], { ...t, food: { [b]: 1 }, sub: {} }); }
  if (t.mood !== null) put(t.mood < .5 ? ['조용함', '북적임'] : ['북적임', '조용함'], { ...t, mood: t.mood < .5 ? .85 : .15 }); if (t.who) { const b = OTHER.who[t.who]; put([WHO[t.who], WHO[b]], { ...t, who: b }); } if (!list.length) for (const k of ['walk', 'art', 'market']) put(['상관없음', DO[k]], { ...t, do: { [k]: 1 } }); return list;
}
export function moved(a, b) { const has = new Set(b.stops.map(s => s.id)); return a.stops.filter(s => !has.has(s.id)).length; }
export function nextAsk(t, asked = [], now = plan(t, { width: 6, combos: 3 })) {
  return Object.entries(ASK).filter(([k, q]) => !asked.includes(k) && q.open(t)).map(([id, q]) => {
    const days = q.options(t).map(o => plan(q.with(t, o), { width: 5, combos: 3 })), change = days.reduce((n, d) => n + moved(now, d), 0) / Math.max(1, days.length) + ({ area: 9, do: 6, food: 4 }[id] || 0) * (asked.length < 3); return { id, change, of: now.stops.length };
  }).sort((a, b) => b.change - a.change);
}
