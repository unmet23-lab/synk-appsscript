'use strict';
// 솔리오 장부의 통장 앞일 가운데 직원 급여(2026-12-25). 앞으로 보낼 급여는 급여 갈래가 사람마다 안다(snap의 ahead). 파일도 시계도 건드리지 않는다.
// 통장에 지난 급여가 보여도 앞날은 급여 갈래의 금액으로 센다. 그래서 지난 통장에서 급여를 먼저 가려내고(sift), 그 나머지에서만 달마다 나가는 돈과 씀씀이를 찾는다. 급여 갈래에 적지 않으신 분의 급여는 그 나머지에 남아, 통장에서 찾은 대로 센다
// 급여는 금액이 커서, 두 번 세면 모자라지 않는 통장을 모자란다고 말하게 된다. 같은 급여인지 애매하면 같은 급여로 본다
const {gap, shift, monthShift, monthEnd, index, sum} = require('./solio-tax-days.cjs');
const {near, told, quiet, undated, placeKey} = require('./solio-tax-words.cjs');

/* 급여라는 말. 상여와 퇴직금은 달마다의 급여와 따로 나가는 돈이고(EXTRA), 사장님의 월급은 직원의 급여가 아니다(BOSS) */
const PAY = /급여|월급|주급|시급|일당|급료|임금|인건비|아르바이트비?|알바(?!몬|천국)비?/, EXTRA = /상여|보너스|성과급|퇴직|떡값|가불/, STAFF = /직원|알바생|종업원|[점사]원|스태프|스텝/, BOSS = /사장|대표|본인|점주|(?<!부)원장|(?<![가-힣])[내제]\s*(?=급여|월급)/;
/* 이름이 아닌 말. FILL: 누구의 것인지 말하지 않는 말, BANK: 은행의 이름과 보내는 방법. 「급여이체 국민은행」과 「12월 직원 알바비」에는 이름이 없고 「박하루 급여」와 「김하나 급여」에는 있다 */
const FILL = new RegExp(`알바생들?|${PAY.source}|\\d+\\s*(?:년|월|일|명|건|원|회|차)*분?|직원들?|종업원|[점사]원들?|스태프|스텝|홀?서빙|매장|가게|주방|주말|평일|대량|일괄|다건|합계|전체|자동|이체|송금|지급|출금`, 'g');
const BANK = /^(?:국민|신한|우리|하나|농협|축협|기업|산업|수협|신협|제일|씨티|외환|대구|부산|경남|광주|전북|제주|우체국|새마을|케이|카카오|토스|저축|은행|뱅크|뱅킹|금고|금융|전자|인터넷|모바일|스마트|텔레|오픈|[타당자]행|[폰펌홈콕]|원터치|공동|자금|k[bd]b?|nh|ibk?|sc|im|bnk|jb|cms|cb|cc|cd|fbs?|bz|pc|won|one|[ei])+$/i;
const called = word => word.replace(FILL, ' ').split(/[^\p{L}]+/u).filter(w => w && !quiet({name: w}) && !BANK.test(w)).join('').length > 1, nameless = word => (PAY.test(word) || STAFF.test(word)) && !EXTRA.test(word) && !BOSS.test(word) && !called(word);
/* 통장 줄이 급여라고 얼마나 말하는가. plain: 이름 없는 급여, titled: 「김실장 급여」처럼 다른 말이 붙은 급여, mute: 급여라는 말이 없고 무슨 돈인지도 모른다, 빈 글: 급여가 아니다. 급여라는 말이 없어도 분류가 급여이면 사장님이 고르신 것이라 그렇게 적힌 것과 같다 */
const toneOf = (r, word) => (EXTRA.test(word) || BOSS.test(word) ? '' : PAY.test(word) || r.cat === '급여' ? (called(word) ? 'titled' : 'plain') : ['', '그 밖에'].includes(r.cat || '') ? 'mute' : '');

/* 나간 날이 월급날에서 얼마나 떨어져 있어도 그달의 급여로 보는가. 이름이나 급여라는 말이 있으면 열흘 앞부터 세 주 뒤까지(SPAN), 그 밖에는 앞뒤 이레다(WEEK). 가까운 달의 것으로 보되, 이른 날은 세 배로 멀게 친다. 월급날보다 여드레 넘게 이른 돈은 밀린 앞 달의 것일 때가 더 많다 */
const SPAN = [-10, 21], WEEK = [-7, 7], inside = (date, day, [from, to]) => { const n = gap(day, date); return n >= from && n <= to; }, far = (date, day) => { const n = gap(day, date); return n < 0 ? n * -3 : n; };
const dayIn = (m, n) => (n >= Number(monthEnd(m).slice(8)) ? monthEnd(m) : `${m}-${String(n).padStart(2, '0')}`), byDay = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
/* 한 달 급여에서 ENOUGH만큼 나갔으면 그달 것은 다 보내신 것이다. 연말이라 더 얹거나 결근한 날을 빼고 보내시면 금액이 달라진다. BIT만큼도 안 되고 급여라는 말도 없으면 급여가 아니라 다른 돈이다 */
const ENOUGH = .7, BIT = .2;
/* 한 번에 나간 돈(g)에 담긴 급여. list: [{g, n}](n이 작은 것이 먼저다) → 남거나 모자라는 금액이 가장 적은 묶음. 나간 돈이 그 묶음의 least는 되어야 하고, 하나도 담지 않은 것보다 나아야 한다. 열두 분이 넘으면 모두 담아 보고, 맞지 않으면 큰 금액부터 열둘을 본다 */
function within(g, list, least) {
  let l = list, best = {rest: g, n: 0, bits: 0};
  if (l.length > 12) { if (Math.abs(g - sum(l, x => x.g)) <= g * .1) return l; l = [...l].sort((a, b) => b.g - a.g).slice(0, 12); }
  for (let bits = 1; bits < 1 << l.length; bits++) {
    let s = 0, n = 0; for (let i = 0; i < l.length; i++) if (bits >> i & 1) { s += l[i].g; n += l[i].n; }
    const rest = Math.abs(g - s); if (g >= s * least && (rest < best.rest || best.bits && rest === best.rest && n < best.n)) best = {rest, n, bits};
  }
  return l.filter((_, i) => best.bits >> i & 1);
}

/* 통장 줄에서 급여를 가려낸다. rows: 통장 줄(날짜순), crew: crewOf의 것, end: 자료의 마지막 날 → {rows, left, used, says}
     rows: 급여로 나간 줄은 what이 wage다. 여러 분의 급여가 한 줄로 나갔고 그 가운데 일부만 급여 갈래가 아는 것이면, 나머지만 그 줄의 금액(g)으로 남기고 던 금액을 wage에 적는다. 하루 일당으로 나간 줄은 kept가 서고 평소 씀씀이에 남는다
     left: 급여마다 통장에서 아직 안 나간 금액(Map). 다 나갔으면 0이다. 통장에 맞는 줄이 없던 급여는 들어 있지 않다. used: 급여로 쓴 통장 줄. says(who): 그분의 급여로 나간 줄에 적힌 이름들
   한 분의 한 달 치마다 자리를 하나 두고 통장 줄을 맞춘다. 자리는 셋이다. seen: 급여 갈래가 통장에서 본 달. 어느 줄인지는 주지 않는다. real: 보냈다고 적으셨는데 통장에서 못 찾은 달과 앞으로의 달. guess: 적으시기 전의 달. 지금 금액으로 어림하고, 들어오신 날을 알면 그 앞에는 두지 않는다. 보냈다고 적으셨고 통장에서도 본 것은 그 줄에 적혀 온다(steady).
   줄은 말로 가른다. 그분의 이름이 적힌 줄, 이름 없는 급여(plain), 다른 말이 붙은 급여(titled), 모르는 돈(mute)이다(toneOf). 어느 줄이든 맞추는 법은 같다. 한 줄이 한 달 치인가(one), 여러 줄로 나눠 보내셨는가(parts), 한 줄에 여러 분의 것이 담겼는가(many).
     이름이 적힌 줄부터 본다. 금액이 달라도 그달에 모아서 보고, 덜 나갔으면 나머지만 앞으로 나갈 돈이다(pile). 이름이 닿는 다른 줄도 그분의 급여에 견주어 적은 돈(BIT)이 아니면 모두 급여다. 그만두신 분의 것도 그렇다
     그 밖의 줄은 세 층으로 본다. 앞 층에서 맺은 것은 뒤에서 바꾸지 않는다
       꼭 같은 것: 말이 흐려도 된다. 여러 분을 더해 꼭 같은 것까지 본다
       조금 어긋나는 것: 만 원이나 3%, 시급은 15%까지다. 이레 안의 것을 모두 본 다음에 넓은 창(SPAN)을 본다. 다른 말이 붙은 급여는 적지 않으신 다른 분의 것일 수 있고 모르는 돈은 급여가 아닐 수 있어, 급여 갈래가 통장에서 본 달(seen)에만 넓게 본다
       느슨한 것: 이름 없는 급여에 여러 분을 담아 본다. 앞으로의 달은 7할(ENOUGH)이 넘게 나가야 그달 것이다. 보냈다고 적으셨는데 이 통장에서 찾지 못한 분은 다른 통장으로 보내시는 분이라 넣지 않는다(here)
     한 번 그분의 급여로 밝혀진 줄과 같은 말로 다른 달에 나간 돈은 그분의 급여다(again). 은행의 말뿐이면 15%까지만 어긋나야 한다. 거꾸로, 늘 다른 말로 받으시던 분에게는 금액이 꼭 같지 않은 줄을 주지 않는다(odd)
     한 번도 찾지 못한 분은, 두 달 넘게 같은 곳으로 이레 안에 15% 안으로 나간 줄을 그분의 것으로 본다(lost)
   그분의 급여가 따로 나간 달(sure)에 함께 나간 급여 줄은 적지 않으신 다른 분의 것이다. 다른 달에서도 그런 줄은 그분의 급여와 맞추지 않는다(theirs).
   한 줄에 함께 나가던 분들의 그 뒤 급여에 남는 것이 없으면, 앞서 남던 것은 그만두신 분의 몫이다. 앞으로 나갈 돈이 아니니 그것도 급여로 본다 */
function sift(rows, {ahead = [], sent = [], seen = [], names = []}, end) {
  const open = rows.filter(r => r.what === 'out' && !r.kept), word = new Map(open.map(r => [r, told(r)])), tone = new Map(open.map(r => [r, toneOf(r, word.get(r))])), left = new Map(), met = new Map(), used = new Map(), days = new Set();
  const real = [...sent.filter(a => !a.bank && !a.daily), ...ahead.filter(a => gap(end, a.day) <= -SPAN[0])], guess = [], sure = new Set(sent.filter(a => a.bank && !a.daily && rows.some(r => r.steady && inside(r.date, a.day, WEEK) && (r.g === a.g || near(a.name, told(r))))));
  for (const [who, l] of index(ahead, a => a.who)) for (let {name, g, day, on, start = '', wavy} = l.reduce((a, b) => (b.day > a.day ? b : a)), m = rows[0].date.slice(0, 7); m <= end.slice(0, 7); m = monthShift(m, 1)) {
    const d = dayIn(m, on || Number(day.slice(8))); if (d >= start && ![...sent, ...ahead, ...seen].some(b => b.who === who && Math.abs(gap(b.day, d)) <= 15)) guess.push({who, name, g, day: d, wavy, guess: true});
  }
  const all = [...seen, ...real, ...guess], mine = new Map([...new Set([...names, ...all.map(a => a.name)])].map(n => [n, open.filter(r => near(n, word.get(r)))])), staff = new Set([...mine.values()].flat()), other = open.filter(r => !staff.has(r)), [plain, titled, mute] = ['plain', 'titled', 'mute'].map(t => other.filter(r => tone.get(r) === t));
  /* need: 그 자리에 아직 안 보인 금액, room: 그 줄에 아직 안 쓴 금액. 여러 분의 것이 담긴 줄은 남은 금액으로 다음 차례에서 또 맞춘다 */
  const need = a => left.get(a) ?? a.g, room = r => (days.has(r.id) ? 0 : r.g - (used.get(r.id) || 0)), free = r => room(r) > 0, fill = (a, l) => { left.set(a, 0); met.set(a, l); for (const r of l) used.set(r.id, r.g); }, slack = (a, most) => (most === 0 ? 0 : Math.max(10000, need(a) * (most || (a.wavy ? .15 : .03))));

  // 하루 일당부터 가린다. 날짜순으로 이어진 일당끼리, 또 한 분의 것끼리 더해 본다. 이름이 적힌 줄은 그분의 것만이다
  const daily = sent.filter(a => a.daily && !a.bank).sort(byDay), dayName = [...new Set(daily.map(a => a.name))];
  if (daily.length) for (const r of open) {
    const whose = dayName.filter(n => near(n, word.get(r))); if (!whose.length && !plain.includes(r) && !(mute.includes(r) && quiet(r))) continue;
    const l = daily.filter(a => !met.has(a) && inside(r.date, a.day, WEEK) && (!whose.length || whose.includes(a.name))); let best = {off: 10001, run: []};
    for (const part of [l, ...index(l, a => a.who).values()]) for (let i = 0; i < part.length; i++) for (let j = i, g = 0; j < part.length; j++) { g += part[j].g; const n = Math.abs(g - r.g); if (n < best.off && n <= g * .1) best = {off: n, run: part.slice(i, j + 1)}; }
    for (const a of best.run) { left.set(a, 0); met.set(a, [r]); } if (best.run.length) days.add(r.id);
  }

  /* 같은 곳의 급여 줄. 이름 없이 급여라고만 적힌 것은 모두 한 곳으로 본다 */
  const spots = new Map(), spot = r => { if (!spots.has(r)) { const w = told(r); spots.set(r, (tone.get(r) ?? toneOf(r, w)) === 'plain' ? '' : placeKey(undated(w))); } return spots.get(r); }, places = index(other, spot), same = r => places.get(spot(r)) || [];
  /* 그분의 급여가 따로 나간 달(sure)에 함께 나간 다른 줄(y)과 달을 건너 같은 무렵이고, 금액도 그 줄에 가장 가까운가. 두 분의 것을 합친 금액에 더 가까우면 합쳐 보내신 것이다. 한 무렵에 그런 줄이 여럿이면 함께 나간 수만큼만이다. 여러 달에 보였으면 가장 많이 나간 한 달의 것을 본다. 월급날 뒤에 들어오신 분은 두 달 치가 같은 날에 두 줄로 나가니, 그분의 것으로 밝혀진 줄은 함께 나간 줄로 치지 않는다 */
  const theirs = (r, a) => {
    const ones = [...sure].filter(s => s.who === a.who && s !== a), own = lines(a.who); if (staff.has(r) || !ones.length) return false;
    const l = same(r), beside = l.filter(y => { const n = Math.abs(gap(y.date, r.date)) % 30.4; return y !== r && !own.includes(y) && Math.min(n, 30.4 - n) <= 7.5 && ones.some(s => inside(y.date, s.day, SPAN)); }); if (!beside.length) return false;
    const month = [...index(beside, y => y.date.slice(0, 7)).values()].reduce((x, y) => (y.length > x.length ? y : x)), kin = l.filter(x => Math.abs(gap(x.date, r.date)) <= 10);
    for (const y of month) { const z = kin.reduce((p, q) => (!p || Math.abs(q.g - y.g) < Math.abs(p.g - y.g) ? q : p), null), n = z && Math.abs(z.g - y.g); if (z && n <= Math.abs(z.g - a.g) && n <= Math.abs(z.g - y.g - a.g)) kin.splice(kin.indexOf(z), 1); }
    return !kin.includes(r);
  };
  /* 그분의 급여로 나간 줄. 늘 다른 말로 나가던 분이면(두 번 넘게), 금액이 꼭 같지 않은 줄은 그분의 것이 아니다(odd) */
  const known = index(rows.filter(r => r.steady && r.who), r => r.who), lines = who => [...(known.get(who) || []), ...[...met].filter(([a]) => a.who === who).flatMap(([, l]) => l)], odd = (r, a) => { const l = lines(a.who); return l.length > 1 && !l.some(x => spot(x) === spot(r)); };
  /* 자리와 줄의 짝을 가까운 것부터 맺는다. 금액이 꼭 같지 않으면 사흘 더 먼 것으로 친다. picks: [{a, l: 줄들, off: 어긋난 금액}] */
  const settle = picks => { for (const {a, l, off} of picks.map(p => ({...p, n: far(p.l.at(-1).date, p.a.day) + (p.off ? 3 : 0)})).sort((x, y) => x.n - y.n || x.off - y.off)) if (!met.has(a) && l.every(r => free(r) && (l.length > 1 && !off || !theirs(r, a)) && (!off || !odd(r, a)))) fill(a, l); };
  /* 한 줄이 한 달 치다. most: 어긋나도 되는 비율이고 0이면 꼭 같아야 한다. 일부만 나간 급여의 나머지는 늘 그래야 한다 */
  const one = (list, rowsOf, span, most) => settle(list.filter(a => !met.has(a) && (most === 0 || !left.has(a))).flatMap(a => rowsOf(a).map(r => ({a, l: [r], off: Math.abs(room(r) - need(a))})).filter(({l: [r], off}) => off <= slack(a, most) && free(r) && inside(r.date, a.day, span))));
  /* 여러 줄로 나눠 보내셨다. 같은 곳으로 이레 안에 나간 둘이나 셋을 더한 것이다 */
  const parts = (list, rows, most) => settle(list.filter(a => !met.has(a)).flatMap(a => [...index(rows.filter(r => free(r) && room(r) < need(a) && inside(r.date, a.day, SPAN)), spot).values()].filter(l => l.length > 1).flatMap(l => {
    const out = [], put = (...some) => { const off = Math.abs(sum(some, room) - need(a)); if (off <= slack(a, most)) out.push({a, l: some, off}); };
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && gap(l[i].date, l[j].date) <= 7; j++) { put(l[i], l[j]); for (let k = j + 1; k < l.length && gap(l[i].date, l[k].date) <= 7; k++) put(l[i], l[j], l[k]); } return out;
  })));
  /* 한 줄에 여러 분의 것이 담겼다. 월급날이 이레 안인 분부터 본다. least: 나간 돈이 그 급여들을 더한 것의 이만큼은 되어야 한다. most: 주면 그만큼만 어긋나야 한다 */
  const many = (list, rows, least, most) => {
    for (const span of [WEEK, SPAN]) for (const r of [...rows].sort((a, b) => b.g - a.g)) if (free(r) && !/일당/.test(word.get(r))) {
      const l = [...index(list.filter(a => !left.has(a) && inside(r.date, a.day, span) && !theirs(r, a) && (most === 0 || !odd(r, a))), a => a.who).values()].map(l => l.reduce((x, y) => (far(r.date, y.day) < far(r.date, x.day) ? y : x))), held = within(room(r), l.map(a => ({a, g: need(a), n: far(r.date, a.day)})), least), over = room(r) - sum(held, x => x.g);
      if (held.length > (most === undefined ? 0 : 1) && (most === undefined || Math.abs(over) <= (most ? Math.max(10000, r.g * most) : 0))) { for (const {a} of held) { left.set(a, 0); met.set(a, [r]); } used.set(r.id, over <= Math.max(10000, r.g * .03) ? r.g : r.g - over); }
    }
  };

  // 이름이 적힌 줄. 금액이 맞는 줄부터 맺고, 나머지는 한 달 치를 더해서 본다. 이미 모이기 시작한 달, 실제로 있는 달, 어림한 달 차례다
  const own = a => mine.get(a.name).filter(r => !EXTRA.test(word.get(r))); for (const l of [seen, real, guess]) one(l, own, SPAN);
  /* 그분의 말로 나간 줄을 한 달 치로 모은다. 이미 모이기 시작한 달, 실제로 있는 달, 어림한 달 차례로 가까운 달에 넣는다. most: 한 줄이 그 급여의 이 배를 넘으면 넣지 않는다 */
  const loose = r => ['', '그 밖에', '급여'].includes(r.cat || ''), pile = (rowsOf, most = Infinity) => {
    const heap = new Map(), got = a => sum(heap.get(a) || [], r => r.g), begun = a => got(a) >= a.g * BIT, mineOf = new Map(all.map(a => [a, met.has(a) || left.has(a) ? [] : rowsOf(a)]));
    for (const r of open) if (free(r) && loose(r) && !EXTRA.test(word.get(r))) {
      const [a] = all.filter(a => mineOf.get(a).includes(r) && r.g <= a.g * most && inside(r.date, a.day, SPAN) && (!heap.has(a) || Math.abs(got(a) + r.g - a.g) < Math.abs(got(a) - a.g))).sort((x, y) => begun(y) - begun(x) || !!x.guess - !!y.guess || far(r.date, x.day) - far(r.date, y.day));
      if (a) heap.set(a, [...(heap.get(a) || []), r]);
    }
    for (const [a, l] of heap) if (begun(a) || l.some(r => PAY.test(word.get(r)))) { if (got(a) >= a.g * ENOUGH) fill(a, l); else { for (const r of l) used.set(r.id, r.g); left.set(a, a.g - got(a)); } }
  };
  pile(a => mine.get(a.name));
  const note = list => { for (const a of list) if (met.has(a) && !a.daily) sure.add(a); }; note(all);

  /* 그분의 급여로 나간 줄. 같은 말로 다른 달에 나간 돈은 그분의 급여다. 은행의 말뿐이면 15%까지만 어긋나야 하고, 여러 분이 함께 쓰는 「급여이체」는 보지 않는다 */
  const paid = who => lines(who).filter(r => called(told(r)) || toneOf(r, told(r)) !== 'plain');
  const again = () => { const at = new Map([...new Set(all.map(a => a.who))].map(who => [who, new Set(paid(who).map(spot))])), kin = a => other.filter(r => tone.get(r) !== 'plain' && at.get(a.who).has(spot(r)) && !theirs(r, a)); one(all, a => kin(a).filter(quiet), SPAN, .15); pile(a => kin(a).filter(r => !quiet(r)), 1.5); note(all); };
  /* 꼭 맞는 것부터 본다. 그다음이 조금 어긋나는 것, 끝이 느슨한 것이다. 층마다 통장에서 본 달, 실제로 있는 달, 어림한 달 차례다 */
  const each = f => { for (const l of [seen, real, guess]) { f(l); note(l); } }, here = a => [...sure].some(s => s.who === a.who) || !sent.some(s => s.who === a.who && !s.bank), rough = (list, least) => { many(list.filter(here), plain, least); note(list); };
  each(l => { one(l, () => plain, SPAN, 0); one(l, () => titled, SPAN, 0); one(l, () => mute, WEEK, 0); parts(l, other, 0); again(); });
  many(all, plain, 1, 0); many(all, [...titled, ...mute], 1, 0); note(all);
  each(l => { one(l, () => plain, WEEK); one(l, () => titled, WEEK, l === seen ? undefined : .03); if (l === seen) one(l, () => mute.filter(quiet), WEEK); again(); });
  each(l => { one(l, () => plain, SPAN); if (l === seen) one(l, () => titled, SPAN); again(); parts(l, plain); many(l, titled, .97, .03); });
  // 느슨한 것
  many(all, plain, .97, .03); note(all); many(seen, plain, .8); note(seen); rough(real, .9);
  // 이 통장에서 한 번도 찾지 못한 분. 가족의 계좌로 받으시고 금액도 적으신 것과 다른 때다
  const lost = new Set(all.map(a => a.who)); for (const a of [...met.keys(), ...left.keys(), ...sent]) lost.delete(a.who);
  for (const who of lost) {
    const slots = all.filter(a => a.who === who), kin = [...index([...titled, ...mute].filter(free), spot).values()].map(l => slots.flatMap(a => l.filter(r => inside(r.date, a.day, WEEK)).map(r => ({a, l: [r], off: Math.abs(r.g - a.g)})).filter(p => p.off <= a.g * .15))), n = l => new Set(l.map(p => p.a)).size, best = kin.reduce((x, y) => (n(y) > n(x) ? y : x), []); if (n(best) > 1) settle(best);
  }
  rough([...seen, ...guess, ...real.filter(a => a.day <= end)], .5); rough(real, ENOUGH);
  /* 보내시는 중. 나눠 보내시던 분의 이번 급여가 같은 말로 일부만 나갔다. 나머지만 앞으로 나갈 돈이다 */
  for (const a of real) if (!met.has(a) && !left.has(a)) {
    const was = [...met].filter(([b, l]) => b.who === a.who && l.length > 1).map(([, l]) => l).at(-1), l = was ? other.filter(r => free(r) && spot(r) === spot(was[0]) && gap(r.date, end) <= WEEK[1] && inside(r.date, a.day, WEEK) && !theirs(r, a)) : [], g = sum(l, room);
    if (g && g < a.g) { for (const r of l) used.set(r.id, r.g); left.set(a, a.g - g); }
  }
  for (const r of plain) if (used.has(r.id) && room(r) <= r.g * .3) used.set(r.id, r.g);

  // 한 줄에서 남은 몫이 그만두신 분의 것인가. 함께 나가던 분들의 마지막 급여에는 남은 것도, 곁에 따로 나간 급여 줄도 없을 때다
  const whole = r => used.get(r.id) === r.g, alone = (l, day) => !plain.some(y => !l.includes(y) && !whole(y) && !days.has(y.id) && inside(y.date, day, SPAN)), last = who => [...[...met].filter(([a]) => a.who === who).map(([, l]) => ({day: l.at(-1).date, ok: l.every(whole) && alone(l, l.at(-1).date)})), ...sent.filter(a => a.bank && a.who === who).map(a => ({day: a.day, ok: alone([], a.day)}))].reduce((a, b) => (b.day > a.day ? b : a));
  for (const r of open) if (used.has(r.id) && !whole(r)) { const l = [...met].filter(([a, l]) => l.includes(r) && ahead.some(b => b.who === a.who)).map(([a]) => last(a.who)); if (l.length && l.every(v => v.ok && v.day > r.date)) used.set(r.id, r.g); }

  /* 이름이 닿는 줄 가운데 급여인 것. 급여나 상여라고 적혔거나, 그분의 급여에 견주어 적은 돈이 아니다. 급여를 모르는 분의 것은 모두 급여다 */
  const wage = r => r.steady || staff.has(r) && !days.has(r.id) && loose(r) && (PAY.test(word.get(r)) || EXTRA.test(word.get(r)) || !all.some(a => mine.get(a.name).includes(r) && r.g < a.g * BIT));
  return {left, says: who => paid(who).filter(r => !quiet(r)).map(r => r.name), used: [...used.keys(), ...days, ...rows.filter(r => r.kept && r.what !== 'ins').map(r => r.id)], rows: rows.map(r => { if (r.what !== 'out') return r; if (days.has(r.id)) return {...r, kept: true}; const g = wage(r) ? r.g : used.get(r.id) || 0; return !g ? r : g < r.g ? {...r, g: r.g - g, wage: g} : {...r, what: 'wage'}; })};
}

/* 앞으로의 급여. crew: {ahead: 앞으로 보낼 급여와 월급날이 지났는데 보냈다고 적지 않으신 급여 [{who, name, day: 월급날, on: 정해 두신 날, g: 떼고 보낼 돈, start: 들어오신 날, wavy: 시급이라 달마다 다르다}], sent: 보냈다고 적으신 급여 [{who, name, day: 보낸 날, g, bank: 급여 갈래가 통장에서 보았다, daily}], seen: 적지 않으셨지만 급여 갈래가 통장에서 보아 ahead에서 뺀 급여, names: 급여를 받으시는 분(그만두신 분도)}. 급여 갈래가 없으면 undefined
   found: sift가 준 것. end: 자료의 마지막 날. until: 세는 마지막 날. flows: 통장에서 찾은 달마다 나가는 급여(monthlyOf의 것). 급여 갈래에 적지 않으신 분의 것이다 → {items, hand, unsent, away, lines, twins}
     items: 날짜에 넣을 급여(cashOf의 items). 월급날이 자료보다 앞인데 통장에 보이지 않으면 오늘 나갈 돈으로 보고(unsent), 보냈다고 적으셨는데 통장에 아직 안 보이면 보내신 날에 뺀다(hand). 나눠 보내시는 중이면 나머지만 뺀다. 이미 지난 날의 것은 다른 통장이나 현금으로 보내셨을 수 있고, 월급날에 일부만 나간 것은 일한 날만큼만 보내신 것일 수 있어, 많게 볼 때는 세지 않는다(top). 그렇게 월급날이 지났는데 이 통장에서 나간 것을 한 번도 본 적이 없는 분은(blind) 앞으로의 급여도 그렇게 본다. 자료가 시작되기 전에 월급날이 있던 급여는 나갔는지 알 수 없어 세지 않는다
     away: 보내신 급여가 자료가 있는 동안의 것인데 통장에 한 번도 보이지 않은 분. 다른 통장이나 현금으로 보내시거나, 다른 이름으로 나가 이미 통장의 돈으로 세고 있다. 그래서 앞으로의 급여도 빼지 않는다
     lines: 한 분에 한 줄, 다음에 보낼 급여
     twins(list, {once, added}): 적어 두신 나갈 돈 가운데 이 급여와 같은 돈 → Map(적어 두신 것 → 부를 이름). list에는 월세나 보험료처럼 다른 돈인 것을 뺀 나머지를 준다. 달마다 나갈 돈({name, g, day})은 다음 급여와, 한 번 나갈 돈(once. {name, g, date})은 그날과 스무 날 안의 급여와 견준다.
       그분의 이름이나, 그분의 급여로 나간 줄에 적힌 이름이 닿으면 급여라고 적혔거나 금액이 절반에서 한 배 반 사이일 때다. 「직원 급여」처럼 이름이 없으면 가장 적은 한 분의 절반에서, 통장에 따로 나가는 급여(flows)까지 모두 더한 것의 한 배 반 사이일 때다. 한 번 나갈 돈은 그달의 것끼리 더해 본다.
       「디자이너 월급」이나 「이영자」처럼 다른 말이면 금액이 5% 안이고 날도 나흘 안일 때 한 분에 하나씩이다. 급여라고 적혔으면 금액이 꼭 같기만 해도 된다. 여기에 직접 더하신 것(added)에 급여라는 말이 없으면 금액까지 꼭 같아야 한다.
       빼지 않는 분(away)의 급여를 통장 앞일에 직접 더하셨으면 이 통장에서 나간다고 하신 것이라 적으신 대로 뺀다. 매출 관리의 고정비와 예정은 어느 통장에서 나가는지 적혀 있지 않아, 그분의 급여와 같은 돈으로 보고 빼지 않는다 */
function crewOf({ahead = [], sent = [], seen = [], names = []}, {left, rows, says}, {today, end, until, flows = []}) {
  const word = a => `${a.name}님 ${a.daily ? '일당' : '급여'}`, wages = rows.filter(r => r.what === 'wage'), known = new Set([...left.keys(), ...seen, ...sent.filter(a => a.bank)].map(a => a.who)), shown = a => known.has(a.who) || wages.some(r => near(a.name, told(r))), late = a => a.day < end, need = a => left.get(a) ?? a.g, since = a => gap(rows[0].date, a.day) > WEEK[1];
  const away = new Set(sent.filter(a => since(a) && gap(a.day, end) > 3 && !shown(a)).map(a => a.who)), here = a => need(a) > 0 && !away.has(a.who), open = ahead.filter(a => here(a) && (!late(a) || since(a))), done = sent.filter(a => !a.bank && here(a) && !late(a)), blind = new Set(open.filter(a => gap(a.day, end) > 3 && !shown(a)).map(a => a.who));
  const next = [...index(ahead.filter(a => need(a) > 0 && !late(a)), a => a.who).values()].map(l => l.reduce((a, b) => (b.day < a.day ? b : a))), owing = open.filter(late), sure = a => !blind.has(a.who) && (a.day > end || a.day === today && !done.includes(a) && !left.has(a));
  return {
    items: [...open, ...done].filter(a => a.day <= until).map(a => ({type: 'monthly', date: a.day > end ? a.day : late(a) && today > end ? today : shift(end, 1), name: word(a), g: -need(a), ...(sure(a) ? {} : {top: 0}), key: 'crew|' + a.who, cat: '급여'})),
    hand: done.filter(a => a.day <= until).map(a => ({name: word(a), g: need(a)})), unsent: {n: owing.length, g: sum(owing, need)}, away: [...new Set(next.filter(a => away.has(a.who)).map(word))],
    lines: next.filter(a => !away.has(a.who)).map(a => ({key: 'crew|' + a.who, name: word(a), cat: '급여', g: a.g, day: a.on || Number(a.day.slice(8)), next: a.day, crew: true})),
    twins(list, {once = false, added = false} = {}) {
      const out = new Map(), busy = new Set(), dayOf = a => a.on || Number(a.day.slice(8)), apart = (a, v) => { const n = Math.abs(once ? gap(a.day, v.date) : dayOf(a) - v.day); return once ? n : Math.min(n, 31 - n); }, byFar = v => (a, b) => apart(a, v) - apart(b, v);
      /* 견줄 급여. 한 분에 하나씩, 한 번 나갈 돈이면 그날과 가장 가까운 것이다 */
      const by = v => (once ? [...index([...ahead, ...sent, ...seen].filter(a => apart(a, v) <= 20), a => a.who).values()].map(l => l.reduce((a, b) => (apart(b, v) < apart(a, v) ? b : a))) : next), ours = v => by(v).filter(a => !added || !away.has(a.who)), left = () => list.filter(v => !out.has(v) && !EXTRA.test(v.name)), meet = (v, a) => { out.set(v, word(a)); busy.add(a); }, called = a => [a.name, ...says(a.who)];
      for (const v of left()) { const a = ours(v).find(a => called(a).some(n => near(n, v.name)) && (PAY.test(v.name) || v.g >= a.g / 2 && v.g <= a.g * 1.5)); if (a) meet(v, a); }
      const others = left().filter(v => !BOSS.test(v.name) && !nameless(v.name) && !names.some(n => near(n, v.name)));
      for (const v of others) { const [a] = ours(v).filter(a => !busy.has(a) && (PAY.test(v.name) && v.g === a.g || Math.abs(v.g - a.g) <= (added && !PAY.test(v.name) ? 0 : a.g * (a.wavy ? .15 : .05)) && apart(a, v) <= 4)).sort(byFar(v)); if (a) meet(v, a); }
      const all = new Map(); for (const v of left().filter(v => nameless(v.name)).sort((a, b) => b.g - a.g)) {
        const l = [...by(v).map(a => ({g: a.g, n: added && away.has(a.who) ? 1 : 0})), ...flows.map(s => ({g: s.g, n: 0}))], month = once && by(v).length ? [...by(v)].sort(byFar(v))[0].day.slice(0, 7) : '', had = all.get(month) || 0; if (!ours(v).length || v.g < Math.min(...l.map(x => x.g)) / 2 || had + v.g > sum(l, x => x.g) * 1.5) continue;
        if (within(v.g, l, 0).some(x => !x.n)) { out.set(v, '급여'); all.set(month, had + v.g); }
      }
      return out;
    },
  };
}

module.exports = {PAY, dayIn, nameless, within, sift, crewOf};
