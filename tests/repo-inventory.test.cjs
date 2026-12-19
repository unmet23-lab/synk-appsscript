'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, before, after } = require('node:test');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const { inventory } = require('../tools/lib/knowledge-files.js');

const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-bin-'));
const pinsPath = path.join(binDir, 'test-manifest.json');
const pin = { binDir, pinsPath };
const base = { ...process.env, XDG_CONFIG_HOME: binDir };
for (const k of Object.keys(base)) if (/^GIT_/i.test(k)) delete base[k];
const env = { ...base, SYNK_CORTEX_NATIVE: 'require' };
const auto = { ...base, SYNK_CORTEX_NATIVE: 'auto' };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, {
  env: base, windowsHide: true, encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 << 20, ...opts,
});

before(() => {
  let exe = process.env.SYNK_CORTEX_TEST_EXE;
  if (!exe) {
    const out = run('cargo', ['build', '--locked', '--release', '--bin', 'synk-cortex', '--message-format=json'], {
      cwd: path.resolve(__dirname, '../tools'),
    });
    exe = out.trim().split('\n').map((line) => JSON.parse(line)).find((x) => x.target?.name === 'synk-cortex' && x.executable).executable;
  }
  const bytes = fs.readFileSync(exe);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  fs.copyFileSync(exe, path.join(binDir, bridge.hashedBinaryName(sha256)));
  fs.writeFileSync(pinsPath, JSON.stringify({
    schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
    binaries: { [bridge.platformKey()]: { sha256, size: bytes.length } },
  }));
  assert.ok(bridge.verifyForCommand(pinsPath, binDir, 'repo-inventory').available);
});
after(() => fs.rmSync(binDir, { recursive: true, force: true }));

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-repo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'repo');
  fs.mkdirSync(root);
  const git = (...args) => run('git', ['-C', root, ...args]);
  git('init', '-q', '--template=');
  const write = (file, data = '') => {
    const dest = path.join(root, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
  };
  return { root, dir, git, write };
}

function expected(root) {
  const names = (...args) => [...new Set(run('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false',
    '-C', root, 'ls-files', '-z', ...args]).split('\0').filter(Boolean))].sort();
  return { tracked: names('--cached'), others: names('--others', '--exclude-standard') };
}

const native = (root, opts = {}) => bridge.repoInventory(root, { ...pin, env, ...opts });

function parity(root) {
  const actual = native(root);
  assert.equal(actual.engine, 'rust');
  assert.deepEqual(actual, expected(root));
  return actual;
}

function fallback(root, overrides = {}) {
  for (const includeUntracked of [false, true]) {
    assert.equal(native(root, { includeUntracked, env: { ...auto, ...overrides } }), null);
    assert.throws(() => native(root, { includeUntracked, env: { ...env, ...overrides } }),
      { code: 'CORTEX_INVENTORY_FALLBACK_GIT' });
  }
}

function localBridge(t, mode) {
  const original = bridge.repoInventory;
  const previous = process.env.SYNK_CORTEX_NATIVE;
  t.after(() => {
    if (previous === undefined) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = previous;
  });
  process.env.SYNK_CORTEX_NATIVE = mode;
  return t.mock.method(bridge, 'repoInventory', (root, opts) =>
    original(root, { ...opts, ...pin, env: { ...opts.env, XDG_CONFIG_HOME: binDir } }));
}

test('v2/v3/v4, UTF-16 순서, 삭제된 추적 파일과 추적 전용 무프로세스 조회', (t) => {
  const { root, write, git } = fixture(t);
  parity(root);
  for (const file of ['일반.md', 'docs/😀.md', 'docs/ｱ.md', 'gone.md']) write(file);
  git('add', '-A');
  fs.unlinkSync(path.join(root, 'gone.md'));
  write('미추적.md');
  for (const version of [2, 3, 4]) {
    if (version === 3) git('update-index', '--skip-worktree', '일반.md');
    git('update-index', '--index-version', String(version));
    assert.equal(fs.readFileSync(path.join(root, '.git/index')).readUInt32BE(4), version);
    const { tracked } = parity(root);
    const noGit = Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() !== 'PATH'));
    const only = native(root, { includeUntracked: false, env: { ...noGit, PATH: binDir } });
    assert.deepEqual(only, { tracked });
  }
});

test('중첩 규칙, 부정과 앵커, 디렉터리와 **, 전역 및 저장소 제외, 추적된 무시 파일', (t) => {
  const { root, dir, git, write } = fixture(t);
  write('docs/keep.log');
  write('docs/dir/kept.md');
  write('docs/a/tracked');
  git('add', '-A');
  const global = path.join(dir, 'global.ignore');
  fs.writeFileSync(global, '*.global\n*.override\n');
  git('config', 'core.excludesfile', global);
  write('.git/info/exclude', '*.local\n!docs/allow.override\n');
  write('.gitignore', '*.log\r\ndocs/a/**/b\r\ndir/\r\n/anchor\r\n*.bin\r\n!docs/ok.bin\r\n');
  write('docs/.gitignore', '!show.log\n/hidden\n!allow.local\n');
  for (const file of ['docs/dir/skipped', 'docs/bad.log', 'docs/show.log', 'docs/hidden', 'docs/sub/hidden',
    'docs/allow.local', 'docs/omit.local', 'docs/ok.bin', 'docs/skip.bin', 'docs/a/b', 'docs/a/x/y/b',
    'docs/a/x/b2', 'docs/한글.md', 'docs/allow.override', 'docs/omit.global', 'docs/UPPER.LOG', 'docs/anchor',
    'anchor', 'untouched/new.md', 'docs/sub/.gitignore', 'docs/sub/a.txt']) write(file);
  write('docs/sub/.gitignore', '*.txt\n');
  for (const value of ['true', 'false']) {
    git('config', 'core.ignorecase', value);
    parity(root);
  }
  const mock = localBridge(t, 'require');
  const result = inventory(root);
  const { tracked, others } = expected(root);
  assert.deepEqual(result, { files: [...tracked, ...others].sort(), tracked: new Set(tracked), errors: [] });
  assert.equal(mock.mock.calls[0].result.engine, 'rust');
  process.env.SYNK_CORTEX_NATIVE = 'off';
  assert.deepEqual(inventory(root), result);
  assert.equal(mock.mock.callCount(), 1);
});

test('**/ 리터럴은 .gitignore와 같은 깊이와 하위 경로에서 Git과 일치한다', (t) => {
  const { root, write } = fixture(t);
  for (const prefix of ['', 'a/', 'a/b/', 'nested/', 'nested/a/']) {
    for (const file of ['foo.txt', 'xfoo.txt', 'build/out', 'xbuild/out', 'foo/bar', 'xfoo/bar',
      'keep.log', 'xkeep.log', 'drop.log', 'node_modules/pkg', 'b.txt']) write(prefix + file);
  }
  for (const scope of ['', 'nested/']) {
    if (scope) write('.gitignore', '');
    for (const rule of ['**/foo.txt', '/**/foo.txt']) {
      write(scope + '.gitignore', rule + '\n**/build/\n**/foo/bar\n**/node_modules/\n*.log\n!**/keep.log\n');
      const { others } = parity(root);
      for (const prefix of [scope, scope + 'a/']) {
        assert.ok(others.includes(prefix + 'keep.log'));
        assert.ok(!others.includes(prefix + 'foo.txt'));
      }
    }
  }
});

test('훅에서 inventory는 require와 auto 모두 Git 환경을 비운 채 네이티브를 쓴다', (t) => {
  const { root, git, write } = fixture(t);
  write('tracked');
  git('add', '-A');
  write('other');
  const mock = localBridge(t, 'require');
  for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_COMMON_DIR']) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    process.env[key] = path.join(root, 'unrelated');
  }
  for (const mode of ['require', 'auto']) {
    process.env.SYNK_CORTEX_NATIVE = mode;
    assert.deepEqual(inventory(root), { files: ['other', 'tracked'], tracked: new Set(['tracked']), errors: [] });
    const call = mock.mock.calls.at(-1);
    assert.equal(call.result.engine, 'rust');
    assert.deepEqual(Object.keys(call.arguments[1].env).filter(k => /^GIT_/i.test(k)), ['GIT_OPTIONAL_LOCKS']);
  }
});

test('auto는 기한 초과와 손상된 응답도 Git으로 복구하고 require는 원래 오류를 던진다', (t) => {
  const { root, git, write } = fixture(t);
  write('tracked');
  git('add', '-A');
  write('other');
  const mock = localBridge(t, 'auto');
  for (const code of ['CORTEX_DEADLINE_EXCEEDED', 'INVALID_SCAN_RESULT']) {
    const failure = Object.assign(new Error(code), { code });
    mock.mock.mockImplementation(() => { throw failure; });
    process.env.SYNK_CORTEX_NATIVE = 'auto';
    assert.deepEqual(inventory(root), { files: ['other', 'tracked'], tracked: new Set(['tracked']), errors: [] });
    assert.deepEqual(inventory(path.join(root, 'absent')).errors, [{ kind: 'git-inventory-unavailable' }]);
    process.env.SYNK_CORTEX_NATIVE = 'require';
    assert.throws(() => inventory(root), error => error === failure);
  }
});

test('일반 링크는 이름만 남기고 중첩 저장소는 Git과 같은 경계에서 멈춘다', (t) => {
  const { root, dir, git, write } = fixture(t);
  write('docs/tracked');
  git('add', '-A');
  const outside = path.join(dir, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'file'), 'outside');
  fs.symlinkSync(outside, path.join(root, 'docs/link-dir'), 'dir');
  fs.symlinkSync(path.join(outside, 'file'), path.join(root, 'docs/link-file'), 'file');
  git('init', '-q', '--template=', 'docs/sub');
  write('docs/sub/missing.md');
  if (process.platform === 'win32') {
    write('.gitignore', 'junction/\n');
    fs.symlinkSync(outside, path.join(root, 'docs/junction'), 'junction');
  }
  const result = parity(root);
  assert.ok(result.others.includes('docs/sub/'));
  assert.ok(result.others.includes('docs/link-dir'));
  assert.ok(result.others.includes('docs/link-file'));
  assert.ok(!result.others.includes('docs/link-dir/file'));
});

test('linked worktree의 공통 제외와 역참조 검증', (t) => {
  const { root, dir, git, write } = fixture(t);
  const linked = path.join(dir, 'linked');
  git('worktree', 'add', '--orphan', '-b', 'inventory', linked);
  fs.writeFileSync(path.join(linked, 'tracked'), '');
  run('git', ['-C', linked, 'add', 'tracked']);
  fs.writeFileSync(path.join(linked, 'hidden'), '');
  fs.writeFileSync(path.join(linked, 'visible'), '');
  write('.git/info/exclude', 'hidden\n');
  assert.deepEqual(parity(linked).others, ['visible']);
  write('.git/worktrees/linked/gitdir', path.join(root, '.git'));
  fallback(linked);
});

test('외부 Git 환경, 미지원 인덱스와 경로, .git 또는 index 링크는 Git에 맡긴다', (t) => {
  const { root, dir, git, write } = fixture(t);
  write('file.md');
  git('add', '-A');
  for (const key of ['GIT_INDEX_FILE', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR']) fallback(root, { [key]: root });
  const index = path.join(root, '.git/index');
  const data = fs.readFileSync(index);
  for (const change of [
    (buf) => buf.writeUInt32BE(5, 4),
    (buf) => buf.writeUInt32BE(0o040000, 12 + 24),
    (buf) => buf.write('../x.md', 12 + 62),
    (buf) => buf.write('a"bc.md', 12 + 62),
    (buf) => buf.write('a\\bc.md', 12 + 62),
    (buf) => buf.write('a\nbc.md', 12 + 62),
  ]) {
    const corrupt = Buffer.from(data);
    change(corrupt);
    fs.writeFileSync(index, corrupt);
    fallback(root);
  }
  for (const tag of ['link', 'ZZZZ']) {
    fs.writeFileSync(index, Buffer.concat([data.subarray(0, -20), Buffer.from(tag), Buffer.alloc(4), data.subarray(-20)]));
    fallback(root);
  }
  const other = path.join(dir, 'index');
  fs.writeFileSync(other, data);
  fs.unlinkSync(index);
  fs.symlinkSync(other, index, 'file');
  fallback(root);
  fs.unlinkSync(index);
  fs.writeFileSync(index, data);
  const moved = path.join(dir, 'git');
  fs.renameSync(path.join(root, '.git'), moved);
  fs.symlinkSync(moved, path.join(root, '.git'), 'dir');
  fallback(root);
});

test('충돌 스테이지 중복 제거, 지원하지 않는 규칙은 auto에서 Git으로, require에서 예외로', (t) => {
  const { root, git, write } = fixture(t);
  write('conflict');
  const hash = git('hash-object', '-w', 'conflict').trim();
  run('git', ['-C', root, 'update-index', '--index-info'], {
    input: [1, 2, 3].map((stage) => '100644 ' + hash + ' ' + stage + '\tconflict\n').join(''),
  });
  assert.deepEqual(parity(root).tracked, ['conflict']);
  write('.gitignore', 'with\\ space\n');
  write('with space');
  const mock = localBridge(t, 'auto');
  assert.deepEqual(inventory(root).files, ['.gitignore', 'conflict']);
  assert.equal(mock.mock.calls[0].result, null);
  process.env.SYNK_CORTEX_NATIVE = 'require';
  assert.throws(() => inventory(root), { code: 'CORTEX_INVENTORY_FALLBACK_GIT' });
});

test('문서상태와 시스템건강이 각각 전체 목록과 추적 목록을 사용한다', (t) => {
  const { root, dir, write, git } = fixture(t);
  write('docs/등록.md', '# 등록');
  write('docs/문서_지도.md', '[등록](등록.md)');
  git('add', '-A');
  write('docs/작업중.md', '# 작업 중');
  const { query } = require('../tools/문서상태.js');
  const { 재기 } = require('../tools/시스템건강.js');
  const mock = localBridge(t, 'auto');
  const docs = query({ root, all: true });
  const health = 재기({
    저장소: root, 공용: dir, 운영: dir, 보관함: dir, 기준날: '2026-12-19',
    윈도예약조회: () => null,
  });
  assert.deepEqual(mock.mock.calls.map((c) => c.arguments[1].includeUntracked), [true, false]);
  assert.ok(mock.mock.calls.every((c) => c.result?.engine === 'rust'));
  const hash = createHash('sha256').update(expected(root).tracked.join('\n')).digest('hex').slice(0, 16);
  assert.equal(health.지침.트리해시, hash);
  assert.equal(health.지침.작업본깨끗, false);
  process.env.SYNK_CORTEX_NATIVE = 'off';
  assert.deepEqual(query({ root, all: true }), docs);
});

test('문서 자동 목록은 루트 JS와 docs 문서만 열고 제외 규칙과 UTF-16 순서를 지킨다', (t) => {
  const { root, dir, git, write } = fixture(t);
  const scan = (env) => bridge.docGraphScan({ root, autoInventory: true, ...pin, env });
  for (const file of ['docs/추적.txt', 'docs/gone.md', 'root.JS', 'tools/file.js']) write(file);
  git('add', '-A');
  fs.unlinkSync(path.join(root, 'docs/gone.md'));
  // If the scoped walk descends into tools, its unsupported rule forces a fallback.
  write('tools/.gitignore', 'with\\ space\n');
  const global = path.join(dir, 'global.ignore');
  fs.writeFileSync(global, 'global.md\n');
  git('config', 'core.excludesfile', global);
  write('.git/info/exclude', 'local.md\n');
  write('.gitignore', '*.txt\nignore.js\n');
  write('docs/.gitignore', '!show.txt\n');
  write('docs/deep/.gitignore', 'omit.md\n');
  for (const f of ['docs/😀.MD', 'docs/ｱ.md', 'docs/omit.txt', 'docs/show.txt', 'docs/global.md',
    'docs/first.html', 'docs/local.md', 'docs/deep/omit.md', 'docs/deep/ok.HTML', 'docs/pixelart_draft/x.md',
    'docs/_구본/old.md', 'docs/_archive/a.md', 'docs/worktrees/b.md', '세션보드_아카이브.js',
    'root.md', 'root.cjs', 'other.js', 'ignore.js', 'config.json', 'other/doc.md']) write(f);
  const result = scan(env);
  assert.equal(result.engine, 'rust');
  const tracked = ['docs/추적.txt', 'root.JS'];
  const names = [...tracked, 'docs/😀.MD', 'docs/ｱ.md', 'docs/show.txt', 'docs/first.html', 'docs/deep/ok.HTML', 'other.js'].sort();
  assert.deepEqual(result.docs.map(d => [d.rel, d.tracked]), names.map(f => [f, tracked.includes(f)]));
  assert.deepEqual(result.scanErrors, [{ file: 'docs/gone.md', kind: 'read-unavailable' }]);
  const { build } = require('../tools/doc-graph.js');
  const graph = (mode) => {
    const g = build({ root, env: { ...env, SYNK_CORTEX_NATIVE: mode }, ...pin });
    return JSON.stringify({ ...g, docs: [...g.docs.values()].map(({ text, ...doc }) => doc),
      derivedOf: [...g.derivedOf], canons: g.canons.map(({ text, ...doc }) => doc) });
  };
  const baseline = graph('off');
  const calls = t.mock.method(bridge, 'docGraphScan');
  const listing = t.mock.method(bridge, 'repoInventory');
  assert.equal(graph('require'), baseline);
  assert.equal(calls.mock.callCount(), 1);
  assert.equal(calls.mock.calls[0].arguments[0].autoInventory, true);
  assert.equal(calls.mock.calls[0].result.engine, 'rust');
  assert.equal(listing.mock.callCount(), 0);
  write('docs/deep/.gitignore', 'with\\ space\n');
  assert.equal(scan(auto), null);
  assert.throws(() => scan(env), { code: 'CORTEX_INVENTORY_FALLBACK_GIT' });
});

test('자동 목록의 skip-worktree와 희소 체크아웃은 명시 목록으로 넘긴다', (t) => {
  const { root, git, write } = fixture(t);
  write('docs/source.md');
  git('add', '-A');
  const scan = (env) => bridge.docGraphScan({ root, autoInventory: true, ...pin, env });
  git('update-index', '--skip-worktree', 'docs/source.md');
  assert.equal(scan(auto), null);
  assert.throws(() => scan(env), { code: 'CORTEX_INVENTORY_FALLBACK_GIT' });
  parity(root);
  git('update-index', '--no-skip-worktree', 'docs/source.md');
  git('config', 'core.sparseCheckout', 'true');
  assert.equal(scan(auto), null);
  assert.throws(() => scan(env), { code: 'CORTEX_INVENTORY_FALLBACK_GIT' });
});
