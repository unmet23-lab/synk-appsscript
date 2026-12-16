'use strict';

const {isDeepStrictEqual} = require('node:util');
const {problem} = require('./estimate-chat-rules.cjs');
const math = require('./estimate-shop-math.cjs');

const previewKeys = ['op', 'revision', 'id', 'seq', 'fields'];
const fileKeys = [...previewKeys, 'format', 'confirmed'];
const fieldKeys = ['place', 'design', 'policy', 'letter'];
const publicKeys = ['day', 'time', 'flavor', 'size', 'count', 'lettering'];
const specKeys = [...publicKeys, 'minutes'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const unsafe = /[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]|[^\S ]/u;

function check(ok, code = 'PDF_INPUT') {
  if (!ok) throw problem(code);
}

function shape(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) &&
    Reflect.ownKeys(value).length === keys.length && keys.every(key => {
      const d = Object.getOwnPropertyDescriptor(value, key);
      return d?.enumerable && Object.hasOwn(d, 'value');
    });
}

function positive(n) {
  return Number.isSafeInteger(n) && n > 0;
}

// 공백을 포함한 유니코드 코드 포인트 수를 사용한다. 원문을 정규화하거나 자르지 않는다.
function line(value, max = Infinity) {
  return typeof value === 'string' && value.length <= max * 2 &&
    /[^\s\p{M}]/u.test(value) &&
    !unsafe.test(value.replace(/(\p{Extended_Pictographic})[\ufe0e\ufe0f]/gu, '$1')) &&
    [...value].length <= max;
}

function validate(x) {
  const file = shape(x, fileKeys);
  check(file
    ? x.op === 'confirmFile' && ['pdf', 'png'].includes(x.format) && x.confirmed === true
    : shape(x, previewKeys) && x.op === 'confirmPreview');
  const {revision, id, seq, fields} = x;
  check((typeof revision === 'string' && line(revision) && !revision.includes(' ')) ||
    (Number.isSafeInteger(revision) && revision >= 0));
  check(typeof id === 'string' && uuid.test(id) && positive(seq) && shape(fields, fieldKeys));
  const {place, design, policy, letter} = fields;
  check(line(place, 48) && line(design, 80) && line(policy, 100) &&
    (letter === '' || line(letter, 40)));
  return {place, design, policy, letter};
}

function publicSpec(s) {
  if (!s || typeof s.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.day)) return false;
  const date = new Date(s.day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s.day &&
    typeof s.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time) &&
    line(s.flavor) && line(s.size) && positive(s.count) && s.count <= 999 &&
    typeof s.lettering === 'boolean';
}

function difference(changes, number) {
  // report의 변경 이력은 삽입 역순이다. 시계나 견적 발송 시각으로 정렬하지 않는다.
  const edit = changes.find(row => row?.number === number && row.kind === 'edit');
  if (!edit) return [];
  const {before, after} = edit;
  check(publicSpec(before) && publicSpec(after), 'QUOTE');
  return publicKeys.filter(key => before[key] !== after[key])
    .map(key => ({key, before: before[key], after: after[key]}));
}

function checkedExtras(order, estimate, options) {
  check(estimate && Array.isArray(estimate.extras) && Array.isArray(options), 'QUOTE');
  const {flavor, size, count, lettering} = order;
  const {letters} = estimate;
  const extras = estimate.extras.map(row => row?.name);
  check(extras.every(name => line(name)) && lettering === (letters > 0), 'QUOTE');

  // 현재 가격표 대신 발송 당시 보관된 단가와 선택 옵션으로 검산한다.
  let calculated;
  try {
    calculated = math.quote([estimate], {flavor, size, count, letters, extras}, options);
  } catch {
    throw problem('QUOTE');
  }
  check(isDeepStrictEqual(calculated, estimate), 'QUOTE');
  return extras;
}

function sheet(view, x) {
  const fields = validate(x);
  check(view?.revision === x.revision, 'STALE');
  check(view?.planning?.bad !== true, 'STORE');
  check(Array.isArray(view.orders) && Array.isArray(view.cancelled) &&
    Array.isArray(view.accounts) && Array.isArray(view.changes), 'QUOTE');
  check(!view.cancelled.some(o => o?.id === x.id), 'CANCELLED');
  const order = view.orders.find(o => o?.id === x.id);
  check(order, 'NOT_FOUND');
  const {number, day, time, flavor, size, count, lettering} = order;
  check(positive(number) && positive(order.minutes) && publicSpec(order), 'QUOTE');

  const account = view.accounts.find(a => a?.number === number);
  const last = account?.last;
  check(last && account.stale === false && last.number === number &&
    last.seq === x.seq && last.voidAt === null && Array.isArray(account.quotes) &&
    isDeepStrictEqual(last, account.quotes.find(q => q?.voidAt === null)), 'QUOTE');
  check(shape(last.spec, specKeys) && specKeys.every(key => last.spec[key] === order[key]), 'QUOTE');

  const extras = checkedExtras(order, last.estimate, view.options);
  check(lettering ? fields.letter !== '' && [...fields.letter].length === last.estimate.letters
    : fields.letter === '');

  const total = last.estimate.totalWon;
  const {received, balance} = account;
  check(received === null || (Number.isSafeInteger(received) &&
    received >= 0 && received <= 1_000_000_000_000), 'QUOTE');
  check(balance === (received === null ? null : total - received), 'QUOTE');

  return {
    number, seq: last.seq, day, time, flavor, size, count, extras, lettering,
    fields, total, received, balance, diff: difference(view.changes, number)
  };
}

module.exports = {sheet};
