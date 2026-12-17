'use strict';
/*
 * 개발부의 「안 쓰는 코드 정리」를 사무실 기능 틀에 잇는다(하네스_비우기_설계.md).
 * - 폴더는 부서 폴더나 본체의 폴더 고르기 창(ctx.chooseFolder)으로만 정한다. 화면은 경로를 보내지 않고 폴더 이름만 받는다.
 * - 검증 명령은 정해진 몇 가지(아래 CHECKS)에서 고른다. 화면이 실행 파일이나 인자를 보내지 못한다.
 * - 검증은 임시 사본에서만 지우고 돌린다(verifyCleanup). 원본 파일은 절대 지우지 않는다. 통과한 삭제 패치와 복구 JSON은 저장 창(ctx.saveFile)으로 내보낸다.
 * - 마지막 찾기 · 검증 결과는 메모리에만(회원/부서) 둔다. 고른 폴더 이름만 list.json에 남겨 부서 이름을 바꿔도 줄이 선다.
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const {scanProject} = require('./harness-clean-scan.cjs');
const {verifyCleanup} = require('./harness-clean-verify.cjs');

const id = 'harness-clean';
const fail = code => Object.assign(new Error(code), {code});
const CHECKS = Object.freeze({
  'npm-test': {file: 'npm', args: ['test']},
  'npm-build': {file: 'npm', args: ['run', 'build']},
  'npm-lint': {file: 'npm', args: ['run', 'lint']},
  'node-test': {file: 'node', args: ['--test']},
});
const MAX_SHOWN = 500;
const memory = new Map(); // member/dept -> {root, report, verified}
const busy = new Set();
const keyOf = ctx => ctx.member + '/' + ctx.dept.id;
const files = ctx => ctx.store.dir(ctx.member, id, ctx.dept.id);
function only(args, keys) { if (Object.keys(args).some(k => !keys.includes(k))) throw fail('VALUE'); }
const relative = p => typeof p === 'string' && p.length <= 1024 && !path.isAbsolute(p) && !/^[A-Za-z]:/.test(p) &&
  !p.split(/[\\/]/).some(part => part === '..') && !/[\u0000-\u001f]/.test(p);

// 화면이 폴더가 바뀐 것을 알아보는 표(B2-P1-2). 경로는 보내지 않고 지문의 앞 16자만 보낸다
const rootIdOf = root => createHash('sha256').update(path.resolve(root).toLowerCase()).digest('hex').slice(0, 16);
const samePaths = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i]);

/* 저장 경로 확인(P0-2): 파일 자리가 심볼릭 링크 · 리파스 포인트이거나 일반 파일이 아니면 거부하고,
   부모 폴더의 실제 경로가 손님이 저장 창에서 고른 폴더와 같아야 한다. 고른 폴더 밖의 파일을 덮지 않는다 */
async function checkTarget(file, folderReal) {
  let st = null;
  try { st = await fs.lstat(file); } catch (e) { if (e.code !== 'ENOENT') throw fail('UNSAFE_PATH'); }
  if (st && (st.isSymbolicLink() || !st.isFile())) throw fail('UNSAFE_PATH');
  let parent;
  try { parent = await fs.realpath(path.dirname(file)); } catch { throw fail('UNSAFE_PATH'); }
  if (process.platform === 'win32' ? parent.toLowerCase() !== folderReal.toLowerCase() : parent !== folderReal) throw fail('UNSAFE_PATH');
}
/* 원자적 쓰기: 같은 폴더의 새 임시 파일(wx: 이미 있으면 실패, 링크를 따라가지 않는다)에 쓰고 이름을 바꿔 넣는다.
   기다림이 있는 경로 · 링크 · 부모 폴더 확인을 모두 마친 뒤, 이름 바꾸기 바로 앞(기다림 없이)과 끝난 직후에 before()를 다시 본다.
   앞에서 거짓이면 쓰지 않고, 끝난 뒤 거짓이면 방금 넣은 파일을 거두고 AUTH_CHANGED로 멈춘다(R2A-P0-3).
   임시 파일 쓰기가 반쯤 실패해도 임시 파일은 남지 않는다(R2A-P2-2). 돌려주는 것은 넣은 파일의 장치 · 번호다 */
async function atomicWrite(file, data, folderReal, before, {undo} = {}) {
  await checkTarget(file, folderReal);
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + randomUUID() + '.tmp');
  let placed = false;
  try {
    await fs.writeFile(tmp, data, {mode: 0o600, flag: 'wx'});
    await checkTarget(file, folderReal);
    const tmpStat = await fs.lstat(tmp);
    if (tmpStat.isSymbolicLink() || !tmpStat.isFile()) throw fail('UNSAFE_PATH');
    if (!before()) throw fail('AUTH_CHANGED');
    await fs.rename(tmp, file);
    placed = true;
    const stamp = {dev: tmpStat.dev, ino: tmpStat.ino};
    if (!before()) {
      if (undo) await undo(stamp).catch(() => {});
      else await safeRemove(file, folderReal, stamp).catch(() => {});
      throw fail('AUTH_CHANGED');
    }
    return stamp;
  } catch (e) {
    if (!placed) await fs.rm(tmp, {force: true}).catch(() => {});
    throw e;
  }
}
/* 실패 정리용 지우기(R2A-P0-4): 부모 폴더의 실제 경로가 처음 확인한 폴더와 같고, 자리가 링크가 아닌 일반 파일이며,
   이번 호출이 넣은 바로 그 파일(같은 장치 · 번호)일 때만 지운다. 정션으로 바뀐 폴더를 따라가 남의 파일을 지우지 않는다 */
async function safeRemove(file, folderReal, stamp) {
  let parent;
  try { parent = await fs.realpath(path.dirname(file)); } catch { return false; }
  if (process.platform === 'win32' ? parent.toLowerCase() !== folderReal.toLowerCase() : parent !== folderReal) return false;
  let st;
  try { st = await fs.lstat(file); } catch { return false; }
  if (st.isSymbolicLink() || !st.isFile()) return false;
  if (!stamp || st.dev !== stamp.dev || st.ino !== stamp.ino) return false;
  await fs.rm(file, {force: true});
  return true;
}
/* 되돌리기(3차 P0-1 · P1-1): 이번 호출이 넣은 바로 그 파일(같은 부모 폴더 · 링크 아님 · 같은 장치 · 번호)일 때만,
   쓰기 전에 없던 자리면 지우고 있던 자리면 쓰기 전 원래 바이트로 돌려놓는다. 그사이 다른 프로그램이 바꾼 파일은 건드리지 않는다 */
async function restoreBytes(file, folderReal, stamp, previous) {
  if (previous === null || previous === undefined) return safeRemove(file, folderReal, stamp);
  let parent;
  try { parent = await fs.realpath(path.dirname(file)); } catch { return false; }
  if (process.platform === 'win32' ? parent.toLowerCase() !== folderReal.toLowerCase() : parent !== folderReal) return false;
  let st;
  try { st = await fs.lstat(file); } catch { return false; }
  if (st.isSymbolicLink() || !st.isFile() || !stamp || st.dev !== stamp.dev || st.ino !== stamp.ino) return false;
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + randomUUID() + '.undo.tmp');
  try { await fs.writeFile(tmp, previous, {mode: 0o600, flag: 'wx'}); await fs.rename(tmp, file); }
  catch (e) { await fs.rm(tmp, {force: true}).catch(() => {}); throw e; }
  return true;
}

// 우리가 쓰는 복구 JSON의 표식(R2A-P0-5). 옆에 같은 이름 파일이 있으면 이 표식과 꼴이 정확히 맞을 때만 덮는다
const ROLLBACK_KIND = 'solio-harness-clean-rollback';
const ROLLBACK_GENERATOR = 'solio-harness-clean';
const HEX64 = /^[a-f0-9]{64}$/;
function ourRollback(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (value.kind !== ROLLBACK_KIND || value.generator !== ROLLBACK_GENERATOR || value.version !== 1) return false;
  if (typeof value.patchSha256 !== 'string' || !HEX64.test(value.patchSha256)) return false;
  return Array.isArray(value.files) && value.files.length > 0 && value.files.length <= 200 && value.files.every(f => f && typeof f === 'object' && !Array.isArray(f) &&
    relative(f.path) && typeof f.sha256 === 'string' && HEX64.test(f.sha256) && f.expected === 'absent' && f.encoding === 'base64' && typeof f.content === 'string');
}

function summary(report) {
  const counts = {};
  for (const f of report.files) counts[f.category] = (counts[f.category] || 0) + 1;
  return {counts, orphans: report.files.filter(f => f.category === 'orphan').slice(0, MAX_SHOWN)
    .map(f => ({path: f.path, sha256: f.sha256, evidence: (f.evidence || []).slice(0, 3).map(e => ({path: e.path, line: e.line, reason: e.reason}))})),
  uncertainties: report.uncertainties.length, issues: report.issues.length};
}

async function snapshot(ctx) {
  const saved = await ctx.store.readJson(path.join(files(ctx), 'list.json'), {missing: null});
  const held = memory.get(keyOf(ctx));
  return {folderName: held ? path.basename(held.root) : typeof saved?.folderName === 'string' ? saved.folderName : null,
    source: saved?.source === 'choose' ? 'choose' : 'department', checks: Object.keys(CHECKS), busy: busy.has(keyOf(ctx)),
    rootId: held ? rootIdOf(held.root) : null,
    scan: held?.report ? summary(held.report) : null,
    verified: held?.verified ? {passed: true, files: held.verified.rollback.files.length, paths: [...held.verified.paths], checks: [...held.verified.checks], rootId: held.verified.rootId, at: held.verified.at} : null,
    canChoose: typeof ctx.chooseFolder === 'function', canSave: typeof ctx.saveFile === 'function'};
}

async function act(ctx) {
  const {action, args: a = {}} = ctx;
  const key = keyOf(ctx);
  if (action === 'scan') {
    only(a, ['source']);
    const source = a.source ?? 'department';
    if (!['department', 'choose'].includes(source)) throw fail('VALUE');
    let root;
    if (source === 'choose') {
      if (typeof ctx.chooseFolder !== 'function') throw fail('NOT_AVAILABLE');
      root = await ctx.chooseFolder();
      if (!root) return {ok: false, code: 'CANCELLED'};
    } else root = ctx.dept.folder;
    if (typeof root !== 'string' || !path.isAbsolute(root)) throw fail('FOLDER');
    if (!ctx.current()) throw fail('AUTH_CHANGED');
    if (busy.has(key)) throw fail('BUSY');
    busy.add(key);
    try {
      let report;
      try { report = scanProject(root); } catch { throw fail('SCAN_FAILED'); }
      if (!ctx.current()) throw fail('AUTH_CHANGED');
      memory.set(key, {root, report, verified: null});
      await ctx.store.line(ctx.member, () => ctx.store.writeJson(files(ctx), 'list.json', {source, folderName: path.basename(root), at: (ctx.now || Date.now)()}, ctx.current));
      return {ok: true, folderName: path.basename(root), rootId: rootIdOf(root), ...summary(report)};
    } finally { busy.delete(key); }
  }
  if (action === 'verify') {
    only(a, ['paths', 'checks']);
    const held = memory.get(key);
    if (!held?.report) throw fail('SCAN_FIRST');
    if (!Array.isArray(a.paths) || !a.paths.length || a.paths.length > 200 || !a.paths.every(relative) || new Set(a.paths).size !== a.paths.length) throw fail('VALUE');
    if (!Array.isArray(a.checks) || !a.checks.length || a.checks.length > 4 || !a.checks.every(c => Object.hasOwn(CHECKS, c))) throw fail('VALUE');
    // 고른 파일은 마지막 찾기에서 「고아」로 본 것이어야 한다. 그때의 지문으로 승인한다
    const orphans = new Map(held.report.files.filter(f => f.category === 'orphan').map(f => [f.path, f]));
    if (!a.paths.every(p => orphans.has(p))) throw fail('NOT_ORPHAN');
    if (busy.has(key)) throw fail('BUSY');
    busy.add(key);
    try {
      const result = await (ctx.verifyCleanup || verifyCleanup)(held.root, {approved: a.paths.map(p => ({path: p, sha256: orphans.get(p).sha256})),
        commands: a.checks.map(c => ({file: CHECKS[c].file, args: [...CHECKS[c].args]}))});
      if (!ctx.current()) throw fail('AUTH_CHANGED');
      // 검증한 결과는 불변 복제로 둔다(P1-6). 저장할 때 이 묶음만 쓴다
      // 검증 중 다시 찾기로 폴더 · 결과가 바뀌었으면 이 검증은 버린다
      if (memory.get(key) !== held) return {ok: false, code: 'VERIFY_STALE'};
      const rootId = rootIdOf(held.root);
      held.verified = result.passed ? Object.freeze({patch: String(result.patch),
        rollback: {kind: ROLLBACK_KIND, generator: ROLLBACK_GENERATOR, ...structuredClone(result.rollback)},
        paths: Object.freeze([...a.paths]), checks: Object.freeze([...a.checks]), rootId, at: (ctx.now || Date.now)()}) : null;
      // 명령 출력과 임시 경로는 화면으로 보내지 않는다. 단계 · 차례 · 통과만 보인다
      return {ok: true, passed: result.passed === true, reason: result.passed ? null : 'VERIFY_FAILED',
        checks: (result.checks || []).map(c => ({phase: c.phase, index: c.index, passed: c.passed === true})),
        files: result.passed ? result.rollback.files.length : 0, paths: result.passed ? [...a.paths] : [], rootId};
    } finally { busy.delete(key); }
  }
  if (action === 'save-patch') {
    only(a, ['paths', 'rootId']);
    const held = memory.get(key);
    const verified = held?.verified;
    if (!verified) throw fail('VERIFY_FIRST');
    // 화면이 검증했다고 믿는 폴더(rootId)와 파일 목록(paths)이 본체가 검증한 것과 정확히 같아야 한다. 둘 다 반드시 보낸다(R2A-P1-4)
    if (!Array.isArray(a.paths) || !a.paths.length || a.paths.length > 200 || !a.paths.every(relative) ||
        typeof a.rootId !== 'string' || !/^[a-f0-9]{16}$/.test(a.rootId)) return {ok: false, code: 'VERIFY_STALE'};
    if (a.rootId !== verified.rootId || a.rootId !== rootIdOf(held.root) || !samePaths(a.paths, verified.paths)) return {ok: false, code: 'VERIFY_STALE'};
    if (typeof ctx.saveFile !== 'function') throw fail('NOT_AVAILABLE');
    // 같은 회원 · 부서의 저장 둘, 또는 저장과 검증이 겹치지 않게 한 줄로 세운다(R2A-P0-6)
    if (busy.has(key)) throw fail('BUSY');
    busy.add(key);
    try {
      const target = await ctx.saveFile({defaultName: 'unused-code-cleanup.patch', filters: [{name: '패치', extensions: ['patch']}]});
      // 저장 창이 열린 동안 계정이 바뀌었으면 아무것도 쓰지 않는다(P0-3)
      if (!ctx.current()) throw fail('AUTH_CHANGED');
      if (!target) return {ok: false, code: 'CANCELLED'};
      if (typeof target !== 'string' || !path.isAbsolute(target)) throw fail('VALUE');
      if (memory.get(key)?.verified !== verified) return {ok: false, code: 'VERIFY_STALE'};
      const rollback = target.replace(/\.patch$/i, '') + '.rollback.json';
      let folderReal;
      try { folderReal = await fs.realpath(path.dirname(target)); } catch { throw fail('UNSAFE_PATH'); }
      await checkTarget(target, folderReal);
      await checkTarget(rollback, folderReal);
      // 옆에 둘 복구 JSON은 없거나, 우리 표식과 꼴이 정확히 맞는 앞선 복구 JSON일 때만 덮는다. 링크는 위에서 거부했다
      let previous = null, existing = null, previousPatch = null;
      try { previous = await fs.readFile(rollback, 'utf8'); existing = JSON.parse(previous); }
      catch (e) { if (e.code !== 'ENOENT') existing = false; else previous = null; }
      // 덮어쓸 패치 자리에 이미 파일이 있으면 그 바이트를 기억해 둔다. 이름 바꾸기 뒤 계정이 바뀌면 원래대로 돌린다(3차 P0-1)
      try { previousPatch = await fs.readFile(target); }
      catch (e) { if (e.code !== 'ENOENT') throw fail('UNSAFE_PATH'); previousPatch = null; }
      if (!ctx.current()) throw fail('AUTH_CHANGED');
      if (previous !== null && !ourRollback(existing)) return {ok: false, code: 'ROLLBACK_EXISTS'};
      // 복구 JSON을 먼저 원자적으로 쓰고, 패치 쓰기가 실패하면 복구 JSON을 이전 상태로 되돌린다. 반쪽만 남지 않는다
      // 되돌릴 때는 우리가 방금 넣은 복구 JSON(같은 장치 · 번호)일 때만 예전 JSON으로 돌린다(3차 P1-1)
      const restoreRollback = stamp => restoreBytes(rollback, folderReal, stamp, previous);
      const rollbackStamp = await atomicWrite(rollback, JSON.stringify(verified.rollback, null, 2), folderReal, ctx.current, {undo: restoreRollback});
      try { await atomicWrite(target, verified.patch, folderReal, ctx.current, {undo: stamp => restoreBytes(target, folderReal, stamp, previousPatch)}); }
      catch (e) { await restoreRollback(rollbackStamp).catch(() => {}); throw e; }
      return {ok: true, name: path.basename(target), rollbackName: path.basename(rollback)};
    } finally { busy.delete(key); }
  }
  throw fail('VALUE');
}

async function run() { throw fail('PROVIDER'); }

/* 계정이 바뀌면 지금 회원의 결과만 남긴다(로그아웃이면 모두 비운다). main의 publishAuthState가 부른다 */
function keepOnly(member) { for (const key of [...memory.keys()]) if (typeof member !== 'string' || !key.startsWith(member + '/')) memory.delete(key); }

module.exports = {id, name: '안 쓰는 코드 정리', tier: 'free', attach: dept => dept?.name === '개발부', snapshot, act, run, CHECKS, keepOnly, ourRollback, ROLLBACK_KIND};
