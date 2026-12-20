/* 「내 가게」의 요금제와 크레딧 구역(2단계 설계 10장)과 오늘 목록의 돈 줄 셋.
   서버가 준 상태를 글과 단추로만 바꾼다. 값을 셈하거나 거두는 일은 회사 서버가 하고, 여기서는 받은 금액을 그대로 보이고 그대로 돌려보낸다.
   plan: solio-plan.cjs가 거른 서버 상태, work: 솔리오 일 상태({open, plan, top, level, use}), ui: 펼침과 확인 기다림. */

const str = v => (typeof v === 'string' ? v : '');
const int = v => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const DAY_RE = /^(\d{4})-(\d\d)-(\d\d)$/;

export const PLAN_TEXT = Object.freeze({
  name: '요금제와 크레딧',
  see: '요금제 보기',
  fold: '접기',
  test: '시험 결제입니다. 실제 돈은 나가지 않습니다.',
  free: '무료',
  basic: '기본',
  ultra: '울트라',
  plan: '요금제',
  nextPay: '{plan}, 다음 결제는 {day}',
  endsOn: '{plan}, {day}에 끝납니다',
  changesUp: '{plan}, {day}부터 울트라로 바뀝니다',
  changesDown: '{plan}, {day}부터 기본으로 바뀝니다',
  reader: '독자 특전으로 기본을 쓰고 있습니다. {day}까지입니다.',
  use: '봇이 쓴 양',
  useLine: '이대로면 이번 달 포함된 양의 {pct}%',
  useOver: '이대로면 이번 달 포함된 양을 넘습니다. 넘는 날에는 다음 날 다시 일합니다.',
  credits: '크레딧',
  creditsLine: '{n}개 남았습니다. 가장 먼저 없어지는 날은 {day}입니다.',
  creditsNone: '남은 크레딧이 없습니다.',
  creditsLeft: '{n}개 남았습니다.',
  frozenRow: '확인 중인 크레딧',
  frozen: '{n}개, 확인이 끝날 때까지 쓰지 않습니다.',
  backRow: '돌려드리는 돈',
  refunding: '{won}, 돌려드리는 중입니다.',
  checking: '{won}, 확인한 뒤 돌려드립니다.',
  backBoth: '{a}은 돌려드리는 중이고, {b}은 확인한 뒤 돌려드립니다.',
  late: '카드 결제가 되지 않았습니다. {day}까지는 지금처럼 쓰실 수 있고, 카드를 바꾸면 바로 이어집니다.',
  lateAgain: '{day} 오전에 한 번 더 결제해 봅니다.',
  overdue: '이번 달 결제를 아직 하지 못했습니다. {day}까지는 지금처럼 쓰실 수 있고, 그때까지 결제되지 않으면 무료로 바뀝니다.',
  busy: '앞의 결제를 확인하고 있습니다. 끝나면 여기에 바로 보입니다.',
  reading: '요금제 상태를 읽고 있습니다.',
  readFail: '요금제 상태를 읽지 못했습니다. 잠시 뒤 다시 읽습니다.',
  seat: '울트라 자리가 다 차서 예약을 지우고 기본으로 결제했습니다.',
  perMonth: '월 {won}',
  zero: '0원',
  whenFree: '매주 월요일 아침에 일합니다',
  whenBasic: '매일 밤에 일합니다',
  whenUltra: '매일 아침, 낮, 밤에 일합니다',
  give: '매달 크레딧 {n}개',
  giveNone: '딸린 크레딧 없음',
  seats: '남은 자리 {n}',
  now: '지금 요금제',
  startBasic: '기본으로 시작',
  startUltra: '울트라로 시작',
  readerMark: '독자 특전으로 쓰는 중',
  up: '다음 결제일부터 울트라로',
  down: '다음 결제일부터 기본으로',
  stop: '다음 결제일에 끊기',
  full: '자리가 다 찼습니다',
  reserved: '예약했습니다',
  card: '카드',
  cardLine: '{name} {last4}',
  // 결제사가 카드 이름과 끝 네 자리를 주지 않은 카드
  cardUnnamed: '등록한 카드',
  cardChange: '카드 바꾸기',
  cardForget: '카드 지우기',
  nextRow: '다음 결제',
  nextRowLine: '{day}, {won}',
  reserve: '예약',
  reserveUp: '{day}부터 울트라, 월 {won}',
  reserveDown: '{day}부터 기본, 월 {won}',
  reserveStop: '{day}에 끊습니다',
  keep: '예약 취소',
  charge: '충전',
  chargeLine: '크레딧 하나에 100원, 1년 동안 씁니다.',
  pack: '{n}개 {won}',
  quit: '끊기',
  quitBack: '지금 끊고 돌려받기',
  quitNow: '지금 끊기',
  quitHeld: '봇이 쓰고 있는 크레딧이 있어 끝난 뒤에 끊을 수 있습니다.',
  refund: '충전 돌려받기',
  refundLine: '{n}개, {day}까지',
  refundAct: '{won} 돌려받기',
  lateOnly: '결제가 밀린 동안에는 요금제를 바꾸거나 충전할 수 없습니다.',
  confirm: '확인',
  cancel: '취소',
  askJoin: '{plan} 월 {won}으로 시작합니다. 브라우저에 카드 등록 창이 열리고, 등록하면 첫 달이 결제됩니다.',
  askCard: '브라우저에 카드 등록 창이 열립니다. 새 카드를 등록하면 다음 결제부터 그 카드로 나갑니다.',
  askCardLate: '브라우저에 카드 등록 창이 열립니다. 새 카드를 등록하면 밀린 {won}이 바로 결제됩니다.',
  askUp: '{day}부터 울트라 월 {won}으로 바뀝니다. 그때 자리가 남아 있어야 바뀝니다.',
  askDown: '{day}부터 기본 월 {won}으로 바뀝니다.',
  askStop: '{day}에 끊습니다. 그때까지는 지금처럼 쓰실 수 있습니다.',
  askBuy: '{card}{ro} {won}을 결제합니다.',
  askBuyNew: '브라우저에 카드 등록 창이 열리고, 등록하면 {won}이 결제됩니다.',
  askQuit: '지금 끊으면 {won}을 돌려드립니다. 남은 딸린 크레딧은 없어집니다.',
  askQuitCheck: '지금 끊으면 확인한 뒤 {won}을 돌려드립니다. 남은 딸린 크레딧은 없어집니다.',
  askQuitNone: '지금 끊습니다. 돌려드릴 금액은 없고, 남은 딸린 크레딧은 없어집니다.',
  askQuitLate: '지금 끊습니다. 밀린 요금은 결제하지 않습니다.',
  askRefund: '충전한 크레딧 {n}개가 없어지고 {won}을 돌려드립니다.',
  askForget: '등록한 카드를 지웁니다. 다음에 결제할 때 다시 등록하시면 됩니다.',
  terms: '약관 보기',
  todayLate: '카드 결제가 되지 않았습니다',
  todayLateLine: '{day}까지는 지금처럼 쓰실 수 있습니다. 카드를 바꾸면 바로 이어집니다.',
  todayReader: '독자 특전이 {when} 끝납니다',
  todayReaderLine: '그 뒤에는 무료로 이어지고, 이어서 쓰시려면 요금제를 고르시면 됩니다.',
  todayReaderClosed: '그 뒤에는 무료로 이어집니다.',
  todaySoon: '충전한 크레딧 {n}개가 {when} 없어집니다',
  todaySoonLine: '없어지기 전에 쓰시거나, 쓰지 않으실 거면 남은 만큼 돌려받으실 수 있습니다.',
  open: '내 가게에서 보기',
  today: '오늘',
  tomorrow: '내일',
  dayAfter: '모레',
  three: '사흘 뒤',
  days: '{n}일 뒤',
  twoWeeks: '2주 뒤',
});

/* 누른 일이 안 됐을 때의 글. 돈이 나가지 않은 것이 분명한 때에만 그렇게 적는다 */
const FAIL = Object.freeze({
  DECLINED: '카드사가 결제를 받지 않았습니다. 돈은 나가지 않았습니다. 카드를 바꾸거나 잠시 뒤 다시 눌러 주세요.',
  LATER: '지금은 결제를 받을 수 없습니다. 돈은 나가지 않았습니다. 한 시간쯤 뒤에 다시 눌러 주세요.',
  CLOSED: '지금은 새로 결제할 수 없습니다. 돈은 나가지 않았습니다.',
  CHANGED: '그사이 내용이 바뀌었습니다. 바뀐 내용을 확인하고 다시 눌러 주세요.',
  CHECKING: '결제 기록을 확인하고 있습니다. 확인이 끝나면 다시 하실 수 있습니다.',
  HELD: '봇이 쓰고 있는 크레딧이 있습니다. 그 일이 끝난 뒤에 다시 눌러 주세요.',
  FROZEN: '확인하고 있는 크레딧이라 지금은 돌려받을 수 없습니다. 확인이 끝나면 다시 하실 수 있습니다.',
  LATE: '밀린 결제를 먼저 마쳐 주세요. 카드를 바꾸면 바로 이어집니다.',
  CARD: '등록한 카드가 없습니다. 카드부터 등록해 주세요.',
  FULL: '울트라 자리가 다 찼습니다. 돈은 나가지 않았습니다.',
  ROOM: '크레딧을 더 담을 자리가 없습니다. 남은 크레딧을 먼저 써 주세요. 돈은 나가지 않았습니다.',
  TOO_MANY: '오늘은 카드 등록 창을 더 열 수 없습니다. 내일 다시 눌러 주세요.',
  BUSY: '결제를 처리하고 있습니다. 잠시 뒤 다시 눌러 주세요.',
  LOGIN: 'SYNK 계정으로 로그인한 뒤 다시 눌러 주세요.',
  RATE: '짧은 시간에 여러 번 눌렀습니다. 잠시 뒤 다시 눌러 주세요.',
  BROWSER: '브라우저를 열지 못했습니다. 다시 눌러 주세요.',
  NETWORK: '회사 서버의 답을 받지 못했습니다. 잠시 뒤 바뀐 내용이 여기에 보입니다.',
});
const FAIL_OTHER = '그사이 상태가 바뀌었습니다. 지금 내용을 확인하고 다시 눌러 주세요.';

/* 실패 코드를 글로. 결제를 확인하는 중이면 구역이 이미 그렇게 말하고 있으니 따로 적지 않는다 */
export function failWords(code, plan = null) {
  if (!code || (code === 'BUSY' && plan?.busy)) return '';
  // 결제 결과를 기다리는 중이다. 상태가 아직 그렇게 말하지 않으면 여기서 말한다(같은 충전을 다시 눌러도 본체가 같은 요청 번호로 보낸다)
  if (code === 'WAITING') return plan?.busy ? '' : PLAN_TEXT.busy;
  return Object.hasOwn(FAIL, code) ? FAIL[code] : FAIL_OTHER;
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ''));
const num = n => int(n).toLocaleString('en-US');
export const wonWords = n => `${int(n).toLocaleString('en-US')}원`;
const planName = id => PLAN_TEXT[id] || PLAN_TEXT.free;
// 결제일과 만료일은 회사 서버가 한국 날짜로 준다. 오늘도 PC의 시간대와 상관없이 한국 날짜로 센다
const midnight = t => { const d = new Date(t + 9 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

/* 'YYYY-MM-DD'를 「1월 17일」로. 반년보다 먼 날만 해를 붙인다(12월에 보는 다음 달 결제일에는 붙이지 않는다). 날짜가 아니면 빈 글 */
export function dayWords(day, now = Date.now()) {
  const m = DAY_RE.exec(str(day));
  if (!m) return '';
  const far = Math.abs(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - midnight(now)) > 183 * 864e5;
  return `${far ? `${Number(m[1])}년 ` : ''}${Number(m[2])}월 ${Number(m[3])}일`;
}

/* 오늘부터 그날까지 남은 날. 날짜가 아니면 null */
export function daysUntil(day, now = Date.now()) {
  const m = DAY_RE.exec(str(day));
  return m ? Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - midnight(now)) / 864e5) : null;
}

function soonWords(days) {
  if (days <= 0) return PLAN_TEXT.today;
  if (days === 1) return PLAN_TEXT.tomorrow;
  if (days === 2) return PLAN_TEXT.dayAfter;
  if (days === 3) return PLAN_TEXT.three;
  if (days === 14) return PLAN_TEXT.twoWeeks;
  return fill(PLAN_TEXT.days, { n: days });
}

const WHEN = { free: PLAN_TEXT.whenFree, basic: PLAN_TEXT.whenBasic, ultra: PLAN_TEXT.whenUltra };
const paid = plan => plan?.from === 'paid';
const sellable = plan => plan?.sell === true;
// 카드가 있는지는 카드 객체로만 가른다. 이름과 끝 네 자리가 비었어도 카드 줄과 결제 확인 글은 「등록한 카드」로 선다(보낼 값과 같은 잣대)
const cardWords = card => (isObj(card) ? fill(PLAN_TEXT.cardLine, { name: str(card.name), last4: str(card.last4) }).trim() || PLAN_TEXT.cardUnnamed : '');
// 카드 글 뒤의 조사. 끝 글자를 읽은 소리에 받침이 있으면(ㄹ은 빼고) 「으로」다(0 영, 3 삼, 6 육, 「국민」)
const roOf = words => {
  const ch = str(words).slice(-1);
  if (/\d/.test(ch)) return '036'.includes(ch) ? '으로' : '로';
  const code = ch ? ch.charCodeAt(0) - 0xac00 : -1;
  if (code < 0 || code > 11171) return '로';
  return code % 28 === 0 || code % 28 === 8 ? '로' : '으로';
};

/* 구역 맨 위의 요금제 한 줄 */
function planLine(plan, now) {
  const name = planName(plan.plan);
  if (!paid(plan)) return plan.from === 'reader' ? fill(PLAN_TEXT.reader, { day: dayWords(plan.readerUntil, now) }) : name;
  // 결제가 밀렸거나 결제일이 지났는데 아직 결제하지 못했으면 서버는 지난 기간의 끝날을 준다. 그 날을 다음 결제로 적지 않는다(무엇이 밀렸는지는 구역의 말이 적는다)
  if (plan.late || str(plan.overdue)) return name;
  const day = dayWords(plan.until, now), next = plan.next;
  if (next?.do === 'stop') return fill(PLAN_TEXT.endsOn, { plan: name, day });
  if (next?.do === 'up' || next?.do === 'down') return fill(next.do === 'up' ? PLAN_TEXT.changesUp : PLAN_TEXT.changesDown, { plan: name, day });
  return fill(PLAN_TEXT.nextPay, { plan: name, day });
}

function useLine(work) {
  if (work?.open !== true || !isObj(work.use)) return '';
  const pct = int(work.use.pct);
  return pct > 100 ? PLAN_TEXT.useOver : fill(PLAN_TEXT.useLine, { pct });
}

/* 세 요금제를 나란히 둔 펼친 카드. 지금 것에는 「지금 요금제」, 나머지에는 할 수 있는 일 하나만 단추로 둔다. */
function planColumns(plan) {
  // 독자 특전은 결제한 요금제가 아니라서 무료처럼 시작 단추를 두고, 기본 칸에 특전으로 쓰는 중이라고만 적는다.
  const current = paid(plan) ? plan.plan : plan.from === 'reader' ? '' : 'free', late = !!plan.late, sell = sellable(plan);
  const byId = new Map((Array.isArray(plan.plans) ? plan.plans : []).map(p => [p.id, p]));
  const column = id => {
    const p = byId.get(id), won = int(p?.won), seats = id === 'ultra' ? p?.seats : null;
    const col = { id, name: planName(id), price: id === 'free' ? PLAN_TEXT.zero : fill(PLAN_TEXT.perMonth, { won: wonWords(won) }),
      when: WHEN[id], give: int(p?.credits) ? fill(PLAN_TEXT.give, { n: int(p.credits) }) : PLAN_TEXT.giveNone,
      seats: seats == null ? '' : fill(PLAN_TEXT.seats, { n: int(seats) }), mark: '', act: null };
    if (id === current) return { ...col, mark: PLAN_TEXT.now };
    if (!paid(plan) && plan.from === 'reader' && id === 'basic') col.mark = PLAN_TEXT.readerMark;
    const reserved = plan.next && ((plan.next.do === 'stop' && id === 'free') || (plan.next.do === 'up' && id === 'ultra') || (plan.next.do === 'down' && id === 'basic'));
    if (reserved) return { ...col, mark: PLAN_TEXT.reserved };
    // 결제일이 지났는데 아직 결제하지 못한 동안(overdue)에도 예약은 받지 않는다. 그때 끊기는 「지금 끊기」 줄이 맡는다
    if (late || plan.busy || plan.closing || str(plan.overdue)) return col;
    const full = id === 'ultra' && !int(seats);
    if (!paid(plan)) {
      if (id === 'free' || !sell || !p) return col;
      return full ? { ...col, mark: PLAN_TEXT.full } : { ...col, act: { label: id === 'ultra' ? PLAN_TEXT.startUltra : PLAN_TEXT.startBasic, arg: `plan:join:${id}` } };
    }
    if (id === 'free') return { ...col, act: { label: PLAN_TEXT.stop, arg: 'plan:stop' } };
    if (id === 'ultra') {
      // 판매가 닫혔으면 이미 쓰는 분에게도 울트라 예약은 새로 받지 않는다(내리기, 끊기, 카드는 그대로 둔다)
      if (!plan.quote?.up || !sell) return full ? { ...col, mark: PLAN_TEXT.full } : col;
      return { ...col, act: { label: PLAN_TEXT.up, arg: 'plan:up' } };
    }
    return plan.quote?.down ? { ...col, act: { label: PLAN_TEXT.down, arg: 'plan:down' } } : col;
  };
  return ['free', 'basic', 'ultra'].map(column);
}

/* 펼친 카드 아래의 작은 줄: 카드, 다음 결제, 예약, 충전, 끊기, 충전 돌려받기 */
function smallRows(plan, ui, now) {
  const rows = [], card = cardWords(plan.card), late = !!plan.late, idle = !plan.busy && !plan.closing;
  if (card) {
    const acts = [];
    if (idle) acts.push({ label: PLAN_TEXT.cardChange, arg: 'plan:card' });
    // 밀린 동안에는 카드 바꾸기와 끊기만 한다
    if (idle && plan.forget && !late) acts.push({ label: PLAN_TEXT.cardForget, arg: 'plan:forget' });
    rows.push({ k: 'card', label: PLAN_TEXT.card, text: card, acts });
  }
  if (paid(plan) && !late && !str(plan.overdue) && !plan.next?.do) {
    rows.push({ k: 'next', label: PLAN_TEXT.nextRow, text: fill(PLAN_TEXT.nextRowLine, { day: dayWords(plan.until, now), won: wonWords(plan.won) }), acts: [] });
  }
  if (paid(plan) && plan.next?.do) {
    const day = dayWords(plan.next.at, now), won = wonWords(plan.next.won);
    const text = plan.next.do === 'stop' ? fill(PLAN_TEXT.reserveStop, { day }) : fill(plan.next.do === 'up' ? PLAN_TEXT.reserveUp : PLAN_TEXT.reserveDown, { day, won });
    rows.push({ k: 'reserve', label: PLAN_TEXT.reserve, text, acts: idle && !late && !str(plan.overdue) ? [{ label: PLAN_TEXT.keep, arg: 'plan:keep' }] : [] });
  }
  // 밀린 동안에는 충전 줄 자리에 왜 못 하는지를 둔다. 이름 없는 줄은 빈 칸처럼 보인다
  if (late) rows.push({ k: 'late', label: PLAN_TEXT.charge, text: PLAN_TEXT.lateOnly, acts: [], dim: true });
  if (sellable(plan) && idle && !late) {
    const packs = (Array.isArray(plan.packs) ? plan.packs : []).filter(p => int(p.n));
    rows.push({ k: 'charge', label: PLAN_TEXT.charge, text: PLAN_TEXT.chargeLine,
      acts: packs.map(p => ({ label: fill(PLAN_TEXT.pack, { n: int(p.n).toLocaleString('en-US'), won: wonWords(p.won) }), arg: `plan:buy:${int(p.n)}` })) });
  }
  const quit = plan.quote?.quit;
  if (paid(plan) && idle && quit) {
    rows.push({ k: 'quit', label: PLAN_TEXT.quit, text: quit.held ? PLAN_TEXT.quitHeld : '',
      acts: quit.held ? [] : [{ label: int(quit.back) ? PLAN_TEXT.quitBack : PLAN_TEXT.quitNow, arg: 'plan:quit' }] });
  }
  for (const pack of Array.isArray(plan.credits?.bought) ? plan.credits.bought : []) {
    if (!int(pack.back) || !idle) continue;
    rows.push({ k: `refund:${pack.pay}`, label: PLAN_TEXT.refund, text: fill(PLAN_TEXT.refundLine, { n: num(pack.left), day: dayWords(pack.until, now) }),
      acts: [{ label: fill(PLAN_TEXT.refundAct, { won: wonWords(pack.back) }), arg: `plan:refund:${pack.pay}` }] });
  }
  return rows;
}

/* 지금 상태에서 화면에 서는 단추의 arg. 확인 글과 보낼 값도 그 단추가 설 때만 만든다(단추와 확인과 보내기가 같은 조건을 쓴다) */
function offered(plan) {
  if (!isObj(plan) || (!sellable(plan) && plan.bought !== true)) return new Set();
  return new Set([...planColumns(plan).map(c => c.act?.arg), ...smallRows(plan, {}, 0).flatMap(r => r.acts.map(a => a.arg))].filter(Boolean));
}

/* 확인을 기다리는 동작의 글. 화면은 이 글과 「확인」, 「취소」만 보인다. 동작이 지금 상태에서 할 수 없는 것이면 null */
export function askOf(arg, plan, now = Date.now()) {
  if (!isObj(plan) || typeof arg !== 'string' || !offered(plan).has(arg)) return null;
  const parts = arg.split(':');
  const byId = id => (Array.isArray(plan.plans) ? plan.plans : []).find(p => p.id === id);
  const until = dayWords(plan.until, now);
  switch (parts[1]) {
    case 'join': {
      const p = byId(parts[2]);
      return p ? fill(PLAN_TEXT.askJoin, { plan: planName(p.id), won: wonWords(p.won) }) : null;
    }
    case 'card': return plan.late ? fill(PLAN_TEXT.askCardLate, { won: wonWords(plan.late.won) }) : PLAN_TEXT.askCard;
    case 'up': return plan.quote?.up ? fill(PLAN_TEXT.askUp, { day: until, won: wonWords(plan.quote.up.won) }) : null;
    case 'down': return plan.quote?.down ? fill(PLAN_TEXT.askDown, { day: until, won: wonWords(plan.quote.down.won) }) : null;
    case 'stop': return paid(plan) ? fill(PLAN_TEXT.askStop, { day: until }) : null;
    case 'keep': return null;
    case 'forget': return plan.forget ? PLAN_TEXT.askForget : null;
    case 'buy': {
      const pack = (Array.isArray(plan.packs) ? plan.packs : []).find(p => String(int(p.n)) === parts[2]);
      if (!pack) return null;
      const card = cardWords(plan.card);
      return card ? fill(PLAN_TEXT.askBuy, { card, ro: roOf(card), won: wonWords(pack.won) }) : fill(PLAN_TEXT.askBuyNew, { won: wonWords(pack.won) });
    }
    case 'quit': {
      const quit = plan.quote?.quit;
      if (!quit || quit.held) return null;
      if (plan.late) return PLAN_TEXT.askQuitLate;
      if (!int(quit.back)) return PLAN_TEXT.askQuitNone;
      return fill(quit.check ? PLAN_TEXT.askQuitCheck : PLAN_TEXT.askQuit, { won: wonWords(quit.back) });
    }
    case 'refund': {
      const pack = (Array.isArray(plan.credits?.bought) ? plan.credits.bought : []).find(p => p.pay === parts.slice(2).join(':'));
      return pack && int(pack.back) ? fill(PLAN_TEXT.askRefund, { n: num(pack.left), won: wonWords(pack.back) }) : null;
    }
    default: return null;
  }
}

/* 누른 단추를 서버에 보낼 입력으로. 금액, 약관 판, 카드의 표시, 이번 달 결제 번호, 예약의 표식은 서버가 보여 준 값을 그대로 돌려보내 서버가 바뀐 것을 알아보게 한다.
   충전의 요청 번호는 앱 본체(solio-plan.cjs)가 붙인다. 보낼 것이 없으면 null */
export function planInput(arg, plan) {
  if (!isObj(plan) || typeof arg !== 'string' || !offered(plan).has(arg)) return null;
  const parts = arg.split(':'), terms = str(plan.terms), base = { version: 1 };
  const byId = id => (Array.isArray(plan.plans) ? plan.plans : []).find(p => p.id === id);
  const seen = str(plan.pay) && str(plan.nextTag) ? { pay: str(plan.pay), was: str(plan.nextTag) } : null;
  switch (parts[1]) {
    case 'join': {
      const p = byId(parts[2]);
      return p && p.id !== 'free' ? { ...base, op: 'ticket', for: 'join', plan: p.id, won: int(p.won), terms } : null;
    }
    case 'card': return { ...base, op: 'ticket', for: 'card' };
    // 예약은 화면이 본 기간의 결제 번호와 본 예약의 표식을, 되돌리기는 본 예약의 종류도, 카드 지우기는 본 카드의 표시를 함께 보낸다.
    // 그사이 다른 기기에서 바뀌었으면 서버가 받지 않고 새 상태를 보인다.
    case 'up': return plan.quote?.up && seen ? { ...base, op: 'up', won: int(plan.quote.up.won), terms, ...seen } : null;
    case 'down': return plan.quote?.down && seen ? { ...base, op: 'down', won: int(plan.quote.down.won), terms, ...seen } : null;
    case 'stop': return seen ? { ...base, op: 'stop', ...seen } : null;
    case 'keep': return seen && str(plan.next?.do) ? { ...base, op: 'keep', pay: seen.pay, do: str(plan.next.do), was: seen.was } : null;
    case 'forget': return str(plan.card?.tag) ? { ...base, op: 'forget', card: str(plan.card.tag) } : null;
    case 'buy': {
      const pack = (Array.isArray(plan.packs) ? plan.packs : []).find(p => String(int(p.n)) === parts[2]);
      if (!pack) return null;
      if (!plan.card) return { ...base, op: 'ticket', for: 'credits', pack: int(pack.n), won: int(pack.won), terms };
      return { ...base, op: 'buy', pack: int(pack.n), won: int(pack.won), terms, card: str(plan.card.tag) };
    }
    case 'quit': return plan.quote?.quit ? { ...base, op: 'quit', pay: str(plan.quote.quit.pay), back: int(plan.quote.quit.back) } : null;
    case 'refund': {
      const pay = parts.slice(2).join(':'), pack = (Array.isArray(plan.credits?.bought) ? plan.credits.bought : []).find(p => p.pay === pay);
      return pack ? { ...base, op: 'refund', pay, won: int(pack.back) } : null;
    }
    default: return null;
  }
}

/* 「내 가게」 구역 하나. 산 적이 없고 판매도 닫혀 있으면 요금제 줄(독자 특전일 때)과 봇이 쓴 양만, 둘 다 없으면 구역을 세우지 않는다.
   ui: { open: 펼쳤나, ask: 확인을 기다리는 단추 arg, askText: 확인을 물을 때 보인 글, busy: 보내는 중, fail: 마지막에 보인 실패 글,
         read: 지금 상태를 확인한 형편('wait' 읽는 중, 'fail' 읽지 못함, 그 밖은 확인함) } */
export function planSection(plan, work, ui = {}, now = Date.now()) {
  const base = { key: 'plan', title: PLAN_TEXT.name, rows: [], say: '', note: '', act: null, card: null };
  const use = useLine(work);
  if (!isObj(plan) || (!sellable(plan) && plan.bought !== true)) {
    // lost: 상태를 한 번도 읽지 못했다. out: 로그인이 끊겨 상태를 거둔 뒤에 남은 실패 글(단추 없는 카드의 알림으로 세우고 초점도 그 글이 받는다)
    const reader = isObj(plan) && plan.from === 'reader', lost = !isObj(plan) && ui.read === 'fail', out = isObj(plan) ? '' : str(ui.fail);
    if (!use && !reader && !lost && !out) return null;
    const rows = [];
    // 상태가 없을 때는 봇이 아는 요금제 이름만 적는다. 모르는 값을 「무료」로 적지 않는다
    const known = ['free', 'basic', 'ultra'].includes(work?.plan);
    if (isObj(plan) || (use && known)) rows.push({ k: 'plan', label: PLAN_TEXT.plan, text: isObj(plan) ? planLine(plan, now) : planName(work.plan) });
    if (use) rows.push({ k: 'use', label: PLAN_TEXT.use, text: use });
    return { ...base, rows, say: ui.read === 'fail' ? PLAN_TEXT.readFail : '', card: out ? { columns: [], rows: [], terms: { label: PLAN_TEXT.terms, url: '' }, ask: null, fail: out } : null };
  }
  const rows = [{ k: 'plan', label: PLAN_TEXT.plan, text: planLine(plan, now) }];
  if (use) rows.push({ k: 'use', label: PLAN_TEXT.use, text: use });
  const credits = plan.credits || {};
  if (int(credits.left)) {
    // 가장 먼저 없어지는 날을 모르면 남은 수만 적는다
    const n = int(credits.left).toLocaleString('en-US'), day = dayWords(credits.soon?.until, now);
    rows.push({ k: 'credits', label: PLAN_TEXT.credits, text: day ? fill(PLAN_TEXT.creditsLine, { n, day }) : fill(PLAN_TEXT.creditsLeft, { n }) });
  }
  else if (plan.bought) rows.push({ k: 'credits', label: PLAN_TEXT.credits, text: PLAN_TEXT.creditsNone, dim: true });
  // 확인 중인 크레딧과 돌려드리는 돈은 금액이 있는 줄로 둔다. 머리 옆 작은 글은 시험 결제 안내 하나만 쓴다(여럿이 이어 붙으면 머리가 감긴다)
  if (int(credits.frozen)) rows.push({ k: 'frozen', label: PLAN_TEXT.frozenRow, text: fill(PLAN_TEXT.frozen, { n: int(credits.frozen).toLocaleString('en-US') }), dim: true });
  const back = int(plan.refunding), check = int(plan.checking);
  if (back || check) {
    rows.push({ k: 'back', label: PLAN_TEXT.backRow, text: back && check ? fill(PLAN_TEXT.backBoth, { a: wonWords(back), b: wonWords(check) })
      : back ? fill(PLAN_TEXT.refunding, { won: wonWords(back) }) : fill(PLAN_TEXT.checking, { won: wonWords(check) }) });
  }
  let say = '';
  if (plan.busy) say = PLAN_TEXT.busy;
  else if (plan.late) say = [fill(PLAN_TEXT.late, { day: dayWords(plan.late.until, now) }), plan.late.again ? fill(PLAN_TEXT.lateAgain, { day: dayWords(plan.late.again, now) }) : ''].filter(Boolean).join(' ');
  else if (str(plan.overdue)) say = fill(PLAN_TEXT.overdue, { day: dayWords(plan.overdue, now) });
  // 울트라 예약을 자리가 없어 지운 일은 구역의 말에 한 문장으로 알린다(설계 10장)
  if (plan.notice?.kind === 'seat') say = [say, PLAN_TEXT.seat].filter(Boolean).join(' ');
  const open = ui.open === true;
  // 지금 상태를 확인하지 못한 동안(읽는 중, 읽지 못함)에는 앞서 받은 내용만 보이고 단추는 세우지 않는다.
  // 읽지 못한 까닭은 펼쳤으면 카드의 알림이, 접혔으면 구역의 말이 적는다
  const unsure = ui.read === 'wait' || ui.read === 'fail';
  if (ui.read === 'wait' || (ui.read === 'fail' && !open)) say = [say, ui.read === 'wait' ? PLAN_TEXT.reading : PLAN_TEXT.readFail].filter(Boolean).join(' ');
  const section = { ...base, rows, say, note: plan.test ? PLAN_TEXT.test : '', act: { label: open ? PLAN_TEXT.fold : PLAN_TEXT.see, arg: open ? 'plan:fold' : 'plan:open', name: `${PLAN_TEXT.name} ${open ? PLAN_TEXT.fold : PLAN_TEXT.see}` } };
  if (!open) return section;
  // 보내는 동안에는 확인할 때 본 글을 그대로 둔다(그사이 새 상태가 와도 보낸 금액과 다른 글을 보이지 않는다)
  const ask = typeof ui.ask !== 'string' ? null : ui.busy === true && str(ui.askText) ? ui.askText : unsure ? null : askOf(ui.ask, plan, now);
  const columns = planColumns(plan), small = smallRows(plan, ui, now);
  section.card = {
    columns: unsure ? columns.map(c => ({ ...c, act: null })) : columns, rows: unsure ? small.map(r => ({ ...r, acts: [] })) : small,
    terms: { label: PLAN_TEXT.terms, url: str(plan.termsUrl) },
    ask: ask ? { text: ask, arg: ui.ask, busy: ui.busy === true, acts: [{ label: PLAN_TEXT.confirm, arg: 'plan:confirm', go: true }, { label: PLAN_TEXT.cancel, arg: 'plan:cancel', go: false }] } : null,
    fail: str(ui.fail) || (ui.read === 'fail' ? PLAN_TEXT.readFail : ''),
    // 묻지 않고 보내는 일(예약 취소)이 도는 동안: 단추는 그 자리에 두되 쉬는 것으로 보인다
    busy: ui.busy === true && !ask,
  };
  return section;
}

/* 오늘 목록의 돈 줄은 셋뿐이다. 사라고 조르는 줄은 세우지 않는다. 묶음은 오늘 목록의 이름(now, week)을 그대로 쓴다 */
export function planTodayRows(plan, now = Date.now()) {
  if (!isObj(plan)) return [];
  const rows = [], open = { label: PLAN_TEXT.open, arg: 'room:shop:plan' };
  if (plan.late && paid(plan)) {
    rows.push({ src: 'plan', key: 'plan-late', band: 'now', rank: 30, title: PLAN_TEXT.todayLate,
      line: fill(PLAN_TEXT.todayLateLine, { day: dayWords(plan.late.until, now) }), act: open, fp: ['plan-late', str(plan.late.until)] });
  }
  const reader = daysUntil(plan.readerUntil, now);
  if (plan.from === 'reader' && reader !== null && reader >= 0 && reader <= 3) {
    rows.push({ src: 'plan', key: 'plan-reader', band: 'week', rank: 120, title: fill(PLAN_TEXT.todayReader, { when: soonWords(reader) }),
      line: sellable(plan) ? PLAN_TEXT.todayReaderLine : PLAN_TEXT.todayReaderClosed, act: open, fp: ['plan-reader', str(plan.readerUntil)] });
  }
  const bought = isObj(plan.credits?.soonBought) ? plan.credits.soonBought : null, gone = daysUntil(bought?.until, now);
  if (bought && int(bought.n) && gone !== null && gone >= 0 && gone <= 14) {
    rows.push({ src: 'plan', key: 'plan-soon', band: 'week', rank: 130, title: fill(PLAN_TEXT.todaySoon, { n: int(bought.n).toLocaleString('en-US'), when: soonWords(gone) }),
      line: PLAN_TEXT.todaySoonLine, act: open, fp: ['plan-soon', str(bought.until), int(bought.n)] });
  }
  return rows;
}

/* 화면 글 검사용(가운뎃점, 줄표) */
export const allPlanStrings = () => [...Object.values(PLAN_TEXT), ...Object.values(FAIL), FAIL_OTHER];
