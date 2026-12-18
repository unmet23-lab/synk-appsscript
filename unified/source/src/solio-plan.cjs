'use strict';

// 「내 가게」의 요금제와 크레딧(2단계 설계 10장). 값과 장부는 회사 서버에만 있고, 이 PC는 받은 상태를 잠깐 들고 있다가 화면에 건넨다.
// 카드 번호는 이 앱에 들어오지 않는다. 카드 등록은 서버가 준 synk.im 쪽을 브라우저로 열어서 하고, 그동안 상태를 몇 번 다시 묻는다.

const crypto = require('node:crypto');
const {createLogin, fail, CONTROL} = require('./solio-member-file.cjs');

const PLAN_URL = 'https://workspace.synk.im/api/native/solio/plan';
const LINK = /^https:\/\/synk\.im\/shift\/solio\/plan\/#[0-9a-f]{64}$/;
const TERMS_URL = /^https:\/\/synk\.im\/[\w./-]{0,120}$/;
const MAX_BYTES = 256 * 1024;
const MINUTE = 60000, FRESH = 10 * MINUTE, WATCH = 16 * MINUTE, POLL = 20000;
const PLANS = ['free', 'basic', 'ultra'], FROM = ['paid', 'reader', 'none'], NEXT = ['stop', 'up', 'down'];
const WHY = ['join', 'month', 'late', 'card', 'credits'], REFUND = ['', 'made', 'asked', 'check', 'stuck', 'done'];
const CHARGE = /^sc-[a-f0-9]{32}-1$/;
const PERIOD = /^so-[a-f0-9]{32}-\d{1,6}-\d{1,6}$/;
const CARD = /^[a-f0-9]{16}$/; // 화면이 확인한 카드인지 가르는 서버의 표시. 카드 번호가 아니다.
const SEEN = /^[a-f0-9]{16}$/; // 화면이 본 예약의 표식. 예약을 바꾸는 부탁에 그대로 돌려보낸다.
const TERMS = /^[\w.-]{1,80}$/;
const DAY = /^\d{4}-\d\d-\d\d$/;
const errors = new Map([
  ['401 AUTH_REQUIRED', 'LOGIN'], ['403 CLIENT_FORBIDDEN', 'LOGIN'], ['403 ACCOUNT_UNAVAILABLE', 'LOGIN'],
  ['400 INVALID_INPUT', 'VALUE'], ['413 TOO_LONG', 'VALUE'], ['429 RATE_LIMITED', 'RATE'],
]);

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const keysAre = (v, keys) => plain(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
// 정규식은 글이 아닌 값도 글로 바꿔 본다(undefined는 'undefined', ['x']는 'x'). 글인지부터 본다.
const matches = (pattern, v) => typeof v === 'string' && pattern.test(v);
// 꼴만 맞고 달력에 없는 날(2027-02-29, 13월)은 받지 않는다.
const realDay = v => {
  const [y, m, d] = v.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
// 충전의 결과를 아직 모르는 답. 이 답이면 같은 충전의 요청 번호를 그대로 둔다(답을 받지 못함, 결제를 확인하는 중, 앞의 결제가 도는 중이라 받지 않음).
const UNSETTLED = new Set(['NETWORK', 'WAITING', 'BUSY']);

class Shape extends Error {}
function need(ok) {
  if (!ok) throw new Shape();
}
const amount = v => { need(Number.isSafeInteger(v) && v >= 0 && v <= 100000000); return v; };
const flag = v => { need(typeof v === 'boolean'); return v; };
const day = (v, empty = false) => { need((empty && v === '') || (matches(DAY, v) && realDay(v))); return v; };
const text = (v, max) => { need(typeof v === 'string' && v.length <= max && !CONTROL.test(v)); return v; };
const oneOf = (v, list) => { need(list.includes(v)); return v; };
const maybe = (v, read) => (v == null ? null : read(v));
const list = (v, max, read) => { need(Array.isArray(v) && v.length <= max); return v.map(read); };

// 서버 상태를 화면이 믿고 쓸 꼴로만 받는다. 금액 한 칸이라도 꼴이 다르면 상태 전체를 받지 않는다(틀린 금액을 보이지 않게).
function stateOf(r) {
  try {
    need(plain(r));
    const base = {sell: flag(r.sell), bought: flag(r.bought), plan: oneOf(r.plan, PLANS), from: oneOf(r.from, FROM), readerUntil: day(r.readerUntil, true)};
    if (!base.sell && !base.bought) return base;
    const c = r.credits, q = r.quote;
    need(plain(c) && plain(q));
    const lot = v => (need(plain(v)), {n: amount(v.n), until: day(v.until)});
    return {
      ...base, test: flag(r.test), won: amount(r.won), until: day(r.until, true),
      // 이번 기간의 결제 번호(예약을 보낼 때 함께 돌려보낸다)와, 결제일이 지났는데 아직 결제하지 못한 때 지금처럼 쓰는 마지막 날.
      // 이 두 칸이 없는 옛 서버의 상태도 받는다.
      pay: r.pay == null || r.pay === '' ? '' : (need(matches(PERIOD, r.pay)), r.pay),
      // 화면이 본 예약(없음 포함)의 표식. 그사이 다른 기기에서 예약이 바뀌었으면 서버가 이 표식으로 알아보고 받지 않는다.
      nextTag: r.nextTag == null || r.nextTag === '' ? '' : (need(matches(SEEN, r.nextTag)), r.nextTag),
      overdue: r.overdue == null ? '' : day(r.overdue, true),
      next: maybe(r.next, v => (need(plain(v)), {do: oneOf(v.do, NEXT), at: day(v.at), won: amount(v.won)})),
      late: maybe(r.late, v => (need(plain(v)), {until: day(v.until), again: day(v.again, true), won: amount(v.won)})),
      // 까닭과 알림의 종류는 화면의 금액과 상관없다. 서버가 나중에 새 종류를 더해도 옛 앱이 상태를 통째로 버리지 않게 한다.
      busy: maybe(r.busy, v => (need(plain(v)), {why: WHY.includes(v.why) ? v.why : ''})),
      closing: flag(r.closing),
      notice: maybe(r.notice, v => (need(plain(v)), v.kind === 'seat' ? {kind: 'seat', at: day(v.at)} : null)),
      card: maybe(r.card, v => (need(plain(v)), {name: text(v.name, 60), last4: (need(matches(/^\d{0,4}$/, v.last4)), v.last4), tag: (need(matches(CARD, v.tag)), v.tag)})),
      forget: flag(r.forget), refunding: amount(r.refunding), checking: amount(r.checking),
      credits: {
        left: amount(c.left), held: amount(c.held), frozen: amount(c.frozen),
        soon: c.soon ? lot(c.soon) : null, soonBought: c.soonBought ? lot(c.soonBought) : null,
        bought: list(c.bought, 200, v => (need(plain(v)), {pay: (need(matches(CHARGE, v.pay)), v.pay), n: amount(v.n), left: amount(v.left), held: amount(v.held),
          frozen: flag(v.frozen), until: day(v.until), back: amount(v.back), refund: oneOf(v.refund, REFUND)})),
      },
      quote: {
        up: maybe(q.up, v => (need(plain(v)), {won: amount(v.won), seats: amount(v.seats)})),
        down: maybe(q.down, v => (need(plain(v)), {won: amount(v.won)})),
        quit: maybe(q.quit, v => (need(plain(v)), {pay: (need(matches(PERIOD, v.pay)), v.pay), back: amount(v.back), check: flag(v.check), held: flag(v.held)})),
      },
      plans: list(r.plans, 3, v => (need(plain(v)), {id: oneOf(v.id, PLANS), won: amount(v.won), credits: amount(v.credits), seats: maybe(v.seats, amount)})),
      packs: list(r.packs, 8, v => (need(plain(v)), {n: amount(v.n), won: amount(v.won)})),
      terms: (need(matches(TERMS, r.terms)), r.terms), termsUrl: (need(matches(TERMS_URL, r.termsUrl)), r.termsUrl),
    };
  } catch (error) {
    if (error instanceof Shape) return null;
    throw error;
  }
}

// 화면이 보내는 부탁. 서버의 입력 검사와 같은 꼴만 건너보내고, 화면이 읽은 판의 열쇠(key)를 함께 받는다.
function bodyOf(input) {
  if (!plain(input) || typeof input.key !== 'string') return null;
  const {key, ...body} = input;
  const is = (...keys) => keysAre(body, ['version', 'op', ...keys]) && body.version === 1;
  const consent = () => Number.isSafeInteger(body.won) && body.won >= 0 && matches(TERMS, body.terms);
  switch (body.op) {
    // 예약은 화면이 본 기간의 결제 번호와 본 예약의 표식을, 되돌리기는 본 예약의 종류도, 카드 지우기는 본 카드의 표시를 함께 보낸다.
    case 'stop': return is('pay', 'was') && matches(PERIOD, body.pay) && matches(SEEN, body.was) ? body : null;
    case 'keep': return is('pay', 'do', 'was') && matches(PERIOD, body.pay) && matches(SEEN, body.was) && NEXT.includes(body.do) ? body : null;
    case 'forget': return is('card') && matches(CARD, body.card) ? body : null;
    case 'ticket':
      if (body.for === 'card') return is('for') ? body : null;
      if (body.for === 'join') return is('for', 'plan', 'won', 'terms') && ['basic', 'ultra'].includes(body.plan) && consent() ? body : null;
      return is('for', 'pack', 'won', 'terms') && body.for === 'credits' && Number.isSafeInteger(body.pack) && body.pack > 0 && consent() ? body : null;
    case 'buy': return is('pack', 'won', 'terms', 'card') && matches(CARD, body.card) && Number.isSafeInteger(body.pack) && body.pack > 0 && consent() ? body : null;
    case 'up': case 'down': return is('won', 'terms', 'pay', 'was') && consent() && matches(PERIOD, body.pay) && matches(SEEN, body.was) ? body : null;
    case 'quit': return is('pay', 'back') && matches(PERIOD, body.pay) && Number.isSafeInteger(body.back) && body.back >= 0 ? body : null;
    case 'refund': return is('pay', 'won') && matches(CHARGE, body.pay) && Number.isSafeInteger(body.won) && body.won >= 0 ? body : null;
    default: return null;
  }
}

async function readLimited(response) {
  if (!response.body) {
    const got = await response.text();
    if (Buffer.byteLength(got) > MAX_BYTES) throw fail('NETWORK');
    return got;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > MAX_BYTES) throw fail('NETWORK');
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

// 신호가 끊기면 그만 기다린다. 기다리던 일이 나중에 끝나도 그 값은 쓰지 않는다.
// 기다리던 일의 끝은 먼저 받아 둔다. 신호가 이미 끊겨 곧바로 그만두어도, 그 일이 나중에 거절되며 아무도 받지 않은 오류로 남지 않는다.
function within(promise, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    promise.then(value => { signal.removeEventListener('abort', stop); resolve(value); },
      error => { signal.removeEventListener('abort', stop); reject(error); });
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, {once: true});
  });
}

// limit: 부탁 하나를 기다리는 시한(토큰을 받는 동안 포함).
function createSolioPlan({getAuthState, getAccessToken, fetcher, openExternal, changed = () => {}, now = Date.now,
  setTimer = setTimeout, clearTimer = clearTimeout, url = PLAN_URL, limit = 30000} = {}) {
  const {login, same} = createLogin(getAuthState);
  let current = null, closed = false;
  const live = s => !!s && !closed && s === current && same(s);
  // 결과를 받지 못한 충전의 요청 번호를 사람마다 둔다. 같은 사람이 다시 로그인해도 이어 쓴다(그사이 앞 충전이 서버에서 됐을 수 있다).
  const asksOf = new Map();

  function accountChanged() {
    const old = current;
    current = null;
    if (old) {
      old.controller.abort();
      clearTimer(old.watch);
    }
  }
  function session() {
    if (live(current)) return current;
    accountChanged();
    const held = login();
    if (!held || closed) return null;
    // key: 화면이 읽은 상태가 이 로그인의 것인지 가르는 열쇠. 바꾸는 부탁은 이 열쇠를 함께 보내야 한다.
    current = {...held, key: crypto.randomUUID(), controller: new AbortController(), state: null, at: 0, code: '',
      pending: null, acts: Promise.resolve(), watch: null, watchUntil: 0, asks: asksOf.get(held.id) || new Map(), turn: 0, kept: 0};
    asksOf.set(held.id, current.asks);
    return current;
  }
  function notify(s) {
    if (live(s)) try { changed(); } catch {}
  }

  async function call(s, body) {
    if (url !== PLAN_URL || typeof fetcher !== 'function') throw fail('NETWORK');
    const signal = AbortSignal.any([s.controller.signal, AbortSignal.timeout(limit)]);
    let token;
    // 토큰을 기다리는 동안에도 계정이 바뀌거나 시한이 지나면 그만 기다린다. 늦게 온 토큰은 쓰지 않는다.
    try { token = await within(Promise.resolve().then(() => getAccessToken()), signal); } catch {
      if (!live(s)) throw fail('AUTH_CHANGED');
      throw fail(signal.aborted ? 'NETWORK' : 'LOGIN');
    }
    if (!live(s)) throw fail('AUTH_CHANGED');
    if (typeof token !== 'string' || !token || token.length > 16384 || /\s/.test(token)) throw fail('LOGIN');
    let response, got;
    try {
      response = await fetcher(url, {
        method: 'POST', redirect: 'error', credentials: 'omit', signal,
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
        body: JSON.stringify(body),
      });
    } catch {
      if (!live(s)) throw fail('AUTH_CHANGED');
      throw fail('NETWORK');
    }
    if (!live(s)) throw fail('AUTH_CHANGED');
    // 로그인을 받지 않는다는 답은 본문을 읽기 전에 가른다. 본문이 비었거나 JSON이 아니거나 읽다가 끊겨도 로그인 실패다.
    // 읽지 않은 본문은 닫는다.
    if (response?.status === 401) {
      try { response.body?.cancel?.()?.catch?.(() => {}); } catch {}
      throw fail('LOGIN');
    }
    try {
      got = await readLimited(response);
    } catch {
      if (!live(s)) throw fail('AUTH_CHANGED');
      throw fail('NETWORK');
    }
    if (!live(s)) throw fail('AUTH_CHANGED');
    let data;
    try { data = JSON.parse(got); } catch { throw fail('NETWORK'); }
    if (!response.ok) throw fail(errors.get(response.status + ' ' + data?.error?.code) || 'NETWORK');
    if (data?.version !== 1 || typeof data.ok !== 'boolean') throw fail('NETWORK');
    const state = stateOf(data.state);
    if (!state) throw fail('NETWORK');
    return {ok: data.ok, code: data.ok ? '' : typeof data.code === 'string' && /^[A-Z_]{1,32}$/.test(data.code) ? data.code : 'NETWORK',
      state, link: data.link};
  }

  function keep(s, state) {
    const before = s.state;
    s.state = state;
    s.at = now();
    s.code = '';
    // 새 상태를 받은 횟수. 엇갈려 온 로그인 거절이 그사이 받은 새 상태를 지우지 않게 하는 데 쓴다.
    s.kept++;
    // 답을 기다리는 결제가 생기면 끝나는 대로 보이게 얼마 동안 다시 묻는다.
    if (state.busy && !before?.busy) watch(s);
    if (JSON.stringify(state) !== JSON.stringify(before)) notify(s);
  }

  // 충전의 요청 번호는 여기서 만든다. 같은 충전(묶음, 금액, 약관, 카드가 같은 부탁)은 그 번호의 결과를 받을 때까지 같은 번호를 쓴다.
  // 답을 잃었거나 결제를 확인하는 중에 다시 누르면 같은 번호가 가서, 서버가 또 거두지 않고 앞 결제의 결과를 알려 준다.
  // 다른 기기의 충전이나 월 결제가 상태에 보여도 번호를 버리지 않는다. 앱은 상태의 어느 충전이 이 번호의 것인지 알 수 없다.
  // 그래서 결과를 받기 전에 같은 충전을 다시 누르면 새 충전이 아니라 앞 충전의 결과가 온다(두 번 거두는 쪽보다 한 번 더 누르게 하는 쪽을 고른다).
  function askFor(s, body) {
    const same = JSON.stringify([body.pack, body.won, body.terms, body.card]);
    if (!s.asks.has(same)) s.asks.set(same, crypto.randomUUID());
    return {same, ask: s.asks.get(same)};
  }
  // 이 번호의 결과를 받았으면 다음에 누르는 같은 충전은 새 충전이다. 그사이 같은 충전에 새 번호가 섰으면 그 번호는 그대로 둔다.
  function settled(s, held, code) {
    if (held && !UNSETTLED.has(code) && s.asks.get(held.same) === held.ask) s.asks.delete(held.same);
  }

  async function refresh(s) {
    s.pending ??= (async () => {
      // 누른 일과 엇갈려 받은 답은 누르기 전의 것일 수 있다. 그사이 누른 일이 있었으면 이 답은 상태든 실패든 버리고 그 일의 답에 실린 상태를 쓴다.
      // 다만 로그인 거절은 그사이 새 상태를 받지 못했으면(누른 일도 실패했으면) 그대로 따른다. 앞의 카드와 결제 정보를 남기지 않는다.
      const turn = s.turn, kept = s.kept;
      try {
        const reply = await call(s, {version: 1, op: 'state'});
        // 상태를 묻는 일에 서버가 거절로 답하면 그 상태를 받은 것으로 치지 않는다.
        if (!reply.ok) throw fail(reply.code);
        if (turn === s.turn) keep(s, reply.state);
      } catch (error) {
        if (live(s) && (turn === s.turn || (error?.code === 'LOGIN' && kept === s.kept))) {
          const was = s.code, had = s.state;
          s.code = error.code || 'NETWORK';
          // 로그인을 받지 않으면 앞서 받은 상태도 거둔다. 잠깐 끊긴 것이면 앞의 상태를 그대로 보인다.
          if (s.code === 'LOGIN') s.state = null;
          // 같은 실패가 되풀이되면 다시 알리지 않는다. 알림을 받은 화면이 곧바로 다시 물어 끝없이 도는 일을 막는다.
          if (s.code !== was || s.state !== had) notify(s);
        }
      } finally {
        s.pending = null;
      }
    })();
    await s.pending;
  }

  // 카드 등록 쪽을 연 뒤에는 이용표가 살아 있는 동안 20초마다 다시 묻는다. 화면이 앞으로 오면 그때도 묻는다.
  function watch(s) {
    s.watchUntil = now() + WATCH;
    const tick = () => {
      if (!live(s)) return;
      clearTimer(s.watch);
      s.watch = now() < s.watchUntil ? setTimer(async () => {
        await refresh(s);
        tick();
      }, POLL) : null;
      s.watch?.unref?.();
    };
    tick();
  }

  async function snapshot({fresh = false} = {}) {
    const s = session();
    if (!s) return {ok: false, code: 'LOGIN'};
    if (fresh || !s.state || now() - s.at >= FRESH || now() < s.at) await refresh(s);
    if (!live(s)) return {ok: false, code: 'LOGIN'};
    return s.state ? {ok: true, key: s.key, plan: s.state, ...(s.code ? {code: s.code} : {})} : {ok: false, code: s.code || 'NETWORK'};
  }

  async function act(input) {
    const s = session();
    if (!s) return {ok: false, code: 'LOGIN'};
    const body = bodyOf(input);
    if (!body) return {ok: false, code: 'VALUE'};
    if (input.key !== s.key) return {ok: false, code: 'STALE'};
    // 충전의 요청 번호는 차례에 넣기 전에 정한다. 첫 답이 오기 전에 같은 충전이 두 번 들어와도 같은 번호로 가서 한 번만 거둔다.
    const held = body.op === 'buy' ? askFor(s, body) : null;
    // 한 로그인의 돈 일은 한 번에 하나만 보낸다. 서버도 한 계정에 하나만 받는다.
    const run = s.acts.then(async () => {
      let reply;
      s.turn++;
      try {
        reply = await call(s, held ? {...body, ask: held.ask} : body);
      } catch (error) {
        if (!live(s)) return {ok: false, code: 'LOGIN'};
        s.turn++;
        if (error.code === 'LOGIN') {
          // 로그인을 받지 않으면 앞서 받은 상태를 거두고 화면에 알린다. 같은 실패가 되풀이되면 다시 알리지 않는다.
          const had = s.state, was = s.code;
          s.state = null;
          s.code = 'LOGIN';
          if (had !== null || was !== 'LOGIN') notify(s);
        }
        // 답만 잃고 서버에서는 된 일일 수 있다. 얼마 동안 상태를 다시 물어 바뀐 내용을 보인다(충전의 번호는 그대로 둔다).
        if (error.code === 'NETWORK') watch(s);
        return {ok: false, code: error.code || 'NETWORK'};
      }
      if (!live(s)) return {ok: false, code: 'LOGIN'};
      s.turn++;
      settled(s, held, reply.ok ? '' : reply.code);
      keep(s, reply.state);
      // 서버도 결과를 모른다고 답했으면(답을 받지 못함, 결제를 확인하는 중) 답을 잃은 때처럼 얼마 동안 다시 묻는다.
      if (!reply.ok && (reply.code === 'NETWORK' || reply.code === 'WAITING')) watch(s);
      if (reply.ok && body.op === 'ticket') {
        if (typeof reply.link !== 'string' || !LINK.test(reply.link)) return {ok: false, code: 'NETWORK', plan: s.state};
        try {
          await openExternal(reply.link);
        } catch {
          return live(s) ? {ok: false, code: 'BROWSER', plan: s.state} : {ok: false, code: 'LOGIN'};
        }
        // 브라우저를 여는 사이 로그인이 바뀌었으면 앞 로그인의 상태를 돌려주지 않는다.
        if (!live(s)) return {ok: false, code: 'LOGIN'};
        watch(s);
      }
      return reply.ok ? {ok: true, plan: s.state} : {ok: false, code: reply.code, plan: s.state};
    });
    s.acts = run.catch(() => {});
    return run;
  }

  // 약관은 서버가 준 synk.im 주소만 연다. 화면은 주소를 건네지 않고 「열어 달라」고만 한다.
  async function terms() {
    const s = session();
    if (!s) return {ok: false, code: 'LOGIN'};
    const to = s.state?.termsUrl;
    if (typeof to !== 'string' || !TERMS_URL.test(to)) return {ok: false, code: 'NETWORK'};
    try {
      await openExternal(to);
    } catch {
      return {ok: false, code: 'BROWSER'};
    }
    return live(s) ? {ok: true} : {ok: false, code: 'LOGIN'};
  }

  function dispose() {
    closed = true;
    accountChanged();
  }

  return {snapshot, act, terms, accountChanged, dispose};
}

module.exports = {createSolioPlan, stateOf, bodyOf, PLAN_URL};
