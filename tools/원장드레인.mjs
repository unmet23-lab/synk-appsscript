#!/usr/bin/env node
// 원장 드레인 — 로컬 회전 스풀(~/SYNK_보안/원장스풀)을 운영 Supabase RPC로 안전하게 옮긴다(2026-12-12 트랙 4).
//
//   node tools/원장드레인.mjs [--스풀 <경로>] [--드라이런] [--json] [--url <https://<ref>.supabase.co>]
//
// 자격 증명: SYNK_SUPABASE_URL + SYNK_SUPABASE_SERVICE_ROLE_KEY → SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
//            → ~/SYNK_보안/supabase-tier4-drain.json({ url, serviceRoleKey }). 키 원문은 어디에도 찍지 않는다.
//            --url은 키와 같은 프로젝트(origin)일 때만 받는다(URL_KEY_ORIGIN_MISMATCH).
// 스풀 자리: --스풀 → SYNK_LEARNING_SPOOL_DIR → ~/SYNK_보안/원장스풀(고유학습포집.js와 같다).
// 구형 익명 세션 헬퍼 전용 솔트: SYNK_LEARNING_LOCAL_SALT → ~/SYNK_보안/원장솔트.key(없으면 32바이트 hex를 0600으로 만든다).
// 지키는 것(Fail-Closed):
//   · 허용 RPC 9개 밖은 부르지 않고 그 줄을 quarantine/으로 보낸다(IDEMPOTENCY_PAYLOAD_MISMATCH).
//   · https://<ref>.supabase.co 밖의 호스트는 거부한다. fetch는 redirect: 'error' — 다른 곳으로 튕겨 데이터가 새지 않는다.
//   · 실전에서는 운영 및 리허설 두 프로젝트만 허용한다. SYNK_SUPABASE_ALLOWED_REFS로 명시한 경우 그 목록만 쓴다.
//   · 운영 DB는 engine 스키마를 PostgREST에 열지 않는다(406 PGRST106). 그 응답일 때만 같은 origin의 Edge Function
//     /functions/v1/tier4-drain/<rpc>로 한 번 다시 보내고, 같은 드레인의 다음 RPC부터는 곧장 Edge로 보낸다. 다른 406 · 오류는 돌리지 않는다.
//   · 잠금 · 64MiB · 14일 TTL · 격리 · 보류 · 삭제 처분은 tools/lib/원장스풀러.js drainSpoolSegments가 그대로 한다.
// 처분: 200~204 → 보냄(세그먼트가 비면 스풀러가 지운다) · 계정 삭제 · 미동의 아동 · 세션 위조 → 바로 파기
//       · AGE_CONSENT_UNVERIFIED_DEFERRED → deferred/ · IDEMPOTENCY_PAYLOAD_MISMATCH · 영구 자료 오류(22xxx · 23503 밖 23xxx) → quarantine/
//       · 429 · 5xx(본문 무시) · 23503 · TRACE_NOT_FOUND · 네트워크 · 시간 초과 · 그 밖 → 남겨 두고 다음 주기에 다시.
//       처분 코드는 유효한 JSON 객체 본문의 code가 P0001이고 message가 「코드」 또는 「코드:…」 · 「코드 …」일 때만 본다(평문 본문은 처분하지 않는다).
// 시험: node --test tests/원장드레인_및_스풀배선.test.mjs
import { randomBytes } from 'node:crypto';
import { assertNoSymlinkChain, createDeadline, parseJsonlLines, readJsonSafeSync, sha256Hex, stripUtf8Bom } from './lib/cortex-common.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const spooler = require('./lib/원장스풀러.js');
const { deterministicUuid, postRewardFeatures, delayedRewardVerdict } = require('./lib/고유학습포집.js');
export { delayedRewardVerdict };
const nativeBridge = require('./lib/cortex-native-bridge.cjs');

export const ALLOWED_RPCS = new Set([
  'ingest_anon_decision_trace', 'ingest_anon_micro_signal', 'ingest_anon_human_diff',
  'system_ingest_user_spooled_trace', 'system_ingest_user_spooled_micro_signal', 'system_ingest_user_spooled_human_diff',
  'system_ingest_delayed_reward', 'system_ingest_internal_trace', 'system_ingest_internal_human_diff',
  'system_apply_scrub_verdict',
]);
const READ_RPCS = new Set(['system_fetch_unscrubbed_tier4_batch', 'system_read_sovereign_rehearsal_snapshot']);
const INTERNAL_DIFF_ROLES = new Set(['FOUNDER_DIRECTOR', 'INSTRUCTOR', 'MENTOR', 'COUNSELOR', 'REDTEAM_CRITIC']);
const INTERNAL_QUARANTINE = new Set([
  'INVALID_INTERNAL_TRACE_ARGS', 'INTERNAL_TRACE_SOURCE_FORBIDDEN', 'INVALID_INTERNAL_DIFF_ARGS', 'INTERNAL_DIFF_REQUIRES_SYSTEM_TRACE',
]);
export const DISPOSITION_CODES = Object.freeze([
  'ACCOUNT_DELETED_WRITE_BLOCKED', 'UNDER_14_UNCONSENTED_BLOCKED', 'SELF_CERTIFYING_SESSION_ID_MISMATCH',
  'ANON_SESSION_SECRET_MISMATCH', 'ANON_SIGNAL_OWNER_MISMATCH', 'ANON_DIFF_OWNER_MISMATCH',
  'AGE_CONSENT_UNVERIFIED_DEFERRED', 'IDEMPOTENCY_PAYLOAD_MISMATCH', ...INTERNAL_QUARANTINE,
]);
// c19 DDL의 검사 제약 — 어긋난 줄은 서버가 영영 받지 않으므로 보내기 전에 격리한다
const BUSINESS_UNITS = new Set(['SHIFT', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'CORE_OPS']);
const REWARD_HORIZONS = new Set(['IMMEDIATE', 'MOTIF_ZERO_EDIT', 'D1_RETENTION', 'D3_DRAMA_TRANSFER', 'D7_UNASSISTED_TRANSFER',
  'D14_FEATURE_OUTCOME', 'LEVEL_AUDITION', 'OFFLINE_SPEECH_SUCCESS', 'FUNNEL_CONVERSION', 'AD_WATCH_72H', 'AUTOMATION_ZERO_FAULT']);
const TASK_SIGNATURE = /^[a-z][a-z0-9_.-]{2,119}$/;
// c19 DDL의 execution_layer 검사 제약 — 포집 쪽 줄임말(L2_LLM)은 DDL 이름으로 바꿔 보낸다
const EXECUTION_LAYERS = new Set(['L0_CODE', 'L1_SOVEREIGN_MODEL', 'L1_EXTERNAL_DECISION', 'L2_SYSTEM2_LLM', 'L3_HUMAN']);
const EXECUTION_LAYER_ALIAS = Object.freeze({ L2_LLM: 'L2_SYSTEM2_LLM' });
// 처분 코드는 message 맨 앞에 정확히 그 코드가 있고 끝 · 콜론 · 공백이 바로 뒤따를 때만 — 「=false」 · 「_X」 같은 꼬리는 아니다
const DISPOSITION_MESSAGE = new RegExp(`^(${DISPOSITION_CODES.join('|')})(?:$|:)`);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ENGINE_SOURCE = 'ORIGIN_LOOP';   // 내부 제작 · 성과 고리. 실제 도구 이름은 state_snapshot.source에 남긴다
const SUPABASE_HOST = /^[a-z0-9-]+\.supabase\.co$/i;
const TIMEOUT_MS = 15_000;
const MAX_BODY = 8_192;

const TEST_PROCESS_SALT = randomBytes(32).toString('hex');   // 시험 맥락에서 실제 홈을 피할 때 이 프로세스 안에서는 늘 같은 솔트
const quarantine = reason => Object.assign(new Error(`IDEMPOTENCY_PAYLOAD_MISMATCH: ${reason}`), { code: 'IDEMPOTENCY_PAYLOAD_MISMATCH' });

export const DEFAULT_ALLOWED_SUPABASE_REFS = Object.freeze(['qiwxeddwwnzkwalpsuty', 'baasvefzinrxaryksayl']);

export function resolveAllowedSupabaseRefs(env = process.env, { allowedRefs, hasCustomFetch = false } = {}) {
  if (allowedRefs !== undefined) return allowedRefs;
  const value = env.SYNK_SUPABASE_ALLOWED_REFS;
  if (typeof value === 'string' && value.trim()) {
    const refs = value.split(',').map(ref => ref.trim());
    if (!refs.every(ref => /^[a-z0-9-]{3,40}$/i.test(ref))) {
      throw Object.assign(new Error('SUPABASE_ALLOWED_REFS_INVALID'), { code: 'SUPABASE_ALLOWED_REFS_INVALID' });
    }
    return refs.map(ref => ref.toLowerCase());
  }
  return hasCustomFetch === true ? null : DEFAULT_ALLOWED_SUPABASE_REFS;
}

function refsFor(env, allowedRefs, fetchImpl) {
  const hasCustomFetch = typeof fetchImpl === 'function' && fetchImpl !== globalThis.fetch;
  // 실제 전송에서는 null도 기본 프로젝트 핀을 적용한다.
  return resolveAllowedSupabaseRefs(env, { allowedRefs: hasCustomFetch ? allowedRefs : allowedRefs ?? undefined, hasCustomFetch });
}

/** 주소 형식을 먼저 확인하고 허용한 프로젝트의 origin만 돌려준다. */
export function assertSupabaseUrl(url, { allowLocalhost = false, allowedRefs = null } = {}) {
  let u;
  try { u = new URL(String(url)); } catch { throw new Error('SUPABASE_URL_INVALID'); }
  if (u.username || u.password) throw new Error('SUPABASE_URL_REJECTED: 주소에 자격 증명을 넣지 않는다');
  if (allowedRefs !== null && (!(Array.isArray(allowedRefs) || allowedRefs instanceof Set)
      || Array.from(allowedRefs).some(ref => typeof ref !== 'string' || !/^[a-z0-9-]{3,40}$/i.test(ref)))) {
    throw new Error('SUPABASE_URL_REJECTED: 허용되지 않은 Supabase 프로젝트 ref다');
  }
  const local = allowLocalhost === true && u.protocol === 'http:' && u.hostname === '127.0.0.1';
  if (!local && !(u.protocol === 'https:' && SUPABASE_HOST.test(u.hostname) && (u.port === '' || u.port === '443'))) {
    throw new Error(`SUPABASE_URL_REJECTED: ${u.protocol}//${u.hostname} — https://<ref>.supabase.co만 받는다`);
  }
  if (!local && allowedRefs !== null) {
    const ref = u.hostname.toLowerCase().slice(0, -'.supabase.co'.length);
    const refs = Array.isArray(allowedRefs) || allowedRefs instanceof Set ? Array.from(allowedRefs) : [];
    if (refs.includes('*') || !refs.some(value => typeof value === 'string' && value.toLowerCase() === ref)) {
      throw new Error('SUPABASE_URL_REJECTED: 허용되지 않은 Supabase 프로젝트 ref다');
    }
  }
  return u.origin;
}

const originOf = url => { try { return new URL(String(url)).origin; } catch { return null; } };

/** 자격 증명 찾기 — 키는 돌려주기만 하고 찍지 않는다. 없으면 null.
 *  키는 늘 같은 출처의 URL과 짝으로만 돌려준다. 환경변수 URL과 파일 URL의 origin이 다르면 키 없이 mismatch를 돌려준다 */
export function loadSupabaseConfig(env = process.env, { homeDir = os.homedir() } = {}) {
  const pairs = [[env.SYNK_SUPABASE_URL, env.SYNK_SUPABASE_SERVICE_ROLE_KEY], [env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY]];
  for (const [url, key] of pairs) if (url && key) return { url, key, from: 'env' };
  const envUrl = env.SYNK_SUPABASE_URL || env.SUPABASE_URL || null;
  const envKey = env.SYNK_SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || null;
  const file = path.join(homeDir, 'SYNK_보안', 'supabase-tier4-drain.json');
  let fileUrl = null; let fileKey = null;
  try {
    const j = readJsonSafeSync(file);
    if (j && typeof j === 'object') {
      fileUrl = j.url ?? j.supabaseUrl ?? j.SUPABASE_URL ?? null;
      fileKey = j.serviceRoleKey ?? j.service_role_key ?? j.SUPABASE_SERVICE_ROLE_KEY ?? j.key ?? null;
    }
  } catch { /* 없거나 읽지 못함 */ }
  if (fileUrl && fileKey) {
    // 환경변수가 URL만 따로 주면 같은 프로젝트일 때만 파일 키를 쓴다 — 다른 프로젝트로 키를 보내지 않는다
    if (envUrl && originOf(envUrl) !== originOf(fileUrl)) return { url: envUrl, key: null, from: 'env+file', mismatch: true };
    return { url: fileUrl, key: fileKey, from: 'file' };
  }
  // URL 없이 키만 있는 출처는 묶을 프로젝트가 없으니 키를 쓰지 않는다(main이 거부한다)
  if (envKey || fileKey) return { url: envUrl ?? fileUrl ?? null, key: null, from: 'partial' };
  return null;
}

const SALT_HEX = /^[0-9a-f]{64}$/i;
/** 익명 claim_secret에 섞는 로컬 비밀 솔트 — 사건 ID만으로 claim_secret을 역산하지 못하게 한다.
 *  env.SYNK_LEARNING_LOCAL_SALT → ~/SYNK_보안/원장솔트.key(32바이트 hex, 없으면 0600으로 만든다).
 *  시험 맥락(NODE_TEST_CONTEXT)에서 실제 홈을 가리키면 쓰지 않고 이 프로세스 고정 임시 솔트를 쓴다(같은 스풀 재시도도 같은 claim_secret).
 *  시험이 임시 홈을 따로 주면 그 홈의 솔트 파일을 정상으로 만들고 다시 쓴다. 처음 만들 때는 임시 파일에 다 쓴 뒤 링크로 원자 생성한다 */
export function resolveLocalSalt({ env = process.env, homeDir = os.homedir(), create = true } = {}) {
  const fromEnv = typeof env.SYNK_LEARNING_LOCAL_SALT === 'string' ? env.SYNK_LEARNING_LOCAL_SALT.trim() : '';
  if (fromEnv) {
    if (fromEnv.length < 32) throw new Error('LOCAL_SALT_TOO_SHORT');
    return fromEnv;
  }
  if ((env.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT) && homeDir === os.homedir()) return TEST_PROCESS_SALT;
  const file = path.join(homeDir, 'SYNK_보안', '원장솔트.key');
  const read = () => {
    const v = stripUtf8Bom(fs.readFileSync(file, 'utf8')).trim();
    if (!SALT_HEX.test(v)) throw new Error('LOCAL_SALT_INVALID');
    return v.toLowerCase();
  };
  try { return read(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!create) return randomBytes(32).toString('hex');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  createSaltFileAtomically(file);
  return read();
}

/** 솔트 파일을 원자적으로 만든다 — 다른 실행이 반쯤 쓴 빈 파일을 읽는 레이스가 없다. 이미 있으면(EEXIST) 그대로 둔다 */
function createSaltFileAtomically(file) {
  const content = `${randomBytes(32).toString('hex')}\n`;
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, content, { mode: 0o600, flag: 'wx' });
  try {
    try {
      fs.linkSync(tmp, file);
      return;
    } catch (e) {
      if (e.code === 'EEXIST') return;
      // 하드 링크를 못 거는 파일 시스템(일부 Windows 드라이브 · 네트워크 공유)만 wx 직접 쓰기로 대신한다
      if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EACCES'].includes(e.code)) throw e;
    }
    let fd;
    try { fd = fs.openSync(file, 'wx', 0o600); } catch (e) { if (e.code === 'EEXIST') return; throw e; }
    try {
      fs.writeSync(fd, content);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
    } catch (e) {
      if (fd !== undefined) try { fs.closeSync(fd); } catch { /* 이미 닫힘 */ }
      try { fs.unlinkSync(file); } catch { /* 이미 없음 */ }   // 불완전 파일을 남기지 않는다
      throw e;
    }
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* 이미 없음 */ }
  }
}

const bytes = value => Buffer.byteLength(JSON.stringify(value ?? null));
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = (value, name) => {
  if (typeof value !== 'string' || !UUID.test(value)) throw quarantine(`${name}가 UUID가 아니다`);
  return value.toLowerCase();
};

/** 시드와 로컬 비밀 솔트에서 자기 증명 익명 세션을 만든다 — 서버 규칙: session = 'anon_' || sha256(claim_secret)[0:32].
 *  솔트가 없으면 사건 ID만으로 claim_secret을 역산할 수 있으므로 받지 않는다 */
export function anonSessionOf(seed, salt) {
  if (typeof salt !== 'string' || salt.length < 32) throw new Error('LOCAL_SALT_REQUIRED');
  const claimSecret = sha256Hex(`claim:${salt}:${seed}`);
  return { p_anonymous_session_id: `anon_${sha256Hex(claimSecret).slice(0, 32)}`, p_claim_secret: claimSecret };
}

function traceCall(record, { engineSourceTag, taskSignature, stateSnapshot, candidateActions, chosenAction, executionLayer, provider }) {
  if (!BUSINESS_UNITS.has(record.businessUnit)) throw quarantine(`business_unit ${record.businessUnit}`);
  if (typeof taskSignature !== 'string' || !TASK_SIGNATURE.test(taskSignature)) throw quarantine('task_signature 형식');
  const state = { ...(engineSourceTag === undefined ? {} : { source: engineSourceTag }), ...(object(stateSnapshot) ? stateSnapshot : {}) };
  const candidates = Array.isArray(candidateActions) ? candidateActions : [];
  const layer = EXECUTION_LAYER_ALIAS[executionLayer] ?? executionLayer;
  if (!EXECUTION_LAYERS.has(layer)) throw quarantine(`execution_layer ${String(executionLayer).slice(0, 40)}`);
  if (typeof provider !== 'string' || !provider || provider.length > 120) throw quarantine('model_provider_id 형식');
  if (!object(chosenAction)) throw quarantine('chosen_action이 객체가 아니다');
  if (bytes(state) > 32_768 || bytes(candidates) > 32_768 || bytes(chosenAction) > 16_384) throw quarantine('trace 칸이 서버 크기 한도를 넘는다');
  return {
    rpc: 'system_ingest_internal_trace',
    args: {
      p_trace_id: uuid(record.trace_id, 'trace_id'), p_parent_trace_id: null,
      p_business_unit: record.businessUnit, p_engine_source: ENGINE_SOURCE, p_task_signature: taskSignature,
      p_state_snapshot: state, p_candidate_actions: candidates, p_chosen_action: chosenAction,
      p_propensity_score: 1, p_is_exploration: false, p_execution_layer: layer, p_model_provider_id: provider,
    },
  };
}

/** 스풀 한 줄 → 차례대로 부를 RPC 목록. 내부 기록과 완성된 RPC 인수에는 별도 솔트가 필요 없다. 받을 수 없는 줄은 IDEMPOTENCY_PAYLOAD_MISMATCH로 던져 격리한다 */
export function recordToRpcCalls(record) {
  if (!object(record)) throw quarantine('레코드가 객체가 아니다');
  if (record.rpcName !== undefined || record.rpcArgs !== undefined) {
    // 스크럽 확정은 검사기가 직접 호출한다. 스풀에 담긴 임의의 판정으로 검증을 건너뛸 수 없다.
    if (!ALLOWED_RPCS.has(record.rpcName) || record.rpcName === 'system_apply_scrub_verdict') throw quarantine(`RPC_NOT_ALLOWED ${String(record.rpcName).slice(0, 80)}`);
    if (!object(record.rpcArgs)) throw quarantine('rpcArgs가 객체가 아니다');
    return [{ rpc: record.rpcName, args: record.rpcArgs }];
  }
  if (typeof record.seed !== 'string' || !record.seed) throw quarantine('seed가 없다');
  // 예전 검수묶음이 AI 검수 통과(review_patch_resolved)를 taste_human_diff로 남긴 줄 — 사람 정답 원장이 아니라 결정 trace(L2) 한 건으로 바꾼다
  if (record.recordKind === 'taste_human_diff' && record.source === 'review_patch_resolved') {
    return [traceCall(record, {
      engineSourceTag: record.source, taskSignature: record.taskSignature, stateSnapshot: record.stateSnapshot,
      candidateActions: Array.isArray(record.candidateActions) && record.candidateActions.length > 0 ? record.candidateActions
        : (Array.isArray(record.rejectedAlternatives) ? record.rejectedAlternatives : []),
      chosenAction: object(record.chosenAction) ? record.chosenAction : record.humanFinalPayload,
      executionLayer: 'L2_SYSTEM2_LLM', provider: typeof record.provider === 'string' && record.provider ? record.provider : 'internal-review-capture',
    })];
  }
  if (record.recordKind === 'decision_trace') {
    // 사람이 고르지 않은 결정(AI 검수 통과 등) — trace 한 건만. human_diff로 보내 사람 정답 원장을 오염시키지 않는다
    return [traceCall(record, {
      engineSourceTag: record.source, taskSignature: record.taskSignature, stateSnapshot: record.stateSnapshot,
      candidateActions: record.candidateActions, chosenAction: record.chosenAction,
      executionLayer: record.executionLayer, provider: record.provider,
    })];
  }
  if (record.recordKind === 'taste_human_diff') {
    // 후보는 결정 당시 포집이 적은 실제 후보 식별자 — 없을 때(예전 줄)만 탈락안 그대로. 최종 응답 객체는 후보에 섞지 않는다
    // 후보 복원 순서: candidateActions → stateSnapshot.후보(예전 고르심 줄) → 고름 ∪ 탈락안 → 탈락안
    const rejected = Array.isArray(record.rejectedAlternatives) ? record.rejectedAlternatives : [];
    const candidateActions = Array.isArray(record.candidateActions) && record.candidateActions.length > 0 ? record.candidateActions
      : Array.isArray(record.stateSnapshot?.후보) && record.stateSnapshot.후보.length > 0 ? record.stateSnapshot.후보
        : Array.isArray(record.humanFinalPayload?.고름) ? [...new Set([...record.humanFinalPayload.고름, ...rejected])]
          : rejected;
    const trace = traceCall(record, {
      engineSourceTag: record.source, taskSignature: record.taskSignature, stateSnapshot: record.stateSnapshot,
      candidateActions, chosenAction: record.humanFinalPayload,
      executionLayer: 'L3_HUMAN', provider: 'internal-taste-capture',
    });
    if (!object(record.aiDraftPayload) || !object(record.humanFinalPayload)) throw quarantine('diff 칸이 객체가 아니다');
    const tags = Array.isArray(record.tags) ? record.tags.map(String) : [];
    if (tags.length > 32 || Buffer.byteLength(tags.join(','), 'utf8') > 4096) throw quarantine('tags 한도');
    let actorRole = record.actorRole;
    if (!Object.hasOwn(record, 'actorRole')) {
      actorRole = tags.includes('ai_judge_vote') && !tags.includes('owner_vote') ? 'REDTEAM_CRITIC' : 'FOUNDER_DIRECTOR';
    } else if (!INTERNAL_DIFF_ROLES.has(actorRole)) throw quarantine('actorRole 형식');
    return [trace, {
      rpc: 'system_ingest_internal_human_diff',
      args: {
        p_diff_id: uuid(record.diff_id, 'diff_id'), p_trace_id: trace.args.p_trace_id,
        p_actor_role: actorRole,
        p_ai_draft_payload: record.aiDraftPayload, p_human_final_payload: record.humanFinalPayload,
        p_rejected_alternatives: rejected, p_taste_or_error_tags: tags,
        p_verified_by_test: typeof record.verifiedByTest === 'boolean' ? record.verifiedByTest : true,
      },
    }];
  }
  if (record.recordKind === 'delayed_reward') {
    const horizon = record.rewardHorizon;
    if (!REWARD_HORIZONS.has(horizon)) throw quarantine(`UNSUPPORTED_REWARD_HORIZON ${String(horizon).slice(0, 40)}`);
    // c19는 p_raw_outcome_value IS NULL을 INVALID_DELAYED_REWARD_ARGS로 거절한다 — 14일 헛전송 대신 바로 격리한다
    const raw = record.rawOutcomeValue === null || record.rawOutcomeValue === undefined ? NaN : Number(record.rawOutcomeValue);
    if (!Number.isFinite(raw)) throw quarantine('rawOutcomeValue가 유한수가 아니다');
    const base = Number(record.baseUnhintedScore);
    const penalty = Number(record.penaltyScore ?? 0);
    if (![base, penalty].every(Number.isFinite) || base < 0 || base > 10 || penalty < 0 || penalty > 10) {
      throw quarantine('보상 값 범위');
    }
    const reward = traceId => ({
      rpc: 'system_ingest_delayed_reward',
      args: {
        p_reward_id: uuid(record.reward_id, 'reward_id'), p_trace_id: traceId, p_reward_horizon: horizon,
        p_raw_outcome_value: Math.max(-1000, Math.min(1_000_000, raw)), p_base_unhinted_score: base, p_penalty_score: penalty,
        p_applied_hint_weight: 0,
      },
    });
    // 기존 결정 trace에 잇는 보상 — 합성 부모를 만들지 않는다. 부모가 아직 없으면 서버가 TRACE_NOT_FOUND(또는 23503)를 주고 다음 주기에 다시 한다
    if (typeof record.traceSeed === 'string' && record.traceSeed && record.traceSeed !== record.seed) {
      return [reward(uuid(record.trace_id, 'trace_id'))];
    }
    // 기존 게시물과 시점은 유지하고 특징과 정답을 분리한다. 원시 점수는 보상 RPC로만 보낸다.
    const identity = { postKey: record.postKey ?? null, horizon };
    const trace = traceCall({ ...record, businessUnit: record.businessUnit ?? 'MARKETING' }, {
      engineSourceTag: record.source ?? 'post_perf', taskSignature: `marketing.post_perf.${horizon.toLowerCase()}`,
      stateSnapshot: { ...identity, ...postRewardFeatures(record.meta, record.postKey) },
      candidateActions: ['poor', 'fair', 'good'], chosenAction: { ...identity, verdict: delayedRewardVerdict(base, penalty) },
      executionLayer: 'L0_CODE', provider: 'internal-post-perf',
    });
    return [trace, reward(trace.args.p_trace_id)];
  }
  throw quarantine(`모르는 recordKind ${String(record.recordKind).slice(0, 40)}`);
}

// 읽기와 스크럽 확정은 항상 Edge에 직결한다. 전송 예외와 응답 본문은 호출자에게 노출하지 않는다.
async function tier4Edge({ url, key, rpc, args = {}, fetchImpl = globalThis.fetch, allowLocalhost = false,
  timeoutMs = TIMEOUT_MS, env = process.env, allowedRefs }) {
  const refs = resolveAllowedSupabaseRefs(env, { allowedRefs: allowedRefs ?? undefined });
  const origin = assertSupabaseUrl(url, { allowLocalhost, allowedRefs: refs });
  if (typeof key !== 'string' || !key || /\s/.test(key)) throw Error('SUPABASE_KEY_MISSING');
  const signal = AbortSignal.timeout(timeoutMs);
  const network = () => Object.assign(Error('TIER4_NETWORK'), { retryable: true });
  let res;
  try {
    res = await fetchImpl(`${origin}/functions/v1/tier4-drain/${rpc}`, {
      method: 'POST', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', apikey: key, Authorization: 'Bearer ' + key },
      body: JSON.stringify(args),
    });
  } catch { throw network(); }
  if (!res.ok) {
    cancelBody(res);
    const status = Number(res.status);
    throw Object.assign(Error('TIER4_HTTP_' + status), { retryable: status === 408 || status === 429 || status >= 500 });
  }
  const apply = rpc === 'system_apply_scrub_verdict';
  let body;
  try {
    if (typeof res.text === 'function') {
      const text = await res.text();
      body = apply && !text.trim() ? true : JSON.parse(text);
    } else body = await res.json();
  } catch (err) {
    if (signal.aborted || err instanceof TypeError) throw network();
    throw Error('TIER4_INVALID_RESPONSE');
  }
  if (body == null || body === false || body.ok === false || body.error || (body.rpc && body.rpc !== rpc))
    throw Error('TIER4_RPC_REJECTED');
  return body.data ?? body.result ?? body;
}

export async function callTier4ReadRpc(options) {
  if (!READ_RPCS.has(options?.rpc)) throw Error('RPC_NOT_ALLOWED');
  return tier4Edge(options);
}

/** RPC 한 번 — 성공이면 {ok:true}, 재시도면 {ok:false, retry:true}, 처분 코드면 그 코드를 실은 오류를 던진다.
 *  useEdge면 바로 Edge Function(tier4-drain)으로, 아니면 PostgREST로 보내고 406 PGRST106(engine 스키마 비공개)일 때만 Edge로 정확히 한 번 다시 보낸다.
 *  PGRST106은 함수를 실행하기 전에 거절한 응답이라 다시 보내도 두 번 적히지 않는다. 두 길의 응답은 똑같이 판정한다 */
export async function callRpc({ url, key, rpc, args, fetchImpl = globalThis.fetch, allowLocalhost = false,
  timeoutMs = TIMEOUT_MS, useEdge = false, onEdgeFallback, monotonicClock, env = process.env, allowedRefs }) {
  if (!ALLOWED_RPCS.has(rpc)) throw quarantine(`RPC_NOT_ALLOWED ${rpc}`);
  if (rpc === 'system_apply_scrub_verdict') {
    // 거절 여부는 tier4Edge가 응답 봉투를 벗기기 전에 판정한다.
    await tier4Edge({ url, key, rpc, args, fetchImpl, allowLocalhost, timeoutMs, env, allowedRefs });
    return { ok: true };
  }
  const origin = assertSupabaseUrl(url, { allowLocalhost, allowedRefs: refsFor(env, allowedRefs, fetchImpl) });
  const deadline = createDeadline(timeoutMs, monotonicClock);
  const networkFailure = { ok: false, retry: true, reason: 'NETWORK' };
  let res;
  let text = null;
  try {
    const bodyText = JSON.stringify(args);
    const post = edge => {
      const remainingMs = Math.ceil(deadline.remainingMs());
      if (remainingMs <= 0) throw new Error('TIMEOUT');
      return fetchImpl(edge ? `${origin}/functions/v1/tier4-drain/${rpc}` : `${origin}/rest/v1/rpc/${rpc}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(remainingMs),
        headers: {
          'Content-Type': 'application/json', Accept: 'application/json', ...(edge ? {} : { 'Accept-Profile': 'engine', 'Content-Profile': 'engine' }),
          apikey: key, Authorization: `Bearer ${key}`,
        },
        body: bodyText,
      });
    };
    res = await post(useEdge === true);
    if (deadline.expired()) { cancelBody(res); return networkFailure; }
    if (useEdge !== true && res.status === 406) {
      text = await readBodyLimited(res);
      if (deadline.expired()) return networkFailure;
      if (isSchemaNotExposed(text)) {
        onEdgeFallback?.();
        text = null;
        res = await post(true);
        if (deadline.expired()) { cancelBody(res); return networkFailure; }
      }
    }
  } catch {
    return networkFailure;
  }
  if (res.status >= 200 && res.status <= 204) return { ok: true };
  // 429 · 5xx는 본문에 무엇이 적혀 있든 처분하지 않고 다시 한다(본문을 읽기 전에 판정)
  if (res.status === 429 || res.status >= 500) {
    cancelBody(res);
    return { ok: false, retry: true, reason: `HTTP_${res.status}` };
  }
  text ??= await readBodyLimited(res);
  if (deadline.expired()) return networkFailure;
  let body = null;
  let jsonOk = false;
  try { body = JSON.parse(text); jsonOk = true; } catch { body = null; }
  if (!jsonOk || !body || typeof body !== 'object' || Array.isArray(body)) { jsonOk = false; body = {}; }
  const sqlstate = typeof body.code === 'string' ? body.code : '';
  // 처분(파기 · 보류 · 격리) 코드는 유효한 JSON 객체 본문 + PostgREST RAISE EXCEPTION(P0001) + message 맨 앞 정확한 코드일 때만 —
  // 평문 본문(「ACCOUNT_DELETED_WRITE_BLOCKED=false」 등) · details · hint · 제약 오류 속 사용자 문자열로 오판하지 않는다
  if (jsonOk && sqlstate === 'P0001' && typeof body.message === 'string') {
    const m = DISPOSITION_MESSAGE.exec(body.message);
    if (m && INTERNAL_QUARANTINE.has(m[1])) throw quarantine(m[1]);
    if (m) throw Object.assign(new Error(`${m[1]}: ${rpc}`), { code: m[1] });
  }
  // 외래 키 위반(부모 trace 미도착)은 일시 상태 — 다음 주기에 부모가 도착하면 들어간다
  if (sqlstate === '23503') return { ok: false, retry: true, reason: 'SQLSTATE_23503' };
  // 그 밖의 자료 · 제약 위반(22xxx · 23xxx)은 다시 보내도 받지 않는다 — 격리해 14일 동안 살펴볼 수 있게 둔다
  if (/^2[23][0-9A-Z]{3}$/.test(sqlstate)) throw quarantine(`SQLSTATE ${sqlstate} ${rpc}`);
  // TRACE_NOT_FOUND 같은 나머지는 남겨 두고 다음 주기에 다시
  return { ok: false, retry: true, reason: `HTTP_${res.status}` };
}

/** PostgREST가 engine 스키마를 열지 않았다는 응답 본문인지 — JSON의 code가 정확히 PGRST106일 때만 */
function isSchemaNotExposed(text) {
  try { return JSON.parse(text)?.code === 'PGRST106'; } catch { return false; }
}

function cancelBody(res) {
  try { const p = res.body?.cancel?.(); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* 무시 */ }
}

/** 응답 본문을 MAX_BODY 바이트까지만 읽고 나머지는 끊는다 — 거대한 오류 응답이 메모리를 채우지 않게 */
export async function readBodyLimited(res, limit = MAX_BODY) {
  try {
    const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
    if (reader) {
      const chunks = [];
      let size = 0;
      try {
        while (size < limit) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          chunks.push(chunk.subarray(0, limit - size));
          size += Math.min(chunk.length, limit - size);
        }
      } finally {
        try { await reader.cancel(); } catch { /* 이미 끝남 */ }
      }
      return Buffer.concat(chunks).toString('utf8');
    }
    if (typeof res.text === 'function') return String(await res.text()).slice(0, limit);
  } catch { /* 본문 없음 */ }
  return '';
}

/** 스풀 한 줄을 보내는 transport — drainSpoolSegments에 그대로 넘긴다. 한 번 Edge로 돌아서면 이 transport의 다음 RPC는 곧장 Edge로 간다 */
export function createTransport({ url, key, fetchImpl, allowLocalhost = false, timeoutMs, useEdge = false,
  monotonicClock, env = process.env, allowedRefs } = {}) {
  const refs = refsFor(env, allowedRefs, fetchImpl);
  assertSupabaseUrl(url, { allowLocalhost, allowedRefs: refs });
  if (typeof key !== 'string' || !key) throw new Error('SUPABASE_KEY_MISSING');
  let edgeActive = Boolean(useEdge);
  return async record => {
    const calls = recordToRpcCalls(record);
    for (const { rpc, args } of calls) {
      const result = await callRpc({
        url, key, rpc, args, fetchImpl, allowLocalhost, timeoutMs, monotonicClock, env, allowedRefs: refs,
        useEdge: edgeActive, onEdgeFallback: () => { edgeActive = true; },
      });
      if (!result.ok) return result;
    }
    return { ok: true };
  };
}

const switchOff = (env = process.env) => env.SYNK_AGENT_LOOP_V1 === 'off' || env.SYNK_TIER4_TRACE_V1 === 'off';
const SEGMENT = /^seg-\d+-\d+\.jsonl$/;

/** 스풀 자리 검사 — 없으면(ENOENT) 빈 스풀, 디렉터리가 아니거나 읽지 못하면 오류 코드를 돌려준다 */
export function spoolDirProblem(spoolDir) {
  const dir = path.resolve(spoolDir);
  let st;
  try { st = fs.statSync(dir); } catch (e) { return e.code === 'ENOENT' ? null : `SPOOL_UNREADABLE_${e.code ?? 'ERROR'}`; }
  if (!st.isDirectory()) return 'SPOOL_NOT_DIRECTORY';
  try { fs.readdirSync(dir); } catch (e) { return e.code === 'ENOENT' ? null : `SPOOL_UNREADABLE_${e.code ?? 'ERROR'}`; }
  return null;
}

/**
 * 보낼 조각 수 — 스풀 뿌리와 deferred/의 seg-*.jsonl. 폴더가 없으면 0으로 센다. 뿌리나 deferred/를 그 밖의 까닭(권한 · 입출력 · 폴더 아님)으로
 * 못 읽으면 null이다 — 셀 수 없는 스풀을 빈 스풀로 보고 조용히 건너뛰지 않게 한다(12-12 GPT GA12 · 카본 A4).
 */
export function pendingSegments(spoolDir) {
  let count = 0;
  for (const folder of ['', 'deferred']) {
    try { count += fs.readdirSync(path.join(path.resolve(spoolDir), folder)).filter(n => SEGMENT.test(n)).length; } catch (e) {
      if (e.code === 'ENOENT') continue;
      return null;
    }
  }
  return count;
}

/** 진단용으로만 보류 헤더를 제외한다. 실제 이동 시에는 스풀러가 원래 줄과 인덱스를 지킨다. */
export function parseSpoolForReport(text) {
  return parseJsonlLines(stripUtf8Bom(text).replace(/^(?:\r?\n)*\{"_spoolHold":[^\n]*/, ''));
}

// 백필과 드레인이 같은 대기 조각을 본다. 격리된 기록은 이미 보낸 보상으로 세지 않는다.
export function* pendingPostRewards(spoolDir) {
  for (const folder of ['', 'deferred']) {
    const dir = path.resolve(spoolDir, folder);
    assertNoSymlinkChain(path.parse(dir).root, dir);
    if (!fs.lstatSync(dir, { throwIfNoEntry: false })) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!SEGMENT.test(name)) continue;
      const file = path.join(dir, name);
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.nlink !== 1 || st.size > 64 * 1024 * 1024) throw Error('INVALID_SPOOL_SEGMENT');
      const text = fs.readFileSync(file, 'utf8');
      if (!text.includes('delayed_reward')) continue;
      const { items, corrupt } = parseSpoolForReport(text);
      if (corrupt.length) throw Error('INVALID_SPOOL_SEGMENT');
      for (const record of items) if (record?.recordKind === 'delayed_reward') yield record;
    }
  }
}

// 구형 드레인이 부모 기록에서 게시 특징을 누락할 수 있는지 확인한다.
function needsPostFeatureTransport(root) {
  try {
    for (const r of pendingPostRewards(root)) {
      const { platform, format, brand, lang, role } = postRewardFeatures(r.meta, r.postKey);
      if (format || r.meta?.category || brand || lang || role || ['rutube', 'telegram', 'vk', 'xiaohongshu'].includes(platform)) return true;
      // 구형은 플랫폼 전체 이름과 naver-blog: 접두어를 복원하지 못한다.
      const explicit = typeof r.meta?.platform === 'string' ? r.meta.platform.trim().toLowerCase() : '';
      if (platform && platform !== explicit && !/^(yt|ig|tt|th|fb|x|nv|blog|in):/i.test(r.postKey)) return true;
    }
    return false;
  } catch { return true; } // 읽기 오류는 잠금을 쥔 스풀러가 판정한다.
}

/** 드라이런 — 네트워크도 스풀 변경도 없이 변환만 검사하고 건수를 센다(quarantine/은 보내지 않으니 세지 않는다) */
export function dryRun({ spoolDir, env = process.env }) {
  if (switchOff(env) || switchOff()) return { ok: true, skipped: true, reason: 'switch_off' };
  const problem = spoolDirProblem(spoolDir);
  if (problem) return { ok: false, dryRun: true, reason: problem };
  const summary = { ok: true, dryRun: true, records: 0, rpcCalls: 0, wouldQuarantine: 0, unreadable: 0, byKind: {} };
  for (const folder of ['', 'deferred']) {
    const dir = path.join(path.resolve(spoolDir), folder);
    let names = [];
    try { names = fs.readdirSync(dir).filter(n => SEGMENT.test(n)); } catch (e) {
      if (e.code === 'ENOENT' || folder) continue;
      return { ok: false, dryRun: true, reason: `SPOOL_UNREADABLE_${e.code ?? 'ERROR'}` };
    }
    for (const name of names) {
      const file = path.join(dir, name);
      let text;
      try {
        const st = fs.lstatSync(file);
        if (!st.isFile()) continue;
        text = fs.readFileSync(file, 'utf8');
      } catch { summary.unreadable++; continue; }
      const { items, corrupt } = parseSpoolForReport(text);
      summary.unreadable += corrupt.length;
      for (const record of items) {
        summary.records++;
        const kind = record?.recordKind ?? (record?.rpcName ? 'rpc' : 'unknown');
        summary.byKind[kind] = (summary.byKind[kind] ?? 0) + 1;
        try { summary.rpcCalls += recordToRpcCalls(record).length; } catch { summary.wouldQuarantine++; }
      }
    }
  }
  return summary;
}

// 단건 RPC가 끝날 시간은 보장하되 전체 드레인은 최대 10분까지만 기다린다.
export function resolveNativeDrainTimeoutMs(budget = TIMEOUT_MS, env = {}, drainTimeoutMs) {
  const raw = drainTimeoutMs ?? env.SYNK_LEDGER_DRAIN_TIMEOUT_MS;
  const requested = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
  const timeout = Number.isFinite(requested) && requested > 0
    ? Math.max(10_000, budget + 5_000, Math.floor(requested))
    : Math.max(300_000, budget * 2 + 5_000);
  return Math.min(600_000, timeout);
}

/** 실제 드레인 — 스풀러의 잠금 · 처분 · 삭제를 그대로 쓴다 */
export async function drain({ spoolDir, url, key, fetchImpl, allowLocalhost = false, nowMs, timeoutMs, drainTimeoutMs,
  monotonicClock, env = process.env, allowedRefs } = {}) {
  if (switchOff(env) || switchOff()) return { ok: true, skipped: true, reason: 'switch_off' };
  if (spoolDir) {
    const problem = spoolDirProblem(spoolDir);
    if (problem) return { ok: false, reason: problem, sent: 0, dropped: 0, deferred: 0, quarantined: 0, expired: 0, retained: 0 };
  }
  const refs = refsFor(env, allowedRefs, fetchImpl);
  assertSupabaseUrl(url, { allowLocalhost, allowedRefs: refs });
  const transport = createTransport({ url, key, fetchImpl, allowLocalhost,
    timeoutMs, monotonicClock, env, allowedRefs: refs });
  const root = path.resolve(spoolDir ?? path.join(os.homedir(), 'SYNK_보안', '원장스풀'));
  const at = nowMs === undefined ? Date.now() : nowMs;
  const jsFallback = () => spooler.drainSpoolSegments({ spoolDir: root, transport, nowMs: at });
  // Injected JS transports and clocks must never be replaced by real HTTP.
  if ((fetchImpl && fetchImpl !== globalThis.fetch) || monotonicClock) return jsFallback();
  const nativeEnv = { ...process.env, ...env };
  const binDir = nativeBridge.defaultNativeBinDir({ env: nativeEnv });
  const nativeMode = nativeBridge.parseNativeMode(nativeEnv);
  if (nativeMode !== 'off') {
    const v2 = nativeBridge.verifyForCommand(undefined, binDir, 'ledger-drain-v2');
    if (!v2.available && needsPostFeatureTransport(root)) {
      if (nativeMode === 'require') {
        const code = 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE';
        throw Object.assign(new Error(`${code}: ${v2.reason}`), { code, reason: v2.reason });
      }
      return jsFallback();
    }
  }
  const budget = Math.max(0, Math.floor(Number(timeoutMs ?? TIMEOUT_MS) || 0));
  const nativeTimeoutMs = resolveNativeDrainTimeoutMs(budget, env, drainTimeoutMs);
  return nativeBridge.nativeResult(await nativeBridge.runNativeCommand({
    cmd: 'ledger-drain', workspaceRoot: root, env: nativeEnv, binDir, jsFallback,
    timeoutMs: nativeTimeoutMs,
    payload: { url, key, nowMs: at, timeoutMs: budget, allowLocalhost: allowLocalhost === true,
      allowedRefs: Array.from(refs ?? DEFAULT_ALLOWED_SUPABASE_REFS) },
  }));
}

// 오류에 찍어도 되는 모양 — 값 · 등호 없는 순수 플래그 이름만. 위치 인자나 --key=값은 서비스 키일 수 있으니 한 글자도 찍지 않는다
const SAFE_FLAG = /^--[A-Za-z0-9가-힣_-]{1,30}$/;
function describeUnknownArg(a) {
  return typeof a === 'string' && SAFE_FLAG.test(a) ? `모르는 선택: ${a}` : '모르는 선택 또는 위치 인자(비노출)';
}

function parseArgs(argv) {
  const o = { dryRun: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--드라이런') o.dryRun = true;
    else if (a === '--json') o.json = true;
    else if (a === '--스풀' || a === '--url') {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
      o[a === '--스풀' ? 'spoolDir' : 'url'] = v;
    } else throw new Error(describeUnknownArg(a));
  }
  return o;
}

// Only retry a lock collision. Read the current files on each attempt, never
// replay an in-memory request or turn network errors into an immediate retry.
export async function withBusyRetry(run, { pause = ms => new Promise(resolve => setTimeout(resolve, ms)),
  time = () => performance.now() } = {}) {
  const start = time();
  const saved = { sent: 0, dropped: 0, expired: 0, quarantined: 0, deferred: 0, retained: 0 };
  for (let attempt = 0; ; attempt++) {
    let result;
    try { result = await run(); }
    catch (err) {
      if (err?.code !== 'SPOOL_BUSY') throw err;
      result = { sent: 0, dropped: 0, expired: 0, quarantined: 0, deferred: 0, retained: 0, ok: false, reason: 'SPOOL_BUSY' };
    }
    // 네이티브 응답은 잠금 전에 전송을 마쳤는지 보장하지 않는다. 이미 보낸 요청은 되풀이하지 않는다.
    if (result.ok || result.engine === 'rust' || result.reason !== 'SPOOL_BUSY' || result.deferred || result.retained ||
        attempt >= 2 || time() - start >= 30000) {
      if (!attempt) return result;
      const combined = { ...result, busyRetries: attempt };
      for (const key of Object.keys(saved)) combined[key] = saved[key] + (result[key] ?? 0);
      return combined;
    }
    for (const key of Object.keys(saved)) saved[key] += result[key] ?? 0;
    await pause(attempt === 0 ? 250 : 1000);
  }
}

// 입력 파일별 짧은 재시도 이후에도 다른 생산자가 잠금을 쥐고 있으면
// 전송 전에 아직 남은 파일을 다시 확인한다. 복구가 끝난 파일은 목록에서 사라진다.
export async function recoverBeforeDrain(spoolDir) {
  let restored = 0;
  const attempt = await withBusyRetry(async () => {
    const recovery = await spooler.recoverAppends({ spoolDir, validRecord: recoverableTrace, limit: 8 - restored });
    restored += recovery.restored;
    return recovery.busy ? { ok: false, reason: 'SPOOL_BUSY', recovery } : { ok: true, recovery };
  });
  return { ...attempt.recovery, restored, ...(attempt.busyRetries ? { busyRetries: attempt.busyRetries } : {}) };
}

export function recoverableTrace(record) {
  if (record?.schema !== 'synk-learning-capture/v1' || record.recordKind !== 'decision_trace' ||
      Object.hasOwn(record,'rpcName') || Object.hasOwn(record,'rpcArgs') || Object.hasOwn(record, '_spoolHold') ||
      typeof record.source !== 'string' || !record.source.trim() || record.source === 'unknown' ||
      typeof record.seed !== 'string' || !record.seed.trim() ||
      record.trace_id !== deterministicUuid('trace:' + record.seed)) return false;
  const calls = recordToRpcCalls(record);
  return calls.length === 1 && calls[0].rpc === 'system_ingest_internal_trace' &&
    calls[0].args.p_trace_id === record.trace_id.toLowerCase();
}

export async function main(argv = process.argv.slice(2), { env = process.env, homeDir = os.homedir(),
  log = console.log, err = console.error, fetchImpl, allowedRefs, monotonicClock, timeoutMs } = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) { err(`받지 않음: ${e.message}`); return 1; }
  // 스풀 자리는 고유학습포집.js와 같은 규칙 — --스풀 → SYNK_LEARNING_SPOOL_DIR → ~/SYNK_보안/원장스풀
  const spoolDir = path.resolve(o.spoolDir ?? (env.SYNK_LEARNING_SPOOL_DIR || path.join(homeDir, 'SYNK_보안', '원장스풀')));
  const print = (r, text) => log(o.json ? JSON.stringify(r) : text);
  // 스위치가 꺼져 있으면 자격 증명이 없어도 조용히 끝낸다
  if (switchOff(env) || switchOff()) { print({ ok: true, skipped: true, reason: 'switch_off' }, '건너뜀(스위치 꺼짐)'); return 0; }
  if (o.dryRun) {
    const r = dryRun({ spoolDir, env });
    if (!r.ok) { print(r, `받지 않음: ${r.reason}`); return 1; }
    print(r, r.skipped ? '건너뜀(스위치 꺼짐)' : `드라이런: 줄 ${r.records} · 보낼 RPC ${r.rpcCalls} · 격리될 줄 ${r.wouldQuarantine} · 읽지 못한 줄 ${r.unreadable}`);
    return 0;
  }
  // 정기 작업(매시 55분)은 보낼 것이 없거나 자격이 없으면 조용히 0으로 건너뛴다(12-12 — 자격이 없는 PC에서 매시간 종료 1로 끝나
  // 예약 결과가 늘 실패로 보였다). 스풀이 남았는데 자격이 없으면 그 수만 알린다(아침 점검이 본다). 자격 값은 저장소에 두지 않는다.
  // --url을 손으로 준 실행은 지금처럼 주소부터 검사해 틀리면 1로 끝낸다(건너뛰기는 정기 작업 꼴인 --url 없는 실행만).
  const pending = spoolDirProblem(spoolDir) ? null : pendingSegments(spoolDir);
  const pendingAppends = pending !== null && !o.url ? spooler.pendingAppends(spoolDir).length : 0;
  if (pending === 0 && !o.url && !pendingAppends) { print({ ok: true, skipped: true, reason: 'empty_spool', pending: 0 }, '건너뜀(보낼 스풀 없음)'); return 0; }
  const config = loadSupabaseConfig(env, { homeDir });
  if (config?.mismatch) { err('받지 않음: URL_KEY_ORIGIN_MISMATCH — 서비스 키와 같은 출처의 Supabase 주소가 아니다'); return 1; }
  if (pending !== null && !o.url && !(config?.url && config?.key)) {
    print({ ok: true, skipped: true, reason: 'no_credentials', pending, ...(pendingAppends ? { pendingAppends } : {}) }, `건너뜀(자격 없음 — 보낼 스풀 조각 ${pending}개가 남아 있다)${pendingAppends ? ' 임시 파일 ' + pendingAppends + '개 확인 대기' : ''}`);
    return 0;
  }
  if (o.url && config?.key) {
    // --url이 설정의 프로젝트와 다르면 그 키를 남의 프로젝트로 보내지 않는다
    let a; let b;
    try { a = assertSupabaseUrl(o.url); } catch (e) { err(`받지 않음: ${e.message}`); return 1; }
    try { b = config.url ? assertSupabaseUrl(config.url) : null; } catch { b = null; }
    if (!b || a !== b) { err('받지 않음: URL_KEY_ORIGIN_MISMATCH — --url이 서비스 키의 프로젝트와 다르다'); return 1; }
  }
  const url = o.url ?? config?.url;
  if (!url || !config?.key) { err('받지 않음: Supabase 주소나 서비스 키가 없다(SYNK_SUPABASE_URL · SYNK_SUPABASE_SERVICE_ROLE_KEY 또는 ~/SYNK_보안/supabase-tier4-drain.json)'); return 1; }
  let refs;
  try {
    refs = refsFor(env, allowedRefs, fetchImpl);
    assertSupabaseUrl(url, { allowedRefs: refs });
  } catch (e) { err(`받지 않음: ${e.message}`); return 1; }
  const recovery = await recoverBeforeDrain(spoolDir);
  if (recovery.busy) {
    const remaining = spooler.pendingAppends(spoolDir).length;
    print({ ok:false, reason:'SPOOL_BUSY', stage:'recovery', recovery, pendingAppends:remaining,
      sent:0, dropped:0, deferred:0, quarantined:0, expired:0, retained:0 },
      '복구 잠금 대기 한도 도달. 임시 파일 ' + remaining + '개를 보존하고 전송 전에 멈췄습니다.');
    return 1;
  }
  const r = await withBusyRetry(() => drain({ spoolDir, url, key: config.key, fetchImpl, env, allowedRefs: refs, monotonicClock, timeoutMs }));
  if (recovery.restored || recovery.incomplete) r.recovery = recovery;
  if (recovery.incomplete > (recovery.manualReview ?? 0) && r.ok) { r.ok = false; r.reason = 'SPOOL_RECOVERY_INCOMPLETE'; }
  print(r, r.skipped ? '건너뜀(스위치 꺼짐)'
    : `드레인 ${r.ok ? '끝' : `일부 실패(${r.reason})`}: 보냄 ${r.sent} · 파기 ${r.dropped} · 보류 ${r.deferred} · 격리 ${r.quarantined} · 만료 ${r.expired} · 남김 ${r.retained}${recovery.incomplete ? ' · 확인 대기 ' + recovery.incomplete + ' ' + JSON.stringify(recovery.issues) : ''}`);
  return r.ok ? 0 : 1;
}

const isDirectRun = import.meta.main === true ||
  (Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (isDirectRun) {
  try { process.exitCode = await main(); }
  catch (e) { console.error(`원장드레인 실패: ${e?.message ?? e}`); process.exitCode = 1; }
  // PC 수집기는 서버 설치 묶음에 없다. Windows CLI에서만 같은 폴더의 모듈을 찾는다.
  if (process.platform === 'win32' && !process.argv.includes('--드라이런') && !process.env.NODE_TEST_CONTEXT) {
    try {
      const { collectPcWalEvidence } = await import(new URL('./폴백관측집계.mjs', import.meta.url));
      await collectPcWalEvidence();
    } catch { /* 다음 예약에서 다시 수집한다. */ }
  }
}
