/* 받은 문의 하나로 답장과 견적(2026-12-23 「첫날 3분」). DOM이 없다.
   가게 정보부터 적게 하지 않는다. 받은 글을 붙여 넣으면 이 PC가 읽고, 읽지 못한 칸만 여쭌 뒤, 답장과 견적을 바로 내민다.
   차례는 문의 넣기(paste), 빈칸 채우기(fill), 완성(made) 셋이고, 읽기와 견적은 모두 가게 업무의 본체(solio-studio-service.cjs)가 한다.
   글을 칸으로 읽는 일은 가게 업무의 「새 견적」과 같은 solio-ask-read.mjs가 맡는다. 짐작한 값은 늘 고칠 수 있는 칸이나 읽은 내용으로 보여 드리고 확인을 받는다.
   예시는 읽기와 셈까지만 하고 장부에 적지 않는다. 손님께 보내는 일은 늘 사장님이 하고, 이 모듈은 「보냈어요」를 눌렀을 때만 보냈다고 적는다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { ASK, apartWords, countKo, dayKo, inSheet, josa, likeWords, num, numOf, orderName, perOf, plusWords, quoteMiss, quoteText, quoteTotal, readWork, sheetBits, stepWords, unitKo, wayWords, won } from './solio-work-model.mjs';
import { ASK_FIELDS, ASK_NAMES as LABEL, andWords, askRead, askTitle, dayPrice } from './solio-ask-read.mjs';
import { clockKo } from './solio-today-work.mjs';

export const ASK_KEY = 'synk.solio.start.';     // 첫 문의를 넣어 봤는지: { v: 1, at, how: 'done' | 'later' }
export const ASK_TEXT_MAX = 12000;
export const ASK_IMAGE_MAX = 6 * 1024 * 1024;
const DAY_MS = 86400000, WEEK = '일월화수목금토';
/* 하나만 찾는 문의에는 「가격」, 수량을 여쭙거나 여러 개면 「한 개 가격」이다. 가격표에 세는 말(per)을 적은 상품이면 「한 벌 가격」이다 */
const labelOf = (k, v, asks, per = '') => (k === 'price' && (asks.includes('count') || numOf(v.count) > 1) ? `한 ${unitKo(per)} 가격` : LABEL[k]);
const FIELD = Object.freeze({
  item: { kind: 'text', max: 48, hint: '예: 딸기 케이크 1호' }, price: { kind: 'num', max: 13, unit: '원', hint: '예: 42,000' }, count: { kind: 'num', max: 3, unit: '개', hint: '' }, date: { kind: 'date' }, time: { kind: 'time' },
});
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v : []);
const flat = v => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const pad = n => String(n).padStart(2, '0');
const localDay = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const plus = (day, n) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

/* 예시 문의. 요일은 언제 눌러도 며칠 뒤가 되게 오늘에서 셈한다 */
export function askSample(today) {
  const day = WEEK[new Date(plus(today, 3)).getUTCDay()];
  return { text: `안녕하세요! ${day}요일 오후 3시에 딸기 케이크 1호 하나 될까요? 가격도 알려 주세요.`, item: '딸기 케이크 1호', price: '42000' };
}

const plain = v => str(v).normalize('NFKC').replace(/\s/g, '').toLowerCase();
const whenWords = (v, today) => [v.date ? dayKo(v.date, today) : '', v.time ? clockKo(v.time) : ''].filter(Boolean).join(' ');
/* 여쭙지 않은 칸은 읽은 내용으로 보인다 */
export function askFacts(v, asks, today, per = '') {
  const has = k => !asks.includes(k) && !!v[k], rows = [];
  if (has('item')) rows.push([LABEL.item, v.item]);
  if (has('price')) rows.push([labelOf('price', v, asks, per), won(numOf(v.price) || 0)]);
  const when = whenWords({ date: has('date') ? v.date : '', time: has('time') ? v.time : '' }, today);
  if (when) rows.push([has('date') ? LABEL.date : LABEL.time, when]);
  if (has('count')) rows.push([LABEL.count, countKo(numOf(v.count), { unit: unitKo(per) })]);
  return rows;
}

/* 짐작해 채운 칸은 이름을 짚어 함께 보시게 한다. 고친 칸은 더 짐작이 아니다. 예시는 읽은 것이 정해져 있어 말하지 않는다 */
const guessSay = s => (s.sample ? '' : [s.guessed.length ? `${josa(andWords(s.guessed.map(k => LABEL[k])), '은/는')} 짐작한 것${s.blank ? '이니 맞는지 봐 주세요' : '입니다'}.` : '', likeWords(s.like), apartWords(s.apart) || plusWords(s.plus) || stepWords(s.steps), wayWords(s.way, '사무실의 가게 업무에서 더해')].filter(Boolean).join(' '));

const TEXT = Object.freeze({
  parse: '글을 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  stop: '취소나 거절로 보이는 글입니다. 새로 받은 문의를 넣어 주세요.',
  change: '이미 받은 주문을 바꿔 달라는 글로 보입니다. 그 주문은 사무실의 가게 업무에서 고쳐 주세요.',
  image: '그림에서 글을 읽지 못했습니다. 글로 붙여 넣어 주세요.',
  imageKind: '6MB 이하의 PNG나 JPG 그림을 넣어 주세요.',
  make: '견적을 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  copied: '답장을 복사했습니다. 손님 대화창에 붙여 넣어 보내 주세요.',
  copyFail: '복사하지 못했습니다. 위의 글을 골라 직접 복사해 주세요.',
  sent: '보냈다고 적지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  moved: '업무 폴더가 바뀌어 받은 글만 남겼습니다. 아래 단추를 누르시면 새 가게의 가격표로 다시 읽습니다.',
});

/* 조정기. send(cmd, value)는 본체의 답({ ok, model, response } 또는 { ok: false, code, message })을 주고, copy(글)는 복사했는지다.
   run.made(견적): 새 견적이 생겼다. run.sent({ id, title, token }): 보냈다고 적었다(token은 되돌리기 표). run.later(): 나중에 하기로 했다 */
export function createTodayAskCtl({ now = Date.now, store = null, render = () => {}, account = () => null, shop = () => '', send = async () => ({ ok: false }), copy = async () => false, run = {} } = {}) {
  let key = 0, disposed = false;
  const fresh = (more = {}) => ({ key: ++key, step: 'paste', text: '', shot: false, sample: null, busy: '', note: '', fail: false, want: '', values: { item: '', price: '', count: '', date: '', time: '' }, asks: [], guessed: [], like: '', apart: false, sheet: '', rough: false, auto: null, week: null, per: '', unit: null, title: '', order: null, sure: '', agreed: [], tried: false, copied: false, shown: '', ...more });
  let st = { account: null, shop: '', memo: undefined, s: fresh() };
  function sync() {
    const acct = account() || null, here = str(shop());
    if (acct !== st.account) st = { account: acct, shop: here, memo: undefined, s: fresh() };
    // 업무 폴더를 바꾸시면 앞 가게의 가격표로 읽은 것은 맞지 않는다. 받은 글만 남겨 다시 읽고, 답장까지 만든 글은 새로 시작한다
    else if (here && here !== st.shop) { const { step, text, shot, sample } = st.s; st = { ...st, shop: here, ...(st.shop ? { s: fresh(sample || step === 'made' ? {} : { text, shot, ...(step === 'fill' ? { note: TEXT.moved } : {}) }) } : {}) }; }
  }
  const read = () => { try { return st.account ? store?.get?.(ASK_KEY + st.account) || null : null; } catch { return null; } };
  function memo() {
    if (st.memo === undefined) { let v = null; try { v = JSON.parse(read() || 'null'); } catch { v = null; } st.memo = isObj(v) && v.v === 1 ? v : null; }
    return st.memo;
  }
  /* 본체의 답을 기다리는 사이 계정이 바뀌었으면 부탁한 계정(acct)의 것으로 적는다 */
  function keepMemo(how, acct = st.account) {
    if (!acct || (acct === st.account && memo()?.how === 'done')) return;
    const v = { v: 1, at: now(), how };
    if (acct === st.account) st.memo = v;
    try { store?.set?.(ASK_KEY + acct, JSON.stringify(v)); } catch { /* 저장하지 못하면 다음에 한 번 더 권한다 */ }
  }
  const today = () => localDay(now());
  const alive = s => !disposed && st.s === s && (account() || null) === st.account;
  function say(s, note, fail = false, want = '') { Object.assign(s, { note, fail, want }); }
  const why = (r, plain) => (r?.code === 'VALUE' && str(r.message) ? r.message : plain);

  async function readText(s) {
    const text = s.text.trim();
    if (!text || s.busy) return;
    s.busy = 'read'; say(s, ''); render();
    const r = await send('parse', { text });
    if (!alive(s)) return;
    s.busy = '';
    if (r?.ok !== true || !isObj(r.response)) say(s, why(r, TEXT.parse), true);
    else if (r.response.stop) say(s, TEXT.stop, true);
    else { const got = askRead(text, r.response, today(), s.sample, s.shot); Object.assign(s, { step: 'fill', values: got.values, asks: got.asks, guessed: got.guessed, like: got.like, apart: got.apart, plus: got.plus, steps: got.steps, sheet: got.sheet, rough: got.rough, auto: got.loose ? { item: got.values.item, price: got.values.price, like: got.like } : null, way: r.response.way, week: got.week, per: got.per, unit: { item: got.values.item, per: got.per }, units: s.sample ? [] : list(r.response.units), title: got.title, blank: got.blank.length, order: null, sure: '', agreed: [], want: got.blank[0] || '', note: r.response.change === true ? TEXT.change : '' }); }
    render();
  }
  async function readImage(s, image) {
    if (s.busy) return;
    if (!isObj(image) || !str(image.data) || image.bad) { say(s, image?.bad ? TEXT.imageKind : TEXT.image, true); render(); return; }
    s.busy = 'image'; say(s, ''); render();
    const r = await send('capture', { image: image.data });
    if (!alive(s)) return;
    s.busy = '';
    const text = str(r?.response?.text).trim();
    if (r?.ok !== true || !text) { say(s, TEXT.image, true); render(); return; }
    Object.assign(s, { text, shot: true, sample: null });
    await readText(s);
  }
  async function make(s) {
    if (s.busy) return;
    const acct = st.account, v = s.values, miss = quoteMiss({ ...v, rush: false });
    if (miss) { say(s, miss, true, ASK_FIELDS.find(k => !v[k].trim()) || (numOf(v.price) > 0 ? 'count' : 'price')); render(); return; }
    const input = { source: s.shot ? '카톡 캡처' : '대화 입력', item: v.item.trim(), price: numOf(v.price), count: numOf(v.count), date: v.date, time: v.time, leadMinutes: null, rate: 0, rush: false, terms: '', image: '', ...(s.agreed.length ? { agreed: s.agreed } : {}) };
    s.busy = 'make'; say(s, ''); render();
    const p = await send('preview', input);
    if (!alive(s)) return;
    const o = p?.response, stop = (note, want = '') => { s.busy = ''; say(s, note, true, want); render(); };
    if (p?.ok !== true || !isObj(o)) { stop(why(p, TEXT.make)); return; }
    // 받을 수 없는 때이면 날과 시각을, 가격표와 다르면 금액을 다시 여쭌다. 준비시간이나 쉬는 날에 걸려도 이미 약속하셨으면 한 번 더 눌러 그대로 만드신다. 지난 시각은 넘기지 못한다
    if (o.reason) {
      const agree = list(o.agree);
      s.asks = ASK_FIELDS.filter(k => s.asks.includes(k) || k === 'date' || k === 'time');
      s.agreed = [...s.agreed, ...agree];
      stop(`${o.reason} ${agree.length ? '이미 약속하셨거나 맞출 수 있으면 한 번 더 눌러 주세요. 아니면 ' : ''}받는 날이나 시각을 바꿔 주세요.`, 'time');
      return;
    }
    if (o.priceWarning && s.sure !== o.priceWarning) { s.asks = ASK_FIELDS.filter(k => s.asks.includes(k) || k === 'price'); s.sure = o.priceWarning; stop(`${/평소 가격|받는 날/.test(o.priceWarning) ? '' : '가격표와 다른 금액입니다. '}${o.priceWarning} 지금 적힌 ${won(input.price)}으로 만들려면 한 번 더 눌러 주세요.`, 'price'); return; }
    if (s.sample) { Object.assign(s, { busy: '', step: 'made', order: { ...o.order, sample: true } }); render(); return; }
    const seen = await send('open', {});
    if (!alive(s)) return;
    if (seen?.ok !== true) { stop(why(seen, TEXT.make)); return; }
    const had = new Set(readWork(seen.model).orders.map(x => x.id));
    const r = await send('issue', { ...input, approved: true, checkedDifference: o.priceWarning || '' });
    if (r?.ok === true) keepMemo('done', acct);
    if (!alive(s)) return;
    const w = r?.ok === true ? readWork(r.model) : null, made = w?.orders.find(x => !had.has(x.id));
    if (!made) { stop(why(r, TEXT.make)); return; }
    Object.assign(s, { busy: '', step: 'made', order: made });
    render();
    await learn(s, r.model, made);
  }
  /* 방금 적은 품목과 가격을 가게에 적어 두어 다음 문의부터 저절로 채운다. 가격표에 이미 있으면 그대로 둔다.
     크기마다 따로 적어 두신 품목(「딸기 케이크 1호 42,000원, 2호 52,000원」의 딸기 케이크)이나 모르는 말과 함께 적어 두신 품목(「매직 8만원부터」)이면 이번 값이 다음 손님의 값이 아닐 수 있어 적지 않고, 다음에도 가격표를 보여 드리며 여쭌다 */
  async function learn(s, model, o) {
    run.made?.(o);
    const is = x => y => str(x?.item).replace(/\s/g, '') === str(y?.item).replace(/\s/g, ''), saved = model?.daily?.setup?.saved, known = list(model?.daily?.setup?.known);
    if (list(model?.catalog).some(is(o)) || !isObj(saved) || inSheet(s.sheet, o.item, s.rough)) return;
    const r = await send('daily', { section: 'setup', input: { op: 'apply', approved: true, industry: str(saved.industry) || '기타', prices: [...list(saved.prices).filter(p => !known.some(is(p))), { item: o.item, price: o.price }], bookings: list(saved.bookings), stock: list(saved.stock) } });
    if (r?.ok === true && alive(s)) { s.learned = true; render(); }
  }
  async function copyText(s) {
    const o = s.order;
    if (!o || s.busy) return;
    s.busy = 'copy'; render();
    const r = await send('link', { id: o.id, version: o.version });
    if (!alive(s)) return;
    const link = r?.ok === true ? str(r.response?.link) : '';
    if (!link) { s.busy = ''; say(s, why(r, TEXT.make), true); render(); return; }
    const text = quoteText(o, link, { today: today() }), ok = await copy(text);
    if (!alive(s)) return;
    s.busy = '';
    Object.assign(s, { tried: true, copied: ok === true });
    if (ok) say(s, TEXT.copied); else { s.shown = text; say(s, TEXT.copyFail, true); }
    render();
  }
  async function sent(s) {
    const o = s.order;
    if (!o || s.busy) return;
    s.busy = 'sent'; render();
    const r = await send('daily', { section: 'ledger', input: { id: o.id, version: o.version, approved: true, ...ASK.sent(o, {}) } });
    if (!alive(s)) return;
    if (r?.ok !== true) { s.busy = ''; say(s, why(r, TEXT.sent), true); render(); return; }
    const held = r.model?.daily?.ledger?.undo;
    st.s = fresh();
    run.sent?.({ id: o.id, title: `${orderName(o)} 견적 보내기`, token: held?.id === o.id ? str(held.token) : '' });
    render();
  }

  const act = (id, label, more = {}) => ({ id, label, go: false, busy: false, disabled: false, ...more });
  function scene() {
    sync();
    if (disposed || !st.account) return null;
    const s = st.s, t = today(), busy = !!s.busy, base = { key: s.key, step: s.step, sample: !!s.sample, busy, note: s.note, fail: s.fail, want: s.want, text: s.text, facts: [], fields: [], more: false, total: '', quote: [], sheet: [], draft: null, tip: '', links: [], acts: [], say: '', work: false, clip: 'alert' };
    if (s.step === 'paste') {
      const has = !!s.text.trim();
      return { ...base, title: '받은 문의를 붙여 넣어 주세요', lead: '카톡이나 문자로 받은 글 그대로면 됩니다. 답장과 견적을 바로 만들어 드립니다.', hint: askSample(t).text, tip: '넣은 글은 이 PC에서만 읽고 저장하지 않습니다.',
        say: s.busy === 'image' ? '읽고 있어! 잠깐만!' : '받은 문의 하나만 보여 줘!', work: s.busy === 'image',
        links: [act('pick', '캡처 그림 고르기', { disabled: busy }), act('sample', '예시로 해 보기', { disabled: busy })],
        acts: [act('read', s.busy === 'image' ? '그림을 읽고 있습니다' : s.busy ? '읽고 있습니다' : '답장과 견적 만들기', { go: true, busy, disabled: busy || !has }), act('later', '나중에 하기', { disabled: busy })] };
    }
    const quote = flat(s.text);
    if (s.step === 'fill') {
      const total = quoteTotal({ ...s.values, rush: false });
      return { ...base, title: s.title, lead: '', sheet: s.asks.includes('price') ? sheetBits(s.sheet, s.values.item) : [], tip: guessSay(s), quote: [quote], facts: askFacts(s.values, s.asks, t, s.per), more: s.asks.length < ASK_FIELDS.length,
        fields: s.asks.map(k => ({ key: k, label: labelOf(k, s.values, s.asks, s.per), value: s.values[k], ...FIELD[k], ...(k === 'date' ? { min: t } : k === 'count' ? { unit: unitKo(s.per) } : {}) })), total: total && numOf(s.values.count) > 1 ? `합계 ${won(total)}` : '',
        say: s.blank ? '다 읽었어! 이것만 알려 줘!' : '다 읽었어! 맞는지 봐 줘!',
        acts: [act('make', s.busy ? '만들고 있습니다' : '답장과 견적 만들기', { go: true, busy, disabled: busy }), act('back', '다른 문의 넣기', { disabled: busy })] };
    }
    const o = s.order, sample = !!o?.sample;
    return { ...base, title: '답장과 견적이 나왔습니다', lead: '', quote: [quote], draft: { label: '보낼 답장', text: s.shown || quoteText(o, '', { today: t }) },
      facts: [[LABEL.date, whenWords(o, t)], ['견적', `${orderName(o)} ${won(o.amount)}`]],
      tip: sample ? '예시라서 장부에 적지 않았습니다. 받은 문의를 넣으면 이렇게 나옵니다.' : `복사하면 손님이 답할 주소가 함께 들어갑니다.${s.learned ? ' 적으신 가격은 다음 문의부터 저절로 채워집니다.' : ''}`,
      say: sample ? '이렇게 해 주는 거야! 어때?' : s.copied ? '붙여 넣기만 하면 돼!' : s.tried ? '이 글을 골라서 복사해 줘!' : '짜잔! 답장 다 썼어!', clip: s.tried ? 'alert' : 'joy',
      acts: sample ? [act('mine', '받은 문의로 해 보기', { go: true }), act('later', '나중에 하기')]
        : s.tried ? [act('sent', '보냈어요', { go: true, busy, disabled: busy }), act('copy', '다시 복사', { disabled: busy }), act('later', '나중에 보내기', { disabled: busy })]
          : [act('copy', '답장 복사', { go: true, busy, disabled: busy }), act('later', '나중에 보내기', { disabled: busy })] };
  }

  return {
    scene,
    /* 첫 문의를 권할 때인지: 한 번도 넣어 보거나 미루지 않았고, 가게의 기록에도 보낸 견적이 없다 */
    due(firsts) { sync(); return !!st.account && !disposed && !memo() && !(isObj(firsts) && Object.values(firsts).some(Boolean)); },
    /* 처음부터 다시 연다. 만들어 두고 보내지 않은 견적은 오늘 목록의 카드로 남아 있다 */
    open() { sync(); if (st.s.step !== 'paste' || st.s.sample) st.s = fresh(); },
    /* 뷰의 부탁: id와 값. 본체의 답을 기다리는 동안에는 글도 단추도 받지 않는다(뷰가 칸을 잠근다) */
    handle(id, value) {
      sync();
      const s = st.s;
      if (disposed || !st.account || s.busy) return false;
      const done = () => { render(); return true; };
      if (id === 'text') {
        const had = !!s.text.trim();
        s.text = str(value).slice(0, ASK_TEXT_MAX); s.shot = false; s.sample = null;
        if (s.note || had !== !!s.text.trim()) { say(s, ''); return done(); }
        return true;
      }
      if (id.startsWith('field:')) {
        const k = id.slice(6);
        if (!ASK_FIELDS.includes(k) || s.step !== 'fill') return false;
        s.values = { ...s.values, [k]: str(value).slice(0, 60) }; s.guessed = s.guessed.filter(x => x !== k); if (k === 'price') Object.assign(s, { like: '', apart: false, plus: false, steps: false, auto: null }); s.sure = '';
        // 다 읽지 못한 가격표에서 찾아 넣은 가격은 그 품목의 것이다. 품목을 고치시면 비우고, 읽은 이름으로 되돌리시면 되살린다
        if (k === 'item' && s.auto) {
          const back = plain(s.values.item) === plain(s.auto.item), blank = ASK_FIELDS.filter(x => s.asks.includes(x) && !(x === 'price' ? back : s.values[x]));
          Object.assign(s, { values: { ...s.values, price: back ? s.auto.price : '' }, like: back ? s.auto.like : '', title: askTitle(blank), blank: blank.length });
        }
        if (['date', 'time', 'count'].includes(k)) s.agreed = [];
        // 받는 날을 고치면 요일마다 따로 적은 값도 그날의 것으로 바꾼다. 품목이나 가격을 손으로 고친 뒤에는 그대로 둔다
        if (k === 'item' || k === 'price') s.week = null;
        // 세는 말도 읽은 품목의 것이다. 다른 품목으로 고치시면 그 품목의 말로 바꾸고, 그 이름으로 되돌리시면 되살린다
        if (k === 'item') s.per = s.unit && plain(s.values.item) === plain(s.unit.item) ? s.unit.per : perOf({ catalog: [], units: s.units }, s.values.item);
        const to = k === 'date' && s.values.date >= today() ? dayPrice(s.week, s.values.date) : null;
        if (to && (to.item !== s.values.item || to.price !== s.values.price)) {
          const values = { ...s.values, item: to.item, price: to.price }, asks = ASK_FIELDS.filter(x => s.asks.includes(x) || to.open.includes(x)), blank = asks.filter(x => !values[x]);
          Object.assign(s, { values, asks, like: to.like, apart: to.apart, title: askTitle(blank), blank: blank.length, guessed: [...(to.item && to.open.includes('item') ? ['item'] : []), ...s.guessed.filter(x => x !== 'item')] });
        }
        say(s, '');
        return done();
      }
      switch (id) {
        case 'read': void readText(s); return true;
        case 'image': void readImage(s, value); return true;
        case 'sample': { const x = askSample(today()); st.s = fresh({ text: x.text, sample: x }); void readText(st.s); return true; }
        case 'fix': s.asks = [...ASK_FIELDS]; say(s, '', false, s.values.item ? 'date' : 'item'); return done();
        case 'make': if (s.step !== 'fill') return done(); void make(s); return true;
        case 'back': case 'mine': st.s = fresh({ text: id === 'back' && !s.sample ? s.text : '' }); return done();
        case 'copy': void copyText(s); return true;
        case 'sent': void sent(s); return true;
        case 'later': keepMemo('later'); if (s.step === 'made' || s.sample) st.s = fresh(); run.later?.(); return done();
        default: return false;
      }
    },
    peek() { return st.s; },
    dispose() { disposed = true; },
  };
}
