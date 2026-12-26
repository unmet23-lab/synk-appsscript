'use strict';
// 솔리오 장부의 셋째 단계: 통장. 이미 적은 거래의 돈이 오간 줄은 그 거래에 붙이고, 남는 줄만 새 거래가 된다.
// 이름까지 닿거나 짝이 하나뿐일 때만 혼자 합치고, 금액만 같은 것은 여쭙는다. 답을 읽는 길은 A(solio-tax-answers.cjs) 하나다.
const {gap, shift, kindAt, periodOf, between, index, sum} = require('./solio-tax-days.cjs');
const {OWN_MOVE, MINE_IN, LOAN, INTEREST, WAGE, isMan, strip, mallOf, placeKey, near, calledOf, catOf, told, undated, quiet, ownMove, isBack, isCard, marketOf, taxLine, taxTold, ODD_TAX, billLine, pays} = require('./solio-tax-words.cjs');
const {entry, inVat, kept, byAmounts, owes, seats, byNear} = require('./solio-tax-papers.cjs');
const {isBill, payable, payees, sellerOf, homed, settle, DRAWN, DEPOSIT} = require('./solio-tax-dues.cjs');

const bankless = e => !e.raws.some(r => r.kind === 'bank'), away = (a, b) => Math.abs(gap(a.date, b.date)), byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
/* 내 계좌끼리 옮긴 돈일 수 있는 짝: 다른 계좌에서 같은 날 같은 금액이 나가고 들어왔고, 내 돈이라는 근거가 있다. 날짜와 금액만 같은 것은 손님이 보낸 돈일 수 있다 */
function selfPairs(bank, me) {
  const came = index(bank.filter(b => b.dir === 'in'), b => b.date + '|' + b.g);
  return bank.filter(b => b.dir === 'out').map(a => [a, (came.get(a.date + '|' + a.g) || []).filter(x => x.acct !== a.acct && ownMove(a, x, me))]).filter(([, l]) => l.length);
}
/* 그 가운데 정말 옮긴 돈으로 볼 것. 가게 돈이라고 정하신 줄은 뺀다 */
function selfMoves(pairs, A) {
  const used = new Set(), out = [];
  for (const [a, list] of pairs) { const b = A.shop(a.id) ? null : list.find(x => !used.has(x.id) && !A.shop(x.id)); if (b) { used.add(b.id); out.push([a, b]); } }
  return out;
}

/* ── 카드사 입금 ── */
const deposit = b => b.dir === 'in' && isCard(b) && !taxLine(b) && !isBack(b);
/* 카드사가 넣은 돈을 카드 매출에 맞춘다. rows: 카드사 입금 줄, cards: 카드 매출, backs: 매출마다 물린 것.
   → links: 매출마다 붙은 줄과 들어온 금액. made: 이미 적은 매출이 들어온 것(move)과 자료에 없는 카드 매출(wait). rest: 맞는 매출이 없는 판매대행의 입금. 다른 통장 줄처럼 여쭙는다. memo(id, 열쇠, 만들기)는 앞에서 만든 거래를 다시 쓰게 한다 */
function deposits(rows, cards, backs, memo) {
  const links = new Map(), made = [], rest = new Set(), done = new Set(), feeOf = e => Math.max(0, e.raws[0].fee || 0), keep = (e, date) => kept(e, backs.get(e), date);
  // 카드값은 아침에 들어오고 취소는 그 뒤에 하기 쉽다. 입금 날에 취소한 것은 그 전날까지의 금액부터 견주고, 맞지 않으면 남은 금액으로 견준다. 판 날에 바로 취소한 것은 들어올 돈이 없다
  const daysOf = (b, e) => { const was = shift(b.date, -1); return backs.has(e) && was >= e.date ? [was, b.date] : [b.date]; };
  // 일부를 취소하면 카드사는 수수료도 그만큼 돌려준다
  const feeAt = (x, g) => (g === x.e.g ? x.fee : Math.floor(x.fee * g / x.e.g));
  const link = (e, raw, more) => { const k = links.get(e) || {raws: []}; k.raws.push(raw); if (!links.has(e)) { const s = pots.get(e); if (s) { s.g -= e.g; s.f -= feeOf(e); s.n--; } } links.set(e, Object.assign(k, more)); };
  // 날마다 모은 건별 매출. tag는 카드사와 자료의 종류로, 그 입금으로 들어올 수 있는 매출인지는 tag마다 한 번만 본다
  // pots: 그날 그 tag의 아직 입금을 못 맞춘 매출을 더한 값(g)과 수수료(f), 건수(n). 물린 것이 있으면(odd) 입금 날마다 남은 금액이 달라 하나씩 본다
  const tags = new Map(), soldOn = new Map(), pots = new Map(), monthly = index(cards.filter(e => e.month), e => e.month);
  for (const e of cards) if (!e.month && e.g > 0) {
    const card = e.raws[0].card || '', k = card + '|' + (e.raws[0].via || ''); if (!tags.has(k)) tags.set(k, tags.size);
    let day = soldOn.get(e.date); if (!day) soldOn.set(e.date, day = Object.assign([], {pots: new Map()}));
    const x = {e, tag: tags.get(k), fee: feeOf(e)}; day.push(x);
    let s = day.pots.get(x.tag); if (!s) day.pots.set(x.tag, s = {x, card, g: 0, f: 0, n: 0, odd: false}); s.g += e.g; s.f += x.fee; s.n++; if (backs.has(e)) s.odd = true; pots.set(e, s);
  }
  const fits = b => { const can = []; return x => (can[x.tag] ??= pays(b, x.e)); };
  /* 이 입금으로 들어왔을 매출 한 건이나, 카드사가 하루치를 묶어 넣은 매출들. 입금 전에 취소된 몫은 들어오지 않으니 남은 금액으로만 견주고, 수수료가 적혀 있으면 그것을 뺀 금액까지만 들어온다.
     카드값은 보통 이틀 뒤에 들어온다. 건별이든 하루치든 그 무렵의 것과 맞춰야, 다른 날의 매출을 제 입금에 남겨 둔다. exact: 적힌 수수료를 빼면 꼭 맞는 것(1)이나 건마다 1원 안에서 맞는 것(2)만 본다. only: 건별(0)이나 하루치(1) 가운데 하나만 본다 */
  const right = (b, exact, g, f, n) => (exact ? f > 0 && b.g <= g - f && b.g >= g - f - (exact - 1) * n : g > 0 && b.g <= g - f && b.g >= Math.min(g * .96, g - f));
  /* 매출 한 건이 이 입금으로 들어왔으면 그 금액을 어느 날까지의 취소로 셌는지. 맞지 않으면 빈 글 */
  const dayFor = (b, exact, x) => { for (const at of daysOf(b, x.e)) { const g = keep(x.e, at); if (right(b, exact, g, feeAt(x, g), 1)) return at; } return ''; };
  const find = (b, exact, only) => {
    const can = fits(b);
    let best = null; const better = (d, many, g) => !best || d < best.d || (d === best.d && (many < best.many || (many === best.many && g < best.g)));
    for (let i = 0; i < 8; i++) {
      const day = soldOn.get(shift(b.date, -i)), d = Math.abs(i - 2); if (!day || (best && d > best.d)) continue;
      if (only !== 1) for (const x of day) { if (x.e.g < b.g || links.has(x.e) || !can(x)) continue; const at = dayFor(b, exact, x), g = at && keep(x.e, at); if (at && better(d, 0, g)) best = {d, many: 0, g, at, list: [x.e]}; }
      if (only === 0 || (best && best.d === d && !best.many)) continue;
      const mine = [...day.pots.values()].filter(s => s.n && can(s.x));
      if (!mine.some(s => s.odd)) { const sums = new Map(); for (const s of mine) for (const k of ['', '|' + s.card]) { const t = sums.get(k) || {g: 0, f: 0, n: 0}; t.g += s.g; t.f += s.f; t.n += s.n; sums.set(k, t); } if (![...sums.values()].some(t => t.n > 1 && right(b, exact, t.g, t.f, t.n))) continue; }
      // 맞는 묶음이 있을 때만 하나씩 담는다
      for (const at of mine.some(s => s.odd) && i ? [shift(b.date, -1), b.date] : [b.date]) {
      const sets = new Map(), put = (k, e, g, f) => { const s = sets.get(k); if (s) { s.list.push(e); s.g += g; s.f += f; } else sets.set(k, {list: [e], g, f}); };
      for (const x of day) { if (links.has(x.e) || !can(x)) continue; const g = keep(x.e, at); if (g > 0) { put('|' + (x.e.raws[0].card || ''), x.e, g, feeAt(x, g)); put('', x.e, g, feeAt(x, g)); } }
      for (const s of sets.values()) if (s.list.length > 1 && right(b, exact, s.g, s.f, s.list.length) && better(d, 1, s.g)) best = {d, many: 1, g: s.g, at, list: s.list};
      }
    }
    return best;
  };
  /* taken: 입금과 그 입금에 맞춘 매출. 뒤에 다른 입금의 짝으로 밝혀지면 옮길 수 있다. 수수료까지 꼭 맞던 입금(sharp)은 꼭 맞는 다른 매출로만 옮긴다 */
  const taken = new Map(), whose = new Map(), sharp = new Set(), bind = (b, hit) => {
    let rest = b.g; done.add(b);
    // 하루치를 매출마다 나눌 때는 저마다 적힌 수수료를 뺀 금액의 몫대로 나눈다
    const parts = hit.list.map(e => { const sure = keep(e, hit.at); return {e, sure, net: sure - feeAt({e, fee: feeOf(e)}, sure)}; }), all = sum(parts, x => x.net);
    parts.forEach(({e, sure, net}, i) => { const got = i === parts.length - 1 ? rest : all === b.g ? net : Math.floor(b.g / all * net); rest -= got; link(e, i ? {...b, shared: true} : b, {sure, got, ...(i ? {batch: b.id} : {})}); whose.set(e, b); });
    taken.set(b, hit);
  };
  const undo = b => { for (const e of taken.get(b).list) { links.delete(e); whose.delete(e); const s = pots.get(e); s.g += e.g; s.f += feeOf(e); s.n++; } taken.delete(b); done.delete(b); };
  // 수수료까지 꼭 맞는 한 건, 꼭 맞는 하루치, 1원 안에서 맞는 것, 그 나머지를 어림으로 맞추는 차례다. 하루치로 묶느라 한 건으로 꼭 맞는 입금의 매출을 가져가지 않는다
  for (const [exact, only] of [...(cards.some(e => feeOf(e)) ? [[1, 0], [1, 1], [2, 0], [2, 1]] : []), [0]]) for (const b of rows) if (!done.has(b)) { const hit = find(b, exact, only); if (hit) { bind(b, hit); if (exact === 1) sharp.add(b); } }
  /* 먼저 온 입금이 가까운 날의 매출을 가져가 뒤의 입금이 짝을 잃었으면, 앞의 것을 아직 짝이 없는 다른 매출로 옮겨 둘 다 맞춘다. 옮겨 볼 입금은 마흔 개까지만 찾는다 */
  const again = b => find(b, sharp.has(b) ? 1 : 0);
  const seat = (b, seen) => {
    seen.add(b); const can = fits(b), others = new Set();
    for (const i of [2, 1, 3, 0, 4, 5, 6, 7]) for (const x of soldOn.get(shift(b.date, -i)) || []) { const was = whose.get(x.e); if (was && !seen.has(was) && can(x)) others.add(was); }
    for (const was of others) if (!seen.has(was) && seen.size < 40) {
      const had = taken.get(was); undo(was);
      const hit = again(b);
      if (hit) { bind(b, hit); const next = again(was); if (next) { bind(was, next); return true; } if (seat(was, seen)) return true; undo(b); }
      seen.add(was); bind(was, had);
    }
    return false;
  };
  if (taken.size) for (const b of rows) if (!done.has(b)) seat(b, new Set());
  const spent = new Map(), open = (x, date) => { const g = links.has(x.e) ? 0 : keep(x.e, date > x.e.date ? shift(date, -1) : date); return Math.max(0, g - feeAt(x, g) - (spent.get(x.e) || 0)); }, room = e => Math.max(0, e.g - (e.raws[0].fee || 0) - (links.get(e)?.in || 0));
  for (const b of rows) if (!done.has(b)) {
    // 달마다 합친 자료가 있는 달이면, 그 카드사의 그 달과 앞달 매출 가운데 아직 안 들어온 만큼만 이미 적은 매출이다. 그보다 많으면 자료에 없는 매출이다
    const month = n => (monthly.get(shift(b.date, -n).slice(0, 7)) || []).filter(e => pays(b, e));
    const whole = monthly.size ? [...new Set([...month(10), ...month(3), ...month(1)])] : [], roomy = sum(whole, room);
    const byMonths = want => { let left = want; for (const e of whole) { const n = Math.min(left, room(e)); if (!n) continue; link(e, left === want ? b : {...b, shared: true}, {in: (links.get(e)?.in || 0) + n}); left -= n; } };
    // 그 앞 열흘 남짓의 카드 매출 가운데 아직 입금을 못 맞춘 것이 이 금액을 덮을 때만 이미 적은 매출이다
    const before = [], can = fits(b); for (let i = 0; i < 11; i++) for (const x of soldOn.get(shift(b.date, -i)) || []) if (can(x) && open(x, b.date) > 0) before.push([i, x]);
    before.sort((x, y) => y[0] - x[0]);
    const loose = sum(before, ([, x]) => open(x, b.date));
    const byDays = want => { let left = want; for (const [, x] of before) { const n = Math.min(left, open(x, b.date)); spent.set(x.e, (spent.get(x.e) || 0) + n); left -= n; if (!left) break; } };
    // 이달 자료가 건별이면 건별부터, 달마다 합친 것이면 합계부터 견준다. 달이 바뀌는 무렵에는 앞달 합계와 이달 건별이 한 번에 들어오기도 한다
    if (roomy >= b.g && (month(3).length || loose < b.g)) byMonths(b.g);
    else if (loose >= b.g) { byDays(b.g); made.push(memo(b.id, 'move', () => entry(b, {io: 'move', cat: '카드 입금', why: '이미 적은 카드 매출'}))); }
    else if (roomy > 0 && loose > 0 && roomy + loose >= b.g) { byMonths(roomy); byDays(b.g - roomy); }
    else if (marketOf(b.name)) rest.add(b.id);
    else made.push(memo(b.id, 'wait', () => entry(b, {io: 'in', cat: '매출', name: '카드 매출', vat: inVat(b.g), slip: true, wait: true})));
  }
  return {links, made, rest};
}

/* ── 서로 닿을 수 있는 거래와 통장 줄 한 묶음 맞추기 ── */
/* list: 거래(고쳐도 되는 새 것), bank: 통장 줄, pairs: 내 계좌끼리일 수 있는 짝, copies: 세지 않기로 하신 매출. 거래와 줄은 날짜순이다. → 통장에서 새로 선 거래까지 더한 목록 */
function attach({list, bank, pairs}, A, {copies, kinds, me, hasBiz, spans}) {
  const used = new Set(), free = () => bank.filter(b => !used.has(b.id)), take = (e, b) => { e.raws = [...e.raws, b]; used.add(b.id); }, make = (b, more) => { used.add(b.id); const e = entry(b, more); list.push(e); return e; };
  const mine = new Map(), owned = b => { let v = mine.get(b.id); if (v === undefined) mine.set(b.id, v = A.mine(b)); return v; }, personal = e => A.of(e.id)?.own === true, apart = b => A.of(b.id)?.apart === true, left = (e, date) => kept(e, e.back, date), selfish = b => !!me.boss && strip(b.name) === me.boss;
  // 끊은 지 사흘 안에 다 물린 것은 잘못 끊은 것이라 다른 증빙과 견주지 않는다
  const alive = e => left(e, shift(e.date, 3)) > 0;
  const papers = [...list], of = kind => papers.filter(e => e.raws[0]?.kind === kind), bills = of('io'), dueTo = payees(papers.filter(isBill)), slips = papers.filter(e => e.slip && !e.month && e.g > 0 && !e.wait && !copies.has(e.id));
  for (const [a, b] of selfMoves(pairs, A)) { take(make(a, {io: 'out', cat: '개인', own: true, why: '내 계좌끼리', name: '내 계좌끼리 옮긴 돈'}), b); }
  // 프리랜서에게 보낸 돈은 세금을 뗀 금액으로 나간다. 다른 이름이 적힌 출금은 그분에게 보낸 돈이 아니다
  for (const e of papers) if (e.pay) {
    const sent = free().filter(x => x.dir === 'out' && x.g === e.got && away(e, x) <= 7 && !taxLine(x) && !billLine(x) && !owned(x) && (near(e.who, told(x)) || quiet(x))).map(x => [near(e.who, told(x)) ? 0 : 1, away(e, x), x]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    if (sent.length) take(e, sent[0][2]);
  }
  // 카드로 산 것을 물린 돈이 통장으로 돌아왔으면 그 취소 줄에 붙인다
  const undone = index(papers.filter(e => (e.io === 'out' || e.dead) && e.g < 0 && ['biz', 'ii'].includes(e.raws[0]?.kind)), e => -e.g);
  if (undone.size) for (const b of free().filter(isBack)) {
    // 카드로 산 것은 두 주 안에, 계산서를 받고 산 것은 이름까지 닿을 때 두 달 안에 돌아온 돈이다
    const e = (undone.get(b.g) || []).find(x => { const n = gap(x.date, b.date), card = x.raws.some(r => r.kind === 'biz'); return bankless(x) && ((card && n >= -3 && n <= 14) || (n >= -30 && n <= 60 && near(x.name, told(b), true))); });
    if (e) take(e, b);
  }
  const home = b => payable(b) && homed(b, dueTo, left);
  // 이름까지 닿는 것을 붙이고, 나머지를 붙이는 일은 돌려준다. lone: 이름이 달라도 그 금액의 증빙이 그 며칠 안에 하나뿐이면 붙인다(나간 돈에만 준다). often: 다달이 같은 금액을 내는 것도 잇는다
  const pair = (from, dir, {before, after, lone = -1, often = false}) => {
    const sums = byAmounts(from.filter(e => !e.month && e.g > 0 && bankless(e)).sort(byDate));
    if (!sums.size) return () => {};
    const flow = free().filter(x => x.dir === dir && sums.has(x.g) && !taxLine(x) && !isBack(x) && !(dir === 'in' ? owned(x) || held.has(x.id) : apart(x))), loose = flow.filter(x => !WAGE.test(told(x))), rivals = index(loose, x => x.g);
    // 이름까지 닿는 것은 날이 가까운 짝부터 앉힌다. 개인 돈이라고 정하신 출금은 다른 출금이 다 앉은 뒤에 본다
    const fitsOf = b => between(sums.get(b.g), shift(b.date, -after), shift(b.date, before)).filter(e => bankless(e) && owes(e, b.date, b.g)), named = new Set(), wants = new Map(flow.map(b => {
      // 「3월 월세」「KT 요금」처럼 받는 곳을 달리 적은 돈은 그곳의 계산서까지 본다(payees). 같은 건물주에게 달마다 다른 이름으로 보냈거나 두 호실을 빌리셨어도 월세가 두 번 적히지 않는다
      const say = told(b), to = often && payable(b) ? dueTo(b).shops : [], l = [];
      for (const [n, e] of byNear(fitsOf(b).map(e => [away(e, b), e]))) if (l.length < 200) { const his = near(calledOf(e), say, dir === 'in'); if (his) named.add(b); if (his || to.some(s => s.key === sellerOf(e))) l.push([n, e]); }
      return [b, l];
    }));
    const {of, near: sitNear, move} = seats(wants); for (const list of [flow.filter(b => named.has(b) && !owned(b)), flow.filter(b => !named.has(b) && !owned(b)), flow.filter(owned)]) { sitNear(list); move(list); }
    for (const [b, e] of of) take(e, b);
    return () => {
      // 이름이 닿지 않으면 양쪽 다 하나뿐일 때만 같은 거래로 본다. 급여라고 적힌 돈은 금액이 같아도 물건값이 아니고, 받는 곳의 계산서로 다 풀리는 돈(home)은 남의 계산서에 붙이지 않는다
      if (lone >= 0) for (const b of loose) if (!used.has(b.id) && !owned(b) && !home(b)) { const fits = fitsOf(b); if (fits.length === 1 && away(fits[0], b) <= lone && rivals.get(b.g).filter(x => (of.has(x) || !used.has(x.id)) && away(x, fits[0]) <= lone).length === 1) take(fits[0], b); }
      if (often) monthly(loose.filter(b => !used.has(b.id) && !owned(b) && !home(b)), b => fitsOf(b).filter(e => away(e, b) <= lone));
    };
  };
  // 다달이 같은 금액을 내는 돈에는 계산서를 끊은 곳의 이름 대신 건물주 같은 사람의 이름이 적히기도 한다. 그 무렵 그 금액의 계산서를 끊은 곳이 하나뿐이고 그 금액이 두 번 넘게 나간 곳도 하나뿐이면, 가까운 날의 짝부터 하나씩 잇는다. 잇지 않으면 월세 한 번이 계산서와 통장으로 두 번 적힌다.
  // 나간 곳이 여럿이면 계산서와 같은 분류로 읽히는 곳이 먼저고, 그것도 여럿이면 잇지 않는다. 다른 분류로 읽히는 돈, 카드로 이미 낸 계산서, 물건값이 아니라고 적힌 출금은 보지 않는다.
  // 그렇게 두 번 넘게 이어진 상대는, 같은 금액의 계산서를 끊은 곳이 우연히 더 있는 달에도 그곳으로 본다
  const monthly = (rows, fitsOf) => {
    const wants = new Map(), sellers = new Map(), groups = [], kin = (b, e) => { const p = catOf(told(b)), q = catOf(e.name, e.note); return p && q ? (p === q ? 2 : 0) : 1; };
    for (const b of rows) if (payable(b)) {
      const by = index(byNear(fitsOf(b).filter(e => !e.raws.some(r => r.kind === 'biz')).map(e => [away(e, b), e])), ([, e]) => sellerOf(e)), to = placeKey(undated(quiet(b) ? told(b) : b.name));
      for (const [no, l] of by) { const k = b.g + '|' + no, at = sellers.get(k) || new Map(); sellers.set(k, at); at.set(to, [...(at.get(to) || []), {b, l, only: by.size === 1}]); }
    }
    for (const at of sellers.values()) { const [a, b] = [...at.values()].filter(l => l.filter(x => x.only).length > 1).map(l => [kin(l[0].b, l[0].l[0][1]), l]).filter(([n]) => n).sort((x, y) => y[0] - x[0]); if (a && a[0] !== b?.[0]) { for (const x of a[1]) wants.set(x.b, [...(wants.get(x.b) || []), ...x.l]); groups.push(a[1].map(x => x.b)); } }
    const {of, near: sitNear, move} = seats(wants); for (const list of groups) { sitNear(list); move(list); }
    for (const [b, e] of of) take(e, b);
  };
  const billed = byAmounts(bills.filter(e => e.g > 0 && !personal(e))), ioAt = new Map(bills.map(e => [e.id, e])), about = (l, b, n, m) => between(l || [], shift(b.date, -m), shift(b.date, n));
  // 일부만 취소한 현금영수증은 입금한 날에 남아 있던 금액으로 견준다. 그 뒤에 물린 것은 앞의 입금을 바꾸지 않는다
  // 더 큰 합계에 든 현금영수증(inside)도 그 돈이 들어온 것인지는 말해 준다. 합계에는 누구의 돈인지가 없다
  const live = new Set(slips), receipts = byAmounts(papers.filter(e => e.raws[0]?.kind === 'cash' && (live.has(e) || (e.inside && e.g > 0)) && !personal(e) && alive(e)));
  // 입금은 그 전에 다 물린 계산서의 대금이 아니고, 카드나 현금영수증은 끝내 다 물린 계산서와 같은 매출이 아니다. 같다고 하시면 둘 다 빠져 매출이 사라진다
  const cashAt = (b, n) => about(receipts.get(b.g), b, n, n).filter(e => left(e, b.date) === b.g), paidFor = b => about(billed.get(b.g), b, 60, 120).filter(e => owes(e, b.date, b.g)), billsAt = (e, n) => [...new Set([left(e, shift(e.date, 3)), e.g])].flatMap(g => about(billed.get(g), e, n, n)).filter(x => left(x) > 0);
  // 개인 돈으로 빼신 계산서에는 새 입금을 붙이지 않는다. 같은 매출이라고 이미 답하신 입금(held)과 그 증빙(taken)은 둘 다 먼저 묶어 두어, 나중에 온 계산서나 입금이 가로채지 못한다.
  // 그 증빙이 없어졌거나 금액이 달라졌으면 묶지 않는다. 현금영수증은 통장으로 받고도 끊으니, 그 답으로 계산서의 입금을 풀지 않는다
  const fixed = id => A.dup(id).v === 'same', held = new Set(), taken = new Set();
  const hold = (id, from) => { const to = A.dup(id).to, e = to && !taken.has(to) && from.find(x => x.id === to && bankless(x)); if (e) { held.add(id); taken.add(to); } };
  for (const b of free()) if (b.dir === 'in' && fixed(b.id) && !owned(b)) hold(b.id, [...paidFor(b), ...cashAt(b, 5)]);
  for (const e of slips) if (e.raws[0].kind !== 'cash' && fixed(e.id) && alive(e)) hold(e.id, billsAt(e, 14));
  pair(bills.filter(e => !personal(e) && !taken.has(e.id)), 'in', {before: 60, after: 120});
  // 금액만 같은 것은 카드로 산 것과 계산서를 받은 것이 모두 이름으로 제 출금을 찾은 뒤에 본다
  for (const rest of [pair(papers.filter(e => e.raws[0]?.kind === 'biz' && (e.io === 'out' || e.dead) && !e.raws[0].month), 'out', {before: 0, after: 3, lone: 3}), pair(of('ii'), 'out', {before: 60, after: 120, lone: 45, often: true})]) rest();

  /* 같은 매출일 수 있는 증빙. 증빙 하나에 같은 금액이 여럿이면 하나씩 여쭙는다. 「따로 판 것」이라고 하시면 그 증빙은 다음 것에 견준다 */
  const asked = new Set(), kin = new Map();
  const nearest = (l, date) => l.reduce((m, x) => (!m || away(x, {date}) < away(m, {date}) ? x : m), null);
  /* 여쭐 상대 하나를 고른다. keep: 「같은 매출」이라고 답하신 것을 그때의 증빙과 먼저 묶어 둘 때. 나중에 온 거래가 그 증빙을 가로채지 못한다. 그 증빙이 없어졌으면 뒤의 차례를 기다린다 */
  const dup = (from, id, date, group, keep = false) => {
    if (kin.has(id)) return kin.get(id);
    const {v, to, not = []} = A.dup(id), refused = v === 'other' && !!to, past = refused ? [...not, to] : not, rest = from.filter(e => !asked.has(e.id));
    // 따로 판 것이라고 하신 증빙 말고 같은 금액의 증빙이 또 있으면 그것을 이어서 여쭙는다. 세 장까지만 여쭙는다
    const next = past.length < 3 ? nearest(rest.filter(x => !past.includes(x.id)), date) : null;
    // 이미 따로 판 것이라고 정하신 것은 같은 증빙을 새로 여쭙는 거래와 한 갈래로 묶지 않는다
    const e = refused ? next || rest.find(x => x.id === to) : rest.find(x => x.id === to) || (keep && to ? null : next);
    if (!e) return null;
    const cash = e.raws[0].kind === 'cash', again = refused && e.id !== to, on = `${Number(e.date.slice(5, 7))}월 ${Number(e.date.slice(8))}일`;
    const out = {ask: 'dup', group: group(cash ? '현금영수증' : placeKey(e.name)) + (refused ? '>' + (again ? e.id : id) : ''), twin: e.id, mate: (past.length ? on + '에 끊은 ' : '') + (cash ? '현금영수증' : e.name), past: again ? past : not};
    if (v !== 'other' || again) asked.add(e.id);
    if (fixed(id)) kin.set(id, out);
    return out;
  };
  // 입금까지 맞은 계산서와 같은 매출인지 여쭙는 영수증은, 따로 판 것이라고 하실 때까지 다른 입금의 짝으로 삼지 않는다. 두 분에게 받은 돈이 매출 하나로 줄지 않는다
  const paid = e => { const to = e.ask === 'dup' ? e.twin : fixed(e.id) ? A.dup(e.id).to : ''; return ioAt.has(to) && !bankless(ioAt.get(to)) && A.said(e.id, 'dup', to) !== 'other'; };
  const slipsAt = (b, n) => cashAt(b, n).filter(e => !paid(e));
  const billOf = (b, keep) => dup([...paidFor(b).filter(bankless), ...slipsAt(b, 5)], b.id, b.date, to => `d:${placeKey(b.name)}>${to}`, keep);
  // 통장으로 받은 계산서에 현금영수증까지 끊어 주는 일이 있어, 입금이 맞은 계산서도 현금영수증과는 견준다. 카드로 받은 것은 입금과 다른 매출이다
  // 카드와 현금영수증에는 손님 이름이 없어, 같은 거래처의 계산서가 둘이면 어느 것이 같은 매출인지 하나씩 여쭙는다
  const slipOf = (e, n = 14, keep = false) => dup(billsAt(e, n).filter(x => bankless(x) || (e.raws[0].kind === 'cash' && (away(x, e) <= 3 || (fixed(e.id) && x.id === A.dup(e.id).to)))), e.id, e.date, () => 'd:' + e.id, keep);
  // 두 파일에 있는 매출(twice)은 세는 매출로 정하신 다음에 계산서와 같은지 이어서 여쭙는다
  const ready = e => A.counted(e);
  // 일부만 물렸으면 남은 금액으로도 견준다. 그 뒤에 물린 것은 앞에서 정한 짝을 풀지 않는다.
  // 가까운 증빙을 이미 「따로 판 것」이라고 하셨으면(said), 더 먼 날의 증빙까지 다 본 뒤(last)에 정한다. 새로 여쭐 것이 없으면 그 답을 그대로 보인다
  const said = new Map(), denied = (id, x) => !!x && A.said(id, 'dup', x.twin) === 'other', compare = (n, last) => { if (billed.size) for (const e of slips) if (ready(e) && alive(e)) { const x = slipOf(e, n); if (!last && denied(e.id, x)) said.set(e, x); else Object.assign(e, x || said.get(e)); } };
  for (const b of free()) if (b.dir === 'in' && fixed(b.id) && !owned(b)) billOf(b, true);
  if (billed.size) for (const e of slips) if (ready(e) && fixed(e.id) && alive(e)) slipOf(e, 14, true);
  // 계산서와 사흘 안에 끊은 카드나 현금영수증이 먼저다. 몇 달 뒤의 입금이 그 계산서를 가로채지 않는다
  compare(3);
  // 현금영수증에는 손님 이름이 없다. 하루 안에 같은 금액의 영수증과 입금이 하나씩뿐인 것은 보낸 분이 달라도 한 물음으로 모아(c:) 한 번에 정하시게 한다. 하나라도 여럿이면 아래에서 보낸 분마다 여쭙는다.
  // 사장님 이름으로 들어온 돈과 맞는 매출이 없는 판매대행의 정산금은 현금 손님의 돈이 아니라, 함께 모으지 않는다
  const pairs1 = new Map();
  if (receipts.size) for (const flow of index(free().filter(b => b.dir === 'in' && receipts.has(b.g) && !taxLine(b) && !isBack(b) && !asideOf(b) && !owned(b) && !selfish(b) && !marketOf(b.name)), b => b.g).values()) for (const b of flow) {
    const fits = slipsAt(b, 1);
    if (fits.length === 1 && !asked.has(fits[0].id) && A.said(b.id, 'dup', fits[0].id) !== 'other' && about(flow, fits[0], 1, 1).length === 1) { const x = dup(fits, b.id, b.date, () => 'c:현금영수증'); if (x) pairs1.set(b.id, x); }
  }
  // 계산서와 따로 쓴 돈이라고 하신 출금(apart)은 대금으로 보지 않는다
  const cut = settle(free().filter(b => payable(b) && !owned(b) && !selfish(b) && !apart(b)).sort(byDate), {dueTo, left, spans});
  for (const b of free()) {
    const e = make(b, rest(b, {kinds, hasBiz, self: selfish(b), twin: () => (owned(b) || isBack(b) ? null : pairs1.get(b.id) || (selfish(b) && !kin.has(b.id) ? null : billOf(b)))})), {g, of} = cut.get(b.id) || {};
    if (g) e.dues = [...of].sort(byDate).map(x => ({date: x.date, name: calledOf(x), g: x.g})); else if (apart(b)) e.apart = true;
    if (g === b.g) { delete e.ask; delete e.group; Object.assign(e, {io: 'move', why: '계산서로 이미 적은 지출'}); } else if (g) Object.assign(e, {cut: g, g: e.g - g});
  }
  // 아직 입금을 못 맞춘 세금계산서는 카드나 현금영수증으로 받은 매출일 수도 있다. 정하시기 전까지는 따로 센다
  compare(14, true);
  return list;
}

/* 이름만으로 매출이 아닌 줄 아는 입금. 묻지 않고 매출에서 빼는 자리라, 보낸 분의 이름이 따로 있으면 메모에 적힌 말(「○○저축은행」)로 정하지 않는다 */
function asideOf(b) {
  const say = quiet(b) ? told(b) : b.name;
  if (INTEREST.test(say) && !isMan(b.name)) return {own: true, cat: '개인', why: '예금 이자'};
  if (LOAN.test(say) || MINE_IN.test(say)) return {own: true, cat: '개인', why: '매출이 아닌 돈'};
  // 「지원금속」처럼 상호에 든 글자는 지원금이 아니다
  return /(?:지원금|보조금|장려금)(?:\s*(?:지급|입금|교부))?(?![가-힣])/.test(say) ? {cat: '지원금', free: true, why: '지원금'} : null;
}
/* 어느 거래에도 붙지 못한 통장 줄이 무엇인가. twin: 같은 금액의 증빙이 있으면 그것을 여쭐 것 */
function rest(b, {kinds, hasBiz, self, twin}) {
  const word = told(b), person = isMan(b.name), place = placeKey(b.name), base = {place};
  if (self && b.dir === 'out') return {...base, io: 'out', own: true, cat: '개인', why: '내 계좌끼리'};
  if (taxLine(b)) return b.dir === 'in' ? {...base, io: 'move', cat: '세금', why: '돌려받은 세금'} : {...base, io: 'tax', cat: '세금', ...taxPaid(b, word, kinds)};
  if (b.dir === 'in') {
    const aside = asideOf(b); if (aside) return {...base, io: 'in', ...aside};
    // 아직 입금을 못 맞춘 세금계산서나 현금영수증과 금액이 같으면 그 돈인지 여쭙는다. 이름이 달라 혼자 합치지 않는다. 개인 돈이라고 정하신 분의 입금은 그대로 둔다.
    // 사장님 이름으로 들어온 돈은 대개 내 돈이지만 이름이 같은 손님일 수도 있어 한 번은 여쭙는다
    return {...base, io: 'in', cat: '매출', vat: inVat(b.g), ...(twin() || {ask: 'in', group: 'i:' + place})};
  }
  if (billLine(b)) return {...base, io: 'move', cat: '카드값', why: hasBiz(b.date.slice(0, 7)) ? '카드 내역에 이미 적은 지출' : '카드 내역이 오면 적을 지출'};
  if (OWN_MOVE.test(word) || LOAN.test(word) && !INTEREST.test(word) || DRAWN.test(word)) return {...base, io: 'out', own: true, cat: '개인', why: LOAN.test(word) ? '빌린 돈' : '내가 쓴 돈'};
  // 보증금은 나중에 돌려받는 돈이라 비용이 아니다
  if (DEPOSIT.test(word) && !INTEREST.test(word)) return {...base, io: 'out', own: true, cat: '개인', why: '돌려받을 보증금'};
  if (INTEREST.test(word) && !person) return {...base, io: 'out', cat: '수수료', why: '이자'};
  if (WAGE.test(word)) return {...base, io: 'out', cat: '급여', why: '인건비'};
  const cat = catOf(b.name, b.memo);
  if (cat && !person && cat !== '식사' && !mallOf(b.name)) return {...base, io: 'out', cat, why: cat === '보험' || cat === '수수료' ? '면세' : '영수증 없음'};
  return {...base, io: 'out', cat: '그 밖에', why: '영수증 없음', ask: 'out', group: 'o:' + place};
}
/* 낸 세금이 미리 낸 부가세인가. 일반과세자는 4월과 10월, 한 해 내내 간이과세자는 7월에 미리 낸다. 면세사업자는 부가세를 내지 않는다.
   고지서는 4월과 10월 1일부터 온다(시행령 제90조 제5항). 간이과세자였다가 그 기의 첫날 일반과세자가 되셨으면 고지서가 오지 않는다(법 제48조 제3항). 열흘이 되기 전에 낸 것은 앞의 확정분을 늦게 낸 것일 수도 있어, 예정이나 고지라고 적혀 있지 않으면 여쭙는다 */
function taxPaid(b, word, kinds) {
  const m = Number(b.date.slice(5, 7)), d = Number(b.date.slice(8)), y = b.date.slice(0, 4), kind = kindAt(kinds, b.date);
  const season = kind === 'free' ? false : periodOf(b.date, kinds).key === y + 'Y' ? m === 7 : kind === 'simple' ? false : (m === 4 || m === 10) || (m === 5 || m === 11) && d <= 5, vatty = /부가/.test(word), fresh = kind === 'normal' && kindAt(kinds, shift(periodOf(b.date, kinds).from, -1)) !== 'normal', early = fresh || (m === 4 || m === 10) && d < 10 && !/예정|고지/.test(word);
  // 「2기 확정분」처럼 이번에 미리 낸 것이 아니라고 적힌 세금은 빼지 않는다. 적힌 해나 기가 이번과 다르면 여쭙는다
  const late = /확정/.test(word) || ODD_TAX.test(word), {years, half: term} = taxTold(word), other = /전년|작년|지난\s*해|전기|직전/.test(word) || years.some(x => x !== y) || (term && m !== 7 && term !== (m <= 6 ? '1' : '2'));
  return !season || late ? {} : vatty && !other && !early ? {prepaid: true} : vatty || /국세|세무서|홈택스/.test(word) ? {ask: 'tax', group: 't:' + b.id} : {};
}
module.exports = {selfPairs, selfMoves, deposit, deposits, attach};
