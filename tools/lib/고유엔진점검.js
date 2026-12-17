'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assertNoSymlinkChain, sha256Hex, writeJsonAtomicSync } = require('./cortex-common.cjs');

function 읽기(file) {
  const target = path.resolve(file);
  assertNoSymlinkChain(path.parse(target).root, target);
  const stat = fs.lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw Error('INVALID_SOVEREIGN_FILE');
  const fd = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || stat.dev !== opened.dev || stat.ino !== opened.ino) throw Error('INVALID_SOVEREIGN_FILE');
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

function 고유엔진상태경로(manifestPath) {
  const dir = manifestPath ? path.dirname(manifestPath) : path.join(os.homedir(), 'SYNK_보안');
  return path.join(dir, '고유엔진_점검상태.json');
}

function 고유엔진상태저장(stateFile, snapshot) {
  const file = path.resolve(stateFile);
  const rootDir = path.parse(file).root;
  assertNoSymlinkChain(rootDir, file);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeJsonAtomicSync(file, snapshot, { rootDir });
}

const 기본매니페스트 = path.join(os.homedir(), 'SYNK_보안', '고유엔진_매니페스트.json');
const 기본팩 = path.join(os.homedir(), 'SYNK_보안', '고유엔진_정책팩.json');

// 진단과 아침 예측에서 같은 해시, 기한, 졸업 조건을 적용한다. 정책 원문은 공개 결과에 넣지 않는다.
function 정책점검(manifestPath, packPath, now, 원문포함 = false) {
  const result = { ok: true, status: 'missing', activeModels: 0, activeRules: 0, models: [], issues: [], newlyActivated: false };
  const attention = (...issues) => ({ ...result, ok: false, status: 'attention', issues });
  const damaged = () => attention('고유 엔진 매니페스트 또는 정책팩 손상');
  let manifest, pack;
  try {
    const source = 읽기(manifestPath);
    const bytes = 읽기(packPath);
    if (!source && !bytes) return result;
    if (!source || !bytes) return attention('고유 엔진 매니페스트 또는 정책팩 한쪽 누락');
    manifest = JSON.parse(source);
    pack = { bytes, value: JSON.parse(bytes) };
    if (manifest?.schema !== 'synk-sovereign-manifest/v1' || !Array.isArray(manifest.models)) return damaged();
    if (pack.value?.schema !== 'synk-sovereign-pack/v1' || !Array.isArray(pack.value.rules) ||
        (pack.value.mode !== undefined && pack.value.mode !== 'ACTIVE')) return damaged();
  } catch { return damaged(); }

  const { models } = manifest;
  if (!models.length) return { ...result, status: 'idle' };
  const nowMs = Number(now);
  if (!Number.isFinite(nowMs) || !Number.isSafeInteger(manifest.syncedAt) || manifest.syncedAt > nowMs + 60_000 ||
      models.some(m => typeof m?.model_id !== 'string' || !m.model_id ||
        !Number.isFinite(Date.parse(m.effective_retrain_due_at)))) return damaged();
  const hash = sha256Hex(pack.bytes);
  const hashMismatch = models.some(m => m.artifact_sha256 !== hash);
  const stale = nowMs - manifest.syncedAt > 24 * 3600_000;
  const expiredRetrain = models.some(m => Date.parse(m.effective_retrain_due_at) <= nowMs);
  const modelRoles = new Set(models.map(m => m.role).filter(Boolean));
  const rules = pack.value.promotable === true ? pack.value.rules.filter(r =>
    r && r.outcome === 'GRADUATED' && r.promotable === true && (!modelRoles.size || modelRoles.has(r.engine))) : [];
  const activeRules = rules.length;
  Object.assign(result, { models, activeModels: models.length, activeRules, hashMismatch, stale, expiredRetrain });
  if (hashMismatch) result.issues.push('정책팩과 매니페스트의 해시가 다릅니다.');
  if (stale) result.issues.push('매니페스트를 동기화한 지 24시간이 지났습니다.');
  if (expiredRetrain) result.issues.push('모델 재학습 기한이 지났습니다.');
  if (result.issues.length) return attention(...result.issues);
  if (!activeRules) return { ...result, status: 'idle' };
  if (modelRoles.has('SYNK-Taste-1') && rules.some(r => r.engine === 'SYNK-Taste-1')) result.tasteActive = true;
  return { ...result, status: 'active', ...(원문포함 && { manifest, pack }) };
}

function 고유엔진건강점검({
  manifestPath = 기본매니페스트, packPath = 기본팩, stateFile = 고유엔진상태경로(manifestPath),
  now = new Date(), persist = false, guardAdvisoryStatsFile, env = process.env,
} = {}) {
  const result = 정책점검(manifestPath, packPath, now);
  if (guardAdvisoryStatsFile || !(process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT)) {
    result.guardAdvisory = null;
    try {
      const stats = require('./검수고유진단.js').읽기검수자문통계({ statsFile: guardAdvisoryStatsFile, env });
      if (stats) {
        const { total, hits, misses } = stats;
        result.guardAdvisory = { total, hits, misses, hitRate: total ? hits / total : 0 };
      }
    } catch { /* 통계는 엔진 상태를 바꾸지 않는다. */ }
  }
  if (result.status !== 'active') return result;

  const { models, activeRules } = result;
  const attention = (...issues) => ({ ...result, ok: false, status: 'attention', issues });
  const modelIds = models.map(m => m.model_id).sort();
  try {
    const file = path.resolve(stateFile);
    if ([manifestPath, packPath].some(p => path.relative(file, p) === '')) return attention('고유 엔진 매니페스트 또는 정책팩 손상');
    const saved = 읽기(file);
    const previous = saved && JSON.parse(saved);
    const newlyActivated = previous?.activeRules !== activeRules || !Array.isArray(previous.modelIds) ||
      JSON.stringify([...previous.modelIds].sort()) !== JSON.stringify(modelIds);
    const nextState = { modelIds, activeRules };
    if (persist && newlyActivated) 고유엔진상태저장(file, nextState);
    return { ...result, status: 'active', newlyActivated, nextState };
  } catch { return attention('고유 엔진의 이전 알림 상태를 확인하거나 저장할 수 없습니다.'); }
}

async function 요약활성Taste예측({
  manifestPath = 기본매니페스트, packPath = 기본팩, ledgerPath, env = process.env, 연결, now = new Date(),
} = {}) {
  try {
    if (!ledgerPath && (process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT)) return null;
    if ([env.SYNK_AGENT_LOOP_V1, env.SYNK_DECISION_MODEL, env.SYNK_SOVEREIGN_ENGINE].includes('off')) return null;
    const { tasteActive, manifest, pack } = 정책점검(manifestPath, packPath, now, true);
    if (!tasteActive || pack.value.mode !== 'ACTIVE') return null;
    const file = ledgerPath || path.join(__dirname, '../../docs/_ops/게시성과.jsonl');
    const source = 읽기(file);
    if (!source) return null;
    const { text, rows } = require('../서버자동화/lib/게시장부.cjs');
    const ledger = rows(text(file, source.toString('utf8'))).map(line => JSON.parse(line));
    if (!ledger.length) return null;
    const bridge = 연결 ?? require('./판단모델연결.js');
    let failed = false;
    const local = { async tryDecideChoice(input) {
      try {
        return await bridge.tryDecideChoice({ ...input, sovereignManifest: manifest, sovereignPack: pack.bytes, nowMs: Number(now) });
      } catch { failed = true; return null; }
    } };
    const { checked, matched, items } = await require('./게시성과고유진단.js').요약고유예측(ledger, { env, 연결: local });
    if (failed) return null;
    return { checked, matched, topItems: items.sort((a, b) => b.confidence - a.confidence).slice(0, 3) };
  } catch { return null; }
}

module.exports = { 고유엔진건강점검, 고유엔진상태경로, 고유엔진상태저장, 요약활성Taste예측 };
