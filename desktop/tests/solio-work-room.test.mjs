/* 「가게 업무」 방을 진짜 본체에 붙여 눌러 본다(renderer/solio-work-room.mjs). 화면은 작은 DOM이고 저장은 임시 폴더의 src/solio-ops-host.cjs가 한다.
   보통 흐름(문의 → 견적 → 확정 → 돈 → 건네기)이 막히지 않는지, 적던 글이 사라지거나 다른 주문에 적히는 일이 없는지, 계정이 바뀐 뒤 앞 계정의 글이 남지 않는지 본다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { createWorkRoom } from '../renderer/solio-work-room.mjs';
import { KIND_LABELS } from '../renderer/solio-work-model.mjs';
const { CANON, FOLDER, shop, seed, mail, phone, replyText } = createRequire(import.meta.url)('./fixtures/solio-work-shop.cjs');

const pause = ms => new Promise(r => setTimeout(r, ms));
async function mount(t, s, { copy = () => true, wrap = api => api, target = null, account = 'qa-owner', wait = true } = {}) {
  const { window, document } = createMiniWindow(), host = document.createElement('section'), said = [], copied = [];
  host.className = 'room room-work';
  document.body.appendChild(host);
  window.URL = { createObjectURL: () => 'blob:qa', revokeObjectURL() {} };
  window.FileReader = class { readAsDataURL() { this.result = 'data:image/png;base64,AAAA'; this.onload(); } };
  const api = wrap({ snapshot: () => s.api.snapshot(), run: a => s.api.run(a) });
  const room = createWorkRoom(host, { api: () => api, onAction: (name, a) => said.push(a), now: () => Number(s.clock.at), copy: async text => { copied.push(text); return copy(text); } });
  const root = room.root, text = el => (el ? el.textContent : ''), all = sel => [...root.querySelectorAll(sel)];
  const v = {
    window, document, host, room, root, said, copied, api, all,
    kick: () => text(root.querySelector('.wk-kk')), head: () => text(root.querySelector('.wk-hd h2')), say: () => text(root.querySelector('.wk-say')), toast: () => text(root.querySelector('.wk-toast')), go: () => root.querySelector('.wk-detail .wk-go'), text: () => root.textContent,
    at: f => root.querySelector(`[data-f="${f}"]`),
    btn: name => all('button').find(b => text(b) === name),
    async until(fn, what) { for (let i = 0; i < 900; i++) { if (fn()) return; await pause(5); } assert.fail(`${what || fn}\n지금: ${v.kick()} / ${v.head()} / ${v.say()} / ${v.toast()}`); },
    idle: () => v.until(() => !root.hasAttribute('aria-busy'), '저장이 끝나지 않는다'),
    async click(name) { const b = typeof name === 'string' ? v.btn(name) : name; assert.ok(b, `「${name}」 단추가 없다: ${all('button').map(text).join(' / ')}`); assert.notEqual(b.getAttribute('aria-disabled'), 'true', `「${text(b)}」를 누를 수 없다`); b.focus(); b.click(); await pause(0); await v.idle(); },
    async type(f, value, paste = false) { const el = v.at(f); assert.ok(el, `${f} 칸이 없다`); el.focus(); if (el.type === 'checkbox') el.checked = value; else el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true, ...(paste ? { inputType: 'insertFromPaste' } : {}) })); await pause(0); },
    key(k, more = {}) { const e = new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; },
    row: name => all('[data-row]').find(b => text(b).includes(name)),
  };
  t.after(() => { room.dispose(); s.done(); assert.deepEqual(window.__errors, []); });
  room.show({ account, target });
  if (wait) await v.until(() => root.querySelector('.wk-hd'), '방이 열리지 않는다');
  return v;
}
const make = async (s, over = {}) => { const before = new Set((await s.studio('open')).model.orders.map(o => o.id)), { model } = await s.studio('issue', { item: '딸기 케이크 1호', price: 42000, count: 1, date: '2026-12-24', time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '', ...over }); return model.orders.find(o => !before.has(o.id)); };
const ref = o => ({ id: o.id, version: o.version, approved: true });
const rowsOf = async s => (await s.studio('open')).model.daily.ledger.rows;
const booked = async (s, over) => { const o = await make(s, over); await s.daily('ledger', { ...ref(o), op: 'sent' }); await s.studio('accept', { ...ref(o), manual: true }); return o; };
const more = async (v, name) => { await v.click('더 하기'); await v.click(name); };
const again = (v, target) => { v.room.hide(); v.room.show({ account: 'qa-owner', ...(target ? { target } : {}) }); };

test('빈 가게에서 문의를 붙여 넣어 견적을 만들고, 보내고, 확정하고, 돈을 받고, 건넨다. 바로 앞에 적은 일은 되돌린다', async t => {
  const s = shop('walk'), v = await mount(t, s);
  assert.equal(v.head(), '받은 문의를 붙여 넣어 주세요');
  await v.type('q:new|text', '안녕하세요 딸기 케이크 1호 1개 12월 24일 오후 3시에 가능할까요?', true);
  await v.until(() => v.at('q:new|price').value === '42,000', '가격표에서 가격을 넣는다');
  assert.deepEqual(['item', 'count', 'date', 'time'].map(k => v.at(`q:new|${k}`).value), ['딸기 케이크 1호', '1', '2026-12-24', '15:00']);
  await v.click('견적 만들기');
  assert.equal(v.kick(), '아직 안 보낸 견적');
  await v.click('견적 글 복사');
  assert.match(v.copied[0], /^안녕하세요, 문의 주셔서 감사합니다\.\n12월 24일 목요일 오후 3시에 딸기 케이크 1호 가능합니다\. 금액은 42,000원입니다\.[\s\S]*https:\/\/synk\.im\/shift\/solio\/confirm\/#/);
  await v.click('보냈어요');
  assert.equal(v.kick(), '답 기다리는 중');
  await v.click('이대로 하겠대요');
  assert.equal(v.kick(), '예약 확정');
  await v.click('42,000원 다 받았어요');
  assert.match(v.toast(), /42,000원 받았다고 적었습니다\.되돌리기/);
  await v.click('되돌리기');
  assert.deepEqual([v.kick(), v.toast(), (await rowsOf(s))[0].paid], ['예약 확정', '되돌렸습니다.', null]);
  await v.click('일부만 받았어요');
  const id = (await rowsOf(s))[0].id;
  await v.type(`pay:${id}|add`, '50,000원');
  assert.match(v.text(), /받을 돈은 42,000원까지입니다/);
  assert.equal(v.go().getAttribute('aria-disabled'), 'true');
  await v.type(`pay:${id}|add`, '20,000원');
  assert.match(v.text(), /받은 돈 0원에서 20,000원으로, 남은 돈 22,000원/);
  await v.click('이렇게 적기');
  assert.equal(v.root.querySelector('[data-pan]'), null, '적고 나면 칸이 닫힌다');
  s.to(24, 14);
  v.room.hide();
  v.room.show({ account: 'qa-owner' });
  await v.until(() => /22,000원 받고 건넸어요/.test(v.go()?.textContent || ''), '받는 날에는 남은 돈을 받고 건네는 단추가 선다');
  await v.click('남은 22,000원 받고 건넸어요');
  const [r] = await rowsOf(s);
  assert.deepEqual([r.paid, r.step, r.delivered], [42000, 'done', true]);
  assert.ok(v.said.every(a => a.act === 'data') && new Set(v.said.map(a => a.data.revision)).size === v.said.length, '바뀐 판만 한 번씩 밖에 알린다');
});

test('요일마다 값이 다른 가게의 새 견적: 받는 날을 고치면 그날의 값으로 바뀌고, 손으로 적은 가격은 그대로 둔다', async t => {
  const s = shop('week', {}, { identity: { industry: '사진관' }, essence: { products: '가족사진, 프로필', pricing: '가족사진 250,000원;주말 가족사진 300,000원;프로필 100,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간' } }), v = await mount(t, s), see = () => ['item', 'price'].map(k => v.at(`q:new|${k}`).value);
  await v.type('q:new|text', '가족사진 예약할게요', true);
  await v.until(() => v.at('q:new|price').value === '250,000', '가격표에서 가격을 넣는다');
  await v.type('q:new|date', '2026-12-26');
  assert.deepEqual(see(), ['주말 가족사진', '300,000']);
  assert.match(v.text(), /가격은 가격표의 「주말 가족사진」 것을 넣었습니다\./);
  await v.type('q:new|date', '2026-12-28');
  assert.deepEqual([see(), /가격은 가격표의/.test(v.text())], [['가족사진', '250,000'], false]);
  await v.type('q:new|price', '280,000');
  await v.type('q:new|date', '2026-12-26');
  assert.deepEqual(see(), ['가족사진', '280,000'], '손으로 적은 가격은 날을 바꿔도 그대로다');
});

test('품목을 손으로 적어 두고 다른 상품이나 품목 없는 글을 붙여도, 가격은 적어 두신 품목의 것이다', async t => {
  const s = shop('own', {}, WEEK()), v = await mount(t, s), see = () => ['item', 'price', 'date'].map(k => v.at(`q:new|${k}`).value), read = async (item, text, date) => { await v.click('모두 비우기'); await v.type('q:new|item', item); await v.type('q:new|text', text, true); await v.until(() => v.at('q:new|date').value === date, text); return see(); };
  await v.type('q:new|text', '.', true);
  assert.deepEqual(await read('프로필', '30일에 가족사진 예약할게요', '2026-12-30'), ['프로필', '100,000', '2026-12-30']);
  assert.match(v.text(), /품목은 직접 적으신 값을 그대로 두었습니다/);
  assert.deepEqual(await read('프로필', '토요일에 가족사진 예약할게요', '2026-12-26'), ['프로필', '100,000', '2026-12-26']);
  assert.doesNotMatch(v.text(), /주말 가족사진」 것을/);
  assert.deepEqual(await read('프로필', '30일 오후 2시에 예약할게요', '2026-12-30'), ['프로필', '100,000', '2026-12-30']);
  // 받는 날을 고쳐도 앞 글의 요일 값을 끌어오지 않는다
  await v.type('q:new|date', '2026-12-26');
  assert.deepEqual(see(), ['프로필', '100,000', '2026-12-26']);
  // 요일마다 값이 다른 품목이면 글이 품목을 말하지 않았어도 그날의 값을 넣고, 받는 날을 옮기면 적으신 이름은 두고 가격만 따라 바꾼다. 까닭은 가격 칸 바로 아래에 적는다
  const why = () => v.root.querySelector('[id="n-q:new|price"]')?.textContent || '';
  assert.deepEqual([await read('가족사진', '토요일 오후 2시에 예약할게요', '2026-12-26'), why()], [['가족사진', '300,000', '2026-12-26'], '가격은 가격표의 「주말 가족사진」 것을 넣었습니다.']);
  await v.type('q:new|date', '2026-12-28');
  assert.deepEqual([see(), why()], [['가족사진', '250,000', '2026-12-28'], '']);
  await v.type('q:new|date', '2026-12-26');
  await v.type('q:new|item', '프로필');
  assert.deepEqual([see(), why()], [['프로필', '100,000', '2026-12-26'], '']);
  await v.type('q:new|item', '가족사진');
  assert.deepEqual([see(), why()], [['가족사진', '300,000', '2026-12-26'], '가격은 가격표의 「주말 가족사진」 것을 넣었습니다.'], '품목을 나중에 고쳐 적어도 그날의 값이다');
  // 같은 품목을 말한 글이면 그날의 값이다
  assert.deepEqual(await read('가족사진', '토요일에 가족사진 예약할게요', '2026-12-26'), ['가족사진', '300,000', '2026-12-26']);
  // 가격표에 없는 이름으로 적어 두었으면 글에서 찾은 가격을 넣는다
  assert.deepEqual(await read('프로필 촬영', '30일에 프로필 예약할게요', '2026-12-30'), ['프로필 촬영', '100,000', '2026-12-30']);
});

/* 일요일에 쉬는 사진관. 26일이 토요일, 28일이 월요일이다 */
const WEEK = (pricing = '가족사진 250,000원;주말 가족사진 300,000원') => ({ identity: { industry: '사진관' }, essence: { products: '가족사진, 프로필', pricing: `${pricing};프로필 100,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간;휴무일: 일요일` } });
test('요일마다 값이 다른 가게: 받을 수 없는 날이라 다른 시각을 고르면, 가격이 바뀐 때만 멈춰 보시게 하고 그대로면 바로 만든다', async t => {
  const s = shop('slot', {}, WEEK()), v = await mount(t, s), see = () => ['item', 'price', 'date'].map(k => v.at(`q:new|${k}`)?.value), slot = day => v.all('button').find(b => b.textContent.startsWith(day)), count = async () => (await s.studio('open')).model.orders.length;
  await v.type('q:new|text', '27일 일요일 오후 2시에 가족사진 예약할게요', true);
  await v.until(() => v.at('q:new|price').value === '300,000', '주말 값을 넣는다');
  await v.click('견적 만들기');
  assert.match(v.text(), /이때는 됩니다/);
  const mon = slot('12월 28일');
  assert.ok(mon, v.all('button').map(b => b.textContent).join(' / '));
  await v.click(mon);
  assert.deepEqual([see(), await count(), v.at('q:new|price') === v.document.activeElement], [['가족사진', '250,000', '2026-12-28'], 0, true], '바뀐 가격을 먼저 보신다');
  assert.match(v.say(), /고르신 날의 가격으로 바꿔 넣었습니다\. 맞으면 「견적 만들기」를 눌러 주세요\./);
  await v.click('견적 만들기');
  assert.equal(await count(), 1);
});

test('요일마다 값이 다른 가게: 받는 날을 먼저 적고 글을 붙여 넣어도 그날의 값을 넣고, 가게를 바꾸면 앞 가게의 요일 값을 쓰지 않는다', async t => {
  const s = shop('early', {}, WEEK()), v = await mount(t, s), see = () => ['item', 'price', 'date'].map(k => v.at(`q:new|${k}`).value);
  await v.type('q:new|date', '2026-12-26');
  await v.type('q:new|text', '가족사진 예약할게요', true);
  await v.until(() => v.at('q:new|item').value === '주말 가족사진', '적어 둔 날의 값을 넣는다');
  assert.deepEqual(see(), ['주말 가족사진', '300,000', '2026-12-26']);
  assert.match(v.text(), /가격은 가격표의 「주말 가족사진」 것을 넣었습니다\./);
});

test('요일마다 값이 다른 가게: 받는 날을 고쳐 가격이 바뀌면 그 가격 칸 바로 아래에 까닭을 적고, 값을 모르는 날이면 비운 까닭을 적는다', async t => {
  const why = v => v.root.querySelector('[id="n-q:new|price"]')?.textContent || '';
  const s = shop('why', {}, WEEK()), v = await mount(t, s);
  await v.type('q:new|text', '30일 오후 2시에 가족사진 예약할게요', true);
  await v.until(() => v.at('q:new|price').value === '250,000', '평일 값을 넣는다');
  await v.type('q:new|date', '2026-12-26');
  assert.deepEqual([v.at('q:new|item').value, v.at('q:new|price').value, why(v)], ['주말 가족사진', '300,000', '가격은 가격표의 「주말 가족사진」 것을 넣었습니다.']);
  assert.doesNotMatch(v.text(), /30일 수요일/, '앞에서 읽은 날을 그대로 두지 않는다');
  await v.type('q:new|price', '280,000');
  assert.equal(why(v), '가격표에는 300,000원', '손으로 고친 가격에는 앞 까닭이 남지 않는다');
  const s2 = shop('fee', {}, WEEK('가족사진 250,000원;주말 추가금 50,000원')), v2 = await mount(t, s2);
  await v2.type('q:new|text', '30일 오후 2시에 가족사진 예약할게요', true);
  await v2.until(() => v2.at('q:new|price').value === '250,000', '평일 값을 넣는다');
  await v2.type('q:new|date', '2026-12-26');
  assert.deepEqual([v2.at('q:new|item').value, v2.at('q:new|price').value, why(v2)], ['가족사진', '', '요일에 따라 가격이 다른 것 같아 가격은 비워 두었습니다.']);
  await v2.type('q:new|date', '2026-12-28');
  assert.deepEqual([v2.at('q:new|price').value, why(v2)], ['250,000', '']);
});

test('품목을 먼저 적고 글을 붙여도, 추가금이 붙는 주문이거나 그날의 값을 모르면 평소 값을 넣지 않고 까닭을 말한다', async t => {
  const cake = '딸기 케이크 1호 42,000원;토퍼 추가금 5,000원', photo = '가족사진 250,000원;주말 추가금 50,000원', plus = /추가금이 붙는 주문이라 가격은 비워 두었습니다\./, apart = /요일에 따라 가격이 다른 것 같아 가격은 비워 두었습니다\./;
  for (const [i, [pricing, item, text, say]] of [[cake, '딸기 케이크 1호', '26일 오후 3시에 딸기 케이크 1호 토퍼 올려 주세요', plus], [cake, '딸기 케이크 1호', '26일 오후 3시에 토퍼도 올려 주세요', plus], [photo, '가족사진', '26일 토요일 오후 3시에 가족사진 될까요?', apart], [photo, '가족사진', '26일 토요일 오후 3시에 될까요?', apart]].entries()) {
    const v = await mount(t, shop(`held${i}`, {}, { identity: {}, essence: { products: '', pricing } }));
    await v.type('q:new|item', item);
    await v.type('q:new|text', text, true);
    await v.until(() => v.at('q:new|time').value === '15:00', '글을 읽는다');
    assert.deepEqual([v.at('q:new|item').value, v.at('q:new|price').value], [item, ''], text);
    assert.match(v.text(), say, text);
    // 품목을 적어 두지 않았을 때도 같은 말을 한다
    await v.click('모두 비우기');
    await v.type('q:new|text', text, true);
    await v.until(() => v.at('q:new|time').value === '15:00', '글을 다시 읽는다');
    assert.equal(v.at('q:new|price').value, '', text);
    if (text.includes(item)) assert.match(v.text(), say, text);
  }
});

test('다 읽지 못한 가격표의 새 견적: 찾은 값과 가격표를 함께 보이고, 품목을 고치면 앞 품목의 값은 비우고 되돌리면 되살린다', async t => {
  const TEES = '단체 티셔츠 12,000원/장, 후드티 3만원/장, 맨투맨 25,000원부터, 30장 이상 10% 할인', s = shop('sheet', {}, { identity: { industry: '인쇄' }, essence: { products: '단체 티셔츠, 후드티, 맨투맨', pricing: `${TEES};영업시간: 09:00~18:00;최소 준비시간: 4시간` } });
  const v = await mount(t, s), price = () => v.at('q:new|price').value, paper = () => v.root.querySelector('.wk-paper'), bold = () => [...paper().querySelectorAll('b')].map(b => b.textContent).join(' '), why = () => v.root.querySelector('[id="n-q:new|price"]')?.textContent || '';
  assert.match(v.text(), /가격표를 넣어 두면 가격이 저절로 들어갑니다/);
  await v.type('q:new|text', '단체 티셔츠 10장 1월 5일 오후 2시까지 될까요?', true);
  await v.until(() => price() === '12,000', '또렷이 적힌 값을 넣는다');
  assert.deepEqual([paper().querySelector('.wk-txt').textContent, bold()], [TEES, '단체 티셔츠'], '적으신 글 그대로 보이고 지금 품목의 낱말만 굵다');
  assert.match(v.text(), /한 장 가격/);
  assert.doesNotMatch(v.text(), /가격표를 넣어 두면/, '가격표가 보이는데 넣어 두라고 말하지 않는다');
  await v.type('q:new|item', '맨투맨');
  assert.deepEqual([price(), bold(), why()], ['', '맨투맨', ''], '앞 품목의 값을 다른 품목의 값으로 남기지 않는다');
  await v.type('q:new|item', '단체티셔츠');
  assert.deepEqual([price(), why()], ['12,000', '가격은 가격표의 「단체 티셔츠」 것을 넣었습니다.']);
  // 되돌린 품목은 손으로 적은 것이 아니라 읽은 것이다. 받은 글의 수량만 고치셔도 찾아 넣은 값이 남는다
  await v.type('q:new|text', '단체 티셔츠 12장 1월 5일 오후 2시까지 될까요?', true);
  await v.until(() => v.at('q:new|count').value === '12', '고친 글을 다시 읽는다');
  assert.deepEqual([v.at('q:new|item').value, price()], ['단체 티셔츠', '12,000']);
  // 받은 글을 지우신 뒤에도 찾아 넣은 값은 그 품목의 것이다
  await v.type('q:new|text', '', true);
  await v.type('q:new|item', '맨투맨');
  assert.equal(price(), '', '글을 지워도 앞 품목의 값을 다른 품목의 값으로 남기지 않는다');
  await v.type('q:new|item', '단체 티셔츠');
  assert.equal(price(), '12,000');
  await v.type('q:new|text', '단체 티셔츠 10장 1월 5일 오후 2시까지 될까요?', true);
  await v.until(() => paper(), '글을 다시 붙이면 가격표도 다시 보인다');
  await v.type('q:new|price', '11,000');
  await v.type('q:new|item', '후드티');
  assert.deepEqual([price(), bold()], ['11,000', '후드티'], '손으로 적은 값은 품목을 고쳐도 그대로고 가격표도 곁에 남는다');
  await v.click('견적 만들기');
  assert.deepEqual((await s.studio('open')).model.orders.map(o => [o.item, o.price, o.count]), [['후드티', 11000, 10]]);
  assert.match(v.text(), /후드티 10장/, '다 읽지 못한 가격표라도 적어 두신 세는 말을 따른다');
});

test('새 견적의 가격표와 찾아 넣은 값: 취소 글을 비워도, 적은 값을 지워도, 업무 폴더를 바꿔도 엉뚱한 품목이나 앞 가게의 값이 남지 않는다', async t => {
  const TEES = '단체 티셔츠 12,000원/장, 후드티 3만원부터, 30장 이상 10% 할인', ASK = '단체 티셔츠 10장 1월 5일 오후 2시까지 될까요?', canon = { identity: { industry: '인쇄' }, essence: { products: '단체 티셔츠, 후드티', pricing: TEES } }, s = shop('sheet-2', FOLDER, canon);
  await s.run({ action: 'connect' });
  const v = await mount(t, s), price = () => v.at('q:new|price').value, paper = () => v.root.querySelector('.wk-paper .wk-txt')?.textContent || '';
  await v.type('q:new|text', ASK, true);
  await v.until(() => price() === '12,000', '또렷이 적힌 값을 넣는다');
  // 취소하는 글로 바꿔 붙였다가 비우면, 앞 글에서 찾은 값은 그 품목과 함께 움직인다
  await v.type('q:new|text', '주문 취소할게요', true);
  await v.until(() => v.btn('글을 비우고 직접 적기'), '취소로 보이는 글을 알린다');
  await v.click('글을 비우고 직접 적기');
  await v.type('q:new|item', '후드티');
  assert.equal(price(), '', '취소한 티셔츠의 값을 후드티의 값으로 남기지 않는다');
  // 값을 손으로 적은 뒤 글을 다시 읽어도, 적은 값을 지우면 가격표가 다시 보인다
  await v.type('q:new|item', '단체 티셔츠');
  await v.type('q:new|price', '10,500');
  await v.type('q:new|text', ASK.replace('10장', '20장'), true);
  await v.until(() => v.at('q:new|count').value === '20', '글을 다시 읽는다');
  assert.equal(price(), '10,500');
  await v.type('q:new|price', '');
  assert.equal(paper(), TEES);
  // 업무 폴더를 바꾸면 앞 가게의 가격표도, 되살릴 값도 없다
  await v.type('q:new|item', '');
  await v.type('q:new|text', ASK, true);
  await v.until(() => price() === '12,000', '지운 칸에는 다시 찾은 값을 넣는다');
  v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'folder', seq: 1 } });
  s.move('둘째 가게 자료');
  canon.essence = { products: '명함', pricing: '명함 2만원' };
  await v.click('다른 폴더로 바꾸기');
  await v.until(() => /둘째 가게 자료/.test(v.text()), '새 업무 폴더를 연다');
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: 'new', seq: 2 } });
  assert.deepEqual([paper(), price()], ['', '']);
  await v.type('q:new|item', '기타');
  await v.type('q:new|item', '단체 티셔츠');
  assert.equal(price(), '', '앞 가게에서 찾은 값을 되살리지 않는다');
});

test('수량을 늘려 값이 맞는지 여쭐 때는, 다 읽은 가격표라도 적어 두신 글을 곁에 보인다', async t => {
  const pricing = '티셔츠 1장 12,000원\n30장 이상 10% 할인', open = async name => { const v = await mount(t, shop(name, {}, { identity: { industry: '인쇄' }, essence: { products: '티셔츠', pricing } })); return [v, () => v.root.querySelector('.wk-paper .wk-txt')?.textContent || '']; }, [v, paper] = await open('sheet-3');
  await v.type('q:new|text', '티셔츠 10장 1월 5일 오후 2시까지 될까요?', true);
  await v.until(() => v.at('q:new|price').value === '12,000', '다 읽은 가격표의 값을 넣는다');
  assert.equal(paper(), '', '값이 또렷할 때는 가격표를 펼치지 않는다');
  await v.type('q:new|count', '40');
  await v.click('견적 만들기');
  await v.until(() => v.btn('이 금액으로 만들기'), '30장부터 다른 값이라 한 번 여쭌다');
  assert.equal(paper(), pricing);
  // 받은 글 없이 손으로만 적은 견적에서도 같다
  const [hand, sheet] = await open('sheet-4');
  for (const [name, value] of [['item', '티셔츠'], ['count', '40'], ['date', '2027-01-05'], ['time', '14:00']]) await hand.type(`q:new|${name}`, value);
  assert.deepEqual([hand.at('q:new|price').value, sheet()], ['12,000', '']);
  await hand.click('견적 만들기');
  await hand.until(() => hand.btn('이 금액으로 만들기'), '손으로 적은 수량도 한 번 여쭌다');
  assert.equal(sheet(), pricing);
  await hand.click('이 금액으로 만들기');
  assert.equal(sheet(), '', '그 금액으로 만드신 뒤에는 접는다');
});

test('손으로만 적은 견적도 만들기 전에 받는 날의 값과 견주어 여쭙고, 누르면 그날의 값으로 고친다', async t => {
  const fill = async (v, price) => { await v.type('q:new|item', '가족사진'); await v.type('q:new|date', '2026-12-26'); await v.type('q:new|time', '14:00'); if (price) await v.type('q:new|price', price); await v.click('견적 만들기'); }, orders = async s => (await s.studio('open')).model.orders.map(o => [o.item, o.price]);
  const s = shop('net', {}, WEEK()), v = await mount(t, s);
  await fill(v);
  assert.match(v.text(), /받는 날의 가격은 가격표의 「주말 가족사진」 300,000원입니다\. 지금 적힌 250,000원이 맞나요\?/);
  assert.deepEqual(await orders(s), []);
  await v.click('가격표대로 고치기');
  assert.deepEqual(await orders(s), [['가족사진', 300000]]);
  // 그날의 값을 손으로 적어 두셨으면 다시 여쭙지 않는다
  const s2 = shop('net2', {}, WEEK()), v2 = await mount(t, s2);
  await fill(v2, '300,000');
  assert.deepEqual(await orders(s2), [['가족사진', 300000]]);
  // 얼마인지 모르는 날이면 평소 가격이라고만 말하고 고를 값을 지어내지 않는다
  const s3 = shop('net3', {}, WEEK('가족사진 250,000원;주말 추가금 50,000원')), v3 = await mount(t, s3);
  await fill(v3);
  assert.match(v3.text(), /250,000원은 평소 가격입니다\. 받는 날은 요일 때문에 가격이 다를 수 있습니다\. 이대로 만들까요\?/);
  assert.equal(v3.btn('가격표대로 고치기'), undefined);
  await v3.click('이 금액으로 만들기');
  assert.deepEqual(await orders(s3), [['가족사진', 250000]]);
});

test('손님 메모를 적다가 다른 단추를 눌러도 적던 글이 그대로 있고, 쓸 데가 없어진 칸만 닫힌다', async t => {
  const s = shop('half'), a = await booked(s), b = await booked(s, { date: '2026-12-26' }), v = await mount(t, s, { target: { tab: 'orders', id: a.id, seq: 1 } }), n = k => `memo:${a.id}|${k}`, row = async o => (await rowsOf(s)).find(r => r.id === o.id);
  await more(v, '손님 적어 두기');
  await v.type(n('code'), '단골 07');
  await v.type(n('memo'), '견과류를 못 드심');
  await v.click('42,000원 다 받았어요');
  assert.deepEqual([(await row(a)).paid, v.at(n('code'))?.value, v.at(n('memo'))?.value], [42000, '단골 07', '견과류를 못 드심']);
  await v.click('새 손님으로 적기');
  assert.deepEqual([(await row(a)).code, v.root.querySelector('[data-pan]')], ['단골 07', null], '그 칸을 저장하면 닫힌다');
  // 손대지 않은 칸과, 돈을 다 받아 쓸 데가 없어진 칸은 닫힌다
  again(v, { tab: 'orders', id: b.id, seq: 2 });
  await v.click('일부만 받았어요');
  await v.type(`pay:${b.id}|add`, '9000');
  await v.click('42,000원 다 받았어요');
  assert.deepEqual([(await row(b)).paid, v.root.querySelector('[data-pan]')], [42000, null]);
  await more(v, '손님 적어 두기');
  await v.click('되돌리기');
  assert.equal((await row(b)).paid, null);
});

test('앞 견적에 온 답을 확인해 둔 채 견적을 고치면, 고친 견적의 답으로 치지 않고 다시 확인하게 한다', async t => {
  const s = shop('stale'), o = await make(s);
  await s.daily('ledger', { ...ref(o), op: 'sent' });
  const { link } = (await s.studio('link', ref(o))).response, v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } });
  await v.click('확인 주소에서 온 답 붙여 넣기');
  await v.type(`reply:${o.id}|text`, replyText(o, link));
  await v.click('답 확인하기');
  assert.ok(v.btn('예약 확정하기'));
  await v.click('닫기');
  await v.click('바꿔 달래요');
  await v.type(`q:edit:${o.id}|count`, '2');
  await v.click('바뀐 견적 만들기');
  await v.click('견적 글 복사');
  await v.click('보냈어요');
  await v.click('확인 주소에서 온 답 붙여 넣기');
  assert.deepEqual([v.btn('예약 확정하기'), !!v.btn('답 확인하기'), /이 견적에 대한 답이 맞습니다/.test(v.text())], [undefined, true, false]);
  await v.click('답 확인하기');
  assert.ok(v.root.querySelector('.wk-say.wk-bad'), '앞 견적의 답이라 받지 않는다');
});

test('바꿔 달라는 답을 적으면 손님의 말이 든 조건 바꾸기가 열리고, 지금 조건에서 말한 것만 바뀐다. 무엇이 바뀌는지는 만들기 전에 보인다', async t => {
  const s = shop('change');
  const o = await make(s);
  await s.daily('ledger', { ...ref(o), op: 'sent' });
  const { link } = (await s.studio('link', ref(o))).response, v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } });
  await v.click('확인 주소에서 온 답 붙여 넣기');
  await v.type(`reply:${o.id}|text`, '엉뚱한 글');
  await v.click('답 확인하기');
  assert.ok(v.root.querySelector('.wk-say.wk-bad'), '다른 글은 받지 않고 까닭을 말한다');
  assert.equal(v.at(`reply:${o.id}|text`).value, '엉뚱한 글', '안 되면 적은 글을 그대로 둔다');
  await v.type(`reply:${o.id}|text`, replyText(o, link, '12월 26일로 바꿔 주세요'));
  await v.click('답 확인하기');
  assert.match(v.text(), /손님의 말12월 26일로 바꿔 주세요/);
  await v.click('바꿔 달라는 답으로 적기');
  const f = k => v.at(`q:edit:${o.id}|${k}`).value;
  await v.until(() => v.kick() === '조건 바꾸기' && f('date') === '2026-12-26', '손님의 말을 읽어 넣는다');
  assert.deepEqual(['text', 'item', 'price', 'count', 'time'].map(f), ['12월 26일로 바꿔 주세요', '딸기 케이크 1호', '42,000', '1', '15:00'], '말하지 않은 것은 지금 조건 그대로 서 있다');
  assert.match(v.text(), /바뀌는 것받는 날12월 24일 목요일에서 12월 26일 토요일로합계/, '달라지는 것만 앞뒤로 보인다');
  await v.click('바뀐 견적 만들기');
  const now = (await s.studio('open')).model.orders.find(x => x.id === o.id);
  assert.deepEqual([v.kick(), now.version, now.date, !!now.change], ['아직 안 보낸 견적', o.version + 1, '2026-12-26', false]);
});

test('조건 바꾸기에 고쳐 둔 것이 있어도 손님의 말을 적을 때 버리지 않고, 손님이 말한 칸만 새로 읽은 값으로 바꾼다', async t => {
  const s = shop('keep-edit'), o = await make(s);
  await s.daily('ledger', { ...ref(o), op: 'sent' });
  const { link } = (await s.studio('link', ref(o))).response, v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), q = k => `q:edit:${o.id}|${k}`, f = k => v.at(q(k)).value;
  await v.click('바꿔 달래요');
  await v.type(q('count'), '2');
  await v.type(q('date'), '2026-12-28');
  await v.click(v.row('딸기 케이크 1호'));
  await v.click('확인 주소에서 온 답 붙여 넣기');
  await v.type(`reply:${o.id}|text`, replyText(o, link, '12월 26일로 바꿔 주세요'));
  await v.click('답 확인하기');
  await v.click('바꿔 달라는 답으로 적기');
  await v.until(() => v.kick() === '조건 바꾸기' && f('date') === '2026-12-26', '손님이 말한 날은 새로 읽는다');
  assert.deepEqual(['text', 'count', 'time'].map(f), ['12월 26일로 바꿔 주세요', '2', '15:00'], '앞서 고친 수량은 그대로 있다');
  assert.match(v.text(), /12월 26일 토요일로 바꿔 적었습니다/);
  // 글을 이어 적어 다시 읽어도 손으로 고친 수량은 남고, 바꾸지 않은 칸을 바꿨다고 하지 않는다
  await v.type(q('text'), '12월 26일로 바꿔 주시고 3개로 해 주세요', true);
  await v.until(() => /수량은 직접 적으신 값을 그대로 두었습니다/.test(v.text()), '지킨 칸을 말한다');
  assert.deepEqual(['count', 'date'].map(f), ['2', '2026-12-26']);
  // 새 견적에 붙여 넣은 글을 이 주문으로 옮길 때도 적던 것이 남는다
  await v.click('새 견적');
  await v.type('q:new|text', '저번에 주문한 케이크 시간을 오후 5시로 바꿔 주세요', true);
  await v.until(() => /어느 주문인가요/.test(v.text()), '이미 받은 주문을 바꾸는 글이라고 본다');
  await v.click(v.root.querySelector('.wk-warn .wk-lk'));
  await v.until(() => v.kick() === '조건 바꾸기' && f('time') === '17:00', '새 글의 시각을 읽는다');
  assert.deepEqual(['count', 'date'].map(f), ['2', '2026-12-26']);
});

test('확정한 주문의 조건을 바꿔도 손님이 답하기 전까지 앞 약속이 그대로 남는다. 바꾸지 않기로 한 것은 되돌릴 수 있고, 답이 오면 그때 바뀐다', async t => {
  const s = shop('amend'), o = await booked(s);
  await s.daily('ledger', { ...ref(o), op: 'payment', paid: 20000, due: '2026-12-24' });
  const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), row = async () => (await rowsOf(s)).find(r => r.id === o.id), q = k => `q:edit:${o.id}|${k}`;
  await more(v, '조건 바꾸기');
  assert.match(v.text(), /손님이 답하기 전까지 지금 약속은 그대로입니다/);
  assert.equal(v.btn('바뀐 견적 만들기').getAttribute('aria-disabled'), 'true', '바뀐 것이 없으면 만들지 않는다');
  await v.type(q('count'), '2');
  assert.match(v.text(), /바뀌는 것수량1개에서 2개로금액42,000원에서 84,000원으로, 42,000원 늘어남/);
  await v.click('바뀐 견적 만들기');
  assert.equal(v.kick(), '바꾼 조건의 답을 기다리는 주문');
  let r = await row();
  assert.deepEqual([r.step, r.amount, r.count, r.paid, r.amend.amount], ['hold', 42000, 1, 20000, 84000], '지금 약속과 받은 돈은 그대로다');
  assert.match(v.text(), /바꾸는 조건수량1개에서 2개로[\s\S]*바꾸면 남을 돈64,000원[\s\S]*지금 약속받는 날12월 24일 목요일 15:00금액42,000원/);
  await v.click('바꾼 견적 글 복사');
  assert.match(v.copied[0], /^바뀐 내용으로 다시 보내 드립니다\.[\s\S]*이미 주신 20,000원을 빼면 64,000원이 남습니다\./);
  assert.match(v.toast(), /바꾼 견적 글을 복사했습니다/);
  await v.click('바꾸지 않기로 했어요');
  assert.deepEqual([(await row()).amend, /앞서 약속한 조건 그대로입니다\.되돌리기/.test(v.toast())], [null, true]);
  await v.click('되돌리기');
  assert.equal(v.kick(), '바꾼 조건의 답을 기다리는 주문');
  r = await row();
  await v.click('확인 주소에서 온 답 붙여 넣기');
  await v.type(`reply:${o.id}|text`, replyText({ id: o.id, version: r.amend.version }, /https:\S+/.exec(v.copied[0])[0]));
  await v.click('답 확인하기');
  assert.match(v.text(), /바꾼 견적에 대한 답이 맞습니다\. 딸기 케이크 1호 2개, 12월 24일 목요일 15:00, 84,000원입니다/, '손님이 본 조건으로 확인한다');
  await v.click('예약 확정하기');
  assert.match(v.toast(), /바꾼 조건으로 확정했습니다/);
  r = await row();
  assert.deepEqual([r.amount, r.count, r.paid, r.amend, r.confirmed], [84000, 2, 20000, null, true]);
  assert.match(v.text(), /이 주문의 기록[\s\S]*조건을 바꿈, 수량 1개에서 2개로/);
});

test('품목과 배송비를 더한 묶음도 한 화면에서 견적을 내고, 바꿀 때는 더한 것과 뺀 것이 줄마다 보인다', async t => {
  const s = shop('bundle'), v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } }), on = () => v.document.activeElement.dataset.f;
  for (const [k, x] of [['item', '딸기 케이크 1호'], ['date', '2026-12-24'], ['time', '15:00']]) await v.type(`q:new|${k}`, x);
  await v.click('품목 더하기');
  assert.equal(on(), 'q:new|x0.item', '더한 줄의 이름 칸으로 간다');
  await v.type('q:new|x0.item', '치즈 케이크 1호');
  assert.equal(v.at('q:new|x0.price').value, '39,000', '가격표의 가격이 들어간다');
  await v.click('비용 더하기');
  await v.type('q:new|x1.price', '4000');
  await v.click('견적 만들기');
  assert.deepEqual([on(), v.kick()], ['q:new|x1.item', '새 견적'], '빈 이름이 있으면 그 칸으로 간다');
  await v.type('q:new|x1.item', '배송비');
  assert.match(v.text(), /합계 85,000원/);
  await v.click('견적 만들기');
  assert.deepEqual([v.kick(), v.head()], ['아직 안 보낸 견적', '딸기 케이크 1호 외 1가지']);
  assert.match(v.text(), /견적 내역딸기 케이크 1호 1개42,000원치즈 케이크 1호 1개39,000원배송비4,000원/);
  await v.click('견적 글 복사');
  assert.match(v.copied[0], /모두 85,000원입니다\.\n딸기 케이크 1호 1개 42,000원\n치즈 케이크 1호 1개 39,000원\n배송비 4,000원\n/);
  await more(v, '조건 바꾸기');
  await v.click('빼기');
  assert.match(v.text(), /바뀌는 것치즈 케이크 1호1개 39,000원 뺌금액85,000원에서 46,000원으로, 39,000원 줄어듦/);
  await v.click('바뀐 견적 만들기');
  assert.deepEqual([v.head(), (await rowsOf(s))[0].amount], ['딸기 케이크 1호 1개'.replace(' 1개', ''), 46000]);
});

test('건넨 주문과 같은 조건으로 받는 날만 정해 새 견적을 내면 손님까지 이어지고, 앞 주문은 그대로 남는다', async t => {
  const s = shop('again'), o = await booked(s, { terms: '초 두 개' });
  await s.daily('ledger', { op: 'customer', code: '단골 01', memo: '', edit: false });
  await s.daily('ledger', { ...ref(o), op: 'link', code: '단골 01' });
  s.to(24, 16);
  await s.daily('ledger', { ...ref(o), op: 'deliver', date: '2026-12-24', rest: true });
  const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), q = k => `q:again:${o.id}|${k}`;
  await v.click('같은 조건으로 새 견적');
  assert.equal(v.document.activeElement.dataset.f, q('date'), '비어 있는 받는 날부터 적는다');
  assert.deepEqual(['item', 'price', 'count', 'date', 'time'].map(k => v.at(q(k)).value), ['딸기 케이크 1호', '42,000', '1', '', '15:00']);
  assert.equal(v.root.querySelector('[data-row][aria-current]').dataset.row, o.id, '왼쪽에서는 바탕이 된 주문의 줄이다');
  await v.type(q('date'), '2026-12-30');
  await v.click('견적 만들기');
  const rows = await rowsOf(s), fresh = rows.find(r => r.id !== o.id);
  assert.deepEqual([rows.length, fresh.step, fresh.date, fresh.code, fresh.amount], [2, 'unsent', '2026-12-30', '단골 01', 42000]);
  assert.deepEqual([rows.find(r => r.id === o.id).step, v.kick()], ['done', '아직 안 보낸 견적']);
});

test('나눠 받기로 하면 날이 된 회차의 이름과 금액으로 여쭙고, 받으면 다음 회차로 넘어간다', async t => {
  const s = shop('plan'), o = await booked(s, { date: '2026-12-30' }), v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), n = k => `plan:${o.id}|${k}`, row = async () => (await rowsOf(s))[0];
  await more(v, '나눠 받기');
  assert.match(v.text(), /계약금 12,600원, 잔금 29,400원입니다\. 앞서 받은 돈은 없는 것으로 적으니, 있으면 받은 돈부터 적어 주세요\./);
  await v.type(n('first'), '50');
  await v.type(n('three'), true);
  assert.match(v.text(), /받을 날을 모두 정해 주세요/);
  assert.equal(v.go().getAttribute('aria-disabled'), 'true');
  await v.type(n('midOn'), '2026-12-26');
  assert.match(v.text(), /계약금 21,000원, 중도금 16,800원, 잔금 4,200원입니다/);
  await v.click('이렇게 나눠 받기');
  assert.equal(v.kick(), '돈을 받기로 한 날');
  await v.click('계약금 21,000원 받았어요');
  assert.deepEqual([(await row()).paid, (await row()).due], [21000, '2026-12-26']);
  assert.match(v.text(), /중도금 16,800원은 12월 26일 토요일에 받기로 했습니다/);
  await v.click('받은 돈 적기');
  await v.type(`pay:${o.id}|add`, '1,000');
  assert.equal(v.at(`pay:${o.id}|due`), null, '받을 날은 나눠 받기에서 정한 것을 따른다');
  await v.click('닫기');
  s.to(26, 10);
  again(v);
  await v.until(() => v.go()?.textContent === '중도금 16,800원 받았어요', '그날이 되면 그 회차를 여쭌다');
  await v.click('받을 날 바꾸기');
  assert.deepEqual([v.at(n('first')).value, v.at(n('three')).checked], ['50', true], '정해 둔 대로 열린다');
  await v.click('나눠 받지 않기');
  assert.deepEqual([(await row()).payments.length, (await row()).paid], [0, 21000]);
});

test('금액을 적던 칸이 화면에서 빠져도 겹쳐 그리지 않고, 단계가 바뀌면 머리부터 보인다', async t => {
  const s = shop('leave'), a = await booked(s), b = await booked(s, { item: '치즈 케이크 1호', price: 39000, date: '2026-12-26' }), v = await mount(t, s, { target: { tab: 'orders', id: a.id, seq: 1 } }), box = () => v.root.querySelector('.wk-detail');
  await more(v, '수정 요청 적기');
  await v.type(`revision:${a.id}|price`, '10000');
  assert.equal(v.document.activeElement.dataset.f, `revision:${a.id}|price`);
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: b.id, seq: 2 } });
  await v.until(() => v.head() === '치즈 케이크 1호', '적던 칸이 있어도 누른 주문이 열린다');
  assert.equal(v.all('.wk-detail').length, 1, '자세히는 하나만 선다');
  await v.click('일부만 받았어요');
  await v.type(`pay:${b.id}|add`, '9000');
  box().scrollTop = 240;
  await v.key('Enter', { ctrlKey: true });
  await v.until(() => v.kick() === '건넬 예정', '받은 돈을 적으면 다음 단계로 간다');
  await v.idle();
  assert.equal(box().scrollTop, 0, '달라진 머리부터 보인다');
});

test('그냥 고쳐 드리는 횟수를 정하면 한 번씩 세고, 넘긴 만큼은 견적에 넣어 보낸다. 잘못 센 것은 까닭과 함께 바로잡는다', async t => {
  const s = shop('rework'), o = await booked(s), v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), n = k => `revision:${o.id}|${k}`, row = async () => (await rowsOf(s))[0];
  await more(v, '수정 요청 적기');
  await v.type(n('free'), '1');
  assert.equal(v.go().getAttribute('aria-disabled'), 'true', '넘긴 뒤의 금액을 적어야 정할 수 있다');
  await v.type(n('price'), '10000');
  await v.click('이렇게 정하기');
  assert.match(v.text(), /지금까지 0번 고쳤습니다\. 1번까지는 그냥 해 드리고, 그 뒤로는 한 번에 10,000원입니다/, '기준을 정하면 바로 셀 수 있게 열려 있다');
  assert.match(v.text(), /이번까지 그냥 해 드리고, 다음부터 추가 비용을 받습니다/);
  await v.click('한 번 고쳤어요');
  assert.equal(v.btn('추가 수정비 10,000원 견적에 넣기'), undefined);
  await more(v, '수정 요청 적기');
  assert.match(v.text(), /이번에 고치면 10,000원을 더 받습니다/);
  await v.click('한 번 더 고쳤어요');
  assert.match(v.text(), /고친 횟수2번, 추가로 고친 1번은 10,000원/);
  await v.click('추가 수정비 10,000원 견적에 넣기');
  assert.match(v.text(), /그냥 해 드리는 횟수를 넘긴 수정 1번, 10,000원을 함께 넣습니다/);
  await v.click('바뀐 견적 만들기');
  assert.deepEqual([v.kick(), v.go().textContent, (await row()).amend.amount], ['바꾼 조건의 답을 기다리는 주문', '바꾼 견적 글 복사', 52000], '방금 만든 바꾼 견적부터 보낸다');
  await v.click('바꾼 견적 글 복사');
  assert.deepEqual([v.kick(), v.go().textContent], ['예약 확정', '42,000원 다 받았어요'], '보낸 다음에는 아직 적지 않은 돈을 여쭌다');
  await v.click('바꾸지 않기로 했어요');
  await more(v, '수정 요청 적기');
  await v.click('횟수 바로잡기');
  await v.click('횟수 바로잡기');
  assert.equal((await row()).rework.used, 1);
  assert.match(v.text(), /고친 횟수를 2번에서 1번으로 바로잡음, 잘못 셈/);
});

test('늦어질 것 같으면 겹치는 주문과 대신 되는 시각, 보낼 글이 한 칸에 서고, 시각을 누르면 조건 바꾸기로 이어진다', async t => {
  const s = shop('delay'), o = await booked(s);
  await booked(s, { item: '치즈 케이크 1호', price: 39000, time: '17:00' });
  const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), n = k => `delay:${o.id}|${k}`, late = at => v.until(() => v.text().includes(`늦어지면12월 24일 목요일 ${at}`) && v.btn('글 복사').getAttribute('aria-disabled') !== 'true', `${at}으로 셈한다`);
  await more(v, '늦어질 것 같아요');
  await late('16:00');
  assert.match(v.text(), /지금 약속12월 24일 목요일 15:00.*치즈 케이크 1호12월 24일 목요일 17:00, 준비 시간 겹침/);
  await v.type(n('by'), '2');
  assert.equal(v.btn('글 복사').getAttribute('aria-disabled'), 'true', '다시 셈하기 전의 글은 복사하지 못한다');
  await late('17:00');
  assert.match(v.text(), /치즈 케이크 1호12월 24일 목요일 17:00, 전달 시각 겹침/);
  await v.type(n('by'), '0');
  await v.until(() => /1분에서 7일 사이로 적어 주세요/.test(v.text()), '셀 수 없는 시간은 까닭을 말한다');
  await v.type(n('by'), '1');
  await late('16:00');
  await v.click('글 복사');
  assert.match(v.copied[0], /딸기 케이크 1호 작업이 늦어지고 있습니다/);
  const pick = v.all('.wk-pan .wk-b').find(b => /12월 2\d일 .요일 \d\d:\d\d/.test(b.textContent)), [, time] = /(\d\d:\d\d)$/.exec(pick.textContent);
  await v.click(pick);
  assert.deepEqual([v.kick(), v.at(`q:edit:${o.id}|time`).value], ['조건 바꾸기', time], '고른 시각을 넣은 채로 열린다');
  assert.match(v.text(), /바뀌는 것받는 (날|시각)/);
  const [r] = (await rowsOf(s)).filter(x => x.id === o.id);
  assert.deepEqual([r.time, r.amend], ['15:00', null], '누른 것만으로 약속이 바뀌지 않는다');
});

test('거래 명세는 손님 목록에서도 건넨 주문에서도 만들고, 메모와 다른 손님의 것은 들어가지 않는다', async t => {
  const s = shop('bill', FOLDER);
  await seed(s);
  const v = await mount(t, s, { target: { tab: 'data', id: 'people', seq: 1 } }), who = name => v.all('.wk-ev').find(e => e.textContent.startsWith(name)), month = m => v.until(() => v.text().includes(`2026년 ${m}월 거래 명세`) && v.btn('거래 명세 복사').getAttribute('aria-disabled') !== 'true', `${m}월의 것을 만든다`);
  await v.click([...who('동네 꽃집').querySelectorAll('button')].find(b => b.textContent === '거래 명세'));
  await month(12);
  await v.type('bill:동네 꽃집|month', '2026-11');
  await month(11);
  await v.click('거래 명세 복사');
  assert.match(v.copied[0], /^2026년 11월 거래 명세[\s\S]*모두 2건, 156,000원/);
  assert.doesNotMatch(v.copied[0], /리본|회사 간식|24,000/);
  const done = (await rowsOf(s)).find(r => r.code === '동네 꽃집' && r.done === '2026-12-08');
  again(v, { tab: 'orders', id: done.id, seq: 2 });
  await v.until(() => v.kick() === '건넨 주문', '건넨 주문을 연다');
  await more(v, '거래 명세와 월말 정산');
  await month(12);
  await v.click('거래 명세 복사');
  assert.match(v.copied[1], /모두 1건, 78,000원/, '주문에서 열면 그 주문을 건넨 달이다');
});

test('지난 주문은 서른 건까지 세우고 더 보기로 편다. 접힌 주문을 밖에서 누르면 모두 펴서 보인다', async t => {
  const s = shop('past'), o = await booked(s);
  s.to(24, 16);
  await s.daily('ledger', { ...ref(o), op: 'deliver', date: '2026-12-24', rest: true });
  const day = n => new Date(Date.UTC(2026, 11, 24 - n)).toISOString().slice(0, 10), fill = async p => {
    const a = await p, m = a.model;
    if (m) { const [r] = m.daily.ledger.rows, [b] = m.orders; for (let i = 1; i < 35; i++) { m.daily.ledger.rows.push({ ...r, id: `past-${i}`, done: day(i) }); m.orders.push({ ...b, id: `past-${i}` }); } }
    return a;
  }, wrap = api => ({ snapshot: () => fill(api.snapshot()), run: a => fill(api.run(a)) });
  const v = await mount(t, s, { wrap }), n = x => x.all('[data-row]').length;
  assert.equal(n(v), 30);
  await v.click('지난 주문 5건 더 보기');
  assert.deepEqual([n(v), v.btn('지난 주문 5건 더 보기')], [35, undefined]);
  const far = await mount(t, s, { wrap, target: { tab: 'orders', id: 'past-34', seq: 1 } });
  assert.deepEqual([n(far), far.root.querySelector('[data-row][aria-current]').dataset.row], [35, 'past-34']);
});

/* ── 견적과 달라진 뒤(2026-12-24) ── */
const COOKIE = { ...CANON, essence: { products: '쿠키', pricing: '쿠키 3,000원;영업시간: 09:00~18:00;최소 준비시간: 1시간;시간당 제작 한도: 30개;휴무일: 일요일' } };
const cookies = (s, over) => booked(s, { item: '쿠키', price: 3000, count: 5, date: '2026-12-22', time: '15:00', ...over });
const paid = (s, o, amount, due = '') => s.daily('ledger', { ...ref(o), op: 'payment', paid: amount, due });
const off = (v, name) => v.btn(name).getAttribute('aria-disabled') === 'true';
const opened = async (t, s, o, more) => { const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 }, ...more }); return { v, row: async () => (await rowsOf(s)).find(r => r.id === o.id) }; };

test('받을 돈이 남은 주문을 다 건넸을 때는 돈도 받았는지에 따라 누를 단추를 갈라 말한다', async t => {
  const s = shop('both', null, COOKIE), o = await cookies(s), { v } = await opened(t, s, o);
  await more(v, '일부만 건넸어요');
  await v.type(`partly:${o.id}|q0`, '5');
  const [, both, only] = /모두 건네셨으면 이 칸을 닫고 돈도 받으셨으면 「([^」]+)」를, 아직이면 「([^」]+)」를 눌러 주세요/.exec(v.text());
  assert.deepEqual([both, only], ['15,000원 받고 건넸어요', '건네기만 했어요']);
  assert.ok(v.btn(both) && v.btn(only), '짚은 이름의 단추가 둘 다 서 있다');
});
test('일부만 건네면 남은 수량이 다음 약속으로 서고, 남은 것을 안 하기로 하면 더 받은 돈을 돌려드렸는지 본 뒤 끝낸다', async t => {
  const s = shop('pieces', null, COOKIE), o = await cookies(s);
  await paid(s, o, 15000);
  const { v, row } = await opened(t, s, o), at = k => `partly:${o.id}|${k}`;
  await more(v, '일부만 건넸어요');
  assert.deepEqual([v.document.activeElement.dataset.f, off(v, '일부만 건넸다고 적기'), v.at(at('next')).value, v.at(at('time')).value], [at('q0'), true, '2026-12-23', '15:00']);
  await v.type(at('q0'), '6');
  assert.match(v.text(), /5개까지 적을 수 있습니다/);
  await v.type(at('q0'), '5');
  const [, whole] = /모두 건네셨으면 이 칸을 닫고 「([^」]+)」를 눌러 주세요/.exec(v.text());
  assert.ok(v.btn(whole), '짚은 이름의 단추가 정말 서 있다');
  await v.type(at('q0'), '2');
  assert.match(v.text(), /2개를 건네고 3개가 남습니다\. 내일 다시 알려 드립니다/);
  await v.click('일부만 건넸다고 적기');
  assert.match(v.toast(), /2개를 건넸다고 적었습니다\. 남은 3개는 내일 다시 알려 드립니다/);
  let r = await row();
  assert.deepEqual([r.left, r.date, r.time, r.parts.map(p => [p.date, p.qty]), r.step, r.paid], [3, '2026-12-23', '15:00', [['2026-12-22', [2]]], 'booked', 15000]);
  assert.match(v.text(), /앞서 2개를 건넸고 3개가 남았습니다/);
  assert.match(v.text(), /이미 건넨 수량의 가격은 그대로 두고, 남은 수량의 조건은 「남은 수량 변경 견적」/);
  assert.doesNotMatch(v.text(), /조건을 바꾸거나 취소할 수 없습니다/);
  await v.click('되돌리기');
  assert.deepEqual([(await row()).parts, (await row()).goods[0].left], [[], 5], '바로 앞에 적은 것은 되돌린다');
  await more(v, '일부만 건넸어요');
  await v.type(at('q0'), '2');
  await v.click('일부만 건넸다고 적기');
  assert.equal([...v.all('button')].some(b => ['조건 바꾸기', '주문 취소'].includes(b.textContent)), false);
  await more(v, '남은 것은 안 하기로 했어요');
  assert.match(v.text(), /남은 3개를 하지 않고 이 주문을 끝냅니다/);
  assert.equal(v.at(`restOff:${o.id}|amount`).value, '6,000', '건넨 만큼의 값을 채워 둔다');
  assert.match(v.text(), /받은 15,000원 가운데 9,000원을 돌려드려야 합니다/);
  assert.equal(off(v, '남은 것 없이 끝내기'), true, '돌려드렸는지 확인하기 전에는 끝내지 않는다');
  await v.type(`restOff:${o.id}|back`, true);
  await v.type(`restOff:${o.id}|amount`, '5000');
  assert.deepEqual([v.at(`restOff:${o.id}|back`).checked, off(v, '남은 것 없이 끝내기')], [false, true], '금액을 바꾸면 돌려드린 돈을 다시 확인한다');
  await v.type(`restOff:${o.id}|amount`, '6000');
  await v.type(`restOff:${o.id}|back`, true);
  await v.click('남은 것 없이 끝내기');
  r = await row();
  assert.deepEqual([r.step, r.amount, r.paid, r.goods[0].left, r.closed.refund, v.kick()], ['done', 6000, 6000, 3, 9000, '건넨 주문']);
  await v.click('되돌리기');
  assert.deepEqual([(await row()).amount, (await row()).paid, (await row()).closed], [15000, 15000, null], '끝낸 것도 바로 되돌린다');
});

test('건넨 것 가운데 일부를 환불하면 받은 돈과 주문 금액이 함께 줄고, 되돌리면 그대로 돌아온다', async t => {
  const s = shop('back', null, COOKIE), o = await cookies(s);
  await s.daily('ledger', { ...ref(o), op: 'deliver', date: '2026-12-22', rest: true });
  const { v, row } = await opened(t, s, o), at = k => `giveBack:${o.id}|${k}`;
  await more(v, '일부 환불했어요');
  assert.deepEqual([v.at(at('qty')).value, v.at(at('amount')).value], ['1', '3,000']);
  await v.type(at('qty'), '2');
  assert.equal(v.at(at('amount')).value, '6,000', '수량을 바꾸면 그만큼의 값을 다시 채운다');
  await v.type(at('amount'), '6001');
  assert.match(v.text(), /돌려드린 돈은 1원에서 6,000원 사이로 적어 주세요/);
  await v.type(at('amount'), '5000');
  assert.match(v.text(), /받은 돈은 10,000원, 이 주문의 금액은 10,000원이 됩니다/);
  await v.click('환불했다고 적기');
  assert.match(v.toast(), /5,000원 돌려드렸다고 적었습니다/);
  let r = await row();
  assert.deepEqual([r.amount, r.paid, r.returns.map(x => [x.item, x.qty, x.amount]), r.returnable[0].qty], [10000, 10000, [['쿠키', 2, 5000]], 3]);
  await v.click('되돌리기');
  r = await row();
  assert.deepEqual([r.amount, r.paid, r.returns], [15000, 15000, []]);
});

test('취소하기 전에 이미 쓴 돈까지 견주어 보고, 그 셈은 장부에 남지 않는다', async t => {
  const s = shop('loss'), o = await booked(s);
  await paid(s, o, 20000, '2026-12-24');
  const { v, row } = await opened(t, s, o), at = k => `cancel:${o.id}|${k}`;
  await more(v, '주문 취소');
  assert.equal(off(v, '주문 취소하기'), true, '돌려드린 돈을 적기 전에는 취소하지 않는다');
  await v.click('이미 쓴 돈이 있으면 얼마가 남는지 보기');
  await v.type(at('back'), '10000');
  await v.type(at('spent'), '30,000원');
  await v.type(at('saved'), '5000');
  assert.match(v.text(), /15,000원 손해입니다\. 받은 돈이 이미 쓴 돈보다 5,000원 적어서, 돌려드리지 않아도 손해가 납니다/);
  await v.click('주문 취소하기');
  const r = await row();
  assert.deepEqual([r.step, r.refunded, r.expense ?? null], ['off', 10000, null]);
});

test('바꾼 금액이 이미 받은 돈보다 적으면 견적을 만들 때부터 알리고, 돌려드린 뒤에만 확정한다', async t => {
  const s = shop('less'), o = await booked(s, { count: 2 });
  await paid(s, o, 84000);
  const { v, row } = await opened(t, s, o);
  await more(v, '조건 바꾸기');
  await v.type(`q:edit:${o.id}|count`, '1');
  assert.match(v.text(), /돌려드릴 돈42,000원, 손님이 승낙한 뒤에/);
  await v.click('바뀐 견적 만들기');
  await v.click('바꾼 견적 글 복사');
  await v.click('이대로 하겠대요');
  assert.match(v.text(), /바꾼 금액보다 42,000원을 더 받으셨습니다/);
  assert.equal((await row()).amount, 84000, '고르기 전에는 바뀌지 않는다');
  await v.click('42,000원 돌려드렸어요, 예약 확정');
  let r = await row();
  assert.deepEqual([r.amount, r.count, r.paid, r.amend, r.step], [42000, 1, 42000, null, 'booked']);
  await v.click('되돌리기');
  r = await row();
  assert.deepEqual([r.amount, r.paid, r.amend.amount], [84000, 84000, 42000]);
});

test('한 번에 받은 돈은 주문에서도 돈 탭에서도 나눠 적고, 되돌리면 모두 함께 돌아온다', async t => {
  const s = shop('share'), a = await booked(s), b = await booked(s, { date: '2026-12-26' }), alone = await booked(s, { date: '2026-12-28' });
  await s.daily('ledger', { op: 'customer', code: '회사 간식', memo: '', edit: false });
  for (const o of [a, b]) await s.daily('ledger', { ...ref(o), op: 'link', code: '회사 간식' });
  const { v } = await opened(t, s, b), sums = async () => (await rowsOf(s)).map(r => r.paid);
  await more(v, '여러 주문 돈을 한 번에 받았어요');
  assert.deepEqual([v.head(), v.document.activeElement.dataset.f, off(v, '이렇게 나눠 적기')], ['한 번에 받은 돈 나눠 적기', 'm:collect|amount', true]);
  await v.type('m:collect|amount', '60,000원');
  assert.deepEqual([a, b].map(o => v.at(`m:collect|s:${o.id}`).value), ['42,000', '18,000'], '받을 날이 이른 주문부터 채운다');
  assert.equal(off(v, '이렇게 나눠 적기'), true, '받은 돈을 적지 않은 주문이 있으면 확인부터 받는다');
  await v.type('m:collect|sure', true);
  await v.click('이렇게 나눠 적기');
  assert.match(v.toast(), /60,000원을 주문 2건에 나눠 적었습니다/);
  assert.deepEqual(await sums(), [42000, 18000, null]);
  await v.click('되돌리기');
  assert.deepEqual(await sums(), [null, null, null]);
  again(v, { tab: 'orders', id: alone.id, seq: 3 });
  await v.click('더 하기');
  assert.equal(v.btn('여러 주문 돈을 한 번에 받았어요'), undefined, '손님을 적지 않은 주문에는 서지 않는다');
});

test('한 번에 받은 돈을 주문마다 고쳐 나눈 뒤 그 손님의 주문에서 다시 열어도 적던 것이 그대로다. 다른 손님으로 넘어가면 새로 나눈다', async t => {
  const s = shop('share2'), a = await booked(s), b = await booked(s, { date: '2026-12-26' }), x = await booked(s, { date: '2026-12-28' }), y = await booked(s, { date: '2026-12-29' });
  for (const [code, list] of [['가 손님', [a, b]], ['나 손님', [x, y]]]) { await s.daily('ledger', { op: 'customer', code, memo: '', edit: false }); for (const o of list) await s.daily('ledger', { ...ref(o), op: 'link', code }); }
  const v = await mount(t, s, { target: { tab: 'money', id: 'collect', seq: 1 } }), split = list => list.map(o => v.at(`m:collect|s:${o.id}`)?.value), first = v.at('m:collect|code').value === '가 손님' ? [a, b] : [x, y], rest = first[0] === a ? [x, y] : [a, b];
  await v.type('m:collect|amount', '60000');
  await v.type(`m:collect|s:${first[0].id}`, '30000');
  await v.type(`m:collect|s:${first[1].id}`, '30000');
  await v.type('m:collect|sure', true);
  again(v, { tab: 'orders', id: first[1].id, seq: 2 });
  await more(v, '여러 주문 돈을 한 번에 받았어요');
  assert.deepEqual([split(first), v.at('m:collect|sure').checked], [['30,000', '30,000'], true], '같은 손님이면 고친 대로 둔다');
  // 그 손님의 돈을 주문에서 다 적으면 목록에서 빠진다
  for (const o of first) await s.daily('ledger', { ...ref(o), op: 'deposit', amount: 42000, due: '', verifiedEmpty: true });
  again(v, { tab: 'money', id: 'collect', seq: 3 });
  await v.until(() => split(rest).every(Boolean), '다음 손님의 주문으로 새로 나눈다');
  assert.deepEqual([split(rest), v.at('m:collect|sure').checked], [['42,000', '18,000'], false], '앞 손님에게 켠 확인은 남지 않는다');
});

test('발주 직후에도 준비일을 지나 도착하는 재료는 부족하다고 안내한다', async t => {
  const s = shop('late-supply', { 원가: '메뉴,재료,단위,사용수량,매입수량,매입금액\n딸기 케이크 1호,딸기,g,100,100,3000\n', 재고: '재료,단위,현재고\n딸기,g,0\n' });
  await s.run({ action: 'connect' });
  await booked(s, { date: '2026-12-26', time: '11:00' });
  const v = await mount(t, s, { target: { tab: 'data', id: 'stock', seq: 1 } });
  await v.click('주문했어요');
  await v.type('d:buy:딸기|eta', '2026-12-30');
  assert.match(v.text(), /준비할 주문에는 늦습니다/);
  await v.click('주문했다고 적기');
  const stock = (await s.studio('open')).model.daily.growth.stock;
  assert.equal(stock.purchases[0].eta, '2026-12-30');
  assert.equal(stock.risks[0].short, '100g');
  assert.match(v.text(), /딸기 100g 부족/);
  assert.doesNotMatch(v.toast(), /올 때까지 살 재료에서 뺍니다/);
  assert.match(v.toast(), /제때|준비일|필요한 날|도착일|도착하는 양/);
});

test('모자란 재료를 주문했다고 적으면 살 양에서 빠지고, 받은 것은 재고표에 옮겨 적기 전까지 더해서 셈한다', async t => {
  const s = shop('stock', { 원가: '메뉴,재료,단위,사용수량,매입수량,매입금액\n딸기 케이크 1호,생크림,g,600,500,6000\n', 재고: '재료,단위,현재고\n생크림,g,500\n' });
  await s.run({ action: 'connect' });
  await booked(s);
  const v = await mount(t, s, { target: { tab: 'data', id: 'stock', seq: 1 } }), stock = async () => (await s.studio('open')).model.daily.growth.stock;
  assert.match(v.text(), /사야 할 재료 1가지, 모두 6,000원생크림500g 사기 \(1묶음, 6,000원\)500g 있음, 600g 필요/);
  await v.click('주문했어요');
  assert.deepEqual([v.at('d:buy:생크림|qty').value, v.at('d:buy:생크림|eta').value, v.document.activeElement.dataset.f], ['500', '2026-12-23', 'd:buy:생크림|qty']);
  await v.click('주문했어요');
  assert.equal(v.at('d:buy:생크림|qty'), null, '같은 단추를 다시 누르면 닫힌다');
  await v.click('주문했어요');
  await v.type('d:buy:생크림|qty', '700');
  await v.click('주문했어요');
  await v.click('주문했어요');
  assert.equal(v.at('d:buy:생크림|qty').value, '700', '닫았다 열어도 적던 양이 남는다');
  await v.type('d:buy:생크림|qty', '500');
  await v.click('주문했다고 적기');
  assert.match(v.toast(), /생크림 500g을 주문한 것으로 적었습니다\. 올 때까지 살 재료에서 뺍니다/);
  assert.match(v.text(), /받아 둔 주문에 모자란 재료가 없습니다[\s\S]*주문한 재료생크림 500g내일 오기로 함/);
  await v.click('보냈대요');
  assert.equal((await stock()).purchases[0].state, 'shipping');
  await v.click('받았어요');
  assert.match(v.text(), /받은 만큼 재고표에도 적으셨나요/);
  assert.ok(v.key('Escape') && !/재고표에도 적으셨나요/.test(v.text()), 'Esc는 되묻는 자리부터 닫는다');
  await v.click('받았어요');
  await v.click('아직이요');
  assert.match(v.text(), /오늘 받음, 재고표에 아직 안 적음/);
  await v.click('재고표에 적었어요');
  assert.equal((await stock()).purchases[0].state, 'posted');
  await v.click('되돌리기');
  assert.equal((await stock()).purchases[0].state, 'received', '잘못 누른 것은 되돌린다');
});

test('장부 사본은 한 번만 읽어 오고, 고른 때로 되돌리면 그 뒤에 적은 것이 사라지되 새로 받은 문의는 남는다', async t => {
  const s = shop('copy'), o = await make(s), calls = [], v = await mount(t, s, { wrap: api => ({ ...api, run: a => { if (/"op":"backups"/.test(a.payload || '')) calls.push(a.revision); return api.run(a); } }), target: { tab: 'orders', id: 'new', seq: 1 } });
  await v.type('q:new|text', '초코 케이크 문의', true);
  again(v, { tab: 'data', id: 'backup', seq: 2 });
  await v.until(() => /남겨 둔 사본/.test(v.text()), '사본 목록이 선다');
  await pause(120);
  assert.equal(calls.length, 1, '목록을 끝없이 다시 읽지 않는다');
  await v.click('지금 사본 만들기');
  await v.until(() => /직접 만든 사본, 주문 1건/.test(v.text()), '방금 만든 사본이 목록에 선다');
  await s.daily('ledger', { ...ref(o), op: 'sent' });
  await s.studio('accept', { ...ref(o), manual: true });
  assert.equal((await rowsOf(s))[0].confirmed, true);
  again(v, { tab: 'data', id: 'backup', seq: 3 });
  const line = () => v.all('.wk-ev').find(x => /직접 만든 사본/.test(x.textContent));
  await v.until(line, '사본 목록이 다시 선다');
  await v.click(line().querySelector('button'));
  assert.match(v.text(), /그 뒤에 적은 주문과 받은 돈, 휴대폰에서 적은 답은 사라집니다/);
  assert.equal(v.go(), null, '되돌릴지 묻는 동안에는 노란 단추가 없다');
  await v.click('이때로 되돌리기');
  assert.match(v.toast(), /장부를 되돌렸습니다/);
  assert.equal((await rowsOf(s))[0].confirmed, false);
  await v.until(() => /되돌리기 바로 앞/.test(v.text()), '되돌리기 앞의 장부도 사본으로 남는다');
  again(v, { tab: 'orders', id: 'new', seq: 4 });
  assert.equal(v.at('q:new|text').value, '초코 케이크 문의');
});

test('자료에서 되묻던 것과 연 칸은 그 일이 끝나면 함께 닫히고, 사본을 찾지 못하면 다시 찾을 수 있다', async t => {
  const s = shop('tidy', { 원가: '메뉴,재료,단위,사용수량,매입수량,매입금액\n딸기 케이크 1호,생크림,g,600,500,6000\n' });
  let broken = true;
  await s.run({ action: 'connect' });
  await booked(s);
  const v = await mount(t, s, { wrap: api => ({ ...api, run: x => (broken && /"op":"backups"/.test(x.payload || '') ? Promise.resolve({ ok: false, code: 'VALUE', message: '사본을 읽지 못했습니다.' }) : api.run(x)) }), target: { tab: 'data', id: 'stock', seq: 1 } });
  // 재고를 고쳐 살 것이 없어지면, 열어 둔 주문 칸이 사라지고 노란 단추가 돌아온다
  await v.type('d:stock|text', '생크림, 500, g');
  await v.click('읽기');
  await v.click('고른 1가지로 저장');
  await v.click('주문했어요');
  assert.equal(v.go().textContent, '주문했다고 적기');
  await v.type('d:stock|text', '생크림, 5000, g');
  await v.click('읽기');
  assert.match(v.text(), /1줄을 읽었습니다\. 이미 있던 1가지는 새로 읽은 값으로 바꿨습니다/, '같은 재료를 새 수량으로 적으면 앞의 줄을 대신한다');
  await v.click('고른 1가지로 저장');
  assert.deepEqual([v.root.querySelector('[data-pan="buy"]'), v.go()?.textContent], [null, '읽기']);
  // 손님을 지우면 그 손님을 고치던 칸도 닫힌다
  await s.daily('ledger', { op: 'customer', code: '단골 01', memo: '초 두 개', edit: false });
  await s.daily('ledger', { op: 'customer', code: '단골 02', memo: '', edit: false });
  again(v, { tab: 'data', id: 'people', seq: 2 });
  const line = name => v.all('.wk-ev').find(x => x.textContent.startsWith(name)), press = (name, label) => v.click([...line(name).querySelectorAll('button')].find(b => b.textContent === label));
  await v.until(() => line('단골 01'), '손님 목록');
  await press('단골 01', '고치기');
  await press('단골 01', '지우기');
  await v.click('정말 지우기');
  assert.deepEqual([line('단골 01'), v.root.querySelector('[data-pan]')], [undefined, null]);
  await s.daily('ledger', { op: 'customer', code: '단골 01', memo: '', edit: false });
  again(v);
  await v.until(() => line('단골 01'), '다시 적은 손님');
  assert.equal(v.btn('정말 지우기'), undefined, '같은 이름으로 다시 적어도 지울지 묻는 채로 서지 않는다');
  // 사본
  again(v, { tab: 'data', id: 'backup', seq: 3 });
  await v.until(() => v.btn('사본 다시 찾기') && /사본을 읽지 못했습니다/.test(v.text()), '까닭과 함께 다시 찾는 단추가 선다');
  broken = false;
  await v.click('사본 다시 찾기');
  await v.until(() => /남겨 둔 사본/.test(v.text()), '다시 찾는다');
  assert.equal(v.btn('사본 다시 찾기'), undefined);
  // 폴더
  again(v, { tab: 'data', id: 'folder', seq: 4 });
  await v.click('연결 끊기');
  assert.match(v.text(), /적어 둔 주문과 돈은 그대로 남습니다/);
  await v.click('연결 끊기');
  await v.until(() => v.btn('쓰던 폴더 고르기'), '연결을 끊는다');
  assert.doesNotMatch(v.text(), /적어 둔 주문과 돈은 그대로 남습니다/);
  await v.click('쓰던 폴더 고르기');
  await v.until(() => v.btn('다시 읽기'), '다시 연결한다');
  assert.equal(v.btn('그대로 두기'), undefined);
});

test('한 번에 저장하는 버튼은 고른 뒤에 사라진 것을 빼고 번호를 매기고 저장한다', async t => {
  const s = shop('recipe', FOLDER);
  let gone = '';
  await seed(s);
  const hide = r => (gone && r.data?.cards ? { ...r, data: { ...r.data, cards: r.data.cards.filter(x => x.kind !== gone) } } : r), v = await mount(t, s, { wrap: api => ({ snapshot: async () => hide(await api.snapshot()), run: async a => hide(await api.run(a)) }), target: { tab: 'routine', id: 'new-recipe', seq: 1 } }), picks = () => v.all('.wk-pk'), nums = () => picks().map(b => b.querySelector('.wk-nm').textContent);
  await v.until(() => picks().length > 1, '묶을 것이 둘 이상');
  const names = picks().map(b => b.textContent);
  await v.click(picks()[0]);
  await v.click(picks()[1]);
  assert.deepEqual(nums().slice(0, 2), ['1', '2']);
  gone = Object.entries(KIND_LABELS).find(([, label]) => label === names[0])[0];
  again(v);
  await v.until(() => picks().length === names.length - 1, '하나가 사라진다');
  assert.equal(nums()[0], '1', '남은 것이 첫째가 된다');
  await v.type('r:recipe|name', '월말에 보낼 것');
  await v.click(picks()[0]);
  assert.equal(off(v, '이 버튼 만들기'), true, '고른 것이 없으면 만들지 않는다');
  await v.click(picks()[0]);
  await v.click('이 버튼 만들기');
  assert.deepEqual((await s.api.snapshot()).data.recipes.at(-1).kinds, [Object.entries(KIND_LABELS).find(([, label]) => label === names[1])[0]]);
});

test('월말 정산은 빠진 기록이 있으면 복사하지 못하고, 읽지 못하면 까닭과 함께 다시 만들 수 있다', async t => {
  const s = shop('close'), a = await booked(s, { date: '2026-12-22', time: '15:00' });
  let broken = false;
  await s.daily('ledger', { op: 'customer', code: '회사 간식', memo: '', edit: false });
  await s.daily('ledger', { ...ref(a), op: 'link', code: '회사 간식' });
  await s.daily('ledger', { ...ref(a), op: 'deliver', date: '2026-12-22' });
  const v = await mount(t, s, { wrap: api => ({ ...api, run: x => (broken && /"op":"(statement|monthEnd)"/.test(x.payload || '') ? Promise.resolve({ ok: false, code: 'VALUE', message: '정산할 기록을 읽지 못했습니다.' }) : api.run(x)) }), target: { tab: 'data', id: 'people', seq: 1 } }), kind = '회사 간식|kind';
  await v.click('거래 명세');
  await v.until(() => v.btn('거래 명세 복사') && !off(v, '거래 명세 복사'), '거래 명세를 만든다');
  await v.type(`bill:${kind}`, 'monthEnd');
  await v.until(() => /아직 보낼 수 없습니다/.test(v.text()), '빠진 기록을 알린다');
  assert.equal(off(v, '월말 정산 복사'), true);
  broken = true;
  await v.type(`bill:${kind}`, 'statement');
  await v.until(() => /정산할 기록을 읽지 못했습니다/.test(v.text()), '까닭을 말한다');
  assert.equal(off(v, '거래 명세 복사'), true);
  broken = false;
  await s.daily('ledger', { ...ref(a), op: 'correct', paid: 42000, due: '', reason: '받은 돈을 늦게 적음' });
  await v.click('다시 만들기');
  await v.until(() => !off(v, '거래 명세 복사'), '다시 만든다');
  again(v);
  await v.type(`bill:${kind}`, 'monthEnd');
  await v.until(() => !off(v, '월말 정산 복사'), '다 적으면 월말 정산도 보낼 수 있다');
  await v.click('월말 정산 복사');
  assert.match(v.copied[0], /42,000원/);
});

test('많이 사시면 깎아 드리는 견적은 되묻지 않고 만들고, 얼마 남는지는 누를 때만 셈해 견적에 넣지 않는다', async t => {
  const s = shop('tier'), v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } }), q = k => `q:new|${k}`;
  for (const [k, x] of [['item', '딸기 케이크 1호'], ['count', '2'], ['date', '2026-12-24'], ['time', '15:00']]) await v.type(q(k), x);
  await v.click('얼마 남는지 보기');
  assert.match(v.text(), /들어갈 비용과 걸릴 시간을 적으면 얼마가 남는지 보여 드립니다/);
  await v.type(q('cost'), '30000');
  assert.match(v.text(), /비용을 빼고 남는 돈54,000원/);
  await v.click('할인, 조건, 시안 더 적기');
  await v.type(q('cut'), true);
  await v.type(q('cutMin'), '2');
  await v.type(q('cutPrice'), '40000');
  assert.match(v.text(), /합계 80,000원/);
  assert.match(v.text(), /비용을 빼고 남는 돈50,000원/, '깎은 값으로 다시 셈한다');
  await v.click('견적 만들기');
  assert.equal(v.kick(), '아직 안 보낸 견적');
  await v.click('견적 글 복사');
  assert.match(v.copied[0], /80,000원입니다\.\n2개부터 깎아 드리는 가격으로 셈했습니다\./);
  assert.doesNotMatch(v.copied[0], /30,000|50,000/);
  const [r] = await rowsOf(s);
  assert.deepEqual([r.amount, r.expense ?? null], [80000, null]);
  await more(v, '조건 바꾸기');
  await v.type(`q:edit:${r.id}|count`, '1');
  assert.match(v.text(), /바뀌는 것[\s\S]*금액80,000원에서 42,000원으로/, '정한 수량보다 적으면 원래 값이다');
});

/* ── 두 번째 검수에서 나온 것(2026-12-24) ── */
test('읽거나 저장하는 동안 더 적은 글은 사라지지 않는다', async t => {
  const s = shop('typing'), held = [];
  let hold = false;
  const v = await mount(t, s, { wrap: api => ({ ...api, run: async a => { if (hold && /"cmd":"(capture|daily)"/.test(a.payload || '')) { await new Promise(go => held.push(go)); if (/"cmd":"capture"/.test(a.payload)) return { ok: true, revision: a.revision, response: { text: '초 1,000원' } }; } return api.run(a); } }), target: { tab: 'data', id: 'prices', seq: 1 } }), text = () => v.at('d:prices|text').value;
  await v.type('d:prices|text', '미니 케이크 18,000원');
  hold = true;
  v.btn('읽기').click();
  await v.until(() => held.length, '읽기를 보낸다');
  await v.type('d:prices|text', '미니 케이크 18,000원\n타르트 6,000원');
  hold = false;
  held.shift()();
  await v.idle();
  await v.until(() => /가운데/.test(v.text()), '읽은 줄이 선다');
  assert.match(text(), /타르트 6,000원/, '읽는 동안 더 적은 줄이 남는다');
});

test('손으로 고친 칸은 새로 붙인 글보다 앞세우되 지켰다고 말하고, 지워서 빈 칸에 짐작으로 채운 값은 다음 글에서 새로 읽는다', async t => {
  const v = await mount(t, shop('keep-own')), at = k => v.at(`q:new|${k}`).value, when = () => [at('date'), at('time')];
  const paste = async (text, said) => { await v.type('q:new|text', text, true); await v.until(() => said.test(v.text()), `「${text}」 뒤에 ${said}`); };
  const SAT = '토요일 3시에 딸기 케이크 1호 하나 될까요', FRI = '죄송해요 금요일 2시로 딸기 케이크 1호 하나 부탁드려요';
  for (const [k, value] of [['date', '2026-12-24'], ['time', '11:00'], ['date', ''], ['time', '']]) await v.type(`q:new|${k}`, value);
  await paste(SAT, /12월 26일 토요일, 15:00로 읽었습니다/);
  assert.deepEqual(when(), ['2026-12-26', '15:00']);
  await paste(FRI, /12월 25일 금요일, 14:00로 읽었습니다/);
  assert.deepEqual(when(), ['2026-12-25', '14:00'], '적었다가 지운 칸은 손으로 적은 칸이 아니다');
  await v.type('q:new|time', '15:30');
  await paste(SAT, /12월 26일 토요일로 읽었습니다\. 날짜는 짐작한 것이니 맞는지 봐 주세요\. 시각은 직접 적으신 값을 그대로 두었습니다/);
  assert.deepEqual(when(), ['2026-12-26', '15:30']);
  await paste('금요일 3시 반에 딸기 케이크 1호 하나 될까요', /12월 25일 금요일로 읽었습니다/);
  assert.doesNotMatch(v.text(), /직접 적으신 값/, '글과 같은 값이면 지켰다고 할 것이 없다');
  // 글이 때를 말했는데 하나로 정하지 못했을 때도 말없이 두지 않는다. 7시는 아침인지 저녁인지 모르고, 2시나 4시는 둘이다
  for (const say of ['토요일 7시로', '토요일 2시나 4시에', '토요일 4시 전에']) {
    await paste(`죄송해요 ${say} 딸기 케이크 1호 하나 부탁드려요`, /12월 26일 토요일로 읽었습니다\. (?:수량과 )?날짜는 짐작한 것이니 맞는지 봐 주세요\. 시각은 직접 적으신 값을 그대로 두었습니다/);
    assert.deepEqual(when(), ['2026-12-26', '15:30'], say);
    await paste('금요일 3시 반에 딸기 케이크 1호 하나 될까요', /12월 25일 금요일, 15:30로 읽었습니다|12월 25일 금요일로 읽었습니다/);
  }
  await v.click('되는 시간 보기');
  await v.click(v.all('.wk-pan .wk-lk')[0]);
  const took = when();
  await paste('토요일 4시에 딸기 케이크 1호 하나 찾으러 갈게요', /날짜, 시각은 직접 적으신 값을 그대로 두었습니다/);
  assert.deepEqual(when(), took, '「되는 시간 보기」에서 고른 때도 말없이 두지 않는다');
});

test('다시 연 칸은 늘 처음 모습이고, 손대지 않은 칸은 그사이 바뀐 값으로 새로 채운다. 같은 단추로 닫힌다', async t => {
  const s = shop('fresh'), o = await booked(s), { v } = await opened(t, s, o), at = k => `fix:${o.id}|${k}`;
  await s.daily('growth', { ...ref(o), op: 'revision', free: 2, price: 5000 });
  again(v);
  await v.until(() => /그냥/.test(v.text()), '정한 기준이 보인다');
  const rework = () => v.root.querySelector('[data-pan="revision"]');
  await more(v, '수정 요청 적기');
  const first = rework().textContent;
  await v.click('기준 바꾸기');
  assert.notEqual(rework().textContent, first);
  await v.click('돌아가기');
  assert.equal(rework().textContent, first);
  await v.click('기준 바꾸기');
  await more(v, '수정 요청 적기');
  assert.equal(rework(), null, '같은 단추를 다시 누르면 닫힌다');
  await more(v, '수정 요청 적기');
  assert.equal(rework().textContent, first, '다시 열면 처음 모습부터 보인다');
  // 받은 돈: 열어만 보고 닫은 칸과, 고쳐 적다 닫은 칸
  await paid(s, o, 20000, '2026-12-24');
  again(v);
  await v.until(() => /받은 돈20,000원/.test(v.text()), '받은 돈이 보인다');
  await more(v, '받은 돈 고치기');
  assert.deepEqual([v.at(at('paid')).value, v.document.activeElement.dataset.f], ['20,000', at('paid')]);
  await v.click('닫기');
  await paid(s, o, 30000, '2026-12-24');
  again(v);
  await v.until(() => /받은 돈30,000원/.test(v.text()), '다른 데서 더 적은 돈이 보인다');
  await more(v, '받은 돈 고치기');
  assert.equal(v.at(at('paid')).value, '30,000', '손대지 않은 칸은 지금 값으로 채운다');
  await v.type(at('paid'), '7000');
  await v.click('닫기');
  await more(v, '받은 돈 고치기');
  assert.equal(v.at(at('paid')).value, '7,000', '손으로 적은 값은 닫았다 열어도 남는다');
});

test('길게 누른 Ctrl Enter는 한 번만 저장하고, 좁은 화면에서 목록만 보일 때는 보이지 않는 단추를 누르지 않는다', async t => {
  const s = shop('held'), o = await make(s), sent = [], { v } = await opened(t, s, o, { wrap: api => ({ ...api, run: a => { if (/"cmd":"(daily|issue|accept)"/.test(a.payload || '')) sent.push(a.payload); return api.run(a); } }) });
  assert.ok(v.key('Enter', { ctrlKey: true, repeat: true }), '길게 누른 키는 삼킨다');
  await pause(20);
  assert.deepEqual([v.copied.length, sent.length], [0, 0]);
  assert.ok(v.key('Enter', { ctrlKey: true }));
  await v.idle();
  assert.equal(v.copied.length, 1);
  Object.defineProperty(v.root, 'clientWidth', { get: () => 500 });
  again(v);
  v.document.activeElement?.blur?.();
  await v.click('목록');
  const before = v.copied.length;
  assert.equal(v.key('Enter', { ctrlKey: true }), false, '목록만 보이면 받지 않는다');
  await pause(20);
  assert.equal(v.copied.length, before);
});

test('저장하는 사이에 계정이 바뀌면 앞 계정의 답을 새 계정의 화면에 적지 않는다', async t => {
  const s = shop('late'), o = await booked(s);
  let go = null, hold = false;
  const { v } = await opened(t, s, o, { wrap: api => ({ ...api, run: async a => { const r = await api.run(a); if (hold && /"cmd":"daily"/.test(a.payload || '')) await new Promise(x => { go = x; }); return r; } }) });
  hold = true;
  v.go().click();
  await v.until(() => go, '저장을 보낸다');
  hold = false;
  v.room.show({ account: 'qa-other' });
  await v.until(() => v.root.querySelector('.wk-hd'), '새 계정의 방이 열린다');
  go();
  await pause(40);
  assert.deepEqual([v.toast(), v.root.hasAttribute('aria-busy')], ['', false]);
});

test('옮겨 올 수 없는 폴더에는 단추를 세우지 않고, 손님 수와 적자는 사실대로 적는다', async t => {
  const s = shop('truth'), o = await booked(s), fill = async p => { const a = await p; if (a.model) a.model.elsewhere = [{ key: 'x1', count: 3, bring: false }]; return a; };
  await s.daily('ledger', { op: 'customer', code: '단골 01', memo: '', edit: false });
  await s.daily('ledger', { op: 'customer', code: '단골 02', memo: '', edit: false });
  await s.daily('growth', { ...ref(o), op: 'cost', material: 50000, minutes: 0, revision: 0, hour: 0, extra: 0 });
  const v = await mount(t, s, { wrap: api => ({ snapshot: () => fill(api.snapshot()), run: a => fill(api.run(a)) }), target: { tab: 'data', id: 'elsewhere', seq: 1 } });
  assert.equal(v.btn('이 폴더로 옮겨 오기'), undefined);
  assert.match(v.text(), /지금 폴더에 이미 적어 둔 것이 있어 옮겨 올 수 없습니다/);
  assert.match(v.row('손님').textContent, /2명/);
  again(v, { tab: 'money', id: 'profit', seq: 2 });
  assert.match(v.text(), /비용이 8,000원 더 들었습니다/);
  assert.doesNotMatch(v.text(), /-8,000원이 남습니다/);
});

test('모자란 재료는 살 묶음과 보낼 글까지 보이고, 가격 제안은 누르면 그 가격으로 바로 셈한다', async t => {
  const s = shop('buy'), draft = '안녕하세요. 아래 재료를 언제 받을 수 있는지, 모두 얼마인지 알려 주세요.\n\n생크림 500g 1묶음', fill = async p => {
    const a = await p, g = a.model?.daily.growth;
    if (g) Object.assign(g, { stock: { count: 1, items: [{ name: '생크림', need: '600g', have: '500g', short: '100g', buy: '500g', packs: 1, cost: '6,000원' }, { name: '딸기', need: '200g', have: '1kg', short: null, buy: null, packs: null, cost: null }], missing: [], total: '6,000원', draft },
      pricing: { from: '2026-09-24', lines: [], items: [{ item: '딸기 케이크 1호', price: 42000, cost: 24000, ready: true, reason: '견적 8건 가운데 7건 확정', action: '다음 견적에서 5% 올린 44,100원을 받아 보세요.', tone: '', next: 44100 }, { item: '치즈 케이크 1호', price: 39000, cost: null, ready: false, reason: '', action: '', tone: '', next: null }] } });
    return a;
  };
  await booked(s);
  const v = await mount(t, s, { wrap: api => ({ snapshot: () => fill(api.snapshot()), run: a => fill(api.run(a)) }), target: { tab: 'data', id: 'folder', seq: 1 } });
  assert.match(v.row('재고').textContent, /모자란 재료 1가지/);
  await v.click(v.row('재고'));
  assert.match(v.text(), /사야 할 재료 1가지, 모두 6,000원생크림500g 사기 \(1묶음, 6,000원\)500g 있음, 600g 필요딸기1kg 있음, 200g 필요/);
  await v.click('글 복사');
  assert.equal(v.copied[0], draft);
  await v.click(v.all('[role="tab"]').find(b => b.textContent.startsWith('돈')));
  assert.match(v.row('가격 바꿔 보기').textContent, /가격을 다시 볼 품목 1개/);
  await v.click(v.row('가격 바꿔 보기'));
  assert.match(v.text(), /치즈 케이크 1호는 아직 제안할 만큼 쌓이지 않았습니다/);
  await v.click('셈해 보기');
  assert.match(v.text(), /지금 남는 돈18,000원바꾸면 남는 돈20,100원/);
});

test('정해 둔 급행료는 새 견적에서 급행을 고를 때만 들어가고, 손으로 적은 비율과 옛 주문은 덮지 않는다', async t => {
  const s = shop('rush');
  for (const date of ['2026-12-28', '2026-12-29', '2026-12-30']) await make(s, { date, rush: true, rate: 20 });
  const plain = await make(s);
  await s.studio('rule', { item: '딸기 케이크 1호', rate: 20, enable: true });
  const v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } });
  await v.type('q:new|item', '딸기 케이크 1호');
  assert.equal(v.at('q:new|rate'), null);
  await v.type('q:new|rush', true);
  assert.equal(v.at('q:new|rate').value, '20');
  await v.type('q:new|rate', '35');
  await v.type('q:new|text', '딸기 케이크 1호 2개 12월 24일 오후 4시', true);
  await v.until(() => v.at('q:new|count').value === '2', '문의를 읽는다');
  assert.equal(v.at('q:new|rate').value, '35');
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: plain.id, seq: 2 } });
  await v.click(v.btn('더 하기'));
  await v.click('조건 바꾸기');
  await v.type(`q:edit:${plain.id}|rush`, true);
  assert.equal(v.at(`q:edit:${plain.id}|rate`).value, '', '바꾸는 주문의 급행료는 사장님이 직접 적는다');
});

test('급행료를 지우면 지운 채로 두고, 급행을 다시 고르면 정해 둔 급행료를 넣는다', async t => {
  const s = shop('rate');
  for (const date of ['2026-12-28', '2026-12-29', '2026-12-30']) await make(s, { date, rush: true, rate: 20 });
  await s.studio('rule', { item: '딸기 케이크 1호', rate: 20, enable: true });
  const v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } }), rate = () => v.at('q:new|rate')?.value;
  for (const [k, x] of [['item', '딸기 케이크 1호'], ['date', '2026-12-24'], ['time', '15:00'], ['rush', true]]) await v.type(`q:new|${k}`, x);
  assert.equal(rate(), '20');
  await v.type('q:new|rate', '');
  assert.equal(rate(), '', '지우고 새로 적는 동안 옛 값이 끼어들지 않는다');
  await v.click('견적 만들기');
  assert.match(v.text(), /급행료를 1에서 100 사이로 적어 주세요/);
  await v.type('q:new|rush', false);
  await v.type('q:new|rush', true);
  assert.equal(rate(), '20');
});

test('조건에 돈 이야기가 있으면 조건 글을 보이고, 들어왔는지 나중에 받는지 고른 뒤 확정한다', async t => {
  const s = shop('money'), IN = '돈이 들어왔어요, 예약 확정', LATER = '나중에 받기로 했어요, 예약 확정', ask = async over => { const o = await make(s, over); await s.daily('ledger', { ...ref(o), op: 'sent' }); return o; };
  const first = await ask({ terms: '예약금 10,000원 입금 뒤 제작' }), last = await ask({ terms: '잔금은 받는 날 계산', date: '2026-12-26' }), none = await ask({ terms: '레터링 없음', date: '2026-12-28' }), typed = await ask({ terms: '예약금 10,000원 입금 뒤 제작', date: '2026-12-29' });
  const v = await mount(t, s, { target: { tab: 'orders', id: first.id, seq: 1 } }), other = () => [IN, LATER].find(x => x !== v.go().textContent);
  await v.click('이대로 하겠대요');
  assert.match(v.text(), /적어 둔 조건예약금 10,000원 입금 뒤 제작/);
  assert.deepEqual([v.go().textContent, !!v.btn(other())], [IN, true]);
  await v.click(IN);
  assert.deepEqual([v.kick(), v.root.querySelector('[data-pan]')], ['예약 확정', null]);
  again(v, { tab: 'orders', id: last.id, seq: 2 });
  await v.click('이대로 하겠대요');
  assert.deepEqual([v.go().textContent, !!v.btn(other())], [LATER, true], '받는 날 내기로 한 돈이면 나중에 받는 쪽이 노란 단추다');
  await v.click(LATER);
  assert.equal(v.kick(), '예약 확정');
  again(v, { tab: 'orders', id: none.id, seq: 3 });
  await v.click('이대로 하겠대요');
  assert.equal(v.kick(), '예약 확정', '돈 이야기가 없으면 바로 확정한다');
  // 확인 주소에서 온 답을 붙여 넣을 때도 똑같이 고른다
  again(v, { tab: 'orders', id: typed.id, seq: 4 });
  await v.click('확인 주소에서 온 답 붙여 넣기');
  await v.type(`reply:${typed.id}|text`, replyText(typed, (await s.studio('link', ref(typed))).response.link));
  const check = v.btn('답 확인하기');
  await v.click('답 확인하기');
  assert.deepEqual([v.go().textContent, v.go() === check, v.document.activeElement === v.go()], [IN, false, false], '답을 확인하던 Enter가 확정까지 누르지 않는다');
  assert.match(v.text(), /적어 둔 조건예약금 10,000원 입금 뒤 제작/);
  await v.click(LATER);
  assert.equal(v.kick(), '예약 확정');
});

test('보내기 전에 손님이 먼저 답한 견적도 그 자리에서 적고, 칸을 닫을 수 있다', async t => {
  const s = shop('early'), o = await make(s), v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } });
  await more(v, '손님이 벌써 답했어요');
  assert.deepEqual(['이대로 하겠대요', '바꿔 달래요', '안 하겠대요', '확인 주소에서 온 답 붙여 넣기', '닫기'].filter(x => !v.btn(x)), []);
  await v.click('닫기');
  assert.equal(v.root.querySelector('[data-pan]'), null);
  await more(v, '손님이 벌써 답했어요');
  await v.click('이대로 하겠대요');
  assert.equal(v.kick(), '예약 확정');
});

test('취소로 보이는 글이나 읽지 못한 그림이 있어도 직접 적는 길은 막히지 않는다', async t => {
  const s = shop('lock'), v = await mount(t, s, { wrap: api => ({ ...api, run: a => (/"cmd":"capture"/.test(a.payload || '') ? Promise.resolve({ ok: false, code: 'OCR', message: 'ocr failed' }) : api.run(a)) }) });
  const shut = () => v.root.querySelector('fieldset').hasAttribute('disabled');
  await v.type('q:new|text', '죄송한데 주문 취소할게요', true);
  await v.until(() => /취소나 거절로 보이는/.test(v.text()), '취소로 보이는 글을 알린다');
  assert.deepEqual([shut(), v.btn('견적 만들기').getAttribute('aria-disabled')], [true, 'true']);
  await v.click('글을 비우고 직접 적기');
  assert.deepEqual([shut(), v.at('q:new|text').value], [false, '']);
  const paste = new v.window.Event('paste', { bubbles: true, cancelable: true, clipboardData: { files: [{ type: 'image/png', size: 100 }] } });
  v.document.dispatchEvent(paste);
  await v.until(() => /그림에서 글을 읽지 못했습니다/.test(v.text()), '읽지 못한 까닭을 말한다');
  assert.equal(shut(), false);
  assert.doesNotMatch(v.text(), /ocr/);
  assert.ok(v.root.querySelector('.wk-from img'), '그림을 보며 적을 수 있게 남긴다');
  for (const [k, x] of [['item', '딸기 케이크 1호'], ['date', '2026-12-24'], ['time', '15:00']]) await v.type(`q:new|${k}`, x);
  assert.equal(v.at('q:new|price').value, '42,000', '품목을 적으면 가격표의 가격이 들어온다');
  await v.click('견적 만들기');
  assert.equal(v.kick(), '아직 안 보낸 견적');
});

test('그림을 읽는 동안 손으로 적은 글은 그림의 글과 함께 남고, 다 읽기 전에는 견적을 만들지 않는다', async t => {
  const s = shop('photo'), held = [], hold = name => new Promise(go => held.push([name, go]));
  const v = await mount(t, s, { wrap: api => ({ ...api, run: async a => { const [, name] = /"cmd":"(capture|parse)"/.exec(a.payload || '') || []; if (!name) return api.run(a); await hold(name); return name === 'capture' ? { ok: true, revision: a.revision, response: { text: '12월 24일 오후 3시' } } : api.run(a); } }) });
  const next = async name => { await v.until(() => held.length, `${name} 요청이 오지 않는다`); const [what, go] = held.shift(); assert.equal(what, name); go(); await pause(20); }, off = () => v.btn('견적 만들기').getAttribute('aria-disabled') === 'true', text = () => v.at('q:new|text').value;
  const drop = () => v.document.dispatchEvent(new v.window.Event('paste', { bubbles: true, cancelable: true, clipboardData: { files: [{ type: 'image/png', size: 100 }] } }));
  drop();
  await v.until(() => held.length, '그림을 읽기 시작한다');
  await v.type('q:new|text', '딸기 케이크 1호 2개', true);
  await next('capture');
  assert.equal(text(), '딸기 케이크 1호 2개\n12월 24일 오후 3시');
  await next('parse');
  assert.equal(off(), true, '먼저 시작한 읽기가 끝나도 마지막 읽기를 기다린다');
  await next('parse');
  await v.until(() => !off(), '마지막 읽기가 끝난다');
  assert.deepEqual(['item', 'count', 'date', 'time'].map(k => v.at(`q:new|${k}`).value), ['딸기 케이크 1호', '2', '2026-12-24', '15:00']);
  // 그림에서 읽은 글만 있을 때 새 그림을 넣으면 그 글은 새 글로 바뀐다
  await v.click('모두 비우기');
  for (let i = 0; i < 2; i++) { drop(); await next('capture'); await next('parse'); assert.equal(text(), '12월 24일 오후 3시'); }
});

test('할 일 단계를 눌러도 화면을 새로 짓지 않고, 다른 탭에 적던 글과 초점이 남는다', async t => {
  const s = shop('steps', FOLDER);
  await seed(s);
  const v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } });
  await v.type('q:new|item', '적던 품목');
  v.room.show({ account: 'qa-owner', target: { tab: 'routine', id: '', seq: 2 } });
  assert.equal(v.head(), '크림과 과일 발주');
  const boxes = () => v.all('.wk-steps input'), [, second, third] = boxes(), list = v.root.querySelector('.wk-list'), detail = v.root.querySelector('.wk-detail');
  for (const el of [second, third]) await v.type(el.getAttribute('data-f'), true);
  assert.ok(boxes()[1] === second && v.document.activeElement === third, '누른 칸과 초점이 그대로다');
  await v.until(() => v.btn('이번 차례 끝내기').getAttribute('aria-disabled') !== 'true', '셋을 다 누르면 끝낼 수 있다');
  assert.ok(v.root.querySelector('.wk-list') === list && v.root.querySelector('.wk-detail') === detail, '스크롤하던 칸을 갈아 끼우지 않는다');
  assert.deepEqual((await s.studio('open')).model.daily.routine.jobs.find(j => j.title === '크림과 과일 발주').checked, [0, 1, 2]);
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: 'new', seq: 3 } });
  assert.equal(v.at('q:new|item').value, '적던 품목');
});

test('휴대폰 파일이 비었거나 다른 파일이면 쉬운 말로 알리고, 맞는 파일은 그 주문에 넣는다', async t => {
  const s = shop('phone'), o = await make(s);
  await s.daily('ledger', { ...ref(o), op: 'sent' });
  await s.studio('accept', { ...ref(o), manual: true });
  const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } });
  const give = async text => { v.root.querySelector('[data-file]').setAttribute('data-file', 'phone'); const el = v.root.querySelector('[data-file]'); el.files = [{ size: text.length, type: 'application/json', text: async () => text }]; el.dispatchEvent(new v.window.Event('change', { bubbles: true })); await pause(0); await v.idle(); };
  for (const bad of ['null', '[]', '{', '{"image":3}', '{"image":""}']) {
    await give(bad);
    assert.ok(v.root.querySelector('.wk-say.wk-bad'), bad);
    assert.doesNotMatch(v.say(), /[A-Za-z]{3,}/, `${bad}: 영문 오류가 샌다`);
  }
});

test('첫 읽기가 실패해도 탭을 눌러 멈추지 않고, 다시 불러오면 열린다', async t => {
  const s = shop('retry');
  let down = true;
  const v = await mount(t, s, { wait: false, wrap: api => ({ snapshot: () => (down ? Promise.reject(new Error('bridge')) : api.snapshot()), run: a => (down ? Promise.resolve({ ok: false, code: 'FOLDER', message: '업무 폴더를 읽지 못했습니다.' }) : api.run(a)) }) });
  await v.until(() => v.head() === '가게 업무를 불러오지 못했습니다', '까닭을 말한다');
  for (const name of ['돈', '자주 하는 일', '자료', '주문']) await v.click(name);
  await v.click('새 견적');
  assert.deepEqual(v.window.__errors, []);
  down = false;
  await v.click('다시 불러오기');
  assert.ok(v.document.activeElement.hasAttribute('data-head'), '누른 단추가 사라져도 초점을 잃지 않는다');
  await v.until(() => v.head() === '받은 문의를 붙여 넣어 주세요', '다시 열린다');
  assert.equal(v.document.activeElement.textContent, '받은 문의를 붙여 넣어 주세요', '불러오는 동안의 글에 있던 초점이 제목으로 이어진다');
});

test('계정이 풀리면 앞 계정의 글을 지우고, 다시 들어오면 새로 읽는다. 늦게 온 답은 새 계정에 보이지 않는다', async t => {
  const s = shop('gone', FOLDER);
  await seed(s);
  let out = false, gate = null;
  const v = await mount(t, s, { wrap: api => ({ snapshot: () => api.snapshot(), run: async a => { if (out) return { ok: false, code: 'AUTH_CHANGED', message: '계정이 바뀌었습니다.' }; const r = await api.run(a); if (gate) await gate; return r; } }) });
  assert.match(v.text(), /딸기 케이크/);
  out = true;
  await v.click(v.go());
  await v.until(() => v.said.some(a => a.act === 'gone'), '방 밖에 알린다');
  assert.doesNotMatch(v.text(), /딸기|치즈|단골|42,000/);
  out = false;
  v.room.hide();
  v.room.show({ account: 'qa-owner' });
  await v.until(() => /딸기 케이크/.test(v.text()), '다시 들어오면 열린다');
  let open;
  gate = new Promise(r => { open = r; });
  v.row('치즈 케이크 1호').click();
  v.go().click();
  await pause(20);
  const rows = v.said.length;
  gate = null;
  v.room.show({ account: null });
  assert.doesNotMatch(v.text(), /치즈/);
  open();
  await pause(60);
  assert.equal(v.said.filter(a => a.act === 'data' && a.data?.cards?.some(c => /치즈/.test(c.title))).length, v.said.slice(0, rows).filter(a => a.act === 'data' && a.data?.cards?.some(c => /치즈/.test(c.title))).length, '앞 계정의 늦은 답을 밖으로 알리지 않는다');
});

test('방이 열린 채 계정이 바뀌어도 「불러오고 있습니다」에 멈추지 않고 새 계정의 가게를 읽는다', async t => {
  const s = shop('swap');
  await make(s);
  const v = await mount(t, s);
  assert.match(v.text(), /딸기 케이크/);
  v.room.clear();
  assert.doesNotMatch(v.text(), /딸기 케이크/);
  v.room.show({ account: 'qa-other' });
  await v.until(() => /딸기 케이크/.test(v.text()), '새로 읽는다');
});

test('고를 수 없는 날은 누르기 전에 막고 까닭을 말한다. 자세히에서 이 손님의 다른 주문을 열면 초점이 그 주문의 머리로 간다', async t => {
  const s = shop('days'), a = await booked(s), b = await booked(s, { date: '2026-12-26' });
  await s.daily('ledger', { op: 'customer', code: '단골 01', memo: '', edit: false });
  for (const o of [a, b]) await s.daily('ledger', { ...ref(o), op: 'link', code: '단골 01' });
  const v = await mount(t, s, { target: { tab: 'orders', id: a.id, seq: 1 } }), off = () => v.go().getAttribute('aria-disabled') === 'true';
  await v.click('일부만 받았어요');
  await v.type(`pay:${a.id}|add`, '20,000');
  await v.type(`pay:${a.id}|on`, '2026-12-23');
  assert.match(v.text(), /받은 날은 오늘까지로 적어 주세요/);
  assert.equal(off(), true);
  await v.type(`pay:${a.id}|on`, '2026-12-22');
  await v.click('이렇게 적기');
  assert.equal((await rowsOf(s)).find(r => r.id === a.id).paid, 20000);
  await v.click('받은 돈 적기');
  await v.type(`pay:${a.id}|add`, '1,000');
  await v.type(`pay:${a.id}|on`, '2026-12-21');
  assert.match(v.text(), /받은 날은 오늘로 적어 주세요/, '마지막으로 돈이 오간 날보다 앞으로 적지 않는다');
  assert.equal(off(), true);
  await v.click('닫기');
  await v.click(v.all('.wk-detail .wk-lk').find(x => /12월 26일/.test(x.textContent)));
  assert.match(v.text(), /12월 26일 토요일 15:00/);
  assert.ok(v.document.activeElement.hasAttribute('data-head'), '누른 줄이 사라져도 초점을 잃지 않는다');
  again(v, { tab: 'money', id: 'cash', seq: 2 });
  await v.until(() => v.at('m:base|balance'), '예상 잔액이 열린다');
  await v.type('m:base|balance', '320,000');
  await v.type('m:base|date', '2026-12-23');
  assert.match(v.text(), /통장 잔액은 오늘까지의 날로 적어 주세요/);
  assert.equal(off(), true);
  await v.type('m:base|date', '2026-12-22');
  await v.click('잔액 적기');
  again(v, { tab: 'routine', id: 'new-job', seq: 3 });
  await v.until(() => v.at('r:job|date'), '할 일 만들기가 열린다');
  await v.type('r:job|date', '2026-12-21');
  assert.match(v.text(), /시작하는 날은 오늘이나 그 뒤로 골라 주세요/);
  assert.equal(off(), true);
  await v.type('r:job|date', '2026-12-22');
  await v.click('이 일 만들기');
  assert.equal((await s.studio('open')).model.daily.routine.jobs.length, 1);
});

test('방을 떠난 사이에 생긴 주문을 밖에서 누르면, 다 읽을 때까지 다른 주문을 대신 보이지 않고 누른 주문을 보인다', async t => {
  const s = shop('fresh'), old = await make(s, { item: '치즈 케이크 1호', price: 39000 }), v = await mount(t, s);
  assert.equal(v.head(), '치즈 케이크 1호');
  v.room.hide();
  const next = await make(s, { date: '2026-12-28' }), { data } = await s.api.snapshot();
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: next.id, seq: 1 }, data });
  assert.deepEqual([v.head(), !!v.go(), /불러오고 있습니다/.test(v.text())], ['', false, true]);
  await v.until(() => v.head() === '딸기 케이크 1호', '누른 주문을 보인다');
  assert.equal(v.root.querySelector('[data-row][aria-current]').dataset.row, next.id);
  // 이제 없는 주문이면 첫 주문을 보이되, 누른 것이 아니라고 말한다
  again(v, { tab: 'orders', id: 'gone', seq: 2 });
  assert.equal(v.head(), '');
  await v.until(() => v.head(), '지금 있는 주문을 보인다');
  assert.match(v.text(), /누르신 일은 이제 목록에 없습니다/);
  // 읽는 사이에 다른 줄을 고르면 그 줄에 머문다
  again(v, { tab: 'orders', id: 'gone', seq: 3 });
  v.root.querySelector(`[data-row="${old.id}"]`).click();
  assert.equal(v.head(), '치즈 케이크 1호');
  await v.until(() => !v.room.root.querySelector('[aria-busy]'));
  await pause(20);
  assert.equal(v.head(), '치즈 케이크 1호');
});

test('다른 주문이 바뀐 사이에 눌러도 적히고, 같은 주문이 그사이 바뀌었으면 두 번 적지 않는다', async t => {
  const s = shop('stale'), a = await make(s), b = await make(s, { date: '2026-12-26' });
  for (const o of [a, b]) { await s.daily('ledger', { ...ref(o), op: 'sent' }); await s.studio('accept', { ...ref(o), manual: true }); }
  const v = await mount(t, s, { target: { tab: 'orders', id: a.id, seq: 1 } });
  await s.daily('ledger', { ...ref(b), op: 'payment', paid: 10000, due: '', received: '2026-12-22' });
  await v.click('42,000원 다 받았어요');
  assert.match(v.toast(), /42,000원 받았다고/);
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: b.id, seq: 2 } });
  await v.click('받은 돈 적기');
  await v.type(`pay:${b.id}|add`, '5000');
  await s.daily('ledger', { ...ref(b), op: 'payment', paid: 30000, due: '', received: '2026-12-22' });
  await v.click('이렇게 적기');
  assert.match(v.say(), /그사이 자료가 바뀌었습니다/);
  assert.deepEqual((await rowsOf(s)).map(r => r.paid).sort(), [30000, 42000]);
  assert.equal(v.at(`pay:${b.id}|add`).value, '5,000', '적던 값은 남는다');
});

test('복사가 막히면 손님이 답할 주소까지 든 글 전체를 그 자리에 보인다', async t => {
  let ok = false;
  const s = shop('copy'), o = await make(s), v = await mount(t, s, { copy: () => ok, target: { tab: 'orders', id: o.id, seq: 1 } });
  await v.click('견적 글 복사');
  assert.match(v.root.querySelector('[data-hand] [data-draft]').textContent, /confirm\/#/);
  assert.ok(v.btn('견적 글 복사'), '복사하지 못했으면 「보냈어요」로 넘어가지 않는다');
  v.row('딸기').click();
  await v.click('닫기');
  assert.equal(v.root.querySelector('[data-hand]'), null);
  await v.click('견적 글 복사');
  ok = true;
  await v.click('견적 글 복사');
  assert.deepEqual([v.root.querySelector('[data-hand]'), v.go().textContent], [null, '보냈어요']);
});

test('키로 목록을 오르내리고, Esc는 한 걸음씩 닫으며, 글을 적는 동안의 글자는 단축키가 아니다', async t => {
  const s = shop('keys', FOLDER);
  await seed(s);
  const v = await mount(t, s), on = () => v.root.querySelector('[data-row][aria-current]')?.getAttribute('data-row');
  v.document.activeElement?.blur?.();
  const rows = v.all('[data-row]').map(x => x.getAttribute('data-row')), first = on();
  assert.ok(v.key('ArrowDown'));
  assert.equal(on(), rows[rows.indexOf(first) + 1]);
  assert.ok(v.key('k'));
  assert.equal(on(), first);
  assert.ok(v.key('End') && on() === rows.at(-1));
  assert.ok(v.key('/'));
  assert.equal(v.document.activeElement.getAttribute('data-f'), 's|q');
  assert.equal(v.key('n'), false, '찾기 칸에 적는 n은 새 견적이 아니다');
  await v.type('s|q', '치즈');
  assert.ok(v.all('[data-row]').length < rows.length && v.key('Escape') && v.at('s|q').value === '');
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: rows.find(id => id !== 'prep' && /남은/.test(v.row('남은')?.textContent || '')) || first, seq: 5 } });
  v.row('남은 19,000원').click();
  await v.click('돈만 받았어요');
  assert.ok(v.root.querySelector('[data-pan]') && v.key('Escape') && !v.root.querySelector('[data-pan]'));
  assert.equal(v.key('Escape'), false, '닫을 것이 없으면 Esc를 방 밖으로 넘긴다');
  assert.equal(v.key('n', { isComposing: true }), false, '한글을 짓는 동안에는 받지 않는다');
  // 앱의 찾기 창은 닫혀 있어도 숨은 채 문서에 남아 있다(2026-12-23 진짜 얼굴에서 단축키가 모두 죽어 있던 까닭)
  const sleeping = v.document.createElement('div');
  sleeping.hidden = true;
  sleeping.innerHTML = '<div role="dialog" aria-modal="true">찾기</div>';
  v.document.body.appendChild(sleeping);
  assert.ok(v.key('ㅜ'));
  assert.equal(v.head(), '받은 문의를 붙여 넣어 주세요');
  const ask = v.document.createElement('div');
  ask.setAttribute('aria-modal', 'true');
  v.document.body.appendChild(ask);
  v.document.body.focus?.();
  assert.equal(v.key('ArrowDown'), false, '확인 창이 떠 있으면 뒤의 방은 키를 받지 않는다');
});

test('방을 처음 열어도 「새 견적」이면 문의 칸에 커서가 선다. 저장을 누르고 바로 나가도 밖에 알리고, 방 밖에 붙여 넣은 그림은 가져오지 않는다', async t => {
  const s = shop('fresh', FOLDER);
  await seed(s);
  const v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } }), on = () => v.document.activeElement?.getAttribute?.('data-f');
  await v.until(() => on() === 'q:new|text', '다 읽은 뒤 문의 칸으로 간다');
  assert.equal(v.room.entry(), v.at('q:new|text'), '화면이 초점을 물으면 문의 칸이라고 답한다');
  const paste = () => { const e = new v.window.Event('paste', { bubbles: true, cancelable: true }); e.clipboardData = { files: [{ type: 'image/png', name: 'a.png' }] }; v.document.activeElement.dispatchEvent(e); return e.defaultPrevented; };
  const other = v.document.createElement('textarea');
  v.document.body.appendChild(other);
  other.focus();
  assert.equal(paste(), false, '방 밖의 칸에 붙여 넣은 것은 그 칸의 것이다');
  v.at('q:new|text').focus();
  assert.equal(paste(), true);
  again(v, { tab: 'orders', id: v.row('남은 19,000원').getAttribute('data-row'), seq: 2 });
  assert.equal(v.room.entry(), null);
  await v.until(() => /19,000원 받고 건넸어요/.test(v.go()?.textContent || ''), '남은 돈이 있는 주문');
  const n = v.said.length;
  v.go().click();
  v.room.hide();
  await v.until(() => v.said.length > n, '방을 나간 뒤에 끝난 저장도 밖에 알린다');
  assert.deepEqual([v.said.at(-1).act, v.said.at(-1).account], ['data', 'qa-owner']);
});

test('좁은 화면의 자세히에서 찾기를 적으면 목록이 나오고, 「목록」은 되묻는 중에도 한 번에 간다. 메뉴는 연 단추를 다시 누르면 닫히고, 닫으면 있던 자리로 돌아간다', async t => {
  const s = shop('small', FOLDER);
  await seed(s);
  const v = await mount(t, s), open = () => v.root.dataset.open === '1', menu = () => v.root.querySelector('.wk-menu'), press = b => { b.dispatchEvent(new v.window.Event('pointerdown', { bubbles: true })); b.focus(); b.click(); };
  const plus = v.btn('더 하기');
  press(plus);
  assert.ok(menu());
  press(plus);
  assert.equal(menu(), null, '연 단추를 다시 누르면 닫힌다');
  press(plus);
  press(v.btn('새 견적'));
  assert.equal(menu(), null, '다른 곳을 누르면 닫히고 그 일을 한다');
  assert.equal(v.kick(), '새 견적');
  v.row('남은 19,000원').click();
  const go = v.go();
  go.focus();
  assert.ok(v.key('F10', { shiftKey: true }) && menu());
  assert.ok(v.key('Escape') && !menu());
  assert.ok(v.document.activeElement === go, '자판으로 연 메뉴를 닫으면 있던 단추로 돌아간다');
  Object.defineProperty(v.root, 'clientWidth', { get: () => 500 });
  again(v, { tab: 'orders', id: v.row('남은 19,000원').getAttribute('data-row'), seq: 2 });
  assert.ok(open());
  const all = v.all('[data-row]').length;
  await v.type('s|q', '치즈');
  assert.ok(!open() && v.all('[data-row]').length < all, '찾은 주문의 목록이 보인다');
  again(v, { tab: 'money', id: 'cash', seq: 3 });
  await v.until(() => v.btn('잔액 적기') || v.btn('나갈 돈 적기'), '예상 잔액');
  if (v.btn('잔액 적기')) { await v.type('m:base|balance', '100000'); await v.click('잔액 적기'); }
  await v.click('나갈 돈 적기');
  assert.deepEqual(['나갈 돈 적기', '들어올 돈 적기'].map(n => v.btn(n).getAttribute('aria-expanded')), ['true', 'false']);
  await v.type('m:event|title', '포장 상자');
  await v.type('m:event|amount', '30000');
  await v.click('나갈 돈으로 적기');
  await v.click('지우기');
  assert.ok(v.btn('정말 지우기') && open());
  await v.click('목록');
  assert.equal(open(), false);
});

test('업무 폴더가 바뀌면 앞 폴더의 주문에 적던 칸은 비우고, 새로 받은 문의는 남긴다', async t => {
  const s = shop('folder', FOLDER);
  await s.run({ action: 'connect' });
  const o = await make(s, { date: '2026-12-26', time: '14:00' }), v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } });
  await v.type('q:new|item', '적던 품목');
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: `edit:${o.id}`, seq: 2 } });
  await v.type(`q:edit:${o.id}|price`, '50000');
  v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'folder', seq: 3 } });
  assert.equal(v.head(), '우리 가게 자료');
  s.move('둘째 가게 자료');
  await v.click('다른 폴더로 바꾸기');
  assert.equal(v.head(), '둘째 가게 자료');
  assert.ok(v.row('다른 폴더에 적은 주문'), '앞 폴더의 주문이 어디 있는지 보인다');
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: 'new', seq: 4 } });
  assert.equal(v.at('q:new|item').value, '적던 품목');
  v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'elsewhere', seq: 5 } });
  await v.click('이 폴더로 옮겨 오기');
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: `edit:${o.id}`, seq: 6 } });
  assert.equal(v.at(`q:edit:${o.id}|price`).value, '42,000', '앞에서 적던 50,000원이 되살아나지 않는다');
});

test('폴더를 바꿔 주문이 안 보이면 주문 탭이 어디 있는지 알리고, 새 폴더에 적어 둔 것이 있으면 섞지 않는다', async t => {
  const s = shop('away', FOLDER), bring = () => v.btn('이 폴더로 옮겨 오기');
  await s.run({ action: 'connect' });
  await make(s, { date: '2026-12-26', time: '14:00' });
  const v = await mount(t, s, { target: { tab: 'data', id: 'folder', seq: 1 } });
  s.move('둘째 가게 자료');
  await v.click('다른 폴더로 바꾸기');
  await v.click('주문');
  assert.match(v.text(), /이 업무 폴더에는 아직 주문이 없습니다\. 다른 폴더에 적은 주문이 1건 있습니다\./);
  await v.click('그 주문 보기');
  assert.deepEqual([v.head(), !!bring()], ['다른 폴더에 적은 주문', true]);
  await s.studio('open');
  await s.daily('ledger', { op: 'customer', code: '둘째 가게 단골', memo: '', edit: false });
  again(v, { tab: 'data', id: 'elsewhere', seq: 2 });
  await v.until(() => !bring(), '적어 둔 것이 있는 폴더로는 옮기지 않는다');
  assert.match(v.text(), /지금 폴더에 이미 적어 둔 것이 있어 옮겨 올 수 없습니다/);
  // 주문 없이 손님만 적어 둔 폴더도 어디 있는지 보이고, 빈 폴더로 옮겨 올 수 있다
  s.move('셋째 가게 자료');
  again(v, { tab: 'data', id: 'folder', seq: 3 });
  await v.until(() => v.btn('다른 폴더로 바꾸기'), '업무 폴더 칸이 열린다');
  await v.click('다른 폴더로 바꾸기');
  again(v, { tab: 'data', id: 'elsewhere', seq: 4 });
  await v.until(() => v.all('.wk-b').some(b => /기록 옮겨 오기/.test(b.textContent)), '빈 폴더에서는 옮겨 올 수 있다');
  assert.match(v.text(), /주문 1건[\s\S]*주문 없이 돈, 손님이나 재료 기록만 있음/);
});

test('가격표에서 읽지 못한 줄은 저장한 뒤에도 적던 칸에 남고, 적은 글이 있는 동안에는 「읽기」가 노란 단추다', async t => {
  const s = shop('lines'), v = await mount(t, s, { target: { tab: 'data', id: 'prices', seq: 1 } }), text = () => v.at('d:prices|text').value;
  await v.type('d:prices|text', '미니 케이크 18,000원\n값을 모르는 줄');
  assert.equal(v.go().textContent, '읽기');
  await v.click('읽기');
  assert.deepEqual([text(), v.go().textContent], ['값을 모르는 줄', '읽기']);
  assert.match(v.text(), /2번째 줄은 읽지 못했습니다\. 한 줄에 상품 하나만 두고, 「쿠키: 2,500원」처럼 이름 뒤에 쌍점을 찍어/, '못 읽은 줄은 어떻게 적으면 되는지 함께 말한다');
  await v.click('고른 1개로 저장');
  assert.match(v.toast(), /가격표 1개를 저장했습니다/);
  assert.equal(text(), '값을 모르는 줄');
  assert.match(v.text(), /읽지 못한 줄은 남겨 두었습니다/);
  await v.type('d:prices|text', '초 1,000원');
  await v.click('읽기');
  assert.deepEqual([text(), v.go().textContent], ['', '고른 2개로 저장'], '다 읽었으면 저장이 노란 단추다');
  await v.click('고른 2개로 저장');
  assert.equal((await s.studio('open')).model.daily.setup.saved.prices.length, 2);
});

test('예전 버전이 쉼표에서 잘못 잘라 저장한 가격은 같은 글을 다시 읽으면 바른 줄로 바뀌고, 글자만 비슷한 다른 상품은 그대로 남는다', async t => {
  const saved = async s => (await s.studio('open')).model.daily.setup.saved.prices.map(r => `${r.item} ${r.price}`).sort();
  const reread = async (name, old, text) => {
    const s = shop(name), v = await (async () => { await s.daily('setup', { op: 'apply', industry: '공방', prices: old, bookings: [], stock: [], approved: true }); return mount(t, s, { target: { tab: 'data', id: 'prices', seq: 1 } }); })();
    await v.type('d:prices|text', text); await v.click('읽기'); const said = v.text(), save = /고른 \d+개로 저장/.exec(said)?.[0]; if (save) await v.click(save); return [said, await saved(s)];
  };
  const [said, rows] = await reread('miscut', [{ item: '미니소반 ₩12', price: 500 }, { item: '쿠키2', price: 500 }, { item: '카페라떼 - ₩4', price: 500 }, { item: 'VIP 촬영1', price: 500000 }, { item: '소반답례박스', price: 11000 }], '소반답례박스 ₩11,000\n미니소반 ₩12,500\n쿠키2,500원\n카페라떼 - ₩4,500\nVIP 촬영 1,500,000원\n보자기포장 ₩3,500');
  assert.match(said, /6줄을 읽었습니다\. 이미 있던 4개는 새로 읽은 값으로 바꿨습니다/);
  assert.deepEqual(rows, ['VIP 촬영 1500000', '미니소반 12500', '보자기포장 3500', '소반답례박스 11000', '카페라떼 4500', '쿠키 2500']);
  // 「케이크 1」 35,000원은 「케이크」 135,000원을 잘못 자른 줄이 아니다
  const both = [{ item: '케이크', price: 135000 }, { item: '케이크 1', price: 35000 }], keep = ['케이크 1 35000', '케이크 135000'];
  assert.deepEqual((await reread('twin-again', both, '케이크 135,000원\n케이크 1: 35,000원'))[1], keep);
  assert.deepEqual((await reread('twin-one', [both[1]], '케이크 135,000원'))[1], keep);
  assert.deepEqual((await reread('twin-near', [{ item: '쿠키 2', price: 700 }, { item: '쿠키 3', price: 500 }], '쿠키: 2,500원'))[1], ['쿠키 2 700', '쿠키 2500', '쿠키 3 500']);
  // 새로 읽은 글에 그 줄도 그대로 적혀 있으면 지우지 않는다
  assert.deepEqual((await reread('twin-same', [{ item: '쿠키 2', price: 500 }], '쿠키: 2,500원\n쿠키 2: 500원'))[1], ['쿠키 2 500', '쿠키 2500']);
});

test('칸을 열어 둔 뒤에 건넨 품목으로도 바꾸기 전과 후를 견준다', async t => {
  const s = shop('trial'), one = await booked(s, { date: '2026-12-22', time: '15:00' }), two = await booked(s, { date: '2026-12-23', time: '15:00' }), v = await mount(t, s, { target: { tab: 'money', id: 'trial', seq: 1 } });
  assert.match(v.text(), /건넨 주문이 생기면 견줄 수 있습니다/);
  await s.daily('ledger', { ...ref(one), op: 'deliver', date: '2026-12-22', rest: true });
  s.to(23, 16);
  await s.daily('ledger', { ...ref(two), op: 'deliver', date: '2026-12-23', rest: true });
  s.to(24, 9);
  again(v, { tab: 'money', id: 'trial', seq: 2 });
  await v.until(() => v.at('m:trial|item'), '품목을 고를 수 있다');
  assert.equal(v.at('m:trial|item').value, '딸기 케이크 1호');
  await v.type('m:trial|title', '가격 올림');
  await v.type('m:trial|on', '2026-12-10');
  assert.match(v.text(), /바꾸기 전 14일11월 26일 목요일부터 12월 9일 수요일까지, 건넨 주문 0건바꾼 뒤 14일12월 10일 목요일부터 어제까지, 건넨 주문 2건/, '바꾼 날만 고르면 앞뒤 기간은 저절로 잡힌다');
  assert.deepEqual([off(v, '견주어 저장하기'), /바꾸기 전에 건넨 주문이 없어 아직 견줄 수 없습니다/.test(v.text())], [true, true]);
  await v.type('m:trial|on', '2026-12-24');
  assert.deepEqual([off(v, '견주어 저장하기'), /바꾼 날은 지난 1년 가운데 어제까지로 골라 주세요/.test(v.text())], [true, true], '아직 다 지나지 않은 오늘은 견주지 않는다');
  await v.type('m:trial|on', '2026-12-23');
  await v.click('견주어 저장하기');
  assert.match(v.toast(), /바꾸기 전과 후를 견주어 저장했습니다/);
  const { a, b, c, d, first, second } = (await s.studio('open')).model.daily.finance.tests[0];
  assert.deepEqual([a, b, c, d, first.count, second.count], ['2026-12-22', '2026-12-22', '2026-12-23', '2026-12-23', 1, 1]);
  assert.match(v.text(), /가격 올림, 딸기 케이크 1호/);
});

test('받는 날을 앞둔 낮에 확인 글이 서고, 복사하면 「확인했어요」로 바뀐다. 두 번 눌러도 확인까지 적지 않고, 남은 금액이 달라지면 앞에 복사한 글을 거둔다', async t => {
  const s = shop('eve'), o = await booked(s);
  await s.daily('ledger', { ...ref(o), op: 'payment', paid: 20000, due: '2026-12-24', received: '2026-12-16' });
  s.to(23, 13);
  let works = true;
  const v = await mount(t, s, { copy: () => works, target: { tab: 'orders', id: o.id, seq: 1 } }), group = () => v.row('딸기').closest('section').querySelector('h3').textContent, eve = async () => (await rowsOf(s))[0].eve;
  const add = async won => { await v.click('받은 돈 적기'); await v.type(`pay:${o.id}|add`, won); await v.click('이렇게 적기'); };
  assert.deepEqual([v.kick(), group(), v.go().textContent], ['내일 건넬 주문', '지금 할 일1', '확인 글 복사']);
  await v.click('확인 글 복사');
  assert.match(v.copied.at(-1), /12월 24일 목요일 오후 3시, 딸기 케이크 1호입니다\.\n남은 금액은 22,000원입니다\./);
  assert.match(v.toast(), /글을 복사했습니다/);
  v.go().dispatchEvent(new v.window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }));
  await pause(0);
  await v.idle();
  assert.deepEqual([v.go().textContent, await eve()], ['확인했어요', 'ask'], '이어 누른 둘째 누름은 그 자리에 새로 선 단추를 누르지 않는다');
  await add('5,000원');
  assert.equal(v.go().textContent, '확인 글 복사', '남은 금액이 달라졌으니 다시 복사한다');
  works = false;
  await v.click('확인 글 복사');
  assert.match(v.root.querySelector('[data-hand]').textContent, /남은 금액은 17,000원입니다/);
  await add('7,000원');
  assert.equal(v.root.querySelector('[data-hand]'), null, '낡은 글을 손으로 복사하게 두지 않는다');
  works = true;
  await v.click('확인 글 복사');
  assert.match(v.copied.at(-1), /남은 금액은 10,000원입니다/);
  await v.click('확인했어요');
  assert.match(v.toast(), /약속을 확인했다고 적었습니다\.되돌리기/);
  assert.deepEqual([group(), await eve(), v.btn('확인 글 복사')], ['건넬 예정1', 'done', undefined]);
  await v.click('되돌리기');
  assert.deepEqual([v.kick(), group(), await eve()], ['내일 건넬 주문', '지금 할 일1', 'ask']);
});

test('글 복사의 답이 늦게 오면, 그사이 연 다른 주문에서는 앞 손님의 글을 내놓지도 보내라고 하지도 않고 다시 복사해 달라고 한다', async t => {
  const s = shop('eve-late'), a = await booked(s);
  await booked(s, { item: '치즈 케이크 1호', price: 39000, time: '16:00' });
  s.to(23, 13);
  const wait = [], v = await mount(t, s, { copy: () => new Promise(done => { wait.push(done); }), target: { tab: 'orders', id: a.id, seq: 1 } }), hand = () => v.root.querySelector('[data-hand]')?.textContent || '', told = () => /그사이 화면이 바뀌었습니다\. 보낼 글을 다시 복사해 주세요/.test(v.say());
  const answer = async (n, ok) => { wait[n](ok); await pause(0); };
  for (const [n, ok] of [false, true].entries()) {
    await v.click(v.row('딸기'));
    await more(v, '확인 글 복사');
    await v.click(v.row('치즈'));
    assert.match(v.head(), /치즈/);
    await answer(n, ok);
    assert.deepEqual([hand(), v.toast(), told()], ['', '', true], ok ? '복사됐다' : '복사가 막혔다');
  }
  // 그 자리에 그대로 있으면 글을 띄워 손으로 복사하게 한다. 뒤늦은 앞 주문의 답은 그 글을 건드리지 않는다
  await v.click(v.row('딸기'));
  await more(v, '확인 글 복사');
  await v.click(v.row('치즈'));
  await more(v, '확인 글 복사');
  await answer(3, false);
  assert.match(hand(), /치즈 케이크 1호입니다/);
  await answer(2, true);
  assert.match(hand(), /치즈 케이크 1호입니다/);
  // 기다리는 사이 받은 돈을 적어 글이 달라져도 같다. 방금 적은 돈의 되돌리기는 그대로 남는다
  await more(v, '확인 글 복사');
  await v.click('39,000원 다 받았어요');
  await answer(4, true);
  assert.deepEqual([hand(), /되돌리기/.test(v.toast()), told()], ['', true, true]);
  // 다시 복사하시면 그 말은 사라진다
  await v.click('확인 글 복사');
  await answer(5, true);
  assert.deepEqual([/손님께 보내 주세요/.test(v.toast()), told()], [true, false]);
});
test('견적 글에 넣을 주소를 받아 오는 사이 다른 주문을 열면, 복사하지 않고 다시 복사해 달라고 한다', async t => {
  const s = shop('quote-late'), a = await make(s);
  await make(s, { item: '치즈 케이크 1호', price: 39000, time: '16:00' });
  let go = null;
  const wrap = api => ({ ...api, run: async x => { const r = await api.run(x); if (/"cmd":"link"/.test(x.payload || '')) await new Promise(done => { go = done; }); return r; } });
  const v = await mount(t, s, { wrap, target: { tab: 'orders', id: a.id, seq: 1 } }), ask = async () => { go = null; v.btn('견적 글 복사').click(); await v.until(() => go, '주소를 받아 오지 않는다'); }, answer = async () => { go(); await pause(0); await v.idle(); };
  await ask();
  v.row('치즈').click();
  await answer();
  assert.deepEqual([/치즈/.test(v.head()), v.copied.length, !!v.root.querySelector('[data-hand]'), v.toast(), /보낼 글을 다시 복사해 주세요/.test(v.say())], [true, 0, false, '', true]);
  await v.click(v.row('딸기'));
  await ask();
  await answer();
  assert.deepEqual([v.copied.length, /딸기 케이크/.test(v.copied[0]), /손님께 보내 주세요/.test(v.toast()), /다시 복사해 주세요/.test(v.say())], [1, true, true, false]);
});

test('받은 돈을 적을 주문은 돈이 먼저이고 확인 글은 「더 하기」에 있다. 거기서 복사해도 복사했다고 말한다', async t => {
  const s = shop('eve-paid'), o = await booked(s);
  s.to(23, 13);
  const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } });
  assert.equal(v.go().textContent, '42,000원 다 받았어요');
  await more(v, '확인 글 복사');
  assert.deepEqual([v.copied.length, /글을 복사했습니다/.test(v.toast()), /금액/.test(v.copied[0])], [1, true, false]);
  await more(v, '약속을 확인했어요');
  assert.deepEqual([(await rowsOf(s))[0].eve, v.go().textContent], ['done', '42,000원 다 받았어요']);
});

test('덜 받고 건넨 주문은 받을 날을 정하면 기다리는 중으로 가고, 그날이 되면 여쭐 글과 함께 다시 선다. 받으면 끝난다', async t => {
  const s = shop('owing'), o = await booked(s);
  s.to(24, 15);
  let works = true;
  const v = await mount(t, s, { copy: () => works, target: { tab: 'orders', id: o.id, seq: 1 } }), group = () => v.row('딸기').closest('section').querySelector('h3').textContent;
  await v.click('건네기만 했어요');
  assert.match(v.toast(), /받을 돈 42,000원은 계속 챙겨 드립니다/);
  await v.click('아직 못 받았어요');
  await v.type(`due:${o.id}|due`, '2026-12-20');
  assert.deepEqual([off(v, '이 날 받기로 했어요'), /받기로 한 날은 오늘이나 그 뒤로 골라 주세요/.test(v.text())], [true, true]);
  await v.type(`due:${o.id}|due`, '2026-12-26');
  await v.click('이 날 받기로 했어요');
  assert.deepEqual([v.kick(), group()], ['돈을 기다리는 주문', '기다리는 중1']);
  assert.match(v.toast(), /12월 26일 토요일에 받기로 적었습니다/);
  s.to(26, 10);
  again(v);
  await v.until(() => v.kick() === '돈을 받기로 한 날', '그날이 되면 다시 할 일로 선다');
  assert.equal(group(), '지금 할 일1');
  await v.click('글 복사');
  assert.match(v.copied.at(-1), /남은 금액 42,000원/);
  assert.match(v.toast(), /글을 복사했습니다\. 손님께 보내 주세요/);
  // 손으로 복사하시라고 글을 띄운 사이 돈을 일부 적으면, 예전 금액을 여쭙는 글을 거둔다
  works = false;
  await v.click('글 복사');
  assert.match(v.root.querySelector('[data-hand]').textContent, /남은 금액 42,000원/);
  await v.click('일부만 받았어요');
  await v.type(`pay:${o.id}|add`, '2,000원');
  await v.click('이렇게 적기');
  assert.equal(v.root.querySelector('[data-hand]'), null);
  await v.click('40,000원 받았어요');
  assert.deepEqual([v.kick(), (await rowsOf(s))[0].step], ['건넨 주문', 'done']);
});

test('준비를 누르면 목록의 줄에도 보이고, 건넨 뒤 적은 비용은 이번 달 목표로 이어진다. 적은 비용은 지울 수 있다', async t => {
  const s = shop('cost'), o = await booked(s), v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } });
  assert.match(v.text(), /준비하기12월 24일 목요일 11:00부터 준비하면 됩니다/);
  await v.type(`step:${o.id}|제작`, true);
  await v.until(() => /다 만듦/.test(v.row('딸기').textContent), '목록의 줄에도 보인다');
  assert.doesNotMatch(v.text(), /부터 준비하면 됩니다/);
  s.to(24, 15);
  again(v);
  await v.until(() => v.kick() === '오늘 건넬 주문', '받는 날이 된다');
  await v.click('42,000원 받고 건넸어요');
  await v.click('든 비용 적기');
  for (const [k, x] of [['material', '12,000원'], ['minutes', '60'], ['hour', '15000']]) await v.type(`cost:${o.id}|${k}`, x);
  assert.match(v.text(), /모두 27,000원 들었고, 15,000원 남습니다/);
  await v.click('든 비용으로 적기');
  assert.match(v.toast(), /든 비용을 적었습니다\. 15,000원 남습니다/);
  assert.match(v.text(), /비용을 빼고 15,000원 남았습니다/);
  again(v, { tab: 'money', id: 'goal', seq: 2 });
  await v.type('m:goal|net', '100,000원');
  await v.type('m:goal|fixed', '20000');
  await v.click('목표 정하기');
  assert.equal(v.head(), '주문 7건이 더 필요합니다');
  await v.click('목표 고치기');
  await v.type('m:goal|net', '0');
  await v.click(v.root.querySelector('[data-pan] .wk-go'));
  await v.click('목표 고치기');
  assert.equal(v.at('m:goal|net').value, '0', '0원으로 정한 목표도 그대로 다시 보인다');
  again(v, { tab: 'orders', id: o.id, seq: 3 });
  await more(v, '든 비용 고치기');
  assert.equal(v.at(`cost:${o.id}|material`).value, '12,000');
  await v.click('적은 비용 지우기');
  again(v, { tab: 'money', id: 'goal', seq: 4 });
  assert.equal(v.head(), '비용을 적지 않은 주문이 1건 있어 셈하지 못했습니다');
  await v.click('든 비용 적기');
  assert.ok(v.at(`cost:${o.id}|material`), '그 주문의 비용 칸이 바로 열린다');
});

test('건넨 뒤에 돌려드린 돈은 지난 매출을 줄이지 않고, 돌려드린 주와 달에 따로 보인다', async t => {
  const s = shop('back'), o = await booked(s, { count: 2 }), back = (day, n) => s.daily('ledger', { ...ref(o), op: 'refundPart', item: '딸기 케이크 1호', qty: 1, amount: 42000, date: day, ref: n, reason: '모양이 무너짐' });
  s.to(24, 16);
  await s.daily('ledger', { ...ref(o), op: 'deposit', amount: 84000, due: '' });
  await s.daily('ledger', { ...ref(o), op: 'deliver', date: '2026-12-24' });
  await s.daily('growth', { ...ref(o), op: 'cost', material: 30000, minutes: 0, revision: 0, hour: 0, extra: 0 });
  s.on('2026-12-29');
  await back('2026-12-29', 'B1');
  s.on('2027-01-05');
  const v = await mount(t, s, { target: { tab: 'money', id: 'week', seq: 1 } });
  assert.match(v.head(), /^지난주에는\s건넨\s주문\s없이\s42,000원을\s돌려드렸습니다$/);
  assert.match(v.text(), /건넨 금액0원, 그 앞 주 84,000원돌려드린 돈42,000원, 그 앞 주 0원/);
  await s.daily('growth', { op: 'goal', net: 100000, fixed: 20000, unit: null, approved: true });
  again(v, { tab: 'money', id: 'goal', seq: 2 });
  await v.until(() => /목표까지120,000원/.test(v.text()), '새로 정한 목표를 읽는다');
  assert.doesNotMatch(v.text(), /지난 주문 환불/, '지난달에 돌려드린 돈은 이달과 상관없다');
  await back('2027-01-05', 'B2');
  again(v, { tab: 'money', id: 'goal', seq: 3 });
  await v.until(() => /목표까지162,000원/.test(v.text()), '돌려드린 돈까지 읽는다');
  assert.match(v.text(), /지금까지 남은 돈-62,000원지난 주문 환불42,000원, 남은 돈에서 뺐습니다목표까지162,000원/);
  assert.match(v.text(), /건넨 주문으로는 아직 다달이 나가는 돈을 채우지 못했습니다/);
  await s.daily('growth', { op: 'goal', net: 100000, fixed: 0, unit: null, approved: true });
  again(v, { tab: 'money', id: 'goal', seq: 4 });
  await v.until(() => /목표까지142,000원/.test(v.text()), '고친 목표를 읽는다');
  assert.match(v.text(), /지난 주문에서 돌려드린 돈이 이번 달에 남은 돈보다 많습니다/, '모자란 까닭이 돌려드린 돈이면 그렇게 말한다');
});

test('연락해 볼 손님은 까닭과 보낼 글이 한자리에 서고, 연락했다고 적으면 한 달 쉰다. 손님을 지워도 주문은 남는다', async t => {
  const s = shop('people', FOLDER);
  await seed(s);
  const v = await mount(t, s, { target: { tab: 'data', id: 'people', seq: 1 } }), count = (await rowsOf(s)).length;
  const line = name => v.all('.wk-ev').find(x => x.textContent.startsWith(name)), press = (name, label) => v.click([...line(name).querySelectorAll('button')].find(b => b.textContent === label));
  assert.match(v.text(), /지금 연락해 볼 손님이 1명 있습니다/);
  assert.match(v.text(), /동네 꽃집 손님보통 14일마다 주문하셨고, 지난 주문은 12월 8일입니다\./);
  await v.click('보낼 글 복사');
  assert.match(v.copied[0], /지난번 치즈 케이크 1호, 마음에 드셨나요/);
  assert.equal(v.go().textContent, '연락했어요', '복사하면 다음 단추가 노래진다');
  await v.click('연락했어요');
  assert.match(v.toast(), /한 달 동안은 다시 권하지 않습니다/);
  assert.doesNotMatch(v.text(), /연락해 볼 손님/);
  // 적던 글은 손님마다 따로 남는다. 다른 손님을 열어 보거나 같은 단추를 다시 눌러도 지워지지 않는다
  const memo = who => v.at(`d:person:${who}|memo`);
  await press('단골 01', '고치기');
  const kept = memo('단골 01').value;
  await v.type('d:person:단골 01|memo', '새로 적던 글');
  await press('단골 01', '고치기');
  assert.equal(memo('단골 01').value, '새로 적던 글');
  await press('회사 간식', '고치기');
  assert.deepEqual([memo('단골 01'), memo('회사 간식').value === '새로 적던 글'], [null, false]);
  await v.click('손님 더하기');
  for (const [name, say] of [['단골 01', /「단골 01」은 이미 적어 둔 손님입니다/], ['010-1234-5678', /전화번호는 적지 않습니다/], ['김 사장님(강남)', /글자와 숫자, 빈칸으로 28자까지/]]) {
    await v.type('d:person:|code', name);
    assert.match(v.text(), say);
    assert.equal(v.root.querySelector('[data-pan="person"] .wk-go').getAttribute('aria-disabled'), 'true');
  }
  await v.type('d:person:|code', '새 손님');
  assert.equal(v.root.querySelector('[data-pan="person"] .wk-go').getAttribute('aria-disabled'), null);
  await press('단골 01', '고치기');
  assert.equal(memo('단골 01').value, '새로 적던 글');
  await v.type('d:person:단골 01|memo', kept);
  await v.type('d:person:단골 01|issues', '2');
  await v.type('d:person:단골 01|renewal', '2026-12-22');
  await v.click('손님 고치기');
  assert.match(v.text(), /단골 01 손님.*재계약/);
  assert.match(line('단골 01').textContent, /불만/);
  await press('단골 01', '지우기');
  await v.click('정말 지우기');
  assert.equal(line('단골 01'), undefined);
  const rows = await rowsOf(s);
  assert.deepEqual([rows.length, rows.filter(x => x.code === '단골 01').length], [count, 0]);
});

test('되는 시간은 가게의 시간과 잡힌 주문을 보고 찾고, 누르면 칸에 들어간다. 영업시간을 적지 않았으면 그 자리에서 적고 바로 찾는다', async t => {
  const s = shop('slots'), v = await mount(t, s), seen = () => v.all('.wk-pan .wk-lk');
  await v.type('q:new|item', '딸기 케이크 1호');
  await v.type('q:new|count', '2');
  await v.click('되는 시간 보기');
  assert.match(v.text(), /2개를 받을 수 있는 시간오늘 13:\d\d아직 비어 있음/);
  await v.click(seen()[0]);
  assert.deepEqual([v.at('q:new|date').value, /^13:\d\d$/.test(v.at('q:new|time').value)], ['2026-12-22', true]);
  if (!seen().length) await v.click('되는 시간 보기');
  await v.type('q:new|count', '1');
  assert.doesNotMatch(v.text(), /받을 수 있는 시간/, '수량이 바뀌면 앞서 찾은 시간은 맞지 않는다');
  const bare = await mount(t, shop('norule', null, { ...CANON, essence: { ...CANON.essence, pricing: '딸기 케이크 1호 42,000원' } }));
  await bare.type('q:new|item', '딸기 케이크 1호');
  await bare.click('되는 시간 보기');
  assert.equal(bare.go().textContent, '영업시간 저장', '지금 할 일 하나만 노랗다');
  await bare.click('영업시간 저장');
  assert.match(bare.text(), /여는 시각과 닫는 시각을 적어 주세요/);
  await bare.type('d:hours|open', '10:00');
  await bare.type('d:hours|close', '19:00');
  await bare.type('d:hours|w0', true);
  await bare.type('d:hours|lead', '2');
  await bare.type('d:hours|max', '6');
  // 따로 쉬는 날을 더하고 빼는 단추도 이 자리에서 듣는다
  const off = () => bare.all('.wk-ev').map(x => x.textContent);
  for (const day of ['2026-12-25', '2026-12-31']) { await bare.type('d:hours|day', day); await bare.click('더하기'); }
  assert.deepEqual(off(), ['12월 25일 금요일빼기', '12월 31일 목요일빼기']);
  await bare.click(bare.all('.wk-ev button')[0]);
  assert.deepEqual(off(), ['12월 31일 목요일빼기']);
  await bare.click('영업시간 저장');
  assert.match(bare.toast(), /영업시간을 저장했습니다/);
  assert.match(bare.text(), /1개를 받을 수 있는 시간오늘 11:\d\d아직 비어 있음/, '저장하면 다시 누르지 않아도 되는 시간이 선다');
  assert.doesNotMatch(bare.text(), /시간당 제작 한도/);
  assert.equal(bare.at('q:new|item').value, '딸기 케이크 1호', '적던 견적은 그대로다');
  // 영업시간은 저장했는데 다른 줄이 걸려 못 찾으면 까닭만 말하고, 준비에 걸리는 시간만 빠졌으면 그것만 고르게 한다
  const kept = { open: '09:00', close: '18:00', closed: [], holidays: [], leadHours: 2, dayLimit: 8 };
  for (const [name, pricing, value, title, save] of [['torn', '딸기 케이크 1호 42,000원;시간당 제작 한도: 2개;시간당 제작 한도: 3개', kept, /되는 시간을 찾지 못했습니다시간당 제작 한도 설정이 모호합니다/, false], ['nolead', '딸기 케이크 1호 42,000원', { ...kept, leadHours: null }, /준비에 걸리는 시간을 골라 주세요/, true]]) {
    const x = shop(name, null, { ...CANON, essence: { ...CANON.essence, pricing } });
    await x.hours.save(value, '2026-12-22');
    const w = await mount(t, x);
    await w.type('q:new|item', '딸기 케이크 1호');
    await w.click('되는 시간 보기');
    assert.match(w.text(), title);
    assert.doesNotMatch(w.text(), /영업시간을 한 번만 적어 주세요/);
    assert.equal(!!w.btn('영업시간 저장'), save, name);
    if (save) { assert.ok(w.document.activeElement === w.at('d:hours|lead'), '고를 칸에 바로 선다'); assert.doesNotMatch(w.text(), /적어 두면 이미 잡힌 주문까지/); continue; }
    again(w, { tab: 'data', id: 'hours' });
    await w.until(() => w.row('영업시간'), '자료 탭이 열린다');
    assert.match(w.row('영업시간').textContent, /다시 확인해 주세요/, '저장했더라도 함께 볼 줄이 걸렸으면 목록에서도 말한다');
  }
});

test('읽히지 않는 옛 영업시간 줄은 까닭과 함께 바로 아래에서 저장하면 된다고 말한다. 다른 탭으로 보내지 않는다', async t => {
  const v = await mount(t, shop('hours-odd', null, { ...CANON, essence: { ...CANON.essence, pricing: '딸기 케이크 1호 42,000원;영업시간: 아침부터 저녁' } }));
  await v.type('q:new|item', '딸기 케이크 1호');
  await v.click('되는 시간 보기');
  for (const at of ['새 견적', '자료 탭']) {
    if (at === '자료 탭') { again(v, { tab: 'data', id: 'hours' }); await v.until(() => v.head() === '영업시간', '자료 탭이 열린다'); }
    assert.match(v.text(), /「영업시간」 줄이 두 곳에 다르게 적혀 있거나 읽을 수 없습니다\. 아래에서 한 번 저장하면 그 값만 봅니다/, at);
    assert.ok(v.at('d:hours|open') && v.btn('영업시간 저장'), at);
  }
});

test('자료 탭의 영업시간은 옛 줄을 옮겨 보이고, 고친 것만 저장하며, 견적 비서에서 고친 것도 다시 열면 그대로 선다', async t => {
  const s = shop('hours-tab'), v = await mount(t, s, { target: { tab: 'data', id: 'hours' } }), at = k => v.at(`d:hours|${k}`), off = () => v.all('.wk-ev').map(x => x.textContent);
  const seen = () => [at('open').value, at('close').value, [...Array(7).keys()].filter(i => at(`w${i}`).checked), at('lead').value, at('max').value];
  assert.equal(v.head(), '영업시간');
  assert.match(v.row('영업시간').textContent, /맞는지 보고 저장해 주세요/);
  assert.match(v.text(), /내 가게 정보에 적어 두신 것을 옮겨 적었습니다/);
  assert.deepEqual(seen(), ['09:00', '18:00', [0], '4', '']);
  await v.click('영업시간 저장');
  assert.match(v.text(), /하루에 받을 수 있는 수량을 적어 주세요/, '옛 줄에 없던 것은 적어야 한다');
  assert.equal(await s.hours.snapshot(), null);
  await v.type('d:hours|max', '8');
  await v.type('d:hours|day', '2026-12-25');
  await v.click('더하기');
  await v.type('d:hours|day', '2027-01-01');
  assert.deepEqual([off(), at('day').value], [['12월 25일 금요일빼기'], '2027-01-01']);
  await v.click('영업시간 저장');
  assert.deepEqual(await s.hours.snapshot(), { open: '09:00', close: '18:00', closed: [0], holidays: ['2026-12-25', '2027-01-01'], leadHours: 4, dayLimit: 8 }, '더하기를 누르지 않은 날도 빠뜨리지 않는다');
  assert.match(v.row('영업시간').textContent, /09:00~18:00, 일요일 쉼/);
  assert.match(v.text(), /「가격 구조」에 적어 두신 영업시간 줄은 이제 쓰지 않습니다/);
  assert.match(v.text(), /한 시간에 2개까지라고 적어 두신 것도 함께 봅니다/);
  assert.match(v.text(), /지우셔도 됩니다\. 「시간당 제작 한도」 줄은 계속 보고 있으니 남겨 주세요\./, '아직 보는 줄까지 지우라고 하지 않는다');
  assert.equal(v.btn('영업시간 저장').getAttribute('aria-disabled'), 'true', '고친 것이 없으면 저장할 것도 없다');
  await v.click(v.all('.wk-ev button')[0]);
  await v.type('d:hours|w1', true);
  assert.deepEqual(off(), ['2027년 1월 1일 금요일빼기']);
  await v.click('처음대로');
  assert.deepEqual([seen(), off().length], [['09:00', '18:00', [0], '4', '8'], 2]);
  // 견적 비서에서 고친 값: 고치는 중이 아니면 새 값이 서고, 고치는 중이면 적던 것을 버리지 않는다
  await s.hours.save({ ...await s.hours.snapshot(), close: '20:00', leadHours: 5 }, '2026-12-22');
  again(v, { tab: 'data', id: 'hours' });
  await v.until(() => at('close').value === '20:00', '밖에서 고친 값이 보인다');
  assert.deepEqual([at('lead').value, v.text().includes('5시간')], ['5', true], '목록에 없는 시간도 그대로 보인다');
  await v.type('d:hours|max', '12');
  await s.hours.save({ ...await s.hours.snapshot(), open: '08:00' }, '2026-12-22');
  await v.click('영업시간 저장');
  assert.match(v.say(), /그사이 자료가 바뀌었습니다/);
  assert.equal((await s.hours.snapshot()).dayLimit, 8, '못 본 값을 덮지 않는다');
  assert.deepEqual([at('max').value, at('open').value], ['12', '08:00'], '고치던 칸은 두고 나머지는 새 값으로 바뀐다');
  await v.click('영업시간 저장');
  assert.deepEqual([(await s.hours.snapshot()).dayLimit, (await s.hours.snapshot()).open], [12, '08:00']);
});

test('손님과 알고 오신 곳을 한 번에 적고, 기록이 길면 최근 다섯 줄만 보였다가 모두 편다', async t => {
  const s = shop('memo'), o = await booked(s);
  for (let i = 0; i < 6; i++) await s.daily('ledger', { ...ref(o), op: 'deposit', amount: 1000, due: '' });
  const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), log = () => v.text().match(/1,000원 받음/g).length;
  assert.equal(log(), 5);
  await v.click('지난 기록 1건 더 보기');
  assert.equal(log(), 6);
  await more(v, '손님 적어 두기');
  await v.type(`memo:${o.id}|code`, '단골 02');
  await v.type(`memo:${o.id}|from`, '인스타그램');
  await v.click('새 손님으로 적기');
  assert.match(v.toast(), /단골 02 손님의 주문으로 적었습니다/);
  const [r] = await rowsOf(s);
  assert.deepEqual([r.code, r.channel], ['단골 02', '인스타그램']);
});

test('메일로 온 답은 주문에서 읽고 바로 적고, 다달이 나가는 돈은 아직 쓰는지 물어 나눈다', async t => {
  const s = shop('heard', FOLDER);
  await seed(s);
  mail(s, 'T1', '수신', new Date(2026, 11, 21, 19), '2개로 늘려 주세요. 주차 되나요?');
  const v = await mount(t, s), said = () => [...v.root.querySelectorAll('[data-draft]')].map(x => x.textContent);
  await v.click(v.row('답 확인하기'));
  assert.deepEqual([v.kick(), v.go().textContent, said()[0]], ['답이 온 견적', '이대로 하겠대요', '2개로 늘려 주세요. 주차 되나요?']);
  assert.match(said()[1], /안녕하세요/, '물은 것이 있으면 답장할 글도 함께 둔다');
  await v.click('글 복사');
  assert.equal(v.copied.at(-1), said()[1]);
  await v.click('바꿔 달래요');
  assert.equal(v.head(), '딸기 케이크 1호');
  await v.until(() => v.at(`${v.root.querySelector('[data-f$="|count"]').dataset.f}`).value === '2', '손님의 글을 읽어 둔 채로 조건 바꾸기가 열린다');
  await v.click('바꾸지 않기');
  await v.click('이대로 하겠대요');
  assert.equal(v.kick(), '예약 확정');
  again(v, { tab: 'money', id: 'rate', seq: 9 });
  assert.match(v.text(), /결과가 나온 견적 11건 가운데 10건이 확정됐습니다\. 3건은 답을 기다리고 있습니다\..*다시 온 손님2건 가운데 2건 확정, 100%/);
  again(v, { tab: 'money', id: 'fixed', seq: 1 });
  assert.match(v.text(), /아직 필요한가요\?예약 앱 이용료2개월 연속, 지난번 12월 5일19,900원/);
  await v.click('쓰고 있어요');
  assert.match(v.text(), /되풀이되는 것을 모두 확인하셨습니다.*쓰고 있는 것예약 앱 이용료/);
  await v.click('다시 고르기');
  await v.click('안 써요');
  assert.match(v.text(), /안 쓰는 것으로 적음.*해지하셨는지/);
});

test('휴대폰은 여섯 자리 번호가 맞아야 열리고, 거기서 적은 것은 「이대로 넣기」를 눌러야 적힌다. 다른 일과 겹쳐도 잃지 않고, 칸을 떠나면 끊긴다', async t => {
  const s = shop('pair'), o = await make(s), p = phone(['10.0.0.5', '192.168.0.12']);
  t.after(p.done);
  t.mock.method(Date, 'now', () => Number(s.clock.at));
  let gate = null;
  const v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 }, wrap: api => ({ ...api, run: async a => { if (gate && /"cmd":"link"/.test(a.payload || '')) await gate; return api.run(a); } }) });
  const at = k => v.at(`phone:${o.id}|${k}`), kept = async () => (await s.studio('open')).model.daily.mobile.orders.find(x => x.id === o.id).review;
  const pair = async () => { if (!at('spot')) { await v.click('우리 가게 Wi-Fi에서 QR 열기'); assert.ok(v.document.activeElement === at('spot'), '새로 선 칸으로 옮겨 준다'); } assert.equal(at('spot').value, '192.168.0.12', '연결이 여럿이면 어느 것인지 먼저 고르게 한다'); await v.click('우리 가게 Wi-Fi에서 QR 열기'); assert.equal(v.root.querySelector('.wk-qr').getAttribute('role'), 'img'); const hi = await p.join(); await v.until(() => at('pin'), '번호를 적을 칸이 선다'); return hi; };
  await more(v, '휴대폰에서 다시 보기');
  let hi = await pair();
  assert.ok(v.document.activeElement === at('pin'), '번호 칸에 바로 적을 수 있다');
  await v.type(`phone:${o.id}|pin`, '000000');
  await v.click('이 휴대폰이 맞아요');
  await v.until(() => /번호가 다르거나 연결이 끝났습니다/.test(v.say()), '틀린 번호를 알린다');
  assert.equal((await p.ask('/open', hi.key)).code, 403, '번호가 틀리면 바로 끊는다');
  hi = await pair();
  await v.type(`phone:${o.id}|pin`, hi.pin);
  const yes = v.btn('이 휴대폰이 맞아요');
  yes.click();
  yes.click();
  await v.until(() => /휴대폰에 견적이 열렸습니다/.test(v.text()), '맞는 번호면 열리고, 두 번 눌러도 끊기지 않는다');
  await pause(50);
  assert.match(v.text(), /휴대폰에 견적이 열렸습니다/);
  assert.match((await p.ask('/open', hi.key)).html, /내 견적 검토/);
  // 견적 글을 복사하느라 바쁜 동안 답이 와도 「열지 못했다」고 하지 않는다
  let free;
  gate = new Promise(ok => { free = ok; });
  v.btn('견적 글 복사').click();
  assert.equal((await p.ask('/answer', hi.key, { decision: 'approve', amount: 4200, image: '' })).code, 200);
  await pause(1500);
  assert.doesNotMatch(v.text(), /열지 못했습니다/);
  gate = null;
  free();
  await v.until(() => v.btn('이대로 넣기'), '휴대폰에서 적은 것이 나타난다');
  assert.deepEqual([at('amount').value, await kept()], ['4,200', null], '누르기 전에는 적지 않는다');
  await v.click('이대로 넣기');
  assert.match(v.toast(), /휴대폰에서 적은 것을 넣었습니다/);
  const { decision, amount } = await kept();
  assert.deepEqual([decision, amount], ['approve', 4200]);
  await more(v, '휴대폰에서 다시 보기');
  hi = await pair();
  v.room.show({ account: 'qa-owner', target: { tab: 'money', id: 'cash', seq: 9 } });
  await pause(1500);
  assert.equal((await p.ask('/open', hi.key)).code, 403, '칸을 떠나면 끊긴다');
  p.ips = [];
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: o.id, seq: 10 } });
  await more(v, '휴대폰에서 다시 보기');
  await v.click('우리 가게 Wi-Fi에서 QR 열기');
  assert.match(v.text(), /이 PC가 Wi-Fi나 공유기에 연결되어 있지 않습니다/);
});

test('영수증 글자를 읽는 동안 「넣지 않기」를 누르면 버리고, 읽었다고 말하지 않는다', async t => {
  const s = shop('receipt'), o = await make(s), p = phone();
  t.after(p.done);
  t.mock.method(Date, 'now', () => Number(s.clock.at));
  const held = [], v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 }, wrap: api => ({ ...api, run: async a => { if (!/"cmd":"capture"/.test(a.payload || '')) return api.run(a); await new Promise(go => held.push(go)); return { ok: true, revision: a.revision, response: { text: '재료 4,200원' } }; } }) });
  const send = async () => {
    await more(v, '휴대폰에서 다시 보기');
    await v.click('우리 가게 Wi-Fi에서 QR 열기');
    const hi = await p.join();
    await v.until(() => v.at(`phone:${o.id}|pin`), '번호 칸');
    await v.type(`phone:${o.id}|pin`, hi.pin);
    await v.click('이 휴대폰이 맞아요');
    await p.ask('/open', hi.key);
    assert.equal((await p.ask('/answer', hi.key, { decision: 'approve', amount: null, image: 'data:image/jpeg;base64,/9j/AAAA' })).code, 200);
    await v.until(() => v.btn('영수증 글자 읽기'), '영수증이 온다');
  };
  await send();
  v.btn('영수증 글자 읽기').click();
  await v.until(() => held.length, '읽기를 보낸다');
  await v.click('넣지 않기').catch(() => {});
  held.shift()();
  await v.idle();
  assert.deepEqual([/영수증을 읽었습니다/.test(v.toast()), /재료 4,200원/.test(v.text())], [false, false]);
  await v.click('닫기');
  await send();
  v.btn('영수증 글자 읽기').click();
  await v.until(() => held.length, '다시 보낸다');
  held.shift()();
  await v.until(() => /재료 4,200원/.test(v.text()), '읽은 글이 선다');
  assert.match(v.toast(), /영수증을 읽었습니다/);
});

test('새 손님을 적는 사이 그 견적이 바뀌었으면 손님만 따로 남기지 않는다', async t => {
  const s = shop('alone'), o = await make(s), v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } });
  await more(v, '손님 적어 두기');
  await v.type(`memo:${o.id}|code`, '단골 07');
  await v.type(`memo:${o.id}|memo`, '초 두 개');
  await s.studio('issue', { id: o.id, version: o.version, replace: true, item: '딸기 케이크 1호', price: 42000, count: 2, date: '2026-12-24', time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' });
  await v.click('새 손님으로 적기');
  assert.ok(v.root.querySelector('.wk-say.wk-bad'), '저장하지 못한 까닭을 말한다');
  assert.deepEqual([(await s.studio('open')).model.daily.ledger.customers.length, v.at(`memo:${o.id}|memo`)?.value], [0, '초 두 개']);
});

test('그 시각에 다른 품목을 고르면 앞 품목에 정한 깎아 주기는 따라가지 않고, 단추에 적힌 가격으로 만든다', async t => {
  const s = shop('other'), v = await mount(t, s);
  await v.click('할인, 조건, 시안 더 적기');
  for (const [k, x] of [['item', '딸기 케이크 1호'], ['count', '2'], ['date', '2026-12-22'], ['time', '10:00'], ['cut', true], ['cutMin', '2'], ['cutPrice', '30000'], ['terms', '초 두 개 넣기']]) await v.type(`q:new|${k}`, x);
  assert.match(v.text(), /합계 60,000원/);
  await v.click('견적 만들기');
  await v.click('치즈 케이크 1호 39,000원');
  const [o] = (await s.studio('open')).model.orders;
  assert.deepEqual([o.item, o.price, o.count, o.amount, o.tier ?? null, o.terms], ['치즈 케이크 1호', 39000, 2, 78000, null, '']);
});

test('조건을 고치던 사이 그 주문이 바뀌면, 적던 것을 버리지 않고 지금 조건 위에 옮겨 적는다', async t => {
  const s = shop('moved'), o = await booked(s), v = await mount(t, s, { target: { tab: 'orders', id: o.id, seq: 1 } }), f = k => v.at(`q:edit:${o.id}|${k}`).value;
  const move = async (from, date) => { // 다른 곳에서 받는 날을 바꾸고 손님이 승낙했다
    await s.studio('issue', { id: from.id, version: from.version, replace: true, amend: true, item: from.item, price: from.price, count: from.count, date, time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' });
    const next = (await s.studio('open')).model.orders.find(x => x.id === from.id).pending;
    await s.studio('accept', { id: from.id, version: next.version, approved: true, manual: true });
    return (await s.studio('open')).model.orders.find(x => x.id === from.id);
  };
  await more(v, '조건 바꾸기');
  await v.type(`q:edit:${o.id}|count`, '2');
  await v.click('할인, 조건, 시안 더 적기');
  await v.type(`q:edit:${o.id}|terms`, '초 두 개');
  await v.click(v.row('딸기 케이크 1호'));
  const two = await move(o, '2026-12-26');
  // 닫아 두었다 다시 열면 새 날짜 위에 앞서 적던 수량과 조건이 있다
  again(v, { tab: 'orders', id: o.id, seq: 2 });
  await v.until(() => /12월 26일/.test(v.row('딸기 케이크 1호').textContent), '바뀐 날이 보인다');
  await more(v, '조건 바꾸기');
  assert.deepEqual(['date', 'count', 'terms'].map(f), ['2026-12-26', '2', '초 두 개']);
  // 칸을 연 채로 바뀌었으면 만들기 전에 한 번 말하고, 다시 누르면 만든다
  const three = await move(two, '2026-12-28');
  again(v);
  await v.until(() => v.row('딸기 케이크 1호') && /12월 28일/.test(v.row('딸기 케이크 1호').textContent), '바뀐 날이 보인다');
  await v.click('바뀐 견적 만들기');
  assert.match(v.say(), /적으신 것을 지금 조건에 옮겨 적었습니다/);
  assert.deepEqual(['date', 'count', 'terms'].map(f), ['2026-12-28', '2', '초 두 개']);
  await v.click('바뀐 견적 만들기');
  const now = (await s.studio('open')).model.orders.find(x => x.id === o.id);
  assert.deepEqual([now.version, now.date, now.count, now.pending.date, now.pending.count, now.pending.terms], [three.version, '2026-12-28', 1, '2026-12-28', 2, '초 두 개']);
});

test('글을 적자마자 만들기를 누르면 한 번만 읽고 확인을 청하며, 읽지 못했으면 그 까닭을 말한다', async t => {
  const s = shop('hurry');
  let reads = 0, down = false;
  const v = await mount(t, s, { wrap: api => ({ ...api, run: async a => { if (!/"cmd":"parse"/.test(a.payload || '')) return api.run(a); reads++; return down ? { ok: false, code: 'READ', message: '글을 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.' } : api.run(a); } }) });
  await v.type('q:new|text', '치즈 케이크 1호 2개 12월 24일 오후 3시에 부탁드려요');
  await v.click('견적 만들기');
  await v.until(() => /읽은 내용을 확인하고 다시 눌러 주세요/.test(v.say()), '읽고 나서 말한다');
  await pause(800);
  assert.deepEqual([reads, v.at('q:new|count').value], [1, '2']);
  await v.click('되는 시간 보기');
  assert.match(v.text(), /2개를 받을 수 있는 시간/);
  await v.click('품목 더하기');
  assert.doesNotMatch(v.text(), /2개를 받을 수 있는 시간/, '수량이 달라지면 앞 수량으로 찾은 시간은 닫는다');
  down = true;
  await v.type('q:new|text', '딸기 케이크 1호 1개로 바꿔서 부탁드려요');
  await v.click('견적 만들기');
  await v.until(() => /글을 읽지 못했습니다/.test(v.say()), '읽지 못한 까닭을 말한다');
});

test('목록의 줄에 초점을 둔 사이 그 줄이 다른 묶음으로 옮겨 가거나 사라져도, 초점은 그 줄이나 지금 고른 줄에 있다', async t => {
  const s = shop('move-row'), a = await booked(s), b = await make(s, { item: '치즈 케이크 1호', price: 39000, date: '2026-12-26' }), v = await mount(t, s, { target: { tab: 'orders', id: a.id, seq: 1 } }), on = () => v.document.activeElement?.dataset?.row, was = v.row('딸기 케이크 1호');
  was.focus();
  await s.daily('ledger', { ...ref(a), op: 'payment', paid: 42000, due: '' });
  await s.daily('ledger', { ...ref(a), op: 'deliver', date: '2026-12-22' });
  again(v);
  await v.until(() => v.kick() === '건넨 주문', '바뀐 단계가 보인다');
  assert.deepEqual([v.row('딸기 케이크 1호') === was, on()], [false, a.id]);
  v.row('치즈 케이크 1호').focus();
  await s.studio('remove', { ...ref(b), confirmed: false, change: false });
  again(v);
  await v.until(() => !v.row('치즈 케이크 1호'), '지운 주문이 사라진다');
  assert.equal(on(), a.id);
});

test('탭 넷의 모든 줄을 눌러도 멈추지 않고, 노란 단추는 하나뿐이며, 화면 글에 빈 값과 가운뎃점이 없다', async t => {
  const s = shop('all', FOLDER);
  await seed(s);
  const v = await mount(t, s), seen = [];
  for (const name of ['주문', '돈', '자주 하는 일', '자료']) {
    await v.click(v.all('[role="tab"]').find(b => b.textContent.startsWith(name)));
    for (const key of v.all('[data-row]').map(x => x.getAttribute('data-row'))) {
      const row = v.all('[data-row]').find(x => x.getAttribute('data-row') === key);
      if (!row) continue;
      row.click();
      const at = `${name}/${key}`, text = v.text();
      seen.push(at);
      assert.ok(v.head(), at);
      assert.ok(v.all('.wk-detail .wk-go').length <= 1, `${at}: 노란 단추 ${v.all('.wk-detail .wk-go').map(b => b.textContent).join(' / ')}`);
      assert.doesNotMatch(text, /undefined|null|NaN|\[object|[·—]/, at);
    }
  }
  assert.ok(seen.length > 24, `${seen.length}줄`);
  for (const [tab, id] of [['routine', 'new'], ['routine', 'new-job'], ['routine', 'new-lesson'], ['routine', 'new-recipe']]) { v.room.show({ account: 'qa-owner', target: { tab, id, seq: id } }); assert.ok(v.head()); assert.ok(v.all('.wk-detail .wk-go').length <= 1, id); }
});

test('보고서로 보던 표가 업무 폴더에서 빠지면 까닭을 말하고, 다시 넣으면 이어서 매주 만든다', async t => {
  const s = shop('lesson', FOLDER), file = path.join(s.data, '주문.csv'), rows = fs.readFileSync(file, 'utf8');
  await s.run({ action: 'connect' });
  const v = await mount(t, s, { target: { tab: 'routine', id: 'new-lesson', seq: 1 } });
  let seq = 2;
  const reread = async () => { v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'folder', seq: seq++ } }); await v.click('다시 읽기'); v.room.show({ account: 'qa-owner', target: { tab: 'routine', id: 'new-lesson', seq: seq++ } }); };
  await v.type('r:lesson|sheet', '주문');
  await v.click('지금 표로 보기');
  assert.match(v.text(), /지금 표로 만든 보고서/);
  fs.rmSync(file);
  await reread();
  await v.click('매주 이대로 만들기');
  assert.deepEqual([v.say(), v.at('r:lesson|sheet').value], ['연결한 표에 자료가 없습니다.', '주문'], '까닭을 말하고, 고른 것은 그대로 남는다');
  fs.writeFileSync(file, rows);
  await reread();
  await v.click('매주 이대로 만들기');
  assert.equal((await s.studio('open')).model.training.list.length, 1);
  assert.match(v.text(), /마다 업무 폴더의 최신 표로 만듭니다/, '만든 보고서를 바로 보여 준다');
});

test('좁은 폭에서도 칸이 넘치지 않고, 감춘 것은 보이지 않으며, 이름이 앱의 다른 화면과 겹치지 않는다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-work.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\.wk \[hidden\]\{display:none!important\}/);
  assert.match(css, /:is\(\.wk-list,\.wk-detail\)\{min-width:0;min-height:0;/);
  assert.doesNotMatch(css, /underline|text-shadow|backdrop-filter/);
  // 고르는 칸은 화살표 자리를 비워 두고, 키보드로 옮겨 오면 단추처럼 굵은 테두리가 선다
  const at = rule => { const i = css.indexOf(rule); assert.ok(i >= 0, rule); return i; };
  assert.ok(at('.wk .wk-f select{padding-right:34px') > at('.wk .wk-f :is(input,select){width:100%'));
  assert.doesNotMatch(/\.wk :is\(\.wk-f input,\.wk-f textarea,select\)\{([^}]*)\}/.exec(css)[1], /outline/);
  const outside = new Set(['orb-stage', 'room-work', 'wk', 'scrolled']);
  const names = [...css.matchAll(/([^{}]+)\{/g)].flatMap(m => [...m[1].matchAll(/\.([a-zA-Z][\w-]*)/g)].map(x => x[1]));
  assert.deepEqual([...new Set(names)].filter(n => !n.startsWith('wk-') && !outside.has(n)), []);
});

test('메일에서 온 주문은 견적 비서를 그 자리에서 열고, 열지 못하면 방이 말한다. 확인할 것이 있을 때만 노란 단추다', async t => {
  let ok = true;
  const s = shop('mail'), mail = (over = {}) => ({ id: 'M1', step: 'today', item: '치즈 케이크', count: 1, date: '2026-12-26', time: '11:00', amount: 39000, balance: 9000, source: '견적 비서', ...over }), box = { row: mail({ blocked: true }) };
  const put = r => { const m = r?.data && r.model ? r.model : r?.model; if (m?.daily?.ledger) m.daily.ledger.external = [box.row]; return r; };
  const v = await mount(t, s, { target: { tab: 'orders', id: 'x:M1' }, wrap: api => ({ snapshot: api.snapshot, run: async a => put(await api.run(a)) }) });
  const asked = () => v.said.filter(a => a.act === 'estimate').length;
  assert.equal(v.head(), '치즈 케이크');
  assert.match(v.text(), /견적 비서에서 원래 메일을 열어 주세요/);
  assert.deepEqual(v.all('.wk-detail .wk-go').map(b => b.textContent), ['견적 비서 열기']);
  await v.click('견적 비서 열기');
  assert.equal(asked(), 1);
  // 답이 「열렸다」가 아니면 말한다(이 시험의 창은 답을 주지 않는다)
  await v.until(() => /견적 비서를 열지 못했습니다/.test(v.say()), '열지 못한 까닭을 말하지 않는다');
});

test('이전 가게 주문에서 가져온 초안은 폴더를 바꾸면 단가와 함께 비운다', async t => {
  const s = shop('library-folder', FOLDER);
  await s.run({ action: 'connect' });
  await booked(s, { date: '2026-12-26', time: '14:00' });
  const v = await mount(t, s, { target: { tab: 'data', id: 'backup', seq: 1 } });
  await v.click('주문 찾기');
  await v.click('새 견적으로 열기');
  assert.equal(v.at('q:new|price').value, '42,000');
  v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'folder', seq: 2 } });
  s.move('둘째 가게 자료');
  await v.click('다른 폴더로 바꾸기');
  assert.equal(v.head(), '둘째 가게 자료');
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: 'new', seq: 3 } });
  assert.deepEqual(['item', 'price'].map(k => v.at('q:new|' + k).value), ['', '']);
});

test('새로 붙인 그림에서 읽은 문의를 지난 주문이 덮지 않는다', async t => {
  const s = shop('library-photo');
  await booked(s);
  const v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 }, wrap: api => ({ ...api, run: async a => (a.payload || '').includes('"cmd":"capture"') ? { ok: true, revision: a.revision, response: { text: '딸기 케이크 1호 3개 12월 26일 오후 3시' } } : api.run(a) }) });
  v.document.dispatchEvent(new v.window.Event('paste', { bubbles: true, cancelable: true, clipboardData: { files: [{ type: 'image/png', size: 100 }] } }));
  await v.until(() => v.at('q:new|count').value === '3', '그림에서 수량을 읽음');
  v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'backup', seq: 2 } });
  await v.click('주문 찾기');
  await v.click('새 견적으로 열기');
  assert.match(v.text(), /작성 중인 견적/);
  v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: 'new', seq: 3 } });
  assert.equal(v.at('q:new|count').value, '3');
  await v.click('모두 비우기');
  v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'backup', seq: 4 } });
  await v.click('주문 찾기');
  await v.click('새 견적으로 열기');
  assert.equal(v.at('q:new|count').value, '1');
});

test('주문 찾기를 반복해도 누른 단추와 자판 초점이 제자리에 남는다', async t => {
  const s = shop('library-focus');
  await booked(s);
  const v = await mount(t, s, { target: { tab: 'data', id: 'backup', seq: 1 } });
  await v.click('주문 찾기');
  const find = v.btn('주문 찾기');
  await v.click(find);
  assert.equal(v.btn('주문 찾기') === find, true, '누른 단추를 새로 만들지 않는다');
  assert.equal(v.document.activeElement === find, true, '결과가 열려도 누른 단추에 초점이 남는다');
  assert.match(v.text(), /약속일/);
});
test('가게를 바꾸면 직접 받은 문의는 남기고 앞 가격표에서 가져온 값은 지운다', async t => {
  for (const manual of [false, true]) {
    const s = shop('price-folder-' + manual, FOLDER);
    await s.run({ action: 'connect' });
    const v = await mount(t, s, { target: { tab: 'orders', id: 'new', seq: 1 } });
    await v.type('q:new|item', '딸기 케이크 1호');
    assert.equal(v.at('q:new|price').value, '42,000');
    if (manual) await v.type('q:new|price', '45000');
    v.room.show({ account: 'qa-owner', target: { tab: 'data', id: 'folder', seq: 2 } });
    s.move('둘째 가게 자료');
    await v.click('다른 폴더로 바꾸기');
    v.room.show({ account: 'qa-owner', target: { tab: 'orders', id: 'new', seq: 3 } });
    assert.equal(v.at('q:new|item').value, '딸기 케이크 1호');
    assert.equal(v.at('q:new|price').value, manual ? '45,000' : '');
  }
});

test('정기 견적은 글에 없는 날짜를 회차에서 채우고 다른 주문을 보던 사이의 추천은 접는다', async t => {
  const s = shop('monthly-text'), o = await booked(s);
  await s.daily('ledger', { op: 'customer', code: '단골 03', memo: '', edit: false });
  await s.daily('ledger', { ...ref(o), op: 'link', code: '단골 03' });
  await s.daily('ledger', { ...ref(o), op: 'monthly', day: 9, take: true });
  s.to(24, 16);
  await s.daily('ledger', { ...ref(o), op: 'deliver', date: '2026-12-24', rest: true });
  const { v } = await opened(t, s, o);
  const source = () => v.all('[data-row]').find(b => b.dataset.row === o.id);
  await v.click(v.all('button').find(b => b.textContent.includes('1월 9일') && b.textContent.endsWith('견적 열기')));
  const q = 'q:monthly:2027-01:' + o.id + '|';
  await v.type(q + 'text', '딸기 케이크 1호 2개 부탁해요', true);
  await v.until(() => v.at(q + 'count').value === '2', '날짜가 없는 문의를 읽는다');
  assert.equal(v.at(q + 'date').value, '2027-01-09');
  await v.type(q + 'text', '1월 11일 오후 4시에 딸기 케이크 1호 3개 부탁해요', true);
  await v.until(() => v.at(q + 'count').value === '3', '손님이 말한 날짜와 시간을 읽는다');
  assert.deepEqual(['date', 'time'].map(k => v.at(q + k).value), ['2027-01-11', '16:00']);
  await v.type(q + 'text', '1월분은 25일 4시로 부탁드려요', true);
  await v.until(() => v.at(q + 'date').value === '2027-01-25', '「25일」은 이 달이 아니라 그 회차의 달에서 센다');
  await v.type(q + 'text', '1월 11일이나 12일에 2개 부탁해요', true);
  await v.until(() => v.at(q + 'date').value === '', '날짜가 두 개라 회차 날짜로 대신하지 않는다');
  await v.click(source());
  await v.click('같은 조건으로 새 견적');
  const key = 'q:again:' + o.id + '|date';
  await v.type(key, '2027-01-12');
  await v.click('되는 시간 보기');
  assert.ok(v.all('.wk-pan .wk-lk').length);
  await v.click(source());
  await v.click('같은 조건으로 새 견적');
  assert.equal(v.at(key).value, '2027-01-12');
  assert.ok(v.btn('되는 시간 보기'), '전에 받은 추천은 닫고 날짜는 남긴다');
});

test('정기 견적을 쓰다 떠나도 일반 재주문은 따로 열리고 정기 견적에는 적던 날짜가 남는다', async t => {
  const s = shop('monthly-draft'), o = await booked(s);
  await s.daily('ledger', { op: 'customer', code: '단골 02', memo: '', edit: false });
  await s.daily('ledger', { ...ref(o), op: 'link', code: '단골 02' });
  await s.daily('ledger', { ...ref(o), op: 'monthly', day: 9, take: true });
  s.to(24, 16);
  await s.daily('ledger', { ...ref(o), op: 'deliver', date: '2026-12-24', rest: true });
  const { v, row } = await opened(t, s, o);
  const monthly = () => v.all('button').find(b => b.textContent.includes('1월 9일') && b.textContent.endsWith('견적 열기'));
  const source = () => v.all('[data-row]').find(b => b.dataset.row === o.id);
  const date = () => v.all('input').find(el => el.dataset.f?.endsWith('|date') && el.dataset.f.startsWith('q:'));
  await v.click(monthly());
  assert.equal(date().value, '2027-01-09');
  await v.click('되는 시간 보기');
  await v.click(v.all('.wk-pan .wk-lk')[0]);
  const slot = () => [date().value, v.at(date().dataset.f.replace('|date', '|time')).value];
  const picked = slot();
  assert.equal(picked[0].slice(0, 7), '2027-01', '정기 견적과 같은 달의 시간만 추천한다');
  assert.notDeepEqual(picked, ['2027-01-09', '15:00']);
  await v.click(source());
  await v.click(monthly());
  assert.deepEqual(slot(), picked, '단추로만 고른 시간도 다시 열 때 남는다');
  await v.type(date().dataset.f, '2027-01-11');
  await v.type('s|q', '딸기');
  assert.equal(date()?.value, '2027-01-11', '원래 주문이 검색 결과에 있으면 쓰던 정기 견적을 유지한다');
  await v.click('모든 주문 보기');
  assert.equal(date()?.value, '2027-01-11', '검색을 풀어도 작성 중인 정기 견적이 남는다');
  assert.doesNotMatch(v.text(), /이번 달 준비 목록/);
  await v.click(source());
  await v.click('같은 조건으로 새 견적');
  assert.equal(date().value, '', '정기 견적의 날짜가 섞이지 않는다');
  await v.type(date().dataset.f, '2027-01-12');
  await v.click('견적 만들기');
  assert.equal((await row()).monthly.used, false);
  await v.click(source());
  await v.click(monthly());
  assert.equal(date().value, '2027-01-11');
  assert.match(v.kick(), /1월 정기 견적/);
  await v.type(date().dataset.f, '2027-02-01');
  await v.click('견적 만들기');
  assert.match(v.text(), /정기 견적은 해당 달/);
  assert.equal((await row()).monthly.used, false);
  await v.type(date().dataset.f, '2027-01-11');
  await v.click('견적 만들기');
  assert.equal((await row()).monthly.used, true);
  const rows = await rowsOf(s);
  assert.deepEqual(rows.filter(r => r.id !== o.id).map(x => x.date).sort(), ['2027-01-11', '2027-01-12']);
});

test('이미 받은 돈보다 적은 변경 견적은 확인도 발행도 되지 않으며 단가를 바로잡으면 풀린다', async t => {
  const s = shop('rest-floor'), o = await booked(s, { count: 2 });
  await paid(s, o, 60000);
  await s.daily('ledger', { ...ref(o), op: 'part', date: '2026-12-22', qty: [1], nextDate: o.date, nextTime: o.time });
  const { v, row } = await opened(t, s, o), at = k => `care:${o.id}:offerRest|${k}`;
  await v.click('남은 수량 변경 견적');
  await v.type(at('spec'), '포장 변경');
  await v.type(at('price'), '10000');
  assert.match(v.text(), /이미 받은 60,000원보다 적은 금액/);
  assert.equal(v.at(at('sure')).disabled, true);
  assert.equal(off(v, '변경 견적 만들기'), true);
  assert.equal((await row()).proposal, null);
  await v.type(at('price'), '18000');
  assert.equal(v.at(at('sure')).disabled, false);
  await v.type(at('sure'), true);
  await v.click('변경 견적 만들기');
  assert.equal((await row()).proposal.total, 60000);
});
test('이상이 있는 상품을 다시 건네면 손님의 새 답으로 해결 완료를 직접 기록할 수 있다', async t => {
  const s = shop('redeliver'), o = await booked(s);
  const act = (op, extra) => s.daily('ledger', { ...ref(o), op, ...extra });
  await paid(s, o, 42000);
  await act('deliver', { date: '2026-12-22' });
  await act('ack', { status: 'issue', note: '장식이 떨어짐' });
  await act('remake', { item: o.item, qty: 1, seq: 0, reason: '장식 교환', minutes: 10, material: 3000, hour: 12000 });
  const { v, row } = await opened(t, s, o), ack = k => `care:${o.id}:ack|${k}`;
  await v.click('다시 건넸어요');
  await v.type(`care:${o.id}:redeliver|sure`, true);
  await v.click('확인하고 저장');
  assert.equal((await row()).ack, null);
  assert.match(v.text(), /다시 건넸습니다/);
  await v.click('수령 확인');
  assert.match(v.at(ack('status')).textContent, /해결 완료/);
  await v.type(ack('status'), 'resolved');
  await v.type(ack('sure'), true);
  await v.click('확인하고 저장');
  assert.deepEqual((await row()).ackHistory.map(a => a.status), ['issue', 'resolved']);
});
test('급행료가 있는 변경 견적은 여러 번 고쳐도 장부와 같은 총액으로 수금 한도를 판단한다', async () => {
  const { restQuote } = await import('../renderer/solio-work-after.mjs');
  const { portions, gross } = createRequire(import.meta.url)('../src/solio-daily-fulfillment.cjs');
  const order = { rate: 5 }, line = { item: '사진', price: 101, count: 2, left: 1 };
  const r = { goods: [line], amount: 212, paid: 222, residualChanges: [] };
  const proposal = price => restQuote(r, { item: line.item, price: String(price) }, order.rate);
  assert.deepEqual(proposal(110), { delta: 10, rate: 5, prior: 101, problem: '' });
  assert.match(proposal(109).problem, /이미 받은/);
  r.goods = [{ ...line, count: 8, left: 6 }, { item: '봉투', price: 15, count: 3, left: 3 }];
  r.paid = 0;
  const amount = () => gross(order, portions(order, r, r.goods));
  r.amount = amount();
  for (const [left, price] of [[6, 115], [4, 109], [4, 117], [1, 95]]) {
    r.goods[0].left = left;
    const q = proposal(price);
    assert.equal(q.problem, '');
    r.residualChanges.push({ item: line.item, from: 8 - left, count: left, price, prior: q.prior });
    r.amount += q.delta;
    assert.equal(r.amount, amount());
  }
});
test('입고량은 천 단위 쉼표를 붙여도 저장하고 잘못 나눈 숫자는 거부한다', async t => {
  const s = shop('batch-group', { 원가: '메뉴,재료,단위,사용수량,매입수량,매입금액\n딸기 케이크 1호,딸기,g,2500,500,3000\n', 재고: '재료,단위,현재고\n딸기,g,0\n' });
  await s.run({ action: 'connect' });
  await booked(s);
  await s.daily('ledger', { op: 'buy', item: '딸기', unit: 'g', qty: '2500', ref: 'X1', eta: '2026-12-23', approved: true });
  const v = await mount(t, s, { target: { tab: 'data', id: 'stock', seq: 1 } });
  await v.click('나눠 받거나 불량이 있어요');
  for (const qty of ['1,2', '12,345', '1.1234']) {
    await v.type('lot:X1:0|qty', qty);
    await v.type('lot:X1:0|sure', true);
    assert.equal(off(v, '이번에 받은 양 저장'), true);
  }
  await v.type('lot:X1:0|qty', '2,000');
  await v.type('lot:X1:0|bad', '1,000');
  assert.match(v.text(), /쓸 수 있는 양 1,000g/);
  await v.type('lot:X1:0|sure', true);
  await v.click('이번에 받은 양 저장');
  const purchase = (await s.studio('open')).model.daily.growth.stock.purchases[0];
  assert.deepEqual([purchase.usable, purchase.left], ['1000', '500']);
});

/* 가게 규칙에 걸려도 이미 약속하셨으면 지나갈 길과, 가격표의 더하는 돈(2026-12-25) */
const RULED = (more = '') => ({ identity: { industry: '케이크 공방' }, essence: { products: '딸기 케이크, 치즈 케이크', pricing: `딸기 케이크 1호 42,000원;치즈 케이크 1호 39,000원;${more}영업시간: 09:00~18:00;최소 준비시간: 48시간;하루 제작 한도: 2개` } });
const fillNew = async (v, o) => { for (const [k, x] of Object.entries(o)) await v.type(`q:new|${k}`, x); };
test('준비시간이 모자란 때라도 이미 약속하셨으면 이대로 만들고, 때를 고치면 다시 여쭌다. 지난 시각에는 그 단추가 없다', async t => {
  const s = shop('promise', {}, RULED()), v = await mount(t, s), orders = async () => (await s.studio('open')).model.orders;
  await fillNew(v, { item: '딸기 케이크 1호', date: '2026-12-22', time: '08:00' });
  await v.click('견적 만들기');
  assert.match(v.text(), /이미 지난 시각입니다\./);
  assert.equal(v.btn('이대로 만들기'), undefined, '지난 시각은 넘기지 못한다');
  await fillNew(v, { date: '2026-12-23', time: '14:00' });
  await v.click('견적 만들기');
  assert.match(v.text(), /준비시간이 부족합니다\. 가게의 준비시간은 48시간인데 29시간 남았습니다\.이미 약속하셨거나 맞출 수 있으면 이대로 만드셔도 됩니다\./);
  assert.match(v.text(), /이때는 됩니다/, '다른 때도 그대로 권한다');
  await v.type('q:new|time', '15:00');
  assert.equal(v.btn('이대로 만들기'), undefined, '때를 고치면 앞에서 본 까닭은 거둔다');
  await v.click('견적 만들기');
  assert.equal((await orders()).length, 0, '다시 여쭙는다');
  await v.click('이대로 만들기');
  assert.deepEqual([v.kick(), (await orders()).map(o => [o.time, o.agreed.of])], ['아직 안 보낸 견적', [['15:00', ['lead']]]]);
  await v.click('견적 글 복사');
  assert.match(v.copied[0], /12월 23일 수요일 오후 3시에 딸기 케이크 1호 가능합니다/);
  await v.click('보냈어요');
  await v.click('이대로 하겠대요');
  assert.equal(v.kick(), '예약 확정');
  // 확정한 약속에 초 하나를 더하는 일은 준비시간으로 다시 막지 않는다
  await more(v, '조건 바꾸기');
  await v.click('비용 더하기');
  const id = (await orders())[0].id;
  await v.type(`q:edit:${id}|x0.item`, '숫자 초');
  await v.type(`q:edit:${id}|x0.price`, '1000');
  await v.click('바뀐 견적 만들기');
  assert.equal((await rowsOf(s))[0].amend?.amount, 43000);
});

test('까닭을 알고 넘긴 뒤에 가격을 여쭈어도, 어느 쪽으로 답하든 넘긴 것은 다시 묻지 않는다', async t => {
  for (const [i, [name, price]] of [['이 금액으로 만들기', 250000], ['가격표대로 고치기', 300000]].entries()) {
    const canon = WEEK(), s = shop(`both${i}`, {}, { ...canon, essence: { ...canon.essence, pricing: canon.essence.pricing.replace('4시간', '120시간') } }), v = await mount(t, s);
    await fillNew(v, { item: '가족사진', date: '2026-12-26', time: '14:00' });
    await v.click('견적 만들기');
    assert.match(v.text(), /가게의 준비시간은 120시간인데 101시간 남았습니다\./);
    await v.click('이대로 만들기');
    assert.match(v.text(), /받는 날의 가격은 가격표의 「주말 가족사진」 300,000원입니다\. 지금 적힌 250,000원이 맞나요\?/);
    assert.doesNotMatch(v.text(), /준비시간이 부족합니다/);
    await v.click(name);
    const [o] = (await s.studio('open')).model.orders;
    assert.deepEqual([o.agreed.of, o.price, v.kick()], [['lead'], price, '아직 안 보낸 견적'], name);
  }
});

test('품목 더하기에서 가격표의 더하는 돈을 고르면 비용 줄이 되어 만드는 수량에 세지 않고, 이름을 바꾸면 품목으로 돌아온다', async t => {
  const s = shop('charge', {}, RULED('토퍼 추가금 3,000원;인원 추가 1인 20,000원;배송비 3,500원;')), v = await mount(t, s), options = id => [...v.root.querySelectorAll(`#${id} option`)].map(o => o.value), list = f => v.at(`q:new|${f}`).getAttribute('list'), price = i => v.at(`q:new|x${i}.price`).value;
  const goods = ['딸기 케이크 1호', '치즈 케이크 1호'], fees = ['토퍼 추가금', '인원 추가', '배송비'];
  assert.deepEqual([options('wk-items'), options('wk-lines'), options('wk-fees')], [goods, [...goods, ...fees], fees]);
  await fillNew(v, { item: '딸기 케이크 1호', count: '2', date: '2026-12-26', time: '14:00' });
  await v.click('품목 더하기');
  assert.deepEqual([list('item'), list('x0.item')], ['wk-items', 'wk-lines']);
  await v.type('q:new|x0.item', '토퍼 추가금');
  assert.deepEqual([price(0), v.at('q:new|x0.count')?.value], ['3,000', '1']);
  assert.match(v.text(), /더하는 돈이라 만드는 수량에는 세지 않습니다\.[\s\S]*합계 87,000원/);
  await v.type('q:new|x0.item', '치즈 케이크 1호');
  assert.equal(price(0), '39,000');
  assert.doesNotMatch(v.text(), /만드는 수량에는 세지 않습니다/);
  await v.type('q:new|x0.item', '토퍼 추가금');
  // 「비용 더하기」에서도 이름을 고르면 금액이 들어가고, 손으로 적은 금액은 지킨다
  await v.click('비용 더하기');
  assert.equal(list('x1.item'), 'wk-fees');
  await v.type('q:new|x1.item', '배송비');
  assert.equal(price(1), '3,500');
  await v.type('q:new|x1.price', '4,000');
  await v.type('q:new|x1.item', '인원 추가 1인');
  assert.equal(price(1), '4,000');
  await v.type('q:new|x1.item', '배송비');
  await v.click('견적 만들기');
  const [o] = (await s.studio('open')).model.orders;
  assert.deepEqual([o.count, o.amount, o.lines.map(l => [l.item, l.price, l.count, l.fee])], [2, 91000, [['딸기 케이크 1호', 42000, 2, false], ['토퍼 추가금', 3000, 1, true], ['배송비', 4000, 1, true]]], '하루 한도 2개인 가게에서도 막히지 않는다');
  // 만들어 둔 견적을 다시 열어 고쳐도 같다. 토퍼 대신 케이크를 하나 더 하시면 만드는 수량이라 한도를 여쭌다. 「비용 더하기」로 적은 줄은 이름을 고쳐도 비용이다
  await more(v, '조건 바꾸기');
  const ed = f => `q:edit:${o.id}|${f}`, line = async () => (await s.studio('open')).model.orders[0].lines.map(l => [l.item, l.price, l.fee]);
  await v.type(ed('x0.item'), '치즈 케이크 1호');
  assert.match(v.text(), /가격표에는 39,000원/, '앞의 금액이 남았다고 알린다');
  await v.type(ed('x0.price'), '39000');
  await v.type(ed('x1.item'), '치즈 상자');
  assert.equal(v.at(ed('x1.count')), null);
  await v.click('바뀐 견적 만들기');
  assert.match(v.text(), /3개는 하루 제작 한도 2개를 넘습니다\./);
  assert.deepEqual(await line(), o.lines.map(l => [l.item, l.price, l.fee]), '여쭙는 동안에는 앞의 견적 그대로다');
  await v.click('이대로 만들기');
  assert.deepEqual(await line(), [['딸기 케이크 1호', 42000, false], ['치즈 케이크 1호', 39000, false], ['치즈 상자', 4000, true]]);
});

test('저절로 넣은 비용의 금액은 그 이름의 것이라, 가격표에 없는 이름으로 고치면 비운다. 값이 둘인 이름은 비용으로 알아보되 금액은 비워 둔다', async t => {
  const s = shop('charge2', {}, RULED('배송비 3,500원;레터링 추가금 3,000원;레터링 추가금 5,000원;')), v = await mount(t, s), at = f => v.at(`q:new|${f}`), options = id => [...v.root.querySelectorAll(`#${id} option`)].map(o => o.value);
  assert.deepEqual([options('wk-fees'), options('wk-lines')], [['배송비'], ['딸기 케이크 1호', '치즈 케이크 1호', '배송비']]);
  await v.click('비용 더하기');
  await v.type('q:new|x0.item', '배송비');
  assert.equal(at('x0.price').value, '3,500');
  await v.type('q:new|x0.item', '주차비');
  assert.equal(at('x0.price').value, '');
  await v.type('q:new|x0.price', '2000');
  await v.type('q:new|x0.item', '주차비(종일)');
  assert.equal(at('x0.price').value, '2,000', '손으로 적은 금액은 지킨다');
  await v.click('품목 더하기');
  await v.type('q:new|x1.item', '레터링 추가금');
  assert.deepEqual([at('x1.price').value, /더하는 돈이라 만드는 수량에는 세지 않습니다/.test(v.text())], ['', true]);
});

test('견적 만들기의 답을 기다리는 사이에 칸을 고치면, 앞의 수량으로 여쭙거나 앞의 값으로 만들지 않는다', async t => {
  for (const [i, [first, then]] of [['3', '8'], ['1', '2']].entries()) {
    const s = shop(`wait${i}`, {}, RULED()), held = []; let hold = true;
    const v = await mount(t, s, { wrap: api => ({ ...api, run: async a => { if (hold && /"cmd":"preview"/.test(a.payload || '')) await new Promise(go => held.push(go)); return api.run(a); } }) }), orders = async () => (await s.studio('open')).model.orders.map(o => [o.count, o.agreed?.of]);
    await fillNew(v, { item: '딸기 케이크 1호', count: first, date: '2026-12-26', time: '14:00' });
    v.btn('견적 만들기').click();
    await v.until(() => held.length === 1);
    await v.type('q:new|count', then);
    hold = false;
    held[0]();
    await v.until(() => /그사이 고치신 칸이 있어 만들지 않았습니다\. 확인하고 다시 눌러 주세요\./.test(v.text() + v.say()));
    assert.deepEqual([v.btn('이대로 만들기'), await orders(), v.at('q:new|count').value], [undefined, [], then], `${first} ${then}`);
    await v.click('견적 만들기');
    if (then === '8') { assert.match(v.text(), /8개는 하루 제작 한도 2개를 넘습니다/); await v.click('이대로 만들기'); }
    assert.deepEqual(await orders(), [then === '8' ? [8, ['limit']] : [2, undefined]]);
  }
});

test('견적을 저장하는 동안에는 칸을 잠그고, 저장하지 못하면 적으신 것을 그대로 돌려준다', async t => {
  const s = shop('sending', {}, RULED()), held = []; let hold = true;
  const v = await mount(t, s, { wrap: api => ({ ...api, run: async a => { if (hold && /"cmd":"issue"/.test(a.payload || '') && !await new Promise(go => held.push(go))) return { ok: false, code: 'DISK', message: '저장하지 못했습니다. 다시 눌러 주세요.' }; return api.run(a); } }) });
  const shut = () => [v.at('q:new|text').disabled, ...['count', 'x0.price', 'date'].map(k => !!v.at(`q:new|${k}`).closest('fieldset').disabled)], orders = async () => (await s.studio('open')).model.orders.map(o => [o.count, o.amount]);
  await fillNew(v, { item: '딸기 케이크 1호', count: '2', date: '2026-12-26', time: '14:00' });
  await v.click('비용 더하기');
  await v.type('q:new|x0.item', '숫자 초');
  await v.type('q:new|x0.price', '1000');
  assert.deepEqual(shut(), [false, false, false, false]);
  for (const ok of [false, true]) {
    v.btn('견적 만들기').click();
    await v.until(() => held.length === 1);
    assert.deepEqual(shut(), [true, true, true, true]);
    held.pop()(ok);
    if (!ok) { await v.until(() => /저장하지 못했습니다\. 다시 눌러 주세요\./.test(v.say())); assert.deepEqual([shut(), v.at('q:new|count').value, await orders()], [[false, false, false, false], '2', []]); }
  }
  hold = false;
  await v.until(() => v.kick() === '아직 안 보낸 견적');
  assert.deepEqual(await orders(), [[2, 85000]]);
});

test('받는 날의 값이 따로 있는 출장비를 고르면 만들기 전에 여쭙고, 가격표대로 고쳐 만든다', async t => {
  const s = shop('daily-fee', {}, WEEK('가족사진 250,000원;주말 가족사진 300,000원;출장비 30,000원;주말 출장비 50,000원'));
  const v = await mount(t, s);
  await fillNew(v, { item: '가족사진', price: '300000', date: '2026-12-26', time: '14:00' });
  await v.click('품목 더하기');
  await v.type('q:new|x0.item', '출장비');
  await v.click('견적 만들기');
  assert.match(v.text(), /받는 날의 「출장비」 가격은 가격표의 「주말 출장비」 50,000원입니다\. 지금 적힌 30,000원이 맞나요\?/);
  await v.click('가격표대로 고치기');
  const [o] = (await s.studio('open')).model.orders;
  assert.deepEqual([o.amount, o.count, o.lines.map(l => [l.item, l.price, l.fee])], [350000, 1, [['가족사진', 300000, false], ['출장비', 50000, true]]]);
});

test('토요일 견적을 월요일로 옮기면 주말 값으로 넣은 비용을 모두 여쭙고, 하나도 말없이 남기지 않는다', async t => {
  const s = shop('moved', {}, WEEK('가족사진 250,000원;출장비 30,000원;주말 출장비 50,000원;추가 보정 1장 10,000원;주말 추가 보정 1장 15,000원')), v = await mount(t, s), order = async () => (await s.studio('open')).model.orders[0];
  await fillNew(v, { item: '가족사진', date: '2026-12-26', time: '14:00' });
  for (const [i, name] of ['출장비', '주말 추가 보정 1장'].entries()) { await v.click('비용 더하기'); await v.type(`q:new|x${i}.item`, name); }
  await v.click('견적 만들기');
  await v.click('가격표대로 고치기');
  const o = await order(), ed = f => `q:edit:${o.id}|${f}`;
  assert.deepEqual([o.amount, o.count], [315000, 1]);
  await more(v, '조건 바꾸기');
  await v.type(ed('date'), '2026-12-28');
  await v.click('바뀐 견적 만들기');
  assert.match(v.text(), /받는 날의 「출장비」 가격은 가격표의 「출장비」 30,000원입니다\. 지금 적힌 50,000원이 맞나요\?주말 추가 보정 1장: 받는 날에는 붙지 않는 비용입니다\./);
  await v.click('가격표대로 고치기');
  assert.match(v.text(), /주말 추가 보정 1장: 받는 날에는 붙지 않는 비용입니다\. 이대로 만들까요\?/);
  await v.click(v.at(ed('x1.item')).closest('fieldset').querySelector('button'));
  await v.click('바뀐 견적 만들기');
  const n = await order();
  assert.deepEqual([n.date, n.amount, n.lines.map(l => [l.item, l.price])], ['2026-12-28', 280000, [['가족사진', 250000], ['출장비', 30000]]]);
});

test('많이 사시면 깎아 드리기로 한 견적도 가격표와 맞지 않는 말은 건너뛰지 않고, 깎아 드리는 조건은 다시 여쭙지 않는다', async t => {
  const s = shop('deal', {}, WEEK('가족사진 250,000원;출장비 30,000원;주말 출장비 50,000원')), v = await mount(t, s), order = async () => (await s.studio('open')).model.orders[0];
  await fillNew(v, { item: '가족사진', count: '3', date: '2026-12-22', time: '14:00' });
  await v.click('할인, 조건, 시안 더 적기');
  await v.type('q:new|cut', true);
  await v.type('q:new|cutMin', '3');
  await v.type('q:new|cutPrice', '230000');
  await v.click('비용 더하기');
  await v.type('q:new|x0.item', '출장비');
  await v.click('견적 만들기');
  const o = await order(), ed = f => `q:edit:${o.id}|${f}`;
  assert.deepEqual([o.amount, o.price, o.tier.sale], [720000, 230000, 230000], '깎아 드리는 조건만 있으면 바로 만든다');
  await more(v, '조건 바꾸기');
  await v.type(ed('date'), '2026-12-26');
  await v.click('바뀐 견적 만들기');
  assert.match(v.text(), /「주말 출장비」 50,000원입니다/);
  assert.doesNotMatch(v.text(), /정상가|적용 단가/, '깎아 드리는 조건을 장부 말로 다시 읽어 드리지 않는다');
  assert.equal((await order()).version, o.version, '여쭙기 전에는 만들지 않는다');
  await v.click('가격표대로 고치기');
  if ((await order()).version === o.version) await v.click('이 금액으로 만들기');
  const n = await order();
  assert.deepEqual([n.date, n.lines.map(l => [l.item, l.price])], ['2026-12-26', [['가족사진', 230000], ['출장비', 50000]]]);
});

test('평일 숙박 견적을 토요일로 옮기면 금토 가격을 여쭙고, 고치면 이름도 함께 바뀐다', async t => {
  const s = shop('stay', {}, WEEK('숙박 평일(월~목) 120,000원;숙박 금토 180,000원;바비큐 30,000원')), v = await mount(t, s), order = async () => (await s.studio('open')).model.orders[0];
  await fillNew(v, { item: '숙박 평일(월~목)', date: '2026-12-30', time: '15:00' });
  await v.click('견적 만들기');
  const o = await order(), ed = f => `q:edit:${o.id}|${f}`;
  assert.deepEqual([o.item, o.amount], ['숙박 평일(월~목)', 120000]);
  await more(v, '조건 바꾸기');
  await v.type(ed('date'), '2027-01-02');
  await v.click('바뀐 견적 만들기');
  assert.match(v.text(), /받는 날의 가격은 가격표의 「숙박 금토」 180,000원입니다\. 지금 적힌 120,000원이 맞나요\?/);
  await v.click('가격표대로 고치기');
  const n = await order();
  assert.deepEqual([n.item, n.amount, n.date], ['숙박 금토', 180000, '2027-01-02']);
  // 월요일로 다시 옮기며 금액을 먼저 고쳐 적었어도, 이름이 금토 그대로면 여쭌다
  await more(v, '조건 바꾸기');
  await v.type(ed('date'), '2027-01-04');
  await v.type(ed('price'), '120000');
  await v.click('바뀐 견적 만들기');
  assert.match(v.text(), /받는 날의 상품은 가격표의 「숙박 평일\(월~목\)」입니다\. 지금 적힌 「숙박 금토」 그대로 만들까요\?/);
  assert.ok(v.btn('이대로 만들기'), '금액은 맞으니 「이 금액으로 만들기」라고 하지 않는다');
  await v.click('가격표대로 고치기');
  assert.deepEqual([(await order()).item, (await order()).amount], ['숙박 평일(월~목)', 120000]);
});

test('목요일에 들어와 이틀을 묵는 견적은 묻지 않고 만든다. 깎아 드리던 평일 숙박을 토요일로 옮기면 깎은 가격도 그대로 둘지 여쭌다', async t => {
  const s = shop('nights', {}, WEEK('숙박 평일(월~목) 120,000원;숙박 금토 180,000원;바비큐 30,000원')), v = await mount(t, s), order = async () => (await s.studio('open')).model.orders[0];
  await fillNew(v, { item: '숙박 평일(월~목)', date: '2026-12-24', time: '15:00' });
  await v.click('품목 더하기');
  await v.type('q:new|x0.item', '숙박 금토');
  await v.click('견적 만들기');
  assert.equal((await order()).amount, 300000);
  await v.click('새 견적');
  await fillNew(v, { item: '숙박 평일(월~목)', count: '2', date: '2026-12-29', time: '15:00' });
  await v.click('할인, 조건, 시안 더 적기');
  for (const [k, x] of [['cut', true], ['cutMin', '2'], ['cutPrice', '100000']]) await v.type(`q:new|${k}`, x);
  await v.click('견적 만들기');
  const o = (await s.studio('open')).model.orders.find(x => x.tier), now = async () => (await s.studio('open')).model.orders.find(x => x.id === o.id);
  assert.equal(o.amount, 200000);
  await more(v, '조건 바꾸기');
  await v.type(`q:edit:${o.id}|date`, '2027-01-02');
  await v.click('바뀐 견적 만들기');
  await v.click('가격표대로 고치기');
  assert.match(v.text(), /가격표대로 고쳤습니다\. 2개부터 깎아 드리는 가격은 100,000원 그대로입니다\. 합계 200,000원으로 만들까요\?/);
  assert.equal((await now()).version, o.version, '여쭙기 전에는 만들지 않는다');
  await v.click('깎은 가격 고치기');
  assert.equal(v.document.activeElement.dataset.f, `q:edit:${o.id}|cutPrice`);
  await v.type(`q:edit:${o.id}|cutPrice`, '160000');
  await v.click('바뀐 견적 만들기');
  const n = await now();
  assert.deepEqual([n.item, n.amount, n.date, n.tier.regular], ['숙박 금토', 320000, '2027-01-02', 180000]);
});

test('가격표대로 고치며 깎은 가격이 남거나 급행료가 바뀌면, 바뀐 합계를 보이고 누르셔야 만든다', async t => {
  // 토요일로 옮기며 정상가를 먼저 적어 두어 이름만 고치는 때에도, 평일에 깎아 드리던 가격이 말없이 남지 않는다
  const s = shop('redo-cut', {}, WEEK('숙박 평일(월~목) 120,000원;숙박 금토 180,000원')), v = await mount(t, s), order = async () => (await s.studio('open')).model.orders[0];
  await fillNew(v, { item: '숙박 평일(월~목)', count: '2', date: '2026-12-29', time: '15:00' });
  await v.click('할인, 조건, 시안 더 적기');
  for (const [k, x] of [['cut', true], ['cutMin', '2'], ['cutPrice', '100000']]) await v.type(`q:new|${k}`, x);
  await v.click('견적 만들기');
  const o = await order();
  await more(v, '조건 바꾸기');
  for (const [k, x] of [['date', '2027-01-02'], ['price', '180000']]) await v.type(`q:edit:${o.id}|${k}`, x);
  await v.click('바뀐 견적 만들기');
  assert.match(v.text(), /받는 날의 상품은 가격표의 「숙박 금토」입니다/);
  await v.click('가격표대로 고치기');
  assert.match(v.text(), /가격표대로 고쳤습니다\. 2개부터 깎아 드리는 가격은 100,000원 그대로입니다\. 합계 200,000원으로 만들까요\?/);
  assert.equal((await order()).version, o.version, '누르시기 전에는 만들지 않는다');
  await v.click('이대로 만들기');
  const n = await order();
  assert.deepEqual([n.item, n.amount, n.tier.regular], ['숙박 금토', 200000, 180000]);
  // 평일과 주말의 금액이 같아도 정해 둔 급행료가 다르면 합계가 달라진다
  const r = shop('redo-rate', {}, WEEK('평일 가족사진 250,000원;주말 가족사진 250,000원')), day = '2027-01-16', made = async () => (await r.studio('open')).model.orders.find(x => x.date === day);
  for (const [item, rate, dates] of [['평일 가족사진', 10, ['2026-12-28', '2026-12-29', '2026-12-30']], ['주말 가족사진', 30, ['2026-12-26', '2027-01-02', '2027-01-09']]]) {
    for (const date of dates) await make(r, { item, price: 250000, date, rush: true, rate });
    await r.studio('rule', { item, rate, enable: true });
  }
  const w = await mount(t, r, { target: { tab: 'orders', id: 'new', seq: 1 } });
  await fillNew(w, { item: '평일 가족사진', date: day, time: '15:00', rush: true });
  assert.equal(w.at('q:new|rate').value, '10');
  await w.click('견적 만들기');
  await w.click('가격표대로 고치기');
  assert.match(w.text(), /가격표대로 고쳤습니다\. 급행료는 10%에서 30%로 바뀌었습니다\. 합계 325,000원으로 만들까요\?/);
  assert.equal(!!await made(), false);
  await w.click('급행료 고치기');
  assert.equal(w.document.activeElement.dataset.f, 'q:new|rate');
  await w.type('q:new|rate', '10');
  await w.click('견적 만들기');
  const g = await made();
  assert.deepEqual([g.item, g.rate, g.amount], ['주말 가족사진', 10, 275000]);
});

test('견적을 보낸 사이에 그날이 찼으면 확정하기 전에 까닭을 보이고, 그래도 받기로 하시면 한 번 더 눌러 확정한다', async t => {
  const s = shop('full', {}, RULED()), day = { date: '2026-12-26' }, a = await booked(s, day), b = await make(s, { ...day, time: '16:00' }), c = await make(s, { ...day, time: '17:00', terms: '예약금 10,000원 입금 뒤 제작' }), row = async o => (await rowsOf(s)).find(r => r.id === o.id);
  for (const o of [b, c]) await s.daily('ledger', { ...ref(o), op: 'sent' });
  await s.studio('accept', { ...ref(b), manual: true });
  assert.equal((await row(a)).confirmed && (await row(b)).confirmed, true, '하루 두 개까지는 묻지 않는다');
  const v = await mount(t, s, { target: { tab: 'orders', id: c.id, seq: 1 } });
  await v.click('이대로 하겠대요');
  await v.click('나중에 받기로 했어요, 예약 확정');
  assert.match(v.root.querySelector('[data-pan]').textContent, /같은 날 2개가 잡혀 있습니다\. 하루 2개 한도를 넘습니다\.이미 약속하셨거나 맞출 수 있으면 이대로 확정하셔도 됩니다\./);
  assert.deepEqual([v.kick(), /손님께 저절로 보내지 않습니다/.test(v.say()), !!(await row(c)).confirmed], ['답 기다리는 중', true, false], '아직 적지 않고, 아래에 오류로 보이지도 않는다');
  await v.click('닫기');
  assert.equal(v.root.querySelector('[data-pan]'), null);
  await v.click('이대로 하겠대요');
  await v.click('나중에 받기로 했어요, 예약 확정');
  await v.click('그래도 예약 확정');
  assert.deepEqual([v.kick(), v.root.querySelector('[data-pan]'), (await row(c)).confirmed], ['예약 확정', null, true]);
  assert.match(v.toast(), /예약을 확정했습니다\.되돌리기/);
  await v.click('되돌리기');
  assert.equal(!!(await row(c)).confirmed, false);
});
