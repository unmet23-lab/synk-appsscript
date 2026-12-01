'use strict';
// Isolated local tests. This proof never authorizes Linux admission or deployment.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const a = require('node:assert/strict');
const R = require('./closed-release.cjs');

function runLocalQa({ candidate, compositionSha256, output, guard, expectedTests, dependencyRoots = [], timeoutMs = 600000 }) {
  a.ok([candidate, output, guard?.path].every(value => typeof value === 'string' && path.isAbsolute(value)), 'ABSOLUTE_QA_INPUT_REQUIRED');
  a.ok(Number.isSafeInteger(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 1800000, 'BOUNDED_QA_TIMEOUT_REQUIRED');
  const relative = path.relative(candidate, output);
  a.ok(relative.startsWith('..' + path.sep) || path.isAbsolute(relative), 'QA_OUTPUT_OUTSIDE_CANDIDATE_REQUIRED');
  a.equal(fs.existsSync(output), false, 'NEW_QA_DIRECTORY_REQUIRED');
  a.ok(Number.isSafeInteger(expectedTests) && expectedTests > 0, 'EXPECTED_TEST_COUNT_REQUIRED');
  const compositionFile = path.join(candidate, 'composition.json');
  const runnerFile = __filename, verifierFile = require.resolve('./closed-release.cjs');
  const runnerSha256 = R.sha(R.read(runnerFile)), verifierSha256 = R.sha(R.read(verifierFile));
  const compositionRaw = R.read(compositionFile, { sha256: compositionSha256 });
  const composition = JSON.parse(compositionRaw);
  a.equal(composition.status, 'prepared-local-qa-required');
  const source = path.join(candidate, 'candidate');
  const manifestRaw = R.read(path.join(source, 'release-manifest.json'), { sha256: composition.manifestSha256 });
  const manifest = JSON.parse(manifestRaw), rows = R.rows(manifest.files);
  a.equal(manifest.parentManifestSHA256, composition.parentManifestSha256);
  a.ok(Array.isArray(composition.tests) && composition.tests.length > 0);
  a.equal(new Set(composition.tests).size, composition.tests.length, 'DUPLICATE_QA_TEST');
  for (const name of composition.tests) { R.name(name); a.ok(rows.has(name) && /\.test\.[cm]?js$/.test(name), 'QA_TEST_OUTSIDE_SOURCE'); }
  const guardRaw = R.read(guard.path, { sha256: guard.sha256 });
  for (const root of dependencyRoots) a.ok(path.isAbsolute(root) && fs.statSync(root).isDirectory(), 'ABSOLUTE_DEPENDENCY_ROOT_REQUIRED');
  const vector = root => [...rows.values(), R.record('release-manifest.json', manifestRaw)].map(row => R.record(row.path, R.read(path.join(root, row.path))));
  const before = vector(source);
  for (const row of rows.values()) R.read(path.join(source, row.path), row);
  R.exactDirectory(source, [...rows.keys(), 'release-manifest.json']);

  // The copy runs outside the repository: Node looks for bare imports in every folder above the file, so a copy under .tmp finds the repository's node_modules
  // and passes tests that the Linux QA container (no node_modules) cannot even load (chain 58: acorn). dependencyRoots stay the only way to give a test a package.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-company-local-qa-'));
  // TEMP can point anywhere (GPT GC1): stop before any test runs if a node_modules is visible from the copy.
  for (let dir = scratch, up = path.dirname(dir); ; dir = up, up = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'node_modules'))) { fs.rmSync(scratch, { recursive: true, force: true }); throw new Error('QA_COPY_SEES_NODE_MODULES ' + dir); }
    if (up === dir) break;
  }
  const copy = path.join(scratch, 'candidate'), temp = path.join(scratch, 'temp');
  fs.mkdirSync(temp);
  const copyFiles = new Map([...rows.values()].map(row => [row.path, R.read(path.join(source, row.path), row)]));
  copyFiles.set('release-manifest.json', manifestRaw);
  R.writeNew(copy, copyFiles);
  const copyBefore = vector(copy);
  const guardFile = path.join(scratch, 'network-guard.cjs');
  fs.writeFileSync(guardFile, guardRaw, { flag: 'wx', mode: 0o600 });
  const env = {};
  for (const key of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'LANG', 'LC_ALL']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  Object.assign(env, { HOME: temp, USERPROFILE: temp, APPDATA: temp, LOCALAPPDATA: temp,
    TEMP: temp, TMP: temp, TMPDIR: temp, SYNK_SOCIAL_AI_ENABLED: '0', NODE_PATH: dependencyRoots.join(path.delimiter) });
  const logFile = path.join(scratch, 'tests.tap'), errFile = path.join(scratch, 'stderr.txt');
  const logFd = fs.openSync(logFile, 'wx'), errFd = fs.openSync(errFile, 'wx');
  const startedAt = new Date().toISOString();
  let result;
  try {
    result = cp.spawnSync(process.execPath, ['--require', guardFile, '--test', '--test-reporter=tap', '--test-concurrency=3', ...composition.tests],
      { cwd: copy, env, windowsHide: true, stdio: ['ignore', logFd, errFd], timeout: timeoutMs });
  } finally { fs.closeSync(logFd); fs.closeSync(errFd); }
  const log = R.read(logFile), counts = {};
  for (const key of ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']) {
    const matches = [...log.toString().matchAll(new RegExp('^# ' + key + ' (\\d+)\\s*$', 'gm'))];
    counts[key] = matches.length === 1 ? Number(matches[0][1]) : -1;
  }
  let after = null, copyAfter = null, sourceUnchanged = false, integrityError = null;
  try {
    after = vector(source); copyAfter = vector(copy);
    R.exactDirectory(source, [...rows.keys(), 'release-manifest.json']);
    R.read(compositionFile, { sha256: compositionSha256 });
    a.deepEqual(after, before); a.deepEqual(copyAfter, copyBefore);
    R.read(guardFile, { sha256: guard.sha256 });
    R.read(runnerFile, { sha256: runnerSha256 }); R.read(verifierFile, { sha256: verifierSha256 });
    sourceUnchanged = true;
  } catch (error) { integrityError = error.message; }
  // 12-01 유호님 「이 과정을 전부 없애자」: every test that ran passes; the count is no longer held to the batch's expectedTests (kept in the proof).
  const ok = result.status === 0 && !result.error && sourceUnchanged && counts.tests > 0 && counts.pass === counts.tests &&
    ['fail', 'cancelled', 'skipped', 'todo'].every(key => counts[key] === 0);
  const files = new Map([
    ['tests.tap', log], ['stderr.txt', R.read(errFile)],
    ['source-before.json', R.encode(before)], ['source-after.json', R.encode(after)],
    ['copy-before.json', R.encode(copyBefore)], ['copy-after.json', R.encode(copyAfter)],
  ]);
  const proof = { schema: 'synk-company-isolated-local-qa/v1', ok, status: ok ? 'passed-local' : 'failed-local',
    manifestSha256: composition.manifestSha256, parentManifestSha256: composition.parentManifestSha256, compositionSha256,
    startedAt, finishedAt: new Date().toISOString(), timeoutMs, exitCode: result.status, error: result.error?.message || integrityError,
    node: process.version, platform: process.platform, tests: composition.tests, counts, expectedTests, sourceUnchanged,
    logSha256: R.sha(log), networkGuardSha256: guard.sha256, runnerSha256, verifierSha256,
    vectors: Object.fromEntries([...files].filter(([name]) => name.endsWith('.json')).map(([name, raw]) => [name, R.record(name, raw)])),
    scratch, externalNetworkGuardApplied: true, productionMutations: 0, actualLinuxQa: false, finalDeploymentApproval: false };
  files.set('result.json', R.encode(proof));
  R.writeNew(output, files);
  // Everything the proof needs is in the output now; the copy is about as large as the candidate and does not stay in the system temp folder.
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch { /* a leftover temp copy is not a QA result */ }
  return proof;
}

module.exports = { runLocalQa };
if (require.main === module) {
  try {
    a.equal(process.argv.length, 3);
    const proof = runLocalQa(JSON.parse(R.read(process.argv[2])));
    console.log(JSON.stringify(proof)); if (!proof.ok) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
