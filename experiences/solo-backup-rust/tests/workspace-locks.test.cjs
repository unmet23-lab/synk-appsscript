'use strict';
// The workspace's Cargo.lock is what scripts/build.ps1 ships. conditional-qa and workbackup-t2 build src-tauri and
// inventory from copies without the workspace file, with --locked, so those two folders keep a lock file of their own.
// The checks split the work so that nothing guesses what cargo would do:
// 1. compareLocks, a pure subgraph invariant: the folder's lock holds nothing its packages do not reach; every package it
//    reaches is in the workspace lock at the same version, source and checksum; the folder's root member keeps exactly
//    the same dependency edges, and every other reached package (backup-core, a path dependency that is not a member of
//    the copy, and every shared registry crate) keeps a subset of its workspace edges. The workspace may have more:
//    another member can turn on an optional dependency of a shared crate (engine's serde/derive through a registry crate),
//    and as a workspace member backup-core also locks its dev-dependencies and every optional feature.
// 2. checkManifest, static: the manifests of a folder copied alone inherit nothing from the workspace, name no path
//    outside the copied folder and use no [patch] or [replace].
// 3. cargoLocked, the manifest against the lock: real `cargo metadata --locked` (never --no-deps) on the workspace itself
//    and on each folder copied alone into os.tmpdir(), as conditional-qa copies it. Offline first; any offline failure
//    other than a missing cargo is retried online, and any online failure fails. Nothing is excused: no cargo, no
//    network or a timeout fails the test. A pass must leave Cargo.lock byte for byte as it was, resolve a non-empty graph
//    and find its workspace root where expected (not a workspace further up).
// After a dependency change: copy the workspace Cargo.lock over the folder's own, copy that folder (with contract/ and
// engine/src/move-apps.json) out of the workspace, run `cargo metadata` there, and bring its Cargo.lock back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const APP = path.join(__dirname, '..');
const REPO = path.join(APP, '..', '..');
const read = file => fs.readFileSync(path.join(APP, file), 'utf8').replace(/\r\n/g, '\n');

// The folders built from a copy alone: their lock file and the packages they build, the copy's root member first.
const ALONE = [
  ['src-tauri/Cargo.lock', ['solo-work-backup-rust', 'backup-core']],
  ['inventory/Cargo.lock', ['work-backup-inventory']],
];
const WORKSPACE_MEMBERS = ['src-tauri/backup-core', 'inventory', 'move-host', 'src-tauri', 'data-worker'];

// Every [[package]] of a Cargo.lock: name, version, source ('path' when none), checksum ('' when none) and the
// dependency entries as the lock spells them ("serde", "windows-sys 0.59.0" or "foo 0.1.0 (registry+...)").
function parseLock(text) {
  text = text.replace(/\r\n/g, '\n');
  return text.split(/\n\[\[package\]\]\n/).slice(1).map(block => {
    block = block.split(/\n\[(?!\[package\]\])[^\n]*\]\n/)[0]; // a trailing [metadata] table is not part of it
    const field = key => block.match(new RegExp(`^${key} = "([^"]*)"$`, 'm'))?.[1];
    const name = field('name');
    const version = field('version');
    assert.ok(name && version, `a [[package]] without name or version:\n${block}`);
    const list = block.match(/^dependencies = \[\n([\s\S]*?)^\]$/m);
    const deps = list ? list[1].split('\n').filter(line => line.trim()).map(line => {
      const entry = line.match(/^ "([^"]+)",$/);
      assert.ok(entry, `${name} ${version}: unreadable dependency line ${JSON.stringify(line)}`);
      return entry[1];
    }) : [];
    return { name, version, source: field('source') ?? 'path', checksum: field('checksum') ?? '', deps };
  });
}

const idOf = pkg => `${pkg.name}@${pkg.version}@${pkg.source}`;
const nameOfId = id => id.slice(0, id.indexOf('@'));

// One dependency entry → the one package of the same lock it names. No match or more than one fails.
function resolve(pkgs, spec, from) {
  const parts = spec.match(/^(\S+)(?: (\S+))?(?: \((.+)\))?$/);
  assert.ok(parts, `${from}: unreadable dependency ${JSON.stringify(spec)}`);
  const [, name, version, source] = parts;
  const found = pkgs.filter(pkg => pkg.name === name && (version === undefined || pkg.version === version)
    && (source === undefined || pkg.source === source));
  if (found.length !== 1) assert.fail(`${from}: dependency ${JSON.stringify(spec)} matches ${found.length} packages`);
  return found[0];
}

// The graph reached from the named packages: canonical id → source, checksum and the sorted canonical dependency ids.
function reached(text, own, label) {
  const pkgs = parseLock(text);
  const seen = new Map();
  const queue = own.map(name => {
    const found = pkgs.filter(pkg => pkg.name === name && pkg.source === 'path');
    if (found.length !== 1) assert.fail(`${label}: ${found.length} path packages named ${name}`);
    return found[0];
  });
  while (queue.length) {
    const pkg = queue.shift();
    const id = idOf(pkg);
    if (seen.has(id)) continue;
    const deps = pkg.deps.map(spec => resolve(pkgs, spec, `${label}: ${id}`));
    seen.set(id, { source: pkg.source, checksum: pkg.checksum, deps: deps.map(idOf).sort() });
    queue.push(...deps);
  }
  return { graph: Object.fromEntries([...seen].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))), all: pkgs.map(idOf) };
}

// The folder's lock as a subgraph of the workspace lock. own[0] is the copy's root member.
function compareLocks(aloneText, workspaceText, own, label) {
  const alone = reached(aloneText, own, `${label} (alone)`);
  const workspace = reached(workspaceText, own, `${label} (workspace)`);
  assert.deepEqual(alone.all.filter(id => !(id in alone.graph)), [], `${label}: packages nothing reaches`);
  const differs = (id, what) => `${label}: ${id} ${what} differs from the workspace lock`;
  for (const [id, node] of Object.entries(alone.graph)) {
    const wsNode = workspace.graph[id];
    assert.ok(wsNode, differs(id, 'reached from its packages (absent there)'));
    assert.equal(node.source, wsNode.source, differs(id, 'source'));
    assert.equal(node.checksum, wsNode.checksum, differs(id, 'checksum'));
    if (node.source === 'path' && nameOfId(id) === own[0]) {
      // A member in both: exactly the same edges.
      assert.deepEqual(node.deps, wsNode.deps, differs(id, 'dependency edges of the root member'));
    } else {
      // A non-member path dependency of the copy or a shared registry crate: every edge it has, the workspace may add.
      assert.deepEqual(node.deps.filter(d => !wsNode.deps.includes(d)), [], differs(id, 'edges the workspace drops'));
    }
  }
  return alone.graph;
}

test('the workspace members are the ones these checks know', () => {
  const members = read('Cargo.toml').match(/^members = \[\n([\s\S]*?)^\]$/m)[1].match(/"([^"]+)"/g)
    .map(member => member.slice(1, -1));
  assert.deepEqual(members, WORKSPACE_MEMBERS);
});

test('the lock files of the folders built alone are subgraphs of the workspace lock', () => {
  const workspace = read('Cargo.lock');
  assert.ok(parseLock(workspace).length > 100);
  for (const [file, own] of ALONE) {
    const graph = compareLocks(read(file), workspace, own, file);
    assert.ok(Object.keys(graph).length > own.length, `${file}: its packages reach no dependency`);
  }
});

// Synthetic locks for the comparison.
const REG = 'registry+https://github.com/rust-lang/crates.io-index';
const pkg = (name, version, deps = [], registry = true) => [
  '[[package]]', `name = "${name}"`, `version = "${version}"`,
  ...(registry ? [`source = "${REG}"`, `checksum = "${name}-${version}-sum"`] : []),
  ...(deps.length ? ['dependencies = [', ...deps.map(dep => ` "${dep}",`), ']'] : []),
].join('\n');
const lock = (...packages) => `# This file is automatically @generated by Cargo.\nversion = 4\n\n${packages.join('\n\n')}\n`;

test('the lock comparison reads the short spellings of a smaller lock as the same packages', () => {
  const alone = lock(pkg('work-backup-inventory', '0.1.0', ['serde', 'windows-sys'], false), pkg('serde', '1.0.229'),
    pkg('windows-sys', '0.59.0'));
  const workspace = lock(pkg('backup-core', '0.1.0', ['serde', 'windows-sys 0.59.0'], false), pkg('serde', '1.0.229'),
    pkg('windows-sys', '0.59.0'), pkg('windows-sys', '0.60.2'),
    pkg('work-backup-inventory', '0.1.0', ['serde', `windows-sys 0.59.0 (${REG})`], false));
  assert.doesNotThrow(() => compareLocks(alone, workspace, ['work-backup-inventory'], 'fixture'));
  // A git source with its revision is one more source spelling.
  const git = 'git+https://example.com/x.git?rev=abc#abc0123';
  const gitPkg = ['[[package]]', 'name = "x"', 'version = "0.2.0"', `source = "${git}"`].join('\n');
  const aloneGit = lock(pkg('work-backup-inventory', '0.1.0', ['x'], false), gitPkg);
  const wsGit = lock(pkg('work-backup-inventory', '0.1.0', [`x 0.2.0 (${git})`], false), gitPkg,
    pkg('x', '0.2.0'));
  assert.doesNotThrow(() => compareLocks(aloneGit, wsGit, ['work-backup-inventory'], 'fixture'));
  assert.throws(() => compareLocks(aloneGit, wsGit.replace(`x 0.2.0 (${git})`, `x 0.2.0 (${REG})`),
    ['work-backup-inventory'], 'fixture'), /differs/);
});

test('the lock comparison passes edges another member adds to a shared registry crate (engine via adapter)', () => {
  const own = ['work-backup-inventory'];
  const inventory = pkg('work-backup-inventory', '0.1.0', ['itoa', 'serde', 'windows-sys'], false);
  const alone = lock(inventory, pkg('itoa', '1.0.15'), pkg('serde', '1.0.229'), pkg('windows-sys', '0.59.0'));
  // engine turns on serde/derive only through the registry crate adapter; inventory's own lock has no serde_derive.
  const engine = pkg('engine', '0.1.0', ['adapter'], false);
  const union = lock(inventory, engine, pkg('adapter', '0.3.0', ['serde']), pkg('itoa', '1.0.15'),
    pkg('serde', '1.0.229', ['serde_derive']), pkg('serde_derive', '1.0.229'), pkg('windows-sys', '0.59.0'));
  assert.doesNotThrow(() => compareLocks(alone, union, own, 'fixture'));
  // serde's extra workspace edge may also point at a registry crate the folder's graph already holds.
  const intoHeld = lock(inventory, engine, pkg('adapter', '0.3.0', ['serde']), pkg('itoa', '1.0.15'),
    pkg('serde', '1.0.229', ['itoa', 'serde_derive']), pkg('serde_derive', '1.0.229'), pkg('windows-sys', '0.59.0'));
  assert.doesNotThrow(() => compareLocks(alone, intoHeld, own, 'fixture'));
});

test('the lock comparison lets backup-core gain workspace-only edges, never the root member', () => {
  const own = ['solo-work-backup-rust', 'backup-core'];
  const app = deps => pkg('solo-work-backup-rust', '0.9.1', deps, false);
  const core = deps => pkg('backup-core', '0.1.0', deps, false);
  const alone = lock(app(['backup-core', 'serde']), core(['serde']), pkg('serde', '1.0.229'));
  // As a workspace member backup-core also locks its dev-dependencies (tempfile).
  const devOnly = lock(app(['backup-core', 'serde']), core(['serde', 'tempfile']), pkg('serde', '1.0.229'),
    pkg('tempfile', '3.20.0'));
  assert.doesNotThrow(() => compareLocks(alone, devOnly, own, 'fixture'));
  // The root member with an edge more, or one fewer, in the workspace.
  const appMore = lock(app(['backup-core', 'serde', 'zeroize']), core(['serde']), pkg('serde', '1.0.229'),
    pkg('zeroize', '1.8.2'));
  assert.throws(() => compareLocks(alone, appMore, own, 'fixture'), /root member/);
  const aloneHeld = lock(app(['backup-core', 'serde']), core(['serde']), pkg('serde', '1.0.229', ['zeroize']),
    pkg('zeroize', '1.8.2'));
  const appMoreHeld = lock(app(['backup-core', 'serde', 'zeroize']), core(['serde']),
    pkg('serde', '1.0.229', ['zeroize']), pkg('zeroize', '1.8.2'));
  assert.throws(() => compareLocks(aloneHeld, appMoreHeld, own, 'fixture'), /root member/);
  const appFewer = lock(app(['backup-core']), core(['serde']), pkg('serde', '1.0.229'));
  assert.throws(() => compareLocks(alone, appFewer, own, 'fixture'), /root member/);
  // backup-core with an edge the workspace does not have.
  const coreFewer = lock(app(['backup-core', 'serde']), core([]), pkg('serde', '1.0.229'));
  assert.throws(() => compareLocks(alone, coreFewer, own, 'fixture'), /drops/);
});

test('the lock comparison refuses another version, checksum, a dropped edge, a stray package and an unknown name', () => {
  const own = ['work-backup-inventory'];
  const inventory = pkg('work-backup-inventory', '0.1.0', ['serde', 'windows-sys'], false);
  const alone = lock(inventory, pkg('serde', '1.0.229'), pkg('windows-sys', '0.59.0'));
  // inventory moved to windows-sys 0.60.2 in the workspace; backup-core keeps 0.59.0 there.
  const moved = lock(pkg('backup-core', '0.1.0', ['windows-sys 0.59.0'], false), pkg('serde', '1.0.229'),
    pkg('windows-sys', '0.59.0'), pkg('windows-sys', '0.60.2'),
    pkg('work-backup-inventory', '0.1.0', ['serde', 'windows-sys 0.60.2'], false));
  assert.throws(() => compareLocks(alone, moved, own, 'fixture'), /differs/);
  // A registry crate the workspace locks at another version.
  const bumped = lock(inventory, pkg('serde', '1.0.230'), pkg('windows-sys', '0.59.0'));
  assert.throws(() => compareLocks(alone, bumped, own, 'fixture'), /absent there/);
  // The same package with another checksum.
  assert.throws(() => compareLocks(alone, alone.replace('serde-1.0.229-sum', 'another-sum'), own, 'fixture'),
    /checksum/);
  // An edge of a shared registry crate the workspace lock no longer has, kept in the folder's lock.
  const kept = lock(inventory, pkg('serde', '1.0.229'), pkg('windows-sys', '0.59.0', ['serde']));
  assert.throws(() => compareLocks(kept, alone, own, 'fixture'), /drops/);
  // A package the folder's own lock holds but nothing reaches.
  const stray = lock(inventory, pkg('serde', '1.0.229'), pkg('windows-sys', '0.59.0'), pkg('zeroize', '1.8.2'));
  assert.throws(() => compareLocks(stray, alone, own, 'fixture'), /nothing reaches/);
  // A dependency entry that names no package, or two.
  const two = lock(pkg('work-backup-inventory', '0.1.0', ['windows-sys'], false), pkg('windows-sys', '0.59.0'),
    pkg('windows-sys', '0.60.2'));
  assert.throws(() => reached(two, own, 'fixture'), /matches 2 packages/);
  assert.throws(() => reached(lock(pkg('work-backup-inventory', '0.1.0', ['serde'], false)), own, 'fixture'),
    /matches 0 packages/);
});

// TOML without comments: a # outside a string starts one.
function withoutComments(toml) {
  return toml.replace(/\r\n/g, '\n').split('\n').map(line => {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quote) {
        if (c === '\\' && quote === '"') i++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '#') return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

const PATCH_OR_REPLACE = /^\s*\[\s*(?:patch|replace)\s*[.\]]/m;

// A manifest inside a folder copied alone: no workspace inheritance, no path outside the copied folder, and no [patch]
// or [replace]. dir is where the manifest sits inside that folder ('' or 'backup-core').
function checkManifest(toml, dir, label) {
  const text = withoutComments(toml);
  assert.doesNotMatch(text, /(?:^|[\s.{,])workspace\s*=\s*true\b/m, `${label}: inherits from the workspace`);
  assert.doesNotMatch(text, PATCH_OR_REPLACE, `${label}: uses [patch] or [replace]`);
  for (const [, , value] of text.matchAll(/\bpath\s*=\s*(['"])([^'"]+)\1/g)) {
    if (/^(?:[\\/]|[A-Za-z]:)/.test(value)) assert.fail(`${label}: absolute path ${value}`);
    const to = path.posix.normalize(path.posix.join(dir || '.', value.replace(/\\/g, '/')));
    if (to === '..' || to.startsWith('../')) assert.fail(`${label}: path ${value} leaves the folder copied alone`);
  }
}

const MANIFESTS = [['src-tauri/Cargo.toml', ''], ['src-tauri/backup-core/Cargo.toml', 'backup-core'], ['inventory/Cargo.toml', '']];

test('src-tauri and inventory build from a copy of their folder alone: no dependency path leaves it', () => {
  for (const [file, dir] of MANIFESTS) checkManifest(read(file), dir, file);
  // A [patch] in the workspace would change its lock and not the copies'.
  assert.doesNotMatch(withoutComments(read('Cargo.toml')), PATCH_OR_REPLACE, 'Cargo.toml: uses [patch] or [replace]');
});

test('the manifest check catches every spelling of workspace inheritance, a path leaving the folder and [patch]', () => {
  const bad = [
    ['serde.workspace=true', ''], ['serde = { workspace=true }', ''], ['workspace = true', ''],
    ['[package]\nedition.workspace = true', ''], ['serde = {version="1",workspace=true}', ''],
    ["shared = { path='../shared' }", ''], ['shared = { path = "../shared" }', ''], ['shared = {path="../shared"}', ''],
    ['shared = { path = "/opt/shared" }', ''], ['shared = { path = "\\\\server\\shared" }', ''],
    ['shared = { path = "C:\\\\shared" }', ''], ["shared = { path = 'c:/shared' }", ''],
    ['foo = { path = "../../foo" }', 'backup-core'], ['foo = { path = "./x/../../../foo" }', 'backup-core'],
    ['foo = { path = "..\\\\..\\\\foo" }', 'backup-core'], ['foo = { path = ".." }', ''],
    ['[patch.crates-io]\nserde = { git = "https://example.com/serde" }', ''], ['[replace]\n"serde:1.0.229" = {}', ''],
    ["  [ patch.'https://github.com/x/y' ]", ''],
  ];
  for (const [toml, dir] of bad) assert.throws(() => checkManifest(toml, dir, 'fixture'), undefined, toml);
  const good = [
    ['backup-core = { path = "backup-core" }', ''], ['x = { path = "../sibling" }', 'backup-core'],
    ['[lib]\npath = "src/lib.rs"', ''], ['# serde.workspace = true\n# path = "../x"\n# [patch.crates-io]', ''],
    ['tauri = { version = "2" } # workspace = true, path = "../x"', ''], ['url = "https://example.com/#workspace=true"', ''],
    ['[package]\nname = "patcher"', ''], ['[dependencies]\npatch = "1"', ''],
  ];
  for (const [toml, dir] of good) assert.doesNotThrow(() => checkManifest(toml, dir, 'fixture'), toml);
});

// Real cargo, through a runner the tests can replace: (args, manifest) → spawnSync's result.
function defaultRunner(args, manifest) {
  return spawnSync('cargo', args, {
    encoding: 'utf8', timeout: 15 * 60 * 1000, maxBuffer: 256 * 1024 * 1024, cwd: path.dirname(manifest),
  });
}

const ok = run => !run.error && run.signal === null && run.status === 0;
const how = run => (run.error ? `${run.error.code ?? ''} ${run.error.message}`
  : `status ${run.status}, signal ${run.signal}`) + (run.stderr ? `\n${run.stderr}` : '');

// One manifest through `cargo metadata --locked`, offline first and online on any offline failure. Every failure fails;
// a pass returns { mode: 'offline' | 'online', meta }.
function cargoLocked(manifest, label, { runner = defaultRunner, expectedWorkspaceRoot = null } = {}) {
  const lockPath = path.join(expectedWorkspaceRoot ?? path.dirname(manifest), 'Cargo.lock');
  assert.ok(fs.existsSync(lockPath), `${label}: no ${lockPath} to check`);
  const before = fs.readFileSync(lockPath);
  const tail = ['--format-version', '1', '--manifest-path', manifest];
  let mode = 'offline';
  let run = runner(['metadata', '--offline', '--locked', ...tail], manifest);
  if (run.error?.code === 'ENOENT') assert.fail(`${label}: cargo is not installed (${run.error.message})`);
  if (!ok(run)) {
    mode = 'online';
    const offline = run;
    run = runner(['metadata', '--locked', ...tail], manifest);
    if (!ok(run)) {
      assert.fail(`${label}: cargo metadata --locked refused or did not finish.\noffline: ${how(offline)}\nonline: ${how(run)}`);
    }
  }
  assert.ok(fs.readFileSync(lockPath).equals(before), `${label}: cargo metadata changed ${lockPath}`);
  let meta;
  try {
    meta = JSON.parse(run.stdout);
  } catch (error) {
    assert.fail(`${label}: cargo metadata printed no JSON (${error.message})`);
  }
  assert.ok(meta.packages?.length > 0, `${label}: cargo metadata listed no packages`);
  assert.ok(meta.resolve?.nodes?.length > 0, `${label}: cargo metadata resolved no dependency graph`);
  if (expectedWorkspaceRoot !== null) {
    assert.equal(typeof meta.workspace_root, 'string', `${label}: cargo metadata gave no workspace_root`);
    assert.equal(fs.realpathSync.native(meta.workspace_root), fs.realpathSync.native(expectedWorkspaceRoot),
      `${label}: cargo resolved another workspace`);
  }
  return { mode, meta };
}

// The names of the workspace members cargo found.
const memberNames = meta => meta.workspace_members
  .map(id => meta.packages.find(p => p.id === id)?.name ?? assert.fail(`no package for member ${id}`)).sort();

test('the workspace itself passes cargo metadata --locked, so the lock compared against is not stale', t => {
  const { mode, meta } = cargoLocked(path.join(APP, 'Cargo.toml'), 'workspace', { expectedWorkspaceRoot: APP });
  assert.deepEqual(memberNames(meta), ['backup-core', 'solo-work-backup-rust', 'work-backup-data',
    'work-backup-inventory', 'work-backup-move-host']);
  t.diagnostic(`workspace: cargo metadata --locked passed ${mode}`);
});

// The folder copied alone as conditional-qa copies it.
const COPIES = {
  'src-tauri': ['src-tauri', 'contract', 'engine/src/move-apps.json'],
  inventory: ['inventory'],
};

test('the copies here are the ones conditional-qa builds, with no toolchain or cargo config left behind', () => {
  const workflow = fs.readFileSync(path.join(REPO, '.github/workflows/conditional-qa.yml'), 'utf8');
  const folders = workflow.match(/foreach \(\$part in ([^)]+)\) \{ Copy-Item -Recurse -LiteralPath "experiences\/solo-backup-rust\/\$part"/);
  assert.ok(folders, 'conditional-qa: the folder copy line moved');
  assert.deepEqual(folders[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).sort(), ['contract', 'inventory', 'src-tauri']);
  assert.match(workflow, /Copy-Item -LiteralPath 'experiences\/solo-backup-rust\/engine\/src\/move-apps\.json'/);
  assert.deepEqual([...new Set(Object.values(COPIES).flat())].sort(),
    ['contract', 'engine/src/move-apps.json', 'inventory', 'src-tauri']);
  // Settings that would hold for the workspace and not for a copy outside it.
  for (const dir of [REPO, path.join(REPO, 'experiences'), APP]) {
    for (const file of ['rust-toolchain', 'rust-toolchain.toml', '.cargo/config', '.cargo/config.toml']) {
      assert.ok(!fs.existsSync(path.join(dir, file)), `${path.join(dir, file)} would not travel with the copy`);
    }
  }
});

function copyAlone(folder) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `workspace-locks-${folder}-`));
  for (const part of COPIES[folder]) {
    fs.mkdirSync(path.dirname(path.join(root, part)), { recursive: true });
    // Build output never travels with the copy (the workflow copies a fresh checkout).
    fs.cpSync(path.join(APP, part), path.join(root, part), {
      recursive: true,
      filter: from => !['target', 'node_modules'].includes(path.basename(from)) || path.dirname(from) !== path.join(APP, part),
    });
  }
  assert.ok(!fs.existsSync(path.join(root, 'Cargo.toml')) && !fs.existsSync(path.join(root, 'Cargo.lock')),
    `${folder}: the copy root holds a workspace file`);
  return root;
}

test('src-tauri and inventory copied alone outside the repository pass cargo metadata --locked', t => {
  const expectedMembers = { 'src-tauri': ['solo-work-backup-rust'], inventory: ['work-backup-inventory'] };
  for (const folder of Object.keys(COPIES)) {
    const root = copyAlone(folder);
    try {
      const { mode, meta } = cargoLocked(path.join(root, folder, 'Cargo.toml'), `${folder} copied alone`,
        { expectedWorkspaceRoot: path.join(root, folder) });
      assert.deepEqual(memberNames(meta), expectedMembers[folder]);
      if (folder === 'src-tauri') {
        // backup-core resolves as a path dependency of the copy, not a member.
        const core = meta.packages.filter(p => p.name === 'backup-core');
        assert.equal(core.length, 1);
        assert.equal(core[0].source, null);
        assert.ok(!meta.workspace_members.includes(core[0].id));
      }
      t.diagnostic(`${folder}: cargo metadata --locked passed ${mode}`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

// A fake cargo: the runs it answers in turn, and the argument lists it was given.
function fakeRunner(...answers) {
  const calls = [];
  const runner = args => {
    calls.push(args);
    const answer = answers[calls.length - 1];
    assert.ok(answer, `unexpected cargo run ${calls.length}: ${args.join(' ')}`);
    return typeof answer === 'function' ? answer(args) : { error: undefined, signal: null, stdout: '', stderr: '', ...answer };
  };
  return { runner, calls };
}

test('cargoLocked fails closed on every way cargo can fail, and takes an online pass after an offline miss', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-locks-runner-'));
  try {
    const app = path.join(root, 'app');
    fs.mkdirSync(app);
    const manifest = path.join(app, 'Cargo.toml');
    fs.writeFileSync(manifest, '[package]\nname = "app"\nversion = "0.1.0"\n');
    fs.writeFileSync(path.join(app, 'Cargo.lock'), lock(pkg('app', '0.1.0', [], false)));
    const json = (workspaceRoot, extra = {}) => JSON.stringify({
      packages: [{ id: 'app', name: 'app', source: null }], workspace_members: ['app'],
      resolve: { nodes: [{ id: 'app', deps: [] }] }, workspace_root: workspaceRoot, ...extra,
    });
    const passed = { status: 0, stdout: json(app) };
    const miss = { status: 101, stderr: 'error: no matching package named `serde` found\n... offline mode (--offline)' };
    const opts = runner => ({ runner, expectedWorkspaceRoot: app });
    const offlineArgs = ['metadata', '--offline', '--locked', '--format-version', '1', '--manifest-path', manifest];
    const onlineArgs = ['metadata', '--locked', '--format-version', '1', '--manifest-path', manifest];

    // Offline pass: one run, the exact arguments, never --no-deps.
    let fake = fakeRunner(passed);
    assert.equal(cargoLocked(manifest, 'fake', opts(fake.runner)).mode, 'offline');
    assert.deepEqual(fake.calls, [offlineArgs]);
    // Offline cache miss, online pass.
    fake = fakeRunner(miss, passed);
    assert.equal(cargoLocked(manifest, 'fake', opts(fake.runner)).mode, 'online');
    assert.deepEqual(fake.calls, [offlineArgs, onlineArgs]);
    assert.ok(fake.calls.flat().every(arg => arg !== '--no-deps'));

    // 1. No cargo: failed at once, not retried.
    fake = fakeRunner({ status: null, error: Object.assign(new Error('spawn cargo ENOENT'), { code: 'ENOENT' }) });
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fake.runner)), /not installed/);
    assert.equal(fake.calls.length, 1);
    // 2. Offline miss, then no network online.
    fake = fakeRunner(miss, { status: 101, stderr: 'error: failed to get `serde`\nCaused by: Could not resolve host: index.crates.io' });
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fake.runner)), /Could not resolve host/);
    assert.equal(fake.calls.length, 2);
    // 3. Killed by a signal or a timeout, offline and online.
    const killed = { status: null, signal: 'SIGTERM' };
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner(killed, killed).runner)), /SIGTERM/);
    const timedOut = { ...killed, error: Object.assign(new Error('spawnSync cargo ETIMEDOUT'), { code: 'ETIMEDOUT' }) };
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner(miss, timedOut).runner)), /ETIMEDOUT/);
    // A status 0 that came with an error or a signal is not a pass either.
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner({ ...passed, signal: 'SIGKILL' },
      { ...passed, signal: 'SIGKILL' }).runner)));
    // 4. The workspace root found further up (a workspace above the copy).
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner({ status: 0, stdout: json(root) }).runner)),
      /another workspace/);
    // An empty graph (as --no-deps would give), no JSON, and a lock cargo rewrote.
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner({ status: 0, stdout: json(app, { resolve: null }) })
      .runner)), /no dependency graph/);
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner({ status: 0, stdout: json(app, { packages: [] }) })
      .runner)), /no packages/);
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner({ status: 0, stdout: 'warning: not json' }).runner)),
      /no JSON/);
    const rewriting = () => {
      fs.appendFileSync(path.join(app, 'Cargo.lock'), '\n');
      return { error: undefined, signal: null, status: 0, stdout: json(app), stderr: '' };
    };
    assert.throws(() => cargoLocked(manifest, 'fake', opts(fakeRunner(rewriting).runner)), /changed/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('real cargo passes a lock that matches its Cargo.toml and refuses one the Cargo.toml has outgrown', () => {
  // Path crates only, so cargo needs neither the cache nor the network.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-locks-synthetic-'));
  try {
    const crate = (dir, name, deps = '') => {
      fs.mkdirSync(path.join(root, dir, 'src'), { recursive: true });
      fs.writeFileSync(path.join(root, dir, 'Cargo.toml'),
        `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n${deps}`);
      fs.writeFileSync(path.join(root, dir, 'src', 'lib.rs'), '');
    };
    crate('app', 'app', 'helper = { path = "helper" }\n');
    crate('app/helper', 'helper');
    const app = path.join(root, 'app');
    const manifest = path.join(app, 'Cargo.toml');
    fs.writeFileSync(path.join(app, 'Cargo.lock'), lock(pkg('app', '0.1.0', ['helper'], false), pkg('helper', '0.1.0', [], false)));
    const { mode, meta } = cargoLocked(manifest, 'synthetic', { expectedWorkspaceRoot: app });
    assert.equal(mode, 'offline');
    assert.deepEqual(memberNames(meta), ['app']);
    // The lock from before helper was added.
    const stale = lock(pkg('app', '0.1.0', [], false));
    fs.writeFileSync(path.join(app, 'Cargo.lock'), stale);
    assert.throws(() => cargoLocked(manifest, 'synthetic', { expectedWorkspaceRoot: app }), /refused or did not finish/);
    assert.equal(fs.readFileSync(path.join(app, 'Cargo.lock'), 'utf8'), stale);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
