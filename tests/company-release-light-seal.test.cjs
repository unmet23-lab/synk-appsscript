'use strict';
// The light deploy tool's record (synk-completed-company-release-light/v1) is the next release's parent. It is checked one level deep:
// its own evidence and candidate files, never a chain of parents.
const test = require('node:test');
const a = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const R = require('../tools/company-release/closed-release.cjs');

const MAN = 'pulse-independent-web-pwa';
function folder(t, change = () => {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'light-seal-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (rel, raw) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, raw); return { path: rel, sha256: R.sha(raw), bytes: raw.length }; };
  const files = { 'company/server.mjs': Buffer.from('export const a = 1;\n'), 'company/server.test.mjs': Buffer.from('import "node:test";\n') };
  const rows = Object.entries(files).map(([rel, raw]) => ({ ...write('candidate/' + rel, raw), path: rel }));
  const manifest = { version: 1, kind: MAN, parentManifestSHA256: 'a'.repeat(64), files: rows };
  const manRaw = R.encode(manifest), manSha = R.sha(manRaw);
  const pins = {};
  pins.manifest = write('candidate/release-manifest.json', manRaw);
  pins.images = write('image-payload.json', R.encode([rows[0]]));
  pins.composition = write('composition.json', R.encode({ manifestSha256: manSha, tests: ['company/server.test.mjs'] }));
  pins.tests = write('evidence/tests.json', R.encode({ manifest: manSha, status: 'passed', counts: { tests: 4, pass: 4, fail: 0, cancelled: 0, skipped: 0 } }));
  pins.swap = write('evidence/swap.json', R.encode({ next: manSha, status: 'swapped', imageId: 'sha256:' + 'b'.repeat(64) }));
  pins.public = write('evidence/public.json', R.encode({ manifest: manSha, status: 'passed' }));
  const seal = { schema: R.LIGHT_SCHEMA, armed: false, release: 96, manifestSha256: manSha, parentManifestSha256: 'a'.repeat(64), imageId: 'sha256:' + 'b'.repeat(64), sourceFiles: 2, imageFiles: 1, selectedTests: 1, productionTests: 4, evidence: pins };
  change({ root, seal, write });
  const sealRaw = R.encode(seal);
  fs.writeFileSync(path.join(root, 'completed-release.json'), sealRaw);
  return { root, sealSha: R.sha(sealRaw), manSha };
}

test('a light record verifies one level deep and returns what the composer reads', t => {
  const { root, sealSha, manSha } = folder(t);
  const v = R.verify(root, sealSha, 0, { shallow: true });
  a.equal(v.manifestSha256, manSha);
  a.equal(v.source.size, 2); a.equal(v.image.size, 1);
  a.deepEqual(v.tests, ['company/server.test.mjs']);
  a.equal(v.productionTests, 4);
  a.equal(v.documents.manifest.kind, MAN);
  // a full verify is the same for a light record: it never walks a chain
  a.equal(R.verify(root, sealSha).manifestSha256, manSha);
});

test('a candidate file changed after the record stops the parent', t => {
  const { root, sealSha } = folder(t);
  fs.writeFileSync(path.join(root, 'candidate/company/server.mjs'), 'export const a = 2;\n');
  a.throws(() => R.verify(root, sealSha, 0, { shallow: true }), /RELEASE_INPUT_SHA/);
});

test('compose rechecks the parent on disk after collecting its source bytes', t => {
  const { compose } = require('../tools/company-release/compose.cjs');
  const { root, sealSha, manSha } = folder(t);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'light-compose-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const donor = Buffer.from('new file');
  fs.mkdirSync(path.join(temp, 'files'));
  fs.writeFileSync(path.join(temp, 'files/new.txt'), donor);
  const carryFile = path.join(temp, 'carry.json');
  const carry = R.encode({ parentManifestSha256: manSha, files: [{ ...R.record('new.txt', donor), beforeSha256: null }] });
  fs.writeFileSync(carryFile, carry);
  const output = path.join(temp, 'output');
  const read = R.read;
  t.mock.method(R, 'read', (file, expected) => {
    const raw = read(file, expected);
    if (file === path.join(temp, 'files/new.txt')) fs.writeFileSync(path.join(root, 'candidate/company/server.mjs'), 'changed');
    return raw;
  });
  a.throws(() => compose({ parent: root, sealSha256: sealSha, carryFile, carrySha256: R.sha(carry), output }), /RELEASE_INPUT_SHA/);
  a.equal(fs.existsSync(output), false);
});

test('a stray file in the record folder stops the parent', t => {
  const { root, sealSha } = folder(t);
  fs.writeFileSync(path.join(root, 'evidence/extra.json'), '{}');
  a.throws(() => R.verify(root, sealSha), /RELEASE_SOURCE_CLOSURE/);
});

test('a record whose tests did not pass, or whose swap did not finish, is no parent', t => {
  const failed = folder(t, ({ seal, write }) => { seal.evidence.tests = write('evidence/tests.json', R.encode({ manifest: 'x', status: 'failed', counts: {} })); });
  a.throws(() => R.verify(failed.root, failed.sealSha), /LIGHT_TESTS_RELEASE|LIGHT_TESTS_NOT_PASSED/);
  const unswapped = folder(t, ({ seal, write }) => { seal.evidence.swap = write('evidence/swap.json', R.encode({ next: seal.manifestSha256, status: 'rolled-back', imageId: seal.imageId })); });
  a.throws(() => R.verify(unswapped.root, unswapped.sealSha), /LIGHT_SWAP_NOT_DONE/);
});

test('counts in the seal must be the folder\'s own counts', t => {
  const { root, sealSha } = folder(t, ({ seal }) => { seal.sourceFiles = 3; });
  a.throws(() => R.verify(root, sealSha), /LIGHT_SEAL_COUNTS/);
});
