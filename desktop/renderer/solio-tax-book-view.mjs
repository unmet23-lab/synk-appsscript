/* 솔리오 「장부」 한 자리(2026-12-19). 왼쪽 달마다 손익, 가운데 거래 표, 오른쪽 고른 거래. 칸마다 따로 스크롤하고 아래 상태줄은 제자리다.
   buildBook은 DOM이 없는 장면이고, createTaxBookView는 그리기와 누름만 맡는다. 무엇을 할지는 조정기(solio-tax-ctl.mjs)가 정한다.
   갈래(solio-tax-part.mjs)가 판을 주면 왼쪽 맨 위에 볼 것이 서고, 판은 거래 표의 자리에 오늘 목록의 자세히와 같은 조각으로 선다.
   거래는 만 줄이 넘을 수 있어 보이는 줄만 그린다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { FILE_KO, won, dayKo, monthOf, dueWord, wageOf, wageHint, wagePct, amountOf, toward } from './solio-tax-today.mjs';
import { createBlocks } from './solio-today-list-view.mjs';

const num = n => (Math.round(Number(n) || 0) + 0).toLocaleString('ko-KR').replace('-', '−');
export const FILTERS = Object.freeze([['all', '모두'], ['in', '매출'], ['out', '가게 지출'], ['ded', '부가세 빼 주는 것'], ['ask', '확인할 것'], ['own', '개인']]);
/* 낼 부가세의 막대에서만 오는 거름 */
/* 날짜 칸이 따로 정하지 않았을 때 고르실 수 있는 첫 날 */
export const FIRST_DAY = '2015-01-01';
export const HIDDEN = Object.freeze({ slip: '카드와 현금영수증 매출', tax: '미리 낸 부가세', ruled: '앞서 정하신 대로 적은 것' });
/* 개인 돈인지와는 다른 물음 */
const ASIDE = ['dup', 'split', 'twice', 'zero'];
const MATCH = Object.freeze({
  all: () => true, in: r => r.io === 'in' && !r.own, out: r => r.io === 'out' && !r.own, ded: r => r.ded, ask: r => r.open, own: r => r.own,
  slip: r => r.io === 'in' && !r.own && !!r.slip, tax: r => !!r.prepaid, ruled: r => !!r.ruled,
});
const short = d => `${monthOf(d)}.${d.slice(8, 10)}`;
const CALC = Object.freeze({ fee: '카드로 판 금액과 통장에 들어온 금액의 차이를 카드 수수료로 적었습니다.' });

/* names: 갈래의 열쇠 → 「들어온 곳」에 설 이름 */
const kindKo = (x, names) => (x.part && names(x.part)) || FILE_KO[x.kind] || x.kind;
export const sourceOf = (r, names = () => '') => (r.raws.length || r.part ? [...new Set([...(r.part ? [names(r.part)] : []), ...r.raws.map(x => kindKo(x, names))])].filter(Boolean).join(', ') : r.mine ? '직접 적음' : r.pay ? '프리랜서 보수' : '솔리오가 계산');
/* 부가세 칸: 숫자면 [글, true], 낱말이면 [글, false] */
export function vatCell(r, free, simple = false) {
  if (free || r.own || r.io === 'move' || r.io === 'tax') return ['', false];
  // 간이과세자는 거래마다 부가세가 따로 있지 않다. 받은 돈은 한 해 합계로 셈하고, 쓴 돈은 0.5%를 뺀다
  if (simple && (r.io === 'in' ? r.vat : r.ded)) return r.io === 'in' ? ['', false] : [num(Math.round(r.g * .005)), true];
  if (r.io === 'in') return r.vat ? [num(r.vat), true] : [r.why || '없음', false];
  if (r.ded) return [num(r.vat), true];
  return [r.open ? '정하기 전' : r.why || '없음', false];
}
// 나간 돈은 앞에 빼기를 붙인다. 지출을 취소해 돌아온 돈은 빼기 없이 적는다
const signed = r => num(r.io === 'in' || (r.io === 'move' && /입금|돌려받은|매출/.test(r.cat + r.why)) ? r.g : 0 - r.g);

const halfOf = d => d.slice(0, 4) + (d.slice(5, 7) < '07' ? 1 : 2);
/* 겹친 파일에 적힌 값이 장부에 센 값과 다르면 그 파일의 값을 함께 보인다 */
const twinOf = (x, base) => [x.date !== base?.date ? dayKo(x.date) : '', x.g !== base?.g ? won(x.g) : ''].filter(Boolean).join(' ');
/* 세지 않은 까닭(why)을 풀어 쓴 말 */
const WHY = Object.freeze({
  '내 계좌끼리': '사장님 계좌끼리 옮긴 돈이라 매출과 지출에서 뺐습니다.', '이미 적은 카드 매출': '이미 적은 카드 매출이 통장에 들어온 것이라 매출로 두 번 세지 않았습니다.',
  '다른 파일에 이미 적은 매출': '다른 파일에 있는 같은 매출이라 한 번만 셌습니다.', '이미 적은 매출': '세금계산서나 현금영수증으로 이미 적은 매출이라 두 번 세지 않았습니다.', '세금계산서로 적은 매출': '세금계산서로 이미 적은 매출을 나눠 받은 돈이라 두 번 세지 않았습니다.',
  '건별로 이미 적은 매출': '합쳐서 적은 자료와 건별 자료에 함께 있어 한쪽만 셌습니다.', '더 큰 합계에 든 매출': '합쳐서 적은 자료가 더 커서 그쪽만 셌습니다. 이 거래도 거기에 들어 있습니다.',
  '카드 내역에 이미 적은 지출': '카드 내역으로 이미 적은 지출의 카드값이라 두 번 세지 않았습니다.', '건별로 이미 적은 지출': '건별로 이미 적은 지출이라 달마다 합친 금액은 세지 않았습니다.',
  '계산서로 이미 적은 지출': '세금계산서로 이미 적은 지출의 대금이라 두 번 세지 않았습니다.', '다른 합계와 겹칠 수 있어 큰 쪽만 셈': '같은 달의 지출을 합친 자료가 여럿이라 금액이 가장 큰 것만 셌습니다.', '취소한 결제': '세금계산서로 이미 센 지출을 결제했다가 취소한 것이라 세지 않았습니다.',
  '돌려받을 보증금': '나중에 돌려받으실 보증금이라 쓴 돈으로 세지 않았습니다.',
  '카드 내역이 오면 적을 지출': '카드값입니다. 사업용 카드 내역을 넣으시면 무엇에 썼는지 하나씩 적습니다.',
});
const UNSEEN = '읽은 금액 확인 전';
/* 통장에서 나간 돈을 맞춰 본 계산서. 아니면 사장님이 바로 아래에서 바로잡으신다 */
const duesOf = v => `${v.date === v.to ? `${dayKo(v.date)}에` : `${dayKo(v.date)}부터 ${dayKo(v.to)}까지`} 끊은 ${v.name}${v.many ? ' 등' : ''}의 세금계산서 ${v.n > 1 ? `${num(v.n)}장` : won(v.g)}`;
/* 고른 거래의 자세히 */
function detailOf(r, d, names = () => '', told = { text: '', acts: [] }) {
  const free = d.kind === 'free', simple = d.kind === 'simple', moved = r.io === 'move' || r.io === 'tax', bank = r.raws.find(x => x.kind === 'bank');
  const raws = r.raws.map((x, i) => ({ ...(x.fid && r.raws.findIndex(y => y.fid === x.fid) === i ? { fid: x.fid, file: x.file } : {}), name: kindKo(x, names), text: [x.file || (x.part ? `${dayKo(x.date)} ${x.name}` : ''), x.line ? `${num(x.line)}번째 줄` : '', x.twin ? (t => (t ? `이 파일에는 ${t}${toward(t)} 적혀 있습니다` : '같은 거래'))(twinOf(x, r.raws.slice(0, i).findLast(y => !y.twin))) : x.kind === 'bank' && r.got && !r.wait ? `${won(r.got)} ${r.pay || r.part ? '보냄' : '들어옴'}` : ''].filter(Boolean).join(', ') }));
  const from = r.part ? [r.say, told.text, bank ? '통장에서 나간 것까지 맞췄습니다.' : ''].filter(Boolean).join(' ') : r.calc ? CALC[r.calc] || '솔리오가 계산해 적었습니다.' : r.mine ? '직접 적으신 거래입니다.' : r.pay ? `세금${/%$/.test(r.why || '') ? ` ${r.why}를` : '을'} 떼고 ${won(r.got)}을 보낸 보수입니다.${bank ? ' 통장에서 나간 것까지 맞췄습니다.' : ''}`
    : r.cut ? `통장에서 나간 ${won(r.g + r.cut)} 가운데 ${won(r.cut)}은 ${r.dues ? `${duesOf(r.dues)}의 대금으로 보았습니다.` : '세금계산서로 이미 적은 지출의 대금입니다.'} 남은 ${won(r.g)}만 ${r.open ? '따로 여쭙니다' : '셌습니다'}.`
    : r.dues ? `${duesOf(r.dues)}의 대금으로 보아 두 번 세지 않았습니다.`
    : r.wait ? '카드 매출 자료가 아직 없어 통장에 들어온 돈으로 먼저 적었습니다. 자료가 오면 맞춰 봅니다.'
      : WHY[r.why]
        || (r.why === UNSEEN ? `처음 보는 모양의 파일에서 읽었습니다. 오늘 목록에서 읽은 금액이 맞다고 하시기 전에는 ${r.io === 'in' ? '부가세가 다 든 매출로 셉니다.' : r.io === 'move' ? '취소한 금액을 매출에서 빼지 않습니다.' : '부가세를 빼지 않습니다.'}`
          : r.raws.some((x, i) => x.twin && twinOf(x, r.raws.slice(0, i).findLast(y => !y.twin))) ? '여러 파일에 함께 있는 거래라 한 번만 셌습니다. 파일마다 적힌 날짜나 금액이 조금 다릅니다.' : raws.length > 1 ? `날짜와 금액이 맞아 한 거래로 합쳤습니다.${r.got && r.io === 'in' && r.got < r.g ? ' 통장에는 카드 수수료를 뺀 돈이 들어왔습니다.' : ''}` : r.ruled && r.own && !r.ask ? '같은 곳을 앞서 개인 돈으로 빼셔서 이것도 개인 돈으로 적었습니다.' : r.raws[0]?.part ? told.text || `${names(r.raws[0].part)}에만 있는 거래입니다.` : '이 파일에만 있는 거래입니다.') + (raws.length > 1 && told.text ? ` ${told.text}` : '');
  const vat = free || r.own || moved ? (r.prepaid ? '낼 부가세에서 이 금액을 뺐습니다.' : '') : r.io === 'in' ? (r.free || !r.vat ? '부가세가 붙지 않는 돈입니다.' : simple ? (r.g < 0 ? '취소한 매출이라 부가세를 계산할 금액에서 뺐습니다.' : '간이과세자는 받은 돈 전체로 부가세를 계산합니다.') : r.g < 0 ? `취소한 매출이라 낼 부가세에서 ${won(-r.vat)}을 뺐습니다.` : `받은 돈 가운데 ${won(r.vat)}이 부가세입니다.`)
    : r.ded ? (r.g < 0 ? `취소한 지출이라 앞서 뺀 ${simple ? '0.5%를' : `부가세 ${won(-r.vat)}을`} 낼 부가세에 도로 더했습니다.` : simple ? '낼 부가세에서 이 금액의 0.5%를 뺍니다.' : `낼 부가세에서 ${won(r.vat)}을 뺐습니다.`) : r.open ? '정하시기 전까지는 빼지 않고 셉니다.' : r.why === '승용차 비용' ? '승용차에 쓴 돈은 부가세를 빼 주지 않습니다. 쓴 돈으로는 셉니다.'
      : r.why === '접대비' ? '접대에 쓴 돈은 부가세를 빼 주지 않습니다. 쓴 돈으로는 셉니다.' : r.why === UNSEEN ? '읽은 금액을 확인하시기 전이라 부가세를 빼지 않았습니다. 쓴 돈으로는 셉니다.' : r.why === '영수증 없음' ? '세금계산서나 카드 영수증이 없어 부가세를 빼지 않았습니다. 쓴 돈으로는 셉니다.' : r.why ? `부가세를 빼 주지 않는 지출입니다(${r.why}).` : '부가세가 없는 지출입니다.';
  const q = r.ask ? d.asks[r.say] : null, cats = (d.cats[r.io === 'in' ? 'in' : 'out'] || []).filter(c => c !== '지원금' || r.aid);
  return { id: r.id, kicker: `${dayKo(r.date)}, ${r.own ? '개인' : r.cat}`, name: r.name, note: r.note, amount: signed(r), raws, more: r.many, from,
    ask: q ? { title: r.ruled ? '앞서 정하신 대로 적은 것' : r.pick ? '정하신 것' : '정해 주실 것', why: q.why, a: q.a, b: q.b, pick: r.pick, group: r.group, mark: r.mark, n: r.n || 1, only: !!r.only } : null,
    own: (!q || ASIDE.includes(q.type)) && !moved ? { a: ['shop', '가게'], b: ['own', '개인'], pick: r.own ? 'own' : 'shop' } : null,
    due: r.dues || r.apart ? { a: ['due', '계산서 대금'], b: ['apart', '따로 쓴 돈'], pick: r.apart ? 'apart' : 'due' } : null,
    vat, cat: !r.own && !moved ? { value: r.cat, options: [...new Set([r.cat, ...cats])] } : null, mine: !!r.mine, acts: told.acts };
}

/* 적으시던 글(v)을 칸에 채운다. 고르는 칸이 바뀌어 없어진 값은 처음 값으로 둔다. was: 그 칸만 손대지 않으셨으면 섰을 값. 적힌 것이 이와 다르면 손대신 칸이다.
   갈래는 고르신 것에 맞춰 칸을 지으며 그 고르신 것을 value로 되돌려 준다. 그것을 was로 보면 손대지 않으신 칸이 되니, 그 칸을 뺀 것으로 한 번 더 지어(make) 본다 */
export const filled = (fields, v, make) => (v ? fields.map(x => {
  if (typeof v[x.key] !== 'string' || x.options && !x.options.some(([o]) => o === v[x.key])) return x;
  const { [x.key]: value, ...rest } = v, bare = make?.(rest)?.find(y => y?.key === x.key) || x;
  return { ...x, value, was: bare.value || '', ...(x.key === 'sort' && v.mine ? { mine: true } : {}) };
}) : fields);
/* 적다가 다른 거래를 보러 가셨던 글은 다시 여실 때 그대로 채운다 */
const bookForm = (f, today, rate) => { const x = blankForm(f, today, rate); return x && { ...x, fields: filled(x.fields, f.v) }; };
/* 보수 금액 아래의 한 줄: 얼마를 떼고 얼마를 보내는지 */
const payTell = (v, rate) => { const n = amountOf(v.pay), w = wageOf(n, v.sort === 'keep' || v.sort === 'care' ? 3 : rate, v.sort); return !n ? '' : v.sort === 'care' && !w.all ? `뗄 소득세가 1,000원이 안 돼 ${won(n)}을 그대로 보냅니다.` : `세금 ${won(w.all)}을 떼고 ${won(w.send)}을 보냅니다.`; };
/* 적으신 일의 이름으로 미리 골라 두는 종류. 직접 고르신 뒤(mine)에는 바꾸지 않는다 */
const sortOf = work => wageHint(work) || 'plain';
const blankForm = (f, today, rate) => {
  if (f?.kind === 'pay') return { kind: 'pay', title: '프리랜서 보수 적기', rate, lead: `약속한 금액을 적으시면 ${wagePct(rate)}를 계산해 오늘 목록에 보낼 글까지 준비해 둡니다. ${rate < 3 ? '' : `2027년에 보내시는 돈부터는 ${wagePct(2)}로 내려갑니다. `}보험 모집, 방문판매, 음료 배달 판매, 의료보건 일은 그대로 ${wagePct(3)}입니다.`, go: '오늘 목록에 올리기', fail: f.fail || '', tell: v => payTell(v, rate),
    fields: [{ key: 'name', label: '받으실 분', hint: '홍길동', max: 30 }, { key: 'work', label: '무슨 일인가요', hint: '보조 촬영비', max: 40 }, { key: 'sort', label: '일의 종류', options: [['plain', '보통의 일'], ['keep', '보험, 방문판매, 음료 배달'], ['care', '의료보건']], value: 'plain' }, { key: 'pay', label: '약속한 금액', hint: '300,000', max: 14, num: true, unit: '원' }] };
  if (f?.kind === 'add') return { kind: 'add', title: '거래 적기', lead: '파일에 없는 현금 거래만 적으시면 됩니다.', go: '장부에 적기', fail: f.fail || '',
    fields: [{ key: 'io', label: '들어온 돈인가요, 나간 돈인가요', options: [['in', '들어온 돈 (매출)'], ['out', '나간 돈 (지출)']], value: 'in' }, { key: 'date', label: '날짜', date: true, value: today, max: today }, { key: 'name', label: '내용', hint: '현금 매출', max: 60 }, { key: 'g', label: '금액', hint: '50,000', max: 14, num: true, unit: '원' }] };
  return null;
};

/* 장면. data: 본체의 ledger 답, snap: 요약 판, ui: { filter, q, month, from, to, year, sel, sheet, form, busy, toast }, state: 'loading' | 'failed' | 'ready'.
   more: 갈래가 세우는 것 { views, page, tools, form, told, names, lost }(조정기의 moreOf) */
export function buildBook({ data = null, snap = null, ui, state = 'ready', more = null } = {}) {
  const base = { visible: true, state, account: ui.account || '', toast: ui.toast || null, busy: ui.busy || '', narrow: ui.narrow === true };
  if (!data) return { ...base, state: state === 'failed' ? 'failed' : 'loading', say: state === 'failed' ? '장부를 열지 못했습니다.' : '장부를 여는 중입니다.' };
  const names = more?.names, page = more?.page || null, form = more?.form || bookForm(ui.form, data.today, data.wageRate), free = data.kind === 'free', q = ui.q.trim().toLowerCase(), digits = q.replace(/[,원\s]/g, '').replace(/^[-−]/, ''), want = /^\d{2,}$/.test(digits) ? digits : '';
  const hit = r => !q || `${r.name} ${r.cat} ${r.note} ${r.why} ${sourceOf(r, names)}`.toLowerCase().includes(q) || (want && String(r.g).includes(want));
  const filter = MATCH[ui.filter] ? ui.filter : 'all', span = !ui.month && ui.from && ui.to && ui.from.slice(0, 4) === data.year ? [ui.from, ui.to] : null;
  const list = data.rows.filter(MATCH[filter]).filter(r => !ui.month || r.date.slice(0, 7) === ui.month).filter(r => !span || (r.date >= span[0] && r.date <= span[1])).filter(hit).reverse();
  const tot = data.months.reduce((a, m) => ({ s: a.s + m.sales, p: a.p + m.spend, l: a.l + m.left }), { s: 0, p: 0, l: 0 }), top = Math.max(1, ...data.months.flatMap(m => [m.sales, m.spend]));
  // 한 해의 일부만 보는 중이면 그 기간을 달 줄에 눌린 것으로 세운다. 누르면 한 해로 돌아간다
  const half = span && !(span[0].endsWith('01-01') && span[1].endsWith('12-31')) ? { label: `${monthOf(span[0])}월부터 ${monthOf(span[1])}월`, left: num(data.months.filter(m => m.m >= span[0].slice(0, 7) && m.m <= span[1].slice(0, 7)).reduce((a, m) => a + m.left, 0)) } : null;
  const chosen = list.find(r => r.id === ui.sel) || null, cur = chosen || (ui.narrow ? null : list[0] || null), asks = data.rows.filter(MATCH.ask).length;
  const now = snap?.filing || snap?.now, vatOn = now && !free && snap.on && now.n > 0;
  const shown = [...FILTERS.filter(([k]) => !(free && k === 'ded')), ...(HIDDEN[filter] ? [[filter, HIDDEN[filter]]] : [])];
  const sum = list.reduce((a, r) => (r.own || r.hold || r.io === 'move' || r.io === 'tax' ? a : { i: a.i + (r.io === 'in' ? r.g : 0), o: a.o + (r.io === 'out' ? r.g : 0) }), { i: 0, o: 0 });
  const lost = more?.lost?.length ? `${more.lost.join(', ')} 자료를 읽지 못해 빼고 셌습니다` : '';
  return { ...base, views: more?.views || [], page, names, tools: [{ kind: 'add', label: '거래 적기' }, { kind: 'pay', label: '프리랜서 보수 적기' }, ...(more?.tools || [])], year: data.year, years: data.years.length > 1 ? data.years : [], empty: !data.rows.length,
    filters: shown.map(([key, label]) => ({ key, label, on: key === filter, n: key === 'ask' ? asks : 0 })), q: ui.q,
    months: { title: free || data.kind === 'simple' ? '달마다 남은 돈' : '달마다 남은 돈, 부가세는 뺀 금액', all: { label: `${data.year}년`, left: num(tot.l), sales: num(tot.s), spend: num(tot.p), on: !ui.month && !half }, half,
      rows: data.months.map(m => ({ key: m.m, label: `${Number(m.m.slice(5))}월`, left: num(m.left), w1: Math.round(m.sales / top * 1000) / 10, w2: Math.round(m.spend / top * 1000) / 10, on: ui.month === m.m })) },
    rows: list, free, simple: data.kind === 'simple', sel: cur?.id || '', picked: !!chosen, none: list.length ? '' : ui.q.trim() ? `「${ui.q.trim()}」에 맞는 거래가 없습니다.` : data.rows.length ? '여기에 맞는 거래가 없습니다.' : '아직 적은 거래가 없습니다. 홈택스와 은행에서 받은 파일을 오늘 목록에 넣으시면 여기에 채워집니다.',
    detail: form || page ? null : cur ? detailOf(cur, data, names, more?.told(cur)) : null, sheet: !!ui.narrow && (ui.sheet === true && !!chosen && !page || !!form), form,
    // 좁은 판에서는 금액부터 보인다. 건수는 금액이 없을 때만 적는다
    foot: { left: page ? lost : [...(lost ? [lost] : []), ...(ui.narrow && (sum.i || sum.o) ? [] : [`거래 ${num(list.length)}건`]), ...(sum.i ? [`들어온 돈 ${won(sum.i)}`] : []), ...(sum.o ? [`나간 돈 ${won(sum.o)}`] : [])].join(', '), right: vatOn ? { label: `${dueWord(now)} 예상`, n: now.vat.due } : null } };
}

/* ── 그리기 ── */
const SVGNS = 'http://www.w3.org/2000/svg';
function mk(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null && text !== '') n.textContent = String(text);
  return n;
}
function numbers(doc, el, text) {
  for (const part of String(text ?? '').split(/([-−]?\d[\d,.]*)/)) if (part) el.append(/^[-−]?\d/.test(part) ? mk(doc, 'span', 'tb-nm', part) : doc.createTextNode(part));
  return el;
}
const ROW_H = 42, ROW_H_NARROW = 62, NARROW = 1000, PEEK = 40;

/* send(msg): { act: 'filter' | 'month' | 'year' | 'q' | 'sel' | 'back' | 'pick' | 'own' | 'apart' | 'cat' | 'same' | 'dropFile' | 'export' | 'form' | 'typing' | 'close' | 'save' | 'dropMine' | 'undo' | 'retry' | 'size' | 'view' | 'run' | 'tool' | 'field', … } */
export function createTaxBookView(host, send, doc, { reduced = () => false } = {}) {
  if (!host || !doc) return { render() {}, clear() {}, title() { return null; }, dispose() {} };
  host.replaceChildren();
  const win = doc.defaultView, root = mk(doc, 'div', 'tb');
  const head = mk(doc, 'header', 'tb-top'), h1 = mk(doc, 'h1', 'vh', '장부'), filters = mk(doc, 'div', 'tb-f'), find = mk(doc, 'label', 'tb-q'), q = mk(doc, 'input'), kbd = mk(doc, 'kbd', '', '/');
  h1.tabIndex = -1; h1.id = 'orb-ledger-h';
  filters.setAttribute('role', 'group'); filters.setAttribute('aria-label', '보이는 거래');
  q.type = 'search'; q.setAttribute('placeholder', '거래 찾기'); q.setAttribute('aria-label', '거래 찾기'); q.setAttribute('autocomplete', 'off'); q.setAttribute('spellcheck', 'false'); q.setAttribute('maxlength', '60');
  kbd.setAttribute('aria-hidden', 'true');
  find.append(q, kbd); head.append(filters, find);
  const months = mk(doc, 'nav', 'tb-m'), mid = mk(doc, 'section', 'tb-l'), cols = mk(doc, 'div', 'th'), scroll = mk(doc, 'div', 'tb-rows'), pad = mk(doc, 'div', 'pad'), none = mk(doc, 'p', 'tb-no'), pane = mk(doc, 'section', 'tb-p'), side = mk(doc, 'aside', 'tb-d'), foot = mk(doc, 'footer', 'tb-foot'), toast = mk(doc, 'div', 'tb-toast'), menu = mk(doc, 'div', 'tb-menu'), wait = mk(doc, 'div', 'tb-wait');
  months.setAttribute('aria-label', '장부에서 볼 것'); pane.tabIndex = -1; mid.setAttribute('aria-label', '거래'); side.setAttribute('aria-label', '고른 거래');
  for (const t of ['날짜', '내용', '들어온 곳', '금액', '부가세']) cols.append(mk(doc, 'span', '', t));
  cols.setAttribute('aria-hidden', 'true');
  scroll.tabIndex = 0; scroll.setAttribute('role', 'listbox'); scroll.setAttribute('aria-label', '거래 목록');
  toast.setAttribute('role', 'status'); toast.hidden = true; menu.setAttribute('role', 'menu'); menu.hidden = true;
  scroll.append(pad); mid.append(cols, scroll, none);
  root.append(h1, months, head, mid, pane, side, foot, toast, menu, wait); host.append(root);

  let scene = null, last = {}, menuRow = null, menuFrom = null, runs = new Map(), narrow = null, drawn = '', rowsNow = [], rollWas = null, composing = false;
  const btn = (cls, act, label, data = {}) => { const b = mk(doc, 'button', cls); b.type = 'button'; b.dataset.b = JSON.stringify({ act, ...data }); if (label) b.append(numbers(doc, mk(doc, 'span'), label)); return b; };
  const rowH = () => (narrow ? ROW_H_NARROW : ROW_H);
  /* 판의 단추. 장면의 단추 목록에 있는 것만 짓는다. 그리기는 오늘 목록의 조각을 함께 쓴다 */
  const blocks = createBlocks({ doc, reduced, ctl: (id, cls, fill) => { const a = runs.get(id); if (!a) return null; const b = btn(cls, 'run', fill ? '' : a.label, { id: a.id }); if (a.go) b.classList.add('go'); if (a.off) b.disabled = true; if (fill) fill(b, { id, label: a.label }); return b; } });

  function rowEl(r, i) {
    const n = mk(doc, 'div', `tr${r.id === scene.sel && !(narrow && !scene.sheet) ? ' sel' : ''}${r.own || r.io === 'move' ? ' own' : ''}`), [vat, isNum] = vatCell(r, scene.free, scene.simple), from = sourceOf(r, scene.names);
    n.id = 'tb-r' + i; n.dataset.i = String(i); n.setAttribute('role', 'option'); n.setAttribute('aria-selected', String(r.id === scene.sel)); n.setAttribute('aria-posinset', String(i + 1)); n.setAttribute('aria-setsize', String(rowsNow.length));
    n.style.setProperty('top', `${i * rowH()}px`);
    const nm = mk(doc, 'span', 'n');
    if (r.open) { const dot = mk(doc, 'i', 'dot'); dot.setAttribute('role', 'img'); dot.setAttribute('aria-label', '확인할 것'); nm.append(dot); }
    nm.append(mk(doc, 'span', '', r.name));
    n.append(mk(doc, 'span', 'd', short(r.date)), nm, mk(doc, 'span', 's', narrow ? `${dayKo(r.date)}, ${from}` : from), mk(doc, 'span', r.io === 'in' ? 'a' : 'a out', signed(r)), mk(doc, 'span', isNum ? 'v' : 'v no', vat));
    return n;
  }
  /* 보이는 줄과 위아래 열두 줄만 그린다 */
  function paintRows(force = false) {
    const H = rowH(), view = scroll.clientHeight || 800, from = Math.max(0, Math.floor((scroll.scrollTop || 0) / H) - 12), to = Math.min(rowsNow.length, Math.ceil(((scroll.scrollTop || 0) + view) / H) + 12), key = `${from}:${to}`;
    if (!force && key === drawn) return;
    drawn = key;
    pad.style.setProperty('height', `${rowsNow.length * H}px`);
    pad.replaceChildren(...rowsNow.slice(from, to).map((r, k) => rowEl(r, from + k)));
    const at = rowsNow.findIndex(r => r.id === scene.sel);
    if (at >= from && at < to) scroll.setAttribute('aria-activedescendant', 'tb-r' + at); else scroll.removeAttribute('aria-activedescendant');
  }
  function bring(i) {
    const H = rowH(), top = i * H, view = scroll.clientHeight || 800;
    if (top < scroll.scrollTop) scroll.scrollTop = top; else if (top + H > scroll.scrollTop + view) scroll.scrollTop = top + H - view;
  }

  const h3 = text => mk(doc, 'h3', '', text);
  const two = (label, a, b, pick, act, data) => { const g = mk(doc, 'div', 'two'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); for (const [v, t] of [a, b]) { const n = btn('p', act, t, { ...data, value: v }); n.setAttribute('aria-pressed', String(pick === v)); g.append(n); } return g; };
  function detailNodes(d) {
    const out = [];
    if (narrow) out.push(btn('tb-back', 'back', '거래 목록으로'));
    const amount = numbers(doc, mk(doc, 'p', 'mny'), d.amount); amount.append(mk(doc, 'em', '', '원'));
    out.push(mk(doc, 'p', 'k', d.kicker), mk(doc, 'h2', '', d.name));
    if (d.note) out.push(mk(doc, 'p', 'note', d.note));
    out.push(amount, h3('들어온 곳'));
    if (d.raws.length) { const ul = mk(doc, 'ul', 'raw'); for (const r of d.raws) { const li = mk(doc, 'li'); li.append(mk(doc, 'b', '', r.name), numbers(doc, mk(doc, 'span'), r.text)); if (r.fid) { const b = btn('lnk', 'dropFile', '이 파일 빼기', { id: r.fid }); b.setAttribute('aria-label', `${r.file} 파일을 장부에서 빼기`); li.append(b); } ul.append(li); } out.push(ul); }
    out.push(numbers(doc, mk(doc, 'p', 'ex'), d.from + (d.more ? ` 그 밖에 ${num(d.more)}줄이 더 있습니다.` : '')));
    for (const a of d.acts) { const b = btn('lnk told', 'run', a.label, { id: a.id }); b.disabled = a.off; out.push(b); }
    if (d.ask) out.push(h3(d.ask.title), numbers(doc, mk(doc, 'p', 'ex'), d.ask.why + (d.ask.only ? (d.ask.n > 1 ? ' 취소한 거래까지 함께 바꾸고, 같은 물음의 다른 거래는 그대로 둡니다.' : ' 이 거래만 바꿉니다.') : d.ask.n > 1 ? ` 같은 거래 ${num(d.ask.n)}건을 함께 정합니다.` : '')), two(d.ask.title, d.ask.a, d.ask.b, d.ask.pick, 'pick', { group: d.ask.group, mark: d.ask.mark, id: d.id }));
    if (d.due) out.push(h3('어떤 돈인가요'), two('어떤 돈인가요', d.due.a, d.due.b, d.due.pick, 'apart', { id: d.id }));
    if (d.own) out.push(h3('누구 돈인가요'), two('누구 돈인가요', d.own.a, d.own.b, d.own.pick, 'own', { id: d.id }));
    if (d.vat) out.push(h3('부가세'), numbers(doc, mk(doc, 'p', 'ex'), d.vat));
    if (d.cat) {
      const s = mk(doc, 'select', 'cat'); s.setAttribute('aria-label', '분류'); s.dataset.cat = d.id;
      for (const c of d.cat.options) { const o = mk(doc, 'option', '', c); o.value = c; s.append(o); }
      s.value = d.cat.value;
      out.push(h3('분류'), s);
    }
    if (d.mine) out.push(btn('lnk', 'dropMine', '이 거래 지우기', { id: d.id }));
    return out;
  }
  /* 적는 칸마다 무엇으로 지었는지(이름, 고를 것, 날의 끝과 끝). 적힌 값은 뺀다. given: 손대지 않으셨으면 섰을 값. 지금 적힌 것과 다르면 손대신 칸이다 */
  const made = new WeakMap(), given = new WeakMap(), fits = (el, v) => el.tagName !== 'SELECT' || [...el.children].some(o => o.value === v), give = (el, { value = '', was = value }) => given.set(el, fits(el, was) ? was : '');
  function formNodes(f) {
    const box = mk(doc, 'form', 'tb-form'), out = [mk(doc, 'h2', '', f.title), mk(doc, 'p', 'ex', f.lead), box];
    box.noValidate = true;
    for (const x of f.fields) {
      const lab = mk(doc, 'label', x.unit ? 'unit' : ''), el = mk(doc, x.options ? 'select' : 'input');
      if (x.options) for (const [v, t] of x.options) { const o = mk(doc, 'option', '', t); o.value = v; el.append(o); }
      else { el.type = x.date ? 'date' : 'text'; if (x.date) { el.setAttribute('max', x.max); el.setAttribute('min', x.min || FIRST_DAY); } else { if (x.max) el.setAttribute('maxlength', String(x.max)); el.setAttribute('placeholder', x.hint || ''); } el.setAttribute('autocomplete', 'off'); if (x.num) el.setAttribute('inputmode', 'numeric'); }
      el.dataset.k = x.key; el.value = x.value || ''; give(el, x); if (x.mine) el.dataset.mine = '1';
      lab.append(mk(doc, 'span', '', x.label), el);
      if (x.unit) lab.append(mk(doc, 'span', 'u', x.unit));
      made.set(lab, JSON.stringify({ ...x, value: '', mine: '', was: undefined })); box.append(lab);
    }
    if (f.tell) { const p = mk(doc, 'p', 'ex calc'); p.setAttribute('aria-live', 'polite'); made.set(p, 'calc'); box.append(p); }
    const fail = mk(doc, 'p', 'fail', f.fail); fail.setAttribute('role', 'alert'); fail.hidden = !f.fail;
    const bs = mk(doc, 'div', 'bs'), go = mk(doc, 'button', 'btn go', f.go); go.type = 'submit';
    bs.append(go, btn('btn', 'close', f.stop || '그만두기')); made.set(bs, JSON.stringify([f.go, f.stop])); box.append(fail, bs);
    return out;
  }
  /* 열려 있는 칸을 다시 지을 때는 달라진 것만 새로 놓는다. 날짜를 글쇠로 치시는 동안 그 칸이 새로 지어지면 치시던 자리를 잃어, 1998을 치셔도 0098년이 된다 */
  function refit([title, lead, next]) {
    const box = side.querySelector('.tb-form'), [was, ex] = side.children; let at = box.firstChild; was.replaceWith(title); ex.replaceWith(lead);
    const drop = to => { while (at !== to) { const gone = at; at = at.nextSibling; gone.remove(); } };
    for (const n of [...next.children]) { let same = made.has(n) ? at : null; while (same && made.get(same) !== made.get(n)) same = same.nextSibling; if (same) { drop(same); at = same.nextSibling; } else box.insertBefore(n, at); }
    drop(null);
  }
  /* 적으시는 동안 칸 아래에 서는 셈 한 줄 */
  const tellNow = () => { const p = side.querySelector('.calc'); if (!p) return; let text = ''; try { text = scene?.form?.tell?.(typedIn()) || ''; } catch { /* 셈을 못 해도 적으시는 칸은 그대로 둔다 */ } p.replaceChildren(); numbers(doc, p, text); };
  /* 적던 칸의 글 */
  /* 적으신 것. mine: 일의 종류를 직접 고르셨다. 그 뒤로는 적으신 글로 짐작하지 않는다 */
  const boxes = () => [...side.querySelectorAll('[data-k]')], typedIn = () => ({ ...Object.fromEntries(boxes().map(x => [x.dataset.k, x.value])), ...(boxes().some(x => x.dataset.mine) ? { mine: true } : {}) });
  const draft = () => (scene?.form ? { draft: typedIn() } : {}), touched = () => boxes().filter(x => x.value !== given.get(x)).map(x => x.dataset.k);
  const under = on => { for (const n of [head, months, mid, pane, foot]) if (on) n.setAttribute('inert', ''); else n.removeAttribute('inert'); };
  function paintSide(s) {
    const a = doc.activeElement, inside = !!a && side.contains(a), opener = last.form;
    side.hidden = narrow ? !s.sheet : !!s.page && !s.form;
    // 좁은 창에서 자세히가 화면을 덮는 동안 뒤에 가려진 것은 초점도 글쇠도 받지 않는다
    under(narrow && !!s.sheet);
    last.form = s.form?.kind || '';
    // 열려 있던 칸이 닫히거나 그 안의 단추가 없어지면, 연 단추나 거래 목록으로 초점을 돌려준다
    const home = () => { if (!inside || (!side.hidden && side.contains(doc.activeElement))) return; const b = opener && !s.form ? [...months.querySelectorAll('[data-b]')].find(n => { const d = JSON.parse(n.dataset.b); return d.act === 'form' && d.kind === opener; }) || (pane.hidden ? months.querySelector('.tools') : null) : null; (b || (!pane.hidden ? pane : scroll.hidden ? h1 : scroll)).focus({ preventScroll: true }); };
    const key = JSON.stringify([narrow, narrow && !!s.sheet, s.form && { ...s.form, fail: '' }, s.detail]);
    if (key === last.side) { const p = side.querySelector('.fail'); if (p && s.form) { p.textContent = s.form.fail; p.hidden = !s.form.fail; } home(); return; }
    const was = last.side, shown = narrow && s.sheet && !last.sheet, id = s.form ? `form:${s.form.kind}:${s.form.id || ''}` : s.detail?.id || '', at = side.scrollTop, hold = inside ? a.dataset?.b || (a.dataset?.cat ? 'cat' : a.dataset?.k ? 'k:' + a.dataset.k : '') : '';
    last.side = key; last.sheet = narrow && !!s.sheet;
    // 창 크기가 바뀌어 칸을 다시 지어도 적던 글은 남긴다. 손대지 않으신 칸은 그사이 「오늘」에서 바뀐 값을 따른다. 옛 값이 남으면 그대로 저장하실 때 방금 정하신 것이 되돌아간다
    const typed = s.form && id === last.sideId ? typedIn() : null, hand = typed && touched();
    if (typed && side.querySelector('.tb-form')) refit(formNodes(s.form)); else side.replaceChildren(...(s.form ? formNodes(s.form) : s.detail ? detailNodes(s.detail) : []));
    if (typed) for (const x of boxes()) { const k = x.dataset.k, f = s.form.fields.find(f => f.key === k) || {}, v = hand.includes(k) ? typed[k] : f.value || ''; give(x, f); if (v !== x.value && fits(x, v)) x.value = v; if (k === 'sort' && typed.mine) x.dataset.mine = '1'; }
    tellNow();
    if (id !== last.sideId || shown) { side.scrollTop = 0; if (was && s.form) side.querySelector('input, select')?.focus(); else if (narrow && s.sheet) side.querySelector('button')?.focus({ preventScroll: true }); } else { side.scrollTop = at; const to = !hold ? null : hold === 'cat' ? side.querySelector('.cat') : hold.startsWith('k:') ? boxes().find(x => x.dataset.k === hold.slice(2)) : [...side.querySelectorAll('[data-b]')].find(n => n.dataset.b === hold); if (to && to !== doc.activeElement) to.focus({ preventScroll: true }); }
    last.sideId = id;
    home();
  }
  /* 가운데의 판. 적는 칸과 초점은 그 자리에 두고 바뀐 것만 새로 놓는다 */
  function paintPage(d) {
    const key = d ? JSON.stringify(d) : '';
    if (key === (last.page || '')) return;
    last.page = key;
    if (!d) { last.pageId = ''; runs = new Map(); pane.replaceChildren(); blocks.forget(); return; }
    const a = doc.activeElement, hold = a && a !== pane && pane.contains(a) ? a.dataset?.b || '' : '', wrap = pane.querySelector('.d-wrap'), stay = !!wrap && d.id === last.pageId;
    runs = new Map(d.acts.map(x => ['act:' + x.id, x])); pane.setAttribute('aria-label', d.label);
    if (stay) blocks.patchWork(wrap, d);
    else { const w = mk(doc, 'div', `d-wrap${last.pageId === undefined || reduced() ? '' : ' enter'}`); w.dataset.kind = 'work'; blocks.forget(); w.append(...blocks.workOf(d)); pane.replaceChildren(w); pane.scrollTop = 0; }
    last.pageId = d.id;
    if (hold) ([...pane.querySelectorAll('[data-b]')].find(n => n.dataset.b === hold && !n.disabled) || pane).focus({ preventScroll: true });
  }
  const toolBtn = (cls, t) => btn(cls, t.run ? 'tool' : 'form', t.label, { kind: t.kind });
  function paintMonths({ months: m, years, year, views, tools, page }) {
    const key = JSON.stringify([page ? null : m, page ? null : years, year, views, tools]);
    if (key === last.months) return;
    last.months = key;
    const a = doc.activeElement, hold = a && months.contains(a) ? a.dataset?.b : '', at = months.scrollTop, left = months.querySelector('.lane')?.scrollLeft || 0, slid = months.querySelector('.tb-v')?.scrollLeft || 0, out = [], nav = views.length ? mk(doc, 'div', 'tb-v') : null;
    if (nav) { nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', '볼 것'); for (const v of views) { const b = btn('vw', 'view', v.label, { key: v.key }); b.setAttribute('aria-pressed', String(v.on)); nav.append(b); } }
    // 판을 보는 동안에는 달을 세우지 않는다. 달은 거래를 거르는 것이다
    if (!page) {
    if (years.length) { const g = mk(doc, 'div', 'ys'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', '해'); for (const y of years) { const b = btn('y', 'year', y + '년', { year: y }); b.setAttribute('aria-pressed', String(y === year)); g.append(b); } out.push(g); }
    out.push(mk(doc, 'p', 'cap', m.title));
    const line = (b, name, v) => { const r = mk(doc, 'span', 'r', name); r.append(mk(doc, 'span', 'tb-nm', v)); b.append(r); };
    const all = btn('mo all', 'month', '', { month: '' }); all.setAttribute('aria-pressed', String(m.all.on)); line(all, m.all.label, m.all.left);
    for (const [t, v] of [['매출', m.all.sales], ['쓴 돈', m.all.spend]]) { const x = mk(doc, 'small', '', t); x.append(mk(doc, 'span', 'tb-nm', v)); all.append(x); }
    out.push(all);
    if (m.half) { const b = btn('mo half', 'month', '', { month: '' }); b.setAttribute('aria-pressed', 'true'); line(b, m.half.label, m.half.left); out.push(b); }
    for (const r of m.rows) { const b = btn('mo', 'month', '', { month: r.key }), bars = mk(doc, 'span', 'bars'); b.setAttribute('aria-pressed', String(r.on)); line(b, r.label, r.left); for (const w of [r.w1, r.w2]) { const i = mk(doc, 'i'); i.style.setProperty('width', w + '%'); bars.append(i); } bars.setAttribute('aria-hidden', 'true'); b.append(bars); out.push(b); }
    if (m.rows.length) { const lg = mk(doc, 'p', 'lg'); for (const t of ['매출', '쓴 돈']) { const x = mk(doc, 'span'); x.append(mk(doc, 'i'), doc.createTextNode(t)); lg.append(x); } out.push(lg); }
    }
    // 적을 것이 셋이 넘으면 「적기」 하나로 묶고 누르시면 펼친다
    const ex = mk(doc, 'div', 'ex-btns'), pack = tools.length > 2 ? btn('btn tools', 'tools', '적기') : null; if (pack) { pack.setAttribute('aria-haspopup', 'menu'); pack.setAttribute('aria-expanded', 'false'); }
    ex.append(...(pack ? [pack] : tools.map(t => toolBtn('btn', t))), btn('btn', 'export', '간편장부로 내보내기'));
    // 좁은 판에서는 달만 옆으로 밀리고 단추 셋은 그 아래에 늘 보인다
    const lane = mk(doc, 'div', 'lane'); lane.append(...out);
    months.replaceChildren(...(nav ? [nav] : []), ...(out.length ? [lane] : []), ex); months.scrollTop = at; lane.scrollLeft = left; if (nav) { nav.scrollLeft = slid; showView(); }
    if (hold) [...months.querySelectorAll('[data-b]')].find(n => n.dataset.b === hold)?.focus({ preventScroll: true });
  }
  /* 좁은 창에서는 볼 것이 옆으로 밀린다. 고르신 것이 늘 다 보이고, 그 옆에 더 있으면 그것도 조금 보이게 맞춘다 */
  function showView() {
    const nav = narrow ? months.querySelector('.tb-v') : null, on = nav?.querySelector('[aria-pressed="true"]'); if (!on || !(nav.scrollWidth > nav.clientWidth)) return;
    const a = nav.getBoundingClientRect(), b = on.getBoundingClientRect(), x = b.left - a.left + nav.scrollLeft; nav.scrollLeft = Math.max(0, Math.min(Math.max(nav.scrollLeft, x + b.width + PEEK - nav.clientWidth), x - PEEK));
  }
  /* 마우스의 휠로도 옆으로 밀 수 있게 한다. 밀대가 보이지 않는 줄이라 그러지 않으면 가려진 것에 닿지 못한다 */
  const onWheel = e => { const n = narrow && !e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.target?.closest?.('.tb-v, .lane') : null, was = n?.scrollLeft; if (!n) return; n.scrollLeft += e.deltaY; if (n.scrollLeft !== was) e.preventDefault(); };
  function paintFoot(f) {
    const key = JSON.stringify(f);
    if (key === last.foot) return;
    last.foot = key;
    foot.replaceChildren(numbers(doc, mk(doc, 'span'), f.left));
    if (!f.right) { rollWas = null; return; }
    const r = mk(doc, 'span', 'live', f.right.label), v = mk(doc, 'b', 'tb-nm', num(f.right.n)), from = rollWas; r.append(v, doc.createTextNode('원')); foot.append(r); rollWas = f.right.n;
    if (from === null || from === f.right.n || reduced() || typeof win?.requestAnimationFrame !== 'function') return;
    const t0 = Date.now(), step = () => { const p = Math.min(1, (Date.now() - t0) / 420), e = 1 - Math.pow(1 - p, 3); v.textContent = num(p < 1 ? Math.round((from + (f.right.n - from) * e) / 10) * 10 : f.right.n); if (p < 1 && v.isConnected) win.requestAnimationFrame(step); };
    v.textContent = num(from); win.requestAnimationFrame(step);
  }

  function shutMenu(back = false) { if (menu.hidden) return; const from = menuFrom; menu.hidden = true; menuRow = null; menuFrom = null; from?.setAttribute('aria-expanded', 'false'); if (back) (from?.isConnected !== false && from || scroll).focus({ preventScroll: true }); }
  function openMenu(r, x, y) {
    menuRow = r.id;
    const items = [...(r.io === 'in' || r.io === 'out' ? (r.ask && !ASIDE.includes(r.ask) ? [] : [['own', r.own ? '가게 돈으로 되돌리기' : '개인 돈으로 빼기', { id: r.id, value: r.own ? 'shop' : 'own' }]]) : []), ...(r.dues || r.apart ? [['apart', r.apart ? '계산서 대금으로 되돌리기' : '따로 쓴 돈으로 세기', { id: r.id, value: r.apart ? 'due' : 'apart' }]] : []), ['same', '같은 이름만 모아 보기', { name: r.name }]];
    showMenu(items.map(([act, label, data]) => btn('', act, label, data)), x, y);
  }
  /* 「적기」에 든 것. 단추의 바로 위에 펼친다 */
  function openTools(from) { const at = from.getBoundingClientRect(); menuRow = null; showMenu(scene.tools.map(t => toolBtn('', t)), at.left, at.top, from); menuFrom = from; from.setAttribute('aria-expanded', 'true'); }
  function showMenu(list, x, y, above = null) {
    for (const b of list) b.setAttribute('role', 'menuitem');
    menu.replaceChildren(...list);
    menu.hidden = false;
    const box = root.getBoundingClientRect(), w = menu.offsetWidth || 210, h = menu.offsetHeight || 90;
    menu.style.setProperty('left', `${Math.max(8, Math.min(x - box.left, box.width - w - 12))}px`); menu.style.setProperty('top', `${Math.max(8, Math.min(y - box.top - (above ? h + 6 : 0), box.height - h - 12))}px`);
    menu.querySelector('button').focus({ preventScroll: true });
  }

  const rowAt = t => { const n = t?.closest?.('.tr'); return n && pad.contains(n) ? rowsNow[Number(n.dataset.i)] : null; };
  const onClick = e => {
    if (!menu.hidden && !menu.contains(e.target)) shutMenu();
    const r = rowAt(e.target);
    if (r) { send({ act: 'sel', id: r.id, open: true, ...draft() }); return; }
    const b = e.target?.closest?.('[data-b]');
    if (!b || !root.contains(b) || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    const back = menu.contains(b), msg = JSON.parse(b.dataset.b);
    if (back) shutMenu(true);
    if (msg.act === 'tools') { openTools(b); return; }
    send(msg);
  };
  const onContext = e => { const r = rowAt(e.target); if (!r) return; e.preventDefault(); if (!narrow) send({ act: 'sel', id: r.id, ...draft() }); openMenu(r, e.clientX, e.clientY); };
  const onInput = e => { if (e.target === q) { if (!composing) send({ act: 'q', value: q.value }); return; } if (e.target?.dataset?.field && pane.contains(e.target)) { if (!e.isComposing) send({ act: 'field', key: e.target.dataset.field, value: String(e.target.value ?? '') }); return; } const k = e.target?.dataset?.k, sort = k === 'work' ? side.querySelector('[data-k="sort"]') : null; if (sort && !sort.dataset.mine) sort.value = sortOf(e.target.value); if (k) tellNow(); };
  const onChange = e => { const x = e.target; if (x?.dataset?.k === 'sort') { x.dataset.mine = '1'; tellNow(); return; } if (x?.dataset?.k) { tellNow(); if (scene?.form?.live && (x.tagName === 'SELECT' || x.type === 'date')) send({ act: 'typing', values: typedIn(), hand: touched() }); return; } if (e.target?.dataset?.cat) send({ act: 'cat', id: e.target.dataset.cat, value: e.target.value }); };
  const onSubmit = e => { e.preventDefault(); if (!scene?.form || scene.busy) return; send({ act: 'save', kind: scene.form.kind, values: typedIn() }); };
  const step = n => { const at = rowsNow.findIndex(r => r.id === scene.sel), to = Math.max(0, Math.min(rowsNow.length - 1, at < 0 ? 0 : at + n)); if (!rowsNow.length) return; bring(to); send({ act: 'sel', id: rowsNow[to].id, ...draft() }); };
  const onKey = e => {
    if (!menu.hidden) {
      if (e.key === 'Escape' || e.key === 'Tab') { shutMenu(true); e.preventDefault(); e.stopPropagation(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const all = [...menu.querySelectorAll('button')], i = all.indexOf(doc.activeElement); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus(); e.preventDefault(); e.stopPropagation(); return; }
      return;
    }
    if (e.key === 'Escape') {
      // 맨 위에 덮인 것부터 닫는다. 찾던 말은 가려진 채로 지우지 않는다
      if (scene?.form) send({ act: 'close' }); else if (narrow && scene?.sheet) send({ act: 'back' }); else if (q.value) { q.value = ''; send({ act: 'q', value: '' }); } else return;
      e.preventDefault(); e.stopPropagation(); return;
    }
    if (e.target === q && (e.key === 'ArrowDown' || e.key === 'Enter') && !e.isComposing) { scroll.focus({ preventScroll: true }); step(0); e.preventDefault(); return; }
    if (e.target !== scroll || e.ctrlKey || e.metaKey || e.altKey) return;
    const page = Math.max(1, Math.floor((scroll.clientHeight || 800) / rowH()) - 1), go = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -1e9, End: 1e9 }[e.key];
    if (go) { step(go); e.preventDefault(); e.stopPropagation(); } else if (e.key === 'Enter' && scene.sel) { send({ act: 'sel', id: scene.sel, open: true, ...draft() }); e.preventDefault(); }
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { const i = rowsNow.findIndex(r => r.id === scene.sel), b = pad.querySelector(`[data-i="${i}"]`)?.getBoundingClientRect(); if (b) { openMenu(rowsNow[i], b.left + 60, b.bottom); e.preventDefault(); } }
  };
  /* 「/」: 장부가 보이는 동안 어디서든 찾기 칸으로 */
  const onSlash = e => { if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || host.hidden || head.hidden || q.closest('[inert]') || e.target?.closest?.('input,textarea,select,[contenteditable="true"]') || [...doc.querySelectorAll('dialog[open],[aria-modal="true"]')].some(n => n.getClientRects?.().length)) return; e.preventDefault(); shutMenu(); q.focus(); q.select?.(); };
  const onScroll = () => paintRows();
  const onDown = e => { if (!menu.hidden && !menu.contains(e.target)) shutMenu(); };
  const on = [[root, 'click', onClick], [root, 'contextmenu', onContext], [root, 'input', onInput], [root, 'change', onChange], [root, 'submit', onSubmit], [root, 'keydown', onKey], [pane, 'compositionend', e => onInput({ target: e.target, isComposing: false })], [q, 'compositionstart', () => { composing = true; }], [q, 'compositionend', () => { composing = false; send({ act: 'q', value: q.value }); }], [scroll, 'scroll', onScroll], [root, 'wheel', onWheel], [doc, 'keydown', onSlash], [doc, 'pointerdown', onDown]];
  for (const [t, k, fn] of on) t.addEventListener(k, fn);
  function measure() { if (host.hidden) return; const w = root.clientWidth || win?.innerWidth || 1440, n = w <= NARROW; if (n !== narrow) { narrow = n; root.dataset.narrow = n ? '1' : ''; drawn = ''; last.side = ''; if (scene) { paintRows(true); paintSide(scene); } send({ act: 'size', narrow: n }); } else if (scene && !host.hidden) paintRows(); showView(); }
  const ro = typeof win?.ResizeObserver === 'function' ? new win.ResizeObserver(() => measure()) : null;
  ro?.observe(root);

  return {
    render(s) {
      if (!s?.visible) return;
      const first = !scene || scene.account !== s.account;
      scene = s;
      if (narrow === null) { const w = root.clientWidth || win?.innerWidth || 1440; narrow = w <= NARROW; root.dataset.narrow = narrow ? '1' : ''; }
      // 조정기가 아는 폭이 다르면 다시 알린다. 어긋난 채로 두면 좁은 창에서 자세히가 열리지 않는다
      if (s.narrow !== narrow) { const n = narrow; void Promise.resolve().then(() => send({ act: 'size', narrow: n })); }
      const ready = s.state === 'ready' && !!s.rows, came = ready && !wait.hidden && doc.activeElement === h1, page = !!s.page;
      wait.hidden = ready;
      // 아래 줄에 적을 것이 없으면(새 기간의 자료가 아직 없거나 면세 가게의 판) 빈 띠를 세우지 않는다
      const bare = !s.foot?.left && !s.foot?.right; foot.hidden = !ready || bare; root.dataset.bare = ready && bare ? '1' : '';
      for (const n of [months, side]) n.hidden = !ready;
      for (const n of [head, mid]) n.hidden = !ready || page;
      pane.hidden = !ready || !page; root.dataset.parts = ready && s.views.length ? '1' : ''; root.dataset.page = ready && page ? '1' : '';
      if (!ready) { rowsNow = []; last = {}; drawn = ''; shutMenu(); wait.replaceChildren(mk(doc, 'p', '', s.say), ...(s.state === 'failed' ? [btn('btn', 'retry', '다시 열기')] : [])); wait.setAttribute('role', 'status'); return; }
      const fk = JSON.stringify(s.filters);
      if (fk !== last.filters) { const a = doc.activeElement, hold = a && filters.contains(a) ? a.dataset.b : ''; last.filters = fk; filters.replaceChildren(...s.filters.map(f => { const b = btn('', 'filter', f.n ? `${f.label} ${f.n}` : f.label, { key: f.key }); b.setAttribute('aria-pressed', String(f.on)); return b; })); if (hold) [...filters.children].find(n => n.dataset.b === hold)?.focus({ preventScroll: true }); }
      if (doc.activeElement !== q && q.value !== s.q) q.value = s.q;
      paintMonths(s); paintPage(s.page);
      const lk = `${s.filters.find(f => f.on)?.key}|${s.q}|${s.months.all.on || s.months.half?.label || s.months.rows.find(r => r.on)?.key}|${s.year}`;
      if (menuRow && !s.rows.some(r => r.id === menuRow)) shutMenu();
      rowsNow = s.rows; none.hidden = !s.none; none.textContent = s.none; scroll.hidden = !!s.none;
      const at = rowsNow.findIndex(r => r.id === s.sel), here = at >= 0 && s.picked ? s.sel : '', turned = lk !== last.list;
      if (turned) { last.list = lk; scroll.scrollTop = 0; }
      if (turned ? at > 0 : here && here !== last.here) bring(at);
      last.here = here;
      paintRows(true); paintSide(s); paintFoot(s.foot);
      const tk = JSON.stringify(s.toast);
      if (tk !== last.toast) { last.toast = tk; toast.hidden = !s.toast; toast.replaceChildren(...(s.toast ? [mk(doc, 'span', '', s.toast.text), ...(s.toast.undo ? [btn('', 'undo', '되돌리기')] : [])] : [])); }
      if (came) { const n = page ? pane : scroll.hidden ? null : scroll; n?.focus({ preventScroll: true }); }
      if (first) measure();
    },
    /* 계정이 바뀌었다: 앞 계정의 거래를 화면에서 지운다 */
    clear() { scene = null; last = {}; runs = new Map(); blocks.forget(); drawn = ''; rowsNow = []; rollWas = null; narrow = null; q.value = ''; shutMenu(); under(false); for (const n of [filters, months, pad, pane, side, foot, toast, wait]) n.replaceChildren(); wait.hidden = false; toast.hidden = true; scroll.scrollTop = 0; },
    title: () => (scene && !pane.hidden ? pane : scene && !mid.hidden ? (scroll.hidden ? h1 : scroll) : h1),
    dispose() { for (const [t, k, fn] of on) t.removeEventListener(k, fn); ro?.disconnect(); host.replaceChildren(); },
  };
}
