/* 받은 메일의 답장을 「오늘」에서 바로 보내는 일(2026-12-24). DOM이 없다.
   본체의 보내기 책상(src/solio-reply-desk.cjs)이 카드에 붙여 준 답장(card.reply)을 문의 묶음의 한 건으로 옮기고(replyAsk), 사장님이 고쳐 적는 글과 값을 쥐고 본체에 부탁한다(createReplyCtl).
   보내도 되는지, 두 번 나가지 않는지는 본체의 답장 장부가 정한다. 여기서는 본체가 준 상태(state, can, reason)로만 단추를 고른다.
   고쳐 적은 글은 이 조정기와 본체의 장부 두 곳에 남고, 손님의 새 글이 와도 덮지 않는다. 화면에 보이는 글과 다른 글은 나가지 않는다: 고친 글은 늘 함께 보내고, 고치지 않은 글은 답장 번호(mark)가 같은 글임을 보증한다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { clockWords } from './solio-today-schedule.mjs';
import { digits } from './solio-num-field.mjs';

export const REPLY_MAX = 3000;       // 본체가 한 통으로 받는 글자 수(src/mail-letter.cjs의 LIMIT.body)
export const REPLY_SAVE_MS = 900;    // 적기를 멈추고 이만큼 지나면 본체에도 남긴다
export const REPLY_HOLD_MS = 12000;  // 본체가 보내기를 붙잡아 두는 시간(src/solio-reply-desk.cjs의 HOLD). 그동안 되돌리기를 세운다
const PRICE_MAX = 1e8;
export const REPLY_TEXT = Object.freeze({
  late: '적으시는 사이 손님이 새 글을 보냈습니다. 새 글을 보고 고쳐 주세요.',
  open: '아직 답하지 않은 말이 있습니다.',
  hint: '답장을 적어 주세요.',
  first: '이 메일함에서 처음 보내는 답장입니다. 보내는 주소가 맞는지 확인해 주세요.',
  link: '보내면 손님이 답할 주소가 함께 들어갑니다.',
  copied: '답장을 복사했습니다. 메일함에 붙여 넣어 보내신 뒤 「보냈어요」를 눌러 주세요.',
  copyFail: '복사하지 못했습니다. 글을 직접 골라 복사해 주세요.',
  opened: '브라우저에서 메일함을 열었습니다.',
  went: '보낸 것으로 적었습니다.',
  filled: '적어 주신 값으로 견적을 새로 썼습니다.',
  over: '한 개 값은 1억 원까지 적을 수 있습니다.',
  odd: '한 개 값은 숫자 하나로 적어 주세요.',
  plain: '솔리오가 써 둔 글로 되돌렸습니다.',
  late2: '이미 보내는 중이라 되돌리지 못했습니다.',
  fail: '하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const list = v => (Array.isArray(v) ? v.map(flat).filter(Boolean) : []);
const cut = (t, max) => (t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t);
export const won = n => `${Number(n).toLocaleString('ko-KR')}원`;

const MARK = /^[0-9a-f]{24}$/, CARD = /^[\w:.\-]{1,100}$/;
/* 문의 묶음에서 이 답장의 열쇠. 답장이 붙은 카드 번호는 늘 꼴 안의 글자라 그대로 쓴다 */
export const replyKey = card => 'ops:' + str(card?.id);
const priced = v => { const n = Number(v); return Number.isSafeInteger(n) && n >= 1 && n <= PRICE_MAX ? n : 0; };
/* 부르는 이름. 「님」을 두 번 붙이지 않는다 */
const nameOf = r => { const n = cut(flat(r.to?.name).replace(/님$/, '').trim(), 24); return n ? n + '님' : ''; };

/* 카드 한 장의 답장을 문의 한 건으로. 보이지 않을 때는 null이다: 지금 보내는 중이거나(holding) 꼴이 다르다.
   mine은 조정기가 이 카드에 쥔 것이다(적던 글과 값, 막 누른 것). 단추는 { id, label, kind, … }이고 목록이 줄 계약의 꼴로 세운다. go는 큰 단추다 */
export function replyAsk(card, mine = null, now = Date.now()) {
  const r = card?.reply;
  if (!isObj(r) || !CARD.test(str(card.id)) || !MARK.test(str(r.mark)) || !['ready', 'failed', 'unknown'].includes(r.state)) return null;
  const key = replyKey(card), k = isObj(mine) ? mine : {}, on = k.on?.mark === r.mark ? k.on : {}, here = typeof k.text === 'string';
  const text = here ? k.text : str(r.text), empty = !text.trim(), typed = here || r.edited === true;
  const late = here ? k.said !== r.said : r.late === true, looked = k.looked === r.said, name = nameOf(r), quote = isObj(r.quote) ? r.quote : null;
  // 고친 글이 견적과 어긋나 본체가 한 번 물었다. fit은 이어 갈 길이다(src/solio-reply-desk.cjs의 differs)
  const off = isObj(on.off) ? on.off : null, fit = isObj(off?.fit) ? off.fit : {};
  const run = (op, more = {}) => ({ run: { ops: { id: card.id, reply: { op, key, mark: r.mark, ...more } } } }), at = (what, more = {}) => ({ run: { reply: { do: what, ...more } } });

  const consent = on.ask ? { head: REPLY_TEXT.first, listTitle: '보내는 주소', list: [flat(r.from)], market: r.to?.address ? `받는 주소: ${flat(r.to.address)}` : '', confirm: '이 주소로 보내기', cancel: '닫기' } : null;
  const send = (label, more = {}, id = 'send') => {
    if (r.first === true && !on.ask && !on.sure) return { id, label, kind: 'do', ...at('ask', more) };
    return { id, label, kind: 'do', ends: true, consent, ...run('send', { ...(r.first === true ? { first: true } : {}), ...more }) };
  };
  const go = (id, label, kind, more) => ({ id, label, kind, ...more });
  const box = go('mail', r.state === 'unknown' ? '보낸메일함 열기' : '메일함 열기', 'open', run('open'));
  const room = go('estimate', '견적 비서에서 보기', 'open', { run: { ops: { id: card.id, estimate: true } } });
  const shut = go('seen', '답하지 않고 끝내기', 'mark', { ends: true, undo: true, aside: true, run: { ops: { id: card.id, mark: 'seen' } } });
  const write = label => go('write', label, 'do', at('write'));
  const plain = go('plain', '처음 글로 되돌리기', 'do', run('plain'));
  // 적어 두신 값은 그때 보던 상품의 것이다. 손님의 새 글로 상품이 달라졌으면 그 값을 쓰지 않는다
  // 숫자로 읽지 못한 글(raw)은 칸에 그대로 두고, 견적을 쓰려고 누르시면 까닭을 말한다
  const item = flat(r.item), cost = k.item === item ? str(k.price) : '', raw = k.item === item && !cost ? str(k.raw) : '', price = priced(cost), over = Number(cost) > PRICE_MAX, fill = label => go('fill', label, 'do', { disabled: !price && !raw, ...run('fill', { price }) });

  const why = isObj(r.reason) ? r.reason : null, name2 = str(why?.name);
  /* 값 칸을 세울 때: 값만 있으면 견적이 되는 문의이거나, 고친 글의 금액만으로는 견적을 맞출 수 없다(fit.ask). 비워 둔 답장을 직접 쓰시겠다고 하면(write) 다시 찾으실 때까지 값 칸을 접는다 */
  const pricing = r.state !== 'unknown' && !!(on.price || (r.need === 'price' && !on.write));
  // 적으시는 사이 온 새 글은 값을 적어 두셨어도 먼저 보시게 한다. 답하지 않은 말이 남은 글도 그렇다. 앱이 보내지 못해 복사해 가시는 메일함에서도 차례는 같다
  const unseen = late && !looked && !empty, first = !looked && !empty && (late || (list(r.open).length > 0 && !typed));
  /* 고쳐 적으신 글이 견적과 함께 나갈 때는 단추에 그 견적의 합계를 적는다. 본체가 글과 견적을 견주어 여쭙지만(solio-reply-match.cjs) 처음 듣는 말은 지나칠 수 있다. 무엇이 함께 나가는지는 늘 누르는 자리에서 보인다 */
  const both = label => (typed && quote ? `${won(quote.amount)} 견적과 함께 보내기` : label), copy = go('copy', '답장 복사', 'copy', run('copy')), told = go('sent', '보냈어요', 'mark', { ends: true, undo: true, run: { ops: { id: card.id, mark: 'sent' } } });
  let acts;
  if (r.state === 'unknown') acts = [box, go('went', '갔어요', 'do', { ends: true, ...run('sent') }), go('back', '안 갔어요', 'do', run('unsent'))];
  else if (consent) acts = [send('보내기', on.ask)];
  // 글에 새로 적으신 금액은 견적이 따라간다. 금액이 바뀌는 일이라 얼마로 보내는지 한 번 더 보여 드린다
  else if (off) acts = [...(fit.price ? [send(`${won(fit.amount)}으로 보내기`, { price: fit.price })] : fit.keep ? [send('이대로 보내기', { quote: true })] : pricing ? [fill('견적 쓰기')] : []),
    send('견적 없이 글만 보내기', { quote: false }, 'bare'), plain, shut];
  // 값을 적으시면 견적이 큰 단추가 된다. 적기 전에는 써 둔 답장(「지금은 없는 상품입니다」)을 그대로 보낼 수 있다. 너무 큰 값이면 큰 단추를 보내기로 바꾸지 않고 까닭을 말한다
  else if (pricing && !unseen && (empty || price || over || raw)) acts = [fill('견적 쓰기'), ...(empty ? [write('직접 답장 쓰기')] : r.can === 'send' ? [send('이대로 보내기')] : []), box, shut];
  else if (r.can !== 'send') acts = empty ? [box, room, shut] : first ? [write(late ? '새 글 보고 고치기' : '답 더 적기'), copy, told, shut] : [copy, box, told, shut];
  else if (empty) acts = [write('답장 쓰기'), r.need === 'price' ? go('price', '값 적기', 'do', at('price')) : room, box, shut];
  else if (name2 === 'RECONNECT') acts = [{ ...room, label: '메일함 다시 잇기' }, send('다시 보내기'), box, shut];
  else if (name2 === 'UNREAD') acts = [box, send('다시 보내기'), room, shut];
  else if (first) acts = [write(late ? '새 글 보고 고치기' : '답 더 적기'), send(both('이대로 보내기')), box, shut];
  else acts = [send(both(r.state === 'failed' ? '다시 보내기' : '보내기')), typed && r.state === 'ready' ? plain : room, box, shut];

  // 견적이 함께 나가면 본체가 글 끝에 손님이 답할 주소를 붙인다. 보신 글보다 더 나가는 것이라 보내시기 전에 알린다
  const link = !!quote && r.can === 'send' && on.ask?.quote !== false && acts.some(a => a.id === 'send');

  const title = cut(flat(r.title), 60);
  return {
    id: key, key, who: name ? `${name} 문의` : cut(title || '받은 문의', 28), when: clockWords(r.at, now), at: Number(r.at) || 0, rank: r.state === 'ready' ? 1 : 0,
    said: [title, str(r.said)].filter(Boolean).join('\n'), draft: '', note: pricing && over ? REPLY_TEXT.over : off ? flat(off.say) : flat(why?.say), fail: pricing && over || (off ? !(fit.price || fit.keep) : !!why), fp: ['reply', str(r.said), String(r.at), r.state === 'ready' ? '' : `${r.state}:${name2}`],
    acts, go: acts[0].id, made: !empty, quote: !!quote, stuck: r.state !== 'ready', way: r.state === 'unknown' ? 'tell' : r.can === 'send' ? 'send' : 'copy',
    write: {
      key, live: here, titled: !!title, rev: Number(k.rev) || 0, lock: r.state === 'unknown', focus: isObj(k.focus) ? k.focus : null,
      show: here || !(pricing && empty), text, hint: REPLY_TEXT.hint, max: REPLY_MAX, label: quote ? '답장과 견적' : '답장', to: flat(r.to?.address), tip: link ? REPLY_TEXT.link : '',
      late: late ? REPLY_TEXT.late : '', open: r.state === 'unknown' ? [] : list(r.open), openTitle: REPLY_TEXT.open, why: list(r.why),
      quote: quote ? [flat(quote.label), won(fit.price ? fit.amount : quote.amount)] : null, price: pricing ? { label: `${item || '상품'}${r.per === '' ? '' : ` 한 ${flat(r.per) || '개'}`} 값`, value: cost || raw } : null,
    },
  };
}
/* 못 보낸 것이 먼저이고, 그다음은 먼저 보내신 손님부터다. 다른 원천의 문의는 오던 차례를 지킨다 */
export const replyOrder = (a, b) => (a.rank ?? 1) - (b.rank ?? 1) || (a.at ?? 0) - (b.at ?? 0);

/* 첫인사가 읽는 셈: 문의 수(n), 글을 써 둔 수(made), 견적까지 쓴 수(quotes), 못 보낸 수(stuck), 모두 밤사이에 왔는지(night).
   밤새는 어제 저녁 6시 뒤에 온 것이고, 낮 12시가 지나면 밤새라고 하지 않는다. 온 때를 모르는 문의가 섞이면 말하지 않는다 */
export function replyTally(asks, now = Date.now()) {
  const eve = new Date(now), noon = eve.getHours() >= 12;
  eve.setDate(eve.getDate() - 1); eve.setHours(18, 0, 0, 0);
  return { n: asks.length, made: asks.filter(a => a.made ?? !!flat(a.draft)).length, quotes: asks.filter(a => a.quote === true).length, stuck: asks.filter(a => a.stuck === true).length,
    night: !noon && asks.length > 0 && asks.every(a => a.at >= eve.getTime()) };
}
/* 몽글이 문의 카드를 내밀 때의 말. 써 둔 것만 써 뒀다고 한다 */
export function replySay(m) {
  const { n = 0, made = 0, quotes = 0, stuck = 0, night = false } = isObj(m) ? m : { n: m, made: m }, what = quotes ? '답장이랑 견적' : '답장';
  if (stuck) return '못 보낸 답장이 있어! 같이 보자!';
  if (n <= 1) return `${night ? '밤새 ' : ''}문의가 왔어! ${made ? `${what} 써 뒀어!` : '같이 답하자!'}`;
  if (!made) return `${night ? '밤새 ' : ''}문의 ${n}건 왔어! 같이 답하자!`;
  if (made < n) return `${night ? '밤새 ' : ''}문의 ${n}건! ${made}건은 답장 써 뒀어!`;
  return night ? `밤새 문의 ${n}건! ${what} 써 뒀어!` : `문의 ${n}건, ${what} 써 뒀어!`;
}

/* 답장의 조정기. 계정 하나의 적던 글과 값, 막 누른 것을 카드마다 쥔다.
   data() 지금 가게 판, take(판) 본체가 준 새 판으로 바꾸기, reread() 새로 읽기(약속), send(부탁) 본체에 보내기(약속), copy(글) 복사, say(글) 알림 한 줄, returned(열쇠) 보내기로 한 답장이 나가지 않았다 */
export function createReplyCtl({ account = () => null, data = () => null, take = () => {}, reread = async () => false, send = async () => null, copy = async () => false, render = () => {}, say = () => {}, returned = () => {}, setTimer = null, clearTimer = null } = {}) {
  let who = null, kept = new Map(), no = 0, disposed = false;
  const rest = k => { if (k.timer != null) { try { clearTimer?.(k.timer); } catch { /* 없어도 된다 */ } k.timer = null; } };
  /* 계정이 바뀌면 앞 계정의 손님 글과 적던 글을 모두 버린다 */
  function sync() {
    const acct = account() || null;
    if (acct === who) return;
    for (const k of kept.values()) rest(k);
    who = acct; kept = new Map();
  }
  const cards = () => (Array.isArray(data()?.cards) ? data().cards : []);
  const cardOf = key => cards().find(c => isObj(c?.reply) && replyKey(c) === key) || null;
  /* text 적던 글(고치지 않았으면 null), said 그때 보던 손님 글, saved 본체에 남긴 글, price 적던 값과 raw 숫자로 읽지 못한 글과 item 그때 보던 상품, rev 앱이 글을 바꾼 번호, looked 글 칸에 다녀온 손님 글, on 이 답장 번호에서만 뜻이 있는 것(값 칸, 첫 확인, 견적과 어긋난 글) */
  const slot = key => { if (!kept.has(key)) kept.set(key, { text: null, said: '', saved: null, price: '', raw: '', item: '', rev: 0, looked: null, on: null, focus: null, timer: null, saving: null }); return kept.get(key); };
  const turn = (k, mark, more) => { k.on = { ...(k.on?.mark === mark ? k.on : {}), mark, ...more }; };
  const look = (k, on) => { k.focus = { on, n: ++no }; };
  /* 이 답장을 어떻게 보낼지 고르신 것: 견적을 빼거나 그대로 두기(quote), 글에 새로 적으신 값(price) */
  const terms = ({ quote, price }) => ({ ...(typeof quote === 'boolean' ? { quote } : {}), ...(price ? { price } : {}) });
  const ask = input => Promise.resolve().then(() => send({ action: 'reply', ...input })).catch(() => null);

  /* 적던 글을 본체에도 남긴다. 하나씩 차례로 보내고, 그사이 판이 바뀌어 거절당하면 새로 읽고 한 번 더 남긴다. 남기지 못해도 글은 화면에 그대로 있다 */
  function save(key) {
    const mine = kept, k = kept.get(key);
    if (!k) return Promise.resolve();
    rest(k);
    const text = k.text, open = () => mine === kept && k.text === text && ['ready', 'failed'].includes(cardOf(key)?.reply.state);
    if (typeof text !== 'string' || text === k.saved || !open()) return k.saving || Promise.resolve();
    const put = async again => {
      if (!open()) return;
      const r = cardOf(key).reply, res = await ask({ op: 'draft', mark: r.mark, text, ...(k.said !== r.said ? { late: true } : {}) });
      if (mine !== kept) return;
      if (res?.ok === true) k.saved = text; else if (res?.code === 'STALE' && !again && await reread()) await put(true);
    };
    return (k.saving = Promise.resolve(k.saving).then(() => put(false)).catch(() => {}));
  }

  /* 화면 안에서 끝나는 일: 글 칸으로 가기(write), 값 칸 펼치기(price), 첫 발송의 주소 확인을 펼치고(ask) 닫기(close) */
  function local({ key = '', do: what = '', ...more } = {}) {
    sync();
    const r = cardOf(key)?.reply;
    if (!r) return false;
    const k = slot(key);
    if (what === 'write') { k.looked = k.said = r.said; turn(k, r.mark, { write: !(k.text ?? str(r.text)).trim(), price: false }); look(k, 'text'); }
    else if (what === 'price') { turn(k, r.mark, { price: true }); look(k, 'price'); }
    else if (what === 'ask') turn(k, r.mark, { ask: terms(more) });
    else if (what === 'close') turn(k, r.mark, { ask: null });
    else return false;
    render();
    return true;
  }
  /* 글 칸과 값 칸. 이름은 reply:<text, price, rest>:<열쇠>이고 rest는 칸을 떠났다는 뜻이다 */
  function field(name, value) {
    sync();
    const m = /^reply:(text|price|rest):(ops:[\w:.\-]{1,100})$/.exec(str(name));
    if (!m || typeof value !== 'string' || !who) return false;
    const key = m[2], r = cardOf(key)?.reply, k = slot(key);
    if (m[1] === 'rest') { void save(key); return true; }
    if (m[1] === 'price') { const price = digits(value).slice(0, 12); Object.assign(k, { price, raw: price ? '' : value.trim().slice(0, 20), item: flat(r?.item) }); }
    else {
      // 적으시는 사이 새 글이 왔으면 보셨다고 하실 때까지(write) 알린다. 그래서 처음 적기 시작할 때 보던 글만 적어 둔다
      if (r && k.text === null) k.said = r.said;
      k.text = value.slice(0, REPLY_MAX);
      if (r && k.on?.off) turn(k, r.mark, { off: null, price: false });
      rest(k);
      if (typeof setTimer === 'function') { const mine = kept; k.timer = setTimer(() => { k.timer = null; if (mine === kept && !disposed) void save(key); }, REPLY_SAVE_MS); }
    }
    render();
    return true;
  }

  /* 단추의 일을 본체에 부탁한다. 답은 목록 조정기의 꼴({ ok, note, say, undo, copied, stale })이다 */
  async function act({ id = '', reply = {} } = {}, still = () => true) {
    sync();
    const { op, key, mark, ...more } = reply, mine = kept, k = slot(key), back = r2 => ({ id, reply: { key, ...r2 } });
    const shown = () => { const r = cardOf(key)?.reply; return { r, text: k.text ?? str(r?.text), typed: k.text !== null || r?.edited === true, said: k.text !== null ? k.said : r?.late === true ? '' : str(r?.said) }; };
    // 늦게 닿은 저장이 새로 쓴 글을 덮지 않게, 하던 저장을 마저 끝내고 부탁한다
    rest(k);
    if (k.saving) await k.saving;
    const { r, text, typed, said } = shown();
    if (op === 'copy') return await copy(text) === true ? { ok: true, copied: true, note: REPLY_TEXT.copied } : { ok: false, note: REPLY_TEXT.copyFail };
    // 되돌리기. 새로 쓴 견적은 본체에서도 그 앞의 값으로 돌려야 함께 빠진다. 적으셨던 값은 값 칸에 돌려 둔다
    if (op === 'put') {
      if (more.price !== undefined) {
        const res = await ask({ op: 'draft', mark: str(r?.mark) || mark, text: more.text ?? '', price: more.price, ...(more.text && more.said !== r?.said ? { late: true } : {}) });
        if (mine !== kept || !still()) return { stale: true };
        if (res?.ok !== true) return refused(key, op, more, res, still);
        await reread();
        if (mine !== kept || !still()) return { stale: true };
        Object.assign(k, { price: str(more.value), raw: '', item: str(more.item), on: null });
      }
      Object.assign(k, { text: more.text ?? null, said: str(more.said), saved: more.price === undefined ? k.saved : more.text ?? null, rev: k.rev + 1 });
      void save(key);
      return { ok: true };
    }
    if (op === 'fill' && !more.price) return { ok: false, note: REPLY_TEXT.odd };
    const input = op === 'unsend' ? { op, token: more.token } : op === 'plain' ? { op: 'draft', mark, text: '' } : op === 'fill' ? { op, mark, price: more.price }
      : op === 'send' ? { op, mark, ...(typed ? { text } : {}), ...(more.first ? { first: true } : {}), ...terms(more) } : { op, mark };
    const res = await ask(input);
    if (mine !== kept || !still()) return { stale: true };
    if (res?.ok !== true) return refused(key, op, more, res, still);
    if (op === 'plain') await reread(); else if (isObj(res.data)) take(res.data);
    if (mine !== kept || !still()) return { stale: true };
    if (op === 'send') {
      kept.delete(key);
      const to = r ? nameOf(r) : '', what = isObj(r?.quote) && more.quote !== false ? '답장과 견적을' : '답장을';
      return { ok: true, say: `${to ? to + '께 ' : ''}${what} 보냅니다.`, undo: isObj(res.undo) ? back({ op: 'unsend', token: res.undo.token }) : null, hold: REPLY_HOLD_MS };
    }
    if (op === 'fill' || op === 'plain') {
      const wrote = typed && text.trim() ? { text, said } : {}, was = k.item;
      // 새로 쓴 글에는 적으셨던 답이 없다. 아직 답하지 않은 말이 있으면 다시 그것부터 보시게 한다
      Object.assign(k, { text: null, saved: null, price: '', raw: '', item: '', on: null, rev: k.rev + 1, looked: null });
      // 값을 잘못 적으셨을 수 있어, 새로 쓴 견적은 적던 글이 없었어도 되돌릴 수 있다
      if (op === 'fill') return { ok: true, say: REPLY_TEXT.filled, undo: back({ op: 'put', ...wrote, price: isObj(res.undo) ? Number(res.undo.price) || 0 : 0, value: String(more.price), item: was }) };
      return wrote.text ? { ok: true, say: REPLY_TEXT.plain, undo: back({ op: 'put', ...wrote }) } : { ok: true };
    }
    // 못 보낸 까닭이 서 있는 카드에서는 그 까닭을 덮지 않는다
    return op === 'open' && r?.state === 'ready' ? { ok: true, note: REPLY_TEXT.opened } : { ok: true, say: op === 'sent' ? REPLY_TEXT.went : '' };
  }
  /* 본체가 받지 않았다. 까닭은 본체의 글 그대로 보인다. 그사이 답할 것이 없어져 카드가 빠졌으면 알림으로 말한다 */
  async function refused(key, op, more, res, still) {
    const why = str(res?.message) || (op === 'unsend' ? REPLY_TEXT.late2 : REPLY_TEXT.fail), code = str(res?.code), k = slot(key), mark = cardOf(key)?.reply.mark;
    if (op === 'send' && mark && code === 'FIRST') { turn(k, mark, { ask: terms(more) }); return { stale: true }; }
    if (op === 'send' && mark && code === 'AMOUNT') {
      // 보내는 주소는 이미 확인하셨으면(sure) 다시 여쭙지 않는다
      turn(k, mark, { off: { say: why, fit: res.fit }, ask: null, sure: more.first === true, price: res.fit?.ask === true });
      if (res.fit?.ask) look(k, 'price');
      return { stale: true };
    }
    if (code !== 'STALE') return { ok: false, note: why };
    await reread();
    if (!still()) return { stale: true };
    if (cardOf(key)) return { ok: false, note: why };
    say(why);
    return { stale: true };
  }

  return {
    field, act, local,
    /* 목록이 카드를 지을 때 읽는다(열쇠 → 이 카드에 쥔 것) */
    kept() { sync(); return kept; },
    /* 본체의 신호: 메일을 새로 읽었거나, 보내기로 한 답장이 끝났다. 나가지 않았으면 까닭(say)과 카드 번호(id)가 온다 */
    heard({ say: why = '', id = '' } = {}) {
      sync();
      if (disposed || !who) return;
      if (str(why)) { if (CARD.test(str(id))) returned('ops:' + id); say(why); }
      void reread().then(ok => { if (ok && !disposed) render(); });
    },
    /* 창이 닫히거나 화면이 새로 뜬다. 막 적으신 글도 본체에 남긴다. 화면이 곧 없어지므로 하던 저장을 기다리지 않고 바로 부탁한다 */
    flush() {
      if (disposed) return;
      sync();
      for (const [key, k] of kept) {
        const r = cardOf(key)?.reply;
        rest(k);
        if (typeof k.text === 'string' && k.text !== k.saved && ['ready', 'failed'].includes(r?.state)) void ask({ op: 'draft', mark: r.mark, text: k.text, ...(k.said !== r.said ? { late: true } : {}) });
      }
    },
    dispose() { disposed = true; for (const k of kept.values()) rest(k); kept = new Map(); },
  };
}
