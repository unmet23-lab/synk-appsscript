'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {
  options, ingredients, units, validateRate, quote, materials, conflicts, startOf, price, aggregate
} = require('../src/estimate-shop-math.cjs');

const flavors = ['딸기', '초코'];
const sizes = ['1호', '2호'];
const rate = {
  flavor: '딸기', size: '1호', base: 30000, free: 10, per: 500,
  extras: [{name: '토퍼', price: 1000}, {name: '포장', price: 3000}],
  recipe: [{name: '딸기', unit: '개', amount: 5}, {name: '생크림', unit: 'g', amount: 120}]
};
const request = {flavor: '딸기', size: '1호', count: 3, letters: 13, extras: ['포장', '토퍼']};

function rejects(code, run) {
  assert.throws(run, {name: 'Error', message: code, code});
}

test('공방 선택 목록은 고정되고 배합은 재료별 한 줄씩 최대 20줄이다', () => {
  assert.deepEqual(options, ['토퍼', '초 추가', '포장', '과일 추가']);
  for (const name of ['딸기', '생크림', '밀가루', '버터', '설탕', '달걀', '초콜릿', '치즈', '우유']) {
    assert.ok(ingredients.includes(name));
  }
  for (const unit of ['g', 'ml', '개', '장']) assert.ok(units.includes(unit));
  for (const list of [options, ingredients, units]) {
    assert.ok(Object.isFrozen(list));
    assert.equal(new Set(list).size, list.length);
  }
  const recipe = ingredients.map(name => ({name, unit: 'g', amount: 1}));
  assert.equal(recipe.length, 20);
  assert.equal(validateRate({...rate, recipe}, flavors, sizes), true);
  rejects('RATE', () => validateRate({...rate, recipe: [...recipe, recipe[0]]}, flavors, sizes));
});

test('가격표와 하위 행은 정해진 필드와 등록된 값만 받고 옵션과 재료 이름은 중복될 수 없다', () => {
  const extra = rate.extras[0];
  const item = rate.recipe[0];
  const invalid = [
    null, [], {}, {...rate, memo: '자유 입력'}, {...rate, flavor: '미등록'}, {...rate, size: '미등록'},
    {...rate, extras: null}, {...rate, recipe: {}}, {...rate, recipe: Array(1)},
    ...[null, {name: '포장'}, {...extra, text: ''}, {...extra, name: '리본'}].map(row => ({...rate, extras: [row]})),
    ...[null, {name: '딸기'}, {...item, text: ''}, {...item, name: '장미'}, {...item, unit: '송이'}]
      .map(row => ({...rate, recipe: [row]})),
    {...rate, extras: [extra, {...extra, price: 0}]},
    {...rate, recipe: [item, {...item, unit: 'g'}]}
  ];
  for (const key of Object.keys(rate)) {
    const row = {...rate};
    delete row[key];
    invalid.push(row);
  }
  for (const row of invalid) rejects('RATE', () => validateRate(row, flavors, sizes));
});

test('기본가, 무료 글자 수, 글자당 요금, 옵션 가격, 재료량은 범위 안의 정수만 받는다', () => {
  for (const [min, max, change] of [
    [0, 100000000, base => ({base})],
    [0, 500, free => ({free})],
    [0, 1000000, per => ({per})],
    [0, 10000000, price => ({extras: [{name: '토퍼', price}]})],
    [1, 1000000, amount => ({recipe: [{name: '딸기', unit: 'g', amount}]})]
  ]) {
    const check = value => validateRate({...rate, ...change(value)}, flavors, sizes);
    for (const value of [min, max]) assert.equal(check(value), true);
    for (const value of [min - 1, max + 1, 1.5, NaN, Infinity, null, true, '', ' ', '1']) {
      rejects('RATE', () => check(value));
    }
  }
});

test('맛과 크기가 모두 맞는 행에서 선택 순서로 옵션을 담고 초과 요금을 개당 더한다', () => {
  const catalog = [{...rate, size: '2호', base: 40000}, {...rate, flavor: '초코', base: 35000}, rate];
  const original = structuredClone({catalog, request});
  const result = quote(catalog, request);
  assert.deepEqual(result, {
    flavor: '딸기', size: '1호', count: 3, letters: 13, base: 30000, free: 10, per: 500,
    extras: [{name: '포장', price: 3000}, {name: '토퍼', price: 1000}],
    optionWon: 4000, letterWon: 1500, unitWon: 35500, totalWon: 106500
  });
  result.extras[0].price = 0;
  assert.deepEqual({catalog, request}, original);
  for (const letters of [0, 10]) {
    assert.equal(quote(catalog, {...request, count: 1, letters, extras: []}).totalWon, 30000);
  }
});

test('배합이 없어도 명시한 0원과 최대 금액은 정확히 계산한다', () => {
  const free = {...rate, base: 0, free: 0, per: 0, extras: [], recipe: []};
  assert.equal(validateRate(free, flavors, sizes), true);
  assert.equal(quote([free], {...request, extras: []}).totalWon, 0);
  const max = {...free, base: 100000000, per: 1000000, extras: options.map(name => ({name, price: 10000000}))};
  assert.equal(validateRate(max, flavors, sizes), true);
  const result = quote([max], {...request, count: 999, letters: 500, extras: options});
  assert.equal(result.unitWon, 640000000);
  assert.equal(result.totalWon, 639360000000);
});

test('가격표 누락, 잘못된 수량과 글자 수, 미확인 금액, 잘못된 옵션을 구별한다', () => {
  rejects('NO_PRICE', () => quote([], request));
  for (const change of [{size: '2호'}, {flavor: '초코'}]) {
    rejects('NO_PRICE', () => quote([rate], {...request, ...change}));
  }
  for (const count of [0, 1000, 1.5, '', '1', NaN, true]) rejects('QUOTE', () => quote([rate], {...request, count}));
  for (const letters of [-1, 501, 0.5, '', '0', null]) rejects('QUOTE', () => quote([rate], {...request, letters}));
  for (const change of [{base: null}, {free: ''}, {per: '500'}, {extras: [{name: '포장', price: ''}]}]) {
    rejects('QUOTE', () => quote([{...rate, ...change}], request));
  }
  for (const x of [null, {}, {...request, text: '임의 문구'}, {...request, base: 0}]) {
    rejects('QUOTE', () => quote([rate], x));
  }
  for (const extras of [null, '포장', Array(1), ['포장', '포장'], ['초 추가'], ['임의 문구'], [rate.extras[0]]]) {
    rejects('OPTION', () => quote([rate], {...request, extras}));
  }
});

const pickup = {day: '2028-01-01', time: '00:30', minutes: 60, count: 3};
function order(number, changes = {}) {
  const spec = {...pickup, id: String(number), number, flavor: '딸기', size: '1호', done: false, ...changes};
  return {...spec, ...startOf(spec)};
}

test('시작일별로 미완료 주문만 모으고 같은 재료도 단위가 다르면 따로 합산한다', () => {
  const catalog = [
    rate, {...rate, flavor: '초코', recipe: []},
    {...rate, size: '2호', recipe: [{name: '딸기', unit: 'g', amount: 100}, {name: '생크림', unit: 'g', amount: 180}]}
  ];
  const orders = [
    order(9, {time: '15:00', flavor: '초코'}), order(12, {flavor: '초코'}),
    order(5), order(2, {flavor: '초코', size: '2호'}), order(4, {size: '2호', count: 2}),
    order(6, {done: true}), order(7, {flavor: '초코', done: true, day: '2028-01-03'})
  ];
  const original = structuredClone({orders, catalog});
  assert.deepEqual(materials(orders, catalog), [
    {day: '2027-12-31', totals: [
      {name: '딸기', unit: '개', amount: 15}, {name: '생크림', unit: 'g', amount: 720},
      {name: '딸기', unit: 'g', amount: 200}
    ], missing: [2, 12]},
    {day: '2028-01-01', totals: [], missing: [9]}
  ]);
  assert.deepEqual({orders, catalog}, original);
  assert.deepEqual(materials([order(1, {done: true})], catalog), []);
  assert.deepEqual(aggregate([]), []);
});

test('공방 재료 합계에 등록되지 않은 이름이나 단위가 노출되지 않는다', () => {
  for (const change of [{name: '임의 문구'}, {unit: '임의 문구'}]) {
    const recipe = [{...rate.recipe[0], ...change}];
    rejects('RATE', () => materials([order(1)], [{...rate, recipe}]));
  }
});

test('주문 2,000건의 최대 수량과 최대 배합량을 재료별로 정확히 합산한다', () => {
  const orders = Array.from({length: 2000}, (_, i) => order(i + 1, {count: 999}));
  const recipe = ingredients.map(name => ({name, unit: 'g', amount: 1_000_000}));
  assert.deepEqual(materials(orders, [{...rate, recipe}]), [{
    day: '2027-12-31', missing: [],
    totals: ingredients.map(name => ({name, unit: 'g', amount: 1_998_000_000_000}))
  }]);
});

test('공통 계산에서 안전한 정수 범위를 넘는 합계는 돌려주지 않는다', () => {
  const max = Number.MAX_SAFE_INTEGER;
  rejects('QUOTE', () => price({...rate, base: max}, {count: 2, letters: 0, extras: []}));
  const recipe = [{name: '장미', unit: '송이', amount: max}];
  rejects('RATE', () => aggregate([{recipe, count: 1}, {recipe, count: 1}]));
});

test('제작 시간은 수량과 무관하며 연도, 윤일, 서머타임 경계에서 달력상의 분을 뺀다', () => {
  assert.deepEqual(startOf(pickup), {startDay: '2027-12-31', startTime: '23:30'});
  assert.deepEqual(startOf({...pickup, day: '2028-03-01', minutes: 1440}), {startDay: '2028-02-29', startTime: '00:30'});
  assert.deepEqual(startOf({...pickup, day: '2028-03-12', time: '03:15'}), {startDay: '2028-03-12', startTime: '02:15'});
});

test('자정 양쪽에서 1분이라도 겹치는 번호만 오름차순으로 모으고 완료와 편집 본인은 뺀다', () => {
  const orders = [
    order(15, {day: '2027-12-31', time: '23:31'}), order(8, {day: '2027-12-31', time: '23:30'}),
    order(7, {time: '01:30'}), order(2, {time: '01:29'}), order(1, {done: true}),
    order(10), order(4, {minutes: 10}), order(6, {time: '01:00', minutes: 120}), order(3, {day: '2028-01-02'})
  ];
  assert.deepEqual(conflicts(orders, pickup), [2, 4, 6, 10, 15]);
  assert.deepEqual(conflicts(orders, pickup, '10'), [2, 4, 6, 15]);
  assert.deepEqual(conflicts([], pickup), []);
});

const afternoon = {day: '2026-12-15', time: '15:00'};

test('꽃집 중형 장미 다발 2개에 포장과 카드 초과 2자씩을 더한다', () => {
  const rate = {base: 35000, free: 12, per: 500, extras: [{name: '포장', price: 3000}]};
  const result = price(rate, {count: 2, letters: 14, extras: ['포장']});
  assert.equal(result.letterWon, 1000);
  assert.equal(result.unitWon, 39000);
  assert.equal(result.totalWon, 78000);
  const recipe = [{name: '장미', unit: '송이', amount: 7}, {name: '포장지', unit: '장', amount: 2}];
  assert.deepEqual(aggregate([{recipe, count: 2}]), [
    {name: '장미', unit: '송이', amount: 14}, {name: '포장지', unit: '장', amount: 4}
  ]);
  assert.deepEqual(startOf({...afternoon, minutes: 70}), {startDay: afternoon.day, startTime: '13:50'});
});

test('네일샵 젤 단색 1회에 제거 비용을 더한다', () => {
  const rate = {base: 45000, free: 0, per: 0, extras: [{name: '제거', price: 10000}]};
  const result = price(rate, {count: 1, letters: 0, extras: ['제거']});
  assert.equal(result.totalWon, 55000);
  const recipe = [{name: '파일', unit: '개', amount: 1}, {name: '패드', unit: '장', amount: 3}];
  assert.deepEqual(aggregate([{recipe, count: 1}]), recipe);
  assert.deepEqual(startOf({...afternoon, minutes: 90}), {startDay: afternoon.day, startTime: '13:30'});
});

test('사진관 증명사진 1세트에 인화 2매를 추가한다', () => {
  const rate = {base: 60000, free: 0, per: 0, extras: [{name: '인화 2매 추가', price: 8000}]};
  const result = price(rate, {count: 1, letters: 0, extras: ['인화 2매 추가']});
  assert.equal(result.totalWon, 68000);
  const recipe = [{name: '인화지', unit: '장', amount: 6}, {name: '봉투', unit: '개', amount: 1}];
  assert.deepEqual(aggregate([{recipe, count: 1}]), recipe);
  assert.deepEqual(startOf({...afternoon, minutes: 40}), {startDay: afternoon.day, startTime: '14:20'});
});

test('주문 제작 컵 3개에 선물 포장과 각인 초과 3자씩을 더한다', () => {
  const rate = {base: 12000, free: 5, per: 500, extras: [{name: '선물 포장', price: 1500}]};
  const result = price(rate, {count: 3, letters: 8, extras: ['선물 포장']});
  assert.equal(result.letterWon, 1500);
  assert.equal(result.unitWon, 15000);
  assert.equal(result.totalWon, 45000);
  const recipe = [{name: '컵', unit: '개', amount: 1}, {name: '상자', unit: '개', amount: 1}];
  assert.deepEqual(aggregate([{recipe, count: 3}]), [
    {name: '컵', unit: '개', amount: 3}, {name: '상자', unit: '개', amount: 3}
  ]);
  assert.deepEqual(startOf({...afternoon, minutes: 120}), {startDay: afternoon.day, startTime: '13:00'});
});
