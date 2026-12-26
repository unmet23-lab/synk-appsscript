// 장부에 붙는 갈래의 접점, 화면 쪽(renderer/solio-tax-part.mjs): 오늘의 줄, 장부의 판과 적는 칸, 거래에 서는 말, 놓은 파일. 본보기 갈래(helpers/solio-tax-demo)를 본체와 함께 띄워 누른다. 자료는 모두 지어낸 값이다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createTodayListView } from '../renderer/solio-today-list-view.mjs';
import { buildTodayList, validateItem } from '../renderer/solio-today-list.mjs';
import { createTaxBookView } from '../renderer/solio-tax-book-view.mjs';
import { createTaxCtl } from '../renderer/solio-tax-ctl.mjs';
import { PARTS, createFront, named, validatePage } from '../renderer/solio-tax-part.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { buildShop } from '../renderer/solio-shop-view.mjs';
import { snap } from './helpers/solio-tax-snap.mjs';
import { demoPart as face } from './helpers/solio-tax-demo.mjs';
const require = createRequire(import.meta.url);
const core = require('../src/solio-tax-part.cjs'), F = require('./helpers/solio-tax-files.cjs'), { place } = require('./helpers/solio-tax-place.cjs'), { demoPart } = require('./helpers/solio-tax-demo.cjs');

const PRESS = 'button, a[href], [role="button"]';
const labelOf = n => (n.getAttribute('aria-label') || n.textContent || '').replace(/\s+/g, ' ').trim();
/* 본체와 조정기, 장부의 화면을 함께 띄운다. 화면은 조정기가 그리라고 할 때마다 다시 그린다 */
async function open(t, { width = 1440 } = {}) {
  const demo = demoPart(), part = face(), x = place(t, { parts: [demo] }), { window, document } = createMiniWindow({ width, height: 940 }), host = document.createElement('section'), sent = [], copied = [];
  document.body.append(host); if (width < 1000) window.innerWidth = width;
  let acct = 'member-a', view = null, ctl = null;
  const draw = () => { const s = ctl?.bookScene(); if (view && s) view.render(s); };
  ctl = createTaxCtl({ account: () => acct, now: () => 1e12, render: () => draw(), copy: s => copied.push(s), openBook: () => true, setTimer: () => 0, clearTimer() {}, parts: [part],
    api: { snapshot: () => x.tax.snapshot(), ledger: v => x.tax.ledger(v), act: v => { sent.push(v); return x.tax.act(v); }, drop: files => x.tax.act({ do: 'drop', paths: files.map(f => f.path) }), onChanged: () => () => {} } });
  t.after(() => ctl.dispose()); view = createTaxBookView(host, m => ctl.book(m), document, { reduced: () => true }); ctl.start();
  const until = async (fn, what = '') => { for (let i = 0; i < 800; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 4)); } assert.fail('기다려도 되지 않았다: ' + (what || fn)); };
  const o = { x, demo, part, ctl, view, window, document, host, sent, copied, draw, until, $: q => host.querySelector(q), $$: q => [...host.querySelectorAll(q)], scene: () => ctl.bookScene(), move: a => { acct = a; x.user = a; x.generation++; x.tax.accountChanged(); },
    press: (label, q = PRESS) => { const l = [...host.querySelectorAll(q)].filter(n => labelOf(n) === label && !n.disabled); assert.equal(l.length, 1, `「${label}」 단추는 하나다`); l[0].click(); },
    // 시험용 화면은 단추를 눌러도 폼을 보내지 않는다. 브라우저가 하는 대로 보내는 단추가 있는지 보고 보낸다
    save: label => { const b = o.$('.tb-form button[type="submit"]'); assert.equal(b?.textContent, label); o.$('.tb-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); },
    add: async (more = {}) => { const r = await ctl.act({ do: 'demo.add', way: 'buy', name: '조명', g: 52000, date: '2026-12-01', ...more }); assert.equal(r.ok, true, r.note); draw(); return r; },
    row: () => ctl.todayRows().find(r => r.id.startsWith('ops:tax-demo-')) };
  await until(() => ctl.bookScene()?.state === 'ready' && ctl.bookScene().rows, '장부가 선다'); draw();
  return o;
}
const listOf = (plan, ui) => buildTodayList({ check: null, queue: null, ops: null, collect: null, setup: null, plan, now: Date.parse('2026-12-19T10:00:00+09:00'), ui });

test('갈래의 줄은 오늘 목록의 계약을 지키고, 그린 단추가 장면의 단추와 꼭 같다', async t => {
  const o = await open(t); assert.equal(o.row(), undefined, '줄 것이 없으면 서지 않는다'); await o.add(); await o.add({ name: '촬영용 큰 테이블', g: 1200000 });
  const r = o.row(); assert.equal(r.id, 'ops:tax-demo-list'); assert.deepEqual(validateItem(r), []);
  const { document } = createMiniWindow({ width: 1440, height: 940 }), host = document.createElement('section'); document.body.append(host);
  const view = createTodayListView(host, () => {}, document, { reduced: () => true }), scene = listOf([r], { sel: r.id }); view.render(scene);
  const drawn = [...host.querySelectorAll('.d-wrap button')].map(n => `${n.getAttribute('data-c')}|${n.textContent.trim()}`).sort(), want = scene.controls.filter(c => c.id.startsWith('act:')).map(c => `${c.id}|${c.label}`).sort(); assert.equal(drawn.join('\n'), want.join('\n'));
  const li = [...host.querySelectorAll('.w-list li')]; assert.equal(li.length, 2); assert.equal(li[0].textContent, '12월 1일조명맨 처음 적으신 것입니다.52,000원지우기'); assert.deepEqual(li.map(n => n.className), ['', 'hot']); assert.equal(li[1].querySelector('.go').getAttribute('aria-label'), '촬영용 큰 테이블'); assert.doesNotMatch(host.textContent, /undefined|NaN|\[object/);
  // 지난해의 날짜는 좁은 창에서 해와 날이 두 줄로 서게 해를 따로 감싼다. 글은 그대로다
  assert.equal(host.querySelector('.w-list .yr'), null); const old = { ...r, detail: { ...r.detail, blocks: r.detail.blocks.map(b => (b?.t === 'list' ? { ...b, rows: b.rows.map((x, i) => (i ? x : { ...x, k: '2025년 12월 1일' })) } : b)) } }; view.render(listOf([old], { sel: r.id })); assert.deepEqual([...host.querySelectorAll('.w-list .k')].map(n => [n.textContent, n.querySelector('.yr')?.textContent || ''])[0], ['2025년 12월 1일', '2025년 ']);
});
test('줄의 단추는 갈래의 이름을 붙여 부탁하고, 갈래의 말과 되돌리기를 돌려준다', async t => {
  const o = await open(t), added = await o.add(); assert.deepEqual([added.say, added.row, added.undo?.do], ['「조명」을 적었습니다.', 'ops:tax-demo-list', 'undo']);
  const act = id => o.row().detail.acts.find(a => a.id === id).run.tax, r = await o.ctl.act(act('cut0')); assert.deepEqual(o.sent.at(-1), { do: 'demo.cut', way: 'buy', id: 'n1' }, 'tell은 본체로 가지 않는다'); assert.deepEqual([r.say, r.pass], ['「조명」 기록을 지웠습니다.', true]);
  await o.ctl.act(r.undo); assert.ok(o.row(), '되돌리면 다시 선다'); assert.deepEqual(await o.ctl.act(act('copy')), { ok: true, copied: true }); assert.deepEqual(o.copied, ['조명']);
  const all = await o.ctl.act({ ui: 'demo.all' }); assert.deepEqual([all.say, all.row, !!all.undo], ['둘을 적었습니다.', 'ops:tax-demo-list', true]); assert.equal((await o.ctl.act({ ui: 'demo.oops' })).ok, false); assert.equal((await o.ctl.act({ ui: 'demo.nope' })).ok, false); assert.equal((await o.ctl.act({ do: 'none.add' })).ok, false);
  assert.deepEqual([named('demo', { do: 'add' }).do, named('demo', { do: 'hometax' }).do, named('demo', { do: 'wage.x' }).do, named('demo', { ui: 'book', page: true }).page, named('demo', { ui: 'book', form: 'add' }).form, named('demo', null)], ['demo.add', 'hometax', 'wage.x', 'demo', 'demo.add', null]);
});
test('장부의 판: 볼 것에 서고, 누르면 거래 표의 자리에 오늘 목록과 같은 조각으로 선다', async t => {
  const o = await open(t); assert.equal(o.$('.tb').dataset.parts, '', '줄 것이 없는 갈래는 볼 것에도 서지 않는다'); assert.deepEqual(o.$$('.tb-m button').map(labelOf).slice(-2), ['적기', '간편장부로 내보내기']);
  await o.add(); await o.add({ name: '테이블' }); assert.equal(o.$('.tb').dataset.parts, '1'); assert.deepEqual(o.$$('.tb-v button').map(n => [n.textContent, n.getAttribute('aria-pressed')]), [['거래', 'true'], ['비품', 'false']]); assert.equal(o.$('.tb-p').hidden, true);
  o.press('비품'); assert.deepEqual([o.$('.tb-p').hidden, o.$('.tb-l').hidden, o.$('.tb-top').hidden, o.$('.tb-d').hidden], [false, true, true, true]); assert.equal(o.$('.tb-m .lane'), null, '판을 보는 동안에는 달을 세우지 않는다');
  const s = o.scene().page, view = o.part.page({ ...snap(), parts: { demo: { buy: [{ id: 'n1', name: '조명', g: 1, date: '2026-12-01' }], slip: [], sum: 1, rate: 0 } } }, { fields: {}, mem: {} }, createFront([o.part]).toolsOf('demo')); assert.deepEqual(validatePage(view), []);
  const drawn = o.$$('.tb-p button').map(n => `${JSON.parse(n.dataset.b).id}|${labelOf(n)}`).sort(); assert.equal(drawn.join('\n'), s.acts.map(a => `${a.id}|${a.label}`).sort().join('\n')); assert.equal(o.$('.tb-p .d-h').textContent, '올해 산 비품 104,000원'); assert.doesNotMatch(o.host.textContent, /undefined|NaN|\[object/);
  o.press('거래'); assert.deepEqual([o.$('.tb-p').hidden, o.$('.tb-l').hidden, o.$('.tb-top').hidden, o.$('.tb-p').childElementCount], [true, false, false, 0]);
});
test('좁은 창에서 볼 것이 다 들어가지 않으면 고르신 것이 보이게 밀고, 마우스의 휠로도 민다', async t => {
  const o = await open(t, { width: 390 }), strip = n => n.classList?.contains('tb-v'); let base = Object.getPrototypeOf(o.host); while (!Object.hasOwn(base, 'clientWidth')) base = Object.getPrototypeOf(base);
  // 시험의 창은 너비를 재지 않는다. 볼 것 하나가 240이고 줄은 390이라고 둔다
  const was = Object.getOwnPropertyDescriptors(base); t.after(() => Object.defineProperties(base, { clientWidth: was.clientWidth, scrollWidth: was.scrollWidth, getBoundingClientRect: was.getBoundingClientRect }));
  Object.defineProperties(base, { clientWidth: { configurable: true, get() { return strip(this) ? 390 : 0; } }, scrollWidth: { configurable: true, get() { return strip(this) ? this.children.length * 240 : 0; } },
    getBoundingClientRect: { configurable: true, writable: true, value() { const p = this.parentNode, i = p && strip(p) ? [...p.children].indexOf(this) : -1; return i < 0 ? { left: 0, width: 390 } : { left: i * 240 - p.scrollLeft, width: 240 }; } } });
  await o.add(); const at = () => o.$('.tb-v').scrollLeft; assert.equal(at(), 0, '맨 앞의 것은 처음부터 보인다');
  o.press('비품'); assert.equal(at(), 480 + 40 - 390, '고르신 것이 다 보이고 그 옆이 조금 더 보인다');
  const roll = more => { const e = new o.window.Event('wheel', { bubbles: true, cancelable: true }); Object.assign(e, { deltaX: 0, deltaY: 0, ctrlKey: false, ...more }); o.$('.tb-v button').dispatchEvent(e); return [at(), e.defaultPrevented]; };
  assert.deepEqual([roll({ deltaY: -30 }), roll({ deltaX: 9, deltaY: 3 }), roll({ deltaY: 30, ctrlKey: true })], [[100, true], [100, false], [100, false]]); o.press('거래'); assert.equal(at(), 0);
});
test('판의 단추는 하는 동안 다시 받지 않고, 된 일은 알림과 되돌리기로, 안 된 일은 그 단추 아래에 말한다', async t => {
  const o = await open(t); await o.add(); o.press('비품'); const cut = o.$$('.tb-p button').find(n => labelOf(n) === '지우기'), n = o.sent.length; cut.click(); assert.ok(o.$$('.tb-p button').find(b => labelOf(b) === '지우기').disabled); o.ctl.book({ act: 'run', id: JSON.parse(cut.dataset.b).id });
  await o.until(() => o.scene().toast?.text); assert.equal(o.sent.length, n + 1); assert.deepEqual(o.scene().toast, { text: '「조명」 기록을 지웠습니다.', undo: true }); assert.equal(o.scene().page, null, '비면 거래로 돌아간다'); assert.equal(o.$('.tb-l').hidden, false);
  o.press('되돌리기'); await o.until(() => o.scene().page); o.draw(); o.press('안 되는 일'); await o.until(() => o.scene().page?.fail); const note = o.$('.tb-p .d-note'); assert.equal(note.getAttribute('role'), 'alert'); assert.match(note.textContent, /다시 눌러/); assert.ok(o.ctl.faults().has('demo.ui.oops'));
  o.press('이름 복사'); await o.until(() => /복사했습니다/.test(o.scene().toast?.text)); assert.deepEqual(o.copied, ['조명']); assert.equal(o.ctl.book({ act: 'run', id: 'page:demo:none' }), false, '장면에 없는 단추는 받지 않는다');
});
test('판의 칸: 적으신 글과 초점은 다시 그려도 그 자리고, 바로 보내는 칸은 본체에 적히며, 사진이 바뀌면 칸도 새것이다', async t => {
  const o = await open(t); await o.add(); await o.add({ name: '테이블' }); o.press('비품'); const see = i => o.$$('.tb-p button').filter(n => labelOf(n) === '사진 보기')[i].click(), box = k => o.$$('.tb-p [data-field]').find(n => n.dataset.field === k), type = (n, v) => { n.value = v; n.dispatchEvent(new o.window.Event('input', { bubbles: true })); };
  see(0); await o.until(() => box('tax:demo:memo:n1')); assert.equal(o.$('.w-photo img').getAttribute('alt'), '조명 사진'); assert.deepEqual(o.$$('.tb-p .w-list li').map(n => n.className), ['done', '']); const a = box('tax:demo:memo:n1'); a.focus(); type(a, '창고 왼쪽'); o.draw(); assert.ok(box('tax:demo:memo:n1') === a, '같은 칸이다'); assert.ok(o.document.activeElement === a); assert.equal(a.value, '창고 왼쪽');
  see(1); await o.until(() => box('tax:demo:memo:n2')); assert.equal(box('tax:demo:memo:n1'), undefined); assert.equal(box('tax:demo:memo:n2').value, ''); see(0); await o.until(() => box('tax:demo:memo:n1')); assert.equal(box('tax:demo:memo:n1').value, '창고 왼쪽', '적으신 글은 남는다');
  type(box('tax:demo:rate'), '5'); await o.until(() => o.ctl.bookScene().page && !Object.hasOwn(o.sent.at(-1), 'x') && o.sent.at(-1).do === 'demo.rate'); assert.deepEqual(o.sent.at(-1), { do: 'demo.rate', n: 5 }); await o.until(() => box('tax:demo:rate').value === '5'); const n = o.sent.length; type(box('tax:demo:rate'), '다섯'); assert.equal(o.sent.length, n, '알아듣지 못한 값은 보내지 않는다'); assert.equal(box('tax:demo:rate').value, '다섯');
});
test('적기가 셋부터는 하나로 묶이고, 고르는 칸을 바꾸면 적던 글을 지키며 칸을 다시 짓는다', async t => {
  const o = await open(t), k = key => o.$(`.tb-d [data-k="${key}"]`), type = (n, v, ev = 'input') => { n.value = v; n.dispatchEvent(new o.window.Event(ev, { bubbles: true })); }; assert.equal(o.$('.tb-menu').hidden, true);
  o.press('적기'); assert.equal(o.$('.tb-m .tools').getAttribute('aria-expanded'), 'true'); assert.deepEqual(o.$$('.tb-menu button').map(n => [n.textContent, n.getAttribute('role')]), [['거래 적기', 'menuitem'], ['프리랜서 보수 적기', 'menuitem'], ['비품 적기', 'menuitem'], ['비품 사진 붙이기', 'menuitem']], '이름이 없는 칸은 적기에 서지 않는다');
  o.press('비품 적기'); assert.equal(o.$('.tb-menu').hidden, true); assert.equal(o.$('.tb-m .tools').getAttribute('aria-expanded'), 'false'); assert.deepEqual(o.$$('.tb-d [data-k]').map(n => n.dataset.k), ['way', 'name', 'g', 'got']); assert.deepEqual([k('name').getAttribute('placeholder'), k('got').getAttribute('placeholder')], ['조명 스탠드', ''], '본보기 글을 적지 않은 칸은 비어 있다'); type(k('name'), '조명'); type(k('g'), '12000'); assert.equal(o.$('.tb-d .calc').textContent, '한 달에 1000원씩입니다.');
  const stay = [k('way'), k('name'), k('g'), o.$('.tb-d .calc')]; k('way').focus(); type(k('way'), 'slip', 'change'); assert.deepEqual(o.$$('.tb-d [data-k]').map(n => n.dataset.k), ['way', 'name', 'g'], '고르신 것에 맞는 칸만 남는다'); assert.ok([k('way'), k('name'), k('g'), o.$('.tb-d .calc')].every((n, i) => n === stay[i]), '달라지지 않은 칸은 새로 짓지 않는다'); assert.deepEqual([k('way').value, k('name').value, k('g').value, o.$('.tb-d .calc').textContent], ['slip', '조명', '12000', '한 달에 1000원씩입니다.']); assert.ok(o.document.activeElement === k('way'));
  type(k('way'), 'buy', 'change'); type(k('name'), ' '); o.save('적기'); assert.match(o.$('.tb-d .fail').textContent, /이름을 적어 주세요/); type(k('name'), '조명'); type(k('g'), '0'); o.save('적기'); await o.until(() => /금액을 적어 주세요/.test(o.$('.tb-d .fail')?.textContent), '본체가 거절한 까닭도 칸 아래에 선다'); assert.equal(k('name').value, '조명');
  type(k('g'), '12000'); o.save('적기'); await o.until(() => o.scene().page, '적고 나면 그 갈래의 판을 연다'); assert.equal(o.scene().form, null); assert.equal(o.scene().toast.text, '「조명」을 적었습니다.'); assert.deepEqual(o.sent.at(-1), { do: 'demo.add', way: 'buy', name: '조명', g: 12000, date: '2026-12-19' });
});
test('적는 칸을 열어 두신 동안 그 값이 다른 곳에서 바뀌면, 손대지 않으신 칸은 새 값을 따르고 적으시던 칸은 남는다', async t => {
  const o = await open(t), k = key => o.$(`.tb-d [data-k="${key}"]`), type = (n, v, ev = 'input') => { n.value = v; n.dispatchEvent(new o.window.Event(ev, { bubbles: true })); }, see = () => ['name', 'g', 'way'].map(x => k(x).value); await o.add();
  // 적어 두신 것으로 채우는 칸이다. 저장하실 때 옛 값이 되돌아가면, 그사이 「오늘」에서 정하신 것이 사라진다
  const { add } = o.part.forms, was = add.form; add.form = (s, v, id) => { const f = was(s, v, id), i = s.parts.demo.buy[0]; return { ...f, fields: f.fields.map(x => (x?.key === 'name' ? { ...x, value: i.name } : x?.key === 'g' ? { ...x, value: String(i.g) } : x)) }; };
  const set = async (name, g) => { assert.equal((await o.x.act('demo.add', { id: 'n1', way: 'buy', name, g, date: '2026-12-01' })).ok, true); await o.ctl.read(); o.draw(); }; await o.ctl.act({ ui: 'book', form: 'demo.add', id: 'n1' }); await o.until(() => o.scene().form); o.draw(); assert.deepEqual(see(), ['조명', '52000', 'buy']);
  type(k('name'), '전등'); await set('조명', 70000); assert.deepEqual(see(), ['전등', '70000', 'buy']);
  // 고르는 칸을 바꾸셔서 칸을 다시 지은 뒤에도, 지우신 칸도 그렇다
  type(k('way'), 'slip', 'change'); await set('조명 둘', 80000); assert.deepEqual(see(), ['전등', '80000', 'slip']); type(k('g'), ''); await set('조명 셋', 90000); assert.deepEqual(see(), ['전등', '', 'slip']);
  type(k('g'), '95000'); type(k('way'), 'buy', 'change'); await set('조명', 60000); o.save('적기'); await o.until(() => !o.scene().form); assert.deepEqual([o.sent.at(-1).name, o.sent.at(-1).g], ['전등', 95000]);
});
test('같은 적는 칸을 다른 곳에서 다시 여셔도 적으시던 글이 남고, 가려진 칸의 글도 다시 보일 때까지 남는다', async t => {
  const o = await open(t), k = key => o.$(`.tb-d [data-k="${key}"]`), type = (n, v, ev = 'input') => { n.value = v; n.dispatchEvent(new o.window.Event(ev, { bubbles: true })); }, see = () => o.$$('.tb-d [data-k]').map(n => [n.dataset.k, n.value]), again = async id => { await o.ctl.act({ ui: 'book', form: 'demo.add', id }); await o.until(() => o.scene().form); o.draw(); }; await o.add();
  await again('n1'); assert.deepEqual(see(), [['way', 'buy'], ['name', ''], ['g', ''], ['got', '']]); type(k('name'), '전등'); type(k('got'), '9000'); type(k('way'), 'slip', 'change'); type(k('g'), '70000'); assert.deepEqual(see(), [['way', 'slip'], ['name', '전등'], ['g', '70000']]);
  // 「오늘」의 줄에서 같은 것을 다시 고치러 오셨다
  await again('n1'); assert.deepEqual(see(), [['way', 'slip'], ['name', '전등'], ['g', '70000']]); type(k('way'), 'buy', 'change'); assert.deepEqual(see(), [['way', 'buy'], ['name', '전등'], ['g', '70000'], ['got', '9000']]);
  // 다른 것을 여시거나 닫으셨다가 여시면 새 칸이다
  await again('n2'); assert.deepEqual(see().slice(1), [['name', ''], ['g', ''], ['got', '']]); type(k('name'), '의자'); o.press('그만두기'); await again('n2'); assert.equal(k('name').value, '');
  // 「적기」의 단추를 한 번 더 누르셔도 그렇다
  o.press('그만두기'); for (const name of ['테이블', '큰 테이블']) { o.press('적기', '.tb-m .tools'); o.press('비품 적기'); assert.equal(k('name').value, name === '테이블' ? '' : '테이블'); type(k('name'), name); }
});
test('적는 칸을 열어 두신 동안 고르는 칸의 값이 다른 곳에서 바뀌면, 손대지 않으셨을 때는 그 값에 맞는 칸이 선다', async t => {
  const o = await open(t), k = key => o.$(`.tb-d [data-k="${key}"]`), type = (n, v, ev = 'input') => { n.value = v; n.dispatchEvent(new o.window.Event(ev, { bubbles: true })); }, keys = () => o.$$('.tb-d [data-k]').map(n => n.dataset.k + '=' + n.value); let way = 'buy'; await o.add();
  // 직원 정보를 열어 두신 동안 마지막 월급을 보내시면 다음 달부터의 시급 칸이 서야 한다. 옛 칸으로 저장하시면 월급으로 되돌아간다
  const { add } = o.part.forms, was = add.form; add.form = (s, v, id) => { const f = was(s, { ...v, way: v.way ?? way }, id); return { ...f, fields: f.fields.map(x => (x?.key === 'way' ? { ...x, value: way } : x)) }; };
  const later = async v => { way = v; o.x.tax.accountChanged(); await o.ctl.read(); o.draw(); };
  await o.ctl.act({ ui: 'book', form: 'demo.add', id: 'n1' }); await o.until(() => o.scene().form); o.draw(); type(k('name'), '전등'); await later('slip'); assert.deepEqual(keys(), ['way=slip', 'name=전등', 'g=']);
  // 손대신 칸(hand)만 적으시던 글로 본다. 손대지 않으신 고르는 칸은 칸을 다시 지은 뒤에도 지금의 값을 따른다
  o.ctl.book({ act: 'typing', values: { way: 'slip', name: '전등', g: '' }, hand: ['name'] }); await later('buy'); assert.deepEqual(keys(), ['way=buy', 'name=전등', 'g=', 'got=']);
  type(k('way'), 'slip', 'change'); await later('buy'); assert.deepEqual(keys(), ['way=slip', 'name=전등', 'g='], '직접 고르신 것은 그대로다');
});
test('고르신 것에 맞춰 짓는 칸이 고르신 것을 value로 되돌려 주어도, 다른 칸을 바꾸실 때 그 고르심이 남는다', async t => {
  const o = await open(t), k = key => o.$(`.tb-d [data-k="${key}"]`), type = (n, v, ev = 'input') => { n.value = v; n.dispatchEvent(new o.window.Event(ev, { bubbles: true })); }, keys = () => o.$$('.tb-d [data-k]').map(n => n.dataset.k + '=' + n.value); let way = 'buy'; await o.add();
  // 급여의 「드리는 방법」이 이렇게 짓는다. 고르신 것을 처음부터 서 있던 값으로 보면, 「월급」을 고르고 들어온 날을 고르실 때 「시급」으로 되돌아가 적으신 월급이 사라진다
  const { add } = o.part.forms, was = add.form; add.form = (s, v, id) => { const now = v.way ?? way, f = was(s, { ...v, way: now }, id); return { ...f, fields: [...f.fields.map(x => (x?.key === 'way' ? { ...x, value: now } : x)), { key: 'on', label: '사신 날', date: true, max: '2026-12-19' }] }; };
  const later = async v => { way = v; o.x.tax.accountChanged(); await o.ctl.read(); o.draw(); };
  await o.ctl.act({ ui: 'book', form: 'demo.add', id: 'n1' }); await o.until(() => o.scene().form); o.draw(); type(k('way'), 'slip', 'change'); type(k('g'), '70000');
  for (const d of ['2026-12-01', '2026-12-02']) { type(k('on'), d, 'change'); assert.deepEqual(keys(), ['way=slip', 'name=', 'g=70000', 'on=' + d]); }
  // 도로 돌려놓으신 칸은 손대지 않으신 칸이라, 다른 곳에서 바뀌면 그 값을 따른다
  type(k('way'), 'buy', 'change'); type(k('on'), '2026-12-03', 'change'); assert.deepEqual(keys(), ['way=buy', 'name=', 'g=70000', 'got=', 'on=2026-12-03']); await later('slip'); assert.deepEqual(keys(), ['way=slip', 'name=', 'g=70000', 'on=2026-12-03']);
});
test('앞의 답이 늦게 와도 그 사이에 새로 여신 칸과 적으시던 글은 그대로다', async t => {
  const o = await open(t), k = key => o.$(`.tb-d [data-k="${key}"]`), type = (n, v, ev = 'input') => { n.value = v; n.dispatchEvent(new o.window.Event(ev, { bubbles: true })); }, real = o.x.tax.act, write = (name, g) => { o.press('적기'); o.press('비품 적기'); type(k('name'), name); type(k('g'), g); }; let go = null; o.x.tax.act = v => new Promise(done => { go = () => done(real.call(o.x.tax, v)); });
  write('조명', '12000'); o.save('적기'); o.press('그만두기'); write('테이블', '34000'); type(k('way'), 'slip', 'change'); go(); await o.until(() => o.scene().toast?.text === '「조명」을 적었습니다.');
  assert.deepEqual([k('name').value, k('g').value, k('way').value, o.scene().page], ['테이블', '34000', 'slip', null]);
  // 거절도 새 칸에 서지 않는다. 알림이 까닭을 말한다
  type(k('way'), 'buy', 'change'); type(k('g'), '0'); o.save('적기'); o.press('그만두기'); write('의자', '56000'); go(); await o.until(() => /금액/.test(o.scene().toast?.text || '')); assert.deepEqual([k('name').value, o.scene().form.fail, o.$('.tb-d .fail').hidden], ['의자', '', true]);
  // 보내신 것을 두고 다른 거래를 보러 가셨어도, 적히고 나면 그 글을 다시 채우지 않는다
  o.save('적기'); o.ctl.book({ act: 'sel', id: '', draft: { way: 'buy', name: '의자', g: '56000', got: '' } }); go(); await o.until(() => o.scene().toast?.text === '「의자」를 적었습니다.'); o.press('적기'); o.press('비품 적기'); assert.equal(k('name').value, '');
});
test('줄이나 판에서 연 적는 칸은 고치실 것으로 채워지고, 판 옆에 선다. 바로 하는 일은 칸 없이 한다', async t => {
  const o = await open(t); await o.add(); assert.deepEqual(await o.ctl.act(o.row().detail.acts.find(a => a.id === 'page').run.tax), { ok: true }); o.draw(); assert.equal(o.scene().page.label, '비품');
  o.press('맨 앞의 것 고치기'); await o.until(() => o.scene().form); o.draw(); assert.deepEqual([o.$('.tb-d h2').textContent, o.$('.tb-d [data-k="name"]').value, o.$('.tb-p').hidden, o.$('.tb-d').hidden], ['비품 고치기', '조명', false, false]);
  const g = o.$('.tb-d [data-k="g"]'); g.value = '70000'; g.dispatchEvent(new o.window.Event('input', { bubbles: true })); o.save('적기'); await o.until(() => !o.scene().form); assert.equal(o.sent.at(-1).id, 'n1'); assert.match(o.scene().page.head, /70,000원/);
  o.press('적기'); o.press('비품 사진 붙이기'); await o.until(() => o.scene().toast?.text === '복사해 두신 그림이 없습니다.'); assert.equal(o.scene().form, null);
});
test('거래의 자세히는 어느 갈래에서 왔는지와 그 갈래의 말을 하고, 거기서 바로 고친다', async t => {
  const o = await open(t); await o.x.act('drop', { paths: [o.x.put('통장.csv', F.csv(F.bank([['2026-12-01 14:00', '만든문구', 33000, 0, 900000], ['2026-12-03 09:00', '조명', 50000, 0, 800000]]))), o.x.put('a.png', 'png')] }); await o.add({ got: 50000 }); await o.ctl.read(); await o.until(() => o.scene().rows?.length === 2);
  const pick = name => { o.ctl.book({ act: 'sel', id: o.scene().rows.find(r => r.name === name).id }); o.draw(); return o.scene().detail; }, a = pick('조명'); assert.equal(a.from, '비품 기록에 적으신 것입니다. 비품 기록의 n1번입니다. 통장에서 나간 것까지 맞췄습니다.'); assert.match(a.raws[0].text, /50,000원 보냄/);
  const b = pick('만든문구'); assert.deepEqual(b.raws.map(r => r.name).sort(), ['비품 기록', '통장 거래내역']); assert.match(b.from, /비품 기록의 p0번입니다\.$/); assert.deepEqual(o.$$('.tb-d .told').map(n => n.textContent), ['비품 기록에서 지우기']); o.press('비품 기록에서 지우기'); await o.until(() => o.scene().toast?.undo); assert.deepEqual(o.sent.at(-1), { do: 'demo.cut', way: 'slip', id: 'p0' }); await o.until(() => o.scene().rows.find(r => r.name === '만든문구')?.raws.length === 1);
  o.ctl.book({ act: 'q', value: '비품 기록' }); assert.deepEqual(o.scene().rows.map(r => r.name), ['조명'], '갈래의 이름으로도 찾는다');
});
test('창에 놓은 사진은 갈래의 줄로 가고, 받지 못한 까닭은 그 줄이 말한다', async t => {
  const o = await open(t), file = (name, data = 'x') => ({ name, path: o.x.put(name, data) }); let go; o.demo.wait = new Promise(r => { go = r; });
  assert.equal(o.ctl.drop([file('a.png'), file('b.JPG')]), 'ops:tax-demo-list'); assert.match(o.row().line, /사진 2장을 읽고 있습니다/); assert.equal(o.ctl.todayRows().some(r => r.id === 'ops:tax-files' && /읽는 중/.test(r.title)), false, '장부가 읽을 것은 없다'); assert.match(o.ctl.drop([file('c.png')]).say, /다 읽은 뒤에/);
  go(); await o.until(() => o.ctl.todayRows().length && !/읽고 있습니다/.test(o.row()?.line)); assert.equal((await o.x.tax.snapshot()).parts.demo.slip.length, 2); o.demo.wait = null;
  assert.equal(o.ctl.drop([file('흐림.png')]), 'ops:tax-demo-list'); await o.until(() => o.row()?.line === '사진이 흐려 읽지 못했습니다.'); assert.equal(o.ctl.drop([file('흐림2.png'), file('통장.csv', F.csv(F.bank([['2026-12-02 09:00', '만든문구', 5000, 0, 900000]])))]), 'ops:tax-files', '장부의 파일이 섞였으면 파일 줄이다');
  await o.until(() => (o.ctl.todayRows().find(r => r.id === 'ops:tax-files')?.title || '').startsWith('읽은 파일')); assert.equal(o.row().line, '사진이 흐려 읽지 못했습니다.');
});
test('갈래의 화면이 던지면 그 자리만 빠지고, 본체가 읽지 못한 갈래는 빼고 셌다고 말한다', async t => {
  const o = await open(t); await o.x.act('drop', { paths: [o.x.put('통장.csv', F.csv(F.bank([['2026-12-02 09:00', '알파상사', 50000, 0, 900000]])))] }); await o.add(); await o.until(() => o.scene().rows?.length === 2);
  o.part.boom.add('rows'); assert.equal(o.row(), undefined); assert.ok(o.ctl.todayRows().length > 0); assert.ok(o.ctl.faults().has('demo.rows')); o.part.boom.delete('rows'); assert.ok(o.row()); assert.equal(o.ctl.faults().size, 0);
  o.press('비품'); o.part.boom.add('page'); o.draw(); assert.equal(o.scene().page, null); assert.equal(o.$('.tb-l').hidden, false); o.part.boom.clear();
  o.demo.boom.add('spends'); await o.ctl.act({ do: 'demo.rate', n: 1 }); await o.until(() => o.scene().rows?.length === 1); assert.match(o.scene().foot.left, /^비품 기록 자료를 읽지 못해 빼고 셌습니다/); assert.match(JSON.stringify(o.ctl.todayRows()), /비품 기록 자료를 읽지 못해 빼고 계산했습니다/);
});
test('계정이 바뀌면 갈래가 쥔 것과 열어 둔 판도 비워진다', async t => {
  const o = await open(t); await o.add(); o.press('비품'); o.$$('.tb-p button').find(n => labelOf(n) === '사진 보기').click(); await o.until(() => o.$('.w-photo')); o.ctl.field('tax:demo:memo:n1', '비밀 메모'); o.move('member-b'); await o.ctl.read(); await o.until(() => o.scene()?.state === 'ready' && o.scene().rows);
  assert.equal(o.scene().page, null); assert.equal(o.row(), undefined); assert.doesNotMatch(JSON.stringify(o.scene()), /비밀 메모|조명/); await o.add({ name: '새 것' }); o.press('비품'); assert.equal(o.$('.w-photo'), null);
});
test('좁은 창에서도 볼 것과 판, 적는 칸이 차례로 선다', async t => {
  const o = await open(t, { width: 390 }); await o.add(); assert.equal(o.$('.tb').dataset.narrow, '1'); o.press('비품'); assert.equal(o.$('.tb-p').hidden, false); assert.equal(o.$('.tb-d').hidden, true); o.press('맨 앞의 것 고치기'); await o.until(() => o.scene().form); o.draw(); assert.equal(o.$('.tb-d').hidden, false, '적는 칸은 덮는 판이다');
  o.press('그만두기'); assert.equal(o.$('.tb-d').hidden, true); assert.equal(o.$('.tb-p').hidden, false, '돌아오면 보시던 판이다');
});
test('갈래가 하나도 없으면 장부는 앞과 같고, 이름이 겹치거나 장부의 이름을 쓰는 갈래는 붙지 않는다', async t => {
  const none = createFront([]); assert.deepEqual([none.rows(snap(), {}), none.pages(snap(), {}), none.tools(), none.lost({ broken: ['demo.lines'] })], [[], [], [], []]); assert.equal(none.share(['a.png']).rest, 1);
  for (const key of ['pay', 'files', 'say', 'Demo', 'x']) assert.throws(() => createFront([{ key }]), /PART_KEY/, key); assert.throws(() => createFront([{ key: 'demo' }, { key: 'demo' }]), /PART_KEY/);
});
test('앱에 붙은 갈래는 본체와 화면이 짝을 이루고, 놓은 파일도 같은 것을 맡는다', () => {
  assert.deepEqual(PARTS.map(p => p.key), core.PARTS.map(p => p.key)); createFront(PARTS); const takes = core.takesOf(core.PARTS);
  for (const p of PARTS) {
    const mine = core.PARTS.find(c => c.key === p.key), has = k => Object.hasOwn(takes, `${p.key}.${k}`); assert.ok(p.name, p.key); for (const k of [...Object.keys(p.say || {}), ...(p.pass || [])]) assert.ok(has(k), `${p.key}.${k}`);
    assert.deepEqual([...(p.drops?.ext || [])].sort(), [...(mine.drops?.ext || [])].sort(), p.key); for (const [k, f] of Object.entries(p.forms || {})) assert.ok(typeof f.form === 'function' && typeof f.take === 'function' || f.run && f.label, `${p.key}.${k}`);
    // 본체가 아직 아무것도 주지 않았을 때도 던지지 않는다
    const front = createFront([p]), u = { fields: {}, mem: {}, given: {}, failed: {} }; for (const parts of [{}, undefined]) { const s = { ...snap(), ...(parts ? { parts } : {}) }; assert.deepEqual(front.rows(s, u).flatMap(validateItem), []); front.pages(s, u); for (const x of front.tools()) if (!x.run) assert.ok(front.form(front.of(x.kind), s, { v: null, id: '' }), x.kind); assert.deepEqual([...front.faults()], [], p.key); }
  }
});
test('내 가게의 가게 돈: 갈래의 줄이 장부의 줄 뒤에 서고, 누르시면 장부에서 그 갈래의 판이 열린다. 던지면 그 줄만 빠진다', async t => {
  const o = await open(t); await o.x.act('drop', { paths: [o.x.put('카드.csv', F.csv(F.bizCards([['2026-12-03', '만든문구', '101-02-03045', 100000, 10000]])))] }); await o.x.act('demo.add', { way: 'buy', name: '조명', g: 252000, date: '2026-12-01' }); await o.ctl.read();
  const money = () => o.ctl.shopSections().find(s => s.key === 'money'), rows = money().rows; assert.deepEqual(rows.slice(-2), [{ k: 'demo', label: '올해 산 비품', text: '252,000원', dim: false, go: { label: '보기', arg: 'tax:page:demo', name: '올해 산 비품 보기' } }, { k: 'cash', label: '', text: '1월 5일 무렵 30만 원쯤 모자람', dim: false, go: { label: '보기', arg: 'tax:page:demo', name: '보기' }, short: true }]);
  // 화면에서는 예상 잔액의 제자리에 서고, 장부의 줄에는 한 번 더 서지 않는다
  const shop = buildShop({ now: 1e12, tax: o.ctl.shopSections() }).secs.find(s => s.key === 'money').rows; assert.deepEqual([shop[0], shop.filter(r => r.k === 'cash').length, shop.at(-1).k], [{ k: 'cash', label: '예상 잔액', text: '1월 5일 무렵 30만 원쯤 모자람', go: { label: '보기', arg: 'tax:page:demo', name: '예상 잔액 보기' } }, 1, 'demo']);
  assert.equal(o.ctl.shopAct('tax:page:demo'), true); await o.until(() => o.scene().page, '판이 선다'); assert.equal(o.scene().page.head, '올해 산 비품 252,000원'); assert.equal(o.ctl.shopAct('tax:page:none'), false);
  o.part.boom.add('shop'); assert.deepEqual([money().rows.some(r => r.k === 'demo'), money().rows[0].k, [...o.ctl.faults().keys()]], [false, 'book', ['demo.shop']]);
  // 신고를 마쳐 새 기간으로 넘어갔는데 든 거래가 아직 없으면 0원이라고 하지 않는다. 낼 세금이 없다는 말로 들린다
  const seen = () => [money().rows.slice(1).map(r => [r.label, r.text, r.dim]), o.scene().foot.right?.label]; assert.deepEqual(seen(), [[['하반기 남은 돈', money().rows[1].text, false], ['1월에 낼 부가세', money().rows[2].text, false]], '1월에 낼 부가세 예상']);
  o.x.at = new Date(2027, 1, 2, 10); assert.equal((await o.x.act('filed', { key: '2026H2' })).ok, true); await o.ctl.read(); assert.deepEqual(seen(), [[['상반기 거래', '아직 장부에 없습니다.', true]], undefined]);
  // 그때 갈래의 판 아래에는 적을 것이 없으니 빈 띠도 서지 않는다. 거래로 돌아가면 다시 선다
  const foot = () => { o.draw(); return [!!o.scene().page, o.$('.tb-foot').hidden, o.$('.tb').dataset.bare]; }; assert.deepEqual(foot(), [true, true, '1']); o.press('거래'); assert.deepEqual(foot(), [false, false, '']);
});
