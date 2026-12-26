'use strict';
// 솔리오 증빙 끊기의 셈(2026-12-24). 장부의 거래와 적어 두신 세금계산서만 받아 끊을 것과 못 받은 돈을 찾는다. 파일도 시계도 건드리지 않는다.
// 모르는 것은 모른다고 둔다. 통장 자료가 그날까지 오지 않았으면 「안 들어왔다」고 하지 않는다. 장부가 같은 매출인지 여쭙는 입금은 여기서 또 말하지 않는다.
const {createHash} = require('node:crypto');
const {gap, shift, monthShift, monthEnd, nextOpen, billBy, kindAt, periodOf, dayOf, index, sum} = require('./solio-tax-days.cjs');
const {placeKey, near, marketOf, told, quiet, isBack, ownMove} = require('./solio-tax-words.cjs');
const {matchNotes, headsOf} = require('../renderer/solio-tax-once.mjs');
const {kept} = require('./solio-tax-papers.cjs');

/* ── 법이 정한 값. 모두 2026-12-24에 법령 원문에서 확인했고, 따로 적지 않은 것은 2026년과 2027년이 같다 ── */
/* 세금계산서를 끊는 마지막 날(billBy)은 날짜 도구(solio-tax-days.cjs)에 있다 */
/* 세금계산서에 적는 날짜의 이름. 2027년 7월 1일부터 「작성 연월일」이 「공급 연월일」로 바뀐다(부가가치세법 제32조 제1항 제4호, 법률 제22149호 부칙) */
const dayName = today => (today < '2027-07-01' ? '작성일' : '공급일');
/* 기한을 넘겨도 그 과세기간의 확정신고 기한까지 끊으면 공급가액의 1%, 그때까지 끊지 않으면 2%가 붙는다(부가가치세법 제60조 제2항 제1호와 제2호, 간이과세자는 제68조의2 제1항).
   면세사업자의 계산서는 다음 해 1월 25일까지가 1%, 그 뒤가 2%다(소득세법 제81조의10 제1항 제4호. 법인은 사업연도가 끝난 다음 달 25일이고, 12월에 끝나는 것으로 본다. 법인세법 제75조의8 제1항 제4호).
   지난해 수입이 4,800만 원(SMALL)에 못 미치거나 올해 문을 연 개인에게는 붙지 않는다(소득세법 시행령 제147조의6 제1항) */
const billLast = (date, kinds) => (kindAt(kinds, date) === 'free' ? `${Number(date.slice(0, 4)) + 1}-01-25` : periodOf(date, kinds).deadline);
const LATE = Object.freeze({one: 1, two: 2}), SMALL = 48000000, lateRate = (date, on, kinds) => (on <= billBy(date) ? 0 : on <= billLast(date, kinds) ? LATE.one : LATE.two);
/* 간이과세자는 직전 연도의 공급대가가 4,800만 원 이상이어야 세금계산서를 끊는다. 그보다 적거나 새로 문을 연 곳은 영수증만 끊는다(부가가치세법 제36조 제1항 제2호). 그 구분은 다음 해 7월 1일부터 한 해 동안 쓴다(제36조의2) */
const SIMPLE_MIN = 48000000, simpleSpan = date => { const y = Number(date.slice(0, 4)) - (date.slice(5) < '07-01' ? 1 : 0); return {base: String(y - 1), from: `${y}-07-01`, to: `${y + 1}-06-30`}; };
/* 한 해의 공급가액(면세 포함)이 8,000만 원 이상인 개인사업자는 다음 해 7월 1일부터 전자세금계산서로만 끊는다. 한 번 그렇게 되면 그 뒤에 매출이 줄어도 그대로다(부가가치세법 시행령 제68조 제1항과 제2항). 면세사업자의 계산서도 같다(소득세법 시행령 제211조의2 제2항). 이 기준은 2023년 매출(PAPER_FROM)부터다 */
const PAPER_MAX = 80000000, PAPER_FROM = '2023';
/* 현금영수증 의무발행 업종은 한 건이 부가세를 더해 10만 원 이상이면 손님이 말씀하지 않으셔도 끊는다(소득세법 제162조의3 제4항). 돈을 받은 날부터 5일 안이고(시행령 제210조의3 제13항), 손님 번호를 모르면 국세청이 정한 번호로 끊는다(국세청고시 제2024-13호 제1조 제3항).
   끊지 않으면 그 금액의 20%가 붙고, 잊었다가 받은 날부터 10일 안에 스스로 끊으면 10%다(소득세법 제81조의9 제2항 제3호). 닷새째가 쉬는 날이어도 늦춰 말하지 않는다 */
const CASH = Object.freeze({min: 100000, days: 5, half: 10, number: '010-000-1234', late: 10, never: 20});
/* 의무발행 업종 가운데 상호로 알아볼 수 있는 것(소득세법 시행령 별표 3의3). 인가받지 않은 보육시설은 2027년 1월 1일의 거래부터 더해진다(대통령령 제36129호).
   상호로는 「의무」 쪽으로만 짐작한다. 짐작하지 못하면 의무 업종으로 보고 알려 드리면서 한 번만 여쭌다 */
const MUST = [['사진과 영상 촬영', /사진|스튜디오|포토|스냅|필름|영상|촬영/], ['예식과 결혼 준비', /웨딩|예식|결혼/], ['학원', /학원|교습|과외/], ['병원', /병원|의원|치과|한의/], ['피부와 손톱 관리', /네일|왁싱|피부|에스테틱|속눈썹/], ['숙박', /펜션|민박|게스트하우스|모텔|호텔|고시원|숙박/],
  ['인테리어', /인테리어|실내건축/], ['옷 대여', /한복|의상|드레스|(?:옷|의류)\s*대여/], ['운동 시설', /헬스|필라테스|요가|골프|태권도|체육관/], ['가구와 조명', /가구|조명/], ['안경', /안경/], ['자동차 수리', /정비|카센터|공업사/], ['부동산 중개', /부동산|공인중개/], ['보육', /보육|놀이방/, '2027-01-01']];
const mustWord = (name, date) => MUST.find(([, re, from]) => (!from || date >= from) && re.test(name || ''))?.[0] || '';

/* 사업자번호의 열째 숫자는 앞의 아홉 숫자로 정해진다. 맞지 않으면 잘못 적으신 것이다 */
const digits = v => String(v ?? '').replace(/[\s-]/g, ''), SEATS = [1, 3, 7, 1, 3, 7, 1, 3, 5];
function goodNo(v) {
  const n = digits(v);
  if (!/^[1-9]\d{9}$/.test(n)) return false;
  const s = SEATS.reduce((t, w, i) => t + w * Number(n[i]), 0) + Math.floor(Number(n[8]) * 5 / 10);
  return (10 - s % 10) % 10 === Number(n[9]);
}
/* 합계(부가세를 더한 값)나 공급가액 하나로 나머지를 정한다. 면세사업자의 계산서에는 세액이 없다. 화면(renderer/solio-bill.mjs)의 셈 한 줄도 이대로 센다 */
function split(won, {added = true, free = false} = {}) {
  if (free) return {supply: won, vat: 0};
  const vat = added ? Math.round(won / 11) : Math.floor(won / 10);
  return {supply: added ? won - vat : won, vat};
}

/* 홈택스 매출 파일에서 읽은 세금계산서 줄. 이 갈래가 장부에 더한 줄(lines)은 홈택스에서 확인된 것이 아니다 */
const real = r => r.kind === 'io' && !r.part, readOf = b => b.data?.read || [];
const listOf = (b, kind) => b.things?.[kind] || [], meOf = b => b.set || {};
/* 홈택스 파일에서 안 우리 사업자번호. 검증 숫자가 맞지 않으면 파일의 칸을 잘못 읽은 것이라 모르는 것으로 둔다. 그 번호로 굳히면 바르게 적어 주셔도 엑셀을 만들 수 없다 */
const ownNo = b => { const n = digits(b.data?.prefs?.owner?.no); return goodNo(n) ? n : ''; };
/* 사장님 이름으로 끊을 때 쓰는 우리 가게. 홈택스 파일에서 안 것을 쓰고, 거기 없는 것만 적으신 것으로 채운다 */
const shopOf = b => { const o = b.data?.prefs?.owner || {}, m = meOf(b); return {no: ownNo(b) || digits(m.no), name: m.name || o.name || '', boss: m.boss || o.boss || ''}; };
const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

/* 같은 매출인지 장부가 여쭙고 있거나 같다고 답하신 것 */
const twinOf = e => (e.ask === 'dup' && e.pick !== 'other' ? e.twin || '' : '');
/* 해마다 서류로 안 매출만 더한다(all 부가세까지, net 공급가액). 통장에서만 안 입금은 이미 센 세금계산서를 나눠 받은 돈일 수 있고, 장부가 여쭙는 것은 두 번 선 것일 수 있다. 그래서 실제보다 적을 수는 있어도 많지는 않다 */
function salesOf(b) {
  const by = new Map();
  for (const e of b.entries) if (e.io === 'in' && !e.own && e.cat !== '지원금' && e.raws[0]?.kind !== 'bank' && !twinOf(e)) { const y = e.date.slice(0, 4), s = by.get(y) || {all: 0, net: 0}; s.all += e.g; s.net += e.g - e.vat; by.set(y, s); }
  return by;
}
/* 이 날짜의 일에 무엇을 끊는가. tax: 세금계산서, free: 계산서(면세사업자), none: 영수증만, ask: 간이과세자인데 지난 매출을 몰라 여쭌다 */
function rightOf(b, sales = salesOf(b)) {
  const seen = new Map();
  return date => {
    const kind = kindAt(b.kinds, date);
    if (kind !== 'simple') return kind === 'free' ? 'free' : 'tax';
    const {base, from, to} = simpleSpan(date);
    if (!seen.has(base)) {
      const said = meOf(b).simple?.[base], billed = b.entries.some(e => e.raws[0]?.kind === 'io' && !e.raws[0].free && e.date >= from && e.date <= to && kindAt(b.kinds, e.date) === 'simple');
      seen.set(base, said ? (said === 'yes' ? 'tax' : 'none') : billed || (sales.get(base)?.all || 0) >= SIMPLE_MIN ? 'tax' : 'ask');
    }
    return seen.get(base);
  };
}
const simple = b => kindAt(b.kinds, b.today) === 'simple';
/* 종이로 끊으시면 안 되는 곳인가. 법인은 늘 그렇다(부가가치세법 제32조 제2항, 법인세법 제121조 제1항, 'corp'). 개인은 장부에 있는 매출만으로도 기준을 넘은 해가 있을 때만 그해를 준다. 그 뒤에 간이과세자가 되셨어도 세금계산서를 끊을 수 있으면 같다 */
function noPaper(b, sales = salesOf(b), right = rightOf(b, sales)) {
  if (right(b.today) === 'none') return '';
  if (b.shop?.corp) return 'corp';
  return [...sales].filter(([y, s]) => y >= PAPER_FROM && s.net >= PAPER_MAX && b.today >= `${Number(y) + 1}-07-01`).map(([y]) => y).sort().at(-1) || '';
}

/* ── 거래처 ── */
/* 적어 두신 거래처(whos)는 최근에 쓰신 차례로, 홈택스 매출 파일에서 안 거래처(names)는 최근에 끊은 차례로 준다 */
function clients(b) {
  const met = new Map(), used = new Map(), bills = listOf(b, 'bill');
  for (const r of readOf(b)) if (real(r) && /^\d{10}$/.test(r.no || '') && (met.get(r.no)?.last || '') <= r.date) met.set(r.no, {no: r.no, name: r.name, boss: r.boss || '', mail: r.mail || '', last: r.date, item: r.item || ''});
  for (const x of bills) if ((used.get(x.who)?.made || 0) <= x.made) used.set(x.who, x);
  const lastOf = w => { const x = used.get(w.id); return [x ? x.date : '', met.get(w.no)?.last || ''].sort().at(-1); };
  const whos = listOf(b, 'who').map(w => ({...w, last: lastOf(w), item: used.get(w.id)?.item || met.get(w.no)?.item || ''})).sort((x, y) => (x.last > y.last ? -1 : x.last < y.last ? 1 : x.name < y.name ? -1 : 1));
  const have = new Set(whos.map(w => w.no));
  // bossOf: 홈택스 자료에 적힌 그 번호의 대표자 이름. 자료에 없으면 빈 글이다
  return {whos, names: [...met.values()].filter(x => !have.has(x.no) && goodNo(x.no)).sort((x, y) => (x.last > y.last ? -1 : 1)), bossOf: no => met.get(no)?.boss || ''};
}

/* ── 짝 맞추기 ── */
/* 한 줄은 한 번만 쓴다. look(x, way)은 그 길(way)로 x와 맞을 수 있는 줄들이고, ways는 좋은 길부터의 차례다. near는 좋은 길부터 잇고, fill은 그러고도 남은 것이 있으면 이미 지은 짝을 옮겨 자리를 낸다.
   그래서 되도록 많이 이어지고, 한 번 이어진 것은 짝이 바뀌어도 빠지지 않는다. fix는 먼저 이어 두는 것이고, hard면 옮기지도 않는다 */
function pairs(look, ways) {
  const mate = new Map(), owner = new Map(), shut = new Set(), join = (x, r) => { mate.set(x.id, r); owner.set(r.id, x); };
  /* x가 받을 빈 줄을 가까운 데서부터 넓혀 찾고, 거기까지의 짝을 하나씩 옮긴다. 찾다가 막힌 줄(shut)은 다른 것에서 와도 막혀 있어 다시 보지 않는다 */
  function move(x) {
    const by = new Map(), line = [x];
    for (let i = 0; i < line.length; i++) for (const way of ways) for (const r of look(line[i], way)) if (!shut.has(r.id)) {
      shut.add(r.id); by.set(r.id, line[i]);
      if (owner.has(r.id)) { line.push(owner.get(r.id)); continue; }
      for (let free = r; free;) { const y = by.get(free.id), was = mate.get(y.id); join(y, free); free = was; }
      for (const id of by.keys()) shut.delete(id);
      return;
    }
  }
  return {
    mate, has: x => mate.has(x.id),
    fix(x, r, hard = true) { if (r && !owner.has(r.id)) { join(x, r); if (hard) shut.add(r.id); } },
    near(list, ok = () => true) { const open = list.filter(x => !mate.has(x.id)); if (open.length) for (const way of ways) for (const x of open) if (!mate.has(x.id)) { const r = look(x, way).find(y => !owner.has(y.id) && ok(x, y)); if (r) join(x, r); } },
    fill(list) { for (const x of list) if (!mate.has(x.id)) move(x); },
  };
}
const steps = (a, b) => Array.from({length: Math.abs(b - a) + 1}, (_, i) => (a < b ? a + i : a - i)), byDay = (rows, keyOf) => new Map([...index(rows, keyOf)].map(([k, l]) => [k, index(l, x => x.date)]));

/* ── 적어 두신 세금계산서 ── */
/* 홈택스에 올라가는 내용의 표. 파일을 만든 뒤에 바뀌었는지, 화면에서 보신 것과 같은지를 이것으로 안다. claim은 적으신 값이 아니라 파일에 적히는 값이다 */
const markOf = x => hash([x.no, x.name, x.boss, x.mail, x.date, x.item, x.supply, x.vat, x.claim]);
/* 끊으신 것과 홈택스 매출 파일의 줄을 한 장씩 맞춘다. 거래처와 날짜, 금액이 모두 같아야 한다. 같은 값으로 자주 끊는 거래처가 있어 날짜가 다르면 다른 장으로 본다.
   적으실 때 이미 파일에 있던 줄(seen)은 그 전에 끊으신 다른 장이다. 사장님이 이 장이 그것이라고 하신 줄(same)은 날짜가 달라도 그 장이다. 꼭 같은 금액이 1원까지 다른 것보다, 그 안에서는 끊었다고 하신 것이 아직 안 끊으신 것보다 먼저다.
   적으신 뒤에 과세 유형이 바로잡힌 것(alt 다시 나눈 금액)은 적으신 금액으로 끊으셨을 수도, 다시 나눈 금액으로 끊으셨을 수도 있다. 적으신 금액으로 모두 맞춘 다음에 본다. → 적으신 것의 열쇠마다 홈택스의 줄 */
const exact = (r, x) => r.supply === x.supply && r.vat === x.vat, alike = (r, x) => Math.abs(r.supply - x.supply) <= 1 && Math.abs(r.vat - x.vat) <= 1, sameRows = (raws, x) => raws.filter(r => real(r) && r.no === x.no && r.date === x.date && alike(r, x));
const LIKE = [exact, alike], ALT = [...LIKE, ...LIKE.map(way => (r, x) => !!x.alt && way(r, x.alt))];
function pairUp(bills, raws) {
  const list = raws.filter(r => real(r) && r.g > 0), rows = index(list, r => r.no + '|' + r.date), ids = bills.some(x => x.same) ? new Map(list.map(r => [r.id, r])) : null, open = bills.filter(x => !x.sent);
  const run = (ways, turns, was) => {
    const p = pairs((x, way) => (rows.get(x.no + '|' + x.date) || []).filter(r => !x.seen?.includes(r.id) && way(r, x)), ways);
    for (const x of bills) if (x.same) p.fix(x, ids.get(x.same));
    if (was) for (const x of bills) p.fix(x, was.get(x.id), false);
    p.near(turns); p.fill(turns);
    return p.mate;
  }, mine = run(LIKE, [...bills.filter(x => x.sent), ...open]);
  return open.some(x => x.alt) ? run(ALT, open, mine) : mine;
}
/* 아직 끊지 않으신 것의 금액. 적으신 뒤에 과세 유형이 바로잡혔으면(면세와 과세) 적으신 값에서 다시 나눈다. 끊었다고 하신 것은 끊으신 그대로다 */
const refit = (x, kind) => { const free = kind === 'free', added = x.added !== false; return x.sent || free === !x.vat ? x : {...x, ...split(x.vat && added ? x.supply + x.vat : x.supply, {added, free})}; };
/* 그 자료가 언제까지의 것인가. 장부가 파일이 만들어진 때(saved)를 알면 그것으로 보고, 모르면 넣으신 때(at)로 본다. 일찍 받아 두셨다가 나중에 넣으신 자료에는 그 사이의 것이 없다. 같은 내용을 새로 받아 또 넣으셨으면 saved만 뒤로 가고, 그때까지 늘어난 것이 없다는 뜻이다 */
const savedAt = f => f?.saved || f?.at || 0;
/* 홈택스 매출 세금계산서 파일마다 받은 때(at)와 담긴 달. 여러 자료가 든 파일은 세금계산서 줄만 본다 */
function billFiles(raws, files = []) {
  const spans = new Map();
  for (const r of raws) if (real(r)) { const s = spans.get(r.file); if (!s) spans.set(r.file, [r.date, r.date]); else { if (r.date < s[0]) s[0] = r.date; if (r.date > s[1]) s[1] = r.date; } }
  return files.filter(f => f.kinds?.includes('io')).map(f => { const s = spans.get(f.id), alone = f.kinds.length === 1; return {id: f.id, at: savedAt(f), from: (alone && f.from) || s?.[0] || '', to: (alone && f.to) || s?.[1] || ''}; }).filter(f => f.from);
}
/* 그때(ms) 뒤에 받은 파일 하나가 이 날짜까지 담고 있는가. 담고 있으면 그 파일의 마지막 날을, 아니면 빈 글을 준다. 홈택스에서는 달이나 분기로 내려받으니 달로 보되, 앞 달과 뒤 달의 파일만 있으면 그달은 모르는 것이다.
   그달이 끝나기 전에 받은 파일은 그달 중간까지만 내려받은 것일 수 있다. 그 날짜나 그 뒤의 것이 하나는 들어 있어야 하고, 없으면 그달이 끝난 뒤에 받은 파일을 기다린다. hint: 날짜만 다른 같은 금액이 든 파일. 그 파일이면 기다리지 않고 여쭌다 */
const coversBill = (files, date, ms, hint = '') => { const m = date.slice(0, 7); return files.filter(f => f.at > ms && f.from.slice(0, 7) <= m && f.to.slice(0, 7) >= m && (f.id === hint || f.to >= date || dayOf(f.at).slice(0, 7) > m)).map(f => f.to).sort().at(-1) || ''; };
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
/* 세금계산서마다 어디까지 왔는가. wait: 끊을 것, sent: 끊었다고 하셨고 홈택스 자료를 기다리는 것, miss: 그 뒤에 온 홈택스 자료에 없는 것, done: 홈택스 자료로 확인된 것.
   sent에는 끊으신 날(on)과 때(at), 그때의 번호(no)와 영수나 청구(claim)가 있다. 뒤에 거래처의 번호를 고치셔도 끊으실 때의 번호로 맞춘다. right(날짜에 무엇을 끊는가)를 주면 과세 유형이 바로잡힌 것의 금액을 다시 나눈다 */
function stand(things, raws, files = [], right = null) {
  const who = new Map((things?.who || []).map(w => [w.id, w])), all = (things?.bill || []).map(x => { const w = who.get(x.who), now = right ? refit(x, right(x.date)) : x; return {...x, g: x.supply + x.vat, no: x.sent?.no || w?.no || '', claim: x.sent?.claim || x.claim, w, alt: now === x ? null : now}; }).sort((x, y) => byDate(x, y) || (x.made || 0) - (y.made || 0)), sure = pairUp(all, raws);
  // other: 끊으실 때 날짜를 바꾸신 것일 수 있는 홈택스의 줄. 같은 거래처의 같은 금액이고 아직 어느 장과도 맞지 않은 것이다
  const used = new Set([...sure.values()].map(r => r.id)), other = x => raws.find(r => real(r) && !used.has(r.id) && r.no === x.no && Math.abs(r.g - x.g) <= 1 && r.date !== x.date && Math.abs(gap(r.date, x.date)) <= 31) || null;
  return all.map(({alt, ...v}) => { const row = sure.get(v.id) || null, x = alt && !(row && alike(row, v)) ? {...v, supply: alt.supply, vat: alt.vat, g: alt.supply + alt.vat} : v, ask = !row && x.sent && !x.sure && files.length > 0, near = ask ? other(x) : null, upto = ask ? coversBill(files, x.date, x.sent.at, near?.file) : ''; return {...x, row, other: near, upto, state: row ? 'done' : !x.sent ? 'wait' : upto ? 'miss' : 'sent'}; });
}
/* 끊었다고 하셨고 홈택스 파일에 아직 없는 세금계산서를 장부의 줄로 준다. 파일이 오면 그 파일의 줄이 대신한다. 홈택스 자료에 없다고 여쭙는 동안에도 끊으신 것으로 세고, 안 끊었다고 하시면 빠진다 */
const lines = (things, raws) => stand(things, raws).filter(x => x.state === 'sent').map(x => ({id: x.id, kind: 'io', line: 0, date: x.date, src: 'bill', file: '', supply: x.supply, vat: x.vat, g: x.g, no: x.no, name: x.w?.name || '', item: x.item, ap: '', ...(x.vat ? {} : {free: true})}));

/* ── 통장 자료가 온 기간 ── */
const signed = r => (r.dir === 'in' ? r.g : -r.g), pad = n => String(n).padStart(2, '0'), nightOf = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d + 1).getTime() - 1; };
/* 하루의 끝 잔액(last)이나 거래하기 전의 첫 잔액. 같은 날의 거래는 적힌 차례를 알 수 없어, 앞 거래의 잔액에서 뒤 거래로 이어 보아 짝이 없는 하나를 찾는다. 그날 들고 난 돈이 같아 짝이 모두 맞으면, 모두 시각이 적혀 있을 때만 시각으로 본다. 그래도 모르면 null이다 */
const was = r => r.left - signed(r), blank = l => l.some(r => typeof r.left !== 'number');
function edge(rows, last) {
  const other = rows.map(last ? was : r => r.left), alone = rows.map(last ? r => r.left : was).filter(v => { const i = other.indexOf(v); if (i >= 0) other.splice(i, 1); return i < 0; });
  if (alone.length === 1) return alone[0];
  const at = rows.every(r => r.time) ? rows.map(r => r.time).sort().at(last ? -1 : 0) : '', l = at ? rows.filter(r => r.time === at) : [];
  return l.length === 1 ? (last ? l[0].left : was(l[0])) : null;
}
/* 앞 자료와 뒤 자료 사이에 빠진 거래가 없는가. 날짜가 겹치면 없다. 잔액이 있는 자료는 앞의 마지막 잔액에서 뒤의 첫 거래로 이어져야 한다.
   잔액이 없거나, 돈을 늘 옮겨 비워 두는 통장처럼 같은 잔액으로 자주 돌아오면 한 달 치가 빠져도 이어진 것처럼 보인다. 그때는 앞 자료를 그 마지막 날이 지난 뒤에 넣으셨고(whole) 뒤 자료가 바로 다음 날부터일 때만 이어진 것으로 본다 */
function joins(a, b) {
  const days = gap(a.end, b.from), next = days === 1 && a.whole, [last, first] = [a.rows.at(-1).date, b.rows[0].date], tail = a.rows.filter(r => r.date === last), head = b.rows.filter(r => r.date === first);
  if (days < 1) return true;
  if (blank(tail) || blank(head)) return next;
  const end = edge(tail, true);
  if (end === null || end !== edge(head, false)) return false;
  // 앞 자료의 거래 하나가 이 잔액에서 떠났거나 뒤 자료의 거래 하나가 이 잔액으로 돌아왔으면 자주 돌아오는 잔액이다
  return next || (end !== 0 && !a.rows.some(r => was(r) === end) && !b.rows.some(r => r.left === end));
}
/* 계좌마다 빈 곳 없이 이어진 통장 자료의 기간. 돈을 받는 계좌(paying)만 보고, 반년 넘게 자료를 넣지 않으신 계좌는 이제 쓰지 않는 것으로 본다. 마지막 거래가 있는 날(end)은 그날 저녁까지 담긴 자료인지 알 수 없어, 빠짐없이 온 것은 그 전날(to)까지로 본다 */
function reach(raws, files = [], paying = new Set()) {
  const accts = new Map(), holds = new Map(), at = new Map(files.map(f => [f.id, f]));
  for (const r of raws) if (r.kind === 'bank') {
    let m = accts.get(r.acct); if (!m) accts.set(r.acct, m = new Map());
    const l = m.get(r.file); if (l) l.push(r); else { m.set(r.file, [r]); holds.set(r.file, (holds.get(r.file) || 0) + 1); }
  }
  const all = [...accts].map(([acct, m]) => {
    const parts = [...m].map(([id, rows]) => {
      rows.sort(byDate);
      const f = at.get(id), one = f && holds.get(id) === 1 && f.kinds?.length === 1 ? f : null, from = one?.from && one.from < rows[0].date ? one.from : rows[0].date, end = one?.to && one.to > rows.at(-1).date ? one.to : rows.at(-1).date;
      return {from, end, whole: savedAt(f) > 0 && dayOf(savedAt(f)) > end, rows};
    }).sort((x, y) => (x.from < y.from ? -1 : x.from > y.from ? 1 : 0)), spans = [];
    for (const p of parts) { const was = spans.at(-1); if (was && joins(was, p)) { if (p.end >= was.end) { was.whole = p.whole || (p.end === was.end && was.whole); was.end = p.end; } was.rows = [...was.rows, ...p.rows].sort(byDate); } else spans.push({...p}); }
    return {acct, spans: spans.map(({from, end}) => ({from, to: shift(end, -1)})), to: shift(spans.at(-1).end, -1)};
  });
  const newest = all.map(a => a.to).sort().at(-1) || '', alive = all.filter(a => gap(a.to, newest) <= 183), used = alive.filter(a => paying.has(a.acct));
  return used.length ? used : alive;
}
/* 그 기간의 통장 자료가 모든 계좌에 빠짐없이 있으면 그 자료가 시작하는 날을, 하나라도 비었으면 빈 글을 준다 */
const covers = (list, from, to) => { const l = list.map(a => a.spans.find(s => s.from <= from && s.to >= to)); return l.length && l.every(Boolean) ? l.map(s => s.from).sort().at(-1) : ''; };

/* ── 들어온 돈 ── */
/* 회사가 보낸 돈인가. 네 글자까지의 한글 이름은 사람의 이름일 수 있어, 회사의 이름에 쓰는 말이 있을 때만 그렇게 본다. 은행의 이름은 손님이 아니라 돈이 온 길이다 */
const FIRM = /주식회사|유한회사|유한책임회사|\(주\)|㈜|\(유\)|\(재\)|\(사\)|법인|재단|협회|조합|진흥원|연구[원소]|대학|학교|교육[청원]|유치원|[시군구도]청|주민센터|병원|건설|산업|상사|무역|물산|전자|기획|미디어|엔터|에이전시|컴퍼니|코퍼레이션|테크|시스템|솔루션|네트웍스|백화점|co\.|ltd|inc\b|corp/i;
const BANK = /은행|뱅크|신협|신용협동|농협|수협|축협|협동조합|금고|저축|증권|보험|캐피탈|카드|공단/, isFirm = name => FIRM.test(String(name || '')) && !BANK.test(String(name || ''));
/* 통장에 들어온 손님의 돈. 카드사와 판매대행이 넣은 돈은 이미 다른 자료가 있는 매출이고, 지원금은 판 돈이 아니다. 매출이 아니라고 하신 돈(own)도 세금계산서의 돈인지는 본다. 세금계산서를 이미 매출로 세었으니 나눠 온 돈은 매출이 아니라고 답하시기도 한다.
   그 돈을 장부가 세금계산서와 같은 매출인지 여쭙고(split) 같다고 하시면 매출에서는 빠지지만(move), 손님이 보내신 돈인 것은 그대로다 */
const came = e => e.raws[0]?.kind === 'bank' && e.raws[0].dir === 'in' && (e.io === 'in' || e.ask === 'split') && e.cat === '매출' && !e.slip && !marketOf(e.name);
/* 이체 수수료를 떼고 보내신 것까지 같은 금액으로 본다 */
const FEE = 1000, OVER = 100000, meets = (want, got) => got === want || (got < want && want - got <= FEE);

/* 그 돈을 이 세금계산서의 몫으로 적는다. 이체 수수료만큼 모자란 것은 다 받은 것이다. → 쓰고 남은 돈 */
function pay(x, d, g) { const n = Math.min(x.left, g); x.parts.push({id: d.id, date: d.date, g: n}); x.left = meets(x.left, g) ? 0 : x.left - n; return g - n; }
const barred = (x, d) => d.not === x.id || d.apart.includes(x.id);
/* 이 돈이 그 세금계산서의 돈일 수 있는가. 끊기 두 달 전에 먼저 보낸 돈까지 보고, 따로 판 것이라고 하신 것은 뺀다 */
const fits = (x, d) => x.left > 0 && gap(x.date, d.date) >= -60 && !barred(x, d);
/* 들어온 돈 하나. not은 이 돈이 아니라고 하셨거나 장부가 여쭙고 있는 세금계산서, apart는 나눠 받은 돈이 아니라 따로 판 것이라고 하신 세금계산서들, k는 이으신 거래처, have는 이으신 것을 뺀 돈이다. used에는 거래처마다 이 돈을 얼마나 썼는지 적는다.
   여러 거래처에 닿는 이름은 닿는 곳마다 받은 것으로 본다. 이미 보낸 분께 여쭙는 일이 더 나쁘다. 그래서 한 거래처가 쓴 것이 다른 거래처의 몫을 줄이지 않고, 남은 돈은 가장 많이 쓴 곳을 보고 센다 */
const coin = (id, date, g, say, not, e = null) => ({id, date, g, say, not, apart: e?.ask === 'split' && e.pick === 'other' ? e.bills : [], e, k: '', have: g, used: new Map()});
const use = (d, k, g) => { if (g) d.used.set(k, (d.used.get(k) || 0) + g); }, room = (d, k) => d.have - (d.used.get(k) || 0), rest = d => d.have - Math.max(0, ...d.used.values());
/* 거래처 하나의 남은 세금계산서에 그 거래처가 보낸 돈을 맞춘다. 꼭 맞는 것끼리 이어 보고(tidy), 못 받은 돈이 남으면 온 차례대로 앞에서부터 채운 것(row)과 견주어 덜 남는 쪽을 따른다.
   먼저 온 돈일수록 맞출 수 있는 장이 적어, 온 차례대로 채우는 것이 가장 많이 맞추는 길이다. 덜 남는 쪽은 이미 끊은 장부터 견준다. 끊은 것을 다 보내신 분께 여쭙지 않는다.
   아직 안 끊으신 장의 값과 꼭 맞는 돈(pins)은 그 일의 돈이라 앞에서부터 채울 때도 붙들어 둔다. 새 일의 값으로 보내신 돈으로 묵은 장의 못 받은 돈을 덮지 않는다. 이미 끊은 장으로 옮겨도 어긋난 장이 늘지 않으면 어느 쪽의 돈인지 알 수 없으니, 옮겨서 덜 말한다.
   strict면 앞에서부터 채워 보지 않고 꼭 맞는 것끼리만 잇는다. → [돈, 쓴 금액] */
function settle(open, paid, strict = false) {
  const was = open.map(x => [x.left, x.parts]);
  // 받으셨다고 적어 두신 장의 돈은 적으시기 전에 온 것이다. 그 뒤에 온 돈은 다른 장에 먼저 맞춘다
  const after = (x, d) => !!x.bill && x.paid && d.date > (x.bill.paidOn || x.bill.on), turnOf = d => { const l = open.filter(x => fits(x, d)); return l.some(x => after(x, d)) ? [...l.filter(x => !after(x, d)), ...l.filter(x => after(x, d))] : l; };
  // 어긋난 장의 수: 덜 채워진 장과, 돈으로 그 장과 이어진 장. 한 돈이 여러 장에, 한 장이 여러 돈에 닿으니 끝까지 따라간다
  const loose = () => { const ids = new Set(), line = open.filter(x => x.left > 0 && x.parts.length), seen = new Set(line); for (const x of line) for (const p of x.parts) if (!ids.has(p.id)) { ids.add(p.id); for (const y of open) if (!seen.has(y) && y.parts.some(q => q.id === p.id)) { seen.add(y); line.push(y); } } return line.length; };
  const turn = how => {
    const kept = new Map(), give = (d, l) => kept.set(d, l.reduce((g, x) => (g && fits(x, d) ? pay(x, d, g) : g), d.g));
    open.forEach((x, i) => { x.left = was[i][0]; x.parts = [...was[i][1]]; }); how(give);
    return {owed: sum(open, x => (x.bill ? 0 : x.left)), all: sum(open, x => x.left), loose: loose(), kept, now: open.map(x => [x.left, x.parts])};
  };
  // 꼭 맞는 것끼리 잇는다. 이미 끊은 장부터 보고, 새 일(late)의 돈은 그 일 한 달 전부터 온 것으로 본다. ones면 꼭 맞는 한 장부터 새 일까지 모두 이어 두고(only) 남은 돈으로 나머지를 찾는다
  const neat = ones => { const pins = new Map(); return {pins, ...turn(give => {
    const gone = new Set();
    for (const only of ones ? [true, false] : [false]) for (const late of [false, true]) for (const [n, d] of paid.entries()) if (!gone.has(d)) {
      const can = turnOf(d).filter(x => (late ? x.bill && gap(x.date, d.date) >= -31 : !x.bill)).slice(0, 40), next = only ? [] : [...can].sort(byDate), rest = late || only ? [] : paid.slice(n + 1).filter(y => !gone.has(y)).slice(0, 40), most = Math.max(0, ...can.map(x => x.left));
      // 꼭 맞는 한 장, 이어진 몇 장을 한 번에 보낸 것, 이미 끊은 한 장을 나눠 보낸 것의 차례다. 두 번에 나눠 보낸 것부터 보고, 사이에 다른 장의 돈이 끼어 있으면 건너뛴다
      let run = [d], hit = can.filter(x => meets(x.left, d.g)).slice(0, 1);
      for (let i = 0; i < next.length && !hit.length; i++) for (let j = i + 1, all = next[i].left; j < next.length; j++) { all += next[j].left; if (all > d.g + FEE) break; if (meets(all, d.g)) { hit = next.slice(i, j + 1); break; } }
      for (const size of [2, 41]) for (let k = 0; k < rest.length && !hit.length; k++) { run = [d]; for (let j = k, all = d.g; j < rest.length && run.length < size && !hit.length; j++) if (all + rest[j].g <= most) { all += rest[j].g; run.push(rest[j]); hit = can.filter(x => meets(x.left, all) && run.every(y => fits(x, y))).slice(0, 1); } }
      if (hit.length) for (const y of run) { gone.add(y); give(y, hit); if (late) pins.set(y, hit); }
    }
    for (const d of paid) if (!gone.has(d)) give(d, turnOf(d));
  })}; };
  // 나눠 보낸 돈의 하나가 다른 장의 값과 같을 때와, 그 사이에 다른 장의 돈이 끼었을 때는 맞는 차례가 서로 다르다. 둘 다 해 보고 어긋난 장이 적은 쪽을, 같으면 덜 남는 쪽을 따른다
  const [tidy] = [neat(false), neat(true)].sort((x, y) => x.loose - y.loose || x.owed - y.owed || x.all - y.all), {pins} = tidy;
  const fill = held => ({...turn(give => { for (const d of held) give(d, pins.get(d)); for (const d of paid) if (!held.has(d)) give(d, turnOf(d)); }), held});
  let row = tidy;
  if (tidy.all && !strict) {
    row = fill(new Set(pins.keys())); const least = Math.min(tidy.loose, row.loose);
    // 붙든 돈을 모두 한 번에 놓아 보고 하나씩도 놓아 보아, 그 가운데 가장 덜 남는 것을 따른다. 놓을수록 덜 남으면 이어서 놓는다
    for (let free = row; free; ) { row = free; const all = [...row.held]; free = [[], ...all.map(d => all.filter(y => y !== d))].map(l => fill(new Set(l))).filter(x => x.loose <= least && x.owed < row.owed).sort((x, y) => x.owed - y.owed)[0]; }
  }
  const best = row.owed < tidy.owed || (row.owed === tidy.owed && row.all < tidy.all) ? row : tidy;
  open.forEach((x, i) => { [x.left, x.parts] = best.now[i]; });
  return [...best.kept].map(([d, g]) => [d.of, d.g - g]);
}
/* 취소하거나 깎아 드린 것 가운데 장부가 어느 장의 것인지 찾지 못한 것. 그 거래처가 그날까지 끊은 것에서 뺀다. 금액이 꼭 같은 한 장이 먼저고(못 받은 것, 이미 받은 것의 차례), 없으면 못 받은 것을 앞에서부터 뺀다 */
function refund(minus, plus) {
  for (const m of minus) {
    let g = -m.g; const l = (plus.get(keyOf(m)) || []).filter(x => x.date <= m.date && x.left > 0), open = l.filter(x => !x.paid && !x.closed), one = open.find(x => x.left === g) || l.find(x => x.left === g);
    for (const x of one ? [one] : open) { const n = Math.min(x.left, g); x.left -= n; g -= n; }
  }
}
const keyOf = x => x.no || placeKey(x.name);
/* 약속한 날이 없으면 한 달 뒤까지 기다린다 */
const monthLater = date => { const m = monthShift(date.slice(0, 7), 1), d = m + date.slice(7), end = monthEnd(m); return d > end ? end : d; };

/* 입금의 짝을 며칠 뒤의 것부터 볼지의 차례. 돌려 드린 돈은 받은 날부터, 현금영수증은 닷새 안에 끊은 것, 먼저 끊은 것, 늦게 끊은 것의 차례다 */
const BACK = steps(0, 31), SLIP = [...steps(0, 5), ...steps(-1, -5), ...steps(6, 31)];

/* ── 모두 모아 보기 ── */
const memo = new WeakMap();
/* b: 접점(solio-tax-part.cjs)이 주는 장부. b.money의 owed와 doubt는 매출 관리가 이미 알려 드리는 받을 돈 [{name, g: 남은 돈, due, sale: 처음 금액, on: 하신 날}]이라, 같은 일의 장은 여기서 또 말하지 않는다. 매출 관리와는 여기서만 맞춘다. 화면(renderer/solio-tax-once.mjs)은 다시 견주지 않는다 */
function find(b) {
  if (memo.has(b)) return memo.get(b);
  const {today, entries} = b, raws = readOf(b), files = b.data?.files || [], hometax = billFiles(raws, files), sales = salesOf(b), right = rightOf(b, sales), bills = stand(b.things, raws, hometax, right), me = meOf(b), known = clients(b);
  // 사장님이 「이 돈으로 받았다」고 이으신 입금(tied: 입금 → 세금계산서들). 장부가 같은 금액의 다른 것과 이었거나 아직 여쭙고 있어도 이으신 쪽을 따른다
  const tied = new Map([...index(bills.filter(x => x.from), x => x.from)].map(([id, l]) => [id, l.map(x => x.id)])), only = (id, x) => { const l = tied.get(id); return !l || (l.length === 1 && l[0] === x?.id); }, tiedRows = new Map(tied.size ? raws.filter(r => tied.has(r.id)).map(r => [r.id, r]) : []);
  const twins = new Set(entries.filter(e => !tied.has(e.id)).map(twinOf).filter(Boolean)), skip = new Map(listOf(b, 'skip').map(s => [s.id, s])), said = new Map(listOf(b, 'cash').map(x => [x.id, x]));
  const rowBill = new Map(bills.filter(x => x.row).map(x => [x.row.id, x])), lineBill = new Map(bills.map(x => ['bill:' + x.id, x])), whoOf = new Map(known.whos.map(w => [w.no, w])), namesOf = l => [...new Set([...l.map(x => x.name), whoOf.get(l[0].no)?.name, whoOf.get(l[0].no)?.boss, known.bossOf(l[0].no)].filter(Boolean))];

  /* 끊은 세금계산서. 홈택스 자료에서 온 것과, 끊었다고 하셔서 이 갈래가 장부에 세운 것이다. 홈택스 자료에 없다고 여쭙는 것(miss)은 답하실 때까지 못 받은 돈으로 말하지 않는다 */
  const own = (x, more) => ({id: 'bill:' + x.id, keys: ['bill:' + x.id], date: x.date, name: x.w?.name || '', no: x.no, g: x.g, left: x.g, due: x.due || '', from: x.from || '', made: x.made || 0, parts: [], paid: x.claim === '01', full: false, word: x.vat ? '세금계산서' : '계산서', ...more});
  // 장부가 세금계산서에 붙인 입금(stuck). 그 장에 쓴 돈이라 다른 장에 한 번 더 쓰지 않는다. 그 장을 취소했거나 깎아 드렸으면 남은 만큼은 같은 거래처의 다른 장의 돈이다
  const stuck = new Map(), hold = (rows, x, left) => { let g = Math.max(0, left); for (const y of rows) { const n = Math.min(g, y.g); g -= n; stuck.set(y.id, {k: keyOf(x), to: x.id, row: y, have: y.g - n}); } };
  const issued = [], settled = new Set(), asked = new Map(), there = new Map(entries.map(e => [e.id, e])), billAt = id => rowBill.get(id) || lineBill.get(id);
  for (const e of entries) if (e.raws[0]?.kind === 'io' && e.io === 'in' && !e.own && !e.of) {
    const r = e.raws[0], x = billAt(e.id), all = kept(e, e.back), held = e.raws.filter(y => y.kind === 'bank' && only(y.id, x)), full = held.length > 0 || twins.has(e.id);
    if (twins.has(e.id)) asked.set(e.id, [r.no || x?.no || placeKey(e.name), Math.max(0, all)]);
    if (x?.state !== 'miss') issued.push({id: e.id, keys: [e.id, ...(x ? ['bill:' + x.id] : [])], date: e.date, name: e.name, no: r.no || x?.no || '', g: all, left: all, due: x?.due || '', from: x?.from || '', made: x?.made || 0, parts: [], held, full, paid: full || r.paid === true || x?.claim === '01', word: r.free ? '계산서' : '세금계산서'});
    else if (full) { settled.add(x.id); hold(held, x, all); }
  }
  for (const x of bills) if (x.state === 'sent' && !there.has('bill:' + x.id)) issued.push(own(x));
  // 받으셨거나 그만 알리라고 하신 것(closed). 그때 이미 닿아 있던 돈(skip.parts)은 그대로 그 장의 돈이고, 뒤에 온 돈은 아직 못 받은 것에 먼저 맞춘다
  for (const x of issued) { x.skip = x.keys.map(k => skip.get(k)).find(Boolean) || null; x.closed = ['got', 'stop'].includes(x.skip?.state); }
  refund(issued.filter(x => x.g < 0), index(issued.filter(x => x.g > 0), keyOf));
  for (const x of issued) { if (x.held?.length) hold(x.held, x, x.left); if (asked.has(x.id)) asked.set(x.id, [keyOf(x), Math.max(0, x.left)]); }
  // 끊기 전에 먼저 받으신 돈도 그 세금계산서의 돈이다. 「세금계산서가 없다」고 다시 말하지 않는다. 끊은 것이 먼저고, 그다음이 받으셨다고 적으신 것이다. 끊을 수 없는 것은 세금계산서가 아니다
  const early = bills.filter(x => x.state === 'wait' && right(x.date) !== 'none').map(x => own(x, {bill: x})), awaits = [...issued.filter(x => !x.paid && !x.closed && x.g > 0).sort(byDate), ...early.filter(x => x.paid), ...early.filter(x => !x.paid)];
  // 받으셨다고 하신 것과 홈택스 자료에 없다고 여쭙는 것의 돈도 세금계산서가 없는 돈은 아니다. 못 받은 것에 먼저 맞추고 남은 돈을 여기에 잇는다
  const missed = bills.filter(x => x.state === 'miss' && !settled.has(x.id)).map(x => own(x)), others = [...issued.filter(x => (x.paid ? !x.full : x.closed) && x.g > 0), ...missed].sort(byDate);

  /* 거래처의 이름이나 대표자의 이름으로 들어온 돈을 그 거래처의 세금계산서에 맞춘다. 이 돈으로 받으셨다고 이으신 것(linked)은 장부가 다른 것과 견주고 있어도 그 거래처의 돈이다 */
  const inflow = entries.filter(e => came(e) && !(twinOf(e) && tied.has(e.id))).map(e => coin(e.id, e.date, e.g, told(e.raws[0]), e.ask === 'dup' ? e.twin : '', e)), money = inflow.filter(d => !twinOf(d.e)), byId = new Map(money.map(d => [d.id, d])), linked = [];
  // 지원금이라고 바로잡으신 돈은 이으셨어도 손님의 돈이 아니다
  for (const [id, r] of tiedRows) { const e = there.get(id); if (!byId.has(id) && !(e?.io === 'in' && e.cat !== '매출')) { const d = coin(id, r.date, r.g, told(r), e?.twin && !tied.get(id).includes(billAt(e.twin)?.id) ? e.twin : ''); byId.set(id, d); linked.push(d); } }
  for (const [id, {k, row, have}] of stuck) { let d = byId.get(id); if (!d && have > FEE) { byId.set(id, d = coin(id, row.date, row.g, told(row), '')); linked.push(d); } if (d) { d.k = k; d.have = have; } }
  // 장부가 「이 세금계산서와 같은 매출인가요」라고 여쭙는 돈. 답하시기 전에는 어느 쪽의 돈인지 모른다. 그 물음의 세금계산서뿐 아니라 보낸 거래처의 것도 받은 것으로 보고, 그 밖에는 쓰지 않는다
  const maybe = inflow.filter(d => twinOf(d.e)), vague = new Set(maybe.map(d => d.id)), purse = [...money, ...linked];
  // 그 물음의 세금계산서는 이미 받은 것으로 보았으니, 같은 거래처의 다른 장에는 한 번 더 쓰지 않는다. 취소한 장이면 그 장의 돈일 수 없어 그대로 둔다
  for (const d of maybe) { const [k, g] = asked.get(d.not) || []; if (g) use(d, k, Math.min(d.g, g)); }
  // 이 돈으로 받으셨다고 적어 두신 것은 보낸 이름이 달라도 그 세금계산서의 돈이다. 여러 장에 이으셨으면 적으신 차례로 쓴다. 한 번에 더 보내신 돈은 같은 거래처(k)의 다른 세금계산서에 잇는다
  for (const x of [...new Set([...issued.filter(y => y.g > 0), ...early, ...others])].filter(y => y.from).sort((y, z) => y.made - z.made)) {
    const d = byId.get(x.from); if (!d || barred(x, d)) continue;
    d.k = keyOf(x); if (!x.full && x.left > 0 && d.have > 0) d.have = pay(x, d, d.have);
  }
  for (const x of issued) if (x.closed) for (const p of x.skip.parts || []) { const d = byId.get(p.id), k = keyOf(x), g = d ? Math.min(room(d, k), p.g) : 0; if (g > 0 && x.left > 0 && !x.parts.some(q => q.id === p.id)) use(d, k, g - pay(x, d, g)); }
  const match = (list, coins, strict) => {
    const groups = index(list, keyOf), to = new Map(), add = (k, l) => { if (l.length) to.set(k, [...(to.get(k) || []), ...l]); }, pool = groups.size ? coins.filter(d => d.have > FEE) : [];
    const names = new Map([...groups].map(([k, l]) => [k, namesOf(l)])), some = pool.some(d => d.k);
    for (const [say, l] of index(pool, d => d.say)) for (const [k, ns] of names) if (ns.some(n => near(n, say, true))) add(k, l); else if (some) add(k, l.filter(d => d.k === k));
    for (const [k, l] of to) for (const [d, g] of settle(groups.get(k), l.filter(d => room(d, k) > FEE).map(d => ({...d, g: room(d, k), of: d})).sort(byDate), strict)) use(d, k, g);
    // 이름이 조금 다르게 적혔어도 금액이 꼭 맞으면 그 돈이다
    for (const [k, l] of groups) for (const x of l) if (x.left > 0) { const d = pool.find(y => meets(x.left, y.g) && rest(y) === y.g && fits(x, y) && names.get(k).some(n => near(n, y.say))); if (d) use(d, k, d.g - pay(x, d, d.g)); }
  };
  // 끊은 것이 남은 거래처만 여쭙는 돈까지 넣어 처음부터 다시 맞춰 보고, 덜 남으면 그쪽을 따른다. full은 장부가 스스로 돈과 이었거나 여쭙고 있는 장이고, 주면 그 짝까지 푼다
  const all = [...purse, ...maybe], first = new Map(awaits.map(x => [x, [x.left, x.parts]])), had = new Map(all.map(d => [d, new Map(d.used)])), owes = l => { const m = new Map(); for (const x of l) if (!x.bill && x.left > 0) m.set(keyOf(x), (m.get(keyOf(x)) || 0) + x.left); return m; };
  const home = new Map([...[...stuck].map(([id, s]) => [id, s.to]), ...maybe.map(d => [d.id, d.not])]), retry = full => {
    const now = owes(awaits), open = (full || []).filter(x => now.has(keyOf(x))), ids = new Set(open.map(x => x.id)); if (!now.size || (full && !open.length)) return;
    const xs = [...open, ...awaits.filter(x => now.has(keyOf(x)))], list = xs.map(x => { const [left, parts] = first.get(x) || [x.left, x.parts]; return {...x, left, parts: [...parts]}; });
    const coins = all.map(d => {
      const c = {...d, used: new Map([...d.used].map(([k, g]) => [k, now.has(k) ? had.get(d).get(k) || 0 : g]))};
      if (full && vague.has(d.id)) { if (ids.has(d.not)) { c.k = asked.get(d.not)[0]; c.used.delete(c.k); c.not = ''; } }
      // 증빙을 답하신 돈은 세금계산서의 돈이 아니다
      else if (full) c.have = ids.has(stuck.get(d.id)?.to) ? 0 : Math.max(0, d.have - (said.get(d.id)?.g || 0));
      return c;
    });
    const money = [...coins, ...[...stuck].filter(([, s]) => ids.has(s.to)).map(([id, {k, row}]) => ({...coin(id, row.date, row.g, told(row), ''), k}))];
    match(list, money, !!full);
    const then = owes(list);
    // 푼 장이 비었으면 그 장의 돈을 쓴 장에서 돌려받는다. 장부가 이미 이은 장을 못 받았다고 하지 않고, 모자란 돈은 이어지지 않은 장에 남겨 말한다
    for (let on = open.length > 0; on;) {
      on = false;
      for (const x of list) if (x.full && x.left > 0) for (const y of list) for (const p of y === x ? [] : y.parts) if (x.left > 0 && home.get(p.id) === x.id) { const n = Math.min(x.left, p.g); y.parts = y.parts.map(q => (q === p ? {...p, g: p.g - n} : q)).filter(q => q.g > 0); y.left += n; x.parts.push({...p, g: n}); x.left -= n; on = true; }
    }
    for (const [k, g] of now) if ((then.get(k) || 0) < g) {
      xs.forEach((x, i) => { if (keyOf(x) === k) { x.parts = list[i].parts; if (!x.full) x.left = list[i].left; } });
      all.forEach((d, i) => { d.used.delete(k); use(d, k, coins[i].used.get(k) || 0); });
    }
  };
  match(awaits, purse);
  if (maybe.length) retry();
  // 다달이 같은 금액이면 장부가 뒤에 온 돈을 앞 장에 이어 두어, 먼저 온 대표자 이름의 돈이 갈 곳을 잃고 마지막 장이 비기도 한다. 꼭 맞는 것끼리만 다시 잇는다. 따로 보내신 다른 돈으로 못 받은 것을 덮지 않는다
  retry(issued.filter(x => x.full && x.left > 0));
  match(others, purse); match(early, maybe);

  /* ── 못 받은 돈 ── */
  // 나눠 온 세금계산서의 돈을 매출이 아니라고 하셨어도 손님이 돈을 보내는 계좌다
  const paid = new Set([...issued, ...others, ...early].flatMap(x => x.parts.map(p => p.id))), paying = new Set(entries.filter(e => (e.io === 'in' && e.cat === '매출' && (!e.own || paid.has(e.id))) || (e.io === 'move' && (e.cat === '카드 입금' || e.ask === 'dup' || e.ask === 'split'))).flatMap(e => e.raws.filter(r => r.kind === 'bank' && r.dir === 'in').map(r => r.acct)));
  const bank = reach(raws, files, paying), upto = bank.map(a => a.to).sort()[0] || '';
  // 끊은 날이나 받기로 한 날부터 반년이 지나면 더 말하지 않는다
  const recent = x => gap(x.due > x.date ? x.due : x.date, today) <= 183, card = x => ({...x, due: x.due || monthLater(x.date), said: !!x.due, early: early.includes(x), firm: keyOf(x), names: namesOf([x])});
  // 약속한 날이 쉬는 날이면 돈은 다음 평일에 온다. 그날까지의 통장 자료가 모두 왔을 때만 안 들어왔다고 말한다.
  // 그달에 하신 일을 모아 끊는 세금계산서는 돈이 먼저 오기도 해서, 그달 첫 영업일부터의 자료가 있어야 한다. 그 앞의 돈까지는 모르니 언제부터의 자료로 보았는지(since)를 함께 준다. shown은 「오늘」에 줄이 설 장이다
  const timed = x => { const by = nextOpen(x.due), open = nextOpen(x.date.slice(0, 7) + '-01'), past = today > by, since = past ? covers(bank, x.date < open ? x.date : open, by) : '', until = x.skip?.until > today ? x.skip.until : ''; return {...x, past, since, until, shown: !x.early && !!since && !until}; };
  const dues = [...issued.filter(x => !x.paid && !x.closed && x.left > 0 && recent(x)), ...early.filter(x => !x.paid && x.left > 0)].map(x => timed(card(x)));
  // 다 받은 장. 받으시고도 매출 관리에서 지우지 않으신 건이, 같은 금액으로 끊은 다른 달의 장을 가리지 않게 함께 견준다
  const got = issued.filter(x => (x.paid || x.closed || x.left <= 0) && recent(x)).map(x => ({...card(x), left: 0}));
  // 매출 관리가 이미 알려 드리는 받을 돈과 같은 일의 장(renderer/solio-tax-once.mjs의 matchNotes)
  const notes = (l, real) => (l || []).map(v => ({say: v.name, g: v.g, sale: v.sale, date: v.on, due: v.due, real})), noted = matchNotes([...notes(b.money?.owed, true), ...notes(b.money?.doubt, false)], [...dues, ...got], [...known.whos.flatMap(w => [w.name, w.boss]), ...known.names.map(w => w.name)]);
  // 얼마인지 확인하셔야 하는 건(doubt)과 같은 장은 「오늘」에 두 번 세우지 않을 뿐이다. 통장 앞일은 그 건을 세지 않으니 이 장으로 센다. 두 가지를 모아 끊은 장이면 확인하실 몫만 남긴다. 매출 관리가 받을 돈을 말하지 못하는 동안(lost)에는 여기서 말한다
  const mine = x => !!noted.get(x)?.notes.some(v => v.real), left = dues.map(x => (mine(x) ? {...x, left: Math.min(x.left, sum(noted.get(x).notes.filter(v => !v.real), v => v.g))} : x)).filter(x => x.left > 0), still = dues.filter(x => !x.early && (b.money?.lost || !noted.get(x)?.sure));
  const byFirm = list => [...index(list.filter(x => x.since), keyOf)].map(([key, l]) => ({key: hash(key), mark: hash(l.map(x => [x.id, x.left, x.parts.map(p => [p.id, p.g])])), name: l.at(-1).name, names: namesOf(l), left: sum(l, x => x.left), since: l.map(x => x.since).sort().at(-1), until: l.map(x => x.until).sort()[0], list: l.map(({id, date, g, left, due, said, word, parts}) => ({id, date, g, left, due, said, word, parts}))})).sort((x, y) => (x.list[0].due < y.list[0].due ? -1 : x.list[0].due > y.list[0].due ? 1 : y.left - x.left));
  // 일주일 뒤로 미루신 것(later)은 「오늘」에서만 쉰다. 아직 못 받은 돈인 것은 같아 장부의 판과 「가게 돈」에는 그대로 선다. soon은 아직 때가 안 된 것, blind는 때가 지났는데 통장 자료가 모자라 들어왔는지 모르는 것이다
  const owed = byFirm(still.filter(x => !x.until)), later = byFirm(still.filter(x => x.until)), tally = l => ({n: l.length, g: sum(l, x => x.left)}), soon = tally(still.filter(x => !x.past)), blind = tally(still.filter(x => x.past && !x.since));

  /* ── 끊을 세금계산서 ── */
  // 실제로 들어온 돈이 있을 때만 받은 것(영수)으로 바꾼다
  const paidEarly = new Map(early.filter(x => x.left <= 0 && x.parts.length && !x.parts.some(p => vague.has(p.id))).map(x => [x.bill.id, x.parts.map(p => p.date).sort().at(-1)])), free = raws.filter(r => real(r) && r.g > 0 && !rowBill.has(r.id)), rowOf = r => (r ? {id: r.id, date: r.date} : null), shop = shopOf(b);
  const wait = bills.filter(x => x.state === 'wait').map(x => {
    const got = paidEarly.get(x.id) || '', t = {id: x.id, who: x.who, no: x.no, name: x.w?.name || '', boss: x.w?.boss || '', mail: x.w?.mail || '', date: x.date, item: x.item, supply: x.supply, vat: x.vat, g: x.g, claim: got ? '01' : x.claim, said: x.claim, added: x.added !== false, due: x.due || '',
      by: billBy(x.date), last: billLast(x.date, b.kinds), late: lateRate(x.date, today, b.kinds), kind: right(x.date), base: simpleSpan(x.date).base, fresh: x.on === today, got, twin: x.seen?.length ? rowOf(free.find(r => x.seen.includes(r.id))) : null};
    return {...t, mark: markOf(t)};
  });
  // 엑셀에 담는 것(able). 한 번에 「끊었어요」 하시는 것(batch)은 그 엑셀에 든 것이고, 엑셀이 없는 면세사업자는 옮겨 적으시는 모두다. 끊을 수 없는 것은 어디에도 들지 않는다
  const able = wait.filter(x => x.kind === 'tax' || x.kind === 'ask'), batch = able.length ? able : wait.filter(x => x.kind === 'free'), mark = hash([shop, wait.map(x => [x.id, x.kind, x.mark])]);
  // 만들어 둔 엑셀. 그 뒤에 세금계산서나 우리 가게를 고치거나 더 적거나 지우셨으면 옛것이다(stale). 한 장씩 끊었다고 하신 것은 바뀐 것이 아니지만, 그 엑셀을 이제 올리시면 두 번 끊긴다(extra)
  const file = me.file?.names?.length ? me.file : null, marks = file?.marks || {}, alive = new Set(bills.map(x => x.id)), waits = new Set(wait.map(x => x.id)), ready = new Set(able.map(x => x.id)), past = id => alive.has(id) && !waits.has(id);
  const live = able.some(x => marks[x.id]), fine = live && file.shop === hash(shop) && able.every(x => marks[x.id] === x.mark) && Object.keys(marks).every(id => ready.has(id) || past(id)), extra = Object.keys(marks).filter(past).length;
  const miss = bills.filter(x => x.state === 'miss').map(x => ({id: x.id, name: x.w?.name || '', date: x.date, g: x.g, sent: x.sent.on, other: rowOf(x.other), upto: x.upto < x.date ? x.upto : ''}));
  // 끊었다고 하셨고 홈택스 자료로 아직 확인하지 못한 것. sure는 자료에 없어도 끊은 것이 맞다고 하신 것이다. 나중 것부터 준다
  const gone = bills.filter(x => x.state === 'sent').map(x => ({id: x.id, name: x.w?.name || '', date: x.date, g: x.g, on: x.sent.on, sure: !!x.sure})).reverse();

  /* ── 증빙이 없는 입금 ── */
  // 닷새 넘게 지나 끊은 현금영수증은 장부가 그 입금과 견주지 않는다. 같은 금액이 한 달 안에 있으면 이미 끊으신 것으로 보고 말하지 않는다. 받은 그대로 돌려 드린 돈도 판 것이 아니다
  const same = e => placeKey(e.name) + '|' + e.g, outs = byDay(entries.filter(e => e.raws[0]?.kind === 'bank' && e.raws[0].dir === 'out'), same), gave = pairs((d, n) => outs.get(same(d.e))?.get(shift(d.date, n)) || [], BACK);
  // 보낸 분의 이름이 없는 입금과 되돌아온 돈, 사장님 이름의 입금은 손님의 돈이 아닐 수 있다. 가게 매출이라고 답하신 것만 본다
  const bosses = [...new Set([b.data?.prefs?.owner?.boss || '', me.boss || ''])], none = {name: '', memo: ''};
  const odd = e => { const r = e.raws[0]; return quiet(r) || isBack(r) || bosses.some(boss => ownMove(r, none, {boss})); };
  // 세금계산서보다 더 보내신 돈(whole은 그 입금의 전부)은 10만 원부터 말한다. 그보다 적은 것은 배송비나 실비로 본다
  // 답하신 뒤에 남은 돈이 더 커졌으면 보지 못하신 돈이라 다시 여쭌다
  const asOf = (d, g) => { const s = said.get(d.id); return !s || g > s.g ? '' : s.as; };
  const spare = money.filter(d => !d.e.own && !(d.e.open && odd(d.e))).map(d => { const g = rest(d); return {...d, g, as: asOf(d, g), ...(g < d.g ? {whole: d.g} : {})}; }).filter(d => d.g >= (d.whole ? OVER : 1));
  // 돌려 드린 돈 하나와 현금영수증 자료의 한 줄은 저마다 한 입금의 것이다. 아직 답하지 않으신 돈에 먼저 맞춘다. 답하신 것은 이제 말하지 않으니, 헷갈리면 남은 것도 말하지 않는 쪽이다
  const byWay = (...ways) => ways.flatMap(as => spare.filter(d => d.as === as)), held = maybe.filter(d => !d.e.pick), among = (l, days, key) => l.filter(d => days.has(key(d))), keyOut = d => same(d.e), backs = among([...held, ...byWay('')], outs, keyOut);
  gave.near(backs); gave.fill(backs); gave.fill(among(byWay('done', 'own', 'pass'), outs, keyOut));
  // 장부가 현금영수증과 같은 매출인지 여쭙고 있는 돈을 그대로 돌려 드렸으면, 그 현금영수증은 같은 금액을 보낸 다른 분의 것이다
  const freed = new Set(held.filter(gave.has).map(d => d.e.twin)), slips = byDay(entries.filter(e => e.raws[0]?.kind === 'cash' && e.io === 'in' && e.g > 0 && !e.month && !twinOf(e) && (!twins.has(e.id) || freed.has(e.id))), e => e.g), slip = pairs((d, n) => slips.get(d.g)?.get(shift(d.date, n)) || [], SLIP);
  // 끊었다고 하신 뒤에 온 자료에 그 무렵 끊은 것이 있으면 그 돈의 것이다. 답하실 때 이미 있던 것은 다른 분의 돈과 이어져 있던 것이라 그대로 둔다
  const cameOn = new Map(files.map(f => [f.id, f.at ? dayOf(f.at) : ''])), fresh = (d, x) => { const {at} = said.get(d.id); return !!at && x.date >= shift(at, -1) && cameOn.get(x.raws[0].file) > at; }, stay = (...ways) => among(byWay(...ways), slips, d => d.g).filter(d => !gave.has(d));
  slip.near(stay('done'), fresh); slip.near(stay('', 'done')); slip.fill(stay('', 'done', 'pass'));
  const loose = spare.filter(d => !gave.has(d) && !slip.has(d));
  // 같은 이름은 한 번만 견준다
  const met = new Map(), clientOf = ({say, k}) => { const mine = k && (whoOf.get(k) || known.names.find(n => n.no === k)); if (mine) return mine; if (!met.has(say)) met.set(say, known.whos.find(w => [w.name, w.boss].filter(Boolean).some(n => near(n, say, true))) || known.names.find(n => near(n.name, say, true)) || null); return met.get(say); };
  const firm = [], people = [];
  for (const d of loose) { const w = clientOf(d); if ((w || isFirm(d.e.raws[0].name)) && right(d.date) !== 'none') { if (d.g >= 10000 && !d.as) firm.push({...d, w}); } else people.push(d); }
  // 그달과 앞 두 달의 홈택스 자료가 모두 있으면 바로(sure), 아니면 끊을 기한이 있는 달이 된 뒤에 말한다. 두 달 전에 끊은 세금계산서의 돈이 이제 오기도 한다. 끊을 기한이 지난 뒤에 넣은 자료면 그달은 다 온 것이고, 아직이면 돈이 들어온 날보다 뒤에 넣은 자료라야 한다
  const seen = date => [0, -1, -2].every(n => { const m = monthShift(date.slice(0, 7), n), by = billBy(m); return coversBill(hometax, n ? monthEnd(m) : date, nightOf(by < date ? by : date)); });
  const firms = firm.map(d => ({id: d.id, name: d.e.name, date: d.date, g: d.g, ...(d.whole ? {whole: d.whole} : {}), by: billBy(d.date), late: lateRate(d.date, today, b.kinds), no: d.w?.no || '', who: d.w?.id || '', open: !!d.e.open, sure: seen(d.date)})).filter(d => d.late < 2 && (d.sure || today >= monthShift(d.date.slice(0, 7), 1)));

  /* ── 현금영수증 ── */
  const word = mustWord(shop.name, today), must = me.must || (word ? 'guess' : '');
  const cash = {must, word, now: [], old: {n: 0, sum: 0, mark: '', list: []}, upto: files.filter(f => f.kinds?.includes('cash')).map(f => f.to || '').sort().at(-1) || ''};
  if (must !== 'no') {
    // 한 분이 두 주 안에 나눠 보내신 돈은 한 건의 값일 수 있어 더해서 견준다. 그 가운데 이미 끊으신 것도 함께 더한다. 매출이 아니라고 하신 것은 금액에서 빼고 보내신 횟수에는 넣는다. 자주 보내시는 분의 작은 돈은 나눠 보낸 값이 아니다
    // 그대로 돌려 드린 돈은 현금영수증이 있어도 판 값이 아니라 더하지 않는다
    const slipped = entries.filter(e => !e.own && (e.raws.some(r => r.kind === 'cash') || there.get(twinOf(e))?.raws[0]?.kind === 'cash')).flatMap(e => e.raws.filter(r => r.kind === 'bank' && r.dir === 'in').map(r => ({id: r.id, date: r.date, g: r.g, as: said.get(r.id)?.as, e: r}))); gave.fill(slipped);
    const whole = new Map(), given = [...spare.filter(slip.has), ...slipped.filter(d => !gave.has(d))];
    for (const l of index([...people, ...given], d => placeKey(d.e.name)).values()) for (const d of l) { const close = l.filter(x => Math.abs(gap(x.date, d.date)) <= 14); whole.set(d.id, {sum: sum(close, x => (x.as === 'own' ? 0 : x.g)), n: close.length}); }
    for (const d of people) if (!d.as) {
      const w = whole.get(d.id), alone = d.g >= CASH.min;
      if (!alone && (w.sum < CASH.min || w.n > 3)) continue;
      const x = {id: d.id, name: d.e.name, date: d.date, g: d.g, by: shift(d.date, CASH.days), half: shift(d.date, CASH.half), open: !!d.e.open, ...(alone ? {} : {whole: w.sum})};
      if (today <= x.half) cash.now.push(x);
      // 지난 것은 장부에서 가게 매출이라고 답하신 것만 모은다. 아직 안 정하신 것은 장부의 물음이 먼저다
      else if (!x.open && d.date >= (me.cashFrom || '') && d.date >= periodOf(shift(periodOf(today, b.kinds).from, -1), b.kinds).from) { cash.old.n++; cash.old.sum += d.g; cash.old.list.push(x); }
    }
    cash.old.mark = hash(cash.old.list.map(x => [x.id, x.g])); cash.old.list = cash.old.list.sort((x, y) => byDate(y, x)).slice(0, 12);
  }
  // 간이과세자의 지난 매출로 갈리는 해들. 한 해의 7월부터 다음 해 6월까지의 일을 그 앞 해의 매출로 가르니 날짜마다 여쭐 해가 다를 수 있다. 여쭐 것(need)은 적어 두신 세금계산서와 지금 말하는 회사 입금에 걸린 해뿐이고, 세금계산서의 해가 먼저다
  const replied = me.simple || {}, hung = [...wait.map(x => [x.date, x.kind]), ...firms.map(d => [d.date, right(d.date)])].filter(([date]) => kindAt(b.kinds, date) === 'simple').map(([date, kind]) => [simpleSpan(date).base, kind]), need = new Set(hung.filter(([, kind]) => kind === 'ask').map(([base]) => base));
  // 답하신 해는 그 답으로 갈리는 일이 남아 있는 동안 보인다. 못 끊는다고 답하시면 회사 입금은 더 말하지 않지만, 잘못 누르셨으면 거기서 바꾸신다
  const usable = base => Array.from({length: 12}, (_, n) => monthShift(`${Number(base) + 1}-07`, n) + '-01').some(d => kindAt(b.kinds, d) === 'simple' && today <= billLast(d, b.kinds));
  const years = [...new Set([...(simple(b) ? [simpleSpan(today).base] : []), ...need, ...Object.keys(replied).filter(y => usable(y) || hung.some(([base]) => base === y))])].sort().reverse().map(base => ({base, told: replied[base] || '', ask: need.has(base)}));
  // 장부에 선 세금계산서의 돈인데 장부가 따로 매출로 세는 입금. 여러 거래처에 닿은 돈도 몫을 모두 더해 그 입금을 넘지 않는다
  const share = new Map([...tiedRows.values(), ...money].filter(d => there.has(d.id)).map(d => [d.id, d.g])), aside = new Set([...money.filter(d => d.e.own).map(d => d.id), ...vague]), parts = [];
  for (const x of [...issued, ...missed]) if (there.has(x.id)) for (const p of x.parts) if (!aside.has(p.id)) { const g = Math.min(p.g, share.get(p.id)); if (g > 0) { parts.push({id: p.id, to: x.id, g}); share.set(p.id, share.get(p.id) - g); } }
  // 장부가 「같은 매출인가요」라고 여쭙는 것 가운데 여기서 이미 그렇다고 말씀하신 것. 이 돈으로 받으셨다고 이으신 세금계산서와, 끊었다고 하신 돈의 현금영수증이다. 장부에서 따로 판 것이라고 바로잡으셨으면(twinOf) 그 답이 맞다
  const sames = entries.filter(e => twinOf(e) && (tied.get(e.id)?.includes(billAt(e.twin)?.id) || (said.get(e.id)?.as === 'done' && there.get(e.twin)?.raws[0]?.kind === 'cash'))).map(e => ({id: e.id, to: e.twin}));
  // 새로 적으실 세금계산서에 먼저 놓을 날. 7월에 간이과세자가 되셨거나 새 답으로 못 끊게 되셨어도 6월의 일은 7월 10일까지 끊으니, 그동안은 지난달의 마지막 날이다
  const last = shift(today.slice(0, 8) + '01', -1), on = right(today) === 'none' && today <= billBy(last) ? last : today;
  // 화면이 가게 업무에 적으신 것과 견줄 때 함께 볼 장. 다 받았거나, 매출 관리의 건과 이어 통장 앞일(unpaid)에서 뺀 장이다. 틀림없이 같은 돈이라 「오늘」의 줄도 내린 장에는 그 건들의 관리번호(tied)를 적어, 화면이 정한 짝을 다시 풀지 않게 한다. 그 금액으로 자주 끊는 곳인지는 그 장까지 보고 안다. 나머지는 아직 못 받은 장이 있는 거래처와, 금액이 같거나 이름의 머리가 같은 곳의 것만 준다. 「달빛 촬영」이라고만 적으셨으면 이름이 비슷한 다른 거래처의 일일 수도 있다
  const open = [...still, ...left], due = new Set(open.flatMap(x => [x.firm, x.g, x.left])), heads = new Set(headsOf(open.flatMap(x => x.names))), down = new Map(b.money?.lost ? [] : dues.filter(x => noted.get(x)?.sure).map(x => [x.id, noted.get(x).notes.map(v => v.say)]));
  const cleared = [...got, ...dues.filter(mine)].filter(x => down.has(x.id) || due.has(x.firm) || due.has(x.g) || due.has(x.left) || headsOf(x.names).some(h => heads.has(h))).map(x => ({id: x.id, firm: hash(x.firm), names: x.names, date: x.date, due: x.said ? x.due : '', full: x.g, left: x.left, tied: down.get(x.id) || []}));
  const out = {right, on, can: right(on), years, asks: [...need][0] || '', shop, bills, wait, able, batch, mark, file, fine, extra, stale: live && !fine, miss, sent: gone, firms, cash, owed, later, soon, blind, upto, paper: noPaper(b, sales, right), whos: known.whos, names: known.names,
    // 들어올 돈: 끊었거나 끊을 세금계산서에서 아직 안 들어온 것. due는 약속하신 날이고, 없으면 by(끊은 지 한 달)로 어림한다
    unpaid: left.map(x => ({id: x.id, name: x.name, g: x.left, full: x.g, due: x.said ? x.due : '', by: x.due, date: x.date, firm: hash(x.firm), names: x.names, tied: down.get(x.id) || []})).sort((x, y) => (x.by < y.by ? -1 : x.by > y.by ? 1 : 0)), cleared, parts, sames};
  memo.set(b, out);
  return out;
}

module.exports = {CASH, LATE, SMALL, SIMPLE_MIN, PAPER_MAX, billBy, billLast, lateRate, dayName, simpleSpan, mustWord, digits, goodNo, split, ownNo, shopOf, meOf, listOf, hash, rightOf, simple, noPaper, sameRows, pairUp, stand, lines, reach, covers, isFirm, monthLater, find};
