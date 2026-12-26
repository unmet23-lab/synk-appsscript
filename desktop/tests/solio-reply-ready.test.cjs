'use strict';
// 손님 메일마다 미리 써 두는 답장(solio-reply-ready.cjs). 메일함도 화면도 없이, 가게 자료와 손님 글만 주고 어떤 글이 지어지는지 본다.
// 여기 나오는 가게와 손님은 모두 지어낸 것이다.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { prepare, cardOf } = require('../src/solio-reply-ready.cjs');
const { cakeNote, projectOrder } = require('../src/solio-cake-inquiry.cjs');
const { chatReply } = require('../src/solio-reply-chat.cjs');
const { subjects } = require('../src/solio-ops-shop-faq.cjs');

const load = name => import(pathToFileURL(path.join(__dirname, '../renderer', name)).href);
const words = Promise.all([load('solio-work-model.mjs'), load('solio-ask-read.mjs')]).then(list => Object.assign({}, ...list));
const HOURS = '영업시간: 10:00~19:00\n휴무일: 일요일\n최소 준비시간: 24시간';
const SHOPS = {
  cake: { brandName: '몽글 케이크', industry: '케이크 공방', products: '딸기 케이크, 초코 케이크', pricing: '딸기 케이크 1호 45,000원; 딸기 케이크 2호 55,000원; 초코 케이크 1호 42,000원; 레터링 추가금 3,000원', hours: HOURS },
  cookie: { brandName: '서연 쿠키', industry: '답례품 공방', products: '답례 쿠키 세트, 휘낭시에', pricing: '답례 쿠키 세트 12,000원; 휘낭시에 3,500원; 토퍼 추가금 5,000원', hours: HOURS },
  studio: { brandName: '빛담 사진관', industry: '사진관', products: '가족사진, 증명사진', pricing: '가족사진 250,000원; 증명사진 30,000원', hours: HOURS },
  design: { industry: '디자인', products: '', pricing: '' },
  logo: { industry: '디자인', products: '로고 디자인, 명함 디자인', pricing: '로고 디자인 300,000원; 명함 디자인 80,000원' },
  flower: { brandName: '하루꽃', industry: '꽃집', products: '장미 꽃다발, 생화 바구니', pricing: '장미 꽃다발 35,000원; 생화 바구니 60,000원', hours: HOURS },
  tteok: { brandName: '고운 떡방', industry: '떡집', products: '백설기, 꿀떡', pricing: '백설기 한 되 25,000원; 꿀떡 1kg 18,000원', hours: HOURS },
  rice: { brandName: '고운 떡방', industry: '떡집', products: '백설기', pricing: '백설기 1kg 25,000원', hours: HOURS },
  bake: { brandName: '아침 빵집', industry: '베이커리', products: '쿠키, 마카롱, 휘낭시에', pricing: '쿠키 1,000원; 마카롱 2,000원; 휘낭시에 3,000원', hours: HOURS },
  plain: { brandName: '몽글 케이크', industry: '케이크 공방', products: '딸기 케이크, 초코 케이크', pricing: '딸기 케이크 30,000원; 초코 케이크 35,000원; 토퍼 추가금 3,000원', hours: HOURS },
  set: { brandName: '세트집', industry: '답례품 공방', products: 'A-세트, B-세트', pricing: 'A-세트 20,000원; B-세트 30,000원', hours: HOURS },
  nail: { brandName: '유주 네일', industry: '네일샵', products: '젤네일, 손 케어', pricing: '젤네일 50,000원; 손 케어 20,000원', hours: HOURS },
  mix: { brandName: '몽글 케이크', industry: '케이크 공방', products: '딸기 케이크, 초코 쿠키, 마카롱', pricing: '딸기 케이크 1호 35,000원; 초코 쿠키 3,500원; 마카롱 6개 15,000원; 레터링 추가금 3,000원; 토퍼 추가금 2,000원', hours: HOURS },
  packs: { brandName: '아침 빵집', industry: '베이커리', products: '쿠키, 마카롱', pricing: '쿠키 10개 10,000원; 마카롱 10개 15,000원', hours: HOURS },
  cafe: { brandName: '아침 카페', industry: '카페', products: '아메리카노, 카페라떼', pricing: '아메리카노 4,500원; 카페라떼 5,000원', hours: HOURS },
  trans: { industry: '번역', products: '영문 번역', pricing: '영문 번역 50,000원' },
  basket: { brandName: '하루꽃', industry: '꽃집', products: '꽃바구니', pricing: '꽃바구니 소 50,000원; 꽃바구니 중 70,000원; 꽃바구니 대 100,000원', hours: HOURS },
  soup: { brandName: '맑은 식당', industry: '식당', products: '갈비탕, 갈비탕 특', pricing: '갈비탕 12,000원; 갈비탕 특 15,000원', hours: HOURS },
  tutor: { brandName: '바른 과외', industry: '과외', products: '과외', pricing: '과외 초 200,000원; 과외 중 300,000원; 과외 고 400,000원', hours: HOURS },
  weekend: { brandName: '빛담 사진관', industry: '사진관', products: '가족사진', pricing: '가족사진 250,000원\n주말 추가금 50,000원\n야간 추가금 30,000원', hours: HOURS },
};
const FACTS = [['주차', '건물 뒤 주차장에 두 대까지 무료'], ['환불', '사흘 전까지 모두 돌려 드립니다']];
const day = (hour, date = '2026-12-23') => Date.parse(date + 'T' + hour + ':00');

/* 손님 글 한 통. shop은 가게, said는 글(답하기 전에 나눠 보내셨으면 여럿), o는 답장 장부가 낸 값(asks, after, state …)과 대화의 값(t) */
function one(shop, said, o = {}, n = 1) {
  const text = [].concat(said).at(-1), canon = SHOPS[shop], threadId = 'naver:box:' + n, evidenceId = 'e' + n, cake = shop === 'cake' ? cakeNote(text, o.subject || '문의') : null;
  let t = { id: threadId, evidenceId, boxId: 'box', subject: o.subject || '문의', status: 'reply', reading: { complete: true }, evidence: text, lastAt: day('22:10'), kind: 'general', replyDraft: '', ...(cake ? { cakeOrder: cake } : {}), ...o.t };
  t = projectOrder(t, shop === 'cake', canon);
  if (cake && !t.orderFields) t.orderFields = cake.fields;
  return { item: { t, ref: 'M' + n, cardId: cardOf(threadId), closed: 0, paused: false, ...o.item },
    target: { id: 'k' + n, threadId, evidenceId, provider: 'naver', from: 'shop@example.com', first: false, to: { address: 'guest@example.com', name: '김서연' }, asks: true, said: [].concat(said), whole: true, files: false,
      after: null, state: '', code: '', at: 0, text: '', twins: [], answeredAt: 0, ...o.target } };
}
async function run(shop, list, { ctx = {}, orders = [] } = {}) {
  return prepare({ ctx: { today: '2026-12-24', nowHHmm: '09:00', tables: {}, state: {}, canon: SHOPS[shop], facts: new Map(FACTS.map(([field, value]) => [field, { field, value }])), inbox: list.map(x => x.item), ...ctx },
    store: { orders, rules: [], daily: {} }, list: { targets: list.map(x => x.target), spare: [] }, words: await words, now: day('09:00', '2026-12-24') });
}
async function reply(shop, text, o = {}, more) {
  const out = await run(shop, [one(shop, text, o)], more);
  return out.replies.get(cardOf('naver:box:1')) || null;
}
const lines = r => r.text.split('\n');
const after = (asked, ...quotes) => ({ at: day('20:00'), asked, quotes });
const QUOTE = { id: 'abcdabcdabcdabcd', version: 1, item: '딸기 케이크 1호', count: 1, amount: 45000, date: '2026-12-26', time: '15:00', confirmed: false, expires: day('15:00', '2026-12-25') };

test('품목과 날, 시각이 다 있으면 금액까지 적은 견적을 써 둔다. 견적에 쓸 값은 본체 몫에만 담는다', async () => {
  const r = await reply('cake', '안녕하세요. 이번 주 토요일 오후 3시에 딸기 케이크 1호 하나 찾으러 가고 싶은데 가능할까요?');
  assert.equal(r.kind, 'quote');
  assert.deepEqual(lines(r), ['안녕하세요, 몽글 케이크입니다. 문의 주셔서 감사합니다.', '12월 26일 토요일 오후 3시에 딸기 케이크 1호 가능합니다. 금액은 45,000원입니다.', '케이크에 넣을 문구가 있으면 함께 적어 주세요.']);
  assert.deepEqual([r.quote, r.item], [{ label: '딸기 케이크 1호, 12월 26일 토요일 오후 3시', amount: 45000 }, '딸기 케이크 1호']);
  assert.deepEqual([r.send.order.item, r.send.order.count, r.send.order.price, r.send.order.date, r.send.order.time], ['딸기 케이크 1호', 1, 45000, '2026-12-26', '15:00']);
  assert.deepEqual(r.send.checks, ['45,000원', '12월 26일 토요일 오후 3시']);
  assert.equal(r.send.more, false);
  // 「이번 주 토요일」은 앱이 셈한 날이라 보내기 전에 볼 것으로 알린다
  assert.deepEqual(r.why, ['받는 때를 12월 26일 토요일 오후 3시로 읽었습니다.']);
  assert.deepEqual(r.open, []);
});

test('레터링에 더 받는 값과 문구를 견적에 함께 적는다', async () => {
  const r = await reply('cake', '딸기 케이크 1호 1개 12월 26일 오후 3시 픽업 가능한가요? 문구는 생일 축하해로 부탁드려요.');
  assert.equal(r.quote.amount, 48000);
  assert.match(r.text, /레터링 3,000원\n「생일 축하해」 문구도 함께 넣어 드리겠습니다\./);
  assert.deepEqual([r.open, r.send.order.terms], [[], '레터링 문구 「생일 축하해」']);
  // 문구에 든 수는 수량이나 크기로 읽지 않는다. 손님께는 문구를 그대로 적고, 견적의 조건에는 숫자를 옮기지 않는다
  const age = await reply('cake', '딸기 케이크 1호 하나 12월 26일 오후 3시 픽업이요. 문구는 「서른 살 2호 축하해」로 넣어 주세요.');
  assert.deepEqual([age.quote.amount, age.send.order.item, age.send.order.count, /\d/.test(age.send.order.terms), age.open], [48000, '딸기 케이크 1호', 1, false, []]);
  assert.match(age.text, /「서른 살 2호 축하해」 문구도 함께/);
  // 무엇을 적을지 아직 말하지 않으셨으면 더 받는 값을 알려 드리고 여쭙는다
  const wish = await reply('cake', '딸기 케이크 1호 하나 12월 26일 오후 3시 픽업이요. 문구도 넣어 주세요.');
  assert.deepEqual([wish.quote.amount, lines(wish).at(-1), wish.open], [45000, '레터링은 3,000원이 더해집니다. 넣으실 문구를 알려 주세요.', []]);
});

test('쉬는 날이면 되는 시각을 골라 여쭙고, 답이 오면 앞의 말과 합쳐 견적을 쓴다', async () => {
  const first = '일요일 오후 3시에 딸기 케이크 1호 하나 가능할까요?', r = await reply('cake', first);
  assert.equal(r.kind, 'offer');
  // 월요일 문 여는 때가 아니라 바라신 시각과 같은 때를, 앞뒤의 가까운 날에서 고른다
  assert.equal(lines(r)[1], '말씀하신 12월 27일 일요일은 쉬는 날입니다. 12월 26일 토요일 오후 3시 또는 12월 28일 월요일 오후 3시 가운데 편한 시간이 있으실까요?');
  assert.equal(r.why[0], '12월 27일 일요일은 쉬는 날이라 다른 때를 여쭙니다.');
  assert.equal(r.send.more, true);
  assert.equal(r.send.order, null);
  const next = await reply('cake', '월요일 오전 11시로 부탁드려요', { target: { asks: false, after: after([first]) } });
  assert.equal(next.kind, 'quote');
  assert.equal(lines(next)[0], '안녕하세요, 몽글 케이크입니다. 답장 주셔서 감사합니다.');
  assert.match(next.text, /12월 28일 월요일 오전 11시에 딸기 케이크 1호 가능합니다/);
});

test('답하기 전에 글을 나눠 보내셨으면 모두 함께 읽는다. 바꾸신 때는 한 번 더 보시게 하고, 더하거나 바꾸신 상품과 수량은 정하지 않는다', async () => {
  const first = '12월 26일 오후 3시에 딸기 케이크 1호 하나 가능할까요?';
  const moved = await reply('cake', [first, '아, 12월 29일 오전 11시로 부탁드려요. 가능할까요?']);
  assert.equal(moved.kind, 'quote');
  assert.match(moved.text, /12월 29일 화요일 오전 11시에 딸기 케이크 1호 가능합니다/);
  assert.deepEqual([moved.why, moved.said], [['받는 때를 12월 29일 화요일 오전 11시로 읽었습니다.'], first + '\n\n아, 12월 29일 오전 11시로 부탁드려요. 가능할까요?']);
  // 뒤에 덧붙인 말만 묻는 말이 아니어도 앞 글의 견적은 그대로 서고, 덧붙인 말은 놓치지 않는다
  const more = await reply('cake', [first, '견과류는 빼 주세요.']);
  assert.deepEqual([more.kind, more.quote.amount, more.open], ['quote', 45000, ['견과류는 빼 주세요.']]);
  for (const [text, why] of [['초코 케이크 1호도 하나 부탁드려요.', /여러 상품/], ['아 두 개로 할게요.', /수량을 바꾸거나/], ['하나 더 할게요.', /더하신 것 같아/], ['그냥 취소할게요.', /취소/]]) {
    const r = await reply('cake', [first, text]);
    assert.deepEqual([r.kind, r.text, r.quote], ['write', '', null], text);
    assert.match(r.why[0], why);
  }
  // 앞 글이 바뀌면 답장의 번호도 바뀐다
  assert.notEqual(more.mark, (await reply('cake', '견과류는 빼 주세요.')).mark);
});

test('같은 손님이 다른 메일로도 물으셨으면 두 답장이 어긋나지 않게 알린다', async () => {
  const out = await run('cake', [one('cake', '딸기 케이크 1호 하나 26일 오후 3시 가능할까요?'), one('cake', '주차 되나요?', {}, 2), one('cake', '주차 되나요?', { target: { to: { address: 'other@example.com', name: '이민준' } } }, 3)]);
  assert.deepEqual([1, 2, 3].map(n => out.replies.get(cardOf('naver:box:' + n)).why.some(w => /같은 손님/.test(w))), [true, true, false]);
});

test('빠진 것이 있으면 값을 알려 드리며 그것만 여쭙는다. 한 번 여쭌 것을 또 여쭙지 않는다', async () => {
  const asked = '답례 쿠키 세트 30개 가격이 어떻게 되나요?', r = await reply('cookie', asked);
  assert.equal(r.kind, 'ask');
  assert.deepEqual(lines(r).slice(1), ['답례 쿠키 세트 30개는 모두 360,000원입니다.', '원하시는 날짜와 시각을 알려 주시면 가능한지 바로 확인해 드리겠습니다.']);
  assert.equal(r.send.more, true);
  const whole = await reply('cookie', '1월 5일 오전 11시요!', { target: { asks: false, after: after([asked]) } });
  assert.deepEqual([whole.kind, whole.quote.amount], ['quote', 360000]);
  const half = await reply('cookie', '1월 5일이요', { target: { asks: false, after: after([asked]) } });
  assert.deepEqual([half.kind, half.text], ['write', '']);
  assert.match(half.why[0], /시각을 읽지 못했습니다/);
  const none = await reply('cookie', '네 감사합니다 생각해 보고 연락드릴게요', { target: { asks: false, after: after([asked]) } });
  assert.deepEqual([none.kind, none.text], ['write', '']);
});

test('상품을 하나로 정하지 못하면 가격표에 있는 값들을 알려 드린다', async () => {
  const r = await reply('cake', '딸기 케이크 얼마예요?');
  assert.equal(r.kind, 'price');
  assert.deepEqual(lines(r).slice(1, 4), ['딸기 케이크 1호 45,000원', '딸기 케이크 2호 55,000원', '원하시는 상품, 날짜, 시각을 알려 주시면 가능한지 바로 확인해 드리겠습니다.']);
  assert.doesNotMatch(r.text, /초코/);
  // 가격표에 없는 상품을 찾으시면 없다고 답하고 있는 것을 알려 드린다. 하시는 상품이면 값만 적으시면 견적이 된다
  const other = await reply('cake', '웨딩 3단 케이크도 하시나요? 얼마예요?');
  assert.deepEqual([other.kind, other.need, other.item, other.open], ['price', 'price', '웨딩 3단 케이크', []]);
  assert.match(other.text, /말씀하신 웨딩 3단 케이크는 지금 가격표에 없습니다\./);
  assert.match(other.why[0], /하시는 상품이면 값을 적어/);
  // 크기를 함께 말씀하셨으면 그 크기의 값만 알려 드린다
  const size = await reply('cake', '생크림 케이크 1호 가격이 어떻게 되나요?');
  assert.deepEqual(lines(size).slice(2, 4), ['딸기 케이크 1호 45,000원', '초코 케이크 1호 42,000원']);
});

test('가게 정보에 있는 물음에는 그 말로 답하고, 없는 물음은 사장님께 보인다', async () => {
  const r = await reply('cookie', '주차 되나요? 와이파이도 되나요?');
  assert.equal(r.kind, 'fact');
  assert.match(r.text, /주차: 건물 뒤 주차장에 두 대까지 무료/);
  assert.deepEqual(r.open, ['와이파이도 되나요?']);
  // 견적을 쓰면서 함께 물은 것도 답한다
  const both = await reply('cake', '딸기 케이크 1호 하나 12월 26일 오후 3시에 찾으러 갈게요. 주차 되나요?');
  assert.equal(both.kind, 'quote');
  assert.match(both.text, /주차: 건물 뒤/);
  assert.deepEqual(both.open, []);
});

test('견적으로 다 답하지 못한 부탁은 놓치지 않고 보인다', async () => {
  for (const [text, left] of [
    ['딸기 케이크 1호 하나 26일 3시에 되나요? 견과류 알레르기가 있는데 빼 주실 수 있나요?', /견과류/],
    ['딸기 케이크 1호 하나 26일 오후 3시 가능할까요? 할인도 되나요?', /할인/],
    ['딸기 케이크 1호 하나 26일 오후 3시 가능할까요? 다른 색으로도 되나요?', /다른 색/],
  ]) {
    const r = await reply('cake', text);
    assert.equal(r.kind, 'quote', text);
    assert.ok(r.open.some(l => left.test(l)), text);
  }
});

test('취소와 환불, 불편, 보낸 돈, 앞선 주문, 거절은 미리 쓰지 않고 까닭을 적는다', async () => {
  for (const [text, why, o] of [
    ['지난번에 주문한 쿠키가 부서져서 왔어요. 환불해 주세요.', /취소나 환불/],
    ['받은 쿠키가 다 부서졌어요. 어떻게 하나요?', /불편/],
    ['방금 입금했습니다. 확인 부탁드려요.', /돈을 보냈다는/],
    ['어제 주문한 거 수량을 40개로 바꿀 수 있을까요?', /앞서 한 주문/],
    ['첨부한 시안처럼 답례 쿠키 세트 30개 가능할까요?', /첨부 파일/, { target: { files: true } }],
    ['상한 휘낭시에가 있었어요. 확인 부탁드려요.', /불편/],
    ['26일 예약한 김서연인데요 시간을 4시로 바꿀 수 있을까요?', /앞서 한 주문 이야기/],
    ['주문 수량을 30개로 바꿔 주세요.', /앞서 한 약속을 바꾸려는/],
    ['마케팅 대행 제안드립니다. 미팅 가능하실까요?', /영업이나 제휴를 권하는/],
    ['Hi, can I order twenty financiers for Saturday?', /한글이 아닌 글/],
  ]) {
    const r = await reply('cookie', text, o);
    assert.deepEqual([r.kind, r.text, r.quote], ['write', '', null], text);
    assert.match(r.why[0], why, text);
  }
  // 「이상한」과 「하자마자」는 불편하셨다는 말이 아니다
  for (const text of ['이상한 질문일 수 있는데 답례 쿠키 세트 30개 얼마예요?', '결정하자마자 여쭤요. 답례 쿠키 세트 30개 얼마예요?']) assert.equal((await reply('cookie', text)).kind, 'ask', text);
  // 규정을 묻는 글은 취소해 달라는 말이 아니다
  const policy = await reply('cookie', '환불 규정이 어떻게 되나요?');
  assert.equal(policy.kind, 'fact');
  assert.match(policy.text, /취소와 환불: 사흘 전까지/);
});

test('글이 길어 다 읽지 못했거나 같은 건번호의 거래를 따로 적어 두었으면 미리 쓰지 않는다', async () => {
  const ask = '답례 쿠키 세트 30개 1월 5일 오전 11시에 받을 수 있을까요?';
  assert.match((await reply('cookie', ask, { target: { whole: false } })).why[0], /원래 메일에서/);
  assert.match((await reply('cookie', ask, {}, { ctx: { tables: { 견적: [{ 건번호: 'M1' }] } } })).why[0], /같은 건번호/);
  assert.match((await reply('cookie', ask, {}, { ctx: { clashes: new Set(['M1']) } })).why[0], /같은 건번호/);
  assert.equal((await reply('cookie', ask)).kind, 'quote');
});

test('가격표에 없는 상품은 값 하나만 적어 주시면 견적이 된다', async () => {
  const text = '수제 잼 세트 10개 1월 5일 오후 2시에 받을 수 있을까요?', r = await reply('cookie', text);
  assert.deepEqual([r.kind, r.need, r.item], ['write', 'price', '수제 잼 세트']);
  const made = await reply('cookie', text, { target: { mine: { text: '', price: 15000, late: false } } });
  assert.deepEqual([made.kind, made.quote.amount, made.need, made.edited], ['quote', 150000, '', false]);
  assert.notEqual(made.mark, r.mark);
});

test('추가금이 붙는 것은 넣어 달라고 하시면 견적에 더하고, 되는지만 물으시면 값을 알려 드린다', async () => {
  const add = await reply('cookie', '휘낭시에 20개에 토퍼도 하나 추가해서 26일 오후 3시에 받고 싶어요');
  assert.deepEqual([add.kind, add.quote.amount, add.send.order.extras, add.open], ['quote', 75000, [{ item: '토퍼', count: 1, price: 5000, fee: true }], []]);
  const asks = await reply('cookie', '휘낭시에 20개 26일 오후 3시에 받고 싶어요. 토퍼도 되나요?');
  assert.deepEqual([asks.quote.amount, lines(asks).at(-1), asks.open], [70000, '토퍼는 5,000원이 더해집니다. 함께 원하시면 알려 주세요.', []]);
});

test('여러 상품을 함께 부탁하셨고 수가 분명하면 묶음 견적을 쓴다. 줄여 말한 상품도 놓치지 않고, 고르지 못하면 비워 둔다', async () => {
  for (const [shop, text, amount, extra] of [
    ['cake', '딸기 케이크 1호랑 초코 케이크 1호 하나씩 12월 28일 오후 1시에 찾을 수 있을까요?', 87000, '초코 케이크 1호'],
    ['cake', '딸기 케이크 1호 하나랑 초코도 하나 12월 26일 오후 3시에 찾을 수 있을까요?', 87000, '초코 케이크 1호'],
    ['cake', '딸기 케이크 1호 하나, 2호 하나 12월 26일 오후 3시에 될까요?', 100000, '딸기 케이크 2호'],
    ['flower', '장미 꽃다발 하나랑 바구니도 두 개 12월 26일 오후 2시에 될까요?', 155000, '생화 바구니'],
  ]) {
    const r = await reply(shop, text);
    assert.deepEqual([r.kind, r.quote?.amount, r.send.order?.extras.map(x => x.item)], ['quote', amount, [extra]], text);
  }
  assert.match((await reply('cake', '딸기 케이크 1호 하나랑 초코도 하나 12월 26일 오후 3시에 될까요?')).why.join(), /함께 찾으시는 상품을 「초코 케이크 1호」로 읽었습니다/);
  // 묻는 말이 없어도 카드는 선다
  const quiet = await run('cake', [one('cake', '딸기 케이크 1호 하나랑 초코 케이크 1호 하나 12월 26일 오후 3시에 찾을게요', { target: { asks: false } })]);
  assert.equal(quiet.replies.size, 1);
  for (const text of ['딸기 케이크 1호나 초코 케이크 1호 중에 하나 26일 오후 3시에 하고 싶은데 될까요?', '초코 케이크 2호랑 딸기 케이크 하나씩 26일 오후 3시 가능할까요?', '딸기 케이크 1호 두 개랑 초코 케이크 1호 26일 오후 3시 가능할까요?', '딸기 케이크 1호 하나 초코 케이크 1호 하나 26일 오후 3시요. 문구는 생일 축하해로 부탁드려요.']) {
    const r = await reply('cake', text);
    assert.deepEqual([r.kind, r.text, r.quote], ['write', '', null], text);
    assert.match(r.why[0], /여러 상품/, text);
  }
  // 값만 함께 물으신 상품은 견적에 넣지 않고 값을 알려 드린다
  const price = await reply('cake', '딸기 케이크 1호 하나 12월 26일 오후 3시요. 2호는 얼마예요?');
  assert.deepEqual([price.quote.amount, lines(price)[2], price.open], [45000, '딸기 케이크 2호는 55,000원입니다.', []]);
  // 지난번에 드신 것은 이번에 찾으시는 것이 아니다
  const past = await reply('cake', '저번에 초코 케이크 1호 먹어 봤는데 맛있어서요. 이번에는 딸기 케이크 1호 하나 26일 오후 3시에 부탁드려요.');
  assert.deepEqual([past.kind, past.quote.amount], ['quote', 45000]);
});

test('수가 물건의 수가 아닐 때는 곱하지 않는다. 읽지 못한 수로 0원이라고 적지 않는다', async () => {
  // 꽃다발 하나의 크기, 명함의 장수, 사진관의 인원, 케이크를 먹을 사람 수
  const rose = await reply('flower', '장미 꽃다발 100송이 1월 9일 오후 3시에 가능할까요?');
  assert.deepEqual([rose.kind, rose.need, rose.item], ['write', 'price', '장미 꽃다발 100송이']);
  const card = await reply('logo', '명함 디자인 200장 인쇄까지 얼마인가요?');
  assert.match(card.text, /명함 디자인은 80,000원입니다/);
  assert.equal(card.open.length, 1);
  const eat = await reply('cake', '딸기 케이크 몇 명이서 먹을 수 있어요? 5명이면 1호면 될까요? 토요일 3시쯤 찾으러 갈게요.');
  assert.deepEqual([eat.quote.amount, eat.send.order.count], [45000, 1]);
  const kid = await reply('cake', '아이 두 돌이라 딸기 케이크 2호 1월 2일 토요일 오전 11시에 될까요?');
  assert.deepEqual([kid.quote.amount, kid.send.order.count, kid.open], [55000, 1, []]);
  // 달거나 재어 파는 물건은 부르신 만큼으로 셈한다
  const rice = await reply('tteok', '백설기 두 되 1월 8일 금요일 오전 11시에 찾을 수 있을까요?');
  assert.deepEqual([rice.quote.amount, rice.send.order.item, rice.why.some(w => /「백설기 한 되」 값으로 셈했습니다/.test(w))], [50000, '백설기 두 되', true]);
  // 날을 나누어 적으셨으면 하나로 정하지 않고, 다시 여쭙지도 않는다
  const two = await reply('cake', '딸기 케이크 1호 26일 오후 3시에 하나, 30일 오후 3시에 하나 부탁드려요');
  assert.doesNotMatch(two.text, /(?<![\d,])0원|날짜|수량/);
  assert.equal(two.open.length, 1);
  assert.match(two.why.join(), /날짜와 수량을 하나로 읽지 못했습니다/);
});

test('사연은 답할 것으로 세지 않고, 못 드시는 것과 예산은 묻지 않으셨어도 보인다', async () => {
  const story = await reply('cake', '안녕하세요, 인스타그램에서 보고 연락드려요. 어머니 환갑이라 가족들이 모이는데 케이크가 정말 예뻐서 꼭 주문하고 싶었어요. 12월 26일 오후 3시에 딸기 케이크 1호 하나 찾으러 가려고 합니다.');
  assert.deepEqual([story.kind, story.open], ['quote', []]);
  const nuts = await reply('cake', '딸기 케이크 1호 하나 12월 26일 오후 3시 될까요? 아이가 땅콩 알레르기가 있습니다.');
  assert.deepEqual(nuts.open, ['아이가 땅콩 알레르기가 있습니다.']);
  const budget = await reply('flower', '12월 26일 오후 5시에 꽃다발 하나 될까요? 5만원대로요.');
  assert.deepEqual(budget.open, ['5만원대로요.']);
  // 주문서처럼 칸을 채워 보내신 글
  const form = await reply('cake', '1. 성함: 김서연\n2. 케이크: 초코 케이크 1호\n3. 픽업 일시: 12/30 오후 4시\n4. 레터링 문구: 우리 엄마 최고\n5. 요청사항: 초 2개 부탁드려요');
  assert.deepEqual([form.kind, form.quote.amount, form.send.order.date, form.send.order.time, form.open.length], ['quote', 45000, '2026-12-30', '16:00', 1]);
});

test('상품 없이 때만 물으셔도 그때가 되는지와 가격을 함께 알려 드린다', async () => {
  const open = await reply('nail', '1월 2일 토요일 오후 1시 예약 가능할까요?');
  assert.deepEqual([open.kind, lines(open).slice(1)], ['price', ['젤네일 50,000원', '손 케어 20,000원', '말씀하신 1월 2일 토요일 오후 1시는 가능합니다. 원하시는 상품을 알려 주세요.']]);
  const shut = await reply('nail', '일요일 오후 1시 예약 가능할까요?');
  assert.match(lines(shut).at(-1), /^말씀하신 12월 27일 일요일은 쉬는 날입니다\. .+ 가운데 편한 시간과 원하시는 상품을 알려 주세요\.$/);
  // 날만 말씀하셨으면 그날의 시각을, 쉬는 날이면 다른 날을 여쭙는다
  assert.equal(lines(await reply('cookie', '휘낭시에 20개 12월 28일 월요일에 되나요?'))[2], '12월 28일 월요일 몇 시가 좋으신지 알려 주시면 가능한지 바로 확인해 드리겠습니다.');
  assert.match((await reply('nail', '젤네일 일요일에도 되나요?')).text, /12월 27일 일요일은 쉬는 날입니다\.[^]*원하시는 날짜와 시각을/);
  // 여는 날을 물으셨으면 영업시간으로 답하고, 따로 적어 두지 않은 특별한 날은 사장님께 보인다
  const day = await reply('cake', '크리스마스에 영업하시나요?');
  assert.deepEqual([day.kind, lines(day)[1], day.open], ['fact', '영업시간은 오전 10시부터 오후 7시까지입니다. 일요일은 쉽니다.', ['크리스마스에 영업하시나요?']]);
});

test('맡기는 일은 시각을 여쭙지 않고 언제까지인지만 여쭙는다', async () => {
  const ask = await reply('logo', '로고 디자인 의뢰드리고 싶습니다. 얼마인가요?');
  assert.deepEqual(lines(ask).slice(1), ['로고 디자인은 300,000원입니다.', '언제까지 필요하신지 알려 주시면 가능한지 바로 확인해 드리겠습니다.']);
  const made = await reply('logo', '명함 디자인 견적 부탁드립니다. 1월 5일까지 필요합니다.');
  assert.deepEqual([made.kind, made.quote.label, made.send.order.time], ['quote', '명함 디자인, 1월 5일 화요일까지', '18:00']);
  assert.match(made.text, /1월 5일 화요일까지 명함 디자인 가능합니다\. 금액은 80,000원입니다\./);
  assert.match(made.why.join(), /오후 6시로 적습니다.*일정인지는 앱이 알지 못합니다/);
});

test('사진관은 사람 수를 수량으로 셈하지 않는다', async () => {
  const r = await reply('studio', '가족사진 4명 1월 9일 오후 2시 촬영 가능할까요?');
  assert.deepEqual([r.kind, r.quote.amount, r.send.order.count], ['quote', 250000, 1]);
});

test('주소를 모르면 보낼 수 없다고 먼저 알린다. 값을 정할 자료가 없는 가게도 멈추지 않는다', async () => {
  const r = await reply('cookie', '주차 되나요?', { target: { to: null } });
  assert.match(r.why[0], /주소가 분명하지 않습니다/);
  const none = await reply('design', '로고 디자인을 맡기고 싶은데 얼마나 하나요?');
  assert.deepEqual([none.kind, none.text], ['write', '']);
  assert.equal(await reply('cookie', '더는 연락하지 마세요. 주차 되나요?'), null);
});

test('묻는 말이 없어도 주문으로 읽히면 카드를 세우고, 업체의 안내나 인사는 세우지 않는다', async () => {
  const quiet = { target: { asks: false } };
  const out = await run('cookie', [one('cookie', '답례 쿠키 세트 30개 1월 5일 오전 11시에 받을게요.', quiet)]);
  assert.deepEqual([...out.replies].map(([id, r]) => [id, r.title, r.kind]), [[cardOf('naver:box:1'), '문의', 'quote']]);
  for (const text of ['고객님의 주문이 접수되었습니다. 상품 휘낭시에 틀 2개, 배송 예정일 12월 26일', '안녕하세요. 새해 복 많이 받으세요!', '지난번에 잘 받았습니다. 감사합니다.']) {
    const none = await run('cookie', [one('cookie', text, quiet)]);
    assert.equal(none.replies.size, 0, text);
  }
});

test('같은 손님이 같은 글을 두 번 보냈으면 한 장만 세우고 나머지 카드는 접는다', async () => {
  const out = await run('cookie', [one('cookie', '주차 되나요?', { target: { twins: ['naver:box:9'] } }), one('cookie', '주차 되나요?', { target: { twins: [] } }, 2)]);
  assert.deepEqual([...out.hide], [cardOf('naver:box:9')]);
  assert.match(out.replies.get(cardOf('naver:box:1')).why.join(' '), /한 번만 답합니다/);
  const again = await reply('cookie', '주차 되나요?', { target: { answeredAt: day('20:00') } });
  assert.match(again.why.at(-1), /그때 답장을 보냈습니다/);
});

test('보낸 견적에 온 답은 답장 카드가 아니라 그 주문이 받는다. 견적 뒤의 새 물음에는 값을 다시 말하지 않는다', async () => {
  const order = QUOTE;
  const out = await run('cake', [one('cake', '네 그대로 진행해 주세요', { target: { asks: false, after: after([], order.id) } })], { orders: [order] });
  assert.equal(out.replies.size, 0);
  assert.deepEqual(out.answers.map(a => [a.order.id, a.said, a.ref]), [[order.id, '네 그대로 진행해 주세요', 'M1']]);
  const ask = await reply('cake', '답장 감사해요. 주차는 되나요?', { target: { after: after([], order.id) } }, { orders: [order] });
  assert.equal(ask.kind, 'fact');
  assert.doesNotMatch(ask.text, /45,000/);
  // 하겠다는 말과 물음이 함께 있으면 주문에도 세우고 답장도 쓴다
  const both = await run('cake', [one('cake', '네 이대로 진행할게요. 주차 되나요?', { target: { after: after([], order.id) } })], { orders: [order] });
  assert.deepEqual([both.answers.length, both.replies.get(cardOf('naver:box:1')).kind], [1, 'fact']);
  // 부탁하는 꼴의 답도 답할 것이 남지 않았으면 주문만 맡는다. 부탁이 더 있으면 답장 칸도 선다
  for (const [text, cards] of [['네 그대로 진행해 주세요!', 0], ['좋아요. 이대로 확정 부탁드려요.', 0], ['그대로 진행해 주세요. 초는 다섯 개 부탁드려요.', 1]]) {
    const said = await run('cake', [one('cake', text, { target: { asks: true, after: after([], order.id) } })], { orders: [order] });
    assert.deepEqual([said.answers.length, said.replies.size], [1, cards], text);
  }
  const other = await reply('cake', '혹시 2호로 하면 얼마예요?', { target: { after: after([], order.id) } }, { orders: [order] });
  assert.equal(other.kind, 'write');
  assert.match(other.why[0], /보낸 견적과 맞춰 보고/);
  // 견적 뒤에 다른 물음에 답했어도 그 견적의 답인지 안다
  const later = await run('cake', [one('cake', '네 그대로 진행해 주세요', { target: { asks: false, after: after([], 'ffffffffffffffff', order.id) } })], { orders: [order] });
  assert.deepEqual([later.answers.length, later.replies.size], [1, 0]);
});

test('기한이 지났거나 조건을 바꾸기로 한 견적에 온 답은 주문의 줄에 서지 않으므로 답장 칸으로 보인다', async () => {
  for (const [more, why] of [[{ expires: day('08:00', '2026-12-24') }, /기한이 지난 뒤/], [{ change: true }, /조건을 바꾸기로 한/]]) {
    const out = await run('cake', [one('cake', '네 그대로 진행해 주세요', { target: { asks: false, after: after([], QUOTE.id) } })], { orders: [{ ...QUOTE, ...more }] });
    assert.equal(out.answers.length, 0);
    const r = out.replies.get(cardOf('naver:box:1'));
    assert.deepEqual([r.kind, r.text], ['write', '']);
    assert.match(r.why[0], why);
  }
});

test('사장님이 확정한 주문이면 잡아 두었다는 답장을 쓰고, 그 뒤에 온 인사에는 쓰지 않는다', async () => {
  const order = { ...QUOTE, confirmed: true, confirmedAt: day('23:00') };
  const r = await reply('cake', '네 그대로 진행해 주세요', { target: { asks: true, after: after([], order.id) } }, { orders: [order] });
  assert.equal(r.kind, 'booked');
  assert.match(r.text, /12월 26일 토요일 오후 3시 딸기 케이크 1호 예약을 잡아 두었습니다\. 금액은 45,000원입니다\./);
  assert.equal(await reply('cake', '네 감사합니다', { t: { lastAt: day('23:30') }, target: { asks: false, after: after([], order.id) } }, { orders: [order] }), null);
});

test('보내지 못한 글은 고쳐 적은 그대로 돌려 놓는다. 번호는 내용과 상태가 같으면 그대로다', async () => {
  const text = '주차 되나요?', r = await reply('cookie', text), twin = await reply('cookie', text);
  assert.equal(r.mark, twin.mark);
  assert.match(r.mark, /^[0-9a-f]{24}$/);
  const was = { state: 'failed', code: 'MAIL_NETWORK', at: 5 }, failed = await reply('cookie', text, { target: { ...was, mine: { text: '네, 두 대까지 됩니다.', price: 0, late: false } } });
  assert.deepEqual([failed.state, failed.code, failed.text, failed.edited], ['failed', 'MAIL_NETWORK', '네, 두 대까지 됩니다.', true]);
  assert.notEqual(failed.mark, r.mark);
  // 고치지 않은 글이면 못 보낸 뒤에도 지금 자료로 쓴 글이다
  assert.deepEqual((({ text, edited }) => [text, edited])(await reply('cookie', text, { target: was })), [r.text, false]);
  assert.equal((await reply('cookie', text, { target: { state: 'queued', text: 'ㄱ' } })).state, 'holding');
  assert.equal((await reply('cookie', text, { target: { state: 'unknown', text: 'ㄱ' } })).state, 'unknown');
});

test('누른 답장은 어찌 되었는지 정하실 때까지 누른 때의 받는 분과 글과 견적 그대로 선다. 원래 메일이 지워졌거나 새 글이 왔어도 마찬가지다', async () => {
  const shown = { label: '딸기 케이크 1호, 12월 26일 토요일 오후 3시', amount: 45000 };
  const pressed = { state: 'unknown', text: '누른 때의 글', shown, title: '케이크 문의', lastAt: day('21:00'), at: 5 };
  const see = r => [r.state, r.title, r.said, r.text, r.quote, r.to.address, r.at, r.need, r.open];
  const was = ['unknown', '케이크 문의', '토요일 3시에 딸기 케이크 1호 하나 될까요?', '누른 때의 글', shown, 'guest@example.com', day('21:00'), '', []];
  const id = cardOf('naver:box:1'), put = target => one('cake', '토요일 3시에 딸기 케이크 1호 하나 될까요?', { target: { ...pressed, ...target } });
  // 원래 메일이 지워졌다
  const gone = (await run('cake', [put()], { ctx: { inbox: [] } })).replies.get(id);
  assert.deepEqual([see(gone), gone.why], [was, []]);
  // 그 대화에 새 글이 왔다. 새 글의 답장은 먼저 누른 것이 어찌 되었는지 정하신 뒤에 쓴다
  const newer = put({ newer: true });
  newer.item.t = { ...newer.item.t, evidenceId: 'e9', evidence: '아, 오후 4시로 바꿀게요', subject: 'Re: 케이크 문의', lastAt: day('23:00') };
  const next = await run('cake', [newer]);
  assert.equal(next.replies.size, 1);
  assert.deepEqual([see(next.replies.get(id)), next.replies.get(id).why], [was, ['이 답장을 누르신 뒤에 손님이 새 글을 보냈습니다. 갔는지 정하시면 새 글의 답장을 써 드립니다.']]);
  // 「갔어요」와 「안 갔어요」는 메일함이 달라져도 한 번에 듣는다
  assert.equal(next.replies.get(id).mark, gone.mark);
  // 못 보낸 것이 분명한 답장은 원래 메일이 지워졌으면 세우지 않는다
  assert.equal((await run('cake', [put({ state: 'failed' })], { ctx: { inbox: [] } })).replies.size, 0);
});

test('파일을 붙여 보내셨으면 먼저 열어 보시게 한다. 글 없이 파일만 왔어도 카드를 세운다', async () => {
  const quote = await reply('cake', '토요일 오후 3시에 딸기 케이크 1호 하나 될까요?', { target: { files: true } });
  assert.deepEqual([quote.kind, quote.quote.amount, quote.files], ['quote', 45000, true]);
  assert.ok(quote.why.includes('첨부 파일이 있습니다. 원래 메일에서 먼저 열어 보세요.'), quote.why.join('\n'));
  // 파일에 답이 있을지 모르는 것은 여쭙지 않는다
  const ask = await reply('cake', '딸기 케이크 1호 하나 될까요?', { target: { files: true } });
  assert.deepEqual([ask.kind, ask.text, ask.why], ['write', '', ['첨부 파일이 있습니다. 원래 메일에서 열어 보고 답해 주세요.']]);
  const only = await reply('cake', '', { target: { asks: false, files: true } });
  assert.deepEqual([only.kind, only.text, only.why], ['write', '', ['글 없이 파일만 온 메일입니다. 원래 메일에서 열어 보고 답해 주세요.']]);
  assert.equal(await reply('cake', '', { target: { asks: false } }), null, '글도 파일도 없으면 답할 것이 없다');
  // 묻는 말 없는 문의 뒤에 파일이 왔어도 앞의 글을 읽어 답장을 쓴다
  const both = await reply('cake', ['토요일 오후 3시에 딸기 케이크 1호 하나 부탁드려요.', '참고 사진입니다.'], { target: { asks: false, files: true } });
  assert.equal(both?.quote?.amount, 45000);
});

test('적어 두신 글이 있으면 그 글을 보인다. 그사이 새 글이 왔으면 그렇다고 알린다. 고친 글로는 번호가 바뀌지 않는다', async () => {
  const text = '주차 되나요?', r = await reply('cookie', text), mine = { text: '네, 뒤에 대시면 됩니다.', price: 0, late: false };
  assert.deepEqual([r.edited, r.late], [false, false]);
  const kept = await reply('cookie', text, { target: { mine } });
  assert.deepEqual([kept.text, kept.edited, kept.late, kept.send.own, kept.mark === r.mark], [mine.text, true, false, r.text, true]);
  assert.equal((await reply('cookie', text, { target: { mine: { ...mine, late: true } } })).late, true);
  // 못 보낸 뒤에 더 고친 글이 있으면 그것이 먼저다
  assert.equal((await reply('cookie', text, { target: { mine, state: 'failed' } })).text, mine.text);
});

test('무게로 파는 것은 꼭 떨어지는 만큼만 셈하고, 봉지나 팩의 수를 곱한다', async () => {
  const when = ' 1월 8일 금요일 오전 11시에 찾을게요.';
  // 1.5kg의 5kg을 읽거나, 두 팩을 한 개로 셈하지 않는다
  for (const weight of ['1.5kg', '0.5kg']) {
    const r = await reply('rice', `백설기 ${weight} 가격이 얼마예요?`);
    assert.deepEqual([r.kind, r.text, r.need, r.item], ['write', '', 'price', '백설기 ' + weight]);
  }
  for (const [text, amount] of [['백설기 1kg 하나', 25000], ['백설기 3kg', 75000], ['백설기 1kg 3개', 75000], ['백설기 1kg 두 팩', 50000]]) assert.equal((await reply('rice', text + when)).quote?.amount, amount, text);
});

test('가격표의 이름 앞에 말이 더 붙은 것은 다른 상품이다. 값을 정하지 않고 여쭌 말을 그대로 보인다', async () => {
  for (const [shop, name, near] of [['bake', '아몬드쿠키', '쿠키 1,000원'], ['plain', '생초코 케이크', '초코 케이크 35,000원']]) {
    const text = `${name} 하나 1월 8일 금요일 오후 3시에 가능할까요?`, r = await reply(shop, text);
    assert.deepEqual([r.kind, r.quote, r.need, r.item, r.open], ['price', null, 'price', name, [text]], name);
    assert.ok(lines(r).includes(near), near);
    assert.match(r.why.join(' '), /비슷한 상품의 값/);
  }
  // 가격표에 있는 것과 섞어 부르셨으면 견적을 미리 쓰지 않는다
  for (const [shop, text] of [['plain', '딸기 케이크 하나랑 생초코 케이크 하나'], ['bake', '아몬드쿠키 2개랑 마카롱 3개, 휘낭시에 1개']]) {
    const r = await reply(shop, text + ' 1월 8일 금요일 오후 3시에 찾을게요.');
    assert.deepEqual([r.kind, r.text, r.quote], ['write', '', null], text);
  }
  // 이름에 붙임표가 있어도 답장이 비지 않는다
  assert.match((await reply('set', 'A-세트 가격이 얼마예요?')).text, /A-세트는 20,000원입니다/);
  assert.equal((await reply('set', 'A-세트 10개 1월 8일 금요일 오후 3시에 찾을게요.')).quote.amount, 200000);
});

test('여러 상품의 수는 적힌 차례대로 짝짓고, 더 넣는 것의 값도 합에 넣는다', async () => {
  const when = ' 1월 8일 금요일 오후 3시에 찾을게요.';
  const mixed = await reply('bake', '쿠키 2개, 마카롱과 휘낭시에 3개씩 주문합니다.');
  assert.match(mixed.text, /쿠키 2개 2,000원\n마카롱 3개 6,000원\n휘낭시에 3개 9,000원\n모두 17,000원입니다\./);
  for (const [shop, text, amount] of [['bake', '쿠키랑 마카롱 3개씩 주문합니다.' + when, 9000], ['bake', '쿠키 2개랑 마카롱 3개, 휘낭시에 각각 1개' + when, 11000],
    ['plain', '딸기 케이크랑 초코 케이크 하나씩' + when + ' 토퍼도 하나 추가해 주세요.', 68000]]) assert.equal((await reply(shop, text)).quote?.amount, amount, text);
  const more = await reply('plain', '딸기 케이크랑 초코 케이크 하나씩 주문합니다. 토퍼도 하나 추가해 주세요.');
  assert.match(more.text, /토퍼 1개 3,000원\n모두 68,000원입니다\./);
  assert.deepEqual(more.open, []);
});

test('빼 달라거나 챙겨 달라는 말은 어떤 꼴로 하셔도 보이고, 다 보이지 못하면 몇 가지가 더 있는지 알린다', async () => {
  const ask = '딸기 케이크 하나 1월 8일 금요일 오후 3시에 찾을게요. ';
  for (const more of ['땅콩은 꼭 빼 주셔야 해요.', '견과류는 안 들어가야 합니다.', '초는 다섯 개 챙겨 주셔야 해요.']) assert.deepEqual((await reply('plain', ask + more)).open, [more]);
  const many = ['반려견 동반 되나요?', '와이파이 있나요?', '콘센트 있나요?', '아이 의자 있나요?', '아이가 견과류 알레르기가 있어요.'], r = await reply('cookie', '영업시간이 궁금합니다. ' + many.join(' '));
  assert.equal(r.kind, 'fact');
  assert.deepEqual([r.open.length, r.open.at(-1)], [4, '이 밖에 답하지 않은 말이 2가지 더 있습니다. 손님 글을 봐 주세요.']);
});

test('레터링 추가금을 적어 두지 않으셨으면 더하지 않았다고 알리고, 무료라고 적어 두셨으면 알리지 않는다', async () => {
  const text = '딸기 케이크 하나 1월 8일 금요일 오후 3시 픽업, 문구는 「축하해」로 부탁드려요.', none = /레터링 추가금이 없어 더하지 않았습니다/;
  const r = await reply('plain', text);
  assert.equal(r.quote.amount, 30000);
  assert.match(r.why.join(' '), none);
  const free = await reply('plain', text, {}, { ctx: { canon: { ...SHOPS.plain, pricing: SHOPS.plain.pricing + '; 레터링 추가금 무료' } } });
  assert.equal(free.quote.amount, 30000);
  assert.doesNotMatch(free.why.join(' '), none);
});

test('견적 비서에서 셈해 두신 견적이 있어도 취소하시려는 글에는 내지 않고, 돈이나 앞선 약속이 섞였으면 그렇다고 알린다', async () => {
  const quote = '로고 디자인 견적은 300,000원입니다.', of = (text, t) => reply('logo', text, { target: { quote }, t });
  assert.deepEqual([(await of('로고 디자인 견적 부탁드려요')).text, (await of('로고 디자인 견적 부탁드려요')).why], [quote, ['견적 비서에서 셈한 견적입니다.']]);
  for (const r of [await of('의뢰 취소해 주세요.'), await of('다음에 할게요.', { orderAlert: { kind: 'cancel' } })]) assert.deepEqual([r.kind, r.text, r.quote], ['write', '', null]);
  const paid = await of('로고 디자인 견적 부탁드려요. 예약금은 방금 입금했습니다.');
  assert.deepEqual([paid.text, paid.why.length], [quote, 2]);
  assert.equal((await of('로고 디자인을 맡기고 싶어요. 환불 규정은 어떻게 되나요?')).text, quote, '취소하시겠다는 것이 아니라 규정을 물으신 것이다');
});

test('견적을 보내거나 확정한 뒤에 다른 날이나 시각을 물으시면 답장 칸을 세우고, 정한 때를 다시 말씀하신 것에는 세우지 않는다', async () => {
  const sure = { ...QUOTE, confirmed: true, confirmedAt: day('21:00') };
  for (const [order, why] of [[sure, /예약을 잡아 둔 손님/], [QUOTE, /보낸 견적과 맞춰 보고/]]) {
    const of = text => reply('cake', text, { target: { after: after([], QUOTE.id) } }, { orders: [order] });
    for (const text of ['내일 오후 4시도 가능할까요?', '혹시 27일로 바꿀 수 있을까요?']) {
      const r = await of(text);
      assert.deepEqual([r?.kind, r?.text], ['write', ''], text);
      assert.match(r.why[0], why);
    }
    assert.equal(await of('네 12월 26일 오후 3시에 부탁드려요.'), null);
  }
});

test('가격표에 없는 이름 속의 말이나 다른 물건의 수로 값을 정하지 않는다', async () => {
  const when = ' 1월 8일 금요일 오후 2시에 찾을게요.';
  // 여러 이름이 섞였거나, 가격표에 없는 것이 하나라도 끼었거나, 묶음 값(「6개 15,000원」)과 다른 수를 부르셨으면 비워 둔다
  for (const [shop, text] of [['tteok', '꿀백설기 1되랑 백설기 1되 주문할게요.'], ['mix', '딸기 케이크 1호 1개랑 마카롱 12개 주문합니다.'], ['mix', '딸기 케이크 1호 하나랑 초코 케이크 하나 주문합니다.'],
    ['bake', '쿠키, 마카롱, 스콘 2개씩 주문합니다.'], ['packs', '쿠키와 마카롱 각각 10개씩 주문합니다.']]) assert.equal((await reply(shop, text + when)).quote, null, text);
  // 제목은 본문에서 읽은 이름을 덮지 않는다
  const rice = await reply('plain', '쌀케이크 1개 주문합니다.' + when, { subject: '딸기 케이크 문의' });
  assert.deepEqual([rice.quote, rice.item], [null, '쌀케이크']);
  // 물건마다 단위가 달라도 우리가 파는 것이면 셈한다
  assert.equal((await reply('cafe', '아메리카노 3잔, 카페라떼 2잔 주문합니다.' + when)).quote.amount, 23500);
  // 상자에 담은 것인지 상자만인지 알 수 없으면 값을 적지 않고 그 말을 보인다
  const box = await reply('mix', '초코 쿠키 상자 20개 1월 8일 오후 2시에 될까요?');
  assert.deepEqual([box.kind, box.quote, /초코 쿠키 상자 20개/.test(box.why.join())], ['write', null, true]);
});

test('읽지 못한 수와 덧붙이신 부탁은 앞의 수로 견적을 내지 않는다', async () => {
  const first = '딸기 케이크 1호 1월 8일 오후 2시에 될까요?';
  for (const more of ['수량은 1500개입니다', '두세 개 정도요', '1개 더 부탁드려요.']) {
    const r = await reply('mix', [first, more]);
    assert.deepEqual([r.kind, r.text, r.quote], ['write', '', null], more);
  }
  // 여쭌 뒤에 온 짧은 답도 앞의 부탁과 이어 읽는다
  const then = (asked, text, shop = 'mix') => reply(shop, text, { target: { asks: false, after: after([asked]) } });
  const topper = await then('딸기 케이크 1호 1월 8일 예약하고 싶어요. 토퍼 하나 추가해 주세요.', '오후 2시요!');
  assert.deepEqual([topper.quote.amount, topper.open], [37000, []]);
  assert.match(topper.text, /토퍼 2,000원/);
  const pages = await then('영문 번역 10페이지 문의드립니다.', '12월 30일까지 필요합니다.', 'trans');
  assert.equal(pages.quote.amount, 50000);
  assert.match(pages.why.join(' '), /말씀하신 분량\(10페이지\)은 셈에 넣지 않고 한 건 값으로/);
  // 답하시며 덧붙인 말은 묻는 꼴이 아니어도 보이고, 다른 상품으로 바꾸셨으면 앞의 상품으로 답하지 않는다
  assert.deepEqual((await then('딸기 케이크 1호 1월 8일 예약하고 싶어요.', '오후 2시요! 생크림으로요')).open, ['생크림으로요']);
  const other = await then('딸기 케이크 1호 1월 8일 예약하고 싶어요.', '생초코 케이크로 할게요. 오후 2시요');
  assert.deepEqual([other.kind, other.quote], ['write', null]);
  assert.match(other.why[0], /앞의 글과 다른 상품\(생초코 케이크\)/);
});

test('날을 다른 날에 기대어 말씀하셨으면 그만큼 옮겨 읽고, 그 날을 한 번 더 보시게 한다', async () => {
  const r = await reply('tteok', '1월 16일 개업식이라 전날 오후 2시에 백설기 두 되 픽업 부탁드려요.');
  assert.deepEqual([r.quote.amount, r.send.order.date], [50000, '2027-01-15']);
  assert.match(r.why.join(' '), /받는 때를 1월 15일 금요일 오후 2시로 읽었습니다/);
});

test('넣지 말라고 하신 문구와 토퍼는 값에 넣지 않고, 레터링 값만 모르면 그 값 하나만 여쭙는다', async () => {
  const cake = '딸기 케이크 1호 1개 1월 8일 오후 2시에 주문합니다. ';
  for (const no of ['레터링 없이 부탁드려요.', '문구는 빼고 부탁드려요.', '문구는 생략해 주세요.', '토퍼는 빼 주세요.', '토퍼 없이요']) {
    const r = await reply('mix', cake + no);
    assert.deepEqual([r.quote?.amount, r.open], [35000, []], no);
    assert.doesNotMatch(r.text, /「|레터링|토퍼/, no);
  }
  const off = await reply('mix', cake + '토퍼는 추가하지 마세요.');
  assert.deepEqual([off.quote.amount, off.open, /토퍼는 추가하지 마세요/.test(off.why.join())], [35000, [], true]);
  const ask = cake + '문구는 「사랑하는 우리 엄마 생신 축하해요」로 부탁드려요.', of = (canon, price) => reply('mix', ask, price ? { target: { mine: { text: '', price, late: false } } } : {}, { ctx: { canon: { ...SHOPS.mix, ...canon } } });
  // 무료 글자 수를 넘겼거나 값을 「별도」로 적어 두신 가게. 적어 주신 값은 상품이 아니라 레터링의 값이다
  for (const canon of [{ pricing: '딸기 케이크 1호 35,000원', orderRules: { freeLetters: 5, leadHours: null } }, { pricing: '딸기 케이크 1호 35,000원; 레터링 추가금 별도' }]) {
    const r = await of(canon);
    assert.deepEqual([r.kind, r.need, r.item, r.quote], ['write', 'price', '레터링', null]);
    const priced = await of(canon, 5000);
    assert.equal(priced.quote.amount, 40000);
    assert.match(priced.text, /딸기 케이크 1호 1개 35,000원\n레터링 5,000원/);
  }
  // 상품 값을 몰라 적으신 값은 상품의 값이다
  const carrot = await reply('mix', '당근 케이크 1개 1월 8일 오후 2시에 주문합니다. 문구는 「축하해」로 부탁드려요.', { target: { mine: { text: '', price: 38000, late: false } } });
  assert.match(carrot.text, /당근 케이크 1개 38,000원\n레터링 3,000원/);
});

test('가게 정보로 답한 물음에 다른 부탁이 섞였으면 그 문장을 보이고, 취소하시겠다는 말이 있으면 규정만 답하고 넘기지 않는다', async () => {
  for (const [shop, text, open] of [['cookie', '주차랑 강아지 동반 가능한가요?', '주차랑 강아지 동반 가능한가요?'], ['mix', '딸기 케이크 1호 1개 1월 8일 오후 2시에 예약할게요. 보냉백 하나랑 숫자초 3개 추가할게요.', '보냉백 하나랑 숫자초 3개 추가할게요.'],
    ['mix', '딸기 케이크 1호 1개 1월 8일 오후 2시에 예약할게요. 퀵으로 받을게요.', '퀵으로 받을게요.']]) assert.deepEqual((await reply(shop, text)).open, [open]);
  for (const text of ['예약 취소하고 싶은데 환불이 어떻게 되나요?', '주문 취소해 주세요. 환불 규정도 알려 주세요']) {
    const r = await reply('cookie', text);
    assert.deepEqual([r.kind, r.text], ['write', ''], text);
    assert.match(r.why[0], /취소나 환불 이야기/);
  }
  assert.equal((await reply('cookie', '혹시 취소하면 환불이 어떻게 되나요?')).kind, 'fact');
});

test('여는지 물으신 날이 적어 두신 휴무일이면 쉬는 날이라고 답하고, 적어 두지 않으신 특별한 날은 사장님께 보인다', async () => {
  const ctx = { canon: { ...SHOPS.bake, hours: '영업시간: 10:00~19:00\n휴무일: 월요일, 2027-01-01\n최소 준비시간: 24시간' } };
  const shut = await reply('bake', '안녕하세요, 1월 1일에 영업하시나요?', {}, { ctx });
  assert.deepEqual([shut.kind, lines(shut)[1], shut.open], ['fact', '말씀하신 1월 1일 금요일은 쉬는 날입니다.', []]);
  assert.deepEqual((await reply('bake', '공휴일에도 영업하시나요?', {}, { ctx })).open, ['공휴일에도 영업하시나요?']);
  assert.deepEqual((await reply('bake', '일요일에도 영업하시나요?', {}, { ctx })).open, []);
});

test('확정한 뒤에 취소하시거나 돈을 보내셨거나 때를 바꾸시겠다는 글은 묻는 꼴이 아니어도 카드로 세운다', async () => {
  const sure = { ...QUOTE, confirmed: true, confirmedAt: day('21:00') }, of = text => reply('cake', text, { target: { asks: false, after: after([], QUOTE.id) } }, { orders: [sure] });
  for (const [text, why] of [['죄송한데 사정이 생겨서 예약 취소할게요.', /취소나 환불/], ['방금 예약금 35,000원 입금했습니다.', /들어온 돈을 먼저/], ['픽업 시간 오후 4시로 변경합니다.', /약속을 바꾸려는/], ['아이가 땅콩 알레르기가 있어요', /예약을 잡아 둔 손님/]]) {
    const r = await of(text);
    assert.deepEqual([r?.kind, r?.text], ['write', ''], text);
    assert.match(r.why[0], why);
  }
  for (const text of ['네 감사합니다! 그날 뵐게요', '네 알겠습니다. 감사합니다']) assert.equal(await of(text), null, text);
});

test('「제거도 같이요」, 「쇼핑백도요」처럼 더 부탁하신 말은 답할 말로 보이고, 이미 견적에 넣은 것과 인사는 보이지 않는다', async () => {
  for (const [shop, text, open] of [['nail', '26일 오후 4시에 젤네일 예약 가능할까요? 제거도 같이요', ['제거도 같이요']], ['nail', '26일 오후 4시에 젤네일 예약이요. 케어도요', []], ['cake', '26일 3시에 딸기 케이크 1호 하나요. 쇼핑백도요!', ['쇼핑백도요!']],
    ['cake', '26일 3시에 딸기 케이크 1호 하나요. 남편도 같이 갈게요', []], ['cake', '26일 3시에 딸기 케이크 1호 하나요. 저도요', []]]) {
    const r = await reply(shop, text);
    assert.deepEqual([r.kind, r.open], ['quote', open], text);
  }
});

test('답장에 쓰지 않은 말은 묻는 꼴이 아니어도 한 줄로 알린다. 지난번 이야기와 견적에 이미 쓴 말은 알리지 않는다', async () => {
  const cake = '딸기 케이크 1호 1개 1월 8일 오후 2시에 될까요?';
  const r = await reply('mix', cake + ' 지난번 말씀드린 일로 다시 연락드려요.');
  assert.deepEqual([r.open, r.why.at(-1)], [[], '답장에 쓰지 않은 말이 있습니다: 「지난번 말씀드린 일로 다시 연락드려요.」']);
  assert.doesNotMatch((await reply('mix', '저번에 초코 쿠키 먹어 봤는데 맛있어서요. ' + cake)).why.join(' '), /답장에 쓰지 않은 말/);
});

test('「어떻게 하나요」의 「하나」는 수가 아니고, 다른 분이 대신 오신다는 말은 주문을 바꾸는 말이 아니다', async () => {
  const cake = '토요일 3시에 딸기 케이크 1호 하나 부탁드려요.';
  for (const said of ['입금은 어떻게 하나요?', '몇 시까지 하나요?', '미리 예약해야 하나요?', '결제는 만나서 하나요?', '배달도 하나여?', '예약을 어떻게 해야 하나 싶어서요.']) {
    const r = await reply('cake', `${cake} ${said}`);
    assert.deepEqual([r.kind, r.quote?.amount], ['quote', 45000], said);
  }
  assert.equal((await reply('cookie', '토요일 2시에 휘낭시에 20개랑 답례 쿠키 세트 3개 될까요? 입금은 어떻게 하나요?')).quote.amount, 106000);
  // 답할 것은 없어도 아셔야 하는 말은 한 줄로 알리고, 물으셨으면 답할 말로 보인다
  for (const said of ['남편이 찾으러 갈 거예요.', '제가 못 가서 동생이 대신 받을 거예요.', '대신 친구가 픽업 갈게요.', '늦으면 전화 드릴게요.']) {
    const r = await reply('cake', `${cake} ${said}`);
    assert.deepEqual([r.kind, r.open, r.why.at(-1)], ['quote', [], `답장에 쓰지 않은 말이 있습니다: 「${said}」`], said);
  }
  assert.deepEqual((await reply('cake', `${cake} 친구가 대신 찾으러 가도 되나요?`)).open, ['친구가 대신 찾으러 가도 되나요?']);
  assert.match((await reply('cake', '토요일 3시에 딸기 케이크 1호 대신 초코 케이크 1호로 될까요?')).why[0], /조건을 바꾸는 말/);
});

test('「주문 여는 날」은 문 여는 때를 물으신 것이 아니다', () => {
  assert.deepEqual(['다음 주문 여는 날이 언제인가요?', '몇 시에 문 여나요?', '일요일에도 문을 여시나요?'].map(x => [...subjects(x)]), [[], ['영업시간'], ['영업시간']]);
});

test('대화창에서 옮겨 온 글의 답장을 짓다 멈추어도 까닭을 적어 돌려준다', () => {
  const r = chatReply({ ctx: { today: '2026-12-24', nowHHmm: '09:00', tables: {}, state: {}, canon: SHOPS.cake, facts: new Map() }, store: { orders: [], rules: [], daily: {} }, W: null, text: '딸기 케이크 1호 하나 될까요?' });
  assert.deepEqual([r.kind, r.text, r.why], ['write', '', ['답장을 미리 쓰지 못했습니다. 손님 글을 읽어 보고 답해 주세요.']]);
});

test('훑는 사이 바뀌었거나 원문이 서로 다르거나 아직 다 읽지 못한 메일함의 대화에는 답장을 내지 않는다', async () => {
  for (const item of [{ conflict: true }, { paused: true, unread: true }, { closed: day('08:00') }]) assert.equal(await reply('cookie', '주차 되나요?', { item }), null);
  // 다 읽은 뒤에 연결이 끊긴 것이면 보인다. 보내기 전에 새로 훑어 보고, 그때도 안 되면 까닭을 말한다
  assert.equal((await reply('cookie', '주차 되나요?', { item: { paused: true, unread: false } })).kind, 'fact');
  assert.equal(await reply('cookie', '주차 되나요?', { target: { evidenceId: 'e0' } }), null);
});

/* 주문과 상관없는 날과 시각, 수를 곁들인 글. 앞의 말이 무엇이든 받으실 상품과 수, 때는 뒤의 문장에 적힌 그대로여야 한다 */
const BESIDES = ['12월 25일에 결혼기념일이라서요.', '생일은 27일이에요.', '엄마 생신이 28일이라서요.', '29일이 돌잔치예요.', '12월 27일이 저희 아이 돌이에요.', '돌잔치가 1월 9일(토)이에요.', '1월 3일에도 또 주문할 것 같아요.', '작년 12월 24일에도 주문했었어요.', '두 달 전에도 주문했었어요.', '저번에 2개 샀는데 정말 맛있었어요.', '8시까지 회사에 있어요.', '저는 5시에 퇴근해요.', '4살 아이 생일이에요.', '저희 3명이서 먹을 거예요.', '제 번호는 010-1234-5678이에요.', '집이 3동 1204호예요.', '처음 주문해 봐요.', '남편이 좋아해서요.', '회사에서 쓰려고요.', '예산은 100만원 정도예요.'];
const ORDERS = [['cake', '토요일 오후 3시에 딸기 케이크 1호 두 개 찾으러 갈게요.', 90000, '12월 26일 토요일 오후 3시'], ['cookie', '12월 28일(월)에 답례 쿠키 세트 30개 오후 2시 반까지 부탁드려요.', 360000, '12월 28일 월요일 오후 2시 30분'], ['flower', '모레 오전 11시에 장미 꽃다발 한 다발 예약하고 싶어요.', 35000, '12월 26일 토요일 오전 11시']];
test('기념일과 지난 날, 다음 주문의 날과 퇴근 시각이 섞여도 받으실 상품과 수, 때를 그대로 읽고, 다 답한 글이면 답을 더 적으시라고 하지 않는다', async () => {
  for (const beside of BESIDES) for (const [shop, order, amount, when] of ORDERS) for (const text of [`안녕하세요. ${beside} ${order}`, `${order}\n${beside}`]) {
    const r = await reply(shop, text);
    assert.deepEqual([r.kind, r.quote?.amount, r.quote?.label.endsWith(when), r.open], ['quote', amount, true, []], text);
  }
});

test('날을 걷고 읽었거나 다른 날도 말씀하셨으면 읽은 때를 알리고, 받으실 날과 시각이 정말 여럿이면 손님께 다시 여쭙지 않고 사장님께 알린다', async () => {
  for (const text of ['12월 25일에 결혼기념일이라서요. 이번 주 토요일 오후 3시에 딸기 케이크 1호 하나 될까요?', '12월 26일 오후 3시에 딸기 케이크 1호 하나 찾으러 갈게요. 내일 전화드릴게요.']) {
    const r = await reply('cake', text);
    assert.deepEqual([r.kind, r.quote.label], ['quote', '딸기 케이크 1호, 12월 26일 토요일 오후 3시'], text);
    assert.ok(r.why.includes('받는 때를 12월 26일 토요일 오후 3시로 읽었습니다.'), text);
  }
  const torn = await reply('cake', '26일 3시나 5시에 찾으러 갈게요. 딸기 케이크 1호 하나 부탁드려요.');
  assert.deepEqual([torn.kind, torn.open], ['ask', ['26일 3시나 5시에 찾으러 갈게요.']]);
  assert.doesNotMatch(torn.text, /몇 시/);
  assert.ok(torn.why.some(w => w.startsWith('시각을 하나로 읽지 못했습니다')));
  const days = await reply('cake', '생일은 27일인데 토요일이나 월요일에 받을 수 있을까요? 딸기 케이크 1호 하나요');
  assert.deepEqual([days.kind, days.open], ['ask', ['생일은 27일인데 토요일이나 월요일에 받을 수 있을까요?']]);
  // 두 날 가운데 하나를 말씀하셨으면 또렷이 적으신 날이 하나뿐이어도 그날로 정하지 않는다
  for (const when of ['12월 29일이나 토요일', '토요일이나 12월 29일', '12월 28일 아니면 내일']) {
    const either = await reply('cake', `${when} 3시에 딸기 케이크 1호 하나요`);
    assert.deepEqual([either.quote, either.why.some(w => w.startsWith('날짜를 하나로 읽지 못했습니다'))], [null, true], when);
  }
  assert.equal((await reply('cake', '12월 29일 화요일 3시에 딸기 케이크 1호 하나요')).quote?.label, '딸기 케이크 1호, 12월 29일 화요일 오후 3시');
});

test('시각을 여럿 말씀하셨으면 받거나 부탁하는 말의 시각으로 읽고, 다른 시각을 물으신 말은 답하지 않은 말로 보인다', async () => {
  const cake = '딸기 케이크 1호 하나', gift = '답례 쿠키 세트 50개';
  for (const [shop, text, when, open] of [
    ['cake', `26일 3시에 찾으러 갈게요 5시에 파티예요 ${cake}요`, '오후 3시'],
    ['cookie', `토요일 두 시 결혼식이라 열한 시까지 ${gift} 받을 수 있을까요?`, '오전 11시', []],
    ['flower', '26일 6시에 장미 꽃다발 하나요. 7시에 만나기로 해서 꼭 6시까지 부탁드려요.', '오후 6시'],
    ['cake', `저는 5시에 퇴근해서 26일 6시에 찾으러 갈게요. ${cake} 부탁드려요.`, '오후 6시', []],
    ['cookie', `${gift} 26일 3시요. 전화는 6시 이후에 주세요.`, '오후 3시', ['전화는 6시 이후에 주세요.']],
    ['cake', `26일 3시에 찾으러 가는데 5시까지도 괜찮나요? ${cake}요`, '오후 3시', ['26일 3시에 찾으러 가는데 5시까지도 괜찮나요?']],
    ['cake', `원래 3시에 찾으러 가려고 했는데 26일 5시에 받을 수 있을까요? ${cake}요`, '오후 5시', []],
    ['cake', `26일 5시 파티예요. 3시요. ${cake}요.`, '오후 3시', []],
  ]) {
    const r = await reply(shop, text);
    assert.deepEqual([r.kind, r.quote?.label.endsWith(`12월 26일 토요일 ${when}`)], ['quote', true], text);
    assert.ok(r.why.includes(`받는 때를 12월 26일 토요일 ${when}로 읽었습니다.`), text);
    if (open) assert.deepEqual(r.open, open, text);
  }
  // 어느 시각이 받으실 때인지 알 수 없으면 정하지 않는다
  for (const text of [`26일 3시에 찾으러 갈게요. 아니면 5시에 찾으러 갈게요. ${cake}요`, `26일 3시요. 5시요. ${cake}요.`, `26일 3시요. 아니 5시요. ${cake}요.`]) {
    const r = await reply('cake', text);
    assert.deepEqual([r.kind, r.quote], ['ask', null], text);
  }
});

test('입금할 날, 전화한 날, 못 오시는 날, 잔칫날을 함께 적으셔도 받으실 날을 바꿔 읽지 않고, 다른 날을 물으신 말은 답하지 않은 말로 보인다', async () => {
  const others = ['1월 2일에 입금할게요.', '어제 전화드렸던 사람이에요.', '지난주 토요일에 문의드렸었어요.', '12월 31일은 안 돼요.', '크리스마스에는 못 가요.', '1월 2일까지 답 주시면 감사하겠습니다.', '내일 다시 연락드릴게요.', '12/27부터 여행 가요.', '다음 주 금요일에 이사해요.',
    '1월 3일에도 또 주문할 것 같아요.', '12월 31일 저녁 7시에 모임이 있어서요.', '27일 5시에 파티예요.', '12월 27일에 쓸 거예요.', '1월 2일 파티에 쓸 거예요.', '저는 8시에 출근해요.', '11시쯤 전화드렸어요.', '어제 4시쯤 들렀는데 문이 닫혀 있었어요.', '오늘 5시까지 답 부탁드려요.', '7시에 파티가 시작해요.'];
  for (const other of others) for (const order of ['모레 오후 2시 반에 딸기 케이크 1호 하나 찾으러 갈게요.', '딸기 케이크 1호 하나 토요일 오후 2시 반에 받을 수 있을까요?', '딸기 케이크 1호 하나 예약할게요.\n26일 오후 2시 반이요.', '토요일\n오후 2시 반\n딸기 케이크 1호 하나\n예약하고 싶어요.', '26일 오후 2시 반에 딸기 케이크 1호 하나요.']) for (const text of [`안녕하세요. ${other} ${order}`, `${order} ${other}`]) {
    const r = await reply('cake', text);
    assert.deepEqual([r.kind, r.quote?.label], ['quote', '딸기 케이크 1호, 12월 26일 토요일 오후 2시 30분'], text);
  }
  for (const [shop, text] of [['cookie', '12월 26일 오전 11시에 답례 쿠키 세트 10개요.'], ['cake', '12월 26일 오전 11시에 생일 케이크로 딸기 케이크 1호 하나요.'], ['flower', '26일 오전 11시 결혼기념일 선물 장미 꽃다발 두 개요.']]) assert.match((await reply(shop, text)).quote?.label || '', /12월 26일 토요일 오전 11시$/, text);
  const asks = await reply('cake', '토요일 3시에 딸기 케이크 1호 하나 찾으러 갈게요. 1월 2일에도 문 여시나요?');
  assert.deepEqual([asks.quote.label, asks.open], ['딸기 케이크 1호, 12월 26일 토요일 오후 3시', ['1월 2일에도 문 여시나요?']]);
  // 받으실 때는 말씀하지 않으셨다. 다른 일의 날과 시각을 그때로 읽지 않는다
  for (const [text, asksFor] of [['1월 2일에 입금할게요. 딸기 케이크 1호 하나요.', /날짜와 시각/], ['26일 5시에 파티예요. 딸기 케이크 1호 하나요.', /26일 토요일 몇 시/], ['저는 8시에 출근해요. 26일에 딸기 케이크 1호 하나 찾으러 갈게요.', /26일 토요일 몇 시/]]) {
    const r = await reply('cake', text);
    assert.equal(r.kind, 'ask', text);
    assert.match(r.text, asksFor, text);
  }
});

test('한 글에서 시각을 고쳐 말씀하셨으면 앞의 시각으로 견적을 쓰지 않고, 고친 말을 보여 드린다', async () => {
  const first = '딸기 케이크 1호 하나 12월 26일 오후 3시요.';
  for (const again of ['아 4시요', '5시가 더 좋아요', '생각해보니 5시가 좋겠어요', '아니 5시요', '죄송해요 4시요', '아니다 4시로 할게요']) {
    const r = await reply('cake', `${first} ${again}`);
    assert.deepEqual([r.kind, r.quote, r.open.includes(again)], ['ask', null, true], again);
    assert.match(r.why.join(), /시각을 하나로 읽지 못했습니다/, again);
  }
  // 찾으러 오실 때로 고쳐 말씀하셨으면 그때로 읽고 알린다
  for (const again of ['아 4시에 갈게요', '4시쯤 갈 것 같아요', '4시에 찾으러 갈게요']) {
    const r = await reply('cake', `${first} ${again}`);
    assert.deepEqual([r.quote?.label, /받는 때를 12월 26일 토요일 오후 4시로 읽었습니다/.test(r.why.join())], ['딸기 케이크 1호, 12월 26일 토요일 오후 4시', true], again);
  }
});

test('낱개나 한 되의 값만 적어 둔 상품을 다른 단위로 부르시면 그 값을 곱하지 않는다', async () => {
  for (const [shop, said] of [['bake', '쿠키 한 박스'], ['bake', '마카롱 2박스'], ['bake', '쿠키 한 봉지'], ['bake', '쿠키 한 세트'], ['bake', '쿠키 한 판'], ['cafe', '아메리카노 한 박스'], ['bake', '쿠키 두 박스랑 휘낭시에 3개'], ['bake', '쿠키랑 휘낭시에 한 박스씩'], ['tteok', '백설기 한 말'], ['tteok', '백설기 30개'], ['tteok', '꿀떡 두 박스']]) {
    const r = await reply(shop, `12월 26일 오후 3시에 ${said} 주문할게요`);
    assert.deepEqual([r.kind, r.quote], ['write', null], said);
  }
  // 이름에 묶음이 적혀 있거나 한 판이 하나인 물건은 그대로 센다
  for (const [shop, said, amount] of [['cookie', '답례 쿠키 세트 3박스', 36000], ['cake', '딸기 케이크 1호 한 판', 45000], ['tteok', '백설기 두 되', 50000], ['bake', '쿠키 30개', 30000], ['studio', '증명사진 2장', 30000]]) assert.equal((await reply(shop, `12월 26일 오후 3시에 ${said} 주문할게요`)).quote?.amount, amount, said);
});

test('가격표 이름 앞에 다른 글자가 붙은 상품은 크기가 같아도 그 값으로 견적을 쓰지 않는다', async () => {
  for (const name of ['생초코 케이크 1호', '화이트초코 케이크 1호', '민트초코 케이크 1호', '생딸기 케이크 1호', '산딸기 케이크 2호']) {
    const r = await reply('cake', `12월 26일 오후 3시에 ${name} 하나 주문할게요`);
    assert.deepEqual([r.kind, r.quote], ['price', null], name);
    assert.match(r.why.join(), new RegExp(`가격표에 「${name}」 값은? 없`), name);
  }
  assert.equal((await reply('cake', '1호로 딸기 케이크 하나요 12월 26일 오후 3시')).quote?.amount, 45000);
});

test('무엇을 적을지만 말하고 끝내신 문구도 넣고, 정하지 않으신 문구는 넣지 않는다', async () => {
  for (const [said, letter] of [['문구는 사랑해', '사랑해'], ['문구는 엄마 생신 축하드려요', '엄마 생신 축하드려요'], ['문구는 생일 축하해로 할게요', '생일 축하해'], ['문구는 「서연아 축하해」', '서연아 축하해']]) assert.match((await reply('cake', `딸기 케이크 1호 하나 12월 26일 오후 3시요. ${said}`)).text, new RegExp(`「${letter}」 문구도 함께 넣어`), said);
  for (const said of ['문구는 나중에 알려드릴게요', '문구는 아직 못 정했어요', '문구는 고민 중이에요', '문구는 없어요']) assert.doesNotMatch((await reply('cake', `딸기 케이크 1호 하나 12월 26일 오후 3시요. ${said}`)).text, /문구도 함께 넣어/, said);
});

test('규정을 함께 물으신 주문에는 견적과 규정을 같이 답하고, 다시 찾아 주신 말은 앞선 약속으로 보지 않는다', async () => {
  const both = await reply('cake', '26일 3시에 딸기 케이크 1호 하나 부탁드려요. 환불 규정이 어떻게 되나요?');
  assert.deepEqual([both.kind, both.quote.amount, both.open], ['quote', 45000, []]);
  assert.match(both.text, /취소와 환불: 사흘 전까지/);
  for (const text of ['안녕하세요. 환불 규정이 어떻게 되나요? 감사합니다.', '환불 규정 알려 주세요.']) assert.equal((await reply('cookie', text)).kind, 'fact', text);
  // 여쭌 뒤에 가게 정보만 물으셨으면 그 답을 써 둔다
  const later = await reply('cookie', '주차도 되나요?', { target: { after: after(['답례 쿠키 세트 30개 부탁드려요.']) } });
  assert.deepEqual([later.kind, /주차: 건물 뒤/.test(later.text)], ['fact', true]);
  assert.equal((await reply('cookie', '저번에도 주문했었는데 너무 좋았어요. 이번에도 답례 쿠키 세트 30개 26일 오후 3시에 될까요?')).kind, 'quote');
  // 앞 주문을 봐야 아는 글과 불편하셨던 글에는 미리 쓰지 않는다
  assert.match((await reply('cookie', '저번에도 주문했었는데 이번에도 같은 걸로 30개 부탁드려요. 26일 오후 3시요.')).why[0], /앞서 한 주문/);
  assert.match((await reply('cookie', '지난주에도 주문했는데 아직 안 왔어요. 언제 오나요?')).why[0], /불편/);
});

test('예산은 적은 금액이 그 안이면 답한 말로 보고, 넘거나 그만한 것을 찾으시는 말이면 답을 더 적으실 것으로 보인다', async () => {
  const at = '장미 꽃다발 하나 26일 오후 3시에 될까요?';
  for (const text of [`예산은 10만원 정도예요. ${at}`, `${at} 4만원대로 생각해요.`]) assert.deepEqual((await reply('flower', text)).open, [], text);
  for (const said of ['예산은 3만원 정도예요.', '5만원대로 생각하고 있어요.']) assert.deepEqual((await reply('flower', `${said} ${at}`)).open, [said], said);
});

test('넣은 주문이 되는지 물으신 토퍼는 견적에 넣고, 되는지만 물으신 토퍼는 값만 알려 드린다', async () => {
  for (const [text, amount] of [['26일 오전 11시에 딸기 케이크 3개에 토퍼 2개 추가해서 될까요?', 96000], ['26일 오전 11시에 딸기 케이크 하나에 토퍼 넣어서 가능할까요?', 33000], ['26일 오전 11시에 딸기 케이크 하나 될까요? 토퍼 추가 가능한가요?', 30000]]) assert.equal((await reply('plain', text)).quote.amount, amount, text);
});

test('상품이 아닌 말을 먼저 적으셨어도 뒤에 적으신 상품으로 읽는다', async () => {
  for (const [shop, text, amount] of [['cake', '처음 주문해 봐요. 딸기 1호 하나 26일 3시에 픽업 가능한가요?', 45000], ['cookie', '선물하려고요 쿠키 세트 3개 주문하고 싶어요. 26일 3시요.', 36000], ['cookie', '두 달 전에도 주문했었어요. 쿠키 세트 10개 26일 3시에 될까요?', 120000]]) {
    const r = await reply(shop, text);
    assert.deepEqual([r.kind, r.quote?.amount], ['quote', amount], text);
  }
  assert.deepEqual((await reply('cake', '26일 3시에 딸기 케이크 1호 하나요. 입금은 바로 할게요. 예쁘게 부탁드려요!')).open, []);
  assert.deepEqual((await reply('cake', '26일 3시에 딸기 케이크 1호 하나요. 입금할게요 계좌 알려 주세요.')).open, ['입금할게요 계좌 알려 주세요.']);
});

const PICK = '28일 3시에 딸기 케이크 1호 하나 찾으러 갈게요. ', seen = r => [...r.open, ...r.why].join(' ');
/* 글마다 답장을 지어, 바라는 대로가 아닌 글만 모은다 */
async function wrong(shop, list, bad, o) {
  const out = [];
  for (const x of list) { const say = [].concat(x)[0], r = await reply(shop, say, o); if (!r || bad(r, x)) out.push(`${say} → ${r?.quote?.label || r?.kind} ${r?.quote?.amount || ''}`); }
  return out;
}

test('문구를 사양하거나 적는 법만 말씀하신 글은 케이크에 넣지 않고, 앞말이나 조사를 섞어 옮기지도 않는다', async () => {
  const no = ['문구는 됐어요', '문구는 됐습니다', '글씨는 됐고요', '문구는 패스요', '문구는 두 줄로 부탁드려요', '글씨는 흰색으로 부탁드려요', '글씨는 필기체로 해주세요', '문구는 초코펜으로 써주세요', '문구는 제가 직접 쓸게요', '문구는 사진 참고해 주세요'];
  assert.deepEqual(await wrong('cake', no.map(say => PICK + say), r => /문구도 함께 넣어/.test(r.text) || r.quote?.amount !== 45000), []);
  for (const [say, text] of [['레터링으로 우리딸 생일축하해 써주세요', '우리딸 생일축하해'], ['레터링 문구는 생일 축하해로 부탁드려요', '생일 축하해'], ['레터링 문구로 결혼 축하해 넣어주세요', '결혼 축하해'], ['케이크 위에 "엄마 사랑해"라고 써 주세요', '엄마 사랑해'], ['생일축하해라고 써 주세요', '생일축하해']]) {
    const r = await reply('cake', PICK + say);
    assert.deepEqual([r.quote.amount, /「([^」]*)」 문구도/.exec(r.text)?.[1], r.open, /문구가 있으면/.test(r.text)], [48000, text, [], false], say);
  }
});

test('때를 말씀하신 뒤 다른 때를 물으셔도 말씀하신 때로 견적을 쓰고 그 물음은 답할 말로 보인다. 사정이나 다른 날을 곁들이셔도 날을 다시 여쭙지 않는다', async () => {
  const said = '딸기 케이크 1호 하나 예약할게요. ';
  for (const ask of ['2시도 되나요?', '5시에도 받을 수 있나요?', '29일도 되나요?', '29일은 안 되나요?', '26일은 안 될까요?']) {
    const r = await reply('cake', `${said}28일 3시요. ${ask}`);
    assert.deepEqual([r.quote?.label, r.open], ['딸기 케이크 1호, 12월 28일 월요일 오후 3시', [ask]], ask);
  }
  for (const [text, at] of [['28일 퇴근하고 5시에 찾으러 갈게요', '오후 5시'], ['28일 여행이라 11시에 찾으러 갈게요', '오전 11시'], ['28일 오전 11시에 전화드리고 3시에 찾으러 갈게요', '오후 3시'], ['29일 행사에 쓸 거라 28일 3시에 필요해요', '오후 3시']]) assert.equal((await reply('cake', said + text)).quote?.label, `딸기 케이크 1호, 12월 28일 월요일 ${at}`, text);
  // 읽지 못한 날은 손님께 되묻지 않고 사장님께 알린다
  assert.deepEqual(await wrong('cake', ['내일모레 오후 3시에 찾으러 갈게요', '낼 3시에 찾을게요'].map(say => said + say), r => /원하시는 날짜/.test(r.text) && !/날짜/.test(seen(r))), []);
  // 「이번 주말」, 「크리스마스 당일」은 읽은 날이 그날이면 답한 말이다
  assert.deepEqual((await reply('studio', '이번 주말에 가족사진 될까요? 토요일 3시요')).open, []);
  assert.deepEqual((await reply('cake', '크리스마스 당일에 픽업 가능한가요? 딸기 케이크 2호요')).open, []);
});

test('앞에서 말씀하신 크기나 수량을 바꾸셨으면 앞의 값으로 견적을 쓰지 않는다', async () => {
  for (const say of ['2호로 할게요', '2호로 부탁드려요', '2호가 낫겠어요', '2호요']) {
    assert.notEqual((await reply('cake', ['딸기 케이크 1호 하나 28일 3시요', '아 ' + say])).quote?.amount, 45000, say);
    assert.notEqual((await reply('cake', '3시요. ' + say, { target: { after: after(['딸기 케이크 1호 하나 28일이요']) } })).quote?.amount, 45000, say);
  }
  for (const say of ['35개로 할게요', '아 35개요', '5개 추가할게요', '5개 더요', '10개 줄일게요', '추가로 5개요']) assert.notEqual((await reply('cookie', '2시요. ' + say, { target: { after: after(['답례 쿠키 세트 30개 1월 5일이요']) } })).quote?.amount, 360000, say);
});

test('답장에 답이 없는 물음은 답할 말로 보이고, 답장으로 풀린 물음과 인사는 보이지 않는다', async () => {
  const asks = ['1호는 몇 명이 먹을 수 있나요?', '언제까지 먹을 수 있나요?', '당일 제작인가요?', '제가 뭘 준비하면 되나요?', '받을 때 확인할 수 있나요?', '아이가 8살인데 같이 해도 괜찮을까요?', '곰팡이 심한데 괜찮아요?', '한 달 얼마예요?', '너무 달게 하지 마시고요'];
  assert.deepEqual(await wrong('cake', asks.map(say => [PICK + say, say]), (r, [, say]) => !seen(r).includes(say.slice(0, 8))), []);
  const done = ['가능한지 확인 부탁드려요', '그때 될까요?', '예약 확정 부탁드려요', '이대로 진행해 주세요', '좋은 하루 보내세요', '늦은 시간에 연락드려 죄송해요', '제가 직접 찾으러 갈게요', '선물할 거예요', '이름은 김서연입니다', '가격 알 수 있을까요?', '비용이 어느 정도 되나요?', '여자친구 줄 거예요'];
  assert.deepEqual(await wrong('cake', done.map(say => PICK + say), r => r.kind !== 'quote' || r.open.length > 0), []);
  // 가격표를 드렸으면 어떤 것이 있는지, 주문에 모자란 것을 여쭈었으면 주문하는 법도 답한 말이다
  assert.deepEqual(await wrong('cake', ['케이크 종류랑 가격 알려 주세요', '어떤 케이크 있어요?', '케이크 뭐뭐 있나요?', '케이크 얼마부터 시작하나요?', '케이크 가격 좀 알 수 있을까요?'], r => r.kind !== 'price' || r.open.length > 0), []);
  assert.deepEqual(await wrong('cake', ['딸기 케이크 1호 주문하려면 어떻게 해야 하나요?', '딸기 케이크 1호 주문 방법 알려 주세요'], r => r.kind !== 'ask' || r.open.length > 0), []);
});

test('「두 되 반」, 「12개입 2박스」, 세는 말 없이 적으신 수는 줄여 셈하지 않고, 「케익」도 케이크로 읽는다', async () => {
  const at = ' 1월 5일 오후 2시에 찾으러 갈게요';
  assert.deepEqual(await wrong('tteok', ['백설기 한 되 반', '백설기 두 되 반', '꿀떡 1kg 반'].map(say => say + at), r => r.kind === 'quote' && !/반/.test(seen(r))), []);
  assert.deepEqual(await wrong('bake', [['마카롱 12개입 2박스' + at, 4000], ['마카롱 10구 3상자' + at, 6000], ['쿠키 5개들이 4봉지' + at, 4000], ['마카롱 2박스(6구)' + at, 4000]], (r, [, low]) => r.quote?.amount === low), []);
  assert.deepEqual(await wrong('bake', ['쿠키 5 마카롱 3', '쿠키:5 / 마카롱:3', '쿠키는 5 마카롱은 3'].map(say => say + at), r => r.kind === 'quote' && r.quote.amount < 11000 && !/5/.test(seen(r))), []);
  assert.deepEqual(await wrong('cake', ['딸기케익 1호 하나 예약할게요.', '초코케익 1호 주문할게요.', '딸기케잌 2호 부탁드려요.'].map(say => say + ' 28일 3시에 찾으러 갈게요'), r => r.kind !== 'quote' || r.open.length > 0), []);
});

test('크기나 등급 한 글자로 끝나는 이름은 그 글자로 부르신 말일 때만 그 상품으로 읽는다', async () => {
  const at = ' 28일 3시요';
  for (const [shop, say, amount] of [['basket', '꽃바구니 중자 하나', 70000], ['basket', '중간 사이즈 꽃바구니 하나', 70000], ['basket', '꽃바구니 대형으로 하나', 100000], ['basket', '꽃바구니 하나요. 크기는 중이요.', 70000], ['soup', '특 갈비탕 하나요', 15000], ['soup', '갈비탕 두 개요', 24000], ['soup', '갈비탕 특인데 하나요', 15000], ['tutor', '과외 고2 하려고요', 400000], ['tutor', '중3 과외', 300000]]) {
    const r = await reply(shop, say + at);
    assert.deepEqual([r.quote?.amount, r.open], [amount, []], say);
  }
  // 「꽃바구니 중에」, 「알아보는 중」, 「과일바구니 하나」, 「상자에 담아」는 크기가 아니다
  assert.deepEqual(await wrong('basket', ['꽃바구니 중에 추천해 주세요', '꽃바구니 알아보는 중이에요', '꽃바구니 하나요', '꽃바구니 대여 되나요?', '꽃바구니 대자 하나랑 소자 하나요', '꽃바구니 상자에 담아 주세요'].map(say => say + at), r => r.kind === 'quote'), []);
  assert.deepEqual(await wrong('tutor', ['과외 중인데요', '과외 상담 중이에요', '과외 고1이랑 중2 둘 다요', '과외 중간고사 대비요'].map(say => say + at), r => r.kind === 'quote'), []);
  // 가격표에 없는 크기는 있는 값으로 적지 않고, 크기를 꾸며 부르신 말은 보인다
  assert.deepEqual(await wrong('flower', ['장미 꽃다발 대형으로 하나', '장미 꽃다발 특 하나', '미니 장미 꽃다발 하나'].map(say => say + at), r => r.kind === 'quote'), []);
  assert.deepEqual((await reply('cake', '큰 딸기 케이크 1호 하나 28일 3시요')).open, ['큰 딸기 케이크 1호 하나 28일 3시요']);
  assert.deepEqual((await reply('nail', '손 케어 만들기 하나 28일 3시요')).open.length, 1);
});

test('야간처럼 때에 따라 붙는 값은 더하지 않고 알리며, 손님께 함께 원하시는지 여쭙지 않는다', async () => {
  for (const [say, fee] of [['28일 저녁 6시 반에', '야간 추가금 30,000원'], ['28일 월요일 3시에', '']]) {
    const r = await reply('weekend', `가족사진 ${say} 찍고 싶어요`);
    assert.deepEqual([r.quote?.amount, r.why.filter(x => /더하지 않았습니다/.test(x)), /더해집니다/.test(r.text)], [250000, fee ? [`가격표의 「${fee}」 값은 더하지 않았습니다. 더 받으시려면 금액을 고쳐 보내 주세요.`] : [], false], say);
  }
});

test('맡기는 일을 하는 곳이 아니면 납품일과 수정 횟수를 여쭙지 않는다', async () => {
  const t = { kind: 'quote', replyDraft: '안녕하세요. 견적을 준비하고 있습니다. 희망 납품일과 원하시는 수정 횟수를 알려주시면 금액과 함께 회신드리겠습니다.' };
  const cake = await reply('cake', '마카롱 12개 세트 얼마인가요? 28일에 받고 싶어요', { t });
  assert.deepEqual([/수정 횟수|납품일/.test(cake.text), cake.need], [false, 'price']);
  assert.match((await reply('design', '포스터 디자인 견적 문의드려요', { t })).text, /수정 횟수를 알려주시면/);
});

test('거절이 아닌 「하지 마시고」에는 답장을 쓰고, 못 오신다는 글에는 앞선 약속을 맞춰 보시게 한다', async () => {
  for (const say of ['전화는 하지 마시고 문자로 주세요', '걱정하지 마세요', '환불 규정도 알려 주세요']) assert.equal((await reply('cake', PICK + say)).quote?.amount, 45000, say);
  assert.match((await reply('cake', PICK + '주문하지 마세요')).why[0], /취소나 거절/);
  for (const say of ['딸기 케이크 1호는 못 갈 것 같아요', '28일에 못 가게 됐어요. 딸기 케이크 1호요', '딸기 케이크 1호 늦을 것 같아요']) assert.match((await reply('cake', say)).why[0], /앞서 한 약속/, say);
  assert.deepEqual((await reply('cake', PICK + '초는 안 주셔도 돼요')).open, []);
});

/* 가격표와 손님 글에 바라는 금액을 적어 두고 다른 것만 모은다. 0은 견적을 쓰지 않는 것이다 */
async function off(industry, pricing, list) {
  const out = [];
  SHOPS.now = { brandName: '견본 가게', industry, products: pricing.split('; ').map(x => x.replace(/\s*[\d,]+원$/, '')).join(', '), pricing, hours: HOURS };
  for (const [say, want] of list) { const got = (await reply('now', say)).quote?.amount || 0; if (got !== want) out.push(`${say} → ${got}`); }
  return out;
}

test('한 분의 값으로 적은 상품은 말씀하신 사람 수만큼 셈하고, 몇 분인지 또렷하지 않으면 비워 둔다', async () => {
  const at = list => list.map(([say, want]) => [`28일 오후 2시에 ${say}`, want]);
  assert.deepEqual(await off('클래스', '원데이클래스 1인 55,000원', at([['원데이클래스 두 명이요', 110000], ['원데이클래스 3명이서 갈게요', 165000], ['원데이클래스 2인 예약할게요', 110000], ['원데이클래스 저 혼자 갈게요', 55000], ['원데이클래스 둘이서 가고 싶어요', 110000], ['원데이클래스 친구랑 같이 하고 싶어요', 0], ['원데이클래스 커플로 가능할까요?', 0]])), []);
  assert.deepEqual(await off('클래스', '원데이클래스 1인 55,000원; 2인 100,000원', at([['원데이클래스 두 명이요', 0]])), []);
  assert.deepEqual(await off('사진관', '가족사진 4인 250,000원', at([['가족사진 4명이요', 250000], ['가족사진 5명이요', 0], ['가족사진 8명이요', 0]])), []);
  assert.deepEqual(await off('네일샵', '젤네일 50,000원', at([['젤네일 두 분 예약이요', 100000], ['젤네일 예약할게요', 50000], ['젤네일 열 개 다 해주세요', 50000]])), []);
  assert.deepEqual(await off('미용실', '남성 커트 20,000원; 여성 커트 30,000원', at([['남성 커트 2명 여성 커트 1명이요', 70000], ['남자 커트 예약돼요?', 20000], ['여자 커트 두 명이요', 60000]])), []);
  // 사람 수대로 받는지 알 수 없는 가게에는 한 건 값으로 적었다고 알린다
  SHOPS.now = { ...SHOPS.studio, pricing: '가족사진 250,000원; 증명사진 30,000원' };
  assert.match(seen(await reply('now', '28일 2시에 가족사진 4명이랑 증명사진 2명이요')), /인원\(4명, 2명\)은 셈에 넣지 않고/);
});

test('이름 없이 크기나 수만 적은 가격표의 줄은 다른 상품의 값과 더하지 않고, 세트로만 파는 것을 낱개로 부르셔도 그 수만큼 곱하지 않는다', async () => {
  const at = list => list.map(([say, want]) => [`28일 3시에 ${say}`, want]);
  assert.deepEqual(await off('베이커리', '쿠키 1,000원; 10개 9,000원', at([['쿠키 10개요', 0], ['쿠키 12개요', 0], ['쿠키 5개요', 5000]])), []);
  assert.deepEqual(await off('케이크 공방', '딸기 케이크 1호 45,000원; 2호 55,000원', at([['딸기 케이크 2호 하나요', 55000], ['딸기 케이크 1호 하나요', 45000]])), []);
  assert.deepEqual(await off('답례품 공방', '마카롱 세트 20,000원; 쿠키 2,000원', at([['마카롱 20개요', 0], ['마카롱 20개랑 쿠키 10개요', 0], ['마카롱 세트 2개랑 쿠키 10개요', 60000], ['마카롱 세트 20개요', 400000]])), []);
});

test('맡기실 물건의 수는 세고, 나이와 갈아입으실 옷과 시안의 수는 세지 않는다', async () => {
  const at = list => list.map(([say, want]) => [`28일 2시에 ${say}`, want]);
  assert.deepEqual(await off('청소', '에어컨 청소 80,000원', at([['에어컨 2대 청소요', 160000], ['에어컨 청소 3대 부탁드려요', 240000], ['에어컨 청소요. 차 2대 주차 되나요?', 80000]])), []);
  assert.deepEqual(await off('애견미용', '소형견 미용 40,000원', at([['소형견 미용 2마리요', 80000]])), []);
  assert.deepEqual(await off('꽃집', '장미 꽃다발 35,000원', at([['장미 꽃다발이요 50대 어머니께 드릴 거예요', 35000], ['장미 꽃다발 두 개요 저희 엄마가 60대세요', 70000]])), []);
  assert.deepEqual(await off('사진관', '프로필 150,000원', at([['프로필 촬영 2벌 갈아입어도 되나요?', 150000], ['프로필 촬영이요. 옷 두 벌 챙겨 갈게요', 150000]])), []);
  assert.deepEqual(await off('단체복', '티셔츠 12,000원', at([['티셔츠 10벌 입을 건데 견적 부탁드려요', 120000]])), []);
  // 인쇄와 디자인의 「28일까지」에는 몇 시인지 되묻지 않는다
  assert.deepEqual(await off('인쇄', '명함 200장 15,000원; 현수막 40,000원', [['명함 200장 28일까지 부탁드려요', 15000], ['현수막 3장 28일까지요', 120000]]), []);
  assert.deepEqual(await off('디자인', '로고 디자인 300,000원; 상세페이지 200,000원', [['로고 디자인 시안 3개 28일까지 부탁드려요', 300000], ['상세페이지 2건 28일까지 부탁드려요', 400000]]), []);
});

test('자리를 빌려주는 가게는 사람 수를 수량으로 세지 않고, 한 시간과 하룻밤의 값은 말씀하신 만큼 곱한다', async () => {
  const at = list => list.map(([say, want]) => [`1월 4일 3시에 ${say}`, want]);
  assert.deepEqual(await off('파티룸', '2시간 60,000원; 4시간 100,000원', at([['4시간 8명이요', 100000], ['2시간 여섯 명 되나요?', 60000]])), []);
  assert.deepEqual(await off('공간 대여', '연습실 1시간 15,000원; 회의실 1시간 30,000원', at([['회의실 1시간 10명이요', 30000], ['회의실 두 시간이요', 60000], ['회의실 2시간 10명이요', 60000], ['회의실 3시간 가능할까요?', 90000], ['회의실 1시간이요. 2시간 걸려서 갈 거예요', 30000]])), []);
  assert.deepEqual(await off('펜션', '오션뷰 150,000원; 마운틴뷰 120,000원', at([['오션뷰 1박 4명이요', 150000], ['오션뷰 네 명이요', 150000]])), []);
  assert.deepEqual(await off('펜션', '가족룸 1박 180,000원; 커플룸 1박 110,000원', at([['가족룸 1박 어른 4명 아이 2명이요', 180000], ['커플룸 2박 두 명이요', 220000]])), []);
  // 한 분 값으로 적어 둔 자리는 말씀하신 사람 수만큼이고, 「3시간 60,000원」처럼 묶어 둔 값은 나누거나 곱하지 않는다
  assert.deepEqual(await off('게스트하우스', '도미토리 1인 30,000원; 2인실 80,000원', at([['도미토리 3명이요', 90000], ['2인실 2명이요', 80000]])), []);
  assert.deepEqual(await off('청소', '원룸 3시간 60,000원; 투룸 4시간 90,000원', at([['원룸 5시간이요', 0], ['원룸 6시간이요', 0]])), []);
  // 「2박」의 값을 알 수 없으면 하룻밤 값으로 넘기지 않고 보인다
  SHOPS.now = { brandName: '견본 가게', industry: '펜션', products: '오션뷰, 마운틴뷰', pricing: '오션뷰 150,000원; 마운틴뷰 120,000원', hours: HOURS };
  assert.match(seen(await reply('now', '1월 4일 3시에 오션뷰 2박이요')), /2박/);
});

test('요일마다 값이 다른 가게면 받는 날의 값으로 쓰고, 그날의 값을 모르면 평소 값으로 쓰지 않고 여쭌다', async () => {
  const at = (when, list) => list.map(([say, want]) => [`${when} 2시에 ${say}`, want]), SAT = '1월 9일', TUE = '1월 5일', now = pricing => { SHOPS.now = { brandName: '견본 가게', industry: '사진관', products: '가족사진, 프로필', pricing, hours: HOURS }; };
  const EACH = '가족사진 250,000원; 주말 가족사진 300,000원; 프로필 150,000원', BOTH = '평일 가족사진 250,000원; 주말 가족사진 300,000원; 프로필 150,000원';
  assert.deepEqual(await off('사진관', EACH, [...at(SAT, [['가족사진이요', 300000], ['가족사진 네 명이요', 300000], ['프로필 부탁드려요', 150000], ['가족사진이랑 프로필 둘 다요', 450000]]), ...at(TUE, [['가족사진이요', 250000]]), ['1월 1일 2시에 가족사진이요', 300000]]), []);
  assert.deepEqual(await off('사진관', BOTH, [...at(SAT, [['가족사진이요', 300000]]), ...at(TUE, [['가족사진이요', 250000], ['가족사진이요. 주말은 안 돼요', 250000]])]), []);
  assert.deepEqual(await off('미용실', '커트 20,000원; 주말 커트 25,000원; 펌 80,000원', [...at(SAT, [['커트 두 명이요', 50000], ['커트랑 펌이요', 105000]]), ...at(TUE, [['커트 두 명이요', 40000]])]), []);
  now(EACH);
  const sat = await reply('now', '1월 9일 2시에 가족사진이요');
  assert.deepEqual([sat.open, sat.why[0]], [[], '받는 날의 값은 가격표의 「주말 가족사진」 값으로 적었습니다.']);
  // 어느 날인지 모르면 다른 요일의 값도 함께 알린다. 요일을 말씀하셨으면 그 값만 적는다
  assert.deepEqual(lines(await reply('now', '가족사진 얼마예요?')).slice(1, 3), ['가족사진은 250,000원입니다.', '주말 가족사진은 300,000원입니다.']);
  assert.deepEqual(lines(await reply('now', '주말에 가족사진 얼마예요?')).slice(1, -1), ['주말 가족사진은 300,000원입니다.']);
  // 다른 상품과 함께 물으셔도 두 값을 한 번씩만 적는다
  for (const say of ['가족사진이랑 프로필 얼마예요?', '프로필이랑 가족사진 가격 알려 주세요', '가족사진하고 프로필 가격이 궁금해요', '주말이나 평일 가족사진 가격 알려주세요', '평일 가족사진은 얼마예요?']) {
    const { text } = await reply('now', say);
    assert.deepEqual([text.split('250,000원').length, text.split('300,000원').length], [2, 2], say);
  }
  // 쉬는 날이라 다른 날을 여쭐 때도 두 값을 알린다
  assert.match((await reply('now', '일요일 2시에 가족사진 되나요? 얼마예요?')).text, /주말 가족사진은 300,000원입니다\.\n가족사진은 250,000원입니다\.\n말씀하신 12월 27일 일요일은 쉬는 날입니다/);
  // 평일의 날에 「주말 가족사진」이라고 적으셨으면 적으신 대로 두고 알린다
  const mixed = await reply('now', '1월 5일 2시에 주말 가족사진 예약할게요');
  assert.deepEqual([mixed.quote.amount, mixed.why[0]], [300000, '「주말 가족사진」은 받는 날의 상품이 아닌 것 같습니다. 받는 날과 상품을 한 번 더 봐 주세요.']);
  now(BOTH);
  assert.deepEqual((await reply('now', '1월 9일 2시요', { target: { after: after(['가족사진 얼마예요?']) } })).quote?.amount, 300000);

  // 얼마가 더 붙는지는 적어 두셨어도 셈은 사장님이 하신다. 값을 적어 주시면 그 값으로 쓴다
  const say = '26일 토요일 3시에 가족사진 찍고 싶어요', ask = await reply('weekend', say), told = await reply('weekend', say, { target: { mine: { text: '', price: 300000, late: false } } });
  assert.deepEqual([ask.quote, ask.text, ask.need, ask.item, ask.why], [null, '', 'price', '가족사진', ['가격표의 「주말 추가금 50,000원」에 따라 받는 날의 값이 달라 견적을 미리 쓰지 않았습니다.']]);
  assert.deepEqual([told.quote.amount, told.why.filter(x => /주말 추가금/.test(x))], [300000, []]);
  assert.match(seen(await reply('weekend', '가족사진 얼마예요?')), /요일에 따라 더 받는 값이 있지만 적지 않았습니다/);
  // 그날은 쉬는 날이라 다른 날을 여쭐 때는 값을 몰라도 답장을 쓴다. 물으신 값은 답하지 못한 말로 보인다
  const shut = await reply('weekend', '일요일 2시에 가족사진 되나요? 얼마예요?');
  assert.deepEqual([shut.kind, /원/.test(shut.text), shut.open], ['offer', false, ['얼마예요?']]);
});

test('값만 물으신 상품은 견적에 넣지 않고 값만 알리며, 케이크와 함께 낱개를 찾으시면 케이크는 하나로 읽는다', async () => {
  const at = list => list.map(([say, want]) => [`1월 5일 2시에 ${say}`, want]);
  assert.deepEqual(await off('사진관', '가족사진 250,000원; 프로필 150,000원', at([['프로필 부탁드려요. 가족사진은 얼마예요?', 150000], ['프로필 예약하려고 하는데 가족사진은 얼마예요?', 150000], ['프로필 견적 부탁드려요. 가족사진은요?', 150000], ['가족사진이랑 프로필 얼마예요?', 400000], ['가족사진 프로필 둘 다 하면 얼마예요?', 400000]])), []);
  const CAKES = '딸기 케이크 1호 45,000원; 초코 케이크 1호 48,000원; 마카롱 3,000원; 쿠키 2,000원; 미니 케이크 9,000원';
  assert.deepEqual(await off('케이크 공방', CAKES, at([['딸기 케이크 1호 하나 부탁드려요. 초코 케이크 1호는 얼마예요?', 45000], ['마카롱 10개 할게요. 딸기 케이크 1호 가격도 궁금해요', 30000], ['마카롱 10개 할게요. 딸기 케이크 1호도 할게요', 75000],
    ['딸기 케이크 1호랑 마카롱 5개요', 60000], ['쿠키 10개, 마카롱 5개, 딸기 케이크 1호요', 80000], ['쿠키랑 마카롱 5개요', 0], ['딸기 케이크 1호랑 초코 케이크 1호 2개요', 0], ['미니 케이크랑 마카롱 4개요', 0]])), []);
  SHOPS.now = { brandName: '몽글 케이크', industry: '케이크 공방', products: '딸기 케이크 1호, 마카롱', pricing: CAKES, hours: HOURS };
  const two = await reply('now', '1월 5일 2시에 딸기 케이크 1호 하나요. 마카롱은요?');
  assert.deepEqual([lines(two)[2], two.open], ['마카롱은 3,000원입니다.', []]);
  // 몇 개인지 정하지 못한 상품은 값과 함께 수량까지 여쭙는다
  assert.match((await reply('now', '1월 5일 2시에 쿠키랑 마카롱 얼마예요? 하나는 선물이에요')).text, /쿠키 2,000원\n마카롱 3,000원\n.*상품과 수량을 알려 주세요\./s);
});

test('토퍼는 말리거나 값만 물으셨으면 더하지 않고, 넣어 달라고 하신 수만큼만 더한다', async () => {
  const at = list => list.map(([say, want]) => [`28일 3시에 딸기 케이크 하나요. ${say}`, want]);
  assert.deepEqual(await wrong('plain', at([['토퍼는 넣지 말아주세요', 30000], ['토퍼 필요 없어요', 30000], ['토퍼는 제가 가져갈게요', 30000], ['토퍼 추가하면 얼마예요?', 30000], ['토퍼 추가 비용이 궁금해요', 30000], ['토퍼 추가 금액 알려주세요', 30000],
    ['토퍼도 추가하고 가격 알려 주세요', 33000], ['토퍼까지 해서 얼마예요?', 33000], ['토퍼 두 개만 꽂아 주세요', 36000], ['토퍼는 하나만 추가해 주세요', 33000], ['토퍼도 하나요', 33000], ['토퍼도 하나요?', 30000]]), (r, [, want]) => r.quote?.amount !== want), []);
  // 더한 부탁은 답한 말이고, 손수 가져오신다는 말은 보내기 전에 보시게만 한다. 꽂아 드리는지 물으신 말은 답할 말이다
  assert.deepEqual((await reply('plain', '28일 3시에 딸기 케이크 하나요. 토퍼 두 개 넣어 주세요')).open, []);
  for (const [say, ask] of [['토퍼는 제가 가져갈게요', false], ['토퍼는 직접 꽂을게요', false], ['토퍼 제가 가져갈 건데 꽂아 주실 수 있나요?', true]]) {
    const r = await reply('plain', `28일 3시에 딸기 케이크 하나요. ${say}`);
    assert.deepEqual([r.quote?.amount, r.open, r.why.join().includes(say)], [30000, ask ? [say] : [], !ask], say);
  }
});

test('사진관에서 말씀하신 인원과 본인을 뺀 인원은 값에 곱하지 않고 보인다', async () => {
  for (const [said, asked] of [['28일 3시에 가족사진이요. 4명입니다'], [['가족사진 찍고 싶어요 28일 3시요', '4명입니다']], ['28일 3시요. 4명입니다', '가족사진 찍고 싶어요'], ['4명이에요', '가족사진 28일 3시에 되나요?']]) {
    const r = await reply('studio', said, asked ? { target: { after: after([asked]) } } : {});
    assert.deepEqual([r.quote?.amount, /인원\(4명\)/.test(r.why.join())], [250000, true], String(said));
  }
  // 세는 말 없이 적으셔도 같은 인원이다. 그렇게 알렸으니 답할 말로 또 보이지 않는다
  for (const [say, n] of [['저희 둘이요', 2], ['셋이요', 3], ['총 넷이에요', 4], ['부모님이랑 저 셋이요', 3], ['저희 식구 넷이에요', 4]]) {
    const r = await reply('studio', `28일 3시에 가족사진 예약할게요. ${say}`);
    assert.deepEqual([r.quote?.amount, r.open, r.why.filter(w => w.includes(`인원(${n}명)`)).length, r.why.join().includes(say)], [250000, [], 1, false], say);
  }
  assert.deepEqual(await wrong('nail', [['저희 3명이요', 150000], ['저 포함 3명이요', 150000], ['두 분 예약할게요', 100000], ['친구랑 둘이서요', 100000]].map(([say, want]) => [`28일 3시에 젤네일 ${say}`, want]), (r, [, want]) => r.quote?.amount !== want), []);
  // 몇 분의 값인지 흐리면 견적으로 적지 않고, 한 분 값을 알리며 몇 분이신지 여쭙는다
  for (const say of ['저 외 2명이요', '친구 2명이랑 갈게요', '친구 3명과 함께 갈게요', '친구도 같이 할게요', '친구 두 명 더 있어요', '한 명 더 갈게요', '저랑 친구요', '엄마 것도 부탁드려요']) {
    const r = await reply('nail', `28일 3시에 젤네일 예약할게요. ${say}`);
    assert.deepEqual([r.kind, r.quote, /젤네일은 50,000원입니다/.test(r.text), /몇 분 예약하실지/.test(r.text)], ['ask', null, true, true], say);
  }
  // 가게에 계신 분의 수는 오시는 분의 수가 아니다
  for (const say of ['선생님 2명이신가요?', '선생님이 두 분이신가요?', '디자이너 2명 계신가요?', '선생님 두 분이 같이 해 주시나요?']) {
    const r = await reply('nail', `28일 3시에 젤네일 예약할게요. ${say}`);
    assert.deepEqual([r.quote?.amount, r.open], [50000, [say]], say);
  }
  assert.deepEqual(await off('원데이클래스', '향수 클래스 1인 55,000원', [['28일 3시에 향수 클래스 선생님 10명이요', 550000], ['28일 3시에 향수 클래스 2명이서 갈게요', 110000], ['28일 3시에 향수 클래스 아이 2명이요', 110000], ['28일 3시에 향수 클래스 직원 10명이요', 550000], ['28일 3시에 향수 클래스 친구들 4명이서 갈게요', 220000], ['28일 3시에 향수 클래스 세 분 예약할게요', 165000], ['28일 3시에 향수 클래스 저랑 친구 1명이요', 0], ['28일 3시에 향수 클래스 예약할게요. 저 외 2명이요', 0], ['28일 3시에 향수 클래스 예약할게요. 친구 2명이랑 갈게요', 0]]), []);
  // 함께 받으실 분을 따로 말씀하셨으면 그 말을 보인다
  for (const say of ['28일 3시에 젤네일이요. 제 친구도 젤네일이요', '28일 3시에 젤네일 저 하나 친구 하나요']) assert.match((await reply('nail', say)).open.join(), /친구/, say);
  // 어른과 아이를 나눠 적으셨으면 모두 알린다
  assert.match((await reply('studio', '28일 3시에 가족사진 찍고 싶어요. 어른 4명 아이 2명이에요')).why.join(), /인원\(4명, 2명\)/);
});

test('여쭌 뒤에 다른 수나 양을 말씀하셨으면 앞의 것으로 견적을 쓰지 않는다', async () => {
  const later = (asked, said, shop = 'cake') => reply(shop, said, { target: { after: after([asked]) } });
  for (const [asked, said, shop] of [['딸기 케이크 1호 하나 가능한가요?', '28일 3시요. 2개로 할게요'], ['딸기 케이크 1호 하나 가능한가요?', '28일 3시에 두 개요'], ['딸기 케이크 1호 하나 가능한가요?', '세 개 주세요. 28일 3시요'], ['쿠키 10개 주문하고 싶어요', '28일 3시요. 스무 개로 해 주세요', 'bake']])
    assert.equal((await later(asked, said, shop)).quote, null, said);
  // 같은 수를 되풀이하셨거나 함께 넣을 것의 수면 그대로 쓴다
  for (const [said, amount] of [['28일 3시요. 하나요', 45000], ['28일 3시요. 초는 3개요', 45000]]) assert.equal((await later('딸기 케이크 1호 하나 가능한가요?', said)).quote?.amount, amount, said);
  // 무게와 되로 파는 떡은 새로 말씀하신 만큼으로 다시 셈한다
  for (const [asked, said, amount] of [['꿀떡 1kg 얼마예요?', '28일 11시요. 3kg요', 54000], ['백설기 한 되 얼마예요?', '28일 11시요. 세 되로 할게요', 75000]]) assert.equal((await later(asked, said, 'tteok')).quote?.amount, amount, said);
});

test('늦을 때의 시각은 약속하지 않고, 안 된다고 하신 것이 그날의 한때뿐이면 날을 다시 여쭙지 않는다', async () => {
  for (const say of ['늦으면 4시쯤 갈게요', '차가 막히면 4시에 도착할 수도 있어요']) {
    const r = await reply('cake', `28일 3시에 딸기 케이크 1호 하나요. ${say}`);
    assert.deepEqual([r.quote.label, r.open, seen(r).includes(say)], ['딸기 케이크 1호, 12월 28일 월요일 오후 3시', [], true]);
  }
  assert.deepEqual(await wrong('cake', ['늦어도 4시까지는 갈게요', '늦어도 4시 전에는 갈게요', '조금 늦을 수도 있는데 4시까지는 갈게요', '늦을 것 같으면 4시에 갈게요', '혹시 늦더라도 4시까지는 갈게요', '차 막히면 4시요'].map(say => `28일 3시에 딸기 케이크 1호 하나요. ${say}`), r => r.quote && !/오후 3시$/.test(r.quote.label)), []);
  for (const [say, when] of [['28일 오전은 안 되고 오후 3시요', '12월 28일 월요일 오후 3시'], ['28일 2시는 안 되고 3시에 갈게요', '12월 28일 월요일 오후 3시'], ['28일은 안 되고 29일 3시에 갈게요', '12월 29일 화요일 오후 3시']])
    assert.equal((await reply('cake', `딸기 케이크 1호 하나 부탁드려요. ${say}`)).quote?.label, `딸기 케이크 1호, ${when}`, say);
  // 숫자로만 적으신 날도 견적에 쓴 그날이면 답한 말이다
  for (const say of ['1/4 오후 5시', '12.28 오후 3시']) assert.deepEqual((await reply('cake', `${say}에 딸기 케이크 1호 하나 부탁드려요`)).open, [], say);
});

test('케이크 문구에 붙은 손님의 말끝과 이어 하신 다른 부탁은 옮기지 않는다', async () => {
  const out = [];
  for (const [say, want] of [['생일 축하해로요', '생일 축하해'], ['엄마 사랑해로요', '엄마 사랑해'], ['Happy Birthday로요', 'Happy Birthday'], ['생일 축하해만 넣어 주세요', '생일 축하해'], ['사랑해 여보 이렇게 넣어 주세요', '사랑해 여보'], ['지은아 생일 축하해 라고요', '지은아 생일 축하해'], ['생일 축하해 정도면 돼요', '생일 축하해'], ['사랑해 이렇게요', '사랑해'], ['축하합니다로요', '축하합니다'], ['결혼 축하해로요!', '결혼 축하해'], ['생일 축하해로 부탁드려요', '생일 축하해'],
    ['생일 축하해이고 초는 3개요', '생일 축하해'], ['사랑하고 고마워요', '사랑하고 고마워요'], ['축하해 초은아', '축하해 초은아'], ['우리 서로 사랑하자', '우리 서로 사랑하자']]) {
    const r = await reply('cake', `${PICK}문구는 ${say}`), put = /「([^」]*)」 문구도/.exec(r.text)?.[1];
    if (put !== want || r.quote?.amount !== 48000 || (/초는/.test(say) ? !seen(r).includes('초는 3개요') : r.open.length)) out.push(`${say} → ${put} ${r.open}`);
  }
  assert.deepEqual(out, []);
});

test('답장이 답하지 않은 말은 보이고, 다 답한 말은 말끝이 어떻든 답하지 않은 말로 보이지 않는다', async () => {
  const O = '28일 3시에 딸기 케이크 1호 하나 부탁드려요. ', hidden = [], shown = [];
  for (const say of ['집으로 보내주실 수 있나요?', '아이랑 같이 가도 되나요?', '같이 만들 수 있나요?', '제가 만들어도 되나요?', '4만원에 해주세요', '4만원으로 부탁드려요', '3만원에 부탁드립니다', '포장해서 부탁드려요', '학교로 보내 주세요']) if (!seen(await reply('cake', O + say)).includes(say)) hidden.push(say);
  for (const [shop, say, kind = 'quote'] of [['cake', O + '안 될까요?'], ['cake', O + '될까요ㅠㅠ'], ['cake', O + '매장에서 픽업할게요'], ['cake', '28일 3시 반 딸기 케이크 1호 하나요'], ['bake', '28일 3시에 마카롱이랑 쿠키 10개씩 부탁드려요'], ['bake', '28일 3시에 마카롱과 쿠키 각각 10개 부탁드려요'], ['nail', '28일 3시에 젤네일이랑 손 케어 예약할게요'],
    ['bake', '28일 3시에 결혼식 답례품으로 쓸 쿠키 30개 주문하려고요'], ['bake', '28일 3시에 직원들 나눠 줄 쿠키 30개 부탁드려요'], ['bake', '28일 3시에 쿠키 맛있다고 해서 20개 될까요?'], ['bake', '28일 3시에 쿠키 1000원짜리 12개 주문할게요'], ['bake', '28일 3시에 쿠키 천원짜리 12개 될까요?'], ['bake', '28일 3시에 쿠키 아이들 간식으로 먹일 거라 30개 정도 필요한데 가능할까요'], ['tteok', '28일 3시에 꿀떡 행사에 쓸 3kg 될까요?'], ['tteok', '28일 3시에 백설기 필요해서요 두 되 부탁드려요'],
    ['cake', '일요일에도 여나요?', 'fact'], ['cake', '월요일에 쉬나요?', 'fact'], ['cake', '주말에도 여시나요?', 'fact']]) { const r = await reply(shop, say); if (r.open.length || r.kind !== kind) shown.push(`${say} → ${r.kind} ${r.open}`); }
  assert.deepEqual([hidden, shown], [[], []]);
  for (const say of ['아이도 되나요?', '남자친구도 가능한가요?', '아이도 받을 수 있나요?']) assert.deepEqual((await reply('nail', `28일 3시에 젤네일 예약할게요. ${say}`)).open, [say]);
  // 값을 깎아 달라는 말은 금액이 비슷해도 예산이 아니라 답하실 말이다
  assert.deepEqual((await reply('bake', '28일 3시에 쿠키 10개 주문할게요. 9천원에 해 주세요')).open, ['9천원에 해 주세요']);
  // 초의 수와 나눠 담을 상자의 수는 상품의 수가 아니다. 그 부탁은 보인다
  for (const [shop, say, amount] of [['cake', '28일 3시에 딸기 케이크 1호 하나요. 초는 큰 거 5개 작은 거 3개요', 45000], ['cookie', '28일 3시에 휘낭시에 20개요. 두 상자로 나눠 주세요', 70000], ['cookie', '28일 3시에 휘낭시에 두 상자로 나눠 주세요', 0], ['tteok', '28일 11시에 꿀떡 2kg요. 두 상자로 나눠 주세요', 36000]]) {
    const r = await reply(shop, say);
    assert.deepEqual([r.quote?.amount || 0, !amount || /나눠|초는/.test(r.open.join())], [amount, true], say);
  }
  // 날과 시각 뒤에 적으신 「하나요」는 수다. 그날 여는지 물으신 것이 아니다
  for (const [shop, say] of [['cake', '28일 3시 케이크 하나요'], ['bake', '토요일 3시 쿠키 하나요'], ['flower', '크리스마스에 꽃다발 하나요']]) assert.doesNotMatch((await reply(shop, say)).text, /영업시간은/, say);
});

test('넣지 않겠다고 하신 말은 주문을 그만두신다는 말도 답할 말도 아니고, 이어 하신 부탁은 답할 말로 보인다', async () => {
  const O = '28일 3시에 딸기 케이크 1호 하나요. ', out = [];
  for (const say of ['토퍼는 안 할게요', '레터링은 안 할게요', '배달은 안 할게요 직접 찾으러 갈게요', '토퍼 넣지 말아주세요', '토퍼는 추가하지 말아 주세요', '토퍼 안 넣어주셔도 돼요', '초는 안 주셔도 돼요']) {
    const r = await reply('cake', O + say);
    if (r.quote?.amount !== 45000 || r.open.length || /레터링 값/.test(seen(r))) out.push(`${say} → ${r.quote?.amount} ${seen(r)}`);
  }
  for (const [say, amount] of [['배달은 안 하시나요?', 45000], ['포장은 필요 없고 초 3개 넣어 주세요', 45000], ['초 3개 넣어 주시고 포장은 필요 없어요', 45000]]) {
    const r = await reply('cake', O + say);
    if (r.quote?.amount !== amount || !r.open.join().includes(say)) out.push(`${say} → ${r.quote?.amount} ${seen(r)}`);
  }
  for (const say of ['28일 3시에 딸기 케이크 1호 하나 주문했는데 안 할게요', '28일 3시에 딸기 케이크 1호 하나 하려다가 그냥 안 할게요']) if ((await reply('cake', say)).quote) out.push(say);
  // 크기만 부르셨으면 그 크기의 값을 모두 적고 어느 것인지 여쭌다
  const r = await reply('cake', '28일 3시에 1호로 하나 주문할게요');
  assert.deepEqual([out, r.quote, /딸기 케이크 1호/.test(r.text)], [[], null, true], r.text);
});

/* 주문에 한마디를 덧붙여 한 통으로도, 나눠서도 보내 본다. 바라는 금액과 다른 것만 모은다. 0은 견적을 쓰지 않는 것이고, 나눠 보내신 글은 비워도 된다 */
async function added(shop, base, want, list) {
  const out = [];
  for (const say of list) for (const said of [`${base}. ${say}`, [base, say]]) { const got = (await reply(shop, said))?.quote?.amount || 0; if (got !== want && (got || typeof said === 'string')) out.push(`${[].concat(said).join(' / ')} → ${got}`); }
  return out;
}

test('주문을 바꾸시는 말을 셈에 넣지 못했으면 앞의 금액으로 견적을 쓰지 않고 그 말을 까닭에 적는다', async () => {
  const ON = '28일 3시에 ', out = [];
  for (const [shop, base, list] of [
    ['nail', '젤네일 예약할게요', ['손 케어만 할게요', '손 케어로 할게요', '그냥 손 케어 할게요', '다시 보니 손 케어가 맞아요', '젤네일 말고 손 케어요', '젤네일은 다음에 할게요', '생각해 보고 연락드릴게요']],
    ['nail', '젤네일이랑 손 케어 예약할게요', ['손 케어만 할게요', '젤네일은 뺄게요', '손 케어는 다음에 할게요']],
    ['nail', '젤네일 두 명 예약할게요', ['한 명 더 갈게요', '친구는 못 간대요', '한 분은 못 오세요', '저만 갈게요', '동생도 같이 갈게요']],
    ['bake', '쿠키 10개 주문할게요', ['두 개 더 주세요', '3개 추가요', '하나 빼고요', '반만 주세요', '절반으로 줄여 주세요', '두 배로 할게요', '12개 할지 10개 할지 고민이에요', '30일에도 쿠키 10개요']],
    ['tteok', '꿀떡 2kg요', ['1kg 더 주세요', '1kg 추가요', '3kg만요', '3kg로요', '반으로 할게요']], ['tteok', '백설기 두 되요', ['한 되만요', '세 되요']],
    ['plain', '딸기 케이크 하나요', ['초코 케이크로 할게요', '아니면 초코 케이크요', '딸기 없으면 초코로 해 주세요', '친구 것도 하나요']], ['cake', '딸기 케이크 1호 하나요', ['2호만요']],
  ]) for (const say of list) for (const said of [`${ON}${base}. ${say}`, [ON + base, say]]) { const r = await reply(shop, said); if (r.quote || !r.why.length) out.push(`${[].concat(said).join(' / ')} → ${r.quote?.amount}`); }
  assert.deepEqual(out, []);
  // 무엇으로 바꾸셨는지 또렷하면 그 값으로 적는다
  assert.equal((await reply('cake', ['28일 3시에 딸기 케이크 1호 하나요', '2호로 할게요'])).quote?.amount, 55000);
  assert.match((await reply('bake', '28일 3시에 쿠키 10개 주문할게요. 반만 주세요')).why.join(), /「반만 주세요」라는 말씀을 셈에 어떻게 넣을지 정하지 못해/);
  // 처음부터 둘 가운데 하나를 고르시는 글
  assert.deepEqual(await off('케이크 공방', '딸기 케이크 30,000원; 초코 케이크 35,000원', [['28일 3시에 딸기 케이크 안 되면 초코 케이크로요', 0], ['28일 3시에 딸기 케이크나 초코 케이크 하나요', 0], ['28일 3시에 딸기 케이크 하나랑 초코 케이크 하나로 할게요', 65000]]), []);
});

test('함께 찾으신다는 말이 또렷하면 더해서 셈하고, 사양하시거나 다음으로 미루신 것은 넣지 않는다', async () => {
  const D = '28일 3시에 ';
  assert.deepEqual([
    ...await added('nail', D + '젤네일 예약할게요', 70000, ['손 케어도 할게요', '손 케어도요', '손 케어도 같이 받을게요', '손 케어 추가할게요']),
    ...await added('nail', D + '젤네일 예약할게요', 50000, ['손 케어는 안 받을게요', '손 케어는 빼고요', '손 케어는 필요 없어요', '손 케어는 다음에 받을게요', '손 케어는 지난번에 받았어요']),
    ...await added('plain', D + '딸기 케이크 하나요', 30000, ['토퍼는 사양할게요', '토퍼는 나중에 정할게요', '토퍼는 다음에 할게요', '토퍼는 넣지 마세요', '토퍼 넣을지 고민 중이에요', '토퍼는 추가할지 아직 못 정했어요', '토퍼 필요 없습니다']),
    ...await added('plain', D + '딸기 케이크 하나요', 33000, ['토퍼도 추가할게요', '토퍼도 넣어 주세요']), ...await added('plain', D + '딸기 케이크 하나요', 65000, ['초코 케이크도 하나요', '초코 케이크 하나 추가요']),
    ...await added('bake', D + '쿠키 10개 주문할게요', 20000, ['마카롱도 5개요', '마카롱 5개 추가요']),
    ...await added('studio', D + '가족사진 예약할게요', 250000, ['저희 둘이요', '셋이요', '부모님이랑 저 셋이요', '총 넷이에요', '4명이요', '둘이서 갈게요', '증명사진은 다음에 찍을게요']),
  ], []);
  SHOPS.now = { brandName: '견본 가게', industry: '사진관', products: '가족사진, 프로필', pricing: '가족사진 250,000원; 주말 가족사진 300,000원; 프로필 80,000원', hours: HOURS };
  assert.deepEqual(await added('now', D + '프로필 예약할게요', 80000, ['가족사진은 다음에 할게요', '가족사진은 지난번에 찍었어요', '가족사진은 얼마예요?']), []);
  // 「둘 다」는 앞에서 이르신 것이 모두 셈에 들었을 때만 알아들은 말이다
  for (const [shop, say, want] of [['nail', '젤네일이랑 손 케어 둘 다요', 70000], ['nail', '젤네일 하고 손 케어 둘 다 할게요', 70000], ['cake', '딸기 케이크 1호랑 초코 케이크 1호 둘 다 부탁드려요', 87000], ['nail', '젤네일 예약할게요. 둘 다요', undefined], ['cake', '딸기 케이크 1호 하나요. 둘 다 할게요', undefined]]) {
    const r = await reply(shop, D + say);
    assert.deepEqual([r.quote?.amount, want ? r.open : []], [want, []], say);
  }
  // 파는 것을 가져가신다는 말은 찾으러 오신다는 말이다
  assert.deepEqual(await added('cake', D + '딸기 케이크 1호 하나요', 45000, ['케이크는 제가 직접 가져갈게요', '케이크는 제가 찾으러 갈게요']), []);
});

test('두 분이 오신다는 말의 둘을 상품의 수로 세지 않는다. 몇 분의 값인지 흐리면 한 분 값을 알리고 여쭙거나 비워 둔다', async () => {
  const D = '28일 3시에 ', want = async (shop, list) => wrong(shop, list.map(([say, n]) => [D + say, n]), (r, [, n]) => (n === 'ask' ? r.kind !== 'ask' || !!r.quote || !/몇 분 예약하실지/.test(r.text) : (r.quote?.amount || 0) !== n));
  assert.deepEqual([
    ...await want('nail', [['저랑 엄마 젤네일 하나씩이요', 'ask'], ['나랑 언니 젤네일이요', 'ask'], ['저희 자매 젤네일이요', 'ask'], ['젤네일 모녀가 같이 받으려고요', 'ask'], ['젤네일 커플로 예약할게요', 'ask'], ['젤네일 예약할게요. 저희 부부예요', 'ask'], ['젤네일 예약할게요. 직원 2명이 같이 갈 거예요', 'ask'], ['젤네일 예약할게요. 동생 두 명이 함께 가요', 'ask'],
      ['저희 둘 다 젤네일이랑 손 케어요', 0], ['저랑 엄마 각각 젤네일이랑 손 케어요', 0], ['딸 둘 다 젤네일이랑 손 케어 예약할게요', 0], ['젤네일이랑 손 케어, 저랑 엄마 둘 다요', 0],
      ['젤네일이랑 손 케어 둘 다요', 70000], ['젤네일 두 명 예약할게요. 저랑 엄마요', 100000], ['젤네일 두 명 예약할게요. 저희 둘 다 처음이에요', 100000], ['젤네일 예약할게요. 저랑 남자친구 기념일이에요', 50000], ['젤네일 예약할게요. 자매 결혼식이라서요', 50000], ['젤네일 예약할게요. 커플링 맞췄어요', 50000], ['젤네일 예약할게요. 친구도 같이 가도 되나요?', 50000]]),
    ...await want('cake', [['초코 케이크 1호 하나요. 아이 둘 다 초코를 좋아해요', 42000], ['친구랑 저 둘 다 딸기 케이크 1호 하나씩이요', 0]]),
    ...await want('studio', [['가족사진이요. 부모님 둘 다 한복 입으실 거예요', 250000], ['저랑 동생 둘 다 증명사진이요', 0]]),
  ], []);
});

test('달거나 재어 파는 것에 곱하는 수는 그 양에 바로 붙은 수뿐이다. 몇 인분인지와 나눠 담을 수는 주문하신 수가 아니라 답할 말이다', async () => {
  const out = [];
  for (const [shop, list] of [
    ['tteok', [['백설기 세 되 주문합니다. 30인분 되나요?', 75000, 1], ['백설기 두 되요. 50개로 나눠 포장해 주세요', 50000, 1], ['백설기 두 되요. 30조각으로 잘라 주세요', 50000, 1], ['백설기 두 되요. 상자 2개에 담아 주세요', 50000, 1], ['꿀떡 2kg 주문해요. 20개 정도 나오나요?', 36000, 1],
      ['꿀떡 1kg 두 팩이요', 36000], ['꿀떡 1kg짜리 2개요', 36000], ['꿀떡 1kg, 2개요', 36000], ['꿀떡 1kg요. 수량은 2개요', 36000], ['꿀떡 1kg씩 3봉지요', 54000], ['꿀떡 1kg로 3봉지 부탁드려요', 54000], ['백설기 두 되 두 개요', 100000], ['백설기 10인분 주문할게요', 0], ['꿀떡 2개요. 1kg짜리로요', 0]]],
    ['cake', [['딸기 케이크 1호 주문해요. 4인분 맞죠?', 45000, 1], ['딸기 케이크 1호 하나요. 6조각으로 잘라 주세요', 45000, 1]]], ['packs', [['쿠키 10개요. 2인분인가요?', 10000, 1], ['쿠키 10개짜리 2세트요', 20000]]],
    ['bake', [['마카롱 주문해요. 10인분이면 몇 개 해야 하나요?', 0], ['쿠키 10인분 주문할게요', 0]]], ['soup', [['갈비탕 2인분이요', 24000]]],
  ]) for (const [say, amount, ask = 0] of list) { const r = await reply(shop, '28일 3시에 ' + say); if ((r.quote?.amount || 0) !== amount || amount && r.open.length !== ask) out.push(`${say} → ${r.quote?.amount} ${r.open}`); }
  assert.deepEqual(out, []);
  // 방의 수와 오시는 분의 수는 곱하고, 수건이나 재료의 수는 곱하지 않는다
  assert.deepEqual(await off('펜션', '오션뷰 1박 150,000원; 가든뷰 1박 120,000원', [['1월 5일 3시에 가든뷰 1박 방 2개요', 240000], ['1월 5일 3시에 가든뷰 방 2개 1박이요', 240000], ['1월 5일 3시에 가든뷰 1박이요. 수건 4장 주세요', 0]]), []);
  assert.deepEqual(await off('원데이클래스', '쿠킹 클래스 1인 40,000원', [['28일 3시에 쿠킹 클래스 2명이요. 두 분 모두 초보예요', 80000], ['28일 3시에 쿠킹 클래스 1인 예약할게요. 둘이에요', 80000], ['28일 3시에 쿠킹 클래스 3명이요. 재료는 2세트만 주세요', 120000]]), []);
});

test('주문하신 수가 아닌 수가 섞이면 그 수로 금액을 셈하지 않는다', async () => {
  const D = '28일 3시에 ', out = [], see = async (shop, base, amount, list) => { for (const say of list) for (const said of [`${D}${base}. ${say}`, `${D}${base} ${say}`, [D + base, say]]) { const got = (await reply(shop, said)).quote?.amount || 0; if (got && got !== amount) out.push(`${[].concat(said).join(' / ')} → ${got}`); } };
  await see('plain', '딸기 케이크 주문할게요', 30000, ['2개 사면 할인되나요?', '2개까지 들 수 있어요', '최소 주문이 2개인가요?', '지난번에 2개 샀어요', '풍선 2개도 있나요?']);
  await see('tteok', '꿀떡 주문할게요', 18000, ['2kg 넘으면 택배비 있나요?', '2kg면 몇 명이 먹어요?', '3kg 시키면 할인돼요?', '쌀 2kg 드릴게요', '언니는 3kg 샀대요']);
  await see('packs', '쿠키 주문할게요', 10000, ['초 20개 주세요', '1인당 20개씩 줄 거예요', '20개쯤 들었나요?', '용기 20개 가져갈게요']);
  await see('nail', '젤네일 예약할게요', 50000, ['2명 넘으면 할인되나요?', '10명까지 되나요?']);
  assert.deepEqual(out, []);
  // 떨어져 있어도 주문하시는 말에 붙은 양은 셈에 넣는다
  for (const [shop, list] of [['tteok', [['꿀떡 주문할게요. 3kg요', 54000], ['꿀떡 살게요. 저희는 3kg 필요합니다', 54000], ['꿀떡 선물할 건데 3kg 주세요', 54000], ['3kg짜리 꿀떡 하나요', 54000]]], ['bake', [['마카롱 주문하려고 하는데 20개 정도요', 40000], ['마카롱 부탁드려요. 20개면 될 것 같아요', 40000]]]])
    for (const [say, amount] of list) assert.equal((await reply(shop, D + say)).quote?.amount, amount, say);
  // 같은 물건을 두 묶음으로 적어 두었으면 부르신 묶음의 값이다. 그 묶음의 수를 또 곱하지 않는다
  assert.deepEqual(await off('답례품 공방', '쿠키 10개 10,000원; 쿠키 20개 18,000원', [[D + '쿠키를 20개 사고 싶어요', 18000], [D + '쿠키 주문할게요. 20개로 부탁드려요', 18000], [D + '쿠키 20개로 2세트 부탁드려요', 36000], [D + '쿠키 주문할게요. 풍선 20개도 있나요?', 0], [D + '쿠키 주문할게요. 20개 넘으면 할인되나요?', 0]]), []);
});

test('포장해 가신다는 말, 시각에 붙은 말, 더 필요하면 연락하시겠다는 말은 답할 말이 아니다', async () => {
  const out = [];
  for (const [shop, say, amount] of [['bake', '28일 3시에 쿠키 10개 포장이요', 10000], ['cafe', '28일 3시에 아메리카노 5잔 테이크아웃이요', 22500], ['soup', '28일 3시에 갈비탕 3인분 포장이요', 36000], ['cake', '28일 3시쯤 딸기 케이크 1호 하나 찾으러 갈게요', 45000], ['cake', '28일 오후 3시경 딸기 케이크 1호 하나요', 45000],
    ['bake', '28일 3시에 쿠키 30개 주문하려고요. 더 필요하면 말씀드릴게요', 30000], ['bake', '28일 3시에 쿠키 30개요. 추가할 거 있으면 연락드릴게요', 30000]]) { const r = await reply(shop, say); if (r.quote?.amount !== amount || r.open.length) out.push(`${say} → ${r.quote?.amount} ${r.open}`); }
  assert.deepEqual(out, []);
  // 선물 포장과 따로 싸 달라는 부탁, 되는지 물으신 말은 답할 말이다
  for (const [shop, say] of [['cake', '28일 3시에 딸기 케이크 1호 선물 포장이요'], ['bake', '28일 3시에 쿠키 10개로 따로 포장해 주세요'], ['cafe', '28일 3시에 아메리카노 5잔 테이크아웃 되나요?']]) assert.deepEqual((await reply(shop, say)).open, [say]);
  assert.match((await reply('bake', '28일 3시에 쿠키 10개 포장이요')).why.join(), /포장해 가신다고 하셨습니다/);
});

test('값을 정해 부르셨는데 가격표의 값과 다르면 견적을 쓰지 않고 그 값을 여쭌다', async () => {
  for (const [shop, say, tag] of [['flower', '5만원짜리 꽃다발 하나요', '5만원짜리'], ['flower', '꽃다발 하나 될까요? 오만원짜리로요', '오만원짜리'], ['cake', '딸기 케이크 1호 5만 원짜리 하나요', '5만 원짜리'], ['nail', '젤네일 7만원짜리로 예약할게요', '7만원짜리']]) {
    const r = await reply(shop, '28일 3시에 ' + say);
    assert.deepEqual([r.quote, r.need, r.why.join().includes(`「${tag}」`)], [null, 'price', true], say);
  }
  // 가격표의 값이면 그대로 쓰고, 다른 물건의 값은 답할 말로만 보인다
  for (const [shop, say, amount, ask = 0] of [['flower', '3만5천원짜리 장미 꽃다발 하나요', 35000], ['flower', '생화 바구니 6만원짜리 하나요', 60000], ['flower', '장미 꽃다발 하나요. 3천원짜리 카드도 하나 넣어 주세요', 35000, 1]]) {
    const r = await reply(shop, '28일 3시에 ' + say);
    assert.deepEqual([r.quote?.amount, r.open.length], [amount, ask], say);
  }
  // 사장님이 값을 적어 주시면 그 값으로 쓴다
  assert.equal((await reply('flower', '28일 3시에 5만원짜리 꽃다발 하나요', { target: { mine: { text: '', price: 50000, late: false } } })).quote?.amount, 50000);
});

test('이름과 수 사이에 까닭이나 쓰임을 적으셨어도 찾으시는 상품의 수면 견적을 쓰고, 다른 물건의 수면 쓰지 않는다', async () => {
  const D = '28일 오후 3시에 ', bake = '쿠키 1,000원; 마카롱 2,000원', cake = '딸기 케이크 1호 45,000원; 초코 케이크 1호 42,000원';
  assert.deepEqual(await off('베이커리', bake, [
    ...['딸 생일이라 20개 주문할게요', '장모님 드릴 거라 20개요', '주문하고 싶은데요 20개 될까요?', '주문하려고요 20개 부탁드려요', '찾으러 갈 건데요 20개 부탁드려요', '필요해서요 20개요', '행사에 쓸 20개 주문할게요', '천원짜리 20개요', '답례품으로 20개 주문할게요', '아이들 나눠 줄 20개 부탁드려요', '맛있어 보여서요 20개 될까요?',
      '리본 묶어서 20개 부탁드려요', '견과류 빼고 20개 주문할게요', '제일 잘 나가는 걸로 20개 부탁드려요', '초코맛으로 20개요', '주문할게요. 수량은 20개입니다', '20개입니다', '아무 맛이나 20개 될까요?'].map(s => [`${D}쿠키 ${s}`, 20000]),
    ['쿠키 주문하고 싶은데요 28일 오후 3시에 20개 될까요?', 20000],
    ...['풍선도 주세요. 20개요', '풍선도 있나요? 20개요', '풍선 필요해서요 20개 부탁드려요', '향초로 20개 주세요', '손난로 넉넉하게 20개 주세요', '초 예쁘게 포장해서 20개 주세요', '아이들이 좋아하는 풍선 20개 부탁드려요'].map(s => [`${D}쿠키 주문할게요. ${s}`, 0]),
  ]), []);
  assert.deepEqual(await off('케이크 공방', cake, ['필요해서요 2개 될까요?', '맛있다고 해서 2개 부탁드려요', '찾아갈 건데 2개요'].map(s => [`${D}딸기 케이크 1호 ${s}`, 90000])), []);
  // 나눠 보내신 글의 수도 앞의 상품의 것일 때만 센다
  SHOPS.now = { ...SHOPS.now, industry: '베이커리', products: '쿠키, 마카롱', pricing: bake };
  for (const [say, want] of [['직원들 나눠 줄 거라 20개요', 20000], ['행사용으로 20개요', 20000], ['하트 모양 20개 그려 주세요', 0], ['풍선 20개도 있나요?', 0]]) assert.equal((await reply('now', [`${D}쿠키 주문할게요`, say])).quote?.amount || 0, want, say);
});

test('값을 부르신 말은 하나의 값과 견주고, 내실 돈이나 다른 물건의 값, 지난번에 사신 것의 값은 그 상품의 값으로 보지 않는다', async () => {
  const D = '28일 3시에 ';
  // 부르신 값이 우연히 합계와 같아도 말없이 넘기지 않는다
  for (const say of ['장미 꽃다발 2개 부탁드려요. 7만원짜리로요', '7만원짜리 장미 꽃다발 두 개요', '장미 꽃다발 하나 주문할게요. 5만원짜리로 되나요?', '5만원짜리 꽃다발 하나 주문하고 결제할게요']) { const r = await reply('flower', D + say); assert.deepEqual([r.quote, r.need], [null, 'price'], say); }
  for (const say of ['만원짜리 상품권 쓸게요', '5만원짜리로 낼게요', '5만원짜리 내면 거스름돈 있나요?', '지난번엔 4만원짜리 샀었어요', '3천원짜리 초도 있나요?']) { const r = await reply('cake', `${D}딸기 케이크 1호 하나요. ${say}`); assert.deepEqual([r.quote?.amount, [...r.open, ...r.why].some(s => s.includes('짜리'))], [45000, true], say); }
  assert.equal((await reply('bake', D + '쿠키 12개 주문할게요. 만원짜리 맞죠?')).quote?.amount, 12000);
  // 「5만 5천원짜리」의 「5만」을 상품 이름으로 옮기지 않는다
  for (const say of ['5만 5천원짜리 딸기 케이크 하나요', '딸기 케이크 오만 오천원짜리요', '예산은 5만 5천원이고 딸기 케이크요']) { const r = await reply('cake', D + say); assert.doesNotMatch([r.text, r.item, ...r.why].join('\n'), /[5오]만 (?!5천|오천)/, say); }
});

/* 여러 가게의 글을 한 번에 보고 바라는 금액과 다른 것만 모은다. 0은 견적을 쓰지 않거나 여쭈는 것이다. 글마다 앞에 날과 시각을 적는다 */
async function priced(list, D = '28일 오후 3시에 ') {
  const out = [];
  for (const [shop, say, want] of list) { const said = [].concat(say), got = (await reply(shop, [D + said[0], ...said.slice(1)])).quote?.amount || 0; if (got !== want) out.push(`${said.join(' / ')} → ${got}`); }
  return out;
}

test('부르신 값은 그 값이 걸린 상품 하나의 값과만 견주고, 백 원 자리와 「원」을 뺀 꼴도 읽는다', async () => {
  assert.deepEqual(await priced([
    ['bake', '2천원짜리 쿠키 10개랑 마카롱 3개요', 0], ['bake', '쿠키 10개랑 1천원짜리 마카롱 3개요', 0], ['bake', '1천원짜리 쿠키 10개랑 마카롱 3개요', 16000], ['bake', '쿠키 10개랑 2천원짜리 마카롱 3개요', 16000],
    ['bake', '1천5백원짜리 쿠키 10개요', 0], ['bake', '천오백원짜리 쿠키 10개요', 0], ['cookie', '삼천오백원짜리 휘낭시에 10개요', 35000], ['cafe', '아메리카노 4천5백원짜리 5잔이요', 22500],
    ['flower', '50,000짜리 장미 꽃다발 하나 부탁드려요', 0], ['flower', '5만원짜리 있어요? 장미 꽃다발 하나요', 0], ['tteok', '꿀떡 18,000원짜리로 2kg 부탁드려요', 36000], ['nail', '젤네일 5만원짜리로 두 명 예약할게요', 100000],
    ['flower', '장미 꽃다발 하나 5만원짜리로 만들어 주세요 결제는 현금으로 할게요', 0], ['flower', '장미 꽃다발 하나요. 5만원짜리로 부탁드리고 현금으로 계산할게요', 0],
  ]), []);
  // 가격표 그대로 부르신 값은 답한 말이다
  for (const [shop, say] of [['tteok', '백설기 25,000원짜리 두 되 주세요'], ['tteok', '꿀떡 2kg요. 18,000원짜리로 부탁드려요'], ['nail', '젤네일 5만원짜리 2명이요']]) assert.deepEqual((await reply(shop, '28일 오후 3시에 ' + say)).open, [], say);
});

test('할인되는지 물으신 수와 값만 물으신 상품은 셈에 넣지 않고, 하나에 얼마인지 물으신 뒤에 적으신 수는 센다', async () => {
  for (const say of ['쿠키 2개 사면 할인되나요?', '쿠키 10개 주문하면 할인되나요?', '쿠키 주문할게요. 쿠키 20개 주문하면 할인 있나요?', '쿠키 주문할게요. 2개 사면 할인되나요?']) assert.ok(((await reply('bake', '28일 오후 3시에 ' + say)).send.order?.count || 0) < 2, say);
  assert.deepEqual(await priced([
    ['bake', '쿠키 10개 주문할게요. 마카롱 5개는 가격만 알려주세요', 10000], ['bake', '쿠키 10개 주문할게요. 휘낭시에 2개 가격만 여쭤볼게요', 10000], ['bake', '쿠키 10개 주문할게요. 마카롱 5개도 주세요', 20000], ['bake', '쿠키 10개랑 마카롱 5개 얼마예요?', 20000],
    ['bake', '쿠키 한 개에 얼마예요? 20개 할게요', 20000], ['bake', '쿠키 1개당 얼마예요? 20개 필요해요', 20000], ['cafe', '아메리카노 한 잔에 얼마예요? 10잔 주문할게요', 45000],
  ]), []);
});

test('바로 앞에서 다른 물건을 찾으셨으면 나눠 보내셨어도 그 뒤의 수로 셈하지 않는다', async () => {
  assert.deepEqual(await priced([
    ...['풍선도 있어요?', '풍선도 파시나요?', '향초도 팔아요?', '종이컵도 살 수 있나요?'].flatMap(ask => [['bake', `쿠키 주문할게요. ${ask} 20개요`, 0], ['bake', ['쿠키 주문할게요.', ask, '20개요'], 0]]),
    ['bake', ['쿠키 주문할게요. 풍선도 있나요?', '20개요'], 0], ['bake', ['쿠키 주문할게요.', '20개요'], 20000], ['bake', ['쿠키 주문할게요.', '풍선도 있나요?', '쿠키 20개요'], 20000],
    ['bake', '쿠키 주문할게요. 주차 되나요? 20개요', 20000], ['bake', '쿠키 주문할게요. 카드 결제 되나요? 20개요', 20000],
  ]), []);
});

test('하객이나 직원이 몇 분인지로 물건값을 곱하지 않고, 남자와 여자로 나눠 적으신 분은 더해서 센다', async () => {
  for (const [shop, say] of [['cookie', '답례 쿠키 세트 주문할게요. 하객이 100명이에요'], ['flower', '장미 꽃다발 주문할게요. 참석 인원은 20명입니다'], ['bake', '저희 반이 20명인데 쿠키 가능할까요?'], ['bake', ['쿠키 주문하고 싶어요', '직원이 20명이에요']]]) {
    const said = [].concat(say), r = await reply(shop, ['28일 오후 3시에 ' + said[0], ...said.slice(1)]);
    assert.ok((r.send.order?.count || 0) < 2, said.join(' / '));
  }
  assert.deepEqual(await priced([['nail', '젤네일 예약할게요. 남자 한 명 여자 한 명이요', 100000], ['nail', '젤네일 예약할게요. 여자 셋 남자 둘이요', 250000], ['nail', '젤네일 예약할게요. 저 포함해서 세 명이에요', 150000]]), []);
});

test('안 된다고 하신 때와 언제까지 주문하면 되는지 물으신 때로 약속을 잡지 않고, 고쳐 말씀하신 때는 앞의 때로 쓰지 않는다', async () => {
  const at = async (shop, text) => (await reply(shop, text)).send.order?.time || '';
  for (const say of ['오후 3시에는 불가능해요', '오후 3시는 곤란해요', '오후 3시에는 못 와요', '오후 3시만 아니면 돼요', '오후 3시만 피해주세요']) assert.notEqual(await at('bake', '쿠키 10개 주문할게요. 28일 ' + say), '15:00', say);
  assert.equal(await at('bake', '쿠키 10개 주문할게요. 28일 오후 3시 피해서 부탁드려요. 4시에 갈게요'), '16:00');
  for (const say of ['4시로 정정합니다', '시간 정정할게요. 4시입니다', '4시로 다시 부탁드려요', '아니요 4시로요', '아 4시요']) assert.notEqual(await at('bake', '쿠키 10개 주문할게요. 28일 오후 3시에 갈게요. ' + say), '15:00', say);
  for (const say of ['28일 오후 3시까지 주문하면 되나요?', '28일 오후 3시까지 예약하면 되나요?', '28일 오후 3시에 입금해야 하나요?']) { const r = await reply('cake', '딸기 케이크 1호 하나요. ' + say); assert.deepEqual([r.send.order?.time || '', r.open.includes(say)], ['', true], say); }
  assert.equal(await at('cake', '딸기 케이크 1호 하나요. 28일 오후 3시에 픽업할게요'), '15:00');
  // 까닭을 함께 적으셨어도 말씀하신 시각을 손님께 다시 여쭙지 않는다
  for (const [shop, say] of [['cake', '엄마 생신이라 딸기 케이크 1호 하나 찾으러 갈게요'], ['cake', '딸기 케이크 1호 행사에 쓸 2개요'], ['flower', '결혼기념일이라 장미 꽃다발 하나 주문할게요']]) assert.doesNotMatch((await reply(shop, '28일 오후 3시에 ' + say)).text, /몇 시/, say);
});

test('토퍼는 마지막에 하신 말씀을 따르고, 초나 포크를 빼 달라는 말에 함께 빼지 않는다', async () => {
  const cake = list => list.map(([say, want]) => ['plain', say, want]);
  assert.deepEqual(await priced(cake([
    ['딸기 케이크 하나요. 토퍼 하나 넣고 초는 빼주세요', 33000], ['딸기 케이크 하나요. 토퍼는 넣고 레터링은 빼주세요', 33000], ['딸기 케이크 하나요. 토퍼 빼주세요', 30000],
    ['딸기 케이크 하나요. 토퍼는 얼마예요? 토퍼도 넣어주세요', 33000], ['딸기 케이크 하나요. 토퍼 넣어주세요. 아 토퍼는 빼주세요', 30000], ['딸기 케이크 하나요. 토퍼는 얼마예요?', 30000],
    ['딸기 케이크 하나요. 토퍼도 하나요', 33000], ['딸기 케이크 하나랑 토퍼 하나요', 33000], ['딸기 케이크 두 개, 토퍼 하나요', 63000], ['딸기 케이크 2개랑 토퍼 2개요', 66000],
  ])), []);
  // 앞뒤가 엇갈려 정하지 못하면 앞의 말로 셈하지 않는다
  for (const [say, bad] of [['토퍼 필요없어요. 아 토퍼 넣어주세요', 30000], ['토퍼 넣어주세요. 아 빼주세요', 33000]]) assert.notEqual((await reply('plain', '28일 오후 3시에 딸기 케이크 하나요. ' + say)).quote?.amount, bad, say);
});

test('케이크 문구를 고쳐 말씀하셨으면 고친 문구만 적고, 여럿이라 정하지 못하면 견적을 쓰지 않는다', async () => {
  const D = '28일 오후 3시에 딸기 케이크 1호 하나요. ', FIRST = '문구는 "사랑해"로 해주세요. ';
  for (const [say, words] of [['아 문구는 "축하해"로 할게요', '축하해'], ['문구는 「건강하세요」로 정정합니다', '건강하세요'], ['문구는 "축하합니다"로 바꿀게요', '축하합니다']]) {
    const r = await reply('cake', D + FIRST + say), all = r.text + (r.send.order?.terms || '');
    assert.deepEqual([r.quote?.amount, all.includes(`「${words}」`), all.includes('「사랑해」')], [48000, true, false], say);
  }
  assert.match((await reply('cake', D + FIRST + '감사합니다')).text, /「사랑해」/);
  const many = await reply('cake', D + '앞에는 "사랑해", 뒤에는 "고마워"라고 써 주세요');
  assert.deepEqual([many.quote, many.text], [null, '']);
  assert.match(many.why[0], /문구를 여럿 적으셔서/);
});

test('돈을 보내셨다는 말은 어떻게 적으셔도 앞선 주문부터 맞춰 보시게 하고, 규정 물음과 한 문장이어도 놓치지 않는다', async () => {
  const W = await words, sure = { ...QUOTE, confirmed: true, confirmedAt: day('21:00') }, chat = text => chatReply({ ctx: { today: '2026-12-24', nowHHmm: '09:00', tables: {}, state: {}, canon: SHOPS.bake, facts: new Map(FACTS.map(([field, value]) => [field, { field, value }])) }, store: { orders: [], rules: [], daily: {} }, W, text: '28일 오후 3시에 쿠키 10개요. ' + text, now: day('09:00', '2026-12-24') });
  for (const say of ['입금해 놨어요', '예약금 입금해 뒀습니다', '결제 마쳤습니다', '입금한 상태입니다', '돈 부쳐 놨어요']) {
    assert.equal((await reply('cake', say, { target: { asks: false, after: after([], QUOTE.id) } }, { orders: [sure] }))?.kind, 'write', say);
    assert.deepEqual([chat(say).held, chat(say).text], [true, ''], say);
  }
  for (const say of ['이미 입금했는데 환불 규정은 어떻게 돼요?', '환불 규정 좀 알려주세요, 예약금 보냈습니다', '환불 규정은 어떻게 되나요?이미 입금했습니다']) assert.deepEqual([chat(say).held, chat(say).text], [true, ''], say);
  for (const say of ['환불 규정은 어떻게 돼요?', '입금은 언제 하면 되나요?']) assert.equal(chat(say).held, false, say);
});

test('확정한 뒤에 넣으면 안 된다고 하신 재료는 카드로 세우고, 맛과 크기는 쓰임과 함께 적으셨어도 보인다', async () => {
  const sure = { ...QUOTE, confirmed: true, confirmedAt: day('21:00') }, of = text => reply('cake', text, { target: { asks: false, after: after([], QUOTE.id) } }, { orders: [sure] });
  for (const say of ['땅콩이 들어가면 안 돼요', '호두는 절대 안 됩니다', '밀가루는 안 돼요', '할머니가 딱딱한 걸 못 드세요']) assert.ok((await of(say))?.said.includes(say), say);
  assert.equal(await of('감사합니다'), null);
  for (const [say, taste] of [['쿠키 초코맛으로 아이들 먹을 20개 될까요?', '초코맛'], ['쿠키 큰 사이즈로 선물할 20개 될까요?', '큰 사이즈'], ['쿠키 20개 주문할게요. 말차맛으로 선물할 거예요', '말차맛']]) { const r = await reply('bake', '28일 오후 3시에 ' + say); assert.ok(seen(r).includes(taste), say); }
  // 찾으시는 수를 흔한 말끝으로 적으신 것은 답한 말이다
  for (const say of ['20개면 될 것 같아요', '20개 살 수 있을까요?', '20개 생각 중이에요', '일단 20개만요', '20개 주문 넣을게요']) { const r = await reply('bake', '28일 오후 3시에 쿠키 ' + say); assert.deepEqual([r.quote?.amount, r.open], [20000, []], say); }
});

test('「티셔츠 1장 12,000원」은 하나의 값이라 말씀하신 수만큼 셈하고, 견적에는 가게 업무와 같은 이름과 수로 적는다', async () => {
  const D = '28일 오후 3시에 ', at = list => list.map(([say, want]) => [D + say, want]);
  assert.deepEqual(await off('단체복', '티셔츠 1장 12,000원; 후드티 1벌 35,000원', at([['티셔츠 30장이요', 360000], ['후드티 여덟 벌 부탁드려요', 280000], ['티셔츠 1,200장이요', 0]])), []);
  const r = await reply('now', D + '티셔츠 30장이요');
  assert.deepEqual([r.send.order.item, r.send.order.count, r.send.order.price, r.quote.label], ['티셔츠', 30, 12000, '티셔츠 30장, 12월 28일 월요일 오후 3시']);
  assert.match(r.text, /티셔츠 30장/);
  assert.deepEqual(await off('클래스', '원데이 클래스 1인 45,000원', at([['원데이 클래스 4명이요', 180000], ['원데이 클래스 3명이요. 재료는 2세트만 주세요', 135000], ['원데이 클래스 3명 2회요', 0]])), []);
});

test('여러 개면 값이 달라진다고 적어 두신 가게에서는 그 조건에 걸리는 수에 하나의 값을 곱하지 않고 값을 여쭌다', async () => {
  const D = '28일 오후 3시에 ', at = list => list.map(([say, want]) => [D + say, want]);
  assert.deepEqual(await off('인쇄', '포스터 1장 3,000원; 포스터 30장 이상 1장 2,500원', at([['포스터 10장이요', 30000], ['포스터 30장이요', 0], ['포스터 40장이요', 0]])), []);
  const r = await reply('now', D + '포스터 30장이요');
  assert.deepEqual([r.quote, r.need, r.why.some(s => /수량에 따라 가격이 다르다고/.test(s))], [null, 'price', true]);
  // 값을 적어 주시면 그 값으로 쓴다
  assert.ok((await reply('now', D + '포스터 30장이요', { target: { mine: { text: '', price: 2500, late: false } } })).quote?.amount > 0);
  assert.deepEqual(await off('베이커리', '쿠키 1,000원; 쿠키 30개 이상 10% 할인', at([['쿠키 10개요', 10000], ['쿠키 40개요', 0]])), []);
  assert.deepEqual(await off('합주실', '합주실 1시간 20,000원; 3시간 이상 시간당 18,000원', at([['합주실 2시간이요', 40000], ['합주실 3시간이요', 0]])), []);
  assert.deepEqual(await off('합주실', '합주실 1시간 20,000원; 최소 2시간부터 예약 가능', at([['합주실 3시간이요', 60000]])), []);
  assert.deepEqual(await off('정육점', '불고기 100g 5,000원; 1kg 이상 10% 할인', at([['불고기 300g이요', 15000], ['불고기 1200g이요', 0]])), []);
});

test('가격표에 적어 둔 택배비는 시키신 물건으로 셈하지 않고, 받는 방법을 말씀하셨으면 넣지 않은 값으로 알린다', async () => {
  const D = '28일 오후 3시까지 ', way = r => r.why.some(s => /택배 3,500원은 넣지 않았습니다/.test(s));
  assert.deepEqual(await off('답례품 공방', '수제 쿠키 2,000원; 택배 3,500원', [[D + '수제 쿠키 10개 택배로 보내 주세요', 20000], [D + '수제 쿠키 10개 찾으러 갈게요', 20000]]), []);
  for (const [say, told] of [[D + '수제 쿠키 10개 택배로 보내 주세요', true], [[D + '수제 쿠키 10개요', '택배로 부탁드려요'], true], [D + '수제 쿠키 10개 찾으러 갈게요', false]]) { const r = await reply('now', say); assert.deepEqual([r.quote?.amount, way(r)], [20000, told], [].concat(say).join(' / ')); }
});

test('금액과 상관없는 흔한 말에는 견적을 비우지 않는다', async () => {
  const D = '28일 3시에 ', ANY = ['질문이 하나 있어요', '하나 더 궁금한 게 있어요', '더 필요한 거 있으면 말씀해 주세요', '쇼핑백도 하나 주세요', '친구가 추천해 줬어요', '다음에 또 올게요', '두 번째 방문이에요', '포장은 필요 없어요', '안 되면 연락 주세요', '색은 나중에 정할게요'];
  assert.deepEqual([
    ...await added('nail', D + '젤네일 예약할게요', 50000, [...ANY, '연장은 안 할게요', '열 손가락 다요', '손톱 하나가 깨졌어요', '친구 결혼식이 있어서요', '2시간 뒤에 약속이 있어요', '저 혼자 가요']),
    ...await added('cake', D + '딸기 케이크 1호 하나 주문할게요', 45000, [...ANY, '아이가 둘이에요', '포크 5개 넣어 주세요', '초는 3개 주세요', '10명이 먹을 거예요', '레터링은 안 할게요', '견과류는 빼 주세요']),
    ...await added('bake', D + '쿠키 10개 주문할게요', 10000, [...ANY, '스티커 10장 붙여 주세요', '5개씩 나눠 담아 주세요', '10명한테 드릴 거예요']), ...await added('tteok', D + '꿀떡 2kg 부탁드려요', 36000, [...ANY, '5팩으로 나눠 주세요']),
    ...await added('studio', D + '가족사진 예약할게요', 250000, [...ANY, '옷은 두 벌 가져갈게요', '액자는 안 할게요']),
  ], []);
  // 지난번에 드셨던 것을 다시 찾으시는 말과, 이름이 세는 말로 끝나는 상품(「열 세트」는 13이 아니다)
  assert.deepEqual(await wrong('plain', ['지난번에 먹었던 딸기 케이크 하나 28일 3시에 주문할게요', '어제 봤던 딸기 케이크 하나 28일 3시에 찾으러 갈게요'], r => r.quote?.amount !== 30000), []);
  assert.deepEqual(await wrong('cookie', ['답례 쿠키 세트 열 세트 28일 3시에 부탁드려요', '답례 쿠키 세트 10세트 28일 3시에 부탁드려요'], r => r.quote?.amount !== 120000), []);
});

test('더하는 것은 부르신 수만큼 셈하고, 되면 넣어 달라고 하신 것을 빼고 견적을 쓰지 않는다', async () => {
  const PLAIN = '딸기 케이크 30,000원; 초코 케이크 35,000원; 토퍼 추가금 3,000원', D = '28일 오후 3시에 ', at = list => list.map(([say, want]) => [D + say, want]);
  assert.deepEqual(await off('케이크 공방', PLAIN, at([
    // 케이크마다 하나씩이면 케이크 수만큼이다. 묶음이면 비워 둔다
    ['딸기 케이크 2개요. 토퍼도 하나씩 넣어 주세요', 66000], ['딸기 케이크 2개 주문할게요. 토퍼 1개씩 추가해 주세요', 66000], ['딸기 케이크 3개요. 토퍼 두 개씩 넣어 주세요', 108000], ['딸기 케이크 하나 초코 케이크 하나요. 토퍼도 하나씩 넣어 주세요', 0],
    // 되는지 물으시고 이어 부탁하셨으면 넣어 달라신 것이다
    ['딸기 케이크 하나요. 토퍼 되나요? 되면 넣어 주세요', 33000], ['딸기 케이크 하나요. 토퍼 얼마예요? 하나 넣어 주세요', 33000], ['딸기 케이크 하나요. 토퍼 가격이 어떻게 되나요? 같이 넣어 주세요', 33000], ['딸기 케이크 두 개요. 토퍼 되나요? 되면 넣어 주세요', 0], ['딸기 케이크 하나요. 토퍼 되나요? 주차도 되나요?', 30000],
    // 「하나요」의 하나는 케이크의 수다
    ['딸기 케이크 토퍼 없이 하나요', 30000], ['토퍼 빼고 초코 케이크 하나요', 35000],
    ['딸기 케이크 하나 토퍼 추가요~ 초는 제가 챙길게요', 33000], ['딸기 케이크 5개 + 토퍼면 얼마예요?', 0]])), []);
  assert.deepEqual(await off('베이킹 클래스', '딸기케이크 클래스 65,000원; 레터링 추가금 5,000원', at([['딸기케이크 네 명이요', 260000], ['딸기케이크 네 명이요. 레터링은 그중 두 개만 해 주세요', 0]])), []);
});

test('잔치가 시작하는 때를 받으실 때로 약속하지 않고, 받으실 때를 적으신 분께 날짜를 다시 여쭙지 않는다', async () => {
  const D = '28일 오후 3시', EVENT = ['에 돌잔치라 쿠키 20개 부탁드려요', '에 회사 행사라 쿠키 20개 부탁드려요', '에 아이 돌잔치 때문에 쿠키 20개 부탁드려요', ' 행사에 쓸 쿠키 20개 부탁드려요', ' 회사 송년회 때 먹을 쿠키 20개 부탁드려요', '에 회의가 있어서 쿠키 20개 주문할게요', '에 약속이 있어서 쿠키 20개 주문하려고요', ' 공연에 쓸 쿠키 20개요'];
  assert.deepEqual(await wrong('bake', EVENT.map(say => D + say), r => r.kind === 'quote'), []);
  assert.deepEqual(await wrong('bake', [D + '에 쿠키 행사에 쓸 20개 주문할게요', D + '에 쿠키 20개 찾으러 갈게요. 4시 행사에 쓸 거예요', '28일 5시 회의인데 3시에 쿠키 20개 찾으러 갈게요'], r => r.quote?.amount !== 20000 || !/오후 3시/.test(r.text)), []);
  assert.deepEqual(await wrong('bake', ['29일 3시에 쿠키 20개 받으려면 언제까지 주문하면 되나요?', '쿠키 20개 29일 오후 3시에 받으려면 28일까지 주문하면 되나요?', '29일 오후 3시에 쿠키 20개 받으려면 언제까지 입금해야 하나요?'], r => /원하시는 날짜/.test(r.text)), []);
});

test('돈을 보내셨다는 글에는 새 견적을 쓰지 않고, 예약을 확정한 뒤에 온 그 글은 카드로 세운다', async () => {
  const SENT = ['토스로 보냈어요', '카카오페이로 보냈습니다', '카뱅으로 보내드렸어요', '2만원 입금함', '20,000원 보냄', '입금 됐습니다', '입금되었습니다'], done = { ...QUOTE, confirmed: true, confirmedAt: day('21:00') };
  assert.deepEqual(await wrong('bake', SENT.map(say => '28일 오후 3시에 쿠키 20개요. ' + say), r => r.kind === 'quote'), []);
  for (const say of SENT) assert.ok(await reply('cake', say, { asks: false, after: after(['26일 오후 3시에 딸기 케이크 1호 하나요'], QUOTE.id) }, [done]), say);
});

test('값이나 주문하는 법을 물으신 뒤에 적으신 수는 찾으시는 수고, 할인되는 수와 값만 물으신 상품의 수는 아니다', async () => {
  const D = '28일 오후 3시에 ';
  assert.deepEqual(await wrong('bake', ['쿠키 가격이 어떻게 되나요? ' + D + '20개 주문하고 싶어요', D + '쿠키 개당 얼마인가요? 20개 필요해요', D + '쿠키 유통기한은 얼마나 되나요? 20개 주문할게요', [['쿠키 가격이 어떻게 되나요?', D + '20개 할게요']],
    ...['30개부터는 할인해 주시나요?', '30개 이상 주문 시 할인 있나요?', '1개에 1,000원 맞나요?', '한 개에 천원이죠?'].map(say => D + '쿠키 20개 주문할게요. ' + say)], r => r.quote?.amount !== 20000), []);
  assert.deepEqual(await added('bake', D + '쿠키 10개 주문할게요', 10000, ['마카롱 5개는 값만 알려 주세요', '마카롱 5개는 견적만 주세요', '마카롱 5개는 얼만가요?', '마카롱 5개 값은요?']), []);
  // 이름에 세는 말이 든 상품(「후드티 1벌」)의 값만 물으셨어도 찾으시는 상품과 수를 다시 여쭙지 않는다
  const TEE = { ctx: { canon: { brandName: '담소', industry: '단체티 제작', products: '', pricing: '티셔츠 1장 12,000원; 후드티 1벌 30,000원', hours: HOURS } } };
  for (const say of [D + '티셔츠 30장이요. 후드티 1벌은 얼마예요?', '후드티 1벌은 얼마예요? ' + D + '티셔츠 30장 할게요']) assert.doesNotMatch((await reply('now', say, {}, TEE)).text, /상품과 수량을/, say);
});

test('한 분씩, 한 마리씩 나누어 적으셨으면 하나의 값으로 견적을 쓰지 않는다', async () => {
  const at = list => list.map(([say, want]) => ['28일 오후 3시에 ' + say, want]);
  assert.deepEqual(await off('네일샵', '젤네일 50,000원; 손 케어 20,000원', at([...['엄마 한 명 딸 한 명이요', '어른 한 명 아이 한 명이요', '언니 하나 동생 하나요', '성인 1명 아이 1명이요'].map(who => ['젤네일 ' + who, 0]), ['젤네일 두 명이요', 100000]])), []);
  // 증명사진은 한 분씩 찍고, 가족사진은 몇 분이 오셔도 한 장이다
  assert.deepEqual(await off('사진관', '가족사진 200,000원; 증명사진 30,000원', at([['증명사진 두 명이요', 60000], ['증명사진 셋이요', 90000], ['엄마 한 명 저 한 명 증명사진 찍을게요', 0], ['가족사진 네 명이요', 200000]])), []);
  assert.deepEqual(await off('애견 미용실', '소형견 위생미용 25,000원; 소형견 전체미용 55,000원', at([['소형견 위생미용이요', 25000], ['세 마리 다 위생미용이요. 전부 소형견이에요', 75000]])), []);
  // 케이크를 만드는 수업에서 「3명」은 오시는 분의 수다
  assert.deepEqual(await off('원데이 베이킹 클래스', '딸기케이크 클래스 65,000원; 쿠키 클래스 40,000원', at([['쿠키 클래스 여섯 명이요', 240000], ['쿠키 클래스 3명 신청했는데 한 명이 못 와서 2명으로 할게요', 0]])), []);
});

test('수를 줄이셨거나 셀 수 없게 적으셨거나 마음을 바꾸신 말이 있으면 앞의 말로 견적을 쓰지 않는다', async () => {
  const D = '28일 오후 3시에 ', at = list => list.map(([say, want]) => [D + say, want]);
  assert.deepEqual(await off('단체티 제작', '티셔츠 1장 12,000원; 후드티 1벌 30,000원', at([['티셔츠 2장 주문할게요. 하나만 할게요', 0], ['후드티 3벌 주문할게요. 아 그냥 하나만 할게요', 0], ['티셔츠 하나만 할게요', 12000]])), []);
  assert.deepEqual(await wrong('tteok', [D + '꿀떡 3kg 부탁드려요. 하나만 할게요'], r => r.quote), []);
  assert.deepEqual(await off('베이커리', '쿠키 2,000원; 마카롱 2,500원', at([['쿠키랑 마카롱 몇 개씩 섞어서 포장해 주세요', 0]])), []);
  assert.deepEqual(await off('디자인 스튜디오', '로고 디자인 300,000원; 명함 디자인 80,000원', at([['신규 브랜드 2종의 로고 디자인을 의뢰합니다', 0]])), []);
  assert.deepEqual(await off('도장 공방', '나무 도장 15,000원; 천연석 도장 35,000원', at([['신랑 신부 천연석 도장 한 쌍이요', 0]])), []);
  assert.deepEqual(await off('속눈썹 샵', '속눈썹 펌 45,000원; 속눈썹 연장 70,000원; 연장 제거 추가금 10,000원', at([['속눈썹 연장 하려다가 그냥 펌으로 할게요', 0], ['지금 있는 연장 떼고 새로 연장하려고요', 0], ['속눈썹 연장이요. 지금 있는 건 집에서 떼고 갈게요', 70000]])), []);
  assert.deepEqual(await off('네일샵', '젤네일 50,000원; 손 케어 20,000원', at([['젤네일에 파츠 올리고 그라데이션 넣으면 총 얼마 나와요?', 0], ['젤네일 4시 예약하려다가 5시가 나을 것 같아요', 0]])), []);
  // 지난번에 사신 수는 이번에 찾으시는 수가 아니다
  assert.deepEqual(await wrong('bake', ['쿠키 20개 주문했었는데 너무 맛있어서 ' + D + '또 주문할게요', '쿠키 20개 샀는데 맛있었어요. ' + D + '또 부탁드려요'], r => r.quote), []);
});

test('견적에 없는 상품이나 더하는 것을 줄여 부르셨으면 그것을 뺀 금액으로 견적을 쓰지 않는다', async () => {
  const at = list => list.map(([say, want]) => ['28일 오후 3시에 ' + say, want]);
  assert.deepEqual(await off('네일샵', '젤네일 50,000원; 페디큐어 60,000원', at([['젤네일이랑 페디 같이요', 0], ['저는 젤네일 하고 친구는 페디 한대요', 0], ['젤네일이요. 페디큐어는 다음에 할게요', 50000]])), []);
  assert.deepEqual(await off('디자인 스튜디오', '로고 디자인 300,000원; 명함 디자인 80,000원', at([['로고랑 명함 디자인 같이 부탁드려요', 0]])), []);
  assert.deepEqual(await off('도장 공방', '나무 도장 15,000원; 법인 도장 45,000원; 도장 케이스 추가금 5,000원; 급행 제작 추가금 10,000원', at([['법인 도장 1개 급행으로 부탁드립니다', 0], ['나무 도장이랑 케이스 하나요', 0], ['나무 도장에 케이스 같이 해 주세요', 0], ['법인 도장 1개요. 급행은 빼고요', 45000], ['나무 도장 1개요. 카드로 결제할게요', 15000]])), []);
  assert.deepEqual(await off('답례품 공방', '수건 5,000원; 비누 3,500원; 개별 포장 추가금 500원', at([['비누 120개요. 포장도 해 주세요', 0], ['비누 120개요. 포장 없이요', 420000]])), []);
  // 뒤에서 빼신 것은 앞에서 부르셨어도 빼신 것이다
  assert.deepEqual(await off('네일샵', '젤네일 50,000원; 젤 제거 10,000원', [['제거랑 젤네일 한다고 했었는데 제거는 빼 주세요. 28일 오후 3시요', 50000]]), []);
  assert.deepEqual(await off('도장 공방', '법인 도장 45,000원; 급행 제작 추가금 10,000원', [['급행 말씀드렸는데 안 급해졌어요. 급행 빼고 법인 도장만 해 주세요. 28일 오후 3시에 갈게요', 45000]]), []);
  // 「각인」만 부르시고 문구나 물건을 이어 적으셔도, 「SUV인데」처럼 형편만 말씀하셔도 더 받는 값이 있는 말이다. 「하나 상자에」의 상자는 세는 말이 아니다
  assert.deepEqual(await off('가죽 공방', '반지갑 89,000원; 키링 15,000원; 이니셜 각인 추가금 5,000원; 선물 상자 추가금 4,000원; 시안 제작 추가금 10,000원', at([['키링 하나에 각인 J 넣어 주세요', 0], ['반지갑 하나 상자에 담아 주세요', 0], ['반지갑 하나, 상자 포장까지요', 0], ['키링 하나요. 각인 문구는 제가 보내 드릴게요', 0],
    ['키링 하나요. 이니셜 각인도 해 주세요', 20000], ['키링 하나요. 각인은 괜찮아요', 15000], ['키링 하나요. 시안은 제가 보내 드릴게요', 15000], ['키링 하나요. 카드로 결제할게요', 15000]])), []);
  assert.deepEqual(await off('손세차', '손세차 30,000원; 실내 클리닝 80,000원; SUV 손세차 추가금 10,000원', at([['SUV인데 손세차 맡기려고요', 0], ['손세차 맡기려고요', 30000]])), []);
});

test('추가금에 「1개당」, 「한 번」처럼 세는 말을 적어 두셨으면 손님이 부르신 이름으로 알아듣고 그만큼 더해, 모두 얼마인지까지 적는다', async () => {
  const at = list => list.map(([say, want]) => ['28일 오후 3시까지 ' + say, want]), goods = '아크릴 키링 6,000원; 레진 키링 9,000원; 양면 인쇄 1개당 추가금 1,500원; 개별 포장 추가금 개당 500원';
  assert.deepEqual(await off('굿즈 공방', goods, at([['아크릴 키링 30개 양면 인쇄로 해 주세요', 225000], ['아크릴 키링 30개 양면 인쇄로 하고 싶습니다', 225000], ['아크릴 키링 30개 개별 포장 부탁드려요', 195000], ['아크릴 키링 30개 양면 인쇄랑 개별 포장 해 주세요', 240000], ['아크릴 키링 30개 양면 인쇄 되나요?', 180000],
    ['아크릴 키링 30개 양면으로 해 주세요', 0], ['아크릴 키링 30개요. 그중 10개만 양면 인쇄로 해 주세요', 0], ['아크릴 키링 10개랑 레진 키링 5개 개별 포장 해 주세요', 0]])), []);
  assert.deepEqual(await off('캠핑 장비 대여', '4인 텐트 1박 35,000원; 텐트 설치 한 번 추가금 20,000원', [['28일 오후 3시에 4인 텐트 1박이요. 텐트 설치도 해 주세요', 55000], ['28일 오후 3시에 4인 텐트 2박이요. 텐트 설치도 해 주세요', 90000], ['28일 오후 3시에 4인 텐트 1박이요. 설치는 저희가 할게요', 35000]]), []);
  // 「개별 포장해서 가져갈게요」는 포장해 둔 것을 찾아가신다는 말이다
  const canon = { ...SHOPS.mix, industry: '굿즈 공방', products: '', pricing: goods }, say = text => reply('mix', text, {}, { ctx: { canon } });
  for (const [shop, text, bare] of [[canon, '레진 키링 여섯 개 개별 포장해서 29일 오후 6시에 가져갈게요', 54000], [SHOPS.plain, '28일 3시에 딸기 케이크 하나요. 토퍼 꽂아서 가져갈게요', 30000]]) assert.notEqual((await reply('mix', text, {}, { ctx: { canon: shop } })).quote?.amount, bare, text);
  // 더하신 것이 있으면 모두 얼마인지까지 적고, 되는지만 물으셨으면 하나에 얼마인지 알려 드린다
  assert.deepEqual(lines(await say('아크릴 키링 10개 개별 포장해 주세요')).slice(1, 4), ['아크릴 키링 10개 60,000원', '개별 포장 10개 5,000원', '모두 65,000원입니다.']);
  assert.ok(lines(await say('아크릴 키링 10개 양면 인쇄 되나요?')).some(x => x.startsWith('양면 인쇄는 1개당 1,500원이 더해집니다.')));
  assert.doesNotMatch((await say('아크릴 키링 개별 포장 되나요? 추가금 있어요?')).text, /6,500원/);
  assert.match((await reply('mix', '딸기 케이크 1호 레터링 추가하면 얼마예요?')).text, /레터링은 3,000원이 더해집니다/);
});

test('이미 지난 때를 바라셨으면 가장 빠른 때를 여쭙고, 한 번에 만들 수 있는 수를 넘으면 나누어 받으실지 여쭌다. 까닭이 둘이면 둘 다 알린다', async () => {
  const past = await reply('mix', '오늘 오전 8시에 딸기 케이크 1호 하나요');
  assert.equal(past.kind, 'offer');
  assert.match(past.text, /말씀하신 때까지는 준비가 어렵습니다\. 12월 25일 금요일 오전 10시/);
  assert.deepEqual(past.why, ['12월 24일 목요일 오전 8시는 받을 수 없어 다른 때를 여쭙니다. 이미 지난 시각입니다.']);
  const facts = new Map([['시간당 제작 한도', '5개'], ['하루 제작 한도', '20개']].map(([field, value]) => [field, { field, value }])), many = text => reply('mix', text, {}, { ctx: { facts } });
  const split = '나누어 받으실 수 있을까요?', mon = await many('28일 오후 3시에 초코 쿠키 30개요'), sun = await many('27일 오후 3시에 초코 쿠키 30개요');
  assert.deepEqual([mon.kind, lines(mon).at(-1)], ['offer', `한 시간에 5개, 하루에 20개까지 준비할 수 있습니다. ${split}`]);
  assert.deepEqual(mon.why, ['12월 28일 월요일 오후 3시는 받을 수 없어 나누어 받으실 수 있는지 여쭙니다. 30개는 시간당 제작 한도 5개와 하루 제작 한도 20개를 넘습니다.']);
  assert.equal(lines(sun).at(-1), `말씀하신 12월 27일 일요일은 쉬는 날입니다. 한 시간에 5개, 하루에 20개까지 준비할 수 있습니다. ${split}`);
  assert.match(sun.why[0], /하루 제작 한도 20개를 넘습니다\. 휴무일입니다\.$/);
});

test('같은 이름에 수마다 값을 적어 두셨으면 부르신 수의 값으로 셈하고, 지난번 것 그대로라고 하시면 미리 셈하지 않는다', async () => {
  const at = list => list.map(([say, want]) => ['28일 오후 3시까지 ' + say, want]);
  assert.deepEqual(await off('인쇄소', '명함 100장 20,000원; 명함 200장 35,000원', at([['명함 200장이면 얼마예요?', 35000], ['명함 200장은 얼마예요?', 35000], ['명함 200장이요', 35000], ['명함 100장이요. 300장이면 얼마예요?', 0]])), []);
  assert.deepEqual(await off('답례품 공방', '쿠키 10개 10,000원; 쿠키 20개 18,000원; 마카롱 2,000원', at([['쿠키 20개면 얼마예요?', 18000]])), []);
  assert.equal((await reply('mix', '저번에 맞춘 카드지갑 그대로 2개 더 만들어 주세요', {}, { ctx: { canon: { ...SHOPS.mix, industry: '가죽 공방', products: '', pricing: '카드지갑 35,000원; 키링 15,000원' } } })).kind, 'write');
});

test('시간이나 무게로 파는 것을 얼마나 찾으시는지 적지 않으셨으면 하나로 셈하지 않고 여쭌다', async () => {
  const ROOM = ['합주실', '합주실 1시간 18,000원; 개인 연습실 1시간 8,000원'], D = '28일 오후 3시에 ', canon = { brandName: '담소', industry: ROOM[0], products: '', pricing: ROOM[1], hours: HOURS };
  const r = await reply('now', D + '합주실 예약하고 싶어요', {}, { ctx: { canon } });
  assert.deepEqual([r.kind, r.quote, /합주실 1시간은 18,000원입니다/.test(r.text), /몇 시간 이용하실지/.test(r.text)], ['ask', null, true, true]);
  assert.equal((await reply('now', '2시간이요', { target: { after: after([D + '합주실 예약하고 싶어요']) } }, { ctx: { canon } })).quote?.amount, 36000);
  assert.deepEqual(await off(...ROOM, [[D + '합주실 2시간이요', 36000], ['합주실 28일 오후 3시부터 2시간이요', 36000], [D + '합주실 예약할게요. 두 시간 쓸게요', 36000], [D + '합주실 2시간 쓸 수 있나요?', 36000], ['28일 오후 1시부터 3시까지 합주실 예약할게요', 0], ['합주실 2시간 썼는데요 ' + D + '또 예약할게요', 0]]), []);
  assert.match((await reply('now', '28일 5시에 공연인데 3시부터 합주실 2시간 쓸게요', {}, { ctx: { canon } })).text, /오후 3시에 합주실 2시간/);
  assert.equal((await reply('tteok', '2kg이요', { target: { after: after([D + '꿀떡 주문할게요']) } })).quote?.amount, 36000);
  assert.deepEqual(await wrong('tteok', [D + '꿀떡 주문할게요'], r => r.quote || !/원하시는 수량을/.test(r.text)), []);
  assert.deepEqual(await wrong('tteok', [D + '꿀떡 하나 주문할게요'], r => r.quote?.amount !== 18000), []);
  // 가격표의 「청소비」만 읽었으면 그것으로 견적을 쓰지 않는다
  assert.deepEqual(await off('파티룸', '파티룸 대관 1시간 30,000원; 청소비 20,000원', [['28일 오후 1시부터 2시간이요. 청소비까지 다 해서 얼마예요?', 0]]), []);
});

/* 가게(업종, 상품 칸, 가격표)마다 손님 글과 견적 금액을 견준다. 0은 견적을 쓰지 않는 것이다 */
async function costs(list) {
  const out = [];
  for (const [industry, products, pricing, says, more] of list) for (const [say, want] of says) {
    const got = (await reply('mix', '28일 오후 3시에 ' + say, {}, { ctx: { canon: { ...SHOPS.mix, industry, products, pricing, ...more } } })).quote?.amount || 0;
    if (got !== want) out.push(`${pricing || JSON.stringify(more)} | ${say} → ${got}`);
  }
  return out;
}
const forms = (name, price) => [`${name} ${price}`, `${name} 추가금 ${price}`, `${name} 추가 ${price}`, `${name} 추가 비용 ${price}`, `${name} 추가 시 ${price}`, `${name} +${price}`, `${name}: ${price}`, `${name} ${price} 추가`, `${name}(+${price})`, `추가금: ${name} ${price}`, `옵션) ${name} ${price}`, `${name} 추가 ${price.replace(',000', '천')}`];

test('더 받는 값은 「추가금」이라고 적지 않은 가격표에서도 견적에 더하고, 얼마인지 정해지지 않으면 견적을 쓰지 않는다', async () => {
  const cake = (plus, says) => ['케이크 공방', '딸기 케이크', `딸기 케이크 1호 45,000원; ${plus}`, says], letter = '딸기 케이크 1호 하나요. 문구는 「생일 축하해」로 부탁드려요';
  assert.deepEqual(await costs([...forms('레터링', '3,000원'), ...forms('레터링 문구', '3,000원'), '문구 3,000원', '글씨 추가금 3,000원', '레터링비 3,000원'].map(x => cake(x, [[letter, 48000], ['딸기 케이크 1호 하나요', 45000], ['딸기 케이크 1호 하나요. 레터링은 없이요', 45000]]))), []);
  assert.deepEqual(await costs(['레터링 1글자당 추가금 500원', '레터링 3,000원~5,000원', '레터링 3,000~5,000원', '레터링(5자 이내) 3,000원', '레터링 별도 문의', '초콜릿 레터링 5,000원', '레터링/토퍼 추가 3,000원'].map(x => cake(x, [[letter, 0], ['딸기 케이크 1호 하나요', 45000]]))), []);
  // 레터링이 케이크의 이름이면 더 받는 값이 아니다. 그 케이크를 찾으셨는데 레터링 추가금도 적혀 있으면 이미 든 값인지 몰라 정하지 않는다
  assert.deepEqual(await costs([
    cake('도시락 케이크 20,000원; 미니 레터링 25,000원; 레터링 45,000원', [['미니 레터링 하나요. 문구는 「생일 축하해」로 부탁드려요', 25000], ['딸기 케이크 1호 하나요', 45000], ['딸기 케이크 1호 하나요. 문구는 「생일 축하해」로 부탁드려요', 0]]),
    cake('레터링 케이크 1호 55,000원; 레터링 추가 3,000원', [['레터링 케이크 1호 하나요. 문구는 「생일 축하해」로 부탁드려요', 0], ['레터링 케이크 1호 하나요', 55000], ['딸기 케이크 1호 하나요. 문구는 「생일 축하해」로 부탁드려요', 48000]]),
  ]), []);
  // 값을 읽지 못한 줄이어도 그 이름을 부르시면 빼놓고 셈하지 않는다. 값에 대한 안내는 부탁하시는 물건이 아니다
  assert.deepEqual(await costs(['토퍼 3,000~5,000원', '토퍼 3000', '토퍼 별도 문의'].map(x => cake(x, [['딸기 케이크 1호 하나요. 토퍼도 넣어 주세요', 0], ['딸기 케이크 1호 하나요', 45000]]))), []);
  assert.deepEqual(await costs([cake('재방문 10% 할인; 예약금 10,000원; 택배비 별도; 대량 주문은 별도 문의', [['딸기 케이크 1호 하나 주문 예약할게요', 45000]])]), []);
  // 가격표에 함께 적은 주소와 전화번호의 숫자는 값이 아니다
  assert.deepEqual(await costs([cake('주소 서울시 마포구 월드컵로 123; 전화 02-000-0000; 토퍼 5천원', [['딸기 케이크 1호 하나요. 마포구에서 갈게요', 45000], ['딸기 케이크 1호 하나요. 토퍼도 넣어 주세요', 0]])]), []);
  // 가게 업무에 이름과 값을 나눠 등록한 품목도 같다
  assert.deepEqual(await costs([['케이크 공방', '딸기 케이크', '', [[letter, 48000], ['딸기 케이크 1호 하나요', 45000]], { priceList: { typed: '', rows: [{ item: '딸기 케이크 1호', price: 45000 }, { item: '레터링', price: 3000 }] } }]]), []);
  assert.deepEqual(await costs(forms('선물 포장', '3,000원').map(x => ['꽃집', '장미 꽃다발', `장미 꽃다발 35,000원; ${x}`, [['장미 꽃다발 하나요. 선물 포장해 주세요', 38000], ['장미 꽃다발 하나요', 35000], ['장미 꽃다발 2개요. 선물 포장해 주세요', 0]]])), []);
  assert.deepEqual(await costs(['개별 포장 1개당 500원', '개별 포장 1개당 추가 500원', '개별 포장 추가 1개당 500원', '개별 포장 개당 +500원'].map(x => ['공방', '레진 키링', `레진 키링 9,000원; ${x}`, [['레진 키링 6개요. 개별 포장해 주세요', 57000], ['레진 키링 6개요', 54000]]])), []);
  // 포장해 드리는 일을 파는 가게에서는 그것이 상품이다
  assert.deepEqual(await costs([['선물 포장 전문점', '선물 포장, 보자기 포장', '선물 포장 5,000원; 보자기 포장 8,000원', [['선물 포장 하나요', 5000], ['보자기 포장 2개요', 16000]]]]), []);
  // 「보정은 자연스럽게」는 본디 하는 일을 어떻게 해 달라는 말씀이다. 몇 장인지나 더해 달라는 말씀이 있어야 값을 더한다
  const photo = fees => ['사진관', '가족사진, 증명사진', `가족사진 250,000원; 증명사진 30,000원; ${fees}`], how = ['보정은 자연스럽게 부탁드려요', '보정 잘해 주세요'].map(say => [`증명사진 찍을게요. ${say}`, 30000]);
  assert.deepEqual(await costs([[...photo('보정 추가금 10,000원; 드론 촬영 추가금 50,000원'), [...how, ['증명사진 찍을게요. 자연스럽게 보정 부탁드려요', 30000], ['증명사진 찍을게요. 보정 2장 추가요', 50000], ['증명사진 찍을게요. 보정도 해 주세요', 40000], ['증명사진 찍을게요. 드론 촬영 예쁘게 부탁드려요', 80000]]],
    [...photo('보정 추가 1장 10,000원; 시안 추가 30,000원'), [...how, ['증명사진 찍을게요. 보정도 해 주세요', 0]]]]), []);
  // 셈에 넣은 수를 넣지 않았다고 알리거나, 답한 말을 답할 말로 남기지 않는다
  for (const say of ['인화 5장 추가요', '인화 5장 부탁드려요']) {
    const r = await reply('mix', `28일 오후 3시에 증명사진 찍을게요. ${say}`, {}, { ctx: { canon: { ...SHOPS.mix, industry: '사진관', products: '증명사진', pricing: '증명사진 30,000원; 인화 추가금 5,000원' } } });
    assert.deepEqual([r.quote?.amount, r.open, /분량/.test(seen(r))], [55000, [], false], say);
  }
  // 줄여 부르셨으면 얼마를 더할지 정하지 않고 넘어가지 않는다. 없다고 하신 것은 더할 것이 아니다
  assert.deepEqual(await costs([['미용실', '커트, 펌', '커트 25,000원; 펌 90,000원; 디자이너 지명 +5,000원', [['커트 예약할게요. 지명은 없어요', 25000], ['커트 예약할게요. 지명은 따로 없어요', 25000], ['커트 예약할게요. 지명 할게요', 0], ['커트 예약할게요. 디자이너 지명도 할게요', 30000]]]]), []);
  assert.deepEqual(await costs(['추가금 ', '추가 ', '+'].map(x => ['가죽 공방', '반지갑, 키링', `반지갑 89,000원; 키링 15,000원; 선물 상자 ${x}4,000원; 이니셜 각인 ${x}5,000원`, [['반지갑 하나 상자에 담아 주세요', 0], ['키링 하나에 각인 J 넣어 주세요', 0], ['키링 하나요', 15000], ['키링 하나요. 이니셜 각인해 주세요', 20000]]])), []);
});

test('덧붙이신 것만 읽었거나 두 양 사이로 말씀하셨으면 그 값으로 견적을 쓰지 않는다', async () => {
  assert.deepEqual(await costs([
    ['애견 미용실', '소형견 전체미용, 탄산스파', '소형견 전체미용 55,000원; 탄산스파 20,000원', [['비숑 전체미용+탄산스파 해주세요', 0], ['탄산스파 해주세요', 20000]]],
    ['피부 관리실', '리프팅관리, 앰플', '리프팅관리 90분 120,000원; 앰플 15,000원', [['리프팅 받고 앰플도 넣고 싶어요', 0], ['앰플 예약할게요', 15000]]],
    ['베이커리', '쿠키', '쿠키 2,000원', [['쿠키 추가 주문이요. 10개요', 20000]]],
    ['떡집', '꿀떡', '꿀떡 1kg 18,000원', [['꿀떡 1kg에서 2kg 정도 필요해요', 0], ['꿀떡 1kg부터 2kg까지 생각해요', 0], ['꿀떡 2kg 필요해요', 36000]]],
    ['합주실', '합주실', '합주실 1시간 18,000원', [['합주실 2시간에서 3시간 쓸게요', 0], ['합주실 2시간 쓸게요', 36000]]],
    ['펜션', '커플룸', '커플룸 1박 100,000원', [['커플룸 1박에서 2박 생각 중이에요', 0], ['커플룸 2박이요', 200000]]],
  ]), []);
});

test('더 받는 값을 한 줄에 여럿 적거나 말을 덧붙여 적으셔도 제 값으로 셈하고, 이름이 겹쳐도 부르신 것 하나만 더한다', async () => {
  const shop = (industry, products, pricing, says) => [industry, products, pricing, says], cake = (plus, says) => ['케이크 공방', '딸기 케이크', `딸기 케이크 1호 45,000원; ${plus}`, says.map(([say, want]) => [`딸기 케이크 1호 하나요. ${say}`, want])], TOP = '토퍼도 넣어 주세요', INK = '문구는 「생일 축하해」로 부탁드려요';
  assert.deepEqual(await costs([
    ...['추가 옵션: 토퍼 5,000원, 레터링 3,000원', '레터링 추가 3,000원, 토퍼 추가 5,000원', '레터링 +3,000원 / 토퍼 +5,000원', '토퍼 5천원 추가, 레터링 3천원 추가', '* 토퍼 추가 5,000원 * 레터링 추가 3,000원', '옵션 레터링 3,000원; 옵션 토퍼 5,000원'].map(x => cake(x, [[TOP, 50000], [INK, 48000]])),
    ...['레터링 가격은 3,000원', '레터링 유료 3,000원', '레터링 추가는 3,000원', '레터링 추가 가능 3,000원', '※ 레터링 추가 3,000원', '▪ 레터링 추가 3,000원', '2) 레터링 추가 3,000원', '[추가금] 레터링 3,000원', '레터링 (한글) 3,000원', '문구 작성 3,000원', '레터링 추가 삼천원'].map(x => cake(x, [[INK, 48000], ['레터링은 없이요', 45000]])),
    ...['토퍼는 5,000원 추가', '토퍼는 별도 5,000원', '토퍼 추가 오천원', '토퍼 추가금 5천원'].map(x => cake(x, [[TOP, 50000]])),
    shop('꽃집', '장미 꽃다발', '장미 꽃다발 35,000원; 선물 포장은 3,000원 추가', [['장미 꽃다발 하나요. 선물 포장해 주세요', 38000]]),
    shop('꽃집', '장미 꽃다발', '장미 꽃다발 35,000원; 선물포장 3,000원', [['장미 꽃다발 하나요. 선물 포장해 주세요', 38000]]),
    shop('네일샵', '젤네일', '젤네일 50,000원; 파츠는 개당 1,000원 추가', [['젤네일이요. 파츠 3개 추가할게요', 53000]]),
    // 이름이 겹치면 부르신 것 하나다
    cake('토퍼 추가 3,000원; 숫자 토퍼 추가 5,000원', [['숫자 토퍼도 부탁드려요', 50000], [TOP, 48000]]), shop('꽃집', '장미 꽃다발', '장미 꽃다발 35,000원; 포장 추가금 2,000원; 선물 포장 추가금 5,000원', [['장미 꽃다발 하나요. 선물 포장해 주세요', 40000], ['장미 꽃다발 하나요. 포장해 주세요', 37000], ['장미 꽃다발 하나요. 선물용으로 포장해 주세요', 0]]),
    // 「초코 케이크」 가게의 초
    shop('케이크 공방', '딸기 케이크, 초코 케이크', '딸기 케이크 1호 45,000원; 초코 케이크 1호 42,000원; 초 추가 500원', [['딸기 케이크 1호 하나요. 초 3개 넣어 주세요', 46500], ['초코 케이크 1호 하나요', 42000]]),
    // 옵션이라고 적었어도 상품의 값이면 더하지 않는다
    shop('사진관', '', '가족사진 250,000원; 옵션 촬영 200,000원', [['가족사진이요', 250000]]),
  ]), []);
});

test('더 받는 값에 조건이 붙었거나 같은 이름에 값이 둘이거나 값을 적지 않으셨으면 그것을 부르신 글에 견적을 쓰지 않는다', async () => {
  const cake = (plus, say) => ['케이크 공방', '딸기 케이크', `딸기 케이크 1호 45,000원; ${plus}`, [[`딸기 케이크 1호 하나요. ${say}`, 0], ['딸기 케이크 1호 하나요', 45000]]], TOP = '토퍼도 넣어 주세요', INK = '문구는 「사랑해」로 부탁드려요';
  assert.deepEqual(await costs([
    ...['토퍼 +3,000원~+5,000원', '토퍼 추가 3,000원 또는 5,000원', '토퍼 추가금 3천~5,000원', '토퍼 최소 3,000원부터', '토퍼 3,000원 이상', '토퍼 추가비 별도', '토퍼 추가 별도 문의', '토퍼 추가 비용 발생', '토퍼 추가 3,000원; 토퍼 추가 5,000원', '토퍼 +5000원; 토퍼 추가금 3,000원', '토퍼 별도 문의; 토퍼 추가 3,000원'].map(x => cake(x, TOP)),
    ...['레터링 3,000원에서 5,000원', '레터링 3,000원 ~ 최대 5,000원', '레터링 추가 비용 있음', '레터링 금액 문의', '레터링 추가 3,000원; 레터링 +5,000원', '한글 레터링 3,000원; 영문 레터링 2,000원'].map(x => cake(x, INK)),
    ...['초 500~1,000원', '초 500원부터', '초 1000', '초 3개 500원'].map(x => cake(x, '초도 하나 넣어 주세요')), cake('포장비 1,000원 (2개 이상 2,000원)', '포장해 주세요'), cake('선물 포장 추가비 별도', '선물 포장해 주세요'),
    // 레터링이라는 케이크를 파는 가게의 값은 문구 값이 아니다
    ['케이크 공방', '도시락, 레터링, 2단 케이크', '도시락 20,000원; 레터링 35,000원; 2단 케이크 90,000원', [['도시락 하나요. 문구는 「사랑해」로 부탁드려요', 0], ['2단 케이크 하나요', 90000]]],
    ['꽃집', '장미 꽃다발', '장미 꽃다발 35,000원; 선물포장 3,000원', [['장미 꽃다발 하나요. 선물용으로 포장해 주세요', 0]]], ['가죽 공방', '반지갑', '반지갑 89,000원; 이니셜각인 +5,000원', [['반지갑 하나에 각인 J 넣어 주세요', 0]]],
  ]), []);
});

test('글자 수에 따라 다른 레터링 값은 띄어쓰기를 어떻게 세어도 같을 때만 더하고, 문구를 아직 모르면 어떻게 받는지 답장에 적는다', async () => {
  const cake = (plus, says) => ['케이크 공방', '딸기 케이크', `딸기 케이크 1호 45,000원; ${plus}`, says.map(([say, want]) => [`딸기 케이크 1호 ${say}로 부탁드려요`, want])], [short, long] = ['하나요. 문구는 「사랑해」', '하나요. 문구는 「열두번째생일을축하해요」'];
  assert.deepEqual(await costs([
    ...['레터링 10자 초과 시 3,000원', '레터링 5자까지 무료, 6자부터 3,000원', '레터링 5글자 초과 시 3천원', '레터링 10자 이내 무료, 초과 시 3,000원', '레터링 기본 무료, 10자 초과 시 3,000원'].map(x => cake(x, [[short, 45000], [long, 48000]])),
    cake('레터링 5자까지 무료, 6자부터 3,000원', [['하나요. 문구는 「사랑해 우리」', 0], ['하나요. 문구는 「사랑해 우리딸」', 48000]]), cake('레터링 3,000원 (10자 이내)', [[short, 48000], [long, 0]]),
    // 한 번만 받는 값은 여러 개여도 한 번이다
    cake('레터링 한 번 추가 3,000원', [['3개요. 문구는 「사랑해」', 138000]]), cake('레터링 1회 3,000원', [['3개요. 문구는 「사랑해」', 138000]]), cake('레터링 개당 추가 3,000원', [['3개요. 문구는 「사랑해」', 144000]]),
  ]), []);
  const ask = (plus, say) => reply('mix', `28일 오후 3시에 딸기 케이크 1호 하나요. ${say}`, {}, { ctx: { canon: { ...SHOPS.mix, products: '딸기 케이크', pricing: `딸기 케이크 1호 45,000원; ${plus}` } } });
  for (const [plus, said] of [['레터링 5자까지 무료, 6자부터 3,000원', '레터링은 5자까지 추가금 없이 해 드리고, 넘으면 3,000원이 더해집니다.'], ['레터링 1글자당 500원', '레터링은 1글자당 500원이 더해집니다.'], ['레터링 3,000원 (10자 이내)', '레터링은 10자까지 3,000원이 더해집니다.']]) for (const say of ['레터링도 해 주세요', '레터링은 얼마예요?']) {
    const r = await ask(plus, say);
    assert.deepEqual([lines(r).some(x => x.startsWith(`${said} 넣으실 문구를 알려 주세요.`)), r.open], [true, []], `${plus} / ${say}`);
  }
  // 얼마인지 모르거나 적어 두지 않으셨으면 사장님께 알린다
  assert.match((await ask('레터링 추가 비용 있음', '레터링도 해 주세요')).why.join(' '), /레터링에 더 받을 값은 정하지 못해/);
  assert.match((await ask('토퍼 추가 3,000원', '레터링은 얼마예요?')).why.join(' '), /가격표에 레터링 추가금이 없어/);
});

test('몇 컷, 몇 벌로 부르신 더하는 것은 그 수만큼 셈하고, 본디 드는 것과 더하시는 것 가운데 어느 쪽인지 모르면 견적을 쓰지 않는다', async () => {
  const photo = (plus, says) => ['사진관', '가족사진', `가족사진 250,000원; ${plus}`, says.map(([say, want]) => [`가족사진이요. ${say}`, want])], cake = (plus, says) => ['케이크 공방', '딸기 케이크', `딸기 케이크 1호 45,000원; 딸기 케이크 2호 55,000원; ${plus}`, says];
  assert.deepEqual(await costs([
    photo('보정 1컷당 추가금 10,000원', [['보정 2컷 추가할게요', 270000]]), photo('인화 추가금 5,000원', [['인화 3매 추가할게요', 265000]]),
    ...['의상 추가금 20,000원', '의상 추가 1벌 20,000원'].map(x => photo(x, [['의상 두 벌 추가할게요', 290000], ['의상 하나 추가할게요', 270000], ['의상 2벌로 할게요', 0], ['의상은 직접 가져갈게요', 250000]])),
    ['카페', '아메리카노', '아메리카노 4,500원; 샷 추가 500원', [['아메리카노 하나요. 샷 두 번 추가해 주세요', 5500]]], ['식당', '갈비탕', '갈비탕 12,000원; 공깃밥 추가 1,000원', [['갈비탕 하나요. 공깃밥 두 공기 추가해 주세요', 14000]]],
    // 되면 넣어 달라는 부탁과, 넣고 다른 것은 빼 달라는 부탁
    cake('토퍼 추가 3,000원', [...['토퍼도 가능하시면 같이 부탁드려요', '토퍼도 가능할까요? 가능하면 넣어 주세요', '토퍼 넣고 초만 빼주세요', '토퍼 넣고 초 필요 없어요', '토퍼도 넣고 포크랑 나이프는 필요없어요'].map(x => [`딸기 케이크 1호 하나요. ${x}`, 48000]), ['딸기 케이크 1호 하나요. 토퍼도 가능할까요?', 45000]]),
    // 상품을 따로따로 세신 뒤의 「하나씩」은 모두 몇 개인지 모른다
    cake('토퍼 추가 3,000원', [['딸기 케이크 1호 하나 2호 하나요. 토퍼도 하나씩요', 0], ['딸기 케이크 1호 2개요. 토퍼 하나씩 넣어 주세요', 96000]]),
    ['꽃집', '장미 꽃다발, 튤립 꽃다발, 화병', '장미 꽃다발 35,000원; 튤립 꽃다발 30,000원; 화병 12,000원', [['장미 꽃다발 하나, 튤립 꽃다발 하나요. 화병 하나씩 넣어 주세요', 0], ['장미 꽃다발이랑 튤립 꽃다발 하나씩요', 65000]]],
    // 함께 받으시는 것을 읽지 못했으면 덧붙이신 것만으로 쓰지 않는다
    ['피부 관리실', '리프팅관리, 앰플', '리프팅관리 90분 120,000원; 앰플 15,000원', [['리프팅 받고 앰플 하나 추가요', 0], ['리프팅 받고 앰플 포함해서 얼마예요?', 0]]],
  ]), []);
});

test('몇 시간 쓰실지 모르면 곁들이의 수로 셈하지 않고, 「두 시간 하고 반」을 두 시간으로 줄이지 않는다', async () => {
  const room = plus => ['합주실', '합주실', `합주실 1시간 18,000원${plus}`], mic = room('; 마이크 추가 3,000원');
  assert.deepEqual(await costs([[...mic, [['합주실 예약할게요. 마이크도 하나 주세요', 0], ['합주실 예약할게요. 마이크 2개 주세요', 0], ['합주실 2시간이요. 마이크 하나 추가요', 39000]]], [...room(''), [...['2시간 하고 반', '한 시간 하고 반', '두 시간 반'].map(x => [`합주실 ${x} 쓰고 싶어요`, 0]), ['합주실 두 시간 쓰고 싶어요', 36000]]]]), []);
  for (const say of ['마이크 2개 주세요', '마이크 두 개 추가요']) assert.doesNotMatch((await reply('mix', `28일 오후 3시에 합주실 예약할게요. ${say}`, {}, { ctx: { canon: { ...SHOPS.mix, industry: mic[0], products: mic[1], pricing: mic[2] } } })).text, /0개|(?<![\d,])0원|모두/, say);
});

test('이미 하신 주문, 보내신 돈, 약속을 옮기자는 말에는 글을 미리 쓰지 않고, 단골의 새 주문과 다른 곳 이야기는 막지 않는다', async () => {
  const shop = ['베이커리', '쿠키, 딸기 케이크', '쿠키 2,000원; 딸기 케이크 1호 45,000원'], canon = { ...SHOPS.mix, industry: shop[0], products: shop[1], pricing: shop[2] }, say = text => reply('mix', text, {}, { ctx: { canon } }), CAKE = '28일 오후 3시에 딸기 케이크 1호 하나';
  for (const tail of ['요. 입금은 김가람 이름으로 했습니다', '요. 예약금은 제 이름으로 보냈어요', '요. 예약금 만원 보내드렸습니다', '요. 방금 입금하고 연락드립니다', ' 예약해뒀는데요. 확인 부탁드려요', ' 예약했어요', ' 주문 넣었는데 확인 부탁드립니다', ' 예약한 사람입니다', '요. 픽업 시간 좀 바꿀 수 있을까요?', '요. 픽업을 한 시간 늦춰 주세요', '요. 시간 좀 당길 수 있나요?']) {
    const r = await say(CAKE + tail);
    assert.deepEqual([r.text, r.quote], ['', null], tail);
  }
  const bad = [];
  for (const [text, want] of [['저번에 주문했는데 너무 맛있어서 또 주문해요. 28일 오후 3시에 쿠키 10개요', 20000], ['지난번에 주문했어요. 너무 맛있어서 또 시키려고요. 28일 오후 3시에 쿠키 10개요', 20000], ['친구가 예약했어요. 저도 하고 싶어서요. 28일 오후 3시에 쿠키 10개요', 20000], 
    ['28일 오후 3시에 쿠키 10개 주문했으면 좋겠어요', 20000], ['28일 오후 3시에 쿠키 10개요. 입금하고 연락드리면 되나요?', 20000], ['28일 오후 3시에 쿠키 10개요. 예약금은 오늘 보내드릴게요', 20000], ['케이크는 다른 데 예약했고요 28일 오후 3시에 쿠키 10개만요', 0]]) {
    const got = (await say(text)).quote?.amount || 0;
    if (got !== want) bad.push(`${text} → ${got}`);
  }
  assert.deepEqual(bad, []);
  assert.match((await say('28일에 파티룸 예약했어요. 오후 3시에 쿠키 10개 찾으러 갈게요')).text, /쿠키 10개는 모두 20,000원입니다/);
});

test('우리가 여쭌 문구와 때에 답하시면 앞서 부탁하신 레터링과 토퍼를 빼놓고 견적을 쓰지 않는다', async () => {
  const canon = { ...SHOPS.mix, products: '딸기 케이크', pricing: '딸기 케이크 1호 45,000원; 레터링 추가금 2,000원; 토퍼 추가금 3,000원' }, bad = [];
  const again = (asked, say) => reply('mix', say, { target: { after: after([`28일에 딸기 케이크 1호 하나요. ${asked}`]) } }, { ctx: { canon } });
  for (const [asked, say, want] of [['레터링도 해 주세요', '3시요. 생일 축하해로 해 주세요', 47000], ['레터링도 해 주세요', '3시요! "엄마 사랑해"로 부탁드려요', 47000], ['토퍼는 얼마예요?', '3시요. 넣어 주세요', 48000], ['토퍼도 되나요?', '3시요. 그럼 하나 넣어 주세요', 48000]]) {
    const got = (await again(asked, say)).quote?.amount || 0;
    if (got !== want) bad.push(`${asked} // ${say} → ${got}`);
  }
  assert.deepEqual(bad, []);
  // 문구를 아직 적지 않으셨으면 그 값이 빠졌다고 알리고, 사연을 케이크에 적을 말로 삼지 않는다
  for (const say of ['3시요', '3시에 갈게요 감사합니다', '3시요. 저희 엄마 생신이라 축하해 드리려고요']) {
    const r = await again('레터링도 해 주세요', say);
    assert.deepEqual([r.quote?.amount, /생신이라/.test(r.text), /레터링|문구/.test([r.text, ...r.open, ...r.why].join(' '))], [45000, false, true], say);
  }
});

test('상품 이름에 조사를 붙여 적은 가격표도 이름으로 읽는다. 곁들이의 값을 빼고 견적을 세우지 않고, 답장에도 조사를 옮기지 않는다', async () => {
  const NAIL = '젤네일 50,000원; 연장은 1개당 5,000원; 파츠는 개당 1,000원', SAID = '젤네일은 50,000원; 케어는 20,000원';
  assert.deepEqual(await costs([
    ['네일샵', '젤네일, 연장, 파츠', NAIL, [['젤네일이요', 50000], ['젤네일이요. 연장 2개 할게요', 0], ['젤네일이요. 연장도 할게요', 0], ['젤네일이요. 파츠 3개요', 0]]],
    ['네일샵', '젤네일, 케어', SAID, [['젤네일이요', 50000], ['케어 할게요', 20000], ['젤네일이랑 케어요', 70000]]],
    ['사진관', '가족사진, 액자', '가족사진은 250,000원; 액자는 1개 30,000원', [['가족사진이요', 250000], ['가족사진이요. 액자도 추가해 주세요', 0], ['액자 2개요', 60000]]],
    ['케이크', '딸기 케이크, 토퍼', '딸기 케이크는 1호 45,000원; 토퍼는 5,000원', [['딸기 케이크 1호 하나요', 45000], ['딸기 케이크 1호 하나에 토퍼도요', 0]]],
    // 이름이 은이나 는으로 끝나는 상품은 그대로다
    ['공방', '순은, 반지', '순은 50,000원; 반지 30,000원', [['순은 하나요', 50000], ['반지 하나요', 30000]]],
  ]), []);
  const r = await reply('mix', '28일 오후 3시에 젤네일이요', {}, { ctx: { canon: { ...SHOPS.mix, industry: '네일샵', products: '젤네일, 케어', pricing: SAID } } });
  assert.match(r.text, /젤네일 가능합니다/);
  assert.deepEqual([r.why.some(s => /젤네일은/.test(s)), /젤네일은/.test(r.text)], [false, false]);
});

test('적어 두신 상품인데 값만 또렷하지 않으면 손님께 가격표에 없다고 하지 않고, 사장님께 값을 여쭌다', async () => {
  const ask = (industry, products, pricing, text) => reply('mix', text, {}, { ctx: { canon: { ...SHOPS.mix, industry, products, pricing } } });
  for (const [industry, products, pricing, text, item] of [
    ['케이크 공방', '딸기 케이크, 초코 케이크', '딸기 케이크 1호 45,000원; 초코 케이크 시가', '초코 케이크 얼마예요?', '초코 케이크'],
    ['케이크 공방', '딸기 케익, 초코 케익', '딸기 케익 1호 45,000원', '초코 케이크 하나 28일 오후 3시에 될까요?', '초코 케이크'],
    ['꽃집', '꽃다발', '꽃다발 30,000원; 화환은 가격 문의', '화환 얼마예요?', '화환'],
    ['미용실', '커트, 펌, 매직', '커트 20,000원; 펌 80,000원; 매직 80,000원부터', '매직 얼마예요?', '매직'],
  ]) {
    const r = await ask(industry, products, pricing, text);
    assert.deepEqual([r.kind, r.text, r.need, r.item, r.why[0]], ['write', '', 'price', item, `가격표에서 「${item}」 값을 찾지 못해 견적을 미리 쓰지 않았습니다.`], pricing);
  }
  assert.match((await ask('케이크 공방', '딸기 케이크', '딸기 케이크 1호 45,000원', '초코 케이크 얼마예요?')).text, /말씀하신 초코 케이크는 지금 가격표에 없습니다\./, '정말 적어 두지 않으신 상품');
});

test('더하는 것은 값을 무엇마다 받으시는지와 찾으시는 수와 말씀하신 수로 몇 번인지 정하고, 하나라도 모르면 견적을 쓰지 않는다', async () => {
  const cake = (plus, says) => ['케이크 공방', '딸기 케이크', `딸기 케이크 30,000원; ${plus}`, says.map(([say, want]) => [`딸기 케이크 ${say}`, want])], room = (plus, says) => ['합주실', '합주실', `합주실 1시간 18,000원; ${plus}`, says.map(([say, want]) => [`합주실 2시간이요. ${say}`, want])];
  const FEAST = ['출장 뷔페', '출장 뷔페', '출장 뷔페 1인 28,000원; 조식 1인 추가금 2,000원; 서빙 직원 1명 추가금 90,000원'];
  assert.deepEqual(await costs([
    // 「두 개씩」은 케이크 하나마다 두 개고, 「3개」는 모두 세 개다
    cake('토퍼 1개당 추가금 3,000원', [['2개요. 토퍼 두 개씩 꽂아 주세요', 72000], ['2개요. 토퍼 하나씩 넣어 주세요', 66000], ['2개요. 토퍼 3개 넣어 주세요', 69000], ['2개요. 토퍼도 넣어 주세요', 66000]]),
    cake('토퍼 추가금 한 번 3,000원', [['2개요. 토퍼도 넣어 주세요', 63000]]), cake('포장 1회 3,000원', [['2개요. 포장해 주세요', 63000]]),
    // 하나마다인지 적어 두지 않으셨으면 케이크가 하나이거나 몇 개인지 말씀하셨을 때만 안다
    cake('토퍼 추가금 3,000원', [['하나요. 토퍼도 넣어 주세요', 33000], ['2개요. 토퍼도 넣어 주세요', 0], ['2개요. 토퍼 2개 넣어 주세요', 66000], ['하나요. 토퍼 추가 2개요', 36000]]),
    ...[['레터링 추가금 3,000원', 0], ['레터링 1개당 추가금 3,000원', 66000], ['레터링 한 번 추가 3,000원', 63000]].map(([plus, want]) => cake(plus, [['2개요. 문구는 「사랑해」로 해 주세요', want]])),
    // 시간마다 받는 값은 쓰시는 시간만큼이다
    room('마이크 1시간당 추가금 3,000원', [['마이크도 빌려 주세요', 42000]]), room('마이크 추가금 3,000원', [['마이크 2개 추가요', 42000]]),
    // 한 분마다 받는 값은 몇 분 몫인지 알 때만 셈한다. 직원의 수는 손님의 수가 아니다
    [...FEAST, [['출장 뷔페 25명이요. 조식도 넣어 주세요', 750000], ['출장 뷔페 25명이요. 조식 8명분 넣어 주세요', 716000], ['출장 뷔페 25명이요. 서빙 직원 2명 추가해 주세요', 880000], ['출장 뷔페 25명이요. 서빙 직원도 추가해 주세요', 0]]],
    ['펜션', '커플룸', '커플룸 1박 100,000원; 조식 1인 추가금 10,000원', [['커플룸 1박이요. 조식 2명 추가요', 120000], ['커플룸 1박이요. 조식도 넣어 주세요', 0]]],
    ['사진관', '가족사진', '가족사진 250,000원; 메이크업 추가금 1인당 10,000원', [['가족사진 4명이요. 메이크업도 모두 해 주세요', 0], ['가족사진 4명이요. 메이크업 네 명 추가해 주세요', 290000]]],
    // 둘을 이어 부르셨으면 둘 다 더한다
    ['꽃집', '꽃다발', '꽃다발 30,000원; 화병 추가금 5,000원; 포장 추가금 2,000원', [['꽃다발 하나요. 포장이랑 화병 추가해 주세요', 37000], ['화병 하나랑 꽃다발 하나요', 35000], ['꽃다발 하나요. 화병 2개 추가요', 40000], ['꽃다발 2개요. 포장이랑 화병 하나씩 해 주세요', 0]]],
  ]), []);
  const say = (shop, text) => reply('mix', `28일 오후 3시에 ${text}`, {}, { ctx: { canon: { ...SHOPS.mix, industry: shop[0], products: shop[1], pricing: shop[2] } } });
  assert.match((await say(FEAST, '출장 뷔페 25명이요. 조식 8명 추가하고 서빙 직원 2명 추가해 주세요')).text, /조식 8명분 16,000원\n서빙 직원 2명 180,000원/);
  // 답장에 적은 인원을 적지 않았다고 알리지 않는다. 답장에 없는 인원은 알린다
  const ROOM = ['회의실 대여', '8인 회의실', '8인 회의실 1시간 18,000원; 다과 1인 추가금 2,000원'];
  assert.doesNotMatch((await say(ROOM, '8인 회의실 2시간이요. 다과 6명분이요')).why.join(' '), /인원|쓰지 않은 말/);
  assert.match((await say(ROOM, '8인 회의실 2시간이요. 6명이 가고 다과는 네 명분이요')).why.join(' '), /말씀하신 인원\(6명\)은 답장에 적지 않았습니다/);
  // 하나마다인지만 적혀 있으면 셈할 수 있던 것은 어떻게 적으면 되는지 알려 드린다
  assert.match((await say(cake('토퍼 추가금 3,000원', []), '딸기 케이크 2개요. 토퍼도 넣어 주세요')).why[0], /추가금이 붙는 부탁\(토퍼\).*「토퍼 1개당 3,000원」처럼/);
});

test('더하는 것을 상품 앞이나 괄호에 적으셔도 값에 넣고, 누구의 수인지 모르면 견적을 쓰지 않는다', async () => {
  const canon = { ...SHOPS.mix, products: '딸기 케이크', pricing: '딸기 케이크 30,000원; 토퍼 추가금 3,000원' }, bad = [];
  for (const [want, says] of [
    [33000, ['토퍼 올린 딸기 케이크 하나요', '토퍼 포함 딸기 케이크 하나 주세요', '토퍼 있는 딸기 케이크 1개요', '토퍼랑 딸기 케이크 하나요', '토퍼 하나 딸기 케이크 하나요', '딸기 케이크(토퍼 포함) 하나 부탁드려요', '딸기 케이크에 토퍼 추가해서 하나 주세요']],
    [30000, ['토퍼 없는 딸기 케이크 하나 주세요', '토퍼 빼고 딸기 케이크 하나요', '딸기 케이크 토퍼 없이 하나 주문할게요']],
    [63000, ['딸기 케이크 2개요. 토퍼는 하나에만 넣어 주세요', '토퍼 하나 딸기 케이크 2개 주문이요']],
    [0, ['토퍼 딸기 케이크 하나요', '딸기 케이크에 토퍼 하나요', '딸기 케이크 토퍼 추가 하나요', '딸기 케이크+토퍼 2개요', '토퍼 올린 딸기 케이크 2개요', '토퍼 올린 사진 보고 연락드려요. 딸기 케이크 하나요']],
  ]) for (const say of says) {
    const r = await reply('mix', `28일 오후 3시에 ${say}`, {}, { ctx: { canon } }), got = r.quote?.amount || 0;
    if (got !== want || want && r.open.length) bad.push(`${say} → ${got} ${r.open}`);
    // 빼 달라고 하신 것은 보내기 전에 보시게만 한다
    if (/빼고|없이/.test(say) && !/쓰지 않은 말/.test(r.why.join(' '))) bad.push(`${say} | ${r.why}`);
  }
  // 함께 부르신 것은 하나씩 모두 더한다. 「둘 다」의 둘은 수가 아니고, 한 글자짜리 이름도 이름이다
  const many = { ...canon, pricing: `${canon.pricing}; 초 추가금 1,000원; 화병 추가금 5,000원` };
  for (const [want, says] of [
    [34000, ['딸기 케이크 하나요. 토퍼랑 초 넣어 주세요', '딸기 케이크 하나요. 토퍼랑 초 둘 다 넣어 주세요', '딸기 케이크 하나요. 토퍼, 초 추가요']],
    [38000, ['딸기 케이크 하나요. 토퍼랑 화병 둘 다 넣어 주세요', '딸기 케이크 하나요. 화병하고 토퍼 둘 다 할게요']],
    [39000, ['딸기 케이크 하나요. 토퍼, 초, 화병 셋 다 넣어 주세요']],
    [0, ['딸기 케이크 2개요. 토퍼랑 화병 둘 다 넣어 주세요', '딸기 케이크 하나요. 토퍼 있는 거 꽂아 주세요']],
  ]) for (const say of says) {
    const r = await reply('mix', `28일 오후 3시에 ${say}`, {}, { ctx: { canon: many } }), got = r.quote?.amount || 0;
    if (got !== want || want && r.open.length) bad.push(`${say} → ${got} ${r.open}`);
  }
  assert.deepEqual(bad, []);
});

test('손수 마련하시는 것과 본디 드는 것에는 값을 더하지 않고, 자연스러운 부탁은 알아듣고, 부탁인지 모르는 말이면 견적을 쓰지 않는다', async () => {
  const cake = says => ['케이크 공방', '딸기 케이크', '딸기 케이크 30,000원; 토퍼 추가금 3,000원', says.map(([say, want]) => [`딸기 케이크 하나요. ${say}`, want])], photo = (plus, says) => ['사진관', '가족사진', `가족사진 250,000원; ${plus}`, says.map(([say, want]) => [`가족사진이요. ${say}`, want])];
  assert.deepEqual(await costs([
    cake(['제가 토퍼 준비할게요', '토퍼는 제가 직접 꽂을게요', '토퍼는 저희가 만들어 갈게요', '제가 산 토퍼 꽂아 주세요', '토퍼 제가 가져갈 건데 꽂아 주실 수 있나요?', '토퍼는 괜찮아요', '토퍼는 넣지 말아 주세요', '토퍼도 되나요?', '토퍼 넣으면 얼마예요?'].map(say => [say, 30000])),
    cake(['토퍼도 꽂아 주세요', '토퍼도 하고 싶어요', '토퍼 추가 부탁드립니다', '토퍼까지 함께 요청드립니다', '토퍼도 하나 살게요', '가능하면 토퍼도 넣어 주세요', '토퍼도 있어야 해요', '토퍼 넣은 걸로 할게요'].map(say => [say, 33000])),
    cake(['토퍼 보관해 주세요', '토퍼 여러 개요'].map(say => [say, 0])),
    // 의상 한 벌은 촬영에 본디 든다
    photo('의상 추가금 20,000원', [['의상 한 벌로 촬영할게요', 250000], ['의상 한 벌만 입을게요', 250000], ['의상 한 벌만 추가할게요', 270000], ['의상 2벌로 할게요', 0], ['의상 한 벌만 더 입을게요', 0]]),
    photo('원본 추가금 20,000원', [['원본 파일도 꼭 주세요', 270000], ['원본 따로 받을 수 있으면 그것도 추가해 주세요', 270000]]),
  ]), []);
  // 아직 정하지 않으신 것은 더하지 않고 알린다
  const r = await reply('mix', '28일 오후 3시에 딸기 케이크 하나요. 토퍼 고민 중이에요', {}, { ctx: { canon: { ...SHOPS.mix, products: '딸기 케이크', pricing: '딸기 케이크 30,000원; 토퍼 추가금 3,000원' } } });
  assert.deepEqual([r.quote?.amount, /토퍼 고민 중이에요/.test(r.why.join(' '))], [30000, true]);
  // 셈에 넣은 부탁은 답을 더 적으실 말로 되풀이하지 않는다
  for (const say of ['원본 파일도 꼭 주세요', '원본도 한 장 추가할게요']) assert.deepEqual((await reply('mix', `28일 오후 3시에 가족사진이요. ${say}`, {}, { ctx: { canon: { ...SHOPS.mix, industry: '사진관', products: '가족사진', pricing: '가족사진 250,000원; 원본 추가금 20,000원' } } })).open, [], say);
});

test('하지 않는 레터링을 넣어 드린다고 적지 않고, 거저 드리는 토퍼에 다른 토퍼의 값을 붙이지 않는다', async () => {
  const shop = plus => ({ ...SHOPS.mix, products: '딸기 케이크', pricing: `딸기 케이크 30,000원; ${plus}` }), CAKE = '28일 오후 3시에 딸기 케이크 하나요.';
  for (const no of ['레터링 불가', '레터링 안 해요', '레터링은 불가합니다', '레터링 미제공', '레터링 X']) {
    const r = await reply('mix', `${CAKE} 문구는 「생일 축하해」로 해 주세요`, {}, { ctx: { canon: shop(no) } });
    assert.deepEqual([r.kind, r.text, r.quote], ['write', '', null], no);
    assert.match(r.why[0], /레터링은 하지 않는다고 적어 두셔서/, no);
    assert.equal((await reply('mix', `${CAKE} 문구는 필요 없어요`, {}, { ctx: { canon: shop(no) } })).quote?.amount, 30000, no);
  }
  const bad = [];
  for (const kind of ['생일', '숫자', '기본', '미니']) for (const free of [`${kind} 토퍼 추가금 0원; 토퍼 추가금 3,000원`, `토퍼 추가금 3,000원; ${kind} 토퍼 무료`]) for (const [say, ok] of [[`${kind} 토퍼 넣어 주세요`, [0, 30000]], ['토퍼 넣어 주세요', [33000]]]) {
    const got = (await reply('mix', `${CAKE} ${say}`, {}, { ctx: { canon: shop(free) } })).quote?.amount || 0;
    if (!ok.includes(got)) bad.push(`${free} | ${say} → ${got}`);
  }
  assert.deepEqual(bad, []);
});

test('글자 수의 위와 아래를 적어 두신 레터링 값은 그 안에서만 쓰고, 한 글자마다 받는 값은 거저 드리는 글자 수와 함께 알린다', async () => {
  const cake = (plus, says) => ['케이크 공방', '딸기 케이크', `딸기 케이크 30,000원; ${plus}`, says.map(([say, want]) => [`딸기 케이크 하나요. 문구는 「${say}」로 해 주세요`, want])], [short, mid, long] = ['사랑해', '엄마생일축하해', '엄마생일축하해사랑해요'];
  assert.deepEqual(await costs([
    ...['레터링 기본 무료\n5자 초과 시 3,000원', '레터링 무료; 5자 초과 시 3,000원', '레터링 기본 제공, 5자 초과 시 3,000원'].map(plus => cake(plus, [[short, 30000], [mid, 33000]])),
    ...['레터링 5자까지 무료, 6자부터 10자까지 3,000원', '레터링 5자 초과 시 3000원 (최대 10자)', '레터링 6자부터 3,000원 (10자 이내)'].map(plus => cake(plus, [[mid, 33000], [long, 0]])),
    cake('레터링 무료 (5자까지만)', [[short, 30000], [mid, 0]]),
  ]), []);
  for (const plus of ['레터링 5자까지 무료 이후 1자당 500원', '레터링 1자당 500원 (5자까지 무료)', '레터링 5자 초과 시 한 글자당 500원']) {
    const r = await reply('mix', '28일 오후 3시에 딸기 케이크 하나요. 레터링 얼마예요?', {}, { ctx: { canon: { ...SHOPS.mix, products: '딸기 케이크', pricing: `딸기 케이크 30,000원; ${plus}` } } });
    assert.ok(!/500원/.test(r.text) || /[56]\s*(?:자|글자)/.test(r.text), `${plus} → ${r.text}`);
  }
});

test('이미 마친 주문과 보낸 돈을 이르시는 글에는 새 견적을 쓰지 않고, 앞으로 하실 일과 다른 분의 이야기는 막지 않는다', async () => {
  const canon = { ...SHOPS.mix, products: '딸기 케이크', pricing: '딸기 케이크 30,000원' }, say = async text => { const r = await reply('mix', `28일 오후 3시에 딸기 케이크 하나요. ${text}`, {}, { ctx: { canon } }); return r.quote?.amount || 0; }, bad = [];
  for (const [want, list] of [
    [0, ['주문 완료했는데 확인 부탁드려요', '예약 완료했는데요', '예약이 잘 됐는지 확인 부탁드려요', '주문은 접수됐나요?', '입금한 내역 확인 부탁드려요', '이미 결제한 건이에요', '방금 이체했어요', '돈 보냈습니다', '예약금 송금 완료했습니다']],
    [30000, ['주문 확인 부탁드려요', '예약 신청이요', '예약 확정 부탁드려요', '확인해 주시면 바로 입금할게요', '입금은 어디로 하면 되나요?', '예약 완료되면 문자 주세요', '친구가 여기서 주문 완료했다고 해서 저도 하려고요']],
  ]) for (const text of list) { const got = await say(text); if (got !== want) bad.push(`${text} → ${got}`); }
  assert.deepEqual(bad, []);
});

test('이용하실 시간이 아닌 「한 시간 전에」를 시간으로 세지 않고, 따옴표로 묶어 주신 문구는 인사까지 그대로 적는다', async () => {
  const room = { ...SHOPS.mix, industry: '합주실', products: '합주실', pricing: '합주실 1시간 18,000원' };
  for (const say of ['한 시간 전에 연락드릴게요', '1시간 전에 연락 주세요', '한 시간 일찍 가도 되나요?', '30분 정도 늦을 수도 있어요']) {
    const r = await reply('mix', `28일 오후 3시에 합주실 예약할게요. ${say}`, {}, { ctx: { canon: room } });
    assert.deepEqual([r.quote, /몇 시간 이용하실지/.test(r.text)], [null, true], say);
  }
  assert.equal((await reply('mix', '28일 오후 3시에 합주실 2시간 예약할게요. 한 시간 전에 연락드릴게요', {}, { ctx: { canon: room } })).quote?.amount, 36000);
  const cake = { ...SHOPS.mix, products: '딸기 케이크', pricing: '딸기 케이크 30,000원; 레터링 5자까지 무료, 6자부터 3,000원' };
  const r = await reply('mix', '28일 오후 3시에 딸기 케이크 하나요. 문구는 「감사합니다 사랑해요」로 해 주세요', {}, { ctx: { canon: cake } });
  assert.deepEqual([r.quote?.amount, /「감사합니다 사랑해요」/.test(r.text)], [33000, true]);
  // 따옴표 없이 인사에 이어 적으셨으면 어디까지가 문구인지 정하지 않는다
  assert.equal((await reply('mix', '3시요. 감사합니다 사랑해로 해 주세요', { target: { after: after(['28일에 딸기 케이크 하나요. 레터링도 해 주세요']) } }, { ctx: { canon: cake } })).quote, null);
});

test('빈칸이나 같은 말이 수천 자 이어진 글에서도 멈추지 않는다', async () => {
  for (const unit of [' ', '문구는 ', '꽃바구니 중 ', '딸기 케이크 1호 특 ', '너무 달게 하지 마시고 ']) {
    const from = performance.now();
    await reply('cake', '딸기 케이크 1호 하나 26일 3시에 될까요? ' + unit.repeat(Math.ceil(12000 / unit.length)));
    assert.ok(performance.now() - from < 4000, `${unit.trim() || '빈칸'} ${Math.round(performance.now() - from)}ms`);
  }
  // 읽던 말의 한가운데에 빈칸이나 빈 줄이 길게 끼어도 같다. 적으신 말은 그대로 읽는다
  for (const gap of [' '.repeat(1900), '\n'.repeat(1900), ' \n'.repeat(900)]) for (const [head, tail] of [['문구는', '다요'], ['레터링은', '생일 축하해'], ['젤네일', '하고 싶어요?'], ['토퍼는', '빼주세요']]) {
    const from = performance.now();
    await reply('cake', `28일 3시에 딸기 케이크 1호 하나요. ${head}${gap}${tail}`);
    assert.ok(performance.now() - from < 4000, `${head} ${Math.round(performance.now() - from)}ms`);
  }
});
