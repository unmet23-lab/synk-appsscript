'use strict';
// 쓰기 확인과 삭제 세대(솔리오 통합 합류 설계 5-1절). 메인 프로세스에 하나만 있다.
// - 일을 시작한 맥락(계정 열쇠, 채널, 제품과 칸, 그때의 삭제 세대)을 AsyncLocalStorage에 싣는다. 그 일이 부른 기다림, 타이머, 자식 프로세스의 끝까지 맥락이 따라가므로
//   서비스마다 세대를 손으로 나르지 않아도, 몇 분 뒤에 끝난 쓰기가 자기가 언제 시작했는지를 안다.
// - 삭제 세대는 (회원, 칸, 제품)마다의 숫자다. 여기서는 지운 일을 차례 번호로 적어 두고, 맥락이 잡은 번호 뒤에 그 자리를 지운 일이 있으면 세대가 달라진 것으로 본다.
//   지우기는 시작과 끝이 있는 구간이다. 끝나기 전에 시작한 일은 지우기 전의 자료를 읽어 들고 있을 수 있으므로, 잠금을 풀 때 번호를 한 번 더 올려 그 일도 옛 일로 본다.
//   앱을 다시 켜면 진행 중이던 쓰기도 함께 사라지므로 디스크에 두지 않는다.
// - guardedFs는 node:fs와 같은 꼴이고, 저장 뿌리 아래에서 폴더를 만들거나 파일을 쓰거나 이름을 바꿀 때만 확인한다. 거절만 하고 임시 파일은 치우지 않는다. 그것은 만든 쪽이 안다. 뿌리 표(storage-roots.cjs)가 걸리기 전(단위시험)에는 그대로 지나간다.
const {AsyncLocalStorage} = require('node:async_hooks');
const nodeFs = require('node:fs');
const path = require('node:path');

const store = new AsyncLocalStorage();
const fail = code => Object.assign(new Error(code), {code});
/* 칸 구분 밖의 자료(사용자 설정 따위). 칸 삭제에는 걸리지 않고 회원 삭제에만 걸린다 */
const NO_COMPARTMENT = '-';

let seq = 0;
let classify = null; // 경로 → {member(넘겨받은 회원 번호가 그 자리의 주인인지), compartment, product, keyed} 또는 null
let liveKey = null; // 지금 계정 열쇠 {generation, member}
let blocked = null; // 꺼진 제품인지(수명주기 6번 마감을 넘긴 등록부 제품). 그 제품이 늦게 끝낸 일은 쓰지 못한다
const wiped = []; // {seq, member, compartment, product}
const locks = new Set(); // 지우는 중인 범위
const writes = new Set(); // 진행 중 쓰기 {target, promise}
const processes = new Set(); // 자식 프로세스 {scope, kill, done}

const same = (a, b) => a == null || b == null || a === b;
/* 지운 범위가 그 자리를 덮는가. target.owns(회원 번호)는 경로로 가른 자리, target.member는 회원 번호로 아는 자리다 */
function covers(scope, target) {
  if (!target) return false;
  const mine = typeof target.owns === 'function' ? target.owns(scope.member) : target.member === scope.member;
  return mine && same(scope.compartment, target.compartment) && same(scope.product, target.product);
}

const current = () => store.getStore() || null;
const run = (context, work) => store.run(context, work);
/* 맥락 밖에서 돈다. 오래 사는 서비스와 되풀이 타이머를 만들 때 쓴다. 그러지 않으면 처음 부른 호출의 맥락이 앱이 꺼질 때까지 따라간다 */
const outside = work => store.exit(work);
function capture({key = null, member = key?.member ?? null, channel = null, product = null, compartment = null} = {}) {
  return {key: key ? Object.freeze({generation: key.generation, member: key.member ?? null}) : null, member, channel, product, compartment, seq};
}
/* 예약 실행 한 번. 그 실행을 시작하는 순간의 열쇠와 삭제 세대를 잡는다 */
function tick(scope, work) { return run(capture({key: liveKey?.() ?? null, ...scope}), work); }

const deleting = target => [...locks].some(scope => covers(scope, target));
function stale(target, context = current()) {
  if (!context) return false;
  return wiped.some(event => event.seq > context.seq && !context.own?.includes(event) && covers(event, target));
}
/* 그 자리에 지금 써도 되는지. 안 되면 이유 코드, 되면 null */
function refusal(target, context = current()) {
  if (!target) return null;
  if (deleting(target) && !context?.wiping) return 'DATA_DELETING';
  if (stale(target, context)) return 'DATA_DELETING';
  if (context?.product && !context.wiping && blocked?.(context.product)) return 'NOT_AVAILABLE';
  if (target.keyed !== false && context?.key && liveKey && !context.settling) {
    const now = liveKey();
    if (!now || now.generation !== context.key.generation || (now.member ?? null) !== (context.key.member ?? null)) return 'AUTH_CHANGED';
  }
  return null;
}
/* 그 호출이 잡은 범위(제품, 칸)로 본다. 감싸개가 부를 때와 마칠 때 쓴다 */
const scopeTarget = context => (context?.member ? {member: context.member, compartment: context.compartment, product: context.product} : null);

/* ── 삭제 차례가 쓰는 쪽 ── */
/* 세대를 올리고 잠근다. 돌려준 context로 도는 삭제 명령은 자기가 올린 값과 대조하므로 자기 삭제를 실패로 보지 않는다. 잠금이 풀린 뒤에도 남은 삭제 명령은 옛 일이다
   settle(context): 지우기를 부른 호출이 자기 삭제만은 실패로 보지 않게 한다. 그 밖의 삭제에는 여전히 걸린다 */
function beginWipe({member, compartment = null, product = null}) {
  if (typeof member !== 'string' || !member) throw fail('VALUE');
  const scope = {member, compartment, product};
  locks.add(scope);
  const mark = {seq: ++seq, ...scope};
  wiped.push(mark);
  // undo: 아무것도 지우지 않고 거절된 삭제. 올린 값을 거두어 하던 일의 쓰기가 이어지게 한다
  return {undo: () => { const at = wiped.indexOf(mark); if (at >= 0) wiped.splice(at, 1); }, scope, seq, context: {...(current() || {key: null, channel: null}), member, compartment, product, seq, wiping: true}, settle: to => { if (to) to.own = [...(to.own || []), mark]; }, unlock: () => { if (locks.delete(scope)) mark.seq = ++seq; }};
}
/* 끝나기를 시간 상한 안에서 기다린다. 상한을 넘긴 자식 프로세스는 끝낸다. 상한을 넘긴 쓰기는 기다리지 않는다(끝날 때 쓰기 확인에 걸린다) */
async function quiesce(scope, timeoutMs = 5000) {
  const until = Date.now() + timeoutMs;
  const mine = () => ({
    writes: [...writes].filter(w => covers(scope, w.target)),
    processes: [...processes].filter(p => covers(scope, p.scope)),
  });
  const wait = (promises, ms) => {
    let timer;
    return Promise.race([Promise.allSettled(promises), new Promise(resolve => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
  };
  for (let found = mine(); (found.writes.length || found.processes.length) && Date.now() < until; found = mine()) {
    await wait([...found.writes.map(w => w.promise), ...found.processes.map(p => p.done)], Math.max(1, until - Date.now()));
  }
  const left = mine();
  for (const p of left.processes) { try { p.kill?.(); } catch { /* 이미 끝났다 */ } }
  if (left.processes.length) await wait(left.processes.map(p => p.done), 2000);
  return {writes: mine().writes.length, processes: mine().processes.length};
}
/* 서비스가 띄운 자식 프로세스를 범위와 함께 올린다. scope를 주지 않으면 그 일을 부른 맥락의 범위다.
   kill은 상한을 넘겼을 때 끝내는 길이다(자식의 자식까지 끝내야 하면 서비스가 준다). 주지 않으면 child.kill() */
function trackProcess(child, scope = null, kill = null) {
  const context = current(), at = scope || (context?.member ? {member: context.member, compartment: context.compartment, product: context.product} : null);
  if (!child || !at?.member || typeof child.once !== 'function') return child;
  const entry = {scope: at, kill: () => (typeof kill === 'function' ? kill(child) : child.kill?.()), done: null};
  entry.done = new Promise(resolve => {
    const end = () => { processes.delete(entry); resolve(); };
    child.once('close', end); child.once('error', end);
    if (child.exitCode != null || child.signalCode != null) end();
  });
  if (child.exitCode == null && child.signalCode == null) processes.add(entry);
  // 지우는 중이거나 이미 지운 범위의 옛 일이 이제야 띄운 것이면 오래 두지 않고 바로 끝낸다
  if (processes.has(entry) && refusal(at) === 'DATA_DELETING') { try { entry.kill(); } catch { /* 이미 끝났다 */ } }
  return child;
}

/* ── node:fs와 같은 꼴의 쓰기 확인 ── */
const targetOf = file => (classify && typeof file === 'string' ? classify(path.resolve(file)) : null);
function check(file) {
  const target = targetOf(file), code = refusal(target);
  if (code) throw fail(code);
  return target;
}
/* 이 쓰기가 만든 빈 폴더만 아래에서 위로 지운다. 다른 것이 들었으면 rmdir이 실패하고 그대로 둔다 */
function dropMade(made, leaf) {
  for (let dir = leaf; ; dir = path.dirname(dir)) {
    try { nodeFs.rmdirSync(dir); } catch { return; }
    if (dir === made || path.dirname(dir) === dir) return;
  }
}
function madeRefused(made, leaf, target) {
  const code = refusal(target);
  if (!code) return;
  if (made) dropMade(made, leaf);
  throw fail(code);
}
function tracked(target, work) {
  if (!target) return work();
  const entry = {target, promise: null};
  const promise = (async () => work())();
  entry.promise = promise;
  writes.add(entry);
  promise.then(() => writes.delete(entry), () => writes.delete(entry));
  return promise;
}
/* 파일을 열어 두고 쓰는 동안도 진행 중 쓰기다. 손잡이가 닫힐 때까지 목록에 둔다(닫기 전에는 그 폴더의 이름을 바꿀 수도 없다) */
function trackHandle(handle, target) {
  if (!target || typeof handle?.once !== 'function') return handle;
  const entry = {target, promise: null};
  entry.promise = new Promise(resolve => handle.once('close', () => { writes.delete(entry); resolve(); }));
  writes.add(entry);
  return handle;
}
const writing = flags => (typeof flags === 'number' ? (flags & (nodeFs.constants.O_WRONLY | nodeFs.constants.O_RDWR | nodeFs.constants.O_CREAT)) !== 0 : typeof flags === 'string' && /[wa+]/.test(flags));

function guardPromises(io = nodeFs.promises) {
  const over = {
    mkdir: async (dir, options) => {
      const target = check(dir), leaf = path.resolve(String(dir));
      return tracked(target, async () => {
        const recursive = options && typeof options === 'object' && options.recursive === true;
        const made = await io.mkdir(dir, options);
        madeRefused(recursive ? made || null : leaf, leaf, target);
        return made;
      });
    },
    /* 앞말(prefix)로 자리를 가린다. 만드는 사이 지웠으면 만든 빈 폴더를 거둔다 */
    mkdtemp: async (prefix, options) => {
      const target = check(prefix);
      return tracked(target, async () => {
        const made = await io.mkdtemp(prefix, options);
        madeRefused(String(made), String(made), target);
        return made;
      });
    },
    open: async (file, flags, mode) => {
      if (!writing(flags)) return io.open(file, flags, mode);
      const target = check(file);
      return tracked(target, async () => trackHandle(await io.open(file, flags, mode), target));
    },
    rename: async (from, to) => { const target = check(to); return tracked(target, () => io.rename(from, to)); },
  };
  for (const name of ['writeFile', 'appendFile']) over[name] = async (file, ...rest) => { const target = check(file); return tracked(target, () => io[name](file, ...rest)); };
  for (const name of ['copyFile', 'cp', 'link']) over[name] = async (from, to, ...rest) => { const target = check(to); return tracked(target, () => io[name](from, to, ...rest)); };
  return wrap(io, over);
}
function guardSync(io = nodeFs) {
  const over = {
    mkdirSync: (dir, options) => {
      const target = check(dir), leaf = path.resolve(String(dir)), recursive = options && typeof options === 'object' && options.recursive === true;
      const made = io.mkdirSync(dir, options);
      madeRefused(recursive ? made || null : leaf, leaf, target);
      return made;
    },
    openSync: (file, flags, ...rest) => { if (writing(flags)) check(file); return io.openSync(file, flags, ...rest); },
    renameSync: (from, to) => { check(to); return io.renameSync(from, to); },
  };
  over.mkdtempSync = (prefix, options) => { const target = check(prefix), made = io.mkdtempSync(prefix, options); madeRefused(String(made), String(made), target); return made; };
  for (const name of ['writeFileSync', 'appendFileSync']) over[name] = (file, ...rest) => { check(file); return io[name](file, ...rest); };
  for (const name of ['copyFileSync', 'cpSync', 'linkSync']) over[name] = (from, to, ...rest) => { check(to); return io[name](from, to, ...rest); };
  return over;
}
/* 콜백으로 끝을 알리는 쓰기와 쓰기 흐름. 지금 쓰는 곳은 없지만, 합류하는 제품이 불러도 같은 확인을 지난다 */
function guardCallbacks(io = nodeFs) {
  const over = {createWriteStream: (file, ...rest) => { const target = check(file); return trackHandle(io.createWriteStream(file, ...rest), target); }};
  const add = (name, at) => { over[name] = (...args) => {
    const done = args.at(-1);
    if (typeof done !== 'function' || (name === 'open' && !writing(args.length > 2 ? args[1] : 'r'))) return io[name](...args);
    let target = null;
    try { target = check(args[at]); } catch (error) { queueMicrotask(() => done(error)); return undefined; }
    let end; void tracked(target, () => new Promise(resolve => { end = resolve; }));
    // 인자가 틀리면 Node가 그 자리에서 던진다. 시작하지 않은 쓰기를 진행 중으로 남기지 않는다
    try { return io[name](...args.slice(0, -1), (error, ...out) => {
      end?.();
      if (!error && (name === 'mkdir' || name === 'mkdtemp')) {
        const leaf = path.resolve(String(name === 'mkdtemp' ? out[0] : args[0])), recursive = args.length > 2 && args[1]?.recursive === true;
        try { madeRefused(recursive ? out[0] || null : leaf, leaf, target); } catch (late) { done(late); return; }
      }
      done(error, ...out);
    }); } catch (error) { end?.(); throw error; }
  }; };
  for (const name of ['writeFile', 'appendFile', 'mkdir', 'mkdtemp', 'open']) add(name, 0);
  for (const name of ['rename', 'copyFile', 'cp', 'link']) add(name, 1);
  return over;
}
/* 버린 인스턴스의 쓰기를 막는 덧씌우개. 등록부가 제품마다 준다. ok가 거짓이면 어떤 쓰기도 나가지 않는다 */
const WRITERS = /^(?:writeFile|appendFile|mkdir|mkdtemp|open|rename|copyFile|cp|link|symlink|truncate|rm|rmdir|unlink|createWriteStream)(?:Sync)?$/;
function gated(io, ok) {
  return new Proxy(io, {get: (target, name) => {
    const value = Reflect.get(target, name, target);
    if (name === 'promises') return gated(value, ok);
    return typeof value === 'function' && WRITERS.test(String(name)) ? (...args) => { if (!ok()) throw fail('NOT_AVAILABLE'); return value.apply(target, args); } : value;
  }});
}
/* 원래 것을 그대로 비추되 쓰는 함수만 바꾼다. 시험이 fs의 함수를 나중에 바꿔 끼워도 그 값을 본다 */
function wrap(io, over) {
  return new Proxy(io, {get: (target, name) => (Object.hasOwn(over, name) ? over[name] : Reflect.get(target, name, target))});
}
const promises = guardPromises();
const fs = wrap(nodeFs, {...guardSync(), ...guardCallbacks(), promises});

module.exports = {
  fs, fsp: promises, gated, current, run, outside, capture, tick, refusal, stale, deleting, scopeTarget, check,
  beginWipe, quiesce, trackProcess, NO_COMPARTMENT,
  configure({classifyPath, currentKey, blockedProduct} = {}) { if (blockedProduct !== undefined) blocked = blockedProduct; if (classifyPath !== undefined) classify = classifyPath; if (currentKey !== undefined) liveKey = currentKey; },
  /* 시험이 새 앱을 흉내 낼 때만 쓴다 */
  resetForTest() { seq = 0; classify = null; liveKey = null; blocked = null; wiped.length = 0; locks.clear(); writes.clear(); processes.clear(); },
};
