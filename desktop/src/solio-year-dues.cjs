'use strict';
// 솔리오 장부의 한 해 세금(2026-12-24). 이 가게가 올해와 내년에 낼 것과, 낼 것이 없어도 신고할 것을 날짜 차례로 세운다. 파일도 시계도 건드리지 않고, 장부와 다른 갈래가 센 것을 받아 기한과 금액만 정한다.
// 금액(g)은 모두 예상이다. 고지서의 금액을 적으셨거나 통장에서 낸 것이 보일 때만 정해진 금액(sure)이라고 하고, 모르면 0이 아니라 null이다. 정하지 않으신 것은 세금이 더 나오는 쪽으로 세고 까닭(why)에 적는다.
//
// ── 셈에 들어가는 값과 조문 ── 2026-12-24에 국가법령정보센터의 원문에서 확인했다. 괄호는 법률 번호이고, 뒤의 것이 2027년 1월 1일에 시행되는 판이다. 두 판의 글이 같은 것은 나누어 적지 않는다.
// 기한이 쉬는 날이면 다음 날: 신고와 납부, 서류 제출은 국세기본법 제5조 제1항(제21987호, 제22143호), 지방세는 지방세기본법 제24조 제1항(제22017호), 4대보험료는 민법 제161조(제21454호). 셋 다 토요일과 공휴일이 들고, 노동절은 앞의 둘이 따로 적었다(보험료의 10일은 노동절과 겹치지 않는다)
// 부가가치세법(제21065호, 제22149호)과 시행령(제36133호)
//   법 제48조 제3항: 개인사업자의 예정고지. 4월 25일과 10월 25일까지. 앞 과세기간의 낼 세금(카드 매출 공제를 뺀 금액)의 50%이고 1천 원 미만은 버린다. 50만 원 미만이거나, 간이과세자였다가 그 기의 첫날 일반과세자가 되었으면 고지하지 않는다. 고지서는 그달 1일부터 10일 사이에 온다(시행령 제90조 제5항)
//   법 제49조 제2항 제2호: 확정신고에서는 낸 돈이 아니라 고지된 돈을 뺀다. 그래서 아직 내지 않은 예정고지도 확정신고의 금액에서 미리 뺀다
//   법 제66조 제1항: 간이과세자의 예정부과. 7월 25일까지, 앞 과세기간의 낼 세금의 50%. 앞 과세기간이 일반과세자에서 바뀐 뒤의 하반기이면 전액. 50만 원 미만이면 없다. 제3항과 제4항: 상반기에 세금계산서를 발급했으면 부과 대신 7월 25일까지 신고한다
//   법 제69조 제1항: 한 해 매출이 4,800만 원에 못 미치는 간이과세자는 예정부과도 확정분도 내지 않는다
//   법 제48조 제1항과 시행령 제90조 제4항: 법인은 4월과 10월에 예정신고를 한다. 앞 과세기간의 공급가액이 1억 5천만 원에 못 미치는 법인은 개인처럼 고지를 받는다
// 소득세법(제21221호, 제22151호)과 시행령(제36878호)
//   법 제65조 제1항과 제7항: 중간예납은 11월 30일까지, 앞 해의 중간예납과 5월에 낸 세금을 더한 금액(떼인 세금은 들지 않는다)의 절반이고 1천 원 미만은 버린다. 고지서는 11월 1일부터 15일 사이에 온다. 그해에 새로 시작한 사업자는 없다. 제86조 제4호: 50만 원 미만이면 걷지 않는다
//   법 제70조 제1항: 종합소득세는 다음 해 5월 31일까지. 제70조의2 제2항: 성실신고확인 대상은 6월 30일까지. 제76조 제3항: 중간예납세액과 떼인 세금을 뺀다. 이 두 세금의 금액은 종합소득세 갈래(solio-income.cjs)가 센다
//   법 제77조와 시행령 제140조: 중간예납과 종합소득세는 저마다 1천만 원을 넘으면 나눠 낼 수 있다. 기한까지 1천만 원(2천만 원을 넘으면 절반)을, 나머지는 두 달 안에 낸다
//   법 제78조 제1항: 면세사업자의 사업장 현황신고는 다음 해 2월 10일까지. 부가세 신고를 한 사업자는 하지 않아도 된다
//   법 제128조: 뗀 세금은 다음 달 10일까지. 승인받아 반기마다 내는 곳은 7월 10일과 다음 해 1월 10일까지(직원 20명 이하, 시행령 제186조). 신고서의 서식은 solio-year-hold.cjs에 적었다
//   법 제164조의3 제1항: 간이지급명세서. 프리랜서 보수는 준 달의 다음 달 말일까지. 직원 급여는 2026년에 준 것까지 반기마다 7월 31일과 다음 해 1월 31일, 2027년에 준 것부터 다음 달 말일까지. 제81조의11 제3항: 2027년에 준 급여는 반기의 기한까지만 내면 가산세가 없다
//   법 제164조 제1항과 제7항: 직원 급여의 지급명세서는 다음 해 3월 10일까지. 프리랜서 보수는 간이지급명세서를 냈으면 낸 것으로 본다
// 지방세법(제21308호. 2027년 1월 1일에 시행되는 판도 같은 번호다)
//   제95조 제1항: 개인지방소득세는 종합소득세 신고 기한까지. 11월의 중간예납에는 지방소득세가 없다(제3항의 뺄 것에 중간예납이 없다). 제103조의13: 뗀 소득세의 10%를 소득세와 같은 날까지. 제103조의23 제1항: 법인지방소득세는 사업연도가 끝난 달의 말일부터 넉 달
//   제95조 제4항과 시행령 제92조 제3항(제36878호): 개인지방소득세는 100만 원을 넘으면 나눠 낼 수 있다. 기한까지 100만 원(200만 원을 넘으면 절반)을, 나머지는 두 달 안에 낸다
// 법인세법(제21217호, 제22148호) 제60조 제1항: 사업연도가 끝난 달의 말일부터 석 달. 제63조: 중간예납은 여섯 달이 지난 날부터 두 달, 새로 세운 첫 사업연도는 없다
// 4대보험료는 다음 달 10일까지: 국민건강보험법 제78조 제1항(제21235호, 제21687호), 국민연금법 제89조 제1항(제22096호), 고용보험과 산재보험의 보험료징수법 제16조의7 제1항(제21532호, 제21472호)
// 직접 전자신고를 하면 빼 주는 돈(조세특례제한법 제104조의8)은 누가 어떻게 신고했는지 몰라 빼지 않는다. 그래서 예정고지가 고지서보다 몇천 원 클 수 있다
const {gap, shift, monthShift, monthEnd, nextOpen, periodOf, index, sum} = require('./solio-tax-days.cjs');
const {CREDIT} = require('./solio-tax-vat.cjs');
const {taxTold, ODD_TAX} = require('./solio-tax-words.cjs');
const {WHO, allOf, cutBy, standOf, faceOf} = require('./solio-year-hold.cjs');

/* 시행일마다의 값. 법이 바뀌면 줄을 하나 더한다. least: 이 금액에 못 미치면 고지하지 않는다. corp: 앞 과세기간의 매출이 이 금액에 못 미치는 법인은 신고 대신 고지를 받는다. */
const RULES = Object.freeze([{from: '2026-01-01', least: 500000, corp: 150000000}, {from: '2027-01-01', least: 500000, corp: 150000000}]);
const ruleAt = date => RULES.findLast(r => r.from <= date) || RULES[0];
/* 고지할 금액. 못 미치면 0이다 */
const notice = (base, share, date) => { const g = Math.floor(Math.max(0, base) * share / 1000) * 1000; return g >= ruleAt(date).least ? g : 0; };
/* 미리 낸 돈을 빼기 전의 부가세. v: 장부가 센 값(solio-tax-vat.cjs의 taxOf)과, 하반기이면 상반기에 이미 쓴 카드 매출 공제(used). f: 아직 채우는 기간(to까지)을 끝까지 늘려 볼 때의 곱. 카드 매출 공제는 한 해 한도(CREDIT)에서 상반기에 쓰고 남은 것을 넘지 않는다 */
const baseOf = (v, f = 1, to = '') => (v.exempt ? 0 : Math.max(0, Math.floor(Math.max(0, v.out - v.inn) * f - (f > 1 && !v.capped ? Math.min(v.credit * f, Math.max(v.credit, CREDIT(to).cap - (v.used || 0))) : v.credit))));
/* 아직 채우는 기간을 끝까지 늘려 볼 곱. 자료가 있는 날의 하루 평균이 남은 날에도 이어진다고 본다. 남은 날의 매출에도 부가세가 붙어서, 지금까지 쌓인 것만 말하면 낼 때 모자란다. 기간이 끝났으면 1이다.
   그 기간 가운데부터 자료를 넣으셨으면(first) 첫 자료의 날부터 센다. 한 달에 한 번 파는 가게의 첫 자료는 앞 한 달의 몫이라, 자료가 있는 날(on)들의 사이만큼 앞에서부터다. 자료가 통째로 빠진 달(gone)은 센 날에서 뺀다.
   실제로 자료가 걸친 날이 45일이 안 되면 큰 거래 하나에 크게 흔들려 어림하지 않는다(0) */
const EARLY = 45;
function growth(v, p, today, opened = '', gone = []) {
  if (today > p.to) return 1;
  const open = opened > p.from ? opened : p.from, late = v.first > open, from = late ? v.first : open, end = v.last && v.last < today ? v.last : today, wide = gap(open, end) + 1;
  const hole = sum(gone.filter(m => m >= from.slice(0, 7) && m < end.slice(0, 7)), m => Number(monthEnd(m).slice(8))), days = (!late ? wide : v.on > 1 ? Math.min(wide, gap(from, end) * v.on / (v.on - 1)) : 1) - hole;
  return Math.min(days, gap(from, end) + 1 - hole) < Math.min(EARLY, gap(open, p.to) + 1) ? 0 : 1 + gap(end, p.to) / days;
}

/* 세금은 10원 미만을 버리고 낸다. 장부가 말하는 부가세와 끝자리까지 같게 한다 */
const ten = n => Math.floor(n / 10) * 10;
const won = n => `${Math.round(n).toLocaleString('ko-KR')}원`, about = n => (n >= 10000 ? `${Math.round(n / 1e4).toLocaleString('ko-KR')}만 원쯤` : won(n)), monthOf = d => Number(d.slice(5, 7)), dayKo = d => `${monthOf(d)}월 ${Number(d.slice(8, 10))}일`;
const yearWord = (y, today) => ({'-1': '지난해', 0: '올해', 1: '내년'}[Number(y) - Number(today.slice(0, 4))] || `${y}년`), halfWord = key => (key.endsWith('H1') ? ' 상반기' : key.endsWith('H2') ? ' 하반기' : ''), spanWord = (key, today) => yearWord(key.slice(0, 4), today) + halfWord(key);
/* 빠진 자료를 말하는 글. list: 통째로 빈 달(['2026-07', …]). cut: 통째로 빈 달은 없지만 장부에 없는 거래가 있다. 무엇이 빠졌는지는 「오늘」의 신고 줄이 말한다. none: 낼 세금이 없다고 말한 뒤에 붙는다 */
const holesWord = (list, {cut = false, none = false} = {}) => { const m = list.map(monthOf), more = `${none ? '낼 세금이 생길' : '더 나올'} 수 있습니다.`, run = m.every((v, i) => !i || v === m[i - 1] + 1); return !m.length ? (cut ? ` 아직 장부에 없는 거래가 있어 ${more}` : '') : ` ${m.length === 1 ? `${m[0]}월` : m.length === 2 ? `${m[0]}월과 ${m[1]}월` : run ? `${m[0]}월부터 ${m.at(-1)}월까지` : `${m.length}달치`} 자료가 없어 ${more}`; };
/* 달이 든 반기와 그다음 달. 원천세를 반기마다 내거나 간이지급명세서를 반기마다 낼 때 쓴다 */
const halfOf = m => `${m.slice(0, 4)}H${m.slice(5) < '07' ? 1 : 2}`, halfNext = h => (h.endsWith('H1') ? `${h.slice(0, 4)}-07` : `${Number(h.slice(0, 4)) + 1}-01`);
/* 그달에 뗀 세금을 반기마다 내는가. half: 언제부터 어떻게 내시는지의 목록 [{from: '2026-01', on: true}, {from: '2026-07', on: false}]. 적힌 것이 없는 때는 달마다 낸다 */
const halved = (half, month) => (half || []).findLast(r => r.from <= month)?.on === true;

/* ── 통장에서 낸 것 찾기 ── */
/* 적힌 말이 무슨 세금인가. 앞의 것부터 본다. 「지방세 자동차세」는 지방소득세가 아니고, 「국세 근로소득세」는 사장님의 종합소득세가 아니라 뗀 세금이다. other: 이 목록에 없는 세금. state와 town: 「국세」, 「소득세」, 「지방세」라고만 적혀 무엇인지 모르는 것 */
const WORDS = [['vat', /부가/], ['hold', /원천|특별징수|근로소득|사업소득/], ['local', /지방소득/], ['other', /재산세|자동차세|주민세|면허세|취득세|종합부동산|종부세|양도|증여|상속|과태료|범칙금|벌금|부담금/], ['corp', /법인세/], ['income', /종소|종합소득|중간예납/], ['town', /지방세|위택스|이택스/], ['state', /국세|세무서|홈택스|소득세/]];
const wordOf = s => WORDS.find(([, re]) => re.test(s))?.[0] || '';
/* 그 말로 낼 수 있는 것. 부가세를 미리 내는 것(pre)은 장부가 가린다(solio-tax-bank.cjs의 taxPaid) */
const FITS = Object.freeze({vat: ['vat'], local: ['local', 'corplocal'], town: ['local', 'corplocal'], corp: ['corp', 'corpmid'], income: ['income', 'mid'], state: ['vat', 'income', 'mid', 'corp', 'corpmid']});
/* 이만큼(got) 나갔으면 다 낸 것인가. 정해진 금액(firm: 고지서나 신고서의 금액, 내셨다고 적으신 금액)은 다 차야 한다. 끝자리를 버린 1천 원까지는 봐준다. 예상한 금액이면 반이 넘었을 때 다 낸 것으로 본다. 장부에 빠진 자료가 있으면 예상이 실제보다 크다. */
const filled = (want, got, firm, share = .5) => got >= (firm ? Math.max(want - 1000, want / 2) : want * share);
/* 4대보험료도 반이다. 급여 갈래의 요율로 세면 두루누리 지원을 받는 가게의 고지가 계산한 금액의 55%쯤이고, 연금만 빠진 것은 47%, 건강보험만 빠진 것은 39%쯤이다. 연금이나 고용보험만 보이면 반을 넘어도 건강보험료가 남은 것이다 */
const NO_HEALTH = /연금|고용|산재|근로복지/, HEALTH = /건강|건보|사회보험|[4사]대|통합/;
/* 「분납」이라고 적힌 것이 하나뿐이면 나머지가 남은 것이라, 예상한 금액의 반이 넘어도 다 낸 것이 아니다. 첫 번째만 냈다고 적어 주신 것(firstOnly)도 둘째가 보일 때까지 그렇다 */
const SPLIT = /분납|분할/, partly = v => (v.type === 'ins' ? v.words.every(w => NO_HEALTH.test(w) && !HEALTH.test(w)) : v.firstOnly ? v.early === v.got : v.words.filter(w => SPLIT.test(w)).length === 1);
/* 두 번에 나눠 낼 수 있는 세금과, 그 전부가 넘어야 하는 금액. 종합소득세의 판도 이 금액과 날을 알려 드린다(solio-income-tax.cjs의 firstPart) */
const CAPS = {income: 10000000, local: 1000000};
/* 전부(all)를 나눠 낼 때 기한(day)까지 먼저 낼 만큼과, 나머지의 기한. 그 금액(CAPS)과 절반 가운데 큰 쪽을 먼저 내고, 나머지는 두 달 뒤까지 낸다 */
const firstOf = (type, all) => Math.max(CAPS[type], all - Math.floor(all / 2)), twoMonths = day => nextOpen(`${day.slice(0, 4)}-${day.slice(5) > '06-15' ? '08-31' : '07-31'}`);
/* 예상만 아는 세금에서 첫 번째로 나간 돈(early)이 나눠 낸 것으로 보이는가. 꼭 그 금액(소득세면 1천만 원)이거나, 예상이 그 두 배를 넘고 절반쯤 나갔을 때다. 다 낸 것으로 보면 두 달 뒤에 나갈 큰돈을 잊는다. 그 뒤에 또 나갔으면(second) 둘째까지 내신 것이다.
   early는 첫 번째로 볼 때(inFirst)에 나간 돈이다. 나눠 낼 수 있는지는 전부의 금액으로만 정해지고, 첫 번째를 며칠 늦게 내셨어도 나머지의 기한은 그대로다(소득세법 제77조) */
const firstly = v => v.early === v.got && v.want > CAPS[v.type] + 1000 && (v.got === CAPS[v.type] || v.want > CAPS[v.type] * 2 && v.got <= v.want * .6), second = v => v.early >= CAPS[v.type] && v.got > v.early;
const enough = v => !v.want || (v.firm ? filled(v.want, v.got, true) : second(v) || filled(v.want, v.got, false, partly(v) ? .9 : .5) && !firstly(v));
/* 먼저 낼 만큼(1천만 원, 두 배를 넘으면 절반)을 내셨는가. 그러면 나머지의 기한은 두 달 뒤(lastDay)다. 그보다 적게 내셨으면 「분납」이라고 적혔어도 처음 기한이 지난 것이다. 예상만 아는 세금은 그 금액이 정확하지 않아, 1천만 원만 넘거나 「분납」이라고 적혔으면 그렇게 본다. inFirst: 이 줄(s)이 첫 번째인가. 기한까지이고, 그때까지 먼저 낼 만큼이 차지 않았으면 기한 뒤 보름까지다. 예상만 알면 얼마가 절반인지 몰라, 더해도 예상의 6할까지면(firstly) 아직 첫 번째다 */
const isSplit = v => { const cap = CAPS[v.type]; return !!cap && v.early > 0 && (v.want > cap + 1000 && v.early >= (v.firm ? firstOf(v.type, v.want) - 1000 : cap) || !v.firm && v.words.some(w => SPLIT.test(w))); };
const lastDay = v => (isSplit(v) ? twoMonths(v.date) : v.date), inFirst = (v, s) => s.date <= v.date || s.date <= shift(v.date, 15) && (!isSplit(v) || !v.firm && v.early !== CAPS[v.type] && v.early + s.g <= v.want * .6);
/* 일부만 나간 세금의 나머지. 나눠 낼 때는 기한까지 절반 이상을 먼저 내므로, 예상만 아는 세금이면 나머지가 먼저 내신 금액을 넘지 않는다. 빠진 비용이 있어 예상이 크게 나온 가게에 없는 세금을 말하지 않는다 */
const restOf = v => (!v.firm && v.early >= CAPS[v.type] ? Math.min(v.want - v.got, v.early) : v.want - v.got);
/* 둘째를 기다리는 세금의 나머지. 기다리지 않으면 0이다. 다 낸 것으로 본 뒤에도 둘째가 보일 수 있다. 나머지가 남았는지 모르는 줄에서 「다 냈어요」라고 하신 것(all)은 통장에서 본 첫 번째만 적어 두었고, 예상이 실제보다 작았으면 첫 번째만으로 예상의 반이 넘는다. 그 금액은 먼저 내신 금액까지다 */
const waitOf = v => (!(v.want >= CAPS[v.type]) ? 0 : v.part || v.seen > 0 ? restOf(v) : v.bank && v.early === v.got && (v.all || !v.firm && v.early > CAPS[v.type]) ? v.early : 0);
/* 통장의 「국세」 한 줄과 견줄 금액. 일부가 이미 나갔으면 남은 금액이다. 기한이 지난 종합소득세의 예상(g)에는 늦은 신고의 가산세가 들고 감면이 빠져 두 배를 넘기도 한다. 5월에 내신 돈은 제때 내셨을 때의 금액과 견준다. 그 금액을 want에 미리 두고, 낼 금액을 모르는 해에는 fair에 둔다 */
const aim = v => (v.part ? v.g : v.seen ? restOf(v) : v.want || v.g || v.fair || 0);
/* 그 일의 금액 전부. 일부만 나간 것(part)이면 남은 금액에 나간 만큼을 더한다 */
const whole = v => (v.part ? v.want : v.g) || 0;
/* 지금까지 나간 돈의 말. 첫 번째를 냈다고 적어 주신 세금(first)은 통장에서 다 본 것이 아니다 */
const sawKo = v => `${dayKo(v.part.date)}${v.first || v.ids.length > 1 ? '까지' : '에'} ${won(v.part.g)}${v.first ? '을 내신 것으로 적혀 있습니다.' : '이 나간 것을 보았습니다.'}`;
/* 통장에서 나간 돈 한 줄을 그 일에 적는다. 첫 번째를 냈다고 적어 주신 돈도 이 길로 적고, 그때는 줄의 id가 없다. 여러 번에 나눠 내셨으면 더한다. 다 낸 것이 아니면 냈다고 하지 않고 나머지를 낼 돈으로 둔다. 냈다고 적으신 것은 그대로 두고 통장에서 나간 만큼(seen)만 적는다 */
function pay(v, s) {
  const at = v.first?.date > s.date ? v.first.date : s.date;
  Object.assign(v, {want: v.want ?? v.g, firm: v.firm ?? v.sure, got: (v.got || 0) + s.g, early: (v.early || 0) + (inFirst(v, s) ? s.g : 0), ran: at, words: [...(v.words || []), s.word], ids: [...(v.ids || []), ...(s.id ? [s.id] : [])]}); delete v.now; delete v.still;
  // 자료가 빠져 낼 금액을 모르는 것으로 둔 해(fair)에도, 그 금액으로 보면 나눠 내신 첫 번째인 돈이면 나머지를 챙긴다. 다 낸 것으로 보면 두 달 뒤에 나갈 큰돈을 잊는다
  const as = !v.want && v.fair && {...v, want: v.fair}; if (as && isSplit(as) && !enough(as)) v.want = v.fair;
  const g = v.known ?? v.got, day = dayKo(s.date);
  if (enough(v)) { Object.assign(v, {bank: true, done: true, sure: true, g, paid: {date: at, g}, why: `${day}에 통장에서 나간 것을 보았습니다.`}); delete v.part; delete v.late; delete v.seen; delete v.undated; if (second(v)) v.tail = {date: lastDay(v), g: v.got - v.early}; }
  else if (v.done) { v.seen = v.got; if (v.all && isSplit(v)) v.tail = {date: lastDay(v), g: restOf(v)}; }
  else { Object.assign(v, {part: {date: at, g}, g: restOf(v)}); v.why = `${sawKo(v)} ${v.noted ? '고지서에 적힌' : v.firm ? '신고하신' : '예상한'} ${won(v.want)}에 못 미쳐 나머지를 아직 낼 돈으로 둡니다.`; }
}
/* 나눠 내신 세금(isSplit)의 나머지를 두 달 뒤까지 낼 돈으로 둔다.
   첫 번째를 내신 날 「냈어요」라고 하신 분도 있다. 적으신 날(at)의 자료까지 든 통장(bank)에 먼저 낼 만큼만 나갔으면(only) 나머지는 아직 낼 돈이다. 나머지까지 내셨다고 하신 것(all)과, 예상이 컸던 것일 수도 있는 것은 하신 말씀대로 둔다.
   maybe: 예상이 컸던 것인지 나머지가 남은 것인지, 남았으면 얼마인지 모른다. 첫 번째만 냈다고 적어 주셨으면(firstOnly) 남은 것이다. 통장이 모자란다고 말할 때는 빼지 않는다. most: 나머지가 먼저 내신 금액까지로 줄었다(restOf) */
function later(v, today, bank) {
  const cap = CAPS[v.type], said = !!v.firstOnly || !!v.words?.some(w => SPLIT.test(w)), only = !!v.hand && v.done && !v.all && v.seen > 0 && !!bank && v.at <= bank.to && (v.firm || v.early === cap || said && partly(v)); if (!v.part && !only || !isSplit(v)) return;
  if (only) { Object.assign(v, {done: false, part: {date: v.ran, g: v.got}, g: restOf(v)}); delete v.hand; delete v.paid; delete v.seen; }
  Object.assign(v, {was: v.date, date: lastDay(v)}); const most = v.g < v.want - v.got, on = v.date >= today, by = `${dayKo(v.date)}까지 내시면 됩니다.`, whose = `${v.firm ? '신고하신' : '예상한'} ${won(v.want)}`, saw = only ? `냈다고 적으셨는데, 통장에서는 ${dayKo(v.part.date)}${v.ids.length > 1 ? '까지' : '에'} ${won(v.part.g)}만 나갔습니다.` : sawKo(v);
  if (!v.firm && !v.firstOnly && (most || !said && v.early !== cap)) v.maybe = true; if (on) delete v.late; else v.late = true;
  if (most) v.why = `${saw} 나눠 내신 것이면 나머지는 먼저 내신 금액을 넘지 않습니다.${on ? ` ${by}` : ''}`; else if (on) v.why = `${saw} ${whose}의 나머지는 ${by}`; else if (only) v.why = `${saw} ${whose}에 못 미쳐 나머지를 아직 낼 돈으로 둡니다.`;
}
/* 뗀 세금은 원 단위까지 안다. 소득세는 홈택스에서, 지방소득세는 위택스에서 따로 내니 저마다 찾고, 둘 다 보여야 냈다고 한다. 하나만 보이면 다른 하나가 낼 돈이다. 세무사 사무실에 맡기시면 두 세금이 「원천세」 한 줄로 나가기도 한다. 한꺼번에 낸 것, 직원과 프리랜서의 것을 따로 낸 것, 고쳐 신고하며 더 낸 것, 한 달치씩 낸 것을 맞춰 본다. 금액이 같은 몫이 둘이면 냈다고 적으신 것(told)부터다. 아직 안 낸 몫(open)을 낸 것으로 보지 않는다.
   이 세금이었다고 하신 줄(saw)은 다른 데에 쓰지 않는다.
   rests: 통장에서 보이지 않은 몫 [{done, date, g}]. 낸 날이나 기한에 나갈 돈이라 통장 앞일이 뺀다. 예전에 적으신 것은 낸 날을 모를 수 있다(빈 글) */
const KO = {crew: '직원', free: '프리랜서'}, whoOf = l => (l.some(p => !p.who) ? WHO : WHO.filter(w => l.some(p => p.who === w))).map(w => KO[w]).join('과 '), NATION = /국세|세무서|홈택스/, TOWN = /지방|위택스|이택스|특별징수/;
const HOLDS = [['a', s => ['hold', 'state'].includes(wordOf(s)) && !TOWN.test(s)], ['b', s => ['hold', 'local', 'town'].includes(wordOf(s)) && !NATION.test(s)], ['ab', s => wordOf(s) === 'hold' && !TOWN.test(s) && !NATION.test(s)]];
function holdIn(v, left, fits) {
  const kept = left.filter(s => v.saw.includes(s.id)); for (const s of kept) left.splice(left.indexOf(s), 1); if (kept.length) v.ids = kept.map(s => s.id);
  const told = v.bits.filter(p => p.done), open = v.bits.filter(p => !p.done), mine = [], ours = [], owe = (l, k) => sum(l, p => (p.seen?.[k] ? 0 : p[k])), rest = l => owe(l, 'a') + owe(l, 'b'), sets = l => [l, ...WHO.map(w => l.filter(p => p.who === w))], last = l => l.map(s => s.date).sort().at(-1);
  for (const [ks, says] of HOLDS) for (const set of [v.bits, ...sets(told), ...[...index(told, p => p.date).values()].flatMap(sets), ...told.map(p => [p]), ...sets(v.bits), ...sets(open), ...open.map(p => [p])]) {
    const g = sum(set, p => sum([...ks], k => p[k])), s = g && !set.some(p => [...ks].some(k => p.seen?.[k])) && left.find(s => s.g === g && says(s.word) && fits(v, s)); if (!s) continue;
    left.splice(left.indexOf(s), 1); mine.push(s); if (set.some(p => !p.done)) ours.push(s); for (const p of set) for (const k of ks) p.seen = {...p.seen, [k]: true};
  }
  v.rests = [...[...index(told.filter(p => rest([p])), p => p.date)].map(([date, l]) => ({done: true, date, g: rest(l)})), ...(rest(open) ? [{done: false, date: v.date, g: rest(open)}] : [])];
  if (!mine.length) return;
  v.ids = [...kept, ...mine].map(s => s.id);
  if (v.done ? !rest(told) : open.length && !rest(open)) { const date = last(mine), g = allOf(v.by); Object.assign(v, {bank: true, done: true, sure: true, g, paid: {date, g}, why: `${dayKo(date)}에 통장에서 나간 것을 보았습니다.`}); delete v.late; }
  else if (!v.done && ours.length) {
    const a = owe(open, 'a'), b = owe(open, 'b'), date = last(ours), g = sum(open, p => p.a + p.b) - a - b, some = open.filter(p => rest([p]));
    Object.assign(v, {part: {date, g}, g: a + b, why: `${dayKo(date)}에 ${won(g)}이 나간 것을 보았습니다. ${whoOf(some)}에게 주실 때 떼어 둔 ${a && b ? '나머지입니다' : `${a ? '' : '지방'}소득세가 남았습니다`}.`}); v.hold.owe = [a, b];
  }
}
/* 다른 때의 세금이라고 적힌 줄인가. 고쳐서 신고한 것이거나, 기한(나눠 내신 것이면 나머지의 기한) 전인데 밀린 세금이라고 적혔거나, 그 세금의 해보다 앞선 해가 적혔거나, 적힌 기가 다르다. 여덟 해보다 오래된 것은 해가 아니라 전자납부번호 같은 다른 숫자다. 해와 기는 장부가 미리 낸 부가세를 가릴 때(solio-tax-bank.cjs의 taxPaid)와 같은 taxTold로 읽는다.
   1월에 보낸 급여와 보수는 지난해 12월에 일한 몫일 수 있다. 그 세금에는 귀속연월인 앞 해가 적힌다 */
function astray(v, {word, date}) {
  const y = /\d{4}/.exec(v.key)?.[0], back = v.type === 'hold' && /(?:-01|H1)$/.test(v.key), since = back ? String(y - 1) : y, on = date.slice(0, 4), term = v.type === 'vat' && /H([12])$/.exec(v.span)?.[1], {years, half} = taxTold(word);
  return ODD_TAX.test(word) && (date <= lastDay(v) || /수정|경정|추가/.test(word)) || years.some(x => x < since && x > y - 8) || !back && y === on && /전년|작년|지난\s*해|전기|직전/.test(word) || !!term && !!half && term !== half;
}
/* 낸 날이 그 일의 때인가. 늦게 내면 가산세가 붙어 금액이 달라지므로, 금액으로 맞추는 것은 기한 뒤 보름까지만 본다. 6월 16일부터는 자동차세도 낸다. not: 이 세금이 아니라고 하신 줄 */
const inTime = (v, s, not, late = 15) => s.date >= v.open && s.date <= shift(v.date, late) && !(not[v.key] || []).includes(s.id) && !astray(v, s);
/* 뗀 세금으로 보이는데 금액이 다른 줄. 늦게 내셔서 가산세가 붙었거나, 세무사님의 계산이 조금 다르거나, 통장에서 낸 것을 보고 끝낸 달에 급여를 더 적으신 것일 수 있다. 소득세와 그 10%인 지방소득세가 이레 안에 나란히 나갔거나 「원천세」라고 적혔을 때만 여쭙고, 적으실 때까지 낸 것으로 보지 않는다. 나란히 나가기만 한 것은 종합소득세일 수 있어 낼 금액의 두 배까지만 여쭙는다.
   두 세금 가운데 하나만 남았으면 나란히 나간 것이 없다. 남은 금액의 절반에서 두 배 사이인 줄로 여쭙는다. 「지방세」라고만 적힌 줄은 자동차세일 수 있어 빼고, 지방소득세나 특별징수라고 적힌 줄만 본다
   다 내셨다고 적으신 날(since)까지 나간 줄과, 적으셨는데 통장에 보이지 않는 돈(gone)과 1할 안에서 같은 줄은 이미 적으신 그 돈이다. 가산세가 붙어 금액이 조금 다를 수 있다. 그 뒤에 늘어난 세금을 낸 것으로 여쭙지 않는다
   나간 돈이 낼 금액에 1천 원보다 크게 못 미치면, 이 세금이 맞아도 다 낸 것이 아니다. 지방소득세가 나란히 나간 것이 없을 때도 그렇다. 그만큼(rest)은 남고, 적으실 때는 나간 만큼(by)만 적는다 */
function askHold(v, left, not) {
  const {owe} = v.hold, [a, b] = owe, near = (l, g) => l.sort((x, y) => Math.abs(x.g - g) - Math.abs(y.g - g))[0], like = (s, g) => s.g >= g * .5 && s.g <= g * 2, [mine, town] = HOLDS.slice(0, 2).map(([k, says]) => { const gone = sum(v.bits.filter(p => p.done && !p.seen?.[k]), p => p[k]); return left.filter(s => says(s.word) && inTime(v, s, not) && s.date > v.since && !(gone && Math.abs(s.g - gone) <= Math.max(1000, gone * .1))); }), pair = s => town.find(t => Math.abs(t.g - s.g / 10) <= Math.max(200, s.g * .005) && Math.abs(gap(s.date, t.date)) <= 7);
  const s = a && near(mine.filter(s => wordOf(s.word) === 'hold' || (pair(s) ? s.g <= a * 2 : !b && like(s, a))), a), t = s ? pair(s) : !a && b && near(town.filter(t => wordOf(t.word) !== 'town' && like(t, b)), b); if (!s && !t) return;
  const two = s && t && s.date !== t.date, date = s && t ? (t.date > s.date ? t.date : s.date) : (s || t).date, got = [s ? s.g : 0, t ? t.g : 0], g = got[0] + got[1], miss = owe.map((n, i) => Math.max(0, n - got[i])), lack = miss[0] > 1000 ? miss : miss[1] > 1000 ? [0, miss[1]] : [0, 0], rest = lack[0] + lack[1];
  Object.assign(v, {ask: {date, g, ids: [s, t].filter(Boolean).map(r => r.id), ...(rest ? {rest, by: cutBy(v.by, v.bits.filter(p => !p.done).map(p => ({...p, a: p.seen?.a ? 0 : p.a, b: p.seen?.b ? 0 : p.b})), lack)} : {})}, why: `${dayKo(date)}${two ? '까지' : '에'} 나간 ${won(g)}이 이 세금이었으면 적어 주세요. 장부로 센 ${won(v.g)}과 달라 저절로 적지 않았습니다.${rest ? ` 적으시면 ${lack[0] ? '나머지' : '지방소득세'} ${won(rest)}은 낼 돈으로 남습니다.` : ''}`});
}
/* 직원에게서 뗀 세금으로 보이는 줄인가. 다음 달 10일까지 내는 돈이라 비슷한 금액이 앞달이나 다음 달의 첫머리에도 나간다. 솔리오에 적지 않으신 직원의 것을 사장님의 세금으로 보지 않는다. 늘 10일 전에 내시는 분의 1월과 7월 부가세는 달이 이어지지 않고, 4월과 10월의 예정고지(prepaid)는 이미 무엇인지 안다. MONTHLY: 달마다 내는 돈으로 볼 가장 큰 금액 [소득세, 그 1할인 지방소득세]. 지방소득세는 달에 따라 특별징수라고도 적힌다. 종합소득세나 부가세라고 적힌 줄은 직원의 것이 아니다. rows: 솔리오에 적으신 직원의 것까지 맞추고 남은 줄 */
const MONTHLY = [3000000, 300000], LIKE_STAFF = ['hold', 'state', 'local', 'town'], tenth = d => d <= nextOpen(d.slice(0, 7) + '-10');
const staffed = (s, rows) => { const town = TOWN.test(s.word); return ['state', 'local', 'town'].includes(wordOf(s.word)) && s.g <= MONTHLY[town ? 1 : 0] && tenth(s.date) && rows.some(o => LIKE_STAFF.includes(wordOf(o.word)) && TOWN.test(o.word) === town && !o.ask && o.date.slice(0, 7) !== s.date.slice(0, 7) && Math.abs(gap(o.date, s.date)) <= 45 && tenth(o.date) && o.g >= s.g * .5 && o.g <= s.g * 2); };
/* 통장에서 세금을 낸 줄(left, 날짜순. 부가세를 미리 낸 줄은 vatPre가 맞춘다)을 낼 것(list)에 맞추고, 맞춘 줄은 left에서 뺀다. 무슨 세금인지 적혔으면 그 말로, 「국세」뿐이면 때와 금액으로 맞춘다 */
function settle(list, left, not = {}) {
  const fits = (v, s, late) => inTime(v, s, not, late);
  for (const v of list) if (v.type === 'hold' && !v.bank) holdIn(v, left, fits);
  // 4대보험료는 보험마다 따로 빠지기도 해 그달의 것을 모두 더한다. 건강보험만 빠진 것보다도 적으면 이 가게의 것인지 몰라 맞추지 않는다
  for (const v of list) if (v.type === 'ins' && !v.bank) { const mine = left.filter(s => s.ins && fits(v, s)); if (mine.length && sum(mine, s => s.g) >= (v.g || 0) * .35) for (const s of mine) { left.splice(left.indexOf(s), 1); pay(v, s); } }
  const rows = left.filter(x => !x.ins), same = (a, b) => Math.abs(a - b) <= 1000, bare = s => ['state', 'town'].includes(wordOf(s.word)), may = (v, s) => (FITS[wordOf(s.word)] || []).includes(v.type), off = (v, s) => Math.abs(Math.log(s.g / aim(v)));
  // 나눠 낸 둘째인가. 두 달 뒤가 기한이라 다른 세금처럼 거기서 마흔 날 뒤까지 찾는데, 그 사이에 부가세와 재산세, 직원에게서 뗀 세금도 나간다. 세목이 적혀 있거나(지방소득세는 나머지의 반이 넘거나, 직원의 것으로 보기에 크거나, 직원의 것을 내는 10일이 지났을 때) 금액이 나머지와 같으면 2이고, 둘 다이면 3이다. 예상만 아는 세금에서는 첫 번째와 같아도 그렇게 본다(절반씩 내셨다). 1: 예상만 아는 나머지에 가까운 「국세」다. 나머지는 첫 번째를 넘지 않는다. 반씩 보내시면 끝자리가 조금 다를 수 있어 백에 하나까지는 봐준다. 0: 아니다. 첫 번째만 냈다고 적으신 날(firstOnly)까지 나간 줄은 그 첫 번째일 수 있다. 첫 번째가 통장에 다 보였으면 틀림없는 것(2)만, 아직이면(first) 금액이 나머지와 같고 첫 번째와는 다른 것만 둘째로 본다. 적으신 그날 나머지까지 보내신 분께 또 내시라고 하지 않는다
  const again = (v, s) => {
    const word = wordOf(s.word), rest = waitOf(v), soft = !(v.firm && !v.bank), exact = same(s.g, rest) || soft && same(s.g, v.early); if (!rest || !may(v, s)) return 0;
    const n = !bare(s) ? (word === 'income' || s.g >= rest * .5 || s.g > MONTHLY[1] || !tenth(s.date) ? 2 + exact : 0) : exact ? 2 : word === 'state' && soft && (!v.bank || v.all) && s.g <= v.early * 1.01 && s.g >= rest * .5 ? 1 : 0;
    return s.date <= v.firstOnly && !(v.first ? same(s.g, rest) && !same(s.g, v.early) : n > 1) ? 0 : n;
  };
  // 그 세금에 이 줄(s)보다 더 맞는 줄(o)인가. 둘째로 더 확실하거나, 이 줄은 「국세」뿐인데 그 줄은 세목이 적혀 있고 금액도 더 가까워 그것 하나로 다 찬다. 며칠 사이에 부가세와 종합소득세의 나머지를 함께 내시기도 해, 뒤에 그런 줄이 있으면 거기에 맡긴다
  const better = (v, o, s) => { const a = again(v, s); return (a ? again(v, o) > a : bare(s) && !bare(o) && may(v, o) && off(v, o) < off(v, s) && filled(aim(v), o.g, v.firm ?? v.sure)) && fits(v, o, a ? 100 : 40) && !staffed(o, rows); };
  for (const [n, s] of rows.entries()) {
    // 「지방세」에는 재산세와 자동차세도 있고 「국세」는 무엇인지 모른다. 예상한 금액을 알고 그 반에서 두 배 사이일 때만 맞춘다. 부가세라고 적힌 것은 나눠 내신 것까지 더한다. 50만 원에 못 미치는 중간예납은 걷지 않으므로, 그렇게 적혀 있을 때만 맞춘다. 낸 금액을 아는 것(known)은 그 금액이 찰 때까지 더한다.
    // 미리 낸 부가세였는지 장부가 아직 여쭙는 「국세」(ask)는 고르실 때까지 다른 세금으로도 보지 않는다. 4월의 예정고지를 5월 초에 늦게 내신 것이면, 내지 않은 종합소득세를 냈다고 하게 된다. 나눠 낸 둘째와 금액이 같은 것은 여쭙는 동안에도 둘째다
    const word = wordOf(s.word), loose = bare(s), near = v => Math.abs(gap(v.date, s.date)); if (staffed(s, rows)) continue;
    // 여럿에 맞으면 둘째가 틀림없는 것, 「국세」는 금액이 가까운 것, 날이 가까운 것의 차례다. 7월에는 부가세와 나머지가 며칠 사이로 나간다
    const rank = v => (again(v, s) > 1 ? 9 : loose ? -off(v, s) : 0);
    // 「국세」의 첫 번째로 볼 가장 적은 금액. 나눠 낼 수 있는 큰 세금이면 실제의 절반이 나가, 예상이 조금 크면 예상의 반에 못 미친다. 꼭 1천만 원(지방소득세는 1백만 원)이면 언제나 첫 번째다
    const least = v => { const g = aim(v), cap = CAPS[v.type]; return g > cap && s.g === cap ? cap : g > cap * 2 ? Math.max(cap, g * .35) : g * .5; };
    const best = list.filter(v => {
      if (!may(v, s)) return false; const a = again(v, s);
      // 다 낸 것에는 부가세라고 적힌 줄만 더한다. 먼저 낼 만큼이 찼거나 첫 번째를 낼 때가 지났으면 둘째만 맞춘다
      if (!a && (v.bank && word !== 'vat' && !(v.got < v.known) || waitOf(v) && (isSplit(v) || s.date > shift(v.date, 15))) || rows.slice(n + 1).some(o => better(v, o, s))) return false;
      if (!fits(v, s, a ? 100 : loose ? 15 : SPLIT.test(s.word) ? 70 : 40) || loose && s.ask && !v.known && a < 2) return false;
      if (loose && !a && !(aim(v) > 0 && s.g >= least(v) && s.g <= (v.g || aim(v)) * 2)) return false;
      // 10일까지 나간 지방소득세가 달마다 낼 만한 금액이고 낼 금액의 5분의 1에 못 미치면, 다른 달의 것이 보이지 않아도 직원에게서 뗀 것이다. 낼 금액을 모르는 법인의 것도 그렇게 본다
      if (!a && word === 'local' && tenth(s.date) && s.g <= MONTHLY[1] && !(s.g >= aim(v) * .2 && aim(v))) return false;
      return v.type !== 'mid' || v.known || s.g >= ruleAt(v.date).least || /중간예납/.test(s.word);
    }).sort((a, b) => rank(b) - rank(a) || near(a) - near(b))[0];
    if (best) { left.splice(left.indexOf(s), 1); pay(best, s); }
  }
}

/* ── 낼 것 세우기 ── */
/* 올해와 내년에 낼 것을 날짜 차례로 준다.
   x: {today, kinds, corp, born, billed, half, vat, miss, cut, pays, wage, income, note, paid, filed, seen, bank, payer}
     born: 문을 연 달(2026-03)이나 해(2025: 그 해나 그 전), 모르면 빈 글. billed(해): 그해 상반기에 세금계산서를 발급했는가. half: 뗀 세금을 언제부터 반기마다 내는가(halved)
     vat(기간): 장부가 센 부가세(solio-tax-vat.cjs의 taxOf)와 상반기에 쓴 카드 매출 공제(used), 그 기간에 자료가 온 첫날(first: 앞 달의 자료도 있으면 기간의 첫날)과 마지막 날(last), 자료가 있는 날의 수(on). 그 기간의 거래가 없으면 null. miss(기간): 자료가 없는 달들. cut(기간): 다 지난 기간인데 달이 다 가기 전에 받은 자료뿐이거나 카드 매출만 빠진 달이 있어, 장부에 없는 거래가 있는가
     pays: 프리랜서에게서 뗀 세금을 보낸 달마다. solio-year-hold.cjs의 part다
     wage: 직원의 것. {held: 뗀 세금을 보낸 달마다(part), ins: [{month, g, done}] 일한 달마다의 4대보험료(done: 냈다고 적으신 날이고, 날을 모르면 참, 아직이면 거짓이다), papers: [{from, to, daily, done, before}] 지급명세서(before: 솔리오에 직원을 적으시기 전에 기한이 지났다. work가 참이면 근로복지공단에 내는 근로내용 확인신고서이고 기한은 due다), lost: 그 갈래가 멈춰 값이 없다}
     income: 종합소득세 갈래가 센 것이고, 그 갈래가 서지 않았으면 null이다. may(해): 그해에 번 돈으로 다음 해 5월에 낼 것 {date, g, back, local, timely, told, guess, less, ahead, rough, ask, lost}, mid(해): 그해 11월의 중간예납 {g, sure, holes, paid, guess}. 둘 다 모르면 null이다. lines: [{date, g, v}] 11월에 낸 「국세」가 중간예납이었는지 여쭌 줄과 고르신 답(pre, other, 아직이면 빈 글)
       may의 g와 local은 이미 낸 것과 떼인 것을 뺀 소득세와 지방소득세이고, 이 가게의 일이었는지 모르는 해에는 null이다. timely: 기한이 지난 뒤에만 오고, 제때 신고하고 내셨을 때의 금액 {g, local}이다. back: 미리 낸 세금이 더 많다. told: 신고했다고 적으신 날(guess: 금액은 예상이다). less: 거기서 뺀 중간예납(ahead: 아직 내지 않은 것이다. rough: 냈다고만 하셔서 금액은 예상이다). ask: 여쭙는 줄이 있어 빼지 않았다. lost: 냈을 것이 보이지 않아 빼지 않았다. holes: 앞 해의 자료가 빠져 있다. mid의 g는 낼 금액이고 모르면 null, paid는 낸 금액이고 아직이면 null이다(guess: 냈다고만 하셔서 예상한 금액이다)
     note: {열쇠: {g, none, not}} 고지서의 금액, 「고지서가 안 왔어요」, 이 세금이 아니라고 하신 줄. paid: {열쇠: {date, g, guess, at, all, first, had, by, past}} 손으로 적은 「냈어요」. guess: 금액을 적지 않으셔서 그때의 예상을 적어 둔 것이다. at: 누르신 날(date와 같으면 없다). all: 일부가 나간 것을 보시고 「다 냈어요」라고 하셨다. first: 두 번에 나눠 낼 세금의 첫 번째만 내셨다. 금액은 적지 않고, 신고하신 금액에서 먼저 낼 만큼을 센다. had: 첫 번째만 냈다고 적으신 뒤에 「다 냈어요」라고 하신 것이고, 그때의 {date, at}이다. by와 past: 뗀 세금의 것(solio-year-hold.cjs의 mark)
     filed: 장부가 적어 둔 신고(prefs). seen: [{id, date, g, word, prepaid, ask, ins}] 통장에서 세금이나 보험료가 나간 줄(prepaid: 장부가 미리 낸 부가세로 보았다. ask: 그랬는지 아직 여쭙고 있다). bank: 통장 자료의 첫날과 마지막 날 {from, to}, 없으면 null. payer: 그 통장에서 세금을 낸 적이 있는가
   한 항목: {key, type, date, name, g, sure, done, why, act, open, now, still, paid, undated, bank, part, first, two, seen, ids, ask, late, hand, noted, none, filed, lock, staff, span, hold, by, marked, rests}
     act: pay 내기만, file 신고만, both 신고하고 내기. open: 할 수 있는 첫날. now: 아직 채우는 기간이면 지금까지 들어온 자료로 센 금액(「오늘」의 부가세 줄과 같은 금액이다). g는 그 기간의 끝까지 늘려 본 금액이고, 아직 어림할 수 없으면(null) now도 없다. still: now에서 빠지지 않은, 아직 내지 않은 고지서의 몫
     paid: 낸 날과 금액. undated: 금액만 적어 주셔서 낸 날은 모른다(paid의 날은 오늘이나 기한이다). bank: 통장에서 보였다(ids: 그 줄들). part: 통장에서 일부만 보였다 {date, g}. 이때 g는 남은 금액이다. 나눠 내신 것이면 date가 두 달 뒤이고 첫 기한은 was다. 나머지가 남았는지, 얼마인지 모르면 maybe가 선다(later). first: 냈다고 적어 주신 첫 번째 가운데 통장에 보이지 않은 만큼 {date, g}. two: 나눠 내셨는지 여쭐 세금의 먼저 낼 만큼과 나머지 {date: 나머지의 기한, first, rest}(halve). seen: 냈다고 적으신 것 가운데 통장에서 나간 만큼. ask: 이 세금이었는지 여쭙고 있는 통장 줄 {date, g, ids}. 뗀 세금은 그 돈으로 다 차지 않으면 남는 금액(rest)과 적을 것(by)도 준다(중간예납은 종합소득세 갈래가 여쭙는다). 고르실 때까지 낸 것으로 보지 않는다. late: 기한이 지났는데 다 낸 것이 보이지 않는다. noted: 고지서의 금액을 적으셨다. none: 고지서가 오지 않았다고 하셨다. filed: 신고했다고 적으셨다. hand: 냈다고 여기서 적으셨다. 뗀 세금은 나머지가 남아 아직 끝나지 않은 달에도 서고, 그달에도 지우실 수 있다
     lock: 통장에서 찾은 줄을 여기서 떼어 낼 수 없다. 장부가 확정신고에서 빼는 줄이거나 다른 갈래의 일이다. staff: 급여 갈래의 일이라 그쪽의 줄에서 적으신다. span: 장부가 아는 과세기간의 열쇠
     뗀 세금에만 있는 것. hold: 아직 끝나지 않은 것의 화면 값(solio-year-hold.cjs의 faceOf). by: 지금의 금액. marked: 한 번이라도 냈다고 적으셨다. rests: 통장에서 보이지 않은 몫(holdIn) */
/* 날짜가 같을 때 서는 차례 */
const ORDER = ['corpvat', 'pre', 'vat', 'shop', 'mid', 'income', 'local', 'corp', 'corplocal', 'corpmid', 'hold', 'ins', 'paper', 'work', 'sheet'];
/* 첫 번째만 냈다고 적으신 세금이 있으면, 그 말씀 없이 통장만 보고 먼저 한 번 센다. 통장에서 첫 번째로 본 만큼(early)은 적으신 것에서 던다. 그러지 않으면 뒤에 온 통장의 첫 번째를 둘째로 보아 다 내셨다고 하게 된다 */
function reckonOf(x) {
  const paid = x.paid || {}, told = Object.keys(paid).filter(k => paid[k].first || paid[k].had);
  return told.length ? reckon(x, reckon({...x, paid: Object.fromEntries(Object.entries(paid).filter(([k]) => !told.includes(k)))}).early) : reckon(x);
}
/* 낼 것들(dues)과, 뗀 세금으로 나간 통장 줄들(held). 해가 바뀌면 지난해에 낸 원천세는 낼 것에서 내려가지만, 달마다 나가는 돈을 찾으려면 그 줄이 무엇이었는지는 계속 알아야 한다. early: 통장에서 첫 번째로 본 돈 */
function reckon(x, early = new Map()) {
  const {today, corp = false, born = '', billed = () => false, cut = () => false, note = {}, paid = {}, filed = {}, seen = [], bank = null, payer = false} = x, y = Number(today.slice(0, 4)), out = [], not = Object.fromEntries(Object.entries(note).map(([k, v]) => [k, v.not || []])), month1 = born.length === 7 ? born : '', left = seen.filter(s => !s.prepaid).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const job = {...x, y, billed, cut, note, paid, filed, seen, left, not, born, opened: month1 && month1 + '-01',
    /* 그날까지 문을 열지 않았는가, 그해에 문을 열었는가. 모르면 아니라고 본다 */
    unborn: day => !!month1 && month1 + '-01' > day, fresh: yy => month1.startsWith(String(yy)),
    /* 낼 것 하나를 세운다. 「고지서가 안 왔어요」라고 하신 것은 달력에만 남기고 null을 준다. 어느 세금에서도 빼지 않는다. 통장에서 나간 것이 있으면(gone) 고지서가 온 것이다. 신고는 고지서를 받는 일이 아니라, 고지서에 적은 것을 보지 않는다. 법인의 예정고지는 매출 자료가 더 오면 예정신고로 바뀐다. 그래도 냈다고 적으신 것은 그대로 끝난 것이다. 고지서를 받아 내셨으면 세무서가 고지받는 법인으로 본 것이라 예정신고를 하지 않는다(부가가치세법 제48조 제1항과 제3항).
       뗀 세금은 적으신 뒤에 금액이 달라질 수 있어, 냈는지를 여기서 보지 않는다(payDues) */
    add(type, key, day, name, more = {}, gone = false) {
      const n = (more.act || 'pay') === 'pay' ? note[key] || {} : {}, mark = type === 'hold' ? undefined : paid[key], v = {key, type, date: nextOpen(day), name, g: null, sure: false, done: false, why: '', act: 'pay', open: day.slice(0, 7) + '-01', ...more};
      if (n.none && !gone) { out.push({...v, g: 0, done: true, none: true, why: '고지서가 오지 않았다고 하셨습니다.'}); return null; }
      if (Number.isSafeInteger(n.g)) Object.assign(v, {g: n.g, sure: true, noted: true, why: '고지서에 적힌 금액을 적어 주셨습니다.'});
      // 첫 번째만 냈다고 적으신 것(first)은 나머지가 남아 끝난 것이 아니다. 그 뒤에 다 냈다고 하신 것(had)은 끝난 것이지만, 첫 번째가 나간 날은 따로 안다. 신고하신 금액을 고치셔서 나눠 낼 만큼이 아니게 되었으면 다 내신 것이고, 신고 전으로 돌리셨으면 적으신 것도 보지 않는다. 예상만 아는 세금은 통장에서 첫 번째로 볼 만한 돈을 보았으면 그 금액이 첫 번째다. 예상이 컸던 만큼을 더 내신 것으로 치지 않는다
      const two = () => !!v.told && !!CAPS[type] && (v.want ?? v.g) > CAPS[type] + 1000, hand = !mark?.first ? mark : v.told && !two() ? {date: mark.date, at: mark.at} : undefined;
      // 금액을 적지 않고 누르셔서 그때의 예상을 적어 둔 것(guess)은, 뒤에 신고하신 금액이나 고지서의 금액을 적으시면 그 금액이다. 통장과 견줄 때는 제때의 금액(want)으로 본다. 기한이 지난 뒤에 누르셨으면 그때의 예상에는 가산세가 들어 있다
      if (hand) { const known = hand.guess && v.sure && v.g !== null, g = known ? v.g : hand.g ?? v.g; Object.assign(v, {done: true, hand: true, sure: known || (hand.g === undefined ? v.sure : !hand.guess), g, paid: {date: hand.date, g}, at: hand.at || hand.date, ...(hand.all ? {all: true} : {}), why: '냈다고 적어 주셨습니다.'}); } else if (v.date < today) v.late = true;
      if (v.noted || hand) { delete v.now; delete v.still; if (!hand?.guess) delete v.want; }
      // 첫 번째의 금액. 다 냈다고 하신 뒤에 신고 금액을 고치셨으면 그때 적으신 전부에서 센다. 고치신 금액에서 세면 첫 번째만으로 적으신 전부가 차, 보지 않은 돈을 통장에서 보았다고 하게 된다
      const part = two() && (mark?.first ? mark : mark?.had), saw = early.get(key) || 0, g1 = part && (v.sure || saw < CAPS[type]) ? firstOf(type, v.want ?? v.g) - saw : 0; if (part) v.firstOnly = part.at || part.date; if (g1 > 1000) v.first = {date: part.date < v.date ? part.date : v.date, g: g1};
      out.push(v); return v;
    },
    /* 장부에 신고했다고 적으신 것(told: 적으신 날). 세무사님께 자료만 보내신 것도 들어 있어, 낼 돈이 있으면 기한까지는 아직 낼 것으로 둔다. 기한이 지나면 내신 것으로 보되, 세금을 내시던 통장에 그때의 자료가 다 있는데도 다 나간 것이 보이지 않으면 끝난 것으로 하지 않고 여쭙는다. 나눠 내신 세금의 나머지(was)는 신고하시고 두 달 뒤에 내는 돈이라, 신고하셨다는 말로는 끝내지 않는다 */
    tell(v) {
      if (!v.told) return; v.filed = true;
      const blind = !payer || !bank || bank.from > v.open || bank.to <= v.date;
      if (v.done || v.was || v.g !== 0 && (v.date >= today || v.g !== null && !blind)) return;
      const g = v.part ? v.want : v.g; Object.assign(v, {done: true, g, paid: {date: g && v.told < v.date ? v.date : v.told, g}, ...(v.part ? {seen: v.part.g} : {})}); delete v.late; delete v.part;
    }};
  // 지난해의 예정고지도 세운다. 1월의 부가세에서 뺄 돈이다
  const pres = corp ? corpPre(job) : vatPre(job);
  vatDues(job, pres);
  // 뗀 세금과 4대보험료는 금액을 원 단위까지 알아 통장에서 가장 먼저 찾는다. 그러지 않으면 11월에 낸 원천세가 중간예납으로 보인다
  payDues(job); settle(out.filter(v => ['hold', 'ins'].includes(v.type)), left, not);
  if (corp) corpDues(job); else incomeDues(job);
  // 첫 번째로 냈다고 적으신 돈은 통장 줄보다 먼저 넣는다. 그래야 통장에서는 둘째를 찾는다
  for (const v of out) if (v.first) pay(v, {id: '', date: v.first.date, g: v.first.g, word: ''});
  // 부가세를 미리 내는 것(pre-)은 장부가 미리 낸 부가세로 본 줄만 위에서 맞췄다. 장부가 아직 여쭙는 「국세」까지 여기서 냈다고 하면, 다음 부가세에서는 빼지 않은 것을 냈다고 하게 된다
  settle(out.filter(v => !v.key.startsWith('pre-') && !['hold', 'ins'].includes(v.type)), left, not);
  // 다른 세금으로도 맞춰지지 않은 줄만 뗀 세금이었는지 여쭙는다. 한쪽의 것만 꼭 맞은 달이면 나머지를 여쭙는다
  for (const v of out) if (v.type === 'hold' && !v.done) askHold(v, left, not);
  /* 나눠 내셨는지 여쭐 세금. 신고했다고 적으셨고 나눠 낼 만큼인데, 통장에서 본 것도 냈다고 적으신 것도 없다. 통장 파일을 넣지 않으시는 분의 것은 기한이 지나면 끝난 것이 되어(tell), 두 달 뒤에 낼 나머지를 아무도 말하지 않는다. 나머지의 기한에서 한 달 반까지 준다 */
  const halve = v => { const date = CAPS[v.type] && twoMonths(v.date), all = v.want ?? v.g; if (date && v.told && !v.got && !v.hand && all > CAPS[v.type] + 1000 && gap(date, today) <= 45) { const first = firstOf(v.type, all); v.two = {date, first, rest: all - first}; } };
  for (const v of out) { later(v, today, bank); job.tell(v); halve(v); }
  // 지난 것 가운데 낸 것이 보이지도 않고 금액도 모르는 것은 이 가게의 일이었는지 알 수 없어 세우지 않는다. 다만 이번에 낼 금액이 거기에 달린 것(keep)은 금액을 몰라도, 해가 바뀌어도 남겨 적으실 수 있게 한다. keep이 부가세면 그 부가세를 신고하시거나 내실 때까지다
  // 지난해의 것은 그 밖에, 기한이 지난 지 두 달이 안 된 것까지 남긴다. 12월에 놓친 신고가 새해 첫날에 사라지지 않게 한다
  // 낼 돈이 0원인 신고는 하셨는지 통장으로 볼 수 없다. 이 가게의 일인 것이 확실하면 기한 뒤에도 며칠 동안(must) 남겨 두고 적으시게 한다. 세금 신고는 넉 달, 한 해의 지급명세서는 석 달, 달마다 내는 것은 다음 달 것이 설 때까지다
  // 뗀 세금은 솔리오에 적으신 급여와 보수에서 센 것이라 이 가게의 일이 틀림없다. 0원이어도, 해가 바뀌어도 적으실 때까지 남긴다. 손으로 적으신 지난해의 것도 두 달까지는 남겨, 잘못 누르셨을 때 지우실 수 있게 한다
  const from = `${y}-01-01`, to = `${y + 1}-12-31`, kept = v => v.type === 'hold' && !v.done || v.keep === true || !!v.keep && !(v.keep.done || v.keep.late || v.keep.filed), lost = v => v.late && !kept(v) && !v.g && gap(v.date, today) > (v.must || 0), here = v => v.date >= from || kept(v) || (v.late || v.type === 'hold' && v.hand) && gap(v.date, today) <= 60, rank = v => ORDER.indexOf(v.type);
  return {early: new Map(out.filter(v => v.early).map(v => [v.key, v.early])), held: new Set(out.filter(v => v.type === 'hold').flatMap(v => v.ids || [])),
    dues: out.filter(v => here(v) && v.date <= to && !lost(v)).map(({keep, must, want, fair, firm, got, early, ran, at, all, firstOnly, known, words, bits, saw, since, told, hold, ...v}, i) => [{...v, ...(hold && !v.done ? {hold} : {})}, i]).sort(([a, i], [b, j]) => (a.date < b.date ? -1 : a.date > b.date ? 1 : rank(a) - rank(b) || i - j)).map(([v]) => v)};
}
const duesOf = x => reckonOf(x).dues;

/* 부가세를 미리 내는 것: 일반과세자는 4월과 10월, 간이과세자는 7월. → 확정신고의 과세기간마다 그 안에서 미리 내는 것 */
function vatPre({today, y, kinds, born, billed, cut, note, paid, filed, vat, miss, seen, opened, unborn, add, tell}) {
  const pres = new Map(); let last = 0;
  for (const yy of [y - 1, y, y + 1]) for (const m of ['04', '07', '10']) {
    const day = `${yy}-${m}-25`, open = `${yy}-${m}-01`, key = `pre-${yy}-${m}`, cur = periodOf(open, kinds), before = periodOf(shift(cur.from, -1), kinds), simple = cur.kind === 'simple' && cur.key.endsWith('Y');
    if (simple ? m !== '07' : cur.kind !== 'normal' || m === '07') continue;
    const mine = seen.filter(s => s.prepaid && s.date >= open && s.date <= shift(nextOpen(day), 10));
    // 상반기에 세금계산서를 발급한 간이과세자는 고지서를 받는 대신 7월에 신고한다. 해마다 그해의 장부를 보고, 장부에 신고했다고 적으신 해도 그렇다. 고지서와 같은 열쇠를 써서, 어느 쪽으로 내셨든 적으신 것이 1월의 신고에서 빠진다
    if (simple && (billed(yy) || filed[`${yy}H1`])) {
      const span = {key: `${yy}H1`, kind: 'simple', part: true, from: `${yy}-01-01`, to: `${yy}-06-30`}, v = vat(span), it = add('vat', key, day, `${yy}년 상반기 부가세`, {act: 'both', lock: true, g: v ? v.due : null, must: v?.due === 0 ? 120 : 0, span: `${yy}H1`, told: filed[`${yy}H1`], why: `상반기에 세금계산서를 발급한 간이과세자는 7월에 한 번 신고하고 냅니다. 이때 낸 돈은 1월 신고에서 뺍니다.${v ? holesWord(miss(span), {cut: cut(span), none: !v.due}) : ''}`});
      for (const s of mine) pay(it, s);
      tell(it); pres.set(cur.key, it); continue;
    }
    // 그 기의 첫날 과세 유형이 바뀌었거나 앞 과세기간에 문을 열지 않았으면 고지할 것이 없다
    if (before.kind !== cur.kind || unborn(before.to)) continue;
    const v = before.from > today ? null : vat(before), f = v ? growth(v, before, today, opened, miss(before)) : 0, later = before.from > today || (!!v && !f), holes = v && f ? miss(before) : [], all = simple && before.key.endsWith('H2'), g = v && f ? notice(baseOf(v, f, before.to), all ? 1 : .5, day) : 0;
    // 자료가 다 들어 있는데 고지할 만큼이 아니면 고지서가 오지 않는다. 아직 어림할 수 없는 과세기간의 것은, 바로 앞 과세기간의 부가세가 고지할 만큼일 때만 금액 없이 세운다
    if (!later) last = g;
    if (!mine.length && !note[key]?.g && !paid[key] && (later ? !last : v && !holes.length && !g)) continue;
    const whose = spanWord(before.key, today), mail = `${monthOf(day)}월 초에 고지서가 옵니다.`, half = all ? '만큼' : '의 절반';
    const it = add('pre', key, day, simple ? '부가세 예정부과' : '부가세 예정고지', {lock: true, g: g || null, why: later ? `${whose} 부가세로 정해집니다. ${mail}` : !g ? `${whose} 자료가 ${v ? '다 들어 있지 않아' : '없어'} 금액을 모릅니다. ${mail} 거기 적힌 금액을 적어 주세요.${v || born ? '' : ' 그때 문을 열지 않으셨으면 오지 않습니다.'}`
      : f > 1 ? `이대로 ${monthOf(before.to)}월 말까지 버시면 ${whose} 부가세가 ${about(baseOf(v, f, before.to))}이고, 그${all ? '만큼' : ' 절반'}을 미리 냅니다. ${mail}` : `${whose} 부가세 ${won(ten(baseOf(v)))}${half}을 미리 냅니다. ${mail}${holesWord(holes)}`}, mine.length > 0);
    if (!it) continue;
    for (const s of mine) pay(it, s);
    pres.set(cur.key, it);
  }
  return pres;
}
/* 법인의 4월과 10월. 그 앞 석 달에 문을 열었을 때만 선다. 날짜만 알린다. 앞 과세기간의 매출을 다 알 때만 신고가 아니라 고지라고 말한다. → 고지서로 내는 과세기간과 그 고지(오지 않았다고 하셨으면 null). 고지된 돈은 확정신고에서 빠진다(제49조 제2항). 예정신고로 내는 돈은 세지 않아, 장부가 통장에서 본 만큼(prepaid)만 빠진다 */
function corpPre({today, y, kinds, vat, miss, seen, unborn, add}) {
  const pres = new Map();
  for (const yy of [y - 1, y, y + 1]) for (const m of ['04', '10']) {
    const day = `${yy}-${m}-25`, open = `${yy}-${m}-01`, cur = periodOf(open, kinds), before = periodOf(shift(cur.from, -1), kinds), v = before.to < today && !miss(before).length ? vat(before) : null, small = !!v && v.outG - v.out < ruleAt(day).corp;
    if (unborn(shift(open, -1)) || cur.kind === 'free') continue;
    const it = add('corpvat', `pre-${yy}-${m}`, day, small ? '부가세 예정고지' : '부가세 예정신고', small ? {lock: true, why: `${spanWord(before.key, today)} 매출이 1억 5천만 원에 못 미치는 법인은 신고 대신 고지서를 받아 냅니다.`} : {lock: true, act: 'both', why: `법인은 ${m === '04' ? '1월부터 3월' : '7월부터 9월'}까지의 부가세를 따로 신고하고 냅니다. 금액은 세지 않았습니다.`});
    if (it) for (const s of seen.filter(s => s.prepaid && s.date >= open && s.date <= shift(nextOpen(day), 10))) pay(it, s);
    if (small) pres.set(cur.key, it);
  }
  return pres;
}
/* 부가세 신고와 면세사업자의 사업장 현황신고 */
function vatDues({today, y, kinds, corp, filed, vat, miss, cut, opened, unborn, add}, pres) {
  const spans = new Map([y - 1, y, y + 1].flatMap(yy => ['01-01', '12-31'].map(d => periodOf(`${yy}-${d}`, kinds))).map(p => [p.key, p]));
  for (const p of spans.values()) if (!unborn(p.to)) {
    const yy = p.key.slice(0, 4), whose = spanWord(p.key, today), told = filed[p.key], name = `${yy}년${halfWord(p.key)} 부가세`;
    // 사업장 현황신고는 개인사업자가 하는 것이다(소득세법 제78조)
    if (p.kind === 'free' && corp) continue;
    if (p.kind === 'free') { add('shop', `shop-${p.key}`, p.deadline, `${yy}년 사업장 현황신고`, {act: 'file', g: 0, sure: true, must: vat(p) ? 120 : 0, open: `${Number(yy) + 1}-01-01`, span: p.key, told, why: `${whose} 판 금액을 홈택스에 적어 냅니다. 낼 세금은 없습니다. 이 신고를 보고 5월 종합소득세가 정해집니다.`}); continue; }
    const v = p.from > today ? null : vat(p), pre = pres.get(p.key), f = v ? growth(v, p, today, opened, miss(p)) : 0, running = today <= p.to;
    // 고지된 돈은 아직 내지 않았어도 뺀다. 다만 기한이 지났는데 낸 것이 보이지 않으면 고지서가 왔는지도 몰라 빼지 않는다. 장부가 이미 뺀 돈(prepaid)은 다시 빼지 않는다
    const sent = v && pre && pre.g > 0 && !(pre.late && !pre.noted), took = v ? Math.max(v.prepaid, sent ? whole(pre) : 0) : 0, now = v ? v.due : null, g = !v || !f ? null : f > 1 ? Math.max(0, Math.floor((baseOf(v, f, p.to) - took) / 1000) * 1000) : Math.max(0, ten(baseOf(v) - took));
    // 장부는 낸 돈만 빼므로, 아직 내지 않은 고지서의 몫(ahead)은 지금까지 쌓인 금액(now)에서 빠지지 않았다
    const ahead = took > (v?.prepaid || 0), less = took ? ` ${pre ? monthOf(pre.date) + '월' : ''}${ahead && !pre.done ? ' 고지서의' : pre ? '에 미리 낸' : '미리 낸'} ${won(took)}을 뺀 금액입니다.` : pre?.late ? ` ${monthOf(pre.date)}월에 미리 낸 것이 보이지 않아 빼지 않았습니다.` : pre && pre.g === null ? ` ${monthOf(pre.date)}월 고지서에 적힌 금액을 몰라 빼지 않았습니다.` : corp && !pres.has(p.key) ? ' 예정신고 때 내신 돈은 빼지 않았습니다.' : '';
    // 아직 어림할 수 없는 기간은 한 해 전의 같은 기간이 얼마였는지를 말한다
    const was = g === null ? periodOf(`${Number(yy) - 1}${p.from.slice(4)}`, kinds) : null, once = was && was.kind === p.kind && was.key.slice(4) === p.key.slice(4) && was.to < today && !miss(was).length ? vat(was) : null, like = once ? ` ${spanWord(was.key, today)}에는 ${won(ten(baseOf(once)))}이었습니다.` : '';
    const it = add('vat', `vat-${p.key}`, p.deadline, name, {act: 'both', open: shift(p.to, 1), g, must: g === 0 ? 120 : 0, span: p.key, told, ...(running && g !== null && (ahead || g !== now) ? {now, ...(ahead ? {still: took - v.prepaid} : {})} : {}),
      why: p.from > today ? `${whose} 매출로 정해집니다.${like}` : !v ? `${running ? '아직 ' : ''}${whose} 자료가 없어 금액을 모릅니다.${like}` : g === null ? `지금까지 들어온 자료로는 ${won(now)}입니다. 한 달 반치가 모이면 ${monthOf(p.to)}월 말까지의 금액을 어림합니다.${holesWord(miss(p)) || like}`
        : `${v.exempt ? '한 해 매출이 4,800만 원에 못 미쳐 낼 세금은 없지만, 신고는 하셔야 합니다.' : !g ? `${took && baseOf(v, f || 1, p.to) > 0 ? '미리 낸 돈이 더 많아 더 낼' : '빼 주는 부가세가 더 많아 낼'} 세금은 없지만, 신고는 하셔야 합니다.`
          : `${f > 1 && ahead ? `지금까지 쌓인 부가세는 ${won(ten(baseOf(v)))}이고, 이대로 ${monthOf(p.to)}월 말까지 버시면 ${about(baseOf(v, f, p.to))}입니다. 그 가운데 ${won(took)}은 ${monthOf(pre.date)}월에 미리 냅니다.` : `${f > 1 ? `지금까지 들어온 자료로는 ${won(now)}이고, 이대로 ${monthOf(p.to)}월 말까지 버시면 ${about(g)}입니다.` : `${whose} 자료로 계산했습니다.`}${less}`}`}${holesWord(miss(p), {cut: cut(p), none: !g})}`});
    // 이번에 낼 금액이 미리 낸 돈에 달려 있는데 낸 것이 보이지 않으면, 해가 바뀌었거나 고지서의 금액을 몰라도 그 줄을 남겨 적으실 수 있게 한다
    if (pre?.late && !pre.noted) pre.keep = it;
  }
}
/* 종합소득세와 지방소득세, 11월의 중간예납. 금액과 낸 것은 종합소득세 갈래가 쥐고 있다. 5월의 금액은 그 갈래가 11월에 낸 것과 떼인 것까지 뺀 것이라, 여기서 다시 빼면 그 갈래의 판과 다른 금액을 말하게 된다. 그래서 옮겨 적고 통장에서 낸 것만 찾는다. 그 갈래가 서지 않았으면 날짜만 세운다 */
function incomeDues({today, y, born, note, paid, income, left, not, unborn, fresh, add}) {
  // 지난해 11월의 것은, 낸 것이 보이지 않아 이번 5월에 낼 세금에서 빼지 못했을 때만 남긴다
  for (const yy of [y - 1, y, y + 1]) if (!fresh(yy) && !unborn(`${yy}-01-01`)) {
    const i = income?.mid(yy), day = nextOpen(`${yy}-11-30`), key = `mid-${yy}`, g = i?.g || null, whose = yearWord(yy - 1, today), asked = l => income.lines.find(q => q.date === l.date && q.g === l.g)?.v;
    // 앞 해의 세금을 알고 그 절반이 50만 원에 못 미치면 걷지 않는다. 낸 금액을 0원이라고 적으신 것도 낼 것이 없었던 것이다
    if (yy < y ? !i?.g || i.paid !== null : i && (i.paid === 0 || i.g === 0 && !i.paid) && !note[key]?.g && !paid[key]) continue;
    const it = add('mid', key, day, `${yy < y ? `${yy}년 ` : ''}종합소득세 중간예납`, {...(income ? {lock: true} : {}), open: `${yy}-11-01`, keep: yy < y, g, sure: !!g && i.sure, why: g ? `${whose} 종합소득세의 절반을 11월에 미리 냅니다. 11월 초에 고지서가 옵니다.${i.holes ? ` ${whose} 자료가 다 들어 있지 않아 더 나올 수 있습니다.` : ''}` : `${whose} 종합소득세의 절반이고, 11월 초에 고지서가 옵니다. 절반이 50만 원에 못 미치면 오지 않습니다.${born || yy > y ? '' : ' 올해 문을 여셨어도 오지 않습니다.'}`}, i?.paid > 0);
    if (!it || !income) continue;
    // 그 갈래가 5월의 세금에서 뺀 금액이 낸 금액이다. 통장에서는 낸 날만 찾는다. 그쪽이 아직 여쭙고 있는 줄은 고르실 때까지 낸 것으로 보지 않고, 그런 줄이 있다고만 말한다. 두 갈래가 다른 말을 하지 않게 한다
    // 금액만 적으셨으면 낸 날은 모른다. 「국세」라고만 적힌 줄은 그 금액과 같을 때만 그 돈이다
    if (i?.paid > 0) {
      Object.assign(it, {g: i.paid, known: i.paid, done: true, sure: !i.guess, undated: true, paid: {date: day < today ? day : today, g: i.paid}, why: '냈다고 적어 주셨습니다.'}); delete it.late;
      for (const l of left.filter(l => asked(l) === 'pre' && l.date >= it.open)) { left.splice(left.indexOf(l), 1); pay(it, l); }
      not[key] = [...(not[key] || []), ...left.filter(l => asked(l) === 'other' || wordOf(l.word) === 'state' && Math.abs(l.g - i.paid) >= 1000).map(l => l.id)];
    } else {
      const open = left.filter(l => asked(l) === '' && l.date >= it.open && l.date <= shift(it.date, 15)), last = open.at(-1);
      if (last && !it.done) Object.assign(it, {ask: {date: last.date, g: sum(open, l => l.g)}, why: `${dayKo(last.date)}${open.length > 1 ? '까지' : '에'} 나간 국세 ${won(sum(open, l => l.g))}이 중간예납이었는지 「종합소득세」에서 골라 주세요. 고르실 때까지는 아직 낼 돈으로 둡니다.`});
      not[key] = [...(not[key] || []), ...left.map(l => l.id)];
    }
  }
  for (const yy of [y - 1, y]) if (!unborn(`${yy}-12-31`)) {
    const i = income?.may(yy), day = i?.date || `${yy + 1}-05-31`, whose = yearWord(yy, today), end = day.slice(5) > '06-15' ? ' 성실신고확인 대상이라 6월까지입니다.' : '', set = (g = null, fair) => ({act: 'both', open: `${yy + 1}-05-01`, told: i?.told, sure: !!i?.told && !i.guess, g, [g === null ? 'fair' : 'want']: fair, must: g === 0 ? 120 : 0});
    const less = i?.less && i.rough ? ` 11월에 내신 중간예납은 예상 금액 ${won(i.less)}으로 뺐습니다.` : i?.less ? ` 11월에 미리 ${i.ahead ? '내는' : '낸'} ${won(i.less)}을 뺀 금액입니다.` : i?.ask ? ' 11월에 내신 국세가 종합소득세였는지 「종합소득세」에서 골라 주시면 그만큼 뺍니다.' : i?.lost ? ' 11월에 낸 중간예납은 보이지 않아 빼지 않았습니다.' : '', filed = i?.told && (i.guess ? '신고했다고 적으셨습니다. 금액은 장부로 계산한 예상입니다.' : '신고했다고 적으신 금액입니다.');
    add('income', `income-${yy}`, day, `${yy}년 종합소득세`, {...set(i?.g, i?.timely?.g), why: (typeof i?.g !== 'number' ? `${whose} 번 돈으로 정해집니다.` : filed || (i.g ? `${whose} 장부로 계산했습니다.${less}` : yy === y ? '지금까지의 장부로는 낼 세금이 없습니다. 신고는 하셔야 합니다.' : i.back ? '미리 내신 세금이 더 많습니다. 신고하셔야 돌려받습니다.' : '더 낼 세금은 없지만, 신고는 하셔야 합니다.')) + end});
    add('local', `local-${yy}`, day, `${yy}년 지방소득세`, {...set(i?.local, i?.timely?.local), why: `${filed ? `${filed} 소득세와 따로 위택스에서 냅니다.` : '종합소득세를 신고하신 뒤 위택스에서 따로 신고하고 냅니다.'}${end}`});
  }
}
/* 법인세와 법인지방소득세. 사업연도를 1월부터 12월로 보고 날짜만 알린다 */
function corpDues({y, unborn, fresh, add}) {
  const why = '12월에 결산하는 법인의 날짜입니다. 금액은 세지 않았습니다.';
  for (const yy of [y - 1, y, y + 1]) {
    if (!unborn(`${yy}-12-31`)) for (const [type, day, name] of [['corp', '03-31', '법인세'], ['corplocal', '04-30', '법인지방소득세']]) add(type, `${type}-${yy}`, `${yy + 1}-${day}`, `${yy}년 ${name}`, {act: 'both', open: `${yy + 1}-01-01`, why});
    if (!fresh(yy) && !unborn(`${yy}-01-01`)) add('corpmid', `corpmid-${yy}`, `${yy}-08-31`, '법인세 중간예납', {act: 'both', open: `${yy}-07-01`, why: '1월부터 6월까지의 몫을 8월에 미리 냅니다. 금액은 세지 않았습니다.'});
  }
}
/* 사람에게 줄 때 뗀 세금과 4대보험료, 누구에게 얼마를 주었는지 적어 내는 것 */
function payDues({today, half = [], pays = [], wage = {}, paid, add}) {
  const holds = new Map(), papers = new Map(), {held = [], ins = [], papers: sheets = [], lost = false} = wage, seat = (m, k) => { if (!m.has(k)) m.set(k, {k, list: []}); return m.get(k).list; };
  const nameOf = k => (k.includes('H') ? k.slice(0, 4) + '년' + halfWord(k) : monthOf(k) + '월'), after = k => (k.includes('H') ? halfNext(k) : monthShift(k, 1)), sheetIn = month => (halved(half, month) ? halfOf(month) : month);
  // 냈다고 적으신 것이 모두 모여야 낸 것이다
  const done = (v, told) => { if (!v.done && told.length && told.every(Boolean)) { Object.assign(v, {done: true, paid: {date: told.filter(d => typeof d === 'string').sort().at(-1) || v.date, g: v.g}}); delete v.late; } };
  for (const p of [...held, ...pays]) seat(holds, sheetIn(p.month)).push(p);
  // 냈다고 적으신 뒤에 그달에 보낸 것을 모두 거두셨으면 몫이 하나도 없다. 적으신 것으로 그달을 세운다. 급여 갈래가 멈춰 값이 없는 동안에는(lost) 거두신 것이 아니라 모르는 것이라, 직원의 몫을 적으신 그대로 둔다
  for (const [key, {by}] of Object.entries(paid)) if (key.startsWith('hold-')) {
    const k = key.slice(5), month = monthShift(after(k), -1); if (sheetIn(month) !== k) continue;
    const l = seat(holds, k); if (lost && by?.crew) l.push({who: 'crew', month, n: 1, pay: 0, a: by.crew[0], b: by.crew[1], rows: []});
  }
  for (const {k, list} of holds.values()) {
    const key = `hold-${k}`, mark = paid[key]?.by ? paid[key] : null, on = list.length || mark ? standOf(list, mark) : null; if (!on) continue;
    const {state, by, was, had, owe, rest, saw, since} = on, all = allOf(by), g = sum(owe, p => p.a + p.b), sent = l => ['crew', 'free'].filter(w => l.includes(w)).map(w => ({crew: '급여', free: '보수'})[w]).join('와 ');
    // 그 달이나 반기가 끝나기 전에는 더 주실 수 있어 정해진 금액이 아니다
    const v = add('hold', key, after(k) + '-10', `${nameOf(k)} 원천세`, {act: 'both', g: state === 'done' ? all : g, sure: after(k) <= today.slice(0, 7), by, ...(mark ? {hand: true} : {}), marked: state !== 'new' || was > 0, hold: faceOf(on, k), saw, since, bits: [...on.paid.map(p => ({...p, done: true})), ...owe.map(p => ({...p, done: false}))].filter(p => p.a + p.b),
      why: state === 'gone' ? `신고했다고 적으신 ${sent(Object.keys(mark?.by || Object.fromEntries(list.map(p => [p.who, 1]))))}를 모두 거두셨습니다. 홈택스에서 신고를 고쳐 주세요.`
        : rest ? `지금까지 ${won(was)}을 내셨고, 장부로 센 금액은 ${won(all)}입니다. 홈택스에서 고쳐 신고${g ? '하고 나머지를 내' : '해'} 주세요.`
        : state === 'fix' ? `적으신 뒤에 ${sent(on.turned)}가 바뀌었습니다. ${was === all ? '' : `뗀 세금이 ${won(was)}에서 ${won(all)}으로 달라졌습니다. `}홈택스에서 고쳐 신고해 주세요.`
          : g && !sum(owe, p => p.a) ? `${whoOf(owe)}에게 주실 때 떼어 둔 지방소득세입니다. 위택스에서 냅니다. 냈다고 적으신 소득세 ${won(had[0])}은 뺐습니다.`
          : all ? `${whoOf(owe.length ? owe : on.paid)}에게 주실 때 떼어 둔 세금입니다. 소득세는 홈택스에서, 지방소득세는 위택스에서 냅니다.${was ? ` 냈다고 적으신 ${won(was)}은 뺐습니다.` : ''}` : '낼 세금은 없지만, 홈택스에 신고는 하셔야 합니다.'});
    if (state === 'done') { Object.assign(v, {done: true, sure: true, paid: {date: on.date || v.date, g: all}, why: all ? '냈다고 적어 주셨습니다.' : '신고했다고 적어 주셨습니다.'}); delete v.late; }
  }
  for (const t of ins) done(add('ins', `ins-${t.month}`, `${monthShift(t.month, 1)}-10`, `${monthOf(t.month)}월 4대보험료`, {lock: true, g: t.g, why: '직원 몫과 사장님 몫을 더한 금액입니다.'}), [t.done]);
  // 프리랜서 보수는 달마다 적어 내고, 냈는지를 여기서 적으신다. 직원의 것은 다른 서식이라 같은 달의 것이어도 따로 세운다. 급여 갈래가 준 달들을 그대로 쓰고, 냈는지도 그쪽에 적으신 것을 본다
  const paper = (type, key, day, name, why, {tail = '', ...more} = {}) => add(type, key, day, name, {act: 'file', g: 0, sure: true, must: 30, why: `${why} 낼 돈은 없습니다.${tail}`, ...more});
  for (const {month, n} of pays) if (n) paper('paper', `paper-${month}`, monthEnd(monthShift(month, 1)), `${monthOf(month)}월 간이지급명세서`, '프리랜서에게 준 돈을 홈택스에 적어 냅니다.');
  for (const t of sheets.filter(t => !t.before)) {
    if (t.work) done(paper('work', `work-${t.to}`, t.due, `${monthOf(t.to)}월 근로내용 확인신고서`, '하루씩 일한 분을 근로복지공단에 알리는 신고입니다.', {staff: true}), [t.done]);
    else if (t.daily) done(paper('paper', `day-${t.to}`, monthEnd(monthShift(t.to, 1)), `${monthOf(t.to)}월 일당 지급명세서`, '하루씩 일한 분에게 준 돈을 홈택스에 적어 냅니다.', {staff: true}), [t.done]);
    else seat(papers, t.from === t.to ? t.to : halfOf(t.to)).push(t.done);
  }
  for (const {k, list} of papers.values()) done(paper('paper', `slip-${k}`, monthEnd(after(k)), `${nameOf(k)} 급여 간이지급명세서`, '직원에게 준 돈을 홈택스에 적어 냅니다.', {staff: true, tail: k.startsWith('2027-') ? ' 2027년에 준 급여는 7월과 1월 말까지 반기마다 내셔도 가산세가 없습니다.' : ''}), list);
  for (const yy of new Set(sheets.filter(t => !t.daily).map(t => Number(t.to.slice(0, 4))))) add('sheet', `sheet-${yy}`, `${yy + 1}-03-10`, `${yy}년 급여 지급명세서`, {act: 'file', g: 0, sure: true, must: 90, open: `${yy + 1}-02-01`, why: '직원마다 한 해 동안 준 급여와 뗀 세금을 홈택스에 적어 냅니다. 낼 돈은 없습니다.'});
}

/* 두 날짜 사이에 아직 낼 돈의 합(g)과 그 수(n), 금액을 모르는 것의 수(blank). 기한이 지난 것은 넣지 않는다 */
function sumOf(list, from, to) { const l = list.filter(v => !v.done && !v.late && v.act !== 'file' && v.date >= from && v.date <= to); return {g: sum(l, v => v.g || 0), n: l.filter(v => v.g > 0).length, blank: l.filter(v => v.g === null).length}; }

module.exports = {RULES, ruleAt, notice, baseOf, growth, filled, wordOf, reckonOf, duesOf, sumOf, spanWord, halfOf, halved};
