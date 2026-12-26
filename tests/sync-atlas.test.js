'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('./lib/큰견줌.cjs');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const script = path.join(root, 'tools/sync-atlas.js');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')).digest('hex');

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-atlas-sync-'));
  const talk = path.join(temp, 'talk');
  fs.mkdirSync(talk);
  fs.writeFileSync(path.join(talk, 'package.json'), '{}');
  t.after(() => {
    // This test-created absolute directory is the only recursive cleanup target.
    assert.equal(path.dirname(temp), path.resolve(os.tmpdir()));
    assert.ok(path.basename(temp).startsWith('synk-atlas-sync-'));
    fs.rmSync(temp, { recursive: true });
  });
  const run = (...args) => spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8', env: { ...process.env, SYNK_TALK_ROOT: talk },
  });
  const write = (relative, text) => { const file = path.join(talk, relative); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  return { temp, talk, run, write };
}
// What Talk's app, lib and server functions import today (src/, lib/, a 동봉.json and a test).
function talkLikeImports(write) {
  write('src/learning.js', "import { createGame } from '../lib/atlas/game-learning.js';\nimport { createMap } from '../lib/atlas/strata/index.js';\nimport map from '../lib/atlas/strata/maps/topik-i.json';\n");
  write('src/letter.js', "import { letterFocus } from '../lib/atlas/experiences.js';\n");
  write('lib/session.js', "const { createSession } = require('./atlas/engine.js');\nconst { kernelEvents } = require('./atlas/preferences.js');\n");
  write('supabase/functions/events/동봉.json', JSON.stringify({ 'preferences.mjs': 'lib/atlas/preferences.js' }));
  write('tests/drift.test.js', "const map = require('../lib/atlas/strata/maps/ko.json');\n");
}

test('Talk receives exactly what it imports and what that loads, with a manifest its own tests can read', t => {
  const { talk, run, write } = fixture(t);
  talkLikeImports(write);
  const result = run('--consumer', 'talk');
  assert.equal(result.status, 0, result.stderr);
  // account-summary.js and Strata's example layer (the sentences the summary carries) go with the server
  // bundles (Talk's synk-server-build.js), memory-sync.js with game-learning.js, learning-pages.js with learning-sync.js.
  // Flow reads Temper's guard in temper.js; the simulation (temper-flow.js) is not loaded by anything Talk imports.
  const copied = ['account-summary.js', 'education.js', 'engine.js', 'experiences.js', 'flow.js', 'game-flow.js', 'game-learning.js', 'learning-ledger.js', 'learning-pages.js', 'learning-sync.js', 'learning.js',
    'memory-sync.js', 'preferences.js', 'temper.js', 'trail-member-observations.js', 'trail-periods.js', 'trail.js', 'vellum-flow.js', 'vellum.js'];
  for (const name of copied) 큰견줌(fs.readFileSync(path.join(talk, 'lib/atlas', name)), fs.readFileSync(path.join(root, 'atlas', name)), name);
  const strata = ['index.js', 'maps/ko.json', 'maps/topik-i.json', 'topik-i-examples.js', 'topik-i.situation-examples.json'];
  for (const name of strata) 큰견줌(fs.readFileSync(path.join(talk, 'lib/atlas/strata', name)), fs.readFileSync(path.join(root, 'strata', name)));
  // The example layer brings only its sentences: neither the form reader nor the word list follows it.
  for (const name of ['topik-i-forms.js', 'topik-i.words.json', 'topik-i.grammar.json']) assert.equal(fs.existsSync(path.join(talk, 'lib/atlas/strata', name)), false, name);
  assert.equal(fs.existsSync(path.join(talk, 'lib/atlas/ask.js')), false, 'nothing in Talk imports it');
  const manifest = JSON.parse(fs.readFileSync(path.join(talk, 'lib/atlas/sync-manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest.files), [...copied, ...strata.map(name => `strata/${name}`)].sort());
  for (const [name, hash] of Object.entries(manifest.files)) assert.equal(sha(path.join(talk, 'lib/atlas', name)), hash);
  assert.match(manifest.engine, /^atlas-\d+\.\d+\.\d+$/);
  assert.equal(run('--consumer', 'talk', '--check').status, 0);
  fs.appendFileSync(path.join(talk, 'lib/atlas/preferences.js'), '\n// drift');
  fs.unlinkSync(path.join(talk, 'lib/atlas/flow.js'));
  const drift = run('--consumer', 'talk', '--check');
  assert.notEqual(drift.status, 0);
  assert.match(drift.stderr, /preferences\.js: differs/);
  assert.match(drift.stderr, /flow\.js: missing/, 'every difference is listed at once');
  assert.match(fs.readFileSync(path.join(talk, 'lib/atlas/preferences.js'), 'utf8'), /drift/, 'check changes nothing');
});

test('LF and CRLF checkouts keep the same manifest and do not rewrite equivalent source', t => {
  const { talk, run, write } = fixture(t);
  talkLikeImports(write);
  assert.equal(run('--consumer','talk').status,0);
  const manifestFile=path.join(talk,'lib/atlas/sync-manifest.json');
  const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
  for(const name of [...Object.keys(manifest.files),'sync-manifest.json']){
    const file=path.join(talk,'lib/atlas',name);
    fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/\r?\n/g,'\r\n'));
  }
  const check=run('--consumer','talk','--check');assert.equal(check.status,0,check.stderr);
  const before=fs.readFileSync(manifestFile);
  const again=run('--consumer','talk');assert.equal(again.status,0,again.stderr);
  assert.deepEqual(fs.readFileSync(manifestFile),before,'equivalent checkout should not be rewritten');
});

test('a copy nothing imports any more is removed; Talk\'s own files and edited copies are kept', t => {
  const { talk, run, write } = fixture(t);
  write('src/consult.js', "import { choose } from '../lib/atlas/ask.js';\n");
  assert.equal(run('--consumer', 'talk').status, 0);
  assert.ok(fs.existsSync(path.join(talk, 'lib/atlas/ask.js')));
  write('lib/atlas/local-note.js', '// Talk-only file next to the copy');
  fs.unlinkSync(path.join(talk, 'src/consult.js'));
  const result = run('--consumer', 'talk');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /removed .*ask\.js/);
  assert.equal(fs.existsSync(path.join(talk, 'lib/atlas/ask.js')), false);
  assert.equal(fs.readFileSync(path.join(talk, 'lib/atlas/local-note.js'), 'utf8'), '// Talk-only file next to the copy');
  // An edited copy that is no longer needed is left for a person and reported.
  write('src/consult.js', "import { choose } from '../lib/atlas/ask.js';\n");
  assert.equal(run('--consumer', 'talk').status, 0);
  fs.appendFileSync(path.join(talk, 'lib/atlas/ask.js'), '\n// edited in Talk');
  fs.unlinkSync(path.join(talk, 'src/consult.js'));
  const kept = run('--consumer', 'talk');
  assert.notEqual(kept.status, 0);
  assert.match(kept.stderr, /ask\.js: no longer needed, but edited in place/);
  assert.ok(fs.existsSync(path.join(talk, 'lib/atlas/ask.js')));
});

test('the server bundle is rebuilt by Talk\'s own generator in the same run and checked', t => {
  const { talk, run, write } = fixture(t);
  // A stand-in for Talk's tools/synk-server-build.js with the same build()/write() shape.
  write('tools/synk-server-build.js', "const fs=require('node:fs'),path=require('node:path');const root=path.resolve(__dirname,'..');\n"
    + "function build(){return '// bundle\\nmodule.exports = '+JSON.stringify({trail:fs.readFileSync(path.join(root,'lib/atlas/trail.js'),'utf8').length,engine:fs.readFileSync(path.join(root,'lib/atlas/engine.js'),'utf8').length})+';\\n';}\n"
    + "function write(){const f=path.join(root,'supabase/functions/_shared/synk-atlas.js');fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,build());}\nmodule.exports={build,write};\n");
  const result = run('--consumer', 'talk');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /rebuilt .*synk-atlas\.js/);
  const bundle = path.join(talk, 'supabase/functions/_shared/synk-atlas.js');
  assert.match(fs.readFileSync(bundle, 'utf8'), /^\/\/ bundle/);
  assert.deepEqual(require(bundle), {
    trail: fs.readFileSync(path.join(talk, 'lib/atlas/trail.js'), 'utf8').length,
    engine: fs.readFileSync(path.join(talk, 'lib/atlas/engine.js'), 'utf8').length,
  }, 'the rebuilt bundle is an executable module carrying the copied sources');
  assert.match(result.stdout, /engine \(none\) -> atlas-/, 'a changed engine version is called out with the deploy order');
  assert.match(result.stdout, /deploy synk-account, synk-learning and events before releasing an app/);
  assert.equal(run('--consumer', 'talk', '--check').status, 0);
  fs.writeFileSync(bundle, '// stale');
  const stale = run('--consumer', 'talk', '--check');
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /synk-atlas\.js: not rebuilt/);
});

test('an import with no canonical source stops before anything is written', t => {
  const { talk, run, write } = fixture(t);
  write('src/x.js', "import nope from '../lib/atlas/nope.js';\n");
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /lib\/atlas\/nope\.js, which has no canonical source \(src\/x\.js\)/);
  assert.equal(fs.existsSync(path.join(talk, 'lib')), false);
});

test('a run without --consumer checks and syncs Talk', t => {
  const { talk, run } = fixture(t);
  const before = run('--check');
  assert.notEqual(before.status, 0, 'Talk has not been synced yet');
  assert.match(before.stderr, /talk\/lib\/atlas\/engine\.js: missing/);
  assert.equal(fs.existsSync(path.join(talk, 'lib')), false, 'check writes nothing');
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const verified = run('--check');
  assert.equal(verified.status, 0, verified.stderr);
  assert.match(verified.stdout, /verified talk/);
  fs.appendFileSync(path.join(talk, 'lib/atlas/engine.js'), '\n// drift');
  const drift = run('--check');
  assert.notEqual(drift.status, 0);
  assert.match(drift.stderr, /talk\/lib\/atlas\/engine\.js: differs/);
  assert.match(fs.readFileSync(path.join(talk, 'lib/atlas/engine.js'), 'utf8'), /drift/, 'check does not fix drift');
});

test('a missing Talk checkout stops before any mutation', t => {
  const { talk, run } = fixture(t);
  fs.unlinkSync(path.join(talk, 'package.json'));
  const result = run('--consumer', 'talk');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing consumer:/);
  assert.equal(fs.existsSync(path.join(talk, 'lib')), false);
});

test('unknown or missing selectors fail without falling back to Talk', t => {
  const { talk, run } = fixture(t);
  // 'website' was a consumer until 2026-12-26; an old command must stop, not sync something else.
  for (const args of [['--consumer'], ['--consumer', 'typo'], ['--consumer', 'website'], ['--typo']]) {
    assert.notEqual(run(...args).status, 0);
  }
  assert.equal(fs.existsSync(path.join(talk, 'lib')), false);
});
