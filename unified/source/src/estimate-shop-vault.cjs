'use strict';

// Version 1: magic/version | salt | IV | ciphertext | GCM tag.
// The signed-in member ID is authenticated, never written to the file.
const crypto = require('node:crypto');
const path = require('node:path');
const { isDeepStrictEqual, promisify, TextDecoder } = require('node:util');
const { fs } = require('./write-guard.cjs');

const MAGIC = Buffer.from('SOLIOBK\x01', 'ascii');
const SALT = 16, IV = 12, TAG = 16, HEADER = MAGIC.length + SALT + IV;
const MAX_JSON = 8 * 1024 * 1024;
const scrypt = promisify(crypto.scrypt);
const KDF = { N: 1 << 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };

class VaultError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function current(valid) {
  try { if (valid() === true) return; } catch {}
  throw new VaultError('AUTH_CHANGED');
}

function encode(payload) {
  try {
    if (payload && Object.getPrototypeOf(payload) === Object.prototype) {
      const json = JSON.stringify(payload);
      if (Buffer.byteLength(json) <= MAX_JSON && isDeepStrictEqual(JSON.parse(json), payload)) {
        return Buffer.from(json);
      }
    }
  } catch {}
  throw new VaultError('VALUE');
}

function selectedPath(choice, save) {
  if (choice?.canceled === true) throw new VaultError('BACKUP_CANCEL');
  const paths = save ? [choice?.filePath] : choice?.filePaths;
  if (!Array.isArray(paths) || paths.length !== 1) throw new Error();
  const file = paths[0];
  if (typeof file !== 'string' || !path.isAbsolute(file) || file.includes('\0') ||
      path.extname(file).toLowerCase() !== '.soliobook') throw new Error();
  if (process.platform === 'win32') {
    // Exclude device paths, alternate streams and reserved Windows names.
    if (!/^[A-Za-z]:[\\/]/.test(file) || file.slice(2).includes(':') ||
        /^(?:CON|PRN|AUX|NUL|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)/i.test(path.basename(file))) throw new Error();
  }
  return file;
}

function fileSize(stat) {
  if (!stat.isFile() || stat.size < HEADER + TAG + 2 || stat.size > HEADER + TAG + MAX_JSON) throw new Error();
  return stat.size;
}

function readBounded(fd, file, expected) {
  const stat = fs.fstatSync(fd);
  const length = fileSize(stat);
  if (length !== expected) throw new Error();
  const bytes = Buffer.alloc(length);
  for (let offset = 0; offset < length;) {
    const n = fs.readSync(fd, bytes, offset, length - offset, offset);
    if (!n) throw new Error();
    offset += n;
  }
  const after = fs.lstatSync(file);
  if (fileSize(after) !== length || stat.dev !== after.dev || stat.ino !== after.ino ||
      !bytes.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error();
  return bytes;
}

function readVault(file) {
  const length = fileSize(fs.lstatSync(file));
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | (O_NOFOLLOW || 0) | (O_NONBLOCK || 0));
  try { return readBounded(fd, file, length); } finally { fs.closeSync(fd); }
}

function encrypt(header, key, owner, plain) {
  const cipher = crypto.createCipheriv('aes-256-gcm', key, header.subarray(-IV), { authTagLength: TAG });
  cipher.setAAD(Buffer.concat([header, Buffer.from(owner)]));
  return Buffer.concat([header, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
}

function decrypt(bytes, key, owner, consume) {
  const header = bytes.subarray(0, HEADER);
  const cipher = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(-IV), { authTagLength: TAG });
  cipher.setAAD(Buffer.concat([header, Buffer.from(owner)]));
  cipher.setAuthTag(bytes.subarray(-TAG));
  const plain = cipher.update(bytes.subarray(HEADER, -TAG));
  try {
    cipher.final(); // GCM emits no padding. Authenticate before parsing any plaintext.
    return consume(plain);
  } finally { plain.fill(0); }
}

function decode(plain) {
  const json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(plain);
  const payload = JSON.parse(json);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error();
  return payload;
}

function writeNew(file, bytes, key, owner, plain, valid) {
  // Do not yield between the ownership check and the exclusive write.
  current(valid);
  const fd = fs.openSync(file, 'wx+', 0o600);
  try {
    fs.writeFileSync(fd, bytes);
    fs.fsyncSync(fd);
    const persisted = readBounded(fd, file, bytes.length);
    if (!persisted.equals(bytes) || !decrypt(persisted, key, owner, data => plain.equals(data))) throw new Error();
  } finally { fs.closeSync(fd); }
  // Never unlink by path on failure: the user may have replaced it.
  return true;
}

async function vault(options, save) {
  let plain, key, valid;
  try {
    const { owner, password, dialog, parent } = options;
    valid = options.valid;
    current(valid);
    if (typeof owner !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(owner) ||
        typeof password !== 'string' || password.length < 10 || password.length > 128 ||
        /\s/u.test(password) || !password.isWellFormed()) throw new VaultError('VALUE');
    if (save) plain = encode(options.payload);
    const filters = [{ name: '솔리오 제작표 백업', extensions: ['soliobook'] }];
    const choice = save
      ? await dialog.showSaveDialog(parent, { defaultPath: 'solio-'+Date.now()+'.soliobook', filters })
      : await dialog.showOpenDialog(parent, { properties: ['openFile'], filters });
    current(valid);
    const file = selectedPath(choice, save);
    const bytes = save ? null : readVault(file);
    const header = save
      ? Buffer.concat([MAGIC, crypto.randomBytes(SALT + IV)])
      : bytes.subarray(0, HEADER);
    current(valid);
    key = await scrypt(password, header.subarray(MAGIC.length, MAGIC.length + SALT), 32, KDF);
    current(valid);
    const result = save
      ? writeNew(file, encrypt(header, key, owner, plain), key, owner, plain, valid)
      : decrypt(bytes, key, owner, decode);
    current(valid);
    return result;
  } catch (error) {
    current(valid);
    if (error instanceof VaultError) throw error;
    throw new VaultError(save ? 'BACKUP_SAVE' : 'BACKUP_OPEN');
  } finally {
    key?.fill(0);
    plain?.fill(0);
  }
}

module.exports = { saveVault: options => vault(options, true), openVault: options => vault(options, false) };
