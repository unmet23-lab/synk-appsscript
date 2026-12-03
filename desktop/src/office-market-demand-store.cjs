'use strict';

const fs = require('node:fs/promises');
const { constants, renameSync } = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { ID: MEMBER } = require('./site-visits.cjs');

const MAX_BYTES = 4 * 1024 * 1024;
const REVISION = /^revision-[0-9]{16}$/;
const RETIRED = /^\.retired-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const QUARANTINE = /^\.quarantine-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
// An empty file of this name marks a generation reset after quarantine. It
// holds no survey, so the next survey starts as a first survey.
const RESET = 'reset';
const initialGeneration = '0000000000000000';
const queues = new Map();
const utf8 = new TextDecoder('utf-8', { fatal: true });
const error = code => Object.assign(new Error(code), { code });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function checkCurrent(current) {
  if (current() !== true) throw error('AUTH_CHANGED');
}

async function directory(folder, create) {
  if (create) await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  try {
    if (!(await fs.lstat(folder)).isDirectory()) throw error('SNAPSHOT_PATH');
    return true;
  } catch (cause) {
    if (cause.code === 'ENOENT' && !create) return false;
    throw cause;
  }
}

async function writeNew(file, bytes) {
  const handle = await fs.open(file, 'wx', 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function revisions(folder) {
  const names = [];
  for await (const entry of await fs.opendir(folder)) {
    if (REVISION.test(entry.name)) {
      if (!entry.isDirectory()) throw error('SNAPSHOT_PATH');
      names.push(entry.name);
    }
  }
  return names.sort();
}

// The largest revision number issued so far: the damaged generation or any
// generation an earlier, possibly interrupted, recovery already quarantined.
async function highestIssued(folder, damaged) {
  let highest = damaged ? damaged.slice('revision-'.length) : initialGeneration;
  for await (const entry of await fs.opendir(folder)) {
    if (!entry.isDirectory() || !QUARANTINE.test(entry.name)) continue;
    for (const name of await revisions(path.join(folder, entry.name))) {
      if (name.slice('revision-'.length) > highest) highest = name.slice('revision-'.length);
    }
  }
  return highest;
}

async function ensureMember(base, folder) {
  await directory(base, true);
  if (await directory(folder, false)) return;
  const stage = await fs.mkdtemp(path.join(base, '.new-member-'));
  try {
    await fs.mkdir(path.join(stage, 'revision-' + initialGeneration), { mode: 0o700 });
    try {
      await fs.rename(stage, folder);
    } catch (cause) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(cause.code)
          || !await directory(folder, false)) throw cause;
    }
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
  }
}

async function prune(folder) {
  // Retire predecessors in order. Once its staging parent is gone, a delayed
  // writer cannot publish to an old number, even after that number is retired.
  for (const name of (await revisions(folder)).slice(0, -2)) {
    const retired = path.join(folder, '.retired-' + randomUUID());
    try {
      // Remove the old name in one step, so another process never races a
      // recursive deletion of its staging directory under that name on Windows.
      await fs.rename(path.join(folder, name), retired);
    } catch (cause) {
      if (cause.code === 'ENOENT') continue;
      throw cause;
    }
    await fs.rm(retired, { recursive: true, force: true, maxRetries: 4, retryDelay: 10 });
  }
  // Finish any retirement interrupted after its rename by a previous app exit.
  for await (const entry of await fs.opendir(folder)) {
    if (entry.isDirectory() && RETIRED.test(entry.name)) {
      await fs.rm(path.join(folder, entry.name), { recursive: true, force: true, maxRetries: 4, retryDelay: 10 });
    }
  }
}

function createStore(root, validateSnapshot) {
  if (typeof root !== 'string' || !path.isAbsolute(root) || typeof validateSnapshot !== 'function') {
    throw new TypeError('저장소의 절대 경로와 스냅샷 검사 함수가 필요합니다.');
  }
  const base = path.resolve(root);

  function folderFor(member) {
    if (typeof member !== 'string' || member.length > 80 || !MEMBER.test(member)) throw error('ACCOUNT');
    return path.join(base, digest(member));
  }

  function valid(member, value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)
        || !Object.hasOwn(value, 'member') || value.member !== member) return false;
    try { return validateSnapshot(value) === true; } catch { return false; }
  }

  // Only the bytes validated here are written. The caller may reuse its own object.
  function encode(member, value) {
    if (!valid(member, value)) throw error('SNAPSHOT_INVALID');
    let json;
    try { json = JSON.stringify(value); } catch { throw error('SNAPSHOT_INVALID'); }
    if (typeof json !== 'string') throw error('SNAPSHOT_INVALID');
    if (Buffer.byteLength(json) > MAX_BYTES) throw error('SNAPSHOT_TOO_LARGE');
    const stored = JSON.parse(json);
    if (!valid(member, stored)) throw error('SNAPSHOT_INVALID');
    return { bytes: Buffer.from(json), value: stored };
  }

  // null means missing, malformed or outside the schema. I/O and path errors must
  // remain visible: a transient file access failure must never roll a report back.
  async function readBytes(file, limit) {
    let handle;
    try {
      if (!(await fs.lstat(file)).isFile()) throw error('SNAPSHOT_PATH');
      handle = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      const stat = await handle.stat();
      if (!stat.isFile()) throw error('SNAPSHOT_PATH');
      if (stat.size > limit) return null;
      const bytes = Buffer.alloc(stat.size + 1);
      let length = 0;
      while (length < bytes.length) {
        const { bytesRead } = await handle.read(bytes, length, bytes.length - length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      if (length !== stat.size) return null;
      return bytes.subarray(0, length);
    } catch (cause) {
      if (cause.code === 'ENOENT') return null;
      throw cause;
    } finally {
      if (handle) await handle.close();
    }
  }

  async function fingerprints(dir) {
    const bytes = await readBytes(path.join(dir, 'sha256.txt'), 129);
    if (!bytes || bytes.length !== 129) return [];
    const pair = bytes.toString('utf8').split('\n');
    return pair.length === 2 && pair.every(v => /^[a-f0-9]{64}$/.test(v)) ? pair : [];
  }

  async function readFile(file, member, allowed) {
    if (allowed.length === 0) return null;
    const bytes = await readBytes(file, MAX_BYTES);
    if (!bytes || !allowed.includes(digest(bytes))) return null;
    let value;
    try { value = JSON.parse(utf8.decode(bytes)); } catch { return null; }
    return valid(member, value) ? { bytes, value } : null;
  }

  async function previous(folder, member, current) {
    for (;;) {
      const names = await revisions(folder);
      const name = names.at(-1);
      if (!name) throw error('SNAPSHOT_CORRUPT');
      try {
        return await readRevision(folder, member, current, name, names.at(-2));
      } catch (cause) {
        // A slower reader may have selected a generation since retired by two writes.
        if (!['ENOENT', 'SNAPSHOT_CORRUPT'].includes(cause.code)
            || (await revisions(folder)).at(-1) === name) {
          if (cause.code === 'SNAPSHOT_CORRUPT') cause.revision = name;
          throw cause;
        }
      }
    }
  }

  async function readRevision(folder, member, current, name, olderName) {
    const generation = name.slice('revision-'.length);
    if (generation === initialGeneration) return { generation, record: null };
    const dir = path.join(folder, name);
    if (!await directory(dir, false)) throw error('SNAPSHOT_CORRUPT');
    if (await readBytes(path.join(dir, RESET), 0)) return { generation, record: null };
    const file = path.join(dir, 'snapshot.json');
    // Repair may replace the primary's bytes with the verified backup. Both
    // fingerprints remain immutable and the backup must match its own entry.
    const pair = await fingerprints(dir);
    let record = await readFile(file, member, pair);
    if (!record) {
      record = await readFile(path.join(dir, 'backup.json'), member, pair.slice(1));
      if (!record) {
        // Preserve the two damaged files. A new survey will publish a fresh
        // generation; in the meantime only the preceding verified record is shown.
        if (olderName && olderName !== 'revision-' + initialGeneration) {
          const older = path.join(folder, olderName);
          if (await directory(older, false)) {
            const oldPair = await fingerprints(older);
            record = await readFile(path.join(older, 'snapshot.json'), member, oldPair)
              ?? await readFile(path.join(older, 'backup.json'), member, oldPair.slice(1));
          }
        }
        if (!record) throw error('SNAPSHOT_CORRUPT');
        return { generation, record };
      }
      const temp = path.join(dir, randomUUID() + '.repair');
      try {
        await writeNew(temp, record.bytes);
        checkCurrent(current);
        renameSync(temp, file);
      } finally {
        await fs.rm(temp, { force: true });
      }
    }
    return { generation, record };
  }

  async function load(member, current = () => true) {
    const folder = folderFor(member);
    checkCurrent(current);
    const data = await directory(base, false) && await directory(folder, false)
      ? await previous(folder, member, current) : null;
    checkCurrent(current);
    return data?.record?.value ?? null;
  }

  async function publish(folder, member, build, current) {
    checkCurrent(current);
    await ensureMember(base, folder);
    for (;;) {
      const { generation, record } = await previous(folder, member, current);
      checkCurrent(current);
      const nextRevision = Number(generation) + 1;
      if (!Number.isSafeInteger(nextRevision)) throw error('SNAPSHOT_LIMIT');
      const next = encode(member, build(record?.value ?? null, nextRevision));
      const destination = path.join(folder, 'revision-' + String(nextRevision).padStart(16, '0'));
      const predecessor = path.join(folder, 'revision-' + generation);
      let staging;
      try {
        staging = await fs.mkdtemp(path.join(predecessor, '.writing-'));
        await writeNew(path.join(staging, 'snapshot.json'), next.bytes);
        const backupBytes = record?.bytes ?? next.bytes;
        await writeNew(path.join(staging, 'backup.json'), backupBytes);
        await writeNew(path.join(staging, 'sha256.txt'), digest(next.bytes) + '\n' + digest(backupBytes));
        checkCurrent(current);
        // The destination is nonempty after a successful commit. Another process
        // cannot replace it and must rebuild from the winning generation.
        // Keep this rename in the same JS turn as the session check above.
        renameSync(staging, destination);
        staging = null;
        // On Windows a retiring file may still be held open. Retry on the next save.
        await prune(folder).catch(() => {});
        return next.value;
      } catch (cause) {
        if (!['ENOENT', 'EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(cause.code)
            || (await revisions(folder)).at(-1) === path.basename(predecessor)) throw cause;
      } finally {
        if (staging) await fs.rm(staging, { recursive: true, force: true, maxRetries: 4, retryDelay: 10 });
      }
    }
  }

  // Runs only while no verified copy remains (load and update report
  // SNAPSHOT_CORRUPT). Every generation moves, bytes intact, into a new
  // .quarantine-<uuid> folder beside them. An empty generation keeps the
  // last issued number, so the next survey neither reuses a revision nor
  // compares against damaged data. I/O errors still surface unchanged.
  async function quarantine(folder, member, current) {
    checkCurrent(current);
    if (!await directory(base, false) || !await directory(folder, false)) return { recovered: false, quarantine: null };
    let damaged;
    try {
      await previous(folder, member, current);
      return { recovered: false, quarantine: null };
    } catch (cause) {
      if (cause.code !== 'SNAPSHOT_CORRUPT') throw cause;
      damaged = cause.revision ?? null;
    }
    const generation = await highestIssued(folder, damaged);
    const holding = path.join(folder, '.quarantine-' + randomUUID());
    await fs.mkdir(holding, { mode: 0o700 });
    for (const name of await revisions(folder)) {
      // Another process may have recovered and published since the check.
      // Its newer generation is healthy and stays where it is.
      if (!damaged || name > damaged) continue;
      checkCurrent(current);
      try {
        renameSync(path.join(folder, name), path.join(holding, name));
      } catch (cause) {
        if (cause.code !== 'ENOENT') throw cause;
      }
    }
    const destination = path.join(folder, 'revision-' + generation);
    const stage = await fs.mkdtemp(path.join(holding, '.reset-'));
    try {
      if (generation !== initialGeneration) await writeNew(path.join(stage, RESET), Buffer.alloc(0));
      checkCurrent(current);
      renameSync(stage, destination);
    } catch (cause) {
      // A concurrent recovery may have placed the same empty generation first.
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(cause.code) || !await directory(destination, false)) throw cause;
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
    return { recovered: true, quarantine: holding };
  }

  function enqueue(folder, task) {
    const prior = queues.get(folder) ?? Promise.resolve();
    const work = prior.then(task);
    const settled = work.catch(() => {});
    queues.set(folder, settled);
    return work.finally(() => {
      if (queues.get(folder) === settled) queues.delete(folder);
    });
  }

  async function update(member, build, current = () => true) {
    const folder = folderFor(member);
    if (typeof build !== 'function' || typeof current !== 'function') throw error('SNAPSHOT_INVALID');
    return enqueue(folder, () => publish(folder, member, build, current));
  }

  async function recoverCorrupt(member, current = () => true) {
    const folder = folderFor(member);
    if (typeof current !== 'function') throw error('AUTH_CHANGED');
    return enqueue(folder, () => quarantine(folder, member, current));
  }

  const save = (member, value, current) => update(member, () => value, current);
  return { load, save, update, recoverCorrupt };
}

module.exports = { createStore, MAX_BYTES };
