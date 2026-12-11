#!/usr/bin/env node
/**
 * 살생부 Fail-Closed 프리플라이트 게이트 (설계서 2절 상단 박스).
 *
 *   node tools/살생부검증.mjs --synk-talk <경로> --목록 <대상…> [--저장소 <경로>] [--기대트리 <sha>]
 *        [--공개슬러그 <a,b>] [--비공개슬러그 <a,b>] [--허용미추적] [--json]
 *
 * 종료 0 = 통과, 종료 2 = 차단(인자·신원·원격·작업본·참조·리다이렉트 위반 하나라도).
 * 모든 내용 검사는 작업본이 아니라 스테이징 후보 트리(`git write-tree`)의 인덱스 blob으로 한다.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire, SourceMap } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let acorn = null;
try { acorn = require('acorn'); } catch { acorn = null; }
let esbuild = null;
try { esbuild = require('esbuild'); } catch { esbuild = null; }

export const EXIT_PASS = 0;
export const EXIT_BLOCK = 2;

export const CANONICAL = Object.freeze({
  appsscript: { slug: 'unmet23-lab/synk-appsscript', https: 'https://github.com/unmet23-lab/synk-appsscript.git' },
  talk: { slug: 'unmet23-lab/SYNK-talk', https: 'https://github.com/unmet23-lab/SYNK-talk.git' },
});

export const FINGERPRINT_SQL = 'supabase/migrations/20261202020000_genie_quota_c18.sql';
/** SYNK-talk 정본 지문 파일에 봉인된 migration-checksum (2026-12-10 실측). */
export const FINGERPRINT_CHECKSUM = '3f3a9a8de6b13ede6d87993198c99e6856e488bbaf5936a066d71c98bf70eb6d';
export const MIGRATION_TOOL_CANDIDATES = ['tools/마이그레이션_합본.js', '마이그레이션_합본.js'];
export const REDIRECT_ROOT = 'experiences/synk-legacy-redirects';

const BOUNDARY_BEFORE = '(?<![A-Za-z0-9_-])';
const BOUNDARY_AFTER = '(?![A-Za-z0-9_-])';
const JS_EXT = /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/i;
const TS_EXT = /\.(?:[cm]?ts|tsx|jsx)$/i;
const BINARY_EXT = /\.(?:png|jpe?g|gif|webp|avif|ico|bmp|tiff?|psd|mp[34]|m4[av]|mov|avi|mkv|webm|wav|flac|ogg|opus|aac|woff2?|ttf|otf|eot|zip|gz|tgz|7z|rar|pdf|exe|dll|node|wasm|so|dylib|bin|onnx|glb|fbx|blend|hdr|exr|ktx2|basis|db|sqlite|asar|pak|jar|class)$/i;
const SQL_NAME = /^supabase\/migrations\/\d{14}_.+_c(\d+)\.sql$/u;

// ───────────────────────── 공용: git ─────────────────────────

const GIT_BASE_ENV = { ...process.env };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_PREFIX', 'GIT_COMMON_DIR']) delete GIT_BASE_ENV[k];

/**
 * GA1: 자식 git 환경. 본 저장소(appsscript)는 호출자가 GIT_INDEX_FILE로 지정한 후보 인덱스를 그대로(절대경로로) 쓰고,
 * 형제 저장소(talk)와 그 밖의 호출에는 본 저장소용 인덱스가 섞이지 않게 뺀다.
 */
function gitEnv(which = null) {
  const env = { ...GIT_BASE_ENV };
  delete env.GIT_INDEX_FILE;
  const idx = process.env.GIT_INDEX_FILE;
  if (which === 'appsscript' && idx) env.GIT_INDEX_FILE = path.resolve(process.cwd(), idx);
  return env;
}

function git(cwd, args, { input, env, allowFail = false, encoding = 'utf8', maxBuffer = 1 << 30 } = {}) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', '--no-replace-objects', ...args], {
    cwd, input, env: env || gitEnv(null), encoding: encoding === 'buffer' ? undefined : encoding, maxBuffer, windowsHide: true,
  });
  if (r.error) {
    if (allowFail) return r;
    throw new Error(`git ${args.join(' ')} 실행 실패: ${r.error.message}`);
  }
  if (r.status !== 0 && !allowFail) {
    const err = Buffer.isBuffer(r.stderr) ? r.stderr.toString('utf8') : r.stderr;
    throw new Error(`git ${args.join(' ')} 종료 ${r.status}: ${String(err).trim()}`);
  }
  return r;
}
const gitRaw = git;

const SHA40 = /^[0-9a-f]{40}$/;

/**
 * URL 안의 사용자 정보(`user:token@`)를 지운다. `scheme://` 꼴 URL은 사용자 이름까지 통째로 지우고,
 * scp형(`git@github.com:…`)은 자격 증명이 아닌 고정 사용자라 둔다. 글 속에 섞인 URL도 모두 지운다.
 */
export function sanitizeGitUrl(value) {
  return String(value ?? '').replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@'"`]*@/giu, '$1')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`?#]*)[?#][^\s'"`]*/giu, '$1');
}

/** 결과 객체 전체(위반·info·오류 글)의 문자열에서 자격 증명을 지운다. */
function sanitizeDeep(v) {
  if (typeof v === 'string') return sanitizeGitUrl(v);
  if (Array.isArray(v)) return v.map(sanitizeDeep);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = sanitizeDeep(x);
    return out;
  }
  return v;
}

export function normalizeRemoteSlug(url) {
  const s = String(url || '').trim();
  const m = s.match(/^https?:\/\/(?:[^@/]+@)?github\.com(?::\d+)?\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
    || s.match(/^ssh:\/\/(?:[^@/]+@)?github\.com(?::\d+)?\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
    || s.match(/^(?:[^@/:]+@)?github\.com:([^/:][^/]*)\/([^/]+?)(?:\.git)?\/?$/i);
  if (!m || /^(?:(?:https?|ssh):\/\/[^@/]*|[^@/:]*)[?#\\\s][^@/]*@/iu.test(s)) return null; // GA9
  return `${m[1]}/${m[2]}`.toLowerCase();
}

function slugMatches(url, canonicalSlug) {
  const n = normalizeRemoteSlug(url);
  return !!n && n === canonicalSlug.toLowerCase();
}

/**
 * 격리 전에 사용자의 전역·시스템 `credential.helper` 값만 읽어 둔다.
 * SYNK-talk은 비공개라 자격 도우미 없이는 ls-remote가 늘 실패한다. 주소를 바꾸는 insteadOf 등 다른 설정은 옮기지 않는다.
 */
function credentialHelpers() {
  const out = [];
  for (const scope of ['--system', '--global']) {
    const r = spawnSync('git', ['config', scope, '--get-all', 'credential.helper'], { encoding: 'utf8', windowsHide: true, cwd: os.tmpdir() });
    if (r.status !== 0) continue;
    for (const line of String(r.stdout).replace(/\r?\n$/, '').split(/\r?\n/)) { const v = line.trim(); if (v) out.push(v); else out.length = 0; }
  }
  return [...new Set(out)];
}

/** 실제 CLI 기본 원격 확인: 저장소 밖 빈 임시 폴더에서 전역·시스템·로컬 설정(insteadOf)을 모두 떼고 정본 HTTPS를 직접 묻는다. */
export function defaultRemoteCheck({ url }) {
  const helpers = credentialHelpers();
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-purge-lsremote-'));
  try {
    const env = {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: '',
      SSH_ASKPASS: '',
      GIT_CEILING_DIRECTORIES: path.dirname(empty),
    };
    for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_COMMON_DIR']) delete env[k];
    for (const k of Object.keys(env)) if (k.startsWith('GIT_CONFIG_') && !['GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_GLOBAL'].includes(k)) delete env[k];
    const helperArgs = helpers.length ? ['-c', 'credential.helper=', ...helpers.flatMap((h) => ['-c', `credential.helper=${h}`])] : [];
    const r = spawnSync('git', [...helperArgs, '-c', 'protocol.file.allow=never', 'ls-remote', '--exit-code', url, 'refs/heads/master'], {
      cwd: empty, env, encoding: 'utf8', timeout: 45000, windowsHide: true,
    });
    if (r.error) throw new Error(`ls-remote 실행 실패: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`ls-remote 종료 ${r.status}: ${String(r.stderr || '').trim()}`);
    const line = String(r.stdout).split('\n').find((l) => /\trefs\/heads\/master$/.test(l.trim()));
    const sha = line ? line.split('\t')[0].trim() : '';
    if (!SHA40.test(sha)) throw new Error(`ls-remote 결과에서 master SHA를 못 읽었다: ${r.stdout}`);
    return sha;
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
}

// ───────────────────────── 공용: 마이그레이션 체크섬 (마이그레이션_합본.js validateChecksum 동등) ─────────────────────────

const CHECKSUM_SLOT = /'([0-9a-f]{64})'([;]?\s*--\s*migration-checksum\b)/g;
const ZERO_CHECKSUM = '0'.repeat(64);

export function validateMigrationChecksum(buffer, label = 'migration') {
  const source = buffer.toString('utf8');
  if (!Buffer.from(source, 'utf8').equals(buffer)) throw new Error(`${label}: UTF-8 SQL만 허용한다`);
  const declared = [];
  const normalized = source.replace(CHECKSUM_SLOT, (_all, checksum, suffix) => {
    declared.push(checksum);
    return `'${ZERO_CHECKSUM}'${suffix}`;
  });
  if (declared.length < 2) throw new Error(`${label}: migration-checksum 슬롯이 2개보다 적다`);
  if (new Set(declared).size !== 1) throw new Error(`${label}: migration-checksum 슬롯끼리 값이 갈렸다`);
  const calculated = crypto.createHash('sha256').update(Buffer.from(normalized, 'utf8')).digest('hex');
  if (declared[0] !== calculated) throw new Error(`${label}: checksum 불일치 (적힘 ${declared[0]}, 계산 ${calculated})`);
  return { declared: declared[0], calculated, slots: declared.length };
}

// ───────────────────────── 공용: 모듈·경로 참조 추출 (AST 우선, 정규식 폴백) ─────────────────────────

const PATH_FUNCS = new Set(['join', 'resolve']);

function posixNormalize(p) {
  const out = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else out.push('..'); continue; }
    out.push(seg);
  }
  return out.join('/');
}

function relToRoot(dirRel, spec) {
  const joined = spec.startsWith('/') ? spec.slice(1) : (dirRel ? `${dirRel}/${spec}` : spec);
  const n = posixNormalize(joined.replace(/\\/g, '/'));
  if (n === '..' || n.startsWith('../')) return null; // 저장소 밖
  return n;
}

/**
 * 경로 식을 조각 목록으로 평가한다. 조각: {lit} | {base:'filedir'|'filepath'|'root'} | {dyn:true}
 */
function makeEvaluator(consts, ctx = DEFAULT_CTX) {
  const seen = new Set();
  const trail = evalNode.trail = []; // GA5: 이번 평가가 읽은 리터럴과 거쳐 온 상수 이름
  function evalNode(node) {
    if (!node) return [{ dyn: true }];
    switch (node.type) {
      case 'Literal':
        trail.push({ node, owners: [...seen] });
        return typeof node.value === 'string' ? [{ lit: node.value }] : [{ dyn: true }];
      case 'TemplateLiteral': {
        trail.push({ node, owners: [...seen] });
        const out = [];
        node.quasis.forEach((q, i) => {
          if (q.value.cooked) out.push({ lit: q.value.cooked });
          if (i < node.expressions.length) out.push(...evalNode(node.expressions[i]));
        });
        return out;
      }
      case 'BinaryExpression':
        if (node.operator === '+') return [...evalNode(node.left), ...evalNode(node.right)];
        return [{ dyn: true }];
      case 'Identifier':
        if (node.name === '__dirname') return [{ base: 'filedir' }];
        if (node.name === '__filename') return [{ base: 'filepath' }];
        if (consts.has(node.name) && !seen.has(node.name)) {
          const init = consts.get(node.name);
          if (init === null) return [{ dyn: true }];
          const scope = constScope.get(init);
          if (node.start < scope.start || node.end > scope.end) return [{ dyn: true }]; // GA36
          trail.push({ name: node.name, use: node.start });
          seen.add(node.name);
          try { return evalNode(init); } finally { seen.delete(node.name); }
        }
        return [{ dyn: true, name: node.name }];
      case 'MemberExpression': {
        if (node.object && node.object.type === 'MetaProperty' && node.property) {
          const prop = node.property.name;
          if (prop === 'dirname') return [{ base: 'filedir' }];
          if (prop === 'filename' || prop === 'url') return [{ base: 'filepath' }];
        }
        return [{ dyn: true }];
      }
      case 'CallExpression': {
        const c = node.callee;
        if (c.type === 'Identifier' && c.name === 'fileURLToPath' && node.arguments.length === 1) return evalNode(node.arguments[0]);
        if (c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.object.name === 'process' && c.property.name === 'cwd') return [{ base: 'root' }];
        if (isPathCall(c, ctx)) return pathCallParts(node);
        if (c.type === 'MemberExpression' && c.property && c.property.name === 'dirname' && isPathObject(c.object, ctx)) {
          const inner = pathCallPartsFromArgs(node.arguments);
          return dirnameParts(inner);
        }
        if (c.type === 'Identifier' && ctx.dirnameFns.has(c.name) && node.arguments.length === 1) return dirnameParts(evalNode(node.arguments[0]));
        return [{ dyn: true }];
      }
      case 'NewExpression':
        if (node.callee.type === 'Identifier' && node.callee.name === 'URL') return urlParts(node);
        return [{ dyn: true }];
      case 'ParenthesizedExpression':
        return evalNode(node.expression);
      default:
        return [{ dyn: true }];
    }
  }
  function urlParts(node) {
    const [a, b] = node.arguments;
    const spec = evalNode(a);
    if (/(?:^|\/)\.{1,2}$/u.test(spec.at(-1)?.lit ?? '')) spec.push({ lit: '/' }); // URL의 `.`·`..`은 폴더다
    if (!b) return spec;
    const base = evalNode(b);
    if (base.length === 1 && base[0].base === 'filepath') return [{ base: 'filedir' }, { lit: '/' }, ...spec];
    return [{ dyn: true }];
  }
  function pathCallPartsFromArgs(args) {
    const out = [];
    args.forEach((arg, i) => {
      if (i > 0) out.push({ lit: '/' });
      out.push(...evalNode(arg));
    });
    return out;
  }
  function pathCallParts(node) {
    const parts = pathCallPartsFromArgs(node.arguments.filter((x) => x.type !== 'Literal' || x.value !== ''));
    const { property, name } = node.callee;
    return (property ? property.name === 'resolve' : ctx.resolveFns?.has(name)) ? dropTailSlash(parts) : parts;
  }
  function dirnameParts(parts) {
    if (parts.some((p) => p.dyn)) return [{ dyn: true }];
    if (parts.length === 1 && parts[0].base === 'filepath') return [{ base: 'filedir' }];
    return [...parts, { lit: '/..' }];
  }
  return evalNode;
}

/** GA8: path.resolve는 끝 슬래시를 떼고 돌려준다(path.join은 남긴다). */
function dropTailSlash(parts) {
  const out = [...parts];
  while (out.length > 1 && out.at(-1).lit !== undefined) {
    const lit = out.pop().lit.replace(/[/\\]+$/u, '');
    if (lit) { out.push({ lit }); break; }
  }
  return out;
}

const DEFAULT_CTX = Object.freeze({ pathObjs: new Set(['path', 'nodePath', 'pathLib']), pathFns: new Set(['join', 'resolve']), dirnameFns: new Set(['dirname']) });

function isPathObject(n, ctx = DEFAULT_CTX) {
  if (!n) return false;
  if (n.type === 'Identifier') return ctx.pathObjs.has(n.name);
  if (n.type === 'MemberExpression') return isPathObject(n.object, ctx) && ['posix', 'win32'].includes(n.property.name);
  return false;
}

function isPathCall(callee, ctx = DEFAULT_CTX) {
  if (callee.type === 'MemberExpression' && isPathObject(callee.object, ctx) && PATH_FUNCS.has(callee.property.name)) return true;
  return callee.type === 'Identifier' && ctx.pathFns.has(callee.name);
}

function patternIds(p, out = []) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') for (const q of p.properties) patternIds(q.type === 'RestElement' ? q.argument : q.value, out);
  else if (p.type === 'ArrayPattern') for (const e of p.elements) patternIds(e, out);
  else if (p.type === 'RestElement') patternIds(p.argument, out);
  else if (p.type === 'AssignmentPattern') patternIds(p.left, out);
  return out;
}

function collectConsts(ast) {
  const declCount = new Map();
  const bump = (name) => declCount.set(name, (declCount.get(name) || 0) + 1);
  const poisoned = new Set();
  const poison = (p) => { for (const id of patternIds(p)) poisoned.add(id); };
  const cands = new Map();
  walk(ast, (n) => {
    const body = n.type === 'SwitchStatement' ? n.cases.flatMap((k) => k.consequent) : n.type === 'ForStatement' ? [n.init] : /^(?:Program|BlockStatement|StaticBlock)$/u.test(n.type) ? n.body : [];
    for (const s of body) for (const d of (s?.declaration || s)?.declarations || []) if (d.init) constScope.set(d.init, n.type === 'SwitchStatement' ? { start: n.discriminant.end, end: n.end } : n); // GA9: 판별식은 case 블록 밖
    if (n.type === 'FunctionExpression' && n.id) bump(n.id.name);
    if (n.type === 'VariableDeclaration') {
      for (const d of n.declarations) {
        for (const id of patternIds(d.id)) bump(id);
        if (n.kind === 'const' && d.id.type === 'Identifier' && d.init) cands.set(d.id.name, d.init);
      }
    } else if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') {
      if (n.type === 'FunctionDeclaration' && n.id) bump(n.id.name);
      n.params.forEach(poison);
    } else if (n.type === 'ClassDeclaration' && n.id) bump(n.id.name);
    else if (n.type === 'CatchClause') poison(n.param);
    else if (n.type === 'AssignmentExpression') poison(n.left);
    else if (n.type === 'UpdateExpression') poison(n.argument);
    else if (n.type === 'ForInStatement' || n.type === 'ForOfStatement') {
      if (n.left.type === 'VariableDeclaration') n.left.declarations.forEach((d) => poison(d.id)); else poison(n.left);
    } else if (/^Import(?:Default|Namespace)?Specifier$/.test(n.type)) bump(n.local.name);
  });
  const consts = new Map();
  for (const [name, init] of cands) consts.set(name, declCount.get(name) === 1 && !poisoned.has(name) ? init : null);
  return consts;
}

/** GA5: 상수 이름마다 선언을 뺀 사용처 수. 내보낸 상수는 다른 파일도 쓰므로 하나 더 센다. */
function countConstUses(ast) {
  const skip = new Set();
  const uses = new Map();
  const bump = (name) => uses.set(name, (uses.get(name) || 0) + 1);
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator') skip.add(n.id);
    else if (n.type === 'MemberExpression' && !n.computed) skip.add(n.property);
    else if (n.type === 'Property' && !n.computed) skip.add(n.key);
    else if (n.type === 'ExportNamedDeclaration') for (const d of n.declaration?.declarations || []) patternIds(d.id).forEach(bump);
    if (n.type === 'Identifier' && !skip.has(n)) bump(n.name);
  });
  // GA7: 상수 이름 → 초기값에서 그 이름을 읽는 다른 상수(전이 별칭 `const b = id`)
  uses.dependents = new Map();
  walk(ast, (n) => {
    if (n.type !== 'VariableDeclarator' || n.id.type !== 'Identifier' || !n.init) return;
    const inner = new Set();
    // r6 GA9: 호출식(`req(id)` · `new X(id)`)의 반환값은 경로 글의 별칭이 아니다. 호출 안의 식별자 사용은 useCounts가 따로 세어
    // 로컬 모듈 로더가 소비한 것만 used로 맞춰지고, 그 밖의 호출(`copy(id)`)은 사용 수 불일치로 그대로 걸린다
    const skipCall = (m) => walk(m, (k) => { if (k.type === 'Identifier') inner.add(k); });
    walk(n.init, (m) => {
      if (m.type === 'CallExpression' || m.type === 'NewExpression') skipCall(m);
      else if (m.type === 'MemberExpression' && !m.computed) inner.add(m.property);
      else if (m.type === 'Property' && !m.computed) inner.add(m.key);
      if (m.type === 'Identifier' && !inner.has(m)) uses.dependents.set(m.name, (uses.dependents.get(m.name) || new Set()).add(n.id.name));
    });
  });
  return uses;
}

const MODULE_MODULE = /^(?:node:)?(?:module|child_process)$/u;
const constScope = new WeakMap(); // GA36: const 초기값 → 선언된 블록

function collectAliases(ast) {
  const ctx = { pathObjs: new Set(DEFAULT_CTX.pathObjs), pathFns: new Set(DEFAULT_CTX.pathFns), dirnameFns: new Set(DEFAULT_CTX.dirnameFns), fsObjs: new Set(['fs']), fsFns: new Set(), moduleObjs: new Set(), createReq: new Set(['createRequire']), requireFns: new Set(['require']) };
  const kindOf = (spec) => (PATH_MODULE.test(spec) ? 'path' : FS_MODULE.test(spec) ? 'fs' : MODULE_MODULE.test(spec) ? 'module' : null);
  const bindObj = (kind, name) => (kind === 'path' ? ctx.pathObjs : kind === 'fs' ? ctx.fsObjs : ctx.moduleObjs).add(name);
  Object.assign(ctx, { reqBase: new Map(), cpFns: new Map(), resolveFns: new Set(['resolve']) });
  const bindFn = (kind, orig, local) => {
    if (kind === 'path') { if (orig === 'resolve') ctx.resolveFns.add(local); if (PATH_FUNCS.has(orig)) ctx.pathFns.add(local); else if (orig === 'dirname') ctx.dirnameFns.add(local); else if (orig === 'posix' || orig === 'win32') ctx.pathObjs.add(local); }
    else if (kind === 'fs') (orig === 'promises' ? ctx.fsObjs : ctx.fsFns).add(local);
    else if (orig === 'createRequire') ctx.createReq.add(local);
    else ctx.cpFns.set(local, orig);
  };
  const requireSpec = (init) => (init && init.type === 'CallExpression' && init.callee.type === 'Identifier' && init.callee.name === 'require'
    && init.arguments[0] && init.arguments[0].type === 'Literal' && typeof init.arguments[0].value === 'string' ? init.arguments[0].value : null);
  walk(ast, (n) => {
    if (n.type === 'ImportDeclaration' && typeof n.source.value === 'string') {
      const kind = kindOf(n.source.value);
      if (kind) for (const sp of n.specifiers) { if (sp.type === 'ImportSpecifier') bindFn(kind, sp.imported.name ?? sp.imported.value, sp.local.name); else bindObj(kind, sp.local.name); }
    } else if (n.type === 'VariableDeclarator') {
      const spec = requireSpec(n.init);
      const kind = spec && kindOf(spec);
      if (!kind) return;
      if (n.id.type === 'Identifier') bindObj(kind, n.id.name);
      else if (n.id.type === 'ObjectPattern') for (const q of n.id.properties) if (q.type === 'Property' && q.key.type === 'Identifier' && q.value.type === 'Identifier') bindFn(kind, q.key.name, q.value.name);
    }
  });
  walk(ast, (n) => {
    const [id, init] = n.type === 'VariableDeclarator' ? [n.id, n.init] : n.type === 'AssignmentExpression' ? [n.left, n.right] : [];
    if (!id || id.type !== 'Identifier' || !isCreateRequireCall(init, ctx)) return;
    ctx.requireFns.add(id.name);
    ctx.reqBase.set(id.name, ctx.reqBase.has(id.name) ? null : init.arguments[0]); // GA17: 이름이 겹치면 모름
  });
  return ctx;
}

function isCreateRequireCall(n, ctx) {
  if (!n || n.type !== 'CallExpression') return false;
  const c = n.callee;
  return (c.type === 'Identifier' && ctx.createReq.has(c.name))
    || (c.type === 'MemberExpression' && c.object.type === 'Identifier' && ctx.moduleObjs.has(c.object.name) && c.property.name === 'createRequire');
}

function isFsObject(n, ctx) {
  if (!n) return false;
  if (n.type === 'Identifier') return ctx.fsObjs.has(n.name);
  return n.type === 'MemberExpression' && n.property.name === 'promises' && isFsObject(n.object, ctx);
}

function requireBaseDir(parts, fileRel) {
  const p = parts[0]?.base && !parts.some((x) => x.dyn) ? partsToAnalysis(parts, fileRel).static : null;
  if (p === null) return { unknown: true };
  const dir = /[/\\]$/u.test(parts.at(-1).lit) ? p : path.posix.dirname(p);
  return { dir: dir === '.' ? '' : dir, cwd: parts[0].base === 'root' };
}

/** 조각 목록을 저장소 기준 경로 후보로 바꾼다. */
function partsToAnalysis(parts, fileRel, { moduleSpec = false } = {}) {
  const { specDir } = parts; // GA17: createRequire 기준 폴더
  const none = { static: null, tails: [], prefixes: [], dynamic: true };
  const lit = parts.map((p) => p.lit ?? '').join('');
  const allLit = parts.length > 0 && parts.every((p) => p.lit !== undefined);
  if (specDir && !parts[0]?.base) {
    if (!specDir.unknown) { const r = partsToAnalysis([...parts], specDir.dir ? `${specDir.dir}/_` : '_', { moduleSpec }); if (specDir.cwd) delete r.spec; return r; }
    if (!allLit || /^(?:\.{0,2}[/\\]|\.{1,2}$)/u.test(lit)) return none;
  }
  if (parts[0]?.dyn && /^[/\\]*[?#]/u.test(lit)) return none; // 쿼리 꼬리
  const fileDir = fileRel.includes('/') ? fileRel.slice(0, fileRel.lastIndexOf('/')) : '';
  if (moduleSpec && allLit && /^\.{1,2}(?:\/|$)/u.test(lit)) return { static: relToRoot(fileDir, lit), tails: [], prefixes: [], dynamic: false, spec: lit };
  const firstDyn = parts.findIndex((p) => p.dyn);
  const render = (list) => list.map((p) => (p.lit !== undefined ? p.lit : '')).join('');
  const baseOf = (p) => (p.base === 'filedir' ? fileDir : p.base === 'filepath' ? fileRel : '');
  const out = { static: null, tails: [], prefixes: [], dynamic: firstDyn >= 0 };
  if (firstDyn > 0 && (moduleSpec || parts[0].base)) out.prefixDanglingSlash = /[/\\]$/.test(render(parts.slice(0, firstDyn)));

  if (firstDyn < 0) {
    // 완전 정적
    if (parts.length && parts[0].base) {
      out.static = relToRoot(baseOf(parts[0]), render(parts.slice(1)).replace(/^[/\\]+/, '') || '.');
    } else {
      const s = render(parts);
      if (moduleSpec) {
        if (s.startsWith('./') || s.startsWith('../')) out.static = relToRoot(fileDir, s);
      } else if (s) {
        out.tails.push(relToRoot('', s), relToRoot(fileDir, s));
      }
    }
    out.tails = out.tails.filter(Boolean);
    return out;
  }

  // 동적 조각이 있다
  if (firstDyn === 0) {
    // 앞이 미지(변수 기준) → 뒤 문자 조각을 저장소·호출 파일 기준 둘 다로 본다
    const restDyn = parts.slice(1).findIndex((p) => p.dyn);
    const litRun = restDyn < 0 ? parts.slice(1) : parts.slice(1, 1 + restDyn);
    if (litRun.some((p) => p.base)) return out;
    const s = render(litRun).replace(/^[/\\]+/, '');
    if (!s || !posixNormalize(s.replace(/\\/g, '/'))) return out;
    if (restDyn < 0) {
      out.tails.push(relToRoot('', s), relToRoot(fileDir, s));
    } else {
      const dir = s.replace(/[/\\]+$/, '');
      out.prefixes.push(relToRoot('', dir), relToRoot(fileDir, dir));
      out.prefixDanglingSlash = /[/\\]$/.test(s);
    }
  } else {
    const head = parts.slice(0, firstDyn);
    let baseDir = '';
    let litStart = 0;
    if (head[0] && head[0].base) { baseDir = baseOf(head[0]); litStart = 1; }
    else if (moduleSpec) {
      const s0 = render(head);
      if (!(s0.startsWith('./') || s0.startsWith('../'))) return out;
      baseDir = fileDir;
    } else {
      // 문자로 시작하는 동적 경로: 저장소·호출 파일 기준 둘 다
      const s = render(head).replace(/[/\\]+$/, '');
      if (s) out.prefixes.push(relToRoot('', s), relToRoot(fileDir, s));
      out.prefixes = out.prefixes.filter((p) => p !== null);
      return out;
    }
    const s = render(head.slice(litStart)).replace(/^[/\\]+/, '').replace(/[/\\]+$/, '');
    out.prefixes.push(relToRoot(baseDir, s || '.'));
  }
  out.tails = out.tails.filter(Boolean);
  out.prefixes = out.prefixes.filter((p) => p !== null && p !== undefined);
  return out;
}

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range') continue;
    const v = node[key];
    if (Array.isArray(v)) { for (const c of v) if (c && typeof c.type === 'string') walk(c, visit); }
    else if (v && typeof v.type === 'string') walk(v, visit);
  }
}

function parseJs(source) {
  if (!acorn) return null;
  const opts = {
    ecmaVersion: 'latest', allowHashBang: true, allowReturnOutsideFunction: true, allowImportExportEverywhere: true,
    allowAwaitOutsideFunction: true, allowSuperOutsideMethod: true,
  };
  try { return acorn.parse(source, { ...opts, sourceType: 'module' }); } catch { /* 스크립트로 재시도 */ }
  try { return acorn.parse(source, { ...opts, sourceType: 'script' }); } catch { return null; }
}

/**
 * GA6·GA7: JS는 acorn으로, TS·TSX·JSX(와 JSX가 든 .js)는 esbuild로 순수 JS로 바꿔 같은 acorn AST로 읽는다.
 * 결과 { ast, code, orig(code 위치 → 원문 위치), isCode(원문 자리) } — isCode는 esbuild로 바꾼 글에만 있다. 못 읽으면 null.
 */
function parseSource(text, fileRel) {
  if (/\.d\.[cm]?ts$/iu.test(fileRel)) text = text.replace(/^(\s*export\s+)const\b(?!\s+enum\b)/gmu, '$1let  '); // 선언 파일의 초기값 없는 const를 esbuild가 거절한다(길이는 그대로)
  const direct = TS_EXT.test(fileRel) ? null : parseJs(text);
  if (direct) return { ast: direct, code: text, orig: (p) => p };
  if (!esbuild) return null;
  for (const loader of /\.[cm]?ts$/iu.test(fileRel) ? ['ts', 'tsx'] : /\.tsx$/iu.test(fileRel) ? ['tsx'] : ['jsx', 'tsx']) {
    const toJs = (src) => esbuild.transformSync(src, {
      loader, jsx: 'transform', target: 'esnext', supported: { decorators: false, using: false }, treeShaking: false, legalComments: 'none', charset: 'utf8',
      sourcemap: 'external', logLevel: 'silent', tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: true } },
    });
    let r;
    try { r = toJs(text); } catch { continue; }
    const ast = parseJs(r.code);
    if (!ast) continue;
    const starts = (s) => [0, ...[...s.matchAll(/\n/gu)].map((m) => m.index + 1)];
    const [from, to] = [starts(r.code), starts(text)];
    const map = new SourceMap(JSON.parse(r.map));
    const orig = (p) => {
      const line = from.findLastIndex((s) => s <= p);
      const e = map.findEntry(line, p - from[line]);
      return (to[e.originalLine] ?? 0) + (e.originalColumn ?? 0);
    };
    // 그 자리의 낱말을 깨진 글로 바꿔 문법 오류가 나면 코드, 그대로 읽히면 주석·문자열·JSX 글이다
    const isCode = (at, len) => { try { toJs(`${text.slice(0, at)}@@${text.slice(at + len)}`); return false; } catch { return true; } };
    return { ast, code: r.code, orig, isCode };
  }
  return null;
}

const TRIVIA = String.raw`(?:\s|//[^\n]*\n|/\*[\s\S]*?\*/)*`;
const ERASED_REF = new RegExp(String.raw`(?<![\p{L}\p{N}_$.])(?:(from|import)${TRIVIA}|(import|require)${TRIVIA}\(${TRIVIA})(['"\x60])(\.[^'"\x60\n$]*)\3`, 'gu');

/**
 * JS 계열 소스에서 모듈·경로 참조를 뽑는다.
 * 결과: [{ kind, line, static, tails, prefixes, dynamic, raw }]
 */
export function extractModuleRefs(source, fileRel) {
  const original = String(source).replace(/^\uFEFF/, '');
  const parsed = parseSource(original, fileRel);
  if (!parsed) {
    // GA4: TS·TSX·JSX이거나 변환기가 없으면 어림 정규식으로 넘기지 않는다(호출부가 parse_failed로 차단)
    if (TS_EXT.test(fileRel) || !esbuild) throw new Error(`${fileRel}: ${esbuild ? '문법을 해석하지 못했다' : 'esbuild가 없어 해석하지 못했다'}`);
    return extractModuleRefsRegex(original, fileRel);
  }
  const { ast, code: text, orig } = parsed;

  const ctx = collectAliases(ast);
  const evalNode = makeEvaluator(collectConsts(ast), ctx);
  const lineAt = (pos) => original.slice(0, pos).split('\n').length;
  const lineOf = (pos) => lineAt(orig(pos));
  const rangeOf = (arg) => { // 지정자 리터럴의 원문 구간
    const at = orig(arg.start);
    const q = original[at];
    if (!/['"`]/u.test(q)) return undefined;
    if (arg.type !== 'Literal') { const end = original.indexOf(q, at + 1); return end < 0 ? undefined : [at + 1, end]; }
    // GA8: 이스케이프(`'.\/codec.js'`)가 든 문자열도 따옴표가 정상으로 닫히면 따옴표 안쪽 원문 구간을 준다
    if (typeof arg.value !== 'string' || q === '`') return undefined;
    let end = at + 1;
    while (end < original.length && original[end] !== q && original[end] !== '\n') end += original[end] === '\\' ? 2 : 1;
    return original[end] === q ? [at + 1, end] : undefined;
  };
  const refs = [];
  const add = (kind, node, parts, moduleSpec) => {
    const trail = evalNode.trail.splice(0);
    if (kind === 'require') parts.specDir = dirOf(node.callee);
    const a = partsToAnalysis(parts, fileRel, { moduleSpec });
    refs.push({ kind, line: lineOf(node.start), raw: text.slice(node.start, Math.min(node.end, node.start + 200)), ...a, ...(a.spec && { constUses: trail.filter((x) => x.name), literals: trail.filter((x) => x.node).map((x) => ({ range: rangeOf(x.node), owners: x.owners })) }) });
    evalNode.trail.length = 0;
  };
  const dirOf = (c) => {
    const name = c.property?.name === 'resolve' ? c.object.name : c.name;
    if (!ctx.reqBase.has(name) && !isCreateRequireCall(c, ctx)) return null;
    let n = name ? ctx.reqBase.get(name) : c.arguments[0];
    for (;;) {
      if (n?.type === 'MemberExpression' && n.property.name === 'href') n = n.object;
      else if (n?.type === 'CallExpression' && n.callee.name === 'pathToFileURL') [n] = n.arguments;
      else return requireBaseDir(evalNode(n), fileRel);
    }
  };
  walk(ast, (n) => {
    if ((n.type === 'ImportDeclaration' || n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration') && n.source) {
      add('import', n, evalNode(n.source), true);
    } else if (n.type === 'ImportExpression') {
      add('dynamic-import', n, evalNode(n.source), true);
    } else if (n.type === 'CallExpression' && n.arguments.length && n.callee.object?.name === 'module' && (n.callee.property.name ?? n.callee.property.value) === 'require') {
      add('require', n, evalNode(n.arguments[0]), true);
    } else if (n.type === 'CallExpression') {
      const c = n.callee;
      if (!n.arguments.length) return;
      if (c.type === 'Identifier' && ctx.requireFns.has(c.name)) add('require', n, evalNode(n.arguments[0]), true);
      else if (c.type === 'MemberExpression' && c.object.type === 'Identifier' && ctx.requireFns.has(c.object.name) && c.property.name === 'resolve') add('require', n, evalNode(n.arguments[0]), true);
      else if (isCreateRequireCall(c, ctx)) add('require', n, evalNode(n.arguments[0]), true);
      else if (isPathCall(c, ctx)) add('path', n, evalNode(n), false);
      else if ((c.type === 'Identifier' && ctx.fsFns.has(c.name)) || (c.type === 'MemberExpression' && isFsObject(c.object, ctx))) add('path', n, evalNode(n.arguments[0]), false);
    } else if (n.type === 'NewExpression' && n.callee.type === 'Identifier' && n.callee.name === 'URL' && n.arguments.length >= 2) {
      const parts = evalNode(n);
      add('url', n, parts, false);
    }
  });
  refs.useCounts = countConstUses(ast);
  if (parsed.isCode) {
    // 변환이 지운 참조(import type · 타입 속 import() · 죽은 분기)를 원문에서 되찾는다
    const have = new Set(refs.map((r) => r.static));
    for (const m of original.matchAll(ERASED_REF)) {
      const word = m[1] || m[2];
      const a = partsToAnalysis([{ lit: m[4] }], fileRel, { moduleSpec: true });
      if (a.static === null || have.has(a.static) || (word === 'require' && ctx.reqBase.has('require')) || !parsed.isCode(m.index, word.length)) continue;
      have.add(a.static);
      refs.push({ kind: word === 'require' ? 'require' : 'import', erased: true, line: lineAt(m.index), raw: m[0].slice(0, 200), ...a });
    }
  }
  return refs;
}

/** `(` 바로 뒤 위치부터 짝 맞는 `)` 직전까지의 인자 글을 따옴표를 존중해 잘라 온다. */
function callArgumentText(text, start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < text.length && i < start + 2000; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') { i += 1; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') {
      if (depth === 0) return text.slice(start, i);
      depth -= 1;
    } else if (c === ',' && depth === 0) return text.slice(start, i);
  }
  return null;
}

/** `(` 바로 뒤부터 짝 맞는 `)`까지 최상위 쉼표로 나눈 인자 글 목록(GD17). */
function callArgumentsText(text, start) {
  const out = [];
  let pos = start;
  for (let k = 0; k < 16; k++) {
    const a = callArgumentText(text, pos);
    if (a === null) return null;
    if (a.trim()) out.push(a.trim());
    pos += a.length;
    if (text[pos] !== ',') return out;
    pos += 1;
  }
  return out;
}

/** 인자 글을 최상위 `+`로 나눠 조각 목록으로 바꾼다. 문자 리터럴이 아닌 조각은 동적. */
function argumentParts(arg) {
  const pieces = [];
  let depth = 0; let quote = null; let cur = '';
  for (let i = 0; i < arg.length; i++) {
    const c = arg[i];
    if (quote) {
      cur += c;
      if (c === '\\') { cur += arg[i + 1] || ''; i += 1; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; cur += c; continue; }
    if ('([{'.includes(c)) depth += 1;
    if (')]}'.includes(c)) depth -= 1;
    if (c === '+' && depth === 0) { pieces.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  pieces.push(cur.trim());
  const parts = [];
  for (const p of pieces) {
    const m = p.match(/^(['"`])((?:\\.|(?!\1)[^\\])*)\1$/su);
    if (m && !(m[1] === '`' && m[2].includes('${'))) parts.push({ lit: m[2] });
    else if (m) parts.push(...m[2].split(/\$\{[^}]*\}/u).flatMap((lit, i) => (i ? [{ dyn: true }, { lit }] : [{ lit }])));
    else parts.push({ dyn: true });
  }
  return parts;
}

/**
 * TS·TSX·JSX(또는 AST 해석 실패) 정규식 폴백. `import('./a' + x)`·템플릿 결합·변수 인자처럼 정적으로 확정되지 않는
 * 모듈 지정자는 첫 조각만 뽑아 통과시키지 않고 `concat: true`(동적 모듈 지정자)로 표시한다(GC4).
 * 문자 리터럴만 `+`로 이은 경우(`'./legacy' + '.js'`)는 이어 붙인 정적 경로로 확정한다.
 */
/**
 * 주석을 걷은 JS·TS 글을 어휘 토큰으로 나눈다. 문자열('…' "…" `…`)은 통째로 한 토큰이라
 * 안의 `from`·`;`·`=`가 문장 구조로 읽히지 않는다(GA14·GA24). 토큰: { t: 'str'|'id'|'p', v, q?, start, end }
 */
function tokenizeJs(text) {
  const toks = [];
  const ID = /[\p{L}\p{N}_$]/u;
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1;
      toks.push({ t: 'str', q: c, v: text.slice(i + 1, Math.min(j, text.length)), start: i, end: Math.min(j + 1, text.length) });
      i = j + 1;
      continue;
    }
    if (/\s/u.test(c)) { i += 1; continue; }
    if (ID.test(c)) {
      let j = i + 1;
      while (j < text.length && ID.test(text[j])) j += 1;
      toks.push({ t: 'id', v: text.slice(i, j), start: i, end: j });
      i = j;
      continue;
    }
    toks.push({ t: 'p', v: c, start: i, end: i + 1 });
    i += 1;
  }
  return toks;
}

const EXPORT_DECL = new Set(['const', 'let', 'var', 'function', 'async', 'class', 'interface', 'enum', 'declare', 'abstract', 'default', 'namespace', 'module', 'import']);

/**
 * 정적 import/export 문의 모듈 지정자 토큰을 찾는다.
 *  import '<spec>' · import [type] <식별자 | * as id | { … } 콤마 조합> from '<spec>' · export [type] <* [as id] | { … }> from '<spec>'
 * 선언형 export(const·function·class…)와 중괄호 밖 `=`·`;`·문자열·괄호가 from보다 먼저 나오면 모듈 문이 아니다.
 */
function scanStaticModuleStatements(text) {
  const toks = tokenizeJs(text);
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const k = toks[i];
    if (k.t !== 'id' || (k.v !== 'import' && k.v !== 'export')) continue;
    const prev = toks[i - 1];
    if (prev && prev.t === 'p' && prev.v === '.') continue; // obj.import · import.meta 앞쪽
    let j = i + 1;
    let n = toks[j];
    if (!n) break;
    if (k.v === 'import') {
      if (n.t === 'str') { out.push({ start: k.start, end: n.end, spec: n }); continue; } // 부작용 import
      if (n.t === 'p' && (n.v === '(' || n.v === '.')) continue; // import(…) · import.meta
    } else {
      if (n.t === 'id' && EXPORT_DECL.has(n.v)) continue;
      if (n.t === 'id' && n.v === 'type') {
        const n2 = toks[j + 1];
        if (!(n2 && n2.t === 'p' && (n2.v === '{' || n2.v === '*'))) continue; // export type X = …
      } else if (!(n.t === 'p' && (n.v === '{' || n.v === '*'))) continue;
    }
    // 절을 따라가며 중괄호 밖에서 `from '<spec>'`을 찾는다
    let depth = 0;
    let found = null;
    for (let steps = 0; j < toks.length && steps < 5000; j++, steps++) {
      n = toks[j];
      if (depth > 0) {
        if (n.t === 'p' && n.v === '{') depth += 1;
        else if (n.t === 'p' && n.v === '}') depth -= 1;
        continue;
      }
      if (n.t === 'p' && n.v === '{') { depth = 1; continue; }
      if (n.t === 'id' && n.v === 'from' && toks[j + 1] && toks[j + 1].t === 'str') { found = toks[j + 1]; break; }
      if (n.t === 'id' && (n.v === 'import' || n.v === 'export')) break;
      if (n.t === 'id' || (n.t === 'p' && (n.v === ',' || n.v === '*'))) continue;
      break; // 문자열 · = · ; · ( 등 — 모듈 문이 아니다
    }
    if (found) out.push({ start: k.start, end: found.end, spec: found });
  }
  return out;
}

const PATH_MODULE = /^(?:node:)?path(?:\/(?:posix|win32))?$/u;
const FS_MODULE = /^(?:node:)?fs(?:\/promises)?$/u;

/** `import { join, resolve as r } from 'node:path'` · `const { join, resolve: r } = require('path')`의 로컬 이름 → 원래 이름(GA50). */
function collectDestructuredAliases(text, modRe) {
  const aliases = new Map();
  const addList = (list, sep) => {
    for (const item of list.split(',')) {
      const parts = item.trim().replace(/^type\s+/u, '').split(sep).map((s) => s.trim());
      const orig = parts[0];
      const local = parts[1] || parts[0];
      if (/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(orig) && /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(local)) aliases.set(local, orig);
    }
  };
  for (const m of text.matchAll(/\bimport\s+(?:type\s+)?(?:[\p{L}_$][\p{L}\p{N}_$]*\s*,\s*)?\{([^}]*)\}\s*from\s*(['"`])([^'"`]+)\2/gu)) {
    if (modRe.test(m[3])) addList(m[1], /\s+as\s+/u);
  }
  for (const m of text.matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\s*\(\s*(['"`])([^'"`]+)\2\s*\)/gu)) {
    if (modRe.test(m[3])) addList(m[1], /\s*:\s*/u);
  }
  return aliases;
}

function textArgParts(a) {
  const base = /^(?:__dirname|import\.meta\.dirname)$/u.test(a) ? 'filedir' : /^(?:__filename|import\.meta\.(?:url|filename))$/u.test(a) ? 'filepath' : /^process\.cwd\(\s*\)$/u.test(a) ? 'root' : null;
  if (base) return [{ base }];
  const call = a.match(/^(?:(?:path|nodePath|pathLib)(?:\.(?:posix|win32))?\.)?(?:(join|resolve)|(pathToFileURL|fileURLToPath)|new\s+(URL))\s*\(/u);
  const args = call && callArgumentsText(a, call[0].length);
  if (!args?.length) return argumentParts(a);
  const all = args.map(textArgParts);
  const [spec, b] = all;
  if (call[1]) { const parts = all.flatMap((x, i) => (i ? [{ lit: '/' }, ...x] : x)); return call[1] === 'resolve' ? dropTailSlash(parts) : parts; }
  if (call[2]) return spec;
  return b?.length === 1 && b[0].base === 'filepath' ? [{ base: 'filedir' }, { lit: '/' }, ...spec] : [{ dyn: true }];
}

// GA16: 주석 제거가 어긋나도 원문 줄에서 잡는다
function rawLiteralRefs(source, fileRel) {
  const out = [];
  source.split('\n').forEach((line, i) => {
    if (/^\s*(?:\/\/|\*(?:\s|\/|$))/u.test(line)) return;
    for (const m of line.matchAll(/(?:(?:^|[^\p{L}\p{N}_$.'"])(import|export)\b[^'"`;=()]*?|^\s*[^'"`;=()]*\})\s*\bfrom\s*(['"])(\.[^'"]*)\2|\bimport\s*(['"])(\.[^'"]*)\4|\b(import|require(?:\.resolve)?)\s*\(\s*(['"`])(\.[^'"`$]*)\7\s*[),]/gu)) {
      out.push({ kind: !m[6] ? 'import' : m[6] === 'import' ? 'dynamic-import' : 'require', line: i + 1, raw: m[0].trim().slice(0, 200), concat: false, ...partsToAnalysis([{ lit: m[3] ?? m[5] ?? m[8] }], fileRel, { moduleSpec: true }) });
    }
  });
  return out;
}

function extractModuleRefsRegex(source, fileRel) {
  const text = stripJsComments(source, !/\.[cm]?ts$/iu.test(fileRel)); // D4: 인라인 주석의 따옴표·세미콜론이 매칭을 끊지 않게 주석부터 걷는다
  const refs = [];
  const reqDirs = new Map();
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_$.])([\p{L}_$][\p{L}\p{N}_$]*)\s*(?::[^=;\n]+)?=\s*(?:[\p{L}_$][\p{L}\p{N}_$]*\.)?createRequire\s*\(/gu)) {
    const arg = callArgumentText(text, m.index + m[0].length);
    reqDirs.set(m[1], reqDirs.has(m[1]) || arg === null ? { unknown: true } : requireBaseDir(textArgParts(arg.trim()), fileRel));
  }
  const lineOf = (pos) => text.slice(0, pos).split('\n').length;
  // GA14·GA24: 정적 import/export 문은 어휘 토큰으로 읽는다(문자열 속 from · 지정자 속 ; 오탐·끊김 없음)
  for (const st of scanStaticModuleStatements(text)) {
    const q = st.spec.q;
    const body = st.spec.v;
    const concat = q === '`' && body.includes('${');
    const parts = concat ? argumentParts(`${q}${body}${q}`) : [{ lit: body }];
    refs.push({ kind: 'import', line: lineOf(st.start), raw: text.slice(st.start, st.end).slice(0, 200), concat, ...partsToAnalysis(parts, fileRel, { moduleSpec: true }) });
  }
  // 호출형 import(…)·require(…)·require.resolve(…): 인자 전체를 읽어 결합 여부를 가린다
  const reqNames = [...new Set(['require', ...reqDirs.keys()])].map(escapeRegExp).join('|');
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_$])(import|(${reqNames})(?:\\.resolve)?)\\s*\\(`, 'gu'))) {
    const arg = callArgumentText(text, m.index + m[0].length);
    if (arg === null || !arg.trim()) continue;
    const kind = m[1] === 'import' ? 'dynamic-import' : 'require';
    const parts = argumentParts(arg.trim());
    const concat = parts.some((p) => p.dyn);
    const merged = concat ? parts : [{ lit: parts.map((p) => p.lit).join('') }];
    merged.specDir = m[2] && reqDirs.get(m[2]);
    refs.push({ kind: concat ? (parts.length === 1 ? 'dynamic-unknown' : kind) : kind, line: lineOf(m.index), raw: `${m[0]}${arg}`.slice(0, 200), concat, ...partsToAnalysis(merged, fileRel, { moduleSpec: true }), ...(concat ? { dynamic: true } : {}) });
  }
  // GD17: path.join·path.resolve·fs.*·new URL 경로 조립도 JS AST 경로와 같게 본다
  for (const m of text.matchAll(/\b(?:(?:path|nodePath|pathLib)(?:\.(?:posix|win32))?\.(join|resolve)|(fs(?:\.promises)?\.[A-Za-z]+)|new\s+(URL))\s*\(/g)) {
    const args = callArgumentsText(text, m.index + m[0].length);
    if (!args || !args.length) continue;
    const argParts = (a) => {
      if (/^(?:__dirname|import\.meta\.dirname)$/u.test(a)) return [{ base: 'filedir' }];
      if (/^(?:__filename|import\.meta\.(?:url|filename))$/u.test(a)) return [{ base: 'filepath' }];
      if (/^process\.cwd\(\s*\)$/u.test(a)) return [{ base: 'root' }];
      return textArgParts(a);
    };
    let parts;
    if (m[3]) {
      const spec = argParts(args[0]);
      if (args.length < 2) parts = spec;
      else { const b = argParts(args[1]); parts = b.length === 1 && b[0].base === 'filepath' ? [{ base: 'filedir' }, { lit: '/' }, ...spec] : [{ dyn: true }]; }
    } else if (m[2]) parts = argParts(args[0]);
    else parts = args.flatMap((a, i) => (i ? [{ lit: '/' }, ...argParts(a)] : argParts(a)));
    refs.push({ kind: m[3] ? 'url' : 'path', line: lineOf(m.index), raw: `${m[0]}${args.join(', ')}`.slice(0, 200), concat: false, ...partsToAnalysis(parts, fileRel, { moduleSpec: false }) });
  }
  // GA50: 구조 분해로 받은 path.join·resolve(`join(__dirname, …)`)와 fs 읽기 함수(`readFileSync(…)`)도 경로 조립으로 본다
  const pathJoinAliases = [...collectDestructuredAliases(text, PATH_MODULE)].filter(([, orig]) => PATH_FUNCS.has(orig)).map(([local]) => local);
  const fsReadAliases = [...collectDestructuredAliases(text, FS_MODULE)].map(([local]) => local);
  const bare = [...new Set([...pathJoinAliases, ...fsReadAliases])];
  if (bare.length) {
    const pathSet = new Set(pathJoinAliases);
    const re = new RegExp(`(?<![\\p{L}\\p{N}_$.])(${bare.map(escapeRegExp).join('|')})\\s*\\(`, 'gu');
    for (const m of text.matchAll(re)) {
      // 선언 자리(`function join(`)는 호출이 아니다
      if (/\bfunction\s*$/u.test(text.slice(Math.max(0, m.index - 20), m.index))) continue;
      const args = callArgumentsText(text, m.index + m[0].length);
      if (!args || !args.length) continue;
      const argParts = (a) => {
        if (/^(?:__dirname|import\.meta\.dirname)$/u.test(a)) return [{ base: 'filedir' }];
        if (/^(?:__filename|import\.meta\.(?:url|filename))$/u.test(a)) return [{ base: 'filepath' }];
        if (/^process\.cwd\(\s*\)$/u.test(a)) return [{ base: 'root' }];
        return textArgParts(a);
      };
      const parts = pathSet.has(m[1]) ? args.flatMap((a, i) => (i ? [{ lit: '/' }, ...argParts(a)] : argParts(a))) : argParts(args[0]);
      refs.push({ kind: 'path', line: lineOf(m.index), raw: `${m[0]}${args.join(', ')}`.slice(0, 200), concat: false, ...partsToAnalysis(parts, fileRel, { moduleSpec: false }) });
    }
  }
  const have = new Set(refs.map((r) => r.static));
  for (const r of rawLiteralRefs(source, fileRel)) if (r.static !== null && !have.has(r.static) && !(r.kind === 'require' && reqDirs.has('require'))) refs.push(r);
  return refs;
}

// ───────────────────────── 대상·토큰 ─────────────────────────

function escapeRegExp(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function within(p, t) { return p === t || p.startsWith(`${t}/`); }

export const MODULE_EXTS = Object.freeze(['.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx', '.mts', '.cts', '.json', '.node']);
const TS_FOR_JS = Object.freeze({ '.js': ['.ts', '.tsx'], '.jsx': ['.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] });

/**
 * 모듈 지정자가 실제로 풀릴 수 있는 저장소 경로 후보 전부(GC3·C1).
 * `./old-helper` → old-helper{.js,.cjs,…}, old-helper/index.*,
 * TS ESM의 `./util.js` → util.ts·util.tsx(같은 이름 .js가 없어도 TS 컴파일러가 잇는 짝).
 */
export function moduleCandidates(p) {
  if (!p) return [];
  const out = new Set([p]);
  for (const ext of MODULE_EXTS) { out.add(`${p}${ext}`); out.add(`${p}/index${ext}`); }
  const m = p.match(/(\.(?:js|jsx|mjs|cjs))$/u);
  if (m) for (const alt of TS_FOR_JS[m[1]]) out.add(`${p.slice(0, -m[1].length)}${alt}`);
  return [...out];
}

function hitsTarget(p, t) { return moduleCandidates(p).some((c) => within(c, t)); }

/** 대상 하나의 경계 토큰 목록. 숫자 슬러그는 경로 문맥으로만 잡는다. */
export function targetTokens(target, isDir) {
  const tokens = new Set([target]);
  const base = target.split('/').pop();
  const parent = target.includes('/') ? target.slice(0, target.lastIndexOf('/')) : '';
  const parentBase = parent.split('/').pop();
  const extra = [];
  if (isDir) {
    if (/^\d+$/.test(base)) {
      if (parentBase) extra.push(`${escapeRegExp(parentBase)}(?:[\\\\/]|['"\`]\\s*[,+]\\s*['"\`])${escapeRegExp(base)}`);
    } else {
      tokens.add(base);
    }
  } else {
    tokens.add(base);
    const stem = base.replace(/\.[^.]+$/, '');
    if (parentBase && stem && stem !== base) tokens.add(`${parentBase}/${stem}`);
    if (/\.py$/iu.test(base)) {
      const segs = target.replace(/\.py$/iu, '').split('/');
      const last = escapeRegExp(segs[segs.length - 1]);
      for (let i = 0; i < segs.length - 1; i += 1) {
        extra.push(segs.slice(i).map(escapeRegExp).join('\\.'));
        extra.push(String.raw`from\s+${segs.slice(i, -1).map(escapeRegExp).join('\\.')}\s+import\s*(?:\((?:[^)#]|#[^\n]*\n)*?|\s(?:\\\r?\n|[^\n;(#])*?)(?<![\p{L}\p{N}_])${last}`);
      }
    }
  }
  return [...[...tokens].map(escapeRegExp), ...extra];
}

export function boundaryRegex(tokens) {
  return new RegExp(`${BOUNDARY_BEFORE}(?:${tokens.join('|')})${BOUNDARY_AFTER}`, 'gu');
}

// ───────────────────────── 트리 읽기 ─────────────────────────

function lsTree(repo, treeish) {
  const r = git(repo, ['ls-tree', '-r', '-l', '-z', '--full-tree', treeish], { encoding: 'buffer' });
  const out = new Map();
  for (const rec of r.stdout.toString('utf8').split('\0')) {
    if (!rec) continue;
    const tab = rec.indexOf('\t');
    const [mode, type, sha, size] = rec.slice(0, tab).trim().split(/\s+/);
    out.set(rec.slice(tab + 1), { mode, type, sha, size: size === '-' ? 0 : Number(size) });
  }
  return out;
}

/**
 * blob 묶음 읽기. 결과 Map에 `.missing`(읽지 못한 sha 목록)을 붙인다.
 * cat-file이 실패하면 던지고(호출부가 차단), `missing`으로 돌아온 blob은 조용히 건너뛰지 않도록 기록한다(GC5).
 */
export function readBlobs(repo, shas) {
  const result = new Map();
  const uniq = [...new Set(shas)];
  const CHUNK = 1500;
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const part = uniq.slice(i, i + CHUNK);
    const r = git(repo, ['cat-file', '--batch'], { input: `${part.join('\n')}\n`, encoding: 'buffer' });
    const buf = r.stdout;
    let pos = 0;
    while (pos < buf.length) {
      const nl = buf.indexOf(0x0a, pos);
      if (nl < 0) break;
      const header = buf.slice(pos, nl).toString('utf8').split(' ');
      if (header[1] === 'missing') { pos = nl + 1; continue; }
      const size = Number(header[2]);
      if (!Number.isFinite(size) || nl + 1 + size > buf.length) break;
      result.set(header[0], buf.slice(nl + 1, nl + 1 + size));
      pos = nl + 1 + size + 1;
    }
  }
  result.missing = uniq.filter((s) => !result.has(s));
  return result;
}

/**
 * blob 바이트를 글로 바꾼다. UTF-16LE/BE(BOM 또는 짝·홀 자리 NUL 무늬, Windows PowerShell `.ps1`에 흔함)는
 * 해독해서 스캔하고, 그 밖에 NUL이 있으면 바이너리로 본다(null).
 */
export function decodeTextBlob(buf) {
  if (!buf) return null;
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return swap16(buf.slice(2)).toString('utf16le');
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
  const n = Math.min(buf.length, 8192);
  let nul = 0; let evenNul = 0; let oddNul = 0;
  for (let i = 0; i < n; i++) if (buf[i] === 0) { nul += 1; if (i % 2 === 0) evenNul += 1; else oddNul += 1; }
  if (!nul) return buf.toString('utf8');
  const pairs = Math.floor(n / 2);
  if (pairs >= 2 && n % 2 === 0) {
    // ASCII 위주 UTF-16: 한쪽 자리에 NUL이 몰리고 다른 쪽은 거의 없다
    if (oddNul >= pairs * 0.3 && evenNul <= pairs * 0.02) return buf.toString('utf16le');
    if (evenNul >= pairs * 0.3 && oddNul <= pairs * 0.02) return swap16(buf).toString('utf16le');
  }
  return null;
}

function swap16(b) {
  const c = Buffer.from(b.slice(0, b.length - (b.length % 2)));
  c.swap16();
  return c;
}

// ───────────────────────── 저장소 신원·상태 ─────────────────────────

function repoIdentity(repoRoot, which, canonical, remoteCheckFn, violations, strictUntracked) {
  const info = { repo: which, root: repoRoot };
  const env = gitEnv(which);
  const git = (cwd, args, opts = {}) => gitRaw(cwd, args, { ...opts, env });
  const top = git(repoRoot, ['rev-parse', '--show-toplevel'], { allowFail: true });
  if (top.status !== 0) { violations.push({ rule: 'not_git_repo', repo: which, path: repoRoot }); return info; }
  const realOf = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const fold = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  if (fold(realOf(String(top.stdout).trim())) !== fold(realOf(repoRoot))) {
    violations.push({ rule: 'not_repo_toplevel', repo: which, path: repoRoot, toplevel: String(top.stdout).trim() });
    return info;
  }

  const rawUrl = String(git(repoRoot, ['config', '--get', 'remote.origin.url'], { allowFail: true }).stdout || '').trim();
  const expandedUrl = String(git(repoRoot, ['ls-remote', '--get-url', 'origin'], { allowFail: true }).stdout || '').trim();
  info.originUrl = sanitizeGitUrl(rawUrl);
  info.originUrlExpanded = sanitizeGitUrl(expandedUrl);
  if (!slugMatches(rawUrl, canonical.slug) || !slugMatches(expandedUrl, canonical.slug)) {
    violations.push({ rule: 'origin_not_canonical', repo: which, rawUrl: sanitizeGitUrl(rawUrl), expandedUrl: sanitizeGitUrl(expandedUrl), expected: canonical.slug });
  }
  // GD15: 삭제가 실제로 전달될 push 주소(remote.origin.pushurl 포함)도 모두 정본이어야 한다
  const pushUrls = [
    ...String(git(repoRoot, ['remote', 'get-url', '--push', '--all', 'origin'], { allowFail: true }).stdout || '').split(/\r?\n/u),
    ...String(git(repoRoot, ['config', '--get-all', 'remote.origin.pushurl'], { allowFail: true }).stdout || '').split(/\r?\n/u),
  ].map((u) => u.trim()).filter(Boolean);
  const badPush = pushUrls.filter((u) => !slugMatches(u, canonical.slug));
  if (!violations.some((v) => v.rule === 'origin_not_canonical' && v.repo === which) && (!pushUrls.length || badPush.length)) violations.push({ rule: 'origin_push_not_canonical', repo: which, pushUrls: pushUrls.map(sanitizeGitUrl), expected: canonical.slug });

  const diff = git(repoRoot, ['diff', '--quiet'], { allowFail: true });
  if (diff.status !== 0) {
    const files = String(git(repoRoot, ['diff', '--name-only'], { allowFail: true }).stdout || '').split('\n').filter(Boolean);
    violations.push({ rule: 'unstaged_changes', repo: which, files: files.slice(0, 50) });
  }
  const ut = git(repoRoot, ['ls-files', '--others', '--exclude-standard'], { allowFail: true });
  if (ut.status !== 0) violations.push({ rule: 'untracked_list_failed', repo: which, error: String(ut.stderr || '').trim() });
  const untracked = String(ut.stdout || '').split('\n').filter(Boolean);
  info.untracked = untracked.length;
  if (untracked.length && strictUntracked) violations.push({ rule: 'untracked_files', repo: which, files: untracked.slice(0, 50) });

  const head = String(git(repoRoot, ['rev-parse', 'HEAD'], { allowFail: true }).stdout || '').trim();
  info.head = head;
  let remoteSha = null;
  try {
    remoteSha = String(remoteCheckFn({ repo: which, url: canonical.https, cwd: os.tmpdir() }) || '').trim();
  } catch (e) {
    violations.push({ rule: 'remote_check_failed', repo: which, url: canonical.https, error: e.message });
  }
  info.remoteMaster = remoteSha;
  if (remoteSha !== null) {
    if (!SHA40.test(remoteSha)) violations.push({ rule: 'remote_sha_invalid', repo: which, remoteSha });
    else if (remoteSha !== head) violations.push({ rule: 'head_not_remote_master', repo: which, head, remoteMaster: remoteSha });
  }

  const wt = git(repoRoot, ['write-tree'], { allowFail: true });
  const tree = String(wt.stdout || '').trim();
  if (wt.status !== 0 || !SHA40.test(tree)) violations.push({ rule: 'write_tree_failed', repo: which, error: String(wt.stderr || '').trim() });
  else info.candidateTreeSha = tree;
  return info;
}

// ───────────────────────── 본 검사 ─────────────────────────

function normalizeTarget(t) {
  const s = String(t || '').replace(/\\/g, '/').replace(/\/+$/, '').replace(/^\.\//, '');
  if (!s || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) return null;
  return s;
}

/** GC6: 리다이렉트로 인정하는 실제 라우팅·이동 규칙 파일. README 같은 문서 언급은 인정하지 않는다. */
export function isRedirectRuleFile(rel) {
  const base = rel.split('/').pop();
  // GD19: 실제 배포 라우팅 설정과 리다이렉트 생성기(build.*)만 인정한다. 읽는 곳 없는 임의 모듈(map.mjs 등)은 제외
  return /^(?:_redirects|vercel\.json|netlify\.toml|_routes\.json|staticwebapp\.config\.json|build\.[cm]?js)$/iu.test(base);
}

const REDIRECT_BUILD = /^build\.[cm]?js$/iu;

/** 리다이렉트 생성기를 부를 수 있는 빌드·배포 진입점 파일(package.json · 워크플로 · 스크립트). */
function isBuildConsumerFile(rel) {
  if (/(?:^|\/)node_modules\//u.test(rel) || /^docs\//u.test(rel)) return false;
  if (rel === 'tools/살생부검증.mjs' || /^tests?\//u.test(rel)) return false;
  const base = rel.split('/').pop();
  if (base === 'package.json') return true;
  if (/^\.github\/workflows\/[^/]+\.ya?ml$/iu.test(rel)) return true;
  if (within(rel, REDIRECT_ROOT)) return false; // 같은 폴더의 다른 모듈은 package.json만 진입점으로 인정한다
  return /\.(?:[cm]?js|[cm]?ts|sh|ps1|cmd|bat)$/iu.test(base);
}

const NODE_RUNNER = /(?:^|[\s"'=:([,/\\])(?:node|bun|tsx|ts-node|deno)(?:\.exe)?["']?\s/iu;

const NON_RUN_FLAG = /^(?:--(?:check|test|eval|print|help|version|run|build-sea|experimental-sea-config|prof-process|v8-options|completion-bash)(?:=|$)|-[cehpv]+$)/u;
/** 다음 토큰을 값으로 먹는 실행기 옵션(node --help의 `=...` 항목 + bun · deno · tsx · ts-node). */
const VALUE_FLAG = new RegExp(`^(?:-[rCPOIDdlF]|--(?:${[
  'allow-fs-(?:read|write)|bench-[\\w-]+|build-snapshot-config|conditions|(?:experimental-(?:default-)?)?config(?:-file)?|cpu-prof-(?:dir|interval|name)|diagnostic-dir',
  'disable-(?:proto|warning)|dns-result-order|env-file(?:-if-exists)?|(?:experimental-)?loader|experimental-(?:package-map|test-tag-filter|test-isolation)|heap-prof-(?:dir|interval|name)',
  'heapsnapshot-(?:near-heap-limit|signal)|icu-data-dir|import|input-type|inspect-publish-uid|localstorage-file|max-http-header-size|max-old-space-size-percentage',
  'network-family-autoselection-attempt-timeout|openssl-config|process-timeout|redirect-warnings|report-(?:directory|dir|filename|signal)|require|secure-heap(?:-min)?|snapshot-blob',
  'test-[\\w-]+|title|tls-(?:cipher-list|keylog)|trace-(?:event-categories|event-file-pattern|require-module)|unhandled-rejections|use-largepages|v8-pool-size|vfs-load|watch-(?:kill-signal|path)',
  'preload|cwd|define|port|filter|tsconfig(?:-override)?|import-map|cert|location|seed|project|compiler|compiler-?options|ignore|ignore-?diagnostics|scope-dir',
].join('|')}))$`, 'iu');
/** GA1: 옵션과 그 값을 왼쪽부터 소비하고 실제로 실행되는 첫 위치 인자의 자리를 준다. 실행이 아니면 -1, 값을 모르는 토큰(null) 때문에 자리를 정할 수 없으면 -2. */
function entryIndex(runner, args) {
  let sub = /bun|deno/iu.test(runner) ? 'run' : /tsx/iu.test(runner) ? 'watch' : null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === null) return -2;
    const a = args[i].startsWith('--') ? args[i].replace(/_/gu, '-') : args[i];
    if (NON_RUN_FLAG.test(a)) return -1;
    if (a === '--') return args[i + 1] === null ? -2 : i + 1;
    if (VALUE_FLAG.test(a)) i += 1;
    else if (a === sub) sub = null;
    else if (!/^-./u.test(a)) return i;
  }
  return -1;
}
/** r6 GA3: 진입점 앞 실행기 옵션(하위 명령 `run` · `watch`와 `--` 구분자 제외). 값을 모르는 토큰이 있으면 null. */
function runnerOptions(runner, pre) {
  if (pre.some((a) => a === null)) return null;
  const sub = /bun|deno/iu.test(runner) ? 'run' : /tsx/iu.test(runner) ? 'watch' : null;
  const out = [];
  let subUsed = false;
  for (const a of pre) {
    if (a === '--') continue;
    if (!subUsed && a === sub) { subUsed = true; continue; }
    out.push(a);
  }
  return out;
}
const SHELL_DYNAMIC = /[$`%*?]/u;
/** r6 GA3: 셸 리다이렉션 연산자(`>` · `>>` · `<` · `2>` · `&>` · `2>&1`). 대상이 붙어 있지 않으면 다음 토큰이 대상이다. */
const SHELL_REDIRECT = /^(?:\d*|&)(?:>>?|<)(?:&(?:\d+|-))?/u;
/** 리다이렉션 토큰과 그 대상만 빼고 나머지 실행 인자를 순서대로 남긴다. 단독 `&`(뒤로 보내기)에서 멈춘다. */
function stripShellRedirects(raw) {
  const out = [];
  for (let i = 0; i < raw.length; i += 1) {
    const t = raw[i];
    if (t === '&') break;
    const r = SHELL_REDIRECT.exec(t);
    if (r && r[0]) { if (r[0] === t && !/&(?:\d+|-)$/u.test(t)) i += 1; continue; }
    out.push(t);
  }
  return out;
}
/**
 * GA2: 명령 글에서 pathRe 생성기를 실제로 실행하는 자리마다 { pos, args, node, runner }를 준다.
 * args는 생성기 뒤 실행 인자, node는 생성기 앞 실행기 옵션. 값을 정할 수 없는 조각(변수 · 치환 · 와일드카드)이 있으면 그 칸이 null이다.
 * r6 GA1: 값을 모르는 토큰 때문에 진입점을 정할 수 없는데 그 뒤에 생성기 경로가 있으면 실행 여부를 배제할 수 없어 args null로 남긴다.
 */
const commandRunArgs = (cmd, pathRe) => cmd.split(/&&|\|\||[;|\n]/u).flatMap((seg, pos) => {
  const runner = NODE_RUNNER.exec(seg);
  if (!runner || /(?:^|[\s"'])(?:echo|printf|write-host|write-output)\s/iu.test(seg.slice(0, runner.index + 1))) return [];
  const raw = stripShellRedirects(seg.slice(runner.index + runner[0].length).match(/(?:"[^"]*"|'[^']*'|\S)+/gu) || []);
  const args = raw.map((a) => (SHELL_DYNAMIC.test(a) ? null : a.replace(/["']/gu, '')));
  const at = entryIndex(runner[0], args);
  if (at === -2) return args.some((a) => a !== null && pathRe.test(a)) ? [{ pos, args: null, node: null, runner: runner[0].trim() }] : [];
  if (at < 0 || !args[at] || !pathRe.test(args[at])) return [];
  const rest = args.slice(at + 1);
  return [{ pos, args: rest.some((a) => a === null) ? null : rest, node: runnerOptions(runner[0], args.slice(0, at)), runner: runner[0].trim() }];
});

/** GA2·GA3: JS 진입점이 생성기를 실행하는 자리마다 { pos, args, node, runner }(확정 못 하면 args null). import로 부르면 인자 없음. */
function jsRunArgs(text, rel, buildRel, pathRe) {
  const isBuild = (p) => !!p && moduleCandidates(p).includes(buildRel);
  const parsed = parseSource(text, rel);
  if (!parsed) return []; // 해석하지 못한 파일은 소비 근거가 아니다
  if (extractModuleRefs(text, rel).some((r) => !r.erased && /^(?:(?:dynamic-)?import|require)$/u.test(r.kind) && isBuild(r.static))) return [{ pos: -1, args: [], node: [], runner: 'node' }];
  const runner = /execpath|node|bun|tsx|deno/iu;
  const { ast, code } = parsed;
  const ctx = collectAliases(ast);
  const consts = collectConsts(ast);
  const evalNode = makeEvaluator(consts, ctx);
  const useCounts = countConstUses(ast);
  const spreadUses = new Map();
  walk(ast, (n) => { if (n.type === 'SpreadElement' && n.argument.type === 'Identifier') spreadUses.set(n.argument.name, (spreadUses.get(n.argument.name) || 0) + 1); });
  const isDyn = (p) => p.some((x) => x.dyn);
  // GA3: 모든 원소가 확정 글인 배열(상수 별칭 포함, 전개 말고는 쓰이지 않아 바뀌지 않는 것)만 원소 목록으로 펼친다. 모르면 null
  const staticArray = (node, depth = 0) => {
    if (!node || depth > 8) return null;
    if (node.type === 'Identifier') {
      const init = consts.get(node.name);
      return init?.type === 'ArrayExpression' && spreadUses.get(node.name) === useCounts.get(node.name) ? staticArray(init, depth + 1) : null;
    }
    if (node.type !== 'ArrayExpression') return null;
    const out = [];
    for (const el of node.elements) {
      if (!el) return null;
      if (el.type === 'SpreadElement') { const inner = staticArray(el.argument, depth + 1); if (!inner) return null; out.push(...inner); }
      else if (isDyn(evalNode(el))) return null;
      else out.push(el);
    }
    return out;
  };
  const shellOf = (x) => evalNode(x).map((p) => p.lit ?? (p.dyn ? '${?}' : '')).join('');
  const UNKNOWN = Symbol('unknown');
  const isBuildNode = (a) => { const r = a && a !== UNKNOWN && partsToAnalysis(evalNode(a), rel); return !!r && [r.static, ...r.tails].some(isBuild); };
  const runs = [];
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || !n.arguments.length) return;
    const { callee: c, arguments: [cmd, argv, opts] } = n;
    const fn = c.type === 'Identifier' ? ctx.cpFns.get(c.name) : ctx.moduleObjs.has(c.object?.name) ? c.property.name : null;
    if (/^exec(?:Sync)?$/u.test(fn)) { runs.push(...commandRunArgs(shellOf(cmd), pathRe).map((r) => ({ ...r, pos: n.start * 1000 + r.pos }))); return; }
    if (!(fn === 'fork' || (/^(?:spawn|execFile)(?:Sync)?$/u.test(fn) && runner.test(code.slice(cmd.start, cmd.end))))) return;
    if (fn !== 'fork' && argv && argv.type !== 'ArrayExpression') return;
    const runnerText = fn === 'fork' ? 'node' : code.slice(cmd.start, cmd.end);
    // GA3: 실제 런타임 인자 배열과 같게 전개를 펼친 뒤 옵션 값 소비를 센다.
    // r6 GA1: 펼칠 수 없는 전개는 버리지 않고 「모르는 자리」로 남겨, 그 때문에 생성기 실행 여부 · 인자를 정할 수 없으면 확정 못 한 실행(args null)이 된다
    const flat = [];
    for (const a of fn === 'fork' ? [cmd, ...(argv?.elements || [])] : argv?.elements || []) {
      if (a?.type === 'SpreadElement') { const inner = staticArray(a.argument); if (inner) flat.push(...inner); else flat.push(UNKNOWN); } else flat.push(a);
    }
    const parts = flat.map((a) => (a === UNKNOWN || !a ? null : evalNode(a)));
    // 값을 모르는 인자는 null(자리 미정). `--플래그=모름`은 옵션임은 알지만 값은 모른다
    const texts = parts.map((p) => { if (!p) return null; const s = p.map((x) => x.lit ?? '').join(''); return isDyn(p) ? (/^--[\w-]+=/u.test(s) ? s : null) : p[0]?.base ? `/${s}` : s; });
    const known = parts.map((p) => !!p && !p.some((x) => x.lit === undefined));
    const at = entryIndex(runnerText, texts);
    // fork 옵션의 execArgv는 실행기 옵션이다 — 확정 글 배열이 아니면 실행을 확정하지 못한다
    const forkArgv = fn === 'fork' && opts?.type === 'ObjectExpression' ? opts.properties.find((p) => !p.computed && (p.key?.name ?? p.key?.value) === 'execArgv') : undefined;
    const forkOpts = fn === 'fork' && opts && (opts.type !== 'ObjectExpression' || opts.properties.some((p) => p.type === 'SpreadElement')) ? null : forkArgv ? staticArray(forkArgv.value) : [];
    if (at === -2) { if (flat.some(isBuildNode)) runs.push({ pos: n.start * 1000, args: null, node: null, runner: runnerText }); return; }
    if (at < 0 || !isBuildNode(flat[at])) return;
    const restKnown = known.slice(at + 1).every(Boolean);
    const preKnown = known.slice(0, at).every(Boolean) && forkOpts !== null;
    const lits = parts.map((p) => (p ? p.map((x) => x.lit).join('') : null));
    const forkNode = (forkOpts || []).map((x) => evalNode(x).map((y) => y.lit).join(''));
    runs.push({ pos: n.start * 1000, args: restKnown ? lits.slice(at + 1) : null, node: preKnown ? [...forkNode, ...runnerOptions(runnerText, lits.slice(0, at))] : null, runner: runnerText });
  });
  return runs;
}

/**
 * GA30·GA2: REDIRECT_ROOT/build.* 생성기가 후보 트리의 다른 빌드·배포 진입점에서 실제로 불리는가.
 * package.json은 scripts 명령만, 나머지는 실제 import·node 실행만 본다(GA18·GA34).
 * 부르는 자리마다 { unit, pos, cwd, args, node, runner } — unit은 한 번에 이어 실행되는 배포 단위(package.json 스크립트 하나 · 파일 하나),
 * pos는 그 안의 실행 순서, args · node는 소비자가 넘기는 생성기 인자 · 실행기 옵션 그대로(확정 못 하면 null).
 */
function buildGeneratorConsumed(buildRel, consumers) {
  const base = buildRel.split('/').pop();
  const stem = escapeRegExp(base.replace(/\.[^.]+$/u, ''));
  const ext = escapeRegExp(base.slice(base.lastIndexOf('.')));
  const dirName = escapeRegExp(REDIRECT_ROOT.split('/').pop());
  // r6 GA2: 하위 패키지 생성기(`R/sub/build.mjs`)는 그 하위 경로까지 맞아야 한다 — `R/build.mjs` 실행을 하위 생성기 실행으로 읽지 않는다
  const subDir = path.posix.dirname(buildRel.slice(REDIRECT_ROOT.length + 1));
  const subPat = subDir === '.' ? '' : `${subDir.split('/').map(escapeRegExp).join(String.raw`[\\/]+`)}${String.raw`[\\/]+`}`;
  const outer = new RegExp(String.raw`(?<![\p{L}\p{N}_.-])${dirName}(?:[\\/]+|['"${'`'}]\s*[,+]\s*['"${'`'}][\\/]?)${subPat}${stem}(?:${ext})?(?![\p{L}\p{N}_.-])`, 'u');
  const inner = new RegExp(String.raw`(?:^|[\s"'=])(?:\.\/)?${stem}${ext}(?=$|[\s"'&;|])`, 'mu');
  const runs = new Map();
  for (const { file, text } of consumers) {
    if (file === buildRel) continue;
    const local = within(file, REDIRECT_ROOT);
    let found = [];
    if (file.split('/').pop() === 'package.json') {
      if (local && path.posix.dirname(file) !== path.posix.dirname(buildRel)) continue;
      try {
        found = Object.entries(JSON.parse(text.replace(/^﻿/u, '')).scripts || {})
          .flatMap(([name, cmd]) => (typeof cmd === 'string' ? commandRunArgs(cmd, local ? inner : outer).map((r) => ({ ...r, unit: `${file}#${name}` })) : []));
      } catch { found = []; }
    } else if (!local) {
      found = (JS_EXT.test(file) ? (text.includes(REDIRECT_ROOT.split('/').pop()) ? jsRunArgs(text, file, buildRel, outer) : []) : commandRunArgs(text, outer)).map((r) => ({ ...r, unit: file }));
    }
    const cwd = local ? path.posix.dirname(buildRel) : '';
    for (const r of found) runs.set(JSON.stringify([r.unit, r.pos, cwd, r.args, r.node]), { ...r, cwd, gen: buildRel });
  }
  return [...runs.values()];
}

const REGEX_BEFORE = /[(,=:[!&|?{};+\-*%<>~^]/u;
const REGEX_KEYWORD_BEFORE = /(?:^|[^\p{L}\p{N}_$])(?:return|typeof|case|do|else|in|of|void|yield|await|delete|throw|instanceof|new)\s*$/u;

const CONTROL_BEFORE_PAREN = /(?:^|[^\p{L}\p{N}_$.])(?:if|while|with|for(?:\s+await)?)\s*$/u;
const JSX_TAG_TAIL = /(?:<(\/)[\w.:-]*\s*|(?:^|[^\p{L}\p{N}_$])<(?:[A-Za-z][\w.:-]*(?:\s[^<>]*)?)?)$/u;

function stripJsComments(text, jsx = false) {
  let out = '';
  const tpl = [];
  let inTpl = false;
  let last = '';
  const parens = [];
  const open = []; // 문맥별 열린 JSX 태그 수
  const isJsx = [];
  const jsxText = (i) => {
    let j = i + 1;
    while (j < text.length && text[j] !== '<' && text[j] !== '{') j += 1;
    out += text.slice(i + 1, j);
    last = '>';
    if (text[j] !== '{') return j - 1;
    out += '{'; last = '{';
    tpl.push(0); open[tpl.length] = 0; isJsx[tpl.length] = true;
    return j;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    open.length = isJsx.length = tpl.length + 1;
    if (inTpl) {
      out += c;
      if (c === '\\') { out += text[i + 1] || ''; i += 1; } else if (c === '`') { inTpl = false; last = '`'; } else if (c === '$' && text[i + 1] === '{') { out += '{'; i += 1; tpl.push(0); inTpl = false; last = '{'; }
      continue;
    }
    if (c === '`') { out += c; inTpl = true; continue; }
    if (c === '"' || c === "'") {
      if (/[\p{L}\p{N}_$]/u.test(text[i - 1] || '')) { out += c; last = c; continue; }
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      const end = text[j] === c ? j + 1 : j;
      out += text.slice(i, end);
      i = end - 1;
      last = c;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i += 1; out += '\n'; continue; }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2); const stop = end < 0 ? text.length : end + 2;
      out += ` ${text.slice(i, stop).replace(/[^\n]/gu, '')}`;
      i = stop - 1; continue;
    }
    if (jsx && c === '/' && (text[i - 1] === '<' || text[i + 1] === '>')) { out += c; last = c; continue; }
    if (c === '/' && (last === '' || REGEX_BEFORE.test(last) || REGEX_KEYWORD_BEFORE.test(out.slice(-24)))) {
      let j = i + 1; let cls = false;
      while (j < text.length && text[j] !== '\n') {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === '[') cls = true; else if (text[j] === ']') cls = false; else if (text[j] === '/' && !cls) break;
        j += 1;
      }
      if (text[j] === '/') { out += text.slice(i, j + 1); i = j; last = 'a'; continue; }
    }
    if (c === '(') parens.push(CONTROL_BEFORE_PAREN.test(out.slice(-16)));
    else if (c === ')' && parens.pop()) { out += c; last = ''; continue; }
    if (tpl.length && c === '{') tpl[tpl.length - 1] += 1;
    else if (tpl.length && c === '}') {
      if (isJsx[tpl.length] && tpl[tpl.length - 1] === 0) { tpl.pop(); out += c; i = jsxText(i); continue; }
      if (tpl[tpl.length - 1] === 0) { tpl.pop(); out += c; inTpl = true; continue; }
      tpl[tpl.length - 1] -= 1;
    } else if (jsx && c === '>' && last !== '=') {
      const tag = out.slice(-600).match(JSX_TAG_TAIL);
      if (tag) {
        const k = tpl.length;
        open[k] = Math.max(0, (open[k] || 0) + (tag[1] ? -1 : last === '/' ? 0 : 1));
        out += c; last = c;
        if (open[k]) i = jsxText(i);
        continue;
      }
    }
    out += c;
    if (!/\s/u.test(c)) last = c;
  }
  return out;
}

function consumerCode(rel, text) {
  if (/\.(?:ya?ml|sh|ps1)$/iu.test(rel)) return text.replace(/^\s*#.*$/gmu, '');
  if (/\.(?:cmd|bat)$/iu.test(rel)) return text.replace(/^\s*(?:rem\b|::).*$/gimu, '');
  return text;
}
const blankRanges = (text, ranges) => ranges.reduce((s, [a, b]) => s.slice(0, a) + ' '.repeat(b - a) + s.slice(b), text);
function maskLocalSpecs(text, specs) {
  return !specs.size ? text : text.replace(/((?:\bfrom|\bimport|\brequire(?:\.resolve)?)\s*\(?\s*)(['"`])([^'"`\n]+)\2/gu, (m, pre, q, spec) => (specs.has(spec) ? `${pre}${q}${' '.repeat(spec.length)}${q}` : m));
}
/**
 * GA11: 생성기 엔트리에서 상대 경로 정적 import · export from · require로 이어진 후보 트리 안 로컬 모듈(심볼릭 링크 제외)을 전이적으로 모은다.
 * r6 GA8: 모은 파일마다 저장소 루트까지 올라가는 각 폴더의 package.json(`type` · `imports` 해석용)도 함께 넣고,
 * 가장 가까운 package.json의 `imports`로 이어지는 `#…` 서브패스 대상 로컬 모듈도 전이적으로 따라간다.
 * 돌려줌 [[상대 경로, 버퍼]] — 엔트리 자신은 넣지 않는다.
 */
function generatorLocalDeps(repoRoot, mainTree, entries) {
  const out = [];
  const seen = new Set(entries.map(([p]) => p));
  const queue = [...entries];
  const blobOf = (rel) => {
    const e = rel && mainTree.get(rel);
    return e && e.type === 'blob' && e.mode !== '120000' ? readBlobs(repoRoot, [e.sha]).get(e.sha) : undefined;
  };
  const add = (rel) => {
    if (seen.has(rel)) return true;
    const b = blobOf(rel);
    if (!b) return false;
    seen.add(rel); out.push([rel, b]); queue.push([rel, b]);
    return true;
  };
  const pkgChain = (rel) => {
    const res = [];
    for (let d = path.posix.dirname(rel); ; d = path.posix.dirname(d)) {
      const pj = d === '.' || d === '' ? 'package.json' : `${d}/package.json`;
      if (mainTree.has(pj)) res.push(pj);
      if (d === '.' || d === '') return res;
    }
  };
  /** Node 서브패스 imports: 가장 가까운 package.json 하나만 본다. 대상 글(조건 객체 · 배열 안 포함) 중 `./` 로컬 경로만 돌려준다. */
  const hashTargets = (rel, spec) => {
    const pj = pkgChain(rel)[0];
    let imports;
    try { imports = JSON.parse((decodeTextBlob(blobOf(pj)) || '').replace(/^﻿/u, '')).imports; } catch { return []; }
    if (!imports || typeof imports !== 'object') return [];
    let value; let star = null;
    if (Object.hasOwn(imports, spec)) value = imports[spec];
    else {
      const keys = Object.keys(imports).filter((k) => k.includes('*') && spec.startsWith(k.slice(0, k.indexOf('*'))) && spec.endsWith(k.slice(k.indexOf('*') + 1)) && spec.length >= k.length - 1)
        .sort((a, b) => b.indexOf('*') - a.indexOf('*'));
      if (!keys.length) return [];
      value = imports[keys[0]];
      star = spec.slice(keys[0].indexOf('*'), spec.length - (keys[0].length - keys[0].indexOf('*') - 1));
    }
    const strs = [];
    const collect = (v) => { if (typeof v === 'string') strs.push(v); else if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === 'object') Object.values(v).forEach(collect); };
    collect(value);
    const pkgDir = path.posix.dirname(pj);
    return strs.filter((t) => t.startsWith('./')).map((t) => relToRoot(pkgDir === '.' ? '' : pkgDir, star === null ? t : t.replaceAll('*', star))).filter(Boolean);
  };
  while (queue.length) {
    const [rel, buf] = queue.shift();
    if (!JS_EXT.test(rel)) continue;
    for (const pj of pkgChain(rel)) add(pj);
    let refs;
    try { refs = extractModuleRefs(decodeTextBlob(buf) || '', rel); } catch { continue; }
    for (const r of refs) {
      if (r.erased || r.dynamic || !/^(?:(?:dynamic-)?import|require)$/u.test(r.kind)) continue;
      if (!r.static) {
        const hash = String(r.raw || '').match(/(['"`])(#[^'"`\s]+)\1/u)?.[2];
        if (hash) for (const t of hashTargets(rel, hash)) moduleCandidates(t).some(add);
        continue;
      }
      moduleCandidates(r.static).some(add);
    }
  }
  return out;
}

/** r6 GA3: 그대로 넘겨도 실행 결과와 샌드박스에 영향이 없는(또는 넘겨서 같게 만드는) Node 실행기 옵션. 나머지는 실행을 확정하지 못한다. */
const RUNTIME_PATH_OPT = /^(?:--env-file(?:-if-exists)?|--import|--require|-r|--(?:experimental-)?loader)$/u;
const RUNTIME_VALUE_OPT = /^(?:--conditions|-C|--input-type|--title|--max-old-space-size|--stack-size|--unhandled-rejections|--disable-warning|--dns-result-order)$/u;
const RUNTIME_BOOL_OPT = /^(?:--no-warnings|--no-deprecation|--enable-source-maps|--trace-(?:warnings|uncaught|deprecation)|--throw-deprecation|--pending-deprecation|--preserve-symlinks(?:-main)?|--expose-gc|--frozen-intrinsics|--experimental-(?:vm-modules|strip-types|transform-types|require-module|detect-module|json-modules|wasm-modules|import-meta-resolve|default-type=module)|--no-experimental-[\w-]+)$/u;
/**
 * r6 GA3: 소비자가 생성기 앞에 붙인 실행기 옵션을 검수 실행에도 그대로 붙인다.
 * `--env-file` · `--import` · `-r` 같은 파일 옵션은 후보 트리 안의 그 파일을 임시 트리에 함께 놓아야 같은 결과가 나오고,
 * 후보 트리에 없는 파일 · 패키지 이름(외부 의존) · 알 수 없는 옵션 · Node가 아닌 실행기의 옵션은 실행을 확정하지 못해 null.
 * 돌려줌 { node: 넘길 옵션 토큰, files: 함께 놓을 상대 경로 } 또는 null.
 */
function resolveRunnerOptions(run, hasFile) {
  if (!Array.isArray(run.node)) return null;
  if (/bun|deno|tsx|ts-node/iu.test(run.runner || '') && run.node.length) return null;
  const node = [];
  const files = [];
  for (let i = 0; i < run.node.length; i += 1) {
    const tok = String(run.node[i]);
    const eq = tok.startsWith('--') ? tok.indexOf('=') : -1;
    const name = (eq < 0 ? tok : tok.slice(0, eq)).replace(/^(--[^=]*)/u, (m) => m.replace(/_/gu, '-'));
    let value = eq < 0 ? undefined : tok.slice(eq + 1);
    if (RUNTIME_BOOL_OPT.test(tok.replace(/_/gu, '-')) || RUNTIME_BOOL_OPT.test(name)) { node.push(tok); continue; }
    const isPath = RUNTIME_PATH_OPT.test(name);
    if (!isPath && !RUNTIME_VALUE_OPT.test(name)) return null;
    const taken = [tok];
    if (value === undefined) { if (i + 1 >= run.node.length) return null; value = String(run.node[i += 1]); taken.push(value); }
    if (isPath) {
      const envFile = /^--env-file/u.test(name);
      if (!envFile && !/^\.{1,2}\//u.test(value)) return null; // 패키지 이름은 후보 트리 밖 의존이다
      const rel = relToRoot(run.cwd || '', value);
      if (!rel) return null;
      const hit = (envFile ? [rel] : moduleCandidates(rel)).find(hasFile);
      if (hit) files.push(hit);
      else if (name !== '--env-file-if-exists') return null;
    }
    node.push(...taken);
  }
  return { node, files };
}

/**
 * GA1·GA2·GA11 · r6 GA2: 한 배포 단위 안에서 호출 순서대로 이어지는 생성기 실행들을 같은 임시 작업 트리 위에서 차례로 누적 실행하고,
 * 마지막 실행이 끝난 폴더의 최종 상태 전체를 걷는다(Map: 상대 경로 → 글). 뒤 생성기가 앞 생성기의 출력을 덮어쓰거나 지우면 그대로 반영된다.
 * 게시 후보 파일 · 생성기와 실행기 옵션이 가져오는 로컬 모듈만 놓고, Node 권한 모델로 그 폴더 밖 읽기·쓰기와 자식 프로세스·네트워크를 막는다.
 * 어느 실행이든 인자 · 실행기 옵션을 확정하지 못했거나 실패하면 null.
 */
function runRedirectSequence(seq, files, extraFor) {
  const steps = [];
  const placed = new Map(files);
  for (const run of seq) {
    if (!Array.isArray(run.args)) return null;
    const extra = extraFor(run);
    if (!extra) return null;
    for (const [rel, buf] of extra.files) placed.set(rel, buf);
    steps.push({ run, node: extra.node });
  }
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-purge-redirect-')));
  try {
    for (const [rel, buf] of placed) {
      const abs = path.join(dir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, buf);
    }
    const env = Object.fromEntries(['SystemRoot', 'SYSTEMROOT', 'LANG'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
    const all = path.join(dir, '*');
    for (const { run, node } of steps) {
      fs.mkdirSync(path.join(dir, run.cwd), { recursive: true });
      const r = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${all}`, `--allow-fs-write=${all}`, ...node, path.join(dir, run.gen), ...run.args], { cwd: path.join(dir, run.cwd), env, stdio: 'ignore', timeout: 3000, killSignal: 'SIGKILL', windowsHide: true });
      if (r.status !== 0) return null;
    }
    const out = new Map();
    for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const abs = path.join(e.parentPath, e.name);
      out.set(path.relative(dir, abs).replace(/\\/gu, '/'), fs.readFileSync(abs, 'utf8'));
    }
    return out;
  } catch { return null; } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
}

/**
 * GA5 · r6 GA4 · GA5: 배포 설정 · 배포 명령이 밝힌 게시 폴더와, 그 플랫폼이 실제로 읽는 규칙 파일 위치.
 * 돌려줌 [{ root, configs }] — configs는 그 게시에 적용되는 규칙 파일의 저장소 상대 경로(위에서부터 판정 순서).
 *  - netlify.toml publish · netlify deploy --dir: 게시 폴더의 `_redirects` + 그 배포가 읽는 netlify.toml
 *  - vercel outputDirectory: 프로젝트 폴더의 vercel.json(Vercel은 `_redirects`를 읽지 않는다)
 *  - pages deploy(Cloudflare): 게시 폴더의 `_redirects`만
 * REDIRECT_ROOT 밖 게시 폴더도 리다이렉트 프로젝트를 언급하는 배포 명령이 밝히면 그대로 채택한다(대체 루트로 바꾸지 않는다).
 */
function declaredPublishRoots(staticTree, consumers) {
  const out = new Map();
  const add = (baseDir, p, configsOf, related = true) => {
    const raw = String(p || '').replace(/\\/gu, '/').replace(/^\.\//u, '').replace(/\/+$/u, '');
    if (!raw || /^[A-Za-z]:|^\//u.test(raw)) return;
    const n = posixNormalize(baseDir ? `${baseDir}/${raw}` : raw);
    if (n === '..' || n.startsWith('../')) return;
    if (!within(n, REDIRECT_ROOT) && !related) return;
    const at = (name) => (n ? `${n}/${name}` : name);
    const prev = out.get(n) || [];
    out.set(n, [...new Set([...prev, ...configsOf(at)])]);
  };
  const toml = staticTree.get(`${REDIRECT_ROOT}/netlify.toml`);
  if (toml !== undefined) for (const m of toml.matchAll(/^\s*publish\s*=\s*["']([^"']+)["']/gmu)) add(REDIRECT_ROOT, m[1], (at) => [at('_redirects'), `${REDIRECT_ROOT}/netlify.toml`]);
  const vercel = staticTree.get(`${REDIRECT_ROOT}/vercel.json`);
  if (vercel !== undefined) { try { const d = JSON.parse(vercel.replace(/^﻿/u, '')).outputDirectory; if (typeof d === 'string') add(REDIRECT_ROOT, d, () => [`${REDIRECT_ROOT}/vercel.json`]); } catch { /* 못 읽는 설정은 게시 폴더 근거가 아니다 */ } }
  const DEPLOY = /(?:\b(pages)\s+deploy|\bnetlify\s+deploy\b[^\n;&|]*?--dir(?:=|\s+)|--publish-dir(?:=|\s+))\s*["']?([^\s"'`;&|]+)/gu;
  const dirName = REDIRECT_ROOT.split('/').pop();
  for (const { file, text } of consumers) {
    const local = within(file, REDIRECT_ROOT);
    const baseDir = local ? path.posix.dirname(file) : '';
    const related = local || text.includes(dirName);
    const netlifyToml = baseDir ? `${baseDir}/netlify.toml` : 'netlify.toml';
    for (const m of text.matchAll(DEPLOY)) if (!m[2].startsWith('-')) add(baseDir, m[2], (at) => (m[1] ? [at('_redirects')] : [at('_redirects'), netlifyToml]), related);
  }
  return [...out].map(([root, configs]) => ({ root, configs }));
}

const HTML_ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
function htmlAttrs(s) {
  const m = new Map();
  for (const a of String(s).matchAll(HTML_ATTR)) { const k = a[1].toLowerCase(); if (!m.has(k)) m.set(k, a[2] ?? a[3] ?? a[4] ?? ''); }
  return m;
}
const ABS_DEST = /^(?:\/|https?:\/\/)/iu;
const JS_SCRIPT_TYPE = /^(?:text\/javascript|application\/javascript|text\/ecmascript|application\/ecmascript|module)$/iu;
/** r6 GA7: 브라우저가 원시 글 · 비활성 내용으로 다루는 요소. 그 안의 <script> · <meta>는 실행되지 않는다. */
const HTML_ACTIVE_SPLIT = /<!--[\s\S]*?(?:-->|$)|<(script|style|textarea|title|xmp|noscript|template|iframe|noembed|noframes)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)(?:(<\/\1\s*>)|$)|<plaintext\b[\s\S]*$/giu;
/**
 * HTML을 앞에서부터 한 번 훑어 주석 · 비활성 요소 · 스크립트 구간을 나눈다. 닫히지 않은 주석 · 원시 글 요소와 <plaintext>는 문서 끝까지 먹는다.
 * 돌려줌 { outside: 그 구간을 모두 뺀 글, scripts: [{ attrs, body }] — 닫는 태그까지 있는 최상위 <script>만 }.
 */
function htmlActiveParts(html) {
  const text = String(html);
  let outside = '';
  let last = 0;
  const scripts = [];
  for (const m of text.matchAll(HTML_ACTIVE_SPLIT)) {
    outside += `${text.slice(last, m.index)} `;
    last = m.index + m[0].length;
    if (m[1]?.toLowerCase() === 'script' && m[4]) scripts.push({ attrs: m[2], body: m[3] });
  }
  return { outside: outside + text.slice(last), scripts };
}
/**
 * GA6: 정적 이동 페이지의 판정. 주석을 먼저 지우고
 *  - 스크립트 · 스타일 · noscript · template 밖의 실제 <meta>에서 이름이 정확히 http-equiv인 속성만 본다(data-http-equiv 등은 아님)
 *  - 외부 src가 없는 실행 가능한 인라인 <script>의 최상위 문에서 location.replace/assign(…) · location(.href) = … 로 정적 글 목적지로 가는지 본다
 * 이동이 있으면 그 목적지가 모두 유효할 때 true, 이동이 없거나 어느 하나라도 무효면 false.
 */
function htmlRedirectVerdict(html, destOk) {
  const verdicts = [];
  const { outside, scripts } = htmlActiveParts(html);
  for (const m of outside.matchAll(/<meta\b((?:"[^"]*"|'[^']*'|[^'">])*)>/giu)) {
    const a = htmlAttrs(m[1]);
    if (!a.has('http-equiv') || a.get('http-equiv').trim().toLowerCase() !== 'refresh') continue;
    const to = (a.get('content') || '').match(/^\s*\d+(?:\.\d*)?\s*[;,]\s*(?:url\s*=\s*)?(['"]?)(.*?)\1\s*$/iu)?.[2];
    verdicts.push(!!to && ABS_DEST.test(to) && destOk(to));
    break; // 브라우저는 첫 refresh만 따른다
  }
  const isLoc = (n) => (n?.type === 'Identifier' && n.name === 'location')
    || (n?.type === 'MemberExpression' && !n.computed && n.property.name === 'location' && n.object.type === 'Identifier' && ['window', 'self', 'document', 'globalThis'].includes(n.object.name));
  const strOf = (n) => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value : n?.type === 'TemplateLiteral' && !n.expressions.length ? n.quasis[0].value.cooked : undefined);
  for (const sc of scripts) {
    const a = htmlAttrs(sc.attrs);
    if (a.has('src') || (a.has('type') && a.get('type').trim() && !JS_SCRIPT_TYPE.test(a.get('type').trim()))) continue;
    const ast = parseJs(sc.body);
    let to;
    for (const s of ast?.body || []) {
      const e = s.type === 'ExpressionStatement' ? s.expression : null;
      if (e?.type === 'CallExpression' && e.callee.type === 'MemberExpression' && !e.callee.computed && ['replace', 'assign'].includes(e.callee.property.name) && isLoc(e.callee.object)) to = strOf(e.arguments[0]) ?? null;
      else if (e?.type === 'AssignmentExpression' && e.operator === '=' && (isLoc(e.left) || (e.left.type === 'MemberExpression' && !e.left.computed && e.left.property.name === 'href' && isLoc(e.left.object)))) to = strOf(e.right) ?? null;
      if (to !== undefined) break;
    }
    if (to === undefined) continue;
    verdicts.push(!!to && ABS_DEST.test(to) && destOk(to));
    break; // 첫 이동 스크립트에서 페이지를 떠난다
  }
  return verdicts.length > 0 && verdicts.every(Boolean);
}

const PLATFORM_CONFIGS = ['netlify.toml', 'vercel.json', '_routes.json', 'staticwebapp.config.json'];
/** 배포가 게시 폴더를 밝히지 않은 기준 폴더: 그 폴더의 `_redirects`와 그 폴더 · REDIRECT_ROOT의 플랫폼 설정(앞 판과 같은 대체 규칙). */
const fallbackPublishRoot = (root) => ({ root, configs: [...new Set([root ? `${root}/_redirects` : '_redirects', ...PLATFORM_CONFIGS.flatMap((name) => [root ? `${root}/${name}` : name, `${REDIRECT_ROOT}/${name}`])])] });
/**
 * GA1·GA4·GA5·GA6: 최종 게시 트리(생성기 실행 뒤 상태)에서 공개 주소 요청을 실제 플랫폼처럼 따라가 본다.
 *  - 게시 루트마다 그 플랫폼이 실제로 읽는 규칙 파일(roots[].configs)만 위에서부터 보고, 그 요청 경로 자체에 걸리는 첫 규칙만 판정한다(r6 GA5)
 *  - 걸리는 규칙이 없을 때만 그 경로의 정적 이동 페이지(index.html · .html)가 동작한다
 *  - 필수 공개 주소 `/${slug}`는 반드시 유효한 이동이어야 하고, `/experiences/${slug}`는 걸리면 유효한 이동이어야 한다
 */
function treeRedirectVerdict(tree, roots, slug, destOk) {
  if (!tree) return false;
  return roots.some(({ root, configs }) => {
    const at = (rel) => tree.get(root ? `${root}/${rel}` : rel);
    const list = [];
    let generic;
    for (const rel of configs) {
      const text = tree.get(rel);
      if (text === undefined) continue;
      const name = rel.split('/').pop();
      const rules = redirectRuleList(name, text);
      if (rules === null) return false; // 못 읽는 라우팅 설정은 통과 근거가 아니다
      if (rules) list.push(...rules); else generic = generic || ruleFileVerdict(name, text, slug, destOk) === true;
    }
    const page = (p) => {
      const text = at(`${p.slice(1)}/index.html`) ?? at(`${p.slice(1)}.html`);
      return text === undefined ? undefined : htmlRedirectVerdict(text, destOk);
    };
    const verdict = (p) => firstRuleForPath(list, p, destOk) ?? page(p);
    const exp = verdict(`/experiences/${slug}`);
    if (exp === false) return false;
    return (verdict(`/${slug}`) ?? (generic || undefined)) === true;
  });
}

const VALID_REDIRECT_STATUS = new Set([301, 302, 307, 308]);
/** GA5: vercel.json은 redirects[].source와 이동 상태인 routes[].src 값만 출발지다(builds[].src 같은 빌드 입력은 남긴다). */
function vercelSourceRanges(text, slugs) {
  let top;
  try { top = acorn.parseExpressionAt(text, 0, { ecmaVersion: 'latest' }); } catch { return []; }
  const get = (o, k) => (o?.type === 'ObjectExpression' ? o.properties.find((p) => p.key?.value === k)?.value : undefined);
  const src = new RegExp(`^\\^?/?(?:experiences/)?(?:${slugs.map(escapeRegExp).join('|')})(?:[/(?]\\S*)?\\$?$`, 'u');
  return [...(get(top, 'redirects')?.elements || []).map((r) => get(r, 'source')),
    ...(get(top, 'routes')?.elements || []).filter((r) => VALID_REDIRECT_STATUS.has(get(r, 'status')?.value)).map((r) => get(r, 'src'))]
    .filter((v) => slugs.length && typeof v?.value === 'string' && src.test(v.value)).map((v) => [v.start + 1, v.end - 1]);
}
/** 카본 A2: 규칙 파일의 출발지만 가린다. */
function maskRedirectSources(rel, text, slugs) {
  const base = rel.split('/').pop();
  if (/^vercel\.json$/iu.test(base)) return blankRanges(text, vercelSourceRanges(text, slugs));
  const blank = (m, pre, src) => `${pre}${' '.repeat(src.length)}`;
  if (/^_redirects$/iu.test(base)) return text.replace(/^(\s*)((?:\/|https?:)\S*)/gmu, blank);
  let out = text;
  const Q = "['\"`]";
  const VAL = "[^'\"`\\s]";
  const [DST, SRC] = ['destination|dest|to', 'source|from|src|path'].map((k) => String.raw`(?<![\p{L}\p{N}_$])(?:${k})${Q}?\s*:\s*${Q}`);
  for (const slug of slugs) {
    const src = String.raw`(\/?(?:experiences\/)?${escapeRegExp(slug)}(?:\/${VAL}*)?)`;
    const pats = /\.toml$/iu.test(base) ? [String.raw`(^\s*from\s*=\s*["'])${src}(?=["'])`]
      : [
          String.raw`((?:^|[{,\s\[])${Q}?)${src}(?=${Q}?\s*:\s*${Q}${VAL}+${Q})`,
          String.raw`(\[\s*${Q})${src}(?=${Q}\s*,\s*${Q}${VAL}+${Q})`,
          String.raw`(${SRC})${src}(?=${Q}[^{}]*?${DST})`,
          String.raw`(${DST}${VAL}+${Q}[^{}]*?${SRC})${src}(?=${Q})`,
        ];
    for (const p of pats) out = out.replace(new RegExp(p, 'gmu'), blank);
  }
  return out;
}

/**
 * GA4: 위에서부터 reqPath 요청 경로 자체에 실제로 패턴이 맞는 첫 규칙의 판정. 걸리는 규칙이 없으면 undefined.
 * `*`·`(.*)`·`:이름` 조각도 매칭하고, 목적지의 `:이름`은 걸린 값으로 바꿔 본다. 끝 `/`는 플랫폼처럼 있어도 없어도 같고,
 * 끝 `/*`는 그 폴더 자신(`/slug`)도 받는다. `/slug/index.html` 규칙은 `/slug` 요청에 걸리지 않는다.
 */
function firstRuleForPath(list, reqPath, destOk) {
  for (const { from, to, ok, vercel } of list) {
    const names = [];
    let src = from.length > 1 ? from.replace(/\/+$/u, '') : from;
    // r6 GA6: 끝 `/*`(Netlify · _redirects)와 Vercel의 `/:이름*`(path-to-regexp 0개 이상, 앞 슬래시까지 선택)만 폴더 자신(`/slug`)도 받는다.
    // Vercel `/(.*)`는 슬래시가 필수라 `/slug/`와 그 아래만 받으니 일반 조각으로 둔다
    const tailM = src.match(vercel ? /\/(?:\*|:([A-Za-z_]\w*)\*)$/u : /\/\*$/u);
    if (tailM) src = src.slice(0, -tailM[0].length);
    const pat = src.split(/(\(\.\*\)|\*|:[A-Za-z_]\w*[*+]?)/u).map((x, i) => {
      if (i % 2 === 0) return escapeRegExp(x);
      names.push(x[0] === ':' ? x.replace(/\W/gu, '') : 'splat');
      return x[0] !== ':' ? '(.*)' : /\w$/u.test(x) ? '([^/]+)' : '(.+)';
    }).join('');
    if (tailM) names.push(tailM[1] || 'splat');
    const m = new RegExp(`^${pat}${tailM ? '(?:/(.*))?' : ''}/?$`, 'u').exec(reqPath);
    if (!m) continue;
    return ok && destOk(to.replace(/:([A-Za-z_]\w*)\*?/gu, (x, n) => (names.includes(n) ? m[names.indexOf(n) + 1] ?? '' : x)));
  }
  return undefined;
}
/**
 * GA3·GA4: 두 공개 주소를 따로 판정한다. 필수 공개 주소 `/${slug}`는 걸리는 첫 규칙이 유효한 이동이어야 true,
 * `/experiences/${slug}`는 걸리면 유효한 이동이어야 한다(하나라도 4xx · 200 재작성 · 무효 목적지면 false). `/${slug}`가 미매칭이면 undefined.
 */
function firstRuleVerdict(list, slug, destOk) {
  const [main, exp] = [`/${slug}`, `/experiences/${slug}`].map((p) => firstRuleForPath(list, p, destOk));
  if (main === false || exp === false) return false;
  return main === true ? true : undefined;
}
/** 규칙 파일을 위에서부터의 { from, to, ok } 목록으로 읽는다. 순서 규칙이 없는 형식이면 undefined, 못 읽으면 null. */
function redirectRuleList(rel, text) {
  const base = rel.split('/').pop();
  if (/^_redirects$/iu.test(base)) {
    return text.split(/\r?\n/u).map((line) => line.replace(/(?:^|\s)#.*$/u, '').trim().split(/\s+/u))
      .filter(([from, to, ...rest]) => from.startsWith('/') && to && ![to, ...rest].some((x) => /^[\w-]+=/u.test(x)))
      .map(([from, to, st]) => ({ from, to, ok: st === undefined || /^30[1278]!?$/u.test(st) }));
  }
  if (/\.toml$/iu.test(base)) {
    const val = (b, k) => b.match(new RegExp(String.raw`^\s*${k}\s*=\s*["']?([^"'\s#]+)`, 'mu'))?.[1] || '';
    return text.split(/^\s*\[\[redirects\]\]\s*$/mu).slice(1).filter((b) => val(b, 'from') && !/^\s*(?:conditions|query)\s*=/mu.test(b))
      .map((b) => ({ from: val(b, 'from'), to: val(b, 'to'), ok: VALID_REDIRECT_STATUS.has(Number(val(b, 'status') || 301)) }));
  }
  if (/^vercel\.json$/iu.test(base)) {
    let j;
    try { j = JSON.parse(text.replace(/^\uFEFF/u, '')); } catch { return null; }
    return (Array.isArray(j?.redirects) ? j.redirects : []).filter((x) => typeof x?.source === 'string' && !x.has && !x.missing)
      .map((x) => ({ from: x.source, to: typeof x.destination === 'string' ? x.destination.trim() : '', ok: x.statusCode === undefined || VALID_REDIRECT_STATUS.has(x.statusCode), vercel: true }));
  }
  return undefined;
}

/**
 * GC6: 규칙 파일의 「출발 경로」 자리에서만 슬러그를 찾는다.
 *  - JS/JSON 객체 키: `'slug': …`, `"/slug/": …`, `'/experiences/slug': …`
 *  - JSON·JS의 source/from 값: `"source": "/slug/(.*)"`, `from: '/slug'`
 *  - `_redirects`: 줄 첫 칸이 `/slug…`
 *  - `netlify.toml`: `from = "/slug…"`
 */
export function redirectRuleMatches(rel, text, slug, destOk = () => true) {
  return ruleFileVerdict(rel, text, slug, destOk) === true;
}
function ruleFileVerdict(rel, text, slug, destOk) {
  // GD19: 슬러그 「루트 진입점」(/slug, /slug/, /slug/*, /slug/index.html, /experiences/slug…)과 유효한 목적지가 함께 있는 규칙만 인정
  const s = escapeRegExp(slug);
  // GA52: `/slug/:id`처럼 하위 조각이 필수인 매개변수 규칙은 `/slug` 자체 요청을 받지 못하니 루트로 인정하지 않는다
  // r6 GA6: Vercel식 `/slug/(.*)`는 슬래시가 필수라 `/slug` 자체를 받지 못하니 루트 진입점이 아니다
  const root = String.raw`\/?(?:experiences\/)?${s}(?:\/(?:\*|index\.html)?)?`;
  const Q = String.raw`(['"${'`'}]?)`; // 선택 따옴표
  const QQ = String.raw`(['"${'`'}])`; // 필수 따옴표
  const DEST = String.raw`[^'"${'`'}\s]+`;
  const SRC = '(?:source|from|src|path)';
  const DST = '(?:destination|dest|to)';
  const base = rel.split('/').pop();
  const list = redirectRuleList(rel, text);
  if (list === null) return false;
  if (list) return firstRuleVerdict(list, slug, destOk);
  const body = /\.json$/iu.test(base) ? text : stripJsComments(text);
  const hit = (re, g) => [...body.matchAll(re)].some((m) => destOk(m[g]));
  const key = new RegExp(String.raw`(?:^|[{,\s\[])${Q}${root}\1\s*:\s*${QQ}(${DEST})\2`, 'gmu');
  const pair = new RegExp(String.raw`${Q}${SRC}\1\s*:\s*${QQ}${root}\2[^{}]*?${Q}${DST}\3\s*:\s*${QQ}(${DEST})\4`, 'gmu');
  const pairRev = new RegExp(String.raw`${Q}${DST}\1\s*:\s*${QQ}(${DEST})\2[^{}]*?${Q}${SRC}\4\s*:\s*${QQ}${root}\5`, 'gmu');
  const tuple = new RegExp(String.raw`\[\s*${QQ}${root}\1\s*,\s*${QQ}(${DEST})\2`, 'gmu');
  return hit(key, 3) || hit(pair, 5) || hit(pairRev, 3) || hit(tuple, 3) || undefined;
}

function isSealedMigration(rel, candEntry, headTree, sealedOk) {
  const m = rel.match(SQL_NAME);
  if (!m || Number(m[1]) > 18) return false;
  const headEntry = headTree.get(rel);
  if (!headEntry || headEntry.sha !== candEntry.sha) return false;
  return sealedOk(rel, candEntry.sha);
}

function scanRepoTree({ repoRoot, which, tree, headTree, targets, targetInfo, isMainRepo, violations, sealedOk, stats }) {
  const scanList = [];
  for (const [rel, e] of tree) {
    if (e.type !== 'blob') continue;
    if (isMainRepo && targets.some((t) => within(rel, t))) continue; // ① 삭제 대상 자신
    if (/^docs\/.*\.md$/iu.test(rel)) continue; // ② 비실행 기록 문서
    if (within(rel, REDIRECT_ROOT) && /\.md$/iu.test(rel)) continue;
    if (!isMainRepo && isSealedMigration(rel, e, headTree, sealedOk)) { stats.sealedSkipped += 1; continue; } // ③ 봉인된 과거 마이그레이션
    if (BINARY_EXT.test(rel)) continue;
    scanList.push([rel, e]);
  }
  const blobs = readBlobs(repoRoot, scanList.map(([, e]) => e.sha));
  const tokenRes = targets.map((t) => ({ target: t, re: boundaryRegex(targetTokens(t, targetInfo.get(t).isDir)) }));
  const combined = boundaryRegex(targets.flatMap((t) => targetTokens(t, targetInfo.get(t).isDir)));

  for (const [rel, e] of scanList) {
    const buf = blobs.get(e.sha);
    if (!buf) { violations.push({ rule: 'unreadable_blob', repo: which, file: rel, sha: e.sha }); continue; }
    const text = decodeTextBlob(buf);
    if (text === null) continue;
    stats.scannedFiles += 1;

    const localSpecs = new Set();
    const localRanges = []; // GA10: createRequire 별칭 호출도 지정자의 원문 구간으로 가린다
    const localRefs = [];
    let refs = [];
    if (JS_EXT.test(rel)) {
      try { refs = extractModuleRefs(text, rel); } catch (err) { violations.push({ rule: 'parse_failed', repo: which, file: rel, error: err.message }); }
      for (const ref of refs) {
        if (!isMainRepo && ref.spec && ref.static && !/synk-appsscript/iu.test(ref.spec) && moduleCandidates(ref.static).some((c) => tree.has(c))) { localSpecs.add(ref.spec); localRefs.push(ref); continue; }
        if (isMainRepo && (ref.concat || (ref.dynamic && ['require', 'dynamic-import', 'dynamic-unknown'].includes(ref.kind)))) {
          // GC4·GD16: 정적으로 확정되지 않는 require(expr)·import(expr)는 접두어 유무와 무관하게 Fail-Closed
          violations.push({ rule: 'dynamic_import_or_concat', repo: which, file: rel, line: ref.line, kind: ref.kind, raw: ref.raw });
          continue;
        }
        for (const t of targets) {
          const parent = t.includes('/') ? t.slice(0, t.lastIndexOf('/')) : '';
          const toward = (p) => (parent && p === parent) || within(t, p) || within(p, t) || (p && t.startsWith(p));
          if (ref.static && hitsTarget(ref.static, t)) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved: ref.static, raw: ref.raw });
          else if (ref.tails.some((p) => hitsTarget(p, t))) violations.push({ rule: 'static_reference', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, resolved: ref.tails.find((p) => hitsTarget(p, t)), raw: ref.raw });
          else if (ref.dynamic && ref.prefixes.some(toward)) {
            violations.push({ rule: 'dynamic_path_toward_target', repo: which, file: rel, line: ref.line, kind: ref.kind, target: t, prefix: ref.prefixes.find(toward), raw: ref.raw });
          }
        }
      }
    }

    // GA5: 상수 초기값은 그 상수의 모든 사용처가 형제 로컬 참조일 때만 가린다
    const used = new Map();
    for (const { name, use } of localRefs.flatMap((r) => r.constUses || [])) used.set(name, (used.get(name) || new Set()).add(use));
    // GA7: 초기값을 거쳐 간 모든 전이 별칭(`const b = id`, `const c = b` …)의 사용처 합집합이 로컬 참조뿐일 때만 가린다
    const allLocal = (n, seen = new Set()) => {
      if (seen.has(n)) return true;
      seen.add(n);
      if ((used.get(n)?.size ?? 0) !== refs.useCounts.get(n)) return false;
      return [...(refs.useCounts.dependents?.get(n) || [])].every((d) => allLocal(d, seen));
    };
    for (const { range, owners } of localRefs.flatMap((r) => r.literals || [])) if (range && owners.every((n) => allLocal(n))) localRanges.push(range);

    // B. 경계 정규식 전수 스캔
    // GA51: URI 퍼센트 인코딩(`cover%20art.png`)은 유효한 %XX UTF-8 묶음만 풀어 한 번 더 본다
    const views = [maskLocalSpecs(isMainRepo && within(rel, REDIRECT_ROOT) && isRedirectRuleFile(rel) ? maskRedirectSources(rel, text, targetInfo.redirectSlugs || []) : blankRanges(text, localRanges), localSpecs)];
    if (/%[0-9A-Fa-f]{2}/u.test(views[0])) {
      const decodedText = views[0].replace(/(?:%[0-9A-Fa-f]{2})+/g, (m) => { try { return decodeURIComponent(m); } catch { return m; } });
      if (decodedText !== views[0]) views.push(decodedText);
    }
    for (const view of views) {
      combined.lastIndex = 0;
      if (!combined.test(view)) continue;
      for (const { target, re } of tokenRes) {
        re.lastIndex = 0;
        const m = re.exec(view);
        if (m) {
          const line = view.slice(0, m.index).split('\n').length;
          violations.push({ rule: 'boundary_token', repo: which, file: rel, line, target, token: m[0] });
        }
      }
    }
  }
}

function dedupe(violations) {
  const seen = new Set();
  return violations.filter((v) => {
    const k = JSON.stringify([v.rule, v.repo, v.file, v.line, v.target]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * @param {object} o
 * @param {string} o.repoRoot  SYNK-appsscript 작업본
 * @param {string} o.synkTalk  SYNK-talk 작업본
 * @param {string[]} o.targets 삭제 대상(저장소 기준 상대 경로)
 * @param {string} [o.expectedTree] --기대트리
 * @param {string[]} [o.publicSlugs] 공개 이력 슬러그(리다이렉트 필수)
 * @param {string[]} [o.privateSlugs] 공개 이력 없음이 확인된 experiences 슬러그
 * @param {boolean} [o.allowUntracked]
 * @param {Function} [o.remoteCheckFn] ({repo,url,cwd}) => sha (시험 주입용, 기본은 실원격 격리 ls-remote)
 * @param {string} [o.fingerprintChecksum] 시험 주입용 지문 체크섬(기본 FINGERPRINT_CHECKSUM)
 */
export function verifyPurgePreflight(o = {}) {
  const violations = [];
  const stats = { scannedFiles: 0, sealedSkipped: 0 };
  const result = { ok: false, code: EXIT_BLOCK, violations, stats, targets: [] };
  const remoteCheckFn = typeof o.remoteCheckFn === 'function' ? o.remoteCheckFn : defaultRemoteCheck;
  const fingerprintChecksum = o.fingerprintChecksum || FINGERPRINT_CHECKSUM;

  // 인자
  if (!o.synkTalk) violations.push({ rule: 'missing_synk_talk' });
  const rawTargets = Array.isArray(o.targets) ? o.targets : [];
  if (!rawTargets.length) violations.push({ rule: 'missing_targets' });
  const targets = [];
  for (const t of rawTargets) {
    const n = normalizeTarget(t);
    if (!n) violations.push({ rule: 'invalid_target', target: t });
    else if (!targets.includes(n)) targets.push(n);
  }
  result.targets = targets;
  const repoRoot = path.resolve(o.repoRoot || process.cwd());
  const talkRoot = o.synkTalk ? path.resolve(o.synkTalk) : null;
  if (talkRoot && !fs.existsSync(talkRoot)) violations.push({ rule: 'synk_talk_missing', path: talkRoot });
  const hasExpected = o.expectedTree !== undefined && o.expectedTree !== null;
  if (hasExpected && !/^[0-9a-f]{40}$/i.test(String(o.expectedTree))) violations.push({ rule: 'invalid_expected_tree', expectedTree: o.expectedTree });
  if (violations.length) return finalize(result);

  const strictUntracked = !o.allowUntracked;
  const main = repoIdentity(repoRoot, 'appsscript', CANONICAL.appsscript, remoteCheckFn, violations, strictUntracked);
  const talk = repoIdentity(talkRoot, 'talk', CANONICAL.talk, remoteCheckFn, violations, strictUntracked);
  result.repos = { appsscript: main, talk };
  result.candidateTreeSha = main.candidateTreeSha || null;
  result.talkCandidateTreeSha = talk.candidateTreeSha || null;

  if (hasExpected && main.candidateTreeSha !== String(o.expectedTree).toLowerCase()) violations.push({ rule: 'candidate_tree_mismatch', expected: o.expectedTree, actual: main.candidateTreeSha || null });
  if (!main.candidateTreeSha || !talk.candidateTreeSha) return finalize(result);

  // 형제 저장소 진본 지문 (인덱스 기준)
  const talkTree = lsTree(talkRoot, talk.candidateTreeSha);
  const talkHead = talk.head ? lsTree(talkRoot, talk.head) : new Map();
  const fp = talkTree.get(FINGERPRINT_SQL);
  if (!fp) violations.push({ rule: 'fingerprint_missing', file: FINGERPRINT_SQL });
  else {
    const buf = readBlobs(talkRoot, [fp.sha]).get(fp.sha);
    try {
      const info = validateMigrationChecksum(buf, FINGERPRINT_SQL);
      if (info.declared !== fingerprintChecksum) violations.push({ rule: 'fingerprint_checksum_unexpected', declared: info.declared, expected: fingerprintChecksum });
    } catch (e) { violations.push({ rule: 'fingerprint_checksum_invalid', error: e.message }); }
  }
  if (!MIGRATION_TOOL_CANDIDATES.some((p) => talkTree.has(p))) violations.push({ rule: 'migration_tool_missing', expected: MIGRATION_TOOL_CANDIDATES });

  // 대상: HEAD에 있었고 후보 트리에서는 빠졌어야 한다
  const mainTree = lsTree(repoRoot, main.candidateTreeSha);
  const mainHead = main.head ? lsTree(repoRoot, main.head) : new Map();
  const targetInfo = new Map();
  for (const t of targets) {
    let inHead = 0; let dirHit = false;
    for (const p of mainHead.keys()) {
      if (p === t) inHead += 1;
      else if (p.startsWith(`${t}/`)) { inHead += 1; dirHit = true; }
    }
    targetInfo.set(t, { isDir: dirHit, headFiles: inHead });
    if (!inHead) violations.push({ rule: 'target_not_tracked', target: t });
    const remaining = [...mainTree.keys()].filter((p) => within(p, t));
    if (remaining.length) violations.push({ rule: 'target_not_staged_for_removal', target: t, remaining: remaining.slice(0, 20), count: remaining.length });
  }

  // GC2: 후보 트리에서 실제로 빠진 파일이 모두 --목록 안에 있어야 한다(미지정 삭제를 끼워 넣는 우회 차단)
  const deletedInTree = [...mainHead.keys()].filter((p) => !mainTree.has(p));
  const undeclared = deletedInTree.filter((p) => !targets.some((t) => within(p, t)));
  if (undeclared.length) violations.push({ rule: 'undeclared_deletion_in_tree', files: undeclared.slice(0, 50), count: undeclared.length });

  // 공개 이력 experiences/<slug> → 리다이렉트 등록 필수
  const privateSet = new Set((o.privateSlugs || []).map(String));
  const publicSet = new Set((o.publicSlugs || []).map(String));
  const sources = [...mainTree].filter(([p, e]) => e.type === 'blob' && e.mode !== '120000' && within(p, REDIRECT_ROOT));
  const sourceBlobs = readBlobs(repoRoot, sources.map(([, e]) => e.sha));
  for (const [p, e] of sources) if (!sourceBlobs.has(e.sha) && isRedirectRuleFile(p)) violations.push({ rule: 'unreadable_blob', repo: 'appsscript', file: p, sha: e.sha });
  const files = sources.map(([p, e]) => [p, sourceBlobs.get(e.sha)]).filter(([, b]) => b);
  // GA1: 빌드 전 정적 게시 트리. 생성기가 실제로 불리면 이 트리 대신 실행 뒤 최종 트리만 본다
  const staticTree = new Map(files.map(([p, b]) => [p, decodeTextBlob(b) ?? '']));
  const consumerFiles = [...mainTree].filter(([p, e]) => e.type === 'blob' && isBuildConsumerFile(p) && !(within(p, REDIRECT_ROOT) && isRedirectRuleFile(p)));
  const consumerBlobs = readBlobs(repoRoot, consumerFiles.map(([, e]) => e.sha));
  const consumers = consumerFiles.map(([p, e]) => ({ file: p, text: consumerCode(p, decodeTextBlob(consumerBlobs.get(e.sha)) || '') }));
  const declaredRoots = declaredPublishRoots(staticTree, consumers);
  // r6 GA4: 배포가 밝힌 REDIRECT_ROOT 밖 게시 폴더(예: 저장소 루트의 public/)와 그 규칙 파일도 빌드 전 트리 · 실행 트리에 그대로 놓는다
  const outsideKeep = (p) => !within(p, REDIRECT_ROOT) && declaredRoots.some(({ root, configs }) => configs.includes(p) || (root && !within(root, REDIRECT_ROOT) && within(p, root)));
  const outside = [...mainTree].filter(([p, e]) => e.type === 'blob' && e.mode !== '120000' && outsideKeep(p));
  if (outside.length) {
    const ob = readBlobs(repoRoot, outside.map(([, e]) => e.sha));
    for (const [p, e] of outside) {
      const b = ob.get(e.sha);
      if (!b) { if (isRedirectRuleFile(p)) violations.push({ rule: 'unreadable_blob', repo: 'appsscript', file: p, sha: e.sha }); continue; }
      files.push([p, b]);
      staticTree.set(p, decodeTextBlob(b) ?? '');
    }
  }
  // GA5: 배포가 밝힌 게시 폴더가 있으면 그 폴더(와 그 플랫폼이 읽는 규칙 파일)만, 없으면 기준 폴더(REDIRECT_ROOT · 생성기 작업 폴더) 아래 public/이 있으면 public/, 없으면 기준 폴더 자체만 게시 루트다
  const publishRoots = (tree, bases) => (declaredRoots.length ? declaredRoots : [...new Set(bases)].map((b) => {
    const pub = b ? `${b}/public` : 'public';
    return fallbackPublishRoot([...(tree?.keys() || [])].some((k) => k.startsWith(`${pub}/`)) ? pub : b);
  }));
  // GA30: 플랫폼이 직접 읽는 라우팅 설정은 그대로, build.* 생성기는 다른 빌드·배포 진입점이 실제로 부를 때만 인정한다
  // r6 GA2: 같은 배포 단위(package.json 스크립트 하나 · 진입 파일 하나)에서 이어 실행되는 생성기들은 호출 순서대로 같은 작업 트리에 누적 실행한
  // 최종 트리 하나로 판정하고, 생성기를 부르는 모든 배포 단위의 최종 트리가 각각 이동을 만들어야 한다
  // r6 GA1: 인자 · 실행기 옵션을 확정하지 못한 생성기 실행이 하나라도 있으면 그 단위의 최종 트리를 만들 수 없어 빌드 전 규칙으로 통과하지 않는다
  const generators = files.filter(([p]) => within(p, REDIRECT_ROOT) && REDIRECT_BUILD.test(p.split('/').pop()));
  const deps = generators.length ? generatorLocalDeps(repoRoot, mainTree, generators).filter(([p]) => !files.some(([f]) => f === p)) : [];
  const units = new Map();
  for (const [p] of generators) for (const run of buildGeneratorConsumed(p, consumers)) units.set(run.unit, [...(units.get(run.unit) || []), run]);
  const blobAt = (rel) => { const e = mainTree.get(rel); return e && e.type === 'blob' && e.mode !== '120000' ? readBlobs(repoRoot, [e.sha]).get(e.sha) : undefined; };
  const extraFor = (run) => {
    const opts = resolveRunnerOptions(run, (rel) => !!blobAt(rel));
    if (!opts) return null;
    const optFiles = opts.files.map((rel) => [rel, blobAt(rel)]);
    return { node: opts.node, files: [...optFiles, ...generatorLocalDeps(repoRoot, mainTree, optFiles.filter(([rel]) => JS_EXT.test(rel)))] };
  };
  const seqs = new Map();
  for (const runs of units.values()) {
    const seq = runs.sort((a, b) => a.pos - b.pos);
    seqs.set(JSON.stringify(seq.map((r) => [r.gen, r.cwd, r.args, r.node, r.runner])), seq);
  }
  const finals = [...seqs.values()].map((seq) => {
    const tree = runRedirectSequence(seq, [...files, ...deps], extraFor);
    return { tree, roots: publishRoots(tree, [REDIRECT_ROOT, ...seq.map((r) => r.cwd)]) };
  });
  if (!finals.length) finals.push({ tree: staticTree, roots: publishRoots(staticTree, [REDIRECT_ROOT]) });
  // C2: 폴더 대신 하위 파일 경로로 넘겨도 슬러그를 뽑는다
  const slugTargets = new Map();
  for (const t of targets) {
    const m = t.match(/^experiences\/([^/]+)(?:\/|$)/u);
    if (m) { if (!slugTargets.has(m[1])) slugTargets.set(m[1], t); }
    else if (publicSet.has(t)) slugTargets.set(t, t);
  }
  for (const s of publicSet) if (!slugTargets.has(s)) slugTargets.set(s, s);
  targetInfo.redirectSlugs = [...slugTargets.keys()];
  let from = null;
  const destOk = (dest) => {
    let d = String(dest || '').trim();
    if (!d) return false;
    d = d.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/iu, '').split(/[?#]/u)[0].replace(/^\/+/u, '').replace(/\/+$/u, '');
    if (!d) return true;
    if (targets.some((t) => within(d, t) || within(`experiences/${d}`, t))) return false;
    const sub = `experiences/${d.replace(/^experiences\//u, '')}`;
    const ds = sub.split('/')[1];
    if (ds === from || !slugTargets.has(ds)) return ds !== from;
    return ![sub, `${sub}/index.html`, `${sub}.html`].some((p) => mainHead.has(p) && !mainTree.has(p)) && mainTree.has(`experiences/${ds}/index.html`);
  };
  for (const [slug, t] of slugTargets) {
    from = slug;
    const dir = `experiences/${slug}`;
    const isExperience = t.startsWith(`${dir}`) && t !== slug;
    if (isExperience) {
      // 체험의 공개 진입점이 후보 트리에서 사라질 때만 리다이렉트가 필요하다(폴더 전체 삭제, 또는 index.html 삭제)
      const remainsAny = [...mainTree.keys()].some((p) => within(p, dir));
      const entryGone = mainHead.has(`${dir}/index.html`) && !mainTree.has(`${dir}/index.html`);
      if (remainsAny && !entryGone) continue;
    }
    const needs = isExperience ? (!privateSet.has(slug) || publicSet.has(slug)) : true;
    if (!needs) continue;
    if (!finals.every(({ tree, roots }) => treeRedirectVerdict(tree, roots, slug, destOk))) {
      violations.push({ rule: 'legacy_redirect_missing', target: t, slug, where: REDIRECT_ROOT });
    }
  }
  // 봉인 마이그레이션 판정기 (talk)
  const sealedCache = new Map();
  const sealedOk = (rel, sha) => {
    if (sealedCache.has(sha)) return sealedCache.get(sha);
    let ok = false;
    try { validateMigrationChecksum(readBlobs(talkRoot, [sha]).get(sha), rel); ok = true; } catch { ok = false; }
    sealedCache.set(sha, ok);
    return ok;
  };

  if (targets.every((t) => targetInfo.get(t).headFiles)) {
    scanRepoTree({ repoRoot, which: 'appsscript', tree: mainTree, headTree: mainHead, targets, targetInfo, isMainRepo: true, violations, sealedOk, stats });
    scanRepoTree({ repoRoot: talkRoot, which: 'talk', tree: talkTree, headTree: talkHead, targets, targetInfo, isMainRepo: false, violations, sealedOk, stats });
    // GD14: 인덱스에서만 참조를 지운 경우를 막으려 원격 master와 대조된 SYNK-talk HEAD 트리도 함께 본다
    if (talk.head && talk.candidateTreeSha !== String(git(talkRoot, ['rev-parse', `${talk.head}^{tree}`], { allowFail: true }).stdout || '').trim()) {
      scanRepoTree({ repoRoot: talkRoot, which: 'talk-head', tree: talkHead, headTree: talkHead, targets, targetInfo, isMainRepo: false, violations, sealedOk, stats });
    }
  }
  return finalize(result);
}

function finalize(result) {
  result.violations = sanitizeDeep(dedupe(result.violations));
  if (result.repos) result.repos = sanitizeDeep(result.repos);
  result.ok = result.violations.length === 0;
  result.code = result.ok ? EXIT_PASS : EXIT_BLOCK;
  return result;
}

// ───────────────────────── CLI ─────────────────────────

export function parseArgs(argv) {
  const o = { targets: [], json: false };
  const errors = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) { errors.push(`${a} 값 없음`); return null; } i += 1; return v; };
    switch (a) {
      case '--synk-talk': o.synkTalk = next(); break;
      case '--저장소': o.repoRoot = next(); break;
      case '--기대트리': o.expectedTree = next(); break;
      case '--공개슬러그': o.publicSlugs = String(next() || '').split(',').filter(Boolean); break;
      case '--비공개슬러그': o.privateSlugs = String(next() || '').split(',').filter(Boolean); break;
      case '--허용미추적': o.allowUntracked = true; break;
      case '--json': o.json = true; break;
      case '--목록':
        while (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) { o.targets.push(argv[i + 1]); i += 1; }
        break;
      default: errors.push(`모르는 인자: ${a}`);
    }
  }
  return { options: o, errors };
}

export function main(argv = process.argv.slice(2)) {
  const { options, errors } = parseArgs(argv);
  let result;
  if (errors.length) result = { ok: false, code: EXIT_BLOCK, violations: errors.map((e) => ({ rule: 'bad_argument', error: e })) };
  else {
    try { result = verifyPurgePreflight(options); }
    catch (e) { result = { ok: false, code: EXIT_BLOCK, violations: [{ rule: 'internal_error', error: e.message }] }; }
  }
  result = sanitizeDeep(result);
  if (options.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    const head = result.ok ? '살생부 검증 통과' : `살생부 검증 차단 (${result.violations.length}건)`;
    process.stdout.write(`${head}\n`);
    if (result.candidateTreeSha) process.stdout.write(`후보 트리: ${result.candidateTreeSha}\n`);
    for (const v of result.violations.slice(0, 60)) process.stdout.write(`- ${JSON.stringify(v)}\n`);
  }
  return result.code;
}

const realOrResolve = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
const isMain = !!process.argv[1] && realOrResolve(process.argv[1]) === realOrResolve(require('node:url').fileURLToPath(import.meta.url));
if (isMain) process.exitCode = main();
