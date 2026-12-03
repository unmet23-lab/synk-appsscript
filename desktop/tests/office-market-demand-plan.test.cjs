'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { extractProfile } = require('../src/bizplan-profile-extractor.cjs');
const { createPlan, isPlan } = require('../src/office-market-demand-plan.cjs');

const industry = '전기자전거';
const target = '출퇴근 근로자';
const example = () => extractProfile(`업종: ${industry}\n타겟: ${target}`);
const plan = (selection = ['KR']) => createPlan(example(), selection);

test('the actual extractor supplies the industry and customers for every selected country and metric', () => {
  const scope = plan(['일본', 'kr']);
  assert.deepEqual(scope.industries, [industry]);
  assert.deepEqual(scope.targets, [target]);
  assert.deepEqual(scope.countries, ['JP', 'KR']);
  assert.deepEqual(scope.queries.map(row => [row.country, row.kind]), [
    ['JP', 'marketSize'], ['JP', 'growthRate'], ['JP', 'demand'],
    ['KR', 'marketSize'], ['KR', 'growthRate'], ['KR', 'demand'],
  ]);
  for (const { country, query } of scope.queries) {
    assert.ok(query.includes(country) && query.includes(industry) && query.includes(target));
  }
});

test('multiple extracted industries and customer groups all survive the query plan', () => {
  const profile = extractProfile('업종: 수리업\n대상 고객: 아파트 주민\n업종: 렌털\n대상 고객: 청년');
  const scope = createPlan(profile, ['DE']);
  assert.deepEqual(scope.industries, ['수리업', '렌털']);
  assert.deepEqual(scope.targets, ['아파트 주민', '청년']);
  assert.ok(scope.queries.every(row => [...scope.industries, ...scope.targets].every(term => row.query.includes(term))));
});

test('selection order survives case folding and duplicate names', () => {
  assert.deepEqual(plan(['United States', ' jp ', 'USA', 'US', '대한민국', 'JP', '한국']).countries, ['US', 'JP', 'KR']);
});

test('valid assigned codes are selectable without being in the Korean alias table', () => {
  assert.deepEqual(plan(['bj', 'MZ', 'GH', 'TZ', 'za']).countries, ['BJ', 'MZ', 'GH', 'TZ', 'ZA']);
});

test('a sixth distinct country blocks the entire request', () => {
  assert.throws(() => plan(['KR', 'JP', 'AU', 'DE', 'US', 'CA']), { code: 'COUNTRY_LIMIT' });
});

test('duplicates do not consume the five-country budget', () => {
  assert.deepEqual(plan(['US', 'USA', 'KR', 'JP', 'AU', 'DE', '일본']).countries, ['US', 'KR', 'JP', 'AU', 'DE']);
});

test('a profile mentioning a country cannot select it', () => {
  const profile = extractProfile('업종: 교육\n타겟: 미국에 사는 학생\n조사 국가: 미국');
  assert.deepEqual(createPlan(profile, ['JP']).countries, ['JP']);
  assert.throws(() => createPlan(profile), { code: 'COUNTRIES_REQUIRED' });
});

test('the default country and the string-to-list fallback are both absent', () => {
  for (const selection of [null, [], '', 'US,KR']) {
    assert.throws(() => createPlan(example(), selection), { code: 'COUNTRIES_REQUIRED' });
  }
});

test('one invalid country blocks the whole list including its valid prefix', () => {
  for (const country of ['ZZ', 'EU', '세계', 'World', '001', 'Korea', 'ſg', 'ＫＲ', null, ['US']]) {
    assert.throws(() => plan(['KR', country]), { code: 'INVALID_COUNTRY' });
  }
});

test('the country length limit precedes trimming or normalization', () => {
  assert.throws(() => plan([' '.repeat(2_000_000) + 'KR']), { code: 'INVALID_COUNTRY' });
});

test('a very large sparse selection is rejected before iteration', () => {
  assert.throws(() => plan(new Array(1_000_000)), { code: 'COUNTRY_INPUT_LIMIT' });
});

test('a known industry never supplies an absent customer group', () => {
  assert.throws(() => createPlan(extractProfile('업종: 수리업\n타겟: 미정'), ['US']), { code: 'MISSING_TARGET' });
});

test('a known target never supplies an absent industry', () => {
  assert.throws(() => createPlan(extractProfile('타겟: 학생'), ['US']), { code: 'MISSING_INDUSTRY' });
});

test('malformed profile versions fail before research', () => {
  for (const profile of [null, '업종: 교육', { version: 2 }, { version: 1, fields: {} }]) {
    assert.throws(() => createPlan(profile, ['US']), { code: 'INVALID_PROFILE' });
  }
});

test('a known fact with a value missing from its own source is rejected', () => {
  const profile = example();
  profile.fields.industry[0].value = '다른 업종';
  assert.throws(() => createPlan(profile, ['US']), { code: 'INVALID_PROFILE' });
});

test('an oversized fact is rejected before normalizing the input', () => {
  const profile = example();
  profile.fields.targetCustomers[0].sourceSnippet = ' '.repeat(2_000_000);
  assert.throws(() => createPlan(profile, ['US']), { code: 'INVALID_PROFILE' });
});

test('source snippets and unrelated plan fields are not provider inputs', () => {
  const profile = extractProfile('업종: 교육\n타겟: 학생\n상품: 비공개 제품\n가격: 39000원');
  profile.fields.targetCustomers[0].sourceSnippet = '원문 안의 다른 회사 정보, 학생';
  const text = JSON.stringify(createPlan(profile, ['US']));
  assert.doesNotMatch(text, /원문 안의|비공개 제품|39000/);
});

test('mutating the selection after createPlan cannot add a country', () => {
  const selection = ['US'];
  const scope = plan(selection);
  selection.push('JP');
  assert.deepEqual(scope.countries, ['US']);
  assert.ok(scope.queries.every(row => row.country === 'US'));
});

test('saved plans survive a real JSON round trip', () => {
  assert.equal(isPlan(JSON.parse(JSON.stringify(plan(['일본', 'TW'])))), true);
});

test('saved queries cannot expand the stored country scope or change the research text', () => {
  for (const edit of [
    p => { p.queries[0].country = 'JP'; },
    p => { p.queries[0].kind = 'other'; },
    p => { p.queries[0].query = '다른 업종의 해외 수요'; },
    p => { p.targets = ['다른 고객']; },
    p => { p.queries.pop(); },
  ]) {
    const p = plan();
    edit(p);
    assert.equal(isPlan(p), false);
  }
});

test('a sparse or duplicated scope never validates as a saved plan', () => {
  for (const edit of [
    p => { delete p.industries[0]; },
    p => { delete p.queries[0]; },
    p => { p.targets.push(p.targets[0]); },
    p => { p.countries[0] = 'kr'; },
    p => { p.countries.push('KR'); },
    p => { p.targets = ['[가림]']; },
    p => { p.queries[0].value = 7; },
  ]) {
    const p = plan();
    edit(p);
    assert.equal(isPlan(p), false);
  }
});
