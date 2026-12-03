'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {withBuildDirectory} = require('../tools/byok-install-qa.cjs');

test('성공하거나 실패한 빌드는 자기 임시 사본만 정리하고 설치 증빙을 보존한다', async t => {
  const project = fs.realpathSync(path.join(__dirname, '..', '..'));
  const qa = path.join(project, '.tmp', 'byok-install-qa');
  fs.mkdirSync(qa, {recursive: true});
  assert.equal(fs.realpathSync(qa), qa);
  const run = fs.mkdtempSync(path.join(qa, 'run-test-'));
  const report = path.join(run, 'install.log');
  fs.writeFileSync(report, 'verified');
  t.after(() => { fs.unlinkSync(report); fs.rmdirSync(run); });

  const result = await withBuildDirectory(run, async first => {
    const archive = path.join(first, 'fixture.bin');
    fs.writeFileSync(archive, 'still in use');
    let failed;
    await assert.rejects(withBuildDirectory(run, async second => {
      failed = second;
      assert.notEqual(first, second);
      fs.mkdirSync(path.join(second, 'stage'));
      fs.writeFileSync(path.join(second, 'stage', 'partial'), 'part');
      throw new Error('fixture build failure');
    }), /fixture build failure/);
    assert.equal(fs.existsSync(failed), false);
    return fs.readFileSync(archive, 'utf8');
  });
  assert.equal(result, 'still in use');
  assert.deepEqual(fs.readdirSync(run), ['install.log']);
  assert.equal(fs.readFileSync(report, 'utf8'), 'verified');
});
