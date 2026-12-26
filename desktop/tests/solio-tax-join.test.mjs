// 솔리오 장부에 붙은 다섯 갈래(종이 영수증, 급여, 세금계산서, 종합소득세, 한 해 세금)가 한 장부에서 함께 설 때를 본다. 갈래마다의 셈은 저마다의 시험이 보고,
// 여기서는 앱에 붙은 그대로 띄워 서로 같은 금액을 말하는지, 「오늘」이 붐비지 않는지, 켜기만 한 가게에 흔적을 남기지 않는지를 본다. 자료는 모두 지어낸 값이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { PARTS, createFront, validatePage } from '../renderer/solio-tax-part.mjs';
import { validateItem } from '../renderer/solio-today-list.mjs';
import { giveSay, kindOf } from '../renderer/solio-today-deck.mjs';
import { taxRows } from '../renderer/solio-tax-today.mjs';
import { onlyOnce, matchNotes } from '../renderer/solio-tax-once.mjs';
const require = createRequire(import.meta.url);
const F = require('./helpers/solio-tax-files.cjs'), { place, later } = require('./helpers/solio-tax-place.cjs');
const { runLedger } = require('../src/revenue-ledger.cjs'), { readToday } = require('../src/revenue-today.cjs');
import { createTaxBookView } from '../renderer/solio-tax-book-view.mjs';
import { createTaxCtl } from '../renderer/solio-tax-ctl.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const pad = n => String(n).padStart(2, '0'), day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 10); }, ok = r => { assert.equal(r?.ok, true, r?.message); return r; };
const seat = () => ({ fields: {}, mem: {}, given: {}, failed: {}, map: {}, order: [], result: null, cells: {}, opened: '', way: '' });
/* 한 해 동안 카드로 팔고 월세를 낸 가게. 11월에 중간예납도 냈다 */
async function year(t, more = []) {
  const x = place(t, { at: day('2026-12-28') }), card = [], ii = [], bank = [['2026-11-30 15:00', '국세 종합소득세', 400000, 0], ...more]; let left = 9e6;
  for (let m = 1; m <= 12; m++) { for (const d of [4, 11, 18, 25]) { const g = 1320000 + m * 11000; card.push([`2026-${pad(m)}-${pad(d)}`, '12:00:00', '만든카드', String(1000 + m * 100 + d), g]); bank.push([`2026-${pad(m)}-${pad(d + 2)} 09:00`, '만든카드', 0, g]); } ii.push([`2026-${pad(m)}-05`, 'R' + m, '555-55-55555', '온누리빌딩', 700000, 70000, '임대료']); bank.push([`2026-${pad(m)}-06 10:00`, '온누리빌딩', 770000, 0]); }
  bank.sort((a, b) => (a[0] < b[0] ? -1 : 1)); const rows = bank.map(([at, name, out, inn]) => [at, name, out, inn, left += inn - out]);
  ok(await x.act('drop', { paths: [x.put('카드.csv', F.csv(F.cardSales(card))), x.put('계산서.csv', F.csv(F.invoices('ii', ii))), x.put('통장.csv', F.csv(F.bank(rows)))] }));
  x.front = createFront(PARTS); x.see = async at => { if (at) x.at = day(at); const s = await x.tax.snapshot(); return { s, ...s.parts, due: k => s.parts.year.dues.find(v => v.key === k), rows: [...taxRows(s, seat()), ...x.front.rows(s, seat())] }; };
  return x;
}

test('켜서 보기만 한 가게에는 갈래마다 무엇도 남지 않는다', async t => {
  const x = place(t), ud = path.join(x.dir, 'ud'); await x.tax.snapshot(); await x.tax.ledger({}); await new Promise(r => setTimeout(r, 120));
  assert.deepEqual(fs.existsSync(ud) ? fs.readdirSync(ud, { recursive: true }).filter(n => fs.statSync(path.join(ud, n)).isFile() || !/^(?:BillingAssistant(?:[\\/][^\\/]+(?:[\\/]Tax)?)?)$/.test(n)) : [], []);
});
test('가게 돈에 서는 갈래는 「보기」로 열 판이 있고, 판이 있는 갈래는 이름이 저마다 다르다', () => {
  for (const p of PARTS) if (p.shop) assert.equal(typeof p.page, 'function', p.key);
  assert.equal(new Set(PARTS.map(p => p.name)).size, PARTS.length);
});
test('손으로 적으신 일과 세금계산서는 거래처와 금액과 때를 보고 한 건에 한 장씩, 되도록 많이 짝짓는다', () => {
  const G = 330000, bill = (date, name = '(주)달빛상사', left = G) => ({ firm: name, names: [name], date, due: '', g: G, left, shown: left > 0 }), note = ([say, date = '']) => ({ say, g: G, sale: G, date, due: '' });
  // 끊은 날마다 같은 일로 본 건의 글. 짝이 없으면 빈칸이다
  const met = (notes, bills) => { const l = bills.map(v => (typeof v === 'string' ? bill(v) : v)), m = matchNotes(notes.map(note), l); return l.map(x => (m.get(x)?.sure ? m.get(x).notes.map(n => n.say).join('+') : '')); };
  // 달마다 같은 금액을 다음 달 10일에 끊는 곳. 끊은 날과 하신 날이 가까운 것만 보면 9월 일의 장이 10월 일로 읽혀 한 달씩 밀린다
  for (const [notes, dates] of [
    [[['달빛 9월 촬영', '2026-09-05'], ['달빛 10월 촬영', '2026-10-05']], ['2026-10-10', '2026-11-10']], [[['달빛 9월 촬영', '2026-09-20'], ['달빛 10월 촬영', '2026-10-02']], ['2026-10-10', '2026-11-10']],
    [[['달빛 8월 촬영', '2026-08-25'], ['달빛 9월 촬영', '2026-09-08'], ['달빛 10월 촬영', '2026-10-06']], ['2026-09-10', '2026-10-10', '2026-11-10']], [[['달빛 11월 촬영', '2026-11-05'], ['달빛 12월 촬영', '2026-12-05']], ['2026-12-10', '2027-01-10']],
    [[['달빛 9월 촬영', '2026-09-25'], ['달빛 10월 촬영', '2026-10-02']], ['2026-10-05', '2026-10-31']], [[['달빛 9월 촬영'], ['달빛 10월 촬영']], ['2026-10-05', '2026-10-31']]]) for (const l of [notes, notes.toReversed()]) assert.deepEqual(met(l, dates), notes.map(n => n[0]), JSON.stringify(l));
  assert.deepEqual(met([['달빛 촬영', '2026-09-05'], ['달빛 촬영', '2026-10-05']], ['2026-10-10', '2026-11-10']), ['달빛 촬영', '달빛 촬영']);
  // 글에 적으신 달의 해는 적어 두신 날에서 가장 가까운 해다. 여섯 달 앞의 장은 「12월 촬영」이 아니고, 달이 바뀌기 며칠 앞에 미리 끊은 장은 같은 일이다
  for (const [say, date, on, same] of [['달빛 12월 촬영', '2026-12-05', '2026-06-30', 0], ['달빛 1월 촬영', '2027-01-05', '2026-07-31', 0], ['달빛 12월 촬영', '2027-01-04', '2026-12-31', 1], ['달빛 12월 촬영', '2027-01-04', '2027-01-10', 1], ['달빛 1월 촬영', '2027-01-04', '2026-12-31', 1], ['달빛 10월 촬영', '2026-10-02', '2026-09-30', 1], ['달빛 10월 촬영', '2026-10-20', '2026-09-30', 0],
    // 돈이 오기로 한 달은 하신 달이 아니다
    ...['10월 입금 예정', ', 10월 10일 입금', '10월 말까지 받기로', '잔금 10월 결제', '(10월 5일 지급)', '10월초 송금'].map(v => ['달빛 촬영 ' + v, '2026-09-05', '2026-09-05', 1]), ['달빛-촬영-10월입금', '2026-09-05', '2026-09-05', 1], ['달빛 9월 촬영 10월 입금', '2026-09-05', '2026-09-05', 1], ...['9월 선입금 11월 촬영', '11월 촬영 (9월 예약금 입금)', '9월 계약금 수금 11월 납품', '9월 중도금 입금 11월 작업', '11월 촬영, 9월 선금 받음', '11월 촬영 9월 입금', '11월 촬영 선입금 9월', '11월 촬영 계약금은 9월', '11월 촬영 입금일 9월 10일', '11월 촬영 9월 3-4일 입금', '11월 촬영 9월 중 입금', '11월 촬영 9월 말 잔금 수금', '11월 촬영 9월 5일에 계약금', '선입금 9월 촬영 11월', '9월 선입금 11월'].map(v => ['달빛 ' + v, '2026-11-10', '2026-09-10', 0]), ...['선입금 9월 촬영', '9월 3일 촬영', '9월 2차 촬영', '9월분 입금 대기', '9월 잔금', '촬영 9월', '촬영대금 9월'].map(v => ['달빛 ' + v, '2026-11-10', '2026-09-10', 1]), ['달빛 10월 촬영 잔금', '2026-09-05', '2026-09-05', 0]]) assert.equal(met([[say, date]], [on])[0] !== '', !!same, say + ' ' + date + ' ' + on);
  // 관리번호에는 빈칸을 못 써 두 글자 상호를 돈의 이름이나 달과 붙여 적으신다. 다른 상호의 앞뒤에 붙은 것은 아니다. 업종이 같다고 같은 곳도 아니다
  for (const [name, say, same] of [...['새론잔금', '10월새론', '새론10월분', '새론1차', '새론대표님', '새론-10월-촬영'].map(v => ['새론 주식회사', v, 1]), ...['김새론', '새론디자인', '새론기획잔금', '새론24시마트', '새론365의원', '새론1급자동차정비', '새론21세기약국', '10월김새론'].map(v => ['새론 주식회사', v, 0]), ...['공방', '학원', '약국', '식당'].map(v => ['카페 봄날', v + ' 봄날 촬영', 0]), ['카페 봄날', '카페 여름 촬영', 0], ['카페 봄날', '카페 촬영', 0], ['카페 봄날', '카페봄날 촬영', 1], ['카페 봄날', '봄날 촬영', 1], ['디자인가온', '디자인 작업', 0]]) assert.equal(met([[say, '2026-10-02']], [bill('2026-10-05', name)])[0] !== '', !!same, name + ' ' + say);
  // 받으시고도 지우지 않으신 건은 다 받은 장의 것이라, 못 받은 다른 달의 장은 남는다
  assert.deepEqual(met([['달빛 촬영', '2026-09-05']], [bill('2026-09-05', undefined, 0), '2026-10-05']), ['', '']);
  // 거래처 하나에 같은 금액이 아주 많아도 답이 바로 나온다. 적으신 것이 장보다 많으면 장마다 하나씩이다
  const at = i => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), many = met(Array.from({ length: 400 }, (_, i) => ['달빛 촬영', at(i)]), Array.from({ length: 250 }, (_, i) => at(i + 3))); assert.equal(many.filter(Boolean).length, 250);
});
test('틀림없을 때만 한 줄로 합친다. 다 받은 장이나 다른 장의 것일 수도 있으면 줄을 두고, 어느 건과 같은 돈일 수 있는지 그 줄에서 말한다', () => {
  // 못 받은 장마다 1은 줄을 내린다, ?는 줄을 두고 그 건을 말한다, -는 그대로 둔다. 건은 [글, 하신 날, 만 원, 처음 금액], 장은 [끊은 날, 만 원, 남은 돈]
  const see = (notes, bills) => { const l = bills.map(([date, g, left = g]) => ({ firm: 'a', names: ['(주)달빛상사'], date, due: '', g: g * 1e4, left: left * 1e4, shown: left > 0 })), m = matchNotes(notes.map(([say, date, g = 33, sale = g]) => ({ say: '달빛 ' + say, date, due: '', g: g * 1e4, sale: sale * 1e4 })), l); return l.filter(x => x.left).map(x => (m.get(x)?.sure ? '1' : m.get(x)?.may ? '?' : '-')).join(''); };
  for (const [why, notes, bills, want] of [
    ['바로 앞에 끊어 다 받은 장이 있으면, 적으신 건은 그 장의 것일 수 있다', [['촬영', '2026-09-06']], [['2026-09-05', 33, 0], ['2026-10-10', 33]], '?'], ['같은 달이어도 그렇다', [['촬영', '2026-09-02']], [['2026-09-01', 33, 0], ['2026-09-30', 33]], '?'],
    ['하신 날에 끊어 다 받은 장이 있으면 그 장의 것이다', [['촬영', '2026-10-10']], [['2026-10-10', 33, 0], ['2026-11-04', 33]], '-'], ['다 받은 장이 한참 앞이면 다른 일이다', [['촬영', '2026-11-03']], [['2026-10-10', 33, 0], ['2026-11-04', 33]], '1'],
    ['다달이 같은 금액이면, 앞 달 끝에 끊어 다 받은 장보다 하신 달의 장이 먼저다', [['촬영', '2026-10-05']], [['2026-09-30', 33, 0], ['2026-10-31', 33]], '1'], ['두 장 가운데 한 장만 적으셨다', [['촬영', '2026-10-05']], [['2026-10-10', 33], ['2026-11-10', 33]], '1?'],
    ['두 건이 저마다 다 받은 장의 것이면, 더한 금액이 같은 다음 달 장의 것이 아니다', [['촬영', '2026-10-03', 10], ['보정', '2026-10-06', 20]], [['2026-10-03', 10, 0], ['2026-10-06', 20, 0], ['2026-11-10', 30]], '-'],
    ['한 건만 다 받은 장과 금액이 같고 모두 더하면 꼭 그 장이다', [['촬영', '2026-11-14', 33], ['간식', '2026-11-08', 22], ['편집', '2026-11-13', 44]], [['2026-11-09', 22, 0], ['2026-12-02', 99]], '?'],
    ['끊은 날보다 한참 뒤에 하신 일은 더하지 않는다', [['촬영', '2026-10-02', 20], ['편집', '2026-10-22', 30]], [['2026-10-12', 50]], '-'], ['끊은 날까지 하신 일을 더한다', [['촬영', '2026-10-02', 20], ['편집', '2026-10-12', 30]], [['2026-10-12', 50]], '1'], ['끊은 다음 날에 하신 일도 더하지 않는다', [['촬영', '2026-10-03', 22], ['편집', '2026-10-16', 33]], [['2026-10-15', 55]], '-'], ['말일에 모아 끊었다', [['촬영', '2026-10-04', 10], ['편집', '2026-10-30', 40]], [['2026-10-31', 50]], '1'],
    ['여러 장을 한 건으로 적으셨어도, 다른 달의 장까지 더해야 같으면 틀림없는 것이 아니다', [['10월분', '2026-10-15', 50]], [['2026-08-31', 10], ['2026-10-31', 40]], '??'], ['모두 그달의 장이다', [['10월분', '2026-10-15', 50]], [['2026-10-12', 20], ['2026-10-31', 30]], '11'],
    ['때가 어긋난 장은, 그 건을 모아 끊었을 수 있는 더 큰 장이 제때에 따로 있으면 어느 쪽인지 모른다', [['촬영', '2026-09-05', 55]], [['2026-09-28', 132], ['2026-11-28', 55]], '-?'], ['더 큰 장이 없으면 늦게 끊은 것이다', [['촬영', '2026-09-05', 55]], [['2026-11-28', 55]], '1'],
    ['앞 달보다도 앞서 끊은 장은 다른 일이다', [['12월 촬영', '2026-12-05']], [['2026-10-31', 33]], '-'],
  ]) assert.equal(see(notes, bills), want, why);
  // 그 말은 줄의 글과 자세히에 적는다. 관리번호는 빈칸으로 풀고 긴 글은 줄인다
  const row = { id: 'ops:tax-bill-due-b', line: '입금이 통장에 없습니다.', detail: { kind: 'work', lead: '여쭙는 글을 준비했습니다.', note: '통장 자료로 보았습니다.' } }, of = (jobs, dates, more = [], money = null) => onlyOnce({ rows: [row], money, owed: [{ key: 'b', name: '새론 주식회사', left: dates.length * 5e5, list: dates.map(date => ({ id: 'x' + date, date, due: '2026-12-10', said: false, g: 5e5, left: 5e5 })) }], data: { cards: [{ id: 'day-money-20261219', jobs: jobs.map(([item, date]) => ({ item, date, amount: 5e5, paid: 0 })) }] }, cleared: more.map(([date, left, tied]) => ({ id: 'y' + date, firm: 'b', names: ['새론 주식회사'], date, due: '', full: 5e5, left, tied })) }).rows.map(r => { assert.equal(r.detail.note, row.detail.note); return [r.line, r.detail.lead]; });
  const paid = [['2026-10-04', 0]], hint = of([['새론-10월_촬영', '2026-10-03']], ['2026-11-10'], paid);
  assert.deepEqual(hint, [['적어 두신 「새론 10월 촬영」 건일 수 있습니다.', '적어 두신 「새론 10월 촬영」 건과 같은 돈이면 「그만 알리기」를 눌러 주세요.']]); assert.equal(row.line, '입금이 통장에 없습니다.');
  assert.match(of([['새론 본점 가을 신제품 상세페이지 촬영', '2026-10-03']], ['2026-11-10'], paid)[0][0], /^적어 두신 「새론 본점 가을 신제품 상세…」 건일/);
  assert.deepEqual(of([['새론 촬영', '2026-10-03']], ['2026-10-10', '2026-11-20']), [['적어 두신 「새론 촬영」 건도 들어 있을 수 있습니다.', row.detail.lead]]);
  const same = [[row.line, row.detail.lead]], sale = (ref, on, g = 5e5) => ({ ref, currency: 'KRW', amount: String(g), sale: String(g), on }); assert.deepEqual([of([['새론 촬영', '2026-10-03']], ['2026-10-10']), of([['가람 촬영', '2026-10-03']], ['2026-10-10'])], [[], same]);
  // 본체가 다른 장과 맞춘 건은 이 줄에서 말하지 않는다. 같은 일을 가게 업무에 또 적으셨어도 그렇고, 다른 일이면 이 줄의 돈이다
  const tied = [['2026-10-04', 5e5, ['새론-촬영']]], money = { owing: [sale('새론-촬영', '2026-10-03')] }; assert.deepEqual([[], [['새론 촬영', '2026-10-03']], [['새론 편집', '2026-10-05']]].map(jobs => of(jobs, ['2026-11-10'], tied, money)), [same, same, []]);
  // 다달이 같은 금액으로 끊는 곳이면, 제때를 넘겨 끊은 장은 다른 달의 일일 수 있다. 본체가 이미 맞춘 장도 그 금액의 장으로 센다
  assert.deepEqual([[], [['2026-11-28', 5e5, ['새론-편집']]]].map(got => of([['새론 촬영', '2026-09-23']], ['2026-10-28'], got, { owing: got.length ? [sale('새론-편집', '2026-11-15')] : [] }).map(r => r[0])), [[], ['적어 두신 「새론 촬영」 건일 수 있습니다.']]);
  // 본체가 모아 끊은 장으로 맞춘 두 건을, 가게 업무의 건과 다시 더해 다른 장까지 내리지 않는다
  const pile = onlyOnce({ rows: [row], money: { owing: [sale('새론-촬영', '2026-10-02', 11e4), sale('새론-편집', '2026-10-03', 22e4)] }, data: { cards: [{ id: 'day-money-20261219', jobs: [{ item: '새론 인화', date: '2026-10-09', amount: 44e4, paid: 0 }] }] }, owed: [{ key: 'b', name: '새론 주식회사', left: 77e4, list: [{ id: 'x', date: '2026-10-31', g: 77e4, left: 77e4 }] }], cleared: [{ id: 'y', firm: 'b', names: ['새론 주식회사'], date: '2026-10-15', due: '', full: 33e4, left: 33e4, tied: ['새론-촬영', '새론-편집'] }] }); assert.equal(pile.rows[0]?.line, row.line);
  // 같은 글의 일이 매출 앞뒤로 둘이면 날이 가까운 쪽이 그 매출이다. 어느 것부터 적으셨는지는 답을 바꾸지 않는다
  for (const l of [['2026-11-01', '2026-11-29'], ['2026-11-04', '2026-11-29'], ['2026-11-12', '2026-11-29']]) { const [a, b] = [l, l.toReversed()].map(v => of(v.map(d => ['새론 촬영', d]), ['2026-10-31'], [['2026-11-15', 5e5, ['새론-촬영']]], { owing: [sale('새론-촬영', '2026-11-15')] })); assert.deepEqual([a, a.length], [b, 1], l[0]); }
  // 계약금과 잔금으로 나눠 받기로 하셨으면, 이번에 받을 돈만큼 끊은 장이 그 건일 수 있다. 두 장을 다 끊으셨으면 더해서 그 건이다
  const halves = (now, ...bills) => halved(null, now, ...bills), halved = (money, now, ...bills) => onlyOnce({ rows: [row], money, data: { cards: [{ id: 'day-money-20261219', jobs: [{ item: '새론 촬영', date: '2026-12-01', amount: 1e6, paid: 0, claim: { label: '계약금', amount: now } }] }] }, owed: [{ key: 'b', name: '새론 주식회사', left: 1, list: bills.map((g, i) => ({ id: 'h' + i, date: '2026-12-0' + (i + 2), g, left: g })) }] }).rows.map(r => r.line);
  assert.deepEqual([halves(3e5, 3e5), halves(3e5, 3e5, 7e5), halves(3e5, 1e6), halves(3e5, 2e5)], [['적어 두신 「새론 촬영」 건일 수 있습니다.'], [], [], [row.line]]);
  // 같은 일을 매출 관리에도 총액으로 적으셨어도 그렇다. 이번에 받을 돈은 가게 업무만 안다
  assert.deepEqual(halved({ owing: [sale('새론-촬영', '2026-12-01', 1e6)] }, 3e5, 3e5), ['적어 두신 「새론 촬영」 건일 수 있습니다.']);
  // 처음 금액이 같은 장이 있으면 그 장부터 잇는다. 이번에 받을 돈만큼 끊은 장이 따로 있으면 거기서도 말한다
  const whole = [{ id: 'a', firm: 'b', names: ['새론 주식회사'], date: '2026-09-15', g: 88, left: 88, shown: true }, { id: 'c', firm: 'b', names: ['새론 주식회사'], date: '2026-11-30', g: 33, left: 33 }], deposit = matchNotes([{ say: '새론 촬영', g: 88, sale: 88, now: 33, date: '2026-10-01' }], whole);
  assert.deepEqual(whole.map(x => [deposit.get(x)?.sure, deposit.get(x)?.notes.length, deposit.get(x)?.may?.length]), [[false, 1, 1], [false, 0, 1]]);
  // 매출 관리의 건과 가게 업무의 건이 저마다 한 장씩이면 두 장 모두 적으신 돈이다. 본체가 앞 장을 이미 이었어도 그 장을 가게 업무의 건이 또 가져가지 않는다
  const both = onlyOnce({ rows: [row], money: { owing: [{ ref: '새론-촬영', currency: 'KRW', amount: '500000', sale: '500000', on: '2026-12-02' }] }, data: { cards: [{ id: 'day-money-20261219', jobs: [{ item: '새론 편집', date: '2026-12-01', amount: 5e5, paid: 0 }] }] }, owed: [{ key: 'b', name: '새론 주식회사', left: 5e5, list: [{ id: 'x', date: '2026-12-20', g: 5e5, left: 5e5 }] }], cleared: [{ id: 'y', firm: 'b', names: ['새론 주식회사'], date: '2026-12-02', due: '', full: 5e5, left: 5e5, tied: ['새론-촬영'] }] }); assert.deepEqual(both.rows, []);
  // 줄은 세 곳까지다. 적으신 것과 같아 내린 자리에는 다음 곳이 올라오고, 그러고도 남은 곳이 몇인지는 마지막 줄이 말한다
  const five = ['가온문구', '나래기획', '다솜공방', '라온식품', '마루서점'], stand = (...jobs) => onlyOnce({ rows: [{ id: 'ops:tax-file', detail: {} }, ...five.map((name, i) => ({ ...row, id: 'ops:tax-bill-due-' + i }))], owed: five.map((name, i) => ({ key: String(i), name, left: 5e5, list: [{ id: 'z' + i, date: '2026-10-10', g: 5e5, left: 5e5 }] })), data: { cards: [{ id: 'day-money-20261219', jobs: jobs.map(i => ({ item: five[i] + ' 납품', date: '2026-10-03', amount: 5e5, paid: 0 })) }] } }).rows.map(r => r.id.replace('ops:tax-bill-due-', '') + (/그 밖에 \d곳/.exec(r.detail.note)?.[0].slice(4) || ''));
  assert.deepEqual([stand(), stand(2), stand(0, 2), stand(0, 1, 2)], [['ops:tax-file', '0', '1', '2 2곳'], ['ops:tax-file', '0', '1', '3 1곳'], ['ops:tax-file', '1', '3', '4'], ['ops:tax-file', '3', '4']]);
});
test('매출 관리나 가게 업무에 적어 두신 일을 장부도 알면 한 줄만 선다', () => {
  const row = id => ({ id }), rows = [row('ops:tax-file'), row('ops:tax-bill-due-a'), row('ops:tax-bill-due-b'), row('ops:tax-bill-due-c')], short = row('ops:tax-year-short');
  const money = { due: [{ ref: '만든상사 제품 촬영', currency: 'KRW', amount: '1100000' }], ahead: { month: '2027-01' }, vat: { key: '2026H2' } };
  const data = { asOf: '2026-12-19', cards: [{ id: 'day-cash-20261219', short: true }, { id: 'day-money-20261219', jobs: [{ id: 'o1', item: '(주)새론 간식 40개', amount: 900000, paid: 400000 }] }] };
  const owed = [{ key: 'a', name: '주식회사 만든 상사', left: 1100000 }, { key: 'b', name: '새론 주식회사', left: 500000 }, { key: 'c', name: '새론 주식회사', left: 990000 }];
  // 가게 업무에 적으신 것과 이름과 남은 금액이 모두 같은 것만 거른다. 금액이 다르면 다른 거래다. 매출 관리에 적으신 것은 본체가 장마다 맞추어 이미 뺐으니 여기서 또 빼지 않는다
  let v = onlyOnce({ money, data, rows, owed }); assert.deepEqual(v.rows.map(r => r.id), ['ops:tax-file', 'ops:tax-bill-due-a', 'ops:tax-bill-due-c']); assert.equal(v.money, money); assert.equal(v.data, data);
  // 가게 업무에서는 「받을 돈」 줄의 것만 받을 돈이다. 보낼 견적과 답을 기다리는 견적은 상대와 금액이 같아도 아니다
  const kept = (cards, lefts) => onlyOnce({ rows: [rows[2]], data: { cards }, owed: [{ key: 'b', name: '새론 주식회사', names: ['새론 주식회사', '(주)달빛상사', '성춘향', '스튜디오101', '세무법인 가온'], left: lefts.reduce((n, g) => n + g, 0), list: lefts.map(left => ({ left })) }] }).rows.length, card = (name, ...jobs) => [{ id: `day-${name}-20261219`, jobs: jobs.map(([item, amount, paid]) => ({ item, amount, paid })) }];
  assert.deepEqual(['money', 'send', 'quiet', 'reply', 'change', 'hand'].map(name => kept(card(name, ['새론 간식', 500000]), [500000])), [0, 1, 1, 1, 1, 1]);
  // 세금계산서 줄은 거래처마다 하나다. 든 장마다 적으신 것이 하나씩 있거나, 더한 금액이 적으신 한 건과 같아야 같은 돈이다
  for (const [n, lefts, ...jobs] of [[0, [500000, 330000], ['새론 간식', 500000], ['(주)새론 다과', 330000]], [0, [500000, 400000], ['새론 간식', 500000], ['새론 다과', 900000, 500000]], [0, [500000, 500000], ['새론 간식 두 달 치', 1000000]], [0, [500000], ['성춘향 간식', 500000]], [0, [500000], ['달빛 간식', 500000]], [1, [500000], ['빛나 간식', 500000]], [1, [500000, 500000], ['새론 간식', 500000]], [1, [500000, 500000], ['새론 간식', 500000], ['가람 간식', 500000]], [0, [500000], ['9월 달빛 간식', 500000]], [1, [500000], ['새론디자인 간식', 500000]],
    ...['스튜디오 101 간식', '스튜디오101 10월 간식', '가온 간식', '잔금 달빛 간식'].map(say => [0, [500000], [say, 500000]]), ...['스튜디오 202 간식', '은빛스튜디오 간식', '스튜디오202 101호 간식', '스튜디오1011 간식', '세무법인 나래 간식', '세무법인 간식', '스튜디오 간식', '김새론 간식', '잔금', '9월'].map(say => [1, [500000], [say, 500000]])]) assert.equal(kept(card('money', ...jobs), lefts), n, JSON.stringify(jobs));
  // 일부를 현금으로 받으셨으면 남은 금액이 통장으로 본 것과 다르다. 처음 금액이 같으면 같은 일이고, 한 장만 그런 일이면 줄은 남는다
  const part = (...lefts) => onlyOnce({ rows: [rows[2]], data: { cards: card('money', ['새론 간식', 500000, 200000]) }, owed: [{ key: 'b', name: '새론 주식회사', left: lefts.reduce((n, g) => n + g, 0), list: lefts.map(g => ({ g, left: g })) }] }).rows.length; assert.deepEqual([part(500000), part(300000), part(400000), part(500000, 500000)], [0, 0, 1, 1]);
  // 적으신 한 건은 한 거래처에만 쓰고, 상호를 그대로 적으신 것이 먼저다. 줄여 적으신 것이 두 거래처에 다 맞으면 누구의 것인지 모르니 어느 줄도 내리지 않는다. 매출 관리에도 같은 글과 금액으로 적으신 것은 본체가 이미 쓴 한 건이다
  const two = [{ key: 'a', name: '달빛스튜디오', left: 500000 }, { key: 'b', name: '(주)달빛상사', left: 500000 }], of = (jobs, due = []) => onlyOnce({ money: { due: due.map(ref => ({ ref, currency: 'KRW', amount: '500000' })) }, rows: rows.slice(1, 3), data: { cards: card('money', ...jobs.map(item => [item, 500000])) }, owed: two }).rows.map(r => r.id.at(-1)).join('');
  assert.deepEqual([of(['달빛 촬영']), of(['달빛상사 촬영']), of(['달빛상사 촬영', '달빛 촬영']), of(['달빛 촬영', '달빛상사 촬영']), of(['달빛상사 촬영'], ['달빛상사 촬영']), of(['달빛상사 촬영', '달빛상사 촬영'], ['달빛상사 촬영'])], ['ab', 'a', '', '', 'ab', 'a']);
  // 그 이름 그대로인 거래처가 따로 있으면, 앞머리가 같은 다른 거래처의 일이 아니다. 그곳에 못 받은 돈이 없어도 그렇다
  const near = firms => onlyOnce({ rows: rows.slice(1, 2), data: { cards: card('money', ['새론 촬영', 500000]) }, owed: [{ key: 'a', name: '새론디자인', left: 500000 }], firms }).rows.length; assert.deepEqual([near([]), near(['새론디자인', '']), near(['새론디자인', '새론 주식회사'])], [0, 0, 1]);
  // 달마다 같은 금액을 받는 곳에서는 하신 날과 적으신 달로 어느 장인지 본다. 아직 받을 때가 안 돼 줄이 없는 12월 장이나, 아직 끊지 않은 달의 일이면 줄이 선 10월 장은 그대로다. 때를 모르면 줄을 두는 쪽이다
  // 세금계산서는 다음 달 10일까지 끊으니(쉬는 날이면 12일까지), 그 금액을 여러 달 끊는 곳이면 그 뒤에 끊은 장은 다음 달의 일이다. 하신 날의 이레 앞에 미리 끊은 장까지는 같은 일이다. 많은 달에 받은 장은 모두 6월 5일의 것이다
  const issued = (got, date, item, on) => onlyOnce({ cleared: got.map(v => ({ firm: 'b', names: ['새론 주식회사'], date: v, by: v, full: 500000 })), rows: [rows[2]], data: { cards: [{ id: 'day-money-20261219', jobs: [{ item, date: on, amount: 500000, paid: 0 }] }] }, owed: [{ key: 'b', name: '새론 주식회사', left: 500000, list: [{ id: 'y', date, due: '2026-12-10', g: 500000, left: 500000 }] }] }).rows.length;
  assert.deepEqual([['2026-11-12', '새론 간식', '2026-10-05'], ['2026-11-13', '새론 간식', '2026-10-05'], ['2026-11-10', '새론 10월 간식'], ['2026-11-20', '새론 10월 간식'], ['2026-09-28', '새론 간식', '2026-10-05'], ['2026-09-27', '새론 간식', '2026-10-05'], ['2026-10-31', '새론 간식', '2026-10-01'], ['2026-10-01', '새론 간식', '2026-10-31'], ['2025-12-31', '새론 간식', '2026-01-05'], ['2026-01-05', '새론 12월 간식']].map(v => issued(['2026-06-05'], ...v)), [0, 1, 0, 1, 0, 1, 0, 1, 0, 0]);
  // 그 금액의 장이 하나뿐이면 늦게 끊은 것도 같은 일이다. 반년까지 본다. 앞서 끊은 장은 하나뿐이어도 다른 일이다
  assert.deepEqual([['2026-11-13', '새론 간식', '2026-10-05'], ['2026-12-20', '새론 10월 간식'], ['2027-04-20', '새론 간식', '2026-10-05'], ['2027-05-01', '새론 간식', '2026-10-05'], ['2026-09-20', '새론 간식', '2026-10-05'], ['2026-09-20', '새론 10월 간식']].map(v => issued([], ...v)), [0, 0, 0, 1, 1, 1]);
  // 다 받은 9월 건을 지우지 않으셨으면 그 건은 9월 장의 것이다. 못 받은 10월 장의 줄은 그대로다
  assert.deepEqual([issued(['2026-09-05'], '2026-10-05', '새론 간식', '2026-09-05'), issued(['2026-09-05'], '2026-10-05', '새론 9월 간식'), issued([], '2026-10-05', '새론 9월 간식'), issued(['2026-09-05'], '2026-10-05', '새론 간식', '2026-10-02')], [1, 1, 0, 0]);
  // 한 달 일을 모아 한 장으로 끊었으면 그달의 건을 모두 더한 금액이다. 다음 달에 끊었으면 앞 달의 일이고, 달 가운데에서 끊었으면 그날까지 하신 일이다. 더한 금액이 다르거나, 달이 섞였거나, 이미 받은 달의 건이면 줄은 그대로다
  const batch = (date, g, jobs, got = []) => onlyOnce({ cleared: got.map(([d, full]) => ({ firm: 'b', names: ['새론 주식회사'], date: d, by: d, full })), rows: [rows[2]], data: { cards: [{ id: 'day-money-20261219', jobs: jobs.map(([item, on, amount]) => ({ item, date: on, amount, paid: 0 })) }] }, owed: [{ key: 'b', name: '새론 주식회사', left: g, list: [{ id: 'y', date, due: '2026-12-10', g, left: g }] }] }).rows.length;
  const l = ['새론 간식', '2026-10-05', 300000], m = ['새론 다과', '2026-10-20', 200000], n = ['새론 도시락', '2026-11-04', 100000];
  assert.deepEqual([batch('2026-10-31', 500000, [l, m]), batch('2026-11-10', 500000, [l, m]), batch('2026-10-20', 500000, [l, m, ['새론 음료', '2026-10-28', 70000]]), batch('2026-11-10', 500000, [l, m, n]), batch('2026-11-10', 600000, [l, m, n]), batch('2026-10-31', 510000, [l, m]), batch('2026-10-31', 500000, [l, ['가람 다과', '2026-10-20', 200000]]), batch('2026-12-10', 500000, [l, m]), batch('2026-11-30', 500000, [l, m], [['2026-10-31', 500000]])], [0, 0, 0, 0, 1, 1, 1, 1, 1]);
  const soon = [{ id: 'z', firm: 'b', names: ['새론 주식회사'], date: '2026-12-05', by: '2027-01-05', full: 500000, g: 500000 }], when = (item, date, unpaid = soon, on = '') => onlyOnce({ money: { due: [], owing: on ? [{ ref: '새론-간식', currency: 'KRW', amount: '500000', sale: '500000', on }] : [] }, rows: [rows[2]], data: { cards: [{ id: 'day-money-20261219', jobs: [{ item, date, amount: 500000, paid: 0 }] }] }, owed: [{ key: 'b', name: '새론 주식회사', left: 500000, list: [{ id: 'y', date: '2026-10-05', due: '2026-11-05', g: 500000, left: 500000 }] }], unpaid }).rows.length;
  assert.deepEqual([when('새론 간식', '2026-10-02'), when('새론 10월 간식'), when('새론 간식', '2026-12-03'), when('새론 12월 간식'), when('새론 간식'), when('새론 간식', '', []), when('새론 간식', '2026-12-03', []), when('새론 12월 간식', '', [])], [0, 0, 1, 1, 1, 0, 1, 1]);
  // 매출 관리에 같은 글로 적으신 것도 하신 날이 다르면 다른 달의 일이다
  assert.deepEqual([when('새론 간식', '2026-10-02', [], '2026-10-05'), when('새론 간식', '2026-10-02', [], '2026-12-03')], [1, 0]);
  v = onlyOnce({ money, data, rows: [short], cover: true }); assert.deepEqual([v.money.vat, v.money.ahead, v.money.due], [null, null, money.due]); assert.deepEqual(v.data.cards.map(c => c.id), ['day-money-20261219']); assert.equal(v.data.asOf, data.asOf);
  // 통장 파일로는 모자라지 않으면, 손으로 적으신 쪽이 아는 것을 그대로 보인다
  v = onlyOnce({ money, data, rows: [row('ops:tax-file')] }); assert.equal(v.money.ahead, money.ahead); assert.equal(v.data, data);
  // 모자란다는 줄을 「확인했어요」로 접으셨으면 다른 이름으로 다시 서지 않는다. 통장 파일로 셀 수 없거나 모자라지 않으면 적으신 쪽이 그대로 선다
  const lack = { ok: true, short: { date: '2026-12-29', g: -300000 } };
  v = onlyOnce({ money, data, rows: [row('ops:tax-file')], year: { cash: lack, fold: true } }); assert.equal(v.money.ahead, null); assert.deepEqual(v.data.cards.map(c => c.id), ['day-money-20261219']);
  for (const year of [{ cash: lack, fold: false }, { cash: { ok: true, short: null }, fold: true }, { cash: { ok: false, need: 'old' }, fold: true }, null]) { v = onlyOnce({ money, data, rows: [row('ops:tax-file')], year }); assert.equal(v.money.ahead, money.ahead, JSON.stringify(year)); assert.equal(v.data, data); }
  assert.deepEqual(onlyOnce(), { money: null, data: null, rows: [] }); assert.deepEqual(onlyOnce({ money: { due: null }, data: { cards: null }, rows: [short], owed: null }).rows, [short]);
});
/* 한 거래처에 달마다 33만 원씩 세금계산서를 끊었고, 매출 관리에도 적는 가게 */
async function moon(t, months) {
  const x = place(t, { at: day('2026-12-20') }), ud = path.join(x.dir, 'ud'), front = createFront(PARTS), quiet = d => [d + ' 09:00', '예금이자', 0, 1, 1000000];
  ok(await x.act('drop', { paths: [x.put('매출.csv', F.csv(F.invoices('io', months.map(m => [`2026-${pad(m)}-05`, 'S' + m, '994-81-30625', '(주)달빛상사', 300000, 30000, m + '월 제품 촬영'])))), x.put('통장.csv', F.csv(F.bank(['2026-08-01', '2026-10-01', '2026-12-19'].map(quiet))))] }));
  const home = path.join(ud, 'BillingAssistant'), root = path.join(home, fs.readdirSync(home)[0], 'Revenue'), run = (action, input = {}) => { const out = runLedger(root, action, input, x.at, undefined, ud, () => []); later(path.join(root, 'revenue.sqlite')); return out; }; run('snapshot');
  // 관리번호에는 빈칸을 쓰지 못해 붙임표와 밑줄로 잇는다
  const note = (id, ref, type, date, more = {}) => run('add', { entry: { id, ref, type, date, dept: '일반', currency: 'KRW', amount: '330000', ...more } });
  // 본체가 매출 관리와 맞춘 장부와, 화면이 매출 관리의 오늘 요약과 가게 업무를 함께 보고 거른 줄. 몇 줄이 얼마로 서는가
  const see = async (...jobs) => { const s = await x.tax.snapshot(), money = await readToday(run), { owed, unpaid } = s.parts.bill, data = { asOf: '2026-12-20', cards: [{ id: 'day-money-20261220', jobs: jobs.map(([item, date]) => ({ item, date, amount: 330000, paid: 0 })) }] }, l = onlyOnce({ money, data, rows: front.rows(s, seat()), owed, unpaid, year: s.parts.year }).rows.map(r => r.id); return owed.filter(o => l.includes('ops:tax-bill-due-' + o.key)).map(o => o.left); };
  return { run, note, see, inbox: path.join(root, '입력') };
}
test('매출 관리에 한 달 치만 적으셨으면, 적지 않으신 달의 같은 금액 세금계산서는 「오늘」에 그대로 남는다', async t => {
  const { run, note, see } = await moon(t, [9, 10]);
  assert.deepEqual(await see(), [660000]); note('a', '달빛-9월-촬영', '매출', '2026-09-05', { due: '2026-10-05' }); assert.deepEqual(await see(), [330000]);
  note('b', '10월_달빛_촬영', '매출', '2026-10-05', { due: '2026-11-05' }); assert.deepEqual(await see(), []);
  // 같은 날 같은 금액이 겹쳐 확인하셔야 하는 건도 매출 관리의 줄이 말한다. 장부가 같은 일을 또 세우지 않는다
  for (const id of ['c', 'd']) note(id, '10월_달빛_촬영', '입금', '2026-12-01', { amount: '1000' }); assert.deepEqual([(await readToday(run)).due.map(d => d.amount).sort(), await see()], [['328000', '330000'], []], '일부를 받으셨다고 적으셔도 같은 일이다');
});
test('적으신 것은 그 달의 세금계산서하고만 한 줄이 되고, 매출 관리가 받을 돈을 말하지 못하는 동안에는 장부가 말한다', async t => {
  // 10월 장은 받을 날이 지났고 12월 장은 아직이다
  const { run, note, see, inbox } = await moon(t, [10, 12]), bad = path.join(inbox, '잘못.csv'), dec = ['달빛 12월 촬영', '2026-12-04'];
  assert.deepEqual([await see(), await see(dec), await see(['달빛 촬영', '2026-12-04']), await see(['달빛 촬영', '2026-10-05'])], [[330000], [330000], [330000], []]);
  // 매출 관리에 적으신 기한이 멀어 아직 줄이 없어도 같은 한 건이다
  note('a', '달빛-12월-촬영', '매출', '2026-12-05', { due: '2027-01-10' }); assert.deepEqual([(await readToday(run)).due, await see(dec)], [[], [330000]]);
  note('b', '달빛상사-촬영', '매출', '2026-10-05', { due: '2027-01-20' }); assert.deepEqual(await see(), []);
  fs.writeFileSync(bad, '아무 글,아무 글\r\n1,2\r\n'); run('scan'); assert.deepEqual([(await readToday(run)).unreadCount, await see()], [1, [330000]]); fs.rmSync(bad); run('scan'); assert.deepEqual(await see(), []);
});
test('종합소득세와 한 해 세금은 같은 금액과 같은 날을 말하고, 신고와 낸 돈도 한 번만 적는다', async t => {
  const x = await year(t); let v = await x.see();
  const same = (v, y) => { const i = v.income.years[y]; assert.deepEqual([v.due(`income-${y}`).g, v.due(`local-${y}`).g], [i.due, i.local], y); return i; };
  const was = same(v, 2026); assert.deepEqual([v.due('mid-2026').g, v.due('mid-2026').done, was.mid], [400000, true, 400000], '11월에 낸 돈은 두 곳에서 같은 것이다'); assert.equal(v.income.n, was.due + was.local);
  // 가족을 적어 세금이 줄면 두 곳이 함께 줄어든다
  ok(await x.act('income.people', { year: '2026', spouse: 1, kin: 2, kids: 1, old: 0, disabled: 0, born: 0, lone: '' })); v = await x.see(); assert.ok(same(v, 2026).due < was.due);
  // 5월에 신고했다고 적으면 두 곳이 함께 끝난다
  v = await x.see('2027-05-20'); const g = same(v, 2026).due; assert.deepEqual([v.due('income-2026').done, v.due('income-2026').date], [false, v.income.due]);
  ok(await x.act('income.filed', { year: '2026' })); v = await x.see('2027-06-02'); assert.deepEqual([v.due('income-2026').done, v.due('local-2026').done, v.due('income-2026').g], [true, true, g]); assert.ok(!v.rows.some(r => /income-file/.test(r.id)));
});
test('11월의 중간예납: 「국세」가 그것이었는지 여쭙는 동안에는 달력도 아직 낼 것으로 두고, 고르신 뒤에는 물음의 쪽을 넘기셔도 낸 것이다. 중간예납이 없는 일을 고르시면 달력에도 서지 않는다', async t => {
  const x = await year(t), mid = v => { const d = v.due('mid-2027'); return d && d.g ? [d.done, !!d.late, d.g] : null; }; let v = await x.see('2027-10-20'); const [, , was] = mid(v), g = Math.round(was * 1.05 / 1000) * 1000;
  ok(await x.act('income.trade', { trade: 'solo' })); v = await x.see(); assert.deepEqual([mid(v), v.income.pre], [null, null]); ok(await x.act('income.trade', { trade: '' })); assert.deepEqual(mid(await x.see()), [false, false, was]);
  // 고지서의 금액이 솔리오의 예상과 조금 달라 「국세」가 중간예납이었는지 여쭙고, 보험이 열세 곳이라 물음이 두 쪽이다
  const rows = [['2027-02-03 09:00', '만든상사', 0, 5500000, 1], ...[...'가나다라마바사아자차카타파'].map((c, i) => [`2027-03-${pad(i + 1)} 09:00`, `만든${c}손해보험`, 200000 + i * 1000, 0, 1]), ['2027-11-20 09:00', '국세', g, 0, 1]]; ok(await x.act('drop', { paths: [x.put('내년.csv', F.csv(F.bank(rows)))] }));
  const wait = v => assert.deepEqual([mid(v), v.due('mid-2027').ask], [[false, true, was], { date: '2027-11-20', g }]), turn = async from => { ok(await x.act('income.turn', { year: '2027', from })); return x.see(); };
  v = await x.see('2027-12-10'); assert.deepEqual([v.income.year, v.income.asksN], ['2027', 14]); wait(v); const pre = v.income.asks.find(q => q.kind === 'pre'); v = await turn(12); assert.ok(!v.income.asks.some(q => q.kind === 'pre')); wait(v);
  await turn(0); ok(await x.act('income.pick', { year: '2027', id: pre.id, v: 'pre' })); assert.deepEqual(mid(await x.see()), [true, false, g]); v = await turn(12); ok(await x.act('income.pick', { year: '2027', id: v.income.asks[0].id, v: 'shop' })); assert.deepEqual(mid(await x.see()), [true, false, g]);
});
test('5월에 종합소득세를 내신 것이 통장에 보이면, 신고했다고 누르지 않으셨어도 기한이 지났다고 하지 않는다. 장부의 판에서 누르시면 내신 금액으로 적는다', async t => {
  const page = v => x.front.pages(v.s, seat()).find(p => p.label === '종합소득세')?.view, late = v => v.rows.some(r => r.id === 'ops:tax-income-file'), label = v => x.front.shop(v.s).filter(r => r.k === 'income').map(r => r.label), x = await year(t); const { due: a, local: b } = (await x.see('2027-05-28')).income.years[2026];
  // 아직 내지 않으셨으면 기한이 지났다고 알린다
  let v = await x.see('2027-06-10'); assert.deepEqual([late(v), label(v)], [true, ['2026년 종합소득세, 신고 기한 지남']]); const put = (name, rows) => x.act('drop', { paths: [x.put(name, F.csv(F.bank(rows)))] });
  // 소득세만 보일 때: 지방소득세는 위택스에서 따로 낸다고 말하고, 누르셔도 금액은 예상으로 적는다
  ok(await put('유월.csv', [['2027-05-28 10:00', '국세 종합소득세', a, 0, 5000000], ['2027-06-05 10:00', '만든카드', 0, 500000, 5500000]])); v = await x.see(); let p = page(v); assert.deepEqual([late(v), label(v), p.head, p.blocks[0].n, p.blocks[1].rows.length], [false, [], '2026년 종합소득세, 얼마로 신고하셨나요', a, 1]); assert.match(p.blocks[0].lines[0], /^5월 28일에 통장에서/);
  assert.deepEqual(p.acts.map(q => [q.label, !!q.go, q.run.tax]), [['신고했어요', false, { do: 'income.filed', year: '2026' }], ['신고한 금액 적기', true, { ui: 'book', form: 'income.filed', id: '2026' }]]);
  // 둘 다 보이면 내신 금액으로 적고, 11월의 중간예납도 그 금액으로 센다
  ok(await put('유월 다시.csv', [['2027-05-28 10:00', '국세 종합소득세', a, 0, 5000000], ['2027-05-28 10:05', '지방세 지방소득세', b, 0, 5000000 - b], ['2027-06-05 10:00', '만든카드', 0, 500000, 5500000 - b]])); v = await x.see(); p = page(v); assert.deepEqual([late(v), p.head, p.blocks.length, p.blocks[0].n], [false, '2026년 종합소득세를 내셨습니다', 1, a + b]);
  const go = p.acts.find(q => q.go).run.tax; assert.deepEqual(go, { do: 'income.filed', year: '2026', a, b }); ok(await x.act(go.do, go)); v = await x.see(); assert.deepEqual([v.income.last, late(v), v.due('income-2026').done, v.due('mid-2027').g], [{ year: '2026', on: '2027-06-10', a, b }, false, true, Math.floor((400000 + a) / 2 / 1000) * 1000]); assert.notEqual(page(v).head, p.head);
});
test('통장에서 달마다 나가던 급여를 「급여」에도 적으시면 앞으로의 통장에는 한 번만 서고, 가게 돈은 못 받은 세금계산서와 남을 돈을 함께 말한다', async t => {
  const months = [4, 5, 6, 7, 8, 9, 10, 11, 12], x = await year(t, months.map(m => [`2026-${pad(m)}-10 10:00`, '김만든', 2201070, 0])), paid = v => v.year.cash.items.filter(i => i.date >= '2027' && /김만든/.test(i.name)).map(i => [i.date, i.g]);
  ok(await x.act('drop', { paths: [x.put('매출.csv', F.csv(F.invoices('io', [['2026-11-03', 'S1', '994-81-30625', '만든상사', 1000000, 100000, '제품 촬영']])))] }));
  // 급여를 적기 전에는 통장에서 달마다 나간 것으로 센다
  let v = await x.see(); assert.equal(v.year.cash.ok, true); assert.deepEqual(paid(v), [['2027-01-11', -2201070], ['2027-02-10', -2201070], ['2027-03-10', -2201070]]);
  ok(await x.act('wage.staff', { name: '김만든', kind: 'month', pay: 2450000, meal: 200000, days: '월화수목금', mins: '8시간', payday: 10, lag: true, start: '2026-03-02', age: '', family: 1, kids: 0 })); v = await x.see();
  assert.deepEqual(paid(v).map(([, g]) => -g), v.wage.ahead.filter(a => a.day >= '2027').map(a => a.g), '「급여」가 계산한 보낼 돈으로, 달마다 한 번'); assert.equal(paid(v).length, 3);
  const shop = x.front.shop(v.s), of = k => shop.filter(r => r.k === k); assert.deepEqual([of('owed').length, of('cash').length, of('income').length], [1, 1, 1]); assert.match(of('owed')[0].text, /1,100,000원/); assert.match(of('cash')[0].text, /모자라는 날 없음|모자람|빠듯함/);
});
test('솔리오에서 끊었다고 하신 세금계산서가 홈택스 파일의 줄로 바뀌어도, 「같은 매출」이라고 하신 입금을 또 여쭙지 않는다', async t => {
  const x = place(t, { at: day('2026-12-18') }), of = async () => { const l = await x.tax.ledger({ year: '2026' }); return [l.rows.find(r => r.name === '홍길순'), l.months.reduce((n, m) => n + m.sales, 0)]; };
  ok(await x.act('bill.put', { no: '994-81-30625', name: '만든상사', boss: '홍가상', mail: '', date: '2026-12-10', item: '제품 촬영', g: 1100000, added: true, claim: '02' })); const { mark, wait: [w] } = (await x.tax.snapshot()).parts.bill; ok(await x.act('bill.sent', { mark, id: w.id }));
  ok(await x.act('drop', { paths: [x.put('통장.csv', F.csv(F.bank([['2026-12-11 09:00', '홍길순', 0, 1100000, 5000000]])))] })); const [r] = await of(); assert.deepEqual([r.ask, r.open], ['dup', true]); ok(await x.act('pick', { group: r.group, ans: 'same', mark: r.mark, id: r.id }));
  ok(await x.act('drop', { paths: [x.put('매출.csv', F.csv(F.invoices('io', [['2026-12-10', 'S1', '994-81-30625', '만든상사', 1000000, 100000, '제품 촬영']])))] })); const [now, sales] = await of(); assert.deepEqual([now.open, now.why, sales], [false, '이미 적은 매출', 1000000]);
});
test('해가 바뀌어도 기간이 다 가기 전에 받으신 자료는 다 온 것으로 세지 않는다. 신고 줄은 빠진 자료를 먼저 말하고, 종합소득세의 예상은 그대로 남는다', async t => {
  const x = await year(t), file = v => v.rows.find(r => r.id === 'ops:tax-file'), go = r => r.detail.acts.filter(a => a.go).map(a => a.id); let v = await x.see(); const { n } = v.income;
  v = await x.see('2027-01-06'); assert.deepEqual([v.s.filing.gaps.late, v.s.filing.gaps.wait, v.income.n, v.income.months.part.length], [{ kinds: ['ii', 'card', 'bank'], day: '2026-12-28', all: true }, '2027-01-15', n, 1]); assert.deepEqual([go(file(v)), file(v).line], [['later'], '12월 카드 자료는 1월 15일쯤 올라옵니다.']);
  v = await x.see('2027-01-20'); assert.deepEqual([go(file(v)), v.rows.filter(r => /tax-files/.test(r.id)).length], [['files'], 0], '파일은 한 줄에서만 청한다');
  // 같은 기간을 다시 받아 넣으셨는데 늘어난 것이 없으면 그것으로 다 온 것이다
  for (const f of fs.readdirSync(x.inbox)) fs.utimesSync(path.join(x.inbox, f), x.at, x.at); ok(await x.act('drop', { paths: fs.readdirSync(x.inbox).map(f => path.join(x.inbox, f)) })); v = await x.see(); assert.deepEqual([v.s.filing.gaps, go(file(v)), v.income.months.part], [undefined, ['pack'], []]); assert.match(file(v).line, /내면 됩니다\.$/);
});
test('부가세 신고 기한을 넘기면 「오늘」에 한 줄로 남고 달력은 거기서 적으시라고 한다. 통장에서 낸 것이 보이거나 두 달이 지나면 내려간다', async t => {
  const x = await year(t), row = v => v.rows.find(r => r.id === 'ops:tax-file'), line = v => x.front.pages(v.s, seat()).find(p => p.key === 'year').view.blocks.find(b => b.title === '앞으로 한 해').rows.find(r => r.name === '2026년 하반기 부가세'); let v = await x.see('2027-01-25'); assert.equal(row(v).meta, '오늘까지');
  v = await x.see('2027-01-29'); const due = v.s.filing.vat.due; assert.deepEqual([row(v).title, v.rows.filter(r => /부가세/.test(r.title)).length, v.due('vat-2026H2').late, v.s.filing.late.days], ['부가세 신고 기한이 지났습니다', 1, true, 4]); assert.match(line(v).line, /「오늘」에서 적어 주세요/); assert.deepEqual(line(v).acts, []);
  // 두 달이 지나면 「오늘」에서는 내려가고, 달력에 적으실 단추가 선다
  v = await x.see('2027-04-01'); assert.deepEqual([row(v), v.s.filing], [undefined, null]); assert.equal(line(v).acts.length, 1);
  // 기한에 맞춰 내신 것이 1월 통장에 있으면, 신고했다고 적지 않으셨어도 다시 여쭙지 않는다
  await x.see('2027-02-03'); ok(await x.act('drop', { paths: [x.put('1월.csv', F.csv(F.bank([['2027-01-20 09:00', '만든상사', 0, 900000, 9900000], ['2027-01-25 10:00', '국세 부가가치세', due, 0, 9900000 - due], ['2027-02-02 09:00', '만든상사', 0, 900000, 10800000 - due]])))] }));
  v = await x.see(); assert.deepEqual([v.due('vat-2026H2').done, v.s.filing, row(v)], [true, null, undefined]);
});
/* 위의 가게에 월급 직원과 시급 알바, 프리랜서를 두고, 세금계산서를 끊어 못 받은 돈과 앞으로 끊을 것이 있는 가게 */
async function busy(t) {
  const x = await year(t, [['2026-12-10 11:00', '김만든', 2201070, 0]]);
  x.at = day('2026-09-01'); ok(await x.act('wage.staff', { name: '김만든', kind: 'month', pay: 2450000, meal: 200000, days: '월화수목금', mins: '8시간', payday: 10, lag: true, start: '2026-03-02', age: '', family: 1, kids: 0 }));
  ok(await x.act('wage.staff', { name: '이가짜', kind: 'hour', pay: 11000, days: '토일', mins: '6시간', payday: 10, lag: true, start: '2026-09-05', age: '', family: 1, kids: 0 }));
  x.at = day('2026-12-03'); const id = ok(await x.act('payNew', { name: '정가상', work: '보정', pay: 500000 })).snap.pays.find(p => p.name === '정가상').id; ok(await x.act('paySent', { id, pay: 500000, date: '2026-12-03' }));
  x.at = day('2026-12-18'); ok(await x.act('bill.put', { no: '994-81-30625', name: '만든 상사', boss: '홍가상', mail: '', date: '2026-12-17', item: '제품 촬영', g: 1100000, added: true, claim: '02' }));
  ok(await x.act('drop', { paths: [x.put('매출.csv', F.csv(F.invoices('io', [['2026-10-15', 'S1', '777-77-77777', '새론 주식회사', 1500000, 150000, '제품 촬영']])))] }));
  return x;
}
/* 달마다 하루, 신고와 고지서가 몰리는 날을 본다 */
const DAYS = ['2026-12-19', '2027-01-06', '2027-01-20', '2027-02-08', '2027-03-08', '2027-04-20', '2027-05-20', '2027-07-20', '2027-10-20', '2027-11-20'];
test('어느 날이든 오늘의 줄과 장부의 판이 계약을 지키고, 줄마다 유주가 무엇을 챙겼는지 말할 수 있다', async t => {
  const x = await busy(t), any = giveSay('money', ''), seen = new Set();
  for (const d of DAYS) {
    const v = await x.see(d); assert.deepEqual(v.s.broken, [], d); assert.deepEqual([...x.front.faults()], [], d); assert.equal(new Set(v.rows.map(r => r.id)).size, v.rows.length, `${d} 같은 줄이 두 번 서지 않는다`);
    for (const r of v.rows) { assert.deepEqual(validateItem(r), [], `${d} ${r.id}`); const kind = kindOf(r.id), say = giveSay('money', kind); if (kind || !/^ops:tax-year$/.test(r.id)) assert.ok(kind && say !== any, `${r.id}에 할 말이 없다`); assert.ok(say.length <= 27, say); seen.add(kind); }
    for (const p of x.front.pages(v.s, seat())) assert.deepEqual(validatePage(p.view), [], `${d} ${p.key}`);
  }
  for (const k of ['wage', 'staff', 'bill', 'owed', 'income', 'pre']) assert.ok(seen.has(k), `${k} 줄이 한 번은 선다`);
});
test('어느 갈래의 적는 칸이든 고르신 것과 적으신 글은, 그 뒤에 다른 칸을 고르셔도 그대로다', async t => {
  const x = await busy(t); x.at = day('2026-12-19'); ok(await x.act('wage.daily', { name: '박하루', pay: 150000, n: 1, last: '2026-12-12', mins: '8시간', age: '' })); ok(await x.act('year.add', { name: '새 의자 잔금', g: 300000, date: '2027-01-15', every: false }));
  ok(await x.act('drop', { paths: [x.put('회사 입금.csv', F.csv(F.bank([['2026-11-20 10:00', '주식회사 달빛상사', 0, 330000, 9330000]])))] })); const paid = (await x.tax.ledger({ year: '2026' })).rows.find(r => /달빛/.test(r.name)); ok(await x.act('pick', { id: paid.id, group: paid.group, ans: 'biz' }));
  const { window, document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section'); document.body.append(host); let ctl, view; const draw = () => { const v = ctl?.bookScene(); if (v && view) view.render(v); };
  ctl = createTaxCtl({ account: () => 'member-a', now: () => 1e12, render: draw, copy() {}, openBook: () => true, setTimer: () => 0, clearTimer() {}, api: { snapshot: () => x.tax.snapshot(), ledger: v => x.tax.ledger(v), act: v => x.tax.act(v), drop: async () => ({ ok: true }), onChanged: () => () => {} } }); t.after(() => ctl.dispose()); view = createTaxBookView(host, m => ctl.book(m), document, { reduced: () => true }); ctl.start();
  for (let i = 0; i < 800 && !(ctl.bookScene()?.state === 'ready' && ctl.bookScene().rows); i++) await new Promise(r => setTimeout(r, 4)); draw();
  const s = await x.tax.snapshot(), { wage, bill, year } = s.parts, IDS = { 'wage.staff': ['', ...wage.staff.filter(p => p.kind !== 'day').map(p => p.id), wage.pays.find(p => p.kind === 'day').id], 'bill.bill': ['', bill.wait[0].id, 'from:' + bill.firms[0].id], 'bill.who': [bill.whos[0].id], 'year.add': ['', year.adds[0].id], 'year.bill': ['vat-2026H2'], 'income.filed': ['2025'] };
  const boxes = () => [...host.querySelectorAll('.tb-d [data-k]')], at = k => boxes().find(n => n.dataset.k === k), set = (n, v, ev) => { n.value = v; n.dispatchEvent(new window.Event(ev, { bubbles: true })); }, ways = n => [...n.children].map(c => c.value), others = n => (n.tagName === 'SELECT' ? ways(n).filter(v => v !== n.value) : n.type === 'date' ? ['2026-12-15', '2026-12-14'].filter(v => v !== n.value) : []);
  const lost = []; let seen = 0;
  for (const p of PARTS) for (const name of Object.keys(p.forms || {}).filter(k => p.forms[k].form)) for (const id of IDS[`${p.key}.${name}`] || ['']) {
    const open = async () => { ctl.book({ act: 'close' }); await ctl.act({ ui: 'book', form: `${p.key}.${name}`, id }); draw(); assert.ok(boxes().length, `${p.key}.${name} ${id} 칸이 열린다`); }; await open();
    for (const [k, v] of boxes().flatMap(n => { const l = others(n); return [...new Set([l[0], l.at(-1)])].filter(q => q !== undefined).map(q => [n.dataset.k, q]); })) {
      await open(); set(at(k), v, 'change'); const kept = new Map([[k, v]]); for (const n of boxes()) if (n.tagName !== 'SELECT' && n.type !== 'date') { set(n, '12', 'input'); kept.set(n.dataset.k, '12'); }
      for (const b of boxes().filter(n => n.dataset.k !== k && others(n).length).map(n => n.dataset.k)) {
        const n = at(b); if (!n) continue; const to = others(n).at(-1); set(n, to, 'change'); kept.set(b, to); seen++;
        // 고르실 것에서 빠진 값과 그 칸이 없어진 것은 지킬 수 없다
        const off = (q, now) => lost.push(`${p.key}.${name}: ${k}=${v || '(빈칸)'} 뒤에 ${b}=${to || '(빈칸)'} → ${q}=${now || '(빈칸)'}`); for (const [q, w] of kept) { const y = at(q); if (y && y.value !== w && (y.tagName !== 'SELECT' || ways(y).includes(w))) off(q, y.value); }
        // 손대지 않으신 칸은 고르신 것에 맞는 값을 따른다
        for (const f of x.front.form(x.front.of(`${p.key}.${name}`), s, { id, v: Object.fromEntries(kept) }).fields) if (f && !kept.has(f.key) && at(f.key)?.value !== (f.value || '')) off(f.key, at(f.key)?.value);
      }
    }
  }
  assert.ok(seen > 300, '칸을 넉넉히 바꿔 보았다: ' + seen); assert.equal([...new Set(lost)].slice(0, 12).join('\n'), ''); assert.deepEqual([...ctl.faults()], []);
});
test('뗀 세금은 직원의 급여와 프리랜서의 보수를 더해 한 줄로만 서고, 급여를 보내신 날을 적으시면 그달의 것으로 옮겨 간다', async t => {
  const x = await busy(t), hold = v => v.rows.filter(r => /hold/.test(r.id)).map(r => r.id.slice(-7)), taxOf = h => h.hold.rows.reduce((n, r) => n + r.a + r.b, 0); let v = await x.see('2027-01-06'); const h = v.due('hold-2026-12');
  assert.deepEqual([hold(v), h.hold.crew.n, h.hold.free.n, [...new Set(h.hold.rows.map(r => r.code))], h.g], [['2026-12'], 2, 1, ['A01', 'A25'], taxOf(h)]);
  // 8월 급여를 9월 10일에 보내셨으면 그 세금은 9월의 것이고, 둘을 더하면 앞의 금액 그대로다
  ok(await x.act('wage.sent', { id: v.wage.pays.find(p => p.name === '김만든' && p.month === '2026-08').id, date: '2026-09-10' })); v = await x.see(); const [late, now] = ['hold-2026-09', 'hold-2026-12'].map(k => v.due(k)); assert.deepEqual([hold(v), late.late, late.g + now.g], [['2026-09', '2026-12'], true, h.g]); assert.ok(late.g > 0);
  for (const d of [late, now]) ok(await x.act('year.paid', { key: d.key, g: d.g })); assert.deepEqual(hold(await x.see()), []);
});
test('직원 넷과 프리랜서 둘을 두고 몇 달을 적지 않으셔도, 밀린 달마다 줄이 늘지 않는다', async t => {
  const x = await year(t); x.at = day('2026-09-01');
  for (const [i, name] of ['김만든', '박만든', '최만든'].entries()) ok(await x.act('wage.staff', { name, kind: 'month', pay: 2350000 + i * 50000, meal: 200000, days: '월화수목금', mins: '8시간', payday: 10, lag: true, start: '2026-08-03', age: '', family: 1, kids: 0 }));
  ok(await x.act('wage.staff', { name: '이가짜', kind: 'hour', pay: 11000, days: '토일', mins: '6시간', payday: 10, lag: true, start: '2026-09-05', age: '', family: 1, kids: 0 }));
  x.at = day('2026-12-03'); for (const name of ['정가상', '유가상']) { const id = ok(await x.act('payNew', { name, work: '보정', pay: 500000 })).snap.pays.find(p => p.name === name).id; ok(await x.act('paySent', { id, pay: 500000, date: '2026-12-03' })); }
  for (const d of DAYS) { const { rows } = await x.see(d), of = w => rows.filter(r => r.id.startsWith('ops:tax-' + w)).length; assert.ok(rows.length <= 11 + of('wage-total') && of('wage-total') <= 1 && of('wage-pay') <= 4 && of('wage-ins') <= 2 && of('wage-doc') <= 2 && of('year-hold') <= 2, `${d}에 ${rows.length}줄: ${rows.map(r => r.id).join(' ')}`); }
});
