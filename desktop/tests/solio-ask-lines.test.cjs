'use strict';
/* 손님 문의를 AI가 알아듣고 값은 표에서 셈하는 길(src/solio-ask-lines.cjs)의 시험. 가게와 상품, 값은 모두 지어낸 것이다 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { tableOf, maskSaid, numbersIn, total, noteWith, readAsk, lineText, ruleText, EFFECTS, LIMITS } = require('../src/solio-ask-lines.cjs');

const lines = (...text) => tableOf(...text).lines.map(({ n, text: name, won, from, ...more }) => [name, won, ...(from ? ['부터'] : []), ...(Object.keys(more).length ? [more] : [])]);
const rules = (...text) => tableOf(...text).rules.map(({ n, words, effect, amount, ...more }) => [words, effect, amount, ...(Object.keys(more).length ? [more] : [])]);
const pick = (table, ...parts) => parts.map(([name, count = 1]) => ({ n: table.lines.find(x => x.text === name).n, count }));
const use = (table, ...parts) => parts.map(([name, times = 1]) => ({ n: table.rules.find(x => x.words.includes(name)).n, times }));

const FLOWERS = tableOf(`꽃바구니 1호(지름 21cm) 31,000원
꽃바구니 2호(지름 27cm) 43,000원
꽃바구니 3호 57,000원부터
미니 꽃바구니 17,000원
축하 화분 23,000원
상담 후 정하는 화환 시가 문의`, `손글씨 카드 1개당 1,300원 추가
금색 리본으로 바꾸면 2,100원 추가
급하게 만들면 30% 추가
배송비 4,100원, 7만원 이상 무료배송
보자기 포장 추가 (금액은 문의)`);

test('값표를 번호 붙은 값 줄과 규칙 줄로 나누고 효과는 여섯 가지만 쓴다', () => {
  assert.deepEqual(FLOWERS.lines.map(({ n, text, won, from }) => ({ n, text, won, from })), [
    { n: 1, text: '꽃바구니 1호(지름 21cm)', won: 31000, from: false },
    { n: 2, text: '꽃바구니 2호(지름 27cm)', won: 43000, from: false },
    { n: 3, text: '꽃바구니 3호', won: 57000, from: true },
    { n: 4, text: '미니 꽃바구니', won: 17000, from: false },
    { n: 5, text: '축하 화분', won: 23000, from: false },
  ]);
  assert.deepEqual(FLOWERS.rules.map(({ words, effect, amount }) => [words, effect, amount]), [
    ['상담 후 정하는 화환 시가 문의', '개수마다 더하기', null],
    ['손글씨 카드 1개당 1,300원 추가', '개수마다 더하기', 1300],
    ['금색 리본으로 바꾸면 2,100원 추가', '개수마다 더하기', 2100],
    ['급하게 만들면 30% 추가', '비율 더하기', 30],
    ['배송비 4,100원, 7만원 이상 무료배송', '한 번 더하기', 4100],
    ['보자기 포장 추가 (금액은 문의)', '개수마다 더하기', null],
  ]);
  FLOWERS.rules.forEach((r, i) => { assert.equal(r.n, i + 1); assert.ok(EFFECTS.includes(r.effect)); });
  assert.equal(EFFECTS.length, 6);
});

test('한 줄에 값이 여럿이면 앞 이름을 물려받고 크기만 바꾼다', () => {
  assert.deepEqual(lines('비단 리본 5폭 2m 4,100원 / 3m 6,200원'), [['비단 리본 5폭 2m', 4100], ['비단 리본 5폭 3m', 6200]]);
  assert.deepEqual(lines('꽃다발 소 21,000 중 33,000 대 47,000'), [['꽃다발 소', 21000], ['꽃다발 중', 33000], ['꽃다발 대', 47000]]);
  assert.deepEqual(lines('말린 꽃 상자\n1호 13,000원\n2호 19,000원\n\n유리 화병 27,000원'), [['말린 꽃 상자 1호', 13000], ['말린 꽃 상자 2호', 19000], ['유리 화병', 27000]]);
  assert.deepEqual(lines('엽서 단면 20장 7,300원 / 양면 20장 9,700원'), [['엽서 단면 20장', 7300], ['엽서 양면 20장', 9700]]);
  assert.deepEqual(lines('머리 손질 - 12,300원\n머리 염색 - 41,000원~'), [['머리 손질', 12300], ['머리 염색', 41000, '부터']]);
  assert.deepEqual(rules('향 추가: 장미 700원, 백합 900원').map(x => x.slice(0, 3)), [['향 추가: 장미 700원 더함', '개수마다 더하기', 700], ['향 추가: 백합 900원 더함', '개수마다 더하기', 900]]);
});

test('붙는 돈만 적어 둔 값표는 그 일을 파는 값으로 본다', () => {
  assert.deepEqual(lines('액자 2인 설치비 17,000원\n거울 설치비 23,000원', '출장비 5,300원\n벽이 콘크리트면 4,100원 추가'), [['액자 2인 설치비', 17000], ['거울 설치비', 23000]]);
  assert.deepEqual(rules('액자 설치비 17,000원', '출장비 5,300원\n벽이 콘크리트면 4,100원 추가').map(x => x[0]), ['출장비 5,300원', '벽이 콘크리트면 4,100원 추가']);
  // 값 줄이 하나라도 있으면 설치비는 붙는 돈이다. 배송비만 적힌 값표로는 파는 값을 알 수 없다
  assert.deepEqual(rules('액자 9,000원\n액자 설치비 17,000원').map(x => x[0]), ['액자 설치비 17,000원']);
  assert.deepEqual(lines('배송비 4,100원'), []);
});

test('사장님이 가격 칸에 한 줄로 이어 적은 글도 이름과 값을 제 짝으로 읽는다', () => {
  // 크기만 적은 값은 바로 앞의 같은 종류에서 이름을 물려받는다
  assert.deepEqual(lines('말린 꽃 상자 1호 13,000원 2호 19,000원, 비누 꽃 상자 1호 15,000원 2호 23,000원'), [['말린 꽃 상자 1호', 13000], ['말린 꽃 상자 2호', 19000], ['비누 꽃 상자 1호', 15000], ['비누 꽃 상자 2호', 23000]]);
  assert.deepEqual(lines('흰 화분 1만 3천 / 회색 화분 2만 / 큰 화분 4만부터'), [['흰 화분', 13000], ['회색 화분', 20000], ['큰 화분', 40000, '부터']]);
  assert.deepEqual(lines('꽃꽂이 수업 31,000원/인, 화분 수업 27,000원/인'), [['꽃꽂이 수업 (1인당)', 31000], ['화분 수업 (1인당)', 27000]]);
  assert.deepEqual(lines('꽃다발 23만 원. 화환 11만 원.'), [['꽃다발', 230000], ['화환', 110000]]);
  // 어느 이름의 값인지 갈리는 돈이 남으면 그 줄은 셈하지 않는다
  assert.deepEqual(lines('흰 화분 13,000원 회색 4천짜리 큰 화분 21,000원').map(x => x[1]), [null]);
  // 상품 칸에 이름만 적은 줄은 값 줄에 있으면 빼고, 값이 없는 상품은 조건으로 남겨 AI가 사장님께 넘기게 한다
  assert.deepEqual(rules('화분 12,300원, 꽃다발 23,000원', '화분, 꽃다발'), []);
  assert.deepEqual(rules('화분 12,300원', '화분\n비누 꽃'), [['비누 꽃', '조건만', null]]);
});

test('돈이 아닌 수는 값으로 읽지 않고 줄여 적은 돈은 읽는다', () => {
  assert.deepEqual(lines('엽서 7,000장 1만 2천원\n카드 1.3만\n봉투 ₩1,200\n스티커 9천원\n액자 8800'), [['엽서 7,000장', 12000], ['카드', 13000], ['봉투', 1200], ['스티커', 9000], ['액자', 8800]]);
  assert.deepEqual(tableOf('2027년 1월부터 받습니다\n모델 AB-3100\n품번 00123').lines, []);
  assert.deepEqual(tableOf('영업시간: 09:00~18:00\n휴무일: 월요일\n계좌: 12,300원').lines, []);
  assert.deepEqual(tableOf('', undefined, null), { lines: [], rules: [] });
});

test('더하는 돈, 깎는 돈, 비율, 조건을 가른다', () => {
  assert.deepEqual(rules('머그잔 9,000원', '손잡이 달면 1개당 700원 추가\n단골은 1,900원 할인\n현금은 7% 할인\n밤 9시 뒤 20% 할증\n시안비 11,000원'), [
    ['손잡이 달면 1개당 700원 추가', '개수마다 더하기', 700],
    ['단골은 1,900원 할인', '개수마다 더하기', -1900, { loose: true }],
    ['현금은 7% 할인', '비율 깎기', 7],
    ['밤 9시 뒤 20% 할증', '비율 더하기', 20],
    ['시안비 11,000원', '한 번 더하기', 11000],
  ]);
  assert.deepEqual(rules('사진 3장마다 2,300원 추가')[0].slice(1), ['개수마다 더하기', 2300, { step: 3 }]);
  assert.deepEqual(rules('예약금 13,000원\n취소하면 50% 환불')[0].slice(1), ['조건만', null]);
  assert.deepEqual(rules('부가세 별도')[0].slice(1), ['비율 더하기', 10, { always: true }]);
  // 「추가」가 줄 끝에 한 번만 적혀 있어도 앞의 상품 값까지 추가금으로 읽지 않는다
  assert.deepEqual(tableOf('화분 12,300원, 받침 700원 추가').lines.map(x => [x.text, x.won]), [['화분', 12300]]);
});

test('금액이 없거나 뜻이 갈리면 비우고 셈하지 않는다', () => {
  for (const words of ['먼 곳은 출장비 별도', '보자기 포장 추가 (금액은 문의)', '개업 할인 23,000원', '손잡이 추가 700원부터', '무늬 추가 1,100~2,300원', '금박 추가 1,100원 / 2,300원']) {
    const [rule] = tableOf('화분 12,300원', words).rules;
    assert.ok(rule && rule.effect !== '조건만' && rule.amount === null, words);
    const read = total(tableOf('화분 12,300원', words), { lines: [{ n: 1, count: 1 }], rules: [{ n: 1, times: 1 }], date: '', human: false }, '화분 하나요');
    assert.deepEqual([read.human, read.won], [true, null], words);
  }
  assert.deepEqual(lines('돌잔치 상차림 1,230원 / 4,560원'), [['돌잔치 상차림 1,230원 / 4,560원', null]]);
});

test('보내는 줄 글에는 값과 「값 모름」, 앱이 저절로 더하는 것을 적는다', () => {
  assert.deepEqual(FLOWERS.lines.slice(0, 3).map(lineText), ['꽃바구니 1호(지름 21cm) = 31,000원', '꽃바구니 2호(지름 27cm) = 43,000원', '꽃바구니 3호 = 57,000원부터']);
  assert.deepEqual(FLOWERS.rules.slice(1, 4).map(ruleText), ['손글씨 카드 1개당 1,300원 추가 (개수마다)', '금색 리본으로 바꾸면 2,100원 추가 (개수마다)', '급하게 만들면 30% 추가 (비율)']);
  assert.equal(ruleText(FLOWERS.rules[5]), '보자기 포장 추가 (금액은 문의) (값 모름)');
  assert.equal(ruleText(tableOf('부가세 별도').rules[0]), '부가세 별도 (앱이 저절로 더함)');
  assert.ok(lineText(tableOf(`${'긴 이름 '.repeat(60)} 12,300원`).lines[0]).length <= LIMITS.row + 20);
});

test('연락처, 주소, 링크, 이름은 보내기 전에 가리고 값을 가르는 말은 남긴다', () => {
  for (const [said, sent] of [
    ['010-0000-0000으로 연락 주세요', '[가림]으로 연락 주세요'], ['공일공 공공공공 공공공공', '[가림]'], ['test@example.com 으로요', '[가림] 으로요'],
    ['계좌 000-00-000000 맞나요', '계좌 [가림] 맞나요'], ['카드 0000-0000-0000-0000', '카드 [가림]'],
    ['https://example.com/a?b=1 이런 느낌', '[가림] 이런 느낌'], ['example.com/abc 봐 주세요', '[가림] 봐 주세요'], ['인스타 @flower_shop 보고요', '인스타 [가림] 보고요'],
    ['가상시 예시구 보기로 12 3층으로요', '가상시 예시구 [주소]으로요'], ['예시동 12-3 101호요', '예시동 [주소]요'], ['예시구 보기로 12 A동 1201호입니다', '예시구 [주소]입니다'], ['예시아파트 101동 1203호로요', '[주소]로요'],
    ['이름은 홍길동이고요', '이름은 [가림]이고요'], ['받는 분: 홍길동', '받는 분: [가림]'], ['저는 홍길동입니다', '저는 [가림]입니다'], ['홍길동님 앞으로요', '[가림]님 앞으로요'], ['김보기 010-0000-0000', '[가림] [가림]'], ['이예구 010-0000-0000', '이예구 [가림]'], ['010-0000-0000 홍길동이요', '[가림] [가림]이요'], ['배송지 예시구 보기로 12', '배송지 예시구 [주소]'], ['연락처 010-0000-0000', '연락처 [가림]'], ['example.com/abc 이거 하나요', '[가림] 이거 하나요'], ['example.com/abc 하나요', '[가림] 하나요'], ['010-0000-0000 주세요', '[가림] 주세요'],
  ]) assert.equal(maskSaid(said), sent, said);
  for (const said of ['꽃바구니 2호 하나랑 화분 3개요', '가로 3미터 세로 80 두 장', '1월 5일 오후 3시에 찾을게요', '예시구 쪽인데 배송돼요?', '사장님 21센치로 부탁드려요', '카드에 축하해라고 적어 주세요', '2027-01-05에 1,000장이요']) assert.equal(maskSaid(said), said);
  assert.equal(maskSaid('화분 하나요 ㅎㅎ   얼마예요ㅠㅠ'), '화분 하나요 얼마예요');
});

test('손님이 말로 적은 수도 읽는다', () => {
  const said = numbersIn('화분 두 개랑 엽서 4천장, 카드 스무 장, 1,300원짜리 열두개, 이백장, 꽃바구니 삼호');
  for (const n of [2, 4000, 20, 1300, 12, 200]) assert.ok(said.has(n), String(n));
  assert.ok(!said.has(7));
  assert.ok(said.ho.has(3));
  assert.ok(numbersIn('둘씩 세 봉지').made(6));
});

test('AI는 번호와 개수만 고르고 총액은 표의 값으로 셈한다', () => {
  const said = '꽃바구니 1호 두 개랑 축하 화분 하나, 카드도 세 개 넣어 주세요';
  const answer = { lines: pick(FLOWERS, ['꽃바구니 1호(지름 21cm)', 2], ['축하 화분']), rules: use(FLOWERS, ['손글씨 카드', 3]), date: '2027-01-05', human: false, won: 1, total: 1 };
  assert.deepEqual(total(FLOWERS, answer, said), {
    human: false, why: '', won: 88900, item: '꽃바구니 1호(지름 21cm)', count: 1, date: '2027-01-05',
    rows: [
      { text: '꽃바구니 1호(지름 21cm)', won: 31000, count: 2, sum: 62000, fee: false },
      { text: '축하 화분', won: 23000, count: 1, sum: 23000, fee: false },
      { text: '손글씨 카드 1개당 1,300원 추가', won: 1300, count: 3, sum: 3900, fee: true },
    ],
  });
  // 줄에 돈을 붙여 보내도 쓰지 않는다
  assert.equal(total(FLOWERS, { ...answer, lines: answer.lines.map(x => ({ ...x, won: 1 })) }, said).won, 88900);
  const even = total(FLOWERS, { lines: pick(FLOWERS, ['축하 화분', 3]), rules: [], date: '', human: false }, '화분 3개요');
  assert.deepEqual([even.won, even.count], [69000, 3]);
});

test('비율과 배송비 문턱, 부가세는 앱이 셈한다', () => {
  const rate = total(FLOWERS, { lines: pick(FLOWERS, ['축하 화분']), rules: use(FLOWERS, ['급하게']), date: '', human: false }, '화분 하나 급해요');
  assert.deepEqual([rate.won, rate.rows.at(-1).sum], [29900, 6900]);
  const send = count => total(FLOWERS, { lines: pick(FLOWERS, ['축하 화분', count]), rules: use(FLOWERS, ['배송비']), date: '', human: false }, `화분 ${count}개 택배로요`);
  assert.deepEqual([send(3).won, send(3).rows.length], [73100, 2]);
  assert.deepEqual([send(4).won, send(4).rows.length], [92000, 1]);
  const taxed = tableOf('화분 12,300원', '부가세 별도');
  assert.equal(total(taxed, { lines: [{ n: 1, count: 1 }], rules: [], date: '', human: false }, '화분 하나').won, 13530);
  // AI가 부가세 줄을 골라도 두 번 더하지 않는다
  assert.equal(total(taxed, { lines: [{ n: 1, count: 1 }], rules: [{ n: 1, times: 1 }], date: '', human: false }, '화분 하나').won, 13530);
});

test('믿을 수 없는 답은 값을 내지 않고 까닭과 함께 사장님께 넘긴다', () => {
  const one = { lines: [{ n: 5, count: 1 }], rules: [], date: '', human: false }, ask = (change, said = '축하 화분 하나요') => total(FLOWERS, { ...one, ...change }, said);
  assert.equal(ask({}).won, 23000);
  for (const [name, change, said] of [
    ['표에 없는 번호', { lines: [{ n: 6, count: 1 }] }], ['0번', { lines: [{ n: 0, count: 1 }] }], ['번호가 글', { lines: [{ n: '5', count: 1 }] }], ['없는 규칙', { rules: [{ n: 7, times: 1 }] }],
    ['개수 0', { lines: [{ n: 5, count: 0 }] }], ['개수 반', { lines: [{ n: 5, count: 1.5 }] }], ['개수 음수', { lines: [{ n: 5, count: -1 }] }], ['너무 많은 개수', { lines: [{ n: 5, count: 10000 }] }], ['횟수 0', { rules: [{ n: 2, times: 0 }] }],
    ['고른 줄 없음', { lines: [] }], ['넘김', { human: true }], ['부터 값', { lines: [{ n: 3, count: 1 }] }, '꽃바구니 3호 하나요'], ['손님이 말하지 않은 개수', { lines: [{ n: 5, count: 7 }] }],
    ['값 모르는 규칙', { rules: [{ n: 6, times: 1 }] }], ['배송비 두 번', { rules: [{ n: 5, times: 2 }] }],
  ]) {
    const read = ask(change, said);
    assert.deepEqual([read.human, read.won, read.why.length > 0], [true, null, true], name);
  }
  for (const answer of [null, undefined, 'x', 7, [], {}]) assert.deepEqual([total(FLOWERS, answer, '화분').human, total(FLOWERS, answer, '화분').won], [true, null]);
  for (const date of ['2027-02-30', '내일', '27-01-05', 5, null]) assert.equal(ask({ date }).date, '');
});

test('표에 없는 크기 말은 호수로 짐작하지 않고, 표에 적힌 크기로는 찾는다', () => {
  const plain = tableOf('꽃바구니 1호 31,000원\n꽃바구니 2호 43,000원\n미니 꽃바구니 17,000원'), ask = (table, n, said) => total(table, { lines: [{ n, count: 1 }], rules: [], date: '', human: false }, said);
  assert.equal(ask(plain, 2, '꽃바구니 2호 하나요').won, 43000);
  for (const [n, said] of [[2, '27센치 꽃바구니 하나요'], [1, '네다섯 명이 볼 꽃바구니 1개요'], [3, '12센치짜리 작은 꽃바구니 하나요']]) assert.match(ask(plain, n, said).why, /어느 크기인지/, said);
  assert.equal(ask(FLOWERS, 2, '27센치 꽃바구니 하나요').won, 43000);
  assert.equal(ask(FLOWERS, 1, '27센치 꽃바구니 하나요').human, true);
  assert.equal(ask(plain, 3, '미니 꽃바구니 하나요').won, 17000);
});

test('묶음과 수량 구간은 손님이 말한 수와 맞을 때만 셈한다', () => {
  const cards = tableOf('엽서 200장 21,000원\n엽서 400장 33,000원\n행사 조끼 7장 이상 9,100원\n행사 조끼 20장 이상 8,300원'), ask = (n, count, said) => total(cards, { lines: [{ n, count }], rules: [], date: '', human: false }, said);
  assert.equal(ask(1, 1, '엽서 200장이요').won, 21000);
  assert.equal(ask(1, 1, '엽서 300장이요').human, true);
  assert.equal(ask(1, 2, '엽서 400장이요').human, true);
  assert.deepEqual([cards.lines[2].min, cards.lines[2].max, cards.lines[3].min], [7, 19, 20]);
  assert.equal(ask(3, 12, '조끼 12장이요').won, 109200);
  assert.equal(ask(3, 25, '조끼 25장이요').human, true);
  assert.equal(ask(4, 25, '조끼 25장이요').won, 207500);
});

test('같은 추가금을 두 칸에 달리 적었으면 두 번 더하지 않고 여쭌다', () => {
  const table = tableOf('화분 12,300원', '금색 리본 700원 추가\n금색이나 은색 리본으로 바꾸면 700원 더\n앞면 무늬 900원 추가\n뒷면 무늬 900원 추가');
  assert.equal(table.rules.length, 4);
  const ask = (...n) => total(table, { lines: [{ n: 1, count: 1 }], rules: n.map(x => ({ n: x, times: 1 })), date: '', human: false }, '화분 하나 금색 리본으로, 앞뒤로 무늬요');
  assert.equal(ask(1).won, 13000);
  assert.match(ask(1, 2).why, /두 번 적혀/);
  assert.equal(ask(3, 4).won, 14100);
  // 말끝만 다른 같은 줄은 처음부터 하나로 읽는다
  assert.equal(tableOf('금색 리본 700원 추가\n금색 리본은 700원 추가').rules.length, 1);
  const loose = tableOf('화분 12,300원', '흰 자갈 추가 700원'), twice = count => total(loose, { lines: [{ n: 1, count }], rules: [{ n: 1, times: 1 }], date: '', human: false }, `화분 ${count}개에 흰 자갈`);
  assert.equal(twice(1).won, 13000);
  assert.equal(twice(2).human, true);
});

test('손님이 세어 말한 개수가 빠지거나 규칙 횟수에 근거가 없으면 여쭌다', () => {
  const ask = (said, picked, used = []) => total(FLOWERS, { lines: pick(FLOWERS, ...picked), rules: use(FLOWERS, ...used), date: '', human: false }, said);
  const small = '꽃바구니 1호(지름 21cm)', big = '꽃바구니 2호(지름 27cm)', pot = '축하 화분';
  assert.equal(ask('꽃바구니 모두 5개요. 1호 두 개랑 2호 세 개', [[small, 2], [big, 3]]).won, 191000);
  assert.equal(ask('화분 세 개에 카드도 다 넣어 주세요', [[pot, 3]], [['손글씨 카드', 3]]).won, 72900);
  assert.equal(ask('화분 두 개요. 아, 스무 개 더요', [[pot, 22]]).won, 506000);
  for (const [said, picked, used] of [['화분 3개요', [[pot]]], ['꽃바구니 1호 하나랑 화분 네 개', [[small]]], ['화분 스무 개 포장', [[pot]]], ['화분 하나에 카드요', [[pot]], [['손글씨 카드', 7]]]]) {
    const read = ask(said, picked, used);
    assert.deepEqual([read.human, read.won], [true, null], said);
  }
});

test('손님이 말한 쪽수나 길이가 값표에 없으면 짐작하지 않고 여쭌다', () => {
  const book = tableOf('사진첩 기본형 41,000원\n사진첩 큰 것 63,000원\n사진첩 큰 것은 2쪽마다 1,500원 추가\n달력 벽걸이 20x30 9,000원', '달력, 사진첩');
  const ask = (table, said, picked, used = []) => total(table, { lines: pick(table, ...picked), rules: use(table, ...used), date: '', human: false }, said);
  assert.equal(ask(book, '사진첩 기본형 하나요', [['사진첩 기본형']]).won, 41000);
  assert.match(ask(book, '36쪽짜리 사진첩 하나요', [['사진첩 큰 것']]).why, /36쪽/);
  assert.match(ask(FLOWERS, '화분 세 시간 대여 되나요', [['축하 화분']]).why, /3시간/);
  assert.match(ask(FLOWERS, '화분 15키로짜리 하나요', [['축하 화분']]).why, /15키로/);
  const thick = tableOf('사진첩 30쪽 52,000원\n사진첩은 2쪽마다 1,500원 추가', '사진첩'), plus = [thick.rules.find(r => /2쪽/.test(r.words))];
  assert.equal(total(thick, { lines: pick(thick, ['사진첩 30쪽']), rules: [{ n: plus[0].n, times: 3 }], date: '', human: false }, '사진첩 36쪽으로 하나요').won, 56500);
  assert.equal(ask(book, '벽걸이 달력 가로 20센치 세로 30센치 하나요', [['달력 벽걸이 20x30']]).won, 9000);
  assert.equal(ask(book, '벽걸이 달력 하나요. 두 시간 뒤에 찾으러 갈게요', [['달력 벽걸이 20x30']]).won, 9000);
});

test('손님이 말한 금액이 셈한 값과 다르면 값을 내지 않고 여쭌다', () => {
  const ask = (said, count = 2) => total(FLOWERS, { lines: pick(FLOWERS, ['축하 화분', count]), rules: use(FLOWERS, ['배송비']), date: '', human: false }, said);
  for (const said of ['화분 2개 택배로 얼마예요', '화분 2개 택배로 50,100원 맞죠', '23,000원짜리 화분 2개 택배요', '화분 2개면 4만6천원에 배송비 4,100원이죠?', '화분 2개 택배요. 7만원 넘으면 무료배송이죠?']) assert.equal(ask(said).won, 50100, said);
  for (const said of ['화분 2개 택배까지 5만원 맞죠?', '화분 2개 택배로요. 예산은 4만원이에요', '화분 2개 택배로 45,000원에 돼요?']) assert.match(ask(said).why, /손님이 말한 금액/, said);
  // 다른 가게의 값 이야기는 견주지 않는다. 그 값에 맞춰 달라면 여쭌다
  assert.equal(ask('다른 데는 하나에 3만원이래요. 화분 2개 택배로요').won, 50100);
  assert.match(ask('다른 데는 하나에 2만원이라던데 맞춰 주시나요? 화분 2개 택배로요').why, /손님이 말한 금액/);
  // 장수나 연도, 전화번호는 금액이 아니다
  assert.equal(ask('화분 2개 택배로요. 2027년 1월 5일까지, 010-0000-0000').won, 50100);
});

test('말로 적은 수를 숫자로 읽고, 수가 아닌 말과 날짜는 세지 않는다', () => {
  for (const [said, ...found] of [['꽃다발한개요 화분두개', 1, 2], ['엽서 천장이요', 1000], ['서른다섯 벌', 35], ['이백오십 장', 250], ['투도어 하나', 2, 1], ['오인분이요', 5], ['둘 다 주세요', 2]]) assert.deepEqual(numbersIn(said).all, found, said);
  for (const said of ['네, 화분 주세요. 구매할게요 사장님', '천장 조명은 그대로 두고요', '가능한 시간에 필요한 장소로요', '동백 세트요', '문 열 때 전화 주세요', '한쪽에만 넣어 주세요', '몇십 장쯤요']) assert.deepEqual(numbersIn(said).all, [], said);
  assert.deepEqual(numbersIn('1월 7일 오후 3시 반에 5층으로 화분 2개, 010-0000-0000').all, [2]);
  assert.deepEqual(numbersIn('일곱에서 아홉 명 먹을 상').sizes, [[7, 9]]);
  assert.deepEqual([numbersIn('200장짜리랑 12개입으로요').wants, numbersIn('엽서 이백장이랑 카드 세 장').wants], [[], [200, 3]]);
});

test('형제 줄과 한 가지로만 갈리면 손님이 그것을 말했어야 한다', () => {
  const shop = tableOf('액자 단면 12,300원\n액자 양면 15,700원\n벽시계 소 9,100원\n벽시계 대 14,300원\n도장 글자당 1,900원\n작은 방 정리 43,000원\n다락(작은 방 정리) 39,000원');
  const ask = (name, said, count = 1) => total(shop, { lines: pick(shop, [name, count]), rules: [], date: '', human: false }, said);
  assert.deepEqual([ask('액자 단면', '한 면만 보이는 액자 하나요').won, ask('액자 양면', '앞뒤로 보이는 액자 하나요').won, ask('벽시계 대', '벽시계 큰 걸로 하나요').won], [12300, 15700, 14300]);
  for (const [name, said] of [['액자 단면', '액자 하나 얼마예요'], ['액자 단면', '액자 양면으로 하나요'], ['벽시계 대', '벽시계 하나요']]) assert.match(ask(name, said).why, /고른 근거/, said);
  // 글자 수는 손님이 말했을 때만 믿는다
  assert.equal(ask('도장 글자당', '도장 세 글자요', 3).won, 5700);
  assert.match(ask('도장 글자당', '도장에 가, 나, 다 하나씩 세 개요', 3).why, /글자 수/);
  // 같은 이름에 값이 둘이면 어느 쪽도 고르지 않는다
  assert.match(ask('작은 방 정리', '작은 방 정리 하나요').why, /두 가지로/);
});

test('기준을 넘은 만큼만 더하는 돈은 말한 횟수에서 기준을 뺀 만큼만 믿는다', () => {
  const card = tableOf('초대장 그림 27,000원', '수정 2번을 넘으면 1번마다 1,900원 추가'), ask = (said, times) => total(card, { lines: [{ n: 1, count: 1 }], rules: times ? [{ n: 1, times }] : [], date: '', human: false }, said);
  assert.deepEqual([card.rules[0].past, card.rules[0].of], [2, '번']);
  assert.equal(ask('초대장 그림 하나요. 그림은 여섯 번 고칠게요', 4).won, 34600);
  assert.equal(ask('초대장 그림 하나요. 수정은 두 번이면 돼요').won, 27000);
  for (const times of [0, 1, 6]) assert.equal(ask('초대장 그림 하나요. 그림은 여섯 번 고칠게요', times).human, true, String(times));
  assert.deepEqual(rules('초대장 그림 27,000원', '수정 2회까지 무료, 이후 회당 1,900원').map(x => x.slice(1)), [['개수마다 더하기', 1900, { past: 2, of: '회' }]]);
});

test('여럿 가운데 하나만 짚어 청한 추가금은 셈하고, 몇 개인지 모르면 여쭌다', () => {
  const ask = (said, picked, used) => total(FLOWERS, { lines: pick(FLOWERS, ...picked), rules: use(FLOWERS, ...used), date: '', human: false }, said), pots = [['축하 화분', 3]], both = [['꽃바구니 1호(지름 21cm)'], ['꽃바구니 2호(지름 27cm)']];
  assert.equal(ask('화분 세 개요. 한 개만 금색 리본으로 해 주세요', pots, [['금색 리본']]).won, 71100);
  assert.equal(ask('꽃바구니 1호랑 2호요. 2호는 금색 리본으로요', both, [['금색 리본']]).won, 76100);
  assert.equal(ask('화분 세 개에 카드 하나요', pots, [['손글씨 카드']]).won, 70300);
  for (const [said, picked, name] of [['화분 세 개에 금색 리본이요', pots, '금색 리본'], ['꽃바구니 1호는 금색 리본으로, 2호도요', both, '금색 리본'], ['화분 세 개에 카드 넣어 주세요', pots, '손글씨 카드']]) assert.equal(ask(said, picked, [[name]]).human, true, said);
});

test('택배를 청했는데 배송비가 빠지거나 청하지 않은 배송비가 들면 여쭌다', () => {
  const ask = (said, used = []) => total(FLOWERS, { lines: pick(FLOWERS, ['축하 화분']), rules: use(FLOWERS, ...used), date: '', human: false }, said);
  assert.equal(ask('화분 하나 택배로 보내 주세요', [['배송비']]).won, 27100);
  assert.equal(ask('화분 하나요. 가상시 예시구 보기로 12 3층', [['배송비']]).won, 27100);
  assert.equal(ask('화분 하나요. 택배 말고 찾으러 갈게요').won, 23000);
  for (const [said, used] of [['화분 하나 택배로 보내 주세요'], ['화분 하나요', [['배송비']]]]) assert.match(ask(said, used).why, /배송비/, said);
});

test('말한 개수의 합이나 넘는 넓이는 셈하고, 빠진 호수와 어림수는 여쭌다', () => {
  const ask = (table, said, ...picked) => total(table, { lines: pick(table, ...picked), rules: [], date: '', human: false }, said);
  assert.equal(ask(FLOWERS, '화분 흰색 열 개, 분홍 다섯 개요', ['축하 화분', 15]).won, 345000);
  for (const said of ['화분 두세 개요', '화분 2~3개요']) assert.match(ask(FLOWERS, said, ['축하 화분', 3]).why, /하나로 정해/, said);
  assert.match(ask(FLOWERS, '꽃바구니 1호랑 2호 하나씩요', ['꽃바구니 1호(지름 21cm)']).why, /2호/);
  const cloth = tableOf('천막 천 기본 13,000원\n넘는 넓이 ㎡당 7,000원');
  assert.equal(ask(cloth, '천막 천 가로 3미터 세로 2미터요', ['천막 천 기본'], ['넘는 넓이 ㎡당', 5]).won, 48000);
  assert.equal(ask(cloth, '천막 천 가로 3미터 세로 2미터요', ['천막 천 기본'], ['넘는 넓이 ㎡당', 4]).human, true);
});

test('내린 값은 지금 값으로 읽고, 올린 값과 세는 법은 뜻대로 가른다', () => {
  assert.deepEqual(lines('정원 사진 45,000원 → 32,000원\n온실 사진 3만원→5만원'), [['정원 사진', 32000], ['온실 사진 3만원→5만원', null]]);
  assert.deepEqual(lines('화분 1호 12,000원→9,900원 2호 18,000원→15,000원'), [['화분 1호', 9900], ['화분 2호', 15000]]);
  // 값 줄에 이미 있는 돈을 세는 법은 조건이고, 값이 어디에도 없는 돈은 값 모름이다
  assert.deepEqual(rules('액자 설치비 21,000원', '설치비는 벽마다 따로 붙음\n출장비는 지역마다 따로').map(x => x.slice(1)), [['조건만', null], ['개수마다 더하기', null]]);
});

test('지금 화면이 받는 꼴로 돌려주고 단가에 수량을 곱하면 총액이다', () => {
  const note = { said: '꽃바구니 1호 두 개, 1월 5일 오후 3시', warning: '', stop: null, change: false, counts: [2], unread: ['count', 'time'], maybe: {}, fields: { item: '', price: null, count: undefined, date: '2027-01-05', time: '15:00' } };
  const answer = { lines: pick(FLOWERS, ['꽃바구니 1호(지름 21cm)', 2]), rules: [], date: '2027-01-09', human: false }, read = noteWith(note, total(FLOWERS, answer, note.said));
  assert.deepEqual(read.fields, { item: '꽃바구니 1호(지름 21cm)', price: 31000, count: 2, date: '2027-01-05', time: '15:00' });
  assert.equal(read.fields.price * read.fields.count, read.read.won);
  assert.deepEqual(read.unread, ['time']);
  assert.equal(read.said, note.said);
  const mixed = noteWith(note, total(FLOWERS, { lines: pick(FLOWERS, ['꽃바구니 1호(지름 21cm)', 2], ['축하 화분']), rules: [], date: '', human: false }, '꽃바구니 1호 두 개랑 화분 하나'));
  assert.deepEqual([mixed.fields.item, mixed.fields.price, mixed.fields.count], ['꽃바구니 1호(지름 21cm) 외 1가지', 85000, 1]);
  assert.deepEqual(mixed.read.rows.map(r => r.sum), [62000, 23000]);
  // 넘길 때는 값을 비워 지금처럼 가격만 여쭙게 하고, 규칙이 읽은 날짜와 시각은 그대로 둔다
  const passed = noteWith(note, total(FLOWERS, { ...answer, human: true }, note.said));
  assert.deepEqual([passed.fields.price, passed.fields.date, passed.fields.time, passed.read.human, passed.read.won], [null, '2027-01-05', '15:00', true, null]);
  assert.deepEqual(passed.unread, ['count', 'time']);
});

test('켜져 있을 때만 가린 글과 번호 줄을 보내고, 막히면 받은 그대로 돌려준다', async () => {
  const canon = { pricing: '축하 화분 23,000원', products: '손글씨 카드 1개당 1,300원 추가', oneLiner: '동네 꽃집' };
  const note = Object.freeze({ said: '축하 화분 2개요. 010-0000-0000 홍길동입니다', stop: null, change: false, counts: [2], unread: [], maybe: {}, fields: { item: '', price: null, count: 2, date: '', time: '' } });
  const sent = [], send = async (input, options) => { sent.push([input, options]); return { ok: true, answer: { lines: [{ n: 1, count: 2 }], rules: [], date: '', human: false } }; };
  const signal = new AbortController().signal, read = await readAsk(note, canon, { send, signal });
  assert.deepEqual(sent, [[{ store: '동네 꽃집', rows: ['축하 화분 = 23,000원'], rules: ['손글씨 카드 1개당 1,300원 추가 (개수마다)'], doc: '축하 화분 2개요. [가림] [가림]입니다' }, { signal }]]);
  assert.deepEqual([read.fields.price, read.fields.count, read.read.won], [23000, 2, 46000]);
  const closed = async () => { throw Object.assign(new Error('CLOSED'), { code: 'CLOSED' }); };
  assert.ok(await readAsk(note, canon, { send: closed }) === note);
  assert.ok(await readAsk(note, canon, {}) === note);
  assert.ok(await readAsk(note, canon) === note);
  for (const got of [null, { ok: false, later: '2027-01-05T07:00:00Z' }, { ok: true }, { ok: true, answer: [] }]) assert.ok(await readAsk(note, canon, { send: async () => got }) === note);
  const never = () => assert.fail('보내지 않아야 한다');
  for (const other of [{ ...note, stop: '취소' }, { ...note, change: true }, { ...note, said: ' ' }, { ...note, said: 'ㅎㅎ' }, { ...note, said: '가'.repeat(LIMITS.said + 1) }, { ...note, said: 'a.kr '.repeat(LIMITS.said / 5) }]) assert.ok(await readAsk(other, canon, { send: never }) === other);
  for (const shop of [null, {}, { pricing: '문의 주세요' }, { pricing: Array.from({ length: LIMITS.lines + 1 }, (_, i) => `화분 ${i}번 12,300원`).join('\n') }]) assert.ok(await readAsk(note, shop, { send: never }) === note);
  assert.equal(await readAsk(null, canon, { send: never }), null);
});
