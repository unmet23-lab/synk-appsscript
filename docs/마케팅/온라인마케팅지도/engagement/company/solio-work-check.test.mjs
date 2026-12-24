import test from 'node:test';
import assert from 'node:assert/strict';
import { fits, checkAnswer } from './solio-work-check.mjs';

const doc = '소상공인 1개사당 25만원 한도로 바우처 사용 지원\n\'25년 연 매출액 0원 초과 1억 400만원 미만\n4대 보험료\n신청 기간 2025-07-14 ~ 2026-12-31 18:00';
const system = '가나다라마바사아자차카타파하abcdefghijklmnopqrstuv';
const schema = { type: 'object' };
const check = { kind: 'text', facts: ['x'], both: ['y'], plain: ['z'], must: ['x'], lens: { z: 30 }, unless: { field: 'v', is: 'no' } };
const examine = (value, text = doc) => checkAnswer(value, { schema, system, check }, { doc: text, store: '인원 2명' });
const kept = (text, answers, field = 'y') => {
  for (const y of answers) assert.equal(examine({ [field]: y }, text).answer[field], y, y);
};
const erased = (text, answers, field = 'y') => {
  for (const y of answers) assert.equal(examine({ [field]: y }, text).answer[field], '', y);
};

test('필수 칸과 중첩된 배열의 정수, 열거값, 여분의 칸을 확인한다', () => {
  const spec = { type: 'object', required: ['a'], additionalProperties: false, properties: {
    a: { type: 'array', items: { type: 'integer', other: true } }, b: { type: 'string', enum: ['x', 'y'] },
  } };
  assert.ok(fits({ a: [1, 2], b: 'x' }, spec));
  for (const v of [null, [], {}, { a: {} }, { a: [1.5] }, { a: ['2'] }, { a: [], b: 'z' }, { a: [], c: 2 }]) assert.equal(fits(v, spec), false);
  assert.equal(checkAnswer({}, { schema: spec, check }, {}), null);
});

test('번호가 겹치거나 범위를 벗어난 줄은 빼고 먼저 온 순서대로 남긴다', () => {
  const check = { kind: 'rows', list: 'a', index: 'n', max: 2 };
  const value = { a: [0, 4, 3, 3, '1', 1.2, 1, 2].map(n => ({ n })) };
  assert.deepEqual(checkAnswer(value, { schema, check }, { rows: ['a', 'b', 'c'] }).answer.a, [{ n: 3 }, { n: 1 }]);
  assert.equal(value.a.length, 8);
});

test('고른 번호와 정해 둔 값 칸만 돌려주고 다른 칸은 버린다', () => {
  const rows = { kind: 'rows', list: 'a', index: 'n', max: 2 };
  const spec = { type: 'object', properties: { a: { type: 'array', items: { type: 'object', properties: {
    n: { type: 'integer' }, sure: { type: 'string', enum: ['yes', 'maybe'] }, why: { type: 'string' } } } } } };
  const value = { a: [{ n: 1, sure: 'yes', why: system }, { n: 2, label: system }], extra: system };
  assert.deepEqual(checkAnswer(value, { schema: spec, check: rows }, { rows: ['a', 'b'] }).answer, { a: [{ n: 1, sure: 'yes' }, { n: 2 }] });
  const text = checkAnswer({ y: '2명', v: 'fit', other: system, list: [system] },
    { schema: { type: 'object', properties: { v: { enum: ['no', 'fit'] } } }, system, check }, { doc, store: '인원 2명' });
  assert.deepEqual(text.answer, { y: '2명', v: 'fit', x: '', x_from: '', z: '' });
});

test('재료와 값과 세는 말이 같은 수를 남긴다', () => {
  kept(doc, ['25만원 한도', '25만 원', '250천원', '2026년 12월 31일 18시까지', '4대 보험료', '1억 400만원 미만', '2025년 매출', '2명',
    '12월 31일 오후 6시까지', '2025년 7월 14일부터']);
});

test('세는 말이나 단위가 다르거나 큰 수의 일부만 맞으면 지운다', () => {
  erased(doc, ['25억원', '250만원', '3천만원', '25개월 동안', '12월 30일까지', '4번까지', '1억원 미만', '1억 4,000만원', '2명과 3명',
    '천만 원', '2026년 7월 31일까지', '2025년 12월 31일', '오전 6시']);
});

test('복합 단위와 소수, 날짜와 시각, 퍼센트를 같은 값으로 읽는다', () => {
  const text = '20백만원 3만5천원 1.25퍼센트 2026. 12. 31 18:30 ’25년 3개월 8조원';
  kept(text, ['2,000만원', '2천만원', '35,000원', '１.２５%', '2026/12/31 18시 30분', '2025년', '3개월', '80000억원']);
  erased(text, ['3개']);
});

test('천, 백, 십은 만, 억, 조 앞에서 먼저 더한다', () => {
  kept('최대 2천5백만원 지원, 1억 2천 5백만원, 총 5천억원, 1조 5천억원, 50,000천 원 한도', ['최대 2,500만원', '2500만원',
    '1억 2,500만원', '125,000,000원', '5,000억원', '5천억원', '1조 5,000억원', '15000억원', '5천만원']);
  erased('최대 2천5백만원 지원, 1억 2천 5백만원, 총 5천억원, 1조 5천억원', ['500만원', '최대 2천만원', '2,000원', '5,000원', '1조원', '1억원']);
  kept('지원 한도 천만 원', ['1,000만원', '천만 원']);
  erased('지원 한도 1천만 원', ['수천만 원', '100만원']);
  erased('(단위: 천원) 사업비 500', ['천원', '500천원']);
});

test('줄이 바뀌거나 세는 말이 다른 두 수는 합치지 않는다', () => {
  const text = '한도 1억\n2026-07-14 마감\n매출 1억\n4대 보험 최대 1억 5년 상환';
  kept(text, ['1억원', '2026년 7월 14일', '4대 보험', '5년 상환']);
  erased(text, ['100,002,026원', '1억 4원', '100,000,005년']);
  // 표의 칸 경계인 탭도 줄바꿈처럼 두 수를 가른다.
  const table = '연매출\t지원금\n1억\t400만원';
  kept(table, ['매출 1억', '지원금 400만원']);
  erased(table, ['1억 400만원', '104,000,000원']);
});

test('여는 따옴표와 원문자, 위첨자를 떼고 읽는다', () => {
  kept('(‘25년 매출액 1억원 미만) ②3년 이상 운영 100㎡ 이하 매장', ['2025년 매출 1억원 미만', '3년 이상', '100제곱미터', '100m²']);
  erased('②3년 이상 운영', ['23년', '2023년']);
});

test('범위의 한쪽에 빠진 단위와 해, 달을 다른 쪽에서 물려받는다', () => {
  const text = '업체당 500~1,000만원, 1인당 3~5만원 지원. 접수 2026년 12월 4일부터 18일까지, 10~18시. 1~3월 운영. 12.29 ~ 1.5 휴관';
  kept(text, ['500만원', '1,000만원', '3만원', '5만원', '2026년 12월 18일', '12월 4일', '10시', '18시', '1월', '3월', '12월 29일', '1월 5일']);
  // 범위의 끝은 날짜로만 읽고, 원문에 없는 해는 문서의 다른 곳에 적힌 해로 채우지 않는다.
  erased(text, ['500원', '3원', '2026년 1월 5일', '2026년 12월 29일', '2027년 1월 5일', '18일간']);
  kept('2024년 실적을 냅니다. 신청은 12월 31일까지.', ['12월 31일까지', '2024년 실적']);
  erased('2024년 실적을 냅니다. 신청은 12월 31일까지.', ['2024년 12월 31일']);
});

test('「~」 뒤의 하이픈 달날은 날짜로 읽고, 맨 빗금 두 수의 범위는 한쪽 뜻으로 풀어 쓴 답을 받지 않는다', () => {
  const text = '신청 기간: 2026-11-04 ~ 12-18. 대상 12-18세. 예산의 1/3까지 지원';
  kept(text, ['2026년 12월 18일', '12-18세', '1/3까지']);
  // 「12-18」을 앞 날짜에 이어진 범위 끝 「12일」로 읽지 않고, 비율 「1/3까지」를 날짜로 풀어 쓴 답은 받지 않는다.
  erased(text, ['2026년 11월 12일', '1월 3일까지']);
  // 「12/4 ~ 12/18」은 「1/3 ~ 1/2」 같은 비율의 범위와 꼴이 같아 날짜로 정하지 않는다. 원문대로 옮긴 답만 받는다.
  const slash = '접수 12/4 ~ 12/18. 사업비의 1/3 ~ 1/2 지원';
  kept(slash, ['12/4 ~ 12/18', '1/3 ~ 1/2']);
  erased(slash, ['12월 4일', '12월 18일', '1월 3일', '1월 2일까지']);
  // 한쪽이 요일이나 해를 단 날짜이면 빗금 범위도 날짜다.
  kept('접수 12/4(목) ~ 12/18', ['12월 4일', '12월 18일']);
  kept('접수 2026/12/4 ~ 12/18', ['2026년 12월 18일']);
});

test('근거를 찾고 수를 대조한다. 짧거나 없는 구절은 사실과 함께 지운다', () => {
  const x_from = '25만원 한도로 바우처';
  const good = examine({ x: '25만 원', x_from });
  assert.equal(good.answer.x, '25만 원');
  assert.equal(good.missing, false);
  assert.equal(examine({ x: '25만', x_from: '25만원 한도' }).answer.x, '25만');
  // 수가 없는 구절은 답의 수를 받쳐 주지 못한다.
  for (const value of [{ x: '26만원', x_from }, { x: '2명', x_from }, { x: '25만 원', x_from: '바우처, 사용 지원' },
    { x: 'a', x_from: '없는 구절' }, { x: 'b', x_from: '바우처' }, { x: 'c' }]) {
    const checked = examine(value);
    assert.equal(checked.answer.x, '');
    assert.equal(checked.answer.x_from, '');
    assert.equal(checked.missing, true);
  }
});

test('구절이 원문 수의 일부만 떼거나 소수점을 빼먹으면 받쳐 주지 못한다', () => {
  for (const [text, x, x_from] of [[doc, '5만원', '5만원 한도'], ['최대 2.5억원 지원', '25억원', '최대 25억원 지원'],
    ['최대 1.5억원 지원', '15억원', '최대 15억원 지원'], ['금리 3.5% 보전', '35%', '금리 35% 보전'],
    [doc, '보험료 4개월 지원', '4대 보험료'], [doc, '2026년 7월 31일까지', '신청 기간 2025-07-14']]) {
    const checked = examine({ x, x_from }, text);
    assert.equal(checked.answer.x, '', x);
    assert.equal(checked.answer.x_from, '', x);
  }
  assert.equal(examine({ x: '1.5억원', x_from: '최대 1.5억원 지원' }, '최대 1.5억원 지원').answer.x, '1.5억원');
  assert.equal(examine({ x: '최대 25만원', x_from: '25만원 한도' }).answer.x, '최대 25만원');
});

test('구절 안에서만 세는 말이 빠진 원문의 수를 받는다', () => {
  const text = '지원 인원 30\n운영 기간 30일';
  assert.equal(examine({ x: '30명을 뽑습니다', x_from: '지원 인원 30' }, text).answer.x, '30명을 뽑습니다');
  assert.equal(examine({ x: '30명을 뽑습니다', x_from: '운영 기간 30일' }, text).answer.x, '');
});

test('사실 칸의 수는 인용한 자리 안의 원문 수와만 견준다', () => {
  const text = 'A형은 업체당 5명까지 지원합니다. B형은 30명 미만 사업장입니다.\n접수 마감 2026-12-31 / 결과 발표 2026-11-02';
  for (const [x, x_from] of [['30명', 'A형은 업체당 5명까지'], ['11월 2일', '접수 마감 2026-12-31'], ['2026년(7월 14일) 마감', '접수 마감']]) {
    assert.equal(examine({ x, x_from }, text).answer.x, '', x);
  }
  assert.equal(examine({ x: '업체당 5명', x_from: 'A형은 업체당 5명까지' }, text).answer.x, '업체당 5명');
  assert.equal(examine({ x: '12월 31일 마감', x_from: '접수 마감 2026-12-31' }, text).answer.x, '12월 31일 마감');
  // 구절의 「25억원」은 원문에서 「2.5억원」이 놓인 자리다. 뒤에 같은 「25억원」이 있어도 받쳐 주지 못한다.
  const loan = '최대 2.5억원 지원, 매출 25억원 미만';
  assert.equal(examine({ x: '최대 25억원 지원', x_from: '최대 25억원 지원, 매출 25억원 미만' }, loan).answer.x, '');
  assert.equal(examine({ x: '매출 25억원 미만', x_from: '최대 2.5억원 지원, 매출 25억원 미만' }, loan).answer.x, '매출 25억원 미만');
  for (const x_from of ['신청 기간', '신청 기간 2025-07-14']) assert.equal(examine({ x: '2026년(7월 14일) 마감', x_from }).answer.x, '', x_from);
  assert.equal(examine({ x: '2025년 7월 14일부터', x_from: '신청 기간 2025-07-14' }).answer.x, '2025년 7월 14일부터');
  assert.equal(examine({ x: '참여 업체 10곳', x_from: '상담 10건 지원' }, '상담 10건 지원').answer.x, '');
  assert.equal(examine({ x: '상담 10건', x_from: '상담 10건 지원' }, '상담 10건 지원').answer.x, '상담 10건');
});

test('끝을 자른 구절은 원문이 그 자리에 적은 세는 말과 날짜만큼만 받쳐 준다', () => {
  // 「상담 10」은 원문의 「10건」에서 세는 말만 잘린 것이라 10건이다. 10곳이나 10회가 되지 않는다.
  for (const x of ['참여 업체 10곳', '10회 상담']) assert.equal(examine({ x, x_from: '상담 10' }, '상담 10건 지원').answer.x, '', x);
  assert.equal(examine({ x: '상담 10건', x_from: '상담 10' }, '상담 10건 지원').answer.x, '상담 10건');
  for (const [text, x_from, x, ok] of [['근로자 4대 보험료', '근로자 4', '근로자 4명', false], ['근로자 4대 보험료', '근로자 4', '4대 보험료', true],
    ['최대 25만원 한도', '최대 25만', '최대 25만명', false], ['최대 25만원 한도', '최대 25만', '최대 25만원', true],
    ['기간 3개월 지원', '기간 3개', '3개월 동안', false]]) {
    assert.equal(examine({ x, x_from }, text).answer.x, ok ? x : '', x);
  }
  // 시각을 자른 구절은 날만 받쳐 준다.
  const due = '접수 마감 2026년 12월 31일(목) 18시까지';
  assert.equal(examine({ x: '12월 31일 마감', x_from: '접수 마감 2026년 12월 31일' }, due).answer.x, '12월 31일 마감');
  assert.equal(examine({ x: '12월 31일 18시 마감', x_from: '접수 마감 2026년 12월 31일' }, due).answer.x, '');
  assert.equal(examine({ x: '12월 31일 18시 마감', x_from: '접수 마감 2026년 12월 31일(목) 18시까지' }, due).answer.x, '12월 31일 18시 마감');
});

test('수가 원문의 여러 곳에 있으면 「…」로 이은 세 대목까지 근거로 받는다', () => {
  const gain = '25만원 한도 바우처로 4대 보험료를 냅니다';
  for (const x_from of ['1개사당 25만원 한도로 바우처 사용 지원 … 4대 보험료', '1개사당 25만원 한도로 바우처 사용 지원...4대 보험료']) {
    const checked = examine({ x: gain, x_from });
    assert.equal(checked.answer.x, gain, x_from);
    assert.equal(checked.answer.x_from, x_from);
  }
  for (const x_from of [
    '1개사당 25만원 한도로 바우처 사용 지원', // 「4대」가 구절 밖에 있다
    '1개사당 25만원 한도로 바우처 사용 지원 … 5대 보험료', // 원문에 없는 대목
    '1개사당 25만원 한도로 … 바우처 사용 지원 … 4대 보험료 … 신청 기간', // 네 대목
    '1개사당 25만원 한도로 바우처 사용 지원 … 4대', // 너무 짧은 대목
  ]) assert.equal(examine({ x: gain, x_from }).answer.x, '', x_from);
});

test('답의 한 문장에서 이웃한 해와 달날은 한 날짜로 본다', () => {
  kept(doc, ['2025년 마감은 7월 14일', '2025년(7월 14일)부터']);
  erased(doc, ['2026년 마감은 7월 14일', '2026년(7월 14일) 마감']);
});

test('같은 줄의 빈칸 여럿과 낱말 끝의 「제」는 수를 가르거나 차례로 바꾸지 않는다', () => {
  kept('매출 1억  400만원 미만, 카드 결제 25만원 이상, 제5차 공고', ['1억 400만원', '104,000,000원', '25만원 이상', '제5차']);
  erased('매출 1억  400만원 미만', ['400만원', '1억원']);
});

test('바로 아래 자리를 채우지 않는 수는 앞 수와 잇지 않는다', () => {
  const text = '연매출 1억 2명 고용, 지원한도 1억 50개 업체, 매출 5천만 3명, 최대 1억5년 상환, 정원 2천 500명, 3만 5000명';
  kept(text, ['1억원', '2명', '50개', '5천만원', '3명', '5년 상환', '2,500명', '35,000명']);
  erased(text, ['100,000,002명', '100,000,050개', '50,000,003명', '100,000,005년']);
});

test('「오」로 시작하는 우리말 돈도 읽는다', () => {
  kept('지원 한도 오천만 원, 바우처 오십만원', ['5천만원', '오천만 원', '50만원']);
  erased('지원 한도 3천만 원', ['오천만 원 지원', '오만원', '오십만원', '오백만원', '오억원']);
  assert.equal(examine({ x: '오천만 원 지원', x_from: '지원 한도 3천만 원' }, '지원 한도 3천만 원').answer.x, '');
});

test('세는 말은 뜻이 같은 것만 같다', () => {
  const text = '상담 10건, 금리 2%p 인하, 참여 업체 5곳, 팀당 3명';
  kept(text, ['상담 10건', '2%p 인하', '2퍼센트포인트', '5곳', '3명', '3인']);
  erased(text, ['참여 업체 10곳', '10개', '2% 인하', '5개', '5업체']);
});

test('뜻이 둘인 수는 답도 같은 뜻일 때만 받는다', () => {
  kept('금리 연 3.5~5% 지원', ['3.5%', '5%']);
  for (const [text, answer] of [['금리 연 3.5~5% 지원', '3월 5일 마감'], ['금리 3.5.', '3월 5일 마감'], ['버전 3.5 기준', '3월 5일 마감'],
    ['2025년 매출', '25년간'], ['업력 25년 이상', '2025년 창업'], ['2020년 이후 창업', '20년 상환'], ['보조율 100분의 50', '100분 교육'],
    ['접수 30일부터', '30일간'], ['근로자 25만', '25만명'], ['지원 인원 30, 2026 사업', '2026명 선발']]) erased(text, [answer]);
  // 세는 말이 빠진 수를 구절 안에서 받을 때도, 낱말이 뒤따르는 네 자리 수는 해다.
  assert.equal(examine({ x: '2026명 선발', x_from: '지원 인원 30, 2026 사업' }, '지원 인원 30, 2026 사업').answer.x, '');
  kept('업력 25년 이상, 2020년 이후 창업, 보조율 100분의 50, 근로자 25만', ['25년 이상', '2020년 이후', '100분의 50', '25만']);
});

test('읽지 못한 우리말 수가 있는 칸은 지운다', () => {
  const text = '지원율 50%, 인원 30명, 기간 3년';
  kept(text, ['50%', '30명', '3년']);
  erased(text, ['오십 퍼센트', '삼십 명', '최대 삼 년간', '총이천만 원']);
  assert.equal(examine({ x: '삼십 명', x_from: '인원 30명, 기간' }, text).answer.x, '');
  // 수 글자가 낱말 끝에 붙은 글은 원문에 같은 구절이 그대로 있을 때만 받는다. 원문과 다르게 풀어 쓴 답이면 칸을 비운다.
  const words = ['다만 원칙적으로 30명', '실천 원칙', '서류만 원본 제출', '이것만 원하시면 3년', '실천원칙', '이것만원하시면 3년', '다만 원부자재 구입비는 제외', '인천 원도심 소재 기업'];
  kept(text + '\n' + words.join('\n'), words);
  erased(text, words);
  // 앞말에 붙여 쓴 말돈은 값으로 읽지 않는다. 원문에 같은 구절이 그대로 있을 때만 받고, 원문 값이 같아도 다르게 쓴 답은 지운다.
  const glued = ['참가비 단돈천원', '단돈천원이면 됩니다', '단돈천원만 내면 됩니다', '참가비 단돈천원입니다'];
  erased('참가비 1,000원', glued);
  erased('참가비 5,000원', glued);
  kept('참가비 단돈천원, 단돈천원이면 됩니다', ['참가비 단돈천원', '단돈천원이면 됩니다']);
  // 원문의 붙여 쓴 낱말(「불만원인」, 「실천원칙」, 「인천원도심」)에서 헛수를 읽어 다른 돈을 받쳐 주지 않는다.
  erased('고객 불만원인 분석 교육. 참가비 20,000원', ['참가비 1만원', '참가비 만 원']);
  erased('실천원칙 교육. 참가비 5,000원', ['참가비 1,000원']);
  erased('인천원도심 소재 기업. 참가비 5,000원', ['참가비 천원']);
  // 만, 억 단위로 띄어 쓴 돈은 뒤 토막만 맞아도 받지 않는다. 앞 토막이 뒤 토막보다 큰 단위일 때만 한 금액이다.
  kept('지원 한도 5,000만원', ['오천만 원']);
  erased('지원 한도 5,000만원', ['일억 오천만 원', '총 일억 오천만 원', '총일억 오천만 원']);
  // 띄어 쓴 돈은 앞 토막과 뒤의 값까지 원문에 그대로 있어야 받는다. 원문에 앞 토막만 따로 있으면 받지 않는다.
  erased('매출 일억 이상, 지원 한도 5,000만원', ['일억 오천만 원']);
  erased('총일억 이천만 원 규모. 자부담 오천만 원', ['총일억 오천만 원']);
  kept('총일억 이천만 원 규모. 자부담 오천만 원', ['총일억 이천만 원 규모']);
  // 「가구만 오천 원」은 원문 「가구만 5,000원」과 값까지 같은 구절이다.
  kept('무주택 가구만 5,000만원 지원', ['무주택 가구만 오천만 원 지원']);
  kept('다자녀 가구만 5,000원 할인', ['다자녀 가구만 오천 원 할인']);
  erased('다자녀 가구 5,000원 할인', ['다자녀 가구만 오천 원 할인']);
  erased('다자녀 가구만 4,000원 할인', ['다자녀 가구만 오천 원 할인']);
  // 「원」을 빼고 만, 억으로 끝낸 말돈도 원문에 같은 구절이 없으면 받지 않는다. 값이 같아도 원문과 다르게 풀어 쓴 답은 비운다.
  erased('지원금 3,000만원', ['지원금 오천만까지', '지원금 오천만 이내']);
  erased('최대 3억원', ['최대 오억']);
  erased('참가비 2만원', ['참가비 삼만까지']);
  erased('지원금 3,000만원까지', ['지원금 삼천만까지']);
  kept('지원금 오천만까지 지원', ['지원금 오천만까지']);
  // 수 글자로 시작하는 낱말(「사이만」, 「이만하면」, 「실천만」)은 원문을 옮긴 글이면 받는다.
  kept('부부 사이만 해당, 이만하면 됩니다. 실천만 남았습니다', ['부부 사이만 해당', '이만하면 됩니다', '실천만 남았습니다']);
});

test('예외 값이면 공통 칸만 확인하고 나머지는 비운다', () => {
  const result = examine({ v: 'no', x: '25만원', x_from: '25만원 한도', y: '2명', z: 'abc' });
  assert.deepEqual(result, { answer: { v: 'no', x: '', x_from: '', y: '2명', z: '' }, missing: false });
  assert.equal(examine({ v: 'no', y: '4번' }).answer.y, '');
  // 고를 값만 있는 칸은 예외 값이어도 그대로 돌려준다.
  const spec = { type: 'object', properties: { v: { enum: ['no', 'fit'] }, grade: { type: 'string', enum: ['high', 'low'] } } };
  assert.equal(checkAnswer({ v: 'no', grade: 'high' }, { schema: spec, system, check }, { doc, store: '인원 2명' }).answer.grade, 'high');
});

test('질문문과 겹치는 24글자와 길이를 넘긴 글은 남기지 않는다', () => {
  const copy = system.slice(2, 26).toUpperCase().split('').join(' ');
  assert.equal(examine({ y: copy }).answer.y, '');
  assert.equal(examine({ z: system.slice(0, 23) }).answer.z, system.slice(0, 23));
  assert.equal(examine({ z: system.slice(0, 24) }).answer.z, '');
  assert.equal(examine({ z: 'x'.repeat(31) }).answer.z, '');
  assert.equal(examine({ x: 'a', x_from: system }, system).answer.x, '');
});

test('문의 읽기의 답은 번호가 하나라도 벗어나면 통째로 버리고 정한 칸만 남긴다', () => {
  const job = { schema: { type: 'object' }, check: { kind: 'read', max: 2 } }, sent = { rows: ['a', 'b'], rules: ['c'] };
  const good = { lines: [{ n: 2, count: 3, won: 1 }], rules: [{ n: 1, times: 9999, why: system }], date: '2027-01-05', human: false, total: 1 };
  assert.deepEqual(checkAnswer(good, job, sent), { answer: { lines: [{ n: 2, count: 3 }], rules: [{ n: 1, times: 9999 }], date: '2027-01-05', human: false }, missing: false });
  assert.equal(checkAnswer({ ...good, date: '1월 5일' }, job, sent).answer.date, '');
  assert.deepEqual(checkAnswer({ lines: [], rules: [], date: '', human: true }, job, sent).answer.human, true);
  for (const change of [{ lines: [{ n: 0, count: 1 }] }, { lines: [{ n: 3, count: 1 }] }, { lines: [{ n: 1, count: 0 }] }, { lines: [{ n: 1, count: 1.5 }] }, { lines: [{ n: 1, count: 10000 }] },
    { lines: [{ n: 1, count: 1 }, { n: 5, count: 1 }] }, { rules: [{ n: 2, times: 1 }] }, { rules: [{ n: 1, times: -1 }] }, { lines: [1, 2, 1].map(n => ({ n, count: 1 })) }]) {
    assert.equal(checkAnswer({ ...good, ...change }, job, sent), null, JSON.stringify(change));
  }
});
