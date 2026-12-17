'use strict';

const options = Object.freeze(['토퍼', '초 추가', '포장', '과일 추가']);
const ingredients = Object.freeze([
  '딸기', '생크림', '밀가루', '버터', '설탕', '달걀', '초콜릿', '치즈', '우유', '크림치즈',
  '박력분', '강력분', '소금', '베이킹파우더', '아몬드가루', '코코아', '바닐라', '말차', '블루베리', '망고'
]);
const units = Object.freeze(['g', 'ml', '개', '장', 'kg', 'L']);

function fail(code) {
  throw Object.assign(new Error(code), {code});
}

function shape(value, keys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && Reflect.ownKeys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}

function integer(value, min, max) {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function list(value, max) {
  // 배열의 자체 키는 각 항목의 인덱스와 length뿐이다.
  return Array.isArray(value) && value.length <= max && Reflect.ownKeys(value).length === value.length + 1;
}

function validRows(rows, names, keys, valid) {
  if (!list(rows, names.length)) return false;
  const seen = new Set();
  for (const row of rows) {
    if (!shape(row, keys) || !names.includes(row.name) || seen.has(row.name) || !valid(row)) return false;
    seen.add(row.name);
  }
  return true;
}

function validPrices(rate, names = options) {
  return integer(rate.base, 0, 100_000_000) && integer(rate.free, 0, 500) && integer(rate.per, 0, 1_000_000) &&
    validRows(rate.extras, names, ['name', 'price'], row => integer(row.price, 0, 10_000_000));
}

function validRecipe(recipe) {
  return validRows(recipe, ingredients, ['name', 'unit', 'amount'],
    row => units.includes(row.unit) && integer(row.amount, 1, 1_000_000));
}

function validateRate(rate, flavors, sizes, names = options) {
  if (!shape(rate, ['flavor', 'size', 'base', 'free', 'per', 'extras', 'recipe']) ||
      typeof rate.flavor !== 'string' || !Array.isArray(flavors) || !flavors.includes(rate.flavor) ||
      typeof rate.size !== 'string' || !Array.isArray(sizes) || !sizes.includes(rate.size) ||
      !validPrices(rate, names) || !validRecipe(rate.recipe)) fail('RATE');
  return true;
}

// 업종별 목록과 범위는 호출하는 쪽에서 검사한다. 추가 요금도 한 개 기준이다.
function price(rate, {count, letters, extras: names}) {
  const {base, free, per} = rate;
  const extras = [];
  let optionWon = 0;
  for (const name of names) {
    const item = rate.extras.find(row => row.name === name);
    if (!item || extras.some(row => row.name === name)) fail('OPTION');
    extras.push({name, price: item.price});
    optionWon += item.price;
  }
  const letterWon = Math.max(0, letters - free) * per;
  const unitWon = base + optionWon + letterWon;
  const totalWon = unitWon * count;
  if (![optionWon, letterWon, unitWon, totalWon].every(Number.isSafeInteger)) fail('QUOTE');
  return {count, letters, base, free, per, extras, optionWon, letterWon, unitWon, totalWon};
}

function findRate(catalog, {flavor, size}) {
  return catalog.find(rate => rate.flavor === flavor && rate.size === size);
}

function quote(catalog, x, names = options) {
  if (!shape(x, ['flavor', 'size', 'count', 'letters', 'extras']) ||
      !integer(x.count, 1, 999) || !integer(x.letters, 0, 500)) fail('QUOTE');
  const rate = findRate(catalog, x);
  if (!rate) fail('NO_PRICE');
  if (!list(x.extras, names.length) || !x.extras.every(name => names.includes(name))) fail('OPTION');
  if (!validPrices(rate, names)) fail('QUOTE');
  return {flavor: rate.flavor, size: rate.size, ...price(rate, x)};
}

function aggregate(rows) {
  const totals = new Map();
  for (const {recipe, count} of rows) {
    for (const {name, unit, amount} of recipe) {
      const key = JSON.stringify([name, unit]);
      if (!totals.has(key)) totals.set(key, {name, unit, amount: 0});
      const total = totals.get(key);
      total.amount += amount * count;
      if (!Number.isSafeInteger(total.amount)) fail('RATE');
    }
  }
  return [...totals.values()];
}

function materials(orders, catalog) {
  if (!catalog.every(rate => validRecipe(rate?.recipe))) fail('RATE');
  const days = new Map();
  for (const order of orders) {
    if (order.done) continue;
    const day = order.startDay;
    if (!days.has(day)) days.set(day, {day, rows: [], missing: []});
    const group = days.get(day);
    const rate = findRate(catalog, order);
    if (!rate || rate.recipe.length === 0) group.missing.push(order.number);
    else group.rows.push({recipe: rate.recipe, count: order.count});
  }
  return [...days.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map(({day, rows, missing}) => ({day, totals: aggregate(rows), missing: missing.sort((a, b) => a - b)}));
}

// 매장의 벽시계 시각을 달력 위의 분으로만 계산한다. 준비 시간은 주문 전체에 한 번 적용한다.
function interval({day, time, minutes}) {
  const end = Date.parse(day + 'T' + time + ':00Z') / 60000;
  return {start: end - minutes, end};
}

function startOf(spec) {
  const iso = new Date(interval(spec).start * 60000).toISOString();
  return {startDay: iso.slice(0, 10), startTime: iso.slice(11, 16)};
}

function conflicts(orders, spec, exceptId = null) {
  const target = interval(spec);
  const numbers = [];
  for (const order of orders) {
    if (order.done || (exceptId !== null && order.id === exceptId)) continue;
    const other = interval(order);
    if (other.start < target.end && target.start < other.end) numbers.push(order.number);
  }
  return numbers.sort((a, b) => a - b);
}

module.exports = {options, ingredients, units, validateRate, quote, materials, conflicts, startOf, price, aggregate};
