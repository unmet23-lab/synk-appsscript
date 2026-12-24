// The public builder and source checks must see the same relative imports.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MODULE_CALL = /^(\.{1,2}\/[^'"\r\n?#]+)((?:\?[^'"\r\n#]*)?(?:#[^'"\r\n]*)?)$/;

function moduleRelative(node, parent) {
  if (parent.type !== 'NewExpression' || parent.callee.name !== 'URL' || parent.arguments[0] !== node) return false;
  const base = parent.arguments[1];
  return base?.type === 'MemberExpression' && !base.computed && base.property.name === 'url'
    && base.object.type === 'MetaProperty' && base.object.meta.name === 'import' && base.object.property.name === 'meta';
}

// Let the parser handle comments between tokens and ignore examples inside strings or comments.
// Keep the original literal offsets so the builder changes only the specifier, including its suffix.
export function moduleReferences(source, onString) {
  const tree = require('acorn').parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const calls = [];
  function visit(node, parent) {
    let value = node.value;
    if (node.type === 'TemplateLiteral') {
      const head = node.quasis[0]?.value?.cooked;
      if (!node.expressions.length) value = head;
      // A dynamic suffix fixes the path but cannot be rewritten as a literal import.
      else if (head && /[?#]/.test(head)) onString?.(head, moduleRelative(node, parent));
    }
    if (typeof value === 'string' && (node.type === 'Literal' || node.type === 'TemplateLiteral')) {
      if (parent.source === node) { // import, export ... from, or import()
        if (!/^\.{1,2}\//.test(value)) return;
        const match = MODULE_CALL.exec(value);
        if (!match) throw Error('Invalid relative module: ' + value);
        calls.push({ spec: match[1], token: match[2], start: node.start + 1, end: node.end - 1 });
      } else onString?.(value, moduleRelative(node, parent));
      return;
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) visit(item, node);
      } else if (child?.type) visit(child, node);
    }
  }
  visit(tree);
  return calls;
}

export function* moduleCalls(source) {
  for (const { spec, token } of moduleReferences(source)) yield { spec, token };
}

// Resolve against the importing file. A local wrapper and its shared implementation can have the same basename.
export function moduleTokens(files) {
  const tokens = new Map();
  for (const file of new Set(files)) {
    for (const { spec, token } of moduleCalls(fs.readFileSync(file, 'utf8'))) {
      const target = path.resolve(path.dirname(file), spec);
      if (!tokens.has(target)) tokens.set(target, new Set());
      tokens.get(target).add(token);
    }
  }
  return tokens;
}

/** Shared engine files (absolute paths) that a module imports, directly or through another shared module. */
export function sharedFilesOf(file, seen = new Set()) {
  const inShared = path.basename(path.dirname(file)) === 'path-vr-shared';
  for (const { spec } of moduleCalls(fs.readFileSync(file, 'utf8'))) {
    if (!spec.startsWith(inShared ? './' : '../../path-vr-shared/')) continue;
    const next = path.resolve(path.dirname(file), spec);
    if (seen.has(next)) continue;
    seen.add(next);
    sharedFilesOf(next, seen);
  }
  return [...seen];
}

export const readCode = (file) => [file, ...sharedFilesOf(file)].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
