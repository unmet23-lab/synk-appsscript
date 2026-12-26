'use strict';
// 솔리오 장부에 부탁하는 값의 꼴(2026-12-24, solio-tax-desktop.cjs에서 떼어 냈다). 장부의 동작과, 장부에 붙는 갈래(solio-tax-part.cjs)의 동작이 받는 칸을 같은 말로 적는다.
// 모르는 칸, 빠진 칸, 꼴이 다른 값은 동작을 부르기 전에 거절한다. 값을 자르거나 빈 값으로 바꿔 알아듣지 않는다. 고를 수 있는 값인지, 그 거래가 있는지는 동작이 본다.
// eg는 시험이 다리(preload.cjs)에 보내 보는 본보기이고, 꼴이 다른 값도 받으면 also에 적는다.
const {fail} = require('./solio-tax-book.cjs');
const {PICK} = require('./solio-tax-read.cjs');

const bad = message => fail('INVALID', message);
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const realDay = d => { const t = Date.parse(d + 'T00:00:00Z'); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };

const text = (max, min = 0) => ({ok: v => typeof v === 'string' && v.length >= min && v.length <= max, eg: '가나다라'.slice(0, max), max});
/* 적지 않아도 되는 칸 */
const may = take => ({...take, may: true});
const KEY = text(400, 1), INT = {ok: v => Number.isSafeInteger(v), eg: 1000}, BOOL = {ok: v => typeof v === 'boolean', eg: true}, SORT = {ok: v => typeof v === 'boolean' || v === 'care', eg: true, also: 'care'};
/* 0원부터 백억 원까지 */
const WON = {ok: v => Number.isSafeInteger(v) && v >= 0 && v <= 1e10, eg: 300000};
const DAY = {ok: v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && realDay(v), eg: '2026-12-24'}, SINCE = {ok: v => typeof v === 'string' && /^(?:19[7-9]\d|20\d\d)-\d\d-\d\d$/.test(v) && realDay(v), eg: '1998-03-02'}, MONTH = {ok: v => typeof v === 'string' && /^20\d\d-(?:0[1-9]|1[0-2])$/.test(v), eg: '2026-12'}, YEAR = {ok: v => v === '' || typeof v === 'string' && /^20\d\d$/.test(v), eg: '2026'};
/* 정해 둔 값 가운데 하나 */
const one = (...values) => ({ok: v => values.includes(v), eg: values[0]});
/* 창에 놓은 파일의 자리. 화면은 이 값을 모르고, 다리가 파일에서 얻어 넣는다 */
const PATHS = {ok: v => Array.isArray(v) && v.every(p => typeof p === 'string'), eg: ['가'], paths: true};
const AT = {ok: v => plain(v) && Object.entries(v).every(([k, n]) => PICK.includes(k) && Number.isSafeInteger(n) && n >= 0), eg: Object.fromEntries(PICK.map((k, i) => [k, i]))};
/* 같은 꼴의 값 여럿, 칸이 정해진 표 하나, 그 표 여럿 */
const list = (take, max = 200) => ({ok: v => Array.isArray(v) && v.length <= max && v.every(x => take.ok(x)), eg: [take.eg]});
const fits = (takes, v) => plain(v) && Object.keys(v).every(k => Object.hasOwn(takes, k)) && Object.entries(takes).every(([k, t]) => (v[k] === undefined ? !!t.may : t.ok(v[k])));
const table = takes => ({ok: v => fits(takes, v), eg: Object.fromEntries(Object.entries(takes).map(([k, t]) => [k, t.eg]))}), rows = (takes, max = 200) => list(table(takes), max);

/* 부탁 하나를 받는 칸의 표(all: 동작 → 칸 → 꼴)에 맞춰 본다. → [동작, 값들] */
function take(all, input) {
  const what = input?.do, {do: _, ...rest} = input || {};
  if (typeof what !== 'string' || !Object.hasOwn(all, what)) throw bad('잘못된 요청입니다.');
  const takes = all[what], got = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
  for (const [k, t] of Object.entries(takes)) {
    if (!Object.hasOwn(got, k) ? !t.may : !t.ok(got[k])) throw bad(t.max && typeof got[k] === 'string' && got[k].length > t.max ? `글이 너무 깁니다. ${t.max}자 안으로 줄여 주세요.` : '다시 눌러 주세요.');
  }
  if (Object.keys(got).some(k => !Object.hasOwn(takes, k))) throw bad('잘못된 요청입니다.');
  return [what, got];
}

module.exports = {bad, realDay, take, text, may, KEY, INT, BOOL, SORT, WON, DAY, SINCE, MONTH, YEAR, one, PATHS, AT, list, table, rows};
