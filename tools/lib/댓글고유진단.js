'use strict';

// SYNK-Fluency-1 그림자 자문: 댓글 처리 결과가 확정된 뒤 같은 구조 특징으로 고유 엔진의 예측을 대조해
// 적중률만 센다. 실제 답글, 삭제, 이관 판단은 바꾸지 않고 원문 · 작성자 · 댓글 ID는 어디에도 남기지 않는다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assertNoSymlinkChain, sha256Hex, writeJsonAtomicSync } = require('./cortex-common.cjs');
const { OS잠금 } = require('./OS잠금.js');

const task = 'fluency.sns_comment.triage';
const choices = Object.freeze(['auto_reply', 'spam_deleted', 'escalated', 'hold_review']);
const schema = 'synk-fluency-advisory/v1';
const maxRecordedKeys = 256;
const maxStatsBytes = 32768;
const featureKeys = Object.freeze(['platform', 'lang', 'category']);
const validConfidence = c => Number.isFinite(c) && c > 0 && c <= 1;
const fallback = (reason = 'SOVEREIGN_UNAVAILABLE_LOCAL_FALLBACK') => ({ ok: false, fallback: true, reason });
const count = n => Number.isSafeInteger(n) && n >= 0;
const validKey = key => typeof key === 'string' && /^[0-9a-f]{16,64}$/.test(key);
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const testing = env => Boolean(process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT);
const isoPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const topKeys = Object.freeze(['schema', 'updatedAt', 'total', 'hits', 'misses', 'agreed', 'disagreed', 'byVerdict', 'recordedKeys']);
const rowKeys = Object.freeze(['total', 'hits', 'agreed']);
const onlyKeys = (v, allowed) => Object.keys(v).every(k => allowed.includes(k));

/** 엄격한 ISO-8601 UTC 문자열만 정규화해 돌려준다. 그 밖(RFC 1123, 이메일 섞인 글 등)은 null. */
function 정규ISO(updatedAt) {
  if (typeof updatedAt !== 'string' || !isoPattern.test(updatedAt)) return null;
  const ms = Date.parse(updatedAt);
  if (!Number.isFinite(ms)) return null;
  const normalized = new Date(ms).toISOString();
  // 밀리초 자릿수만 다른 같은 시각(…:00Z, …:00.5Z)은 받고, 달력에 없는 날(2월 30일 등)은 거절한다.
  return normalized.slice(0, 19) === updatedAt.slice(0, 19) ? normalized : null;
}

/** 학습 포집과 같은 닫힌 값만 남긴다. 하나라도 닫힌 값이 아니면 null. */
function 댓글특징(options = {}) {
  const { closedToken } = require('./고유학습포집.js');
  const features = {};
  for (const key of featureKeys) {
    const token = closedToken(key, options[key]);
    if (!token) return null;
    features[key] = token;
  }
  features.isChildReply = Boolean(options.isChildReply);
  return features;
}

async function 댓글고유예측(options = {}) {
  try {
    const { env = process.env, 연결 = require('./판단모델연결.js'), sovereignManifest, sovereignPack, nowMs } = options;
    // 댓글 원문, 작성자, URL, 키는 받더라도 판단기에 넘기지 않는다. 네 구조 특징만 새로 만든다.
    const features = 댓글특징(options);
    if (!features || !require('./판단모델연결.js').sovereignInput(task, features, 'choice', choices)) return fallback('INVALID_FEATURES');
    const answer = await 연결.tryDecideChoice({
      provider: 'synk-sovereign', dataClass: 'public_non_pii', allowPaid: false, env, choices,
      instructions: 'SNS 댓글 구조 특징과 일치하는 Fluency 규칙을 대조한다.',
      sovereignState: { task, ...features },
      ...(sovereignManifest ? { sovereignManifest } : {}), ...(sovereignPack ? { sovereignPack } : {}),
      ...(nowMs !== undefined ? { nowMs } : {}),
    });
    const { choice, confidence } = answer?.answers?.decision ?? answer ?? {};
    if (answer?.ok === true && answer.provider === 'synk-sovereign' && choices.includes(choice) && validConfidence(confidence)) {
      return { ok: true, provider: answer.provider, task, verdict: choice, confidence, features };
    }
    return fallback();
  } catch { return fallback(); }
}

/** 서버가 내보낸 요약을 PC가 받아 두는 자리. 로컬 기록 파일(fluency-advisory.json)과 물리적으로 나눈다. */
function 서버수신통계경로(statsFile, env = process.env) {
  if (statsFile || env.SYNK_FLUENCY_ADVISORY_SERVER_STATS) return path.resolve(statsFile || env.SYNK_FLUENCY_ADVISORY_SERVER_STATS);
  return process.platform === 'win32'
    ? path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SYNK', 'cortex-native', 'telemetry', 'fluency-advisory-server.json')
    : path.join(env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'synk', 'cortex-native', 'telemetry', 'fluency-advisory-server.json');
}

function 통계경로(statsFile, env = process.env) {
  if (statsFile || env.SYNK_FLUENCY_ADVISORY_STATS) return path.resolve(statsFile || env.SYNK_FLUENCY_ADVISORY_STATS);
  if (env.SYNK_SNS_COMMENT_STATE) return path.join(path.resolve(env.SYNK_SNS_COMMENT_STATE), 'fluency-advisory.json');
  return process.platform === 'win32'
    ? path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SYNK', 'cortex-native', 'telemetry', 'fluency-advisory.json')
    : path.join(env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'synk', 'cortex-native', 'telemetry', 'fluency-advisory.json');
}

const invalid = () => Error('INVALID_STATS');

/**
 * 통계 값 검증 → 정규화한 사본. 서버가 내보낸 요약(recordedKeys 없음)도 받는다. 틀리면 INVALID_STATS를 던진다.
 * 받기(PC)와 아침 점검이 같은 기준을 쓴다.
 */
function 검증댓글자문통계(data, { allowExtraKeys = false } = {}) {
  if (!plain(data) || data.schema !== schema) throw invalid();
  if (!allowExtraKeys && !onlyKeys(data, topKeys)) throw invalid();
  const { total, hits, misses, agreed, disagreed } = data;
  if (![total, hits, misses, agreed, disagreed].every(count) || total !== hits + misses || agreed + disagreed !== hits) throw invalid();
  const updatedAt = 정규ISO(data.updatedAt);
  if (!updatedAt) throw invalid();
  const recordedKeys = data.recordedKeys ?? [];
  if (!Array.isArray(recordedKeys) || recordedKeys.length > maxRecordedKeys ||
      !recordedKeys.every(validKey) || new Set(recordedKeys).size !== recordedKeys.length) throw invalid();
  if (!plain(data.byVerdict)) throw invalid();
  const byVerdict = {};
  const sum = { total: 0, hits: 0, agreed: 0 };
  for (const [verdict, row] of Object.entries(data.byVerdict)) {
    if (!choices.includes(verdict) || !plain(row) || (!allowExtraKeys && !onlyKeys(row, rowKeys)) ||
        ![row.total, row.hits, row.agreed].every(count) ||
        row.agreed > row.hits || row.hits > row.total) throw invalid();
    byVerdict[verdict] = { total: row.total, hits: row.hits, agreed: row.agreed };
    for (const k of Object.keys(sum)) sum[k] += row[k];
  }
  if (sum.total !== total || sum.hits !== hits || sum.agreed !== agreed) throw invalid();
  return { schema, updatedAt, total, hits, misses, agreed, disagreed, byVerdict, recordedKeys: [...recordedKeys] };
}

function 통계파일읽기(file) {
  try { assertNoSymlinkChain(path.parse(file).root, file); } catch { throw invalid(); }
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > maxStatsBytes) throw invalid();
  let fd;
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0)); } catch { throw invalid(); }
  let data;
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.size > maxStatsBytes || opened.ino !== stat.ino || opened.dev !== stat.dev) throw invalid();
    try { data = JSON.parse(fs.readFileSync(fd, 'utf8').replace(/^\uFEFF/, '')); } catch { throw invalid(); }
  } finally { fs.closeSync(fd); }
  return 검증댓글자문통계(data);
}

/** 파일이 없으면 null, 손상 · 링크 · 크기 초과는 Error('INVALID_STATS'). */
function 읽기댓글자문통계({ statsFile, env = process.env } = {}) {
  return 통계파일읽기(통계경로(statsFile, env));
}

function 기록댓글자문통계({ key, actualVerdict, advisory, statsFile, env = process.env, now = new Date() } = {}) {
  if (typeof key !== 'string' || !key) return { ok: false, skipped: true };
  if (!choices.includes(actualVerdict)) return { ok: false, skipped: true };
  // 시험이 경로를 주지 않으면 이 PC의 실제 텔레메트리를 건드리지 않는다.
  if (testing(env) && !statsFile && !env.SYNK_FLUENCY_ADVISORY_STATS && !env.SYNK_SNS_COMMENT_STATE) return { ok: true, skipped: true };
  try {
    const file = 통계경로(statsFile, env), dir = path.dirname(file), rootDir = path.parse(file).root;
    assertNoSymlinkChain(rootDir, file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    // OS 커널 잠금(SQLite BEGIN IMMEDIATE): 프로세스가 끝나면 커널이 바로 거두므로 낡은 잠금 회수 경합(TOCTOU)이 없다.
    const lockPath = path.join(dir, `${path.basename(file)}.lock.sqlite`);
    assertNoSymlinkChain(rootDir, lockPath);
    if (fs.lstatSync(lockPath, { throwIfNoEntry: false })?.isSymbolicLink()) return { ok: false };
    const lock = OS잠금(lockPath, { 기다림ms: 1000 });
    if (lock.busy) return { ok: false, skipped: true, reason: 'LOCKED' };
    try {
      const prev = 통계파일읽기(file) ?? {
        schema, updatedAt: new Date(0).toISOString(), total: 0, hits: 0, misses: 0, agreed: 0, disagreed: 0, byVerdict: {}, recordedKeys: [],
      };
      const idKey = sha256Hex(String(key)).slice(0, 24);
      if (prev.recordedKeys.includes(idKey)) return { ok: true, duplicate: true, ...요약댓글자문통계(prev) };
      if (prev.total >= Number.MAX_SAFE_INTEGER) return { ok: false, skipped: true };
      const next = { ...prev, byVerdict: { ...prev.byVerdict }, recordedKeys: [...prev.recordedKeys, idKey] };
      while (next.recordedKeys.length > maxRecordedKeys) next.recordedKeys.shift();
      const row = next.byVerdict[actualVerdict] = { total: 0, hits: 0, agreed: 0, ...prev.byVerdict[actualVerdict] };
      next.total++; row.total++;
      if (advisory?.ok === true && choices.includes(advisory.verdict)) {
        next.hits++; row.hits++;
        if (advisory.verdict === actualVerdict) { next.agreed++; row.agreed++; } else next.disagreed++;
      } else next.misses++;
      const at = now instanceof Date ? now : new Date(now);
      next.updatedAt = (Number.isFinite(at.getTime()) ? at : new Date()).toISOString();
      const value = { schema, updatedAt: next.updatedAt, total: next.total, hits: next.hits, misses: next.misses,
        agreed: next.agreed, disagreed: next.disagreed, byVerdict: next.byVerdict, recordedKeys: next.recordedKeys };
      검증댓글자문통계(value);
      writeJsonAtomicSync(file, value, { rootDir: dir, mode: 0o600 });
      return { ok: true, recorded: true, ...요약댓글자문통계(value) };
    } finally { lock.풀기(); }
  } catch { return { ok: false }; }
}

/** 밖으로 내보내는 무PII 요약(recordedKeys 제외). 유효하지 않으면 null. */
function 요약댓글자문통계(stats) {
  let s;
  try { s = 검증댓글자문통계(stats); } catch { return null; }
  const { total, hits, misses, agreed, disagreed } = s;
  return { schema, updatedAt: s.updatedAt, total, hits, misses, agreed, disagreed,
    hitRate: total ? hits / total : 0, agreeRate: hits ? agreed / hits : 0, byVerdict: s.byVerdict };
}

module.exports = {
  task, choices, schema, maxRecordedKeys, maxStatsBytes,
  댓글고유예측, 통계경로, 서버수신통계경로, 정규ISO, 읽기댓글자문통계, 기록댓글자문통계, 요약댓글자문통계, 검증댓글자문통계,
};
