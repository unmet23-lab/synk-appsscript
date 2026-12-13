'use strict';

// Syntax checks for the JS compatibility mode. No project code is evaluated.
const supported = name => /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(name);

function checkSyntax(name, src) {
  if (!supported(name)) return;
  const fail = () => Object.assign(new Error('PARSE_ERROR: ' + name), { code: 'PARSE_ERROR' });
  const acorn = require('acorn');
  const ext = name.split('.').pop().toLowerCase();
  const ts = /^(?:[cm]?ts|tsx)$/.test(ext);
  const original = src;
  function transform(loader) {
    const esbuild = require('esbuild');
    try { return esbuild.transformSync(src, { loader, logLevel: 'silent', supported: { decorators: false } }).code; }
    catch (e) { if (!e.errors?.length) throw e; throw fail(); }
  }
  if (ext.endsWith('x')) src = transform(ext);
  else if (ts && /(?:^|[\s;{}])@/.test(src)) src = transform('ts');
  else if (ts) {
    try { src = require('node:module').stripTypeScriptTypes(src); }
    catch { src = transform('ts'); }
  }
  const opts = { ecmaVersion: 'latest', allowHashBang: true, allowReturnOutsideFunction: /^(?:c?js|cts)$/.test(ext) };
  let ast;
  try { ast = acorn.parse(src, { ...opts, sourceType: 'module' }); }
  catch {
    if (/^m[jt]s$/.test(ext)) throw fail();
    try { ast = acorn.parse(src, { ...opts, sourceType: 'script' }); } catch { throw fail(); }
  }
  // Type-only declarations disappear during lowering. Retain the source
  // only for the definition pass, outside normal ESTree traversal.
  if (ts) Object.defineProperty(ast, 'typeSource', { value: original });
  return ast;
}

function typeDeclarations(src, names) {
  const code = src.replace(/\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/g, ' ');
  // A declaration head must lead into a body, type parameter, base or alias.
  // In particular, the brace in import { type Foo } is also a boundary.
  const head = /(?:^|[;\r\n{}])\s*(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:const\s+)?(?:interface|type|enum)\s+([\p{ID_Start}_$][\p{ID_Continue}$]*)(?=\s*(?:[<{=]|extends\b))/gu;
  for (const match of code.matchAll(head)) names.add(match[1]);
}

// Reuse the validated tree in off mode. Type annotations and generic
// parameters must not hide a declaration from the comprehension check.
function definedSymbols(ast) {
  const names = new Set();
  const prop = n => {
    const key = n.property ?? n.key;
    return n.computed ? key?.value : key?.name ?? key?.value;
  };
  if (ast.typeSource) typeDeclarations(ast.typeSource, names);
  function bind(pattern) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'Identifier': names.add(pattern.name); break;
      case 'RestElement': bind(pattern.argument); break;
      case 'AssignmentPattern': bind(pattern.left); break;
      case 'ObjectPattern': for (const p of pattern.properties) bind(p.value ?? p.argument); break;
      case 'ArrayPattern': pattern.elements.forEach(bind); break;
    }
  }
  const pending = [ast];
  while (pending.length) {
    const n = pending.pop();
    switch (n.type) {
      case 'ClassDeclaration': case 'ClassExpression':
      case 'FunctionDeclaration': case 'FunctionExpression':
        names.add(n.id?.name); break;
      case 'MethodDefinition': names.add(prop(n)); break;
      case 'VariableDeclarator':
        if (n.init) bind(n.id);
        break;
      case 'ExportSpecifier':
        names.add(n.exported.name ?? n.exported.value); break;
      case 'AssignmentExpression': {
        if (n.operator !== '=') break;
        const obj = n.left.object;
        if (obj?.name === 'exports' || (obj?.object?.name === 'module' && prop(obj) === 'exports')) {
          names.add(prop(n.left));
        } else if (obj?.name === 'module' && prop(n.left) === 'exports') {
          for (const entry of n.right.properties ?? []) names.add(prop(entry));
        }
        break;
      }
    }
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) {
        for (const item of v) if (item?.type) pending.push(item);
      } else if (v?.type) pending.push(v);
    }
  }
  names.delete(undefined);
  return names;
}

module.exports = { supported, checkSyntax, definedSymbols };
