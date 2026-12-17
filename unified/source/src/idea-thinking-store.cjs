'use strict';

const fs = require('./write-guard.cjs').fsp;
const path = require('node:path');
const {createHash} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {setTimeout: sleep} = require('node:timers/promises');

const MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024;
const digest = value => createHash('sha256').update(value).digest('hex');
const error = code => Object.assign(new Error(code), {code});
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function checkId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw error('STORE_ID');
}

async function regularFile(file) {
  let stat;
  try {
    stat = await fs.lstat(file);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  if (!stat.isFile() || stat.nlink !== 1) throw error('STORE_PATH');
  return stat;
}

async function checkedDirectory(dir, create, recursive = false) {
  if (create) {
    try {
      await fs.mkdir(dir, {recursive, mode: 0o700});
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  if (!(await fs.lstat(dir)).isDirectory()) throw error('STORE_PATH');
  return fs.realpath(dir);
}

// This database stores no application data. SQLite holds a nonblocking OS file
// lock until close or process exit. No stale owner file ever has to be removed.
function acquire(file) {
  // SQLite also reserves space for its journal suffix. A normal Windows path
  // near MAX_PATH can fail even though Node can create the snapshot directory.
  const db = new DatabaseSync(path.toNamespacedPath(file));
  try {
    db.exec('BEGIN IMMEDIATE');
    return db;
  } catch (e) {
    db.close();
    if ([5, 6].includes(e.errcode & 255)) throw error('SESSION_BUSY');
    throw e;
  }
}

function encode(memberId, sessionId, state) {
  if (!record(state)) throw error('STORE_STATE');
  const json = JSON.stringify(state, (_key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value) ||
        ['undefined', 'function', 'symbol', 'bigint'].includes(typeof value)) throw error('STORE_STATE');
    return value;
  });
  if (!json.startsWith('{')) throw error('STORE_STATE'); // e.g. a root toJSON returning a scalar
  // Both fragments are already valid JSON. Embed the serialized state directly
  // to retain the v1 envelope and avoid parsing and re-encoding every answer.
  const header = JSON.stringify({version: 1, memberId, sessionId, checksum: digest(json)});
  const bytes = Buffer.from(header.slice(0, -1) + ',"state":' + json + '}');
  if (bytes.length > MAX_SNAPSHOT_BYTES) throw error('STORE_SIZE');
  return bytes;
}

async function readBytes(file) {
  const stat = await regularFile(file);
  if (!stat) return null;
  if (stat.size > MAX_SNAPSHOT_BYTES) throw error('STORE_SIZE');
  return fs.readFile(file);
}

function decode(bytes, memberId, sessionId) {
  if (bytes === null) return null;
  let envelope;
  try {
    envelope = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw error('STORE_CORRUPT');
  }
  if (envelope?.version !== 1 || envelope.memberId !== memberId || envelope.sessionId !== sessionId ||
      !record(envelope.state) || digest(JSON.stringify(envelope.state)) !== envelope.checksum) {
    throw error('STORE_CORRUPT');
  }
  return envelope.state;
}

async function removeStagingFile(file) {
  if (await regularFile(file)) await fs.unlink(file);
}

// Antivirus scanners and search indexers briefly hold new files open on Windows,
// and rename then fails with a sharing error. Retry for about two seconds.
const RENAME_RETRY_MS = [10, 20, 40, 80, 160, 320, 640, 640];
const transientRename = new Set(['EPERM', 'EACCES', 'EBUSY']);

// Every attempt first proves the committed file is still the one this lock
// owner wrote, so a retry never replaces bytes someone else changed.
async function renameWithRetry(from, to, verifyCurrent) {
  for (let attempt = 0; ; attempt++) {
    await verifyCurrent();
    try {
      return await fs.rename(from, to);
    } catch (e) {
      if (!transientRename.has(e.code) || attempt >= RENAME_RETRY_MS.length) throw e;
      await sleep(RENAME_RETRY_MS[attempt]);
    }
  }
}

async function replaceSnapshot(dir, temp, file, bytes, verifyCurrent) {
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    // A status reader holding the old file open can also deny the replacement.
    // Never unlink the old snapshot.
    await renameWithRetry(temp, file, verifyCurrent);
    // Windows cannot open a directory as a FileHandle. The old or new complete
    // file is visible after a process exit on either platform.
    if (process.platform !== 'win32') {
      const directory = await fs.open(dir, 'r');
      try { await directory.sync(); } finally { await directory.close(); }
    }
  } catch (e) {
    await fs.rm(temp, {force: true});
    throw e;
  }
}

function createIdeaStore(root) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw error('STORE_PATH');
  const location = path.resolve(root);

  async function sessionDirectory(memberId, sessionId, create) {
    checkId(memberId);
    checkId(sessionId);
    const base = await checkedDirectory(location, create, true);
    // Hash the exact IDs separately: Windows filenames fold case and reserve
    // device names. Two accounts differing only in case still get distinct files.
    const member = path.join(base, 'm-' + digest(memberId));
    const dir = path.join(member, 's-' + digest(sessionId));
    if (await checkedDirectory(member, create) !== member || await checkedDirectory(dir, create) !== dir) {
      throw error('STORE_PATH');
    }
    return dir;
  }

  // A status reader sees one complete rename, even while the engine holds the
  // writer lock. It neither creates folders nor cleans the writer's staging file.
  async function readSession(memberId, sessionId) {
    try {
      const dir = await sessionDirectory(memberId, sessionId, false);
      return decode(await readBytes(path.join(dir, 'snapshot.json')), memberId, sessionId);
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  async function withSession(memberId, sessionId, work) {
    if (typeof work !== 'function') throw error('STORE_CALLBACK');
    const dir = await sessionDirectory(memberId, sessionId, true);
    const file = path.join(dir, 'snapshot.json');
    const temp = path.join(dir, 'snapshot.next');
    const lock = path.join(dir, 'writer.sqlite');
    await regularFile(lock);
    const db = acquire(lock);
    let active = true;
    let tail = Promise.resolve();
    async function verifyDirectory() {
      if (await fs.realpath(dir) !== dir || !(await fs.lstat(dir)).isDirectory()) {
        throw error('STORE_PATH');
      }
    }
    const enqueue = operation => {
      if (!active) return Promise.reject(error('STORE_CLOSED'));
      tail = tail.then(operation);
      // The callback can enqueue work without awaiting it. withSession drains
      // that work before releasing the lock, including the first write failure.
      tail.catch(() => {});
      return tail;
    };
    try {
      await verifyDirectory();
      let committed = await readBytes(file);
      const initialState = decode(committed, memberId, sessionId);
      async function verifyCurrent() {
        await verifyDirectory();
        const current = await readBytes(file);
        // Only this lock owner may replace the file. Compare all bytes, even
        // for a valid foreign replacement or a same-length change on coarse clocks.
        if (current === null ? committed !== null : committed === null || !current.equals(committed)) {
          throw error('STORE_CORRUPT');
        }
      }
      await removeStagingFile(temp);
      return await work({
        initialState,
        load: () => enqueue(async () => {
          await verifyCurrent();
          // The bytes have already been validated. Give each caller its own object.
          return committed === null ? null : JSON.parse(committed.toString('utf8')).state;
        }),
        save(state) {
          if (!active) return Promise.reject(error('STORE_CLOSED'));
          // Capture at submission, even when another checkpoint is still writing.
          const bytes = encode(memberId, sessionId, state);
          return enqueue(async () => {
            await verifyDirectory();
            await replaceSnapshot(dir, temp, file, bytes, verifyCurrent);
            committed = bytes;
          });
        },
      });
    } finally {
      active = false;
      try { await tail; } finally { db.close(); }
    }
  }
  return {withSession, readSession};
}

module.exports = {createIdeaStore};
