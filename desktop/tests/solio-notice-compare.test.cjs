'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {compareNotice} = require('../src/solio-notice-compare.cjs');

const plan = Object.freeze({industry: '제조업', products: '원목 가구'});
const invalid = {ok: false, code: 'VALUE'};
const noPlan = {ok: false, code: 'NO_PLAN'};

test('공고 앞머리 기호와 번호가 붙어도 원래 줄과 조건 단서를 보존한다', () => {
  for (const prefix of ['○ ', '□', '- ', '• ', '※ ', 'ㅇ ', 'o ', '①', '1. ', '12)', '(3) ', 'ㆍ ', '가. ', '나)']) {
    const r = compareNotice(plan, [
      prefix + '업종: 제조업', '', prefix + '제품： 원목 가구',
      prefix + '제출서류: 신청서, 필요 시 확인서', prefix + '구비서류: 사업자등록증',
      prefix + '제외 업종: 제조업', '미포함 상품: 원목 가구',
    ].join('\n'));
    assert.deepEqual(r.comparisons, [
      {line: 1, field: 'industry', status: 'sameText'}, {line: 3, field: 'products', status: 'sameText'},
    ], prefix);
    assert.deepEqual(r.preparation, [
      {line: 1, kind: 'condition'}, {line: 3, kind: 'condition'},
      {line: 4, kind: 'documents'}, {line: 5, kind: 'documents'},
      {line: 6, kind: 'source'}, {line: 7, kind: 'source'},
    ], prefix);
  }
});

test('원문에 빈 줄, 탭, 다른 줄바꿈이 섞여도 줄 번호와 조건부 서류가 보존된다', () => {
  const text = '\r\n업태 :\t제조업\r\n \t \n제품： 원목 가구\r제출서류: 신청서, 해당 시 실적 증빙\n제외: 중복 신청\n';
  assert.deepEqual(compareNotice(plan, text), {
    ok: true, requiresReview: true,
    comparisons: [
      {line: 2, field: 'industry', status: 'sameText'},
      {line: 4, field: 'products', status: 'sameText'},
    ],
    preparation: [
      {line: 2, kind: 'condition'}, {line: 4, kind: 'condition'},
      {line: 5, kind: 'documents'}, {line: 6, kind: 'source'},
    ],
  });
});

test('같은 정본을 재사용하며 공고 교체와 정본 수정은 즉시 반영한다', () => {
  const text = '업종: 제조업\n구비서류: 신청서';
  const first = compareNotice(plan, text);
  assert.equal(first.comparisons[0].status, 'sameText');
  assert.equal(first.preparation[1].kind, 'documents');
  const second = compareNotice(plan, '상품: 철제 가구\n사업장 소재지 확인');
  assert.deepEqual(second.comparisons, [{line: 1, field: 'products', status: 'differentText'}]);
  assert.deepEqual(second.preparation.at(-1), {line: null, kind: 'documents'});
  assert.equal(compareNotice({...plan, industry: '소매업'}, text).comparisons[0].status, 'differentText');
  const original = structuredClone(first);
  first.preparation.push({line: 500, kind: 'source'});
  first.comparisons[0].status = 'unknown';
  assert.deepEqual(compareNotice(plan, text), original);
});

test('복합 조건, 부분 일치, 제외 조건, 겹친 줄과 표제 없는 문장을 임의로 해석하지 않는다', () => {
  const result = compareNotice(plan, [
    '업종: 제조업 및 지식서비스산업', '업종: 제조업 제외', '업종: 제조업 제외',
    '상품: 가구', '제품: 원목  가구', '필수 업종: 제조업', '업종: 원목 가구', '제외 업종: 제조업',
  ].join('\n'));
  assert.deepEqual(result.comparisons.map(row => row.line), [1, 2, 3, 4, 5, 7]);
  assert.ok(result.comparisons.every(row => row.status === 'differentText'));
  assert.deepEqual(result.preparation.map(row => row.line), [1, 2, 3, 4, 5, 6, 7, 8, null]);
  assert.equal(result.requiresReview, true);
});

test('공고의 ※ 뒤 표제만 인식하고 복수 업종과 첨부파일을 그대로 확인 대상으로 둔다', () => {
  const result = compareNotice(plan, '※ 업태 :\u00a0\u00a0제조업 및 지식서비스산업\n2.제출서류.zip');
  assert.deepEqual(result.comparisons, [{line: 1, field: 'industry', status: 'differentText'}]);
  assert.deepEqual(result.preparation, [
    {line: 1, kind: 'condition'}, {line: 2, kind: 'source'}, {line: null, kind: 'documents'},
  ]);
});

test('빈 칸과 미확인 값은 양쪽이 같아도 미확인이 우선이다', () => {
  for (const missing of ['', '\t ', '[확인 필요]', '[가림]', '일부 [확인 필요]']) {
    const text = '제품: ' + missing + '\n업종: ' + missing;
    const result = compareNotice({...plan, products: missing}, text);
    assert.deepEqual(result.comparisons.map(row => row.status), ['unknown', 'unknown']);
    assert.deepEqual(compareNotice({industry: missing, products: missing}, text), noPlan);
    assert.equal(compareNotice({...plan, industry: missing}, '업종: 제조업').comparisons[0].status, 'unknown');
  }
});

test('첨부, 미확인 서류, 값 없는 표제와 후속 줄은 원문에 남긴다', () => {
  const result = compareNotice(plan, '제출서류:\n- 사업자등록증\n구비서류: [확인 필요]\n첨부 확인');
  assert.deepEqual(result.comparisons, []);
  assert.deepEqual(result.preparation, [
    ...[1, 2, 3, 4].map(line => ({line, kind: 'source'})),
    {line: null, kind: 'condition'}, {line: null, kind: 'documents'},
  ]);
  assert.deepEqual(compareNotice(plan, '업종:').preparation,
    [{line: 1, kind: 'condition'}, {line: null, kind: 'documents'}]);
});

test('입력 타입과 한도를 확인하고 한도 안의 보조 평면 문자를 온전히 비교한다', () => {
  for (const bad of [null, [], {}, {industry: '제조업'}, {...plan, products: 1}, {...plan, industry: null},
    {...plan, products: 'a'.repeat(1001)}, {...plan, industry: '🌳'.repeat(201)}]) {
    assert.deepEqual(compareNotice(bad, '업종: 제조업'), invalid);
  }
  const full = {industry: '🌳'.repeat(200), products: '🌳'.repeat(1000)};
  assert.equal(compareNotice(full, '상품:' + full.products).comparisons[0].status, 'sameText');
  assert.equal(compareNotice(plan, '🌳'.repeat(10000)).ok, true);
  assert.equal(compareNotice(plan, '행\r\n'.repeat(299)).ok, true);
  for (const bad of [null, 1, {}, [], '', '\n \r\n\t', '🌳'.repeat(10000) + '가', '행\r\n'.repeat(300)]) {
    assert.deepEqual(compareNotice(plan, bad), invalid);
  }
});

test('제어 문자는 잘라내지 않고 양쪽 입력에서 거절한다', () => {
  for (const char of ['\0', '\u000b', '\u001f', '\u007f', '\u0085', '\u009f', '\u2028', '\u2029']) {
    assert.deepEqual(compareNotice(plan, '업종: ' + char + '제조업'), invalid);
    assert.deepEqual(compareNotice({...plan, products: '가' + char}, '상품: 가'), invalid);
  }
});

test('결과에 원문, 정본, 계정, 주소나 자격 판정이 실리지 않는다', () => {
  const result = compareNotice({...plan, member: 'synthetic-id'}, 'https://example.org/\n업종: 제조업\n제출서류: <표>');
  assert.deepEqual(result, {
    ok: true, requiresReview: true, comparisons: [{line: 2, field: 'industry', status: 'sameText'}],
    preparation: [{line: 1, kind: 'source'}, {line: 2, kind: 'condition'}, {line: 3, kind: 'documents'}],
  });
});
