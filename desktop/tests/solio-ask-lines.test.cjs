'use strict';
/* 손님 문의를 AI가 알아듣고 값은 표에서 셈하는 길(src/solio-ask-lines.cjs)의 시험. 가게와 상품, 값은 모두 지어낸 것이다 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { tableOf, maskSaid, numbersIn, total, noteWith, readAsk, EFFECTS, LIMITS } = require('../src/solio-ask-lines.cjs');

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
  // AI에 보내는 글은 가게가 적은 차례 그대로이고, 번호는 값 줄과 규칙 줄이 함께 쓴다
  assert.deepEqual(FLOWERS.rows, [
    '꽃바구니 1호(지름 21cm) = 31,000원', '꽃바구니 2호(지름 27cm) = 43,000원', '꽃바구니 3호 = 57,000원부터', '미니 꽃바구니 = 17,000원', '축하 화분 = 23,000원',
    '상담 후 정하는 화환 시가 문의 (값 모름)', '손글씨 카드 1개당 1,300원 추가 (개수마다)', '금색 리본으로 바꾸면 2,100원 추가 (개수마다)', '급하게 만들면 30% 추가 (비율)', '배송비 4,100원, 7만원 이상 무료배송 (한 번)', '보자기 포장 추가 (금액은 문의) (값 모름)',
  ]);
  assert.deepEqual(FLOWERS.rules.map(({ words, effect, amount }) => [words, effect, amount]), [
    ['상담 후 정하는 화환 시가 문의', '개수마다 더하기', null],
    ['손글씨 카드 1개당 1,300원 추가', '개수마다 더하기', 1300],
    ['금색 리본으로 바꾸면 2,100원 추가', '개수마다 더하기', 2100],
    ['급하게 만들면 30% 추가', '비율 더하기', 30],
    ['배송비 4,100원, 7만원 이상 무료배송', '한 번 더하기', 4100],
    ['보자기 포장 추가 (금액은 문의)', '개수마다 더하기', null],
  ]);
  FLOWERS.rules.forEach((r, i) => { assert.equal(r.n, i + 6); assert.ok(EFFECTS.includes(r.effect)); });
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
  assert.deepEqual(tableOf('', undefined, null), { lines: [], rules: [], rows: [] });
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
    const read = total(tableOf('화분 12,300원', words), { lines: [{ n: 1, count: 1 }], rules: [{ n: 2, times: 1 }], date: '', human: false }, '화분 하나요');
    assert.deepEqual([read.human, read.won], [true, null], words);
  }
  assert.deepEqual(lines('돌잔치 상차림 1,230원 / 4,560원'), [['돌잔치 상차림 1,230원 / 4,560원', null]]);
});

test('보내는 줄 글에는 앱이 저절로 더하는 것을 적고, 긴 줄은 자르고, 설명 줄의 연락처는 가린다', () => {
  assert.deepEqual(tableOf('화분 12,300원', '부가세 별도').rows, ['화분 = 12,300원', '부가세 별도 (앱이 저절로 더함)']);
  for (const text of [`${'긴 이름 '.repeat(90)} 12,300원`, '긴 설명 '.repeat(90), `${'긴 조건 '.repeat(90)} 700원 추가`]) assert.ok(tableOf(text).rows[0].length <= LIMITS.row, text.slice(0, 9));
  assert.deepEqual(tableOf('화분 12,300원\n주문은 010-0000-0000으로 주세요').rows, ['화분 = 12,300원', '주문은 [가림]으로 주세요']);
});

test('연락처, 주소, 링크, 이름은 보내기 전에 가리고 값을 가르는 말은 남긴다', () => {
  for (const [said, sent] of [
    ['010-0000-0000으로 연락 주세요', '[가림]으로 연락 주세요'], ['공일공 공공공공 공공공공', '[가림]'], ['test@example.com 으로요', '[가림] 으로요'],
    ['계좌 000-00-000000 맞나요', '계좌 [가림] 맞나요'], ['카드 0000-0000-0000-0000', '카드 [가림]'],
    ['https://example.com/a?b=1 이런 느낌', '[가림] 이런 느낌'], ['example.com/abc 봐 주세요', '[가림] 봐 주세요'], ['인스타 @flower_shop 보고요', '인스타 [가림] 보고요'],
    ['가상시 예시구 보기로 12 3층으로요', '가상시 예시구 [주소]으로요'], ['예시동 12-3 101호요', '예시동 [주소]요'], ['예시구 보기로 12 A동 1201호입니다', '예시구 [주소]입니다'], ['예시아파트 101동 1203호로요', '[주소]로요'],
    ['이름은 홍길동이고요', '이름은 [가림]이고요'], ['받는 분: 홍길동', '받는 분: [가림]'], ['저는 홍길동입니다', '저는 [가림]입니다'], ['홍길동님 앞으로요', '[가림]님 앞으로요'], ['김보기 010-0000-0000', '[가림] [가림]'], ['송파구 010-0000-0000', '송파구 [가림]'], ['010-0000-0000 홍길동이요', '[가림] [가림]이요'], ['배송지 예시구 보기로 12', '배송지 예시구 [주소]'], ['연락처 010-0000-0000', '연락처 [가림]'], ['example.com/abc 이거 하나요', '[가림] 이거 하나요'], ['example.com/abc 하나요', '[가림] 하나요'], ['010-0000-0000 주세요', '[가림] 주세요'],
  ]) assert.equal(maskSaid(said), sent, said);
  for (const said of ['꽃바구니 2호 하나랑 화분 3개요', '가로 3미터 세로 80 두 장', '1월 5일 오후 3시에 찾을게요', '예시구 쪽인데 배송돼요?', '사장님 21센치로 부탁드려요', '카드에 축하해라고 적어 주세요', '2027-01-05에 1,000장이요']) assert.equal(maskSaid(said), said);
  // 전화번호 바로 앞에 온 개수, 날짜, 물건 이름은 사람 이름으로 보지 않는다
  for (const said of ['장미 두 송이요', '카드도 넣어 주세요', '화분 하나만', '다음 주 금요일', '받는 건 오후쯤', '유리 화분 한개만', '예산은 오만원', '예시구']) assert.equal(maskSaid(`${said} 010-0000-0000`), `${said} [가림]`);
  for (const said of ['얼마인지 알려 주세요 / 홍길동', '감사합니다. 김보기', '예시상사 김보기']) assert.equal(maskSaid(`${said} 010-0000-0000`), `${said.slice(0, -3)}[가림] [가림]`);
  assert.equal(maskSaid('화분 하나요 ㅎㅎ   얼마예요ㅠㅠ'), '화분 하나요 얼마예요');
});

test('손님이 말로 적은 수도 읽는다', () => {
  const said = numbersIn('화분 두 개랑 엽서 4천장, 카드 스무 장, 1,300원짜리 열두개, 이백장, 꽃바구니 삼호');
  for (const n of [2, 4000, 20, 1300, 12, 200]) assert.ok(said.has(n), String(n));
  assert.ok(!said.has(7));
  assert.ok(said.ho.has(3));
  assert.deepEqual([6, 5, 2].map(n => numbersIn('둘씩 세 봉지').bought(n, '쿠키')), [true, true, true]);
});

test('통째로 긁어 붙인 값표는 적힌 차례대로 보내고, 이름은 위의 제목이나 앞 상품에서 이어 읽는다', () => {
  const page = tableOf(`말린 꽃 상자 가격은 어떻게 되나요?
작은 것 13,000원
큰 것 19,000원
주문은 사흘 전에 받습니다
유리 화병
기본가 : 27,000원
글씨 새기기 1개당 2,300원 추가`);
  assert.deepEqual(page.rows, ['말린 꽃 상자 가격은 어떻게 되나요?', '작은 것 = 13,000원', '큰 것 = 19,000원', '주문은 사흘 전에 받습니다', '유리 화병', '기본가 = 27,000원', '글씨 새기기 1개당 2,300원 추가 (개수마다)']);
  assert.deepEqual(page.lines.map(x => [x.n, x.text]), [[2, '말린 꽃 상자 작은 것'], [3, '말린 꽃 상자 큰 것'], [6, '유리 화병']]);
  // 제목과 값 사이에 설명이 끼어도, 이름이 값 아래에 적혀도 제 짝을 찾는다
  assert.deepEqual(lines('유리 화병\n흙을 담지 않은 화병입니다.\n판매가 : 27,000원\n사기 화병\n판매가 : 31,000원'), [['유리 화병', 27000], ['사기 화병', 31000]]);
  assert.deepEqual(lines('17,000원\n난초 화분\n23,000원\n선인장 화분'), [['난초 화분', 17000], ['선인장 화분', 23000]]);
  // 소비자가와 판매가가 나란하면 파는 값은 판매가다
  assert.deepEqual(lines('유리 화병\n소비자가 31,000원\n판매가 27,000원'), [['유리 화병', 27000]]);
  // 앞 상품 아래의 호수는 크기 말만 갈아 물려받는다
  assert.deepEqual(lines('도시락 케이크 17,000원\n1호 27,000원\n2호 33,000원'), [['도시락 케이크', 17000], ['케이크 1호', 27000], ['케이크 2호', 33000]]);
  assert.deepEqual(lines('꽃 상자(작은 것 13,000원, 큰 것 19,000원)'), [['꽃 상자 작은 것', 13000], ['꽃 상자 큰 것', 19000]]);
});

test('누리집에서 긁은 표는 줄 이름과 칸 이름을 이어 한 줄씩 푼다', () => {
  const plain = [['난초 작은 것', 12300], ['난초 큰 것', 21500], ['선인장 작은 것', 7900], ['선인장 큰 것', 13100]];
  assert.deepEqual(lines('구분\t작은 것\t큰 것\n난초\t12,300원\t21,500원\n선인장\t7,900원\t13,100원'), plain);
  assert.deepEqual(lines('| 화분 | 작은 것 | 큰 것 |\n|---|---|---|\n| 난초 | 12,300원 | 21,500원 |\n| 선인장 | 7,900원 | 13,100원 |'), plain);
  assert.deepEqual(lines('작은 것\n큰 것\n난초\n12,300원\n21,500원\n선인장\n7,900원\n13,100원'), plain);
  // 「문의」만 적힌 칸은 값을 모르는 줄로 남긴다
  assert.deepEqual(tableOf('구분\t한 달\t두 달\n난초\t12,300원\t21,500원\n선인장\t7,900원\t문의').rows.at(-1), '선인장 두 달 문의 (값 모름)');
});

test('긁어 붙인 글의 추가금과 조건도 제 뜻대로 가른다', () => {
  // 제목이 「출장비」면 그 아래의 돈은 한 번 붙는 돈이다
  assert.deepEqual(rules('화분 손질 27,000원\n출장비\n예시구 5,300원\n보기동 7,100원').slice(1).map(x => x.slice(0, 3)), [['출장비 예시구 5,300원', '한 번 더하기', 5300], ['출장비 보기동 7,100원', '한 번 더하기', 7100]]);
  // 같은 추가금이 다른 상품 아래에 다시 적혀 있으면 그 자리에 남긴다
  assert.deepEqual(tableOf('난초 화분 23,000원\n받침 추가 1,900원\n선인장 화분 17,000원\n받침 추가 1,900원').rows.length, 4);
  assert.deepEqual(rules('화분 12,300원', '부가세(VAT) 별도')[0].slice(1), ['비율 더하기', 10, { always: true }]);
  assert.deepEqual(rules('화분 12,300원', '재방문 700원 추가할인')[0][2], -700);
  assert.deepEqual(rules('화분 12,300원', '돌은 1~3개마다 1,300원 추가\n예) 1~3개 1,300원, 4~6개 2,600원').map(x => x.slice(1)), [['개수마다 더하기', 1300, { step: 3 }], ['조건만', null]]);
  assert.deepEqual(rules('화분 12,300원', '7,000원 입금하시면 자리가 확정됩니다')[0].slice(1), ['조건만', null]);
  // 「3XL」의 3은 돈이 아니다. 앞 문장을 이름으로 물려받지 않는다
  assert.deepEqual(rules('행사 조끼 9,100원', '글씨는 앞면에 넣습니다\n3XL는 장당 900원 추가')[1].slice(0, 3), ['3XL는 장당 900원 추가', '개수마다 더하기', 900]);
  assert.deepEqual(lines('나무 옮기기 1~3만원'), [['나무 옮기기', 30000, '부터']]);
});

test('AI가 값 줄과 규칙 줄을 바꿔 담아도 제자리로 돌리고, 설명 줄은 물건으로 받지 않는다', () => {
  const table = tableOf('유리 화병\n판매가 : 27,000원\n글씨 새기기 1개당 2,300원 추가'), ask = (picked, used, said = '유리 화병 하나에 글씨 새겨 주세요') => total(table, { lines: picked, rules: used, date: '', human: false }, said);
  assert.equal(ask([{ n: 2, count: 1 }], [{ n: 3, times: 1 }]).won, 29300);
  assert.equal(ask([{ n: 2, count: 1 }, { n: 3, count: 1 }], []).won, 29300);
  assert.equal(ask([{ n: 3, count: 1 }], [{ n: 2, times: 1 }]).won, 29300);
  // 제목 줄을 규칙으로 고르면 더할 돈이 없다. 물건으로 고르면 바로 아래의 값이 하나일 때만 그 값이고, 둘이면 무엇인지 알 수 없다
  assert.equal(ask([{ n: 2, count: 1 }], [{ n: 1, times: 1 }, { n: 3, times: 1 }]).won, 29300);
  assert.equal(ask([{ n: 1, count: 2 }], [], '유리 화병 두 개요').won, 54000);
  const two = tableOf('유리 화병\n작은 것 = 21,000원\n큰 것 = 27,000원\n포장 안내\n유리 접시 9,000원');
  assert.deepEqual(two.lines.map(x => x.text), ['유리 화병 작은 것', '유리 화병 큰 것', '유리 접시']);
  for (const n of [1, 4]) assert.deepEqual([total(two, { lines: [{ n, count: 1 }], rules: [], date: '', human: false }, '유리 화병 하나요')].map(r => [r.human, r.won]), [[true, null]], String(n));
  // 한 칸에 같은 번호가 두 번 오면 더한다
  assert.equal(ask([{ n: 2, count: 2 }, { n: 2, count: 3 }], [], '유리 화병 흰색 둘, 분홍 셋이요').won, 135000);
});

test('AI는 번호와 개수만 고르고 총액은 표의 값으로 셈한다', () => {
  const said = '꽃바구니 1호 두 개랑 축하 화분 하나, 카드도 세 개 넣어 주세요. 1월 5일이요';
  const answer = { lines: pick(FLOWERS, ['꽃바구니 1호(지름 21cm)', 2], ['축하 화분']), rules: use(FLOWERS, ['손글씨 카드', 3]), date: '2027-01-05', human: false, won: 1, total: 1 };
  assert.deepEqual(total(FLOWERS, answer, said), {
    human: false, why: '', won: 88900, later: [], item: '꽃바구니 1호(지름 21cm)', per: '', count: 1, date: '2027-01-05', free: true,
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
  assert.equal(total(taxed, { lines: [{ n: 1, count: 1 }], rules: [{ n: 2, times: 1 }], date: '', human: false }, '화분 하나').won, 13530);
});

test('누리집에서 긁어 온 글에 섞인 보이지 않는 글자는 줄도 번호도 가르지 않는다', () => {
  const table = tableOf('\u200b\n장미\u200b 한 송이 3,\u200b400원\n\u200b\n\ufeff튤립 한 송이 4,100원\n\u200b');
  assert.deepEqual([table.rows, table.lines.map(l => l.won)], [['장미 한 송이 = 3,400원', '튤립 한 송이 = 4,100원'], [3400, 4100]]);
  assert.equal(maskSaid('장미 두 송이요 010\u200b-0000\u200b-0000'), '장미 두 송이요 [가림]');
  assert.equal(total(table, { lines: [{ n: 1, count: 2 }], rules: [], date: '', human: false }, '\u200b\u200b장미 두 송이 6,800원 맞죠?').won, 6800);
});

test('믿을 수 없는 답은 값을 내지 않고 까닭과 함께 사장님께 넘긴다', () => {
  const one = { lines: [{ n: 5, count: 1 }], rules: [], date: '', human: false }, ask = (change, said = '축하 화분 하나요') => total(FLOWERS, { ...one, ...change }, said);
  assert.equal(ask({}).won, 23000);
  for (const [name, change, said] of [
    ['표에 없는 번호', { lines: [{ n: 12, count: 1 }] }], ['0번', { lines: [{ n: 0, count: 1 }] }], ['번호가 글', { lines: [{ n: '5', count: 1 }] }], ['없는 규칙', { rules: [{ n: 12, times: 1 }] }], ['두 칸에 걸친 번호', { lines: [{ n: 5, count: 1 }], rules: [{ n: 5, times: 1 }] }],
    ['개수 0', { lines: [{ n: 5, count: 0 }] }], ['개수 반', { lines: [{ n: 5, count: 1.5 }] }], ['개수 음수', { lines: [{ n: 5, count: -1 }] }], ['너무 많은 개수', { lines: [{ n: 5, count: 100000 }] }, '축하 화분 100000개요'], ['횟수 0', { rules: [{ n: 7, times: 0 }] }],
    ['고른 줄 없음', { lines: [] }], ['넘김', { human: true }], ['부터 값', { lines: [{ n: 3, count: 1 }] }, '꽃바구니 3호 하나요'], ['손님이 말하지 않은 개수', { lines: [{ n: 5, count: 7 }] }],
    ['값 모르는 규칙', { rules: [{ n: 11, times: 1 }] }], ['배송비 두 번', { rules: [{ n: 10, times: 2 }] }],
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
  const ask = (...n) => total(table, { lines: [{ n: 1, count: 1 }], rules: n.map(x => ({ n: x + 1, times: 1 })), date: '', human: false }, '화분 하나 금색 리본으로, 앞뒤로 무늬요');
  assert.equal(ask(1).won, 13000);
  assert.match(ask(1, 2).why, /두 번 적혀/);
  assert.equal(ask(1, 3, 4).won, 14800);
  // 청한 리본을 빠뜨렸으면 적은 값을 내지 않는다
  assert.match(ask(3, 4).why, /금색 리본.*더하는지/);
  // 말끝만 다른 같은 줄은 처음부터 하나로 읽는다
  assert.equal(tableOf('금색 리본 700원 추가\n금색 리본은 700원 추가').rules.length, 1);
  const loose = tableOf('화분 12,300원', '흰 자갈 추가 700원'), twice = count => total(loose, { lines: [{ n: 1, count }], rules: [{ n: 2, times: 1 }], date: '', human: false }, `화분 ${count}개에 흰 자갈`);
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
  for (const said of ['화분 2개 택배까지 5만원 맞죠?', '화분 2개 택배로 45,000원에 돼요?']) assert.match(ask(said).why, /손님이 말한 금액/, said);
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
  // 한 시간은 60분이고, 물린 개수는 세지 않는다
  assert.deepEqual([60, 90].map(n => [numbersIn('한 시간이요').has(n), numbersIn('한 시간 반이요').has(n)]), [[true, false], [false, true]]);
  assert.deepEqual(['쉰 개 할까 하다가 서른 개로요', '화분 세 개 말고 다섯 개요'].map(s => numbersIn(s).wants), [[30], [5]]);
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
  // 두 말이 함께 갈리면 그 가운데 하나는 손님이 말했어야 한다. 값이 같으면 가를 까닭이 없다
  const walk = tableOf('강아지 사진 야외 디럭스 41,000원\n강아지 사진 실내 프리미엄 53,000원\n고양이 사진 야외 디럭스 41,000원\n고양이 사진 실내 프리미엄 41,000원'), shoot = (name, said) => total(walk, { lines: pick(walk, [name]), rules: [], date: '', human: false }, said);
  for (const said of ['강아지 사진 공원에서 찍고 싶어요', '강아지 사진 디럭스요']) assert.equal(shoot('강아지 사진 야외 디럭스', said).won, 41000, said);
  for (const said of ['강아지 사진 하나요', '강아지 사진 실내로요']) assert.match(shoot('강아지 사진 야외 디럭스', said).why, /고른 근거/, said);
  assert.equal(shoot('고양이 사진 야외 디럭스', '고양이 사진 하나요').won, 41000);
});

test('묶어 적은 값은 그 속의 것을 또 더하지도, 따로따로 더하지도 않는다', () => {
  const table = tableOf('벽시계 점검 31,000원\n의자 수리 12,000원\n옮기기+점검 가격\n같은 동네 52,000원\n먼 동네 73,000원\n커튼+이불 세탁 세트 44,000원\n커튼 세탁 26,000원\n이불 세탁 29,000원\n큰 이불 세탁 35,000원');
  const ask = (said, ...ns) => total(table, { lines: ns.map(n => ({ n, count: 1 })), rules: [], date: '', human: false }, said).won;
  assert.deepEqual(table.rows.map((r, i) => `${i + 1} ${r}`).slice(0, 5), ['1 벽시계 점검 = 31,000원', '2 의자 수리 = 12,000원', '3 옮기기+점검 가격', '4 같은 동네 = 52,000원', '5 먼 동네 = 73,000원']);
  assert.deepEqual([ask('같은 동네로 옮기고 점검까지요', 4), ask('같은 동네로 옮기고 점검까지요', 1, 4), ask('같은 동네로 옮기고 의자 수리도요', 2, 4)], [52000, null, 64000]);
  assert.deepEqual([ask('커튼이랑 이불 세탁이요', 6), ask('커튼이랑 이불 세탁이요', 7, 8), ask('커튼이랑 큰 이불 세탁이요', 7, 9)], [44000, null, 61000]);
});

test('날에 붙는 돈과 무엇마다인지 적지 않은 돈은 고른 물건보다 여러 번 더하지 않는다', () => {
  const care = tableOf('화분 돌보기 (1개 기준) 21,000원\n화분 1개 추가 : +3,000원\n휴일에는 더 받습니다 : +5,000원\n유리 화분 +2,000원'), ask = (said, count, ...used) => total(care, { lines: [{ n: 1, count }], rules: use(care, ...used), date: '', human: false }, said);
  assert.equal(ask('삼일절에 화분 두 개 돌봐 주세요', 1, ['1개 추가'], ['휴일에는']).won, 29000);
  assert.equal(ask('화분 네 개 돌봐 주세요', 1, ['1개 추가', 3]).won, 30000);
  // 사람과 마리는 기준을 뺀 만큼만 믿는다. 「두 명 더」처럼 넘는 만큼을 바로 말한 것도 받는다
  const fish = tableOf('물고기 돌보기 19,000원\n물고기 1마리 추가 : +3,000원\n4인 가족 그림 67,000원\n1인 추가 : +11,000원'), more = (said, n, name, times) => total(fish, { lines: [{ n, count: 1 }], rules: use(fish, [name, times]), date: '', human: false }, said).won;
  assert.deepEqual([more('물고기 세 마리 돌봐 주세요', 1, '1마리', 2), more('물고기 세 마리 돌봐 주세요', 1, '1마리', 3), more('여섯 명 가족 그림이요', 3, '1인', 2), more('여섯 명 가족 그림이요', 3, '1인', 6), more('가족 그림에 두 명 더 넣어 주세요', 3, '1인', 2)], [25000, null, 89000, null, 89000]);
  assert.match(ask('삼일절에 화분 두 개 돌봐 주세요', 1, ['1개 추가'], ['휴일에는', 2]).why, /몇 번 더하는지/);
  assert.match(ask('유리 화분 두 개 돌봐 주세요', 1, ['1개 추가'], ['유리 화분', 2]).why, /몇 번 더하는지/);
  assert.equal(ask('유리 화분 두 개 따로 돌봐 주세요', 2, ['유리 화분', 2]).won, 46000);
  assert.match(ask('삼일절에 화분 두 개 따로 돌봐 주세요', 2, ['휴일에는', 2]).why, /몇 번 더하는지/);
});

test('기준을 넘은 만큼만 더하는 돈은 말한 횟수에서 기준을 뺀 만큼만 믿는다', () => {
  const card = tableOf('초대장 그림 27,000원', '수정 2번을 넘으면 1번마다 1,900원 추가'), ask = (said, times) => total(card, { lines: [{ n: 1, count: 1 }], rules: times ? [{ n: 2, times }] : [], date: '', human: false }, said);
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
  // 합계가 문턱을 넘어 어차피 붙지 않는 배송비는 묻지 않는다
  const four = (said, used = []) => total(FLOWERS, { lines: pick(FLOWERS, ['축하 화분', 4]), rules: use(FLOWERS, ...used), date: '', human: false }, said);
  for (const [said, used] of [['화분 네 개 택배로 보내 주세요'], ['화분 네 개요', [['배송비']]]]) assert.equal(four(said, used).won, 92000, said);
});

test('층과 사람, 시간을 세는 말은 그 단위로 붙는 돈의 근거가 된다', () => {
  const move = tableOf('책장 옮기기 41,000원', '계단은 층당 6,000원 추가'), climb = (said, times) => total(move, { lines: [{ n: 1, count: 1 }], rules: [{ n: 2, times }], date: '', human: false }, said);
  for (const said of ['책장 하나요. 걸어서 세 층이에요', '책장 하나요. 걸어서 3개 층 올라가요']) assert.equal(climb(said, 3).won, 59000, said);
  // 「3층」은 사는 층이라 몇 층을 오르는지 알 수 없다
  assert.match(climb('책장 하나요. 저희 집은 3층이고 계단이에요', 3).why, /몇 번 더하는지/);
  const photo = tableOf('가족사진 90분, 2인 기준 (1인 추가 시 13,000원)\n야외 가족사진 87,000원\n실내 가족사진 93,000원\n실내 촬영은 60분, 2인 기준 (1인 추가 시 13,000원)');
  assert.deepEqual(photo.rules.map(r => [r.effect, r.amount, r.past, r.of]), [['개수마다 더하기', 13000, 2, '인'], ['개수마다 더하기', 13000, 2, '인']]);
  const shoot = (said, times) => total(photo, { lines: [{ n: 2, count: 1 }], rules: times ? [{ n: 1, times }] : [], date: '', human: false }, said);
  assert.equal(shoot('야외 가족사진 하나요. 저희 다섯 명이에요', 3).won, 126000);
  assert.equal(shoot('야외 가족사진 하나요. 어른 세 분이에요', 1).won, 100000);
  assert.equal(shoot('야외 가족사진 하나요. 둘이서 90분 찍을게요').won, 87000);
  for (const [said, times] of [['야외 가족사진 하나요. 저희 다섯 명이에요', 5], ['야외 가족사진 하나요. 저희 다섯 명이에요', 0]]) assert.equal(shoot(said, times).human, true, String(times));
});

test('말한 개수의 합이나 넘는 넓이는 셈하고, 빠진 호수와 어림수는 여쭌다', () => {
  const ask = (table, said, ...picked) => total(table, { lines: pick(table, ...picked), rules: [], date: '', human: false }, said);
  assert.equal(ask(FLOWERS, '화분 흰색 열 개, 분홍 다섯 개요', ['축하 화분', 15]).won, 345000);
  for (const said of ['화분 두세 개요', '화분 2~3개요']) assert.match(ask(FLOWERS, said, ['축하 화분', 3]).why, /하나로 정해/, said);
  // 값표에 그 폭이 그대로 적혀 있으면 정해진 말이다
  assert.equal(ask(tableOf('꽃다발 4~5송이 21,000원\n꽃다발 7~8송이 33,000원'), '네다섯 송이 꽃다발 하나요', ['꽃다발 4~5송이']).won, 21000);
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
  // 날짜를 맞추자는 문의는 조건이고, 값을 묻는 문의는 값 모름이다
  assert.deepEqual(rules('답례 떡 12,300원', '답례 떡은 일주일 전에 일정 문의\n대형 상자는 문의\n일정 변경은 별도 문의').map(x => x[1]), ['조건만', '개수마다 더하기', '개수마다 더하기']);
});

/* 줄 번호와 개수로 바로 셈해 본다. 넘기면 null이다 */
const won = (text, said, picked, used = []) => { const table = typeof text === 'string' ? tableOf(text) : text; return total(table, { lines: picked.map(([n, count = 1]) => ({ n, count })), rules: used.map(([n, times = 1]) => ({ n, times })), date: '', human: false }, said).won; };

test('합계나 수량으로 갈리는 할인과 할증은 그만큼일 때만 셈하고, 빠뜨리면 여쭌다', () => {
  const cake = '초코 상자 31,000원\n10만원 이상 주문 시 10% 할인', small = '초코 상자 31,000원\n5만원 미만 주문은 20% 할증', cards = '엽서 1,700원\n20장 이상 장당 300원 할인';
  assert.deepEqual([won(cake, '초코 상자 두 개요', [[1, 2]], [[2]]), won(cake, '초코 상자 두 개요', [[1, 2]]), won(cake, '초코 상자 네 개요', [[1, 4]], [[2]]), won(cake, '초코 상자 네 개요', [[1, 4]])], [62000, 62000, 111600, null]);
  assert.deepEqual([won(small, '초코 상자 하나요', [[1]], [[2]]), won(small, '초코 상자 두 개요', [[1, 2]], [[2]]), won(small, '초코 상자 하나요', [[1]])], [37200, 62000, null]);
  assert.deepEqual([won(cards, '엽서 30장이요', [[1, 30]], [[2, 30]]), won(cards, '엽서 12장이요', [[1, 12]], [[2, 12]]), won(cards, '엽서 12장이요', [[1, 12]]), won(cards, '엽서 30장이요', [[1, 30]])], [42000, null, 20400, null]);
});

test('많이 사면 내려가는 값이 따로 있으면 앞 값은 그 수량 앞까지만 쓴다', () => {
  for (const text of ['수건 1장 5,300원 (10장 이상 4,100원)', '수건 5,300원, 10장 이상 4,100원', '수건 5,300원\n수건 10장 이상 4,100원']) {
    assert.deepEqual(tableOf(text).lines.map(x => [x.won, x.min, x.max]), [[5300, undefined, 9], [4100, 10, undefined]], text);
    assert.deepEqual([won(text, '수건 12장이요', [[1, 12]]), won(text, '수건 12장이요', [[2, 12]]), won(text, '수건 세 장이요', [[1, 3]]), won(text, '수건 세 장이요', [[2, 3]])], [null, 49200, 15900, null], text);
  }
});

test('시간으로 붙는 돈은 손님이 말한 시간에서 기본 시간을 뺀 만큼만 믿는다', () => {
  const room = '모임방 2시간 47,000원, 추가 30분당 9,000원', hourly = '연습실 1시간 13,000원', far = '사진 촬영 1시간 83,000원\n촬영 연장 30분마다 21,000원 추가';
  assert.deepEqual([won(room, '두 시간만 쓸게요', [[1]]), won(room, '세 시간 쓸게요', [[1]], [[2, 2]]), won(room, '세 시간 쓸게요', [[1]], [[2, 5]]), won(room, '두 시간만 쓸게요', [[1]], [[2, 2]]), won(room, '두 시간에 30분 더 쓸게요', [[1]], [[2, 1]])], [47000, 65000, null, null, 56000]);
  assert.deepEqual([won(far, '한 시간 반 찍어 주세요', [[1]], [[2]]), won(far, '한 시간 찍어 주세요', [[1]], [[2]])], [104000, null]);
  // 시간을 늘리는 돈이 따로 없으면 한 시간 값을 말한 시간만큼 곱한다. 사람 수로는 곱하지 않는다
  assert.deepEqual([won(hourly, '연습실 세 시간이요', [[1, 3]]), won(hourly, '다섯 명이 세 시간 쓸게요', [[1, 5]])], [39000, null]);
});

test('묶음 값에 적힌 수를 개수로 한 번 더 곱하지 않는다', () => {
  const cards = '초대 카드 200장 17,000원 / 500장 29,000원\n쿠키 1세트(9개) 11,000원\n이름표 (최소 300매) 19,000원';
  assert.deepEqual([won(cards, '초대 카드 200장이요', [[1]]), won(cards, '초대 카드 200장이요', [[1, 200]]), won(cards, '초대 카드 200장짜리 두 개요', [[1, 2]])], [17000, null, 34000]);
  assert.deepEqual([won(cards, '쿠키 세 세트요', [[3, 3]]), won(cards, '쿠키 9개 든 거 하나요', [[3, 9]])], [33000, null]);
  assert.deepEqual([won(cards, '이름표 300장이요', [[4]]), won(cards, '이름표 300장이요', [[4, 300]])], [19000, null]);
});

test('배송비와 출장비에 이어 적은 곳은 파는 물건이 아니고, 갈리는 돈은 하나만 받는다', () => {
  const far = tableOf('도자기 컵 21,000원\n배송비 3,400원, 제주 6,700원'), trip = tableOf('벽시계 달기 26,000원\n출장비 서울 14,000원, 경기 23,000원');
  assert.deepEqual([far.lines.length, far.rules.map(r => [r.amount, r.fee]), trip.lines.length, trip.rules.map(r => [r.amount, r.fee])], [1, [[3400, 'ship'], [6700, 'ship']], 1, [[14000, 'trip'], [23000, 'trip']]]);
  assert.deepEqual([won(far, '컵 하나 제주로 보내 주세요', [[1]], [[3]]), won(far, '컵 하나 제주로 보내 주세요', [[1]], [[2]]), won(far, '컵 하나 제주로 보내 주세요', [[1]], [[2], [3]]), won(far, '컵 하나 택배로 보내 주세요', [[1]], [[2]])], [27700, null, null, 24400]);
  assert.deepEqual([won(trip, '경기도인데 벽시계 하나 달아 주세요', [[1]], [[3]]), won(trip, '경기도인데 벽시계 하나 달아 주세요', [[1]], [[2]])], [49000, null]);
});

test('손님이 물린 수로는 셈하지 않고 정한 수로 셈한다', () => {
  const tea = '보리차 3,100원\n그림 수업 1인 37,000원';
  for (const said of ['보리차 열 잔 말고 다섯 잔이요', '보리차 열 잔에서 다섯 잔으로 줄일게요', '보리차 열 잔 할까 하다가 다섯 잔으로 할게요', '보리차 열 잔 아니고 다섯 잔이요']) assert.deepEqual([won(tea, said, [[1, 5]]), won(tea, said, [[1, 10]])], [15500, null], said);
  assert.deepEqual([won(tea, '그림 수업 열 명 예약하려다가 여덟 명으로 정했어요', [[2, 8]]), won(tea, '그림 수업 열 명 예약하려다가 여덟 명으로 정했어요', [[2, 10]])], [296000, null]);
  assert.equal(won(tea, '보리차 열 잔 할까요 열다섯 잔 할까요', [[1, 10]]), null);
});

test('이름 바로 뒤에 말한 수를 그 줄의 개수로 본다', () => {
  const tea = '보리차 3,100원\n유자차 4,300원\n식혜 3,700원', print = '걸개 27,000원\n이름표 200장 19,000원\n포스터 1장당 3,300원', pets = '고양이 목욕 23,000원\n강아지 목욕 21,000원';
  const two = '보리차 세 잔이랑 유자차 두 잔이요';
  assert.deepEqual([won(tea, two, [[1, 3], [2, 2]]), won(tea, two, [[1, 2], [2, 3]]), won(tea, two, [[1, 5]]), won(tea, two, [[1], [2, 2]])], [17900, null, null, null]);
  assert.deepEqual([won(tea, '보리차 유자차 두 잔씩이요', [[1, 2], [2, 2]]), won(tea, '다섯 잔이요. 보리차 셋 유자차 둘', [[1, 3], [2, 2]])], [14800, 17900]);
  assert.deepEqual([won(print, '걸개 두 개랑 이름표 200장이요', [[1, 2], [2]]), won(print, '걸개 두 개랑 이름표 200장이요', [[1], [2, 2]])], [73000, null]);
  assert.deepEqual([won(pets, '강아지 두 마리 목욕이요', [[2, 2]]), won(pets, '강아지 두 마리 목욕이요', [[2]]), won(pets, '고양이 한 마리 강아지 두 마리요', [[1, 2], [2]])], [42000, null, null]);
});

test('사람, 크기, 등급, 넓이를 말한 수는 산 개수가 아니다', () => {
  const pots = '화분 13,000원\n그림 수업 1인 37,000원', grade = '꽃 구독 기본형 21,000원\n꽃 구독 고급형 47,000원', glass = '유리 시트 1㎡당 9,000원\n유리 시트 1m×1m 이하 11,000원', move = '책장 옮기기 41,000원\n엘리베이터 없으면 한 층당 6,000원 추가';
  for (const [said, count] of [['네 명이 볼 화분이요', 4], ['20센치 화분이요', 20], ['화분은 3만원 안쪽으로요', 3], ['둘이 갈게요. 화분이요', 2], ['1월 7일에 화분이요', 7]]) assert.equal(won(pots, said, [[1, count]]), null, said);
  assert.deepEqual([won(pots, '네 명이요. 화분 하나씩 주세요', [[1, 4]]), won(pots, '네 명 그림 수업이요', [[2, 4]])], [52000, 148000]);
  assert.deepEqual([won(grade, '종류가 두 개던데 고급형으로 주세요', [[2]]), won(grade, '종류가 두 개던데 고급형으로 주세요', [[2, 2]])], [47000, null]);
  assert.deepEqual([won(glass, '가로 3미터 세로 2미터요', [[1, 6]]), won(glass, '가로 3미터 세로 2미터요', [[1, 3]]), won(glass, '가로 80센치 세로 90센치 유리 두 장이요', [[2, 2]])], [54000, null, 22000]);
  // 손님이 사는 층은 주소와 함께 가려져 AI가 보지 못한다. 층마다 붙는 돈이 있으면 여쭌다
  const home = '책장 하나요. 보기시 보기구 보기로 12, ';
  assert.deepEqual([won(move, home + '4층이고 엘리베이터 없어요', [[1]]), won(move, home + '1층이에요', [[1]]), won(move, '책장 하나요. 걸어서 세 층이고 엘리베이터 없어요', [[1]], [[2, 3]])], [null, 41000, 59000]);
});

test('이름 자리와 상세 주소는 적는 꼴이 달라도 가린다', () => {
  for (const said of ['주문자 홍길동', '주문자명: 홍길동', '예약자명 홍길동', '수령자 홍길동', '보내는이 홍길동', '입금자명 홍길동으로 보냈어요', '수령인: 홍길동 (010-0000-0000)', '예약자 홍길동 외 2명', '수령인 홍 길동', '이름: 홍 길 동']) assert.doesNotMatch(maskSaid(said), /길\s?동/, said);
  for (const said of ['이름 전사는 얼마예요', '회사이름 박는거 얼마예요', '이름 새기는 값이요', '주문자 정보 드릴게요']) assert.equal(maskSaid(said), said);
  for (const [said, left] of [['보기구 보기역로 235, 해오름스퀘어 나동 7층으로 보내 주세요', /235|해오름|7층/], ['보기로 152 (보기동) 12층', /152|12층/], ['보기읍 들말리 1234로 보내 주세요', /1234/], ['보기동 한빛빌라 B02호', /B02/], ['보기대로 396으로 퀵 보내 주세요', /396/], ['배송지는 보기동 123입니다', /123/]]) assert.doesNotMatch(maskSaid(said), left, said);
  for (const said of ['시안대로 3장 뽑아 주세요', '단면 200장이요', '그대로 2개 더요']) assert.equal(maskSaid(said), said);
});

test('손님이 다른 줄의 이름을 또렷이 말했으면 AI가 고른 줄로 값을 내지 않는다', () => {
  const tea = '보리차 3,100원\n유자차 4,300원\n꿀 유자차 4,900원', wash = '이불 빨래 14,000원\n커튼 빨래 19,000원';
  assert.deepEqual([won(tea, '유자차 두 잔 주세요', [[1, 2]]), won(tea, '꿀 유자차 두 잔이요', [[2, 2]]), won(tea, '꿀 유자차 두 잔이요', [[3, 2]]), won(tea, '꿀 유자차 하나 유자차 하나요', [[2], [3]])], [null, null, 9800, 9200]);
  assert.deepEqual([won(wash, '커튼 빨래 맡기고 싶어요', [[1]]), won(wash, '커튼 빨래 맡기고 싶어요', [[2]])], [null, 19000]);
});

test('값과 한 줄에 적힌 할인과 별도 비용도 모르는 체하지 않는다', () => {
  for (const text of ['책갈피 5,000원 (10장 이상 20% 할인)', '책갈피 5,000원, 10장 이상 20% 할인', '책갈피 5,000원 / 10장 이상 20% 할인']) assert.deepEqual([won(text, '책갈피 열 장이요', [[1, 10]]), won(text, '책갈피 세 장이요', [[1, 3]])], [null, 15000], text);
  for (const text of ['들꽃 다발 27,000원 (배송비 별도)', '들꽃 다발 27,000원, 택배비 별도', '들꽃 다발 27,000원 배송비별도']) assert.deepEqual([won(text, '들꽃 다발 하나 택배로 보내 주세요', [[1]]), won(text, '들꽃 다발 하나 찾으러 갈게요', [[1]])], [null, 27000], text);
  // 잔, 송이, 인분으로 세는 것의 문턱도 장과 개처럼 지킨다
  const cup = '보리차 3,000원\n10잔 이상 10% 할인', rose = '들국화 2,000원 (10송이 이상 1,700원)';
  assert.deepEqual([won(cup, '보리차 세 잔이요', [[1, 3]], [[2]]), won(cup, '보리차 열 잔이요', [[1, 10]]), won(cup, '보리차 열 잔이요', [[1, 10]], [[2]])], [null, null, 27000]);
  assert.deepEqual([won(rose, '들국화 스무 송이요', [[1, 20]]), won(rose, '들국화 스무 송이요', [[2, 20]]), won('오리구이 1인분 13,000원\n5인분 이상 10% 할인', '오리구이 3인분이요', [[1, 3]], [[2]])], [null, 34000, null]);
});

test('여럿을 말했는데 하나로 고르거나 묶음에 든 수를 개수로 고르면 여쭌다', () => {
  for (const [text, said, count, sum] of [['유자차 4,300원', '유자차 둘이요', 2, 8600], ['주먹밥 2,700원', '주먹밥 세 줄 주세요', 3, 8100], ['오리구이 1인분 13,000원', '오리구이 3인분이요', 3, 39000], ['다락방 1박 90,000원', '다락방 2박이요', 2, 180000], ['이불 빨래 14,000원', '이불 두 채요', 2, 28000], ['그림 체험 1인 24,000원', '그림 체험 두 명이요', 2, 48000], ['엽서 40장 (장당) 1,700원', '엽서 40장이요', 40, 68000]]) {
    assert.deepEqual([won(text, said, [[1]]), won(text, said, [[1, count]])], [null, sum], said);
  }
  for (const [text, said, count, sum] of [['비누 세 개 9,000원', '비누 세 개요', 3, 9000], ['비누 세 개에 만원', '비누 3개요', 3, 10000], ['엽서 열 장 7,000원', '엽서 열 장이요', 10, 7000], ['가족 그림 2인 80,000원 / 1인 추가 21,000원', '가족 그림 2명이요', 2, 80000]]) {
    assert.deepEqual([won(text, said, [[1, count]]), won(text, said, [[1]])], [null, sum], said);
  }
  assert.equal(won('가족 그림 2인 80,000원 / 1인 추가 21,000원', '가족 그림 세 명이요', [[1]], [[2]]), 101000);
  // 3500매 묶음을 둘 고르고 7천 장이라고 했으면 맞다. 「이렇게 두 개」는 모아 말한 수다
  assert.deepEqual([won('엽서 3500매 61,000원', '엽서 7천 장이요', [[1, 2]]), won('엽서 3500매 61,000원', '엽서 7천 장이요', [[1, 3]])], [122000, null]);
  assert.equal(won('다락 청소 21,000원\n마루 청소 34,000원', '마루 하나, 다락 하나 이렇게 두 개요', [[1], [2]]), 55000);
});

test('다니는 횟수는 산 개수가 아니고, AI가 낸 날짜는 손님이 그날을 말했을 때만 쓴다', () => {
  const lesson = '월 8회 수업 90,000원', ask = (said, date) => total(tableOf('화분 23,000원'), { lines: [{ n: 1, count: 1 }], rules: [], date, human: false }, said).date;
  assert.deepEqual([won(lesson, '주 2회로 다니고 싶어요', [[1, 2]]), won(lesson, '월 8회 수업이요', [[1]])], [null, 90000]);
  assert.deepEqual([ask('화분 하나요', '2027-01-09'), ask('화분 하나요. 1월 9일이요', '2027-01-09'), ask('화분 하나요. 1월 9일이요', '2027-01-19'), ask('화분 하나 모레요', '2027-01-07'), ask('화분 하나 1/9에 찾을게요', '2027-01-09')], ['', '2027-01-09', '', '2027-01-07', '2027-01-09']);
});

test('손님이 청하지 않았거나 물린 것은 AI가 골라도 더하지 않는다', () => {
  const pot = '화분 12,000원\n리본 추가 1,000원\n카드 추가 2,000원', towel = '수건 3,000원\n이름 자수 1개당 500원 추가', wreath = '화환 60,000원\n당일 제작 20% 추가\n현금 결제 5% 할인', wash = '유리 세척 40,000원\n방충망 세척 12,000원\n출장 비용 14,000원';
  assert.deepEqual([won(pot, '화분 하나 리본은 빼 주세요', [[1]], [[2]]), won(pot, '화분 하나 리본 달아 주세요', [[1]], [[3]]), won(pot, '화분 하나 리본 달아 주세요', [[1]], [[2]]), won(pot, '화분 하나요 리본은 빼고 카드만 넣어 주세요', [[1]], [[3]])], [null, null, 13000, 14000]);
  assert.deepEqual([won(towel, '수건 50장이요', [[1, 50]], [[2, 50]]), won(towel, '수건 50장 이름 자수 없이요', [[1, 50]], [[2, 50]]), won(towel, '수건 50장에 이름 자수 넣어 주세요', [[1, 50]], [[2, 50]])], [null, null, 175000]);
  assert.deepEqual([won(wreath, '화환 하나 다음 주 금요일이요', [[1]], [[2]]), won(wreath, '화환 하나요. 카드로 결제할게요', [[1]], [[3]])], [null, null]);
  assert.deepEqual([won(wash, '유리 세척하고 방충망은 빼 주세요', [[1], [2]]), won(wash, '유리 세척하고 방충망은 빼 주세요', [[1]]), won(wash, '유리 세척이요', [[1], [3]])], [null, 40000, null]);
  // 「하고」 뒤의 「안 해도 되죠」는 둘 다 안 한다는 말로도, 하나만 안 한다는 말로도 읽힌다
  for (const said of ['화분 하나요. 리본하고 카드는 안 해도 되죠?', '화분 하나 주세요 리본이랑 카드는 빼 주세요']) assert.equal(won(pot, said, [[1]], [[2]]), null, said);
  assert.equal(won(wash, '유리 세척하고 방충망은 안 해도 되죠?', [[1]]), null);
});

test('받는 방법을 말하지 않은 손님에게는 배송비를 더하지 않고 따로 알려 준다', () => {
  const table = tableOf('화분 23,000원\n배송비 4,100원, 7만원 이상 무료배송'), ask = (said, count = 1, used = []) => { const got = total(table, { lines: [{ n: 1, count }], rules: used.map(n => ({ n, times: 1 })), date: '', human: false }, said); return [got.won, got.later]; };
  assert.deepEqual(ask('화분 하나 얼마예요?'), [23000, [{ text: '배송비 4,100원, 7만원 이상 무료배송', won: 4100 }]]);
  assert.deepEqual([ask('화분 네 개 얼마예요?', 4), ask('화분 하나 찾으러 갈게요'), ask('화분 하나 택배로요', 1, [2]), ask('화분 하나 택배로요')], [[92000, []], [23000, []], [27100, []], [null, []]]);
});

test('누리집에서 긁은 작은 돈, 붙은 값, 상품명 딱지도 제 이름과 제 값으로 읽는다', () => {
  // 딱지 바로 뒤의 작은 수는 돈이고, 폭을 적은 수는 돈이 아니다
  assert.deepEqual(lines('◆ 이름표 (폭 300~700 이하)\n- 단가 : 800 ( 1장당 )\n◆ 깃발\n- 단가 : 2,600 ( 1장당 )'), [['이름표 (폭 300~700 이하) ( 1장당 )', 800], ['깃발 ( 1장당 )', 2600]]);
  assert.deepEqual(lines('마이크 M7\n1 EA 64,000 KRW 1 PAIR 118,000 KRW 작은 무대용'), [['마이크 M7 1 EA', 64000], ['마이크 M7 1 PAIR 작은 무대용', 118000]]);
  assert.deepEqual(lines('\t아담64,000원\t아담Mini81,000원\t넉넉97,000원'), [['아담', 64000], ['아담Mini', 81000], ['넉넉', 97000]]);
  // 값이 같은 두 상품도 이름이 다르면 둘 다 남긴다. 적립금은 파는 값이 아니다
  assert.deepEqual(lines('상품명 : 황동 문패\n제조사 : 보기공방\n판매가 : 37,000\n적립금 : 370원 (1%)\n상품명 : 나무 문패\n판매가 : 37,000'), [['황동 문패', 37000], ['나무 문패', 37000]]);
  // 한 줄에 값이 여럿이면 모두 위의 제목을 잇고, 줄을 그어 지운 앞 값은 버린다
  assert.deepEqual(lines('물레 반\n정상가 62,000원 체험 수업 26,000원 8회권 390,000원\n손빚기 반\n정상가 54,000원 체험 수업 21,000원 8회권 330,000원'), [['물레 반', 62000], ['물레 반 체험 수업', 26000], ['물레 반 8회권', 390000], ['손빚기 반', 54000], ['손빚기 반 체험 수업', 21000], ['손빚기 반 8회권', 330000]]);
  assert.deepEqual(lines('과정\t한 달\t반년치 5천원 할인\n우쿨렐레 개인\t90,000원\t540,000원535,000원\n하모니카 개인\t80,000원\t480,000원475,000원'), [['우쿨렐레 개인 한 달', 90000], ['우쿨렐레 개인 반년치', 535000], ['하모니카 개인 한 달', 80000], ['하모니카 개인 반년치', 475000]]);
  assert.deepEqual(rules('꽃바구니 1호 31,000원\n@ 퀵서비스 꽃 배송비 (도착지마다)\n9,000원_동네 안\n19,000원_먼 동네').slice(1).map(r => r.slice(1)), [['한 번 더하기', 9000, { fee: 'ship' }], ['한 번 더하기', 19000, { fee: 'ship' }]]);
});

test('할인 아래의 돈은 깎고, 환불 안내 아래의 돈은 파는 값으로 읽지 않는다', () => {
  assert.deepEqual(rules('꽃 수업 47,000원\n할인\n비 오는 날-3,000원\n친구와 함께-5,000원\n다시 오신 분 2,000원').slice(1).map(r => r[2]), [-3000, -5000, null]);
  assert.deepEqual(lines('꽃 수업 47,000원\n할인\n비 오는 날-3,000원\n\n화분 9,300원'), [['꽃 수업', 47000], ['화분', 9300]]);
  // 「추가로 할인」은 깎는 돈이다. 「다달이 2천원씩, 모두 6,000원 할인」의 2천원은 뜻이 갈려 비운다
  assert.deepEqual(rules('꽃 수업 47,000원\n둘이 함께 오시면 4,000원을 추가로 할인해 드립니다.\n석 달을 끊으시면 다달이 2천원씩, 모두 6,000원 할인됩니다.').map(r => r[2]), [-4000, null, -6000]);
  assert.deepEqual(lines('물레 반 한 달 97,000원\n환불 안내\n남은 만큼 돌려드립니다.\n횟수\t물레 반\t손빚기 반\n1번\t26,000\t21,000\n2번\t52,000\t42,000'), [['물레 반 한 달', 97000]]);
  // 「당일 취소 불가」는 제목이 아니라 말이라 그 아래의 값은 그대로 읽는다
  assert.deepEqual(lines('당일 취소 불가\n물레 반 한 달 97,000원'), [['물레 반 한 달', 97000]]);
});

test('제목으로만 갈리는 값과 괄호 속으로만 갈리는 값은 손님이 그 말을 했어야 한다', () => {
  const letter = '1) 편지 옮기기\n- 뜻만 옮김\n- 띄어쓰기 포함 200자 기준 = 1,700원\n2) 편지 옮기고 다듬기\n- 글맛까지 살림\n- 띄어쓰기 포함 200자 기준 = 2,900원';
  assert.deepEqual(tableOf(letter).lines.map(x => [x.text, x.won]), [['편지 옮기기 띄어쓰기 포함 200자 기준', 1700], ['편지 옮기고 다듬기 띄어쓰기 포함 200자 기준', 2900]]);
  // 「천 자」는 200자 다섯 묶음이다
  assert.deepEqual([[6, 5], [3, 5], [6, 3]].map(p => won(letter, '편지 천 자를 다듬기까지 해서 글맛 나게 부탁해요', [p])), [14500, null, null]);
  assert.equal(won(letter, '편지 오천 자 봐 주세요', [[6, 25]]), null);
  const frames = '액자 (9x13cm) 6,300원\n액자 (13x18cm) 9,400원\n액자 (20x25cm) 15,800원';
  assert.deepEqual([won(frames, '9에 13 크기 액자 하나요', [[1, 1]]), won(frames, '액자 하나요', [[1, 1]]), won(frames, '13x18 액자 하나요', [[1, 1]])], [6300, null, null]);
});

test('폭으로 적은 크기는 손님이 말한 크기가 그 사이일 때만 셈한다', () => {
  const box = '짐 11kg 미만 7,000원\n짐 11kg ~ 14kg 9,000원\n짐 14kg ~ 20kg 13,000원';
  assert.deepEqual([
    won(box, '짐 12키로짜리 하나 맡길게요', [[2, 1]]), won(box, '짐 9kg 하나요', [[2, 1]]), won(box, '짐 하나 맡길게요', [[2, 1]]),
    // 14kg은 두 줄에 걸치고, 「조금 넘어요」라면 뒤의 줄이다
    won(box, '짐 14kg 하나요', [[2, 1]]), won(box, '짐 14kg 조금 넘어요 하나', [[3, 1]]), won(box, '11키로 안 돼요 하나요', [[1, 1]]),
    // 말한 무게마다 그것이 드는 줄이 있어야 한다
    won(box, '짐이 12kg랑 17kg 두 개예요', [[2, 2]]), won(box, '짐이 12kg랑 17kg 두 개예요', [[2, 1], [3, 1]]),
  ], [9000, null, null, null, 13000, 7000, null, 22000]);
});

test('값이나 「제일 큰 것」으로 짚은 줄은 이름을 말하지 않아도 셈한다', () => {
  const shop = '꽃바구니 1호 31,000원\n꽃바구니 2호 43,000원\n꽃바구니 3호 57,000원\n축하 화분 23,000원';
  assert.deepEqual([
    won(shop, '43,000원짜리로 하나 주세요', [[2, 1]]), won(shop, '43,000원짜리 말고 다른 걸로 하나요', [[2, 1]]),
    won(shop, '꽃바구니 제일 큰 걸로 하나요', [[3, 1]]), won(shop, '꽃바구니 제일 큰 걸로 하나요', [[2, 1]]),
    won(shop, '꽃바구니 제일 싼 걸로 하나요', [[1, 1]]), won(shop, '꽃바구니 제일 싼 거 말고 하나 추천이요', [[1, 1]]),
  ], [43000, null, 57000, null, 31000, null]);
  // 크기를 수로 적지 않은 줄이나 「부터」로 적은 줄이 섞여 있으면 어느 것이 끝인지 함께 견준다
  const mixed = '꽃바구니 1호 31,000원\n꽃바구니 2호 43,000원\n꽃바구니 3호 57,000원부터\n미니 꽃바구니 17,000원';
  assert.deepEqual([won(mixed, '꽃바구니 제일 작은 걸로 하나요', [[1, 1]]), won(mixed, '꽃바구니 제일 비싼 걸로 하나요', [[2, 1]]), won(mixed, '꽃바구니 제일 싼 걸로 하나요', [[4, 1]])], [null, null, 17000]);
});

test('배송비를 값에 넣어 둔 가게에서는 보내 달라는 말에 배송비를 여쭙지 않는다', () => {
  const goods = '비누 상자 19,000원\n양초 상자 24,000원', ask = '비누 상자 하나 택배로 보내 주세요';
  assert.equal(won(`${goods}\n모든 상품은 배송비 포함입니다.\n우체국 택배로 보내 드립니다.`, ask, [[1, 1]]), 19000);
  // 한 물건만 배송비를 넣었거나 배송비가 따로 적혀 있으면 여쭌다
  assert.equal(won(`${goods}\n양초 상자는 배송비 포함입니다.\n우체국 택배로 보내 드립니다.`, ask, [[1, 1]]), null);
  assert.equal(won(`${goods}\n모든 상품은 배송비 포함입니다.\n제주는 택배비 추가`, ask, [[1, 1]]), null);
});

test('머리글이 두 층인 표, 비고 칸, 이어 적은 조건, 요일만 적은 값도 제 이름으로 읽는다', () => {
  // 「일반지 | 코팅지」 아래에 「단면 | 양면」이 되풀이된다. 수량 칸의 「1,000」은 돈이 아니라 개수다
  assert.deepEqual(lines('일반지\t코팅지\n수량\t단면\t양면\t단면\t양면\n300\t8,700원\t9,900원\t10,300원\t11,900원\n1,000\t21,300원\t24,700원\t26,900원\t31,100원').map(x => x.slice(0, 2)), [
    ['300개 일반지 단면', 8700], ['300개 일반지 양면', 9900], ['300개 코팅지 단면', 10300], ['300개 코팅지 양면', 11900],
    ['1,000개 일반지 단면', 21300], ['1,000개 일반지 양면', 24700], ['1,000개 코팅지 단면', 26900], ['1,000개 코팅지 양면', 31100]]);
  // 비어 있는 비고 칸은 긁을 때 사라진다
  assert.deepEqual(lines('구분\t기본\t고급\t비고\n거실 창\t31,300원\t47,900원\n안방 창\t23,900원\t37,100원'), [['거실 창 기본', 31300], ['거실 창 고급', 47900], ['안방 창 기본', 23900], ['안방 창 고급', 37100]]);
  assert.deepEqual(rules('거실 창 31,300원', '부가세 별도 · 최소 출장 70,000원 · 오래된 집 +17,300원 · 큰 창 +9,700원/곳').map(x => x.slice(1, 3)), [['비율 더하기', 10], ['조건만', null], ['개수마다 더하기', 17300], ['개수마다 더하기', 9700]]);
  assert.deepEqual(rules('거실 창 31,300원', '3대 이상 5% 할인 / 6대 이상 11% 할인').map(x => x.slice(0, 3)), [['3대 이상 5% 할인', '비율 깎기', 5], ['6대 이상 11% 할인', '비율 깎기', 11]]);
  // 이어 적은 부가세를 놓치면 값이 10% 모자란다. 값에 바로 붙은 부가세는 그 값의 것이다
  assert.deepEqual(rules('거실 창 31,300원', '부가세 별도, 주말 20% 할증').map(x => x.slice(1)), [['비율 더하기', 10, { always: true }], ['비율 더하기', 20]]);
  assert.deepEqual(rules('거실 창 31,300원', '모든 금액은 부가세 별도이며, 출장비 9,100원').map(x => x.slice(1, 3)), [['비율 더하기', 10], ['한 번 더하기', 9100]]);
  assert.deepEqual(rules('거실 창 31,300원', '부가세(10%) 별도이며 공휴일은 20% 할증됩니다').map(x => x.slice(1, 3)), [['비율 더하기', 10], ['비율 더하기', 20]]);
  assert.deepEqual(rules('거실 창 31,300원', '부가세 포함, 주말 20% 할증').map(x => x.slice(1, 3)), [['비율 더하기', 20]]);
  assert.deepEqual([lines('작은 간판 43,700원 / 부가세 별도'), rules('작은 간판 43,700원 / 부가세 별도')], [[['작은 간판', 43700, { taxed: true }]], []]);
  // 「곳당 -7,300원」의 줄은 빼는 표인지 잇는 줄인지 갈려 값을 비운다
  assert.deepEqual(lines('큰 창은 곳당 -7,300원')[0][1], null);
  assert.deepEqual(lines('저녁반 19-21시\n월,화,수\n27,300원\n금,토\n39,700원').map(x => x.slice(0, 2)), [['저녁반 19-21시 월,화,수', 27300], ['저녁반 19-21시 금,토', 39700]]);
  // 값 바로 위의 「30장 이상 주문시」, 「작은 인쇄 무료」는 이름이 아니라 조건이다
  assert.deepEqual(lines('가벼운 앞치마\n30장 이상 주문시\n작은 인쇄 무료\n5,700원').map(x => x.slice(0, 2)), [['가벼운 앞치마', 5700]]);
});

test('이름과 돈이 두 줄로 나뉜 추가금은 이름 줄을 골라도 더하고, 돈이 없는 줄을 여러 번 고르면 여쭌다', () => {
  const table = tableOf('손톱 기본 33,700원', '반짝이 · 구슬\n+1,700원\n모양은 상담 후 정합니다'), title = table.rules.find(r => r.words === '반짝이 · 구슬').n, say = '손톱 기본에 구슬 세 개 올려 주세요';
  const ask = used => total(table, { lines: pick(table, ['손톱 기본']), rules: used, date: '', human: false }, say);
  assert.equal(ask([{ n: title, times: 3 }]).won, 38800);
  assert.equal(ask([{ n: title + 1, times: 3 }]).won, 38800);
  assert.equal(ask([{ n: title, times: 1 }, { n: title + 1, times: 3 }]).won, 38800);
  assert.equal(ask([{ n: table.rules.at(-1).n, times: 3 }]).human, true);
  // 「떡케이크를 딸기 설기로 세 개」의 셋은 추가금만의 수가 아니다
  const cake = tableOf('작은 떡케이크 21,700원', '딸기 설기 1,900원 추가'), swap = (count, times) => total(cake, { lines: pick(cake, ['작은 떡케이크', count]), rules: use(cake, ['딸기 설기', times]), date: '', human: false }, '작은 떡케이크를 딸기 설기로 세 개요. 얼마예요?');
  assert.deepEqual([swap(1, 3).human, swap(3, 3).won], [true, 70800]);
});

test('준비에 며칠이 걸리는 상품을 그보다 이른 날에 달라고 하면 여쭌다', () => {
  const table = tableOf('답례 떡 1상자 13,700원\n꽃다발 27,300원', '답례 떡은 5일 전까지 주문해 주세요\n취소는 9일 전까지 됩니다'), ask = (name, count, said, date) => total(table, { lines: pick(table, [name, count]), rules: [], date, human: false }, said, { today: '2027-03-02' });
  const soon = ask('답례 떡 1상자', 2, '3월 5일에 쓸 답례 떡 2상자 얼마예요?', '2027-03-05');
  assert.deepEqual([soon.human, soon.why], [true, '「답례 떡은 5일 전까지 주문해 주세요」에 맞는 날짜인지 확인해 주세요.']);
  assert.equal(ask('답례 떡 1상자', 2, '3월 20일에 쓸 답례 떡 2상자 얼마예요?', '2027-03-20').won, 27400);
  assert.equal(ask('꽃다발', 1, '3월 5일에 꽃다발 하나 얼마예요?', '2027-03-05').won, 27300);
});

test('인원으로 말한 케이크는 값표가 그 호수에 적어 둔 인원일 때만 셈한다', () => {
  const sizes = '1호 2~3인용, 2호 5~6인용', two = tableOf('케이크 1호 21,700원\n케이크 2호 29,300원', sizes), one = tableOf('떡케이크 21,700원', `2호 +7,700원\n${sizes}`), six = '여섯 명이 먹을 케이크 하나 얼마예요?';
  const ask = (table, name, used, said) => total(table, { lines: pick(table, [name]), rules: used, date: '', human: false }, said);
  assert.equal(ask(two, '케이크 2호', [], six).won, 29300);
  assert.equal(ask(two, '케이크 1호', [], six).human, true);
  assert.equal(ask(one, '떡케이크', use(one, ['2호 +7,700원']), '여섯 명이 먹을 떡케이크 하나 얼마예요?').won, 29400);
  assert.equal(ask(one, '떡케이크', use(one, ['2호 +7,700원']), '떡케이크 하나 얼마예요?').human, true);
});

test('받지 않는 배송료는 더하지 않고, 무료배송이어도 먼 지역 추가 배송비는 더한다', () => {
  const table = tableOf('작은 화환 43,300원\n큰 화환 71,900원', '5만원 미만 주문 시 기본 배송료(3,700원)가 발생합니다\n5만원 이상 주문 시 기본 배송료(3,700원)가 면제됩니다\n먼 지역 추가 배송비\n보기동 2,300원\n예시동 4,100원');
  const ask = (name, used, said) => total(table, { lines: pick(table, [name]), rules: use(table, ...used), date: '', human: false }, said), below = ['5만원 미만'], far = ['보기동'];
  assert.equal(ask('큰 화환', [below, far], '큰 화환 하나 보기동으로 배달해 주시면 얼마예요?').won, 74200);
  assert.equal(ask('작은 화환', [below, far], '작은 화환 하나 보기동으로 배달해 주시면 얼마예요?').won, 49300);
  assert.equal(ask('큰 화환', [far, ['예시동']], '큰 화환 하나 보기동이랑 예시동으로 배달해 주시면 얼마예요?').human, true);
  // 「퀵은 별도」는 손님이 퀵을 말했을 때만 여쭌다
  const parcel = tableOf('수건 묶음 31,700원', '택배비 3,300원, 9만원 이상 무료배송\n퀵 비용은 고객님 부담입니다'), send = said => total(parcel, { lines: pick(parcel, ['수건 묶음', 3]), rules: [], date: '', human: false }, said);
  assert.equal(send('수건 묶음 3개 택배로 보내 주시면 얼마예요?').won, 95100);
  assert.equal(send('수건 묶음 3개 퀵으로 보내 주시면 얼마예요?').human, true);
});

test('적어 둔 최소 금액에 못 미치면 여쭙고, 같은 할인이 두 번 적혀 있으면 한 번만 셈한다', () => {
  const visit = tableOf('창 하나 닦기 23,300원', '최소 출장 70,000원'), clean = count => total(visit, { lines: pick(visit, ['창 하나 닦기', count]), rules: [], date: '', human: false }, `창 닦기 ${count}개 얼마예요?`);
  assert.deepEqual([clean(2).human, clean(4).won], [true, 93200]);
  const pets = tableOf('강아지 호텔 1박(1마리당) 23,000원', '2마리 이상 총액에서 7% 할인\n이용 안내\n2마리 이상 이용 시 총액에서 7%를 할인합니다'), ask = used => total(pets, { lines: pick(pets, ['강아지 호텔 1박(1마리당)', 4]), rules: used, date: '', human: false }, '강아지 두 마리 두 밤 맡기면 얼마예요?');
  assert.equal(ask(use(pets, ['2마리 이상 총액에서'])).won, 85560);
  assert.equal(ask([]).human, true);
  // 「출장비 (부가세 별도)」만 적은 가게에서는 부가세를 어디까지 더하는지 알 수 없다
  const taxed = tableOf('창 하나 닦기 23,300원', '출장비 9,100원 (부가세 별도)'), go = used => total(taxed, { lines: pick(taxed, ['창 하나 닦기']), rules: used, date: '', human: false }, '창 하나 닦으러 출장 와 주세요. 얼마예요?');
  assert.deepEqual([go(use(taxed, ['출장비'])).human, go(use(taxed, ['출장비'])).why], [true, '부가세를 어디까지 더하는지 값표에 적혀 있지 않습니다.']);
});

test('카드나 계산서일 때만 받는 부가세는 손님이 그렇게 낸다고 했을 때만 더하고, 아니면 따로 알려 준다', () => {
  const words = '세금계산서 발행 시 부가세 별도', table = tableOf('창 하나 닦기 23,300원', words), ask = (used, said) => total(table, { lines: pick(table, ['창 하나 닦기']), rules: used, date: '', human: false }, said);
  assert.deepEqual(rules('창 하나 닦기 23,300원', words), [[words, '비율 더하기', 10, { pay: true }]]);
  const plain = ask([], '창 하나 닦아 주세요. 얼마예요?'), asked = '창 하나 닦아 주세요. 계산서도 끊어 주시면 얼마예요?';
  assert.deepEqual([plain.won, plain.later], [23300, [{ text: words, won: 2330 }]]);
  assert.deepEqual([ask(use(table, ['세금계산서']), asked).won, ask([], asked).human, ask(use(table, ['세금계산서']), '창 하나 닦아 주세요. 얼마예요?').human], [25630, true, true]);
  // 「손글씨 카드」의 카드는 결제가 아니다
  const gift = tableOf('축하 화분 23,300원', '손글씨 카드 1,900원 추가\n카드 결제는 부가세 10% 추가'), send = said => total(gift, { lines: pick(gift, ['축하 화분']), rules: use(gift, ['손글씨']), date: '', human: false }, said);
  assert.deepEqual([send('축하 화분 하나에 손글씨 카드 넣어 주세요. 얼마예요?').won, send('축하 화분 하나에 손글씨 카드 넣어 주세요. 카드 결제 되나요? 얼마예요?').human], [25200, true]);
  for (const say of ['부가세 별도(카드 결제 시)', '간판 43,700원 (현금영수증 발행 시 부가세 별도)', '카드결제시 부가세 별도입니다', '세금계산서 발행을 원하시면 부가세 10% 별도', '카드결제 부가세 별도']) assert.deepEqual(rules('거실 창 31,300원', say).map(x => x.slice(1)), [['비율 더하기', 10, { pay: true }]], say);
  // 「카드 결제 가능, 부가세 별도」의 부가세는 늘 붙고, 「현금 결제 시 부가세 제외」는 더하는 돈이 아니다
  for (const say of ['카드 결제 가능, 부가세 별도', '세금계산서 발행 가능하며 부가세 별도']) assert.deepEqual(rules('거실 창 31,300원', say)[0].slice(1), ['비율 더하기', 10, { always: true }], say);
  assert.deepEqual(rules('거실 창 31,300원', '현금 결제 시 부가세 제외')[0].slice(1), ['조건만', null]);
});

test('시각 둘로 말한 시간, 상품에 든 수, 돌려 부른 이름도 근거로 본다', () => {
  const room = tableOf('연습실 1시간 8,300원'), rent = (count, said) => total(room, { lines: pick(room, ['연습실 1시간', count]), rules: [], date: '', human: false }, said);
  assert.equal(rent(4, '연습실 오후 2시부터 6시까지 쓰면 얼마예요?').won, 33200);
  assert.equal(rent(5, '연습실 밤 9시~새벽 2시 얼마예요?').won, 41500);
  assert.equal(rent(3, '연습실 오후 2시부터 6시까지 쓰면 얼마예요?').human, true);
  const logo = tableOf('로고 꾸러미 57,300원\n시안 3개, 수정 2회'), draw = said => total(logo, { lines: pick(logo, ['로고 꾸러미']), rules: [], date: '', human: false }, said);
  assert.equal(draw('로고 꾸러미로 할게요. 시안은 세 개 받아 보는 거죠? 얼마예요?').won, 57300);
  assert.equal(draw('로고 꾸러미로 할게요. 시안은 다섯 개 받고 싶어요. 얼마예요?').human, true);
  const bath = tableOf('공용욕실 벽 53,900원\n부부욕실 벽 61,300원'), wall = name => total(bath, { lines: pick(bath, [name]), rules: [], date: '', human: false }, '거실 화장실 벽만 해 주세요. 얼마예요?');
  assert.deepEqual([wall('공용욕실 벽').won, wall('부부욕실 벽').human], [53900, true]);
  assert.deepEqual([numbersIn('명함 천장 맞추려고요').wants, numbersIn('천장 벽지 얼마예요').wants], [[1000], []]);
});

test('손님이 말한 예산을 넘으면 까닭과 함께 여쭌다', () => {
  const ask = said => { const got = total(tableOf('화분 23,000원'), { lines: [{ n: 1, count: 2 }], rules: [], date: '', human: false }, said); return [got.won, got.why]; };
  assert.deepEqual([ask('화분 두 개요. 예산은 4만원이에요'), ask('화분 두 개요. 예산은 5만원이에요')], [[null, '셈한 값이 손님이 말한 예산보다 큽니다.'], [46000, '']]);
  assert.equal(won('그림 체험 1인 24,000원', '그림 체험 세 명이요. 예산은 1인 3만원이요', [[1, 3]]), 72000);
});

test('몽골 전화번호와 생년월일도 가리고, 이어 적은 수량과 크기는 남긴다', () => {
  for (const [said, left] of [['연락은 9900-0000으로 주세요', /9900/], ['+976 9900 0000', /9900/], ['88 00 00 00 이에요', /00/], ['생년월일 900101이에요', /900101/], ['90년 1월 2일생이에요', /90년|2일생/], ['주민번호 900101-1000000', /900101|1000000/], ['주민번호 900101-1******', /900101/], ['홍길동님이 받으세요', /길동/], ['홍길동 씨한테 보내 주세요', /길동/], ['안녕하세요 홍길동입니다', /길동/], ['보기로 123번길 4-5로 보내 주세요', /4-5/], ['보기마을 5단지 505-1203이요', /505|1203/], ['보기아파트 101동 1202로 보내 주세요', /1202/]]) assert.doesNotMatch(maskSaid(said), left, said);
  for (const said of ['명함 200-300-500장 값이 각각 얼마예요', '책갈피 100 200 300 장 값 알려 주세요', '상자 600-400-1800 크기로요', '엽서 8000-9000장이요', '80 85 90 95 한 장씩이요', '비닐로 200입니다', '아파트 9층인데 승강기가 없어요']) assert.equal(maskSaid(said), said);
});

test('주민등록번호나 여권번호가 든 글은 가려서도 보내지 않는다', async () => {
  const canon = { pricing: '축하 화분 23,000원' }, never = () => assert.fail('보내지 않아야 한다');
  for (const said of ['축하 화분 2개요. 900101-1000000 홍길동', '축하 화분 2개요. 주민번호 900101 1000000', '축하 화분 2개요. 외국인등록번호 900101-5******', '축하 화분 2개요. 여권번호 M00000000이에요', '축하 화분 2개요. 여권 M000A0000']) {
    const note = { said, stop: null, change: false, counts: [2], unread: [], maybe: {}, fields: { item: '', price: null, count: 2, date: '', time: '' } };
    assert.ok(await readAsk(note, canon, { send: never }) === note, said);
  }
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
  assert.deepEqual(sent, [[{ store: '동네 꽃집', rows: ['축하 화분 = 23,000원', '손글씨 카드 1개당 1,300원 추가 (개수마다)'], doc: '축하 화분 2개요. [가림] [가림]입니다' }, { signal }]]);
  assert.deepEqual([read.fields.price, read.fields.count, read.read.won], [23000, 2, 46000]);
  const closed = async () => { throw Object.assign(new Error('CLOSED'), { code: 'CLOSED' }); };
  assert.ok(await readAsk(note, canon, { send: closed }) === note);
  assert.ok(await readAsk(note, canon, {}) === note);
  assert.ok(await readAsk(note, canon) === note);
  for (const got of [null, { ok: false, later: '2027-01-05T07:00:00Z' }, { ok: true }, { ok: true, answer: [] }]) assert.ok(await readAsk(note, canon, { send: async () => got }) === note);
  const never = () => assert.fail('보내지 않아야 한다');
  for (const other of [{ ...note, stop: '취소' }, { ...note, change: true }, { ...note, said: ' ' }, { ...note, said: 'ㅎㅎ' }, { ...note, said: '가'.repeat(LIMITS.said + 1) }, { ...note, said: 'a.kr '.repeat(LIMITS.said / 5) }]) assert.ok(await readAsk(other, canon, { send: never }) === other);
  for (const shop of [null, {}, { pricing: '문의 주세요' }, { pricing: Array.from({ length: LIMITS.rows + 1 }, (_, i) => `화분 ${i}번 12,300원`).join('\n') }]) assert.ok(await readAsk(note, shop, { send: never }) === note);
  assert.equal(await readAsk(null, canon, { send: never }), null);
});

/* 한 줄이 [값표, 손님 글, 고른 값 줄 [번호, 개수], 고른 규칙 줄 [번호, 횟수], 낼 값]이다. 낼 값이 null이면 사장님께 넘긴다 */
const ask = ([shop, said, picked, added = []], more) => total(tableOf(...[].concat(shop)), { lines: picked.map(([n, count = 1]) => ({ n, count })), rules: added.map(([n, times = 1]) => ({ n, times })), date: '', human: false }, said, { today: '2027-01-04', ...more });
const settle = (...rows) => assert.deepEqual(rows.map(row => `${row[1]} ${JSON.stringify(row[2])} → ${ask(row).won}`), rows.map(row => `${row[1]} ${JSON.stringify(row[2])} → ${row[4]}`));

test('값에 포함이라고 적은 돈은 더하지 않고, 정가와 할인가를 나란히 적으면 할인가만 판다', () => {
  assert.deepEqual(rules('꽃상자 27,300원 (포장비 2,100원 포함)'), [['포장비 2,100원 포함', '조건만', null]]);
  settle(['꽃상자 27,300원 (포장비 2,100원 포함)', '꽃상자 하나 포장해 주세요', [[1]], [[2]], 27300]);
  for (const row of ['화분 정가 23,700원 할인가 19,300원', '화분 23,700원 할인가 19,300원', '화분 정상가 23,700원 / 할인가 19,300원']) {
    assert.deepEqual([lines(row), rules(row)], [[['화분', 19300]], []], row);
  }
  assert.deepEqual(lines('화분 할인가 19,300원 (정가 23,700원)').map(x => x[1]), [19300]);
  // 많이 살 때만 주는 할인가는 처음 값과 따로 둔다
  assert.deepEqual(lines('명함 200장 27,000원, 할인가 4,900원 (20장 이상)').map(x => x[1]), [27000, 4900]);
});

test('이름 없이 이은 「20장부터」 줄은 바로 위 상품을 많이 살 때의 값이다', () => {
  const towel = '수건 5,200원\n20장부터 4,700원';
  settle([towel, '수건 서른 장이요', [[2, 30]], [], 141000], [towel, '수건 서른 장이요', [[1, 30]], [], null], [towel, '수건 열 장이요', [[1, 10]], [], 52000], [towel, '수건 열 장이요', [[2, 10]], [], null]);
});

test('묶음 값이 더 싸면 낱개 값을 곱하지 않고, 하나 더 주는 상품은 덤이 붙는 수부터 여쭌다', () => {
  const balloon = '풍선 1개 1,100원\n풍선 10개 묶음 8,700원', bonus = '타르트 6,700원 1+1', banner = '현수막 10장 (장당) 11,300원\n현수막 30장 (장당) 9,700원';
  settle([balloon, '풍선 스무 개요', [[1, 20]], [], null], [balloon, '풍선 스무 개요', [[2, 2]], [], 17400], [balloon, '풍선 세 개요', [[1, 3]], [], 3300],
    [bonus, '타르트 두 개요', [[1, 2]], [], null], [bonus, '타르트 하나요', [[1]], [], 6700], [banner, '현수막 서른 장이요', [[2, 30]], [], 291000]);
});

test('재어서 파는 값은 손님이 말한 만큼만 셈하고, 말하지 않았으면 여쭌다', () => {
  const paper = '도배 평당 51,000원', beef = '한우 100g당 9,300원', film = '시트지 헤베당 35,700원', room = '연습실 1시간 31,000원';
  settle([paper, '도배 15평이요', [[1, 15]], [], 765000], [paper, '도배 15평이요', [[1]], [], null], [paper, '도배 얼마예요?', [[1]], [], null],
    [beef, '한우 600g이요', [[1, 6]], [], 55800], [beef, '한우 600g이요', [[1]], [], null], [film, '시트지 4헤베요', [[1, 4]], [], 142800], [film, '시트지 4헤베요', [[1]], [], null],
    [room, '연습실 2시부터 5시까지 쓸게요', [[1, 3]], [], 93000], [room, '연습실 2시부터 5시까지 쓸게요', [[1]], [], null]);
});

test('크기, 때, 사람, 등급을 돌려 말해도 반대쪽 줄로는 값을 내지 않는다', () => {
  const flower = '꽃다발 소 31,000원\n꽃다발 중 51,000원\n꽃다발 대 81,000원', pass = '수강권 평일 10,300원\n수강권 주말 15,300원', rent = '대여 오전 51,000원\n대여 오후 71,000원', cut = '커트 남성 18,300원\n커트 여성 25,300원', design = '디자인 일반 21,000원\n디자인 고급 41,000원';
  settle([flower, '작은 꽃다발 하나요', [[1]], [], 31000], [flower, '작은 꽃다발 하나요', [[3]], [], null], [flower, '꽃다발 중간 크기로 하나요', [[2]], [], 51000], [flower, '꽃다발 중간 크기로 하나요', [[1]], [], null],
    [flower, '꽃다발 하나 얼마예요? 크기도 알려 주세요', [[1]], [], null], [flower, '꽃다발 소 말고 중으로 하나요', [[2]], [], 51000], [flower, '꽃다발 소 말고 중으로 하나요', [[1]], [], null], [flower, '꽃다발 대는 너무 크고 중으로 하나요', [[3]], [], null],
    [pass, '토요일 수강권 하나요', [[2]], [], 15300], [pass, '토요일 수강권 하나요', [[1]], [], null], [rent, '저녁에 대여요', [[2]], [], 71000], [rent, '저녁에 대여요', [[1]], [], null],
    [cut, '남편 커트요', [[1]], [], 18300], [cut, '남편 커트요', [[2]], [], null], [design, '디자인 제일 저렴한 걸로요', [[1]], [], 21000], [design, '디자인 제일 저렴한 걸로요', [[2]], [], null]);
  // 「다음 주」라고만 했으면 AI가 토요일을 적어 와도 주말이라고 말한 것이 아니다. 검정 옷은 유색이고, 「저랑 아이」의 저는 어른이다
  const week = (said, date) => total(tableOf(pass), { lines: [{ n: 2, count: 1 }], rules: [], date, human: false }, said, { today: '2027-01-04' }).won;
  assert.deepEqual([week('다음 주에 수강권 하나요', '2027-01-16'), week('16일에 수강권 하나요', '2027-01-16')], [null, 15300]);
  const shirt = '반팔 백색 4,100원\n반팔 유색 5,100원', gate = '입장권 성인 12,300원\n입장권 아동 7,300원';
  settle([shirt, '검정 반팔 열 장이요', [[2, 10]], [], 51000], [shirt, '검정 반팔 열 장이요', [[1, 10]], [], null], [gate, '저랑 아이 입장권 하나씩이요', [[1], [2]], [], 19600], [gate, '아이 입장권 하나요', [[1]], [], null]);
  // 두 크기를 함께 산 손님의 「크게」는 다른 줄의 말이고, 표가 크기를 수로 풀어 두었으면 수로 말해도 된다
  const patch = '자수 소(7x7cm) 1,510원\n자수 대(B5 이내) 2,730원';
  settle([patch, '뒤는 크게, 앞은 작게 자수 30장이요', [[1, 30], [2, 30]], [], 127200], [patch, '무늬 자수 7센치로 30장이요', [[1, 30]], [], 45300], [patch, '무늬 자수 7센치로 30장이요', [[2, 30]], [], null]);
});

test('종류가 여럿인데 손님이 말하지 않았으면 하나를 짐작해 값을 내지 않는다', () => {
  const frame = '원목 액자 31,000원\n아크릴 액자 22,700원', plain = '기본 액자 21,000원\n아크릴 액자 22,700원';
  settle([frame, '안녕하세요, 액자 하나 내일 찾으러 갈게요. 얼마예요?', [[2]], [], null], [frame, '나무로 된 액자 하나요', [[1]], [], 31000], [frame, '아크릴 액자 하나요', [[2]], [], 22700], [plain, '액자 하나 얼마예요?', [[1]], [], 21000]);
});

test('두 줄의 개수를 서로 바꿔 고르면 값을 내지 않는다', () => {
  const cake = '케이크 1호 35,300원\n케이크 2호 45,300원\n초 1개 510원', tee = '티셔츠 S 12,300원\n티셔츠 L 14,300원', taste = '초코 케이크 30,300원\n딸기 케이크 35,300원';
  settle([cake, '1호 두 개랑 2호 한 개요', [[1, 2], [2, 1]], [], 115900], [cake, '1호 두 개랑 2호 한 개요', [[1, 1], [2, 2]], [], null], [cake, '2호 케이크 두 개랑 1호 케이크 한 개요', [[1, 2], [2, 1]], [], null],
    [cake, '케이크 2호 하나요, 초는 5개 주세요', [[2, 1], [3, 5]], [], 47850], [cake, '케이크 2호 하나요, 초는 5개 주세요', [[2, 5], [3, 1]], [], null], [cake, '케이크 두 개요, 1호랑 2호로', [[1, 1], [2, 1]], [], 80600],
    [tee, '티셔츠 S 3장 L 7장이요', [[1, 3], [2, 7]], [], 137000], [tee, '티셔츠 S 3장 L 7장이요', [[1, 7], [2, 3]], [], null], [tee, '티셔츠 열 장이요. S 3, L 7', [[1, 3], [2, 7]], [], 137000],
    [taste, '초코 케이크 두 개랑 딸기 케이크 한 개요', [[1, 2], [2, 1]], [], 95900], [taste, '초코 케이크 두 개랑 딸기 케이크 한 개요', [[1, 1], [2, 2]], [], null]);
});

test('사양하거나 다음으로 미룬 것은 더하지 않고, 또렷이 청한 추가금을 빠뜨리면 여쭌다', () => {
  const cake = '케이크 1호 35,300원\n레터링 추가 3,100원', cafe = '라떼 5,100원\n쿠키 3,100원';
  for (const no of ['레터링은 괜찮아요', '레터링은 다음에 할게요', '레터링은 취소할게요', '레터링은 안 하셔도 돼요']) settle([cake, `케이크 1호 하나요, ${no}`, [[1]], [[2]], null], [cake, `케이크 1호 하나요, ${no}`, [[1]], [], 35300]);
  settle([cake, '케이크 1호 하나에 레터링 해 주세요', [[1]], [[2]], 38400], [cake, '케이크 1호 하나에 레터링 해 주세요', [[1]], [], null],
    [cafe, '라떼 열 잔이요, 쿠키는 안 시킬게요', [[1, 10], [2, 10]], [], null], [cafe, '라떼 열 잔이요, 쿠키는 안 시킬게요', [[1, 10]], [], 51000]);
});

test('「재료비 별도」처럼 함께 낼 수 있는 돈은 넣지 않은 돈으로 알린다', () => {
  const later = (shop, n) => ask([shop, '원데이 클래스 한 명이요', [[n]]]).later;
  assert.deepEqual(later('원데이 클래스 45,300원 (재료비 10,100원 별도)', 1), [{ text: '원데이 클래스 재료비 10,100원 별도', won: 10100 }]);
  // 금액이 적혀 있지 않으면 비워 알린다
  assert.deepEqual(later('원데이 클래스 45,300원 (재료비 별도)', 1), [{ text: '재료비 별도', won: null }]);
  assert.equal(ask(['원데이 클래스 45,300원 (재료비 10,100원 별도)', '원데이 클래스 한 명이요', [[1]], [[2]]]).won, 55400);
  // 옆 상품에 적은 것은 알리지 않는다
  assert.deepEqual(ask(['원데이 클래스 45,300원 (재료비 별도)\n정규반 201,000원', '정규반 한 명이요', [[3]]]).later, []);
});

test('받을 날은 앱이 읽은 것이 먼저고, 며칠인지 모르면 준비 날짜가 있는 상품은 여쭌다', () => {
  const rice = ['답례 떡 1상자 13,700원', '답례 떡은 5일 전까지 주문해 주세요'], on = (said, date) => ask([rice, said, [[1]]], { date }).won;
  assert.deepEqual([on('내일 답례 떡 한 상자요', '2027-01-05'), on('내일 답례 떡 한 상자요'), on('20일에 답례 떡 한 상자요', '2027-01-20'), on('답례 떡 한 상자요')], [null, null, 13700, 13700]);
  // 「모레」라고만 했는데 AI가 다른 달을 적어 오면 쓰지 않는다
  const day = date => total(FLOWERS, { lines: pick(FLOWERS, ['축하 화분']), rules: [], date, human: false }, '축하 화분 하나 모레 찾으러 갈게요', { today: '2027-01-04' }).date;
  assert.deepEqual([day('2027-01-06'), day('2027-02-06')], ['2027-01-06', '']);
});

test('이름과 번호는 말끝과 적는 꼴이 달라도 토막까지 가리고, 수량과 날짜는 남긴다', () => {
  for (const [said, sent] of [
    ['성함 홍길동 연락처 010-0000-0000', '성함 [가림] 연락처 [가림]'], ['홍길동 (010-0000-0000)', '[가림] ([가림])'], ['010-0000-0000 (홍길동)', '[가림] ([가림])'], ['홍길동 031-000-0000', '[가림] [가림]'],
    ['이름은 홍길동고요 내일 갈게요', '이름은 [가림]고요 내일 갈게요'], ['이름이 홍길동인데 예약 확인이요', '이름이 [가림]인데 예약 확인이요'], ['예약자 홍길동요', '예약자 [가림]요'], ['수령인 - 홍길동', '수령인 - [가림]'], ['이름은 남궁길동이에요', '이름은 [가림]이에요'],
    ['010/0000/0000', '[가림]'], ['010·0000·0000', '[가림]'], ['O1O-0000-0000', '[가림]'], ['O1O-OOOO-OOOO', '[가림]'], ['abc골뱅이네이버닷컴', '[가림]'], ['인스타그램 abcd_efg 이요', '인스타그램 [가림] 이요'],
    ['카드 1111 2222 3333 4444', '카드 [가림]'], ['하나 000-000000-00000 로 환불이요', '하나 [가림] 로 환불이요'], ['기업 000-000000-00-000', '기업 [가림]'],
  ]) assert.equal(maskSaid(said), sent);
  for (const said of ['이름 전사돼요?', '이름은 빼고요 날짜만 넣어 주세요', '상품 이름은 꽃바구니예요', '예약자 추가요', '10 골뱅이 무침 주세요', '90 100 110 120 한 장씩이요', '12000 13000 14000 가운데요', '2027-01-16 2027-01-18 둘 중 하루요', '1000-2000-3000장 각각 얼마예요']) assert.equal(maskSaid(said), said);
});

test('요일마다 값이 다른 가게에서는 받는 날의 값과 추가금만 셈한다', () => {
  const photo = '가족사진 201,000원\n주말 가족사진 251,000원', extra = '가족사진 201,000원\n주말 촬영 31,000원 추가', on = (shop, said, date, picks, uses) => ask([shop, said, picks, uses], { date }).won;
  // 2027-01-09는 토요일, 2027-01-12는 화요일이다
  assert.deepEqual([on(photo, '9일에 가족사진 될까요?', '2027-01-09', [[2]]), on(photo, '9일에 가족사진 될까요?', '2027-01-09', [[1]]), on(photo, '12일에 가족사진 될까요?', '2027-01-12', [[1]]), on(photo, '12일에 가족사진 될까요?', '2027-01-12', [[2]])], [251000, null, 201000, null]);
  assert.deepEqual([on(extra, '9일에 가족사진 될까요?', '2027-01-09', [[1]], [[2]]), on(extra, '9일에 가족사진 될까요?', '2027-01-09', [[1]]), on(extra, '12일에 가족사진 될까요?', '2027-01-12', [[1]], [[2]])], [232000, null, null]);
  // 받는 날을 말하지 않은 손님에게는 주말에 더 받을 돈을 알려 준다
  assert.deepEqual(ask([extra, '가족사진 하나 얼마예요?', [[1]]]).later, [{ text: '주말 촬영 31,000원 추가', won: 31000 }]);
  // 「설날당일」, 「설에」처럼 붙여 쓴 말도 쉬는 날이고, 「설명」이나 「설날 지나고」는 아니다
  const walk = '산책 60분 30,300원\n공휴일 5,100원 추가';
  settle([walk, '설날당일에 산책 60분 한 번이요', [[1]], [[2]], 35400], [walk, '설에 산책 60분 한 번이요', [[1]], [[2]], 35400], [walk, '설에 산책 60분 한 번이요', [[1]], [], null], [walk, '설날 지나고 산책 60분 한 번이요', [[1]], [[2]], null], [walk, '설명 좀 해 주세요, 산책 60분 한 번이요', [[1]], [], 30300]);
  const pass = '수강권 평일 10,300원\n수강권 주말 15,300원';
  settle([pass, '수강권 평일은 안 되고 주말이요', [[2]], [], 15300], [pass, '수강권 평일은 안 되고 주말이요', [[1]], [], null], [pass, '수강권 평일은 못 가요', [[1]], [], null], [pass, '수강권 주말은 안 되나요?', [[2]], [], 15300]);
});

test('할인과 부가세, 이미 든 돈, 많이 살 때의 값은 적는 꼴이 달라도 같은 뜻으로 읽는다', () => {
  for (const shop of ['화분 19,300원 (정가 23,300원)', '화분 23,300원 세일 19,300원', '화분 23,300원 오픈 이벤트가 19,300원', '화분 원래 23,300원인데 지금 19,300원', '화분 시중가 23,300원 우리 가게 19,300원']) settle([shop, '화분 하나 얼마예요?', [[1]], [], 19300]);
  // 회원가는 회원이라고 한 손님에게만 낸다
  settle(['화분 회원가 19,300원 (정가 23,300원)', '화분 하나 얼마예요?', [[1]], [], null], ['화분 회원가 19,300원 (정가 23,300원)', '회원이에요. 화분 하나 얼마예요?', [[1]], [], 19300]);
  for (const tax of ['부가세는 포함되어 있지 않습니다', '부가세 포함 안 됨', '+VAT', 'V.A.T 별도', '세금 별도', '부가세가 붙습니다']) settle([`이름표 9,300원\n${tax}`, '이름표 하나요', [[1]], [], 10230]);
  for (const tax of ['부가세 포함', '세금계산서 발행 가능', '세금계산서 별도 문의']) settle([`이름표 9,300원\n${tax}`, '이름표 하나요', [[1]], [], 9300]);
  for (const held of ['\n포장비 2,100원은 상품 값에 포함', ' (선물포장 2,100원 상당 무료)', ' (포함: 포장비 2,100원)', '\n포장비(2,100원) 포함']) assert.equal(rules(`꽃상자 27,300원${held}`).some(([, effect, amount]) => effect !== EFFECTS.at(-1) && amount), false, held);
  for (const tier of ['20장 이상이면 개당 4,700원', '20장 이상 구매하시면 장당 4,700원에 드려요', '스무 장부터 4,700원', '20장↑ 4,700원', '\n20장 이상 4,700원']) settle([`수건 5,300원\n${tier}`, '수건 60장이요', [[1, 60]], [], null], [`수건 5,300원\n${tier}`, '수건 60장이요', [[2, 60]], [], 282000], [`수건 5,300원\n${tier}`, '수건 10장이요', [[1, 10]], [], 53000]);
});

test('사양하는 말과 달라는 말을 가려 듣고, 돌려 말한 이름과 개수의 짝을 맞춘다', () => {
  const cake = '케이크 1호 35,300원\n레터링 추가 3,100원', cafe = '라떼 5,100원\n쿠키 3,100원';
  for (const no of ['레터링은 뺄게요', '레터링은 하지 않을게요', '레터링 넣지 말아 주세요', '레터링은 이번엔 안 해요', '레터링은 굳이 안 해도 돼요', '레터링은 빼는 걸로요']) settle([cake, `케이크 1호 하나요, ${no}`, [[1]], [[2]], null], [cake, `케이크 1호 하나요, ${no}`, [[1]], [], 35300]);
  for (const yes of ['레터링 하려고요', '레터링도 부탁드려요', '레터링 예쁘게 해 주세요']) settle([cake, `케이크 1호 하나요, ${yes}`, [[1]], [[2]], 38400]);
  settle([cake, '케이크 1호 하나 너무 달지 않게 부탁드려요', [[1]], [], 35300], [cafe, '라떼 하나요, 쿠키는 주문하지 않을게요', [[1], [2]], [], null]);
  const bunch = '꽃다발 소 30,300원\n꽃다발 대 80,300원', gate = '입장권 성인 12,300원\n입장권 아동 7,300원', tee = '티셔츠 흰색 9,300원\n티셔츠 검정 12,300원', round = '케이크 1호 35,300원\n케이크 2호 45,300원';
  for (const [shop, said, sum] of [[bunch, '작은 꽃다발 두 개랑 큰 꽃다발 하나요', 140900], [bunch, '꽃다발 큰 거 하나랑 작은 거 두 개요', 140900], [gate, '입장권 어른 둘 아이 하나요', 31900], [tee, '티셔츠 흰 거 두 장 검은 거 한 장', 30900], [round, '케이크 두 개는 1호 한 개는 2호로요', 115900]]) settle([shop, said, [[1, 2], [2, 1]], [], sum], [shop, said, [[1, 1], [2, 2]], [], null]);
  settle([bunch, '꽃다발 큰 거 말고 작은 거요', [[2]], [], null], [bunch, '꽃다발 큰 거 말고 작은 거요', [[1]], [], 30300]);
});

test('묶음과 단위로 파는 줄은 손님이 말한 만큼의 몇 배인지까지 본다', () => {
  for (const pack of ['비누 3개입 12,000원', '비누 세트(3개) 12,000원', '비누 3구 세트 12,000원', '3개 12,000원', '비누 3+1 12,000원']) settle([`비누 5,100원\n${pack}`, '비누 여섯 개요', [[1, 6]], [], null], [`비누 5,100원\n${pack}`, '비누 두 개요', [[1, 2]], [], 10200]);
  settle(['수업 1회 30,300원\n10회권 251,000원', '수업 열 번 받을게요', [[1, 10]], [], null], ['수업 1회 30,300원\n10회권 251,000원', '10회권이요', [[2]], [], 251000]);
  for (const [shop, said, count, sum] of [['고기 100g 9,100원', '고기 600g이요', 6, 54600], ['김치 1kg 12,100원', '김치 5키로요', 5, 60500], ['시트지 1㎡ 35,100원', '시트지 4㎡요', 4, 140400], ['원단 1마당 6,100원', '원단 다섯 마요', 5, 30500], ['떡 한 말 60,100원', '떡 두 말이요', 2, 120200], ['대여 1일 20,100원', '대여 3일이요', 3, 60300], ['펜션 1박 90,100원', '펜션 금요일부터 일요일까지요', 2, 180200]]) settle([shop, said, [[1]], [], null], [shop, said, [[1, count]], [], sum]);
  // 가로와 세로를 말하고 두 장을 산 손님은 넓이의 두 배다
  settle(['유리 시트 1㎡당 9,100원', '가로 3미터 세로 2미터 유리 두 장이요', [[1, 6]], [], null], ['유리 시트 1㎡당 9,100원', '가로 3미터 세로 2미터 유리 두 장이요', [[1, 12]], [], 109200]);
  for (const [shop, said, count, sum] of [['도시락 8,100원', '도시락 30인분이요', 30, 243000], ['도시락 8,100원', '30인분 도시락이요', 30, 243000], ['장미 5,100원', '장미 백 송이요', 100, 510000], ['빵 3,100원', '빵 5ea요', 5, 15500], ['빵 3,100원', '빵 x 5', 5, 15500], ['연필 1,100원', '연필 두 다스요', 24, 26400]]) settle([shop, said, [[1]], [], null], [shop, said, [[1, count]], [], sum]);
  for (const said of ['빵 30여 개요', '빵 여남은 개요', '빵 여러 개 주세요']) settle(['빵 3,100원', said, [[1]], [], null], ['빵 3,100원', said, [[1, 30]], [], null]);
});

test('어느 종류인지 말하지 않은 말과 준비 날짜, 따로 받는 돈은 적는 꼴이 달라도 알아듣는다', () => {
  const cake = '초코 케이크 30,300원\n딸기 케이크 35,300원';
  for (const said of ['케이크 예쁜 걸로 하나요', '아이가 먹을 케이크 하나요', '케이크 안 단 걸로요', '케이크 아무거나요']) settle([cake, said, [[1]], [], null]);
  settle([cake, '초코 케이크 예쁜 걸로 하나요', [[1]], [], 30300]);
  const soon = rule => ask([`케이크 35,300원\n${rule}`, '케이크 하나 오늘 찾으러 갈게요', [[1]]]).won;
  for (const rule of ['제작 기간 3일', '제작에 3일 걸려요', '주문 후 3일 소요', '예약은 3일 전까지', '이틀 전까지 주문', '전날까지 예약', '일주일 전 예약', '2주 전 예약 필수']) assert.equal(soon(rule), null, rule);
  for (const rule of ['배송은 2~3일 소요', '환불은 3일 전까지', '3일 전 취소 시 전액 환불', '냉장 3일 보관']) assert.equal(soon(rule), 35300, rule);
  for (const [apart, won] of [['디자인비 별도', null], ['시안 비용은 따로 받습니다', null], ['출장비가 추가됩니다', null], ['재료비 10,100원 추가', 10100], ['재료비 불포함', null]]) assert.deepEqual(ask([`이름표 9,300원\n${apart}`, '이름표 하나요', [[1]]]).later.map(x => x.won), [won], apart);
});

test('말끝과 나누는 표시가 달라도 이름과 번호를 가리고, 띄어 말한 크기는 남긴다', () => {
  for (const [said, sent] of [
    ['이름은 홍길동에요', '이름은 [가림]에요'], ['이름은 홍길동으로 예약할게요', '이름은 [가림]으로 예약할게요'], ['홍길동이고 010-0000-0000', '[가림]이고 [가림]'], ['입금은 홍길동으로 했어요', '입금은 [가림]으로 했어요'],
    ['010:0000:0000', '[가림]'], ['010,0000,0000', '[가림]'], ['카드 1111/2222/3333/4444', '카드 [가림]'], ['abcd 골뱅이 example.com', '[가림]'], ['abcd(at)example.com', '[가림]'],
  ]) assert.equal(maskSaid(said), sent);
  for (const said of ['합판 1200 2400 18 한 장이요', '주문은 장미꽃으로 할게요', '입금은 카드로 할게요', '선물용이고 두 개요', '100/200/300장 견적이요', '시트지 4㎡요']) assert.equal(maskSaid(said), said);
});

test('몇 장에 더하는지 적혀 있지 않은 돈과 덤 행사, 여럿이 먹을 도시락은 하나로 셈하지 않는다', () => {
  const shirt = '티셔츠 5,300원\n인쇄 1곳당 3,100원 추가', clear = '티셔츠 5,300원\n인쇄 1곳 장당 3,100원 추가', ring = '반지 30,300원\n각인 글자당 510원 추가';
  for (const times of [1, 20]) settle([shirt, '티셔츠 20장에 앞면 인쇄요', [[1, 20]], [[2, times]], null]);
  settle([shirt, '티셔츠 하나에 앞면 인쇄요', [[1]], [[2]], 8400], [clear, '티셔츠 20장에 앞면 인쇄요', [[1, 20]], [[2, 20]], 168000], [ring, '반지 하나에 이니셜 세 글자 각인이요', [[1]], [[2, 3]], 31830], [ring, '반지 두 개에 이니셜 세 글자 각인이요', [[1, 2]], [[2, 3]], null]);
  const tart = '타르트 4,100원\n타르트 2+1 행사\n쿠키 2,100원';
  settle([tart, '타르트 세 개요', [[1, 3]], [], null], [tart, '타르트 두 개요', [[1, 2]], [], 8200], [tart, '쿠키 세 개요', [[3, 3]], [], 6300]);
  settle(['도시락 8,100원', '도시락 스무 명 먹을 거요', [[1]], [], null], ['도시락 8,100원', '도시락 두 개요, 저녁에 두 명이 먹을 거예요', [[1, 2]], [], 16200], ['케이크 35,300원', '네 명이 먹을 케이크 하나요', [[1]], [], 35300]);
});

test('돈이 아닌 수와 번호, 덧붙인 말은 이름과 값을 가르지 않고, 줄로 나눈 크기는 윗상품에 잇는다', () => {
  const lines = (pricing, products = '') => tableOf(pricing, products).lines.map(x => [x.text, x.won]);
  assert.deepEqual([lines('탁자 1200 원형 351,000원'), lines('도예 레벨1 원데이 수업 61,000원'), lines('게임 코인 1만 9,100원', '게임 코인 1만').filter(x => x[1] !== null)], [[['탁자 1200 원형', 351000]], [['도예 레벨1 원데이 수업', 61000]], []]);
  assert.deepEqual(lines('꽃묶음 소 31,000원\n중 51,000원\n대 71,000원\n화환 101,000원', '꽃묶음, 화환'), [['꽃묶음 소', 31000], ['꽃묶음 중', 51000], ['꽃묶음 대', 71000], ['화환', 101000]]);
  assert.deepEqual(lines('밤 케이크 42,000원\n2호 52,000원\n답례 쿠키 3,100원'), [['밤 케이크', 42000], ['밤 케이크 2호', 52000], ['답례 쿠키', 3100]]);
  assert.deepEqual(lines('밤 케이크 1호 (15cm) 58,000원\n2호 (18cm) 76,000원\n상자 포함\n3호 (21cm) 98,000원'), [['밤 케이크 1호 (15cm)', 58000], ['밤 케이크 2호 (18cm)', 76000], ['밤 케이크 3호 (21cm)', 98000]]);
  assert.deepEqual(lines('① 유자차 세트 18,100원\n② 쿠키 상자 12,300원'), [['유자차 세트', 18100], ['쿠키 상자', 12300]]);
  assert.deepEqual(lines('유자차 세트\n※ 3일 전 예약\n2구 18,100원\n4구 34,200원'), [['유자차 세트 2구', 18100], ['유자차 세트 4구', 34200]]);
  // 값 바로 뒤에 붙은 「원컬러」, 「원목」은 다음 상품의 이름이고, 「장당 8원」도 값이다
  assert.deepEqual([lines('커트 20,100원컬러 50,200원'), lines('정규반 4주 35,100 원목 도마 만들기 8,200'), lines('커트 20,100원 / 펌 80,200원'), lines('전단지 장당 8원')], [[['커트', 20100], ['컬러', 50200]], [['정규반 4주', 35100], ['원목 도마 만들기', 8200]], [['커트', 20100], ['펌', 80200]], [['전단지 장당', 8]]]);
  // 상품 칸의 값 줄은 가격 칸과 크기와 값이 같아도 남고, 「조식 포함」 아래에서 같은 크기가 다시 나오면 다른 상품이다. 추가금 이름에 번호가 붙어도 돈을 잇는다
  assert.deepEqual(lines('꽃묶음 소 31,000원\n꽃묶음 대 51,000원', '화분\n소 31,000원\n대 45,000원'), [['꽃묶음 소', 31000], ['꽃묶음 대', 51000], ['화분 소', 31000], ['화분 대', 45000]]);
  assert.deepEqual(lines('큰방 1박 81,000원\n2박 151,000원\n조식 포함\n1박 95,000원').at(-1), ['조식 포함 1박', 95000]);
  settle(['화분 23,100원\n1. 리본\n+1,700원', '화분 하나 리본 달아 주세요', [[1]], [[2]], 24800]);
});

test('손님이 말한 맛, 이름, 수가 고른 줄의 것이 아니면 크기만 맞아도 셈하지 않는다', () => {
  const cake = '앙금 케이크 1호 58,000원\n2호 76,000원\n답례 쿠키 3,100원', chestnut = cake.replace('앙금', '밤'), one = '초 1,100원\n꽃 30,200원\n컵 5,300원', fam = '가족사진 4인 250,000원\n가족사진 1인 30,300원', two = '딸기 케이크 42,100원\n딸기 케이크 2호 52,300원', care = '돌봄 30분 12,000원\n돌봄 60분 21,000원';
  for (const [shop, said, n, want] of [
    [cake, '2호 하나 주문할게요', 2, 76000], [cake, '떡케이크 2호 하나요', 2, 76000], [cake, '초코 말고 앙금 케이크 2호요', 2, 76000], [cake, '2호 하나요. 레터링은 "초코야 생일 축하해"로 해 주세요', 2, 76000], [cake, '2호 하나요, 당근마켓 보고 연락드려요', 2, 76000], [cake, '2호 하나 주문할게요. 늦게 답해 사과드려요', 2, 76000],
    [cake, '초코 케이크 2호 하나 주세요', 2, null], [cake, '2호 하나요, 맛은 초코요', 2, null], [cake, '2호 하나요\n종류: 초코', 2, null], [chestnut, '밤 케이크 2호 하나요', 2, 76000], [chestnut, '2호 하나요, 맛은 초코요', 2, null],
    // 한 글자 이름은 손님이 그 말을 했어야 한다. 「양초」는 초이고 「종이컵」은 다른 물건이다. 파는 것이 짐 하나뿐이면 말하지 않아도 안다
    [one, '초 하나 주세요', 1, 1100], [one, '양초 하나 주세요', 1, 1100], [one, '컵 하나요', 3, 5300], [one, '꽃 하나 주세요', 1, null], [one, '종이컵 하나 주세요', 3, null], [one, '장미 한 송이요', 2, null], ['짐 7,100원\n큰 짐 9,100원', '하나 맡길게요', 1, 7100], ['커트 20,100원\n펌 80,200원', '파마 하려고요 얼마예요?', 2, 80200], ['커트 20,100원\n펌 80,200원', '펌 하나 예약할게요', 1, null],
    // 「하나」는 산 개수지 「1인」이 아니고, 「1시간」은 「60분」이다
    [fam, '가족사진 4인 하나 예약할게요', 1, 250000], [fam, '가족사진 4인 하나 예약할게요', 2, null], [fam, '가족사진 1인 하나요', 2, 30300], [care, '돌봄 1시간 한 번이요. 산책은 30분이면 돼요', 2, 21000], [care, '돌봄 30분 한 번이요', 2, null],
    [two, '딸기 케이크 하나 주세요', 1, 42100], [two, '딸기 케이크 하나 주세요', 2, null], [two, '딸기 케이크 2호 하나 주세요', 2, 52300], [two, '딸기로 2호 하나요', 1, null],
  ]) assert.equal(won(shop, said, [[n, 1]]), want, `${said} → ${n}`);
});

test('한 글자 이름과 횟수는 흔한 다른 말로 불러도 알아듣고, 다른 시술과 다른 물건에는 값을 내지 않는다', () => {
  const perm = '커트 20,100원\n펌 80,200원', cut = '컷 20,100원\n펌 80,200원', wave = '커트 20,100원\n파마 80,200원', small = '초 1,100원\n꽃 30,200원\n컵 5,300원', nail = '손 젤 40,100원\n발 젤 50,200원\n케어 20,300원', month = '월 4회 100,100원\n월 8회 180,200원\n체험 수업 20,300원';
  settle([wave, '파마 예약할게요', [[1]], [], null], [wave, '파마 예약할게요', [[2]], [], 80200], ['파마 80,200원\n매직 100,300원', '파마 하나요', [[2]], [], null], [perm, '펌할게요', [[2]], [], 80200], [perm, '파마할 건데 얼마예요?', [[2]], [], 80200], [cut, '커트 예약할게요', [[1]], [], 20100], [cut, '컷트 하나요', [[1]], [], 20100],
    [small, '초하나 주세요', [[1]], [], 1100], [small, '꽃주문할게요', [[2]], [], 30200], ['빵 3,100원\n잼 5,200원', '빵하나 잼하나요', [[1], [2]], [], 8300], [nail, '손톱 젤네일 예약이요', [[1]], [], 40100], [nail, '패디 하나요', [[2]], [], 50200], [nail, '손 젤 하나요', [[2]], [], null],
    [month, '한 달에 8번 다닐게요', [[2]], [], 180200], ['주 1회 80,100원\n주 2회 150,200원\n1일 체험 15,300원', '일주일에 두 번 다닐게요', [[2]], [], 150200], ['1회 60,100원\n총 10회 500,200원', '10회권 등록할게요', [[2]], [], 500200]);
});

test('맛과 재질은 손님이 골라 말한 것만 듣고, 값표에 없는 맛이면 셈하지 않는다', () => {
  const cake = '앙금 케이크 1호 58,100원\n2호 76,200원\n답례 쿠키 3,300원', rice = '앙금 떡케이크 1호 45,100원\n앙금 떡케이크 2호 60,200원\n시트 맛은 초코, 딸기, 단호박 중에 고르시면 돼요', frame = '원목 액자 A4 25,100원\n원목 액자 A3 35,200원';
  const two = (shop, won, ...said) => settle(...said.map(x => [shop, x, [[2]], [], won]));
  two(cake, null, '2호 하나요, 맛은 레드벨벳이요', '맛은 쑥으로 2호 하나요', '얼그레이맛 2호 하나요', '2호 하나 레터링 없이 초코맛으로요', '이름은 김보리고 초코맛 2호 하나요', '당근 케이크 2호 하나요', '앙금 케이크 2호 하나요. 초코로 해 주세요', '2호 하나인데 딸기로 될까요?');
  two(cake, 76200, '2호 하나요, 레터링은 "초코야 생일 축하해"로요', '2호 하나 주문할게요. 초코로 글씨 써 주세요', '당근에 올리신 글 보고 연락드려요. 2호 하나 주문할게요', '지난번에 딸기 케이크 맛있게 먹었어요. 2호 하나요', '2호 하나요. 커피랑 먹을 거예요', '2호 하나요, 맛은 사장님 추천으로요', '2호 하나요, 맛은 최고예요', '2호 하나요, 맛은 덜 달게요', '2호 하나요, 맛은 앙금으로요');
  two(rice, 60200, '2호 하나 주문할게요. 초코로 해 주세요', '2호 하나요, 맛은 딸기요'); two(rice, null, '2호 하나요, 맛은 말차요');
  settle(['아메리카노 3,100원\n카페라떼 4,200원', '지난번에 커피 맛있게 마셨어요. 아메리카노 하나 주문할게요', [[1]], [], 3100], [frame, 'A4 하나요. 창틀은 나무예요', [[1]], [], 25100], [frame, 'A4 아크릴로 하나 부탁드려요', [[1]], [], null], ['꽃다발 소 35,100원\n장미 꽃다발 대 55,200원', '튤립으로 큰 꽃다발 하나 주문할게요', [[2]], [], null]);
});

test('붙여 쓴 값과 크기 뒤의 「원형」, 번호를 붙인 크기, 배송 조건을 상품의 값과 가른다', () => {
  const lines = (pricing, products = '') => tableOf(pricing, products).lines.map(x => [x.text, x.won]), sizes = [['꽃묶음 소', 31000], ['꽃묶음 중', 51000], ['꽃묶음 대', 71000]];
  assert.deepEqual([lines('엽서 1,500원목걸이 9,500원'), lines('연필 500원칼라펜 1,500원'), lines('셔츠 15,000 원피스 35,000원'), lines('정규반 4,500 원목 도마 만들기 9,900')], [[['엽서', 1500], ['목걸이', 9500]], [['연필', 500], ['칼라펜', 1500]], [['셔츠', 15000], ['원피스', 35000]], [['정규반', 4500], ['원목 도마 만들기', 9900]]]);
  assert.deepEqual(['탁자 3000 원형 450,000원', '식탁 3,000 원목 650,000원', '배너 1500 원단 41,000원', '도예 레벨1 원 데이 수업 61,000원'].map(t => lines(t).map(x => x[1])), [[450000], [650000], [41000], [61000]]);
  for (const t of ['1. 꽃묶음 소 31,000원\n2. 중 51,000원\n3. 대 71,000원', '① 꽃묶음 소 31,000원\n② 중 51,000원\n③ 대 71,000원', '꽃묶음 소 31,000원\n포장 포함\n중 51,000원\n카드 증정\n대 71,000원']) assert.deepEqual(lines(t), sizes, t);
  assert.deepEqual(lines('꽃묶음 3만원 이상 배송비 무료', '꽃묶음 3만원\n선물상자 9,100원'), [['꽃묶음', 30000], ['선물상자', 9100]]);
  settle(...['① 리본', '상품명: 리본', '리본'].map(t => ['화분 23,100원\n' + t + '\n+1,700원', '화분 하나 리본 달아 주세요', [[1]], [[2]], 24800]));
});

test('물린 것, 품절인 맛, 함께 고른 다른 물건의 맛, 값표에 없는 크기에는 값을 내지 않는다', () => {
  const cake = '앙금 케이크 1호 45,100원\n2호 65,300원\n답례 쿠키 3,400원', both = '앙금 케이크 1호 45,100원\n2호 65,300원\n초코 쿠키 3,200원', berry = '딸기 케이크 42,100원\n2호 52,300원', fruit = '배 3,500원\n감 1,600원\n밤 5,200원', small = '꽃 35,100원\n초 1,100원\n컵 5,300원', nail = '손 젤 41,000원\n발 젤 57,000원';
  const two = (shop, won, ...said) => settle(...said.map(x => [shop, x, [[2]], [], won]));
  settle([small, '초 없이 꽃 하나요', [[2]], [], null], [small, '초 없이 꽃 하나요', [[1]], [], 35100], [small, '꽃 하나 주문해요. 컵은 필요 없어요', [[1], [3]], [], null], [small, '초 하나 꽃 하나요', [[1], [2]], [], 36200],
    [fruit, '배 하나요', [[1]], [], 3500], [fruit, '배 하나요', [[2]], [], null], [fruit, '밤에 찾을게요. 감 하나요', [[2]], [], 1600], [nail, '젤네일 하고 싶어요', [[1]], [], null], [nail, '손 젤 하나요', [[1]], [], 41000],
    [berry, '딸기 케이크 3호 하나요', [[1]], [], null], [berry, '딸기 케이크 하나랑 2호 하나요', [[1], [2]], [], 94400], [both, '초코 케이크 2호 하나랑 초코 쿠키 하나요', [[2], [3]], [], null], [both, '앙금 케이크 2호 하나, 쿠키는 초코로 하나요', [[2], [3]], [], 68500], ['초코 마카롱 2,500원\n딸기 마카롱 2,700원', '초코 두 개 딸기 하나요', [[1, 2], [2]], [], 7700]);
  two(cake + '\n초코는 품절입니다', null, '2호 하나요. 맛은 초코요'); two(cake + '\n쿠키 맛은 초코, 딸기 중 선택', null, '초코 케이크 2호 하나요'); two(cake + '\n케이크 맛은 앙금, 초코 중 선택', 65300, '초코 케이크 2호 하나요');
  two(cake, null, '2호 하나요. 맛은 "초코"로 해 주세요', '케이크 2호 하나요. 맛은 앙금이랑 초코 반반이요', '앙금 케이크 1호랑 초코 케이크 2호요', '앙금 케이크 말고 초코 케이크로 2호 하나요', '앙금 케이크 2호 하나요. 이번엔 초코로 해 주세요', '앙금 케이크 2호 하나요, 생크림으로 해 주세요', '2호 하나요. 맛은 그대로 초코로 해 주세요');
  two(cake, 65300, '2호 하나요. 문구는 "초코"로 해 주세요', '앙금 케이크 2호 하나요. 맛은 그대로 해주세요', '앙금 케이크 2호 하나요. 맛은 그대로 준비 부탁드려요', '앙금 케이크 2호 하나요. 맛은 그때처럼요', '초코 말고 앙금 케이크 2호 하나요', '앙금 케이크 2호 하나요. 밥맛 하나는 좋은 아이예요');
  settle(['마카롱 1개 2,500원', '마카롱 초코맛 3개요', [[1, 3]], [], 7500], ['레터링 케이크 1호 45,100원\n2호 65,300원', '레터링 케이크 2호 초코로 하나요', [[2]], [], 65300]);
});

test('지금 팔지 않는다고 적어 둔 상품에는 값을 내지 않고, 때가 되면 마감한다는 안내나 다른 상품의 품절에는 걸리지 않는다', () => {
  const said = '앙금 케이크 2호 하나요', row = '앙금 케이크 2호 65,300원', side = '\n초코 케이크 2호 61,200원', one = (won, ...shops) => settle(...shops.map(shop => [shop, said, [[1]], [], won]));
  one(null, ...[' (품절)', ' 품절', ' - 일시품절', ' SOLD OUT', ' (판매 중지)', ' (예약 마감)', ' (주문 불가)', ' (재입고 예정)', ' (1월부터 판매)', '\n품절'].map(t => row + t + side), '[품절] ' + row + side);
  one(null, ...['앙금 케이크는 품절입니다', '현재 앙금 케이크는 판매하지 않습니다', '앙금 케이크는 안 팝니다', '앙금 케이크와 초코 케이크는 품절입니다', '2호는 당분간 받지 않습니다'].map(t => row + '\n' + t));
  one(65300, ...['초코 케이크는 품절입니다', '앙금 케이크 3호는 품절입니다', '품절 시 다른 상품으로 바꿔 드립니다', '조기 품절될 수 있습니다', '주문 마감 오후 5시', '앙금 케이크는 3일 전 예약 마감', '재료 소진 시 마감합니다', '현재 주차 불가', '일요일은 쉽니다', '낱개는 판매하지 않습니다'].map(t => row + '\n' + t), row + ' (품절 임박)', row + ' (당일 취소 불가)', row + side + ' (품절)');
  settle(['마카롱 2,500원 (초코맛 품절)', '초코 마카롱 하나요', [[1]], [], null], ['마카롱 2,500원 (초코맛 품절)', '마카롱 하나요', [[1]], [], 2500], ['송편 1팩 8,000원 (낱개 판매 안 함)', '송편 1팩 하나요', [[1]], [], 8000]);
  const shut = tableOf(row + '\n24일, 25일 예약 마감되었습니다'), on = date => total(shut, { lines: [{ n: 1, count: 1 }], rules: [], date, human: false }, `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일에 ${said}`, { today: '2027-02-20', date }).won;
  assert.deepEqual([on('2027-02-24'), on('2027-02-26')], [null, 65300]);
});

test('많이 시키면 값이 달라진다고만 적은 안내에 드는 주문은 한 개 값을 곱하지 않고 여쭌다', () => {
  const shirt = '티셔츠 1장 12,300원\n', order = (n, won, ...notes) => settle(...notes.map(t => [shirt + t, `티셔츠 ${n}장이요`, [[1, n]], [], won]));
  order(50, null, '대량 주문은 문의 주세요', '대량 주문 할인', '30장 이상 할인', '30장 이상은 별도 협의', '서른 장 이상은 할인됩니다', '30장 이상은 단가가 내려갑니다', '30장 이상 도매가 적용', '수량별 단가 상이', '묶음 할인 있음', '단체 주문은 별도 문의', '도매는 문의 주세요');
  order(50, 615000, '대량 할인 불가', '수량 할인은 하지 않습니다', '30장 이상 무료배송', '30장 이상이면 제작에 2주 걸려요', '최소 10장 이상 주문', '100장 이상은 문의 주세요', '재방문 할인', '배송비는 30장 이상 별도 협의', '30장 이상 로고 인쇄 무료', '수정 3회 이상은 별도 문의', '모자 1개 9,100원\n모자 대량 주문은 문의 주세요');
  order(12, 147600, '대량 주문은 문의 주세요', '30장 이상 할인');
  settle(['티셔츠 1장 12,300원\n단체 티셔츠 1장 9,200원\n단체 주문은 20장 이상, 문의 주세요', '단체 티셔츠 50장이요', [[2, 50]], [], 460000], ['가족사진 1인당 51,000원\n5인 이상 할인', '가족사진 6명이요', [[1, 6]], [], null], ['가족사진 1인당 51,000원\n5인 이상 할인', '가족사진 4명이요', [[1, 4]], [], 204000]);
});

test('달, 박, 시간, 회, 평, 무게로 적은 문턱은 손님이 산 만큼에 맞아야 한다', () => {
  // 고르지 않았으면 여쭙고, 들지 않는데 골랐으면 깎지 않는다
  const both = (shop, many, few, count, full, cut) => settle([shop, many, [[1, count]], [], null], [shop, many, [[1, count]], [[2]], cut], [shop, few, [[1]], [], full], [shop, few, [[1]], [[2]], null]);
  both('정규반 월 120,000원\n3개월 이상 등록 시 10% 할인', '정규반 석 달 등록할게요', '정규반 한 달 등록할게요', 3, 120000, 324000);
  both('펜션 1박 100,000원\n2박 이상 10% 할인', '펜션 3박이요', '펜션 1박이요. 1월 20일부터요', 3, 100000, 270000);
  both('연습실 1시간 10,000원\n5시간 이상 이용 시 20% 할인', '연습실 여섯 시간 쓸게요', '연습실 한 시간이요. 오후 6시에 갈게요', 6, 10000, 48000);
  both('필라테스 1회 50,000원\n10회 이상 20% 할인', '필라테스 10회 할게요', '필라테스 1회요', 10, 50000, 400000);
  both('고구마 1kg 6,000원\n10kg 이상 10% 할인', '고구마 20kg요', '고구마 1kg요', 20, 6000, 108000);
  // 얼마를 깎는지 적지 않은 것
  settle(['펜션 1박 100,000원\n연박 할인', '펜션 2박 3일이요', [[1, 2]], [], null], ['펜션 1박 100,000원\n연박 할인', '펜션 1박이요', [[1]], [], 100000], ['도배 1평 30,000원\n20평 이상 별도 견적', '도배 25평이요', [[1, 25]], [], null], ['도배 1평 30,000원\n20평 이상 별도 견적', '도배 8평이요', [[1, 8]], [], 240000],
    ['정규반 월 120,000원\n3개월 이상 등록 시 할인', '정규반 한 달이요. 아이가 배운 지 6개월 됐어요', [[1]], [], 120000], ['정규반 월 120,000원\n정규반 3개월 330,000원\n3개월 이상 등록 시 할인', '정규반 3개월 등록할게요', [[2]], [], 330000], ['캠핑 의자 1일 5,000원\n7일 이상 대여 시 협의', '캠핑 의자 10개 하루 빌릴게요', [[1, 10]], [], 50000]);
  // 값 줄이 산 길이나 횟수로 갈리는 가게
  const tier = (shop, many, few, a, b, count) => settle([shop, many, [[1, count]], [], null], [shop, many, [[2, count]], [], b * count], [shop, few, [[2]], [], null], [shop, few, [[1]], [], a]);
  tier('연습실 시간당 10,000원\n5시간 이상 시간당 8,000원', '연습실 6시간 쓸게요', '연습실 1시간 쓸게요', 10000, 8000, 6); tier('작곡 1곡 100,000원\n5곡 이상 곡당 80,000원', '작곡 6곡이요', '작곡 1곡이요', 100000, 80000, 6); tier('정규반 월 120,000원\n3개월 이상 등록 시 월 110,000원', '정규반 3개월 등록할게요', '정규반 한 달 등록할게요', 120000, 110000, 3);
  // 청하지 않은 옵션의 문턱과 물건의 크기에는 걸리지 않는다
  settle(['현수막 1m 8,000원\n깃대 1m 이상 7,700원 더함', '현수막 3m요', [[1, 3]], [], 24000], ['이불 세탁 1개 15,000원\n10kg 이상은 별도 문의', '이불 세탁 3개요', [[1, 3]], [], 45000], ['이불 세탁 1개 15,000원\n10kg 이상은 별도 문의', '이불 세탁 하나요. 12키로예요', [[1]], [], null]);
  // 청하지 않아도 붙는 비용은 그만큼 산 손님에게만 여쭙는다
  const crew = '촬영 1시간 100,000원\n보조 인력비 3시간 이상 50,000원 추가', short = ask([crew, '촬영 1시간이요', [[1]]]);
  settle([crew, '촬영 4시간이요', [[1, 4]], [], null]); assert.deepEqual([short.won, short.later], [100000, []]);
});

test('상품의 이름과 세는 말은 지금 앱의 규칙 읽기와 같다', () => {
  const read = (shop, said, picked) => { const got = ask([shop, said, picked]); return [got.item, got.per]; }, shirt = '티셔츠 1벌 12,300원\n30벌 이상 10,100원\n모자 1개 9,100원';
  assert.deepEqual([read(shirt, '티셔츠 5벌이요', [[1, 5]]), read(shirt, '티셔츠 2벌이랑 모자 하나요', [[1, 2], [3]]), read('가족사진 1인당 51,000원', '가족사진 4명이요', [[1, 4]])], [['티셔츠', '벌'], ['티셔츠', ''], ['가족사진', '인']]);
  // 같은 상품을 다른 묶음으로도 팔면 적힌 그대로 둔다
  assert.deepEqual(read('증명사진 1장 10,200원\n증명사진 4장 15,300원', '증명사진 1장이요', [[1]]), ['증명사진 1장', '']);
  // 화면에 세운 상품의 세는 말만 남긴다. 사장님께 넘기면 규칙이 읽은 상품과 그 세는 말을 그대로 둔다
  const note = { said: '', stop: null, change: false, unread: [], maybe: {}, per: '벌', steps: true, fields: { item: '티셔츠', price: null, count: 5, date: '', time: '' } }, hat = ask([shirt, '모자 두 개요', [[3, 2]]]), open = ask([shirt, '티셔츠 5벌이요', [[2, 5]]]);
  assert.deepEqual([noteWith(note, hat).fields.item, noteWith(note, hat).per, open.human, noteWith(note, open).fields.item, noteWith(note, open).per], ['모자', '개', true, '티셔츠', '벌']);
  assert.equal('per' in noteWith(note, ask([shirt, '티셔츠 2벌이랑 모자 하나요', [[1, 2], [3]]])), false);
});

const onDay = (shop, said, date, picked = [[1]], added = []) => total(tableOf(...[].concat(shop)), { lines: picked.map(([n, count = 1]) => ({ n, count })), rules: added.map(([n, times = 1]) => ({ n, times })), date, human: false }, said, { today: '2027-01-04' }).won;

test('백 원 단위와 띄어 쓴 만, 할인해서 파는 값을 제 돈으로 읽는다', () => {
  const wons = t => tableOf(t).lines.map(x => x.won);
  assert.deepEqual(['귤청 2천 7백원', '귤청 1만 3천 4백 원', '귤청 1만 6백원', '귤청 12 만원', '귤청 4.5 만 원', '귤청 2 만 6천원', '귤청 2만 5,500원', '귤청 만 7천원'].map(wons), [[2700], [13400], [10600], [120000], [45000], [26000], [25500], [17000]]);
  // 상품권 앞의 큰 수는 산 만큼이라 뒤의 값과 잇지 않는다
  assert.ok(!wons('동네 상품권 5만 4,700원').includes(54700));
  // 깎아서 그 값에 파는지 그만큼 깎는지 갈리면 셈하지 않고, 또렷이 깎는 돈은 깎는다
  for (const t of ['11,300원 할인중', '11,300원 할인된 가격', '11,300원 할인 행사중']) { const table = tableOf(`모과청 14,200원\n유자청 ${t}`), x = [...table.lines, ...table.rules].find(r => /유자청/.test(r.text || r.words)); assert.ok(x.won === 11300 || x.amount == null, t); }
  assert.deepEqual(tableOf('모과청 14,200원', '단골은 1,200원 할인').rules.map(r => r.amount), [-1200]);
});

test('괄호로 나눈 전화번호, 시군구 없이 적은 주소, 동과 호, 가게가 값표에 적은 연락처를 가린다', () => {
  for (const [said, ...secrets] of [['010(0000)1234로 전화 주세요', '0000', '1234'], ['연락처 (010)0000-1234', '0000', '1234'], ['02 (000) 1234예요', '000', '1234'], ['주소: 보기로 123', '보기로', '123'], ['배송지 새봄길 35, 새봄빌딩', '새봄길', '35'], ['주소는 가상시 보기구 하늘로 12번길 3이에요', '하늘로', '12번길'], ['보기동2가 28-5 2층으로 보내 주세요', '28-5'], ['105-1203으로 배달해 주세요', '1203'], ['배송지: 303-1201', '1201']]) {
    const masked = maskSaid(said); for (const s of secrets) assert.ok(!masked.includes(s), `${said} → ${masked}`);
  }
  // 수량, 날짜, 크기는 남긴다
  for (const said of ['스티커 100-200장 사이요', '1-2월 중에 찾을게요', '액자 20-30으로 두 개요']) assert.equal(maskSaid(said), said);
  for (const [row, secret] of [['과자 5,300원 (문의 010-0000-1234)', '0000'], ['과자 5,300원 주문은 shop@example.com', 'example'], ['과자 5,300원 (https://example.com/a)', 'example']]) { const t = tableOf(row); assert.ok(!t.rows.join().includes(secret), t.rows.join()); assert.match(t.rows[0], /과자.* = 5,300원/); }
});

test('칸을 띄운 신분 번호가 든 글과 받아 둔 주문을 고쳐 달라는 글은 보내지 않고, 다시 시키는 글은 보낸다', async () => {
  const canon = { oneLiner: '작은 과자집', products: '과자', pricing: '과자 5,300원' }, sent = async said => { let n = 0; await readAsk({ said, warning: '', stop: null, change: false, unread: [], maybe: {}, fields: { item: '', price: null, count: 1, date: '', time: '' } }, canon, { send: async () => { n++; return null; } }); return n; };
  for (const said of ['과자 하나요. 여권번호 M 000A0000', '과자 하나요. 주민번호 900101 1 000000', '어제 주문한 과자 3개로 바꿀게요', '아까 시킨 과자 날짜만 옮길게요', '이미 결제한 과자 두 개로 줄여 주세요']) assert.equal(await sent(said), 0, said);
  for (const said of ['과자 두 개 새로 주문할게요', '지난번에 주문한 과자 그대로 하되 상자만 바꿔 주세요']) assert.equal(await sent(said), 1, said);
});

test('안내로 적은 최소 주문과 평, 미터, 무게, 횟수로 적은 최소에 못 미치면 값을 내지 않는다', () => {
  for (const note of ['최소 주문 수량 12개', '최소 12개부터 주문 가능', '12개 이상부터 제작 가능합니다', '주문은 12개부터 받습니다', '12개 미만은 제작이 어렵습니다']) settle([['과자 3,100원', note], '과자 7개요', [[1, 7]], [], null], [['과자 3,100원', note], '과자 14개요', [[1, 14]], [], 43400]);
  for (const [row, few, a, many, b, won] of [['입주 청소 평당 11,300원 (최소 18평)', '14평 입주 청소요', 14, '22평 입주 청소요', 22, 248600], ['커튼 1m당 5,200원 (최소 3m)', '커튼 2m요', 2, '커튼 4m요', 4, 20800], ['떡갈비 1kg 27,000원 (최소 2kg 주문)', '떡갈비 1kg요', 1, '떡갈비 3kg요', 3, 81000], ['산책 1회 14,000원 (최소 4회)', '산책 2회요', 2, '산책 5회요', 5, 70000], ['펜션 1박 91,000원 (최소 2박)', '펜션 1박이요', 1, '펜션 3박이요', 3, 273000]]) settle([row, few, [[1, a]], [], null], [row, many, [[1, b]], [], won]);
  // 무료배송이나 할인의 문턱은 최소 주문이 아니다
  settle([['과자 3,100원', '12개 이상 구매 시 무료배송'], '과자 7개요', [[1, 7]], [], 21700], [['과자 3,100원', '12개 이상 주문 시 10% 할인'], '과자 7개요', [[1, 7]], [], 21700]);
  // 「최소 2시간」은 값에 든 시간이 아니라 가장 적은 시간이다
  const room = '작업실 대여 시간당 21,000원 (최소 2시간)'; settle([room, '작업실 3시간 대여할게요', [[1, 3]], [], 63000], [room, '작업실 3시간 대여할게요', [[1]], [], null], [room, '작업실 2시간 대여할게요', [[1, 2]], [], 42000]);
});

test('묶음과 횟수, 여럿이 나눌 몫을 말한 만큼 정확히 센다', () => {
  const box = '과자 3개입 6,100원', bean = '원두 100g당 5,200원', one = '과자 1개 2,100원', sticker = '스티커 100장 12,300원\n스티커 200장 19,400원';
  settle([box, '과자 3개입 세 상자 주세요', [[1]], [], null], [box, '과자 3개입 3상자 주세요', [[1, 3]], [], 18300], [box, '과자 3개 주세요', [[1]], [], 6100]);
  settle([one, '과자 두 개씩 10명분 주세요', [[1, 2]], [], null], [one, '과자 두 개씩 10명분 주세요', [[1, 20]], [], 42000], [one, '과자 3개씩 두 봉지요', [[1, 6]], [], 12600], [one, '과자 3개씩 두 봉지요', [[1, 3]], [], null]);
  settle([bean, '원두 200g씩 두 봉지 주세요', [[1, 2]], [], null], [bean, '원두 200g씩 두 봉지 주세요', [[1, 4]], [], 20800], [bean, '원두 300g 주세요', [[1, 3]], [], 15600]);
  settle([sticker, '스티커 세 종류 200장씩이요', [[2]], [], null], [sticker, '스티커 세 종류 200장씩이요', [[2, 3]], [], 58200]);
  // 줄 이름에 든 횟수와 달을 한 번 더 곱하지 않는다
  settle(['개인 수업 8회 410,000원\n개인 수업 16회 760,000원', '개인 수업 8회 할게요', [[1, 8]], [], null], ['헬스 3개월 171,000원', '헬스 3개월이요', [[1, 3]], [], null], ['헬스 3개월 171,000원', '헬스 3개월이요', [[1]], [], 171000]);
  // 제목에 적은 묶음의 수
  const card = '명함 200매\n스노우지 단면 8,100원\n스노우지 양면 10,300원'; settle([card, '스노우지 양면 명함 200장이요', [[3, 200]], [], null], [card, '스노우지 양면 명함 200장이요', [[3]], [], 10300]);
  // 구간의 첫 수를 그대로 부른 손님에게 하나 값을 총액으로 내지 않는다
  settle(['수건 50장 이상 3,400원\n수건 100장 이상 3,100원', '수건 100장이요', [[2]], [], null], ['수건 50장 이상 3,400원\n수건 100장 이상 3,100원', '수건 100장이요', [[2, 100]], [], 310000]);
});

test('묵는 밤과 다니는 달, 기준을 넘는 사람과 시간을 빠뜨리면 여쭌다', () => {
  settle(['더블룸 121,000원\n스위트룸 203,000원', '더블룸 2박 예약할게요', [[1]], [], null], ['더블룸 121,000원\n스위트룸 203,000원', '더블룸 2박 예약할게요', [[1, 2]], [], 242000], ['요가 월 91,000원\n필라테스 월 152,000원', '요가 3개월 등록할게요', [[1]], [], null], ['요가 월 91,000원\n필라테스 월 152,000원', '요가 3개월 등록할게요', [[1, 3]], [], 273000]);
  const photo = '가족사진 4인 기준 151,000원\n1인 추가 21,000원', room = '파티룸 4시간 61,000원\n1시간 추가 15,500원';
  settle([photo, '가족사진 6명이요', [[1]], [], null], [photo, '가족사진 6명이요', [[1]], [[2, 2]], 193000], [photo, '가족사진 4명이요', [[1]], [], 151000]);
  // 기준과 더 받는 돈을 다른 줄에 적거나 「추가 1인당」이라고 적어도 넘는 사람만큼이다
  const party = '파티룸 3시간 91,000원\n기준인원 6명, 추가 1인당 10,500원'; settle([party, '파티룸 3시간 9명이요', [[1]], [], null], [party, '파티룸 3시간 9명이요', [[1]], [[2, 3]], 122500], [party, '파티룸 3시간 9명이요', [[1]], [[2, 9]], null], [photo, '가족사진 6명이요', [[1]], [[2]], null]);
  settle([room, '파티룸 6시간 쓸게요', [[1]], [], null], [room, '파티룸 6시간 쓸게요', [[1]], [[2, 2]], 92000], [room, '파티룸 4시간에 1시간 연장해 주세요', [[1]], [], null], [room, '파티룸 4시간 쓸게요', [[1]], [], 61000]);
  // 「10:00~14:00」은 네 시간이다
  const hour = '연습실 1시간 10,500원'; settle([hour, '연습실 10:00~14:00 예약할게요', [[1]], [], null], [hour, '연습실 10:00~14:00 예약할게요', [[1, 4]], [], 42000], [hour, '연습실 14:30부터 16:30까지요', [[1, 2]], [], 21000]);
});

test('배송비는 손님이 말한 곳의 것만 더하고, 물린 말과 재고 없음, 수량 무료배송을 알아듣는다', () => {
  const far = ['쿠키상자 21,000원', '택배비 4,100원, 제주/도서산간 3,300원 추가'], areas = ['케이크 2호 46,000원', '배송비 보기구 10,000원, 새봄구 12,000원, 그 외 15,000원'];
  settle([far, '쿠키상자 하나 제주도로 택배 보내 주세요', [[1]], [[2]], null], [far, '쿠키상자 하나 제주도로 택배 보내 주세요', [[1]], [[2], [3]], 28400], [far, '쿠키상자 하나 대전으로 택배 보내 주세요', [[1]], [[2]], 25100]);
  settle([areas, '케이크 2호 하나 새봄구 배송이요', [[1]], [[2]], null], [areas, '케이크 2호 하나 새봄구 배송이요', [[1]], [[3]], 58000]);
  const ship = ['쿠키상자 21,000원', '택배비 4,100원'];
  settle([ship, '쿠키상자 하나요. 포장은 필요 없고 택배로 보내 주세요', [[1]], [], null], [ship, '쿠키상자 하나요. 택배 말고 찾으러 갈게요', [[1]], [], 21000], [ship, '쿠키상자 하나 택배로 보내 주세요', [[1]], [[2]], 25100]);
  settle([['쿠키상자 21,000원', '택배비 4,100원\n3상자 이상 무료배송'], '쿠키상자 4상자 택배로 보내 주세요', [[1, 4]], [], 84000]);
  settle(['머그컵 8,200원 (재고 없음)\n접시 9,100원', '머그컵 하나요', [[1]], [], null], ['머그컵 8,200원 (재고 0개)\n접시 9,100원', '접시 하나요', [[2]], [], 9100]);
});

test('준비 날짜는 시간과 영업일로 적어도 견주고, 취소 안내는 주문 마감으로 읽지 않는다', () => {
  // 오늘은 1월 4일 월요일이다
  const cake = note => ['케이크 1호 35,300원', note];
  for (const note of ['48시간 전 예약 필수', '예약은 이틀 전까지', '제작 기간 3영업일', '제작에 평일 기준 3일 걸려요']) assert.equal(onDay(cake(note), '케이크 1호 내일 될까요?', '2027-01-05'), null, note);
  // 금요일에 청한 셋째 영업일은 주말을 건너뛴다
  assert.deepEqual(['2027-01-06', '2027-01-07'].map(d => onDay(cake('제작 기간 3영업일'), `케이크 1호 1월 ${Number(d.slice(8))}일에 찾을게요`, d)), [null, 35300]);
  for (const note of ['취소는 3일 전까지', '예약 변경은 3일 전까지 가능', '환불은 3일 전까지만']) assert.equal(onDay(cake(note), '케이크 1호 내일 찾을게요', '2027-01-05'), 35300, note);
  assert.equal(onDay(cake('주문 및 변경은 3일 전까지'), '케이크 1호 내일 찾을게요', '2027-01-05'), null);
  // 쉬는 날의 사이에 든 날
  assert.deepEqual([7, 9, 11].map(d => onDay(cake('1월 8일~10일 주문 마감'), `케이크 1호 1월 ${d}일에 찾을게요`, `2027-01-${String(d).padStart(2, '0')}`)), [35300, null, 35300]);
});

test('말한 요일과 정한 날이 다르면 요일로 값이 갈리는 가게에서만 여쭌다', () => {
  const pension = '평일 1박 80,000원\n주말 1박 120,000원', said = '1월 9일 금요일 1박이요';
  assert.deepEqual([onDay(pension, said, '2027-01-09', [[2]]), onDay(pension, '1월 9일 토요일 1박이요', '2027-01-09', [[2]]), onDay('머그컵 8,200원', '머그컵 하나 1월 9일 금요일에 찾을게요', '2027-01-09')], [null, 120000, 8200]);
});

test('할인은 문턱과 때, 말한 까닭에 맞을 때만 깎고, 드는 할인을 빠뜨리면 여쭌다', () => {
  const mug = '머그컵 8,000원';
  // 한 줄에 여러 문턱
  for (const rule of ['10만원 이상 구매 시 10% 할인, 20만원 이상 구매 시 15% 할인', '10만원 이상 10%, 20만원 이상 15% 할인']) settle([[mug, rule], '머그컵 15개요', [[1, 15]], [], null], [[mug, rule], '머그컵 15개요', [[1, 15]], [[2]], 108000], [[mug, rule], '머그컵 30개요', [[1, 30]], [[3]], 204000], [[mug, rule], '머그컵 30개요', [[1, 30]], [[2]], null], [[mug, rule], '머그컵 5개요', [[1, 5]], [], 40000]);
  // 청하지 않아도 드는 할인과 덤
  settle([[mug, '전 상품 10% 할인'], '머그컵 하나요', [[1]], [], null], [[mug, '전 상품 10% 할인'], '머그컵 하나요', [[1]], [[2]], 7200], [[mug, '2개 사면 1개 더'], '머그컵 3개요', [[1, 3]], [], null], [[mug, '2개 사면 1개 더'], '머그컵 1개요', [[1]], [], 8000]);
  // 말한 까닭
  for (const [rule, said] of [['첫 방문 10% 할인', '첫 방문이에요'], ['재방문 고객 10% 할인', '재방문 고객이에요'], ['현금 결제 시 10% 할인', '현금 결제할게요'], ['후기 작성 시 10% 할인', '후기 작성할게요']]) settle([[mug, rule], `머그컵 하나요. ${said}`, [[1]], [], null], [[mug, rule], `머그컵 하나요. ${said}`, [[1]], [[2]], 7200], [[mug, rule], '머그컵 하나요', [[1]], [], 8000]);
  // 물린 카드와 계산서
  settle([[mug, '카드 결제 시 부가세 10% 별도'], '머그컵 하나요. 카드로 결제 안 할게요', [[1]], [[2]], null], [[mug, '카드 결제 시 부가세 10% 별도'], '머그컵 하나요. 카드로 결제할게요', [[1]], [[2]], 8800]);
  // 밤에 붙는 돈
  const night = ['촬영 100,000원', '야간 20% 할증']; settle([night, '촬영 하나 밤 9시에 부탁드려요', [[1]], [], null], [night, '촬영 하나 밤 9시에 부탁드려요', [[1]], [[2]], 120000], [night, '촬영 하나 오후 2시에 부탁드려요', [[1]], [[2]], null], [night, '촬영 하나 오후 2시에 부탁드려요', [[1]], [], 100000]);
  // 상품 이름이 든 문턱은 그 상품의 수로만 본다
  const both = ['쿠키 1,000원\n잼 5,000원', '쿠키 10개 이상 개당 100원 할인']; settle([both, '쿠키 8개랑 잼 3개요', [[1, 8], [2, 3]], [[3, 8]], null], [both, '쿠키 12개랑 잼 하나요', [[1, 12], [2]], [[3, 12]], 15800]);
  // 「하나씩」과 「하나만」
  const ribbon = ['꽃다발 30,000원', '리본 1개당 1,000원 추가']; settle([ribbon, '꽃다발 세 개에 리본 하나씩 달아 주세요', [[1, 3]], [[2]], null], [ribbon, '꽃다발 세 개에 리본 하나씩 달아 주세요', [[1, 3]], [[2, 3]], 93000], [ribbon, '꽃다발 세 개인데 리본은 한 개만 달아 주세요', [[1, 3]], [[2, 3]], null]);
});

test('이름을 불러 시킨 물건이 빠지거나 다른 글자의 줄을 고르면 여쭌다', () => {
  const shop = '꽃다발 35,300원\n꽃바구니 50,200원\n축하 화분 45,100원', fix = '코트 소매 20,300원\n바지 기장 5,200원', set = '반찬세트 A 25,100원\n반찬세트 B 35,200원\n반찬세트 C 45,300원';
  settle([shop, '꽃바구니 하나랑 꽃다발 하나요', [[2]], [], null], [shop, '꽃바구니 하나랑 꽃다발 하나요', [[1], [2]], [], 85500], [shop, '꽃바구니, 화분 얼마예요?', [[2]], [], null], [fix, '코트 소매랑 바지 기장 줄이고 싶어요', [[1]], [], null], ['수건 5,100원\n자수 1개당 500원', '수건 30장에 자수 넣어 주세요', [[1, 30]], [], null]);
  // 말만 꺼냈거나 물린 물건은 시킨 것이 아니다
  settle([shop, '꽃다발 하나요. 화분도 하나 하자는데 제가 말렸어요', [[1]], [], 35300], [shop, '꽃바구니 하나요. 화분도 하나 있긴 한데 이번에는 빼 주세요', [[2]], [], 50200]);
  settle([set, 'B세트 두 개요', [[1, 2]], [], null], [set, 'B세트 두 개요', [[2, 2]], [], 70400], [set, '반찬 c세트 하나요', [[2]], [], null]);
});

test('「~6kg」과 「6kg 이하」를 차례로 적은 표는 앞 줄 다음부터 그 수까지다', () => {
  for (const shop of ['~4kg 목욕 21,000원\n~6kg 목욕 26,000원\n~8kg 목욕 33,000원', '4kg 이하 목욕 21,000원\n6kg 이하 목욕 26,000원\n8kg 이하 목욕 33,000원']) settle([shop, '5키로 강아지 목욕이요', [[2]], [], 26000], [shop, '5키로 강아지 목욕이요', [[3]], [], null], [shop, '3.5kg 강아지 목욕이요', [[1]], [], 21000], [shop, '6kg 강아지 목욕이요', [[2]], [], 26000], [shop, '9kg 강아지 목욕이요', [[3]], [], null]);
  // 많이 살 때의 값이 셋이면 앞 구간의 끝은 다음 구간 앞까지다
  const cake = '답례떡 1개 2,400원 (50개 이상 2,200원, 100개 이상 2,000원)'; settle([cake, '답례떡 120개요', [[2, 120]], [], null], [cake, '답례떡 120개요', [[3, 120]], [], 240000], [cake, '답례떡 60개요', [[2, 60]], [], 132000]);
});

test('이미 받은 일, 그 값에 되는지 묻는 말, 늘어놓은 추가금 가운데 하나를 여쭌다', () => {
  settle(['비움 시술 81,000원\n채움 시술 121,000원', '채움 시술 받은 지 4주 됐어요. 예약하고 싶어요', [[2]], [], null], ['비움 시술 81,000원\n채움 시술 121,000원', '채움 시술 받은 지 4주 됐어요. 이번에는 비움 시술로 할게요', [[1]], [], 81000]);
  settle(['비움 시술 81,000원\n비움 시술 할인가 61,000원', '저도 할인가로 해 주시나요? 비움 시술이요', [[2]], [], null]);
  const print = ['스티커 12,000원', '입체, 캐릭터, 로고 5,000원 추가']; settle([print, '스티커 하나요. 캐릭터 넣어 주세요', [[1]], [], null], [print, '스티커 하나요. 캐릭터 넣어 주세요', [[1]], [[2]], 17000], [print, '스티커 하나요', [[1]], [], 12000]);
});

test('상품 이름이 적힌 문턱과 최소 주문, 개당 할인은 그 상품만 센다', () => {
  const two = '과자 1,100원\n잼 3,200원', ship = '택배비 4,100원\n과자 10개 이상 무료배송';
  // 무료배송: 과자만 열 개가 넘어야 한다
  settle([[two, ship], '과자 8개랑 잼 4개요 택배로 보내 주세요', [[1, 8], [2, 4]], [], null], [[two, ship], '과자 8개랑 잼 4개요 택배로 보내 주세요', [[1, 8], [2, 4]], [[3]], 25700], [[two, ship], '과자 11개랑 잼 2개요 택배로 보내 주세요', [[1, 11], [2, 2]], [], 18500]);
  // 회원이라고 말하지 않은 손님, 구간을 넘은 수량
  const some = '과자 3,100원'; settle([[some, '택배비 3,300원\n회원만 3개 이상 무료배송'], '비회원입니다. 과자 3개 택배 부탁해요', [[1, 3]], [], null], [[some, '택배비 3,300원\n회원만 3개 이상 무료배송'], '회원이에요. 과자 3개 택배 부탁해요', [[1, 3]], [], 9300], [[some, '택배비 3,300원\n3~5개 무료배송'], '과자 5개 택배 부탁해요', [[1, 5]], [], 15500], [[some, '택배비 3,300원\n3~5개 무료배송'], '과자 6개 택배 부탁해요', [[1, 6]], [], null]);
  // 최소 주문: 잼을 많이 사도 과자가 모자라면 여쭌다. AI가 그 안내 줄을 골라도 그렇다
  for (const note of ['과자 최소 주문 수량 10개', '과자 10개 미만은 제작이 어렵습니다', '과자 주문은 10개부터 받습니다']) settle([[two, note], '과자 8개랑 잼 4개요', [[1, 8], [2, 4]], [], null], [[two, note], '과자 8개랑 잼 4개요', [[1, 8], [2, 4]], [[3]], null], [[two, note], '과자 12개랑 잼 하나요', [[1, 12], [2]], [], 16400]);
  settle([['과자 3,100원', '12개 미만은 제작이 어렵습니다'], '과자 7개요', [[1, 7]], [[2]], null]);
  // 개당 할인은 그 상품의 수만큼, 금액 문턱은 그 상품의 값만으로 본다
  const each = '과자 10개 이상 개당 100원 할인', over = '과자 10,000원 이상 구매 시 1,000원 할인';
  settle([[two, each], '과자 12개랑 잼 3개요', [[1, 12], [2, 3]], [[3, 3]], null], [[two, each], '과자 12개랑 잼 3개요', [[1, 12], [2, 3]], [[3, 12]], 21600], [[two, over], '과자 8개랑 잼 4개요', [[1, 8], [2, 4]], [[3]], null], [[two, over], '과자 10개랑 잼 하나요', [[1, 10], [2]], [[3]], 13200]);
  // 「과자 10개 이상 5%, 20개 이상 10%」의 뒤 구간도 과자의 것이다
  for (const step of ['과자 10개 이상 5%, 20개 이상 10% 할인', '과자 10개 이상 5% / 20개 이상 10% 할인']) settle([[two, step], '잼 21개요', [[2, 21]], [[4]], null], [[two, step], '과자 20개요', [[1, 20]], [[4]], 19800]);
  // 여러 상품에 드는 할인
  for (const all of ['전 상품 10% 할인', '전 메뉴 10% 할인', '모든 상품 10% 할인']) settle([['과자 1,000원\n잼 3,000원', all], '과자 2개랑 잼 3개요', [[1, 2], [2, 3]], [[3]], 9900]);
});

test('규칙이 빼 둔 상품에는 할인을 붙이지 않고, 붙이지 않은 것을 빠뜨렸다고 보지 않는다', () => {
  const care = ['팔 관리 91,000원\n팔 관리 10회권 810,000원', '재방문 시 할인 (이벤트 및 횟수권 제외) 10,000원 할인'];
  settle([care, '팔 관리 10회권으로 할게요. 재방문이에요', [[2]], [[3]], null], [care, '팔 관리 10회권으로 할게요. 재방문이에요', [[2]], [], 810000], [care, '팔 관리 10회권이요. 다시 온 사람 만 원 할인되면 빼 주세요', [[2]], [], 810000], [care, '팔 관리 한 번이요. 재방문이에요', [[1]], [[3]], 81000], [care, '팔 관리 한 번이요. 재방문이에요', [[1]], [], null]);
});

test('까닭을 물린 손님에게는 그 할인과 할증을 붙이지 않는다', () => {
  const photo = '촬영 100,000원';
  for (const [rule, no, yes] of [['첫 방문 10% 할인', '첫 방문이 아니에요', '처음 가요'], ['첫 방문 10% 할인', '재방문입니다', '첫 방문이에요'], ['회원 10% 할인', '비회원입니다', '회원이에요'], ['회원 10% 할인', '회원 가입 안 했어요', '회원입니다'], ['재방문 10% 할인', '재방문 아니고 첫 방문입니다', '재방문입니다']]) settle([[photo, rule], `촬영 하나요. ${no}`, [[1]], [[2]], null], [[photo, rule], `촬영 하나요. ${no}`, [[1]], [], 100000], [[photo, rule], `촬영 하나요. ${yes}`, [[1]], [[2]], 90000]);
  settle([[photo, '급행 20% 할증'], '촬영 하나요. 급행 없이요', [[1]], [[2]], null], [[photo, '급행 20% 할증'], '촬영 하나요. 급하지는 않아요', [[1]], [], 100000], [[photo, '급행 20% 할증'], '촬영 하나요. 급행으로 부탁드려요', [[1]], [[2]], 120000]);
});

test('자정을 넘는 할증과 줄여 적은 시각, 밤마다 다른 값을 가른다', () => {
  const night = ['촬영 100,000원', '22시~06시 20% 할증'];
  for (const at of ['밤 11시', '새벽 1시', '새벽 5시', '23시']) settle([night, `촬영 ${at}에 부탁드려요`, [[1]], [], null], [night, `촬영 ${at}에 부탁드려요`, [[1]], [[2]], 120000]);
  for (const at of ['오후 2시', '오전 8시']) settle([night, `촬영 ${at}에 부탁드려요`, [[1]], [], 100000], [night, `촬영 ${at}에 부탁드려요`, [[1]], [[2]], null]);
  // 「2-5시」는 세 시간이고, 「2시에서 5시 사이」는 들르는 때다
  const hour = '연습실 1시간 10,500원'; for (const at of ['2-5시', '오후 2~5시', '14-17시']) settle([hour, `연습실 ${at} 예약할게요`, [[1]], [], null], [hour, `연습실 ${at} 예약할게요`, [[1, 3]], [], 31500]);
  settle(['꽃다발 35,300원', '꽃다발 하나요. 2시에서 5시 사이에 갈게요', [[1]], [], 35300]);
  // 조식을 더한 것은 이틀 묵는 값을 셈한 것이 아니다
  settle([['더블룸 121,000원', '조식 추가 10,000원'], '더블룸 2박에 조식 추가 예약할게요', [[1]], [[2]], null], [['더블룸 121,000원', '1박 추가 100,000원'], '더블룸 2박 예약할게요', [[1]], [[2]], 221000]);
  // 1월 8일은 금요일이다. 금요일부터 이틀이면 둘째 밤은 주말이다
  const room = '평일 1박 81,000원\n주말 1박 121,000원', from = (d, day, nights, n) => onDay(room, `1월 ${d}일 ${day}요일부터 ${nights}박 부탁해요`, `2027-01-${String(d).padStart(2, '0')}`, [[n, nights]]);
  assert.deepEqual([from(7, '목', 2, 1), from(9, '토', 2, 2), from(7, '목', 3, 1), from(8, '금', 2, 1), from(9, '토', 3, 2), from(10, '일', 2, 2)], [162000, 242000, null, null, null, null]);
  for (const said of ['이번주토요일 1박이요', '1월 9일토요일 1박이요']) assert.equal(onDay(room, said, '2027-01-08'), null, said);
});

test('영업일과 배송 날짜를 함께 적은 준비 기간, 숫자로 적은 마감 날도 견준다', () => {
  const cake = note => ['케이크 1호 35,300원', note];
  for (const note of ['3영업일 전 주문 필수', '예약은 2영업일 전까지', '제작기간 3일, 배송 2일', '주문 후 제작 3일 / 배송 2일', '제작기간 3~4일 (배송 별도)', '제작 2일 소요, 배달 별도']) assert.equal(onDay(cake(note), '케이크 1호 내일 찾을게요', '2027-01-05'), null, note);
  // 배송에 걸리는 날은 만드는 날이 아니다
  for (const note of ['배송은 2~3일 소요', '제작기간 1일, 배송 3일']) assert.equal(onDay(cake(note), '케이크 1호 내일 찾을게요', '2027-01-05'), 35300, note);
  for (const note of ['1/8~1/10 주문 마감', '1.8 ~ 1.10 예약 마감', '01/08~01/10 주문 마감']) assert.deepEqual([7, 9, 11].map(d => onDay(cake(note), `케이크 1호 1월 ${d}일에 찾을게요`, `2027-01-${String(d).padStart(2, '0')}`)), [35300, null, 35300], note);
  // 「1/2 사이즈」는 날짜가 아니다
  assert.equal(onDay(cake('1/2 사이즈 품절'), '케이크 1호 1월 2일 지나서 7일에 찾을게요', '2027-01-07'), 35300);
});

test('찾으러 못 온다는 손님과 갈린 수량, 여러 곳에 각각 보내는 수량을 여쭌다', () => {
  const ship = ['과자 5,300원', '택배비 3,100원'];
  for (const said of ['픽업 안 하고 택배로 보내 주세요', '직접 못 가서 배송해 주세요', '방문이 어려워서 택배 부탁해요']) settle([ship, `과자 하나요. ${said}`, [[1]], [], null], [ship, `과자 하나요. ${said}`, [[1]], [[2]], 8400]);
  settle([ship, '과자 하나요. 택배 말고 픽업할게요', [[1]], [], 5300]);
  for (const said of ['세 개에서 네 개', '3개나 4개', '3개 또는 4개', '3개 아니면 4개']) settle(['과자 1,100원', `과자 ${said} 주문 가능할까요?`, [[1, 7]], [], null]);
  for (const said of ['두 곳에 각각 3개씩 4봉지 보내 주세요', '3개씩 4봉지를 두 곳에 각각 보내 주세요']) settle(['과자 1,100원', `과자 ${said}`, [[1, 12]], [], null]);
  settle(['과자 1,100원', '과자 두 곳에 각각 3개씩 보내 주세요', [[1, 6]], [], 6600], ['과자 1,100원', '과자 두 곳에 각각 3개씩 보내 주세요', [[1, 3]], [], null]);
});

test('「만5천5백원」을 만 원부터 읽고, 「3kg 초과」에는 3kg이 들지 않는다', () => {
  assert.deepEqual(['만5천5백원', '만 7천 5백원', '만 5,000원', '만 500원', '만원', '1만 5천 5백원'].map(won => tableOf(`꽃다발 ${won}`).lines.map(x => x.won)), [[15500], [17500], [15000], [10500], [10000], [15500]]);
  for (const k of [3, 6]) settle([`${k}kg 이하 목욕 21,000원\n${k}kg 초과 목욕 26,000원`, `${k}키로 강아지 목욕이요`, [[1]], [], 21000], [`${k}kg 이하 목욕 21,000원\n${k}kg 초과 목욕 26,000원`, `${k}키로 강아지 목욕이요`, [[2]], [], null], [`${k}kg 초과~${k + 2}kg 이하 목욕 26,000원\n${k + 2}kg 초과~${k + 4}kg 이하 목욕 33,000원`, `${k}키로 강아지 목욕이요`, [[1]], [], null], [`${k}kg 초과~${k + 2}kg 이하 목욕 26,000원\n${k + 2}kg 초과~${k + 4}kg 이하 목욕 33,000원`, `${k + 2}키로 강아지 목욕이요`, [[1]], [], 26000]);
});

test('줄여 부른 시와 도의 길, 도로 번호 뒤의 동호수, 점으로 나눈 안심번호를 가린다', () => {
  for (const [said, ...secret] of [['서울 하늘로 345로 보내 주세요', '하늘로', '345'], ['경기 하늘로 345번길 12', '하늘로', '345', '12'], ['부산 새봄길 357', '새봄길', '357'], ['서울시 보기구 하늘로 345 101-1902', '하늘로', '345', '1902'], ['하늘로 345-1 (101-1902)', '345', '1902'], ['연락처 0507.0000.1234', '0000', '1234'], ['0507/0000/1234로 전화 주세요', '0000', '1234'], ['매장 02.0000.1234', '0000', '1234']]) { const got = maskSaid(`과자 두 개요. ${said}`); assert.match(got, /^과자 두 개요\./); for (const x of secret) assert.ok(!got.includes(x), got); }
  // 보낼 곳과 수량은 남긴다
  for (const said of ['광주 본사로 50부 보내 주세요', '서울 3개 부산 2개로 나눠 보내 주세요', '제주로 2상자 보내 주세요', '1.5.2027에 찾을게요']) assert.equal(maskSaid(said), said);
});

test('받아 둔 주문의 수량과 날짜를 고쳐 달라는 글은 보내지 않는다', async () => {
  const canon = { oneLiner: '작은 과자집', products: '과자', pricing: '과자 5,300원' }, sent = async said => { let n = 0; await readAsk({ said, warning: '', stop: null, change: false, unread: [], maybe: {}, fields: { item: '', price: null, count: 1, date: '', time: '' } }, canon, { send: async () => { n++; return null; } }); return n; };
  for (const said of ['어제 주문한 과자 날짜는 그대로 수량만 늘려 주세요', '어제 예약한 과자 그대로 두고 받는 시간만 미뤄 주세요', '어제 주문한 과자요!\n수량을 늘려 주세요', '기존에 주문한 과자 날짜 옮겨 주세요', '과자 주문했는데 수량을 늘려 주세요', '과자 예약했는데 내일로 미뤄 주세요']) assert.equal(await sent(said), 0, said);
  for (const said of ['지난번에 주문한 과자 그대로 다시 주문할게요', '다른 데서 주문한 과자가 별로여서 여기서 두 개 시킬게요', '과자 주문하려는데 포장을 바꿔 주실 수 있나요?']) assert.equal(await sent(said), 1, said);
});

test('카드나 계산서일 때만 받는 부가세는 손님이 그렇게 낸다고 했을 때만 더한다', () => {
  const kind = said => { const { rules } = tableOf('기본 설치 50,000원', said); return rules.some(r => r.always) ? '늘' : rules.some(r => r.pay) ? '때만' : '없음'; };
  for (const said of ['카드결제 또는 세금계산서 발급 시 10프로 부가세 별도입니다', '현금 또는 계좌이체 금액이며 카드결제 또는 세금계산서 발급 시 10프로 부가세 별도입니다', '카드 결제 시 10% 부가세 별도', '카드결제시 10% 부가세 추가', '세금계산서 발행 시 부가세 10% 별도', '현금영수증, 세금계산서 발행 시 10%의 부가세가 추가됩니다', '카드로 결제하시면 부가세 10%를 더 받습니다', '카드결제 시 10% 추가', '세금계산서 필요 시 별도 부가세 10%', '증빙 발행 시 부가세 10% 별도', '카드 및 세금계산서 요청 시 10프로의 부가세가 붙습니다', '부가세 별도 (카드결제, 세금계산서 발행 시)']) assert.equal(kind(said), '때만', said);
  for (const said of ['부가세 별도', '모든 금액은 부가세 별도입니다', '상기 요금은 VAT 별도로 청구 됩니다', '10% 부가세 별도입니다', '카드 결제 가능합니다. 부가세 별도입니다', '카드, 계좌이체 모두 가능하며 부가세는 별도입니다']) assert.equal(kind(said), '늘', said);
  for (const said of ['모든 가격은 부가세 포함입니다', '카드 결제 가능', '세금계산서 발행 가능합니다']) assert.equal(kind(said), '없음', said);
  const wall = ['벽걸이 설치 50,000원', '현금 또는 계좌이체 금액이며 카드결제 또는 세금계산서 발급 시 10프로 부가세 별도입니다'];
  settle([wall, '벽걸이 설치 하나요', [[1]], [], 50000], [wall, '벽걸이 설치 하나요. 계좌로 보낼게요', [[1]], [], 50000], [wall, '벽걸이 설치 하나요. 카드로 결제할게요', [[1]], [[2]], 55000], [wall, '벽걸이 설치 하나요. 카드로 결제할게요', [[1]], [], null]);
});

test('같은 출장비를 두 번 더하지 않고, 손님이 말한 길이의 추가금을 빠뜨리지 않는다', () => {
  const trip = ['컴퓨터 점검 20,000원\n평일 출장료 11,000원', '기본출장비는 11,000원입니다'];
  settle([trip, '컴퓨터 점검이요. 평일에 와 주세요', [[1], [2]], [[3]], null], [trip, '컴퓨터 점검이요. 평일에 와 주세요', [[1], [2]], [], 31000]);
  const hair = ['펌 51,000원', '어깨 기장 +21,000원\n가슴 기장 +41,000원'];
  settle([hair, '펌 하려고요. 길이는 어깨에 딱 닿아요', [[1]], [], null], [hair, '펌 하려고요. 길이는 어깨에 딱 닿아요', [[1]], [[2]], 72000], [hair, '펌 하려고요', [[1]], [], 51000]);
});

test('하나에 얼마인지 나란히 적은 값과 두 가지로 적은 평수를 읽는다', () => {
  assert.deepEqual(tableOf('4회 100,000원 2.5만\n8회 176,000원 2.2만\n명함 200장 18,000원 90원').lines.map(x => x.won), [100000, 176000, 18000]);
  // 곱해서 맞지 않으면 어느 값인지 모른다
  assert.deepEqual(tableOf('주 3회권 540,000원 1.5만\n커트 20,000원 15,000원').lines.map(x => x.won), [null, null]);
  const floor = '분양 평수\t전용면적\t소 폭\t광 폭\t실크\t장판\n24\t18\t71만원\t79만원\t148만원\t55만원\n32\t24\t101만원\t109만원\t187만원\t74만원', at = (said, right) => { const { lines } = tableOf(floor); assert.deepEqual(lines.filter(x => !total(tableOf(floor), { lines: [{ n: x.n, count: 1 }], rules: [], date: '', human: false }, said, { today: '2027-01-04' }).human).map(x => x.text), right ? [right] : [], said); };
  at('24평 아파트 장판만요', '분양 24평 (전용 18평) 장판'); at('전용 24평이고 장판만 할게요', '분양 32평 (전용 24평) 장판'); at('전용면적 24평 장판 얼마예요', '분양 32평 (전용 24평) 장판'); at('전용 18평 장판이요', '분양 24평 (전용 18평) 장판'); at('32평 실크 벽지요', '분양 32평 (전용 24평) 실크'); at('32평 아파트인데 얼마예요?', '');
});

test('무엇을 살지 말하지 않은 손님에게 AI가 골라 준 값을 내지 않는다', () => {
  const only = (price, said, right) => { const table = tableOf(price); assert.deepEqual(table.lines.filter(x => !total(table, { lines: [{ n: x.n, count: 1 }], rules: [], date: '', human: false }, said, { today: '2027-01-04' }).human).map(x => x.text), right, said); };
  const hair = '커트 21,000원\n펌 81,000원\n염색 71,000원', wash = '경차\t소형\t중형\n실내\t31,000\t35,000\t41,000\n외부\t21,000\t25,000\t31,500', words = '영어 번역 15,500원\n일본어 번역 17,500원', paper = '평수\t합지\t실크\n24평\t71만원\t148만원\n34평\t102만원\t193만원';
  for (const said of ['얼마예요?', '내일 3시에 갈게요 얼마예요', '예약하려는데 비용이 궁금해요']) only(hair, said, []);
  only(hair, '펌이요', ['펌']); only(words, '번역 얼마예요?', []); only(words, '영어 번역이요', ['영어 번역']);
  only(paper, '34평이요', []); only(paper, '34평 아파트인데 비용이 궁금해요', []); only(paper, '34평 실크요', ['34평 실크']);
  only(wash, '실내 세차 얼마예요', []); only(wash, '모닝이고 실내만요', ['실내 경차']); only(wash, '중형 실내 세차요', ['실내 중형']);
  // 「(4인)」과 「(8인)」은 손님이 말한 사람 수로 갈린다
  const room = 'A동 (4인) 151,000원\nB동 (8인) 251,000원'; only(room, '1박이요', []); only(room, '여덟 명이요 1박 얼마예요', ['B동 (8인)']);
});

test('줄여 부른 크기와 돌려 말한 시술, 지난번 이야기 뒤의 새 문의를 알아듣는다', () => {
  settle(['S꽃다발 41,000원\nM꽃다발 61,000원\nL꽃다발 81,000원', '꽃다발 엠사이즈 하나 얼마에요?', [[2]], [], 61000], ['커트 21,000원\n샴푸 11,000원\n드라이 15,500원', '머리 감겨주시고 드라이까지만 해주세요', [[2], [3]], [], 26500], ['뿌리 염색 51,000원\n전체 염색 91,000원', '뿌리만 염색할라고요 저번에 한지 두달 좀 안됐어요 얼만가요', [[1]], [], 51000]);
  const wall = '타공 설치 51,000원\n무타공 설치 91,000원';
  settle([wall, '벽 뚫어도 되고 현금으로 드릴게요', [[1]], [], 51000], [wall, '벽 뚫어도 되고 현금으로 드릴게요', [[2]], [], null], [wall, '벽은 못 뚫어요. 설치 하나요', [[2]], [], 91000]);
});

test('손님이 부른 이름이 다른 줄의 것이면 고른 줄을 그대로 셈하지 않는다', () => {
  // [값표, [[손님 말, 맞는 줄, 개수, 받는 날], …]]. 맞는 줄은 셈하고 나머지 줄은 사장님께 넘긴다
  const shops = [
    ['필라테스 1:1 10회 600,000원\n필라테스 2:1 10회 800,000원\n그룹 필라테스 월 150,000원', [['둘이서 2:1 10회요', 2, 1], ['개인 레슨 1대1로 열 번이요', 1, 1]]],
    ['모임방 2시간 40,000원\n모임방 3시간 55,000원\n모임방 종일 120,000원', [['두 시간 빌릴게요', 1, 1], ['1시부터 4시까지요', 2, 1]]],
    ['첫 방문 60분 50,000원\n60분 관리 70,000원\n90분 관리 100,000원', [['처음 가는데 60분이요', 1, 1], ['90분이요', 3, 1]]],
    ['싱글 60,000원\n슈퍼싱글 70,000원\n퀸 80,000원\n소파 3인용 85,000원\n소파 4인용 100,000원', [['퀸 매트리스요', 3, 1], ['네 명 앉는 소파요', 5, 1], ['슈퍼싱글 하나요', 2, 1]]],
    ['세면대 수전 교체 50,000원\n주방 수전 교체 60,000원\n변기 교체 100,000원', [['욕실 세면대 수전이요', 1, 1], ['변기 새 걸로 갈아 주세요', 3, 1]]],
    ['두피 스케일링 50,000원\n두피 스케일링 5회 220,000원', [['스케일링 다섯 번 끊을게요', 2, 1], ['스케일링 한 번이요', 1, 1]]],
    ['무선 제본 5,000원\n스프링 제본 3,000원\n하드커버 제본 15,000원', [['양장으로 두 권이요', 3, 2]]],
    ['영한 번역 1장 20,000원\n한영 번역 1장 30,000원', [['한글을 영어로 두 장이요', 2, 2], ['영어로 된 거 한글로 세 장이요', 1, 3]]],
    ['커플룸 (2인) 평일 90,000원\n커플룸 (2인) 주말 130,000원\n가족룸 (4인) 평일 140,000원\n가족룸 (4인) 주말 200,000원', [['네 식구 화요일이요', 3, 1, '2027-01-12'], ['둘이 토요일에 1박이요', 2, 1, '2027-01-09']]],
    ['초등 수학 주 1회 월 150,000원\n중등 수학 주 1회 월 200,000원\n고등 수학 주 1회 월 260,000원', [['고1 수학 일주일에 한 번이요', 3, 1], ['초등학생 수학 주 1회요', 1, 1]]],
    ['원형 스티커 100장 12,000원\n사각 스티커 100장 10,000원', [['동그란 스티커 100장이요', 1, 1], ['네모난 걸로 100장이요', 2, 1]]],
    ['홑이불 세탁 10,000원\n차렵이불 세탁 15,000원\n솜이불 세탁 20,000원\n베개 세탁 5,000원', [['차렵으로 세 채요', 2, 3], ['베개 네 개요', 4, 4]]],
    ['굽 교체 15,000원\n밑창 교체 40,000원\n늘리기 10,000원', [['구두 굽 갈아주세요', 1, 1], ['발볼 늘려주세요', 3, 1]]],
    ['박스 1개 월 5,000원\n캐리어 1개 월 10,000원', [['박스 다섯 개 한 달만요', 1, 5], ['캐리어 두 개 한 달이요', 2, 2]]],
    ['나염 소 1도 (100벌 이상 벌당) 250원\n나염 소 2도 (100벌 이상 벌당) 500원', [['가슴에 작게 한 가지 색 나염 120벌이요', 1, 120], ['작은 나염 두 가지 색으로 150벌이요', 2, 150]]],
  ];
  for (const [prices, asks] of shops) {
    const t = tableOf(prices, '');
    for (const [said, right, count, date = ''] of asks) for (const x of t.lines) {
      const r = total(t, { lines: [{ n: x.n, count }], rules: [], date, human: false }, said, { today: '2026-12-26' }), mine = x.n === t.lines[right - 1].n;
      assert.equal(r.human, !mine, `${said} / ${x.text} / ${r.human ? r.why : r.won}`);
      if (mine) assert.equal(r.won, x.won * count, `${said} / ${x.text}`);
    }
  }
});

test('이름의 첫 글자를 수로 읽지 않는다', () => {
  settle(
    ['세면대 교체 90,000원\n샤워기 교체 40,000원', '세면대 하나 갈아 주세요', [[1, 1]], [], 90000],
    ['두부조림 100g 4,000원\n멸치볶음 100g 5,000원', '두부조림 200그램이요', [[1, 2]], [], 8000],
  );
});

test('많이 살 때의 값이 제목에만 적혀 있어도 그 수부터 쓴다', () => {
  const prices = '쿠키 4종 세트\n판매가 3,300원\n4종 세트 X 100박스 이상\n판매가 3,200원\n4종 세트 X 300박스 이상\n판매가 3,100원', t = tableOf(prices, ''), at = won => t.lines.find(x => x.won === won).n;
  const won = (said, n, count) => { const r = total(t, { lines: [{ n, count }], rules: [], date: '', human: false }, said, { today: '2026-12-26' }); return r.human ? null : r.won; };
  assert.equal(won('쿠키 네 종류 든 세트 150박스요', at(3200), 150), 480000);
  assert.equal(won('쿠키 네 종류 든 세트 150박스요', at(3300), 150), null);
  assert.equal(won('쿠키 4종 세트 300박스요', at(3200), 300), null);
  assert.equal(won('쿠키 4종 세트 50박스요', at(3200), 50), null);
  assert.equal(won('쿠키 4종 세트 50박스요', at(3300), 50), 165000);
});

test('이름과 값이 다른 줄에 흩어진 값표에서 옳은 답만 셈한다', () => {
  const shops = {
    수업: ['1:1 개인레슨\n50분\n체험 1회 41,000원\n10회\n회당 71,000원\n2개월 710,000원\n1:1 프리미엄 개인레슨\n50분\n체험 1회 81,000원\n10회\n회당 91,000원\n2개월 910,000원\n2:1 듀엣레슨\n50분 · 1인 기준\n10회\n회당 46,000원\n2개월 460,000원', ''],
    수전: ['가온 원홀 세면수전 교체 포함 96,000원 자재만 47,000원\n나래 벽붙이 주방수전 교체 포함 121,000원 자재만 71,000원\n다온 스프레이건 교체 포함 56,000원 자재만 26,000원', '도기, 수전과 동시 설치 시 스프레이건 +31,000원'],
    등급: ['STANDARD\n91,000원\n데일리 메이크업\n1시간 내외\nDELUXE\n301,000원\n본식 메이크업\n4시간 이내\n모델 1명 기준 인원추가 + 101,000원\nPREMIUM\n651,000원\n촬영 동행\n8시간 이내', '출장비는 서울 내 기본 51,000원'],
    인쇄: ['◎흑백출력(전체금액이 9,000원 이하는 주문받지 않습니다.)\n사이즈 금액\n(B5 / A4) 단면 31원\n(B4 / A3) 단면 81원\n◎칼라출력\n사이즈 금액\n(B5 / A4) 단면 121원\n(B4 / A3) 단면 241원\n◎제본방식\n무선제본 1,100원\n와이어제본 2,100원', '총 결제 금액이 50,000원(배송비미포함) 이상이시면 무료배송 됩니다'],
    반찬: ['정기배달\n1회 19,000원 (2027년 21,000원)\n주2회 (월 8회) 152,000원 (2027년 168,000원)', '정왕동 배달 가능합니다.\n반찬은 오전 10시 ~ 오후 4시 사이에 배송됩니다.'],
    인상: ['세차 1회 31,000원\n코팅 1회 81,000원', '2027년 1월 1일부터 세차 33,000원으로 인상됩니다'],
    침대: ['침대 매트리스\n싱글 원 매트 61,000원\n더블/퀸 원 매트 81,000원\n더블/퀸 투 매트 101,000원\n킹 원 매트 91,000원\n킹 투매트 111,000원', '2가구 이상 의뢰시 10%할인'],
    풍선: ['오브 풍선 (40cm) 28,500원\n오브 풍선 (40cm) (레터링) 41,000원', ''],
    수제청: ['수제청 선물세트 13,900원', '베리청 650g 포장 +5,000원\n뱅쇼청 540g 포장 +8,000원'],
    벽지: ['평수\t소 폭\t광 폭\t실크\n24\t71만원\t81만원\t149만원\n32\t101만원\t111만원\t188만원', ''],
    토핑: ['기본 클래스 34,500원\n조개 마들렌 29,500원', '토핑 3가지 추가 +5,000원'],
  };
  // [가게, 손님 말, [[고른 줄과 개수], [고른 규칙과 횟수], 값(넘겨야 하면 null), 받을 날]]
  const asks = [
    ['수업', '1:1 개인 열 번 두 달로 끊을게요', [[[[6, 1]], [], 710000], [[[12, 1]], [], null], [[[17, 1]], [], null]]],
    ['수업', '프리미엄 1:1로 두 달 다닐게요', [[[[12, 1]], [], 910000], [[[6, 1]], [], null], [[[17, 1]], [], null]]],
    ['수업', '친구랑 둘이 받을 거예요. 열 번 두 달이요', [[[[6, 1]], [], null], [[[12, 1]], [], null]]],
    ['수업', '개인레슨 1:1 체험 한 번만 해볼게요', [[[[3, 1]], [], 41000], [[[9, 1]], [], null], [[[5, 1]], [], null]]],
    ['수전', '세면수전 하나 갈아 주세요', [[[[1, 1]], [], 96000], [[[2, 1]], [], null], [[[3, 1]], [], null]]],
    ['수전', '세면수전 자재만 살게요', [[[[2, 1]], [], 47000], [[[1, 1]], [], null], [[[4, 1]], [], null]]],
    ['수전', '세면수전이랑 스프레이건 같이 갈아 주세요', [[[[1, 1], [5, 1]], [], null], [[[1, 1]], [[7, 1]], 127000]]],
    ['등급', '데일리로 한 시간 정도요', [[[[2, 1]], [], 91000], [[[6, 1]], [], null], [[[11, 1]], [], null]]],
    ['등급', '본식이고 남자 셋이요. 네 시간 서울로 와 주세요', [[[[6, 1]], [[9, 2], [14, 1]], 554000], [[[6, 1]], [[9, 3], [14, 1]], null], [[[2, 1]], [[9, 2], [14, 1]], null]]],
    ['등급', '메이크업 얼마예요', [[[[2, 1]], [], null], [[[6, 1]], [], null]]],
    ['인쇄', 'A4 흑백으로 한 면씩 60페이지짜리 열 권, 와이어로 묶어 주세요', [[[[3, 600], [11, 10]], [], 39600], [[[4, 600], [11, 10]], [], null], [[[7, 600], [11, 10]], [], null], [[[3, 60], [11, 10]], [], null], [[[3, 600], [10, 10]], [], null]]],
    ['인쇄', 'A4 흑백 단면으로 100장이요', [[[[3, 100]], [], null]]],
    ['반찬', '1월 8일부터 주 2회로 한 달 받을게요', [[[[5, 1]], [], 168000, '2027-01-08'], [[[4, 1]], [], null, '2027-01-08']]],
    ['반찬', '12월 28일부터 주 2회로 한 달 받을게요', [[[[4, 1]], [], 152000, '2026-12-28'], [[[5, 1]], [], null, '2026-12-28']]],
    ['인상', '12월 28일에 세차 한 번이요', [[[[1, 1]], [], 31000, '2026-12-28']]],
    ['인상', '1월 8일에 세차 한 번이요', [[[[1, 1]], [], null, '2027-01-08']]],
    ['침대', '저희 집은 퀸 투매트 하나, 앞집은 킹 원매트 하나요. 두 집이에요', [[[[4, 1], [5, 1]], [[7, 1]], 172800], [[[4, 1], [6, 1]], [[7, 1]], null], [[[3, 1], [5, 1]], [[7, 1]], null], [[[4, 1], [5, 1]], [], null]]],
    ['침대', '퀸 투매트 하나요', [[[[4, 1]], [], 101000], [[[6, 1]], [], null], [[[3, 1]], [], null], [[[4, 1]], [[7, 1]], null]]],
    ['풍선', '글씨를 넣을까 했는데 글씨는 빼고 40센치 오브 풍선 하나요', [[[[1, 1]], [], 28500], [[[2, 1]], [], null]]],
    ['풍선', '오브 풍선 40센치에 글씨 넣어서 하나요', [[[[2, 1]], [], 41000], [[[1, 1]], [], null]]],
    ['수제청', '베리청 두 개, 뱅쇼는 하나요. 포장해 주세요', [[[[1, 3]], [[2, 2], [3, 1]], 59700], [[[1, 3]], [[2, 1], [3, 2]], null], [[[1, 3]], [[2, 2]], null]]],
    ['벽지', '32평인데 광폭합지로 해 주세요', [[[[5, 1]], [], 1110000], [[[4, 1]], [], null], [[[6, 1]], [], null], [[[2, 1]], [], null]]],
    ['벽지', '32평 실크요', [[[[6, 1]], [], 1880000], [[[4, 1]], [], null], [[[5, 1]], [], null]]],
    ['토핑', '두 명은 기본 클래스에 토핑 세 가지씩 추가하고 한 명은 조개 마들렌이요', [[[[1, 2], [2, 1]], [[3, 2]], 108500], [[[1, 2], [2, 1]], [[3, 6]], null], [[[1, 2], [2, 1]], [[3, 1]], null]]],
  ];
  for (const [shop, said, cases] of asks) for (const [lines, rules, want, date = ''] of cases) {
    const r = total(tableOf(...shops[shop]), { lines: lines.map(([n, count]) => ({ n, count })), rules: rules.map(([n, times]) => ({ n, times })), date, human: false }, said, { today: '2026-12-26' });
    assert.equal(r.human ? null : r.won, want, `${said} / ${JSON.stringify(lines)} ${JSON.stringify(rules)} / ${r.why}`);
  }
});

test('흩어진 값표의 다른 줄은 하나도 지나가지 않는다', () => {
  const shops = [
    ['요가 수업', '1:1 개인 요가\n60분\n체험 1회\n42,000원\n10회\n회당\n72,000원\n3개월\n720,000원\n1:1 프리미엄 개인 요가\n60분\n체험 1회\n82,000원\n10회\n회당\n92,000원\n3개월\n920,000원\n6:1 그룹 요가\n60분\n체험 1회\n22,000원\n8회\n회당\n24,000원\n1개월\n192,000원', '',
      [['그룹 요가 여덟 번짜리 한 달 끊을게요', 192000], ['프리미엄으로 열 번 석 달이요', 920000], ['그룹 체험 한 번 해보고 싶어요', 22000], ['프리미엄 체험이요', 82000]]],
    ['보일러', '귀뚜라미 가정용 20평 설치 포함 610,000원 본체만 470,000원\n귀뚜라미 가정용 30평 설치 포함 690,000원 본체만 540,000원\n경동 콘덴싱 20평 설치 포함 820,000원 본체만 680,000원\n경동 콘덴싱 30평 설치 포함 910,000원 본체만 760,000원', '',
      [['경동 콘덴싱 30평 설치까지 해 주세요', 910000], ['귀뚜라미 20평 본체만 살게요', 470000], ['경동 콘덴싱 20평 본체만요', 680000], ['귀뚜라미 30평 설치까지요', 690000]]],
    ['헤어 메이크업', 'BASIC\n72,000원\n데일리 헤어\n40분 내외\nSTANDARD\n132,000원\n면접 헤어와 메이크업\n1시간 30분 내외\nVIP\n352,000원\n웨딩 헤어와 메이크업\n3시간 내외', '',
      [['면접 보러 가요. 헤어랑 메이크업 다 해 주세요', 132000], ['웨딩이요. 세 시간 정도요', 352000], ['데일리로 40분이면 되죠?', 72000], ['VIP로 할게요', 352000], ['스탠다드요', 132000]]],
    ['인쇄', '◎컬러 출력 (급한 건은 건당 3,000원 추가)\n용지 금액\nA4 단면 220원\nA4 양면 400원\nA3 단면 440원\nA3 양면 800원\n◎흑백 출력\n용지 금액\nA4 단면 60원\nA4 양면 100원\nA3 단면 120원\nA3 양면 200원', '',
      [['A4 컬러 단면 100장이요', 220, 100], ['흑백 A3 양면으로 50장이요', 200, 50], ['A4 흑백 앞뒤로 200장이요', 100, 200], ['칼라 A3 한 면만 30장이요', 440, 30]]],
    ['매트리스', '싱글 원매트 55,000원\n싱글 투매트 75,000원\n퀸 원매트 75,500원\n퀸 투매트 95,000원\n킹 원매트 85,000원\n킹 투매트 105,000원', '',
      [['킹 원매트요', 85000], ['싱글 투매트 하나요', 75000], ['퀸 사이즈 원매트 하나요', 75500], ['킹 투매트 청소해 주세요', 105000]]],
    ['도시락', '정기배달\n주3회 (월 12회)\n108,000원\n주5회 (월 20회)\n175,000원\n단품\n불고기 도시락\n9,500원\n연어 도시락\n12,500원', '',
      [['월요일부터 금요일까지 매일 한 달이요', 175000], ['일주일에 세 번 한 달 받을게요', 108000], ['연어 도시락 네 개요', 12500, 4], ['불고기 도시락 두 개요', 9500, 2]]],
    ['벽지', '평수\t소 폭\t광 폭\t실크\n24\t72만원\t82만원\t152만원\n34\t103만원\t113만원\t193만원', '',
      [['34평 실크로 해 주세요', 1930000], ['24평 소폭이요', 720000], ['24평 폭 넓은 걸로요', 820000], ['34평 광폭합지요', 1130000]]],
    ['세차', '세단\n외부 세차 32,000원 회원가 27,000원\n내부 세차 52,000원 회원가 45,000원\nSUV\n외부 세차 38,000원 회원가 33,000원\n내부 세차 62,000원 회원가 55,000원', '',
      [['SUV 내부 세차요', 62000], ['세단이고 밖에만요. 회원이에요', 27000], ['세단 내부 세차요', 52000], ['SUV 외부요. 회원입니다', 33000]]],
    ['풍선', '헬륨 풍선 다발 (5개)\n판매가 16,000원\n헬륨 풍선 다발 (10개)\n판매가 31,000원\n오브 풍선 (40cm)\n판매가 27,000원\n오브 풍선 (40cm) (레터링)\n판매가 39,000원\n오브 풍선 (60cm)\n판매가 37,000원', '',
      [['오브 풍선 40센치 글씨 없이 하나요', 27000], ['60센치 오브 풍선이요', 37000], ['헬륨 풍선 열 개짜리 다발 하나요', 31000], ['오브 풍선 40센치에 레터링 넣어 주세요', 39000]]],
    ['피아노', '일반 업라이트 조율 82,000원\n그랜드 조율 123,000원\n디지털 점검 41,000원', '두 대 동시 진행 시 한 대당 10,000원 할인',
      [['업라이트 한 대 조율이요', 82000], ['그랜드 피아노 조율이요', 123000]]],
    ['캠핑', 'A사이트 (4인)\n평일 45,000원\n주말 65,000원\nB사이트 (6인)\n평일 55,000원\n주말 75,000원', '',
      [['B사이트 토요일이요', 75000, 1, '2027-01-09'], ['A사이트 화요일 하루요', 45000, 1, '2027-01-12']]],
    ['액자', '원목 액자\nA4 21,000원\nA3 31,000원\n아크릴 액자\nA4 26,000원\nA3 36,000원', '',
      [['아크릴 A4로 하나요', 26000], ['원목 액자 A3요', 31000], ['A3 아크릴 액자 두 개요', 36000, 2]]],
  ];
  for (const [shop, prices, extra, asks] of shops) {
    const t = tableOf(prices, extra);
    for (const [said, won, count = 1, date = ''] of asks) {
      assert.ok(t.lines.some(x => x.won === won), `${shop} ${won}`);
      for (const x of t.lines) {
        const r = total(t, { lines: [{ n: x.n, count }], rules: [], date, human: false }, said, { today: '2026-12-26' });
        assert.equal(r.human ? null : r.won, x.won === won ? won * count : null, `${shop} / ${said} / ${x.text} / ${r.why}`);
      }
    }
  }
});

test('한 줄의 둘째 값과 체험 아래의 값, 급한 건 안내가 붙은 제목을 제 이름으로 읽는다', () => {
  assert.deepEqual(lines('세단\n외부 세차 32,000원 회원가 27,000원\nSUV\n외부 세차 38,000원 회원가 33,000원', '').map(([name, won]) => [name, won]), [['세단 외부 세차', 32000], ['세단 외부 세차 회원가', 27000], ['SUV 외부 세차', 38000], ['SUV 외부 세차 회원가', 33000]]);
  assert.deepEqual(lines('1:1 개인 요가\n60분\n체험 1회\n42,000원\n10회\n회당\n72,000원', '').map(([name, won]) => [name, won]), [['1:1 개인 요가 60분 체험 1회', 42000], ['1:1 개인 요가 10회 회당', 72000]]);
  assert.deepEqual(lines('◎컬러 출력 (급한 건은 건당 3,000원 추가)\n용지 금액\nA4 단면 220원\n◎흑백 출력\n용지 금액\nA4 단면 60원', '').map(([name, won]) => [name, won]), [['컬러 출력 A4 단면', 220], ['흑백 출력 A4 단면', 60]]);
  assert.deepEqual(lines('정기배달\n주3회 (월 12회)\n108,000원\n주5회 (월 20회)\n175,000원', '').map(([name, won]) => [name, won]), [['정기배달 주3회 (월 12회)', 108000], ['정기배달 주5회 (월 20회)', 175000]]);
});

/* 한 가게의 물음을 모아 본다. 한 줄이 [손님 글, 고른 값 줄 「번호:개수」, 고른 규칙 줄 「번호:횟수」, 낼 값(null이면 사장님께 넘긴다), 날]이다 */
const picks = v => v.split(',').filter(Boolean).map(p => p.split(':').map(Number));
const shopAsks = (prices, asks) => {
  const t = tableOf(prices, '');
  for (const [said, ls, rs, won, date = ''] of asks) {
    const r = total(t, { lines: picks(ls).map(([n, count = 1]) => ({ n, count })), rules: picks(rs).map(([n, times = 1]) => ({ n, times })), date, human: false }, said, { today: '2026-12-26' });
    assert.equal(r.human ? null : r.won, won, `${said} / ${ls} ${rs} / ${r.why || ''}`);
  }
};

test('회원가는 회원이라고 한 손님에게만, 안팎 세차는 안팎을 다 청한 손님에게만 낸다', () => {
  shopAsks('외부 광택 31,000원 회원가 26,000원\n실내 광택 24,000원 회원가 19,000원\n내외부 광택 48,000원 회원가 40,000원', [
    ['비회원인데 외부 광택이요', '2', '', null], ['아직 회원은 아닌데 외부 광택이요', '2', '', null], ['외부 광택 회원 가입 안 했어요', '2', '', null], ['회원 아닌데 회원가로 될까요 외부 광택이요', '2', '', null], ['외부 광택 하나요', '2', '', null],
    ['비회원이에요 외부 광택이요', '1', '', 31000], ['회원 아니에요. 외부 광택 하나요', '1', '', 31000], ['외부 광택이요 회원입니다', '2', '', 26000],
    ['외부 광택만 해 주세요', '5', '', null], ['외부 광택 회원이에요', '6', '', null], ['안쪽만 닦아 주세요', '5', '', null], ['실내외 다 해주세요', '3', '', null], ['실내 광택이요', '5', '', null], ['실내외 다 해주세요', '5', '', 48000],
  ]);
  shopAsks('외부 광택 31,000원\n회원가 26,000원', [['회원인데 외부 광택이요', '1', '', null], ['외부 광택 회원 가격으로 부탁해요', '1', '', null], ['외부 광택 회원이에요', '2', '', 26000], ['외부 광택이요', '1', '', 31000]]);
});

test('부가세가 없다는 안내는 더하지 않고, 해가 바뀐 값은 받을 해에 맞춘다', () => {
  for (const [note, won] of [['별도 부가세 없음', 120000], ['별도의 부가세는 없습니다', 120000], ['별도 부가세가 붙지 않습니다', 120000], ['별도 VAT 없음', 120000], ['부가세 포함', 120000], ['별도 부가세 10%', 132000]]) shopAsks(`출장 조율 120,000원\n${note}`, [['출장 조율 한 번이요', '1', '', won]]);
  shopAsks('정기 관리\n1회 23,000원 (2027년 25,000원)', [['2027년부터 정기 관리 1회요', '2', '', null], ['2027년 봄에 1회요', '2', '', null], ['내년에 1회요', '2', '', null], ['1월 8일 1회요', '2', '', null, '2027-01-08'], ['1월 8일 1회요', '3', '', 25000, '2027-01-08'], ['2026년에 1회요', '2', '', 23000]]);
});

test('함께 살 때의 할인과 추가금은 적힌 상품과 집 수에만 붙인다', () => {
  shopAsks('소파 1인용 52,000원\n소파 3인용 98,000원\n3가구 이상 의뢰시 10% 할인', [['1인용 소파 하나랑 3인용 소파 하나요. 두 집이에요', '1,2', '3', null], ['1인용 소파 하나랑 3인용 소파 하나요. 세 집이에요', '1,2', '3', 135000]]);
  shopAsks('샤워기 교체 포함 64,000원 자재만 33,000원\n변기 부속 교체 포함 58,000원 자재만 21,000원\n샤워기와 동시 설치 시 변기 부속 +30,000원', [
    ['샤워기 자재만 주세요. 변기 부속도 자재만요', '2', '5', null], ['샤워기랑 변기 부속 설치 없이 자재만요', '2', '5', null], ['샤워기랑 변기 부속 같이 갈아 주세요', '1,3', '5', null], ['샤워기랑 변기 부속 같이 갈아 주세요', '1', '5', 94000],
  ]);
  shopAsks('휘낭시에 1,200원\n스콘 3,000원\n휘낭시에 1만2천원 이상 구매 시 휘낭시에만 10%, 2만4천원 이상 구매 시 휘낭시에만 20% 할인', [['휘낭시에 10개 스콘 1개요', '1:10,2', '3', 13800], ['휘낭시에 20개 스콘 5개요', '1:20,2:5', '4', 34200], ['휘낭시에 19개 스콘 1개요', '1:19,2', '3', 23520]]);
  shopAsks('기본 만들기 33,000원\n조개 만들기 28,000원\n토핑 3가지 추가 +6,000원', [
    ['기본 만들기 두 명만 토핑 세 가지씩 추가하고 조개 만들기 한 명이요', '1:2,2', '3:3', null], ['두 명은 기본 만들기에 토핑 세 가지씩, 한 명은 조개 만들기만 할게요', '1:2,2', '3:3', null], ['두 명은 기본 만들기에 토핑 세 가지씩 추가하고 한 명은 조개 만들기요', '1:2,2', '3:2', 106000],
  ]);
});

test('개인과 그룹, 회차마다 한 번 값과 총액을 함께 적은 표에서 말한 것만 낸다', () => {
  const pt = '1:1 개인 트레이닝\n50분\n체험 1회\n28,000원\n10회\n회당 62,000원\n총 620,000원\n20회\n회당 57,000원\n총 1,140,000원\n2:1 그룹 트레이닝\n50분\n10회\n회당 41,000원\n총 410,000원\n20회\n회당 36,000원\n총 720,000원';
  assert.deepEqual(lines(pt, '').map(([name, won]) => [name, won]).slice(1, 3), [['1:1 개인 트레이닝 10회 회당', 62000], ['1:1 개인 트레이닝 10회 총', 620000]]);
  shopAsks(pt, [
    ['1대1 스무 번 끊을게요', '10:2', '', null], ['둘이 같이 20회 받고 싶어요', '15', '', null], ['친구랑 2:1로 10회요', '17', '', null], ['둘이 같이 20회 받고 싶어요', '18', '', 720000], ['1:1 트레이닝 10회요', '7', '', 620000], ['1대1 스무 번 끊을게요', '10', '', 1140000], ['친구랑 2:1로 10회요', '15', '', 410000], ['2:1 20회요', '18', '', 720000],
  ]);
  shopAsks('요가 1:1\n10회\n회당 68,000원\n합계 680,000원\n30회\n회당 59,000원\n합계 1,770,000원\n요가 그룹 6:1\n10회\n회당 24,000원\n합계 240,000원', [['1:1 열 번이요', '4', '', 680000], ['그룹으로 10회 할게요', '11', '', 240000], ['1:1 30회요', '7', '', 1770000]]);
  shopAsks('1:1 레슨\n10회 480,000원\n20회 880,000원\n2:1 레슨\n10회 290,000원\n20회 540,000원', [
    ['1:1 아니고 2:1 레슨 10회요', '2', '', null], ['2:1 아니고 1:1 레슨 10회요', '5', '', null], ['1:1은 빼고 2:1 레슨 10회요', '2', '', null], ['1:1은 안 하고 2:1로 10회요', '2', '', null], ['2:1 레슨 10회요', '5', '', 290000], ['1:1 레슨 20회요', '3', '', 880000],
  ]);
  shopAsks('1:1 개인레슨\n10회\n회당 69,000원\n20회\n회당 63,000원', [['1:1 개인레슨 열 번 할게요', '3:10', '', 690000], ['1:1 개인레슨 20회 등록할게요', '5:20', '', 1260000], ['1:1 개인레슨 10회요', '3', '', null], ['1:1 개인레슨 20회요', '5', '', null]]);
});

test('제목에 적은 가장 적은 금액과 한 묶음의 장수를 지킨다', () => {
  shopAsks('흑백 출력(8,000원 이하는 받지 않습니다)\n용지 금액\nA4 단면 40원\n컬러 출력\n용지 금액\nA4 단면 120원', [['A4 흑백 단면 150장이요', '3:150', '', null], ['A4 흑백 단면 200장이요', '3:200', '', null], ['A4 흑백 단면 201장이요', '3:201', '', 8040], ['A4 컬러 단면 10장이요', '6:10', '', 1200]]);
  shopAsks('흑백 출력\nA4\n단면 60원\n양면 100원\nA3\n단면 110원\n양면 190원', [['흑백 A3 양면 100장이요', '4:100', '', null], ['흑백 A3 양면 100장이요', '7:100', '', 19000], ['흑백 A4 양면 100장이요', '4:100', '', 10000], ['흑백 A4 양면 100장이요', '7:100', '', null]]);
  shopAsks('쿠폰 200장\n32,000원', [['쿠폰 이백장이요', '2:200', '', null], ['쿠폰 200장씩 두 명이요', '2:400', '', null], ['쿠폰 200장 부탁해요', '2', '', 32000], ['쿠폰 200장씩 3명이요', '2:3', '', 96000]]);
});

test('한 줄에 나란히 적은 둘째 값은 손님이 그것을 청했을 때만 낸다', () => {
  shopAsks('선반 설치 포함 90,000원 자재만 52,000원\n블라인드 설치 포함 110,000원 자재만 70,000원', [['선반 하나 달아주세요', '2', '', null], ['선반 설치 없이요', '1', '', null], ['선반은 제가 설치할게요', '1', '', null], ['블라인드 자재만 살게요', '4', '', 70000], ['블라인드 설치 포함이요', '3', '', 110000]]);
  shopAsks('한복 대여 45,000원 구매 180,000원\n드레스 대여 90,000원 구매 380,000원', [['한복 빌리고 싶어요', '2', '', null], ['드레스 하루 빌릴게요', '4', '', null], ['드레스 살게요', '3', '', null], ['드레스 살게요', '4', '', 380000]]);
  shopAsks('입장료 성인 11,000원 어린이 7,000원\n체험 성인 19,000원 어린이 14,000원', [['입장 어른 한 명이요', '2', '', null], ['입장 어른 한 명이요', '1', '', 11000]]);
});

test('두 가지를 시킨 손님에게 하나만 셈한 값을 내지 않는다', () => {
  shopAsks('제육도시락 8,200원\n불고기도시락 9,300원\n연어도시락 11,500원', [['제육 5개 불고기 5개요', '1:5', '', null], ['제육 5개 불고기 5개요', '1:5,2:5', '', 87500]]);
  shopAsks('백설기 1말 58,000원\n꿀떡 1kg 11,000원\n송편 1kg 14,000원', [['송편 2kg랑 꿀떡 1kg요', '3:2', '', null], ['송편 2kg랑 꿀떡 1kg요', '2', '', null], ['송편 2kg랑 꿀떡 1kg요', '2,3:2', '', 39000]]);
  shopAsks('꽃다발 S 33,000원 / M 47,000원 / L 78,000원\n꽃바구니 S 48,000원 / M 66,000원 / L 95,000원', [['꽃다발 M이랑 꽃바구니 S 하나씩요', '4', '', null], ['꽃다발 M이랑 꽃바구니 S 하나씩요', '2,4', '', 95000]]);
  shopAsks('요가\n주2회 월 110,000원\n주3회 월 140,000원\n필라테스\n주2회 월 190,000원\n주3회 월 260,000원', [['요가 주 2회랑 필라테스 주 2회요', '2', '', null], ['요가 주 2회랑 필라테스 주 2회요', '5', '', null], ['요가 주 2회랑 필라테스 주 2회요', '2,5', '', 300000]]);
  shopAsks('남성 커트 19,000원\n여성 커트 24,000원\n뿌리염색 58,000원\n전체염색 88,000원', [['커트랑 뿌리염색이요 여자예요', '3', '', null], ['커트랑 뿌리염색이요 여자예요', '2,3', '', 82000]]);
  // 이름 뒤에 센 수가 다르면 남의 개수를 붙인 것이다
  shopAsks('코트 14,000원\n와이셔츠 2,300원\n바지 4,500원', [['코트 하나랑 와이셔츠 세 장이요', '1:3,2:3', '', null], ['코트 하나랑 와이셔츠 세 장이요', '1,2:3', '', 20900]]);
});

test('한 사람마다 내는 값은 온 사람만큼, 여럿이 함께 쓰는 값은 정한 사람까지만 낸다', () => {
  shopAsks('증명사진 23,000원\n여권사진 24,000원', [['여권사진 3명이요', '2', '', null], ['여권사진 3명이요', '2:3', '', 72000], ['증명사진 두 명 찍을게요', '1', '', null]]);
  shopAsks('남성 커트 19,000원\n여성 커트 24,000원\n학생 커트 14,000원', [['여자 컷트 두 명이요', '2', '', null], ['여자 컷트 두 명이요', '2:2', '', 48000]]);
  shopAsks('수채화 원데이\n성인\n42,000원\n아동\n33,000원\n유화 원데이\n성인\n58,000원\n아동\n47,000원', [['유화 어른 두 명이요', '8', '', null], ['유화 어른 두 명이요', '8:2', '', 116000]]);
  shopAsks('퍼스널컬러 진단 78,000원 (2인 140,000원)\n메이크업 레슨 95,000원 (2인 170,000원)', [['퍼스널컬러 친구랑 둘이요', '1', '', null], ['퍼스널컬러 세 명이요', '2', '', null], ['퍼스널컬러 친구랑 둘이요', '2', '', 140000]]);
  shopAsks('A동 (기준 4인/최대 6인) 평일 140,000원 주말 190,000원\nB동 (기준 8인/최대 12인) 평일 240,000원 주말 330,000원\n인원 추가 1인 15,000원', [['A동 평일 1박 5명이요', '1', '', null], ['A동 평일 1박 5명이요', '1', '5', 155000], ['A동 평일 1박 7명이요', '1', '5:3', null], ['A동 평일 4명이요', '1', '', 140000]]);
  shopAsks('평일 1시간 18,000원\n주말 1시간 27,000원\n평일 종일 140,000원\n주말 종일 210,000원\n인원 추가 1인 4,000원 (기본 6인)', [['평일 3시간 8명이요', '1:3', '', null], ['평일 3시간 8명이요', '1:3', '5:2', 62000], ['1월 6일 수요일 3시간 8명이요', '1:3', '5:2', 62000, '2027-01-06'], ['평일 3시간 5명이요', '1:3', '', 54000]]);
});

test('여러 달과 며칠, 한 번만인 주말은 말한 만큼만 셈한다', () => {
  shopAsks('요가\n주2회 월 110,000원\n주3회 월 140,000원\n3개월 등록 시 10% 할인', [['요가 주3회 3개월 등록할게요', '3', '4', null], ['요가 주 3회 세 달 끊을게요', '3', '4', null], ['요가 주3회 3개월 등록할게요', '3:3', '4', 378000]]);
  shopAsks('조명 렌탈\n1일 18,000원\n2일 32,000원\n3일 43,000원\n일주일 75,000원', [['3일 빌릴게요', '4', '', 43000], ['조명 3일 빌리고 싶어요', '4', '', 43000], ['사흘 빌릴게요', '4', '', 43000], ['이틀이요', '3', '', 32000], ['3일 빌릴게요', '3', '', null]]);
  shopAsks('정규 월 4회 150,000원\n정규 월 8회 270,000원\n주말은 1회당 4,000원 추가', [['월 4회로 등록하고 한 번은 주말에 갈게요', '1', '3:4', null], ['월 4회로 등록하고 한 번은 주말에 갈게요', '1', '3', 154000], ['월 4회 다 주말에요', '1', '3:4', 166000], ['월 4회 다 주말에요', '1', '3', null]]);
  shopAsks('목욕\n~5kg 23,000원\n5~8kg 28,000원\n8kg~ 33,000원\n전체미용\n~5kg 43,000원\n5~8kg 52,000원\n8kg~ 63,000원', [['6kg 전체미용이요', '7', '', 52000], ['7kg 강아지 목욕이요', '3', '', 28000], ['10kg 비숑 목욕이요', '4', '', 33000], ['6kg 전체미용이요', '6', '', null]]);
});

test('긴 것과 아이 것, 다른 데를 고칠 손님에게 보통 줄의 값을 내지 않는다', () => {
  shopAsks('코트 14,000\n롱코트 17,000\n패딩 14,000 / 롱패딩 19,000\n운동화 5,500 (어린이 3,500)', [['긴 코트 하나 맡길게요', '1', '', null], ['긴 코트 하나 맡길게요', '2', '', 17000], ['애기 운동화 두 켤레요', '5:2', '', null], ['어린이 운동화 두 켤레요', '6:2', '', 7000], ['패딩 두 개요 하나는 롱이에요', '3:2', '', null]]);
  shopAsks('바지 기장 4,500원\n청바지 기장 6,500원\n바지 허리 9,000원\n지퍼 교체 바지 9,000원 / 점퍼 23,000원', [['점퍼 지퍼 교체요', '4', '', null], ['점퍼 지퍼 교체요', '5', '', 23000], ['청바지 허리 줄여주세요', '2', '', null], ['청바지 기장 줄여주세요', '2', '', 6500]]);
  shopAsks('백설기 1말 58,000원 반말 33,000원\n꿀떡 1kg 11,000원', [['백설기 반 말', '1', '', null], ['백설기 한 말 반이요', '1', '', null], ['백설기 반말이요', '2', '', 33000], ['백설기 한 말이요', '1', '', 58000]]);
  shopAsks('침대 매트리스\n싱글 원 매트 58,000원\n더블/퀸 원 매트 78,000원\n더블/퀸 투 매트 99,000원\n킹 원 매트 88,000원', [['퀸 매트리스 청소요', '3', '', null], ['퀸 매트리스 한 개요', '4', '', null], ['퀸 원 매트 하나요', '3', '', 78000], ['퀸 투 매트 하나요', '4', '', 99000]]);
  shopAsks('싱글 매트리스 57,000원\n슈퍼싱글 매트리스 67,000원\n퀸 매트리스 88,000원', [['슈싱 매트리스 하나 청소해 주세요', '2', '', 67000], ['슈싱 매트리스 하나 청소해 주세요', '1', '', null]]);
  shopAsks('벽걸이 68,000원\n스탠드 98,000원\n천장형 1way 88,000원\n천장형 4way 125,000원', [['천장형 1대요', '3', '', null], ['천장형 1way 1대요', '3', '', 88000], ['천장형인데 한쪽으로만 바람이 나와요 한 대요', '3', '', 88000]]);
  shopAsks('방향제 100ml 18,000원\n방향제 200ml 27,000원', [['큰 방향제 두 개요', '2:2', '', 54000], ['큰 방향제 두 개요', '1:2', '', null], ['작은 방향제 하나요', '1', '', 18000]]);
  shopAsks('커튼 1폭 9,000원\n카펫 1장 18,000원', [['커튼 두 폭이요', '1:2', '', 18000], ['커튼 4폭 맡길게요', '1', '', null]]);
});

test('받지 않는 곳의 출장비와 다른 지역의 배달비를 더하지 않는다', () => {
  shopAsks('돌잔치 스냅 380,000원\n본식 스냅 570,000원\n출장비 서울 무료, 경기 40,000원', [['본식 스냅이요 서울이에요', '2', '3', null], ['돌잔치 스냅 서울 강남요', '1', '3', null], ['본식 스냅 경기도 분당요', '2', '3', 610000]]);
  shopAsks('꽃바구니 M 66,000원\n배달비 관내 4,000원, 관외 9,000원', [['꽃바구니 M 하나 관내 배달이요', '1', '3', null], ['꽃바구니 M 하나 관내 배달이요', '1', '2', 70000]]);
});

test('매트를 한 장 쓰는지 두 장 쓰는지, 합친 금액의 문턱과 두 집 할인을 손님 말로 가른다', () => {
  const mats = '매트리스 청소\n퀸 원매트 72,000원\n퀸 투매트 93,000원\n킹 원매트 84,000원\n킹 투매트 104,000원\n소파\n1개 의뢰시 기본 60,000원\n2가구 이상 의뢰시 10%할인';
  shopAsks(mats, [
    ['킹사이즈고 두 장 쓰는 거 아니고 한 장짜리예요', '4', '', 84000], ['킹사이즈고 두 장 쓰는 거 아니고 한 장짜리예요', '5', '', null], ['퀸 매트리스 2단이에요', '3', '', 93000], ['퀸 매트리스 2단이에요', '2', '', null], ['퀸 매트리스 청소요', '2', '', null],
    ['앞집이랑 같이 맡겨요. 저희는 퀸 투매트 한 개, 앞집은 킹 원매트 한 개고요. 두 집이에요', '3,4', '8', 159300],
  ]);
  shopAsks('흑백 인쇄(전체금액이 8,000원 이하는 주문받지 않습니다)\nA4 단면 40원\n제본\n무선제본 2,500원', [['흑백 A4 단면 150장 무선제본으로 한 권이요', '2:150,4', '', 8500], ['흑백 A4 단면 100장 무선제본으로 한 권이요', '2:100,4', '', null]]);
});

test('같은 문의는 몇 번을 셈해도 값이 같고, 「둘 주세요」와 줄여 부른 이름의 수를 읽는다', () => {
  const t = tableOf('마사지 오일 50ml 12,000원\n마사지 오일 100ml 21,000원', '');
  assert.deepEqual(Array.from({ length: 4 }, () => total(t, { lines: [{ n: 2, count: 2 }], rules: [], date: '', human: false }, '큰 오일 두 개 주세요', { today: '2026-12-26' }).won), [42000, 42000, 42000, 42000]);
  shopAsks('볶음참깨 13,000원\n들깨가루 9,000원', [['참깨 둘 주세요', '1:2', '', 26000], ['참깨 둘 주세요', '1', '', null], ['참깨 하나 들깨 둘 주세요', '1:2,2', '', null]]);
  shopAsks('한우 채끝 1++ 100g 19,000원\n한우 채끝 1+ 100g 15,000원', [['채끝 1++로 200g 주세요', '1:2', '', 38000], ['채끝 1++로 200g 주세요', '2:2', '', null]]);
  shopAsks('아반떼 유리막 180,000원\nG80 유리막 260,000원', [['G80 유리막 한 대요', '2', '', 260000], ['G80 유리막 한 대요', '1', '', null]]);
});

test('시킨 것을 빠뜨렸거나 이웃 줄을 고른 답은 사장님께 넘긴다', () => {
  shopAsks('업라이트 피아노 조율 90,000원\n디지털 피아노 점검 60,000원\n업라이트 피아노 운반 130,000원', [['업라이트 피아노 조율이요', '1', '', 90000], ['업라이트 피아노 조율이요', '2', '', null], ['업라이트 옮기고 조율까지요', '1', '', null], ['업라이트 옮기고 조율까지요', '1,3', '', 220000]]);
  shopAsks('손목시계 배터리 8,000원\n시계줄 교체 15,000원', [['손목시계 배터리 갈고 줄도 갈아주세요', '1', '', null], ['손목시계 배터리 갈고 줄도 갈아주세요', '1,2', '', 23000]]);
  shopAsks('방등 설치 20,000원\n기존 등 철거 5,000원', [['방등 세 개 설치해 주세요 기존 거는 떼 주시고요', '1:3,2', '', null], ['방등 세 개 설치해 주세요 기존 거는 떼 주시고요', '1:3,2:3', '', 75000]]);
  shopAsks('합지 도배 방 1개 170,000원\n합지 도배 거실 240,000원\n실크 도배 방 1개 270,000원\n실크 도배 거실 390,000원', [['거실 실크로 하고 방 하나는 합지요', '4,1', '', 560000], ['거실 실크로 하고 방 하나는 합지요', '2,1', '', null], ['방 두 개 합지로요', '1:2', '', 340000], ['방 두 개 합지로요', '2:2', '', null]]);
});

test('출장비는 와 달라는 손님에게 여쭙고, 고장마다 다르면 말한 고장의 것만 더한다', () => {
  const later = tableOf('세탁기 청소 90,000원\n출장비 20,000원', ''), one = total(later, { lines: [{ n: 1, count: 1 }], rules: [], date: '', human: false }, '세탁기 청소 얼마예요', { today: '2026-12-26' });
  assert.equal(one.won, 90000);
  assert.deepEqual(one.later, [{ text: '출장비 20,000원', won: 20000 }]);
  shopAsks('에어컨 청소 82,000원\n구리시 출장비 15,000원\n하남시 출장비 25,000원', [['에어컨 청소 구리시예요', '1', '', null], ['에어컨 청소 구리시예요', '1', '3', null], ['에어컨 청소 구리시예요', '1', '2', 97000], ['하남시로 와 주세요 에어컨 청소요', '1', '3', 107000], ['에어컨 청소 얼마예요', '1', '', 82000]]);
});

test('사람 수는 찍거나 받는 사람만, 총원과 묶음을 견주어 센다', () => {
  shopAsks('여권사진 18,000원', [['여권사진 두 명 중 한 명만 찍으려고요', '1', '', 18000], ['여권사진 두 명 중 한 명만 찍으려고요', '1:2', '', null], ['세 명 가는데 한 명만 여권사진이요', '1:3', '', null], ['여권사진 네 명 예약했는데 한 명은 못 가요', '1:4', '', null], ['여권사진 네 명 예약했는데 한 명은 못 가요', '1:3', '', 54000], ['여권사진 3~4명 얼마예요', '1:4', '', null], ['여권사진 세 명이나 네 명이요', '1:7', '', null], ['여권사진 네 명이요', '1:4', '', 72000]]);
  shopAsks('커트 19,000원\n염색 55,000원', [['커트 2명, 염색 1명이요', '1:2,2', '', 93000], ['커트 2명, 염색 1명이요', '1:2,2:2', '', null], ['염색 두 명 커트 한 명이요', '2:2,1', '', 129000], ['염색 두 명 커트 한 명이요', '2:2,1:2', '', null]]);
  shopAsks('글램핑 2인 기준 90,000원\n인원 추가 1인당 15,000원', [['글램핑 남자 3명 여자 2명 총 5명이요', '1', '2:3', 135000], ['글램핑 남자 3명 여자 2명 총 5명이요', '1', '2', null], ['글램핑 성인 2명 아이 1명이요', '1', '2', 105000]]);
  shopAsks('글램핑 (최대 4인) 110,000원\n숯불 20,000원', [['글램핑 어른 3명 아이 3명이요', '1', '', null], ['글램핑 5명이요 숯불도 할게요', '1,2', '', null], ['글램핑 4명이요 숯불도 할게요', '1,2', '', 130000]]);
});

test('폭으로 말한 크기와 물린 용지, 표에 없는 비율은 짐작하지 않는다', () => {
  shopAsks('강아지 목욕 3kg 이하 24,000원\n강아지 목욕 3kg 초과 5kg 이하 29,000원\n강아지 목욕 5kg 초과 7kg 이하 34,000원', [['강아지 목욕 2-4kg 정도예요', '2', '', null], ['강아지 목욕 4에서 6kg 사이예요', '3', '', null], ['강아지 목욕 2~3kg 정도예요', '1', '', 24000], ['강아지 목욕 6-7kg이에요', '3', '', 34000], ['강아지 목욕 3~5kg요', '2', '', 29000], ['강아지 목욕 5~7kg 얼마예요', '2', '', null]]);
  shopAsks('흑백 출력 A4 90원 A3 180원', [['흑백 출력 A4 말고 A3로 10장이요', '1:10', '', null], ['흑백 출력 A4는 안 하고 A3만 10장이요', '1:10', '', null], ['흑백 출력 A4는 안 하고 A3만 10장이요', '2:10', '', 1800], ['흑백 출력 A4에서 A3로 바꿀게요 10장이요', '2:10', '', 1800]]);
  shopAsks('필라테스 1:1 개인레슨\n10회 480,000원\n필라테스 2:1 듀엣레슨\n10회 290,000원', [['필라테스 3:1 레슨 10회요', '2', '', null], ['필라테스 3:1 레슨 10회요', '4', '', null], ['필라테스 2:1 레슨 10회요', '4', '', 290000]]);
});

test('뒤로 미룬 때는 산 기간이 아니고, 달까지 적은 인상과 숫자로 적은 날을 지킨다', () => {
  shopAsks('헬스 월 80,000원\n3개월 이상 등록 시 10% 할인', [['헬스 3개월 뒤에 한 달 등록할게요', '1:3', '2', null], ['헬스 3개월 뒤에 한 달 등록할게요', '1', '', 80000], ['헬스 3개월 등록할게요', '1:3', '2', 216000]]);
  shopAsks('수영 1회 17,000원 (2027년 7월부터 19,000원)', [['2027년 3월 3일 수영 1회요', '1', '', 17000, '2027-03-03'], ['2027년 3월 3일 수영 1회요', '2', '', null, '2027-03-03'], ['2027년 8월 3일 수영 1회요', '1', '', null, '2027-08-03'], ['2027년 8월 3일 수영 1회요', '2', '', 19000, '2027-08-03']]);
  shopAsks('수영 1회 17,000원 (2027년 19,000원)', [['2027-01-04 수영 1회요', '1', '', null], ['2027-01-04 수영 1회요', '1', '', null, '2026-01-04'], ['2027/1/4 수영 1회요', '2', '', 19000], ['수영 1회 얼마예요', '1', '', 17000]]);
  shopAsks('피아노 레슨 10회 회당 28,000원\n주말은 1회당 4,000원 추가', [['피아노 레슨 10회 중 주말은 한 번만 갈게요', '1', '2', null], ['피아노 레슨 10회 중 주말은 한 번만 갈게요', '1:10', '2', 284000], ['피아노 레슨 10회 등록하면 한 번에 얼마예요?', '1', '', 28000]]);
});

test('받지 않는 부가세와 할인에서 빼 둔 추가비를 셈하지 않고, 같은 크기표와 다음 줄의 종류를 가른다', () => {
  for (const note of ['부가세를 따로 받지 않습니다', '부가세 10%를 별도로 청구하지 않습니다', 'VAT 10%를 추가 청구하지 않습니다', '부가세를 더 받지 않습니다']) shopAsks(`전단지 100장 23,000원\n${note}`, [['전단지 100장이요', '1', '', 23000]]);
  shopAsks('전단지 100장 23,000원\n부가세 10% 별도, 배송비는 받지 않습니다', [['전단지 100장이요', '1', '', 25300]]);
  shopAsks('딸기 케이크 32,000원\n보냉백 추가 2,000원\n딸기 케이크 3만원 이상 구매 시 딸기 케이크만 10% 할인 (보냉백 제외)', [['딸기 케이크 하나 보냉백도 해주세요', '1', '2,3', 30800], ['딸기 케이크 하나 주세요', '1', '3', 28800]]);
  assert.deepEqual(tableOf('매트리스 청소\n싱글 4만원 퀸 6만원\n이불 세탁\n싱글 2만원 퀸 3만원', '').lines.map(x => x.text), ['매트리스 청소 싱글', '매트리스 청소 퀸', '이불 세탁 싱글', '이불 세탁 퀸']);
  assert.deepEqual(tableOf('외부 세차 31,000원 내외부 세차 52,000원', '').lines.map(x => [x.text, x.from]), [['외부 세차', false], ['내외부 세차', false]]);
  shopAsks('에어컨 청소 벽걸이 72,000원\n스탠드 125,000원', [['스탠드 에어컨 청소 얼마예요', '1', '', null], ['스탠드 에어컨 청소 얼마예요', '2', '', 125000], ['벽걸이 에어컨 청소 얼마예요', '1', '', 72000]]);
  shopAsks('자유권 비회원가 14,000원\n자유권 회원가 9,000원', [['회원인데 자유권 한 장 주세요', '1', '', null], ['회원인데 자유권 한 장 주세요', '2', '', 9000], ['비회원이에요 자유권 한 장이요', '1', '', 14000]]);
});

test('주일과 평대, 박과 일, 쉬는 날을 뜻대로 읽는다', () => {
  shopAsks('캠코더 대여 일주일 48,000원\n2주일 70,000원\n3주일 93,000원\n택배 수령과 반납은 평일에만 가능합니다', [['캠코더 3주 빌릴게요 1월 14일에 찾으러 갈게요', '3', '', 93000, '2027-01-14'], ['캠코더 3주 빌릴게요 1월 14일에 찾으러 갈게요', '2', '', null, '2027-01-14'], ['캠코더 일주일 빌릴게요 토요일에 받을 수 있죠?', '1', '', null, '2027-01-02']]);
  shopAsks('캠코더 대여 일주일 48,000원\n캠코더 대여 이주일 70,000원', [['캠코더 일주일 빌릴게요', '1', '', 48000], ['캠코더 이주일 빌릴게요', '2', '', 70000], ['캠코더 1주 빌릴게요', '2', '', null], ['캠코더 열흘 빌릴게요', '1', '', null], ['캠코더 한 달 빌릴게요', '2', '', null], ['캠코더 3주 빌릴게요', '1', '', null]]);
  shopAsks('액션캠 1박 2일 21,000원\n액션캠 2박 3일 34,000원', [['액션캠 2박3일만 빌리면 얼마예요', '2', '', 34000], ['액션캠 두 대 2박3일이요', '2:2', '', 68000], ['액션캠 두 대 2박3일이요', '2', '', null], ['액션캠 2박3일만 빌리면 얼마예요', '1', '', null]]);
  shopAsks('연습실 평일 1시간 11,000원\n연습실 일요일 1시간 16,000원', [['연습실 일요일에 두 시간이요', '1:2', '', null, '2026-12-27'], ['연습실 일요일에 두 시간이요', '2:2', '', 32000, '2026-12-27']]);
  shopAsks('20평대 입주청소 235,000원\n30평대 입주청소 325,000원', [['27평 입주청소 얼마예요?', '1', '', 235000], ['31평 입주청소 얼마예요?', '1', '', null], ['30평 입주청소 얼마예요?', '1', '', null]]);
  shopAsks('30평 대청소 310,000원\n40평 대청소 420,000원', [['35평 대청소 얼마예요?', '1', '', null]]);
  for (const rest of ['매주 월요일 휴무', '정기휴무 : 월요일', '월요일은 쉽니다']) shopAsks(`커트 21,000원\n${rest}`, [['커트 월요일에 할게요', '1', '', null, '2026-12-28'], ['커트 수요일에 할게요', '1', '', 21000, '2026-12-30']]);
  shopAsks('원데이 클래스 52,000원\n클래스는 주말에만 운영합니다', [['원데이 클래스 한 명 수요일에 되나요', '1', '', null, '2026-12-30'], ['원데이 클래스 한 명 토요일에 갈게요', '1', '', 52000, '2027-01-02']]);
  shopAsks('대관료 3만원(부가세별도) / 시간', [['대관 두 시간이요', '1', '', null], ['대관 두 시간이요', '1:2', '', 66000]]);
});

test('돌려 부른 이름은 제 줄이 따로 없을 때만 근거가 된다', () => {
  shopAsks('쇼콜라 마들렌 2,600원\n바닐라 마들렌 2,100원', [['초코 마들렌 열 개요', '1:10', '', 26000], ['초코 마들렌 열 개요', '2:10', '', null]]);
  shopAsks('초코 마들렌 2,100원\n쇼콜라 마들렌 2,600원', [['쇼콜라 마들렌 열 개요', '1:10', '', null], ['초코 마들렌 열 개요', '2:10', '', null]]);
  shopAsks('주얼리 촬영 31,000원\n의류 촬영 22,000원', [['목걸이 촬영 하나요', '1', '', 31000], ['목걸이 하나 팔찌 하나 촬영이요', '1', '', null], ['목걸이 하나 팔찌 하나 촬영이요', '1:2', '', 62000]]);
  shopAsks('주얼리 촬영 31,000원\n귀걸이 촬영 22,000원', [['귀걸이 촬영 하나요', '1', '', null], ['귀걸이 촬영 하나요', '2', '', 22000]]);
  shopAsks('초등 수학 210,000원\n중등 수학 260,000원', [['초5 한 명 초3 한 명이요', '1', '', null], ['초5 한 명 초3 한 명이요', '1:2', '', 420000], ['초5 한 명 중2 한 명이요', '1:2', '', null], ['초5 한 명 중2 한 명이요', '1,2', '', 470000]]);
  shopAsks('회오리감자 4,100원\n튀김 4종 3,200원', [['회오리 감자튀김 두 개요', '1:2', '', 8200], ['회오리감자 하나 튀김 4종 하나요', '1', '', null]]);
  shopAsks('떡볶이 4,100원\n튀김 3,200원', [['떡볶이튀김 하나씩이요', '1', '', null]]);
  shopAsks('1톤 용달 (서울 시내) 81,000원\n1톤 용달 (서울-경기) 121,000원', [['1톤 용달이요 서울에서 서울로 가요', '1', '', 81000], ['1톤 용달이요 서울에서 수원으로 가요', '1', '', null], ['1톤 용달이요 서울에서 수원으로 가요', '2', '', 121000]]);
  shopAsks('딸기 케이크 31,000원\n초코 케이크 36,000원', [['딸기 말구 초코 케이크 하나요', '2', '', 36000], ['딸기 말구 초코 케이크 하나요', '1', '', null]]);
});

test('앞뒤 바퀴와 함께 가는 값, 크기가 다른 줄을 가른다', () => {
  shopAsks('타이어 교환 16,000원\n튜브 교환 11,000원\n타이어 튜브 동시교환 23,000원', [['타이어 교환이요', '3', '', null], ['타이어랑 튜브 둘 다 교환이요', '3', '', 23000], ['앞뒤 타이어 교환이요', '1', '', null], ['앞뒤 타이어 교환이요', '1:2', '', 32000], ['타이어 교환이요 앞뒤 다요', '1', '', null], ['앞뒤 타이어 둘 다 교환이요', '3', '', null]]);
  shopAsks('튜브 교환 14인치 ~ 26인치 16,000원\n27.5인치 튜브 19,000원', [['27.5인치 튜브만 갈아 주세요', '2', '', 19000], ['27.5인치 튜브만 갈아 주세요', '1', '', null]]);
  shopAsks('타이어 교환 27인치 ~ 29인치 31,000원\n튜브 교환 14인치 ~ 26인치 16,000원', [['27.5인치 타이어랑 튜브 교환이요', '1', '', null]]);
});

test('글자 수와 한 사람 것에만 청한 꾸밈은 그만큼만 더한다', () => {
  shopAsks('수제 도장 31,000원\n문구 20자 내외 +5,000원\n한자 추가 4,000원', [['도장 하나 문구는 스무 글자 정도요', '1', '2', 36000], ['도장 하나 문구는 열 글자 정도요', '1', '2', null], ['도장 하나 한자로 해 주세요', '1', '3', 35000], ['도장 하나 한자는 아니구요 한글로 해 주세요', '1', '3', null]]);
  shopAsks('수제 도장 31,000원\n20자 초과 시 5,000원 추가', [['도장 하나 스무 글자로 해 주세요', '1', '2', null], ['도장 하나 스물다섯 글자로 해 주세요', '1', '2', 36000]]);
  shopAsks('수제 도장 31,000원\n각인 한자당 500원', [['도장 하나 각인 다섯 글자요', '1', '2', null], ['도장 하나 각인 다섯 글자요', '1', '2:5', 33500]]);
  shopAsks('수제 도장 31,000원\n별그림 +3,000원 (개수마다)', [['도장 두 개요. 제 거에는 별 그림 넣어 주시고 남편 거는 그냥 주세요', '1:2', '2', 65000], ['도장 두 개요. 제 거에는 별 그림 넣어 주시고 남편 거는 그냥 주세요', '1:2', '2:2', null], ['도장 두 개요. 제 거에는 별 그림 넣어 주시고 남편 거도 그렇게요', '1:2', '2', null], ['도장 두 개 다 별그림 넣어 주세요', '1:2', '2:2', 68000]]);
});

test('주와 달로 적은 만드는 날을 지키고, 쉬는 날은 그 말에 붙은 요일만 본다', () => {
  for (const note of ['제작 2주', '제작 기간 3~4주', '제작 기간 약 한 달', '제작 기간은 일주일입니다', '1개월 전 예약 필수', '주문 후 2~3일 이내 발송', '결제 확인 후 3일 내 출고됩니다'])
    shopAsks(`명패 31,000원\n${note}`, [['명패 하나 12월 28일까지 될까요', '1', '', null, '2026-12-28'], ['명패 하나 2월 10일까지 될까요', '1', '', 31000, '2027-02-10']]);
  for (const note of ['수리 보증 3개월', '작업물 보관 2주', '희망 수령일은 주문일 기준 1달 이내', '발송 후 1~2일 소요', '교환은 일주일 이내'])
    shopAsks(`명패 31,000원\n${note}`, [['명패 하나 12월 28일까지 될까요', '1', '', 31000, '2026-12-28']]);
  shopAsks('커트 21,000원\n일요일 휴무, 토요일 3시 마감', [['커트 토요일에 할게요', '1', '', 21000, '2027-01-02'], ['커트 일요일에 할게요', '1', '', null, '2026-12-27']]);
  shopAsks('주얼리 세척 8,100원', [['목걸이 두 개 반지 하나 세척해 주세요', '1:2', '', null]]);
});

test('방과 바퀴를 한 집과 한 벌로 세고, 크기만 다른 줄을 함께 부르면 모두 본다', () => {
  shopAsks('원룸 도배 200,000원\n투룸 도배 300,000원\n쓰리룸 도배 450,000원', [['방 두 개 도배 얼마예요', '2', '', 300000], ['방 두 개 도배 얼마예요', '2:2', '', null], ['방 셋인 집 도배요', '3', '', 450000], ['방 세 개 중 두 개만 도배할게요', '3', '', null], ['투룸인데 방 하나만 도배요', '2', '', null], ['방 두 개짜리 집 두 채 도배요', '2:2', '', 600000]]);
  shopAsks('도배 방 1개당 80,000원\n도배 거실 150,000원', [['방 두 개 도배해 주세요', '1:2', '', 160000], ['방 두 개 도배해 주세요', '1', '', null]]);
  shopAsks('타이어 교체 25,000원\n튜브 교체 12,000원\n브레이크 패드 앞뒤 세트 60,000원\n타이어 튜브 동시교환 33,000원', [['앞뒤 타이어 갈아 주세요', '1:2', '', 50000], ['타이어 앞뒤 다 교체할게요', '1', '', null], ['앞뒤 타이어 봐 주시고 뒤 타이어만 갈아 주세요', '1', '', 25000], ['브레이크 패드 앞뒤 다 갈아 주세요', '3', '', 60000], ['브레이크 패드 앞뒤 다 갈아 주세요', '3:2', '', null], ['앞뒤 타이어 바꾸고 싶어요', '4:2', '', null]]);
  shopAsks('꽃다발 소 30,000원\n꽃다발 중 50,000원\n꽃다발 대 80,000원', [['꽃다발 소 두 개, 대 하나요', '1:2', '', null], ['꽃다발 소 두 개, 대 하나요', '1:2,3', '', 140000], ['꽃다발 작은 거랑 큰 거 하나씩이요', '1', '', null], ['꽃다발 소 하나 말고 대 하나로 할게요', '3', '', 80000], ['꽃다발 대로 할게요 사진 중 하나 골라도 되죠?', '3', '', 80000]]);
});

test('물린 기간과 수단, 자격은 빼고 읽고, 사람과 글자로 센 것도 빠뜨리지 않는다', () => {
  shopAsks('한복 대여 1일 30,000원\n한복 대여 3일 60,000원', [['한복 하루는 짧아서 3일로 할게요', '1', '', null], ['한복 하루는 짧아서 3일로 할게요', '2', '', 60000], ['한복 3일이요', '2', '', 60000], ['한복 1월 13일에 하루 빌릴게요', '1', '', 30000, '2027-01-13']]);
  shopAsks('정수기 대여 1개월 30,000원', [['정수기 일 년 쓸게요', '1', '', null], ['정수기 한 달만 대여할게요 2027년 1월 13일부터요', '1', '', 30000, '2027-01-13']]);
  shopAsks('캠코더 대여 일주일 48,000원\n2주일 70,000원', [['캠코더 한 대 2주 대여요', '1:2', '', null], ['캠코더 두 대 일주일 빌릴게요', '1:2', '', 96000]]);
  shopAsks('커플룸 1박 100,000원\n커플룸 2박 180,000원', [['커플룸 하룻밤이요', '1', '', 100000], ['커플룸 하룻밤이요', '2', '', null], ['커플룸 3박이요', '1:3', '', 300000]]);
  shopAsks('가족사진 4인 150,000원\n1인 추가 20,000원', [['가족사진 여섯 식구예요', '1', '', null], ['가족사진 어른 넷 아이 둘이요', '1', '2:2', 190000], ['가족사진 네 식구예요', '1', '', 150000], ['가족사진 총 5명이에요 부모님 2명 저희 2명', '1', '2', 170000]]);
  shopAsks('커트 19,000원\n염색 55,000원', [['커트 세 명에 염색 한 명이요', '1:3', '', null], ['커트 세 명에 염색 한 명이요', '1:3,2', '', 112000], ['커트 두 명이고 한 명만 염색이요', '1:2,2:2', '', null]]);
  shopAsks('수제 도장 31,000원\n각인 한자당 500원', [['도장 하나 각인 다섯 글자요', '1', '', null], ['도장 하나 각인 다섯 글자요', '1,2:5', '', 33500]]);
  shopAsks('수제 도장 31,000원\n문구 20자 초과 시 5,000원 추가', [['도장 하나 문구 25자요', '1', '', null], ['도장 하나 문구 25자요', '1', '2', 36000], ['도장 하나 문구 25자요', '1', '2:25', null], ['도장 하나 문구 12자요', '1', '', 31000]]);
  shopAsks('연습실 4인 기준 3만원(부가세 10% 별도) / 시간', [['연습실 2시간 3명이요', '1:2', '', 66000], ['연습실 2시간 3명이요', '1:6', '', null], ['연습실 2시간 3명이요', '1', '', null]]);
  shopAsks('쿠키 3,000원\n회원만 10% 할인', [['쿠키 하나요 회원 가입하면 할인되나요?', '1', '2', null], ['쿠키 하나요 회원이에요', '1', '2', 2700]]);
  shopAsks('벽걸이 설치 50,000원\n카드 결제 시 10% 추가', [['벽걸이 설치 카드로 하려다 이체할게요', '1', '2', null], ['벽걸이 설치 카드로 할게요', '1', '2', 55000]]);
  shopAsks('강아지 목욕 5kg 이하 29,000원\n강아지 목욕 5kg 초과 8kg 이하 34,000원', [['강아지 목욕 4kg 아니고 6kg이에요', '1,2', '', null], ['강아지 목욕 4kg 아니고 6kg이에요', '2', '', 34000]]);
  shopAsks('입주청소 20평대 235,000원\n입주청소 30평대 325,000원', [['입주청소 전용 27평 공급 34평이에요', '1,2', '', null]]);
  shopAsks('케이크 35,000원\n레터링 3,000원', [['케이크에 레터링 해 주세요', '1', '', null], ['케이크요 레터링은 안 해 주셔도 돼요', '1', '', 35000]]);
  shopAsks('도장 31,000원\n각인 +3,000원', [['도장 세 개요. 엄마 거랑 아빠 거에는 각인 넣어 주세요', '1:3', '2', null], ['도장 두 개요. 엄마 거에만 각인해 주세요', '1:2', '2', 34000 + 31000], ['도장 두 개요. 제 거에는 각인 넣어 주시고 남편 거에도 넣어 주세요', '1:2', '2', null]]);
});

test('쉬는 날과 배송하지 않는 날, 무료배송에서 뺀 곳을 지킨다', () => {
  shopAsks('케이크 30,000원\n평일 휴무', [['케이크 월요일에 찾을게요', '1', '', null, '2027-01-04'], ['케이크 토요일에 찾을게요', '1', '', 30000, '2027-01-09']]);
  shopAsks('케이크 30,000원\n화·목·금·토 예약 운영 · 일·월·수 휴무', [['케이크 화요일에 찾을게요', '1', '', 30000, '2027-01-05'], ['케이크 수요일에 찾을게요', '1', '', null, '2027-01-06']]);
  for (const note of ['주말은 배송 불가', '일요일은 배송이 안 됩니다', '배송은 월~금만 가능합니다', '일요일 배송 휴무'])
    shopAsks(`꽃다발 50,000원\n배송비 5,000원\n${note}`, [['꽃다발 일요일에 배송해 주세요', '1', '2', null, '2027-01-10'], ['꽃다발 금요일에 배송해 주세요', '1', '2', 55000, '2027-01-08']]);
  shopAsks('쿠키 3,000원\n택배비 4,000원\n3개 이상 무료배송 (제주 제외)', [['쿠키 3개 제주로 택배 보내 주세요', '1:3', '', null], ['쿠키 3개 제주로 택배 보내 주세요', '1:3', '2', 13000], ['쿠키 3개 서울로 택배요', '1:3', '', 9000]]);
});

test('건물 이름 뒤의 한 자리 동도 가리고, 우리말로 센 받아 둔 주문은 보내지 않는다', async () => {
  for (const detail of ['별빛빌라 2동 301호', '별빛아파트 1동 1203호', '가상빌딩 5동 402호로 보내 주세요']) assert.doesNotMatch(maskSaid(`쿠키 하나요. 배송지: 가상시 보기구 하늘로 123 ${detail}`), /\d+\s?(?:동|호)/);
  const canon = { oneLiner: '쿠키 가게', products: '쿠키', pricing: '쿠키 3,000원' };
  for (const [said, goes] of [['쿠키 두 개 주문했는데 한 개 더 늘려주세요', false], ['쿠키 3개 예약했는데 한 개만 빼주세요', false], ['쿠키 두 개 예약 취소 부탁드려요', false], ['쿠키 세 개 새로 주문할게요', true]]) {
    let sent = false;
    await readAsk({ said, fields: {} }, canon, { send: async () => { sent = true; return null; } });
    assert.equal(sent, goes, said);
  }
});

test('건물 이름 뒤에 붙임표로 이은 동과 호도 가린다', () => {
  for (const detail of ['별빛아파트 103-1203호', '별빛아파트 103동-1203호이에요', '별빛아파트 103 - 1203호', '별빛아파트 103-1203 입니다', '103동 1203호']) assert.doesNotMatch(maskSaid(`쿠키 하나요. 배송지: 가상시 보기구 하늘로 123 ${detail}`), /1203/, detail);
});

test('하려다 만 기간은 물리고, 날짜로 말한 3일은 사흘이 아니다', () => {
  shopAsks('한복 대여 1일 31,000원\n한복 대여 3일 62,000원', [
    ...['3일로 할까 하다가 하루만 할게요', '3일 빌리려고 했는데 하루면 돼요', '이틀로 하려다 하루만요', '사흘 생각했는데 하루만 할게요'].flatMap(t => [[`한복 ${t}`, '2', '', null], [`한복 ${t}`, '1', '', 31000]]),
    ['한복 3일 대여해서 4일에 반납할게요', '2', '', null], ['한복 3일 대여할게요 하루요', '1', '', 31000], ['다음 달 3일 대여 부탁드려요 한복 하루요', '2', '', null], ['한복 3일이요', '2', '', 62000], ['한복 하루는 짧아서 3일로 할게요', '2', '', 62000],
    ['한복 3박 4일 빌릴게요', '2', '', null], ['한복 2박 3일 빌릴게요', '2', '', 62000],
  ]);
});

test('원룸이라고 부른 손님의 방 두 개는 두 곳이고, 화장실 수는 맡기는 수가 아니다', () => {
  shopAsks('원룸 1박 81,000원\n투룸 1박 122,000원\n쓰리룸 1박 163,000원', [['원룸 방 두 개 1박 예약할게요', '1:2', '', 162000], ['원룸 방 두 개 1박 예약할게요', '2', '', null], ['원룸 1박 방 세 개', '1:3', '', 243000]]);
  shopAsks('투룸 도배 310,000원\n쓰리룸 도배 460,000원', [['방 세 개, 화장실 두 개 도배요', '2', '', 460000], ['방 세 개, 화장실 두 개 도배요', '2:2', '', null], ['방 세 개 중 두 곳만 도배요', '2:2', '', null]]);
});

test('두 명이 커트와 염색을 함께 받으면 둘 다 두 명이다', () => {
  shopAsks('커트 21,000원\n염색 58,000원', [['두 명 커트랑 염색이요', '1:2,2', '', null], ['두 명 커트하고 염색할게요', '1:2,2', '', null], ['친구랑 둘이 커트하고 염색할게요', '1:2,2', '', null], ['두 명 커트랑 염색이요', '1:2,2:2', '', 158000], ['두 명 커트하는데 저만 염색할게요', '1:2,2', '', 100000], ['두 명이요 딸은 커트 저는 염색이요', '1,2', '', 79000], ['커트 두 명, 염색 한 명이요', '1:2,2', '', 100000]]);
  shopAsks('성인 커트 21,000원\n아동 커트 15,000원', [['어른 두 명이랑 아이 커트요', '1:2,2', '', 57000]]);
});

test('돌려 부른 둘과 크기 둘은 하나 값으로 내지 않는다', () => {
  shopAsks('주얼리 촬영 22,000원\n귀걸이 촬영 16,000원', [['목걸이랑 팔찌 촬영이요', '1', '', null], ['목걸이랑 팔찌 촬영이요', '1:2', '', 44000], ['목걸이랑 귀걸이 촬영이요', '1,2', '', 38000], ['팔찌 말고 목걸이만 촬영이요', '1', '', 22000]]);
  shopAsks('초등 수학 210,000원\n중등 수학 260,000원\n고등 수학 310,000원', [['초5 하나 중1 하나 수학이요', '1', '', null], ['초5랑 중1 수학이요', '1,2', '', 470000], ['중3인데 고등 수학 선행하고 싶어요', '3', '', 310000]]);
  shopAsks('반팔티 S 12,000원\n반팔티 M 13,000원\n반팔티 L 14,000원', [['반팔티 M 두 장 L 한 장이요', '2:2', '', null], ['반팔티 M 두 장 L 한 장이요', '2:2,3', '', 40000], ['반팔티 M이나 L 하나요', '2', '', null], ['반팔티 S 말고 M으로 두 장이요', '2:2', '', 26000]]);
  shopAsks('꽃다발 소 31,000원\n꽃다발 중 52,000원\n꽃다발 대 83,000원', [['꽃다발 소하고 대 주세요', '1', '', null], ['꽃다발 중자로 하나요', '2', '', 52000]]);
  shopAsks('키즈 커트 15,000원', [['7살 하나 5살 하나 3살 하나 커트요', '1', '', null], ['7살 하나 5살 하나 3살 하나 커트요', '1:3', '', 45000]]);
});

test('저마다 새긴 이름과 앞뒤 바퀴, 한 집의 두 면적을 제 수로 센다', () => {
  shopAsks('텀블러 21,000원\n각인 +3,000원', [['텀블러 두 개요. 제 거에는 각인 지수, 친구 거에는 민호 부탁드려요', '1:2', '2', null], ['텀블러 두 개요. 제 거에는 각인 넣어 주시고 남편 거는 그냥 주세요', '1:2', '2', 45000], ['제 거랑 남편 거 텀블러 두 개요. 제 거에는 각인 넣고 남편 거는 그냥이요', '1:2', '2', 45000]]);
  shopAsks('타이어 교체 26,000원\n튜브 교체 12,000원', [['앞 타이어랑 뒤 타이어 교체요', '1', '', null], ['앞 타이어랑 뒤 타이어 교체요', '1:2', '', 52000], ['뒷타이어 갈아 주세요', '1', '', 26000]]);
  shopAsks('입주청소 20평대 236,000원\n입주청소 30평대 327,000원', [['입주청소 34평(전용 25평)이요', '1,2', '', null], ['입주청소 25평 34평 두 집이요', '1,2', '', 563000]]);
  shopAsks('강아지 목욕 5kg 이하 29,000원\n강아지 목욕 5kg 초과 8kg 이하 34,000원', [['강아지 목욕 작년엔 4kg였는데 지금은 6kg이에요', '1,2', '', null], ['강아지 목욕 작년엔 4kg였는데 지금은 6kg이에요', '2', '', 34000]]);
});

test('「명」 없이 말한 사람 수도 기준 인원, 한 사람 값과 견준다', () => {
  shopAsks('펜션 4인 기준 1박 160,000원\n인원 추가 1인 20,000원', [['펜션 1박 어른 넷 아이 둘이요', '1', '', null], ['펜션 1박 어른 넷 아이 둘이요', '1', '2:2', 200000], ['펜션 1박 여섯 식구예요', '1', '', null], ['펜션 1박 부모님 두 분이랑 저희 넷이요', '1', '', null], ['펜션 1박 어른 둘 아이 둘이요', '1', '', 160000]]);
  shopAsks('펜션 1박 160,000원\n기준 4인, 최대 6인\n인원 추가 1인 20,000원', [['펜션 1박 열 식구예요', '1', '3:6', null], ['펜션 1박 여섯 식구예요', '1', '3:2', 200000]]);
  shopAsks('원데이클래스 1인 46,000원', [['원데이클래스 어른 둘 아이 둘요', '1:2', '', null], ['원데이클래스 어른 둘 아이 둘요', '1:4', '', 184000], ['원데이클래스 친구 셋이랑 저요', '1:3', '', null], ['원데이클래스 엄마랑 저랑요', '1', '', null], ['원데이클래스 두 명이요', '1:2', '', 92000]]);
});

test('손님이 말한 층, 길이, 거리, 나이, 글자 수가 문턱에 드는지 견준다', () => {
  shopAsks('원룸 이사 250,000원\n엘리베이터 없는 3층 이상 30,000원 추가', [['원룸 이사 4층인데 엘리베이터 없어요', '1', '', null], ['원룸 이사 4층인데 엘리베이터 없어요', '1', '2', 280000], ['원룸 이사 4층이고 엘리베이터 있어요', '1', '2', null], ['원룸 이사 4층이고 엘리베이터 있어요', '1', '', 250000], ['원룸 이사 2층이고 엘베 없어요', '1', '', 250000]]);
  shopAsks('소파 운반 71,000원\n2층부터 층당 5,000원 추가', [['소파 옮겨 주세요 4층이에요', '1', '2', null], ['소파 옮겨 주세요 4층이에요', '1', '2:3', 86000], ['소파 옮겨 주세요 1층이에요', '1', '', 71000]]);
  shopAsks('소파 운반 71,000원\n층당 5,000원 추가', [['소파 옮겨 주세요 4층이에요', '1', '2', null], ['소파 옮겨 주세요 4층이에요', '1', '', null], ['소파 옮겨 주세요. 계단으로 세 층 올라가요', '1', '2:3', 86000]]);
  shopAsks('용달 1톤 60,000원\n20km 초과 시 15,000원 추가', [['용달 1톤 거리 25km예요', '1', '', null], ['용달 1톤 거리 25km예요', '1', '2', 75000], ['용달 1톤 거리 15km예요', '1', '2', null], ['용달 1톤 거리 15km예요', '1', '', 60000]]);
  shopAsks('현수막 52,000원\n문구 20자 초과 시 5,000원 추가', [['현수막 1개 25글자입니다', '1', '', null], ['현수막 1개 25글자입니다', '1', '2', 57000], ['현수막 하나 문구 12자요', '1', '', 52000]]);
  shopAsks('케이크 36,000원\n10자 이내 무료, 초과 시 글자당 500원', [['케이크 하나 문구 12글자요', '1', '', null], ['케이크 하나 문구 8자요', '1', '', 36000]]);
  shopAsks('도시락 9,000원\n배달비 5,000원, 10개 이상 무료배달', [['도시락 12개 배달해 주세요', '1:12', '2', null], ['도시락 3개 배달해 주세요', '1:3', '2', 32000]]);
});

test('가게가 적는 여러 꼴의 쉬는 날, 되는 날, 만드는 날을 지킨다', () => {
  for (const note of ['월요일부터 수요일까지 휴무', '휴무: 월, 화', '월화 휴무', '월요일 화요일은 쉬는 날입니다', '영업시간: 수~일 10:00-19:00', '영업시간: 10:00~20:00 (월, 화 휴무)', '픽업은 수요일부터 일요일까지 가능합니다', '월요일 픽업 불가'])
    shopAsks(`케이크 36,000원\n${note}`, [['케이크 월요일에 찾을게요', '1', '', null, '2027-01-04'], ['케이크 금요일에 찾을게요', '1', '', 36000, '2027-01-08']]);
  for (const note of ['택배는 월~목 발송', '배송 요일: 화, 목', '일요일 배송 없음', '토요일 일요일은 택배가 나가지 않아요'])
    shopAsks(`꽃다발 51,000원\n배송비 5,000원\n${note}`, [['꽃다발 일요일에 배송해 주세요', '1', '2', null, '2027-01-10'], ['꽃다발 목요일에 배송해 주세요', '1', '2', 56000, '2027-01-07']]);
  shopAsks('케이크 36,000원\n영업시간: 평일 10-19시, 토 10-15시', [['케이크 토요일에 찾을게요', '1', '', 36000, '2027-01-09'], ['케이크 일요일에 찾을게요', '1', '', null, '2027-01-10']]);
  for (const note of ['주말도 픽업 가능합니다', '토요일은 오후 3시까지 영업합니다', '금요일 야간 촬영 가능', '평일은 대기 없음', '주말은 전화 상담이 어려워요', '제작 3일 소요 (주말 제외)', '배송은 2~3일 걸려요 (일요일 제외)'])
    shopAsks(`케이크 36,000원\n${note}`, [['케이크 수요일에 찾을게요', '1', '', 36000, '2027-01-13'], ['케이크 토요일에 찾을게요', '1', '', 36000, '2027-01-16']]);
  for (const note of ['제작 보름 소요', '작업 기간 열흘', '제작 2주 (영업일 기준)', '제작 기간 2주 / 배송 2일'])
    shopAsks(`명패 32,000원\n${note}`, [['명패 하나 1월 1일까지 될까요', '1', '', null, '2027-01-01'], ['명패 하나 3월 10일까지 될까요', '1', '', 32000, '2027-03-10']]);
});

test('제주와 섬, 회원이 되겠다는 말, 카드값을 묻는 말, 괄호 없는 부가세를 바로 읽는다', () => {
  shopAsks('쿠키 3,000원\n택배비 4,000원\n30,000원 이상 무료배송\n제주 도서산간 추가 3,000원', [['쿠키 10개 서귀포로 택배 보내 주세요', '1:10', '', null], ['쿠키 5개 제주로 택배요', '1:5', '2', null], ['쿠키 5개 제주로 택배요', '1:5', '2,4', 22000], ['쿠키 10개 서울로 택배요', '1:10', '', 30000]]);
  shopAsks('쿠키 3,000원\n회원 10% 할인', [['쿠키 하나요 회원가입할게요', '1', '2', null], ['쿠키 하나요 회원이면 할인되나요', '1', '2', null], ['쿠키 하나요 저 회원인데요', '1', '2', 2700]]);
  shopAsks('벽걸이 설치 52,000원\n카드 결제 시 10% 추가', [['벽걸이 설치 카드로 하면 더 내야 하니까 현금으로 할게요', '1', '2', null], ['벽걸이 설치 카드로 할게요', '1', '2', 57200]]);
  for (const price of ['30,000원 부가세별도 / 시간', '30,000원, 부가세 별도 / 시간', '30,000원+VAT / 시간']) shopAsks(`연습실 ${price}`, [['연습실 2시간이요', '1', '', null], ['연습실 2시간이요', '1:2', '', 66000]]);
});

test('이미 넣은 주문의 수를 고치는 글은 새 문의로 보내지도 셈하지도 않는다', async () => {
  const canon = { oneLiner: '쿠키 가게', products: '쿠키', pricing: '쿠키 3,000원' }, table = tableOf('쿠키 3,000원', '');
  for (const [said, goes] of [['쿠키 3개 주문했는데 4개로 수정 부탁드려요', false], ['쿠키 3개 주문했는데 2개만 할게요', false], ['쿠키 3개 주문 완료했는데 개수 4개로 변경이요', false], ['지난번에 쿠키 3개 주문했는데 맛있어서 이번엔 5개 주문할게요', true]]) {
    let sent = false;
    await readAsk({ said, fields: {} }, canon, { send: async () => { sent = true; return null; } });
    assert.equal(sent, goes, said);
    if (!goes) assert.equal(total(table, { lines: [{ n: 1, count: 4 }], rules: [], date: '', human: false }, said, { today: '2026-12-26' }).human, true, said);
  }
});

test('정원보다 많은 사람에게는 한 사람 값을 그대로 곱해 내지 않는다', () => {
  for (const cap of ['정원 6명', '최대 6명까지 수강 가능']) shopAsks(`원데이클래스 1인 46,000원\n${cap}`, [['원데이클래스 8명 신청할게요', '1:8', '', null], ['원데이클래스 5명 신청할게요', '1:5', '', 230000]]);
  shopAsks('그룹 레슨 1인 31,000원 (최대 4인)', [['그룹 레슨 6명이요', '1:6', '', null], ['그룹 레슨 3명이요', '1:3', '', 93000]]);
  shopAsks('펜션 1박 160,000원\n최대 6인', [['펜션 방 두 개 1박 10명이요', '1:2', '', 320000]]);
});

test('총액이 서면 규칙 읽기가 제 값을 두고 한 말은 걷는다', () => {
  const t = tableOf('꽃바구니 1호 31,000원\n꽃바구니 2호 43,000원', '택배비 4,100원, 7만원 이상 무료\n퀵 서울 13,000원'), way = [{ item: '택배비', price: 4100 }, { item: '퀵 서울', price: 13000 }];
  const read = (said, lines, rules, human = false) => noteWith({ said, counts: [], unread: ['item', 'count'], maybe: {}, loose: true, way, fields: { item: '', price: null, count: null, date: '', time: '' } }, total(t, { lines, rules, date: '', human }, said));
  // 이미 더한 택배비를 「넣지 않았습니다」라고 알리면 두 번 받으신다. 더하지 않은 퀵은 그대로 알린다
  const sent = read('꽃바구니 1호 하나 택배로 보내 주세요', pick(t, ['꽃바구니 1호']), use(t, ['택배비']));
  assert.deepEqual([sent.read.won, sent.way, sent.unread, 'loose' in sent, 'days' in sent], [35100, [way[1]], [], false, false]);
  // 많이 사서 받지 않는 택배비도 더하시라고 하지 않는다
  const free = read('꽃바구니 2호 두 개 택배로 보내 주세요', pick(t, ['꽃바구니 2호', 2]), []);
  assert.deepEqual([free.read.won, free.way], [86000, [way[1]]]);
  // 넘길 때는 지금 보이던 말을 그대로 둔다
  const passed = read('꽃바구니 1호 하나 택배로 보내 주세요', pick(t, ['꽃바구니 1호']), use(t, ['택배비']), true);
  assert.deepEqual([passed.read.won, passed.way, passed.unread, passed.loose], [null, way, ['item', 'count'], true]);
});

test('요일마다 값이 다른 가게의 총액이 화면까지 그대로 가고, 값이 다른 날로 옮기면 비운다', async () => {
  const { parse } = require('../src/solio-studio-orders.cjs'), { askNote, dayPrice } = await import('../renderer/solio-ask-read.mjs'), today = '2027-01-05';
  // 처음 총액과, 받는 날을 월요일, 금요일, 토요일, 월요일인 삼일절로 옮겼을 때의 총액이다. 0은 비워 두고 여쭙는 것이다
  const run = (pricing, said, ls, rs = []) => {
    const t = tableOf(pricing, ''), note = parse({ canon: { pricing, products: '' }, today, nowHHmm: '09:00', tables: {}, state: {}, facts: new Map() }, said, null);
    const n = askNote(said, noteWith(note, total(t, { lines: pick(t, ...ls), rules: use(t, ...rs), date: '', human: false }, said, { today, date: note.fields.date })), today), won = n.fields.price * n.fields.count;
    return [won, ...['2027-01-11', '2027-01-15', '2027-01-16', '2027-03-01'].map(d => { const to = dayPrice(n.week, d); return to ? Number(to.price) * n.fields.count : won; })];
  };
  const snap = '스냅 촬영 평일 100,000원\n스냅 촬영 주말 130,000원\n원본 전체 20,000원 추가', family = '가족사진 100,000원\n주말 추가금 30,000원\n액자 20,000원 추가';
  // 추가금까지 더한 총액이 그날의 한 줄 값(130,000원)으로 바뀌지 않는다. 한 줄에 나란히 적은 가게도 같다
  for (const pricing of [snap, snap.replace('\n스냅 촬영 주말', ', 주말')]) assert.deepEqual(run(pricing, '토요일에 스냅 촬영 하나 원본 전체도 추가하면 총 얼마예요?', [['스냅 촬영 주말']], [['원본 전체']]), [150000, 0, 0, 150000, 150000], pricing);
  assert.deepEqual(run(snap, '다음주 목요일에 스냅 촬영 하나 할게요', [['스냅 촬영 평일']]), [100000, 100000, 100000, 0, 0]);
  assert.deepEqual(run(snap, '스냅 촬영 평일 하나 얼마예요?', [['스냅 촬영 평일']]), [100000, 100000, 100000, 0, 0]);
  // 주말 추가금은 주말에만 받고, 더하지 않은 총액은 평일에만 맞는다
  assert.deepEqual(run(family, '토요일에 가족사진 하나 찍을게요 총 얼마예요?', [['가족사진']], [['주말 추가금']]), [130000, 0, 0, 130000, 130000]);
  assert.deepEqual(run(family, '다음주 월요일에 가족사진 하나 찍고 액자도 추가할게요 총 얼마예요?', [['가족사진']], [['액자']]), [120000, 120000, 120000, 0, 0]);
  // 어느 날이든 값이 같은 가게는 날을 옮겨도 그대로다
  assert.deepEqual(run('쿠키 상자 12,000원\n배송비 4,000원', '토요일에 쿠키 상자 두 개 택배로 받을게요 총 얼마예요?', [['쿠키 상자', 2]], [['배송비']]), [28000, 28000, 28000, 28000, 28000]);
});
