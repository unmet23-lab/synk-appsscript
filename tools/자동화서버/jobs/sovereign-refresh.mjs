import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { assertNoSymlinkChain } from '../../lib/cortex-common.mjs';
import { 자격 } from './shared.mjs';
import { runAutonomousScrubAndPublish } from '../../원장스크럽검증.mjs';

const DAY = 86400000;
const fail = code => ({ status: 'failed', code });

function readArtifact(file) {
  assertNoSymlinkChain(path.parse(file).root, file);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size > 2 * 1024 * 1024) throw Error('INVALID_ARTIFACT');
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

// 설치와 같은 디렉터리 flock 안에서만 교체한다. 서비스 UMask=0007 뒤에도 모든 판독자가 읽을 수 있다.
function publish(file, manifest) {
  const dir = path.dirname(file);
  const temp = path.join(dir, '.' + randomUUID() + '.tmp');
  const fd = fs.openSync(temp, 'wx', 0o644);
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(manifest));
      if (process.platform !== 'win32') fs.fchmodSync(fd, 0o644);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(temp, file);
    if (process.platform !== 'win32') {
      const parent = fs.openSync(dir, 'r');
      try { fs.fsyncSync(parent); } finally { fs.closeSync(parent); }
    }
  } finally { fs.rmSync(temp, { force: true }); }
}

export function graduated(r) {
  return r?.outcome === 'GRADUATED' && r.promotable === true &&
    [undefined, 'deterministic', 'probabilistic'].includes(r.ruleKind) &&
    (r.ruleKind !== 'probabilistic' || (r.engine !== 'SYNK-Guard-1' && r.confidence !== undefined)) &&
    (r.confidence === undefined || (Number.isFinite(r.confidence) && r.confidence >= 0.70 && r.confidence <= 1)) &&
    Number.isSafeInteger(r.training) && r.training >= 20 &&
    Number.isSafeInteger(r.holdout) && r.holdout >= 5;
}

const safeReasons = new Set(['SOVEREIGN_CREDENTIAL_INVALID', 'SUPABASE_URL_REJECTED', 'SUPABASE_KEY_MISSING',
  'TIER4_RPC_REJECTED', 'TIER4_INVALID_RESPONSE', 'TIER4_INVALID_INPUT', 'INVALID_RESULT', 'INVALID_LEDGER_COUNT',
  'SOVEREIGN_NOT_PUBLISHED', 'SCRUB_PARTIAL_FAILED', 'AUTONOMOUS_SCRUB_FAILED']);

function failedRefresh(c, dir, reason, counts = {}) {
  const code = reason === 'SOVEREIGN_CREDENTIAL_INVALID' ? reason : 'AUTONOMOUS_SCRUB_FAILED';
  if (!safeReasons.has(reason) && !(typeof reason === 'string' && /^TIER4_HTTP_\d{3}$/.test(reason))) reason = code;
  const { scanned = 0, verified = 0, excluded = 0, failed = 0 } = counts;
  const eviction = evictExpiredOnly(c, dir);
  return { status: 'failed', code, detail: { reason, scanned, verified, excluded, failed, ...eviction } };
}

export function sovereignRefresh(c) {
  const dir = path.resolve(c.p.sovereign ?? path.join(c.p.root, 'sovereign'));
  let cred;
  try {
    cred = JSON.parse(fs.readFileSync(자격(c, 'tier4-drain.json'), 'utf8'));
  } catch (err) {
    if (['CREDENTIALS_DIRECTORY_MISSING', 'CREDENTIAL_MISSING', 'ENOENT'].includes(err.code)) return offline(c, dir);
    return failedRefresh(c, dir, 'SOVEREIGN_CREDENTIAL_INVALID');
  }
  // 최초 설치 때 서버준비.sh가 놓은 빈 객체는 아직 자격을 올리지 않은 상태다.
  if (cred && typeof cred === 'object' && !Array.isArray(cred) && !Object.keys(cred).length) return offline(c, dir);
  if (typeof cred?.url !== 'string' || !cred.url || typeof cred.serviceRoleKey !== 'string' ||
      !cred.serviceRoleKey || /\s/.test(cred.serviceRoleKey)) return failedRefresh(c, dir, 'SOVEREIGN_CREDENTIAL_INVALID');
  return refreshOnline(c, dir, cred);
}

async function refreshOnline(c, dir, { url, serviceRoleKey }) {
  try {
    const result = await runAutonomousScrubAndPublish({ url, key: serviceRoleKey, outDir: dir, nowMs: c.now(),
      maxBatches: c.scrubMaxBatches ?? 6, timeBudgetMs: c.scrubTimeBudgetMs ?? 360_000,
      env: c.env, fetchImpl: c.fetchImpl, allowLocalhost: c.allowLocalhost });
    if (!result.ok) return failedRefresh(c, dir, 'SCRUB_PARTIAL_FAILED', result);
    const active = result.ledger.rehearsal.activeEngines;
    return { status: 'ok', code: active ? 'AUTONOMOUS_SCRUB_SYNCED' : 'AUTONOMOUS_NO_ACTIVE_MODELS',
      detail: { active, scanned: result.scanned, verified: result.verified, excluded: result.excluded, batches: result.batches } };
  } catch (err) {
    if (err?.retryable === true) return offline(c, dir);
    return failedRefresh(c, dir, err?.message, err?.scrubCounts);
  }
}

function readVerifiedArtifacts(c, dir) {
  const file = path.join(dir, '고유엔진_매니페스트.json');
  const policy = path.join(dir, '고유엔진_정책팩.json');
  const now = c.now();
  let manifest, bytes, pack;
  try {
    for (const p of [file, policy]) assertNoSymlinkChain(path.parse(p).root, p);
    const present = [file, policy].map(p => fs.lstatSync(p, { throwIfNoEntry: false }));
    if (present.every(st => !st)) return { status: 'skipped', code: 'NO_SOVEREIGN_ARTIFACTS' };
    if (!present.every(Boolean)) return fail('SOVEREIGN_READ_FAILED');
    bytes = readArtifact(policy);
    pack = JSON.parse(bytes);
    manifest = JSON.parse(readArtifact(file));
  } catch (e) {
    return fail(e.code === 'SYMLINK_REJECTED' ? e.code : 'SOVEREIGN_READ_FAILED');
  }
  if (manifest?.schema !== 'synk-sovereign-manifest/v1' || !Array.isArray(manifest.models))
    return fail('SOVEREIGN_MANIFEST_INVALID');
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (!manifest.models.every(m => m?.artifact_sha256 === hash)) return fail('SOVEREIGN_HASH_MISMATCH');
  if (pack?.schema !== 'synk-sovereign-pack/v1' || pack.mode !== 'ACTIVE' ||
      !Array.isArray(pack.rules) || !pack.rules.every(graduated) || pack.promotable !== true ||
      typeof pack.generatedAt !== 'string')
    return fail('SOVEREIGN_PACK_INVALID');
  const generated = Date.parse(pack.generatedAt);
  if (!Number.isFinite(generated)) return fail('SOVEREIGN_PACK_INVALID');
  if (!Number.isFinite(now) || generated > now + 60_000) return fail('SOVEREIGN_CLOCK_SKEW');
  const roles = new Set(manifest.models.map(m => m.role));
  if (roles.size !== manifest.models.length || manifest.models.some(m =>
    !m.role || !pack.rules.some(r => r.engine === m.role))) return fail('SOVEREIGN_ROLE_INVALID');

  // 기한은 원본 발행 때 고정된다. 이전 회차에서 지운 모델은 팩에 규칙이 남아도 복구하지 않는다.
  const deadlines = manifest.models.map(m => typeof m.effective_retrain_due_at === 'string'
    ? Date.parse(m.effective_retrain_due_at) : NaN);
  if (deadlines.some(due => !Number.isFinite(due) || due > generated + 8 * DAY))
    return fail('SOVEREIGN_RETRAIN_CAP_EXCEEDED');
  const models = manifest.models.filter((_, i) => deadlines[i] > now);
  const expired = manifest.models.length - models.length;
  if (!models.length && expired && generated > now) return fail('SOVEREIGN_CLOCK_SKEW');
  return { file, manifest, pack, models, expired, now };
}

// 자격 오류나 원장 거절은 재검증 성공으로 볼 수 없다. 기한이 지난 모델만 지우고 두 확인 시각은 보존한다.
function evictExpiredOnly(c, dir) {
  const state = readVerifiedArtifacts(c, dir);
  if (state.status === 'skipped') return { expired: 0 };
  if (state.status === 'failed') return { expired: 0, evictionError: state.code };
  const { file, manifest, models, expired } = state;
  if (expired) {
    try { publish(file, { ...manifest, models }); }
    catch { return { expired: 0, evictionError: 'SOVEREIGN_NOT_PUBLISHED' }; }
  }
  return { expired };
}

function offline(c, dir) {
  const state = readVerifiedArtifacts(c, dir);
  if (state.status) return state;
  const { file, manifest, pack, models, expired, now } = state;
  if (!models.length) {
    if (expired) publish(file, { ...manifest, models });
    return pack.rules.length ? fail('SOVEREIGN_RETRAIN_DUE') : { status: 'skipped', code: 'NO_ACTIVE_MODELS' };
  }
  publish(file, { ...manifest, models, syncedAt: now, lastServerVerifiedAt: new Date(now).toISOString() });
  return { status: 'ok', code: 'SOVEREIGN_VERIFIED', detail: { active: models.length, expired } };
}
