'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const LIMITS = Object.freeze({
  maxSourceBytes: 1024 ** 2,
  maxFileBytes: 32 * 1024 ** 2,
  maxSnapshotBytes: 256 * 1024 ** 2,
  maxEntries: 50_000,
  maxDependencyEntries: 150_000,
  maxDependencyFileBytes: 512 * 1024 ** 2,
  maxDependencyBytes: 2 * 1024 ** 3,
  maxDepth: 100
});

function validateRelative(relative) {
  if (typeof relative !== 'string' || !relative || /[\\:*?"<>|\x00-\x1f\x7f]/u.test(relative)) {
    throw new Error('Invalid project-relative path');
  }
  for (const part of relative.split('/')) {
    // Include Win32 device names, NTFS alternate streams, trailing aliases and Git's DOS alias.
    if (!part || /[. ]$/u.test(part) || /^(?:\.git|git~1)$/iu.test(part) ||
        /^(?:aux|nul|prn|con|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?:[ .]|$)/iu.test(part)) {
      throw new Error('Unsafe project path component');
    }
  }
  return relative;
}

const sha256 = data => createHash('sha256').update(data).digest('hex');

function checkedDirectory(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.split(/[\\/]/u).includes('..')) {
    throw new Error('Expected an absolute directory without traversal');
  }
  const absolute = path.resolve(value);
  if (absolute === path.parse(absolute).root) throw new Error('A volume root is not a project');
  const canonical = fs.realpathSync.native(absolute);
  // Check every ancestor too. A link pointing at the same canonical spelling is still unsafe.
  for (let dir = absolute; ; dir = path.dirname(dir)) {
    const stat = fs.lstatSync(dir);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('Linked or invalid directory');
    if (dir === path.dirname(dir)) break;
  }
  if (path.relative(absolute, canonical) !== '') throw new Error('Redirected directory');
  return canonical;
}

function sameVersion(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mode === b.mode &&
    a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

const isDependency = relative => /(?:^|\/)node_modules(?:\/|$)/i.test(relative);

// npm's POSIX .bin shims may point to installed executables. Never open their targets
// via the link. Rebuild only a relative link to a regular file in the verified copy.
function dependencyBinTarget(root, relative) {
  if (!/(?:^|\/)node_modules\/\.bin\/[^/]+$/i.test(relative)) return null;
  const link = fs.readlinkSync(path.join(root, relative));
  if (path.isAbsolute(link) || path.win32.isAbsolute(link)) return null;
  const bin = path.posix.dirname(relative);
  const vendor = path.posix.dirname(bin);
  const portable = link.split(path.sep).join('/');
  const target = path.posix.join(bin, portable);
  if (!target.startsWith(vendor + '/') || path.posix.relative(bin, target) !== portable) return null;
  return validateRelative(target);
}

function inventory(value) {
  const root = checkedDirectory(value);
  const files = [];
  const directories = [];
  const issues = [];
  const pending = [''];
  const links = [];
  let projectCount = 0;
  let dependencyCount = 0;
  while (pending.length) {
    const parent = pending.pop();
    let handle;
    try {
      handle = fs.opendirSync(checkedDirectory(path.join(root, parent)));
      for (let entry; (entry = handle.readSync()) !== null;) {
        if (entry.name.toLowerCase() === '.git') continue;
        const relative = parent ? parent + '/' + entry.name : entry.name;
        const overLimit = isDependency(relative) ? ++dependencyCount > LIMITS.maxDependencyEntries : ++projectCount > LIMITS.maxEntries;
        if (overLimit) {
          issues.push({ path: relative, kind: 'limit' });
          return { root, files, directories, issues, links };
        }
        try {
          validateRelative(relative);
        } catch {
          issues.push({ path: relative, kind: 'unsafe-name' });
          continue;
        }
        let stat;
        try {
          stat = fs.lstatSync(path.join(root, relative));
        } catch {
          issues.push({ path: relative, kind: 'unreadable' });
          continue;
        }
        if (stat.isSymbolicLink()) {
          const target = dependencyBinTarget(root, relative);
          if (target) links.push({ path: relative, target });
          else issues.push({ path: relative, kind: 'symlink' });
        } else if (stat.isDirectory()) {
          if (relative.split('/').length > LIMITS.maxDepth) issues.push({ path: relative, kind: 'limit' });
          else {
            directories.push(relative);
            pending.push(relative);
          }
        } else if (!stat.isFile()) issues.push({ path: relative, kind: 'special' });
        else if (stat.nlink !== 1) issues.push({ path: relative, kind: 'hardlink' });
        else files.push({ path: relative, size: stat.size, mode: stat.mode, stat });
      }
    } catch {
      issues.push({ path: parent || '.', kind: 'unreadable' });
    } finally {
      if (handle) handle.closeSync();
    }
  }
  const regular = new Set(files.map(file => file.path));
  for (const link of links) {
    if (!regular.has(link.target)) issues.push({ path: link.path, kind: 'unsafe-bin-link' });
  }
  return { root, files, directories, issues, links };
}

function withCheckedFile(root, relative, maxBytes, read) {
  validateRelative(relative);
  const file = path.join(checkedDirectory(root), relative);
  checkedDirectory(path.dirname(file));
  const before = fs.lstatSync(file);
  if (!before.isFile() || before.nlink !== 1 || before.size > maxBytes ||
      path.relative(file, fs.realpathSync.native(file)) !== '') {
    throw new Error('Unsafe or oversized file: ' + relative);
  }
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || !sameVersion(before, opened)) {
      throw new Error('File changed before reading: ' + relative);
    }
    const result = read(fd, opened);
    checkedDirectory(path.dirname(file));
    if (!sameVersion(opened, fs.fstatSync(fd)) || !sameVersion(opened, fs.lstatSync(file))) {
      throw new Error('File changed while reading: ' + relative);
    }
    return result;
  } finally {
    fs.closeSync(fd);
  }
}

function readFileChecked(root, relative, maxBytes = LIMITS.maxSourceBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || maxBytes > LIMITS.maxFileBytes) {
    throw new Error('Invalid read limit');
  }
  return withCheckedFile(root, relative, maxBytes, (fd, opened) => {
    const data = Buffer.alloc(opened.size);
    for (let offset = 0; offset < data.length;) {
      const count = fs.readSync(fd, data, offset, data.length - offset, offset);
      if (!count) throw new Error('Short read: ' + relative);
      offset += count;
    }
    return data;
  });
}

// The first `length` bytes (or fewer) of a project file, with the same link and change checks.
function readFileHead(root, relative, length) {
  if (!Number.isSafeInteger(length) || length < 0) throw new Error('Invalid read length');
  return withCheckedFile(root, relative, LIMITS.maxFileBytes, (fd, opened) => {
    const data = Buffer.alloc(Math.min(length, opened.size));
    for (let offset = 0; offset < data.length;) {
      const count = fs.readSync(fd, data, offset, data.length - offset, offset);
      if (!count) throw new Error('Short read: ' + relative);
      offset += count;
    }
    return data;
  });
}

function contains(parent, child) {
  const rest = path.relative(parent, child);
  return rest === '' || (rest !== '..' && !rest.startsWith('..' + path.sep) && !path.isAbsolute(rest));
}

function completeInventory(root) {
  const result = inventory(root);
  if (result.issues.length) {
    const issue = result.issues[0];
    throw new Error('Incomplete snapshot (' + issue.kind + '): ' + issue.path);
  }
  let projectBytes = 0;
  let dependencyBytes = 0;
  for (const file of result.files) {
    const vendor = isDependency(file.path);
    if (vendor) dependencyBytes += file.size;
    else projectBytes += file.size;
    if (file.size > (vendor ? LIMITS.maxDependencyFileBytes : LIMITS.maxFileBytes) ||
        projectBytes > LIMITS.maxSnapshotBytes || dependencyBytes > LIMITS.maxDependencyBytes) {
      throw new Error('Snapshot exceeds byte limit: ' + file.path);
    }
  }
  return result;
}

// Caller owns a fresh private sibling directory and is responsible for removing it even on failure.
function copySnapshot(value, destination) {
  const root = checkedDirectory(value);
  const dest = checkedDirectory(destination);
  if (contains(root, dest) || contains(dest, root) || fs.readdirSync(dest).length) {
    throw new Error('Snapshot needs an empty, disjoint destination');
  }
  const before = completeInventory(root);
  for (const dir of before.directories) {
    fs.mkdirSync(path.join(dest, dir), { mode: 0o700 });
  }
  const chunk = Buffer.allocUnsafe(64 * 1024);
  for (const file of before.files) {
    const limit = isDependency(file.path) ? LIMITS.maxDependencyFileBytes : LIMITS.maxFileBytes;
    withCheckedFile(root, file.path, limit, (source, opened) => {
      if (!sameVersion(file.stat, opened)) throw new Error('Snapshot input changed: ' + file.path);
      const fd = fs.openSync(path.join(dest, file.path), 'wx', 0o600);
      try {
        for (let offset = 0; offset < opened.size;) {
          const count = fs.readSync(source, chunk, 0, Math.min(opened.size - offset, chunk.length), offset);
          if (!count) throw new Error('Short snapshot read: ' + file.path);
          fs.writeFileSync(fd, chunk.subarray(0, count));
          offset += count;
        }
        fs.fchmodSync(fd, file.mode & 0o777);
      } finally {
        fs.closeSync(fd);
      }
    });
  }
  for (const link of before.links) {
    const target = path.posix.relative(path.posix.dirname(link.path), link.target);
    fs.symlinkSync(target, path.join(dest, link.path), 'file');
  }
  assertSnapshotCurrent(before);
  return before;
}

function assertSnapshotCurrent(before) {
  const after = completeInventory(before.root);
  const versions = new Map(after.files.map(file => [file.path, file.stat]));
  const dirs = new Set(after.directories);
  const links = new Map(after.links.map(link => [link.path, link.target]));
  if (before.files.length !== versions.size || before.directories.length !== dirs.size ||
      before.links.length !== links.size || before.links.some(link => link.target !== links.get(link.path)) ||
      before.directories.some(dir => !dirs.has(dir)) ||
      before.files.some(file => !versions.has(file.path) || !sameVersion(file.stat, versions.get(file.path)))) {
    throw new Error('Project changed since the snapshot');
  }
}

// Git config values: quotes group text, backslash escapes, and an unquoted # or ; starts a comment.
function gitConfigValue(raw) {
  let value = '';
  let pending = '';
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[++i];
      const escaped = { n: '\n', t: '\t', b: '\b', '"': '"', '\\': '\\' }[next];
      if (escaped === undefined) return null;
      value += pending + escaped;
      pending = '';
    } else if (ch === '"') {
      value += pending;
      pending = '';
      quoted = !quoted;
    } else if (!quoted && (ch === '#' || ch === ';')) {
      break;
    } else if (!quoted && /\s/.test(ch)) {
      if (value) pending += ch;
    } else {
      value += pending + ch;
      pending = '';
    }
  }
  return quoted ? null : value;
}

// Read only what decides which hook programs Git runs: core.hooksPath and include directives.
function gitHooksPaths(text) {
  const values = [];
  const issues = [];
  const lines = text.split(/\r\n|[\r\n]/);
  let section = '';
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    let raw = lines[i];
    while (/(?:^|[^\\])(?:\\\\)*\\$/.test(raw) && i + 1 < lines.length) raw = raw.slice(0, -1) + lines[++i];
    let rest = raw.trim();
    if (!rest || rest[0] === '#' || rest[0] === ';') continue;
    if (rest[0] === '[') {
      const header = /^\[\s*([A-Za-z0-9.-]+)(?:\s+"(?:[^"\\\n]|\\.)*")?\s*\](.*)$/.exec(rest);
      if (!header) {
        issues.push({ line, reason: '해석할 수 없는 Git 설정 구역' });
        section = '';
        continue;
      }
      section = header[1].toLowerCase();
      if (section === 'include' || section === 'includeif') {
        issues.push({ line, reason: '따라가지 않은 Git 설정 include' });
      }
      rest = header[2].trim();
      if (!rest || rest[0] === '#' || rest[0] === ';') continue;
    }
    const entry = /^([A-Za-z][A-Za-z0-9-]*)\s*(?:=(.*))?$/.exec(rest);
    if (!entry) {
      issues.push({ line, reason: '해석할 수 없는 Git 설정 줄' });
      continue;
    }
    if (section === 'core' && entry[1].toLowerCase() === 'hookspath') {
      const value = gitConfigValue(entry[2] ?? '');
      if (value === null) issues.push({ line, reason: '해석할 수 없는 core.hooksPath' });
      else values.push({ value, line });
    }
  }
  return { values, issues };
}

// Git runs hooks from the worktree root. A relative hooksPath is relative to it.
function hooksPathTarget(root, value) {
  if (!value || value.startsWith('~') || /[\0:*?"<>|]/.test(value.replace(/^[a-z]:[\\/]/i, ''))) return null;
  let relative;
  if (path.isAbsolute(value) || path.win32.isAbsolute(value) || path.posix.isAbsolute(value)) {
    const rest = path.relative(root, path.resolve(value));
    if (rest === '..' || rest.startsWith('..' + path.sep) || path.isAbsolute(rest)) return null;
    relative = rest.split(path.sep).join('/') || '.';
  } else {
    relative = value.replaceAll('\\', '/');
  }
  relative = path.posix.normalize(relative).replace(/\/+$/, '') || '.';
  if (relative === '..' || relative.startsWith('../') || path.posix.isAbsolute(relative)) return null;
  const parts = relative.split('/');
  if (/^(?:\.git|git~1)$/i.test(parts[0])) return parts.length > 1 ? { git: parts.slice(1).join('/') } : null;
  return { project: relative };
}

const maxHookFiles = 256;

function readHookDirectory(metadata, directory, result) {
  const display = '.git/' + directory;
  let handle;
  try {
    validateRelative(directory);
    const absolute = path.join(metadata, directory);
    const stat = fs.lstatSync(absolute, { throwIfNoEntry: false });
    if (!stat) return;
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      result.issues.push({ path: display, reason: '링크이거나 폴더가 아닌 Git 훅 위치' });
      return;
    }
    handle = fs.opendirSync(checkedDirectory(absolute));
    for (let entry; (entry = handle.readSync()) !== null;) {
      if (/\.sample$/i.test(entry.name)) continue;
      const relative = directory + '/' + entry.name;
      if (result.hooks.length >= maxHookFiles) {
        result.issues.push({ path: display, reason: 'Git 훅 파일 수 한도' });
        return;
      }
      try {
        validateRelative(relative);
        const item = fs.lstatSync(path.join(metadata, relative));
        // Git runs regular files named after hooks; helper folders are reached only through them.
        if (item.isDirectory()) continue;
        if (!item.isFile()) throw new Error('링크 또는 특수 파일');
        result.hooks.push({ path: '.git/' + relative, data: readFileChecked(metadata, relative, LIMITS.maxSourceBytes) });
      } catch (error) {
        result.issues.push({ path: '.git/' + relative, reason: '읽지 못한 Git 훅: ' + error.message });
      }
    }
  } catch (error) {
    result.issues.push({ path: display, reason: '읽지 못한 Git 훅 위치: ' + error.message });
  } finally {
    if (handle) handle.closeSync();
  }
}

// The nearest ancestor's .git (directory or worktree file) as a root-relative path, or null.
// An ancestor that cannot be checked counts as one, so an unknown outer repository is never ignored.
function enclosingGit(root) {
  for (let dir = path.dirname(root); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, '.git');
    let found;
    try {
      found = Boolean(fs.lstatSync(candidate, { throwIfNoEntry: false }));
    } catch {
      found = true;
    }
    if (found) return path.relative(root, candidate).split(path.sep).join('/');
    if (dir === path.dirname(dir)) return null;
  }
}

// Local hooks run project scripts at commit or push time, which no verification command
// observes. Read .git/hooks and repository-local core.hooksPath without changing .git.
function gitHookSources(value) {
  const root = checkedDirectory(value);
  const result = { hooks: [], hookDirectories: [], issues: [] };
  const metadata = path.join(root, '.git');
  const stat = fs.lstatSync(metadata, { throwIfNoEntry: false });
  if (!stat) {
    // A subfolder of a repository: the outer repository's hooks, workflows and lint-staged may run
    // files here, and none of them is inside the scanned tree.
    const outer = enclosingGit(root);
    if (outer) result.issues.push({ path: outer, reason: '상위 폴더 저장소의 Git 훅과 워크플로를 확인하지 못함' });
    return result;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    result.issues.push({ path: '.git', reason: '저장소 밖에 있는 Git 메타데이터의 훅을 확인하지 못함' });
    return result;
  }
  const directories = new Set(['hooks']);
  for (const name of ['config', 'config.worktree']) {
    try {
      if (!fs.lstatSync(path.join(metadata, name), { throwIfNoEntry: false })) continue;
      const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileChecked(metadata, name, LIMITS.maxSourceBytes));
      const parsed = gitHooksPaths(text);
      for (const issue of parsed.issues) result.issues.push({ path: '.git/' + name, line: issue.line, reason: issue.reason });
      for (const { value: hooksPath, line } of parsed.values) {
        const target = hooksPathTarget(root, hooksPath);
        if (!target) result.issues.push({ path: '.git/' + name, line, reason: '저장소 밖이거나 해석할 수 없는 core.hooksPath' });
        else if (target.git) directories.add(target.git);
        else result.hookDirectories.push(target.project);
      }
    } catch (error) {
      result.issues.push({ path: '.git/' + name, reason: '읽지 못한 Git 설정: ' + error.message });
    }
  }
  for (const directory of directories) readHookDirectory(metadata, directory, result);
  return result;
}

module.exports = {
  LIMITS, validateRelative, sha256, inventory, readFileChecked, readFileHead, copySnapshot, assertSnapshotCurrent, gitHookSources,
};
