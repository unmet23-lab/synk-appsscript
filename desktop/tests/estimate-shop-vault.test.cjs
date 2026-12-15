'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { saveVault, openVault } = require('../src/estimate-shop-vault.cjs');

const owner = 'synthetic_member_a';
const password = '검증전용가상암호테스트🔑';
const payload = { version: 2, orders: [{ flavor: '가상 딸기', quantity: 7, code: null }], prices: [] };

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-vault-'));
  t.after(() => {
    for (const entry of fs.readdirSync(dir)) {
      const p = path.join(dir, entry);
      if (fs.lstatSync(p).isDirectory()) fs.rmdirSync(p);
      else fs.unlinkSync(p);
    }
    fs.rmdirSync(dir);
  });
  const file = path.join(dir, 'book.soliobook');
  const parent = {};
  const calls = [];
  function args(chosen = file) {
    const dialog = {
      async showSaveDialog(win, options) {
        calls.push({ win, options });
        return { canceled: false, filePath: chosen };
      },
      async showOpenDialog(win, options) {
        calls.push({ win, options });
        return { canceled: false, filePaths: [chosen] };
      },
    };
    return { owner, password, valid: () => true, parent, dialog };
  }
  return { file, dir, calls, parent, args };
}

function rejects(promise, code) {
  return assert.rejects(promise, error => {
    assert.equal(error.code, code);
    assert.equal(error.message, code);
    assert.equal(error.cause, undefined);
    return true;
  });
}

test('Only the native chooser selects the file. A copied file opens on another path for the same member.', async t => {
  const { dir, file, args, calls, parent } = fixture(t);
  const other = path.join(dir, '복사본.SOLIOBOOK');
  assert.equal(await saveVault({ ...args(), payload, filePath: other }), true);
  assert.equal(fs.existsSync(other), false);
  const bytes = fs.readFileSync(file);
  for (const text of [owner, password, '가상 딸기', 'orders']) assert.equal(bytes.includes(text), false);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0);
  fs.copyFileSync(file, other);
  fs.unlinkSync(file);
  assert.deepEqual(await openVault({ ...args(other), filePath: file }), payload);
  assert.equal(calls.length, 2);
  for (const { win, options } of calls) {
    assert.equal(win, parent);
    assert.deepEqual(options.filters, [{ name: '솔리오 제작표 백업', extensions: ['soliobook'] }]);
  }
  assert.match(calls[0].options.defaultPath, /^solio-\d+\.soliobook$/);
  assert.deepEqual(calls[1].options.properties, ['openFile']);
  await saveVault({ ...args(), payload });
  const fresh = fs.readFileSync(file);
  assert.notDeepEqual(fresh.subarray(8, 24), bytes.subarray(8, 24));
  assert.notDeepEqual(fresh.subarray(24, 36), bytes.subarray(24, 36));
});

test('Wrong credentials, member, header, ciphertext, truncation, extra bytes and tag all fail closed', async t => {
  const { file, args } = fixture(t);
  await saveVault({ ...args(), payload });
  const original = fs.readFileSync(file);
  await rejects(openVault({ ...args(), owner: 'synthetic_member_b' }), 'BACKUP_OPEN');
  await rejects(openVault({ ...args(), password: password+'!' }), 'BACKUP_OPEN');
  for (const index of [7, 8, 24, 36, original.length - 1]) {
    const changed = Buffer.from(original);
    changed[index] ^= 1;
    fs.writeFileSync(file, changed);
    await rejects(openVault(args()), 'BACKUP_OPEN');
  }
  for (const changed of [Buffer.alloc(0), original.subarray(0, -1), Buffer.concat([original, Buffer.alloc(1)])]) {
    fs.writeFileSync(file, changed);
    await rejects(openVault(args()), 'BACKUP_OPEN');
  }
  fs.truncateSync(file, 8 * 1024 * 1024 + 53);
  await rejects(openVault(args()), 'BACKUP_OPEN');
});

test('Never overwrite an existing file or follow a symlink, and refuse non-files', async t => {
  const { file, dir, args } = fixture(t);
  fs.writeFileSync(file, 'preserve-me');
  await rejects(saveVault({ ...args(), payload }), 'BACKUP_SAVE');
  assert.equal(fs.readFileSync(file, 'utf8'), 'preserve-me');
  const folder = path.join(dir, 'folder.soliobook');
  fs.mkdirSync(folder);
  await rejects(openVault(args(folder)), 'BACKUP_OPEN');
  if (process.platform !== 'win32') {
    const link = path.join(dir, 'link.soliobook');
    fs.symlinkSync(file, link);
    await rejects(openVault(args(link)), 'BACKUP_OPEN');
    await rejects(saveVault({ ...args(link), payload }), 'BACKUP_SAVE');
    assert.equal(fs.readFileSync(file, 'utf8'), 'preserve-me');
  }
});

test('Cancellation, invalid paths and dialog errors expose only the documented failure code', async t => {
  const { dir, file, args } = fixture(t);
  const invalid = [file + '.bak', 'relative.soliobook', '', null];
  if (process.platform === 'win32') invalid.push(path.join(dir, 'NUL.soliobook'), file + ':other.soliobook');
  for (const chosen of invalid) {
    await rejects(saveVault({ ...args(chosen), payload }), 'BACKUP_SAVE');
    await rejects(openVault(args(chosen)), 'BACKUP_OPEN');
  }
  const canceled = async () => ({ canceled: true, filePath: file, filePaths: [file] });
  const dialog = { showSaveDialog: canceled, showOpenDialog: canceled };
  await rejects(saveVault({ ...args(), payload, dialog }), 'BACKUP_CANCEL');
  await rejects(openVault({ ...args(), dialog }), 'BACKUP_CANCEL');
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file, file] });
  await rejects(openVault({ ...args(), dialog }), 'BACKUP_OPEN');
  dialog.showSaveDialog = async () => { throw Object.assign(new Error(file), { code: 'VALUE' }); };
  await rejects(saveVault({ ...args(), payload, dialog }), 'BACKUP_SAVE');
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('Invalid credentials, oversized UTF-8 and values JSON cannot round-trip never open the chooser', async t => {
  const { args, calls } = fixture(t);
  for (const bad of ['', '        　 ', 'short', '가상시험용 비밀번호1234', password+' ', 'a'.repeat(129), 'a'.repeat(11) + '\ud800', null]) {
    await rejects(openVault({ ...args(), password: bad }), 'VALUE');
  }
  await rejects(saveVault({ ...args(), owner: '', payload }), 'VALUE');
  const circular = {};
  circular.self = circular;
  const large = '한'.repeat(Math.ceil(8 * 1024 * 1024 / 3));
  for (const invalid of [null, 1, [], { a: undefined }, { a: NaN }, { a: new Date() }, circular, { large }]) {
    await rejects(saveVault({ ...args(), payload: invalid }), 'VALUE');
  }
  assert.deepEqual(calls, []);
});

test('The exact JSON byte cap and both password length boundaries survive a round trip', async t => {
  const { args, file } = fixture(t);
  const max = 8 * 1024 * 1024;
  const size = max - Buffer.byteLength('{"value":""}');
  const value = '가'.repeat(Math.floor(size / 3)) + 'x'.repeat(size % 3);
  const options = { ...args(), password: '🔑'.repeat(64) };
  await saveVault({ ...options, payload: { value } });
  assert.equal(fs.statSync(file).size, max + 52);
  assert.ok((await openVault(options)).value === value);
  fs.unlinkSync(file);
  options.password = '🔑'.repeat(5);
  await saveVault({ ...options, payload: {} });
  assert.deepEqual(await openVault(options), {});
});

test('Session changes during the chooser and asynchronous KDF prevent saving or returning plaintext', async t => {
  const { args, file, calls } = fixture(t);
  await rejects(saveVault({ ...args(), payload, valid: undefined }), 'AUTH_CHANGED');
  await rejects(openVault({ ...args(), valid: () => { throw new Error(file); } }), 'AUTH_CHANGED');
  assert.equal(calls.length, 0);
  let signedIn = true;
  const valid = () => signedIn;
  const dialog = {
    async showSaveDialog() {
      signedIn = false;
      return { canceled: false, filePath: file };
    },
  };
  await rejects(saveVault({ ...args(), payload, valid, dialog }), 'AUTH_CHANGED');
  assert.equal(fs.existsSync(file), false);
  signedIn = true;
  const saving = saveVault({ ...args(), payload, valid });
  queueMicrotask(() => { signedIn = false; });
  await rejects(saving, 'AUTH_CHANGED');
  assert.equal(fs.existsSync(file), false);
  await saveVault({ ...args(), payload });
  signedIn = true;
  const opening = openVault({ ...args(), valid });
  queueMicrotask(() => { signedIn = false; });
  await rejects(opening, 'AUTH_CHANGED');
});

test('Sync failure or corrupted readback cannot report success, and the file handle is closed', async t => {
  const { file, args } = fixture(t);
  const sync = t.mock.method(fs, 'fsyncSync', () => { throw new Error(file); });
  await rejects(saveVault({ ...args(), payload }), 'BACKUP_SAVE');
  assert.equal(sync.mock.callCount(), 1);
  sync.mock.restore();
  fs.unlinkSync(file);
  const original = fs.readSync;
  const read = t.mock.method(fs, 'readSync', function (fd, buffer, ...rest) {
    const n = original.call(fs, fd, buffer, ...rest);
    buffer[buffer.length - 1] ^= 1;
    return n;
  });
  await rejects(saveVault({ ...args(), payload }), 'BACKUP_SAVE');
  assert.ok(read.mock.callCount() > 0);
  read.mock.restore();
  fs.unlinkSync(file);
});
