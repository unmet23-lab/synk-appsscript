'use strict';
// 솔리오 장부가 매출 관리에서 읽어 오는 것(2026-12-25): 과세 유형, 받기로 한 돈, 달마다 나갈 돈, 한 번 나갈 돈. 한 해 세금의 통장 앞일(solio-year-cash.cjs)이 b.money로 받는다.
// 읽기만 한다. 파일이 없거나 열지 못하거나 모르는 꼴이면 그 칸은 비어 있고, 장부는 그대로 선다.
// 받을 돈은 매출 관리의 셈(revenue-domain.cjs의 summarize)을 그대로 쓴다. g는 남은 돈, sale은 처음 금액, on은 매출로 적으신 날이다. 겹쳐 적혔거나 돌려준 돈을 정하지 않은 건은 남은 돈이 얼마인지 몰라 따로 준다(doubt). 통장 앞일에는 세지 않고, 못 받은 세금계산서와 같은 일인지 견주는 데만 쓴다. 「오늘」에는 매출 관리가 그 건을 확인하시라는 줄을 세운다.
// lost: 매출 폴더에 읽지 못한 파일이 있어, 매출 관리가 그 파일부터 알려 드리고 받을 돈은 한 줄도 말하지 않는 동안이다(revenue-today.cjs의 unread)
const {summarize} = require('./revenue-domain.cjs');
const {readExpenses} = require('./revenue-ledger.cjs');

const UNSURE = new Set(['duplicate', 'refund', 'reopened']), FAR = 36500;
const whole = v => (/^\d{1,13}$/.test(String(v)) ? Number(v) : 0), DAY = /^20\d\d-\d\d-\d\d$/;

function moneyOf(db, today) {
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name)), from = (table, read, none) => { if (!tables.has(table)) return none; try { return read(); } catch { return none; } };
  const prefs = from('prefs', () => JSON.parse(db.prepare('SELECT body FROM prefs WHERE k=1').get()?.body || 'null'), null), kind = prefs?.taxKind;
  const [owed, doubt] = from('events', () => {
    // 화면이 받는 받을 돈(revenue-today.cjs의 owing)과 같은 금액, 같은 날이다. 돌려준 돈을 정하지 않은 건은 장부에 남은 돈 전부(left)로 본다
    const waiting = [], {issues} = summarize(db.prepare('SELECT body FROM events WHERE voided IS NULL').all().map(e => JSON.parse(e.body)), today.slice(0, 7), today, FAR, waiting), unsure = new Set(issues.filter(i => UNSURE.has(i.kind)).map(i => i.ref));
    const all = [...waiting, ...issues.filter(i => i.kind === 'reopened' && i.left && i.due).map(i => ({...i, amount: i.left}))].filter(i => i.currency === 'KRW').sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0)), of = sure => all.filter(i => unsure.has(i.ref) !== sure).map(i => ({name: i.ref, g: whole(i.amount), due: i.due, sale: whole(i.sale), on: i.on || ''}));
    return [of(true), of(false)];
  }, [[], []]);
  const fixed = from('monthly_cost', () => db.prepare("SELECT label, day, amount FROM monthly_cost WHERE through IS NULL AND purpose='사업' AND currency='KRW' ORDER BY day, label").all().map(r => ({name: r.label, day: r.day, g: whole(r.amount)})), []);
  // 고정비로도 적고 예정으로도 적으신 같은 돈은 통장 앞일이 이름까지 보고 한 번만 센다. 여기서 금액만 보고 거르면 이름이 다른 돈까지 사라진다
  const plans = from('planned_cost', () => db.prepare("SELECT id, date, amount FROM planned_cost WHERE currency='KRW' AND date>=? ORDER BY date, id").all(today).map(r => ({name: r.id, date: r.date, g: whole(r.amount)})), []).filter(p => DAY.test(p.date));
  return {kind: ['simple', 'normal'].includes(kind) ? kind : '', owed: owed.filter(v => v.g > 0), doubt: doubt.filter(v => v.g > 0), fixed: fixed.filter(v => v.g > 0), plans: plans.filter(v => v.g > 0), ...(prefs?.scan?.errors?.length ? {lost: true} : {})};
}
/* file: 매출 관리의 장부, base: 그 위로는 보지 않을 폴더 */
function readMoney(file, base, today) {
  try { return readExpenses(file, base, db => moneyOf(db, today)) || moneyOf.none; } catch { return moneyOf.none; }
}
moneyOf.none = Object.freeze({kind: '', owed: Object.freeze([]), doubt: Object.freeze([]), fixed: Object.freeze([]), plans: Object.freeze([])});

module.exports = {readMoney};
