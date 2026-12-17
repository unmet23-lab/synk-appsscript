'use strict';

const fs = require('./write-guard.cjs').fsp;
const native = require('./write-guard.cjs').fs;
const { constants } = native;
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { ID: MEMBER } = require('./site-visits.cjs');

const MAX_BYTES = 4 * 1024 * 1024;
const REVISION = /^revision-[0-9]{16}$/;
const DAMAGED = /^damaged-[0-9]{16}$/;
const RETIRED = /^\.retired-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const QUARANTINE = /^\.quarantine-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const DATA_FILES = ['snapshot.json', 'backup.json', 'previous.json', 'sha256.txt', 'sha256.bak'];
// An empty file of this name marks a generation reset after quarantine. It
// holds no survey, so the next survey starts as a first survey.
const RESET = 'reset';
// An empty file of this name marks the survey published on top of a reset
// generation. Like a revision 1 it has no baseline by design, so it reads as a
// first survey, while a generation carrying a damaged-N archive reads as recovered.
// It decides only that label: a missing or extra marker never selects a baseline.
const FIRST = 'first';
const initialGeneration = '0000000000000000';
const queues = new Map();
const utf8 = new TextDecoder('utf-8', { fatal: true });
const error = code => Object.assign(new Error(code), { code });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function checkCurrent(current) {
  if (current() !== true) throw error('AUTH_CHANGED');
}

async function renameChecked(source, destination, current, exclusive = false) {
  for (let attempt = 0; ; attempt++) {
    checkCurrent(current);
    try {
      // Windows scanners can hold a path briefly. Every attempt must publish
      // the same staging data in the very same JS turn as the session check.
      native.renameSync(source, destination);
      return;
    } catch (cause) {
      if (!['EPERM', 'EACCES'].includes(cause.code) || attempt === 3) throw cause;
      if (exclusive && await directory(destination, false)) throw cause;
      await delay(10 * 2 ** attempt);
    }
  }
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

async function revisions(folder, pattern = REVISION) {
  const names = [];
  for await (const entry of await fs.opendir(folder)) {
    if (pattern.test(entry.name)) {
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

// Copy through opened regular files only. A damaged file may exceed the ordinary
// snapshot limit: preserve all its bytes with bounded memory, without following links.
async function copyDamagedFile(source, destination, current) {
  let input, output;
  try {
    let before;
    try { before = await fs.lstat(source); } catch (cause) {
      if (cause.code === 'ENOENT') return;
      throw cause;
    }
    if (!before.isFile() || before.nlink !== 1) throw error('SNAPSHOT_PATH');
    input = await fs.open(source, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const stat = await input.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== before.dev || stat.ino !== before.ino) throw error('SNAPSHOT_PATH');
    output = await fs.open(destination, 'wx', 0o600);
    const buffer = Buffer.allocUnsafe(64 * 1024);
    let position = 0;
    while (position < stat.size) {
      checkCurrent(current);
      const { bytesRead } = await input.read(buffer, 0, Math.min(buffer.length, stat.size - position), position);
      if (!bytesRead) throw error('SNAPSHOT_CHANGED');
      await output.writeFile(buffer.subarray(0, bytesRead));
      position += bytesRead;
    }
    const after = await input.stat();
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) throw error('SNAPSHOT_CHANGED');
    await output.sync();
  } finally {
    try { if (input) await input.close(); } finally { if (output) await output.close(); }
  }
}

// Place diagnostics INSIDE the prepared next generation. One rename publishes both
// the fresh survey and its archive; losing writers and cancelled sessions publish neither.
async function preserveDamage(folder, staging, names, current) {
  const name = names.at(-1).replace('revision-', 'damaged-');
  if (await directory(path.join(folder, name), false)) throw error('EEXIST');
  const archive = path.join(staging, name);
  await fs.mkdir(archive, { mode: 0o700 });
  for (const name of names) {
    const dir = path.join(folder, name);
    if (!await directory(dir, false)) throw error('ENOENT');
    const saved = path.join(archive, name);
    await fs.mkdir(saved, { mode: 0o700 });
    for (const file of DATA_FILES) {
      checkCurrent(current);
      await copyDamagedFile(path.join(dir, file), path.join(saved, file), current);
    }
  }
}

// A crash between publishing and moving diagnostics leaves the archive safe inside
// its revision. Moving it out is retried before the revision can ever be retired.
async function moveDiagnostics(folder, name) {
  const number = Number(name.slice('revision-'.length)) - 1;
  if (!Number.isSafeInteger(number) || number < 0) return;
  const archive = 'damaged-' + String(number).padStart(16, '0');
  const source = path.join(folder, name, archive);
  if (!await directory(source, false)) return;
  try {
    await fs.rename(source, path.join(folder, archive));
  } catch (cause) {
    if (cause.code !== 'ENOENT') throw cause;
  }
}

async function prune(folder) {
  // Retire predecessors in order. Once its staging parent is gone, a delayed
  // writer cannot publish to an old number, even after that number is retired.
  const history = await revisions(folder);
  for (const name of history) await moveDiagnostics(folder, name);
  // Only the most recent loss event is retained. It contains at most two original
  // revisions with five files each, regardless of how often recovery is requested.
  const obsolete = [...history.slice(0, -2), ...(await revisions(folder, DAMAGED)).slice(0, -1)];
  for (const name of obsolete) {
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

  function parseHashes(bytes) {
    if (!bytes) return [];
    const hashes = bytes.toString('utf8').split('\n');
    const sha = /^[a-f0-9]{64}$/;
    if (!sha.test(hashes[0]) || !sha.test(hashes[1])) return [];
    if (hashes.length === 2) return hashes; // Legacy backup contains the prior survey.
    return hashes.length === 3 && hashes[0] === hashes[1] &&
      (hashes[2] === '-' || sha.test(hashes[2])) ? hashes : [];
  }

  async function fingerprints(dir) {
    const bytes = await readBytes(path.join(dir, 'sha256.txt'), 194);
    const main = parseHashes(bytes);
    const copy = await readBytes(path.join(dir, 'sha256.bak'), 259);
    if (!copy || copy[64] !== 10 || digest(copy.subarray(65)) !== copy.toString('utf8', 0, 64)) return main;
    const redundant = copy.subarray(65);
    if (bytes?.equals(redundant)) return main;
    const spare = parseHashes(redundant);
    if (!main.length) return spare;
    if (!spare.length) return main;
    // A valid manifest can still have been copied from a different survey.
    // When two well-formed manifests disagree, let the saved data choose.
    for (const [file, index] of [['snapshot.json', 0], ['backup.json', 1], ['previous.json', 2]]) {
      if (main[index] === spare[index]) continue;
      const content = await readBytes(path.join(dir, file), MAX_BYTES);
      if (content === null) continue; // Missing, oversized or changing is not evidence of no baseline.
      const hash = digest(content);
      if (main[index] === hash && spare[index] !== hash) return main;
      if (spare[index] === hash && main[index] !== hash) return spare;
    }
    // Only a disputed field is unknown. The other fields can still authenticate
    // their own files, including when a legacy and a modern manifest coexist.
    const agreed = [0, 1, 2].map(i => main[i] === spare[i] ? main[i] ?? null : null);
    return agreed.every(v => v === null) ? [] : agreed;
  }

  async function readFile(file, member, allowed) {
    if (allowed.length === 0) return null;
    const bytes = await readBytes(file, MAX_BYTES);
    if (!bytes) return null;
    const hash = digest(bytes);
    if (!allowed.includes(hash)) return null;
    let value;
    try { value = JSON.parse(utf8.decode(bytes)); } catch { return null; }
    return valid(member, value) ? { bytes, value, hash } : null;
  }

  async function recoveryBoundary(folder, name) {
    const previousNumber = Number(name.slice('revision-'.length)) - 1;
    if (previousNumber < 1) return false;
    const archive = 'damaged-' + String(previousNumber).padStart(16, '0');
    return await directory(path.join(folder, archive), false) || await directory(path.join(folder, name, archive), false);
  }

  async function previous(folder, member, current, recoverCorrupt = false) {
    for (;;) {
      const names = await revisions(folder);
      const name = names.at(-1);
      if (!name) throw error('SNAPSHOT_CORRUPT');
      try {
        return await readRevision(folder, member, current, name, names.at(-2));
      } catch (cause) {
        // A slower reader may have selected a generation since retired by two writes.
        if (!['ENOENT', 'SNAPSHOT_CORRUPT'].includes(cause.code)) throw cause;
        if ((await revisions(folder)).at(-1) !== name) continue;
        if (recoverCorrupt && cause.code === 'SNAPSHOT_CORRUPT') {
          return { generation: name.slice('revision-'.length), record: null,
            damaged: names.slice(-2).filter(n => n !== 'revision-' + initialGeneration) };
        }
        // Quarantine moves exactly the damaged generation and its predecessors.
        if (cause.code === 'SNAPSHOT_CORRUPT') cause.revision = name;
        throw cause;
      }
    }
  }

  async function readRevision(folder, member, current, name, olderName) {
    const generation = name.slice('revision-'.length);
    if (generation === initialGeneration) return { generation, record: null };
    const dir = path.join(folder, name);
    if (!await directory(dir, false)) throw error('SNAPSHOT_CORRUPT');
    if (await readBytes(path.join(dir, RESET), 0)) return { generation, record: null, reset: true };
    const file = path.join(dir, 'snapshot.json');
    // Repair may replace the primary's bytes with the verified backup. Both
    // fingerprints remain immutable and the backup must match its own entry.
    const pair = await fingerprints(dir);
    let record = await readFile(file, member, pair.slice(0, 2));
    if (!record) {
      record = await readFile(path.join(dir, 'backup.json'), member, pair.slice(1, 2));
      if (!record) {
        // Preserve the two damaged files. A new survey will publish a fresh
        // generation; in the meantime only the preceding verified record is shown.
        if (pair[2] === '-' || pair[2] === null || pair.length < 3 && await recoveryBoundary(folder, name)) throw error('SNAPSHOT_CORRUPT');
        if (olderName && olderName !== 'revision-' + initialGeneration) {
          const older = path.join(folder, olderName);
          if (await directory(older, false)) {
            const oldPair = await fingerprints(older);
            const allowed = pair[2] ? oldPair.slice(0, 2).filter(hash => hash === pair[2]) : oldPair.slice(0, 2);
            record = await readFile(path.join(older, 'snapshot.json'), member, allowed)
              ?? await readFile(path.join(older, 'backup.json'), member, allowed.filter(hash => hash === oldPair[1]));
            if (record) return { generation, record, sourceName: olderName, hashes: oldPair };
          }
        }
        if (pair.length === 3 && pair[2] !== '-') {
          record = await readFile(path.join(dir, 'previous.json'), member, [pair[2]]);
          if (record) return { generation, record }; // Only this previous survey survived.
        }
        throw error('SNAPSHOT_CORRUPT');
      }
      // Copying the backup into a disputed primary could falsely settle the
      // same disagreement on the next read. Retain the original bytes.
      if (pair[0] === null) return { generation, record, sourceName: name, hashes: pair };
      const temp = path.join(dir, randomUUID() + '.repair');
      try {
        await writeNew(temp, record.bytes);
        await renameChecked(temp, file, current);
      } finally {
        await fs.rm(temp, { force: true });
      }
    }
    return { generation, record, sourceName: name, hashes: pair };
  }

  async function baseline(folder, member, data) {
    const { record, sourceName, hashes } = data;
    // If all that survived was a previous survey, a baseline belonging to the
    // damaged newer survey could make it look as if the market had not changed.
    if (!sourceName || hashes[2] === null || record.hash !== hashes[0]) {
      return { previous: null, baselineStatus: 'unavailable' };
    }
    const number = Number(sourceName.slice('revision-'.length));
    const legacy = hashes.length === 2;
    const expected = legacy ? hashes[1] : hashes[2];
    if (expected === '-' || legacy && hashes[0] === hashes[1]) {
      // Revision 1 and the survey published over a quarantine reset never had a
      // baseline. A survey published over a damaged generation lost one.
      const fresh = number === 1 || !legacy && await readBytes(path.join(folder, sourceName, FIRST), 0) !== null;
      const recovered = !legacy || await recoveryBoundary(folder, sourceName);
      const baselineStatus = fresh ? 'first' : recovered ? 'recovered' : 'unavailable';
      return { previous: null, baselineStatus };
    }
    const file = path.join(folder, sourceName, legacy ? 'backup.json' : 'previous.json');
    let prior = await readFile(file, member, [expected]);
    // If the dedicated baseline copy is damaged, accept only the exact bytes
    // fingerprinted when the selected survey was published.
    const older = path.join(folder, 'revision-' + String(number - 1).padStart(16, '0'));
    if (!prior && await directory(older, false)) {
      prior = await readFile(path.join(older, 'snapshot.json'), member, [expected])
        ?? await readFile(path.join(older, 'backup.json'), member, [expected]);
    }
    return { previous: prior?.value ?? null, baselineStatus: prior ? null : 'unavailable' };
  }

  async function loadPair(member, current = () => true) {
    const folder = folderFor(member);
    checkCurrent(current);
    if (await directory(base, false) && await directory(folder, false)) {
      for (;;) {
        checkCurrent(current);
        const data = await previous(folder, member, current);
        if (!data.record) break;
        const pair = await baseline(folder, member, data);
        checkCurrent(current);
        if ((await revisions(folder)).at(-1) === 'revision-' + data.generation) {
          checkCurrent(current);
          const snapshot = data.record.value;
          const storedRevision = Number(data.generation);
          const recovery = Number.isSafeInteger(snapshot.revision) && snapshot.revision < storedRevision
            ? { storedRevision, returnedRevision: snapshot.revision } : null;
          return { snapshot, ...pair, ...(recovery && { recovery }) };
        }
      }
    }
    checkCurrent(current);
    return { snapshot: null, previous: null, baselineStatus: null };
  }

  async function load(member, current = () => true) {
    const folder = folderFor(member);
    checkCurrent(current);
    const data = await directory(base, false) && await directory(folder, false)
      ? await previous(folder, member, current) : null;
    checkCurrent(current);
    return data?.record?.value ?? null;
  }

  async function publish(folder, member, build, current, recoverCorrupt) {
    checkCurrent(current);
    await ensureMember(base, folder);
    for (;;) {
      const { generation, record, damaged, reset } = await previous(folder, member, current, recoverCorrupt);
      checkCurrent(current);
      const nextRevision = Number(generation) + 1;
      if (!Number.isSafeInteger(nextRevision)) throw error('SNAPSHOT_LIMIT');
      // The builder learns whether this generation will carry a damaged-N archive,
      // the same fact loadPair later reads back as the 'recovered' baseline status.
      const next = encode(member, build(record?.value ?? null, nextRevision, { recovered: Boolean(damaged) }));
      const destination = path.join(folder, 'revision-' + String(nextRevision).padStart(16, '0'));
      const predecessor = path.join(folder, 'revision-' + generation);
      let staging;
      try {
        staging = await fs.mkdtemp(path.join(predecessor, '.writing-'));
        await writeNew(path.join(staging, 'snapshot.json'), next.bytes);
        await writeNew(path.join(staging, 'backup.json'), next.bytes);
        if (record) await writeNew(path.join(staging, 'previous.json'), record.bytes);
        const hash = digest(next.bytes);
        const manifest = [hash, hash, record ? record.hash : '-'].join('\n');
        await writeNew(path.join(staging, 'sha256.txt'), manifest);
        await writeNew(path.join(staging, 'sha256.bak'), digest(manifest) + '\n' + manifest);
        if (reset) await writeNew(path.join(staging, FIRST), Buffer.alloc(0));
        if (damaged) await preserveDamage(folder, staging, damaged, current);
        // The destination is nonempty after a successful commit. Another process
        // cannot replace it and must rebuild from the winning generation.
        // Keep this rename in the same JS turn as the session check above.
        await renameChecked(staging, destination, current, true);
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
  // The survey published over that empty generation carries the FIRST marker
  // and reads as a first survey; run({ recoverCorrupt }) instead keeps the
  // damaged files in a damaged-N archive and its survey reads as recovered.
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
      try {
        // Checks the session in the same JS turn as each move.
        await renameChecked(path.join(folder, name), path.join(holding, name), current);
      } catch (cause) {
        if (cause.code !== 'ENOENT') throw cause;
      }
    }
    const destination = path.join(folder, 'revision-' + generation);
    const stage = await fs.mkdtemp(path.join(holding, '.reset-'));
    try {
      if (generation !== initialGeneration) await writeNew(path.join(stage, RESET), Buffer.alloc(0));
      await renameChecked(stage, destination, current, true);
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

  // options.recoverCorrupt (exactly true) publishes over a generation without
  // any verified copy and archives its files as damaged-N inside the new one.
  async function update(member, build, current = () => true, options = {}) {
    const folder = folderFor(member);
    if (typeof build !== 'function' || typeof current !== 'function') throw error('SNAPSHOT_INVALID');
    const recoverCorrupt = options?.recoverCorrupt === true;
    return enqueue(folder, () => publish(folder, member, build, current, recoverCorrupt));
  }

  async function recoverCorrupt(member, current = () => true) {
    const folder = folderFor(member);
    if (typeof current !== 'function') throw error('AUTH_CHANGED');
    return enqueue(folder, () => quarantine(folder, member, current));
  }

  const save = (member, value, current) => update(member, () => value, current);
  return { load, loadPair, save, update, recoverCorrupt };
}

module.exports = { createStore, MAX_BYTES };
