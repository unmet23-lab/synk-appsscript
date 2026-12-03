'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { scanProject } = require('../src/harness-clean-scan.cjs');
const { verifyCleanup } = require('../src/harness-clean-verify.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'solio-project-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(name, text) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  write('package.json', JSON.stringify({
    name: 'sample', main: 'src/service.cjs', bin: { sample: './commands/sync.cjs' },
    scripts: { test: 'node tests/service.cjs', build: 'node tasks/build.cjs' }
  }, null, 2));
  write('.github/workflows/nightly.yml', 'on:\n  schedule:\n    - cron: "0 8 * * *"\njobs:\n  check:\n    steps:\n      - run: node scheduled/check.cjs\n');
  write('scheduled/check.cjs', "require('../src/service.cjs');");
  write('commands/sync.cjs', "require('../src/service.cjs');");
  write('tasks/build.cjs', "require('node:fs').writeFileSync('bundle.txt', String(require('../src/service.cjs').amount));");
  write('tests/service.cjs', "require('node:assert/strict').equal(require('../src/service.cjs').amount, 7);");
  write('src/service.cjs', "exports.amount = require('./amount.cjs').amount;");
  write('src/amount.cjs', 'exports.amount = 7;');
  write('옛 도구/batch.cjs', "module.exports = require('./helper.cjs');");
  write('옛 도구/helper.cjs', 'module.exports = 1;');
  return { root, write };
}

const commands = [
  { file: 'node', args: ['tests/service.cjs'] },
  { file: 'node', args: ['tasks/build.cjs'] }
];

test('a scheduled package can retire two related tools as one approved bundle', async t => {
  const { root } = fixture(t);
  const report = scanProject(root);
  const candidates = report.files.filter(file => file.category === 'orphan');
  assert.deepEqual(candidates.map(file => file.path).sort(), ['옛 도구/batch.cjs', '옛 도구/helper.cjs']);
  const schedule = report.files.find(file => file.path === 'scheduled/check.cjs');
  assert.equal(schedule.category, 'config');
  assert.ok(schedule.evidence.some(e => e.path === '.github/workflows/nightly.yml' && e.line === 7));
  const result = await verifyCleanup(root, { approved: candidates, commands });
  assert.equal(result.passed, true, result.reason);
  assert.deepEqual(result.checks.map(check => check.phase), ['baseline', 'baseline', 'cleaned', 'cleaned']);
  assert.equal(result.rollback.files.length, 2);
  assert.ok(!fs.existsSync(path.join(root, 'bundle.txt')));
  for (const file of result.rollback.files) {
    assert.deepEqual(Buffer.from(file.content, 'base64'), fs.readFileSync(path.join(root, file.path)));
  }
});

test('a scheduled job added after approval invalidates the entire bundle', async t => {
  const { root, write } = fixture(t);
  const approved = scanProject(root).files.filter(file => file.category === 'orphan');
  assert.equal(approved.length, 2);
  write('.github/workflows/retry.yml', 'jobs:\n  retry:\n    steps:\n      - run: node "옛 도구/batch.cjs"\n');
  const result = await verifyCleanup(root, { approved, commands });
  assert.equal(result.passed, false);
  assert.equal(result.checks.length, 0);
  assert.equal(result.patch, null);
  assert.equal(result.rollback, null);
});

test('an unresolved runtime plug-in added after approval suppresses patch generation', async t => {
  const { root, write } = fixture(t);
  const approved = scanProject(root).files.filter(file => file.category === 'orphan');
  assert.equal(approved.length, 2);
  write('src/service.cjs', "exports.amount = require('./amount.cjs').amount;\nexports.load = id => import(id);");
  const current = scanProject(root);
  assert.ok(current.uncertainties.some(e => e.path === 'src/service.cjs' && e.line === 2));
  const result = await verifyCleanup(root, { approved, commands });
  assert.equal(result.passed, false);
  assert.equal(result.patch, null);
  assert.equal(result.rollback, null);
});

test('indexes a 12,000-script dependency cycle without recursive traversal', t => {
  const { root, write } = fixture(t);
  const size = 12000;
  const scripts = {};
  for (let i = 0; i < size; i++) scripts['step-' + i] = 'npm run step-' + ((i + 1) % size);
  write('package.json', JSON.stringify({ main: './src/service.cjs', scripts }));
  const report = scanProject(root);
  assert.equal(report.graph.scripts.length, size);
  const calls = report.graph.scriptEdges.filter(edge => edge.toScript != null);
  assert.equal(calls.length, size);
  assert.ok(calls.some(edge => edge.fromScript === 'step-11999' && edge.toScript === 'step-0'));
  assert.equal(report.files.find(file => file.path === '옛 도구/batch.cjs').category, 'orphan');
});
