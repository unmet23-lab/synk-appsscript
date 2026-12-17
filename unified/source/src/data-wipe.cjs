'use strict';
// 삭제 차례(솔리오 통합 합류 설계 5-1절 「삭제 차례」). 회원 삭제, 칸 삭제, 제품의 자기 지우기가 범위만 달리해 이 한 줄을 돈다.
// 1 세대를 올리고 잠근다 → 2 하던 일을 무효로 한다 → 3 서비스의 RAM을 비우고 자식 프로세스와 쓰기의 끝을 기다린다 → 4 저장 뿌리 표대로 이름을 바꾼 뒤 지운다 → 5 새 창이 뜬 뒤 잠금을 풀고 알린다.
// 어느 한 곳이 실패해도 나머지는 끝까지 돌고, 지우지 못한 것은 결과에 담아 사람에게 보인다.
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const guard = require('./write-guard.cjs');
const {targets, parents, RUN_DIR, NO_COMPARTMENT, COMPARTMENTS} = require('./storage-roots.cjs');
const {withFileLock, atomicWriteFile} = require('./solio-motif-lock.cjs');

const DELETING = '.deleting-';
const ASIDE = /^\.deleting-\d+-[0-9a-f]{12}$/; // removeUnit이 짓는 이름. 이 꼴이 아니면 우리가 지우던 것이 아니다
const MAIL_RUN = 'solio-mail-plan-'; // 옛 메일 계획 실행 폴더(office-mail-plan.cjs). 운영체제 임시 폴더에 남을 수 있다
const OLD_RUN = /^(?:claude|console)-[A-Za-z0-9]{6}$/; // 회원 지문이 없던 때의 실행 폴더
const TRANSIENT = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const codeOf = error => (typeof error?.code === 'string' ? error.code : 'FAILED');
/* 시간 상한 안에서 기다린다. 넘기면 TIMEOUT으로 던진다 */
function within(work, ms) {
  let timer;
  const late = new Promise((_resolve, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('TIMEOUT'), {code: 'TIMEOUT'})), ms); });
  return Promise.race([Promise.resolve().then(work), late]).finally(() => clearTimeout(timer));
}

/*
 * services() → [{product, compartments, wipeVolatile(scope), wipeStored?(scope), timeoutMs?, notices?}]. notices: 앱 밖에 남긴 파일의 자리를 저장된 기록에 들고 있는 서비스. 비우기에 실패하면 그 기록을 남긴다
 *   timeoutMs: 비우기에 더 오래 걸리는 서비스의 상한. 비우지 못한 제품은 앱을 다시 켤 때까지 막히므로 자기 안의 상한보다 길게 준다
 *   compartments: 그 서비스가 드는 칸들. 칸 구분이 없는 회원 자료면 ['-'](NO_COMPARTMENT)로 적고, 그러면 회원 삭제에만 부른다
 * seeds: 파일 이름에 서버 설정 값이 섞인 뿌리가 쓰는 값 {configFingerprint, chatgptClientId} 또는 그 값을 돌려주는 함수
 * decrypt: 암호문 파일을 연 글(safeStorage.decryptString). 서버 설정이 바뀌기 전에 쓴 파일의 주인을 글 안의 owner로 가린다
 */
function createDataWipe({userData, services = () => [], hooks = {}, seeds = {}, decrypt = null, io = fsp, tmpdir = os.tmpdir,
  timing = {}} = {}) {
  if (typeof userData !== 'string' || !path.isAbsolute(userData)) throw new TypeError('userData must be absolute');
  const time = {service: 5000, quiesce: 5000, reload: 15_000, retries: 6, retryMs: 50, ...timing};
  // 창을 새로 열고 알리는 일은 삭제가 끝난 뒤에도 이어지므로 삭제의 맥락을 물려주지 않는다
  const call = (name, ...args) => guard.outside(() => (typeof hooks[name] === 'function' ? hooks[name](...args) : undefined));

  /* ── 4번: 저장된 것 ── */
  /* 같은 부모 안의 삭제 대기 이름으로 바꾼 뒤 지운다. 이름을 바꾼 순간 원래 자리가 비므로 그 뒤의 새 쓰기는 새 폴더에 들어간다 */
  async function removeUnit(file, seq, out) {
    const shown = path.relative(userData, file), parent = path.dirname(file);
    try { await io.lstat(file); } catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') out.failed.push({path: shown, code: codeOf(error)}); return; }
    try { await inPlace(parent); } catch (error) { out.failed.push({path: shown, code: codeOf(error)}); return; }
    const aside = path.join(parent, DELETING + seq + '-' + randomBytes(6).toString('hex'));
    for (let n = 0; ; n++) {
      try { await io.rename(file, aside); break; } catch (error) {
        if (error.code === 'ENOENT') return; // 그사이 주인이 스스로 지웠다
        if (n + 1 >= time.retries || !TRANSIENT.has(error.code)) { out.failed.push({path: shown, code: codeOf(error)}); return; }
        await wait(time.retryMs * (n + 1));
      }
    }
    out.removed++;
    // 원래 자리는 이미 비었다. 여기서 다 지우지 못하면 앱을 다시 켤 때 sweep이 마저 지운다
    try { await io.rm(aside, {recursive: true, force: true, maxRetries: 3, retryDelay: 60}); } catch { out.later++; }
  }
  /* 뿌리로 가는 길이 정션이나 링크로 userData 밖을 가리키면 건드리지 않는다 */
  async function inPlace(dir) {
    const base = await io.realpath(userData), real = await io.realpath(dir), want = path.join(base, path.relative(path.resolve(userData), path.resolve(dir)));
    const same = process.platform === 'win32' ? real.toLowerCase() === want.toLowerCase() : real === want;
    if (!same) throw Object.assign(new Error('LINKED'), {code: 'LINKED'});
  }
  const list = async dir => { try { return await io.readdir(dir, {withFileTypes: true}); } catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return []; throw error; } };
  const mine = (name, prefix) => name.replace(/^\./, '').split('.')[0] === prefix;

  async function ownerFiles({row, file: dir, name}, member, seq, out) {
    let unread = 0;
    for (const entry of await list(dir)) {
      if (!entry.isFile() || ASIDE.test(entry.name)) continue;
      const file = path.join(dir, entry.name);
      let hit = !!name && mine(entry.name, name);
      if (!hit && typeof decrypt === 'function') {
        // 열 수 없거나 너무 크거나 주인이 적히지 않은 글은 누구의 것인지 모른다. 지우지 않고 남았다고 알린다
        let owner = null;
        try { if ((await io.lstat(file)).size <= 16 * 1024 * 1024) owner = JSON.parse(await decrypt(await io.readFile(file)))?.owner; } catch (error) { if (error.code === 'ENOENT') continue; }
        hit = owner === member;
        if (typeof owner !== 'string' || !owner) unread++;
      } else if (!hit && !name) unread++;
      if (hit) await removeUnit(file, seq, out);
    }
    if (unread) out.failed.push({path: row.root, code: 'OWNER_UNKNOWN'});
  }
  /* 여러 회원이 함께 쓰는 표에서 그 회원과 칸의 줄만 뺀다. 표를 쓰는 서비스와 같은 잠금을 쥔다 */
  async function recordRows({file, record, name}, scope) {
    try { await io.lstat(file); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
    const dir = path.dirname(file);
    await inPlace(dir);
    await withFileLock(path.join(dir, record.lock), async () => {
      const doc = JSON.parse(await io.readFile(file, 'utf8')), rows = doc?.[record.list];
      if (!Array.isArray(rows)) throw Object.assign(new Error('BROKEN'), {code: 'BROKEN'});
      const kept = rows.filter(r => !(r?.[record.member] === name && (scope.compartment == null || !record.compartment || r[record.compartment] === scope.compartment)));
      if (kept.length !== rows.length) await atomicWriteFile(file, JSON.stringify({...doc, [record.list]: kept}, null, 2) + '\n', {mode: 0o600, rootBoundary: dir});
    }, {rootBoundary: dir});
  }
  async function runFolders({row, file: dir, tag}, seq, out) {
    let unknown = 0;
    for (const entry of await list(dir)) {
      if (ASIDE.test(entry.name)) continue;
      const file = path.join(dir, entry.name);
      if (row.split === 'none') { await removeUnit(file, seq, out); continue; }
      if (RUN_DIR.exec(entry.name)?.[1] === tag) await removeUnit(file, seq, out);
      else if (OLD_RUN.test(entry.name)) unknown++; // 회원을 적지 않던 옛 판의 실행 폴더. 다른 회원의 것일 수 있어 지우지 않고 알린다
    }
    if (unknown) out.failed.push({path: row.root, code: 'OWNER_UNKNOWN'});
  }
  /* keep: 이번에는 저장된 것을 남겨 둘 제품 */
  async function wipeRoots(scope, seq, keep = new Set()) {
    const out = {removed: 0, later: 0, failed: []}, plan = targets(userData, scope, seeds);
    for (const rows of [plan.folder, plan.owner, plan.records]) for (let i = rows.length - 1; i >= 0; i--) if (keep.has(rows[i].row.product)) rows.splice(i, 1);
    const each = async (item, work) => { try { await work(); } catch (error) { out.failed.push({path: path.relative(userData, item.file), code: codeOf(error)}); } };
    for (const item of plan.folder) await each(item, async () => {
      if (item.prefix) { for (const entry of await list(item.file)) if (mine(entry.name, item.prefix)) await removeUnit(path.join(item.file, entry.name), seq, out); return; }
      if (item.children) { for (const entry of await list(item.file)) if (!item.row.except.includes(entry.name.toLowerCase()) && !ASIDE.test(entry.name)) await removeUnit(path.join(item.file, entry.name), seq, out); return; }
      await removeUnit(item.file, seq, out);
    });
    for (const item of plan.owner) await each(item, () => ownerFiles(item, scope.member, seq, out));
    for (const item of plan.records) await each(item, () => (item.record ? recordRows(item, scope) : runFolders(item, seq, out)));
    return out;
  }

  /* ── 한 번의 삭제 ── */
  // 제품이 지우기를 시작하기 전에 거절한 답(확인 열쇠가 지났거나 값이 틀림). 이때는 자료가 그대로라 돌던 일도 그대로 둔다
  const UNTOUCHED = /^(?:[A-Z]+_CONFIRM_TOKEN_INVALID|VALUE)$/;
  const inScope = (service, scope) => {
    if (scope.product != null && service.product !== scope.product) return false;
    const held = Array.isArray(service.compartments) && service.compartments.length ? service.compartments : null;
    return scope.compartment == null || !held || held.includes(scope.compartment);
  };

  /* force: 앱 밖에 남긴 파일의 안내를 읽지 못한 기능까지 지우라고 사람이 골랐다 */
  async function run(kind, scope, work = null, force = false) {
    const target = {member: scope.member, compartment: scope.compartment, product: scope.product};
    const caller = guard.current();
    if (guard.deleting(target)) return {ok: false, code: 'DATA_DELETING'};
    const held = guard.beginWipe(target); // 1
    // 서비스가 하던 일을 거두며 「멈춤」 따위를 적으려 해도 지우는 자리에는 쓰지 못하게, 비우기는 올리기 전의 값으로 돈다
    const clearing = {...held.context, wiping: false, seq: held.seq - 1};
    const result = {ok: true, kind, scope: target, removed: 0, later: 0, failed: [], blocked: [], preserved: [], unreadable: [], writes: 0, processes: 0, leftovers: null};
    let answer, untouched = false, stuck = null;
    try {
      await guard.run(held.context, async () => {
        const reload = kind !== 'product';
        try { await guard.run(clearing, () => hooks.invalidate?.(target)); } catch (error) { result.failed.push({step: 'invalidate', code: codeOf(error)}); } // 2
        if (reload) { try { await call('reload'); } catch (error) { result.failed.push({step: 'reload', code: codeOf(error)}); } }
        if (work) {
          // 제품의 자기 지우기는 그 제품이 자기 RAM과 저장을 함께 지운다
          try { answer = await work(target); untouched = UNTOUCHED.test(answer?.code || ''); if (untouched) { held.undo(); held.unlock(); } if (Array.isArray(answer?.preserved)) result.preserved = answer.preserved; if (answer?.unreadable) result.unreadable.push(scope.product); if (answer?.ok === false && !untouched) result.failed.push({product: scope.product, code: codeOf(answer)}); } catch (error) { result.failed.push({product: scope.product, code: codeOf(error)}); throw error; }
        } else {
          let found = [];
          try { found = services() || []; } catch (error) { result.failed.push({step: 'services', code: codeOf(error)}); }
          found = found.filter(service => inScope(service, target));
          const keep = new Set();
          await Promise.all(found.map(async service => { // 3
            try { await guard.run(clearing, () => within(() => service.wipeVolatile?.(target), service.timeoutMs ?? time.service)); } catch (error) {
              // 앱 밖에 남긴 파일의 자리를 다 옮겨 적지 못했다(시간 상한에 걸린 것도 같다). 그 자리를 아는 것은 저장된 기록뿐이라 이번에는 지우지 않고 알린다.
              // 다음번에는 사람이 그래도 지울지 고른다. 읽지 못하는 기록 때문에 자기 자료를 끝내 못 지우는 일이 없다
              if (service.notices) {
                if (!force) { keep.add(service.product); result.failed.push({product: service.product, code: 'NOTICES_UNREAD'}); return; }
                result.unreadable.push(service.product);
                if (error?.code === 'NOTICES_UNREAD') return;
              }
              result.failed.push({product: service.product, code: codeOf(error)});
              result.blocked.push(service.product);
              try { call('blockProduct', service.product); } catch { /* 막지 못해도 나머지는 지운다 */ }
            }
          }));
          Object.assign(result, await guard.quiesce(target, time.quiesce));
          try { // 4. 여기서 던져도 아래 wipeStored는 부른다. 비우기에서 막아 둔 것을 서비스가 거기서 푼다
            const stored = await wipeRoots(target, held.seq, keep);
            result.removed = stored.removed; result.later = stored.later; result.failed.push(...stored.failed);
          } catch (error) { result.failed.push({step: 'stored', code: codeOf(error)}); }
          for (const service of found) {
            if (typeof service.wipeStored !== 'function') continue;
            // 앱 밖에 남긴 파일이 있으면 서비스가 여기서 지금 디스크와 대조해 돌려준다. 결과 알림이 그 자리를 보인다
            try { const end = await within(() => service.wipeStored(target), service.timeoutMs ?? time.service); if (Array.isArray(end?.preserved)) result.preserved.push(...end.preserved); if (end?.unreadable && !result.unreadable.includes(service.product)) result.unreadable.push(service.product); } catch (error) { result.failed.push({product: service.product, code: codeOf(error)}); }
          }
          if (target.compartment == null || target.compartment === 'company') result.leftovers = await oldMailRuns();
        }
        // 5. 옛 페이지가 사라진 것을 확인해야 푼다. 확인하지 못하면 알리되, 사라질 때까지 잠근 채 둔다
        if (reload) {
          const shown = Promise.resolve().then(() => call('reloaded', time.reload));
          try { await within(() => shown, time.reload); } catch (error) {
            result.failed.push({step: 'reload', code: codeOf(error)});
            stuck = error?.released ?? shown.then(() => {}, late => late?.released);
          }
        }
      });
      // 손대지 않고 거절한 지우기는 돌던 일을 기다리지도 끝내지도 않는다
      if (work && !untouched) Object.assign(result, await guard.quiesce(target, time.quiesce));
    } finally {
      if (stuck) void stuck.then(() => held.unlock()); else held.unlock();
      // 부른 호출은 지우기 전의 세대를 들고 있다. 감싸개가 일을 마친 뒤 다시 대조할 때 자기 삭제를 실패로 보지 않게 한다
      if (!untouched) held.settle(caller);
      result.ok = !result.failed.length;
      if (!result.ok) result.code = 'WIPE_INCOMPLETE';
      // 사람이 알림 창을 닫을 때까지 기다리지 않는다. 알림 창을 못 띄워도 결과는 돌려준다
      // 손대지 않고 거절한 것은 지우기 결과가 아니라 제품의 답이 화면에 보인다
      if (!untouched) void Promise.resolve().then(() => call('notify', result)).catch(() => {});
    }
    return work ? answer : result;
  }
  /* 누구의 것인지 적혀 있지 않다. 폴더마다의 이름은 싣지 않고 있는 곳과 개수만 알린다 */
  async function oldMailRuns() {
    try { const dir = tmpdir(), count = (await list(dir)).filter(e => e.isDirectory() && e.name.startsWith(MAIL_RUN)).length; return count ? {dir, prefix: MAIL_RUN, count} : null; } catch { return null; }
  }
  const checkMember = member => { if (typeof member !== 'string' || !member || member.length > 200 || /[\\/\0]|^\.{1,2}$/.test(member)) throw Object.assign(new Error('VALUE'), {code: 'VALUE'}); return member; };
  const checkCompartment = compartment => { if (!COMPARTMENTS.includes(compartment)) throw Object.assign(new Error('VALUE'), {code: 'VALUE'}); return compartment; };
  async function confirmed(kind, scope) {
    const answer = typeof hooks.confirm === 'function' ? await hooks.confirm(kind, scope) : true;
    if (!answer) return {ok: false, code: 'CANCELLED'};
    return run(kind, scope, null, answer === 'force');
  }

  return {
    /* 이 PC의 그 회원 자료 모두 */
    member: async member => confirmed('member', {member: checkMember(member), compartment: null, product: null}),
    /* 그 회원의 칸 하나 */
    compartment: async (member, compartment) => confirmed('compartment', {member: checkMember(member), compartment: checkCompartment(compartment), product: null}),
    /* 치프와 숏폼의 자기 지우기. work가 그 제품의 지우기를 하고, 그 답을 그대로 돌려준다. compartment를 비우면 그 제품의 모든 칸이다 */
    product: async ({member, compartment = null, product}, work) => {
      if (typeof product !== 'string' || !product || typeof work !== 'function') throw Object.assign(new Error('VALUE'), {code: 'VALUE'});
      return run('product', {member: checkMember(member), compartment: compartment == null ? null : checkCompartment(compartment), product}, work);
    },
    /* 저장된 것만 지운다(4번만). 서비스 인스턴스와 잠금 없이 돈다 */
    storedOnly: async ({member, compartment = null, product = null}) => {
      const scope = {member: checkMember(member), compartment: compartment == null ? null : checkCompartment(compartment), product};
      if (guard.deleting(scope)) return {ok: false, code: 'DATA_DELETING'};
      const held = guard.beginWipe(scope);
      try { const out = await guard.run(held.context, () => wipeRoots(scope, held.seq)); return {ok: !out.failed.length, ...out}; } finally { held.unlock(); }
    },
    /* 앱을 켤 때: 이름까지 바꾸고 꺼진 것을 마저 지운다. 원래 자리는 다시 지우지 않으므로 그사이 새로 만든 자료는 남는다 */
    sweep: async () => {
      const out = {removed: 0, failed: []};
      const clear = async dir => {
        let entries;
        try { entries = await list(dir); } catch { return []; }
        for (const entry of entries) {
          if (!ASIDE.test(entry.name)) continue;
          try { await io.rm(path.join(dir, entry.name), {recursive: true, force: true, maxRetries: 3, retryDelay: 60}); out.removed++; } catch (error) { out.failed.push({path: path.relative(userData, path.join(dir, entry.name)), code: codeOf(error)}); }
        }
        return entries.filter(e => e.isDirectory() && !e.isSymbolicLink() && !ASIDE.test(e.name)).map(e => path.join(dir, e.name));
      };
      for (const {dir, depth, inside} of parents(userData)) {
        try { await inPlace(dir); } catch { continue; }
        const below = await clear(dir);
        if (depth) for (const folder of below) { await clear(folder); for (const leaf of inside) await clear(path.join(folder, leaf)); }
      }
      return out;
    },
  };
}

module.exports = {createDataWipe, DELETING, NO_COMPARTMENT};
