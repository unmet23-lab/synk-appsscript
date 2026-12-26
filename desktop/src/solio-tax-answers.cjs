'use strict';
// 솔리오 장부의 여쭐 것과 답: 무엇을 여쭙는지, 고르신 답이 무엇을 바꾸는지, 같은 곳의 다음 거래에 쓰는 규칙.
// 장부의 어느 단계든 답은 Answers로만 읽는다. 그래서 어느 답이 어디에 쓰였는지 빠짐없이 안다.
// 정하지 않으신 거래는 늘 세금이 더 나오는 쪽으로 센다.
const {periodOf, index} = require('./solio-tax-days.cjs');
const {placeKey} = require('./solio-tax-words.cjs');
const {inVat} = require('./solio-tax-papers.cjs');

/* 사장님께 여쭙는 갈래. a와 b 가운데 good이 세금이 줄거나 빠지는 쪽이다 */
const ASKS = Object.freeze({
  car: {why: '어떤 차에 썼는지에 따라 부가세를 빼 주는지가 다릅니다.', a: ['sedan', '승용차'], b: ['van', '경차나 화물차'], good: 'van'},
  food: {why: '직원과 먹은 것만 부가세를 빼 줍니다.', a: ['staff', '직원 식사'], b: ['own', '내 식사'], good: 'staff'},
  shop: {why: '무엇을 사셨는지 카드 내역에는 나오지 않습니다.', a: ['biz', '가게 물건'], b: ['own', '집 물건'], good: 'biz'},
  place: {why: '처음 나온 곳이라 가게 일에 쓴 돈인지 모릅니다.', a: ['biz', '가게에 씀'], b: ['own', '집에 씀'], good: 'biz'},
  in: {why: '통장에 들어왔지만 영수증이나 세금계산서가 없습니다.', a: ['biz', '가게 매출'], b: ['own', '개인 돈'], good: 'own'},
  out: {why: '통장에서 나갔지만 영수증이나 세금계산서가 없습니다.', a: ['biz', '가게 지출'], b: ['own', '개인 돈'], good: 'biz'},
  tax: {why: '미리 낸 부가세면 낼 돈에서 뺍니다.', a: ['prepaid', '부가세'], b: ['other', '다른 세금'], good: 'prepaid'},
  dup: {why: '같은 금액의 세금계산서나 현금영수증이 있습니다. 같은 매출이면 한 번만 셉니다.', a: ['other', '따로 판 것'], b: ['same', '같은 매출'], good: 'same'},
  split: {why: '끊으신 세금계산서를 나눠 받은 돈으로 보입니다. 같은 매출이면 한 번만 셉니다.', a: ['other', '따로 판 것'], b: ['same', '같은 매출'], good: 'same'},
  twice: {why: '같은 달의 매출이 다른 파일에도 있습니다. 한쪽 매출이 다른 쪽에 다 들어 있을 때만 같은 매출로 고르세요.', a: ['other', '따로 판 것'], b: ['same', '같은 매출'], good: 'same'},
  zero: {why: '파일에 부가세가 0원으로 적혀 있습니다. 면세로 파신 것이면 부가세를 내지 않습니다.', a: ['vat', '부가세가 든 매출'], b: ['free', '면세 매출'], good: 'free'},
});
const worse = q => [q.a[0], q.b[0]].find(v => v !== q.good);
/* 이어서 여쭙는 물음의 답은 저마다 다른 칸에 적는다. 두 파일(twice), 같은 매출(dup), 세액 0원(zero)의 차례로 이어지기도 해서, 앞의 답을 덮으면 안 된다.
   나눠 받은 돈(split)의 답도 따로 둔다. 그 세금계산서를 지우시면 그 입금에 앞서 하신 답으로 돌아간다 */
const SLOTS = new Set(['dup', 'split', 'zero']), fieldOf = e => (SLOTS.has(e.ask) ? e.ask : 'ans'), slotOf = (c, ask) => (SLOTS.has(ask) ? c?.[ask] ?? c?.ans : c?.ans);
/* 개인 돈인지와는 다른 물음. 답하신 뒤에도 개인 돈 표시가 함께 남는다 */
const ASIDE = new Set(['dup', 'split', 'twice', 'zero']), WHOSE = new Set(['in', 'out', 'shop', 'place']);
/* 지금 여쭐 거래인가. 답하셨거나 아직 열려 있는 것이다. 답 없이 닫힌 것(손수 개인 돈이나 가게 돈, 지원금이라고 적으신 것과 그것을 물린 줄)은 같은 갈래의 답이 덮지 않게 뺀다 */
const asking = e => !!e.ask && !!e.group && (e.pick !== undefined || !!e.open);
/* 물음 하나에 든 거래와 그 금액, 견준 증빙을 한 낱말로 줄인 표. 화면이 이 표를 그대로 돌려보내, 보신 뒤에 거래가 늘거나 바뀌었으면 답을 적지 않는다. was: 앞서 센 표에 이어 센다 */
const tagOf = e => { let h = 0x811c9dc5; for (const c of `${e.id}|${e.ask}|${e.twin || ''}|${e.g}|${e.raws[0]?.vat ?? ''}|${e.raws[0]?.taxed ?? ''}`) h = Math.imul(h ^ c.codePointAt(0), 0x01000193); return h >>> 0; };
const markOf = (es, was = '0:0') => { let [n, h] = was.split(':').map(Number); for (const e of es) { n++; h = (h + tagOf(e)) >>> 0; } return n + ':' + h; };
/* 이번에 고르신 거래인가. last: 이번에 그 갈래에 하신 답 {ans, ids}. 고르신 뒤에 다른 파일의 줄과 하나로 합쳐진 것도, 그 답의 규칙으로 정해진 것도 이번에 고르신 것이다 */
const inRound = (e, last) => last.ids.has(e.id) || !!e.raws?.some(r => last.ids.has(r.id)) || !!e.auto?.includes('ans');
/* 한 갈래에서 이번에 함께 정할 거래. 아직 정하지 않은 것이 있으면 그것만이다. 앞서 정하신 것까지 새 답으로 덮지 않는다. 다 정하셨으면 이번에 고르신 거래(inRound)만이고, 그 답이 갈렸으면 마지막으로 하신 답(last.ans)과 같은 것, 그 답을 모르면 많은 쪽이다. 따로 바꾸신 몇 건은 그대로 둔다. 이번에 고르신 거래가 하나도 남아 있지 않으면 정할 것도 없다 */
function scopeOf(es, last) {
  const open = es.filter(e => e.open); if (open.length) return open.length === es.length ? es : open;
  if (last) es = es.filter(e => inRound(e, last));
  const by = new Map(); for (const e of es) { const k = e.pick || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
  return by.size < 2 ? es : by.get(last?.ans) || [...by.values()].reduce((a, b) => (b.length >= a.length ? b : a));
}
/* 장부에서 거래 하나를 고르셨을 때 함께 정할 거래를 찾는다. bag: 한 기간의 한 갈래에서 여쭌 거래 전부.
   아직 정하지 않은 거래면 정하지 않은 것을 모두, 이미 정하신 거래면 그 거래와 그것을 물린 줄만 바꾼다. 같은 곳에서 산 것 하나만 집 물건일 수 있다. 같은 매출인가는 같은 증빙에 견준 것까지 함께 바꾼다 */
function reachIn(bag) {
  const main = scopeOf(bag), all = new Set(bag), root = e => (ASIDE.has(e.ask) && e.twin) || e.of || e.sale || e, kin = index(bag, root);
  return e => (!all.has(e) ? [e] : e.open ? main : kin.get(root(e)));
}
/* 그때의 증빙을 보고 답하신 것이라 다음 거래에 쓰지 않는 갈래: 세금 납부, 같은 매출, 두 파일, 부가세 0원, 현금영수증과 같은 입금, 세금계산서를 나눠 받은 돈 */
const ONCE = /^[tdfzcn]:/;
/* 고르신 답. 본체는 무엇을 여쭈었는지(ask)와 어느 증빙과 견주었는지(to)를 함께 적는다 */
const valueOf = x => (x && typeof x === 'object' ? x.v : x), ansOf = c => valueOf(c?.ans);
/* 답에는 무엇을 여쭈었는지와 견준 증빙, 앞서 따로 판 것이라고 하신 증빙(not)을 함께 적는다. 자료가 더 와서 다른 물음이 되면 옛 답을 옮겨 쓰지 않는다 */
const answer = (e, v) => ({v, ask: e.ask, ...(e.twin ? {to: e.twin} : {}), ...(e.past?.length ? {not: e.past} : {})});
/* 규칙의 값. { v, from }으로 적힌 것은 그날부터의 거래에만 쓴다. 이미 지난 기간의 정하지 않은 거래를 건드리지 않는다 */
const ruled = (r, k, date) => { const x = r?.[k]; return x && typeof x === 'object' ? (date >= x.from ? x.v : undefined) : x; };
const placeRule = e => `p:${e.io}:${e.place}`;
/* 들어온 돈을 개인 돈이나 지원금으로 빼신 것은 그 거래에만 쓴다. 같은 곳이 다음에 보낸 돈은 매출일 수 있어, 묻지 않고 세금에서 빼지 않는다 */
const onceOnly = (e, k, v) => e.io === 'in' && ((k === 'own' && v === true) || (k === 'cat' && v === '지원금'));

/* 답을 읽는 한 곳. choices: Map(줄이나 거래의 열쇠 → { own, cat, ans, dup, split, zero }), rules: Map(갈래나 곳 → 같은 꼴). splits: Map(입금의 열쇠 → 그 돈으로 받은 세금계산서들의 열쇠).
   heirs: 한 줄로 합친 매출이 물려받을 줄들. set과 blank는 「이렇게 답하면」을 세어 볼 때 덮는 답과 비워 볼 거래다. seen에는 찾아본 규칙이 모인다 */
class Answers {
  constructor({choices, rules, splits = new Map(), heirs = new Map(), set = null, blank = null}) { Object.assign(this, {choices, rules, splits, heirs, set, blank, seen: new Set()}); }
  /* 지금 답 위에 몇 거래의 답만 바꿔 얹는다. ans가 undefined면 정하시기 전으로 비운다 */
  over(es, ans) {
    const set = new Map(), blank = new Set();
    for (const e of es) {
      const c = {...this.of(e.id)}, k = fieldOf(e);
      if (ans === undefined) { blank.add(e.id); delete c[k]; if (k !== 'ans' && typeof c.ans !== 'object') delete c.ans; } else c[k] = answer(e, ans);
      set.set(e.id, c);
      // 다른 파일의 줄과 하나로 합쳐진 거래는 그 줄에 하신 답도 찾아본다(settle). 비울 때는 같은 것을 여쭌 답이면 함께 비운다
      if (ans === undefined) for (const r of ownRaws(e)) { const was = this.of(r.id), x = slotOf(was, e.ask); if (r.id === e.id || x === undefined || (typeof x === 'object' && x.ask !== e.ask)) continue; const more = {...was}; delete more[k]; if (typeof more.ans !== 'object') delete more.ans; blank.add(r.id); set.set(r.id, more); }
    }
    return new Answers({...this, set, blank});
  }
  of(id) {
    const had = this.set?.get(id); if (had) return had;
    const from = this.heirs.get(id), own = this.choices.get(id);
    return from ? Object.assign({}, ...from.map(x => this.choices.get(x)).reverse(), own) : own;
  }
  rule(key) { this.seen.add(key); return this.rules.get(key); }
  /* 그 물음에 하신 답. 물음이 같아도 견준 상대가 바뀌었으면 답이 아니다 */
  said(id, ask, to) { const x = slotOf(this.of(id), ask); return x && typeof x === 'object' ? (x.ask === ask && (!x.to || x.to === to) ? x.v : undefined) : x; }
  /* 다른 자료와 겹치는지 여쭌 매출이 이제 세는 매출로 정해졌는가. 답하셨고, 다른 자료가 더 커서 그쪽을 세는 것(beat)이 아니다 */
  counted(e) { return e.ask === 'twice' ? !e.beat && this.said(e.id, 'twice', e.twin) !== undefined : !e.ask; }
  /* 「같은 매출인가」에 하신 답 그대로: 답(v), 그때의 증빙(to), 앞서 따로 판 것이라고 하신 증빙(not) */
  dup(id) { const x = slotOf(this.of(id), 'dup'); return x && typeof x === 'object' ? (x.ask === 'dup' ? x : {}) : {v: x}; }
  /* 가게 돈이라고 정하신 통장 줄인가 */
  shop(id) { const c = this.of(id); return c?.own === false || ansOf(c) === 'biz'; }
  /* 개인 돈이라고 정하신 통장 줄인가. 그 줄은 나중에 온 매출 자료에 붙이지 않는다. 붙이면 그 매출까지 개인 돈이 되어 세금에서 빠진다 */
  mine(b) {
    const c = this.of(b.id), ans = ansOf(c), place = placeKey(b.name), out = b.dir === 'out';
    if (c?.own !== undefined) return c.own;
    if (ans !== undefined) return ans === 'own';
    return (!this.blank?.has(b.id) && ruled(this.rule((out ? 'o:' : 'i:') + place), 'ans', b.date) === 'own') || (out && ruled(this.rule('p:out:' + place), 'own', b.date) === true);
  }
}

/* 지원금일 수 있는 거래인가. 통장이나 손으로 적은 입금만이다. 카드 매출과 세금계산서는 판 돈이라 그대로 매출이다 */
const canAid = e => e.io === 'in' && !e.slip && (!!e.mine || e.raws[0]?.kind === 'bank');
/* 그 거래에 정하신 것을 찾아볼 줄. 물려서 통장으로 돌아온 돈에 하신 「매출이 아닌 돈」이라는 답은 그 입금의 답이지, 물린 지출이 개인 돈이라는 뜻이 아니다 */
const ownRaws = e => (e.io === 'out' ? e.raws.filter(r => r.dir !== 'in') : e.raws);
/* 정하신 것을 거래에 입힌다. 그 거래에 정한 것이 먼저고, 없으면 같은 곳의 규칙을 쓴다. auto는 규칙이 정한 칸이다 */
function settle(e, A, kinds) {
  const half = d => periodOf(d, kinds).key, raws = ownRaws(e), ids = [e.id, ...raws.map(r => r.id)], cs = ids.map(id => A.of(id)), pick = k => cs.find(c => c?.[k] !== undefined)?.[k];
  const place = k => { const v = ruled(A.rule(placeRule(e)), k, e.date); return onceOnly(e, k, v) ? undefined : v; };
  // 자료가 더 와서 묻는 것이나 견주는 증빙, 신고 기간이 달라졌으면 앞의 답을 그대로 쓰지 않고 다시 여쭙는다
  const fits = v => (e.ask && [ASKS[e.ask].a[0], ASKS[e.ask].b[0]].includes(v) ? v : undefined);
  const told = (c, i) => { const x = slotOf(c, e.ask); return x && typeof x === 'object' && (x.ask !== e.ask || (x.to && x.to !== e.twin) || (i && ids[i] !== e.id && half(raws[i - 1].date) !== half(e.date))) ? undefined : fits(valueOf(x)); };
  // 들어온 돈의 개인 돈 표시는 적으신 그 거래에만 쓴다. 붙은 줄의 것을 따라가면 매출이 통째로 빠진다
  const mine = {ans: e.ask ? cs.map(told).find(v => v !== undefined) : undefined, own: e.io === 'out' ? pick('own') : cs[0]?.own, cat: pick('cat')};
  // 개인 돈이라고 정하신 지출은 자료가 더 와서 여쭐 것이 없어지거나 물음이 달라져도 개인 돈이다. 홈택스에 공제라고 적혀 있어도 부가세를 빼 주지 않는다
  const spent = e.io === 'out' && mine.own === undefined && mine.ans === undefined ? raws : [];
  if (spent.some((r, i) => ansOf(cs[i + 1]) === 'own')) mine.own = true;
  const placed = (key, date) => ruled(A.rule(key), 'ans', date) === 'own';
  // 대금을 나중에 보낸 계산서는, 산 날이 규칙보다 앞이면 규칙을 쓰지 않는다. 「월세」처럼 이제는 여쭙지 않는 곳도, 앞서 개인 돈이라고 하셨으면 그대로 개인 돈이다
  const byPlace = mine.own === undefined && (spent.some((r, i) => r.kind === 'bank' && (r.id !== e.id || !e.ask) && ansOf(cs[i + 1]) === undefined && placed('o:' + placeKey(r.name), r.date < e.date ? r.date : e.date)) || (spent.some(r => r.kind === 'biz') && !WHOSE.has(e.ask) && placed('s:' + e.place, e.date))) ? true : undefined;
  // 그 거래에 손수 하신 개인 돈 표시는 같은 곳의 규칙보다 먼저다
  const self = mine.own ?? byPlace, rule = !e.ask || ONCE.test(e.group || '') || A.blank?.has(e.id) ? undefined : fits(ruled(A.rule(e.group), 'ans', e.date)), against = self !== undefined && !ASIDE.has(e.ask) && (self || rule === 'own');
  const all = {ans: mine.ans ?? (against ? undefined : rule), own: mine.own ?? byPlace ?? (e.ask ? undefined : place('own')), cat: mine.cat ?? place('cat')};
  e.auto = Object.keys(all).filter(k => all[k] !== undefined && mine[k] === undefined);
  e.set = all;
  if (e.ask) e.pick = all.ans;
  return apply(e, all.ans);
}
/* 답과 개인 돈 표시, 분류를 차례로 입힌다 */
function apply(e, ans) {
  const {cat} = e.set;
  if (e.ask) reply(e, ans);
  // 여쭌 것에 답하셨으면 그 답이 앞서 적힌 개인 돈 표시를 이긴다. 「따로 판 것」은 개인 돈인지와 다른 물음이라 함께 남는다
  const own = e.ask && !ASIDE.has(e.ask) && ans !== undefined ? undefined : e.set.own;
  // 같은 매출이라 세지 않는 줄에도 개인 돈이라는 표시는 남긴다. 세무사님께 드릴 원본에서 그 표시로 가려 뺀다
  if (own !== undefined && e.io === 'move' && ASIDE.has(e.ask)) { e.own = !!own; if (own) e.open = false; }
  else if (own !== undefined && e.io !== 'tax' && e.io !== 'move') {
    if (!!own !== e.own) {
      e.own = !!own;
      // 빼 두었던 통장 줄을 가게 돈으로 되돌리면 분류와 세액을 처음부터 다시 센다
      if (!e.own && !e.ask && e.raws[0]?.kind === 'bank') { delete e.why; if (e.io === 'in') { e.vat = inVat(e.g); e.cat = '매출'; } else { e.why = '영수증 없음'; e.cat = '그 밖에'; } }
    }
    // 가게 돈이라는 표시만으로는 어떤 차인지, 누구와 드셨는지, 같은 매출인지까지 정해지지 않는다
    if (own || !e.ask || WHOSE.has(e.ask)) e.open = false;
    e.hold = false;
    // 누구의 돈인지만 여쭙던 지출은 가게 돈이라고 적으신 것이 곧 답이다
    if (!own && ans === undefined && (e.ask === 'shop' || e.ask === 'place')) reply(e, 'biz');
  }
  const plain = canAid(e);
  if (cat && e.io !== 'tax' && e.io !== 'move' && !(e.io === 'in' && cat === '지원금' && !plain)) {
    e.cat = cat;
    // 물린 돈은 뺐던 부가세를 도로 더하는 줄이다. 같은 곳의 분류만 따라온 것으로 그 부가세를 지우지 않는다
    if (cat === '접대' && e.ded && (e.g > 0 || !e.auto?.includes('cat'))) { e.ded = false; e.why = '접대비'; }
    if (plain && !e.own) {
      const aid = cat === '지원금';
      if (aid !== !!e.free) { e.free = aid; e.vat = aid ? 0 : inVat(e.g); if (aid) e.why = '지원금'; else delete e.why; }
      if (aid) e.open = false;
    }
  }
  if (e.own) e.ded = false;
  return e;
}
/* 여쭌 것의 답 하나를 거래에 입힌다. 답이 없으면 세금이 더 나오는 쪽이다 */
function reply(e, ans) {
  e.open = !ans; e.hold = false; e.own = false; delete e.prepaid;
  if (e.ask === 'in') e.own = ans === 'own';
  else if (e.ask === 'out') { e.own = ans === 'own'; e.hold = !ans; }
  else if (e.ask === 'tax') e.prepaid = ans === 'prepaid';
  else if (e.ask === 'zero') {
    // 아직 안 정한 취소 줄은 처음 판 것을 따라간다. 처음 판 것을 못 찾았으면 세액을 덜지 않는다
    e.free = ans ? ans === 'free' : e.g < 0 && (!e.sale || !!e.sale.free); e.vat = e.free ? 0 : inVat(e.g); if (e.free) e.why = '면세'; else delete e.why; }
  else if (e.ask === 'dup' || e.ask === 'split' || e.ask === 'twice') {
    // 정하시기 전의 취소 줄은 세지 않는다. 겹친 취소를 두 번 빼면 세금이 혼자 줄어든다
    const off = (e.ask === 'twice' ? !!e.beat : ans === 'same') || (!ans && e.g < 0); e.io = off ? 'move' : 'in'; if (off) e.why = e.ask === 'dup' ? '이미 적은 매출' : e.ask === 'split' ? '세금계산서로 적은 매출' : e.beat || '다른 파일에 이미 적은 매출'; else delete e.why; }
  else {
    // 아직 안 정한 취소 줄은, 원래 지출을 개인 돈이라고 하셨으면 함께 뺀다. 원래 지출을 이미 뺐거나 찾지 못했으면 빼 준 부가세를 도로 더한다
    e.own = ans ? ans === 'own' : !!e.of?.own;
    e.ded = !ans ? e.g < 0 && (!e.of || !!e.of.ded) : e.ask === 'car' ? ans === 'van' : ans === 'biz' || ans === 'staff';
    if (!ans) e.why = '아직 정하지 않음'; else if (e.ded || e.own) delete e.why; else e.why = '승용차 비용';
  }
  return e;
}

/* 과세와 면세가 섞인 매출 하나(sale)를 물린 것들(list). 처음 판 것의 세액과 과세분까지만 던다. 세액이 적힌 것부터 적힌 만큼 덜고, 남은 것이 세액이 적히지 않은 것의 몫이다. 그래야 신고 기간이 다른 두 취소가 서로의 세액을 가져가지 않는다.
   세액이 적히지 않은 것은 면세로 판 것부터 물린 것으로 보고, 그것을 다 물린 뒤에야 과세분을 던다. 남은 것을 모두 물렸으면 남은 세액도 모두 던다 */
function mixedBack(sale, list) {
  const all = sale.taxed ?? sale.vat * 11, left = {vat: sale.vat, taxed: all, free: Math.max(0, sale.g - all)}, said = e => (e.raws[0]?.vat ?? null) !== null;
  for (const e of [...list.filter(said), ...list.filter(e => !said(e))]) {
    const g = -e.g; let vat, taxed;
    if (g >= left.taxed + left.free) { vat = left.vat; taxed = left.taxed; }
    else if (said(e)) { vat = Math.min(Math.max(0, -e.vat), left.vat); taxed = Math.min(left.taxed, g, e.taxed !== undefined ? -e.taxed : vat === left.vat ? left.taxed : vat * 11); }
    else { taxed = Math.min(left.taxed, Math.max(0, g - left.free)); vat = taxed === left.taxed ? left.vat : Math.min(left.vat, Math.round(taxed / 11)); }
    left.vat -= vat; left.taxed -= taxed; left.free = Math.max(0, left.free - (g - taxed));
    Object.assign(e, {mix: true, vat: -vat || 0, taxed: -taxed || 0});
  }
}
/* 한 묶음의 거래에 답을 입힌다. 물린 것은 물린 원래 거래를 정한 뒤에 정한다 */
function settleAll(list, A, kinds) {
  const undone = list.filter(e => e.g < 0 && e.io === 'out' && (e.ask || e.of)), later = new Set(undone), half = d => periodOf(d, kinds).key, marked = e => [e, ...ownRaws(e)].some(x => A.of(x.id)?.own !== undefined);
  for (const e of list) if (!later.has(e) && !e.sale) settle(e, A, kinds);
  // 물린 매출은 처음 판 것을 따라간다. 같은 매출이라 세지 않았거나 개인 돈으로 빼신 것을 물렸는데 이것만 세면 세금이 혼자 줄어든다
  const cut = new Map(), mixed = new Map(), follow = (e, from) => { Object.assign(e, {io: 'move', why: from.why, open: false}); delete e.ask; delete e.group; }, settled = e => e.ask === 'zero' && e.pick;
  for (const e of list) if (e.sale) {
    // 부가세가 0원으로 적힌 매출을 물린 것은 처음 판 것을 따른다. 같은 기간에 함께 여쭙는 것이면 한 물음에 같이 보이고, 처음 판 것을 이미 알거나 기간이 갈리면 처음 것만 여쭙는다. 그 줄에 손수 답하신 것은 그대로 둔다
    if (e.ask === 'zero' && A.said(e.id, 'zero') === undefined && !(e.sale.ask === 'zero' && e.sale.group === e.group && half(e.sale.date) === half(e.date))) { delete e.ask; delete e.group; e.open = false; }
    settle(e, A, kinds);
    if (e.sale.uncut === true) e.uncut = true;
    // 처음 판 것의 세액에서 이미 던 만큼을 빼고 남은 세액까지만 던다. 처음 판 것을 면세라고 하셨으면 물린 것도 면세다. 물린 줄에 따로 답하셨어도 낸 것보다 많이 덜지 않는다
    if (e.io === 'in') {
      const had = cut.get(e.sale) || 0;
      if (e.sale.free) Object.assign(e, {free: true, vat: 0, why: '면세'}); else if (e.sale.mix) mixed.set(e.sale, [...(mixed.get(e.sale) || []), e]); else if (-e.vat > e.sale.vat - had) { e.vat = -Math.max(0, e.sale.vat - had) || 0; delete e.taxed; }
      cut.set(e.sale, had - e.vat);
    }
    if (e.sale.io === 'move' && e.io === 'in' && (!e.ask || e.ask === 'zero')) follow(e, e.sale);
    if (e.sale.own && e.set.own === undefined) e.own = true;
  } else if (e.guess && e.io === 'in') {
    // 일부만 물린 카드 매출이 세금계산서와 같은 매출이면, 물린 것도 수정 세금계산서에 이미 적혀 있다. 어느 것을 물렸는지 확실하지 않을 때는 세금을 덜지 않는다
    if (e.guess.io === 'move' && (!e.ask || e.ask === 'zero')) follow(e, e.guess);
    else if (e.guess.own && e.set.own === undefined) e.own = true;
    // 파일에 세액이 없는 취소는 면세로 판 것을 물린 것일 수 있다. 세금을 덜지 않는다
    else if (e.guess.free && !e.free && e.raws[0].vat === undefined && !settled(e)) Object.assign(e, {free: true, vat: 0, why: '면세'});
  }
  for (const [sale, l] of mixed) mixedBack(sale, l.filter(e => e.io === 'in'));
  // 개인 돈으로 빼신 계산서를 물린 것도 함께 뺀다. 이것만 세면 세금이 혼자 줄어든다
  for (const e of list) if (e.of && e.io === 'in' && e.of.own && e.set.own === undefined) e.own = true;
  for (const e of undone) {
    // 물린 지출은 늘 처음 산 것을 따른다. 그 사이에 바뀐 같은 곳의 규칙이나, 처음 산 것의 자료가 오기 전에 하신 답을 쓰지 않는다. 그 줄에 손수 개인 돈이라고 적으신 것만 먼저다.
    // 뺀 부가세는 물린 만큼 도로 더하고, 빼지 않은 것은 그대로 둔다. 같은 기간에 함께 여쭙는 것이면 한 물음에 같이 보이고, 기간이 갈리면 처음 산 것만 여쭙는다
    const of = e.of, along = of && !marked(e);
    if (along && !(of.ask && of.ask === e.ask && of.group === e.group && half(of.date) === half(e.date))) { delete e.ask; delete e.group; }
    settle(e, A, kinds);
    if (along) { e.auto = [...e.auto.filter(k => k === 'cat'), ...(e.ask && of.auto?.includes('ans') ? ['ans'] : [])]; delete e.set.own; Object.assign(e, {own: of.own, ded: of.ded && e.vat !== 0, open: !!e.ask && of.open, hold: false}, e.ask ? {pick: of.pick} : {}); if (of.why) e.why = of.why; else delete e.why; }
  }
  return list;
}

/* 「다음부터 이렇게 적기」로 켜 두신 규칙이 묻지 않고 세금을 줄인 거래. 몇 건인지 화면에 알린다.
   취소 줄은 반대쪽 답이 세금을 줄인다. 증빙 없는 출금은 어느 답이든 부가세가 그대로고, 지출을 개인 돈으로 빼면 세금이 늘거나 그대로다 */
const lowers = e => { const q = ASKS[e.ask]; return e.ask !== 'out' && e.pick === (e.g < 0 ? worse(q) : q.good); };
const byRule = e => !!e.auto && ((e.auto.includes('ans') && !!e.ask && lowers(e)) || (e.auto.includes('own') && e.own && (e.io === 'in' || e.g < 0)));

/* 그 거래가 찾아보는 규칙인가. settle과 Answers.mine이 찾는 열쇠와 같아야 한다. 하나라도 빠지면 새 규칙이 여쭙지 않은 거래까지 정한다 */
const rulesOf = r => { const k = placeKey(r.name); return r.dir === 'out' ? ['o:' + k, 'p:out:' + k] : ['i:' + k, 'o:' + k]; };
const usesRule = (e, key) => key === e.group || key === placeRule(e) || e.raws.some(r => (r.kind === 'bank' ? rulesOf(r).includes(key) : r.kind === 'biz' && key === 's:' + e.place));

module.exports = {ASKS, ASIDE, ONCE, Answers, answer, asking, markOf, scopeOf, reachIn, fieldOf, ruled, onceOnly, placeRule, usesRule, settleAll, byRule, worse, canAid, inRound};
