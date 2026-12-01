'use strict';

// In-memory instrumentation of the production selector. The checkout, CI workflow
// and the module on disk are never patched. An unfamiliar selector fails closed.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {spawnSync} = require('node:child_process');
const {performance} = require('node:perf_hooks');

function replaceOnce(source, needle, replacement) {
  const at = source.indexOf(needle);
  if (at < 0 || source.indexOf(needle, at + needle.length) >= 0) {
    throw new Error('selector changed at benchmark seam: ' + needle);
  }
  return source.slice(0, at) + replacement + source.slice(at + needle.length);
}

function readBatch(binary, root, paths, stats) {
  const names = [...paths];
  const start = performance.now();
  const child = spawnSync(binary, [], {cwd:root, input:JSON.stringify(names), maxBuffer:160 << 20, timeout:120000, windowsHide:true});
  stats.goCalls++;
  stats.requested += names.length;
  stats.goMs += performance.now() - start;
  const rows = new Map();
  if (child.error || child.status !== 0) {
    stats.failedBatches++;
    return rows;
  }
  const b = child.stdout;
  try {
    if (b.toString('ascii', 0, 4) !== 'SGB1' || b.readUInt32LE(4) !== names.length) throw Error('header');
    let at = 8;
    for (const name of names) {
      const len = b.readUInt32LE(at);
      at += 4;
      if (len === 0xffffffff) continue;
      if (len > 4 << 20 || at + 40 + len > b.length) throw Error('length');
      rows.set(name, {mtimeNs:b.readBigInt64LE(at), digest:b.toString('hex',at+8,at+40), bytes:b.subarray(at+40,at+40+len)});
      at += 40 + len;
    }
    if (at !== b.length) throw Error('trailing bytes');
  } catch {
    stats.failedBatches++;
    return new Map();
  }
  return rows;
}

function createBenchmarkSelector(selectorPath, {binary, cacheDir, frozen, previous = [], recordRoot}) {
  const stats = {goCalls:0,requested:0,goMs:0,used:0,hashes:0,ordinaryReads:0,nodeReads:0,failedBatches:0};
  const filename = path.resolve(selectorPath);
  const compiled = new Module(filename, module);
  compiled.filename = filename;
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  let activeBatch = new Map();
  const readPaths = new Set();
  const measuredFs = Object.create(fs);
  measuredFs.readFileSync = function (name, ...args) {
    stats.nodeReads++;
    const result = fs.readFileSync(name, ...args);
    if (recordRoot && typeof name === 'string' && (/\.[cm]?js$/i.test(name) || path.basename(name) === 'package.json')) {
      const rel = path.relative(recordRoot,name);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) readPaths.add(rel.split(path.sep).join('/'));
    }
    return result;
  };
  compiled.bench = {
    fs:measuredFs,
    batch(root, tests) {
      activeBatch = binary && frozen ? readBatch(binary, root, new Set([...tests,...previous]), stats) : new Map();
      return activeBatch;
    },
    get(root, rel, batch=activeBatch) {
      const row = batch.get(rel);
      if (row) {
        // This also detects ordinary edits during a run. Equal metadata cannot
        // certify a live checkout. Only a private fixed corpus may use this path.
        try {
          const st = fs.lstatSync(path.join(root, rel), {bigint:true});
          if (st.isFile() && st.mtimeNs === row.mtimeNs && st.size === BigInt(row.bytes.length)) {
            stats.used++;
            return {text:row.bytes.toString('utf8'), digest:row.digest};
          }
        } catch { /* use the same read and exception semantics as the selector */ }
      }
      stats.ordinaryReads++;
      return {text:measuredFs.readFileSync(path.join(root, rel), 'utf8')};
    },
    hash(digest) { if (digest) stats.hashes++; return digest; },
    cacheDir
  };
  let src = fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
  src = replaceOnce(src, "const fs = require('node:fs');", "const fs = module.bench.fs;");
  src = replaceOnce(src, 'function 구문캐시(root) {\n  const 자리 = 지도자리(root);',
                         'function 구문캐시(root) {\n  const 자리 = module.bench.cacheDir;');
  if (binary && frozen) {
    if (previous.length) src = replaceOnce(src,
      "const { main } = JSON.parse(fs.readFileSync(path.join(root, 설명), 'utf8'));",
      "const { main } = JSON.parse(module.bench.get(root, 설명).text);");
    src = replaceOnce(src, 'const 읽을파일 = new Set(시험들);',
      'const 읽을파일 = new Set(시험들);\n  const batch = 모듈.length ? module.bench.batch(root, 시험들) : new Map();');
    src = replaceOnce(src, "let 글;\n    try { 글 = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { continue; }\n    const 확정경로 = [];",
      "let row;\n    try { row = module.bench.get(root, rel, batch); } catch { continue; }\n    const 글 = row.text;\n    const 확정경로 = [];");
    src = replaceOnce(src, '글, 시험인가, { 파일들, 확정경로, 캐시 }) : null;',
      '글, 시험인가, { 파일들, 확정경로, 캐시, digest:row.digest }) : null;');
    src = replaceOnce(src, '글, 시험인가, { 파일들, 확정경로, 캐시 } = {}) {',
      '글, 시험인가, { 파일들, 확정경로, 캐시, digest } = {}) {');
    src = replaceOnce(src, 'const 참조들 = 캐시 ? 캐시.읽기(모드, 글) : 구문참조(모드, 글);',
      'const 참조들 = 캐시 ? 캐시.읽기(모드, 글, digest) : 구문참조(모드, 글);');
    src = replaceOnce(src, '읽기(모드, 글) {\n      const 키 = 모드 + 지문(글);\n      if (항목[키])',
      '읽기(모드, 글, digest) {\n      const 키 = 모드 + (module.bench.hash(digest) || 지문(글));\n      if (항목[키])');
  }
  compiled._compile(src, filename);
  return {select:compiled.exports.고르기, stats, readPaths};
}

module.exports = {createBenchmarkSelector, readBatch};

