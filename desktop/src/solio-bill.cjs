'use strict';
// 솔리오 장부의 증빙 끊기 갈래(2026-12-24): 세금계산서 적기와 홈택스에 올릴 엑셀, 현금영수증 기한, 못 받은 돈. 접점은 solio-tax-part.cjs, 셈은 solio-bill-find.cjs, 엑셀은 solio-bill-file.cjs, 화면은 renderer/solio-bill.mjs가 맡는다.
// 세금계산서와 현금영수증을 끊는 일은 사람이 홈택스에서 한다. 여기서는 올릴 파일을 만들고, 끊었다고 하신 것을 적어 두었다가 홈택스 자료가 오면 맞춰 본다.
// 적는 것(things): who 거래처, bill 세금계산서(끊으셨으면 sent), cash 현금영수증을 끊으셨거나 넘기신 입금, skip 받으셨거나 미루신 세금계산서.
// 설정(set): file 만들어 둔 엑셀, must와 simple과 cashFrom 답하신 기준, no와 name과 boss 우리 가게.
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {fs} = require('./write-guard.cjs');
const F = require('./solio-bill-find.cjs');
const X = require('./solio-bill-file.cjs');
const {shift} = require('./solio-tax-days.cjs');
const {text, may, KEY, BOOL, WON, DAY, YEAR, one} = require('./solio-tax-takes.cjs');

/* 홈택스의 일괄발급 화면. 로그인하지 않으셨으면 로그인부터 묻는다 */
const BULK = 'https://hometax.go.kr/websquare/websquare.html?w2xPath=/ui/pp/index_pp.xml&tmIdx=46&tm2lIdx=4601000000&tm3lIdx=4601010500';

/* claim은 홈택스의 코드다. 01 영수, 02 청구 */
const takes = {
  who: {id: may(KEY), no: text(20), name: text(80), boss: text(40), mail: text(80)},
  put: {id: may(KEY), who: may(KEY), no: may(text(20)), name: may(text(80)), boss: may(text(40)), mail: may(text(80)), date: DAY, item: text(120), g: WON, added: BOOL, claim: one('02', '01'), due: may(DAY), from: may(KEY)},
  drop: {id: KEY}, file: {mark: KEY}, sent: {mark: KEY, id: may(KEY)}, miss: {id: KEY, ok: BOOL}, same: {id: KEY, row: KEY},
  cash: {id: KEY, g: WON, ans: one('done', 'own')}, pass: {id: KEY, g: WON}, old: {mark: KEY}, paid: {key: KEY, mark: KEY, what: one('got', 'later', 'stop')},
  me: {no: text(20), name: text(80), boss: text(40)}, rule: {must: may(one('yes', 'no')), base: may(YEAR), on: may(BOOL)},
};

const toward = w => { const c = w.charCodeAt(w.length - 1) - 0xac00, t = c >= 0 && c <= 11171 ? c % 28 : 0; return t && t !== 8 ? '으로' : '로'; };
const LACK = {no: '사업자번호를', same: '사업자번호를', name: '상호를', boss: '대표자 이름을', item: '품목을'};

const acts = kit => {
  const {bad} = kit, now = () => kit.clock().getTime();
  const see = a => { const b = kit.book(a); return {b, f: F.find(b)}; };
  /* 화면이 보인 것과 지금이 다르면 보지 못하신 것까지 끊었거나 받았다고 적지 않는다 */
  const moved = () => bad('장부가 그 사이 바뀌었습니다. 다시 보고 눌러 주세요.');
  const billIn = (b, id) => F.listOf(b, 'bill').find(x => x.id === id);
  /* 장부가 매출인지 여쭙고 있는 입금이면 그 물음에도 함께 답한다(biz 가게 매출, own 매출이 아님). 접점에 답하는 길(w.answer)이 없거나 이제 여쭙지 않는 입금이면 여기에만 적고 거짓을 준다. 그때는 화면이 장부에서도 정하시라고 말한다 */
  const answer = (w, id, v) => !!w.answer && w.answer(id, v) !== false;
  const passed = (x, as) => ({as, at: kit.today(), g: x.g, date: x.date});
  /* 엑셀을 모두 적는다. 하나라도 못 적으면 이번에 적은 것을 거둔다. 일부만 남으면 다시 누르실 때 같은 세금계산서가 든 엑셀이 둘이 된다 */
  function write(a, list) {
    const made = [];
    try { for (const x of list) made.push(kit.save(a, x.name + '.xlsx', x.bytes)); } catch (e) { for (const p of made) try { fs.rmSync(p, {force: true}); } catch { /* 지우지 못해도 까닭은 앞의 것이다 */ } throw e; }
    return made.map(p => path.basename(p));
  }
  /* 홈택스의 칸에 들어가는 글만 적어 둔다. 넘치면 자르지 않고 말씀드린다 */
  const word = (v, k, name) => { const s = X.plain(v); if (X.widthOf(s) > X.LONG[k]) throw bad(`${name} 한글 ${X.LONG[k] / 2}자까지 적을 수 있습니다.`); return s; };
  /* 홈택스 자료에서 안 거래처. 대표자 이름과 메일은 여기에 적을 수 있는 꼴일 때만 옮기고 아니면 비워 둔다. 화면에 보이지 않는 칸 때문에 거래처를 고르지 못하시면 안 된다 */
  const fromFile = x => ({...x, boss: X.good(x.boss, 'boss') ? x.boss : '', mail: X.goodMail(x.mail) ? x.mail : ''});
  /* 거래처 하나를 꼴에 맞게 다듬는다. own: 이미 적어 둔 거래처를 고칠 때 그 거래처 */
  function whoOf(v, f, own = null) {
    const no = F.digits(v.no), name = word(v.name, 'name', '상호는'), boss = word(v.boss, 'boss', '대표자 이름은'), mail = String(v.mail || '').trim();
    if (!name) throw bad('거래처의 상호를 적어 주세요.');
    if (!/^\d{10}$/.test(no)) throw bad('사업자번호 열 자리를 적어 주세요.');
    if (!F.goodNo(no)) throw bad('사업자번호가 맞지 않습니다. 한 자리씩 다시 확인해 주세요.');
    if (no === f.shop.no) throw bad('우리 가게의 사업자번호입니다. 거래처의 번호를 적어 주세요.');
    if (mail && !X.goodMail(mail)) throw bad('메일 주소를 다시 확인해 주세요.');
    const twin = f.whos.find(w => w.no === no && w.id !== own?.id);
    if (twin) throw bad(`이 번호는 「${twin.name}」${toward(twin.name)} 이미 적어 두셨습니다.`);
    return {id: own?.id || randomUUID(), no, name, boss, mail, made: own?.made || now()};
  }

  return {
    /* 거래처 적기와 고치기. 칸에 적힌 그대로 적는다. 메일을 비우시면 빈 것으로 적힌다 */
    who(a, {id, ...v}) {
      const {b, f} = see(a), own = id === undefined ? null : F.listOf(b, 'who').find(w => w.id === id);
      if (id !== undefined && !own) throw moved();
      const w = whoOf(v, f, own);
      return {id: w.id, undo: kit.put(a, 'who', w.id, w)};
    },
    /* 세금계산서 적기와 고치기. who는 적어 둔 거래처의 열쇠거나 홈택스 자료에서 안 거래처의 번호(no:열 자리)이고, 없으면 함께 적으신 거래처를 새로 적는다. from은 이 세금계산서로 받으신 통장 입금이다 */
    put(a, {id, who, date, item, g, added, claim, due = '', from, ...v}) {
      const {b, f} = see(a), today = kit.today(), was = id === undefined ? null : f.wait.some(x => x.id === id) && billIn(b, id);
      if (id !== undefined && !was) throw bad('이미 끊으셨거나 지운 세금계산서입니다.');
      if (date > today) throw bad('앞날의 날짜로는 끊을 수 없습니다. 일을 마치신 날을 적어 주세요.');
      const kind = f.right(date);
      if (kind === 'none') throw bad('이 날짜에는 세금계산서를 끊을 수 없는 간이과세자입니다. 손님께는 현금영수증을 끊어 주세요.');
      if (!g) throw bad('금액을 숫자로 적어 주세요.');
      if (due && due < date) throw bad('받기로 한 날을 다시 골라 주세요.');
      const deposit = from === undefined ? null : f.firms.find(x => x.id === from);
      if (from !== undefined && !deposit && was?.from !== from) throw moved();
      const met = who?.startsWith('no:') ? f.names.find(x => 'no:' + x.no === who) : null, had = who && !met ? f.whos.find(x => x.id === who) : null;
      if (who && !had && !met) throw bad('거래처를 골라 주세요.');
      const w = had || whoOf(met ? fromFile(met) : v, f);
      // 품목을 비우시면 그 거래처에 마지막으로 적으신 품목을 쓴다
      const what = word(item, 'item', '품목은') || word((had || met)?.item || '', 'item', '품목은');
      if (!what) throw bad('무슨 일이었는지 품목을 적어 주세요.');
      const {supply, vat} = F.split(g, {added, free: kind === 'free'});
      // on은 처음 적으신 날, paidOn은 받으셨다고(영수) 적으신 날이다. 그 뒤에 온 돈은 다른 장에 먼저 맞춘다
      // 홈택스 자료에 이미 있는 같은 날 같은 금액의 줄(seen)은 다른 장으로 보고, 솔리오에 이미 적으신 것(again)과 함께 두 번 적으신 것은 아닌지 화면에서 여쭌다
      const seen = F.sameRows(b.data.read, {no: w.no, date, supply, vat}).map(r => r.id), again = f.bills.some(x => x.id !== was?.id && x.no === w.no && x.date === date && x.supply === supply && x.vat === vat), link = from || was?.from || '';
      const x = {id: was?.id || randomUUID(), who: w.id, date, item: what, supply, vat, added, claim, due: claim === '01' ? '' : due, made: was?.made || now(), on: was?.on || today, ...(claim === '01' ? {paidOn: was?.claim === '01' ? was.paidOn || was.on : today} : {}), ...(seen.length ? {seen} : {}), ...(link ? {from: link} : {})};
      return {id: x.id, by: F.billBy(date), g: supply + vat, twin: seen.length > 0, again, undo: kit.many(a, to => { if (!had) to.put('who', w.id, w); to.put('bill', x.id, x); if (deposit?.open) answer(to, from, 'biz'); })};
    },
    drop(a, {id}) {
      const {b, f} = see(a);
      if (!billIn(b, id)) throw bad('이미 지운 세금계산서입니다.');
      if (!f.wait.some(x => x.id === id)) throw bad('이미 끊으신 세금계산서입니다. 취소하시려면 홈택스에서 수정세금계산서를 끊어 주세요.');
      return {undo: kit.put(a, 'bill', id, undefined)};
    },
    /* 홈택스에 올릴 엑셀을 만들고, 그 폴더와 홈택스를 연다. 올려서 끊는 일은 사장님이 하신다. 만들어 둔 엑셀이 지금 목록과 같으면 새로 만들지 않고 다시 열기만 한다 */
    async file(a, {mark}) {
      const f = F.find(kit.done(a)), list = f.able, short = list.map(x => [x, X.lacks(x, f.shop)]).find(([, l]) => l.length);
      if (!list.length) throw bad('엑셀로 올릴 세금계산서가 없습니다.');
      if (f.mark !== mark) throw moved();
      if (short) throw bad(short[1][0].startsWith('my') ? '우리 가게의 사업자번호와 상호, 대표자 이름을 먼저 적어 주세요.' : `「${short[0].name}」의 ${LACK[short[1][0]]} 먼저 적어 주세요.`);
      const dir = kit.folder(a), again = f.fine && !f.extra && f.file.names.every(n => fs.existsSync(path.join(dir, n)));
      const names = again ? f.file.names : write(a, X.files(list, f.shop, kit.clock()));
      const undo = again ? undefined : kit.set(a, 'file', {madeAt: now(), names, shop: F.hash(f.shop), marks: Object.fromEntries(list.map(x => [x.id, x.mark]))});
      // 폴더를 여는 사이에 로그인이 바뀌었으면 홈택스 화면을 띄우지 않는다
      const opened = await kit.show(path.join(dir, names[0]));
      if (!kit.same(a)) return null;
      const web = await kit.browse(BULK);
      return kit.same(a) ? {file: names[0], files: names.length, n: list.length, again, opened, web, ...(undo ? {undo} : {})} : null;
    },
    /* 홈택스에서 끊었다고 하신 것. id를 주면 그 한 장이고, 없으면 엑셀에 담긴 모두다(엑셀이 없는 면세사업자는 적어 두신 계산서 모두). 금액과 영수나 청구(claim)는 화면과 엑셀에 보인 값으로 굳힌다. 돈이 먼저 들어온 것은 청구로 적으셨어도 영수로 끊으신 것이다 */
    sent(a, {mark, id}) {
      const {b, f} = see(a), list = id === undefined ? f.batch : f.wait.filter(x => x.id === id && x.kind !== 'none');
      if (!list.length || f.mark !== mark) throw moved();
      return {n: list.length, undo: kit.many(a, w => { for (const x of list) w.put('bill', x.id, {...billIn(b, x.id), supply: x.supply, vat: x.vat, sent: {on: kit.today(), at: now(), no: x.no, claim: x.claim}}); })};
    },
    /* 끊었다고 하신 것을 다시 보신 답. ok: 홈택스 자료에는 없지만 끊은 것이 맞다. 아니면 끊을 목록으로 되돌린다 */
    miss(a, {id, ok}) {
      const {b, f} = see(a), x = f.bills.find(y => y.id === id);
      if (x?.state !== 'miss' && (ok || x?.state !== 'sent')) throw moved();
      const {sent, sure, ...rest} = billIn(b, id);
      return {undo: kit.put(a, 'bill', id, ok ? {...rest, sent, sure: kit.today()} : rest)};
    },
    /* 홈택스 자료에 있는 그 장(row)이 이 세금계산서다. 날짜를 바꿔 끊으셨거나, 이미 끊으신 것을 한 번 더 적으신 때다 */
    same(a, {id, row: seen}) {
      const {b, f} = see(a), row = f.miss.find(y => y.id === id)?.other || f.wait.find(y => y.id === id)?.twin;
      if (row?.id !== seen) throw moved();
      return {date: row.date, undo: kit.put(a, 'bill', id, {...billIn(b, id), same: row.id})};
    },
    /* 증빙이 없던 입금. done: 현금영수증을 끊었다, own: 매출이 아니다 */
    cash(a, {id, g, ans}) {
      const {f} = see(a), x = [...f.cash.now, ...f.cash.old.list].find(y => y.id === id);
      if (x?.g !== g) throw moved();
      let told = false;
      const undo = kit.many(a, w => { w.put('cash', id, passed(x, ans)); if (x.open || ans === 'own') told = answer(w, id, ans === 'own' ? 'own' : 'biz'); });
      return {told, undo};
    },
    /* 회사가 보낸 돈이지만 세금계산서를 적지 않고 넘기신 것 */
    pass(a, {id, g}) { const x = see(a).f.firms.find(y => y.id === id); if (x?.g !== g) throw moved(); return {undo: kit.put(a, 'cash', id, passed(x, 'pass'))}; },
    /* 기한이 많이 지난 입금은 이제 말하지 않는다. 아직 열흘이 안 지난 것은 그대로 말한다 */
    old(a, {mark}) { const {old} = see(a).f.cash; if (!old.n || old.mark !== mark) throw moved(); return {undo: kit.set(a, 'cashFrom', shift(kit.today(), -F.CASH.half))}; },
    /* 못 받은 돈. got: 받았다, later: 이레 뒤에 다시, stop: 그만 알린다. 화면에서 보신 세금계산서에만 적고, 새로 끊으신 것은 다시 알린다. 그때까지 들어와 있던 돈(parts)을 함께 적어, 뒤에 셀 때 다른 장의 돈으로 옮겨 가지 않게 한다 */
    paid(a, {key, mark, what}) {
      const {f} = see(a), o = [...f.owed, ...f.later].find(x => x.key === key && x.mark === mark);
      if (!o) throw moved();
      const one = {state: what, at: kit.today(), ...(what === 'later' ? {until: shift(kit.today(), 7)} : {})};
      return {undo: kit.many(a, w => { for (const x of o.list) w.put('skip', x.id, {...one, parts: x.parts.map(p => ({id: p.id, g: p.g}))}); })};
    },
    /* 세금계산서에 적힐 우리 가게. 홈택스 파일에서 이미 안 번호는 바꾸지 않는다 */
    me(a, {no, name, boss}) {
      const known = F.ownNo(kit.book(a)), n = F.digits(no), s = word(name, 'name', '상호는'), p = word(boss, 'boss', '대표자 이름은');
      if (!known && !F.goodNo(n)) throw bad('사업자번호가 맞지 않습니다. 한 자리씩 다시 확인해 주세요.');
      if (!s || !p) throw bad('상호와 대표자 이름을 적어 주세요.');
      return {undo: kit.many(a, w => { if (!known) w.set('no', n); w.set('name', s); w.set('boss', p); })};
    },
    /* 무엇을 끊으시는지를 가르는 답. 처음에는 「오늘」의 줄에서 하나씩 답하시고, 바꾸실 때는 장부에서 함께 고치신다.
       must: 현금영수증 의무발행 업종인가. base와 on: 간이과세자의 그해(base) 매출이 세금계산서를 끊을 만큼이었는가. 매출은 해가 바뀌면 다시 여쭌다 */
    rule(a, {must, base, on}) {
      const {b, f} = see(a), told = F.meOf(b).simple;
      if (!must && !base || base && on === undefined) throw bad('다시 골라 주세요.');
      if (base && !told?.[base] && !f.years.some(y => y.base === base) && !f.wait.some(x => x.base === base)) throw moved();
      return {undo: kit.many(a, w => { if (must) w.set('must', must); if (base) w.set('simple', {...told, [base]: on ? 'yes' : 'no'}); })};
    },
  };
};

/* 화면에 줄 값. 화면에서 쓰는 것만 넘긴다. unpaid는 한 해 갈래(year)가 통장 앞일을 볼 때와, 화면이 가게 업무에 적으신 것과 견줄 때(renderer/solio-tax-once.mjs) 읽는다. cleared는 그 화면만 읽는다 */
function snap(b) {
  const f = F.find(b), last = F.listOf(b, 'bill').reduce((m, x) => (!m || x.made >= m.made ? x : m), null), {base} = F.simpleSpan(b.today), told = F.meOf(b).simple?.[base];
  return {
    day: F.dayName(b.today), on: f.on, can: f.can, asks: f.asks, years: f.years, paper: f.paper, rule: {...F.CASH, bill: F.LATE, small: F.SMALL, simple: F.SIMPLE_MIN, paper: F.PAPER_MAX, once: X.MAX},
    shop: f.shop, fixed: !!F.ownNo(b), whos: f.whos.map(({id, no, name, boss, mail, item}) => ({id, no, name, boss, mail, item})), names: f.names.slice(0, 60).map(({no, name, item}) => ({no, name, item})), added: last?.added !== false, simple: F.simple(b) ? {base, told: told || ''} : null,
    wait: f.wait.map(({mark, mail, ...x}) => ({...x, lack: x.kind === 'tax' || x.kind === 'ask' ? X.lacks(x, f.shop) : []})), mark: f.mark, file: f.fine ? {name: f.file.names[0], n: f.file.names.length, extra: f.extra} : null, stale: f.stale,
    miss: f.miss, sent: f.sent, firms: f.firms, cash: f.cash, owed: f.owed, later: f.later, soon: f.soon, blind: f.blind, upto: f.upto, unpaid: f.unpaid, cleared: f.cleared,
  };
}

/* 장부가 같은 매출을 두 번 세거나 두 번 여쭙지 않게 알려 주는 것. splits는 이미 매출로 센 세금계산서를 나눠 받은 입금과 그 몫, sames는 여기서 이미 같은 매출이라고 말씀하신 입금과 그 증빙이다 */
const splits = b => F.find(b).parts, sames = b => F.find(b).sames;
/* 솔리오에서 끊었다고 하신 장 가운데 홈택스 파일의 줄로 바뀐 것 */
const moves = b => F.find(b).bills.filter(x => x.row).map(x => ({from: 'bill:' + x.id, to: x.row.id}));

module.exports = {key: 'bill', takes, acts, lines: F.lines, splits, sames, moves, snap, BULK};
