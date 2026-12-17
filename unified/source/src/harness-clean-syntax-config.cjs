'use strict';

const path = require('node:path').posix;

function pathLike(value) {
  return typeof value === 'string' && !/^[a-z]+:\/\//i.test(value) &&
    (/[\\/]/.test(value) || /\.(?:[cm]?[jt]sx?|json|ya?ml)$/i.test(value));
}

// `required` makes an unresolved configuration reference an uncertainty instead of a silent miss.
function recordPath(report, kind, value, line, script, required) {
  if (!value || /^[a-z]+:\/\//i.test(value)) return;
  const ref = { kind, value, line };
  if (script !== undefined) ref.script = script;
  if (/[*?$\x60\[]|%[^%]+%/.test(value)) {
    ref.kind = 'dynamic';
    ref.value = '';
  } else if (required && kind === 'config') {
    ref.required = true;
  }
  report.references.push(ref);
}

// Tokenize shell *arguments*, never evaluate them. Unsupported expansions lower confidence.
// Subshell and grouping parentheses separate commands just like `&&` or `;`.
function commandWords(command, line, report, quiet = false) {
  const words = [];
  let quote = '';
  let word = '';
  function finish() {
    if (word) words.push(word);
    word = '';
  }
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    // Expressions are interpolated before the shell sees their internal spaces.
    if (command.startsWith('${{', i)) {
      let inString = false;
      let end = i + 3;
      for (; end < command.length; end++) {
        if (command[end] === "'") {
          if (inString && command[end + 1] === "'") end++;
          else inString = !inString;
        } else if (!inString && command.startsWith('}}', end)) {
          end += 2;
          break;
        }
      }
      word += command.slice(i, end);
      i = end - 1;
      continue;
    }
    if (ch === '\\' && /["' \t\\()]/.test(command[i + 1] || '\0') && quote !== "'") {
      word += command[++i];
    } else if (quote) {
      if (ch === quote) quote = '';
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '\n' || ch === '\r') {
      // A multi-line script string runs one command per line.
      finish();
      words.push(';');
    } else if (/\s/.test(ch)) {
      finish();
    } else if ('&;|,()'.includes(ch)) {
      finish();
      words.push(ch);
    } else if (ch === '#' && !word) {
      while (i + 1 < command.length && command[i + 1] !== '\n' && command[i + 1] !== '\r') i++;
    } else {
      word += ch;
    }
  }
  finish();
  if (quote && !quiet) report.warnings.push({ line, reason: 'unclosed command quote' });
  return words;
}

function isInlineNodeOption(word) {
  return /^(?:--(?:eval|print)(?:=|$)|-[ep])/.test(word);
}

const executors = /^(?:node|tsx|ts-node|ts-node-esm|electron)(?:\.exe)?$/;
const managers = /^(?:npm|pnpm|yarn|bun)(?:\.cmd|\.exe)?$/;
// Words that keep the following word in command position.
const wrappers = new Set(['exec', 'env', 'time', 'nice', 'nohup', 'sudo', 'command', 'npx', 'pnpx', 'bunx', 'cross-env', 'dotenv', 'xvfb-run']);
// Package-manager subcommands that are not package scripts.
const managerBuiltins = new Set([
  'install', 'i', 'add', 'remove', 'rm', 'uninstall', 'ci', 'link', 'unlink', 'publish', 'pack', 'audit', 'outdated',
  'update', 'upgrade', 'up', 'why', 'init', 'create', 'config', 'cache', 'login', 'logout', 'info', 'list', 'ls',
  'dedupe', 'prune', 'rebuild', 'store', 'fetch', 'import', 'patch', 'setup',
]);
const nodeFileOptions = /^(?:-r|--require|--import|--loader|--experimental-loader|--env-file|--env-file-if-exists|-P|--project|--tsconfig)$/;
const nodeValueOptions = /^(?:-C|--conditions|--input-type|--test-reporter|--test-reporter-destination|--test-name-pattern|--test-skip-pattern|--test-concurrency|--watch-path|--inspect-port|--title|--max-old-space-size|--stack-size|--disable-warning)$/;

// Shells that run a command string given after a flag (`bash -c "node x.js"`, `cmd /c ...`,
// `pwsh -Command ...`). That string is read again as a command in the same mode.
const shells = {
  posix: {
    name: /^(?:.*[\\/])?(?:sh|bash|ash|dash|zsh|ksh)(?:\.exe)?$/i,
    command: /^-[a-zA-Z]*c[a-zA-Z]*$/, value: /^[-+][oO]$/, file: /^--(?:rcfile|init-file)$/,
  },
  cmd: { name: /^(?:.*[\\/])?cmd(?:\.exe)?$/i, command: /^\/[ck]$/i, option: /^\//, value: null, file: null },
  pwsh: {
    name: /^(?:.*[\\/])?(?:pwsh|powershell)(?:\.exe)?$/i,
    command: /^-(?:c|command)$/i, encoded: /^-(?:e|ec|enc|encodedcommand)$/i, script: /^-(?:f|file)$/i,
    value: /^-(?:executionpolicy|ep|ex|windowstyle|w|workingdirectory|wd|outputformat|of|o|inputformat|if|configurationname|config|version|v|psconsolefile|settingsfile|custompipename)$/i,
    file: null,
  },
};
const maxShellDepth = 4;

// mode 'strict': a real command context (package scripts, hooks, workflow run, cron, shell, child_process).
//   An executor's script argument must resolve.
// mode 'value': a configuration value that may or may not be a command. Only a path-shaped script
//   argument must resolve, so prose such as "node version" cannot veto a scan.
// mode 'heuristic': a JS string literal re-read as a possible command. It adds protection only.
// guessed: the text is a quoted argument that may be a command (`concurrently "node api"`), so loose
//   quoting inside it is not a warning.
// Returns whether the text ended while an executor or shell still waited for its script or command.
function commandRefs(command, line, report, script, mode = 'strict', depth = 0, guessed = false) {
  const heuristic = mode === 'heuristic';
  // Only a strict reading names a confirmed script file. A looser one protects what it names.
  const kind = script === undefined || mode !== 'strict' ? 'config' : 'script-file';
  const first = report.references.length;
  const words = commandWords(command, line, report, heuristic || guessed);
  let atCommand = true;
  let executor = '';
  let expect = '';
  let manager = '';
  let shell = '';
  let shellOperand = '';
  let nestedPending = false;
  const required = arg => !heuristic && (mode === 'strict' || pathLike(arg));
  function target(arg, computed) {
    if (computed) recordPath(report, 'dynamic', '*', line, script);
    else recordPath(report, kind, arg, line, script, required(arg));
  }
  // Read one quoted word again as a command line, within one shared depth budget.
  function nested(text, nestedMode, nestedGuess) {
    if (depth < maxShellDepth) {
      nestedPending = commandRefs(text, line, report, script, nestedMode, depth + 1, nestedGuess) || nestedPending;
    } else if (!heuristic) {
      report.warnings.push({ line, reason: 'nested shell command too deep' });
    }
  }
  for (const word of words) {
    if (/^[&;|,()]$/.test(word)) {
      atCommand = true;
      executor = '';
      expect = '';
      manager = '';
      shell = '';
      continue;
    }
    const equal = word.indexOf('=');
    const arg = equal === -1 ? word : word.slice(equal + 1);
    const computed = /[$\x60]|%[^%]+%/.test(word);
    if (expect === 'command') {
      expect = '';
      shell = '';
      if (/\s/.test(word)) {
        // One quoted word holds a whole command line: `sh -c "node a.js && node b.js"`.
        nested(word, mode, guessed);
        continue;
      }
      // `cmd /c node x.js`: the unquoted rest of the line is the command itself.
      atCommand = true;
    } else if (expect) {
      if (expect === 'file') target(word, computed);
      else if (computed && !heuristic) recordPath(report, 'dynamic', '*', line, script);
      expect = '';
      continue;
    }
    if (shell) {
      const rules = shells[shell];
      if (word.startsWith('-') || word.startsWith('+') || rules.option?.test(word)) {
        if (rules.command.test(word)) expect = 'command';
        else if (rules.encoded?.test(word)) {
          if (!heuristic) report.warnings.push({ line, reason: 'inline command code' });
          shell = '';
          expect = 'value';
        } else if (rules.script?.test(word)) {
          shell = '';
          expect = 'file';
        } else if (rules.file?.test(word)) expect = 'file';
        else if (rules.value?.test(word)) expect = 'value';
        else if (computed && !heuristic) recordPath(report, 'dynamic', '*', line, script);
        continue;
      }
      // `bash x.sh` and `pwsh x.ps1` run a script file; Windows PowerShell reads a command.
      const operand = shellOperand;
      shell = '';
      if (operand === 'script') {
        target(word, computed);
        continue;
      }
      if (operand === 'command') {
        // `powershell "node build"`: the quoted operand is the whole command line, as after -Command.
        if (/\s/.test(word)) {
          nested(word, mode, guessed);
          continue;
        }
        atCommand = true;
      }
    }
    if (executor) {
      if (word.startsWith('-')) {
        const option = equal === -1 ? word : word.slice(0, equal);
        if (isInlineNodeOption(word)) {
          if (!heuristic) report.warnings.push({ line, reason: 'inline command code' });
          executor = '';
          if (/^(?:--eval|--print|-[ep]+)$/.test(word)) expect = 'value';
        } else if (nodeFileOptions.test(option)) {
          if (equal === -1) expect = 'file';
          else target(arg, computed);
        } else if (nodeValueOptions.test(option)) {
          if (equal === -1) expect = 'value';
        } else if (computed && !heuristic) {
          recordPath(report, 'dynamic', '*', line, script);
        }
        continue;
      }
      if ((executor === 'tsx' && word === 'watch') || (executor === 'node' && word === 'inspect')) continue;
      target(word, computed);
      executor = '';
      continue;
    }
    if (!heuristic && computed) recordPath(report, 'dynamic', '*', line, script);
    if (manager && !word.startsWith('-')) {
      if (word === 'run' || word === 'run-script') {
        manager = 'run';
        continue;
      }
      if (/^(?:exec|dlx|x)$/.test(word) && manager !== 'run') {
        manager = '';
        atCommand = true;
        continue;
      }
      if (manager === 'bun' && pathLike(word)) target(word, computed);
      else if (!heuristic && (manager === 'run' || (manager !== 'npm' && !managerBuiltins.has(word)) ||
               (manager === 'npm' && /^(?:start|test|stop|restart)$/.test(word)))) {
        recordPath(report, 'script-call', word, line, script);
      }
      manager = '';
      continue;
    }
    if (manager === 'bun' && isInlineNodeOption(word)) {
      if (!heuristic) report.warnings.push({ line, reason: 'inline command code' });
      continue;
    }
    // A quoted word with spaces in a real command may be a command line or a spaced path this
    // reader cannot split. If it names nothing, that is an uncertainty, not a silent miss.
    if (pathLike(arg)) recordPath(report, kind, arg, line, script, mode === 'strict' && /\s/.test(arg));
    // Any other quoted word with spaces may be a command a tool runs (`concurrently "node api"`,
    // `nodemon --exec "node worker"`). Read it in value mode: it protects what it names, and prose
    // such as `git commit -m "node version bump"` cannot veto a scan.
    const quoted = /^[^\s=]*=/.test(word) ? arg : word;
    if (/\s/.test(quoted)) nested(quoted, heuristic ? 'heuristic' : 'value', true);
    if (atCommand) {
      if (/^[A-Za-z_]\w*=/.test(word) || wrappers.has(word)) continue;
      atCommand = false;
      if (executors.test(word)) executor = word.replace(/\.exe$/, '');
      else if (managers.test(word)) manager = word.split('.')[0];
      else {
        shell = Object.keys(shells).find(name => shells[name].name.test(word)) || '';
        shellOperand = shell === 'posix' || /^(?:.*[\\/])?pwsh(?:\.exe)?$/i.test(word) ? 'script'
          : shell === 'pwsh' ? 'command' : '';
      }
    }
  }
  // A guessed command protects what it names but never counts as a confirmed entry point.
  if (heuristic) for (let n = first; n < report.references.length; n++) report.references[n].weak = true;
  return Boolean(executor || shell || expect === 'file' || expect === 'command' || nestedPending);
}

function compilerPrefix(value, includePattern) {
  const name = value.replaceAll('\\', '/');
  if (!name || /^(?:\/|[a-z]:)|[!{}[\]$\0]/i.test(name) || name.split('/').includes('..')) return null;
  const wildcard = name.search(/[?*]/);
  if (wildcard === -1) return name;
  if (!includePattern) return null;
  const prefix = name.slice(0, wildcard);
  const slash = prefix.lastIndexOf('/');
  return slash === -1 ? '.' : prefix.slice(0, slash) || '.';
}

// JSON.parse validates the grammar. A second monotonic token pass preserves physical

// JSON.parse validates the grammar. A second monotonic token pass preserves physical
// source lines, repeated keys, and nested entry targets without recursing over user data.
// `lintStaged` reads a lint-staged map: keys are staged-file globs, values are commands.
function jsonRefs(file, text, report, { lintStaged = false } = {}) {
  let object;
  try {
    object = JSON.parse(text);
  } catch {
    report.warnings.push({ line: 1, reason: 'invalid JSON' });
    return;
  }
  const manifest = path.basename(file).toLowerCase() === 'package.json';
  if (manifest && (!object || typeof object !== 'object' || Array.isArray(object))) {
    report.warnings.push({ line: 1, reason: 'invalid package manifest' });
  }
  if (lintStaged && (!object || typeof object !== 'object' || Array.isArray(object))) {
    report.warnings.push({ line: 1, reason: 'invalid lint-staged configuration' });
    return;
  }
  const compiler = /^(?:tsconfig|jsconfig)(?:\..*)?\.json$/i.test(path.basename(file));
  if (compiler && object && typeof object === 'object') {
    const keys = ['include', 'files'].filter(key => Object.hasOwn(object, key));
    if (!object.extends && keys.length && keys.every(key => Array.isArray(object[key]) &&
        object[key].every(v => typeof v === 'string' && compilerPrefix(v, key === 'include') !== null))) {
      report.compilerRoots = [];
    } else if (object.extends || keys.length) {
      report.warnings.push({ line: 1, reason: 'inherited or unbounded compiler file selection' });
    }
    if (object.compilerOptions?.baseUrl !== undefined &&
        (typeof object.compilerOptions.baseUrl !== 'string' || compilerPrefix(object.compilerOptions.baseUrl, false) === null)) {
      report.warnings.push({ line: 1, reason: 'unbounded compiler baseUrl' });
    }
  }
  const entries = new Set(['bin', 'main', 'module', 'exports', 'imports', 'browser', 'types', 'typings']);
  const stack = [];
  let line = 1;
  let i = 0;
  while (i < text.length) {
    const ch = text[i++];
    const parent = stack.at(-1);
    if (ch === '\n' || (ch === '\r' && text[i] !== '\n')) line++;
    if (ch === '{' || ch === '[') {
      const group = stack.length === 1 ? parent.key : parent?.group;
      stack.push({ object: ch === '{', expectKey: ch === '{', key: '', group });
    } else if (ch === '}' || ch === ']') {
      stack.pop();
    } else if (ch === ',' && parent) {
      parent.expectKey = parent.object;
    } else if (ch === '"') {
      const start = i - 1;
      while (text[i] !== '"') {
        if (text[i++] === '\\') i++;
      }
      const value = JSON.parse(text.slice(start, ++i));
      const key = parent?.expectKey;
      if (key) {
        parent.key = value;
        parent.expectKey = false;
        if (value === 'paths' && parent.group === 'compilerOptions') {
          report.warnings.push({ line, reason: 'compiler path aliases' });
        }
        if (parent.group === 'scripts' && manifest) continue;
        // lint-staged keys select staged files. They never name a file to run.
        if (lintStaged || (manifest && parent.group === 'lint-staged')) continue;
      }
      if (lintStaged) {
        commandRefs(value, line, report, undefined, 'strict');
        continue;
      }
      const group = stack.length === 1 ? parent?.key : parent?.group;
      if (compiler) {
        if (group === 'exclude') continue;
        if (group === 'include' || group === 'files') {
          if (!key && report.compilerRoots) {
            const prefix = compilerPrefix(value, group === 'include');
            if (prefix !== null) report.compilerRoots.push({ value: prefix, line });
          }
          continue;
        }
        if (group === 'compilerOptions' && parent?.key === 'baseUrl' && !key) {
          const base = compilerPrefix(value, false);
          if (base !== null) report.compilerBaseUrl = { value: base, line };
          continue;
        }
      }
      if (manifest && group === 'scripts' && !key && stack.length === 2) {
        report.scripts.push({ name: parent.key, line });
        commandRefs(value, line, report, parent.key);
      } else if (manifest && !key && (/^(?:simple-git-hooks|husky|lefthook|lint-staged)$/.test(group) ||
                 /(?:^|[;&|]\s*)(?:node|tsx|ts-node|npm|pnpm|yarn|bun)\s/.test(value))) {
        const first = report.references.length;
        commandRefs(value, line, report);
        for (let n = first; n < report.references.length; n++) {
          if (report.references[n].kind === 'config') report.references[n].required = true;
        }
      } else if (manifest && group === 'directories' && parent?.key === 'bin' && !key) {
        recordPath(report, 'config', value, line);
      } else if (manifest && group === 'files' && !key) {
        recordPath(report, 'config', value, line);
      } else if (manifest && entries.has(group) && !key) {
        recordPath(report, 'entry', value, line);
      } else if (pathLike(value) || (!key && !manifest)) {
        recordPath(report, 'config', value, line);
        if (!key && /[\s=]/.test(value)) commandRefs(value, line, report, undefined, 'value');
      }
    }
  }
}

// Remove // and /* */ comments and trailing commas outside strings. Newlines are kept so
// every reference keeps its physical line.
function stripJsonComments(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      out += text.slice(start, i + 1);
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++;
      i--;
    } else if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const body = text.slice(i, end === -1 ? text.length : end + 2);
      out += body.replace(/[^\r\n]/g, ' ');
      i += body.length - 1;
    } else if (ch === ',') {
      const rest = /^[\s]*/.exec(text.slice(i + 1, i + 4097))[0];
      const next = text[i + 1 + rest.length];
      out += next === '}' || next === ']' ? ' ' : ',';
    } else {
      out += ch;
    }
  }
  return out;
}

// A YAML scalar may quote the entire shell command, whose arguments have
// their own quotes. Locate the YAML comment before removing that outer layer.
function stripYamlComment(value) {
  let quote = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (quote) {
      if (quote === '"' && ch === '\\') i++;
      else if (ch === quote) {
        if (quote === "'" && value[i + 1] === "'") i++;
        else quote = '';
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(value[i - 1]))) {
      return value.slice(0, i).trimEnd();
    }
  }
  return value;
}

// Column of a mapping key. A `- ` list marker belongs to the parent sequence.
function keyColumn(raw) {
  const match = /^(\s*)((?:-\s+)*)/.exec(raw);
  return match[1].length + match[2].length;
}

const blankOrComment = raw => /^\s*(?:#.*)?$/.test(raw);

// Line ranges [start, end) of steps that run actions/github-script. The `with.script`
// input of such a step is JavaScript, not a shell command.
function githubScriptSteps(lines) {
  const steps = [];
  for (let i = 0; i < lines.length; i++) {
    const uses = /^(\s*)(-\s+)?uses\s*:\s*["']?actions\/github-script@[^\s"'#]+["']?\s*(?:#.*)?$/i.exec(lines[i]);
    if (!uses) continue;
    const column = uses[1].length + (uses[2]?.length ?? 0);
    let start = -1;
    for (let j = i; j >= 0; j--) {
      if (blankOrComment(lines[j])) continue;
      const item = /^(\s*)(-\s+)/.exec(lines[j]);
      if (item && item[1].length + item[2].length === column) {
        start = j;
        break;
      }
      if (lines[j].search(/\S/) < column) break;
    }
    if (start === -1) continue;
    const dash = lines[start].search(/\S/);
    let end = start + 1;
    while (end < lines.length && (blankOrComment(lines[end]) || lines[end].search(/\S/) > dash)) end++;
    steps.push([start, end]);
  }
  return steps;
}

const githubScriptInputs = /^(?:github-token|debug|user-agent|previews|result-encoding|retries|retry-exempt-status-codes|base-url)$/;

function parentKey(lines, i) {
  const column = keyColumn(lines[i]);
  for (let j = i - 1; j >= 0; j--) {
    if (blankOrComment(lines[j]) || keyColumn(lines[j]) >= column) continue;
    return /^([\w.-]+)\s*:/.exec(lines[j].trim().replace(/^(?:-\s+)+/, ''))?.[1];
  }
  return undefined;
}

function yamlRefs(text, report, workflow, inlineScript) {
  let jobsIndent = -1;
  let strategyIndent = -1;
  let matrixIndent = -1;
  let runBlockIndent = -1;
  let setupStepIndent = -1;
  let withIndent = -1;
  const lines = text.split(/\r\n|[\r\n]/);
  const scriptSteps = githubScriptSteps(lines);
  const inScriptStep = i => scriptSteps.some(([start, end]) => i >= start && i < end);
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    const stripped = lines[i].trim().replace(/^-\s+/, '');
    if (!stripped || stripped.startsWith('#')) continue;
    const match = /^([\w.-]+)\s*:(?:\s+|$)/.exec(stripped);
    let value = stripYamlComment(match ? stripped.slice(match[0].length).trim() : stripped);
    // github-script's other inputs are tokens and client options, never programs or paths.
    if (githubScriptInputs.test(match?.[1] ?? '') && inScriptStep(i) && parentKey(lines, i) === 'with' &&
        !/^[|>]/.test(value)) continue;
    if (match?.[1] === 'script' && inlineScript && inScriptStep(i) && parentKey(lines, i) === 'with') {
      const raw = match ? stripped.slice(match[0].length).trim() : '';
      if (/^[|>][0-9+-]*(?:\s+#.*)?$/.test(raw)) {
        // Block scalar: every following line indented beyond the key is script source.
        const column = keyColumn(lines[i]);
        let end = i + 1;
        while (end < lines.length && (!lines[end].trim() || lines[end].search(/\S/) > column)) end++;
        while (end > i + 1 && !lines[end - 1].trim()) end--;
        const body = lines.slice(i + 1, end);
        const explicit = /^[|>][+-]?([1-9])/.exec(raw);
        const first = body.find(item => item.trim());
        const indent = explicit ? column + Number(explicit[1]) : first ? first.search(/\S/) : 0;
        if (raw[0] === '>') report.warnings.push({ line, reason: 'folded YAML scalar' });
        inlineScript(body.map(item => item.slice(Math.min(indent, item.search(/\S|$/)))).join('\n'), line + 1);
        i = end - 1;
        continue;
      }
      const quote = value[0];
      if (quote === "'" || quote === '"') {
        if (value.length < 2 || !value.endsWith(quote)) {
          report.warnings.push({ line, reason: 'multi-line quoted script' });
          continue;
        }
        value = value.slice(1, -1);
        if (quote === "'") value = value.replace(/''/g, "'");
        else if (/\\/.test(value)) {
          try {
            value = JSON.parse('"' + value + '"');
          } catch {
            report.warnings.push({ line, reason: 'encoded YAML double-quoted scalar' });
            continue;
          }
        }
      }
      if (value) inlineScript(value, line);
      continue;
    }
    if (workflow) {
      const indent = lines[i].search(/\S/);
      const key = match?.[1];
      if (indent > runBlockIndent && runBlockIndent >= 0) {
        commandRefs(lines[i].trim(), line, report, undefined, 'strict');
        continue;
      }
      if (indent <= runBlockIndent) runBlockIndent = -1;
      if (key === 'run' && /^\|[0-9+-]*$/.test(value)) {
        runBlockIndent = indent + (lines[i].trimStart().startsWith('- ') ? 2 : 0);
      }
      if (indent <= jobsIndent) jobsIndent = -1;
      if (indent <= strategyIndent) strategyIndent = -1;
      if (indent <= matrixIndent) matrixIndent = -1;
      if (indent <= withIndent) withIndent = -1;
      if (indent <= setupStepIndent) { setupStepIndent = -1; withIndent = -1; }
      if (indent === 0 && key === 'jobs' && !value) jobsIndent = indent;
      if (jobsIndent >= 0 && key === 'strategy' && !value) strategyIndent = indent;
      if (strategyIndent >= 0 && key === 'matrix' && !value) matrixIndent = indent;
      if (key === 'uses' && /^actions\/setup-node@[\w./-]+(?:\s+#.*)?$/i.test(value)) {
        setupStepIndent = lines[i].trimStart().startsWith('- ') ? indent : indent - 2;
      }
      if (key === 'with' && !value && setupStepIndent >= 0) withIndent = indent;
      // Only schema-known scalar metadata may bypass generic path extraction.
      // Any use of the same matrix value in run/uses/path still follows the normal rules.
      if (indent === 0 && key === 'on' && /^\[\s*[\w-]+(?:\s*,\s*[\w-]+)*\s*\](?:\s+#.*)?$/.test(value)) continue;
      if (matrixIndent >= 0 && /^(?:node|node-version|version)$/.test(key) &&
          /^\[[\s\d'".xX,]+\](?:\s+#.*)?$/.test(value)) continue;
      if (withIndent >= 0 && key === 'node-version' &&
          /^\$\{\{\s*matrix\.(?:node|node-version|version)\s*\}\}(?:\s+#.*)?$/.test(value)) continue;
    }
    if (!value) continue;
    if (/[\[\]{}]/.test(value)) report.warnings.push({ line, reason: 'YAML flow collection or interpolation' });
    if (/^[&*!]|^<<\s*:/.test(value) || /^<<\s*:/.test(stripped) || /\\(?:x|u|U)[0-9a-f]/i.test(value)) {
      report.warnings.push({ line, reason: 'indirect YAML scalar' });
    }
    if (/^[|>][0-9+-]*$/.test(value)) {
      // A folded scalar can concatenate pieces of a path across physical lines.
      if (value[0] === '>') report.warnings.push({ line, reason: 'folded YAML scalar' });
      continue;
    }
    const startQuote = value[0];
    if ((startQuote === "'" || startQuote === '"') && value.endsWith(startQuote)) {
      value = value.slice(1, -1);
      if (startQuote === "'") value = value.replace(/''/g, "'");
      else value = value.replace(/\\(.)/g, (escape, ch) => {
        if (ch === '"' || ch === '\\' || ch === '/' || ch === ' ') return ch;
        report.warnings.push({ line, reason: 'encoded YAML double-quoted scalar' });
        return escape;
      });
    }
    if (pathLike(value)) recordPath(report, 'config', value, line);
    if (match?.[1] === 'uses' && !value.startsWith('.') && value.includes('@')) continue;
    commandRefs(value, line, report, undefined, match?.[1] === 'run' ? 'strict' : 'value');
  }
}

function cronRefs(text, report) {
  const lines = text.split(/\r\n|[\r\n]/);
  for (let i = 0; i < lines.length; i++) {
    const value = lines[i].trim();
    if (!value || value.startsWith('#') || /^[A-Za-z_]\w*\s*=/.test(value)) continue;
    // Both user crontabs and system crontabs (which have an extra username) work:
    // commandRefs examines complete arguments without executing the command.
    const match = /^(?:@[\w-]+\s+|(?:\S+\s+){5})(.+)$/.exec(value);
    if (!match) {
      report.warnings.push({ line: i + 1, reason: 'unrecognized crontab entry' });
      continue;
    }
    // A system crontab names the account before the command.
    const user = /^([a-z_][\w.-]*)\s+((?:node|tsx|ts-node|electron|npm|pnpm|yarn|bun|npx|env|exec|cd|(?:\/(?:usr\/)?bin\/)?(?:sh|bash|ash|dash|zsh|ksh))(?:\s.*)?)$/.exec(match[1]);
    const command = user && !executors.test(user[1]) && !managers.test(user[1]) && !wrappers.has(user[1]) &&
      !shells.posix.name.test(user[1]) ? user[2] : match[1];
    commandRefs(command, i + 1, report, undefined, 'strict');
  }
}

function shellRefs(text, report) {
  const lines = text.split(/\r\n|[\r\n]/);
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    const value = lines[i].trim();
    if (!value || value.startsWith('#') || /^set\s+-[eufx]+(?:o\s+pipefail)?$/.test(value)) continue;
    if (!/^(?:exec\s+)?(?:node|npm|pnpm|yarn)(?:\s|$)/.test(value) || /[$\x60;&|<>(){}*?[\\]/.test(value)) {
      report.warnings.push({ line, reason: 'unsupported shell command or expansion' });
      continue;
    }
    const first = report.references.length;
    commandRefs(value, line, report);
    for (let n = first; n < report.references.length; n++) {
      if (report.references[n].kind === 'config') report.references[n].required = true;
    }
  }
}

function htmlRefs(text, report) {
  let i = 0;
  let line = 1;
  let scriptBody = false;
  function advance(to) {
    while (i < to) {
      if (text[i] === '\n' || (text[i] === '\r' && text[i + 1] !== '\n')) line++;
      i++;
    }
  }
  if (/\{\{|\$\{|<%|<\?/.test(text)) report.warnings.push({ line: 1, reason: 'HTML template syntax' });
  const tagName = /<\/?([a-z][\w:-]*)/iy;
  const attribute = /([^\s="'<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/y;
  while (i < text.length) {
    const start = text.indexOf('<', i);
    const end = start === -1 ? text.length : start;
    if (scriptBody && /\S/.test(text.slice(i, end))) report.warnings.push({ line, reason: 'inline HTML script' });
    advance(end);
    if (start === -1) break;
    if (text.startsWith('<!--', i)) {
      if (scriptBody) report.warnings.push({ line, reason: 'inline HTML script comment' });
      const close = text.indexOf('-->', i + 4);
      if (close === -1) report.warnings.push({ line, reason: 'unclosed HTML comment' });
      advance(close === -1 ? text.length : close + 3);
      continue;
    }
    if (text.startsWith('<!', i)) {
      const end = text.indexOf('>', i + 2);
      if (!/^<!doctype\s+html/i.test(text.slice(i, i + 18))) report.warnings.push({ line, reason: 'opaque HTML declaration' });
      advance(end === -1 ? text.length : end + 1);
      continue;
    }
    tagName.lastIndex = i;
    const tag = tagName.exec(text);
    if (!tag) {
      report.warnings.push({ line, reason: 'unrecognized HTML markup' });
      advance(i + 1);
      continue;
    }
    const name = tag[1].toLowerCase();
    const close = text[i + 1] === '/';
    if (scriptBody && !(close && name === 'script')) report.warnings.push({ line, reason: 'inline HTML script' });
    scriptBody = name === 'script' && !close;
    advance(tagName.lastIndex);
    let closed = false;
    while (i < text.length) {
      if (/\s/.test(text[i])) { advance(i + 1); continue; }
      if (text[i] === '>' || text.startsWith('/>', i)) {
        advance(i + (text[i] === '>' ? 1 : 2));
        closed = true;
        break;
      }
      attribute.lastIndex = i;
      const attr = attribute.exec(text);
      if (!attr) {
        report.warnings.push({ line, reason: 'unrecognized HTML attribute' });
        advance(i + 1);
        continue;
      }
      const key = attr[1].toLowerCase();
      const value = attr[2] ?? attr[3] ?? attr[4] ?? '';
      if (name === 'base' || key.startsWith('on') || key === 'srcdoc' || /^(?:javascript|data):/i.test(value)) {
        report.warnings.push({ line, reason: 'active or rebased HTML attribute' });
      } else if (/^(?:src|href|action|data|poster)$/.test(key) && value) {
        const script = name === 'script' && (key === 'src' || key === 'href');
        const url = value.split(/[?#]/, 1)[0];
        if (/%|&|^\s|^\//.test(url) || /^[\w+.-]+:/.test(url)) {
          if (script) report.warnings.push({ line, reason: 'external or encoded script URL' });
        } else if (url) {
          report.references.push({ kind: 'config', value: url, line, required: script });
        }
      }
      advance(attribute.lastIndex);
    }
    if (!closed) report.warnings.push({ line, reason: 'unclosed HTML tag' });
  }
  if (scriptBody) report.warnings.push({ line, reason: 'unclosed HTML script' });
}

// Block-mapping YAML without flow collections at the top level. This is the only YAML
// shape an rc file is accepted in; INI, shell and plain-scalar documents are not.
const yamlKey = String.raw`(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#\-?:[\]{},&*!|>%@\x60][^#]*?)\s*:`;
const yamlTopLine = new RegExp(String.raw`^(?:-(?:\s|$)|${yamlKey}(?:\s|$))`);
const yamlEntry = new RegExp(String.raw`^${yamlKey}(?:\s+(.*))?$`);

function yamlMappingDocument(text) {
  let seen = false;
  for (const raw of text.split(/\r\n|[\r\n]/)) {
    if (blankOrComment(raw) || /^(?:---|\.\.\.)\s*(?:#.*)?$/.test(raw)) continue;
    if (/^\s/.test(raw)) {
      if (!seen) return false;
      continue;
    }
    if (!yamlTopLine.test(raw)) return false;
    seen = true;
  }
  return true;
}

function unquoteYaml(value, line, report) {
  const quote = value[0];
  if ((quote !== "'" && quote !== '"') || value.length < 2 || !value.endsWith(quote)) return value;
  const inner = value.slice(1, -1);
  if (quote === "'") return inner.replace(/''/g, "'");
  try {
    return JSON.parse('"' + inner + '"');
  } catch {
    report.warnings.push({ line, reason: 'encoded YAML double-quoted scalar' });
    return inner;
  }
}

// lint-staged in JSON or YAML: `"<glob>": <command>` or a list of commands under the glob.
function lintStagedRefs(file, text, report) {
  const json = stripJsonComments(text);
  let isJson = true;
  try {
    JSON.parse(json);
  } catch {
    isJson = false;
  }
  if (isJson) return jsonRefs(file, json, report, { lintStaged: true });
  if (/\.json$/i.test(file) || !yamlMappingDocument(text)) {
    report.warnings.push({ line: 1, reason: 'unparsed lint-staged configuration' });
    return;
  }
  const lines = text.split(/\r\n|[\r\n]/);
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    const value = stripYamlComment(lines[i].trim());
    if (!value || /^(?:---|\.\.\.)$/.test(value)) continue;
    const item = /^-\s+(.*)$/.exec(value);
    const entry = item ? null : yamlEntry.exec(value);
    const command = item ? item[1] : entry ? entry[1] ?? '' : null;
    if (command === null) {
      report.warnings.push({ line, reason: 'unrecognized lint-staged entry' });
    } else if (/^[[{|>&*!]/.test(command)) {
      report.warnings.push({ line, reason: 'unsupported lint-staged value' });
    } else if (command) {
      commandRefs(unquoteYaml(command, line, report), line, report, undefined, 'strict');
    }
  }
}

// Extensionless .*rc files are JSON (optionally with comments) or block YAML. Anything
// else, including INI and shell rc files, stays an uncertainty.
function rcRefs(file, text, report) {
  if (!text.trim()) return;
  const json = stripJsonComments(text);
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    parsed = undefined;
  }
  if (parsed !== undefined) {
    if (!parsed || typeof parsed !== 'object') report.warnings.push({ line: 1, reason: 'unsupported rc value' });
    else jsonRefs(file, json, report);
    return;
  }
  if (yamlMappingDocument(text)) return yamlRefs(text, report, false);
  report.warnings.push({ line: 1, reason: 'unparsed rc configuration' });
}

// KEY=VALUE environment files. A value can still preload code through NODE_OPTIONS.
function dotenvRefs(text, report) {
  const lines = text.split(/\r\n|[\r\n]/);
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    const raw = lines[i].trim();
    if (!raw || raw.startsWith('#')) continue;
    const entry = /^(?:export\s+)?[A-Za-z_][\w.-]*\s*=\s*(.*)$/.exec(raw);
    if (!entry) {
      report.warnings.push({ line, reason: 'unrecognized environment entry' });
      continue;
    }
    let value = entry[1];
    const quote = value[0];
    if (quote === '"' || quote === "'" || quote === '\x60') {
      const close = value.indexOf(quote, 1);
      if (close === -1) {
        report.warnings.push({ line, reason: 'multi-line environment value' });
        continue;
      }
      value = value.slice(1, close);
    } else {
      value = value.replace(/\s+#.*$/, '');
    }
    if (!value) continue;
    if (pathLike(value)) recordPath(report, 'config', value, line);
    if (/[\s=]/.test(value)) commandRefs(value, line, report, undefined, 'value');
  }
}

module.exports = {
  pathLike, jsonRefs, yamlRefs, cronRefs, shellRefs, htmlRefs, commandRefs, isInlineNodeOption,
  rcRefs, lintStagedRefs, dotenvRefs,
};
