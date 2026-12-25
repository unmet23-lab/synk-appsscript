'use strict';
/* 솔리오 표준, 남기는 자리(2026-12-24 1판). 어느 기능이든 자료는 이 파일만 읽고 쓴다.
   - 회원의 것은 SolioBots/m-<회원 해시>.<기능 id>.json, 회사 칸의 것(keeps.of 'company')은 SolioBotWork에 같은 이름으로 둔다. 옛 기능의 파일을 물려받는 카드(keeps.legacy)만 그 폴더의 옛 이름을 그대로 쓴다
   - 표준의 것(판, 건, 한 일, 되돌리기)은 _std 한 칸에만 있다. 그래서 옛 판의 앱도 이 파일을 그대로 연다. 옛 판은 저장하며 _std를 버리므로, 없으면 처음부터 다시 센다
   - 사장님이 적으신 것은 늘 두 벌이다. 짝(.copy.json)을 먼저 쓰고 원본을 나중에 쓴다(맨 처음 적으실 때, 새로 시작하실 때, 읽지 못한 줄이 있던 원본을 고칠 때는 거꾸로다. 저장하지 못했다고 말씀드린 것이 짝에서 되살아나지 않게 한다. 점검이 찾은 것도 거꾸로다. 짝만 못 썼다고 찾은 문제를 말씀드리지 못하면 안 된다). 무엇이 저장된 것인지는 원본이 정하고, 원본이 깨지거나 사라졌으면 짝으로 되살린다. 점검 결과만 담는 카드는 다시 보면 되므로 짝을 두지 않는다
   - 원본에 읽지 못한 줄이 있으면 짝에만 남은 줄과 한 일을 보탠다. 짝에 무엇이 남았는지 못 본 채로는 덮지 않는다(짝이 더 새 판의 것이면 새 판을 받으실 때까지 멈춘다). 지우셨던 줄이 다시 보일 수는 있어도, 적으신 줄이 말없이 사라지거나 같은 답장이 두 번 나가지는 않는다
   - 깨졌거나, 더 새 판이 적었거나, 읽지 못한 줄이 든 파일은 옆에 베껴 둔 뒤에만 바꾼다(.broken-<때>.json). 베끼지 못하면 그대로 두고 잠시 뒤 다시 한다. 짝과 베낀 것의 이름은 늘 원본보다 길다. 자료를 지울 때 긴 이름부터 지우므로, 지우다 꺼져도 짝에서 되살아나지 않는다
   - 읽을 때마다, 그리고 바꿔 넣기 바로 앞에서 두 파일이 우리가 읽은 그것인지 본다. 앱이 켜진 채 백업을 되살리셔도 덮지 않고, 짝만 되살리셨거나 짝만 사라졌어도 바로 안다 */
const crypto = require('node:crypto'), path = require('node:path');
const {memberBase, memberFile, readMemberJson, writeAtomic, syncOf} = require('../solio-member-file.cjs');
const {why, toWhy} = require('./solio-why.cjs');
const {plain} = require('./solio-card.cjs');

const STD = 1; // _std 칸의 판. 이 칸의 꼴을 바꾸면 올리고, check에서 옛 꼴을 연다
const MAX = 4 * 1024 * 1024, FRESH_MS = 3000, AGAIN_MS = 6e4; // AGAIN_MS 짝을 읽거나 쓰지 못했을 때 다시 해 보기까지
const hash = (v, n = 16) => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, n);
const freeze = v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const moved = () => Object.assign(new Error('MOVED'), {code: 'MOVED'}); // 우리가 읽은 뒤 파일이 바뀌었다. 부른 쪽이 새로 읽어 다시 한다
const pause = ms => new Promise(r => setTimeout(r, ms));
/* 한 번 알릴 말을 자료와 함께 남긴다. 메모리에만 두면 보시기 전에 앱을 끄실 때 사라진다. 보셨다고 답하시면 지운다. at은 그 일이 난 때이고, 오래된 소식은 화면에 내지 않는다 */
const tidings = (std, say, at) => ({...std, news: [...(std.news ?? []).filter(x => x.say !== say), {say, at}].slice(-3)});

/* 파일 부품은 읽지 못한 까닭을 한 이름(STORAGE)으로 묶어 던진다. 백신이나 백업 프로그램이 잠깐 잡고 있던 것이면 그 까닭을 꺼내 준다. 솔리오 쪽 문제가 아니고, 잠시 뒤면 읽힌다 */
function peel(error) { for (let c = error; c; c = c.cause) if (toWhy(c).key === 'LOCKED') return why('LOCKED', {}, c); return error; }

/* live(held) 아직 그 회원의 그 로그인인가. log(한 줄), tell(held, id) 화면에 새로 읽으라고 알린다. settleMs 방금 바뀐 파일이 깨져 보일 때 다시 읽기까지 */
function createKeep({io, userData, now, live, log, tell, settleMs = 700}) {
  // 읽은 것(kept)과 그때 두 파일의 식별(mark 원본, twin 짝). odd 무엇이 들었는지 몰라 덮기 전에 베껴 둘 짝, again과 error 짝을 읽거나 쓰지 못했을 때 다시 볼 때와 그 까닭. 카드가 실수로 고치면 그 자리에서 걸리게 얼려 둔다
  const cache = new Map(), copied = new Map(); // copied 이미 베껴 둔 파일의 식별
  const slotOf = (e, held) => held.id + ':' + e.card.id;
  const fileOf = (base, held) => memberFile(base.root, held.id, base.tail);
  /* 카드 한 장이 쓸 자리 */
  function place(card) {
    const {legacy, of} = card.keeps, root = legacy?.root ?? (of === 'company' ? 'SolioBotWork' : 'SolioBots'), stem = legacy ? '' : '.' + card.id;
    const at = tail => Object.assign(memberBase(io, userData, root), {tail});
    return {card, stem, main: at(stem + '.json'), twin: card.calls && !card.edits ? null : at(stem + '.copy.json')};
  }

  /* ── 파일이 우리가 읽은 그것인가 ── */
  const markOf = st => [st.ino, st.size, st.mtimeNs].join('-');
  async function stat(base, held) { try { return await io.lstat(fileOf(base, held), {bigint: true}); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } }
  const mark = async (base, held) => { const st = await stat(base, held); return st && markOf(st); };
  function still(base, held, seen) {
    let st = null;
    try { st = syncOf(io, 'lstatSync')(fileOf(base, held), {bigint: true}); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if ((st && markOf(st)) !== seen) throw moved();
  }

  /* ── 꼴 보기 ── */
  const sumOf = (data, std) => hash([data, {...std, sum: undefined}]);
  const fresh = card => ({data: card.keeps.empty(), std: {s: STD, v: card.keeps.v, n: 0, at: null, ran: 0, made: null, acts: [], took: []}});
  function check(card, raw) {
    if (!plain(raw)) return {bad: 'BROKEN'};
    const {_std, ...rest} = raw;
    if (_std !== undefined && (!plain(_std) || !Number.isInteger(_std.v) || !Number.isInteger(_std.s))) return {bad: 'BROKEN'};
    const v = _std?.v ?? card.keeps.vOf?.(rest) ?? 1;
    if (!Number.isInteger(v) || v < 1 || _std?.s < 1) return {bad: 'BROKEN'}; // 판 번호가 이상한 것은 더 새 판이 아니라 깨진 것이다
    if (v > card.keeps.v || _std?.s > STD) return {bad: 'NEWER'};
    if (_std && _std.sum !== sumOf(rest, _std)) return {bad: 'BROKEN'};
    let data = rest;
    for (let n = Math.max(1, v); n < card.keeps.v; n++) data = card.keeps.up[n](data);
    const good = card.keeps.good(data); // null이면 깨진 것. aside는 읽지 못해 빼놓을 항목들
    if (!good) return {bad: 'BROKEN'};
    return {data: good.data, std: {...fresh(card).std, ...(_std ?? {}), s: STD, v: card.keeps.v, ...(v < card.keeps.v ? {past: []} : {})}, setAside: good.aside?.length || 0}; // 모양이 다른 옛것으로는 되돌리지 않는다
  }
  async function readOne(card, base, held) {
    try { const raw = await readMemberJson(io, base, held.id, MAX); return raw === null ? {none: true} : check(card, raw); }
    catch (error) { if (error.code === 'BROKEN') return {bad: 'BROKEN'}; throw peel(error); }
  }

  /* ── 쓰기 ── */
  function pack(data, std) {
    for (let next = {...std, s: STD, at: std.at ?? now()}; ; next = {...next, past: next.past.slice(1)}) { // 담을 수 있는 크기를 넘기면 쓰지 않는다. 쓰고 나면 다시 열지 못한다. 자리가 모자라면 되돌리기용 옛 모습부터 덜어 낸다
      next.sum = sumOf(data, next);
      const body = JSON.stringify({...data, _std: next});
      if (Buffer.byteLength(body) <= MAX) return {body, std: next};
      if (!next.past?.length) throw Buffer.byteLength(JSON.stringify(data)) > MAX / 2 ? why('FULL') : Object.assign(new Error('준비한 것이 너무 큼'), {code: 'TOO_MUCH'});
    }
  }
  const write = (base, held, body, ok) => writeAtomic(io, base, held.id, body, ok, null, true);
  const spare = (e, held, base) => path.join(base.root, path.basename(memberFile(base.root, held.id, `${e.stem}.broken-${now()}-${crypto.randomBytes(3).toString('hex')}.json`)));
  /* 지우지 않고 옆에 베껴 둔다. 원본 자리는 다음 쓰기가 한 번에 바꿔 넣는다. 사이에 꺼져도 빈 순간이 없다. 그 뒤의 쓰기가 거듭 막혀도 같은 것을 또 베끼지 않는다 */
  async function aside(e, held, base) {
    const from = fileOf(base, held);
    try { const at = await mark(base, held); if (at === null || copied.get(from) === at) return; await io.copyFile(from, spare(e, held, base)); copied.set(from, at); }
    catch (error) { if (error.code !== 'ENOENT') throw toWhy(error).key === 'OURS' ? why('LOCKED', {}, error) : error; }
  }
  /* both: 사장님이 적으신 것이나 하신 일이 바뀌었으면 짝도 함께 쓴다(true). 점검이 찾은 것만 달라졌으면 원본에 적은 뒤 짝도 쓰되, 우리가 모르는 짝은 건드리지 않는다('found'). 나머지는 다시 준비하면 되므로 원본만 쓴다 */
  async function put(e, held, data, std, both) {
    const k = slotOf(e, held), was = cache.get(k) ?? {mark: await mark(e.main, held), twin: e.twin && await mark(e.twin, held), kept: {}}, {setAside, back} = was.kept;
    const packed = pack(data, setAside ? tidings(std, `읽지 못한 ${setAside}건은 지우지 않고 따로 두었습니다.${back ? ` 짝 파일에 남아 있던 ${back}건은 되살렸습니다.` : ''}`, now()) : std);
    if (setAside && was.again) { await readOne(e.card, e.twin, held); cache.delete(k); throw moved(); } // 짝에 무엇이 남았는지 아직 못 보았다. 이제 읽히면 새로 읽어 다시 하고, 아직이면 그 까닭으로 멈춘다
    const twice = !!e.twin && (!!both || setAside > 0) && !(both === 'found' && was.odd), after = was.mark === null || both === 'found' || setAside > 0 || !!was.anew; // twice 두 벌로 쓴다. 읽지 못한 줄이 있던 원본을 고치면 무엇이 바뀌었든 짝도 맞춘다. after 원본을 먼저 쓰고 짝을 나중에. 그런 원본은 다른 프로그램이 잡고 있어 막혀도 짝이 그대로라 처음부터 다시 할 수 있다
    let landed, pair = was.twin, paired = true;
    const pairUp = () => write(e.twin, held, packed.body, () => live(held) && (after || still(e.main, held, was.mark), still(e.twin, held, pair), true)).then(st => { pair = markOf(st); });
    const other = async () => await mark(e.main, held).catch(() => was.mark) !== was.mark || (twice && await mark(e.twin, held).catch(() => pair) !== pair);
    cache.delete(k); // 쓰다가 막히면 다음에는 파일에서 다시 읽는다
    try {
      if (setAside) await aside(e, held, e.main); // 읽지 못한 항목이 든 파일은 덮기 전에 통째로 베껴 둔다
      if (twice && was.odd) await aside(e, held, e.twin);
      if (twice && !after) await pairUp();
      landed = await write(e.main, held, packed.body, () => live(held) && (still(e.main, held, was.mark), (was.mark === null || setAside > 0 || !!was.anew) && e.twin && still(e.twin, held, was.twin), true)); // 원본이 없거나 읽지 못한 줄이 있거나 새로 시작하는 것이면 짝도 본다. 그사이 짝을 되살려 놓으셨으면 거기에만 남은 것이 있다
      if (twice && after) paired = await pairUp().then(() => true, async () => { if (await mark(e.twin, held).catch(() => pair) !== pair) await aside(e, held, e.twin).catch(() => {}); return false; }); // 짝만 못 썼으면 저장은 된 것이고, 다음에 읽을 때 맞춘다. 바로 그때 백업에서 놓으신 짝이면 덮이기 전에 베껴 둔다
    } catch (error) {
      if (error.code !== 'MOVED' && live(held) && await other()) throw moved(); // 바꿔 넣기 부품이 먼저 알아챈 때
      throw error;
    }
    const kept = freeze({data, std: packed.std});
    if (live(held) && landed && paired) cache.set(k, {...(twice ? {} : was), mark: markOf(landed), twin: pair, kept});
    if (setAside) tell(held, e.card.id);
    return kept;
  }
  /* 파일에 쓰지 않고 기억만 한다. 5분마다 도는 기능이 디스크를 쉬지 못하게 하지 않는다. file은 그동안 파일에 적혀 있는 것이고, 언제 다시 적을지는 그것에 견줘 정한다 */
  function hush(e, held, kept) {
    const k = slotOf(e, held), was = cache.get(k), next = freeze({...kept, file: was?.kept.file ?? was?.kept.std ?? null});
    if (was && live(held)) cache.set(k, {...was, kept: next});
    return next;
  }

  /* ── 읽기 ── */
  /* 두 벌이 같은 것을 담고 있나. 건은 이름과 표와 못 본 까닭까지만 견준다. 본 때는 볼 때마다 달라진다. 되살렸다는 소식도 견준다. 보시기 전에 원본이 또 깨져도 남는다 */
  const core = x => hash([x.data, x.std.news ?? [], x.std.acts, x.std.took, x.std.made?.need ?? null, (x.std.made?.items ?? []).map(i => [i.key, i.mark, i.stop ?? null])]);
  /* 짝이 성하고 같은 것을 담고 있는지 보고, 아니면 맞춘다. 짝이 먼저 깨진 채 묵으면 정작 필요할 때 되살리지 못한다.
     더 새 판이 적은 짝은 보기만 해서는 건드리지 않는다(odd). 지금 읽거나 쓰지 못하면 잠시 뒤 다시 한다(again). 그사이 짝이 바뀌었으면 바로 다시 본다. 원본에 읽지 못한 줄이 있으면 짝에 든 것(more)을 주고, 곧이어 두 벌을 함께 쓴다(load) */
  async function tend(e, held, main) {
    let at = null, odd = true, twin;
    const later = error => ({twin: at, odd, ...(error.code === 'MOVED' ? {again: now()} : {again: now() + AGAIN_MS, error})});
    try { at = await mark(e.twin, held); twin = await readOne(e.card, e.twin, held); } catch (error) { return later(error); }
    odd = !!(twin.bad || twin.setAside);
    if (!odd && twin.data && core(twin) === core(main)) return {twin: at};
    if (twin.bad === 'NEWER') { if (main.setAside) throw why('NEWER'); return {twin: at, odd}; } // 원본에 못 읽은 줄이 있는데 온전한 것이 새 판의 짝뿐이면, 덮지 않고 새 판을 받으실 때까지 기다린다
    if (main.setAside) return {twin: at, odd: !twin.none, more: twin.data ? twin : undefined};
    try {
      if (odd) await aside(e, held, e.twin);
      return {twin: markOf(await write(e.twin, held, pack(main.data, main.std).body, () => live(held) && (still(e.twin, held, at), true)))};
    } catch (error) { return later(await mark(e.twin, held).catch(() => at) === at ? error : moved()); } // 바꿔 넣기 부품이 먼저 알아챘어도 같은 일이다
  }
  /* 두 벌에 적힌 한 일을 합친다. 같은 일이면 나중에 적은 쪽이고, 같은 때면 「했음」이 맞다(나갔다고 답하시면 보낸 때를 그대로 적는다). 차례는 적은 때다. 이미 보낸 답장이나 넣은 영수증을 잊으면 두 번 나간다 */
  function mix(mine, theirs, nameOf) {
    const all = new Map(mine.map(x => [nameOf(x), x]));
    for (const x of theirs) { const y = all.get(nameOf(x)); if (!y || x.at > y.at || (x.at === y.at && x.state === 'done')) all.set(nameOf(x), x); }
    return [...all.values()].sort((a, b) => a.at - b.at);
  }
  /* 읽지 못한 줄이 있는 원본에 짝에만 있는 줄과 한 일을 보탠다. 이름(id)이 같은 줄은 원본의 것이 맞고, 이름 없는 똑같은 줄은 많은 쪽의 수만큼 둔다. 담을 수 있는 수를 넘친 줄은 따로 둔 것으로 센다. 자료가 달라졌으면 판을 올려 다시 준비하게 하고, 옛 모습은 비운다(되돌리시면 보탠 줄까지 사라진다) */
  function join(card, main, twin) {
    const more = twin.data, std = {...main.std, acts: mix(main.std.acts, twin.std.acts, a => a.key + ' ' + a.mark), took: mix(main.std.took, twin.std.took, x => x.from + ' ' + x.key)};
    const nameOf = r => (['string', 'number'].includes(typeof r?.id) ? String(r.id) : JSON.stringify(r)), count = v => (Array.isArray(v) ? v.length : plain(v) ? Object.keys(v).length : +(typeof v === 'string' && !!v)), data = structuredClone(main.data), same = d => hash(d) === hash(main.data); let back = 0;
    for (const [k, theirs] of Object.entries(more)) {
      const mine = data[k];
      if (mine === undefined) { data[k] = theirs; back += count(theirs); }
      else if (Array.isArray(mine) && Array.isArray(theirs)) {
        const has = new Map(); for (const r of mine) has.set(nameOf(r), (has.get(nameOf(r)) ?? 0) + 1);
        const rows = theirs.filter(r => { const n = has.get(nameOf(r)) ?? 0; if (n && !['string', 'number'].includes(typeof r?.id)) has.set(nameOf(r), n - 1); return !n; }); mine.push(...rows); back += rows.length;
      }
      else if (plain(mine) && plain(theirs)) { back += Object.keys(theirs).filter(x => !Object.hasOwn(mine, x)).length; data[k] = {...theirs, ...mine}; }
    }
    const good = same(data) ? null : card.keeps.good(data), over = good?.aside?.length ?? 0, left = {...main, std, setAside: main.setAside + over};
    return good && !same(good.data) ? {...left, data: good.data, std: {...std, n: std.n + 1, past: []}, back: Math.max(0, back - over)} : left;
  }
  /* 파일에서 새로 읽는다. {kept, 짝을 본 것} */
  async function read(e, held, seen) {
    const {card} = e;
    let main = await readOne(card, e.main, held);
    for (let n = 0; main.bad === 'BROKEN' && n < 2; n++) { // 방금 바뀐 파일이면 백업을 되살리는 중일 수 있다. 잠깐 뒤 다시 읽고 정한다
      const st = await stat(e.main, held);
      if (!st || Math.abs(Date.now() - Number(st.mtimeMs)) > FRESH_MS) break;
      await pause(settleMs); main = await readOne(card, e.main, held);
    }
    if (main.bad === 'NEWER') throw why('NEWER');
    if (main.data) { if (!e.twin) return {kept: main}; const {more, ...pair} = await tend(e, held, main); return {...pair, kept: more ? join(card, main, more) : main}; }
    const note = raw => log({at: now(), id: card.id, step: '읽기', ok: true, why: null, raw});
    if (!e.twin) { if (main.bad) note('RESTARTED'); return {kept: fresh(card)}; }
    const pair = await mark(e.twin, held), twin = await readOne(card, e.twin, held);
    if (twin.bad === 'NEWER') throw why('NEWER');
    if (!twin.data) { if (main.bad || twin.bad) throw why('BROKEN'); return {kept: fresh(card), twin: null}; } // 둘 다 없으면 처음이거나, 자료를 지우신 뒤다
    if (main.bad) await aside(e, held, e.main);
    const say = `저장 파일 하나가 ${main.bad ? '깨져' : '사라져'} 있어 짝 파일로 되살렸습니다. ${twin.setAside ? `읽지 못한 ${twin.setAside}건은 지우지 않고 따로 두었습니다.` : '적어 두신 것은 그대로입니다.'}`;
    try { await write(e.main, held, pack(twin.data, tidings({...twin.std, ran: 0}, say, now())).body, () => live(held) && (still(e.main, held, seen), still(e.twin, held, pair), true)); } // 짝에 든 점검 결과는 옛것일 수 있어 바로 다시 돌게 한다
    catch (error) { if (error.code !== 'MOVED' && await mark(e.main, held).catch(() => seen) !== seen) throw moved(); throw error; } // 바꿔 넣기 부품이 먼저 알아챘어도 같은 일이다
    tell(held, card.id);
    note(main.bad ? 'RESTORED' : 'RESTORED_MISSING');
    return null; // 되살린 파일을 처음부터 다시 읽는다
  }
  const due = at => !!at && (at <= now() || at > now() + AGAIN_MS); // PC 시계가 앞서 있다가 맞춰졌으면 바로 다시 본다
  /* 그 회원의 그 기능 자료. {data, std}. 파일이 그대로면 다시 읽지 않는다 */
  async function load(e, held) {
    const k = slotOf(e, held);
    for (let n = 0; ; n++) {
      const seen = await mark(e.main, held), was = cache.get(k), same = !!was && was.mark === seen && (!e.twin || await mark(e.twin, held).catch(() => was.twin) === was.twin); // 짝도 늘 본다. 백업에서 짝만 되살려 놓으시거나 짝만 사라질 수 있다
      if (same && !due(was.again)) return was.kept;
      let got = null;
      if (same && !was.kept.setAside) got = {...await tend(e, held, was.kept), kept: was.kept}; // 원본은 그대로다. 앞서 읽거나 쓰지 못한 짝만 다시 본다
      else {
        try { got = await read(e, held, seen); } catch (error) { if (error.code !== 'MOVED' || n > 3) throw error; }
        if ((!got || await mark(e.main, held) !== seen) && n < 5) continue; // 되살렸거나, 읽는 사이 바뀌었다
        if (!got) throw why('LOCKED');
      }
      const {kept, ...pair} = got, entry = {...pair, mark: seen, kept: freeze(kept)};
      if (live(held)) {
        cache.set(k, entry);
        if (was && !same) tell(held, e.card.id); // 켜 둔 채 바깥에서 바뀐 파일이다(백업을 되살리심, 깨져서 되살림). 화면이 옛 얼굴에 머물지 않게 한다
        if (pair.error && !was?.error) log({at: now(), id: e.card.id, step: '남기기', ok: true, why: toWhy(pair.error).key, raw: 'NO_TWIN'}); // 두 벌이 아닌 채로 있다
      }
      if (!kept.setAside) return kept;
      try { return await put(e, held, kept.data, kept.std, true); } // 읽지 못한 항목은 여기서 한 번만 따로 둔다. 하지 못했으면 다음에 저장할 때 다시 한다
      catch (error) { if (error.code === 'MOVED' && n < 5) continue; if (live(held)) cache.set(k, entry); return kept; }
    }
  }
  /* 두 벌이 모두 깨졌을 때 사장님이 「새로 시작」을 누르시면. 깨진 것은 둘 다 베껴 둔다. 판은 1부터 센다. 자료를 지우신 뒤(0)와 가려진다 */
  async function restart(e, held) {
    const was = {mark: await mark(e.main, held), twin: e.twin && await mark(e.twin, held), kept: {}, anew: true}, {data, std} = fresh(e.card); // anew 원본부터 쓴다. 도중에 막히면 깨진 두 벌이 그대로라, 빈 목록을 「그대로입니다」라고 하지 않고 다시 누르시게 한다
    await aside(e, held, e.main); if (e.twin) await aside(e, held, e.twin);
    cache.set(slotOf(e, held), was); // 베끼는 사이 백업을 되살리셨으면 덮지 않는다
    return put(e, held, data, {...std, n: 1}, true);
  }
  return {place, load, put, hush, restart, clear() { cache.clear(); copied.clear(); }};
}

module.exports = {createKeep, hash, STD, MAX};
