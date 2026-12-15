#!/usr/bin/env node
/**
 * 고객용 제품(솔리오 치프·공개 웹·데스크톱)과 법인 전용 커널(`packages/origin-kernel`)·내부 운영 도구의
 * 물리 격리 가드 (설계서 7-1절 1번).
 *
 *   node tools/check-solio-isolation.mjs [--저장소 <경로>] [--번들경로 <경로1,경로2…>] [--json]
 *
 * 검사 1: 고객용·공용 소스의 모듈 그래프(import/require/dynamic import/new URL·path 조립, HTML 속성·인라인 스크립트·importmap)와
 *   package.json 의존성(desktop/package.json 포함)
 *   - 절대 금지(시험·빌드 스크립트 포함 전부): `packages/origin-kernel/**`, 오리진·코텍스 운영 도구(CORPORATE_INTERNAL_MODULES 단일 정본).
 *   - 런타임 금지(시험·빌드·QA 스크립트 제외): 루트 내부 `tools/**` 전체.
 *     2026-12-10 실측: desktop/src·desktop/renderer·packages/{motif,atlas,synk-core}/src는 루트 tools/ 참조 0건이고,
 *     루트 tools/를 쓰는 곳은 패키지 빌드 도구(packages/atlas/tools/**)·시험·체험 빌드/QA 스크립트와
 *     체험 런타임의 기존 공유 모듈 10쌍(LEGACY_SHARED_TOOL_REFS)뿐이다. 그 10쌍만 정확히 허용한다.
 *   - 전이 추적(GB18): 고객 범위 파일이 범위 밖 로컬 모듈을 부르면 그 모듈의 의존성을 끝까지(BFS) 따라가
 *     몇 단계 뒤에서라도 법인 커널·코텍스 도구에 닿으면 차단하고, 런타임 파일이 허용 쌍을 거치지 않은 경로로
 *     루트 `tools/**`에 닿아도 차단한다.
 * 검사 2: 패키징 산출물(공개 웹 배포 폴더 트리, Electron app.asar 헤더 + app.asar.unpacked)에
 *   법인 전용 커널·내부 도구·.env·비밀키 파일이 미참조 정적 파일로라도 들어 있으면 차단.
 *
 * 저장소 루트 부재·스캔 0개·읽기 오류·폴더 열거 오류는 모두 위반(invalid_repo_root · io_read_error)이다(GB22).
 * 종료 0 = 통과, 종료 2 = 위반.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import policy from './cortex-native/solio-policy.json' with { type: 'json' };
import bridge from './lib/cortex-native-bridge.cjs';

const require = createRequire(import.meta.url);
const ioViolation = (...args) => require('./purge-gate/source-batch.mjs').ioViolation(...args);

export const EXIT_PASS = 0;
export const EXIT_VIOLATION = 2;

/** 고객용·공용 대상 범위 (폴더는 끝 `/`, 파일은 그대로) */
export const CUSTOMER_SCOPES = policy.CUSTOMER_SCOPES;

/** GC7: desktop 최상위 진입 스크립트(main.cjs·preload 등)도 고객 범위다 */
const DESKTOP_TOP_JS = /^desktop\/[^/]+\.[cCmM]?[jJ][sS]$/u; // GA12: 폴더 이름은 정본 대소문자 그대로만 고객 범위다
export function isInCustomerScope(rel) {
  return CUSTOMER_SCOPES.some((s) => (s.endsWith('/') ? rel.startsWith(s) : rel === s)) || DESKTOP_TOP_JS.test(rel);
}

/**
 * 법인·코텍스 내부 전용 모듈 이름(확장자 뺀 줄기) — 소스 경로 금지·산출물 금지·package.json 의존성 금지가
 * 모두 이 한 목록에서 나온다(GB17·B3 단일 정본).
 */
export const CORPORATE_INTERNAL_MODULES = Object.freeze(policy.CORPORATE_INTERNAL_MODULES);
export const FORBIDDEN_ENTRY_TOKENS = Object.freeze([
  'origin-kernel', ...CORPORATE_INTERNAL_MODULES, ...policy.EXTRA_FORBIDDEN_ENTRY_TOKENS,
]);

const INTERNAL_STEM_RE = new RegExp(`^tools\\/(?:lib\\/)?(?:${CORPORATE_INTERNAL_MODULES.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:\\.(?:js|cjs|mjs))?$`, 'iu');

/** 어떤 고객용 파일도(시험 포함) 가리키면 안 되는 법인 전용 경로 */
export function isHardForbiddenPath(rel) {
  const p = String(rel).normalize('NFC').toLowerCase();
  if (p === 'packages/origin-kernel' || p.startsWith('packages/origin-kernel/')) return true;
  if (/^tools\/(?:lib\/)?오리진[^/]*$/u.test(p) || p.startsWith('tools/오리진/')) return true;
  return INTERNAL_STEM_RE.test(p) || /^tools\/(?:worker-loop|purge-gate|assimilation-gate|자동화서버\/jobs)(?:\/|$)/u.test(p);
}

/** 런타임 코드가 가리키면 안 되는 루트 내부 도구 */
export function isInternalToolPath(rel) {
  const p = String(rel).toLowerCase();
  return p === 'tools' || p.startsWith('tools/');
}

/**
 * 2026-12-10 실측으로 고정한 기존 공유 참조(소비 파일 → 루트 tools 모듈) 쌍.
 * 체험 런타임이 이미 정식으로 쓰는 공용 모듈이라 기존 빌드를 깨지 않도록 둔다. 쌍이 정확히 같을 때만 통과하고,
 * 새 소비 파일·새 대상은 모두 차단된다. 법인 전용 경로(isHardForbiddenPath)는 이 목록과 무관하게 언제나 차단한다.
 */
export const LEGACY_SHARED_TOOL_REFS = Object.freeze(policy.LEGACY_SHARED_TOOL_REFS);
const LEGACY_SET = new Set(LEGACY_SHARED_TOOL_REFS);

/** 실제 앱·공개 웹 런타임 폴더 — 파일 이름이 build·check 등으로 시작해도 언제나 런타임이다(GB21). */
const FORCED_RUNTIME = [
  /^desktop\/src\//u,
  /^desktop\/renderer\//u,
  /^experiences\/[^/]+\/(?:.+\/)?(?:public|dist|www|static)\//u,
  // C1: 고객 패키지 소스와 체험의 서버·앱 런타임은 verify-*·check-* 이름이어도 런타임이다
  /^packages\/(?:synk-core|motif|atlas)\/src\//iu,
  /^experiences\/[^/]+\/(?:server|app|main|index|worker)\.[cm]?[jt]sx?$/iu,
  /^experiences\/[^/]+\/(?:src|lib|server|app|api|routes)\//iu,
];

/** 시험·빌드·QA·패키지 내부 개발 도구 = 배포 런타임이 아닌 파일 */
export function isNonRuntimeFile(rel) {
  const p = String(rel).normalize('NFC');
  if (FORCED_RUNTIME.some((re) => re.test(p))) return false;
  // 비런타임 폴더: 시험·QA·고정 자료·원화·개발 스크립트·빌드 입력 원고(`_src/`, 빌드 도구가 읽어 산출물을 만든다)
  if (/(^|\/)(?:tests?|__tests__|qa|e2e|fixtures?|test-support|art-source|scripts|bench|_src)\//u.test(p)) return true;
  if (/^packages\/[^/]+\/(?:tools|test|loader|map)\//u.test(p)) return true;
  if (/^experiences\/[^/]+\/(?:.+\/)?tools\//u.test(p)) return true;
  if (/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(p)) return true;
  const base = p.split('/').pop();
  if (/^(?:qa|.*[-_]qa)\.[cm]?js$/iu.test(base) || /dev-host/iu.test(base)) return true;
  // B2: 접두어 뒤에 구분자([-_.])가 있어야만 빌드 스크립트다(renderer.js·sync.js·capture.js·checkout.mjs는 런타임)
  if (/^(?:build|bake|make|gen|generate|check|verify|audit|publish|deploy|prepare|measure|smoke|evaluate)(?:[-_.].+)?\.[cm]?js$/iu.test(base)) return true;
  if (/(?:^|[-_.])(?:check|build|smoke|qa|audit|verify)(?:[-_.][^/]*)?\.[cm]?js$/iu.test(base)) return true;
  return false;
}

const HTML_EXT = /\.html?$/i;
const MODULE_KINDS = new Set(['import', 'dynamic-import', 'require', 'url', 'html']);

function gitEnv(repoRoot) {
  const env = { ...process.env };
  let workspace = env.GIT_WORK_TREE;
  if (workspace === undefined) {
    workspace = process.cwd();
    while (!fs.existsSync(path.join(workspace, '.git'))) {
      const parent = path.dirname(workspace);
      if (parent === workspace) { workspace = null; break; }
      workspace = parent;
    }
  }
  try {
    if (workspace && fs.realpathSync.native(workspace) === fs.realpathSync.native(repoRoot)) return env;
  } catch { /* A missing worktree cannot own this index. */ }
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key];
  return env;
}

function gitList(repoRoot, args) {
  const desktopTop = ['js', 'cjs', 'mjs'].map((x) => `:(glob)desktop/*.${x}`);
  return spawnSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', ...args, '--', ...CUSTOMER_SCOPES, ...desktopTop], {
    cwd: repoRoot, env: gitEnv(repoRoot), encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true,
  });
}

function isGitTop(repoRoot) {
  const r = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: repoRoot, env: gitEnv(repoRoot), encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) return false;
  const real = (p) => { try { return fs.realpathSync.native(path.resolve(p)).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); } };
  return real(String(r.stdout).trim()) === real(repoRoot);
}

function listScopeFiles(repoRoot, violations, sizes) {
  const { JS_EXT } = require('./purge-gate/module-refs.mjs');
  let tracked;
  if (isGitTop(repoRoot)) {
    const r = gitList(repoRoot, ['-t', '-co', '--exclude-standard']);
    if (r.status === 0) {
      const files = new Set();
      for (const line of r.stdout.split('\0')) {
        if (!line) continue;
        const f = line.slice(2);
        // git ls-files -d는 모든 미디어도 다시 연다. 추적 파일의 삭제만 lstat으로 확인하고
        // 링크 자체, 미추적 파일과 skip-worktree 항목은 기존대로 실제 읽기까지 보낸다.
        if (line.startsWith('H ')) {
          try {
            const st = fs.lstatSync(path.join(repoRoot, f), { throwIfNoEntry: false });
            if (!st) continue;
            if (st.isFile() && JS_EXT.test(f)) sizes.set(f, st.size);
          }
          catch (e) { violations.push(ioViolation(f, e)); }
        }
        files.add(f);
      }
      tracked = files;
    } else {
      violations.push({ rule: 'io_read_error', path: repoRoot, error: `git ls-files 실패: ${String(r.stderr).trim()}` });
      return [];
    }
  }
  // Git에서는 디렉터리 링크 아래의 파일을 열거하지 않는다.
  const files = tracked || new Set();
  const links = new Set();
  const visited = new Set();
  const base = fs.realpathSync.native(repoRoot);
  const walkDir = (abs, rel, alias = false) => {
    let ents;
    try { ents = fs.readdirSync(abs, { withFileTypes: true }); }
    catch (e) { violations.push(ioViolation(rel, e)); return; }
    for (const e of ents) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const next = rel + '/' + e.name;
      const file = path.join(abs, e.name);
      if (e.isDirectory()) walkDir(file, next, alias);
      else if (e.isSymbolicLink()) {
        try {
          if (fs.statSync(file).isFile()) {
            if (!tracked || alias) files.add(next);
          } else {
            links.add(next);
            files.delete(next);
          }
        } catch (err) {
          files.delete(next);
          violations.push(ioViolation(next, err));
        }
      } else if (!tracked || alias) files.add(next);
    }
  };
  for (const s of CUSTOMER_SCOPES) {
    const rel = s.replace(/\/$/, '');
    const abs = path.join(repoRoot, rel);
    try {
      const st = fs.lstatSync(abs);
      if (s.endsWith('/') && (st.isSymbolicLink() || fs.realpathSync.native(abs) !== path.join(base, rel))) links.add(rel);
      else if (st.isDirectory()) walkDir(abs, rel);
      else if (!tracked) files.add(rel);
    } catch (e) { if (e.code !== 'ENOENT') violations.push(ioViolation(rel, e)); }
  }
  if (!tracked) try {
    for (const e of fs.readdirSync(path.join(repoRoot, 'desktop'), { withFileTypes: true })) {
      if (isFileOrLink(e, path.join(repoRoot, 'desktop')) && DESKTOP_TOP_JS.test(`desktop/${e.name}`)) files.add('desktop/' + e.name);
    }
  } catch (e) { if (e.code !== 'ENOENT') violations.push(ioViolation('desktop', e)); }
  const queue = [...links].sort();
  links.clear();
  for (const file of queue) {
    const abs = path.join(repoRoot, file);
    let real;
    try { real = fs.realpathSync.native(abs); }
    catch (e) { violations.push(ioViolation(file, e)); continue; }
    const resolved = path.relative(base, real).split(path.sep).join('/').normalize('NFC');
    if (resolved === '..' || resolved.startsWith('../') || path.isAbsolute(resolved)) {
      violations.push({ rule: 'symlink_escape', path: file, real });
      continue;
    }
    if (isHardForbiddenPath(resolved) || isInternalToolPath(resolved)) {
      violations.push({ rule: 'hard_forbidden_reference', file, line: 1, kind: 'symlink', resolved });
    }
    if (!isInCustomerScope(resolved + '/')) {
      violations.push({ rule: 'symlink_outside_scope', file, line: 1, resolved });
      if (resolved.toLowerCase() !== file.toLowerCase()) continue;
    }
    if (visited.has(real)) continue;
    visited.add(real);
    walkDir(abs, file, true);
    for (const link of links) queue.push(link);
    links.clear();
  }
  return [...files];
}

function isFileOrLink(ent, dir) {
  if (!ent.isSymbolicLink()) return ent.isFile();
  try { return fs.statSync(path.join(dir, ent.name)).isFile(); } catch { return true; }
}

const PKG_PATH_FIELDS = ['main', 'module', 'browser', 'bin', 'exports', 'imports', 'types', 'typings'];
const PKG_SPEC_FIELDS = ['overrides', 'resolutions'];
const LOCAL_SPEC = /^(?:file:|link:|\.{1,2}(?:[\\/]|$)|[\\/])/iu;

const WIN_ABSOLUTE = /^(?:(?:file|link):\/{0,3})?[A-Za-z]:|^(?:(?:file|link):)?(?:\\\\|\/\/(?!\/))/iu;

function pkgPathViolation(rel, field, value, pathLike) {
  const raw = String(value).trim();
  if (WIN_ABSOLUTE.test(raw)) return { rule: 'package_local_path', file: rel, field, spec: raw, resolved: null };
  if (!raw || !(pathLike || LOCAL_SPEC.test(raw))) return null;
  if (/^[a-z][a-z0-9+.-]*:/iu.test(raw) && !/^(?:file|link):/iu.test(raw)) return null;
  const spec = raw.replace(/^(?:file|link):/iu, '').replace(/\\/g, '/');
  const dir = path.posix.dirname(rel);
  const target = spec.startsWith('/') ? null : path.posix.normalize(path.posix.join(dir === '.' ? '' : dir, spec)).replace(/\/+$/u, '');
  const out = { rule: 'package_local_path', file: rel, field, spec: raw, resolved: target };
  if (!target || target === '..' || target.startsWith('../')) return out;
  if (isHardForbiddenPath(target) || isInternalToolPath(target)) return out;
  const inPkg = dir === '.' || target === dir || target.startsWith(`${dir}/`);
  return inPkg || isInCustomerScope(target) || isInCustomerScope(`${target}/`) ? null : out;
}

function depViolations(rel, text) {
  let pkg;
  try { pkg = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { return [{ rule: 'parse_failed', file: rel, error: e.message }]; }
  const out = [];
  const tokenHit = (s) => FORBIDDEN_ENTRY_TOKENS.some((tok) => String(s).toLowerCase().includes(tok.toLowerCase()));
  for (const field of [...PKG_PATH_FIELDS, ...PKG_SPEC_FIELDS]) {
    const v = pkg && pkg[field];
    if (v === undefined || v === null) continue;
    const pairs = [];
    const walkVal = (x) => (typeof x === 'string' ? pairs.push(x) : Array.isArray(x) ? x.forEach(walkVal) : x && typeof x === 'object' && Object.entries(x).forEach(([k, y]) => { pairs.push(k); walkVal(y); }));
    walkVal(v);
    for (const s of pairs) if (tokenHit(s)) out.push({ rule: 'package_dependency', file: rel, field, dependency: s });
    const pathLike = PKG_PATH_FIELDS.includes(field) && field !== 'browser' && field !== 'imports';
    for (const s of collectStrings(v)) { const bad = pkgPathViolation(rel, field, s, pathLike); if (bad) out.push(bad); }
  }
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies']) {
    const deps = pkg && pkg[field];
    if (!deps) continue;
    const entries = Array.isArray(deps) ? deps.map((d) => [d, '']) : Object.entries(deps);
    for (const [name, spec] of entries) {
      if (tokenHit(`${name} ${spec}`)) out.push({ rule: 'package_dependency', file: rel, field, dependency: name, spec });
      else if (typeof spec === 'string') { const bad = pkgPathViolation(rel, field, spec, false); if (bad) out.push(bad); }
    }
  }
  return out;
}

const EXTERNAL_SPEC = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|data:|mailto:|javascript:)/iu;

/** HTML 속성·importmap 값 하나를 저장소 경로 후보로 바꾼다. 쿼리·조각은 정규화 전에 뗀다(B1). */
function htmlSpecCandidates(rel, rawSpec) {
  const spec = String(rawSpec).trim().split(/[?#]/u)[0];
  if (!spec || EXTERNAL_SPEC.test(spec) || spec.includes('${') || spec.includes('{{')) return [];
  if (spec.startsWith('/')) {
    // 루트 상대: 사이트 뿌리가 저장소 뿌리일 수도, 체험 폴더일 수도 있다 — 둘 다 본다
    const out = [path.posix.normalize(spec.slice(1))];
    const m = rel.match(/^(experiences\/[^/]+)\//u);
    if (m) out.push(path.posix.normalize(`${m[1]}/${spec.slice(1)}`));
    return out.filter((p) => p && !p.startsWith('..'));
  }
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
  return joined.startsWith('..') ? [] : [joined];
}

function desktopEntryFiles(repoRoot, textCache) {
  let pkg;
  try {
    const text = fs.readFileSync(path.join(repoRoot, 'desktop', 'package.json'), 'utf8');
    textCache.set('desktop/package.json', text);
    pkg = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch { return []; }
  return collectStrings([pkg && pkg.main, pkg && pkg.exports, pkg && pkg.bin])
    .map((s) => (WIN_ABSOLUTE.test(s.trim()) || /^[\\/]/u.test(s.trim()) ? s : path.posix.normalize(`desktop/${s.replace(/\\/g, '/').replace(/^\.\//, '')}`)));
}

function collectStrings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collectStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => collectStrings(x, out));
  return out;
}

/** 검사 1: 소스 모듈 그래프 격리 */
export function checkSourceIsolation(repoRoot) {
  const { preloadSources, probeLocal } = require('./purge-gate/source-batch.mjs');
  const { createModuleRefExtractor, JS_EXT, lineLookup } = require('./purge-gate/module-refs.mjs');
  const violations = [];
  let st;
  try { st = fs.statSync(repoRoot); } catch (e) { st = null; }
  if (!st || !st.isDirectory()) {
    violations.push({ rule: 'invalid_repo_root', path: repoRoot, error: '저장소 루트가 없거나 폴더가 아니다' });
    return { violations, scanned: 0 };
  }
  const sizes = new Map();
  const files = listScopeFiles(repoRoot, violations, sizes);
  const forcedEntries = new Set();
  const textCache = new Map();
  // GA36: 디렉터리형 main("bootstrap" → desktop/bootstrap/index.js)·확장자 생략 진입점도 실제 파일로 푼다
  const ENTRY_SUFFIXES = ['', '.js', '.cjs', '.mjs', '/index.js', '/index.cjs', '/index.mjs'];
  for (const f0 of desktopEntryFiles(repoRoot, textCache)) {
    const outside = { rule: 'desktop_entry_outside_scope', file: 'desktop/package.json', resolved: f0 };
    const inDesktop = f0.startsWith('desktop/');
    if (!inDesktop && !isInCustomerScope(f0)) { violations.push(outside); continue; } // GA27
    let f = null;
    for (const suf of ENTRY_SUFFIXES) {
      try { if (fs.statSync(path.join(repoRoot, `${f0}${suf}`)).isFile()) { f = `${f0}${suf}`.normalize('NFC'); break; } } catch { /* 다음 후보 */ }
    }
    if (!f) { if (!inDesktop) violations.push(outside); continue; } // 없는 진입
    forcedEntries.add(f);
    if (!files.includes(f)) files.push(f);
  }

  // 격리 판정은 형제 저장소의 상수 사용처 마스킹을 쓰지 않는다. 경로 분석은 동일하다.
  const extract = createModuleRefExtractor({ includeUsage: false });
  // The shared parser only recognizes ./ and ../ as module prefixes.
  const windowsPrefix = /(["'\x60]\.{1,2})\\\\/u;
  const extractModuleRefs = (text, file) => extract(text.replace(/(["'\x60]\.{1,2})\\\\/gu, '$1/'), file);
  const readText = (rel) => {
    if (textCache.has(rel)) return textCache.get(rel);
    let text = null;
    try { text = fs.readFileSync(path.join(repoRoot, rel), 'utf8'); }
    catch (e) { violations.push(ioViolation(rel, e)); }
    textCache.set(rel, text);
    return text;
  };
  const refsCache = new Map();
  const refsOf = (rel, text) => {
    if (refsCache.has(rel) && !windowsPrefix.test(text)) return refsCache.get(rel);
    let refs = [];
    try { refs = extractModuleRefs(text, rel); } catch (e) { violations.push({ rule: 'parse_failed', file: rel, error: e.message }); }
    refsCache.set(rel, refs);
    return refs;
  };
  const existsCache = new Map();
  let realRoot = null;
  try { realRoot = fs.realpathSync.native(repoRoot); } catch (e) { violations.push(ioViolation(repoRoot, e)); }
  const resolveLocal = (rel, errors = violations) => {
    if (!rel) return null;
    if (existsCache.has(rel)) return existsCache.get(rel);
    const hit = probeLocal(repoRoot, realRoot, rel, errors);
    if (errors === violations || !errors.length) existsCache.set(rel, hit);
    return hit;
  };

  // GA15·카본 A4: 법인 전용 모듈로 이어질 수 있는 모든 접두어
  const leadsToCorporate = (raw, slash) => {
    const p = `${String(raw).replace(/\/+$/u, '')}${slash ? '/' : ''}`.normalize('NFC').toLowerCase();
    if (['', '/', 'packages', 'tools'].includes(p) || p.startsWith('tools/')) return true;
    if (p.startsWith('packages/')) return !/^packages\/(?:synk-core|motif|atlas)\//u.test(p);
    return !slash && ['packages/', 'tools/'].some((d) => d.startsWith(p));
  };
  const corpParent = (ref) => ref.dynamic && ['dynamic-import', 'require', 'import', 'dynamic-unknown'].includes(ref.kind)
    && (ref.prefixes || []).find((p) => leadsToCorporate(p, ref.prefixDanglingSlash));
  const KERNEL_TOKEN = /(?<![A-Za-z0-9_-])origin-kernel(?![A-Za-z0-9_-])/iu;

  // GB18: 범위 밖 모듈에서 시작하는 전이 그래프 요약 (시작점·도구허용 여부별 메모)
  const reachMemo = new Map();
  const reachFrom = (start, allowTools) => {
    const key = `${start}|${allowTools}`;
    if (reachMemo.has(key)) return reachMemo.get(key);
    const found = [];
    const seen = new Set([key]);
    const queue = [{ rel: start, allowTools, chain: [start] }];
    while (queue.length) {
      const cur = queue.shift();
      if (!isSourceFile(cur.rel)) continue;
      const text = readText(cur.rel);
      if (text === null) continue;
      const tok = text.match(KERNEL_TOKEN);
      if (tok) found.push({ kind: 'hard', resolved: 'origin-kernel', chain: cur.chain, line: text.slice(0, tok.index).split('\n').length, file: cur.rel });
      const why = tok ? null : forbiddenTextReason(text, cur.rel);
      if (why) found.push({ kind: 'hard', resolved: why, chain: cur.chain, line: 1, file: cur.rel });
      for (const ref of fileRefs(cur.rel, text)) {
        const cands = [ref.static, ...(ref.tails || [])].filter(Boolean);
        const hard = cands.find(isHardForbiddenPath)
          || (ref.dynamic && (ref.prefixes || []).find(isHardForbiddenPath)) || corpParent(ref);
        if (hard != null && hard !== false) { found.push({ kind: 'hard', resolved: hard || '(저장소 뿌리)', chain: cur.chain, line: ref.line, file: cur.rel }); continue; }
        // GA21: 범위 밖 중간 모듈의 미해석 동적 참조가 tools/ 아래를 향하면 어디에 닿을지 모르므로 기록한다
        if (ref.dynamic && ['dynamic-import', 'require', 'import'].includes(ref.kind) && (ref.prefixes || []).some(isInternalToolPath)) {
          if (!cur.allowTools) found.push({ kind: 'tool', resolved: ref.prefixes.find(isInternalToolPath), chain: cur.chain, line: ref.line, file: cur.rel });
          continue;
        }
        if (!MODULE_KINDS.has(ref.kind) || !ref.static) continue;
        const next = resolveLocal(ref.static);
        if (!next) continue;
        if (isHardForbiddenPath(next)) { found.push({ kind: 'hard', resolved: next, chain: cur.chain, line: ref.line, file: cur.rel }); continue; }
        if (isInCustomerScope(next)) continue; // 범위 안 파일은 그 자체로 직접 검사한다
        const isTool = isInternalToolPath(next);
        if (isTool && !cur.allowTools) found.push({ kind: 'tool', resolved: next, chain: cur.chain, line: ref.line, file: cur.rel });
        const nextAllow = cur.allowTools || isTool;
        const k = `${next}|${nextAllow}`;
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push({ rel: next, allowTools: nextAllow, chain: [...cur.chain, next] });
      }
    }
    reachMemo.set(key, found);
    return found;
  };

  // 이 파일이 가리키는 모듈·경로 참조 모음 (HTML은 속성 + importmap + 인라인 스크립트, GC8: 로컬 모듈로 이어 붙인다)
  const htmlCache = new Map();
  const fileRefs = (rel, text, errors = violations) => {
    if (!HTML_EXT.test(rel)) return refsOf(rel, text);
    if (htmlCache.has(rel)) return htmlCache.get(rel);
    const refs = [];
    const lineAt = lineLookup(text);
    // GC10: 따옴표 없는 속성값도 뽑는다
    const specs = [...text.matchAll(/\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/giu)].map((m) => ({ spec: m[1] ?? m[2] ?? m[3], line: lineAt(m.index) }));
    for (const m of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/giu)) {
      const attrs = m[1];
      const body = m[2];
      const baseLine = lineAt(m.index);
      if (/\btype\s*=\s*["']?importmap/iu.test(attrs)) {
        let map;
        try { map = JSON.parse(body); } catch (e) { errors.push({ rule: 'parse_failed', file: rel, line: baseLine, kind: 'importmap', error: e.message }); continue; }
        for (const s of collectStrings(map)) specs.push({ spec: s, line: baseLine });
        continue;
      }
      if (!body.trim()) continue; // GC10: src가 있어도 인라인 본문까지 본다
      const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/iu) || [])[1];
      if (type && !/^(?:module|text\/javascript|application\/javascript|text\/babel)$/iu.test(type)) continue;
      let inline = [];
      try { inline = extractModuleRefs(body, rel.replace(HTML_EXT, '.inline.mjs')); }
      catch (e) { errors.push({ rule: 'parse_failed', file: rel, line: baseLine, kind: 'inline_script', error: e.message }); }
      for (const r of inline) refs.push({ ...r, line: baseLine + r.line - 1, inline: true });
    }
    for (const { spec, line } of specs) {
      const cands = htmlSpecCandidates(rel, spec);
      if (!cands.length) continue;
      refs.push({ kind: 'html', line, static: cands.find((c) => resolveLocal(c, errors)) || cands[0], tails: cands, raw: String(spec).slice(0, 200) });
    }
    if (errors === violations || !errors.length) htmlCache.set(rel, refs);
    return refs;
  };

  // JS를 병렬로 읽는 동안 주 스레드에서 HTML을 해석한다. 실패는 본 검사 순서에 맞춰 기록한다.
  const prepareHtml = () => {
    for (const rel of files) {
      if (!HTML_EXT.test(rel) || rel.includes('/node_modules/')) continue;
      let text;
      try { text = fs.readFileSync(path.join(repoRoot, rel), 'utf8'); } catch { continue; }
      textCache.set(rel, text);
      fileRefs(rel, text, []);
    }
  };
  preloadSources({ root: repoRoot, realRoot, files, sizes, texts: textCache, refs: refsCache, existsCache, prepareHtml });

  // GC9: 런타임 파일에서 import 사슬로 닿은 범위 안 파일은 scripts/ 등에 있어도 런타임으로 본다
  const runtimeReached = new Set();
  const isSourceFile = (rel) => JS_EXT.test(rel) || HTML_EXT.test(rel);
  // GA37: 범위 밖 로컬 모듈도 중간 고리로 관통해, 그 너머에서 다시 고객 범위의 비런타임 파일로 들어오면 런타임으로 본다
  const normalized = files.map((f) => f.normalize('NFC'));
  const queue = normalized.filter((f) => !f.includes('/node_modules/') && isSourceFile(f) && (forcedEntries.has(f) || !isNonRuntimeFile(f)));
  const visitedRuntime = new Set(queue);
  // GA20: desktop 런타임(강제 진입점 포함)에서 사슬로 닿은 파일 — 레거시 공유 쌍 면제를 받지 못한다
  const desktopRoots = queue.filter((f) => forcedEntries.has(f) || (f.startsWith('desktop/') && !isNonRuntimeFile(f)));
  const desktopReached = new Set(desktopRoots);
  const runtimeBfs = (q, visited, onReach) => {
    while (q.length) {
      const cur = q.shift();
      const text = readText(cur);
      if (text === null) continue;
      const real = resolveLocal(cur);
      for (const ref of real && real !== cur ? [...fileRefs(cur, text), ...fileRefs(real, text)] : fileRefs(cur, text)) {
        if (!MODULE_KINDS.has(ref.kind) || !ref.static) continue;
        const r = resolveLocal(ref.static);
        if (!r || r.includes('/node_modules/') || !isSourceFile(r) || visited.has(r) || isHardForbiddenPath(r)) continue;
        visited.add(r);
        onReach(r);
        q.push(r);
      }
    }
  };
  runtimeBfs(queue, visitedRuntime, (r) => { if (isInCustomerScope(r) && isNonRuntimeFile(r)) runtimeReached.add(r); });
  runtimeBfs([...desktopRoots], desktopReached, () => {});
  const listed = new Set(normalized);
  for (const r of visitedRuntime) if (isInCustomerScope(r) && !listed.has(r) && !r.includes('/node_modules/')) { files.push(r); normalized.push(r); listed.add(r); }

  let scanned = 0;
  for (const [index, rel] of normalized.entries()) {
    const rel0 = files[index];
    if (rel.includes('/node_modules/')) continue;
    const isPkgJson = rel === 'package.json' || rel.endsWith('/package.json');
    const isHtml = HTML_EXT.test(rel);
    if (!JS_EXT.test(rel) && !isPkgJson && !isHtml) continue;
    const text = readText(rel0);
    textCache.delete(rel0);
    if (text === null) continue;
    scanned += 1;
    const km = text.match(KERNEL_TOKEN);
    if (km) violations.push({ rule: 'origin_kernel_token', file: rel, line: text.slice(0, km.index).split('\n').length });
    const nonRuntime = isNonRuntimeFile(rel) && !runtimeReached.has(rel) && !forcedEntries.has(rel);
    const selfReal = resolveLocal(rel);
    if (selfReal && selfReal !== rel && (isHardForbiddenPath(selfReal) || (!nonRuntime && isInternalToolPath(selfReal)))) {
      violations.push({ rule: 'hard_forbidden_reference', file: rel, line: 1, kind: 'symlink', resolved: selfReal });
    }
    // GA28: 범위 안 링크는 링크·실제 경로 양쪽 기준으로 푼다
    const linked = !!selfReal && selfReal !== rel; // GA12: 대소문자만 다른 폴더도 다른 경로다
    if (linked && !isInCustomerScope(selfReal)) violations.push({ rule: 'symlink_outside_scope', file: rel, line: 1, resolved: selfReal });
    if (isPkgJson) { violations.push(...depViolations(rel, text), ...(linked ? depViolations(selfReal, text) : [])); continue; }

    const refs = linked ? [...fileRefs(rel, text), ...fileRefs(selfReal, text)] : fileRefs(rel, text);

    for (const ref of refs) {
      const candidates = [ref.static, ...(ref.tails || [])].filter(Boolean);
      const hard = candidates.find(isHardForbiddenPath) || candidates.map((p) => resolveLocal(p)).find((p) => p && isHardForbiddenPath(p));
      if (hard) { violations.push({ rule: 'hard_forbidden_reference', file: rel, line: ref.line, kind: ref.kind, resolved: hard, raw: ref.raw }); continue; }
      if (ref.dynamic && (ref.prefixes || []).some((p) => isHardForbiddenPath(p))) {
        violations.push({ rule: 'hard_forbidden_dynamic', file: rel, line: ref.line, kind: ref.kind, prefix: ref.prefixes.find(isHardForbiddenPath), raw: ref.raw });
        continue;
      }
      const parentHit = corpParent(ref);
      if (parentHit !== undefined && parentHit !== false) {
        violations.push({ rule: 'dynamic_corporate_parent_reference', file: rel, line: ref.line, kind: ref.kind, prefix: parentHit, raw: ref.raw });
        continue;
      }
      if (!MODULE_KINDS.has(ref.kind) || !ref.static) continue;
      const resolved = resolveLocal(ref.static);
      const target = resolved || ref.static;
      // GA20: 레거시 공유 쌍은 그 체험 파일의 독립 스캔에서만 면제다 — desktop 런타임에서 사슬로 닿았으면 면제하지 않는다
      const legacy = !desktopReached.has(rel) && (LEGACY_SET.has(`${rel}=>${target}`) || LEGACY_SET.has(`${rel}=>${ref.static}`));
      const toolHit = isInternalToolPath(target) ? target : (ref.kind === 'html' ? (ref.tails || []).find(isInternalToolPath) : null);
      if (!nonRuntime && toolHit && !legacy) {
        violations.push({ rule: 'runtime_internal_tool_reference', file: rel, line: ref.line, kind: ref.kind, resolved: toolHit, raw: ref.raw });
      }
      // 범위 밖 로컬 모듈 → 전이 그래프를 끝까지 따라간다
      if (resolved && !isInCustomerScope(resolved)) {
        const allowTools = isInternalToolPath(resolved); // 첫 고리의 tools 판정은 바로 위에서 이미 끝났다
        for (const f of reachFrom(resolved, allowTools)) {
          if (f.kind === 'hard') {
            violations.push({ rule: 'transitive_hard_forbidden', file: rel, line: ref.line, via: f.chain, viaFile: f.file, viaLine: f.line, resolved: f.resolved });
          } else if (!nonRuntime) {
            violations.push({ rule: 'transitive_internal_tool_reference', file: rel, line: ref.line, via: f.chain, viaFile: f.file, viaLine: f.line, resolved: f.resolved });
          }
        }
      }
    }
  }
  if (scanned === 0) violations.push({ rule: 'invalid_repo_root', path: repoRoot, error: '고객 범위에서 검사한 소스 파일이 0개다' });
  return { violations: dedupeViolations(violations), scanned };
}

function dedupeViolations(list) {
  const seen = new Set();
  return list.filter((v) => {
    const k = JSON.stringify([v.rule, v.file, v.line, v.resolved, v.viaFile, v.path, v.field, v.dependency, v.spec, v.prefix, v.viaLine, v.kind, v.reason]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ───────────────────────── 검사 2: 산출물 ─────────────────────────

const SECRET_BASENAME = /^(?:\.env(?:\.(?!example$|sample$|template$|dist$)[^/]+)?|id_(?:rsa|dsa|ecdsa|ed25519)|.*\.(?:pem|key|p12|pfx|jks|keystore|ppk|asc|gpg)|.*service[-_]?account.*\.json|credentials\.json|client_secret.*\.json|\.npmrc|\.netrc|\.pgpass|secrets?\.(?:json|ya?ml|toml))$/iu;

export function forbiddenEntryReason(entryPath) {
  const p = entryPath.replace(/\\/g, '/').normalize('NFC');
  const lower = p.toLowerCase();
  for (const tok of FORBIDDEN_ENTRY_TOKENS) if (lower.includes(tok.toLowerCase().normalize('NFC'))) return `corporate_internal:${tok}`;
  if (/(^|\/)tools\/(?:lib\/)?오리진/u.test(lower)) return 'corporate_internal:오리진';
  // GC14·GA12: 번들 안 루트 내부 도구 경로 유입 — 번들 최상위 tools/, 상대 상위 참조 ../tools/, tools/ 바로 아래 lib/·스크립트·한글 도구명.
  // 공개 문서의 하위 정적 폴더(dist/help/tools/index.html)와 서드파티 node_modules 안의 tools 폴더는 제외
  if (!/(^|\/)node_modules\//u.test(lower) && (
    /^tools\//u.test(lower)
    || /(?:^|\/)\.\.\/(?:.+\/)?tools\//u.test(lower)
    || /(?:^|\/)tools\/(?:lib\/|[^/]+\.(?:[cm]?js|py|ps1)$|[^/]*[가-힣])/u.test(lower)
  )) return 'internal_tools_path';
  const base = p.split('/').pop();
  if (SECRET_BASENAME.test(base)) return `secret_file:${base}`;
  return null;
}

const corrupt = (msg) => Object.assign(new Error(msg), { code: 'CORRUPT_ARCHIVE' });

export const MAX_ARCHIVE_ENTRY_BYTES = 32 * 1024 * 1024;
export const MAX_ARCHIVE_TOTAL_BYTES = 256 * 1024 * 1024;
export const MAX_ARCHIVE_ENTRIES = 20_000;
export const MAX_ARCHIVE_DEPTH = 4;

const archiveLimit = (rule, msg) => Object.assign(corrupt(msg), { rule });
function checkEntrySize(size, name) {
  if (size > MAX_ARCHIVE_ENTRY_BYTES) throw archiveLimit('archive_entry_too_large', `아카이브 항목이 32 MiB를 넘는다: ${name}`);
}

// 최상위 번들 하나의 모든 ZIP, ASAR와 그 안의 아카이브가 같은 한도를 쓴다.
// 읽기 전 선언 크기로 예약하고, 해제한 바이트 수가 다르면 손상으로 차단한다.
function archiveBudget() {
  let count = 0, bytes = 0;
  return {
    count(n) {
      count += n;
      if (count > MAX_ARCHIVE_ENTRIES) throw archiveLimit('archive_too_many_entries', '아카이브 항목이 20,000개를 넘는다');
    },
    reserve(size, name) {
      checkEntrySize(size, name);
      if (!Number.isSafeInteger(size) || size < 0) return; // ASAR의 잘못된 크기는 corrupt_asar_entry로 보고한다
      bytes += size;
      if (bytes > MAX_ARCHIVE_TOTAL_BYTES) throw archiveLimit('archive_total_too_large', '아카이브 해제 크기 합이 256 MiB를 넘는다');
    },
  };
}

export function readAsarEntries(source, budget = archiveBudget()) {
  const isBuf = Buffer.isBuffer(source); const fd = isBuf ? null : fs.openSync(source, 'r');
  const total = isBuf ? source.length : fs.fstatSync(fd).size;
  const read = (pos, len) => {
    if (pos < 0 || pos + len > total) throw corrupt(`asar 범위 밖 읽기(${pos}+${len} > ${total})`);
    if (isBuf) return source.subarray(pos, pos + len);
    const b = Buffer.alloc(len); const n = len ? fs.readSync(fd, b, 0, len, pos) : 0;
    if (n !== len) throw corrupt(`asar 읽은 바이트 ${n} ≠ ${len}`);
    return b;
  };
  try {
    if (total < 16) throw new Error('asar 헤더가 짧다');
    const sizeBuf = read(0, 8);
    if (sizeBuf.readUInt32LE(0) !== 4) throw new Error('asar 크기 pickle 머리가 4가 아니다');
    const headerSize = sizeBuf.readUInt32LE(4);
    if (headerSize < 8 || headerSize > total - 8) throw new Error(`asar 헤더 크기 이상: ${headerSize}`);
    const dataStart = 8 + headerSize;
    const header = read(8, headerSize);
    const payload = header.readUInt32LE(0);
    const jsonLen = header.readUInt32LE(4);
    if (payload + 4 > headerSize || jsonLen > payload - 4) throw new Error('asar 헤더 pickle 길이 이상');
    const json = JSON.parse(header.slice(8, 8 + jsonLen).toString('utf8'));
    // GC16: 뿌리 files가 없거나 객체가 아니면 손상 번들
    if (!json || !json.files || typeof json.files !== 'object' || Array.isArray(json.files)) {
      throw Object.assign(new Error('asar 헤더 뿌리 files가 없거나 객체가 아니다'), { code: 'EMPTY_OR_CORRUPT' });
    }
    const out = [], payloads = [];
    const walkNode = (node, prefix) => {
      const filesObj = node && node.files;
      if (!filesObj || typeof filesObj !== 'object') return;
      for (const [name, child] of Object.entries(filesObj)) {
        const rel = prefix ? `${prefix}/${name}` : name;
        if (escapesRoot(name) || escapesRoot(rel)) throw corrupt(`asar 항목이 번들 밖을 가리킨다: ${rel}`);
        budget.count(1);
        if (child && child.files) { out.push({ path: rel, dir: true }); walkNode(child, rel); continue; }
        const e = { path: rel, dir: false, unpacked: !!(child && child.unpacked === true), link: child && child.link };
        // 외부 바이너리는 이름과 실제 크기만 대조한다. 인라인 항목은 종류와 무관하게 읽는다.
        if (!e.link && (!e.unpacked || needsBundleRead(rel))) budget.reserve(child?.size, rel);
        if (e.unpacked && !e.link) {
          e.size = child.size;
          if (!Number.isSafeInteger(e.size) || e.size < 0) e.corrupt = `unpacked size ${e.size}`;
        } else if (!e.link) {
          const off = child && typeof child.offset === 'string' && /^\d+$/u.test(child.offset) ? Number(child.offset) : (Number.isSafeInteger(child && child.offset) ? child.offset : NaN);
          const size = child && child.size;
          if (!Number.isSafeInteger(off) || off < 0 || !Number.isSafeInteger(size) || size < 0 || dataStart + off + size > total) e.corrupt = `offset ${child && child.offset} · size ${size}`;
          else payloads.push([e, dataStart + off, size]);
        }
        out.push(e);
      }
    };
    walkNode(json, '');
    // 개수와 누적 크기를 헤더 전체에서 먼저 확인한 뒤에만 본문을 읽는다.
    for (const [entry, offset, size] of payloads) {
      const buf = read(offset, size);
      entry.bytes = () => Buffer.from(buf);
    }
    return out;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

function checkZipExtra(extra, raw) {
  let unicode = false;
  while (extra.length) {
    if (extra.length < 4) throw corrupt('zip 확장 필드 손상');
    const end = 4 + extra.readUInt16LE(2);
    if (end > extra.length) throw corrupt('zip 확장 필드 범위 이상');
    if (extra.readUInt16LE(0) === 0x7075) {
      if (unicode || end <= 9 || extra[4] !== 1 || extra.readUInt32LE(5) !== zlib.crc32(raw)
          || !extra.subarray(9, end).equals(raw) || !Buffer.from(raw.toString('utf8')).equals(raw)) {
        throw corrupt('zip 유니코드 경로 불일치');
      }
      unicode = true;
    }
    extra = extra.subarray(end);
  }
}

export function readZipEntries(buf, budget = archiveBudget()) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) !== 0x06054b50 || i + 22 + buf.readUInt16LE(i + 20) !== buf.length) continue;
    if (eocd !== -1) throw corrupt('zip 끝 레코드 중복');
    eocd = i;
  }
  if (eocd < 0) throw corrupt('zip 끝 레코드가 없다');
  const [count, cdSize, cdOff] = [buf.readUInt16LE(eocd + 10), buf.readUInt32LE(eocd + 12), buf.readUInt32LE(eocd + 16)];
  if (buf.readUInt32LE(eocd + 4) || count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff || cdOff + cdSize !== eocd) throw corrupt('zip 중앙 디렉터리 범위 이상(zip64 미지원)');
  const out = [];
  budget.count(count);
  if (buf.readUInt16LE(eocd + 8) !== count) throw corrupt('zip 중앙 디렉터리 항목 수 불일치');
  const starts = [cdOff];
  let nextOf = null; // 로컬 헤더 → 바로 다음 레코드의 자리
  const limitOf = (lho) => {
    if (!nextOf) { starts.sort((a, b) => a - b); nextOf = new Map(starts.map((s, i) => [s, starts[i + 1]])); }
    return nextOf.get(lho) ?? cdOff;
  };
  let p = cdOff;
  for (let k = 0; k < count; k += 1) {
    if (p + 46 > eocd || buf.readUInt32LE(p) !== 0x02014b50) throw corrupt('zip 중앙 디렉터리 항목 손상');
    const link = ((buf.readUInt32LE(p + 38) >>> 16) & 0o170000) === 0o120000 ? `symlink(madeBy ${buf.readUInt16LE(p + 4) >>> 8})` : undefined; // GA5
    const crc = buf.readUInt32LE(p + 16);
    const [flags, method, csize, usize, nlen, lho] = [buf.readUInt16LE(p + 8), buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt32LE(p + 24), buf.readUInt16LE(p + 28), buf.readUInt32LE(p + 42)];
    const raw = buf.subarray(p + 46, p + 46 + nlen);
    if (!nlen || raw.includes(0) || buf.readUInt16LE(p + 34)) throw corrupt('zip 파일명 또는 디스크 번호 이상');
    const name = raw.toString('utf8');
    checkZipExtra(buf.subarray(p + 46 + nlen, p + 46 + nlen + buf.readUInt16LE(p + 30)), raw);
    p += 46 + nlen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    starts.push(lho);
    budget.reserve(usize, name);
    if (method !== 0 && method !== 8) throw corrupt(`zip 미지원 압축 방식 ${method}: ${name}`);
    if (lho + 30 > cdOff || buf.readUInt32LE(lho) !== 0x04034b50) throw corrupt(`zip 로컬 헤더 손상: ${name}`);
    const localNameEnd = lho + 30 + buf.readUInt16LE(lho + 26);
    const localEnd = localNameEnd + buf.readUInt16LE(lho + 28);
    if (localEnd > cdOff || !raw.equals(buf.subarray(lho + 30, localNameEnd))) throw corrupt('zip 로컬 파일명 불일치');
    checkZipExtra(buf.subarray(localNameEnd, localEnd), raw);
    const lflags = buf.readUInt16LE(lho + 6);
    checkEntrySize(buf.readUInt32LE(lho + 22), name);
    if ((flags | lflags) & 0x2041) throw corrupt(`zip 암호화 항목: ${name}`);
    if (buf.readUInt16LE(lho + 8) !== method) throw corrupt(`zip 압축 방식 불일치: ${name}`);
    if (method === 0 && csize !== usize) throw corrupt(`zip 무압축 크기 불일치: ${name}`);
    if (escapesRoot(name)) throw corrupt(`zip 항목이 번들 밖을 가리킨다: ${name}`);
    // GA9: 디렉터리 항목도 일반 항목과 같은 헤더 · 플래그 · 크기 · CRC · 데이터 디스크립터 검사를 모두 마친 뒤에만 폴더로 받는다
    const bytes = () => {
      if ((flags & 8) !== (lflags & 8)) throw corrupt(`zip 디스크립터 플래그 불일치: ${name}`);
      // GA14: 데이터 디스크립터를 쓰지 않으면 로컬 헤더의 CRC·크기도 중앙 디렉터리와 같아야 한다
      if (!(lflags & 8) && [crc, csize, usize].some((v, i) => buf.readUInt32LE(lho + 14 + i * 4) !== v)) throw corrupt(`zip 로컬 헤더 불일치: ${name}`);
      const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
      if (start + csize > buf.length) throw corrupt(`zip 항목이 파일 밖: ${name}`);
      if (lflags & 8) {
        // GA6: 데이터 뒤에 실제로 있는 디스크립터(서명은 선택)가 중앙 디렉터리와 같고 다음 레코드를 넘지 않아야 한다
        const dd = start + csize; const limit = limitOf(lho);
        const same = (at) => at + 12 <= limit && [crc, csize, usize].every((v, i) => buf.readUInt32LE(at + i * 4) === v);
        if (!same(dd) && !(dd + 16 <= limit && buf.readUInt32LE(dd) === 0x08074b50 && same(dd + 4))) throw corrupt(`zip 데이터 디스크립터 손상: ${name}`);
      }
      const data = buf.subarray(start, start + csize); let raw;
      if (method === 0) raw = data;
      else {
        try { raw = zlib.inflateRawSync(data, { maxOutputLength: MAX_ARCHIVE_ENTRY_BYTES + 1 }); }
        catch (e) { throw corrupt(`zip 해제 실패: ${name}: ${e.message}`); }
        checkEntrySize(raw.length, name);
      }
      if (raw.length !== usize) throw corrupt(`zip 크기 불일치: ${name}`);
      if (zlib.crc32(raw) !== crc) throw corrupt(`zip CRC-32 불일치: ${name}`);
      return raw;
    };
    if (name.endsWith('/') && !link) {
      if (usize !== 0 || bytes().length !== 0) throw corrupt(`zip 디렉터리 항목에 내용이 있다: ${name}`);
      out.push({ path: name.replace(/\/+$/u, ''), dir: true });
      continue;
    }
    // ASAR의 unpacked 대응 파일만 여러 번 읽는다. 나머지는 검사 후 해제 메모리를 놓는다.
    let cached;
    const read = /\.asar\.unpacked[\\/]/i.test(name) ? () => (cached ??= bytes()) : bytes;
    out.push({ path: name, dir: false, link, bytes: read });
  }
  if (p !== cdOff + cdSize) {
    throw corrupt('zip 중앙 디렉터리 크기 또는 항목 수 불일치');
  }
  return out;
}

/** 배포 폴더 트리 열거 — 하위 폴더를 하나라도 못 읽으면 위반으로 남긴다(GB22). */
function walkTree(root, violations, budget) {
  const out = [];
  const go = (abs, rel) => {
    let ents;
    try { ents = fs.readdirSync(abs, { withFileTypes: true }); }
    catch (e) { violations.push({ ...ioViolation(abs, e), bundle: root }); return; }
    for (const e of ents) {
      if (budget.blocked) return;
      try { budget.count(1); }
      catch (err) { budget.blocked = true; violations.push({ rule: err.rule, bundle: root }); return; }
      const r = rel ? `${rel}/${e.name}` : e.name;
      // GC15·C3: 링크·정션은 대상 내부를 못 보므로 파일 하나로 넘기지 않고 차단
      if (e.isSymbolicLink()) { violations.push({ rule: 'symlink_in_bundle', bundle: root, entry: r }); continue; }
      if (e.isDirectory()) { out.push({ path: r, dir: true }); go(path.join(abs, e.name), r); }
      else out.push({ path: r, dir: false, abs: path.join(abs, e.name) });
    }
  };
  go(root, '');
  return out;
}

const TEXT_BUNDLE_EXT = /\.(?:map|[cm]?js|html?|css)$/iu;
const INLINE_MAP = /[#@]\s*sourceMappingURL\s*=\s*data:application\/json([^,\s]*),([^\s*'"`]+)/giu;
const TEXT_TOKENS = FORBIDDEN_ENTRY_TOKENS.map((t) => t.toLowerCase().normalize('NFC'));

/** GC13: 번들 텍스트(.map sources·본문, .js·.mjs·.cjs·.html) 안의 법인 커널·내부 도구 식별자 */
/** GA39·카본 #3: 법인 오리진 도구 경로(tools/오리진*·tools/lib/오리진*)와 오리진 전용 도구 이름 */
const ORIGIN_TOOL_TEXT = /(?:^|[^A-Za-z0-9_])tools[\\/](?:lib[\\/])?오리진/iu;
const ORIGIN_TOOL_NAMES = Object.freeze(['오리진판', '오리진선점', '오리진RSI', '오리진수집연계', '오리진반응판정'].map((s) => s.toLowerCase().normalize('NFC')));

export function forbiddenTextReason(text, entryPath = '') {
  const lower = String(text).toLowerCase().normalize('NFC');
  for (const tok of TEXT_TOKENS) if (lower.includes(tok)) return `corporate_internal:${tok}`;
  if (ORIGIN_TOOL_TEXT.test(lower) || ORIGIN_TOOL_NAMES.some((n) => lower.includes(n))) return 'corporate_internal:오리진';
  if (/\.map$/iu.test(entryPath)) {
    let map;
    try { map = JSON.parse(text); } catch { return 'sourcemap_unparsable'; }
    const r = sourceMapReason(map);
    if (r) return r;
  }
  for (const m of String(text).matchAll(INLINE_MAP)) {
    let map;
    try { map = JSON.parse(/;base64/iu.test(m[1]) ? Buffer.from(m[2], 'base64').toString('utf8') : decodeURIComponent(m[2])); } catch { return 'inline_sourcemap_unparsable'; }
    const r = sourceMapReason(map);
    if (r) return `inline_${r}`;
  }
  return null;
}

const UNSUPPORTED_ARCHIVE = /\.(?:7z|tar|tgz|tbz2|txz|rar|gz|bz2|bzip2|xz|lzma|zst|zstd|dmg|iso|msi|deb|rpm|pkg|cab|wim|appimage)$/iu;
/** GA13: ZIP 형식 배포 패키지 — 이름이 달라도 zip으로 열어 내부까지 본다 */
const ZIP_ARCHIVE = /\.(?:zip|nupkg|vsix|jar|whl|apk|ipa|crx|xpi)$/iu;
const archiveKind = (name) => (/\.asar$/iu.test(name) ? 'asar' : ZIP_ARCHIVE.test(name) ? 'zip' : null);
const needsBundleRead = (name, archive = archiveKind(name)) => TEXT_BUNDLE_EXT.test(name) || !!archive;
const decodedName = (name) => { try { return decodeURIComponent(name); } catch { return name; } }; // nupkg(OPC)는 항목 이름을 퍼센트 인코딩한다
const escapesRoot = (p) => /^(?:[\\/]|[A-Za-z]:)/u.test(p) || p.split(/[\\/]/u).includes('..');

function sourceMapReason(map, depth = 0) {
  if (depth > 16) return 'sourcemap_too_deep';
  for (const s of Array.isArray(map?.sections) ? map.sections : []) {
    const r = s?.map && sourceMapReason(s.map, depth + 1);
    if (r) return r;
  }
  for (const src of collectStrings(map && map.sources)) {
    const r = forbiddenEntryReason(src.replace(/^[a-z]+:\/+/iu, ''));
    if (r) return `sourcemap_source:${r}`;
  }
  for (const content of collectStrings(map && map.sourcesContent)) {
    const r = forbiddenTextReason(content, '');
    if (r) return `sourcemap_content:${r}`;
  }
  return null;
}

/** 검사 2: 패키징 산출물 스캔 */
export function checkBundles(bundlePaths = []) {
  const violations = [];
  let entries = 0;
  const bytesOf = (e) => (e.abs ? fs.readFileSync(e.abs) : e.bytes ? e.bytes() : null);
  let budget;
  const archiveRule = (err) => err.rule ?? (err.code === 'EMPTY_OR_CORRUPT' ? 'empty_or_corrupt_bundle' : err.code === 'CORRUPT_ARCHIVE' ? 'corrupt_archive' : 'asar_unreadable');
  // GA29: .unpacked가 (끊어진) 링크·정션이면 'link', 없으면 null
  const unpackedOf = (asar) => {
    const dir = `${asar}.unpacked`;
    try { return fs.lstatSync(dir).isSymbolicLink() ? 'link' : dir; } catch (e) { if (e.code !== 'ENOENT') violations.push({ ...ioViolation(dir, e), bundle: asar }); return null; }
  };
  const isRegular = (p) => { try { return fs.lstatSync(p).isFile(); } catch { return false; } };
  const scanArchive = (kind, src, where, depth, siblingOf = () => null) => {
    try {
      if (depth > MAX_ARCHIVE_DEPTH) throw corrupt('중첩 아카이브가 너무 깊다');
      const list = kind === 'zip' ? readZipEntries(Buffer.isBuffer(src) ? src : fs.readFileSync(src), budget) : readAsarEntries(src, budget);
      const onDisk = kind === 'asar' && typeof src === 'string' ? unpackedOf(src) : null;
      if (onDisk === 'link') violations.push({ rule: 'bundle_symlink_forbidden', bundle: `${src}.unpacked` });
      for (const e of list) if (e.unpacked && !e.link) {
        const real = onDisk && onDisk !== 'link' && path.join(onDisk, ...e.path.split('/'));
        const sib = !real && siblingOf(e.path);
        if (real && isRegular(real)) e.abs = real; else if (sib?.bytes) e.bytes = sib.bytes; else if (onDisk !== 'link') violations.push({ rule: 'corrupt_asar_missing_unpacked', bundle: where, entry: e.path });
        // GA15: 헤더가 선언한 크기와 실제 unpacked 파일 크기가 같아야 한다(못 읽으면 scanEntries가 읽기 오류로 남긴다)
        let n = null;
        if (e.abs) {
          try { n = fs.statSync(e.abs).size; } catch { /* scanEntries에서 읽기 오류로 남긴다. */ }
        } else if (e.bytes) n = e.bytes().length;
        if (needsBundleRead(e.path)) checkEntrySize(n, e.path);
        if (!e.corrupt && n !== null && n !== e.size) e.corrupt = `unpacked 크기 ${n} ≠ 선언 ${e.size}`;
      }
      scanEntries(list, where, depth + 1);
    } catch (err) { budget.blocked = true; violations.push({ rule: archiveRule(err), bundle: where, error: err.message }); }
  };
  const scanEntries = (list, where, depth = 0, allowEmpty = false) => {
    // GC16·GA39: 실제 파일(폴더가 아닌 항목, 링크 포함)이 하나도 없으면 빈 폴더만 든 번들이다
    const realFiles = list.filter((e) => !e.dir);
    if (!realFiles.length && !allowEmpty) violations.push({ rule: 'empty_or_corrupt_bundle', bundle: where, error: '실제 파일 항목이 0개다' });
    for (const e of list) {
      if (budget.blocked) return;
      if (!e.dir) entries += 1;
      const name = e.entryName ?? e.path; // 단일 파일 번들은 파일 이름만 본다(GA38)
      const reason = forbiddenEntryReason(name) || forbiddenEntryReason(decodedName(name));
      if (reason) violations.push({ rule: 'bundle_forbidden_entry', bundle: where, entry: name, reason });
      if (e.link) violations.push({ rule: 'symlink_in_bundle', bundle: where, entry: name, link: e.link }); // C3
      if (e.corrupt) { violations.push({ rule: 'corrupt_asar_entry', bundle: where, entry: name, error: e.corrupt }); continue; }
      if (e.dir || e.unpacked && !e.abs && !e.bytes) continue;
      if (UNSUPPORTED_ARCHIVE.test(name)) { violations.push({ rule: 'unsupported_archive_bundle', bundle: where, entry: name }); budget.blocked = true; return; }
      const archive = archiveKind(name);
      const readable = needsBundleRead(name, archive);
      if (!readable && e.abs) continue; // GA4: 아카이브 항목은 늘 CRC를 본다
      if (e.abs && !e.unpacked && !archive) {
        try { budget.reserve(fs.statSync(e.abs).size, name); }
        catch (err) {
          violations.push({ rule: err.rule || 'io_read_error', bundle: where, entry: name });
          budget.blocked = true;
          return;
        }
      }
      if (archive === 'asar' && e.abs) { scanArchive(archive, e.abs, `${where}!${e.path}`, depth); continue; }
      let buf;
      try { buf = bytesOf(e); }
      catch (err) {
        if (err.code === 'CORRUPT_ARCHIVE') {
          violations.push({ rule: archiveRule(err), bundle: where, entry: name, error: err.message });
          budget.blocked = true;
          return;
        }
        violations.push({ ...ioViolation(name, err), bundle: where });
        continue;
      }
      if (buf === null || !readable) continue;
      if (archive) { scanArchive(archive, buf, `${where}!${e.path}`, depth, (u) => list.find((x) => !x.dir && !x.link && x.path.replace(/\\/g, '/') === `${e.path}.unpacked/${u}`.replace(/\\/g, '/'))); continue; }
      const why = forbiddenTextReason(buf.toString('utf8'), name);
      if (why) violations.push({ rule: 'bundle_forbidden_content', bundle: where, entry: name, reason: why });
    }
  };
  for (const raw of bundlePaths) {
    if (typeof raw !== 'string' || !raw.trim()) { violations.push({ rule: 'invalid_bundle_arg', bundle: raw }); continue; }
    budget = archiveBudget();
    const p = path.resolve(raw);
    let lst;
    try { lst = fs.lstatSync(p); } catch { violations.push({ rule: 'bundle_missing', bundle: p }); continue; }
    if (lst.isSymbolicLink()) { violations.push({ rule: 'bundle_symlink_forbidden', bundle: p }); continue; }
    if (lst.isDirectory()) scanEntries(walkTree(p, violations, budget), p);
    else if (archiveKind(p)) {
      scanArchive(archiveKind(p), p, p, 0);
      const unpacked = /\.asar$/i.test(p) ? unpackedOf(p) : null;
      if (!budget.blocked && unpacked && unpacked !== 'link') scanEntries(walkTree(unpacked, violations, budget), unpacked, 0, true);
    } else {
      // GA38: 단일 파일 번들도 이름과 본문·소스맵을 모두 본다
      scanEntries([{ path: p.replace(/\\/g, '/'), entryName: path.basename(p), dir: false, abs: p }], p, 9);
    }
  }
  return { violations, entries };
}

function scanWithJs({ repoRoot = process.cwd(), bundlePaths = [], skipSource = false } = {}) {
  const root = path.resolve(repoRoot);
  const source = skipSource ? { violations: [], scanned: 0 } : checkSourceIsolation(root);
  const bundles = checkBundles(bundlePaths);
  const violations = [...source.violations, ...bundles.violations];
  return {
    ok: violations.length === 0,
    code: violations.length ? EXIT_VIOLATION : EXIT_PASS,
    repoRoot: root,
    scannedSourceFiles: source.scanned,
    scannedBundleEntries: bundles.entries,
    violations,
  };
}

export function checkSolioIsolation(options = {}) {
  return checkOnce(options);
}

function checkOnce({ repoRoot = process.cwd(), bundlePaths = [], skipSource = false }, env) {
  const root = path.resolve(repoRoot);
  const reply = bridge.runNativeCommandSync({
    cmd: 'solio-isolation', workspaceRoot: root, env,
    payload: { repoRoot: root, bundlePaths: bundlePaths.map(p => typeof p === 'string' && p.trim() ? path.resolve(p) : p), skipSource },
    timeoutMs: 60_000,
    jsFallback() {
      const result = scanWithJs({ repoRoot: root, bundlePaths, skipSource });
      return { ok: result.ok, exitCode: result.code, result };
    },
  });
  return checkedReport(reply, skipSource);
}

function checkedReport(reply, skipSource = false) {
  const r = reply.result;
  if (!r || !Array.isArray(r.violations) || r.ok !== !r.violations.length || r.ok !== reply.ok ||
      r.code !== reply.exitCode || r.code !== (r.ok ? EXIT_PASS : EXIT_VIOLATION) ||
      (!skipSource && r.ok && (!Number.isSafeInteger(r.scannedSourceFiles) || r.scannedSourceFiles <= 0))) {
    throw new Error(reply.error || 'CORTEX_INVALID_SCAN_RESULT');
  }
  return { ...r, exitCode: reply.exitCode, meta: reply.meta };
}

// 한 프로세스에서 여러 번 검사해도 파일 목록과 판정은 매번 새로 계산한다.
// --연속은 한 줄에 check 하나만 받는다. 응답은 한 줄에 JSON 한 건이며,
// 요청이 없거나 한 번이라도 위반 또는 입력 오류가 있으면 종료 코드는 2다.
async function serve(options, errors) {
  const { createInterface } = await import('node:readline');
  const { once } = await import('node:events');
  const reply = async (result) => {
    if (!process.stdout.write(JSON.stringify(result) + '\n')) await once(process.stdout, 'drain');
  };
  if (errors.length) {
    await reply(inspect(options, errors));
    return EXIT_VIOLATION;
  }
  let seen = false, failed = false, stream;
  const repoRoot = path.resolve(options.repoRoot ?? process.cwd());
  const payload = { repoRoot, bundlePaths: options.bundlePaths.map(p => path.resolve(p)), skipSource: false };
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
  try {
    for await (const request of lines) {
      seen = true;
      let result;
      if (request !== 'check') {
        result = inspect(options, ['check 한 줄만 입력하세요.']);
      } else {
        try {
          if (process.platform === 'win32' && stream === undefined) stream = bridge.openIsolationStream();
          result = stream ? checkedReport(await stream.scan(payload)) : inspect(options, []);
        } catch (e) {
          // No second native submission. Only a read-only auto check may run
          // the JS implementation after losing its stream.
          if (stream) await stream.close().catch(() => {});
          stream = null;
          result = { ok: false, code: EXIT_VIOLATION, violations: [{ rule: 'internal_error', error: e.message }] };
          if ((process.env.SYNK_CORTEX_NATIVE?.trim().toLowerCase() || 'auto') === 'auto'
              && !/TIMEOUT|PIN_CHANGED/.test(e.message)) {
            try {
              result = checkOnce(options, { ...process.env, SYNK_CORTEX_NATIVE: 'off' });
              result.meta.reason = 'native_runtime_fallback';
            } catch { /* Preserve the native failure when both engines fail. */ }
          }
        }
      }
      failed ||= !result.ok;
      await reply(result);
    }
  } finally {
    try { await stream?.close(); } catch { failed = true; }
  }
  if (!seen) await reply(inspect(options, ['검사 요청이 없습니다.']));
  return seen && !failed ? EXIT_PASS : EXIT_VIOLATION;
}

function inspect(o, errors) {
  if (errors.length) return { ok: false, code: EXIT_VIOLATION, violations: errors.map((error) => ({ rule: 'bad_argument', error })) };
  try { return checkSolioIsolation(o); }
  catch (e) { return { ok: false, code: EXIT_VIOLATION, violations: [{ rule: 'internal_error', error: e.message }] }; }
}

export function main(argv = process.argv.slice(2)) {
  const o = { bundlePaths: [] };
  let json = false, repeat = false;
  const errors = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) { errors.push(`${a} 값 없음`); return ''; } i += 1; return v; };
    if (a === '--저장소') o.repoRoot = val();
    else if (a === '--번들경로') {
      const v = val(); const parts = v.split(',').map((x) => x.trim());
      if (!v.trim() || parts.some((x) => !x)) errors.push(`invalid_bundle_arg: ${a} 값이 비었거나 빈 항목이 있다`); else o.bundlePaths.push(...parts);
    }
    else if (a === '--연속') repeat = true;
    else if (a === '--json') json = true;
    else errors.push(`모르는 인자: ${a}`);
  }
  if (repeat) return serve(o, errors);
  const result = inspect(o, errors);
  if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    process.stdout.write(result.ok
      ? `솔리오 격리 통과 (소스 ${result.scannedSourceFiles}개 · 산출물 항목 ${result.scannedBundleEntries}개)\n`
      : `솔리오 격리 위반 ${result.violations.length}건\n`);
    for (const v of result.violations.slice(0, 80)) process.stdout.write(`- ${JSON.stringify(v)}\n`);
  }
  return result.code;
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) process.exitCode = await main();
