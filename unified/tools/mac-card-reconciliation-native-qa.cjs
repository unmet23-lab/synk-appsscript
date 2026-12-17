'use strict';

// The two native release runners exercise the card worker from the mounted DMG's
// unchanged ASAR. Only the file-picker result and the member binding are synthetic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { spawnSync } = require('node:child_process');

async function compareLocalFiles(archive, directory) {
  const serviceModule = require(path.join(archive, 'src/card-reconciliation-service.cjs'));
  const files = { statement: path.join(directory, 'statement.csv'), receipt: path.join(directory, 'receipt.csv') };
  const header = '거래일,가맹점명,종류,금액,통화,출처,상태,주문번호\n';
  fs.writeFileSync(files.statement, header + '2026-01-02,합성가게,청구,10500,KRW,카드명세,청구확정,A\n', { flag: 'wx' });
  fs.writeFileSync(files.receipt, header + '2026-01-02,합성가게,청구,10000,KRW,영수증,결제완료,A\n', { flag: 'wx' });
  const checkVolume = serviceModule.createLocalVolumeCheck();
  for (const file of Object.values(files)) await checkVolume(file);
  const owner = 'card-qa-fixture';
  const service = serviceModule.createCardReconciliation({
    getBinding: () => ({ owner, generation: 'qa' }),
    pick: async role => ({ canceled: false, filePaths: [files[role]] })
  });
  try {
    for (const role of ['statement', 'receipt']) {
      const selected = await service.request('select', owner, role, () => true);
      assert.equal(selected.ok, true, role + ': ' + selected.code);
    }
    const state = await service.request('compare', owner, null, () => true);
    assert.equal(state.ok, true, 'compare: ' + state.code);
    assert.equal(state.statementRows, 1);
    assert.equal(state.receiptRows, 1);
    assert.equal(state.report.items.length, 1);
    const item = state.report.items[0];
    assert.equal(item.receiptAmount, 10000);
    assert.equal(item.chargeAmount, 10500);
    assert.equal(item.receiptDifference, 500);
    return { localFilesRead: 2, receiptAmount: item.receiptAmount, chargeAmount: item.chargeAmount,
      receiptDifference: item.receiptDifference, electron: process.versions.electron, arch: process.arch };
  } finally {
    service.discard();
  }
}

async function run() {
  assert.equal(process.platform, 'darwin');
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  assert.equal(process.env.RUNNER_OS, 'macOS');
  if (process.versions.electron) {
    const { app } = require('electron');
    app.disableHardwareAcceleration();
    try {
      await app.whenReady();
      const value = await compareLocalFiles(process.env.SYNK_QA_ARCHIVE, process.env.SYNK_QA_DIRECTORY);
      fs.writeFileSync(process.env.SYNK_QA_RESULT, JSON.stringify(value), { flag: 'wx' });
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
    return;
  }

  const [configFile, output] = process.argv.slice(2);
  assert.ok(configFile && output, 'Usage: node mac-card-reconciliation-native-qa.cjs <native-config.json> <report.json>');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  assert.equal(config.arch, process.arch);
  const archive = config.bundles.platform.archive;
  const hash = () => createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  const originalHash = hash();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-card-native-'));
  const resultFile = path.join(directory, 'result.json');
  try {
    const electron = createRequire(path.join(process.cwd(), 'package.json'))('electron');
    const child = spawnSync(electron, [__filename, '--user-data-dir=' + path.join(directory, 'profile')], {
      env: { ...process.env, SYNK_QA_ARCHIVE: archive, SYNK_QA_DIRECTORY: directory, SYNK_QA_RESULT: resultFile },
      encoding: 'utf8', timeout: 120000
    });
    assert.equal(child.status, 0, child.error?.message || child.stderr || child.stdout);
    const value = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
    assert.equal(value.arch, process.arch);
    assert.equal(hash(), originalHash);
    const report = { ok: true, candidateAsarSHA256: originalHash, ...value };
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    console.log(JSON.stringify(report));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

if (require.main === module || (process.versions.electron && process.env.SYNK_QA_RESULT)) run().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { compareLocalFiles };
