'use strict';
// 솔리오 장부의 요청 창구(2026-12-19). 화면은 정해진 낱말과 값만 보내고, 파일 고르기와 저장, 파일 만들기, 브라우저와 메일 열기는 여기서만 한다.
// 받은 파일을 읽고 내려받기 폴더를 지켜보는 일은 solio-tax-intake.cjs, 화면에 줄 답을 고르는 일은 solio-tax-view.cjs가 맡는다.
// 종이 영수증이나 급여처럼 장부를 함께 쓰는 갈래는 solio-tax-part.cjs에 적힌 꼴로 여기에 붙는다.
// 자료는 이 PC의 이 계정 폴더에만 두고 밖으로 보내지 않는다. 홈택스와 은행의 비밀번호나 인증서는 묻지 않고, 신고서를 내는 일은 사람이 한다.
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const guard = require('./write-guard.cjs');
const {fs} = guard;
const {safeRoot, readExpenses} = require('./revenue-ledger.cjs');
const {KINDS, PICK} = require('./solio-tax-read.cjs');
const D = require('./solio-tax-domain.cjs');
const B = require('./solio-tax-book.cjs');
const V = require('./solio-tax-view.cjs');
const {coTold} = require('./solio-tax-words.cjs');
const {readMoney} = require('./solio-tax-money.cjs');
const {createIntake, WATCH_NAME} = require('./solio-tax-intake.cjs');
const {simpleBook, vatPack, word} = require('./solio-tax-pack.cjs');
const {PARTS, createParts, takesOf} = require('./solio-tax-part.cjs');
const {bad, realDay, take, text, may, KEY, INT, BOOL, SORT, YEAR, PATHS, AT} = require('./solio-tax-takes.cjs');

const UNDO_MAX = 20, RATES = [15, 20, 25, 30, 40];
const HOMETAX = 'https://hometax.go.kr/', WETAX = 'https://www.wetax.go.kr/';
const hashOf = v => createHash('sha256').update(v).digest('hex');
const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]+/g, ' ').trim().slice(0, max) : '');
const MAIL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
/* 장부의 동작마다 받는 칸(solio-tax-takes.cjs). 다리(preload)의 표와 어긋나면 시험이 떨어진다 */
const TAKES = {
  files: {}, drop: {paths: PATHS}, map: {id: KEY, kind: KEY, at: AT}, dropFile: {id: KEY}, sure: {id: KEY, ok: BOOL}, forget: {id: KEY}, pick: {group: KEY, ans: KEY, mark: KEY, key: may(KEY), id: may(KEY)},
  rule: {on: BOOL}, told: {stamp: INT}, asked: {}, seen: {key: KEY, due: INT}, skip: {what: KEY}, own: {id: KEY, own: BOOL}, cat: {id: KEY, cat: text(20, 1)}, apart: {id: KEY, on: BOOL}, watch: {on: BOOL}, kind: {kind: KEY, all: may(BOOL)}, trade: {on: BOOL}, born: {month: text(7)}, rate: {rate: INT}, mail: {to: text(254), name: text(40)},
  payNew: {name: text(30), work: text(40), pay: INT, keep: may(SORT)}, paySet: {id: KEY, pay: INT}, paySent: {id: KEY, pay: INT, date: may(text(10))}, payDrop: {id: KEY}, add: {io: KEY, date: text(10), name: text(60), g: INT}, dropMine: {id: KEY},
  vatMail: {key: KEY, to: text(254), mark: KEY, text: text(3000)}, talk: {text: text(1000)}, hometax: {}, wetax: {}, filed: {key: KEY}, export: {year: YEAR}, undo: {token: KEY},
};
const dayText = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function createSolioTax({userData, getAuthState, clock = () => new Date(), chooseFiles, openPath, showFile, openExternal, copy = () => {}, downloads = () => '', readProducts = async () => [], talkReady = () => false, openTalk = async () => { throw Error('NO_TALK'); }, readPicture = () => null, onChanged = () => {}, timers = null, reading, parts = PARTS}) {
  const base = path.join(userData, 'BillingAssistant'), states = new Map();
  let watchTimer = null, closed = false, here = null;
  function account() {
    const s = getAuthState(), id = s?.account?.synk_user_id;
    if (s?.signedIn !== true || typeof id !== 'string' || !id.trim() || s.sessionGeneration == null) return null;
    const home = path.join(base, hashOf(id));
    return {id, generation: s.sessionGeneration, home, root: path.join(home, 'Tax')};
  }
  /* 닫은 뒤에는 누구도 같은 사람이 아니다. 자료를 지우는 사이에 하던 일이 지운 폴더를 다시 만들지 않는다 */
  const same = a => { const b = closed ? null : account(); return !!b && b.id === a.id && b.generation === a.generation; };
  /* 계정마다 쥔 것. shelf: 풀어 둔 줄과 답, data: 적힌 것 그대로, book: 앞에서 센 장부, others: 확인 전 파일이 있을 때 갈래마다의 장부, cache: 지금 장부, shown: 읽기 전에 보이던 장부, making: 토막 내어 세는 중, busy와 reading: 읽는 중, unknown: 칸을 여쭙는 표, undo: 되돌릴 표, tries: 못 연 파일을 본 횟수, pulled: 빼신 파일과 그 차례(turn), joined와 held: 갈래의 줄을 이은 목록과 갈래마다 쥔 것 */
  const stateOf = a => { let s = states.get(a.root); if (!s) states.set(a.root, s = {shelf: B.createShelf(), data: null, book: null, others: [], cache: null, shown: null, making: null, busy: false, reading: null, unknown: new Map(), undo: new Map(), products: [], tries: new Map(), pulled: new Map(), turn: 0, joined: {}, held: {}}); return s; };
  /* 로그인이 풀려 있던 사이에 받은 파일은 이 컴퓨터를 함께 쓰는 다른 분의 것일 수 있다. 새로 들어오셨으면 그때부터만 지켜본다.
     앱이 켜지면서 저절로 이어진 로그인(회차 0, auth-service.cjs)은 앱을 끈 사이에도 로그아웃한 적이 없어 앞에 이어 본다 */
  function enter(a) {
    const was = here;
    if (was?.id === a.id && was.generation === a.generation) return a;
    here = a;
    if (was || a.generation !== 0) intake.entered(a);
    intake.noteEntry(a);
    return a;
  }
  /* reading: 파일을 읽는 사이에 적는 것이라, 다 읽을 때까지 화면에는 앞의 장부를 그대로 보인다 */
  const write = (a, work, {reading = false} = {}) => { if (closed) throw B.fail('DATA_DELETING'); const out = B.withBook(a.root, userData, work, {write: true}), s = stateOf(a); s.data = s.cache = null; if (!reading) s.shown = null; return out; };
  const changed = a => { if (same(a)) onChanged(); };

  /* ── 다른 장부에서 읽어 오는 것. 못 읽어도 장부는 선다 ── */
  function mailsOf(a, today) {
    try {
      return (readExpenses(path.join(a.home, 'billing.sqlite'), userData, db => require('./revenue-flow.cjs').billingPayments(db, today)) || [])
        .filter(m => m.currency === 'KRW' && !m.refund && m.amount > 0n).map(m => ({id: 'mail:' + m.id, kind: 'mail', date: m.date, g: Number(m.amount), name: m.service || '메일로 온 결제'}));
    } catch { return []; }
  }
  /* 매출 관리에서 고르신 과세 유형과, 받기로 한 돈과 나갈 돈. 그 파일이 그대로면 다시 읽지 않는다 */
  const revenueFile = a => path.join(a.home, 'Revenue', 'revenue.sqlite');
  function revenueOf(a, today) {
    const s = stateOf(a), at = today + '|' + stampOf(a);
    if (s.revenue?.at !== at) s.revenue = {at, money: readMoney(revenueFile(a), userData, today)};
    return s.revenue.money;
  }

  /* 결제 메일과 매출 관리는 다른 장부에 있다. 그 파일이 바뀌었으면 다시 센다 */
  const stampOf = a => ['billing.sqlite', 'billing.sqlite-wal', 'Revenue/revenue.sqlite', 'Revenue/revenue.sqlite-wal'].map(f => { const st = fs.lstatSync(path.join(a.home, f), {throwIfNoEntry: false}); return st ? st.mtimeMs + ':' + st.size : ''; }).join('|');
  /* ── 장부. 적을 때마다 다시 읽고, 앞의 장부에서 달라진 것만 다시 센다 ── */
  const dataOf = a => { const s = stateOf(a); return (s.data ||= hub.join(s.joined, B.withBook(a.root, userData, db => B.load(db, s.shelf)))); };
  /* 세는 데 드는 것 */
  function partsOf(a, today) {
    const data = dataOf(a), p = data.prefs, {first} = V.factsOf(data.read);
    // 과세 유형은 「언제부터 무엇」의 목록이다. 고르신 적이 없으면 매출 관리에서 고르신 것을 쓴다
    const known = D.freeNo(p.owner.no) ? 'free' : p.kinds.length ? p.kinds : revenueOf(a, today).kind, kinds = known || 'normal';
    return {data, known: !!known, kinds, args: {raws: data.raws, choices: data.choices, rules: p.rule ? data.rules : new Map(), manual: data.manual, kinds, pays: data.pays.filter(x => x.state === 'sent'), spends: hub.spends(data), mails: data.read.length ? mailsOf(a, today).filter(m => m.date >= first) : [], me: p.owner}};
  }
  /* 새 자료로 처음부터 세거나 여쭐 것을 다시 세는 일은 오래 걸릴 수 있다. 창이 멈추지 않게 토막 내어 먼저 세어 둔다. 여기서 세어 둔 것이 없어도 book과 view의 답은 같다 */
  async function warmUp(a, s) {
    const {data, args} = partsOf(a, dayText(clock())), live = () => same(a) && s.data === data, raise = async (raws, was) => { const made = await D.soon(D.raise({...args, raws}, was), live); return live() ? made : null; };
    const made = await raise(args.raws, s.book); if (!made) return;
    s.book = made;
    for (const [i, raws] of data.others.entries()) { const x = await raise(raws, s.others[i]); if (!x) return; s.others[i] = x; }
    const b = book(a); await D.soon(V.warm(b), () => same(a) && s.cache === b); s.warm = b;
  }
  /* 세는 사이에 또 누르셔서 장부가 바뀌었으면 바뀐 장부로 다시 센다 */
  async function ready(a) {
    const s = stateOf(a);
    for (let n = 0; n < 5 && same(a) && !(s.warm && s.warm === s.cache); n++) await (s.making ||= warmUp(a, s).finally(() => { s.making = null; }));
  }
  function book(a) {
    const s = stateOf(a), today = dayText(clock()), stamp = stampOf(a);
    if (s.cache?.today === today && s.cache.stamp === stamp) return s.cache;
    const {data, known, kinds, args} = partsOf(a, today), p = data.prefs, y = today.slice(0, 4), money = revenueOf(a, today), shop = {kinds, today, rate: p.rate, corp: D.corpNo(p.owner.no), trade: p.trade, born: p.born};
    const bound = (book, others) => ({today, stamp, data, book, others, entries: book.entries, kinds, kind: D.kindAt(kinds, today), known, billed: book.within({from: y + '-01-01', to: y + '-06-30'}).some(e => e.io === 'in' && !e.own && e.g > 0 && e.raws.some(r => r.kind === 'io' && !r.free)), money, shop});
    s.book = D.open(args, s.book); s.others = data.others.map((raws, i) => D.open({...args, raws}, s.others[i]));
    // 이미 센 세금계산서를 나눠 받은 돈이 있으면, 같은 매출인지 여쭙는 물음을 얹어 한 번 더 세운다. 앞에 얹어 둔 장부가 같은 자료의 것이면 거기서 달라진 것만 센다
    // 갈래에 이미 같은 매출이라고 말씀하신 것(told)도 여기서 얹어 또 여쭙지 않는다
    const first = bound(s.book, s.others), splits = hub.splits(first), told = hub.sames(first), moved = hub.moves(first), more = new Map();
    // 갈래가 세웠던 세금계산서가 홈택스 파일의 줄로 바뀌어도(moved), 그 장과 견주어 하신 답은 그대로다. 앞서 따로 판 것이라고 하신 장들(not)도 함께 옮긴다
    const now = ids => ids.split('+').map(x => moved.get(x) || x).sort().join('+');
    if (moved.size) for (const [id, c] of data.choices) for (const k of ['dup', 'split']) { const was = c[k], next = was?.to && {...was, to: now(was.to), ...(was.not ? {not: was.not.map(now)} : {})}; if (next && [next.to, ...(next.not || [])].join() !== [was.to, ...(was.not || [])].join()) more.set(id, {...(more.get(id) || c), [k]: next}); }
    for (const [id, dup] of told) more.set(id, {...(more.get(id) || data.choices.get(id)), dup});
    const choices = more.size ? new Map([...data.choices, ...more]) : data.choices;
    const over = (x, raws, was) => D.open({...args, raws, splits, choices}, was?.F.base === x.F.base ? was : x);
    s.split = splits.size || more.size ? {book: over(s.book, args.raws, s.split?.book), others: s.others.map((x, i) => over(x, data.others[i], s.split?.others[i]))} : null;
    return (s.cache = s.split ? bound(s.split.book, s.split.others) : first);
  }
  /* 화면에 보일 장부. 파일을 읽는 사이에는 읽기 전의 장부다 */
  const shownOf = a => { const s = stateOf(a); return s.reading && s.shown || (s.shown = book(a)); };
  /* 밖으로 내는 장부. 읽는 중에는 몇 파일만 든 장부라 내지 않는다 */
  const doneOf = a => { if (stateOf(a).reading) throw bad('파일을 읽는 중입니다. 다 읽은 다음 눌러 주세요.'); return book(a); };
  function view(a) {
    const s = stateOf(a);
    if (!s.swept) { try { sweep(a); } catch { /* 다음에 켤 때 지운다 */ } }
    let talk = false; try { talk = talkReady() === true; } catch { /* 카카오톡이 없는 것으로 본다 */ }
    const b = shownOf(a), own = hub.snaps(a, b), paid = new Set((own.parts.year?.dues || []).filter(v => v.type === 'vat' && v.done).map(v => v.span));
    return {...V.snapshotOf(b, s, talk, paid), ...own};
  }
  async function ledger(a, input) {
    const s = stateOf(a);
    // 내 가게에 적으신 것이 바뀌면 장부의 분류에도 바로 보인다. 못 읽었으면 앞에서 읽은 것을 쓴다
    try { s.products = (await readProducts()).map(x => str(x, 14)).filter(Boolean).slice(0, 6); } catch { /* 앞의 것 */ }
    if (!s.reading) await ready(a);
    return same(a) ? V.yearOf(shownOf(a), input?.year, s.products) : null;
  }
  const setPref = (a, fn) => write(a, db => { const p = B.prefsOf(db); fn(p); B.savePrefs(db, p); });
  const intake = createIntake({userData, clock, downloads, same, stateOf, dataOf, ready, hold: a => { stateOf(a).shown ||= book(a); }, write, changed, bad, reading, isClosed: () => closed});
  const inTurn = work => guard.tick({product: 'billing', compartment: guard.NO_COMPARTMENT}, work);
  const tick = () => inTurn(async () => { const a = closed ? null : account(); if (!a) return 0; try { return await intake.look(enter(a)); } catch { return 0; } });

  /* ── 파일로 내기 ── */
  /* 이 계정 장부 안의 폴더 하나 */
  function folderOf(a, name = '내보내기') {
    if (typeof name !== 'string' || !/^[가-힣a-zA-Z0-9 _]{1,40}$/.test(name)) throw Error('FOLDER');
    const dir = path.join(a.root, name);
    safeRoot(dir, userData); fs.mkdirSync(dir, {recursive: true, mode: 0o700});
    return dir;
  }
  /* 파일 하나를 「내보내기」 폴더에 적는다. 같은 이름이 있으면 번호를 붙인다 */
  function fileOut(a, name, bytes) {
    const dir = folderOf(a), {name: stem, ext, base: safe} = path.parse(name);
    let file = path.join(dir, safe);
    for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `${stem}_${n}${ext}`);
    fs.writeFileSync(file, bytes, {flag: 'wx', mode: 0o600});
    return file;
  }
  function outFolder(a, name) {
    const dir = folderOf(a);
    let to = path.join(dir, name);
    for (let n = 2; fs.existsSync(to); n++) to = path.join(dir, `${name}_${n}`);
    const making = path.join(dir, '.만드는중_' + randomUUID());
    fs.mkdirSync(making, {mode: 0o700});
    return {to, making};
  }
  /* 원본을 하나씩 다시 읽는 사이에 장부가 바뀌었으면 모은 것을 버리고 처음부터 다시 모은다 */
  async function packFiles(a, key, fits) {
    for (let n = 0; n < 4; n++) { const made = await gather(a, key, fits); if (made) return made; }
    throw bad('장부가 바뀌는 중입니다. 잠시 뒤 다시 눌러 주세요.');
  }
  /* fits(장부, 기간): 화면에서 보신 글과 받으실 분이 이 장부에도 맞는지 본다. 어긋나면 던진다 */
  async function gather(a, key, fits) {
    const b = doneOf(a), p = V.spans(b).filing;
    if (!p || p.key !== key) throw bad('신고 기간이 바뀌었습니다. 오늘 목록을 다시 읽어 주세요.');
    fits(b, p);
    // 통장 파일에는 집안 돈까지 다 들어 있다. 개인 돈으로 정하신 거래가 있거나 못 알아본 표가 든 파일, 읽은 금액을 아직 확인하지 않으신 파일도 그대로 보내지 않는다(held). 보관한 원본을 다시 읽어 줄마다 본다
    const originals = [], names = new Set(), own = new Set(b.entries.filter(e => e.own).flatMap(e => e.raws.map(r => r.id)));
    let size = 0, left = 0, held = 0, wide = 0;
    for (const f of b.data.files.filter(f => f.to >= p.from && f.from <= p.to)) {
      if (f.kinds.includes('bank') || f.part || b.data.doubt.has(f.id) || stateOf(a).unknown.has(f.id)) { held++; continue; }
      const bytes = intake.original(a, f, 100 * 1024 * 1024 - size);
      if (!bytes) { left++; continue; }
      const got = await intake.reread(f, bytes, b.data.prefs);
      if (!same(a)) throw B.fail('AUTH_CHANGED');
      // 못 읽은 줄이 있으면 그 줄이 개인 돈인지 모른다
      if (!got?.ok || got.part || got.skipped || got.kinds.includes('bank') || got.rows.some(r => own.has(r.id))) { held++; continue; }
      // 신고 기간 밖의 거래도 든 원본은 받은 그대로 넣되 몇 개인지 알려 드린다. 보내는 것은 사장님이 하신다
      if (got.rows.some(r => r.date < p.from || r.date > p.to)) wide++;
      size += bytes.length;
      let name = f.name; for (let n = 2; names.has(name); n++) name = f.name.replace(/(?:\.[^.]*)?$/, x => `_${n}${x}`);
      names.add(name); originals.push([name, bytes]);
    }
    if (!same(a)) throw B.fail('AUTH_CHANGED');
    if (book(a) !== b) return null;
    const tax = V.taxOn(b, p), pack = vatPack(tax.list, p, tax.terms, originals, clock()), {to, making} = outFolder(a, pack.folder);
    try {
      for (const [name, bytes] of pack.files) fs.writeFileSync(path.join(making, name), bytes, {flag: 'wx', mode: 0o600});
      for (let i = 0; ; i++) {
        // 이름을 다시 붙이기를 기다린 사이에 로그인이나 장부가 바뀌었으면 앞의 장부로 만든 묶음을 남기지 않는다
        if (!same(a)) throw B.fail('AUTH_CHANGED');
        if (book(a) !== b) { fs.rmSync(making, {recursive: true, force: true}); return null; }
        try { fs.renameSync(making, to); break; } catch (e) { if (i >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(e?.code)) throw e; await new Promise(r => setTimeout(r, 150 * (i + 1))); }
      }
    } catch (e) { try { fs.rmSync(making, {recursive: true, force: true}); } catch { /* 다음에 지운다 */ } throw e; }
    return {folder: to, left, held, wide, files: pack.files.map(([n, x]) => ({name: n, size: x.length}))};
  }
  const open = async (fn, arg) => { try { return !(await fn(arg)); } catch { return false; } };
  /* 글을 복사하고 이 PC의 카카오톡을 앞으로 꺼낸다. 받는 사람을 고르고 보내는 일은 사람이 한다 */
  const talkOut = body => { copy(body); return open(async () => { if (talkReady() !== true) throw Error('NO_TALK'); await openTalk(); return ''; }); };

  /* ── 부탁 ── */
  const remember = (a, steps) => { const s = stateOf(a), id = randomUUID(); s.undo.set(id, steps); while (s.undo.size > UNDO_MAX) s.undo.delete(s.undo.keys().next().value); return id; };
  const entryOf = (b, id) => b.entries.find(e => e.id === id) || (() => { throw bad('장부가 그 사이 바뀌었습니다. 다시 골라 주세요.'); })();
  /* 설정 한 칸을 바꾸고 되돌릴 표를 준다 */
  const setOne = (a, key, sub, value) => remember(a, [write(a, db => B.setSub(db, key, sub, value))]);
  const wonOf = v => (Number.isSafeInteger(v) && v > 0 && v <= 1e10 ? v : 0);
  /* 장부가 적으라고 한 것(solio-tax-ledger.cjs의 plan)을 적는다. → 되돌릴 표 */
  const jot = (db, steps) => steps.map(s => B.pick(db, s.scope, s.id, s.field, s.value));
  /* 거래 하나를 고치고, 되돌릴 표와 같은 곳의 규칙까지 적었는지(ruled)를 준다. 손으로 적은 거래는 그 거래의 판 번호도 올려, 처음 적을 때의 되돌리기가 고친 거래를 지우지 못하게 한다 */
  function setEntry(a, b, e, k, v, placed) {
    const x = e.mine ? b.data.manual.find(m => 'my:' + m.id === e.id) : null, steps = b.book.planOne(e, k, v, {ruling: b.data.prefs.rule}).filter(s => placed || s.id === e.id && s.scope === 'entry');
    return {undo: remember(a, write(a, db => [...jot(db, steps), ...(x ? [B.thing(db, 'my', x.id, x)] : [])])), ruled: steps.some(s => s.scope === 'rule' && s.value !== undefined)};
  }
  /* 빼신 파일을 아주 지운다. 되돌리실 수 있는 것은 마지막에 빼신 파일 하나고, 앱을 다시 켜면 그것도 지운다. 원본을 못 지웠으면(다른 프로그램이 열어 둔 때) 장부에 남겨 두었다가 다음에 다시 지운다.
     되돌리지 못하게 장부에 먼저 적고 나서 원본을 지운다. 차례가 바뀌면 원본이 없는 파일이 되살아날 수 있다 */
  function sweep(a) {
    stateOf(a).swept = true;
    const {gone} = dataOf(a);
    if (!gone.length) return;
    write(a, db => B.sealFiles(db, gone.map(f => f.id)));
    const done = gone.filter(f => { try { fs.rmSync(intake.originalOf(a, f), {force: true}); return true; } catch { return false; } });
    if (done.length) write(a, db => B.dropFiles(db, done.map(f => f.id)));
  }
  const ACTS = {
    async files(a) { const picked = await chooseFiles(); if (!same(a)) return null; if (!picked?.length) return {none: true}; return {read: await intake.readFiles(a, picked)}; },
    /* 창에 놓은 파일. 영수증 사진처럼 갈래가 맡는 것은 그 갈래로 보내고(did), 나머지는 장부가 읽는다 */
    async drop(a, {paths}) {
      const {given, rest} = hub.share(paths), did = [];
      for (const [what, list] of given) {
        let got;
        // 한 갈래가 받지 못해도 함께 놓으신 다른 파일은 읽는다
        try { got = await hub.acts[what](a, {paths: list}); } catch (e) { if (['AUTH_CHANGED', 'DATA_DELETING', 'NOT_AVAILABLE'].includes(e?.code)) throw e; got = {ok: false, message: e?.code === 'INVALID' ? e.say : '파일을 받지 못했습니다. 다시 놓아 주세요.'}; }
        if (!got || !same(a)) return null;
        did.push({...got, do: what});
      }
      return {...(did.length ? {did} : {}), ...(rest.length || !given.length ? {read: await intake.readFiles(a, rest)} : {})};
    },
    /* 못 알아본 표의 칸을 사람이 골라 주었다 */
    async map(a, {id, kind, at}) {
      const {unknown} = stateOf(a), u = unknown.get(id);
      if (!u || !KINDS.includes(kind)) throw bad('칸을 다시 골라 주세요.');
      const cols = Object.fromEntries(PICK.filter(k => at[k] < u.head.length).map(k => [k, at[k]]));
      if (cols.date === undefined || (kind === 'bank' ? cols.inn === undefined && cols.out === undefined && cols.total === undefined : cols.total === undefined)) throw bad('날짜와 금액이 든 칸은 꼭 골라 주세요.');
      let r;
      try { r = await intake.alone(a, () => intake.takeFile(a, {name: u.name, bytes: u.bytes, saved: u.saved, pick: {kind, at: cols, sig: u.sig, tab: u.tab, ...(u.one ? {one: u.one} : {})}, live: () => unknown.get(id) === u})); } catch (e) { if (e?.code === 'LIMIT') throw bad('장부에 담을 수 있는 양을 넘어 넣지 않았습니다.'); throw e; }
      // 읽는 사이에 그 표를 거두셨으면 적지 않는다
      if (!r) return {};
      if (r.code === 'OTHER') throw bad('다른 사업자의 자료라 넣지 않았습니다.');
      if (r.code === 'SIDE') throw bad('들어온 돈인지 나간 돈인지 알 수 없습니다. 들어온 돈 칸과 나간 돈 칸을 따로 골라 주세요.');
      if (!r.ok) throw bad('고르신 칸에서 날짜와 금액을 읽지 못했습니다. 다른 칸을 골라 주세요.');
      intake.told(a, [r], false);
      return {read: [r]};
    },
    /* 넣은 파일 하나를 통째로 뺀다. 그 파일로만 알던 사업자번호와 이름도 함께 잊는다(book의 ownerOf) */
    dropFile(a, {id}) {
      const f = dataOf(a).files.find(x => x.id === id);
      if (!f) throw bad('이미 뺀 파일입니다.');
      sweep(a);
      // 그 파일에서 여쭙던 표도 함께 거둔다. 되돌리시면 다시 여쭙는다
      const s = stateOf(a), undo = remember(a, [write(a, db => { const p = B.prefsOf(db); p.dropped = [...p.dropped.filter(x => x.id !== f.id), {id: f.id, ink: f.ink, co: coTold(f.name)}]; B.savePrefs(db, p); return B.hideFile(db, s.shelf, f.id, 1); })]);
      s.aside = s.unknown.get(f.id) || null; s.unknown.delete(f.id); s.pulled.set(f.id, ++s.turn);
      return {name: f.name, undo};
    },
    /* 읽은 금액이 맞는지 여쭌 것의 답. 맞으면 같은 모양의 표는 다음부터 여쭙지 않는다(form).
       다르면 어느 칸이 금액인지 여쭌다. 칸을 새로 고르실 때까지 그 파일은 세금이 더 나오는 쪽으로 센 채 장부에 그대로 둔다 */
    sure(a, {id, ok}) {
      const {files, doubt} = dataOf(a), f = files.find(x => x.id === id), list = doubt.get(id), {unknown} = stateOf(a);
      if (!f || !list) throw bad('이미 정하신 파일입니다.');
      if (ok) return {name: f.name, form: f.doubts.some(d => !d.off), undo: remember(a, write(a, db => B.sureFile(db, f)))};
      const s = stateOf(a);
      if (!intake.roomFor(s, id, 0)) throw bad('칸을 여쭐 표가 많이 밀려 있습니다. 앞의 표부터 알려 주신 뒤 다시 눌러 주세요.');
      const bytes = intake.original(a, f);
      if (bytes && !intake.roomFor(s, id, bytes.length)) throw bad('칸을 여쭐 표가 많이 밀려 있습니다. 앞의 표부터 알려 주신 뒤 다시 눌러 주세요.');
      if (!bytes) throw bad('보관해 둔 원본을 찾지 못했습니다. 같은 파일을 한 번 더 넣으신 뒤 다시 눌러 주세요.');
      const [{head, sample, sig, tab, at, one}] = list, rest = [...unknown].filter(([k]) => k !== id);
      unknown.clear(); for (const [k, u] of [[id, {id, ink: f.ink, name: f.name, bytes, saved: f.saved, head, sample, sig, tab, at, again: true, ...(one ? {one} : {})}], ...rest]) unknown.set(k, u);
      return {name: f.name};
    },
    /* 금액이 달라 칸을 다시 여쭌 표는 장부에도 들어 있다. 그 표를 빼시면 파일째 뺀다 */
    forget(a, {id}) { const {unknown} = stateOf(a); if (unknown.get(id)?.again && dataOf(a).files.some(f => f.id === id)) return ACTS.dropFile(a, {id}); unknown.delete(id); return {}; },
    /* 물어본 기간의 거래에만 답을 적는다. key는 오늘 목록이 물은 기간, id는 장부에서 고른 거래, mark는 화면이 보인 거래들의 표다. 하나라도 지금 장부와 맞지 않으면 적지 않는다.
       파일을 읽는 사이에는 앞의 장부가 보인다. 그사이 같은 갈래에 새 거래가 들어왔으면, 보지 못하신 거래까지 이 답으로 정하지 않는다.
       아직 정하지 않은 것이 있으면 그것만 정하고, 장부에서 이미 정하신 거래를 고르셨으면 그 거래만 바꾼다(only). 규칙은 그 기간의 첫날부터 쓴다. 다른 기간에 규칙으로 정해진 것은 그대로 굳히고, 정하지 않은 것은 그대로 남긴다 */
    pick(a, {group, ans, mark, key, id}) {
      const b = book(a), {now, filing} = V.spans(b), at = id === undefined ? null : b.entries.find(e => e.id === id && e.group === group && e.ask);
      const on = at && D.periodOf(at.date, b.kinds), p = at ? (key === undefined || on.key === key ? on : null) : id === undefined ? [now, filing].find(x => x && x.key === key) : null, {es, only} = p ? V.groupIn(b, group, p, id) : {es: []};
      if (!es.length || ![D.ASKS[es[0].ask].a[0], D.ASKS[es[0].ask].b[0]].includes(ans)) throw bad('장부가 그 사이 바뀌었습니다. 다시 골라 주세요.');
      if (D.markOf(es) !== mark) throw bad(stateOf(a).reading ? '읽는 중인 파일에 같은 물음의 거래가 더 있습니다. 다 읽은 다음 골라 주세요.' : '그 사이 같은 물음의 거래가 달라졌습니다. 다시 보고 골라 주세요.');
      const {rule, ack} = b.data.prefs;
      write(a, db => {
        jot(db, b.book.plan(group, es, ans, {from: p.from, ruling: rule, only}));
        // 이번에 고르신 거래도 함께 적는다. 앞서 정하신 거래까지 「이번에 줄어든 부가세」에 넣거나, 다시 고르실 때 바꾸지 않는다
        const mine = r => r.g === group && r.from === p.from, was = (ack.round || []).find(mine);
        if (!only) B.setSub(db, 'ack', 'round', [...(ack.round || []).filter(r => !mine(r)), {g: group, ans, from: p.from, ids: [...new Set([...(was?.ids || []), ...es.map(e => e.id)])]}].slice(-200));
      });
      return {};
    },
    /* 다음에도 이렇게 적기를 켜고 끈다. 끄면 규칙으로 정해진 것을 거래마다 굳히고 새 거래는 모두 여쭙는다. 켜면 이번에 고르신 답으로 규칙을 만든다 */
    rule(a, {on}) {
      const b = book(a), {rule, ack} = b.data.prefs;
      if (on === rule) return {};
      write(a, db => {
        // 끄시면 앞의 규칙은 지운다. 꺼 둔 동안 들어온 거래가 다시 켤 때 옛 규칙으로 바뀌지 않는다
        if (!on) { jot(db, b.book.holdAll()); B.clearRules(db); }
        // 켜시면 이미 들어온 거래의 다음 날부터 쓴다. 꺼 둔 사이에 들어온 것은 정하시지 않은 채로 둔다
        else jot(db, b.book.planRules(ack.round || []));
        const p = B.prefsOf(db); p.rule = on; B.savePrefs(db, p);
      });
      return {};
    },
    /* 저절로 읽은 결과를 보셨다. 보시는 사이에 더 읽었으면(at이 stamp와 다르면) 새 결과를 남겨 다시 보인다 */
    told(a, {stamp}) { setPref(a, p => { if (p.last?.at === stamp) delete p.last; }); return {}; },
    asked(a) { return {undo: setOne(a, 'ack', 'round', undefined)}; },
    /* 화면에서 보신 금액을 적는다. 그 사이에 금액이 크게 달라졌으면 다음 판에서 다시 알린다 */
    seen(a, {key, due}) { const b = book(a), p = V.spans(b).now; if (p.key !== key) throw bad('신고 기간이 바뀌었습니다. 오늘 목록을 다시 읽어 주세요.'); const {when} = V.taxOn(b, p).vat; return {undo: setOne(a, 'ack', 'vat', {key, due, month: b.today.slice(0, 7), ...(when ? {when} : {})})}; },
    skip(a, {what}) { if (!['files', 'year'].includes(what)) throw bad('다시 눌러 주세요.'); const day = dayText(clock()); return {undo: setOne(a, 'skip', what, what === 'year' ? String(Number(day.slice(0, 4)) - 1) : day.slice(0, 7))}; },
    own(a, {id, own}) {
      const b = book(a), e = entryOf(b, id);
      if (e.io === 'tax' || e.io === 'move' || (e.ask && !D.ASIDE.has(e.ask))) throw bad('이 거래는 여기서 바꾸지 않습니다.');
      return setEntry(a, b, e, 'own', own, !e.ask);
    },
    cat(a, {id, cat}) {
      const b = book(a), e = entryOf(b, id), c = str(cat, 20);
      if (!c || e.io === 'tax' || e.io === 'move') throw bad('분류를 다시 골라 주세요.');
      return setEntry(a, b, e, 'cat', c, e.io === 'out');
    },
    /* 계산서의 대금으로 맞춘 출금이 사실은 따로 쓴 돈이라고 하셨다. 그 한 줄에만 적는다 */
    apart(a, {id, on}) {
      const e = entryOf(book(a), id);
      if (!e.dues && !e.apart) throw bad('이 거래는 여기서 바꾸지 않습니다.');
      return {undo: remember(a, write(a, db => jot(db, [{scope: 'entry', id: e.id, field: 'apart', value: on || undefined}])))};
    },
    watch(a, {on}) { intake.setWatch(a, on); return {}; },
    /* 유형은 1월이나 7월에 바뀐다. 처음 고르시거나 all이면 처음부터 그 유형이고, 아니면 이번 반기의 첫날부터 바뀐 것으로 적는다 */
    kind(a, {kind, all}) {
      if (!['normal', 'simple'].includes(kind)) throw bad('과세 유형을 골라 주세요.');
      const b = book(a), from = `${b.today.slice(0, 4)}-${b.today.slice(5, 7) < '07' ? '01' : '07'}-01`, runs = Array.isArray(b.kinds) ? b.kinds : [{from: '', kind: b.kinds}];
      const next = b.known && all !== true ? [...runs.filter(r => r.from < from), {from, kind}].filter((r, i, list) => !i || list[i - 1].kind !== r.kind) : [{from: '', kind}];
      setPref(a, p => { p.kinds = next; });
      // 매출 관리의 부가세 줄도 같은 유형으로 선다. 그 장부를 쓰지 않으면 만들지 않는다
      try { if (fs.existsSync(revenueFile(a))) require('./revenue-ledger.cjs').runLedger(path.join(a.home, 'Revenue'), 'taxKind', {kind}, clock(), undefined, userData); } catch { /* 다음에 그 화면에서 묻는다 */ }
      return {};
    },
    /* 카드 매출 공제는 주로 손님에게 파는 사업의 것이다. 사업자에게만 파는 곳이면 빼 주지 않는다 */
    trade(a, {on}) { setPref(a, p => { p.trade = on; }); return {}; },
    /* 문을 연 달(2026-03). 해만 적으면(2025) 그 해나 그 전에 연 것이다. 비우면 첫 매출의 달로 센다 */
    born(a, {month}) { if (!/^(?:20\d\d(?:-(?:0[1-9]|1[0-2]))?)?$/.test(month) || month > dayText(clock()).slice(0, 7)) throw bad('문을 여신 달을 골라 주세요.'); setPref(a, p => { p.born = month; }); return {}; },
    rate(a, {rate}) { if (!RATES.includes(rate)) throw bad('업종을 골라 주세요.'); setPref(a, p => { p.rate = rate; }); return {}; },
    mail(a, {to, name}) { const t = str(to, 254); if (t && !MAIL.test(t)) throw bad('메일 주소를 다시 확인해 주세요.'); setPref(a, p => { p.mail = {to: t, name: str(name, 40)}; }); return {}; },
    /* keep: 2027년에도 3.3%를 떼는 일이라고 고르셨다. 그 가운데 의료보건 일은 care다 */
    payNew(a, {name, work, pay, keep = false}) {
      const n = str(name, 30), g = wonOf(pay); if (!n || !g) throw bad('받으실 분과 금액을 적어 주세요.');
      const x = {id: randomUUID(), name: n, work: str(work, 40), pay: g, ...(keep ? {keep} : {}), state: 'wait', made: dayText(clock())};
      return {id: x.id, undo: remember(a, [write(a, db => B.thing(db, 'pay', x.id, x))])};
    },
    paySet(a, {id, pay}) { const g = wonOf(pay), x = book(a).data.pays.find(y => y.id === id && y.state === 'wait'); if (!x || !g) throw bad('금액을 다시 적어 주세요.'); write(a, db => B.thing(db, 'pay', id, {...x, pay: g})); return {}; },
    /* 떼는 세율과 내는 달은 「보냈어요」를 누르신 날이 아니라 돈을 보내신 날로 정한다 */
    paySent(a, {id, pay, date}) {
      const today = dayText(clock()), day = date ?? today, x = book(a).data.pays.find(y => y.id === id && y.state === 'wait'); if (!x) throw bad('이미 적은 일입니다.');
      if (x.pay !== pay) throw bad('금액이 그 사이 바뀌었습니다. 다시 보고 눌러 주세요.');
      if (!/^20\d\d-\d\d-\d\d$/.test(day) || !realDay(day) || day > today) throw bad('보내신 날을 다시 골라 주세요.');
      return {due: D.wageDue(day), ...(D.wage(x.pay, day, x.keep).all ? {} : {none: true}), undo: remember(a, [write(a, db => B.thing(db, 'pay', id, {...x, state: 'sent', date: day, send: D.wage(x.pay, day, x.keep).send}))])};
    },
    payDrop(a, {id}) { const x = book(a).data.pays.find(y => y.id === id && y.state === 'wait'); if (!x) throw bad('이미 보냈거나 지운 일입니다.'); return {undo: remember(a, [write(a, db => B.thing(db, 'pay', id, undefined))])}; },
    add(a, {io, date, name, g}) {
      const n = str(name, 60), won = wonOf(g), today = dayText(clock());
      if (!['in', 'out'].includes(io) || !n || !won || !/^20\d\d-\d\d-\d\d$/.test(date || '') || !realDay(date) || date > today) throw bad('날짜와 내용, 금액을 적어 주세요. 앞날의 거래는 적지 않습니다.');
      const x = {id: randomUUID(), io, date, name: n, g: won};
      return {id: 'my:' + x.id, undo: remember(a, [write(a, db => B.thing(db, 'my', x.id, x))])};
    },
    dropMine(a, {id}) { const k = String(id || '').replace(/^my:/, ''); if (!book(a).data.manual.some(x => x.id === k)) throw bad('이미 지운 거래입니다.'); return {undo: remember(a, [write(a, db => B.thing(db, 'my', k, undefined))])}; },
    async vatMail(a, {key, to, mark, text}) {
      // 원본을 다시 읽는 사이에 낼 금액이나 받으실 분이 바뀌면, 앞서 쓰신 글을 새 자료나 다른 분께 붙이지 않는다
      const fresh = (b, p) => { if (b.data.prefs.mail.to !== to) throw bad('받으실 분이 그 사이 바뀌었습니다. 주소를 다시 보고 눌러 주세요.'); if (V.markOf(b, p) !== mark) throw bad('낼 금액이나 거래가 그 사이 바뀌었습니다. 보낼 글을 다시 보고 눌러 주세요.'); };
      const made = await packFiles(a, key, fresh), {prefs} = book(a).data, w = word(key), body = str(text, 3000).replace(/\n/g, '\r\n');
      if (!same(a)) return null;
      const head = `mailto:${MAIL.test(to) ? to : ''}?subject=${encodeURIComponent(`${w.slice(0, 4)}년 ${w.slice(5)} 부가세 신고 자료${prefs.owner.name ? ', ' + prefs.owner.name : ''}`)}`, full = head + '&body=' + encodeURIComponent(body.toWellFormed()), fits = full.length <= 2000;
      if (!fits) copy(body);
      // 폴더를 여는 사이에 로그인이 바뀌었으면 앞 계정의 메일 창을 띄우지 않는다
      const folder = await open(openPath, made.folder);
      if (!same(a)) return null;
      const mail = await open(openExternal, fits ? full : head);
      return {files: made.files, left: made.left, held: made.held, wide: made.wide, folder, mail, pasted: !fits, where: path.basename(made.folder)};
    },
    async talk(a, {text}) { const t = str(text, 1000); if (!t) throw bad('보낼 글을 적어 주세요.'); return {opened: await talkOut(t)}; },
    async hometax() { return {opened: await open(openExternal, HOMETAX)}; },
    async wetax() { return {opened: await open(openExternal, WETAX)}; },
    filed(a, {key}) { const b = book(a), p = V.spans(b).filing; if (!p || p.key !== key || !b.book.within(p).length) throw bad('신고 기간이나 장부가 바뀌었습니다. 오늘 목록을 다시 읽어 주세요.'); return {undo: setOne(a, 'filed', key, b.today)}; },
    async export(a, {year}) {
      const b = doneOf(a), y = year || b.today.slice(0, 4);
      if (!D.live(b.entries).some(e => e.io !== 'tax' && e.date.startsWith(y))) throw bad('이 해에 적은 거래가 없습니다.');
      const file = fileOut(a, `간편장부_${y}.xlsx`, simpleBook(b.entries, y, b.kinds));
      return {file: path.basename(file), opened: await open(showFile, file)};
    },
    undo(a, {token}) { const s = stateOf(a), steps = s.undo.get(token); if (!steps) throw bad('되돌릴 것이 없습니다.'); const files = steps.filter(x => x.t === 'file').map(x => x.id); write(a, db => { B.undo(db, s.shelf, steps); if (files.length) { const p = B.prefsOf(db); p.dropped = p.dropped.filter(x => !files.includes(x.id)); B.savePrefs(db, p); } }); s.undo.delete(token); for (const id of files) s.pulled.delete(id); if (s.aside && steps.some(x => x.t === 'file' && x.id === s.aside.id)) { s.unknown.set(s.aside.id, s.aside); s.aside = null; } return {}; },
  };
  /* 장부에 붙은 갈래(solio-tax-part.cjs). 셈과 저장은 위의 것을 그대로 쓴다 */
  const hub = createParts(parts, {
    today: () => dayText(clock()), clock, same, changed, held: (a, key) => (stateOf(a).held[key] ||= {}), book, done: doneOf, write, remember, folder: folderOf, save: fileOut,
    /* 장부가 이 거래 하나에 여쭌 것에 답할 때 적을 것. 여쭙지 않은 거래거나 그 물음의 답이 아니면 null */
    answer: (a, id, v) => { const b = book(a), e = b.entries.find(x => x.id === id), q = e && D.asking(e) ? D.ASKS[e.ask] : null; return q && [q.a[0], q.b[0]].includes(v) ? b.book.plan(e.group, [e], v, {only: true}) : null; },
    show: file => open(showFile, file), browse: async url => /^https:\/\//.test(url) && await open(openExternal, url), copy, talk: talkOut, choose: want => chooseFiles(want), picture: () => readPicture(),
  }), all = {takes: {...TAKES, ...hub.takes}, acts: {...ACTS, ...hub.acts}};

  const guarded = async work => {
    if (closed) return {ok: false, code: 'DATA_DELETING'};
    const a = account();
    if (!a) return {ok: false, code: 'SIGN_IN_REQUIRED'};
    // 들어오신 때를 아직 장부에 못 적었으면 여기서도 다시 적는다. 바로 앱을 끄셔도 남의 파일을 읽지 않는다
    intake.noteEntry(enter(a));
    try { const out = await work(a); return same(a) && out ? out : {ok: false, code: 'AUTH_CHANGED'}; }
    catch (e) {
      if (['AUTH_CHANGED', 'DATA_DELETING', 'NOT_AVAILABLE'].includes(e?.code)) return {ok: false, code: e.code};
      return e?.code === 'INVALID' ? {ok: false, code: 'INVALID', message: e.say} : {ok: false, code: 'UNAVAILABLE', message: '장부를 열지 못했습니다. 저장 공간을 확인하고 다시 눌러 주세요.'};
    }
  };
  function startWatch() { if (!closed && !watchTimer && timers) { watchTimer = timers.setInterval(() => void tick(), 30000); watchTimer.unref?.(); } }
  return {
    snapshot: () => { startWatch(); return guarded(async a => { if (!stateOf(a).reading) await ready(a); return same(a) ? view(a) : null; }); },
    ledger: input => guarded(a => ledger(a, input)),
    act: input => { startWatch(); return guarded(async a => {
      const [what, got] = take(all.takes, input), out = await all.acts[what](a, got);
      if (!out) return null;
      // 이미 적은 뒤에는 새 화면을 못 만들어도 적었다고 답한다. 못 적은 줄 알고 다시 누르시면 같은 거래가 두 번 적힌다. 화면은 따로 다시 읽게 한다
      let snap = null;
      try { if (!stateOf(a).reading) await ready(a); if (same(a)) snap = view(a); } catch { changed(a); }
      return same(a) ? {ok: true, ...out, ...(snap ? {snap} : {})} : null;
    }); },
    /* takes: 받는 칸, faults: 갈래가 던진 것(시험이 본다) */
    tick, acts: Object.keys(all.acts), takes: all.takes, faults: hub.faults,
    /* 계정이 바뀌거나 자료를 지우면 들고 있던 것을 모두 잊는다 */
    accountChanged: () => {
      const a = account();
      // 같은 로그인에서 인증만 새로 받은 것이면 여쭙던 표와 되돌리기를 그대로 둔다
      if (a && here && here.id === a.id && here.generation === a.generation) return;
      states.clear(); intake.stop(); hub.stop(); if (a) inTurn(() => enter(a));
    },
    close: () => { closed = true; states.clear(); intake.close(); hub.stop(); if (watchTimer) timers.clearInterval(watchTimer); watchTimer = null; },
  };
}
module.exports = {createSolioTax, WATCH_NAME, RATES, TAKES: {...TAKES, ...takesOf(PARTS)}};
