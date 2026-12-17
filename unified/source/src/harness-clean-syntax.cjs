'use strict';

const {
  pathLike, jsonRefs, yamlRefs, cronRefs, shellRefs, htmlRefs, commandRefs, isInlineNodeOption,
  rcRefs, lintStagedRefs, dotenvRefs,
} = require('./harness-clean-syntax-config.cjs');

const processFunctions = /^(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)$/;
const childProcessModule = /^(?:node:)?child_process$/;
const maxCommandString = 16 * 1024;

const identifierChar = /[\w$\u0080-\uFFFF]/;
const literal = token => token?.type === 'literal';
const id = token => token?.type === 'id';
const newline = ch => ch === '\n' || ch === '\r' || ch === '\u2028' || ch === '\u2029';
const escapes = { n: '\n', r: '\r', b: '\b', f: '\f', t: '\t', v: '\v', 0: '\0' };
const opening = new Map([['(', ')'], ['[', ']'], ['{', '}']]);
const closing = new Set(opening.values());

function tokenize(text, report, jsxEnabled) {
  const tokens = [];
  const brackets = [];
  let i = 0;
  let line = 1;
  function take() {
    const ch = text[i++];
    if (newline(ch) && !(ch === '\r' && text[i] === '\n')) line++;
    return ch;
  }
  function token(type, value, startLine) {
    const item = { type, value, line: startLine };
    if (type === 'punct') {
      if (opening.has(value)) {
        brackets.push(tokens.length);
      } else if (closing.has(value)) {
        const other = brackets.pop();
        if (other !== undefined && opening.get(tokens[other].value) === value) {
          tokens[other].pair = tokens.length;
          item.pair = other;
        } else {
          report.warnings.push({ line: startLine, reason: 'unmatched delimiter' });
        }
      }
    }
    tokens.push(item);
  }
  function escaped(startLine) {
    if (i >= text.length) return '';
    const ch = take();
    if (newline(ch)) {
      if (ch === '\r' && text[i] === '\n') take();
      return '';
    }
    if (ch === 'u' || ch === 'x') {
      let digits;
      if (ch === 'u' && text[i] === '{') {
        i++;
        const start = i;
        while (i < text.length && /[0-9a-f]/i.test(text[i])) i++;
        digits = text.slice(start, i);
        if (text[i] === '}') i++;
        else digits = '';
      } else {
        const count = ch === 'u' ? 4 : 2;
        digits = text.slice(i, i + count);
        if (digits.length === count && /^[0-9a-f]+$/i.test(digits)) i += count;
        else digits = '';
      }
      const code = parseInt(digits, 16);
      if (code >= 0 && code <= 0x10ffff) return String.fromCodePoint(code);
      report.warnings.push({ line: startLine, reason: 'unrecognized escape' });
      return '';
    }
    if (/\d/.test(ch) && (ch !== '0' || /\d/.test(text[i] || ''))) {
      report.warnings.push({ line: startLine, reason: 'legacy numeric escape' });
    }
    return Object.hasOwn(escapes, ch) ? escapes[ch] : ch;
  }
  // Template segments and interpolated expressions alternate. Nested expressions get
  // normal JS tokens so a require() inside a display string is still visible.
  const interpolations = [];
  function quoted(quote, startLine, continuation = false) {
    const parts = [];
    let start = i;
    while (i < text.length) {
      const pos = i;
      const ch = take();
      if (ch === '\\') {
        parts.push(text.slice(start, pos), escaped(startLine));
        start = i;
      } else if (ch === quote) {
        parts.push(text.slice(start, pos));
        token(continuation ? 'segment' : 'literal', parts.join(''), startLine);
        return;
      } else if (quote === '\x60' && ch === '$' && text[i] === '{') {
        parts.push(text.slice(start, pos));
        token('template', parts.join(''), startLine);
        i++;
        interpolations.push(brackets.length);
        token('punct', '{', line);
        return;
      } else if (quote !== '\x60' && newline(ch)) {
        break;
      }
    }
    report.warnings.push({ line: startLine, reason: 'unclosed string' });
  }
  function slashToken(startLine) {
    const prev = tokens.at(-1);
    const beforeGroup = prev?.value === ')' ? tokens[prev.pair - 1]?.value : null;
    const controlGroup = /^(?:if|while|for|with|switch|catch)$/.test(beforeGroup);
    const canDivide = (id(prev) && !/^(?:return|throw|case|delete|typeof|void|new|in|of|yield|await|else|do|instanceof)$/.test(prev.value)) ||
      literal(prev) || prev?.type === 'jsx' || prev?.type === 'regexp' || prev?.type === 'segment' ||
      prev?.value === ']' || (prev?.value === ')' && !controlGroup);
    if (canDivide) {
      token('punct', '/', startLine);
      return;
    }
    // A closing block, postfix ++/-- or JSX closing tag needs a grammar to
    // distinguish division from a regexp. Keep the report conservative.
    if (['}', '+', '-', '<'].includes(prev?.value)) {
      report.warnings.push({ line: startLine, reason: 'ambiguous slash token' });
    }
    let inClass = false;
    while (i < text.length) {
      const ch = take();
      if (newline(ch)) break;
      if (ch === '\\') {
        if (i < text.length) take();
      } else if (ch === '[') inClass = true;
      else if (ch === ']') inClass = false;
      else if (ch === '/' && !inClass) {
        while (i < text.length && /[a-z]/i.test(text[i])) i++;
        token('regexp', '', startLine);
        return;
      }
    }
    report.warnings.push({ line: startLine, reason: 'unrecognized regexp' });
  }

  // JSX has a text grammar of its own: quotes and slashes in display text have
  // no JavaScript meaning, while {...} attributes and children contain real JS.
  const elements = [];
  const embedded = [];
  let mode = 'js';
  function readTagName() {
    const start = i;
    while (i < text.length && /[\w$:.-]/.test(text[i])) i++;
    return text.slice(start, i);
  }
  function openTag(startLine) {
    elements.push({ name: readTagName(), resume: mode, line: startLine });
    mode = 'tag';
  }
  function finishElement(startLine) {
    mode = elements.pop().resume;
    if (mode === 'js') token('jsx', '', startLine);
  }
  function jsxChar(ch, startLine) {
    if (mode === 'text' && ch === '<' && text[i] === '/') {
      i++;
      const name = readTagName();
      while (i < text.length && /\s/.test(text[i])) take();
      if (text[i] === '>') i++;
      else report.warnings.push({ line: startLine, reason: 'unrecognized JSX closing tag' });
      if (name !== elements.at(-1).name) report.warnings.push({ line: startLine, reason: 'mismatched JSX tags' });
      finishElement(startLine);
    } else if (ch === '<') {
      openTag(startLine);
    } else if (ch === '{') {
      embedded.push({ depth: brackets.length, resume: mode });
      token('punct', '{', startLine);
      mode = 'js';
    } else if (mode === 'tag') {
      if (ch === '/' && text[i] === '>') {
        i++;
        finishElement(startLine);
      } else if (ch === '>') {
        mode = 'text';
      } else if (ch === '"' || ch === "'") {
        const start = i;
        while (i < text.length && text[i] !== ch) take();
        const value = text.slice(start, i);
        token('literal', value, startLine);
        if (i >= text.length || /&[\w#]+;/.test(value)) {
          report.warnings.push({ line: startLine, reason: 'unclosed or encoded JSX attribute' });
        }
        if (i < text.length) i++;
      }
    }
  }
  function canStartJsx() {
    if (!jsxEnabled || !/[A-Za-z_$>]/.test(text[i] || ' ')) return false;
    const prev = tokens.at(-1);
    return !prev || /^(?:return|yield|default|case|throw|[=:(,?>[{!&|;])$/.test(prev.value);
  }

  while (i < text.length) {
    const start = i;
    const startLine = line;
    const ch = take();
    if (mode !== 'js') {
      jsxChar(ch, startLine);
      continue;
    }
    if (ch === '<' && canStartJsx()) {
      openTag(startLine);
      continue;
    }
    if (/\s/.test(ch)) continue;
    if ((i === 1 && ch === '#' && text[i] === '!') || (ch === '/' && text[i] === '/')) {
      while (i < text.length && !newline(text[i])) i++;
      if (text.startsWith('///', start)) {
        const reference = /<reference\s+path\s*=\s*["']([^"']+)["']/.exec(text.slice(start, i));
        if (reference) report.references.push({ kind: 'module', value: reference[1], line: startLine });
      }
    } else if (ch === '/' && text[i] === '*') {
      i++;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) take();
      if (i === text.length) report.warnings.push({ line: startLine, reason: 'unclosed comment' });
      else i += 2;
    } else if (ch === '/') {
      slashToken(startLine);
    } else if (ch === '"' || ch === "'" || ch === '\x60') {
      quoted(ch, startLine);
    } else if (identifierChar.test(ch)) {
      while (i < text.length && identifierChar.test(text[i]) && !/\s/.test(text[i])) i++;
      token('id', text.slice(start, i), startLine);
    } else {
      if (ch === '\\') report.warnings.push({ line: startLine, reason: 'escaped identifier or opaque literal' });
      token('punct', ch, startLine);
      if (ch === '}' && interpolations.at(-1) === brackets.length) {
        interpolations.pop();
        quoted('\x60', line, true);
      } else if (ch === '}' && embedded.at(-1)?.depth === brackets.length) {
        mode = embedded.pop().resume;
      }
    }
  }
  if (elements.length) report.warnings.push({ line: elements.at(-1).line, reason: 'unclosed JSX element' });
  if (brackets.length) report.warnings.push({ line: tokens[brackets.at(-1)].line, reason: 'unclosed delimiter' });
  return tokens;
}

// Only suppress child-process interpretation for a binding proven to be an
// immutable regexp in scope. Shadowing, a method assignment, or passing the
// object to unknown code invalidates the proof.
function regexpBindings(tokens) {
  const known = new Map();
  const scopes = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (scopes.at(-1) === i) scopes.pop();
    if (t.type === 'punct' && t.value === '{' && t.pair > i) scopes.push(t.pair);
    if (t.value !== 'const' || !id(tokens[i + 1]) || tokens[i + 2]?.value !== '=' || tokens[i + 3]?.type !== 'regexp') continue;
    const end = tokens[i + 4];
    const asi = end && end.line > tokens[i + 3].line && id(end) && !/^(?:as|in|instanceof|satisfies)$/.test(end.value);
    if (end && ![';', ',', '}'].includes(end.value) && !asi) continue;
    const name = tokens[i + 1].value;
    known.set(name, known.has(name) ? null : { index: i + 1, end: scopes.at(-1) ?? tokens.length });
  }
  for (let i = 0; i < tokens.length; i++) {
    if (!id(tokens[i])) continue;
    const name = tokens[i].value;
    const bind = known.get(name);
    if (!bind || i === bind.index) continue;
    if (i < bind.index || i >= bind.end || tokens[i - 1]?.value === '.' || tokens[i + 1]?.value !== '.' ||
        !/^(?:exec|test)$/.test(tokens[i + 2]?.value) || tokens[i + 3]?.value !== '(') known.delete(name);
  }
  return known;
}

// Destructured child_process bindings, e.g. `const { exec: sh } = require('node:child_process')`
// or `import { execSync as run } from 'child_process'`, keep the meaning of the original function.
function childProcessAliases(tokens) {
  const aliases = new Map();
  const at = n => tokens[n]?.value;
  function collect(open, separator) {
    const close = tokens[open]?.pair;
    if (!(close > open)) return;
    for (let p = open + 1; p < close; p++) {
      if (id(tokens[p]) && at(p + 1) === separator && id(tokens[p + 2]) && processFunctions.test(at(p))) {
        aliases.set(at(p + 2), at(p));
      }
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    if (at(i) === 'require' && at(i + 1) === '(' && literal(tokens[i + 2]) && childProcessModule.test(at(i + 2)) &&
        at(i + 3) === ')' && at(i - 1) === '=') {
      if (at(i - 2) === '}') collect(tokens[i - 2].pair, ':');
      // const sh = require('child_process').exec
      else if (id(tokens[i - 2]) && at(i + 4) === '.' && processFunctions.test(at(i + 5))) aliases.set(at(i - 2), at(i + 5));
    } else if (at(i) === 'import') {
      // import { exec as sh } from 'child_process' / import cp, { exec as sh } from 'child_process'
      const open = at(i + 1) === '{' ? i + 1 : id(tokens[i + 1]) && at(i + 2) === ',' && at(i + 3) === '{' ? i + 3 : -1;
      const close = tokens[open]?.pair;
      if (open !== -1 && close > open && at(close + 1) === 'from' && literal(tokens[close + 2]) &&
          childProcessModule.test(at(close + 2))) collect(open, 'as');
    }
  }
  return aliases;
}

function javascriptRefs(text, report, jsxEnabled) {
  const tokens = tokenize(text, report, jsxEnabled);
  const at = n => tokens[n]?.value;
  const consumed = new Set();
  const regexps = regexpBindings(tokens);
  const aliases = childProcessAliases(tokens);
  const addExport = (name, line) => report.exports.push({ name, line });
  const uncertain = (token, reason) => report.references.push({ kind: 'dynamic', value: '', line: token.line, reason });
  function moduleRef(index, names = ['*']) {
    consumed.add(index);
    const { value, line } = tokens[index];
    report.references.push({ kind: 'module', value, line, names });
  }
  // Each entry consumes a disjoint item or jumps over a matched nested expression.
  function list(start, publish = false) {
    const names = [];
    const end = tokens[start].pair;
    let p = start + 1;
    while (p < end) {
      const item = tokens[p];
      if (!id(item) && !literal(item)) {
        if (at(p) !== ',') names.push('*');
        p = item.pair > p ? item.pair + 1 : p + 1;
        continue;
      }
      if (item.value === 'type' && id(tokens[p + 1]) && at(p + 1) !== 'as') p++;
      const local = tokens[p++];
      let alias = local;
      if (at(p) === 'as' && tokens[p + 1]) {
        alias = tokens[p + 1];
        p += 2;
      }
      names.push(local.value);
      if (publish) addExport(alias.value, alias.line);
      while (p < end && at(p) !== ',') {
        const pair = tokens[p].pair;
        p = pair > p ? pair + 1 : p + 1;
      }
      p++;
    }
    return names;
  }
  function importOrExport(index) {
    const keyword = tokens[index];
    const publish = keyword.value === 'export';
    let p = index + 1;
    if (at(p) === '.') {
      const method = at(p + 2) === '.' ? at(p + 3) : undefined;
      if (method && /^(?:glob|globEager|resolve)$/.test(method)) uncertain(keyword, 'import.meta loader');
      return;
    }
    if (!publish && literal(tokens[p])) return moduleRef(p);
    if (at(p) === 'type' && (at(p + 1) === '{' || at(p + 1) === '*' || !publish)) p++;
    if (publish && at(p) === 'default') return addExport('default', keyword.line);
    if (publish && at(p) === '=') return addExport('*', keyword.line);
    if (publish && at(p) === 'declare') p++;
    if (publish && at(p) === 'async') p++;
    if (publish && /^(?:const|let|var)$/.test(at(p))) {
      // Skip complete initializer subexpressions. Stop at declaration/statement
      // boundaries even when ASI separates consecutive declarations.
      for (let j = p + 1; j < tokens.length;) {
        if (id(tokens[j])) addExport(at(j), tokens[j].line);
        else if (at(j) === '{' || at(j) === '[') addExport('*', tokens[j].line);
        else break;
        j = (tokens[j].pair ?? j) + 1;
        while (j < tokens.length && at(j) !== ',' && at(j) !== ';') {
          if (/^(?:import|export|const|let|var|function|class|interface)$/.test(at(j))) return;
          if (closing.has(at(j))) return;
          j = (tokens[j].pair > j ? tokens[j].pair : j) + 1;
        }
        if (at(j++) !== ',') break;
      }
      return;
    }
    if (publish && /^(?:function|class|interface|enum|type|namespace)$/.test(at(p))) {
      if (at(p + 1) === '*') p++;
      return addExport(id(tokens[p + 1]) ? at(p + 1) : '*', keyword.line);
    }
    let names = [];
    if (!publish && id(tokens[p])) {
      names.push('default');
      p++;
      if (at(p) === '=') return; // TS import alias = require(...), visited separately.
      if (at(p) === ',') p++;
    }
    if (at(p) === '*') {
      names.push('*');
      p++;
      if (at(p) === 'as' && tokens[p + 1]) {
        if (publish) addExport(at(p + 1), tokens[p + 1].line);
        p += 2;
      } else if (publish) addExport('*', keyword.line);
    } else if (at(p) === '{') {
      if (!Number.isInteger(tokens[p].pair)) return;
      names = names.concat(list(p, publish));
      p = tokens[p].pair + 1;
    }
    if (at(p) === 'from' && literal(tokens[p + 1])) return moduleRef(p + 1, names);
    if (!publish) uncertain(keyword, 'unrecognized import declaration');
  }

  function inspectProcessCall(i, name) {
    const t = tokens[i];
    const open = i + 1;
    if (at(open) !== '(') return;
    if (name === 'exec' || name === 'execSync') {
      if (literal(tokens[open + 1]) && [')', ','].includes(at(open + 2))) {
        consumed.add(open + 1);
        commandRefs(at(open + 1), tokens[open + 1].line, report);
      } else uncertain(t, 'computed shell command');
      return;
    }
    if (!/^(?:spawn|spawnSync|execFile|execFileSync|fork)$/.test(name)) return;
    let p = open + 1;
    if (literal(tokens[p])) p++;
    else if (at(p) === 'process' && at(p + 1) === '.' && at(p + 2) === 'execPath') p += 3;
    else return uncertain(t, 'computed child executable');
    if (at(p) === ')') return;
    if (at(p++) !== ',' || at(p) !== '[') return uncertain(t, 'computed child arguments');
    const end = tokens[p].pair;
    for (p++; p < end; p++) {
      if (at(p) === ',') continue;
      if (!literal(tokens[p]) || isInlineNodeOption(at(p))) {
        uncertain(t, 'computed child arguments or inline code');
        break;
      }
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!id(t)) continue;
    if (processFunctions.test(t.value)) {
      const rx = t.value === 'exec' && at(i - 1) === '.' &&
        (tokens[i - 2]?.type === 'regexp' || regexps.get(at(i - 2)));
      if (!rx) inspectProcessCall(i, t.value);
    } else if (aliases.has(t.value) && at(i - 1) !== '.') {
      inspectProcessCall(i, aliases.get(t.value));
    }
    if (/^(?:read|open)dir(?:Sync)?$/.test(t.value) && at(i + 1) === '(') {
      const argument = tokens[i + 2];
      if (!literal(argument) || ![')', ','].includes(at(i + 3)) ||
          /^(?:[.\\/]+)$/.test(argument.value) || argument.value.split(/[\\/]/).includes('..')) {
        uncertain(t, 'directory enumeration with an open search scope');
      }
    }
    if (/^(?:[gG]lob(?:Sync)?|globEager|globby|fastGlob)$/.test(t.value) && at(i + 1) === '(') {
      uncertain(t, 'filesystem glob');
    }
    if (t.value === 'import' || t.value === 'require') {
      if (t.value === 'require' && at(i + 1) === '.' && at(i + 2) === 'main') {
        const equality = j => at(j) === '=' && at(j + 1) === '=';
        if ((equality(i + 3) && at(at(i + 5) === '=' ? i + 6 : i + 5) === 'module') ||
            (equality(i - 2) && (at(i - 3) === 'module' || (at(i - 3) === '=' && at(i - 4) === 'module')))) {
          report.cli = true;
          report.cliLine ??= t.line;
        }
        continue;
      }
      let open = i + 1;
      if (t.value === 'require' && at(open) === '.' && at(open + 1) === 'resolve') open += 2;
      if (at(open) === '(') {
        const arg = open + 1;
        if (literal(tokens[arg]) && (at(arg + 1) === ')' || (t.value === 'import' && at(arg + 1) === ','))) {
          const after = tokens[open].pair + 1;
          let names;
          // import() first returns a Promise. Its .then/.catch/.finally
          // methods do not identify which namespace exports the callback reads.
          if (t.value === 'require' && at(after) === '.' && id(tokens[after + 1])) names = [at(after + 1)];
          else if (t.value === 'require' && at(i - 1) === '=' && at(i - 2) === '}' && tokens[i - 2].pair !== undefined) {
            names = list(tokens[i - 2].pair);
          }
          moduleRef(arg, names);
        } else uncertain(t, 'computed loader argument');
      } else if (t.value === 'import') importOrExport(i);
      else uncertain(t, 'indirect require');
    } else if (t.value === 'export') {
      importOrExport(i);
    } else if (t.value === 'exports') {
      if (at(i + 1) === '.' && id(tokens[i + 2]) && at(i + 3) === '=') {
        addExport(at(i + 2), t.line);
      } else if (at(i + 1) === '[' && literal(tokens[i + 2]) && at(i + 4) === '=') {
        addExport(at(i + 2), t.line);
      } else if (at(i + 1) === '=' && at(i - 1) === '.' && at(i - 2) === 'module') {
        addExport('*', t.line);
        if (at(i + 2) === '{') list(i + 2, true);
      }
    } else if (t.value === 'createRequire' || t.value === 'eval' || t.value === 'Function' ||
               (t.value === 'module' && at(i + 1) === '[')) {
      uncertain(t, 'indirect code loader');
    }
  }
  // One reference per distinct string keeps a repeated '.' or 'src' from multiplying graph work.
  const strings = new Set();
  const commands = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (consumed.has(i)) continue;
    if (literal(t) && pathLike(t.value) && /[*?{}[\]]/.test(t.value)) {
      uncertain(t, 'wildcard path');
    }
    if (literal(t) && (at(i - 1) === '+' || at(i + 1) === '+') &&
        (pathLike(t.value) || literal(tokens[i - 2]) || literal(tokens[i + 2]))) {
      uncertain(t, 'concatenated filename or path');
    }
    if (literal(t) && (t.value === 'require' || t.value === 'createRequire') && at(i - 1) === '[') {
      uncertain(t, 'computed loader property');
    }
    if (literal(t) && t.value && !/[\r\n\0]/.test(t.value)) {
      if (!strings.has(t.value)) {
        strings.add(t.value);
        report.references.push({ kind: 'string', value: t.value, line: t.line });
      }
    } else if ((t.type === 'template' || t.type === 'segment') && pathLike(t.value)) {
      uncertain(t, 'computed path string');
    }
    // A command may reach a shell through an alias or wrapper (`sh(...)`, zx's $`...`).
    // Re-read text with spaces as a command so the scripts it names stay protected.
    const text = t.value;
    if ((literal(t) || t.type === 'template' || t.type === 'segment') && text && /\s/.test(text) &&
        text.length <= maxCommandString && !commands.has(t.type + '\0' + text)) {
      commands.add(t.type + '\0' + text);
      const pending = commandRefs(text, t.line, report, undefined, 'heuristic');
      // `node ${script}`: the interpolation supplies the script that will run.
      if (pending && t.type === 'template') uncertain(t, 'computed command string');
    }
  }
}

function isHookFile(file) {
  const parts = file.split('/');
  const basename = parts.pop();
  return Boolean(basename && !basename.includes('.') && parts.some(dir => /^(?:\.husky|\.githooks|hooks)$/i.test(dir)));
}

// actions/github-script runs `with.script` as an async function body. Its require()
// resolves relative paths from the workspace root, not from the workflow file.
function embeddedJavascript(report) {
  return (code, firstLine) => {
    const inner = { references: [], exports: [], scripts: [], warnings: [], cli: false, shebang: false };
    javascriptRefs(code, inner, false);
    for (const ref of inner.references) {
      ref.line += firstLine - 1;
      ref.base = '.';
      report.references.push(ref);
    }
    for (const warning of inner.warnings) {
      report.warnings.push({ line: warning.line + firstLine - 1, reason: 'github-script: ' + warning.reason });
    }
  };
}

const isLintStagedConfig = name => /^\.lintstagedrc(?:\.json|\.ya?ml)?$/i.test(name);
const isRcConfig = name => /^\.[\w.-]*rc$/i.test(name);
// Every dotfile JS/TS file is configuration a tool loads by its name alone (.eslintrc.js, .pnpmfile.cjs,
// .release-it.cjs, .size-limit.cjs, .eleventy.js). Nothing imports them, yet they run, so they are roots.
const isDotCodeConfig = name => /^\.[^/]+\.[cm]?[jt]s$/i.test(name);
const isDotenv = name => /^\.env(?:\.[\w.-]+)?$|\.env$/i.test(name);

// options.hook: treat an extensionless file as a Git hook (core.hooksPath or .git/hooks).
function extractReferences(file, source, options = {}) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const report = { references: [], exports: [], scripts: [], warnings: [], cli: false, shebang: /^#![^\r\n]*(?:node|bun|tsx)\b/i.test(text) };
  const name = file.slice(file.lastIndexOf('/') + 1);
  if (isLintStagedConfig(name)) lintStagedRefs(file, text, report);
  else if (/\.json$/i.test(file)) jsonRefs(file, text, report);
  else if (/\.ya?ml$/i.test(file)) yamlRefs(text, report, /(?:^|\/)\.github\/workflows\//i.test(file), embeddedJavascript(report));
  else if (/(?:^|\/)(?:crontab|cron\.d\/[^/]+)$|\.cron$/i.test(file)) cronRefs(text, report);
  else if (/\.html?$/i.test(file)) htmlRefs(text, report);
  else if (/\.(?:sh|bash)$/i.test(file)) shellRefs(text, report);
  else if ((options.hook || isHookFile(file)) && !report.shebang) {
    if (text.startsWith('#!') && !/^#![^\r\n]*(?:\bsh|\bbash)\b/.test(text)) {
      report.warnings.push({ line: 1, reason: 'unsupported hook interpreter' });
    } else shellRefs(text, report);
  }
  else if (isRcConfig(name)) rcRefs(file, text, report);
  else if (isDotenv(name)) dotenvRefs(text, report);
  else javascriptRefs(text, report, /\.[jt]sx$/i.test(file));
  return report;
}

module.exports = { extractReferences, isHookFile, isLintStagedConfig, isRcConfig, isDotCodeConfig, isDotenv };
