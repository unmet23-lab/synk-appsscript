'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID, createHash} = require('node:crypto');
const {performance} = require('node:perf_hooks');
const {setTimeout: delay} = require('node:timers/promises');

// Chromium's OSCrypt Windows Local State format: "DPAPI", a little-endian
// version (1), then the public Microsoft DPAPI provider GUID. The protected
// payload stays in its original file. Never ask Windows to expose a master key.
const HEADER = Buffer.concat([Buffer.from('DPAPI'), Buffer.from('01000000d08c9ddf0115d1118c7a00c04fc297eb', 'hex')]);
const MAX_LOCAL_STATE = 8 * 1024 * 1024;
const notReady = () => Object.assign(new Error('secure_storage_not_ready'), {code: 'secure_storage_not_ready'});

async function persistedIdentity(file) {
  let handle;
  try {
    handle = await fs.open(file, 'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_LOCAL_STATE) return null;
    const bytes = Buffer.alloc(stat.size + 1);
    const read = await handle.read(bytes, 0, bytes.length, 0);
    if (read.bytesRead !== stat.size) return null;
    const key = JSON.parse(bytes.toString('utf8', 0, stat.size)).os_crypt?.encrypted_key;
    if (typeof key !== 'string' || key.length > 65536) return null;
    const wrapped = Buffer.from(key, 'base64');
    if (wrapped.length < 100 || wrapped.toString('base64') !== key ||
        !wrapped.subarray(0, HEADER.length).equals(HEADER)) return null;
    return createHash('sha256').update(wrapped).digest('hex');
  } catch { return null; }
  finally { await handle?.close(); }
}

function createSafeStorageReadiness({safeStorage, sessionDataPath, platform = process.platform,
  timeoutMs = 30000, pollMs = 100}) {
  if (platform !== 'win32') return async () => true;
  let pending, identity;
  async function confirm() {
    if (typeof sessionDataPath !== 'string' || !path.isAbsolute(sessionDataPath) ||
        !Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || !Number.isSafeInteger(pollMs) || pollMs <= 0) throw notReady();
    const file = path.join(sessionDataPath, 'Local State');
    try {
      if (safeStorage.isEncryptionAvailable() !== true) throw notReady();
      const canary = randomUUID();
      // isEncryptionAvailable() on Windows means Electron is ready; this real
      // round trip initializes OSCrypt even on the first launch of a new profile.
      const ciphertext = safeStorage.encryptString(canary);
      if (!Buffer.isBuffer(ciphertext) || !ciphertext.length || ciphertext.equals(Buffer.from(canary)) ||
          safeStorage.decryptString(ciphertext) !== canary) throw notReady();
    } catch { throw notReady(); }

    const deadline = performance.now() + timeoutMs;
    for (;;) {
      const disk = await persistedIdentity(file);
      if (disk) {
        // An externally replaced wrapping key while the current process is live
        // no longer proves that its subsequent ciphertext will survive restart.
        if (identity && identity !== disk) throw notReady();
        identity = disk;
        return true;
      }
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw notReady();
      await delay(Math.min(pollMs, remaining));
    }
  }
  return function ensureReady() {
    // Concurrent registrations share the same in-flight check. Every later
    // paid request rechecks the actual file, and a transient failure can retry.
    pending ??= confirm().finally(() => { pending = null; });
    return pending;
  };
}

module.exports = {createSafeStorageReadiness};
