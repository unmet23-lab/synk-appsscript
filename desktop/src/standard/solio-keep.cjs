'use strict';
/* 솔리오 표준, 남기는 자리(2026-12-24 1판). 어느 기능이든 자료는 이 파일만 읽고 쓴다.
   - 회원의 것은 SolioBots/m-<회원 해시>.<기능 id>.json, 회사 칸의 것(keeps.of 'company')은 SolioBotWork에 같은 이름으로 둔다. 옛 기능의 파일을 물려받는 카드(keeps.legacy)만 그 폴더의 옛 이름을 그대로 쓴다
   - 표준의 것(판, 건, 한 일, 되돌리기)은 _std 한 칸에만 있다. 그래서 옛 판의 앱도 이 파일을 그대로 연다. 옛 판은 저장하며 _std를 버리므로, 없으면 처음부터 다시 센다
   - 사장님이 적으신 것은 늘 두 벌이다. 짝(.copy.json)을 먼저 쓰고 원본을 나중에 쓴다(맨 처음 적으실 때만 거꾸로다. 저장하지 못했다고 말씀드린 것이 짝에서 되살아나지 않게 한다). 무엇이 저장된 것인지는 원본이 정하고, 원본이 깨지거나 사라졌으면 짝으로 되살린다. 점검 결과만 담는 카드는 다시 보면 되므로 짝을 두지 않는다
   - 깨진 파일, 더 새 판이 적었거나 읽지 못한 짝은 지우지 않고 옆에 베껴 둔다(.broken-<때>.json). 짝과 베낀 것의 이름은 늘 원본보다 길다. 자료를 지울 때 긴 이름부터 지우므로, 지우다 꺼져도 짝에서 되살아나지 않는다
   - 읽을 때마다, 그리고 바꿔 넣기 바로 앞에서 파일이 우리가 읽은 그것인지 본다. 앱이 켜진 채 백업을 되살리셔도 덮지 않는다 */
const crypto = require('node:crypto'), path = require('node:path');
const {memberBase, memberFile, readMemberJson, writeAtomic, syncOf} = require('../solio-member-file.cjs');
const {why, toWhy} = require('./solio-why.cjs');
const {plain} = require('./solio-card.cjs');

const STD = 1; // _std 칸의 판. 이 칸의 꼴을 바꾸면 올리고, check에서 옛 꼴을 연다
const MAX = 4 * 1024 * 1024, FRESH_MS = 3000;
const hash = (v, n = 16) => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, n);
const freeze = v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
const moved = () => Object.assign(new Error('MOVED'), {code: 'MOVED'}); // 우리가 읽은 뒤 파일이 바뀌었다. 부른 쪽이 새로 읽어 다시 한다
const pause = ms => new Promise(r => setTimeout(r, ms));

/* 파일 부품은 읽지 못한 까닭을 한 이름(STORAGE)으로 묶어 던진다. 백신이나 백업 프로그램이 잠깐 잡고 있던 것이면 그 까닭을 꺼내 준다. 솔리오 쪽 문제가 아니고, 잠시 뒤면 읽힌다 */
function peel(error) { for (let c = error; c; c = c.cause) if (toWhy(c).key === 'LOCKED') return why('LOCKED', {}, c); return error; }

/* live(held) 아직 그 회원의 그 로그인인가. log(한 줄), tell(held, id, 말) 화면에 새로 읽으라고 알리고, 말이 있으면 한 번 보인다. settleMs 방금 바뀐 파일이 깨져 보일 때 다시 읽기까지 */
function createKeep({io, userData, now, live, log, tell, settleMs = 700}) {
  const cache = new Map(); // 읽은 것과 그때의 파일 식별. 카드가 실수로 고치면 그 자리에서 걸리게 얼려 둔다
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
  async function stat(e, held) { try { return await io.lstat(fileOf(e.main, held), {bigint: true}); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } }
  const mark = async (e, held) => { const st = await stat(e, held); return st && markOf(st); };
  function still(e, held, seen) {
    let st = null;
    try { st = syncOf(io, 'lstatSync')(fileOf(e.main, held), {bigint: true}); } catch (error) { if (error.code !== 'ENOENT') throw error; }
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
  /* 지우지 않고 옆에 베껴 둔다. 원본 자리는 다음 쓰기가 한 번에 바꿔 넣는다. 사이에 꺼져도 빈 순간이 없다 */
  async function aside(e, held, base) {
    try { await io.copyFile(fileOf(base, held), spare(e, held, base)); } catch (error) { if (error.code !== 'ENOENT') throw toWhy(error).key === 'OURS' ? why('LOCKED', {}, error) : error; }
  }
  /* both: 사장님이 적으신 것이나 하신 일이 바뀌었거나 새 문제를 찾았으면 짝도 함께 쓴다. 나머지는 다시 준비하면 되므로 원본만 쓴다. odd: 덮기 전에 베껴 두어야 할 짝이 남아 있다(mend가 알아낸다) */
  async function put(e, held, data, std, both) {
    const k = slotOf(e, held), was = cache.get(k), seen = was ? was.mark : await mark(e, held), packed = pack(data, std), twice = both && !!e.twin, odd = !!was?.kept.odd;
    const ok = () => { if (!live(held)) return false; still(e, held, seen); return true; };
    let landed, paired = true;
    cache.delete(k); // 쓰다가 막히면 다음에는 파일에서 다시 읽는다
    try {
      if (was?.kept.setAside) await aside(e, held, e.main); // 읽지 못한 항목이 든 파일은 덮기 전에 통째로 베껴 둔다
      if (twice && odd) await aside(e, held, e.twin);
      if (twice && seen !== null) await write(e.twin, held, packed.body, ok);
      landed = await write(e.main, held, packed.body, ok);
      if (twice && seen === null) paired = await write(e.twin, held, packed.body, () => live(held)).then(() => true, () => false); // 맨 처음이다. 짝만 못 썼으면 저장은 된 것이고, 다음에 읽을 때 맞춘다
    } catch (error) {
      if (error.code !== 'MOVED' && live(held) && await mark(e, held).catch(() => seen) !== seen) throw moved(); // 바꿔 넣기 부품이 먼저 알아챈 때
      throw error;
    }
    const kept = freeze({data, std: packed.std, ...(odd && !twice ? {odd} : {})});
    if (live(held) && landed && paired) cache.set(k, {mark: markOf(landed), kept});
    if (was?.kept.setAside) tell(held, e.card.id, `읽지 못한 ${was.kept.setAside}건은 지우지 않고 따로 두었습니다.`);
    return kept;
  }
  /* 파일에 쓰지 않고 기억만 한다. 5분마다 도는 기능이 디스크를 쉬지 못하게 하지 않는다 */
  function hush(e, held, kept) {
    const k = slotOf(e, held), was = cache.get(k), next = freeze({...(was?.kept.odd ? {odd: true} : {}), ...kept});
    if (was && live(held)) cache.set(k, {...was, kept: next});
    return next;
  }

  /* ── 읽기 ── */
  /* 짝이 성하고 같은 것을 담고 있는지 보고, 아니면 맞춘다. 짝이 먼저 깨진 채 묵으면 정작 필요할 때 되살리지 못한다.
     우리가 모르는 것이 들었을 수 있는 짝(더 새 판이 적은 것, 지금 읽지 못하는 것, 원본에 읽지 못한 줄이 있을 때의 것)은 건드리지 않고 true를 준다. 덮어야 할 때 먼저 베껴 둔다 */
  async function mend(e, held, main) {
    const core = x => hash([x.data, x.std.acts, x.std.took]); let twin;
    try { twin = await readOne(e.card, e.twin, held); } catch { return true; }
    if (twin.data && core(twin) === core(main)) return false;
    if (twin.bad === 'NEWER' || (main.setAside && !twin.none)) return true;
    if (!main.setAside) await write(e.twin, held, pack(main.data, main.std).body, () => live(held)).catch(() => {}); // 막히면 다음에 읽을 때 다시 맞춘다. 읽지 못한 줄이 있으면 곧이어 두 벌을 함께 쓴다(load)
    return false;
  }
  async function read(e, held, seen) {
    const {card} = e;
    let main = await readOne(card, e.main, held);
    for (let n = 0; main.bad === 'BROKEN' && n < 2; n++) { // 방금 바뀐 파일이면 백업을 되살리는 중일 수 있다. 잠깐 뒤 다시 읽고 정한다
      const st = await stat(e, held);
      if (!st || Math.abs(Date.now() - Number(st.mtimeMs)) > FRESH_MS) break;
      await pause(settleMs); main = await readOne(card, e.main, held);
    }
    if (main.bad === 'NEWER') throw why('NEWER');
    if (main.data) return e.twin && await mend(e, held, main) ? {...main, odd: true} : main;
    const note = raw => log({at: now(), id: card.id, step: '읽기', ok: true, why: null, raw});
    if (!e.twin) { if (main.bad) note('RESTARTED'); return fresh(card); }
    const twin = await readOne(card, e.twin, held);
    if (twin.bad === 'NEWER') throw why('NEWER');
    if (!twin.data) { if (main.bad || twin.bad) throw why('BROKEN'); return fresh(card); } // 둘 다 없으면 처음이거나, 자료를 지우신 뒤다
    if (main.bad) await aside(e, held, e.main);
    await write(e.main, held, pack(twin.data, {...twin.std, ran: 0}).body, () => live(held) && (still(e, held, seen), true)); // 짝에 든 점검 결과는 옛것일 수 있어 바로 다시 돌게 한다
    tell(held, card.id, `저장 파일 하나가 ${main.bad ? '깨져' : '사라져'} 있어 짝 파일로 되살렸습니다. 적어 두신 것은 그대로입니다.`);
    note(main.bad ? 'RESTORED' : 'RESTORED_MISSING');
    return null; // 되살린 파일을 처음부터 다시 읽는다
  }
  /* 그 회원의 그 기능 자료. {data, std}. 파일이 그대로면 다시 읽지 않는다 */
  async function load(e, held) {
    const k = slotOf(e, held);
    for (let n = 0; ; n++) {
      const seen = await mark(e, held), was = cache.get(k);
      if (was && was.mark === seen) return was.kept;
      let kept = null;
      try { kept = await read(e, held, seen); } catch (error) { if (error.code !== 'MOVED' || n > 3) throw error; }
      if ((!kept || await mark(e, held) !== seen) && n < 5) continue; // 되살렸거나, 읽는 사이 바뀌었다
      if (!kept) throw why('LOCKED');
      freeze(kept);
      if (live(held)) { cache.set(k, {mark: seen, kept}); if (was) tell(held, e.card.id); } // 켜 둔 채 바깥에서 바뀐 파일이다(백업을 되살리심, 깨져서 되살림). 화면이 옛 얼굴에 머물지 않게 한다
      if (kept.setAside) { // 읽지 못한 항목은 여기서 한 번만 따로 둔다. 하지 못했으면 다음에 저장할 때 다시 한다
        try { kept = await put(e, held, kept.data, kept.std, true); }
        catch (error) { if (error.code === 'MOVED') continue; if (live(held)) cache.set(k, {mark: seen, kept}); }
      }
      return kept;
    }
  }
  /* 두 벌이 모두 깨졌을 때 사장님이 「새로 시작」을 누르시면. 깨진 것은 둘 다 베껴 둔다. 판은 1부터 센다. 자료를 지우신 뒤(0)와 가려진다 */
  async function restart(e, held) {
    cache.delete(slotOf(e, held));
    await aside(e, held, e.main); if (e.twin) await aside(e, held, e.twin);
    const {data, std} = fresh(e.card);
    return put(e, held, data, {...std, n: 1}, true);
  }
  return {place, load, put, hush, restart, clear: () => cache.clear()};
}

module.exports = {createKeep, hash, STD, MAX};
