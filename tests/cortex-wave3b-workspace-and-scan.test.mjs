import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { checkSolioIsolation, MAX_ARCHIVE_ENTRY_BYTES } from '../tools/check-solio-isolation.mjs';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import { indexDigest } from '../tools/cortex-native/install.cjs';
import { native, pin } from './_cortex-native.cjs';
import { zip, asar } from './fixtures/cortex-archives.mjs';

const tools = fileURLToPath(new URL('../tools/', import.meta.url));

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wave3b-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  function put(name, bytes) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    return file;
  }
  return { dir, put };
}

function normalize(result) {
  const violations = result.violations.map(v => [v.rule, v.file ?? v.entry ?? v.path ?? null]);
  return Buffer.from(JSON.stringify({
    ok: result.ok, exitCode: result.exitCode, source: result.scannedSourceFiles, entries: result.scannedBundleEntries,
    violations: violations.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  }));
}

function parity(options, rule) {
  const previous = process.env.SYNK_CORTEX_NATIVE;
  try {
    process.env.SYNK_CORTEX_NATIVE = 'off';
    const js = checkSolioIsolation(options);
    assert.equal(js.meta.engine, 'js');
    process.env.SYNK_CORTEX_NATIVE = 'require';
    const rust = checkSolioIsolation(options);
    assert.equal(rust.meta.engine, 'rust');
    assert.equal(rust.meta.protocolVersion, 1);
    assert.equal(rust.code, rust.exitCode);
    assert.equal(rust.exitCode, rule ? 2 : 0, JSON.stringify(rust));
    if (rule) assert.ok(rust.violations.some(v => v.rule === rule), JSON.stringify(rust));
    assert.deepEqual(normalize(rust), normalize(js), JSON.stringify({ js, rust }));
    return rust;
  } finally {
    if (previous === undefined) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = previous;
  }
}

test('Workspace includes only internal tools and keeps Win32 binaries opt-in', () => {
  const manifest = fs.readFileSync(path.join(tools, 'Cargo.toml'), 'utf8');
  const list = key => JSON.parse(manifest.match(new RegExp('^' + key + ' = (\\[[^\\]]*\\])', 'm'))[1].replace(/,\s*]/, ']'));
  const common = ['media-gate-rs', 'synkbrief-radio-render', 'field-cards-hook', 'now-hook-bench', 'record-search',
    'cortex-native/crates/git-diff-helper',
    ...['core', 'scan', 'wal', 'memory', 'lex', 'ledger', 'net', 'transcript', 'vault', 'cli'].map(s => 'cortex-native/crates/cortex-' + s)];
  assert.deepEqual(list('default-members').sort(), common.sort());
  const all = list('members');
  assert.deepEqual(all.sort(), [...common, 'hidden-run', 'windows-helper'].sort());
  for (const name of all) assert.doesNotMatch(fs.readFileSync(path.join(tools, name, 'Cargo.toml'), 'utf8'), /\[profile\.release\]/);
  assert.doesNotMatch(fs.readFileSync(path.join(tools, 'Cargo.lock'), 'utf8'), /name = "memmap2"/);
});

test('the installer and pinned scanner select the same platform-specific Solio index', () => {
  const dir = path.join(tools, 'cortex-native');
  const linux = path.join(dir, 'solio-index-linux.sha256');
  const windows = path.join(dir, 'solio-index.sha256');
  assert.equal(indexDigest, process.platform === 'linux' ? linux : windows);
  const [selected, other] = [indexDigest, indexDigest === linux ? windows : linux].map(file => {
    const digest = fs.readFileSync(file, 'utf8').trim();
    assert.match(digest, /^[a-f0-9]{64}$/);
    return digest;
  });
  assert.notEqual(selected, other);
  // The release parity run must exercise a complete installation. Ordinary
  // scans can still use the full Rust parser without a local index.
  if (bridge.parseNativeMode() === 'require') {
    assert.ok(pin.available, pin.reason);
    const refs = pin.binPath.replace(/\.exe$/, '') + '.refs';
    const stat = fs.lstatSync(refs);
    assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 64 * 1024 * 1024);
    assert.equal(createHash('sha256').update(fs.readFileSync(refs)).digest('hex'), selected);
  }
  if (pin.available) {
    const binary = fs.readFileSync(pin.binPath);
    assert.ok(binary.includes(selected));
    assert.ok(!binary.includes(other));
  }
});

test('sync bridge falls back only when permitted and rejects mismatched frames', t => {
  const { dir, put } = fixture(t);
  const missing = path.join(dir, 'missing.json');
  const run = (mode, options) => bridge.runNativeCommandSync({
    cmd: 'solio-isolation', env: { SYNK_CORTEX_NATIVE: mode }, pinsPath: missing,
    jsFallback: () => 'js', ...options,
  });
  assert.equal(run('auto').meta.reason, 'PINS_NOT_FOUND');
  assert.throws(() => run('require'), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE' });
  const bytes = Buffer.from('fixture');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  put(bridge.hashedBinaryName(sha256), bytes);
  const pinsPath = put('dummy.json', JSON.stringify({ schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { [bridge.platformKey()]: { sha256, size: bytes.length } } }));
  const bad = { pinsPath, binDir: dir, spawnImpl: () => ({ status: 0, stdout: Buffer.from('{}') }) };
  assert.throws(() => run('require', bad), /RESPONSE_INVALID/);
  assert.equal(run('auto', bad).meta.engine, 'js');
  assert.equal(run('off', { pinsPath: put('pins.json', 'not json') }).meta.reason, 'mode_off');
});

test('source graph, forced runtime, package fields and symlink escape have identical verdicts', native, t => {
  const { dir, put } = fixture(t);
  const repoRoot = path.join(dir, 'repo');
  const main = 'repo/experiences/demo/server.mjs';
  put(main, 'export const ok = true;');
  parity({ repoRoot });
  put(main, 'import "../../packages/origin-kernel/src/index.mjs";');
  parity({ repoRoot }, 'hard_forbidden_reference');
  put(main, 'import "../../shared/start";');
  put('repo/shared/start/index.js', 'module.exports = require("../next.cjs");');
  put('repo/shared/next.cjs', 'module.require("../tools/private.js");');
  put('repo/tools/private.js', 'module.exports = 1;');
  parity({ repoRoot }, 'transitive_internal_tool_reference');
  put('repo/shared/next.cjs', 'require("./start");');
  parity({ repoRoot });
  put(main, 'const top = "../../"; export const f = n => import(top + "tools/" + n);');
  parity({ repoRoot }, 'dynamic_corporate_parent_reference');
  put(main, 'const file = "../../tools/private.js"\nrequire(file)');
  parity({ repoRoot }, 'runtime_internal_tool_reference');
  put(main, 'import "./escape/file.mjs";');
  put('outside/file.mjs', 'export {};');
  fs.symlinkSync(path.join(dir, 'outside'), path.join(repoRoot, 'experiences/demo/escape'), process.platform === 'win32' ? 'junction' : 'dir');
  parity({ repoRoot }, 'symlink_escape');
  put(main, 'export {};');
  put('repo/desktop/package.json', JSON.stringify({ main: '../tools/x.js', dependencies: { '@synk/origin-kernel': 'workspace:*' } }));
  parity({ repoRoot }, 'package_dependency');
});

test('ZIP, ASAR, folder, unpacked payload and recursive source map parity', native, t => {
  const { put } = fixture(t);
  const scan = (name, bytes, rule) => parity({ skipSource: true, bundlePaths: [put(name, bytes)] }, rule);
  const raw = Buffer.alloc(MAX_ARCHIVE_ENTRY_BYTES + 1);
  scan('overflow.zip', zip([{ name: 'file.bin', method: 8, packed: deflateRawSync(raw, { level: 1 }), size: raw.length - 1, crc: crc32(raw) }]), 'archive_entry_too_large');
  for (const opts of [{ flags: 1 }, { localFlags: 0x40 }, { method: 93 }, { crc: 1 }]) {
    scan('bad.zip', zip([{ name: 'f', ...opts }]), 'corrupt_archive');
  }
  for (const ext of ['zip', 'vsix', 'nupkg', 'jar', 'whl', 'apk']) {
    scan('nested.' + ext, zip([{ name: 'inner.zip', raw: zip([{ name: '%2Eenv' }]) }]), 'bundle_forbidden_entry');
  }
  scan('short.asar', Buffer.from('broken'), 'asar_unreadable');
  scan('bad.asar', asar({ 'f.js': { offset: '200', size: 4 } }), 'corrupt_asar_entry');
  const text = 'origin-kernel';
  put('app.asar.unpacked/sub/a.js', text);
  scan('app.asar', asar({ sub: { files: { 'a.js': { unpacked: true, size: text.length } } } }), 'bundle_forbidden_content');
  scan('external.zip', zip([
    { name: 'a.asar', raw: asar({ 'f.js': { unpacked: true, size: 4 } }) },
    { name: 'a.asar.unpacked/f.js', raw: Buffer.from('x') },
  ]), 'corrupt_asar_entry');
  let nested = zip([{ name: 'file' }]);
  for (let i = 0; i < 5; i++) nested = zip([{ name: 'a.zip', raw: nested }]);
  scan('deep.zip', nested, 'corrupt_archive');
  const map = { sections: [{ map: { sources: ['webpack:///tools/lib/private.js'] } }] };
  scan('dist/main.js', '//# sourceMappingURL=data:application/json;base64,' + Buffer.from(JSON.stringify(map)).toString('base64'), 'bundle_forbidden_content');
  parity({ skipSource: true, bundlePaths: [path.dirname(put('dist/.env', ''))] }, 'bundle_forbidden_entry');
});

test('CB2 ASAR unpacked binaries only need metadata, while text and archives consume the read budget', native, t => {
  const { put } = fixture(t);
  const scan = (files, rule) => parity({ skipSource: true, bundlePaths: [put('app.asar', asar(files))] }, rule);
  const size = MAX_ARCHIVE_ENTRY_BYTES + 1;
  const external = { 'large.node': { unpacked: true, size } };
  scan(external, 'corrupt_asar_missing_unpacked');
  const binary = put('app.asar.unpacked/large.node', '');
  scan(external, 'corrupt_asar_entry');
  fs.truncateSync(binary, size);
  scan(external);
  for (const name of ['main.js', 'nested.zip']) {
    scan({ [name]: { unpacked: true, size } }, 'archive_entry_too_large');
  }
  scan({ 'inline.bin': { offset: '0', size } }, 'archive_entry_too_large');

  const nineEntries = ext => Object.fromEntries(Array.from({ length: 9 },
    (_, i) => [i + ext, { unpacked: true, size: MAX_ARCHIVE_ENTRY_BYTES }]));
  scan(nineEntries('.node'), 'corrupt_asar_missing_unpacked');
  scan(nineEntries('.js'), 'archive_total_too_large');
});

test('purge-scan checks complete slug boundaries in candidate blob order', native, () => {
  const response = bridge.runNativeCommandSync({ cmd: 'purge-scan', env: { ...process.env, SYNK_CORTEX_NATIVE: 'require' },
    payload: { tokens: ['solo-backup', 'old/path'], texts: ['solo-backup-rust', 'a/solo-backup/', '_solo-backup', 'old/path', 'old/paths'] } });
  assert.equal(response.meta.engine, 'rust');
  assert.deepEqual(response.result.hits, [false, true, false, true, false]);
});

test('Windows helper v2 preserves 64-bit IDs, missing roots, order, and skips junctions', { skip: process.platform !== 'win32' }, async t => {
  const { default: helper } = await import('../tools/lib/windows-helper.cjs');
  try { helper.verifiedHelper(); } catch (e) {
    if (e.code === 'ENOENT' && bridge.parseNativeMode() === 'auto') return t.skip('helper not installed');
    throw e;
  }
  const { dir, put } = fixture(t);
  const root = path.dirname(put('root/x', 'abc'));
  const outside = path.dirname(put('other/y', 'outside'));
  fs.symlinkSync(outside, path.join(root, 'link'), 'junction');
  const paths = [root, path.join(dir, 'gone'), root];
  const st = fs.lstatSync(root, { bigint: true });
  const reply = helper.runWindowsHelper('tmp-scan-batch', { version: 2, paths });
  assert.equal(reply.version, 2);
  assert.deepEqual(reply.results.map(r => r.path), paths);
  assert.deepEqual(reply.results[0].identity, { dev: String(st.dev), ino: String(st.ino) });
  assert.equal(reply.results[1].scan.없음, true);
  assert.equal(reply.results[0].scan.크기, 3);
  assert.deepEqual(reply.results[0], reply.results[2]);
});
test('directory boundaries, multiple violations, nested templates and Windows imports match JS', native, t => {
  const { dir: repoRoot, put } = fixture(t);
  const file = 'experiences/demo/server.mjs';
  const dirs = ['오리진', 'worker-loop', 'purge-gate', 'assimilation-gate', '자동화서버/jobs'];
  put(file, dirs.map(d => `path.join(__dirname, '../../tools/${d}', name)`).join('; '));
  const report = parity({ repoRoot }, 'hard_forbidden_dynamic');
  assert.deepEqual(report.violations.map(v => v.prefix).sort(), dirs.map(d => 'tools/' + d).sort());
  put(file, "path.join(__dirname, '../../tools/worker-loop-example', name)");
  parity({ repoRoot });
  for (const source of [
    "import(`${`./${'a'}`}/../../../tools/오리진.js`)",
    "path.join(__dirname, `${`./${'a'}`}/${'..'}/../../tools/오리진.js`)",
    "require('..\\\\..\\\\tools\\\\오리진.js')",
  ]) {
    put(file, source);
    parity({ repoRoot }, 'hard_forbidden_reference');
  }
  put(file, '');
  put('desktop/package.json', JSON.stringify({ dependencies: { 'worker-loop': '*', 'purge-gate': '*' } }));
  const deps = parity({ repoRoot }, 'package_dependency');
  assert.deepEqual(deps.violations.map(v => v.dependency).sort(), ['purge-gate', 'worker-loop']);
});

test('directory links resolve inside the customer scopes, reject escapes and stop cycles', native, t => {
  const { dir, put } = fixture(t);
  const repoRoot = path.join(dir, 'repo');
  put('repo/experiences/app/index.js', '');
  const link = (name, dst) => fs.symlinkSync(path.join(dir, dst), path.join(repoRoot, 'experiences/app', name),
    process.platform === 'win32' ? 'junction' : 'dir');
  put('repo/packages/motif/src/a.js', '');
  link('alias', 'repo/packages/motif');
  link('loop', 'repo/experiences/app');
  parity({ repoRoot });
  put('repo/packages/motif/src/a.js', 'import "../../../tools/오리진.js"');
  const r = parity({ repoRoot }, 'hard_forbidden_reference');
  assert.ok(r.violations.some(v => v.file === 'experiences/app/alias/src/a.js'));
  put('repo/packages/motif/src/a.js', '');
  put('repo/tools/오리진/hidden.js', '');
  link('hidden', 'repo/tools/오리진');
  link('shared', 'repo/shared');
  put('repo/shared/text', '');
  put('outside/file', '');
  link('outside', 'outside');
  link('broken', 'missing');
  const bad = parity({ repoRoot }, 'symlink_escape');
  for (const rule of ['symlink_outside_scope', 'hard_forbidden_reference', 'io_read_error']) {
    assert.ok(bad.violations.some(v => v.rule === rule), JSON.stringify(bad));
  }
});

test('case-folded lookup still needs a real file and foreign Git variables cannot hide tracked files', native, t => {
  const { dir, put } = fixture(t);
  const repoRoot = path.join(dir, 'repo');
  put('repo/experiences/app/server.js', 'require("./Build-Helper.js")');
  put('repo/experiences/app/build-helper.js', 'require("../../tools/ordinary.js")');
  const insensitive = fs.existsSync(path.join(repoRoot, 'experiences/app/Build-Helper.js'));
  parity({ repoRoot }, insensitive ? 'runtime_internal_tool_reference' : undefined);
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, windowsHide: true });
  git(repoRoot, 'init', '-q');
  git(repoRoot, 'add', 'experiences');
  put('repo/.gitignore', 'experiences/app/build-helper.js\nexperiences/app/cache-*.js\n!experiences/app/cache-keep.js\n');
  for (let n = 0; n < 132; n++) {
    put('repo/experiences/app/cache-' + n + '.js', 'require("../../tools/오리진.js")');
  }
  put('repo/experiences/app/cache-keep.js', 'require("../../tools/오리진.js")');
  const trace = path.join(dir, 'git-event.jsonl').replaceAll('\\', '/');
  const savedTrace = process.env.GIT_TRACE2_EVENT;
  let kept;
  try {
    if (process.platform === 'win32') process.env.GIT_TRACE2_EVENT = trace;
    kept = parity({ repoRoot }, 'hard_forbidden_reference');
  } finally {
    if (savedTrace === undefined) delete process.env.GIT_TRACE2_EVENT;
    else process.env.GIT_TRACE2_EVENT = savedTrace;
  }
  if (process.platform === 'win32') {
    const events = fs.readFileSync(trace, 'utf8').trim().split(/\r?\n/).map(row => JSON.parse(row));
    assert.ok(events.some(e => e.event === 'start' && e.argv.includes('check-ignore') && e.argv.includes('--no-index')));
  }
  assert.equal(kept.scannedSourceFiles, 3);
  assert.ok(kept.violations.some(v => v.file === 'experiences/app/cache-keep.js'));
  put('repo/experiences/app/cache-keep.js', 'export const harmless = 1;');
  put('repo/experiences/app/build-helper.js', 'require("../../tools/오리진.js")');
  git(dir, 'init', '-q');
  const old = { ...process.env };
  try {
    process.env.GIT_DIR = path.join(dir, '.git');
    process.env.GIT_WORK_TREE = dir;
    process.env.GIT_INDEX_FILE = path.join(dir, '.git/index');
    parity({ repoRoot }, 'hard_forbidden_reference');
  } finally {
    for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) {
      if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k];
    }
  }
});

test('untracked entry points can make tracked helpers runtime dependencies across scan batches', native, t => {
  const { dir: repoRoot, put } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, windowsHide: true });
  git('init', '-q');
  const helper = 'experiences/demo/qa/helper.js';
  put(helper, 'require("../../../tools/private.js");');
  put('tools/private.js', 'module.exports = 1;');
  for (let n = 0; n < 144; n++) put(`experiences/demo/lib/${n}.js`, 'export {};');
  git('add', 'experiences');
  put('.gitignore', 'experiences/demo/qa/\nexperiences/demo/main.js\n');
  put('experiences/demo/main.js', 'require("./qa/helper.js");');
  assert.equal(parity({ repoRoot }).scannedSourceFiles, 145);
  put('.gitignore', 'experiences/demo/qa/\n');
  const result = parity({ repoRoot }, 'runtime_internal_tool_reference');
  assert.equal(result.scannedSourceFiles, 146);
  assert.ok(result.violations.some(v => v.file === helper));
  put('experiences/demo/main.js', 'require("./lib/00000.js");');
  assert.equal(parity({ repoRoot }).scannedSourceFiles, 146);
  // Keep findings from different parallel batches attached
  // to the original names, including on an equal-length edit at the end.
  const large = 'experiences/demo/lib/99.js', small = 'experiences/demo/lib/10.js';
  const prefix = '// ' + 'x'.repeat(160 * 1024) + '\n';
  put(large, prefix + '// origin-garden');
  put(small, '// origin-kernel');
  const first = parity({ repoRoot }, 'origin_kernel_token');
  assert.deepEqual(first.violations.map(v => v.file), [small]);
  put(large, prefix + '// origin-kernel');
  const both = parity({ repoRoot }, 'origin_kernel_token');
  assert.deepEqual(both.violations.map(v => v.file), [small, large]);
  put(large, 'export {};');
  put(small, 'export {};');
  put('experiences/demo/lib/130.js', 'require("../../../shared/hop.cjs");');
  put('shared/hop.cjs', 'require("../tools/private.js");');
  parity({ repoRoot }, 'transitive_internal_tool_reference');
  // Exercise both entry orders within and across batches. Only a has an exit.
  put('shared/a.js', 'require("./b.js"); require("./hop.cjs");');
  put('shared/b.js', 'require("./a.js");');
  const roots = [0, 1, 98, 99].map(n => `experiences/demo/lib/${n}.js`);
  for (const order of ['abab', 'baba']) {
    roots.forEach((file, i) => put(file, `require("../../../shared/${order[i]}.js");`));
    const cycle = parity({ repoRoot }, 'transitive_internal_tool_reference');
    for (const file of roots) {
      assert.ok(cycle.violations.some(v => v.file === file && v.rule === 'transitive_internal_tool_reference'),
        `${order}: ${file}`);
    }
  }
});

function checkRuntimeLayers(t, scan) {
  const { dir: repoRoot, put } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, windowsHide: true });
  git('init', '-q');
  put('.gitignore', 'experiences/app/qa/\n');
  put('tools/private.js', 'module.exports = 1;');
  // Two layers wider than a batch. The final helper loops to the first one.
  for (let i = 0; i < 132; i++) {
    put(`experiences/app/src/${i}.js`, `require('../qa/${i}.js');`);
    put(`experiences/app/qa/${i}.js`, `require('./${(i + 1) % 132}.js');` +
      (i === 0 || i === 131 ? 'require("../../../tools/private.js");' : ''));
  }
  git('add', 'experiences', '.gitignore', 'tools/private.js');
  assert.equal(git('ls-files', '--others', '--exclude-standard').length, 0);
  const active = scan({ repoRoot }, 'runtime_internal_tool_reference');
  assert.equal(active.scannedSourceFiles, 264);
  assert.deepEqual(active.violations.map(v => v.file).sort(), ['experiences/app/qa/0.js', 'experiences/app/qa/131.js']);
  for (let i = 0; i < 132; i++) put(`experiences/app/src/${i}.js`, 'export {};');
  assert.equal(scan({ repoRoot }).scannedSourceFiles, 132);
  put('experiences/app/src/new.js', 'require("../qa/65.js");');
  const added = scan({ repoRoot }, 'runtime_internal_tool_reference');
  assert.equal(added.scannedSourceFiles, 265);
  assert.equal(added.violations.length, 2);
}

function checkRuntimeErrors(t, scan) {
  const { dir: repoRoot, put } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, windowsHide: true });
  git('init', '-q');
  put('.gitignore', 'experiences/app/ignored/\n');
  for (let i = 0; i < 131; i++) {
    const id = String(i).padStart(3, '0');
    put(`experiences/app/src/${id}.js`, `require('../ignored/${id}.html');`);
    put(`experiences/app/ignored/${id}.html`, i % 65 === 0 ? '<script type="importmap">{</script>' : '');
  }
  put('experiences/app/qa/check.js', 'require("../../../shared/broken.html");');
  put('shared/broken.html', '<script type="importmap">{</script>');
  git('add', 'experiences', '.gitignore', 'shared');
  for (const add of [false, true]) {
    if (add) put('experiences/app/src/new.js', 'require("../ignored/000.html");');
    const r = scan({ repoRoot }, 'parse_failed');
    const errors = r.violations.filter(v => v.rule === 'parse_failed').map(v => v.file);
    assert.deepEqual(errors, ['000', '065', '130'].map(s => `experiences/app/ignored/${s}.html`).concat('shared/broken.html'));
  }
}

// GitHub runners without a pinned binary still exercise both source graphs.
// Keep Rust parity as separate named cases for the installed Windows runner.
test('JavaScript checks cycles, new Git roots and the order of parse errors', t => {
  const previous = process.env.SYNK_CORTEX_NATIVE;
  try {
    process.env.SYNK_CORTEX_NATIVE = 'off';
    const scan = (options, rule) => {
      const result = checkSolioIsolation(options);
      assert.equal(result.meta.engine, 'js');
      assert.equal(result.exitCode, rule ? 2 : 0);
      if (rule) assert.ok(result.violations.some(v => v.rule === rule));
      return result;
    };
    checkRuntimeLayers(t, scan);
    checkRuntimeErrors(t, scan);
  } finally {
    if (previous === undefined) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = previous;
  }
});

test('parallel runtime layers follow ignored cycles and rebuild reachability after a root changes', native, t => checkRuntimeLayers(t, parity));
test('runtime and development errors are retained once in order with and without an extra Git root', native, t => checkRuntimeErrors(t, parity));

test('an untracked desktop manifest forces an ignored entry exactly once', native, t => {
  const { dir: repoRoot, put } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, windowsHide: true });
  git('init', '-q');
  put('experiences/demo/index.js', 'export {};');
  git('add', 'experiences');
  const entry = 'experiences/demo/qa/entry.js';
  put('.gitignore', entry + '\n');
  put(entry, 'require("../../../tools/private.js");');
  put('tools/private.js', 'module.exports = 1;');
  assert.equal(parity({ repoRoot }).scannedSourceFiles, 1);
  put('desktop/package.json', JSON.stringify({ main: '../experiences/demo/qa/entry' }));
  for (const ignore of [entry + '\n', '']) {
    put('.gitignore', ignore);
    const result = parity({ repoRoot }, 'runtime_internal_tool_reference');
    assert.equal(result.scannedSourceFiles, 3);
    assert.equal(result.violations.filter(v => v.file === entry).length, 1);
  }
});

test('ZIP comments, directory bounds, local names and Unicode Path fields are validated', native, t => {
  const { put } = fixture(t);
  const scan = (data, rule) => parity({ skipSource: true, bundlePaths: [put('archive.zip', data)] }, rule);
  const name = 'readme.txt';
  const sig = Buffer.from([80, 75, 5, 6]);
  scan(zip([{ name }], Buffer.concat([sig, Buffer.alloc(32, 65), sig])));
  scan(zip([{ name: '.env' }], Buffer.concat([sig, Buffer.alloc(18)])), 'corrupt_archive');
  for (const offset of [4, 6, 8, 12, 16, 20]) {
    const data = zip([{ name }]);
    data[data.length - 22 + offset] ^= 1;
    scan(data, 'corrupt_archive');
  }
  const short = zip([{ name }, { name: '.env' }]);
  for (const field of [8, 10]) short.writeUInt16LE(1, short.length - 22 + field);
  scan(short, 'corrupt_archive');
  scan(zip([{ name, localName: '.env' }]), 'corrupt_archive');
  scan(zip([{ name, localName: 'readme.key' }]), 'corrupt_archive');
  const unicode = value => {
    const b = Buffer.alloc(9 + Buffer.byteLength(value));
    b.writeUInt16LE(0x7075);
    b.writeUInt16LE(b.length - 4, 2);
    b[4] = 1;
    b.writeUInt32LE(crc32(Buffer.from(name)), 5);
    b.write(value, 9);
    return b;
  };
  for (const field of ['extra', 'localExtra']) {
    scan(zip([{ name, [field]: unicode(name) }]));
    const badCrc = unicode(name);
    badCrc[5] ^= 1;
    for (const bad of [unicode('.env'), unicode(name).subarray(0, 7), badCrc]) {
      scan(zip([{ name, [field]: bad }]), 'corrupt_archive');
    }
  }
  const paths = ['node_modules/pkg/Tools/오리진/data.json', 'Tools/오리진/foo.txt'];
  const verdict = scan(zip(paths.map(name => ({ name }))), 'bundle_forbidden_entry');
  assert.deepEqual(verdict.violations.map(v => v.reason), paths.map(() => 'corporate_internal:오리진'));
  const big = put('dist/main.js', '');
  fs.truncateSync(big, MAX_ARCHIVE_ENTRY_BYTES + 1);
  for (const file of [big, path.dirname(big)]) parity({ skipSource: true, bundlePaths: [file] }, 'archive_entry_too_large');
});
