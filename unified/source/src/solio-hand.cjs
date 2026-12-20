'use strict';

// 「내 가게」의 맡기기(3단계 설계 10장). 의뢰와 견적, 맡아 둔 크레딧은 회사 서버에만 있고, 이 PC는 받은 상태를 잠깐 들고 있다가 화면에 건넨다.
// 바꾸는 부탁에는 여기서 요청 번호(rid)를 붙인다. 답을 잃고 같은 부탁을 다시 누르면 같은 번호가 가서, 서버가 두 번 하지 않고 앞 결과를 알려 준다.
// 결과물 주소는 서버가 준 것을 정해 둔 곳인지 여기서 한 번 더 보고 기본 브라우저로 연다. 화면은 주소를 건네지 않고 주문 번호만 준다.

const crypto = require('node:crypto');
const {createLogin, fail} = require('./solio-member-file.cjs');

const ORDERS_URL = 'https://workspace.synk.im/api/native/solio/orders';
// 끝난 지 90일 안의 일까지 모두 싣는 답이라 요금제 상태보다 넉넉히 받는다.
const MAX_BYTES = 2 * 1024 * 1024;
const MINUTE = 60000, FRESH = 10 * MINUTE, WATCH = 2 * MINUTE, POLL = 20000;
const KINDS = ['s15', 'photo'];
const STATES = ['asked', 'quoted', 'held', 'made', 'trouble', 'check', 'done', 'stopped'];
const HOWS = ['owner', 'auto', 'staff', 'withdraw', 'decline', 'refuse', 'quote-old', 'no-quote', 'cancel', 'late', 'late-auto', 'account', 'force'];
const WHYS = ['diff', 'open', 'fix'];
const BRIEF = ['name', 'line', 'field', 'goods', 'guests', 'where', 'mood', 'avoid'];
// 결과물을 받을 수 있는 곳. 서버의 넘김 검사와 같은 목록이고, 아래 이름은 받지 않는다.
const HOSTS = ['workspace.synk.im', 'synk.im', 'drive.google.com', 'docs.google.com'];
const ID = /^[0-9a-f]{32}$/;
// 종류 이름의 꼴. 꼴이 맞는 모르는 종류만 건너뛰고, 빠지거나 글이 아닌 종류는 틀린 상태로 본다.
const KIND = /^[a-z0-9][a-z0-9-]{0,31}$/;
const DAY = /^\d{4}-\d\d-\d\d$/;
// 서버의 입력 검사와 같은 줄. 줄바꿈과 보이지 않는 방향 글자까지 막는다.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const errors = new Map([
  ['403 CLIENT_FORBIDDEN', 'LOGIN'], ['403 ACCOUNT_UNAVAILABLE', 'LOGIN'],
  ['400 INVALID_INPUT', 'VALUE'], ['413 TOO_LONG', 'VALUE'], ['429 RATE_LIMITED', 'RATE'],
  ['404 NOT_FOUND', 'NOT_FOUND'], ['503 TEMPORARY_UNAVAILABLE', 'TEMPORARY'],
]);
// 서버가 그 상태에서 받지 않은 동작(409). 모르는 코드는 「그사이 상태가 바뀜」으로 읽는다.
const REFUSED = new Set(['CLOSED', 'LIMIT_OPEN', 'LIMIT_DAY', 'MODE', 'DONE', 'CHECK', 'STOPPED', 'STATE', 'CHANGED', 'SHORT', 'BUSY', 'FIX_LIMIT', 'TOO_EARLY']);
// 결과를 아직 모르거나 서버가 손대지 않은 답. 같은 부탁의 요청 번호를 그대로 둔다(다시 눌러도 한 번만 된다).
const UNSETTLED = new Set(['NETWORK', 'TEMPORARY', 'RATE', 'BUSY', 'LOGIN', 'AUTH_CHANGED']);

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const keysAre = (v, keys) => plain(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
// 정규식은 글이 아닌 값도 글로 바꿔 본다. 글인지부터 본다.
const matches = (pattern, v) => typeof v === 'string' && pattern.test(v);
// 꼴만 맞고 달력에 없는 날(2027-02-29, 13월)은 받지 않는다.
const realDay = v => {
  const [y, m, d] = v.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

class Shape extends Error {}
function need(ok) {
  if (!ok) throw new Shape();
}
const amount = v => { need(Number.isSafeInteger(v) && v >= 0 && v <= 100000000); return v; };
// 견적, 맡길 수, 맡아 둔 수는 서버가 받는 1부터 30,000까지만 받는다. 맡기기로 돌려보낼 수 없는 수를 화면에 보이지 않게.
const credit = v => { need(Number.isSafeInteger(v) && v >= 1 && v <= 30000); return v; };
const small = v => { need(Number.isSafeInteger(v) && v >= 0 && v <= 1000); return v; };
const flag = v => { need(typeof v === 'boolean'); return v; };
const day = v => { need(matches(DAY, v) && realDay(v)); return v; };
const text = (v, max) => { need(typeof v === 'string' && v.length <= max && !CONTROL.test(v)); return v; };
// 손님에게 하는 말은 비어 있을 수 있다. 서버가 빈 칸을 null로 보내도 빈 글로 받는다.
const words = v => (v == null ? '' : text(v, 300));
const oneOf = (v, list) => { need(list.includes(v)); return v; };
const maybe = (v, read) => (v == null ? null : read(v));
const list = (v, max) => { need(Array.isArray(v) && v.length <= max); return v; };

/* 결과물 주소: https이고, 아이디와 비밀번호가 없고, 호스트(포트 포함)가 정해 둔 넷 가운데 하나와 정확히 같아야 한다. 아니면 빈 글 */
function safeLink(v) {
  if (typeof v !== 'string' || v.length > 2048 || !/^https:\/\/[^/?#\s@\\]+(?:[/?#]\S*)?$/.test(v) || CONTROL.test(v)) return '';
  let url;
  try { url = new URL(v); } catch { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password) return '';
  return HOSTS.includes(url.host) ? v : '';
}

/* 요청서. 정확히 여덟 칸이고 칸마다 300자 안의 한 줄 글, 가게 이름은 비지 않으며 모두 합쳐 4KB 안이다 */
function briefOk(b) {
  return keysAre(b, BRIEF) && BRIEF.every(k => typeof b[k] === 'string' && b[k].length <= 300 && !CONTROL.test(b[k]))
    && !!b.name.trim() && Buffer.byteLength(JSON.stringify(b)) <= 4096;
}

/* 주문 하나의 손님 보기. 칸마다 꼴만 엄격히 본다. 상태와 칸의 짝(견적 없는 견적 상태 따위)은 화면이 빠진 칸을 건너뛰어 견딘다 */
function viewOf(v) {
  need(plain(v));
  const state = oneOf(v.state, STATES);
  return {
    id: (need(matches(ID, v.id)), v.id), kind: v.kind, state, rev: amount(v.rev),
    // 보기만 하는 요청서다. 보낼 때의 규칙(가게 이름, 4KB)은 서버가 이미 보았다
    brief: maybe(v.brief, b => (need(keysAre(b, BRIEF)), Object.fromEntries(BRIEF.map(k => [k, text(b[k], 300)])))),
    asked: day(v.asked),
    quote: maybe(v.quote, q => (need(plain(q)), {n: credit(q.n), days: small(q.days), gets: text(q.gets, 300), fixes: small(q.fixes), say: words(q.say), until: day(q.until), round: amount(q.round)})),
    offer: maybe(v.offer, x => (need(plain(x)), {n: credit(x.n), d: amount(x.d), due: day(x.due)})),
    hold: maybe(v.hold, x => (need(plain(x)), {n: credit(x.n), d: amount(x.d), due: day(x.due), reclaim: day(x.reclaim)})),
    // 정해 둔 곳이 아닌 주소는 열 수 없는 빈 주소로 둔다. 화면은 「결과물 열기」를 세우지 않는다
    made: maybe(v.made, x => (need(plain(x) && (x.link == null || (typeof x.link === 'string' && x.link.length <= 2048))),
      {link: safeLink(x.link), say: words(x.say), at: day(x.at), auto: day(x.auto), round: amount(x.round)})),
    trouble: maybe(v.trouble, x => (need(plain(x)), {why: oneOf(x.why, WHYS), at: day(x.at)})),
    fixesLeft: small(v.fixesLeft),
    // 끝난 모양은 글만 고른다. 서버가 나중에 새 모양을 더해도 옛 앱이 상태를 통째로 버리지 않고 수로 글을 쓴다
    end: maybe(v.end, x => (need(plain(x)), {how: HOWS.includes(x.how) ? x.how : '', used: amount(x.used), back: amount(x.back), gone: amount(x.gone),
      frozen: amount(x.frozen), say: words(x.say), at: day(x.at)})),
  };
}

// 서버 상태를 화면이 믿고 쓸 꼴로만 받는다. 한 칸이라도 꼴이 다르면 상태 전체를 받지 않는다(틀린 크레딧 수를 보이지 않게).
// 모르는 종류의 일은 옛 앱이 다룰 수 없어 빼고 받는다.
function statusOf(r) {
  try {
    need(plain(r));
    const kinds = list(r.kinds, 16).filter(k => (need(plain(k) && matches(KIND, k.kind)), KINDS.includes(k.kind)))
      .map(k => ({kind: k.kind, n: amount(k.n), days: small(k.days), fixes: small(k.fixes), gets: text(k.gets, 300)}));
    need(new Set(kinds.map(k => k.kind)).size === kinds.length);
    const orders = list(r.orders, 1000).filter(o => (need(plain(o) && matches(KIND, o.kind)), KINDS.includes(o.kind))).map(viewOf);
    need(new Set(orders.map(o => o.id)).size === orders.length);
    return {open: flag(r.open), today: day(r.today), bought: amount(r.bought), asksLeft: small(r.asksLeft), ever: flag(r.ever), kinds, orders};
  } catch (error) {
    if (error instanceof Shape) return null;
    throw error;
  }
}

// 화면이 보내는 부탁. 서버의 입력과 같은 꼴만 건너보내고, 화면이 읽은 판의 열쇠(key)를 함께 받는다. 요청 번호는 여기서 붙인다.
function bodyOf(input) {
  if (!plain(input) || typeof input.key !== 'string') return null;
  const {key, ...body} = input;
  const is = (...keys) => keysAre(body, ['op', ...keys]);
  const row = () => matches(ID, body.id) && Number.isSafeInteger(body.rev) && body.rev >= 0;
  switch (body.op) {
    case 'ask': return is('kind', 'brief') && KINDS.includes(body.kind) && briefOk(body.brief) ? body : null;
    case 'withdraw': case 'refuse': case 'confirm': case 'reclaim': return is('id', 'rev') && row() ? body : null;
    // 맡기기는 화면이 물을 때 보인 잡을 수와 받을 날을 그대로 보낸다. 서버가 그 거래에서 셈한 값과 다르면 받지 않는다
    case 'take': return is('id', 'rev', 'n', 'due') && row() && Number.isSafeInteger(body.n) && body.n >= 1 && body.n <= 30000
      && matches(DAY, body.due) && realDay(body.due) ? body : null;
    case 'trouble': return is('id', 'rev', 'why') && row() && WHYS.includes(body.why) ? body : null;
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
function createSolioHand({getAuthState, getAccessToken, fetcher, openExternal, changed = () => {}, now = Date.now,
  setTimer = setTimeout, clearTimer = clearTimeout, url = ORDERS_URL, limit = 30000} = {}) {
  const {login, same} = createLogin(getAuthState);
  let current = null, closed = false;
  const live = s => !!s && !closed && s === current && same(s);
  // 결과를 받지 못한 부탁의 요청 번호를 사람마다 둔다. 같은 사람이 다시 로그인해도 이어 쓴다(그사이 앞 부탁이 서버에서 됐을 수 있다).
  // 부탁 내용은 해시로만 들고(요청서 글을 남기지 않는다) 결과를 알면 버린다.
  const ridsOf = new Map();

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
    // key: 화면이 읽은 상태가 이 로그인의 것인지 가르는 열쇠. 바꾸는 부탁과 결과물 열기는 이 열쇠를 함께 보내야 한다.
    current = {...held, key: crypto.randomUUID(), controller: new AbortController(), state: null, at: 0, code: '',
      pending: null, acts: Promise.resolve(), watch: null, watchUntil: 0, rids: ridsOf.get(held.id) || new Map(), turn: 0, kept: 0};
    ridsOf.set(held.id, current.rids);
    return current;
  }
  function notify(s) {
    if (live(s)) try { changed(); } catch {}
  }

  async function call(s, body) {
    if (url !== ORDERS_URL || typeof fetcher !== 'function') throw fail('NETWORK');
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
    // 로그인을 받지 않는다는 답과, 상태를 물었는데 길이 없다는 답(이 길이 아직 없는 서버)은 본문을 읽기 전에 가른다. 읽지 않은 본문은 닫는다.
    const early = response?.status === 401 ? 'LOGIN' : response?.status === 404 && body.op === 'status' ? 'NONE' : '';
    if (early) {
      try { response.body?.cancel?.()?.catch?.(() => {}); } catch {}
      throw fail(early);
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
    if (response.ok) {
      const state = data?.version === 1 ? statusOf(data.status) : null;
      if (!state) throw fail('NETWORK');
      // 이 부탁이 손댄 주문의 번호. 같은 요청 번호로 다시 보낸 의뢰면 앞서 선 그 주문의 번호가 온다
      return {ok: true, code: '', state, short: 0, order: matches(ID, data.order?.id) ? data.order.id : ''};
    }
    const said = typeof data?.error?.code === 'string' ? data.error.code : '';
    const code = response.status === 409 ? (REFUSED.has(said) ? said : 'STATE') : errors.get(response.status + ' ' + said) || 'NETWORK';
    // 받지 않은 답에 실린 지금 상태. 꼴이 틀리면 상태 없이 코드만 돌려준다
    const state = plain(data?.status) ? statusOf(data.status) : null;
    return {ok: false, code, state, short: code === 'SHORT' && Number.isSafeInteger(data?.short) && data.short > 0 ? data.short : 0};
  }

  function keep(s, state) {
    const before = s.state, was = s.code;
    s.state = state;
    s.at = now();
    s.code = '';
    // 새 상태를 받은 횟수. 엇갈려 온 로그인 거절이 그사이 받은 새 상태를 지우지 않게 하는 데 쓴다.
    s.kept++;
    // 답을 잃은 부탁의 결과를 상태에서 안다. 의뢰는 그 종류에 열린 일이 있거나(그 의뢰가 세웠거나, 종류마다 열린 일 하나 규칙으로 받지 않는다),
    // 번호를 정할 때 없던 일이 있으면(섰다가 다른 PC에서 이미 끝난 일도) 끝난 것이다. 나머지 부탁은 그 주문이 그때 읽은 판(rev)을 떠났으면 다시 보낼 일이 없다.
    for (const [same, held] of s.rids) {
      if (held.kind ? state.orders.some(o => o.kind === held.kind && (!o.end || !held.seen.has(o.id)))
        : !state.orders.some(o => o.id === held.id && o.rev === held.rev)) s.rids.delete(same);
    }
    // 상태가 바뀌었거나 앞서 알린 실패가 풀렸으면 화면에 알린다
    if (was || JSON.stringify(state) !== JSON.stringify(before)) notify(s);
  }
  // 로그인을 받지 않으면 앞서 받은 상태를 거두고 화면에 알린다. 같은 실패가 되풀이되면 다시 알리지 않는다.
  function forget(s) {
    const had = s.state, was = s.code;
    s.state = null;
    s.code = 'LOGIN';
    if (had !== null || was !== 'LOGIN') notify(s);
  }

  // 같은 부탁(동작, 주문, 읽은 rev, 보낸 값이 같은)은 결과를 받을 때까지 같은 요청 번호를 쓴다. 의뢰 보내기는 종류와 요청서가 같은 부탁이다.
  // 차례에 넣기 전에 정해, 첫 답이 오기 전에 같은 부탁이 두 번 들어와도 같은 번호로 간다.
  // 결과를 모르는 동안은 얼마가 지나도 같은 번호다. 의뢰는 rev가 없어, 끝난 일과 같은 요청서로 다시 맡길 때 앞 번호가 남지 않도록
  // 번호를 정할 때 보이던 그 종류의 일(seen)을 함께 들고 상태에서 결과를 안다(keep).
  function ridFor(s, body) {
    const same = crypto.createHash('sha256').update(JSON.stringify(body.op === 'ask' ? ['ask', body.kind, BRIEF.map(k => body.brief[k])]
      : [body.op, body.id, body.rev, body.n ?? null, body.due ?? null, body.why ?? null])).digest('base64url');
    if (!s.rids.has(same)) s.rids.set(same, {rid: crypto.randomUUID(), ...(body.op === 'ask'
      ? {kind: body.kind, seen: new Set((s.state?.orders ?? []).filter(o => o.kind === body.kind).map(o => o.id))} : {id: body.id, rev: body.rev})});
    return {same, rid: s.rids.get(same).rid};
  }
  // 결과를 받았으면 다음에 누르는 같은 부탁은 새 부탁이다. 그사이 같은 부탁에 새 번호가 섰으면 그 번호는 그대로 둔다.
  function settled(s, held, code) {
    if (!UNSETTLED.has(code) && s.rids.get(held.same)?.rid === held.rid) s.rids.delete(held.same);
  }

  async function refresh(s) {
    s.pending ??= (async () => {
      // 누른 일과 엇갈려 받은 답은 누르기 전의 것일 수 있다. 그사이 누른 일이 있었으면 이 답은 버리고 그 일의 답에 실린 상태를 쓴다.
      // 다만 로그인 거절은 그사이 새 상태를 받지 못했으면 그대로 따른다.
      const turn = s.turn, kept = s.kept;
      try {
        const reply = await call(s, {op: 'status'});
        if (!reply.ok) throw fail(reply.code);
        if (turn === s.turn) keep(s, reply.state);
      } catch (error) {
        if (live(s) && (turn === s.turn || (error?.code === 'LOGIN' && kept === s.kept))) {
          const was = s.code, had = s.state;
          s.code = error.code || 'NETWORK';
          // 로그인을 받지 않거나 서버에 이 길이 없으면 앞서 받은 상태도 거둔다. 잠깐 끊긴 것이면 앞의 상태를 그대로 보인다.
          if (s.code === 'LOGIN' || s.code === 'NONE') s.state = null;
          // 같은 실패가 되풀이되면 다시 알리지 않는다. 알림을 받은 화면이 곧바로 다시 물어 끝없이 도는 일을 막는다.
          if (s.code !== was || s.state !== had) notify(s);
        }
      } finally {
        s.pending = null;
      }
    })();
    await s.pending;
  }

  // 답을 잃은 부탁은 서버에서 됐을 수 있다. 얼마 동안 상태를 다시 물어 바뀐 내용을 보인다.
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
    return s.state ? {ok: true, key: s.key, hand: s.state, ...(s.code ? {code: s.code} : {})} : {ok: false, code: s.code || 'NETWORK'};
  }

  async function act(input) {
    const s = session();
    if (!s) return {ok: false, code: 'LOGIN'};
    const body = bodyOf(input);
    if (!body) return {ok: false, code: 'VALUE'};
    if (input.key !== s.key) return {ok: false, code: 'STALE'};
    const held = ridFor(s, body);
    // 한 로그인의 부탁은 한 번에 하나만 보낸다.
    const run = s.acts.then(async () => {
      let reply;
      s.turn++;
      try {
        reply = await call(s, {...body, rid: held.rid});
      } catch (error) {
        if (!live(s)) return {ok: false, code: 'LOGIN'};
        s.turn++;
        if (error.code === 'LOGIN') forget(s);
        if (error.code === 'NETWORK') watch(s);
        return {ok: false, code: error.code || 'NETWORK'};
      }
      if (!live(s)) return {ok: false, code: 'LOGIN'};
      s.turn++;
      settled(s, held, reply.ok ? '' : reply.code);
      // 로그인을 받지 않는다는 답(403)도 앞서 받은 상태와 결과물 주소를 거둔다.
      if (!reply.ok && reply.code === 'LOGIN') {
        forget(s);
        return {ok: false, code: 'LOGIN'};
      }
      if (reply.state) keep(s, reply.state);
      // 바꾸는 부탁이 된 뒤에는 2분 동안 20초마다 상태를 다시 물어 그 일로 바뀐 내용(견적, 넘김 따위)을 곧 보인다.
      // 서버가 잠깐 받지 못했을 때도 답을 잃은 때처럼 다시 묻는다.
      if (reply.ok || reply.code === 'NETWORK' || reply.code === 'TEMPORARY') watch(s);
      // 답을 잃었던 의뢰가 그사이 섰다가 끝났으면(다른 PC에서 거둠 따위) 서버는 앞 결과를 돌려준다. 새 의뢰가 선 것처럼 말하지 않고 다시 누르게 한다.
      // 같은 종류의 다른 일이 열려 있을 수도 있으니 종류가 아니라 서버가 알려 준 주문 번호로 가른다.
      if (reply.ok && body.op === 'ask' && !s.state.orders.some(o => o.id === reply.order && !o.end)) return {ok: false, code: 'CHANGED', hand: s.state};
      if (reply.ok) return {ok: true, hand: s.state};
      // 받지 않은 답에 지금 상태가 실려 왔을 때만 상태를 함께 돌려준다. 앞서 들고 있던 상태를 새것처럼 건네지 않는다.
      return {ok: false, code: reply.code, ...(reply.state ? {hand: s.state} : {}), ...(reply.short ? {short: reply.short} : {})};
    });
    s.acts = run.catch(() => {});
    return run;
  }

  // 결과물은 서버가 준 주소를 정해 둔 곳인지 다시 보고 연다. 화면은 주소를 건네지 않고 주문 번호만 준다.
  async function open(input) {
    const s = session();
    if (!s) return {ok: false, code: 'LOGIN'};
    if (!keysAre(input, ['key', 'id']) || !matches(ID, input.id)) return {ok: false, code: 'VALUE'};
    if (input.key !== s.key) return {ok: false, code: 'STALE'};
    const order = s.state?.orders.find(o => o.id === input.id);
    const link = safeLink(order?.made?.link);
    if (!link) return {ok: false, code: 'LINK'};
    try {
      await openExternal(link);
    } catch {
      return live(s) ? {ok: false, code: 'BROWSER'} : {ok: false, code: 'LOGIN'};
    }
    return live(s) ? {ok: true} : {ok: false, code: 'LOGIN'};
  }

  function dispose() {
    closed = true;
    accountChanged();
    ridsOf.clear();
  }

  return {snapshot, act, open, accountChanged, dispose};
}

module.exports = {createSolioHand, statusOf, bodyOf, safeLink, ORDERS_URL, HOSTS};
