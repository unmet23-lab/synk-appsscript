// 대형 트리에서는 파일 읽기, AST 추출 및 실제 경로 확인을 분산한다. 위반과 그래프는 원래 순서로 한곳에서 판정한다.
import fs from 'node:fs';
import path from 'node:path';
import { availableParallelism } from 'node:os';
import { MessageChannel, receiveMessageOnPort, Worker, workerData } from 'node:worker_threads';
import { createModuleRefExtractor, JS_EXT, moduleCandidates } from './module-refs.mjs';

export function ioViolation(where, err, extra = {}) {
  return { rule: 'io_read_error', path: where, code: err && err.code, error: String((err && err.message) || err), ...extra };
}

export function probeLocal(repoRoot, realRoot, rel, violations) {
  let hit = null;
  let missing = false;
  for (const c of moduleCandidates(rel)) {
    // 없는 경로의 하위 index 파일은 존재할 수 없다. 확장자 대체 후보는 계속 확인한다.
    if (missing && c.startsWith(rel + '/index')) continue;
    const abs = path.join(repoRoot, c);
    try {
      const st = fs.statSync(abs, { throwIfNoEntry: false });
      if (c === rel && !st) missing = true;
      if (!st?.isFile()) continue;
    }
    catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') violations.push(ioViolation(c, e)); continue; }
    let real;
    try { real = fs.realpathSync.native(abs); } catch (e) { violations.push(ioViolation(c, e)); break; }
    const rr = realRoot ? path.relative(realRoot, real) : '..';
    if (!rr || rr === '..' || rr.startsWith(`..${path.sep}`) || path.isAbsolute(rr)) {
      if (c.split('/').includes('node_modules')) { hit = c.normalize('NFC'); break; }
      violations.push({ rule: 'symlink_escape', path: c, real });
      break;
    }
    hit = rr.split(path.sep).join('/').normalize('NFC');
    break;
  }
  return hit;
}

if (workerData?.task === 'solio-source-batch') {
  const { port, done, root, realRoot, files } = workerData;
  const extract = createModuleRefExtractor({ includeUsage: false });
  const rows = [], sources = new Map(), resolved = new Map();
  const probe = (rel) => {
    if (!rel || resolved.has(rel)) return;
    const errors = [];
    const hit = probeLocal(root, realRoot, rel, errors);
    // 판정 순서와 오류 위치를 유지하도록 오류 난 경로는 본 검사기가 직접 확인한다.
    if (!errors.length) resolved.set(rel, hit);
  };
  try {
    for (const rel of files) {
      try {
        const text = fs.readFileSync(path.join(root, rel), 'utf8');
        const list = extract(text, rel);
        // 경로별 분석 결과는 각각 보내고 동일한 본문은 한 번만 복제한다.
        if (!sources.has(text)) sources.set(text, sources.size);
        rows.push([rel, sources.get(text), list]);
        probe(rel);
        for (const ref of list) {
          probe(ref.static);
          ref.tails?.forEach(probe);
        }
      } catch { /* 읽기와 파싱에 실패한 파일도 본 검사기가 다시 검사한다. */ }
    }
    port.postMessage({ rows, resolved, sources: [...sources.keys()] });
  } finally {
    port.close();
    Atomics.store(done, 0, 1);
    Atomics.notify(done, 0);
  }
}

export function preloadSources({ root, realRoot, files, sizes, texts, refs, existsCache, prepareHtml }) {
  const workers = Math.min(14, availableParallelism() - 1);
  if (files.length < 256 || workers < 2) return;
  const groups = new Map();
  for (const rel of files) {
    if (!JS_EXT.test(rel) || rel.includes('/node_modules/')) continue;
    let size = sizes.get(rel);
    try { size ??= fs.statSync(path.join(root, rel)).size; } catch { continue; }
    // 바이트 수는 분배에만 쓴다. 같은 크기는 같은 워커가 읽고, 내용 해시로만 캐시를 고른다.
    if (!groups.has(size)) groups.set(size, []);
    groups.get(size).push(rel);
  }
  const batches = Array.from({ length: workers }, () => ({ files: [], load: 0 }));
  for (const [size, names] of [...groups].sort(([a], [b]) => b - a)) {
    const batch = batches.reduce((x, y) => x.load <= y.load ? x : y);
    batch.files.push(...names);
    batch.load += size + 1024;
  }

  const pending = [];
  try {
    for (const batch of batches) {
      if (!batch.files.length) continue;
      const { port1, port2 } = new MessageChannel();
      const done = new Int32Array(new SharedArrayBuffer(4));
      let worker;
      try {
        worker = new Worker(new URL(import.meta.url), {
          workerData: { task: 'solio-source-batch', root, realRoot, files: batch.files, port: port2, done },
          transferList: [port2], execArgv: [],
        });
      } catch {
        port1.close();
        port2.close();
        break; // 스레드를 더 만들 수 없으면 남은 파일은 호출 스레드에서 검사한다.
      }
      worker.on('error', () => {}); // 시작 실패 및 시간 초과에도 캐시에 없는 파일은 본 검사기가 읽는다.
      pending.push({ worker, port: port1, done });
    }
    prepareHtml();
    // 공개 검사 함수의 동기 계약을 유지한다. 대기 상한은 파일 검사 자체에는 적용하지 않는다.
    const deadline = Date.now() + 15_000;
    for (const { port, done } of pending) {
      Atomics.wait(done, 0, 0, Math.max(0, deadline - Date.now()));
      const result = receiveMessageOnPort(port)?.message;
      if (!result) continue;
      for (const [rel, hit] of result.resolved) existsCache.set(rel, hit);
      for (const [rel, index, list] of result.rows) {
        texts.set(rel, result.sources[index]);
        refs.set(rel, list);
      }
    }
  } finally {
    for (const { worker, port } of pending) { port.close(); worker.terminate(); }
  }
}
