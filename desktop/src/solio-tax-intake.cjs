'use strict';
// 솔리오 장부에 파일을 넣는 자리(2026-12-22): 손수 넣으신 파일 읽기, 못 알아본 표의 칸 여쭙기, 내려받기 폴더 지켜보기.
// 큰 파일을 푸는 일은 따로 도는 일꾼(solio-tax-reader.cjs)이 한다. 그 사이에도 사장님은 장부를 쓰실 수 있어, 읽고 돌아오면 지금 장부로 모두 다시 본 뒤에 적는다.
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const guard = require('./write-guard.cjs');
const {fs} = guard;
const {safeRoot} = require('./revenue-ledger.cjs');
const {MAX_BYTES} = require('./solio-tax-sheet.cjs');
const {createReader} = require('./solio-tax-reader.cjs');
const {coTold} = require('./solio-tax-words.cjs');
const B = require('./solio-tax-book.cjs');

const sumOf = (list, f) => list.reduce((n, x) => n + f(x), 0), hashOf = v => createHash('sha256').update(v).digest('hex');
/* 손으로 넣으실 때는 은행이 웹 문서로 준 표도 읽는다. 폴더를 지켜볼 때는 엑셀과 CSV만 본다 */
const EXT = /\.(xls|xlsx|csv|html?)$/i, WATCH_EXT = /\.(xls|xlsx|csv)$/i;
/* 내려받기 폴더에서 열어 볼 파일 이름. 이 낱말이 없는 파일은 열지 않는다. 「은행」은 문제은행 같은 말에도 들어 있어 은행 이름이 앞에 있거나 거래라는 말이 함께 있을 때만 본다 */
const WATCH_NAME = /세금계산서|계산서.*(?:목록|내역|매출|매입)|(?:매출|매입).*계산서|현금영수증|신용카드|사업용\s*카드|카드\s*매출|(?:매출|매입|거래|입출금|이용|승인)\s*내역|입출금|(?:은행|뱅크|통장|계좌).*(?:내역|조회|거래|입금|출금)|(?:국민|신한|우리|하나|기업|농협|산업|수협|부산|경남|대구|아이엠|광주|전북|제주|케이|카카오|토스|씨티|제일|새마을|신협|우체국)\s*(?:은행|뱅크|통장)/;
const MAX_FILES = 30, MAX_HELD = 100 * 1024 * 1024;
/* 저절로 읽다가 넣지 못한 것 가운데 사장님이 하실 일이 있는 것: 누구 것인지 모르는 파일, 너무 큰 파일, 암호가 걸린 파일, 들어온 돈인지 나간 돈인지 모르는 통장, 칸을 알려 주셔야 하는 표, 세 번을 보아도 못 연 파일 */
const NEWS = ['WHO', 'OTHER', 'LIMIT', 'LOCKED', 'SIDE', 'COLS', 'UNREAD'], KNOWN = ['LOCKED', 'LIMIT', 'FORMAT', 'TYPE', 'MISSING', 'DATA_DELETING', 'AUTH_CHANGED'];
/* 안 보신 결과는 백 개까지 쥔다. 넘치면 잘 읽은 것부터 앞의 것을 덜어, 못 넣은 파일의 소식이 묻히지 않게 한다 */
const lately = list => { let over = list.length - 100; return over <= 0 ? list : list.filter(x => !(x.ok && !x.skipped && over-- > 0)).slice(-100); };

/* 같은 파일인가: 내용의 지문(ink)이 같고, 이름에 적힌 카드사가 서로 어긋나지 않는 것이다. 카드사 누리집에서 받은 파일은 카드사가 이름에만 있어, 내용이 같아도 다른 카드사의 것일 수 있다. 이름에 카드사가 없으면 내용이 같은 파일과 같은 것으로 본다.
   파일의 열쇠(id)는 처음 넣을 때 한 번 정하고, 그 뒤로는 지문과 이름으로만 찾는다. 이름에는 앞에서 안 카드사를 늘 지킨다 */
const inkOf = (...parts) => { const h = createHash('sha256'); for (const x of parts) h.update(x); return h.digest('hex').slice(0, 32); };
const meets = (x, ink, co) => x.ink === ink && (!co || !x.co || x.co === co);
/* piles: 차례로 찾아볼 파일들. 장부에 있는 것, 여쭙고 있는 것, 빼 두신 것 */
function fileIn(ink, name, piles) {
  const co = coTold(name);
  for (const pile of piles) { const fits = [...pile].filter(f => meets({ink: f.ink, co: coTold(f.name)}, ink, co)), was = fits.find(f => coTold(f.name) === co) || fits[0]; if (was) return {id: was.id, name: co || !coTold(was.name) ? name : was.name}; }
  return {id: co ? inkOf(ink, '|' + co) : ink, name};
}
/* 저절로 읽은 파일이 우리 가게 것인가. 적힌 사업자번호나 이름이 이미 아는 것과 맞아야 하고, 아무것도 적혀 있지 않으면 같은 계좌나 같은 모양의 표를 손수 넣으신 적이 있어야 한다.
   이름은 글자가 모두 맞아야 한다. 「한빛」이 「한빛상사」의 파일을 받지 않는다. 통장의 「홍가상(만든사진관)」처럼 아는 이름 둘을 이어 적은 것은 맞는 것이다.
   누구의 가게인지 정하는 것은 손수 넣으신 파일뿐이다. 계좌번호가 적힌 통장은 예금주가 맞아도 그 계좌를 손수 넣으신 적이 있어야 한다. 사장님 개인 통장일 수 있다 */
const plain = v => String(v || '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)|[\s()]/g, '').toLowerCase();
function ours({owner: x, kinds, marks}, me, files) {
  // 통장은 번호나 예금주가 맞아도 그 계좌를 손수 넣으신 적이 있어야 한다. 계좌번호가 적히지 않은 통장은 저절로 넣지 않는다
  const seen = new Set(files.filter(f => !f.auto).flatMap(f => f.marks || [])), known = marks.every(m => !m.startsWith('bank:') || m !== 'bank:' && seen.has(m));
  if (x.no) return x.no === me.no && known;
  if (!me.no && (kinds.includes('io') || kinds.includes('ii'))) return false;
  const mine = [me.name, me.boss].map(plain).filter(Boolean), fits = v => mine.includes(v) || mine.length === 2 && (v === mine[0] + mine[1] || v === mine[1] + mine[0]);
  // 상호와 대표자가 칸마다 따로 적혀 있으면 저마다 제 칸과 견준다. 상호가 대표자의 이름과 같다고 다른 분의 파일을 받지 않는다
  const name = plain(x.name), boss = plain(x.boss), own = (v, mine1, both) => (both && mine1 ? v === mine1 : fits(v)), bossIs = v => own(v, plain(me.boss), name), nameIs = v => own(v, plain(me.name), boss);
  // 적힌 것은 모두 맞아야 한다. 대표자가 같아도 상호가 다르면 그분의 다른 가게일 수 있고, 상호가 같아도 대표자가 다르면 이름만 같은 다른 가게다. 아직 모르는 칸이 적힌 파일은 손수 넣으실 때 배운다
  if (name || boss) return (!name || nameIs(name)) && (!boss || bossIs(boss)) && known;
  return marks.length > 0 && marks.every(m => m !== 'bank:' && seen.has(m));
}

/* desk: 본체가 주는 것. {userData, clock, downloads, reading, same, stateOf, dataOf: 적힌 것, ready: 토막 내어 미리 세기, write, changed, bad, isClosed} */
function createIntake(desk) {
  const {userData, clock, downloads, same, stateOf, dataOf, changed} = desk, reader = createReader(desk.reading), write = (a, work) => desk.write(a, work, {reading: !!stateOf(a).reading}), setPref = (a, fn) => write(a, db => { const p = B.prefsOf(db); fn(p); B.savePrefs(db, p); });
  // turn: 지켜보기를 켜고 끌 때마다 오른다. 앞의 지켜보기가 읽던 중이면 그 자리에서 멈춘다. since: 새로 들어오신 때. 장부에 적을 때까지 쥔다
  let turn = 0; const since = new Map();

  /* ── 받은 파일 ── */
  function readBytes(file) {
    const st = fs.lstatSync(file, {throwIfNoEntry: false});
    if (!st || !st.isFile() || st.isSymbolicLink()) throw B.fail('MISSING');
    if (st.size > MAX_BYTES) throw B.fail('LIMIT');
    return fs.readFileSync(file);
  }
  /* 언제까지의 자료인가(saved). 파일이 만들어진 때이고, 넣으신 때보다 늦지 않다. 일찍 받아 두셨다가 나중에 넣으신 자료에는 그 사이의 거래가 없다. 담긴 거래보다 앞선 때는 믿지 않는다 */
  const savedOf = file => Math.floor(fs.lstatSync(file, {throwIfNoEntry: false})?.mtimeMs || 0), dayOf = at => new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const upTo = (saved, to) => { const at = Math.min(saved, clock().getTime()); return saved && dayOf(at) >= to ? at : 0; };
  const originalOf = (a, f) => path.join(a.root, '원본', f.id + f.ext);
  /* 보관한 원본. 없어졌거나 내용이 달라졌으면 null */
  function original(a, f, room = Infinity) {
    const file = originalOf(a, f), st = fs.lstatSync(file, {throwIfNoEntry: false});
    if (!st?.isFile() || st.size > room) return null;
    const bytes = fs.readFileSync(file);
    return inkOf(bytes) === f.ink ? bytes : null;
  }
  /* 받은 파일을 그대로 보관한다. 쓰다 만 것이 남지 않게 다 쓴 뒤에 이름을 붙이고, 없어졌거나 내용이 달라진 것은 다시 채운다 */
  function keepOriginal(a, f, bytes) {
    const to = originalOf(a, f), dir = path.dirname(to);
    try {
      safeRoot(dir, userData); fs.mkdirSync(dir, {recursive: true, mode: 0o700});
      if (original(a, f, bytes.length)) return true;
      const making = path.join(dir, '.만드는중_' + randomUUID());
      try { fs.writeFileSync(making, bytes, {flag: 'wx', mode: 0o600}); fs.renameSync(making, to); } catch (e) { try { fs.rmSync(making, {force: true}); } catch { /* 다음에 지운다 */ } throw e; }
      return true;
    } catch { return false; }
  }
  /* 칸을 여쭐 표를 더 쥘 수 있는가 */
  const roomFor = (s, id, size) => s.unknown.has(id) || (s.unknown.size < MAX_FILES && sumOf([...s.unknown.values()], u => u.bytes.length) + size <= MAX_HELD);
  const howTo = (f, {owner, maps}, pick = null) => ({name: f.name.replace(EXT, ''), my: owner.no, shop: owner.name, maps, pick, file: f.id});
  /* 보관한 원본을 지금 아는 것으로 다시 읽는다. 다시 읽지 못하면 무엇이 들었는지 모른다(null) */
  const reread = (f, bytes, prefs) => reader.read(bytes, howTo(f, prefs)).catch(e => { if (e?.code === 'DATA_DELETING') throw e; return null; });

  /* 파일 하나를 읽어 장부에 적는다. auto: 폴더를 지켜보다 읽은 것. 저절로 읽은 것은 알아보지 못한 표를 쥐지 않고, 그런 시트가 섞인 파일은 원본도 보관하지 않는다. 손수 넣으신 파일은 남은 시트를 여쭙고, 원본을 그대로 보관한다.
     live: 계속해도 되는가. 읽는 사이에 로그인이 바뀌거나 지켜보기를 끄셨으면 아무것도 남기지 않고 null을 준다. from: 이 파일을 넣으신 때의 차례. 그 뒤에 그 파일을 빼셨으면 되살리지 않는다 */
  async function takeFile(a, {name: called, bytes, pick = null, auto = false, live = () => true, from = stateOf(a).turn, saved = 0}) {
    let data = dataOf(a); const s = stateOf(a), ink = inkOf(bytes), {id, name} = fileIn(ink, called, [data.files, s.unknown.values(), data.gone]), co = coTold(name), ext = path.extname(called).toLowerCase(), going = () => same(a) && live();
    /* 읽을 것도 없이 정해지는 것. 읽기 앞에 한 번, 읽고 돌아와 지금 장부로 또 한 번 본다 */
    const settled = ({files, prefs}) => {
      if ((s.pulled.get(id) || 0) > from) return {name, ok: false, code: 'DROPPED', kind: ''};
      const was = files.find(f => f.id === id);
      // 앞에서 못 알아본 시트가 남은 파일은 손으로 다시 넣으실 때 마저 여쭙는다. 저절로 읽었던 파일을 손수 넣으시면 손수 넣으신 파일이 된다
      // 이름에 카드사가 없던 파일을 카드사가 적힌 이름으로 다시 넣으시면 그 카드사의 파일이 된다. 그래야 넣은 차례와 상관없이 다른 카드사의 같은 내용과 갈린다
      if (was && !pick && !(co && !coTold(was.name)) && (auto || !(was.part || was.auto))) return again(was);
      // 손수 빼신 파일은 내려받기 폴더에 남아 있어도 저절로 다시 넣지 않는다
      return auto && !was && prefs.dropped.some(x => meets(x, ink, co)) ? {name, ok: false, code: 'DROPPED', kind: ''} : null;
    };
    // 새로 받아 넣으셨는데 내용이 앞의 것과 같으면, 그 사이에 늘어난 것이 없는 자료다. 언제까지의 자료인지만 새로 적는다. 넣은 차례(at)는 그대로라 뒤에 받은 정정을 옛 파일이 덮지 않는다
    const again = was => { const now = upTo(saved, was.to); if (now > (was.saved || was.at)) write(a, db => B.renew(db, id, now)); return {name, kind: was.kind, n: was.n, ok: true, code: 'SAME', added: 0, kept: auto && was.auto && was.part ? null : keepOriginal(a, was, bytes)}; };
    let got;
    for (let n = 0; ; n++) {
      const early = settled(data); if (early) return early;
      const {owner, maps} = data.prefs, was = JSON.stringify([owner, maps]);
      got = await reader.read(bytes, howTo({name, id}, data.prefs, pick));
      if (!going()) return null;
      data = dataOf(a);
      // 읽는 사이에 가게 이름이나 칸의 뜻을 새로 알았으면 그것으로 다시 읽는다. 매출과 매입 계산서는 우리 번호로 가른다
      if (JSON.stringify([data.prefs.owner, data.prefs.maps]) === was) break;
      if (n > 3) throw B.fail('UNREAD');
    }
    const early = settled(data); if (early) return early;
    const {files, gone, prefs} = data, was = files.find(f => f.id === id), kept = (was || gone.find(f => f.id === id))?.ext || ext;
    // 앞에서 여쭌 표를 밀어내지 않는다. 더 쥘 수 없으면 앞의 것부터 정하고 다시 넣으시라고 말한다
    const hold = x => {
      if (!roomFor(s, id, bytes.length)) return false;
      s.unknown.set(id, {id, ink, name, bytes, head: x.head, sample: x.sample, sig: x.sig, tab: x.tab, saved, ...(x.one ? {one: x.one} : {}), ...(x.either ? {either: true, at: x.at} : {})}); return true;
    };
    if (auto && got.ok && !ours(got, prefs.owner, files)) return {name, ok: false, code: 'WHO', kind: got.kind};
    // 손수 넣으신 파일을 빼서 우리 번호를 잊었어도, 남아 있는 파일과 번호가 다른 자료는 한 장부에 섞지 않는다
    if (got.ok && got.owner.no && files.some(f => f.who?.no && f.who.no !== got.owner.no)) return {name, ok: false, code: 'OTHER', kind: got.kind, who: got.owner.name || ''};
    // 고르신 칸으로 읽지 못했으면 여쭙던 것을 그대로 둔다. 새로 여쭙는 것으로 바꾸면 금액이 다르다고 하신 표시가 사라진다
    if (!got.ok) return got.code === 'UNKNOWN' && !pick && (auto || !hold(got)) ? {name, ok: false, code: auto ? 'COLS' : 'LATER', kind: ''} : {name, ok: false, code: got.code, kind: got.kind || '', who: got.owner?.name || ''};
    const {added, moved} = write(a, db => {
      const n = B.putFile(db, s.shelf, {id, ink, name, kind: got.kind, kinds: got.kinds, part: got.part, n: got.rows.length, from: got.from, to: got.to, skipped: got.skipped, who: got.owner, marks: got.marks, months: got.months, ...(got.doubts.length ? {doubts: got.doubts} : {}), auto: was ? was.auto && auto : auto, ext: kept, at: clock().getTime(), ...(upTo(saved, got.to) ? {saved: upTo(saved, got.to)} : {})}, got.rows, got.pages);
      if (pick) { const p = B.prefsOf(db); p.maps = Object.fromEntries([...Object.entries(p.maps).slice(-30), [pick.sig + (got.one ? '|' + got.one : got.as ? '|@' + got.as : ''), {kind: pick.kind, at: pick.at, ...(got.one ? {one: got.one} : {})}]]); B.savePrefs(db, p); }
      return n;
    });
    s.unknown.delete(id);
    // 칸을 여쭐 표가 너무 밀려 있으면 알아본 시트만 적고, 남은 시트는 다시 넣으셔야 한다고 알린다(late). 저절로 읽은 파일의 남은 시트도 마찬가지다
    const late = !!got.ask && (auto || !hold(got.ask));
    // 다시 넣으신 파일에서 달라진 것이 없을 때만 앞에서 읽은 파일이라고 말한다
    if (!got.ask && was && !was.part && !pick && !added && !moved && (got.skipped || 0) === (was.skipped || 0)) return again(was);
    return {name, kind: got.kind, parts: got.parts, n: got.rows.length, added, months: got.months, skipped: got.skipped, ok: true, more: !!got.ask, ...(moved ? {moved} : {}), ...(late ? {late: true} : {}), kept: auto && got.part ? null : keepOriginal(a, {id, ink, ext: kept}, bytes)};
  }
  /* 파일을 하나씩 읽는다. 계정마다 한 번에 한 묶음만 읽는다 */
  async function readFiles(a, paths, {auto = false, live = () => true, each = () => {}} = {}) {
    const s = stateOf(a), list = [...new Set(paths)].filter(f => typeof f === 'string' && path.isAbsolute(f));
    if (!list.length) throw desk.bad('엑셀이나 CSV 파일을 넣어 주세요.');
    if (list.length > MAX_FILES) throw desk.bad(`한 번에 ${MAX_FILES}개까지 읽습니다. ${list.length}개를 넣으셔서 아직 하나도 읽지 않았습니다. 나눠서 넣어 주세요.`);
    const out = [], from = s.turn;
    let stopped = false;
    await alone(a, async () => {
      // 읽는 사이에는 앞의 장부를 보인다. 파일을 하나 적을 때마다 바뀌는 중간의 장부를 보이지 않는다
      await desk.ready(a); if (same(a)) desk.hold(a);
      s.reading = {step: 0, of: list.length, done: []};
      try {
        for (const f of list) {
          changed(a); await new Promise(r => setImmediate(r));
          const full = path.basename(f).normalize('NFC'), ext = path.extname(full), name = full.slice(0, 260);
          let r = null;
          if (same(a) && live()) try { if (!EXT.test(full)) throw B.fail('TYPE'); r = await takeFile(a, {name, bytes: readBytes(f), saved: savedOf(f), auto, live, from}); }
          catch (e) { r = {name, ok: false, code: KNOWN.includes(e?.code) ? e.code : 'UNREAD'}; }
          if (!r || !same(a) || !live()) { stopped = true; return; }
          each(f, r);
          // 저절로 읽은 것은 하나 적을 때마다 결과도 바로 적는다. 다음 파일을 읽다가 멈추어도 무엇을 적었는지 알려 드린다
          if (r.ok || !auto || r.code !== 'UNREAD' && NEWS.includes(r.code)) { out.push(r); if (auto) told(a, [r], true); }
          s.reading = {step: s.reading.step + 1, of: list.length, done: out.flatMap(x => (x.parts || [{kind: x.kind || '', n: x.n || 0}]).map(y => ({...y, ok: x.ok})))};
        }
        await desk.ready(a);
        if (!same(a)) stopped = true;
      } finally { s.reading = null; if (stopped) changed(a); }
    });
    if (out.length && !auto && same(a)) told(a, out, false);
    if (!stopped) changed(a);
    return out;
  }
  async function alone(a, work) {
    const s = stateOf(a);
    if (s.busy) throw desk.bad('앞의 파일을 읽고 있습니다. 끝나면 다시 넣어 주세요.');
    s.busy = true;
    try { return await work(); } finally { s.busy = false; }
  }
  /* 손수 넣으신 것의 결과는 화면이 바로 보여 드린다. 저절로 읽은 것은 앱을 껐다 켜도 보셨다고 하실 때까지 적어 두고, 그 사이에 또 읽었으면 이어 붙인다 */
  function told(a, files, auto) {
    const fine = files.some(x => x.ok), fresh = auto ? files.filter(x => (x.ok ? x.code !== 'SAME' : NEWS.includes(x.code))) : [], at = clock().getTime();
    if (!fine && !fresh.length) return;
    setPref(a, p => { if (fine) delete p.skip.files; if (fresh.length) p.last = {at: Math.max(at, (p.last?.at || 0) + 1), files: lately([...(p.last?.files || []), ...fresh])}; });
  }

  /* ── 내려받기 폴더 ── */
  /* 내려받기 폴더에 이미 있던 파일. 나중에 고쳐 저장해도 새로 받은 것이 아니다. 지우고 같은 이름으로 다시 받은 것은 생긴 때가 달라 새 파일이다. 이름은 적지 않고 지문만 쥔다.
     하나라도 못 읽거나 너무 많으면 null이다. 무엇이 있었는지 모르는 채로는 지켜보지 않는다 */
  const mark = (name, st) => hashOf(`${name.normalize('NFC')}|${Math.floor(st?.birthtimeMs || 0)}`).slice(0, 16), wanted = d => d.isFile() && WATCH_EXT.test(d.name) && WATCH_NAME.test(d.name.normalize('NFC'));
  function present() {
    try {
      const dir = downloads(); if (!dir || !path.isAbsolute(dir)) return [];
      const list = fs.readdirSync(dir, {withFileTypes: true}).filter(wanted);
      return list.length > 20000 ? null : list.map(d => mark(d.name, fs.lstatSync(path.join(dir, d.name), {throwIfNoEntry: false})));
    } catch (e) { return e?.code === 'ENOENT' ? [] : null; }
  }
  /* 들어오신 때를 장부에 적는다. 못 적었으면 쥐고 있다가 지켜보기 전에 다시 적는다. 지켜보기를 켜지 않으셨으면 내려받기 폴더는 목록도 읽지 않는다 */
  function noteEntry(a) {
    const at = since.get(a.root);
    if (at === undefined) return true;
    try {
      // 무엇이 있었는지 못 읽었으면(lost) 들어오신 때만이라도 먼저 적는다. 그대로 앱을 끄셔도 다음에 앞의 때부터 이어 보지 않는다
      if (fs.existsSync(path.join(a.root, 'book.sqlite')) && B.withBook(a.root, userData, db => B.prefsOf(db).watch.on)) { const old = present(); setPref(a, p => { Object.assign(p.watch, {since: at, seen: [], lost: !old}, old && {old}); }); if (!old) return false; }
      since.delete(a.root);
      return true;
    } catch { return false; }
  }
  const entered = a => { since.set(a.root, clock().getTime()); };
  /* 내려받기 폴더 지켜보기. 켠 뒤에 생긴, 이름이 맞는 엑셀만 연다 */
  async function look(a) {
    const s = stateOf(a);
    if (s.busy || !noteEntry(a)) return 0;
    const set = dataOf(a).prefs.watch, dir = downloads(), my = turn, live = () => !desk.isClosed() && turn === my;
    if (!set.on || !dir || !path.isAbsolute(dir)) return 0;
    // 지난번에 무엇이 있었는지 못 읽었으면 지금 있는 것을 적고, 다음부터 새로 생긴 것만 본다
    if (set.lost) { entered(a); noteEntry(a); return 0; }
    const now = clock().getTime(), news = [], late = [], seen = new Set(set.seen.map(x => x[1])), old = new Set(set.old), read = [];
    for (const d of fs.readdirSync(dir, {withFileTypes: true})) {
      if (!wanted(d)) continue;
      const f = path.join(dir, d.name), st = fs.lstatSync(f, {throwIfNoEntry: false});
      if (!st || old.has(mark(d.name, st))) continue;
      const at = Math.max(st.mtimeMs, st.birthtimeMs || 0), key = hashOf(`${d.name}|${st.size}|${at}`).slice(0, 24);
      // 아직 쓰는 중일 수 있어 다 쓴 지 2초가 지난 것만 본다
      if (at > set.since && !seen.has(key)) (now - st.mtimeMs > 2000 ? news : late).push([at, f, key]);
    }
    if (!news.length) return 0;
    news.sort((x, y) => x[0] - y[0]);
    // 본 파일은 하나하나 적어 둔다. 다른 프로그램이 쥐고 있어 못 연 파일은 세 번까지 다시 본다
    const pick = news.slice(0, MAX_FILES), got = await readFiles(a, pick.map(x => x[1]), {auto: true, live, each: (f, r) => {
      const x = pick.find(y => y[1] === f), n = (s.tries.get(x[2]) || 0) + 1;
      if (!r.ok && ['UNREAD', 'MISSING'].includes(r.code) && n < 3) s.tries.set(x[2], n); else { s.tries.delete(x[2]); read.push([x[0], x[2]]); if (r.code === 'UNREAD') told(a, [r], true); }
    }});
    if (read.length && same(a) && live()) setPref(a, p => {
      const all = [...p.watch.seen, ...read].sort((x, y) => x[0] - y[0]);
      // 사백 개가 넘으면 앞의 것부터 잊고 그때부터 본다. 아직 못 본 파일이 남은 때까지는 잊지 않는다. 같은 때에 받은 파일이 많아도 빠뜨리지 않는다
      const done = new Set(read.map(x => x[1])), left = [...news, ...late].filter(x => !done.has(x[2])).reduce((n, x) => Math.min(n, x[0]), Infinity), old = all.slice(0, Math.max(0, all.length - 400)).filter(([at]) => at < left);
      for (const [at] of all.splice(0, old.length)) p.watch.since = Math.max(p.watch.since, at);
      p.watch.seen = all;
    });
    return got.length;
  }
  function setWatch(a, on) {
    // 이미 그렇게 두셨으면 그대로 둔다. 다시 켠 것으로 치면 그 사이에 받으신 파일을 앞에 있던 것으로 잘못 안다
    if (dataOf(a).prefs.watch.on === on) return;
    const old = on ? present() : [];
    if (!old) throw desk.bad('내려받기 폴더를 읽지 못해 켜지 않았습니다. 잠시 뒤 다시 눌러 주세요.');
    turn++; setPref(a, p => { p.watch = {on, since: clock().getTime(), seen: [], old}; }); since.delete(a.root);
  }
  return {roomFor, takeFile, readFiles, alone, told, original, originalOf, reread, noteEntry, entered, look, setWatch, stop: () => { turn++; }, close: () => { turn++; reader.close(); }};
}
module.exports = {createIntake, WATCH_NAME, KNOWN};
