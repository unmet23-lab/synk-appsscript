'use strict';
// 솔리오 유료 3(12-04): 직원 특징 — 직원에게 실제로 적용되는 규칙과 부서 폴더의 CLAUDE.md · AGENTS.md를 보고 직접 고친다.
// - 회원은 getAuthState()에서만 읽는다. 본체가 넘긴 계정 묶음은 지금 로그인과 같은지만 본다.
// - 부서 목록과 역할 · 금지 사항은 사무실 저장소(office-store)의 한 줄 차례로 읽고 쓴다. 이름 · 폴더 · 다른 칸은 그대로 둔다.
// - MD 파일은 부서 폴더 바로 아래의 CLAUDE.md와 AGENTS.md 둘만 다룬다. 부서 폴더와 파일의 심볼릭 링크 · 정션 · 하드 링크를 거부하고,
//   연 파일에서만 글을 읽고 그 파일의 실제 자리가 부서 폴더 바로 아래여야 한다. 화면에는 절대 경로 대신 이름과 폴더 지문(folderToken)만 넘긴다.
// - 저장은 화면이 본 SHA-256(과 폴더 지문)이 지금과 같을 때만 한다(CONFLICT). 마지막 확인과 바꿔 넣기 사이에 기다림이 없어
//   계정 전환이나 이 프로그램의 다른 일이 끼어들지 못한다. 바꿔 넣은 뒤에 되돌리는 일은 없다(남의 편집을 덮지 않는다).
// - UTF-8이 아닌 파일은 보여 주지도 고치지도 않는다(ENCODING_UNSUPPORTED).
const fs = require('./write-guard.cjs').fs;
const path = require('node:path');
const crypto = require('node:crypto');
const {fail, CONTROL, hasSecret, createLogin, createLine, sha256, fsp,
  CREATE_FLAGS, READ_FLAGS, syncOf, sameKey, sameFile, readRegular, readRegularSync} = require('./solio-member-file.cjs');
const {cleanProhibitions, MAX_PROHIBITIONS, PROHIBITION_MAX} = require('./office-store.cjs');

const MD_FILES = Object.freeze(['CLAUDE.md', 'AGENTS.md']);
const MD_MAX = 64 * 1024;
const ROLE_MAX = 1000;
const DEPT_ID = /^[A-Za-z0-9_-]{4,32}$/;
const SHA = /^[a-f0-9]{64}$/;
const ROLE_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁠-⁩﻿]/;
/* 화면에 넘기는 폴더 이름. 드라이브 · UNC 경로는 Windows 규칙으로, 빗금으로 시작하는 경로는 POSIX 규칙(역슬래시는 이름의 글자)으로 자른다 */
function nameOnly(p) {
  if (typeof p !== 'string' || !p) return '';
  const win = /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || (process.platform === 'win32' && !p.startsWith('/'));
  if (win && /^[A-Za-z]:[\\/]*$/.test(p)) return p.slice(0, 2); // 드라이브 루트는 D:처럼 보인다
  return win ? path.win32.basename(p.replace(/[\\/]+$/, '')) : path.posix.basename(p.replace(/\/+$/, ''));
}
/* 폴더까지 가는 길의 각 자리(폴더 자신 포함). 드라이브 · UNC 공유 루트 자신이면 그 루트 하나다. Linux · macOS의 맨 위 자리(/var, /home 등)는 관리자만 바꿀 수 있어 시스템 링크를 허용한다 */
function segmentsOf(folder, p = path) {
  const full = p.resolve(folder), root = p.parse(full).root, parts = full.slice(root.length).split(p.sep).filter(Boolean);
  if (!parts.length) return [root];
  return parts.map((_, i) => p.join(root, ...parts.slice(0, i + 1))).slice(process.platform === 'win32' || parts.length < 2 ? 0 : 1);
}
/* UTF-8 글. 아니면 null. 앞의 BOM은 글자로 남겨 저장해도 그대로다 */
function utf8Text(bytes) {
  try { return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes); } catch { return null; }
}
/* 폴더의 실제 자리를 한 꼴로. UNC 공유 루트는 끝 빗금이 있고 없음이 갈려 path.resolve로 맞춘다 */
const canon = real => path.resolve(real);
/* 임시 파일에 옮길 권한. 원래 파일의 그룹이 지금 프로세스의 그룹과 다르면 새 파일의 그룹도 달라지므로 그룹 비트를 옮기지 않는다 */
function modeToKeep(prevMode, prevGid, gid) {
  const mode = Number(prevMode) & 0o777;
  return gid !== null && Number(prevGid) !== gid ? mode & 0o607 : mode;
}
const emptyView = fileName => ({fileName, exists: false, readable: false, content: null, sha256: null, bytes: 0, updatedAt: null, symlinkBlocked: false, tooLarge: false, encodingBlocked: false});
/* 부서 역할과 금지 사항의 현재 내용 지문. 커뮤니티 가져오기 등이 미리 보기 뒤 바뀐 규칙을 덮지 않도록 저장 시점에 대조한다 */
function rulesHashOf(dept) {
  const role = typeof dept?.role === 'string' ? dept.role : '';
  const prohibitions = Array.isArray(dept?.prohibitions) ? dept.prohibitions.filter(x => typeof x === 'string').slice(0, MAX_PROHIBITIONS) : [];
  return sha256(JSON.stringify({role, prohibitions}));
}

function createOfficeEmployeeRules({getAuthState, officeStore, solioUserPrefs = null, fsImpl = fsp, onChanged = () => {}} = {}) {
  if (!officeStore || typeof officeStore.read !== 'function' || typeof officeStore.saveDepartment !== 'function') throw new TypeError('officeStore is required');
  const {login, same, matches} = createLogin(getAuthState);
  const line = createLine();
  let epoch = 0; // accountChanged()마다 오른다. 그 전에 시작한 저장은 파일을 바꾸지 못한다
  const changed = () => { try { onChanged(); } catch {} };
  const heldAccount = held => ({synk_user_id: held.id, sessionGeneration: held.generation});

  /* 요청의 로그인 묶음. 지금 로그인이 없거나 본체가 넘긴 묶음과 다르면 코드 */
  function begin(account) {
    const held = login();
    if (!held) return {code: 'SIGN_IN_REQUIRED'};
    if (!matches(held, account)) return {code: 'AUTH_CHANGED'};
    return {held};
  }
  async function departmentOf(held, departmentId) {
    const r = await officeStore.read(held.id, {account: heldAccount(held)});
    if (!same(held)) throw fail('AUTH_CHANGED');
    if (!r || r.ok === false) throw fail(r?.code === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : r?.code || 'NOT_AVAILABLE');
    const list = Array.isArray(r.data?.departments) ? r.data.departments : Array.isArray(r.departments) ? r.departments : [];
    const dept = list.find(d => d && d.id === departmentId);
    if (!dept) throw fail('NOT_FOUND');
    return dept;
  }
  /* 부서 폴더의 실제 자리. 폴더 자신이나 그 위의 폴더가 링크 · 정션이면 거부한다 */
  async function realFolder(held, folder) {
    if (typeof folder !== 'string' || !path.isAbsolute(folder)) throw fail('FOLDER');
    let st;
    for (const at of segmentsOf(folder)) {
      try { st = await fsImpl.lstat(at, {bigint: true}); } catch { throw fail('FOLDER'); }
      if (!same(held)) throw fail('AUTH_CHANGED');
      if (st.isSymbolicLink()) throw fail('SYMLINK');
    }
    if (!st || !st.isDirectory()) throw fail('FOLDER');
    let real;
    try { real = canon(await fsImpl.realpath(folder)); } catch { throw fail('FOLDER'); }
    if (!same(held)) throw fail('AUTH_CHANGED');
    return {real, stat: st, token: sha256(real)};
  }
  /* 바꿔 넣기 바로 앞: 등록한 폴더가 아까 본 바로 그 폴더인지(기다림 없이) */
  function folderUnchanged(folder, at) {
    const lstat = syncOf(fsImpl, 'lstatSync');
    let st, real;
    try {
      for (const seg of segmentsOf(folder)) { st = lstat(seg, {bigint: true}); if (st.isSymbolicLink()) throw fail('SYMLINK'); }
      real = canon(syncOf(fsImpl, 'realpathSync')(folder));
    } catch (e) { throw fail(e.code === 'SYMLINK' ? 'SYMLINK' : 'FOLDER'); }
    if (!st || !sameFile(st, at.stat) || sha256(real) !== at.token) throw fail('CONFLICT');
  }
  /* 부서 폴더 바로 아래 MD 하나를 살핀다. 내용은 64KB 안의 UTF-8 보통 파일일 때만 준다 */
  async function inspect(held, real, fileName) {
    const out = emptyView(fileName), file = path.join(real, fileName);
    let got;
    try { got = await readRegular(fsImpl, real, file, MD_MAX); } catch (e) {
      if (!same(held)) throw fail('AUTH_CHANGED');
      out.exists = true;
      out.symlinkBlocked = e.code === 'SYMLINK';
      out.tooLarge = e.code === 'TOO_LARGE';
      if (e.stat) { out.bytes = Number(e.stat.size); out.updatedAt = Number(e.stat.mtimeMs) || null; }
      return {view: out, bytes: null, error: e.code};
    }
    if (!same(held)) throw fail('AUTH_CHANGED');
    if (!got) return {view: out, bytes: null};
    out.exists = true;
    out.bytes = got.bytes.length;
    out.updatedAt = Number(got.stat.mtimeMs) || null;
    const text = utf8Text(got.bytes);
    if (text === null) { out.encodingBlocked = true; return {view: out, bytes: null, error: 'ENCODING_UNSUPPORTED'}; }
    out.readable = true;
    out.content = text;
    out.sha256 = sha256(got.bytes);
    return {view: out, bytes: got.bytes};
  }

  async function snapshot(account, departmentId) {
    if (typeof departmentId !== 'string' || !DEPT_ID.test(departmentId)) return {ok: false, code: 'VALUE'};
    const {held, code} = begin(account);
    if (!held) return {ok: false, code};
    try {
      const dept = await departmentOf(held, departmentId);
      let rules = null;
      if (solioUserPrefs && typeof solioUserPrefs.rulesFor === 'function') rules = await solioUserPrefs.rulesFor(heldAccount(held));
      if (!same(held)) return {ok: false, code: 'AUTH_CHANGED'};
      const {guidanceLines, REPORT_STYLES, PERMISSION_MODES, DEFAULTS} = require('./solio-user-prefs.cjs');
      const globalRules = rules?.ok ? {reportStyle: rules.reportStyle, permissionMode: rules.permissionMode, chosen: rules.chosen, guidanceLines: [...rules.guidanceLines]}
        : {reportStyle: DEFAULTS.reportStyle, permissionMode: DEFAULTS.permissionMode, chosen: false, guidanceLines: guidanceLines(DEFAULTS)};
      if (!REPORT_STYLES.includes(globalRules.reportStyle) || !PERMISSION_MODES.includes(globalRules.permissionMode)) throw fail('STORAGE');
      const prohibitions = Array.isArray(dept.prohibitions) ? dept.prohibitions.filter(x => typeof x === 'string').slice(0, MAX_PROHIBITIONS) : [];
      const department = {id: dept.id, name: String(dept.name || ''), tool: ['claude', 'codex'].includes(dept.tool) ? dept.tool : null,
        role: typeof dept.role === 'string' ? dept.role : '', prohibitions, kind: dept.kind === 'feature' ? 'feature' : 'folder', folderName: nameOnly(dept.folder)};
      let markdownFiles, folderState = 'ok', folderToken = null;
      try {
        const at = await realFolder(held, dept.folder);
        markdownFiles = [];
        for (const name of MD_FILES) markdownFiles.push((await inspect(held, at.real, name)).view);
        // 읽는 사이 폴더가 다른 곳으로 바뀌었으면 읽은 글을 넘기지 않는다
        if ((await realFolder(held, dept.folder)).token !== at.token) throw fail('FOLDER');
        folderToken = at.token;
      } catch (e) {
        if (e.code === 'AUTH_CHANGED') throw e;
        folderState = e.code === 'SYMLINK' ? 'symlink' : 'missing';
        markdownFiles = MD_FILES.map(fileName => ({...emptyView(fileName), symlinkBlocked: e.code === 'SYMLINK'}));
      }
      if (!same(held)) return {ok: false, code: 'AUTH_CHANGED'};
      const mdLine = markdownFiles.filter(f => f.readable).map(f => f.fileName);
      const effectiveOrder = [
        {step: 1, kind: 'global', title: '공통 보고 스타일과 실행 권한', applied: true, lines: [...globalRules.guidanceLines]},
        {step: 2, kind: 'department', title: '이 부서의 역할과 금지 사항', applied: !!department.role.trim() || prohibitions.length > 0,
          lines: [...(department.role.trim() ? [department.role.trim()] : []), ...prohibitions.map(p => '금지: ' + p)]},
        {step: 3, kind: 'markdown', title: '부서 폴더 지침 파일', applied: mdLine.length > 0, files: markdownFiles.map(f => ({fileName: f.fileName, exists: f.exists, readable: f.readable}))},
      ];
      return {ok: true, department, rulesSha256: rulesHashOf(department), globalRules, effectiveOrder, markdownFiles, folderState, folderToken};
    } catch (e) { return {ok: false, code: ['AUTH_CHANGED', 'NOT_FOUND', 'NOT_ALLOWED', 'SIGN_IN_REQUIRED'].includes(e.code) ? e.code : 'STORAGE'}; }
  }

  async function saveDepartmentRules(account, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !['departmentId', 'role', 'prohibitions', 'expectedRulesSha256'].includes(k))) return {ok: false, code: 'VALUE'};
    const {departmentId, expectedRulesSha256} = input;
    // 저장소 · 다리와 같은 글자 수로 세도록 NFC로 모은 뒤 본다
    const role = typeof input.role === 'string' ? input.role.normalize('NFC') : input.role;
    const prohibitions = Array.isArray(input.prohibitions) ? input.prohibitions.map(p => (typeof p === 'string' ? p.normalize('NFC') : p)) : input.prohibitions;
    if (typeof departmentId !== 'string' || !DEPT_ID.test(departmentId)) return {ok: false, code: 'VALUE'};
    if (expectedRulesSha256 !== undefined && !(typeof expectedRulesSha256 === 'string' && SHA.test(expectedRulesSha256))) return {ok: false, code: 'VALUE'};
    if (role !== undefined && role !== null && !(typeof role === 'string' && [...role].length <= ROLE_MAX && !ROLE_CONTROL.test(role))) return {ok: false, code: 'VALUE'};
    if (role === undefined && prohibitions === undefined) return {ok: false, code: 'VALUE'};
    let list;
    if (prohibitions !== undefined) {
      if (!Array.isArray(prohibitions) || prohibitions.length > MAX_PROHIBITIONS || prohibitions.some(p => typeof p !== 'string' || [...p].length > PROHIBITION_MAX || CONTROL.test(p))) return {ok: false, code: 'VALUE'};
      list = cleanProhibitions(prohibitions.filter(p => p.trim()));
      if (!list) return {ok: false, code: 'VALUE'};
    }
    if (hasSecret(role) || (list || []).some(hasSecret)) return {ok: false, code: 'SECRET_DETECTED'};
    const {held, code} = begin(account);
    if (!held) return {ok: false, code};
    try {
      const dept = await departmentOf(held, departmentId);
      if (expectedRulesSha256 && rulesHashOf(dept) !== expectedRulesSha256) return {ok: false, code: 'CONFLICT'};
      const patch = {id: departmentId};
      if (role !== undefined) patch.role = role === null || !role.trim() ? null : role;
      if (list !== undefined) patch.prohibitions = list;
      if (!same(held)) return {ok: false, code: 'AUTH_CHANGED'};
      const opts = {guard: () => same(held), account: heldAccount(held)};
      if (expectedRulesSha256) opts.expect = before => !!before && rulesHashOf(before) === expectedRulesSha256;
      const r = await officeStore.saveDepartment(held.id, patch, opts);
      if (!same(held)) return {ok: false, code: 'AUTH_CHANGED'};
      if (!r || r.ok === false) return {ok: false, code: r?.code || 'WRITE'};
      changed();
      const saved = (r.data?.departments || []).find(d => d.id === departmentId);
      const savedDept = {id: departmentId, role: typeof saved?.role === 'string' ? saved.role : '', prohibitions: Array.isArray(saved?.prohibitions) ? [...saved.prohibitions] : []};
      return {ok: true, department: savedDept, rulesSha256: rulesHashOf(savedDept)};
    } catch (e) { return {ok: false, code: ['AUTH_CHANGED', 'NOT_FOUND', 'NOT_ALLOWED', 'CONFLICT'].includes(e.code) ? e.code : 'STORAGE'}; }
  }

  async function saveMarkdown(account, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !['departmentId', 'fileName', 'content', 'expectedSha256', 'expectedFolderToken'].includes(k))) return {ok: false, code: 'VALUE'};
    const {departmentId, fileName, content, expectedSha256, expectedFolderToken} = input;
    if (typeof departmentId !== 'string' || !DEPT_ID.test(departmentId)) return {ok: false, code: 'VALUE'};
    if (typeof fileName !== 'string' || !MD_FILES.includes(fileName)) return {ok: false, code: 'VALUE'};
    if (typeof content !== 'string' || content.includes('\u0000')) return {ok: false, code: 'VALUE'};
    const bytes = Buffer.from(content, 'utf8');
    if (bytes.length > MD_MAX) return {ok: false, code: 'TOO_LARGE'};
    if (!(expectedSha256 === null || (typeof expectedSha256 === 'string' && SHA.test(expectedSha256)))) return {ok: false, code: 'VALUE'};
    if (typeof expectedFolderToken !== 'string' || !SHA.test(expectedFolderToken)) return {ok: false, code: 'VALUE'};
    if (hasSecret(content)) return {ok: false, code: 'SECRET_DETECTED'};
    const {held, code} = begin(account);
    if (!held) return {ok: false, code};
    const began = epoch;
    try {
      return await line(held.id + '/' + departmentId + '/' + fileName, () => writeMd(held, departmentId, fileName, bytes, expectedSha256, expectedFolderToken, began));
    } catch (e) { return {ok: false, code: ['AUTH_CHANGED', 'NOT_FOUND', 'NOT_ALLOWED', 'SYMLINK', 'FOLDER', 'CONFLICT', 'TOO_LARGE', 'ENCODING_UNSUPPORTED'].includes(e.code) ? e.code : 'WRITE'}; }
  }
  async function writeMd(held, departmentId, fileName, bytes, expected, expectedToken, began) {
    const dept = await departmentOf(held, departmentId);
    const at = await realFolder(held, dept.folder);
    if (expectedToken !== at.token) throw fail('CONFLICT');
    const target = path.join(at.real, fileName);
    const before = await inspect(held, at.real, fileName);
    if (before.error) throw fail(['SYMLINK', 'TOO_LARGE', 'ENCODING_UNSUPPORTED'].includes(before.error) ? before.error : before.error === 'VALUE' ? 'FOLDER' : 'WRITE');
    if ((before.bytes ? sha256(before.bytes) : null) !== expected) throw fail('CONFLICT');
    const temp = path.join(at.real, '.' + fileName + '.' + crypto.randomUUID() + '.tmp');
    const live = () => { if (epoch !== began || !same(held)) throw fail('AUTH_CHANGED'); };
    let made = false, renamed = false, ours = null;
    try {
      if (expected !== null) {
        const handle = await fsImpl.open(temp, CREATE_FLAGS, 0o600);
        made = true;
        try { await handle.writeFile(bytes); await handle.sync(); ours = await handle.stat({bigint: true}); } finally { await handle.close(); }
      }
      // 기다리는 사이 부서가 다른 폴더로 바뀌었으면 쓰지 않는다
      if ((await departmentOf(held, departmentId)).folder !== dept.folder) throw fail('CONFLICT');
      // 여기부터 바꿔 넣기까지 기다림이 없다
      live();
      folderUnchanged(dept.folder, at);
      if (expected === null) createNew(target, bytes, live);
      else {
        const now = readRegularSync(fsImpl, target, MD_MAX);
        if (!now || sha256(now.bytes) !== expected) throw fail('CONFLICT');
        if (!sameFile(syncOf(fsImpl, 'lstatSync')(temp, {bigint: true}), ours)) throw fail('CONFLICT');
        keepMode(temp, ours, now.stat);
        live();
        syncOf(fsImpl, 'renameSync')(temp, target);
        renamed = true;
      }
    } finally {
      if (made && !renamed) try { syncOf(fsImpl, 'unlinkSync')(temp); } catch { /* 이미 없다 */ }
    }
    changed();
    let st = null;
    try { st = await fsImpl.lstat(target); } catch { st = null; }
    if (!same(held)) throw fail('AUTH_CHANGED');
    return {ok: true, file: {fileName, sha256: sha256(bytes), bytes: bytes.length, updatedAt: st ? st.mtimeMs : null}};
  }
  /* 원래 파일의 권한을 임시 파일에 옮긴다. 경로가 아니라 연 파일에 적용해 그사이 링크로 바뀐 이름을 따라가지 않는다 */
  function keepMode(temp, ours, stat) {
    if (process.platform === 'win32') return;
    const tmpFd = syncOf(fsImpl, 'openSync')(temp, READ_FLAGS);
    try {
      if (!sameFile(syncOf(fsImpl, 'fstatSync')(tmpFd, {bigint: true}), ours)) throw fail('CONFLICT');
      syncOf(fsImpl, 'fchmodSync')(tmpFd, modeToKeep(stat.mode, stat.gid, typeof process.getgid === 'function' ? process.getgid() : null));
    } finally { syncOf(fsImpl, 'closeSync')(tmpFd); }
  }
  /* 없던 파일을 만든다. 그사이 다른 편집기가 만들었으면 덮지 않고 CONFLICT다 */
  function createNew(target, bytes, live) {
    const close = syncOf(fsImpl, 'closeSync');
    let fd;
    live();
    try { fd = syncOf(fsImpl, 'openSync')(target, CREATE_FLAGS, 0o600); } catch (e) { throw fail(e.code === 'EEXIST' ? 'CONFLICT' : 'WRITE'); }
    let done = false;
    try { syncOf(fsImpl, 'writeFileSync')(fd, bytes); syncOf(fsImpl, 'fsyncSync')(fd); done = true; }
    finally {
      let mine = null;
      if (!done) try { mine = fs.fstatSync(fd, {bigint: true}); } catch { mine = null; }
      close(fd);
      // 디스크가 차는 등으로 다 쓰지 못했으면 방금 만든 그 파일만 지운다
      if (mine) try { if (sameFile(fs.lstatSync(target, {bigint: true}), mine)) fs.unlinkSync(target); } catch { /* 이미 없다 */ }
    }
  }
  function accountChanged() { epoch++; changed(); }

  return {snapshot, saveDepartmentRules, saveMarkdown, accountChanged};
}

module.exports = {createOfficeEmployeeRules, nameOnly, segmentsOf, modeToKeep, MD_FILES, MD_MAX};
