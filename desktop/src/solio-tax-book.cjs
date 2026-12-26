'use strict';
// 솔리오 장부의 저장소(2026-12-19). 이 PC의 이 계정 폴더 안 BillingAssistant/<계정>/Tax/ 한 자리에만 둔다.
// 줄은 파일마다 따로, 천 줄씩 한 글로 묶어 적고 열 때 겹친다. 그래서 파일 하나를 빼면 그 파일에서 온 것만 정확히 빠지고, 되돌리면 그대로 돌아온다.
// 읽은 줄과 정하신 것만 적고, 거래와 세금은 solio-tax-ledger.cjs가 센다. 그래서 파일이 더 들어오면 앞에서 정한 것이 그대로 이어진다.
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const guard = require('./write-guard.cjs');
const {fs} = guard;
const {safeRoot} = require('./revenue-ledger.cjs');
const {baseOf, farId} = require('./solio-tax-read.cjs'), {issuerIn, vague, differs, near, told: saidOn} = require('./solio-tax-words.cjs'), {index} = require('./solio-tax-days.cjs');

const MAX_RAWS = 200000;
const START = Object.freeze({kinds: [], rate: 0, trade: false, born: '', mail: {to: '', name: ''}, rule: true, watch: {on: false, since: 0, seen: [], old: []}, ack: {}, skip: {}, filed: {}, taxed: {}, maps: {}, dropped: []});
const fail = (code, message) => Object.assign(new Error(message || code), {code, say: message || ''});

/* 짧게 열고 닫는다. work(db)가 던지면 하나도 남기지 않는다 */
function withBook(root, base, work, {write = false} = {}) {
  const file = path.join(root, 'book.sqlite');
  safeRoot(root, base);
  if (!write && !fs.existsSync(file)) return work(null);
  if (write) { fs.mkdirSync(root, {recursive: true, mode: 0o700}); safeRoot(root, base); }
  guard.check(file);
  const st = fs.lstatSync(file, {throwIfNoEntry: false});
  if (st && (!st.isFile() || st.nlink !== 1)) throw fail('UNAVAILABLE');
  if (!st) fs.closeSync(fs.openSync(file, 'wx', 0o600));
  const db = new DatabaseSync(path.toNamespacedPath(file));
  try {
    db.exec('PRAGMA busy_timeout=500; PRAGMA trusted_schema=OFF;');
    if (write) {
      db.exec('BEGIN IMMEDIATE');
      db.exec('CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,body TEXT NOT NULL,at INTEGER NOT NULL,auto INTEGER NOT NULL DEFAULT 0,off INTEGER NOT NULL DEFAULT 0,ver TEXT NOT NULL);'
        + 'CREATE TABLE IF NOT EXISTS raws(file TEXT NOT NULL,n INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(file,n));'
        + 'CREATE TABLE IF NOT EXISTS picks(scope TEXT NOT NULL,id TEXT NOT NULL,field TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(scope,id,field));'
        + 'CREATE TABLE IF NOT EXISTS things(kind TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(kind,id));'
        + 'CREATE TABLE IF NOT EXISTS revs(k TEXT PRIMARY KEY,n INTEGER NOT NULL);'
        + 'CREATE TABLE IF NOT EXISTS prefs(k INTEGER PRIMARY KEY,body TEXT NOT NULL)');
    } else if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='prefs'").get()) return work(null);
    const out = work(db);
    if (write) db.exec('COMMIT');
    return out;
  } catch (e) {
    if (write) try { db.exec('ROLLBACK'); } catch { /* 이미 되돌려졌다 */ }
    throw e;
  } finally { db.close(); }
}

/* 같은 문장은 한 번만 푼다. 한 번에 수천 줄을 적기도 한다 */
const said = new WeakMap();
const ask = (db, sql) => { let m = said.get(db); if (!m) said.set(db, m = new Map()); let s = m.get(sql); if (!s) m.set(sql, s = db.prepare(sql)); return s; };

/* 앞에서 풀어 둔 것(shelf). 파일의 줄은 넣을 때마다 새로 붙이는 판 이름(ver)으로 찾는다. 그래서 적다가 되돌려져도 다른 줄을 꺼내 쓰지 않는다.
   들어 있는 파일이 그대로면 겹친 줄도 같은 목록을 준다. 장부는 목록이 같은지만 보고 다시 셀지 정한다 */
const createShelf = () => ({rows: new Map(), stack: null, picks: {entry: new Map(), rule: new Map()}});
const NONE = Object.freeze([]);
const rowsAt = (db, shelf, f) => { let l = shelf.rows.get(f.ver); if (!l) shelf.rows.set(f.ver, l = ask(db, 'SELECT body FROM raws WHERE file=? ORDER BY n').all(f.id).flatMap(r => JSON.parse(r.body))); return l; };
/* 읽은 금액을 아직 확인받지 못한 파일과 그 표들. 처음 보는 꼴의 표(f.doubts)는 「네, 맞습니다」라고 하실 때까지 여기 남는다.
   확인하신 것은 그 파일(file:)과, 그 꼴을 그 칸으로 읽는 것(form:)이다. 확인하신 꼴이라도 파일에 적힌 합계와 어긋나면(off) 다시 여쭙는다 */
const keysOf = list => list.map(d => d.key).join();
function doubtsOf(db) {
  const sure = new Map(ask(db, "SELECT id,value FROM picks WHERE scope='sure'").all().map(x => [x.id, JSON.parse(x.value)])), out = new Map();
  for (const {id, body} of ask(db, 'SELECT id,body FROM files WHERE off=0').all()) {
    const list = JSON.parse(body).doubts || [], left = !list.length || sure.get('file:' + id) === keysOf(list) ? [] : list.filter(d => d.off || !sure.get('form:' + d.key));
    if (left.length) out.set(id, left);
  }
  return out;
}
/* 그 표에서 온 줄에는 표시(doubt)를 단다. 정하시기 전에는 세금이 더 나오는 쪽이라, 판 것은 부가세가 다 든 금액으로 본다. 산 것은 표시만 달아 두면 맞추는 쪽(solio-tax-papers.cjs)이 부가세를 빼지 않는다 */
const unseen = (rows, list) => (list ? rows.map(r => {
  if (!list.some(d => d.tab === r.sheet)) return r;
  const x = {...r, doubt: true}; for (const k of r.kind === 'biz' ? [] : SAYS) delete x[k];
  return x;
}) : rows);
/* 확인 전 파일이 어떻게 정해질지의 갈래. 파일마다 맞다고 하시거나(yes) 빼시거나(no) 아직 그대로다(적지 않음). 하나를 정하신 뒤 다른 하나가 남아 있을 때의 세금도 앞에 보신 것보다 많으면 안 되므로, 둘까지는 있을 수 있는 갈래를 모두 본다. 셋부터는 모두 맞을 때와 모두 빼실 때만 본다.
   빼시면 파일째 빠진다. 그 파일에 든 아는 표의 줄도 함께 없다. 세금은 갈래마다 장부를 세워 큰 쪽을 보인다(solio-tax-vat.cjs의 vatIn) */
const waysOf = ids => (ids.length > 2 ? ['yes', 'no'].map(v => new Map(ids.map(id => [id, v]))) : ids.reduce((l, id) => l.flatMap(m => ['yes', 'no', ''].map(v => (v ? new Map([...m, [id, v]]) : m))), [new Map()]).filter(m => m.size));
/* 읽은 금액이 맞다고 하셨다 → 되돌릴 것들 */
const sureFile = (db, f) => [pick(db, 'sure', 'file:' + f.id, 'ok', keysOf(f.doubts)), ...f.doubts.filter(d => !d.off).map(d => pick(db, 'sure', 'form:' + d.key, 'ok', true))];
/* 뺀 파일을 두고 살아 있는 줄을 겹친다. 저절로 읽은 파일이 먼저, 손수 넣으신 파일이 나중이라 손수 넣으신 값이 늘 이긴다. → open: 읽은 금액을 확인받지 못한 파일, raws: 겹친 줄, others(): 그 파일이 있을 때, 갈래(waysOf)마다의 겹친 줄, lines: 파일마다의 줄을 더한 수, kinds: 서로 다른 줄의 수. 다른 거래의 줄은 적을 때 이미 다른 열쇠를 받았다(settleIds) */
function stackOf(db, shelf) {
  const files = ask(db, 'SELECT id,ver,auto FROM files WHERE off=0 ORDER BY auto DESC,at,rowid').all(), open = doubtsOf(db), key = files.map(f => [f.ver, f.auto, ...(open.get(f.id) || []).map(d => d.key)].join(' ')).join();
  if (shelf.stack?.key === key) return shelf.stack;
  // 겹친 파일에는 그 파일에 적힌 값을 그대로 보인다. 세는 것은 하나라도 어느 파일이 다른지 보실 수 있어야 한다
  const told = r => ({file: r.file, line: r.line, date: r.date, g: r.g, name: r.name});
  const pile = read => {
    const all = new Map(), also = new Map(), mine = new Map(), bookAt = r => r.file + '|' + r.acct; let lines = 0;
    for (const f of files) for (const r of read(rowsAt(db, shelf, f), open.get(f.id), f.id)) {
      const was = all.get(r.id); lines++;
      if (!was) { all.set(r.id, r); continue; }
      if (!also.has(r.id)) also.set(r.id, [told(was)]);
      also.get(r.id).push(told(r)); all.set(r.id, newer(was, r));
      // 같은 통장인데 한쪽 파일에만 계좌번호가 적혀 있으면, 번호가 없는 파일의 다른 줄도 그 계좌의 것이다. 두 계좌로 알면 한쪽은 자료가 앞에서 끊긴 것으로 보인다
      if (r.kind === 'bank' && was.acct !== r.acct) { const [a, b] = numbered(r.acct) && !numbered(was.acct) ? [r, was] : [was, r]; if (!mine.has(bookAt(b))) mine.set(bookAt(b), a); }
    }
    const acctOf = r => { let x = r; for (let n = 0; n < 9 && !numbered(x.acct) && mine.has(bookAt(x)); n++) x = mine.get(bookAt(x)); return x.acct; };
    if (mine.size) for (const [id, r] of all) if (r.kind === 'bank') { const acct = acctOf(r); if (acct !== r.acct) all.set(id, {...r, acct}); }
    // 같은 줄이 여러 파일에 있으면 어느 파일들인지 함께 준다. 겹친 파일도 하나씩 골라 뺄 수 있어야 한다
    for (const [id, list] of also) { const r = all.get(id); all.set(id, {...r, also: list.filter(x => x.file !== r.file)}); }
    return {raws: [...all.values()].filter(r => r.g), lines, kinds: all.size};
  };
  const vers = new Set(files.map(f => f.ver)); for (const v of shelf.rows.keys()) if (!vers.has(v)) shelf.rows.delete(v);
  let more = null;
  return (shelf.stack = {key, open, ...pile(unseen), others: () => (more ||= waysOf([...open.keys()]).map(way => pile((rows, list, id) => { const v = way.get(id); return v === 'yes' ? rows : v === 'no' ? NONE : unseen(rows, list); }).raws))});
}
/* 회사 꼴과 빈칸을 뺀 이름이 같은가. 한쪽이 비었으면 견줄 것이 없어 같다고 본다 */
const same = (a, b) => { const [x, y] = [a, b].map(v => String(v || '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)|[\s()]/g, '').toLowerCase()); return !x || !y || x === y; };
/* 사업자번호 없이 견주는 두 파일이 같은 가게의 것일 수 있는가. 통장의 예금주는 「홍가상(만든사진관)」처럼 대표자와 상호를 이어 적기도 한다 */
const alike = (a, b) => same(a.name, b.name) && (same(a.boss, b.boss) || [[a, b], [b, a]].some(([x, y]) => [[x.boss, x.name], [x.name, x.boss], [x.name, '']].some(v => v[0] && same(v.join(''), y.boss))));
/* 누구의 가게인가. 따로 적어 두지 않고, 지금 들어 있는 손수 넣으신 파일만 보고 그때마다 세운다. 그래서 파일을 빼면 그 파일로만 알던 것도 함께 잊는다. who: 넣은 차례대로 */
function ownerOf(who) {
  const no = who.find(w => w.no)?.no || '', mine = who.filter(w => no && w.no === no), name = (no ? mine : who).find(w => w.name)?.name || '';
  // 번호가 적힌 파일이 하나도 없으면 먼저 넣으신 파일의 상호가 우리 가게다. 상호가 다른 파일의 대표자는 쓰지 않는다
  // 번호가 적힌 파일에 상호가 비어 있으면, 번호 없는 파일 가운데 대표자가 어긋나지 않는 것의 상호를 이어 쓴다
  const boss = mine.find(w => w.boss)?.boss || '', called = name || who.find(w => !w.no && w.name && same(w.boss, boss))?.name || '';
  return {no, name: called, boss: boss || who.find(w => w.boss && same(w.name, called))?.boss || ''};
}
function prefsOf(db) {
  const raw = db && ask(db, 'SELECT body FROM prefs WHERE k=1').get()?.body, p = raw ? JSON.parse(raw) : {};
  return {...structuredClone(START), ...p, mail: {...START.mail, ...p.mail}, watch: {...START.watch, ...p.watch}};
}
const savePrefs = (db, p) => ask(db, 'INSERT INTO prefs(k,body) VALUES(1,?) ON CONFLICT(k) DO UPDATE SET body=excluded.body').run(JSON.stringify(p));

/* 정하신 것 전부. 앞에서 읽은 것과 글이 같으면 그 값을 그대로 준다. 장부가 달라진 답만 찾아 다시 센다 */
function picksOf(db, shelf) {
  const read = {entry: new Map(), rule: new Map()}, out = {entry: new Map(), rule: new Map()};
  for (const {scope, id, field, value} of ask(db, 'SELECT scope,id,field,value FROM picks ORDER BY scope,id,field').all()) { const m = read[scope]; if (!m) continue; if (!m.has(id)) m.set(id, []); m.get(id).push(JSON.stringify(field) + ':' + value); }
  for (const scope of ['entry', 'rule']) {
    const had = shelf.picks[scope], now = shelf.picks[scope] = new Map();
    for (const [id, l] of read[scope]) { const text = l.join(), was = had.get(id), x = was?.text === text ? was : {text, value: JSON.parse(`{${text}}`)}; now.set(id, x); out[scope].set(id, x.value); }
  }
  return out;
}
/* 장부에 있는 것 전부 */
function load(db, shelf = createShelf()) {
  if (!db) return {raws: NONE, others: NONE, files: [], doubt: new Map(), gone: [], pays: [], manual: [], things: new Map(), choices: new Map(), rules: new Map(), prefs: {...prefsOf(null), owner: ownerOf([])}};
  const list = (sql, ...v) => ask(db, sql).all(...v).map(r => JSON.parse(r.body)), picks = picksOf(db, shelf);
  const files = list('SELECT body FROM files WHERE off=0 ORDER BY at DESC,rowid DESC'), prefs = {...prefsOf(db), owner: ownerOf(files.filter(f => !f.auto).reverse().map(f => f.who || {}))};
  const {raws, open, others} = stackOf(db, shelf);
  // 장부에 붙은 갈래(solio-tax-part.cjs)가 적은 것. 「갈래:종류」마다 적은 차례로 준다
  const things = new Map(); for (const {kind, body} of ask(db, "SELECT kind,body FROM things WHERE kind LIKE '%:%' ORDER BY rowid").all()) { if (!things.has(kind)) things.set(kind, []); things.get(kind).push(JSON.parse(body)); }
  return {raws, others: others(), files, doubt: open, gone: list('SELECT body FROM files WHERE off>0'), pays: list("SELECT body FROM things WHERE kind='pay'"), manual: list("SELECT body FROM things WHERE kind='my'"), things, choices: picks.entry, rules: picks.rule, prefs};
}
/* 한 줄이 두 파일에 있을 때 무엇을 세는가. 나중에 넣은 파일이 정정이고, 거기 적히지 않은 칸(공제 여부, 수수료)은 앞에서 읽은 것을 지킨다.
   카드사는 또렷하게 적힌 쪽을 남긴다. 세액을 말하는 칸(SAYS)만은 한 파일에 적힌 것을 통째로 쓴다. 칸마다 섞으면 어느 파일에도 없던 세금이 선다. 0원도 적힌 것이다.
   줄의 열쇠에 금액이 들어 있어, 열쇠가 같은데 금액이 다른 것은 승인번호로 찾는 계산서뿐이다. 계산서는 읽은 금액을 여쭙지 않으니 확인 전인 두 줄은 금액이 늘 같다 */
const SAYS = ['vat', 'supply', 'free', 'zero', 'mix', 'taxed'], wrote = v => v !== undefined && v !== null && v !== '';
function newer(was, r) {
  // 확인하신 파일에 적힌 것이 아직 확인하지 않으신 파일보다 먼저다. 확인 전 파일의 칸은 하나도 섞지 않는다
  if (!was.doubt !== !r.doubt) return was.doubt ? r : was;
  // 같은 통장을 다른 꼴로 받은 줄(passbooks)은 앞의 파일에 적힌 이름과 내용을 지키고 빈 칸만 채운다. 적요를 달리 적은 파일을 하나 더 넣으셨다고 이미 정하신 거래의 이름이 바뀌면 안 된다
  if (baseOf(was) !== baseOf(r)) { const more = Object.entries(r).filter(([k, v]) => k !== 'base' && wrote(v) && !wrote(was[k])), acct = !numbered(was.acct) && numbered(r.acct); return more.length || acct ? {...was, ...Object.fromEntries(more), ...(acct ? {acct: r.acct} : {})} : was; }
  const out = {...was}, same = was.g === r.g, says = SAYS.some(k => wrote(r[k])), taxed = x => !x.free && !x.zero;
  if (says || !same) for (const k of SAYS) delete out[k];
  if (!same) for (const k of ['fee', 'count']) delete out[k];
  for (const [k, v] of Object.entries(r)) if (k !== 'src' && wrote(v) && !(k === 'card' && vague(was) < vague(r))) out[k] = v;
  // 금액과 세액이 같으면 공급가액과, 과세와 면세를 나눠 적은 것은 앞의 파일에서 이어받는다
  if (same && was.vat === r.vat && taxed(was) && taxed(r)) for (const k of ['supply', 'mix', 'taxed']) if (!wrote(out[k]) && wrote(was[k])) out[k] = was[k];
  return Object.keys({...was, ...out}).every(k => k === 'file' || k === 'line' || JSON.stringify(was[k]) === JSON.stringify(out[k])) ? was : out;
}
/* 줄 수의 한도는 장부에 살아 있는 파일만 센다. 빼 두고 아직 지우지 않은 파일은 자리를 차지하지 않는다 */
const crowded = ({lines, kinds}) => lines > MAX_RAWS * 3 || kinds > MAX_RAWS;
/* 세는 값이 같은가. 없던 시각이나 카드 이름, 건수만 채워진 것은 값이 바뀐 것이 아니다 */
const COUNTED = ['date', 'name', 'dir', 'g', 'vat', 'fee', 'free', 'zero', 'mix', 'taxed', 'deduct', 'type'], alikeRow = (a, b) => COUNTED.every(k => (a[k] ?? null) === (b[k] ?? null)) && !(a.count && b.count && a.count !== b.count);
/* 숫자로만 된 계좌번호를 아는가. 번호가 가려졌거나 없는 파일의 줄에는 가린 꼴이나 표의 꼴이 적혀 있다 */
const numbered = acct => /^\d+$/.test(acct || '');
/* 가린 자리를 빼고 견주어 서로 다른 번호인가 */
const MASKED = /^[\d*＊xX●○•#]+$/, otherAcct = (a, b) => a.length === b.length && MASKED.test(a) && MASKED.test(b) && [...a].some((c, i) => /\d/.test(c) && /\d/.test(b[i]) && c !== b[i]);
/* 같은 통장을 다른 꼴로 다시 받은 파일의 줄이 앞에 적힌 어느 줄인가. 은행 누리집과 휴대폰 앱의 파일은 계좌번호를 가리거나 적요를 달리 적어, 그대로 두면 같은 입금이 두 번 선다.
   날짜와 금액, 남은 돈이 같으면 같은 줄이다. 남은 돈이 없는 파일은 시각까지 같거나 이름이 닿아야 한다. 줄 하나는 한 번만 쓴다.
   계좌번호를 둘 다 알면 번호가 같은 것끼리만 견주고, 모르면 두 파일에 함께 있는 날들의 줄이 반 넘게 같을 때만 같은 통장으로 본다. 다른 계좌에도 같은 날 같은 금액이 우연히 있을 수 있다. 앞의 자료가 시작하고 끝난 날은 하루치가 다 들어 있지 않을 수 있어, 그날 맞지 않은 줄은 세지 않는다.
   rows: 새로 읽은 통장 줄, had: 앞에 적힌 통장 줄 → Map(새 줄 → 앞의 줄) */
function passbooks(rows, had) {
  const out = new Map(), books = [...index(had, r => r.acct || '')], day = r => [r.date, r.dir, r.g].join('|'), known = r => Number.isFinite(r.left), clock = r => (r.time || '').slice(0, 5);
  for (const [acct, list] of index(rows, r => r.acct || '')) {
    const tries = books.filter(([x]) => (numbered(x) && numbered(acct) ? x === acct : !otherAcct(x, acct))).map(([x, l]) => {
      const pool = index(l, day), days = new Set(l.map(r => r.date)), ends = [...days].sort(), used = new Set(), hits = new Map(); let miss = 0;
      for (const r of list) {
        const fit = (pool.get(day(r)) || []).filter(b => !used.has(b.id) && !(clock(b) && clock(r) && clock(b) !== clock(r)) && (known(b) && known(r) ? b.left === r.left : clock(b) && clock(r) ? true : near(saidOn(b), saidOn(r)))), b = fit.find(b => b.id === r.id) || fit[0];
        if (b) { used.add(b.id); hits.set(r, b); } else if (days.has(r.date) && r.date !== ends[0] && r.date !== ends.at(-1)) miss++;
      }
      return {hits, sure: numbered(x) && x === acct || hits.size > miss};
    }).filter(x => x.sure).sort((a, b) => b.hits.size - a.hits.size);
    for (const {hits} of tries) for (const [r, b] of hits) if (!out.has(r)) out.set(r, b);
  }
  return out;
}
/* 새로 읽은 줄의 열쇠를 이미 적힌 줄에 맞춘다. 번호와 날짜와 금액이 같아도 카드사가 다르면 다른 거래라 다른 열쇠를 주고, 같은 거래에는 앞에 적힌 열쇠를 준다. 그래서 파일을 넣은 차례나 시트에 적힌 차례와 상관없다.
   한 번 적은 열쇠는 다른 파일이 들고 나도 바뀌지 않아, 정하신 답이 늘 그 거래에 남는다. 그래서 빼 두신 파일의 줄과, 이 파일을 앞에서 읽은 줄까지 함께 본다 → 바뀐 줄이 있는가 */
function settleIds(db, shelf, rows) {
  const want = new Set(rows.map(baseOf)), met = new Map(), banks = rows.filter(r => r.kind === 'bank'), had = new Map(); let changed = false;
  const seat = (id, r) => { const b = baseOf(r), at = met.get(b) || met.set(b, new Map()).get(b); if (at.has(id)) at.get(id).push(r); else at.set(id, [r]); };
  for (const f of ask(db, 'SELECT id,ver FROM files ORDER BY at,rowid').all()) for (const r of rowsAt(db, shelf, f)) { if (want.has(baseOf(r))) seat(r.id, r); if (banks.length && r.kind === 'bank' && !had.has(r.id)) had.set(r.id, r); }
  const twins = had.size ? passbooks(banks, [...had.values()]) : had, taken = new Set(banks.flatMap(r => [...met.get(baseOf(r))?.keys() || []]));
  if (met.size || twins.size) for (const r of rows) {
    const base = baseOf(r), at = met.get(base), fit = [...at || []].filter(([, l]) => l.every(x => !differs(x, r))), hit = fit.find(([, l]) => l.some(x => issuerIn(x) === issuerIn(r))) || fit.find(([id]) => id === r.id) || fit[0], twin = at ? '' : twins.get(r)?.id, id = hit ? hit[0] : at?.has(r.id) ? farId(r) : twin && !taken.has(twin) ? twin : r.id;
    if (id !== r.id) { changed = true; r.id = id; if (id === base) delete r.base; else r.base = base; }
    seat(id, r); taken.add(id);
  }
  return changed;
}
/* 파일 하나를 장부에 적는다. 같은 파일을 다시 읽으면 앞의 줄을 새로 읽은 것으로 바꾼다. rows: 읽은 줄, pages: 그 줄을 천 줄씩 묶은 글.
   → added: 어느 파일에도 없던 줄 수, moved: 앞에서 읽은 줄 가운데 세는 값이 달라진 줄 수(정정해서 다시 받은 것도, 손수 다시 넣어 손수 넣으신 값이 앞서게 된 것도 센다) */
function putFile(db, shelf, f, rows, pages) {
  if (settleIds(db, shelf, rows)) pages = Array.from({length: Math.ceil(rows.length / 1000)}, (_, i) => JSON.stringify(rows.slice(i * 1000, (i + 1) * 1000)));
  const before = new Map(stackOf(db, shelf).raws.map(r => [r.id, r])), met = new Set(), ver = randomUUID();
  let added = 0, moved = 0;
  for (const r of rows) if (before.has(r.id)) met.add(r.id); else if (r.g) added++;
  ask(db, 'DELETE FROM raws WHERE file=?').run(f.id);
  const put = ask(db, 'INSERT INTO raws(file,n,body) VALUES(?,?,?)'); pages.forEach((page, n) => put.run(f.id, n, page));
  ask(db, 'INSERT INTO files(id,body,at,auto,off,ver) VALUES(?,?,?,?,0,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,at=excluded.at,auto=excluded.auto,off=0,ver=excluded.ver').run(f.id, JSON.stringify(f), f.at, f.auto ? 1 : 0, ver);
  bump(db, 'file|' + f.id);
  shelf.rows.set(ver, rows);
  const now = stackOf(db, shelf);
  if (crowded(now)) throw fail('LIMIT', '장부에 담을 수 있는 양을 넘었습니다.');
  if (met.size) for (const r of now.raws) if (met.has(r.id) && !before.get(r.id).doubt && !r.doubt && !alikeRow(before.get(r.id), r)) moved++;
  return {added, moved};
}
/* 이미 있는 파일이 언제까지의 자료인지만 새로 적는다. 줄도 넣은 차례도 그대로다 */
const renew = (db, id, saved) => { const was = ask(db, 'SELECT body FROM files WHERE id=?').get(id); if (was) ask(db, 'UPDATE files SET body=? WHERE id=?').run(JSON.stringify({...JSON.parse(was.body), saved}), id); };
/* 고친 자리마다 판 번호를 올린다. 값이 돌고 돌아 처음과 같아져도 그 사이에 바뀐 것을 안다 */
const bump = (db, k) => ask(db, 'INSERT INTO revs(k,n) VALUES(?,1) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n').get(k).n;
const revOf = (db, k) => ask(db, 'SELECT n FROM revs WHERE k=?').get(k)?.n || 0;
const picked = (db, scope, id, field) => { const v = ask(db, 'SELECT value FROM picks WHERE scope=? AND id=? AND field=?').get(scope, id, field)?.value; return v === undefined ? undefined : JSON.parse(v); };
/* 정한 것 하나. 앞의 값을 돌려줘 되돌릴 수 있게 한다. value가 undefined면 지운다 */
function pick(db, scope, id, field, value) {
  const was = picked(db, scope, id, field), key = ['pick', scope, id, field].join('|');
  if (value === undefined) ask(db, 'DELETE FROM picks WHERE scope=? AND id=? AND field=?').run(scope, id, field);
  else ask(db, 'INSERT INTO picks(scope,id,field,value) VALUES(?,?,?,?) ON CONFLICT(scope,id,field) DO UPDATE SET value=excluded.value').run(scope, id, field, JSON.stringify(value));
  return {t: 'pick', scope, id, field, value: was, key, rev: bump(db, key)};
}
function thing(db, kind, id, body) {
  const was = ask(db, 'SELECT body FROM things WHERE kind=? AND id=?').get(kind, id)?.body, key = ['thing', kind, id].join('|');
  if (body === undefined) ask(db, 'DELETE FROM things WHERE kind=? AND id=?').run(kind, id);
  else ask(db, 'INSERT INTO things(kind,id,body) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body').run(kind, id, JSON.stringify(body));
  return {t: 'thing', kind, id, body: was === undefined ? undefined : JSON.parse(was), key, rev: bump(db, key)};
}
/* 설정 묶음(key) 가운데 한 칸(sub)만 바꾼다. 되돌릴 때도 그 칸만 돌아간다 */
function setSub(db, key, sub, value) {
  const p = prefsOf(db), was = (p[key] ||= {})[sub], at = ['sub', key, sub].join('|');
  if (value === undefined) delete p[key][sub]; else p[key][sub] = value;
  savePrefs(db, p);
  return {t: 'sub', part: key, sub, value: was, key: at, rev: bump(db, at)};
}
/* 되돌리기: 앞의 값들을 거꾸로 적는다. 그 뒤에 또 바뀐 것이 하나라도 있으면 아무것도 되돌리지 않는다 */
function undo(db, shelf, steps) {
  const last = new Map(steps.map(s => [s.key, s.rev]));
  for (const [key, rev] of last) if (revOf(db, key) !== rev) throw fail('INVALID', '그 뒤에 바꾸신 것이 있어 되돌리지 않았습니다.');
  for (const s of [...steps].reverse()) { if (s.t === 'pick') pick(db, s.scope, s.id, s.field, s.value); else if (s.t === 'file') hideFile(db, shelf, s.id, s.off, s.newest); else if (s.t === 'thing') thing(db, s.kind, s.id, s.body); else setSub(db, s.part, s.sub, s.value); }
}
/* 규칙을 모두 지운다. 판 번호도 올라 앞의 되돌리기가 지운 규칙을 살리지 못한다 */
const clearRules = db => { for (const {id, field} of ask(db, "SELECT id,field FROM picks WHERE scope='rule'").all()) pick(db, 'rule', id, field, undefined); };
/* 파일 하나를 장부에서 빼거나 도로 넣는다. 줄은 지우지 않아 되돌릴 수 있다 */
function hideFile(db, shelf, id, off, newest = Infinity) {
  const was = ask(db, 'SELECT off,body FROM files WHERE id=?').get(id);
  if (!was) throw fail('INVALID', '이미 지운 파일이라 되돌리지 못합니다.');
  // 빼신 사이에 다른 사업자의 파일을 넣으셨으면 도로 넣지 않는다. 두 가게가 한 장부에 섞인다
  // 번호가 적히지 않은 파일은 뺀 뒤에 넣으신 파일(newest보다 새것)의 상호와 대표자까지 견준다
  const mine = off ? null : JSON.parse(was.body).who || {}, others = ask(db, 'SELECT body FROM files WHERE off=0 AND id<>?').all(id).map(f => JSON.parse(f.body));
  if (mine && others.some(({who: x = {}, at = 0}) => (mine.no && x.no ? x.no !== mine.no : at > newest && !alike(mine, x)))) throw fail('INVALID', '그 사이에 다른 사업자의 파일을 넣으셔서 되돌리지 않았습니다.');
  ask(db, 'UPDATE files SET off=? WHERE id=?').run(off, id);
  if (!off && crowded(stackOf(db, shelf))) throw fail('INVALID', '그 사이에 넣으신 파일이 많아 장부에 다 담을 수 없어서 되돌리지 않았습니다.');
  return {t: 'file', id, off: was.off, newest: Math.max(0, ...others.map(x => x.at || 0)), key: 'file|' + id, rev: bump(db, 'file|' + id)};
}
/* 뺀 파일을 이제 되돌릴 수 없는 것으로 적는다. 원본을 지우기 앞에 적어야, 지우다 멈추어도 원본이 없는 파일이 되살아나지 않는다 */
function sealFiles(db, ids) { const seal = ask(db, 'UPDATE files SET off=2 WHERE id=? AND off>0'); for (const id of ids) { seal.run(id); bump(db, 'file|' + id); } }
/* 뺀 파일을 아주 지운다. 판 번호도 올라 앞의 되돌리기가 되살리지 못한다 */
function dropFiles(db, ids) {
  const raws = ask(db, 'DELETE FROM raws WHERE file=?'), files = ask(db, 'DELETE FROM files WHERE id=? AND off>0');
  // 그 사이에 다시 넣으신 파일은 지우지 않는다
  for (const id of ids) if (files.run(id).changes) { raws.run(id); bump(db, 'file|' + id); }
}

module.exports = {withBook, createShelf, load, newer, sureFile, prefsOf, savePrefs, putFile, renew, hideFile, sealFiles, dropFiles, clearRules, pick, picked, thing, setSub, undo, fail};
