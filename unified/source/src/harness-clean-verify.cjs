'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const {
  assertSnapshotCurrent, copySnapshot, inventory, LIMITS, readFileChecked, sha256, validateRelative,
} = require('./harness-clean-fs.cjs');
const { scanProject } = require('./harness-clean-scan.cjs');
const { installedCommand, isWithin, runCommand, stageEnvironment, toolPath } = require('./harness-clean-verify-command.cjs');

const { readProjectIndex, attachGitPreimages } = require('./harness-clean-git.cjs');

const MAX_BUNDLE_BYTES = 16 * 1024 * 1024;

function approvalsFor(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('At least one explicit approval is required');
  const approvals = new Map();
  for (const item of items) {
    const rel = validateRelative(item?.path);
    if (rel !== item.path || !/^[a-f0-9]{64}$/.test(item.sha256) || approvals.has(rel)) {
      throw new Error('Invalid or duplicate approval for ' + rel);
    }
    approvals.set(rel, item.sha256);
  }
  return approvals;
}

// A copy has no .git. gitRoot lets its scan still see the original's local hooks.
function checkSelection(root, entryPoints, approvals, gitRoot) {
  const report = scanProject(root, { entryPoints, gitRoot });
  const files = new Map(report.files.map(file => [file.path, file]));
  for (const [rel, digest] of approvals) {
    const file = files.get(rel);
    if (!file || file.category !== 'orphan' || file.sha256 !== digest) {
      throw new Error('Missing, stale, or protected candidate: ' + rel);
    }
  }
  // An unreachable component can still contain imports between two orphan files.
  for (const edge of report.graph.fileEdges) {
    if (approvals.has(edge.to) && !approvals.has(edge.from)) {
      throw new Error('Retained file references candidate: ' + edge.from + ' -> ' + edge.to);
    }
  }
}

function checkedPreimages(root, approvals) {
  const originals = [];
  let bytes = 0;
  for (const [rel, digest] of approvals) {
    const buffer = readFileChecked(root, rel, LIMITS.maxSourceBytes);
    bytes += buffer.length;
    if (bytes > MAX_BUNDLE_BYTES) throw new Error('Approved bundle exceeds the artifact size limit');
    if (sha256(buffer) !== digest) throw new Error('Candidate content changed: ' + rel);
    if (buffer.includes(0) || !Buffer.from(buffer.toString('utf8')).equals(buffer)) {
      throw new Error('Candidate must be UTF-8 text: ' + rel);
    }
    originals.push({ path: rel, bytes: buffer, sha256: digest, mode: fs.lstatSync(path.join(root, rel)).mode & 0o777 });
  }
  return originals;
}

function deletionPatch(original) {
  const before = JSON.stringify('a/' + original.path);
  const after = JSON.stringify('b/' + original.path);
  const buffer = original.patchBytes ?? original.bytes;
  const blob = original.gitOid ?? createHash(original.patchFormat ?? 'sha1').update('blob ' + buffer.length + '\0').update(buffer).digest('hex');
  const mode = original.gitMode ?? (original.mode & 0o111 ? '100755' : '100644');
  let patch = 'diff --git ' + before + ' ' + after + '\ndeleted file mode ' + mode +
    '\nindex ' + blob + '..' + '0'.repeat(blob.length) + '\n';
  if (!buffer.length) return patch;
  const text = buffer.toString('utf8');
  const ended = text.endsWith('\n');
  let lines = ended ? 0 : 1;
  for (const byte of buffer) if (byte === 10) lines++;
  const body = (ended ? text.slice(0, -1) : text).replaceAll('\n', '\n-');
  patch += '--- ' + before + '\n+++ /dev/null\n@@ -1,' + lines + ' +0,0 @@\n-' + body + '\n';
  return patch + (ended ? '' : '\\ No newline at end of file\n');
}

function makeArtifacts(originals) {
  const patch = originals.map(deletionPatch).join('');
  return {
    patch,
    rollback: {
      version: 1, patchSha256: sha256(Buffer.from(patch)),
      files: originals.map(file => ({
        path: file.path, mode: file.mode, size: file.bytes.length, sha256: file.sha256,
        ...(file.gitMode ? { gitMode: file.gitMode, gitOid: file.gitOid } : {}),
        expected: 'absent', encoding: 'base64', content: file.bytes.toString('base64'),
      })),
    },
  };
}

function directoryIntact(directory) {
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || path.relative(directory, fs.realpathSync.native(directory)) !== '') {
    throw new Error('Verification directory was replaced');
  }
}

function checkRemovedPaths(cleaned, approvals) {
  directoryIntact(cleaned);
  const after = inventory(cleaned);
  if (after.issues.length) throw new Error('Cannot verify changed snapshot: ' + after.issues[0].path);
  for (const rel of approvals.keys()) {
    // Ask the filesystem itself so a case-only rename on Windows is detected.
    if (fs.lstatSync(path.join(cleaned, rel), { throwIfNoEntry: false })) {
      throw new Error('A verification command regenerated a candidate: ' + rel);
    }
  }
}

function removePrivateDirectory(parent, dir) {
  if (path.dirname(dir) !== parent || !path.basename(dir).startsWith('solio-harness-verify-')) {
    throw new Error('Unexpected temporary directory');
  }
  directoryIntact(parent);
  if (fs.lstatSync(dir).isSymbolicLink()) return fs.unlinkSync(dir);
  directoryIntact(dir);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

async function verifyCleanup(root, options = {}) {
  const checks = [];
  const failure = reason => ({ passed: false, checks, reason, patch: null, rollback: null });
  let parent;
  let temp;
  let result;
  try {
    root = path.resolve(root);
    const approvals = approvalsFor(options.approved);
    const entryPoints = options.entryPoints === undefined ? [] : options.entryPoints;
    if (!Array.isArray(entryPoints)) throw new Error('entryPoints must be an array');
    const entries = entryPoints.map(entry => validateRelative(entry));
    const source = fs.realpathSync.native(root);
    parent = fs.realpathSync.native(os.tmpdir());
    if (isWithin(source, parent)) throw new Error('Temporary directory must be outside the source');
    const directories = toolPath(source);
    if (!Array.isArray(options.commands) || options.commands.length < 1 || options.commands.length > 32) {
      throw new Error('Provide between one and 32 trusted verification commands');
    }
    const commands = options.commands.map(command => installedCommand(command?.file, command?.args, directories, source));
    const timeoutMs = options.timeoutMs ?? 120000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 600000) throw new Error('Invalid command timeout');
    temp = fs.mkdtempSync(path.join(parent, 'solio-harness-verify-'));
    const baseline = path.join(temp, 'baseline');
    const cleaned = path.join(temp, 'cleaned');
    fs.mkdirSync(cleaned);
    fs.mkdirSync(baseline);
    const index = readProjectIndex(source);
    const sourceSnapshot = copySnapshot(root, cleaned);
    checkSelection(cleaned, entries, approvals, source);
    copySnapshot(cleaned, baseline);
    const originals = checkedPreimages(cleaned, approvals);
    attachGitPreimages(source, temp, cleaned, index, originals);

    for (const [phase, cwd] of [['baseline', baseline], ['cleaned', cleaned]]) {
      if (phase === 'cleaned') {
        directoryIntact(cleaned);
        checkSelection(cleaned, entries, approvals, source);
        for (const original of originals) {
          const current = readFileChecked(cleaned, original.path, LIMITS.maxSourceBytes);
          if (sha256(current) !== original.sha256) throw new Error('Snapshot changed: ' + original.path);
          const target = path.join(cleaned, original.path);
          if (process.platform === 'win32' && !(original.mode & 0o200)) {
            fs.chmodSync(target, original.mode | 0o200);
          }
          fs.unlinkSync(target);
        }
      }
      const home = path.join(temp, phase + '-home');
      fs.mkdirSync(home);
      const env = stageEnvironment(home, cwd, directories);
      for (const [index, command] of commands.entries()) {
        directoryIntact(cwd);
        const check = await runCommand(command, { phase, index, env, cwd, timeoutMs });
        checks.push(check);
        if (!check.passed) throw new Error(phase + ' command ' + (index + 1) + ' failed');
        if (phase === 'cleaned') checkRemovedPaths(cwd, approvals);
      }
    }
    checkSelection(root, entries, approvals);
    for (const original of originals) {
      if ((fs.lstatSync(path.join(root, original.path)).mode & 0o777) !== original.mode) {
        throw new Error('Candidate mode changed: ' + original.path);
      }
    }
    assertSnapshotCurrent(sourceSnapshot);
    const currentIndex = readProjectIndex(source);
    if (index ? !currentIndex || !index.equals(currentIndex) : currentIndex) throw new Error('Git index changed during verification');
    result = { passed: true, checks, ...makeArtifacts(originals) };
  } catch (error) {
    result = failure(error.message);
  } finally {
    if (temp) {
      try { removePrivateDirectory(parent, temp); }
      catch (error) { result = failure('Temporary cleanup failed: ' + error.message); }
    }
  }
  return result;
}

module.exports = { verifyCleanup };
