'use strict';

const MAX_BYTES = 64 * 1024 * 1024;
const MAX_FILES = 2048;

function sameFile(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

function copyJson(value) {
  // Only containers are mutable. Reuse large prompt/answer strings, and avoid
  // consuming the call stack when an older ledger contains nested metadata.
  if (!value || typeof value !== 'object') return value;
  const clone = object => Array.isArray(object) ? object.slice() : {...object};
  const copy = clone(value), pending = [copy];
  while (pending.length) {
    const parent = pending.pop();
    for (const key of Object.keys(parent)) {
      const child = parent[key];
      if (child && typeof child === 'object') {
        parent[key] = clone(child);
        pending.push(parent[key]);
      }
    }
  }
  return copy;
}

// A room snapshot may hydrate and modify its rows. Keep the decoded originals
// private to this login, and give every reader an independent object.
function createSnapshotCache() {
  const entries = new Map();
  let bytes = 0, active = true;
  function forget(name) {
    const previous = entries.get(name);
    if (previous) {
      bytes -= Number(previous.stat.size);
      entries.delete(name);
    }
  }
  async function read(io, name, limit, decode) {
    let handle;
    try {
      // stat(path) can succeed even while another Windows process denies reads.
      handle = await io.open(name, 'r');
      const stat = await handle.stat({bigint:true});
      let entry = entries.get(name);
      if (!entry || !sameFile(stat, entry.stat)) {
        if (stat.size > limit) throw new Error('STORAGE');
        const buffer = await handle.readFile();
        if (buffer.length > limit) throw new Error('STORAGE');
        const value = decode(buffer, stat);
        const stable = sameFile(stat, await handle.stat({bigint:true}));
        forget(name);
        // A scan larger than the budget must keep its hits on the next refresh.
        if (!active || !stable || bytes + Number(stat.size) > MAX_BYTES || entries.size >= MAX_FILES) return value;
        entry = {stat, value};
        entries.set(name, entry);
        bytes += Number(stat.size);
      }
      return copyJson(entry.value);
    } catch (error) { forget(name); throw error; }
    finally { await handle?.close(); }
  }
  function begin() {
    const unused = new Set(entries.keys());
    return {
      read(io, name, limit, decode) {
        unused.delete(name);
        return read(io, name, limit, decode);
      },
      finish() { for (const name of unused) forget(name); }
    };
  }
  return {begin, dispose() { active = false; entries.clear(); bytes = 0; }};
}

module.exports = {createSnapshotCache};
