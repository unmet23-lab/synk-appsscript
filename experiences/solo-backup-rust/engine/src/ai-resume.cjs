'use strict';
// No renderer-chosen paths. Bind the last full restore to the local engine, profile
// and restore result. Only use hashes read from the encrypted repository itself.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { directory, overlap } = require('./paths.cjs');
const { permitted, MANIFEST, tagged } = require('./ai-work.cjs');
const { toolOf } = require('./ai-handoff.cjs');
const MB = 1024 * 1024;
const changed = () => { throw new Error('복구한 자료를 다시 확인해 주세요.'); };
const same = (a,b) => path.relative(a,b) === '';
function context(engine) {
  const c = engine.config;
  return c?.repositoryId ? createHash('sha256').update(JSON.stringify(
    [engine.providerType, c.repositoryId, c.vaultId, engine.hostName, c.mode, c.readOnly === true])).digest('hex') : null;
}
function active(engine) {
  const r = engine.aiRestored;
  return r && r.context === context(engine) && r.path === engine.config?.lastRestore?.path
    && r.completed === engine.config.lastRestore.at ? r : null;
}
function ready(engine) {
  const r = active(engine);
  return r ? { id: r.id, at: r.at } : null;
}
function invalidate(engine) {
  engine.aiRestored = null;
  engine.aiPreview = null;
}
function remember(engine, plan) {
  invalidate(engine);
  if (!plan) return;
  const { path: target, at: completed } = engine.config.lastRestore;
  engine.aiRestored = { id: randomUUID(), context: context(engine), path: target, completed,
    root: path.join(target,plan.name), at: plan.backupAt, selector: plan.selector };
}
class SampleMismatch extends Error {}
async function dump(engine, selector, file, limit, sample = false) {
  let size = 0;
  const chunks = [];
  await engine.run(['dump', selector, '/' + file], { timeoutMs: 120000, stderrFails: true, consumeStdout: async input => {
    for await (const part of input) {
      size += part.length;
      if (engine.stopping) changed();
      if (size > limit) {
        if (sample) throw new SampleMismatch();
        changed();
      }
      chunks.push(part);
    }
  } });
  return Buffer.concat(chunks);
}
async function manifest(engine, selector) {
  const doc = JSON.parse((await dump(engine, selector, MANIFEST, 64 * MB)).toString('utf8'));
  if (doc.version !== 1 || !Array.isArray(doc.files) || !doc.files.length || doc.files.length > 800100) changed();
  const seen = new Set();
  for (const r of doc.files) {
    if (!permitted(r?.original) || r.file !== r.original.slice(1) || !Number.isSafeInteger(r.size) || r.size < 0
        || typeof r.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(r.sha256) || seen.has(r.file.toLowerCase())) changed();
    seen.add(r.file.toLowerCase());
  }
  return doc.files;
}
async function drill(engine, snapshots) {
  const base = { at: new Date(engine.now()).toISOString(), files: 0, snapshotAt: null };
  try {
    const snap = snapshots.find(s => s.hostname === engine.hostName && !s.tags?.includes('partial') && Array.isArray(s.paths) && s.paths.some(p => tagged(s,p)));
    if (!snap) return { ...base, result: 'unavailable' };
    base.snapshotAt = snap.time;
    const original = snap.paths.find(p => tagged(snap,p));
    const selector = snap.id + ':/' + original.replace(/^([a-z]):/i,'$1').replaceAll('\\','/').replace(/^\/+/,'');
    const entries = (await manifest(engine,selector)).filter(x => x.size > 0 && x.size <= 4 * MB);
    if (!entries.length) return { ...base, result: 'unavailable' };
    const offset = Math.floor(engine.now() / 604800000) * 3;
    for (let i=0; i<Math.min(3,entries.length); i++) {
      const file = entries[(offset+i) % entries.length];
      const data = await dump(engine,selector,file.file,file.size,true);
      if (data.length !== file.size || createHash('sha256').update(data).digest('hex') !== file.sha256) throw new SampleMismatch();
      base.files++;
    }
    return { ...base, result: 'passed' };
  } catch (e) {
    if (engine.isFirstBackupHandoff?.(e)) throw e;
    const corrupt = /ciphertext verification failed|hash (?:does not match|mismatch)|invalid data returned|pack [a-f0-9]+ not found|blob [a-f0-9]+ not found/i.test(e?.message);
    return { ...base, result: e instanceof SampleMismatch || corrupt ? 'failed' : 'unavailable' };
  }
}
const auto = /^(?:\.codex\/(?:(?:archived_)?sessions|memories(?:_v2)?|generated_images)|\.claude\/(?:projects|plans)|\.gemini\/(?:tmp|antigravity\/brain))\//;
async function stat(file) {
  return fs.lstat(file).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
}
async function safeDir(dir) {
  if (!same(dir, await directory(dir))) changed();
}
// Check each existing parent before creating even one level. Never traverse a
// junction on the way to a missing directory or overwrite an existing leaf.
async function destination(home, rel, create) {
  const components = rel.split('/');
  const leaf = components.pop();
  let dir = home;
  await safeDir(dir);
  for (const name of components) {
    const next = path.join(dir,name);
    if (!await stat(next)) {
      if (!create) return null;
      await fs.mkdir(next, { mode: 0o700 });
    }
    await safeDir(next);
    dir = next;
  }
  const file = path.join(dir,leaf);
  if (await stat(file)) throw Object.assign(new Error('existing'), {code:'EEXIST'});
  return file;
}
async function preview(engine, id) {
  const r = active(engine);
  engine.aiPreview = null;
  if (!r || id !== r.id) changed();
  await engine.identity();
  await engine.assertNoRemoteMaintenance();
  const files = await manifest(engine,r.selector);
  const home = await directory(os.homedir());
  await safeDir(r.root);
  const selected = [], tools = new Set(), excluded = engine.forbidden();
  const sealed = await engine.vaultSealedMatcher();
  let manual = 0, conflicts = 0;
  for (const item of files) {
    if (engine.stopping) changed();
    const rel = item.original;
    if (!auto.test(rel) || rel.split('/').slice(1).some(s => s.startsWith('.') || s.includes('~'))
        || /^(?:agents|claude|gemini|skill)\.md$/i.test(path.basename(rel))) { manual++; continue; }
    try {
      const dest = path.join(home,rel);
      if (excluded.some(p => overlap(p,dest)) || overlap(r.path,dest)) { manual++; continue; }
      await destination(home,rel,false);
      if (await sealed(dest)) { manual++; continue; }
      const source = path.join(r.root,item.file);
      await safeDir(path.dirname(source));
      const info = await stat(source);
      if (!info?.isFile() || info.nlink !== 1 || info.size !== item.size) { manual++; continue; }
      selected.push(item); tools.add(toolOf(rel));
    } catch (e) { if (e.code === 'EEXIST') conflicts++; else manual++; }
  }
  const token = randomUUID();
  engine.aiPreview = { token, r, home, selected, manual, conflicts, until: engine.now() + 10 * 60000 };
  return { token, available: selected.length, conflicts, manual, tools: [...tools] };
}
async function install(root, home, item) {
  const source = path.join(root,item.file);
  const dest = await destination(home,item.original,true);
  const dir = path.dirname(dest);
  const temp = path.join(dir,'.solio-' + randomUUID() + '.tmp');
  await safeDir(path.dirname(source));
  const info = await fs.lstat(source);
  if (!info.isFile() || info.nlink !== 1 || info.size !== item.size) changed();
  const input = await fs.open(source,'r');
  let tempInfo;
  try {
    const data = await input.stat();
    if (data.dev !== info.dev || data.ino !== info.ino || data.nlink !== 1) changed();
    await safeDir(dir);
    const output = await fs.open(temp,'wx',0o600);
    const sha = createHash('sha256');
    let size = 0;
    try {
      tempInfo = await output.stat();
      for await (const buf of input.createReadStream({ autoClose:false })) {
        size += buf.length;
        if (size > item.size) changed();
        sha.update(buf);
        await output.writeFile(buf);
      }
      if (size !== item.size || sha.digest('hex') !== item.sha256) changed();
      await output.sync();
    } finally { await output.close(); }
    await safeDir(dir);
    const end = await fs.lstat(temp);
    if (!end.isFile() || end.ino !== tempInfo.ino || end.dev !== tempInfo.dev || end.nlink !== 1 || end.size !== size) changed();
    // NTFS atomic create-if-absent. Never fall back to an overwriting rename.
    await fs.link(temp,dest);
  } finally {
    await input.close();
    if (tempInfo) {
      await safeDir(dir);
      const info = await stat(temp);
      if (info && info.dev === tempInfo.dev && info.ino === tempInfo.ino) await fs.unlink(temp);
    }
  }
}
async function apply(engine, token) {
  const p = engine.aiPreview;
  engine.aiPreview = null;
  if (!p || token !== p.token || engine.now() >= p.until || active(engine) !== p.r
    || !same(await directory(os.homedir()),p.home)) changed();
  const sealed = await engine.vaultSealedMatcher();
  const result = { added:0, manual:p.manual, conflicts:p.conflicts, failed:0 };
  for (const item of p.selected) {
    if (engine.stopping) { result.failed++; continue; }
    try {
      const file = path.join(p.home,item.original);
      await destination(p.home,item.original,false);
      if (engine.forbidden().some(x => overlap(x,file)) || await sealed(file)) changed();
      await install(p.r.root,p.home,item);
      result.added++;
    } catch (e) {
      if (e.code === 'EEXIST') result.conflicts++;
      else result.failed++;
    }
  }
  return result;
}
module.exports = { context, ready, remember, invalidate, preview, apply, drill };
