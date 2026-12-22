import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('../tools/감각층소리합성.js', import.meta.url));
test('effect CLI completes all 39 WAVs in report order and reports a failed file', t => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wav-'));
  const root = path.join(parent, 'effects');
  t.after(() => fs.rmSync(parent, {recursive:true, force:true}));
  const run = (...options) => spawnSync(process.execPath, [...options, script, '--out', root], {
    windowsHide:true, encoding:'utf8', env:{...process.env, SYNK_CORTEX_NATIVE:'off'}
  });
  if (process.platform === 'win32') {
    const inject = path.join(parent, 'delayed-error.cjs');
    fs.writeFileSync(inject, `
      const fs = require('node:fs');
      const save = fs.promises.writeFile;
      fs.promises.writeFile = async (file, data) => {
        if (file.endsWith('tap_1.wav')) throw Error('simulated disk error');
        await new Promise(resolve => setTimeout(resolve, 3));
        return save(file, data);
      };
    `);
    const rejected = run('--require',inject);
    assert.notEqual(rejected.status,0);
    assert.match(rejected.stderr,/simulated disk error/);
    assert.equal(rejected.stdout,'');
    assert.deepEqual(fs.readdirSync(parent),['delayed-error.cjs']);
    fs.unlinkSync(inject);
  }
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const names = first.stdout.trim().split(/\r?\n/).slice(1).map(line => line.trim().split(' ')[0]);
  assert.equal(new Set(names).size, 39);
  assert.equal(names[0], 'A/tap_1.wav');
  assert.equal(names.at(-1), 'body/boing_2.wav');
  const saved = names.map(name => fs.readFileSync(path.join(root, name)));
  // 1cd32a7fee, default guide and seed. The digest includes all filenames
  // in report order followed individually by their complete legacy WAV.
  const digest = createHash('sha256');
  names.forEach((name,i) => digest.update(name).update(saved[i]));
  assert.equal(digest.digest('hex'),'cb3f597ce6535de76074f63b2ff86f7e5a12a38f844d8c9df928bd98d7fb885d');
  assert.deepEqual(fs.readdirSync(parent), ['effects']);
  for (const wav of saved) {
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(4),wav.length-8);
    assert.equal(wav.toString('ascii',8,16),'WAVEfmt ');
    assert.equal(wav.readUInt32LE(24),22050);
    assert.equal(wav.readUInt16LE(34),16);
    assert.equal(wav.toString('ascii',36,40),'data');
    assert.equal(wav.readUInt32LE(40),wav.length-44);
  }
  const old = new Date('2001-01-01T00:00:00Z');
  const stamp = () => names.forEach(name => fs.utimesSync(path.join(root,name), old, old));
  const untouched = () => names.forEach(name =>
    assert.equal(fs.statSync(path.join(root,name)).mtimeMs, old.getTime(), name));
  stamp();
  const again = run();
  assert.equal(again.status,0,again.stderr);
  assert.equal(again.stdout,first.stdout);
  untouched();
  names.forEach((name,i) => assert.deepEqual(fs.readFileSync(path.join(root,name)),saved[i]));
  const changed = path.join(root,names.at(-1));
  const bad = Buffer.from(saved.at(-1));
  bad[44] ^= 1;
  fs.writeFileSync(changed, bad);
  stamp();
  assert.equal(run().status,0);
  assert.deepEqual(fs.readFileSync(changed),saved.at(-1));
  fs.unlinkSync(changed);
  assert.equal(run().status,0);
  assert.deepEqual(fs.readFileSync(changed),saved.at(-1));
  const conflict = path.join(root,names.at(-1));
  fs.unlinkSync(conflict);
  fs.mkdirSync(conflict);
  const failed = run();
  assert.notEqual(failed.status,0);
  assert.match(failed.stderr,/boing_2\.wav/);
  assert.equal(failed.stdout,'');
  const firstFile = path.join(root,names[0]);
  const later = path.join(root,names[1]);
  fs.unlinkSync(firstFile);
  fs.mkdirSync(firstFile);
  fs.writeFileSync(later,'unchanged');
  const stopped = run();
  assert.notEqual(stopped.status,0);
  assert.match(stopped.stderr,/tap_1\.wav/);
  assert.equal(stopped.stdout,'');
  assert.equal(fs.readFileSync(later,'utf8'),'unchanged');
});

test('switching guides replaces existing recordings and verifies the second guide on repeat', t => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wav-guide-'));
  t.after(() => fs.rmSync(parent, {recursive:true, force:true}));
  const root = path.join(parent, 'effects');
  const run = guide => {
    const r = spawnSync(process.execPath, [script, '--out', root, '--가이드', guide], {
      windowsHide:true, encoding:'utf8', env:{...process.env, SYNK_CORTEX_NATIVE:'auto'}
    });
    assert.equal(r.status,0,r.stderr);
    return r.stdout;
  };
  const file = path.join(root, 'M', 'murmur_1.wav');
  const first = run('몽글');
  const original = fs.readFileSync(file);
  const other = run('까몽');
  assert.notDeepEqual(fs.readFileSync(file), original);
  fs.utimesSync(file, 1000000000, 1000000000);
  assert.equal(run('까몽'),other);
  assert.equal(fs.statSync(file).mtimeMs,1000000000000);
  assert.equal(run('몽글'),first);
  assert.deepEqual(fs.readFileSync(file),original);
});
