'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { readFileChecked, LIMITS } = require('./harness-clean-fs.cjs');
const { installedCommand, stageEnvironment, toolPath } = require('./harness-clean-verify-command.cjs');

// Never pass the original repository or its config, hooks or filters to Git.
function readProjectIndex(root) {
  const metadata = path.join(root, '.git');
  const stat = fs.lstatSync(metadata, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Verification needs a self-contained Git directory');
  if (!fs.lstatSync(path.join(metadata, 'index'), { throwIfNoEntry: false })) return null;
  return readFileChecked(metadata, 'index', LIMITS.maxFileBytes);
}

function objectFormat(index) {
  if (index.toString('ascii', 0, 4) !== 'DIRC') throw new Error('Invalid Git index');
  for (const format of ['sha1', 'sha256']) {
    const size = format === 'sha1' ? 20 : 32;
    const actual = createHash(format).update(index.subarray(0, -size)).digest();
    if (actual.equals(index.subarray(-size))) return format;
  }
  throw new Error('Unsupported or incomplete Git index checksum');
}

function blobId(format, bytes) {
  return createHash(format).update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}

function canonicalBytes(file, oid, format) {
  if (blobId(format, file.bytes) === oid) return file.bytes;
  const text = file.bytes.toString('utf8');
  const ident = text.replace(/\$Id: [0-9a-f]{40}(?:[0-9a-f]{24})? \$/g, '$Id$');
  for (const normalized of [text.replaceAll('\r\n', '\n'), ident, ident.replaceAll('\r\n', '\n')]) {
    const candidate = Buffer.from(normalized);
    if (blobId(format, candidate) === oid) return candidate;
  }
  // Do not issue an index patch that could discard staged or unstaged changes.
  throw new Error('Git index differs from the approved bytes or uses an unsupported filter: ' + file.path);
}

function checkRepositoryBoundary(root, files) {
  const checked = new Set();
  for (const file of files) {
    let directory = path.dirname(path.join(root, file.path));
    while (directory !== root && !checked.has(directory)) {
      if (fs.lstatSync(path.join(directory, '.git'), { throwIfNoEntry: false })) {
        throw new Error('Select the nested repository as the project root: ' + file.path);
      }
      checked.add(directory);
      directory = path.dirname(directory);
    }
  }
}

function attachGitPreimages(root, privateTemp, worktree, index, originals) {
  checkRepositoryBoundary(root, originals);
  if (!index) return;
  const format = objectFormat(index);
  for (const file of originals) file.patchFormat = format;
  const dir = path.join(privateTemp, 'git-index');
  fs.mkdirSync(dir, { mode: 0o700 });
  const toolDirectories = toolPath(root);
  const git = installedCommand('git', [], toolDirectories, root).file;
  const env = {
    ...stageEnvironment(dir, dir, toolDirectories),
    GIT_CONFIG_NOSYSTEM: '1', GIT_ATTR_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0',
  };
  function run(args, input) {
    const child = spawnSync(git, args, {
      cwd: dir, env, input, windowsHide: true, timeout: 15000, maxBuffer: LIMITS.maxFileBytes,
    });
    if (child.error || child.status !== 0) throw new Error('Cannot inspect the isolated Git index');
    return child.stdout.toString('utf8');
  }
  run(['init', '--quiet', '--template=', '--object-format=' + format]);
  const metadata = path.join(dir, '.git');
  fs.writeFileSync(path.join(metadata, 'index'), index, { flag: 'wx' });
  const common = ['--git-dir=' + metadata, '--work-tree=' + worktree, '-c', 'core.fsmonitor=false'];
  const byPath = new Map(originals.map(file => [file.path, file]));
  const attrArgs = [...common, 'check-attr', '-z', '--stdin', 'filter', 'working-tree-encoding'];
  const attrs = run(attrArgs, Buffer.from([...byPath.keys()].join('\0') + '\0')).split('\0');
  for (let i = 0; i + 2 < attrs.length; i += 3) {
    if (!['unset', 'unspecified'].includes(attrs[i + 2])) throw new Error('Unsupported Git checkout attribute: ' + attrs[i]);
  }
  for (const record of run([...common, 'ls-files', '--full-name', '--stage', '-z']).split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    const file = byPath.get(record.slice(tab + 1));
    if (!file) continue;
    const [mode, oid, stage] = record.slice(0, tab).split(' ');
    if (!['100644', '100755'].includes(mode) || stage !== '0') {
      throw new Error('Unsupported or unmerged Git entry: ' + file.path);
    }
    file.gitMode = mode;
    file.gitOid = oid;
    file.patchBytes = canonicalBytes(file, oid, format);
  }
}

module.exports = { readProjectIndex, attachGitPreimages };
