import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import syntax from '../tools/lib/cortex-syntax.cjs';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { preflight } from '../tools/이해도검문.mjs';
import weak from '../tools/worker-loop/ast-weakening.cjs';
import related from '../tools/관련시험.js';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import { native } from './_cortex-native.cjs';
import { loadWatch } from './_부하판정.cjs';
import { buildBundle, collectFiles, installSteps, verifyNativeUpload } from '../tools/자동화서버/설치.mjs';
import spool from '../tools/lib/원장스풀러.js';
import { drain, recordToRpcCalls, ALLOWED_RPCS } from '../tools/원장드레인.mjs';
import { scanSpool } from '../tools/고유엔진주간증류.mjs';
import { stageExtractionFile } from '../tools/고유엔진증류팩.mjs';

const at = 1797120000000;
const salt = 's'.repeat(32);
const rpc = 'ingest_anon_micro_signal';
const env = mode => ({ ...process.env, SYNK_CORTEX_NATIVE: mode });
const engine = mode => mode === 'off' ? 'js' : 'rust';
const modes = ['off', 'require'];
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wave4-'));
  const keys = ['SYNK_CORTEX_NATIVE', 'SYNK_AGENT_LOOP_V1', 'SYNK_TIER4_TRACE_V1'];
  const saved = keys.map(k => process.env[k]);
  for (const key of keys) delete process.env[key];
  t.after(() => {
    keys.forEach((key, i) => { if (saved[i] === undefined) delete process.env[key]; else process.env[key] = saved[i]; });
    fs.rmSync(root, { force: true, recursive: true });
  });
  const put = (name, bytes) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    return file;
  };
  return { root, put };
}

const pinsRel = 'tools/cortex-native/pins.json';
const testElf = Buffer.from('\x7fELF\x00\xff\r\n', 'latin1');
const filePin = bytes => ({ sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length });
const testPins = () => ({
  schema: 'synk-cortex-native-pins/v1', protocolVersion: 1,
  binaries: { 'win32-x64': filePin(Buffer.from('MZ123')), 'linux-x64': filePin(testElf) },
});

test('Wave 4 --set-pin seals one platform without building or executing the artifact', t => {
  const { put, root } = fixture(t);
  for (const rel of ['cortex-native/install.cjs', 'lib/cargo-artifact.cjs', 'lib/cortex-common.cjs', 'lib/cortex-native-bridge.cjs']) {
    put('tools/' + rel, fs.readFileSync(new URL('../tools/' + rel, import.meta.url)));
  }
  const pins = testPins();
  const file = put(pinsRel, JSON.stringify({ ...pins, binaries: { ...pins.binaries, 'linux-x64': null } }) + '\r\n');
  const seal = (key, input) => execFileSync(process.execPath, [path.join(root, 'tools/cortex-native/install.cjs'), '--set-pin', key, input],
    { stdio: 'pipe', encoding: 'utf8' });
  const elf = put('synk-cortex', testElf);
  assert.deepEqual(JSON.parse(seal('linux-x64', elf)), { platform: 'linux-x64', ...filePin(testElf) });
  const sealed = fs.readFileSync(file);
  assert.equal(sealed.includes(13), false);
  assert.deepEqual(JSON.parse(sealed), pins);
  for (const bad of [put('empty', ''), put('fake', 'MZ1234'), root, path.join(root, 'missing')]) {
    assert.throws(() => seal('linux-x64', bad), /CORTEX_|ENOENT/);
    assert.deepEqual(fs.readFileSync(file), sealed);
  }
  assert.throws(() => seal('unknown', elf), /UNSUPPORTED_PLATFORM/);
  seal('win32-x64', put('test.exe', 'MZ567'));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).binaries, { 'linux-x64': filePin(testElf), 'win32-x64': filePin(Buffer.from('MZ567')) });
});

test('Wave 4 --네이티브올리기 refuses unpinned, mismatched and non-ELF bytes before upload', t => {
  const { put } = fixture(t);
  const file = put('synk-cortex', testElf);
  const pins = testPins();
  const expected = pins.binaries['linux-x64'];
  for (const invalid of [null, [], 'bad', {}, { ...expected, size: '8' }, { ...expected, sha256: '0' }]) {
    assert.throws(() => verifyNativeUpload(file, { ...pins, binaries: { 'linux-x64': invalid } }), /LINUX_PIN_INVALID/);
  }
  assert.throws(() => verifyNativeUpload(put('short', testElf.subarray(0, -1)), pins), /SIZE_MISMATCH/);
  assert.throws(() => verifyNativeUpload(put('changed', Buffer.from('\x7fELF1234')), pins), /HASH_MISMATCH/);
  const fake = Buffer.from('fake ELF');
  pins.binaries['linux-x64'] = filePin(fake);
  assert.throws(() => verifyNativeUpload(put('fake', fake), pins), /ELF_INVALID/);
});

test('Wave 4 deploys the verified ELF before the matching app and stops on installation failure', t => {
  const { put, root } = fixture(t);
  assert.deepEqual(collectFiles().filter(f => f.startsWith('tools/cortex-native/')), [pinsRel]);
  const pins = testPins();
  const file = put('synk-cortex', testElf);
  const native = verifyNativeUpload(file, pins);
  put('synk-cortex', 'changed after verification');
  put(pinsRel, JSON.stringify(pins));
  const bundle = buildBundle([pinsRel], root);
  const calls = [];
  const run = { upload: (buf, remote) => calls.push(['upload', remote, buf]), prep: args => calls.push(args) };
  put(pinsRel, JSON.stringify({ ...pins, binaries: { 'linux-x64': filePin(Buffer.from('other')) } }));
  assert.throws(() => installSteps(run, { bundle: buildBundle([pinsRel], root), native }), /BUNDLE_PIN_MISMATCH/);
  put(pinsRel, JSON.stringify({ ...pins, binaries: { 'linux-x64': {} } }));
  assert.throws(() => installSteps(run, { bundle: buildBundle([pinsRel], root) }), /LINUX_PIN_INVALID/);
  assert.equal(calls.length, 0);
  installSteps(run, { bundle, native });
  assert.deepEqual(calls.map(x => x[0]), ['upload', 'install-native', 'upload', 'deploy']);
  assert.match(calls[0][1], /^\/tmp\/synk-auto-native-[a-f0-9]{24}\.bin$/);
  assert.deepEqual(calls[0][2], testElf);
  assert.deepEqual(calls[1], ['install-native', calls[0][1], native.pin.sha256, String(testElf.length)]);
  calls.length = 0;
  assert.throws(() => installSteps({ ...run, prep: () => { throw Error('rejected'); } }, { bundle, native }), /rejected/);
  assert.equal(calls.length, 1);
});

test('Wave 4 comprehension checks scores, blocks, paths and JS/TS/Python symbols', native, async t => {
  const { root, put } = fixture(t);
  put('lib/calc.ts', 'export const count: number = 1; export function add<T>(n: T) { return n } // function fake() {}');
  put('lib/jobs.py', '"""def fake(): pass"""\nclass Job:\n    async def run(self): pass\n');
  put('lib/r.cjs', 'module.exports = { read() {}, nested: { ghost() {} } };');
  put('tests/check.mjs', 'import { add } from "../lib/calc.js";');
  const spec = {
    targetFiles: ['lib/calc.ts', 'lib/jobs.py', 'lib/r.cjs'], newFiles: ['next/new.ts'],
    requiredSymbols: ['lib/calc.ts#add', 'lib/jobs.py#run', 'lib/jobs.py#Job', 'lib/r.cjs#read', 'next/new.ts#next'],
    verificationCommands: [{ cmd: 'node --test tests/check.mjs', expect: 'exit 0' }],
    summary: 'Check the result of add in calc.ts and run the suite',
  };
  const run = (mode, patch) => preflight({ ...spec, ...patch }, { repo: root, isSanctuaryPath: () => false, env: env(mode) });
  for (const patch of [{}, { requiredSymbols: ['lib/calc.ts#count', 'lib/calc.ts#add'] },
    { targetFiles: ['../escape.js', 'lib', 'no.ts'] },
    { requiredSymbols: ['lib/calc.ts#fake', 'lib/jobs.py#fake', 'lib/r.cjs#ghost'] },
    { newFiles: ['lib/r.cjs', 'x', 'x/part.ts'] }, { touchesSanctuary: true },
    { summary: 'Lyria 사용 금지, Azure TTS로 실사 배우 연기' }, { summary: 'ElevenLabs 음악 생성, frozen_drop' },
    { verificationCommands: [{ cmd: 'node --test tests/missing.mjs', expect: 'exit 0' }] }]) {
    const js = await run('off', patch);
    const rust = await run('require', patch);
    assert.equal(js.engine, 'js');
    assert.equal(rust.engine, 'rust');
    assert.deepEqual(rust, js);
  }
  put('lib/defs.ts', 'export interface Shape {} type Id = number; enum Mode { Ready } class Item { read(){} } ' +
    'const { a: { b: renamed = 1 }, ...rest } = src; const [,first, ...tail] = xs; // type Missing = string');
  put('lib/defs.rs', 'pub fn execute() -> usize { 1 } // pretend');
  put('lib/defs.sql', 'CREATE TABLE users (id INTEGER); -- pretend');
  put('lib/old.js', "module.exports = '\\141';");
  put('lib/new.py', 'x = f"{(\n data["key"]\n)}"\nhexval = f"{255:#x}"\npadded = f"{name:\'>8}"\n' +
    'nested = f"{value:{width}.{precision}f}"\ndef calc(): pass');
  const types = "import type Foo from './a'; import { type Bar } from './b'; node.type\nMissing();\n";
  put('lib/types.ts', types + '@mark class Widget {}\nexport default interface Options {}');
  put('lib/view.tsx', types + 'const view = <div>ok</div>;\nexport interface Props {}');
  const symbols = [...['Shape', 'Id', 'Mode', 'read', 'renamed', 'rest', 'first', 'tail'].map(x => 'lib/defs.ts#' + x),
    'lib/defs.rs#execute', 'lib/defs.sql#users', 'lib/new.py#calc', 'lib/types.ts#Options', 'lib/view.tsx#Props'];
  const missing = ['lib/defs.ts#Missing', 'lib/defs.ts#b', 'lib/defs.rs#pretend', 'lib/defs.sql#user',
    ...['lib/types.ts', 'lib/view.tsx'].flatMap(file => ['Foo', 'Bar', 'Missing'].map(name => file + '#' + name))];
  const check = { targetFiles: ['lib/old.js'], requiredSymbols: [...symbols, ...missing] };
  const a = await run('off', check);
  const b = await run('require', check);
  assert.deepEqual(a, b);
  assert.deepEqual(b.detail.existence.filter(x => !x.ok).map(x => x.target), missing);
  const wall = [];
  const core = [];
  // A missed latency target is judged only when the machine was quiet before, during and after, as S390 (tests/_부하판정.cjs).
  // The checks below still run either way, so the miss is only recorded here and judged at the end.
  const watch = loadWatch();
  for (let i = 0; i < 9; i++) {
    const start = performance.now();
    const r = await run('require', {});
    wall.push(performance.now() - start);
    core.push(r.meta.elapsedMs);
    assert.equal(r.comprehension_preflight_score, 1);
    assert.equal(r.pass, true);
  }
  const median = xs => xs.sort((a, b) => a - b)[4];
  t.diagnostic('gate median ' + median(core).toFixed(2) + ' ms, with verification and spawn ' + median(wall).toFixed(2) + ' ms');
  const fast = median(core) < 30 && median(wall) < 250;
  if (!fast) watch.missed();
  for (const file of ['broken.ts', 'broken.js']) {
    put(file, 'export function valid() {} const = ;');
    const bad = await run('require', { targetFiles: [file], requiredSymbols: [] });
    const jsBad = await run('off', { targetFiles: [file], requiredSymbols: [] });
    assert.deepEqual(jsBad, bad);
    assert.equal(bad.code, 'PARSE_ERROR');
    assert.equal(bad.pass, false);
    assert.equal(bad.comprehension_preflight_score, 0);
  }
  put('external/a.js', 'export const a = true');
  fs.mkdirSync(path.join(root, 'inside'));
  fs.symlinkSync(path.join(root, 'external'), path.join(root, 'inside/alias'), 'junction');
  const escape = await preflight({ targetFiles: ['alias/a.js'], newFiles: ['alias/new.js'] },
    { repo: path.join(root, 'inside'), env: env('require'), isSanctuaryPath: () => false });
  assert.ok(escape.detail.existence.every(x => !x.ok && x.how.includes('링크')));
  if (!fast && watch.skipIfLoaded(t, 'gate latency (median < 30 ms, with verification and spawn < 250 ms)')) return;
  assert.ok(median(core) < 30, JSON.stringify(core));
  assert.ok(median(wall) < 250, JSON.stringify(wall));
});

test('Wave 4 missing parsers stay distinct from syntax errors', t => {
  const load = Module._load;
  let unavailable;
  t.mock.method(Module, '_load', function (id, ...args) {
    if (id === unavailable) throw Object.assign(Error(id), { code: 'MODULE_NOT_FOUND' });
    return load.call(this, id, ...args);
  });
  for (const [name, module] of [['unit.js', 'acorn'], ['unit.tsx', 'esbuild']]) {
    unavailable = module;
    assert.throws(() => syntax.checkSyntax(name, 'const x = 1;'), { code: 'MODULE_NOT_FOUND' });
  }
});

test('Wave 4 hierarchical assertions, option keys, aliases, module resolution and parse failures', native, t => {
  const { root, put } = fixture(t);
  const base = path.join(root, 'base');
  const work = path.join(root, 'work');
  const file = 'tests/unit.test.ts';
  const src = "describe('scope', () => { it('same', () => { assert.equal(x, 1); expect(x) }); it('same', () => { assert.ok(y) }); });";
  put('base/' + file, src);
  put('work/' + file, src.replace('assert.equal', 'return; assert.equal').replace("it('same',", "it('same', {['skip']:true, todo:false, only:1},"));
  put('base/lib/a.ts', 'export function add(n:number) {return n};');
  put('base/lib/b.mts', 'export * from "./a.js";');
  put('base/lib/c.cts', 'exports.read = () => 2;');
  const results = modes.map(mode => {
    process.env.SYNK_CORTEX_NATIVE = mode;
    const problems = weak.analyzeTestWeakening(base, work, [file]);
    const imports = weak.newSymbolImports("import { add, missing } from '../lib/b.mjs'; const {read,lost} = require('../lib/c.cjs')", file, base);
    assert.equal(problems.engine, engine(mode));
    assert.equal(imports.engine, engine(mode));
    return { problems, imports };
  });
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[1].imports.map(i => i.name), ['missing', 'lost']);
  assert.ok(results[1].problems.some(p => p.why === 'skip_or_todo_added'));
  assert.ok(results[1].problems.some(p => p.titles?.includes('["scope","same"]')));
  put('work/' + file, 'const bad: = 2');
  for (const mode of modes) {
    process.env.SYNK_CORTEX_NATIVE = mode;
    assert.deepEqual(weak.analyzeTestWeakening(base, work, [file]), [{ file, why: 'PARSE_ERROR' }]);
    assert.throws(() => weak.newSymbolImports('import {', file, base), { code: 'PARSE_ERROR' });
    put('base/tests/broken.js', 'const =');
    put('work/tests/broken.js', 'const =');
    put('base/tests/x.py', 'def check(): pass');
    put('work/tests/x.py', 'def check(): return 1');
    assert.deepEqual(weak.analyzeTestWeakening(base, work, ['tests/broken.js', 'tests/x.py']), []);
    assert.deepEqual(weak.newSymbolImports('def check(): pass', 'tests/x.py', base), []);
  }
});

test('Wave 4 helper calls and shadowed assertion bindings cannot hide a lost assertion', native, t => {
  const { root, put } = fixture(t);
  const file = 'tests/check.mjs';
  const start = "import assert from 'node:assert/strict'; ";
  for (const [decl, before, after, param = ''] of [
    [start + 'function check(v){ assert.equal(v, 1); }', 'check(f())', 'f()'],
    ['const check = v => expect(v).toBe(1);', 'check(f())', 'f()'],
    [start, 'assert.equal(f(), 1)', 'const assert = { equal(){} }; assert.equal(f(), 1)'],
    ['', 'expect(f())', 'const expect = () => {}; expect(f())'],
    ["const { expect } = require('chai');", 'expect(f()).to.equal(1)', 'f()'],
    ["const assert = require('chai').assert;", 'assert.equal(f(), 1)', 'f()'],
    ["import { expect, assert } from 'vitest';", 'expect(f()).toBe(1); assert.equal(f(), 1)', 'assert.equal(f(), 1)'],
    ['', 'assert.equal(f(), 1)', 'f()', 'assert'],
    [start, 'assert.equal(f(), 1)', "const assert = require('./fake'); assert.equal(f(), 1)"],
  ]) {
    const lost = decl + "test('lost',(" + param + ")=>{";
    put('base/' + file, lost + before + "}); test('other',()=>{})");
    put('work/' + file, lost + after + "}); test('other',()=>{assert.ok(f())})");
    for (const mode of modes) {
      process.env.SYNK_CORTEX_NATIVE = mode;
      const issues = weak.analyzeTestWeakening(path.join(root, 'base'), path.join(root, 'work'), [file]);
      assert.equal(issues.engine, engine(mode));
      assert.deepEqual(issues, [{ file, why: 'fewer_assertions', titles: ['lost'] }], mode + ': ' + before);
    }
  }
});

test('Wave 4 named default and barrel members resolve through transitive ESM bindings', native, t => {
  const { root, put } = fixture(t);
  put('mod.mjs', 'export default { oldFn() {} };');
  put('sub.mjs', 'export const x = { oldFn() {} }; export function oldFn(){}');
  put('named.mjs', "export { x } from './sub.mjs';");
  put('space.mjs', "export * as sub from './sub.mjs';");
  put('local.mjs', "import * as sub from './sub.mjs'; export { sub };");
  put('consts.mjs', "export const LIST = ['a', 'b']; export const logger = makeLogger();");
  for (const mode of modes) {
    process.env.SYNK_CORTEX_NATIVE = mode;
    const open = "import { LIST, logger } from './consts.mjs'; LIST.includes('a'); logger.info()";
    assert.deepEqual(weak.newSymbolImports(open, 'unit.mjs', root), []);
    for (const [file, id] of [['local', 'sub'], ['sub', 'x']]) {
      const prefix = "import { " + id + " } from './" + file + ".mjs'; ";
      for (const use of [`const m = ${id}; m.newFn()`, `let m; m = ${id}; m.newFn()`,
        `const { newFn } = ${id}`, `(${id} as any).newFn()`, `(<any>${id}).newFn()`, `((${id}! satisfies any) as any).newFn()`]) {
        const found = weak.newSymbolImports(prefix + use, 'unit.ts', root);
        assert.equal(found.engine, engine(mode));
        assert.deepEqual(found, [{ module: file + '.mjs', name: 'newFn' }], mode + ': ' + use);
      }
    }
    const alias = "import { sub } from './space.mjs'; const m = sub; m.newFn()";
    assert.deepEqual(weak.newSymbolImports(alias, 'unit.mjs', root), [{ module: 'space.mjs', name: 'newFn' }]);
  }
  for (const [file, binding] of [['mod', 'default'], ['space', 'sub'], ['named', 'x'], ['local', 'sub']]) {
    const src = "import { " + binding + " as mod } from './" + file + ".mjs'; mod.oldFn(); mod.newFn();";
    for (const mode of modes) {
      process.env.SYNK_CORTEX_NATIVE = mode;
      const found = weak.newSymbolImports(src, 'unit.mjs', root);
      assert.equal(found.engine, engine(mode));
      assert.deepEqual(found, [{ module: file + '.mjs', name: 'newFn' }]);
    }
  }
});

test('Wave 4 related tests match for transitive dependencies and textual references', native, t => {
  const { root, put } = fixture(t);
  put('tests/api.test.js', "require('../lib/entry.cjs')");
  put('tests/data.test.js', "read(path.join(root, 'config', 'a.json'))");
  put('tests/other.test.js', "import '../other/index.js'");
  put('lib/entry.cjs', "module.exports = require('./second')");
  put('lib/second.js', "export * from './index.js';");
  put('other/index.js', 'export const other = 4;');
  put('lib/index.js', 'export const a = 1');
  put('config/a.json', '{}');
  for (const args of [['init', '-q'], ['add', '.']]) execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  const choose = () => related.고르기({ root, 바뀐: ['lib/index.js', 'config/a.json'], 지도: null });
  const choices = modes.map(mode => {
    process.env.SYNK_CORTEX_NATIVE = mode;
    const choice = choose();
    assert.equal(choice.engine, engine(mode));
    return choice;
  });
  assert.deepEqual(choices[0], choices[1]);
  assert.deepEqual(choices[1].시험, ['tests/api.test.js', 'tests/data.test.js']);
  const cli = put('tools/관련시험.js', fs.readFileSync(new URL('../tools/관련시험.js', import.meta.url)));
  put('tools/ci넓은시험.js', fs.readFileSync(new URL('../tools/ci넓은시험.js', import.meta.url)));
  fs.symlinkSync(fileURLToPath(new URL('../tools/lib', import.meta.url)), path.join(root, 'tools/lib'), 'junction');
  for (const [file, changed] of [['lib/second.js', ['lib/index.js']], ['tests/api.test.js', ['config.txt']],
    ['lib/broken.ts', ['lib/broken.ts']]]) {
    if (file.endsWith('.ts')) {
      put('tests/api.test.js', "import '../lib/broken.ts'");
      put(file, 'const x: = 2;');
    } else put(file, 'export const = ;');
    const errors = modes.map(mode => {
      process.env.SYNK_CORTEX_NATIVE = mode;
      const result = related.고르기({ root, 바뀐: changed, 지도: null });
      assert.equal(result.engine, engine(mode));
      assert.equal(result.code, 'PARSE_ERROR');
      assert.equal(result.ok, false);
      assert.deepEqual(result.errors, ['PARSE_ERROR: ' + file]);
      assert.deepEqual(result.시험, ['tests/api.test.js', 'tests/data.test.js', 'tests/other.test.js']);
      return result;
    });
    assert.deepEqual(errors[0], errors[1]);
    if (file === 'tests/api.test.js') {
      for (const mode of modes) {
        const result = spawnSync(process.execPath, [cli, ...changed], { cwd: root, env: env(mode), encoding: 'utf8' });
        assert.equal(result.status, 2, result.stderr);
        assert.match(result.stderr, /PARSE_ERROR: tests\/api\.test\.js/);
      }
    }
  }
});

async function mock(t, respond) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const pieces = [];
    for await (const chunk of req) pieces.push(chunk);
    const call = { path: req.url, headers: req.headers, body: Buffer.concat(pieces) };
    calls.push(call);
    const [status, value, delay = 0, headers = {}] = respond(call, calls.length);
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (!res.destroyed) { res.writeHead(status, headers); res.end(JSON.stringify(value)); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { calls, url: 'http://127.0.0.1:' + server.address().port };
}
function send(spoolDir, url, mode, extra = {}) {
  return drain({ spoolDir, url, key: 'mock-key', salt, nowMs: at, allowLocalhost: true, env: env(mode), ...extra });
}
const raw = '{"big":9007199254740993,"nested":[18014398509481987]}';
const row = '{"rpcName":"' + rpc + '","rpcArgs":' + raw + '}';
const names = dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.startsWith('seg-')) : [];

test('Wave 4 source offsets, segment bytes, REST and Edge retain both >53-bit integers', native, async t => {
  const { root, put } = fixture(t);
  const { url, calls } = await mock(t, (_, n) => n % 2 ? [406, { code: 'PGRST106' }] : [200, {}]);
  const file = put('input.jsonl', '이전 줄\n' + row + '\n{}\n');
  for (const mode of modes) {
    process.env.SYNK_CORTEX_NATIVE = mode;
    const spoolDir = path.join(root, mode);
    const result = await spool.appendSpoolFile(file, { spoolDir, nowMs: at, offset: Buffer.byteLength('이전 줄\n'), length: Buffer.byteLength(row) });
    assert.equal(result.engine, engine(mode));
    assert.equal(fs.readFileSync(path.join(spoolDir, names(spoolDir)[0]), 'utf8'), row + '\n');
    const r = await send(spoolDir, url, mode);
    assert.equal(r.engine, engine(mode));
    assert.equal(r.sent, 1);
    assert.deepEqual(names(spoolDir), []);
  }
  assert.equal(calls.length, 4);
  for (const [i, c] of calls.entries()) {
    assert.deepEqual(c.body, Buffer.from(raw));
    assert.equal(c.path, (i % 2 ? '/functions/v1/tier4-drain/' : '/rest/v1/rpc/') + rpc);
    assert.equal(c.headers['content-profile'], i % 2 ? undefined : 'engine');
    assert.equal(c.headers.authorization, 'Bearer mock-key');
  }
});

test('Wave 4 generated reward and human diff requests match JSON.stringify byte for byte', native, async t => {
  const { root, put } = fixture(t);
  const { url, calls } = await mock(t, () => [200, {}]);
  const trace_id = '62a56b55-4da2-4b8f-a405-b35dcc1b2b15';
  const id = 'b4dccf7e-87eb-4580-bd99-db44da51497c';
  const reward = { recordKind: 'delayed_reward', seed: 'post', trace_id, reward_id: id, rewardHorizon: 'IMMEDIATE',
    postKey: 'key', rawOutcomeValue: '7.0', penaltyScore: 0, baseUnhintedScore: 2.5 };
  const diff = { recordKind: 'taste_human_diff', seed: 'taste', source: 'vote', trace_id, diff_id: id, businessUnit: 'ARTIST',
    taskSignature: 'taste.pairwise.vote', aiDraftPayload: { z: 4, a: 3 }, humanFinalPayload: { pick: 1 }, tags: ['good'] };
  for (const mode of modes) {
    put(mode + '/seg-' + at + '-1.jsonl', JSON.stringify(reward) + '\n' + JSON.stringify(diff).replace('"z":4', '"z":4.0') + '\n');
    const result = await send(path.join(root, mode), url, mode);
    assert.equal(result.engine, engine(mode));
    assert.equal(result.sent, 2);
  }
  assert.equal(calls.length, 8);
  assert.deepEqual(calls.slice(4).map(c => [c.path, c.body]), calls.slice(0, 4).map(c => [c.path, c.body]));
});

test('Wave 4 interrupted moves recover once and an active drain protects the 64 MiB boundary', native, async t => {
  const { root, put } = fixture(t);
  const { url, calls } = await mock(t, () => [200, {}]);
  const name = 'seg-' + at + '-2.jsonl';
  const hold = { quarantinedAt: at };
  const move = { folder: 'quarantine', name, index: 0, hold };
  const held = JSON.stringify({ _spoolHold: hold }) + '\n' + row + '\n';
  const pending = JSON.stringify({ _spoolHold: null, move }) + '\n' + row + '\n' + row.replace(raw, '{"next":true}') + '\n';
  const inputPath = put('input.jsonl', row);
  for (const mode of modes) {
    process.env.SYNK_CORTEX_NATIVE = mode;
    for (const published of [false, true]) {
      const folder = mode + Number(published);
      const dir = path.join(root, folder);
      put(folder + '/seg-' + at + '-1.jsonl', pending);
      if (published) put(folder + '/quarantine/' + name, held);
      const summary = await send(dir, url, mode);
      assert.equal(summary.ok, true);
      assert.equal(summary.sent, 1);
      assert.deepEqual(names(dir), []);
      assert.deepEqual(names(path.join(dir, 'quarantine')), [name]);
      assert.equal(fs.readFileSync(path.join(dir, 'quarantine', name), 'utf8'), held);
      assert.equal((await send(dir, url, mode)).sent, 0);
    }
    const spoolDir = path.join(root, mode);
    const line = JSON.stringify({ nonCritical: true, data: '' });
    const segment = line.replace('""', '"' + 'x'.repeat(65535 - line.length) + '"') + '\n';
    const full = put(mode + '/seg-' + at + '-3.jsonl', segment.repeat(1024));
    assert.equal(fs.statSync(full).size, 64 << 20);
    put(mode + '/.drain.lock', String(process.pid));
    const r = await spool.appendSpoolFile(inputPath, { spoolDir, nowMs: at });
    assert.deepEqual(r, { ok: false, reason: 'SPOOL_CAPACITY_EXCEEDED' });
    assert.equal(names(spoolDir).length, 1);
    assert.equal(fs.statSync(full).size, 64 << 20);
    fs.unlinkSync(path.join(spoolDir, '.drain.lock'));
    assert.equal((await spool.appendSpoolFile(inputPath, { spoolDir, nowMs: at })).ok, true);
    assert.equal(fs.existsSync(full), false);
  }
  assert.deepEqual(calls.map(c => c.body.toString()), Array(4).fill('{"next":true}'));
});

test('Wave 4 all dispositions, non-RPC rejection, TTL, redirect and shared deadline', native, async t => {
  const { root, put } = fixture(t);
  const error = message => [400, { code: 'P0001', message }];
  const cases = [
    [[200, {}], 'sent'], [[204, {}], 'sent'],
    ...['ACCOUNT_DELETED_WRITE_BLOCKED', 'UNDER_14_UNCONSENTED_BLOCKED', 'SELF_CERTIFYING_SESSION_ID_MISMATCH',
      'ANON_SESSION_SECRET_MISMATCH', 'ANON_SIGNAL_OWNER_MISMATCH', 'ANON_DIFF_OWNER_MISMATCH'].map(c => [error(c + ': denied'), 'dropped']),
    [error('AGE_CONSENT_UNVERIFIED_DEFERRED'), 'deferred'],
    [error('IDEMPOTENCY_PAYLOAD_MISMATCH'), 'quarantined'],
    ...['INVALID_INTERNAL_TRACE_ARGS', 'INTERNAL_TRACE_SOURCE_FORBIDDEN', 'INVALID_INTERNAL_DIFF_ARGS',
      'INTERNAL_DIFF_REQUIRES_SYSTEM_TRACE'].map(code => [error(code), 'quarantined']),
    [error('ACCOUNT_DELETED_WRITE_BLOCKED=false'), 'retained'],
    [[400, { code: '23503' }], 'retained'], [[400, { code: '22001' }], 'quarantined'],
    [[400, { code: '23505' }], 'quarantined'], [[406, { code: 'other' }], 'retained'],
    [[429, error('ACCOUNT_DELETED_WRITE_BLOCKED')[1]], 'retained'], [[503, { code: '22001' }], 'retained'],
    [[307, {}, 0, { location: '/must-not-follow' }], 'retained'],
  ];
  let reply;
  const { url, calls } = await mock(t, c => reply(c));
  for (const [i, [response, outcome]] of cases.entries()) {
    reply = () => response;
    const start = calls.length;
    const summaries = [];
    for (const mode of modes) {
      const dir = path.join(root, mode + i);
      put(mode + i + '/seg-' + at + '-1.jsonl', row + '\n');
      const r = await send(dir, url, mode);
      assert.equal(r.engine, engine(mode));
      assert.equal(r[outcome], 1, JSON.stringify({ response, r }));
      summaries.push(r);
      for (const [folder, status] of [['', 'retained'], ['quarantine', 'quarantined'], ['deferred', 'deferred']]) {
        const bucket = path.join(dir, folder);
        assert.equal(names(bucket).length, Number(status === outcome));
        if (status === outcome) assert.ok(fs.readFileSync(path.join(bucket, names(bucket)[0]), 'utf8').includes(raw));
      }
      if (outcome === 'deferred' || outcome === 'quarantined') {
        const expired = await send(dir, url, mode, { nowMs: at + 14 * 86400000 + 1 });
        assert.equal(expired.expired, 1);
      }
    }
    assert.deepEqual(summaries[0], summaries[1]);
    assert.equal(calls.length, start + 2);
  }
  reply = c => c.path.startsWith('/rest/') ? [406, { code: 'PGRST106' }, 150] : [200, {}, 170];
  for (const mode of modes) {
    const dir = path.join(root, mode);
    put(mode + '/seg-' + at + '-9.jsonl', row + '\n');
    const count = calls.length;
    const r = await send(dir, url, mode, { timeoutMs: 250 });
    assert.equal(r.retained, 1);
    assert.equal(calls.length, count + 2);
    assert.equal(names(dir).length, 1);
    await assert.rejects(send(dir, 'https://foreign.supabase.co', mode), /SUPABASE_URL_REJECTED/);
    await assert.rejects(send(dir, 'https://foreign.supabase.co', mode, { allowedRefs: null }), /SUPABASE_URL_REJECTED/);
    await assert.rejects(send(dir, url, mode, { allowedRefs: ['*'] }), /SUPABASE_URL_REJECTED/);
    const blocked = await send(dir, url, mode, { allowLocalhost: false }).catch(e => e.message);
    assert.match(blocked, /SUPABASE_URL_REJECTED/);
  }
});

test('Wave 4 Rust enforces refs, RPC whitelist, internal trace and no replay after spawn', native, async t => {
  const { root, put } = fixture(t);
  const { url, calls } = await mock(t, () => [200, {}]);
  const payload = { nowMs: at, salt, key: 'mock-key', url };
  for (const patch of [{}, { url: 'https://unknown.supabase.co' }, { allowLocalhost: true, allowedRefs: ['*'] }]) {
    const r = await bridge.runNativeCommand({ cmd: 'ledger-drain', env: env('require'), workspaceRoot: root, payload: { ...payload, ...patch } });
    assert.equal(r.error, 'SUPABASE_URL_REJECTED');
  }
  const local = await bridge.runNativeCommand({ cmd: 'ledger-drain', env: env('require'), workspaceRoot: root,
    payload: { ...payload, allowLocalhost: true, allowedRefs: ['valid-ref'] } });
  assert.equal(local.ok, true);
  const trace = { recordKind: 'decision_trace', seed: 'example', trace_id: '62a56b55-4da2-4b8f-a405-b35dcc1b2b15',
    taskSignature: 'taste.pairwise.vote', executionLayer: 'L2_LLM', businessUnit: 'ARTIST', provider: 'test', chosenAction: { id: 4 } };
  // Direct Edge verdicts must never be accepted from the spool, even though
  // they belong to the general RPC list. Check both the wire and the held bytes.
  const verdict = 'system_apply_scrub_verdict';
  assert.ok(ALLOWED_RPCS.has(verdict));
  const spool = [...ALLOWED_RPCS].filter(name => name !== verdict);
  const lines = spool.map(rpcName => JSON.stringify({ rpcName, rpcArgs: {} }));
  const held = [JSON.stringify({ rpcName: verdict, rpcArgs: {} }), row.replace(rpc, 'another_rpc')];
  for (const line of held) assert.throws(() => recordToRpcCalls(JSON.parse(line)), /RPC_NOT_ALLOWED/);
  put('seg-' + at + '-1.jsonl', [...lines, ...held, JSON.stringify(trace)].join('\n') + '\n');
  const r = await send(root, url, 'require');
  assert.equal(r.sent, 10);
  assert.equal(r.quarantined, 2);
  assert.equal(calls.length, 10);
  assert.deepEqual(calls.slice(0, -1).map(call => call.path), spool.map(name => '/rest/v1/rpc/' + name));
  const bucket = path.join(root, 'quarantine');
  const files = names(bucket);
  const saved = files.map(file => fs.readFileSync(path.join(bucket, file), 'utf8'));
  const header = JSON.stringify({ _spoolHold: { quarantinedAt: at } });
  assert.deepEqual(saved.sort(), held.map(line => header + '\n' + line + '\n').sort());
  assert.equal(calls.at(-1).path, '/rest/v1/rpc/system_ingest_internal_trace');
  const body = JSON.parse(calls.at(-1).body);
  assert.deepEqual(body, recordToRpcCalls(trace)[0].args);
  assert.ok(!Object.hasOwn(body, 'p_claim_secret') && !Object.hasOwn(body, 'p_anonymous_session_id'));
  assert.equal(body.p_execution_layer, 'L2_SYSTEM2_LLM');
  for (const cmd of ['spool-append', 'ledger-append', 'ledger-drain', 'distill-pack']) {
    let replay = false;
    assert.throws(() => bridge.runNativeCommandSync({ cmd, env: env('auto'),
      spawnImpl: () => ({ pid: 1, signal: 'SIGKILL' }), jsFallback: () => { replay = true; } }),
    { code: 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED' });
    assert.equal(replay, false);
  }
});

test('Wave 4 streaming weekly scan and distill projection keep raw IDs and reject private text', native, async t => {
  const { root, put } = fixture(t);
  put('seg-' + at + '-4.jsonl', row + '\n{bad}\n');
  put('deferred/seg-' + at + '-4.jsonl', '{"_spoolHold":{"deferredAt":1}}\n' + row);
  const parent = { scope: 'SYSTEM_INTERNAL', source: 'internal_rule', privacyScrubStatus: 'SCRUBBED_VERIFIED' };
  const sample = JSON.stringify({ parent, child: parent }).replace('{"parent"', '{"id":9007199254740993,"parent"');
  const input = put('rows.jsonl', sample + '\n{"parent":{"memo":"sensitive"}}\n');
  const scans = [];
  for (const mode of modes) {
    process.env.SYNK_CORTEX_NATIVE = mode;
    const scan = scanSpool(root);
    assert.equal(scan.engine, engine(mode));
    assert.equal(scan.unreadableLines, 1);
    scans.push(scan);
    const batch = await stageExtractionFile({ engine: 'SYNK-Taste-1', input, dir: path.join(root, mode), nowMs: at });
    assert.equal(batch.engine, engine(mode));
    assert.deepEqual(batch.stats, { total: 2, included: 1, excluded: 1 });
    const text = fs.readFileSync(batch.file, 'utf8');
    assert.ok(text.includes('"id":9007199254740993'));
    assert.ok(!text.includes('sensitive'));
  }
  assert.deepEqual(scans[0], scans[1]);
});
