/* 「내 가게」 맡기기 구역과 오늘 목록의 맡기기 줄(3단계 설계 10장). 회사 서버의 상태(본체 solio-hand.cjs가 거른 것)와
   내 가게 정보로 구역 장면, 묻는 글, 보낼 값, 오늘 목록 줄을 짓는다. 크레딧 수와 날은 서버가 셈한 것을 그대로 보이고 여기서 셈하지 않는다.
   요청서는 AI를 부르지 않고 내 가게 정보의 칸에서 옮긴다. 화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */
import { dayWords } from './solio-plan-model.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const int = v => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ''));
const num = n => int(n).toLocaleString('en-US');
// 문장을 잇는다. 끝에 마침표가 없는 문장(SYNK가 적은 글 포함)에는 붙인다
const para = (...parts) => parts.map(p => str(p).trim()).filter(Boolean).map(p => (/[.!?。]$/.test(p) ? p : p + '.')).join(' ');

export const HAND_TEXT = Object.freeze({
  name: '맡기기',
  see: '맡기기 보기',
  fold: '접기',
  intro: 'SYNK에 일을 맡길 수 있습니다. 요청서는 내 가게 정보로 써 두었습니다.',
  noName: '내 가게 정보에 가게 이름을 적으면 요청서를 써 둡니다.',
  brief: '요청서',
  briefFrom: '내 가게 정보에서 옮겼습니다. 고칠 것이 있으면 그 칸을 고쳐 주세요.',
  briefWait: '내 가게 정보를 읽고 있습니다.',
  briefFail: '내 가게 정보를 읽지 못해 요청서를 쓰지 못했습니다.',
  blank: '아직 적지 않았습니다.',
  fix: '고치기',
  reading: '맡긴 일을 읽고 있습니다.',
  readFail: '맡긴 일을 읽지 못했습니다. 잠시 뒤 다시 읽습니다.',
  offer: '{gets}, 수정 {fixes}번. 보통 {n}크레딧이고 맡긴 날부터 {days}일 안에 드립니다.',
  offerNoFix: '{gets}. 보통 {n}크레딧이고 맡긴 날부터 {days}일 안에 드립니다.',
  askAct: '견적 받기',
  dayFull: '오늘은 의뢰를 더 보낼 수 없습니다. 내일 다시 보내 주세요.',
  asked: 'SYNK에 보냈습니다. 보통 하루 안에 견적이 옵니다.',
  withdraw: '의뢰 거두기',
  quotedShort: '견적이 왔습니다.',
  quoted: '견적이 왔습니다. {n}크레딧에 {gets}, 수정 {fixes}번입니다.',
  quotedNoFix: '견적이 왔습니다. {n}크레딧에 {gets}입니다.',
  quotedDays: '결과물은 맡긴 날부터 {days}일 안에 드립니다.',
  quotedDue: '결과물은 맡긴 날부터 {days}일 안에 드리고, 오늘 맡기면 {day}까지입니다.',
  hold: '맡기면 충전한 크레딧 {bought}개 가운데 {n}개를 맡아 둡니다.',
  holdOff: '맡기면 울트라 할인 {d}크레딧을 빼고, 충전한 크레딧 {bought}개 가운데 {n}개를 맡아 둡니다.',
  need: '맡기려면 충전한 크레딧 {n}개가 필요합니다.',
  needOff: '울트라 할인 {d}크레딧을 빼고 충전한 크레딧 {n}개가 필요합니다.',
  lack: '지금 충전한 크레딧은 {bought}개라 {lack}개 모자랍니다.',
  until: '{day}까지 맡길 수 있습니다.',
  closedNow: '지금은 새로 맡길 수 없습니다.',
  take: '{n}크레딧으로 맡기기',
  charge: '충전하기',
  refuse: '견적 거절',
  held: 'SYNK가 만드는 중입니다. {day}까지 드립니다.',
  heldPlain: 'SYNK가 만드는 중입니다.',
  lateHead: '받을 날이 지났습니다.',
  reclaimNow: '맡긴 크레딧 {n}개를 거둘 수 있습니다.',
  reclaimFrom: '{day}부터 맡긴 크레딧을 거둘 수 있습니다.',
  reclaim: '맡긴 크레딧 거두기',
  made: '결과물이 왔습니다. 따로 누르지 않으면 {day}에 확인한 것으로 봅니다.',
  madePlain: '결과물이 왔습니다.',
  fixesUsed: '약속한 수정 {n}번을 모두 썼습니다.',
  link: '결과물 열기',
  done: '확인했습니다',
  noLink: '결과물 주소를 여기서 열 수 없습니다. 문제 알리기에서 파일이 열리지 않는다고 알려 주세요.',
  trouble: '문제 알리기',
  whyDiff: '약속과 다르다고 알렸습니다.',
  whyOpen: '파일이 열리지 않는다고 알렸습니다.',
  whyFix: '수정을 요청했습니다. 수정할 항목과 원하는 내용은 앱 내 ‘문의’로 따로 남겨 주세요.',
  troubleLine: 'SYNK가 살펴보고 다시 넘기거나 크레딧을 돌려드립니다.',
  check: '결제를 확인한 뒤 마무리합니다.',
  confirm: '확인',
  cancel: '취소',
  pickDiff: '약속과 달라요',
  pickOpen: '파일이 열리지 않아요',
  pickFix: '고칠 곳이 있어요',
  askAsk: '내 가게 정보로 쓴 요청서를 SYNK에 보내고 {name} 견적을 받습니다. 크레딧은 맡길 때만 씁니다.',
  askTake: '충전한 크레딧 {n}개를 맡아 둡니다.',
  askTakeOff: '견적 {list}크레딧에서 울트라 할인 {d}크레딧을 빼고, 충전한 크레딧 {n}개를 맡아 둡니다.',
  askTakeDue: 'SYNK가 {day}까지 만들어 드리고, 수정은 {fixes}번까지 받습니다. 받으실 것은 {gets}입니다.',
  askTakeDueNoFix: 'SYNK가 {day}까지 만들어 드립니다. 받으실 것은 {gets}입니다.',
  askTakeBack: '맡긴 뒤 거두고 싶으면 문의로 SYNK에 알려 주세요. 받을 날이 사흘 지나도 결과물이 없으면 여기서 바로 거둘 수 있습니다.',
  askDone: '{name}의 결과물을 확인했다고 SYNK에 알립니다. 맡아 둔 크레딧 {n}개가 SYNK로 넘어가고 이 일은 끝납니다.',
  askReclaim: '{name}에 맡긴 크레딧 {n}개를 거둡니다. 크레딧은 돌아오고 이 일은 닫힙니다.',
  askTrouble: '{name}에 어떤 문제가 있는지 골라 주세요. 알리면 자동 확인이 멈추고, SYNK가 다시 넘기거나 크레딧을 돌려드립니다.',
  more: '그 전에 끝난 일은 여기에 보이지 않습니다.',
  endDecline: 'SYNK가 이 의뢰를 맡지 않기로 했습니다',
  endForce: 'SYNK가 이 일을 닫았습니다',
  endForceLine: '궁금한 점은 문의해 주세요.',
  endAuto: '{day}에 확인한 것으로 보고 마쳤습니다',
  endOwner: '확인하고 마쳤습니다',
  endStaff: 'SYNK가 마무리했습니다',
  endUsed: '맡긴 크레딧 {n}개가 SYNK로 넘어갔습니다',
  endAllBack: '맡긴 크레딧 {n}개를 모두 돌려드렸습니다',
  endSomeBack: '맡긴 크레딧 {n}개 가운데 {m}개를 돌려드렸습니다',
  endGone: '결제가 취소된 {k}개는 크레딧으로 돌아오지 않습니다',
  endGoneLine: '환불은 결제한 곳에서 확인해 주세요',
  endSplit: '{n}개는 SYNK로 넘어가고 {m}개를 돌려드렸습니다',
  endFrozen: '{k}개는 결제를 확인한 뒤 쓸 수 있습니다',
  endWithdraw: '의뢰를 거두었습니다',
  endRefuse: '견적을 거절했습니다',
  endQuoteOld: '견적 기한이 지나 의뢰가 닫혔습니다',
  endNoQuote: '견적이 오지 않아 의뢰가 닫혔습니다',
  endClosed: '이 일은 닫혔습니다',
  todayQuote: 'SYNK 견적이 왔습니다',
  todayQuoteLine: '{name}, {n}크레딧. {day}까지 맡길 수 있습니다.',
  todayQuoteClosed: '{name}, {n}크레딧. 지금은 새로 맡길 수 없습니다.',
  todayMade: '맡긴 일의 결과물이 왔습니다',
  todayMadeLine: '{name}. 따로 누르지 않으면 {day}에 확인한 것으로 봅니다.',
  todayMadeSoon: '{day}에 확인한 것으로 봅니다',
  todayMadeSoonLine: '{name}. 결과물을 보고 확인하거나 문제를 알려 주세요.',
  todayLate: '받을 날이 지났습니다',
  todayCheck: '결제를 확인한 뒤 마무리합니다',
  todayCheckLine: '{name}. 결제 확인이 끝나면 맡긴 크레딧이 SYNK로 넘어갑니다.',
  todayOffer: '충전한 크레딧으로 SYNK에 일을 맡길 수 있습니다',
  todayOfferLine: '요청서는 써 두었습니다.',
  open: '내 가게에서 보기',
  later: '나중에 하기',
});
const T = HAND_TEXT;

/* 누른 일이 안 됐을 때의 글. 크레딧이 움직이지 않은 것이 분명한 실패만 그렇게 적는다 */
const FAIL = Object.freeze({
  LOGIN: 'SYNK 계정으로 로그인한 뒤 다시 눌러 주세요.',
  RATE: '짧은 시간에 여러 번 눌렀습니다. 잠시 뒤 다시 눌러 주세요.',
  NETWORK: '회사 서버의 답을 받지 못했습니다. 잠시 뒤 바뀐 내용이 여기에 보입니다.',
  TEMPORARY: '회사 서버가 잠시 답하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  CHANGED: '그사이 내용이 바뀌었습니다. 바뀐 내용을 확인하고 다시 눌러 주세요.',
  CLOSED: '지금은 새로 맡길 수 없습니다.',
  LIMIT_OPEN: '이 일은 이미 보낸 의뢰가 있습니다. 그 일이 끝나면 다시 보낼 수 있습니다.',
  LIMIT_DAY: '오늘은 의뢰를 더 보낼 수 없습니다. 내일 다시 보내 주세요.',
  MODE: '이 일은 지금 여기서 바꿀 수 없습니다. 궁금한 점은 문의해 주세요.',
  DONE: '이미 확인한 것으로 처리됐습니다. 문제가 있으면 문의해 주세요.',
  CHECK: '결제를 확인한 뒤 마무리합니다.',
  STOPPED: '이 일은 이미 닫혔습니다.',
  SHORT: '충전한 크레딧이 모자랍니다. 충전한 뒤 다시 맡겨 주세요.',
  SHORT_N: '충전한 크레딧이 {n}개 모자랍니다. 충전한 뒤 다시 맡겨 주세요.',
  BUSY: '지금 진행 중인 일이 많습니다. 잠시 뒤 다시 맡겨 주세요.',
  FIX_LIMIT: '약속한 수정 횟수를 모두 썼습니다.',
  TOO_EARLY: '아직 거둘 수 있는 날이 아닙니다.',
  NOT_FOUND: '이 일을 찾지 못했습니다. 바뀐 내용을 확인해 주세요.',
  LINK: '결과물 주소를 열 수 없습니다. 궁금한 점은 문의해 주세요.',
  BROWSER: '브라우저를 열지 못했습니다. 다시 눌러 주세요.',
});
const FAIL_OTHER = '그사이 상태가 바뀌었습니다. 지금 내용을 확인하고 다시 눌러 주세요.';

/* 실패 코드를 글로. short: 서버가 알려 준 모자란 크레딧 수 */
export function handFail(code, short = 0) {
  if (!code) return '';
  if (code === 'SHORT') return int(short) ? fill(FAIL.SHORT_N, { n: num(short) }) : FAIL.SHORT;
  return Object.hasOwn(FAIL, code) && code !== 'SHORT_N' ? FAIL[code] : FAIL_OTHER;
}

/* ── 일의 종류 ── */
export const HAND_KINDS = Object.freeze(['s15', 'photo']);
const KIND = Object.freeze({
  s15: Object.freeze({ name: 'PULSE 모델이 나오는 15초 광고', short: '15초 광고' }),
  photo: Object.freeze({ name: 'PULSE 모델이 제품을 든 사진 5장', short: '제품 사진' }),
});
// 가장 작은 의뢰(3장). 권하는 줄은 쓸 수 있는 충전 크레딧이 이만큼 있을 때만 선다
export const HAND_MIN = 1000;
const OPEN = new Set(['asked', 'quoted', 'held', 'made', 'trouble', 'check']);
// 확인을 한 번 더 묻는 동작(설계 10장). 의뢰 거두기와 견적 거절은 크레딧이 움직이지 않아 묻지 않고 보낸다
export const HAND_ASKED = Object.freeze(['ask', 'take', 'done', 'reclaim', 'trouble']);
// 사장님이 스스로 끝낸 일(확인, 의뢰 거두기, 견적 거절, 맡긴 크레딧 거두기)은 오늘 목록에 다시 알리지 않는다. 기한이 지나 저절로 돌려준 끝(late-auto)은 알린다
const QUIET = new Set(['owner', 'withdraw', 'refuse', 'late']);
const SOON = 3, END_DAYS = 2, ENDS_MAX = 10, ENDS_FOLDED = 3;

/* ── 날 ── 회사 서버가 한국 날짜로 준다. 오늘은 서버가 알려 준 날과 PC의 한국 날짜 가운데 늦은 쪽이다(오래 켜 둔 화면에서도 날이 넘어간다) */
const dayNum = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(str(d)); return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 864e5 : NaN; };
const kstDay = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const todayOf = (hand, now) => { const pc = kstDay(now), sv = str(hand?.today); return dayNum(sv) > dayNum(pc) ? sv : pc; };
// a가 b보다 며칠 뒤인가
const after = (a, b) => dayNum(a) - dayNum(b);

/* ── 요청서 ── 내 가게 정보의 칸에서 옮긴다(설계 10장). 내 가게 화면과 같은 규칙으로 「확인 필요」 표시를 걷는다.
   each: 두 칸에서 옮기는 줄에서 칸마다의 짧은 이름(둘 다 적혀 있으면 「고치기」를 하나씩 세운다) */
export const BRIEF_FIELDS = Object.freeze([
  Object.freeze({ k: 'name', label: '가게 이름', from: Object.freeze(['identity.brandName']) }),
  Object.freeze({ k: 'line', label: '한 줄 소개', from: Object.freeze(['identity.oneLiner']) }),
  Object.freeze({ k: 'field', label: '업종', from: Object.freeze(['identity.industry']) }),
  Object.freeze({ k: 'goods', label: '상품', from: Object.freeze(['essence.products']) }),
  Object.freeze({ k: 'guests', label: '손님', from: Object.freeze(['audience.targetCustomers']) }),
  Object.freeze({ k: 'where', label: '쓸 곳', from: Object.freeze(['audience.channels']) }),
  Object.freeze({ k: 'mood', label: '분위기', from: Object.freeze(['taste.brandMood']) }),
  Object.freeze({ k: 'avoid', label: '피할 것', from: Object.freeze(['taste.avoidStyle', 'taste.avoidColors']), each: Object.freeze(['느낌', '색']) }),
]);
const HOLE = '[확인 필요]';
const BRIEF_MAX = 300, BRIEF_BYTES = 4096;
// 회사 서버가 받지 않는 보이지 않는 글자(서버의 입력 검사와 같은 줄)
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
const enc = new TextEncoder();
const bytes = t => enc.encode(t).length;

function canonText(doc, path) {
  const [s, k] = path.split('.'), v = doc?.[s]?.[k];
  if (Array.isArray(v)) return v.filter(x => typeof x === 'string').map(x => x.replaceAll(HOLE, '').trim()).filter(Boolean).join(', ');
  return str(v).replaceAll(HOLE, '').replace(/[ \t]+\n/g, '\n').trim();
}
// 요청서의 칸은 한 줄 글이다. 줄바꿈과 탭은 빈칸 하나로 바꾸고, 보이지 않는 글자는 걷는다
const oneLine = t => t.replace(/\s+/g, ' ').replace(CONTROL, '').replace(/ {2,}/g, ' ').trim();
// 칸마다 300자. 글자 하나를 반으로 가르지 않는다
function cutChars(t, max) {
  if (t.length <= max) return t;
  let s = t.slice(0, max);
  const c = s.charCodeAt(s.length - 1);
  if (c >= 0xd800 && c <= 0xdbff) s = s.slice(0, -1);
  return s.trimEnd();
}
function cutBytes(t, max) {
  let n = 0, out = '';
  for (const ch of t) {
    const b = bytes(ch);
    if (n + b > max) break;
    n += b;
    out += ch;
  }
  return out.trimEnd();
}
// 모두 합쳐 4KB를 넘으면 가게 이름 말고 긴 칸들을 같은 길이까지 고르게 깎는다(한 칸을 통째로 비우지 않게).
// 가게 이름은 300자라 다른 칸을 모두 비워도 늘 들어간다
function fit(brief) {
  if (bytes(JSON.stringify(brief)) <= BRIEF_BYTES) return brief;
  const keys = BRIEF_FIELDS.map(f => f.k).filter(k => k !== 'name'), full = { ...brief };
  const at = cap => ({ ...full, ...Object.fromEntries(keys.map(k => [k, cutBytes(full[k], cap)])) });
  let lo = 0, hi = Math.max(...keys.map(k => bytes(full[k])));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (bytes(JSON.stringify(at(mid))) <= BRIEF_BYTES) lo = mid;
    else hi = mid - 1;
  }
  return Object.assign(brief, at(lo));
}

/* 그 줄의 「고치기」가 열 내 가게 정보의 칸. 두 칸에서 옮긴 줄은 글이 든 칸을 열고, 둘 다 들었으면 칸마다 하나씩 세운다 */
function fixesOf(f, doc) {
  const filled = f.from.map((path, i) => ({ path, i })).filter(x => canonText(doc, x.path));
  if (filled.length > 1) return filled.map(x => ({ label: `${f.each[x.i]} ${T.fix}`, path: x.path }));
  return [{ label: T.fix, path: filled[0]?.path || f.from[0] }];
}

/* canon: { state: 'loading' | 'failed' | 'ready', doc: 내 가게 정보 }.
   돌려주는 것: { state: 'ready' | 'missing'(가게 이름이 없음) | 'wait' | 'fail', brief: 보낼 요청서, rows: 보일 칸(글과 그 칸의 고치기) } */
export function briefFrom(canon) {
  if (canon?.state === 'loading') return { state: 'wait', brief: null, rows: [] };
  if (canon?.state === 'failed') return { state: 'fail', brief: null, rows: [] };
  const doc = isObj(canon?.doc) ? canon.doc : {}, brief = {};
  for (const f of BRIEF_FIELDS) brief[f.k] = cutChars(oneLine(f.from.map(p => canonText(doc, p)).filter(Boolean).join(', ')), BRIEF_MAX);
  if (!brief.name) return { state: 'missing', brief: null, rows: [] };
  fit(brief);
  return { state: 'ready', brief, rows: BRIEF_FIELDS.map(f => ({ k: f.k, label: f.label, text: brief[f.k], fixes: fixesOf(f, doc) })) };
}

/* ── 상태에서 찾기 ── */
const ordersOf = hand => (Array.isArray(hand?.orders) ? hand.orders.filter(o => isObj(o) && Object.hasOwn(KIND, o.kind)) : []);
const kindOf = (hand, kind) => (Array.isArray(hand?.kinds) ? hand.kinds.find(k => isObj(k) && k.kind === kind) : null) || null;
const openOf = (hand, kind) => ordersOf(hand).find(o => o.kind === kind && OPEN.has(o.state)) || null;
const orderOf = (hand, id) => ordersOf(hand).find(o => o.id === id) || null;
const opOf = arg => str(arg).split(':')[1] || '';

function offerLine(k) {
  return fill(k.fixes ? T.offer : T.offerNoFix, { gets: str(k.gets), fixes: int(k.fixes), n: num(k.n), days: int(k.days) });
}
/* 펼친 카드의 종류 줄. 상품 이름이 받으실 것으로 끝나면(「PULSE 모델이 제품을 든 사진 5장」과 「제품을 든 사진 5장」) 같은 말을 두 번 쓰지 않고 이름을 그 자리에 쓴다 */
function namedOffer(k) {
  const name = KIND[k.kind].name, gets = str(k.gets).trim();
  return gets && name.endsWith(gets) ? [offerLine({ ...k, gets: name })] : [name, offerLine(k)];
}

/* 열린 일의 한 줄 상태. full: 펼친 카드의 글(견적의 값과 맡아 둘 크레딧까지) */
function stateLine(o, hand, today, now, full) {
  const q = o.quote, h = o.hold, m = o.made;
  switch (o.state) {
    case 'asked': return T.asked;
    case 'quoted': {
      // 판매가 닫혔으면 맡길 수 없다고만 한다. 맡길 수 있는 기한과 받을 날은 맡길 수 있을 때만 말한다
      const off = o.offer, until = q && off ? fill(T.until, { day: dayWords(q.until, now) }) : '';
      if (!full) return para(T.quotedShort, hand.open ? until : T.closedNow);
      const head = q ? fill(q.fixes ? T.quoted : T.quotedNoFix, { n: num(q.n), gets: str(q.gets), fixes: int(q.fixes) }) : T.quotedShort;
      if (!hand.open) return para(head, q?.say, T.closedNow);
      const when = q ? fill(off ? T.quotedDue : T.quotedDays, { days: int(q.days), day: dayWords(off?.due, now) }) : '';
      let hold = '';
      if (off && int(hand.bought) >= off.n) hold = fill(off.d ? T.holdOff : T.hold, { d: num(off.d), bought: num(hand.bought), n: num(off.n) });
      else if (off) hold = para(fill(off.d ? T.needOff : T.need, { d: num(off.d), n: num(off.n) }), fill(T.lack, { bought: num(hand.bought), lack: num(off.n - int(hand.bought)) }));
      return para(head, q?.say, when, hold, until);
    }
    case 'held': {
      if (!h) return T.heldPlain;
      if (after(today, h.due) <= 0) return fill(T.held, { day: dayWords(h.due, now) });
      return para(T.lateHead, after(today, h.reclaim) >= 0 ? fill(T.reclaimNow, { n: num(h.n) }) : fill(T.reclaimFrom, { day: dayWords(h.reclaim, now) }));
    }
    case 'made': {
      const head = m ? fill(T.made, { day: dayWords(m.auto, now) }) : T.madePlain;
      if (!full) return head;
      // 본체가 정해 둔 곳이 아닌 주소는 비워서 준다. 열 단추가 없는 까닭과 할 일을 말한다
      return para(head, m && !m.link ? T.noLink : '', m?.say, q && q.fixes > 0 && o.fixesLeft === 0 ? fill(T.fixesUsed, { n: q.fixes }) : '');
    }
    case 'trouble': return para({ diff: T.whyDiff, open: T.whyOpen, fix: T.whyFix }[o.trouble?.why] || '', T.troubleLine);
    case 'check': return T.check;
    default: return '';
  }
}

/* 열린 일의 단추. 서버가 받을 동작만 세운다(handInput과 같은 잣대) */
function orderActs(o, hand, today) {
  const id = o.id, link = o.made?.link ? [{ label: T.link, arg: `hand:link:${id}` }] : [];
  switch (o.state) {
    case 'asked': return [{ label: T.withdraw, arg: `hand:withdraw:${id}` }];
    case 'quoted': {
      const off = o.offer, take = !hand.open || !off ? [] : int(hand.bought) >= off.n
        ? [{ label: fill(T.take, { n: num(off.n) }), arg: `hand:take:${id}` }] : [{ label: T.charge, arg: 'hand:charge' }];
      return [...take, { label: T.refuse, arg: `hand:refuse:${id}` }];
    }
    case 'held': return o.hold && after(today, o.hold.reclaim) >= 0 ? [{ label: T.reclaim, arg: `hand:reclaim:${id}` }] : [];
    case 'made': return [...link, { label: T.done, arg: `hand:done:${id}` }, { label: T.trouble, arg: `hand:trouble:${id}` }];
    case 'trouble': return [...link, { label: T.done, arg: `hand:done:${id}` }];
    case 'check': return link;
    default: return [];
  }
}

/* 끝난 일의 글(설계 10장). 글은 끝의 실제 수(used, back, gone, frozen)로만 쓴다. 첫 문장이 오늘 목록 줄의 제목이다 */
export function endParts(o, now = Date.now()) {
  const e = o?.end;
  if (!isObj(e)) return [T.endClosed];
  switch (e.how) {
    // SYNK가 맡지 않은 일은 잡은 크레딧이 없다. SYNK가 적은 까닭을 잇는다
    case 'decline': return [T.endDecline, str(e.say)].filter(Boolean);
    case 'force': return [T.endForce, T.endForceLine];
    case 'withdraw': return [T.endWithdraw];
    case 'refuse': return [T.endRefuse];
    case 'quote-old': return [T.endQuoteOld];
    case 'no-quote': return [T.endNoQuote];
    default: break;
  }
  const used = int(e.used), back = int(e.back), gone = int(e.gone), frozen = int(e.frozen), total = used + back + gone, parts = [];
  if (e.how === 'auto') parts.push(fill(T.endAuto, { day: dayWords(e.at, now) }));
  else if (e.how === 'owner') parts.push(T.endOwner);
  else if (e.how === 'staff') parts.push(T.endStaff);
  if (!total) { if (!parts.length) parts.push(T.endClosed); }
  else if (!used) {
    // 쓴 수가 0인 끝(취소, 거두기, 30일 돌려주기, 계정 지움)
    if (!gone) parts.push(fill(T.endAllBack, { n: num(back) }));
    else if (back) parts.push(fill(T.endSomeBack, { n: num(total), m: num(back) }));
  } else if (back) parts.push(fill(T.endSplit, { n: num(used), m: num(back) }));
  // 모두 넘어간 일은 확인했다는 말로 넉넉하다. 일부만 넘어갔으면(돌아가지 못한 몫이 있으면) 넘어간 수도 적는다
  else if (e.how === 'staff' || gone || !parts.length) parts.push(fill(T.endUsed, { n: num(used) }));
  // 결제가 취소되어 크레딧으로 돌아가지 못한 몫은 그 수를 따로 적는다. 결제한 곳의 환불이 끝났는지는 여기서 알 수 없어 단정하지 않는다
  if (gone) parts.push(fill(T.endGone, { k: num(gone) }), T.endGoneLine);
  if (frozen) parts.push(fill(T.endFrozen, { k: num(frozen) }));
  return parts;
}
const endLine = (o, now) => { const p = endParts(o, now); return para(`${KIND[o.kind].short}, ${p[0]}`, ...p.slice(1)); };

/* ── 보낼 값과 묻는 글 ── 단추의 arg: hand:ask:<종류>, hand:<take|done|reclaim|withdraw|refuse|trouble>:<주문 번호>.
   지금 상태에서 그 일을 할 수 없으면 null이다. 맡기기는 서버가 보여 준 잡을 수와 받을 날을 그대로 보낸다 */
export function handInput(arg, hand, brief, now = Date.now()) {
  if (!isObj(hand) || typeof arg !== 'string' || !arg.startsWith('hand:')) return null;
  const op = opOf(arg), id = arg.split(':')[2] || '';
  if (op === 'ask') {
    if (!hand.open || !Object.hasOwn(KIND, id) || !kindOf(hand, id) || openOf(hand, id) || !(int(hand.asksLeft) > 0) || brief?.state !== 'ready' || !isObj(brief.brief)) return null;
    return { op: 'ask', kind: id, brief: Object.fromEntries(BRIEF_FIELDS.map(f => [f.k, str(brief.brief[f.k])])) };
  }
  const o = orderOf(hand, id);
  if (!o) return null;
  const row = { id: o.id, rev: o.rev };
  switch (op) {
    case 'withdraw': return o.state === 'asked' || o.state === 'quoted' ? { op: 'withdraw', ...row } : null;
    case 'refuse': return o.state === 'quoted' ? { op: 'refuse', ...row } : null;
    case 'take': return o.state === 'quoted' && hand.open && o.offer && int(hand.bought) >= o.offer.n ? { op: 'take', ...row, n: o.offer.n, due: o.offer.due } : null;
    case 'done': return o.state === 'made' || o.state === 'trouble' ? { op: 'confirm', ...row } : null;
    case 'reclaim': return o.state === 'held' && o.hold && after(todayOf(hand, now), o.hold.reclaim) >= 0 ? { op: 'reclaim', ...row } : null;
    // 무엇이 문제인지는 묻는 자리에서 고른다(why는 그때 붙는다)
    case 'trouble': return o.state === 'made' ? { op: 'trouble', ...row } : null;
    default: return null;
  }
}

/* 한 번 더 묻는 글. 묻지 않는 일이거나 지금 물을 수 없으면 빈 글 */
export function handAskText(arg, hand, now = Date.now()) {
  if (!isObj(hand) || typeof arg !== 'string') return '';
  const op = opOf(arg), id = arg.split(':')[2] || '';
  if (op === 'ask') return Object.hasOwn(KIND, id) ? fill(T.askAsk, { name: KIND[id].name }) : '';
  const o = orderOf(hand, id);
  if (!o) return '';
  if (op === 'take' && o.offer && o.quote) {
    const off = o.offer, q = o.quote;
    const head = off.d ? fill(T.askTakeOff, { list: num(q.n), d: num(off.d), n: num(off.n) }) : fill(T.askTake, { n: num(off.n) });
    return para(head, fill(q.fixes ? T.askTakeDue : T.askTakeDueNoFix, { day: dayWords(off.due, now), fixes: int(q.fixes), gets: str(q.gets) }), T.askTakeBack);
  }
  // 묻는 동안에는 카드의 줄이 모두 걷힌다. 일이 둘일 때도 어느 일인지 알도록 이름을 넣는다
  const name = KIND[o.kind].short;
  if (op === 'done' && o.hold) return fill(T.askDone, { name, n: num(o.hold.n) });
  if (op === 'reclaim' && o.hold) return fill(T.askReclaim, { name, n: num(o.hold.n) });
  if (op === 'trouble') return para(fill(T.askTrouble, { name }), o.quote && o.quote.fixes > 0 && o.fixesLeft === 0 ? fill(T.fixesUsed, { n: o.quote.fixes }) : '');
  return '';
}

/* 묻는 자리의 단추. 문제 알리기는 무엇이 문제인지 고르고, 수정 횟수를 다 썼으면 「고칠 곳이 있어요」를 세우지 않는다 */
function askActs(arg, hand) {
  if (opOf(arg) !== 'trouble') return [{ label: T.confirm, arg: 'hand:confirm', go: true }, { label: T.cancel, arg: 'hand:cancel', go: false }];
  const o = orderOf(hand, arg.split(':')[2] || '');
  return [{ label: T.pickDiff, arg: 'hand:pick:diff', go: false }, { label: T.pickOpen, arg: 'hand:pick:open', go: false },
    ...(o && o.fixesLeft > 0 ? [{ label: T.pickFix, arg: 'hand:pick:fix', go: false }] : []), { label: T.cancel, arg: 'hand:cancel', go: false }];
}

/* ── 구역 ── hand: 서버 상태(없으면 null), brief: briefFrom(...), ui: { open, ask, askText, busy, fail, read: 'wait' | 'fail' | 'ok', check }.
   check: 구역을 막 펼쳐 서버에 새로 묻는 중이다. 앞서 받은 내용과 단추는 그 자리에 두되(글이 밀리지 않게) 답이 올 때까지 단추가 쉬고, 제목 옆에 읽는 중이라고 적는다.
   판매가 닫힌 계정에 열린 일도 최근 90일 안에 끝난 일도 없으면 구역이 없다. 닫혀 있으면 그 일들만 보이고 새 요청서와 견적 받기는 없다 */
export function handSection(hand, brief, ui = {}, now = Date.now()) {
  const base = { key: 'hand', title: T.name, rows: [], say: '', note: '', act: null, card: null };
  const open = ui.open === true;
  if (!isObj(hand)) {
    // 로그인이 끊겨 상태를 거둔 뒤에는 펼친 자리에 그 실패 글만 남긴다(초점도 그 글이 받는다)
    const out = open ? str(ui.fail) : '';
    return out ? { ...base, card: { columns: [], rows: [], terms: { label: '', url: '' }, ask: null, fail: out, busy: false } } : null;
  }
  const all = ordersOf(hand);
  if (!hand.open && !all.length) return null;
  const today = todayOf(hand, now), b = isObj(brief) ? brief : { state: 'wait', brief: null, rows: [] };
  const busyKinds = [], free = [];
  for (const kind of HAND_KINDS) {
    const o = openOf(hand, kind), k = kindOf(hand, kind);
    if (o) busyKinds.push(o);
    else if (hand.open && k) free.push(k);
  }
  const done = all.filter(o => !OPEN.has(o.state));
  const fixRow = { label: T.fix, arg: 'hand:field:identity.brandName' };
  // 접힌 구역: 종류마다 한 줄 상태
  const small = busyKinds.map(o => ({ k: o.kind, label: KIND[o.kind].short, text: stateLine(o, hand, today, now, false) }));
  if (free.length) {
    if (b.state === 'ready') for (const k of free) small.push({ k: k.kind, label: KIND[k.kind].short, text: offerLine(k), dim: true });
    else if (b.state === 'missing') small.push({ k: 'brief', label: T.brief, text: T.noName, go: { ...fixRow, name: `${T.brief} ${T.fix}` } });
    else small.push({ k: 'brief', label: T.brief, text: b.state === 'fail' ? T.briefFail : T.briefWait, dim: true });
  }
  if (!small.length) for (const o of done.slice(0, ENDS_FOLDED)) small.push({ k: 'end:' + o.id, label: dayWords(o.end?.at, now), text: endLine(o, now), dim: true });
  let say = free.length && b.state === 'ready' ? T.intro : '';
  // 지금 상태를 확인하지 못한 동안(읽는 중, 읽지 못함)에는 앞서 받은 내용만 보이고 단추는 세우지 않는다
  const unsure = ui.read === 'wait' || ui.read === 'fail';
  if (ui.read === 'wait' || (ui.read === 'fail' && !open)) say = [say, ui.read === 'wait' ? T.reading : T.readFail].filter(Boolean).join(' ');
  const checking = open && ui.check === true && !unsure;
  const section = { ...base, rows: open ? [] : small, say, note: checking ? T.reading : '', act: { label: open ? T.fold : T.see, arg: open ? 'hand:fold' : 'hand:open', name: open ? `${T.name} ${T.fold}` : T.see } };
  if (!open) return section;
  // 펼친 카드: 열린 일과 그 단추, 새로 보낼 수 있는 종류, 그 아래 끝난 일, 맨 아래 요청서의 칸들.
  // 끝난 일을 요청서 위에 두어 확인이나 거두기를 누른 자리 바로 아래에 결과 글이 보이게 한다(요청서 여덟 칸 밑에 두면 창 밖으로 밀렸다)
  const rows = busyKinds.map(o => ({ k: o.kind, label: KIND[o.kind].short, text: stateLine(o, hand, today, now, true), acts: orderActs(o, hand, today) }));
  const briefRows = [];
  if (free.length) {
    if (b.state === 'ready') {
      const room = int(hand.asksLeft) > 0;
      for (const k of free) rows.push({ k: k.kind, label: KIND[k.kind].short, text: para(...namedOffer(k), room ? '' : T.dayFull), acts: room ? [{ label: T.askAct, arg: `hand:ask:${k.kind}` }] : [] });
      briefRows.push({ k: 'brief', label: T.brief, text: T.briefFrom });
      // 칸마다의 고치기는 글 같은 작은 단추로 선다(여덟 개가 줄줄이 서도 무겁지 않게)
      for (const f of b.rows) briefRows.push({ k: 'brief:' + f.k, label: f.label, text: f.text || T.blank, dim: !f.text, acts: f.fixes.map(x => ({ label: x.label, arg: 'hand:field:' + x.path, lnk: true })) });
    } else if (b.state === 'missing') rows.push({ k: 'brief', label: T.brief, text: T.noName, acts: [fixRow] });
    else rows.push({ k: 'brief', label: T.brief, text: b.state === 'fail' ? T.briefFail : T.briefWait, dim: true });
  }
  for (const o of done.slice(0, ENDS_MAX)) rows.push({ k: 'end:' + o.id, label: dayWords(o.end?.at, now), text: endLine(o, now), dim: true });
  if (done.length > ENDS_MAX) rows.push({ k: 'more', label: '', text: T.more, dim: true });
  rows.push(...briefRows);
  // 보내는 동안에는 물을 때 본 글을 그대로 둔다(그사이 새 상태가 와도 보낸 값과 다른 글을 보이지 않는다)
  const ask = typeof ui.ask !== 'string' ? '' : ui.busy === true ? str(ui.askText) : unsure ? '' : str(ui.askText);
  section.card = {
    // 내 가게 정보 고치기는 서버 상태와 상관없이 늘 된다
    columns: [], rows: unsure ? rows.map(r => ({ ...r, acts: (r.acts || []).filter(a => a.arg.startsWith('hand:field:')) })) : rows,
    terms: { label: '', url: '' },
    ask: ask ? { text: ask, arg: ui.ask, busy: ui.busy === true, acts: askActs(ui.ask, hand) } : null,
    fail: str(ui.fail) || (ui.read === 'fail' ? T.readFail : ''),
    busy: (ui.busy === true || checking) && !ask,
  };
  return section;
}

/* ── 오늘 목록의 맡기기 줄(설계 10장). 사라고 조르는 줄은 세우지 않고, 권하는 줄은 하나뿐이다.
   fp는 [열쇠, 주문 번호, 차례, 단계]다. SYNK가 견적이나 결과물을 다시 보내면 차례가 바뀌어 넘겼던 줄도 다시 선다 */
export function handTodayRows(hand, brief, now = Date.now()) {
  if (!isObj(hand)) return [];
  const all = ordersOf(hand);
  if (!hand.open && !all.length) return [];
  const today = todayOf(hand, now), rows = [];
  for (const o of all) {
    const name = KIND[o.kind].name;
    if (o.state === 'quoted' && o.quote) {
      rows.push({ key: `hand-quote-${o.id}`, band: 'now', rank: 45, title: T.todayQuote, line: fill(hand.open ? T.todayQuoteLine : T.todayQuoteClosed, { name, n: num(o.quote.n), day: dayWords(o.quote.until, now) }),
        fp: ['hand-quote', o.id, o.quote.round, 'quote'] });
    } else if (o.state === 'made' && o.made) {
      // 자동 확인까지 사흘 남으면 같은 줄이 날을 앞세워 다시 선다
      const soon = after(o.made.auto, today) <= SOON, day = dayWords(o.made.auto, now);
      rows.push({ key: `hand-made-${o.id}`, band: 'now', rank: 40, title: soon ? fill(T.todayMadeSoon, { day }) : T.todayMade,
        line: fill(soon ? T.todayMadeSoonLine : T.todayMadeLine, { name, day }), fp: ['hand-made', o.id, o.made.round, soon ? 'soon' : 'new'] });
    } else if (o.state === 'held' && o.hold && after(today, o.hold.due) > 0) {
      rows.push({ key: `hand-late-${o.id}`, band: 'now', rank: 50, title: T.todayLate,
        line: para(name, after(today, o.hold.reclaim) >= 0 ? fill(T.reclaimNow, { n: num(o.hold.n) }) : fill(T.reclaimFrom, { day: dayWords(o.hold.reclaim, now) })), fp: ['hand-late', o.id, 0, 'late'] });
    } else if (o.state === 'check') {
      rows.push({ key: `hand-check-${o.id}`, band: 'week', rank: 140, title: T.todayCheck, line: fill(T.todayCheckLine, { name }), fp: ['hand-check', o.id, 0, 'check'] });
    } else if (!OPEN.has(o.state) && isObj(o.end) && !QUIET.has(o.end.how) && after(today, o.end.at) <= END_DAYS) {
      // 끝난 뒤 사흘 동안 한 줄
      const parts = endParts(o, now);
      rows.push({ key: `hand-end-${o.id}`, band: 'week', rank: 150, title: parts[0], line: para(name, ...parts.slice(1)), fp: ['hand-end', o.id, 0, o.end.how || 'end'] });
    }
  }
  // 판매가 열린 계정에 쓸 수 있는 충전 크레딧이 있고 맡긴 적이 없을 때 한 번만. 넘기면 다시 서지 않는다.
  // 맡긴 적이 있는지는 서버가 알려 준다(ever). 목록에는 끝난 지 90일 안의 일만 실려, 오래전에 맡긴 사람은 목록이 비어 있다
  if (hand.open && int(hand.bought) >= HAND_MIN && hand.ever === false && brief?.state === 'ready') {
    rows.push({ key: 'hand-offer', band: 'week', rank: 160, title: T.todayOffer, line: T.todayOfferLine, fp: ['hand-offer'] });
  }
  return rows;
}

/* 화면 글 검사용(가운뎃점, 줄표) */
export const allHandStrings = () => [...Object.values(HAND_TEXT), ...Object.values(FAIL), FAIL_OTHER, ...Object.values(KIND).flatMap(k => [k.name, k.short]), ...BRIEF_FIELDS.map(f => f.label)];
