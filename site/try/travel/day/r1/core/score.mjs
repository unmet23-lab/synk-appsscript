/* 하루를 재는 잣대. 한 곳이 이 사람에게 얼마나 맞는지, 그 시각에 그 차례로 가면 얼마나 좋은지를 한 숫자로 센다.
   짜기와 고치기가 같은 잣대를 쓴다. 숫자는 0.1이 작은 차이, 1이 곳 하나를 바꿀 만한 차이다 */
import { sun } from './sun.mjs';
import { now, holiday } from './calendar.mjs';
import { openings, unsure } from './hours.mjs';
import { move } from './move.mjs';
import { PLACES, PLACE } from './places.mjs';
import { DO, FOOD, SUB, AREA, cuisine, chosen, sheet } from './names.mjs';

/* 문 앞에서 기다리는 시간의 끝, 두 끼 사이 */
export const WAIT = 45, GAP = 180;
/* 끼니때는 들어가는 시각이다. best는 가장 좋은 때 */
export const LUNCH = { role: 'lunch', from: 675, to: 825, best: [705, 735] };
export const DINNER = { role: 'dinner', from: 1020, to: 1200, best: [1080, 1140] };
const MEALTIMES = [480, 735, 1110];

const MARK = { one: '혼', two: '둘', friends: '친', kid: '아' };
const TOWNS = Object.keys(AREA);
const MARKS = new Map(PLACES.map((p, i) => [p.id, Math.imul(i + 1, 2654435761) >>> 0]));
/* 어두워져도 좋은 곳 */
const LATE = new Set(['밤', '노을', '저녁']);
/* 동네를 고르지 않았을 때 먼저 떠오를 만한 곳 */
const KNOWN = new Set(`gbg cdg bkc mca gjm dks nst ssp nmk lee ydh mwm gyl ddp sfd mwh cft hwg mdg tsc woo okd jin mon soi piz onA
  fri chb gwp bpo`.split(/\s+/));

/* 여는 구간은 날짜마다 한 번만 셈한다. 다른 날을 견줘 보느라 날짜가 쌓이면 비운다 */
const books = new Map();
export function doors(p, date) {
  let book = books.get(date);
  if (!book) {
    if (books.size > 30) books.clear();
    books.set(date, book = new Map());
  }
  let list = book.get(p);
  if (!list) book.set(p, list = openings(p, date));
  return list;
}

export const tidy = m => Math.ceil(m / 5) * 5;
export const five = m => Math.floor(m / 5) * 5;
const bit = town => 1 << TOWNS.indexOf(town);
export const over = (a, b) => Math.max(0, a - b);

/* ---------- 이 사람에게 맞는가 ---------- */
const DEAR = 40000;
/* 설날과 추석 당일에는 문을 닫는 집이 많다. 여는지 모르는 집은 크게 낮춰, 확인한 집이 가까이에 있으면 그 집이 먼저 온다 */
const feast = date => {
  const day = holiday(date);
  return !!day?.day && day.kind !== 'newyear';
};
/* 까닭을 이름별로 나눠 둔다. 화면은 이 이름으로 「왜 이곳인가」를 말한다 */
export function fit(p, t) {
  const why = {}, food = cuisine(p), foods = chosen(t.food), acts = chosen(t.do), lean = typeof t.mood === 'number';
  if (KNOWN.has(p.id)) why.known = chosen(t.area).length ? .14 : foods.length || acts.length || lean ? .24 : .38;
  if (t.must?.includes(p.id)) why.must = 6;
  if (food === 'cafe') {
    if (foods.length) why.food = t.food.cafe ? .55 : -.12;
  } else if (food) {
    if (foods.some(k => k !== 'cafe')) why.food = t.food[food] ? .35 + .75 * t.food[food] : -.55;
  } else if (acts.length) {
    why.do = t.do[p.kind] ? .45 + .65 * t.do[p.kind] : t.do[p.also] ? .35 + .5 * t.do[p.also] : -.42;
  }
  if (food && Object.keys(SUB[food] || {}).some(k => t.sub?.[k])) why.sub = t.sub[p.sub] ? .75 : -.4;
  if (chosen(t.area).length) why.area = t.area[p.area] ? .4 : -.75;
  if (lean) why.mood = (.42 - Math.abs(1 - p.quiet - t.mood)) * (food ? .7 : 1.05);
  /* 혼자 앉기 어려운 식당은 볼거리보다 더 크게 어긋난다 */
  if (t.who) why.who = p.who.includes(MARK[t.who]) ? .16 : t.who === 'kid' ? -.95 : t.who === 'one' && p.kind === 'eat' ? -.6 : -.38;
  if (t.rain) why.sky = p.inside ? .16 : -.6;
  if (t.been?.includes(p.id)) why.been = -1.6;
  if (t.seen?.includes(p.id)) why.seen = -.4;
  if (unsure(p, t.date)) why.unsure = !feast(t.date) ? -.45 : p.kind === 'eat' ? -3.6 : -.9;
  if (p.sure === 'low') why.sure = -.08;
  /* 예약해야만 드는 집과 아주 비싼 집은 음식을 고르지 않으신 분에게는 뒤로 물린다 */
  const picked = t.sub?.[p.sub] || foods.length > 0;
  if (p.booking === 'must') why.booking = picked ? -.15 : -1.2;
  if (p.kind === 'eat' && p.price > DEAR && !t.sub?.[p.sub]) why.dear = picked ? -.2 : -.8;
  let score = .34;
  for (const k in why) score += why[k];
  return { score, why };
}

/* 갈 수 없는 곳이면 그 까닭의 열쇠를, 갈 수 있으면 null을 준다. 못 드시는 재료를 먼저 보고, 그다음에 늘 피하신다는 갈래(hide)를 본다.
   꼭 갈 곳과 오늘 고르신 갈래는 피하지 않는다. 좁은 갈래의 답이 먼저라, 한식을 피하셔도 오늘 국물을 고르셨으면 국밥집에는 간다 */
const MEAT = ['beef', 'pork', 'chicken', 'seafood'];
export function barred(p, t) {
  const food = cuisine(p), has = p.has || [], hit = chosen(t.avoid).find(k => k !== 'veg' && has.includes(k));
  if (hit) return hit;
  /* 채식 메뉴가 조금 있다는 집(some)도 대표 음식에 고기나 해산물이 들면 채식으로는 못 드시는 집이다 */
  if (t.avoid?.veg && p.veg !== 'yes' && (has.some(k => MEAT.includes(k)) || p.kind === 'eat' && p.veg !== 'some')) return 'veg';
  if (t.must?.includes(p.id)) return null;
  /* 예약해야만 들어가는 곳은 오늘 하루에 말없이 넣지 않는다. 그 집이나 그 좁은 갈래를 고르셨을 때만 넣는다 */
  if (p.booking === 'must' && !t.sub?.[p.sub] && t.date === now().date) return 'booking';
  for (const [ask, what] of food ? [['sub', p.sub], ['food', food]] : [['do', p.kind]]) {
    if (t[ask]?.[what]) return null;
    if (t.hide?.[what]) return what;
  }
  return null;
}

/* 어디든 머물 수 있는 가장 짧은 때와 긴 때. 밥은 오래 끌지 않고, 다른 곳도 평소의 1.65배까지만 머문다 */
const LONG = 1.65;
export function range(p) {
  const eat = p.kind === 'eat';
  return [Math.min(p.stay, Math.max(20, tidy(p.stay * (eat ? .85 : .75)))), Math.max(p.stay, five(p.stay * (eat ? 1.25 : LONG)))];
}

/* ---------- 그 시각이 좋은가 ---------- */
/* 바람을 그대로 맞는 바깥 언덕과 공원과 강가 */
const open = p => !p.inside && (p.kind === 'view' || p.kind === 'river' || p.sub === 'hill' || p.sub === 'park');
const DEEP = 1320;
/* 두 때가 겹치는 분 */
const both = (at, out, from, to) => over(Math.min(out, to), Math.max(at, from));
/* 노을은 해가 질 때, 바깥은 밝을 때, 밤 자리는 어두워진 뒤에. 어긋난 만큼 조금씩 낮아져야 다듬을 때 제때로 끌려간다 */
export function timing(p, at, out, { t, light, air, chill }) {
  const { rise, set } = light, dark = set + 25, dawn = rise - 25;
  let v = 0;
  if (p.kind === 'eat') {
    const evening = at > 1000;
    return p.when === '저녁' || p.when === '밤' ? (evening ? .1 : -.1) : p.when === '아침' && at < 600 ? .25 : evening ? -.06 : .06;
  }
  /* 비가 오면 해 지는 것이 보이지 않아 때를 맞출 일이 없다 */
  if (p.kind === 'view' && p.inside && at > dark) {
    /* 안에 있는 전망대는 해가 진 뒤의 야경도 제때다. 밤에 전망을 고르셨으면 전망대부터 떠오른다 */
    v += t.do.view ? 1 : .5;
  } else if (p.when === '노을' && !t.rain) {
    /* 해가 지는 순간 그 자리에 있을 때만 노을을 본 것으로 친다. 조금 어긋난 것은 다듬을 때 그 순간으로 끌려올 만큼만 높인다 */
    const off = at < set ? set - out : at - set;
    if (at < set && out > set) v += at <= set - 5 && out >= set + 5 ? 1.7 : 1.4;
    else if (off < 40) v += .5 * (1 - off / 40);
    else v -= at > set ? .3 : .1 + .2 * Math.min(1, (off - 40) / 180);
  } else if (p.when === '밤') {
    v += at >= set + 10 ? .5 : (p.inside ? -.05 : -.35) - .1 * Math.min(1, over(set + 10, at) / 180);
  } else if (p.when === '저녁') {
    v += at >= set - 40 ? .25 : at < 720 ? -.15 : 0;
  } else if (p.when === '아침') {
    v += at < 660 ? .22 : 0;
  }
  if (p.inside) return v;
  const length = Math.max(1, out - at), night = both(at, out, dark, Infinity), noon = both(at, out, 690, 1000);
  if (!LATE.has(p.when)) v -= 1.1 * night / length;
  v -= .5 * both(at, out, 0, dawn) / length;
  /* 한겨울 밤과 한여름 한낮의 바깥은 되도록 피하고, 가더라도 오래 세워 두지 않는다 */
  if (air === 'cold') v -= .25 * night / length + .012 * over(night, 40);
  if (air === 'hot') v -= .3 * noon / length + .01 * over(noon, 60);
  /* 11월부터 3월까지 밤 10시 뒤의 언덕과 공원은 고르셨더라도 안에 있는 전망대 다음이다 */
  if (chill && open(p)) v -= 1.2 * both(at, out, DEEP, Infinity) / length;
  return v;
}

/* 끼니를 드는 때. 끼니때가 아닌 끼니는 가까운 끼니때에 붙일수록 낫다. 저녁을 거른 채(ate가 거짓) 밤이 깊으면 먹는 것이 먼저다.
   아이와 함께면 저녁이 늦는 것을 훨씬 더 싫어한다 */
export function hunger(b, role, at, ate) {
  if (role === 'meal') return -.003 * Math.min(...MEALTIMES.map(m => Math.abs(at - m))) - (ate ? 0 : .006 * over(at, DINNER.to));
  const [lo, hi] = role === 'lunch' ? LUNCH.best : b.supper, soon = over(lo, at);
  return -(role === 'lunch' ? .004 * soon : .007 * soon + .007 * over(soon, 30)) - (b.kid && role === 'dinner' ? .012 : .004) * over(at, hi);
}

/* 한 번 옮기는 수고. 스물네 분이 넘으면 크게 싫어하고, 탈 때마다 역까지 드나드는 번거로움이 따로 든다. 비가 오면 우산을 들고 다녀야 한다.
   지하철과 버스가 끊긴 밤 12시부터 새벽 5시 반까지는 타고 옮기기가 어렵다. out은 앞 곳에서 나서는 때 */
const LAST = 1440, FIRST = 1770;
export function trip(b, go, out) {
  const v = go.min * (b.t.rain ? .026 : .02) + over(go.min, 24) * .03;
  return go.how === 'walk' ? v : v + .18 + (out + go.min > LAST && out < FIRST ? 2 : 0);
}
/* 걷는 시간은 길수록, 하루에 쌓일수록 더 싫어한다 */
const tired = (b, st, go) => over(go.min, 15) * .01 + over(st.walk + go.min, b.feet) * .012 + (b.kid ? go.min * .01 : 0);
/* 문 앞에서 기다리는 시간. 스무 분이 넘으면 크게 싫어한다 */
export const idle = m => m * .006 + over(m, 20) * .045;
/* 하루가 at에 일찍 끝나 비는 시간. 한 시간 반이 넘게 비면 덜 맞는 곳이라도 하나 더 다녀오는 편이 낫다 */
export const hollow = (b, at) => over(b.t.to - 35, at) * .016 + over(b.t.to - 90, at) * .012;

/* ---------- 하루의 판 ---------- */
/* 한 건물이면 주소의 길 이름과 번호가 같다. 걸어서 이어지는 두 쇼핑몰도 한 덩어리로 센다 */
const lot = p => p.address?.match(/\S+[로길] \d+(-\d+)?/)?.[0] ?? '';
const MALLS = PLACES.filter(p => p.sub === 'mall');
const twinOf = p => MALLS.find(m => Math.hypot((m.lat - p.lat) * 111, (m.lon - p.lon) * 88) < .6) || p;
const hall = p => {
  const at = lot(p), mall = at && MALLS.find(m => lot(m) === at);
  return mall ? lot(twinOf(mall)) : at;
};
/* 동네를 고르지 않으신 하루에 섞을 세 가지 결. 궁이나 옛 골목(1), 시장이나 전시(2), 해 질 무렵의 전망이나 강(4) */
const OLD = new Set(['palace', 'hanok', 'temple', 'alley']);
const huesOf = p => (OLD.has(p.sub) ? 1 : 0) | (p.kind === 'market' || p.kind === 'art' && p.sub !== 'aquarium' ? 2 : 0)
  | (p.kind === 'view' || p.kind === 'river' || p.also === 'view' ? 4 : 0);
/* 답지에서 하루 내내 쓰는 것을 한 번만 셈해 둔다. hold는 답지에는 없지만 지키고 싶은 곳(번호 → 머무는 시간)이다 */
export function board(raw, hold = new Map()) {
  const t = sheet(raw), span = t.to - t.from, kid = t.who === 'kid', month = +t.date.slice(5, 7);
  const goals = chosen(t.area).filter(k => AREA[k]), foods = chosen(t.food).filter(k => FOOD[k] && k !== 'cafe');
  const wants = [
    ...chosen(t.do).filter(k => DO[k]).map(what => ({ ask: 'do', what, gain: 1.3 })),
    ...chosen(t.food).filter(k => FOOD[k]).map(what => ({ ask: 'food', what, gain: what === 'cafe' ? .4 : 1 })),
    ...chosen(t.sub).map(what => ({ ask: 'sub', what, gain: 1.6 })),
  ].slice(0, 30).map((w, i) => ({ ...w, bit: 1 << i }));
  const musts = [...new Set([...t.must, ...hold.keys()])].filter(id => PLACE[id] && !t.skip.includes(id)).slice(0, 30);
  /* 끼니때가 하루에 넉넉히 들면 꼭 먹고, 끝자락만 걸치면 먹어도 되고 안 먹어도 된다 */
  const lunch = t.from <= LUNCH.to && t.to >= 720, dinner = t.from <= DINNER.to && t.to >= 1065;
  const early = t.from <= 510 && t.to >= 780, late = t.to >= 1440;
  /* 다닐 곳의 수. 열한 시간이면 일곱 곳쯤이다. 조용한 쪽을 고르시면 줄여서 오래 머물고, 북적이는 쪽이면 하나 더 다닌다 */
  const each = typeof t.mood === 'number' ? 120 - 24 * t.mood : 108;
  const most = Math.min(10, Math.max(1, Math.round(span / each + .1) - (kid && span > 480 ? 1 : 0)));
  const supper = kid ? [1035, 1095] : DINNER.best;
  return {
    t, light: sun(t.date), air: month < 3 || month === 12 ? 'cold' : month === 7 || month === 8 ? 'hot' : 'mild', chill: month < 4 || month > 10,
    kid, goals, foods, wants, musts, hold, most, feast: feast(t.date), hungry: feast(t.date) ? 6 : 2.4, mix: goals.length ? 0 : wants.length ? .3 : 1,
    goal: goals.reduce((m, k) => m | bit(k), 0),
    /* 고른 동네를 몇 곳까지 이을까. 다섯 시간이면 둘, 여덟 시간이면 셋, 열한 시간이면 넷 */
    reach: Math.max(1, Math.floor((span / 60 + 1) / 3)),
    pace: Math.max(1, Math.min(1.5, (span - most * 16) / (most * 62))),
    lunch, dinner, lunchDue: t.from <= 780 && t.to >= 780, dinnerDue: t.from <= 1170 && t.to >= 1110,
    /* 이른 아침과 늦은 밤에는 고르지 않았어도 한 끼를 둘 수 있다 */
    dawn: early ? 570 : 0, night: late ? 1290 : Infinity,
    supper: [Math.min(supper[0], Math.max(DINNER.from, t.to - 90)), supper[1]],
    cafes: Math.max(t.food.cafe || kid || span >= 780 ? 2 : 1, Object.keys(SUB.cafe).filter(k => t.sub[k]).length),
    feet: kid ? 40 : 75, only: chosen(t.do).length === 1, cards: new Map(), same: false, wide: false,
    lost: musts.map(id => PLACE[id]).filter(p => !doors(p, t.date).some(([open, until]) => open < t.to && until > t.from)),
  };
}
/* 꼭 가고 싶은 곳이 그날 쉬면 그 곁이나 그 비슷한 곳을 더 반긴다. 경복궁이 쉬는 날에는 창덕궁이 먼저 떠오른다 */
const kin = (b, p) => (b.lost.some(q => q.sub === p.sub) ? .4 : 0) + (!b.goals.length && b.lost.some(q => q.area === p.area) ? .25 : 0);

/* 추운 철에는 고르지 않으신 언덕과 공원에 밤 10시까지만 있는다 */
const hoursOf = (b, p) => {
  const list = doors(p, b.t.date);
  if (!b.chill || !open(p) || b.t.do[p.kind] || b.t.do[p.also] || b.t.must.includes(p.id)) return list;
  return list.filter(([from]) => from < DEEP).map(([from, until, last]) => [from, Math.min(until, DEEP), Math.min(last, DEEP)]);
};
/* 고른 것 하나에 드는 곳인가 */
export const meets = (p, ask, what) => ask === 'sub' ? p.sub === what : p.kind === what || p.also === what || cuisine(p) === what;

/* 한 곳을 이 판에 맞춰 적는다. 같은 곳은 늘 같은 카드 한 장이다 */
export function card(b, p) {
  let x = b.cards.get(p.id);
  if (x) return x;
  const { t } = b, { score, why } = fit(p, t), food = cuisine(p), eat = p.kind === 'eat', slow = eat ? Math.min(1.15, b.pace) : b.pace;
  const held = b.hold.get(p.id), base = held || p.stay, must = b.musts.indexOf(p.id), [least, most] = held ? [held, held] : range(p);
  x = {
    /* mark는 곳마다 다른 수이다. 더한 값이 같으면 차례만 다른 같은 묶음이다 */
    p, id: p.id, mark: MARKS.get(p.id), kind: p.kind, sub: p.sub, food, eat, cafe: food === 'cafe', area: bit(p.area), base, why,
    f: score - (why.must || 0) + kin(b, p), open: hoursOf(b, p), hall: hall(p), hues: huesOf(p), stay: held || Math.round(base * slow / 5) * 5, least, most,
    meets: b.wants.reduce((m, w) => meets(p, w.ask, w.what) ? m | w.bit : m, 0),
    must: must < 0 ? 0 : 1 << must,
    tag: food || (t.do[p.also] && !t.do[p.kind] ? p.also : p.kind),
    size: t.do[p.kind] || t.do[p.also] || 0,
    /* 끼니때가 아니어도 앉는다, 고른 동네 밖이다. 짜는 쪽이 정한다 */
    off: false, far: b.goals.length > 0 && !t.area[p.area],
    /* to에는 다른 카드로 가는 길을 그 카드의 번호 n 자리에 담는다 */
    n: b.cards.size, to: [],
  };
  b.cards.set(p.id, x);
  return x;
}

/* ---------- 이어 붙이기 ---------- */
export const start = b => ({
  prev: null, x: null, at: b.t.from, from: b.t.from, stay: 0, until: 0, wait: 0, pad: 0, go: null, role: '', base: 0, gain: 0,
  got: 0, must: 0, left: 0, hues: 0, lunch: false, dinner: false, fed: -GAP, walk: 0, n: 0, pos: -1, set: 0, time: 0, value: 0, rank: 0,
});

/* 문 앞에 door에 닿은 사람이 early 뒤로 들어갈 수 있는 가장 이른 때. 시간이 모자라면 least까지는 짧게 머문다.
   시각은 5분에 맞춰 올린다. 길에서 늘 조금씩 더 걸리고, 11:12보다 11:15가 지키기 쉽다 */
function enter(b, x, door, early, stay, end = Infinity) {
  for (const [from, until, last] of x.open) {
    const at = tidy(Math.max(early, from));
    if (at - door > WAIT || at > end) return null;
    if (at > last) continue;
    const room = five(Math.min(until, b.t.to) - at);
    if (room >= x.least) return { at, stay: Math.min(stay, room), until, role: x.cafe ? 'cafe' : 'see' };
  }
  return null;
}
/* 식당에 앉는 때. 점심때와 저녁때를 먼저 보고, 그 밖에는 까닭이 있을 때만 앉는다 */
function sit(b, st, x, door, stay) {
  const early = Math.max(door, st.fed + GAP);
  if (b.lunch && !st.lunch) {
    const s = enter(b, x, door, Math.max(early, LUNCH.from), stay, LUNCH.to);
    if (s) {
      s.role = 'lunch';
      return s;
    }
  }
  if (b.dinner && !st.dinner) {
    const s = enter(b, x, door, Math.max(early, DINNER.from), stay, DINNER.to);
    if (s) {
      s.role = 'dinner';
      return s;
    }
  }
  /* 끼니때 밖에는 꼭 갈 곳이거나 아직 못 채운 음식일 때, 아니면 아주 이르거나 늦은 때에만 앉는다 */
  const s = x.must || x.off && x.meets & ~st.got ? enter(b, x, door, early, stay)
    : door <= b.dawn && !st.lunch ? enter(b, x, door, early, stay, b.dawn)
      : door >= b.night - 30 ? enter(b, x, door, Math.max(early, b.night), stay) : null;
  if (s) s.role = 'meal';
  return s;
}

/* 두 카드 사이를 옮기는 길. 한 하루를 짜며 수만 번 묻는 것이라 앞 카드에 담아 두고 쓴다 */
const road = (a, x) => a.to[x.n] ||= move(a.id, x.id);
/* 앞서 들른 곳(st와 그 앞) 가운데 걸어서 십 분 안에 있는 곳이 있는가 */
const nearby = (st, x) => {
  for (let s = st; s.x; s = s.prev) {
    const go = road(s.x, x);
    if (go.how === 'walk' && go.min <= 10) return true;
  }
  return false;
};
/* 값도 비싸고 보는 것도 비슷해 하루에 하나면 넉넉한 곳 */
const ONCE = new Set(['aquarium', 'tower']);
/* 노을이 좋은 곳에 해 질 때 있는가. 때의 값(time)이 이만큼 큰 것은 그때뿐이다 */
export const golden = st => st.time >= .6;

/* 지금까지의 하루(st) 뒤에 x를 stay만큼 붙인다. 지킬 것을 하나라도 어기면 null */
export function step(b, st, x, stay) {
  const before = st.x;
  /* 떠난 동네로 되돌아가지 않는다. 카페 바로 뒤에는 끼니도 카페도 두지 않는다 */
  if (st.left & x.area || before && before.cafe && x.food) return null;
  let same = 0, twin = 0, halls = 0;
  for (let s = st; s.x; s = s.prev) {
    if (s.x === x) return null;
    if (s.x.tag === x.tag) same += 1;
    if (s.x.sub === x.sub) twin += 1;
    if (x.hall && s.x.hall === x.hall) halls += 1;
  }
  /* 동네를 고르지 않으신 하루가 한 건물에서 끝나지 않게 둘까지만 들른다 */
  if (halls > 1 && !b.goals.length && !x.must) return null;
  if (!x.must && (x.cafe && same >= b.cafes || x.eat && twin && !b.same)) return null;
  const go = before ? road(before, x) : null, door = st.at + (go ? go.min : 0);
  const s = x.eat ? sit(b, st, x, door, stay) : enter(b, x, door, door, stay);
  if (!s) return null;

  const { at, role } = s, out = at + s.stay, wait = at - door;
  const time = timing(x.p, at, out, b);
  let v = x.f + time;
  if (go) {
    v -= trip(b, go, st.at) + (go.how === 'walk' ? tired(b, st, go) : 0);
    /* 곧장 가면 가까운 두 곳 사이에 먼 곳을 끼우면 왔던 길을 되짚는 셈이다. 그날의 노을을 보러 다녀오는 길은 마흔 분까지 봐준다 */
    const far = st.prev.x, round = far ? st.go.min + go.min : 0, free = golden(st) ? 40 : 20;
    if (round > free) v -= over(round - road(far, x).min, free) * .025;
    /* 타고 멀리 나왔다가 아까 있던 데로 도로 타고 가는 하루는 잘못 이은 것이다. 노을을 보고 돌아가는 길만 덜 따진다 */
    if (go.how !== 'walk' && nearby(st.prev, x)) v -= golden(st) ? .2 : .6;
  }
  /* 일찍 닿으면 문 앞에서 기다리는 대신 앞 곳에 더 머문다 */
  const pad = wait > 4 && before && !before.eat ? Math.max(0, five(Math.min(wait, before.most - st.stay, st.until - st.at))) : 0;
  if (pad) v += timing(before.p, st.from, st.at + pad, b) - timing(before.p, st.from, st.at, b);
  const rest = wait - pad;
  if (rest > 4) v -= idle(rest) * (before ? 1 : 3);
  const r = s.stay / x.base;
  v -= r < 1 ? .6 * (1 - r) : r > 1.3 ? .3 * (r - 1.3) : 0;

  if (x.eat) {
    v += hunger(b, role, at, st.dinner);
    if (same) v -= b.foods.length > 1 ? .5 : .12;
  } else {
    if (x.cafe) v -= same * .3;
    else v -= same * (b.only && x.size ? .1 : x.size > .9 ? .18 : .26);
    v -= twin * (ONCE.has(x.sub) ? 1.5 : .34) + over(halls, 1) * .5;
    /* 볼거리만 내리 셋이면 지친다 */
    if (!x.cafe && before && !before.food && st.prev.x && !st.prev.x.food) v -= b.kid ? .3 : .08;
  }
  /* 저녁을 먹고 한 군데 더 들르면 하루가 잘 닫힌다. 두 군데부터는 그저 걷는 일이 늘 뿐이다 */
  if (before && st.role === 'dinner') v += x.cafe ? .2 : x.eat ? 0 : LATE.has(x.p.when) || x.kind === 'view' ? .45 : .1;
  if (before && before.area !== x.area) v -= .16;
  /* 고른 동네 밖은 한 번 더 낮춘다. 고른 동네만으로 하루가 차지 않아 이웃까지 연 판에서는 낮춘 것을 조금 돌려준다 */
  if (x.far && !x.must) v += b.wide || b.feast && x.eat && !x.why.unsure ? .3 : -.5;

  let { gain, got } = st;
  const fresh = x.meets & ~got;
  if (fresh) for (const w of b.wants) if (fresh & w.bit) gain += w.gain;
  got |= fresh;
  if (x.must) gain += 6;
  const seen = st.left | (before ? before.area : 0);
  if (b.goal & x.area && !(seen & x.area)) gain += count(seen & b.goal) < b.reach ? 1.6 : .3;
  /* 동네를 여럿 고르셨으면 들른 동네마다 두 곳은 본다 */
  if (b.goals.length > 1 && b.goal & x.area && before?.area === x.area && st.prev.x?.area !== x.area) gain += .9;
  const dusk = !b.t.rain && out > b.light.set && at < b.light.set + 90, hues = st.hues | x.hues & (dusk ? 7 : 3);
  if (b.mix && hues !== st.hues) gain += count(hues & ~st.hues) * b.mix;
  return {
    prev: st, x, at: out, from: at, stay: s.stay, until: s.until, wait, pad, go, role, base: st.base + v, gain, got, must: st.must | x.must,
    left: before && before.area !== x.area ? st.left | before.area : st.left, hues, lunch: st.lunch || role === 'lunch', dinner: st.dinner || role === 'dinner',
    fed: x.eat ? out : st.fed, walk: st.walk + (go && go.how === 'walk' ? go.min : 0), n: st.n + 1, pos: st.pos, set: st.set + x.mark, time,
    value: 0, rank: 0,
  };
}
export function count(m) {
  let n = 0;
  for (; m; m &= m - 1) n += 1;
  return n;
}

/* 하루를 마쳤을 때의 값. 비는 시간, 거른 끼니, 빠진 것을 뺀다. 빠진 것은 어떤 좋은 곳보다도 크게 친다 */
export function total(b, st) {
  let v = st.base + st.gain - hollow(b, st.at);
  if (b.lunchDue && !st.lunch) v -= b.hungry;
  if (b.dinnerDue && !st.dinner) v -= b.hungry;
  v -= 5 * count(b.full & ~st.got) + 14 * count(b.need & ~st.must);
  if (b.goal) {
    const been = count((st.left | (st.x ? st.x.area : 0)) & b.goal), aim = Math.min(b.reach, b.towns);
    v -= 4 * over(aim, been) + .4 * over(b.towns, Math.max(aim, been));
  }
  return v;
}
