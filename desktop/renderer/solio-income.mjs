/* 솔리오 종합소득세의 화면(2026-12-24). 장부에 붙는 갈래다(접점: solio-tax-part.mjs, 본체: src/solio-income.cjs). DOM이 없다.
   「오늘」에는 세 줄까지 선다: 한 해가 저물 때 미리 보는 낼 세금(see), 5월의 신고(file), 11월의 중간예납(pre). 「장부」에는 종합소득세 판 하나가 선다.
   금액은 장부로 어림한 예상이라고 늘 함께 말한다. 신고는 사장님이나 세무사님이 하신다. 공제와 감면은 받으실 수 있다고 단정하지 않고 확인할 곳을 알려 드린다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { monthOf, monthsKo } from './solio-tax-today.mjs';

const NOTE = '장부로 계산한 예상 금액입니다. 실제로 낼 금액은 신고할 때 홈택스에서 정해집니다.';
const obj = v => (v && typeof v === 'object' ? v : {});
const span = d => ({ from: `${d.year}-01-01`, to: `${d.year}-12-31` });
/* 「내년 5월」이나 「5월」. 성실신고확인을 받는 가게는 6월이다 */
const when = d => `${d.here ? '내년 ' : ''}${d.check ? 6 : 5}월`;
const headOf = d => (d.stage !== 'plan' ? `${d.year}년 종합소득세 신고하기` : d.n > 0 ? `${when(d)}에 낼 종합소득세, 지금 예상` : d.n < 0 ? `${when(d)}에 돌려받을 종합소득세, 지금 예상` : `${when(d)}에 낼 종합소득세, 지금은 없습니다`);
/* 기한이 지난 해의 세금을 통장에서 이미 내셨는가. 한 해 세금 갈래가 찾은 것이다. 신고했다고 누르지 않으셨어도, 내신 분께 기한이 지났다고 하지 않는다. 예상보다 적게 나간 것(part)도 신고하시고 내신 것이다 → {date, a: 소득세, b: 지방소득세, all: 다 내신 금액인가}
   소득세가 1천만 원이 넘으면 두 번에 나눠 낼 수 있어(소득세법 제77조), 그때는 나간 돈을 신고하신 금액으로 보지 않는다 */
function paidOf(s, d) {
  if (d?.stage !== 'late') return null; const [a, b] = ['income', 'local'].map(k => { const v = s.parts.year?.dues?.find(v => v.key === `${k}-${d.year}`); return v?.bank && v.done ? v.paid : v?.part; });
  return a ? { date: a.date, a: a.g, b: b?.g || 0, all: !!b && a.g < 1e7 } : null;
}
/* 거래처가 떼고 보내는 세금의 비율. 2027년에 보낸 돈부터 2.2%이고 보험 모집이나 방문판매 같은 일만 3.3%다 */
/* 보이는 해와 그 앞 해. 1월부터는 지난해의 것을 보이니, 그때는 「올해」와 「지난해」가 한 해씩 어긋난다. 해를 숫자로 말한다 */
const thisKo = d => (d.here ? '올해' : `${d.year}년`), agoKo = d => (d.here ? '지난해' : `${Number(d.year) - 1}년`);
const heldKo = d => (Number(d.year) >= 2027 ? '2.2%나 3.3%' : '3.3%');
const FAMILY = ['본인', '배우자', '부양가족', '70세 이상', '장애인', '한부모', '부녀자'];
const sumOf = list => list.reduce((n, [, g]) => n + g, 0);

/* ── 낼 금액과 그 까닭 ── */
/* 소득세와 지방소득세는 따로 내고 따로 돌려받는다. 미리 내신 중간예납은 소득세에서만 빠져, 소득세는 돌려받고 지방소득세는 내기도 한다 */
function twoKo(a, b, x) {
  const [A, B] = [a, b].map(g => x.won(Math.abs(g))); if (!a !== !b) return `${a ? `소득세 ${A}` : `지방소득세 ${B}`}${a + b < 0 ? '을 돌려받습니다' : ''}`;
  return a >= 0 && b >= 0 ? `소득세 ${A}, 지방소득세 ${B}` : a <= 0 && b <= 0 ? `소득세 ${A}, 지방소득세 ${B}을 돌려받습니다` : a < 0 ? `소득세 ${A}은 돌려받고, 지방소득세 ${B}은 냅니다` : `소득세 ${A}은 내고, 지방소득세 ${B}은 돌려받습니다`;
}
function bigOf(d, x) {
  const by = d.n > 0 ? `${x.dayKo(d.due)}까지 냅니다` : `${x.dayKo(d.due)}까지 신고합니다`, left = d.days ? `${x.dayKo(d.due)}까지, ${d.days}일 남았습니다` : `오늘 ${x.dayKo(d.due)}까지입니다`;
  return { t: 'big', id: 'income', n: Math.abs(d.n), unit: '원', lines: [...(d.stage === 'late' ? [`${x.dayKo(d.due)} 기한이 지났습니다`, ...(d.n > 0 ? ['오늘 신고하고 내시면 이만큼입니다'] : [])] : [d.stage === 'file' ? left : by]), ...(d.a || d.b ? [twoKo(d.a, d.b, x)] : []), ...(d.stage === 'plan' && d.each && d.wait > 1 ? [`한 달에 ${x.won(d.each)}씩 ${d.wait}개월 모으시면 됩니다`] : [])] };
}
/* 번 돈에서 세금을 매기는 금액까지 깎여 내려가는 막대. 번 돈과 쓴 돈을 누르면 그 거래만 장부에서 보인다 */
function barsOf(d, x) {
  const { income, cost, salesN, costN } = d.sums, spent = d.byRate ? income - d.calc.profit : cost, top = Math.max(1, income), W = n => Math.max(0, Math.min(100, Math.round(n / top * 10000) / 100)), so = g => `${d.here ? '지금까지' : '장부에는'} ${x.won(g)}`;
  const steps = [['한 해에 번 돈', d.grown ? so(d.so.income) : `매출 ${x.num(salesN)}건`, income, 'in'], [d.byRate ? '단순경비율로 본 비용' : '가게에 쓴 돈', d.byRate ? `번 돈의 ${d.rate / 10}%` : d.grown ? so(d.so.cost) : `지출 ${x.num(costN)}건`, spent, d.byRate ? '' : 'out'],
    ...(d.calc.used ? [[`${agoKo(d)}까지의 손해`, '이월결손금', d.calc.used, '']] : []), ['소득공제', d.cuts.map(([k]) => k).join(', '), d.calc.cut, '']];
  let left = income;
  const rows = steps.map(([name, line, n, f], i) => { if (i) left -= n; return { name, line, from: i ? W(left) : 0, width: Math.max(.4, i ? W(Math.min(n, left + n)) : W(n)), text: `${i && n ? '-' : ''}${x.num(n)}`, ...(f ? { act: 'bar.' + f } : {}) }; });
  rows.push({ sum: true, name: '세금을 매기는 금액', line: !d.calc.base ? '' : d.calc.pct > 6 ? `세율은 6%에서 ${d.calc.pct}%까지` : '세율은 6%', from: 0, width: W(d.calc.base), n: d.calc.base, unit: '원' });
  return { block: { t: 'bars', rows }, acts: steps.filter(([, , , f]) => f).map(([name, , , f]) => x.inner('bar.' + f, name, 'open', { ui: 'book', filter: f, ...span(d) })) };
}
/* 어림한 자리와 아직 모르는 것을 숨기지 않고 말한다. 급한 것부터 선다. page: 적는 줄이 바로 아래에 서는 판이면 같은 말을 두 번 하지 않는다. → [{text, act: 단추}] */
function toldOf(s, d, x, page = false) {
  const out = [], put = (text, act = null) => out.push({ text, act }), { left, unseen, bare, treat, calc } = d;
  if (s.lost?.length) put(`${s.lost.join(', ')} 자료를 읽지 못해 빼고 계산했습니다. 솔리오를 다시 켜 주세요.`);
  if (left.n) put(`아직 정하지 않은 지출 ${x.num(left.n)}건은 비용에 넣지 않았습니다.${left.save >= 1000 ? ` 모두 가게 돈이면 ${x.about(left.save)} 줄어듭니다.` : ''}`, x.inner('left', '정하러 가기', 'open', { ui: 'book', filter: 'ask', ...span(d) }));
  if (unseen.n) put(`읽은 금액을 확인하지 않으신 파일의 지출 ${x.num(unseen.n)}건도 비용에 넣지 않았습니다.`, x.inner('sure', '확인하러 가기', 'open', { ui: 'go', row: 'ops:tax-files' }));
  if (d.late?.relief) put('기한이 지난 뒤에 신고하시면 세액감면을 받지 못해, 고르신 감면을 빼고 계산했습니다.');
  if (calc.lost) put('직장이 있으시면 연말정산 영수증의 근로소득금액을 알아야 세액감면을 나눠 계산합니다. 적어 주실 때까지 감면을 빼고 보여 드립니다.', x.open('earned', '근로소득금액 적기', { form: 'more' }, { block: true }));
  else if (calc.rough) put('직장의 근로소득금액을 몰라 가게 몫의 세금을 크게 잡고 계산했습니다. 적어 주시면 정확해집니다.', x.open('earned', '근로소득금액 적기', { form: 'more' }, { block: true }));
  if (!page && !d.people && !calc.job) put(`가족 공제를 적지 않으셔서 사장님 한 분 몫만 뺐습니다.${d.one >= 1000 ? ` 부양가족 한 분마다 ${x.about(d.one)} 줄어듭니다.` : ''}`, x.open('kin', '적기', { form: 'people' }, { block: true }));
  if (calc.coming) put(`11월에 먼저 내실 중간예납 ${x.won(calc.coming)}은 미리 뺐습니다. 지난해 세금으로 계산한 예상 금액입니다.`);
  if (calc.midGuess) put(`11월에 내신 중간예납은 예상 금액 ${x.won(calc.midGuess)}으로 뺐습니다. 고지서의 금액을 적어 주시면 정확해집니다.`, x.open('midfix', '낸 금액 적기', { form: 'paid' }, { block: true }));
  if (calc.profit < 0) put('번 돈보다 쓴 돈이 많습니다. 낼 세금이 없어도 장부로 신고해 두시면 이 손해를 다음 해 세금에서 뺄 수 있습니다.');
  // 천 원도 안 되게 넘은 것은 말하지 않는다. 한 해 세금 달력도 그만큼은 다 내신 것으로 본다
  if (d.split?.rest > 1000) put(`소득세가 1천만 원을 넘어 나눠 내실 수 있습니다. ${x.dayKo(d.due)}까지 ${x.won(d.split.first)}, ${x.dayKo(d.split.date)}까지 ${x.won(d.split.rest)}입니다.${d.b > 1e6 + 1000 ? ' 지방소득세도 같은 날까지 나눠 내실 수 있습니다.' : ''}`);
  if (d.check) put('한 해에 번 돈이 커서 세무사님의 확인서를 함께 내야 하는 가게입니다. 그래서 신고 기한이 6월 말입니다.');
  if (d.books === 'double') put(['pro', 'drug'].includes(d.trade) ? '전문 자격으로 하시는 일은 번 돈과 관계없이 복식부기로 신고하셔야 합니다. 간편장부로 내시면 가산세가 붙으니 세무사님께 맡기시는 편이 안전합니다.' : `${agoKo(d)}에 번 돈으로 보면 복식부기로 신고하셔야 하는 가게입니다. 간편장부로 내시면 가산세가 붙을 수 있으니 세무사님께 맡기시는 편이 안전합니다.`);
  const back = d.guess < 0, rate = x.won(Math.abs(d.guess ?? 0));
  if (d.byRate) put(`장부보다 단순경비율로 신고하시는 쪽이 ${x.won(d.book - d.guess)} ${back ? '유리해' : '적어'} 그 금액으로 보여 드립니다.`);
  else if (d.rate && d.simple === false) put('단순경비율을 쓰실 수 없는 가게라 장부로 계산했습니다.');
  else if (d.guess !== null && d.guess === d.book) put('단순경비율로 계산해도 금액은 같습니다.');
  else if (d.guess !== null && d.guess > d.book) put(`단순경비율로 계산하면 ${back ? `${rate}만 돌려받아` : `${rate}이라`} 장부로 신고하시는 쪽이 낫습니다.`);
  else if (d.guess !== null) put(`단순경비율로 신고하실 수 있는 가게면 ${back ? `${rate}을 돌려받습니다` : `${rate}입니다`}. 업종과 ${agoKo(d)}에 번 돈을 알려 주시면 되는지 말씀드립니다.`);
  if (bare.fine) put(`통장에서만 나가고 카드 영수증이나 세금계산서가 없는 지출 ${x.num(bare.n)}건에 가산세 ${x.won(bare.fine)}을 더했습니다.${bare.small === null ? ` ${agoKo(d)}에 번 돈이 4,800만 원에 못 미치셨으면 없는 가산세입니다.` : ''}`, bare.small === null ? x.open('past', `${agoKo(d)}에 번 돈 적기`, { form: 'more' }, { block: true }) : null);
  if (d.form && d.rent) put(`건물주가 간이과세자라고 하신 월세 ${x.num(d.rent)}건은, 신고하실 때 「경비 등의 송금명세서」를 함께 내셔야 가산세가 붙지 않습니다.`);
  if (treat.bare) put(`카드 영수증이나 세금계산서가 없는 접대비 ${x.won(treat.bare)}은 비용에 넣지 않았습니다.`);
  if (treat.over) put(`접대비가 한 해 한도를 ${x.won(treat.over)} 넘어 그만큼 비용에서 뺐습니다.`);
  if (calc.lift) put(`노란우산 공제를 받아도 꼭 내야 하는 최저한세가 있어 ${x.won(calc.lift)}을 더했습니다.`);
  if (page && calc.tight && !d.fewer) put(`세액감면이 큰 가게입니다. ${agoKo(d)}보다 직원이 줄었으면 한도가 한 사람에 500만 원씩 작아지니, 아래에서 줄어든 수를 골라 주세요.`);
  if (calc.young) put('2027년부터 청년이 IRP에 넣은 돈은 15%를 빼 주는데, 몇 살까지인지 정하는 시행령이 아직 나오지 않아 12%로 계산했습니다.');
  if (!d.relief && !d.late && d.born && Number(d.year) - Number(d.born.slice(0, 4)) < 5 && calc.gross) put('문을 여신 지 다섯 해가 안 되셨습니다. 업종과 가게 자리에 따라 창업 감면을 받으실 수 있으니, 신고 전에 세무사님이나 국세상담센터 126에 확인해 보세요.');
  return out;
}
const alertsOf = list => (list.length ? { t: 'alerts', rows: list.map(({ text, act }) => ({ text, ...(act ? { act: act.id } : {}) })) } : null), actsOf = list => list.map(r => r.act).filter(Boolean);

/* ── 정하실 것 ── */
const ASK = Object.freeze({
  ins: { why: '화재보험이나 배상책임보험처럼 가게를 위한 것이면 비용입니다. 사장님 생명보험과 실손보험은 개인 돈입니다.', a: ['shop', '가게 보험'], b: ['mine', '개인 보험'], good: '가게 보험이면', no: '비용에 넣지 않았습니다.' },
  loan: { why: '가게를 하려고 빌리신 돈의 이자면 비용입니다.', a: ['shop', '가게 대출'], b: ['mine', '개인 대출'], good: '가게 대출이면', no: '비용에 넣지 않았습니다.' },
  gear: { why: '공구, 가구, 전기기구, 간판, 전화기, 컴퓨터는 산 해에 한 번에 비용으로 넣을 수 있습니다. 차와 기계, 촬영 장비, 인테리어는 다섯 해에 나눠 넣습니다.', a: ['once', '한 번에 넣기'], b: ['spread', '나눠 넣기'], good: '한 번에 넣으면' },
  old: { why: '그해에 신고하실 때 다섯 해에 나눠 넣으셨으면 올해 몫이 남아 있습니다.', a: ['spread', '나눠 넣었습니다'], b: ['once', '한 번에 넣었습니다'], good: '나눠 넣으셨으면', no: '그해에 다 넣으셔서 올해 넣을 몫은 없습니다.' },
  pre: { why: '11월에 종합소득세를 미리 내신 것이면 낼 돈에서 뺍니다.', a: ['pre', '종합소득세'], b: ['other', '다른 세금'], good: '종합소득세면', no: '낼 돈에서 빼지 않았습니다.' },
  lease: { why: '세금계산서 없이 통장으로 보내신 월세입니다. 건물주가 간이과세자면 가산세가 없습니다. 집을 빌려 쓰셔도 그렇습니다.', a: ['easy', '간이과세자'], b: ['real', '일반과세자'], good: '건물주가 간이과세자면', no: '가산세를 더했습니다. 세금계산서를 받아 두시면 붙지 않습니다.' },
});
/* 고르시기 전에 할 말. 지난해에 고르신 것이 있으면 그것부터 말한다. 해마다 다른 돈일 수 있어 저절로 잇지는 않는다 */
const beforeKo = (k, q, d, x) => { const had = [k.a, k.b].find(([v]) => v === q.was)?.[1]; return (had ? `${agoKo(d)}에는 「${had}」${x.tail(had, '을', '를')} 고르셨습니다. ` : '') + k.why; };
function asksOf(d, x) {
  const rows = [], acts = [];
  for (const q of d.asks) {
    const k = ASK[q.old ? 'old' : q.kind], id = 'q' + x.hash(q.id), spread = `올해 비용에는 ${x.won(q.wear || 0)}만 들어갑니다.`, inYear = text => text.replace('올해', thisKo(d));
    rows.push({ title: q.kind === 'gear' || q.kind === 'pre' ? `${q.old ? `${q.date.slice(0, 4)}년 ` : ''}${x.dayKo(q.date)} ${q.name}` : `${q.name}${q.n > 1 ? ` ${q.n}건` : ''}`, text: x.num(q.g), done: !!q.v, a: id + '.a', b: id + '.b',
      why: !q.v ? inYear(beforeKo(k, q, d, x)) : q.auto ? `${agoKo(d)} 세금으로 계산한 금액과 맞아 중간예납으로 넣었습니다.` : q.v === q.good ? (q.save ? `세금이 ${x.won(q.save)} 줄었습니다.` : '그렇게 적었습니다.') : inYear(k.no || spread), gain: !q.v && q.save ? `${k.good} 세금이 ${x.won(q.save)} 줄어듭니다.` : '' });
    for (const [side, [v, label]] of [['a', k.a], ['b', k.b]]) acts.push(x.inner(`${id}.${side}`, label, 'do', { do: 'pick', year: d.year, id: q.id, v }, { on: q.v === v }));
  }
  // 한 번에 다 세우지 않고 큰 것부터 넘겨 보신다
  const end = d.asksFrom + rows.length, on = end < d.asksN, part = d.asksN > rows.length; if (part) acts.push(x.inner('asks.next', on ? '다음 것 보기' : '처음부터 보기', 'do', { do: 'turn', year: d.year, from: on ? end : 0 }));
  return { blocks: rows.length ? [{ t: 'say', strong: true, text: d.asksOpen ? `골라 주시면 세금이 바로 달라집니다. ${d.asksOpen}가지가 남았습니다.` : '다 고르셨습니다. 언제든 바꾸실 수 있습니다.' }, { t: 'picks', rows }, ...(part ? [{ t: 'alerts', rows: [{ text: `${d.asksN}가지 가운데 ${d.asksFrom + 1}번째부터 ${end}번째까지입니다.`, act: 'asks.next' }] }] : [])] : [], acts };
}
/* 자료가 없는 달과, 달이 다 가기 전에 받으신 자료뿐인 달(part). 평균으로 채운 것이 맞는지, 쉬신 달인지 고르신다. 다 지난 달의 자료가 하나도 없으면 평균을 낼 수 없어 채우지 않는다. 신고서에 옮겨 적을 숫자는 평균으로 채우지 않으니 그것도 함께 말한다 */
function missOf(d, x) {
  const { miss, part = [] } = d.months, out = { blocks: [], acts: [] }, own = d.form ? ' 신고서에 옮겨 적을 숫자에는 이 평균을 넣지 않았습니다.' : '';
  if (part.length) {
    const [p] = part, month = monthOf(p.m), day = Number(p.day.slice(8)), gone = part.length > 1 ? `${monthsKo(part.map(v => v.m))} 매출 자료는 달이 다 가기 전에 받으신 것이라 남은 날에 파신 것이 장부에 없습니다.` : p.all ? `${month}월 매출 자료는 ${day}일에 받으신 것까지라 그 뒤에 파신 것이 장부에 없습니다.` : `${month}월 매출 자료 가운데 ${day}일에 받으신 것이 있어 그 뒤에 파신 것이 빠졌을 수 있습니다.`;
    out.blocks.push({ t: 'alerts', rows: [{ text: gone + (d.grown ? ` 모자란 만큼은 다른 달의 평균으로 채웠습니다.${miss.length ? '' : own}` : ''), act: 'part.files' }] }); out.acts.push(x.files('파일 넣기', { block: true, quiet: true, id: 'part.files' }));
  }
  if (miss.length) { out.blocks.push({ t: 'choice', show: true, label: `${monthsKo(miss)} 자료가 없어${d.grown ? ` 다른 달의 평균으로 채웠습니다.${own}` : ', 넣어 주신 달만으로 계산했습니다. 한 해의 세금은 이보다 많을 수 있습니다.'}`, acts: ['miss.files', 'miss.rest'] }); out.acts.push(x.files('파일 넣기', { block: true, quiet: true, id: 'miss.files', on: false }), x.inner('miss.rest', '장사를 쉬었습니다', 'do', { do: 'rest', year: d.year, on: true }, { on: false })); }
  if (d.rest.length) { out.blocks.push({ t: 'alerts', rows: [{ text: `${monthsKo(d.rest)} 장사를 쉬신 것으로 계산했습니다.`, act: 'rest.off' }] }); out.acts.push(x.inner('rest.off', '쉬지 않았습니다', 'do', { do: 'rest', year: d.year, on: false })); }
  return out;
}

/* ── 적어 주시는 것 ── */
function peopleKo(p) {
  return [p.spouse === 1 ? '배우자' : '', p.kin ? `부양가족 ${p.kin}명` : '', p.kids ? `자녀 ${p.kids}명` : '', p.born ? '새로 태어난 아이' : '', p.old ? `70세 이상 ${p.old}명` : '', p.disabled ? `장애인 ${p.disabled}명` : '', { parent: '한부모', wife: '부녀자' }[p.lone] || ''].filter(Boolean).join(', ') || '사장님 한 분';
}
function moreList(d, x) {
  const { save, more, calc } = d, yellow = d.trade === 'rent' ? 0 : save.yellow || 0, rows = [], acts = [], form = (id, label, name, extra) => { acts.push(x.open(id, label, { form: name }, { block: true, ...extra })); return id; };
  const heads = sumOf(d.cuts.filter(([k]) => FAMILY.includes(k))), put = [yellow ? '노란우산' : '', save.saving ? '연금저축' : '', save.irp ? 'IRP' : ''].filter(Boolean).join(', ');
  if (!calc.job) {
    const had = d.before ? peopleKo(d.before) : '', say = d.people ? peopleKo(d.people) : had ? `${agoKo(d)}에는 ${had}${x.tail(had, '으로', '로')} 적으셨습니다. ${thisKo(d)}의 나이와 소득에 맞는지 보고 적어 주세요.` : `배우자와 부모님, 자녀를 적으시면 ${d.one >= 1000 ? `한 분마다 세금이 ${x.about(d.one)} 줄어듭니다` : '그만큼 뺍니다'}.`;
    rows.push({ name: '가족 공제', line: say, text: x.won(heads), act: form('people', d.people ? '고치기' : '적기', 'people') });
  }
  rows.push({ name: d.trade === 'rent' ? '연금' : '노란우산과 연금', line: put || `${d.here ? '올해' : `${d.year}년에`} 넣으신 돈이 있으면 적어 주세요.`, text: put ? x.won(yellow + (save.saving || 0) + (save.irp || 0)) : '', act: form('save', put ? '고치기' : '적기', 'save') });
  const told = [more.salary !== undefined ? '직장 소득' : '', more.held ? '떼인 세금' : '', more.loss ? '지난 손해' : '', more.prepay ?? d.foundPrepay ? '중간예납' : '', more.past !== undefined ? `${agoKo(d)}에 번 돈` : '', more.stock || more.opening ? '남은 상품' : ''].filter(Boolean).join(', ');
  rows.push({ name: '다른 소득과 낸 세금', line: told || `직장 월급이나 거래처가 떼고 보낸 ${heldKo(d)} 세금이 있으면 적어 주세요.`, text: calc.paid ? x.won(calc.paid) : '', act: form('more', told ? '고치기' : '적기', 'more') });
  if (d.simple !== false || d.rate) rows.push({ name: '단순경비율로 견주기', line: d.simple === false ? `적어 두신 ${d.rate / 10}%는 지금은 쓰실 수 없는 비율입니다.` : d.rate ? `홈택스 안내문의 ${d.rate / 10}%${d.guess < 0 ? '로 계산하면 돌려받을 금액' : ''}` : '홈택스 신고 안내문에 적힌 비율을 적으시면 장부와 견줘 드립니다.', text: d.guess === null ? '' : x.won(Math.abs(d.guess)), act: form('rate', d.rate ? '고치기' : '적기', 'rate') });
  return { block: { t: 'list', title: '적으시면 달라지는 것', side: '아는 것만 적으셔도 됩니다', rows }, acts };
}
const TRADES = Object.freeze([['', '고르기'], ['sell', '도매, 소매, 농림어업'], ['make', '음식점, 숙박, 제조, 건설, 운수, 출판과 영상, 정보통신'], ['help', '전문 서비스, 디자인, 사진, 광고, 장비 대여, 교육, 보건, 예술, 미용과 수리'], ['solo', '혼자 하는 예술, 체육, 보험 모집: 작가, 화가, 배우, 감독, 선수, 코치, 보험설계사'], ['rent', '부동산 임대'], ['pro', '전문 자격으로 하는 일: 의사, 변호사, 세무사, 노무사, 건축사'], ['drug', '약국']]);
/* 팔 물건을 쌓아 두지 않는 일 */
const NO_GOODS = Object.freeze(['help', 'solo', 'rent', 'pro']);
const OFFS = Object.freeze([0, 10, 20, 25, 30, 50, 60, 70, 75, 100]);
const pickBlock = (d, ui, x) => ({ t: 'fields', id: 'shop', fields: [
  { key: x.field('trade'), label: '업종', side: '신고 방법과 가산세가 달라집니다', value: ui.fields[x.field('trade')] ?? d.trade, options: TRADES.map(([value, label]) => ({ value, label })) },
  { key: x.field('relief'), label: '세액감면', side: '홈택스 안내문이나 세무사님께 확인하신 비율', value: ui.fields[x.field('relief')] ?? String(d.relief), options: OFFS.map(v => ({ value: String(v), label: v ? `${v}%` : '없음' })) },
  ...(d.calc.tight ? [{ key: x.field('fewer'), label: `${agoKo(d)}보다 줄어든 직원`, side: '감면의 한도가 달라집니다', value: ui.fields[x.field('fewer')] ?? String(d.fewer), options: Array.from({ length: 21 }, (_, n) => ({ value: String(n), label: n ? `${n}명` : '없음' })) }] : [])] });

/* ── 계산한 차례와 신고서의 칸 ── */
function tableOf(d, x) {
  const { calc, sums } = d, minus = n => (n ? '-' : '') + x.won(n), spent = d.byRate ? sums.income - calc.profit : sums.cost;
  return { t: 'table', title: '이렇게 계산했습니다', side: '낼 금액은 10원 미만을 버립니다', rows: [['수입금액', x.won(sums.income)], ['필요경비', minus(spent)], [calc.profit < 0 ? '손해' : '소득금액', x.won(Math.abs(calc.profit))], ...(calc.used ? [['지난 손해(이월결손금)', minus(calc.used)]] : []), ...d.cuts.map(([k, g]) => [`${k} 공제`.replace('공제 공제', '공제'), minus(g)]), ['과세표준', x.won(calc.base)],
    ...(calc.job ? [['직장의 과세표준을 더하면', x.won(calc.all)]] : []), [calc.job ? '가게 때문에 늘어난 산출세액' : '산출세액', x.won(calc.gross)], ...(calc.lift ? [['최저한세로 더한 세금', x.won(calc.lift)]] : []), ...(calc.spared ? [[`세액감면 ${d.relief}%`, minus(calc.spared)]] : []), ...d.credits.map(([k, g]) => [k.endsWith('공제') ? k : `${k} 세액공제`, minus(g)]), ['결정세액', x.won(calc.decided)], ...calc.fines.map(([k, g]) => [k, x.won(g)]),
    ['개인지방소득세', x.won(calc.local)], ...(calc.paid ? [['이미 내신 세금', minus(calc.paid)]] : []), ...(calc.coming ? [['11월에 먼저 낼 중간예납', minus(calc.coming)]] : []), [d.n < 0 ? '돌려받을 세금' : '낼 세금', x.won(Math.abs(d.n)), true]] };
}
const cellOf = (name, g) => `${name}:${g}`;
function cellsOf(d, ui, x) {
  if (!d.form || d.byRate) return { blocks: d.byRate ? [{ t: 'say', text: '단순경비율로 신고하시면 홈택스가 비용을 대신 계산해 줍니다. 수입금액만 맞는지 보시면 됩니다.' }] : [], acts: [] };
  // 복사한 뒤에 답을 고치시면 칸이 늘거나 줄고 금액이 바뀐다. 표시는 차례가 아니라 칸의 이름과 금액을 따라간다
  const done = ui.mem.cells?.year === d.year ? ui.mem.cells.list : [];
  return { blocks: [{ t: 'cells', title: '신고서에 옮겨 적을 숫자', side: '단추를 누르면 금액이 복사됩니다', cols: ['신고서 칸 이름', '', '금액'], rows: d.form.rows.map(([name, g, sum], i) => ({ name, x: '', y: x.num(g), act: 'cell.' + i, done: done.includes(cellOf(name, g)), ...(sum ? { sum: true } : {}) })) }],
    acts: d.form.rows.map(([name, g], i) => x.inner('cell.' + i, `${name} 복사`, 'copy', { ui: 'cell', at: cellOf(name, g), year: d.year, text: String(g) })) };
}
const packAct = (d, x, more = {}) => x.act('pack', '신고 자료 파일 만들기', 'do', { do: 'pack', year: d.year }, more), pageAct = (x, label = '자세히 보기', more = {}) => x.open('page', label, { page: true }, more);
const wetaxRow = (d, x) => ({ text: `개인지방소득세${d.b ? ` ${x.won(Math.abs(d.b))}은` : '는'} 위택스에서 따로 신고${d.b > 0 ? '하고 냅니다' : d.b < 0 ? '하고 돌려받습니다' : '합니다'}.${d.stage === 'late' ? '' : ' 기한은 같습니다.'}`, act: x.wetax('위택스 열기', { block: true, quiet: true }) });
/* 무엇으로 센 금액인지 */
const basisOf = (d, x) => (d.months.left && d.grown ? '지금까지의 장부에 나머지 달을 평균으로 더해 한 해로 어림했습니다.' : `${d.year}년 장부로 계산했습니다.`) + (d.grown && d.soFar !== null && d.soFar !== d.n ? ` ${d.months.left ? '지금까지의 장부로만' : d.months.part?.length ? '들어온 자료로만' : '자료가 있는 달로만'} 계산하면 ${d.soFar < 0 ? `${x.won(-d.soFar)}을 돌려받습니다` : `${x.won(d.soFar)}입니다`}.` : '');

/* ── 「오늘」의 줄 ── */
function seeRow(s, d, ui, x) {
  if (!d.show || Math.abs(d.n) < 10000) return null;
  const b = barsOf(d, x), miss = missOf(d, x), told = toldOf(s, d, x).slice(0, 3), word = d.n > 0 ? '낼 종합소득세' : '돌려받을 종합소득세';
  return x.item('see', { rank: 188.5, title: `${when(d)}에 ${word} ${x.about(Math.abs(d.n))}`, line: d.grown ? '지금까지의 장부로 한 해를 어림한 예상 금액입니다.' : `${d.year}년 장부로 계산한 예상 금액입니다.`, fp: [d.year, d.n], head: headOf(d), lead: '', blocks: [bigOf(d, x), b.block, ...miss.blocks, alertsOf(told)], note: NOTE,
    acts: [x.act('seen', '확인했어요', 'do', { do: 'seen', year: d.year, due: d.n }, { go: true, ends: true }), pageAct(x, '줄일 수 있는 것 보기'), ...b.acts, ...miss.acts, ...actsOf(told)] });
}
/* 기한이 지나면 가산세를 얼마나 덜어 주는지. 금액에는 이미 넣어 계산했다 */
const lateKo = d => `늦은 신고와 늦게 내신 날만큼의 가산세를 더한 금액입니다. ${d.late?.days <= 7 ? '기한 뒤 일주일 안에 신고하시면 소득세의 늦은 신고 가산세를 4분의 3 덜어 주고, 한 달 안이면 절반을 덜어 줍니다.' : '기한 뒤 한 달 안에 신고하시면 늦은 신고 가산세를 절반 덜어 줍니다.'}`;
function fileRow(s, d, ui, x) {
  const late = d.stage === 'late', told = [...(late ? [{ text: d.late?.slowed ? lateKo(d) : '기한 뒤에도 한 달 안에 신고하시면 늦은 신고에 붙는 가산세를 절반 덜어 줍니다.' }] : []), wetaxRow(d, x), ...toldOf(s, d, x).slice(0, 3)], miss = missOf(d, x), c = cellsOf(d, ui, x), opened = ui.mem.opened === d.year;
  // 늦은 뒤에는 날마다 금액이 조금씩 커진다. 넘겨 두신 줄이 그 때문에 날마다 다시 서지 않게 가산세를 뺀 금액으로 본다
  return x.item('file', { rank: late ? 36 : 185, title: late ? '종합소득세 신고 기한이 지났습니다' : '종합소득세 신고하기', line: late ? '이미 신고하셨으면 「신고했어요」를 눌러 주세요.' : d.n > 0 ? `지금 예상은 ${x.won(d.n)}입니다.` : `${x.dayKo(d.due)}까지 신고합니다.`, meta: late ? '기한 지남' : d.days ? `${d.days}일 남음` : '오늘까지', fp: [d.year, late ? d.calc.decided : d.n, late], head: headOf(d),
    lead: d.n > 0 ? '한 해 동안 번 돈의 세금입니다. 직접 신고하셔도 되고, 세무사님께 맡기셔도 됩니다.' : d.n < 0 ? '미리 내신 세금이 더 많습니다. 신고하셔야 돌려받습니다.' : '낼 세금이 없어도 신고는 하셔야 합니다.',
    blocks: [bigOf(d, x), ...miss.blocks, alertsOf(told), ...c.blocks], note: '예상 금액입니다. 홈택스가 미리 채워 둔 숫자와 다르면, 내시기 전에 장부에서 그 거래부터 확인해 주세요.',
    acts: [x.act('hometax', opened ? '홈택스 다시 열기' : '홈택스 열기', 'open', { ui: 'hometax', year: d.year }, { go: !opened }), x.act('filed', '신고했어요', 'do', { do: 'filed', year: d.year }, { ends: true, go: opened }), packAct(d, x), pageAct(x), ...miss.acts, ...actsOf(told), ...c.acts] });
}
function preRow(d, x) {
  const p = d.pre;
  return x.item('pre', { rank: 185, title: `종합소득세 중간예납 ${p.sure ? x.won(p.g) : x.about(p.g)} 내기`, line: '지난해 소득세의 절반을 먼저 냅니다.', meta: p.days ? `${p.days}일 남음` : '오늘까지', fp: [p.year, p.g], head: '종합소득세 중간예납 내기', lead: '세무서에서 고지서가 옵니다. 지금 내신 금액은 내년 5월에 낼 세금에서 그대로 빠집니다.',
    blocks: [{ t: 'big', id: 'pre', n: p.g, unit: '원', lines: [p.days ? `${x.dayKo(p.date)}까지, ${p.days}일 남았습니다` : `오늘 ${x.dayKo(p.date)}까지입니다`] }, ...(p.sure ? [] : [{ t: 'say', text: '지난해 신고하신 금액을 몰라 장부로 계산한 예상 금액입니다. 고지서의 금액과 다르면 고지서대로 내세요.' }]), { t: 'say', text: '올해 벌이가 지난해보다 크게 줄었으면 줄어든 만큼 신고하고 덜 내실 수도 있습니다. 세무서나 세무사님께 여쭤 보세요.' }], note: '',
    acts: [x.hometax('홈택스 열기', { go: true }), x.act('paid', '냈어요', 'do', { do: 'paid', year: p.year, ...(p.sure ? { g: p.g } : {}) }, { ends: true }), x.open('prefix', p.sure ? '다른 금액을 냈어요' : '낸 금액 적기', { form: 'paid' })] });
}

/* ── 적는 칸 ── */
const pick = (n, first, unit = '명') => [['0', first], ...Array.from({ length: n }, (_, i) => [String(i + 1), `${i + 1}${unit}`])], int = v => (/^\d{1,2}$/.test(String(v ?? '')) ? Number(v) : 0);
/* 금액 칸. 비워 두시면 none이고, 숫자가 아니면 null이다. both: 앞에 빼기를 붙인 금액(돌려받은 것)도 받는다 */
const cash = (v, none, both = false) => { const t = String(v ?? '').replace(/[\s,원₩]/g, '').replace(/^[−–]/, '-'), back = both && t.startsWith('-'), n = back ? t.slice(1) : t; return !t ? none : /^\d{1,11}$/.test(n) && Number(n) <= 1e10 ? (back ? -Number(n) || 0 : Number(n)) : null; };
const BAD = '금액은 숫자로만 적어 주세요.', none = { title: '종합소득세', lead: '아직 이 장부로 계산할 거래가 없습니다. 파일을 먼저 넣어 주세요.', go: '닫기', fields: [] };
const of = s => (s.parts?.income?.on ? s.parts.income : null), novOf = s => s.parts?.income?.pre?.year || of(s)?.year || '', num = n => Number(n).toLocaleString('ko-KR'), shown = n => (n ? num(n) : '');
/* 고르신 것이 지금의 가족과 맞을 때만 남긴다. 한부모는 배우자 없이 아이가 있어야 하고, 부녀자는 배우자나 부양가족이 있어야 한다 */
const loneOf = (lone, spouse, kin) => (lone === 'parent' && !spouse && kin || lone === 'wife' && (spouse || kin) ? lone : '');
const FORMS = {
  people: {
    form(s, v) {
      const d = of(s); if (!d) return none;
      const p = d.people || { ...obj(d.before), born: 0 }, val = (k, now) => (v[k] === undefined ? now : v[k]), spouse = int(val('spouse', String(p.spouse || 0))), kin = int(val('kin', String(p.kin || 0))), all = 1 + (spouse === 1 ? 1 : 0) + kin, cap = (n, max) => String(Math.min(n || 0, max));
      return { title: '가족 공제 적기', go: '적기', lead: `함께 생계를 꾸리는 가족 가운데 한 해 소득이 ${num(d.limit.income / 1e4)}만 원 이하인 분만 넣습니다. 월급만 받으시면 ${num(d.limit.salary / 1e4)}만 원까지입니다. 부모님은 60세부터, 자녀는 20세까지이고, 장애인이면 나이를 보지 않습니다.${!d.people && d.before ? ` ${agoKo(d)}에 적으신 것을 채워 두었으니, 달라진 것만 고쳐 주세요.` : ''}`,
        tell: () => (d.one >= 1000 ? `한 분마다 세금이 ${d.one >= 1e4 ? `약 ${num(Math.round(d.one / 1e4))}만 원` : num(d.one) + '원'} 줄어듭니다.` : ''),
        fields: [{ key: 'spouse', label: '배우자', value: String(p.spouse || 0), options: [['0', '없음'], ['1', '있고, 소득이 없거나 적음'], ['2', '있고, 소득이 있음']] }, { key: 'kin', label: '배우자를 뺀 부양가족', value: String(Math.min(p.kin || 0, 10)), options: pick(10, '없음') },
          ...(kin ? [{ key: 'kids', label: `그 가운데 ${d.kidAge}세에서 20세까지의 자녀`, value: cap(p.kids, kin), options: pick(kin, '없음') }, ...(d.bornOn ? [{ key: 'born', label: `${d.year}년에 태어나거나 입양한 아이`, value: String(p.born || 0), options: [['0', '없음'], ['1', '첫째'], ['2', '둘째'], ['3', '셋째나 그 뒤']] }] : [])] : []),
          { key: 'old', label: '70세 이상이신 분(사장님도 넣어서)', value: cap(p.old, all), options: pick(all, '없음') }, { key: 'disabled', label: '장애인이신 분(사장님도 넣어서)', value: cap(p.disabled, all), options: pick(all, '없음') },
          { key: 'lone', label: '해당하시는 것', value: loneOf(p.lone, spouse, kin), options: [['', '없음'], ...(!spouse && kin ? [['parent', '배우자 없이 자녀를 키우고 있음']] : []), ...(spouse || kin ? [['wife', spouse ? '여성이고, 배우자가 있음' : '여성이고, 가족을 부양하는 세대주']] : [])] }] };
    },
    take(v, s) {
      const d = of(s); if (!d) return { fail: none.lead };
      const kin = int(v.kin), spouse = Math.min(2, int(v.spouse)), all = 1 + (spouse === 1 ? 1 : 0) + kin, up = (k, max) => Math.min(int(v[k]), max);
      return { do: 'people', year: d.year, spouse, kin, kids: up('kids', kin), born: kin && d.bornOn ? up('born', 3) : 0, old: up('old', all), disabled: up('disabled', all), lone: loneOf(v.lone, spouse, kin) };
    },
  },
  save: {
    form(s) {
      const d = of(s); if (!d) return none; const p = d.save, rent = d.trade === 'rent';
      return { title: rent ? '연금 적기' : '노란우산과 연금 적기', go: '적기', lead: `${d.year}년에 이미 넣으신 돈만 적어 주세요. 은행이나 증권사${rent ? '의' : ', 노란우산 누리집의'} 납입 증명서에 한 해 금액이 적혀 있습니다. 건물이나 방을 빌려주고 버신 돈에는 노란우산 공제가 없습니다.`, tell: v => (!rent && cash(v.yellow, 0) > d.calc.cap ? `노란우산은 번 돈에 따라 ${num(d.calc.cap / 1e4)}만 원까지만 빼 줍니다.` : ''),
        fields: [...(rent ? [] : [{ key: 'yellow', label: '노란우산', value: shown(p.yellow), max: 14, num: true, unit: '원' }]), { key: 'saving', label: '연금저축', value: shown(p.saving), max: 14, num: true, unit: '원' }, { key: 'irp', label: 'IRP', value: shown(p.irp), max: 14, num: true, unit: '원' }] };
    },
    take(v, s) { const d = of(s), g = ['yellow', 'saving', 'irp'].map(k => (k === 'yellow' && d?.trade === 'rent' ? d.save.yellow || 0 : cash(v[k], 0))); return !d ? { fail: none.lead } : g.includes(null) ? { fail: BAD } : { do: 'save', year: d.year, yellow: g[0], saving: g[1], irp: g[2] }; },
  },
  more: {
    form(s, v) {
      const d = of(s); if (!d) return none; const p = d.more, job = (v.job ?? (p.salary === undefined ? '0' : '1')) === '1', goods = d.goods > 0 && !NO_GOODS.includes(d.trade), may = n => (n === undefined ? '' : num(n));
      const money = (key, label, value, hint = '') => ({ key, label, value, hint, max: 14, num: true, unit: '원' });
      return { title: '다른 소득과 낸 세금 적기', go: '적기', lead: `해당하는 것만 적어 주세요. 비워 두신 칸은 없는 것으로 봅니다.${job && d.here ? ' 올해 연말정산 전이면 지난해 영수증의 금액으로 적어 두셔도 됩니다.' : ''}`,
        fields: [{ key: 'job', label: '직장에서도 월급을 받으시나요', value: job ? '1' : '0', options: [['0', '아니요'], ['1', '네']] }, ...(job ? [money('salary', '연말정산 영수증의 과세표준', may(p.salary), '원천징수영수증에 적힌 종합소득 과세표준'), ...(d.relief || d.calc.rough || p.earned !== undefined ? [money('earned', '연말정산 영수증의 근로소득금액', may(p.earned), '가게 몫의 세금을 나눠 계산할 때 씁니다')] : [])] : []),
          money('held', `거래처가 떼고 보낸 ${heldKo(d)} 세금`, shown(p.held)), ...(d.trade === 'solo' && !d.foundPrepay && p.prepay === undefined ? [] : [money('prepay', `${d.year}년 11월에 낸 중간예납`, p.guess ? '' : may(p.prepay), d.foundPrepay ? `통장에서 찾은 금액 ${num(d.foundPrepay)}` : d.calc.midGuess ? `예상 금액 ${num(d.calc.midGuess)}` : '')]), money('loss', `${agoKo(d)}까지 장부로 신고한 손해`, shown(p.loss), '이월결손금'),
          ...(d.asksPast ? [money('past', `${Number(d.year) - 1}년에 번 돈`, may(p.past), '매출과 지원금을 더한 금액')] : []), ...(goods ? [money('opening', '연초에 있던 상품의 산 값', shown(d.opening)), money('stock', '연말에 남은 상품의 산 값', shown(p.stock))] : [])] };
    },
    take(v, s) {
      const d = of(s); if (!d) return { fail: none.lead };
      const job = v.job === '1', keep = (k, was, none) => (v[k] === undefined ? was : cash(v[k], none));
      const g = { salary: job ? cash(v.salary, undefined) : undefined, earned: job ? keep('earned', d.more.earned) : undefined, held: cash(v.held, 0), prepay: cash(v.prepay, undefined), loss: cash(v.loss, 0), past: d.asksPast ? cash(v.past, undefined) : d.more.past, stock: keep('stock', d.more.stock || 0, 0), opening: keep('opening', d.more.opening, 0) };
      if (Object.values(g).includes(null)) return { fail: BAD };
      if (job && g.salary === undefined) return { fail: '연말정산 영수증의 과세표준을 적어 주세요. 모르시면 「아니요」로 두시고 나중에 적으셔도 됩니다.' };
      return { do: 'more', year: d.year, ...Object.fromEntries(Object.entries(g).filter(([, x]) => x !== undefined)) };
    },
  },
  rate: {
    form(s) { const d = of(s); if (!d) return none; return { title: '단순경비율로 견주기', go: '견주기', lead: '5월에 홈택스의 「신고 도움 서비스」를 여시면 우리 가게의 단순경비율이 적혀 있습니다. 번 돈이 적거나 그해에 문을 연 가게만 쓸 수 있습니다.', fields: [{ key: 'rate', label: '단순경비율', value: d.rate ? String(d.rate / 10) : '', hint: '64.1', max: 5, num: true, unit: '%' }] }; },
    take(v, s) { const d = of(s), t = String(v.rate ?? '').replace(/[\s%]/g, ''); return !d ? { fail: none.lead } : t && !/^\d{1,2}(?:\.\d)?$/.test(t) ? { fail: '비율은 64.1처럼 적어 주세요.' } : { do: 'rate', year: d.year, rate: Math.round(Number(t || 0) * 10) }; },
  },
  paid: {
    form(s) { const d = s.parts?.income, year = novOf(s); if (!year) return none; return { title: '중간예납 적기', go: '적기', lead: '11월에 내신 금액을 적어 주세요. 5월에 낼 세금에서 그만큼 뺍니다. 내지 않으셨으면 0이라고 적어 주세요.', fields: [{ key: 'g', label: '내신 금액', value: shown(d.pre ? (d.pre.sure ? d.pre.g : 0) : d.more?.guess ? d.foundPrepay : d.more?.prepay ?? d.foundPrepay), hint: d.pre && !d.pre.sure ? `예상 금액 ${num(d.pre.g)}` : d.calc?.midGuess ? `예상 금액 ${num(d.calc.midGuess)}` : '', max: 14, num: true, unit: '원' }] }; },
    take(v, s) { const year = novOf(s), g = cash(v.g, null); return !year ? { fail: none.lead } : g === null ? { fail: BAD } : { do: 'paid', year, g }; },
  },
  filed: {
    form(s, v, id) { const f = s.parts?.income?.last?.year === id ? s.parts.income.last : null, may = n => (f && !f.guess ? num(n) : ''); return { title: `${/^20\d\d$/.test(id) ? `${id}년 종합소득세 ` : ''}신고 금액 적기`, go: '적기', lead: `신고서에 적힌 납부할 세액을 적어 주세요. 돌려받으셨으면 앞에 빼기(-)를 붙여 주세요.${s.parts?.income?.trade === 'solo' ? '' : ' 11월에 낼 중간예납을 이 금액으로 계산합니다.'}${f?.guess ? ` 지금은 예상 금액 ${num(f.a)}원과 ${num(f.b)}원으로 적혀 있습니다.` : ''}`, fields: [{ key: 'a', label: '소득세', value: may(f?.a), max: 14, num: true, unit: '원' }, { key: 'b', label: '개인지방소득세', value: may(f?.b), max: 14, num: true, unit: '원' }] }; },
    take(v, s, id) { const a = cash(v.a, null, true), b = cash(v.b, null, true); return a === null || b === null ? { fail: BAD } : /^20\d\d$/.test(id) ? { do: 'filed', year: id, a, b } : { fail: '다시 눌러 주세요.' }; },
  },
};

/* 고르신 감면이 금액에 들지 않은 까닭 */
const IDLE = { late: '기한이 지난 뒤에 신고하시면 감면을 받지 못해, 낼 세금은 그대로입니다.', earned: '직장의 근로소득금액을 적어 주시면 그때 계산에 넣습니다.', none: '지금은 감면할 세금이 없어 낼 세금은 그대로입니다.' };
/* 적기 전과 뒤에 낼 돈이 얼마나 달라졌는지 */
const cutKo = (text, r, x) => { const g = Math.abs(r.cut || 0); return g < 10 ? text : `${text} 낼 세금이 ${x.about(g)} ${r.cut > 0 ? '줄었습니다' : '늘었습니다'}.`; };
/* 지난해 신고. 기한에서 한 달이 지나 올해를 보이는 동안에도, 하셨는지 모르면 여쭙는다. 아직이시면 오늘 신고하실 때의 금액을 알려 드린다 */
function openOf(d, x) {
  const y = d.open, n = d.years[y].due + d.years[y].local;
  return { block: { t: 'list', title: `${y}년 종합소득세`, rows: [{ name: '신고하셨나요', line: `하셨으면 신고서의 금액을 적어 주세요. ${n > 0 ? '아직이시면 오늘 신고하고 내실 때 가산세까지 이만큼입니다.' : '아직이시면 늦게라도 신고하셔야 합니다.'}`, text: n > 0 ? x.won(n) : '', acts: ['open.fix', 'open.done'] }] },
    acts: [x.open('open.fix', '신고한 금액 적기', { form: 'filed', id: y }, { block: true }), x.inner('open.done', '신고했어요', 'do', { do: 'filed', year: y })] };
}
/* 기한이 지난 해의 세금을 내신 것이 통장에 보일 때의 판. 다 내신 금액이면 그대로 적고, 나눠 내셨거나 지방소득세가 보이지 않으면 신고서의 금액을 여쭙는다. 적으시면 올해의 예상으로 넘어간다 */
const paidPage = (p, d, x) => ({ label: '종합소득세', head: p.all ? `${d.year}년 종합소득세를 내셨습니다` : `${d.year}년 종합소득세, 얼마로 신고하셨나요`, lead: p.all ? '「신고했어요」를 누르시면 이 금액으로 적고 올해 세금을 이어서 계산합니다.' : `신고서의 금액을 적어 주시면 ${d.trade === 'solo' ? '' : '11월에 낼 중간예납까지 정확해지고, '}올해 세금을 이어서 계산합니다.`, note: '',
  blocks: [{ t: 'big', id: 'income', n: p.a + p.b, unit: '원', lines: [`${x.dayKo(p.date)}에 통장에서 나간 것을 보았습니다`, twoKo(p.a, p.b, x)] }, ...(p.b ? [] : [{ t: 'alerts', rows: [{ text: '지방소득세를 내신 것은 통장에 보이지 않습니다. 위택스에서 따로 신고하고 냅니다.' }] }])],
  acts: [x.act('filed', '신고했어요', 'do', { do: 'filed', year: d.year, ...(p.all ? { a: p.a, b: p.b } : {}) }, { go: p.all }), x.open('paidfix', p.all ? '다른 금액으로 신고했어요' : '신고한 금액 적기', { form: 'filed', id: d.year }, { go: !p.all })] });
/* 신고하신 지난해. 금액을 고치거나 신고 전으로 돌리신다. 신고하신 금액을 적지 않으셨으면 예상 금액이라고 말한다. 중간예납이 없는 일이면 그 말은 하지 않는다 */
const lastOf = (l, d, x) => ({ block: { t: 'list', title: `${l.year}년 종합소득세`, rows: [{ name: '신고하셨습니다', line: l.guess ? `${l.a + l.b < 0 ? '돌려받을 ' : ''}예상 금액으로 적어 두었습니다. 신고서의 금액을 적어 주시면 ${d.trade === 'solo' ? '그 금액으로 고칩니다' : '11월에 낼 중간예납이 정확해집니다'}.` : twoKo(l.a, l.b, x), text: x.won(Math.abs(l.a + l.b)), acts: ['last.fix', 'last.off'], done: true }] }, acts: [x.open('last.fix', l.guess ? '신고한 금액 적기' : '금액 고치기', { form: 'filed', id: l.year }, { block: true }), x.inner('last.off', '신고 전으로 돌리기', 'do', { do: 'unfile', year: l.year })] });

export const part = {
  key: 'income', name: '종합소득세',
  rows(s, ui, x) {
    const d = s.parts?.income; if (!d) return [];
    return [d.on && ['file', 'late'].includes(d.stage) && !paidOf(s, d) ? fileRow(s, d, ui, x) : null, d.pre ? preRow(d, x) : null, d.on && d.stage === 'plan' ? seeRow(s, d, ui, x) : null];
  },
  page(s, ui, x) {
    const d = s.parts?.income; if (!d) return null;
    const last = d.last ? lastOf(d.last, d, x) : d.open ? openOf(d, x) : null;
    if (!d.on) return last ? { label: '종합소득세', head: '종합소득세', lead: '올해 거래가 들어오면 내년 5월에 낼 세금을 미리 계산해 드립니다.', blocks: [last.block], note: d.last ? '' : NOTE, acts: last.acts } : null;
    const paid = paidOf(s, d); if (paid) return paidPage(paid, d, x);
    const file = d.stage !== 'plan', b = barsOf(d, x), told = [...(d.late?.slowed ? [{ text: lateKo(d) }] : []), ...(file ? [wetaxRow(d, x)] : []), ...toldOf(s, d, x, true)], miss = missOf(d, x), asks = asksOf(d, x), more = moreList(d, x), c = file ? cellsOf(d, ui, x) : { blocks: [], acts: [] };
    return { label: '종합소득세', head: headOf(d), lead: basisOf(d, x), note: NOTE,
      blocks: [bigOf(d, x), b.block, ...miss.blocks, alertsOf(told), ...asks.blocks, more.block, pickBlock(d, ui, x), ...c.blocks, tableOf(d, x), last?.block],
      acts: [...(file ? [x.act('hometax', '홈택스 열기', 'open', { ui: 'hometax', year: d.year }, { go: true }), x.act('filed', '신고했어요', 'do', { do: 'filed', year: d.year })] : []), packAct(d, x), ...b.acts, ...miss.acts, ...actsOf(told), ...asks.acts, ...more.acts, ...c.acts, ...(last?.acts || [])] };
  },
  /* 거래가 석 달이 안 되면 한 해 어림이 크게 흔들려 내 가게에서는 말하지 않는다 */
  shop(s, x) { const d = of(s); return d && !paidOf(s, d) && Math.abs(d.n) >= 10000 && (d.months.seen >= 3 || !d.here) ? [{ k: 'income', label: d.stage === 'late' ? `${d.year}년 종합소득세, 신고 기한 지남` : `${when(d)}에 ${d.n > 0 ? '낼' : '돌려받을'} 종합소득세`, text: `${x.won(Math.abs(d.n))} (예상)` }] : []; },
  say: {
    people: (p, r, x) => cutKo('가족 공제를 적었습니다.', r, x), save: (p, r, x) => cutKo('넣으신 돈을 적었습니다.', r, x), more: (p, r, x) => cutKo('적었습니다.', r, x), rate: (p, r, x) => cutKo(p.rate ? '단순경비율을 적었습니다.' : '단순경비율을 지웠습니다.', r, x),
    pick: (p, r, x) => cutKo({ shop: '가게 비용으로 넣었습니다.', mine: '개인 돈으로 두었습니다.', once: '한 번에 비용으로 넣었습니다.', spread: '다섯 해에 나눠 넣습니다.', pre: '중간예납으로 적었습니다.', other: '다른 세금으로 두었습니다.', easy: '건물주를 간이과세자로 적었습니다.', real: '건물주를 일반과세자로 적었습니다.' }[p.v], r, x),
    rest: (p, r, x) => cutKo(p.on ? '쉬신 달로 적었습니다.' : '쉬지 않은 달로 돌렸습니다.', r, x), seen: () => '장부는 계속 채워 두고, 금액이 많이 바뀌면 다시 알려 드립니다.',
    trade: p => (p.trade ? '업종을 적었습니다. 신고 방법과 가산세를 다시 계산했습니다.' : '업종을 비웠습니다.'), relief: (p, r, x) => (r.idle ? `세액감면 ${p.pct}%를 적었습니다. ${IDLE[r.idle]}` : cutKo(p.pct ? `세액감면 ${p.pct}%로 계산했습니다.` : '세액감면을 뺐습니다.', r, x)), fewer: (p, r, x) => cutKo(p.n ? `직원이 ${p.n}명 줄어든 것으로 계산했습니다.` : '줄어든 직원이 없는 것으로 계산했습니다.', r, x),
    filed: p => (p.a === undefined ? '신고하셨다고 적었습니다. 신고서의 금액은 장부의 종합소득세에서 적으시면 됩니다.' : '신고하신 금액을 적었습니다.'), unfile: () => '신고 전으로 돌렸습니다.', paid: (p, r) => (p.g === 0 ? '낼 중간예납이 없었다고 적었습니다.' : r.guess ? `중간예납을 냈다고 적었습니다. 금액은 예상인 ${num(r.guess)}원으로 두었으니, 고지서와 다르면 장부의 종합소득세에서 고쳐 주세요.` : '중간예납을 냈다고 적었습니다. 5월에 낼 세금에서 뺍니다.'),
    pack: (p, r) => ({ note: `파일 ${r.n}개를 만들${r.opened ? '고 그 폴더를 열었습니다' : '어 「내보내기」 폴더에 두었습니다'}. 세무사님께 드리시거나, 직접 신고하실 때 보고 적으시면 됩니다.` }),
  },
  pass: ['unfile', 'turn'],
  ui: {
    async cell(s, p, live, k) { const had = s.ui.mem.cells?.year === p.year ? s.ui.mem.cells.list : []; s.ui.mem.cells = { year: p.year, list: had.includes(p.at) ? had : [...had, p.at] }; k.copy(p.text); return { ok: true, say: '금액을 복사했습니다. 신고서의 그 칸에 붙여 넣으세요.' }; },
    async hometax(s, p, live, k) { const r = await k.ask({ do: 'hometax' }); if (!r) return null; if (r.ok !== true) return k.fail(r); if (!r.opened) return { ok: false, note: '브라우저를 열지 못했습니다. 주소창에 hometax.go.kr을 직접 적어 주세요.' }; s.ui.mem.opened = p.year; return { ok: true }; },
  },
  fields: { trade: v => (TRADES.some(([k]) => k === v) ? { do: 'trade', trade: v, tell: true } : null), relief: (v, s) => (of(s) && OFFS.includes(Number(v)) ? { do: 'relief', year: of(s).year, pct: Number(v), tell: true } : null), fewer: (v, s) => (of(s) && /^(?:1?\d|20)$/.test(v) ? { do: 'fewer', year: of(s).year, n: Number(v), tell: true } : null) },
  forms: FORMS,
};
