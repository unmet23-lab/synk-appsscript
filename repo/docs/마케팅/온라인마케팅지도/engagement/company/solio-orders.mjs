import { createHash } from 'node:crypto';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault } from './entry-destinations.mjs';
import { SOLIO_ORDERS as O, SOLIO_BILLING, SOLIO_CREDITS } from './solio-plans.mjs';
import { kstDay, atHour, addDays } from './solio-plan-math.mjs';

export const SOLIO_ORDERS_PATH = '/api/native/solio/orders';
const KIND = 'solioOrders', DAY = 86400000, WON = SOLIO_CREDITS.won;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const ID = /^[a-f0-9]{32}$/, RID = /^[A-Za-z0-9_-]{8,64}$/;
const FIELDS = ['name', 'line', 'field', 'goods', 'guests', 'where', 'mood', 'avoid'];
const OWNER = { withdraw: [], refuse: [], confirm: [], reclaim: [], take: ['n', 'due'], trouble: ['why'] };
const STAFF = { quote: ['n', 'days', 'gets', 'fixes', 'say'], decline: ['say'], made: ['link', 'say'], settle: [],
  cancel: ['back'], note: [], refund: ['pay', 'won'], force: [] };
const HOLDING = ['held', 'made', 'trouble', 'check'];
const FROM = {
  withdraw: ['asked', 'quoted'], quote: ['asked', 'quoted'], decline: ['asked', 'quoted'], refuse: ['quoted'], take: ['quoted'],
  made: ['held', 'made', 'trouble'], confirm: ['made', 'trouble'], trouble: ['made'], reclaim: ['held'],
  settle: ['trouble', 'check'], cancel: HOLDING, force: HOLDING,
};
const hash = value => createHash('sha256').update(value).digest('hex');
const digest = user => 'h:' + hash(user).slice(0, 32);
const matches = (value, re) => typeof value === 'string' && re.test(value);
const exact = (obj, keys) => !!obj && typeof obj === 'object' && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
const number = (n, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= min && n <= max;
const text = (s, limit = O.text) => typeof s === 'string' && s.length <= limit;
// 사장님 앱에 보이는 글과 주소. 앱이 받는 규칙과 같게 줄바꿈, 제어 글자, 폭 없는 글자와 방향 글자를 받지 않는다.
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const line = (s, limit = O.text) => text(s, limit) && !HIDDEN.test(s);
const bad = code => ({ ok: false, code });
const temporary = 'TEMPORARY_UNAVAILABLE';

function safeUrl(link) {
  if (!line(link, 2048) || !/^https:\/\/[^/?#\s@\\]+(?:[/?#]\S*)?$/.test(link)) return false;
  // 주소에서 읽은 호스트 전체를 포트까지 대조해 하위 도메인과 다른 포트도 막는다. 사장님 앱이 여는 규칙과 같다.
  try { return O.hosts.includes(new URL(link).host); } catch { return false; }
}

function valid(input, staff) {
  const op = input?.op;
  if (typeof op !== 'string') return false;
  if (staff && op === 'list') return exact(input, ['op']) || (exact(input, ['op', 'user']) && matches(input.user, UUID));
  if (staff && op === 'get') return (exact(input, ['op', 'id']) && matches(input.id, ID))
    || (exact(input, ['op', 'notice']) && matches(input.notice, UUID));
  if (!staff && op === 'status') return exact(input, ['op']);
  if (!matches(input.rid, RID)) return false;
  if (!staff && op === 'ask') {
    const { kind, brief } = input;
    return exact(input, ['op', 'kind', 'brief', 'rid']) && typeof kind === 'string' && Object.hasOwn(O.kinds, kind)
      && exact(brief, FIELDS) && FIELDS.every(k => line(brief[k]))
      && !!brief.name.trim() && Buffer.byteLength(JSON.stringify(brief)) <= O.brief;
  }
  const ops = staff ? STAFF : OWNER;
  if (!Object.hasOwn(ops, op) || !matches(input.id, ID) || !number(input.rev, 0)) return false;
  const keys = ['op', 'id', 'rev', 'rid', ...ops[op]];
  if (staff && Object.hasOwn(input, 'memo')) {
    if (!text(input.memo, O.memo)) return false;
    keys.push('memo');
  }
  if (!exact(input, keys)) return false;
  switch (op) {
    case 'take': return number(input.n, 1, O.max) && matches(input.due, /^\d{4}-\d\d-\d\d$/)
      && Number.isFinite(Date.parse(input.due)) && addDays(input.due, 0) === input.due;
    case 'trouble': return ['diff', 'open', 'fix'].includes(input.why);
    case 'quote': return number(input.n, O.min, O.max) && number(input.days, 1, O.daysMax) && number(input.fixes, 0, O.fixesMax)
      && line(input.gets) && !!input.gets.trim() && line(input.say);
    case 'made': return safeUrl(input.link) && line(input.say);
    case 'decline': return line(input.say);
    case 'cancel': return number(input.back, 1, O.max);
    case 'note':
    case 'force': return !!input.memo?.trim();
    case 'refund': return matches(input.pay, /^[\w.:-]{1,80}$/) && number(input.won, 1);
    default: return true;
  }
}

function staleAt(row) {
  if (row.state === 'held') return row.hold.due + O.staleDays * DAY;
  if (row.state === 'trouble') return row.trouble.at + O.staleDays * DAY;
  if (row.state === 'check') return row.check.at + O.staleDays * DAY;
  return null;
}

function deadline(row) {
  if (row.state === 'made') return row.made.auto;
  if (row.state === 'quoted') return row.quote.until;
  if (row.state === 'asked') return row.asked.at + O.noQuoteDays * DAY;
  return staleAt(row);
}

function canDo(row, op) {
  if (op === 'note') return true;
  if (op === 'refund') return !!row.end?.used && ['done', 'stopped'].includes(row.state);
  return FROM[op].includes(row.state);
}

// 지갑을 건드린 뒤에는 예외로 거래를 깨야 할인과 지갑이 함께 돌아간다.
class WalletFault extends Error {
  constructor(code, short) { super(code); this.code = code; this.short = short; }
}

// 대표 알림에는 고정 문구만 담아 고객 · 주문 식별자를 노출하지 않는다.
const ALERT_ABORT = Symbol('alert-abort');
const ALERT_META = Object.freeze({
  ask: Object.freeze({ action: 'solio-ask', text: '솔리오 맡기기 새 의뢰가 들어왔습니다. 관리자 화면을 열어 확인해 주세요.' }),
  trouble: Object.freeze({ action: 'solio-trouble', text: '솔리오 맡기기 문제 신고가 들어왔습니다. 관리자 화면을 열어 확인해 주세요.' }),
});

export function createSolioOrders({ store, credits, billing, identity, body, send, ownerAlerts = null,
  now = () => Date.now(), stopping = () => false, clientAddress = createClientAddress(), log = () => {} }) {
  const tx = fn => store.db?.isTransaction ? fn() : store.transaction(fn);
  const attempts = createAttemptLimiter({ limit: 120, windowMs: 60000, maxEntries: 2000, now });
  const open = user => !!credits.mode && billing.sellable(user) && (credits.mode !== 'LIVE' || O.live);
  const mine = user => store.all(KIND).filter(row => row.user === user && row.mode === credits.mode);
  const left = (rows, today) => Math.max(0, O.perDay - rows.filter(r => kstDay(r.asked.at) === today).length);
  const briefOf = row => row.brief ? store.decrypt(row.brief) : null;
  const save = row => { row.rev++; store.put(KIND, row.id, row); };

  function report(stage, id, error) {
    const reason = error instanceof WalletFault ? error.code : error instanceof TypeError ? 'TypeError'
      : error instanceof RangeError ? 'RangeError' : 'Error';
    try { log({ stage, id: id?.slice(0, 8) || '', reason }); } catch {}
  }

  function offer(row, at) {
    const { n, days } = row.quote;
    const d = Math.min(Math.floor(n * SOLIO_BILLING.discount.rate / 100), Math.floor(billing.discountLeft(row.user) / WON));
    return { n: n - d, d, due: addDays(kstDay(at), days) };
  }

  function view(row, at) {
    const { id, kind, state, rev, quote: q, hold: h, made: m, trouble: t, end: e } = row;
    return { id, kind, state, rev, brief: briefOf(row), asked: kstDay(row.asked.at),
      quote: q && { n: q.n, days: q.days, gets: q.gets, fixes: q.fixes, say: q.say, until: kstDay(q.until - 1), round: q.round },
      offer: state === 'quoted' ? offer(row, at) : null,
      hold: h && { n: h.n, d: h.d, due: kstDay(h.due - 1), reclaim: kstDay(h.due + O.reclaimDays * DAY) },
      made: m && { link: m.link, say: m.say, at: kstDay(m.at), auto: kstDay(m.auto), round: m.round },
      trouble: t && { why: t.why, at: kstDay(t.at) }, fixesLeft: q ? q.fixes - row.fixUsed : 0,
      end: e && { how: e.how, used: e.used, back: e.back, gone: e.gone, frozen: e.frozen, say: e.say, at: kstDay(e.at) } };
  }

  function status(user, at = now()) {
    user = user.toLowerCase();
    const today = kstDay(at), rows = mine(user), masked = digest(user);
    const bought = credits.view(user).lots.reduce((n, lot) => n + (lot.kind === 'bought' ? lot.left : 0), 0);
    // 끝난 일은 최근 것부터 recentMax개만 싣는다(앱은 열 개까지 보인다). 오래 쌓여도 응답이 앱의 크기 한도를 넘지 않는다.
    // 계정을 지운 뒤에는 넘긴 결과물도 싣지 않는다.
    const recent = rows.filter(r => !r.account && (!r.end || r.end.at + O.recentDays * DAY > at))
      .sort((a, b) => Number(!!a.end) - Number(!!b.end) || (b.end?.at ?? b.asked.at) - (a.end?.at ?? a.asked.at));
    const orders = recent.slice(0, recent.filter(r => !r.end).length + O.recentMax).map(r => view(r, at));
    // ever: 맡긴 적이 있나. 끝난 지 오래된 일은 목록에 없고, 정리한 줄은 계정 대신 그 해시를 들고 있어 함께 본다.
    const ever = rows.length > 0 || store.all(KIND).some(r => r.user === masked && r.mode === credits.mode);
    return { open: open(user), today, bought, asksLeft: left(rows, today), ever,
      kinds: Object.entries(O.kinds).map(([kind, values]) => ({ kind, ...values })), orders };
  }

  // 정산한 잡기는 지갑에서 사라진다. 쓴 일이 끝난 뒤에는 정산 기록과 지급 기록으로 결제 번호를 확인한다.
  function settledLots(row) {
    const owner = row.purged == null ? hash(row.user).slice(0, 32) : row.user.slice(2);
    const entry = (id, act) => store.get('solioCreditLog', owner + ':' + id + ':' + act);
    const settled = entry(row.hold.id, 'settle');
    if (!settled || settled.n !== row.end.used) return null;
    let from;
    function payOf(lot) {
      // 기한 뒤 새 묶음으로 돌아왔으면 만료 기록을 따라 처음 충전까지 거슬러 간다.
      if (lot.includes('~') && !from) {
        from = new Map();
        for (const log of store.all('solioCreditLog')) {
          if (log.act !== 'expire' || log.user !== settled.user) continue;
          for (const p of log.parts) if (p.to) from.set(p.to, p.lot);
        }
      }
      const seen = new Set();
      while (from?.has(lot) && !seen.has(lot)) { seen.add(lot); lot = from.get(lot); }
      return entry(lot, 'give')?.parts[0]?.pay ?? null;
    }
    return settled.parts.map(({ lot, n }) => ({ pay: payOf(lot), n, frozen: false, closed: false }));
  }

  function adminView(row, at) {
    const { id, mode, user, kind, state, rev, quote: q, hold: h, made: m, trouble, fixUsed, check, end: e } = row;
    const holding = HOLDING.includes(state), stale = staleAt(row), flags = [];
    const lots = holding ? heldParts(row)?.map(({ pay, n, frozen, closed }) => ({ pay, n, frozen, closed })) ?? null
      : e?.used ? settledLots(row) : null;
    if (state === 'held' && at >= h.due) flags.push('late');
    if (stale !== null && at >= stale - O.soonDays * DAY) flags.push('soon');
    if (state === 'check') flags.push('check');
    if (lots?.some(p => p.closed)) flags.push('closed');
    if (row.account) flags.push('gone');
    if (mode !== credits.mode) flags.push('mode');
    if (holding && !lots) flags.push('broken');
    return { id, mode, user, kind, state, rev, brief: briefOf(row), asked: row.asked.at,
      quote: q && { n: q.n, days: q.days, gets: q.gets, fixes: q.fixes, say: q.say, at: q.at, until: q.until, round: q.round },
      hold: h && { n: h.n, list: h.list, d: h.d, won: h.won, due: h.due, dueDay: kstDay(h.due - 1), at: h.at },
      made: m && { link: m.link, say: m.say, at: m.at, auto: m.auto, round: m.round },
      trouble, fixUsed, check,
      end: e && { how: e.how, used: e.used, back: e.back, gone: e.gone, frozen: e.frozen, fee: e.fee, say: e.say, at: e.at },
      refunds: row.refunds.map(({ pay, won, at }) => ({ pay, won, at })), lots, flags, stale,
      notes: row.admin.slice().reverse().map(({ act, at, note }) => ({ act, at, text: store.decrypt(note) })) };
  }

  function list(user, at) {
    const all = store.all(KIND), refunds = new Map();
    for (const row of all) for (const { pay, won } of row.refunds) refunds.set(pay, (refunds.get(pay) || 0) + won);
    const masked = user && digest(user);
    const rows = user ? all.filter(r => r.user === user || r.user === masked) : all;
    const rank = row => {
      const i = ['broken', 'late', 'soon', 'check'].findIndex(f => row.flags.includes(f));
      return i >= 0 ? i : row.state === 'trouble' ? 4 : 5;
    };
    const active = rows.filter(r => !r.end).map(r => adminView(r, at)).sort((a, b) => rank(a) - rank(b) || a.asked - b.asked);
    const past = rows.filter(r => r.end).sort((a, b) => b.end.at - a.end.at).slice(0, user ? rows.length : O.batch);
    return { ok: true, mode: credits.mode, rows: active.concat(past.map(r => adminView(r, at))), refunds: Object.fromEntries(refunds) };
  }

  function take(row, input, at) {
    if (!open(row.user)) return 'CLOSED';
    const { n, d, due } = offer(row, at);
    if (input.n !== n || input.due !== due) return 'CHANGED';
    const id = 'o:' + row.id, won = d * WON;
    const held = credits.hold(row.user, { id, what: 'order', n, until: null, only: 'bought' });
    if (held?.ok !== true || held.again !== false) {
      if (held?.ok === false && number(held.short, 1, n)) throw new WalletFault('SHORT', held.short);
      if (held?.ok === false && held.code === 'BUSY') throw new WalletFault('BUSY');
      throw new WalletFault(held?.code === 'TAKEN' ? 'TAKEN' : 'HOLD');
    }
    const mark = won ? billing.useDiscount(row.user, won) : null;
    if (won && !mark) throw new WalletFault('DISCOUNT');
    row.hold = { id, n, list: row.quote.n, d, won, mark, at, due: atHour(due, 24) };
    row.state = 'held';
  }

  // 잡기가 없거나 묶음 합이 잡은 수와 다르면 어긋난 잡기다. 정산은 막고, 사람이 「어긋난 줄 닫기」로만 닫는다.
  function heldParts(row) {
    const parts = credits.holdLots(row.user, row.hold.id);
    return parts && parts.reduce((n, p) => n + p.n, 0) === row.hold.n ? parts : null;
  }

  function partsOf(row) {
    const parts = heldParts(row);
    if (!parts) throw new WalletFault('LOTS');
    return parts;
  }

  function finish(row, how, at, used = 0, by = null, say = '') {
    const h = row.hold;
    let back = 0, gone = 0, frozen = 0, undo = null;
    if (h && how !== 'force') {
      const parts = partsOf(row);
      const closed = parts.some(p => p.closed);
      // 지갑은 잡은 순서대로 쓰므로 앞 결제가 닫힌 때 뒤 결제만 골라 쓸 수 없다.
      if (used && (closed || parts.some(p => p.frozen))) {
        if (how !== 'owner' && how !== 'auto') return closed ? 'PAY_CLOSED' : 'PAY_CHECK';
        if (row.state === 'check') row.check.seenAt = at;
        else {
          row.state = 'check';
          row.check = { at, how, seenAt: at };
        }
        return;
      }
      const result = credits.settle(row.user, { id: h.id, used, why: 'order-' + how });
      if (result?.ok !== true || result.again !== false || result.used !== used || !number(result.back, 0, h.n - used)) {
        throw new WalletFault('SETTLE');
      }
      back = result.back;
      gone = h.n - used - back;
      if (gone !== parts.reduce((n, p) => n + (p.closed ? p.n : 0), 0)) throw new WalletFault('RETURN');
      frozen = parts.reduce((n, p) => n + (p.frozen && !p.closed ? p.n : 0), 0);
    }
    if (!used && h?.won) {
      if (row.mode === credits.mode) billing.undoDiscount(row.user, h.won, h.mark);
      else undo = { won: h.won, mark: h.mark };
    }
    row.state = ['owner', 'auto', 'staff'].includes(how) ? 'done' : 'stopped';
    row.end = { at, how, used, back, gone, frozen, fee: Math.floor(used * WON * O.fee / 100), say, undo, by };
  }

  function expire(row, at) {
    const due = deadline(row);
    if (due === null || due > at) return false;
    delete row.alert;
    if (row.state === 'made') finish(row, 'auto', at, row.hold.n);
    else if (row.state === 'quoted') finish(row, 'quote-old', at);
    else if (row.state === 'asked') finish(row, 'no-quote', at);
    else finish(row, 'late-auto', at);
    return true;
  }

  function apply(row, input, at, by) {
    const { op, n, days, gets, fixes, say, link, why, back, pay, won } = input;
    switch (op) {
      case 'withdraw':
      case 'refuse':
      case 'decline': return finish(row, op, at, 0, by, say);
      case 'quote':
        row.quote = { n, days, gets, fixes, say, at, until: at + O.quoteDays * DAY, round: (row.quote?.round ?? 0) + 1, by };
        row.state = 'quoted';
        break;
      case 'take': return take(row, input, at);
      case 'made':
        row.made = { at, link, say, round: (row.made?.round ?? 0) + 1, auto: at + O.autoDays * DAY, by };
        row.trouble = null;
        row.state = 'made';
        break;
      case 'trouble':
        if (why === 'fix') {
          if (row.fixUsed >= row.quote.fixes) return 'FIX_LIMIT';
          row.fixUsed++;
        }
        row.trouble = { at, why, round: row.made.round };
        row.state = 'trouble';
        break;
      case 'confirm': return finish(row, 'owner', at, row.hold.n);
      case 'settle': return finish(row, 'staff', at, row.hold.n, by);
      case 'cancel':
        if (back > row.hold.n) return 'INVALID_INPUT';
        if (back !== row.hold.n && row.state !== 'trouble') return 'FULL_ONLY';
        return finish(row, 'cancel', at, row.hold.n - back, by);
      case 'reclaim':
        if (at < row.hold.due + O.reclaimDays * DAY) return 'TOO_EARLY';
        return finish(row, 'late', at);
      case 'force':
        if (heldParts(row) !== null) return 'NOT_BROKEN';
        return finish(row, 'force', at, 0, by);
      case 'refund': {
        // 돌려준 원은 그 결제로 쓴 몫과 주문 전체에서 쓴 몫을 함께 넘지 않는다.
        const usedBy = (settledLots(row) || []).filter(p => p.pay === pay).reduce((n, p) => n + p.n, 0);
        if (!usedBy) return 'INVALID_INPUT';
        const given = row.refunds.reduce((n, r) => n + r.won, 0);
        const givenBy = row.refunds.filter(r => r.pay === pay).reduce((n, r) => n + r.won, 0);
        if (won > usedBy * WON - givenBy || won > row.end.used * WON - given) return 'REFUND_OVER';
        row.refunds.push({ pay, won, at, by });
        // 돌려준 몫에는 수수료가 없다. 끝난 때 적은 수수료를 돌려준 뒤의 몫으로 다시 적는다.
        row.end.fee = Math.floor((row.end.used * WON - given - won) * O.fee / 100);
        break;
      }
      case 'note': break;
    }
  }

  function change(input, who, actor, at) {
    const { op, rid } = input, staff = who === 'staff', by = staff ? hash(String(actor)) : null;
    const id = op === 'ask' ? hash(actor + '/' + rid).slice(0, 32) : input.id;
    let row = store.get(KIND, id);
    if (row && !staff && row.user !== actor) return bad('NOT_FOUND');
    if (!row) {
      if (op !== 'ask') return bad('NOT_FOUND');
      if (!open(actor)) return bad('CLOSED');
      const rows = mine(actor);
      if (rows.some(r => r.kind === input.kind && !r.end)) return bad('LIMIT_OPEN');
      if (!left(rows, kstDay(at))) return bad('LIMIT_DAY');
      row = { v: 1, id, user: actor, mode: credits.mode, kind: input.kind, state: 'asked', rev: 0,
        brief: store.encrypt(input.brief), asked: { at }, quote: null, hold: null, made: null, trouble: null,
        fixUsed: 0, check: null, end: null, acts: [], admin: [], refunds: [], account: null, purged: null };
    } else {
      // 같은 요청 번호로 다시 온 요청도 지금 다룰 수 있는 줄일 때만 앞 결과로 답한다.
      if (!staff && row.account) return bad('NOT_FOUND');
      const here = row.mode === credits.mode;
      if (!here && !['note', 'refund', 'force'].includes(op) && !(op === 'cancel' && input.back === row.hold?.n)) return bad('MODE');
      const previous = row.acts.find(a => a.rid === rid);
      if (previous && (previous.who !== who || previous.op !== op)) return bad('INVALID_INPUT');
      if (op === 'ask') {
        // 의뢰는 종류와 요청서까지 같아야 같은 부탁이다.
        const kept = briefOf(row);
        if (row.kind !== input.kind || FIELDS.some(k => kept[k] !== input.brief[k])) return bad('INVALID_INPUT');
      }
      if (previous || op === 'ask') return { ok: true, row };
      let expired = false;
      if (here) {
        // 잡기가 사라진 줄은 기한 정산도 실패하므로, 기한 뒤에도 사람이 닫을 수 있게 한다.
        const broken = op === 'force' && HOLDING.includes(row.state) && heldParts(row) === null;
        expired = !broken && expire(row, at);
        if (expired) {
          if (row.alert) delete row.alert;
          save(row);
        }
      }
      // 기한 정리는 뒤 동작이 거절되어도 남긴다.
      if (!canDo(row, op)) {
        const code = ['done', 'check', 'stopped'].includes(row.state) ? row.state.toUpperCase() : 'STATE';
        return { ...bad(code), row };
      }
      if (expired || row.rev !== input.rev) return { ...bad('CHANGED'), row };
      const code = apply(row, input, at, by);
      if (code) return { ...bad(code), row };
    }
    if (staff && input.memo) {
      row.admin.push({ act: op, by, note: store.encrypt(input.memo), at });
      row.admin = row.admin.slice(-O.notes);
    }
    row.acts.push({ rid, who, op, state: row.state, rev: row.rev + 1, at });
    row.acts = row.acts.slice(-O.acts);
    let alertId = null;
    if (ownerAlerts && (op === 'ask' || op === 'trouble')) {
      row.alert = op === 'ask' ? { op, at } : { op, at, round: row.trouble.round };
      alertId = row.id;
    } else if (row.alert && op !== 'note' && op !== 'refund') {
      delete row.alert;
    }
    save(row);
    return alertId ? { ok: true, row, alertId } : { ok: true, row };
  }

  function admin(input, by) {
    if (!valid(input, true)) return bad('INVALID_INPUT');
    try {
      return tx(() => {
        const at = now();
        if (input.op === 'list') return list(input.user?.toLowerCase(), at);
        if (input.op === 'get') {
          const id = input.notice ? ownerAlerts?.orderForNotice(by, input.notice) : input.id;
          const row = id && store.get(KIND, id);
          return row ? { ok: true, row: adminView(row, at) } : bad('NOT_FOUND');
        }
        const result = change(input, 'staff', by, at);
        if (result.ok) return { ok: true, row: adminView(result.row, at) };
        return result.row && result.code !== 'INVALID_INPUT' ? { ...bad(result.code), row: adminView(result.row, at) } : bad(result.code);
      });
    } catch (error) {
      if (store.db?.isTransaction) throw error;
      report(input.op, input.id, error);
      return bad(temporary);
    }
  }

  function closeAccount(user) {
    if (!matches(user, UUID)) throw new TypeError('계정 번호');
    user = user.toLowerCase();
    const masked = digest(user);
    return tx(() => {
      const at = now();
      let n = 0;
      for (const row of store.all(KIND)) {
        if ((row.user !== user && row.user !== masked) || row.account) continue;
        // 잡기가 어긋난 줄은 끝낼 수 없다. 요청서만 지우고 그대로 두면 관리 목록에 「어긋남」과 「계정 지움」이 함께 붙어 사람이 닫는다.
        if (row.state === 'held' && heldParts(row) === null) report('account', row.id, new WalletFault('LOTS'));
        else if (['asked', 'quoted', 'held'].includes(row.state)) finish(row, 'account', at);
        row.brief = null;
        row.acts = [];
        delete row.alert;
        row.account = { gone: at };
        save(row);
        n++;
      }
      return { ok: true, n };
    });
  }

  function purge(row, at) {
    row.brief = null;
    if (row.quote) { row.quote.say = ''; row.quote.gets = ''; }
    if (row.made) { row.made.link = ''; row.made.say = ''; }
    row.end.say = '';
    // 할인은 그것을 쓴 기간(한 달) 안에서만 되돌린다. 정리할 때까지 남은 되돌리기는 이미 늦었고, 주인을 가린 뒤에는 되돌릴 계정도 알 수 없다.
    if (row.end.undo?.done == null) row.end.undo = null;
    row.admin = [];
    row.acts = [];
    if (row.purged == null) row.user = digest(row.user);
    row.purged = at;
  }

  // 한 단계가 밀려도 다음 단계의 자리는 따로 둔다.
  const stages = [
    ['auto', r => r.state === 'made' ? deadline(r) : null],
    ['quote', r => ['asked', 'quoted'].includes(r.state) ? deadline(r) : null],
    ['stale', staleAt],
    ['check', r => r.state === 'check' ? r.check.seenAt + DAY : null],
    ['undo', r => r.end?.undo && r.end.undo.done == null ? r.end.at : null],
    // 정리한 뒤에 더한 메모는 처음 더한 때부터 같은 기한을 세어 다시 지운다.
    ['purge', r => !r.end ? null : r.purged == null ? r.end.at + O.keepDays * DAY : r.admin.length ? r.admin[0].at + O.keepDays * DAY : null],
  ];
  const retry = new Map(), alertRetry = new Map();
  function defer(stage, id, error) {
    retry.set(id, now() + O.skipMs);
    report(stage, id, error);
  }
  function deferAlert(id, error) {
    alertRetry.set(id, now() + O.skipMs);
    report('alert', id, error);
  }
  const sameAlert = (a, b) => !!a && !!b && a.op === b.op && a.at === b.at && (a.round ?? null) === (b.round ?? null);
  function alertEligible(row, at) {
    const pending = row?.alert;
    if (!pending || !ALERT_META[pending.op]) return false;
    if (!credits.mode || row.mode !== credits.mode) return false;
    if (row.end || row.account || row.purged != null) return false;
    if (pending.op === 'ask') {
      if (row.state !== 'asked' || row.asked?.at !== pending.at) return false;
    } else if (row.state !== 'trouble' || row.trouble?.at !== pending.at || row.trouble?.round !== pending.round) {
      return false;
    }
    const due = deadline(row);
    return due === null || due > at;
  }
  function clearAlert(id, pending) {
    return tx(() => {
      const live = store.get(KIND, id);
      if (!live || !sameAlert(live.alert, pending)) return false;
      delete live.alert;
      store.put(KIND, live.id, live);
      return true;
    });
  }
  function deliverAlert(id) {
    if (!ownerAlerts || stopping() || !credits.mode || store.db?.isTransaction) return false;
    const row = store.get(KIND, id), at = now(), pending = row?.alert;
    if (!pending || row.mode !== credits.mode) return false;
    if (!alertEligible(row, at)) { clearAlert(id, pending); return false; }
    const meta = ALERT_META[pending.op];
    let cleared = false;
    try {
      // 알림 저장과 보류 표시 제거를 같은 거래에서 처리해 중복 · 누락을 막는다.
      const saved = ownerAlerts.record({
        actorId: null,
        action: meta.action,
        orderId: id,
        text: meta.text,
        afterWrite: () => {
          const live = store.get(KIND, id);
          if (!live || !sameAlert(live.alert, pending) || !alertEligible(live, now())) throw ALERT_ABORT;
          delete live.alert;
          store.put(KIND, live.id, live);
          cleared = true;
        },
      });
      if (!saved) return false;
      return cleared;
    } catch (error) {
      if (error === ALERT_ABORT) return false;
      throw error;
    }
  }
  function flushAlert(id) {
    try { deliverAlert(id); }
    catch (error) {
      if (store.db?.isTransaction) throw error;
      report('alert', id, error);
    }
  }
  function sweep() {
    const start = now(), result = { done: 0, failed: 0 };
    if (stopping()) return result;
    for (const [id, until] of retry) if (start >= until) retry.delete(id);
    for (const [id, until] of alertRetry) if (start >= until) alertRetry.delete(id);
    const rows = store.all(KIND), swept = new Set();
    for (const [stage, when] of stages) {
      if (stage !== 'purge' && !credits.mode) continue;
      const candidates = [];
      for (const row of rows) {
        if (retry.has(row.id) || (stage !== 'purge' && row.mode !== credits.mode)) continue;
        try {
          const due = when(row);
          if (due === null) continue;
          if (!Number.isSafeInteger(due)) throw new TypeError('기한');
          if (due <= start && !(stage === 'check' && staleAt(row) <= start)) candidates.push({ id: row.id, due });
        } catch (error) {
          defer(stage, row.id, error);
          result.failed++;
        }
      }
      candidates.sort((a, b) => a.due - b.due);
      for (const { id } of candidates.slice(0, O.batch)) {
        if (stopping()) return result;
        try {
          const changed = tx(() => {
            const row = store.get(KIND, id), at = now();
            if (!row || (stage !== 'purge' && row.mode !== credits.mode)) return false;
            const due = when(row);
            if (due === null || at < due) return false;
            if (stage === 'purge') purge(row, at);
            else if (stage === 'undo') {
              const undo = row.end.undo;
              billing.undoDiscount(row.user, undo.won, undo.mark);
              undo.done = at;
            } else if (stage === 'check' && at < staleAt(row)) {
              row.check.seenAt = at;
              finish(row, row.check.how, at, row.hold.n);
            } else if (!expire(row, at)) return false;
            if (row.alert && (row.end || row.purged != null)) delete row.alert;
            save(row);
            return true;
          });
          if (changed) {
            swept.add(id);
            result.done++;
          }
        } catch (error) {
          if (store.db?.isTransaction) throw error;
          defer(stage, id, error);
          result.failed++;
        }
      }
    }
    if (ownerAlerts && credits.mode && !store.db?.isTransaction) {
      // 기한 정리 뒤에 남은 보류 알림만 최신 저장본 기준으로 다시 보낸다.
      const pending = [];
      for (const row of rows) {
        if (!row.alert || swept.has(row.id) || alertRetry.has(row.id) || row.mode !== credits.mode) continue;
        pending.push({ id: row.id, due: Number.isSafeInteger(row.alert.at) ? row.alert.at : 0 });
      }
      pending.sort((a, b) => a.due - b.due);
      for (const { id } of pending.slice(0, O.batch)) {
        if (stopping()) return result;
        try {
          if (deliverAlert(id)) result.done++;
        } catch (error) {
          if (store.db?.isTransaction) throw error;
          deferAlert(id, error);
          result.failed++;
        }
      }
    }
    return result;
  }

  function answer(user, result, at) {
    const { ok, code, row, short } = result;
    const http = ok ? 200 : code === 'NOT_FOUND' ? 404 : code === 'INVALID_INPUT' ? 400 : 409;
    const data = ok ? { version: 1 } : { error: { code, retryable: false } };
    if (ok || http === 409) {
      data.status = status(user, at);
      if (row && code !== 'CLOSED' && code !== 'MODE') data.order = data.status.orders.find(r => r.id === row.id) ?? view(row, at);
      if (short) data.short = short;
    }
    return [http, data];
  }

  // 기한이 지난 내 일은 정리 차례를 기다리지 않고 사장님 요청을 받을 때 끝낸다. 지난 일이 새 의뢰를 막거나 상태에 열린 채 남지 않게 한다.
  // 줄마다 거래를 따로 열어, 정산이나 저장이 되지 않는 줄은 되돌려 그대로 두고 요청은 이어 간다. 그 줄은 정리 차례와 함께 잠시 건너뛰었다가 다시 본다.
  function tidy(user) {
    const at = now();
    for (const row of mine(user)) {
      if (row.end || retry.get(row.id) > at) continue;
      try { tx(() => { if (expire(row, at)) save(row); }); }
      catch (error) {
        if (store.db?.isTransaction) throw error;
        defer('tidy', row.id, error);
      }
    }
  }

  function owner(user, input) {
    try {
      tidy(user);
      const { out, alertId } = tx(() => {
        const at = now();
        const result = input.op === 'status' ? { ok: true } : change(input, 'owner', user, at);
        return { out: answer(user, result, at), alertId: result.alertId || null };
      });
      // 주문 커밋 뒤 별도 거래로 대표 알림을 남긴다.
      if (alertId) flushAlert(alertId);
      return out;
    } catch (error) {
      if (store.db?.isTransaction) throw error;
      if (error instanceof WalletFault && ['SHORT', 'BUSY'].includes(error.code)) {
        return answer(user, { ...bad(error.code), row: store.get(KIND, input.id), short: error.short }, now());
      }
      report(input.op, input.id, error);
      throw error;
    }
  }

  const handler = async function solioOrders(req, res, url) {
    if (url.pathname !== SOLIO_ORDERS_PATH) return false;
    const fail = (http, code, retryable = false) => {
      send(res, http, { error: { code, retryable } });
      return true;
    };
    try {
      if (stopping()) return fail(503, temporary, true);
      if (req.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED');
      if (url.search || String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
        return fail(400, 'INVALID_INPUT');
      }
      try { attempts.reserve(clientAddress(req)); }
      catch (error) { if (error.status === 429) return fail(429, 'RATE_LIMITED', true); throw error; }
      let user, input;
      try { user = await identity(req); }
      catch (error) { if (isEntryFault(error)) return fail(error.status, error.code, error.retryable); throw error; }
      if (!matches(user, UUID)) return fail(503, temporary, true);
      try { input = await body(req, { maxBytes: 8192 }); } catch { return fail(400, 'INVALID_INPUT'); }
      if (stopping()) return fail(503, temporary, true);
      if (!valid(input, false)) return fail(400, 'INVALID_INPUT');
      send(res, ...owner(user.toLowerCase(), input));
    } catch {
      if (!res.headersSent && !res.writableEnded) return fail(503, temporary, true);
    }
    return true;
  };
  handler.admin = admin;
  handler.sweep = sweep;
  handler.closeAccount = closeAccount;
  handler.status = status;
  return handler;
}
