'use strict';
// 솔리오 종합소득세가 장부에서 뽑는 숫자(2026-12-24): 한 해에 번 돈과 쓴 돈, 신고 서식의 칸, 종합소득세에서만 여쭐 것, 미리 낸 세금, 자료가 없는 달. 장부를 고치지 않는다.
// 정하지 않은 것은 세금이 더 나오는 쪽으로 센다: 모르는 지출과 가게 것인지 모르는 보험료와 이자는 비용에 넣지 않고, 큰 장비는 다섯 해에 나눠 넣는다.
const V = require('./solio-tax-view.cjs');
const {kindAt, periodOf, sum} = require('./solio-tax-days.cjs');
const {net} = require('./solio-tax-vat.cjs');
const {placeKey, told, undated, taxTold, ODD_TAX} = require('./solio-tax-words.cjs');
const X = require('./solio-income-tax.cjs');
const {SELLS, cutIn} = require('./solio-tax-reach.cjs');

/* 「총수입금액 및 필요경비명세서」(별지 제74호서식 부표)의 칸과, 장부의 분류가 드는 칸 */
const CELLS = Object.freeze([['goods', '당기 상품매입액'], ['wage', '급료'], ['tax', '제세공과금'], ['rent', '임차료'], ['interest', '지급이자'], ['treat', '기업업무추진비'], ['wear', '감가상각비'], ['car', '차량유지비'], ['fee', '지급수수료'], ['stuff', '소모품비'], ['care', '복리후생비'], ['ship', '운반비'], ['ad', '광고선전비'], ['trip', '여비교통비'], ['etc', '기타']]);
const CELL_OF = Object.freeze({'월세': 'rent', '재료와 상품': 'goods', '장비와 소품': 'stuff', '광고': 'ad', '통신': 'etc', '배송': 'ship', '차량': 'car', '교통': 'trip', '외주': 'etc', '급여': 'wage', '보험': 'etc', '수수료': 'fee', '전기와 수도': 'etc', '소프트웨어': 'fee', '식사': 'care', '접대': 'treat', '그 밖에': 'etc'});
/* 4대보험. 국민연금은 비용이 아니라 소득에서 빼는 돈이고, 건강보험은 사장님 것도 비용이다(시행령 제55조 제1항) */
const PENSION = /국민연금|연금공단/, SOCIAL = /건강보험|건보|고용보험|산재|근로복지|4대|사회보험|통합징수/, SHOP_INS = /영업배상|배상책임|재산종합|풍수해/;
/* 큰 금액을 한 번에 비용으로 넣어도 되는지 여쭐 분류 */
const BIG = new Set(['장비와 소품', '그 밖에', '차량']);
/* 카드나 세금계산서를 받지 못해도 가산세가 없는 분류(시행령 제208조의2 제1항, 시행규칙 제95조의3): 급여, 보험과 금융, 전기통신, 택시와 통행료. 전기 요금은 고지서로 갈음하고, 접대비는 비용에서 빼는 것으로 끝난다.
   월세는 건물주가 세금계산서를 끊지 못하는 간이과세자일 때만, 통장으로 보낸 내역을 신고서에 함께 내면 된다(제95조의3 제9호 가목). 그래서 따로 여쭙고, 그 전에는 가산세를 더한다.
   수수료 가운데 세무사나 법무사처럼 사람에게 맡긴 일은 계산서를 받아야 한다. 외주비는 세금을 떼고 보낸 것만 증빙이 있는 것이다 */
const NO_SLIP = new Set(['급여', '보험', '통신', '교통', '수수료', '전기와 수도', '접대']), PROS = /세무|회계|법무|노무|변호사|특허|변리/;

const pad = n => String(n).padStart(2, '0'), step = (year, n) => String(Number(year) + n);
const textOf = e => [e.name, ...e.raws.map(told)].join(' ');
/* 통장에만 있거나 손으로 적으신 지출과 간이영수증. 카드, 현금영수증, 계산서가 없다. 영수증 갈래의 합계 대신 장부의 거래로 보아야, 개인 돈으로 빼거나 분류를 바꾸신 것까지 맞는다 */
const bare = e => (e.part ? e.proof === '간이영수증' : !e.pay && (e.raws.length ? e.raws.every(r => r.kind === 'bank') : !!e.mine));
/* 접대비로 인정받을 증빙이 없는가. 소득공제용으로 끊은 현금영수증도 가게의 증빙이 아니다 */
const treatless = e => bare(e) || !!e.part && e.proof === '소득공제용 현금영수증';
/* 읽은 금액이 맞는지 확인하시기 전인 파일에만 있는 지출 */
const unsure = e => e.io === 'out' && e.raws.length > 0 && e.raws.every(r => r.doubt);
/* 답하시기 전의 지출. 물린 줄은 처음 산 것이 함께 빠졌을 때만 뺀다 */
const waiting = e => e.io === 'out' && (e.hold || (e.open && ['food', 'shop', 'place', 'out'].includes(e.ask))) && (e.g > 0 || !!e.of?.open);

/* 그 해에 장사한 달과 자료가 온 달. born: 문을 연 달(2026-03)이나 해(2025). rest: 장사를 쉬었다고 하신 달. → all: 장사한 달, seen: 다 지난 달 가운데 자료가 왔거나 쉬신 달, miss: 자료가 없는 지난 달, left: 아직 다 지나지 않은 달, part: 자료가 온 달 가운데 매출 자료를 달이 다 가기 전에 받으신 달 [{m, day: 받은 날, all: 그달의 매출 자료가 모두 그런가}]. 그 뒤의 매출은 장부에 없다.
   그해의 파일이 하나도 없으면, 손으로 적으신 거래가 있는 달을 자료가 온 달로 본다 */
function monthsOf(b, year, rest = []) {
  const {today, shop: {born = ''}} = b, cur = today.slice(0, 7), files = V.factsOf(b.data.read).months, all = [];
  if (!born || born.slice(0, 4) <= year) for (let m = born.length === 7 && born.startsWith(year) ? Number(born.slice(5)) : 1; m <= 12; m++) all.push(`${year}-${pad(m)}`);
  const have = all.some(m => files.has(m)) ? files : new Set(b.book.within({from: year + '-01-01', to: year + '-12-31'}).filter(e => !e.part).map(e => e.date.slice(0, 7)));
  const gone = all.filter(m => m < cur), known = m => have.has(m) || rest.includes(m);
  const part = gone.filter(m => files.has(m)).flatMap(m => { const x = cutIn(b.data.files, m, SELLS); return x ? [{m, day: x.day, all: x.all}] : []; });
  return {all, seen: gone.filter(known), miss: gone.filter(m => !known(m)), left: all.filter(m => m >= cur), rest: rest.filter(m => !have.has(m)), part};
}

/* 거래 하나에 남는 답의 열쇠. 카드로 산 것에 세금계산서가 뒤따라 오면 한 거래가 되며 이름표(id)가 바뀌기도 해, 그 거래에 든 줄마다의 열쇠(also)로도 찾는다 */
const keyOf = (kind, e) => ({key: `${kind}:${e.id}`, also: e.raws.map(r => `${kind}:${r.id}`)});
/* 한 곳에 남는 답의 열쇠. 같은 은행의 이자도 해마다 다른 돈일 수 있어 해를 붙이고 해마다 다시 여쭙는다. was: 지난해에 하신 답의 열쇠. 저절로 쓰지 않고 함께 보여 드린다 */
const placeOf = (kind, e, year) => { const at = placeKey(undated(e.name) || e.name); return {key: `${kind}:${year}:${at}`, was: `${kind}:${step(year, -1)}:${at}`}; };
const answer = (picks, l) => { for (const k of [l.key, ...(l.also || [])]) if (picks.has(k)) return picks.get(k); return ''; };

/* 한 번에 비용으로 넣어도 되는지 여쭐 큰 장비와 그것을 물린 줄. 산 해가 지나도 나눠 넣을 몫이 남아 장부 전체에서 찾아 둔다. 영수증으로 적은 것도 든다. 급여는 장비가 아니다 */
const bought = new WeakMap();
function gearsIn(b) {
  let all = bought.get(b); if (all) return all; bought.set(b, all = new Map());
  for (const e of b.entries) {
    if (e.io !== 'out' || e.own || e.hold || e.part === 'wage' || waiting(e) || unsure(e)) continue;
    const g = net(e, kindAt(b.kinds, e.date) !== 'normal'), of = g < 0 && e.of ? all.get(e.of.id) : null;
    if (of) of.backs.push({date: e.date, g});
    else if (BIG.has(e.cat) && g > X.ONCE_MAX) all.set(e.id, {...keyOf('gear', e), id: e.id, name: e.name, date: e.date, g, backs: []});
  }
  return all;
}

/* 통장에서 나간 세금 가운데 그해의 중간예납. 「중간예납」이라고 적혔거나 11월과 12월 초에 낸 종합소득세는 그대로 세고, 「국세」나 「소득세」라고만 적힌 것과 가산세가 섞인 것은 여쭙는다. 매달 10일까지 내는 것은 떼어 둔 세금(원천세)이다.
   다른 세금이나 앞선 해의 세금이라고 적힌 것은 세지 않는다. 나눠 낸 나머지는 다음 해 초에 내기도 한다(제65조 제2항) */
const MID = /중간\s*예납/, INCOME_TAX = /종합\s*소득|종소/, STATE_TAX = /국세|세무서|홈택스|소득세/, OTHER_TAX = /부가|원천|근로|사업\s*소득|퇴직|양도|특별\s*징수|지방세|지방\s*소득|위택스|이택스|법인세|주민세|재산세|자동차세|면허세|취득세|종합\s*부동산|종부세|상속|증여/;
const inNov = (date, year) => date >= year + '-11-11' && !(date > year + '-12-01' && date < year + '-12-11');
function midLines(b, year) {
  const out = [], next = step(year, 1);
  for (const e of b.book.within({from: year + '-11-01', to: next + '-02-15'})) {
    if (e.io !== 'tax' || e.prepaid) continue;
    const text = textOf(e), {own, years} = taxTold(text), odd = ODD_TAX.test(text); if (OTHER_TAX.test(text) || (own ? !years.includes(year) : years.some(y => y < year))) continue;
    if (!odd && (MID.test(text) || INCOME_TAX.test(text) && e.date <= year + '-12-10')) out.push({to: 'pre', g: e.g});
    else if (MID.test(text) || e.date < next && (INCOME_TAX.test(text) || STATE_TAX.test(text) && inNov(e.date, year))) out.push({to: 'pre', g: e.g, kind: 'pre', ...keyOf('pre', e), name: e.name, date: e.date, odd});
  }
  return out;
}

/* 낸 부가세가 든 과세기간의 날들. 「2025년 1기」처럼 적혀 있으면 그 기간이다. 없으면 1월부터 석 달은 지난해 하반기, 7월부터 석 달은 그해 상반기의 것이고, 4월과 10월부터 낸 것은 늦게 낸 앞 기간의 것일 수도 이번 기간의 예정고지일 수도 있어 둘을 모두 본다. 앞선 해만 적혀 있으면 그해의 두 기를 모두 본다 */
const endOf = (year, half) => year + (half === '1' ? '-06-30' : '-12-31');
function vatDays(text, date) {
  const y = date.slice(0, 4), last = step(y, -1), m = Number(date.slice(5, 7)), {years, half} = taxTold(text);
  // 아직 시작하지 않은 기간의 부가세를 낼 수는 없다. 「2027년 1월 2기 부가세」의 2027년은 낸 해다
  if (half) return [endOf(years.find(v => v + (half === '1' ? '-01-01' : '-07-01') <= date) || (m >= (half === '1' ? 4 : 10) ? y : last), half)];
  const usual = [[endOf(last, '2')], [endOf(last, '2'), endOf(y, '1')], [endOf(y, '1')], [endOf(y, '1'), endOf(y, '2')]][Math.floor((m - 1) / 3)], old = years.find(v => v < usual[0].slice(0, 4)); return old ? [endOf(old, '1'), endOf(old, '2')] : usual;
}

/* 한 해의 장부를 한 번 훑어, 셈에 쓸 줄로 줄인다. 사장님의 답에 따라 달라질 것은 무엇을 여쭐지(kind)만 적는다. off: 답과 관계없이 비용에 넣지 않는 거래. 같은 장부면 앞에서 읽은 것을 쓴다 */
const read = new WeakMap();
function yearIn(b, year) {
  let had = read.get(b); if (!had) read.set(b, had = new Map()); if (had.has(year)) return had.get(year);
  const lines = midLines(b, year), left = {n: 0, g: 0}, unseen = {n: 0, g: 0}, noSlip = {n: 0, g: 0}, treat = {n: 0, bare: 0}, off = [], gears = gearsIn(b), count = (t, g) => { t.n++; t.g += g; }; let salesN = 0, costN = 0, aidN = 0;
  const put = e => {
    const normal = kindAt(b.kinds, e.date) === 'normal', m = e.date.slice(0, 7), {id} = e;
    if (waiting(e)) { count(left, e.g - (normal ? e.vat || 0 : 0)); off.push(id); return; }
    if (e.own || e.hold || e.io === 'move') return;
    if (unsure(e)) { count(unseen, e.g); off.push(id); return; }
    const g = net(e, !normal);
    if (e.io === 'in') { if (e.cat === '지원금') { aidN++; lines.push({to: 'aid', g, m}); } else { salesN++; lines.push({to: 'sales', g, m}); } return; }
    if (e.io === 'tax') {
      // 간이과세자는 부가세를 나눠 적지 않고 받은 돈을 모두 수입으로 보는 대신, 낸 부가세가 비용이다(제33조 제1항 제9호). 낸 날이 아니라 그 부가세가 든 기간의 유형으로 본다. 가산세가 섞인 것은 비용이 아니다(같은 항 제3호와 제4호)
      const text = textOf(e); if ((e.prepaid || /부가/.test(text)) && !ODD_TAX.test(text) && vatDays(text, e.date).every(d => kindAt(b.kinds, d) === 'simple')) { costN++; lines.push({to: 'cell', cell: 'tax', g: e.g, m, id, once: true, tax: true}); }
      return;
    }
    // 급여 갈래의 줄이 0원이면 직원에게서 이미 뗀 돈만 나간 것이라 비용이 아니다
    if (e.part && !g) return;
    costN++;
    const cell = CELL_OF[e.cat] || 'etc', say = e.cat === '보험' ? textOf(e) : '', gear = gears.get(id), of = e.g < 0 && e.of ? gears.get(e.of.id) : null;
    // 급여 갈래가 더한 줄에는 가게 몫만 적혀 있다. 이름에 「국민연금」이 있어도 직원의 것이라 사장님의 소득공제가 아니다
    if (e.part === 'wage') { lines.push({to: 'cell', cell, g, m}); return; }
    if (say && PENSION.test(say)) { lines.push({to: 'pension', g, m}); off.push(id); }
    else if (say && !SOCIAL.test(say) && !SHOP_INS.test(say)) lines.push({to: 'ask', kind: 'ins', ...placeOf('ins', e, year), cell, name: e.name, date: e.date, g, m, id});
    else if (e.why === '이자') lines.push({to: 'ask', kind: 'loan', ...placeOf('loan', e, year), cell: 'interest', name: e.name, date: e.date, g, m, id});
    else if (e.cat === '접대') { treat.n++; if (treatless(e) && e.g > X.SLIP_MIN) { treat.bare += g; off.push(id); } else lines.push({to: 'treat', g, m}); }
    else if (gear) lines.push({to: 'gear', kind: 'gear', key: gear.key, also: gear.also, gear: id, cell, name: e.name, date: e.date, g, m, id});
    // 올해 산 것을 올해 물렸으면 그 장비의 값에서 빼고, 앞선 해에 산 것을 물렸으면 그때 나눠 넣기로 하신 것만 해마다의 몫에서 고친다
    else if (of) lines.push({to: of.date < year ? 'oldback' : 'gear', ...(of.date < year ? {} : {kind: 'gear'}), key: of.key, also: of.also, gear: of.id, cell, name: of.name, date: of.date, g, m, id, back: true});
    else lines.push({to: 'cell', cell, g, m});
    // 건물주를 여쭙는 것은 통장으로 보낸 월세다. 현금으로 내고 간이영수증을 받은 것은 송금명세서로 갈음하지 못하고, 계산서보다 더 보낸 돈(cut)은 이미 세금계산서를 끊는 건물주의 것이다
    if (bare(e) && e.g > X.SLIP_MIN) { if (e.cat === '월세' && !e.cut && (!e.part || e.raws.length)) lines.push({to: 'lease', kind: 'lease', ...placeOf('lease', e, year), name: e.name, date: e.date, g}); else if (e.cat === '월세' || !NO_SLIP.has(e.cat) || e.cat === '수수료' && PROS.test(textOf(e))) count(noSlip, g); }
  };
  // 장부에서 여쭌 거래는 답에 따라 그해의 세금이 달라진다. 지금 세지 않는 것도 적어 두어(out), 어떻게 답하셔도 벗어나지 않을 세금의 두 끝을 센다(booksOf의 side)
  for (const e of b.book.within({from: year + '-01-01', to: year + '-12-31'})) {
    const from = lines.length; put(e); if (!e.ask || e.io === 'tax') continue;
    if (lines.length === from && e.g > 0) lines.push({to: e.io === 'out' ? 'cell' : 'sales', cell: CELL_OF[e.cat] || 'etc', g: e.g - (kindAt(b.kinds, e.date) === 'normal' ? e.vat || 0 : 0), m: e.date.slice(0, 7), out: true, once: e.g > X.ONCE_MAX});
    for (const l of lines.slice(from)) l.asked = true;
  }
  /* 일반과세자가 받은 카드 매출 공제는 벌어들인 돈이다. 간이과세자는 내는 부가세가 줄어 비용이 그만큼 준 것이라 더하지 않는다(소득세 집행기준 24-51-11) */
  const halves = new Map([year + '-01-01', year + '-12-31'].map(d => periodOf(d, b.kinds)).filter(p => p.kind === 'normal' && p.from <= b.today).map(p => [p.key, p])), credit = sum([...halves.values()], p => V.taxOn(b, p).vat.credit);
  const v = {lines, left, unseen, noSlip, treat, off, salesN, costN, aidN, credit};
  had.set(year, v); return v;
}
/* 그해에 셀 거래가 있는가. 낸 세금만 있는 해는 장사한 해가 아니다 */
const tradedIn = (b, year) => { const {salesN, costN, aidN, left, unseen} = yearIn(b, year); return salesN + costN + aidN + left.n + unseen.n > 0; };

/* 한 해의 셈. picks: Map(물음의 열쇠 → 답). told: 사장님이 적어 주신 것 {held: 거래처가 떼고 보낸 세금, stock: 연말에 남은 상품, opening: 연초에 있던 상품, rest: 장사를 쉰 달}.
   side: 장부에서 여쭌 거래를 모두 세금이 적은 쪽(low)이나 많은 쪽(high)으로 답하셨다고 볼 때.
   mids: 지난해 세금으로 센 올해의 중간예납. 첫째가 지금 아는 금액이고, 뒤의 둘은 지난해의 물음에 어떻게 답하셨는지에 따라 갈릴 두 끝이다. 이름만으로 아는 중간예납이 없을 때 그 사이의 금액인 「국세」 줄 하나를 중간예납으로 넣고 그렇게 넣었다고 보인다(auto) */
function booksOf(b, year, picks = new Map(), {held = 0, stock = 0, opening = 0, rest = [], side = ''} = {}, mids = []) {
  const at = yearIn(b, year), months = monthsOf(b, year, rest), cost = Object.fromEntries(CELLS.map(([k]) => [k, 0])), by = new Map(), of = m => { let x = by.get(m); if (!x) by.set(m, x = {sales: 0, cost: 0, treat: 0, pension: 0}); return x; }, noSlip = {...at.noSlip}, rent = {n: 0, g: 0};
  const asks = new Map(), gear = new Map(), off = new Set(at.off), assets = new Set(), taxes = new Set(), {credit} = at, spend = (cell, g, m) => { cost[cell] += g; of(m).cost += g; }; let sales = 0, aid = 0, pension = 0, treat = 0, prepay = 0;
  const pres = at.lines.filter(l => l.to === 'pre'), sure = sum(pres, l => (!l.kind || answer(picks, l) === 'pre' ? l.g : 0)), hi = Math.max(0, ...mids), lo = Math.max(500000, Math.min(...mids)), far = l => Math.max(lo - l.g, l.g - hi, 0) / hi, auto = hi && sure < lo / 2 ? pres.filter(l => l.kind && !l.odd && !answer(picks, l) && far(l) <= .01).sort((x, y) => far(x) - far(y) || Math.abs(x.g - mids[0]) - Math.abs(y.g - mids[0]))[0] : null;
  for (const l of at.lines) {
    if (side && l.asked ? ['sales', 'aid'].includes(l.to) === (side === 'low') : l.out) continue;
    const v = l === auto ? 'pre' : l.key ? answer(picks, l) : '';
    if (l.kind) { let q = asks.get(l.key); if (!q) asks.set(l.key, q = {id: l.key, kind: l.kind, name: l.name, date: l.date, n: 0, g: 0, v, ...(l === auto ? {auto: true} : {}), ...(!v && picks.has(l.was) ? {was: picks.get(l.was)} : {})}); if (!l.back) q.n++; q.g += l.g; }
    if (l.to === 'sales') { sales += l.g; of(l.m).sales += l.g; }
    else if (l.to === 'aid') aid += l.g;
    else if (l.to === 'pension') { pension += l.g; of(l.m).pension += l.g; }
    else if (l.to === 'treat') { treat += l.g; of(l.m).treat += l.g; }
    else if (l.to === 'ask') { if (v === 'shop') spend(l.cell, l.g, l.m); else off.add(l.id); }
    else if (l.to === 'pre') { if (!l.kind || v === 'pre') prepay += l.g; }
    else if (l.to === 'lease') { const x = v === 'easy' ? rent : noSlip; x.n++; x.g += l.g; }
    // 큰 장비는 다음 달에 또 사지 않으니 달마다의 평균에는 세지 않는다
    else if (l.to === 'gear') { if (v === 'once') cost[l.cell] += l.g; else { assets.add(l.id); const x = gear.get(l.gear); if (x) x.g += l.g; else gear.set(l.gear, {id: l.gear, name: l.name, date: l.date, g: l.g}); } }
    else if (l.to === 'oldback') { if (v === 'spread') assets.add(l.id); else cost[l.cell] += l.g; }
    else if (l.once) { cost[l.cell] += l.g; if (l.tax) taxes.add(l.id); }
    else spend(l.cell, l.g, l.m);
  }
  for (const x of gear.values()) x.wear = X.wearOf(Math.max(0, x.g), x.date, year);
  // 앞선 해에 사서 나눠 넣고 있는 장비의 올해 몫. 물리신 것이 있으면 그해 말까지의 값으로 다시 센다. 그때 어떻게 신고하셨는지 모르면 넣지 않고, 올해 셈이 달라지는 것만 여쭙는다
  for (const x of gearsIn(b).values()) if (x.date.slice(0, 4) < year) {
    const last = step(year, -1), v = answer(picks, x), upTo = y => Math.max(0, x.g + sum(x.backs, r => (r.date.slice(0, 4) <= y ? r.g : 0))), wear = X.wornOf(upTo(year), x.date, year) - X.wornOf(upTo(last), x.date, last);
    if (wear || x.backs.some(r => r.date.startsWith(year))) asks.set(x.key, {id: x.key, kind: 'gear', name: x.name, date: x.date, n: 1, g: x.g, v, old: true, wear});
    if (wear && v === 'spread') gear.set(x.id, {id: x.id, name: x.name, date: x.date, g: upTo(year), old: true, wear});
  }
  for (const x of gear.values()) cost.wear += x.wear;

  // 팔고 남은 상품은 비용에서 빠진다: 연초에 있던 것 + 산 것 − 연말에 남은 것
  const goods = cost.goods, kept = Math.min(Math.max(0, goods + opening), stock); cost.goods = goods + opening - kept;

  /* 자료가 없는 달과 아직 남은 달, 달 가운데에서 자료가 끊긴 달은 다 찬 달들의 평균까지 채운다. 다 지난 달이 하나도 없으면 늘리지 않는다 */
  const {miss, left} = months, cut = months.part.map(x => x.m), whole = months.seen.filter(m => !cut.includes(m)), seen = whole.length ? whole : months.seen, gone = [...miss, ...left, ...(whole.length ? cut : [])], got = (m, k) => by.get(m)?.[k] || 0, spentIn = m => got(m, 'cost') + got(m, 'treat'), mean = f => (seen.length ? Math.max(0, sum(seen, f) / seen.length) : 0), fill = k => { const avg = mean(m => got(m, k)); return Math.round(sum(gone, m => Math.max(0, avg - got(m, k)))); };
  // 접대비도 쓴 돈이다. 둘을 더한 것이 평균에 모자란 만큼만 채우고, 그 가운데 접대비의 몫은 접대비의 평균까지다
  const both = mean(spentIn), treats = mean(m => got(m, 'treat')); let moreCost = 0, moreTreat = 0; for (const m of gone) { const lack = Math.max(0, both - spentIn(m)), t = Math.min(lack, Math.max(0, treats - got(m, 'treat'))); moreTreat += t; moreCost += lack - t; }
  const more = {sales: fill('sales'), cost: Math.round(moreCost), treat: Math.round(moreTreat), pension: fill('pension')}, other = aid + credit + held, bigger = sales > 0 ? Math.round(credit * more.sales / sales) : 0;
  // 접대비는 한 해 한도까지만 비용이다. 한 해로 늘려 볼 때는 늘린 접대비에 늘린 매출의 한도를 건다
  const cap = (g, s) => Math.max(0, g - X.treatCap(s, months.all.length || 12)), over = cap(treat, sales), overAll = cap(treat + more.treat, sales + more.sales); cost.treat = treat - over;
  const spent = Math.round(sum(CELLS, ([k]) => cost[k])), now = {sales, other, income: sales + other, cost: spent, pension}, full = {sales: sales + more.sales, other: other + bigger, income: sales + more.sales + other + bigger, cost: Math.round(spent - cost.treat + more.cost + treat + more.treat - overAll), pension: pension + more.pension};
  now.profit = now.income - now.cost; full.profit = full.income - full.cost;
  return {year, months, salesN: at.salesN, costN: at.costN, aid, credit, held, cost, goods, opening, kept, now, full, grown: more.sales + more.cost + more.treat > 0, left: at.left, unseen: at.unseen, noSlip, rent, treat: {...at.treat, g: treat, over: overAll}, gear: [...gear.values()], prepay, asks: [...asks.values()], asked: at.lines.some(l => l.asked), off, assets, taxes};
}
/* 지난해에 번 돈(총수입금액). 그해에 장사한 달의 자료가 끝까지 다 있을 때만 장부로 안다. 모르면 null */
function incomeIn(b, year, {rest = [], held = 0} = {}) {
  const {all, miss, part} = monthsOf(b, year, rest); if (!all.length || miss.length || part.length) return null;
  const at = yearIn(b, year); return sum(at.lines, l => (!l.out && (l.to === 'sales' || l.to === 'aid') ? l.g : 0)) + at.credit + held;
}
/* 그해에 산 상품과 재료 */
const goodsIn = (b, year) => sum(yearIn(b, year).lines, l => (!l.out && l.to === 'cell' && l.cell === 'goods' ? l.g : 0));
module.exports = {CELLS, CELL_OF, step, monthsOf, tradedIn, booksOf, incomeIn, goodsIn};
