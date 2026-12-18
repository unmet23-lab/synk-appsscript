import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { start, readTicket, readReturn, validOpen, validResult, viewOf, endOf, windowWords, dayWords } from './public/shift/solio/plan/plan.mjs';

const read = name => fs.readFileSync(new URL(`./public/shift/solio/plan/${name}`, import.meta.url), 'utf8');
const html = read('index.html'), code = read('plan.mjs');
const TICKET = 'a'.repeat(43), TRY = '11111111-2222-4333-8444-555555555555', KEY = 'billing-key-9999';
const issue = { storeId: 'store', channelKey: 'channel', customerId: 'customer', issueName: '솔리오 카드 등록' };
const opened = (more = {}) => ({ version: 1, ok: true, for: 'join', plan: 'basic', won: 19900, monthly: 19900, until: '2027-01-17', fullUntil: '2026-12-24',
  credits: 100, readerUntil: '', test: true, leftMs: 900000, state: 'ready', card: null, swapped: false, again: '', last: '', termsUrl: 'https://synk.im/shift/solio/', issue, ...more });
const CARD = { for: 'card', won: 0, credits: 0, fullUntil: '' };
const PACK = { for: 'credits', plan: '', won: 30000, monthly: 0, until: '', fullUntil: '', credits: 300 };
const flat = view => JSON.stringify(view);
// 가짜 서버에 답을 준비하지 않은 요청이 가면 끊긴 연결처럼 넘어가 시험이 거짓으로 통과할 수 있다. 그런 요청이 있었으면 그 시험을 실패로 본다.
// 준비한 답은 배열마다 몇 번째까지 썼는지 센다(마지막 답은 거듭 쓴다). 한 번도 쓰지 않은 답이 남았으면 쪽이 물어야 할 것을 묻지 않고 넘어간 것이니 그것도 실패로 본다.
// 시험 중에 답 자리를 새 배열로 바꿔도(replies.look = …) 앞 배열과 새 배열을 따로 센다
const strays = [], prepared = [], served = new Map();
afterEach(() => {
  // 시험이 끝날 때 답 자리에 놓여 있는 배열도 센다(새로 놓고 한 번도 묻지 않은 배열)
  for (const replies of prepared.splice(0)) for (const [op, list] of Object.entries(replies)) if (!served.has(list)) served.set(list, { op, n: 0 });
  const left = [...served].filter(([list, { n }]) => n < list.length).map(([list, { op, n }]) => `${op} ${n}/${list.length}`);
  served.clear();
  assert.deepEqual(strays.splice(0), [], '답을 준비하지 않은 요청');
  assert.deepEqual(left, [], '쓰지 않고 남은 답(쓴 개수/준비한 개수)');
});

test('주소에서 이용표와 카드 등록 결과만 꺼낸다', () => {
  assert.equal(readTicket('#' + TICKET), TICKET);
  for (const bad of ['', '#', '#short', '#' + 'a'.repeat(201), '#' + 'a'.repeat(40) + '<b>']) assert.equal(readTicket(bad), '');
  assert.deepEqual(readReturn(`?try=${TRY}&billingKey=billing-key-1234&transactionType=ISSUE_BILLING_KEY`), { attempt: TRY, key: 'billing-key-1234', code: '', message: '' });
  assert.deepEqual(readReturn('?code=PG&message=no&billingKey=billing-key-1234'), { attempt: '', key: '', code: 'PG', message: 'no' });
  assert.equal(readReturn('?billingKey=%3Cb%3E'), null);
  assert.equal(readReturn(''), null);
});

test('서버 답의 꼴이 어긋나면 결제 화면을 열지 않는다', () => {
  const used = (state, more = {}) => opened({ state, issue: null, leftMs: 0, until: '', fullUntil: '', ...more });
  for (const good of [opened(), opened({ plan: 'ultra' }), opened(CARD), opened(PACK), used('done'), used('declined'), used('later'), used('closed'),
    used('changed'), used('expired'), used('unverified'), opened({ ...CARD, state: 'later', issue: null })]) assert.equal(validOpen(good), true, flat(good));
  for (const bad of [null, {}, opened({ version: 2 }), opened({ for: 'else' }), opened({ plan: 'free' }), opened({ won: -1 }), opened({ won: 1.5 }), opened({ until: '' }),
    opened({ fullUntil: '내일' }), opened({ issue: null }), opened({ issue: { ...issue, channelKey: '' } }), opened({ state: 'else' }), opened({ test: undefined }), opened({ swapped: undefined })]) assert.equal(validOpen(bad), false, flat(bad));
  // 날짜 칸이 글이 아니면(배열 따위) 꼴 검사를 지나지 못하고, 날짜 글로 읽지도 않는다
  for (const bad of [opened({ fullUntil: ['2026-12-24'] }), opened({ readerUntil: ['2026-12-29'] }), opened({ readerUntil: '내일' }),
    used('done', { readerUntil: 7 }), opened({ ...CARD, fullUntil: ['2026-12-24'] })]) assert.equal(validOpen(bad), false, flat(bad));
  assert.equal(validOpen(opened({ readerUntil: '2026-12-29' })), true);
  assert.equal(dayWords(['2026-12-24']), '');
  assert.equal(validResult(says('waiting')), true);
  // 카드를 받았다는 표시는 이름과 끝 네 자리의 꼴일 때만 읽는다
  for (const card of [{ name: '신한카드', last4: '1234' }, { name: '', last4: '' }, null]) assert.equal(validResult(says('waiting', { card })), true, flat(card));
  for (const card of [[], 'x', 1, { name: '신한카드', last4: '12' }, { name: 7, last4: '1234' }, { name: 'x'.repeat(61), last4: '1234' }, { last4: '1234' }]) {
    assert.equal(validResult(says('waiting', { card })), false, flat(card));
  }
  for (const bad of [null, { ok: true }, { version: 1, ok: true }, says('retry'), says(undefined), says('done', { until: '내일' }), says('done', { again: null }), says('done', { ok: false })]) assert.equal(validResult(bad), false, flat(bad));
});

test('보이는 값과 날짜는 모두 서버가 준 것이다', () => {
  const join = viewOf(opened());
  assert.equal(join.price, '19,900원');
  assert.deepEqual(join.sums, [['다음 결제일', '2027년 1월 17일'], ['그 뒤로 매달', '19,900원'], ['오늘 결제', '19,900원']]);
  assert.match(flat(join), /2026년 12월 24일까지/);
  assert.equal(join.note, '');
  const reader = viewOf(opened({ readerUntil: '2026-12-29' }));
  assert.match(reader.note, /2026년 12월 29일까지는 결제하지 않아도/);
  assert.match(viewOf(opened({ plan: 'ultra', readerUntil: '2026-12-29' })).note, /울트라는 오늘부터 요금이 나갑니다/);
  const late = viewOf(opened({ ...CARD, won: 19900 }));
  assert.match(late.button, /19,900원 결제하기/);
  const swap = viewOf(opened({ ...CARD, card: { name: '시험카드', last4: '4321' } }));
  assert.equal(swap.button, '새 카드 등록하기');
  assert.match(flat(swap.rows[0]), /시험카드 4321입니다\. 새 카드가 확인되면 지웁니다/);
  for (const v of [join, late, swap, viewOf(opened(PACK))]) {
    assert.match(flat(v.rows.find(row => row.term === '카드')), /SYNK는 받지 않습니다.*결제할 때 쓰는 열쇠를 암호화해 보관합니다/);
    // 주소만 있으면 누구나 열 수 있으니, 앱에서 직접 연 창에서만 카드를 넣으라고 마지막 줄에 알린다
    assert.match(flat(v.rows.at(-1)), /앱의 「내 가게」에서 직접 여신 창에서만 카드를 넣어 주세요/);
  }
  // 울트라는 할인과 사람 점검도 썼는지 보고 돌려준다(설계 8-6). 기본에는 둘 다 없다
  assert.match(flat(viewOf(opened({ plan: 'ultra' }))), /딸린 크레딧과 할인, 사람 점검을 쓰지 않으셨으면 모두 돌려드립니다.*받으신 할인, 사람 점검 값을 빼고/);
  assert.doesNotMatch(flat(join), /할인|사람 점검/);
  assert.deepEqual(swap.sums.at(-1), ['오늘 결제', '없음']);
  const pack = viewOf(opened(PACK));
  assert.equal(pack.bold, '300개');
  assert.deepEqual(pack.sums, [['매달 나가는 돈', '없음'], ['오늘 결제', '30,000원']]);
  for (const v of [join, reader, late, swap, pack]) assert.doesNotMatch(flat(v), /undefined|NaN|null/);
  assert.equal(dayWords('2027-01-07'), '2027년 1월 7일');
});

test('끝난 자리마다 돈이 나갔는지 분명히 말한다', () => {
  for (const s of ['loading', 'waiting', 'checking', 'slow', 'changed', 'full', 'closed', 'expired', 'unverified', 'unsent', 'lost', 'none', 'offline', 'declined', 'later']) assert.ok(endOf(s, null).title, s);
  for (const s of ['changed', 'full', 'later']) assert.match(endOf(s, opened()).text, /결제하지 않았습니다/);
  // 이미 쓴 창일 수도 있는 자리에서는 결제하지 않았다고 잘라 말하지 않는다
  for (const s of ['closed', 'expired']) assert.match(endOf(s, opened()).text, /이미 결제된 것은 앱에 그대로 보입니다/);
  for (const s of ['declined', 'unverified', 'unsent']) assert.match(endOf(s, opened()).text, /나간 돈은 없습니다.*다시 열/);
  for (const s of ['slow', 'checking', 'lost']) assert.match(endOf(s, null).text, /두 번 나가지는 않습니다/);
  // 서버가 카드를 받은 것을 확인하기 전에는 창을 닫아도 된다고 말하지 않는다
  for (const s of ['checking', 'lost', 'unsent', 'offline']) assert.doesNotMatch(endOf(s, null).text, /닫으셔도/);
  for (const s of ['waiting', 'slow']) assert.match(endOf(s, null).text, /닫으셔도/, s);
  for (const s of ['lost', 'offline']) assert.equal(endOf(s, null).again, '다시 확인');
  assert.equal(endOf('unsent', null).again, '다시 등록하기', '「다시 등록하기」는 남겨 둔 같은 카드가 있으면 그 카드를 다시 보내고, 없을 때만 처음부터 새로 등록한다');
  assert.match(endOf('done', opened()).title, /기본/);
  assert.match(endOf('done', opened(PACK)).title, /300개/);
  assert.match(windowWords('PG', '[PAY_PROCESS_CANCELED] 취소'), /마치지 않으셨습니다/);
  assert.match(windowWords('PG', '한도 초과'), /나간 돈은 없습니다\. \(한도 초과\)/);
  assert.ok(windowWords('PG', '가'.repeat(900)).length < 200);
});

test('카드 바꾸기는 카드가 바뀌었는지와 밀린 요금의 결과를 따로 말한다', () => {
  const late = more => opened({ ...CARD, won: 19900, until: '', swapped: true, ...more });
  const paid = endOf('done', late({ until: '2027-03-31' }));
  assert.match(paid.title, /새 카드로 바꿨습니다/);
  assert.match(paid.text, /밀린 요금도 결제됐습니다\. 다음 결제일은 2027년 3월 31일/);
  assert.doesNotMatch(endOf('done', opened({ ...CARD, until: '', swapped: true })).text, /밀린|다음 결제일/);
  const no = endOf('declined', late({ again: '2027-03-01', last: '2027-03-03' }));
  assert.match(no.title, /밀린 요금이 결제되지 않았습니다/);
  assert.match(no.text, /새 카드로 바꿨지만 이번 결제는 거절됐습니다.*2027년 3월 1일에 이 카드로 다시 결제합니다.*2027년 3월 3일까지 결제되지 않으면/);
  assert.doesNotMatch(endOf('declined', late({ last: '2027-03-03' })).text, /다시 결제합니다/, '남은 차례가 없으면 다시 거둔다고 하지 않는다');
  const later = endOf('later', late({ again: '2027-03-01', last: '2027-03-03' }));
  assert.match(later.title, /새 카드로 바꿨습니다/);
  assert.match(later.text, /2027년 3월 1일에 이 카드로 다시 결제합니다/);
  assert.match(endOf('closed', late()).title, /새 카드로 바꿨습니다/);
  const not = endOf('later', opened(CARD));
  assert.match(not.title + not.text, /바꾸지 못합니다.*바뀐 것은 없습니다/, '바꾸지 못했으면 바꿨다고 하지 않는다');
  // 열어 둔 시간이 지나 표를 열지 못했어도(open 없음) 서버가 카드를 바꿨다고 하면 카드 바꾸기로 말한다
  const told = { swapped: true, until: '', again: '2027-03-01', last: '2027-03-03' };
  assert.match(endOf('later', told).title, /새 카드로 바꿨습니다/);
  assert.match(endOf('declined', told).text, /새 카드로 바꿨지만.*2027년 3월 1일에 이 카드로 다시/);
  const swappedDone = endOf('done', { ...told, until: '2027-03-31' });
  assert.match(swappedDone.title + swappedDone.text, /새 카드로 바꿨습니다.*다음 결제일은 2027년 3월 31일/);
  assert.doesNotMatch(endOf('later', { ...told, swapped: false }).title, /바꿨/);
});

// 쪽 HTML에서 id가 있는 요소마다 처음 속성(hidden, disabled)과 id가 있는 조상을 읽는다.
// id가 없는 조상은 쪽이 찾아 다시 보이게 할 수 없으니, 그런 조상이 처음부터 숨어 있으면 그 안의 요소는 끝내 누를 수 없다(buried)
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const TREE = (() => {
  const tree = {}, stack = [];
  for (const [, close, tag, attrs] of html.slice(html.indexOf('<body')).matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
    if (close) {
      while (stack.length && stack.pop().tag !== tag);
      continue;
    }
    const id = / id="([\w-]+)"/.exec(attrs)?.[1], has = name => new RegExp(`\\s${name}(?=[\\s=]|$)`).test(attrs);
    if (id) tree[id] = { hidden: has('hidden'), disabled: has('disabled'), up: stack.map(s => s.id).filter(Boolean), buried: stack.some(s => !s.id && s.hidden) };
    if (!VOID.has(tag)) stack.push({ tag, id, hidden: has('hidden') });
  }
  return tree;
})();

/* 쪽 하나를 흉내 낸 문서에서 돌린다. 기다림은 바로 지나가게 하고(manual이면 advance로 시계를 옮길 때만 돈다), 서버와 카드 창이 주는 답만 바꾼다.
   요소는 쪽 HTML의 처음 속성대로 숨거나 잠긴 채 시작하고, 사람이 누를 수 없는 요소(잠겼거나 자신이나 조상이 숨은 것)는 눌러도 아무 일이 없다.
   force를 주면 그래도 쪽이 스스로 막는지 본다 */
async function page({ hash = '#' + TICKET, search = '', href = '', replies, issued = [{ billingKey: 'billing-key-0001' }], kept = null, blocked = false, late = false, cost = {}, manual = false }) {
  const calls = [], windows = [], box = new Map(kept ? [['solio-plan-ticket', JSON.stringify(kept)]] : []), seen = [], heard = {}, timers = [];
  const from = 1_800_000_000_000;
  let clock = from, tries = 0;
  prepared.push(replies);
  for (const [op, list] of Object.entries(replies)) if (!served.has(list)) served.set(list, { op, n: 0 });
  const el = (id = '') => {
    const on = {}, at = TREE[id];
    const node = { hidden: !!at?.hidden, textContent: '', dataset: {}, disabled: !!at?.disabled, checked: false, children: [], focus() {}, append(...kids) { this.children.push(...kids); },
      replaceChildren(...kids) { this.children = kids; }, setAttribute() {}, addEventListener(type, run) { on[type] = run; },
      usable: () => !node.disabled && !node.hidden && !at?.buried && (at?.up ?? []).every(up => !ids[up].hidden),
      fire: (type, force = false) => force || node.usable() ? on[type]?.() : undefined };
    return node;
  };
  const ids = Object.fromEntries([...html.matchAll(/ id="([\w-]+)"/g)].map(m => [m[1], el(m[1])]));
  const document = { title: '', getElementById: id => ids[id] ?? null, createElement: () => el(), head: el() };
  // 걸려 있는 타이머 가운데 만료 시각(to까지)이 가장 이른 것을 하나 돌린다. 시계는 더하지 않고 그 만료 시각으로 옮긴다
  const runNext = (to = Infinity) => {
    const next = timers.filter(t => !t.off && t.at <= to).sort((a, b) => a.at - b.at)[0];
    if (!next) return false;
    next.off = true;
    clock = Math.max(clock, next.at);
    next.run();
    return true;
  };
  // 주소는 URL 하나에 묶어 hash, search, pathname, href가 함께 바뀌고, history.replaceState도 브라우저처럼 그 주소를 바꾼다
  let address = new URL(href || 'https://synk.im/shift/solio/plan/' + search + hash);
  const window = {
    location: {
      get href() { return address.href; }, set href(to) { address = new URL(to, address); },
      get hash() { return address.hash; }, set hash(to) { address.hash = to; },
      get search() { return address.search; }, set search(to) { address.search = to; },
      get pathname() { return address.pathname; }, set pathname(to) { address.pathname = to; },
      get hostname() { return address.hostname; }, get origin() { return address.origin; },
      reload: () => { window.reloads = (window.reloads || 0) + 1; },
    },
    history: { replaceState: (state, title, to) => { address = new URL(to, address); } },
    addEventListener: (type, run) => { heard[type] = run; },
    sessionStorage: { getItem: k => box.get(k) ?? null, setItem: (k, v) => { if (blocked) throw Error('blocked'); box.set(k, v); }, removeItem: k => box.delete(k) },
    // 시도 번호는 처음에 TRY, 그 뒤로는 누를 때마다 다른 번호다
    crypto: { randomUUID: () => tries++ ? TRY.slice(0, -4) + String(tries).padStart(4, '0') : TRY },
    // 타이머는 바로 지나가되 지운 타이머는 돌지 않는다(결제사 스크립트의 15초 상한을 시험할 수 있게). 여럿이 걸려 있으면 만료 시각이 이른 것부터 하나씩 돈다.
    // manual이면 advance가 시계를 그 시각까지 옮길 때 돈다
    setTimeout: (run, ms) => {
      const timer = { off: false, at: clock + ms, run };
      timers.push(timer);
      if (!manual) setImmediate(() => runNext());
      return timer;
    },
    clearTimeout: timer => { if (timer) timer.off = true; },
    // 요청마다 기다리는 상한을 보이게 한다. 드는 시간(cost)이 상한을 넘으면 상한만큼 지난 뒤 끊긴다
    // [1218d 카본 M3] 실제 브라우저처럼 0 이상의 유한한 수만 받는다(음수, NaN, 무한은 바로 TypeError). 0이면 기다리지 않고 바로 끊긴다
    AbortSignal: { timeout: ms => { if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) throw new TypeError('timeout'); return { ms }; } },
    fetch: async (url, options) => {
      // 실제 서버가 받는 주소(…/api/store/solio-plan/<할 일>)로 POST한 요청에만 답한다. 주소나 방법이 어긋나면 서버에 닿지 못하니 답을 준비하지 않은 요청으로 본다
      const op = /^https:\/\/workspace\.synk\.im\/api\/store\/solio-plan\/([\w-]+)$/.exec(url)?.[1], body = JSON.parse(options.body);
      // [1218d 카본 M4] 본문 종류가 JSON이 아니면 서버가 본문을 읽지 못한다(헤더가 빠지면 브라우저는 text/plain으로 보낸다)
      const type = new Headers(options.headers ?? {}).get('content-type') ?? '';
      const list = String(options.method).toUpperCase() === 'POST' && /^application\/json\s*(;|$)/i.test(type) && replies[op];
      if (!list) { strays.push(`${options.method} ${url} ${type}`); throw Error('no reply'); }
      // 배열은 그대로 두고 몇 번째 답까지 썼는지만 센다. 마지막 답은 거듭 쓴다
      const count = served.get(list) ?? { op, n: 0 }, reply = list[Math.min(count.n, list.length - 1)];
      count.n += 1;
      served.set(list, count);
      // 요청이 닿는 그 순간 이 창에 남아 있던 기억과 화면의 글도 함께 적는다(남기기와 보내기의 순서, 그때 보이던 안내와 결제 칸의 한 줄을 본다)
      calls.push({ url, op, body, options, at: clock - from, kept: JSON.parse(box.get('solio-plan-ticket') ?? 'null'), text: ids['end-text'].textContent, say: ids.say.textContent });
      seen.push(ids.end.dataset.state);
      const spend = cost[op] || 0, limit = options.signal?.ms ?? Infinity;
      clock += Math.min(spend, limit);
      if (spend > limit || limit === 0) throw Error('timeout');
      if (reply === 'lost') throw Error('network');
      // 답을 기다리는 동안 창을 새로 고친 때를 보려고 끝내 답하지 않는다
      if (reply === 'hold') return new Promise(() => {});
      // 실제 응답처럼 상태를 먼저 정하고, 200번대일 때만 성공으로 본다. 답에 적은 status는 HTTP 상태로만 쓰고 본문에서는 뺀다(본문만 보고 성공으로 읽는 쪽을 잡는다)
      const { status = 200, ...data } = reply;
      return { status, ok: status >= 200 && status < 300, json: async () => data };
    },
  };
  const portone = { requestIssueBillingKey: async q => { windows.push(q); window.stored = box.get('solio-plan-ticket'); return issued.length > 1 ? issued.shift() : issued[0]; } };
  if (!late) window.PortOne = portone;
  await start({ window, document, now: () => clock });
  // 사람처럼 동의 칸을 누를 수 있을 때만 누르고, 결제 단추를 누른다
  const pay = async () => {
    if (ids.agree.usable()) { ids.agree.checked = true; ids.agree.fire('change'); }
    await ids.go.fire('click');
  };
  // manual일 때 시계를 ms만큼 옮기며, 그사이 시각이 된 타이머를 차례로 돌린다
  const advance = async ms => {
    const to = clock + ms;
    while (runNext(to)) await new Promise(resolve => setImmediate(resolve));
    clock = to;
    await new Promise(resolve => setImmediate(resolve));
  };
  return { ids, calls, windows, window, box, pay, seen, portone, head: document.head, took: () => clock - from, pass: ms => { clock += ms; }, advance, fire: type => heard[type]?.(),
    sent: () => calls.filter(c => c.op === 'card').map(c => c.body.key),
    // 카드를 보낸 요청의 내용 전체. 키만 보는 sent()와 달리 어느 표로 보냈는지까지 본다
    cards: () => calls.filter(c => c.op === 'card').map(c => c.body) };
}
const open = more => [opened(more)], says = (state, more = {}) => ({ version: 1, ok: true, state, card: null, swapped: false, until: '', again: '', last: '', ...more });
// 서버가 카드를 받아 결제를 시작한 뒤의 기다림. 결제사에 카드를 확인하는 동안의 기다림(카드 없음)과 다르다
const SHOWN = { name: '신한카드', last4: '1234' }, paying = () => says('waiting', { card: SHOWN });
// 이용표(따로 주지 않으면 TICKET)로 카드를 보낸 요청의 내용
const posted = (key, ticket = TICKET) => ({ version: 1, ticket, key });

test('카드를 받았다는 표시의 꼴이 틀리면 창을 닫아도 된다고 하지 않고 다시 묻는다', async () => {
  const p = await page({ replies: { open: open(), card: [says('waiting')], look: [says('waiting', { card: [] }), paying(), says('done', { until: '2027-01-18' })] } });
  await p.pay();
  assert.deepEqual(p.calls.map(c => c.op), ['open', 'card', 'look', 'look', 'look']);
  // 꼴이 틀린 답 뒤에도 「확인하는 중」 그대로 다시 묻고, 카드가 실린 답이 온 뒤에야 「받았다」로 바꾼다
  assert.deepEqual(p.seen.slice(3), ['checking', 'waiting']);
  assert.equal(p.ids.end.dataset.state, 'done');
});

test('동의하고 누르면 카드 창의 결과만 SYNK 서버로 간다', async () => {
  const p = await page({ replies: { open: open(), card: [says('done', { until: '2027-01-18' })] } });
  assert.equal(p.ids.pay.hidden, false);
  // 동의 전에는 단추가 잠겨 있고, 눌린다 해도 쪽이 스스로 막는다
  assert.deepEqual([p.ids.go.usable(), p.ids.agree.usable()], [false, true]);
  await p.ids.go.fire('click');
  await p.ids.go.fire('click', true);
  assert.equal(p.windows.length, 0, '동의 전에는 카드 창을 열지 않는다');
  // 사람이 하듯 동의 칸을 누르면 결제 단추가 보이고 풀린 뒤에 누른다
  p.ids.agree.checked = true;
  p.ids.agree.fire('change');
  assert.equal(p.ids.go.usable(), true, '동의하면 결제 단추를 누를 수 있다');
  await p.ids.go.fire('click');
  assert.deepEqual(p.windows, [{ storeId: 'store', channelKey: 'channel', billingKeyMethod: 'CARD', issueName: '솔리오 카드 등록', customer: { customerId: 'customer' }, redirectUrl: 'https://synk.im/shift/solio/plan/?try=' + TRY }]);
  assert.deepEqual(JSON.parse(p.window.stored), { ticket: TICKET, attempt: TRY, key: '' }, '카드 창을 열기 전에 이 시도를 적어 둔다');
  assert.deepEqual(p.calls.map(c => [c.url, c.body]), [
    ['https://workspace.synk.im/api/store/solio-plan/open', { version: 1, ticket: TICKET }],
    ['https://workspace.synk.im/api/store/solio-plan/card', { version: 1, ticket: TICKET, key: 'billing-key-0001' }],
  ]);
  for (const c of p.calls) assert.deepEqual([c.options.credentials, c.options.redirect, c.options.referrerPolicy], ['omit', 'error', 'no-referrer']);
  assert.equal(p.ids.end.dataset.state, 'done');
  assert.match(p.ids['end-text'].textContent, /다음 결제일은 2027년 1월 18일/, '처음 본 예상 날짜가 아니라 서버가 정한 날짜를 보인다');
  assert.equal(p.window.location.href, 'https://synk.im/shift/solio/plan/', '이용표가 주소에 남지 않는다');
  assert.equal(p.box.size, 0, '끝난 이용표는 잊는다');
});

test('거절된 이용표는 닫고 앱에서 다시 열게 하며, 이미 거절된 표를 다시 열어도 카드 창을 띄우지 않는다', async () => {
  const p = await page({ replies: { open: open(), card: [says('declined')] } });
  await p.pay();
  assert.equal(p.ids.end.dataset.state, 'declined');
  assert.match(p.ids['end-text'].textContent, /나간 돈은 없습니다/);
  assert.deepEqual(p.sent(), ['billing-key-0001']);
  assert.equal(p.box.size, 0, '닫힌 이용표는 잊는다');
  const again = await page({ replies: { open: open({ state: 'declined', issue: null, leftMs: 0 }) } });
  assert.equal(again.ids.end.dataset.state, 'declined');
  await again.pay();
  assert.equal(again.windows.length, 0);
  const swap = await page({ replies: { open: open({ ...CARD, won: 19900 }), card: [says('declined', { swapped: true, again: '2027-03-01', last: '2027-03-03' })] } });
  await swap.pay();
  assert.equal(swap.ids.end.dataset.state, 'declined');
  assert.match(swap.ids['end-text'].textContent, /새 카드로 바꿨지만.*2027년 3월 1일에 이 카드로 다시/);
  const undated = await page({ replies: { open: open(), card: [says('done')] } });
  await undated.pay();
  assert.doesNotMatch(undated.ids['end-text'].textContent, /다음 결제일/, '정해진 날짜를 받지 못했으면 날짜를 말하지 않는다');
});

test('확인하지 못한 카드가 오면 이용표를 닫고 앱에서 다시 열게 한다', async () => {
  const p = await page({ replies: { open: open(), card: [says('unverified')] } });
  await p.pay();
  assert.equal(p.ids.end.dataset.state, 'unverified');
  assert.match(p.ids['end-text'].textContent, /나간 돈은 없습니다.*앱의 「내 가게」에서 다시 열어/);
  assert.equal(p.ids.pay.hidden, true, '같은 이용표로 다른 카드를 받지 않는다');
  assert.equal(p.box.size, 0);
});

test('보낸 답을 잃으면 결과를 먼저 묻고, 서버가 모르는 카드만 다시 보낸다', async () => {
  const p = await page({ replies: { open: open(), card: ['lost', says('done')], look: [says('ready')] } });
  await p.pay();
  assert.deepEqual(p.calls.map(c => c.op), ['open', 'card', 'look', 'card']);
  // 다시 보내는 카드도 키만 보지 않고 처음과 같은 표, 같은 판으로 갔는지까지 본다
  assert.deepEqual(p.cards(), [posted('billing-key-0001'), posted('billing-key-0001')]);
  const never = await page({ replies: { open: open(), card: ['lost'], look: [says('ready')] } });
  await never.pay();
  assert.deepEqual(never.cards(), Array(4).fill(posted('billing-key-0001')));
  // 결제사가 잠깐 답하지 못하는 동안 곧바로 거듭 보내지 않고, 앞 카드의 답이 온 뒤 3초, 15초, 45초를 두고 다시 보낸다
  assert.deepEqual(never.calls.filter(c => c.op === 'card').map(c => c.at), [0, 3000, 18000, 63000]);
  // 마지막 카드의 답도 잃었으니 멈추기 전에 결과를 한 번 더 묻는다. 그 요청으로 결제가 시작됐을 수도 있다
  assert.deepEqual(never.calls.slice(-2).map(c => [c.op, c.at]), [['card', 63000], ['look', 66000]]);
  assert.equal(never.ids.end.dataset.state, 'unsent');
  assert.match(never.ids['end-text'].textContent, /나간 돈은 없습니다/);
  assert.equal(never.windows.length, 1);
  // 그 물음에 결제가 시작됐거나 끝났다고 들으면 나간 돈이 없다고 하지 않는다(그 앞의 스물한 번은 준비라고 답한다)
  for (const [told, state] of [[paying(), 'slow'], [says('done', { until: '2027-01-18' }), 'done']]) {
    const q = await page({ replies: { open: open(), card: ['lost'], look: [...Array(21).fill(says('ready')), told] } });
    await q.pay();
    assert.deepEqual([q.sent().length, q.ids.end.dataset.state], [4, state]);
    assert.doesNotMatch(q.ids['end-text'].textContent, /나간 돈은 없습니다/, state);
  }
  // 멈춘 뒤에도 카드를 지우지 않는다(서버는 이 표로 처음 받은 그 카드만 이어서 받는다). 멈춘 것도 함께 적는다
  const left = JSON.parse(never.box.get('solio-plan-ticket'));
  assert.deepEqual(left, { ticket: TICKET, attempt: TRY, key: 'billing-key-0001', stop: true });
  await never.ids.again.fire('click');
  assert.deepEqual([never.windows.length, never.cards(), never.ids.end.dataset.state], [1, Array(8).fill(posted('billing-key-0001')), 'unsent'],
    '「다시 등록하기」는 카드 창을 다시 열지 않고 같은 카드를 같은 표로 다시 보낸다');
  assert.deepEqual(never.calls.filter(c => c.op === 'card').slice(4).map(c => c.at), [66000, 69000, 84000, 129000]);
  // 다시 보내기 한도에 닿은 바로 뒤에 눌러도, 앞 카드의 답이 온 때부터 첫 틈(3초)을 띄우고 보낸다
  const quick = await page({ replies: { open: open(), card: [says('ready')], look: [says('ready')] } });
  await quick.pay();
  assert.equal(quick.ids.end.dataset.state, 'unsent');
  const fourth = quick.calls.filter(c => c.op === 'card').at(-1).at;
  quick.pass(100);
  await quick.ids.again.fire('click');
  assert.equal(quick.calls.filter(c => c.op === 'card')[4].at - fourth, 3000);
  // 멈춘 창을 새로 고쳐도 표가 아직 카드를 받을 수 있으면 저절로 보내지 않는다. 「다시 등록하기」를 누르셔야 같은 카드를 보낸다
  const stopped = await page({ hash: '', kept: left, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([stopped.sent(), stopped.ids.end.dataset.state, stopped.windows.length], [[], 'unsent', 0]);
  assert.equal(JSON.parse(stopped.box.get('solio-plan-ticket')).stop, true, '새로 고쳐도 멈춘 것을 잊지 않는다');
  await stopped.ids.again.fire('click');
  assert.deepEqual([stopped.cards(), stopped.ids.end.dataset.state, stopped.windows.length, stopped.box.size], [[posted('billing-key-0001')], 'done', 0, 0]);
  // 서버는 카드를 받아 본 표를 새로 연 쪽에 닫힘으로 답하지만 같은 카드는 아직 받는다. 그러니 멈춘 카드는 닫힘을 봐도 저절로 보내지 않고 카드를 들고 다시 물어
  // 그 카드를 아직 받는 표면 멈춘 화면으로 둔다([1218e 카본 A2]). 정말 끝난 표에만 보내 지울 목록에 넣게 한다
  const reloaded = await page({ hash: '', kept: left, replies: { open: open({ state: 'closed', issue: null, leftMs: 0 }), look: [says('ready')] } });
  assert.deepEqual([reloaded.sent(), reloaded.ids.end.dataset.state, reloaded.windows.length], [[], 'unsent', 0]);
  // 결과를 모르는 채 멈춘 뒤의 「다시 확인」은 묻기만 한다. 그때 서버가 카드를 받지 못했다고 해도 다시 보내지 않는다
  const replies = { open: open(), card: ['lost'], look: ['lost'] };
  const asked = await page({ replies });
  await asked.pay();
  assert.equal(asked.ids.end.dataset.state, 'lost');
  replies.look = [says('ready')];
  await asked.ids.again.fire('click');
  assert.deepEqual([asked.sent().length, asked.ids.end.dataset.state], [1, 'unsent']);
  assert.equal(asked.ids.again.textContent, '다시 등록하기', '단추는 하는 일을 그대로 말한다');
  assert.equal(JSON.parse(asked.box.get('solio-plan-ticket')).key, 'billing-key-0001', '「다시 등록하기」가 보낼 카드는 남긴다');
  // 한참 뒤에 「다시 등록하기」를 눌러도 앞 시도의 끝 시각에 걸리지 않고 같은 카드를 보낸다
  const retry = await page({ replies: { open: open(), card: [...Array(4).fill('lost'), says('done')], look: [says('ready')] },
    issued: [{ billingKey: 'billing-key-0001' }, { billingKey: 'billing-key-0002' }] });
  await retry.pay();
  assert.equal(retry.ids.end.dataset.state, 'unsent');
  retry.pass(700000);
  await retry.ids.again.fire('click');
  assert.deepEqual([retry.windows.length, retry.cards(), retry.ids.end.dataset.state, retry.box.size], [1, Array(5).fill(posted('billing-key-0001')), 'done', 0]);
  const slow = await page({ replies: { open: open(), card: [paying()], look: [paying()] } });
  await slow.pay();
  assert.equal(slow.ids.end.dataset.state, 'slow', '열 분이 지나면 기다리기를 멈춘다');
});

test('서버가 카드를 받은 것을 확인하기 전에는 창을 닫아도 된다고 하지 않는다', async () => {
  const p = await page({ replies: { open: open(), card: ['lost'], look: ['lost'] } });
  await p.pay();
  assert.equal(p.ids.end.dataset.state, 'lost');
  assert.ok(p.seen.includes('checking') && !p.seen.includes('waiting'));
  assert.equal(p.ids.again.hidden, false);
  const heard = await page({ replies: { open: open(), card: ['lost'], look: ['lost', paying(), 'lost', says('done', { until: '2027-01-17' })] } });
  await heard.pay();
  // 물음마다 그때의 화면. 카드가 실린 답을 들은 뒤로는 그다음 물음이 끊겨도 「확인하는 중」으로 돌아가지 않는다
  assert.deepEqual(heard.seen.slice(2), ['checking', 'checking', 'waiting', 'waiting']);
  assert.equal(heard.ids.end.dataset.state, 'done');
});

test('모르는 답은 결과로 치지 않고 다시 물으며, 다시 보내도 처음 정한 열 분을 넘기지 않는다', async () => {
  // 꼴이 틀린 답(카드를 보낸 답, 첫 결과 묻기의 답)은 결과로 치지 않고 다시 물어, 그 뒤의 바른 답을 보인다
  const odd = await page({ replies: { open: open(), card: [{ ok: true }], look: [{ ok: true, version: 1, state: 'else' }, says('declined')] } });
  await odd.pay();
  assert.deepEqual([odd.calls.map(c => c.op), odd.ids.end.dataset.state], [['open', 'card', 'look', 'look'], 'declined']);
  // 성공이 아닌 HTTP 상태(500)로 온 답은 본문이 마침의 꼴이어도(본문에는 status가 없다) 결과로 치지 않고 다시 묻는다. 성공 상태(200)를 밝힌 답은 그대로 읽는다
  const coded = await page({ replies: { open: open({ status: 200 }), card: [says('done', { status: 500 })], look: [says('declined', { status: 200 })] } });
  await coded.pay();
  assert.deepEqual([coded.calls.map(c => c.op), coded.ids.end.dataset.state], [['open', 'card', 'look'], 'declined']);
  // 서버가 카드를 결제사에 확인하는 동안(카드 없는 기다림)이 길다가 준비로 돌아오면 같은 카드를 다시 보낸다. 결제를 시작한 기다림을 들은 뒤에는 열 분에 멈춘다
  const looks = [...Array(179).fill(says('waiting')), says('ready'), paying()];
  const long = await page({ replies: { open: open(), card: ['lost', paying()], look: looks } });
  await long.pay();
  assert.equal(long.sent().length, 2);
  assert.equal(long.ids.end.dataset.state, 'slow');
  assert.ok(long.took() <= 600000, String(long.took()));
  // 카드 없는 기다림을 듣는 동안(그 뒤 준비를 듣고 다시 보낼 때까지)은 「확인하는 중」 그대로 두고 남겨 둔 카드도 지우지 않는다.
  // 카드가 실린 답을 들은 뒤에야 닫아도 된다고 하고 남겨 둔 카드를 지운다(요청마다 그 순간의 화면, 남은 카드, 닫아도 된다는 말이 있었는지)
  const moments = long.calls.map((c, i) => [c.op, long.seen[i], c.kept.key, /닫으셔도/.test(c.text)]);
  assert.deepEqual(moments.slice(2, 183), [...Array(180).fill(['look', 'checking', 'billing-key-0001', false]), ['card', 'checking', 'billing-key-0001', false]]);
  assert.ok(moments.length > 183 && moments.slice(183).every(m => flat(m) === flat(['look', 'waiting', '', true])), flat(moments.slice(183, 185)));
  // 첫 요청이 1초 걸려 묻는 때가 밀려도 마지막 쉼이 끝 시각을 넘기지 않는다
  const offset = await page({ replies: { open: open(), card: [paying()], look: [paying()] }, cost: { card: 1000 } });
  await offset.pay();
  assert.deepEqual([offset.ids.end.dataset.state, offset.took()], ['slow', 600000]);
  // 끝 시각에 가까워 다시 보내는 요청은 남은 시간만큼만 기다린다. 요청이 오래 걸려도 열 분을 넘기지 않는다
  const close = [...Array(153).fill(says('waiting')), says('ready')];
  const tight = await page({ replies: { open: open(), card: ['lost', paying()], look: close }, cost: { card: 80000 } });
  await tight.pay();
  const limits = tight.calls.filter(c => c.op === 'card').map(c => c.options.signal.ms);
  assert.equal(limits[0], 90000);
  // [1218d 카본 M3] 남은 시간으로 셈한 상한도 0보다 크다(0이면 보내자마자 끊긴다)
  assert.ok(limits.every(ms => ms > 0), String(limits));
  assert.ok(limits[1] < 90000 && limits[1] <= 600000 - 542000, String(limits[1]));
  // 다시 보낸 카드의 답도 끊겨 서버가 카드를 받았다는 말을 끝내 듣지 못했으니, 닫아도 된다고 하지 않고 결과를 모른다고 멈춘다
  assert.equal(tight.ids.end.dataset.state, 'lost');
  assert.ok(tight.took() <= 600000, String(tight.took()));
  assert.ok(tight.calls.filter(c => c.op === 'look').every(c => c.options.signal.ms > 0 && c.options.signal.ms <= 15000));
});

test('그만둔 카드 창, 지난 이용표, 값이 바뀐 때에는 돈이 나가지 않는다', async () => {
  const stop = await page({ replies: { open: open(), look: [says('ready')] }, issued: [{ code: 'PG', message: '사용자가 취소했습니다' }] });
  await stop.pay();
  assert.equal(stop.sent().length, 0);
  assert.equal(stop.ids.go.disabled, false, '바로 다시 누를 수 있다');
  const late = await page({ replies: { open: open({ leftMs: 1000 }) } });
  late.pass(1000);
  await late.pay();
  assert.equal(late.windows.length, 0);
  assert.equal(late.ids.end.dataset.state, 'expired');
  const changed = await page({ replies: { open: open(), card: [says('changed')] } });
  await changed.pay();
  assert.equal(changed.ids.end.dataset.state, 'changed');
  const gone = await page({ replies: { open: [{ status: 403 }] } });
  assert.equal(gone.ids.end.dataset.state, 'expired');
  const none = await page({ hash: '', replies: {} });
  assert.equal(none.ids.end.dataset.state, 'none');
  assert.equal(none.calls.length, 0);
  const odd = await page({ replies: { open: open({ plan: 'else' }) } });
  assert.equal(odd.ids.end.dataset.state, 'offline');
});

test('휴대폰에서 결제사 화면에 다녀오면 이 창에서 연 그 시도일 때만 이어서 한다', async () => {
  const kept = { ticket: TICKET, attempt: TRY }, search = `?try=${TRY}&billingKey=${KEY}`;
  const p = await page({ hash: '', search, kept, replies: { open: open(), card: [says('done')] } });
  // 키만 보지 않고 이 창에 남긴 그 표로 보냈는지까지 본다
  assert.deepEqual(p.cards(), [posted(KEY)]);
  assert.equal(p.ids.end.dataset.state, 'done');
  assert.equal(p.window.location.href, 'https://synk.im/shift/solio/plan/', '받아 온 카드와 시도 표시가 주소에 남지 않는다');
  const stop = await page({ hash: '', search: `?try=${TRY}&code=PG&message=cancel`, kept, replies: { open: open() } });
  assert.match(stop.ids.say.textContent, /마치지 않으셨습니다/);
  assert.equal(JSON.parse(stop.box.get('solio-plan-ticket')).attempt, '', '시도는 한 번만 쓴다');
  // 다른 때 등록한 카드가 새 이용표, 다른 시도, 시도 없는 창에 섞여 와도 보내지 않는다
  for (const other of [
    { hash: '#' + 'b'.repeat(43), search, kept },
    { hash: '', search: `?try=${TRY.replace(/1/g, '9')}&billingKey=${KEY}`, kept },
    { hash: '', search: `?billingKey=${KEY}`, kept },
    { hash: '', search, kept: { ticket: TICKET, attempt: '' } },
    { hash: '#' + TICKET, search },
  ]) {
    const q = await page({ ...other, replies: { open: open() } });
    assert.deepEqual([q.sent(), q.ids.pay.hidden, q.ids.agree.checked], [[], false, false], flat(other));
    assert.equal(/확인하지 못했습니다/.test(q.ids.say.textContent), !other.hash, flat(other));
    // 다른 시도의 결과로는 그 결제가 됐는지 알 수 없으니 나간 돈이 없다고 말하지 않는다
    assert.doesNotMatch(q.ids.say.textContent, /나간 돈은 없습니다/, flat(other));
    if (!other.hash) assert.match(q.ids.say.textContent, /이미 결제된 것은 앱에 그대로 보입니다/, flat(other));
    // 주소에 이용표가 있으면 그 표로, 없으면 이 창에 남긴 표로 열고, 이 창의 기억도 그 표의 것으로 둔다
    const ticket = other.hash ? other.hash.slice(1) : TICKET;
    assert.deepEqual([q.calls.map(c => c.body.ticket), JSON.parse(q.box.get('solio-plan-ticket')).ticket], [[ticket], ticket], flat(other));
  }
  // 주소에 꼴이 틀린 이용표가 붙어 오면 이 창에 남은 앞의 표로 열지 않는다
  const short = await page({ hash: '#short', kept: { ticket: TICKET, attempt: '' }, replies: {} });
  assert.deepEqual([short.calls.length, short.ids.end.dataset.state, short.box.size], [0, 'none', 0], '새로 고쳐도 앞의 표로 열지 않게 지운다');
  // 다녀오는 사이 표가 끝났으면(시간이 지났거나, 닫혔거나, 같은 표를 연 다른 창에서 먼저 마쳤거나, 결제를 잠시 멈췄거나) 결제하지 않고,
  // 받아 온 카드를 서버가 지우도록 보낸다. 다른 창의 결과를 이 카드의 결과처럼 보이지 않는다
  const used = state => open({ state, issue: null, leftMs: 0 });
  for (const [opened, answer] of [[[{ status: 403 }], 'expired'], [used('expired'), 'expired'], [used('closed'), 'closed'], [used('done'), 'closed'],
    [used('waiting'), 'closed'], [used('declined'), 'closed'], [used('unverified'), 'closed'], [used('later'), 'later'], [used('full'), 'full'], [used('changed'), 'changed']]) {
    const q = await page({ hash: '', search, kept, replies: { open: opened, card: [says(answer)] } });
    assert.deepEqual([q.cards(), q.ids.end.dataset.state, q.windows.length, q.box.size], [[posted(KEY)], answer, 0, 0], flat(opened));
  }
  // 표를 여는 연결이 끊겼으면 받아 온 카드를 남겨 두었다가, 「다시 확인」으로 표를 다시 연 뒤에 보낸다
  const cut = await page({ hash: '', search, kept, replies: { open: ['lost', opened()], card: [says('done')] } });
  assert.deepEqual([cut.sent(), cut.ids.end.dataset.state], [[], 'offline']);
  await cut.ids.again.fire('click');
  assert.deepEqual([cut.cards(), cut.ids.end.dataset.state, cut.windows.length], [[posted(KEY)], 'done', 0]);
  assert.match(cut.ids['end-title'].textContent, /이제 솔리오 기본입니다/);
  // 표를 여는 연결이 끊긴 채 창을 새로 고쳐도, 이 창에 남겨 둔 받아 온 카드를 보낸다. 서버가 받은 뒤에는 남기지 않는다
  const torn = await page({ hash: '', search, kept, replies: { open: ['lost'] } });
  const left = JSON.parse(torn.box.get('solio-plan-ticket'));
  assert.deepEqual([torn.sent(), torn.ids.end.dataset.state, left], [[], 'offline', { ticket: TICKET, attempt: TRY, key: KEY }]);
  const reloaded = await page({ hash: '', kept: left, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([reloaded.cards(), reloaded.ids.end.dataset.state, reloaded.box.size, reloaded.windows.length], [[posted(KEY)], 'done', 0, 0]);
  const waited = await page({ hash: '', kept: left, replies: { open: open(), card: [paying()], look: ['lost'] } });
  assert.deepEqual([waited.cards(), waited.ids.end.dataset.state, JSON.parse(waited.box.get('solio-plan-ticket'))],
    [[posted(KEY)], 'slow', { ticket: TICKET, attempt: '', key: '' }]);
  // 다른 표로 연 창에는 남겨 둔 카드를 보내지 않고 그 카드를 지운다. 이어서 새 카드를 등록하면 새 표로 새 카드만 보낸다
  const B = 'b'.repeat(43);
  const other = await page({ hash: '#' + B, kept: left, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([other.sent(), other.ids.pay.hidden, other.calls.map(c => c.body.ticket)], [[], false, [B]]);
  assert.deepEqual(JSON.parse(other.box.get('solio-plan-ticket')), { ticket: B, attempt: '', key: '' });
  await other.pay();
  assert.deepEqual([other.calls.filter(c => c.op === 'card').map(c => c.body), other.ids.end.dataset.state],
    [[{ version: 1, ticket: B, key: 'billing-key-0001' }], 'done']);
});

test('빈 # 주소, 다른 시도의 결과, 결제사 화면에서 뒤로 돌아온 창은 남겨 둔 표와 시도, 카드를 잘못 쓰거나 지우지 않는다', async () => {
  const left = { ticket: TICKET, attempt: TRY, key: KEY }, OTHER = TRY.replace(/1/g, '9');
  // 이 창에 남은 기억(표, 시도, 카드)
  const memory = q => { const v = JSON.parse(q.box.get('solio-plan-ticket')); return [v.ticket, v.attempt, v.key || '']; };
  // 이용표 자리가 빈 주소(#)로 열면 앞의 표로 열지 않고 남겨 둔 카드도 보내지 않는다. 새로 고쳐도 그 표로 열지 않게 지운다
  const empty = await page({ hash: '', href: 'https://synk.im/shift/solio/plan/#', kept: left, replies: {} });
  assert.deepEqual([empty.calls.length, empty.ids.end.dataset.state, empty.box.size], [0, 'none', 0]);
  // 보내지 못한 카드를 남겨 둔 창에 다른 시도의 결과가 와도 그 카드를 보낸다
  const mixed = await page({ hash: '', search: `?try=${OTHER}&code=PG&message=cancel`, kept: left, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([mixed.cards(), mixed.ids.end.dataset.state, mixed.box.size], [[posted(KEY)], 'done', 0]);
  // 다른 시도의 결과는 이 표로 연 시도를 지우지 않고, 그 결과를 이 시도의 결과처럼 말하지 않는다
  const kept = { ticket: TICKET, attempt: TRY };
  const stray = await page({ hash: '', search: `?try=${OTHER}&code=PG&message=cancel`, kept, replies: { open: open() } });
  assert.deepEqual(memory(stray), [TICKET, TRY, '']);
  assert.doesNotMatch(stray.ids.say.textContent, /마치지 않으셨습니다/);
  // 결제사 화면에서 뒤로 돌아와 새로 고쳐도 결과가 오지 않은 시도는 남기고, 그 시도의 카드가 뒤에 돌아오면 보낸다
  const backed = await page({ hash: '', kept, replies: { open: open() } });
  assert.deepEqual([backed.sent(), backed.ids.pay.hidden, memory(backed)], [[], false, [TICKET, TRY, '']]);
  for (const was of [backed, stray].map(q => JSON.parse(q.box.get('solio-plan-ticket')))) {
    const done = await page({ hash: '', search: `?try=${TRY}&billingKey=${KEY}`, kept: was, replies: { open: open(), card: [says('done')] } });
    assert.deepEqual([done.cards(), done.ids.end.dataset.state], [[posted(KEY)], 'done']);
  }
});

test('이 창의 카드 창을 마치지 못했으면 표의 지금 결과를 물은 뒤에 말한다', async () => {
  const cancel = [{ code: 'PG', message: 'cancel' }];
  // 같은 표를 연 다른 창에서 먼저 마쳤으면 이 창의 취소를 「나간 돈 없음」으로 말하지 않고 표의 결과를 보인다
  const done = await page({ replies: { open: open(), look: [says('done', { until: '2027-01-18' })] }, issued: cancel });
  await done.pay();
  assert.deepEqual([done.sent(), done.ids.end.dataset.state], [[], 'done']);
  assert.match(done.ids['end-title'].textContent, /이제 솔리오 기본입니다/);
  assert.doesNotMatch(done.ids.say.textContent, /나간 돈/);
  // 다른 창의 카드를 결제하는 중이면 그 결과를 기다린다
  const busy = await page({ replies: { open: open(), look: [paying(), says('done')] }, issued: cancel });
  await busy.pay();
  assert.deepEqual([busy.sent(), busy.ids.end.dataset.state], [[], 'done']);
  // 결과를 묻지 못했으면 나간 돈이 없다고 하지 않는다
  const cut = await page({ replies: { open: open(), look: ['lost'] }, issued: cancel });
  await cut.pay();
  assert.equal(cut.ids.end.dataset.state, 'offline');
  assert.doesNotMatch(cut.ids.say.textContent, /나간 돈/);
  // 표의 결과를 묻는 동안에도 나간 돈이 없다고 먼저 말했다가 지우지 않는다(물을 때 결제 칸에 보이던 한 줄)
  for (const q of [done, busy, cut]) assert.ok(q.calls.every(c => !/나간 돈/.test(c.say)), flat(q.calls.map(c => c.say)));
  // 표가 아직 준비 중이면 카드 창의 결과를 그대로 말하고 바로 다시 누를 수 있다
  const ready = await page({ replies: { open: open(), look: [says('ready')] }, issued: cancel });
  await ready.pay();
  assert.deepEqual([ready.ids.say.textContent, ready.ids.go.disabled, ready.ids.pay.hidden], ['카드 등록을 마치지 않으셨습니다. 나간 돈은 없습니다.', false, false]);
  assert.deepEqual(ready.calls.map(c => c.op), ['open', 'look']);
  // 카드 창 자체를 열지 못했으면(결제사 스크립트를 받지 못함) 나간 돈을 말하지 않으니 묻지 않는다
  const none = await page({ replies: { open: open() }, issued: [null] });
  await none.pay();
  assert.deepEqual([none.calls.map(c => c.op), none.ids.go.disabled], [['open'], false]);
});

test('결제사 스크립트는 미리 받기와 누르기가 겹쳐도 한 번만 붙이고, 받지 못하면 다시 누를 수 있게 알린다', async () => {
  const p = await page({ late: true, replies: { open: open(), card: [says('done')] } });
  assert.equal(p.head.children.length, 1, '쪽을 열 때 미리 받기 시작한다');
  const [tag] = p.head.children;
  assert.deepEqual([tag.src, tag.referrerPolicy], ['https://cdn.portone.io/v2/browser-sdk.js', 'no-referrer']);
  const pressing = p.pay();
  p.window.PortOne = p.portone;
  tag.onload();
  await pressing;
  assert.deepEqual([p.head.children.length, p.windows.length, p.ids.end.dataset.state], [1, 1, 'done']);
  // 받지 못하면 버튼을 다시 살리고, 다시 누르면 스크립트를 새로 받는다
  const broken = await page({ late: true, replies: { open: open(), card: [says('done')] } });
  const first = broken.pay();
  broken.head.children[0].onerror();
  await first;
  assert.deepEqual([broken.windows.length, broken.ids.go.disabled], [0, false]);
  assert.match(broken.ids.say.textContent, /카드 등록 창을 열지 못했습니다/);
  const second = broken.pay();
  assert.equal(broken.head.children.length, 2);
  broken.window.PortOne = broken.portone;
  broken.head.children[1].onload();
  await second;
  assert.deepEqual([broken.windows.length, broken.sent(), broken.ids.end.dataset.state], [1, ['billing-key-0001'], 'done']);
  // 15초 안에 받지 못해도 같다. 14.999초까지는 기다리고, 15초가 되면 다시 누를 수 있게 한다
  const slow = await page({ late: true, manual: true, replies: { open: open() } });
  const waiting = slow.pay();
  await slow.advance(14999);
  assert.deepEqual([slow.windows.length, slow.ids.go.disabled, slow.ids.say.textContent], [0, true, '카드 등록 창을 열었습니다.']);
  await slow.advance(1);
  assert.deepEqual([slow.windows.length, slow.ids.go.disabled], [0, false]);
  assert.match(slow.ids.say.textContent, /카드 등록 창을 열지 못했습니다/);
  assert.equal(slow.took(), 15000, '결제사 스크립트는 15초까지 기다린다');
  await waiting;
  // 쪽을 열고 10초 뒤에 눌러도 결제사 스크립트는 미리 받기를 시작한 때부터 15초까지만 기다린다(누른 뒤 5초)
  const paused = await page({ late: true, replies: { open: open() } });
  paused.pass(10000);
  await paused.pay();
  assert.deepEqual([paused.windows.length, paused.ids.go.disabled, paused.took()], [0, false, 15000]);
  assert.match(paused.ids.say.textContent, /카드 등록 창을 열지 못했습니다/);
});

test('브라우저가 기억을 막으면 카드 창을 열기 전에 멈춘다', async () => {
  const p = await page({ blocked: true, replies: { open: open() } });
  await p.pay();
  assert.equal(p.windows.length, 0);
  assert.match(p.ids.say.textContent, /저장을 막고 있어/);
  assert.equal(p.ids.go.disabled, false);
});

test('쪽은 검색과 방문 측정에서 빠지고, 바깥에서 받는 것은 결제사 SDK 하나다', () => {
  for (const meta of ['name="robots" content="noindex"', 'name="synk-visit-scope" content="excluded"', 'name="referrer" content="no-referrer"']) assert.ok(html.includes(meta), meta);
  // 스크립트가 돌기 전 첫 화면부터 「확인하는 중」의 모습으로 둔다(굵은 제목이 비쳤다가 사라지는 깜빡임이 없게)
  assert.match(/<\w+[^>]*\sid="end"[^>]*>/.exec(html)?.[0] ?? '', /\sdata-state="loading"[\s>]/);
  assert.deepEqual([...(html + code).matchAll(/https:\/\/[\w./-]+/g)].map(m => m[0]).sort(), ['https://cdn.portone.io/v2/browser-sdk.js', 'https://workspace.synk.im']);
  // 쪽이 받는 주소(속성, CSS의 url()과 @import, 코드의 주소 글)를 이 쪽 주소를 기준으로 한 절대 주소로 바꾼 뒤 허락한 곳만 남았는지 본다. //나 http:로 쓴 바깥 주소도 잡는다.
  // 속성 값은 따옴표 안을 모두 읽는다. srcset은 화면 밀도마다 다른 그림을 받으니 쉼표로 나눈 후보마다 주소(1x, 300w 같은 설명 앞의 한 덩어리)를 꺼낸다.
  // 코드의 주소 글은 따옴표 안의 앞 빈칸 뒤에서 시작해도 읽는다(주소로 풀 때 앞 빈칸은 지워진다)
  const refsOf = (markup, script) => [
    ...[...markup.matchAll(/\s(src|href|srcset|imagesrcset|action|formaction|data|poster|background)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^"'\s>]+))/gi)]
      .flatMap(([, name, ...value]) => /srcset$/i.test(name) ? value.join('').split(',').map(each => each.trim().split(/\s+/)[0]) : [value.join('')]),
    ...[...markup.matchAll(/url\(\s*["']?([^"')]+)/gi)].map(m => m[1]),
    ...[...markup.matchAll(/@import\s+["']([^"']+)/gi)].map(m => m[1]),
    ...[...script.matchAll(/["'`][\x00-\x20]*((?:[a-z][\w+.-]*:)?\/\/[^"'`\s]+)/gi)].map(m => m[1]),
  ].map(ref => new URL(ref, 'https://synk.im/shift/solio/plan/'));
  const allowed = url => url.origin === 'https://synk.im' || url.origin === 'https://workspace.synk.im' || url.href === 'https://cdn.portone.io/v2/browser-sdk.js';
  const outside = (markup, script = '') => refsOf(markup, script).filter(url => !allowed(url)).map(url => url.href);
  const refs = refsOf(html, code);
  assert.deepEqual(outside(html, code), []);
  assert.ok(refs.some(url => url.href === 'https://synk.im/shift/solio/plan/plan.mjs'), '쪽의 스크립트는 같은 곳의 plan.mjs다');
  // 첫 후보만 보면 고해상도 화면에서 받는 바깥 그림을 놓친다. 따옴표 안의 앞 빈칸 뒤에 둔 바깥 주소도 잡는다
  for (const [sample, far] of [
    ['<img srcset="/small.png 1x, //cdn.example.org/large.png 2x">', ['https://cdn.example.org/large.png']],
    ["<img srcset='/small.png 1x,//cdn.example.org/large.png 2x'>", ['https://cdn.example.org/large.png']],
    ['<link rel="preload" as="image" imagesrcset="/small.png 1x, http://cdn.example.org/large.png 2x">', ['http://cdn.example.org/large.png']],
    ['<img src=" //cdn.example.org/large.png">', ['https://cdn.example.org/large.png']],
  ]) assert.deepEqual(outside(sample), far, sample);
  // 코드의 주소 글도 따옴표 안의 앞 빈칸 뒤에 둔 바깥 주소를 잡는다
  assert.deepEqual(outside('', "fetch(' //cdn.example.org/track')"), ['https://cdn.example.org/track']);
  for (const [, id] of code.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  assert.doesNotMatch(code, /innerHTML|localStorage|console\./);
});

test('[1218d 카본 L1 L2] 약관 주소는 https 주소일 때만, 요금제 칸은 이름표에 있는 것이나 들기 표가 아닐 때의 빈칸만 받고, 이름표 밖의 글은 쪽에 옮기지 않는다', () => {
  for (const good of [opened({ termsUrl: '' }), opened({ termsUrl: undefined }), opened({ ...CARD, plan: '' }), opened({ ...CARD, won: 19900, plan: 'ultra' }), opened(PACK)]) {
    assert.equal(validOpen(good), true, flat(good));
  }
  for (const bad of [opened({ termsUrl: 'javascript:alert(1)' }), opened({ termsUrl: {} }), opened({ termsUrl: 'http://synk.im/shift/solio/' }), opened({ termsUrl: '/shift/solio/' }),
    opened({ ...CARD, won: 19900, plan: 'constructor' }), opened({ ...PACK, plan: 'toString' }), opened({ plan: '' }), opened({ plan: '__proto__' })]) assert.equal(validOpen(bad), false, flat(bad));
  // 끝난 뒤의 글은 꼴 검사 밖의 결과로도 쓰이니, 이름표에 없는 요금제 글은 이름으로 옮기지 않는다(물려받은 함수의 글이 보이지 않는다)
  for (const plan of ['constructor', 'toString', '__proto__', ['basic']]) {
    for (const s of ['done', 'closed', 'declined', 'later']) assert.doesNotMatch(flat(endOf(s, { ...opened({ ...CARD, won: 19900 }), plan })), /function|native code|object Object/, `${s} ${plan}`);
    assert.doesNotMatch(flat(viewOf({ ...opened({ ...CARD, won: 19900 }), plan })), /function|native code|object Object/, String(plan));
  }
});

test('같은 창에서 주소의 이용표만 바뀌면 앞 표로 카드를 넣지 않고 새로 연다', async () => {
  const p = await page({ replies: { open: open() } });
  // [1218d 카본 M1] 동의해 단추가 풀린 뒤에 주소가 바뀌어도 다시 잠그는지 본다(처음부터 잠긴 단추로는 잠갔는지 알 수 없다)
  p.ids.agree.checked = true; p.ids.agree.fire('change');
  assert.equal(p.ids.go.disabled, false);
  p.window.location.hash = '#' + 'b'.repeat(43);
  p.fire('hashchange');
  assert.deepEqual([p.window.reloads, p.ids.go.disabled], [1, true]);
  await p.pay();
  // 잠긴 단추는 누를 수 없고, 눌린다 해도 쪽이 스스로 막는다
  await p.ids.go.fire('click', true);
  assert.equal(p.windows.length, 0);
});

test('결제사 스크립트나 서버 답을 기다리는 사이 열어 둔 시간이 지나면 카드 창을 열지 않는다', async () => {
  const tardy = await page({ late: true, replies: { open: open({ leftMs: 1000 }) } });
  const pressing = tardy.pay();
  tardy.pass(2000);
  tardy.window.PortOne = tardy.portone;
  tardy.head.children[0].onload();
  await pressing;
  assert.deepEqual([tardy.windows.length, tardy.ids.end.dataset.state, tardy.box.size], [0, 'expired', 0]);
  // 열어 둔 시간은 서버에 물은 때부터 센다. 답이 늦게 와도 그만큼 늘지 않는다
  const slow = await page({ replies: { open: open({ leftMs: 6000 }) }, cost: { open: 5000 } });
  slow.pass(1000);
  await slow.pay();
  assert.deepEqual([slow.windows.length, slow.ids.end.dataset.state], [0, 'expired']);
});

test('휴대폰에서 결제사 화면으로 넘어가는 동안에는 오류를 보이지 않고, 넘어가지 않았을 때만 다시 누르게 한다', async () => {
  const p = await page({ manual: true, replies: { open: open() }, issued: [undefined] });
  await p.pay();
  assert.deepEqual([p.ids.go.disabled, p.ids.say.dataset.bad, p.sent().length], [true, 'false', 0]);
  assert.match(p.ids.say.textContent, /넘어가고 있습니다/);
  assert.equal(JSON.parse(p.box.get('solio-plan-ticket')).attempt, TRY, '돌아와서 이어 할 시도는 남겨 둔다');
  await p.ids.go.fire('click');
  await p.ids.go.fire('click', true);
  assert.equal(p.windows.length, 1, '넘어가는 동안 다시 눌러도 새 시도를 만들지 않는다');
  // 넘어가기는 15초까지 기다린다. 14.999초에는 잠금이 그대로이고 15초가 되면 풀린다
  await p.advance(14999);
  assert.deepEqual([p.ids.go.disabled, p.ids.say.dataset.bad], [true, 'false']);
  await p.advance(1);
  assert.deepEqual([p.ids.go.disabled, p.ids.say.dataset.bad], [false, 'true']);
  assert.match(p.ids.say.textContent, /열리지 않았습니다.*다시 눌러/);
  assert.equal(p.took(), 15000, '넘어가기를 15초까지 기다린 뒤에 잠금을 푼다');
  await p.pay();
  assert.equal(p.windows.length, 2, '잠금이 풀린 뒤 누르면 카드 창을 다시 연다');
  // 다시 누르면 새 시도로 연다. 앞 시도의 결과가 뒤늦게 돌아와도 그 카드는 보내지 않고, 새 시도의 결과만 잇는다
  const second = JSON.parse(p.box.get('solio-plan-ticket'));
  assert.notEqual(second.attempt, TRY);
  assert.equal(p.windows[1].redirectUrl, 'https://synk.im/shift/solio/plan/?try=' + second.attempt);
  // 앞 시도의 카드(KEY)가 돌아온 창은 그 카드를 보내지도 남기지도 않고, 이 창에 남은 새 시도도 지우지 않는다
  const stale = await page({ hash: '', search: `?try=${TRY}&billingKey=${KEY}`, kept: second, replies: { open: open() } });
  const left = JSON.parse(stale.box.get('solio-plan-ticket'));
  assert.deepEqual([stale.sent(), stale.ids.pay.hidden, left], [[], false, { ticket: TICKET, attempt: second.attempt, key: '' }]);
  assert.match(stale.ids.say.textContent, /확인하지 못했습니다/);
  // 그 창에 남은 기억으로 새 시도의 결과(앞과 다른 카드)를 받으면 새 카드만 보낸다
  const back = await page({ hash: '', search: `?try=${second.attempt}&billingKey=billing-key-0002`, kept: left, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([back.cards(), back.ids.end.dataset.state], [[posted('billing-key-0002')], 'done']);
});

test('결제사에 카드를 확인하는 동안의 기다림에는 창을 닫아도 된다고 하지 않고, 확인이 끊겨 서버가 다시 달라고 하면 같은 카드를 보낸다', async () => {
  // 묻거나 보낼 때마다 그때 보이던 글이 창을 닫아도 된다고 했는지
  const closable = q => q.calls.map(c => /닫으셔도/.test(c.text));
  const p = await page({ replies: { open: open(), card: ['lost', says('done', { until: '2027-01-17' })], look: [says('waiting'), says('waiting'), says('ready')] } });
  await p.pay();
  // [1218d GN2] 다시 보내는 카드도 같은 표와 판으로 보낸다. 열쇠만이 아니라 보낸 요청 전체를 대조한다
  assert.deepEqual([p.cards(), p.ids.end.dataset.state, p.seen.includes('waiting')], [[posted('billing-key-0001'), posted('billing-key-0001')], 'done', false]);
  // 카드 없는 기다림 두 번에는 묻기만 하고, 서버가 다시 달라고(준비) 답한 뒤에야 같은 카드를 보낸다. 그때까지 닫아도 된다고 하지 않는다
  assert.deepEqual(p.calls.map(c => [c.op, c.at]), [['open', 0], ['card', 0], ['look', 3000], ['look', 6000], ['look', 9000], ['card', 9000]]);
  assert.deepEqual(closable(p), Array(6).fill(false));
  // 확인하는 동안 창을 새로 고쳐도 남겨 둔 카드를 지우지 않는다
  const kept = await page({ replies: { open: open(), card: ['lost'], look: [says('waiting')] } });
  await kept.pay();
  assert.deepEqual([kept.ids.end.dataset.state, JSON.parse(kept.box.get('solio-plan-ticket')).key], ['lost', 'billing-key-0001']);
  assert.match(kept.ids['end-text'].textContent, /같은 결제가 두 번 나가지는 않습니다/);
  // 받았다는 답을 끝내 듣지 못했으니 기다리는 동안에도, 멈춘 화면에도 닫아도 된다고 하지 않는다
  assert.deepEqual([...new Set(closable(kept)), /닫으셔도/.test(kept.ids['end-text'].textContent)], [false, false]);
  // 그 창을 새로 고쳤는데 표가 아직 카드를 확인하는 중이라고 하면, 남겨 둔 카드를 지우지 않은 채 보내고 서버가 다시 달라고 할 때 같은 카드를 다시 보낸다
  const left = JSON.parse(kept.box.get('solio-plan-ticket')), K = 'billing-key-0001';
  const refreshed = await page({ hash: '', kept: left, replies: { open: open({ state: 'waiting', issue: null, leftMs: 0 }),
    card: [says('waiting'), says('done', { until: '2027-01-17' })], look: [says('waiting'), says('ready')] } });
  assert.deepEqual(refreshed.calls.map(c => [c.op, c.kept.key]), [['open', K], ['card', K], ['look', K], ['look', K], ['card', K]]);
  assert.deepEqual([refreshed.cards(), refreshed.ids.end.dataset.state, refreshed.windows.length, refreshed.box.size], [[posted(K), posted(K)], 'done', 0, 0]);
  assert.deepEqual(closable(refreshed), Array(5).fill(false));
  // 서버가 카드를 받아 결제를 시작했다고 답하면 그때 창을 닫아도 된다고 하고 남겨 둔 카드를 지운다
  const heard = await page({ replies: { open: open(), card: ['lost'], look: [says('waiting'), paying(), 'lost'] } });
  await heard.pay();
  assert.deepEqual([heard.ids.end.dataset.state, JSON.parse(heard.box.get('solio-plan-ticket')).key], ['slow', '']);
  assert.ok(heard.seen.includes('waiting'), '결제를 시작했다는 답을 들은 뒤에는 기다림으로 바뀐다');
  assert.match(heard.ids['end-text'].textContent, /닫으셔도/);
  // 카드가 실린 답(둘째 물음)을 듣기 전에는 닫아도 된다고 하지 않고, 들은 뒤에 보이는 글부터 그렇게 말한다
  assert.deepEqual(closable(heard).slice(0, 5), [false, false, false, false, true]);
  // 남겨 둔 카드도 그 답을 들은 바로 다음 물음부터 없다. 그사이 창을 새로 고쳐도 서버가 받은 카드를 다시 보내지 않는다
  const keys = heard.calls.map(c => c.kept.key);
  assert.deepEqual(keys.slice(1, 5), ['billing-key-0001', 'billing-key-0001', 'billing-key-0001', '']);
  assert.ok(keys.length > 5 && keys.slice(5).every(key => key === ''), flat(keys.slice(5, 8)));
  // 카드를 확인하는 중인 표를 새로 열어도 닫아도 된다고 하지 않는다
  const reopened = await page({ replies: { open: open({ state: 'waiting', issue: null, leftMs: 0 }), look: [says('waiting'), says('closed')] } });
  assert.deepEqual([reopened.seen.includes('waiting'), reopened.ids.end.dataset.state], [false, 'closed']);
  assert.deepEqual([...closable(reopened), /닫으셔도/.test(reopened.ids['end-text'].textContent)], [false, false, false, false]);
});

test('[1218d GL1, GL2, GL3] 다시 보내기를 멈춘 카드는 같은 복귀 주소로 돌아오거나 마지막 답을 잃은 채 새로 고쳐도 저절로 보내지 않고, 손으로 보낼 때도 첫 틈을 띄운다', async () => {
  // 멈춘 카드를 남긴 창에 결제사 화면의 같은 시도, 같은 카드 결과가 다시 와도(뒤로 갔다 온 때) 보내지 않고 멈춘 것도 잊지 않는다
  const stopped = { ticket: TICKET, attempt: TRY, key: KEY, stop: true };
  const back = await page({ hash: '', search: `?try=${TRY}&billingKey=${KEY}`, kept: stopped, replies: { open: open() } });
  assert.deepEqual([back.sent(), back.ids.end.dataset.state, JSON.parse(back.box.get('solio-plan-ticket'))], [[], 'unsent', stopped]);
  // 마지막으로 저절로 보낸 카드의 답과 그 뒤 물음을 모두 잃어 결과를 모른 채 끝나도, 멈춘 것을 적어 두어 새로 고친 창이 다시 보내지 않는다
  const lost = await page({ replies: { open: open(), card: ['lost'], look: [...Array(21).fill(says('ready')), 'lost'] } });
  await lost.pay();
  assert.deepEqual([lost.sent().length, lost.ids.end.dataset.state], [4, 'lost']);
  const left = JSON.parse(lost.box.get('solio-plan-ticket'));
  assert.deepEqual(left, { ticket: TICKET, attempt: TRY, key: 'billing-key-0001', stop: true });
  // 넷째 카드가 서버에 닿는 그 순간 이미 멈춘 것을 적어 두었고, 셋째까지는 적지 않았다
  assert.deepEqual(lost.calls.filter(c => c.op === 'card').map(c => c.kept.stop === true), [false, false, false, true]);
  const reloaded = await page({ hash: '', kept: left, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([reloaded.sent(), reloaded.ids.end.dataset.state], [[], 'unsent']);
  // 새로 고친 창에서 곧바로 「다시 등록하기」를 눌러도 첫 틈(3초)을 띄우고 보낸다
  await reloaded.ids.again.fire('click');
  assert.deepEqual([reloaded.calls.filter(c => c.op === 'card').map(c => c.at), reloaded.ids.end.dataset.state], [[3000], 'done']);
});

test('[1218e 카본 A2] 다시 보내기를 멈춘 카드는 표를 새로 열 때 서버가 기다림이나 닫힘으로 답해도 저절로 보내지 않고, 카드를 들고 다시 물어 결과만 본다', async () => {
  const stopped = { ticket: TICKET, attempt: TRY, key: KEY, stop: true };
  // 서버는 카드를 받아 본 표를 새로 연 쪽에, 결제사에 확인하는 동안에는 기다림으로, 확인이 끊긴 뒤에는 닫힘으로 답한다(같은 카드는 아직 받는다)
  const checking = open({ state: 'waiting', issue: null, leftMs: 0 }), shut = () => open({ state: 'closed', issue: null, leftMs: 0 });
  // 확인하는 사이 새로 고친 창: 결과만 묻다가 서버가 그 카드를 다시 달라고 하면 멈춘 화면으로 두고, 멈춘 것도 잊지 않는다
  const p = await page({ hash: '', kept: stopped, replies: { open: checking, look: [says('waiting'), says('waiting'), says('ready')], card: [says('done', { until: '2027-01-17' })] } });
  assert.deepEqual([p.calls.map(c => c.op), p.ids.end.dataset.state, JSON.parse(p.box.get('solio-plan-ticket'))], [['open', 'look', 'look', 'look'], 'unsent', stopped]);
  // 「다시 등록하기」를 누르셔야 그 카드를 보낸다
  await p.ids.again.fire('click');
  assert.deepEqual([p.cards(), p.ids.end.dataset.state], [[posted(KEY)], 'done']);
  // 확인이 끊긴 뒤 새로 고친 창(새로 연 쪽에는 닫힘, 카드를 들고 묻는 쪽에는 준비)도 보내지 않고 멈춘 화면으로 둔다
  const q = await page({ hash: '', kept: stopped, replies: { open: shut(), look: [says('ready')] } });
  assert.deepEqual([q.sent(), q.calls.map(c => c.op), q.ids.end.dataset.state, JSON.parse(q.box.get('solio-plan-ticket'))], [[], ['open', 'look'], 'unsent', stopped]);
  // 그 카드를 받아 결제를 시작했으면 보내지 않고 남겨 둔 카드를 지운 뒤 결과를 기다린다
  const r = await page({ hash: '', kept: stopped, replies: { open: checking, look: [paying(), says('done', { until: '2027-01-17' })] } });
  assert.deepEqual([r.sent(), r.ids.end.dataset.state, r.box.size], [[], 'done', 0]);
  // 정말 끝난 표에는 멈춘 카드도 보내 서버가 지울 목록에 넣게 한다(결제는 시작되지 않는다)
  const s = await page({ hash: '', kept: stopped, replies: { open: shut(), look: [says('closed')], card: [says('closed')] } });
  assert.deepEqual([s.cards(), s.calls.map(c => c.op), s.ids.end.dataset.state, s.box.size], [[posted(KEY)], ['open', 'look', 'card'], 'closed', 0]);
  // 다시 묻는 길이 끊기면 멈춘 카드를 지우지 않은 채 끊김을 보이고, 「다시 확인」은 표를 처음부터 다시 열어 같은 길로 가른다
  const t = await page({ hash: '', kept: stopped, replies: { open: [...shut(), ...shut()], look: ['lost', says('ready')] } });
  assert.deepEqual([t.ids.end.dataset.state, JSON.parse(t.box.get('solio-plan-ticket'))], ['offline', stopped]);
  await t.ids.again.fire('click');
  assert.deepEqual([t.sent(), t.calls.map(c => c.op), t.ids.end.dataset.state, JSON.parse(t.box.get('solio-plan-ticket'))], [[], ['open', 'look', 'open', 'look'], 'unsent', stopped]);
});

test('[1218f GA1] 다시 보내기를 멈춘 카드도 표가 정한 결과와 지난 시간을 들었으면 다시 묻지 않고, 남긴 카드를 전하지 못해도 그 결과를 보인다', async () => {
  const stopped = { ticket: TICKET, attempt: TRY, key: KEY, stop: true };
  // 결제됨을 들었으면 카드를 들고 다시 묻지 않는다(묻는 요청이 가면 답을 준비하지 않은 요청으로 실패한다). 그 물음이 끊겨 결제됨을 잃을 일이 없다.
  // 카드를 전하지 못해도 결제됨을 보이고, 카드는 이 창에 남겨 다음에 전한다
  const done = open({ state: 'done', issue: null, leftMs: 0 });
  const p = await page({ hash: '', kept: stopped, replies: { open: done, card: ['lost'] } });
  assert.deepEqual([p.calls.map(c => c.op), p.ids.end.dataset.state, JSON.parse(p.box.get('solio-plan-ticket'))], [['open', 'card'], 'done', stopped]);
  assert.match(p.ids['end-title'].textContent, /이제 솔리오 기본입니다/);
  // 끝난 표로 보내는 카드는 결제를 시작하지 않고, 서버가 받으면 남긴 카드를 지운다
  const again = await page({ hash: '', kept: stopped, replies: { open: done, card: [says('done', { until: '2027-01-17' })] } });
  assert.deepEqual([again.cards(), again.ids.end.dataset.state, again.box.size], [[posted(KEY)], 'done', 0]);
  // 거절, 확인 못 함, 지난 시간도 다시 묻지 않고 그 결과를 보인다
  for (const state of ['declined', 'unverified', 'expired']) {
    const q = await page({ hash: '', kept: stopped, replies: { open: open({ state, issue: null, leftMs: 0 }), card: ['lost'] } });
    assert.deepEqual([state, q.calls.map(c => c.op), q.ids.end.dataset.state, JSON.parse(q.box.get('solio-plan-ticket'))], [state, ['open', 'card'], state, stopped]);
  }
  // 닫힘과 표를 쓸 수 없다는 답은 같은 카드를 아직 받는 표일 수 있으니 카드를 들고 다시 물어 가르고, 다시 달라고 하면 멈춘 화면으로 둔다
  for (const state of ['closed', 'changed', 'full', 'later']) {
    const q = await page({ hash: '', kept: stopped, replies: { open: open({ state, issue: null, leftMs: 0 }), look: [says('ready')] } });
    assert.deepEqual([state, q.sent(), q.calls.map(c => c.op), q.ids.end.dataset.state, JSON.parse(q.box.get('solio-plan-ticket'))], [state, [], ['open', 'look'], 'unsent', stopped]);
  }
});

test('[1218d GL4] 보내는 사이 새로 고친 창에서 표가 이미 끝났다고 들었으면, 남긴 카드를 전하지 못해도 그 결과를 보이고 카드는 다음에 전한다', async () => {
  const kept = { ticket: TICKET, attempt: TRY, key: 'billing-key-0001' };
  const done = open({ state: 'done', issue: null, leftMs: 0 });
  const p = await page({ hash: '', kept, replies: { open: done, card: ['lost'] } });
  assert.deepEqual([p.calls.map(c => c.op), p.ids.end.dataset.state], [['open', 'card'], 'done']);
  assert.match(p.ids['end-title'].textContent, /이제 솔리오 기본입니다/);
  // 전하지 못한 카드는 이 창에 남겨, 다시 열면 그 카드를 전한다
  assert.deepEqual(JSON.parse(p.box.get('solio-plan-ticket')), kept);
  const again = await page({ hash: '', kept, replies: { open: done, card: [says('done', { until: '2027-01-17' })] } });
  assert.deepEqual([again.cards(), again.ids.end.dataset.state, again.box.size], [[posted('billing-key-0001')], 'done', 0]);
});

test('[1218d GL5, GL6] 요금제 칸과 카드 열쇠는 글일 때만 받는다', async () => {
  for (const plan of [['basic'], { toString: null }, 1, null]) assert.equal(validOpen(opened({ plan })), false, String(flat(plan)));
  assert.equal(validOpen(opened({ ...PACK, plan: [''] })), false);
  // 꼴을 따지다 멈출 답이 와도 확인하는 중에 멈춰 있지 않고 서버에 닿지 못한 때처럼 다시 확인하게 한다
  const odd = await page({ replies: { open: open({ plan: { toString: null } }) } });
  assert.equal(odd.ids.end.dataset.state, 'offline');
  // 결제사가 카드 열쇠를 글이 아닌 꼴로 주면 받지 않는다
  const listed = await page({ replies: { open: open(), look: [says('ready')] }, issued: [{ billingKey: ['billing-key-0001'] }] });
  await listed.pay();
  assert.deepEqual([listed.sent(), JSON.parse(listed.box.get('solio-plan-ticket')).key], [[], '']);
});

test('[1218d GM3] 카드의 답이 늦게 와도 다시 보내는 틈은 카드를 보낸 때가 아니라 그 답이 온 때부터 센다', async () => {
  // 카드의 답이 4초 걸려도, 저절로 다시 보내는 카드는 앞 카드의 답이 온 때부터 3초, 15초, 45초 뒤에 간다
  const never = await page({ replies: { open: open(), card: ['lost'], look: [says('ready')] }, cost: { card: 4000 } });
  await never.pay();
  const at = never.calls.filter(c => c.op === 'card').map(c => c.at);
  assert.deepEqual([at.slice(1).map((t, i) => t - (at[i] + 4000)), never.ids.end.dataset.state], [[3000, 15000, 45000], 'unsent']);
  // 「다시 등록하기」를 곧바로 눌러도 넷째 카드의 답(보내고 2초 뒤)이 온 때부터 3초를 띄운다
  const quick = await page({ replies: { open: open(), card: [says('ready')], look: [says('ready')] }, cost: { card: 2000 } });
  await quick.pay();
  assert.equal(quick.ids.end.dataset.state, 'unsent');
  const answered = quick.calls.filter(c => c.op === 'card').at(-1).at + 2000;
  quick.pass(100);
  await quick.ids.again.fire('click');
  assert.equal(quick.calls.filter(c => c.op === 'card')[4].at - answered, 3000);
});

test('PC 창에서 받은 카드도 서버가 답할 때까지 이 창에 남겨, 보내는 사이 창을 새로 고쳐도 카드 창을 다시 열지 않고 그 카드를 보낸다', async () => {
  const p = await page({ replies: { open: open(), card: ['lost'], look: ['lost'] } });
  await p.pay();
  const left = JSON.parse(p.box.get('solio-plan-ticket'));
  assert.deepEqual([p.ids.end.dataset.state, left], ['lost', { ticket: TICKET, attempt: TRY, key: 'billing-key-0001' }]);
  const reloaded = await page({ hash: '', kept: left, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([reloaded.cards(), reloaded.windows.length, reloaded.ids.end.dataset.state, reloaded.box.size], [[posted('billing-key-0001')], 0, 'done', 0]);
  // 카드를 보내고 답을 기다리는 동안(답이 오기 전에) 창을 새로 고쳐도, 그때 이 창에 남아 있던 기억으로 같은 카드를 보낸다
  const inflight = await page({ replies: { open: open(), card: ['hold'] } });
  inflight.pay();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(inflight.sent(), ['billing-key-0001']);
  const midway = JSON.parse(inflight.box.get('solio-plan-ticket'));
  assert.deepEqual(midway, { ticket: TICKET, attempt: TRY, key: 'billing-key-0001' }, '보내기 전에 카드를 남겨 둔다');
  // 기다린 뒤에 읽으면 보내고 나서 남긴 것과 구별되지 않으니, 카드 요청이 서버에 닿는 그 순간의 기억으로 순서를 본다
  assert.deepEqual(inflight.calls.find(c => c.op === 'card').kept, { ticket: TICKET, attempt: TRY, key: 'billing-key-0001' }, '카드를 보내는 순간 이미 표와 시도, 카드를 남겨 두었다');
  const resumed = await page({ hash: '', kept: midway, replies: { open: open(), card: [says('done')] } });
  assert.deepEqual([resumed.cards(), resumed.windows.length, resumed.ids.end.dataset.state], [[posted('billing-key-0001')], 0, 'done']);
  // 카드 창을 그만두었거나 꼴이 틀린 답이 오면 남기지 않는다. 카드 창을 열지 못했으면(null) 표의 결과도 묻지 않는다
  for (const issued of [[{ code: 'PG', message: 'cancel' }], [{ billingKey: '!' }], [null]]) {
    const q = await page({ replies: { open: open(), ...(issued[0] && { look: [says('ready')] }) }, issued });
    await q.pay();
    assert.deepEqual([q.sent(), JSON.parse(q.box.get('solio-plan-ticket')).key], [[], ''], flat(issued));
  }
});

test('열어 둔 시간이 지나 표를 열지 못한 채 받아 온 카드로 카드를 바꿨으면, 서버가 정한 날짜와 함께 바꿨다고 말한다', async () => {
  const kept = { ticket: TICKET, attempt: TRY }, search = '?try=' + TRY + '&billingKey=' + KEY;
  const late = { swapped: true, again: '2027-03-01', last: '2027-03-03' };
  for (const [state, title, text] of [
    ['later', /새 카드로 바꿨습니다/, /2027년 3월 1일에 이 카드로 다시 결제합니다.*2027년 3월 3일까지/],
    ['closed', /새 카드로 바꿨습니다/, /2027년 3월 1일에 이 카드로 다시 결제합니다/],
    ['declined', /밀린 요금이 결제되지 않았습니다/, /새 카드로 바꿨지만 이번 결제는 거절됐습니다.*2027년 3월 1일/],
  ]) {
    const p = await page({ hash: '', search, kept, replies: { open: [{ status: 403 }], card: [says(state, late)] } });
    assert.deepEqual([p.cards(), p.ids.end.dataset.state], [[posted(KEY)], state]);
    assert.match(p.ids['end-title'].textContent, title, state);
    assert.match(p.ids['end-text'].textContent, text, state);
  }
  const done = await page({ hash: '', search, kept, replies: { open: [{ status: 403 }], card: [says('done', { swapped: true, until: '2027-03-31' })] } });
  assert.match(done.ids['end-title'].textContent, /새 카드로 바꿨습니다/);
  assert.match(done.ids['end-text'].textContent, /다음 결제일은 2027년 3월 31일/);
  // 카드를 바꾸지 않았으면 바꿨다고 하지 않는다
  const not = await page({ hash: '', search, kept, replies: { open: [{ status: 403 }], card: [says('later')] } });
  assert.doesNotMatch(not.ids['end-title'].textContent + not.ids['end-text'].textContent, /바꿨/);
});

test('열어 둔 시간이 지난 표로 받아 온 카드를 서버가 마쳤다고 하면 요금제 이름 없이 마쳤다고 말한다', async () => {
  assert.equal(endOf('done', null).title, '등록을 마쳤습니다');
  const kept = { ticket: TICKET, attempt: TRY };
  const p = await page({ hash: '', search: `?try=${TRY}&billingKey=${KEY}`, kept, replies: { open: [{ status: 403 }], card: [says('done')] } });
  assert.deepEqual([p.cards(), p.ids.end.dataset.state, p.ids['end-title'].textContent], [[posted(KEY)], 'done', '등록을 마쳤습니다']);
  // 어떤 요금제인지 모르니 제목에도 본문에도 요금제 이름을 쓰지 않는다
  assert.doesNotMatch(p.ids['end-title'].textContent + p.ids['end-text'].textContent, /솔리오 입니다|undefined|기본|울트라/);
});
