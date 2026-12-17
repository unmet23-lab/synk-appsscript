'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assertNoSymlinkChain, sha256Hex, writeJsonAtomicSync } = require('./cortex-common.cjs');

const tasks = ['guard.review.p1_resolved', 'guard.review.p0_resolved'];
const choices = Object.freeze(['resolved', 'unresolved']);
const schema = 'synk-guard-advisory/v1';
const validConfidence = c => Number.isFinite(c) && c > 0 && c <= 1;
const fallback = (reason = 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK') => ({ ok: false, fallback: true, reason });

async function 검수고유예측(options = {}) {
  try {
    const { task = tasks[0], category, enforce, truncated, passed, findingCount, env = process.env,
      연결 = require('./판단모델연결.js'), sovereignManifest, sovereignPack } = options;
    if (!tasks.includes(task)) return fallback('INVALID_TASK');
    // 고리 이름, 원문, 지적표 등은 주입된 판단기에도 넘기지 않는다.
    const full = Object.fromEntries(Object.entries({ category, enforce, truncated, passed, findingCount })
      .filter(([, value]) => value !== undefined));
    if (!require('./판단모델연결.js').sovereignInput(task, full, 'choice', choices)) return fallback('INVALID_FEATURES');
    const variants = [['full', full]];
    if (enforce !== undefined || passed !== undefined) {
      const { enforce: _enforce, passed: _passed, ...base } = full;
      if (Object.keys(base).length) variants.push(['base', base]);
    }
    for (const [matchedVariant, features] of variants) {
      const answer = await 연결.tryDecideChoice({
        provider: 'synk-sovereign', dataClass: 'public_non_pii', allowPaid: false, env, choices,
        instructions: '검수 P0·P1 해결 구조 특징에 일치하는 Guard 규칙을 대조한다.',
        sovereignState: { task, ...features },
        ...(sovereignManifest ? { sovereignManifest } : {}), ...(sovereignPack ? { sovereignPack } : {}),
      });
      const { choice, confidence } = answer?.answers?.decision ?? answer ?? {};
      if (answer?.ok === true && answer.provider === 'synk-sovereign' && choices.includes(choice) && validConfidence(confidence)) {
        return { ok: true, provider: answer.provider, task, verdict: choice, confidence, matchedVariant, features };
      }
    }
    return fallback();
  } catch { return fallback(); }
}

function 통계경로(statsFile, env) {
  if (statsFile || env.SYNK_GUARD_ADVISORY_STATS) return path.resolve(statsFile || env.SYNK_GUARD_ADVISORY_STATS);
  const base = process.platform === 'win32'
    ? path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SYNK')
    : path.join(env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'synk');
  return path.join(base, 'cortex-native', 'telemetry', 'guard-advisory.json');
}

function 검수이름(name) {
  return typeof name === 'string' && /^[가-힣a-zA-Z0-9][가-힣a-zA-Z0-9_.-]{0,99}$/.test(name) &&
    !require('./판단모델.js').containsSensitiveOrPii(name) ? name : null;
}

const validCounts = x => x && [x.total, x.hits, x.misses].every(n => Number.isSafeInteger(n) && n >= 0)
  && x.total === x.hits + x.misses;
const counts = ({ total = 0, hits = 0, misses = 0 } = {}) => ({ total, hits, misses });
const maxRecordedKeys = 128;
const maxStatsBytes = 16384;
const validKey = key => typeof key === 'string' && /^[0-9a-f]{16,64}$/.test(key);

function 통계읽기(file) {
  assertNoSymlinkChain(path.parse(file).root, file);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > maxStatsBytes) throw Error('INVALID_STATS');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  let data;
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.size > maxStatsBytes || opened.ino !== stat.ino || opened.dev !== stat.dev) throw Error('INVALID_STATS');
    data = JSON.parse(fs.readFileSync(fd, 'utf8'));
  } finally { fs.closeSync(fd); }
  if (data?.schema !== schema || !validCounts(data) || typeof data.updatedAt !== 'string' || !Number.isFinite(Date.parse(data.updatedAt)) ||
      !data.byTask || typeof data.byTask !== 'object' || Array.isArray(data.byTask)) throw Error('INVALID_STATS');
  const { recordedKeys = [] } = data;
  if (!Array.isArray(recordedKeys) || recordedKeys.length > maxRecordedKeys ||
      !recordedKeys.every(validKey) || new Set(recordedKeys).size !== recordedKeys.length) throw Error('INVALID_STATS');
  const byTask = {};
  for (const [task, row] of Object.entries(data.byTask)) {
    if (!tasks.includes(task) || !validCounts(row)) throw Error('INVALID_STATS');
    byTask[task] = counts(row);
  }
  if (['hits', 'misses'].some(k => Object.values(byTask).reduce((n, row) => n + row[k], 0) !== data[k])) throw Error('INVALID_STATS');
  const stats = { schema, updatedAt: data.updatedAt, ...counts(data), byTask, lastReviewName: 검수이름(data.lastReviewName) };
  return { stats, recordedKeys };
}

function 읽기검수자문통계({ statsFile, env = process.env } = {}) {
  try { return 통계읽기(통계경로(statsFile, env))?.stats ?? null; } catch { return null; }
}

function 기록검수자문적중({ task, predicted, actual, confidence, reviewName, dedupeKey, statsFile, env = process.env } = {}) {
  if (dedupeKey != null && !validKey(dedupeKey)) return { recorded: false };
  if ((process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT) && !statsFile) return { recorded: false, skipped: true };
  if (!tasks.includes(task) || !choices.includes(predicted) || !choices.includes(actual) || !validConfidence(confidence)) {
    return { recorded: false };
  }
  try {
    const file = 통계경로(statsFile, env), rootDir = path.parse(file).root;
    assertNoSymlinkChain(rootDir, file);
    assertNoSymlinkChain(rootDir, file + '.lock.sqlite');
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    // 원자 교체만으로는 동시 검수 두 건이 같은 누계를 읽고 한 건을 잃을 수 있다.
    const lock = require('./OS잠금.js').OS잠금(file + '.lock.sqlite', { 기다림ms: 100 });
    if (lock.busy) return { recorded: false, skipped: true };
    try {
      const { stats: data, recordedKeys } = 통계읽기(file) ?? {
        stats: { schema, ...counts(), byTask: {} }, recordedKeys: [],
      };
      if (dedupeKey != null) {
        if (recordedKeys.includes(dedupeKey)) return { recorded: false, duplicate: true };
        recordedKeys.push(dedupeKey);
        if (recordedKeys.length > maxRecordedKeys) recordedKeys.shift();
      }
      if (data.total === Number.MAX_SAFE_INTEGER) return { recorded: false };
      const row = data.byTask[task] ??= counts();
      const key = predicted === actual ? 'hits' : 'misses';
      for (const item of [data, row]) { item.total++; item[key]++; }
      data.updatedAt = new Date().toISOString();
      data.lastReviewName = 검수이름(reviewName);
      writeJsonAtomicSync(file, { ...data, recordedKeys }, { rootDir });
      return { recorded: true };
    } finally { lock.풀기(); }
  } catch { return { recorded: false }; }
}

// 이미 확정한 사슬만 읽고 반환용 사본에 자문을 붙인다. 통과 여부와 증명은 다시 계산하지 않는다.
async function 통과패치자문(결과, { 고리들, env = process.env, 연결, sovereignManifest, sovereignPack } = {}) {
  try {
    if (결과?.통과 !== true) return 결과;
    const { 통과패치포집거리 } = await import('../검수묶음.mjs');
    const 거리 = 통과패치포집거리(결과, 고리들 ?? 결과.증명?.사슬);
    if (!거리) return 결과;
    const answer = await 검수고유예측({ task: 거리.taskSignature, ...거리.stateSnapshot,
      env, 연결, sovereignManifest, sovereignPack });
    if (!answer.ok) return 결과;
    const { task, verdict, confidence, matchedVariant } = answer;
    const dedupeKey = sha256Hex(`${task}|${거리.seed}`).slice(0, 24);
    const 고유진단 = { engine: 'SYNK-Guard-1', task, verdict, confidence, matchedActual: verdict === 'resolved', matchedVariant };
    기록검수자문적중({ task, predicted: verdict, actual: 'resolved', confidence, dedupeKey,
      reviewName: 거리.chosenAction.끝고리, statsFile: env.SYNK_GUARD_ADVISORY_STATS, env });
    return { ...결과, 고유진단 };
  } catch { return 결과; }
}

function 검수자문보고줄({ 고유진단 } = {}) {
  if (!고유진단) return '';
  const { verdict, confidence, matchedActual } = 고유진단;
  return `- SYNK-Guard-1 자문: ${verdict} (신뢰도 ${Math.round(confidence * 100)}%, 실제 결과와 ${matchedActual ? '일치' : '불일치'})`;
}

module.exports = { 검수고유예측, 기록검수자문적중, 읽기검수자문통계, 통과패치자문, 검수자문보고줄 };
