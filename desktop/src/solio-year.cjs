'use strict';
// 솔리오 장부의 한 해 세금과 통장 앞일(2026-12-24). 장부에 붙는 갈래의 꼴은 solio-tax-part.cjs, 낼 것의 셈은 solio-year-dues.cjs(그 가운데 뗀 세금의 몫은 solio-year-hold.cjs), 통장의 셈은 solio-year-cash.cjs(그 가운데 직원 급여는 solio-year-crew.cjs)다. 화면은 renderer/solio-year.mjs가 짓는다.
// 낸 것은 통장에서 찾고, 통장에 없는 것만 적어 주신 것을 쓴다. 신고하고 돈을 보내는 일은 사람이 한다.
// 다른 갈래가 낸 값을 모아 보는 갈래라 접점의 PARTS에서 맨 뒤에 선다.
//
// 이 갈래가 적는 것
//   paid  손으로 적으신 「냈어요」. 열쇠는 낼 것의 key(pre-2027-04). {date, g, guess: 금액을 적지 않으셔서 그때의 예상을 적었다}. 두 번에 나눠 내는 세금의 첫 번째만 내신 것은 {first: true, date, at}이고, 그 뒤에 다 냈다고 하시면 그것을 had에 남긴다. 뗀 세금(hold-2026-12, hold-2026H2)에는 적으신 날(at), 그때의 몫(by), 이 세금이었다고 하신 통장 줄(ids), 그 줄이 모자라 나간 만큼만 적었는지(rest), 고쳐 신고하시기 전에 적으신 것(past)도 적는다(solio-year-hold.cjs의 mark)
//   note  고지서. 열쇠는 낼 것의 key. {g: 적힌 금액, none: 오지 않았다, not: 이 세금이 아니라고 하신 통장 줄}
//   add   더하신 나갈 돈. {name, g, date, every: 달마다}
//   stop  이제 안 나간다고 하신 것. 열쇠는 통장에서 찾은 것의 key. {place, day, g: 그때 금액, date: 그때 자료의 마지막 날}
//   설정  half: 뗀 세금을 언제부터 반기마다 내시는가 [{from: '2026-01', on: true}, …](solio-year-dues.cjs의 halved). seen: 보셨다고 하신 모자람 {date, g}
const {randomUUID} = require('node:crypto');
const {gap, shift, monthShift, nextOpen, periodOf, index, sum} = require('./solio-tax-days.cjs');
const {taxOn, factsOf} = require('./solio-tax-view.cjs');
const {gapsIn} = require('./solio-tax-reach.cjs');
const {wage: wageOf, live} = require('./solio-tax-vat.cjs');
const {told, taxLine, taxTold, ODD_TAX, billLine, isCard, isBack, LOAN, INTEREST} = require('./solio-tax-words.cjs');
const {text, may, KEY, WON, DAY, BOOL} = require('./solio-tax-takes.cjs');
const {reckonOf, halfOf, notice, filled, wordOf} = require('./solio-year-dues.cjs');
const {allOf} = require('./solio-year-hold.cjs');
const {LEVY, onceOf, alike, sameAdd, cashOf} = require('./solio-year-cash.cjs');
const {paydayOf} = require('./solio-wage-calc.cjs');

/* ── 다른 갈래와 매출 관리에서 읽는 값 ── 그쪽의 꼴이 바뀌면 여기만 고친다. 아직 없는 것은 모르는 것으로 둔다 */
/* 종합소득세(income의 snap). 법인이거나 거래가 없으면 null이다
     years: 해마다 번 돈의 세금 {2026: {due: 다음 해 5월에 낼 소득세, local: 지방소득세, all: 다음 해 중간예납의 기준, mid: 거기서 이미 뺀 그해의 중간예납, careful: 기한이 6월인가, filed: 신고했다고 적으셨는가, guess: 그 금액은 예상이다}}. 떼인 세금도 뺀 것이라, 돌려받을 것이면 음수다
     mids: 지난해와 올해의 중간예납 {2026: {g: 낼 금액, sure: 신고하신 금액으로 센 것이다, paid: 낸 금액, done: 냈거나 낼 것이 없었다고 적으셨다, guess: 냈다고만 하셔서 낸 금액은 예상이다}}. last: 신고했다고 적으신 지난해 {year, on}. year: 그쪽이 지금 보는 해
     pres: 11월에 낸 「국세」가 그해의 중간예납이었는지 여쭌 것 {v: 고르신 답, date, g}
   whole(해): 그해의 자료가 다 있는가. 빠진 달이 있거나 아직 끝나지 않은 해의 세금이 0원이면, 걷지 않는 것이 아니라 모르는 것이다. → solio-year-dues.cjs의 income */
function readIncome(v, today, whole) {
  if (!v) return null;
  const now = Number(today.slice(0, 4)), up = n => Math.max(0, n || 0), lines = (v.pres || []).map(({date, g, v: said}) => ({date, g, v: said || ''}));
  return {
    lines,
    mid(y) {
      const m = v.mids?.[y], was = v.years?.[y - 1]; if (!m && !was || y < now && v.year !== String(y)) return null;
      // 내년 11월의 것은 올해의 세금으로 센다
      const g = m ? m.g : notice(was.all, .5, `${y}-11-30`), sure = m?.sure === true, holes = !sure && !whole(y - 1);
      return {g: g || !holes && y <= now ? g : null, sure, holes, paid: m?.done ? up(m.paid) : null, guess: m?.guess === true};
    },
    may(y) {
      const r = v.years?.[y], m = v.mids?.[y]; if (!r) return null;
      const date = `${y + 1}-${r.careful ? '06-30' : '05-31'}`, timely = r.timely ? {timely: {g: up(r.timely.due), local: up(r.timely.local)}} : {};
      // 그 갈래가 신고하셨는지 모른 채 다음 해로 넘어갔고 그해의 자료도 빠져 있으면, 이 장부를 쓰시기 전의 일일 수 있어 낼 금액을 모르는 것으로 둔다. 제때의 금액은 통장에서 그때 내신 돈을 알아보고, 나눠 내신 첫 번째로 보이면 나머지를 세는 데만 쓴다(solio-year-dues.cjs의 pay)
      if (!r.filed && y < now && v.year !== String(y) && !whole(y)) return {date, g: null, local: null, ...timely, back: false, told: ''};
      const less = up(r.mid), ask = v.year === String(y) && lines.some(q => !q.v);
      return {date, g: up(r.due), local: up(r.local), ...timely, back: r.due < 0, told: !r.filed ? '' : v.last?.year === String(y) ? v.last.on : `${y + 1}-05-31`, guess: r.guess === true, less, ahead: less > 0 && !m?.done, rough: m?.guess === true, ask, lost: !less && m?.g > 0 && !m.done};
    },
  };
}
/* 급여(wage의 snap). 뗀 세금과 4대보험료는 다음 달 10일에 낸다.
     withheld: 뗀 세금 [{month: 보낸 달, work: 일한 달, code: 신고서의 칸, n, pay, a, b, wait, late, before}]. taxed: 예전에 급여의 줄에서 냈다고 적으신 것 {달: {a, b, at}}. taxes: 신고할 달마다 알릴 것 [{month, yearly, quits}]
     months: [{month, n: 받은 사람 수, ins: 그달에 일한 몫의 4대보험료, done: {ins}}]. papers: 지급명세서와 일당의 근로내용 확인신고서(work) [{from, to, daily, work, due, done, before}]
   솔리오에 직원을 적으시기 전에 기한이 지난 것(before)은 낸 것을 본 적이 없으니 세우지 않는다. 적어 내신 급여를 모두 거두신 서류(gone)는 새로 낼 것이 아니라 고쳐 내실 것이라, 그렇게 말하는 급여의 줄에 맡긴다. 그 갈래는 직원이 없어도 값을 준다. 값이 없으면 멈춘 것이라(lost) 모르는 것으로 둔다 */
function readWage(v) {
  const months = v?.months || [], rows = index((v?.withheld || []).filter(t => !t.before), t => t.month), said = v?.taxed || {}, levies = index(v?.insured || [], t => t.month), one = (l, month) => (l || []).find(t => t.month === month) || {};
  const held = [...new Set([...rows.keys(), ...Object.keys(said)])].sort().map(month => {
    const l = rows.get(month) || [], {yearly, quits} = one(v.taxes, month);
    return {who: 'crew', month, n: l.length && (one(months, month).n || sum(l, r => r.n)), pay: sum(l, r => r.pay), a: sum(l, r => r.a), b: sum(l, r => r.b), rows: l.map(({code, work, n, pay, a, b, wait, late}) => ({code, work, n, pay, a, b, ...(wait ? {wait: true} : {}), ...(late ? {late: true} : {})})), ...(said[month] ? {said: said[month]} : {}), ...(yearly ? {yearly: true} : {}), ...(quits ? {quits: true} : {})};
  });
  const ins = months.flatMap(({month, ins: g, done = {}}) => { const levy = levies.get(month)?.[0]; return g > 0 && !levy?.before ? [{month, g, done: done.ins ? levy?.paid?.at || true : false}] : []; });
  return {held, ins, papers: (v?.papers || []).filter(p => !p.gone).map(({from, to, daily, work, due, done, before}) => ({from, to, daily: daily === true, done: done === true, before: before === true, ...(work ? {work: true, due} : {})})), ...(v ? {} : {lost: true})};
}
/* 앞으로의 급여와 지난 급여(wage의 snap). ahead: 앞으로 석 달 안에 보낼 급여와 월급날이 지났는데 보냈다고 적지 않으신 급여 [{who, name, month, day, g: 떼고 보낼 돈}]. slips: 보냈다고 적으신 급여 [{id: 직원.달, name, month, sent, send, daily, bank: 통장에서 보았다}]. skips: 주지 않으셨다고 적으신 달 [{id}]. pays: 적지 않으신 첫 달 [{who, name, month, day, slip, saw: 통장에서 본 줄 {g, n}, left: 월급날이 왔는데 적지 않으신 달이 그 뒤로 몇 달 더 있는가}]. staff: 직원 [{id, name, kind, payday, lag: 다음 달에 드린다, start: 들어오신 날, end: 그만두신 날}]. 그만두신 분도 있다. ahead를 주지 않는 옛 판이면 급여도 통장에서 찾은 대로 센다. → solio-year-crew.cjs의 crewOf
   seen: 적지 않으셨지만 급여 갈래가 통장에서 본 달. 적지 않으신 달(pays의 첫 달과 left) 가운데 ahead에 없는 것이다. 어느 줄이었는지는 주지 않으므로, 첫 달이 아니면 금액도 그해의 가까운 달을 본으로 어림한다. 월급날은 그 갈래의 셈(paydayOf)이다. 월급날 뒤에 들어오신 분은 첫 달의 것만 한 달 밀린다. 들어오신 달은 일한 날만큼이라 본이 되지 않는다 */
function readCrew(v) {
  if (!Array.isArray(v?.ahead)) return undefined;
  const staff = (v.staff || []).filter(p => p.kind !== 'day'), of = new Map(staff.map(p => [p.id, p])), slips = v.slips || [], pays = v.pays || [], whose = id => id.replace(/\.\d{4}-\d{2}$/, ''), wavy = who => of.get(who)?.kind === 'hour';
  const due = new Set(v.ahead.map(a => `${a.who}.${a.month}`)), told = new Set([...slips, ...(v.skips || [])].map(s => s.id)), far = (a, b) => Math.abs(gap(a + '-01', b + '-01')) + (a.slice(0, 4) === b.slice(0, 4) ? 0 : 400);
  const sums = index([...v.ahead, ...pays.filter(p => p.slip?.send > 0).map(p => ({who: p.who, month: p.month, g: p.slip.send})), ...slips.map(s => ({who: whose(s.id), month: s.month, g: s.send}))].filter(x => x.month !== of.get(x.who)?.start?.slice(0, 7)), x => x.who), like = (who, month) => (sums.get(who) || []).reduce((a, b) => (!a || far(b.month, month) < far(a.month, month) ? b : a), null)?.g || 0;
  const seen = pays.filter(p => of.has(p.who) && p.month).flatMap(p => {
    const out = [], first = p.slip?.send > 0 ? (p.saw && !p.saw.n ? p.saw.g : p.slip.send) : 0;
    for (let k = 0, n = (p.left || 0) + 1; n && k < 60; k++) {
      const month = monthShift(p.month, k), id = `${p.who}.${month}`; if (told.has(id)) continue; n--; if (due.has(id)) continue;
      const g = k ? like(p.who, month) : first; if (g > 0) out.push({who: p.who, name: p.name, day: k ? paydayOf(of.get(p.who), month) : p.day, g, wavy: wavy(p.who)});
    }
    return out;
  });
  return {names: [...new Set(staff.map(p => p.name))], seen, ahead: v.ahead.filter(a => a.g > 0).map(({who, name, day, g}) => ({who, name, day, g, on: of.get(who)?.payday || 0, start: of.get(who)?.start || '', wavy: wavy(who)})),
    sent: slips.filter(s => s.send > 0).map(s => ({who: whose(s.id), name: s.name, day: s.sent, g: s.send, bank: s.bank === true, daily: s.daily === true, wavy: wavy(whose(s.id))}))};
}
/* 못 받은 세금계산서(bill의 snap). 매출 관리에도 적어 두신 것은 그 갈래가 상대와 금액을 보고 하나에 하나씩 이미 뺐다. 여기서 또 견주면 같은 곳의 같은 금액이 두 장일 때 남은 한 장까지 사라진다. 받기로 한 날을 모르면 due가 빈 글이다 */
const readBill = v => (v?.unpaid || []).map(({name, g, due}) => ({name, g, due: due || ''}));
/* 매출 관리에 적어 두신 받을 돈과 나갈 돈(solio-tax-money.cjs). 예정 지출에는 이름 대신 적으신 일정번호가 온다. 읽을 수 있는 말이 아니면 「예정 지출」이라고 한다 */
const readMoney = v => ({owed: v?.owed || [], fixed: v?.fixed || [], plans: (v?.plans || []).map(p => ({...p, name: /[가-힣]{2}/.test(p.name) ? p.name.replace(/[-_]+/g, ' ').trim() : '예정 지출'}))});

/* ── 통장 줄 ── */
const PAYROLL = /급여|월급|알바|상여/, STEADY = /^wage:s\w+\.\d{4}-\d{2}$/;
/* 통장의 줄마다 그 돈이 무엇인지 적는다(cashOf의 rows). 장부가 이미 가린 것을 그대로 쓴다. 갈래가 더한 줄은 통장에 있는 것이 아니라 보지 않는다. 급여 갈래가 적은 돈과 맞은 줄은 그렇다고 적는다. 달마다의 급여는 거래의 id가 직원과 달이라(wage:s….2026-12) 누구의 것인지도 적는다 */
function rowsOf(b) {
  const of = new Map(); for (const e of b.entries) for (const r of e.raws) if (r.kind === 'bank' && !of.has(r.id)) of.set(r.id, e);
  return b.data.read.filter(r => r.kind === 'bank').map(r => {
    const e = of.get(r.id), word = told(r), out = r.dir === 'out', levy = out && LEVY.test(word), bill = out && (e?.cat === '카드값' || billLine(r));
    const what = taxLine(r) ? (!out ? 'else' : /원천/.test(word) ? 'hold' : 'tax') : levy ? 'ins' : e?.why === '내 계좌끼리' && e.raws.filter(x => x.kind === 'bank').length > 1 ? 'move'
      : out ? 'out' : isBack(r) ? 'back' : isCard(r) ? 'card' : !e || e.io === 'in' && !e.own && e.cat !== '지원금' ? 'sale' : 'else';
    return {id: r.id, date: r.date, time: r.time || '', line: r.line, file: r.file, dir: r.dir, g: r.g, left: r.left ?? null, acct: r.acct || '', name: r.name, memo: r.memo || '', doubt: !!r.doubt, what, prepaid: e?.prepaid === true, ask: e?.ask === 'tax' && !!e.open, ...(e?.part === 'wage' ? {kept: true, steady: STEADY.test(e.id), who: STEADY.test(e.id) ? e.id.slice(5, -8) : ''} : {}),
      cat: bill ? '카드값' : levy ? '보험' : out && INTEREST.test(word) ? '이자' : LOAN.test(word) ? '대출' : PAYROLL.test(word) ? '급여' : e?.cat || ''};
  });
}

/* ── 장부에서 세는 것 ── */
/* 받은 파일에서 왔거나 손으로 적으신 거래인가. 갈래가 더한 줄만으로 선 거래는 그달의 자료가 왔다는 뜻이 아니다 */
const real = e => !!e.mine || e.raws.some(r => !r.part);
/* 프리랜서에게 보낸 달마다 뗀 세금(solio-year-hold.cjs의 part). 예전에 장부의 줄에서 냈다고 적으신 것(prefs.taxed)도 함께 준다 */
function paysOf({pays, prefs}) {
  const sent = index(pays.filter(x => x.state === 'sent'), x => x.date.slice(0, 7)), said = prefs.taxed || {};
  return [...new Set([...sent.keys(), ...Object.keys(said)])].sort().map(month => {
    const l = sent.get(month) || [], w = l.map(x => wageOf(x.pay, x.date, x.keep)), names = [...new Set(l.map(x => x.name.replace(/\s/g, '')))];
    return {who: 'free', month, n: names.length, names, pay: sum(l, x => x.pay), a: sum(w, x => x.a), b: sum(w, x => x.b), ...(said[month] ? {said: said[month]} : {})};
  });
}
/* 면세사업자가 사업장 현황신고에 옮겨 적을 금액: 면세로 지낸 기간(p)에 판 돈을 받은 방법마다, 산 돈을 받은 증빙마다 더한다(소득세법 시행령 제141조 제2항). 두 번 적힌 매출이라고 하신 것과 개인 돈은 장부처럼 뺀다 */
const PAID_BY = [['card', '신용카드로 받은 돈'], ['cash', '현금영수증을 끊은 돈'], ['io', '계산서를 끊은 돈']];
function shopForm(b, {from, to}) {
  const sold = new Map(), bought = new Map(), put = (m, k, g) => m.set(k, (m.get(k) || 0) + g);
  for (const e of live(b.book.within({from, to}))) {
    const kinds = e.raws.map(r => r.kind), free = e.raws.some(r => r.kind === 'ii' && r.free);
    if (e.io === 'in' && e.cat !== '지원금') put(sold, PAID_BY.find(([k]) => kinds.includes(k))?.[1] || (e.wait ? PAID_BY[0][1] : '그 밖에 받은 돈'), e.g);
    if (e.io === 'out' && kinds.includes('ii')) put(bought, free ? '계산서로 산 돈' : '세금계산서로 산 돈', e.g);
    else if (e.io === 'out' && (kinds.includes('biz') || kinds.includes('cash'))) put(bought, '카드와 현금영수증으로 산 돈', e.g);
  }
  return {year: from.slice(0, 4), from, to, sold: [...PAID_BY.map(([, k]) => k), '그 밖에 받은 돈'].filter(k => sold.get(k)).map(k => [k, sold.get(k)]), all: sum([...sold.values()], g => g), bought: ['계산서로 산 돈', '세금계산서로 산 돈', '카드와 현금영수증으로 산 돈'].filter(k => bought.get(k)).map(k => [k, bought.get(k)])};
}

/* 장부가 그대로면 다시 세지 않는다 */
const SEEN = new WeakMap(), weigh = b => { let v = SEEN.get(b); if (!v) SEEN.set(b, v = weighed(b)); return v; };
function weighed(b) {
  const {today, things: T, set, shop, data} = b, born = shop.born || '', by = (l = []) => Object.fromEntries(l.map(x => [x.id, x])), had = new Map(), days = b.entries.filter(e => real(e) && e.date <= today).map(e => e.date), last = days.at(-1) || '', months = new Set(days.map(d => d.slice(0, 7)));
  /* 장부가 센 부가세와 상반기에 쓴 카드 매출 공제(used), 그 기간에 자료가 온 첫날과 마지막 날, 자료가 있는 날의 수(on). 앞 달의 자료도 있으면 그 기간의 첫날부터 자료가 있는 것이다. 거래가 없으면 null */
  const vat = p => {
    const k = p.key + (p.part ? ':part' : ''); if (had.has(k)) return had.get(k);
    const on = [...new Set(b.book.within(p).filter(x => real(x) && x.date <= today).map(x => x.date))], {vat: v, terms} = on.length ? taxOn(b, p) : {}, got = on.length ? {...v, used: terms.used, first: months.has(monthShift(p.from.slice(0, 7), -1)) ? p.from : on[0], last: on.at(-1), on: on.length} : null;
    had.set(k, got); return got;
  };
  /* 자료가 하나도 없는 달. 아직 채우는 기간이면 마지막 자료의 달까지만 본다 */
  const miss = p => { const out = [], to = p.to < today ? p.to.slice(0, 7) : last.slice(0, 7); for (let m = [p.from.slice(0, 7), born.length === 7 ? born : ''].sort().at(-1); m <= to; m = monthShift(m, 1)) if (!months.has(m)) out.push(m); return out; };
  /* 다 지난 기간의 장부에서 빠진 것(solio-tax-reach.cjs의 gapsIn). 「오늘」의 부가세 줄과 같은 눈으로 본다 */
  const facts = factsOf(data.read), gaps = p => gapsIn(b, p, facts.months);
  /* 그해 상반기에 세금계산서를 발급했는가. 접점의 billed와 같은 조건이고, 그쪽은 올해 것만 준다(solio-tax-desktop.cjs) */
  const billed = yy => b.book.within({from: `${yy}-01-01`, to: `${yy}-06-30`}).some(e => e.io === 'in' && !e.own && e.g > 0 && e.raws.some(r => r.kind === 'io' && !r.free));
  /* 그해의 자료가 다 있는가. 올해면 연말까지 한 달 반이 남지 않은 때까지는 있어야 한다. 몇 달 치의 세금으로 한 해가 얼마인지 말할 수 없다 */
  const whole = yy => { const p = {from: `${yy}-01-01`, to: `${yy}-12-31`}; return gap(last, p.to) <= 45 && b.book.within(p).some(e => real(e) && ['in', 'out'].includes(e.io)) && !miss(p).length; };
  const rows = onceOf(rowsOf(b)), wage = readWage(b.parts.wage), money = readMoney(b.money), bill = readBill(b.parts.bill), seen = rows.map(r => r.date).sort(), bank = seen.length ? {from: seen[0], to: seen.at(-1)} : null, payer = rows.some(r => ['tax', 'hold'].includes(r.what));
  // held: 뗀 세금으로 나간 통장 줄. 「국세」라고만 적힌 것은 낼 것과 맞춘 뒤에야 안다
  const {dues, held} = reckonOf({today, kinds: b.kinds, corp: shop.corp === true, born, billed, half: set.half, vat, miss, cut: p => gaps(p)?.sure === true, pays: paysOf(data), wage, income: readIncome(b.parts.income, today, whole), note: by(T.note), paid: by(T.paid), filed: data.prefs.filed || {}, bank, payer,
    seen: rows.filter(r => ['tax', 'hold', 'ins'].includes(r.what)).map(r => ({id: r.id, date: r.date, g: r.g, word: told(r), prepaid: r.prepaid, ask: r.ask, ins: r.what === 'ins'}))});
  const cash = cashOf({today, rows: rows.map(r => (held.has(r.id) ? {...r, what: 'hold'} : r)), dues, owed: [...bill, ...money.owed], fixed: money.fixed, plans: money.plans, adds: T.add || [], stops: T.stop || [], half: set.half, crew: readCrew(b.parts.wage),
    cards: data.read.filter(r => r.kind === 'biz' && r.date > shift(today, -100)).map(r => ({name: r.name, g: r.g, date: r.date}))});
  return {dues, cash, last, miss, gaps, payer, bank};
}
/* 보셨다고 하신 모자람과 같은 것인가. 금액이 많이 커졌거나 일주일 넘게 당겨졌으면 다시 알려 드린다. 보신 날이 이미 지났으면 그 무렵의 것만 같은 일이고, 그보다 뒤에 새로 모자라는 것은 다른 일이다 */
const sameShort = (now, was, limit, today) => { if (!now || !was || now.g > Math.max(was.g * 1.3, was.g + limit)) return false; const n = gap(was.date, now.date); return n >= -7 && n <= (was.date < today ? 7 : 21); };

/* ── 장부에 더하는 줄 ── */
/* 손으로 「냈어요」라고 적으신 부가세 예정고지와, 간이과세자가 7월에 낸 상반기 부가세를 통장 줄처럼 준다. 그래야 장부가 다음 부가세에서 뺀다(solio-tax-bank.cjs의 taxPaid). 두 번 빼지 않게, 장부가 통장에서 보고 이미 뺀 만큼은 주지 않는다. 적으신 금액이 거기서 다 찼으면 줄도 없다.
   장부가 이 부가세였는지 여쭙는 줄(「국세」라고만 적힌 것과, 열흘이 되기 전에 낸 부가세)은 금액이 같을 때만 같은 돈으로 본다. 원천세처럼 다른 세금이거나 「국세 체납」처럼 밀린 것, 다른 때의 부가세라고 적힌 줄은 장부가 여쭙지 않고, 금액이 같아도 다른 돈이다.
   늦게 내셨거나 날을 모르면 기한에 내신 것으로 둔다. 미리 내는 달을 벗어나면 장부가 다른 세금으로 본다 */
const overdue = word => /확정/.test(word) || ODD_TAX.test(word);
function lines(things, raws) {
  return (things.paid || []).flatMap(v => {
    const [, y, m] = /^pre-(\d{4})-(04|07|10)$/.exec(v.id) || []; if (!y || !v.g) return [];
    const open = `${y}-${m}-01`, day = nextOpen(`${y}-${m}-25`), simple = m === '07', to = simple ? `${y}-07-31` : `${monthShift(`${y}-${m}`, 1)}-05`, term = m === '04' ? '1' : '2';
    const mine = raws.filter(r => r.kind === 'bank' && r.dir === 'out' && r.date >= open && r.date <= to && taxLine(r)).map(r => ({g: r.g, date: r.date, word: told(r)}));
    const own = ({word}) => { const {years, half} = taxTold(word); return /부가/.test(word) && !overdue(word) && !/전년|작년|지난\s*해|전기|직전/.test(word) && years.every(x => x === y) && (simple || [term, ''].includes(half)); };
    const asked = r => (own(r) ? !simple && r.date < `${y}-${m}-10` && !/예정|고지/.test(r.word) : wordOf(r.word) === 'state' && !/소득세/.test(r.word) && !overdue(r.word));
    const saw = sum(mine.filter(r => own(r) && !asked(r)), r => r.g), g = v.g - saw;
    if (filled(v.g, saw, !v.guess) || mine.some(r => asked(r) && r.g === g)) return [];
    return [{id: v.id, kind: 'bank', date: v.date >= open && v.date <= day ? v.date : day, name: '국세 부가세 예정고지', g, vat: 0, dir: 'out', acct: '', left: null, memo: ''}];
  });
}

/* ── 동작 ── */
const takes = {
  paid: {key: KEY, g: may(WON), also: may(KEY)}, split: {key: KEY, also: may(KEY)}, unpay: {key: KEY}, note: {key: KEY, g: WON}, none: {key: KEY, on: BOOL}, not: {key: KEY},
  add: {id: may(KEY), name: text(40), g: WON, date: DAY, every: BOOL}, drop: {id: KEY}, stop: {key: KEY}, back: {key: KEY}, half: {on: BOOL}, seen: {date: DAY, g: WON},
};
/* 고지서를 받아 내는 것 */
const BILLED = ['pre', 'corpvat', 'mid'];
function acts(kit) {
  const {bad} = kit, gone = () => bad('그 사이에 바뀌었습니다. 다시 열어 주세요.'), see = a => weigh(kit.book(a)), thing = (a, kind, id) => (kit.book(a).things[kind] || []).find(x => x.id === id);
  const dueOf = (a, key) => see(a).dues.find(v => v.key === key) || (() => { throw gone(); })();
  /* 종합소득세 갈래가 서 있으면 11월의 중간예납은 거기에만 적는다. 여기에도 적으면 5월에 낼 금액과 말이 갈린다 */
  const theirs = v => { if (v.type === 'mid' && v.lock) throw bad('11월에 낸 중간예납은 「종합소득세」에 적어 주세요.'); return v; };
  /* 고지서에 적은 것을 고친다. 남은 것이 없으면 지운다 */
  const jot = (a, key, more) => { const {id, ...was} = thing(a, 'note', key) || {}, v = Object.fromEntries(Object.entries({...was, ...more}).filter(([, x]) => x !== undefined && x !== false && !(Array.isArray(x) && !x.length))); return kit.put(a, 'note', key, Object.keys(v).length ? v : undefined); };
  /* 뗀 세금을 냈다고 적는다. g는 화면에서 보신 금액이고, 지금도 그대로일 때만이다. 그 사이에 보낸 급여의 세금까지 낸 것으로 치지 않는다. 다음에 금액이 달라지면 고쳐 신고하실 수 있게 그때의 몫을 함께 적고, 고쳐 신고하신 것이면 앞서 적으신 것도 남긴다.
     기한이 지난 것은 기한에 내신 것으로 두고, 고친 것과 통장에서 일부만 나간 것의 나머지는 오늘 내신 것으로 둔다. 통장의 줄이 이 세금이었는지 여쭙던 것이면(ask) 그날이고, 그 줄이 모자라면 나간 만큼만 적어 나머지를 낼 돈으로 남긴다 */
  const TOLD = '이미 냈다고 적혀 있습니다.', markOf = ({date, at, by, ids, rest}) => ({date, at, by, ...(ids ? {ids} : {}), ...(rest ? {rest: true} : {})}), held = (a, v, g) => {
    const all = allOf(v.by), was = thing(a, 'paid', v.key), past = was?.by ? [...(was.past || []), markOf(was)] : [], {state} = v.hold || {}, {ask} = v, by = ask?.by || v.by, date = ask?.date || (state === 'new' && v.late && !v.part && !was?.rest ? v.date : kit.today());
    if (v.done) throw bad(TOLD); if (g !== undefined && g !== all) throw bad('뗀 세금이 그 사이 달라졌습니다. 금액을 다시 보고 눌러 주세요.');
    return {name: v.name, file: !all, ...(ask || state === 'new' ? {} : {fixed: true}), ...(ask?.rest ? {got: ask.g, rest: ask.rest} : {}), undo: kit.put(a, 'paid', v.key, {...markOf({date, at: kit.today(), by, ids: ask && [...(v.ids || []), ...ask.ids], rest: ask?.rest}), g: allOf(by), ...(past.length ? {past} : {})})};
  };
  /* 한 번에 적으실 것들. 종합소득세(key)와 그해의 지방소득세(also)는 같은 날까지 내시므로 「오늘」의 한 줄에서 함께 적으신다 */
  const both = (a, key, also) => { if (also !== undefined && (also === key || also !== key.replace(/^income-/, 'local-'))) throw gone(); return [key, ...(also ? [also] : [])].map(k => dueOf(a, k)); }, namesOf = ([v, w]) => (w ? `${v.name}와 ${w.name.replace(/^\d+년 /, '')}` : v.name);
  return {
    /* 냈다고 적는다. 기한이 지난 것은 기한에 내신 것으로 둔다. 오늘 내신 것으로 두면 통장에서 이미 빠진 돈을 또 뺀다.
       금액을 적지 않으셨으면 예상한 금액이라고 함께 적는다. 통장에서 일부만 보였는데 다 냈다고 하시면, 고지서나 신고서의 금액을 아는 것과 두 번에 나눠 내신 것이 분명한 세금(was가 있고 maybe가 없다)은 그 전부를, 아니면 통장에서 본 만큼을 내신 것이다.
       통장에서 본 것보다 많으면 나머지는 통장 자료에 아직 없는 돈이라, 기한이 지났어도 오늘 내신 것으로 둔다.
       일부가 나간 것을 보시고 다 냈다고 하신 것(all)과, 기한에 내신 것으로 둔 것을 누르신 날(at)도 적는다. 첫 번째만 내고 누르신 것을 나중에 온 통장으로 가린다(solio-year-dues.cjs의 later).
       신고했다고 하셔서 이미 끝난 것으로 둔 것도, 나눠 내셨는지 여쭌 것(two)이면 받는다. 다시 여쭙지 않는다. 첫 번째만 냈다고 적으신 뒤에 다 냈다고 하시면 그것도 남겨(had), 지우셨을 때 나머지가 남은 때로 돌아간다 */
    paid(a, {key, g, also}) {
      const list = both(a, key, also), [v] = list, now = kit.today(); theirs(v); if (g && also) throw gone(); if (v.type === 'hold') return held(a, v, g);
      const marks = list.map(v => {
        const saw = v.part && !v.sure && (!v.was || v.maybe) ? v.part : null, won = g || (saw ? saw.g : (v.g || 0) + (v.part?.g || 0)), was = thing(a, 'paid', v.key); if (v.done && !v.two) throw bad(TOLD);
        if (!won && BILLED.includes(v.type) && v.act === 'pay') throw bad('고지서에 적힌 금액을 숫자로 적어 주세요.');
        const date = v.part ? (won > v.part.g ? now : v.part.date) : v.late || v.done ? v.date : now;
        return {won, mark: {date, ...(date === now ? {} : {at: now}), ...(v.part ? {all: true} : {}), ...(won ? {g: won} : {}), ...(won && !g && !saw && !v.sure ? {guess: true} : {}), ...(was?.first ? {had: {date: was.date, ...(was.at ? {at: was.at} : {})}} : {})}};
      });
      return {name: namesOf(list), file: v.act === 'file' || !marks[0].won && v.act === 'both' && v.g === 0, undo: kit.many(a, w => { for (const [i, {mark}] of marks.entries()) w.put('paid', list[i].key, mark); })};
    },
    /* 두 번에 나눠 내는 세금의 첫 번째만 냈다고 적는다. 나머지는 두 달 뒤까지 낼 돈으로 선다. 기한이 지난 것은 기한에 내신 것으로 둔다 */
    split(a, {key, also}) {
      const list = both(a, key, also), now = kit.today(); if (list.some(v => !v.two)) throw gone();
      return {name: namesOf(list), got: sum(list, v => v.two.first), rest: sum(list, v => v.two.rest), date: list[0].two.date, sure: list.every(v => v.sure), undo: kit.many(a, w => { for (const v of list) w.put('paid', v.key, {first: true, ...(v.date < now ? {date: v.date, at: now} : {date: now})}); })};
    },
    /* 적은 것을 지운다. 고쳐 신고했다고 적으신 것이면 그 앞에 적으신 것으로, 첫 번째를 적으신 뒤에 다 냈다고 하신 것이면 나머지가 남은 때로 돌아간다 */
    unpay(a, {key}) { const was = thing(a, 'paid', key), past = was?.past || [], last = past.at(-1); if (!was) throw gone(); return {undo: kit.put(a, 'paid', key, was.had ? {first: true, ...was.had} : last && {...markOf(last), g: allOf(last.by), ...(past.length > 1 ? {past: past.slice(0, -1)} : {})})}; },
    /* 고지서에 적힌 금액과, 고지서가 오지 않았다는 말. 신고하고 내는 것으로 바뀐 것에는 적지 않는다 */
    note(a, {key, g}) { const v = theirs(dueOf(a, key)); if (v.act !== 'pay') throw gone(); if (!g) throw bad('고지서에 적힌 금액을 숫자로 적어 주세요.'); return {name: v.name, undo: jot(a, key, {g, none: false})}; },
    none(a, {key, on}) { const v = dueOf(a, key); if (on) theirs(v); if (!BILLED.includes(v.type) || on && v.act !== 'pay') throw gone(); return {name: v.name, on, undo: jot(a, key, {none: on})}; },
    /* 통장에서 찾은 줄이나, 이 세금이었는지 여쭌 줄이 이 세금이 아니라고 하셨다 */
    not(a, {key}) { const v = dueOf(a, key), ids = v.bank && !v.lock ? v.ids : v.type === 'hold' && v.ask?.ids; if (!ids) throw gone(); return {name: v.name, undo: jot(a, key, {not: [...(thing(a, 'note', key)?.not || []), ...ids]})}; },
    /* 나갈 돈을 더한다. 통장에서 찾은 다른 이름의 돈과 금액과 날이 거의 같으면 둘 다 세고, 같은 돈인지 보시게 그 이름(like)을 준다 */
    add(a, {id, name, g, date, every}) {
      const word = name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim(), was = id ? thing(a, 'add', id) : null;
      if (id && !was) throw gone();
      if (!word) throw bad('어디에 나가는 돈인지 적어 주세요.');
      if (!g) throw bad('나갈 돈을 숫자로 적어 주세요.');
      if (!every && date < kit.today()) throw bad('이미 지난 날입니다. 앞으로 나갈 날을 골라 주세요.');
      const {cash} = see(a), v = {name: word, g, date, day: Number(date.slice(8))}, like = every && cash.ok ? cash.monthly.find(s => !s.crew && alike(v, s) && !sameAdd(v, s)) : null;
      return {name: word, ...(like ? {like: like.name} : {}), undo: kit.put(a, 'add', id || 'a' + randomUUID().replace(/-/g, '').slice(0, 10), {name: word, g, date, every})};
    },
    drop(a, {id}) { const was = thing(a, 'add', id); if (!was) throw gone(); return {name: was.name, undo: kit.put(a, 'add', id)}; },
    /* 달마다 나가던 돈이 이제 안 나간다고 하셨다. 그 뒤에 통장에서 또 나가면 다시 센다 */
    stop(a, {key}) { const {cash} = see(a), s = cash.ok && cash.monthly.find(x => x.key === key && !x.crew); if (!s) throw gone(); return {name: s.name, undo: kit.put(a, 'stop', key, {place: key.slice(0, key.lastIndexOf('|')), day: s.day, g: s.g, date: cash.at})}; },
    /* 다시 넣는다. 같은 곳에 나가던 다른 돈을 뺀 것은 그대로 둔다 */
    back(a, {key}) { const {cash} = see(a), s = cash.ok && cash.stopped.find(x => x.key === key); if (!s) throw gone(); return {name: s.name, undo: kit.put(a, 'stop', s.id)}; },
    /* 뗀 세금을 반기마다 내시는가. 켜시면 이번 반기부터이고, 이번 반기에 이미 달마다 내신 것이 있으면 다음 반기부터다.
       끄시면 이번 반기부터 달마다다. 지난 반기의 것은 내셨든 아직 안 내셨든 그대로 둔다. 그것까지 바꾸면 한 번에 낼 여섯 달 치가 달마다 밀린 세금으로 선다 */
    half(a, {on}) {
      const now = halfOf(kit.today().slice(0, 7)), first = now.slice(0, 4) + (now.endsWith('H1') ? '-01' : '-07'), monthly = v => v.type === 'hold' && (v.done || v.marked || v.part) && v.key.length === 'hold-2026-07'.length && v.key.slice(5) >= first;
      const from = on && see(a).dues.some(monthly) ? monthShift(first, 6) : first, runs = [...(kit.book(a).set.half || []).filter(r => r.from < from), {from, on}].filter((r, i, l) => r.on !== (i > 0 && l[i - 1].on));
      return {from, undo: kit.set(a, 'half', runs.length ? runs : undefined)};
    },
    seen: (a, {date, g}) => ({undo: kit.set(a, 'seen', {date, g})}),
  };
}

/* ── 화면에 줄 값 ── */
function snap(b) {
  const {dues, cash, last, bank, payer, miss, gaps} = weigh(b), {today} = b;
  if (!b.entries.length && !b.known) return null;
  // 지금 신고할 때인 사업장 현황신고에는 옮겨 적을 금액과, 그 기간의 장부에서 빠진 것(miss, gaps)을 함께 준다. 해 가운데 면세사업자가 되셨거나 그만두셨으면 면세로 지낸 여섯 달의 것이다
  const shop = dues.find(v => v.type === 'shop' && !v.done && today >= v.open && today <= shift(v.date, 14)), p = shop && ['01-01', '12-31'].map(d => periodOf(`${shop.span.slice(0, 4)}-${d}`, b.kinds)).find(x => x.key === shop.span);
  return {dues: dues.map(({ids, still, seen, by, marked, rests, tail, ask, ...v}) => (ask ? {...v, ask: {date: ask.date, g: ask.g, ...(ask.rest ? {rest: ask.rest} : {})}} : v)), cash, last, bank, payer, half: (b.set.half || []).at(-1)?.on === true, adds: (b.things.add || []).map(({id, name, g, date, every}) => ({id, name, g, date, every})), form: p ? {key: shop.key, ...shopForm(b, p), miss: miss(p), gaps: gaps(p)} : null, fold: cash.ok && sameShort(cash.short, b.set.seen, cash.limit, today)};
}

module.exports = {key: 'year', takes, acts, lines, snap, weigh, rowsOf, readWage, readCrew, readIncome, readMoney, sameShort};
