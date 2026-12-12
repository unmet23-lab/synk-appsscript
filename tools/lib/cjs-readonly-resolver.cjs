'use strict';
/**
 * 워커검수루프 격리 사본용 CommonJS 읽기 전용 리졸버 (설계서 6-2절 1번).
 *
 * `NODE_OPTIONS=--require "<이 파일>"`로 자식·손자 node 프로세스에 실린다.
 *  - `@synk/*` 또는 내부 워크스페이스 `packages/<name>` 패키지 → 항상 `<SYNK_LOOP_WORKTREE_ROOT>/packages/<name>` 최우선.
 *  - 외부 서드파티 bare 패키지 → `<SYNK_LOOP_READONLY_NM>` 스냅샷에서 먼저 해석하고, 없으면 node 기본 해석.
 * 환경변수가 없으면 아무것도 바꾸지 않는다(무해한 no-op).
 *
 * ESM 쪽(`esm-readonly-resolver.mjs`)도 이 파일의 해석 함수를 그대로 공유한다.
 */

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { pathToFileURL } = require('node:url');

const INSTALLED = Symbol.for('synk.loop.cjsReadonlyResolver.installed');

function envRoots(env = process.env) {
  const worktreeRoot = env.SYNK_LOOP_WORKTREE_ROOT ? path.resolve(env.SYNK_LOOP_WORKTREE_ROOT) : null;
  const readonlyNm = env.SYNK_LOOP_READONLY_NM ? path.resolve(env.SYNK_LOOP_READONLY_NM) : null;
  return { worktreeRoot, readonlyNm };
}

function isBuiltin(request) {
  if (request.startsWith('node:')) return true;
  return typeof Module.isBuiltin === 'function' ? Module.isBuiltin(request) : Module.builtinModules.includes(request);
}

function isBare(request) {
  return !!request && !request.startsWith('.') && !request.startsWith('/') && !path.isAbsolute(request)
    && !/^[A-Za-z]:[\\/]/.test(request) && !request.startsWith('file:') && !request.startsWith('data:')
    && !request.startsWith('#');
}

/** `@scope/name/sub/path` → { name: '@scope/name', sub: 'sub/path' } */
function splitBare(request) {
  const parts = request.split('/');
  if (request.startsWith('@')) {
    if (parts.length < 2) return null;
    return { name: `${parts[0]}/${parts[1]}`, sub: parts.slice(2).join('/') };
  }
  return { name: parts[0], sub: parts.slice(1).join('/') };
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}

const workspaceCache = new Map();
/** 격리 사본의 packages/* 를 읽어 { 패키지이름 → 폴더 } 표를 만든다. */
function workspaceTable(worktreeRoot) {
  if (!worktreeRoot) return new Map();
  if (workspaceCache.has(worktreeRoot)) return workspaceCache.get(worktreeRoot);
  const table = new Map();
  const pkgsDir = path.join(worktreeRoot, 'packages');
  let names = [];
  try { names = fs.readdirSync(pkgsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { /* 없음 */ }
  for (const dirName of names) {
    const dir = path.join(pkgsDir, dirName);
    const pkg = readJson(path.join(dir, 'package.json'));
    table.set(`@synk/${dirName}`, dir);
    table.set(`packages/${dirName}`, dir);
    if (pkg && typeof pkg.name === 'string' && pkg.name) table.set(pkg.name, dir);
  }
  workspaceCache.set(worktreeRoot, table);
  return table;
}

/** 조건 해석 — 문자열 타깃, 명시 차단 null, 맞는 조건 없음 undefined(GB19: 맞은 조건의 값이 null이면 뒤 조건으로 넘어가지 않는다). */
function pickCondition(target, conditions) {
  if (typeof target === 'string') return target;
  if (target === null) return null;
  if (Array.isArray(target)) {
    for (const t of target) { const r = pickCondition(t, conditions); if (typeof r === 'string') return r; }
    return null;
  }
  if (target && typeof target === 'object') {
    for (const [key, value] of Object.entries(target)) {
      if (key === 'default' || conditions.includes(key)) {
        const r = pickCondition(value, conditions);
        if (r !== undefined) return r;
      }
    }
  }
  return undefined;
}

function exportsTarget(pkg, sub, conditions) {
  const exp = pkg && pkg.exports;
  if (exp === undefined || exp === null) return undefined;
  const key = sub ? `./${sub}` : '.';
  const isSubpathMap = typeof exp === 'object' && !Array.isArray(exp) && Object.keys(exp).some((k) => k.startsWith('.'));
  if (!isSubpathMap) return key === '.' ? pickCondition(exp, conditions) ?? null : null;
  if (Object.prototype.hasOwnProperty.call(exp, key)) return pickCondition(exp[key], conditions) ?? null;
  // GC18: Node 명세대로 가장 구체적인 패턴부터(접두어 길이 → 접미어 길이 내림차순)
  const patterns = Object.entries(exp).filter(([k]) => k.indexOf('*') >= 0).sort(([a], [b]) => {
    const ai = a.indexOf('*'); const bi = b.indexOf('*');
    return (bi - ai) || ((b.length - bi) - (a.length - ai));
  });
  for (const [pattern, value] of patterns) {
    const star = pattern.indexOf('*');
    const before = pattern.slice(0, star);
    const after = pattern.slice(star + 1);
    if (key.startsWith(before) && key.endsWith(after) && key.length >= before.length + after.length) {
      const middle = key.slice(before.length, key.length - after.length);
      // GB19: 가장 구체적인 패턴이 맞으면 그 결과로 확정한다(null이면 덜 구체적인 패턴으로 넘어가지 않고 차단)
      const picked = pickCondition(value, conditions);
      return typeof picked === 'string' ? picked.split('*').join(middle) : null;
    }
  }
  return null;
}

const EXTENSIONS = ['', '.js', '.cjs', '.mjs', '.json', '.node'];
function fileWithExtensions(base) {
  for (const ext of EXTENSIONS) {
    const p = base + ext;
    try { if (fs.statSync(p).isFile()) return p; } catch { /* 다음 */ }
  }
  for (const idx of ['index.js', 'index.cjs', 'index.mjs', 'index.json']) {
    const p = path.join(base, idx);
    try { if (fs.statSync(p).isFile()) return p; } catch { /* 다음 */ }
  }
  return null;
}

/** GC19: exports 타깃은 `./`로 시작하고 `..`·`node_modules` 세그먼트가 없는 정확한 실존 파일만 인정(확장자 덧붙이기 없음) */
function exactExportsFile(dir, target) {
  if (!target.startsWith('./')) return null;
  // GA40: Node exports 명세 — 퍼센트 인코딩된 구분자·점·NUL(%2F %5C %2E %00)이 든 타깃은 리터럴 파일이 있어도 거절한다
  if (/%(?:2f|5c|2e|00)/i.test(target)) return null;
  const segs = target.slice(2).split(/[\\/]/);
  if (segs.some((s) => s === '..' || s === '.' || s.toLowerCase() === 'node_modules')) return null;
  const exact = path.resolve(dir, target);
  if (!isWithin(exact, dir)) return null;
  try { return fs.statSync(exact).isFile() ? exact : null; } catch { return null; }
}

/** GB18: 최종 파일의 실제 경로가 패키지 폴더의 실제 경로 안일 때만 돌려준다. */
function confined(dir, file) {
  if (!file) return null;
  try { return isWithin(fs.realpathSync.native(file), fs.realpathSync.native(dir)) ? file : null; } catch { return null; }
}

/** GB20: ESM 서브패스(exports 없음)는 확장자 · index 추측 없이 정확한 실존 파일만. */
function exactSubFile(dir, sub) {
  if (sub.split(/[\\/]/).some((s) => s === '..')) return null;
  const p = path.resolve(dir, sub);
  try { return fs.statSync(p).isFile() ? p : null; } catch { return null; }
}

function blockedError(message) {
  const err = new Error(`[cjs-readonly-resolver] ${message}`);
  err.code = 'ERR_PACKAGE_PATH_NOT_EXPORTED';
  return err;
}

/** GA33: 패키지 폴더 자체가 원본을 가리키는 정션이어도 막게, 최종 실제 경로가 허용 루트 안인지 본다. */
function assertAllowedRoot(file, roots, request) {
  let real = null;
  try { real = fs.realpathSync.native(file); } catch { /* 아래에서 막는다 */ }
  const ok = !!real && roots.filter(Boolean).some((r) => { try { return isWithin(real, fs.realpathSync.native(r)); } catch { return false; } });
  if (!ok) throw blockedError(`허용된 스냅샷 · 워크트리 밖의 실제 파일이다: ${request} (${real || file})`);
  return file;
}

/** 패키지 폴더 + 하위 경로를 실제 파일 경로로 푼다. 못 풀면 null, main이 밖을 가리키면 던진다. */
function resolveInPackageDir(dir, sub, conditions) {
  const pkg = readJson(path.join(dir, 'package.json')) || {};
  const target = exportsTarget(pkg, sub, conditions);
  if (typeof target === 'string') return confined(dir, exactExportsFile(dir, target));
  if (target === null && pkg.exports !== undefined) return null; // exports가 막은 하위 경로
  if (sub) return confined(dir, (conditions || []).includes('import') ? exactSubFile(dir, sub) : fileWithExtensions(path.join(dir, sub)));
  // GB25·B10: Node 런타임과 똑같이 `main`(없으면 index.js)만 쓴다. 번들러 전용 `module` 필드는 읽지 않는다.
  if (typeof pkg.main === 'string' && pkg.main) {
    // GA6·GA16: 실제로 있는 main이 패키지 밖(링크 포함)이면 막는다. 없는 파일이면 경로와 무관하게 Node처럼 index.js를 본다
    const want = path.resolve(dir, pkg.main);
    const found = fileWithExtensions(want);
    if (found && (!isWithin(want, path.resolve(dir)) || !confined(dir, found))) throw blockedError(`main이 패키지 밖을 가리킨다: ${pkg.main} (${dir})`);
    if (found) return found;
  }
  return confined(dir, fileWithExtensions(path.join(dir, 'index')));
}

function isWithin(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * GB23: 호출자 위치에서 표준 Node 탐색 순서(가까운 node_modules부터 위로)로 스냅샷 안의 중첩 패키지 폴더 후보를 만든다.
 *  - 호출자가 스냅샷 안에 있으면 그 자리에서 위로 올라가며 `<d>/node_modules/<pkg>`를 먼저 본다.
 *  - 호출자가 라이브 `node_modules` 안에 있으면 스냅샷의 대응 경로로 옮겨 같은 순서로 본다.
 *  - 마지막은 스냅샷 최상위 `<readonlyNm>/<pkg>`.
 */
function snapshotPackageDirs(readonlyNm, name, parentPath) {
  const dirs = [];
  let start = null;
  if (parentPath) {
    const parentDir = path.dirname(path.resolve(parentPath));
    if (isWithin(parentDir, readonlyNm)) start = parentDir;
    else {
      const parts = parentDir.split(/[\\/]+/);
      const at = parts.indexOf('node_modules');
      if (at >= 0 && at < parts.length - 1) start = path.join(readonlyNm, ...parts.slice(at + 1));
    }
  }
  if (start) {
    for (let d = start; isWithin(d, readonlyNm) && d !== readonlyNm; d = path.dirname(d)) {
      if (path.basename(d) === 'node_modules') continue;
      dirs.push(path.join(d, 'node_modules', ...name.split('/')));
    }
  }
  dirs.push(path.join(readonlyNm, ...name.split('/')));
  return dirs;
}

/**
 * 사용자가 `--conditions`/`-C`로 준 조건(development·production·browser 등). CJS 쪽은 훅이 조건을 받지 못해
 * process.execArgv와 NODE_OPTIONS에서 직접 읽는다(GB24).
 */
function userConditions(env = process.env) {
  const args = [...process.execArgv, ...String(env.NODE_OPTIONS || '').match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || []]
    .map((a) => a.replace(/^["']|["']$/g, ''));
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    let m = a.match(/^(?:--conditions|-C)=(.+)$/);
    if (m) { out.push(m[1]); continue; }
    if ((a === '--conditions' || a === '-C') && args[i + 1]) { out.push(args[i + 1]); i += 1; }
  }
  return out;
}

/** 방향(require/import)만 맞추고 나머지 조건은 그대로 보존한다(GB24). */
function normalizeConditions(given, direction) {
  const set = new Set((Array.isArray(given) ? given : []).map(String));
  if (direction === 'require') { set.delete('import'); set.add('require'); } else { set.delete('require'); set.add('import'); }
  set.add('node');
  return [...set];
}

/**
 * 공용 해석기. 결과: { kind: 'workspace' | 'readonly-nm', file } 또는 null(손대지 않음).
 * conditions: 방향(require/import)과 사용자 조건을 담은 목록. parentPath: 호출 파일 경로(중첩 node_modules 탐색용).
 */
function resolveRequest(request, conditions, env = process.env, parentPath = null) {
  if (typeof request !== 'string' || !isBare(request) || isBuiltin(request)) return null;
  const { worktreeRoot, readonlyNm } = envRoots(env);
  if (!worktreeRoot && !readonlyNm) return null;
  const split = splitBare(request);
  if (!split) return null;

  // ① 내부 워크스페이스: 항상 격리 사본 자신의 packages/<name>
  if (worktreeRoot) {
    const table = workspaceTable(worktreeRoot);
    let dir = table.get(split.name);
    let sub = split.sub;
    if (!dir && request.startsWith('packages/')) {
      const parts = request.split('/');
      dir = table.get(`packages/${parts[1]}`);
      sub = parts.slice(2).join('/');
    }
    if (dir) {
      const file = resolveInPackageDir(dir, sub, conditions);
      if (file) return { kind: 'workspace', file: assertAllowedRoot(file, [worktreeRoot, readonlyNm], request) };
      const err = new Error(`[cjs-readonly-resolver] 격리 사본 워크스페이스 패키지를 풀 수 없다: ${request} (${dir})`);
      err.code = 'MODULE_NOT_FOUND';
      throw err;
    }
    if (split.name.startsWith('@synk/')) {
      const err = new Error(`[cjs-readonly-resolver] 격리 사본에 없는 @synk 패키지: ${request}`);
      err.code = 'MODULE_NOT_FOUND';
      throw err;
    }
  }

  // ② 외부 서드파티: 읽기 전용 스냅샷 우선(호출자 기준 중첩 node_modules → 최상위)
  if (readonlyNm) {
    for (const dir of snapshotPackageDirs(readonlyNm, split.name, parentPath)) {
      let isDir = false;
      try { isDir = fs.statSync(dir).isDirectory(); } catch { isDir = false; }
      if (!isDir) continue;
      // 카본 #4: 유효한 package.json이 없는 폴더는 패키지 경계가 아닌 빈 잔해 폴더다 — 막지 않고 상위 스냅샷을 계속 본다
      const pkg = readJson(path.join(dir, 'package.json'));
      if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) continue;
      const file = resolveInPackageDir(dir, split.sub, conditions);
      if (file) return { kind: 'readonly-nm', file: assertAllowedRoot(file, [readonlyNm, worktreeRoot], request) };
      // GC17: 가장 가까운 패키지를 찾았는데 풀리지 않으면 상위 node_modules로 넘어가지 않고 막는다.
      //   exports가 막은 경우만 ERR_PACKAGE_PATH_NOT_EXPORTED, exports가 없는 패키지의 없는 파일은 표준 Node처럼 MODULE_NOT_FOUND
      const blocked = pkg.exports !== undefined && pkg.exports !== null;
      const err = new Error(blocked
        ? `[cjs-readonly-resolver] 스냅샷 패키지가 요청 하위 경로를 내보내지 않는다: ${request} (${dir})`
        : `[cjs-readonly-resolver] 스냅샷 패키지에 요청 파일이 없다: ${request} (${dir})`);
      err.code = blocked ? 'ERR_PACKAGE_PATH_NOT_EXPORTED' : 'MODULE_NOT_FOUND';
      throw err;
    }
  }
  return null;
}

function install() {
  if (globalThis[INSTALLED]) return false;
  globalThis[INSTALLED] = true;
  const original = Module._resolveFilename;
  Module._resolveFilename = function synkReadonlyResolveFilename(request, parent, isMain, options) {
    const given = [...userConditions(), ...((options && Array.isArray(options.conditions)) ? options.conditions : [])];
    const parentPath = parent && typeof parent.filename === 'string' ? parent.filename : null;
    const hit = resolveRequest(request, normalizeConditions(given, 'require'), process.env, parentPath);
    if (hit) return hit.file;
    return original.call(this, request, parent, isMain, options);
  };
  return true;
}

/** Windows 큰따옴표 안 역슬래시 소실을 막은 NODE_OPTIONS 조립. */
/**
 * 역슬래시가 섞인 절대경로를 `/` 구분 절대경로로 만든다.
 * POSIX의 path.resolve는 `\`를 파일명 문자로 보아 `C:\a` 나 `\home\x`를 cwd 아래 상대경로로 붙이므로,
 * 드라이브 절대경로(`C:\`)와 역슬래시 루트 절대경로(`\x`, UNC `\\` 제외)는 resolve 전에 먼저 `/`로 바꾼다.
 */
function toPosixAbsolute(p) {
  let s = String(p);
  // CA3: UNC(`\\host\share\…` 또는 `//host/share/…`)는 어느 OS에서든 `//host/share/…`로 정규화한다
  if (/^\\\\[^\\]/.test(s) || /^\/\/[^/]/.test(s)) {
    return '/' + path.posix.normalize('/' + s.replace(/\\/g, '/').replace(/^\/+/, ''));
  }
  if (/^[A-Za-z]:\\/.test(s) || (process.platform !== 'win32' && /^\\[^\\]/.test(s))) s = s.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(s)) return path.win32.resolve(s).replace(/\\/g, '/');
  return path.resolve(s).replace(/\\/g, '/');
}

/**
 * GA5·CA6: toPosixAbsolute 결과(`/` 구분 절대경로)를 file URL로 만든다 — 다시 path.resolve에 넣지 않는다.
 * 드라이브 절대경로(`C:/…`)는 POSIX에서 돌아도 cwd를 붙이지 않고 Windows 드라이브 URL(`file:///C:/…`)을 직접 짓는다.
 * 세그먼트 인코딩은 Windows의 pathToFileURL과 같다(encodeURIComponent에서 @ $ & + , ; = :만 되살린다 — 공백 %20, 한글 UTF-8 등).
 */
const KEEP_IN_FILE_URL = /%(40|24|26|2B|2C|3B|3D|3A)/g;
function encodeFileUrlSegment(seg) {
  return encodeURIComponent(seg).replace(KEEP_IN_FILE_URL, (m) => decodeURIComponent(m)).replace(/~/g, '%7E');
}
function toSafeFileUrl(posixAbs) {
  const s = String(posixAbs);
  if (/^[A-Za-z]:\//.test(s)) return `file:///${s.split('/').map(encodeFileUrlSegment).join('/')}`;
  // CA3: UNC `//host/share/…`를 pathToFileURL에 넘기면 빈 호스트(`file:////host/…`)가 된다 — Windows와 같은 `file://host/share/…`를 직접 짓는다
  const unc = /^\/\/([^/]+)(\/.*)?$/.exec(s);
  if (unc) {
    const host = new URL(`file://${unc[1]}`).host;
    const segs = unc[2] ? unc[2].split('/').slice(1) : [];
    return `file://${host}${segs.length ? `/${segs.map(encodeFileUrlSegment).join('/')}` : ''}`;
  }
  if (s.startsWith('/')) return pathToFileURL(s).href;
  throw new TypeError(`절대경로가 아니다: ${s}`);
}

function buildSafeNodeOptions({ existingNodeOptions = '', cjsResolverPath, esmResolverPath } = {}) {
  if (!cjsResolverPath || !esmResolverPath) throw new TypeError('cjsResolverPath·esmResolverPath가 필요하다');
  const safeCjs = toPosixAbsolute(cjsResolverPath);
  const esmUrl = toSafeFileUrl(toPosixAbsolute(esmResolverPath));
  if (safeCjs.includes('"') || esmUrl.includes('"')) throw new Error('리졸버 경로에 큰따옴표를 쓸 수 없다');
  const extra = `--require "${safeCjs}" --import "${esmUrl}"`;
  const base = String(existingNodeOptions || '').trim();
  return base ? `${base} ${extra}` : extra;
}

install();

module.exports = {
  buildSafeNodeOptions,
  toSafeFileUrl,
  resolveRequest,
  resolveInPackageDir,
  normalizeConditions,
  userConditions,
  snapshotPackageDirs,
  workspaceTable,
  splitBare,
  isBare,
  install,
};
