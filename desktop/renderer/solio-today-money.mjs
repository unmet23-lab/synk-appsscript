/* 솔리오 「오늘」의 돈 줄 읽기(2026-12-16, docs/디자인/솔리오_돈줄_20261216/README.md). DOM이 없다.
   매출 장부의 요약(본체 revenue-today.cjs)을 목록 한 줄과 자세히로 옮긴다. 원천은 가게 업무(ops) 그대로이고, 회계 봇의 일은 이 줄들이다.
   줄 다섯: 잔금 받기(due), 영수증 가르기(receipts), 다음 달 챙길 돈(ahead), 지난달 정리(close), 부가세 신고 자료(vat).
   여기서는 세금 액수를 계산하지 않는다(참고용 예상 금액은 받은 파일로 채운 장부, solio-tax-today.mjs에서만 보여 준다). 여기서는 글과 동작만 정하고, 계약의 꼴로 세우는 일은 solio-today-list.mjs의 fromMoney가 한다.
   이 모듈의 고정 글에는 가운뎃점과 줄표를 쓰지 않는다 */
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const num = v => Number(str(v) || 0);
/* 돈 뒤의 조사는 끝 글자의 받침으로 고른다. 숫자는 읽는 소리(영 일 이 삼 사 오 육 칠 팔 구)로 본다. 「USD 9.99를」, 「USD 20.01로」 */
const DIGIT_END = ['ㅇ', 'ㄹ', '', 'ㅁ', '', '', 'ㄱ', 'ㄹ', 'ㄹ', ''];
function endOf(w) {
  const c = str(w).trim().slice(-1), k = c.charCodeAt(0) - 0xac00;
  if (/\d/.test(c)) return DIGIT_END[Number(c)];
  if (!(k >= 0 && k <= 11171) || k % 28 === 0) return '';
  return k % 28 === 8 ? 'ㄹ' : 'ㄴ';
}
const eul = w => `${w}${endOf(w) ? '을' : '를'}`;
const euro = w => `${w}${endOf(w) && endOf(w) !== 'ㄹ' ? '으로' : '로'}`;

/* 원은 쉼표와 「원」, 그 밖의 통화는 통화 이름을 앞에 둔다 */
export function moneyOf(amount, currency = 'KRW') {
  const t = str(amount), neg = t.startsWith('-') ? '-' : '', [int, dec] = t.replace('-', '').split('.');
  const body = (int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (dec ? '.' + dec : '');
  return currency === 'KRW' ? `${neg}${body}원` : `${neg}${currency} ${body}`;
}
const unsigned = v => str(v).replace('-', '');
const monthWord = m => `${Number(str(m).slice(5, 7))}월`;
const dayWord = (d, today) => `${str(d).slice(0, 4) === str(today).slice(0, 4) ? '' : `${str(d).slice(0, 4)}년 `}${Number(str(d).slice(5, 7))}월 ${Number(str(d).slice(8, 10))}일`;
const halfWord = key => (str(key).endsWith('Y') ? '한 해' : str(key).endsWith('H2') ? '하반기' : '상반기');
const hello = shop => (flat(shop) ? `안녕하세요, ${flat(shop)}입니다.` : '안녕하세요.');
/* 「11월보다 600,000원 덜」처럼 견준 말. 같으면 빈 글 */
const versus = (delta, before, currency, more, less) => (num(delta) === 0 ? '' : `${monthWord(before)}보다 ${moneyOf(unsigned(delta), currency)} ${num(delta) > 0 ? more : less}`);

export const MONEY_OPEN = '매출 관리에서 자세히';
const openAct = { id: 'book', label: MONEY_OPEN, kind: 'open', run: { open: true } };
const seenAct = { id: 'seen', label: '확인했어요', kind: 'mark', mark: 'seen', go: true };
/* 안내를 보낸 뒤에도 일주일이 지나도록 들어오지 않으면 지문이 바뀌어 다시 선다 */
const weekOf = days => Math.max(0, Math.floor(days / 7));

/* 받은 돈을 적는 동작. 누를 때 본 금액과 기한을 함께 보내고, 본체가 지금 장부와 같은지 다시 본다 */
const receivedAct = d => ({ id: 'received', label: '받았어요', kind: 'do', ends: true,
  run: { do: 'received', ref: d.ref, amount: d.amount, due: d.due }, say: `${eul(moneyOf(d.amount, d.currency))} 오늘 받은 돈으로 적었습니다.` });

const receivable = d => !d.doubt && d.twice !== true && (!d.deal || d.deal.canReceive === true);
const CANT_RECEIVE = d => (d.doubt === 'reopened' ? '돌려준 돈이 있는 건이라 받을 돈이 다를 수 있습니다. 깎아 준 것인지 매출 관리에서 먼저 정해 주세요.' : d.doubt ? '같은 날 같은 금액의 거래가 겹쳐 적혀 있어 받을 돈이 다를 수 있습니다. 매출 관리에서 먼저 확인해 주세요.' : d.twice === true ? '오늘 같은 금액을 이미 받은 것으로 적었습니다. 두 번 받은 것이 맞으면 매출 관리에서 적어 주세요.' : '견적과 이어진 건입니다. 받은 돈은 매출 관리의 「견적에서 수금까지」에서 적어 주세요.');

/* ── 잔금 받기 ── */
const doubtLine = d => (d.doubt === 'reopened' ? '돌려준 돈을 깎아 준 것인지 정해야 합니다.' : '같은 날 같은 금액의 거래가 겹쳐 적혀 있습니다.');
function dueRow(d, { today, shop, paid, at = 0 }) {
  const won = moneyOf(d.amount, d.currency), when = dayWord(d.due, today), days = Math.abs(Number(d.days) || 0);
  const line = d.late ? `입금 기한이 ${days}일 지났습니다.` : days === 0 ? '입금 기한이 오늘입니다.' : `입금 기한이 ${when}입니다.`;
  const canReceive = receivable(d);
  // 가게 업무의 입금 기록에는 다 받은 건이거나 장부에 먼저 확인할 거래가 있는 건이면 손님께 재촉하는 글을 짓지 않는다
  const draft = paid || d.doubt ? '' : d.late
    ? `${hello(shop)} 남은 잔금 ${won}의 입금 기한이 ${when}이었습니다. 이미 보내셨다면 이 안내는 넘겨 주세요. 아직이시라면 편하실 때 보내 주시고, 궁금하신 점은 알려 주세요.`
    : `${hello(shop)} 남은 잔금 ${won}의 입금 기한이 ${when}입니다. 이미 보내셨다면 이 안내는 넘겨 주세요. 궁금하신 점은 편하게 알려 주세요.`;
  const receive = canReceive ? [{ ...receivedAct(d), go: paid }] : [];
  return { key: ['money-due', d.ref], band: d.late || days === 0 ? 'now' : 'week', rank: (d.late || days === 0 ? 198 : 790) + at / 1000,
    title: d.doubt ? `${flat(d.ref)} 잔금 확인하기` : `${flat(d.ref)} 잔금 ${won} 받기`, line: d.doubt ? doubtLine(d) : line, meta: '', fp: [d.ref, d.amount, d.due, d.late ? weekOf(days) : 'soon', paid ? 'paid' : '', d.doubt || ''],
    // 여기서 적을 수 없는 건이면 장부에 적으라고 하지 않는다. 무엇을 먼저 할지는 note가 말한다
    lead: paid ? `가게 업무의 입금 기록에는 다 받은 것으로 나옵니다.${canReceive ? ' 받은 것이 맞으면 장부에도 적어 주세요.' : ''}` : line,
    table: [[d.doubt ? '장부에 남은 돈' : '받을 돈', d.doubt && d.left ? moneyOf(d.left, d.currency) : won], ['입금 기한', when], ...(flat(d.dept) ? [['맡은 곳', flat(d.dept)]] : [])],
    draft: draft ? { text: draft, label: '안내문 초안' } : null, facts: [],
    note: canReceive ? '' : CANT_RECEIVE(d),
    acts: [...(draft ? [{ id: 'copy', label: '안내문 복사', kind: 'copy', run: { copy: draft }, go: true }, { id: 'sent', label: '보냈어요', kind: 'mark', mark: 'sent' }] : []), ...receive, d.doubt ? { ...openAct, go: true } : openAct] };
}

/* 잔금은 세 줄까지만 세운다. 끝낸 줄을 뺀 다음에 부르므로 셋을 끝내면 다음 셋이 올라온다. 남은 수는 마지막 잔금 줄에 적는다 */
const DUE_ROWS = 3;
export function trimDues(items, more = 0) {
  const dues = items.filter(i => i.id.startsWith('ops:money-due-')).sort((a, b) => a.rank - b.rank);
  const left = Math.max(0, dues.length - DUE_ROWS) + more, keep = new Set(dues.slice(0, DUE_ROWS)), last = dues[Math.min(DUE_ROWS, dues.length) - 1];
  return items.filter(i => !dues.includes(i) || keep.has(i)).map(i => (i === last && left > 0 ? { ...i, detail: { ...i.detail, facts: [...i.detail.facts, `기한이 되었거나 곧 되는 다른 잔금이 ${left}건 더 있습니다. 이 줄들을 끝내면 올라옵니다.`] } } : i));
}

/* ── 영수증 가르기: 한 장씩 보이고, 고르면 다음 장이 나온다 ── */
function receiptsRow(r, { today }) {
  const f = r.first, won = moneyOf(f.amount, f.currency), shop = flat(f.service) || '결제처 모름', when = dayWord(f.date, today);
  const one = x => `${dayWord(x.date, today)}  ${flat(x.service) || '결제처 모름'}  ${moneyOf(x.amount, x.currency)}${x.refund ? ' 환불' : ''}`;
  const rest = Math.max(0, r.count - 1), next = (Array.isArray(r.next) ? r.next : []).map(one);
  const sort = (use, always) => ({ do: 'sort', month: r.month, token: f.token, use, ...(always ? { always: true } : {}) });
  return { key: ['money-receipts', r.month], band: 'now', rank: 300, title: `영수증 ${r.count}건, 가게 일인지 정하기`,
    line: `메일로 온 ${monthWord(r.month)} 결제 가운데 남은 것입니다.`, meta: '', fp: [r.month, f.token, r.count],
    lead: rest ? '이 결제가 가게 일인지 골라 주세요. 고르면 다음 영수증이 나옵니다.' : '이 결제가 가게 일인지 골라 주세요. 마지막 한 건입니다.',
    table: [['결제한 곳', shop], ['날짜', when], [f.refund ? '환불받은 돈' : '금액', won]], draft: null, facts: [], note: '',
    preview: next.length ? { label: '다음에 나올 영수증', text: [...next, ...(rest > next.length ? [`그 밖에 ${rest - next.length}건`] : [])].join('\n') } : null,
    acts: [{ id: 'biz', label: '가게 일이에요', kind: 'do', go: true, run: sort('사업'), say: `${shop} ${eul(won)} 가게 일로 정했습니다.` },
      { id: 'own', label: '개인 결제예요', kind: 'do', run: sort('개인'), say: `${shop} ${eul(won)} 개인 결제로 정했습니다.` },
      ...(f.rule ? [{ id: 'always', label: '이곳은 늘 가게 일이에요', kind: 'do', run: sort('사업', true), say: `${shop} 결제는 앞으로도 가게 일로 셉니다.` }] : []), openAct] };
}

/* ── 다음 달 챙길 돈: 나갈 돈이 더 많을 때만, 달마다 한 번(보름부터 준다) ── */
function aheadRow(a) {
  if (num(a.change) >= 0) return null;
  const m = monthWord(a.month), w = v => moneyOf(v, a.currency), gap = w(unsigned(a.change)), plans = (a.plans || 0) + (a.fixed || 0);
  return { key: ['money-ahead', a.month], band: 'week', rank: 780, title: `${m}에 챙겨 둘 돈 확인하기`,
    line: `나갈 돈이 받기로 한 돈보다 ${gap} 많습니다.`, meta: '', fp: [a.month],
    lead: `${m}에 나갈 돈이 받기로 한 돈보다 ${gap} 많습니다. 기한이 ${m}이 아닌 잔금과 통장 잔고, 세금은 넣지 않았습니다.`,
    table: [['받기로 한 돈', a.receivables ? `${w(a.incoming)} (${a.receivables}건)` : w(a.incoming)], ['나갈 돈', plans ? `${w(a.outgoing)} (${plans}건)` : w(a.outgoing)], ['모자랄 수 있는 돈', gap]],
    draft: null, facts: (Array.isArray(a.fixedItems) ? a.fixedItems : []).map(i => `매달 ${i.day}일 ${flat(i.label)} ${moneyOf(i.amount, i.currency)}`), note: flat(a.reason),
    acts: [seenAct, openAct] };
}

const DOUBT = n => `겹쳤거나 돌려준 돈을 정하지 않은 거래가 ${n}건 있어 금액이 바뀔 수 있습니다. 매출 관리에서 먼저 확인해 주세요.`;

/* ── 지난달 정리: 새 달 열흘 동안 ── */
function closeRow(c) {
  // 그달 장부에 적은 거래가 하나도 없는 달(결제 영수증만 모으는 회원)은 남은 돈이 쓴 돈만큼 빠져 보이므로 쓴 돈만 말한다. 적었다가 다 환불한 달은 넷을 다 보인다
  if (c.booked === 0 && !c.conflicts && !c.doubts && c.now.spend != null) return spendRow(c);
  const m = monthWord(c.month), w = v => (v == null ? '계산하지 못함' : moneyOf(v, c.currency)), d = c.delta;
  const left = c.now.cashLeft == null ? '' : d && d.cashLeft != null ? versus(d.cashLeft, c.before, c.currency, '더 남았습니다.', '덜 남았습니다.') || `${monthWord(c.before)}과 같은 돈이 남았습니다.` : `남은 돈은 ${w(c.now.cashLeft)}입니다.`;
  const cell = (k, more, less) => { const t = d && d[k] != null ? versus(d[k], c.before, c.currency, more, less) : ''; return t ? `${w(c.now[k])} (${t})` : w(c.now[k]); };
  const note = [c.conflicts ? `겹쳐 보이는 영수증 ${c.conflicts}건을 정해야 남은 돈이 나옵니다. 매출 관리에서 골라 주세요.` : '',
    c.unsorted ? `가게 일인지 정하지 않은 영수증 ${c.unsorted}건은 가게에 쓴 돈으로 세었습니다.` : '', c.doubts ? DOUBT(c.doubts) : ''].filter(Boolean).join(' ');
  return { key: ['money-close', c.month], band: 'now', rank: 320, title: `${m} 정리 확인하기`, line: left || `매출은 ${w(c.now.sales)}입니다.`, meta: '', fp: [c.month],
    lead: '남은 돈은 받은 돈에서 가게에 쓴 돈을 뺀 것입니다.',
    table: [['매출', cell('sales', '많음', '적음')], ['받은 돈', cell('net', '많음', '적음')], ['가게에 쓴 돈', cell('spend', '많음', '적음')], ['남은 돈', cell('cashLeft', '많음', '적음')]],
    draft: null, facts: [], note, acts: c.conflicts ? [{ ...openAct, go: true }, { ...seenAct, go: false }] : [seenAct, openAct] };
}

function spendRow(c) {
  const m = monthWord(c.month), d = c.delta, spend = moneyOf(c.now.spend, c.currency);
  const than = d && d.spend != null ? versus(d.spend, c.before, c.currency, '많음', '적음') : '';
  return { key: ['money-close', c.month], band: 'now', rank: 320, title: `${m} 정리 확인하기`, line: `가게에 쓴 돈은 ${spend}입니다.`, meta: '', fp: [c.month],
    lead: '장부에 적은 매출과 입금이 없는 달이라 가게에 쓴 돈만 봅니다.', table: [['가게에 쓴 돈', than ? `${spend} (${than})` : spend]],
    draft: null, facts: [], note: c.unsorted ? `가게 일인지 정하지 않은 영수증 ${c.unsorted}건은 가게에 쓴 돈으로 세었습니다.` : '', acts: [seenAct, openAct] };
}

const normalAct = { id: 'normal', label: '일반과세자예요', kind: 'do', run: { do: 'taxKind', kind: 'normal' }, say: '일반과세자로 적었습니다. 1월과 7월에 여섯 달씩 묶습니다.' };

/* ── 부가세 신고 자료: 신고 기간에만 ── */
function vatRow(v, { today, shop }) {
  // 간이과세자의 7월: 할 일은 없고, 잘못 골랐으면 여기서 되돌린다
  if (v.rest === true) return { key: ['money-vat', str(v.deadline).slice(0, 7)], band: 'week', rank: 330, title: '7월 부가세 신고 확인하기', line: '간이과세자는 보통 1월에 한 번만 신고합니다.', meta: '', fp: [v.key, 'rest'],
    lead: '간이과세자로 적어 두어 이번에는 자료를 묶지 않았습니다. 1월에 지난해 열두 달을 한 번에 묶습니다.', table: [], draft: null, facts: [], note: '', acts: [seenAct, normalAct, openAct] };
  const half = halfWord(v.key), simple = v.kind === 'simple', year = str(v.key).slice(0, 4), until = dayWord(v.deadline, today);
  // 본체의 receiptCount에는 가게 일인지 정하지 않은 영수증도 들어 있다. 보낼 글에는 정한 것만 가게 영수증으로 세고, 정하지 않은 것은 확인이 필요한 쪽에서만 센다
  // 장부에 적은 매출이 정말 없을 때만 매출 문장을 바꾼다. 다른 통화 매출, 환불로 합이 0이 아닌 기간, 확인할 거래가 있는 기간은 전의 문장이다
  // 다른 통화 영수증만 있는 회원은 매출이 없는 쪽이다. 다른 통화 장부 거래 수가 없는 앞 판은 영수증까지 센 foreign으로 본다
  const noSales = !num(v.salesCount) && v.sales != null && num(v.sales) === 0 && !num(v.foreignBooked ?? v.foreign);
  const open = v.unsorted + v.conflicts + (v.foreignOpen || 0), first = v.conflicts > 0 || v.doubts > 0, biz = Math.max(0, num(v.receiptCount) - num(v.unsorted));
  const draft = `${hello(shop)} ${year}년 ${half} 부가세 신고 자료를 보내 드립니다. ${!noSales ? `장부에 적은 매출은 ${v.salesCount}건${v.sales == null ? '' : ` ${moneyOf(v.sales)}`}이고, 가게에 쓴 결제 영수증은 ${biz}건입니다.` : `이 기간 장부에 적은 매출은 없고, 가게에 쓴 결제 영수증은 ${biz}건입니다.`}${v.personal ? ` 개인으로 쓴 결제 ${v.personal}건은 뺐습니다.` : ''}${open ? ` 확인이 필요한 영수증 ${open}건은 표에 적어 두었습니다.` : ''}${v.foreign ? noSales ? ` 다른 통화로 결제한 영수증 ${v.foreign}건은 표에만 적었습니다.` : ` 다른 통화로 적은 ${v.foreign}건은 이 금액에 넣지 않고 표에만 적었습니다.` : ''}${v.doubts ? ` 매출 합계는 확인하고 있는 거래 ${v.doubts}건을 정한 뒤 알려 드리겠습니다.` : ''} 확인 부탁드립니다.`;
  return { key: ['money-vat', str(v.deadline).slice(0, 7)], band: 'now', rank: 330, title: '부가세 신고 자료 보내기', line: `${simple ? `${year}년` : half} 부가세는 ${until}까지 신고합니다.`, meta: `${until}까지`, fp: [v.key],
    lead: '세무사께 보낼 파일 둘과 글입니다. 낼 세금이 얼마인지는 계산하지 않습니다.',
    table: [['기간', `${year}년 ${monthWord(v.from)}부터 ${monthWord(v.to)}까지`], ['매출', !noSales ? `${v.sales == null ? '계산하지 못함' : moneyOf(v.sales)} (${v.salesCount}건)` : '장부에 적은 매출 없음'], ['가게에 쓴 돈', v.spend == null ? '계산하지 못함' : moneyOf(v.spend)], ...(v.personal ? [['뺀 개인 결제', `${v.personal}건`]] : [])],
    draft: { text: draft, label: '보낼 글 초안' },
    facts: [...(v.foreign ? [`다른 통화로 적은 ${v.foreign}건은 파일에만 있고 위 금액에는 넣지 않았습니다.`] : []),
      simple ? '간이과세자라 지난해 열두 달을 묶었습니다.' : '일반과세자에 맞춰 여섯 달을 묶었습니다. 간이과세자는 보통 1월에 지난해 열두 달을 한 번에 신고합니다.'],
    note: [v.conflicts ? `겹쳐 보이는 영수증 ${v.conflicts}건을 정해야 가게에 쓴 돈이 나옵니다. 매출 관리에서 골라 주세요.` : '', v.unsorted ? `가게 일인지 정하지 않은 영수증 ${v.unsorted}건은 파일에 「확인 필요」로 적습니다.` : '', v.doubts ? DOUBT(v.doubts) : ''].filter(Boolean).join(' '),
    acts: [...(first ? [{ ...openAct, go: true }] : []), { id: 'pack', label: '파일 만들기', kind: 'do', go: !first, run: { do: 'packVat', key: v.key } }, ...(first ? [] : [{ id: 'copy', label: '글 복사', kind: 'copy', run: { copy: draft } }]),
      { id: 'sent', label: '보냈어요', kind: 'mark', mark: 'sent' },
      simple ? normalAct
        : { id: 'simple', label: '간이과세자예요', kind: 'do', run: { do: 'taxKind', kind: 'simple' }, say: '간이과세자로 적었습니다. 1월에 한 번, 지난해 열두 달을 묶습니다.' }] };
}

/* ── 매출 폴더에 넣은 파일을 읽지 못했을 때: 다른 돈 줄 대신 이 줄 하나만 선다. 넘기면 잔금이 있어도 다 끝난 것으로 보이므로 고칠 때까지 서 있다 ── */
function filesRow(m) {
  const n = m.unreadCount || m.unread.length;
  return { key: ['money-files', 'in'], band: 'now', rank: 190, title: `읽지 못한 매출 파일 ${n}개 확인하기`, line: '고친 뒤에 잔금과 영수증이 다시 올라옵니다.', meta: '', fp: [n, ...m.unread],
    lead: '매출 관리에 넣은 파일 가운데 읽지 못한 것이 있어 금액을 맞추지 못했습니다. 파일을 고친 뒤 매출 관리에서 「지금 점검」을 눌러 주세요.',
    table: [], draft: null, facts: m.unread.map(flat).filter(Boolean), note: '', acts: [{ ...openAct, go: true }] };
}

/* 가게 업무의 정산 카드에서 건번호와 잔금을 읽는다. 같은 건을 두 줄로 세우지 않으려고 본다.
   입금 기록을 확인하지 못했거나(left null) 더 받은 것으로 나오는(over) 카드도 같은 건이다 */
const CARD_TOTAL = /^확정 합계 ([\d,]+)원$/m, CARD_NAME = /^(.+?님) (?:변경 견적|잔금 안내|정산 확인|추가 요청 확인)/;
const CARD_REF = /^건번호 +(\S.*)$/m, CARD_LEFT = /^잔금 (-?[\d,]+)원$/m, CARD_OVER = /^초과 입금 /m;
export function balanceCards(cards) {
  const out = new Map();
  for (const c of Array.isArray(cards) ? cards : []) {
    if (!isObj(c) || c.kind !== 'balance') continue;
    const ref = CARD_REF.exec(str(c.detail))?.[1]?.trim(), left = CARD_LEFT.exec(str(c.detail))?.[1]?.replace(/,/g, '');
    if (ref) out.set(ref, { id: c.id, left: left ?? null, over: CARD_OVER.test(str(c.detail)), total: CARD_TOTAL.exec(str(c.detail))?.[1]?.replace(/,/g, '') ?? null,
      name: CARD_NAME.exec(flat(c.title))?.[1] || ref, plain: / (?:잔금 안내|정산 확인)$/.test(flat(c.title)) && !/변경 견적/.test(flat(c.title)), live: c.blocked !== true && !!flat(c.draft) });
  }
  return out;
}

/* 이미 줄로 선 정산 카드에 더할 것. week는 기한이 지나고 흐른 주다. 안내를 보낸 뒤 한 주가 더 지나면 합친 줄도 다시 선다 */
function joinOf(d, card, { today }) {
  const won = moneyOf(d.amount, d.currency), same = d.currency === 'KRW' && card.left != null && num(card.left) === num(d.amount);
  return { hold: d.doubt ? { act: { ...openAct, go: true }, title: `${card.name} 잔금 확인하기`, line: doubtLine(d) } : null, table: ['입금 기한', dayWord(d.due, today)], week: d.late ? weekOf(Math.abs(Number(d.days) || 0)) : 0,
    act: !card.over && (same || card.left == null) && receivable(d) ? receivedAct(d) : null,
    note: d.doubt ? CANT_RECEIVE(d) : card.over ? `매출 관리에는 아직 받을 돈이 ${euro(won)} 적혀 있습니다. 더 받은 것이 맞는지 확인해 주세요.`
      : card.left == null ? `매출 관리에는 받을 돈이 ${euro(won)} 적혀 있습니다.`
        : same ? (receivable(d) ? '' : CANT_RECEIVE(d)) : `매출 관리에는 받을 돈이 ${euro(won)} 적혀 있습니다. 금액이 달라 확인이 필요합니다.` };
}

/* 돈 줄의 글과 동작. shown은 이미 줄로 선 가게 업무 카드의 열쇠다.
   rows: 따로 세울 줄. joins: 같은 건을 이미 가게 업무가 세웠으면 그 카드에 더할 것(카드 열쇠 → { table, week, act, hold, note }).
   gone: 장부에 다 받은 것으로 적혀 있어 내려도 되는 카드의 열쇠. 금액이 다르거나 변경 견적이 함께 든 카드는 내리지 않고 쪽글만 더한다.
   hold가 있으면 금액을 먼저 확인해야 하는 건이라 그 카드의 초안과 보냈어요를 거두고 hold를 노란 단추로 둔다 */
export function readMoney(money, { cards = [], shop = '', shown = null } = {}) {
  const rows = [], joins = new Map(), gone = new Set();
  if (!isObj(money) || money.ok !== true || money.empty === true) return { rows, joins, gone };
  const ctx = { today: str(money.today), shop }, known = balanceCards(cards);
  if (Array.isArray(money.unread) && money.unread.length) return { rows: [filesRow(money)], joins, gone };
  for (const [at, d] of (Array.isArray(money.due) ? money.due : []).entries()) {
    const card = known.get(str(d.ref).trim());
    // 다 받은 것으로 나오는 카드는 할 일이 아니다. 장부에 적을 줄을 따로 세운다
    if (card && card.left !== '0' && (shown ? shown.has(card.id) : card.live)) joins.set(card.id, joinOf(d, card, ctx));
    else rows.push(dueRow(d, { ...ctx, at, paid: card?.left === '0' || card?.over === true }));
  }
  for (const p of Array.isArray(money.paid) ? money.paid : []) {
    const card = known.get(str(p.ref).trim());
    if (!card || card.left === '0' || card.over) continue;
    if (card.plain && card.total != null && num(card.total) === num(p.amount)) gone.add(card.id);
    else joins.set(card.id, { hold: null, table: null, week: 0, act: null, note: `매출 관리에는 ${eul(moneyOf(p.amount, 'KRW'))} 다 받은 것으로 적혀 있습니다. 보내기 전에 금액을 확인해 주세요.` });
  }
  if (isObj(money.receipts) && isObj(money.receipts.first)) rows.push(receiptsRow(money.receipts, ctx));
  if (isObj(money.ahead)) { const r = aheadRow(money.ahead); if (r) rows.push(r); }
  if (isObj(money.close) && isObj(money.close.now)) rows.push(closeRow(money.close));
  if (isObj(money.vat)) rows.push(vatRow(money.vat, ctx));
  return { rows, joins, gone };
}
