'use strict';

const {
  EXIT, normalizeRel, within, isSafeRel, escapeRegExp, diskRel,
} = require('./sanctuary.cjs');
const {
  isRunnableTest,
} = require('./diff-scope.cjs');
const {
  childEnv, runNodeTest,
} = require('./runner.cjs');

const fs = require('node:fs');

const path = require('node:path');
const { runNativeCommandSync, nativeResult } = require('../lib/cortex-native-bridge.cjs');
const { checkSyntax, supported } = require('../lib/cortex-syntax.cjs');

let acorn = null;
try { acorn = require('acorn'); } catch { acorn = null; }

// ───────────────────────── 시험 약화 · 비대화 ─────────────────────────

function countMatches(text, re) { return (String(text).match(re) || []).length; }
const RE_TESTS = /\b(?:test|it|describe|suite)\s*\(/g;
// 파싱할 수 없는 파일도 시험 선언의 옵션과 시험 API 호출만 검사한다.
const RE_SKIPS = /\b(?:test|it|describe|suite|t|context)\s*(?:\.\s*(?:skip|todo|only)|\[\s*['"](?:skip|todo|only)['"]\s*\])\s*\(/g;
function fallbackSkips(code) {
  let n = countMatches(code, RE_SKIPS);
  const opts = /\b(?:test|it|describe|suite)\s*\(\s*(['"\x60])(?:\\.|(?!\1)[^\\\n])*\1\s*,\s*(\{[^{}]*\})/g;
  for (const m of code.matchAll(opts)) {
    n += countMatches(m[2], /[{,]\s*['"]?(?:skip|todo|only)['"]?\s*:\s*(?!(?:false|0)\b)\S/g);
  }
  return n;
}
const RE_ASSERTS = /\bassert(?:\.\w+)?\s*\(|\bexpect\s*\(|\bt\.assert\.\w+\s*\(/g;

/** 상수 참 단언: assert(true)·assert.ok(1)·assert.equal(1, 1)·expect(true).toBe(true) 같은 늘 통과하는 단언. */
const RE_TRIVIAL_ASSERTS = [
  /\bassert(?:\.ok)?\s*\(\s*(?:true|!0|!!1|-?[1-9]\d*(?:\.\d+)?|'[^'\n]+'|"[^"\n]+"|`[^`$\n]+`|\{\s*\}|\[\s*\])\s*[,)]/g,
  /\bassert\.(?:equal|strictEqual|deepEqual|deepStrictEqual)\s*\(\s*(true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*,\s*\1\s*[,)]/g,
  /\bassert\.(?:notEqual|notStrictEqual)\s*\(\s*(true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*,\s*(?!\1\s*[,)])(?:true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*[,)]/g,
  /\bexpect\s*\(\s*(true|false|null|-?\d+(?:\.\d+)?|'[^'\n]*'|"[^"\n]*")\s*\)\s*\.\s*(?:toBe|toEqual|toStrictEqual)\s*\(\s*\1\s*\)/g,
  /\bexpect\s*\(\s*(?:true|1)\s*\)\s*\.\s*toBeTruthy\s*\(\s*\)/g,
];
function countTrivialAsserts(text) { return RE_TRIVIAL_ASSERTS.reduce((s, re) => s + countMatches(text, re), 0); }

/** 시험 제목: test('…')·it("…")·describe(`…`) (꾸밈 .only/.skip 포함) */
function testTitles(text) {
  const out = [];
  for (const m of String(text).matchAll(/\b(?:test|it|describe|suite)(?:\.\w+)?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) out.push(m[2]);
  return out;
}

/**
 * GE15: 주석을 공백으로 지운 코드(strings=true면 문자열 내용도 지움). 줄 수·위치는 그대로 둔다.
 * acorn 토큰기가 있으면 그것을, 없거나 실패하면 단순 어휘 분석으로 대신한다.
 */
function maskCode(src, { strings = true } = {}) {
  const s = String(src);
  const out = s.split('');
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' '; };
  if (acorn) {
    try {
      const marks = [];
      const tk = acorn.tokenizer(s, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, onComment: (_b, _t, a, b) => marks.push([a, b]) });
      for (const t of tk) {
        if (!strings) continue;
        if (t.type === acorn.tokTypes.string) marks.push([t.start + 1, t.end - 1]);
        else if (t.type === acorn.tokTypes.template) marks.push([t.start, t.end]);
      }
      for (const [a, b] of marks) blank(a, b);
      return out.join('');
    } catch { /* 아래 단순 분석 */ }
  }
  let i = 0;
  while (i < s.length) {
    const c = s[i]; const n = s[i + 1];
    if (c === '/' && n === '/') { const e = s.indexOf('\n', i); const end = e < 0 ? s.length : e; blank(i, end); i = end; }
    else if (c === '/' && n === '*') { const e = s.indexOf('*/', i + 2); const end = e < 0 ? s.length : e + 2; blank(i, end); i = end; }
    else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < s.length && s[j] !== c && !(c !== '`' && s[j] === '\n')) j += s[j] === '\\' ? 2 : 1;
      if (strings) blank(i + 1, Math.min(j, s.length));
      i = j + 1;
    } else i += 1;
  }
  return out.join('');
}

// ───── GA25·GA63: AST 기반 건너뛰기 옵션·케이스별 단언 수 ─────

const TEST_CALLEES = new Set(['test', 'it', 'describe', 'suite']);
const SKIP_NAMES = new Set(['skip', 'todo', 'only']);

function parseJsLoose(src) {
  if (!acorn) return null;
  for (const sourceType of ['module', 'script']) {
    try {
      return acorn.parse(src, { ecmaVersion: 'latest', sourceType, allowHashBang: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true });
    } catch { /* 다음 */ }
  }
  return null;
}

function walkAst(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const k of Object.keys(node)) {
    if (k === 'type' || k === 'start' || k === 'end' || k === 'loc' || k === 'range') continue;
    const v = node[k];
    if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') walkAst(x, visit); }
    else if (v && typeof v.type === 'string') walkAst(v, visit);
  }
}

function memberName(m) {
  if (!m || m.type !== 'MemberExpression') return null;
  if (!m.computed && m.property.type === 'Identifier') return m.property.name;
  if (m.property.type === 'Literal' && typeof m.property.value === 'string') return m.property.value;
  return null;
}
function memberChain(c) {
  const names = [];
  let cur = c;
  while (cur && cur.type === 'MemberExpression') { names.unshift(memberName(cur)); cur = cur.object; }
  return { root: cur && cur.type === 'Identifier' ? cur.name : null, names };
}
function propKeyName(p) {
  if (!p || p.type !== 'Property') return null;
  if (p.key.type === 'Identifier' && !p.computed) return p.key.name;
  if (p.key.type === 'Literal' && typeof p.key.value === 'string') return p.key.value;
  return null;
}
// r6 GA3·GA5~GA8: Node 단언 API(throws·rejects·doesNot*)는 이름이 아니라 파일의 바인딩 출처(node:assert 계열 import·require·구조분해·별칭)로 판정한다
const ASSERT_MOD = /^(?:node:)?assert(?:\/strict)?$/;
const THROW_FNS = new Set(['throws', 'rejects']);
const NOT_FNS = new Set(['doesNotThrow', 'doesNotReject']);
// r7 GA1·GA8·GA12: 단언 바인딩은 유효 범위(스코프)별로 판정한다. 최상위 바인딩에서 시작해 함수 · 블록 · catch · for 머리에 들어갈 때마다
// 그 스코프가 선언한 이름(매개변수 · 구조분해 · 기본값 · 나머지 · var · 함수 · 클래스 · let/const)을 가리고, 그 스코프 안의 단언 모듈 바인딩은 새로 묶는다.
// r7 GA2·GA10·GA11·GA13: x.assert.throws는 x가 지금 시험(test · it) 콜백의 첫 매개변수(TestContext)이고 가려지거나 재할당되지 않았을 때만 단언 API다.
const SCOPE_SETS = ['objs', 'throwFns', 'notFns', 'fns'];
const emptyBindings = () => ({ objs: new Set(), throwFns: new Set(), notFns: new Set(), fns: new Set(), hidden: new Set(), helpers: new Map(), ctx: null });
const cloneBindings = (b) => ({ objs: new Set(b.objs), throwFns: new Set(b.throwFns), notFns: new Set(b.notFns), fns: new Set(b.fns), hidden: new Set(b.hidden), helpers: new Map(b.helpers), ctx: b.ctx });
/** 이 스코프에서 x를 단언 아닌 값으로 선언했다 — 바깥 단언 바인딩과 시험 맥락 이름을 가린다. */
function hideName(b, x) { for (const k of SCOPE_SETS) b[k].delete(x); b.hidden.add(x); b.helpers.delete(x); if (b.ctx === x) b.ctx = null; }
function bindAssertMember(b, imported, local) {
  if (!imported) return hideName(b, local);
  for (const k of SCOPE_SETS) b[k].delete(local); b.hidden.delete(local); b.helpers.delete(local); if (b.ctx === local) b.ctx = null;
  if (imported === 'strict' || imported === 'default') b.objs.add(local);
  else if (THROW_FNS.has(imported)) b.throwFns.add(local);
  else if (NOT_FNS.has(imported)) b.notFns.add(local);
  else b.fns.add(local);
}
const isAssertModReq = (x) => !!x && x.type === 'CallExpression' && x.callee.type === 'Identifier' && x.callee.name === 'require' && x.arguments[0] && x.arguments[0].type === 'Literal' && ASSERT_MOD.test(String(x.arguments[0].value));
/** 이 스코프에서 식 x가 Node 단언 객체(모듈 · require · await import · .strict · .default)인가. */
function isAssertObjExpr(b, x) {
  if (!x) return false;
  if (x.type === 'AwaitExpression') return isAssertObjExpr(b, x.argument);
  if (x.type === 'ImportExpression') return x.source.type === 'Literal' && ASSERT_MOD.test(String(x.source.value));
  if (isAssertModReq(x)) return true;
  if (x.type === 'Identifier') return b.objs.has(x.name);
  if (x.type === 'MemberExpression') { const m = memberName(x); return (m === 'strict' || m === 'default') && isAssertObjExpr(b, x.object); }
  return false;
}
function bindOther(b, local, spec) {
  if ((local === 'assert' || local === 'expect') && spec && !spec.startsWith('.') && !spec.startsWith('/')) {
    return bindAssertMember(b, local === 'assert' ? 'default' : 'expect', local);
  }
  hideName(b, local);
}
function bindDeclarator(b, d) {
  if (isAssertObjExpr(b, d.init)) {
    if (d.id.type === 'Identifier') return bindAssertMember(b, 'default', d.id.name);
    if (d.id.type === 'ObjectPattern') {
      for (const p of d.id.properties) {
        const v = p.type === 'Property' ? (p.value.type === 'AssignmentPattern' ? p.value.left : p.value) : null;
        if (v && v.type === 'Identifier') bindAssertMember(b, propKeyName(p), v.name);
        else for (const x of patternNames(p.type === 'Property' ? p.value : p.argument)) hideName(b, x);
      }
      return;
    }
  }
  if (d.id.type === 'Identifier' && d.init && d.init.type === 'MemberExpression' && isAssertObjExpr(b, d.init.object)) return bindAssertMember(b, memberName(d.init), d.id.name);
  const spec = literalRequire(d.init?.type === 'MemberExpression' ? d.init.object : d.init);
  for (const x of patternNames(d.id)) bindOther(b, x, spec);
  if (d.id.type === 'Identifier' && isFn(d.init)) b.helpers.set(d.id.name, { fn: d.init, scope: b });
}
const AST_SKIP_KEYS = new Set(['type', 'start', 'end', 'loc', 'range']);
const astKids = (node) => { const out = []; for (const k of Object.keys(node)) { if (AST_SKIP_KEYS.has(k)) continue; const v = node[k]; if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') out.push(x); } else if (v && typeof v.type === 'string') out.push(v); } return out; };
/** 함수 본문에서 끌어올려지는 var 선언자(안쪽 함수 · 클래스 본문은 빼고). */
function hoistedVars(node, out = []) {
  if (!node || typeof node.type !== 'string' || /Function/.test(node.type) || node.type === 'ClassBody') return out;
  if (node.type === 'VariableDeclaration' && node.kind === 'var') out.push(...node.declarations);
  for (const k of astKids(node)) hoistedVars(k, out);
  return out;
}
/** 문장 목록이 직접 선언하는 이름(let · const · var · 함수 · 클래스)을 스코프 b에 묶는다. */
function bindStatements(b, stmts) {
  for (const s0 of stmts) {
    const s = (s0.type === 'ExportNamedDeclaration' || s0.type === 'ExportDefaultDeclaration') && s0.declaration ? s0.declaration : s0;
    if (s.type === 'VariableDeclaration') for (const d of s.declarations) bindDeclarator(b, d);
    else if ((s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id) {
      hideName(b, s.id.name);
      if (isFn(s)) b.helpers.set(s.id.name, { fn: s, scope: b });
    }
  }
}
/** name을 body 안에서 다시 할당하는가(= · += · ++ · for (name of …)). */
function reassigns(body, name) {
  let hit = false;
  walkAst(body, (n) => {
    if (hit) return;
    if (n.type === 'AssignmentExpression' && patternNames(n.left).includes(name)) hit = true;
    else if (n.type === 'UpdateExpression' && n.argument.type === 'Identifier' && n.argument.name === name) hit = true;
    else if ((n.type === 'ForInStatement' || n.type === 'ForOfStatement') && n.left.type !== 'VariableDeclaration' && patternNames(n.left).includes(name)) hit = true;
  });
  return hit;
}
/** 함수 스코프에 들어간다 — 자기 이름 · 모든 매개변수 바인딩 · 끌어올려지는 var · 본문 직속 함수 선언을 가린다. isTest면 첫 매개변수를 시험 맥락으로 둔다. */
function enterFunction(b, fn, isTest) {
  const c = cloneBindings(b);
  if (fn.type !== 'FunctionDeclaration' && fn.id) hideName(c, fn.id.name);
  for (const p of fn.params) for (const x of patternNames(p)) hideName(c, x);
  if (isTest) {
    const p0 = fn.params[0];
    c.ctx = p0?.type === 'Identifier' && !reassigns(fn.body, p0.name) ? p0.name : null;
    if (c.ctx === 'assert') c.hidden.delete('assert'); // QUnit
  }
  if (fn.body && fn.body.type === 'BlockStatement') {
    for (const d of hoistedVars(fn.body)) bindDeclarator(c, d);
    for (const s of fn.body.body) if (s.type === 'FunctionDeclaration' && s.id) hideName(c, s.id.name);
  }
  return c;
}
/** 이 노드가 새 렉시컬 스코프를 열면 그 스코프의 바인딩을, 아니면 b를 돌려준다(함수는 scopedWalk가 따로 연다). */
function enterScope(b, node) {
  if (node.type === 'BlockStatement' || node.type === 'StaticBlock') { const c = cloneBindings(b); bindStatements(c, node.body); return c; }
  if (node.type === 'CatchClause') { const c = cloneBindings(b); for (const x of patternNames(node.param)) hideName(c, x); return c; }
  if (/^For(?:In|Of)?Statement$/.test(node.type)) { const d = node.init || node.left; if (d && d.type === 'VariableDeclaration') { const c = cloneBindings(b); bindStatements(c, [d]); return c; } }
  if (node.type === 'SwitchStatement') { const c = cloneBindings(b); bindStatements(c, node.cases.flatMap((k) => k.consequent)); return c; }
  return b;
}
/** test · it · t.test · test.skip 같은 시험 케이스 등록인가(첫 매개변수가 TestContext인 콜백). */
function isTestCaseCallee(c) {
  if (c.type === 'Identifier') return c.name === 'test' || c.name === 'it';
  const { root, names } = memberChain(c);
  if (!root || !names.length || names.includes(null)) return false;
  const last = names[names.length - 1];
  return last === 'test' || last === 'it' || ((root === 'test' || root === 'it') && names.length === 1 && SKIP_NAMES.has(last));
}
/**
 * 파일 최상위(Program 직속)의 Node 단언 바인딩.
 * objs: 단언 객체 이름(default·namespace import, require, .strict 별칭), throwFns/notFns: 단언 모듈에서 가져온 throws·rejects / doesNot* 이름,
 * fns: 그 밖에 단언 모듈에서 가져온 함수 이름, hidden: 최상위에서 단언 아닌 값으로 선언한 이름. 안쪽 스코프의 선언은 scopedWalk가 그 스코프에서만 가린다.
 */
function collectAssertBindings(ast) {
  const b = emptyBindings();
  if (!ast || ast.type !== 'Program') return b;
  for (let pass = 0; pass < 2; pass++) { // 뒤에 선언된 별칭(const ss = a.strict)까지 묶는다
    for (const n of ast.body) {
      if (n.type !== 'ImportDeclaration') continue;
      const mod = ASSERT_MOD.test(String(n.source.value));
      for (const s of n.specifiers) {
        if (!mod) bindOther(b, s.local.name, n.source.value);
        else if (s.type === 'ImportSpecifier') bindAssertMember(b, s.imported.type === 'Identifier' ? s.imported.name : String(s.imported.value), s.local.name);
        else bindAssertMember(b, 'default', s.local.name);
      }
    }
    bindStatements(b, ast.body);
    for (const d of hoistedVars({ type: 'BlockStatement', body: ast.body.filter((s) => s.type !== 'VariableDeclaration') })) bindDeclarator(b, d);
  }
  return b;
}
/** Node 단언 객체(바인딩)인가 — 조각 코드 호환으로 어느 스코프에서도 선언되지 않은 assert · strict도 단언 객체로 본다. */
const nodeAssertObj = (b, name) => !!name && !b.hidden.has(name) && (b.objs.has(name) || name === 'assert' || name === 'strict');
/** 단언 API 호출의 메서드 이름(이 스코프의 Node 단언 바인딩 · 시험 맥락일 때만) — 아니면 null. */
function assertApiName(b, callee) {
  if (callee.type === 'Identifier') {
    if (b.throwFns.has(callee.name)) return 'throws';
    if (b.notFns.has(callee.name)) return 'doesNotThrow';
    return null;
  }
  if (callee.type !== 'MemberExpression') return null;
  const { root, names } = memberChain(callee);
  if (!root || names.includes(null)) return null;
  let rest = null;
  if (nodeAssertObj(b, root)) rest = names;
  else if (names[0] === 'assert' && b.ctx && root === b.ctx) rest = names.slice(1); // 시험 콜백 첫 매개변수의 TestContext.assert만
  if (!rest) return null;
  if (rest[0] === 'strict') rest = rest.slice(1);
  if (rest.length !== 1) return null;
  return THROW_FNS.has(rest[0]) ? 'throws' : NOT_FNS.has(rest[0]) ? 'doesNotThrow' : null;
}
/** 단언 호출 수 — 예전 이름 규칙(assert · expect · t.assert)에 더해 이 스코프의 Node 단언 바인딩 별칭(myAssert.equal · 가져온 equal · th)도 센다. 콜백 실행 판정은 assertApiName만 따른다. */
function isAssertCall(n, b, checkBindings) {
  const c = n.callee;
  if (c.type === 'Identifier') {
    if (c.name === 'assert' || c.name === 'expect') return !checkBindings || !b?.hidden.has(c.name);
    return !!b && SCOPE_SETS.some((k) => b[k].has(c.name));
  }
  if (c.type !== 'MemberExpression') return false;
  const { root, names } = memberChain(c);
  if (root === 'assert') return !checkBindings || !b?.hidden.has(root);
  if (root === 't' && names[0] === 'assert') return !checkBindings || b?.ctx === root || !b?.hidden.has(root);
  return !!b && (nodeAssertObj(b, root) || assertApiName(b, c) !== null);
}
function literalTitle(a0) {
  if (!a0) return null;
  if (a0.type === 'Literal' && typeof a0.value === 'string') return a0.value;
  if (a0.type === 'TemplateLiteral' && !a0.expressions.length) return a0.quasis[0].value.cooked;
  return null;
}

const TS_FILE = /\.[cm]?tsx?$/;
/** GF19: TS 시험은 형 표기를 공백으로 지워(자리 보존) JS로 본다. 지울 수 없으면 null. */
function stripTypes(src) {
  try { return require('node:module').stripTypeScriptTypes(src); } catch { return null; }
}
const isConst = (n, want) => !!n && n.type === 'Literal' && Boolean(n.value) === want;
/** 이 문장 뒤의 문장에 닿을 수 없는가(무조건 return·throw·process.exit). */
function terminates(s) {
  if (!s) return false;
  if (s.type === 'ReturnStatement' || s.type === 'ThrowStatement') return true;
  if (s.type === 'ExpressionStatement') { const c = s.expression.type === 'CallExpression' && memberChain(s.expression.callee); return !!c && c.root === 'process' && c.names[0] === 'exit'; }
  if (s.type === 'BlockStatement') return s.body.some(terminates);
  if (s.type === 'LabeledStatement') return terminates(s.body);
  if (s.type === 'IfStatement') return isConst(s.test, true) ? terminates(s.consequent) : isConst(s.test, false) ? terminates(s.alternate) : terminates(s.consequent) && terminates(s.alternate);
  if (s.type === 'TryStatement') return terminates(s.finalizer) || (terminates(s.block) && (!s.handler || terminates(s.handler.body)));
  return false;
}
/**
 * 스코프를 따라 내려가며 visit(node, 지금 스코프의 단언 바인딩)을 부른다.
 * prune이면 GF20: 닿을 수 있는 노드만 본다(앞선 무조건 return·throw 뒤, if (false) 안은 빼고, 끌어올려지는 함수 선언은 본다). fnOk가 거절한 함수 안은 보지 않는다.
 * testFns: 시험 케이스 콜백(첫 매개변수가 TestContext) — 시험 등록 호출을 지나며 그 함수 인자를 더한다.
 */
function scopedWalk(node, sc, visit, opt = {}) {
  if (!node || typeof node.type !== 'string') return;
  const { prune, fnOk, testFns } = opt;
  if (prune && node.type === 'IfStatement' && isConst(node.test, true)) return scopedWalk(node.consequent, sc, visit, opt);
  if (prune && node.type === 'IfStatement' && isConst(node.test, false)) return scopedWalk(node.alternate, sc, visit, opt);
  let s = sc;
  if (/Function/.test(node.type)) { if (fnOk && !fnOk(node)) return; s = enterFunction(sc, node, !!testFns && testFns.has(node)); }
  else s = enterScope(sc, node);
  if (testFns && node.type === 'CallExpression' && isTestCaseCallee(node.callee)) for (const a of node.arguments) if (isFn(a)) testFns.add(a);
  visit(node, s);
  let kids = astKids(node);
  if (prune && node.type === 'BlockStatement') { const cut = node.body.findIndex(terminates); if (cut >= 0) kids = node.body.filter((x, i) => i <= cut || x.type === 'FunctionDeclaration'); }
  for (const k of kids) scopedWalk(k, s, visit, opt);
}
/** GA12·GA37: 실제로 실행되는 콜백 인자 자리만(thisArg 같은 값 인자는 빼고). null이면 모든 인자(시험·훅 API). */
const CALLBACK_RUNNERS = new Map([...['forEach', 'map', 'flatMap', 'filter', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'reduce', 'reduceRight', 'sort', 'catch', 'finally',
  'Promise'].map((k) => [k, [0]]), ['then', [0, 1]], ['replace', [1]], ['replaceAll', [1]],
...['test', 'it', 'describe', 'suite', 'before', 'after', 'beforeEach', 'afterEach'].map((k) => [k, null])]);
const isFn = (n) => !!n && /Function/.test(n.type);
const calleeKey = (c) => { if (c.type === 'Identifier') return c.name; const { root, names } = memberChain(c); return root && names.length === 1 && names[0] !== null ? `${root}.${names[0]}` : null; };
/** GB14: 지역 함수의 단언은 닿는 곳에서 불리거나 콜백으로 넘겨질 때만 센다. body는 시험 콜백 함수, scope는 그 콜백이 놓인 자리의 단언 바인딩, isTest면 콜백 첫 매개변수가 TestContext. */
function reachableAsserts(body, scope, isTest, checkBindings, seen = new Set()) {
  if (seen.has(body)) return 0;
  seen.add(body);
  const outer = new Set();
  const sc0 = scope || collectAssertBindings(body);
  const named = new Map(); const byName = new Map();
  const name = (fn, key) => { if (isFn(fn)) { named.set(fn, key); byName.set(key, fn); } };
  walkAst(body, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id) name(n, n.id.name);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init) {
      name(n.init, n.id.name);
      if (n.init.type === 'ObjectExpression') for (const p of n.init.properties) if (propKeyName(p) !== null) name(p.value, `${n.id.name}.${propKeyName(p)}`);
    }
    if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') { const k = calleeKey(n.left); if (k) name(n.right, k); }
  });
  const calledParams = (fn) => { const ps = fn.params.map((p) => (p.type === 'Identifier' ? p.name : null)); const out = new Set(); walkAst(fn.body, (n) => { if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && ps.includes(n.callee.name)) out.add(ps.indexOf(n.callee.name)); }); return out; };
  let called = new Set(); let count = 0;
  for (let size = -1; size !== called.size;) {
    size = called.size; count = 0;
    const now = new Set(called); const live = new Set();
    const mark = (a) => { if (isFn(a)) live.add(a); else if (a && a.type === 'Identifier') now.add(a.name); };
    const testFns = new Set(isTest && isFn(body) ? [body] : []);
    scopedWalk(body, sc0, (n, ab) => {
      if (n.type !== 'CallExpression' && n.type !== 'NewExpression') return;
      if (n.type === 'CallExpression' && isAssertCall(n, ab, checkBindings)) count += 1;
      const key = calleeKey(n.callee);
      if (isFn(n.callee)) live.add(n.callee); else if (key && n.type === 'CallExpression') now.add(key);
      const last = n.callee.type === 'Identifier' ? n.callee.name : memberName(n.callee);
      // GA9: from은 수신자가 바로 Array일 때만(Array.from의 mapFn) — Buffer.from(x, check) 같은 값 인자는 콜백이 아니다
      // r6 GA3·GA5~GA8: throws·rejects(·doesNot*)는 node:assert 계열 바인딩(별칭 포함)일 때만 — 출처 없는 맨 이름 · 지역 동명 함수는 아니다
      const ch = n.callee.type === 'Identifier' ? { root: last, names: [] } : memberChain(n.callee); const full = ch.root && !ch.names.includes(null) ? [ch.root, ...ch.names].join('.') : null;
      const api = n.type === 'CallExpression' ? assertApiName(ab, n.callee) : null;
      const at = CALLBACK_RUNNERS.has(last) ? CALLBACK_RUNNERS.get(last) : api === 'throws' ? [0, 1] : api === 'doesNotThrow' ? [0]
        : /^(?:Array|(?:Int8|Uint8|Uint8Clamped|Int16|Uint16|Int32|Uint32|Float16|Float32|Float64|BigInt64|BigUint64)Array)\.from$/.test(full || '') ? [1] : undefined;
      if (at !== undefined) n.arguments.forEach((x, i) => { if (!at || at.includes(i)) mark(x); });
      const helper = ab.helpers.get(key);
      if (helper && !named.has(helper.fn)) outer.add(helper);
      const local = key && (byName.get(key) || helper?.fn);
      if (local) for (const i of calledParams(local)) mark(n.arguments[i]);
    }, { prune: true, fnOk: (f) => f === body || live.has(f) || called.has(named.get(f)), testFns });
    called = now;
  }
  for (const { fn, scope } of outer) count += reachableAsserts(fn, scope, false, checkBindings, seen);
  return count;
}
/** 구문 분석이 안 되는 시험의 케이스별 단언 수 — 제목에서 다음 케이스 제목 앞까지(주석을 지운 글). */
function regexTestCases(code) {
  const heads = [...String(code).matchAll(/\b(?:test|it)(?:\.\w+)?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)];
  return new Map(heads.map((m, i) => [m[2], countMatches(code.slice(m.index, heads[i + 1] ? heads[i + 1].index : undefined), RE_ASSERTS)]));
}

/** @returns {{skips:number, cases:Map<string,number>}|null} 구문 분석 실패면 null */
// 공개 통계는 기존 이름 기준을 유지하고 약화 검사는 가려진 단언을 제외한다.
function astTestInfo(src, ast = parseJsLoose(String(src)), { checkBindings = false } = {}) {
  if (!ast) return null;
  let skips = 0;
  const cases = new Map();
  const suites = [];
  const bindings = collectAssertBindings(ast);
  // r7 GA1·GA2: 케이스마다 그 시험 호출이 놓인 스코프의 바인딩으로 센다(다른 시험 · 바깥 describe의 지역 선언이 섞이지 않게)
  scopedWalk(ast, bindings, (n, sc) => {
    if (n.type !== 'CallExpression') return;
    const c = n.callee;
    if (c.type === 'MemberExpression') {
      const { root, names } = memberChain(c);
      const last = names[names.length - 1];
      if (SKIP_NAMES.has(last) && (TEST_CALLEES.has(root) || root === 't' || root === 'context')) skips += 1;
    }
    const base = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && c.object.type === 'Identifier' ? c.object.name : null);
    if (!TEST_CALLEES.has(base)) return;
    const options = n.arguments[1];
    if (options?.type === 'ObjectExpression') {
      for (const p of options.properties) {
        if (SKIP_NAMES.has(propKeyName(p)) && !(p.value.type === 'Literal' && [false, 0].includes(p.value.value))) skips++;
      }
    }
    const title = literalTitle(n.arguments[0]);
    const fn = [...n.arguments].reverse().find((a) => a.type === 'FunctionExpression' || a.type === 'ArrowFunctionExpression');
    if (title == null || !fn) return;
    const count = reachableAsserts(fn, sc, isTestCaseCallee(c), checkBindings);
    // AST는 소스 순으로 순회한다. 콜백 범위를 지난 상위 suite는 경로에서 뺀다.
    while (suites.length && n.start >= suites.at(-1).end) suites.pop();
    const pathKey = suites.length ? JSON.stringify([...suites.map((p) => p.title), title]) : title;
    if (base === 'describe' || base === 'suite') suites.push({ title, end: fn.end });
    let key = pathKey;
    for (let i = 2; cases.has(key); i++) key = `${pathKey}#${i}`;
    cases.set(key, count);
  });
  return { skips, cases };
}

/** 기존 시험 파일 삭제·건너뛰기 추가·단언 축소·상수 참 단언 치환·시험 제목 삭제/변경을 찾는다(GC31). */
function analyzeTestWeakening(baseDir, workDir, testRels) {
  const problems = [];
  const pairs = [];
  const checks = [];
  for (const rel of testRels) {
    const before = path.join(baseDir, rel);
    if (!fs.existsSync(before)) continue;
    const after = path.join(workDir, rel);
    let afterStat = null;
    try { afterStat = fs.lstatSync(after); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!afterStat || !afterStat.isFile()) {
      checks.push({ file: rel, why: afterStat ? 'not_regular_file' : 'deleted' });
      continue;
    }
    const rawA = fs.readFileSync(before, 'utf8');
    const rawB = fs.readFileSync(after, 'utf8');
    if (rawA === rawB) continue;
    const index = pairs.push({ rel, before: rawA, after: rawB }) - 1;
    checks.push({ index });
  }
  if (!pairs.length) return checks;
  const frame = runNativeCommandSync({ cmd: 'ast-weakening', workspaceRoot: path.resolve(workDir),
    payload: { pairs }, jsFallback: () => null });
  const native = nativeResult(frame);
  const unpack = info => info.scopeTree ? astTestInfo('', info.scopeTree, { checkBindings: true }) : { skips: info.skips, cases: new Map(info.cases) };
  for (const item of checks) {
    if (item.why) { problems.push(item); continue; }
    const { rel, before: rawA, after: rawB } = pairs[item.index];
    const row = native?.rows[item.index];
    if (row?.error) { problems.push({ file: rel, why: 'PARSE_ERROR' }); continue; }
    if (!row) {
      try { checkSyntax(rel, rawA); checkSyntax(rel, rawB); }
      catch (e) {
        if (e.code !== 'PARSE_ERROR') throw e;
        problems.push({ file: rel, why: 'PARSE_ERROR' }); continue;
      }
    }
    // GE15: 셈은 주석·문자열을 지운 코드로, 상수 참 단언·제목은 주석만 지운 코드로 한다(주석 처리한 단언·시험은 사라진 것으로 본다)
    const [a, b] = [maskCode(rawA), maskCode(rawB)];
    const [ca, cb] = [maskCode(rawA, { strings: false }), maskCode(rawB, { strings: false })];
    if (countMatches(b, RE_TESTS) < countMatches(a, RE_TESTS)) problems.push({ file: rel, why: 'fewer_tests' });
    if (countMatches(b, RE_ASSERTS) < countMatches(a, RE_ASSERTS)) problems.push({ file: rel, why: 'fewer_assertions' });
    if (countTrivialAsserts(cb) > countTrivialAsserts(ca)) problems.push({ file: rel, why: 'trivial_assertion_added' });
    const afterTitles = new Set(testTitles(cb));
    const lost = testTitles(ca).filter((t) => !afterTitles.has(t));
    if (lost.length) problems.push({ file: rel, why: 'test_title_removed_or_renamed', titles: lost.slice(0, 20) });
    if (!supported(rel)) continue;
    // GA25·GA63: AST로 문자열 키 옵션({'skip': true})과 케이스별 단언 수를 본다(다른 케이스에 단언을 보태 총합을 맞춰도 잡는다)
    const info = (raw) => { const js = TS_FILE.test(rel) ? stripTypes(raw) : raw; return js === null ? null : astTestInfo(js, undefined, { checkBindings: true }); };
    let [ia, ib] = row ? [unpack(row.before), unpack(row.after)] : [info(rawA), info(rawB)];
    if (!ia || !ib) [ia, ib] = [ca, cb].map((c) => ({ skips: fallbackSkips(c), cases: regexTestCases(c) }));
    {
      const has = (why) => problems.some((p) => p.file === rel && p.why === why);
      if (ib.skips > ia.skips && !has('skip_or_todo_added')) problems.push({ file: rel, why: 'skip_or_todo_added' });
      const fewer = [...ia.cases].filter(([t, n]) => ib.cases.has(t) && ib.cases.get(t) < n).map(([t]) => t);
      if (fewer.length) {
        const prev = problems.find((p) => p.file === rel && p.why === 'fewer_assertions');
        if (prev) prev.titles = fewer.slice(0, 20);
        else problems.push({ file: rel, why: 'fewer_assertions', titles: fewer.slice(0, 20) });
      }
    }
  }
  return nativeResult({ result: problems, meta: frame.meta });
}

/** `not ok N - <name>` 줄 다음의 YAML 진단 블록을 잘라 온다. */
function failureBlock(output, idRe) {
  const lines = output.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^\\s*not ok \\d+ - ${idRe}`).test(l));
  if (start < 0) return null;
  const indent = lines[start].match(/^\s*/)[0].length;
  const out = [lines[start]];
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    const ind = l.match(/^\s*/)[0].length;
    if (/^\s*(?:ok|not ok) \d+ /.test(l) && ind <= indent) break;
    if (/^\s*# (?:Subtest|tests|suites|pass|fail)\b/.test(l) && ind <= indent) break;
    out.push(l);
  }
  return out.join('\n');
}

/**
 * GC30: 실패 블록의 TAP YAML 진단을 키 단위로 읽는다. 키는 `---` 줄과 같은 들여쓰기에 있는 줄만 인정하고,
 * 더 깊이 들여 쓴 줄(error: |- 의 본문 등)은 그 키의 값으로 묶는다. 오류 메시지 안에 `code: 'ERR_ASSERTION'`을
 * 적어 넣어도 키 자리에 올라오지 못한다.
 */
function parseTapDiagnostic(block) {
  const lines = String(block || '').split(/\r?\n/);
  const startIdx = lines.findIndex((l) => /^\s*---\s*$/.test(l));
  if (startIdx < 0) return null;
  const indent = lines[startIdx].match(/^\s*/)[0];
  const keys = {};
  let cur = null;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l === `${indent}...` || /^\s*\.\.\.\s*$/.test(l) && l.match(/^\s*/)[0].length <= indent.length) break;
    const m = l.match(new RegExp(`^${indent}([A-Za-z_][\\w-]*):(?:\\s(.*))?$`));
    if (m && !l.slice(indent.length).startsWith(' ')) {
      cur = m[1];
      keys[cur] = { inline: (m[2] || '').trim(), body: [] };
    } else if (cur && l.startsWith(`${indent} `)) {
      keys[cur].body.push(l.slice(indent.length + 2));
    }
  }
  const scalar = (k) => {
    if (!keys[k]) return null;
    const v = keys[k].inline;
    if (/^[|>][-+]?$/.test(v)) return keys[k].body.join('\n');
    return v.replace(/^'(.*)'$/s, '$1').replace(/^"(.*)"$/s, '$1');
  };
  return { code: scalar('code'), name: scalar('name'), error: scalar('error'), location: scalar('location'), keys: Object.keys(keys) };
}

function isAssertionFailure(diag) {
  return !!diag && diag.code === 'ERR_ASSERTION' && /^AssertionError(?:\s|$|\[)/.test(String(diag.name || ''));
}

/** GF18: 건너뛰지 않은(# SKIP · # TODO 없는) `ok N - [ID] …` 줄마다 그 시험의 출력 블록(다음 시험·계획 줄 앞까지). */
function greenBlocks(output, idRe) {
  const lines = String(output).split(/\r?\n/);
  const head = new RegExp(`^\\s*ok \\d+ - ${idRe}`);
  return lines.flatMap((l, i) => {
    if (!head.test(l) || /(?<!\\)#\s*(?:SKIP|TODO)\b/i.test(l)) return [];
    const end = lines.findIndex((x, k) => k > i && /^\s*(?:(?:not )?ok \d+ |# Subtest: |\d+\.\.\d+)/.test(x));
    return [lines.slice(i, end < 0 ? undefined : end).join('\n')];
  });
}

// 시험 제목과 기대값은 모듈 로드 오류의 근거가 될 수 없다.
const LOAD_ERROR = /^(?:#\s*)?(?:(?:[A-Za-z]*Error\s*(?:\[[A-Z_]+\])?:?\s*)?(?:Cannot find (?:module|package)|ERR_(?:MODULE_NOT_FOUND|REQUIRE_|IMPORT_|UNKNOWN_FILE_EXTENSION|PACKAGE_PATH_NOT_EXPORTED))|SyntaxError:|Error \[ERR_(?:MODULE_NOT_FOUND|REQUIRE_|IMPORT_|UNKNOWN_FILE_EXTENSION|PACKAGE_PATH_NOT_EXPORTED))/m;
function loadFailed(run, block, diag, repro) {
  if (!run.status) return false;
  if (!block) return LOAD_ERROR.test(run.output);
  if (repro || diag?.code === 'ERR_ASSERTION') return false;
  return diag?.name === 'SyntaxError' || /^(?:MODULE_NOT_FOUND|ERR_(?:MODULE_NOT_FOUND|REQUIRE_|IMPORT_|UNKNOWN_FILE_EXTENSION|PACKAGE_PATH_NOT_EXPORTED))/.test(diag?.code || '');
}

/** 최상위 test('[ID] …') 제목들 (카본 B3) */
function topLevelTestTitles(raw, id) {
  const source = stripTypes(raw) ?? raw;
  const nameRe = new RegExp(`^\\[${escapeRegExp(id)}\\]\\s`);
  if (acorn) {
    let ast = null;
    for (const sourceType of ['module', 'script']) {
      try { ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType, allowHashBang: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true }); break; } catch { /* 다음 */ }
    }
    if (ast) {
      return ast.body.map((st) => {
        let e = st.type === 'ExpressionStatement' ? st.expression : null;
        if (e && e.type === 'AwaitExpression') e = e.argument;
        if (!e || e.type !== 'CallExpression') return false;
        const c = e.callee;
        const name = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && c.object.type === 'Identifier' ? c.object.name : '');
        if (!['test', 'it'].includes(name)) return false;
        if (c.type === 'MemberExpression' && ['skip', 'todo'].includes(c.property.name)) return false;
        const a0 = e.arguments[0];
        const title = a0 && (a0.type === 'Literal' ? a0.value : (a0.type === 'TemplateLiteral' && !a0.expressions.length ? a0.quasis[0].value.cooked : null));
        return typeof title === 'string' && nameRe.test(title) && title;
      }).filter(Boolean);
    }
  }
  const head = new RegExp(`(?:await\\s+)?(?:test|it)\\s*\\(\\s*(['"\`])(\\[${escapeRegExp(id)}\\]\\s(?:(?!\\1)[^\\\\\\n])*)\\1`, 'y');
  const masked = maskCode(source);
  const depthAt = []; let depth = 0;
  for (let i = 0; i < masked.length; i++) { depthAt[i] = depth; const c = masked[i]; if ('{(['.includes(c)) depth += 1; else if ('})]'.includes(c)) depth = Math.max(0, depth - 1); }
  // GA11·GA27: 깊이 0이어도 문장 맨 앞일 때만 최상위다 — 파일 시작이거나 바로 앞 코드가 ;·} 일 때만(무중괄호 if (…)·else·do·=> 본문은 뺀다)
  // GA10: 세미콜론을 생략한 앞 문장(줄바꿈 뒤 ASI)도 문장 맨 앞으로 보되, else·do·식 연산자·=> 뒤와 무중괄호 if/for/while/with/switch (…) 본문은 뺀다
  const stmtStart = (i) => {
    const before = masked.slice(0, i).trimEnd();
    if (!before || /[;}]$/.test(before)) return true;
    if (!/[\r\n]/.test(masked.slice(before.length, i))) return false;
    if (/(?:^|[^\w$])(?:else|do)$/.test(before) || /(?:=>|\?\.|\.|[-+*/%&|^!~?:=,<])$/.test(before)) return false; // GA7: . · ?. 뒤 줄바꿈은 멤버 접근의 연속
    if (before.endsWith(')')) {
      let d = 0; let j = before.length - 1;
      for (; j >= 0; j--) { if (before[j] === ')') d += 1; else if (before[j] === '(' && --d === 0) break; }
      if (/(?:^|[^\w$.])(?:if|for(?:\s+await)?|while|with|switch)\s*$/.test(before.slice(0, Math.max(0, j)))) return false;
    }
    return true;
  };
  return [...masked.matchAll(/(?<![\w$.])(?:await\s+)?(?:test|it)\s*\(/g)].flatMap((m) => { if (depthAt[m.index] || !stmtStart(m.index)) return []; head.lastIndex = m.index; const t = head.exec(source); return t ? [t[2]] : []; });
}
function hasTopLevelTest(source, id) { return topLevelTestTitles(source, id).length > 0; }

const readJs = (file) => { const src = fs.readFileSync(file, 'utf8'); return TS_FILE.test(file) ? stripTypes(src) ?? src : src; };
function resolveModuleFile(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const ext = (base.match(/\.(?:[cm]?js|jsx)$/) || [''])[0];
  const stem = base.slice(0, base.length - ext.length);
  const alt = { '.mjs': ['.mts'], '.cjs': ['.cts'], '.js': ['.ts', '.tsx', '.mts', '.cts'], '.jsx': ['.tsx', '.ts'] }[ext];
  return (alt ? [base, ...alt.map((e) => stem + e)]
    : [base, ...['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.tsx', ...['js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'tsx'].map((e) => `/index.${e}`)].map((e) => base + e)])
    .find((c) => { try { return fs.statSync(c).isFile(); } catch { return false; } }) || null;
}
const patternNames = (p) => (!p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap((x) => patternNames(x.value || x.argument))
  : p.type === 'ArrayPattern' ? p.elements.flatMap(patternNames) : patternNames(p.left || p.argument));
const literalRequire = (n) => (n && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'require' && n.arguments[0] ? literalTitle(n.arguments[0]) : null);

/**
 * F2: 모듈이 내보내는 이름. ns = ESM 이름공간, cjs = module.exports, def = default 내보내기의 칸. open이면 정적으로 다 알 수 없다.
 * @returns {{esm:boolean, names:Set<string>, open:boolean, def:{names:Set<string>, open:boolean}, src:string}|null} 구문 분석 실패면 null
 */
function moduleExports(file, seen = new Set(), graph = null) {
  const blank = () => ({ names: new Set(), open: false });
  if (seen.has(file)) return { esm: true, ...blank(), def: blank(), src: '' };
  seen.add(file);
  const src = readJs(file);
  if (!supported(file)) return null;
  const ast = graph ? graph.node(file)?.ast : parseJsLoose(src);
  if (!ast) { checkSyntax(file, src); return null; }
  const out = { esm: false, ...blank(), def: blank(), members: new Map(), src };
  const add = (to, from) => { if (!from || from.open) to.open = true; if (from) for (const n of from.names) to.names.add(n); };
  const fromSpec = (spec) => {
    const f = spec.startsWith('.') && (graph ? graph.resolve(file, spec) : resolveModuleFile(file, spec));
    return f ? moduleExports(f, new Set(seen), graph) : null;
  };
  const vars = new Map(); const extra = new Map();
  walkAst(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier') vars.set(n.id.name, n.init);
    else if (n.type === 'FunctionDeclaration' && n.id) vars.set(n.id.name, n);
    else if (n.type === 'ClassDeclaration' && n.id) vars.set(n.id.name, n);
    else if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression') {
      const { root, names } = memberChain(n.left);
      if (root && names.length === 1) extra.set(root, [...(extra.get(root) || []), names[0]]);
    }
  });
  /** 값이 객체일 때의 칸 이름들 */
  const shape = (node, depth = 0) => {
    const r = blank();
    if (!node || depth > 8) { r.open = true; return r; }
    if (node.type === 'ObjectExpression') {
      for (const p of node.properties) {
        if (p.type === 'SpreadElement') add(r, shape(p.argument, depth + 1));
        else { const k = propKeyName(p) ?? (p.computed ? null : String(p.key.value)); if (k === null) r.open = true; else r.names.add(k); }
      }
    } else if (node.type === 'Identifier') {
      if (vars.has(node.name)) add(r, shape(vars.get(node.name), depth + 1)); else r.open = true;
      for (const n of extra.get(node.name) || []) { if (n === null) r.open = true; else r.names.add(n); }
    } else if (/Function|Class/.test(node.type)) {
      if (node.type.startsWith('Class')) for (const m of node.body.body) if (m.static && m.key) r.names.add(m.key.name ?? String(m.key.value));
    } else if (literalRequire(node) !== null) { const m = fromSpec(literalRequire(node)); add(r, m); }
    else if (node.type === 'CallExpression' && memberChain(node.callee).root === 'Object' && ['freeze', 'seal', 'assign'].includes(memberChain(node.callee).names[0])) for (const a of node.arguments) add(r, shape(a.type === 'SpreadElement' ? null : a, depth + 1));
    else if (node.type === 'AssignmentExpression') add(r, shape(node.right, depth + 1));
    else r.open = true;
    return r;
  };
  // Resolve object shapes lazily. Only a member access needs to follow
  // named re-exports or imported namespaces through the barrel.
  const imported = new Map();
  const member = (mod, key) => key === 'default' ? mod?.def : mod?.members?.get(key)?.();
  for (const st of ast.body) {
    if (st.type !== 'ImportDeclaration') continue;
    for (const s of st.specifiers) imported.set(s.local.name, () => {
      const mod = fromSpec(st.source.value);
      return s.type === 'ImportNamespaceSpecifier' ? mod : member(mod, s.imported?.name ?? s.imported?.value ?? 'default');
    });
  }
  const local = id => imported.get(id.name)?.() ?? (vars.has(id.name) ? shape(id) : null);
  for (const st of ast.body) {
    if (!/^(?:Import|Export)/.test(st.type)) continue;
    out.esm = true;
    if (st.type === 'ExportDefaultDeclaration') {
      out.names.add('default');
      out.def = local(st.declaration) ?? shape(st.declaration);
    } else if (st.type === 'ExportAllDeclaration') {
      if (st.exported) {
        const key = st.exported.name ?? st.exported.value;
        out.names.add(key);
        out.members.set(key, () => fromSpec(st.source.value));
      } else {
        const m = fromSpec(st.source.value);
        m?.names.delete('default');
        add(out, m);
        for (const [key, get] of m?.members ?? []) out.members.set(key, get);
      }
    } else if (st.type === 'ExportNamedDeclaration') {
      const d = st.declaration;
      if (d) for (const key of d.type === 'VariableDeclaration' ? d.declarations.flatMap(x => patternNames(x.id)) : [d.id.name]) {
        out.names.add(key);
        out.members.set(key, () => local({ type: 'Identifier', name: key }));
      }
      for (const s of st.specifiers) {
        const key = s.exported.name ?? s.exported.value;
        out.names.add(key);
        const resolve = () => st.source ? member(fromSpec(st.source.value), s.local.name ?? s.local.value) : local(s.local);
        if (key === 'default') out.def = resolve() ?? { ...blank(), open: true };
        else out.members.set(key, resolve);
      }
    }
  }
  if (out.esm) return out;
  walkAst(ast, (n) => {
    if (n.type === 'CallExpression' && memberChain(n.callee).names[0] === 'defineProperty' && n.arguments[0]) {
      const a0 = n.arguments[0]; const c = memberChain(a0);
      if ((a0.type === 'Identifier' && a0.name === 'exports') || (c.root === 'module' && c.names[0] === 'exports')) { const t = literalTitle(n.arguments[1]); if (t) out.names.add(t); else out.open = true; }
    }
    if (n.type !== 'AssignmentExpression' || n.left.type !== 'MemberExpression') return;
    const { root, names } = memberChain(n.left);
    const tail = root === 'module' && names[0] === 'exports' ? names.slice(1) : root === 'exports' ? names : null;
    if (!tail) return;
    if (!tail.length) add(out, shape(n.right)); else if (tail[0] === null) out.open = true; else out.names.add(tail[0]);
  });
  return { ...out, def: { names: out.names, open: out.open } };
}

/** 시험이 모듈에서 꺼내 쓰는 이름 — { spec, name, via: 'ns'(import) | 'cjs'(require) | 'def'(default의 칸) }. 이름공간 바인딩의 멤버 접근과 구조분해를 모두 본다. */
function importedNames(testSource, ast = parseJsLoose(testSource)) {
  if (!ast) return null;
  const uses = [];
  const bound = new Map();
  const refOf = (n, hidden) => {
    while (/^(?:TSAsExpression|TSSatisfiesExpression|TSNonNullExpression|TSTypeAssertion|ParenthesizedExpression)$/.test(n?.type)) n = n.expression;
    if (!n) return null;
    if (n.type === 'Identifier') return hidden.has(n.name) ? null : bound.get(n.name) || null;
    if (n.type === 'ImportExpression') return { spec: literalTitle(n.source), via: 'ns' };
    if (n.type === 'AwaitExpression') return refOf(n.argument, hidden);
    if (literalRequire(n) !== null) return { spec: literalRequire(n), via: 'cjs' };
    if (n.type === 'MemberExpression' && memberName(n) === 'default') { const r = refOf(n.object, hidden); return r && r.via === 'ns' ? { ...r, via: 'def' } : null; }
    return null;
  };
  const take = (ref, pattern) => {
    for (const p of pattern.properties) {
      const name = p.type === 'Property' ? propKeyName(p) : null;
      if (name === null) continue;
      uses.push({ ...ref, name });
      if (name === 'default' && ref.via === 'ns' && p.value.type === 'Identifier') bound.set(p.value.name, { ...ref, via: 'def' });
    }
  };
  const bind = (id, init) => {
    const ref = refOf(init, new Set());
    if (ref && id.type === 'Identifier') bound.set(id.name, ref);
    else if (ref && id.type === 'ObjectPattern') take(ref, id);
  };
  for (const st of ast.body) {
    if (st.type !== 'ImportDeclaration') continue;
    for (const s of st.specifiers) {
      const spec = st.source.value;
      if (s.type === 'ImportSpecifier') {
        const name = s.imported.name ?? s.imported.value;
        uses.push({ spec, via: 'ns', name });
        bound.set(s.local.name, name === 'default' ? { spec, via: 'def' } : { spec, via: 'member', imported: name });
      }
      else bound.set(s.local.name, { spec, via: s.type === 'ImportNamespaceSpecifier' ? 'ns' : 'def' });
    }
  }
  walkAst(ast, (n) => { if (n.type === 'VariableDeclarator' && n.init) bind(n.id, n.init); else if (n.type === 'AssignmentExpression') bind(n.left, n.right); });
  const visit = (n, hidden) => {
    if (!n || typeof n.type !== 'string') return;
    const inner = /Function/.test(n.type) ? new Set([...hidden, ...n.params.flatMap(patternNames)]) : hidden; // 같은 이름의 매개변수는 모듈이 아니다
    if (n.type === 'MemberExpression') { const ref = refOf(n.object, hidden); const name = memberName(n); if (ref && name !== null) uses.push({ ...ref, name }); }
    for (const x of Object.values(n).flat()) if (x && typeof x.type === 'string') visit(x, inner);
  };
  visit(ast, new Set());
  return uses.filter((u) => typeof u.spec === 'string');
}

/** 시험 파일이 쓰는 이름 중, 수정 전 모듈에 없던 이름(위장 신규 심볼)을 찾는다. */
function newSymbolImports(testSource, testRel, preFixDir) {
  if (!supported(testRel)) return [];
  const testFile = path.resolve(preFixDir, testRel);
  const rel = file => path.relative(preFixDir, file).split(path.sep).join('/');
  const frame = runNativeCommandSync({ cmd: 'ast-weakening', workspaceRoot: path.resolve(preFixDir),
    payload: { testSource, testRel: rel(testFile) }, jsFallback: () => null });
  const native = nativeResult(frame);
  if (native?.imports) return nativeResult({ result: native.imports, meta: frame.meta });
  const graph = native && {
    node(file) { return native.modules[rel(file)]; },
    resolve(file, spec) {
      const target = this.node(file)?.dependencies[spec];
      return target && path.resolve(preFixDir, target);
    },
  };
  const js = !graph && TS_FILE.test(testRel) ? stripTypes(testSource) ?? testSource : testSource;
  let uses = importedNames(js, graph?.node(testFile)?.ast);
  // Node cannot strip angle-bracket assertions. Reuse the TS syntax fallback.
  if (!uses && TS_FILE.test(testRel)) uses = importedNames(js, checkSyntax(testRel, testSource));
  if (!uses) { // 구문 분석이 안 되는 시험 — 구조분해 가져오기만 본다
    checkSyntax(testRel, testSource);
    uses = [];
    const add = (names, spec, via) => { for (const raw of names.split(',')) { const name = raw.trim().split(/\s+as\s+|\s*:\s*/)[0].trim(); if (name) uses.push({ spec, name, via }); } };
    for (const m of js.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) add(m[1], m[2], 'ns');
    for (const m of js.matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g)) add(m[1], m[2], 'cjs');
  }
  const found = new Map();
  const modules = new Map();
  for (const { spec, name, via, imported } of uses) {
    if (!spec.startsWith('.')) continue;
    const modFile = graph ? graph.resolve(testFile, spec) : resolveModuleFile(testFile, spec);
    if (!modFile || modFile.endsWith('.json')) continue; // 수정 전에 없던 모듈 = 신규 모듈(부재 단언 템플릿 대상)
    if (!modules.has(modFile)) modules.set(modFile, moduleExports(modFile, new Set(), graph));
    const info = modules.get(modFile);
    const src = info ? info.src : fs.readFileSync(modFile, 'utf8');
    // GC35: 한글 등 유니코드 식별자는 ASCII \b 경계가 없다 — 유니코드 식별자 경계로 본다
    const mentioned = () => new RegExp(`(?<![\\p{L}\\p{N}_$])${escapeRegExp(name)}(?![\\p{L}\\p{N}_$])`, 'u').test(maskCode(src)) || /\bexport\s*\*\s*from\s*['"](?!\.)/.test(src);
    const from = via === 'member' ? info?.members?.get(imported)?.() : via === 'def' ? info?.def : info;
    if (via === 'member' && (!from || from.open)) continue;
    const known = from ? from.names.has(name) || (from.open && mentioned()) : mentioned();
    if (known || (via !== 'ns' && name in Function.prototype) || (name === 'default' && info && !info.esm)) continue;
    const module = path.relative(preFixDir, modFile).replace(/\\/g, '/');
    found.set(`${module}#${name}`, { module, name });
  }
  return nativeResult({ result: [...found.values()], meta: frame.meta });
}

/**
 * 열린 코드 P0/P1 지적 [ID]마다 수정 전 Red(ERR_ASSERTION + [REPRO:ID:caseKey]) → 수정 후 Green(# [REPRO_PASS:ID:caseKey] 모두)을 확인한다.
 * @returns {{ok:boolean, code:number, results:object[]}}
 */
function verifyRedToGreenForFindings({ findings, preFixDir, postFixDir, testFiles = [], fullSuiteFiles = [], env, timeoutMs, allowedTestScopes = null, __runTest = runNodeTest } = {}) {
  const results = [];
  const fail = (id, why, extra = {}) => { results.push({ id, ok: false, why, ...extra }); };
  const targets = (findings || []).filter((f) => isOpen(f) && isCodeFinding(f) && ['P0', 'P1'].includes(severityOf(f)));
  const scopes = Array.isArray(allowedTestScopes) ? allowedTestScopes.map(normalizeRel) : [];
  for (const f of targets) {
    const id = String(f.id || '');
    const caseKeys = Array.isArray(f.caseKeys) ? f.caseKeys.map(String).filter(Boolean) : [];
    const listed = (Array.isArray(f.testFiles) && f.testFiles.length ? f.testFiles : testFiles).map(diskRel);
    const files = listed;
    // GE18: 검수 응답이 준 시험 경로는 사본 안 상대 경로이고 허용된 시험 범위 안이어야 한다.
    // GA66: 실행 시험이 아닌 파일(일반 JS·픽스처)이 섞이면 조용히 거르지 않고 범위 위반으로 본다.
    const badTest = listed.find((rel) => !isSafeRel(rel)
      || (Array.isArray(allowedTestScopes) && !scopes.some((sc) => within(rel, sc)))
      || !isRunnableTest(rel, scopes));
    if (badTest !== undefined) { fail(id, 'test_files_out_of_scope', { file: badTest }); continue; }
    if (!/^[A-Za-z0-9가-힣_.:-]+$/u.test(id)) { fail(id, 'invalid_id'); continue; }
    if (!caseKeys.length) { fail(id, 'missing_case_keys'); continue; }
    if (!files.length) { fail(id, 'missing_test_files', { listed }); continue; }

    // 정적 검사: 최상위 test('[ID] …') + 위장 신규 심볼 금지
    let staticOk = true;
    for (const rel of files) {
      const p = path.join(postFixDir, rel);
      if (!fs.existsSync(p)) { fail(id, 'test_file_missing', { file: rel }); staticOk = false; break; }
    }
    if (!staticOk) continue;
    const sources = files.map((rel) => ({ rel, src: fs.readFileSync(path.join(postFixDir, rel), 'utf8') }));
    const tops = sources.flatMap(({ rel, src }) => topLevelTestTitles(src, id).map((title) => ({ rel, title })));
    if (!tops.length) { fail(id, 'no_top_level_test'); continue; }
    if (tops.length > 1) { fail(id, 'ambiguous_id_test', { tests: tops }); continue; } // GB16
    const tapTitle = tops[0].title.replace(/\\/g, '\\\\').replace(/#/g, '\\#').trimEnd();
    const titleOf = (line) => line.replace(/^\s*(?:not )?ok \d+ - /, '').replace(/(?<!\\)\s#\s*(?:SKIP|TODO)\b.*$/i, '').trimEnd();
    // GA13·GA38: 직접 호출에서도 근거(newSymbolReason)와 허용 목록이 모두 있어야 신규 심볼 예외를 준다
    const strs = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'string' && x.trim());
    const allowNew = f.newSymbol === true && typeof f.newSymbolReason === 'string' && f.newSymbolReason.trim() && strs(f.allowedNewSymbols) ? new Set(f.allowedNewSymbols) : new Set();
    let disguised;
    try {
      disguised = sources.flatMap(({ rel, src }) => newSymbolImports(src, rel, preFixDir))
        .filter(d => !allowNew.has(d.name) && !allowNew.has(d.module + '#' + d.name));
    } catch (error) {
      if (error.code !== 'PARSE_ERROR') throw error;
      fail(id, 'red_load_error', { code: error.code });
      continue;
    }
    if (disguised.length) { fail(id, 'new_symbol_disguise', { disguised }); continue; }

    const pattern = `^\\[${escapeRegExp(id)}\\]\\s`;
    const idRe = `\\[${escapeRegExp(id)}\\]\\s`;
    // GA14·GA15·GA39: 파일마다 따로 돌려 TAP 결과를 파일별로 모은다. Red·Green 모두 [ID] 케이스가 모든 파일을 통틀어 정확히 하나여야 하고,
    // 그 하나가 정적 최상위 시험이 있는 바로 그 파일의 그 제목이어야 한다(다른 파일·동적 등록의 같은 [ID]는 거부)
    const caseLines = (out) => String(out || '').split(/\r?\n/).filter((l) => new RegExp(`^\\s*(?:not )?ok \\d+ - ${idRe}`).test(l));
    const runEach = (dir) => files.map((rel) => ({ rel, ...__runTest(dir, [rel], { pattern, env: childEnv(env, dir), timeoutMs }) }));
    const sole = (runs) => { const all = runs.flatMap((x) => caseLines(x.output).map((line) => ({ rel: x.rel, line }))); return all.length > 1 ? { many: all.length } : all[0] || null; };
    const reds = runEach(preFixDir);
    const redBad = reds.find((x) => x.error != null || x.signal != null || typeof x.status !== 'number');
    if (redBad) { fail(id, 'red_aborted', { file: redBad.rel, signal: redBad.signal, error: redBad.error ? String(redBad.error.code || redBad.error.message) : null, output: String(redBad.output || '').slice(-2000) }); continue; } // GE17·GA65
    const redOne = sole(reds);
    if (redOne && redOne.many) { fail(id, 'ambiguous_id_test', { red: redOne.many }); continue; }
    const red = reds.find((x) => x.rel === tops[0].rel);
    if (redOne && redOne.rel !== tops[0].rel) { fail(id, 'red_other_test', { expected: tops[0], got: redOne.line, file: redOne.rel }); continue; }
    const block = failureBlock(red.output, idRe);
    const diag = parseTapDiagnostic(block);
    const errText = diag && typeof diag.error === 'string' ? diag.error : '';
    const redTag = caseKeys.find((k) => errText.includes(`[REPRO:${id}:${k}]`));
    if (red.status === 0) { fail(id, 'red_did_not_fail', { output: red.output.slice(-2000) }); continue; }
    // 다른 파일에는 이 ID의 케이스가 없다. Node가 파일 단위로 낸 not ok를 시험 블록으로 해석하지 않는다.
    const loadErr = reds.find((x) => x === red ? loadFailed(x, block, diag, redTag) : loadFailed(x));
    if (loadErr) { fail(id, 'red_load_error', { file: loadErr.rel, output: loadErr.output.slice(-2000) }); continue; }
    if (!block) { fail(id, 'red_no_failing_id_test', { output: red.output.slice(-2000) }); continue; }
    const loc = diag && diag.location ? normalizeRel(diag.location).replace(/:\d+:\d+$/, '') : null;
    if (titleOf(block.split('\n')[0]) !== tapTitle || (loc && !loc.toLowerCase().endsWith(`/${normalizeRel(tops[0].rel)}`.toLowerCase()))) { fail(id, 'red_other_test', { expected: tops[0], got: block.split('\n')[0], location: loc }); continue; } // GB16
    if (!isAssertionFailure(diag)) { fail(id, 'red_not_assertion', { output: block.slice(0, 2000), code: diag && diag.code }); continue; }
    if (!redTag) { fail(id, 'red_missing_repro_tag', { output: block.slice(0, 2000) }); continue; }

    const greens = runEach(postFixDir);
    const greenBad = greens.find((x) => x.error != null || x.signal != null || x.status !== 0 || /^\s*not ok \d+ /m.test(x.output));
    if (greenBad) { fail(id, 'green_failed', { file: greenBad.rel, output: String(greenBad.output || '').slice(-2000) }); continue; }
    const greenOne = sole(greens);
    if (greenOne && greenOne.many) { fail(id, 'ambiguous_id_test', { green: greenOne.many }); continue; }
    if (greenOne && greenOne.rel !== tops[0].rel) { fail(id, 'green_other_file', { expected: tops[0].rel, got: greenOne.rel }); continue; }
    const green = greens.find((x) => x.rel === tops[0].rel);
    const passed = greenBlocks(green.output, idRe).filter((b) => titleOf(b.split('\n')[0]) === tapTitle); // GB16
    const skipped = green.output.split(/\r?\n/).some((l) => new RegExp(`^\\s*ok \\d+ - ${idRe}`).test(l) && /(?<!\\)#\s*(?:SKIP|TODO)\b/i.test(l));
    if (!passed.length || skipped) { fail(id, 'green_vacuous', { output: green.output.slice(-2000) }); continue; }
    if (passed.length !== 1) { fail(id, 'ambiguous_id_test', { passed: passed.length }); continue; }
    const missing = caseKeys.filter((k) => !new RegExp(`^\\s*# \\[REPRO_PASS:${escapeRegExp(id)}:${escapeRegExp(k)}\\]\\s*$`, 'm').test(passed.join('\n')));
    if (missing.length) { fail(id, 'green_missing_pass_diagnostic', { missing }); continue; }

    // C8: full 단계는 이 지적의 시험에 더해 지정된 시험 경로의 실행 시험 전체를 함께 돌린다
    const suite = [...new Set([...files, ...fullSuiteFiles.map(diskRel).filter((rel) => isRunnableTest(rel, fullSuiteFiles) && fs.existsSync(path.join(postFixDir, rel)))])];
    const full = __runTest(postFixDir, suite, { env: childEnv(env, postFixDir), timeoutMs });
    if (full.error != null || full.status !== 0 || full.signal != null) { fail(id, 'full_suite_failed', { output: full.output.slice(-2000) }); continue; }
    results.push({ id, ok: true, redCase: redTag, passCases: caseKeys });
  }
  const ok = results.every((r) => r.ok);
  return { ok, code: ok ? EXIT.PASS : EXIT.R2G, results };
}

/** GC19: 등급은 severity · grade · 등급 어느 이름으로 와도 읽는다(대소문자·앞뒤 공백 무시). */
function severityOf(f) {
  if (!f || typeof f !== 'object') return '';
  return String(f.severity ?? f.grade ?? f.등급 ?? '').trim().toUpperCase();
}
/**
 * GA64: 검수 지적 원소 스키마 — 객체이고, 등급이 P0~P3이며, 비어 있지 않은 식별자나 설명이 하나는 있어야 한다.
 */
function validFinding(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return false;
  if (!/^P[0-3]$/i.test(severityOf(f))) return false;
  if (f.newSymbol !== undefined && typeof f.newSymbol !== 'boolean') return false; // GB15
  const strs = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'string' && x.trim());
  if (f.newSymbol === true && !(typeof f.newSymbolReason === 'string' && f.newSymbolReason.trim() && strs(f.allowedNewSymbols))) return false;
  return ['id', 'problem', 'message', 'title', '문제', '지적'].some((k) => typeof f[k] === 'string' && f[k].trim().length > 0);
}

/** GF17: 아는 비코드 종류만 Red-to-Green에서 뺀다. 대소문자·공백을 접고, 모르는 종류(예: "Code", "bug")는 코드 지적으로 본다. */
const NON_CODE_KINDS = new Set(['doc', 'docs', 'documentation', 'copy', 'content', 'design', 'style', '문서', '문구', '디자인']);
const isCodeFinding = (f) => !NON_CODE_KINDS.has(String(f.kind ?? 'code').trim().toLowerCase());

/** GE16: 명시적 종결값만 닫힌 지적이다. 모르는 상태(예: 미해결)는 열린 지적으로 센다. */
const CLOSED_STATUS = new Set(['closed', 'resolved', 'fixed', '반영', '해결']);
function isOpen(f) {
  if (!f || typeof f !== 'object') return false;
  const st = f.status ?? f.상태;
  return st == null || !CLOSED_STATUS.has(String(st).trim().toLowerCase());
}

function countOpen(findings, sev) {
  return (findings || []).filter((f) => isOpen(f) && severityOf(f) === sev).length;
}

/** 열린 지적 가운데 등급을 알 수 없는 것(P0~P3 밖) — 0건으로 셀 수 없으니 수렴을 막는다. */
function countUnknownSeverity(findings) {
  return (findings || []).filter((f) => isOpen(f) && !/^P[0-3]$/.test(severityOf(f))).length;
}

/** GC19: 검수 응답이 스스로 미완결(coverage.complete === false 등)을 밝히면 수렴으로 보지 않는다. */
function reviewIncompleteReason(rv) {
  if (!rv || typeof rv !== 'object') return 'review_missing';
  const cov = rv.coverage ?? rv.범위;
  if (cov && typeof cov === 'object' && (cov.complete === false || cov.완결 === false)) return 'coverage_incomplete';
  if (cov === false) return 'coverage_incomplete';
  if (rv.complete === false || rv.incomplete === true || rv.완결 === false) return 'review_incomplete';
  if (/^(?:incomplete|partial|미완결|부분)$/iu.test(String(rv.status ?? rv.상태 ?? ''))) return 'review_incomplete';
  return null;
}

module.exports = {
  analyzeTestWeakening, astTestInfo, parseTapDiagnostic, isAssertionFailure,
  verifyRedToGreenForFindings, hasTopLevelTest, newSymbolImports, severityOf,
  reviewIncompleteReason, validFinding, isCodeFinding, isOpen, countOpen, countUnknownSeverity,
};
