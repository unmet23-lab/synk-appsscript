/* 가게 장부의 조정기(2026-12-19). 장부와 계산은 앱 본체(solio-tax-desktop.cjs)가 쥐고, 여기서는 이 계정이 받은 요약 판과 화면의 펼침, 적는 칸, 장부 자리의 거름만 쥔다.
   오늘 목록의 줄(todayRows), 장부 자리(bookScene), 내 가게의 두 구역(shopSections)을 한 곳에서 낸다.
   api: 다리의 solioTax({ snapshot, ledger, act, drop, onChanged }), account(): 지금 계정 열쇠, openBook(): 장부 자리로 가기, openDay(줄의 열쇠): 오늘 목록의 그 줄로 가기, copy(text): 복사 */
import { taxRows, mapCols, mapNow, payNow, sentOn, amountOf, toward, halfWord, dueWord, won, dueShort, RATE_KO, bornWord, bornOptions } from './solio-tax-today.mjs';
import { buildBook, filled, FIRST_DAY } from './solio-tax-book-view.mjs';
import { PARTS, createFront, named } from './solio-tax-part.mjs';
import { onlyOnce } from './solio-tax-once.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const GONE = new Set(['LAUNCHER_ONLY', 'NOT_AVAILABLE']);
const REREAD = 10 * 60000, RETRY = 60000, TOAST_MS = 7000, KEEP_MS = 60000;
const KO = '장부를 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.';
const PASS = new Set(['skip', 'forget', 'payDrop']);
const NUM_KO = '금액을 숫자로 적어 주세요.';

export function createTaxCtl({ api = null, account = () => '', render = () => {}, now = Date.now, copy = () => {}, openBook = () => false, openDay = () => false, setTimer = setTimeout, clearTimer = clearTimeout, parts = PARTS } = {}) {
  const front = createFront(parts);
  const usable = !!api && typeof api.snapshot === 'function' && typeof api.act === 'function';
  /* page: 열어 둔 갈래의 판. note: 그 판의 단추 아래에 남는 글. going: 하는 중인 갈래의 단추 */
  const freshBook = () => ({ filter: 'all', q: '', month: '', from: '', to: '', year: '', sel: '', sheet: false, narrow: false, form: null, busy: '', toast: null, undo: null, kept: null, draft: null, page: '', note: null, going: [] });
  const blank = acct => ({ account: acct, snap: null, seq: 0, readAt: 0, got: '', data: null, ledgerSeq: 0, dirty: true, reading: false, lost: false, timer: 0, book: freshBook(), found: new Map(),
    ui: { fields: {}, order: [], map: {}, result: null, way: 'a', cells: [], opened: false, starting: null, own: false, mem: {}, given: {}, failed: {} } });
  // 창의 폭은 계정의 것이 아니다. 로그인 전에 잰 폭도 새 계정의 장부 자리에 그대로 이어 준다
  let narrow = false, st = blank(''), off = null, disposed = false;

  function mine() {
    const a = str(account());
    if (st.account !== a) { if (st.timer) clearTimer(st.timer); st = blank(a); st.book.narrow = narrow; }
    return st;
  }
  const draw = () => { if (disposed) return; try { render(); } catch { /* 그리기가 실패해도 상태는 그대로 둔다 */ } };
  const due = s => { const t = now(); return !!s.account && (!s.readAt || t - s.readAt >= REREAD || t < s.readAt); };
  function take(s, snap) { s.snap = snap; s.got = 'ok'; s.seq++; s.readAt = now(); s.dirty = true; s.lost = false; if (snap.reading) s.ui.starting = s.ui.own ? snap.reading : null; }

  async function read() {
    if (!usable || disposed) return;
    const s = mine();
    if (!s.account) return;
    const my = ++s.seq;
    s.readAt = now();
    let r = null;
    try { r = await api.snapshot(); } catch { r = null; }
    if (disposed || st !== s || my !== s.seq) return;
    if (r?.ok === true) take(s, r);
    else { s.got = GONE.has(r?.code) ? 'none' : 'failed'; if (s.got === 'failed') s.readAt = now() - REREAD + RETRY; }
    draw();
  }
  /* 장부 자리의 거래. 자리를 열어 둔 동안 요약 판이 바뀔 때마다 다시 읽는다 */
  async function load(s) {
    if (!s.account || s.reading || typeof api.ledger !== 'function') return;
    s.reading = true; s.dirty = false; s.lost = false;
    const my = ++s.ledgerSeq, year = s.book.year;
    let r = null;
    try { r = await api.ledger(year ? { year } : {}); } catch { r = null; }
    if (disposed || st !== s || my !== s.ledgerSeq) return;
    s.reading = false;
    if (r?.ok === true) { s.data = r; if (year && year === s.book.year && year !== r.year) Object.assign(s.book, { year: r.year, from: '', to: '' }); if (s.book.month && !r.months.some(m => m.m === s.book.month)) s.book.month = ''; } else if (!s.data || (year && year !== s.data.year)) s.lost = true;
    draw();
  }

  /* 본체에 부탁하고 답에 실린 새 판을 먼저 들인다. 계정이 바뀐 뒤의 답은 버린다(null) */
  async function ask(s, input, live = () => true) {
    let r = null;
    try { r = await api.act(input); } catch { r = null; }
    if (disposed || st !== s) return null;
    if (r?.ok === true && isObj(r.snap)) take(s, r.snap);
    return live() ? r || { ok: false } : null;
  }
  const undoOf = r => (str(r?.undo) ? { do: 'undo', token: r.undo } : null);
  const failed = r => ({ ok: false, note: str(r?.message) || KO });

  /* ── 오늘 목록의 단추 ── */
  const SAY = {
    skip: p => (p.what === 'year' ? '올해는 묻지 않습니다.' : '이번 달은 묻지 않습니다.'), asked: () => '정하신 대로 장부에 적었습니다.', seen: () => '장부는 계속 채워 두고, 금액이 많이 바뀌면 다시 알려 드립니다.',
    forget: (p, r) => (r.name ? `「${r.name}」에서 온 거래를 장부에서 모두 뺐습니다.` : ''), payDrop: () => '보낼 보수를 지웠습니다.', filed: p => (p.way === 'b' ? '신고했다고 적었습니다. 장부는 그대로 남아 있습니다.' : '세무사님께 보냈다고 적었습니다. 장부는 그대로 남아 있습니다.'), undo: () => '되돌렸습니다.',
  };
  function readDone(s, r, names = []) {
    s.ui.starting = null; s.ui.own = false;
    if (r?.ok !== true) { s.ui.result = { at: now(), files: (names.length ? names : ['고르신 파일']).map(name => ({ name, ok: false, code: 'UNREAD', say: str(r?.message) })) }; return { ok: true, row: 'ops:tax-files' }; }
    if (r.none || !Array.isArray(r.read)) return { ok: true };
    const told = r.read.some(f => f.ok || f.code !== 'UNKNOWN');
    s.ui.result = told ? { at: now(), files: r.read } : null;
    s.ui.order = [];
    return { ok: true, row: 'ops:tax-files' };
  }
  /* 금액 칸을 고쳤으면 장부의 금액부터 맞춘다 */
  async function settlePay(s, id, live) {
    const p = s.snap?.pays.find(x => x.id === id);
    if (!p) return { ok: false, message: '이미 적은 일입니다.' };
    const pay = payNow(p, s.ui);
    if (!pay) return { ok: false, message: NUM_KO };
    if (pay === p.pay) return { ok: true, pay };
    const r = await ask(s, { do: 'paySet', id, pay }, live);
    return r && { ...r, pay };
  }
  /* 세무사님을 저장했으면 적던 칸은 비운다. 남겨 두면 내 가게에서 고친 새 주소를 옛 글이 다시 덮는다 */
  const mailKept = s => { for (const k of ['to', 'name']) delete s.ui.fields['tax:mail:' + k]; };
  /* 글을 복사하고 카카오톡을 앞으로 꺼낸다 */
  async function talkOut(s, text, live) {
    if (!s.snap?.talk) { copy(text); return { ok: true, copied: true }; }
    const r = await ask(s, { do: 'talk', text }, live);
    if (!r) return null;
    return r.ok !== true ? failed(r) : r.opened ? { ok: true, copied: true, note: '글을 복사하고 카카오톡을 열었습니다. 받으실 분의 대화창에 붙여 넣어 주세요.' } : { ok: true, copied: true, note: '글을 복사했습니다. 카카오톡은 열지 못했으니 직접 열어 붙여 넣어 주세요.' };
  }
  /* 적는 칸을 여신다. v: 처음부터 채워 둘 글. 이미 열어 두신 칸이면 적으시던 것을 그대로 둔다 */
  const opened = (b, kind, id, v) => (b.form?.kind === kind && b.form.id === id ? Object.assign(b.form, { fail: '', v: { ...v, ...b.form.v } }) : { kind, id, fail: '', v });
  /* 줄에서 장부로 갈 때는 그 줄이 센 기간의 거래만 보인다. 갈래의 적는 칸을 열면 그 갈래의 판도 함께 연다 */
  function showBook(s, p) {
    const b = s.book;
    // 기간을 말하지 않은 줄은 장부 전체로 간다. 앞에서 걸러 둔 것이 남으면 방금 넣은 거래가 가려진다
    const all = !p.from && !!b.year && b.year !== s.snap?.today.slice(0, 4), at = front.of(p.form), form = at?.part.forms?.[at.what]?.form ? opened(b, p.form, str(p.id), isObj(p.v) ? p.v : {}) : null;
    Object.assign(b, { filter: p.filter || 'all', month: '', q: '', sel: '', form, page: str(p.page) || (form && at.part.page ? at.part.key : ''), note: null, sheet: false, from: str(p.from), to: str(p.to), year: p.from ? p.from.slice(0, 4) : '' });
    if (s.lost || all || (b.year && b.year !== s.data?.year)) { s.dirty = true; s.lost = false; }
    return openBook() === true;
  }
  const UI = {
    async book(s, p) { return showBook(s, p) ? { ok: true } : { ok: false, note: '지금은 장부를 열 수 없습니다.' }; },
    /* 손수 넣으신 결과부터 내리고, 저절로 읽은 결과는 보셨다고 본체에 적는다 */
    async read(s, p, live) {
      if (s.ui.result) s.ui.result = null; else if (s.snap?.last) { const r = await ask(s, { do: 'told', stamp: s.snap.last.at }, live); if (!r) return null; if (r.ok !== true) return failed(r); }
      const row = p.row || (s.snap?.unknown.length || s.snap?.doubts?.length || s.snap?.last ? 'ops:tax-files' : ''); return row ? { ok: true, row } : { ok: true };
    },
    async go(s, p) { return { ok: true, row: p.row }; },
    /* 읽은 금액이 맞는지. 다르다고 하시면 같은 줄에서 칸을 다시 여쭙고, 확인할 파일이 더 있으면 이어서 보인다 */
    async sure(s, p, live) {
      const r = await ask(s, { do: 'sure', id: p.id, ok: p.ok }, live);
      if (!r) return null;
      if (r.ok !== true) return failed(r);
      return { ok: true, say: !p.ok ? '' : r.form ? '맞다고 적었습니다. 같은 모양의 파일은 다음부터 여쭙지 않습니다.' : '맞다고 적었습니다.', undo: undoOf(r), ...(s.snap?.unknown.length || s.snap?.doubts?.length ? { row: 'ops:tax-files' } : {}) };
    },
    async way(s, p) { s.ui.way = p.way === 'b' ? 'b' : 'a'; return { ok: true }; },
    async cell(s, p) { copy(p.text); if (!s.ui.cells.includes(p.i)) s.ui.cells = [...s.ui.cells, p.i]; return { ok: true, say: '세액을 복사했습니다. 홈택스의 그 칸에 붙여 넣으세요.' }; },
    async map(s, p, live) {
      const m = mapNow(s.snap?.unknown.find(u => u.id === p.id) || { id: p.id }, s.ui), { kind } = m, at = Object.fromEntries(mapCols(kind).filter(k => str(m[k]) !== '').map(k => [k, Number(m[k])]));
      const r = await ask(s, { do: 'map', id: p.id, kind, at }, live);
      if (!r) return null;
      if (r.ok !== true) return failed(r);
      delete s.ui.map[p.id];
      return readDone(s, r);
    },
    async talk(s, p, live) {
      const set = await settlePay(s, p.id, live);
      if (!set) return null;
      if (set.ok !== true) return failed(set);
      return talkOut(s, p.text, live);
    },
    async paySent(s, p, live) {
      const set = await settlePay(s, p.id, live);
      if (!set) return null;
      if (set.ok !== true) return failed(set);
      const r = await ask(s, { do: 'paySent', id: p.id, pay: set.pay, date: sentOn(s.snap, s.ui, p) }, live);
      if (!r) return null;
      if (r.ok !== true) return failed(r);
      for (const k of ['pay', 'say', 'sent']) delete s.ui.fields[`tax:${k}:${p.id}`];
      return { ok: true, say: r.none ? '장부에 적었습니다. 뗀 세금은 없습니다.' : `장부에 적었습니다. ${dueShort(r.due.tax, s.snap?.today || '')}`, undo: undoOf(r) };
    },
    async pack(s, p, live) {
      const f = s.ui.fields, to = (f['tax:mail:to'] ?? s.snap?.mail.to ?? '').trim(), name = (f['tax:mail:name'] ?? s.snap?.mail.name ?? '').trim();
      if (to !== s.snap?.mail.to || name !== s.snap?.mail.name) { const m = await ask(s, { do: 'mail', to, name }, live); if (!m) return null; if (m.ok !== true) return failed(m); mailKept(s); }
      const r = await ask(s, { do: 'vatMail', key: p.key, to, mark: p.mark, text: p.text }, live);
      if (!r) return null;
      if (r.ok !== true) return failed(r);
      const files = `파일 ${r.files.length}개를 만들${r.folder ? '고 그 폴더를 열었습니다' : `어 「${r.where}」 폴더에 두었습니다`}.${r.left ? ` 받은 파일 ${r.left}개는 찾지 못했거나 너무 커서 빠졌습니다.` : ''}${r.held ? ` 통장이나 개인 거래, 알아보지 못한 표가 든 파일 ${r.held}개는 원본을 넣지 않았습니다.` : ''}${r.wide ? ` 받은 파일 ${r.wide}개에는 신고 기간 밖의 거래도 들어 있습니다.` : ''}`;
      return { ok: true, note: r.mail ? `${files} 새 메일에 파일을 끌어다 넣고 보내 주세요.${r.pasted ? ' 글이 길어 복사해 두었으니 메일에 붙여 넣으세요.' : ''}` : `${files} 메일 앱은 열지 못했습니다. 쓰시는 메일에 파일을 붙여 보내 주세요.` };
    },
  };
  /* 갈래의 단추. 화면의 일(ui)은 갈래의 함수가, 본체의 동작(do)은 본체가 하고 여기서는 말과 되돌리기를 붙인다 */
  async function partAct(s, at, p, live) {
    const { part: q, what } = at;
    if (str(p.ui)) {
      if (typeof q.ui?.[what] !== 'function') return { ok: false, note: KO };
      const k = Object.freeze({ ask: x => ask(s, named(q.key, x), live), fail: failed, undo: undoOf, copy, talk: text => talkOut(s, text, live), x: front.toolsOf(q.key) });
      try { const r = await q.ui[what]({ get snap() { return s.snap; }, ui: front.uiOf(q, s.ui) }, p, live, k); return r === undefined ? { ok: true } : r; } catch (e) { front.fault(q, `ui.${what}`, e); return { ok: false, note: KO }; }
    }
    const { tell, ...input } = p, r = await ask(s, input, live);
    if (!r) return null;
    return r.ok !== true ? failed(r) : { undo: undoOf(r), ...front.say(at, p, r) };
  }
  async function act(p, still = () => true) {
    const s = mine(), live = () => st === s && still();
    if (!usable || !s.account || !isObj(p)) return { ok: false, note: KO };
    if (str(p.ui) && Object.hasOwn(UI, p.ui)) return UI[p.ui](s, p, live);
    const at = front.of(str(p.ui) || p.do);
    if (at) return partAct(s, at, p, live);
    if (p.do === 'files') return readIn(s, () => api.act({ do: 'files' }));
    const { way, keep, ...input } = p, r = await ask(s, input, live);
    if (!r) return null;
    if (r.ok !== true) return failed(r);
    if (p.do === 'hometax' || p.do === 'wetax') { if (!r.opened) return { ok: false, note: `브라우저를 열지 못했습니다. 주소창에 ${p.do === 'wetax' ? 'wetax.go.kr' : 'hometax.go.kr'}을 직접 적어 주세요.` }; if (keep) s.ui.opened = true; return { ok: true }; }
    if (p.do === 'asked') s.ui.order = [];
    if (p.do === 'forget') delete s.ui.map[p.id];
    // 보낸 글에는 그때의 세액이 적혀 있다. 다음 신고에 다시 나오지 않게 함께 비운다
    if (p.do === 'filed') { Object.assign(s.ui, { cells: [], opened: false, way: 'a' }); delete s.ui.fields['tax:mail:text']; }
    // 넘기거나 거둔 것은 끝낸 일이 아니다. 한 장씩 보기가 함께 기뻐하지 않게 알린다
    return { ok: true, say: SAY[p.do]?.(p, r) || '', undo: undoOf(r), ...(PASS.has(p.do) ? { pass: true } : {}) };
  }
  /* 여기서 넣은 파일은 결과를 받을 때까지 읽는 중으로 둔다. 다 읽은 판이 결과보다 먼저 와서 그 줄이 잠깐 사라지면, 한 장씩 보기가 다른 카드로 넘어간다 */
  async function readIn(s, work, names) {
    let r = null;
    s.ui.own = true;
    try { r = await work(); } catch { r = null; }
    if (disposed || st !== s) return null;
    if (r?.ok === true && isObj(r.snap)) take(s, r.snap);
    return readDone(s, r, names);
  }
  /* 창에 놓은 파일. 받았으면 펼칠 줄의 열쇠를 바로 준다(갈래가 맡는 파일뿐이면 그 갈래의 줄). 앞에 넣으신 파일을 읽는 중이면 받지 않고 그렇다고 말한다 */
  function drop(files) {
    const s = mine(), list = [...files];
    if (!usable || !s.account || s.got !== 'ok' || typeof api.drop !== 'function' || !list.length) return null;
    if (s.ui.starting || s.snap.reading || Object.keys(s.ui.given).length) return { say: '파일을 읽고 있습니다. 다 읽은 뒤에 다시 놓아 주세요.' };
    const { given, rest, row } = front.share(list.map(f => str(f?.name)));
    if (rest) s.ui.starting = { step: 0, of: rest, done: [] };
    Object.assign(s.ui, { given, failed: {} });
    const send = async () => {
      let r = null;
      try { r = await api.drop(list); } catch { r = null; }
      const did = r?.ok === true && Array.isArray(r.did) ? r.did : [];
      // 갈래가 맡은 파일을 받지 못한 까닭은 그 갈래의 줄이 말한다
      for (const k of Object.keys(given)) { const d = did.find(x => str(x?.do).startsWith(k + '.')); if (!d || d.ok === false) s.ui.failed[k] = str((d || r)?.message) || KO; }
      // 장부가 읽을 파일이 없었으면 파일 줄에는 아무것도 적지 않는다
      return rest || r?.ok === true ? r : { ok: true };
    };
    const names = list.filter(f => !front.takes(str(f?.name)));
    void readIn(s, send, names.length > 5 ? [`놓으신 파일 ${names.length}개`] : names.map(f => str(f?.name) || '놓으신 파일')).then(() => { s.ui.given = {}; draw(); });
    return row || 'ops:tax-files';
  }
  function field(key, value) {
    const s = mine();
    if (!s.account || typeof value !== 'string') return false;
    const [, kind, id, ...rest] = key.split(':'), q = front.part(kind);
    if (q) {
      const v = value.slice(0, 2000), want = front.choose(q, id, v, s.snap, rest.join(':')), { tell, ...input } = want || {};
      s.ui.fields[key] = v;
      // 바로 보낸 칸은 본체에 적힌 값을 다시 보인다. 그 사이에 또 고르셨으면 나중 것을 둔다
      if (want) void ask(s, input).then(r => {
        if (!r) return;
        if (s.ui.fields[key] === v) delete s.ui.fields[key];
        const say = r.ok !== true ? str(r.message) || KO : tell ? str(front.say(front.of(want.do), want, r).say) : '';
        if (say) toast(s, say, r.ok === true ? undoOf(r) : null);
        draw();
      });
      draw(); return true;
    }
    if (kind === 'map') { const u = s.snap?.unknown[0]; if (!u) return false; s.ui.map[u.id] = { ...s.ui.map[u.id], [id]: value }; draw(); return true; }
    if (kind === 'rate') { const rate = Number(value); if (rate) void ask(s, { do: 'rate', rate }).then(() => draw()); return true; }
    if (kind === 'born') { if (value) void ask(s, { do: 'born', month: value }).then(() => draw()); return true; }
    if (kind === 'pay' || kind === 'sent') delete s.ui.fields['tax:say:' + id];
    s.ui.fields[key] = value.slice(0, 2000);
    draw();
    return true;
  }

  function todayRows() {
    const s = mine();
    if (!usable || disposed || !s.account || s.got === 'none') return [];
    if (due(s)) void read();
    if (!s.snap) return [];
    const snap = { ...s.snap, lost: front.lost(s.snap), ...(s.ui.starting && !s.snap.reading ? { reading: s.ui.starting } : {}) }, asks = (snap.filing?.asks.length ? snap.filing : snap.now).asks;
    // 고르는 동안 줄의 차례가 움직이지 않게, 처음 본 차례를 지킨다
    const keys = new Set(asks.map(q => q.key));
    s.ui.order = [...s.ui.order.filter(k => keys.has(k)), ...asks.map(q => q.key).filter(k => !s.ui.order.includes(k))];
    return [...taxRows(snap, { ...s.ui, result: s.ui.result || (snap.last ? { ...snap.last, auto: true } : null) }), ...front.rows(snap, s.ui)];
  }
  /* 본체는 매출 관리에 적으신 돈으로 못 받은 세금계산서와 통장 앞일을 센다. 매출 관리에서 무엇이 바뀌었으면 장부도 바로 다시 읽는다 */
  function follow(money) {
    const s = mine(); if (!money || money === s.money) return;
    const is = JSON.stringify(money), was = s.moneyIs; Object.assign(s, { money, moneyIs: is });
    if (was !== undefined && was !== is) void read();
  }
  /* 「오늘」의 다른 자리(매출 관리의 money, 가게 업무의 data)와 같은 일을 두 줄로 말하지 않게 거른다 → {money, data, rows} */
  const today = ({ money = null, data = null } = {}) => { follow(money); const { cover, parts } = mine().snap || {}, bill = parts?.bill; return onlyOnce({ money, data, rows: todayRows(), year: parts?.year, owed: bill?.owed, unpaid: bill?.unpaid, cleared: bill?.cleared, firms: [...(bill?.whos || []).flatMap(w => [w.name, w.boss]), ...(bill?.names || []).map(w => w.name)], cover: cover === true }); };

  /* ── 장부 자리 ── */
  /* 파일을 통째로 뺀 알림(keep)은 되돌리실 수 있게 오래 둔다. 그 사이에 다른 알림이 서면 그것이 내려간 뒤 남은 동안 다시 세운다 */
  function toast(s, text, undo = null, keep = false) {
    const b = s.book, mineNow = { text, undo, until: now() + (keep ? KEEP_MS : TOAST_MS) };
    if (keep) b.kept = mineNow;
    raise(s, mineNow);
  }
  function raise(s, t) {
    if (s.timer) clearTimer(s.timer);
    s.book.toast = { text: t.text, undo: !!t.undo }; s.book.undo = t.undo;
    s.timer = setTimer(() => { s.timer = 0; if (disposed || st !== s) return; lower(s, t); draw(); }, Math.max(0, t.until - now()));
  }
  function lower(s, t = null) {
    const b = s.book; if (s.timer) { clearTimer(s.timer); s.timer = 0; }
    if (b.kept && b.kept !== t && b.kept.until > now()) raise(s, b.kept); else Object.assign(b, { toast: null, undo: null, kept: null });
  }
  /* 갈래가 장부에 세우는 것: 볼 것, 판, 「적기」, 적는 칸, 거래에 설 말. 단추의 부탁은 found에만 두고 장면에는 열쇠만 싣는다 */
  function moreOf(s) {
    const b = s.book, lost = front.lost(s.snap), pages = front.pages({ ...s.snap, lost }, s.ui), cur = pages.find(p => p.key === b.page) || null, at = b.form ? front.of(b.form.kind) : null, make = v => front.form(at, s.snap, { ...b.form, v }), f = at?.part.forms?.[at.what]?.form ? make(b.form.v) : null;
    s.found = new Map();
    const put = (id, a) => { s.found.set(id, a.run.tax); return id; };
    if (cur) for (const a of cur.view.acts) if (a) put(`page:${cur.key}:${a.id}`, a);
    return { names: front.nameOf, lost, tools: front.tools(), views: pages.length ? [{ key: '', label: '거래', on: !cur }, ...pages.map(p => ({ key: p.key, label: p.label, on: p === cur }))] : [],
      page: cur ? { ...front.drawn('page:' + cur.key, cur.view, b.note, b.going), label: cur.label } : null,
      form: f ? { kind: b.form.kind, id: b.form.id || '', live: true, title: f.title, lead: f.lead || '', go: f.go, stop: f.stop, fail: b.form.fail, tell: f.tell, fields: filled(f.fields.filter(Boolean), b.form.v, v => make(v)?.fields) } : null,
      told: r => { const l = front.told(r, s.snap); return { text: l.map(x => x.text).filter(Boolean).join(' '), acts: l.flatMap((x, i) => x.acts.map(a => { const id = put(`told:${i}:${a.id}`, a); return { id, label: a.label, off: a.disabled === true || b.going.includes(id) }; })) }; } };
  }
  function bookScene() {
    const s = mine();
    if (!usable || !s.account) return null;
    if (due(s)) void read();
    if (s.dirty && !s.reading && !s.lost) void load(s);
    // 다른 해의 기간을 열었거나 그 해를 읽지 못했으면 앞 해의 표를 그 해의 것처럼 보이지 않는다
    const data = s.data && s.book.year && s.data.year !== s.book.year && (s.book.from || s.lost) ? null : s.data;
    return buildBook({ data, snap: s.snap, ui: { ...s.book, account: s.account }, state: s.lost && !data ? 'failed' : 'ready', more: s.snap ? moreOf(s) : null });
  }
  /* 하는 중인 일은 끝날 때까지 다시 받지 않는다. 거푸 누르면 파일이 두 벌 생기거나 거래가 두 번 적힌다 */
  const running = new Set();
  async function bookAsk(s, input, say, lock = input) {
    const key = s.account + '|' + JSON.stringify(lock);
    if (running.has(key)) return null;
    running.add(key); s.book.busy = input.do; draw();
    const r = await ask(s, input);
    running.delete(key);
    if (!r) return null;
    s.book.busy = [...running].some(k => k.startsWith(s.account + '|')) ? s.book.busy : '';
    if (r.ok !== true) toast(s, str(r.message) || KO); else if (say) toast(s, typeof say === 'function' ? say(r) : say, undoOf(r), input.do === 'dropFile' && !!undoOf(r));
    draw();
    return r;
  }
  /* 장부에 선 갈래의 단추. 하는 동안은 다시 받지 않는다. 된 일은 알림으로 말하고, 판에서 누르신 것이 안 되었으면 그 단추 아래에 까닭을 남긴다 */
  function press(s, id, tax) {
    const b = s.book, page = id.startsWith('page:') ? b.page : '';
    if (b.going.includes(id)) return;
    b.going = [...b.going, id]; b.note = null; draw();
    void act(tax).then(r => {
      if (disposed || st !== s) return;
      b.going = b.going.filter(x => x !== id);
      const note = str(r?.note), say = str(r?.say) || (r?.copied === true && !note ? '복사했습니다.' : '');
      if (note && page && b.page === page) b.note = { text: note, fail: r.ok === false }; else if (note) toast(s, note);
      if (say) toast(s, say, r.undo || null);
      // 오늘 목록의 줄에서 이어서 할 일이면 그 줄로 간다. 그 사이에 다른 판을 여셨으면 그대로 둔다
      if (r?.ok !== false && str(r?.row) && (!page || b.page === page) && openDay(r.row) === true) return;
      draw();
    });
  }
  function book(msg) {
    if (isObj(msg) && msg.act === 'size') narrow = msg.narrow === true;
    const s = mine(), b = s.book;
    if (!usable || disposed || !s.account || !isObj(msg)) return false;
    switch (msg.act) {
      case 'view': Object.assign(b, { page: str(msg.key), note: null, form: null, sel: '', sheet: false }); break;
      case 'run': { const tax = s.found.get(str(msg.id)); if (!tax) return false; press(s, msg.id, tax); return true; }
      case 'tool': { const at = front.of(msg.kind), run = at?.part.forms?.[at.what]?.run; if (!isObj(run)) return false; press(s, 'tool:' + msg.kind, named(at.part.key, run)); return true; }
      case 'field': return typeof msg.key === 'string' && msg.key.startsWith('tax:') && field(msg.key, msg.value);
      case 'filter': Object.assign(b, { page: '', filter: str(msg.key) || 'all', sel: '', sheet: false }); break;
      case 'month': Object.assign(b, { page: '', month: b.month === msg.month ? '' : str(msg.month), from: '', to: '', sel: '', sheet: false }); break;
      case 'year': if (!s.lost && msg.year === (b.year || s.data?.year)) return true; Object.assign(b, { year: str(msg.year), month: '', from: '', to: '', sel: '', sheet: false }); s.dirty = true; s.lost = false; break;
      case 'q': b.q = str(msg.value).slice(0, 60); break;
      case 'same': Object.assign(b, { page: '', q: str(msg.name).slice(0, 60), filter: 'all', month: '', from: '', to: '', sheet: false }); break;
      case 'sel': b.sel = str(msg.id); if (b.form && isObj(msg.draft)) b.draft = { kind: b.form.kind, id: b.form.id || '', v: msg.draft, of: b.form }; b.form = null; if (msg.open && b.narrow) b.sheet = true; break;
      case 'back': b.sheet = false; b.form = null; break;
      case 'size': if (b.narrow === narrow) return true; Object.assign(b, { narrow, sheet: false }); break;
      case 'retry': s.lost = false; s.dirty = true; break;
      // 적는 칸을 여시면 앞의 일을 마쳤다는 알림은 거둔다. 좁은 화면에서 단추를 가린다. 되돌리기가 든 알림은 둔다
      case 'form': { const at = front.of(msg.kind), kind = at?.part.forms?.[at.what]?.form ? msg.kind : msg.kind === 'pay' ? 'pay' : 'add'; if (b.toast && !b.toast.undo) lower(s); const { draft } = b, mine = draft?.kind === kind && !draft.id; if (mine) b.draft = null; b.form = opened(b, kind, '', mine ? draft.v : {}); break; }
      // 고르는 칸이 바뀌면 그 값에 맞는 칸을 다시 짓는다. 손대신 칸(hand)의 글만 남기고 나머지는 지금의 값을 따른다. 그래야 열어 두신 동안 「오늘」에서 바뀐 것에 맞는 칸이 선다. 고르신 것에 따라 가려진 칸의 글은 다시 보일 때를 위해 둔다
      case 'typing': { const { values, hand } = msg; if (!b.form || !isObj(values)) return false; b.form.v = Object.fromEntries([...Object.entries(b.form.v).filter(([k]) => !(k in values)), ...Object.entries(values).filter(([k]) => !hand || hand.includes(k))]); break; }
      case 'close': b.form = null; b.draft = null; break;
      case 'pick': void bookAsk(s, { do: 'pick', group: str(msg.group), ans: str(msg.value), mark: str(msg.mark), id: str(msg.id) }); return true;
      case 'own': void bookAsk(s, { do: 'own', id: str(msg.id), own: msg.value === 'own' }, r => `${msg.value === 'own' ? '개인 돈으로 뺐습니다.' : '가게 돈으로 되돌렸습니다.'}${r.ruled ? ' 같은 곳은 다음부터 이렇게 적습니다.' : ''}`); return true;
      case 'apart': void bookAsk(s, { do: 'apart', id: str(msg.id), on: msg.value === 'apart' }, msg.value === 'apart' ? '따로 쓴 돈으로 바꿨습니다.' : '계산서 대금으로 되돌렸습니다.'); return true;
      case 'cat': void bookAsk(s, { do: 'cat', id: str(msg.id), cat: str(msg.value) }, r => `「${str(msg.value)}」${toward(str(msg.value))} 옮겼습니다.${r.ruled ? ' 같은 곳은 다음부터 이렇게 적습니다.' : ''}`); return true;
      case 'dropMine': void bookAsk(s, { do: 'dropMine', id: str(msg.id) }, '적으신 거래를 지웠습니다.'); return true;
      case 'dropFile': void bookAsk(s, { do: 'dropFile', id: str(msg.id) }, r => `「${r.name}」에서 온 거래를 장부에서 모두 뺐습니다.`); return true;
      case 'export': void bookAsk(s, { do: 'export', year: s.data?.year || '' }, r => (r.opened ? `「${r.file}」을 만들고 폴더를 열었습니다.` : `「${r.file}」을 만들었습니다. 폴더는 열지 못했습니다.`)); return true;
      case 'undo': { const u = b.undo; if (!u) return false; if (b.kept?.undo === u) b.kept = null; b.undo = null; b.toast = null; void bookAsk(s, u, '되돌렸습니다.'); return true; }
      case 'save': {
        const v = isObj(msg.values) ? msg.values : {}, at = front.of(msg.kind), pay = msg.kind === 'pay', raw = pay ? v.pay : v.g, open = b.form;
        // 연도를 「98」처럼 두 자리로 치시면 0098년이 된다. 고르실 수 있는 첫 해를 말해 드린다
        const early = (bookScene()?.form?.fields || []).find(x => x.date && str(v[x.key]) && v[x.key] < (x.min || FIRST_DAY));
        if (open && early) { open.fail = `「${early.label.replace(/ \(.*$/, '')}」의 연도를 확인해 주세요. ${Number((early.min || FIRST_DAY).slice(0, 4))}년부터 적으실 수 있습니다.`; break; }
        // 답이 오기 전에 칸을 닫고 다른 칸을 여셨으면, 새로 적으시던 것은 그대로 둔다
        const closed = () => { if (b.draft?.of === open) b.draft = null; if (b.form !== open) return false; b.form = null; b.draft = null; return true; }, refused = r => { if (b.form && b.form === open) { b.form.fail = str(r.message) || KO; b.toast = null; } };
        if (at) {
          if (b.form?.kind !== msg.kind) return false;
          const got = front.take(at, v, s.snap, b.form.id || '');
          if (got.fail) { b.form.fail = got.fail; break; }
          const { tell, ...input } = got.input, to = front.of(input.do);
          void bookAsk(s, input, r => str(to && front.say(to, got.input, r).say), 'save').then(r => {
            if (!r || st !== s) return;
            if (r.ok !== true) refused(r); else if (closed() && at.part.page) Object.assign(b, { page: at.part.key, note: null, sel: '', sheet: false });
            draw();
          });
          return true;
        }
        if (b.form && str(raw).trim() && !amountOf(raw)) { b.form.fail = NUM_KO; break; }
        void bookAsk(s, pay ? { do: 'payNew', name: str(v.name), work: str(v.work), pay: amountOf(v.pay), keep: v.sort === 'care' ? 'care' : v.sort === 'keep' } : { do: 'add', io: str(v.io), date: str(v.date), name: str(v.name), g: amountOf(v.g) }, pay ? '오늘 목록에 올렸습니다. 보낼 글도 준비해 두었습니다.' : '장부에 적었습니다.', 'save').then(r => {
          if (!r || st !== s) return;
          if (r.ok !== true) refused(r); else if (closed() && !pay) { Object.assign(b, { sel: r.id, filter: 'all', q: '', month: '', from: '', to: '', year: str(v.date).slice(0, 4) }); if (b.year !== s.data?.year) s.dirty = true; }
          draw();
        });
        return true;
      }
      default: return false;
    }
    draw();
    return true;
  }

  /* ── 내 가게의 두 구역 ── */
  function shopSections(ui) {
    const s = mine(), snap = s.snap;
    if (!usable || !s.account || !snap) return [];
    const half = snap.filing || snap.now, type = { normal: '일반과세자', simple: '간이과세자', free: '면세사업자' }[snap.kind.type], open = half.open;
    const no = snap.kind.no.replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3'), rate = RATE_KO.find(([k]) => k === String(snap.kind.rate))?.[1] || '';
    const row = (k, label, text, dim = false, go = null) => ({ k, label, text, dim, ...(go ? { go } : {}) });
    // 새 기간이 막 시작돼 든 거래가 없으면(half.n) 0원이라고 하지 않는다. 낼 세금이 없다는 말로 들린다
    const money = { key: 'money', title: '가게 돈', note: '', say: snap.on ? '' : '아직 적은 거래가 없습니다. 홈택스와 은행에서 받은 파일을 오늘 목록에 넣으시면 매출과 지출이 채워집니다.', act: { label: '장부 열기', arg: 'room:ledger', name: '장부 열기' },
      rows: snap.on ? [row('book', '장부', `거래 ${snap.tally.entries.toLocaleString('ko-KR')}건${open ? `, 확인할 것 ${open}건` : ''}`), ...(half.n ? [row('left', `${halfWord(half.key)} 남은 돈`, won(snap.left)), ...(snap.kind.type === 'free' ? [] : [row('vat', `${dueWord(half)}${half.late ? ', 신고 기한 지남' : ''}`, `${won(half.vat.due)} (예상)`)])] : [row('left', `${halfWord(half.key)} 거래`, '아직 장부에 없습니다.', true)]),
        // 갈래의 줄: 5월의 종합소득세, 못 받은 세금계산서, 통장 앞일
        ...front.shop(snap).map(r => ({ ...row(r.k, str(r.label), r.text, r.dim === true, { label: '보기', arg: 'tax:page:' + r.page, name: `${str(r.label)} 보기`.trim() }), ...(r.short === true ? { short: true } : {}) }))] : [] };
    const f = ui?.open ? { fields: [...(snap.kind.type === 'free' ? [] : [{ key: 'kind', label: '과세 유형', hint: '', value: snap.kind.known ? snap.kind.type : '', max: 10, options: [...(snap.kind.known ? [] : [{ value: '', label: '고르기' }]), { value: 'normal', label: '일반과세자' }, { value: 'simple', label: '간이과세자' }] }, ...(snap.kind.known ? [{ key: 'since', label: '유형을 바꾸신다면', hint: '', value: 'half', max: 4, options: [{ value: 'half', label: `올해 ${snap.today.slice(5, 7) < '07' ? 1 : 7}월부터 바뀌었습니다` }, { value: 'all', label: '처음부터 이 유형입니다' }] }] : []), { key: 'rate', label: '간이과세자라면 업종', hint: '', value: String(snap.kind.rate || ''), max: 4, options: [...(snap.kind.rate ? [] : [{ value: '', label: '고르지 않음' }]), ...RATE_KO.map(([value, label]) => ({ value, label }))] }]),
      ...(snap.kind.type === 'free' || snap.kind.corp ? [] : [{ key: 'trade', label: '주로 누구에게 파시나요', hint: '', value: snap.kind.trade ? 'firm' : 'shop', max: 4, options: [{ value: 'shop', label: '손님' }, { value: 'firm', label: '다른 사업자' }] }, { key: 'born', label: '문을 여신 달', hint: '', value: str(snap.kind.born), max: 7, options: bornOptions(Number(half.key.slice(0, 4)) - 1, snap.today.slice(0, 7), str(snap.kind.born)) }]),
      { key: 'name', label: '세무사님 이름', hint: '사무소 이름도 됩니다', value: snap.mail.name, max: 40 }, { key: 'to', label: '세무사님 메일', hint: 'name@example.com', value: snap.mail.to, max: 254 }], table: [], note: ui.fail || '', fail: !!ui.fail, busy: ui.busy === true,
      acts: [{ label: '저장', arg: 'tax:save', go: true }, { label: '닫기', arg: 'tax:close' }] } : null;
    const who = { key: 'biz', title: '사업자', note: '', say: '', act: f ? null : { label: '고치기', arg: 'tax:open', name: '사업자 고치기' }, form: f,
      rows: f ? [] : [...(no ? [row('no', '사업자번호', no)] : []), row('kind', '과세 유형', snap.kind.known ? type : '아직 고르지 않았습니다. 지금은 일반과세자로 계산합니다.', !snap.kind.known), ...(snap.kind.type === 'simple' ? [row('rate', '업종', rate || '아직 고르지 않았습니다. 지금은 가장 높은 40%로 계산합니다.', !rate)] : []), ...(snap.kind.trade && snap.kind.type !== 'free' && !snap.kind.corp ? [row('trade', '파는 곳', '다른 사업자입니다. 카드 매출 공제는 빼고 계산합니다.')] : []), ...(snap.kind.born && snap.kind.type !== 'free' && !snap.kind.corp ? [row('born', '문을 여신 달', bornWord(snap.kind.born))] : []), row('mail', '세무사님', [snap.mail.name, snap.mail.to].filter(Boolean).join(', ') || '아직 적지 않았습니다.', !snap.mail.to)] };
    return [money, who];
  }
  let shop = { account: '', open: false, busy: false, fail: '' };
  const shopOf = () => { const a = str(account()); if (shop.account !== a) shop = { account: a, open: false, busy: false, fail: '' }; return shop; };
  function shopAct(arg, values) {
    const s = mine(), f = shopOf();
    if (!usable || !s.account || !s.snap || f.busy) return !!f.busy;
    if (arg.startsWith('tax:page:')) return !!front.part(arg.slice(9))?.page && showBook(s, { page: arg.slice(9) });
    if (arg === 'tax:open' || arg === 'tax:close') { Object.assign(f, { open: arg === 'tax:open', fail: '' }); draw(); return true; }
    if (arg !== 'tax:save' || !isObj(values)) return false;
    const steps = [], k = str(values.kind), rate = Number(values.rate) || 0, to = str(values.to).trim(), name = str(values.name).trim();
    if (k && (k !== s.snap.kind.type || !s.snap.kind.known || (values.since === 'all' && s.snap.kind.runs > 1))) steps.push({ do: 'kind', kind: k, all: values.since === 'all' });
    if (rate && rate !== s.snap.kind.rate) steps.push({ do: 'rate', rate });
    if (str(values.trade) && (values.trade === 'firm') !== (s.snap.kind.trade === true)) steps.push({ do: 'trade', on: values.trade === 'firm' });
    if (typeof values.born === 'string' && values.born !== str(s.snap.kind.born)) steps.push({ do: 'born', month: values.born });
    if (to !== s.snap.mail.to || name !== s.snap.mail.name) steps.push({ do: 'mail', to, name });
    f.busy = true; f.fail = ''; draw();
    void (async () => {
      for (const x of steps) { const r = await ask(s, x); if (!r) { f.busy = false; return; } if (r.ok !== true) { f.busy = false; f.fail = str(r.message) || KO; draw(); return; } if (x.do === 'mail') mailKept(s); }
      f.busy = false; f.open = false; draw();
    })();
    return true;
  }

  function start() {
    if (!usable || disposed || off) return;
    try { const un = typeof api.onChanged === 'function' ? api.onChanged(() => { void read(); }) : null; off = typeof un === 'function' ? un : () => {}; } catch { off = () => {}; }
    void Promise.resolve().then(() => read());
  }
  function dispose() { disposed = true; if (st.timer) clearTimer(st.timer); try { off?.(); } catch { /* 이미 닫힌 다리다 */ } off = null; }
  return { start, read, act, field, drop, todayRows, today, faults: front.faults, bookScene, book, shopSections: () => shopSections(shopOf()), shopAct, usable: () => usable && !!mine().account && mine().got !== 'none', dispose };
}
