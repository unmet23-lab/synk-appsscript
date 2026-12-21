'use strict';

// 이미 정해진 판정과 로컬 규칙을 대조한다. 통계에는 판정별 건수와 중복 방지용 지문만 남긴다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assertNoSymlinkChain, resolveSovereignFile, sha256Hex, writeJsonAtomicSync } = require('./cortex-common.cjs');
const { 정규ISO } = require('./댓글고유진단.js');
const { OS잠금 } = require('./OS잠금.js');

const profiles = Object.freeze({
  finalCheck: Object.freeze({
    task: 'taste.final_check.verdict', choices: Object.freeze(['pass', 'minor_defect', 'needs_fix']),
    schema: 'synk-taste-final-check-advisory/v1', file: 'taste-final-check-advisory.json', envKey: 'SYNK_FINAL_CHECK_ADVISORY_STATS',
  }),
  testWeakening: Object.freeze({
    task: 'guard.test_weakening.verdict', choices: Object.freeze(['clean', 'weakened']),
    schema: 'synk-guard-weakening-advisory/v1', file: 'guard-test-weakening-advisory.json', envKey: 'SYNK_WEAKENING_ADVISORY_STATS',
  }),
});

const maxRecordedKeys = 256, maxStatsBytes = 32768;
const testing = env => Boolean(process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT);
const count = n => Number.isSafeInteger(n) && n >= 0;
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const topKeys = ['schema', 'updatedAt', 'total', 'hits', 'misses', 'agreed', 'disagreed', 'byVerdict', 'recordedKeys'];
const rowKeys = ['total', 'hits', 'agreed'];
const invalid = () => Error('INVALID_STATS');

function 기본통계경로(file, env) {
  const base = process.platform === 'win32'
    ? path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SYNK')
    : path.join(env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'synk');
  return path.resolve(base, 'cortex-native', 'telemetry', file);
}

// 메일과 두 관문이 같은 검증, 잠금, 원자 교체를 거친다. 서버 수신본은 지문을 생략한다.
function 자문통계저장소({ schema, choices }, 경로) {
  function 검증(data, { allowExtraKeys = false } = {}) {
    const shape = (v, keys) => plain(v) && (allowExtraKeys || Object.keys(v).every(k => keys.includes(k)));
    if (!shape(data, topKeys) || data.schema !== schema || !plain(data.byVerdict)) throw invalid();
    const { total, hits, misses, agreed, disagreed, recordedKeys = [] } = data;
    const updatedAt = 정규ISO(data.updatedAt);
    if (!updatedAt || ![total, hits, misses, agreed, disagreed].every(count) ||
        total !== hits + misses || hits !== agreed + disagreed ||
        !Array.isArray(recordedKeys) || recordedKeys.length > maxRecordedKeys ||
        !recordedKeys.every(k => typeof k === 'string' && /^[0-9a-f]{16,64}$/.test(k)) ||
        new Set(recordedKeys).size !== recordedKeys.length) throw invalid();
    const byVerdict = {}, sum = { total: 0, hits: 0, agreed: 0 };
    for (const [verdict, row] of Object.entries(data.byVerdict)) {
      if (!choices.includes(verdict) || !shape(row, rowKeys) || !rowKeys.every(k => count(row[k])) ||
          row.agreed > row.hits || row.hits > row.total) throw invalid();
      byVerdict[verdict] = { total: row.total, hits: row.hits, agreed: row.agreed };
      for (const k of rowKeys) sum[k] += row[k];
    }
    if (rowKeys.some(k => sum[k] !== data[k])) throw invalid();
    return { schema, updatedAt, total, hits, misses, agreed, disagreed, byVerdict, recordedKeys: [...recordedKeys] };
  }

  function 요약(data) {
    try {
      const { recordedKeys, ...summary } = 검증(data);
      return summary;
    } catch { return null; }
  }

  function 읽기({ statsFile, env = process.env } = {}) {
    const file = 경로(statsFile, env);
    if (!file) return null;
    try {
      assertNoSymlinkChain(path.parse(file).root, file);
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!stat) return null;
      if (!stat.isFile() || stat.size > maxStatsBytes) throw invalid();
      const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
      try {
        const opened = fs.fstatSync(fd);
        if (!opened.isFile() || opened.size > maxStatsBytes || opened.ino !== stat.ino || opened.dev !== stat.dev) throw invalid();
        const bytes = fs.readFileSync(fd);
        if (bytes.length > maxStatsBytes) throw invalid();
        return 검증(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')));
      } finally { fs.closeSync(fd); }
    } catch { throw invalid(); }
  }

  function 기록({ key, actualVerdict, advisory, statsFile, env = process.env, now = new Date() } = {}) {
    if (typeof key !== 'string' || !key || !choices.includes(actualVerdict)) return { ok: false, skipped: true };
    try {
      const file = 경로(statsFile, env);
      if (!file) return { ok: true, skipped: true };
      const dir = path.dirname(file), rootDir = path.parse(file).root;
      assertNoSymlinkChain(rootDir, file);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      assertNoSymlinkChain(rootDir, file + '.lock.sqlite');
      // 자문 때문에 본 판정이 잠금을 기다리지 않는다.
      const lock = OS잠금(file + '.lock.sqlite', { 기다림ms: 0 });
      if (lock.busy) return { ok: false, skipped: true, reason: 'LOCKED' };
      try {
        const data = 읽기({ statsFile: file, env }) ?? {
          schema, total: 0, hits: 0, misses: 0, agreed: 0, disagreed: 0, byVerdict: {}, recordedKeys: [],
        };
        const id = sha256Hex(key).slice(0, 24);
        if (data.recordedKeys.includes(id)) return { ok: true, duplicate: true, ...요약(data) };
        if (data.total >= Number.MAX_SAFE_INTEGER) return { ok: false, skipped: true };
        data.recordedKeys.push(id);
        if (data.recordedKeys.length > maxRecordedKeys) data.recordedKeys.shift();
        const row = data.byVerdict[actualVerdict] ??= { total: 0, hits: 0, agreed: 0 };
        data.total++; row.total++;
        if (advisory?.ok === true && choices.includes(advisory.verdict) &&
            (advisory.provider === undefined || advisory.provider === 'synk-sovereign')) {
          data.hits++; row.hits++;
          if (advisory.verdict === actualVerdict) { data.agreed++; row.agreed++; }
          else data.disagreed++;
        } else data.misses++;
        data.updatedAt = new Date(now).toISOString();
        const summary = 요약(data);
        if (!summary) throw invalid();
        writeJsonAtomicSync(file, data, { rootDir: dir, mode: 0o600 });
        return { ok: true, recorded: true, ...summary };
      } finally { lock.풀기(); }
    } catch { return { ok: false }; }
  }
  return { 검증, 요약, 읽기, 기록 };
}

function 통계경로(profile, statsFile, env = process.env) {
  if (!Object.hasOwn(profiles, profile)) return null;
  const { file, envKey } = profiles[profile];
  if (statsFile || env[envKey]) return path.resolve(statsFile || env[envKey]);
  return testing(env) ? null : 기본통계경로(file, env);
}

const stores = Object.fromEntries(Object.entries(profiles).map(([name, profile]) =>
  [name, 자문통계저장소(profile, (file, env) => 통계경로(name, file, env))]));

function 읽기관문자문통계(options = {}) {
  return stores[options.profile]?.읽기(options) ?? null;
}

// 판단모델연결의 동기 진입점은 이해 시험 전용이다. 같은 파일 해석기와 평가기를 쓰고,
// 바이트 해시와 유효 기한, 스위치는 매번 확인하고 JSON 파싱 결과만 재사용한다.
const cache = new Map();
function 정책파일(name, override) {
  const file = resolveSovereignFile(override, os.homedir(), name);
  if (!file) return null;
  const { target, st } = file;
  const fd = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  let bytes;
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.dev !== st.dev || opened.ino !== st.ino || opened.size !== st.size) return null;
    bytes = fs.readFileSync(fd);
    if (bytes.length !== opened.size) return null;
  } finally { fs.closeSync(fd); }
  const hash = sha256Hex(bytes);
  const prev = cache.get(name);
  if (prev?.target === target && prev.hash === hash) return prev;
  const entry = { target, value: JSON.parse(bytes), hash };
  cache.set(name, entry);
  return entry;
}

function 유효한팩(prefix, { env = process.env, nowMs = Date.now(), sovereignManifest, sovereignPack }) {
  const { sovereignEngines, sovereignFamilies } = require('./판단모델연결.js');
  if (testing(env) && ((!sovereignManifest && !env.SYNK_SOVEREIGN_MANIFEST_PATH) ||
      (!sovereignPack && !env.SYNK_SOVEREIGN_PACK_PATH))) return null;
  const manifest = sovereignManifest ?? 정책파일('고유엔진_매니페스트.json', env.SYNK_SOVEREIGN_MANIFEST_PATH)?.value;
  if (manifest?.schema !== 'synk-sovereign-manifest/v1' || !Array.isArray(manifest.models) ||
      !Number.isSafeInteger(nowMs) || !Number.isSafeInteger(manifest.syncedAt) ||
      manifest.syncedAt > nowMs + 60_000 || nowMs - manifest.syncedAt > 86_400_000) return null;
  const models = manifest.models.filter(m => m?.role === sovereignEngines[prefix] &&
    m.engine_family === sovereignFamilies[prefix] && m.task_role === prefix);
  const [model] = models;
  if (models.length !== 1 || model.missing_training_batch === true ||
      typeof model.model_id !== 'string' || !/^[A-Za-z0-9_.:-]{1,100}$/.test(model.model_id)) return null;
  const future = due => {
    if (typeof due !== 'string') return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(due);
    if (!match) return false;
    const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
        hour > 23 || minute > 59 || second > 59) return false;
    const time = Date.parse(due);
    return Number.isFinite(time) && time > nowMs;
  };
  if (!future(model.effective_retrain_due_at) ||
      (model.retrain_due_at != null && !future(model.retrain_due_at))) return null;
  let artifact;
  if (sovereignPack == null) artifact = 정책파일('고유엔진_정책팩.json', env.SYNK_SOVEREIGN_PACK_PATH);
  else {
    const bytes = typeof sovereignPack === 'string' || Buffer.isBuffer(sovereignPack) ? sovereignPack : JSON.stringify(sovereignPack);
    artifact = { value: JSON.parse(bytes), hash: sha256Hex(bytes) };
  }
  return artifact && artifact.hash === model.artifact_sha256 ? artifact.value : null;
}

function 관문특징(profile, input) {
  const { brand, category, videoCount, defectCount, findingCount, passed, truncated } = input;
  if (profile === 'testWeakening') return typeof truncated === 'boolean' && count(findingCount) ? { truncated, findingCount } : null;
  if (!count(videoCount)) return null;
  if (category === 'quality' && typeof passed === 'boolean' && count(defectCount) && count(findingCount)) {
    return { category, passed, defectCount, findingCount, videoCount };
  }
  const token = require('./고유학습포집.js').closedToken('brand', brand);
  return token && category === undefined ? { brand: token, videoCount } : null;
}

function 평가관문고유동기(options = {}) {
  const fallback = { ok: false, fallback: true, reason: 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK' };
  try {
    const { profile, env = process.env } = options;
    if (!Object.hasOwn(profiles, profile) || !require('./판단모델.js').decisionModelEnabled() ||
        [env.SYNK_AGENT_LOOP_V1, env.SYNK_DECISION_MODEL, env.SYNK_SOVEREIGN_ENGINE, process.env.SYNK_SOVEREIGN_ENGINE].includes('off')) return fallback;
    const { task, choices } = profiles[profile];
    const features = 관문특징(profile, options.features ?? options);
    if (!features) return fallback;
    const pack = 유효한팩(task.split('.')[0], options);
    if (!pack) return fallback;
    const criteria = Object.fromEntries(choices.map(c => [c, c]));
    const answer = require('./판단모델연결.js').evaluateSovereignPack(pack, {
      sovereignState: { task, ...features }, questions: { decision: { type: 'choice', criteria } },
    })?.answers.decision;
    if (!choices.includes(answer?.choice) || !(answer.confidence > 0 && answer.confidence <= 1)) return fallback;
    return { ok: true, provider: 'synk-sovereign', task, verdict: answer.choice, confidence: answer.confidence, features };
  } catch { return fallback; }
}

function 기록관문자문통계(options = {}) {
  try {
    const { profile, statsFile, env = process.env } = options;
    if (!Object.hasOwn(profiles, profile)) return { ok: false, skipped: true };
    if (!통계경로(profile, statsFile, env)) return { ok: true, skipped: true };
    const advisory = options.advisory === undefined ? 평가관문고유동기(options) : options.advisory;
    return stores[profile].기록({ ...options, advisory });
  } catch { return { ok: false }; }
}

module.exports = { profiles, 평가관문고유동기, 기록관문자문통계, 읽기관문자문통계, 통계경로,
  자문통계저장소, 기본통계경로, maxRecordedKeys, maxStatsBytes };
