'use strict';

/* 요일마다 값이 다른 가게의 답장(2026-12-25). 가격표의 어느 줄이 어느 요일의 것인지는 solio-shop-days.cjs가 읽고, 받는 날의 값은 「오늘」의 받은 문의와 가게 업무가 쓰는 dayPrice(renderer/solio-day-price.mjs)가 고른다.
   여기서는 손님 글에서 고른 상품을 받는 날의 것으로 바꾸기만 한다. 그날의 값을 모르면(apart) 평소 값으로 견적을 쓰지 않고 사장님께 여쭌다 */
const { weekOf, daysFor, restDays } = require('./solio-shop-days.cjs');

const weeks = new WeakMap();
const weekFor = (canon, menu) => { if (!weeks.has(menu)) weeks.set(menu, weekOf(canon, menu)); return weeks.get(menu); };

/* read는 손님 글에서 읽은 것(solio-reply-read.cjs의 readAll)이고, 그 row, rows, as, ask를 그날의 것으로 바꾼다. said는 손님의 말 전부다. 받는 날을 읽지 못했으면 글에 적은 요일(「주말에」)로 본다. 그날은 쉬는 날이라 다른 날을 여쭐 것이면(shut) 어느 날인지 모르는 것으로 본다.
   돌려주는 것: moved 바꾼 상품의 이름  apart 그날의 값을 모르는 상품  odd 받는 날의 것이 아닌 이름을 손님이 그대로 적으신 상품
   other 어느 날인지 몰라 함께 알릴 다른 요일의 상품과 값  rest 다른 날을 권할 때 함께 알릴 것  hidden 얼마인지 모르는 요일이 있다  names 손님이 부르신 이름 */
function onDays(ctx, W, menu, read, said, shut) {
  const out = { moved: [], apart: [], odd: [], other: [], rest: [], hidden: false, names: [] }, week = weekFor(ctx.canon, menu);
  if (!week) return out;
  const off = restDays(ctx.today), date = shut ? '' : read.date || '', at = (row, name) => { const days = daysFor(week, row, said); return { days, got: W.dayPrice(days.length ? { days, off, base: { item: name, price: row ? String(row.price) : '', like: '', open: [] }, way: false } : null, date, shut ? '' : said) }; };
  // 평일과 주말로만 나눠 적은 상품은 받는 날을 알아야 하나로 정해진다
  if (!read.row && !read.rows.length && read.guess && !read.strange) {
    const { got } = at(null, read.guess), row = got && !got.apart && menu.find(x => x.item === got.item);
    if (row) { out.names.push(read.guess); Object.assign(read, { row, rows: [row], guess: '', alike: true }); }
  }
  const swapped = new Map(), swap = row => {
    if (!row || swapped.has(row)) return swapped.get(row) || row;
    // 되나 사람 수로 셈한 것(「커트 두 명」)은 한 개 값을 그날의 것으로 바꾸고 다시 곱한다
    const from = row.by ? menu.find(x => x.item === row.by) : row, { days, got } = from ? at(from, from.item) : { days: [], got: null };
    const tell = (list, but) => { for (const x of [from, ...days]) if (x.price && x.item !== but && !list.some(o => o.item === x.item)) list.push({ item: x.item, price: x.price }); };
    let next = row;
    if (got && !got.apart && got.price && (got.item !== from.item || Number(got.price) !== from.price)) {
      next = row.by ? { ...row, price: Number(got.price) * (row.price / from.price), by: got.item } : { item: got.item, price: Number(got.price) };
      out.moved.push(got.item); out.names.push(row.item, from.item);
    } else if (got?.apart && date) out.apart.push(from.item);
    else if (got?.open.length && !got.apart) out.odd.push(from.item);
    // 「주말 가족사진」이라고 요일까지 부르셨으면 다른 요일의 값은 묻지 않으신 것이다
    else if (!date && days.length && (shut || days.every(x => x.item !== from.item))) { tell(out.other, from.item); out.hidden ||= days.some(x => !x.price); }
    if (days.length) tell(out.rest, next === row ? from.item : got.item);
    swapped.set(row, next);
    return next;
  };
  read.as = new Map([...read.as || []].map(([row, as]) => [swap(row), as]));
  Object.assign(read, { row: swap(read.row), rows: read.rows.map(swap), ask: read.ask.map(swap) });
  return out;
}

module.exports = { onDays };
