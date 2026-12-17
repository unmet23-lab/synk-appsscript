'use strict';
// 솔리오 「작업 지침 내보내기」의 본체 자리. main만 부른다(solio-export-instructions.cjs를 감싼다).
// - 회원은 getAuthState()에서만 읽는다. 사무실 · 사업계획서 판도 그 회원 묶음으로만 읽는다.
// - 대상 폴더는 본체의 폴더 고르기 창으로만 받는다. 화면에는 폴더 이름과 검증한 파일 목록만 돌려주고, 절대 경로 · 복구 파일 경로는 보내지 않는다.
// - 마지막으로 검증한 폴더는 메모리에만(회원 · 로그인 회차 묶음) 두고 openLastFolder()로만 연다.
const path = require('node:path');
const fsp = require('node:fs/promises');
const {createHash} = require('node:crypto');
const exporter = require('./solio-export-instructions.cjs');
const {extractProfile} = require('./bizplan-profile-extractor.cjs');

// 도구마다 읽는 지침 파일. Cursor · Windsurf는 AGENTS.md를 읽으므로 codex 꼴을 쓴다
const TARGETS = Object.freeze({claude: 'claude', codex: 'codex', cursor: 'codex', windsurf: 'codex'});
const SECTIONS = Object.freeze([
  ['businessPlan', '사업계획서 요약'], ['departments', '부서별 역할과 일하는 방식'], ['prohibitions', '금지 사항'],
  ['activeTasks', '진행 중인 일감'], ['recentDecisions', '최근 결정'], ['folders', '자주 쓰는 폴더 구조'],
]);
const SECTION_KEYS = SECTIONS.map(([key]) => key);
const SLUGS = Object.freeze({businessPlan: 'business-plan', departments: 'departments', prohibitions: 'prohibitions', activeTasks: 'active-tasks', recentDecisions: 'recent-decisions', folders: 'folders'});
const BASE_RULES = Object.freeze([
  'API 키, 비밀번호, 토큰 같은 비밀값을 파일이나 커밋에 적지 않는다.',
  '손님과 다른 사람의 개인정보를 공개 저장소에 올리지 않는다.',
  '원본 파일을 지우거나 덮어쓰기 전에 사용자에게 확인한다.',
]);
const LIVE = new Set(['queued', 'running', 'paused', 'waiting']);
const fail = code => ({ok: false, code});
// 내보내기가 건드릴 수 있는 파일(꼴마다 뿌리 지침 · 참고 여섯 · 표지). 쓰기 전에 원래 내용을 기억해 두었다가
// 쓰는 동안 계정이 바뀌었으면 원래대로 돌려놓는다(R2A-P0-2)
const REF_SLUGS = ['business-plan', 'departments', 'prohibitions', 'active-tasks', 'recent-decisions', 'folders'];
function touchedFiles(target) {
  const claude = target === 'claude';
  return [claude ? 'CLAUDE.md' : 'AGENTS.md', 'export-manifest.json',
    ...REF_SLUGS.map(slug => claude ? '.claude/rules/solio-' + slug + '.md' : 'solio-references/' + slug + '.md')];
}
const text = (v, max = 400) => typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null;
const firstLine = v => text(typeof v === 'string' ? v.split(/\r?\n/).find(l => l.trim()) : null, 160);

function knownValues(profile, field, limit = 6) {
  const list = profile?.fields?.[field];
  return Array.isArray(list) ? [...new Set(list.filter(f => f?.status === 'known' && typeof f.value === 'string').map(f => f.value))].slice(0, limit) : [];
}

/* 사무실 판과 사업계획서 판에서 여섯 칸을 모은다. 경로는 폴더 이름만 남긴다 */
function collectInput({office, bizplan}) {
  const departments = Array.isArray(office?.departments) ? office.departments.filter(d => d && typeof d === 'object').slice(0, 40) : [];
  const names = new Map(departments.map(d => [d.id, text(d.name, 80)]));
  let profile = null;
  try { profile = bizplan ? extractProfile(bizplan) : null; } catch { profile = null; }
  const businessPlan = {};
  for (const [field, label] of [['title', '이름'], ['overview', '개요'], ['industry', '업종'], ['targetCustomers', '대상 고객'],
    ['products', '상품과 서비스'], ['differentiators', '차별점']]) {
    const values = knownValues(profile, field);
    if (values.length) businessPlan[label] = values;
  }
  const tasks = Array.isArray(office?.tasking?.tasks) ? office.tasking.tasks.filter(t => t && typeof t === 'object') : [];
  const prohibitions = [...BASE_RULES];
  for (const d of departments) {
    for (const rule of Array.isArray(d.prohibitions) ? d.prohibitions : []) {
      const value = text(rule, 200);
      if (value && prohibitions.length < 20) prohibitions.push(value);
    }
  }
  return {
    businessPlan,
    departments: departments.map(d => ({이름: names.get(d.id) || '부서', ...(text(d.role, 400) ? {역할: text(d.role, 400)} : {}),
      ...(['claude', 'codex'].includes(d.tool) ? {도구: d.tool} : {})})),
    prohibitions,
    activeTasks: tasks.filter(t => LIVE.has(t.status)).slice(0, 20).map(t => ({일: firstLine(t.prompt) || '이름 없는 일', ...(names.get(t.departmentId) ? {부서: names.get(t.departmentId)} : {}), 상태: t.status})),
    recentDecisions: tasks.filter(t => t.status === 'completed' && text(t.summary, 300)).slice(-10).map(t => text(t.summary, 300)),
    folders: departments.filter(d => typeof d.folder === 'string' && d.folder).map(d => ({부서: names.get(d.id) || '부서', 폴더: path.win32.basename(d.folder)})),
  };
}

function pickSections(input, sections) {
  const keys = sections === undefined ? SECTION_KEYS : sections;
  return Object.fromEntries(keys.map(k => [k, input[k]]));
}

function createDesktopSolioExport({userData, getAuthState, getWindow, dialog, shell, getOfficeSnapshot, getBizplanSnapshot,
  write = exporter.writeExportBundle, verify = exporter.verifyExportBundle, build = exporter.buildExportBundle, fs = fsp}) {
  if (typeof getAuthState !== 'function') throw new TypeError('Invalid export host options');
  let last = null, busy = false;
  function login() {
    const auth = getAuthState();
    const account = auth?.signedIn === true ? auth.account : null;
    return typeof account?.synk_user_id === 'string' && account.synk_user_id
      ? {account: {...account, sessionGeneration: auth.sessionGeneration}, id: account.synk_user_id, generation: auth.sessionGeneration} : null;
  }
  const same = held => { const live = login(); return !!live && live.id === held.id && live.generation === held.generation; };
  async function realOf(dir) { try { return await fs.realpath(dir); } catch { return null; } }
  const sha = data => createHash('sha256').update(data).digest('hex');
  // 쓰기 전 상태: 폴더의 진짜 위치 · 장치 · 번호(3차 P1-2: 쓰기 전에 한 번 고정)와 건드릴 파일들의 원래 내용(없으면 null).
  // 폴더나 파일이 링크면 내보내지 않는다
  async function snapshotBefore(dir, target) {
    const real = await realOf(dir);
    const top = await fs.lstat(dir);
    if (!real || top.isSymbolicLink() || !top.isDirectory()) throw Object.assign(new Error('LINKED'), {code: 'LINKED'});
    const files = new Map(), dirs = new Map();
    for (const rel of touchedFiles(target)) {
      const file = path.join(dir, rel);
      let st = null;
      try { st = await fs.lstat(file); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
      if (st && (st.isSymbolicLink() || !st.isFile())) throw Object.assign(new Error('LINKED'), {code: 'LINKED'});
      files.set(rel, st ? await fs.readFile(file) : null);
      const parent = path.dirname(rel);
      if (parent !== '.' && !dirs.has(parent)) { let had = true; try { await fs.lstat(path.join(dir, parent)); } catch { had = false; } dirs.set(parent, had); }
    }
    return {real, dev: top.dev, ino: top.ino, files, dirs};
  }
  // 폴더가 쓰기 전에 고정한 그 폴더(진짜 위치 + 장치 · 번호)인지 본다
  async function sameFolder(dir, before) {
    if (!before?.real || await realOf(dir) !== before.real) return false;
    let st; try { st = await fs.lstat(dir); } catch { return false; }
    return !st.isSymbolicLink() && st.isDirectory() && st.dev === before.dev && st.ino === before.ino;
  }
  // 파일 하나의 지문(링크가 아닌 일반 파일만): 장치 · 번호 · 크기 · 내용 해시
  async function stampOf(file) {
    let st; try { st = await fs.lstat(file); } catch { return null; }
    if (st.isSymbolicLink() || !st.isFile()) return null;
    let data; try { data = await fs.readFile(file); } catch { return null; }
    return {dev: st.dev, ino: st.ino, size: data.length, sha256: sha(data)};
  }
  const sameStamp = (a, b) => !!a && !!b && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.sha256 === b.sha256;
  // 쓰기가 끝난 직후, 이번 내보내기가 실제로 바꾼 파일만 지문을 남긴다(3차 P0-2). 표지(manifest)가 내용 해시를 알려 주면 그 해시와도 맞아야 우리 파일이다
  async function stampWritten(dir, before, written) {
    const expected = new Map((Array.isArray(written?.manifest?.files) ? written.manifest.files : [])
      .filter(f => f && typeof f.path === 'string').map(f => [f.path.replace(/\\/g, '/'), f.sha256]));
    const stamps = new Map();
    for (const [rel, previous] of before.files) {
      const now = await stampOf(path.join(dir, rel));
      if (!now) continue;
      if (previous && previous.length === now.size && sha(previous) === now.sha256) continue;
      const want = expected.get(rel);
      if (typeof want === 'string' && want !== now.sha256) continue;
      stamps.set(rel, now);
    }
    return stamps;
  }
  // 계정이 바뀐 뒤: 폴더가 고정한 그 폴더일 때만, 지금 자리의 파일이 링크가 아니고 우리가 방금 쓴 그 파일(장치 · 번호 · 크기 · 해시)과
  // 정확히 같을 때만 원래 내용으로 되돌리거나(쓰기 전에 없었으면) 지운다. 그사이 다른 프로그램이 만들거나 고친 파일은 건드리지 않는다
  async function rollback(dir, before, stamps) {
    if (!stamps?.size || !await sameFolder(dir, before)) return false;
    let clean = true;
    for (const [rel, stamp] of stamps) {
      const file = path.join(dir, rel);
      try {
        if (!sameStamp(await stampOf(file), stamp)) { clean = false; continue; }
        if (await realOf(path.dirname(file)) !== path.join(before.real, path.dirname(rel))) { clean = false; continue; }
        const previous = before.files.get(rel);
        if (previous === null || previous === undefined) { await fs.rm(file, {force: true}); continue; }
        const temp = file + '.solio-undo-' + process.pid + '-' + Date.now();
        try { await fs.writeFile(temp, previous, {flag: 'wx'}); await fs.rename(temp, file); }
        catch (e) { await fs.rm(temp, {force: true}).catch(() => {}); throw e; }
      } catch { clean = false; }
    }
    for (const [rel, had] of [...before.dirs].reverse()) {
      if (had) continue;
      // 이번 내보내기가 만든 빈 폴더만 거둔다(안쪽부터). 비어 있지 않으면 rmdir이 실패해 그대로 둔다
      const parts = rel.split(/[\\/]/);
      for (let i = parts.length; i > 0; i--) { try { await fs.rmdir(path.join(dir, ...parts.slice(0, i))); } catch { break; } }
    }
    return clean;
  }
  async function gather(held) {
    const [office, bizplan] = await Promise.all([
      Promise.resolve().then(() => getOfficeSnapshot?.(held.account)).catch(() => null),
      Promise.resolve().then(() => getBizplanSnapshot?.(held.account)).catch(() => null),
    ]);
    return collectInput({office: office?.ok === false ? null : office, bizplan: bizplan?.ok === false ? null : bizplan});
  }
  function sectionsOf(value) {
    if (value === undefined) return SECTION_KEYS;
    return Array.isArray(value) && value.length && value.length <= SECTION_KEYS.length && value.every(k => SECTION_KEYS.includes(k)) &&
      new Set(value).size === value.length ? value : null;
  }

  async function preview() {
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    const input = await gather(held);
    if (!same(held)) return fail('AUTH_CHANGED');
    const targets = {};
    let maskedCount = 0;
    for (const target of Object.keys(TARGETS)) {
      const bundle = build(input, {target: TARGETS[target]});
      maskedCount = Math.max(maskedCount, bundle.report?.redactedCount || 0);
      targets[target] = {files: Object.keys(bundle.files).sort()};
    }
    const sections = SECTIONS.map(([key, title]) => {
      const value = input[key];
      const count = Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : 0;
      // 미리보기에도 가린 값을 쓴다. 화면에는 섹션별 가린 본문만 간다
      const one = build({[key]: value}, {target: 'claude'});
      const ref = '.claude/rules/solio-' + SLUGS[key] + '.md';
      return {key, title, count, text: one.files[ref] || ''};
    });
    return {ok: true, targets, sections, maskedCount};
  }

  async function exportBundle(options) {
    const {targets, sections} = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
    if (!Array.isArray(targets) || !targets.length || targets.length > 4 || !targets.every(t => Object.hasOwn(TARGETS, t))) return fail('VALUE');
    const keys = sectionsOf(sections);
    if (!keys) return fail('VALUE');
    const layouts = [...new Set(targets.map(t => TARGETS[t]))];
    // 두 꼴은 같은 export-manifest.json을 가진다. 한 폴더에는 한 꼴만 넣는다(solio-export-instructions.cjs prepare)
    if (layouts.length !== 1) return fail('ONE_LAYOUT');
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    if (busy) return fail('BUSY');
    busy = true;
    try {
      const owner = getWindow?.();
      if (!owner || owner.isDestroyed?.()) return fail('CANCELLED');
      const choice = await dialog.showOpenDialog(owner, {title: '작업 지침을 넣을 프로젝트 폴더', properties: ['openDirectory', 'createDirectory']});
      const dir = choice && !choice.canceled && Array.isArray(choice.filePaths) && typeof choice.filePaths[0] === 'string' &&
        path.isAbsolute(choice.filePaths[0]) ? choice.filePaths[0] : null;
      if (!dir) return fail('CANCELLED');
      if (!same(held)) return fail('AUTH_CHANGED');
      const input = pickSections(await gather(held), keys);
      if (!same(held)) return fail('AUTH_CHANGED');
      const target = layouts[0];
      let written, before, stamps = null;
      try { before = await snapshotBefore(dir, target); }
      catch (error) { return fail(error?.code === 'LINKED' ? 'LINKED' : 'EXPORT_FAILED'); }
      // 계정 전환 경합(P0): 쓰기 바로 앞에서 회원을 다시 본다. 이 확인과 쓰기 사이에는 기다림이 없다
      if (!same(held)) return fail('AUTH_CHANGED');
      try { written = await write(dir, input, {target}); }
      catch (error) {
        // 쓰기가 실패하면 쓰기 도구가 스스로 되돌린다. 우리 지문이 없으니 여기서는 아무것도 지우지 않는다(3차 P0-2)
        if (!same(held)) return fail('AUTH_CHANGED');
        // 복구 파일의 절대 경로는 화면으로 보내지 않는다. 표지가 엉킨 원본은 같은 폴더에 .bak으로 남는다
        if (error?.code === 'EXPORT_MARKER_CONFLICT') return {ok: false, code: 'MARKER_CONFLICT', backups: (error.backups || []).filter(n => typeof n === 'string').map(n => path.win32.basename(n))};
        return fail('EXPORT_FAILED');
      }
      try { stamps = await stampWritten(dir, before, written); } catch { stamps = new Map(); }
      // 쓰는 동안 계정이 바뀌었으면 방금 쓴 이전 회원의 파일을 되돌리고, 검증 · 마지막 폴더 기억 없이 끝낸다(R2A-P0-2)
      if (!same(held)) { await rollback(dir, before, stamps); return fail('AUTH_CHANGED'); }
      const check = await verify(dir, {target});
      if (!same(held)) { await rollback(dir, before, stamps); return fail('AUTH_CHANGED'); }
      // 검증 직후에도 쓰기 전에 고정한 그 폴더인지 본다(3차 P1-2). 바뀌었으면 기억하지 않고 멈춘다
      const folderSame = await sameFolder(dir, before);
      // 이번 내보내기가 남긴 표지(export-manifest.json)의 지문도 기억한다. Linux(ext4)는 지운 폴더의 번호(ino)를 같은 자리의 새 폴더에
      // 곧바로 다시 주므로 장치 · 번호만으로는 바꿔치기를 못 알아본다. 표지가 디스크에 없으면(null) 이 확인은 건너뛴다
      let manifestStamp = null;
      try { manifestStamp = stamps?.get('export-manifest.json') || await stampOf(path.join(dir, 'export-manifest.json')); } catch { manifestStamp = null; }
      // 모든 기다림이 끝난 뒤, 돌려주기 바로 앞에서 회원을 다시 본다(3차 P1-3)
      if (!same(held)) { await rollback(dir, before, stamps); return fail('AUTH_CHANGED'); }
      if (!folderSame) return fail('FOLDER_CHANGED');
      const files = [...(written?.manifest?.files || []).map(f => f.path), 'export-manifest.json'].filter(f => typeof f === 'string');
      // 마지막 폴더는 쓰기 전에 고정하고 검증 뒤에도 같았던 진짜 위치 · 장치 · 번호로 기억한다(R2A-P0-7). 이 사이에는 기다림이 없다
      if (check?.ok === true) last = {id: held.id, generation: held.generation, dir, real: before.real, dev: before.dev, ino: before.ino, manifestStamp, changed: false};
      return {ok: true, folderName: path.win32.basename(dir), files, verified: check?.ok === true, maskedCount: written?.report?.redactedCount || 0};
    } finally { busy = false; }
  }

  async function openLastFolder() {
    const held = login();
    if (!held) return fail('SIGN_IN_REQUIRED');
    if (!last || last.id !== held.id || last.generation !== held.generation) return fail('NOT_FOUND');
    const remembered = last;
    // 기억한 뒤 폴더가 링크(정션)로 바뀌었거나 다른 곳을 가리키면 열지 않는다(R2A-P0-7).
    // 한 번이라도 바뀐 것을 본 기억은 같은 자리에 같은 장치 · 번호의 폴더가 다시 생겨도 이 로그인 회차에서는 다시 열지 않는다
    // (Linux가 지운 폴더의 번호를 새 폴더에 다시 준다). 계정이 바뀌면 accountChanged()가 기억을 비운다
    const changed = () => { remembered.changed = true; return fail('FOLDER_CHANGED'); };
    if (remembered.changed) return fail('FOLDER_CHANGED');
    let st = null; try { st = await fs.lstat(remembered.dir); } catch { st = null; }
    if (!st || st.isSymbolicLink() || !st.isDirectory() || st.dev !== remembered.dev || st.ino !== remembered.ino) return changed();
    if (await realOf(remembered.dir) !== remembered.real) return changed();
    // 내보내기가 쓴 표지가 그대로 있어야 그 폴더다. 폴더를 지우고 새로 만들면 장치 · 번호가 같아도 표지가 없거나 다른 파일이다
    if (remembered.manifestStamp && !sameStamp(await stampOf(path.join(remembered.dir, 'export-manifest.json')), remembered.manifestStamp)) return changed();
    if (!same(held) || last !== remembered) return fail('NOT_FOUND');
    const error = await shell.openPath(remembered.dir);
    return error ? fail('OPEN_FAILED') : {ok: true};
  }

  function accountChanged() {
    const held = login();
    if (!held || !last || last.id !== held.id || last.generation !== held.generation) last = null;
  }

  return {preview, exportBundle, openLastFolder, accountChanged};
}

module.exports = {createDesktopSolioExport, collectInput, TARGETS, SECTION_KEYS};
