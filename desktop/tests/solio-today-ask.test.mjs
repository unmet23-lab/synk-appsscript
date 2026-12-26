// 솔리오 「첫날 3분」: 받은 문의 하나로 답장과 견적(renderer/solio-today-ask.mjs). 본체는 진짜(src/solio-ops-host.cjs)를 임시 폴더에 세운다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ASK_KEY, ASK_IMAGE_MAX, askFacts, askSample, createTodayAskCtl } from '../renderer/solio-today-ask.mjs';
import { quoteText, slotText } from '../renderer/solio-work-model.mjs';
import { askRead, dayGuess, itemGuess } from '../renderer/solio-ask-read.mjs';
import { createTodayAskView } from '../renderer/solio-today-ask-view.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
const { CANON, shop } = createRequire(import.meta.url)('./fixtures/solio-work-shop.cjs');

const TODAY = '2026-12-22', NOW = new Date(2026, 11, 22, 9).getTime();   // 화요일
const memStore = () => { const m = new Map(); return { m, get: k => m.get(k) ?? null, set(k, v) { m.set(k, v); return true; } }; };
const EMPTY = { identity: {}, essence: {} };

test('날짜 짐작: 요일과 내일, 다음 주를 오늘에서 센다. 이미 지났거나 날이 둘이면 비워 둔다', () => {
  for (const [text, want] of [['토요일에 될까요', '2026-12-26'], ['이번 주 금욜이요', '2026-12-25'], ['다음 주 월요일 오전', '2026-12-28'], ['담주 화요일', '2026-12-29'], ['내일 될까요', '2026-12-23'], ['모레요', '2026-12-24'], ['글피', '2026-12-25'], ['오늘 저녁', TODAY], ['화요일', TODAY],
    ['이번 주 월요일', ''], ['금요일이나 토요일', ''], ['내일모레', ''], ['언제든 좋아요', '']]) assert.equal(dayGuess(text, TODAY), want, text);
  assert.equal(dayGuess('토요일', '오늘'), '', '오늘을 모르면 세지 않는다');
});

test('품목 짐작: 인사와 날짜, 이음말을 걷고 묻는 물건의 이름만 남긴다. 캡처한 그림은 줄이 나뉘어도 이어 읽는다', () => {
  for (const [text, want, shot] of [
    ['안녕하세요! 금요일 오후 3시에 딸기 케이크 1호 하나 될까요? 가격도 알려 주세요.', '딸기 케이크 1호'],
    ['저희 회사에서 쓸 쿠키 상자 30개 견적 부탁드려요', '쿠키 상자'], ['프로필 촬영 문의드려요\n다음 주 수요일 오후 가능할까요?', '프로필 촬영'],
    ['김서연\n딸기 케이크 1호 하나 주문할게요', '딸기 케이크 1호'], ['안녕하세요\n꽃다발을 하나 예약하고 싶은데요', '꽃다발'],
    ['안녕하세요 치즈 케이크 1호\n12월 26일 오후 4시에 2개\n주문하고 싶어요', '치즈 케이크 1호', true], ['안녕하세요! 딸기\n케이크 1호 하나 될까\n요?', '딸기 케이크 1호', true],
    ['가격이 얼마예요?', ''], ['토요일에 되나요?', ''], ['010-1234-5678로 연락 주세요', ''], ['', ''],
  ]) assert.equal(itemGuess(text, shot), want, text);
});

test('읽은 내용: 읽은 칸은 줄로 보이고, 못 읽은 칸만 여쭌다. 짐작한 품목은 고칠 수 있는 칸에 채워 둔다', () => {
  const r = askRead('토요일 오후 3시에 딸기 케이크 1호 하나 될까요?', { fields: { time: '15:00', count: 1 }, counts: [1] }, TODAY);
  assert.deepEqual([r.values, r.asks, r.blank, r.title], [{ item: '딸기 케이크 1호', price: '', count: '1', date: '2026-12-26', time: '15:00' }, ['item', 'price'], ['price'], '가격만 알려 주세요']);
  assert.deepEqual(askFacts(r.values, r.asks, TODAY), [['받는 날', '12월 26일 토요일 오후 3시'], ['수량', '1개']]);
  const all = askRead('딸기 케이크 1호', { fields: { item: '딸기 케이크 1호', price: 42000, count: 2, date: '2026-12-26', time: '15:00' } }, TODAY);
  assert.deepEqual([all.asks, all.title], [[], '읽은 내용이 맞는지 봐 주세요']);
  assert.deepEqual(askFacts(all.values, all.asks, TODAY), [['품목', '딸기 케이크 1호'], ['한 개 가격', '42,000원'], ['받는 날', '12월 26일 토요일 오후 3시'], ['수량', '2개']]);
  assert.equal(askRead('2개인가 3개인가', { fields: {}, counts: [2, 3] }, TODAY).values.count, '', '수량이 둘이면 여쭌다');
  assert.equal(askRead('케이크요', { fields: {} }, TODAY).title, '가격, 받는 날, 시각만 알려 주세요'.replace('가격', '품목, 가격'));
});

test('손님께 보낼 답장: 받는 날과 금액을 말하고, 주소가 있으면 답할 길을 붙인다. 가게 업무의 견적 글과 같은 글이다', () => {
  const o = { item: '딸기 케이크 1호', count: 1, date: '2026-12-26', time: '15:00', amount: 42000 }, say = (x, link, more) => quoteText(x, link, { today: TODAY, ...more });
  assert.equal(say(o), '안녕하세요, 문의 주셔서 감사합니다.\n12월 26일 토요일 오후 3시에 딸기 케이크 1호 가능합니다. 금액은 42,000원입니다.');
  // 하루 뒤에 읽을 수도 있어 「내일」이라고 적지 않는다
  assert.equal(say({ ...o, count: 2, amount: 84000, date: '2026-12-23', time: '09:30' }, 'https://synk.im/x'), '안녕하세요, 문의 주셔서 감사합니다.\n12월 23일 수요일 오전 9시 30분에 딸기 케이크 1호 2개 가능합니다. 금액은 모두 84,000원입니다.\n아래 주소에서 내용을 확인하고 답해 주시면 바로 잡아 두겠습니다.\nhttps://synk.im/x');
  assert.match(say({ ...o, date: '2027-01-05' }), /\n2027년 1월 5일 화요일 오후 3시에 /, '해가 다르면 해도 적는다');
  assert.match(say({ ...o, terms: '예약금 10,000원 입금 뒤 제작' }, 'https://synk.im/x'), /\n예약금 10,000원 입금 뒤 제작\n아래 주소에서 내용을 확인하고 답해 주세요\.\n/, '먼저 지킬 조건이 있으면 답만 하면 잡아 둔다고 하지 않는다');
  assert.match(say(o, 'https://synk.im/x', { change: true, paid: 10000 }), /^바뀐 내용으로 다시 보내 드립니다\.\n.*42,000원입니다\.\n이미 주신 10,000원을 빼면 32,000원이 남습니다\.\n아래 주소에서 바뀐 내용을 확인하고 답해 주세요\.\n/);
  assert.equal(say(null), '');
});

test('바라는 시각이 안 될 때 여쭐 글: 되는 시각을 말하는 대로 적고, 같은 날이면 날을 되풀이하지 않는다', () => {
  const at = (date, time) => ({ date, time }), ask = '하루에 8개까지 준비할 수 있습니다. 나누어 받으실 수 있을까요?';
  assert.equal(slotText([at('2026-12-26', '16:00'), at('2026-12-26', '17:30'), at('2026-12-27', '10:00')], '', { today: TODAY }), '말씀하신 시간은 어렵습니다. 12월 26일 토요일 오후 4시 또는 오후 5시 30분 또는 12월 27일 일요일 오전 10시 가운데 편한 시간이 있으실까요?');
  assert.equal(slotText([at('2026-12-26', '16:00')], '', { today: TODAY, first: true }), '안녕하세요, 문의 주셔서 감사합니다.\n말씀하신 시간은 어렵습니다. 12월 26일 토요일 오후 4시는 괜찮으실까요?');
  assert.equal(slotText([], ask, { today: TODAY }), ask, '되는 시각이 없으면 본체가 준 말로 여쭌다');
  assert.equal(slotText([], '', { today: TODAY, first: true }), '', '여쭐 말이 없으면 인사만 남은 글을 내지 않는다');
});

/* 진짜 본체에 잇는다. 처음 켠 날처럼 업무 폴더는 아직 없다. 본체의 답을 앱의 다리(renderer/orb-face.mjs의 askSend)와 같은 꼴로 돌려준다 */
function rig(t, { canon = EMPTY, store = memStore(), change = {} } = {}) {
  const s = shop('ask', {}, canon), h = { s, store, account: 'a1', renders: 0, copied: [], canCopy: true, sent: [], made: [], later: 0, cmds: [], last: null };
  t.after(() => s.done());
  h.ctl = createTodayAskCtl({ now: () => s.clock.at.getTime(), store, account: () => h.account, shop: () => h.shop, render: () => { h.renders++; },
    send: async (cmd, value) => { h.cmds.push(cmd); if (change[cmd]) { const r = await change[cmd](value, h); if (r) return r; } try { return h.last = await s.studio(cmd, value); } catch (e) { return { ok: false, code: 'VALUE', message: e.message.split(': ').at(-1) }; } },
    copy: async text => { h.copied.push(text); return h.canCopy; }, run: { made: o => h.made.push(o), sent: x => h.sent.push(x), later: () => { h.later++; } } });
  h.see = () => h.ctl.scene();
  h.do = async (id, value) => { const r = h.ctl.handle(id, value); for (let i = 0; i < 400 && h.ctl.peek().busy; i++) await new Promise(r => setTimeout(r, 5)); await new Promise(r => setTimeout(r, 5)); return r; };
  // 답장이 나온 뒤 적은 품목과 가격을 가게에 적는 일은 뒤에서 이어진다
  h.learned = async () => { for (let i = 0; i < 400 && !/저절로 채워집니다/.test(h.see().tip); i++) await new Promise(r => setTimeout(r, 5)); assert.match(h.see().tip, /적으신 가격은 다음 문의부터 저절로 채워집니다/); };
  h.acts = () => h.see().acts.map(a => a.id + (a.go ? '!' : '') + (a.disabled ? ':off' : ''));
  h.fill = v => { for (const [k, x] of Object.entries(v)) h.ctl.handle(`field:${k}`, x); };
  h.orders = async () => (await s.studio('open')).model.orders;
  return h;
}
const ASKING = '안녕하세요! 이번 주 토요일 오후 3시에 레몬 케이크 2호 하나 될까요?';

test('첫 문의: 붙여 넣고 가격만 적으면 답장과 견적이 나온다. 복사하면 답할 주소가 함께 들어가고, 보냈어요를 눌러야 보냈다고 적는다', async t => {
  const h = rig(t);
  assert.equal(h.ctl.due({}), true);
  assert.deepEqual([h.see().step, h.acts()], ['paste', ['read!:off', 'later']], '글이 없으면 만들 수 없다');
  await h.do('text', ASKING); await h.do('read');
  let x = h.see();
  assert.deepEqual([x.step, x.title, x.fields.map(f => [f.key, f.value]), x.want], ['fill', '가격만 알려 주세요', [['item', '레몬 케이크 2호'], ['price', ''], ['count', '1']], 'price'], '가격표에 없는 물건은 읽은 수도 채워 두고 함께 확인을 받는다');
  assert.deepEqual(x.facts, [['받는 날', '12월 26일 토요일 오후 3시']]);
  await h.do('make');
  assert.ok(h.see().fail && h.see().note, '빈칸이 있으면 무엇이 빠졌는지 말한다');
  assert.equal((await h.orders()).length, 0);
  h.fill({ price: '48,000' }); await h.do('make');
  x = h.see();
  assert.deepEqual([x.step, x.clip, h.acts()], ['made', 'joy', ['copy!', 'later']]);
  assert.match(x.draft.text, /12월 26일 토요일 오후 3시에 레몬 케이크 2호 가능합니다\. 금액은 48,000원입니다\.$/);
  await h.learned();
  assert.equal(JSON.parse(h.store.m.get(ASK_KEY + 'a1')).how, 'done');
  assert.equal(h.ctl.due({}), false, '한 번 넣어 봤으면 다시 권하지 않는다');
  let [o] = await h.orders();
  assert.deepEqual([o.item, o.amount, o.date, o.time, o.sentAt || 0], ['레몬 케이크 2호', 48000, '2026-12-26', '15:00', 0], '아직 보내지 않은 견적이다');
  await h.do('copy');
  assert.match(h.copied[0], /답해 주시면 바로 잡아 두겠습니다\.\nhttps?:\/\/\S+#\S+$/);
  assert.deepEqual([h.acts(), h.see().say], [['sent!', 'copy', 'later'], '붙여 넣기만 하면 돼!']);
  await h.do('sent');
  assert.equal(h.sent.length, 1);
  assert.deepEqual([h.sent[0].id, h.sent[0].title, !!h.sent[0].token], [o.id, '레몬 케이크 2호 견적 보내기', true]);
  const view = (await h.s.studio('open')).model.daily;
  assert.ok(view.ledger.rows.find(r => r.id === o.id).sentAt > 0);
  assert.deepEqual(view.setup.saved.prices, [{ item: '레몬 케이크 2호', price: 48000 }], '적은 가격이 가게에 남는다');
  assert.equal(h.see().step, 'paste', '다음 문의를 넣을 빈 카드로 돌아간다');
  // 되돌리기 표로 보냈다는 기록만 걷힌다
  await h.s.daily('ledger', { op: 'undo', token: h.sent[0].token });
  assert.ok(!(await h.s.studio('open')).model.daily.ledger.rows.find(r => r.id === o.id).sentAt);
});

test('두 번째 문의부터는 적어 둔 가격이 저절로 채워진다. 이미 있는 품목은 다시 적지 않는다', async t => {
  const h = rig(t);
  await h.do('text', ASKING); await h.do('read'); h.fill({ price: '48000' }); await h.do('make'); await h.learned();
  await h.do('later');
  assert.deepEqual([h.later, h.see().step], [1, 'paste']);
  await h.do('text', '레몬케이크 2호 12월 28일 오후 2시에 하나 될까요?'); await h.do('read');
  const x = h.see();
  assert.deepEqual([x.fields.map(f => f.key), x.title, x.facts.map(f => f[1])], [[], '읽은 내용이 맞는지 봐 주세요', ['레몬 케이크 2호', '48,000원', '12월 28일 월요일 오후 2시', '1개']]);
  h.cmds.length = 0;
  await h.do('make');
  assert.equal(h.see().step, 'made');
  assert.ok(!h.cmds.includes('daily'), '가격표에 있는 품목은 다시 적지 않는다');
  await h.do('later'); await h.do('text', '레몬 케이크 2호 토요일 말고 12월 28일로 바꿔 주세요'); await h.do('read');
  assert.deepEqual([h.see().step, h.see().note, h.see().fail], ['fill', '이미 받은 주문을 바꿔 달라는 글로 보입니다. 그 주문은 사무실의 가게 업무에서 고쳐 주세요.', false], '바꿔 달라는 글이면 그 주문을 고칠 곳을 말한다');
});

test('예시는 읽기와 셈까지만 하고 장부에 남기지 않는다. 받은 문의로 해 보기를 누르면 빈 카드로 돌아간다', async t => {
  const h = rig(t);
  await h.do('sample');
  assert.deepEqual([h.see().step, h.see().sample, h.see().fields.map(f => f.value)], ['fill', true, ['딸기 케이크 1호', '42000', '1']]);
  await h.do('make');
  assert.deepEqual([h.see().step, h.acts()], ['made', ['mine!', 'later']]);
  assert.match(h.see().tip, /예시라서 장부에 적지 않았습니다/);
  assert.equal((await h.orders()).length, 0);
  assert.ok(!h.cmds.includes('issue') && !h.cmds.includes('daily'));
  assert.equal(h.ctl.due({}), true, '예시만 봤으면 아직 첫 문의가 남았다');
  await h.do('mine');
  assert.deepEqual([h.see().step, h.see().text, h.see().sample], ['paste', '', false]);
  assert.match(askSample(TODAY).text, /금요일/, '예시의 요일은 늘 사흘 뒤다');
});

test('예시는 쉬시는 날이나 열지 않으시는 시각에 걸려도 답장과 견적까지 보이고, 붙여 넣어 두신 글은 예시를 보고 오셔도 남아 있다', async t => {
  const canon = pricing => ({ identity: { industry: '가게' }, essence: { products: '', pricing } });
  for (const [pricing, home] of [['딸기 케이크 1호 45,000원;영업시간: 09:00~18:00;휴무일: 금요일', 'mine'], ['파스타 18,000원;영업시간: 17:00~23:00', 'later'], ['식빵 5,000원;영업시간: 07:00~13:00', 'back']]) {
    const h = rig(t, { canon: canon(pricing) });
    await h.do('text', ASKING); await h.do('sample');
    assert.equal(h.see().sample, true);
    if (home !== 'back') { await h.do('make'); assert.deepEqual([h.see().step, h.see().note, (await h.orders()).length], ['made', '', 0], pricing); }
    await h.do(home);
    assert.deepEqual([h.see().step, h.see().text, h.see().sample], ['paste', ASKING, false], home);
  }
});

test('나중에 하면 다시 권하지 않고, 읽은 내용은 고칠 수 있다. 다른 문의 넣기를 누르면 적은 글이 남아 있다', async t => {
  const h = rig(t);
  await h.do('text', ASKING); await h.do('read');
  assert.equal(h.see().more, true);
  await h.do('fix');
  assert.deepEqual([h.see().fields.map(f => f.key), h.see().facts, h.see().more], [['item', 'price', 'count', 'date', 'time'], [], false]);
  await h.do('back');
  assert.deepEqual([h.see().step, h.see().text], ['paste', ASKING]);
  await h.do('later');
  assert.deepEqual([h.later, h.ctl.due({}), JSON.parse(h.store.m.get(ASK_KEY + 'a1')).how], [1, false, 'later']);
});

test('취소를 말하는 글과 읽지 못한 그림은 까닭을 말하고 그 자리에 머문다', async t => {
  const h = rig(t, { change: { capture: async () => ({ ok: true, response: { text: '' } }) } });
  await h.do('text', '죄송하지만 토요일 예약을 취소하고 싶어요'); await h.do('read');
  assert.deepEqual([h.see().step, h.see().fail, h.see().note], ['paste', true, '취소나 거절로 보이는 글입니다. 새로 받은 문의를 넣어 주세요.']);
  await h.do('image', { data: 'data:image/png;base64,AAAA' });
  assert.equal(h.see().note, '그림에서 글을 읽지 못했습니다. 글로 붙여 넣어 주세요.');
  await h.do('image', { bad: true });
  assert.match(h.see().note, /6MB 이하의 PNG나 JPG/);
  assert.equal(ASK_IMAGE_MAX, 6 * 1024 * 1024);
});

test('캡처 그림에서 읽은 글로 이어지고, 어디서 온 문의인지 그림으로 적힌다', async t => {
  const h = rig(t, { change: { capture: async () => ({ ok: true, response: { text: '안녕하세요 치즈 케이크 1호\n12월 26일 오후 4시에 2개\n주문하고 싶어요' } }) } });
  await h.do('image', { data: 'data:image/png;base64,AAAA' });
  const x = h.see();
  assert.deepEqual([x.step, x.fields.map(f => [f.key, f.value, f.label])], ['fill', [['item', '치즈 케이크 1호', '품목'], ['price', '', '한 개 가격'], ['count', '2', '수량']]]);
  h.fill({ price: '39000' });
  assert.equal(h.see().total, '합계 78,000원');
  await h.do('make');
  const [o] = await h.orders();
  assert.deepEqual([o.source, o.count, o.amount], ['카톡 캡처', 2, 78000]);
});

test('받을 수 없는 날과 가격표와 다른 금액은 만들기 전에 말한다. 금액이 맞으면 한 번 더 눌러 만든다', async t => {
  const { CANON } = createRequire(import.meta.url)('./fixtures/solio-work-shop.cjs'), h = rig(t, { canon: CANON });
  await h.do('text', '딸기 케이크 1호 12월 27일 오후 3시에 하나 될까요?'); await h.do('read');
  assert.equal(h.see().facts[1][1], '42,000원', '가격표에 있는 품목은 가격까지 읽는다');
  await h.do('make');
  assert.deepEqual([h.see().step, h.see().fail, h.see().want], ['fill', true, 'date'], '일요일은 쉬는 날이라 고치실 것은 받는 날이다');
  assert.match(h.see().note, /받는 날이나 시각을 바꿔 주세요/);
  assert.deepEqual(h.see().fields.map(f => f.key), ['date', 'time'], '날과 시각을 다시 여쭌다');
  await h.do('fix'); h.fill({ date: '2026-12-28', price: '40000' }); await h.do('make');
  assert.match(h.see().note, /가격표와 다른 금액입니다.*한 번 더 눌러 주세요/);
  assert.equal((await h.orders()).length, 0);
  await h.do('make');
  assert.equal(h.see().step, 'made');
  assert.equal((await h.orders())[0].amount, 40000);
});

test('「한 번 더 눌러 주세요」라고 막 말한 때에 두 번 누른 손은 받지 않는다. 읽고 나서 다시 누르면 만든다', async t => {
  const { CANON } = createRequire(import.meta.url)('./fixtures/solio-work-shop.cjs'), h = rig(t, { canon: CANON });
  const { window, document } = createMiniWindow({ width: 1200, height: 800 }), body = document.createElement('div'), time = { now: 1000 }, sent = [];
  Object.defineProperty(window, 'performance', { configurable: true, value: { now: () => time.now } });
  document.body.append(body);
  const mk = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const view = createTodayAskView(body, m => { sent.push(m.do); return h.do(m.do, m.value); }, document, { mk, num: (n, text) => { n.textContent = text; return n; }, icon: () => mk('i'), reduced: () => true });
  const draw = () => view.render(h.see()), settle = async () => { await h.do('none'); draw(); };
  await h.do('text', '딸기 케이크 1호 12월 28일 오후 3시에 하나 될까요?'); await h.do('read');
  await h.do('fix'); h.fill({ price: '40000' }); draw();
  time.now += 2000; view.go.click(); await settle();
  assert.match(h.see().note, /한 번 더 눌러 주세요/);
  time.now += 180; view.go.click(); await settle();
  assert.deepEqual([sent, (await h.orders()).length, h.see().step], [['make'], 0, 'fill']);
  time.now += 700; view.go.click(); await settle();
  assert.deepEqual([sent, (await h.orders()).length, h.see().step], [['make', 'make'], 1, 'made']);
  view.dispose();
  assert.deepEqual(window.__errors, []);
});

test('읽어 둔 사이 가게의 가격이 바뀌었으면, 줄로만 서 있던 금액을 바로 고칠 수 있게 칸으로 연다', async t => {
  const h = rig(t);
  await h.do('text', ASKING); await h.do('read'); h.fill({ price: '48000' }); await h.do('make'); await h.learned();
  h.ctl.open();
  await h.do('text', ASKING); await h.do('read');
  assert.deepEqual([h.see().facts.some(f => f[1] === '48,000원'), h.see().fields.some(f => f.key === 'price')], [true, false]);
  const { saved } = (await h.s.studio('open')).model.daily.setup;
  await h.s.studio('daily', { section: 'setup', input: { op: 'apply', approved: true, industry: saved.industry, prices: saved.prices.map(p => ({ ...p, price: 50000 })), bookings: saved.bookings, stock: saved.stock } });
  await h.do('make');
  assert.match(h.see().note, /가격표와 다른 금액입니다/);
  assert.deepEqual([h.see().want, h.see().fields.filter(f => f.key === 'price').map(f => f.value)], ['price', ['48000']]);
});

test('복사가 막히면 보낼 글을 그대로 보여 직접 고를 수 있게 하고, 계정이 바뀌면 적던 글을 남기지 않는다', async t => {
  const h = rig(t);
  await h.do('text', ASKING); await h.do('read'); h.fill({ price: '48000' }); await h.do('make');
  h.canCopy = false; await h.do('copy');
  assert.ok(h.see().fail);
  assert.match(h.see().draft.text, /https?:\/\//, '주소까지 든 글이 보인다');
  assert.equal(h.see().say, '이 글을 골라서 복사해 줘!', '복사하지 못했는데 붙여 넣으라고 하지 않는다');
  assert.deepEqual(h.acts(), ['sent!', 'copy', 'later'], '직접 복사해 보냈으면 보냈다고 적을 수 있다');
  h.canCopy = true; await h.do('copy');
  assert.deepEqual([h.see().say, h.see().fail], ['붙여 넣기만 하면 돼!', false]);
  h.account = 'b2';
  assert.deepEqual([h.see().step, h.see().text, h.ctl.due({})], ['paste', '', true]);
  h.account = null;
  assert.equal(h.see(), null);
  assert.equal(h.ctl.handle('read'), false);
});

test('견적을 만드는 사이 계정이 바뀌어도, 넣어 봤다는 표시는 부탁한 계정에 남고 새 계정에는 처음처럼 권한다', async t => {
  const h = rig(t, { change: { issue: async (v, h) => { const r = await h.s.studio('issue', v); h.account = 'b2'; h.see(); return r; } } });
  await h.do('text', '이번 주 토요일 오후 3시에 레몬 케이크 2호 하나 될까요?');
  await h.do('read');
  h.fill({ item: '레몬 케이크 2호', price: '48,000' });
  await h.do('make');
  await new Promise(r => setTimeout(r, 60));
  assert.deepEqual([JSON.parse(h.store.get(ASK_KEY + 'a1') || '{}').how, h.store.get(ASK_KEY + 'b2')], ['done', null]);
  assert.deepEqual([h.see().step, h.see().text, h.ctl.due({}), h.made.length], ['paste', '', true, 0]);
});

test('짐작해 채운 칸은 이름을 짚어 함께 보시게 한다. 고친 칸은 더 말하지 않고, 또렷이 읽은 글과 예시에는 말하지 않는다', async t => {
  const h = rig(t);
  await h.do('text', '이번 주 토요일 4시에 딸기 케이크 1호 하나 될까요?'); await h.do('read');
  assert.deepEqual([h.see().title, h.see().tip], ['가격만 알려 주세요', '품목, 수량, 받는 날, 시각은 짐작한 것이니 맞는지 봐 주세요.']);
  h.fill({ time: '16:30', item: '딸기 케이크' });
  assert.equal(h.see().tip, '수량과 받는 날은 짐작한 것이니 맞는지 봐 주세요.');
  await h.do('back'); await h.do('text', '12월 26일 오후 4시에 될까요?'); await h.do('read');
  assert.equal(h.see().tip, '', '짐작한 것이 없다');
  await h.do('back'); await h.do('sample');
  assert.equal(h.see().tip, '');
  // 빈칸이 없으면 제목이 이미 확인을 청하니 무엇을 짐작했는지만 말한다
  const known = rig(t, { canon: CANON });
  await known.do('text', '이번 주 토요일 4시에 딸기 케이크 1호 하나 될까요?'); await known.do('read');
  assert.deepEqual([known.see().title, known.see().tip], ['읽은 내용이 맞는지 봐 주세요', '받는 날과 시각은 짐작한 것입니다.']);
});

test('가격표에 꼭 같은 상품이 없어 비슷한 상품의 가격을 넣었으면 카드도 그 상품의 이름을 말한다. 가격을 고치면 더 말하지 않는다', async t => {
  const h = rig(t, { canon: CANON }), tail = ' 가격은 가격표의 「딸기 케이크 1호」 것을 넣었습니다.';
  await h.do('text', '이번 주 토요일 4시에 산딸기 딸기 케이크 1호 하나 될까요?'); await h.do('read');
  const of = k => h.see().fields.find(f => f.key === k)?.value;
  assert.deepEqual([of('item'), of('price')], ['산딸기 딸기 케이크 1호', '42000'], '손님이 적은 이름과 빌려 온 가격을 함께 여쭙는다');
  assert.ok(h.see().tip.startsWith('품목') && h.see().tip.endsWith(tail), h.see().tip);
  h.fill({ item: '산딸기 케이크 1호' });
  assert.ok(h.see().tip.endsWith(tail), '이름을 고쳐도 가격은 아직 빌려 온 것이다');
  h.fill({ price: '48,000' });
  assert.ok(!h.see().tip.includes('가격표'), h.see().tip);
});

/* 요일마다 값이 다른 사진관. 오늘은 화요일이고 26일이 토요일, 28일이 월요일이다 */
const studioOf = pricing => ({ identity: { industry: '사진관' }, essence: { products: '가족사진, 프로필', pricing } });
test('요일마다 값이 다른 가게: 손님이 날을 적지 않았으면 사장님이 고른 날의 값으로 바뀌고, 손으로 고친 가격은 건드리지 않는다', async t => {
  const h = rig(t, { canon: studioOf('가족사진 250,000원;주말 가족사진 300,000원;프로필 100,000원') }), of = k => h.see().fields.find(f => f.key === k)?.value;
  await h.do('text', '가족사진 예약할게요'); await h.do('read');
  assert.deepEqual([h.see().fields.map(f => f.key), h.see().facts], [['date', 'time'], [['품목', '가족사진'], ['가격', '250,000원'], ['수량', '1개']]]);
  h.fill({ date: '2026-12-26' });
  assert.deepEqual([h.see().fields.map(f => f.key), of('item'), of('price'), of('date')], [['item', 'price', 'date', 'time'], '주말 가족사진', '300000', '2026-12-26'], '바뀐 품목과 가격을 고칠 수 있는 칸으로 연다');
  assert.match(h.see().tip, /^품목은 짐작한 것.*가격은 가격표의 「주말 가족사진」 것을 넣었습니다\.$/);
  h.fill({ date: '2026-12-28' });
  assert.deepEqual([of('item'), of('price'), h.see().tip.includes('가격표'), h.see().tip.includes('품목')], ['가족사진', '250000', false, false], '평일로 다시 고르면 되돌아온다');
  h.fill({ date: '2026-12-26', time: '14:00' }); await h.do('make');
  assert.match(h.see().draft.text, /12월 26일 토요일 오후 2시에 주말 가족사진 가능합니다\. 금액은 300,000원입니다\./);
  // 값이 바뀐 만큼 제목도 남은 것만 말한다
  const say = rig(t, { canon: studioOf('가족사진 250,000원;주말 가족사진 300,000원') });
  await say.do('text', '가족사진 예약할게요'); await say.do('read');
  assert.equal(say.see().title, '받는 날과 시각만 알려 주세요');
  say.fill({ date: '2026-12-26' });
  assert.equal(say.see().title, '시각만 알려 주세요');
  // 연도를 치는 중의 날(0002년)이나 지난 날에는 바꾸지 않는다
  for (const date of ['0002-12-26', '2026-12-19', '']) { const half = rig(t, { canon: studioOf('가족사진 250,000원;주말 가족사진 300,000원') }); await half.do('text', '가족사진 예약할게요'); await half.do('read'); half.fill({ date }); assert.deepEqual([half.see().fields.length, half.see().facts[1]], [2, ['가격', '250,000원']], date); }
  // 손으로 고친 가격은 날을 바꿔도 그대로다
  const own = rig(t, { canon: studioOf('가족사진 250,000원;주말 가족사진 300,000원') });
  await own.do('text', '토요일에 가족사진이요'); await own.do('read');
  own.fill({ price: '280,000', date: '2026-12-28' });
  assert.deepEqual(own.see().fields.filter(f => ['item', 'price'].includes(f.key)).map(f => f.value), ['주말 가족사진', '280000']);
});

/* 모르는 말이 섞여 다 읽지 못한 가격표의 인쇄 가게 */
const TEES = '단체 티셔츠 12,000원/장, 후드티 3만원/장, 맨투맨 25,000원부터, 30장 이상 10% 할인', printer = { identity: { industry: '인쇄' }, essence: { products: '단체 티셔츠, 후드티, 맨투맨', pricing: TEES } };
test('다 읽지 못한 가격표: 찾은 값은 넣어 확인을 받고 가격표를 곁에 보인다. 품목을 고치면 앞 품목의 값은 비우고 되돌리면 되살린다', async t => {
  const h = rig(t, { canon: printer }), of = k => h.see().fields.find(f => f.key === k)?.value, sheet = () => h.see().sheet.map(([w]) => w).join(''), bold = () => h.see().sheet.filter(([, b]) => b).map(([w]) => w).join(' ');
  await h.do('text', '단체 티셔츠 10장 1월 5일 오후 2시까지 될까요?'); await h.do('read');
  assert.deepEqual([of('item'), of('price'), sheet(), bold()], ['단체 티셔츠', '12000', TEES, '단체 티셔츠'], '적으신 글 그대로 보이고 지금 품목의 낱말만 굵다');
  assert.match(h.see().tip, /가격은 가격표의 「단체 티셔츠」 것을 넣었습니다\.$/);
  h.fill({ item: '맨투맨' });
  assert.deepEqual([of('price'), bold(), h.see().title, h.see().total, h.see().tip.includes('가격표의')], ['', '맨투맨', '가격만 알려 주세요', '', false], '앞 품목의 값을 다른 품목의 값으로 남기지 않는다');
  h.fill({ item: '단체티셔츠' });
  assert.deepEqual([of('price'), h.see().title, h.see().total, h.see().tip.includes('「단체 티셔츠」 것')], ['12000', '읽은 내용이 맞는지 봐 주세요', '합계 120,000원', true]);
  h.fill({ price: '11,000' }); h.fill({ item: '맨투맨' });
  assert.deepEqual([of('price'), sheet()], ['11000', TEES], '손으로 적은 값은 품목을 고쳐도 그대로다');
  // 30장부터는 값이 달라진다고 적어 두셨으니 비워 두고, 가격표를 보며 적으시게 한다
  const many = rig(t, { canon: printer });
  await many.do('text', '단체 티셔츠 40장 1월 5일 오후 2시까지 될까요?'); await many.do('read');
  assert.deepEqual([many.see().title, many.see().fields.find(f => f.key === 'price').value, many.see().sheet.length > 1], ['가격만 알려 주세요', '', true]);
  // 10장의 값을 넣은 뒤 40장으로 고치시면, 견적을 만들기 전에 한 번 여쭙고 그래도 만들겠다고 하시면 만든다
  const raised = rig(t, { canon: printer });
  await raised.do('text', '단체 티셔츠 10장 1월 5일 오후 2시까지 될까요?'); await raised.do('read'); await raised.do('fix');
  raised.fill({ count: '40' }); await raised.do('make');
  assert.deepEqual([raised.see().step, raised.see().fail, raised.see().want], ['fill', true, 'price']);
  assert.match(raised.see().note, /^12,000원은 평소 가격입니다\. 이 수량이면 가격이 다르다고 적어 두셨습니다\./);
  await raised.do('make');
  assert.equal(raised.see().step, 'made');
  // 다른 품목으로 고치시면 세는 말도 그 품목의 것이 된다. 가격표에 없는 품목은 개로 센다
  const mixed = rig(t, { canon: { ...printer, essence: { products: '티셔츠, 맨투맨', pricing: '티셔츠 12,000원/장, 맨투맨 25,000원/벌, 30장 이상 10% 할인' } } }), per = () => { const f = k => mixed.see().fields.find(x => x.key === k); return [f('count').unit, f('price').label]; };
  await mixed.do('text', '티셔츠 10장 1월 5일 오후 2시까지 될까요?'); await mixed.do('read'); await mixed.do('fix');
  assert.deepEqual([per(), (mixed.fill({ item: '맨투맨' }), per()), (mixed.fill({ item: '에코백' }), per()), (mixed.fill({ item: '티셔츠' }), per())], [['장', '한 장 가격'], ['벌', '한 벌 가격'], ['개', '한 개 가격'], ['장', '한 장 가격']]);
  mixed.fill({ item: '맨투맨', price: '25,000' }); await mixed.do('make');
  assert.match(mixed.see().draft.text, /맨투맨 10벌 가능합니다/);
  // 세는 말을 적지 않은 다른 상품(명함 케이스)은 이름이 비슷한 명함의 「장」을 빌리지 않는다
  for (const line of ['명함 1장 2,000원\n명함 케이스 5,000원', '명함 2,000원/장, 명함 케이스 5,000원, 시안 수정 2회까지']) {
    const cards = rig(t, { canon: { ...printer, essence: { products: '명함, 명함 케이스', pricing: line } } }), unit = () => cards.see().fields.find(x => x.key === 'count').unit;
    await cards.do('text', '명함 3장 1월 5일 오후 2시까지 될까요?'); await cards.do('read'); await cards.do('fix');
    assert.deepEqual([unit(), (cards.fill({ item: '명함 케이스', price: '5,000' }), unit())], ['장', '개'], line);
  }
  // 다 읽은 가격표에서 찾은 값이면 가격표를 펼치지 않는다. 예시에도 없다
  const known = rig(t, { canon: CANON });
  await known.do('text', '딸기 케이크 1호 하나 1월 5일 오후 2시에 될까요?'); await known.do('read');
  assert.deepEqual(known.see().sheet, []);
  await known.do('back'); await known.do('sample');
  assert.deepEqual(known.see().sheet, []);
});

test('가격표에 적어 두신 품목은 이번 값을 가게에 적지 않고 다음에도 가격표를 보인다. 가격표에 없는 품목만 적어 둔다', async t => {
  const saved = async h => ((await h.s.studio('open')).model.daily.setup.saved.prices || []).map(p => `${p.item} ${p.price}`), h = rig(t, { canon: printer }), of = k => h.see().fields.find(f => f.key === k)?.value;
  await h.do('text', '단체 티셔츠 40장 1월 5일 오후 2시까지 될까요?'); await h.do('read');
  h.fill({ price: '10,800' }); await h.do('make');
  assert.deepEqual([h.see().step, await saved(h), h.cmds.includes('daily')], ['made', [], false], '40장의 값이 다음 손님의 값이 되지 않는다');
  assert.match(h.see().draft.text, /단체 티셔츠 40장 가능합니다/, '손님께 보내는 글도 그 상품을 파는 말로 센다');
  await h.do('later'); await h.do('text', '단체 티셔츠 5장 1월 6일 오후 2시까지 될까요?'); await h.do('read');
  assert.deepEqual([of('price'), h.see().sheet.length > 1], ['12000', true]);
  await h.do('back'); await h.do('text', '에코백 1월 7일 오후 2시까지 될까요?'); await h.do('read');
  h.fill({ item: '에코백', price: '8,000', count: '3' }); await h.do('make'); await h.learned();
  assert.deepEqual(await saved(h), ['에코백 8000']);
  // 다 읽은 가격표에 크기마다 적어 두신 상품도 같다. 크기를 말하지 않은 다음 손님께 앞 손님의 값을 확인 없이 말하지 않는다
  const cake = rig(t, { canon: { ...printer, essence: { products: '딸기 케이크', pricing: '딸기 케이크 1호 42,000원, 2호 52,000원' } } });
  await cake.do('text', '딸기 케이크 하나 1월 5일 오후 2시에 될까요?'); await cake.do('read');
  assert.deepEqual([cake.see().fields.find(f => f.key === 'price').value, cake.see().sheet.map(([w]) => w).join('')], ['', '딸기 케이크 1호 42,000원, 2호 52,000원']);
  cake.fill({ price: '52,000', count: '1' }); await cake.do('make');
  assert.deepEqual([cake.see().step, await saved(cake)], ['made', []]);
});

test('업무 폴더를 바꾸시면 카드는 앞 가게의 가격표로 읽은 것을 비우고 받은 글만 남긴다', async t => {
  const ASK = '단체 티셔츠 10장 1월 5일 오후 2시까지 될까요?', h = rig(t, { canon: printer }), now = () => { const { step, text } = h.ctl.peek(), x = h.see(); return [step, text, x.step === 'fill' ? x.fields.find(f => f.key === 'price')?.value : '', !!x.sheet?.length]; };
  h.shop = '';
  await h.do('text', ASK); await h.do('read');
  assert.deepEqual(now(), ['fill', ASK, '12000', true]);
  // 어느 가게인지 이제 알았거나 자료를 다시 읽는 사이라면 그대로 둔다
  for (const shop of ['one', '', 'one']) { h.shop = shop; h.see(); assert.deepEqual(now(), ['fill', ASK, '12000', true], shop); }
  h.shop = 'two'; h.see();
  assert.deepEqual(now(), ['paste', ASK, '', false]);
  assert.deepEqual([h.see().note, h.see().fail], ['업무 폴더가 바뀌어 받은 글만 남겼습니다. 아래 단추를 누르시면 새 가게의 가격표로 다시 읽습니다.', false]);
  // 답장까지 만든 글은 새 가게에서 다시 꺼내지 않는다
  await h.do('read'); h.fill({ price: '12,000' }); await h.do('make');
  assert.equal(h.see().step, 'made');
  h.shop = 'three'; h.see();
  assert.deepEqual([...now(), h.see().note], ['paste', '', '', false, '']);
});

test('카드의 가격표는 가격을 여쭐 때만 서고, 품목을 고치면 굵은 낱말과 세는 말이 지금 품목의 것이 된다', async t => {
  const h = rig(t, { canon: { ...printer, essence: { ...printer.essence, pricing: `${TEES}\n에코백 8,000원` } } }), { window, document } = createMiniWindow({ width: 1200, height: 800 }), body = document.createElement('div');
  document.body.append(body);
  const mk = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const view = createTodayAskView(body, m => { h.do(m.do, m.value); view.render(h.see()); }, document, { mk, num: (n, text) => { n.textContent = text; return n; }, icon: () => mk('i'), reduced: () => true });
  const at = k => view.el.querySelector(`[data-af="${k}"]`), sheet = () => view.el.querySelector('.tk-sheet'), bold = () => [...sheet().querySelectorAll('b')].map(b => b.textContent).join(' '), label = k => at(k).closest('label').firstChild.textContent;
  await h.do('text', '단체 티셔츠 10장 1월 5일 오후 2시까지 될까요?'); await h.do('read'); view.render(h.see(), { enter: true });
  const card = view.el.querySelector('.d-wrap');
  assert.deepEqual([sheet().hidden, sheet().querySelector('.tk-paper').textContent, bold(), label('price')], [false, `${TEES}\n에코백 8,000원`, '단체 티셔츠', '한 장 가격']);
  const item = at('item'); item.focus(); item.value = '맨투맨'; item.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.deepEqual([at('price').value, bold(), view.el.querySelector('.d-wrap') === card], ['', '맨투맨', true], '카드를 다시 짓지 않고 값과 굵은 낱말만 바꾼다');
  assert.equal(label('price'), '한 개 가격');
  item.value = '단체티셔츠'; item.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.deepEqual([at('price').value, label('price')], ['12,000', '한 장 가격'], '읽은 이름으로 되돌리시면 세는 말도 되살린다');
  await h.do('back'); await h.do('text', '에코백 3개 1월 5일 오후 2시까지 될까요?'); await h.do('read'); view.render(h.see(), { enter: true });
  assert.deepEqual([h.see().facts.find(([k]) => k === '한 개 가격')?.[1], sheet()?.hidden ?? true], ['8,000원', true], '또렷이 읽은 값이면 가격표를 펼치지 않는다');
  view.dispose();
  assert.deepEqual(window.__errors, []);
});

test('받는 날을 고르자 품목과 가격 칸이 더 생겨도 커서는 적던 칸에 그대로 있고, 카드를 다시 짓지 않는다', async t => {
  const h = rig(t, { canon: studioOf('가족사진 250,000원;주말 가족사진 300,000원') }), { window, document } = createMiniWindow({ width: 1200, height: 800 }), body = document.createElement('div');
  document.body.append(body);
  const mk = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }, shown = [];
  const view = createTodayAskView(body, m => { h.do(m.do, m.value); view.render(h.see()); }, document, { mk, num: (n, text) => { n.textContent = text; return n; }, icon: () => mk('i'), reduced: () => true, reveal: (a, b, c, n) => shown.push(n) });
  const at = k => view.el.querySelector(`[data-af="${k}"]`), keys = () => [...view.el.querySelectorAll('[data-af]')].map(n => n.dataset.af), pick = v => { const n = at('date'); n.focus(); n.value = v; n.dispatchEvent(new window.Event('input', { bubbles: true })); return n; };
  await h.do('text', '가족사진 예약할게요'); await h.do('read'); view.render(h.see(), { enter: true });
  const card = view.el.querySelector('.d-wrap'), date = pick('2026-12-26');
  assert.deepEqual([keys(), at('item').value, at('price').value, at('date').value], [['item', 'price', 'date', 'time'], '주말 가족사진', '300,000', '2026-12-26']);
  assert.ok(document.activeElement === date && at('date') === date && view.el.querySelector('.d-wrap') === card, '날짜 칸과 카드가 그대로다');
  assert.ok(shown.at(-2)?.classList.contains('d-note') && /주말 가족사진/.test(shown.at(-2).textContent) && shown.at(-1)?.contains(date), '까닭과, 칸이 끼어들어 밀려난 날짜 칸을 다시 보인다');
  assert.deepEqual([...view.el.querySelectorAll('dt')].map(n => n.textContent), ['수량'], '칸으로 연 품목과 가격은 읽은 내용에서 뺀다');
  pick('2026-12-28');
  assert.deepEqual([keys().length, at('item').value, at('price').value, document.activeElement === date], [4, '가족사진', '250,000', true]);
  // 「읽은 내용 고치기」처럼 단추로 칸을 여는 때는 전처럼 새로 짓고 그 칸으로 간다
  await h.do('fix'); view.render(h.see());
  assert.deepEqual([keys(), document.activeElement === at('date')], [['item', 'price', 'count', 'date', 'time'], true]);
  // 새 칸 없이 까닭만 바뀌어도 그 글을 보인다. 까닭이 그대로면 건드리지 않는다
  shown.length = 0; pick('2026-12-26');
  assert.ok(shown.length === 2 && shown[0].classList.contains('d-note') && shown[1].contains(at('date')));
  shown.length = 0; pick('2026-12-27');
  assert.equal(shown.length, 0);
  view.dispose();
  assert.deepEqual(window.__errors, []);
});

test('짐작해 채운 칸만 있으면 초점은 큰 단추에 두되, 누르기 전에 볼 칸과 까닭을 보인다', async t => {
  const h = rig(t, { canon: studioOf('가족사진 250,000원;주말 가족사진 300,000원') }), { window, document } = createMiniWindow({ width: 390, height: 844 }), body = document.createElement('div');
  document.body.append(body);
  const mk = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }, shown = [];
  const view = createTodayAskView(body, m => h.do(m.do, m.value), document, { mk, num: (n, text) => { n.textContent = text; return n; }, icon: () => mk('i'), reduced: () => true, reveal: (a, b, c, n) => shown.push(n) });
  await h.do('text', '26일 오후 2시에 가족사진 예약할게요'); await h.do('read'); view.render(h.see(), { enter: true });
  assert.equal(document.activeElement.textContent, '답장과 견적 만들기');
  assert.deepEqual(shown.map(n => n.className), ['d-note', 'd-f tk-item']);
  view.dispose();
  assert.deepEqual(window.__errors, []);
});

test('칸이 하나도 없어도 넣지 않은 값의 알림은 큰 단추 뒤에 두지 않고 보인다. 알릴 것이 없거나 답장이 나온 뒤에는 굴리지 않는다', async t => {
  const h = rig(t, { canon: { identity: {}, essence: { products: '', pricing: '머그컵 12,000원;택배 3,500원' } } }), { window, document } = createMiniWindow({ width: 768, height: 544 }), body = document.createElement('div');
  document.body.append(body);
  const mk = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }, shown = [];
  const view = createTodayAskView(body, m => h.do(m.do, m.value), document, { mk, num: (n, text) => { n.textContent = text; return n; }, icon: () => mk('i'), reduced: () => true, reveal: (a, b, c, n) => shown.push(n) });
  await h.do('text', '28일 오후 2시에 머그컵 하나 택배로 보내 주세요'); await h.do('read'); view.render(h.see(), { enter: true });
  assert.equal(h.see().fields.length, 0);
  assert.equal(document.activeElement.textContent, '답장과 견적 만들기');
  assert.ok(shown.length === 1 && shown[0].textContent.includes('택배 3,500원은 넣지 않았습니다'), shown.map(n => n.textContent).join());
  shown.length = 0; await h.do('make'); view.render(h.see());
  assert.deepEqual([h.see().step, shown.length], ['made', 0]);
  await h.do('later'); await h.do('text', '12월 28일 오후 2시에 머그컵 하나 주문할게요'); await h.do('read'); view.render(h.see(), { enter: true });
  assert.deepEqual([h.see().step, h.see().fields.length, shown.length], ['fill', 0, 0]);
  view.dispose();
  assert.deepEqual(window.__errors, []);
});

test('요일에 따라 값이 다른 것은 아는데 그날의 값을 모르면 가격만 비우고 까닭을 말한다', async t => {
  const h = rig(t, { canon: studioOf('가족사진 250,000원;주말 추가금 50,000원') }), of = k => h.see().fields.find(f => f.key === k)?.value, why = '요일에 따라 가격이 다른 것 같아 가격은 비워 두었습니다.';
  await h.do('text', '토요일 2시에 가족사진이요'); await h.do('read');
  assert.deepEqual([h.see().title, of('price'), h.see().facts[0], h.see().tip.endsWith(why)], ['가격만 알려 주세요', '', ['품목', '가족사진'], true]);
  h.fill({ price: '300,000' });
  assert.ok(!h.see().tip.includes(why), '적고 나면 더 말하지 않는다');
  await h.do('back'); await h.do('text', '가족사진 예약할게요'); await h.do('read');
  assert.equal(h.see().tip, '');
  h.fill({ date: '2026-12-26' });
  assert.deepEqual([of('price'), h.see().tip, h.see().title], ['', why, '가격과 시각만 알려 주세요'], '날을 고르면 그때 비운다');
  h.fill({ date: '2026-12-28' });
  assert.deepEqual([of('price'), h.see().tip], ['250000', '']);
});

test('추가금이 붙는 주문이면 가격을 비운 까닭을 말하고, 받는 날의 값과 다른 금액이면 만들기 전에 한 번 더 여쭌다', async t => {
  const h = rig(t, { canon: { identity: {}, essence: { products: '', pricing: '딸기 케이크 1호 42,000원;토퍼 추가금 5,000원' } } }), of = k => h.see().fields.find(f => f.key === k)?.value, why = '추가금이 붙는 주문이라 가격은 비워 두었습니다.';
  await h.do('text', '26일 오후 3시에 딸기 케이크 1호 토퍼 올려 주세요'); await h.do('read');
  assert.deepEqual([of('price'), h.see().tip.includes(why)], ['', true]);
  h.fill({ price: '47,000' });
  assert.ok(!h.see().tip.includes(why), '적고 나면 더 말하지 않는다');
  // 손으로 적은 금액이 받는 날의 값과 다르면 여쭙고, 한 번 더 누르면 그대로 만든다
  const own = rig(t, { canon: studioOf('가족사진 250,000원;주말 가족사진 300,000원') });
  await own.do('text', '28일 오후 2시에 가족사진 예약할게요'); await own.do('read');
  await own.do('fix'); own.fill({ item: '가족사진', date: '2026-12-26' }); await own.do('make');
  assert.deepEqual([own.see().step, own.see().want], ['fill', 'price']);
  assert.match(own.see().note, /^받는 날의 가격은 「주말 가족사진」 300,000원입니다\. 지금 적힌 250,000원으로 만들려면 한 번 더 눌러 주세요\./);
  await own.do('make');
  assert.match(own.see().draft.text, /12월 26일 토요일 오후 2시에 가족사진 가능합니다\. 금액은 250,000원입니다\./);
  const fee = rig(t, { canon: studioOf('가족사진 250,000원;주말 추가금 50,000원') });
  await fee.do('text', '28일 오후 2시에 가족사진 예약할게요'); await fee.do('read');
  await fee.do('fix'); fee.fill({ item: '가족사진', date: '2026-12-26' }); await fee.do('make');
  assert.equal(fee.see().note, '250,000원은 평소 가격입니다. 받는 날은 요일 때문에 가격이 다를 수 있습니다. 지금 적힌 250,000원으로 만들려면 한 번 더 눌러 주세요.');
});

test('가격 칸에 한 글자씩 적으셔도 적으신 값 그대로고, 칸을 떠나면 읽은 숫자가 보인다. 하나로 읽지 못하는 말은 숫자만 골라 남기지 않는다', async t => {
  const h = rig(t), { window, document } = createMiniWindow({ width: 1200, height: 800 }), body = document.createElement('div');
  document.body.append(body);
  const mk = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const view = createTodayAskView(body, m => { h.do(m.do, m.value); view.render(h.see()); }, document, { mk, num: (n, text) => { n.textContent = text; return n; }, icon: () => mk('i'), reduced: () => true });
  await h.do('text', ASKING); await h.do('read'); await h.do('fix'); view.render(h.see(), { enter: true });
  assert.deepEqual(['min', 'max'].map(k => view.el.querySelector('[data-af="date"]')[k]), ['2026-12-22', '9999-12-31'], '끝나는 날이 없으면 이어 치신 연도가 여섯 자리로 들어간다');
  const box = view.el.querySelector('[data-af="price"]'), say = value => { box.value = value; const e = new window.Event('input', { bubbles: true }); e.inputType = 'insertText'; box.dispatchEvent(e); };
  // 「4.5만」의 점을 적는 중에 지우면 45만이 되고, 「3~4만」의 물결표를 지우면 34만이 된다
  for (const [typed, shown, price] of [['4.5만', '45,000', '45000'], ['12.5만', '125,000', '125000'], ['3.8만원', '38,000', '38000'], ['4.5천', '4,500', '4500'], ['4만5천', '45,000', '45000'], ['4만5', '45,000', '45000'], ['4만 5천원 정도', '45,000', '45000'], ['1200만', '12,000,000', '12000000'],
    ['45000', '45,000', '45000'], ['45,000원', '45,000', '45000'], ['45.000', '45,000', '45000'], ['3~4만', '3~4만', '3~4만'], ['3-4만', '3-4만', '3-4만'], ['4,5만', '4,5만', '4,5만'], ['4.5', '4.5', '4.5'], ['4만원대', '4만원대', '4만원대'], ['500원 2개', '500원 2개', '500원 2개']]) {
    box.focus(); say('');
    for (const c of typed) say(box.value + c);
    view.el.querySelector('[data-af="item"]')?.focus(); box.dispatchEvent(new window.Event('focusout', { bubbles: true }));
    assert.deepEqual([box.value, h.see().fields.find(f => f.key === 'price').value], [shown, price], typed);
  }
  // 다른 데서 적어 두신 「45000원 2개」를 붙여 넣으셔도 450,002원이 되지 않는다. 읽지 못한 글은 다른 칸을 적으셔도 지워지지 않고, 그 값으로는 견적을 만들지 않으며 그 칸을 짚어 여쭌다
  box.focus(); say('45000원 2개');
  const item = view.el.querySelector('[data-af="item"]'), kept = [box.value];
  if (item) { item.focus(); item.value = '딸기 케이크 1호'; item.dispatchEvent(new window.Event('input', { bubbles: true })); kept.push(box.value); }
  await h.do('make'); view.render(h.see());
  assert.deepEqual([[...new Set(kept)], box.value, h.see().step, h.see().want, h.see().fail, h.see().note, h.cmds.includes('issue')], [['45000원 2개'], '45000원 2개', 'fill', 'price', true, '가격은 숫자 하나로 적어 주세요.', false]);
  h.do('field:price', '45000'); await h.do('make');
  assert.equal(h.see().note, '', '고쳐 적으시면 더 짚지 않는다');
  view.dispose();
  assert.deepEqual(window.__errors, []);
});

test('답을 기다리는 동안에는 글과 칸이 바뀌지 않는다. 예시를 읽는 사이 글을 쳐도 예시 그대로다', async t => {
  const h = rig(t, { change: { parse: async (v, h) => { if (h.typed) return null; h.typed = [h.ctl.handle('text', '진짜 문의')]; return null; }, preview: async (v, h) => { h.typed.push(h.ctl.handle('field:price', '1')); return null; } } });
  await h.do('sample');
  assert.deepEqual([h.typed, h.see().sample, h.see().step], [[false], true, 'fill']);
  await h.do('make');
  assert.deepEqual([h.typed, h.see().step, h.see().sample, h.cmds.includes('issue')], [[false, false], 'made', true, false]);
});

test('화면 글에는 가운뎃점과 줄표가 없다', async t => {
  const h = rig(t), all = [];
  const keep = () => { const x = h.see(); all.push(x.title, x.lead, x.hint, x.tip, x.note, x.say, x.total, x.draft?.text, x.draft?.label, ...x.links.map(l => l.label), ...x.acts.map(a => a.label), ...x.facts.flat(), ...x.fields.flatMap(f => [f.label, f.hint, f.unit])); };
  keep(); await h.do('text', '토요일에 2개나 3개쯤 될까요?'); await h.do('read'); keep(); await h.do('make'); keep(); await h.do('fix'); keep();
  await h.do('sample'); keep(); await h.do('make'); keep();
  for (const s of all.filter(Boolean)) assert.doesNotMatch(s, /[·ㆍ・—–]/, s);
});

test('준비시간이 모자란 때라도 이미 약속하셨으면 한 번 더 눌러 그대로 만들고, 때를 고치면 다시 여쭌다. 지난 시각은 몇 번을 눌러도 그대로다', async t => {
  const h = rig(t, { canon: { identity: {}, essence: { products: '', pricing: '딸기 케이크 1호 42,000원;영업시간: 09:00~18:00;최소 준비시간: 48시간' } } });
  await h.do('text', '내일 오후 2시에 딸기 케이크 1호 하나 될까요?'); await h.do('read'); await h.do('make');
  assert.equal(h.see().note, '준비시간이 부족합니다. 가게의 준비시간은 48시간인데 29시간 남았습니다. 이미 약속하셨거나 맞출 수 있으면 한 번 더 눌러 주세요. 아니면 받는 날이나 시각을 바꿔 주세요.');
  h.fill({ time: '15:00' }); await h.do('make');
  assert.match(h.see().note, /30시간 남았습니다\. 이미 약속하셨거나/, '때를 고치면 다시 여쭌다');
  h.fill({ price: '45,000' }); await h.do('make');
  assert.match(h.see().note, /^가격표와 다른 금액입니다\. 등록 단가 42,000원과 다릅니다\. 지금 적힌 45,000원으로 만들려면 한 번 더 눌러 주세요\./, '금액만 고친 것은 같은 때라, 받는 때는 다시 묻지 않는다');
  await h.do('make');
  assert.equal(h.see().step, 'made');
  assert.match(h.see().draft.text, /12월 23일 수요일 오후 3시에 딸기 케이크 1호 가능합니다/);
  const old = rig(t, { canon: { identity: {}, essence: { products: '', pricing: '딸기 케이크 1호 42,000원;최소 준비시간: 48시간' } } });
  await old.do('text', '22일 오전 8시에 딸기 케이크 1호 하나 될까요?'); await old.do('read');
  for (const n of [1, 2]) { await old.do('make'); assert.deepEqual([old.see().step, old.see().note], ['fill', '이미 지난 시각입니다. 받는 날이나 시각을 바꿔 주세요.'], `${n}번째`); }
});

test('「택배 말고 퀵으로」라서 바꿔 달라는 글일 수 있다고 안내할 때도, 넣지 않은 값의 알림이 함께 보인다', async t => {
  const h = rig(t, { canon: { identity: {}, essence: { products: '', pricing: '배너 35,000원;택배 3,500원;퀵 15,000원' } } }), { window, document } = createMiniWindow({ width: 768, height: 544 }), body = document.createElement('div');
  document.body.append(body);
  const mk = (tag, cls = '', text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }, shown = [];
  const view = createTodayAskView(body, m => h.do(m.do, m.value), document, { mk, num: (n, text) => { n.textContent = text; return n; }, icon: () => mk('i'), reduced: () => true, reveal: (a, b, c, n) => shown.push(n.textContent) });
  for (const [text, want] of [['28일 오후 2시에 배너 하나요. 택배 말고 퀵으로 보내 주세요', '퀵 15,000원'], ['28일 오후 2시에 배너 하나요. 직접 가는 대신 택배로 받을게요', '택배 3,500원'], ['28일 오후 2시에 배너 하나요. 퀵으로 보내 주세요', '퀵 15,000원']]) {
    await h.do('text', text); await h.do('read'); shown.length = 0; view.render(h.see(), { enter: true });
    const seen = [...body.querySelectorAll('.d-note')].filter(n => !n.hidden).map(n => n.textContent).join(' ');
    assert.ok(seen.includes(want + '은 넣지 않았습니다'), text + ' → ' + seen);
    // 낮은 창에서 굴려 보일 때도 안내와 알림을 함께 데려온다
    assert.deepEqual([shown.some(x => x.includes(want + '은 넣지 않았습니다')), shown.some(x => x.includes('바꿔 달라는 글'))], [true, /말고|대신/.test(text)], text);
  }
  view.dispose();
  assert.deepEqual(window.__errors, []);
});

test('택배에 값이 적힌 가게면, 택배로 달라는 글에서 그 값을 넣지 않았다고 말한다', async t => {
  const h = rig(t, { canon: { identity: {}, essence: { products: '', pricing: '머그컵 12,000원;택배 3,500원' } } }), say = '택배 3,500원은 넣지 않았습니다. 받으실 값이면 사무실의 가게 업무에서 더해 주세요.';
  await h.do('text', '28일 오후 2시에 머그컵 2개 택배로 보내 주세요'); await h.do('read');
  assert.deepEqual([h.see().facts.map(f => f[1] ?? f.value).slice(0, 2), h.see().tip.endsWith(say)], [['머그컵', '12,000원'], true]);
  const plain = rig(t, { canon: { identity: {}, essence: { products: '', pricing: '머그컵 12,000원;택배 3,500원' } } });
  await plain.do('text', '28일 오후 2시에 머그컵 2개 주문할게요'); await plain.do('read');
  assert.ok(!plain.see().tip.includes('택배'));
});
