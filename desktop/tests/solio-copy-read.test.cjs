'use strict';
// 복사해 두신 글이 손님께 새로 받은 문의인지 가리는 자리(src/solio-copy-read.cjs)와 그 점수표(src/solio-copy-model.json). 글은 모두 지어낸 것이다.
const test = require('node:test'), assert = require('node:assert/strict');
const { guestAsk, looksAsk, score, createCopyReader, readText } = require('../src/solio-copy-read.cjs');
const { hashOf, sumOf, rate, TEXTS, MODEL } = require('../tools/solio-copy-learn.cjs');
const exam = require('./fixtures/solio-copy-exam.json'), texts = require(TEXTS), model = require(MODEL), ours = require('../src/solio-customer-copy.json');

/* 가게의 상품 이름을 모르는 채로 가렸을 때 받은 문의로 보는지 */
const passes = text => { const said = guestAsk(text); return !!said && looksAsk(said, { fields: {} }); };
const flat = t => t.replace(/\s+/g, ' ').trim();

test('배우지 않은 시험지의 문의 백 통 가운데 여든다섯은 알아보고, 문의가 아닌 백 통 가운데 아흔둘은 버린다', () => {
  assert.deepEqual([exam.ask.length, exam.not.length], [100, 100]);
  const found = exam.ask.filter(passes).length, dropped = exam.not.filter(t => !passes(t)).length;
  assert.ok(found >= 85, `알아본 문의 ${found}`);
  assert.ok(dropped >= 92, `버린 글 ${dropped}`);
});

test('적혀 있는 점수표는 지금 글 묶음에서 배운 것이고, 시험지의 글은 묶음에 없다', () => {
  const again = 'node desktop/tools/solio-copy-learn.cjs로 다시 배운다';
  assert.equal(model.from, hashOf(texts), '글 묶음이나 표시(MARKS), 배우는 설정을 고쳤으면 ' + again);
  assert.equal(model.sum, sumOf(model), '문턱과 무게는 손으로 고치지 않는다. ' + again);
  for (const other of [{ cut: model.cut + 0.01 }, { from: '0'.repeat(16) }, { v: 2 }]) assert.notEqual(sumOf({ ...model, ...other }), model.sum);
  assert.notEqual(hashOf({ ...texts, ask: texts.ask.slice(1) }), model.from);
  const learned = new Set([...texts.ask, ...texts.not].map(flat));
  assert.deepEqual([...exam.ask, ...exam.not].filter(t => learned.has(flat(t))), []);
  assert.ok(Object.values(model.w).every(Number.isInteger) && Object.keys(model.w).length > 3000);
  assert.equal(typeof rate, 'function');
});

test('메신저에서 여러 말풍선을 복사했으면 손님의 말만 남긴다. 셋이 넘게 나눈 말과 집안 사람의 말은 넣지 않는다', () => {
  const pc = '[김서연] [오후 3:02] 안녕하세요\n[몽글 케이크] [오후 3:04] 네 안녕하세요, 어떤 케이크 찾으세요?\n[김서연] [오후 3:05] 토요일에 딸기 케이크 1호 하나 주문하고 싶어요\n찾으러 갈게요';
  assert.equal(guestAsk(pc), '[김서연] [오후 3:02] 안녕하세요\n[김서연] [오후 3:05] 토요일에 딸기 케이크 1호 하나 주문하고 싶어요\n찾으러 갈게요');
  const phone = '2026년 12월 24일 오후 3:02, 김서연 : 토요일에 딸기 케이크 1호 하나 될까요?\n--------------- 2026년 12월 25일 금요일 ---------------\n2026년 12월 25일 오전 9:10, 몽글 케이크 : 네 가능합니다. 문구 넣어 드릴까요?';
  assert.equal(guestAsk(phone), '2026년 12월 24일 오후 3:02, 김서연 : 토요일에 딸기 케이크 1호 하나 될까요?');
  // 맨 앞 줄이 잘려 이름이 없으면 바로 뒤 사람의 말이다
  assert.match(guestAsk('토요일에 케이크 하나 주문할게요\n[김서연] [오후 3:05] 3시에 찾으러 가도 될까요?'), /^토요일에 케이크 하나/);
  assert.equal(guestAsk('[가] [오후 3:02] 토요일에 케이크 될까요?\n[나] [오후 3:03] 저도요\n[다] [오후 3:04] 몇 시에 가요?'), '');
  for (const name of ['엄마', '김과장님', '세무사 박지훈']) assert.equal(guestAsk(`[${name}] [오후 3:02] 토요일에 케이크 하나 주문하고 싶은데 될까요?`), '', name);
});

test('둘이 나눈 말에서 누가 손님인지, 새로 받은 문의인지 분명하지 않으면 고르지 않고 버린다', () => {
  const talk = (...said) => said.map(([name, text], i) => `[${name}] [오후 3:0${i}] ${text}`).join('\n');
  // 가게가 되물은 말의 점수가 더 높아도 가게 말을 문의로 넣지 않는다. 가게 쪽이 드러나지 않으면 버린다
  assert.equal(guestAsk(talk(['우리 가게', '두 개 맞나요?'], ['민지', '아니요 한 개요. 배송비는요?'])), '');
  assert.equal(guestAsk(talk(['몽글 케이크', '몇 개 필요하세요?'], ['김서연', '두 개요. 토요일에 될까요?'])), '[김서연] [오후 3:01] 두 개요. 토요일에 될까요?');
  // 가게가 이미 받아 준 주문은 새 문의가 아니다. 그 뒤에 새로 하신 말만 남긴다
  const done = [['민지', '케이크 두 개 되나요?'], ['우리 가게', '입금 확인했습니다. 예약 확정입니다.']];
  assert.equal(guestAsk(talk(...done)), '');
  assert.equal(guestAsk(talk(...done, ['민지', '다음 주 토요일에 마카롱 10개도 주문 가능할까요?'])), '[민지] [오후 3:02] 다음 주 토요일에 마카롱 10개도 주문 가능할까요?');
  // 손님이 아닌 사람과 나눈 말은 내가 쓴 말까지 넣지 않는다
  assert.equal(guestAsk(talk(['담임선생님', '학부모 상담 주간 안내드립니다.'], ['이지은', '선생님 이번 주 목요일 오후 3시에 방문 상담 가능한가요?'])), '');
  assert.equal(guestAsk(talk(['김하늘', '금요일에 케이크 상자 50개 배송 가능한가요? 가격이 얼마인가요?'], ['거래처', '네 금요일 오전 출고해 드릴게요'])), '');
  // 이름과 시각을 걷고 본다. 말은 물음표뿐이다
  assert.equal(guestAsk('[Alex] [오후 3:02] ??'), '');
});

test('비밀번호와 주민등록번호, 카드번호가 적힌 글은 문의처럼 보여도 넣지 않는다', () => {
  for (const text of ['비밀번호 1234 맞나요?', '공동현관 비번은 7788#이고요 토요일에 배송 가능할까요?', '901011-1234567 이걸로 예약 될까요?', '4321-1234-5678-9012 카드로 결제 되나요?', 'pw: abcd1234 로그인 되나요?']) assert.equal(guestAsk(text), '', text);
  assert.equal(guestAsk('와이파이 비밀번호 알려 주실 수 있나요?'), '와이파이 비밀번호 알려 주실 수 있나요?');
});

test('낱자로 적은 말은 낱자 그대로 읽는다', () => {
  assert.deepEqual([readText('３시 ㄱㄴ？').marks.includes('되나'), readText('일요일에 같이 갈래ㅎㅎ').marks.includes('반말')], [true, true]);
});

test('알림 문자, 광고, 코드, 값만 늘어놓은 글, 너무 긴 글은 재어 보지 않고 버린다', () => {
  const ask = '토요일에 케이크 하나 주문하고 싶은데 될까요?';
  assert.equal(guestAsk(ask), ask);
  for (const text of [`(광고) ${ask}`, `[Web발신]\n${ask}`, `인증번호 [482913]를 입력해 주세요. ${ask}`, `const a = 1;\n${ask}`, '딸기 케이크 1호 45,000원\n딸기 케이크 2호 55,000원\n초코 케이크 1호 42,000원', ask + '가'.repeat(1500), Array(41).fill(ask).join('\n'), 'Can I order a cake for Saturday?', '010-1234-5678', '', null, 5]) {
    assert.equal(guestAsk(text), '', String(text).slice(0, 30));
  }
});

test('아주 긴 표를 복사하셨어도 바로 버린다', () => {
  const at = performance.now();
  for (const text of [Array(10000).fill('딸기 케이크\t1\t45,000원').join('\n'), '\n'.repeat(8000), Array(200).fill('[김서연] [오후 3:02] 케이크 될까요?').join('\n')]) assert.equal(guestAsk(text), '');
  assert.ok(performance.now() - at < 1000, '줄마다 남은 줄을 모두 다시 훑으면 여기서 늦어진다');
});

test('앱이 써 드린 답장과 견적은 문의로 보지 않는다', () => {
  for (const text of ['안녕하세요, 몽글 케이크입니다. 문의 주셔서 감사합니다.\n12월 26일 토요일 오후 3시에 딸기 케이크 1호 가능합니다. 금액은 45,000원입니다.\n아래 주소에서 내용을 확인하고 답해 주세요.\nhttps://synk.im/shift/solio/confirm/#abc',
    '안녕하세요, 문의 주셔서 감사합니다.\n말씀하신 시간은 어렵습니다. 12월 26일 토요일 오후 4시는 괜찮으실까요?', '확인하고 다시 안내해 드리겠습니다. 받으실 날이 언제일까요?',
    // 견적 비서에서 복사하시는 글. 빠진 조건을 여쭙는 말은 손님의 물음과 말끝이 같다
    `${ours.greeting} ${ours.ask.replace('{fields}', '희망 시각, 크기')}`, '문의하신 12월 28일 15:00 픽업은 제작 가능합니다\n확정을 원하시면 답장해 주세요',
    '안녕하세요.\n수신 동의해 주신 재주문 시기가 되어 인사드리며, 필요하실 때 답장해 주시고 중단을 원하시면 알려 주세요.']) assert.equal(passes(text), false, text.slice(0, 30));
  // 먼저 물어본 사람이 있는지 묻는 것은 손님의 말이다
  assert.equal(passes('혹시 그 시간에 먼저 문의하신 분 있나요? 토요일에 케이크 하나 주문하고 싶은데 될까요?'), true);
});

test('우리 가게가 파는 것을 말했으면 짧은 물음도 문의로 보고, 취소하는 말은 문의로 보지 않는다', () => {
  // 가게 자료를 모르고도 넘을 글과 못 넘을 글 사이의 것 하나를 세워, 상품 이름이 점수를 올리는지만 본다
  const read = createCopyReader({ cut: 0.5, bias: 0, marks: {}, w: {} }), text = '딸기 케이크요';
  assert.equal(read.score(text), 0);
  assert.equal(read.looksAsk(text, { fields: {} }), false);
  assert.equal(read.looksAsk(text, { fields: {} }, ['딸기 케이크 1호', '초코 케이크 1호']), true);
  assert.equal(read.looksAsk(text, { fields: { item: '딸기 케이크 1호' } }), true);
  assert.equal(looksAsk('토요일에 케이크 하나 주문하고 싶은데 될까요?', { fields: {}, stop: true }), false);
  assert.equal(looksAsk('토요일에 케이크 하나 주문하고 싶은데 될까요?', null), false);
  assert.ok(score('토요일에 케이크 하나 주문하고 싶은데 될까요?') > score('회의록 정리해서 금요일까지 보내 줘'));
});
