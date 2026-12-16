'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { sha256 } = require('../tools/conditional-qa/contract.cjs');
const { runnerFor, matchingProfile, approved } = require('../tools/conditional-qa/legacy-profile.cjs');

test('the approved retry order pins the real runner, judge and reporter after LF normalization', () => {
  const digest = name => sha256(fs.readFileSync(path.join(__dirname, '../tools/conditional-qa', name + '.cjs'), 'utf8')
    .replace(/\r\n/g, '\n'));
  const legacy = '9cd1447c0029f7e180eee81d03cec9bd45c4f9eb33e1e6d3ce8a8997da5740f6';
  assert.deepEqual(approved.find(profile => profile.legacy === legacy), {
    legacy, previous: 'bf1c93af1c75d1a55a7a00a2cab5711f6b5c297c12f862a5139672ef08bdf7c3',
    bounded: digest('run'), contract: digest('contract'), reporter: digest('reporter'),
  });
});

test('only a recognized historical watchdog gets the reviewed deadline with the original tests and judge', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-historical-profile-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const target = path.join(root, 'tools/conditional-qa'), operator = path.join(root, 'operator');
  const original = path.join(target, 'run.cjs'), adapter = require.resolve('../tools/conditional-qa/legacy-profile.cjs');
  const data = {legacy: 'old\n', previous: 'prior bounded\n', bounded: 'new\n', contract: 'judge\n', reporter: 'events\n'};
  const hashes = Object.fromEntries(Object.entries(data).map(([name, text]) => [name, sha256(text)]));
  for (const [folder, runner] of [[target, data.legacy], [operator, data.bounded]]) {
    fs.mkdirSync(folder, {recursive: true});
    fs.writeFileSync(path.join(folder, 'run.cjs'), runner);
    fs.writeFileSync(path.join(folder, 'contract.cjs'), data.contract);
  }
  fs.writeFileSync(path.join(target, 'reporter.cjs'), 'events\r\n');
  assert.equal(runnerFor(root, operator, hashes), adapter);
  fs.writeFileSync(original, data.previous);
  assert.equal(runnerFor(root, operator, hashes), adapter);
  fs.writeFileSync(original, data.legacy);
  assert.equal(runnerFor(root, operator), original);
  for (const file of [original, path.join(operator, 'run.cjs'), path.join(target, 'contract.cjs'), path.join(operator, 'contract.cjs'), path.join(target, 'reporter.cjs')]) {
    const before = fs.readFileSync(file);
    fs.appendFileSync(file, 'changed');
    assert.equal(runnerFor(root, operator, hashes), original);
    fs.writeFileSync(file, before);
  }
});

test('historical checks require a complete reviewed combination and record the selected hashes', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-profile-pairs-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'tools/conditional-qa'), operator = path.join(root, 'operator');
  for (const dir of [target, operator]) fs.mkdirSync(dir, { recursive: true });
  const adapter = require.resolve('../tools/conditional-qa/legacy-profile.cjs');
  const original = path.join(target, 'run.cjs');
  const pair = key => Object.fromEntries(['legacy', 'previous', 'bounded', 'contract', 'reporter']
    .map(name => [name, sha256(key + name + '\n')]));
  const profiles = [pair('A'), pair('B')];
  const write = (dir, name, body) => fs.writeFileSync(path.join(dir, name + '.cjs'), body + '\r\n');
  for (const [i, key] of ['A', 'B'].entries()) {
    const p = profiles[i];
    for (const selected of ['legacy', 'previous']) {
      write(target, 'run', key + selected);
      write(operator, 'run', key + 'bounded');
      write(target, 'reporter', key + 'reporter');
      for (const dir of [target, operator]) write(dir, 'contract', key + 'contract');
      assert.equal(runnerFor(root, operator, profiles), adapter);
      assert.deepEqual(matchingProfile(root, operator, profiles), {
        requested: p[selected], executed: p.bounded, contract: p.contract, reporter: p.reporter,
      });
      for (const [dir, file, field] of [[target, 'run', selected], [operator, 'run', 'bounded'],
        [target, 'contract', 'contract'], [operator, 'contract', 'contract'], [target, 'reporter', 'reporter']]) {
        write(dir, file, (i ? 'A' : 'B') + field);
        assert.equal(runnerFor(root, operator, profiles), original);
        assert.equal(matchingProfile(root, operator, profiles), null);
        write(dir, file, key + field);
      }
    }
  }
});
