'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { scanProject } = require('../src/harness-clean-scan.cjs');
const { LIMITS } = require('../src/harness-clean-fs.cjs');

function fixture(t, files) {
  const temporary = fs.realpathSync.native(os.tmpdir());
  const root = fs.mkdtempSync(path.join(temporary, '솔리오 scan '));
  t.after(() => {
    assert.equal(path.dirname(root), temporary);
    fs.rmSync(root, { recursive: true, force: true });
  });
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return root;
}

function inspect(t, files, options) {
  return scanProject(fixture(t, files), options);
}

function file(report, name) {
  const result = report.files.find(item => item.path === name);
  assert.ok(result, 'missing report row for ' + name);
  return result;
}

test('an isolated source file has an exact byte digest and a line-based orphan explanation', t => {
  const bytes = Buffer.from('\ufeff// 세대\r\n');
  const report = inspect(t, { 'main.js': '', '오래된 도구.cjs': bytes });
  const row = file(report, '오래된 도구.cjs');
  assert.equal(row.category, 'orphan');
  assert.equal(row.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(row.evidence.map(({ path, line }) => [path, line]), [['오래된 도구.cjs', 1]]);
});

test('explicit entry reaches a nested module by a normalized relative path', t => {
  const report = inspect(t, { 'jobs/start.ts': 'import "../lib/./job";', 'lib/job.ts': '' }, { entryPoints: ['jobs/start.ts'] });
  assert.equal(file(report, 'lib/job.ts').category, 'reachable');
  assert.equal(file(report, 'lib/job.ts').evidence[0].path, 'jobs/start.ts');
});

test('unknown explicit entry aborts scanning instead of blessing a different graph', t => {
  const dir = fixture(t, { 'index.js': '' });
  assert.throws(() => scanProject(dir, { entryPoints: ['absent.js'] }));
  assert.throws(() => scanProject(dir, { entryPoints: ['../index.js'] }));
});

test('directory require follows index modules without touching the runtime loader', t => {
  const report = inspect(t, { 'main.js': "require('./library');", 'library/index.cjs': "require('./leaf');", 'library/leaf.js': '' });
  assert.equal(file(report, 'library/leaf.js').category, 'reachable');
});

test('runtime cycle terminates and both files are reachable', t => {
  const report = inspect(t, { 'main.js': "require('./a');", 'a.cjs': "require('./b');", 'b.cjs': "require('./a');" });
  assert.equal(file(report, 'a.cjs').category, 'reachable');
  assert.equal(file(report, 'b.cjs').category, 'reachable');
  assert.equal(report.graph.fileEdges.length, 3);
});

test('unreachable cycle remains a candidate group with both inbound edges retained', t => {
  const report = inspect(t, { 'main.js': '', 'a.cjs': "require('./b');", 'b.cjs': "require('./a');" });
  assert.equal(file(report, 'a.cjs').category, 'orphan');
  assert.equal(file(report, 'b.cjs').category, 'orphan');
  assert.deepEqual(new Set(report.graph.fileEdges.map(e => e.from + '>' + e.to)), new Set(['a.cjs>b.cjs', 'b.cjs>a.cjs']));
});

test('duplicate extensionless options are all protected', t => {
  const report = inspect(t, { 'index.mjs': "import './codec';", 'codec.mjs': '', 'codec.ts': '' });
  assert.equal(file(report, 'codec.mjs').category, 'reachable');
  assert.equal(file(report, 'codec.ts').category, 'reachable');
});

test('TypeScript output extension resolves to source with NodeNext spelling', t => {
  const report = inspect(t, { 'index.mts': 'import "./feature.mjs";', 'feature.mts': '' });
  assert.equal(file(report, 'feature.mts').category, 'reachable');
});

test('protected test trees propagate to helpers outside the tests directory', t => {
  const report = inspect(t, { 'index.js': '', 'tests/check.test.cjs': "require('../lib/t');", 'lib/t.js': "require('./inside');", 'lib/inside.ts': '' });
  assert.equal(file(report, 'lib/inside.ts').category, 'test-only');
});

test('runtime path wins over a test-only path', t => {
  const report = inspect(t, { 'index.js': "require('./common');", 'common.js': '', 'item.test.js': "require('./common');" });
  assert.equal(file(report, 'common.js').category, 'reachable');
});

test('npm bin map exposes a CLI and its dependencies with manifest line evidence', t => {
  const report = inspect(t, { 'package.json': '{\n  "bin": {\n    "job": "tools/run.cjs"\n  }\n}', 'tools/run.cjs': "require('./worker');", 'tools/worker.ts': '' });
  assert.equal(file(report, 'tools/run.cjs').evidence[0].line, 3);
  assert.equal(file(report, 'tools/worker.ts').category, 'reachable');
});

test('conditional package exports expose all local branches', t => {
  const report = inspect(t, { 'package.json': '{"exports":{".":{"require":"./api.cjs","import":"./api.mjs"}}}', 'api.cjs': '', 'api.mjs': '' });
  assert.equal(file(report, 'api.cjs').category, 'reachable');
  assert.equal(file(report, 'api.mjs').category, 'reachable');
});

test('script graph represents npm run and a quoted path containing spaces and Korean', t => {
  const report = inspect(t, {
    'package.json': JSON.stringify({ scripts: { start: 'npm run build', build: 'node "도구 모음/만들기.cjs"' } }, null, 2),
    '도구 모음/만들기.cjs': "require('./묶음');", '도구 모음/묶음.js': '',
  });
  assert.ok(report.graph.scriptEdges.some(e => e.fromScript === 'start' && e.toScript === 'build'));
  assert.ok(report.graph.scriptEdges.some(e => e.fromScript === 'build' && e.to === '도구 모음/만들기.cjs'));
  assert.equal(file(report, '도구 모음/묶음.js').category, 'config');
});

test('test script edges remain test-only unless also used by a non-test script', t => {
  const files = { 'package.json': '{"scripts":{"test":"node checks.cjs"}}', 'checks.cjs': '', 'main.js': '' };
  assert.equal(file(inspect(t, files), 'checks.cjs').category, 'test-only');
  files['package.json'] = '{"scripts":{"test":"node checks.cjs","build":"npm test"}}';
  assert.equal(file(inspect(t, files), 'checks.cjs').category, 'config');
});

test('a workflow run step protects a source and reports the step line', t => {
  const report = inspect(t, {
    '.github/workflows/ci.yml': 'on: push\njobs:\n  build:\n    steps:\n      - run: node jobs/nightly.mjs\n',
    'jobs/nightly.mjs': "import './tool.mjs';", 'jobs/tool.mjs': '', 'old.js': '',
  });
  assert.equal(file(report, 'jobs/nightly.mjs').evidence[0].line, 5);
  assert.equal(file(report, 'jobs/tool.mjs').category, 'config');
  assert.equal(file(report, 'old.js').category, 'orphan');
});

test('an extensionless scheduler argument resolves a code file safely', t => {
  const report = inspect(t, { 'scheduler.yaml': 'command: node jobs/rotate', 'jobs/rotate.ts': '', 'index.js': '' });
  assert.equal(file(report, 'jobs/rotate.ts').category, 'config');
});

test('plain strings protect a nested basename regardless of cwd', t => {
  const report = inspect(t, { 'index.js': "const items = ['task.cjs'];", 'common/task.cjs': '', 'tools/task.cjs': '', 'unused.cjs': '' });
  assert.equal(file(report, 'tools/task.cjs').category, 'config');
  assert.equal(file(report, 'common/task.cjs').category, 'config');
  assert.equal(file(report, 'unused.cjs').category, 'orphan');
});

test('literal directory paths retain files discovered from a folder at runtime', t => {
  const report = inspect(t, { 'main.js': "const folder = './plugins';", 'plugins/nested/module.js': '', 'unused.js': '' });
  assert.equal(file(report, 'plugins/nested/module.js').category, 'config');
  assert.equal(file(report, 'unused.js').category, 'orphan');
});

test('dynamic loader protects unresolved siblings and records the actual source line', t => {
  const report = inspect(t, { 'main.js': "// loader\nconst load = name => require('./plugins/' + name);", 'other/still-used.ts': '' });
  const row = file(report, 'other/still-used.ts');
  assert.equal(row.category, 'dynamic');
  assert.equal(row.evidence[0].line, 2);
  assert.equal(row.evidence[0].path, 'main.js');
});

test('literal dynamic import resolves the specific file and allows an unrelated orphan', t => {
  const report = inspect(t, { 'main.js': "import('./maybe.js');", 'maybe.js': '', 'old.js': '' });
  assert.equal(file(report, 'maybe.js').category, 'reachable');
  assert.equal(file(report, 'old.js').category, 'orphan');
});

test('invalid JSON or unresolved relative import makes orphan confidence unavailable', t => {
  const invalid = inspect(t, { 'index.js': '', 'jobs.json': '{', 'old.js': '' });
  assert.equal(file(invalid, 'old.js').category, 'dynamic');
  const missing = inspect(t, { 'main.js': "require('./where');", 'old.js': '' });
  assert.equal(file(missing, 'old.js').category, 'dynamic');
});

test('a project without a runtime entry does not mark an entire source tree as orphaned', t => {
  const report = inspect(t, { 'package.json': '{}', 'lib/thing.js': '' });
  assert.equal(file(report, 'lib/thing.js').category, 'dynamic');
});

test('known npm dependencies and Node builtins do not hide independently unused files', t => {
  const report = inspect(t, { 'package.json': '{"dependencies":{"@toolkit/work":"1"}}', 'index.js': "require('@toolkit/work/util'); require('node:fs'); require('path');", 'old.js': '' });
  assert.equal(file(report, 'old.js').category, 'orphan');
});

test('unmapped local aliases cannot establish orphan confidence', t => {
  const report = inspect(t, { 'index.js': "require('@local/worker');", 'lib/worker.js': '' });
  assert.equal(file(report, 'lib/worker.js').category, 'dynamic');
});

test('the report links an import to one named export and keeps its sibling unobserved', t => {
  const report = inspect(t, { 'index.mjs': "\nimport { used as value } from './lib.mjs';", 'lib.mjs': 'export const idle = 1;\nexport const used = 2;' });
  const declarations = report.graph.exports.filter(e => e.path === 'lib.mjs');
  assert.deepEqual(declarations.map(e => [e.name, e.line, e.observed]), [['idle', 1, false], ['used', 2, true]]);
  assert.ok(report.graph.exportEdges.some(e => e.name === 'used' && e.from === 'index.mjs' && e.line === 2));
});

test('UTF-8 decoding is strict for code but binary assets never become deletion candidates', t => {
  const report = inspect(t, { 'index.js': '', 'broken.ts': Buffer.from([0xc3, 0x28]), 'art.bin': Buffer.from([0, 1]), 'old.js': '' });
  assert.equal(file(report, 'broken.ts').category, 'protected');
  assert.equal(file(report, 'art.bin').category, 'protected');
  assert.equal(file(report, 'old.js').category, 'dynamic');
});

test('oversized source is held out without producing unrelated certain orphans', t => {
  const report = inspect(t, { 'index.js': '', 'too-big.js': Buffer.alloc(LIMITS.maxSourceBytes + 1), 'old.js': '' });
  assert.equal(file(report, 'too-big.js').category, 'protected');
  assert.equal(file(report, 'too-big.js').sha256, null);
  assert.equal(file(report, 'old.js').category, 'dynamic');
});

test('a shell script running node protects its target and still permits unrelated orphans', t => {
  const report = inspect(t, { 'build.sh': '#!/bin/sh\nnode ./jobs/build.js', 'jobs/build.js': '', 'unused.js': '' });
  assert.equal(file(report, 'jobs/build.js').category, 'config');
  assert.equal(file(report, 'jobs/build.js').evidence[0].line, 2);
  assert.equal(file(report, 'unused.js').category, 'orphan');
});

test('a static HTML script protects transitive imports while leaving unrelated source eligible', t => {
  const report = inspect(t, {
    'public/view.html': '<!doctype html>\n<html><body>\n<script type="module" src="./page.mjs"></script>\n</body></html>',
    'public/page.mjs': "import './widget.mjs';", 'public/widget.mjs': '', 'unused.cjs': '',
  });
  assert.equal(file(report, 'public/page.mjs').category, 'config');
  assert.equal(file(report, 'public/page.mjs').evidence[0].line, 3);
  assert.equal(file(report, 'public/widget.mjs').category, 'config');
  assert.equal(file(report, 'unused.cjs').category, 'orphan');
});

test('inline HTML and shell expansion each suspend orphan approval', t => {
  for (const extra of [{ 'page.htm': '<script>boot()</script>' }, { 'build.bash': 'node "$TARGET"' }]) {
    const report = inspect(t, { 'main.js': '', 'unknown.js': '', ...extra });
    assert.equal(file(report, 'unknown.js').category, 'dynamic');
  }
});

test('a missing script target is reported even if another entry point is available', t => {
  const report = inspect(t, { 'index.js': '', 'run.sh': 'node ./missing.cjs', 'unknown.cjs': '' });
  assert.equal(file(report, 'unknown.cjs').category, 'dynamic');
});

test('vendor modules are outside the candidate graph even with matching file names', t => {
  const report = inspect(t, { 'index.js': '', 'node_modules/addon/index.js': "require('unknown');", 'node_modules/addon/old.js': '', 'old.js': '' });
  assert.equal(file(report, 'node_modules/addon/old.js').category, 'protected');
  assert.equal(file(report, 'old.js').category, 'orphan');
});

test('an arbitrary non-code explicit entry cannot grant orphan confidence', t => {
  const root = fixture(t, { 'notes.txt': '', 'lib/a.js': '' });
  assert.throws(() => scanProject(root, { entryPoints: ['notes.txt'] }));
});

test('an extensionless Node CLI brings in its runtime dependencies', t => {
  const report = inspect(t, { 'util': "#!/usr/bin/env node\nrequire('./worker');", 'worker.js': '', 'unused.js': '' });
  assert.equal(file(report, 'util').category, 'reachable');
  assert.equal(file(report, 'worker.js').category, 'reachable');
  assert.equal(file(report, 'unused.js').category, 'orphan');
});

test('a shebang from an unsupported runtime can invoke a project file indirectly', t => {
  const report = inspect(t, { 'run': '#!/bin/sh\nnode old.js', 'main.js': '', 'old.js': '' });
  assert.equal(file(report, 'run').category, 'protected');
  assert.equal(file(report, 'old.js').category, 'dynamic');
});

test('a nested workspace package exposes its implicit main module', t => {
  const report = inspect(t, { 'main.cjs': '', 'packages/apple/package.json': '{"name":"apple"}', 'packages/apple/index.js': "require('./worker')", 'packages/apple/worker.js': '' });
  assert.equal(file(report, 'packages/apple/index.js').category, 'reachable');
  assert.equal(file(report, 'packages/apple/worker.js').category, 'reachable');
});

test('a runtime main guard identifies a CLI that has no manifest or shebang', t => {
  const report = inspect(t, { 'utils/exec.js': "if (require.main === module) require('./run');", 'utils/run.js': '', 'old.js': '' });
  assert.equal(file(report, 'utils/exec.js').category, 'reachable');
  assert.equal(file(report, 'utils/run.js').category, 'reachable');
  assert.equal(file(report, 'old.js').category, 'orphan');
});

test('nested tsconfig protects implicit compilation inputs inside its own directory', t => {
  const report = inspect(t, { 'main.js': '', 'pkg/tsconfig.json': '{}', 'pkg/ambient.ts': '', 'lib/old.js': '' });
  assert.equal(file(report, 'pkg/ambient.ts').category, 'config');
  assert.equal(file(report, 'lib/old.js').category, 'orphan');
});

test('relative directory paths with a trailing slash also protect runtime discovery', t => {
  const report = inspect(t, { 'main.js': "const dir = './jobs/';", 'jobs/k.ts': '' });
  assert.equal(file(report, 'jobs/k.ts').category, 'config');
});

test('a bare directory component matches folders under different working directories', t => {
  const report = inspect(t, { 'main.js': "const folders = ['plugins'];", 'a/plugins/x.ts': '', 'b/plugins/y.ts': '', 'other.ts': '' });
  assert.equal(file(report, 'a/plugins/x.ts').category, 'config');
  assert.equal(file(report, 'b/plugins/y.ts').category, 'config');
  assert.equal(file(report, 'other.ts').category, 'orphan');
});

test('cron.d schedules protect tools invoked by an extensionless configuration', t => {
  const report = inspect(t, { 'main.js': '', 'etc/cron.d/nightly': '# scheduled\n0 1 * * * node jobs/night.cjs', 'jobs/night.cjs': '', 'unused.js': '' });
  assert.equal(file(report, 'jobs/night.cjs').category, 'config');
  assert.equal(file(report, 'jobs/night.cjs').evidence[0].line, 2);
  assert.equal(file(report, 'unused.js').category, 'orphan');
});

test('a scoped workspace import can reach a file below the package entry point', t => {
  const report = inspect(t, {
    'main.cjs': "require('@suite/plugin/tasks/night');",
    'packages/plugin/package.json': '{"name":"@suite/plugin","main":"api.js"}',
    'packages/plugin/api.js': '',
    'packages/plugin/tasks/night.ts': "require('./helper');", 'packages/plugin/tasks/helper.ts': '',
    'unused.js': '',
  });
  assert.equal(file(report, 'packages/plugin/tasks/night.ts').category, 'reachable');
  assert.equal(file(report, 'packages/plugin/tasks/helper.ts').category, 'reachable');
  assert.equal(file(report, 'unused.js').category, 'orphan');
});

test('an unresolved workspace self-reference keeps other possible map targets out of approval', t => {
  const report = inspect(t, {
    'package.json': '{"name":"kit","exports":{"./api":"./lib/api.cjs"}}',
    'main.cjs': "require('kit/api');", 'lib/api.cjs': '', 'uncertain.cjs': '',
  });
  assert.equal(file(report, 'lib/api.cjs').category, 'reachable');
  assert.equal(file(report, 'uncertain.cjs').category, 'dynamic');
  assert.equal(file(report, 'uncertain.cjs').evidence[0].path, 'main.cjs');
});

test('extensionless versioned hooks can run project files without declaring a shell interpreter', t => {
  for (const hook of ['.husky/pre-commit', '.githooks/pre-push', 'hooks/prepare-commit-msg']) {
    const report = inspect(t, { [hook]: '# hook\nnode tasks/check.cjs', 'tasks/check.cjs': '', 'old.js': '' });
    assert.equal(file(report, 'tasks/check.cjs').category, 'config');
    assert.equal(file(report, 'tasks/check.cjs').evidence[0].line, 2);
    assert.equal(file(report, 'old.js').category, 'orphan');
  }
});

test('dynamic shell hooks suspend approval for otherwise isolated code', t => {
  const report = inspect(t, { '.husky/pre-commit': 'node "$TARGET"', 'index.js': '', 'target.js': '' });
  assert.equal(file(report, 'target.js').category, 'dynamic');
});

test('Jest manual mocks retain test-only dependencies without an explicit import of the mock', t => {
  const report = inspect(t, { 'index.js': '', 'lib/__mocks__/client.js': "require('../fake');", 'lib/fake.js': '', 'unused.js': '' });
  assert.equal(file(report, 'lib/__mocks__/client.js').category, 'test-only');
  assert.equal(file(report, 'lib/fake.js').category, 'test-only');
  assert.equal(file(report, 'unused.js').category, 'orphan');
});

test('Next routes are discovered from package pages and special app files under src', t => {
  const report = inspect(t, {
    'packages/web/package.json': '{"name":"web","dependencies":{"next":"1"}}',
    'packages/web/pages/api/user.ts': "import '../../util';", 'packages/web/util.ts': '',
    'packages/web/src/app/(account)/page.tsx': "import './widget';", 'packages/web/src/app/(account)/widget.js': '',
    'packages/web/src/app/home/unused.ts': '', 'misc/pages/unrelated.ts': '',
  });
  for (const name of ['pages/api/user.ts', 'src/app/(account)/page.tsx', 'src/app/(account)/widget.js']) {
    assert.equal(file(report, 'packages/web/' + name).category, 'reachable');
  }
  assert.equal(file(report, 'packages/web/src/app/home/unused.ts').category, 'orphan');
  assert.equal(file(report, 'misc/pages/unrelated.ts').category, 'orphan');
});

test('a static TypeScript include and baseUrl retain actual inputs and imports but leave an unused tool eligible', t => {
  const report = inspect(t, {
    'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.' }, include: ['src/**/*'] }, null, 2),
    'src/index.ts': "import 'shared/job';", 'src/ambient.ts': '', 'shared/job.ts': '', 'tools/old.ts': '',
  });
  assert.equal(file(report, 'src/ambient.ts').category, 'config');
  assert.equal(file(report, 'shared/job.ts').category, 'reachable');
  assert.equal(file(report, 'tools/old.ts').category, 'orphan');
});

test('TypeScript files lists can retain one standalone compilation unit', t => {
  const report = inspect(t, {
    'tsconfig.json': '{"files":["lib/ambient.ts"]}', 'main.js': '', 'lib/ambient.ts': '', 'lib/orphan.ts': '',
  });
  assert.equal(file(report, 'lib/ambient.ts').category, 'config');
  assert.equal(file(report, 'lib/orphan.ts').category, 'orphan');
});

test('Node default test names and underscored test prefixes retain test-only helper files', t => {
  const names = ['math-test.cjs', 'test-first.mjs', 'test_second.js', 'foo_test.js', 'work.test.mts', 'test.js', 'test/nested/worker.cts'];
  const files = Object.fromEntries(names.map(name => [name, '']));
  files['math-test.cjs'] = "require('./support');";
  const report = inspect(t, { ...files, 'main.js': '', 'support.js': '', 'contest.js': '' });
  for (const name of [...names, 'support.js']) assert.equal(file(report, name).category, 'test-only', name);
  assert.equal(file(report, 'contest.js').category, 'orphan');
});

test('Next framework entries are retained in its package root and src but not unrelated package folders', t => {
  const names = ['middleware.ts', 'proxy.js', 'instrumentation.ts', 'instrumentation-client.ts', 'mdx-components.tsx'];
  const files = {};
  for (const name of names) {
    files['web/' + name] = '';
    files['web/src/' + name] = '';
  }
  const report = inspect(t, {
    ...files, 'web/package.json': '{"dependencies":{"next":"1"}}', 'web/src/proxy.js': "require('../used');",
    'web/used.js': '', 'web/lib/proxy.js': '', 'tools/package.json': '{}', 'tools/instrumentation.ts': '',
  });
  for (const name of names) {
    assert.equal(file(report, 'web/' + name).category, 'reachable', name);
    assert.equal(file(report, 'web/src/' + name).category, 'reachable', name);
  }
  assert.equal(file(report, 'web/used.js').category, 'reachable');
  assert.equal(file(report, 'web/lib/proxy.js').category, 'orphan');
  assert.equal(file(report, 'tools/instrumentation.ts').category, 'orphan');
});

test('all three TypeScript declaration extensions are retained without explicit importer edges', t => {
  const names = ['types/legacy.d.ts', 'types/module.d.mts', 'types/build.d.cts'];
  const sources = Object.fromEntries(names.map(name => [name, "import './support';"]));
  const report = inspect(t, { ...sources, 'main.js': '', 'types/support.ts': '', 'types/old.ts': '' });
  for (const name of [...names, 'types/support.ts']) assert.equal(file(report, name).category, 'config');
  assert.equal(file(report, 'types/old.ts').category, 'orphan');
});

test('an extensionless Node hook is itself reachable and brings in its helper', t => {
  const report = inspect(t, {
    '.githooks/pre-commit': "#!/usr/bin/env node\nrequire('../jobs/check');",
    'jobs/check.js': '', 'old.js': '',
  });
  assert.equal(file(report, '.githooks/pre-commit').category, 'reachable');
  assert.equal(file(report, 'jobs/check.js').category, 'reachable');
  assert.equal(file(report, 'old.js').category, 'orphan');
});

const uncertainPaths = report => report.uncertainties.map(item => item.path);

test('P1-1: a lint-staged rc command protects the commit-time checker in JSON and YAML forms', t => {
  const forms = {
    '.lintstagedrc': '{"*.js":"node tools/staged-check.js"}',
    '.lintstagedrc.yaml': '"*.js":\n  - eslint --fix\n  - node tools/staged-check.js\n',
  };
  for (const [name, source] of Object.entries(forms)) {
    const report = inspect(t, { 'index.js': '', [name]: source, 'tools/staged-check.js': '', 'old.js': '' });
    assert.equal(file(report, 'tools/staged-check.js').category, 'config', name);
    assert.equal(file(report, 'tools/staged-check.js').evidence[0].path, name);
    assert.equal(file(report, 'old.js').category, 'orphan', name);
    assert.deepEqual(report.uncertainties, [], name);
  }
});

test('P1-1: a component imported only from MDX is never a certain orphan', t => {
  const report = inspect(t, {
    'index.js': '', 'docs/page.mdx': "import Chart from '../components/Chart.jsx'\n\n<Chart />", 'components/Chart.jsx': '', 'old.js': '',
  });
  assert.ok(uncertainPaths(report).includes('docs/page.mdx'));
  assert.equal(file(report, 'docs/page.mdx').category, 'protected');
  assert.notEqual(file(report, 'components/Chart.jsx').category, 'orphan');
  assert.notEqual(file(report, 'old.js').category, 'orphan');
});

test('P1-1: unparsed rc files and unsupported programs or templates become uncertainties', t => {
  const unsupported = {
    '.npmrc': 'node-options=--require ./tools/preload.js\n',
    '.envrc': 'use node\nexport PATH=$PWD/bin:$PATH\n',
    '.yarnrc': 'registry "https://registry.yarnpkg.com"\n',
    '.babelrc': '{ plugins: ["./tools/plugin.js"] }',
    'Jenkinsfile': "pipeline { stages { stage('t') { steps { sh 'node tools/ci.js' } } } }",
    'Makefile': 'all:\n\tnode tools/build.js\n',
    'site/page.astro': "---\nimport Card from '../tools/card.js'\n---\n<Card />",
    'views/home.ejs': "<%- include('../tools/part.js') %>",
    'scripts/run.vbs': 'CreateObject("WScript.Shell").Run "node tools/job.js"',
    'project.code-workspace': '{"tasks":{"tasks":[{"command":"node tools/task.js"}]}}',
  };
  for (const [name, source] of Object.entries(unsupported)) {
    const report = inspect(t, { 'index.js': '', [name]: source, 'old.js': '' });
    assert.ok(uncertainPaths(report).includes(name), name);
    assert.notEqual(file(report, name).category, 'orphan', name);
    assert.equal(file(report, 'old.js').category, 'dynamic', name);
  }
});

test('P1-1: harmless static assets leave unrelated orphans visible', t => {
  const report = inspect(t, {
    'index.js': '', 'old.js': '', 'LICENSE': 'MIT', 'README.md': '# 소개\nnode tools/x.js', '.gitignore': 'dist/', '.editorconfig': 'root = true',
    'yarn.lock': '# lock', 'public/logo.svg': '<svg><script>run()</script></svg>', 'public/photo.png': Buffer.from([0x89, 0x50]),
    'styles/site.css': '@import "./base.css";', 'data/table.csv': 'a,b', 'fonts/body.woff2': Buffer.from([0, 1]),
    '.nvmrc': '22', 'notes.txt': 'node tools/x.js',
  });
  assert.deepEqual(report.uncertainties, []);
  assert.equal(file(report, 'old.js').category, 'orphan');
  for (const name of ['LICENSE', 'README.md', 'public/logo.svg', 'styles/site.css', '.nvmrc']) {
    assert.equal(file(report, name).category, 'protected', name);
  }
});

test('P1-1: JSON with comments and block YAML rc files are parsed for referenced paths', t => {
  const report = inspect(t, {
    'index.js': '', 'old.js': '', 'tools/babel-plugin.js': '', 'tools/rules.js': '', 'tools/release.js': '',
    '.babelrc': '{\n  // local transform\n  "plugins": ["./tools/babel-plugin.js",],\n}',
    '.eslintrc': 'root: true\nrulePaths:\n  - ./tools/rules.js\n',
    '.releaserc': '{"plugins":[["@semantic-release/exec",{"prepareCmd":"node tools/release.js"}]]}',
  });
  assert.deepEqual(report.uncertainties, []);
  for (const name of ['tools/babel-plugin.js', 'tools/rules.js', 'tools/release.js']) {
    assert.equal(file(report, name).category, 'config', name);
  }
  assert.equal(file(report, 'tools/babel-plugin.js').evidence[0].line, 3);
  assert.equal(file(report, 'old.js').category, 'orphan');
});

const githubScript = script => [
  'on: pull_request', 'jobs:', '  label:', '    runs-on: ubuntu-latest', '    steps:',
  '      - uses: actions/github-script@v7', '        with:', script,
].join('\n') + '\n';

test('P1-2: github-script single-line and block scripts protect workspace-relative requires', t => {
  const sources = {
    single: githubScript("          script: return require('./.github/scripts/label.cjs')(github, context)"),
    block: githubScript([
      '          github-token: ${{ secrets.GITHUB_TOKEN }}', '          script: |', '            // pick labels',
      "            const label = require('./.github/scripts/label.cjs')", '            return label(github, context)',
    ].join('\n')),
  };
  for (const [name, workflow] of Object.entries(sources)) {
    const report = inspect(t, {
      'index.js': '', '.github/scripts/label.cjs': 'module.exports = 1;', 'old.js': '', '.github/workflows/label.yml': workflow,
    });
    const label = file(report, '.github/scripts/label.cjs');
    assert.equal(label.category, 'config', name);
    assert.deepEqual([label.evidence[0].path, label.evidence[0].line], ['.github/workflows/label.yml', name === 'single' ? 8 : 11]);
    assert.equal(file(report, 'old.js').category, 'orphan', name);
    assert.deepEqual(report.uncertainties, [], name);
  }
});

test('P1-2: a subshell run step protects its script and an unresolved node target is uncertain', t => {
  const subshell = inspect(t, {
    'index.js': '', 'tools/build.js': '', 'old.js': '',
    '.github/workflows/build.yml': 'jobs:\n  b:\n    steps:\n      - run: (cd tools && node build.js)\n',
  });
  assert.equal(file(subshell, 'tools/build.js').category, 'config');
  assert.equal(file(subshell, 'old.js').category, 'orphan');
  for (const [name, source] of [
    ['.github/workflows/gone.yml', 'jobs:\n  b:\n    steps:\n      - run: node tools/missing.js\n'],
    ['.github/workflows/bare.yml', 'jobs:\n  b:\n    steps:\n      - run: |\n          (node scripts/gone)\n'],
    ['schedule.yaml', 'tasks:\n  - command: node jobs/removed.js\n'],
  ]) {
    const report = inspect(t, { 'index.js': '', 'old.js': '', [name]: source });
    assert.ok(report.uncertainties.some(item => item.path === name && /해석하지 못한 참조/.test(item.reason)), name);
    assert.equal(file(report, 'old.js').category, 'dynamic', name);
  }
});

test('P2-2: repeated dot strings and rootDir do not protect everything or overflow the graph', t => {
  const files = {
    'index.js': '', 'old.js': '', 'tsconfig.json': '{"compilerOptions":{"rootDir":"."},"include":["lib"]}',
  };
  for (let i = 0; i < 600; i++) {
    files['lib/m' + i + '.js'] = "module.exports = s => [s.split('.'), s.split('./'), s.split('..'), 'lib', 'src', s.split('.')];";
  }
  const report = inspect(t, files);
  assert.equal(file(report, 'old.js').category, 'orphan');
  assert.equal(file(report, 'lib/m599.js').category, 'config');
  assert.deepEqual(report.uncertainties, []);
  assert.ok(report.graph.fileEdges.length < 5000, String(report.graph.fileEdges.length));
});

test('P2-4: aliased child_process calls and zx templates protect the scripts they run', t => {
  const cases = {
    'index.js': "const { exec: sh } = require('node:child_process');\nsh('node tools/build.js --prod');",
    'index.mjs': "import { execSync as run } from 'child_process';\nrun(\x60node tools/build.js --prod\x60);",
    'main.mjs': "await $\x60node tools/build.js --out dist\x60;",
  };
  for (const [entry, source] of Object.entries(cases)) {
    const report = inspect(t, { [entry]: source, 'tools/build.js': '', 'old.js': '' });
    assert.equal(file(report, 'tools/build.js').category, 'config', entry);
    assert.equal(file(report, 'tools/build.js').evidence[0].line, entry === 'main.mjs' ? 1 : 2, entry);
    assert.equal(file(report, 'old.js').category, 'orphan', entry);
  }
  for (const source of ["const { exec: sh } = require('child_process');\nsh(command);", 'run(\x60node \x24{script} --fast\x60);']) {
    const report = inspect(t, { 'index.js': source, 'old.js': '' });
    assert.ok(report.uncertainties.some(item => item.path === 'index.js' && item.line === (source.includes('\n') ? 2 : 1)), source);
    assert.equal(file(report, 'old.js').category, 'dynamic', source);
  }
});

function snapshotGit(root) {
  const result = new Map();
  const walk = dir => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const name = dir + '/' + entry.name;
      if (entry.isDirectory()) walk(name);
      else result.set(name, fs.readFileSync(path.join(root, name)).toString('base64') + fs.statSync(path.join(root, name)).mtimeMs);
    }
  };
  walk('.git');
  return result;
}

test('P2-5: .git/hooks and core.hooksPath hooks protect what they run without touching .git', t => {
  const root = fixture(t, {
    'index.js': '', 'old.js': '', 'tools/hook-check.js': '', 'tools/sample.js': '', 'tools/lint-commit.js': '', 'tools/merge.js': '',
    '.git/hooks/pre-commit': '#!/bin/sh\nnode tools/hook-check.js\n',
    '.git/hooks/pre-push.sample': '#!/bin/sh\nnode tools/sample.js\n',
    '.git/custom/post-merge': "#!/usr/bin/env node\nrequire('../../tools/merge');\n",
    '.git/config': '[core]\n\trepositoryformatversion = 0\n\thooksPath = "scripts/git-hooks" ; shared\n[core]\n\thooksPath = .git/custom\n',
    'scripts/git-hooks/pre-commit': '# no shebang\nnode tools/lint-commit.js\n',
  });
  const before = snapshotGit(root);
  const report = scanProject(root);
  assert.deepEqual(snapshotGit(root), before);
  assert.deepEqual(report.uncertainties, []);
  const evidence = file(report, 'tools/hook-check.js').evidence[0];
  assert.deepEqual([evidence.path, evidence.line], ['.git/hooks/pre-commit', 2]);
  assert.equal(file(report, 'tools/hook-check.js').category, 'config');
  assert.equal(file(report, 'tools/lint-commit.js').category, 'config');
  assert.equal(file(report, 'tools/merge.js').category, 'config');
  assert.equal(file(report, 'tools/sample.js').category, 'orphan');
  assert.equal(file(report, 'old.js').category, 'orphan');
  assert.ok(!report.files.some(item => item.path.startsWith('.git/')));
});

test('P2-5: hooks Git keeps outside the project or behind includes suspend orphan approval', t => {
  for (const [name, source] of [
    ['.git/config', '[core]\n\thooksPath = ~/global-hooks\n'],
    ['.git/config', '[core]\n\thooksPath = ../shared-hooks\n'],
    ['.git/config', '[include]\n\tpath = ../team.gitconfig\n'],
    ['.git/hooks/pre-commit', '#!/usr/bin/python3\nimport subprocess\n'],
    ['.git', 'gitdir: ../elsewhere/.git/worktrees/x\n'],
  ]) {
    const report = inspect(t, { 'index.js': '', 'old.js': '', [name]: source });
    assert.ok(report.uncertainties.some(item => item.path.startsWith('.git')), source);
    assert.equal(file(report, 'old.js').category, 'dynamic', source);
  }
});

test('P1-A: programs named like documents are not swallowed as static assets', t => {
  const report = inspect(t, {
    'index.js': '', 'old.js': '', 'lib/notes.js': '',
    'scripts/changelog-gen': "#!/usr/bin/env node\nrequire('../lib/notes.js');\n",
    '.github/workflows/release.yml': 'on: push\njobs:\n  r:\n    runs-on: ubuntu-latest\n    steps:\n      - run: ./scripts/changelog-gen\n',
    'CHANGELOG': '# 1.0.0\nnode tools/x.js\n', 'LICENSE-MIT': 'MIT', 'CHANGELOG.md': '# notes',
  });
  assert.deepEqual(report.uncertainties, []);
  assert.equal(file(report, 'scripts/changelog-gen').category, 'reachable');
  assert.equal(file(report, 'lib/notes.js').category, 'reachable');
  assert.deepEqual(file(report, 'lib/notes.js').evidence.map(({ path, line }) => [path, line]), [['scripts/changelog-gen', 2]]);
  for (const name of ['CHANGELOG', 'LICENSE-MIT', 'CHANGELOG.md']) assert.equal(file(report, name).category, 'protected', name);
  assert.equal(file(report, 'old.js').category, 'orphan');

  for (const [name, source] of [
    ['scripts/license-check.py', 'import subprocess\nsubprocess.run(["node", "lib/notes.js"])\n'],
    ['notice-update.ps1', 'node lib/notes.js\n'],
    ['contributors_sync.rb', 'system("node lib/notes.js")\n'],
    ['NOTICE', '#!/bin/sh\nnode lib/notes.js\n'],
  ]) {
    const other = inspect(t, { 'index.js': '', 'old.js': '', 'lib/notes.js': '', [name]: source });
    assert.ok(other.uncertainties.some(item => item.path === name), name);
    assert.equal(file(other, name).category, 'protected', name);
    assert.equal(file(other, 'lib/notes.js').category, 'dynamic', name);
    assert.equal(file(other, 'old.js').category, 'dynamic', name);
  }
});

test('P1-B: dotfile JS and TS rc configuration is a configuration root, not an orphan', t => {
  const names = ['.lintstagedrc.cjs', '.eslintrc.js', '.prettierrc.cjs', '.mocharc.js', '.commitlintrc.ts', '.releaserc.mjs', '.pnpmfile.cjs'];
  const files = { 'index.js': '', 'old.js': '', 'tools/rules.js': '' };
  for (const name of names) files[name] = 'module.exports = {};';
  files['.lintstagedrc.cjs'] = "module.exports = { '*.{js,ts}': 'eslint --fix' };";
  files['.eslintrc.js'] = "module.exports = { rulePaths: ['./tools/rules.js'] };";
  const report = inspect(t, files);
  assert.deepEqual(report.uncertainties, []);
  for (const name of names) assert.equal(file(report, name).category, 'config', name);
  assert.equal(file(report, 'tools/rules.js').category, 'config');
  assert.equal(file(report, 'old.js').category, 'orphan');
});

test('P1-C: commands quoted for sh, bash, cmd and pwsh protect the scripts they run', t => {
  const report = inspect(t, {
    'index.js': '', 'old.js': '', 'tools/build.js': '', 'scripts/migrate.js': '', 'server.js': '', 'tools/win.js': '', 'tools/ps.js': '',
    '.github/workflows/build.yml': [
      'on: push', 'jobs:', '  b:', '    runs-on: ubuntu-latest', '    steps:',
      '      - run: bash -c "node tools/build.js --prod"',
      '      - run: cmd /c "node tools\\\\win.js"',
      "      - run: pwsh -NoProfile -Command 'node tools/ps.js'",
    ].join('\n') + '\n',
    'docker-compose.yml': 'services:\n  app:\n    image: node:22\n    command: sh -c "node scripts/migrate.js && node server.js"\n',
  });
  assert.deepEqual(report.uncertainties, []);
  for (const [name, source, line] of [
    ['tools/build.js', '.github/workflows/build.yml', 6], ['tools/win.js', '.github/workflows/build.yml', 7],
    ['tools/ps.js', '.github/workflows/build.yml', 8], ['scripts/migrate.js', 'docker-compose.yml', 4],
  ]) {
    assert.equal(file(report, name).category, 'config', name);
    assert.deepEqual([file(report, name).evidence[0].path, file(report, name).evidence[0].line], [source, line], name);
  }
  assert.notEqual(file(report, 'server.js').category, 'orphan');
  assert.ok(report.graph.fileEdges.some(edge => edge.from === 'docker-compose.yml' && edge.to === 'server.js'));
  assert.equal(file(report, 'old.js').category, 'orphan');

  // A quoted command that names a missing script, or a spaced path nothing matches, is uncertain.
  for (const run of ['bash -lc "node tools/gone.js"', 'sh -c "cd app && node gone.js"', 'deploy "tools/gone tool.js"']) {
    const other = inspect(t, {
      'index.js': '', 'old.js': '', '.github/workflows/w.yml': 'jobs:\n  b:\n    steps:\n      - run: ' + run + '\n',
    });
    assert.ok(other.uncertainties.some(item => item.path === '.github/workflows/w.yml' && /해석하지 못한 참조/.test(item.reason)), run);
    assert.equal(file(other, 'old.js').category, 'dynamic', run);
  }
});

test('P2-B: scanning a subfolder of a repository records the outer repository as uncertain', t => {
  const repo = fixture(t, {
    '.git/hooks/pre-commit': '#!/bin/sh\nnode app/tools/check.js\n',
    'app/index.js': '', 'app/tools/check.js': '', 'app/old.js': '',
  });
  const report = scanProject(path.join(repo, 'app'));
  assert.ok(report.uncertainties.some(item => item.path === '../.git' && /상위 폴더 저장소/.test(item.reason)));
  assert.notEqual(file(report, 'tools/check.js').category, 'orphan');
  assert.equal(file(report, 'old.js').category, 'dynamic');
  // A standalone folder with no repository above it keeps its orphans.
  const alone = inspect(t, { 'index.js': '', 'tools/check.js': '', 'old.js': '' });
  assert.deepEqual(alone.uncertainties, []);
  assert.equal(file(alone, 'old.js').category, 'orphan');
});

test('P1-1 r3: every dotfile JS or TS file is a configuration root, whatever its name', t => {
  const names = ['.release-it.cjs', '.size-limit.cjs', '.eleventy.js', '.markdownlint-cli2.cjs', '.dependency-cruiser.cjs'];
  const files = {
    'index.js': '', 'old.js': '', 'lib/filters.js': '',
    'package.json': JSON.stringify({ scripts: { release: 'release-it' } }),
  };
  for (const name of names) files[name] = 'module.exports = { npm: { publish: false } };';
  files['.eleventy.js'] = "module.exports = () => require('./lib/filters.js');";
  const report = inspect(t, files);
  assert.deepEqual(report.uncertainties, []);
  for (const name of names) assert.equal(file(report, name).category, 'config', name);
  assert.equal(file(report, 'lib/filters.js').category, 'config');
  assert.equal(file(report, 'old.js').category, 'orphan');
});

test('P1-2 r3: commands quoted for any tool protect extensionless scripts, and quoted prose stays quiet', t => {
  const report = inspect(t, {
    'index.js': '', 'old.js': '', 'api.js': '', 'worker.js': '', 'build.js': '', 'server.js': '', 'job.js': '', 'queue.js': '',
    'package.json': JSON.stringify({ scripts: {
      start: 'concurrently "node api" "node worker"',
      e2e: 'start-server-and-test "node server" 3000 test',
      build: 'powershell "node build"',
      bump: 'git commit -m "node version bump"',
    } }, null, 2),
    '.github/workflows/ci.yml': 'on: push\njobs:\n  b:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npx concurrently "node job" "git commit -m \\"node version bump\\""\n',
    'docker-compose.yml': 'services:\n  app:\n    image: node:22\n    command: npx nodemon --exec "node queue"\n',
  });
  assert.deepEqual(report.uncertainties, []);
  for (const [name, source] of [
    ['api.js', 'package.json'], ['worker.js', 'package.json'], ['server.js', 'package.json'], ['build.js', 'package.json'],
    ['job.js', '.github/workflows/ci.yml'], ['queue.js', 'docker-compose.yml'],
  ]) {
    assert.ok(report.graph.fileEdges.some(edge => edge.from === source && edge.to === name), name);
    // server.js is already an entry point by its name; every other script is protected by the quoted command.
    if (name !== 'server.js') assert.equal(file(report, name).category, 'config', name);
  }
  assert.equal(file(report, 'old.js').category, 'orphan');

  // nodemon --exec on its own, and the same words without a command: prose protects nothing and vetoes nothing.
  const watch = inspect(t, {
    'index.js': '', 'old.js': '', 'worker.js': '',
    'package.json': JSON.stringify({ scripts: { dev: 'nodemon --exec "node worker"', note: 'echo "run node worker later"' } }),
  });
  assert.deepEqual(watch.uncertainties, []);
  assert.equal(file(watch, 'worker.js').category, 'config');
  assert.equal(file(watch, 'old.js').category, 'orphan');

  // Windows PowerShell's quoted operand is a real command line, read as strictly as -Command.
  const shell = inspect(t, { 'index.js': '', 'old.js': '', 'package.json': JSON.stringify({ scripts: { build: 'powershell "node gone"' } }) });
  assert.ok(shell.uncertainties.some(item => item.path === 'package.json' && /해석하지 못한 참조: gone/.test(item.reason)));
  assert.equal(file(shell, 'old.js').category, 'dynamic');
});

test('P2-1 r3: node running an extensionless document-named file without #! is uncertain', t => {
  const report = inspect(t, {
    'index.js': '', 'old.js': '', 'lib/notes.js': '',
    'scripts/changelog-gen': "require('../lib/notes.js');\n",
    '.github/workflows/release.yml': 'on: push\njobs:\n  r:\n    runs-on: ubuntu-latest\n    steps:\n      - run: node scripts/changelog-gen\n',
  });
  assert.ok(report.uncertainties.some(item => item.path === '.github/workflows/release.yml' && item.line === 6 &&
    /분석되지 않은 파일을 가리킴: scripts\/changelog-gen/.test(item.reason)), JSON.stringify(report.uncertainties));
  assert.equal(file(report, 'scripts/changelog-gen').category, 'protected');
  assert.equal(file(report, 'lib/notes.js').category, 'dynamic');
  assert.equal(file(report, 'old.js').category, 'dynamic');
});
