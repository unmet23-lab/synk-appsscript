'use strict';
// 솔리오 종합소득세의 셈(2026-12-24): 세율, 소득공제, 세액공제, 세액감면과 최저한세, 개인지방소득세, 가산세, 장부 의무, 나눠 넣는 장비, 중간예납. 장부도 시계도 모르고 숫자만 받는다.
// 조문은 2026년 12월에 시행 중이거나 공포된 것을 원문으로 확인했다: 소득세법(법률 제22151호)과 시행령(제36878호), 지방세법(제21308호), 조세특례제한법(2026년 12월 22일 개정), 국세기본법과 시행령, 지방세기본법, 법인세법 시행규칙 별표 4와 5.
// 한 해에 번 돈을 다음 해 5월에 신고한다. year는 늘 돈을 번 해다.

/* 소득세 세율(제55조 제1항). [과세표준이 이 금액을 넘으면, 여기까지의 세금, 넘는 금액에 매기는 %]. 2026년에 번 돈과 2027년에 번 돈이 같다 */
const {keptOf, slowOn} = require('./solio-tax-vat.cjs');

const STEPS = Object.freeze([[0, 0, 6], [14000000, 840000, 15], [50000000, 6240000, 24], [88000000, 15360000, 35], [150000000, 37060000, 38], [300000000, 94060000, 40], [500000000, 174060000, 42], [1000000000, 384060000, 45]]);
const whole = n => Math.max(0, Math.floor(Number(n) || 0)), stepOf = base => STEPS.findLast(s => base > s[0]) || STEPS[0];
const taxOn = base => { const b = whole(base), [from, sum, pct] = stepOf(b); return sum + Math.floor((b - from) * pct / 100); };
/* 낼 세금도 돌려받을 세금도 10원 아래를 버린다 */
const ten = n => Math.trunc(n / 10) * 10 || 0;

/* ── 소득공제 ── */
const HEAD = 1500000;
/* 부양가족으로 넣을 수 있는 한 해 소득(제50조 제1항). 급여만 있으면 총급여로 본다 */
const kinLimit = year => (Number(year) >= 2027 ? {income: 3000000, salary: 7500000} : {income: 1000000, salary: 5000000});
/* 자녀세액공제를 받는 나이(제59조의2). 아동수당을 받는 나이가 오르는 만큼 해마다 한 살씩 오르고, 2017년에 태어난 아이는 열세 살이 되기 전까지 빠진다(법률 제21548호 부칙 제2조). 그래서 2026년에는 열 살부터다 */
const kidAge = year => (Number(year) < 2026 ? 8 : Math.min(13, Number(year) - 2016));
/* 그해에 낳거나 입양한 아이의 공제는 2026년까지다(법률 제22151호 부칙 제21조) */
const bornOn = year => Number(year) <= 2026;
/* 사람마다 빼는 금액(제50조, 제51조). 본인은 늘 넣는다. spouse: 배우자가 0 없음, 1 소득이 없거나 적음(뺀다), 2 소득이 있음. kin은 배우자를 뺀 부양가족, old와 disabled는 본인까지 센 수다.
   lone: parent는 배우자 없이 아이를 키우는 분, wife는 부녀자 공제다. 부녀자 공제는 배우자가 있거나 가족을 부양하는 세대주인 여성이 받고, 종합소득금액이 3천만 원을 넘으면 없다 */
function peopleCut(p, total) {
  const {spouse = 0, kin = 0, old = 0, disabled = 0, lone = ''} = p || {};
  return [['본인', HEAD], ['배우자', spouse === 1 ? HEAD : 0], ['부양가족', kin * HEAD], ['70세 이상', old * 1000000], ['장애인', disabled * 2000000], lone === 'parent' ? ['한부모', 1000000] : ['부녀자', lone === 'wife' && total <= 30000000 ? 500000 : 0]].filter(([, g]) => g > 0);
}
/* 노란우산(소기업소상공인 공제)에 넣은 돈을 빼 주는 한도(조세특례제한법 제86조의3). 사업소득금액에 따라 다르다 */
const yellowCap = biz => (biz <= 40000000 ? 6000000 : biz <= 60000000 ? 5000000 : biz <= 100000000 ? 4000000 : 2000000);

/* ── 세액공제 ── */
const PLAIN = 70000;
/* 자녀 수에 따른 공제와, 그해에 낳거나 입양한 아이의 공제(born: 1 첫째, 2 둘째, 3 셋째부터. 제59조의2) */
const kidsCredit = n => (n <= 0 ? 0 : n === 1 ? 250000 : 550000 + (n - 2) * 400000), bornCredit = n => [0, 300000, 500000, 700000][Math.min(3, whole(n))];
/* 연금저축과 IRP에 넣은 돈(제59조의3). 종합소득금액이 4,500만 원까지면 15%, 넘으면 12%다. 연금저축은 600만 원, 둘을 더해 900만 원까지다 */
const pensionCredit = (saving, irp, total) => Math.floor(Math.min(9000000, Math.min(6000000, whole(saving)) + whole(irp)) * (total <= 45000000 ? 15 : 12) / 100);
/* 2027년부터 청년이 IRP에 넣은 돈은 소득과 관계없이 15%다(법률 제22151호 제59조의3과 부칙 제10조). 몇 살까지가 청년인지 정할 대통령령이 아직 나오지 않아 12%로 세고, 달라질 수 있는 분께는 그렇게 셌다고 말한다 */
const youngIrp = (year, irp, total) => Number(year) >= 2027 && whole(irp) > 0 && total > 45000000;

/* ── 세액감면과 최저한세 ── */
/* 창업 감면(조세특례제한법 제6조)과 중소기업 특별세액감면(제7조)의 비율. 사장님이 확인하고 고르신 것만 쓴다. 한 해 한도는 특별세액감면(10, 20, 30%)이 1억 원인데 지난해보다 직원이 줄면 한 사람에 500만 원씩 작아지고(제7조 제1항 제3호), 창업 감면은 5억 원이다(제6조 제13항). fewer: 줄어든 직원 수 */
const OFFS = Object.freeze([0, 10, 20, 25, 30, 50, 60, 70, 75, 100]), SPECIAL = [10, 20, 30], offCap = (pct, fewer) => (SPECIAL.includes(pct) ? Math.max(0, 100000000 - 5000000 * whole(fewer)) : 500000000);
/* 줄어든 직원 수에 한도가 걸릴 만큼 큰 감면인가. 그런 가게에만 직원 수를 여쭙는다 */
const isTight = (pct, mine) => SPECIAL.includes(pct) && Math.floor(mine * pct / 100) > 50000000;
/* 감면과 노란우산을 받아도 받기 전 세금의 35%(3천만 원을 넘는 부분은 45%)까지는 낸다. 감면부터 줄이고, 그래도 모자라면 노란우산을 줄인다(제132조 제2항, 시행령 제126조 제5항). 전부 감면(100%)은 이 바닥이 없다.
   full: 노란우산을 빼기 전의 가게 몫 산출세액, mine: 뺀 뒤의 것. → spared: 덜어 주는 세금, lift: 노란우산만으로 바닥 아래로 내려가 다시 더하는 세금 */
function limitOf(pct, full, mine, fewer) {
  const off = OFFS.includes(pct) ? pct : 0; if (off === 100) return {spared: Math.min(mine, offCap(off)), lift: 0};
  const floor = Math.floor(Math.min(full, 30000000) * .35 + Math.max(0, full - 30000000) * .45);
  return {spared: Math.min(Math.floor(mine * off / 100), offCap(off, fewer), Math.max(0, mine - floor)), lift: Math.max(0, floor - mine)};
}

/* ── 가산세 ── */
/* 늦게라도 스스로 신고하셔서 덜고 남는 몫(solio-tax-vat.cjs의 keptOf). 지방소득세에는 일주일 안의 몫이 없다(지방세기본법 제57조 제2항 제2호) → [소득세, 지방소득세] */
const keepOf = late => [keptOf(late), keptOf(late, false)];
/* 장부를 쓰지 않은 가산세(소득세법 제81조의5: 산출세액의 20%)와 신고하지 않은 가산세(국세기본법 제47조의2, 지방세기본법 제53조: 낼 세금의 20%)가 겹치면 큰 쪽만 매기고, 같으면 뒤의 것이다(제47조의2 제6항, 지방세법 제99조 제1항).
   덜어 주는 것은 뒤의 것뿐인데, 덜기 전과 뒤 가운데 무엇으로 견주는지 정한 해석을 찾지 못했다(2026-12-25). 세금이 더 나오는 쪽인 덜고 난 금액으로 견준다 */
const heavier = (book, full, keep) => { const miss = Math.floor(full * keep / 100); return miss >= book ? {book: 0, miss} : {book, miss: 0}; };

/* ── 한 해의 세금 ── */
/* profit: 장부의 수입에서 비용을 뺀 금액(손해면 음수). loss: 지난해까지 장부로 신고한 손해 가운데 남은 것. pension: 사장님의 국민연금. yellow: 노란우산. people: 가족. kids, born, saving, irp: 세액공제.
   salary: 직장이 있으면 연말정산 영수증에 적힌 과세표준. 가족 공제와 세액공제는 연말정산에서 이미 받으신 것으로 보고, 가게 때문에 더 낼 세금만 센다. earned: 그 영수증의 근로소득금액. 감면과 장부 가산세는 산출세액을 소득금액의 몫대로 나눈 가게 몫에만 걸린다(소득세법 제59조의5, 제81조의5). 모르면 감면을 넣지 않는다.
   relief: 감면 비율(OFFS). fewer: 지난해보다 줄어든 직원 수. penalty: 증빙 없는 지출의 가산세. mid: 이미 냈거나 11월에 낼 중간예납. held: 떼인 소득세(a)와 지방소득세(b).
   guessed: 단순경비율처럼 장부 없이 신고하면 지난 손해를 빼지 않는다(제45조 제3항). bookless: 장부 없이 신고할 때 가산세가 붙는 가게인가.
   late: 기한이 지났으면 {days: 지난 날 수, months: 몇 달째인가, double: 복식부기로 신고할 가게인가, check: 성실신고확인을 받는 가게인가, income: 수입금액} */
function incomeTax({profit, loss = 0, pension = 0, yellow = 0, people = null, kids = 0, born = 0, saving = 0, irp = 0, relief = 0, fewer = 0, salary = null, earned = null, penalty = 0, mid = 0, held = {a: 0, b: 0}, guessed = false, bookless = false, late = null}) {
  const biz = whole(profit), used = guessed ? 0 : Math.min(biz, whole(loss)), total = biz - used, umbrella = Math.min(whole(yellow), yellowCap(biz), biz), job = salary !== null, pay = job ? whole(salary) : 0;
  const heads = job ? [] : peopleCut(people, total), cuts = [...heads, ['국민연금', whole(pension)], ['노란우산', umbrella]].filter(([, g]) => g > 0), cut = cuts.reduce((n, [, g]) => n + g, 0);
  const base = Math.max(0, total - cut), before = Math.max(0, total - cut + umbrella), all = base + pay, gross = taxOn(all) - taxOn(pay);
  // 산출세액 가운데 가게 몫. 근로소득금액을 모르면 연말정산의 과세표준으로 어림한다. 근로소득금액보다 작은 금액이라 가게 몫이 크게, 곧 세금이 더 나오는 쪽으로 잡힌다
  const share = job ? total / Math.max(1, total + (earned !== null ? whole(earned) : pay)) : 1, mine = Math.floor(taxOn(all) * share), lost = job && earned === null && relief > 0;
  const limit = limitOf(lost ? 0 : relief, Math.floor(taxOn(before + pay) * share), mine, fewer), made = gross + limit.lift, spared = Math.min(made, limit.spared);
  const credits = job ? [] : [['자녀', kidsCredit(whole(kids))], ['출산과 입양', bornCredit(born)], ['연금저축과 IRP', pensionCredit(saving, irp, total)], ['표준세액공제', PLAIN]].filter(([, g]) => g > 0);
  const off = Math.min(made - spared, credits.reduce((n, [, g]) => n + g, 0)), decided = made - spared - off;
  // 개인지방소득세는 구간이 같고 세율이 10분의 1이다(지방세법 제92조). 감면과 세액공제, 소득세법의 가산세도 10분의 1로 따라간다(지방세특례제한법 제167조의2, 지방세법 제99조)
  const local = Math.floor(decided / 10), heldA = whole(held.a), heldB = whole(held.b), oweA = Math.max(0, decided - whole(mid) - heldA), oweB = Math.max(0, local - heldB);
  /* 복식부기로 신고할 가게가 신고하지 않은 가산세는 낼 세금의 20%와 수입의 0.07% 가운데 큰 쪽이다(국세기본법 제47조의2 제2항 제1호) */
  const bare = whole(penalty), shopTax = mine + limit.lift, book = bookless ? Math.floor(shopTax / 5) : 0, miss = late ? Math.max(Math.floor(oweA / 5), late.double ? Math.floor(whole(late.income) * 7 / 10000) : 0) : 0, [keepA, keepB] = late ? keepOf(late) : [100, 100];
  const A = late ? heavier(book, miss, keepA) : {book, miss: 0}, B = late ? heavier(Math.floor(book / 10), Math.floor(oweB / 5), keepB) : {book: Math.floor(book / 10), miss: 0}, slow = late ? slowOn(oweA, late.days) : 0;
  /* 성실신고확인서를 기한까지 내지 않은 가산세(소득세법 제81조의2): 가게 몫 산출세액의 5%와 수입의 0.02% 가운데 큰 쪽. 산출세액이 없어도 붙고, 한 달 안에 내면 절반이다(국세기본법 제48조 제2항 제3호 나목) */
  const proof = late?.check ? Math.floor(Math.max(Math.floor(shopTax / 20), Math.floor(whole(late.income) * 2 / 10000)) / (late.months <= 1 ? 2 : 1)) : 0;
  const fines = [['증빙이 없는 지출의 가산세', bare], ['장부를 쓰지 않은 가산세', A.book], ['늦게 신고하는 가산세', A.miss], ['성실신고확인서를 늦게 내는 가산세', proof], ['늦게 내는 가산세', slow]].filter(([, g]) => g > 0), fine = bare + A.book + A.miss + proof + slow, localFine = Math.floor(bare / 10) + B.book + B.miss + Math.floor(proof / 10) + (late ? slowOn(oweB, late.days) : 0);
  const dueA = ten(decided + fine - whole(mid) - heldA), dueB = ten(local + localFine - heldB);
  // basis: 다음 11월의 중간예납이 기준으로 삼는 금액. 그해의 중간예납에 신고로 낸 세금을 더하고 돌려받은 세금을 뺀 것이라, 떼인 세금은 들지 않는다(제65조 제7항)
  return {profit: Math.floor(Number(profit) || 0), biz, used, total, cuts, cut, base, all, job, pay, pct: stepOf(all)[2], gross, lift: limit.lift, spared, credits, off, decided, fine, fines, local, localFine, mid: whole(mid), heldA, heldB, dueA, dueB, due: dueA + dueB, basis: Math.max(0, decided + fine - heldA), umbrella, cap: yellowCap(biz), lost, tight: !lost && isTight(relief, mine), rough: job && earned === null && book + limit.lift + proof > 0, slowed: A.miss + B.miss + proof + slow > 0};
}

/* ── 장부 의무와 신고 방법 ── */
/* 업종 묶음마다의 문턱. book: 지난해 수입이 이보다 적으면 간편장부(시행령 제208조 제5항), simple: 단순경비율(제143조 제4항), check: 그해 수입이 이만큼이면 성실신고확인(제133조 제1항).
   전문 자격으로 하는 일은 수입과 관계없이 복식부기이고 단순경비율을 쓰지 못한다(시행령 제208조 제5항 단서, 제143조 제7항). 약국도 그런 일인데 소매업이라 성실신고확인의 문턱은 15억 원이다.
   mid: 작가나 배우처럼 혼자 하는 예술과 체육, 보험 모집에는 11월의 중간예납이 없다(시행령 제123조 제4호, 시행규칙 제64조). 가게와 직원 없이 혼자 하는 일은 단순경비율의 문턱도 3,600만 원이다(제143조 제4항 제2호 나목).
   yellow: 부동산 임대로 번 돈에는 노란우산 공제가 없다(조세특례제한법 제86조의3 제1항) */
const TRADES = Object.freeze({
  sell: Object.freeze({name: '도매, 소매, 농림어업', book: 300000000, simple: 60000000, check: 1500000000}),
  make: Object.freeze({name: '음식점, 숙박, 제조, 건설, 운수, 출판과 영상, 정보통신', book: 150000000, simple: 36000000, check: 750000000}),
  help: Object.freeze({name: '전문 서비스, 디자인, 사진, 광고, 장비 대여, 교육, 보건, 예술, 미용과 수리', book: 75000000, simple: 24000000, check: 500000000}),
  solo: Object.freeze({name: '혼자 하는 예술, 체육, 보험 모집: 작가, 화가, 배우, 감독, 선수, 코치, 보험설계사', book: 75000000, simple: 36000000, check: 500000000, mid: false}),
  rent: Object.freeze({name: '부동산 임대', book: 75000000, simple: 24000000, check: 500000000, yellow: false}),
  pro: Object.freeze({name: '전문 자격으로 하는 일: 의사, 변호사, 세무사, 노무사, 건축사', book: 0, simple: 0, check: 500000000}),
  drug: Object.freeze({name: '약국', book: 0, simple: 0, check: 1500000000}),
});
const SMALL = 48000000;
/* income: 한 해로 늘려 본 그해 수입, sure: 그 가운데 장부로 확인된 것, past: 지난해 수입(모르면 null), fresh: 그해에 새로 연 가게. 업종을 모르면 어느 업종이어도 맞는 것만 말하고, 모르는 것은 null이다.
   small: 소규모사업자(무기장과 증빙 가산세가 없다. 시행령 제132조 제4항). books: 간편장부(easy)나 복식부기(double). simple: 단순경비율로 신고할 수 있는가.
   check: 성실신고확인을 받는 가게인가. 맞으면 기한이 한 달 늦어지므로, 어림한 매출이 아니라 확인된 매출만으로 정한다 */
function dutyOf({trade = '', income, sure = income, past = null, fresh = false}) {
  const t = TRADES[trade] || null, list = t ? [t] : Object.values(TRADES), every = f => { const l = list.map(f); return l.every(v => v === l[0]) ? l[0] : null; };
  return {small: fresh ? true : past === null ? null : past < SMALL, books: every(x => (!x.book ? 'double' : fresh ? 'easy' : past === null ? null : past < x.book ? 'easy' : 'double')),
    simple: every(x => (income >= x.book ? false : fresh ? true : past === null ? null : past < x.simple)), check: every(x => sure >= x.check) === true};
}

/* ── 나눠 넣는 장비 ── */
/* 차와 기계, 시설은 산 해에 다 비용이 되지 않는다. 신고하지 않으면 5년 정률법(상각률 0.451)이고 산 달부터 달로 센다(시행령 제62조, 제64조 제4항, 법인세법 시행규칙 별표 4와 5).
   남은 금액이 산 값의 5%까지 줄어드는 해에 나머지를 모두 넣는다(시행령 제71조). → 그 해의 몫 */
const WEAR = .451, ONCE_MAX = 1000000;
function wearOf(cost, date, year) {
  const from = Number(date.slice(0, 4)), y = Number(year); let left = cost;
  for (let at = from; at <= y && left > 0; at++) {
    let part = Math.floor(left * WEAR * (at === from ? 13 - Number(date.slice(5, 7)) : 12) / 12);
    if (left - part <= cost * .05) part = left;
    if (at === y) return part;
    left -= part;
  }
  return 0;
}
/* 산 해부터 그 해까지 넣은 몫을 모두 더한 것 */
const wornOf = (cost, date, year) => { let n = 0; for (let y = Number(date.slice(0, 4)); y <= Number(year); y++) n += wearOf(cost, date, String(y)); return n; };

/* ── 접대비 ── */
/* 한 해 한도(제35조 제3항): 중소기업 3,600만 원에 달 수의 몫, 수입 100억 원까지 0.3%를 더한다. 한 번에 3만 원을 넘으면 카드나 현금영수증, 계산서가 있어야 한다(제35조 제2항, 시행령 제83조 제2항) */
const treatCap = (sales, months = 12) => Math.floor(36000000 * months / 12 + Math.min(whole(sales), 10000000000) * .003), SLIP_MIN = 30000;
/* 받아야 할 증빙 없이 쓴 돈의 가산세(제81조의6) */
const bareFine = g => Math.floor(whole(g) * .02);

/* ── 중간예납 ── */
/* 11월에 기준 금액(basis)의 절반을 먼저 낸다(제65조). 1,000원 아래는 버리고, 50만 원이 안 되면 걷지 않는다(제86조). 지방소득세에는 없다 */
const prepayOf = basis => { const half = Math.floor(whole(basis) / 2000) * 1000; return half < 500000 ? 0 : half; };
/* 낼 세금이 1천만 원을 넘으면 두 달 안에 나눠 낸다(제77조, 시행령 제140조). → 5월에 꼭 낼 금액 */
const firstPart = a => (a <= 10000000 ? a : a <= 20000000 ? 10000000 : a - Math.floor(a / 2));

module.exports = {STEPS, taxOn, kinLimit, kidAge, bornOn, peopleCut, yellowCap, kidsCredit, bornCredit, pensionCredit, youngIrp, OFFS, incomeTax, TRADES, dutyOf, wearOf, wornOf, ONCE_MAX, treatCap, SLIP_MIN, bareFine, prepayOf, firstPart};
