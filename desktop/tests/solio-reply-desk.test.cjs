'use strict';
// 밤새 온 문의 메일이 「오늘」에 답장과 함께 서고, 「보내기」 한 번으로 나가는지 처음부터 끝까지 본다(solio-reply-desk.cjs).
// 앱 한 대의 본체(fixtures/reply-pc.cjs)는 메일 서버와 손님만 지어낸 것이다. 진짜 서버에 접속하지 않는다.
const { describe, test } = require('node:test'), assert = require('node:assert/strict');
const { createReplyDesk, valid } = require('../src/solio-reply-desk.cjs');
const { pc, body, wait, until, NINE, MINUTE, SHOP, SEOYEON, MINJUN, JIWOO, LINK } = require('./fixtures/reply-pc.cjs'), { ADDRESS } = require('./fixtures/fake-mail.cjs');

describe('밤새 온 문의', { concurrency: 4 }, () => {
test('앱을 켜면 밤새 온 세 문의의 답장과 견적이 써 있고, 보내기만 누르면 나간다', async t => {
  const { agree, launch, mail, clock } = pc(t);
  await agree();
  // 밤 11시부터 새벽까지 세 통이 왔고, 아침 9시에 앱을 켠다
  mail.arrive(SEOYEON, NINE - 10 * 3600000); mail.arrive(MINJUN, NINE - 9 * 3600000); mail.arrive(JIWOO, NINE - 3 * 3600000);
  clock.at = NINE;
  const app = launch();
  await app.morning();
  // 뒤에서 다 읽고 나면 「오늘」에 새로 읽으라고 알린다
  await until(() => app.state.fresh > 0, '다 읽었다고 알리지 않는다');
  const cards = (await app.replies()).sort((a, b) => b.reply.at - a.reply.at);
  assert.deepEqual(cards.map(c => [c.reply.to.name, c.reply.kind, c.reply.state, c.reply.can, c.reply.quote?.amount || 0]), [['박지우', 'price', 'ready', 'send', 0], ['이민준', 'offer', 'ready', 'send', 0], ['김서연', 'quote', 'ready', 'send', 45000]]);
  // 화면에는 견적에 적을 값과 장부의 번호를 주지 않는다
  assert.ok(cards.every(c => !('send' in c.reply) && !('code' in c.reply)));
  for (const c of cards) assert.equal((await app.press(c.reply)).ok, true);
  await app.idle();
  assert.deepEqual(mail.smtp.mails.map(m => m.to), [['jiwoo@example.com'], ['minjun@example.com'], ['seoyeon@example.com']]);
  const [price, offer, quote] = mail.smtp.mails.map(body);
  assert.match(price, /딸기 케이크 1호 45,000원\n딸기 케이크 2호 55,000원/);
  assert.match(offer, /12월 28일 월요일/);
  assert.match(quote, /12월 26일 토요일 오후 3시에 딸기 케이크 1호 가능합니다\. 금액은 45,000원입니다\./);
  assert.match(quote, LINK); assert.doesNotMatch(price + offer, /confirm/);
  assert.match(mail.smtp.mails[2].data, /^In-Reply-To: <q1@example\.com>/m);
  // 앱에서 처음 답장을 보낸 날이다. 메일함을 처음 읽는 동안에만 읽는 중이라고 한다
  const day = await app.today();
  assert.deepEqual([day.marks.firsts.reply, day.mail], ['2026-12-24', { reading: false, on: true }]);
  // 답한 문의는 다시 서지 않고, 보낸 견적은 답을 기다리는 주문 하나로 장부에 있다
  assert.deepEqual(await app.replies(), []);
  const rows = await app.orders();
  assert.deepEqual(rows.map(o => [o.item, o.amount, o.step, o.source]), [['딸기 케이크 1호', 45000, 'wait', '메일']]);
  assert.deepEqual(app.state.says, ['', '', '']);
  // 다시 켜도 그대로다
  app.kill();
  const next = launch();
  await next.morning();
  assert.deepEqual(await next.replies(), []);
  assert.equal(mail.smtp.took.length, 3);
});

test('견적대로 하겠다는 답이 오면 주문에 서고, 확정하면 잡아 두었다는 답장이 준비된다', async t => {
  const { connected, mail, clock } = pc(t), app = await connected([SEOYEON]);
  await app.press(await app.of('김서연')); await app.idle();
  clock.at += 30 * MINUTE;
  mail.arrive({ ...SEOYEON, subject: 'Re: 케이크 문의', text: '네 그대로 진행해 주세요!', id: '<q1b@example.com>', refs: ['<q1@example.com>'] });
  await app.scan();
  const day = await app.today(), heard = day.cards.find(c => c.id.startsWith('day-reply-'));
  assert.ok(heard, '견적에 온 답이 오늘에 서지 않는다');
  assert.equal(day.cards.filter(c => c.reply).length, 0);
  const [row] = await app.orders();
  assert.deepEqual([row.step, row.reply], ['heard', '네 그대로 진행해 주세요!']);
  clock.at += MINUTE;
  await app.work('accept', { id: row.id, version: row.version, manual: true, approved: true });
  const booked = await app.of('김서연');
  assert.equal(booked.kind, 'booked');
  assert.equal((await app.press(booked)).ok, true); await app.idle();
  assert.match(body(mail.smtp.mails[1]), /12월 26일 토요일 오후 3시 딸기 케이크 1호 예약을 잡아 두었습니다/);
  assert.deepEqual([(await app.replies()).length, (await app.orders()).map(o => o.confirmed)], [0, [true]]);
});

test('값 하나만 적으면 그 글의 견적이 되고, 글을 고치면 고친 글이 나간다', async t => {
  const { connected, mail } = pc(t), app = await connected([{ ...SEOYEON, text: '당근 케이크 1개 12월 26일 오후 3시에 주문하고 싶어요. 가능할까요?' }]);
  const r = await app.of('김서연');
  assert.deepEqual([r.kind, r.need, r.item], ['price', 'price', '당근 케이크']);
  assert.equal((await app.tell('fill', { mark: r.mark, price: 0 })).code, 'VALUE');
  const over = await app.tell('fill', { mark: r.mark, price: 1e8 + 1 });
  assert.deepEqual([over.code, over.message], ['VALUE', '한 개 값은 1억 원까지 적을 수 있습니다.']);
  const filled = await app.tell('fill', { mark: r.mark, price: 38000 });
  assert.equal(filled.ok, true);
  const first = filled.data.cards.find(c => c.reply).reply;
  assert.deepEqual([first.kind, first.quote.amount, filled.undo], ['quote', 38000, { price: 0 }]);
  // 되돌리면 적던 글이 돌아오고 견적도 함께 빠진다. 앞서 적은 값이 있었으면 그 값의 견적으로 돌아간다
  assert.equal((await app.tell('draft', { mark: first.mark, text: '잠시만요, 확인해 볼게요.', price: 0 })).ok, true);
  const undone = await app.of('김서연');
  assert.deepEqual([undone.kind, undone.need, undone.text, undone.edited, undone.quote], ['price', 'price', '잠시만요, 확인해 볼게요.', true, null]);
  assert.equal((await app.tell('fill', { mark: undone.mark, price: 3800 })).ok, true);
  const again = await app.tell('fill', { mark: (await app.of('김서연')).mark, price: 38000 }), quote = again.data.cards.find(c => c.reply).reply;
  assert.deepEqual([quote.quote.amount, quote.text === first.text, again.undo], [38000, true, { price: 3800 }]);
  // 견적의 금액이나 날짜와 어긋난 글은 묻고, 이어 갈 길을 함께 준다. 견적 없이 글만 보낼 수도 있다
  for (const [text, fit] of [[quote.text.replace('38,000원', '35,000원'), { price: 35000, amount: 35000 }], [quote.text.replace('38,000원', '3만 5천원'), { price: 35000, amount: 35000 }], [quote.text.replace('오후 3시', '오후 4시')], [quote.text.replace('오후 3시', '오후 3시 30분')],
    [quote.text + '\n퀵은 9,000원입니다.', { keep: true }], [quote.text.replace('38,000원', '35,000원, 퀵은 9,000원'), { price: 35000, amount: 35000 }], ['이번 주는 쉬어요. 다음 주에 다시 연락드릴게요.']]) {
    const no = await app.press(quote, { text });
    assert.deepEqual([no.code, no.fit], ['AMOUNT', fit], text);
  }
  assert.deepEqual([mail.smtp.connections, (await app.orders()).length], [0, 0]);
  await app.press(quote, { text: quote.text + '\n견과류는 뺄 수 있습니다.' }); await app.idle();
  assert.match(body(mail.smtp.mails[0]), /견과류는 뺄 수 있습니다\.\n[^]*confirm\/#/);
  assert.deepEqual((await app.orders()).map(o => [o.item, o.amount]), [['당근 케이크', 38000]]);
});

test('글의 금액을 고치면 견적이 그 값을 따라가고, 때를 다르게 적은 것이 아니면 꼴이 달라도 묻지 않는다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON]), r = await app.of('김서연');
  const text = r.text.replace('45,000원', '4만원') + '\n단골이셔서 조금 빼 드렸어요.';
  const no = await app.press(r, { text });
  assert.deepEqual([no.code, no.fit], ['AMOUNT', { price: 40000, amount: 40000 }]);
  assert.match(no.message, /40,000원으로 견적도 맞춰/);
  assert.equal((await app.press(r, { text, price: 39000 })).code, 'AMOUNT', '보신 값이 아니면 다시 묻는다');
  const sent = await app.press(r, { text, price: 40000 });
  assert.equal(sent.ok, true);
  assert.equal(sent.undo.op, 'unsend');
  await app.idle();
  const [order] = await app.orders();
  assert.deepEqual([mail.smtp.mails.length, order.amount, order.count], [1, 40000, 1]);
  assert.match(body(mail.smtp.mails[0]), /4만원입니다[^]*단골이셔서 조금 빼 드렸어요\.\n[^]*confirm\/#/);
});

test('새 금액에 할인이라는 말까지 적으셨으면 한 번만 여쭙고, 다른 때까지 적으셨으면 그것도 여쭌다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON]), r = await app.of('김서연'), lower = r.text.replace('45,000원', '40,000원') + '\n단골이셔서 할인해 드렸어요.';
  assert.deepEqual((await app.press(r, { text: lower })).fit, { price: 40000, amount: 40000 });
  const text = lower + ' 12월 28일 월요일에도 됩니다.', no = await app.press(r, { text, price: 40000 });
  assert.deepEqual([no.code, no.fit], ['AMOUNT', { keep: true }]);
  assert.match(no.message, /견적에 없는 날짜, 할인이 글에 있습니다\. 견적은 12월 26일 토요일 오후 3시, 40,000원 그대로/);
  // 견적을 그 값으로 다시 셈했으므로 새로 읽은 답장으로 이어 간다. 적던 글은 그대로 있다
  const next = await app.of('김서연');
  assert.deepEqual([next.text, next.edited, next.quote.amount], [text, true, 40000]);
  assert.equal((await app.press(next, { text: lower })).ok, false, '값은 다시 물어도 할인은 함께 여쭌다');
  assert.equal((await app.press(next, { text: lower, quote: true })).ok, true);
  await app.idle();
  assert.deepEqual([mail.smtp.mails.length, (await app.orders()).map(o => o.amount)], [1, [40000]]);
});

test('요일을 빼거나 금액을 다른 꼴로 적은 글, 견적에 더해 다른 금액을 알려 드리는 글도 나간다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON, MINJUN, JIWOO]), r = await app.of('김서연');
  const text = r.text.replace('12월 26일 토요일 오후 3시', '12월26일(토) 오후 3시').replace('45,000원', '4만 5천원') + '\n퀵으로 받으시면 9,000원이 더 듭니다.';
  assert.deepEqual((await app.press(r, { text })).fit, { keep: true });
  assert.equal((await app.press(r, { text, quote: true })).ok, true);
  await app.idle();
  assert.match(body(mail.smtp.mails[0]), /퀵으로 받으시면 9,000원이 더 듭니다\.\n[^]*confirm\/#/);
  assert.deepEqual((await app.orders()).map(o => o.amount), [45000]);
});

test('가격표에 「레터링 3,000원」이라고만 적은 가게도 레터링까지 더한 견적이 나가고 그 금액으로 장부에 선다', async t => {
  const { connected, mail } = pc(t, { shop: { ...SHOP, essence: { ...SHOP.essence, pricing: '딸기 케이크 1호 45,000원; 레터링 3,000원' } } });
  const app = await connected([{ ...SEOYEON, text: '12월 26일 오후 3시에 딸기 케이크 1호 하나 찾으러 갈게요. 문구는 「생일 축하해」로 부탁드려요.' }]), r = await app.of('김서연');
  assert.equal(r.quote.amount, 48000);
  assert.equal((await app.press(r)).ok, true); await app.idle();
  assert.match(body(mail.smtp.mails[0]), /모두 48,000원입니다\.\n딸기 케이크 1호 1개 45,000원\n레터링 3,000원\n/);
  assert.deepEqual((await app.orders()).map(o => [o.item, o.amount, o.step]), [['딸기 케이크 1호', 48000, 'wait']]);
});

test('견적 비서에서 셈한 견적은 그대로 답장이 되고, 「오늘에서 보내기」가 그 답장을 펼친다', async t => {
  const shop = { identity: { brandName: '노을 디자인', industry: '디자인' }, essence: { products: '', pricing: '' } };
  const { connected, mail, clock } = pc(t, { shop }), HAN = { from: 'han@example.com', name: '한지민', subject: '메뉴판 디자인', text: '안녕하세요. 카페 메뉴판 디자인 견적 부탁드립니다.', id: '<d1@example.com>' };
  const app = await connected([HAN]), row = async () => (await app.estimate.opsSnapshot()).data.threads[0];
  const before = await app.of('한지민'), first = await row();
  assert.equal(before.quote, null); assert.doesNotMatch(before.text, /\d원/);
  const quote = { title: '메뉴판', scope: '카페 메뉴판 디자인', quantity: 1, buildMinutes: 180, revisionMinutes: 60, hourlyRate: 40000, directCost: 0, subcontractCost: 0, allocation: 0, taxMode: 'none', deadline: '2027년 1월 8일', terms: '수정 2회 포함', threadId: first.id, evidenceId: first.evidenceId };
  const fresh = app.state.fresh;
  assert.equal((await app.inWindow('quote', quote)).ok, true);
  // 저장하면 「오늘」에 새로 읽으라고 알린다
  await until(() => app.state.fresh > fresh, '셈한 견적을 알리지 않는다');
  const [card] = await app.replies(), r = card.reply;
  assert.deepEqual([r.kind, r.state, r.can, r.edited, r.need, r.quote, r.why], ['quote', 'ready', 'send', false, '', null, ['견적 비서에서 셈한 견적입니다.']]);
  assert.match(r.text, /카페 메뉴판 디자인 1건 기준으로 계산했습니다\. 예상 금액은 160,000원입니다\..*2027년 1월 8일.*수정 2회 포함/);
  // 다시 셈하면 답장도 바뀐다. 고치던 글이 있으면 그 글을 지키고 견적이 따로 있다고 알린다
  await app.inWindow('quote', { ...quote, hourlyRate: 45000 });
  assert.equal((await app.press(r)).code, 'STALE');
  const again = await app.of('한지민');
  assert.match(again.text, /180,000원/);
  await app.tell('draft', { mark: again.mark, text: '안녕하세요. 메뉴판은 전화로 말씀드리겠습니다.' });
  const mine = await app.of('한지민');
  assert.deepEqual([mine.text, mine.edited, mine.why[0]], ['안녕하세요. 메뉴판은 전화로 말씀드리겠습니다.', true, '견적 비서에서 셈한 견적이 따로 있습니다. 「처음 글로 되돌리기」를 누르면 그 견적이 보입니다.']);
  await app.tell('draft', { mark: mine.mark, text: '' });
  // 견적 비서의 단추는 그 문의의 카드를 알린다. 먼저 읽어 두기를 꺼 두었으면 창을 감춰만 두어 답장이 사라지지 않는다
  assert.deepEqual(await app.inWindow('today', { threadId: first.id }), { ok: true });
  await until(() => app.panel().hidden, '견적 비서 창을 감추지 않는다');
  assert.deepEqual(app.state.shown, [card.id]);
  const last = await app.of('한지민');
  assert.equal(last.text, again.text);
  assert.equal((await app.press(last)).ok, true);
  await app.idle();
  assert.equal(body(mail.smtp.mails[0]).trim(), again.text);
  assert.deepEqual(await app.replies(), []);
  // 새 글이 오면 앞 글을 보고 셈한 견적은 쓰지 않는다
  assert.equal((await app.estimate.open()).ok, true);
  mail.arrive({ ...HAN, text: '감사합니다. 명함 디자인도 가능할까요?', id: '<d2@example.com>', refs: ['<d1@example.com>'] }, clock.at += MINUTE);
  await app.scan();
  assert.doesNotMatch((await app.of('한지민')).text, /180,000원/);
});
test('먼저 읽어 두기를 켰으면 「오늘에서 보내기」가 견적 비서 창을 닫고, 적던 칸이 남았으면 감춰만 둔다', async t => {
  const { connected } = pc(t), app = await connected([SEOYEON], true), panel = app.panel(), [row] = (await app.estimate.opsSnapshot()).data.threads;
  assert.equal((await app.inWindow('today', { threadId: 7 })).code, 'VALUE');
  assert.deepEqual(await app.inWindow('today', { threadId: row.id, keep: true }), { ok: true });
  await until(() => panel.hidden, '창을 감추지 않는다');
  // 다시 열면 그 창이 그대로 나온다
  assert.equal((await app.estimate.open()).ok, true);
  assert.deepEqual([app.panel() === panel, panel.hidden], [true, false]);
  assert.deepEqual(await app.inWindow('today', { threadId: row.id }), { ok: true });
  await until(() => !app.windowOpen(), '견적 비서 창이 닫히지 않는다');
  assert.equal((await app.press(await app.of('김서연'))).ok, true);
  await app.idle();
  assert.equal(app.state.shown.length, 2);
});
test('견적 없이 글만 보내면 장부에 주문을 적지 않는다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON]), r = await app.of('김서연');
  await app.press(r, { text: '이번 주는 쉬어요. 다음 주에 다시 연락드릴게요.', quote: false }); await app.idle();
  assert.equal(body(mail.smtp.mails[0]).trim(), '이번 주는 쉬어요. 다음 주에 다시 연락드릴게요.');
  assert.deepEqual(await app.orders(), []);
});
});

describe('적던 글', { concurrency: 4 }, () => {
test('고쳐 적다가 앱을 꺼도 다음에 켤 때 그대로 있고, 새로 살피지 않고 바로 남긴다', async t => {
  const { agree, launch, mail } = pc(t);
  await agree(); mail.arrive(SEOYEON);
  const app = launch();
  await app.morning();
  const r = await app.of('김서연'), text = r.text + '\n초도 넣어 드릴게요.';
  assert.deepEqual([r.edited, r.late], [false, false]);
  assert.deepEqual(await app.tell('draft', { mark: r.mark, text }), { ok: true });
  app.kill();
  const next = launch();
  assert.equal((await next.tell('draft', { mark: r.mark, text: 'ㄱ' })).code, 'STALE', '아직 보인 적이 없는 답장이다');
  await next.morning();
  const kept = await next.of('김서연');
  assert.deepEqual([kept.text, kept.edited, kept.mark, kept.quote.amount], [text, true, r.mark, 45000]);
  // 앱이 쓴 글과 같아지면 고치지 않은 글이다
  await next.tell('draft', { mark: r.mark, text: r.text + ' ' });
  assert.equal((await next.of('김서연')).edited, false);
  await next.tell('draft', { mark: r.mark, text });
  await next.press(kept, { text: undefined }); await next.idle();
  assert.match(body(mail.smtp.mails[0]), /초도 넣어 드릴게요\.\n[^]*confirm\/#/, '화면이 글을 주지 않으면 남겨 둔 글이 나간다');
  assert.equal((await next.tell('draft', { mark: r.mark, text: 'ㄱ' })).code, 'STALE');
});

test('적자마자 앱을 꺼도 마지막에 적으신 글까지 남는다', async t => {
  const { agree, launch, mail } = pc(t);
  await agree(); mail.arrive(SEOYEON);
  const app = launch();
  await app.morning();
  const r = await app.of('김서연'), text = r.text + '\n초도 넣어 드릴게요.';
  // 창이 닫히며 부탁한 저장(renderer/solio-today-reply.mjs의 flush)은 답을 기다리지 않는다. 그 뒤로 바로 끄는 차례가 돈다
  void app.tell('draft', { mark: r.mark, text: r.text + '\n초도' });
  void app.tell('draft', { mark: r.mark, text });
  await app.quit();
  const next = launch();
  await next.morning();
  assert.equal((await next.of('김서연')).text, text);
});

test('적는 사이 손님이 새 글을 보내면 적던 글을 지키고 새 글이 왔다고 알린다', async t => {
  const { connected, mail, clock } = pc(t), app = await connected([SEOYEON]), r = await app.of('김서연');
  await app.tell('draft', { mark: r.mark, text: '적던 글' });
  clock.at += MINUTE;
  mail.arrive({ ...SEOYEON, subject: 'Re: 케이크 문의', text: '아, 12월 29일 오전 11시로 부탁드려요. 가능할까요?', id: '<q1c@example.com>', refs: ['<q1@example.com>'] });
  await app.scan();
  const now = await app.of('김서연');
  assert.deepEqual([now.text, now.edited, now.late, /29일/.test(now.said)], ['적던 글', true, true, true]);
  await app.tell('draft', { mark: now.mark, text: '이어 적던 글', late: true });
  assert.deepEqual([(await app.of('김서연')).text, (await app.of('김서연')).late], ['이어 적던 글', true], '보고 고치겠다고 하시기 전에는 그 말이 남는다');
  await app.tell('draft', { mark: now.mark, text: '' });
  const own = await app.of('김서연');
  assert.deepEqual([own.edited, own.late, /45,000원/.test(own.text)], [false, false, true], '앱이 쓴 글로 되돌린다');
});

test('값을 적으면 적던 글 대신 견적이 서고, 앱을 다시 켜도 값을 또 묻지 않는다', async t => {
  const { agree, launch, mail } = pc(t);
  await agree(); mail.arrive({ ...SEOYEON, text: '당근 케이크 1개 12월 26일 오후 3시에 주문하고 싶어요. 가능할까요?' });
  const app = launch();
  await app.morning();
  const r = await app.of('김서연');
  await app.tell('draft', { mark: r.mark, text: '적던 글' });
  assert.equal((await app.tell('fill', { mark: r.mark, price: 38000 })).ok, true);
  app.kill();
  const next = launch();
  await next.morning();
  const quote = await next.of('김서연');
  assert.deepEqual([quote.kind, quote.quote.amount, quote.need, quote.edited], ['quote', 38000, '', false]);
});

test('나갔는지 볼 때는 메일함을 브라우저로 연다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON]), r = await app.of('김서연'), out = await app.tell('open', { mark: r.mark });
  assert.deepEqual([out.ok, app.state.opened, mail.smtp.connections], [true, ['https://mail.naver.com/'], 0]);
});
});

describe('되돌리기와 두 번 누르기', { concurrency: 4 }, () => {
test('되돌리면 나가지 않고, 견적도 거두고, 고쳐 적은 글은 그대로 남는다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON]), r = await app.of('김서연');
  const text = r.text + '\n초도 넣어 드릴게요.', sent = await app.press(r, { text });
  assert.deepEqual(sent.undo.op, 'unsend');
  const held = sent.data.cards.find(c => c.reply).reply;
  assert.deepEqual([held.state, held.token, (await app.orders()).length], ['holding', sent.undo.token, 1]);
  const back = await app.tell('unsend', { token: sent.undo.token });
  assert.equal(back.ok, true);
  const again = back.data.cards.find(c => c.reply).reply;
  assert.deepEqual([again.state, again.text, again.first], ['ready', text, true]);
  assert.deepEqual(await app.orders(), []);
  assert.deepEqual([app.ops.replies.busy(), app.held(), mail.smtp.connections], [false, 0, 0]);
  // 끝난 되돌리기를 다시 누르거나, 보낸 뒤에 누르면 되돌렸다고 하지 않는다
  assert.equal((await app.tell('unsend', { token: sent.undo.token })).code, 'LATE');
  const last = await app.press(again); await app.idle();
  assert.equal((await app.tell('unsend', { token: last.undo.token })).code, 'LATE');
  assert.deepEqual([mail.smtp.mails.length, (await app.orders()).length], [1, 1]);
  assert.match(body(mail.smtp.mails[0]), /초도 넣어 드릴게요/);
});

test('업무 자료를 살피느라 줄이 밀려 있어도, 붙잡는 시간 안에 누른 되돌리기는 듣는다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON]), sent = await app.press(await app.of('김서연'));
  const go = app.block(), reading = app.ops.snapshot(), undo = app.tell('unsend', { token: sent.undo.token });
  await wait(20);
  // 줄이 밀린 채로 붙잡는 시간이 지난다
  await app.idle();
  go();
  assert.deepEqual([(await undo).ok, (await reading).ok, mail.smtp.connections], [true, true, 0]);
  assert.deepEqual([(await app.of('김서연')).state, (await app.orders()).length], ['ready', 0]);
});

test('같은 답장을 두 번 누르거나 여러 통을 잇달아 눌러도 한 통씩만 나간다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON, JIWOO]), a = await app.of('김서연'), b = await app.of('박지우');
  const out = await Promise.all([app.press(a), app.press(a), app.press(b), app.press(b)]);
  assert.deepEqual(out.map(x => x.ok), [true, false, true, false]);
  assert.deepEqual([out[1].code, out[3].code], ['STALE', 'STALE']);
  await app.idle();
  assert.deepEqual(mail.smtp.took.map(m => m.to[0]).sort(), ['jiwoo@example.com', 'seoyeon@example.com']);
  assert.equal((await app.orders()).length, 1);
});

test('메일함마다 처음 보낼 때는 주소를 확인받는다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON, JIWOO]), r = await app.of('김서연');
  assert.deepEqual([r.first, r.from], [true, ADDRESS]);
  assert.equal((await app.press(r, { first: false })).code, 'FIRST');
  await app.press(r); await app.idle();
  const next = await app.of('박지우');
  assert.equal(next.first, false);
  assert.equal((await app.press(next, { first: undefined })).ok, true); await app.idle();
  assert.equal(mail.smtp.mails.length, 2);
});

test('같은 글을 두 번 보낸 손님께는 한 번만 답하고, 보내는 동안에도 둘째 카드가 서지 않는다', async t => {
  const { connected, mail } = pc(t), app = await connected([JIWOO, { ...JIWOO, id: '<q3b@example.com>' }]);
  const [card, ...rest] = await app.replies();
  assert.equal(rest.length, 0);
  assert.match(card.reply.why.at(-1), /한 번만 답합니다/);
  const sent = await app.press(card.reply);
  assert.deepEqual(sent.data.cards.filter(c => c.reply).map(c => c.reply.state), ['holding']);
  assert.equal(sent.data.cards.filter(c => c.id.startsWith('inbox-')).length, 1);
  await app.idle();
  assert.deepEqual([mail.smtp.mails.length, (await app.replies()).length], [1, 0]);
});
});

describe('보내지 못했을 때', { concurrency: 4 }, () => {
test('붙잡고 있는 사이 손님이 새 글을 보내면 보내지 않고, 새 글로 다시 쓴다', async t => {
  const { connected, mail, clock } = pc(t), app = await connected([SEOYEON, JIWOO]);
  clock.at += MINUTE;
  // 누르기 전에 와 있던 새 글도, 누른 뒤에 온 새 글도 보내기 바로 앞의 훑기가 알아챈다
  mail.arrive({ ...SEOYEON, subject: 'Re: 케이크 문의', text: '아, 12월 27일 말고 12월 29일 오전 11시로 부탁드려요. 가능할까요?', id: '<q1c@example.com>', refs: ['<q1@example.com>'] });
  await app.press(await app.of('김서연')); await app.press(await app.of('박지우'));
  await wait(50);
  mail.arrive({ ...JIWOO, subject: 'Re: 가격 문의', text: '초코 케이크 가격도 알려 주실 수 있나요?', id: '<q3c@example.com>', refs: ['<q3@example.com>'] });
  await app.idle();
  assert.equal(mail.smtp.connections, 0);
  assert.equal(app.state.says.filter(x => /손님이 새 글을 보내/.test(x)).length, 2);
  assert.match((await app.of('박지우')).said, /초코 케이크/);
  const r = await app.of('김서연');
  assert.match(r.said, /12월 29일/);
  assert.match(r.why[0], /앞서 누르신 답장은 .* 나가지 않았습니다/);
  assert.deepEqual(await app.orders(), []);
});

test('다른 곳에서 이미 답장했으면 보내지 않고 카드를 거둔다', async t => {
  const { connected, mail, clock } = pc(t), app = await connected([SEOYEON]), r = await app.of('김서연');
  clock.at += MINUTE;
  mail.answer({ to: SEOYEON.from, subject: 'Re: 케이크 문의', text: '네, 가능합니다. 26일에 뵐게요.', id: '<own@example.com>', refs: ['<q1@example.com>'] });
  await app.press(r); await app.idle();
  assert.equal(mail.smtp.connections, 0);
  assert.match(app.state.says.at(-1), /이미 다른 곳에서 답장하신/);
  assert.deepEqual([(await app.replies()).length, (await app.orders()).length], [0, 0]);
});

test('인터넷이 잠깐 끊기면 스스로 다시 보내고, 끝내 안 되면 까닭과 함께 다시 세운다', async t => {
  let tries = 0;
  const on = { greeting: ({ sock }) => (++tries === 1 ? sock.destroy() : sock.feed('220 smtp ready\r\n')) }, { connected, mail } = pc(t, { server: { on } }), app = await connected([SEOYEON]);
  await app.press(await app.of('김서연'));
  await app.idle();
  assert.equal(tries, 2);
  assert.deepEqual([mail.smtp.mails.length, (await app.orders()).length, app.state.says.at(-1)], [1, 1, '']);

  const down = { greeting: 'drop' }, two = pc(t, { server: { on: down } }), other = await two.connected([SEOYEON]);
  const text = (await other.of('김서연')).text + '\n감사합니다.', [{ id }] = await other.replies();
  await other.press(await other.of('김서연'), { text }); await other.idle();
  const r = await other.of('김서연');
  assert.deepEqual([r.state, r.reason.name, r.reason.go, r.text], ['failed', 'OFFLINE', 'again', text]);
  assert.deepEqual([other.state.says.at(-1), other.state.cards], [r.reason.say, [id]], '어느 답장인지 함께 알린다');
  assert.deepEqual(await other.orders(), [], '나가지 않은 견적은 장부에 남지 않는다');
  delete down.greeting;
  assert.equal((await other.press(r)).ok, true); await other.idle();
  assert.deepEqual([two.mail.smtp.mails.length, (await other.orders()).length], [1, 1]);
});

test('받아 주지 않는 주소나 풀린 연결은 다시 해 보지 않고 까닭을 말한다', async t => {
  for (const [on, name, go] of [[{ rcpt: '550 5.1.1 No such user' }, 'REFUSED', 'again'], [{ auth: '535 5.7.1 Username and Password not accepted' }, 'RECONNECT', 'open']]) {
    const { connected, mail } = pc(t, { server: { on } }), app = await connected([SEOYEON]);
    await app.press(await app.of('김서연')); await app.idle();
    const r = await app.of('김서연');
    assert.deepEqual([r.state, r.reason.name, r.reason.go, mail.smtp.connections, (await app.orders()).length], ['failed', name, go, 1, 0], name);
  }
});

test('넘기는 중에 끊기면 나갔는지 모른다고 하고, 사장님이 정하기 전에는 다시 보내지 않는다', async t => {
  for (const went of [true, false]) {
    const on = { content: 'drop' }, { connected, mail, clock } = pc(t, { server: { on, keepSent: false } }), app = await connected([SEOYEON]);
    await app.press(await app.of('김서연')); await app.idle();
    let r = await app.of('김서연');
    assert.deepEqual([r.state, r.reason.name, r.reason.go, r.why], ['unknown', 'UNSURE', 'settle', []]);
    assert.equal((await app.press(r)).code, 'STALE');
    assert.deepEqual([mail.smtp.took.length, (await app.orders()).length], [1, 1], '나갔을 수 있는 견적은 거두지 않는다');
    // 정하시기 전에는 답이 없다고 다시 연락하시라 하지 않고, 손님이 묻지 않는 새 글을 보내도 여쭙는 카드가 그대로 선다
    const nudges = async () => (await app.today()).cards.filter(c => c.id.startsWith('day-quiet')).length;
    clock.at += (went ? 3 * 24 : 16) * 60 * MINUTE;
    assert.equal(await nudges(), 0);
    if (went) {
      assert.equal((await app.of('김서연')).mark, r.mark, '찾으러 오실 날이 지나도 같은 답장이라, 정하시는 단추가 한 번에 듣는다');
      mail.arrive({ ...SEOYEON, subject: 'Re: 케이크 문의', text: '네 감사합니다!', id: '<q1d@example.com>', refs: ['<q1@example.com>'] });
      await app.scan();
      r = await app.of('김서연');
      assert.deepEqual([r.state, r.why], ['unknown', []]);
      mail.arrive({ ...SEOYEON, subject: 'Re: 케이크 문의', text: '그날 주차도 되나요?', id: '<q1e@example.com>', refs: ['<q1@example.com>'] });
      await app.scan();
      r = await app.of('김서연');
      assert.deepEqual([r.state, r.why.length], ['unknown', 1]);
      assert.match(r.why[0], /누르신 뒤에 손님이 새 글을/);
      // 받은 메일을 모두 지우셔도 정하실 때까지 남고, 보낸메일함을 열어 볼 수 있다
      mail.inbox.messages.splice(0);
      await app.scan();
      r = await app.of('김서연');
      assert.deepEqual([r.state, r.quote.amount, (await app.tell('open', { mark: r.mark })).ok, app.state.opened], ['unknown', 45000, true, ['https://mail.naver.com/']]);
    }
    delete on.content;
    const told = await app.tell(went ? 'sent' : 'unsent', { mark: r.mark });
    assert.equal(told.ok, true);
    if (went) { assert.deepEqual([(await app.replies()).filter(c => c.reply.state === 'unknown').length, (await app.orders()).length], [0, 1]); continue; }
    const again = told.data.cards.find(c => c.reply).reply;
    assert.deepEqual([again.state, again.reason.name], ['failed', 'GONE']);
    assert.deepEqual(await app.orders(), [], '안 갔다고 하시면 함께 보낸 견적도 그 자리에서 거둔다');
    await app.press(again); await app.idle();
    assert.deepEqual([mail.smtp.mails.length, (await app.orders()).length], [1, 1]);
  }
});

test('안 갔다고 하신 답장이 뒤늦게 보낸메일함에서 보이면, 다시 누르신 것은 나가지 않고 손님이 받은 견적이 장부에 되살아난다', async t => {
  const on = { content: 'drop' }, { connected, mail, clock } = pc(t, { server: { on, keepSent: false } }), app = await connected([SEOYEON]);
  await app.press(await app.of('김서연')); await app.idle();
  const [before] = await app.orders(), [gone] = mail.smtp.took, id = /^Message-ID: (<[^>]+>)/im.exec(gone.data)[1];
  delete on.content;
  await app.tell('unsent', { mark: (await app.of('김서연')).mark });
  assert.deepEqual(await app.orders(), []);
  assert.equal((await app.press(await app.of('김서연'))).ok, true);
  clock.at += MINUTE;
  mail.answer({ to: SEOYEON.from, subject: 'Re: 케이크 문의', text: '늦게 보인 답장', id, refs: ['<q1@example.com>'] });
  await app.idle();
  assert.deepEqual([mail.smtp.mails.length, app.state.says.at(-1)], [0, '앞서 보낸 답장이 이미 간 것으로 확인돼 다시 보내지 않았습니다.']);
  assert.deepEqual(await app.replies(), []);
  await until(async () => (await app.orders()).length === 1, '견적이 되살아나지 않는다');
  const [back] = await app.orders();
  assert.deepEqual([back.id, back.amount, back.step], [before.id, 45000, 'wait']);
  // 되살린 견적은 손님이 받은 그 견적이라, 그대로 하겠다는 답이 그 주문에 선다
  clock.at += MINUTE;
  mail.arrive({ ...SEOYEON, subject: 'Re: 케이크 문의', text: '네 그대로 진행해 주세요!', id: '<q1b@example.com>', refs: ['<q1@example.com>', id] });
  await app.scan();
  assert.deepEqual((await app.orders()).map(o => [o.id, o.step]), [[before.id, 'heard']]);
});
});

describe('꺼짐과 계정', { concurrency: 4 }, () => {
test('누르고 바로 앱을 끄면 끄기 전에 보낸다', async t => {
  const { connected, launch, mail, agree } = pc(t);
  await agree(); mail.arrive(SEOYEON);
  const app = launch();
  await app.morning();
  await app.press(await app.of('김서연'));
  await app.quit();
  assert.equal(mail.smtp.mails.length, 1);
  const next = launch();
  await next.morning();
  assert.deepEqual([(await next.replies()).length, (await next.orders()).map(o => o.step)], [0, ['wait']]);
});

test('붙잡고 있는 사이 앱이 갑자기 꺼지면 다음에 켤 때 보내지 않았다고 알리고 견적을 거둔다', async t => {
  const { agree, launch, mail } = pc(t);
  await agree(); mail.arrive(SEOYEON);
  const app = launch();
  await app.morning();
  await app.press(await app.of('김서연'), { text: (await app.of('김서연')).text + '\n고쳐 적은 말' });
  assert.equal((await app.orders()).length, 1);
  app.kill();
  const next = launch();
  await next.morning();
  const r = await next.of('김서연');
  assert.deepEqual([r.state, r.reason.name, /고쳐 적은 말/.test(r.text)], ['failed', 'CLOSING', true]);
  await until(async () => !(await next.orders()).length, '남은 견적을 거두지 않는다');
  assert.equal(mail.smtp.connections, 0);
  assert.equal((await next.press(r)).ok, true);
  await next.quit();
  assert.equal(mail.smtp.mails.length, 1);
});

test('로그인한 계정이 바뀌면 붙잡고 있던 답장은 나가지 않고, 다른 계정에는 아무것도 보이지 않는다', async t => {
  const { agree, launch, mail } = pc(t);
  await agree(); mail.arrive(SEOYEON);
  const app = launch();
  await app.morning();
  await app.press(await app.of('김서연'));
  app.login('member-two-456');
  const other = await app.today();
  assert.deepEqual([other.cards.filter(c => c.reply || c.id.startsWith('inbox-')).length, mail.smtp.connections, app.ops.replies.busy()], [0, 0, false]);
  assert.doesNotMatch(JSON.stringify(other), /seoyeon|김서연/);
  app.login('member-one-123');
  await app.morning();
  assert.deepEqual([(await app.of('김서연')).state, (await app.of('김서연')).reason.name], ['failed', 'CLOSING']);
});

test('같은 계정의 로그인을 다시 확인하는 동안에도 누른 답장은 끝까지 나간다. 나가지 못하면 말없이 사라지지 않는다', async t => {
  const { agree, launch, mail } = pc(t);
  await agree(); mail.arrive(SEOYEON); mail.arrive(JIWOO);
  const app = launch();
  await app.morning();
  await app.press(await app.of('김서연'));
  app.refresh();
  await app.idle();
  assert.deepEqual([mail.smtp.mails.length, app.state.says], [1, ['']]);
  // 그때 하던 일도 멈추지 않는다
  const go = app.block(), reading = app.ops.snapshot();
  await wait(20); app.refresh(); go();
  assert.equal((await reading).ok, true);
  // 회원이 잠깐 비어 보이는 틈에 나갈 차례가 오면 돌아온 뒤에 보낸다
  const { mark } = await app.of('박지우');
  assert.equal((await app.press({ mark })).ok, true);
  const back = app.renew();
  app.due(); await wait(50);
  assert.deepEqual([mail.smtp.mails.length, app.held()], [1, 1]);
  back(); await app.idle();
  assert.deepEqual([mail.smtp.mails.length, app.state.says], [2, ['', '']]);
  // 몇 번을 다시 보아도 돌아오지 않으면 보내지 않고, 돌아온 뒤에 까닭과 함께 다시 세운다
  mail.arrive(MINJUN); app.refresh(true);
  await until(async () => (await app.replies()).some(c => c.reply.to?.name === '이민준'), '새 문의가 서지 않는다');
  assert.equal((await app.press(await app.of('이민준'))).ok, true);
  const late = app.renew();
  await app.idle();
  late();
  const r = await app.of('이민준');
  assert.deepEqual([mail.smtp.mails.length, r.state, r.reason.name, app.state.says.at(-1)], [2, 'failed', 'CLOSING', r.reason.say]);
});

test('나가지 않은 견적을 거두는 사이 계정이 바뀌면 앞 계정의 일을 알리지 않고, 돌아오면 마저 거둔다', async t => {
  const { agree, launch, mail } = pc(t, { server: { on: { rcpt: '550 5.1.1 No such user' } } });
  await agree(); mail.arrive(SEOYEON);
  const app = launch();
  await app.morning();
  await app.press(await app.of('김서연'));
  const go = app.block(), reading = app.ops.snapshot(), sending = app.idle();
  await until(async () => (await app.estimate.reply('list')).data?.targets[0]?.state === 'failed', '나가지 않았다고 적지 않는다');
  app.login('member-two-456');
  go(); await reading; await sending;
  assert.deepEqual([app.state.says, app.state.cards], [[], []]);
  app.login('member-one-123');
  await app.morning();
  await until(async () => !(await app.orders()).length, '남은 견적을 거두지 않는다');
});

test('자동 확인을 켜지 않은 채 견적 비서 창을 닫아도 누른 답장은 끝까지 나가고, 그 뒤에 메일함 확인이 끝난다', async t => {
  const { connected, mail } = pc(t), app = await connected([SEOYEON]);
  await app.press(await app.of('김서연'));
  app.closeWindow();
  await app.idle();
  assert.equal(mail.smtp.mails.length, 1);
  assert.deepEqual([(await app.estimate.reply('list')).code, (await app.replies()).length], ['CLOSED', 0]);
});

test('메일함을 잇지 않은 가게도 오늘을 그대로 연다', async t => {
  const { launch } = pc(t), app = launch(), day = await app.today();
  assert.equal(day.cards.filter(c => c.reply).length, 0);
  assert.equal((await app.tell('send', { mark: 'a'.repeat(24) })).code, 'STALE');
  assert.equal((await app.tell('unsend', { token: '00000000-0000-4000-8000-000000000000' })).code, 'LATE');
});
});

test('거둔 주문을 되살리는 일은 보내기 책상만 한다. 화면에서 부르면 듣지 않는다', async t => {
  const app = pc(t).launch();
  await app.folder();
  const r = await app.fresh(d => ({ action: 'studio', payload: JSON.stringify({ cmd: 'restore', value: { order: { id: 'abcdabcdabcdabcd', version: 1, item: '딸기 케이크 1호', amount: 1 } }, shop: d.shop }) }));
  assert.deepEqual([r.ok, r.message], [false, '알 수 없는 요청입니다.']);
  assert.equal((await app.orders()).length, 0);
});

test('화면이 보낸 꼴이 다르면 듣지 않는다', () => {
  const mark = 'a'.repeat(24);
  for (const ok of [{ op: 'send', mark }, { op: 'send', mark, text: '네', first: true, quote: false }, { op: 'fill', mark, price: 1000 }, { op: 'draft', mark, text: '' }, { op: 'draft', mark, text: '글', late: true }, { op: 'open', mark }, { op: 'unsend', token: '00000000-0000-4000-8000-000000000000' }]) assert.equal(valid(ok), true, JSON.stringify(ok));
  for (const bad of [undefined, {}, { op: 'send' }, { op: 'send', mark: 'x' }, { op: 'send', mark, text: 1 }, { op: 'send', mark, text: 'ㄱ'.repeat(20000) }, { op: 'send', mark, first: 'yes' }, { op: 'unsend', token: mark }, { op: 'draft', mark }, { op: 'draft', mark, text: '글', late: 1 }, { op: 'work', mark }]) assert.equal(valid(bad), false, JSON.stringify(bad));
  for (const ok of [{ op: 'send', mark, quote: true }, { op: 'send', mark, text: '글', price: 35000 }, { op: 'draft', mark, text: '글', price: 0 }, { op: 'draft', mark, text: '', price: 35000 }]) assert.equal(valid(ok), true, JSON.stringify(ok));
  for (const bad of [{ op: 'send', mark, price: 0 }, { op: 'send', mark, price: '35000' }, { op: 'send', mark, quote: 1 }, { op: 'draft', mark, text: '글', price: -1 }, { op: 'draft', mark, text: '글', price: '0' }]) assert.equal(valid(bad), false, JSON.stringify(bad));
});

/* Gmail과 Outlook은 본체의 공식 발송이 보낸다. 장부에 넘기기 바로 앞과 끝을 적는 차례만 본다. 답장 장부는 정해진 답만 한다(on으로 바꾼다).
   ask를 주면 그렇게 물으신 문의다. ledger는 가게 장부에 적는 일을 대신한다 */
describe('공식 발송과 장부', () => {
  const T = '00000000-0000-4000-8000-00000000000a', target = { id: 'k', threadId: 'gmail:1', evidenceId: 'e', provider: 'gmail', from: 'Shop@example.com', first: false, to: { address: 'guest@example.com', name: '손님' }, asks: true, said: ['주차 되나요?'], whole: true, files: false, after: null, state: '', code: '', at: 0, text: '', twins: [], answeredAt: 0 };
  const inbox = [{ t: { id: 'gmail:1', evidenceId: 'e', subject: '문의', lastAt: 1 }, ref: 'M1', closed: 0, paused: false }];
  const never = async () => assert.fail('보내지 않는다'), CAKE = '12월 26일 오후 3시에 딸기 케이크 1호 하나 가능할까요?';
  function desk({ send = never, addresses = ['gmail shop@example.com'], on = {}, work = async () => {}, orders = [], spare = [], back = [], ask = '', ledger = never }) {
    const log = [], says = [], store = { orders, rules: [], daily: {} }, away = (list, id) => { const i = list.findIndex(x => (x.id || x) === id); if (i >= 0) list.splice(i, 1); };
    const api = createReplyDesk({ hold: 1, again: [1], changed: say => says.push(say), work, official: { addresses: async () => (on.addresses ? on.addresses() : addresses), send: async input => { log.push('send'); return send(input); } },
      mail: async (op, input) => {
        log.push(op + (input?.state ? ' ' + input.state : '') + (op === 'quote' ? (input.order ? ' 맡김' : input.kept ? ' 되살림' : ' 거둠') : ''));
        if (on[op]) return on[op](input);
        if (op === 'quote' && !input.order) away(input.kept ? back : spare, input.id);
        if (op === 'list') return { ok: true, data: { targets: [ask ? { ...target, said: [ask] } : target], spare: [...spare], back: [...back] } };
        if (op === 'queue') return { ok: true, token: T, provider: 'gmail', quoteId: 'a'.repeat(16) };
        if (op === 'letter') return { ok: true, letter: { boxId: 'b', from: 'Shop@example.com', to: 'guest@example.com', subject: 'Re: 문의', messageId: '<m@example.com>', inReplyTo: '<q@example.com>', references: [] } };
        return op === 'finish' ? { ok: true, state: input.state || 'failed', code: input.code || '' } : { ok: true };
      } });
    async function look() {
      const letters = await api.read(), ctx = { today: '2026-12-24', nowHHmm: '09:00', tables: {}, state: {}, canon: { brandName: '몽글 상점', ...(ask ? { industry: '케이크 공방', products: '딸기 케이크', pricing: '딸기 케이크 1호 45,000원', hours: '영업시간: 10:00~19:00\n최소 준비시간: 24시간' } : {}) }, facts: new Map([['주차', { field: '주차', value: '두 대까지' }]]), inbox };
      const cards = [], seen = api.attach({ ctx, store, cards, letters, held: {}, now: NINE });
      return { ctx, seen, reply: cards[0].reply };
    }
    async function press() {
      const { ctx, seen, reply } = await look();
      log.length = 0;
      const out = await api.act({ op: 'send', mark: reply.mark }, { current: { ctx, letters: seen }, held: {}, fresh: async () => ({}), store: () => store, ledger }).catch(e => ({ code: e.code }));
      for (let i = 0; i < 200 && api.busy(); i++) await wait(2);
      return { reply, out };
    }
    return { api, press, look, log, says, store };
  }
  /* 뒤에서 가게 장부를 고치는 일을 받는다. 한 일을 did에 적는다 */
  const shop = (orders, did, fail = () => false) => async (held, run) => run({ store: () => ({ orders, daily: { records: {} } }), ledger: async ({ cmd, value }) => {
    did.push(cmd);
    if (fail(cmd)) throw Error('장부에 적지 못했다');
    if (cmd === 'restore') orders.push(value.order); else orders.splice(orders.findIndex(o => o.id === value.id), 1);
  } });
  test('보내기를 허락한 주소면 넘기기 바로 앞에 장부에 적고 끝을 적는다', async () => {
    let got;
    const d = desk({ send: async input => { got = input; await input.beforeDispatch(); return { ok: true }; } }), { reply } = await d.press();
    assert.equal(reply.can, 'send');
    assert.deepEqual(d.log, ['queue', 'check', 'letter', 'send', 'begin', 'finish sent']);
    assert.deepEqual([got.provider, got.fromAddress, got.to, got.letter.fromName, got.letter.inReplyTo, d.says], ['gmail', 'Shop@example.com', 'guest@example.com', '몽글 상점', '<q@example.com>', ['']]);
  });
  test('답이 끊기면 모르는 것으로, 거절하면 나가지 않은 것으로, 넘기기 전에 끊기면 다시 해 본다', async () => {
    const unsure = desk({ send: async input => { await input.beforeDispatch(); return { ok: false, code: 'MAIL_SEND_UNCERTAIN', dispatched: true }; } });
    await unsure.press();
    assert.equal(unsure.log.at(-1), 'finish unknown'); assert.match(unsure.says[0], /확실하지 않습니다/);
    const refused = desk({ send: async input => { await input.beforeDispatch(); return { ok: false, code: 'MAIL_REJECTED', dispatched: true, refused: true }; } });
    await refused.press();
    assert.equal(refused.log.at(-1), 'finish failed'); assert.match(refused.says[0], /Gmail에서 받아 주지 않아/);
    const stopped = desk({ on: { begin: () => ({ ok: false, code: 'CHANGED' }) }, send: async input => { try { await input.beforeDispatch(); } catch { return { ok: false, code: 'MAIL_RECORD' }; } return { ok: true }; } });
    await stopped.press();
    assert.match(stopped.says[0], /손님이 새 글을 보내/);
    let tries = 0;
    const off = desk({ send: async input => { if (!tries++) return { ok: false, code: 'MAIL_NETWORK' }; await input.beforeDispatch(); return { ok: true }; } });
    await off.press();
    assert.deepEqual([tries, off.log.at(-1)], [2, 'finish sent']);
  });
  test('끝을 적지 못하면 다음에 읽을 때 적기만 다시 하고, 다시 보내지 않는다', async () => {
    let down = true;
    const d = desk({ on: { finish: input => (down ? { ok: false, code: 'TEMPORARY' } : { ok: true, state: input.state, code: '' }) }, send: async input => { await input.beforeDispatch(); return { ok: true }; } });
    await d.press();
    assert.deepEqual([d.log.at(-1), d.says], ['finish sent', ['']]);
    down = false; d.log.length = 0;
    await d.api.read(); await d.api.read();
    assert.deepEqual(d.log, ['finish sent', 'list', 'list']);
  });
  test('보내다가 견적 비서가 멈추면 어디까지 갔는지 장부가 정한 대로 알린다', async () => {
    for (const [state, say] of [['unknown', /확실하지 않습니다/], ['failed', /앱이 꺼졌거나/]]) {
      const d = desk({ on: { letter: () => ({ ok: false, code: 'CLOSED' }), finish: () => ({ ok: true, state, code: 'CLOSED' }) }, send: async () => assert.fail('보내지 않는다') });
      await d.press();
      assert.equal(d.log.at(-1), 'finish'); assert.match(d.says[0], say);
    }
    // 장부에도 닿지 않으면 넘긴 뒤일 수 있으므로 모르는 것으로 둔다
    const lost = desk({ on: { letter: () => ({ ok: false, code: 'CLOSED' }), finish: () => ({ ok: false, code: 'CLOSED' }) }, send: async () => assert.fail('보내지 않는다') });
    await lost.press();
    assert.match(lost.says[0], /확실하지 않습니다/);
  });
  test('나가지 않은 답장의 견적은 답장 장부에 맡긴 뒤 거둘 때까지 다시 해 보고, 거둔 뒤에만 새로 읽으라고 알린다', async () => {
    const id = 'b'.repeat(16), orders = [{ id, version: 1, item: '케이크', amount: 1000, confirmed: false }], did = [];
    let down = true, away = true;
    const d = desk({ orders, spare: [id], on: { get quote() { return away ? () => ({ ok: false, code: 'TEMPORARY' }) : undefined; } }, work: shop(orders, did, () => down) });
    const look = async () => { d.log.length = 0; await d.look(); await wait(20); return d.log.filter(x => x.startsWith('quote')); };
    // 맡기지 못했으면 가게 장부에 손대지 않는다. 나중에 나간 것으로 드러나면 되살릴 수 없다
    assert.deepEqual([await look(), did, orders.length, d.says], [['quote 맡김'], [], 1, []]);
    away = false;
    assert.deepEqual([await look(), did, orders.length, d.says], [['quote 맡김'], ['remove'], 1, []]);
    down = false;
    assert.deepEqual([await look(), did, orders.length, d.says], [['quote 맡김', 'quote 거둠'], ['remove', 'remove'], 0, ['']]);
    assert.deepEqual([await look(), did.length], [[], 2]);
  });
  test('거둔 견적의 답장이 나간 것으로 드러나면 맡겨 둔 주문을 그대로 되살린다. 이미 확정하신 주문은 거두지 않는다', async () => {
    const id = 'c'.repeat(16), order = { id, version: 3, item: '케이크', amount: 45000, confirmed: false }, record = { version: 3, sentAt: 7 }, orders = [], did = [], got = [];
    let down = true;
    const run = shop(orders, did, () => down), d = desk({ orders, back: [{ id, order, record }], work: (held, act) => run(held, api => act({ ...api, ledger: x => { got.push(x.value); return api.ledger(x); } })) });
    await d.look(); await wait(20);
    assert.deepEqual([did, orders, d.log.includes('quote 되살림'), d.says], [['restore'], [], false, []]);
    down = false; d.log.length = 0;
    await d.look(); await wait(20);
    assert.deepEqual([did.length, orders, got.at(-1), d.log.includes('quote 되살림'), d.says], [2, [order], { order, record }, true, ['']]);
    await d.look(); await wait(20);
    assert.equal(did.length, 2);
    const sure = [{ id, version: 1, item: '케이크', amount: 1000, confirmed: true }], kept = desk({ orders: sure, spare: [id], work: shop(sure, did) });
    await kept.look(); await wait(20);
    assert.deepEqual([sure.length, did.length, kept.log.filter(x => x.startsWith('quote')), kept.says], [1, 2, ['quote 거둠'], []]);
  });
  test('견적을 가게 장부에 적지 못하면 누르지 않은 것으로 하고, 그때 답장 장부에 적지 못했으면 다음에 읽을 때 다시 적는다', async () => {
    let down = true;
    const d = desk({ ask: CAKE, on: { cancel: () => (down ? { ok: false, code: 'TEMPORARY' } : { ok: true }) }, ledger: async () => { throw Object.assign(Error('적지 못했다'), { code: 'STORAGE' }); } }), { reply, out } = await d.press();
    assert.deepEqual([reply.kind, reply.quote.amount, out.code, d.api.busy(), d.log], ['quote', 45000, 'STORAGE', false, ['queue', 'cancel', 'quote 거둠']]);
    down = false; d.log.length = 0;
    await d.api.read(); await d.api.read();
    assert.deepEqual(d.log, ['cancel', 'list', 'list']);
  });
  test('누른 것을 적는 사이 로그인한 계정이 바뀌면 붙잡지 않고 접수를 거둔다. 앞 계정의 일을 기억하거나 알리지 않는다', async () => {
    for (const at of ['접수', '견적']) {
      const queued = { ok: true, token: T, provider: 'gmail', quoteId: at === '견적' ? 'a'.repeat(16) : '' }, d = desk({ ...(at === '견적' ? { ask: CAKE } : {}),
        on: { queue: () => { if (at === '접수') d.api.drop(); return queued; }, cancel: () => ({ ok: false, code: 'CLOSED' }) }, ledger: async () => { d.api.drop(); return { link: 'https://synk.im/x' }; } });
      const { out } = await d.press();
      assert.deepEqual([out.code, d.log, d.api.busy(), d.says], ['AUTH_CHANGED', ['queue', 'cancel'], false, []], at);
      d.log.length = 0;
      await d.api.read();
      assert.deepEqual(d.log, ['list'], at);
    }
  });
  test('보내기를 허락한 주소를 읽지 못해도 답장은 그대로 보이고, 복사해 보내실 수 있다', async () => {
    const { reply } = await desk({ on: { addresses: () => { throw Error('읽지 못했다'); } } }).look();
    assert.deepEqual([reply.state, reply.can, /두 대까지/.test(reply.text)], ['ready', 'copy', true]);
  });
  test('보내기를 허락하지 않은 주소면 글만 주고 보내지 않는다', async () => {
    const d = desk({ addresses: [], send: async () => assert.fail('보내지 않는다') }), { reply, out } = await d.press();
    assert.deepEqual([reply.can, out.code, d.log], ['copy', 'CLOSED', []]);
  });
});
