// 솔리오 종합소득세의 화면(renderer/solio-income.mjs)과 본체(src/solio-income.cjs): 오늘의 세 줄, 장부의 판, 적는 칸을 진짜 장부에 띄워 누른다. 자료는 모두 지어낸 값이고 금액은 손으로 센 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { validateItem } from '../renderer/solio-today-list.mjs';
import { createTaxBookView } from '../renderer/solio-tax-book-view.mjs';
import { createTaxCtl } from '../renderer/solio-tax-ctl.mjs';
import { createFront, validatePage } from '../renderer/solio-tax-part.mjs';
import { part } from '../renderer/solio-income.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
const require = createRequire(import.meta.url);
const core = require('../src/solio-income.cjs'), X = require('../src/solio-income-tax.cjs'), F = require('./helpers/solio-tax-files.cjs'), { place } = require('./helpers/solio-tax-place.cjs'), { readSheets } = require('../src/solio-tax-sheet.cjs');

const pad = n => String(n).padStart(2, '0'), labelOf = n => (n.getAttribute('aria-label') || n.textContent || '').replace(/\s+/g, ' ').trim(), DEC = new Date(2026, 11, 19, 15), TEN = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11];
/* 달마다 세금계산서 300만 원을 끊고, 세금계산서를 받은 월세 80만 원, 국민연금 18만 원, 건강보험 15만 원, 화재보험 9만 원, 문구 10만 원을 쓰는 가게. 8월 자료가 없다 */
async function fill(x, year = 2026, months = TEN, { more = [], camera = true } = {}) {
  const bank = [...more], card = camera ? [[`${year}-05-20`, '만든카메라', '101-02-03046', 3000000, 300000]] : [], io = [], ii = [];
  for (const m of months) {
    const M = `${year}-${pad(m)}`; io.push([`${M}-10`, `${year}${pad(m)}10-1000000${m % 10}-000000${pad(m)}`, '994-81-30625', '만든상사', 3000000, 300000, '촬영']); ii.push([`${M}-25`, `${year}${pad(m)}25-2000000${m % 10}-000000${pad(m)}`, '222-33-44444', '만든건물', 800000, 80000, '월세']); card.push([`${M}-15`, '만든문구', '101-02-03045', 100000, 10000]);
    bank.push([`${M}-12 10:00`, '만든상사', 0, 3300000, 1000000], [`${M}-25 09:00`, '월세 만든건물', 880000, 0, 1000000], [`${M}-10 09:00`, '국민연금공단', 180000, 0, 1000000], [`${M}-10 09:10`, '국민건강보험공단', 150000, 0, 1000000], [`${M}-21 09:10`, '만든화재보험', 90000, 0, 1000000]);
  }
  const r = await x.act('drop', { paths: [F.invoices('io', io), F.invoices('ii', ii), F.bizCards(card), F.bank(bank)].map((s, i) => x.put(`자료_${year}_${months.length}_${i}.csv`, F.csv(s))) }); assert.equal(r.ok, true); return r;
}
/* 본체와 조정기, 장부의 화면을 함께 띄운다 */
async function open(t, { at = DEC, width = 1440, data = x => fill(x) } = {}) {
  const x = place(t, { at, parts: [core.part] }), { window, document } = createMiniWindow({ width, height: 940 }), host = document.createElement('section'), sent = [], copied = [], went = [];
  document.body.append(host); if (width < 1000) window.innerWidth = width; await data(x);
  let view = null, ctl = null; const draw = () => { const s = ctl?.bookScene(); if (view && s) view.render(s); };
  ctl = createTaxCtl({ account: () => x.user, now: () => +x.at, render: () => draw(), copy: s => copied.push(s), openBook: () => true, openDay: id => { went.push(id); return true; }, setTimer: () => 0, clearTimer() {}, parts: [part],
    api: { snapshot: () => x.tax.snapshot(), ledger: v => x.tax.ledger(v), act: v => { sent.push(v); return x.tax.act(v); }, onChanged: () => () => {} } });
  t.after(() => ctl.dispose()); view = createTaxBookView(host, m => ctl.book(m), document, { reduced: () => true }); ctl.start();
  const until = async (fn, what = '') => { for (let i = 0; i < 800; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 4)); } assert.fail('기다려도 되지 않았다: ' + (what || fn)); };
  const o = { x, ctl, view, window, document, host, sent, copied, went, draw, until, $: q => host.querySelector(q), $$: q => [...host.querySelectorAll(q)], scene: () => ctl.bookScene(), seat: async () => (await x.tax.snapshot()).parts.income,
    row: name => ctl.todayRows().find(r => r.id === 'ops:tax-income-' + name), run: (r, id) => { const a = r.detail.acts.find(v => v.id === id); assert.ok(a, `「${id}」 단추`); return ctl.act(a.run.tax); },
    button: (label, n = 0) => { const l = o.$$('button').filter(b => labelOf(b) === label && !b.disabled); assert.ok(l[n], `「${label}」 단추`); return l[n]; }, press: (label, n) => o.button(label, n).click(), told: () => o.scene().toast?.text || '',
    type: (k, v, ev = 'input') => { const n = o.$(`.tb-d [data-k="${k}"]`); assert.ok(n, `「${k}」 칸`); n.value = v; n.dispatchEvent(new window.Event(ev, { bubbles: true })); }, keys: () => o.$$('.tb-d [data-k]').map(n => n.dataset.k),
    save: () => o.$('.tb-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })), page: async () => { ctl.book({ act: 'view', key: 'income' }); await until(() => o.scene().page, '판이 선다'); draw(); return o.scene().page; },
    move: async d => { x.at = d; await ctl.read(); draw(); } };
  await until(() => ctl.bookScene()?.state === 'ready' && ctl.bookScene().rows, '장부가 선다'); draw(); return o;
}
/* 화면에 서는 모든 글. 갈래의 줄과 판, 적는 칸이 모두 규칙을 지키는지 함께 본다 */
function sweep(s, mem = {}) {
  const front = createFront([part]), ui = { fields: {}, mem: { income: mem }, given: {}, failed: {} }, texts = [], put = v => { if (typeof v === 'string') texts.push(v); else if (Array.isArray(v)) v.forEach(put); else if (v && typeof v === 'object') Object.values(v).forEach(put); };
  const rows = front.rows(s, ui), pages = front.pages(s, ui); for (const r of rows) assert.deepEqual(validateItem(r), [], r.id); for (const p of pages) assert.deepEqual(validatePage(p.view), []);
  put(rows.map(r => ({ ...r, fp: '', id: '' }))); put(pages); for (const [k, f] of Object.entries(part.forms)) { const v = front.form(front.of('income.' + k), s, { v: null, id: '' }); put(v); if (v?.tell) put(v.tell({ yellow: '90000000' })); assert.ok(f.take); }
  assert.deepEqual([...front.faults()], []); const all = texts.join('\n'); assert.doesNotMatch(all, /[·—–]|undefined|NaN|\[object|null|환급|대신 신고|Claude|GPT|-0원/); return { rows, pages, all };
}

test('12월: 내년 5월에 낼 세금을 미리 알리고, 확인하시면 금액이 크게 달라질 때까지 다시 서지 않는다', async t => {
  const o = await open(t), r = o.row('see'); assert.deepEqual(o.ctl.todayRows().filter(v => v.id.startsWith('ops:tax-income')).map(v => v.id), ['ops:tax-income-see']); assert.deepEqual(validateItem(r), []);
  // 매출 3,600만 원에서 비용 13,502,000원, 본인 150만 원, 국민연금 216만 원을 빼면 18,838,000원. 소득세 1,495,700원에 지방소득세 149,570원
  assert.deepEqual([r.title, r.detail.blocks[0].n, r.detail.blocks[0].lines], ['내년 5월에 낼 종합소득세 약 165만 원', 1645270, ['5월 31일까지 냅니다', '소득세 1,495,700원, 지방소득세 149,570원', '한 달에 330,000원씩 5개월 모으시면 됩니다']]);
  const s = await o.x.tax.snapshot(); sweep(s); const [income, cost, cut, base] = r.detail.blocks[1].rows; assert.deepEqual([income.text, cost.text, cut.text, base.n], ['36,000,000', '-13,502,000', '-3,660,000', 18838000]); assert.ok(Math.abs(cut.from + cut.width - cost.from) < .02, '깎인 자리가 이어진다');
  const done = await o.run(r, 'seen'); assert.equal(done.ok, true); assert.equal(o.row('see'), undefined); assert.equal((await o.x.tax.act(done.undo)).ok, true); await o.ctl.read(); assert.ok(o.row('see'), '되돌리면 다시 선다'); await o.run(o.row('see'), 'seen'); assert.equal(o.row('see'), undefined); await fill(o.x, 2026, [8], { camera: false }); await o.ctl.read(); assert.equal(o.row('see'), undefined, '금액이 거의 그대로면 다시 알리지 않는다');
  await o.x.act('drop', { paths: [o.x.put('큰일.csv', F.csv(F.invoices('io', [['2026-12-01', '20261201-10000001-00000099', '994-81-30625', '만든상사', 20000000, 2000000, '큰 촬영']])))] }); await o.ctl.read(); assert.match(o.row('see').title, /약 \d{3}만 원$/, '크게 달라졌으면 다시 선다');
});
test('소득세가 1천만 원을 넘으면 두 세금을 저마다 나눠 내실 수 있다고 알린다', async t => {
  const o = await open(t, { data: async x => { await fill(x); await x.act('drop', { paths: [x.put('큰일.csv', F.csv(F.invoices('io', [['2026-12-01', '20261201-10000001-00000099', '994-81-30625', '만든상사', 150000000, 15000000, '큰 촬영']])))] }); } });
  const d = await o.seat(), won = n => n.toLocaleString('ko-KR') + '원', text = JSON.stringify(await o.page()); assert.ok(d.a > 1e7 && d.b > 1e6); assert.ok(text.includes(`소득세가 1천만 원을 넘어 나눠 내실 수 있습니다. 5월 31일까지 ${won(d.split.first)}, ${Number(d.split.date.slice(5, 7))}월 ${Number(d.split.date.slice(8))}일까지 ${won(d.split.rest)}입니다. 지방소득세도 같은 날까지 나눠 내실 수 있습니다.`), text.slice(0, 1500)); sweep(await o.x.tax.snapshot());
  // 천 원도 안 되게 넘은 것은 말하지 않는다. 한 해 세금 달력이 그만큼은 다 내신 것으로 본다
  const real = o.x.tax.snapshot, told = async more => { o.x.tax.snapshot = async () => { const s = structuredClone(await real.call(o.x.tax)); Object.assign(s.parts.income, more(s.parts.income)); return s; }; await o.ctl.read(); return JSON.stringify(await o.page()); };
  assert.doesNotMatch(await told(() => ({ b: 1000520 })), /지방소득세도 같은 날까지/); assert.match(await told(() => ({ b: 1001500 })), /지방소득세도 같은 날까지/); assert.doesNotMatch(await told(v => ({ split: { ...v.split, rest: 900 } })), /나눠 내실 수/);
});
test('해가 바뀌었는데 12월 자료가 달 가운데까지면, 남은 날을 평균으로 채웠다고 말하고 파일을 넣으시게 한다', async t => {
  const dec = x => fill(x, 2026, [12], { camera: false }), o = await open(t, { data: async x => { await fill(x); await dec(x); } }), n = (await o.seat()).n, said = async () => { const r = o.row('see') || o.row('file'); assert.deepEqual(validateItem(r), []); return r.detail.blocks.filter(b => b.t === 'alerts').flatMap(b => b.rows).find(v => /매출 자료/.test(v.text)); };
  assert.equal(await said(), undefined, '아직 다 가지 않은 달'); await o.move(new Date(2027, 0, 6, 10)); let v = await said(); assert.deepEqual([(await o.seat()).months.part, v.text, v.act], [[{ m: '2026-12', day: '2026-12-19', all: true }], '12월 매출 자료는 19일에 받으신 것까지라 그 뒤에 파신 것이 장부에 없습니다. 모자란 만큼은 다른 달의 평균으로 채웠습니다.', 'part.files']); sweep(await o.x.tax.snapshot());
  // 신고하는 달에는 옮겨 적을 숫자에 평균이 들지 않았다는 말을 한 번만 한다. 8월은 통째로 없다
  await o.move(new Date(2027, 4, 10, 10)); const text = JSON.stringify(o.row('file').detail.blocks); assert.match(text, /12월 매출 자료는 19일에 받으신 것까지라/); assert.ok(text.split('이 평균을 넣지 않았습니다').length <= 2); sweep(await o.x.tax.snapshot());
  // 다시 받아 넣으시면 그 말이 사라진다
  await dec(o.x); await o.ctl.read(); assert.deepEqual([await said(), (await o.seat()).months.part], [undefined, []]); assert.ok(Number.isFinite(n));
});
test('자료가 몇 달뿐이거나 낼 돈이 거의 없으면 오늘에는 세우지 않고, 장부에서는 보인다', async t => {
  const o = await open(t, { at: new Date(2026, 4, 10, 15), data: x => fill(x, 2026, [2, 3], { camera: false }) }); assert.equal(o.row('see'), undefined); const p = await o.page(); assert.equal(p.label, '종합소득세'); assert.match(p.lead, /나머지 달을 평균으로 더해/); assert.equal((await o.seat()).show, false);
  const y = await open(t, { data: x => fill(x, 2026, TEN, { more: TEN.map(m => [`2026-${pad(m)}-26 09:00`, '월세 만든창고', 1900000, 0, 1000000]) }) }), lease = (await y.seat()).asks.find(q => q.kind === 'lease'); assert.equal((await y.x.act('income.pick', { year: '2026', id: lease.id, v: 'easy' })).cut, 418000, '세금계산서 없는 월세 19,000,000의 2%와 지방소득세'); const d = await y.seat(); await y.ctl.read(); y.draw(); assert.ok(d.show && d.n < 10000, String(d.n)); assert.equal(y.row('see'), undefined, '1만 원도 안 되는 세금은 알리지 않는다'); assert.match((await y.page()).head, /지금은 없습니다|낼 종합소득세/);
});
test('장부의 판: 오늘 줄에서 열고, 신고 차례대로 센 표와 조각이 계약을 지킨다', async t => {
  const o = await open(t); assert.deepEqual(await o.run(o.row('see'), 'page'), { ok: true }); o.draw(); const p = o.scene().page; assert.equal(p.head, '내년 5월에 낼 종합소득세, 지금 예상'); assert.match(p.lead, /지금까지의 장부로만 계산하면 1,061,170원입니다/); assert.match(p.note, /예상 금액입니다/);
  const table = p.blocks.find(b => b.t === 'table').rows.map(([k, v]) => `${k} ${v}`); assert.deepEqual(table, ['수입금액 36,000,000원', '필요경비 -13,502,000원', '소득금액 22,498,000원', '본인 공제 -1,500,000원', '국민연금 공제 -2,160,000원', '과세표준 18,838,000원', '산출세액 1,565,700원', '표준세액공제 -70,000원', '결정세액 1,495,700원', '개인지방소득세 149,570원', '낼 세금 1,645,270원']); assert.deepEqual(o.$$('.tb-p .w-h').map(n => n.textContent), ['적으시면 달라지는 것아는 것만 적으셔도 됩니다', '이렇게 계산했습니다낼 금액은 10원 미만을 버립니다']); assert.equal(o.$('.tb-p .w-sec .d-tab .sum').textContent, '낼 세금');
  // 가족 공제는 바로 아래에 적는 줄이 있으니 판에서는 두 번 말하지 않는다. 오늘의 줄에서는 말한다
  assert.doesNotMatch(JSON.stringify(p.blocks), /가족 공제를 적지 않으셔서/); assert.match(JSON.stringify(p.blocks), /한 분마다 세금이 약 25만 원 줄어듭니다/); assert.match(JSON.stringify(o.row('see').detail.blocks), /가족 공제를 적지 않으셔서/);
  const drawn = o.$$('.tb-p button').map(n => JSON.parse(n.dataset.b).id).sort(); assert.deepEqual(drawn, p.acts.map(a => a.id).sort(), '장면의 단추가 모두 화면에 선다'); assert.doesNotMatch(o.host.textContent, /undefined|NaN|\[object/);
  o.$$('.tb-p button').find(n => JSON.parse(n.dataset.b).id === 'page:income:bar.out').click(); await o.until(() => !o.scene().page); assert.ok(o.scene().rows.every(r => r.io !== 'in'), '쓴 돈만 보인다');
});
test('물음에 답하시면 세금이 바로 달라지고, 얼마나 달라졌는지 말한다', async t => {
  const o = await open(t); await o.page(); const asks = () => o.scene().page.blocks.find(b => b.t === 'picks').rows; assert.deepEqual(asks().map(r => [r.title, r.text, r.done]), [['5월 20일 만든카메라', '3,000,000', false], ['만든화재보험 10건', '900,000', false], ['대출이자', '200,000', false]].slice(0, 2));
  // 카메라를 한 번에 넣으면 올해 비용이 902,000에서 3,000,000이 된다: 2,098,000의 15%와 지방소득세
  assert.equal(asks()[0].gain, '한 번에 넣으면 세금이 346,170원 줄어듭니다.'); o.press('한 번에 넣기'); await o.until(() => o.told()); assert.equal(o.told(), '한 번에 비용으로 넣었습니다. 낼 세금이 약 35만 원 줄었습니다.'); assert.equal((await o.seat()).n, 1299100); assert.deepEqual([asks()[0].done, asks()[0].gain], [true, '']);
  o.press('되돌리기'); await o.until(() => !asks()[0].done); assert.equal((await o.seat()).n, 1645270); o.press('개인 보험'); await o.until(() => /개인 돈으로 두었습니다/.test(o.told())); assert.equal((await o.seat()).n, 1645270); assert.match(asks()[1].why, /비용에 넣지 않았습니다/);
  assert.equal((await o.x.act('income.pick', { year: '2026', id: 'gear:x', v: 'shop' })).ok, false, '갈래에 없는 답은 받지 않는다');
});
test('자료가 없는 달: 쉬신 달이라고 하시면 0원으로 세고, 되돌리실 수 있다', async t => {
  const o = await open(t); await o.page(); const choice = () => o.scene().page.blocks.find(b => b.t === 'choice'); assert.equal(choice().label, '8월 자료가 없어 다른 달의 평균으로 채웠습니다.'); o.press('장사를 쉬었습니다'); await o.until(() => o.told()); assert.match(o.told(), /^쉬신 달로 적었습니다\. 낼 세금이 약 \d+만 원 줄었습니다\.$/); assert.equal(choice(), undefined);
  assert.ok((await o.seat()).n < 1645270); o.press('쉬지 않았습니다'); await o.until(() => choice()); assert.equal((await o.seat()).n, 1645270); assert.equal((await o.x.act('income.rest', { year: '2027', on: true })).ok, false);
  // 쉬었다고 하신 뒤에 그 달의 자료를 찾아 넣으시면 그 매출이 셈에 들어간다. 그 달을 쉰 것으로 계산했다고 말하지 않는다
  o.press('장사를 쉬었습니다'); await o.until(() => !choice()); assert.match(JSON.stringify(o.scene().page.blocks), /8월 장사를 쉬신 것으로 계산했습니다/); await fill(o.x, 2026, [8], { camera: false }); await o.ctl.read(); assert.deepEqual((await o.seat()).rest, []); assert.doesNotMatch(JSON.stringify((await o.page()).blocks), /쉬신 것으로/);
  // 이번 달 자료만 있으면 다 지난 달이 하나도 없어 평균을 낼 수 없다. 채우지 않은 것을 채웠다고 하지 않는다
  const n = await open(t, { data: x => fill(x, 2026, [12], { camera: false }) }); assert.deepEqual([(await n.seat()).sums.income, (await n.page()).blocks.find(b => b.t === 'choice').label], [3000000, '1월부터 11월까지 자료가 없어, 넣어 주신 달만으로 계산했습니다. 한 해의 세금은 이보다 많을 수 있습니다.']);
});
test('가족 공제: 칸은 고르신 것에 맞춰 늘고 줄며, 적으시면 줄어든 금액을 말한다', async t => {
  const o = await open(t); await o.page(); o.press('적기'); await o.until(() => o.scene().form); o.draw(); assert.equal(o.$('.tb-d h2').textContent, '가족 공제 적기'); assert.deepEqual(o.keys(), ['spouse', 'kin', 'old', 'disabled', 'lone']); assert.match(o.$('.tb-d .calc').textContent, /한 분마다 세금이 약 25만 원 줄어듭니다/);
  o.type('kin', '3', 'change'); assert.deepEqual(o.keys(), ['spouse', 'kin', 'kids', 'born', 'old', 'disabled', 'lone']); assert.match(o.$('.tb-d').textContent, /10세에서 20세까지의 자녀/); o.type('kids', '2', 'change'); o.type('spouse', '1', 'change'); o.type('old', '1', 'change'); o.save(); await o.until(() => !o.scene().form && o.told());
  // 1,500,000 × 4와 일흔 넘은 분 1,000,000을 더 빼면 과세표준 11,838,000 → 710,280에서 자녀 둘 550,000과 70,000을 뺀 90,280
  assert.deepEqual(o.sent.at(-1), { do: 'income.people', year: '2026', spouse: 1, kin: 3, kids: 2, born: 0, old: 1, disabled: 0, lone: '' }); const d = await o.seat(); assert.deepEqual([d.calc.base, d.calc.gross, d.a, d.b, d.n], [11838000, 710280, 90280, 9020, 99300]); assert.equal(o.told(), '가족 공제를 적었습니다. 낼 세금이 약 155만 원 줄었습니다.');
  assert.match(JSON.stringify(o.scene().page.blocks.find(b => b.t === 'list')), /배우자, 부양가족 3명, 자녀 2명, 70세 이상 1명/); 
  // 아이의 나이와 가족의 소득은 해마다 달라져, 새해에는 그대로 쓰지 않고 적는 칸에 채워 드린다. 출산 공제는 2026년까지라 그 칸은 없다
  await fill(o.x, 2027, [1, 2, 3]); await o.move(new Date(2027, 5, 1, 12)); await o.x.act('income.filed', { year: '2026' }); await o.ctl.read(); await o.page(); assert.equal((await o.seat()).people, null); assert.match(JSON.stringify(o.scene().page.blocks.find(b => b.t === 'list')), /지난해에는 배우자, 부양가족 3명, 자녀 2명, 70세 이상 1명으로 적으셨습니다\. 올해의 나이와 소득에 맞는지/);
  o.press('적기'); await o.until(() => o.scene().form); o.draw(); assert.deepEqual(o.keys(), ['spouse', 'kin', 'kids', 'old', 'disabled', 'lone']); assert.deepEqual([o.$('.tb-d [data-k="kin"]').value, o.$('.tb-d [data-k="old"]').value], ['3', '1']); assert.match(o.$('.tb-d').textContent, /한 해 소득이 300만 원 이하인 분만[^]*지난해에 적으신 것을 채워 두었으니[^]*11세에서 20세까지의 자녀/);
  o.type('kids', '1', 'change'); o.save(); await o.until(() => !o.scene().form); assert.deepEqual((await o.seat()).people, { spouse: 1, kin: 3, kids: 1, born: 0, old: 1, disabled: 0, lone: '' });
});
test('가족 공제가 서로 맞지 않으면 받는 자리에서도 까닭을 말하고 적지 않는다', async t => {
  const o = await open(t), send = v => o.x.act('income.people', { year: '2026', spouse: 0, kin: 0, kids: 0, old: 0, disabled: 0, born: 0, lone: '', ...v });
  for (const [v, why] of [[{ kin: 1, kids: 2 }, /자녀는 부양가족 수보다/], [{ born: 1 }, /새로 태어난 아이도/], [{ old: 2 }, /함께 적으신 가족 수/], [{ spouse: 1, disabled: 3 }, /함께 적으신 가족 수/], [{ spouse: 2, disabled: 2 }, /함께 적으신 가족 수/], [{ spouse: 1, kin: 1, lone: 'parent' }, /배우자가 없으셔야/], [{ spouse: 2, kin: 1, lone: 'parent' }, /배우자가 없으셔야/], [{ lone: 'parent' }, /부양하는 자녀가/], [{ lone: 'wife' }, /부녀자 공제는 배우자가 있거나/], [{ year: '2027', kin: 1, born: 1 }, /2026년에 태어나거나/]]) { const r = await send(v); assert.equal(r.ok, false); assert.match(r.message, why); }
  assert.equal((await o.seat()).people, null); assert.equal((await send({ spouse: 2, lone: 'wife' })).ok, true, '배우자에게 소득이 있어도 부녀자 공제는 받으실 수 있다'); assert.deepEqual((await o.seat()).cuts.filter(([k]) => /배우자|부녀자/.test(k)), [['부녀자', 500000]]);
});
test('한부모와 자녀의 칸: 배우자를 고르시면 한부모는 빠지고, 부양가족보다 많은 수는 받지 않는다', async t => {
  const o = await open(t), s = await o.x.tax.snapshot(), { form, take } = part.forms.people, f = v => form(s, v), lone = v => f(v).fields.find(k => k.key === 'lone').options.map(([k]) => k); assert.deepEqual([lone({ kin: '1' }), lone({ kin: '1', spouse: '1' }), lone({ spouse: '2' }), lone({})], [['', 'parent', 'wife'], ['', 'wife'], ['', 'wife'], ['']]);
  assert.deepEqual(take({ spouse: '1', kin: '1', kids: '5', born: '9', old: '9', disabled: '9', lone: 'parent' }, s), { do: 'people', year: '2026', spouse: 1, kin: 1, kids: 1, born: 3, old: 3, disabled: 3, lone: '' }); assert.equal(take({ spouse: '0', kin: '0', kids: '2', born: '1', lone: 'parent' }, s).lone, ''); assert.deepEqual([{ spouse: '2', old: '2', lone: 'wife' }, { lone: 'wife' }].map(v => { const p = take(v, s); return [p.spouse, p.old, p.lone]; }), [[2, 1, 'wife'], [0, 0, '']], '소득이 있는 배우자는 일흔이 넘으셔도 세지 않는다');
});
test('노란우산과 연금, 다른 소득, 단순경비율: 잘못 적으시면 까닭을 말하고, 맞으면 본체가 받는다', async t => {
  const o = await open(t), s = () => o.x.tax.snapshot(), { save, more, rate } = part.forms, send = async v => { assert.equal(v.fail, undefined, v.fail); const { do: what, ...a } = v, r = await o.x.act('income.' + what, a); assert.equal(r.ok, true, r.message); return r; };
  assert.match(save.take({ yellow: '백만' }, await s()).fail, /숫자로만/); const y = await send(save.take({ yellow: '3,000,000', saving: '', irp: '1000000원' }, await s())), a = await o.seat(); assert.deepEqual(a.save, { yellow: 3000000, saving: 0, irp: 1000000 }); assert.equal(y.cut, 1645270 - a.n); assert.deepEqual([a.cuts.at(-1), a.credits[0]], [['노란우산', 3000000], ['연금저축과 IRP', 150000]]); assert.match(save.form(await s()).tell({ yellow: '7000000' }), /600만 원까지만/);
  assert.match(more.take({ job: '1' }, await s()).fail, /과세표준을 적어 주세요/); assert.deepEqual(more.form(await s(), { job: '1' }).fields.map(k => k.key), ['job', 'salary', 'held', 'prepay', 'loss', 'past'], '지난해 자료가 없으면 지난해 매출도 여쭌다');
  await send(more.take({ job: '1', salary: '20,000,000', held: '330000', prepay: '', loss: '', past: '30000000' }, await s())); const b = await o.seat(); assert.deepEqual([b.more, b.calc.job, b.calc.paid], [{ salary: 20000000, held: 330000, loss: 0, past: 30000000, stock: 0 }, true, 330000]); assert.equal(b.sums.held, 330000, '떼인 3.3%도 번 돈이다'); assert.doesNotMatch(JSON.stringify(sweep(await s()).pages), /가족 공제/, '직장에서 받으셨으면 여쭙지 않는다');
  assert.match(rate.take({ rate: '641' }, await s()).fail, /64\.1처럼/); assert.deepEqual([rate.take({ rate: '64.1%' }, await s()), rate.take({ rate: '' }, await s())], [{ do: 'rate', year: '2026', rate: 641 }, { do: 'rate', year: '2026', rate: 0 }]);
});
test('단순경비율: 쓸 수 있는 가게이고 그쪽이 적으면 그 금액으로 보이고, 모르면 단정하지 않는다', async t => {
  const o = await open(t, { data: x => fill(x, 2026, TEN, { more: [['2026-11-28 09:00', '국세', 70000, 0, 1000000]] }) }); await o.x.act('income.rate', { year: '2026', rate: 641 }); const a = await o.seat(); assert.deepEqual([a.simple, a.byRate], [null, false]); assert.match(sweep(await o.x.tax.snapshot()).all, /단순경비율로 신고하실 수 있는 가게면 [\d,]+원입니다\. 업종과 지난해에 번 돈을 알려 주시면/);
  await o.x.act('income.trade', { trade: 'help' }); await o.x.act('income.more', { year: '2026', held: 0, loss: 0, stock: 0, past: 20000000 }); const b = await o.seat();
  // 36,000,000 × 35.9% = 12,924,000 - 3,660,000 = 9,264,000의 6% = 555,840 - 70,000 = 485,840
  assert.deepEqual([b.simple, b.byRate, b.calc.profit, b.a, b.b], [true, true, 12924000, 485840, 48580]);
  // 비용은 여쭙지 않지만 미리 낸 세금은 이 방법에서도 빠지니 그대로 여쭙는다. 부양가족 한 분의 몫도 이 방법으로 센다: 1,500,000의 6%와 지방소득세
  assert.deepEqual([b.asks.map(q => [q.kind, q.save]), b.one], [[['pre', 70000]], 99000]); const { all, pages } = sweep(await o.x.tax.snapshot()); assert.match(all, /장부보다 단순경비율로 신고하시는 쪽이 1,110,850원 적어 그 금액으로 보여 드립니다/); assert.match(JSON.stringify(pages), /단순경비율로 본 비용/); await o.x.act('income.trade', { trade: 'sell' });
  await o.page(); const f = o.$$('.tb-p [data-field]').find(n => n.dataset.field === 'tax:income:relief'); f.value = '50'; f.dispatchEvent(new o.window.Event('input', { bubbles: true })); await o.until(() => o.sent.at(-1).do === 'income.relief'); assert.deepEqual(o.sent.at(-1), { do: 'income.relief', year: '2026', pct: 50 }); await o.until(() => o.scene().page.blocks.some(b => b.t === 'table' && b.rows.some(r => r[0] === '세액감면 50%'))); assert.equal(part.fields.relief('33', { parts: { income: b } }), null);
  assert.match(o.told(), /^세액감면 50%로 계산했습니다\. 낼 세금이 약 \d+만 원 줄었습니다\.$/); o.press('되돌리기'); await o.until(() => !o.scene().page.blocks.some(b => b.t === 'table' && b.rows.some(r => /세액감면/.test(r[0])))); assert.equal((await o.seat()).relief, 0);
});
test('단순경비율로 신고하면 돌려받는 가게에는 0원이라고 하지 않고, 돌려받을 금액을 말한다', async t => {
  const o = await open(t), say = async held => { await o.x.act('income.more', { year: '2026', held, loss: 0, stock: 0 }); await o.ctl.read(); return sweep(await o.x.tax.snapshot()).all; }, line = async () => { const r = (await o.page()).blocks.find(b => b.t === 'list').rows.find(v => v.name === '단순경비율로 견주기'); return [r.line, r.text]; }; await o.x.act('income.rate', { year: '2026', rate: 641 });
  // (36,000,000 + 1,188,000) × 35.9% = 13,350,492 - 3,660,000 = 9,690,492의 6% 581,429 - 70,000 = 511,429. 지난해에 번 돈을 모르니 장부를 쓰지 않은 가산세 116,285를 더하고, 떼인 1,080,000과 108,000을 빼면 452,286과 45,229를 돌려받는다
  assert.match(await say(1188000), /단순경비율로 신고하실 수 있는 가게면 497,510원을 돌려받습니다\. 업종과/); assert.equal((await o.seat()).guess, -497510); assert.deepEqual(await line(), ['홈택스 안내문의 64.1%로 계산하면 돌려받을 금액', '497,510원']);
  // 장부로도 돌려받지만 단순경비율이 더 돌려받을 때와, 장부가 더 돌려받을 때
  await o.x.act('income.trade', { trade: 'help' }); await o.x.act('income.more', { year: '2026', held: 3300000, loss: 0, stock: 0, past: 20000000 }); assert.deepEqual([(await o.seat()).byRate, (await o.seat()).book < 0], [true, true]); assert.match(sweep(await o.x.tax.snapshot()).all, /장부보다 단순경비율로 신고하시는 쪽이 [\d,]+원 유리해 그 금액으로 보여 드립니다/);
  await o.x.act('income.rate', { year: '2026', rate: 200 }); const d = await o.seat(); assert.ok(d.book < d.guess && d.guess < 0); assert.match(sweep(await o.x.tax.snapshot()).all, /단순경비율로 계산하면 [\d,]+원만 돌려받아 장부로 신고하시는 쪽이 낫습니다/);
});
test('단순경비율이 더 적어도, 비용을 고르시면 장부가 더 적어질 수 있는 동안은 여쭙고, 잘못 고르신 것도 다시 고치실 수 있다', async t => {
  const o = await open(t, { data: x => fill(x, 2026, TEN, { more: [['2026-11-28 09:00', '국세', 70000, 0, 1000000]] }) }), kinds = async () => (await o.seat()).asks.map(q => q.kind + (q.v && '=' + q.v)), rate = n => o.x.act('income.rate', { year: '2026', rate: n }), pick = async (kind, v) => o.x.act('income.pick', { year: '2026', id: (await o.seat()).asks.find(q => q.kind === kind).id, v });
  await o.x.act('income.trade', { trade: 'help' }); await o.x.act('income.more', { year: '2026', held: 0, loss: 0, stock: 0, past: 20000000 }); await rate(450);
  // 장부의 소득은 22,498,000, 45%를 빼면 19,800,000이다. 카메라를 한 번에 넣고 보험을 넣으면 장부가 19,320,000으로 더 적다. 보험을 개인 돈으로 고르셔도 물음은 남는다
  assert.deepEqual([(await o.seat()).byRate, await kinds()], [true, ['gear', 'ins', 'pre']]); await pick('ins', 'mine'); await pick('gear', 'once'); assert.deepEqual([(await o.seat()).byRate, await kinds()], [true, ['gear=once', 'ins=mine', 'pre']]); await pick('ins', 'shop'); assert.deepEqual([(await o.seat()).byRate, (await o.seat()).calc.profit], [false, 19320000]);
  // 46.6%면 19,224,000이라 다 넣어도 장부가 더 많다. 11월의 국세는 두 방법에서 똑같이 빠지니, 그것까지 더해 장부가 적다고 하지 않는다
  await rate(466); assert.deepEqual([(await o.seat()).byRate, await kinds()], [true, ['pre']]);
});
test('5월: 옮겨 적을 숫자를 복사하고, 신고를 마치면 줄이 끝나며 11월의 중간예납이 그 금액으로 선다', async t => {
  const o = await open(t, { data: async x => { await fill(x); await fill(x, 2026, [8, 12], { camera: false }); } }); await o.move(new Date(2027, 4, 20, 10)); const r = o.row('file'); assert.deepEqual([r.title, r.meta, r.rank], ['종합소득세 신고하기', '11일 남음', 185]); sweep(await o.x.tax.snapshot(), { opened: '2026' });
  // 열두 달이 다 있으면 늘려 보지 않는다: 매출 36,000,000, 비용 9,600,000 + 1,800,000 + 1,200,000 + 902,000
  const cells = r.detail.blocks.find(b => b.t === 'cells').rows; assert.deepEqual(cells.map(c => [c.name, c.y]), [['매출액', '36,000,000'], ['기타 수입', '0'], ['수입금액 합계', '36,000,000'], ['당기 상품매입액', '0'], ['임차료', '9,600,000'], ['감가상각비', '902,000'], ['기타', '3,000,000'], ['필요경비 합계', '13,502,000'], ['소득금액', '22,498,000']]); assert.equal(r.detail.blocks.some(b => b.t === 'choice'), false);
  assert.equal(r.line, '지금 예상은 1,645,270원입니다.');
  const copy = await o.run(r, 'cell.4'); assert.deepEqual([copy.ok, o.copied], [true, ['9600000']]); assert.deepEqual(o.row('file').detail.blocks.find(b => b.t === 'cells').rows.map(c => c.done), [false, false, false, false, true, false, false, false, false]);
  await o.page(); const lines = o.$$('.tb-p .w-cells.pair li'); assert.equal(lines.length, 10); assert.ok(lines.every(n => n.children.length === 3), '이름, 금액, 복사 단추만 선다');
  const go = () => o.row('file').detail.acts.filter(a => a.go).map(a => a.label); assert.deepEqual(go(), ['홈택스 열기']); assert.deepEqual(await o.run(o.row('file'), 'hometax'), { ok: true }); assert.deepEqual([o.x.urls.length, go()], [1, ['신고했어요']]); await o.run(o.row('file'), 'wetax'); assert.match(o.x.urls[1], /wetax/);
  const done = await o.run(o.row('file'), 'filed'); assert.match(done.say, /신고하셨다고 적었습니다/); assert.equal(o.row('file'), undefined); const p = await o.page(), last = p.blocks.find(b => b.t === 'list'); assert.deepEqual([last.title, last.rows[0].text], ['2026년 종합소득세', '1,645,270원']); assert.match(last.rows[0].line, /예상 금액으로 적어 두었습니다/, '신고하신 금액은 아직 모른다');
  // 실제로 신고한 금액이 다르면 고친다. 중간예납은 그 금액의 절반이다
  o.press('신고한 금액 적기'); await o.until(() => o.scene().form); o.draw(); assert.equal(o.$('.tb-d h2').textContent, '2026년 종합소득세 신고 금액 적기', '어느 해의 신고인지 말한다'); assert.equal(o.$('.tb-d [data-k="a"]').value, '', '예상 금액을 신고하신 금액처럼 채워 두지 않는다'); assert.match(o.$('.tb-d').textContent, /지금은 예상 금액 1,495,700원과 149,570원으로/); o.type('a', '2,000,000'); o.type('b', ''); o.save(); await o.until(() => o.$('.tb-d .fail')?.textContent); assert.match(o.$('.tb-d .fail').textContent, /숫자로만/); o.type('b', '200000'); o.save(); await o.until(() => !o.scene().form); assert.equal(o.told(), '신고하신 금액을 적었습니다.'); assert.match((await o.page()).blocks.find(b => b.t === 'list').rows[0].line, /^소득세 2,000,000원, 지방소득세 200,000원$/); assert.ok(o.button('금액 고치기'));
  await o.move(new Date(2027, 10, 20, 10)); const pre = o.row('pre'); assert.deepEqual([pre.title, pre.meta, pre.detail.blocks.length], ['종합소득세 중간예납 1,000,000원 내기', '10일 남음', 2]); sweep(await o.x.tax.snapshot()); assert.deepEqual([part.forms.paid.take({ g: '0' }, await o.x.tax.snapshot()), part.forms.paid.form(await o.x.tax.snapshot()).fields[0].value], [{ do: 'paid', year: '2027', g: 0 }, '1,000,000']); await o.run(pre, 'paid'); assert.equal(o.row('pre'), undefined, '올해 거래를 아직 넣지 않으셨어도 냈다고 적으신 것은 남는다');
  await o.x.act('income.paid', { year: '2027', g: 0 }); await o.ctl.read(); assert.equal(o.row('pre'), undefined, '낼 것이 없었다고 적으셔도 다시 여쭙지 않는다'); assert.deepEqual((await o.seat()).mids, { 2027: { g: 1000000, date: '2027-11-30', sure: true, paid: 0, done: true } });
});
test('복사한 뒤에 답을 고쳐 칸과 금액이 바뀌면, 복사했다는 표시는 복사하신 칸과 금액에만 남는다', async t => {
  const o = await open(t, { at: new Date(2027, 4, 20, 10), data: async x => { await fill(x); await fill(x, 2026, [8, 12], { camera: false }); } }), cells = () => o.row('file').detail.blocks.find(b => b.t === 'cells').rows, marked = () => cells().filter(c => c.done).map(c => `${c.name} ${c.y}`);
  for (const i of [4, 5]) await o.run(o.row('file'), 'cell.' + i); assert.deepEqual(marked(), ['임차료 9,600,000', '감가상각비 902,000']);
  // 카메라를 한 번에 넣으면 감가상각비 칸이 없어지고 뒤의 칸이 한 줄씩 올라온다
  await o.x.act('income.pick', { year: '2026', id: (await o.seat()).asks.find(q => q.kind === 'gear').id, v: 'once' }); await o.ctl.read(); assert.equal(cells().some(c => c.name === '감가상각비'), false); assert.deepEqual(marked(), ['임차료 9,600,000']);
});
test('신고했다고 잘못 누르셨으면 신고 전으로 돌리고, 기한이 지나면 가산세를 더한 금액과 서두르실 까닭을 말한다', async t => {
  const o = await open(t); await o.move(new Date(2027, 5, 4, 10)); let r = o.row('file'); assert.deepEqual([r.title, r.rank, r.meta], ['종합소득세 신고 기한이 지났습니다', 36, '기한 지남']); assert.match(JSON.stringify(r.detail.blocks), /일주일 안에 신고하시면 소득세의 늦은 신고 가산세를 4분의 3 덜어 주고/); assert.doesNotMatch(JSON.stringify(r.detail.blocks), /기한은 같습니다/);
  // 나흘 늦었다: 소득세 1,495,700의 20%를 4분의 3 덜어 74,785, 하루 10만분의 22로 1,316. 지방소득세 149,570의 20%를 절반 덜어 14,957과 131
  let d = await o.seat(); assert.deepEqual([d.n, d.a, d.b, d.calc.fines], [1736450, 1571800, 164650, [['늦게 신고하는 가산세', 74785], ['늦게 내는 가산세', 1316]]]);
  assert.match(JSON.stringify(r.detail.blocks), /8월과 12월 자료가 없어[^"]*옮겨 적을 숫자에는 이 평균을 넣지 않았습니다/); sweep(await o.x.tax.snapshot());
  await o.move(new Date(2027, 5, 9, 10)); assert.match(JSON.stringify(o.row('file').detail.blocks), /한 달 안에 신고하시면[^"]*절반/); d = await o.seat(); assert.deepEqual([d.a, d.b], [1648230, 164820], '아흐레면 절반만 덜어 준다'); await o.run(o.row('file'), 'filed'); assert.equal(o.row('file'), undefined); d = await o.seat(); assert.deepEqual(d.last, { year: '2026', on: '2027-06-09', a: 1495700, b: 149570, guess: true }, '제때 신고하고 누르기를 잊으신 것으로 보고 가산세 없이 적는다'); await o.page(); o.press('신고 전으로 돌리기'); await o.until(() => o.row('file')); assert.equal(o.told(), '신고 전으로 돌렸습니다.');
  await o.move(new Date(2027, 6, 2, 10)); assert.equal(o.row('file'), undefined, '한 달이 지나면 올해를 본다');
});
test('기한이 지나면 감면을 빼고 세고, 신고하셨다고만 누르시면 감면을 받은 금액으로 적는다', async t => {
  const o = await open(t); await o.x.act('income.relief', { year: '2026', pct: 50 }); assert.deepEqual([(await o.seat()).a, (await o.seat()).b], [712850, 71280], '1,565,700의 절반에서 70,000을 뺀다'); await o.move(new Date(2027, 5, 4, 10));
  const d = await o.seat(); assert.deepEqual([d.a, d.calc.spared, d.late], [1571800, 0, { days: 4, months: 1, relief: true, slowed: true }]); assert.match(sweep(await o.x.tax.snapshot()).all, /기한이 지난 뒤에 신고하시면 세액감면을 받지 못해/);
  // 금액에 들지 않은 감면을 「계산했습니다」라고 하지 않는다
  const r = await o.x.act('income.relief', { year: '2026', pct: 30 }); assert.equal(part.say.relief({ pct: 30 }, r), '세액감면 30%를 적었습니다. 기한이 지난 뒤에 신고하시면 감면을 받지 못해, 낼 세금은 그대로입니다.'); await o.x.act('undo', { token: r.undo }); await o.ctl.read(); assert.deepEqual(o.ctl.shopSections().find(s => s.key === 'money').rows.at(-1).label, '2026년 종합소득세, 신고 기한 지남');
  await o.run(o.row('file'), 'filed'); const { last } = await o.seat(); assert.deepEqual([last.a, last.b, last.guess], [712850, 71280, true]);
});
test('소득세는 돌려받고 지방소득세는 낼 때, 모두 돌려받을 때를 나눠 말한다', async t => {
  const o = await open(t); await o.x.act('income.paid', { year: '2026', g: 1600000 }); let d = await o.seat(); assert.deepEqual([d.a, d.b, d.n], [-104300, 149570, 45270]); let v = sweep(await o.x.tax.snapshot()); assert.match(v.all, /소득세 104,300원은 돌려받고, 지방소득세 149,570원은 냅니다/);
  await o.x.act('income.paid', { year: '2026', g: 0 }); await o.x.act('income.more', { year: '2026', held: 3300000, loss: 0, stock: 0 }); d = await o.seat(); assert.ok(d.a < 0 && d.b < 0); v = sweep(await o.x.tax.snapshot()); assert.match(v.rows[0].title, /^내년 5월에 돌려받을 종합소득세 약/); assert.match(v.all, /지방소득세 [\d,]+원을 돌려받습니다/); assert.equal(d.each, 0, '돌려받을 돈은 모으시라고 하지 않는다');
  await o.move(new Date(2027, 4, 20, 10)); const f = o.row('file'); assert.equal(f.line, '5월 31일까지 신고합니다.'); assert.match(f.detail.lead, /신고하셔야 돌려받습니다/); assert.match(JSON.stringify(f.detail.blocks), /위택스에서 따로 신고하고 돌려받습니다/); sweep(await o.x.tax.snapshot());
  await o.run(f, 'filed'); assert.match((await o.page()).blocks.find(b => b.t === 'list').rows[0].line, /^돌려받을 예상 금액으로 적어 두었습니다\. 신고서의 금액을/);
});
test('세무사님께 드릴 파일: 계산한 차례와 신고서의 칸, 확인하실 것, 간편장부가 담긴다', async t => {
  const o = await open(t), r = await o.x.act('income.pack', { year: '2026' }); assert.deepEqual([r.ok, r.n, r.opened], [true, 2, true]); 
  const files = readdirSync(join(o.x.dir, 'ud'), { recursive: true }).map(String).filter(f => /\.xlsx$/.test(f)); assert.deepEqual(files.map(f => f.split(/[\\/]/).at(-1)).sort(), ['간편장부_2026.xlsx', '종합소득세 계산_2026.xlsx']); for (const f of files) assert.ok(statSync(join(o.x.dir, 'ud', f)).size > 1000);
  const book = async (more = async () => {}) => { await more(); await o.x.act('income.pack', { year: '2026' }); return readSheets(readFileSync(o.x.shown.at(-1))).map(s => s.map(c => c.filter(v => v !== ''))); };
  const [calc, form, gear, note] = await book(); assert.deepEqual(calc.at(-1), ['낼 세금(장부로 계산한 예상 금액)', '1645270']); assert.deepEqual([form.at(-1), gear[1]], [['소득금액', '18598000'], ['만든카메라', '2026-05-20', '3000000', '902000']]); const has = (l, name) => l.find(c => c[0]?.startsWith(name))?.at(-1); assert.deepEqual([has(note, '만든화재보험, 정하지 않아 비용에서 뺌'), has(note, '만든카메라, 정하지 않아 다섯 해에 나눠 비용'), has(note, '비용이 아니라 소득공제로 넣은 국민연금')], ['900000', '3000000', '1800000']);
  const more = v => o.x.act('income.more', { year: '2026', held: 0, loss: 0, stock: 0, ...v }), job = (await book(() => more({ salary: 30000000 })))[0]; assert.deepEqual([has(job, '직장의 과세표준'), has(job, '직장까지 더한 과세표준'), has(job, '가게 때문에 늘어난 산출세액')], ['30000000', '50338000', '3081120']);
  const back = await book(() => more({ held: 3300000 })); assert.match(back[0].at(-1)[0], /^돌려받을 세금\(장부로/); assert.equal(has(back[3], '기타 수입에 든, 거래처가 떼고 보낸 세금'), '3300000');
  const rated = await book(async () => { await more({ past: 20000000 }); await o.x.act('income.trade', { trade: 'help' }); await o.x.act('income.rate', { year: '2026', rate: 641 }); }); assert.deepEqual(rated[0].slice(-2), [['낼 세금(장부로 계산한 예상 금액)', '1645270'], ['낼 세금(단순경비율로 계산한 예상 금액)', '534420']]); assert.equal(has(rated[0], '단순경비율 64.1%로 본 소득금액'), '12924000'); assert.equal(has(rated.at(-1), '만든화재보험'), undefined, '비용을 여쭐 까닭이 없는 방법이면 물음도 적지 않는다');
  assert.match(part.say.pack({}, r).note, /파일 2개를 만들고 그 폴더를 열었습니다/); assert.match(part.say.pack({}, { n: 2, opened: false }).note, /「내보내기」 폴더에 두었습니다/); assert.equal((await o.x.act('income.pack', { year: '2020' })).ok, false);
});
test('한 해 세금 달력에 줄 것: 해마다의 세금과 11월의 중간예납이 신고하신 금액을 따라간다', async t => {
  const o = await open(t); let d = await o.seat(); assert.deepEqual([d.years, d.mids], [{ 2026: { due: 1495700, local: 149570, all: 1181000, mid: 0, careful: false, filed: false } }, {}], '카메라를 한 번에 넣으실 수도 있어, 다음 중간예납의 기준은 적은 쪽이다');
  await o.move(new Date(2027, 4, 20, 10)); await o.x.act('income.filed', { year: '2026', a: 1400000, b: 140000 }); d = await o.seat(); assert.deepEqual([d.years, d.mids], [{ 2026: { due: 1400000, local: 140000, all: 1400000, mid: 0, careful: false, filed: true } }, { 2027: { g: 700000, date: '2027-11-30', sure: true, paid: 0, done: false } }]);
  // 돌려받으셨으면 앞에 빼기를 붙여 적으신다. 그해의 중간예납 1,600,000에서 500,000을 돌려받으셨으면 실제로 내신 1,100,000의 절반이 다음 중간예납이다
  await o.x.act('income.unfile', { year: '2026' }); await o.x.act('income.paid', { year: '2026', g: 1600000 }); const v = part.forms.filed.take({ a: '-500,000', b: '−50000원' }, await o.x.tax.snapshot(), '2026'); assert.deepEqual(v, { do: 'filed', year: '2026', a: -500000, b: -50000 }); await o.x.act('income.filed', { year: '2026', a: v.a, b: v.b }); d = await o.seat();
  assert.deepEqual([d.years[2026].due, d.years[2026].all, d.mids[2027].g, d.mids[2026]], [-500000, 1100000, 550000, { g: null, date: '2026-11-30', sure: false, paid: 1600000, done: true }]); assert.match(sweep(await o.x.tax.snapshot()).all, /소득세 500,000원, 지방소득세 50,000원을 돌려받습니다/); assert.equal(part.forms.filed.take({ a: '--5', b: '0' }, {}, '2026').fail, '금액은 숫자로만 적어 주세요.');
});
test('11월: 먼저 낼 중간예납은 5월에 낼 세금에서 미리 빼고, 기한이 지나도록 낸 것이 보이지 않으면 빼지 않는다', async t => {
  const all = Array.from({ length: 12 }, (_, i) => i + 1), o = await open(t, { at: new Date(2026, 10, 20, 10), data: async x => { await fill(x, 2025, all); await fill(x, 2026, all.slice(0, 10)); } }); let d = await o.seat();
  // 지난해의 카메라를 나눠 넣으셨으면 결정세액이 1,495,700원, 한 번에 넣으셨으면 1,181,000원이다. 아직 모르니 적은 쪽의 절반인 590,000원을 11월에 낼 것으로 센다
  assert.deepEqual([d.n, d.a, d.calc.coming, d.calc.paid], [1055270, 905700, 590000, 0]); assert.deepEqual(d.years[2026], { due: 905700, local: 149570, all: 1039070, mid: 590000, careful: false, filed: false }); assert.deepEqual(d.mids[2026], { g: 590000, date: '2026-11-30', sure: false, paid: 0, done: false });
  const v = sweep(await o.x.tax.snapshot()); assert.match(v.all, /11월에 먼저 내실 중간예납 590,000원은 미리 뺐습니다/); assert.match(v.all, /11월에 먼저 낼 중간예납/); assert.equal(o.row('pre').title, '종합소득세 중간예납 약 59만 원 내기'); assert.match(JSON.stringify(o.row('pre').detail.blocks), /장부로 계산한 예상 금액입니다\. 고지서의 금액과 다르면/);
  await o.move(new Date(2026, 11, 19, 15)); d = await o.seat(); assert.deepEqual([d.n, d.calc.coming], [1645270, 0]); await fill(o.x, 2026, [11], { camera: false, more: [['2026-11-27 09:00', '국세', 747000, 0, 1000000]] }); d = await o.seat(); assert.deepEqual([d.n, d.calc.paid, d.foundPrepay, d.asks.filter(q => q.kind === 'pre').map(q => [q.g, q.v, q.auto])], [898270, 747000, 747000, [[747000, 'pre', true]]], '나눠 넣으셨을 때의 예상과 맞는 국세도 넣고, 그렇게 넣었다고 물음에 남긴다');
});
test('고지서의 금액을 모르는 채 「냈어요」를 누르시면 예상 금액이라고 말하고, 통장에서 찾은 금액이나 적어 주신 금액이 오면 그것으로 센다', async t => {
  const all = Array.from({ length: 12 }, (_, i) => i + 1), o = await open(t, { at: new Date(2026, 10, 20, 10), data: async x => { await fill(x, 2025, all); await fill(x, 2026, all.slice(0, 10)); } }), paid = async () => { const d = await o.seat(); return [d.calc.paid, d.calc.midGuess, d.mids[2026].paid, !!d.mids[2026].guess]; }, field = async () => { const { value, hint } = part.forms.paid.form(await o.x.tax.snapshot()).fields[0]; return [value, hint]; };
  assert.deepEqual(await field(), ['', '예상 금액 590,000'], '예상 금액을 내신 금액처럼 채워 두지 않는다'); assert.match((await o.run(o.row('pre'), 'paid')).say, /^중간예납을 냈다고 적었습니다\. 금액은 예상인 590,000원으로 두었으니, 고지서와 다르면/); assert.equal(o.row('pre'), undefined);
  assert.deepEqual([await paid(), await field()], [[590000, 590000, 590000, true], ['', '예상 금액 590,000']]); assert.match(sweep(await o.x.tax.snapshot()).all, /11월에 내신 중간예납은 예상 금액 590,000원으로 뺐습니다\. 고지서의 금액을 적어 주시면/);
  // 다른 소득을 적으셔도 냈다고 하신 것은 남고, 지난해의 장비를 나눠 넣었다고 하시면 고지서의 예상도 747,000원이 된다
  const more = part.forms.more.take({ job: '0', held: '', prepay: '', loss: '', past: '50000000' }, await o.x.tax.snapshot()); assert.equal(more.prepay, undefined); await o.x.act('income.more', { year: '2026', held: 0, loss: 0, stock: 0 }); assert.deepEqual(await paid(), [590000, 590000, 590000, true]);
  const old = (await o.seat()).asks.find(q => q.old), r = await o.x.act('income.pick', { year: '2026', id: old.id, v: 'spread' }); assert.deepEqual(await paid(), [747000, 747000, 747000, true]); await o.x.act('undo', { token: r.undo });
  // 통장의 국세가 예상과 다르면 여쭙고, 종합소득세라고 하시면 그 금액으로 바꾼다. 적어 주신 금액은 무엇보다 먼저다
  await o.move(new Date(2026, 11, 19, 15)); await fill(o.x, 2026, [11], { camera: false, more: [['2026-11-27 09:00', '국세', 850000, 0, 1000000]] }); const q = (await o.seat()).asks.find(q => q.kind === 'pre'); assert.deepEqual([q.g, q.v, await paid()], [850000, '', [590000, 590000, 590000, true]]);
  await o.x.act('income.pick', { year: '2026', id: q.id, v: 'pre' }); assert.deepEqual(await paid(), [850000, 0, 850000, false]); await o.x.act('income.paid', { year: '2026', g: 860000 }); assert.deepEqual([await paid(), (await o.seat()).asks.some(q => q.kind === 'pre')], [[860000, 0, 860000, false], false]); assert.equal((await o.x.act('income.paid', { year: '2020' })).ok, false);
});
test('1월부터 지난해의 것을 보이는 판은 「지난해」와 「올해」라고 하지 않고 해를 숫자로 말한다', async t => {
  const all = Array.from({ length: 12 }, (_, i) => i + 1), o = await open(t, { at: new Date(2027, 1, 15, 10), data: async x => { await x.act('drop', { paths: [x.put('카메라.csv', F.csv(F.bizCards([['2025-05-20', '만든카메라', '101-02-03046', 3000000, 300000]])))] }); await fill(x, 2026, all, { camera: false, more: all.map(m => [`2026-${pad(m)}-26 09:00`, '월세 만든창고', 100000, 0, 1000000]) }); } });
  await o.x.act('income.rate', { year: '2026', rate: 641 }); let v = sweep(await o.x.tax.snapshot()).all; for (const re of [/2025년에 번 돈이 4,800만 원에 못 미치셨으면/, /2025년에 번 돈 적기/, /업종과 2025년에 번 돈을 알려 주시면/, /나눠 넣으셨으면 2026년 몫이 남아 있습니다/, /2025년까지 장부로 신고한 손해/]) assert.match(v, re); assert.doesNotMatch(v, /지난해|올해/);
  // 번 돈이 커서 그 비율을 쓰실 수 없게 되어도, 적어 두신 비율을 고치거나 지우실 자리는 남는다
  await o.x.act('income.trade', { trade: 'help' }); await o.x.act('income.more', { year: '2026', held: 0, loss: 0, stock: 0, past: 200000000 }); v = sweep(await o.x.tax.snapshot()).all; assert.match(v, /2025년에 번 돈으로 보면 복식부기로/); assert.match(v, /적어 두신 64\.1%는 지금은 쓰실 수 없는 비율입니다/); assert.doesNotMatch(v, /지난해|올해/);
});
test('지난해에 산 장비를 어느 쪽으로 답하셔도 올해 예상이 오르지 않고, 11월에 낸 국세는 계속 중간예납이다', async t => {
  const all = Array.from({ length: 12 }, (_, i) => i + 1), x = place(t, { at: new Date(2026, 10, 20, 10), parts: [core.part] }); await fill(x, 2025, all, { more: [['2025-08-20 10:00', '김아무개', 3000000, 0, 1000000]] }); await fill(x, 2026, all.slice(0, 10), { camera: false });
  const seat = async () => (await x.tax.snapshot()).parts.income, tries = async () => { const was = await seat(), q = was.asks.find(q => q.old), out = {}; assert.equal(q.v, ''); for (const v of ['once', 'spread']) { const r = await x.act('income.pick', { year: '2026', id: q.id, v }), d = await seat(); out[v] = [d.n - was.n, d.calc.coming || d.calc.paid]; assert.equal((await x.act('undo', { token: r.undo })).ok, true); } assert.equal(q.save, -out[q.good][0], '물음에 적은 금액만큼 준다'); return out; };
  // 나눠 넣으셨으면 11월에 157,000원을 더 내고, 올해 몫 946,198원이 비용이 되어 소득세 141,930원과 지방소득세 14,200원이 준다(190,100원에서 175,900원으로)
  assert.deepEqual(await tries(), { once: [0, 590000], spread: [-157000 - 141930 - 14200, 747000] });
  // 고지서가 747,000원으로 와서 내셨다. 어느 쪽으로 답하셔도 낸 돈은 낸 돈이다
  await fill(x, 2026, [11, 12], { camera: false, more: [['2026-11-27 09:00', '국세', 747000, 0, 1000000]] }); x.at = new Date(2027, 2, 10, 10); assert.equal((await seat()).calc.paid, 747000); assert.deepEqual(await tries(), { once: [0, 747000], spread: [-141930 - 14200, 747000] });
  // 지난해의 모르는 지출을 가게 지출이라고 답하시면 지난해의 세금이 줄지만, 이미 내신 국세가 모르는 돈으로 돌아가지는 않는다
  const row = (await x.tax.ledger({ year: '2025' })).rows.find(r => r.name === '김아무개'), was = await seat(); assert.equal((await x.act('pick', { group: row.group, ans: 'biz', id: row.id })).ok, true); const now = await seat(); assert.ok(now.years[2025].all < was.years[2025].all); assert.deepEqual([now.n, now.calc.paid], [was.n, 747000]);
});
test('종이 영수증으로 적은 장비에 하신 답은, 같은 결제의 카드 내역이 와서 거래의 열쇠가 바뀌어도 남는다', async t => {
  const slip = { key: 'receipt', lines: () => [{ id: 'cam', kind: 'biz', date: '2026-05-20', name: '만든카메라', no: '1010203046', g: 3300000, vat: 300000, deduct: 'yes', src: 'receipt' }] }, x = place(t, { at: DEC, parts: [slip, core.part] }); await fill(x, 2026, TEN, { camera: false });
  const seat = async () => (await x.tax.snapshot()).parts.income, gear = async () => (await seat()).asks.filter(q => q.kind === 'gear').map(q => [q.id, q.v]), [[id]] = await gear(); assert.equal((await x.act('income.pick', { year: '2026', id, v: 'once' })).ok, true); const was = (await seat()).n;
  await x.act('drop', { paths: [x.put('카드.csv', F.csv(F.bizCards([['2026-05-20', '만든카메라', '101-02-03046', 3000000, 300000]])))] }); const l = await gear(); assert.deepEqual([l.length, l[0][0] === id, l[0][1], (await seat()).n], [1, false, 'once', was]);
  assert.equal((await x.act('income.pick', { year: '2026', id: l[0][0], v: 'spread' })).ok, true); assert.deepEqual(await gear(), [[l[0][0], 'spread']], '새로 하신 답이 먼저다');
});
test('여쭐 것이 많으면 큰 것부터 열둘씩 보이고, 답하셔도 선 자리가 바뀌지 않으며, 넘겨서 모두 다시 고치실 수 있다', async t => {
  const o = await open(t, { data: x => fill(x, 2026, TEN, { more: [...'가나다라마바사아자차카타파하'].map((c, i) => [`2026-03-${pad(i + 1)} 09:00`, `만든${c}${c}화재보험`, 100000 + i * 10000, 0, 1000000]) }) }); let d = await o.seat(); assert.deepEqual([d.asks.length, d.asksOpen, d.asks.slice(0, 3).map(q => q.g)], [12, 16, [3000000, 900000, 230000]]);
  await o.page(); assert.match(JSON.stringify(o.scene().page.blocks), /16가지가 남았습니다/); await o.x.act('income.pick', { year: '2026', id: d.asks[0].id, v: 'once' }); d = await o.seat(); assert.deepEqual([d.asks.length, d.asksOpen, d.asks.map(q => q.v).join()], [12, 15, 'once' + ','.repeat(11)], '고르신 것도 그 자리에 있다');
  const said = () => o.scene().page.blocks.filter(b => b.t === 'alerts').flatMap(b => b.rows).find(r => /가지 가운데/.test(r.text)).text; await o.ctl.read(); o.draw(); assert.equal(said(), '16가지 가운데 1번째부터 12번째까지입니다.'); o.press('다음 것 보기'); await o.until(() => /13번째/.test(said())); assert.equal(said(), '16가지 가운데 13번째부터 16번째까지입니다.'); o.draw(); assert.equal(o.told(), '');
  d = await o.seat(); assert.deepEqual([d.asks.map(q => q.g), d.asksFrom], [[130000, 120000, 110000, 100000], 12]); for (const q of d.asks) assert.equal((await o.x.act('income.pick', { year: '2026', id: q.id, v: 'mine' })).ok, true); d = await o.seat(); assert.deepEqual([d.asksOpen, d.asksFrom, d.asks.every(q => q.v === 'mine')], [11, 12, true], '넘겨 보신 자리에 그대로 있다');
  await o.ctl.read(); o.draw(); o.press('처음부터 보기'); await o.until(() => /1번째부터/.test(said())); d = await o.seat(); assert.equal(d.asksFrom, 0); o.x.again(); assert.equal((await o.seat()).asksFrom, 0); assert.equal((await o.x.act('income.turn', { year: '2026', from: 401 })).ok, false);
});
test('세금계산서 없이 낸 월세: 건물주가 간이과세자인지 여쭙고, 모르는 동안은 가산세를 더한 금액이라고 말한다', async t => {
  const more = TEN.map(m => [`2026-${pad(m)}-26 09:00`, '월세 만든창고', 100000, 0, 1000000]), o = await open(t, { data: x => fill(x, 2026, TEN, { more }) }), row = () => o.scene().page.blocks.find(b => b.t === 'picks').rows.find(r => /만든창고/.test(r.title)); await o.page(); let d = await o.seat();
  // 1,000,000의 2%인 20,000과 지방소득세 2,000
  assert.deepEqual([d.bare.fine, d.rent, d.calc.fines], [20000, 0, [['증빙이 없는 지출의 가산세', 20000]]]); assert.deepEqual([row().title, row().gain], ['월세 만든창고 10건', '건물주가 간이과세자면 세금이 22,000원 줄어듭니다.']); assert.match(row().why, /건물주가 간이과세자면 가산세가 없습니다/); assert.match(JSON.stringify(o.scene().page.blocks), /지출 10건에 가산세 20,000원을 더했습니다/);
  const b = [...o.$$('.tb-p button')].filter(n => n.textContent === '간이과세자'); assert.equal(b.length, 1); b[0].click(); await o.until(() => o.told()); assert.equal(o.told(), '건물주를 간이과세자로 적었습니다. 낼 세금이 약 2만 원 줄었습니다.'); d = await o.seat(); assert.deepEqual([d.bare.fine, d.rent, row().why], [0, 10, '세금이 22,000원 줄었습니다.']);
  await o.x.act('income.pack', { year: '2026' }); const note = readSheets(readFileSync(o.x.shown.at(-1))).at(-1).map(c => c.filter(v => v !== '')); assert.ok(note.some(c => c[0].startsWith('건물주가 간이과세자인 월세 10건') && c.at(-1) === '1000000')); o.press('일반과세자'); await o.until(() => /일반과세자로 적었습니다/.test(o.told())); assert.match(row().why, /가산세를 더했습니다/);
  await o.x.act('income.pick', { year: '2026', id: d.asks.find(q => q.kind === 'lease').id, v: 'easy' }); await o.move(new Date(2027, 4, 20, 10)); assert.match(sweep(await o.x.tax.snapshot()).all, /간이과세자라고 하신 월세 10건은, 신고하실 때 「경비 등의 송금명세서」를/);
  // 지난해에 번 돈이 4,800만 원에 못 미친 가게에는 이 가산세가 없어 여쭙지 않는다
  await o.x.act('income.more', { year: '2026', held: 0, loss: 0, stock: 0, past: 20000000 }); d = await o.seat(); assert.deepEqual([d.asks.some(q => q.kind === 'lease'), d.bare.fine, d.rent], [false, 0, 0]);
});
test('지난해의 답, 지난해에 산 장비, 짐작으로 넣은 중간예납은 그렇다고 말하고 바꾸실 수 있게 한다', async t => {
  const all = Array.from({ length: 12 }, (_, i) => i + 1), o = await open(t, { at: new Date(2026, 11, 19, 15), data: async x => { await fill(x, 2025, all); await fill(x, 2026, all.slice(0, 11), { more: [['2026-11-27 09:00', '국세', 666000, 0, 1000000]] }); } }), rows = () => o.scene().page.blocks.find(b => b.t === 'picks').rows, find = re => rows().find(r => re.test(r.title));
  // 지난해의 화재보험 1,080,000을 가게 비용으로 고르면 지난해의 결정세액이 1,333,700으로 줄어, 11월에 낼 돈은 666,000이다
  const ins = (await o.seat()).asks.find(q => q.kind === 'ins'); assert.equal((await o.x.act('income.pick', { year: '2025', id: ins.id.replace('2026', '2025'), v: 'shop' })).ok, true); await o.page(); await o.ctl.read(); o.draw();
  assert.match(find(/화재보험/).why, /^지난해에는 「가게 보험」을 고르셨습니다\. 화재보험이나/); assert.equal(find(/화재보험/).done, false); sweep(await o.x.tax.snapshot());
  // 2025년 5월의 카메라 3,000,000은 그해에 902,000을 넣고 2,098,000이 남아, 올해의 몫은 45.1%인 946,198이다
  const old = find(/^2025년 5월 20일 만든카메라/); assert.deepEqual([old.text, old.done], ['3,000,000', false]); assert.match(old.why, /나눠 넣으셨으면 올해 몫이/); assert.equal((await o.seat()).asks.find(q => q.old).wear, 946198); const nov = find(/11월 27일 국세/); assert.deepEqual([nov.done, nov.why], [true, '지난해 세금으로 계산한 금액과 맞아 중간예납으로 넣었습니다.']);
  const was = (await o.seat()).n; o.press('나눠 넣었습니다'); await o.until(() => /다섯 해에 나눠 넣습니다/.test(o.told())); const now = (await o.seat()).n; assert.ok(now < was);
  o.press('다른 세금'); await o.until(() => /다른 세금으로 두었습니다/.test(o.told())); assert.deepEqual([(await o.seat()).calc.paid, find(/11월 27일 국세/).why], [0, '낼 돈에서 빼지 않았습니다.']); assert.equal((await o.seat()).foundPrepay, 0);
  // 산 해에 한 번에 넣으셨으면 지난해의 세금도 그만큼 줄어 11월에 낼 돈이 666,000에서 509,000이 된다
  assert.equal((await o.seat()).mids[2026].g, 666000); o.press('한 번에 넣었습니다'); await o.until(() => find(/^2025년/).why === '그해에 다 넣으셔서 올해 넣을 몫은 없습니다.'); assert.deepEqual([(await o.seat()).n, (await o.seat()).mids[2026].g], [was + 666000, 509000]);
});
test('기한에서 한 달이 지나도 신고하셨는지 모르면 가산세가 이어서 붙은 금액을 알려 드리고, 11월의 중간예납에는 가산세를 넣지 않는다', async t => {
  const o = await open(t); await o.x.act('income.relief', { year: '2026', pct: 50 }); await o.move(new Date(2027, 5, 30, 10)); const a = (await o.seat()).years[2026]; await fill(o.x, 2027, [1, 2, 3, 4, 5]); await o.move(new Date(2027, 6, 2, 10)); let d = await o.seat(), b = d.years[2026];
  // 감면을 뺀 결정세액 1,495,700에 30일이면 149,570 + 9,871, 32일이면 석 달 안이라 209,398 + 10,529
  assert.deepEqual([a.due, a.local, b.due, b.local], [1655140, 165510, 1715620, 171560]); assert.deepEqual([a.timely, b.timely], [{ due: 712850, local: 71280 }, { due: 712850, local: 71280 }], '5월에 내신 돈과 견줄, 제때 신고하셨을 때의 금액'); assert.deepEqual([d.year, d.open, a.all, b.all, d.mids[2027].g], ['2027', '2026', 555500, 555500, 0], '카메라를 한 번에 넣으셨을 때의 1,111,000원에서 감면 절반을 뺀 것');
  const p = await o.page(), last = p.blocks.filter(v => v.t === 'list').at(-1); assert.deepEqual([last.title, last.rows[0].name, last.rows[0].text], ['2026년 종합소득세', '신고하셨나요', '1,887,180원']); assert.match(last.rows[0].line, /오늘 신고하고 내실 때 가산세까지/); sweep(await o.x.tax.snapshot()); o.press('신고한 금액 적기'); await o.until(() => o.scene().form); o.draw(); assert.equal(o.$('.tb-d h2').textContent, '2026년 종합소득세 신고 금액 적기'); o.type('a', '712850'); o.type('b', '71280'); o.save(); await o.until(() => !o.scene().form); d = await o.seat(); assert.deepEqual([d.open, d.last.a, d.last.guess], ['', 712850, undefined]);
  // 적어 주신 금액은 「신고했어요」를 다시 누르셔도 예상으로 덮이지 않고, 소득세만 고치시면 지방소득세는 그대로다
  await o.x.act('income.filed', { year: '2026' }); assert.deepEqual(await o.seat().then(v => [v.last.a, v.last.b, v.last.guess]), [712850, 71280, undefined]); await o.x.act('income.filed', { year: '2026', a: 700000 }); assert.deepEqual(await o.seat().then(v => [v.last.a, v.last.b]), [700000, 71280]);
  // 신고하신 뒤에 그해 11월에 낸 돈을 적으시면 다음 중간예납의 기준도 따라간다: 300,000 + 700,000의 절반
  await o.x.act('income.paid', { year: '2026', g: 300000 }); d = await o.seat(); assert.deepEqual([d.years[2026].mid, d.years[2026].all, d.mids[2027].g, d.mids[2027].sure], [300000, 1000000, 500000, true]);
});
test('업종에 따라 달라지는 것: 혼자 하는 예술에는 11월의 중간예납이 없고, 부동산 임대에는 노란우산이 없고, 큰 감면에만 줄어든 직원 수를 여쭙는다', async t => {
  const all = Array.from({ length: 12 }, (_, i) => i + 1), o = await open(t, { at: new Date(2026, 10, 20, 10), data: async x => { await fill(x, 2025, all); await fill(x, 2026, all.slice(0, 10)); } }), s = () => o.x.tax.snapshot(); assert.ok(o.row('pre')); const was = await o.seat(); await o.x.act('income.trade', { trade: 'solo' }); await o.ctl.read(); let d = await o.seat();
  assert.deepEqual([o.row('pre'), d.pre, d.mids[2026], d.mids[2027].paid, d.years[2025].all, d.calc.coming, was.calc.coming], [undefined, null, { g: 0, date: '2026-11-30', sure: true, paid: 0, done: true, none: true }, 0, 0, 0, 590000]); assert.deepEqual(part.forms.more.form(await s(), {}).fields.map(k => k.key), ['job', 'held', 'loss']); assert.equal(part.forms.more.take({ job: '0' }, await s()).prepay, undefined); await o.x.act('income.filed', { year: '2025' }); { const v = sweep(await s()); assert.doesNotMatch(JSON.stringify([v.rows, v.pages]), /중간예납/); } { const y = await open(t, { at: new Date(2026, 10, 20, 10), data: x => fill(x, 2025, all) }); await y.x.act('income.trade', { trade: 'solo' }); await y.x.act('income.filed', { year: '2025' }); const v = sweep(await y.x.tax.snapshot()); assert.deepEqual([(await y.seat()).on, v.pages.length], [false, 1]); assert.doesNotMatch(JSON.stringify(v.pages), /중간예납/, '올해 거래가 아직 없어도 그렇다'); }
  await o.x.act('income.save', { year: '2026', yellow: 3000000, saving: 0, irp: 600000 }); const yes = (await o.seat()).cuts.find(([k]) => k === '노란우산'); await o.x.act('income.trade', { trade: 'rent' }); d = await o.seat(); assert.deepEqual([yes, d.cuts.some(([k]) => k === '노란우산'), d.calc.cap], [['노란우산', 3000000], false, 0]); const f = part.forms.save.form(await s()); assert.deepEqual([f.title, f.fields.map(k => k.key), f.tell({}), part.forms.save.take({ saving: '', irp: '700000' }, await s())], ['연금 적기', ['saving', 'irp'], '', { do: 'save', year: '2026', yellow: 3000000, saving: 0, irp: 700000 }]);
  assert.match(JSON.stringify(sweep(await s()).pages[0].view.blocks), /"name":"연금","line":"IRP","text":"600,000원"/); assert.equal(sweep(await s()).pages[0].view.blocks.find(b => b?.id === 'shop').fields.length, 2);
  await o.x.act('add', { io: 'in', date: '2026-10-20', name: '만든행사', g: 1100000000 }); await o.x.act('income.trade', { trade: 'help' }); await o.x.act('income.relief', { year: '2026', pct: 30 }); d = await o.seat(); assert.deepEqual([d.calc.spared, d.calc.tight, d.fewer], [100000000, true, 0]); assert.match(sweep(await s()).all, /한도가 한 사람에 500만 원씩 작아지니/);
  await o.page(); await o.ctl.read(); o.draw(); const n = o.$$('.tb-p [data-field]').find(v => v.dataset.field === 'tax:income:fewer'); n.value = '3'; n.dispatchEvent(new o.window.Event('input', { bubbles: true })); await o.until(() => o.sent.at(-1).do === 'income.fewer'); assert.deepEqual(o.sent.at(-1), { do: 'income.fewer', year: '2026', n: 3 }); await o.until(() => o.scene().page.blocks.some(b => b.t === 'table' && b.rows.some(r => r[1] === '-85,000,000원'))); assert.equal(part.fields.fewer('21', await s()), null);
});
test('최저한세와 직장의 감면: 더하거나 뺀 까닭을 말하고, 모자란 숫자는 적는 칸을 연다', async t => {
  const o = await open(t), s = () => o.x.tax.snapshot(); await o.x.act('income.people', { year: '2026', spouse: 0, kin: 8, kids: 0, old: 0, disabled: 0, born: 0, lone: '' }); await o.x.act('income.save', { year: '2026', yellow: 6000000, saving: 0, irp: 0 });
  // 노란우산을 빼기 전의 과세표준 6,838,000의 세금 410,280의 35%는 143,598이고, 빼고 나면 838,000의 6%인 50,280이라 93,318을 더한다
  let d = await o.seat(); assert.deepEqual([d.calc.gross, d.calc.lift, d.calc.decided, d.a], [50280, 93318, 73598, 73590]); const v = sweep(await s()); assert.match(v.all, /최저한세가 있어 93,318원을 더했습니다/); assert.match(v.all, /최저한세로 더한 세금\n93,318원/); assert.match(part.forms.save.form(await s()).lead, /건물이나 방을 빌려주고 버신 돈에는 노란우산 공제가 없습니다/);
  const y = await open(t); await y.x.act('income.relief', { year: '2026', pct: 50 }); assert.deepEqual(part.forms.more.form(await y.x.tax.snapshot(), { job: '1' }).fields.slice(0, 3).map(k => k.key), ['job', 'salary', 'earned']); await y.x.act('income.more', { year: '2026', salary: 30000000, held: 0, loss: 0, stock: 0 }); d = await y.seat(); assert.deepEqual([d.calc.lost, d.calc.spared], [true, 0]); const again = await y.x.act('income.relief', { year: '2026', pct: 30 }); assert.equal(part.say.relief({ pct: 30 }, again), '세액감면 30%를 적었습니다. 직장의 근로소득금액을 적어 주시면 그때 계산에 넣습니다.'); await y.x.act('undo', { token: again.undo });
  await y.ctl.read(); await y.page(); assert.match(JSON.stringify(y.scene().page.blocks), /근로소득금액을 알아야 세액감면을 나눠 계산합니다/); y.press('근로소득금액 적기'); await y.until(() => y.scene().form); y.draw(); assert.equal(y.$('.tb-d [data-k="salary"]').value, '30,000,000'); y.type('earned', '40,000,000'); y.save(); await y.until(() => !y.scene().form && y.told());
  // 6,321,120원 가운데 22,498,000 ÷ 62,498,000의 몫은 2,275,473원이고, 그 절반을 덜어 준다
  d = await y.seat(); assert.deepEqual([d.calc.all, d.calc.gross, d.calc.spared, d.calc.lost], [50338000, 3081120, 1137736, false]); assert.match(sweep(await y.x.tax.snapshot()).all, /직장의 과세표준을 더하면\n50,338,000원[^]*가게 때문에 늘어난 산출세액\n3,081,120원[^]*세액감면 50%\n-1,137,736원/);
});
test('세무사님의 확인서가 드는 가게인지는 늘려 본 금액이 아니라 지금까지 번 돈으로 정하고, 전문 자격의 일은 늘 복식부기라고 말한다', async t => {
  const bill = (m, g) => [`2026-${pad(m)}-10`, `2026${pad(m)}10-1000000${m % 10}-000000${pad(m)}`, '994-81-30625', '만든상사', g, g / 10, '촬영'], put = (x, name, rows) => x.act('drop', { paths: [x.put(name, F.csv(F.invoices('io', rows)))] }), o = await open(t, { data: x => put(x, '큰매출.csv', TEN.map(m => bill(m, 45000000))) }); await o.x.act('income.trade', { trade: 'help' });
  let d = await o.seat(); assert.deepEqual([d.so.income, d.sums.income, d.check, d.due], [450000000, 540000000, false, '2027-05-31']); await put(o.x, '더.csv', [bill(12, 50000000)]); d = await o.seat(); assert.deepEqual([d.so.income, d.check, d.due, d.years[2026].careful], [500000000, true, '2027-06-30', true]); assert.match(sweep(await o.x.tax.snapshot()).all, /내년 6월에 낼[^]*세무사님의 확인서를 함께/);
  await o.x.act('income.trade', { trade: 'pro' }); assert.match(sweep(await o.x.tax.snapshot()).all, /전문 자격으로 하시는 일은 번 돈과 관계없이 복식부기로/);
  // 복식부기 가게가 늦게 신고하면 낼 세금이 없어도 수입의 0.07%가 붙는다. 다른 셈처럼 빈 두 달까지 늘린 36,000,000의 25,200이고 한 달 안이라 절반이다
  const y = await open(t, { data: x => fill(x, 2026, TEN, { more: TEN.map(m => [`2026-${pad(m)}-26 09:00`, '월세 만든창고', 2500000, 0, 1000000]) }) }); await y.x.act('income.trade', { trade: 'pro' }); await y.move(new Date(2027, 5, 15, 10)); d = await y.seat(); assert.deepEqual([d.stage, d.calc.decided, d.calc.fines], ['late', 0, [['증빙이 없는 지출의 가산세', 500000], ['늦게 신고하는 가산세', 12600]]]);
});
test('팔고 남은 상품: 지난해 말에 남은 것이 올해의 연초 상품이 되고, 적으시면 적으신 금액이 먼저다', async t => {
  const o = await open(t, { data: async x => { await fill(x); await x.act('drop', { paths: [x.put('도매.csv', F.csv(F.bizCards([['2025-03-03', '만든도매', '101-02-03045', 1500000, 150000], ['2026-03-03', '만든도매', '101-02-03045', 1000000, 100000]])))] }); } });
  for (const year of ['2025', '2026']) for (const r of (await o.x.tax.ledger({ year })).rows.filter(v => v.name === '만든도매')) assert.equal((await o.x.act('cat', { id: r.id, cat: '재료와 상품' })).ok, true);
  const more = (year, v) => o.x.act('income.more', { year, held: 0, loss: 0, stock: 0, ...v }), cost = async () => { const d = await o.seat(); return [d.goods, d.opening, d.so.cost]; }, was = (await cost())[2]; assert.deepEqual((await cost()).slice(0, 2), [1000000, 0]);
  // 지난해에 산 것은 1,500,000원뿐이라 2,000,000원이 남았다고 적으셔도 1,500,000원만 잇는다
  await more('2025', { stock: 2000000 }); assert.deepEqual(await cost(), [1000000, 1500000, was + 1500000]); const { fields } = part.forms.more.form(await o.x.tax.snapshot(), {}); assert.equal(fields.find(f => f.key === 'opening').value, '1,500,000'); await more('2026', { opening: 300000, stock: 400000 }); assert.deepEqual(await cost(), [1000000, 300000, was - 100000]);
});
test('2027년에 번 돈: 떼인 세금의 비율과 부양가족의 조건이 바뀐 대로 말한다', async t => {
  const o = await open(t, { at: new Date(2027, 11, 19, 15), data: x => fill(x, 2027) }), s = await o.x.tax.snapshot(); assert.match(sweep(s).all, /거래처가 떼고 보낸 2\.2%나 3\.3% 세금/); const f = part.forms.people.form(s, { kin: '1' }); assert.match(f.lead, /300만 원 이하인 분만[^]*750만 원까지/); assert.deepEqual(f.fields.map(v => v.key), ['spouse', 'kin', 'kids', 'old', 'disabled', 'lone']); assert.equal(part.forms.people.take({ kin: '1', born: '1' }, s).born, 0);
  // 2027년부터 청년의 IRP는 소득과 관계없이 15%인데 나이를 정할 시행령이 없다. 12%로 세신 분께만 그렇게 셌다고 말한다
  const young = /15%를 빼 주는데[^"]*시행령이 아직 나오지 않아 12%로 계산했습니다/, all = async () => sweep(await o.x.tax.snapshot()).all, irp = () => o.x.act('income.save', { year: '2027', yellow: 0, saving: 0, irp: 9000000 });
  await irp(); assert.deepEqual((await o.seat()).credits[0], ['연금저축과 IRP', 1350000]); assert.doesNotMatch(await all(), young, '번 돈이 적으면 이미 15%다'); await o.x.act('add', { io: 'in', date: '2027-12-10', name: '만든행사', g: 44000000 }); assert.deepEqual((await o.seat()).credits[0], ['연금저축과 IRP', 1080000]); assert.match(await all(), young);
  await o.x.act('income.more', { year: '2027', salary: 20000000, held: 0, loss: 0, stock: 0 }); assert.doesNotMatch(await all(), young, '직장에서 받으셨으면 여기서 세지 않는다');
});
test('내 가게의 가게 돈: 내년 5월에 낼 세금을 한 줄로 말하고, 누르시면 그 판을 연다. 석 달이 안 되면 말하지 않는다', async t => {
  const o = await open(t), rows = () => o.ctl.shopSections().find(s => s.key === 'money').rows, r = rows().at(-1); assert.deepEqual(r, { k: 'income', label: '내년 5월에 낼 종합소득세', text: '1,645,270원 (예상)', dim: false, go: { label: '보기', arg: 'tax:page:income', name: '내년 5월에 낼 종합소득세 보기' } });
  assert.equal(o.ctl.shopAct('tax:page:income'), true); await o.until(() => o.scene().page, '판이 선다'); assert.match(o.scene().page.head, /종합소득세/);
  const few = await open(t, { data: x => fill(x, 2026, [10, 11], { camera: false }) }); assert.equal(few.ctl.shopSections().find(s => s.key === 'money').rows.some(v => v.k === 'income'), false);
});
test('법인과 거래가 없는 가게에는 서지 않고, 직원과 계정이 바뀌어도 섞이지 않는다', async t => {
  const o = await open(t, { data: async () => {} }); assert.equal((await o.x.tax.snapshot()).parts.income, undefined); assert.deepEqual(sweep(await o.x.tax.snapshot()).pages, []);
  const x = place(t, { parts: [core.part] }), io = [['2026-05-10', '20260510-10000001-00000001', '994-81-30625', '만든상사', 3000000, 300000, '촬영']]; await x.act('drop', { paths: [x.put('법인.csv', F.csv(F.invoices('io', io, { me: '123-81-67890' })))] }); const s = await x.tax.snapshot(); assert.equal(s.kind.corp, true); assert.equal(s.parts.income, undefined, '법인은 종합소득세를 내지 않는다');
  const y = await open(t); await y.x.act('income.people', { year: '2026', spouse: 1, kin: 0, kids: 0, old: 0, disabled: 0, born: 0, lone: '' }); y.x.user = 'member-b'; y.x.generation++; y.x.tax.accountChanged(); assert.equal((await y.x.tax.snapshot()).parts.income, undefined); assert.equal(X.OFFS.length, part && [0, 10, 20, 25, 30, 50, 60, 70, 75, 100].length);
});
test('고르는 비율과 업종은 본체의 것과 같다', async t => {
  const o = await open(t), fields = createFront([part]).pages(await o.x.tax.snapshot(), { fields: {}, mem: {}, given: {}, failed: {} })[0].view.blocks.find(b => b?.id === 'shop').fields; assert.deepEqual(fields[1].options.map(v => Number(v.value)), [...X.OFFS]); assert.deepEqual(fields[0].options.slice(1).map(v => [v.value, v.label]), Object.entries(X.TRADES).map(([k, v]) => [k, v.name]));
});
