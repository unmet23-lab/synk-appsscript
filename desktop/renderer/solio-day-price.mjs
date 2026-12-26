/* 요일마다 값이 다른 가게에서 받는 날의 값을 고른다(2026-12-25). 상품마다 어느 날에 어느 값인지(days)와 쉬는 날(off)은 본체(solio-shop-days.cjs)가 가격표에서 읽어 준다.
   「오늘」의 받은 문의와 「가게 업무」의 새 견적이 함께 쓴다 */
const str = v => (typeof v === 'string' ? v : ''), list = v => (Array.isArray(v) ? v : []);
const WEEK = '일월화수목금토', NAMED = { 주말: '60', 평일: '12345', 주중: '12345' }, DAY = 86400000;
const next = date => new Date(Date.parse(date) + DAY).toISOString().slice(0, 10);
/* 「연휴 지나고」와 「명절 선물」은 그날이 쉬는 날이라는 말이 아니다 */
const LATER = '(?!\\s*(?:이?\\s?(?:지나|지난|끝나|끝난)|이후|후에|뒤에|직[전후]|전(?![가-힣])|전에|전날|이브|말고|빼고|제외|때문|선물|답례|인사|맞이|기념|용(?![가-힣])|세트|케이크|쿠키|카드|트리|상차림))';
const REST = new RegExp(`(?:공휴일|연휴|명절|빨간\\s?날|(?<![공연])휴일)${LATER}`);
const FEAST = new RegExp(`(?:공휴일|연휴|명절|빨간\\s?날|(?<![공연])휴일|설날|(?<![가-힣])설에(?![가-힣])|신정|구정|한가위|쉬는\\s?날에|추석|크리스마스|성탄절|어린이날|삼일절|현충일|제헌절|광복절|개천절|한글날|부처님\\s?오신\\s?날|석가탄신일|노동절|근로자의\\s?날)${LATER}`);
/* 「지난 토요일에 전화드렸어요」와 「주말은 안 되고요」의 요일은 받는 날이 아니다 */
const PAST = /(?:지지난|지난|저번)\s*(?:주|번)?\s*(?:주말|[월화수목금토일](?:요일|욜))/g, NOT = /(?:주말|평일|주중|공?휴일|연휴|명절|[월화수목금토일](?:요일|욜))\s*(?:은|는|엔|에는|이|에)?\s*(?:말고|빼고|제외|안\s?[되돼]|힘들|어렵|어려)/g;

/* 그날의 값. 날을 읽지 못했으면 글에 적은 요일로 본다. 공휴일 값을 따로 적지 않았으면 그 요일의 값(「금,토」)이고, 없거나 평일 값이거나 가격표에 적지 않은 요일(rest)이면 일요일과 같게 본다. 글에는 쉬는 날이라고 적혔는데 달력에 없는 날(임시공휴일)이면 두 값을 견준다.
   그날의 값을 모르거나 글에 적힌 날들의 값이 서로 다르면 price가 비고, 평소 값 그대로면 null이다 */
function dayRow({ days, off }, date, text) {
  // 「평일 10만원, 금요일 12만원」의 금요일은 12만원이다
  const narrow = rows => rows.filter(r => !rows.some(o => o.on.length < r.on.length && [...o.on].every(d => r.on.includes(d))));
  const on = (d, all = days) => narrow(all.filter(r => str(r?.on).includes(d))), isOff = d => list(off).includes(d), now = text.replace(PAST, ' ').replace(NOT, ' ');
  // 「금토(공휴일 제외)」는 공휴일에 없는 줄이다. 그런 줄을 빼고 다시 골라, 적어 둔 값이 남지 않으면 얼마인지 모른다
  const free = pick => { const rows = pick(days), left = rows.some(r => r.on.includes('x')) ? pick(days.filter(r => !r?.rest && !str(r?.on).includes('x'))) : rows; return left.length || !rows.length ? left : [{ item: '', price: null }]; };
  const feast = (day = '0') => free(all => [on('h', all), on(day, all).filter(r => !r.rest && ![...'1234'].every(k => r.on.includes(k))), on('0', all)].find(rows => rows.length) || []);
  const of = (d, day = String(new Date(d).getUTCDay())) => (isOff(d) && (on('h').length || !'06'.includes(day)) ? feast(day) : isOff(next(d)) && on('e').length ? on('e') : isOff(d) ? free(all => on(day, all)) : on(day));
  const each = date ? [of(date), ...(!isOff(date) && REST.test(now) ? [feast(String(new Date(date).getUTCDay()))] : [])]
    : [...[...now.matchAll(/주말|평일|주중|([월화수목금토일])(?:요일|욜)/g)].flatMap(([w, one]) => [...(one ? String(WEEK.indexOf(one)) : NAMED[w])].map(d => on(d))), ...(FEAST.test(now) ? [feast()] : [])];
  const got = new Map(each.map(rows => { const row = rows.length > 1 ? { item: '', price: null } : rows[0] || null; return [row ? `${row.item} ${row.price}` : '', row]; }));
  return got.size > 1 ? { item: '', price: null } : [...got.values()][0] || null;
}
/* 받는 날(date)의 품목과 가격. week는 요일 값(days, off)과 평소 값(base)이다. 손님이 적지 않은 말(「주말」)을 짐작한 것이라 확인을 받고(open), 그날의 값을 모르면 가격만 비운다(apart).
   way면 품목은 손님이나 사장님이 적은 이름 그대로 두고 가격만 고른다. 사장님이 받는 날을 고쳤을 때는 글(text) 없이 날만 준다 */
export function dayPrice(week, date, text = '') {
  if (!week) return null;
  const { days, base, way } = week, row = dayRow(week, date, text);
  if (!row || (row.price && row.item === base.item && String(row.price) === base.price)) return { ...base, apart: false };
  // 손님이 「토요일 가족사진」이라고 적었는데 말한 날이 토요일이 아니면, 적은 대로 두고 확인만 받는다
  if (text && days.some(r => r.said)) return { ...base, open: ['item', 'price'], apart: false };
  return row.price ? { item: way ? base.item : row.item, price: String(row.price), like: row.item, open: ['item', 'price'], apart: false } : { item: base.item, price: '', like: '', open: [...base.open, 'price'], apart: true };
}
