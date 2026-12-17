'use strict';

const path = require('node:path');
const { builtinModules } = require('node:module');
const { TextDecoder } = require('node:util');
const { inventory, readFileChecked, readFileHead, sha256, gitHookSources, LIMITS } = require('./harness-clean-fs.cjs');
const {
  extractReferences, isHookFile, isLintStagedConfig, isRcConfig, isDotCodeConfig, isDotenv,
} = require('./harness-clean-syntax.cjs');

const posix = path.posix;
const codeExtensions = ['.js', '.cjs', '.mjs', '.ts', '.cts', '.mts', '.jsx', '.tsx'];
const configExtensions = ['.json', '.yaml', '.yml'];
const moduleExtensions = [...codeExtensions, ...configExtensions];
// Static assets never execute or import another project file. Every other format the scanner
// cannot read (templates such as .mdx/.astro/.ejs, other languages, INI/TOML, editor workspaces,
// build files without an extension) is an uncertainty, so it can never hide a live reference.
const staticExtensions = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.ico', '.cur', '.icns', '.tif', '.tiff', '.heic', '.heif', '.svg', '.psd',
  '.mp3', '.wav', '.ogg', '.oga', '.flac', '.m4a', '.aac', '.opus', '.mid', '.midi', '.weba',
  '.mp4', '.webm', '.mov', '.avi', '.mkv', '.m4v', '.mpg', '.mpeg', '.ogv',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.css', '.scss', '.sass', '.less',
  '.md', '.markdown', '.txt', '.text', '.rst', '.adoc', '.csv', '.tsv', '.log',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.hwp', '.hwpx', '.rtf', '.odt',
  '.lock', '.lockb', '.map', '.snap', '.webmanifest', '.tsbuildinfo',
  '.zip', '.gz', '.tgz', '.tar', '.7z', '.bz2', '.xz', '.bin', '.dat', '.db', '.sqlite', '.sqlite3',
  '.pem', '.crt', '.cer',
]);
// Conventional document names count only without an extension: changelog-gen, license-check.py or
// contributors_sync.rb are programs that merely share the prefix.
const staticNames = /^(?:(?:license|licence|copying|notice|authors|contributors|changelog|changes|history|readme|codeowners|owners)(?:[-_][\w-]*)?|\.gitignore|\.gitattributes|\.gitkeep|\.gitmodules|\.keep|\.editorconfig|\.mailmap|\.npmignore|\.prettierignore|\.eslintignore|\.stylelintignore|\.dockerignore|\.vercelignore|\.gcloudignore|\.nvmrc|\.node-version|\.python-version|\.ruby-version|\.tool-versions|\.browserslistrc|\.ds_store)$/i;
const builtins = new Set(builtinModules);
const grade = { orphan: 0, 'test-only': 1, dynamic: 2, config: 3, reachable: 4 };
const maxEdges = 250000;

function addToIndex(index, key, item) {
  let list = index.get(key);
  if (!list) index.set(key, list = []);
  list.push(item);
}

function isVendor(name) {
  return /(?:^|\/)node_modules(?:\/|$)/i.test(name);
}

// 'extension': a harmless format. 'name': a conventional document name without an extension, which
// is static only after its first bytes show it is not a #! program. '': anything else.
function staticKind(name) {
  const base = posix.basename(name);
  const ext = posix.extname(base).toLowerCase();
  if (staticExtensions.has(ext)) return 'extension';
  return !ext && staticNames.test(base) ? 'name' : '';
}

function variants(name) {
  const suffix = posix.extname(name).toLowerCase();
  if (!suffix) return [name, ...moduleExtensions.map(ext => name + ext)];
  const equivalent = { '.js': ['.ts', '.tsx', '.jsx'], '.mjs': ['.mts'], '.cjs': ['.cts'] }[suffix];
  return equivalent ? [name, ...equivalent.map(ext => name.slice(0, -suffix.length) + ext)] : [name];
}

// A folder or a shared basename is one shared group node. Every reference to it adds one edge,
// so a common string such as 'src' cannot multiply into one edge per file per occurrence.
function resolver(files, group) {
  const exact = new Map();
  const byName = new Map();
  const directories = new Map();
  const byDirectoryName = new Map();
  for (const file of files) {
    if (isVendor(file.path)) continue;
    const name = file.path.toLowerCase();
    addToIndex(exact, name, file);
    addToIndex(byName, posix.basename(name), file);
    addToIndex(directories, '.', file);
    // Keep directory membership for literal paths used as discovery roots.
    for (let slash = name.indexOf('/'); slash !== -1; slash = name.indexOf('/', slash + 1)) {
      const directory = name.slice(0, slash);
      addToIndex(directories, directory, file);
      addToIndex(byDirectoryName, posix.basename(directory), file);
    }
  }
  function fan(matches, key, entries) {
    if (!entries?.length) return;
    if (entries.length === 1) matches.add(entries[0]);
    else matches.add(group(key, entries));
  }
  // TypeScript compilation roots: the file itself or every member of a bounded folder.
  function compilerMembers(owner, value) {
    const name = value.replaceAll('\\', '/').toLowerCase();
    if (path.win32.isAbsolute(name) || posix.isAbsolute(name)) return [];
    const local = posix.join(posix.dirname(owner), name).replace(/\/$/, '').toLowerCase();
    if (local === '..' || local.startsWith('../')) return [];
    return [...(exact.get(local) || []), ...(directories.get(local) || [])];
  }
  function resolve(owner, value, kind, base) {
    const matches = new Set();
    if (!value || value.includes('\0')) return matches;
    const name = value.replaceAll('\\', '/').toLowerCase();
    // '.', './', '..' name the current or parent folder, never a particular file.
    const selfDirectory = /^(?:\.{1,2}(?:\/+|$))+$/.test(name);
    if (selfDirectory && kind === 'string') return matches;
    const include = entries => { if (entries) for (const file of entries) matches.add(file); };
    const local = posix.join(base ?? posix.dirname(owner), name).replace(/\/$/, '').toLowerCase();
    const roots = new Set([local]);
    if (kind !== 'module') roots.add(posix.normalize(name).replace(/\/$/, ''));
    if (!path.win32.isAbsolute(name) && !posix.isAbsolute(name)) {
      for (const root of roots) {
        if (root === '..' || root.startsWith('../')) continue;
        for (const candidate of variants(root)) include(exact.get(candidate));
        for (const candidate of variants(posix.join(root, 'index'))) include(exact.get(candidate));
        if (kind === 'config' || kind === 'string' || kind === 'script-file') {
          // `node .` runs the package in that folder. The project root never becomes one target.
          if (selfDirectory || root === '.') include(exact.get(posix.join(root, 'package.json')));
          else fan(matches, root + '/', directories.get(root));
        }
      }
    }
    // A script's cwd or a path assembled with path.join may differ from its owner's folder.
    if (kind !== 'module' && kind !== 'entry' && !selfDirectory) {
      const leaf = posix.basename(name);
      for (const candidate of variants(leaf)) fan(matches, '**/' + candidate, byName.get(candidate));
      fan(matches, '**/' + leaf + '/', byDirectoryName.get(leaf));
    }
    return matches;
  }
  return { resolve, compilerMembers };
}

function conventionalRoot(name) {
  if (/(?:^|\/)(?:tests?|__tests__|__mocks__)(?:\/|$)|(?:^|\/|\.)(?:spec|test)\.[^/]+$/i.test(name)) return 'test-only';
  const stem = posix.basename(name, posix.extname(name));
  // Node's default discovery also recognizes test-* and *[._-]test. Keep test_ aliases conservatively.
  if (/^test[-_]|[._-]test$/i.test(stem)) return 'test-only';
  if (/(?:^|\/)(?:bin|cli)\//i.test(name) || /^(?:src\/)?(?:index|main|cli|server|app)\.[^/]+$/i.test(name)) return 'reachable';
  if (/(?:^|[./-])(?:config|rc)(?:[./-]|$)|(?:^|\/)(?:gulpfile|gruntfile|jest\.setup|webpack\.[^/]+)\./i.test(name) ||
      isDotCodeConfig(posix.basename(name))) return 'config';
  return null;
}

// options.gitRoot: folder whose .git supplies local hooks (the original project when scanning a copy).
function scanProject(root, { entryPoints = [], gitRoot } = {}) {
  if (!Array.isArray(entryPoints)) throw new TypeError('entryPoints must be an array');
  const snapshot = inventory(root);
  const issues = [...snapshot.issues];
  const unknowns = [];
  const unknownKeys = new Set();
  const graph = { fileEdges: [], exportEdges: [], scriptEdges: [], exports: [], scripts: [] };
  const recorded = new Set();
  const byPath = new Map();
  const scripts = new Map();
  const scriptsByName = new Map();
  const workspacePackages = new Map();
  const packageDirectories = new Set(['.']);
  const nextDirectories = new Set();
  const external = new Set(builtins);
  const pending = [];
  const queue = [];
  let hasEntry = false;
  let bytesRead = 0;
  let edgeCount = 0;

  function uncertain(source, line, reason) {
    const key = source + '\0' + line + '\0' + reason;
    if (unknownKeys.has(key)) return;
    unknownKeys.add(key);
    unknowns.push({ path: source, line, reason });
  }
  for (const issue of snapshot.issues) {
    if (issue.kind === 'limit' || !isVendor(issue.path)) uncertain(issue.path, 1, '불완전한 파일 목록: ' + issue.kind);
  }
  const git = gitHookSources(gitRoot ?? snapshot.root);
  for (const issue of git.issues) uncertain(issue.path, issue.line || 1, issue.reason);
  const hookDirectories = new Set(git.hookDirectories.map(directory => directory.toLowerCase()));

  function mark(node, category, proof) {
    if (grade[category] <= grade[node.category]) return;
    node.category = category;
    node.proof = proof;
    queue.push({ node, category });
  }
  function countEdge() {
    if (++edgeCount > maxEdges) throw new RangeError('정적 참조 한도를 초과했습니다.');
  }
  // One traversal edge per source, target and propagation rule.
  function edge(source, target, kind, line, location) {
    const rule = kind === 'string' || kind === 'config' ? 1 : 2;
    const seen = source.seen ??= new Map();
    const mask = seen.get(target) || 0;
    if (mask & rule) return;
    seen.set(target, mask | rule);
    countEdge();
    source.next.push({ target, proof: { path: location, line, reason: kind }, kind });
  }
  function once(key) {
    if (recorded.has(key)) return false;
    recorded.add(key);
    return true;
  }
  function scriptKey(file, name) { return file + '\0' + name; }

  for (const item of snapshot.files) {
    const name = item.path;
    const base = posix.basename(name);
    const ext = posix.extname(name).toLowerCase();
    const isCode = codeExtensions.includes(ext);
    const isCron = /(?:^|\/)(?:crontab|cron\.d\/[^/]+)$|\.cron$/i.test(name);
    const hook = !ext && !base.includes('.') && (isHookFile(name) || hookDirectories.has(posix.dirname(name).toLowerCase()));
    const file = { path: name, isCode, next: [], category: 'orphan', sha256: null, excluded: null };
    byPath.set(name, file);
    if (isVendor(name)) {
      file.excluded = '외부 의존성 폴더';
      continue;
    }
    const staticBy = staticKind(name);
    let isStatic = Boolean(staticBy);
    if (staticBy === 'name') {
      // A #! file named like a document is a program. It takes the extensionless program path below,
      // and an unreadable head falls through to the normal read, which reports the file as uncertain.
      try {
        isStatic = !/^(?:\xef\xbb\xbf)?#!/.test(readFileHead(snapshot.root, name, 5).toString('latin1'));
      } catch {
        isStatic = false;
      }
    }
    const isConfig = configExtensions.includes(ext) || isCron || hook || /\.(?:html?|sh|bash)$/i.test(name) ||
      isLintStagedConfig(base) || (!isStatic && (isRcConfig(base) || isDotenv(base)));
    if (!isCode && !isConfig && isStatic) {
      file.excluded = '실행하거나 불러오지 않는 정적 자산';
      continue;
    }
    if (ext && !isCode && !isConfig) {
      file.excluded = '분석하지 않는 형식의 파일';
      uncertain(name, 1, '해석하지 않는 형식이라 참조를 확인하지 못함');
      continue;
    }
    // Dependency lockfiles describe external packages; treating them as project scripts creates false edges.
    if (/(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml)$/i.test(name)) {
      file.excluded = '패키지 잠금 파일';
      continue;
    }
    try {
      if (item.size > LIMITS.maxSourceBytes || bytesRead + item.size > LIMITS.maxSnapshotBytes) {
        throw new RangeError('분석 크기 한도');
      }
      const data = readFileChecked(snapshot.root, name, LIMITS.maxSourceBytes);
      bytesRead += data.length;
      if (!ext && !isConfig && !/^#![^\r\n]*(?:node|bun|tsx)\b/i.test(data.subarray(0, 512).toString('utf8'))) {
        // Makefile, Jenkinsfile, Dockerfile, shell launchers and other extensionless programs.
        file.excluded = '분석하지 않는 확장자 없는 파일';
        uncertain(name, 1, '확장자 없는 실행 파일 또는 설정');
        continue;
      }
      if (!ext && !isConfig) file.isCode = true;
      if (data.includes(0)) throw new Error('바이너리 원천');
      const content = new TextDecoder('utf-8', { fatal: true }).decode(data);
      const facts = extractReferences(name, content, { hook });
      if (!ext && facts.shebang) file.isCode = true;
      file.sha256 = sha256(data);
      pending.push({ file, facts });
      for (const warning of facts.warnings) uncertain(name, warning.line, warning.reason);
      if (/^next\.config\.[cm]?[jt]s$/i.test(base)) {
        nextDirectories.add(posix.dirname(name));
        packageDirectories.add(posix.dirname(name));
      }
      if (base.toLowerCase() === 'package.json') {
        packageDirectories.add(posix.dirname(name));
        const pkg = JSON.parse(content);
        for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
          for (const [dependency, version] of Object.entries(pkg?.[section] || {})) {
            external.add(dependency);
            if (dependency === 'next') nextDirectories.add(posix.dirname(name));
            if (typeof version === 'string' && /^(?:file:|link:|[.]{1,2}[\\/])/.test(version)) {
              uncertain(name, 1, '로컬 경로로 설치하는 패키지: ' + dependency);
            }
          }
        }
        if (typeof pkg?.name === 'string') addToIndex(workspacePackages, pkg.name, file);
      }
      if (isConfig) mark(file, 'config', { path: name, line: 1, reason: hook ? 'Git 훅' : '설정 파일' });
      if (/\.d\.[cm]?ts$/i.test(name)) mark(file, 'config', { path: name, line: 1, reason: '타입스크립트 전역 선언 파일' });
      if (file.isCode) {
        const category = facts.shebang || facts.cli ? 'reachable' : conventionalRoot(name);
        if (category) {
          mark(file, category, { path: name, line: facts.cliLine || 1, reason: facts.shebang || facts.cli ? 'CLI 진입점' : '파일 위치와 이름' });
          if (category === 'reachable') hasEntry = true;
        }
      }
      for (const { name: script, line } of facts.scripts) {
        const node = { path: name, script, line, category: 'orphan', next: [] };
        scripts.set(scriptKey(name, script), node);
        addToIndex(scriptsByName, script, node);
        const kind = /^(?:pre|post)?(?:test|spec)(?:$|[:-])/.test(script) ? 'test-only' : 'config';
        mark(node, kind, { path: name, line, reason: 'package.json scripts.' + script });
      }
    } catch (error) {
      file.excluded = error.message;
      uncertain(name, 1, '원천을 분석하지 못함: ' + error.message);
    }
  }

  // Hooks inside .git are not project files and never candidates, but what they run is protected.
  for (const hook of git.hooks) {
    const node = { path: hook.path, isCode: false, next: [], category: 'orphan', sha256: null, excluded: null, virtual: true };
    try {
      if (hook.data.includes(0)) throw new Error('바이너리 Git 훅');
      const content = new TextDecoder('utf-8', { fatal: true }).decode(hook.data);
      const facts = extractReferences(hook.path, content, { hook: !codeExtensions.includes(posix.extname(hook.path).toLowerCase()) });
      for (const warning of facts.warnings) uncertain(hook.path, warning.line, warning.reason);
      pending.push({ file: node, facts });
      mark(node, 'config', { path: hook.path, line: 1, reason: 'Git 로컬 훅' });
    } catch (error) {
      uncertain(hook.path, 1, '원천을 분석하지 못함: ' + error.message);
    }
  }

  for (const entry of entryPoints) {
    const file = byPath.get(entry);
    if (!file?.isCode || file.excluded || !file.sha256) {
      throw new Error('읽을 수 있는 프로젝트 원천 파일을 진입점으로 지정하세요: ' + String(entry));
    }
    hasEntry = true;
    mark(file, 'reachable', { path: entry, line: 1, reason: '지정한 진입점' });
  }
  const groups = new Map();
  function group(key, members) {
    let node = groups.get(key);
    if (node) return node;
    node = {
      path: key, group: true, next: [], category: 'orphan',
      isCode: members.some(member => member.isCode && !member.excluded),
      excluded: members.some(member => member.excluded) ? '분석하지 않은 파일을 포함한 묶음' : null,
    };
    for (const member of members) {
      countEdge();
      node.next.push({ target: member, proof: null, kind: 'member' });
    }
    groups.set(key, node);
    return node;
  }
  const { resolve: resolveRaw, compilerMembers } = resolver(byPath.values(), group);
  const resolved = new Map();
  function resolve(owner, value, kind, base) {
    const key = kind + '\0' + (base ?? posix.dirname(owner)) + '\0' + value;
    let targets = resolved.get(key);
    if (!targets) resolved.set(key, targets = resolveRaw(owner, value, kind, base));
    return targets;
  }
  const publicModules = new Set();
  const consumerRecords = [];
  const aliases = new Map();
  const aliasRoots = new Set();
  for (const { file, facts } of pending) {
    const base = facts.compilerBaseUrl;
    if (!base) continue;
    const directory = posix.join(posix.dirname(file.path), base.value).replace(/\/$/, '').toLowerCase();
    if (aliasRoots.has(directory)) continue;
    aliasRoots.add(directory);
    const prefix = directory === '.' ? '' : directory + '/';
    for (const member of compilerMembers(file.path, base.value)) {
      if (!member.isCode || !member.path.toLowerCase().startsWith(prefix)) continue;
      countEdge();
      addToIndex(aliases, member.path.slice(prefix.length).toLowerCase(), member);
    }
  }
  for (const { file, facts } of pending) {
    if (file.isCode) {
      // Look for framework conventions relative to this package, including workspace packages.
      let base = posix.dirname(file.path);
      while (!packageDirectories.has(base)) base = posix.dirname(base);
      const relative = base === '.' ? file.path : file.path.slice(base.length + 1);
      const pages = /^(?:src\/)?pages\//i.test(relative);
      const app = /^(?:src\/)?app\//i.test(relative) &&
        /^(?:page|layout|route|default|template|loading|error|global-error|not-found|global-not-found|forbidden|unauthorized|robots|sitemap|manifest|icon|apple-icon|opengraph-image|twitter-image)\./i.test(posix.basename(relative));
      const nextEntry = nextDirectories.has(base) &&
        /^(?:src\/)?(?:middleware|proxy|instrumentation(?:-client)?|mdx-components)\.[^/]+$/i.test(relative);
      if (pages || app || nextEntry) {
        mark(file, 'reachable', { path: file.path, line: 1, reason: 'Next.js 파일 기반 진입점' });
        hasEntry = true;
      }
    }
    // TypeScript discovers compilation units implicitly (including allowJs projects).
    if (!file.virtual && /^(?:tsconfig|jsconfig)(?:\..+)?\.json$/i.test(posix.basename(file.path))) {
      // The resolver's directory index handles nested configs without rescanning the project.
      for (const input of facts.compilerRoots ?? [{ value: '.', line: 1 }]) {
        const members = compilerMembers(file.path, input.value).filter(member => member.isCode);
        if (!members.length) continue;
        const key = 'tsconfig:' + posix.join(posix.dirname(file.path), input.value).toLowerCase();
        mark(group(key, members), 'config', { path: file.path, line: input.line, reason: '컴파일 대상에 포함될 수 있음' });
      }
    }
    // A workspace package can export index.js by Node convention without any manifest entry field.
    if (!file.virtual && posix.basename(file.path).toLowerCase() === 'package.json') {
      for (const target of resolve(file.path, './index', 'module')) {
        if (!target.isCode) continue;
        hasEntry = true;
        publicModules.add(target.path);
        mark(target, 'reachable', { path: file.path, line: 1, reason: '패키지 기본 index 진입점' });
      }
    }
    for (const ref of facts.references) {
      const { kind, value, line } = ref;
      const owner = file.path;
      const source = ref.script == null ? file : scripts.get(scriptKey(owner, ref.script));
      if (!source) {
        uncertain(owner, line, '해석할 수 없는 스크립트 소유자');
        continue;
      }
      if (kind === 'dynamic') {
        // A computed suffix can itself contain a parent path. A literal prefix is not a containment guarantee.
        uncertain(owner, line, '실행 시 결정되는 참조' + (value ? ' (' + value + ')' : ''));
        continue;
      }
      if (kind === 'script-call') {
        const local = scripts.get(scriptKey(owner, value));
        const targets = local ? [local] : scriptsByName.get(value) || [];
        for (const target of targets) {
          edge(source, target, kind, line, owner);
          if (once('s\0' + owner + '\0' + (ref.script ?? '') + '\0' + target.path + '\0' + value)) {
            graph.scriptEdges.push({ from: owner, fromScript: ref.script ?? null, to: target.path, toScript: value, line });
          }
        }
        if (!targets.length) uncertain(owner, line, '호출된 스크립트 없음: ' + value);
        continue;
      }
      let targets;
      if (kind === 'module' && !/^[./\\]|^[a-z]:/i.test(value)) {
        const packageName = value.startsWith('@') ? value.split('/', 2).join('/') : value.split('/', 1)[0];
        const localPackages = workspacePackages.get(packageName);
        const alias = value.toLowerCase();
        targets = new Set();
        for (const key of [...variants(alias), ...variants(posix.join(alias, 'index'))]) {
          for (const candidate of aliases.get(key) || []) targets.add(candidate);
        }
        if (!localPackages && !targets.size) {
          if (!value.startsWith('node:') && !external.has(packageName) && !builtins.has(value)) {
            uncertain(owner, line, '외부 패키지 또는 프로젝트 별칭: ' + value);
          }
          continue;
        }
        const subpath = value.slice(packageName.length + 1);
        for (const manifest of localPackages || []) {
          // Package entry and export-map targets are also rooted independently.
          targets.add(manifest);
          const relative = './' + (subpath || 'index');
          const matches = resolve(manifest.path, relative, kind);
          if (subpath && !matches.size) {
            uncertain(owner, line, '워크스페이스 하위 경로의 실제 대상을 확정하지 못함: ' + value);
          }
          for (const match of matches) targets.add(match);
        }
      } else {
        targets = resolve(owner, value, kind, ref.base);
      }
      if (!targets.size && (ref.required || kind === 'module' || kind === 'entry' || kind === 'script-file')) {
        uncertain(owner, line, '대상을 해석하지 못한 참조: ' + value);
      }
      for (const target of targets) {
        edge(source, target, kind, line, owner);
        if (once('f\0' + owner + '\0' + target.path + '\0' + kind)) {
          graph.fileEdges.push({ from: owner, to: target.path, line, kind });
        }
        if (kind === 'script-file' && once('x\0' + owner + '\0' + (ref.script ?? '') + '\0' + target.path)) {
          graph.scriptEdges.push({ from: owner, fromScript: ref.script ?? null, to: target.path, toScript: null, line });
        }
        if (kind === 'entry') {
          mark(target, 'reachable', { path: owner, line, reason: '패키지 진입점' });
          if (target.isCode && !target.excluded) hasEntry = true;
          publicModules.add(target.path);
        }
        if (kind === 'string' || kind === 'config') {
          mark(target, 'config', { path: owner, line, reason: '설정 또는 문자열 경로' });
        }
        if ((kind === 'script-file' || kind === 'config') && target.isCode && !ref.weak) hasEntry = true;
        if (target.excluded && (kind === 'module' || kind === 'entry' || kind === 'script-file' ||
            (kind === 'config' && ref.required && !isVendor(target.path)))) {
          uncertain(owner, line, '실행 참조가 분석되지 않은 파일을 가리킴: ' + target.path);
        }
        if (kind === 'module') {
          for (const name of ref.names || ['*']) {
            if (!once('e\0' + owner + '\0' + target.path + '\0' + name)) continue;
            countEdge();
            graph.exportEdges.push({ from: owner, to: target.path, name, line });
            consumerRecords.push({ file, path: target.path, name });
          }
        }
      }
    }
  }
  if (!hasEntry) uncertain('.', 1, '실행 진입점을 확인하지 못함');

  for (let i = 0; i < queue.length; i++) {
    const { node, category } = queue[i];
    if (node.category !== category) continue;
    for (const { target, proof, kind } of node.next) {
      const nextCategory = kind === 'string' || kind === 'config' ? 'config' : category;
      // Members of a folder or name group carry the evidence of the reference to the group.
      mark(target, nextCategory, node.group ? node.proof : proof);
    }
  }
  if (unknowns.length) {
    for (const file of byPath.values()) {
      if (file.isCode && !file.excluded && grade[file.category] < grade.dynamic) {
        file.category = 'dynamic';
        file.proof = unknowns[0];
      }
    }
  }

  const used = new Map();
  for (const consumer of consumerRecords) {
    if (consumer.file.category === 'orphan') continue;
    let names = used.get(consumer.path);
    if (!names) used.set(consumer.path, names = new Set());
    names.add(consumer.name);
  }
  for (const { file, facts } of pending) {
    if (file.virtual) continue;
    const names = used.get(file.path);
    for (const { name, line } of facts.exports) {
      const observed = publicModules.has(file.path) || Boolean(names && (names.has(name) || names.has('*')));
      graph.exports.push({ path: file.path, name, line, category: file.category, observed });
    }
  }
  for (const script of scripts.values()) {
    graph.scripts.push({ path: script.path, name: script.script, line: script.line, category: script.category });
  }
  const files = Array.from(byPath.values(), file => ({
    path: file.path,
    sha256: file.sha256,
    category: file.excluded ? 'protected' : file.category,
    evidence: [file.excluded
      ? { path: file.path, line: 1, reason: file.excluded }
      : file.proof || { path: file.path, line: 1, reason: '확인한 진입점과 보호 경로에서 도달하지 않음' }],
  }));
  return { files, graph, issues, uncertainties: unknowns };
}

module.exports = { scanProject };
