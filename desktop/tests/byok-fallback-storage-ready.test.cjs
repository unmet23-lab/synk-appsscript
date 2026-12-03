'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createSafeStorageReadiness} = require('../src/solio-byok-storage-ready.cjs');

async function fixture(t, {timeoutMs = 0} = {}) {
  const scratch = path.resolve(__dirname, '../../.tmp');
  await fs.mkdir(scratch, {recursive: true});
  const dir = await fs.mkdtemp(path.join(scratch, 'byok-fake-state-'));
  const file = path.join(dir, 'Local State');
  t.after(async () => { await fs.rm(file, {force: true}); await fs.rmdir(dir); });
  const count = {encrypt: 0};
  const fake = {isEncryptionAvailable: () => true,
    encryptString(text) { count.encrypt++; return Buffer.from('fixture-cipher:' + text); },
    decryptString: bytes => bytes.toString().slice('fixture-cipher:'.length)};
  const ready = createSafeStorageReadiness({safeStorage: fake, sessionDataPath: dir,
    platform: 'win32', timeoutMs, pollMs: 2});
  return {ready, file, fake, count};
}
const protectiveHeader = Buffer.from('445041504901000000d08c9ddf0115d1118c7a00c04fc297eb', 'hex');
const wrapping = n => Buffer.concat([protectiveHeader, Buffer.alloc(128, n)]).toString('base64');
const withKey = encrypted_key => JSON.stringify({os_crypt: {encrypted_key}});

test('available OS crypto alone cannot authorize a member key before Local State exists', async t => {
  const {ready, count} = await fixture(t);
  await assert.rejects(ready(), e => e.code === 'secure_storage_not_ready');
  assert.equal(count.encrypt, 1);
});

test('concurrent first registrations wait for the protected record, then share one successful check', async t => {
  const {ready, file, count} = await fixture(t, {timeoutMs: 5000});
  const one = ready();
  const two = ready();
  assert.equal(one, two);
  assert.equal(count.encrypt, 1);
  await fs.writeFile(file, withKey(wrapping(7)));
  assert.deepEqual(await Promise.all([one, two]), [true, true]);
});

test('empty, partial, plaintext, truncated, or malformed wrapping records cannot pass or leak their content', async t => {
  const {ready, file} = await fixture(t);
  const marker = ['sk-', 'synthetic-invalid-state'].join('');
  for (const data of ['{', '{}', withKey(marker), withKey(Buffer.alloc(256).toString('base64')),
    withKey(protectiveHeader.toString('base64')), withKey(wrapping(2) + '!!')]) {
    await fs.writeFile(file, data);
    await assert.rejects(ready(), e => e.code === 'secure_storage_not_ready' && !String(e.stack).includes(marker));
  }
  await fs.writeFile(file, withKey(wrapping(2)));
  assert.equal(await ready(), true);
});

test('removal or replacement after success blocks the next use; unrelated preference changes do not', async t => {
  const {ready, file} = await fixture(t);
  await fs.writeFile(file, withKey(wrapping(2)));
  assert.equal(await ready(), true);
  await fs.writeFile(file, JSON.stringify({os_crypt: {encrypted_key: wrapping(2)}, locale: 'ko'}));
  assert.equal(await ready(), true);
  await fs.unlink(file);
  await assert.rejects(ready(), /secure_storage_not_ready/);
  await fs.writeFile(file, withKey(wrapping(3)));
  await assert.rejects(ready(), /secure_storage_not_ready/);
});

test('Win32 requires working protected encryption and decryption as well as a written record', async t => {
  const {ready, file, fake} = await fixture(t);
  await fs.writeFile(file, withKey(wrapping(2)));
  fake.isEncryptionAvailable = () => false;
  await assert.rejects(ready(), /secure_storage_not_ready/);
  fake.isEncryptionAvailable = () => true;
  fake.decryptString = () => 'wrong';
  await assert.rejects(ready(), /secure_storage_not_ready/);
  fake.encryptString = value => Buffer.from(value);
  fake.decryptString = value => value.toString();
  await assert.rejects(ready(), /secure_storage_not_ready/);
});

test('non-Windows keyrings have no Chromium Windows wrapping file dependency', async () => {
  for (const platform of ['darwin', 'linux']) assert.equal(await createSafeStorageReadiness({platform})(), true);
  await assert.rejects(createSafeStorageReadiness({platform: 'win32', sessionDataPath: ''})(), /secure_storage_not_ready/);
});
