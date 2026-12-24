'use strict';
// 솔리오 장부 시험에 쓰는 지어낸 가게. 씨앗(seed)이 같으면 같은 가게고, size가 크면 거래가 많다. 이름, 번호, 금액은 모두 만든 값이다.
// 일부러 금액의 가짓수를 줄여, 금액이 같은 거래와 증빙이 자주 겹치게 한다. 어긋나기 쉬운 자리(취소, 두 파일, 합계와 건별, 유형 전환)를 고르게 섞는다.
const DAY = 86400000;
function world(seed, size = 1) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const rnd = n => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s % n; }, one = list => list[rnd(list.length)], yes = p => rnd(100) < p;
  const pad = n => String(n).padStart(2, '0'), base = Date.UTC(2025, 9, 1);
  const wide = yes(30), first = wide ? 0 : 270, span = wide ? 440 : 100;
  const day = () => new Date(base + (first + rnd(span)) * DAY).toISOString().slice(0, 10), near = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + (rnd(2 * n + 1) - n) * DAY).toISOString().slice(0, 10), after = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + rnd(n + 1) * DAY).toISOString().slice(0, 10);
  const time = () => (yes(70) ? pad(8 + rnd(13)) + ':' + pad(rnd(60)) : '');
  const G = [11000, 22000, 33000, 55000, 110000, 220000, 330000, 550000, 1100000], won = () => (yes(75) ? one(G) : (1 + rnd(400)) * 550);
  const PEOPLE = ['박가상', '최가상', '이가상', '정가상', '한가상'], SHOPS = ['만든상회', '만든문구', '알파상사', '앨범공방', '만든빌딩', '스튜디오101', '한빛유통'], SPEND = [['만든주유소', '일반'], ['만든식당', '일반'], ['쿠팡', '일반'], ['만든꽃집', '일반'], ['만든택배', '일반'], ['카카오T택시', '일반'], ['네이버광고', '일반'], ['ADOBE', '해외'], ['GS25 만든점', '일반'], ['만든상회', '간이'], ['만든화재보험', '면세']];
  const CARDS = ['신한카드', '삼성카드', '현대카드', '비씨카드', '국민카드', '', '네이버페이', '토스페이먼츠'];
  const no = name => { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 100000; return '2222' + (22 + (h % 50)) + String(h).padStart(5, '0'); }, raws = [], put = r => { raws.push(r); return r; };
  let n = 0; const id = k => k + ':' + (n++).toString(36) + (seed % 97);
  const k = () => Math.max(1, rnd(9 * size));
  const opt = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  // 계산서
  for (const kind of ['io', 'ii']) for (let i = k(); i > 0; i--) {
    const free = yes(8), supply = Math.round(won() / 1.1), vat = free || yes(5) ? 0 : Math.round(supply / 10), name = one(kind === 'io' ? [...SHOPS, ...PEOPLE] : [...SHOPS, '만든주유소', '만든모터스']), sign = yes(8) ? -1 : 1;
    put(opt({id: id(kind), kind, date: day(), time: '', name, no: no(name), ap: 'T' + n, g: sign * (supply + vat), supply: sign * supply, vat: sign * vat, item: yes(20) ? '차량 정비' : '물건', free: free || undefined, mix: yes(4) || undefined, src: 'inv' + kind, file: 'f-' + kind, line: n}));
  }
  // 사업용 카드와 지출증빙
  const buys = [];
  for (let i = k() * 2; i > 0; i--) {
    const [name, sort] = one(SPEND), g = won(), cash = yes(15), r = put(opt({id: id('biz'), kind: 'biz', date: day(), time: time(), name, no: sort === '해외' ? '' : yes(80) ? no(name) : undefined, card: yes(60) ? one(CARDS) : '', ap: yes(60) ? String(30000000 + n) : '', g, vat: yes(70) ? (sort === '면세' ? 0 : Math.round(g / 11)) : undefined, type: sort === '간이' ? 'simple' : sort === '면세' ? 'free' : yes(50) ? 'normal' : undefined, deduct: yes(50) ? one(['yes', 'yes', 'no']) : undefined, cash: cash || undefined, trade: '', src: one(['b1', 'b1', 'b2']), file: 'f-biz', line: n}));
    buys.push(r);
    if (yes(12)) put({...r, id: id('biz'), src: r.src === 'b1' ? 'b2' : 'b1', date: near(r.date, 0), ...(yes(50) ? {vat: undefined} : {}), ...(yes(50) ? {deduct: undefined} : {}), file: 'f-biz2'});
    if (yes(12)) put({...r, id: id('biz'), g: -(yes(70) ? r.g : Math.round(r.g / 2)), vat: r.vat === undefined ? undefined : -(yes(70) ? r.vat : Math.round(r.vat / 2)), date: after(r.date, 20), ap: yes(50) ? r.ap : yes(50) ? '' : String(40000000 + n)});
  }
  if (yes(20)) for (const cash of [false, true]) if (yes(60)) { const m = one(raws.filter(r => r.kind === 'biz')).date.slice(0, 7), g = won() * (1 + rnd(9)); for (const src of yes(30) ? ['m1', 'm2'] : ['m1']) put(opt({id: id('biz'), kind: 'biz', date: m + '-01', time: '', month: m, name: '합계', card: yes(40) ? one(CARDS) : '', g, vat: yes(50) ? Math.round(g / 11) : undefined, cash: cash || undefined, count: 5, src, file: 'f-m', line: n})); }
  // 매출: 카드와 현금영수증
  const sold = [], via = yes(25) ? ['', '대행'] : [''];
  for (const kind of ['card', 'card', 'cash']) for (let i = k() * 2; i > 0; i--) {
    const g = won(), zero = yes(5), free = !zero && yes(5), r = put(opt({id: id(kind), kind, date: day(), time: time(), name: '', card: kind === 'card' ? one(CARDS) : '', ap: yes(65) ? String(10000000 + n) : '', g, vat: zero ? undefined : free ? 0 : yes(40) ? Math.round(g / 11) : undefined, zero: zero || undefined, free: free || undefined, fee: kind === 'card' && yes(25) ? Math.round(g * .015) : undefined, via: kind === 'card' ? one(via) || undefined : undefined, src: one(['s1', 's1', 's1', 's2']), file: 'f-' + kind, line: n}));
    sold.push(r);
    if (yes(12)) put({...r, id: id(kind), src: r.src === 's1' ? 's2' : 's1', date: near(r.date, 1), ...(yes(50) ? {ap: ''} : {}), ...(yes(50) ? {card: ''} : {}), file: 'f-' + kind + '2'});
    if (yes(14)) put(opt({...r, id: id(kind), g: -(yes(60) ? g : Math.round(g / 2)), vat: r.vat === undefined ? undefined : -(yes(80) ? r.vat : Math.round(r.vat / 2)), fee: undefined, date: after(r.date, 12), ap: yes(50) ? r.ap : yes(50) ? '' : String(20000000 + n)}));
  }
  if (yes(20)) { const pack = sold.filter(r => r.kind === 'card'), m = pack.length && one(pack).date.slice(0, 7); if (m) for (const r of pack.filter(x => x.date.startsWith(m))) put({...r, id: id('card'), src: 's9', ap: '', file: 'f-copy'}); }
  if (yes(35)) for (let i = 1 + rnd(3); i > 0; i--) {
    const kind = yes(75) ? 'card' : 'cash', pool = sold.filter(r => r.kind === kind), m = (one(pool.length ? pool : sold) || {date: day()}).date.slice(0, 7), here = pool.filter(r => r.date.startsWith(m)), card = kind === 'card' ? one([...CARDS, '', '', '전체']) : '', of = here.filter(r => !card || card === '전체' || r.card === card), g = yes(60) && of.length ? of.reduce((x, r) => x + r.g, 0) : won() * (1 + rnd(12)), v = kind === 'card' ? one(['', '', '모두', ...via]) : '';
    for (const src of yes(25) ? ['t1', 't2'] : ['t1']) put(opt({id: id(kind), kind, date: m + '-01', time: '', month: m, name: '', card, g, vat: yes(30) ? Math.round(g / 11) : undefined, fee: yes(15) ? Math.round(g * .02) : undefined, count: of.length || 4, via: v || undefined, src, file: 'f-t', line: n}));
  }
  if (yes(12)) { const r = one(sold), here = sold.filter(x => x.kind === r.kind && x.date === r.date); put(opt({id: id(r.kind), kind: r.kind, date: r.date, time: '', sum: true, name: '', card: yes(50) ? r.card : '', g: here.reduce((x, y) => x + y.g, 0) + (yes(40) ? 5500 : 0), count: here.length, src: 'd1', file: 'f-d', line: n})); }
  // 통장
  const bank = (date, dir, g, name, memo = '', acct = one(['111', '111', '222'])) => g > 0 && put({id: id('bank'), kind: 'bank', date, time: time(), name, memo, dir, g, left: 0, acct, src: 'k1', file: 'f-bank', line: n});
  for (const r of raws.filter(x => x.kind === 'io' && x.g > 0)) if (yes(50)) bank(near(r.date, 25), 'in', r.g, yes(60) ? r.name : one([...PEOPLE, '입금']));
  for (const r of raws.filter(x => x.kind === 'ii' && x.g > 0)) if (yes(50)) bank(near(r.date, 25), 'out', r.g, yes(60) ? r.name : one([...PEOPLE, '이체']));
  for (const r of sold) if (r.kind === 'card' ? yes(40) : yes(35)) bank(after(r.date, r.kind === 'card' ? 4 : 1), 'in', r.kind === 'card' ? Math.round(r.g * (r.fee ? 1 : .985)) - (r.fee || 0) : r.g, r.kind === 'card' ? one([(r.card || '신한카드') + (yes(40) ? '매출' : ''), 'KICC 정산대금', 'BC0123456']) : one(PEOPLE));
  for (const r of buys) { if (yes(10)) bank(after(r.date, 3), 'out', r.g, yes(50) ? r.name : '체크카드', yes(50) ? r.name : ''); if (yes(6)) bank(after(r.date, 14), 'in', r.g, r.name + ' 취소'); }
  for (let i = k(); i > 0; i--) bank(day(), 'in', won(), one([...PEOPLE, ...PEOPLE, ...SHOPS, '김가상', '예금이자', '본인', '내 통장', '소상공인지원금', '대출실행', '인터넷이체', '부가세환급', '만든 저축은행']), yes(10) ? '적금 만기' : '');
  for (let i = k(); i > 0; i--) bank(day(), 'out', won(), one([...PEOPLE, ...SHOPS, '김가상', '신한카드', '만든화재보험', '국세', '부가세', 'KT', '월세', 'ATM출금', '생활비', '알바 급여', '카드수수료', '대출이자', '쿠팡']), yes(10) ? '2기 예정' : '');
  if (yes(50)) { const d = one(['2026-10-26', '2026-10-25', '2026-04-27', '2026-07-24']); bank(d, 'out', won(), one(['부가세', '국세', '세무서'])); }
  if (yes(40)) { const d = day(), g = won(), w = one(['내 통장', '김가상', '본인', '박가상']); bank(d, 'out', g, w, '', '111'); bank(d, 'in', g, one([w, '이체', '박가상']), '', '222'); }
  const pays = Array.from({length: rnd(3)}, (_, i) => { const pay = one([100000, 300000, 550000]), a = Math.floor(pay * 3 / 1000) * 10; return {id: 'p' + i, name: one(PEOPLE), work: yes(50) ? '편집' : '', pay, state: 'sent', date: day(), send: pay - a - Math.floor(a / 100) * 10}; });
  for (const p of pays) if (yes(70)) bank(near(p.date, 4), 'out', p.send, yes(60) ? p.name : '이체');
  const manual = Array.from({length: rnd(3)}, (_, i) => ({id: 'm' + i, io: yes(60) ? 'in' : 'out', date: day(), name: one(['현금 매출', '시장 재료']), g: won()}));
  const mails = Array.from({length: rnd(3)}, (_, i) => { const b = yes(60) && buys.length ? one(buys) : null; return {id: 'mail:' + i, kind: 'mail', date: b ? near(b.date, 2) : day(), g: b ? b.g : won(), name: one(['ADOBE', '만든구독'])}; });
  const kinds = yes(70) ? 'normal' : yes(50) ? 'simple' : yes(40) ? 'free' : [{from: '', kind: one(['simple', 'normal'])}, {from: one(['2026-01-01', '2026-07-01']), kind: one(['normal', 'simple'])}];
  const me = yes(85) ? {boss: '김가상', name: '만든사진관'} : {boss: '', name: ''};
  // 파일은 모두 같은 줄 열쇠를 다시 쓰지 않는다. 비어 있는 칸은 없는 칸으로 둔다
  return {seed, rnd, one, yes, data: {raws: raws.map(opt).filter(r => r.g), pays, manual, mails, me, kinds}};
}
module.exports = {world};
