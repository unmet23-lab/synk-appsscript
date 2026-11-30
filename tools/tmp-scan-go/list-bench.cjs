'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { isDeepStrictEqual: equal, parseArgs } = require('node:util');
const daily = require('../tmp자동정리.js');

const usage = 'node tools/tmp-scan-go/list-bench.cjs (--live | --tmp <folder>) [--baseline <old tmp자동정리.js>] [--repo <folder>] [--waiting <folder>] [--at <ISO time>] [--rounds <pairs>]';
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = value => sha(JSON.stringify(value));

function settings() {
  const { values } = parseArgs({ options: {
    live: { type: 'boolean' }, tmp: { type: 'string' }, repo: { type: 'string' },
    waiting: { type: 'string' }, at: { type: 'string' }, rounds: { type: 'string', default: '2' },
    baseline: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) { console.log(usage); return null; }
  const rounds = Number(values.rounds);
  const at = values.at ? Date.parse(values.at) : Date.now();
  if (Boolean(values.live) === Boolean(values.tmp) || !Number.isSafeInteger(rounds) || rounds < 1 ||
      !Number.isFinite(at) || at === 0) throw new Error(usage);
  const liveRepo = path.dirname(daily.기본.임시);
  const repo = path.resolve(values.repo ?? liveRepo);
  const documents = daily.기본.문서들.map(file => path.join(repo, path.relative(liveRepo, file)));
  const tmp = path.resolve(values.tmp ?? daily.기본.임시);
  const waiting = path.resolve(values.waiting ?? daily.기본.대기);
  if (!fs.statSync(tmp).isDirectory() || !fs.statSync(repo).isDirectory()) throw new Error('입력 폴더를 확인하세요.');
  const baseline = values.baseline ? require(path.resolve(values.baseline)) : daily;
  if (typeof baseline.고르기 !== 'function') throw new Error('기준 판에 고르기 함수가 없습니다.');
  return { rounds, at, tmp, repo, waiting, documents, baseline };
}

function guardHash(documents) {
  // A supplied document list would normally allow absent files in tests. Require all production guards.
  return digest(documents.map(file => sha(fs.readFileSync(file))));
}

function decisions(result) {
  const list = result.목록;
  const sizes = new Map((list.잰폴더 ?? []).map(row => [row.이름, row.바이트]));
  function withBytes(rows) {
    return rows.map(row => {
      if (!sizes.has(row.이름)) throw new Error('잰폴더에 없는 후보: ' + row.이름);
      return { ...row, 바이트: sizes.get(row.이름) };
    });
  }
  return {
    candidates: withBytes(list.후보 ?? []), moves: withBytes(result.옮길),
    guards: {
      kept: result.남김, documents: result.지킨, references: list.참조로남김, bundles: list.모음남길,
      wholeBundles: list.통째모음, releases: list.남긴판, truncated: list.참조잘림, stop: result.멈춤,
    },
  };
}

function diffRows(left, right) {
  const index = rows => new Map(rows.map(row => [row.이름, row]));
  const node = index(left), auto = index(right);
  const added = [...auto.keys()].filter(k => !node.has(k));
  const missing = [...node.keys()].filter(k => !auto.has(k));
  const changed = [...node.keys()].filter(k => auto.has(k) && !equal(node.get(k), auto.get(k)));
  return {
    added: added.length, missing: missing.length, changed: changed.length,
    orderEqual: equal([...node.keys()], [...auto.keys()]),
    examples: [...added, ...missing, ...changed].slice(0, 8),
  };
}

function oneRun(mode, config, processes) {
  const batches = [];
  const confirmedGoPaths = [];
  const docsBefore = guardHash(config.documents);
  let processReadOK = false;
  const start = performance.now();
  const selector = mode === 'node' ? config.baseline : daily;
  const result = selector.고르기({
    임시: config.tmp, 저장소: config.repo, 대기: config.waiting, 문서들: config.documents, 지금: config.at,
    집계: mode, 집계기록: event => batches.push(event), 집계경로기록: file => confirmedGoPaths.push(file),
    명령줄들() {
      // Charge each pass for the real process query, then replay the first snapshot for identical decisions.
      const observed = daily.명령줄들();
      processReadOK = observed !== null;
      if (!Object.hasOwn(processes, 'first')) processes.first = observed;
      return processes.first;
    },
  });
  const elapsedMs = performance.now() - start;
  const docsAfter = guardHash(config.documents);
  const plan = decisions(result);
  const scans = result.목록.잰폴더 ?? [];
  const goNames = new Set(confirmedGoPaths.map(file => path.relative(config.tmp, file).split(path.sep).join('/')));
  const summary = {
    elapsedMs, stopped: result.멈춤, processReadOK, docsBefore, docsAfter, batches, oldModule: selector !== daily,
    scanned: scans.length, scannedBytes: scans.reduce((sum, r) => sum + r.바이트, 0),
    candidates: plan.candidates.length, moves: plan.moves.length,
    moveBytes: plan.moves.reduce((sum, r) => sum + r.바이트, 0),
    held: plan.guards.kept.length, protectedByDocs: plan.guards.documents.length,
    repoFilesRead: result.목록.저장소코드, allSha256: digest(result), decisionsSha256: digest(plan),
  };
  return { result, plan, scans, goNames, summary };
}

function compare(node, auto) {
  const a = node.summary, b = auto.summary;
  const docsStable = [a.docsBefore, a.docsAfter, b.docsBefore, b.docsAfter].every(v => v === a.docsBefore);
  const goBatches = b.batches.filter(e => e.방식 === 'go' && e.폴더수 > 0);
  const goSections = new Set(goBatches.map(event => event.구간));
  const names = new Set([...auto.plan.candidates, ...auto.plan.moves, ...auto.plan.guards.kept].map(row => row.이름));
  const expectedGoNames = [...names].filter(name => {
    const section = name.includes('/') ? '모음/' + name.split('/')[0] : '임시';
    return goSections.has(section);
  });
  const confirmedCandidates = expectedGoNames.filter(name => auto.goNames.has(name));
  const goCandidateCount = confirmedCandidates.length;
  const goUsedForCandidates = goCandidateCount > 0 && goCandidateCount === expectedGoNames.length;
  const fallback = b.batches.some(e => e.방식 === 'node-fallback');
  const nodeOnly = (a.oldModule || a.batches.length > 0) && a.batches.every(e => e.방식 === 'node');
  const completed = a.stopped === null && b.stopped === null && a.processReadOK && b.processReadOK;
  const allEqual = equal(node.result, auto.result);
  return {
    completed, docsStable, goUsed: goBatches.length > 0, goUsedForCandidates, goCandidateCount, fallback, nodeOnly, allEqual,
    goCandidateNamesSha256: digest(confirmedCandidates.toSorted()), unconfirmedGoCandidates: expectedGoNames.length - goCandidateCount,
    decisionsEqual: equal(node.plan, auto.plan), candidatesEqual: equal(node.plan.candidates, auto.plan.candidates),
    movesEqual: equal(node.plan.moves, auto.plan.moves), guardsEqual: equal(node.plan.guards, auto.plan.guards),
    scanDifferences: diffRows(node.scans, auto.scans),
    waiting: { node: [node.result.목록.대기폴더, node.result.목록.대기MB], auto: [auto.result.목록.대기폴더, auto.result.목록.대기MB] },
    candidateDifferences: diffRows(node.plan.candidates, auto.plan.candidates),
    moveDifferences: diffRows(node.plan.moves, auto.plan.moves),
    accepted: completed && docsStable && goUsedForCandidates && !fallback && nodeOnly && allEqual,
  };
}

function median(values) {
  const ns = values.toSorted((a, b) => a - b);
  return (ns[Math.floor((ns.length - 1) / 2)] + ns[Math.floor(ns.length / 2)]) / 2;
}

function main() {
  const config = settings();
  if (!config) return;
  const processes = {}, pairs = [];
  for (let i = 0; i < config.rounds; i++) {
    const order = i % 2 === 0 ? ['node', 'auto'] : ['auto', 'node'];
    const passes = {};
    for (const mode of order) {
      console.error('Pair %d/%d %s ...', i + 1, config.rounds, mode);
      passes[mode] = oneRun(mode, config, processes);
      console.error('%s %d ms', mode, Math.round(passes[mode].summary.elapsedMs));
    }
    pairs.push({ order, node: passes.node.summary, auto: passes.auto.summary, comparison: compare(passes.node, passes.auto) });
  }
  const accepted = pairs.every(p => p.comparison.accepted);
  const nodeMs = median(pairs.map(p => p.node.elapsedMs));
  const autoMs = median(pairs.map(p => p.auto.elapsedMs));
  console.log(JSON.stringify({
    node: process.version, platform: process.platform, arch: process.arch,
    at: new Date(config.at).toISOString(), tmp: config.tmp, repo: config.repo, waiting: config.waiting,
    processSnapshotSha256: typeof processes.first === 'string' ? sha(processes.first) : null,
    pairs, medianMs: { node: nodeMs, auto: autoMs }, nodeOverAuto: nodeMs / autoMs, accepted,
    balancedTimingVerified: accepted && pairs.length % 2 === 0,
  }, null, 2));
  if (!accepted) process.exitCode = 1;
}

main();
