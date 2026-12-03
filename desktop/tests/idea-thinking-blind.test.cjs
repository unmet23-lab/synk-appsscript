'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildBlind, createRedactor, isEmptyAnswer, validateRecommendation, LEADER_INSTRUCTIONS,
} = require('../src/idea-thinking-blind.cjs');

const employees = [
  { id: 'desk-north', name: '김푸름', model: 'openai/gpt-4o', aliases: ['Blue+'] },
  { id: 'desk-east', name: 'Billie', model: 'Claude Sonnet', aliases: ['동쪽 담당자'] },
  { id: 'desk-west', name: '정서윤', model: 'gemini-3', key: 'private-fixture' },
];
const seed = 'fixed-session-seed';
const answers = ['모바일 접수를 연다', '현장 접수를 연다', '전화 접수를 연다'];
function blind(overrides = {}) {
  return buildBlind({ topic: '접수 방식을 정하자', employees, answers, seed, ...overrides });
}
// These checks are about what gets masked. Session tags have their own tests below.
const hide = () => '…';
const kinds = kind => (kind === 'company' ? '[회사]' : '[모델]');

test('팀장 입력은 주제, 익명 라벨, 본문과 응답 수만 담는다', () => {
  const { input } = blind();
  assert.deepEqual(Object.keys(input).sort(), ['candidates', 'topic']);
  for (const candidate of input.candidates) {
    assert.deepEqual(Object.keys(candidate).sort(), ['count', 'label', 'text']);
    assert.equal(candidate.count, 1);
  }
  assert.deepEqual(input.candidates.map(c => c.label), ['A', 'B', 'C']);
});

test('아이디, 모델, 이름과 별칭은 주제와 다른 직원의 본문에서도 가린다', () => {
  const { input } = blind({
    topic: '김푸름과 DESK-EAST에게',
    answers: ['Billie와 동쪽 담당자, Blue+가 제안', '정서윤은 gemini-3와 OpenAI를 참고', '김푸름과 Claude Sonnet'],
  });
  const wire = JSON.stringify(input);
  assert.doesNotMatch(wire, /김푸름|DESK|Billie|동쪽 담당자|Blue|정서윤|gemini|OpenAI|Claude|Sonnet/iu);
  assert.ok(wire.includes('제안'));
});

test('등록 모델의 전체 이름과 회사 이름, 한국어 별칭도 가린다', () => {
  const redact = createRedactor(employees);
  assert.equal(redact('openai/gpt-4o, ChatGPT, Anthropic, 클로드, 구글', hide), '…, …, …, …, …');
});

test('전각 표기, 이름 중간의 폭 없는 문자 및 모델의 구분 문자 변형을 가린다', () => {
  const redact = createRedactor(employees);
  assert.equal(redact('ＧＰＴ ４ｏ / B\u200Billie / desk_west', hide), '… / … / …');
});

test('정규식 문자가 포함된 별칭을 글자 그대로 가린다', () => {
  const redact = createRedactor([{ id: 'north', name: '홍', model: 'M[beta]', aliases: ['a+b', 'x|y'] }]);
  assert.equal(redact('a+b aaab x|y x M[beta] Mb', hide), '… aaab … x … Mb');
});

test('짧은 영문 아이디와 숫자 이름이 일반 단어와 숫자 안에 있을 때 본문을 보존한다', () => {
  const redact = createRedactor([{ id: 'e', name: '01', model: 'Sample' }]);
  assert.equal(redact('e 01 101 hello'), '… 01 101 hello');
});

test('긴 숫자 아이디와 영문 이름도 단어 또는 수치의 일부를 지우지 않는다', () => {
  const redact = createRedactor([{ id: '100', name: 'Ann', model: 'Sky' }]);
  assert.equal(redact('Annual budget 10000 USD. Ann requests 100.'), 'Annual budget 10000 USD. … requests 100.');
  assert.equal(redact('Joann, skydiving, 2100. Ann과 Sky는 100을 선택', hide), 'Joann, skydiving, 2100. …과 …는 100을 선택');
  assert.equal(redact('100,000 / 100.50 / 1,100 / 0.100. 서명: 100.'), '100,000 / 100.50 / 1,100 / 0.100. 서명: ….');
});

test('직원 이름이 들어간 이메일과 명시적 별칭은 가리고 다른 연락처는 보존한다', () => {
  const redact = createRedactor([{ id: '100', name: 'Ann', model: 'Sky', aliases: ['a-project-owner'] }]);
  assert.equal(redact('Ann의 ANN2026@office.test와 annsmith+work@office.test, 문의 support@office.test'),
    '…의 …와 …, 문의 support@office.test');
  assert.equal(redact('@a-project-owner가 승인'), '@…가 승인');
});

test('모델과 제품군 바로 뒤의 버전은 한국어 조사를 남기고 함께 가린다', () => {
  const redact = createRedactor(employees);
  assert.equal(redact('Claude3과 Sonnet4.5는 GPT4o를 참고했다', hide), '…과 …는 …를 참고했다');
  assert.equal(redact('gemini_3과 클로드3.5, octopus, GPT 100회', hide), '…과 …, octopus, … 100회');
});

test('서로 다른 서명만 붙은 같은 본문을 단일 후보로 센다', () => {
  const { input: { candidates }, sources } = blind({ answers: ['김푸름: 예약', 'Billie: 예약', null] });
  assert.deepEqual(candidates, [{ label: 'A', text: '…: 예약', count: 2 }]);
  assert.deepEqual(sources.A.map(s => s.id), ['desk-east', 'desk-north']);
});

test('비교 시 대소문자, 유니코드 폭, 연속 공백, 마침표를 정규화한다', () => {
  const { input } = blind({ answers: ['  OPEN   데스크。', 'open 데스크', 'ＯＰＥＮ\n데스크.'] });
  assert.equal(input.candidates.length, 1);
  assert.equal(input.candidates[0].count, 3);
});

test('다른 의미의 기호와 숫자는 별도 후보로 남긴다', () => {
  const { input } = blind({ answers: ['C++ 도입 10%', 'C# 도입 10%', 'C# 도입 20%'] });
  assert.equal(input.candidates.length, 3);
});

test('빈 본문과 신원만 남은 본문을 집계하고 실패 슬롯은 구별한다', () => {
  const { input, emptyIndexes, sources } = blind({ answers: ['\u200B \n\t', '김푸름/Blue+', null] });
  assert.deepEqual(emptyIndexes, [0, 1]);
  assert.deepEqual(input.candidates, []);
  assert.deepEqual(sources, {});
  assert.equal(Object.hasOwn(input, 'emptyIndexes'), false);
});

test('가릴 내용을 제거한 후 기호만 있는 답과 숫자 의견을 구분한다', () => {
  const redact = createRedactor(employees);
  assert.equal(isEmptyAnswer(undefined, redact), true);
  assert.equal(isEmptyAnswer('김푸름 !!', redact), true);
  assert.equal(isEmptyAnswer('Claude / 구글', redact), true);
  assert.equal(isEmptyAnswer('0', redact), false);
  assert.equal(isEmptyAnswer('👍', redact), false);
});

test('자기소개, 서명, 보낸이만 적은 세 답변은 모두 정족수에서 빠진다', () => {
  const { input, emptyIndexes } = blind({ answers: [
    '안녕하세요. 저는 김푸름입니다.', '작성자: **Billie** (Claude Sonnet)', '정서윤 드림',
  ] });
  assert.deepEqual(emptyIndexes, [0, 1, 2]);
  assert.deepEqual(input.candidates, []);
  assert.equal(isEmptyAnswer("I'm Billie.", createRedactor(employees)), true);
});

test('저자 메일 링크의 별칭, 주소, 제목과 질의는 팀장에게 전달되지 않는다', () => {
  const person = { id: 'desk-one', name: '이솔', model: 'Gemini' };
  const { input, emptyIndexes } = blind({ employees: [person, employees[1]], answers: [
    '작성자: 이솔 <이솔@office.test>',
    '오전 창구를 연다. [동쪽 디자인 담당](mailto:billie@office.test?subject=내서명 "고유 호칭")',
  ] });
  assert.deepEqual(emptyIndexes, [0]);
  assert.deepEqual(input.candidates, [{ label: 'A', text: '오전 창구를 연다. …', count: 1 }]);
  assert.equal(createRedactor([person])('[문의](mailto:help@service.test?subject=예약)'), '[문의](mailto:help@service.test?subject=예약)');
});

test('별도 줄의 서명을 빼고 동일 제안을 묶으며, 같은 줄의 구체적인 의견은 보존한다', () => {
  const { input } = blind({ answers: [
    '저는 김푸름입니다.\n모바일 창구를 연다.', '모바일 창구를 연다.\n— Billie',
    '저는 정서윤입니다. 야간 접수를 우선합니다.',
  ] });
  assert.ok(input.candidates.some(c => c.count === 2 && c.text === '모바일 창구를 연다.'));
  assert.ok(input.candidates.some(c => c.count === 1 && c.text.endsWith('야간 접수를 우선합니다.')));
});

test('출처 매핑에는 각 후보 작성자의 실제 아이디, 이름, 모델과 쓴 그대로의 답만 복원된다', () => {
  const { input, sources, originals } = blind();
  for (const { label, text } of input.candidates) {
    const { id, name, model } = employees[answers.indexOf(text)];
    assert.deepEqual(sources[label], [{ id, name, model, text }]);
    assert.equal(originals[label], text);
  }
});

test('팀장에게는 가린 본문을, 출처에는 정규화 전 원문을 준다', () => {
  const said = ['  김푸름의 방법은 10㎡ 공간 ①안입니다  ', 'Billie: 예약', '정서윤: 예약'];
  const { input, sources, originals } = blind({ answers: said });
  const wire = JSON.stringify(input);
  assert.doesNotMatch(wire, /김푸름|Billie|정서윤/u);
  const mine = input.candidates.find(c => c.count === 1);
  assert.equal(mine.text, '…의 방법은 10m2 공간 1안입니다');
  assert.equal(originals[mine.label], '김푸름의 방법은 10㎡ 공간 ①안입니다');
  const shared = input.candidates.find(c => c.count === 2);
  assert.equal(shared.text, '…: 예약');
  assert.deepEqual(sources[shared.label].map(s => s.text), ['Billie: 예약', '정서윤: 예약']);
  assert.equal(originals[shared.label], 'Billie: 예약');
});

test('숫자 아이디는 식별 표시 옆에서만 가리고 단계와 수량은 남긴다', () => {
  const redact = createRedactor([{ id: '7', name: '나래', model: 'house' }]);
  assert.equal(redact('7단계, 7명, 7.5점, 17, ID: 7, 직원7, #7, 7번 직원, No.7'),
    '7단계, 7명, 7.5점, 17, ID: …, 직원…, #…, …번 직원, No.…');
});

test('한글 이름은 조사와 서명이 붙으면 가리고 다른 낱말과 이어진 합성어는 남긴다', () => {
  const redact = createRedactor([{ id: 'x1', name: '하나', model: 'house' }]);
  assert.equal(redact('하나은행, 하나씩, 하나투어, 두하나, 하나는, 하나입니다, 하나드림, 하나 드림, 하나님께서는, 하나의'),
    '하나은행, 하나씩, 하나투어, 두하나, …는, …입니다, …드림, … 드림, …님께서는, …의');
});

test('등록 모델 이름과 상관없이 회사와 제품군 이름은 늘 가린다', () => {
  const redact = createRedactor([{ id: 'k1', name: 'Kim', model: 'solio-fast' }]);
  assert.equal(redact('저는 Anthropic의 Claude로서, OpenAI의 ChatGPT와 o3, 구글 Gemini, 클로드코드, Codex와 제미나이', kinds),
    '저는 [회사]의 [모델]로서, [회사]의 [모델]와 [모델], [회사] [모델], [모델]코드, [모델]와 [모델]');
});

test('가입 순서를 바꿔도 같은 시드와 응답의 라벨, 중복 대표 본문과 출처는 동일하다', () => {
  const duplicateAnswers = ['SOFT opening', 'soft Opening', 'Claude와 구글 폼으로 현장 접수'];
  const first = blind({ answers: duplicateAnswers });
  assert.deepEqual(blind({
    employees: [...employees].reverse(), answers: [...duplicateAnswers].reverse(),
  }), first);
});

test('세션 시드는 결정론적으로 순서를 바꾸고 팀장에게 노출되지 않는다', () => {
  const orders = new Set();
  for (const seed of ['key-one', 'key-two', 'key-three', 'key-four']) {
    const { input } = blind({ seed });
    orders.add(input.candidates.map(c => c.text).join('|'));
    assert.ok(!JSON.stringify(input).includes(seed));
  }
  assert.ok(orders.size > 1);
});

test('26개를 넘으면 라벨이 AA부터 이어지고 중복되지 않는다', () => {
  const team = Array.from({ length: 28 }, (_, i) => ({ id: 'user-' + i, name: '사원-' + i, model: '가상' }));
  const { input } = blind({ employees: team, answers: team.map((_, i) => '현장안 ' + i) });
  const labels = input.candidates.map(c => c.label);
  assert.equal(new Set(labels).size, 28);
  assert.deepEqual(labels.slice(-3), ['Z', 'AA', 'AB']);
});

test('서로 다른 회사와 모델 이름은 서로 다른 표시로 가려 다른 후보로 남는다', () => {
  const said = ['ChatGPT를 쓰자.', 'Claude를 쓰자.', 'Gemini를 쓰자.'];
  const { input, sources, originals } = blind({ topic: '팀 글쓰기에 어떤 AI를 쓸까?', answers: said });
  assert.equal(input.candidates.length, 3);
  for (const { label, text, count } of input.candidates) {
    assert.equal(count, 1);
    assert.match(text, /^\[모델[123]\]를 쓰자\.$/u);
    assert.deepEqual(sources[label].map(s => s.text), [originals[label]]);
  }
  assert.equal(new Set(input.candidates.map(c => c.text)).size, 3);
  assert.deepEqual(Object.values(originals).sort(), [...said].sort());
  const wire = JSON.stringify(input);
  assert.doesNotMatch(wire, /ChatGPT|GPT|Claude|Gemini|OpenAI|Anthropic|Google|챗|클로드|제미|구글/iu);
  for (const e of employees) for (const value of [e.id, e.name, e.model]) assert.ok(!wire.includes(value));
});

test('같은 이름은 주제와 모든 답에서 같은 표시를 쓰고, 한글과 영문 표기도 한 이름으로 본다', () => {
  const { input, sources } = blind({
    topic: 'Claude와 ChatGPT 가운데 무엇을 쓸까?',
    answers: ['클로드를 쓰자.', 'Claude를 쓰자.', '챗GPT를 쓰자.'],
  });
  const [claude, chatgpt] = input.topic.match(/\[모델\d+\]/gu);
  assert.notEqual(claude, chatgpt);
  assert.equal(input.topic, `${claude}와 ${chatgpt} 가운데 무엇을 쓸까?`);
  const shared = input.candidates.find(c => c.count === 2);
  assert.equal(shared.text, `${claude}를 쓰자.`);
  assert.deepEqual(sources[shared.label].map(s => s.text), ['Claude를 쓰자.', '클로드를 쓰자.']);
  assert.deepEqual(input.candidates.find(c => c.count === 1).text, `${chatgpt}를 쓰자.`);
});

test('회사와 모델은 따로 번호를 매기고, 이름에 붙여 쓴 버전이 다르면 다른 이름으로 본다', () => {
  const { input } = blind({
    answers: ['Anthropic의 Claude3를 쓰자.', 'Anthropic의 Claude-3를 쓰자.', 'Anthropic의 Claude3.5를 쓰자.'],
  });
  assert.equal(input.candidates.length, 2);
  const same = input.candidates.find(c => c.count === 2).text;
  const other = input.candidates.find(c => c.count === 1).text;
  assert.match(same, /^\[회사1\]의 \[모델[12]\]를 쓰자\.$/u);
  assert.match(other, /^\[회사1\]의 \[모델[12]\]를 쓰자\.$/u);
  assert.notEqual(same, other);
});

test('답에 직접 쓴 표시 모양 글은 진짜 표시로 바뀐 이름과 합쳐지지 않는다', () => {
  const { input } = blind({ answers: ['Claude를 쓰자.', '[모델1]를 쓰자.', '[회사1]를 쓰자.'] });
  assert.deepEqual(input.candidates.map(c => c.text).sort(), ['(모델1)를 쓰자.', '(회사1)를 쓰자.', '[모델1]를 쓰자.']);
  assert.ok(input.candidates.every(c => c.count === 1));
});

test('세션 표시는 몫을 잴 때 쓰는 가장 넓은 표시보다 길지 않다', () => {
  const redact = createRedactor(employees);
  assert.equal(redact('Claude와 구글 폼'), '[모델99999]와 [회사99999] 폼');
  const said = ['ChatGPT를 쓰자.', 'Claude와 구글 폼을 쓰자.', 'gemini-3와 OpenAI를 쓰자.'];
  const { input, originals } = blind({ answers: said });
  for (const { label, text } of input.candidates) {
    assert.ok(Buffer.byteLength(text) < Buffer.byteLength(redact(originals[label])));
  }
});

test('빈 시드나 맞지 않는 슬롯 길이를 거절한다', () => {
  assert.throws(() => blind({ seed: '' }), TypeError);
  assert.throws(() => blind({ answers: ['하나'] }), TypeError);
});

const candidates = [{ label: 'A' }, { label: 'B' }, { label: 'C' }];
const result = () => ({
  consensus: ['  회원 경험  '], conflicts: ['인력 확보'], risks: [' 초과 비용 '],
  firstChoice: { label: 'B', reason: '  준비 기간이 짧다  ' },
  rejected: [{ label: 'C', reason: '투자비' }, { label: 'A', reason: '인력이 필요하다' }],
});
const schemaError = { code: 'SCHEMA' };

test('팀장 결과에서 근거와 합의의 앞뒤 공백을 지우고 입력 객체와 분리한다', () => {
  const original = result();
  const validated = validateRecommendation(original, candidates);
  assert.deepEqual(validated.risks, ['초과 비용']);
  assert.equal(validated.firstChoice.reason, '준비 기간이 짧다');
  validated.rejected[0].label = 'A';
  assert.equal(original.rejected[0].label, 'C');
});

test('후보 한 개일 때 모든 분석 배열과 탈락 배열이 비어 있어도 된다', () => {
  const value = { consensus: [], conflicts: [], risks: [], firstChoice: { label: 'A', reason: '조건에 맞는다' }, rejected: [] };
  assert.deepEqual(validateRecommendation(value, [candidates[0]]), value);
});

test('등록 후보가 없으면 팀장이 라벨을 만들 수 없다', () => {
  assert.throws(() => validateRecommendation(result(), []), schemaError);
});

const invalidCases = [
  ['문자열 JSON', value => JSON.stringify(value)],
  ['합의 필드 누락', value => { delete value.consensus; return value; }],
  ['알 수 없는 출처 필드', value => ({ ...value, employeeId: 'desk-west' })],
  ['상충 의견이 문자열', value => ({ ...value, conflicts: '없음' })],
  ['위험 요소가 숫자', value => ({ ...value, risks: [32] })],
  ['분석이 빈 문자열', value => ({ ...value, consensus: ['\u200B '] })],
  ['분석 배열 제한 초과', value => ({ ...value, risks: new Array(33).fill('위험') })],
  ['희소 배열', value => ({ ...value, conflicts: new Array(1) })],
  ['등록되지 않은 1순위 라벨', value => ({ ...value, firstChoice: { label: 'D', reason: '???' } })],
  ['알 수 없는 탈락 라벨', value => { value.rejected[0].label = 'Z'; return value; }],
  ['1순위를 탈락 목록에서 재사용', value => { value.rejected[0].label = 'B'; return value; }],
  ['같은 탈락 라벨 두 번', value => { value.rejected[0].label = 'A'; return value; }],
  ['탈락 라벨 누락', value => ({ ...value, rejected: value.rejected.slice(1) })],
  ['탈락 사유 공백', value => { value.rejected[0].reason = ' '; return value; }],
  ['근거 길이 초과', value => { value.firstChoice.reason = '가'.repeat(4001); return value; }],
  ['선택 객체의 추가 필드', value => { value.firstChoice.provider = '가상'; return value; }],
];
for (const [name, change] of invalidCases) {
  test('팀장 스키마가 거절한다 / ' + name, () => {
    assert.throws(() => validateRecommendation(change(result()), candidates), schemaError);
  });
}

test('팀장 고정 지시문은 분석 필드와 중복 수의 뜻, 본문의 용도와 가린 이름 표시를 설명한다', () => {
  for (const name of ['consensus', 'conflicts', 'risks', 'firstChoice', 'rejected', 'count', '본문', '[회사1]', '[모델1]']) {
    assert.ok(LEADER_INSTRUCTIONS.includes(name));
  }
});
