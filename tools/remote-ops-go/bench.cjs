#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const 엔진 = require('../lib/원격고속엔진.cjs');
const 설치기 = require('./install.cjs');

const REPO = path.resolve(__dirname, '..', '..');

function collectRepoFiles(maxCount = 1500, maxFileBytes = 4 * 1024 * 1024) {
  const roots = ['tools', 'tests', 'docs', 'experiences', 'desktop'];
  const skipDirs = new Set(['.git', 'node_modules', '.tmp', 'dist', 'build', 'output']);
  const files = [];

  function walk(absDir, relPrefix) {
    if (files.length >= maxCount) return;
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (files.length >= maxCount) return;
      if (entry.isSymbolicLink()) continue;
      const abs = path.join(absDir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name)) continue;
        walk(abs, rel);
      } else if (entry.isFile()) {
        try {
          const st = fs.lstatSync(abs);
          if (st.isFile() && !st.isSymbolicLink() && st.size <= maxFileBytes) {
            files.push({ rel, abs, size: st.size });
          }
        } catch {
          // ignore transient files
        }
      }
    }
  }

  for (const r of roots) {
    const abs = path.join(REPO, r);
    if (fs.existsSync(abs)) walk(abs, r);
  }
  return files;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function hashNodeSync(files) {
  const out = new Map();
  let totalBytes = 0;
  for (const f of files) {
    const buf = fs.readFileSync(f.abs);
    const sum = crypto.createHash('sha256').update(buf).digest('hex');
    out.set(f.rel, sum);
    totalBytes += buf.length;
  }
  return { out, totalBytes };
}

async function hashNodeAsync(files, concurrency = 8) {
  const out = new Map();
  let totalBytes = 0;
  let idx = 0;
  async function worker() {
    while (idx < files.length) {
      const f = files[idx++];
      const buf = await fs.promises.readFile(f.abs);
      const sum = crypto.createHash('sha256').update(buf).digest('hex');
      out.set(f.rel, sum);
      totalBytes += buf.length;
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { out, totalBytes };
}

function makeTarHeader(nameBuf, size, typeFlag = '0', mode = 0o644) {
  const hdr = Buffer.alloc(512, 0);
  nameBuf.copy(hdr, 0, 0, Math.min(nameBuf.length, 100));
  hdr.write(mode.toString(8).padStart(7, '0') + '\0', 100, 8, 'ascii');
  hdr.write('0000000\0', 108, 8, 'ascii');
  hdr.write('0000000\0', 116, 8, 'ascii');
  hdr.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
  hdr.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 136, 12, 'ascii');
  hdr.fill(0x20, 148, 156);
  hdr.write(typeFlag, 156, 1, 'ascii');
  hdr.write('ustar\0', 257, 6, 'ascii');
  hdr.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += hdr[i];
  hdr.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return hdr;
}

function makePaxRecord(key, value) {
  const body = ` ${key}=${value}\n`;
  const bodyBytes = Buffer.byteLength(body, 'utf8');
  let len = bodyBytes + 1;
  while (Buffer.byteLength(`${len}${body}`, 'utf8') !== len) {
    len = Buffer.byteLength(`${len}${body}`, 'utf8');
  }
  return Buffer.from(`${len}${body}`, 'utf8');
}

function bundleNodeTar(root, relFiles, outTarGz, level = zlib.constants.Z_DEFAULT_COMPRESSION) {
  const entries = [];
  const chunks = [];
  let totalBytes = 0;
  for (const rel of relFiles) {
    const abs = path.join(root, ...rel.split('/'));
    const buf = fs.readFileSync(abs);
    const sum = crypto.createHash('sha256').update(buf).digest('hex');
    entries.push({ path: rel, size: buf.length, sha256: sum });
    totalBytes += buf.length;

    const nameBuf = Buffer.from(rel, 'utf8');
    if (nameBuf.length > 100 || /[^\x20-\x7e]/.test(rel)) {
      const pax = makePaxRecord('path', rel);
      chunks.push(makeTarHeader(Buffer.from('PaxHeader', 'ascii'), pax.length, 'x', 0o644));
      chunks.push(pax);
      const paxPad = (512 - (pax.length % 512)) % 512;
      if (paxPad) chunks.push(Buffer.alloc(paxPad, 0));
    }
    chunks.push(makeTarHeader(nameBuf, buf.length, '0', 0o644));
    chunks.push(buf);
    const pad = (512 - (buf.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad, 0));
  }
  chunks.push(Buffer.alloc(1024, 0));
  const gz = zlib.gzipSync(Buffer.concat(chunks), { level });
  const tmp = `${outTarGz}.tmp`;
  fs.writeFileSync(tmp, gz);
  fs.renameSync(tmp, outTarGz);
  const archiveSha256 = crypto.createHash('sha256').update(gz).digest('hex');
  return { entries, totalBytes, archiveBytes: gz.length, archiveSha256 };
}

async function main() {
  const rounds = 5;
  const allFiles = collectRepoFiles(1500);
  if (allFiles.length < 1000) {
    throw new Error(`Expected >= 1000 repo files, got ${allFiles.length}`);
  }
  const relAll = allFiles.map((f) => f.rel);

  // 1) batch-hash benchmark
  const ref = hashNodeSync(allFiles);
  const goWarm = 엔진.batchHash({ root: REPO, paths: relAll, workers: 8 });
  if (!goWarm || !goWarm.ok) throw new Error(`Go batchHash warmup failed: ${JSON.stringify(goWarm)}`);
  if (goWarm.files.length !== allFiles.length) throw new Error('batchHash count mismatch');
  for (const entry of goWarm.files) {
    if (ref.out.get(entry.path) !== entry.sha256) {
      throw new Error(`SHA-256 parity mismatch at ${entry.path}`);
    }
  }
  await hashNodeAsync(allFiles, 8);

  const nodeSyncTimes = [];
  const nodeAsyncTimes = [];
  const goE2eTimes = [];
  const goInternalTimes = [];

  for (let i = 0; i < rounds; i += 1) {
    let t0 = performance.now();
    hashNodeSync(allFiles);
    nodeSyncTimes.push(round2(performance.now() - t0));

    t0 = performance.now();
    await hashNodeAsync(allFiles, 8);
    nodeAsyncTimes.push(round2(performance.now() - t0));

    t0 = performance.now();
    const g = 엔진.batchHash({ root: REPO, paths: relAll, workers: 8 });
    goE2eTimes.push(round2(performance.now() - t0));
    goInternalTimes.push(g.elapsedMs);
  }

  // 2) sync-bundle benchmark (250 files)
  const bundleFiles = allFiles.slice(0, 250);
  const bundleRels = bundleFiles.map((f) => f.rel);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-remote-ops-bench-'));
  const nodeDefaultBundleTimes = [];
  const nodeFastBundleTimes = [];
  const goBundleE2eTimes = [];
  const goBundleInternalTimes = [];
  let nodeArchiveBytes = 0;
  let goArchiveBytes = 0;
  let bundleTotalBytes = 0;

  try {
    const nodeOut = path.join(tmpDir, 'node.tar.gz');
    const goOut = path.join(tmpDir, 'go.tar.gz');

    // Warmup + parity check
    const nr0 = bundleNodeTar(REPO, bundleRels, nodeOut, zlib.constants.Z_DEFAULT_COMPRESSION);
    bundleNodeTar(REPO, bundleRels, nodeOut, zlib.constants.Z_BEST_SPEED);
    const gr0 = 엔진.syncBundle({ root: REPO, files: bundleRels, outTarGz: goOut });
    if (!gr0 || !gr0.ok) throw new Error(`Go syncBundle warmup failed: ${JSON.stringify(gr0)}`);
    if (nr0.totalBytes !== gr0.totalBytes || nr0.entries.length !== gr0.entries.length) {
      throw new Error('syncBundle parity mismatch');
    }
    for (let i = 0; i < nr0.entries.length; i += 1) {
      if (nr0.entries[i].sha256 !== gr0.entries[i].sha256) {
        throw new Error(`syncBundle entry sha256 mismatch at ${nr0.entries[i].path}`);
      }
    }
    // Confirm gzip stream validity
    zlib.gunzipSync(fs.readFileSync(goOut));
    bundleTotalBytes = gr0.totalBytes;
    nodeArchiveBytes = nr0.archiveBytes;
    goArchiveBytes = gr0.archiveBytes;

    for (let i = 0; i < rounds; i += 1) {
      let t0 = performance.now();
      bundleNodeTar(REPO, bundleRels, nodeOut, zlib.constants.Z_DEFAULT_COMPRESSION);
      nodeDefaultBundleTimes.push(round2(performance.now() - t0));

      t0 = performance.now();
      bundleNodeTar(REPO, bundleRels, nodeOut, zlib.constants.Z_BEST_SPEED);
      nodeFastBundleTimes.push(round2(performance.now() - t0));

      t0 = performance.now();
      const gr = 엔진.syncBundle({ root: REPO, files: bundleRels, outTarGz: goOut });
      goBundleE2eTimes.push(round2(performance.now() - t0));
      goBundleInternalTimes.push(gr.elapsedMs);
    }

    // 3) Cross-build timings (warm Go cache, 3 rounds)
    const compiler = 설치기.findGo();
    const buildDir = path.join(tmpDir, 'build-src');
    fs.mkdirSync(buildDir, { recursive: true });
    for (const name of 설치기.sourceFiles()) {
      const src = fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
      fs.writeFileSync(path.join(buildDir, name), src);
    }
    const winBuildTimes = [];
    const linuxBuildTimes = [];
    let winInfo;
    let linuxInfo;
    for (let i = 0; i < 3; i += 1) {
      winInfo = 설치기.buildTarget({
        compiler, goos: 'windows', goarch: 'amd64',
        outFile: path.join(tmpDir, `win-${i}.exe`), workDir: buildDir,
      });
      winBuildTimes.push(winInfo.buildMs);
      linuxInfo = 설치기.buildTarget({
        compiler, goos: 'linux', goarch: 'amd64',
        outFile: path.join(tmpDir, `linux-${i}`), workDir: buildDir,
      });
      linuxBuildTimes.push(linuxInfo.buildMs);
    }

    const summary = {
      environment: {
        node: process.version,
        go: winInfo.goVersion,
        platform: `${process.platform}/${process.arch}`,
        cpus: os.cpus().length,
        rounds,
      },
      batchHash: {
        fileCount: allFiles.length,
        totalBytes: ref.totalBytes,
        parityVerified: true,
        nodeSyncMedianMs: round2(median(nodeSyncTimes)),
        nodeAsyncMedianMs: round2(median(nodeAsyncTimes)),
        goE2eMedianMs: round2(median(goE2eTimes)),
        goInternalMedianMs: round2(median(goInternalTimes)),
        speedupVsNodeSync: round2(median(nodeSyncTimes) / median(goE2eTimes)),
        speedupVsNodeAsync: round2(median(nodeAsyncTimes) / median(goE2eTimes)),
        raw: { nodeSyncTimes, nodeAsyncTimes, goE2eTimes, goInternalTimes },
      },
      syncBundle: {
        fileCount: bundleFiles.length,
        totalBytes: bundleTotalBytes,
        nodeArchiveBytes,
        goArchiveBytes,
        parityVerified: true,
        nodeDefaultGzipMedianMs: round2(median(nodeDefaultBundleTimes)),
        nodeFastGzipMedianMs: round2(median(nodeFastBundleTimes)),
        goE2eMedianMs: round2(median(goBundleE2eTimes)),
        goInternalMedianMs: round2(median(goBundleInternalTimes)),
        speedupVsNodeDefault: round2(median(nodeDefaultBundleTimes) / median(goBundleE2eTimes)),
        speedupVsNodeFast: round2(median(nodeFastBundleTimes) / median(goBundleE2eTimes)),
        raw: { nodeDefaultBundleTimes, nodeFastBundleTimes, goBundleE2eTimes, goBundleInternalTimes },
      },
      builds: {
        windowsAmd64: {
          bytes: winInfo.bytes,
          mib: round2(winInfo.bytes / (1024 * 1024)),
          sha256: winInfo.sha256,
          warmMedianMs: round2(median(winBuildTimes)),
          rawMs: winBuildTimes,
        },
        linuxAmd64: {
          bytes: linuxInfo.bytes,
          mib: round2(linuxInfo.bytes / (1024 * 1024)),
          sha256: linuxInfo.sha256,
          warmMedianMs: round2(median(linuxBuildTimes)),
          rawMs: linuxBuildTimes,
        },
      },
    };
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
