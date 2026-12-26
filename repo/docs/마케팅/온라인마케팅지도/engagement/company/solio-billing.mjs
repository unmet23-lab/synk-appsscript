import { createHash, randomBytes } from 'node:crypto';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault } from './entry-destinations.mjs';
import { SOLIO_BILLING as B, SOLIO_CREDITS as C } from './solio-plans.mjs';
import { kstDay, atHour, addDays, nthDay, refundOf } from './solio-plan-math.mjs';
import { createPortone } from './solio-portone.mjs';

// 솔리오 요금제와 충전 결제. 등록한 카드 하나로 첫 달, 다음 달, 충전을 모두 서버가 거두고,
// 우리가 보내는 환불은 한 결제에 한 번뿐이다. 장부와 포트원이 어긋나면 기계는 돈을 다시 셈하지 않고 사람이 볼 목록에 올린다.

const PLAN = 'solioPlans', PAY = 'solioPayments', SEATS = 'solioPlanSeats';
const TICKET = 'solioPlanTickets', ISSUE = 'solioMoneyIssues', LOG = 'solioCreditLog', PAUSE = 'solioPlanPauses';
const APP = '/api/native/solio/plan', PAGE = '/api/store/solio-plan/';
const HOUR = 3600000, DAY = 24 * HOUR, MINUTE = 60000;
const SUFFIX = ['', '_2', '_3', '_4'];
const OURS = new Set(['UNAUTHORIZED', 'FORBIDDEN', 'INVALID_REQUEST', 'CHANNEL_NOT_FOUND']);
const RENEW = ['month', 'late', 'card'];
const UUID = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const CHARGE = /^sc-[a-f0-9]{32}-1$/;
const PERIOD = /^so-[a-f0-9]{32}-\d{1,6}-\d{1,6}$/;
const hash = s => createHash('sha256').update(s).digest('hex');
// 화면이 확인한 카드인지 가르는 표시. 카드 번호나 빌링키를 담지 않는다.
const cardTag = card => hash('solio-card/' + card.mark).slice(0, 16);
// 화면이 본 예약(없음 포함)의 표식. 예약을 만들거나 비울 때마다 느는 수(nextN)를 넣어, 예약을 지웠다가 다시 만들거나
// 예약이 없는 때로 돌아와도 앞서 본 표식과 같아지지 않는다
const nextTag = a => hash('solio-next/' + [a?.next ? (a.next.stop ? 'stop' : a.next.plan) : 'none', a?.nextN || 0].join('/')).slice(0, 16);
// 예약을 바꾸는 한 자리. 없던 예약을 다시 비우는 때는 바뀐 것이 없어 수를 올리지 않는다
function setNext(a, next) {
  if (!a.next && !next) return;
  a.next = next;
  a.nextN = (a.nextN || 0) + 1;
}
const TAG = /^[a-f0-9]{16}$/;
// 크레딧을 마지막으로 쓸 수 있는 날. 묶음은 기한 시각 전까지 쓰므로, 자정에 끝나는 묶음(기한 뒤 돌아온 몫)은 그 전날이다.
const lastDay = until => kstDay(until - 1);
// 카드 확인 한 번을 기다리는 최대 시간. 포트원 요청 제한(60초)보다 조금 길게 잡아, 그 사이에 멈춘 확인은 끊긴 것으로 본다
const CHECK_MS = 90_000;
const random = () => randomBytes(16).toString('hex');
const fields = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
const valid = (value, regex) => typeof value === 'string' && regex.test(value);
const amount = n => Number.isSafeInteger(n) && n >= 0;
const good = value => valid(value, /^[A-Za-z0-9._:+/=\-]{20,}$/);
const active = a => a.state === 'active' || a.state === 'late';
const mask = card => card ? { name: card.name, last4: card.last4 } : null;
const words = text => String(text || '').split(/\s+/);
// 우리 환불의 취소인지는 사유에 적은 「환불 번호-시도」로 가린다.
const ours = (c, r) => !!r && words(c.reason).some(w => w === r.id || w.startsWith(r.id + '-'));
// E: 결제일에서 사흘이 지난 때, 곧 결제일 다음다음다음 날이 끝나는 자정(한국 시간)
const edge = due => atHour(addDays(due, B.grace.days + 1), 0);
const resultOf = p => p.state === 'asked' ? 'WAITING' : p.state === 'paid' ? null : p.code === 'CLOSED' ? 'CLOSED' : p.ours ? 'LATER' : 'DECLINED';
const pageState = p => p.state === 'paid' ? 'done' : p.code === 'CLOSED' ? 'closed' : p.ours ? 'later' : 'declined';

// 관리자 처리에서 받는 결제 번호. 구독은 so-<구독>-<달>-<차례>, 충전은 sc-<요청>-1이다.
export const PAY_ID = /^(?:so-[a-f0-9]{32}-\d{1,6}-\d{1,6}|sc-[a-f0-9]{32}-1)$/;
export const planMark = user => hash('solio-plan/' + user.toLowerCase()).slice(0, 32);

export function planMode(env = process.env) {
  const has = name => SUFFIX.some(n => env['SOLIO_PLAN_' + name + n] != null);
  return has('LIVE_OPEN') ? 'LIVE' : has('TEST_OPEN') ? 'TEST' : '';
}

// 설정은 번호 하나가 한 벌이다. 상점, 시크릿, 지금 MODE의 채널 열쇠가 다 있는 벌만 쓴다.
// 시크릿은 같은 상점을 쓰는 다 갖춘 벌 가운데 가장 큰 번호의 것을 쓴다(시크릿만 바꿔도 옛 카드가 멈추지 않게).
function settings(env) {
  const mode = planMode(env);
  const at = (name, i) => env['SOLIO_PLAN_' + name + SUFFIX[i]];
  const last = name => [3, 2, 1, 0].map(i => at(name, i)).find(value => value != null);
  const sets = [];
  for (let i = 0; mode && i < SUFFIX.length; i++) {
    const storeId = at('STORE_ID', i), secret = at('API_SECRET', i), channelKey = at(mode + '_CHANNEL_KEY', i);
    if ([storeId, secret, channelKey].every(good)) {
      sets.push({ n: i + 1, storeId, channelKey, secret, channel: hash(JSON.stringify([mode, storeId, channelKey])) });
    }
  }
  for (const set of sets) set.secret = sets.filter(other => other.storeId === set.storeId).at(-1).secret;
  const list = last('TEST_ACCOUNTS');
  const accounts = new Set(valid(list, /^[a-f0-9]{32}(?:\.[a-f0-9]{32})*$/) ? list.split('.') : []);
  const consent = [mode.toLowerCase(), B.won.basic, B.won.ultra, 'KRW', B.terms].join('-');
  // 실제 판매는 값 표의 두 칸이 모두 참인 판에서만 열린다. 덜 갖춘 LIVE는 TEST로 내려가지 않고 닫힌다.
  const ready = mode !== 'LIVE' || (B.ready?.issues === true && B.ready?.closeAccount === true);
  const latest = sets.at(-1) || null;
  // 약관 주소도 판매 조건이다(8-11). 비었거나 https 주소가 아니면 닫혀 있다.
  const terms = valid(B.termsUrl, /^https:\/\/[\w.-]+\/\S*$/);
  const enabled = !!latest && !!mode && last(mode + '_OPEN') === consent && ready && terms && (mode === 'LIVE' || accounts.size > 0);
  return { mode, sets, latest, accounts, enabled };
}

class Fault extends Error {
  constructor(status, code, retryable = false) {
    super(code);
    Object.assign(this, { status, code, retryable });
  }
}

function check(ok) {
  if (!ok) throw new Fault(400, 'INVALID_INPUT');
}

function validate(input) {
  check(input?.version === 1 && typeof input.op === 'string');
  const { op, plan, pack, won, terms } = input;
  const exact = (...keys) => check(fields(input, ['version', 'op', ...keys]));
  const consent = () => check(amount(won) && valid(terms, /^[\w.-]{1,80}$/));
  switch (op) {
    case 'state': return exact();
    // 예약과 카드 지우기는 화면이 본 기간의 결제 번호, 화면이 본 예약의 표식(was), 되돌릴 예약의 종류, 지울 카드의 표시를 함께 받는다.
    // 늦게 도착한 요청이 그사이 다른 기기에서 바꾼 예약이나 새 카드를 건드리지 않게 하려는 것이다.
    case 'stop': exact('pay', 'was'); return check(valid(input.pay, PERIOD) && valid(input.was, TAG));
    case 'keep': exact('pay', 'do', 'was'); return check(valid(input.pay, PERIOD) && valid(input.was, TAG) && ['up', 'down', 'stop'].includes(input.do));
    case 'forget': exact('card'); return check(valid(input.card, /^[a-f0-9]{16}$/));
    case 'ticket':
      if (input.for === 'card') return exact('for');
      if (input.for === 'join') {
        exact('for', 'plan', 'won', 'terms');
        check(['basic', 'ultra'].includes(plan));
      } else {
        exact('for', 'pack', 'won', 'terms');
        check(input.for === 'credits' && C.packs.includes(pack));
      }
      return consent();
    case 'buy':
      exact('ask', 'pack', 'won', 'terms', 'card');
      check(valid(input.ask, UUID) && C.packs.includes(pack) && valid(input.card, /^[a-f0-9]{16}$/));
      return consent();
    case 'up': case 'down': exact('won', 'terms', 'pay', 'was'); check(valid(input.pay, PERIOD) && valid(input.was, TAG)); return consent();
    case 'quit': exact('pay', 'back'); return check(valid(input.pay, PERIOD) && amount(input.back));
    case 'refund': exact('pay', 'won'); return check(valid(input.pay, CHARGE) && amount(won));
    case 'gift': exact('pc'); return check(valid(input.pc, /^[\da-f]{64}$/i));
    default: check(false);
  }
}

export function createSolioBilling({ store, env = process.env, fetcher = globalThis.fetch, now = Date.now,
  identity, body, send, stopping = () => false, clientAddress = createClientAddress(), credits,
  perkUntil = () => null, sweep = () => {}, giftOpen = () => false,
  origins = ['https://synk.im', 'https://www.synk.im'], siteUrl = 'https://synk.im/shift/solio/plan/', log = () => {} }) {
  const cfg = settings(env), { mode, enabled } = cfg;
  if (credits.mode !== (mode || null)) throw new TypeError('지갑과 요금제의 판매 설정을 확인해 주세요.');
  const clients = new Map();
  // 우리 설정 탓으로 멈춘 벌. 서버가 다시 떠도 한 시간을 지키도록 장부에 적는다.
  const pausedUntil = n => store.get(PAUSE, mode + ':' + n)?.until || 0;
  const shutType = n => store.get(PAUSE, mode + ':' + n)?.why === 'type';
  const pause = n => {
    if (pausedUntil(n) < now() + B.pauseMs) store.put(PAUSE, mode + ':' + n, { until: now() + B.pauseMs });
  };
  // 포트원에는 채널 종류를 묻는 주소가 없고 채널 열쇠만으로는 종류를 알 수 없다. 그래서 설정을 읽을 때는 환경변수 이름으로 나눈 MODE만 보고,
  // 실제 종류는 돈이 나가기 전 빌링키를 확인할 때 포트원이 알려 준 종류와 처음 대 본다(결제를 확인할 때도 본다).
  // 종류가 MODE와 다른 벌은 새 번호의 벌을 더할 때까지 닫는다(이용표도 만들지 않는다).
  const shut = n => store.put(PAUSE, mode + ':' + n, { until: Number.MAX_SAFE_INTEGER, why: 'type' });
  const addresses = createAttemptLimiter({ limit: 120, windowMs: 60000, maxEntries: 2000, now });
  const accounts = createAttemptLimiter({ limit: 60, windowMs: 60000, maxEntries: 2000, now });
  const running = new Set(), refunding = new Set(), dropping = new Set();
  const today = () => kstDay(now());
  const tx = fn => store.transaction(fn);
  const sellable = user => B.selling === true && enabled && (mode === 'LIVE' || cfg.accounts.has(planMark(user)));
  const keyOf = user => mode + ':' + user;
  const payment = id => store.get(PAY, id);
  const sameMode = row => row?.mode === mode;
  const payments = user => store.all(PAY).filter(p => sameMode(p) && p.user === user);
  const setOf = (n, channel) => cfg.sets.find(set => set.n === n && set.channel === channel) || null;
  const report = (event, more = {}) => { try { log({ event, ...more }); } catch {} };
  // 기록에 남기는 오류 종류. 메시지는 남기지 않는다(계정이나 결제 번호가 섞일 수 있다)
  const errorKind = error => typeof error?.name === 'string' && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error';

  function client(set) {
    if (!clients.has(set.n)) {
      clients.set(set.n, createPortone({ storeId: set.storeId, channelKey: set.channelKey, secret: set.secret, mode, fetcher }));
    }
    return clients.get(set.n);
  }

  function savePay(p) {
    p.rev++;
    store.put(PAY, p.id, p);
  }

  function save(a) {
    a.rev++;
    store.put(PLAN, keyOf(a.user), a);
  }

  const saveTicket = t => store.put(TICKET, t.id, t);
  const seats = () => store.get(SEATS, mode)?.users ?? [];
  const holds = user => seats().includes(planMark(user));
  const spare = () => Math.max(0, B.ultraSeats - seats().length);

  function read(user) {
    const a = store.get(PLAN, keyOf(user));
    if (a && (a.user !== user || !sameMode(a) || !['none', 'active', 'late', 'ended'].includes(a.state) || !Array.isArray(a.drop) ||
        (active(a) && (!a.period || !['basic', 'ultra'].includes(a.plan))))) throw new Error('구독 기록을 확인해 주세요.');
    return a || { v: 1, mode, user, state: 'none', why: '', sub: '', n: 0, plan: 'free', price: 0, terms: '', anchor: '',
      period: null, next: null, months: 0, ultra: 0, perks: { review: 0, discount: 0 }, card: null, late: null, open: null,
      notice: null, closing: 0, drop: [], rev: 0 };
  }

  function reader(user) {
    try {
      const at = now(), until = perkUntil(user, at);
      const ms = typeof until === 'number' ? until : Date.parse(until);
      return ms > at ? kstDay(ms) : '';
    } catch {
      report('solio-reader-unavailable');
      return '';
    }
  }

  function planOf(user) {
    const a = read(user.toLowerCase());
    return active(a) ? a.plan : reader(a.user) ? 'basic' : 'free';
  }

  // 사람이 볼 목록. 같은 일은 한 줄이다. again이면 사람이 처리한 뒤 다시 생긴 일을 새 줄로 세운다.
  // 이어지는 일(어긋남, 벌을 못 찾음, 카드 표시가 다름, 하루 넘게 모름, 지워지지 않는 카드)은 사람이 「처리함」으로 닫은 뒤에도 다시 보이면 새 줄로 선다.
  // 일이 끝나지 않았는데 목록이 비지 않게 한다. 한 번 생기고 끝나는 일(환불, 넣지 못한 크레딧, 바깥 취소, 계정 지우기)은 그 줄 하나다
  const ONGOING = new Set(['MISMATCH', 'CHANNEL', 'CARD_MISMATCH', 'UNKNOWN', 'DROP']);
  function issue(user, why, pay = '', won = 0, ref = '', again = false) {
    again ||= ONGOING.has(why);
    const mark = user ? planMark(user) : '';
    const base = hash([mode, mark, why, pay, ref].join('/')).slice(0, 32);
    for (let i = 0; ; i++) {
      const id = i ? hash(base + '/' + i).slice(0, 32) : base, row = store.get(ISSUE, id);
      if (row?.done && again) continue;
      // 설정 탓의 줄에는 어느 벌을 고칠지 알도록 벌 번호(비밀값이 아니다)를 함께 적는다.
      const fresh = { id, mode, user: mark.slice(0, 12), pay, why, won, at: now(), seenAt: now(), ...(why === 'CONFIG' ? { set: Number(ref) } : {}) };
      store.put(ISSUE, id, row ? { ...row, seenAt: now() } : fresh);
      return id;
    }
  }

  // 충전 결제의 줄에는 풀기와 닫기에 그대로 보낼 값(지금 바깥 취소 합 seen, 풀기 차례 round)을 함께 싣는다
  function issues() {
    return store.all(ISSUE).filter(row => !row.done).map(({ id, mode, user, pay, why, won, at, seenAt, set }) => {
      const p = pay && listedPay(mode, pay);
      return { id, mode, user, pay, why, won, at, seenAt, ...(set ? { set } : {}), ...(p ? { seen: p.outside, round: p.frees || 0 } : {}) };
    });
  }
  // 목록의 그 MODE 충전 결제(다른 MODE의 줄도 그 MODE의 값으로 보인다)
  const listedPay = (rowMode, pay) => {
    const p = store.get(PAY, pay);
    return p?.why === 'credits' && p.state === 'paid' && p.mode === rowMode ? p : null;
  };

  // 바깥 취소로 얼어 있는 충전 결제인가(사람의 풀기나 닫기를 기다린다)
  const frozenPay = pay => {
    const p = pay && payment(pay);
    return !!p && sameMode(p) && p.why === 'credits' && p.state === 'paid' && credits.payInfo(p.user, pay).frozen;
  };

  // 돈을 받고 넣지 못해 하루 한 번 다시 넣는 중인 결제인가(넣거나 더 넣지 않기로 정해지면 그 줄이 저절로 닫힌다)
  const grantWaiting = pay => {
    const p = pay && payment(pay);
    return !!p && sameMode(p) && p.state === 'paid' && p.granted === false;
  };

  // 사람이 풀거나 닫은 충전의 바깥 취소 줄을 모두 닫는다(취소 합이 늘 때마다 따로 선 줄까지)
  function closeOutside(pay, by) {
    for (const row of store.all(ISSUE)) {
      if (row.mode === mode && row.why === 'OUTSIDE' && row.pay === pay && !row.done) store.put(ISSUE, row.id, { ...row, done: now(), by: hash(String(by)) });
    }
  }

  // 처리함의 「끝」. 환불이 끝나지 않은 줄(REFUND, CHECK)은 결제사 기록을 확인하는 「환불 끝」으로만 닫는다
  function settleIssue(id, by, note) {
    return tx(() => {
      const row = store.get(ISSUE, id);
      if (!row) return { ok: false, code: 'NONE' };
      // 다른 판매 설정(MODE)의 줄은 목록에 보이되 그 설정으로 돌아가 처리한다. 그 설정의 결제와 묶음은 지금 장부에서 보이지 않아 끝났는지 알 수 없다
      if (row.mode !== mode && !row.done) return { ok: false, code: 'MODE' };
      if (['REFUND', 'CHECK'].includes(row.why) && !row.done) return { ok: false, code: 'USE_REFUNDED' };
      // 얼린 충전의 바깥 취소 줄은 풀기나 닫기로만 닫는다. 먼저 닫으면 묶음은 언 채로 목록에서만 사라진다.
      // 계정 지우기의 돈 줄도 그 충전이 얼어 있는 동안에는 닫지 않는다. 풀거나 닫아 언 몫을 정한 뒤에 닫는다
      if (['OUTSIDE', 'ACCOUNT'].includes(row.why) && !row.done && frozenPay(row.pay)) return { ok: false, code: 'USE_UNFREEZE' };
      // 넣지 못한 크레딧 줄은 다시 넣기가 넣거나 더 넣지 않기로 정할 때까지 닫지 않는다. 먼저 닫으면 넣지 못한 채 목록에서만 사라진다
      if (row.why === 'CREDITS' && !row.done && grantWaiting(row.pay)) return { ok: false, code: 'WAIT_GRANT' };
      if (!row.done) store.put(ISSUE, id, { ...row, done: now(), by: hash(String(by)), note: store.encrypt(note) });
      return { ok: true };
    });
  }

  // 결제 쪽 동작(환불 끝)으로 끝난 일의 목록 줄을 함께 닫는다. 같은 일이 다시 생겨 새로 선 줄까지 닫는다
  function closeIssues(user, whys, pay, ref, by) {
    const mark = planMark(user);
    for (const why of whys) {
      const base = hash([mode, mark, why, pay, ref].join('/')).slice(0, 32);
      for (let i = 0; ; i++) {
        const id = i ? hash(base + '/' + i).slice(0, 32) : base, row = store.get(ISSUE, id);
        if (!row) break;
        if (!row.done) store.put(ISSUE, id, { ...row, done: now(), by: hash(String(by)) });
      }
    }
  }

  // 3단계의 할인과 사람 점검은 결제가 끝난 지금 기간 안에서만 쓴다. 밀렸거나 결제를 기다리는 동안(open)에는 열지 않는다.
  const perkOpen = a => a.state === 'active' && !a.open && now() < a.period.until;

  function discountLeft(user) {
    const a = read(user.toLowerCase());
    return perkOpen(a) && a.plan === 'ultra' && a.ultra >= B.discount.from ? Math.max(0, B.discount.won - a.perks.discount) : 0;
  }

  function useDiscount(user, won) {
    if (!amount(won) || !won || won > discountLeft(user)) throw new RangeError('남은 할인 금액을 확인해 주세요.');
    const a = read(user.toLowerCase());
    a.perks.discount += won;
    save(a);
    return a.period.pay;
  }

  function undoDiscount(user, won, mark) {
    if (!amount(won)) throw new RangeError('할인 금액을 확인해 주세요.');
    const a = read(user.toLowerCase());
    // 되돌리기는 결제를 기다리는 동안에도 한다. 할인을 쓴 기간이 지금 기간일 때만이다.
    if (a.state === 'active' && a.period.pay === mark) {
      a.perks.discount = Math.max(0, a.perks.discount - won);
      save(a);
    }
  }

  function seat(user, take) {
    const list = seats(), mark = planMark(user);
    if (list.includes(mark) === take) return true;
    if (take && list.length >= B.ultraSeats) return false;
    store.put(SEATS, mode, { mode, users: take ? [...list, mark] : list.filter(m => m !== mark) });
    return true;
  }

  function verifiedKey(card) {
    try {
      const key = store.decrypt(card.box);
      return valid(key, /^[\w-]{8,200}$/) && hash(key) === card.mark ? key : null;
    } catch {
      return null;
    }
  }

  // 계정이 쓰는 카드와, 결제를 기다리는 동안 결제 줄에 옮겨 둔 옛 카드(결제되지 않으면 되돌린다)는 지울 카드가 아니다
  const kept = (a, mark) => a.card?.mark === mark || (!!a.open && payment(a.open.pay)?.previous?.mark === mark);

  function enqueue(a, card) {
    if (!card || a.drop.some(c => c.mark === card.mark) || a.gone?.includes(card.mark)) return;
    const { box, mark, set, channel } = card;
    a.drop.push({ box, mark, set, channel, tries: 0, at: now() });
  }

  // 구독이 끝나는 모든 거래는 예약과 밀림을 비우고 자리를 내놓는다. 카드는 지금 끊고 돌려받기와 바깥 취소에서만 남긴다.
  function end(a, why, keepCard = false) {
    seat(a.user, false);
    if (!keepCard && a.card) {
      const card = a.card;
      a.card = null;
      enqueue(a, card);
    }
    setNext(a, null);
    Object.assign(a, { state: 'ended', why, late: null, ultra: 0 });
  }

  function usedBeforeTrim(p) {
    // 지갑 자리가 모자라면 다 쓴 묶음이 먼저 빠진다. 끝내기 기록은 그대로 남는다.
    const owner = hash(p.user);
    let used = 0;
    for (const row of store.all(LOG)) {
      if (row.user !== owner || row.act !== 'settle') continue;
      for (const part of row.parts) if (part.lot === p.id) used += part.used;
    }
    return used;
  }

  // 지금 끊고 돌려받을 금액(8-6). 바깥 취소가 있었던 결제는 그 합을 빼고 사람이 확인한 뒤 돌려준다.
  function quote(a) {
    const p = payment(a.period.pay);
    if (p?.user !== a.user || !sameMode(p) || p.state !== 'paid') throw new Error('이번 달 결제를 확인해 주세요.');
    const info = credits.payInfo(a.user, p.id), lot = credits.lotOf(a.user, p.id);
    // 밀려 있으면 돌려줄 돈은 없지만, 딸린 크레딧을 잡은 일이 끝나기 전에는 끊지 않도록 잡힌 수는 그대로 본다.
    if (a.late) return { pay: p.id, back: 0, check: false, held: info.held };
    const raw = refundOf({ price: a.price, ...a.period, today: today(), used: lot ? lot.used : usedBeforeTrim(p),
      review: a.perks.review, discount: a.perks.discount, cancellable: p.amount }).won;
    const back = p.outside > 0 ? Math.max(0, Math.min(raw - p.outside, p.amount - p.outside)) : raw;
    // 돌려줄 돈이 있을 때만 사람이 확인한 뒤 돌려준다. 0원이면 환불 줄을 만들지 않으니 확인 중으로도 보이지 않는다
    return { pay: p.id, back, check: p.outside > 0 && back > 0, held: info.held };
  }

  function makeRefund(p, won, why, state = 'made') {
    if (!won || p.refund) return null;
    // base: 환불을 적을 때 이미 본 바깥 취소. 사람이 처리했다고 할 때 이만큼에 환불 금액이 더 돌아갔는지 본다.
    p.refund = { id: 'sr-' + random(), amount: won, why, state, tries: 0, at: now(), cancel: null, sentAt: null, retryDay: '', base: p.outside || 0 };
    if (state === 'check') issue(p.user, 'CHECK', p.id, won, p.refund.id);
    savePay(p);
    return p.refund.id;
  }

  function toCheck(p, r) {
    r.state = 'check';
    issue(p.user, 'CHECK', p.id, r.amount, r.id);
  }

  function refused(p, r) {
    if (r.tries >= 3) {
      r.state = 'stuck';
      issue(p.user, 'REFUND', p.id, r.amount, r.id);
    } else {
      r.state = 'made';
      r.retryDay = addDays(today(), 1);
    }
  }

  // 8-1의 관문. 새로 거두는 모든 길이 지난다. 빈 글이면 열려 있다.
  function gate(a, card, why, due) {
    if (!sellable(a.user) || a.closing) return 'CLOSED';
    // 다음 달과 밀린 달은 그 구독이 아직 살아 있을 때만 거둔다(밖에서 취소돼 끝난 구독의 갱신을 다시 보내지 않는다).
    if (RENEW.includes(why) && !active(a)) return 'CLOSED';
    // 가입 결제는 이용표를 받은 날(한국 날짜)에만 보낸다. 자정을 넘겨 다시 보내면 동의 화면에 보인 다음 결제일과 환불 기한이 하루씩 밀린다(8-2)
    if (why === 'join' && due !== today()) return 'CLOSED';
    if (!card) return 'CARD';
    const set = setOf(card.set, card.channel);
    if (!set) {
      issue(a.user, 'CHANNEL', '', 0, card.mark);
      return 'CARD';
    }
    if (pausedUntil(set.n) > now()) return 'LATER';
    if (RENEW.includes(why) && now() >= edge(due)) return 'CLOSED';
    return '';
  }

  function renewal(a, why) {
    const target = a.next?.plan ? a.next : a;
    return { why, sub: a.sub, n: a.n + 1, plan: target.plan, price: target.price, terms: target.terms,
      due: a.late?.due || a.period.untilDay, pack: 0 };
  }

  // 8-1의 적기. 관문을 지나면 결제 줄을 asked로 만들고 open에 건다. 울트라는 자리를 먼저 잡는다.
  function prepare(a, order, card, ticket = null) {
    const { user } = a;
    if (a.open) return { code: 'BUSY' };
    const closed = gate(a, card, order.why, order.due);
    if (closed) return { code: closed };
    if (!verifiedKey(card)) {
      // 암호화해 둔 카드가 등록한 표시와 다르면 결제 줄을 만들지 않고 사람이 본다.
      issue(user, 'CARD_MISMATCH', '', 0, card.mark);
      return { code: 'CARD' };
    }
    if (order.why === 'credits' && !credits.room(user)) return { code: 'ROOM' };
    let { plan, price, terms } = order, bumped = false;
    if (plan === 'ultra' && !seat(user, true)) {
      if (!(RENEW.includes(order.why) && a.next?.plan === 'ultra' && a.plan === 'basic')) return { code: 'FULL' };
      // 결제일에 울트라 자리가 다 찼으면 예약을 지우고 들 때 동의한 기본 값으로 거둔 뒤 「내 가게」에 알린다.
      ({ plan, price, terms } = a);
      setNext(a, null);
      bumped = true;
    }
    let attempt = 1;
    const number = () => order.why === 'credits' ? 'sc-' + order.sub + '-1' : 'so-' + order.sub + '-' + order.n + '-' + attempt;
    if (order.why === 'credits') {
      if (payment(number())) return { code: 'BUSY' };
    } else while (payment(number())) attempt++;
    const id = number(), at = now(), set = setOf(card.set, card.channel);
    const p = { v: 1, id, user, mode, set: set.n, channel: set.channel, why: order.why, sub: order.sub, n: order.n, try: attempt,
      plan, price, terms, due: order.due, pack: order.pack || 0, amount: price, card: card.mark, ticket: ticket?.id ?? null,
      state: 'asked', code: '', reply: '', ours: false, at, sentAt: null, firstSentAt: null, paidAt: null, checkedAt: null, refund: null,
      previous: null, outside: 0, seenAt: null, granted: null, grantUntil: 0, rev: 0 };
    if (ticket && ['join', 'credits'].includes(order.why)) {
      // 옛 카드는 결과가 정해질 때까지 결제 줄에 옮겨 둔다. 결제되면 지우고 아니면 되돌린다.
      p.previous = a.card;
      a.card = card;
    }
    // 알림은 그달(구독과 몇째 달)에 붙인다. 같은 달의 다시 거두기로 결제돼도 다음 기간까지 남는다.
    if (bumped) a.notice = { kind: 'seat', at, sub: order.sub, n: order.n };
    a.open = { pay: id, why: order.why, at };
    if (ticket) Object.assign(ticket, { state: 'waiting', mark: card.mark, pay: id, card: mask(card) });
    savePay(p);
    save(a);
    if (ticket) saveTicket(ticket);
    return { charge: id };
  }

  function matches(p, receipt) {
    return receipt?.kind === 'paid' && receipt.won === p.amount && typeof receipt.key === 'string' && hash(receipt.key) === p.card;
  }

  // 결제된 줄인데 포트원이 다르게 보이는 답: 어긋남, 금액이나 카드가 다른 결제, 없음, 실패, 아직 끝나지 않음. 조회하지 못한 것(모름)은 아니다.
  const oddReceipt = receipt => ['mismatch', 'paid', 'none', 'failed', 'waiting'].includes(receipt?.kind);

  // 실패나 대기로 보인 결제도 금액과 카드가 장부와 같을 때만 그대로 읽는다(빌링키는 실패한 결제에 없을 수 있다).
  const sameCharge = (p, receipt) => receipt.won === p.amount && (receipt.key == null || hash(receipt.key) === p.card);

  function judge(p, receipt) {
    if (!receipt) return 'wait';
    if (receipt.kind === 'paid') return matches(p, receipt) ? 'paid' : 'odd';
    if (receipt.kind === 'mismatch') return 'odd';
    if (receipt.kind === 'failed') return sameCharge(p, receipt) ? 'declined' : 'odd';
    if (receipt.kind === 'waiting' && !sameCharge(p, receipt)) return 'odd';
    if (receipt.kind === 'none') {
      if (p.reply === 'refused') return 'declined';
      if (p.reply === 'ours' && OURS.has(p.code)) return 'ours';
      return 'none';
    }
    return 'wait';
  }

  // 결제됨: 사건 표의 「결제됨」 칸
  function grant(a, p) {
    p.previous = null;
    if (p.why === 'credits') {
      const result = credits.give(p.user, { id: p.id, kind: 'bought', n: p.pack, until: p.paidAt + C.boughtDays * DAY, pay: p.id });
      Object.assign(p, { granted: result.ok, grantN: p.pack, grantDay: today() });
      if (!result.ok) issue(p.user, 'CREDITS', p.id, p.pack * C.won);
      return;
    }
    const join = p.why === 'join', paidDay = kstDay(p.paidAt);
    const anchor = join ? paidDay : a.anchor, fromDay = join ? paidDay : p.due;
    const untilDay = nthDay(anchor, p.n), until = atHour(untilDay, B.hour);
    if (p.plan !== 'ultra') seat(a.user, false);
    // 새 기간은 다른 달이 남긴 알림만 비운다. 이 달을 거두며 남긴 자리 알림은 다음 기간까지 남는다.
    if (join || a.notice?.sub !== p.sub || a.notice?.n !== p.n) a.notice = null;
    setNext(a, null);
    Object.assign(a, {
      state: 'active', why: p.why, sub: p.sub, n: p.n, plan: p.plan, price: p.price, terms: p.terms, anchor,
      period: { from: p.paidAt, until, fromDay, untilDay, pay: p.id, paidDay }, late: null,
      months: join ? 1 : a.months + 1, ultra: p.plan === 'ultra' ? (join ? 1 : a.ultra + 1) : 0, perks: { review: 0, discount: 0 },
    });
    const n = C.plan[p.plan];
    if (!n) return;
    const result = credits.give(p.user, { id: p.id, kind: 'plan', n, until, pay: p.id });
    // 넣지 못했으면 그때의 수와 날을 적어 두고, 하루 한 번 같은 수로 다시 넣는다(regrant).
    Object.assign(p, { granted: result.ok, grantUntil: until, grantN: n, grantDay: today() });
    if (!result.ok) issue(p.user, 'CREDITS', p.id, n * C.won);
  }

  // 거절, 우리 설정 탓, 거둘 수 없음: 사건 표의 세 칸
  function fail(a, p, verdict) {
    if (p.ticket && ['join', 'credits'].includes(p.why) && a.card?.mark === p.card) {
      // 이번에 등록한 카드는 지울 목록, 옛 카드는 계정 줄로 되돌린다.
      const fresh = a.card;
      a.card = p.previous || null;
      // 옛 카드와 같은 카드로 들었으면(결제사가 같은 빌링키를 돌려준 때) 되돌린 카드를 지우지 않는다
      if (fresh.mark !== a.card?.mark) enqueue(a, fresh);
    }
    p.previous = null;
    if (!active(a) || a.plan !== 'ultra') seat(a.user, false);
    // 그사이 구독이 끝났으면(밖에서 취소된 때) 결제 줄과 open만 정리하고 밀림은 다시 세우지 않는다.
    if (verdict !== 'declined' || !['month', 'late'].includes(p.why) || !active(a) || (p.why === 'late' && !a.late)) return;
    const due = p.why === 'month' ? p.due : a.late.due;
    const next = addDays(kstDay(p.sentAt || p.at), 1);
    // 다음 차례는 시도한 날의 다음 날이다. 그날이 E를 넘으면 더 하지 않고 E에 끝난다.
    const nextDay = atHour(next, B.hour) < edge(due) ? next : '';
    if (p.why === 'month') {
      a.state = 'late';
      a.late = { due, nextDay };
    } else a.late.nextDay = nextDay;
  }

  // 우리 환불이 아닌 성공한 취소의 합
  const others = (p, receipt) => receipt.cancelled.filter(c => c.status === 'SUCCEEDED' && !ours(c, p.refund)).reduce((n, c) => n + c.won, 0);

  // 8-9. 우리 환불이 아닌 성공한 취소의 합이 늘었을 때만 본다. 늘어난 만큼 셈하지 않는다. 합이 줄어든 답은 compare가 먼저 사람에게 넘긴다.
  function outside(p, receipt, a = null) {
    const total = others(p, receipt);
    if (total <= p.outside) return false;
    p.outside = total;
    if (p.why === 'credits') {
      credits.freeze(p.user, { pay: p.id, id: 'out-' + hash(p.id + '/' + total).slice(0, 32), why: 'outside' });
    } else {
      a ||= read(p.user);
      if (active(a) && a.period.pay === p.id && receipt.cancelledWon >= receipt.won) {
        credits.closePay(p.user, { pay: p.id, id: 'out-' + hash(p.id).slice(0, 32), why: 'outside' });
        end(a, 'outside', true);
        save(a);
      }
    }
    issue(p.user, 'OUTSIDE', p.id, total, String(total));
    savePay(p);
    return true;
  }

  // 결제된 줄의 조회 답을 장부와 대 보는 한 자리다(거래 안에서 부른다). 돈을 내보내거나 권리를 바꾸는 길은 모두 이 답으로 제 할 일을 정한다.
  // 'ok' 장부와 맞다. 늘어난 바깥 취소는 take일 때 여기서 반영한다(사람의 환불 끝은 그 취소를 이 환불로 받아들이므로 take 없이 부른다).
  // 'later' 조회하지 못했다. 아무것도 적지 않고 다음 차례에 다시 본다.
  // 'odd' 포트원의 기록이 장부와 다르다(금액, 카드, 상태, 없음). 'less' 바깥 취소 합이 앞서 본 것보다 줄었다. 둘은 사람이 볼 목록에 올린다.
  // 조회한 결제는 그날 본 것으로 적어, 하루 한 번 맞춰 보기가 같은 날 다시 묻지 않게 한다.
  function compare(p, receipt, take = true, a = null) {
    let seen = 'ok';
    if (!matches(p, receipt)) {
      if (!oddReceipt(receipt)) return 'later';
      seen = 'odd';
    } else if (others(p, receipt) < p.outside) seen = 'less';
    if (seen !== 'ok') issue(p.user, 'MISMATCH', p.id, p.amount);
    else if (take) outside(p, receipt, a);
    p.seenAt = now();
    savePay(p);
    return seen;
  }

  // 8-1의 반영하기. 결제 줄이 asked일 때만 한다. 이미 연 거래 안에서는 applyNow를 부른다.
  function apply(id, verdict, receipt = null) {
    return tx(() => applyNow(id, verdict, receipt));
  }

  function applyNow(id, verdict, receipt = null) {
    const p = payment(id);
    if (p.state !== 'asked') return resultOf(p);
    if (!['paid', 'declined', 'ours', 'closed'].includes(verdict)) {
      // 어긋난 답을 한 번이라도 본 결제는 사람이 볼 때까지 같은 번호로 다시 보내지 않는다(조회만 이어 간다)
      if (verdict === 'odd') {
        issue(p.user, 'MISMATCH', id, p.amount);
        p.odd = true;
      }
      if (now() - p.at >= DAY) issue(p.user, 'UNKNOWN', id, p.amount);
      p.checkedAt = now();
      savePay(p);
      return 'WAITING';
    }
    const a = read(p.user), mine = a.open?.pay === id;
    if (mine) a.open = null;
    let twice = false;
    if (verdict === 'paid') {
      p.state = 'paid';
      p.code = '';
      p.paidAt = receipt.paidAt || p.sentAt || p.at;
      // 새 카드로 결제됐으니 옮겨 두었던 옛 카드는 지울 목록에 넣는다.
      if (p.previous && p.previous.mark !== a.card?.mark) enqueue(a, p.previous);
      // 답을 기다리는 사이 구독이 끝났으면(밖에서 지난 달이 모두 취소된 때) 이 갱신으로 되살리지 않고 모두 돌려준다.
      const ended = RENEW.includes(p.why) && !active(a);
      twice = !mine || ended || (p.why !== 'credits' && payments(p.user).some(o => o.id !== id && o.state === 'paid' && o.sub === p.sub && o.n === p.n));
      if (twice) {
        // 일어나면 안 되는 일의 마지막 그물: 같은 달이 두 번 결제됐으면 이번 것을 모두 돌려준다.
        // 첫 조회에서 이미 밖에서 취소된 몫이 보이면 그만큼은 돌려주지 않고 바깥 취소로 적는다. 모두 취소됐으면 환불을 만들지 않고,
        // 일부만 취소됐으면 나머지를 사람이 확인한 뒤 돌려준다(8-6과 같다)
        p.previous = null;
        const out = others(p, receipt);
        if (out > 0) {
          p.outside = out;
          issue(p.user, 'OUTSIDE', id, out, String(out));
        }
        makeRefund(p, Math.max(0, p.amount - p.outside), ended ? 'ended' : 'duplicate', p.outside > 0 ? 'check' : 'made');
        issue(p.user, ended ? 'ENDED' : 'DUPLICATE', id, p.amount);
        if (ended) seat(a.user, false);
      } else grant(a, p);
    } else {
      p.state = 'failed';
      p.ours = verdict !== 'declined';
      p.code = verdict === 'closed' ? 'CLOSED' : receipt?.code || p.code || 'FAILED';
      if (verdict === 'ours') {
        // 우리 설정 탓은 그 벌의 일이다. 그 벌로만 한 시간 거두지 않고, 목록에는 벌마다 열린 줄 하나만 선다.
        pause(p.set);
        issue('', 'CONFIG', '', 0, String(p.set), true);
      }
      if (mine) fail(a, p, verdict);
      else p.previous = null;
    }
    savePay(p);
    save(a);
    // 처음 결제된 답은 judge가 장부와 맞는 것을 이미 봤고 앞서 본 바깥 취소도 없다. 늘어난 바깥 취소만 반영하고,
    // 본 날짜는 적지 않아 그날 하루 한 번 맞춰 보기도 이 결제를 한 번 본다
    if (verdict === 'paid' && !twice) outside(p, receipt, a);
    const t = p.ticket && store.get(TICKET, p.ticket);
    if (t?.pay === id) {
      // 결제됐지만 첫 조회에서 이미 밖에서 취소된 것이 보였거나, 권리를 주지 않고 모두 돌려주기로 한 결제(같은 달 두 번,
      // 답을 기다리는 사이 끝난 구독)면 「끝」 대신 닫힘으로 알린다(결과는 앱에 보인다)
      t.state = p.state === 'paid' && (twice || p.outside > 0) ? 'closed' : pageState(p);
      if (t.state === 'done' && active(a) && a.period?.pay === id) Object.assign(t, { paidDay: a.period.paidDay, nextDay: a.period.untilDay });
      // 카드 바꾸기 표는 결과가 정해진 때의 밀림 일정을 표에 적어 둔다. 뒤에 바뀐 일정은 이 표로 읽지 않는다
      if (t.for === 'card') Object.assign(t, lateDays(a));
      saveTicket(t);
    }
    return resultOf(p);
  }

  function chargeName(p) {
    return p.pack ? '솔리오 ' + C.name + ' ' + p.pack : p.plan === 'ultra' ? '솔리오 울트라' : '솔리오 기본';
  }

  // 8-1의 보내기. 관문이 열렸을 때만 보내고, 한 번도 보내지 않은 결제가 닫힌 관문을 만나면 failed로 닫는다.
  async function deliver(id, pg) {
    if (stopping()) return 'WAITING';
    const key = tx(() => {
      const p = payment(id);
      if (p.state !== 'asked') return null;
      const a = read(p.user);
      const ready = a.open?.pay === id && a.card?.mark === p.card && !gate(a, a.card, p.why, p.due);
      const key = ready && verifiedKey(a.card);
      if (ready && !key) issue(p.user, 'CARD_MISMATCH', id, p.amount, p.card);
      if (!key) return '';
      p.sentAt = now();
      // 조회 간격은 처음 보낸 때부터 센다. 줄을 만든 뒤 늦게 보낸 결제도 10분 동안은 1분마다 본다.
      p.firstSentAt ||= p.sentAt;
      savePay(p);
      return key;
    });
    if (key === null) return resultOf(payment(id));
    // 보냈는지 보기와 닫기를 한 거래에서 한다. 그사이 다른 차례가 보냈으면 닫지 않고 조회를 기다린다
    if (!key) return tx(() => applyNow(id, payment(id).sentAt ? 'wait' : 'closed'));
    const p = payment(id);
    const reply = await pg.charge({ id, key, won: p.amount, customer: planMark(p.user), name: chargeName(p) });
    tx(() => {
      const row = payment(id);
      if (row.state !== 'asked') return;
      row.reply = reply.kind;
      row.code = reply.code || '';
      savePay(row);
    });
    const receipt = await pg.payment(id);
    return apply(id, judge(payment(id), receipt), receipt);
  }

  // 8-1의 확인하기와 모르는 동안. 1분마다 보고, 10분이 지나도 기록이 없으면 같은 번호와 같은 열쇠로 다시 보낸다.
  async function collect(id, initial = false) {
    if (running.has(id) || stopping()) return 'WAITING';
    running.add(id);
    try {
      const p = payment(id);
      if (!p || p.state !== 'asked') return p ? resultOf(p) : 'WAITING';
      const set = setOf(p.set, p.channel);
      if (!set) {
        // 벌을 찾지 못한 결제는 사람이 볼 목록에 올린다(8-11). 한 번도 보내지 않은 결제는 같은 거래에서 닫고, 보낸 결제는 조회할 벌이 없으니 사람이 본다
        return tx(() => {
          issue(p.user, 'CHANNEL', id, p.amount);
          return payment(id).sentAt ? 'WAITING' : applyNow(id, 'closed');
        });
      }
      const pg = client(set);
      if (!p.sentAt) return await deliver(id, pg);
      const start = p.firstSentAt || p.sentAt, age = now() - start;
      const interval = age >= DAY ? HOUR : age >= B.resendMs ? B.resendMs : MINUTE;
      const crossed = [B.resendMs, DAY].some(ms => p.checkedAt - start < ms && age >= ms);
      if (!initial && p.checkedAt && now() - p.checkedAt < interval && !crossed) return 'WAITING';
      const receipt = await pg.payment(id);
      const verdict = judge(p, receipt);
      if (verdict === 'none' && now() - p.sentAt >= B.resendMs && !p.odd) return await deliver(id, pg);
      return apply(id, verdict, receipt);
    } finally {
      running.delete(id);
    }
  }

  // 8-8. 보내기 직전에 조회하고, 우리 성공, 요청 중, 남의 취소 차례로 본다.
  function inspectRefund(id, receipt, sent = null) {
    return tx(() => {
      const p = payment(id), r = p.refund;
      if (!r || !['made', 'asked'].includes(r.state)) return null;
      // 결제 기록이 장부와 다르게 보이거나 바깥 취소 합이 줄어든 답이면 환불을 더 보내지 않고 사람이 본다. 조회하지 못한 것(답 없음)은 다음 차례에 다시 본다
      const seen = compare(p, receipt);
      if (seen !== 'ok') {
        if (seen !== 'later') toCheck(p, r);
        else if (sent?.kind === 'refused') refused(p, r);
        savePay(p);
        return null;
      }
      const mine = receipt.cancelled.filter(c => ours(c, r)), wins = mine.filter(c => c.status === 'SUCCEEDED');
      if (wins.length < 2 && mine.some(c => c.status === 'REQUESTED')) {
        // 우리 취소가 요청 중이면 기다린다. 금액이 맞는 성공이 이미 있어도 요청 중인 것까지 정해진 뒤에 본다
      } else if (wins.length === 1 && wins[0].won === r.amount) {
        r.state = 'done';
        r.cancel = wins[0].id ?? '';
      } else if (mine.some(c => c.status === 'SUCCEEDED') || receipt.cancelled.some(c => !ours(c, r))) {
        // 금액이 다른 우리 취소, 같은 환불 번호로 둘 이상 성공한 취소(장부보다 더 돌려줬다), 남의 취소가(어떤 상태든) 보이면 보내지 않고 사람이 본다.
        toCheck(p, r);
      } else if (sent?.kind === 'refused' || (r.state === 'asked' && mine.some(c => c.status === 'FAILED' && words(c.reason).includes(r.id + '-' + r.tries)))) {
        refused(p, r);
      } else if (!sent && !stopping()) {
        if (r.state === 'made') {
          if (r.retryDay && r.retryDay > today()) return null;
          r.tries++;
          r.state = 'asked';
        } else if (now() - r.sentAt < B.resendMs) return null;
        r.sentAt = now();
        savePay(p);
        return { id, won: r.amount, remain: receipt.won - receipt.cancelledWon, reason: '솔리오 환불 ' + r.id + '-' + r.tries,
          key: r.id + '-' + r.tries };
      }
      savePay(p);
      return null;
    });
  }

  async function refund(id) {
    if (!id || stopping() || refunding.has(id)) return;
    const p = payment(id), r = p?.refund;
    if (!r || !['made', 'asked'].includes(r.state) || (r.state === 'made' && r.retryDay && r.retryDay > today())) return;
    const set = setOf(p.set, p.channel);
    if (!set) {
      tx(() => issue(p.user, 'CHANNEL', id, r.amount));
      return;
    }
    refunding.add(id);
    try {
      const pg = client(set);
      const request = inspectRefund(id, await pg.payment(id));
      if (request) {
        const sent = await pg.cancel(request);
        inspectRefund(id, await pg.payment(id), sent);
      }
    } finally {
      refunding.delete(id);
    }
  }

  // 돈을 돌려주기 전에 그 결제를 조회해 바깥 취소를 먼저 반영한다(8-6, 8-7, 8-12). 돌려줄 돈은 조회가 장부와 맞을 때만 셈한다.
  // 'ok': 조회가 장부와 맞다. 'later': 조회하지 못했다(잠시 뒤 다시). 'odd': 벌을 못 찾았거나 포트원의 기록이 장부와 다르다(사람이 볼 목록).
  // 장부의 이 계정 결제가 아니면(남의 것, 다른 MODE, 결제되지 않음) 'ok'로 돌려, 바꾸는 쪽이 제 까닭으로 답하게 한다.
  async function peek(id, user) {
    const p = payment(id);
    if (!p || p.user !== user || !sameMode(p) || p.state !== 'paid') return 'ok';
    const set = setOf(p.set, p.channel);
    if (!set) {
      tx(() => issue(p.user, 'CHANNEL', id, p.amount));
      return 'odd';
    }
    const receipt = await client(set).payment(id);
    return tx(() => {
      const seen = compare(payment(id), receipt);
      return seen === 'less' ? 'odd' : seen;
    });
  }

  function state(user) {
    const a = read(user), view = credits.view(user), mine = payments(user);
    const readerUntil = reader(user), paid = active(a), sell = sellable(user);
    const bought = !!(paid || a.card || view.left || view.held || view.frozen || mine.some(p => p.state !== 'failed'));
    const basic = { sell, bought, plan: paid ? a.plan : readerUntil ? 'basic' : 'free', from: paid ? 'paid' : readerUntil ? 'reader' : 'none', readerUntil };
    if (!sell && !bought) return basic;
    let q = null;
    if (paid) {
      try { q = quote(a); } catch { report('solio-plan-quote'); }
    }
    // 결제일이 지났는데 아직 다음 기간이 없다(거두는 중이거나 밀렸거나 거두지 못함). 이때는 예약을 받지 않는다.
    const due = paid && now() >= a.period.until;
    const refunds = mine.filter(p => p.refund).map(p => p.refund);
    const total = list => list.reduce((n, r) => n + r.amount, 0);
    const packs = mine.filter(p => p.why === 'credits' && p.state === 'paid').flatMap(p => {
      const info = credits.payInfo(user, p.id);
      if (!info.left && !info.held && !info.frozen && !p.refund) return [];
      const back = p.refund || info.held || info.frozen ? 0 : Math.max(0, Math.min(info.left * C.won, p.amount - p.outside));
      return [{ pay: p.id, n: p.pack, left: info.left, held: info.held, frozen: info.frozen,
        until: lastDay(info.until || p.paidAt + C.boughtDays * DAY), back, refund: p.refund?.state || '' }];
    });
    // 오늘 목록의 「충전한 크레딧이 없어집니다」에 쓰는 값. 같은 날 없어지는 충전 묶음은 한데 센다(얼린 묶음은 view가 이미 뺐다).
    const charged = view.lots.filter(lot => lot.kind === 'bought'), goes = charged.length ? lastDay(charged[0].until) : '';
    const soonBought = goes ? { n: charged.filter(lot => lastDay(lot.until) === goes).reduce((n, lot) => n + lot.left, 0), until: goes } : null;
    return {
      ...basic, test: mode === 'TEST', won: paid ? a.price : 0, until: paid ? a.period.untilDay : '', pay: paid ? a.period.pay : '',
      // 결제일이 지났는데 밀림도 결제 중도 끊기 예약도 아닌 때(판매가 닫혔거나 시험 계정에서 빠져 거두지 못함). 이 날(E 전날)까지 지금처럼 쓴다.
      overdue: due && !a.late && !a.open && !a.next?.stop ? kstDay(edge(a.period.untilDay) - 1) : '',
      next: paid && a.next ? { do: a.next.stop ? 'stop' : a.next.plan === 'ultra' ? 'up' : 'down', at: a.period.untilDay, won: a.next.price || 0 } : null,
      // 예약을 바꾸는 요청에 그대로 돌려보낼 표식(예약이 없을 때도 있다)
      nextTag: paid ? nextTag(a) : '',
      late: a.late ? { until: kstDay(edge(a.late.due) - 1), again: a.late.nextDay || '', won: renewal(a, 'late').price } : null,
      busy: a.open ? { why: a.open.why } : null, closing: !!a.closing,
      notice: a.notice ? { kind: a.notice.kind, at: kstDay(a.notice.at) } : null,
      card: a.card ? { ...mask(a.card), tag: cardTag(a.card) } : null, forget: !!a.card && !paid && !a.open,
      refunding: total(refunds.filter(r => ['made', 'asked'].includes(r.state))),
      checking: total(refunds.filter(r => ['check', 'stuck'].includes(r.state))),
      credits: { left: view.left, held: view.held, frozen: view.frozen,
        soon: view.soon && { n: view.soon.n, until: lastDay(view.soon.until) }, soonBought, bought: packs },
      quote: {
        up: a.state === 'active' && a.plan === 'basic' && sell && !due ? { won: B.won.ultra, seats: spare() } : null,
        down: a.state === 'active' && a.plan === 'ultra' && !due ? { won: B.won.basic } : null,
        quit: q ? { pay: q.pay, back: q.back, check: q.check, held: q.held > 0 } : null,
      },
      plans: Object.entries(B.won).map(([id, won]) => ({ id, won, credits: C.plan[id], seats: id === 'ultra' ? spare() : null })),
      packs: C.packs.map(n => ({ n, won: n * C.won })), terms: B.terms, termsUrl: B.termsUrl,
    };
  }

  // 이용표(8-2). 살아 있는 이용표는 계정마다 하나이고 카드 등록은 한 번이다. 빈 글이면 그대로 쓸 수 있다.
  function ticketCheck(a, t) {
    if (a.closing || (t.for !== 'card' && !sellable(a.user))) return 'closed';
    const set = cfg.latest;
    if (!set || t.set !== set.n || t.channel !== set.channel || t.terms !== B.terms) return 'changed';
    if (t.for === 'join') {
      if (active(a) || !Object.hasOwn(B.won, t.plan) || t.won !== B.won[t.plan]) return 'changed';
      if (t.plan === 'ultra' && !spare() && !holds(a.user)) return 'full';
    } else if (t.for === 'credits') {
      if (a.card || a.late || !C.packs.includes(t.pack) || t.won !== t.pack * C.won) return 'changed';
    } else if (!a.card || a.card.mark !== t.cardMark || t.won !== (a.late ? renewal(a, 'card').price : 0)) return 'changed';
    // 우리 설정 탓으로 멈춘 벌로는 새 카드를 받아도 거둘 수 없으니 들기와 충전의 창을 열지 않는다. 밀린 카드 바꾸기는 카드만이라도 바꾼다.
    // 채널 종류가 틀린 벌은 카드 바꾸기 창도 열지 않는다.
    if (pausedUntil(set.n) > now() && (t.for !== 'card' || shutType(set.n))) return 'later';
    return '';
  }

  function ticket(a, input) {
    if (input.for === 'card' ? !cfg.latest || !mode : !sellable(a.user)) return { code: 'CLOSED' };
    if (a.late && input.for !== 'card') return { code: 'LATE' };
    // 가장 새 벌이 우리 설정 탓으로 멈춘 동안에는 들기와 충전의 이용표를 만들지 않는다.
    if (pausedUntil(cfg.latest.n) > now() && (input.for !== 'card' || shutType(cfg.latest.n))) return { code: 'LATER' };
    if (input.for === 'join' && active(a)) return { code: 'USED' };
    if (input.for === 'card' && !a.card) return { code: 'CARD' };
    if (input.for === 'credits' && a.card) return { code: 'USED' };
    const rows = store.all(TICKET).filter(row => row.user === a.user && sameMode(row));
    // 하루가 지난 이용표는 쪽에서도 더 읽지 않으니 지운다(결제 줄은 이용표가 없어도 그대로 끝난다).
    for (const row of rows) if (now() - row.at >= DAY) store.remove(TICKET, row.id);
    const mine = rows.filter(row => now() - row.at < DAY);
    if (mine.filter(row => kstDay(row.at) === today()).length >= B.ticketsPerDay) return { code: 'TOO_MANY' };
    const at = now(), token = randomBytes(32).toString('hex'), card = input.for === 'card';
    // 들기 표는 연 날(한국 날짜)의 자정을 넘기지 않는다. 동의한 화면의 다음 결제일과 전액 환불 기한이 실제 결제일과 어긋나지 않게 한다
    const until = input.for === 'join' ? Math.min(at + B.ticketMs, atHour(addDays(kstDay(at), 1), 0)) : at + B.ticketMs;
    const t = { id: hash(token), v: 1, user: a.user, mode, set: cfg.latest.n, channel: cfg.latest.channel, for: input.for,
      plan: input.for === 'join' ? input.plan : '', pack: input.pack || 0,
      won: card ? (a.late ? renewal(a, 'card').price : 0) : input.won, terms: card ? B.terms : input.terms,
      at, until, sub: input.for === 'join' ? random() : '', cardMark: a.card?.mark || '',
      state: 'ready', tried: '', mark: '', pay: '', card: null };
    const reason = ticketCheck(a, t);
    if (reason) return { code: reason.toUpperCase() };
    for (const row of mine) if (row.state === 'ready') saveTicket({ ...row, state: 'closed' });
    saveTicket(t);
    // 알리는 날은 표를 쓸 수 있는 마지막 날이다. 자정 정각에 끝나는 표는 그 전날까지 쓴다
    return { link: siteUrl + '#' + token, until: lastDay(t.until) };
  }

  // 쪽은 표를 만든 뒤 한 시간까지 읽는다. 카드를 받는 길만 하루까지 읽는다. 휴대폰에서 카드 등록을 마치고 늦게 돌아와도
  // 그 키가 이 계정의 것인지 확인해 지울 목록에 넣으려는 것이다(지난 표로는 거두지 않는다).
  function findTicket(token, grace = HOUR) {
    const t = valid(token, /^[a-f0-9]{64}$/) && store.get(TICKET, hash(token));
    if (!t || !sameMode(t) || now() >= t.at + grace) throw new Fault(403, 'EXPIRED');
    return t;
  }

  // 쪽에 돌려줄 결과. 다음 결제일은 결제가 반영된 뒤 서버가 정한 것만 싣는다.
  // 카드 바꾸기 표는 카드가 바뀌었는지(swapped)와, 밀려 있으면 다시 거두는 날(again)과 끝나는 날(last)을 따로 알린다.
  function pageResult(t, state = t.state) {
    const swapped = t.for === 'card' && !!t.card;
    return { version: 1, ok: true, state, card: t.card, swapped, until: state === 'done' && t.nextDay || '',
      again: swapped && t.again || '', last: swapped && t.last || '' };
  }
  // 카드 바꾸기 표에 적어 두는 밀림 일정(다시 거두는 날과 끝나는 날)
  const lateDays = a => ({ again: a.late?.nextDay || '', last: a.late ? kstDay(edge(a.late.due) - 1) : '' });
  // 쪽에 보일 표의 상태. 처음 받은 카드를 결제사에 확인하는 동안(checkAt)은 연 쪽과 묻는 쪽 모두 「기다림」이다.
  // 확인이 끊긴 뒤에는 같은 카드만 다시 받는다. 그 카드를 들고 결과를 묻는 쪽(look)에는 「준비」로 답해 같은 카드를 다시 보내게 하고,
  // 카드 없이 새로 연 쪽(open)에는 「닫힘」으로 답한다(다른 카드를 넣으면 받지 않으니). 휴대폰에서 그 카드를 들고 돌아온 쪽은 닫힘을 봐도 그 카드를 보내 마친다
  const checking = t => !!t.tried && now() - (t.checkAt || 0) < CHECK_MS;
  const lookState = (t, a = null) => t.state !== 'ready' ? t.state : now() >= t.until ? 'expired' : checking(t) ? 'waiting'
    : a ? (a.open || t.tried ? 'closed' : ticketCheck(a, t) || 'ready') : 'ready';

  function open(t) {
    const a = read(t.user), leftMs = Math.max(0, t.until - now());
    const state = lookState(t, a);
    const ready = state === 'ready', join = t.for === 'join', card = t.for === 'card', set = setOf(t.set, t.channel);
    // 계정에서 읽는 값(다음 달 결제액, 독자 특전)은 아직 쓸 수 있는 표에만 싣는다. 끝난 표에는 그 표의 결과만 보인다
    const monthly = join ? t.won : ready && card && active(a) && !a.next?.stop ? a.next?.price ?? a.price : 0;
    const base = pageResult(t, state);
    // 아직 쓸 수 있는 표에는 오늘 결제한다고 본 날짜와 지금 카드를 보인다. 끝난 표에는 그 표의 결과만 보인다.
    if (ready && join) base.until = nthDay(today(), 1);
    if (ready && card && active(a)) base.until = a.late ? nthDay(a.anchor, a.n + 1) : a.period.untilDay;
    if (ready && card) base.card = mask(a.card);
    return { ...base, for: t.for, plan: t.plan, won: t.won, monthly,
      fullUntil: ready && join ? addDays(today(), B.full) : '', credits: join ? C.plan[t.plan] : t.pack,
      readerUntil: ready ? reader(t.user) : '', test: mode === 'TEST', leftMs, termsUrl: B.termsUrl,
      ...(ready && set ? { issue: { storeId: set.storeId, channelKey: set.channelKey, customerId: planMark(t.user), issueName: '솔리오 결제 카드' } } : {}) };
  }

  // 받는 거래에서 이용표 검사를 다시 한다. 거두지 않으면 그 까닭으로 답하고 새 카드를 지울 목록에 넣는다.
  // 밀린 달은 거래 밖에서 조회한 기간(peeked)이 지금 기간일 때만 새 카드로 거둔다.
  function receive(t, card, peeked = '') {
    const a = read(t.user);
    if (t.mark === card.mark) return { state: t.state, charge: t.state === 'waiting' ? t.pay : '' };
    const mine = t.state === 'ready' && t.tried === card.mark;
    // 이미 지운 카드는 다시 받지도 지울 목록에 넣지도 않는다
    const gone = !!a.gone?.includes(card.mark);
    const reject = state => {
      if (!gone && !kept(a, card.mark)) {
        enqueue(a, card);
        save(a);
      }
      if (mine) saveTicket({ ...t, state, mark: card.mark });
      return { state: mine ? state : 'closed' };
    };
    // 이미 쓴 표이거나, 이 표로 처음 받은 카드가 따로 있으면 뒤에 온 카드는 쓰지 않고 지운다. 표는 처음 카드의 것으로 둔다.
    if (!mine) return reject('closed');
    // 지울 목록에 있는 카드(다른 표로 왔다가 닫힌 카드, 바꾸기 전 카드)와 이미 지운 카드는 다시 받지 않는다.
    // 지우기 전에 읽은 카드 조회가 지우기가 끝난 뒤에 와도 지운 카드의 표시(gone)로 가린다
    if (gone || a.drop.some(c => c.mark === card.mark)) return reject('closed');
    if (now() >= t.until) return reject('expired');
    if (a.open) return reject('closed');
    const reason = ticketCheck(a, t);
    if (reason) return reject(reason);
    if (t.for === 'card') {
      // 지금 쓰는 카드가 다시 오면 바꿀 카드가 아니다. 바꾸지도 거두지도 않고 표를 닫는다
      if (a.card?.mark === card.mark) return reject('closed');
      // 밀린 구독의 카드 바꾸기는 거둘 수 없어도 카드를 바꿔 적는다. 결제는 다음 차례에 저절로 한다.
      const old = a.card;
      a.card = card;
      if (old.mark !== card.mark) enqueue(a, old);
      // 조회하지 못했거나 그 뒤 기간이 바뀌었으면 카드만 바꾸고 다음 차례에 거둔다
      const order = a.late && peeked && a.period.pay === peeked ? renewal(a, 'card') : null;
      const action = order && !gate(a, card, 'card', order.due) ? prepare(a, order, card, t) : null;
      if (action?.charge) return action;
      save(a);
      saveTicket({ ...t, state: a.late ? 'later' : 'done', mark: card.mark, card: mask(card), ...lateDays(a) });
      return { state: a.late ? 'later' : 'done' };
    }
    const order = t.for === 'join'
      ? { why: 'join', sub: t.sub, n: 1, plan: t.plan, price: t.won, terms: t.terms, due: today(), pack: 0 }
      : { why: 'credits', sub: hash([mode, t.user, t.id].join('/')).slice(0, 32), n: 1, plan: '', price: t.won, terms: t.terms, due: today(), pack: t.pack };
    const action = prepare(a, order, card, t);
    if (action.code) return reject(action.code === 'FULL' ? 'full' : action.code === 'LATER' ? 'later' : 'closed');
    return action;
  }

  // 카드를 조회하는 사이 이용표가 지워졌으면(하루가 지나 새 표를 만들며 지움) 거두지 않는다. 이 계정의 것으로 확인한 카드는 지울 목록에 넣는다
  function orphan(user, card) {
    const a = read(user);
    if (!a.gone?.includes(card.mark) && !kept(a, card.mark) && !a.drop.some(c => c.mark === card.mark)) {
      enqueue(a, card);
      save(a);
    }
    return { state: 'expired' };
  }

  async function register(token, key) {
    const t = findTicket(token, DAY), mark = hash(key);
    if (t.mark !== mark) {
      const set = setOf(t.set, t.channel);
      // 벌이 바뀐 표다. 이미 쓴 표이거나 다른 카드가 먼저 온 표면 앞 카드의 결과를 싣지 않고 닫힘으로 답한다
      if (!set) return t.state === 'ready' && (!t.tried || t.tried === mark) ? pageResult(t, 'changed') : pageResult({ ...t, card: null }, 'closed');
      // 이용표 하나로 카드 등록은 한 번이다(8-2). 처음 받은 카드의 표시를 먼저 적고, 포트원에 닿지 못했을 때는 같은 카드만 다시 받는다.
      // 확인하는 동안의 시각을 함께 적는다. 결제사에 닿지 못하면 시각만 지우고(같은 카드는 다시 받는다) 503으로 답한다
      tx(() => {
        const row = store.get(TICKET, t.id);
        if (row?.state === 'ready' && (!row.tried || row.tried === mark)) saveTicket({ ...row, tried: mark, checkAt: now() });
      });
      const info = await client(set).card(key).catch(() => ({ kind: 'unknown' }));
      // 같은 표로 같은 카드를 보낸 다른 요청이 이 조회 사이에 먼저 받았으면 그 결과를 돌려준다(8-2). 늦게 끝난 이 조회의 답으로 덮지 않는다
      const taken = store.get(TICKET, t.id);
      if (taken?.mark === mark) {
        if (taken.state === 'waiting' && taken.pay) await collect(taken.pay);
        return pageResult(store.get(TICKET, t.id) || { ...taken, card: null, state: 'closed' });
      }
      if (info.kind === 'unknown') {
        tx(() => {
          const row = store.get(TICKET, t.id);
          if (row?.state === 'ready' && row.tried === mark) saveTicket({ ...row, checkAt: 0 });
        });
        throw new Fault(503, 'UNAVAILABLE', true);
      }
      if (info.kind !== 'ok' || info.customerId !== planMark(t.user)) return tx(() => {
        if (info.kind === 'mismatch') issue(t.user, 'CARD_MISMATCH', '', 0, mark);
        // 이 계정의 카드로 확인되지 않으면 지우지도 받지도 않고 표를 닫는다. 다시 하려면 앱에서 새로 연다.
        const row = store.get(TICKET, t.id);
        if (!row) return pageResult({ ...t, card: null }, 'closed');
        const live = row.state === 'ready' && row.tried === mark && now() < row.until;
        // 벌 전체를 닫는 것은 살아 있는(열어 둔 시간이 지나지 않은) 표의 첫 카드가 이 계정의 고객 번호로 발급됐는데 채널 종류가 다르게 보인 때뿐이다.
        // 닫힌 표로 온 카드나 다른 고객의 카드로는 같은 벌을 쓰는 다른 계정의 결제를 멈추지 않는다
        const type = info.why === 'type' && live && info.customerId === planMark(t.user);
        if (type) {
          shut(set.n);
          issue('', 'CONFIG', '', 0, String(set.n), true);
        }
        if (!live) return pageResult({ ...row, card: null }, 'closed');
        const closed = { ...row, state: type ? 'later' : 'unverified', mark };
        saveTicket(closed);
        return pageResult(closed);
      });
      const card = { box: store.encrypt(key), mark, name: info.name, last4: info.last4, set: set.n, channel: set.channel, at: now() };
      // 밀린 구독의 카드 바꾸기는 새 카드로 밀린 달을 거둔다. 거두기 전에 지금 기간의 결제를 조회해(renew와 같다), 그사이 밖에서 모두 취소됐으면 거두지 않는다
      let peeked = '';
      if (t.for === 'card') {
        const a = read(t.user);
        if (a.late && !a.open && !a.closing && await peek(a.period.pay, t.user) === 'ok') peeked = a.period.pay;
      }
      const action = tx(() => {
        const row = store.get(TICKET, t.id);
        return row ? receive(row, card, peeked) : orphan(t.user, card);
      });
      if (action.charge) await collect(action.charge, true);
      else {
        // 거두지 않은 까닭을 그대로 알린다. 이미 쓴 이용표면 그 표의 앞 결과가 아니라 「닫힘」이다.
        const current = store.get(TICKET, t.id) || { ...t, card: null };
        return pageResult(current.mark === mark ? current : { ...current, card: null }, action.state);
      }
    } else if (t.state === 'waiting' && t.pay) await collect(t.pay);
    return pageResult(store.get(TICKET, t.id) || { ...t, card: null, state: 'closed' });
  }

  // 8-6. 밀려 있으면 환불 없이 바로 끝난다. 딸린 크레딧을 잡은 일이 있으면 끝난 뒤에 된다.
  // 화면이 본 기간의 결제 번호가 지금 기간과 같을 때만 끊는다(다시 든 뒤 앞 요청이 다시 와도 새 구독을 끊지 않는다).
  function quit(a, { pay, back }) {
    if (pay !== a.period.pay) return { code: 'CHANGED' };
    const q = quote(a);
    if (q.held) return { code: 'HELD' };
    // 화면이 본 돌려받을 돈과 지금 셈이 다르면(그사이 결제가 밀려 0원이 된 때도) 다시 보이고 끊지 않는다.
    if (back !== q.back) return { code: 'CHANGED' };
    // 밀려 있어도 딸린 묶음은 닫는다(일이 실패해 돌아온 7일짜리 묶음까지). 밀렸으면 돌려줄 돈만 없다.
    credits.closePay(a.user, { pay: q.pay, id: 'quit-' + q.pay, why: 'quit' });
    const made = a.late ? null : makeRefund(payment(q.pay), q.back, 'quit', q.check ? 'check' : 'made');
    end(a, 'refund', true);
    return { refund: made && !q.check ? q.pay : null };
  }

  // 8-7. 결제마다 남은 것 전부를 한 번. 잡힌 것이나 얼린 것이 있으면 되지 않는다.
  function refundCredits(a, { pay, won }) {
    const p = payment(pay);
    if (!p || p.user !== a.user || !sameMode(p) || p.state !== 'paid' || p.why !== 'credits' || p.refund) return { code: 'NONE' };
    const info = credits.payInfo(a.user, pay);
    if (info.held) return { code: 'HELD' };
    if (info.frozen) return { code: 'FROZEN' };
    const back = Math.min(info.left * C.won, p.amount - p.outside);
    if (!info.left || back <= 0) return { code: 'NONE' };
    if (won !== back) return { code: 'CHANGED' };
    credits.closePay(a.user, { pay, id: 'refund-' + pay, why: 'refund' });
    const check = p.outside > 0;
    makeRefund(p, back, 'credits', check ? 'check' : 'made');
    return { refund: check ? null : pay };
  }

  function buy(a, { ask, pack, won, terms, card }) {
    const sub = hash([mode, a.user, ask.toLowerCase()].join('/')).slice(0, 32), prior = payment('sc-' + sub + '-1');
    // 같은 요청 번호가 다시 오면 새로 거두지 않고 앞 결제의 결과를 돌려준다.
    if (prior) return { code: prior.user === a.user && prior.pack === pack && prior.amount === won && prior.terms === terms ? resultOf(prior) : 'CHANGED' };
    if (a.closing) return { code: 'CLOSED' };
    if (a.open) return { code: 'BUSY' };
    if (a.late) return { code: 'LATE' };
    if (!sellable(a.user)) return { code: 'CLOSED' };
    if (terms !== B.terms || won !== pack * C.won) return { code: 'CHANGED' };
    if (!a.card) return { code: 'CARD' };
    // 화면에서 확인한 카드가 그사이 다른 기기에서 바뀌었으면 거두지 않는다.
    if (card !== cardTag(a.card)) return { code: 'CHANGED' };
    return prepare(a, { why: 'credits', sub, n: 1, plan: '', price: won, terms, due: today(), pack }, a.card);
  }

  function change(user, input, allowGift) {
    const a = read(user), { op, won, terms } = input;
    if (op === 'buy') return buy(a, input);
    if (a.closing) return { code: 'CLOSED' };
    if (op === 'gift') {
      if (!allowGift) return { code: 'CLOSED' };
      credits.expire(user);
      return credits.gift(user, input.pc);
    }
    if (a.open) return { code: 'BUSY' };
    if (a.late && ['up', 'down', 'keep'].includes(op)) return { code: 'LATE' };
    if (op === 'ticket') return ticket(a, input);
    if (op === 'refund') return refundCredits(a, input);
    if (op === 'forget') {
      // 쓰고 있는 유료 구독이 있으면 카드를 바꾸거나 끊은 뒤에 지운다.
      if (active(a)) return { code: 'USED' };
      if (!a.card) return { code: 'NONE' };
      // 화면에서 본 카드가 그사이 다른 기기에서 바뀌었으면 지우지 않는다.
      if (input.card !== cardTag(a.card)) return { code: 'CHANGED' };
      const card = a.card;
      a.card = null;
      enqueue(a, card);
      save(a);
      return {};
    }
    if (!active(a)) return { code: 'NONE' };
    // 화면이 본 기간의 결제 번호가 지금 기간과 다르면(그사이 다음 달이 결제됐거나 다시 든 때) 예약을 받지 않는다.
    if (['up', 'down', 'stop', 'keep'].includes(op) && input.pay !== a.period.pay) return { code: 'CHANGED' };
    // 같은 기간 안에서도 화면이 본 예약과 지금 예약이 다르면 받지 않는다. 늦게 도착한 앞 요청이 그사이 바꾼 예약을 덮지 않는다
    if (['up', 'down', 'stop', 'keep'].includes(op) && input.was !== nextTag(a)) return { code: 'CHANGED' };
    // 결제일 오전 10시가 지나면 그달 결제가 곧 돈다. 예약을 바꾸거나 덮어쓰는 일은 받지 않는다(끊기는 거두지 않는 쪽이라 받고,
    // 결제일이 이미 지났으면 다음 차례를 기다리지 않고 그 자리에서 끝낸다).
    if (['up', 'down', 'keep'].includes(op) && now() >= a.period.until) return { code: 'BUSY' };
    let result = {};
    if (op === 'quit') result = quit(a, input);
    else if (op === 'stop' && (a.late || now() >= a.period.until)) end(a, 'stop');
    else if (op === 'up') {
      if (a.plan !== 'basic') return { code: 'NONE' };
      // 올리기 예약도 그 카드로 거둘 수 있을 때만 받는다(8-1의 관문, 8-11).
      const closed = gate(a, a.card, 'up', '');
      if (closed) return { code: closed };
      if (terms !== B.terms || won !== B.won.ultra) return { code: 'CHANGED' };
      // 누를 때 남은 자리가 없으면 예약하지 않는다. 자리는 결제일의 적기에서 잡는다.
      if (!spare()) return { code: 'FULL' };
      setNext(a, { plan: 'ultra', price: won, terms, at: now() });
    } else if (op === 'down') {
      if (a.plan !== 'ultra') return { code: 'NONE' };
      if (terms !== B.terms || won !== B.won.basic) return { code: 'CHANGED' };
      setNext(a, { plan: 'basic', price: won, terms, at: now() });
    } else if (op === 'stop') setNext(a, { stop: true, at: now() });
    else if (op === 'keep' && a.next) {
      // 되돌리려는 예약이 화면이 본 것과 다르면(그사이 다른 기기에서 바꾼 때) 지우지 않는다.
      if (input.do !== (a.next.stop ? 'stop' : a.next.plan === 'ultra' ? 'up' : 'down')) return { code: 'CHANGED' };
      setNext(a, null);
    }
    else return { code: 'NONE' };
    if (!result.code) save(a);
    return result;
  }

  async function native(user, input) {
    validate(input);
    const allowGift = input.op === 'gift' && giftOpen(user) === true;
    let seen = 'ok';
    if (input.op === 'quit') {
      const a = read(user);
      if (a.state === 'active' && !a.open && a.period.pay === input.pay) seen = await peek(a.period.pay, user);
    }
    if (input.op === 'refund') {
      // 다른 돈 일이 열려 있거나 계정을 지우는 중이면 결제사를 조회하지도, 바깥 취소를 반영하지도 않는다. 아래 바꾸기가 기다리라고 답한다(6-4)
      const a = read(user);
      if (!a.open && !a.closing) seen = await peek(input.pay, user);
    }
    const action = input.op === 'state' ? {} : seen !== 'ok' ? { code: 'CHECKING' } : tx(() => change(user, input, allowGift));
    let { code } = action;
    if (action.charge) code = await collect(action.charge, true);
    if (action.refund) await refund(action.refund);
    return { version: 1, ok: !code, ...(code ? { code } : {}), state: state(user),
      ...(action.link ? { link: action.link, until: action.until } : {}) };
  }

  function available() {
    if (stopping()) throw new Fault(503, 'TEMPORARY_UNAVAILABLE', true);
  }

  async function route(req, res, url) {
    const page = url.pathname.startsWith(PAGE) && url.pathname.slice(PAGE.length);
    if (url.pathname !== APP && !['open', 'look', 'card'].includes(page)) return false;
    res.setHeader?.('Cache-Control', 'no-store');
    try {
      if (page) {
        check(!url.search);
        const origin = req.headers.origin;
        if (!origins.includes(origin)) throw new Fault(403, 'ORIGIN');
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'POST');
        if (req.method === 'OPTIONS') {
          send(res, 204, null);
          return true;
        }
      }
      available();
      if (req.method !== 'POST') throw new Fault(405, 'METHOD_NOT_ALLOWED');
      check(!url.search && String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() === 'application/json');
      addresses.reserve(clientAddress(req));
      let user;
      if (!page) {
        try { user = await identity(req); }
        catch (error) {
          if (isEntryFault(error)) throw new Fault(error.status, error.code, error.retryable);
          throw new Fault(503, 'TEMPORARY_UNAVAILABLE', true);
        }
        if (!valid(user, UUID)) throw new Fault(503, 'TEMPORARY_UNAVAILABLE', true);
        user = user.toLowerCase();
        available();
        accounts.reserve(user);
      }
      const maxBytes = page ? 2048 : 4096;
      let input, out;
      try { input = await body(req, { maxBytes, maxChars: maxBytes }); }
      catch (error) { throw error.status === 413 ? new Fault(413, 'TOO_LONG') : new Fault(400, 'INVALID_INPUT'); }
      available();
      if (!page) out = await native(user, input);
      else {
        check(input?.version === 1 && fields(input, page === 'card' ? ['version', 'ticket', 'key'] : ['version', 'ticket']));
        if (page === 'card') {
          check(valid(input.key, /^[\w-]{8,200}$/));
          out = await register(input.ticket, input.key);
        } else {
          const t = findTicket(input.ticket);
          out = page === 'open' ? open(t) : pageResult(t, lookState(t));
        }
      }
      if (!res.destroyed && !res.writableEnded) send(res, 200, out);
    } catch (error) {
      const safe = error instanceof Fault ? error : error.status === 429 ? new Fault(429, 'RATE_LIMITED', true)
        : new Fault(503, 'TEMPORARY_UNAVAILABLE', true);
      if (!res.headersSent && !res.writableEnded && !res.destroyed) send(res, safe.status,
        page ? { ok: false, code: safe.code } : { error: { code: safe.code, retryable: safe.retryable } });
    }
    return true;
  }

  // E가 지나도록 결제되지 않은 구독을 끝낸다. 답을 기다리는 결제가 있으면 결과가 정해질 때까지 끝내지 않는다.
  function endUnpaid(user) {
    tx(() => {
      const a = read(user);
      if (!active(a) || a.open || now() < a.period.until || now() < edge(a.late?.due || a.period.untilDay)) return;
      end(a, a.next?.stop ? 'stop' : 'unpaid');
      save(a);
    });
  }

  // 이번 차례에 새 달을 거둘 구독인가(아래 renew의 거래와 같은 조건)
  const renewNow = a => active(a) && !a.open && !a.closing && now() >= a.period.until && !a.next?.stop
    && now() < edge(a.late?.due || a.period.untilDay) && !(a.late && (!a.late.nextDay || now() < atHour(a.late.nextDay, B.hour)));

  // 결제일이 된 구독(late면 nextDay 오전 10시가 지난 것)을 next대로 거둔다.
  // 거두기 직전에 지금 기간의 결제를 다시 조회한다. 하루 한 번 조회 뒤 밖에서 모두 취소됐으면 구독이 끝나 새 달을 거두지 않는다.
  // 조회하지 못했거나 기록이 장부와 다르면 이번 차례에는 거두지 않는다(어긋남은 사람이 볼 목록에 오르고, 지금 권리는 그대로다).
  async function renew(user) {
    const first = read(user);
    // 조회에 성공한 결제 번호를 따로 둔다. 결제 시각 바로 앞이라 조회를 건너뛴 차례는 거래 안에서 시각을 넘겨도 거두지 않는다
    const peeked = renewNow(first) ? first.period.pay : '';
    if (peeked && await peek(peeked, user) !== 'ok') return;
    const action = tx(() => {
      const a = read(user);
      if (!active(a) || a.open || a.closing || now() < a.period.until) return null;
      if (a.next?.stop) {
        end(a, 'stop');
        save(a);
        return null;
      }
      // 조회하지 않았거나 조회한 뒤 기간이 바뀌었으면 다음 차례에 다시 본다
      if (!peeked || a.period.pay !== peeked) return null;
      if (now() >= edge(a.late?.due || a.period.untilDay)) return null;
      if (a.late && (!a.late.nextDay || now() < atHour(a.late.nextDay, B.hour))) return null;
      return prepare(a, renewal(a, a.late ? 'late' : 'month'), a.card);
    });
    if (action?.charge) await collect(action.charge, true);
  }

  // 8-12. 계정을 지우면 closing을 적고 돌아간다. 맞춰 보기가 답을 기다리는 결제와 딸린 크레딧의 잡기가 끝난 뒤 마저 끝낸다.
  function closeAccount(user) {
    user = String(user).toLowerCase();
    if (!valid(user, UUID)) throw new TypeError('계정 번호를 확인해 주세요.');
    tx(() => {
      const a = read(user);
      if (a.closing) return;
      a.closing = now() || 1;
      save(a);
    });
    return { ok: true };
  }

  async function finishClosing(user) {
    const first = read(user);
    if (!first.closing || first.open) return;
    // 밀리지 않은 구독은 돌려줄 돈을 정하기 전에 그 결제를 조회한다(지금 끊기와 같다). 조회하지 못하면 다음 차례에 다시 한다.
    // 기록이 장부와 다르면 권리를 그대로 두고 멈춘다. 어긋남은 사람이 볼 목록에 올라 있고, 맞춰진 뒤 다음 차례에 마저 끝낸다.
    const peeked = active(first) && !first.late ? first.period.pay : null;
    if (peeked && await peek(peeked, user) !== 'ok') return;
    // 돈 줄에 올릴 충전(남았거나 얼었거나 아직 넣지 못한 것)도 금액을 정하기 전에 조회해 바깥 취소를 먼저 반영한다.
    // 하나라도 조회하지 못했거나 장부와 다르면 다음 차례에 다시 한다
    for (const p of payments(user)) {
      if (p.state !== 'paid' || p.why !== 'credits') continue;
      const info = credits.payInfo(user, p.id);
      if (p.granted !== false && !info.left && !info.stuck && !info.held) continue;
      if (await peek(p.id, user) !== 'ok') return;
    }
    const action = tx(() => {
      const a = read(user);
      if (!a.closing || a.open) return null;
      // 어느 기간의 크레딧이든 잡은 일이 끝나기를 먼저 기다린다. 앞 기간 크레딧으로 시작한 일이 실패해 지운 뒤에 묶음이 돌아오지 않게 한다
      if (credits.view(user).held) return null;
      let pay = null;
      if (active(a)) {
        // 조회한 뒤 기간이나 밀림이 바뀌었으면 다음 차례에 다시 본다.
        if (!a.late && a.period.pay !== peeked) return null;
        // 밀려 있어도 딸린 크레딧을 잡은 일이 끝나기를 먼저 기다린다.
        const q = quote(a);
        if (q.held) return null;
        // 밀려 있어도 딸린 묶음은 닫는다. 밀렸으면 돌려줄 돈만 셈하지 않는다.
        credits.closePay(user, { pay: q.pay, id: 'quit-' + q.pay, why: 'account' });
        if (!a.late && makeRefund(payment(q.pay), q.back, 'account', q.check ? 'check' : 'made') && !q.check) pay = q.pay;
        end(a, 'account');
      } else if (a.card) {
        const card = a.card;
        a.card = null;
        enqueue(a, card);
      }
      // 남은 충전은 결제마다 얼려 사람이 본다. 자리가 모자라 아직 넣지 못한 충전 크레딧도 더 넣지 않고 사람이 본다.
      // 돈 줄의 금액은 그 결제에서 바깥 취소를 뺀 만큼을 넘지 않는다.
      // 구독에 딸린 크레딧은 구독과 함께 끝나 돈 줄을 세우지 않는다. 이번 기간을 위에서 돌려받기로 셈했으면 쓰지 않은 것으로 이미 셈했으니
      // 넣지 못한 줄을 닫고, 돌려받지 않은 기간(마지막 날, 밀림, 지난 기간)은 넣지 못한 줄을 그대로 두어 사람이 본다.
      const cap = (p, won) => Math.max(0, Math.min(won, p.amount - p.outside));
      for (const p of payments(user)) {
        if (p.state === 'paid' && p.granted === false) {
          p.granted = null;
          savePay(p);
          if (p.why === 'credits') {
            closeCreditsIssue(p);
            issue(user, 'ACCOUNT', p.id, cap(p, (p.grantN || 0) * C.won), '', true);
          } else if (p.refund) closeCreditsIssue(p);
        }
        if (p.state !== 'paid' || p.why !== 'credits') continue;
        // 얼어 있는 남은 수(stuck)도 사람이 볼 돈 줄에 넣는다
        const info = credits.payInfo(user, p.id), rest = info.left + info.stuck;
        if (!rest && !info.held) continue;
        // 일 번호에 풀기 차례를 넣는다. 사람이 풀어 준 뒤 다시 지울 때도 새 일로 얼고, 앞서 닫은 돈 줄 대신 새 줄이 선다
        credits.freeze(user, { pay: p.id, id: 'account-' + p.id + '-' + (p.frees || 0), why: 'account' });
        // 바깥 취소로 이미 얼어 있던 몫도 이제 계정 지우기의 돈 줄이다. 풀기 차례를 올려, 그 전에 본 화면의 풀기나 닫기가 이 정산을 풀거나 닫지 못하게 한다
        p.frees = (p.frees || 0) + 1;
        savePay(p);
        issue(user, 'ACCOUNT', p.id, cap(p, rest * C.won), '', true);
      }
      for (const t of store.all(TICKET)) if (t.user === user && sameMode(t) && t.state === 'ready') saveTicket({ ...t, state: 'closed' });
      a.closing = 0;
      save(a);
      return { pay };
    });
    if (!action) return;
    await refund(action.pay);
    await dropCards(user);
  }

  // 자리가 모자라 넣지 못한 크레딧의 목록 줄을 닫는다(들어갔거나 더 넣지 않기로 했을 때).
  function closeCreditsIssue(p) {
    const row = store.get(ISSUE, hash([mode, planMark(p.user), 'CREDITS', p.id, ''].join('/')).slice(0, 32));
    if (row && !row.done) store.put(ISSUE, row.id, { ...row, done: now(), by: 'auto' });
  }

  // 자리가 모자라 넣지 못한 크레딧을 그때 적어 둔 수로 하루 한 번 다시 넣는다. 들어가거나 권리가 끝나면 목록 줄을 닫는다.
  // 넣지 못한 충전은 묶음이 없어 하루 한 번 맞춰 보기가 보지 않으니, 넣기 전에 포트원에서 바깥 취소를 먼저 본다.
  // 조회하지 못했으면 넣지 않고 다음 차례에 다시 보고, 기록이 장부와 다르면 사람이 보도록 두고 하루 한 번만 다시 본다
  async function regrant(id) {
    const first = payment(id);
    if (first?.state !== 'paid' || first.granted !== false || first.grantDay === today()) return;
    if (first.why === 'credits' && !read(first.user).closing) {
      const seen = await peek(id, first.user);
      if (seen === 'later') return;
      if (seen !== 'ok') {
        tx(() => {
          const p = payment(id);
          if (p?.granted === false) {
            p.grantDay = today();
            savePay(p);
          }
        });
        return;
      }
    }
    tx(() => {
      const p = payment(id);
      if (p?.state !== 'paid' || p.granted !== false || p.grantDay === today()) return;
      const bought = p.why === 'credits', a = read(p.user);
      // 지우는 중인 계정은 손대지 않는다. 계정 지우기를 마칠 때 사람이 볼 목록으로 넘긴다.
      if (a.closing) return;
      // 끊고 돌려받았거나 구독이 끝났으면 더 넣지 않고 기다림을 끝낸다.
      // 구독 결제가 밖에서 일부만 취소됐으면 요금제가 그대로이므로(8-9) 크레딧도 그대로 넣는다.
      if (p.refund || (!bought && !(active(a) && a.period.pay === id))) {
        p.granted = null;
        savePay(p);
        // 돌려받기로 셈했거나 밖에서 모두 취소된 결제만 줄을 닫는다. 돈을 받고 기간이 지나도록 넣지 못한 크레딧은 사람이 보도록 줄을 그대로 둔다
        if (p.refund || p.outside >= p.amount) closeCreditsIssue(p);
        return;
      }
      const n = p.grantN ?? (bought ? p.pack : C.plan[p.plan]);
      const until = bought ? p.paidAt + C.boughtDays * DAY : p.grantUntil;
      // 넣을 묶음의 날짜가 이미 지났으면 넣지 않고 기다림을 끝낸다. 돈을 받고 넣지 못한 크레딧이니 목록 줄은 사람이 보도록 둔다
      if (now() >= until) {
        p.granted = null;
        savePay(p);
        return;
      }
      const result = credits.give(p.user, { id, kind: bought ? 'bought' : 'plan', n, until, pay: id });
      p.grantDay = today();
      if (result.ok) {
        p.granted = true;
        if (bought && p.outside) {
          // 넣기 전에 본 바깥 취소로 넣은 묶음을 얼린다. 그 줄이 먼저 닫혔어도 사람이 풀거나 닫도록 다시 세운다
          credits.freeze(p.user, { pay: id, id: 'out-' + hash(id + '/' + p.outside).slice(0, 32), why: 'outside' });
          issue(p.user, 'OUTSIDE', id, p.outside, String(p.outside), true);
        }
        closeCreditsIssue(p);
      }
      savePay(p);
    });
  }

  async function dropCards(user) {
    if (dropping.has(user) || stopping()) return;
    dropping.add(user);
    try {
      for (const item of read(user).drop) {
        // 지우지 못한 카드는 한 시간 뒤에 다시 해 보고, 다섯 번 안 되면 사람이 보게 올린 뒤로는 하루 한 번 다시 해 본다.
        // 사람이 포트원에서 지웠으면 다음 차례에 지운 것으로 닫히고, 그래도 지워지지 않으면 목록 줄이 다시 선다
        if (stopping() || (item.next || 0) > now()) continue;
        const a = read(user);
        if (a.card?.mark === item.mark || (a.open && payment(a.open.pay)?.previous?.mark === item.mark)) continue;
        const set = setOf(item.set, item.channel);
        if (!set) {
          tx(() => issue(user, 'CHANNEL', '', 0, item.mark));
          continue;
        }
        const key = verifiedKey(item);
        if (!key) {
          tx(() => issue(user, 'CARD_MISMATCH', '', 0, item.mark));
          continue;
        }
        const result = await client(set).drop(key);
        tx(() => {
          const row = read(user), card = row.drop.find(c => c.mark === item.mark);
          if (!card) return;
          if (result.kind === 'done') {
            row.drop = row.drop.filter(c => c !== card);
            row.gone = [...(row.gone || []), card.mark].slice(-100);
            closeIssues(user, ['DROP'], '', card.mark, 'auto');
          } else {
            card.next = now() + (++card.tries >= 5 ? DAY : HOUR);
            if (card.tries >= 5) issue(user, 'DROP', '', 0, card.mark);
          }
          save(row);
        });
      }
    } finally {
      dropping.delete(user);
    }
  }

  // 하루 한 번 보는 결제: 지금 기간의 구독 결제와, 날짜가 남거나 잡힌(또는 얼린) 묶음이 있는 충전 결제.
  // 다 써서 남은 수가 0이어도 날짜가 남은 묶음이면 본다(그날 밖에서 취소돼도 목록에 서도록).
  function watched(p) {
    if (p.state !== 'paid') return false;
    if (p.why === 'credits') {
      const info = credits.payInfo(p.user, p.id);
      return info.live > 0 || info.held > 0;
    }
    const a = read(p.user);
    return active(a) && a.period.pay === p.id;
  }

  async function reconcile(p) {
    if (p.state !== 'paid' || (p.seenAt && kstDay(p.seenAt) === today()) || !watched(p)) return;
    const set = setOf(p.set, p.channel);
    if (!set) {
      tx(() => issue(p.user, 'CHANNEL', p.id, p.amount));
      return;
    }
    const receipt = await client(set).payment(p.id);
    // 결제된 줄이 포트원에서 다르게 보이거나(실패, 대기 포함) 없으면 권리는 두고 사람이 본다. 조회가 끊긴 날은 다음 차례에 다시 본다.
    tx(() => compare(payment(p.id), receipt));
  }

  // 사람의 다섯 동작 가운데 결제에 닿는 넷(8-12, 8-1의 5번). 메모는 암호화해 결제 줄에 남긴다.
  function note(p, act, by, text, extra = {}) {
    p.admin = [...(p.admin || []), { act, by: hash(String(by)), note: store.encrypt(String(text)), at: now(), ...extra }].slice(-20);
  }

  // 풀기와 닫기는 차례(round)마다 한 번이다. 차례마다 무엇을 했는지와 결과를 남긴다(최근 20개)
  const pastRound = (p, act, round, seen, less = 0) => (p.rounds || []).find(r => r.act === act && r.round === round && r.seen === seen && r.less === less);
  function keepRound(p, entry) {
    p.rounds = [...(p.rounds || []), entry].slice(-20);
  }

  // 사람이 본 바깥 취소 합(seen)과 풀기 차례(round, 이 결제를 푼 횟수)가 지금 장부와 같을 때만 푼다. 그사이 취소가 늘었으면 다시 보게 한다.
  // 풀기 차례는 풀기나 닫기를 마칠 때와 계정 지우기가 남은 몫을 돈 줄로 넘길 때 오른다. 차례가 곧 사람이 본 얼림의 판이다.
  // 답을 잃고 같은 요청이 다시 오면 그사이 차례가 넘어갔어도 새로 풀거나 빼지 않고 그 차례의 결과를 그대로 돌려준다
  function unfreezePay(pay, less, seen, round, by, text) {
    if (![less, seen, round].every(amount)) throw new RangeError('뺄 크레딧 수와 본 취소 금액, 풀기 차례를 확인해 주세요.');
    return tx(() => {
      const p = payment(pay);
      if (!p || !sameMode(p) || p.why !== 'credits' || p.state !== 'paid') return { ok: false, code: 'NONE' };
      const last = pastRound(p, 'unfreeze', round, seen, less);
      if (last) return { ok: true, n: last.n, less, again: true };
      if (p.outside !== seen || (p.frees || 0) !== round) return { ok: false, code: 'CHANGED' };
      if (!credits.payInfo(p.user, pay).frozen) return { ok: false, code: 'NOT_FROZEN' };
      // 다시 얼린 묶음을 또 풀 때도 새 일 번호가 되도록 풀기 차례를 섞는다. 메모는 최근 20개만 남아 횟수로 쓰지 않는다
      const id = 'free-' + hash(['free', pay, seen, round].join('/')).slice(0, 32);
      const result = credits.unfreeze(p.user, { pay, id, why: 'admin', less });
      if (!result.ok) return result;
      p.frees = round + 1;
      keepRound(p, { act: 'unfreeze', round, seen, less, n: result.n });
      note(p, 'unfreeze', by, text, { less, seen });
      closeOutside(pay, by);
      savePay(p);
      return { ok: true, n: result.n, less: result.less };
    });
  }

  // 얼린 묶음만 닫는다. 얼지 않은 충전 결제 번호가 잘못 오면 아무것도 닫지 않는다.
  // 풀기처럼 사람이 본 바깥 취소 합(seen)과 풀기 차례(round)가 지금 장부와 같을 때만 닫는다. 그사이 풀렸다가 다시 얼었으면(새 취소, 계정 지우기) 다시 보게 한다.
  // 닫기도 차례를 올려, 옛 화면의 요청이 그 뒤에 다시 언 몫을 닫지 못하게 한다. 같은 요청이 다시 오면 그 차례의 결과를 돌려준다
  function closeFrozen(pay, seen, round, by, text) {
    if (![seen, round].every(amount)) throw new RangeError('본 취소 금액과 풀기 차례를 확인해 주세요.');
    return tx(() => {
      const p = payment(pay);
      if (!p || !sameMode(p) || p.why !== 'credits' || p.state !== 'paid') return { ok: false, code: 'NONE' };
      const last = pastRound(p, 'close', round, seen);
      if (last) return { ok: true, n: last.n, again: true };
      if (p.outside !== seen || (p.frees || 0) !== round) return { ok: false, code: 'CHANGED' };
      if (!credits.payInfo(p.user, pay).frozen) return { ok: false, code: 'NOT_FROZEN' };
      const id = 'admin-close-' + hash(['close', pay, seen, round].join('/')).slice(0, 32);
      const result = credits.closePay(p.user, { pay, id, why: 'admin' });
      if (!result.ok) return result;
      p.frees = round + 1;
      keepRound(p, { act: 'close', round, seen, less: 0, n: result.n });
      note(p, 'close', by, text, { seen });
      closeOutside(pay, by);
      savePay(p);
      return { ok: true, n: result.n };
    });
  }

  // 사람이 포트원에서 직접 돌려준 뒤 누른다. 그때 본 남의 취소 합을 outside에 적어 같은 취소로 다시 얼리지 않는다.
  async function refundDone(pay, by, text) {
    const p = payment(pay);
    if (!p || !sameMode(p) || !['check', 'stuck'].includes(p.refund?.state)) return { ok: false, code: 'NONE' };
    const set = setOf(p.set, p.channel);
    if (!set) {
      // 설정 벌을 찾지 못한 결제는 사람이 볼 목록에 올린다(8-11). 끝난 구독의 환불은 매일 대조에서 빠져 여기서만 드러난다
      tx(() => issue(p.user, 'CHANNEL', pay, p.amount));
      return { ok: false, code: 'CHANNEL' };
    }
    const receipt = await client(set).payment(pay);
    return tx(() => {
      const row = payment(pay), r = row.refund;
      if (!['check', 'stuck'].includes(r?.state)) return { ok: false, code: 'NONE' };
      // 사람이 포트원에서 돌려준 취소는 바깥 취소가 아니라 이 환불이라, 늘어난 취소를 반영하지 않고(take 없이) 대 본다.
      // 기록이 장부와 다르거나 바깥 취소 합이 줄었으면 끝내지 않는다(어긋남은 compare가 사람이 볼 목록에 올렸다)
      const seen = compare(row, receipt, false);
      if (seen !== 'ok') return { ok: false, code: seen === 'later' ? 'UNAVAILABLE' : 'CHANGED' };
      const back = receipt.cancelled.filter(c => c.status === 'SUCCEEDED').reduce((n, c) => n + c.won, 0);
      // 환불을 적을 때 이미 있던 바깥 취소에 이번 환불 금액만큼 실제로 더 돌아간 것이 보여야 끝낸다.
      if (back < (r.base || 0) + r.amount) return { ok: false, code: 'NOT_REFUNDED' };
      r.state = 'done';
      row.outside = others(row, receipt);
      note(row, 'refunded', by, text, { outside: row.outside });
      savePay(row);
      closeIssues(row.user, ['CHECK', 'REFUND'], pay, r.id, by);
      return { ok: true };
    });
  }

  // 8-1의 5번 끝. 보냈지만 포트원에 기록이 없는 결제는 관문이 다시 열릴 일이 없는 계정(지우는 중, E가 지남, 구독이 끝남)에서 기계로는 끝나지 않는다.
  // 사람이 포트원에서 기록이 없음을 확인하고 누르면, 지금 다시 조회해 기록이 없을 때만 거둘 수 없음으로 닫는다(돈은 나가지 않았다).
  // 보내는 중이거나 마지막으로 보낸 지 10분이 안 됐으면 닫지 않는다. 그사이 보낸 요청이 기록으로 나타날 수 있다.
  async function closeMissing(pay, by, text) {
    const p = payment(pay);
    if (!p || !sameMode(p) || p.state !== 'asked') return { ok: false, code: 'NONE' };
    // 한 번도 보내지 않은 결제는 닫지 않는다. 보내지 않은 결제는 다음 차례의 관문이 닫는다
    if (running.has(pay) || !p.sentAt || now() - p.sentAt < B.resendMs) return { ok: false, code: 'BUSY' };
    const set = setOf(p.set, p.channel);
    if (!set) {
      tx(() => issue(p.user, 'CHANNEL', pay, p.amount));
      return { ok: false, code: 'CHANNEL' };
    }
    running.add(pay);
    try {
      const receipt = await client(set).payment(pay);
      if (receipt?.kind !== 'none') return { ok: false, code: !receipt || receipt.kind === 'unknown' ? 'UNAVAILABLE' : 'FOUND' };
      // 메모, 목록 줄 닫기, 거둘 수 없음 반영을 한 거래에서 한다. 중간에 끊기면 아무것도 적히지 않는다
      const code = tx(() => {
        const row = payment(pay);
        if (row.state !== 'asked' || row.sentAt !== p.sentAt) return 'CHANGED';
        note(row, 'missing', by, text);
        savePay(row);
        closeIssues(row.user, ['UNKNOWN', 'MISMATCH'], pay, '', by);
        applyNow(pay, 'closed');
        return '';
      });
      if (code) return { ok: false, code };
      return { ok: true };
    } finally {
      running.delete(pay);
    }
  }

  async function each(kind, work, step) {
    const rows = store.all(kind).filter(sameMode);
    // 한 계정의 조회가 늦어져도 다른 계정의 결제일은 지킨다.
    let next = 0;
    async function worker() {
      while (next < rows.length && !stopping()) {
        const row = rows[next++];
        // 실패한 줄은 어느 차례였는지와 그 줄을 가리는 짧은 표식, 오류 종류만 적는다(계정과 결제 번호는 적지 않는다)
        try { await work(row); } catch (error) {
          report('solio-billing-row', { step, row: hash(String(row?.id ?? row?.user ?? '')).slice(0, 12), error: errorKind(error) });
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(8, rows.length) }, worker));
  }

  let ticking = false;
  async function tick() {
    if (ticking || stopping()) return;
    ticking = true;
    try {
      try {
        await each(PAY, p => p.state === 'asked' && collect(p.id), 'collect');
        await each(PAY, p => ['made', 'asked'].includes(p.refund?.state) && refund(p.id), 'refund');
        await each(PLAN, a => active(a) && endUnpaid(a.user), 'end');
        await each(PLAN, a => a.state === 'active' && renew(a.user), 'renew');
        await each(PLAN, a => a.state === 'late' && renew(a.user), 'late');
        await each(PLAN, a => a.closing && finishClosing(a.user), 'closing');
        await each(PAY, p => p.state === 'paid' && p.granted === false && regrant(p.id), 'regrant');
        await each(PLAN, a => a.drop.length && dropCards(a.user), 'drop');
        await each(PAY, reconcile, 'reconcile');
      } catch {
        report('solio-billing-tick');
      }
      // 결제 목록을 읽지 못한 차례에도 기한이 지난 심사와 장면은 끝낸다(8-10). 멈추는 중이면 하지 않는다
      if (!stopping()) {
        try { await sweep(); } catch { report('solio-billing-sweep'); }
      }
    } finally {
      ticking = false;
    }
  }

  return { route, planOf, tick, issues, settleIssue, unfreezePay, closeFrozen, refundDone, closeMissing, closeAccount,
    discountLeft, useDiscount, undoDiscount, enabled, mode, sellable };
}
