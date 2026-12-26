'use strict';

/* 「보내기」를 누른 답장을 맡는 책상(2026-12-24). 업무 창구(solio-ops-host.cjs)가 하나 만들어, 자료를 읽을 때 답장을 붙이고(attach) 단추를 누르면 부른다(act).
   누르면 그 자리에서 답장을 장부(estimate-outbox.cjs)에 적고, 견적이면 가게 장부에도 적는다. 그다음 잠깐 붙잡아 두어 되돌릴 수 있게 하고,
   보낼 차례가 오면 메일함을 새로 훑는다. 그사이 손님이 새 글을 보냈거나 다른 곳에서 답장했으면 보내지 않는다. 누르지 않은 글은 나가지 않는다.
   보내도 되는지, 보냈는지, 두 번 나가지 않는지는 답장 장부가 정한다. 고쳐 적으신 글과 값도 장부에 남긴다. 고치신 글이 함께 나갈 견적과 맞는지는 solio-reply-match.cjs가 본다. 여기서 기억하는 것(jobs)은 지금 붙잡고 있는 일뿐이라, 앱이 꺼지면 장부가 다음에 켤 때 까닭을 알려 준다.
   화면에는 publicOf가 고른 것만 준다. 견적에 적을 값과 장부의 번호는 본체 안에만 둔다 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { prepare } = require('./solio-reply-ready.cjs');
const { chatReply, menuOf } = require('./solio-reply-chat.cjs');
const { looksAsk } = require('./solio-copy-read.cjs');
const { differs, isPrice, PRICE_MAX } = require('./solio-reply-match.cjs');
const { makeLink } = require('./solio-studio-confirm.cjs');
const { LIMIT, bodyOK } = require('./mail-letter.cjs');
const { error } = require('./solio-ops-files.cjs');

const HOLD = 12000, AGAIN = [5000, 15000, 30000];
const WHERE = { naver: '네이버 메일', gmail: 'Gmail', outlook: 'Outlook' };

/* ── 멈춘 까닭 ── 이름(name)은 솔리오가 함께 쓰려는 까닭 표의 초안을 따른다. go는 큰 단추가 할 일이다: again 다시 보내기, open 메일함 열기, settle 갔는지 정하기 */
const WHY = {
  OFFLINE: ['인터넷이 끊겨 보내지 못했습니다. 이어지면 다시 보내 주세요.', 'again'],
  SLOW: ['{where}의 답이 늦어 보내지 못했습니다. 잠시 뒤 다시 보내 주세요.', 'again'],
  RECONNECT: ['{where} 연결이 풀려 보내지 못했습니다. 메일함을 다시 이어 주세요.', 'open'],
  REFUSED: ['{where}에서 받아 주지 않아 보내지 못했습니다. 글과 받는 주소를 확인해 주세요.', 'again'],
  UNREAD: ['보낸메일함을 끝까지 읽지 못해 보내지 않았습니다. 앞서 답장하셨는지 원래 메일에서 확인해 주세요.', 'open'],
  CLOSING: ['앱이 꺼졌거나 컴퓨터가 잠든 사이라 보내지 않았습니다. 내용을 보고 다시 보내 주세요.', 'again'],
  UNSURE: ['보내는 중에 끊겨 나갔는지 확실하지 않습니다. 두 번 나가지 않게 멈춰 두었습니다.', 'settle'],
  GONE: ['안 갔다고 하신 답장입니다. 내용을 보고 다시 보내 주세요.', 'again'],
  OURS: ['솔리오 쪽 문제로 보내지 못했습니다. 잠시 뒤 다시 보내 주세요.', 'again'],
};
const NAME = {
  MAIL_NETWORK: 'OFFLINE', MAIL_TIMEOUT: 'OFFLINE', MAIL_TLS: 'OFFLINE', MAIL_SLOW: 'SLOW', MAIL_BUSY: 'SLOW', MAIL_LIMIT: 'SLOW', MAIL_CHANGING: 'SLOW',
  MAIL_AUTH: 'RECONNECT', MAIL_RECONNECT: 'RECONNECT', MAIL_NOT_CONNECTED: 'RECONNECT', MAIL_DISCONNECTED: 'RECONNECT', MAIL_SENDER_CHANGED: 'RECONNECT', MAIL_CONFIG: 'RECONNECT', MAIL_SCOPE: 'RECONNECT',
  MAIL_REFUSED: 'REFUSED', MAIL_RECIPIENT: 'REFUSED', MAIL_SENDER: 'REFUSED', MAIL_ADDRESS: 'REFUSED', MAIL_BODY: 'REFUSED', MAIL_PROVIDER: 'REFUSED', MAIL_REJECTED: 'REFUSED',
  UNREAD: 'UNREAD', CLOSED: 'CLOSING', CANCELLED: 'RECONNECT', MAIL_CANCELLED: 'CLOSING', AUTH_CHANGED: 'CLOSING', NOT_AVAILABLE: 'CLOSING', DATA_DELETING: 'CLOSING', OWNER: 'GONE',
};
function reasonOf(state, code, provider) {
  if (state !== 'failed' && state !== 'unknown') return null;
  const name = state === 'unknown' ? 'UNSURE' : NAME[code] || 'OURS', [say, go] = WHY[name];
  return { name, say: say.replace('{where}', WHERE[provider] || '메일'), go };
}

/* 붙잡고 있는 동안 메일함이 달라져 보내지 않은 것 */
const AFTER = {
  ANSWERED: '이미 다른 곳에서 답장하신 문의라 답장을 보내지 않았습니다.',
  CHANGED: '그사이 손님이 새 글을 보내 답장을 보내지 않았습니다. 새 글을 보고 다시 보내 주세요.',
  EARLIER: '앞서 보낸 답장이 이미 간 것으로 확인돼 다시 보내지 않았습니다.',
};
/* 누른 자리에서 바로 거절하는 말. STALE이면 화면이 새로 읽는다 */
const REFUSE = {
  ANSWERED: ['STALE', AFTER.ANSWERED],
  CHANGED: ['STALE', '보시는 사이 손님이 새 글을 보내 아직 보내지 않았습니다. 새 글을 보고 다시 눌러 주세요.'],
  ALREADY: ['STALE', '이미 보냈거나 보내고 있는 답장입니다.'],
  UNSURE: ['STALE', '앞서 누른 답장이 나갔는지 먼저 정해 주세요.'],
  STALE: ['STALE', '답장의 상태가 바뀌었습니다. 다시 확인해 주세요.'],
  FIRST: ['FIRST', '이 메일함에서 처음 보내는 답장입니다. 보내는 주소를 확인해 주세요.'],
  NO_ADDRESS: ['NO_ADDRESS', '답장 받을 주소가 분명하지 않습니다. 원래 메일에서 답해 주세요.'],
  VALUE: ['VALUE', `답장 글을 확인해 주세요. ${LIMIT.body.toLocaleString('ko-KR')}자까지 보낼 수 있습니다.`],
  CLOSED: ['CLOSED', '메일함 확인이 멈춰 있어 보내지 못했습니다. 견적 비서를 연 뒤 다시 눌러 주세요.'],
};
const refuse = code => error(...REFUSE[code] || ['STORAGE', WHY.OURS[0]]);

const plain = s => String(s).replace(/\r\n?/g, '\n').trim();

/* 화면이 보낸 것의 꼴 */
const MARK = /^[0-9a-f]{24}$/, TOKEN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, maybe = (v, type) => v === undefined || typeof v === type;
function valid({ op, mark, token, text, first, quote, price, late } = {}) {
  if (op === 'unsend') return typeof token === 'string' && TOKEN.test(token);
  return ['send', 'draft', 'fill', 'open', 'sent', 'unsent'].includes(op) && (op !== 'draft' || typeof text === 'string') && typeof mark === 'string' && MARK.test(mark) && maybe(text, 'string') && !(text?.length > 4 * LIMIT.body) && maybe(first, 'boolean') && maybe(quote, 'boolean') && maybe(late, 'boolean') && (price === undefined || isPrice(price) || op === 'draft' && price === 0 || op === 'fill');
}
/* 글을 읽고 짓는 말은 화면과 한 벌로 쓴다. 본체에서 처음 쓸 때 한 번만 불러온다 */
const load = name => import(pathToFileURL(path.join(__dirname, '../renderer', name)).href);
const loadWords = () => Promise.all([load('solio-work-model.mjs'), load('solio-ask-read.mjs')]).then(list => Object.assign({}, ...list));

/* mail      견적 비서 창의 답장 입구(estimate-window.cjs의 reply)      keep  보내는 동안 그 창의 메일함 확인을 살려 두는 손잡이
   official  본체의 공식 발송(Gmail, Outlook). addresses()와 send()      work  업무 창구의 안쪽 입구. 뒤에서 가게 장부를 고칠 때 쓴다
   changed   화면에 새로 읽으라고 알린다(까닭, 카드)                     quitting  앱을 끄는 중인가      open  메일함을 브라우저로 연다 */
function createReplyDesk({ mail, keep, official = null, words = loadWords, work, open = async () => {}, changed = () => {}, quitting = () => false, now = Date.now, hold = HOLD, again = AGAIN, later = setTimeout, stop = clearTimeout }) {
  // jobs 지금 맡은 답장, going 보내고 끝을 적고 견적을 거두는 일, loose 장부에 적지 못한 끝, notes 새 글이 와서 나가지 않은 대화. era는 계정이 바뀔 때마다 오른다
  const jobs = new Map(), going = new Set(), loose = new Map(), notes = new Map();
  let tail = Promise.resolve(), loaded = null, seen = new Map(), sweeping = null, era = 0;

  const ask = async (op, input) => { try { return await mail(op, input) || { ok: false, code: 'CLOSED' }; } catch { return { ok: false, code: 'TEMPORARY' }; } };
  // 보내기는 하나씩 한다. 한 메일함에 여러 줄로 붙으면 서비스가 막기도 한다
  const inTurn = run => (tail = tail.then(run, run));

  // 되돌렸거나 끝난 것을 장부에 적는다. 그때 적지 못했으면 다음에 읽을 때 다시 적는다. 적지 못한 채 두면 답장이 「보내는 중」으로 남아 카드가 서지 않는다.
  // 그사이 로그인한 계정이 바뀌었으면 기억하지 않는다. 앞 계정의 장부는 그 계정이 다시 들어올 때 스스로 정리한다
  async function tell(op, input) {
    const at = era, got = await ask(op, input);
    if (at !== era) return got;
    if (got.ok || got.code === 'CANCELLED' || got.code === 'EARLIER') loose.delete(input.token); else loose.set(input.token, [op, input]);
    return got;
  }

  /* ── 읽기 ── */
  async function read() {
    for (const [op, input] of [...loose.values()]) await tell(op, input);
    const got = await ask('list');
    if (!got.ok) return null;
    // 보내기를 허락한 주소를 읽지 못했으면 그 메일함의 답장은 복사해 보내는 것으로 보인다
    const ways = official && got.data.targets.some(t => t.provider !== 'naver') ? await (async () => official.addresses())().catch(() => []) : [];
    try { return { list: got.data, words: await speak(), ways: new Set(ways), reading: got.reading === true }; } catch { return null; }
  }
  /* 앱이 보낼 수 있는 메일함인가. 네이버는 받기를 이은 계정으로 그대로 보내고, Gmail과 Outlook은 보내기를 따로 허락한 주소일 때만 보낸다 */
  const wayOf = (r, ways) => (r.to && (r.provider === 'naver' || ways.has(r.provider + ' ' + r.from.toLowerCase())) ? 'send' : 'copy');
  const holding = id => [...jobs.values()].find(j => j.id === id);
  function publicOf(r, ways) {
    const { send, code, ...rest } = r, job = holding(send.id), note = notes.get(send.threadId);
    return { ...rest, can: wayOf(r, ways), where: WHERE[r.provider] || '메일', reason: reasonOf(r.state, code, r.provider),
      why: note && note !== send.evidenceId ? ['앞서 누르신 답장은 그사이 손님이 새 글을 보내 나가지 않았습니다.', ...r.why] : r.why,
      ...(job ? { token: job.token } : {}) };
  }
  /* 업무 창구가 카드를 다 모은 뒤, 가게 장부의 하루 카드를 짓기 앞에 부른다. 본체 몫(번호 → 답장)과 보낼 수 있는 주소를 돌려준다 */
  function attach({ ctx, store, cards, letters, held, now: at }) {
    const { replies, hide, answers } = prepare({ ctx, store, list: letters.list, words: letters.words, now: at }), mine = new Map();
    for (let i = cards.length - 1; i >= 0; i--) if (hide.has(cards[i].id) && !cards[i].stage) cards.splice(i, 1);
    for (const [id, r] of replies) {
      let card = cards.find(c => c.id === id);
      // 앞선 방식으로 「견적을 전달했다」고 적어 둔 주문은 그 카드가 끝까지 맡는다
      if (card?.stage) continue;
      if (!card) cards.push(card = { id, kind: 'lead', title: r.title, detail: '', draft: '' });
      card.reply = publicOf(r, letters.ways);
      mine.set(r.mark, r);
    }
    for (const a of answers) heard(ctx, store, a);
    for (const r of mine.values()) unsure(ctx, store, r, at);
    sweep(letters.list, held);
    seen = mine;
    return { byMark: mine, ways: letters.ways };
  }
  /* 앱에서 보낸 견적에 온 답을 그 주문의 줄에 세운다. 업무 폴더의 메일 원본에서 읽은 것과 같은 꼴이다(solio-ops-sources.cjs의 sentLinks) */
  function heard(ctx, store, { order, at, said, ref }) {
    const key = makeLink(order), time = store.daily?.records?.[order.id]?.sentAt || order.issuedAt;
    if (!time || ctx.sentLinks?.get(key)?.answered) return;
    (ctx.sentLinks ??= new Map()).set(key, { time, last: time, job: ref, asked: at, chased: false, lone: true, refused: false, shared: 1, answered: true, unread: !said, reply: said, at, jobs: [], all: [ref] });
  }
  /* 견적은 누르신 때 보낸 것으로 적는다. 아직 나갔는지 모르는 동안에는 답이 없다고 다시 연락하시라 하지 않는다. 그 답장의 카드가 먼저 여쭙는다 */
  function unsure(ctx, store, { state, send: { quoteId, ref } }, at) {
    const order = quoteId && (state === 'unknown' || state === 'holding') && store.orders.find(o => o.id === quoteId), time = order && (store.daily?.records?.[order.id]?.sentAt || order.issuedAt);
    if (!time || ctx.sentLinks?.has(makeLink(order))) return;
    (ctx.sentLinks ??= new Map()).set(makeLink(order), { time, last: at, job: ref, asked: 0, chased: false, lone: true, refused: true, shared: 1, answered: false, unread: false, reply: '', at: 0, jobs: [], all: [ref] });
  }
  /* 나가지 않은 답장의 견적이 가게 장부에 남아 있으면 거두고(적은 바로 뒤 앱이 꺼졌을 때), 거둔 뒤에 나간 것으로 드러난 견적은 되살린다. 하지 못했으면 다음에 읽을 때 다시 한다 */
  function sweep({ spare, back }, held) {
    const busy = new Set([...jobs.values()].map(j => j.quoteId)), left = spare.filter(id => !busy.has(id)), at = era;
    if (!left.length && !back.length || sweeping || quitting()) return;
    const one = sweeping = {};
    later(async () => {
      const done = await inLedger(held, async api => [await withdraw(left, api), await restore(back, api)].includes(true));
      if (sweeping === one) sweeping = null;
      if (done && at === era) changed('');
    }, 0);
  }
  /* 가게 장부에서 견적을 거둔다. 그 앞에 주문을 답장 장부에 맡긴다. 안 나간 줄 알았던 답장이 나중에 보낸메일함에서 보이면 한 글자도 다르지 않게 되살려야 손님이 받은 주소로 답을 받는다.
     맡기지 못했으면 거두지 않고, 이미 확정하신 주문은 그대로 둔다. 가게 장부에 적지 못한 것은 다음에 읽을 때 다시 한다(sweep). 가게 장부를 고쳤는지 돌려준다 */
  const booked = (api, payload) => api.ledger(payload).then(() => true, () => false);
  async function withdraw(ids, api) {
    let wrote = false;
    for (const id of ids) {
      const { orders, daily } = api.store(), order = orders.find(o => o.id === id);
      if (order && !order.confirmed) {
        if (!(await ask('quote', { id, order: { order, record: daily?.records?.[id] || null } })).ok) continue;
        if (!(await booked(api, { cmd: 'remove', value: { id, version: order.version, approved: true, confirmed: false, change: !!order.change } }))) continue;
        wrote = true;
      }
      await ask('quote', { id, kept: false });
    }
    return wrote;
  }
  async function restore(list, api) {
    let wrote = false;
    for (const { id, order, record } of list) {
      if (!api.store().orders.some(o => o.id === id)) {
        if (!(await booked(api, { cmd: 'restore', value: { order, record } }))) continue;
        wrote = true;
      }
      await ask('quote', { id, kept: true });
    }
    return wrote;
  }
  /* 업무 창구의 줄에 서서 가게 장부를 고친다. 고쳤는지 돌려준다 */
  const inLedger = (held, run) => Promise.resolve(work(held, run)).then(done => done === true, () => false);

  /* ── 대화창에서 옮겨 온 글 ── note는 가게 장부가 그 글을 읽은 답이다(solio-studio-orders.cjs의 parse). 답장 장부에는 적지 않는다 */
  const speak = () => (loaded ??= words()).catch(e => { loaded = null; throw e; });
  const chat = async ({ ctx, store, note }) => chatReply({ ctx, store, W: await speak(), text: note.said, now: now() });
  /* 복사해 두신 글이 받은 문의로 보이면 읽은 답과 답장을 함께 준다. 아니면 null이고, 그 글은 여기를 나가지 않는다. 앞선 약속이나 돈 이야기에는 새 문의의 카드를 열지 않는다 */
  async function caught({ ctx, store, text, note }) {
    if (!looksAsk(text, note, menuOf(ctx))) return null;
    const answer = await chat({ ctx, store, note });
    return answer.held ? null : { text, note: { ...note, answer } };
  }

  /* ── 누르기 ── api는 업무 창구가 지금 줄에서 쥔 것이다: current(방금 다시 살핀 것), fresh(다시 살피기), seat(다시 살핀 것으로 갈아 쥐기), store, ledger(가게 장부에 적기), held(로그인) */
  async function act(input, api) {
    const r = api.current.letters?.byMark.get(input.mark);
    if (!r) throw refuse('STALE');
    if (input.op === 'send') return send(r, input, api);
    let undo = null;
    if (input.op === 'fill') {
      if (!isPrice(input.price)) throw error('VALUE', input.price > PRICE_MAX ? '한 개 값은 1억 원까지 적을 수 있습니다.' : '한 개 값을 숫자로 적어 주세요.');
      // 적어 주신 값으로 견적과 글을 새로 쓴다. 적던 글은 화면이 쥐고 있다가 되돌릴 때 돌려주고, 그 앞의 값은 여기서 알려 준다(note)
      const got = await ask('draft', { threadId: r.send.threadId, evidenceId: r.send.evidenceId, text: '', price: input.price });
      if (!got.ok) throw refuse(got.code);
      undo = { price: r.send.price };
    } else if (input.op === 'open') {
      // 나갔는지 볼 때는 보낸메일함이 있는 첫 화면을, 읽어 볼 때는 그 메일을 바로 연다. 받은 메일이 지워졌어도 보낸메일함은 볼 수 있다
      const got = await ask('where', r.state === 'unknown' ? { id: r.send.id } : { threadId: r.send.threadId, evidenceId: r.send.evidenceId });
      if (!got.ok) throw refuse(got.code);
      await open(got.web || got.home);
      return { fresh: null };
    } else {
      if (r.state !== 'unknown') throw refuse('STALE');
      const got = await ask('settle', { id: r.send.id, went: input.op === 'sent' });
      if (!got.ok) throw refuse(got.code);
      // 안 갔으면 함께 보낸 견적도 거둔다. 다시 보내실 때 새로 적는다
      if (input.op === 'unsent' && got.quoteId) await withdraw([got.quoteId], api);
    }
    return { fresh: await api.fresh(), undo };
  }
  /* 고쳐 적는 글을 남긴다. 방금 보인 답장에서 찾아 바로 적으므로 업무 자료를 새로 살피지 않는다. 앱이 쓴 글과 같아졌으면 지운다.
     값(price)이 함께 오면 견적 쓰기를 되돌리는 것이다. 그 앞의 값으로 돌리고, 없었으면(0) 지운다. 글은 견적을 쓰기 전에 적으시던 것이라, 새 견적의 글과 견주지 않고 그대로 돌려 놓는다 */
  async function note({ mark, text, late = false, price }) {
    const r = seen.get(mark);
    if (!r) throw refuse('STALE');
    const got = await ask('draft', { threadId: r.send.threadId, evidenceId: r.send.evidenceId, text: price === undefined && plain(text) === plain(r.send.own) ? '' : text, late, ...(price === undefined ? {} : { price }) });
    if (!got.ok) throw refuse(got.code);
    return { ok: true };
  }
  /* matched는 방금 견적을 글의 금액에 맞췄는가다. 그 값은 이미 확인하셨으므로 금액과 할인은 다시 묻지 않는다 */
  async function send(r, input, api, matched = false) {
    const { id, threadId, evidenceId, more, order } = r.send, text = plain(input.text ?? r.text), quote = input.quote === false ? null : order, at = era;
    // 기다리는 사이 로그인한 계정이 바뀌었으면 거기서 그만둔다. 앞 계정의 답장을 새 계정에 붙잡아 두지 않는다
    const same = () => { if (at !== era) throw error('AUTH_CHANGED', '로그인한 계정이 바뀌었습니다.'); };
    if (r.state !== 'ready' && r.state !== 'failed' || holding(id)) throw refuse('ALREADY');
    if (!r.to) throw refuse('NO_ADDRESS');
    if (wayOf(r, api.current.letters.ways) !== 'send') throw refuse('CLOSED');
    if (!text) throw error('VALUE', '답장 글을 적어 주세요.');
    if (!bodyOK(text)) throw refuse('VALUE');
    if (r.first && input.first !== true) throw refuse('FIRST');
    const { today } = api.current.ctx, off = quote && differs(text, r, today);
    if (off?.fit?.price && input.price === off.fit.price) {
      // 적으신 글은 그대로 두고 견적만 그 값으로 다시 셈한다. 새 견적과 한 번 더 견주고 보낸다
      const got = await ask('draft', { threadId, evidenceId, text, price: input.price });
      if (!got.ok) throw refuse(got.code);
      const seat = api.seat(await api.fresh()), found = [...seat.current.letters?.byMark.values() || []].find(x => x.send.id === id);
      same();
      if (!found) throw refuse('STALE');
      return send(found, { ...input, price: undefined }, seat, true);
    }
    // 견적은 그대로 두고 보내겠다고 하셨으면(quote) 더 적힌 것은 묻지 않는다
    if (off && !(off.fit?.keep && (input.quote === true || matched && off.news.every(x => x === '금액' || x === '할인')))) throw Object.assign(error('AMOUNT', off.say), { fit: off.fit || null });
    // 견적의 이음말을 짓는 말을 먼저 불러온다. 누른 뒤에 못 불러오면 적은 견적을 거두어야 한다
    const W = await speak().catch(() => { throw refuse('STORAGE'); });
    const got = await ask('queue', { threadId, evidenceId, text, first: input.first === true, more, edited: text !== plain(r.send.own), quote: !!quote, shown: quote ? r.quote : null });
    if (at !== era && got.ok) await ask('cancel', { token: got.token });
    same();
    if (!got.ok) throw refuse(got.code);
    const { token, quoteId } = got;
    let full = text;
    if (quote) {
      try {
        const { link } = await api.ledger({ cmd: 'issue', value: { ...quote, approved: true, source: '메일', quoteId, sent: true } });
        same();
        const made = api.store().orders.find(o => o.id === quoteId);
        full += W.quoteText(made, link, { today }).slice(W.quoteText(made, '', { today }).length);
      } catch (e) {
        // 보내지 않은 것으로 적고 견적도 거둔다. 그때 못 하면 다음에 읽을 때 한다(read, sweep). 그사이 계정이 바뀌었으면 앞 계정의 장부가 그 계정이 다시 들어올 때 스스로 정리한다
        if (at !== era) { await ask('cancel', { token }); throw e; }
        await tell('cancel', { token });
        await withdraw([quoteId], api);
        throw e;
      }
    }
    const job = { token, id, card: r.send.cardId, threadId, evidenceId, full, provider: r.provider, quoteId, name: String(api.current.ctx.canon.brandName || '').trim(), held: api.held,
      tries: 0, timer: null, running: false, given: false, dead: false, release: keep?.() || (() => {}) };
    jobs.set(token, job);
    notes.delete(threadId);
    // 새로 살핀 것을 돌려드린 뒤부터 붙잡는다. 그 전에 세면 되돌리기를 보시기도 전에 나갈 수 있다. 누른 일은 이미 받아 두었으니, 새로 살피지 못해도 되돌리기는 돌려준다
    const fresh = await api.fresh().catch(() => null);
    if (!job.dead && !job.running) wait(job, hold);
    return { fresh, undo: { op: 'unsend', token } };
  }
  /* 되돌리기. 업무 자료를 살피는 줄을 기다리지 않고 업무 창구가 바로 부른다. 기다리는 사이 붙잡는 시간이 지나면 되돌리신 답장이 나간다.
     아직 장부에 넘기지 않은 것은 여기서 멈추면 나가지 않는다. 넘긴 것은 장부가 거두어 줄 때만 되돌린 것이다. 거둘 견적의 번호를 돌려준다 */
  async function unsend(token) {
    const job = jobs.get(token), late = () => error('LATE', '이미 보내는 중이라 되돌리지 못했습니다.');
    if (!job) throw late();
    if (!job.given) { drop(job); await tell('cancel', { token }); }
    else if ((await ask('cancel', { token })).ok) drop(job);
    else throw late();
    return job.quoteId ? [job.quoteId] : [];
  }

  /* ── 보내기 ── */
  // going은 보내고 끝을 적고 견적을 거두는 데까지다. 앱을 끌 때 이것이 끝나기를 기다린다
  function start(job) {
    stop(job.timer); job.timer = null; job.running = true;
    const one = run(job).catch(() => {}).finally(() => going.delete(one));
    going.add(one);
  }
  const wait = (job, ms) => { job.running = false; job.timer = later(() => start(job), ms); };
  function drop(job) { job.dead = true; stop(job.timer); job.timer = null; jobs.delete(job.token); job.release(); }
  async function run(job) {
    const out = await inTurn(async () => {
      // 차례가 왔을 때 메일함을 새로 훑는다. 붙잡고 있던 사이에 온 글까지 보고 보낸다
      const ready = job.dead ? { ok: false } : await ask('check', { token: job.token });
      if (!ready.ok || job.dead) return ready;
      job.given = true;
      return deliver(job);
    });
    if (job.dead) return;
    // 넘기기 전에 잠깐 끊긴 것만 스스로 다시 해 본다
    const soon = out.ok ? out.state === 'queued' : out.later === true;
    if (soon) job.given = false;
    if (soon && !quitting() && job.tries < again.length) return wait(job, again[job.tries++]);
    if (out.ok && !soon) return finish(job, out.state, out.code);
    // 끝까지 가지 못했으면 어디까지 갔는지 장부만 안다. 아직 넘기기 전이었으면 나가지 않은 것이고, 아니면 모르는 것이라 견적도 남긴다
    const told = await tell('finish', { token: job.token, code: out.code });
    if (!job.dead) await finish(job, told.ok ? told.state : job.given ? 'unknown' : 'failed', told.ok ? told.code : out.code);
  }
  async function deliver(job) {
    const { token, full, name } = job;
    if (job.provider === 'naver') return ask('send', { token, text: full, fromName: name });
    const got = await ask('letter', { token });
    if (!got.ok) return got;
    const { from, to, subject, messageId, inReplyTo, references } = got.letter;
    let begun = false, stopped = '', out;
    try {
      out = await official.send({ provider: job.provider, fromAddress: from, to, subject, body: full, letter: { fromName: name, messageId, inReplyTo, references, most: LIMIT.letter },
        beforeDispatch: async () => { const b = job.dead ? { ok: false, code: 'CANCELLED' } : await ask('begin', { token }); if (!b.ok) { stopped = b.code; throw Error(b.code); } begun = true; } });
    } catch { out = { ok: false, code: 'TEMPORARY', dispatched: begun }; }
    const code = out.ok ? '' : stopped || out.code;
    if (!out.ok && !begun && ['MAIL_NETWORK', 'MAIL_TIMEOUT', 'MAIL_BUSY'].includes(code)) return { ok: true, state: 'queued', code };
    const state = out.ok ? 'sent' : out.code === 'MAIL_SEND_UNCERTAIN' || out.dispatched && !out.refused ? 'unknown' : 'failed';
    // 적지 못했으면 다음에 읽을 때 다시 적는다. 보내기를 되풀이하지는 않는다
    const told = await tell('finish', { token, state, code });
    return { ok: true, state: told.ok ? told.state : state, code };
  }
  async function finish(job, state, code = '') {
    const at = era;
    drop(job);
    if (state === 'failed') {
      if (code === 'CHANGED') notes.set(job.threadId, job.evidenceId);
      // 앱을 끄는 중이거나 거두지 못했으면 다음에 읽을 때 거둔다(sweep)
      if (job.quoteId && !quitting()) await inLedger(job.held, api => withdraw([job.quoteId], api));
    }
    // 그사이 로그인한 계정이 바뀌었으면 앞 계정의 일을 알리지 않는다
    if (at !== era) return;
    // 신호에는 손님 이름이나 글을 싣지 않는다. 나갔으면 말이 없고, 나가지 않았으면 까닭 한 줄과 그 카드의 번호다
    if (state === 'sent') changed(''); else changed(AFTER[code] || reasonOf(state, code, job.provider).say, job.card);
  }

  return {
    read, attach, act, unsend, withdraw, note, chat, caught,
    busy: () => jobs.size + going.size > 0,
    /* 앱을 끌 때. 아직 붙잡고 있는 답장을 지금 보내고 끝나기를 기다린다. 누르고 바로 창을 닫아도 나가지 않은 채 묻히지 않게 한다 */
    async flush() {
      for (const job of [...jobs.values()]) if (!job.running) start(job);
      await Promise.all(going);
    },
    /* 로그인한 계정이 바뀌었거나 이 PC의 자료를 지울 때. 붙잡고 있던 것과 기억하던 것을 모두 놓는다 */
    drop() {
      era++; sweeping = null; seen = new Map();
      for (const job of [...jobs.values()]) drop(job);
      for (const memory of [loose, notes]) memory.clear();
    },
  };
}

module.exports = { createReplyDesk, valid, reasonOf, HOLD };
