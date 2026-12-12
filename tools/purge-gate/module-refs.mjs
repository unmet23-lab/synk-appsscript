import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire, SourceMap } from 'node:module';

const require = createRequire(import.meta.url);
let acorn = null;
try { acorn = require('acorn'); } catch { acorn = null; }
let esbuild = null;
try { esbuild = require('esbuild'); } catch { esbuild = null; }

const JS_EXT = /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/i;
const TS_EXT = /\.(?:[cm]?ts|tsx|jsx)$/i;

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

function collectConsts(ast, onNode) {
  const declCount = new Map();
  const bump = (name) => declCount.set(name, (declCount.get(name) || 0) + 1);
  const poisoned = new Set();
  const poison = (p) => { for (const id of patternIds(p)) poisoned.add(id); };
  const cands = new Map();
  walk(ast, (n) => {
    onNode?.(n);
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

function collectAliases(ast, aliases) {
  const each = (visit) => aliases ? aliases.forEach(visit) : walk(ast, visit);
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
  each((n) => {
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
  each((n) => {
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
  // 모듈의 루트 참조는 검사기가 미해결 경로(null)와 구분할 수 있게 '.'으로 유지한다.
  const modulePath = (p) => moduleSpec && p === '' ? '.' : p;
  if (moduleSpec && allLit && /^\.{1,2}(?:\/|$)/u.test(lit)) return { static: modulePath(relToRoot(fileDir, lit)), tails: [], prefixes: [], dynamic: false, spec: lit };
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
    out.static = modulePath(out.static);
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

/** 같은 소스도 선언 파일, TS, TSX, JSX 등은 서로 다른 파서 경로를 쓴다.
 * 캐시는 AST 자체나 절대 경로를 보유하지 않는다. 원문 위치와 경로 조각만 공유한다. */
export function createModuleRefExtractor({ includeUsage = true } = {}) {
  const cache = new Map();
  return function extractModuleRefs(source, fileRel) {
    const original = String(source).replace(/^\uFEFF/, '');
    const ext = fileRel.match(/(?:\.d)?\.[^./]+$/iu)?.[0].toLowerCase() ?? '';
    const key = ext + ':' + crypto.createHash('sha256').update(original, 'utf16le').digest('hex');
    let raw = cache.get(key);
    if (!raw) {
      raw = extractRawRefs(original, fileRel, includeUsage);
      if (!raw) return extractModuleRefsRegex(original, fileRel);
      if (cache.size >= 4096) cache.delete(cache.keys().next().value);
      cache.set(key, raw);
    }
    const refs = [];
    let have;
    for (const { parts, base, moduleSpec, usage, ...ref } of raw) {
      const local = base ? Object.assign([...parts], { specDir: requireBaseDir(base, fileRel) }) : parts;
      const a = partsToAnalysis(local, fileRel, { moduleSpec });
      if (ref.erased) {
        have ??= new Set(refs.map((r) => r.static));
        if (a.static === null || have.has(a.static)) continue;
        have.add(a.static);
      }
      refs.push({ ...ref, ...a, ...(a.spec && usage && structuredClone(usage)) });
    }
    if (raw.useCounts) {
      refs.useCounts = new Map(raw.useCounts);
      refs.useCounts.dependents = structuredClone(raw.useCounts.dependents);
    }
    return refs;
  };
}

export const extractModuleRefs = createModuleRefExtractor();

function extractRawRefs(original, fileRel, includeUsage) {
  const parsed = parseSource(original, fileRel);
  if (!parsed) {
    // GA4: TS·TSX·JSX이거나 변환기가 없으면 어림 정규식으로 넘기지 않는다(호출부가 parse_failed로 차단)
    if (TS_EXT.test(fileRel) || !esbuild) throw new Error(`${fileRel}: ${esbuild ? '문법을 해석하지 못했다' : 'esbuild가 없어 해석하지 못했다'}`);
    return null;
  }
  const { ast, code: text, orig } = parsed;

  // 상수의 유효 범위를 기록할 때 별칭과 지정자 노드도 원래 방문 순서로 모은다.
  const aliases = [], expressions = [];
  const consts = collectConsts(ast, (n) => {
    const type = n.type;
    if (type === 'VariableDeclarator' || type === 'AssignmentExpression' || type === 'ImportDeclaration') aliases.push(n);
    if (type === 'ImportDeclaration' || type === 'ExportNamedDeclaration' || type === 'ExportAllDeclaration'
        || type === 'ImportExpression' || type === 'CallExpression' || type === 'NewExpression') expressions.push(n);
  });
  const ctx = collectAliases(ast, aliases);
  const evalNode = makeEvaluator(consts, ctx);
  const lineAt = lineLookup(original);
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
    const base = kind === 'require' ? dirOf(node.callee) : null;
    const usage = includeUsage && moduleSpec ? {
      constUses: trail.filter((x) => x.name),
      literals: trail.filter((x) => x.node).map((x) => ({ range: rangeOf(x.node), owners: x.owners })),
    } : null;
    refs.push({ kind, line: lineOf(node.start), raw: text.slice(node.start, Math.min(node.end, node.start + 200)), parts, base, moduleSpec, usage });
    evalNode.trail.length = 0;
  };
  const dirOf = (c) => {
    const name = c.property?.name === 'resolve' ? c.object.name : c.name;
    if (!ctx.reqBase.has(name) && !isCreateRequireCall(c, ctx)) return null;
    let n = name ? ctx.reqBase.get(name) : c.arguments[0];
    for (;;) {
      if (n?.type === 'MemberExpression' && n.property.name === 'href') n = n.object;
      else if (n?.type === 'CallExpression' && n.callee.name === 'pathToFileURL') [n] = n.arguments;
      else return evalNode(n);
    }
  };
  expressions.forEach((n) => {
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
  if (includeUsage) refs.useCounts = countConstUses(ast);
  if (parsed.isCode) {
    // 변환이 지운 참조(import type · 타입 속 import() · 죽은 분기)를 원문에서 되찾는다
    const have = new Set(refs.filter((r) => r.moduleSpec && !r.base && r.parts.length === 1).map((r) => r.parts[0].lit));
    for (const m of original.matchAll(ERASED_REF)) {
      const word = m[1] || m[2];
      if (have.has(m[4]) || (word === 'require' && ctx.reqBase.has('require')) || !parsed.isCode(m.index, word.length)) continue;
      have.add(m[4]);
      refs.push({ kind: word === 'require' ? 'require' : 'import', erased: true, line: lineAt(m.index), raw: m[0].slice(0, 200), parts: [{ lit: m[4] }], moduleSpec: true });
    }
  }
  return refs;
}

// 참조의 원문 위치는 소스맵 때문에 순서가 바뀔 수 있다. 이미 센 줄은 다시 훑지 않는다.
export function lineLookup(text) {
  const starts = [0];
  let next = 0;
  return (pos) => {
    while (next < pos) {
      const nl = text.indexOf('\n', next);
      if (nl < 0) { next = text.length; break; }
      starts.push(next = nl + 1);
    }
    let lo = 0, hi = starts.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (starts[mid] <= pos) lo = mid + 1; else hi = mid;
    }
    return lo;
  };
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
  const lineOf = lineLookup(text);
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
  if (p === '' || p === '.') return MODULE_EXTS.map((ext) => `index${ext}`);
  if (!p) return [];
  const out = new Set([p]);
  for (const ext of MODULE_EXTS) { out.add(`${p}${ext}`); out.add(`${p}/index${ext}`); }
  const m = p.match(/(\.(?:js|jsx|mjs|cjs))$/u);
  if (m) for (const alt of TS_FOR_JS[m[1]]) out.add(`${p.slice(0, -m[1].length)}${alt}`);
  return [...out];
}

export {
  acorn, JS_EXT, collectAliases, collectConsts, countConstUses, escapeRegExp, makeEvaluator,
  parseJs, parseSource, partsToAnalysis, posixNormalize, relToRoot, stripJsComments, walk, within,
};
