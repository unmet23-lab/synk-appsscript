// 솔리오 장부의 한 해 세금과 통장 앞일의 화면(renderer/solio-year.mjs): 「오늘」의 줄, 장부의 판, 적는 칸. 지어낸 가게의 장부를 본체와 함께 띄워 그 값으로 짓고 누른다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cashWord, part } from '../renderer/solio-year.mjs';
import { createFront, validatePage } from '../renderer/solio-tax-part.mjs';
import { buildTodayList, validateItem } from '../renderer/solio-today-list.mjs';
import { createTodayListView } from '../renderer/solio-today-list-view.mjs';
import { createTaxBookView } from '../renderer/solio-tax-book-view.mjs';
import { createTaxCtl } from '../renderer/solio-tax-ctl.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
const require = createRequire(import.meta.url), Y = require('../src/solio-year.cjs'), { duesOf } = require('../src/solio-year-dues.cjs'), { shift } = require('../src/solio-tax-days.cjs'), { takesOf } = require('../src/solio-tax-part.cjs'), { WON } = require('../src/solio-tax-takes.cjs'), F = require('./helpers/solio-tax-files.cjs'), { place } = require('./helpers/solio-tax-place.cjs');

/* 날마다 카드 매출이 들어오고 1일에 월세, 25일에 이자가 나가는 통장. extra: {날짜: [이름, 나간 돈]} */
function bankOf(from, to, { start = 5000000, sale = 200000, rent = 900000, extra = {} } = {}) {
  let left = start; const rows = [], put = (d, name, out, got = 0) => { left += got - out; rows.push([d + ' 10:00', name, out, got, left]); };
  for (let d = from; d <= to; d = shift(d, 1)) { put(d, '비씨카드', 0, sale); if (d.endsWith('-01')) put(d, '만든빌딩 월세', rent); if (d.endsWith('-25')) put(d, '만든은행 대출이자', 230000); if (extra[d]) put(d, ...extra[d]); }
  return Buffer.from('\uFEFF' + F.csv(F.bank(rows)));
}
const free = { free: true, me: '333-93-12345' };
const FREE = [['매출전자계산서목록.xls', F.xls([F.invoices('io', [['2026-03-02', '20260302-10000000-00000001', '222-22-22222', '알파상사', 1200000, 0, '강의'], ['2026-08-03', '20260803-10000000-00000002', '222-22-22222', '알파상사', 800000, 0, '강의']], free)])], ['현금영수증매출.xls', F.xls([F.cashes([['2026-05-05 11:00', 330000, 'c1']])])]];
const SHOPS = {
  넉넉한: { at: '2026-12-24', files: [['통장.csv', bankOf('2026-07-01', '2026-12-22', { extra: { '2026-10-26': ['국세 부가세 예정고지', 1080000] } })]] },
  모자라는: { at: '2026-12-24', files: [['통장.csv', bankOf('2026-07-01', '2026-12-22', { start: 1060000, sale: 45000, rent: 1100000 })]], acts: [['year.add', { name: '새 의자 잔금', g: 300000, date: '2027-01-15', every: false }]] },
  고지서: { at: '2026-10-12', files: [['통장.csv', bankOf('2026-01-02', '2026-10-11')]] },
  나눠낸: { at: '2026-10-20', files: [['통장.csv', bankOf('2026-01-02', '2026-10-19', { extra: { '2026-10-15': ['국세 부가세 예정고지', 300000] } })]] },
  십일월: { at: '2026-11-10', files: [['통장.csv', bankOf('2026-01-02', '2026-11-09', { extra: { '2026-10-26': ['국세 부가세 예정고지', 1080000] } })]] },
  여름: { at: '2027-08-15', files: [['통장.csv', bankOf('2026-01-02', '2027-08-14', { extra: { '2026-07-27': ['국세 부가세', 1500000], '2026-10-26': ['국세 부가세 예정고지', 1080000] } })]] },
  칠월: { at: '2027-07-26', files: [['통장.csv', bankOf('2027-01-02', '2027-05-19', { start: 40000000 })]] },
  놓친: { at: '2027-01-08', files: [['통장.csv', bankOf('2026-01-02', '2027-01-07')]] },
  중간부터: { at: '2026-12-02', files: [['통장.csv', bankOf('2026-10-28', '2026-12-01')]] },
  면세: { at: '2027-01-20', files: FREE },
  늦은면세: { at: '2027-02-15', files: FREE },
  빈: { at: '2026-12-24', kind: 'simple' },
};
/* 장부에 파일을 놓고, 처음 보는 표는 맞다고 한다 */
async function stock(x, { files = [], acts = [], kind }) {
  let r = { snap: await x.tax.snapshot() };
  for (const [name, data] of files) { r = await x.act('drop', { paths: [x.put(name, data)] }); for (let n = 0; n < 9 && r.snap.doubts.length; n++) r = await x.act('sure', { id: r.snap.doubts[0].id, ok: true }); }
  if (kind) r = await x.act('kind', { kind, all: true }); for (const [what, v] of acts) { r = await x.act(what, v); assert.equal(r.ok, true, r.message); }
  assert.deepEqual(r.snap.broken, []); return r.snap;
}
const HAD = new Map(), snapOf = async (t, name) => { if (!HAD.has(name)) HAD.set(name, structuredClone(await stock(place(t, { at: new Date(SHOPS[name].at + 'T15:00:00'), parts: [Y] }), SHOPS[name]))); return structuredClone(HAD.get(name)); };

const front = createFront([part]), x = front.toolsOf('year'), TAKES = { ...takesOf([Y]), 'income.filed': { year: { ok: v => /^20\d\d$/.test(v) } } }, screen = (more = {}) => ({ fields: {}, mem: {}, given: {}, failed: {}, ...more });
/* 단추의 부탁이 본체가 받는 꼴인가 */
function asks(tax, what) {
  if (!tax) return; const { do: name, ui, ...v } = tax;
  if (ui) { assert.ok(ui === 'book' || ui === 'go' || Object.hasOwn(part.ui, ui.replace(/^year\./, '')), what + ui); if (tax.form) assert.ok(['income.paid', 'income.filed'].includes(tax.form) || Object.hasOwn(part.forms, tax.form.replace(/^year\./, '')), what + tax.form); assert.ok([undefined, '', 'year', 'income'].includes(tax.page), what + tax.page); return; }
  if (['hometax', 'wetax', 'files'].includes(name)) return; assert.ok(Object.hasOwn(TAKES, name), what + name); for (const [k, t] of Object.entries(TAKES[name])) assert.ok(v[k] === undefined ? t.may : t.ok(v[k]), `${what} ${name}.${k}: ${v[k]}`); assert.deepEqual(Object.keys(v).filter(k => !Object.hasOwn(TAKES[name], k)), [], what + name);
}
/* 화면에 서는 글을 모두 모은다. 열쇠와 부탁은 뺀다 */
const HIDE = new Set(['id', 't', 'act', 'key', 'kind', 'run', 'fp', 'src', 'band', 'bot']), words = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(words) : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !HIDE.has(k) && !(k === 'acts' && typeof v[k]?.[0] === 'string')).flatMap(([, y]) => words(y)) : []);
function clean(v, what) { for (const w of words(v)) { assert.doesNotMatch(w, /[·—–]|undefined|NaN|null|\[object|환급|대신 신고|\bAI\b|Claude|GPT/, `${what}: ${w}`); assert.doesNotMatch(w, / {2}|\s$|,\.|\.\.|원원|쯤쯤|약 약|-0/, `${what}: ${w}`); } }
/* 줄과 판을 함께 지어 계약과 부탁과 글을 본다 */
function look(s, u = screen(), what = '') {
  const rows = front.rows(s, u), [page] = front.pages(s, u); assert.deepEqual([...front.faults().values()].map(String), [], what);
  for (const r of rows) { assert.deepEqual(validateItem(r), [], what + r.title); r.detail.acts.forEach(a => asks(a.run.tax, r.title)); clean(r, what + r.title); }
  if (page) { assert.deepEqual(validatePage(page.view), [], what); page.view.acts.forEach(a => asks(a.run.tax, page.label)); clean(page.view, what + page.label); }
  return { rows, view: page?.view, row: rows[0] };
}
const big = r => r.detail.acts.filter(a => !a.block).map(a => a.label), gold = l => l.filter(a => a.go).map(a => a.label), block = (v, t, title) => (v.blocks || v.detail.blocks).find(b => b.t === t && (!title || b.title === title)), one = (view, title, name) => block(view, 'list', title)?.rows.find(r => r.name.includes(name));
const edit = (s, key, more) => { Object.assign(s.parts.year.dues.find(v => v.key === key), more); return s; };

test('가게마다 줄과 판이 계약을 지키고, 단추의 부탁은 본체가 받는 꼴이며, 글에 흠이 없다', async t => {
  const titles = {}; for (const name of Object.keys(SHOPS)) { const { rows, view } = look(await snapOf(t, name), screen(), name + ': '); titles[name] = rows.map(r => r.title.replace(/[\d,]+만 원/, 'N만 원')); assert.equal(view.label, '한 해 세금'); assert.ok(gold(view.acts).length <= 1); }
  assert.deepEqual(titles, { 넉넉한: [], 모자라는: ['2월 1일 무렵 통장이 N만 원쯤 모자랍니다'], 고지서: ['10월에 미리 낼 부가세 약 N만 원'], 나눠낸: ['10월에 미리 낼 부가세 약 N만 원'], 십일월: [], 여름: [], 칠월: ['4월 부가세 고지서, 내셨나요'], 놓친: ['10월 부가세 고지서, 내셨나요'], 중간부터: ['10월 부가세 고지서, 내셨나요'], 면세: ['사업장 현황신고 하기'], 늦은면세: ['사업장 현황신고 하기'], 빈: [] });
  assert.deepEqual([front.rows({ today: '2026-12-24' }, screen()), front.pages({ today: '2026-12-24', parts: {} }, screen())], [[], []], '줄 값이 없으면 서지 않는다');
});

test('장부의 판: 낼 것과 낸 것이 날짜로 서고, 이미 「오늘」에 줄이 있는 세금에는 단추를 달지 않는다', async t => {
  const s = await snapOf(t, '넉넉한'), { view } = look(s), y = s.parts.year, vat = y.dues.find(v => v.key === 'vat-2026H2'), man = n => `약 ${Math.round(n / 1e4)}만 원`;
  assert.equal(view.head, `다음에 낼 세금은 1월 25일, ${man(vat.g)}입니다`); assert.deepEqual(view.blocks.map(b => b.title || b.t), ['앞으로 한 해', '앞으로 석 달의 통장', 'bars', 'say', '앞으로 나갈 돈', '2026년에 낸 세금']);
  assert.deepEqual(block(view, 'list', '앞으로 한 해').rows.map(r => [r.k, r.name, r.text]), [['1월 25일', '2026년 하반기 부가세', man(vat.g)], ['4월 26일', '부가세 예정고지', man(y.dues.find(v => v.key === 'pre-2027-04').g)], ['5월 31일', '2026년 종합소득세', '아직 모름'], ['5월 31일', '2026년 지방소득세', '아직 모름'], ['7월 26일', '2027년 상반기 부가세', '아직 모름'], ['10월 25일', '부가세 예정고지', '아직 모름'], ['11월 30일', '종합소득세 중간예납', '아직 모름']]);
  assert.ok(block(view, 'list', '앞으로 한 해').rows.every(r => !r.acts.length), '아직 낼 때가 아니다'); assert.deepEqual(block(view, 'list', '2026년에 낸 세금').rows.map(r => [r.k, r.name, r.line, r.text, r.done, r.acts]), [['10월 26일', '부가세 예정고지', '통장에서 낸 것을 보았습니다.', '1,080,000원', true, []]]);
  assert.deepEqual(block(view, 'list', '앞으로 나갈 돈').rows.map(r => [r.k, r.name, r.text]), [['1일', '만든빌딩 월세', '900,000원'], ['25일', '만든은행 대출이자', '230,000원']]);
  // 지금 신고하는 부가세와 4대보험료, 직원의 지급명세서는 다른 갈래의 줄에서 적는다. 뗀 세금은 이 갈래의 것이라 여기서도 바로 적으신다. 달마다 되풀이되는 것은 네 번부터 한 줄로 접는다
  const late = await snapOf(t, '놓친'); assert.equal(late.filing.key, '2026H2'); assert.match(one(look(late).view, '앞으로 한 해', '하반기 부가세').line, /「오늘」에 신고하기 줄이 서 있습니다\.$/);
  const due = (type, m, more) => ({ key: `${type}-2026-${m}`, type, date: `2027-0${m}-10`, name: `${m}월 ${type === 'hold' ? '원천세' : '4대보험료'}`, g: 33000, sure: true, done: false, why: '까닭입니다.', act: 'both', open: '2026-12-01', ...(type === 'hold' ? { hold: { state: 'new', was: 0, owe: [30000, 3000], tax: [30000, 3000], rows: [], waits: [] } } : {}), ...more }), paid = [1, 2, 3, 4].map(m => due('hold', m, { key: `hold-2026-0${m}`, date: `2026-0${m + 1}-10`, done: true, paid: { date: `2026-0${m + 1}-09`, g: 33000 } }));
  // 낼 돈이 0원인 부가세는 냈다가 아니라 신고했다고 적는다
  const zero = look(edit(structuredClone(s), 'vat-2026H2', { g: 0, date: '2026-12-01', open: '2026-11-01', late: true, now: undefined })).view, z = one(zero, '앞으로 한 해', '하반기 부가세'); assert.deepEqual([z.text, z.acts.map(id => zero.acts.find(a => a.id === id).label)], ['신고만', ['신고했어요']]);
  y.dues.push(due('hold', 1), due('ins', 1), due('paper', 2, { staff: true, act: 'file' }), ...paid); const more = look(s).view; assert.deepEqual(['1월 원천세', '1월 4대보험료'].map(name => one(more, '앞으로 한 해', name).acts), [['paid.hold-2026-1'], []]); assert.deepEqual([one(more, '2026년에 낸 세금', '원천세').name, one(more, '2026년에 낸 세금', '원천세').line, one(more, '2026년에 낸 세금', '원천세').text], ['원천세 4번', '2월부터 5월까지', '132,000원']);
  assert.deepEqual(block(more, 'choice').acts.map(id => more.acts.find(a => a.id === id)).map(a => [a.label, a.on]), [['달마다 내요', true], ['반기마다 내요', false]]); assert.equal(block(view, 'choice'), undefined, '뗀 세금이 없는 가게에는 여쭙지 않는다');
});

test('과세 유형을 고르지 않으셨거나 법인이면 그렇다고 말하고, 금액을 모르는 세금은 이름으로 말한다', async t => {
  const s = await snapOf(t, '넉넉한'); assert.match(look(s).view.lead, /^과세 유형을 아직 고르지 않으셔서 일반과세자로 계산했습니다/); s.kind.known = true; assert.match(look(s).view.lead, /^장부로 계산한 예상 금액입니다/); s.kind.corp = true; assert.match(look(s).view.lead, /법인의 날짜/);
  edit(s, 'vat-2026H2', { g: null, now: undefined }); assert.equal(look(s).view.head, '다음에 낼 세금은 2026년 하반기 부가세, 1월 25일까지입니다'); const empty = await snapOf(t, '빈'); empty.parts.year.dues = []; assert.equal(look(empty).view.head, '앞으로 한 해에 낼 세금');
});

test('예정고지의 줄: 고지서가 오는 동안은 접어 두고, 적으신 금액으로 냈다고 적는다', async t => {
  const s = await snapOf(t, '고지서'), key = 'pre-2026-10', g = s.parts.year.dues.find(v => v.key === key).g, on = (today, u, more) => { const c = structuredClone(s); c.today = today; if (more) edit(c, key, more); return front.rows(c, u || screen()).find(r => r.id === 'ops:tax-year-' + key); };
  let r = look(s).row; assert.deepEqual([r.band, r.rank, r.meta, r.line], ['now', 184, '14일 남음', '고지서로 냅니다. 10월 26일까지입니다.']); assert.deepEqual([big(r), gold(r.detail.acts)], [['홈택스 열기', '냈어요', '고지서가 안 왔어요', '한 해 세금 보기'], ['홈택스 열기']]); assert.deepEqual(block(r, 'big').lines, ['10월 26일까지, 14일 남았습니다', '장부로 계산한 예상 금액입니다']); assert.equal(block(r, 'fields').fields[0].value, g.toLocaleString('ko-KR'));
  assert.equal(on('2026-09-30'), undefined); assert.deepEqual([on('2026-10-01').band, on('2026-10-10').band, on('2026-10-10').line, on('2026-10-11').band, on('2026-10-26').meta], ['week', 'week', '10월 10일까지 고지서가 옵니다.', 'now', '오늘까지']); assert.equal(on('2026-10-03', null, { noted: true, sure: true, g: 987000 }).band, 'now', '금액을 적으셨으면 고지서가 온 것이다'); assert.equal(on('2026-10-12', null, { noted: true, sure: true, g: 987000 }).title, '10월에 미리 낼 부가세 987,000원');
  // 금액을 모르면 적으셔야 누를 수 있다
  const pay = r => r.detail.acts.find(a => a.id === 'paid'), blank = on('2026-10-12', null, { g: null }); assert.deepEqual([blank.title, pay(blank).disabled], ['10월에 미리 낼 부가세 확인하기', true]); const field = x.field('g', key); assert.equal(pay(on('2026-10-12', screen({ fields: { [field]: '1,080,000' } }), { g: null })).disabled, false); assert.equal(pay(on('2026-10-12', screen({ fields: { [field]: '모름' } }))).disabled, true);
  // 기한이 지났는데 낸 것이 보이지 않으면 한 달 반까지, 그리고 그 돈을 빼는 신고 달에 한 번 더 여쭙는다
  const late = { late: true }; r = on('2026-11-20', null, late); assert.deepEqual([r.title, r.rank, gold(r.detail.acts), big(r)], ['10월 부가세 고지서, 내셨나요', 37, ['냈어요'], ['냈어요', '고지서가 안 왔어요', '통장 파일 넣기', '한 해 세금 보기']]); assert.deepEqual(['2026-12-10', '2026-12-11', '2026-12-31', '2027-01-01', '2027-01-27', '2027-01-28', '2027-07-05'].map(d => !!on(d, null, late)), [true, false, false, true, true, false, false]);
  // 통장 자료가 그때를 모두 덮고 거기서 세금을 내시는 가게면, 보이지 않는다고 분명히 말한다
  const seen = look(await snapOf(t, '놓친')).row; assert.equal(seen.line, '통장에 세금 낸 줄이 없습니다.'); const c = await snapOf(t, '놓친'); c.parts.year.payer = true; assert.equal(look(c).row.line, '통장에 낸 것이 보이지 않습니다.');
  // 법인의 예정신고에는 고지서가 없다
  r = on('2026-10-12', null, { type: 'corpvat', act: 'both', g: null }); assert.deepEqual([r.title, big(r)], ['10월 부가세 예정신고 하기', ['홈택스 열기', '신고했어요', '한 해 세금 보기']]);
});

test('통장에서 일부만 보인 세금: 남은 금액을 말하고, 이것이 전부였는지 여쭙는다', async t => {
  const s = await snapOf(t, '나눠낸'), key = 'pre-2026-10', { g } = s.parts.year.dues.find(v => v.key === key), { row: r, view } = look(s), field = block(r, 'fields').fields[0], due = one(view, '앞으로 한 해', '예정고지'), label = (v, l) => l.map(id => v.acts.find(a => a.id === id).label); assert.ok(g > 300000);
  // 칸에 미리 적힌 것은 통장에서 본 금액이다. 고치지 않고 누르시면 그 금액으로 적힌다
  assert.deepEqual([block(r, 'big').n, block(r, 'big').lines[1], field.value, field.side], [g, '통장에서 나간 만큼을 뺀 나머지입니다', '300,000', '다르면 고쳐 주세요']); assert.match(r.detail.lead, /^10월 15일에 300,000원이 나간 것을 보았습니다\. 예상한 [\d,]+원에 못 미쳐 나머지를 아직 낼 돈으로 둡니다\.$/);
  assert.deepEqual([due.text, label(view, due.acts)], [`약 ${Math.round(g / 1e4)}만 원`, ['다 냈어요', '금액 적기']]); assert.match(due.line, /나머지를 아직 낼 돈으로 둡니다\. 이미 다 내셨으면 적어 주세요\.$/); assert.equal(part.forms.bill.form(s, {}, key).fields[0].value, '300,000');
  // 고지서의 금액을 적으셨으면 그 금액이 적힌다. 기한이 지나면 한 줄에 다 들어가는 말로 여쭙는다
  const noted = look(edit(structuredClone(s), key, { noted: true, sure: true, g: 700000 })); assert.deepEqual([block(noted.row, 'fields').fields[0].value, label(noted.view, one(noted.view, '앞으로 한 해', '예정고지').acts)], ['1,000,000', ['다 냈어요', '금액 고치기']]);
  const late = edit(structuredClone(s), key, { late: true }); late.today = '2026-10-28'; assert.deepEqual([look(late).row.title, look(late).row.line, look(late).row.detail.lead.endsWith('이미 다 내셨으면 적어 주세요. 1월에 낼 부가세에서 그만큼 뺍니다.')], ['10월 부가세 고지서, 내셨나요', '일부만 나간 것이 보입니다.', true]);
});

test('기한이 지난 것: 신고만 적으신 세금은 낸 것이 보이지 않는다고 말하고, 「오늘」에 줄이 있는 것은 거기서 적으시게 한다', async t => {
  const s = await snapOf(t, '고지서'), y = s.parts.year, line = name => { const { view } = look(s), v = one(view, '앞으로 한 해', name); return v && [v.line, v.text, v.alert, v.acts.map(id => view.acts.find(a => a.id === id).label)]; }, was = line('상반기 부가세'); assert.deepEqual([was[0], was[2], was[3]], ['넣으신 통장에는 세금을 낸 줄이 없습니다. 다른 통장이나 카드로 내셨으면 적어 주세요.', false, ['냈어요']]);
  y.payer = true; edit(s, 'vat-2026H1', { filed: true }); assert.deepEqual(line('상반기 부가세').filter((_, i) => i !== 1), ['신고했다고 적으셨는데, 통장에 낸 것은 보이지 않습니다. 내셨으면 적어 주세요.', true, ['냈어요']]); y.bank.to = '2026-07-27'; edit(s, 'vat-2026H1', { filed: false }); assert.deepEqual(line('상반기 부가세').filter((_, i) => i !== 1), ['그때의 통장 자료가 없어 내셨는지 모릅니다. 내셨으면 적어 주세요.', false, ['냈어요']], '기한 날에 받은 파일에는 그날 낸 것이 아직 없을 수 있다'); y.bank.to = '2026-10-11';
  const over = (type, m, more) => ({ key: `${type}-2026-${m}`, type, date: `2026-${m}-10`, name: `${Number(m) - 1}월 ${type === 'ins' ? '4대보험료' : '간이지급명세서'}`, g: type === 'ins' ? 400000 : 0, sure: true, done: false, late: true, why: '까닭입니다.', act: type === 'ins' ? 'pay' : 'file', open: `2026-${m}-01`, ...more });
  y.dues.push(over('ins', '09', { g: 255000, part: { date: '2026-09-10', g: 145000 } }), over('paper', '08', { staff: true })); assert.deepEqual([line('8월 4대보험료'), line('7월 간이지급명세서')], [['까닭입니다. 이미 다 내셨으면 「오늘」에서 적어 주세요.', '255,000원', true, []], ['신고 기한이 지났습니다. 이미 신고하셨으면 「오늘」에서 적어 주세요.', '신고만', true, []]]);
  // 직원의 일이면 급여의 줄에서 적으시고, 프리랜서의 간이지급명세서는 다른 곳에 줄이 없어 여기서 적으신다
  const had = y.dues, work = over('work', '09', { name: '8월 근로내용 확인신고서', staff: true }); y.dues = [work, over('paper', '10', { name: '프리랜서 9월 간이지급명세서' })]; assert.deepEqual([line('8월 근로내용 확인신고서'), line('프리랜서 9월 간이지급명세서')], [['신고 기한이 지났습니다. 이미 신고하셨으면 「오늘」에서 적어 주세요.', '신고만', true, []], ['신고 기한이 지났습니다. 이미 신고하셨으면 적어 주세요.', '신고만', true, ['신고했어요']]]);
  // 많으면 달마다 내는 지급명세서와 확인신고서부터 빼고 넷까지 보인다
  y.dues = [...had, work, ...['05', '06', '07'].map(m => over('ins', m)), over('paper', '09', { key: 'paper-x' })]; const names = block(look(s).view, 'list', '앞으로 한 해').rows.filter(r => r.alert || r.line.includes('적어 주세요')).map(r => r.name); assert.deepEqual(names.length, 4); assert.equal(names.some(n => /지급명세서|확인신고서/.test(n)), false);
  // 지방소득세는 종합소득세와 한 번에 적으신다. 둘 다 밀렸고 넷이 넘으면 종합소득세가 남고, 넷까지면 둘 다 선다
  const may = (n, ...types) => { y.dues = [...types.map(type => over(type, '06', { key: type + '-2025', name: type === 'income' ? '2025년 종합소득세' : '2025년 지방소득세', g: 1250000, act: 'both' })), ...['07', '08', '09'].slice(0, n).map(m => over('ins', m))]; return block(look(s).view, 'list', '앞으로 한 해').rows.map(r => r.name.replace(/\d월 /, '')); };
  assert.deepEqual([may(3, 'income', 'local'), may(2, 'income', 'local'), may(3, 'local')], [['2025년 종합소득세', '4대보험료', '4대보험료', '4대보험료'], ['2025년 종합소득세', '2025년 지방소득세', '4대보험료', '4대보험료'], ['2025년 지방소득세', '4대보험료', '4대보험료', '4대보험료']]);
});

test('금액을 모르는 지난 고지는 금액부터 적으시고, 적으신 만큼 다음 부가세에서 빠진다', async t => {
  const s = await snapOf(t, '중간부터'), key = 'pre-2026-10', acts = s => { const { view } = look(s), r = one(view, '앞으로 한 해', '예정고지'); return [r.text, r.acts.map(id => view.acts.find(a => a.id === id).label)]; };
  assert.deepEqual([acts(s), look(s).row.detail.acts.find(a => a.id === 'paid').disabled], [['아직 모름', ['금액 적기', '안 왔어요']], true]);
  // 법인의 고지는 「오늘」에서 여쭙지 않아도 여기서는 적으실 수 있다. 금액을 알면 「냈어요」 한 번이다
  const corp = edit(await snapOf(t, '중간부터'), key, { type: 'corpvat' }); assert.deepEqual([acts(corp)[1], look(corp).rows], [['금액 적기', '안 왔어요'], []]); assert.deepEqual(acts(edit(corp, key, { g: 987000, sure: true, noted: true })), ['987,000원', ['냈어요', '안 왔어요']]);
  const o = await open(t, '중간부터'), due = () => Number(/자료로는 ([\d,]+)원입니다/.exec(one(o.scene().page, '앞으로 한 해', '하반기 부가세').line)[1].replaceAll(',', '')); o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); const was = due();
  o.press('금액 적기'); await o.until(() => o.scene().form, '고지서의 칸'); o.draw(); o.fill({ g: '300,000', paid: 'yes' }); o.save(); await o.until(() => !o.scene().form, '적힌다'); assert.deepEqual(o.sent.at(-1), { do: 'year.paid', key, g: 300000 });
  await o.until(() => one(o.scene().page, '2026년에 낸 세금', '예정고지'), '낸 것으로 옮겨 간다'); assert.deepEqual([one(o.scene().page, '2026년에 낸 세금', '예정고지').text, one(o.scene().page, '앞으로 한 해', '예정고지'), o.row(key), was - due()], ['300,000원', undefined, undefined, 300000]);
});

/* 뗀 세금의 상황을 셈(duesOf)으로 지어, 본체가 넘기는 꼴로 화면 값에 얹는다. crew: 직원 두 분의 급여, hired: 프리랜서 한 분의 보수(3.3%) */
const crew = (month, a, more) => ({ who: 'crew', month, n: 2, pay: 4500000, a, b: a / 10, rows: [{ code: 'A01', work: month, n: 2, pay: 4500000, a, b: a / 10 }], ...more }), hired = (month, pay, more) => ({ who: 'free', month, n: 1, names: ['이한결'], pay, a: Math.round(pay * .03), b: Math.round(pay * .003), ...more });
async function holds(t, today, { parts, ...v }) {
  const s = await snapOf(t, '빈'), dues = duesOf({ today, kinds: 'normal', vat: () => null, miss: () => [], ...v }).filter(d => ['hold', 'ins', 'paper'].includes(d.type)).map(({ ids, still, seen, by, marked, rests, ask, ...d }) => (ask ? { ...d, ask: { date: ask.date, g: ask.g, ...(ask.rest ? { rest: ask.rest } : {}) } } : d));
  s.today = today; Object.assign(s.parts, parts); Object.assign(s.parts.year, { dues, bank: v.bank || null, payer: !!v.payer }); const all = look(s, screen(), today + ' '); return { ...all, s, holds: all.rows.filter(r => r.id.startsWith('ops:tax-year-hold-')) };
}
const DEC = 'hold-2026-12', BOTH = { pays: [hired('2026-12', 1000000)], wage: { held: [crew('2026-12', 50000)], ins: [{ month: '2026-12', g: 480000, done: false }] } }, MARK = { [DEC]: { date: '2027-01-05', g: 88000, by: { crew: [50000, 5000], free: [30000, 3000] } } };
const face = r => [r.rank, r.title, r.line, r.meta, big(r), gold(r.detail.acts)], given = r => r.detail.acts.find(a => a.id === 'paid').run.tax, rowsIn = (r, kind) => block(r, kind)?.rows, notes = r => (rowsIn(r, 'alerts') || []).map(a => a.text), inPage = (view, name) => { const r = one(view, '앞으로 한 해', name); return r && [r.line, r.text, r.alert === true, r.acts.map(id => view.acts.find(a => a.id === id).label)]; };

test('뗀 세금의 줄: 직원과 프리랜서의 것이 한 줄이고, 낼 금액과 신고서에 옮겨 적을 표가 함께 선다', async t => {
  const { holds: [r], view } = await holds(t, '2027-01-05', BOTH); assert.deepEqual([r.id, r.band, ...face(r)], ['ops:tax-year-' + DEC, 'now', 185, '뗀 세금 88,000원 내기', '12월에 뗀 세금입니다. 1월 11일까지입니다.', '6일 남음', ['홈택스 열기', '위택스 열기', '냈어요', '한 해 세금 보기'], ['홈택스 열기']]);
  assert.equal(r.detail.lead, '12월에 직원 2명에게 보낸 급여 4,500,000원과 프리랜서 1명에게 보낸 보수 1,000,000원에서 떼어 둔 돈입니다. 1월 11일까지 냅니다.'); assert.deepEqual(given(r), { do: 'year.paid', key: DEC, g: 88000 }, '보신 금액을 함께 보낸다');
  assert.deepEqual(rowsIn(r, 'table'), [['홈택스에서 낼 소득세', '80,000원'], ['위택스에서 낼 지방소득세', '8,000원'], ['간이지급명세서 내는 날', '2월 1일까지']]); assert.deepEqual(rowsIn(r, 'sheet'), [['간이세액(A01)', '2명', '4,500,000', '50,000', '5,000'], ['사업소득(A25)', '1명', '1,000,000', '30,000', '3,000']], '일한 달은 칸이 아니라 글로 말한다. 칸을 하나 더 세우면 가장 좁은 창에서 끝 칸이 잘린다');
  assert.deepEqual([notes(r), r.detail.note], [[], '신고서의 귀속연월과 지급연월에는 2026년 12월을 적습니다. 프리랜서가 일한 달은 보낸 달로 두었으니, 다르면 고쳐 적어 주세요. 홈택스에서 내신 뒤, 위택스에서 지방소득세를 따로 냅니다.']);
  // 기한 이레 전부터 선다. 판에는 그 앞에도 있고, 낼 수 있는 달이 되면 거기서도 바로 적으신다. 12월이 끝나기 전에는 더 주실 수 있어 「약」이 붙는다
  assert.deepEqual([(await holds(t, '2027-01-03', BOTH)).holds.length, (await holds(t, '2027-01-04', BOTH)).holds.length], [0, 1]); const said = '직원과 프리랜서에게 주실 때 떼어 둔 세금입니다. 소득세는 홈택스에서, 지방소득세는 위택스에서 냅니다.'; assert.deepEqual([inPage((await holds(t, '2026-12-30', BOTH)).view, '12월 원천세'), inPage((await holds(t, '2027-01-02', BOTH)).view, '12월 원천세')], [[said, '약 9만 원', false, []], [said, '88,000원', false, ['냈어요']]]);
  assert.deepEqual(view.acts.find(a => a.id === 'paid.' + DEC).run.tax, given(r)); assert.equal(view.head, '다음에 낼 돈은 1월 11일, 약 57만 원입니다', '같은 날의 4대보험료까지 더한다');
  // 보냈다고 적지 않으신 급여가 있으면 먼저 적으시게 한다. 그 급여에서 뗀 세금도 같은 신고서에 든다
  const unsent = async (...pays) => notes((await holds(t, '2027-01-05', { ...BOTH, parts: { wage: { pays: pays.map(([name, day]) => ({ name, month: day.slice(0, 7), day })) } } })).holds[0]), say = who => [`${who} 급여를 아직 보냈다고 적지 않으셨습니다. 12월에 보내셨으면 먼저 적어 주세요. 그 급여에서 뗀 세금도 함께 냅니다.`];
  assert.deepEqual([await unsent(['김가상', '2026-12-25'], ['이모의', '2027-01-25']), await unsent(['이모의', '2027-01-25']), await unsent(['김가상', '2026-10-25'], ['이모의', '2026-12-25']), await unsent(['김가상', '2026-12-10'], ['이모의', '2026-12-10'], ['박다른', '2026-12-10'], ['박다른', '2026-12-20'])], [say('김가상님의'), [], say('김가상님과 이모의님의'), say('김가상님 등 3명의')]);
});

test('뗀 세금의 줄: 기한이 지나거나 낼 세금이 없거나 일부만 나갔으면 지금 하실 일이 달라진다', async t => {
  const row = async (today, v) => (await holds(t, today, v)).holds[0], late = '1월 11일 기한이 지났습니다.';
  let r = await row('2027-01-15', BOTH); assert.deepEqual(face(r), [36, '12월에 뗀 세금 88,000원 내기', late, '기한 지남', ['홈택스 열기', '위택스 열기', '냈어요', '통장 파일 넣기'], ['홈택스 열기']]); assert.match(r.detail.lead, /그때의 통장 자료가 없어 내셨는지 모릅니다\. 내셨으면 적어 주세요\. 아직이면 오늘 내시는 편이 낫습니다\.$/);
  r = await row('2027-01-15', { ...BOTH, bank: { from: '2026-07-01', to: '2027-01-14' }, payer: true }); assert.deepEqual([r.line, big(r).at(-1)], [late, '한 해 세금 보기']); assert.match(r.detail.lead, /기한이 지났는데 통장에 낸 것이 보이지 않습니다\. 내셨으면 적어 주세요\. 아직이면 오늘 내시는 편이 낫습니다\.$/);
  // 낼 세금이 없어도 홈택스에 신고는 하신다. 위택스에 하실 일은 없다
  const zero = { wage: { held: [crew('2026-12', 0)] } }; r = await row('2027-01-08', zero); assert.deepEqual(face(r), [185, '12월 원천세 신고하기', '낼 세금은 없습니다. 1월 11일까지입니다.', '3일 남음', ['홈택스 열기', '신고했어요', '한 해 세금 보기'], ['홈택스 열기']]); assert.deepEqual([rowsIn(r, 'table'), rowsIn(r, 'sheet').length, given(r).g], [undefined, 1, 0]);
  assert.equal(r.detail.lead, '12월에 직원 2명에게 보낸 급여 4,500,000원에서는 뗀 세금이 없습니다. 그래도 홈택스에 신고는 하셔야 합니다. 1월 11일까지 하시면 됩니다.'); r = await row('2027-01-18', zero); assert.deepEqual([r.rank, r.title, r.line], [36, '12월 원천세 신고하기', '1월 11일 기한이 지났습니다.']);
  // 소득세만 통장에서 나갔으면 남은 것은 지방소득세이고, 누르실 곳도 위택스다
  r = await row('2027-01-08', { ...BOTH, seen: [{ id: 'a', date: '2027-01-07', g: 80000, word: '국세' }] }); assert.deepEqual(face(r), [185, '뗀 세금 8,000원 내기', '지방소득세가 남았습니다. 1월 11일까지입니다.', '3일 남음', ['위택스 열기', '다 냈어요', '한 해 세금 보기'], ['위택스 열기']]);
  assert.deepEqual([rowsIn(r, 'table').slice(0, 2), given(r).g], [[['위택스에서 낼 지방소득세', '8,000원'], ['통장에서 이미 나간 금액', '80,000원']], 88000]); assert.match(r.detail.lead, /^1월 7일에 80,000원이 나간 것을 보았습니다\./);
  // 장부로 센 금액과 다르게 나간 것이 있으면 저절로 적지 않고 여쭙는다. 늦게 내셔서 가산세가 붙은 것일 수 있다
  const { holds: [q], view } = await holds(t, '2027-01-18', { ...BOTH, seen: [{ id: 'a', date: '2027-01-14', g: 82470, word: '국세' }, { id: 'b', date: '2027-01-14', g: 8240, word: '지방세' }] }); assert.deepEqual(face(q), [36, '12월 원천세, 내셨나요', '1월 14일에 90,710원이 나갔습니다.', '기한 지남', ['냈어요', '다른 돈이에요', '홈택스 열기', '한 해 세금 보기'], ['냈어요']]);
  assert.deepEqual([q.detail.acts.find(a => a.id === 'not').run.tax, inPage(view, '12월 원천세').slice(1)], [{ do: 'year.not', key: DEC }, ['88,000원', false, ['냈어요', '다른 돈이에요']]]);
});

test('뗀 세금의 줄: 여쭌 돈이 낼 금액에 못 미치면 얼마가 남는지 보이고, 적으신 뒤에는 나머지를 내시게 한다', async t => {
  // 12월에 뗀 88,000원 가운데 66,000원이 나갔다
  const seen = [{ id: 'a', date: '2027-01-07', g: 60000, word: '국세' }, { id: 'b', date: '2027-01-08', g: 6000, word: '지방세' }], one = async (v = {}) => { const { holds: [r], view } = await holds(t, '2027-01-09', { ...BOTH, seen, ...v }); return { r, page: inPage(view, '12월 원천세') }; }, on = async (v = {}) => (await holds(t, '2027-01-09', { ...BOTH, seen, ...v })).view, erase = view => view.acts.map(a => a.run?.tax).filter(v => v?.do === 'year.unpay');
  let { r, page } = await one(); assert.deepEqual(face(r), [185, '12월 원천세, 내셨나요', '1월 8일에 66,000원이 나갔습니다.', '2일 남음', ['냈어요', '다른 돈이에요', '홈택스 열기', '한 해 세금 보기'], ['냈어요']]); assert.deepEqual([rowsIn(r, 'table'), given(r).g], [[['1월 8일에 나간 금액', '66,000원'], ['낼 금액', '88,000원'], ['아직 안 낸 금액', '22,000원', true]], 88000]);
  assert.match(r.detail.lead, /적으시면 나머지 22,000원은 낼 돈으로 남습니다\.$/); assert.deepEqual(page.slice(1), ['88,000원', false, ['냈어요', '다른 돈이에요']]);
  // 나간 만큼만 적은 뒤다. 고쳐 신고하고 나머지를 내시되, 세무사님이 정하신 금액이 맞으면 그대로 끝내실 수 있다
  const told = by => ({ paid: { [DEC]: { date: '2027-01-08', at: '2027-01-09', g: 66000, by, ids: ['a', 'b'], rest: true } } }); ({ r, page } = await one(told({ crew: [50000, 5000], free: [10000, 1000] }))); assert.deepEqual(face(r), [185, '12월 원천세 고쳐 신고하기', '내신 금액과 장부로 센 금액이 다릅니다.', '2일 남음', ['홈택스 열기', '위택스 열기', '고쳐 신고했어요', '한 해 세금 보기'], ['홈택스 열기']]);
  assert.deepEqual([rowsIn(r, 'table').slice(0, 4), block(r, 'say').text, page.slice(1)], [[['새로 적을 세금', '88,000원'], ['이미 냈다고 적으신 금액', '66,000원'], ['홈택스에서 더 낼 소득세', '20,000원', true], ['위택스에서 더 낼 지방소득세', '2,000원', true]], '이미 고쳐 신고하셨거나 내신 금액이 맞으면 「고쳐 신고했어요」만 눌러 주세요.', ['22,000원', false, ['고쳐 신고했어요', '적은 것 지우기']]]);
  // 잘못 누르신 것이면 판에서 지우신다. 「오늘」의 줄에는 큰 단추가 이미 넷이다. 아직 적으신 것이 없으면 지우실 것도 없다
  assert.deepEqual(erase(await on(told({ crew: [50000, 5000], free: [10000, 1000] }))), [{ do: 'year.unpay', key: DEC }]); assert.deepEqual([erase(await on()), erase(await on({ seen: [] }))], [[], []]);
  // 나머지까지 통장에서 보여 저절로 끝난 달도, 앞서 답하신 것은 지우실 수 있다
  const end = await on({ ...told({ crew: [50000, 5000], free: [10000, 1000] }), seen: [...seen, { id: 'c', date: '2027-01-09', g: 20000, word: '국세' }, { id: 'd', date: '2027-01-09', g: 2000, word: '지방세' }] }), last = block(end, 'list', '2027년에 낸 세금').rows.find(r => r.name === '12월 원천세'); assert.deepEqual([last.line, last.text, erase(end)], ['통장에서 낸 것을 보았습니다.', '88,000원', [{ do: 'year.unpay', key: DEC }]]);
  // 소득세는 다 내셨고 지방소득세만 남았다. 홈택스에 하실 일은 없다
  ({ r } = await one({ ...told({ crew: [50000, 0], free: [30000, 0] }), seen: [] })); assert.deepEqual(face(r), [185, '뗀 세금 8,000원 내기', '지방소득세가 남았습니다. 1월 11일까지입니다.', '2일 남음', ['위택스 열기', '냈어요', '한 해 세금 보기'], ['위택스 열기']]); assert.deepEqual([rowsIn(r, 'table').slice(0, 2), notes(r), r.detail.lead], [[['위택스에서 낼 지방소득세', '8,000원'], ['이미 냈다고 적으신 금액', '80,000원']], [], '소득세는 내셨고, 위택스에서 낼 지방소득세가 남았습니다. 1월 11일까지 냅니다.']);
});

test('해가 바뀐 뒤에도 지난해에 냈다고 적으신 원천세를 지우실 수 있다. 올해 낸 돈에는 넣지 않는다', async t => {
  const { view } = await holds(t, '2027-01-08', { ...BOTH, pays: [...BOTH.pays, hired('2026-11', 1000000)], paid: { ...MARK, 'hold-2026-11': { date: '2026-12-09', g: 33000, by: { free: [30000, 3000] } } } }), l = block(view, 'list', '2027년에 낸 세금'); assert.deepEqual(l.rows.map(r => [r.k, r.name, r.line, r.text, r.acts.map(id => view.acts.find(a => a.id === id).run.tax)]), [['12월 9일', '11월 원천세', '지난해에 냈다고 적으셨습니다.', '33,000원', [{ do: 'year.unpay', key: 'hold-2026-11' }]], ['1월 5일', '12월 원천세', '냈다고 적으셨습니다.', '88,000원', [{ do: 'year.unpay', key: DEC }]]]); assert.match(l.side, /88,000원/);
});

test('뗀 세금의 줄: 냈다고 적으신 뒤에 금액이 달라지면 고쳐 신고하시게 하고, 모두 거두셨으면 빈 달이라고 알린다', async t => {
  const wage = { held: [crew('2026-12', 50000)] }, on = async (today, v) => { const { holds: [r], view } = await holds(t, today, { paid: MARK, ...v }); return { r, page: inPage(view, '12월 원천세') }; };
  let { r, page } = await on('2027-01-08', { pays: [hired('2026-12', 2000000)], wage }); assert.deepEqual(face(r), [185, '12월 원천세 고쳐 신고하기', '적으신 뒤에 보수가 바뀌었습니다.', '3일 남음', ['홈택스 열기', '위택스 열기', '고쳐 신고했어요', '한 해 세금 보기'], ['홈택스 열기']]); assert.equal(given(r).g, 121000);
  assert.deepEqual(rowsIn(r, 'table'), [['새로 적을 세금', '121,000원'], ['이미 냈다고 적으신 금액', '88,000원'], ['홈택스에서 더 낼 소득세', '30,000원', true], ['위택스에서 더 낼 지방소득세', '3,000원', true], ['간이지급명세서 내는 날', '2월 1일까지']]); assert.match(r.detail.note, /^신고서의 귀속연월과 지급연월은 처음 신고하신 대로 적습니다\./);
  assert.deepEqual(page, ['적으신 뒤에 보수가 바뀌었습니다. 뗀 세금이 88,000원에서 121,000원으로 달라졌습니다. 홈택스에서 고쳐 신고해 주세요.', '33,000원', false, ['고쳐 신고했어요', '적은 것 지우기']]);
  // 줄었으면 급하지 않다. 기한이 지났어도 위로 올리지 않고, 더 내신 금액을 보인다
  ({ r } = await on('2027-01-20', { pays: [hired('2026-12', 1000000)], wage: { held: [crew('2026-12', 40000)] } })); assert.deepEqual([r.rank, r.line, rowsIn(r, 'table').slice(0, 3)], [185, '적으신 뒤에 급여가 바뀌었습니다.', [['새로 적을 세금', '77,000원'], ['이미 냈다고 적으신 금액', '88,000원'], ['앞서 더 내신 금액', '11,000원', true]]]);
  ({ r, page } = await on('2027-01-20', {})); assert.deepEqual(face(r), [185, '12월 원천세 고치기', '신고했다고 적으신 급여와 보수를 모두 거두셨습니다.', '기한 지남', ['홈택스 열기', '위택스 열기', '고쳤어요', '한 해 세금 보기'], ['홈택스 열기']]); assert.deepEqual([rowsIn(r, 'sheet'), given(r).g, page[3]], [undefined, 0, ['고쳤어요', '적은 것 지우기']]);
  // 예전에 프리랜서의 것만 냈다고 적으셨으면 직원의 몫이 남는다. 신고서는 한 장이라 고쳐 신고하실 수 있다고 알린다
  const { holds: [half] } = await holds(t, '2027-01-08', { pays: [hired('2026-12', 1000000, { said: { a: 30000, b: 3000, at: '2027-01-04' } })], wage }); assert.deepEqual([half.title, rowsIn(half, 'table').slice(0, 3), notes(half)], ['뗀 세금 55,000원 내기', [['홈택스에서 낼 소득세', '50,000원'], ['위택스에서 낼 지방소득세', '5,000원'], ['이미 냈다고 적으신 금액', '33,000원']], ['신고서는 한 장입니다. 앞서 낸 것만 신고하셨으면, 아래 표대로 고쳐 신고해 주세요.']]);
});

test('밀린 원천세는 가장 오래된 한 달만 서고 몇 달이 더 있는지 말한다. 적으시면 다음 달이 선다', async t => {
  const pays = ['2026-09', '2026-10', '2026-11', '2026-12'].map(m => hired(m, 1000000)), more = n => `기한이 지난 원천세가 ${n} 달 치 더 있습니다. 이것을 적으시면 다음 것을 보여 드립니다.`, on = async paid => { const { holds: l, view } = await holds(t, '2027-01-08', { pays, paid }); return [l.map(r => [r.id.slice('ops:tax-year-'.length), r.rank, r.title, notes(r)]), block(view, 'list', '앞으로 한 해').rows.filter(r => r.name.endsWith('원천세')).map(r => r.name)]; }, soon = [DEC, 185, '뗀 세금 33,000원 내기', []];
  const nine = { 'hold-2026-09': { date: '2026-10-12', g: 33000, by: { free: [30000, 3000] } } }; assert.deepEqual([await on({}), await on(nine)], [[[['hold-2026-09', 36, '2026년 9월에 뗀 세금 33,000원 내기', [more('두')]], soon], ['2026년 9월 원천세', '12월 원천세']], [[['hold-2026-10', 36, '10월에 뗀 세금 33,000원 내기', [more('한')]], soon], ['10월 원천세', '12월 원천세']]]);
  // 석 달이 넘게 지난 지난해의 달과 기한에는 연도를 붙인다. 5월에 「11월에 뗀 세금」이라고만 하면 올 11월로 읽힌다
  const old = async half => { const { holds: [r], view } = await holds(t, '2027-05-20', { pays: [hired('2026-11', 1000000)], half }); return [r.title, r.line, r.detail.lead.split(' ').slice(0, 3).join(' '), block(view, 'list', '앞으로 한 해').rows[0].k, block(view, 'list', '앞으로 한 해').rows[0].name]; };
  assert.deepEqual([await old(), await old([{ from: '2026-07', on: true }])], [['2026년 11월에 뗀 세금 33,000원 내기', '2026년 12월 10일 기한이 지났습니다.', '2026년 11월에 프리랜서', '2026년 12월 10일', '2026년 11월 원천세'], ['2026년 하반기에 뗀 세금 33,000원 내기', '1월 11일 기한이 지났습니다.', '2026년 하반기에 프리랜서', '1월 11일', '2026년 하반기 원천세']]);
});

test('반기마다 내시는 가게의 원천세와, 일한 달이 다른 급여가 섞인 신고서', async t => {
  const months = ['2026-11', '2026-12']; let { holds: [r] } = await holds(t, '2027-01-08', { half: [{ from: '2026-07', on: true }], pays: months.map(m => hired(m, 1000000)), wage: { held: [crew('2026-11', 50000), crew('2026-12', 50000, { yearly: true, quits: true })] } });
  assert.deepEqual([r.id, r.title, r.line], ['ops:tax-year-hold-2026H2', '뗀 세금 176,000원 내기', '하반기에 뗀 세금입니다. 1월 11일까지입니다.']); assert.deepEqual(rowsIn(r, 'sheet'), [['간이세액(A01)', '2명', '9,000,000', '100,000', '10,000'], ['사업소득(A25)', '1명', '2,000,000', '60,000', '6,000']]);
  assert.deepEqual([notes(r).map(w => w.split(' ').slice(0, 3).join(' ')), r.detail.note], [['2월에는 지난해 연말정산으로', '그만두신 분의 한', '프리랜서의 간이지급명세서는 반기마다가'], '신고서의 귀속연월에는 2026년 7월을, 지급연월에는 2026년 12월을 적습니다. 홈택스에서 내신 뒤, 위택스에서 지방소득세를 따로 냅니다.'], '반기의 신고서는 그 반기의 첫 달을 귀속연월로 적는다');
  // 12월에 11월분을 함께 드린 것으로 보는 달. 하루 일당은 칸이 다르다
  const rows = [{ code: 'A01', work: '2026-11', n: 1, pay: 2000000, a: 20000, b: 2000, wait: true }, { code: 'A01', work: '2026-12', n: 2, pay: 4000000, a: 30000, b: 3000 }, { code: 'A03', work: '2026-12', n: 1, pay: 200000, a: 0, b: 0 }]; ({ holds: [r] } = await holds(t, '2027-01-08', { wage: { held: [crew('2026-12', 50000, { n: 3, pay: 6200000, rows })] } }));
  // 1월에 12월분만 드렸으면 그 달을 글로 말하고, 1월분도 함께 드렸으면 신고서를 달마다 나눠 보인다
  const papers = q => q.detail.blocks.flatMap((b, i, l) => (b.t === 'sheet' ? [[l[i - 1].t === 'say' && l[i - 1].text, b.label, b.head.length, b.rows.map(c => c.slice(0, 3))]] : [])), named = (m, ...l) => [`${m}에 일한 몫의 신고서`, `${m}에 일한 몫의 신고서`, 5, l];
  const jan = async (...works) => (await holds(t, '2027-02-08', { wage: { held: [crew('2027-01', 50000 * works.length, { rows: works.map(work => ({ code: 'A01', work, n: 2, pay: 4500000, a: 50000, b: 5000 })) })] } })).holds[0], alone = await jan('2026-12'); assert.deepEqual([papers(alone), papers(await jan('2026-12', '2027-01'))], [[[false, '원천세 신고서', 5, [['간이세액(A01)', '2명', '4,500,000']]]], ['2026년 12월', '2027년 1월'].map(m => named(m, ['간이세액(A01)', '2명', '4,500,000']))]); assert.match(alone.detail.note, /^신고서의 귀속연월에는 2026년 12월을, 지급연월에는 2027년 1월을 적습니다\./);
  assert.deepEqual([papers(r), notes(r).length], [[named('2026년 11월', ['간이세액(A01)', '1명', '2,000,000']), named('2026년 12월', ['간이세액(A01)', '2명', '4,000,000'], ['일용근로(A03)', '1명', '200,000'])], 1]); assert.match(notes(r)[0], /^아직 보내지 않으신 급여도 들어 있습니다\./); assert.match(r.detail.note, /일한 달이 다르면 신고서를 한 장씩 나눠 냅니다\./);
});

test('5월과 11월의 종합소득세: 그 갈래의 판과 칸을 열어 드리고, 신고하신 뒤에 냈는지만 여기서 여쭙는다', async t => {
  const s = await snapOf(t, '넉넉한'), on = (today, income, more = {}) => { const c = structuredClone(s); c.today = today; if (income) c.parts.income = { on: true, year: '2026', stage: 'plan', pre: null, last: null, ...income }; for (const [key, v] of Object.entries(more)) edit(c, key, v); const { view } = look(c); return name => { const r = one(view, '앞으로 한 해', name); return r && [r.line, r.acts.map(id => view.acts.find(a => a.id === id)).map(a => [a.label, a.run.tax])]; }; };
  const may = { 'income-2026': { g: 1250000, why: '장부로 계산했습니다.' }, 'local-2026': { g: 210000, why: '위택스에서 냅니다.' } }, seeIt = [['종합소득세 보기', { ui: 'book', page: 'income' }]], give = [['낸 금액 적기', { ui: 'book', form: 'income.paid' }]], stand = ' 「오늘」에 신고하기 줄이 서 있습니다.';
  let row = on('2026-12-24', {}, may); assert.deepEqual([row('2026년 종합소득세'), row('지방소득세')[1], row('중간예납')[1]], [['장부로 계산했습니다.', seeIt], [], []]);
  row = on('2027-05-10', { stage: 'file' }, may); assert.deepEqual([row('2026년 종합소득세'), row('지방소득세')], [['장부로 계산했습니다.' + stand, seeIt], ['위택스에서 냅니다.' + stand, []]]);
  // 그 갈래가 다음 해로 넘어간 뒤에도 신고하셨는지 모르면, 여기서 그 갈래에 적게 해 드린다
  row = on('2027-08-15', { year: '2027' }, { 'income-2026': { g: 1250000, late: true }, 'local-2026': { g: 210000, late: true } }); assert.deepEqual(['2026년 종합소득세', '2026년 지방소득세'].map(row), [0, 1].map(() => ['신고 기한이 지났습니다. 이미 신고하셨으면 적어 주세요.', [['신고했어요', { do: 'income.filed', year: '2026' }]]]));
  row = on('2027-06-05', { stage: 'late' }, { 'income-2026': { g: 1250000, late: true } }); assert.deepEqual([/내셨으면 「오늘」에서 적어 주세요\.$/.test(row('2026년 종합소득세')[0]), row('2026년 종합소득세')[1]], [true, seeIt]);
  // 기한이 지난 뒤에 나간 것이 보이면 그 갈래는 「오늘」의 줄을 내리고 판에서만 여쭙는다. 두 번에 나눠 내신 나머지도, 다음 해로 넘어간 뒤에도 그 판에서 고치신다
  const some = { g: 8000000, date: '2027-08-02', was: '2027-05-31', part: { date: '2027-05-28', g: 10000000 }, why: '까닭입니다.' }, fix = ['까닭입니다. 신고하신 금액을 「종합소득세」에 적어 주시면 그 금액으로 셉니다.', seeIt];
  row = on('2027-05-30', { stage: 'file' }, { 'income-2026': some }); assert.deepEqual(row('2026년 종합소득세'), ['까닭입니다.' + stand, seeIt]); row = on('2027-07-20', { year: '2027' }, { 'income-2026': some }); assert.deepEqual(row('2026년 종합소득세'), fix);
  for (const v of [some, { g: 18000000, done: true, bank: true, paid: { date: '2027-05-28', g: 18000000 } }]) { row = on('2027-06-05', { stage: 'late' }, { 'income-2026': v, 'local-2026': { g: 210000, late: true } }); assert.deepEqual([row('2026년 종합소득세'), /내셨으면 「종합소득세」에 적어 주세요\.$/.test(row('지방소득세')[0]), row('지방소득세')[1]], [v.done ? undefined : fix, true, []]); }
  row = on('2027-08-15', { year: '2027' }, { 'income-2026': { ...some, late: true } }); assert.deepEqual(row('2026년 종합소득세'), ['까닭입니다. 이미 신고하셨으면 적어 주세요.', [['신고했어요', { do: 'income.filed', year: '2026' }]]]);
  row = on('2027-06-20', { year: '2027', last: { year: '2026' } }, { 'income-2026': { ...some, filed: true }, 'mid-2027': { g: 300000, part: { date: '2027-06-18', g: 700000 }, why: '까닭입니다.' } }); assert.deepEqual([row('2026년 종합소득세'), row('중간예납')[0]], [['까닭입니다. 이미 다 내셨으면 적어 주세요.', [['다 냈어요', { do: 'year.paid', key: 'income-2026' }]]], '까닭입니다.']);
  // 신고했다고 적으신 뒤에는 그 갈래가 다음 해로 넘어가, 냈는지는 여기에 적으신다
  row = on('2027-05-25', { year: '2027', last: { year: '2026' } }, { 'income-2026': { ...may['income-2026'], filed: true }, 'local-2026': { ...may['local-2026'], filed: true } }); assert.deepEqual([row('2026년 종합소득세'), row('지방소득세')[1]], [['장부로 계산했습니다.', [['냈어요', { do: 'year.paid', key: 'income-2026' }]]], [['냈어요', { do: 'year.paid', key: 'local-2026' }]]]);
  // 11월에 낸 금액은 그 갈래의 칸에 적으신다. 기한이 지나면 「오늘」의 줄이 내려가므로 적을 곳을 말한다
  row = on('2027-11-10', { year: '2027', pre: { year: '2027' } }, { 'mid-2027': { g: 750000, why: '까닭입니다.' } }); assert.deepEqual(row('중간예납'), ['까닭입니다. 「오늘」에 내기 줄이 서 있습니다.', give]);
  row = on('2027-12-05', { year: '2027' }, { 'mid-2027': { g: 750000, late: true } }); assert.deepEqual([/내셨으면 「종합소득세」에 적어 주세요\.$/.test(row('중간예납')[0]), row('중간예납')[1]], [true, give]); assert.deepEqual(on('2027-12-05', { on: false, year: '2027' }, { 'mid-2027': { g: 750000, late: true } })('중간예납')[1], [], '그 칸이 다른 해를 적는 때면 열지 않는다');
  // 11월에 나간 「국세」가 중간예납이었는지 그 갈래가 여쭙고 있으면, 기한이 지났어도 안 내셨다고 하지 않고 고르실 판을 연다
  const ask = { date: '2027-11-19', g: 600000 }, why = '11월 19일에 나간 국세 600,000원이 중간예납이었는지 「종합소득세」에서 골라 주세요. 고르실 때까지는 아직 낼 돈으로 둡니다.', mid = { g: 800000, ask, why };
  assert.deepEqual([on('2027-11-20', { year: '2027', pre: { year: '2027' } }, { 'mid-2027': mid }), on('2027-12-05', { year: '2027' }, { 'mid-2027': { ...mid, late: true } })].map(f => f('중간예납')), [[why, seeIt], [why, seeIt]]);
  const c = structuredClone(s); Object.assign(c, { today: '2027-12-05' }); c.parts.income = { on: true, year: '2027', stage: 'plan', pre: null, last: null }; c.parts.year.payer = true; c.parts.year.bank.to = '2027-12-04'; edit(c, 'mid-2027', { ...mid, late: true }); assert.equal(one(look(c).view, '앞으로 한 해', '중간예납').alert, false); edit(c, 'mid-2027', { ask: undefined }); assert.equal(one(look(c).view, '앞으로 한 해', '중간예납').alert, true);
  // 그 갈래가 서지 않았으면 고지서의 금액을 여기서 적으신다
  assert.deepEqual(on('2027-11-10', null)('중간예납')[1].map(v => v[0]), ['금액 적기']); assert.deepEqual(on('2027-05-10', null)('2026년 종합소득세')[1].map(v => v[0]), ['냈어요']);
});

/* 두 번에 나눠 내신 2026년의 종합소득세. 신고하신 소득세는 1,800만 원, 지방소득세는 180만 원이고 나머지의 기한은 8월 2일이다. a와 b는 본체가 준 두 세금의 값에 더할 것이고, null이면 그 세금은 다 끝났다 */
const SPLIT = { sure: true, filed: true, date: '2027-08-02', was: '2027-05-31', why: '까닭입니다.' }, LEFT = [{ ...SPLIT, g: 8000000, part: { date: '2027-05-28', g: 10000000 } }, { ...SPLIT, g: 800000, part: { date: '2027-05-28', g: 1000000 } }], TWO = [[10000000, 8000000], [1000000, 800000]].map(([first, rest]) => ({ sure: true, filed: true, done: true, g: first + rest, paid: { date: '2027-05-31', g: first + rest }, two: { date: '2027-08-02', first, rest } }));
const mayOn = (s, today, a, b, { bank, ...income } = {}) => { const c = structuredClone(s); c.today = today; c.parts.income = { on: true, year: '2027', stage: 'plan', pre: null, last: { year: '2026' }, ...income }; if (bank) c.parts.year.bank = bank; for (const [key, v] of [['income-2026', a], ['local-2026', b]]) edit(c, key, v || { done: true, bank: true, sure: true, g: 1, paid: { date: '2027-05-28', g: 1 } }); const l = look(c); return { ...l, rest: l.rows.find(r => r.id.includes('rest-')) }; };
const runs = r => Object.fromEntries(r.detail.acts.filter(a => !a.block).map(a => [a.label, a.run.tax])), headOf = r => r && [r.title, r.line, r.meta, r.rank];

test('나눠 내신 종합소득세의 나머지는 기한 이레 전부터 「오늘」에 서고, 소득세와 지방소득세를 한 줄에서 낸다', async t => {
  const s = await snapOf(t, '넉넉한'), on = (today, a = LEFT[0], b = LEFT[1], more) => mayOn(s, today, a, b, more).rest, name = '종합소득세 나머지 8,800,000원 내기', soon = '8월 2일까지입니다. 먼저 내고 남은 돈입니다.';
  assert.deepEqual(['2027-07-25', '2027-07-26', '2027-08-02', '2027-08-03', '2028-05-01'].map(d => headOf(on(d))), [undefined, [name, soon, '7일 남음', 185], [name, soon, '오늘까지', 185], [name, '8월 2일 기한이 지났습니다.', '기한 지남', 36], [name, '8월 2일 기한이 지났습니다.', '기한 지남', 36]], '금액이 정해진 것은 적으실 때까지 둔다');
  const r = on('2027-07-26'), pay = { do: 'year.paid', key: 'income-2026', also: 'local-2026' }; assert.deepEqual([block(r, 'table').rows, r.detail.lead, big(r), gold(r.detail.acts), runs(r)['다 냈어요']], [[['홈택스에서 낼 소득세', '8,000,000원'], ['위택스에서 낼 지방소득세', '800,000원'], ['이미 내신 소득세와 지방소득세', '11,000,000원']], '소득세는 까닭입니다.', ['홈택스 열기', '위택스 열기', '다 냈어요', '한 해 세금 보기'], ['홈택스 열기'], pay]);
  // 기한이 지났는데 그때의 통장 자료가 없으면 통장 파일부터 넣으시게 한다
  const late = on('2027-08-03'); assert.deepEqual([late.detail.lead, big(late)], ['소득세는 까닭입니다. 이미 다 내셨으면 적어 주세요.', ['홈택스 열기', '위택스 열기', '다 냈어요', '통장 파일 넣기']]); assert.equal(big(on('2027-08-05', LEFT[0], LEFT[1], { bank: { from: '2027-01-02', to: '2027-08-04' } })).at(-1), '한 해 세금 보기');
  // 하나만 남았으면 그것만 말하고, 지방소득세만 남았으면 위택스를 먼저 연다
  const a = on('2027-07-26', LEFT[0], null), b = on('2027-07-26', null, LEFT[1]); assert.deepEqual([a, b].map(v => [v.title, big(v), gold(v.detail.acts), runs(v)['다 냈어요'], v.detail.lead, block(v, 'table').rows.at(-1)[0]]), [['종합소득세 나머지 8,000,000원 내기', ['홈택스 열기', '다 냈어요', '한 해 세금 보기'], ['홈택스 열기'], { do: 'year.paid', key: 'income-2026' }, '까닭입니다.', '이미 내신 소득세'], ['지방소득세 나머지 800,000원 내기', ['위택스 열기', '다 냈어요', '한 해 세금 보기'], ['위택스 열기'], { do: 'year.paid', key: 'local-2026' }, '까닭입니다.', '이미 내신 지방소득세']]); assert.equal(on('2027-07-26', null, null), undefined);
  // 예상만 아는 것은 약이라고 하고, 신고하신 금액을 적으실 칸을 연다. 기한이 지나 통장 파일부터 넣으시게 할 때는 그 칸을 말하지 않는다. 한 달 반이 지나면 내린다
  const guess = LEFT.map(v => ({ ...v, sure: false, filed: undefined })), g = on('2027-07-26', ...guess), said = v => v.detail.note.includes('신고하신 금액을 적어 주시면'); assert.deepEqual([g.title, big(g).at(-1), runs(g)['신고한 금액 적기'], said(g)], ['종합소득세 나머지 약 880만 원 내기', '신고한 금액 적기', { ui: 'book', form: 'income.filed', id: '2026' }, true]); assert.deepEqual(['2027-08-03', '2027-09-16', '2027-09-17'].map(d => on(d, ...guess)).map(v => v && [big(v).at(-1), said(v)]), [['통장 파일 넣기', false], ['통장 파일 넣기', false], undefined]);
  // 해를 넘겨 다음 해의 나머지가 생겨도 한 줄에 섞지 않는다. 종합소득세 갈래의 줄이 「오늘」에 서 있으면 세우지 않는다
  const c = structuredClone(s); c.today = '2028-07-28'; c.parts.income = { on: true, year: '2028', stage: 'plan', pre: null, last: { year: '2027' } }; for (const [i, key] of ['income-2026', 'local-2026'].entries()) { edit(c, key, LEFT[i]); c.parts.year.dues.push({ ...c.parts.year.dues.find(v => v.key === key), key: key.replace('2026', '2027'), date: '2028-07-31', was: '2028-05-31' }); } assert.deepEqual(look(c).rows.filter(r => r.id.includes('rest-')).map(r => [r.id, r.title]), [['ops:tax-year-rest-2026', name]]);
  assert.equal(on('2027-07-26', LEFT[0], LEFT[1], { year: '2026', stage: 'file' }), undefined);
});

test('나머지가 남았는지 모르면 「오늘」에서 나눠 내셨는지 여쭙는다', async t => {
  const s = await snapOf(t, '넉넉한'), on = (today, a, b, more) => mayOn(s, today, a, b, more).rest, name = '종합소득세를 나눠 내셨나요', ask = '나눠 내셨으면 8월 2일까지입니다.', past = '나눠 내셨으면 8월 2일까지였습니다.';
  // 신고하신 금액이 나눠 낼 만큼인데 내신 것이 보이지 않는다. 이레 전부터 보름 뒤까지 여쭙는다. 한 번에 다 내신 분이 더 많아, 기한이 지났다고 재촉하지 않는다
  assert.deepEqual(['2027-07-25', '2027-07-26', '2027-08-03', '2027-08-17', '2027-08-18'].map(d => headOf(on(d, ...TWO))), [undefined, [name, ask, '7일 남음', 187], [name, past, '', 187], [name, past, '', 187], undefined]);
  const r = on('2027-07-26', ...TWO), both = { key: 'income-2026', also: 'local-2026' }; assert.deepEqual([block(r, 'table').rows, big(r), gold(r.detail.acts), runs(r)['나눠 냈어요'], runs(r)['다 냈어요']], [[['신고하신 소득세와 지방소득세', '19,800,000원'], ['5월 31일까지 먼저 낼 금액', '11,000,000원'], ['8월 2일까지 낼 나머지', '8,800,000원', true]], ['나눠 냈어요', '다 냈어요', '통장 파일 넣기', '한 해 세금 보기'], ['나눠 냈어요'], { do: 'year.split', ...both }, { do: 'year.paid', ...both }]);
  assert.deepEqual([r.detail.lead, r.detail.note], ['소득세가 1천만 원을 넘으면 두 번에 나눠 낼 수 있습니다. 나눠 내셨으면 나머지는 8월 2일까지입니다. 내신 것이 통장 자료에 없어 여쭙니다.', '「나눠 냈어요」를 누르시면 지방소득세도 나눠 내신 것으로 적습니다. 지방소득세는 한 번에 내셨으면 「한 해 세금」에서 「다 냈어요」를 눌러 주세요.']);
  // 5월의 통장 자료가 다 있으면 파일을 더 달라고 하지 않는다. 지방소득세를 이미 보았으면 소득세만 여쭙는다. 지방소득세만 모르거나 신고하신 금액을 모르면 「오늘」에서는 여쭙지 않는다
  assert.deepEqual(big(on('2027-07-26', ...TWO, { bank: { from: '2027-01-02', to: '2027-07-20' } })), ['나눠 냈어요', '다 냈어요', '한 해 세금 보기']); const one = on('2027-07-26', TWO[0], null); assert.deepEqual([runs(one)['나눠 냈어요'], block(one, 'table').rows[0], one.detail.note], [{ do: 'year.split', key: 'income-2026' }, ['신고하신 소득세', '18,000,000원'], '']); assert.deepEqual([on('2027-07-26', null, TWO[1]), on('2027-07-26', ...TWO.map(v => ({ ...v, sure: false })))], [undefined, undefined]);
  // 하나를 적으셨으면 남은 나머지만 세운다
  assert.deepEqual(headOf(on('2027-07-26', LEFT[0], TWO[1])).slice(0, 1), ['종합소득세 나머지 8,000,000원 내기']);
  // 통장에서 예상의 절반쯤이 나갔는데 그것이 전부였는지 모른다. 신고하신 금액을 먼저 여쭙는다. 하나라도 나머지가 분명하면 나머지를 내는 줄이다
  const vague = LEFT.map(v => ({ ...v, sure: false, filed: undefined, maybe: true })), m = on('2027-07-26', ...vague); assert.deepEqual([headOf(m), big(m), gold(m.detail.acts), m.detail.lead, block(m, 'table').rows], [[name, ask, '7일 남음', 187], ['신고한 금액 적기', '다 냈어요', '홈택스 열기', '한 해 세금 보기'], ['신고한 금액 적기'], '5월 28일까지 나간 소득세 10,000,000원은 예상한 금액의 절반쯤입니다. 나눠 내신 것인지 한 번에 다 내신 것인지 몰라 여쭙니다. 다 내신 것이면 「다 냈어요」를 눌러 주세요.', [['나눠 내셨으면 남은 소득세', '약 800만 원'], ['나눠 내셨으면 남은 지방소득세', '약 80만 원'], ['이미 내신 소득세와 지방소득세', '11,000,000원']]]);
  assert.deepEqual([headOf(on('2027-08-10', ...vague)), on('2027-09-17', ...vague), on('2027-07-26', vague[0], { ...vague[1], maybe: undefined }).title], [[name, past, '', 187], undefined, '종합소득세 나머지 약 880만 원 내기']);
});

test('한 해 세금의 판에서도 첫 번째만 냈다고 적고, 적은 것을 지운다', async t => {
  const s = await snapOf(t, '넉넉한'), on = (today, a, b = null, more) => { const { view } = mayOn(s, today, a, b, more); return title => { const r = one(view, title, '2026년 종합소득세'); return r && [r.line, r.acts.map(id => view.acts.find(v => v.id === id)).map(v => [v.label, v.run.tax])]; }; }, key = 'income-2026', split = ['나눠 냈어요', { do: 'year.split', key }], paid = ['냈어요', { do: 'year.paid', key }], twice = '두 번에 나눠 내셨으면 「나눠 냈어요」를 눌러 주세요. 나머지 8,000,000원을 8월 2일까지 낼 돈으로 세웁니다.', { done, paid: _, ...open2 } = TWO[0], due = { ...open2, date: '2027-05-31', why: '신고했다고 적으신 금액입니다.' };
  assert.deepEqual(on('2027-05-25', due)('앞으로 한 해'), ['신고했다고 적으신 금액입니다. 나눠 내시면 5월 31일까지 10,000,000원, 8월 2일까지 8,000,000원입니다.', [paid, split]]); assert.deepEqual(on('2027-06-20', TWO[0])('2027년에 낸 세금'), ['신고했다고 적으셨습니다. ' + twice, [split]]);
  assert.deepEqual(on('2027-06-20', { ...due, late: true }, null, { bank: { from: '2027-01-02', to: '2027-06-19' } })('앞으로 한 해'), ['신고했다고 적으셨는데, 통장에 낸 것은 보이지 않습니다. 내셨으면 적어 주세요. ' + twice, [paid, split]]);
  // 첫 번째를 적으신 것이면 지우실 수 있다. 통장에서 본 것이면 없다. 다 냈다고 적으신 것은 낸 것으로 말한다
  const told = { ...LEFT[0], first: { date: '2027-05-31', g: 10000000 } }; assert.deepEqual([told, LEFT[0]].map(v => on('2027-07-01', v)('앞으로 한 해')[1]), [[['다 냈어요', { do: 'year.paid', key }], ['적은 것 지우기', { do: 'year.unpay', key }]], [['다 냈어요', { do: 'year.paid', key }]]]); assert.deepEqual(on('2027-08-20', { ...TWO[0], two: undefined, hand: true })('2027년에 낸 세금'), ['냈다고 적으셨습니다.', [['지우기', { do: 'year.unpay', key }]]]);
  assert.deepEqual([true, false].map(sure => part.say.split({}, { got: 11000000, rest: 8800000, date: '2027-08-02', sure }, x)), ['먼저 낼 11,000,000원을 냈다고 적고, 나머지 8,800,000원을 8월 2일까지 낼 돈으로 세웠습니다.', '먼저 낼 약 1,100만 원을 냈다고 적고, 나머지 약 880만 원을 8월 2일까지 낼 돈으로 세웠습니다.']);
});

test('사업장 현황신고의 줄: 옮겨 적을 숫자를 하나씩 복사하고, 빠진 달을 말한다', async t => {
  const s = await snapOf(t, '면세'), u = screen(), { row: r } = look(s, u), cells = block(r, 'cells'); assert.deepEqual([r.rank, r.line, r.detail.head], [35, '빠진 자료부터 넣어 주세요.', '2026년 사업장 현황신고']); assert.deepEqual(cells.rows.map(c => [c.name, c.y, c.sum, c.done]), [['현금영수증을 끊은 돈', '330,000', false, false], ['계산서를 끊은 돈', '2,000,000', false, false], ['판 돈을 모두 더하면', '2,330,000', true, false]]);
  assert.match(block(r, 'alerts').rows[0].text, /^1월을 비롯한 9달 자료가 장부에 없습니다/); assert.deepEqual([big(r), gold(r.detail.acts)], [['파일 넣기', '홈택스 열기', '신고했어요', '장부 보기'], ['파일 넣기']], '8월 뒤로는 자료가 하나도 없다');
  const copied = [], run = r.detail.acts.find(a => a.id === 'cell.1').run.tax, mine = front.uiOf(part, u), done = await part.ui.cell({ ...s, ui: mine }, run, null, { copy: v => copied.push(v) }); assert.deepEqual([copied, done.ok], [['2000000'], true]); const next = look(s, u).row; assert.deepEqual([block(next, 'cells').rows.map(c => c.done), big(next)[0]], [[false, true, false], '파일 넣기']); assert.equal(big(next)[1], '홈택스 다시 열기');
  // 기한을 넘긴 날의 줄과 판
  const late = look(await snapOf(t, '늦은면세')), line = one(late.view, '앞으로 한 해', '현황신고'); assert.deepEqual([late.row.rank, late.row.line, late.row.meta, big(late.row).slice(0, 3)], [36, '2월 10일 기한이 지났습니다.', '기한 지남', ['파일 넣기', '홈택스 열기', '신고했어요']]); assert.deepEqual([line.line, line.text, line.alert, line.acts.map(id => late.view.acts.find(a => a.id === id).label)], ['신고 기한이 지났습니다. 이미 신고하셨으면 적어 주세요.', '신고만', true, ['신고했어요']]);
});

test('사업장 현황신고의 줄: 해가 가기 전에 받은 자료뿐이면 숫자보다 그 말을 먼저 하고, 파일부터 넣으시게 한다', async t => {
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')), card = ['카드매출.csv', Buffer.from('\uFEFF' + F.csv(F.cardSales(months.map((m, i) => [`2026-${m}-04`, '12:00:00', '만든카드', String(1000 + i), 1100000]))))], bill = ['매출전자계산서목록.xls', F.xls([F.invoices('io', months.map((m, i) => [`2026-${m}-10`, `2026${m}10-10000000-000000${10 + i}`, '222-22-22222', '알파상사', 500000, 0, '강의']), free)])];
  const shop = place(t, { at: new Date('2026-12-19T15:00:00'), parts: [Y] }); await stock(shop, { files: [card, bill] }); const on = async d => { shop.at = new Date(d + 'T15:00:00'); return look(await shop.tax.snapshot()).row; }, told = r => (block(r, 'alerts')?.rows || []).map(a => a.text), seen = r => [r.line, told(r), big(r), gold(r.detail.acts), block(r, 'big').lines[0]];
  // 12월의 카드 자료는 1월 15일쯤 올라온다. 그날까지는 줄을 내려 두시게 하고, 그날이 되면 다시 선다
  const early = await on('2027-01-06'), until = '넣어 주신 자료는 12월 19일에 받으신 것까지라 그 뒤에 파신 것이 빠져 있습니다.', once = '겹치는 거래는 한 번만 셉니다.', sofar = '지금 장부에 있는 2026년 매출입니다'; assert.deepEqual(seen(early), ['카드 자료는 1월 15일쯤 올라옵니다.', [`${until} 12월 카드 자료는 1월 15일쯤 홈택스에 올라옵니다. 그 뒤에 한 번에 받아 넣으시면 됩니다. ${once}`], ['1월 15일에 다시 보기', '홈택스 열기', '신고했어요', '장부 보기'], ['1월 15일에 다시 보기'], sofar]);
  const skip = early.detail.acts[0], inside = early.detail.acts.find(a => a.id === block(early, 'alerts').rows[0].act); assert.deepEqual([skip.run, skip.ends, skip.undo, skip.said, inside.label, inside.block], [{ ledger: 'skip' }, true, true, '1월 15일에 다시 올려 드립니다.', '파일 넣기', true]);
  const due = await on('2027-01-20'), ask = ['파일 넣기', '홈택스 열기', '신고했어요', '장부 보기']; assert.deepEqual(seen(due), ['빠진 자료부터 넣어 주세요.', [`${until} 12월 31일까지로 다시 받아 넣어 주세요. ${once}`], ask, ['파일 넣기'], sofar]); assert.notEqual(due.fp, early.fp);
  // 하나만 다시 넣으시면 남은 것의 이름을 말하고, 다 넣으시면 옮겨 적으실 숫자만 남는다
  await stock(shop, { files: [['다시받은' + card[0], card[1]]] }); assert.deepEqual(told(await on('2027-01-20')), [`매출 계산서는 12월 19일에 받으신 것까지라 그 뒤에 파신 것이 빠져 있습니다. 12월 31일까지로 다시 받아 넣어 주세요. ${once}`]);
  await stock(shop, { files: [['다시받은' + bill[0], bill[1]]] }); const s = await shop.tax.snapshot(); assert.deepEqual(seen(look(s).row), ['2월 10일까지이고, 낼 세금은 없습니다.', [], ['홈택스 열기', '신고했어요', '장부 보기'], ['홈택스 열기'], '2026년에 판 금액입니다']);
  // 다른 까닭으로 빠진 것. 11월 5일까지라고 말했으면 12월이 비었다고 되풀이하지 않고, 산 것만 빠졌으면 파신 것이라고 하지 않는다. 쓰신 카드의 달만 빠졌으면 홈택스가 먼저다
  const but = (gaps, miss = []) => { const v = structuredClone(s), f = v.parts.year.form; f.miss = miss; f.gaps = { late: null, torn: [], thin: [], bills: [], until: '', empty: [], before: [], wait: '', sure: true, ...gaps }; return seen(look(v).row).slice(1, 4); };
  assert.deepEqual(but({ late: { kinds: ['io', 'card'], day: '2026-11-05', all: true } }, ['2026-01', '2026-12']), [['넣어 주신 자료는 11월 5일에 받으신 것까지라 그 뒤에 파신 것이 빠져 있습니다. 12월 31일까지로 다시 받아 넣어 주세요. ' + once, '1월 자료가 장부에 없습니다. 그달의 파일도 넣으시면 더해 드립니다.'], ask, ['파일 넣기']]);
  assert.deepEqual(but({ late: { kinds: ['ii'], day: '2026-12-19', all: false } })[0], ['매입 세금계산서는 12월 19일에 받으신 것까지라 그 뒤에 사신 것이 빠져 있습니다. 12월 31일까지로 다시 받아 넣어 주세요. ' + once]);
  assert.deepEqual(but({ torn: [{ months: ['2026-06'], kinds: ['io', 'cash'] }] })[0], ['6월 매출 계산서와 현금영수증 매출은 달이 다 가기 전에 받으신 것뿐이라 남은 날의 거래가 장부에 없습니다. 그달을 말일까지로 다시 받아 넣어 주세요. ' + once]);
  assert.deepEqual(but({ thin: [{ months: ['2026-11', '2026-12'], kinds: ['biz'] }], sure: false }), [['11월과 12월 사업용 카드로 쓴 돈이 장부에 없습니다. 그달의 파일을 받아 넣어 주세요.'], ['홈택스 열기', '신고했어요', '장부 보기', '파일 더 넣기'], ['홈택스 열기']]);
});

test('모자라는 날의 줄과 판: 지금 잔액에서 그날까지의 막대가 이어지고, 보셨으면 접는다', async t => {
  const s = await snapOf(t, '모자라는'), { row: r, view } = look(s), { cash } = s.parts.year, much = Math.round(cash.short.g / 1e4); assert.deepEqual([r.title, r.meta, big(r)], [`2월 1일 무렵 통장이 ${much}만 원쯤 모자랍니다`, '39일 뒤', ['석 달 앞까지 보기', '확인했어요', '나갈 돈 적기']]);
  // 매출 관리의 「예상 잔액」은 손으로 적으신 잔액으로 센다. 두 말이 헷갈리지 않게, 여기서는 통장 파일로 본 것이라고 말한다
  assert.deepEqual([r.line, block(r, 'bars').rows[0].line, block(view, 'bars').rows[0].line, block(view, 'list', '앞으로 석 달의 통장').side], ['통장 파일의 12월 22일 잔액으로 계산했습니다.', '통장 파일의 12월 22일 잔액', '통장 파일의 12월 22일 잔액', '통장 파일의 12월 22일 잔액부터 셉니다']);
  const bars = block(r, 'bars').rows; assert.deepEqual(bars.map(b => b.name), ['지금 통장에 있는 돈', '들어올 매출', '달마다 나가는 돈', '적어 두신 나갈 돈', '다가올 세금', '2월 1일에 모자라는 돈']); assert.deepEqual([bars.at(-1).n, bars.at(-1).width], [much, 0]); assert.ok(bars.every(b => b.from >= 0 && b.from + b.width <= 100.5)); assert.deepEqual(block(r, 'list').rows.map(i => [i.k, i.name]), [['12월 28일', '만든은행 대출이자'], ['1월 4일', '만든빌딩 월세'], ['1월 15일', '새 의자 잔금'], ['1월 25일', '2026년 하반기 부가세'], ['1월 25일', '만든은행 대출이자'], ['2월 1일', '만든빌딩 월세']]);
  assert.deepEqual(block(r, 'list').rows.map(i => i.line), ['', '', '', '이대로 12월 말까지 버시면 내실 금액입니다', '', ''], '「오늘」의 부가세 줄과 금액이 다른 까닭');
  assert.deepEqual([block(view, 'big').n, block(view, 'big').unit, block(view, 'big').lines], [much, '만 원쯤 모자랍니다', ['2월 1일 무렵입니다', '매출을 넉넉하게 잡아도 모자랍니다']]); assert.deepEqual(block(view, 'list', '앞으로 나갈 돈').rows.find(i => i.name === '새 의자 잔금').acts, ['edit.0', 'drop.0']);
  s.parts.year.fold = true; assert.deepEqual(front.rows(s, screen()), []); Object.assign(cash, { short: null, tight: { date: '2027-02-01', g: cash.short.g } }); assert.match(block(look(s).view, 'big').lines[1], /^매출을 적게 잡았을 때입니다/);
});

test('들어올 매출을 무엇으로 잡았는지 말한다: 달마다 한 곳에서 들어오던 돈은 그 이름을, 나머지는 하루 평균을', async t => {
  const s = await snapOf(t, '넉넉한'), { cash } = s.parts.year, others = cash.items.filter(i => i.type !== 'sale'), say = (day, ...names) => {
    Object.assign(cash, { sale: { day, month: day * 30, by: 30 }, sums: { ...cash.sums, sale: 6000000 }, items: [...others, ...names.flatMap((name, i) => ['2027-01-25', '2027-02-25'].map(date => ({ type: 'sale', date, name, g: 3000000 - i })))] });
    const { view } = look(s); return [block(view, 'bars').rows.find(b => b.name === '들어올 매출').line, view.blocks.filter(b => b.t === 'say').map(b => b.text).find(v => v.startsWith('들어올 매출은')).split('. ')[0]];
  };
  assert.deepEqual(say(120000), ['하루 12만 원으로 적게 잡았습니다', '들어올 매출은 최근 30일의 하루 평균으로 한 달 360만 원입니다']);
  assert.deepEqual(say(120000, '알파상사'), ['알파상사, 그 밖에 하루 12만 원', '들어올 매출은 달마다 들어오던 알파상사의 돈과, 그 밖의 매출을 최근 30일의 하루 평균으로 잡은 한 달 360만 원입니다']);
  assert.deepEqual(say(0, '알파상사', '베타기획', '감마공방'), ['달마다 들어오던 알파상사, 베타기획 등 3곳', '들어올 매출은 달마다 들어오던 알파상사, 베타기획 등 3곳의 돈만 잡았습니다'], '하루 0원으로 잡았다고 하지 않는다');
  // 받기로 한 돈을 따로 더하느라 하루 평균에서 뺐으면 그렇다고 말한다
  const cut = day => { Object.assign(cash, { sale: { day, month: day * 30, by: 30, cut: true }, items: others }); return look(s).view.blocks.filter(b => b.t === 'say').map(b => b.text).find(v => v.startsWith('들어올 매출은')); }, less = '받기로 한 돈은 평소에 이체로 받으시던 매출의 일부로 보고 그만큼 뺐습니다. 더 버시면 그만큼 남습니다.'; assert.deepEqual([90000, 0].map(cut), [`들어올 매출은 최근 30일의 하루 평균으로 한 달 270만 원입니다. ${less}`, `들어올 매출은 따로 잡지 않았습니다. ${less}`]);
  // 들어올 돈이나 나갈 돈이 없는 달에 0원쯤이라고 하지 않는다
  const none = { sale: 0, owed: 0, monthly: 0, plan: 0, rest: 0, tax: 0 }, month = more => { cash.months = [{ ...cash.months[0], ...none, ...more }]; return block(look(s).view, 'list', '앞으로 석 달의 통장').rows[0].line; };
  assert.deepEqual([month({ sale: 3000000, monthly: -900000, tax: -1200000 }), month({ monthly: -2100000 }), month({ owed: 500000 }), month({})], ['300만 원쯤 들어오고 210만 원쯤 나갑니다. 그 가운데 세금이 120만 원입니다.', '들어올 돈은 없고 210만 원쯤 나갑니다.', '50만 원쯤 들어오고 나갈 돈은 없습니다.', '들어올 돈도 나갈 돈도 없습니다.']);
});

test('통장 자료가 모자라면 앞일 대신 무엇이 있어야 하는지 말한다', async t => {
  const s = await snapOf(t, '빈'), say = cash => { s.parts.year.cash = { ok: false, at: '', ...cash }; const { view, rows } = look(s, screen(), cash.need); assert.deepEqual(rows, []); return [view.blocks.filter(b => b.t === 'say')[0].text, gold(view.acts)]; };
  assert.deepEqual([say({ need: 'none' }), say({ need: 'short', at: '2026-12-20', days: 12, n: 1 }), say({ need: 'old', at: '2026-11-30', n: 2 }), say({ need: 'left', at: '2026-12-20' }), say({ need: 'doubt', at: '2026-12-20' })],
    [['앞으로 석 달의 통장도 계산해 드립니다', ['통장 파일 고르기']], ['통장 자료가 조금 더 있어야 합니다', ['통장 파일 고르기']], ['통장 자료가 11월 30일까지입니다', ['통장 파일 고르기']], ['통장 파일에서 마지막 잔액을 찾지 못했습니다', ['통장 파일 고르기']], ['통장에서 읽은 금액부터 확인해 주세요', []]]);
});

test('적는 칸: 적으신 것을 본체의 꼴로 바꾸고, 빠진 것은 까닭을 말한다', async t => {
  const s = await snapOf(t, '모자라는'), { add, bill } = part.forms, [mine] = s.parts.year.adds, take = (v, id) => add.take({ name: '간판', g: '300,000', date: '2027-01-15', every: 'once', ...v }, s, id); assert.deepEqual([add.label, bill.label], ['나갈 돈 적기', undefined], '고지서의 칸은 「적기」에 서지 않는다');
  assert.deepEqual(add.form(s, {}, '').fields.map(f => f.key), ['name', 'g', 'every', 'date']); assert.deepEqual([add.form(s, {}, '').fields[3].value, add.form(s, { every: 'every' }, '').fields[3].label, add.form(s, {}, '없는것')], ['2026-12-24', '언제부터 나가나요', null]); assert.deepEqual([add.form(s, {}, mine.id).title, add.form(s, {}, mine.id).fields[0].value, add.form(s, {}, mine.id).fields[1].value], ['나갈 돈 고치기', '새 의자 잔금', '300,000']);
  assert.deepEqual([take(), take({ every: 'every' }, mine.id)], [{ do: 'add', name: '간판', g: 300000, date: '2027-01-15', every: false }, { do: 'add', id: mine.id, name: '간판', g: 300000, date: '2027-01-15', every: true }]); assert.deepEqual([take({ name: ' ' }), take({ g: '많이' }), take({ g: '0' }), take({ date: '' })].map(v => Object.keys(v)), Array(4).fill(['fail']));
  const n = await snapOf(t, '고지서'), key = 'pre-2026-10', f = bill.form(n, {}, key); assert.match(f.lead, /^10월 26일까지 낼 부가세 예정고지입니다/); assert.equal(bill.form(n, {}, 'x'), null); assert.deepEqual([bill.take({ g: '987,000', paid: 'no' }, n, key), bill.take({ g: '987000원', paid: 'yes' }, n, key), Object.keys(bill.take({ g: '' }, n, key))], [{ do: 'note', key, g: 987000 }, { do: 'paid', key, g: 987000 }, ['fail']]); clean([f, add.form(s, {}, '')], '적는 칸');
});

const labelOf = n => (n.getAttribute('aria-label') || n.textContent || '').replace(/\s+/g, ' ').trim();
/* 본체와 조정기, 장부의 화면을 함께 띄운다 */
async function open(t, name, { width = 1440, before = [], front: ahead = [] } = {}) {
  const it = place(t, { at: new Date(SHOPS[name].at + 'T15:00:00'), parts: [...before, Y] }); await stock(it, SHOPS[name]);
  const { window, document } = createMiniWindow({ width, height: 940 }), host = document.createElement('section'), sent = []; document.body.append(host); if (width < 1000) window.innerWidth = width;
  let view = null, ctl = null; const draw = () => { const s = ctl?.bookScene(); if (view && s) view.render(s); };
  ctl = createTaxCtl({ account: () => 'member-a', now: () => 1e12, render: () => draw(), copy() {}, openBook: () => true, setTimer: () => 0, clearTimer() {}, parts: [...ahead, part], api: { snapshot: () => it.tax.snapshot(), ledger: v => it.tax.ledger(v), act: v => { sent.push(v); return it.tax.act(v); }, onChanged: () => () => {} } });
  t.after(() => ctl.dispose()); view = createTaxBookView(host, m => ctl.book(m), document, { reduced: () => true }); ctl.start();
  const until = async (fn, what) => { for (let i = 0; i < 1500; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 4)); } assert.fail('기다려도 되지 않았다: ' + what); }, all = () => [...host.querySelectorAll('button')].filter(n => !n.disabled), o = { ctl, host, sent, until, draw, $: q => host.querySelector(q), scene: () => ctl.bookScene(), row: key => ctl.todayRows().find(r => r.id === 'ops:tax-year-' + key), press: (label, i = 0) => { const l = all().filter(n => labelOf(n) === label); assert.ok(l[i], `「${label}」 단추가 있다`); l[i].click(); }, has: label => all().some(n => labelOf(n) === label),
    fill: v => { for (const [k, text] of Object.entries(v)) { const n = o.$(`.tb-d [data-k="${k}"]`); n.value = text; n.dispatchEvent(new window.Event(n.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); } }, save: () => o.$('.tb-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })) };
  await until(() => ctl.bookScene()?.state === 'ready' && ctl.bookScene().rows, '장부가 선다'); draw(); return o;
}

test('「오늘」에서 고친 금액으로 냈다고 적으면 줄이 내려가고 장부에 거래로 서며, 되돌리면 다시 선다', async t => {
  const o = await open(t, '고지서'), key = 'pre-2026-10', act = id => o.row(key).detail.acts.find(a => a.id === id).run.tax, field = x.field('g', key);
  o.ctl.field(field, '구십만'); let r = await o.ctl.act(act('paid')); assert.deepEqual([r.ok, r.note, o.sent.length], [false, '고지서에 적힌 금액을 숫자로 적어 주세요.', 0]);
  o.ctl.field(field, '987,000'); r = await o.ctl.act(act('paid')); assert.deepEqual([r.ok, r.say, o.sent.at(-1)], [true, '냈다고 적었습니다. 1월에 낼 부가세에서 뺍니다.', { do: 'year.paid', key, g: 987000 }]); assert.equal(o.row(key), undefined);
  await o.until(() => o.scene().rows.some(v => v.name.includes('예정고지')), '장부에도 선다'); o.ctl.book({ act: 'sel', id: o.scene().rows.find(v => v.name.includes('예정고지')).id }); assert.match(JSON.stringify(o.scene().detail), /미리 내셨다고 적으신 부가세입니다/);
  await o.ctl.act(r.undo); assert.equal(block(o.row(key), 'fields').fields[0].value === '987,000', false, '적으시던 금액도 비운다'); r = await o.ctl.act(act('none')); assert.deepEqual([r.say, o.row(key)], ['고지서가 오지 않은 것으로 적었습니다.', undefined]); await o.ctl.act(r.undo); assert.ok(o.row(key));
  assert.deepEqual(await o.ctl.act(act('year')), { ok: true }); o.draw(); assert.equal(o.scene().page.label, '한 해 세금');
});

test('고치지 않고 「냈어요」를 누르시면 예상한 금액은 예상으로, 통장에서 본 금액은 본 그대로 적힌다', async t => {
  // 통장 자료에 보이지 않는 것을 잔액에서 뺐으면 그렇게 셌다고 말한다
  const told = o => /이미 나간 것으로 적혀 있는 부가세 예정고지는 통장 파일에 아직 보이지 않아 잔액에서 뺐습니다\. 카드나 다른 통장으로 내셨으면 그만큼 더 남습니다\./.test(o.scene().page.blocks.map(b => b.text).join(' '));
  const key = 'pre-2026-10', done = o => one(o.scene().page, '2026년에 낸 세금', '예정고지'), { g } = (await snapOf(t, '고지서')).parts.year.dues.find(v => v.key === key);
  let o = await open(t, '고지서'); await o.ctl.act(o.row(key).detail.acts.find(a => a.id === 'paid').run.tax); assert.deepEqual(o.sent.at(-1), { do: 'year.paid', key }); o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); assert.deepEqual([done(o).text, done(o).line, told(o)], [`약 ${Math.round(g / 1e4)}만 원`, '냈다고 적으셨습니다.', true]);
  o = await open(t, '나눠낸'); o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); o.press('다 냈어요'); await o.until(() => done(o), '낸 것으로 옮겨 간다'); assert.deepEqual([o.sent.at(-1), done(o).text, done(o).line, o.row(key), told(o)], [{ do: 'year.paid', key }, '300,000원', '통장에서 낸 것을 보았습니다.', undefined, false]);
});

test('「나눠 냈어요」를 누르시면 같은 줄이 나머지 내기로 바뀌고, 「다 냈어요」까지 누르시면 내려간다. 하나씩 되돌릴 수 있다', async t => {
  // 통장은 5월 19일까지만 넣으셨고, 신고하신 소득세는 1,800만 원이다
  const income = { key: 'income', snap: () => ({ on: true, year: '2027', stage: 'plan', pres: [], last: { year: '2026', on: '2027-05-20' }, pre: null, mids: {}, years: { 2026: { due: 18000000, local: 1800000, all: 18000000, mid: 0, careful: false, filed: true } } }) }, o = await open(t, '칠월', { before: [income] }), row = () => o.row('rest-2026'), act = id => o.ctl.act(row().detail.acts.find(a => a.id === id).run.tax), both = { key: 'income-2026', also: 'local-2026' };
  assert.equal(row().title, '종합소득세를 나눠 내셨나요'); const first = await act('split'); assert.deepEqual([first.ok, first.say, o.sent.at(-1), row().title], [true, '먼저 낼 11,000,000원을 냈다고 적고, 나머지 8,800,000원을 8월 2일까지 낼 돈으로 세웠습니다.', { do: 'year.split', ...both }, '종합소득세 나머지 8,800,000원 내기']);
  const all = await act('paid'); assert.deepEqual([all.say, o.sent.at(-1), row()], ['2026년 종합소득세와 지방소득세를 냈다고 적었습니다.', { do: 'year.paid', ...both }, undefined]); await o.ctl.act(all.undo); assert.equal(row().title, '종합소득세 나머지 8,800,000원 내기');
  // 판에서 지방소득세만 다 냈다고 적으시면 소득세의 나머지만 남는다
  o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); const hit = id => { const n = [...o.host.querySelectorAll('.tb-p button')].find(b => JSON.parse(b.dataset.b).id === 'page:year:' + id); assert.ok(n, id); n.click(); }; hit('paid.local-2026'); await o.until(() => row().title === '종합소득세 나머지 8,000,000원 내기', '소득세만 남는다'); hit('unpay.income-2026'); await o.until(() => row()?.title === '종합소득세를 나눠 내셨나요', '적기 전으로 돌아간다'); assert.deepEqual([o.sent.at(-1), row().detail.acts.find(a => a.id === 'split').run.tax], [{ do: 'year.unpay', key: 'income-2026' }, { do: 'year.split', key: 'income-2026' }]);
});

/* 급여 갈래의 요약(solio-wage.cjs의 snap)을 흉내 낸 갈래. 시험이 v를 고치면 장부가 다시 셀 때 바뀐 값이 선다. cut: 그달에 직원에게서 뗀 세금 */
const wageSide = v => ({ key: 'wage', snap: () => ({ months: [], withheld: [], taxed: {}, taxes: [], insured: [], papers: [], slips: [], staff: [], pays: [], ...v }) }), cut = (month, a) => ({ month, work: month, code: 'A01', n: 1, pay: 2300000, a, b: a / 10 });
test('뗀 세금을 「오늘」이나 판에서 냈다고 적으면 줄이 내려가고 되돌리면 다시 선다. 그 뒤에 급여가 바뀌면 고쳐 신고하기로 선다', async t => {
  const wage = { withheld: [cut('2026-08', 0), cut('2026-09', 20000), cut('2026-10', 30000)] }, o = await open(t, '고지서', { before: [wageSide(wage)] }), [aug, sep] = ['hold-2026-08', 'hold-2026-09'], titles = () => [aug, sep, 'hold-2026-10'].map(k => o.row(k)?.title), act = (key, id = 'paid') => o.ctl.act(o.row(key).detail.acts.find(a => a.id === id).run.tax), DUE = '뗀 세금 22,000원 내기';
  // 10월 12일이다. 8월 것은 신고만 하는 것인데 기한이 지났고, 9월 것은 오늘까지이고, 10월 것은 아직 멀었다
  assert.deepEqual(titles(), ['8월 원천세 신고하기', DUE, undefined]); let r = await act(aug); assert.deepEqual([r.say, o.sent.at(-1), titles()], ['8월 원천세를 신고했다고 적었습니다.', { do: 'year.paid', key: aug, g: 0 }, [undefined, DUE, undefined]]);
  r = await act(sep); assert.deepEqual([r.say, o.sent.at(-1), titles()], ['9월 원천세를 냈다고 적었습니다.', { do: 'year.paid', key: sep, g: 22000 }, [undefined, undefined, undefined]]); await o.ctl.act(r.undo); assert.deepEqual(titles(), [undefined, DUE, undefined]);
  // 판에서도 바로 적으시고, 낸 것으로 옮겨 간 줄에서 지우신다
  o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); const hit = id => { const n = [...o.host.querySelectorAll('.tb-p button')].find(b => JSON.parse(b.dataset.b).id === 'page:year:' + id); assert.ok(n, id); n.click(); }, paid = () => one(o.scene().page, '2026년에 낸 세금', '9월 원천세');
  assert.deepEqual([one(o.scene().page, '앞으로 한 해', '9월 원천세').text, one(o.scene().page, '앞으로 한 해', '10월 원천세').text, one(o.scene().page, '앞으로 한 해', '10월 원천세').acts], ['22,000원', '약 3만 원', []]); hit('paid.' + sep); await o.until(paid, '낸 것으로 옮겨 간다'); assert.deepEqual([o.sent.at(-1), paid().line, paid().text, titles()[1], o.scene().toast.text], [{ do: 'year.paid', key: sep, g: 22000 }, '냈다고 적으셨습니다.', '22,000원', undefined, '9월 원천세를 냈다고 적었습니다.']);
  hit('unpay.' + sep); await o.until(() => !paid(), '지운다'); assert.equal(titles()[1], DUE); hit('paid.' + sep); await o.until(paid, '다시 적는다');
  // 적으신 뒤에 9월 급여를 고치셔서 뗀 세금이 11,000원 늘었다
  wage.withheld = [wage.withheld[0], cut('2026-09', 30000), wage.withheld[2]]; await o.ctl.act({ do: 'year.add', name: '간판', g: 100000, date: '2026-11-02', every: false }); assert.equal(titles()[1], '9월 원천세 고쳐 신고하기'); r = await act(sep); assert.deepEqual([r.say, o.sent.at(-1).g, titles()[1]], ['9월 원천세를 고쳐 신고했다고 적었습니다.', 33000, undefined]);
});

test('판의 첫 글: 같은 날에 낼 것을 더해서 말하고, 세금이 아닌 것이 섞이면 낼 돈이라고 한다', async t => {
  const s = await snapOf(t, '빈'), due = (type, name, g, more) => ({ key: type + '-2026', type, date: '2027-05-31', name, g, sure: false, done: false, why: '까닭입니다.', act: 'both', open: '2027-05-01', ...more }), head = (...dues) => { s.parts.year.dues = dues; return look(s).view.head; };
  const may = (a, b) => [due('income', '2026년 종합소득세', a), due('local', '2026년 지방소득세', b)], jan = (type, name, g, more) => due(type, name, g, { date: '2027-01-11', open: '2027-01-01', sure: true, ...more }), hold = g => jan('hold', '12월 원천세', g, { hold: { state: 'new', was: 0, owe: [g, 0], tax: [g, 0], rows: [], waits: [] } }), ins = jan('ins', '12월 4대보험료', 480000, { sure: false, lock: true });
  assert.deepEqual([head(...may(4530000, 453000)), head(...may(4530000, null)), head(...may(null, null)), head(...may(0, 0))], ['다음에 낼 세금은 5월 31일, 약 498만 원입니다', '다음에 낼 세금은 5월 31일, 금액을 아는 것만 약 453만 원입니다', '다음에 낼 세금은 2026년 종합소득세와 2026년 지방소득세, 5월 31일까지입니다', '앞으로 한 해에 낼 세금']);
  // 낼 돈이 없는 신고는 건너뛴다. 금액이 모두 정해졌으면 원 단위로 말한다
  assert.deepEqual([head(hold(50000), ins, ...may(4530000, 453000)), head(hold(88000), ...may(4530000, 453000)), head(hold(0), jan('paper', '12월 간이지급명세서', 0, { act: 'file' }), ...may(4530000, 453000))], ['다음에 낼 돈은 1월 11일, 약 53만 원입니다', '다음에 낼 세금은 1월 11일, 88,000원입니다', '다음에 낼 세금은 5월 31일, 약 498만 원입니다']);
  assert.equal(head(due('corp', '법인세', null), due('corplocal', '법인 지방소득세', null), due('vat', '부가세', null)), '다음에 낼 세금은 법인세 등 3가지, 5월 31일까지입니다');
});

test('앞으로 보낼 급여: 나갈 돈의 목록에 단추 없이 서고, 밀린 급여와 다른 통장에서 보내시는 급여는 까닭을 말한다', async t => {
  // 통장에는 급여가 보이지 않는다. 이모의님은 12월 20일이 월급날이었고, 박다른님께는 10월과 11월에 보냈다고 적으셨다
  const crew = [['s1', '김가상', 2300000, 28], ['s2', '이모의', 900000, 20], ['s3', '박다른', 1000000, 25]], wage = wageSide({ staff: crew.map(([id, name, , payday]) => ({ id, name, kind: 'month', payday })), ahead: crew.flatMap(([who, name, g, n]) => ['2026-12', '2027-01', '2027-02', '2027-03'].map(month => ({ who, name, month, day: `${month}-${n}`, g }))), slips: ['2026-11-25', '2026-10-23'].map(sent => ({ id: 's3.' + sent.slice(0, 7), name: '박다른', sent, send: 1000000 })) });
  const o = await open(t, '넉넉한', { before: [wage] }); o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); const { page } = o.scene(), outs = () => block(o.scene().page, 'list', '앞으로 나갈 돈').rows, label = id => page.acts.find(a => a.id === 'page:year:' + id).label, told = view => view.blocks.filter(b => b.t === 'say').map(b => b.text).join(' ');
  assert.deepEqual(outs().map(r => [r.k, r.name, r.text, r.acts.map(label)]), [['1일', '만든빌딩 월세', '900,000원', ['이제 안 나가요']], ['20일', '이모의님 급여', '900,000원', []], ['25일', '만든은행 대출이자', '230,000원', ['이제 안 나가요']], ['28일', '김가상님 급여', '2,300,000원', []]]);
  assert.deepEqual(outs().filter(r => r.name.endsWith('급여')).map(r => r.line), ['「급여」에 적으신 금액입니다. 다음 월급날은 1월 20일입니다.', '「급여」에 적으신 금액입니다. 다음 월급날은 12월 28일입니다.']);
  const LATE = '월급날이 지났는데 보냈다고 적지 않으신 급여 1건, 900,000원은 오늘 나갈 돈으로 뺐습니다. 이미 보내셨으면 「급여」에 적어 주세요.', AWAY = '박다른님 급여는 보내신 것이 통장 파일에 보이지 않아 빼지 않았습니다. 다른 통장에서 보내시면 그 통장의 파일도 넣어 주세요.'; for (const w of [LATE, AWAY]) assert.ok(told(page).includes(w), told(page));
  // 손으로 더하신 급여는 같은 돈으로 보고 그렇게 말한다
  for (const [name, line] of [['직원 급여', '「급여」에 적으신 것과 같은 돈으로 보고 한 번만 뺍니다.'], ['김가상 월급', '「급여」에 적으신 「김가상님 급여」와 같은 돈으로 보고 한 번만 뺍니다.']]) { const r = await o.ctl.act({ do: 'year.add', name, g: 2300000, date: '2026-12-28', every: true }); assert.equal(r.say, `「${name}」${name.endsWith('급여') ? '를' : '을'} 나갈 돈에 적었습니다.`); assert.deepEqual([outs().find(v => v.name === name).line, outs().filter(v => v.name === '김가상님 급여').length], [line, 1]); }
  // 모자라는 날의 줄에도 밀린 급여를 뺐다는 말이 함께 선다
  const low = await open(t, '모자라는', { before: [wageSide({ ahead: [{ who: 's2', name: '이모의', month: '2026-12', day: '2026-12-20', g: 900000 }] })] }), row = low.row('short'); assert.deepEqual(validateItem(row), []); assert.ok(told(row.detail).includes(LATE)); assert.match(block(row, 'bars').rows.find(b => b.name === '달마다 나가는 돈').line, /이모의님 급여/);
});

/* 종합소득세 갈래의 흉내. 화면에 주는 값(snap)과 동작, 칸, 판의 이름이 그 갈래의 것과 같다 */
function incomeSide({ year, due, nov = null }) {
  const YEAR = { ok: v => /^20\d\d$/.test(v), eg: '2026' }, last = String(Number(year) - 1), one = more => ({ due, local: Math.floor(due / 10), all: due, mid: 0, careful: false, filed: false, ...more });
  const before = [{ key: 'income', takes: { paid: { year: YEAR, g: WON }, filed: { year: YEAR } }, acts: kit => ({ paid: (a, { year: y, g }) => ({ undo: kit.set(a, 'm' + y, g) }), filed: (a, { year: y }) => ({ undo: kit.set(a, 'filed' + y, { on: kit.today() }) }) }),
    snap(b) {
      const g = b.set['m' + year], f = b.set['filed' + last], mid = g ?? (nov || 0);
      return { on: true, year, stage: 'plan', pres: [], last: f ? { year: last, on: f.on } : null, pre: nov && g === undefined ? { year, g: nov } : null, years: { ...(nov ? {} : { [last]: one({ filed: !!f, guess: !!f }) }), [year]: one({ due: due - mid, mid }) }, mids: nov ? { [year]: { g: nov, date: year + '-11-30', sure: false, paid: g ?? 0, done: g !== undefined } } : {} };
    } }];
  return { before, front: [{ key: 'income', name: '종합소득세', page: () => ({ label: '종합소득세', head: '내년 5월에 낼 종합소득세', lead: '', blocks: [], note: '', acts: [] }), say: { paid: () => '적었습니다.', filed: () => '신고하셨다고 적었습니다.' }, forms: { paid: { form: () => ({ title: '중간예납 적기', lead: '', go: '적기', fields: [{ key: 'g', label: '내신 금액', value: '', max: 14, num: true, unit: '원' }] }), take: v => ({ do: 'paid', year, g: Number(v.g) }) } } }] };
}
test('11월에 낸 금액을 종합소득세의 칸에 적으시면 한 해 세금에서도 낸 것이 된다', async t => {
  const o = await open(t, '십일월', incomeSide({ year: '2026', due: 2000000, nov: 750000 })), row = name => one(o.scene().page, '앞으로 한 해', name); o.press('한 해 세금'); await o.until(() => o.scene().page?.label === '한 해 세금', '판이 열린다'); assert.deepEqual([row('중간예납').text, row('2026년 종합소득세').text, row('2026년 종합소득세').line], ['약 75만 원', '약 125만 원', '올해 장부로 계산했습니다. 11월에 미리 내는 750,000원을 뺀 금액입니다.']);
  o.press('종합소득세 보기'); await o.until(() => o.scene().page?.label === '종합소득세', '그 갈래의 판이 열린다'); o.press('한 해 세금'); await o.until(() => o.scene().page?.label === '한 해 세금', '돌아온다');
  o.press('낸 금액 적기'); await o.until(() => o.scene().form, '그 갈래의 칸이 열린다'); o.draw(); assert.equal(o.$('.tb-d h2').textContent, '중간예납 적기'); o.fill({ g: '720000' }); o.save(); await o.until(() => !o.scene().form, '적힌다'); assert.deepEqual(o.sent.at(-1), { do: 'income.paid', year: '2026', g: 720000 });
  o.press('한 해 세금'); await o.until(() => o.scene().page?.label === '한 해 세금' && !row('중간예납'), '낸 것으로 옮겨 간다'); const paid = one(o.scene().page, '2026년에 낸 세금', '중간예납'); assert.deepEqual([paid.k, paid.text, paid.line, paid.acts, row('2026년 종합소득세').text], ['', '720,000원', '냈다고 적으셨습니다.', [], '약 128만 원'], '금액만 적으셔서 낸 날은 모른다');
});

test('여름이 지나도 신고하셨는지 모르는 종합소득세는, 한 해 세금에서 적으시면 그 갈래에도 적힌다', async t => {
  const o = await open(t, '여름', incomeSide({ year: '2027', due: 2000000 })), row = (title, name) => one(o.scene().page, title, name), LATE = '신고 기한이 지났습니다. 이미 신고하셨으면 적어 주세요.'; o.press('한 해 세금'); await o.until(() => o.scene().page?.label === '한 해 세금', '판이 열린다');
  assert.deepEqual(['2026년 종합소득세', '2026년 지방소득세'].map(name => [row('앞으로 한 해', name).line, row('앞으로 한 해', name).alert]), [[LATE, true], [LATE, true]]); assert.ok(o.has('종합소득세 보기'), '올해의 것은 그 갈래의 판을 연다');
  // 세금을 내시던 통장에 그때 낸 것이 보이지 않으므로, 신고하신 뒤에는 내셨는지를 여쭙는다
  const hit = name => { const id = 'page:year:' + row('앞으로 한 해', name).acts[0], n = [...o.host.querySelectorAll('.tb-p button')].find(b => JSON.parse(b.dataset.b).id === id); assert.ok(n, `${name}의 단추 ${id}`); n.click(); };
  hit('2026년 종합소득세'); await o.until(() => !o.has('신고했어요'), '적힌다'); assert.deepEqual(o.sent.at(-1), { do: 'income.filed', year: '2026' }); assert.match(row('앞으로 한 해', '2026년 종합소득세').line, /^신고했다고 적으셨는데, 통장에 낸 것은 보이지 않습니다/);
  hit('2026년 종합소득세'); await o.until(() => row('2027년에 낸 세금', '2026년 종합소득세'), '낸 것으로 옮겨 간다'); assert.deepEqual([o.sent.at(-1), row('2027년에 낸 세금', '2026년 종합소득세').text], [{ do: 'year.paid', key: 'income-2026' }, '약 200만 원']);
});

test('같은 돈으로 본 나갈 돈은 그렇다고 말하고 한 번만 뺀다', async t => {
  const o = await open(t, '넉넉한'); o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); const outs = () => block(o.scene().page, 'list', '앞으로 나갈 돈').rows.map(r => [r.name, r.line]), add = async v => { const r = await o.ctl.act({ do: 'year.add', every: true, date: '2027-01-01', g: 900000, ...v }); assert.equal(r.ok, true, r.note); return r.say; };
  assert.equal(await add({ name: '월세' }), '「월세」를 나갈 돈에 적었습니다.'); assert.deepEqual(outs().at(-1), ['월세', '통장에서 찾은 「만든빌딩 월세」와 같은 돈으로 보고 한 번만 뺍니다.']);
  assert.match(await add({ name: '장비 리스료' }), /「만든빌딩 월세」와 금액과 날이 비슷합니다/); assert.deepEqual(outs().at(-1), ['장비 리스료', '달마다 나간다고 적으셨습니다.']);
});

test('장부의 판에서 고지서의 금액을 적고, 이제 안 나가는 돈을 빼고, 나갈 돈을 더한다', async t => {
  const o = await open(t, '고지서'); o.press('한 해 세금'); await o.until(() => o.scene().page, '판이 열린다'); const text = () => o.host.textContent; assert.doesNotMatch(text(), /undefined|NaN|\[object/); const drawn = [...o.host.querySelectorAll('.tb-p button')].map(n => `${JSON.parse(n.dataset.b).id}|${labelOf(n)}`).sort(), want = o.scene().page.acts.map(a => `${a.id}|${a.label}`).sort(); assert.equal(drawn.length, want.length);
  o.press('금액 적기'); await o.until(() => o.scene().form, '고지서의 칸'); o.draw(); assert.equal(o.$('.tb-d h2').textContent, '고지서 금액 적기'); o.fill({ g: '' }); o.save(); assert.match(o.$('.tb-d .fail').textContent, /숫자로 적어 주세요/); o.fill({ g: '987,000' }); o.save(); await o.until(() => !o.scene().form, '적힌다'); assert.deepEqual(o.sent.at(-1), { do: 'year.note', key: 'pre-2026-10', g: 987000 }); await o.until(() => /987,000원/.test(text()), '고지서의 금액으로 바뀐다'); assert.equal(o.scene().toast.text, '부가세 예정고지 금액을 고지서대로 맞췄습니다.'); assert.ok(o.has('금액 고치기'));
  o.press('이제 안 나가요'); await o.until(() => o.scene().toast?.text.startsWith('「만든빌딩 월세」를 앞으로는'), '뺀다고 말한다'); await o.until(() => o.has('다시 넣기'), '다시 넣을 수 있다'); o.press('되돌리기'); await o.until(() => !o.has('다시 넣기'), '되돌아온다');
  o.press('나갈 돈 적기', 0); await o.until(() => o.scene().form, '나갈 돈의 칸'); o.draw(); o.fill({ name: '새 의자 잔금', g: '1,200,000', date: '2026-10-30' }); o.save(); await o.until(() => !o.scene().form, '적힌다'); assert.deepEqual(o.sent.at(-1), { do: 'year.add', name: '새 의자 잔금', g: 1200000, date: '2026-10-30', every: false }); await o.until(() => /새 의자 잔금/.test(text()), '판에 선다'); assert.equal(o.scene().toast.text, '「새 의자 잔금」을 나갈 돈에 적었습니다.');
});

test('그린 줄의 단추가 장면의 단추와 꼭 같다', async t => {
  const rows = []; for (const name of ['모자라는', '고지서', '놓친', '면세']) { const s = await snapOf(t, name); rows.push([name, s, front.rows(s, screen())[0]]); }
  for (const [name, today, v] of [['뗀 세금', '2027-01-05', BOTH], ['여쭌 세금', '2027-01-18', { ...BOTH, seen: [{ id: 'a', date: '2027-01-14', g: 90710, word: '국세' }] }], ['고칠 세금', '2027-01-08', { ...BOTH, pays: [], paid: MARK }]]) { const { s, holds: [r] } = await holds(t, today, v); rows.push([name, s, r]); }
  for (const [name, s, r] of rows) {
    const { document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section'); document.body.append(host);
    const view = createTodayListView(host, () => {}, document, { reduced: () => true }), scene = buildTodayList({ check: null, queue: null, ops: null, collect: null, setup: null, plan: [r], now: Date.parse(s.today + 'T10:00:00+09:00'), ui: { sel: r.id, week: true } }); view.render(scene);
    const drawn = [...host.querySelectorAll('.d-wrap button')].filter(n => n.getAttribute('data-c')?.startsWith('act:')).map(n => n.getAttribute('data-c')).sort(), want = scene.controls.filter(c => c.id.startsWith('act:')).map(c => c.id).sort(); assert.ok(want.length >= 3, name); assert.equal(drawn.join('\n'), want.join('\n'), name); assert.doesNotMatch(host.textContent, /undefined|NaN|\[object/, name);
  }
});

test('앱의 다른 자리에 주는 말: 예상 잔액은 통장 앞일과 같은 날과 금액이다', async t => {
  const s = await snapOf(t, '모자라는'), { cash } = s.parts.year; assert.deepEqual(cashWord(s), { short: true, text: `2월 1일 무렵 ${Math.round(cash.short.g / 1e4)}만 원쯤 모자람` }); Object.assign(cash, { short: null, tight: { date: '2027-02-01', g: 90000 } }); assert.deepEqual(cashWord(s), { short: false, text: '2월 1일 무렵 빠듯함' });
  const rich = await snapOf(t, '넉넉한'), last = rich.parts.year.cash.months.at(-1); assert.equal(cashWord(rich).text, `3월 31일에 ${Math.round(last.left / 1e4).toLocaleString('ko-KR')}만 원쯤, 모자라는 날 없음`); assert.deepEqual([cashWord(await snapOf(t, '빈')), cashWord({ parts: {} })], [null, null]);
  // 내 가게의 「예상 잔액」에 서는 줄. 통장 파일로 셀 수 없으면 비워서, 손으로 적으신 잔액으로 센 것이 그대로 선다
  assert.deepEqual([part.shop(await snapOf(t, '모자라는')).map(r => [r.k, r.short]), part.shop(rich), part.shop(await snapOf(t, '빈')), part.shop({ parts: {} })], [[['cash', true]], [{ k: 'cash', ...cashWord(rich) }], [], []]);
});

test('동작의 말: 이름의 받침에 맞고, 되돌릴 것이 없는 말은 하지 않는다', () => {
  const say = (what, r = {}, p = {}) => front.say({ part, what }, p, { ok: true, ...r }); assert.deepEqual([say('paid', { name: '2026년 사업장 현황신고', file: true }).say, say('paid', { name: '2026년 종합소득세', file: false }).say, say('paid', { name: '12월 원천세', fixed: true }).say, say('paid', { name: '12월 원천세', got: 66000, rest: 22000 }).say, say('add', { name: '간판' }).say, say('stop', { name: '만든빌딩 월세' }).say, say('half', { from: '2027-01' }, { on: true }).say, say('half', { from: '2026-07' }, { on: false }).say, say('add', { name: '장비 리스료', like: '만든빌딩 월세' }).say], ['2026년 사업장 현황신고를 신고했다고 적었습니다.', '2026년 종합소득세를 냈다고 적었습니다.', '12월 원천세를 고쳐 신고했다고 적었습니다.', '12월 원천세로 66,000원을 냈다고 적었습니다. 나머지 22,000원은 낼 돈으로 남겼습니다.', '「간판」을 나갈 돈에 적었습니다.', '「만든빌딩 월세」를 앞으로는 빼지 않습니다. 통장에서 또 나가면 다시 뺍니다.', '1월에 주신 돈부터 반기마다 내는 날짜로 세웠습니다.', '7월에 주신 돈부터 달마다 내는 날짜로 세웠습니다.', '「장비 리스료」를 나갈 돈에 적었습니다. 통장에서 찾은 「만든빌딩 월세」와 금액과 날이 비슷합니다. 같은 돈이면 적으신 것을 지워 주세요.']);
  for (const what of Object.keys(Y.takes)) { const v = say(what, { name: '간판', on: true, from: '2027-01', file: false, ...(what === 'split' ? { got: 11000000, rest: 8800000, date: '2027-08-02', sure: true } : {}) }, { on: true }); assert.ok(v.say, what); clean(v.say, what); } assert.equal(front.faults().size, 0);
});
