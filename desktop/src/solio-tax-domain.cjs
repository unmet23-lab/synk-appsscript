'use strict';
// 솔리오 장부 계산의 겉문(2026-12-19 지음, 2026-12-22 다시 지음). 파일에서 읽은 줄로 거래를 세우고 부가세와 손익을 센다. 숫자는 모두 여기서 정하고 화면은 그대로 보인다.
// 자료 차례: days(기한과 과세 기간) · words(가게 이름과 카드사, 낱말) → papers(계산서와 지출) → sales(카드와 현금영수증 매출) → bank(통장 맞추기) → answers(여쭐 것과 답) → vat(세금과 손익). ledger가 이들을 묶음마다 이어 센다.
const {open, raise} = require('./solio-tax-ledger.cjs');
const {periodOf, periods, kindAt, nextOpen, monthShift, monthEnd, soon} = require('./solio-tax-days.cjs');
const {placeKey, OUT_CATS, ACCOUNT} = require('./solio-tax-words.cjs');
const {ASKS, ASIDE, asking, markOf, scopeOf, reachIn, fieldOf, byRule, canAid, inRound} = require('./solio-tax-answers.cjs');
const {CREDIT, live, within, vatOf, vatIn, termsOf, taxOf, corpNo, freeNo, formRows, net, months, tally, wage, wageRate, wageDue, lateFine} = require('./solio-tax-vat.cjs');

/* 거래 목록만 있으면 되는 자리(시험)를 위한 짧은 길. 그 목록을 세운 장부를 함께 기억해 여쭐 것을 묻는다 */
const books = new WeakMap();
const build = args => { const b = open(args); books.set(b.entries, b); return b.entries; };
const asksOf = (list, p, opts) => books.get(list).asks(p, () => opts);

module.exports = {open, raise, soon, build, asksOf, periodOf, periods, kindAt, nextOpen, monthShift, monthEnd, placeKey, OUT_CATS, ACCOUNT, ASKS, ASIDE, asking, markOf, scopeOf, reachIn, fieldOf, byRule, canAid, inRound, CREDIT, live, within, vatOf, vatIn, termsOf, taxOf, corpNo, freeNo, formRows, net, months, tally, wage, wageRate, wageDue, lateFine};
