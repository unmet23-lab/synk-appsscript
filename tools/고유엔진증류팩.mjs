#!/usr/bin/env node
// 고유 엔진 증류 팩(SYNK Refinery, 2026-12-10) — 마스터 설계 4-2절 · 4-3절 · 7-4절 Stage 5.
//
// 4대 고유 엔진(SYNK-Taste-1 · SYNK-Fluency-1 · SYNK-Motif-Policy-1 · SYNK-Guard-1)의 추출 배치를 스테이징하고 검증한다. 학습 자체는 하지 않는다.
//   불변식 1 Weight-Memory Separation: 자유 대화 · 모티프 개인 메모 · 상담 원문 칸이 든 표본은 모두 뺀다. 부모와 자식 행 양쪽 모두
//     (active · learningEnabled 또는 SYSTEM_INTERNAL) · SCRUBBED_VERIFIED · trainingEligibleAfterMs ≤ 지금이어야 하고, 외부 모델 궤적은
//     distillationAllowed === true여야 한다. 로컬 추출 번들에는 expiresAtMs = 지금 + 24시간을 박아 두고 지나면 지운다.
//   불변식 2 External Ground-Truth Anchor: 자기 모델 예측(source = self_prediction)은 정답원으로 쓰지 않는다.
//   불변식 3 Clipped SNIPS: 지지 구간(propensity ≥ 0.05) 안에서 N_eff = (Σw)²/Σw² ≥ 100 · snipsLift > 0 · snipsLowerCi > 0이어야 승격 후보다.
//     카나리 드레인(N ≥ 200 · 오류율 ≤ 2.0% · 최근 5건 연속 실패 없음 · 비행 중 0건) 승격 판정과, 졸업 뒤 실시간 서킷브레이커
//     (최근 200건 오류 ≥ 10 · 연속 실패 ≥ 5 · 7일 보상 평균 15% 하락 · 골든셋 일치율 < 0.97 · 고위험 FN 증가)를 둔다.
//     모티프가 강등되면 외부 API 없는 로컬 L0 rule_only로 돌아간다.
//
//   node tools/고유엔진증류팩.mjs 스테이징 --엔진 <id> --입력 <표본.json> [--출력 <폴더>] [--약관결정원장 <결정.json>] [--json]
//   node tools/고유엔진증류팩.mjs 청소 [--출력 <폴더>]          24시간 지난 로컬 추출 번들을 지운다
//   node tools/고유엔진증류팩.mjs snips --입력 <표본.json> [--json]
// 끝 코드: 0 됨 · 3 관문 미달(빈 배치 · SNIPS 미달) · 2 쓰는 법 · 1 오류.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createInterface } from 'node:readline';
import { runNativeCommandSync, nativeResult } from './lib/cortex-native-bridge.mjs';
import exact from './lib/cortex-json.cjs';
import { fileURLToPath } from 'node:url';
import { readJsonSafeSync, writeFileAtomicSync } from './lib/cortex-common.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

export const ENGINES = Object.freeze(['SYNK-Taste-1', 'SYNK-Fluency-1', 'SYNK-Motif-Policy-1', 'SYNK-Guard-1']);
export const BUNDLE_TTL_MS = 24 * 3600_000;
export const MIN_PROPENSITY = 0.05;
export const MIN_EFFECTIVE_SAMPLES = 100;
export const MIN_BOOTSTRAP = 200; // GC4 — 승격 판정에 쓰는 부트스트랩 최소 반복 수
export const CANARY_MIN_OBS = 200;
export const BREAKER_WINDOW = 200;
export const BREAKER_WINDOW_ERRORS = 10;
export const BREAKER_CONSECUTIVE = 5;
export const GOLDEN_MIN_AGREEMENT = 0.97;
export const GOLDEN_MAX_FN_RATE = 0.02;
// 정답원으로 받는 출처 — 그 밖(self_prediction · 모름)은 Fail-Closed로 뺀다
export const GROUND_TRUTH_SOURCES = Object.freeze(['human_verified', 'delayed_reward', 'physical_delayed_reward', 'internal_rule', 'teacher_consensus', 'external_model', 'synthetic_golden']);
// 순수 자체 · 사람 확정 원천 — 이 밖의 정답원(외부 모델 · 교사 합의 · 합성 골든 등 프론티어 흡수 궤적)은 모두 distillationAllowed === true여야 한다
export const SELF_SOURCES = Object.freeze(['human_verified', 'delayed_reward', 'physical_delayed_reward', 'internal_rule']);
// GB12 · GA11 — 약관 결정 레코드 정본 목록(공급자 · 모델 · 판본 · 역증류 허용). 비어 있으면 외부 궤적은 모두 뺀다(옵션 verifiedLicenseSources로 주입)
export const VERIFIED_LICENSE_SOURCES = Object.freeze([]);
// GB11 — 행 scope 정본 enum(마스터 설계 DDL)
export const ROW_SCOPES = Object.freeze(['USER_SESSION', 'ANON_SESSION', 'SYSTEM_INTERNAL']);
export const FREE_TEXT_FIELDS = Object.freeze([
  'freeConversation', 'free_conversation', 'conversationText', 'motifPrivateMemo', 'motif_private_memo', 'privateMemo', 'counselingText', 'counseling_text',
  'rawText', 'raw_text', 'rawConversation', 'raw_conversation', 'transcript', 'memo',
  '자유대화', '대화원문', '개인메모', '모티프메모', '상담원문', '원문', '메모',
]);
const FREE_TEXT_LOWER = new Set(FREE_TEXT_FIELDS.map((k) => k.toLowerCase()));
// 증류팩이 만든 로컬 번들만 청소한다 — 파일 이름 접두사 + 스키마 + 만료 시각이 모두 맞아야 지운다
export const BUNDLE_SCHEMA = 'synk-sovereign-extraction-batch/v1';
export const BUNDLE_MARKER = 'synk-distill-bundle/v1';
export const BUNDLE_PREFIX = 'distill-bundle-';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// GD1 — 번들에 옮겨 쓸 수 있는 비원문 칸(화이트리스트). 이 밖의 칸에 값이 있으면 표본째 뺀다.
export const SAMPLE_KEYS = Object.freeze(['id', 'sampleId', 'sample_id', 'traceId', 'trace_id', 'engine', 'parent', 'child', 'children', 'label', 'reward', 'propensity', 'targetProb', 'createdAtMs']);
export const ROW_KEYS = Object.freeze(['id', 'rowId', 'traceId', 'trace_id', 'scope', 'accountStatus', 'learningEnabled', 'privacyScrubStatus', 'trainingEligibleAfterMs', 'source', 'sourceModel', 'sourceProvider', 'sourceVersion', 'distillationAllowed', 'label', 'reward', 'createdAtMs']);
// GA41 — 허용 칸도 값의 자료형 · 길이를 본다(배열 · 객체 · 장문 원문이 허용 칸 이름으로 번들에 실려 나가지 않게)
const shortStr = (v) => typeof v === 'string' && v.length <= 256 && !/\r|\n/.test(v);
const ID_KEYS = new Set(['id', 'sampleId', 'sample_id', 'traceId', 'trace_id', 'rowId', 'parentId', 'childId', 'sourceModel', 'sourceProvider', 'sourceVersion']);
const STR_KEYS = new Set(['engine', 'privacyScrubStatus', 'source']);
const PII_TOKEN = /[^\s@]+@[^\s@]+|(?<![A-Za-z0-9])(?:(?:(?:\+?82[-.\s]?0?)|0)\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}|1[568]\d{2}[-.\s]?\d{4}|\d{6}-[1-4]\d{6})(?![A-Za-z0-9])/;
const noPii = (v) => typeof v !== 'string' || !PII_TOKEN.test(v);
// GA12 · GA40 — 숫자 ID도 문자열로 바꿔 전화번호 검사를 거친다(15881234 · JSON 숫자는 앞자리 0이 빠지므로 0을 붙인 꼴도 본다)
const idToken = (v) => (typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(v) && noPii(v)) || (Number.isInteger(v) && noPii(String(v)) && noPii(`0${v}`));
const NUM_KEYS = new Set(['reward', 'propensity', 'targetProb', 'createdAtMs', 'trainingEligibleAfterMs']);
const BOOL_KEYS = new Set(['learningEnabled', 'distillationAllowed']);
// GD3 — 라벨은 짧은 식별 토큰 · 유한 숫자 · 불리언만(공백 섞인 자유 문장 · 상담문이 라벨로 실려 나가지 않게)
const isLabel = (v) => (typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(v) && noPii(v)) || (isNum(v) && (!Number.isInteger(v) || (noPii(String(v)) && noPii(`0${v}`)))) || typeof v === 'boolean';
/** 허용 칸의 값이 자료형 · 길이 규칙을 어기는 키 목록. */
export function invalidFieldTypes(o, allowed) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return [];
  const internal = o.scope === 'SYSTEM_INTERNAL';
  const bad = [];
  for (const k of allowed) {
    const v = o[k];
    if (v === undefined) continue;
    let ok = true;
    if (ID_KEYS.has(k)) ok = idToken(v);
    else if (k === 'scope') ok = ROW_SCOPES.includes(v);
    else if (k === 'accountStatus') ok = v === 'active' || (internal && (v === null || v === 'system'));
    else if (STR_KEYS.has(k)) ok = shortStr(v) && noPii(v);
    else if (k === 'label') ok = isLabel(v);
    else if (NUM_KEYS.has(k)) ok = isNum(v) || (k === 'trainingEligibleAfterMs' && internal && v === null);
    else if (BOOL_KEYS.has(k)) ok = typeof v === 'boolean';
    if (!ok) bad.push(k);
  }
  return bad;
}
const unknownKeys = (o, allowed) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).filter((k) => !allowed.includes(k) && nonEmpty(o[k])) : []);
const pick = (o, allowed) => Object.fromEntries(allowed.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
/** 적격 표본에서 허용 칸만 옮긴다 — 원본 객체의 알 수 없는 칸(messages 등)을 번들에 복사하지 않는다. */
export function projectSample(s) {
  const out = pick(s, SAMPLE_KEYS.filter((k) => !['parent', 'child', 'children'].includes(k)));
  out.parent = pick(s.parent, ROW_KEYS);
  if (s.child !== undefined) out.child = pick(s.child, ROW_KEYS);
  if (Array.isArray(s.children)) out.children = s.children.map((c) => pick(c, ROW_KEYS));
  for (const o of [out.parent, out.child, ...(out.children || [])]) if (o && SELF_SOURCES.includes(o.source)) { delete o.sourceModel; delete o.sourceProvider; delete o.sourceVersion; }
  return out;
}

/**
 * GA11 · GA41 — 외부 궤적은 약관 결정 레코드 { provider, model, version, license_and_tos_verified, distillation_allowed }가
 * 행의 공급자(sourceProvider) · 모델(sourceModel) · 판본(sourceVersion)과 셋 다 비지 않은 값으로 정확히 맞고 역증류 허용일 때만 받는다.
 * 이름만 적힌 문자열 목록은 결정이 아니다. 같은 셋에 거절 결정이 하나라도 있으면 거절이 이긴다.
 */
export function licenseAllows(row, sources = VERIFIED_LICENSE_SOURCES) {
  const list = Array.isArray(sources) ? sources : sources && typeof sources === 'object' ? (sources.decisions ?? sources.records ?? []) : [];
  const tok = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const want = row && typeof row === 'object' ? [tok(row.sourceProvider), tok(row.sourceModel), tok(row.sourceVersion)] : [null];
  if (!Array.isArray(list) || want.some((v) => v === null)) return false;
  const recs = list.filter((x) => x && typeof x === 'object' && !Array.isArray(x)).map((x) => ({
    key: [tok(x.provider ?? x.candidate_provider_id), tok(x.model ?? x.candidate_name ?? x.sourceModel), tok(x.version ?? x.candidate_version)],
    allow: (x.license_and_tos_verified ?? x.licenseAndTosVerified) === true && (x.distillation_allowed ?? x.distillationAllowed) === true,
  })).filter((r) => r.key.every((v, i) => v !== null && v === want[i]));
  return recs.length > 0 && recs.every((r) => r.allow);
}

function nonEmpty(v) {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** 행 하나의 결격 사유(빈 배열이면 적격). GD2 — 사유에는 입력 값 · 입력이 정한 칸 이름을 옮기지 않고 고정 문구만 쓴다. */
export function rowIneligibility(row, nowMs, { verifiedLicenseSources = VERIFIED_LICENSE_SOURCES } = {}) {
  const r = [];
  if (!row || typeof row !== 'object') return ['행이 없다'];
  const ft = FREE_TEXT_FIELDS.filter((k) => nonEmpty(row[k]));
  if (ft.length) r.push(`자유 대화 · 개인 메모 원문 칸(${ft.join(', ')})`);
  const badTypes = invalidFieldTypes(row, ROW_KEYS);
  if (badTypes.length) r.push(`허용 필드의 자료형 · 길이 위반(${badTypes.join(', ')})`);
  const internal = row.scope === 'SYSTEM_INTERNAL';
  if (!internal && !(row.accountStatus === 'active' && row.learningEnabled === true)) r.push('학습 동의 회원(active · learningEnabled)이 아니다');
  if (row.privacyScrubStatus !== 'SCRUBBED_VERIFIED') r.push('스크럽 미검증(privacyScrubStatus)');
  // 학습 유예 시각은 유한한 양수 number여야 한다(null · '' · '0' · true는 Number()로 0이 되어 통과하던 길을 막는다).
  // 비개인 SYSTEM_INTERNAL 행만 칸이 아예 없을 때(undefined · null) 예외로 둔다.
  const after = row.trainingEligibleAfterMs;
  const missingOk = internal && (after === undefined || after === null);
  if (!missingOk && !(isNum(after) && after > 0 && after <= nowMs)) r.push('학습 유예가 끝나지 않았거나 시각이 없다(trainingEligibleAfterMs)');
  if (row.source === 'self_prediction') r.push('자기 모델 예측은 정답원이 아니다(External Ground-Truth Anchor)');
  else if (!GROUND_TRUTH_SOURCES.includes(row.source)) r.push('정답원 출처를 모른다(source)');
  // GC2 — 외부 출처가 적힌 자체 원천 행도 약관 결정 확인
  const extTagged = ['sourceProvider', 'sourceModel', 'sourceVersion'].some((k) => nonEmpty(row[k])) || row.distillationAllowed === false;
  if (GROUND_TRUTH_SOURCES.includes(row.source) && (!SELF_SOURCES.includes(row.source) || extTagged)
    && (row.distillationAllowed !== true || !licenseAllows(row, verifiedLicenseSources))) {
    r.push('자체 원천이 아닌 궤적인데 약관 검증 원천 모델의 역증류 허용이 확인되지 않았다');
  }
  return r;
}

/** 표본 전체(최상위 · 중첩 객체 · 배열)에서 원문 칸 경로를 모두 찾는다. */
export function findFreeTextPaths(value, at = '', out = [], seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return out;
  seen.add(value);
  if (Array.isArray(value)) { value.forEach((v, i) => findFreeTextPaths(v, `${at}[${i}]`, out, seen)); return out; }
  for (const [k, v] of Object.entries(value)) {
    const here = at ? `${at}.${k}` : k;
    if (FREE_TEXT_LOWER.has(k.toLowerCase()) && nonEmpty(v)) out.push(here);
    findFreeTextPaths(v, here, out, seen);
  }
  return out;
}

/** 표본 { parent, child · children } — 부모와 모든 자식(child와 children이 함께 있으면 둘 다)이 적격이고, 표본 어디에도 원문 칸이 없어야 한다. */
export function sampleIneligibility(sample, nowMs, opts = {}) {
  if (!sample || typeof sample !== 'object' || Array.isArray(sample) || !sample.parent) return ['부모 행이 없다'];
  const out = [];
  if (findFreeTextPaths(sample).length) out.push('표본에 자유 대화 · 개인 메모 · 원문 칸');
  if (unknownKeys(sample, SAMPLE_KEYS).length) out.push('표본에 허용 스키마 밖 칸');
  if (sample.label !== undefined && !isLabel(sample.label)) out.push('INVALID_TOP_LEVEL_LABEL');
  const badTypes = invalidFieldTypes(sample, SAMPLE_KEYS.filter((k) => !['parent', 'child', 'children'].includes(k)));
  if (badTypes.length) out.push(`표본: 허용 필드의 자료형 · 길이 위반(${badTypes.join(', ')})`);
  if (sample.children !== undefined && !Array.isArray(sample.children)) out.push('children이 배열이 아니다(검증할 수 없는 자식)');
  const children = [...(Array.isArray(sample.children) ? sample.children : []), ...(sample.child !== undefined ? [sample.child] : [])];
  if (!children.length) return [...out, '자식 행이 없다'];
  for (const x of rowIneligibility(sample.parent, nowMs, opts)) out.push(`부모: ${x}`);
  children.forEach((c, i) => { for (const x of rowIneligibility(c, nowMs, opts)) out.push(`자식${children.length > 1 ? ` ${i + 1}` : ''}: ${x}`); });
  for (const [lab, r] of [['부모', sample.parent], ...children.map((c, i) => [`자식 ${i + 1}`, c])]) {
    if (unknownKeys(r, ROW_KEYS).length) out.push(`${lab}: 허용 스키마 밖 칸`);
  }
  return out;
}

/** 추출 배치 스테이징. */
export function stageExtractionBatch({ engine, samples, nowMs = Date.now(), batchId = null, verifiedLicenseSources = VERIFIED_LICENSE_SOURCES } = {}) {
  if (!ENGINES.includes(engine)) throw Object.assign(new Error(`UNKNOWN_SOVEREIGN_ENGINE: ${engine}`), { code: 'UNKNOWN_SOVEREIGN_ENGINE' });
  const included = [];
  const excluded = [];
  (samples || []).forEach((s, i) => {
    const why = sampleIneligibility(s, nowMs, { verifiedLicenseSources });
    if (s && s.engine !== undefined && s.engine !== engine) why.push('ENGINE_MISMATCH'); // GD14
    if (why.length) excluded.push({ index: i, reasons: why });
    else included.push(projectSample(s));
  });
  const id = batchId || `${engine}-${new Date(nowMs).toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(4).toString('hex')}`;
  return {
    schema: BUNDLE_SCHEMA, bundle_marker: BUNDLE_MARKER, batch_id: id, engine, createdAtMs: nowMs, expiresAtMs: nowMs + BUNDLE_TTL_MS,
    included, excluded, stats: { total: (samples || []).length, included: included.length, excluded: excluded.length },
  };
}

/** 증류팩이 만든 번들인가 — 스키마(또는 표식)와 유한한 expiresAtMs가 있어야 한다. */
export const isOwnBundle = (b) => !!b && typeof b === 'object' && !Array.isArray(b)
  && (b.schema === BUNDLE_SCHEMA || b.schema === BUNDLE_MARKER || b.bundle_marker === BUNDLE_MARKER) && isNum(b.expiresAtMs);
export const isBundleExpired = (bundle, nowMs = Date.now()) => isOwnBundle(bundle) && bundle.expiresAtMs <= nowMs;
export const bundleFileName = (batchId) => `${BUNDLE_PREFIX}${String(batchId).replace(/[^\w.-]+/g, '_')}.json`;
export const PART_PREFIX = '.tmp-distill-';
const PART_STALE_MS = 3600_000;
const PART_NAME = /^\.tmp-distill-[1-9]\d*-[0-9a-f]{8}\.part$/;
// GC3 — 번들 게시와 만료 청소를 폴더 잠금으로 직렬화
const { OS잠금 } = (await import('node:module')).createRequire(import.meta.url)('./lib/OS잠금.js');
// GA15 — 공개 함수(writeBundleAtomic · purgeExpiredBundles)도 이 잠금을 스스로 잡는다(외부 모듈이 직접 불러도 판정 · 삭제와 원자 교체가 겹치지 않는다).
// 재진입은 받지 않는다 — 이미 쥔 잠금 안에서 다시 부르면 BUNDLE_DIR_BUSY(같은 프로세스의 다른 경로도 막는다)
export function withBundleDirLock(dir, fn, waitMs = 10_000) {
  fs.mkdirSync(dir, { recursive: true });
  const h = OS잠금(path.join(dir, '.distill-bundles.oslock.sqlite'), { 기다림ms: waitMs });
  if (h.busy) throw Object.assign(new Error('BUNDLE_DIR_BUSY'), { code: 'BUNDLE_DIR_BUSY' });
  try { return fn(); } finally { h.풀기(); }
}
const gone = (fn) => { try { return fn(); } catch (e) { if (e && e.code === 'ENOENT') return undefined; throw e; } };

/** GD2 — 같은 폴더 임시 파일에 다 쓴 뒤 renameSync로 원자 교체한다. */
export function writeBundleAtomic(file, bundle, { lockWaitMs = 10_000 } = {}) {
  return withBundleDirLock(path.dirname(file), () => writeBundleAtomicLocked(file, bundle), lockWaitMs);
}
function writeBundleAtomicLocked(file, bundle) {
  writeFileAtomicSync(file, JSON.stringify(bundle) + '\n', {
    mode: 0o666, tempName: `${PART_PREFIX}${process.pid}-${crypto.randomBytes(4).toString('hex')}.part`,
  });
}

/**
 * 로컬 추출 번들 청소 — 이름이 distill-bundle-*.json이고, 증류팩 번들 스키마가 확인되며, expiresAtMs ≤ 지금인 파일만 지운다.
 * 같은 폴더의 입력 표본 · 설정 JSON · 깨진 파일(번들인지 확인할 수 없음)은 건드리지 않는다(GA2). 오래된 .tmp-distill-*.part만 따로 지운다.
 */
export function purgeExpiredBundles(dir, nowMs = Date.now(), { lockWaitMs = 10_000 } = {}) {
  // GA15 — 없는 폴더는 만들지 않고 빈 결과, 있으면 폴더 잠금 안에서 판정 · 삭제한다
  try { fs.statSync(dir); } catch (e) { if (e && e.code === 'ENOENT') return []; throw e; }
  return withBundleDirLock(dir, () => purgeExpiredBundlesLocked(dir, nowMs), lockWaitMs);
}
function purgeExpiredBundlesLocked(dir, nowMs) {
  const removed = [];
  let names = [];
  let all = [];
  try { all = fs.readdirSync(dir); } catch (e) { if (e && e.code === 'ENOENT') return removed; throw e; } // GB15
  names = all.filter((n) => n.startsWith(BUNDLE_PREFIX) && n.endsWith('.json'));
  for (const n of names) {
    const f = path.join(dir, n);
    if (!gone(() => fs.statSync(f))?.isFile()) continue;
    const b = readJsonSafeSync(f, null);
    // GA2 — 정상 파싱되고 소유 표식 · 만료가 확인된 번들만 지운다. 깨진 JSON은 출처를 알 수 없으니 남긴다
    // (끊긴 원자 쓰기 찌꺼기는 .tmp-distill-*.part로만 생기므로 아래에서 따로 청소한다)
    if (!isOwnBundle(b) || !isBundleExpired(b, nowMs)) continue;
    // GC3 — 삭제 직전에 다시 읽어 만료 재확인
    const b2 = readJsonSafeSync(f, null);
    if (isOwnBundle(b2) && isBundleExpired(b2, nowMs) && gone(() => { fs.unlinkSync(f); return true; })) removed.push(n);
  }
  // 끊긴 쓰기의 오래된 임시 파일
  for (const n of all.filter((x) => PART_NAME.test(x))) { // GB16 — 이 도구가 만든 이름(PID-hex)만
    const f = path.join(dir, n);
    const st = gone(() => fs.statSync(f));
    if (st && st.isFile() && st.mtimeMs <= Date.now() - PART_STALE_MS && gone(() => { fs.unlinkSync(f); return true; })) removed.push(n);
  }
  return removed;
}

// 결정론 난수(mulberry32) — 부트스트랩 신뢰하한을 다시 돌려도 같게
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function snipsOf(rows) {
  let sw = 0; let swr = 0; let sw2 = 0; let base = 0;
  for (const r of rows) { sw += r.w; swr += r.w * r.reward; sw2 += r.w * r.w; base += r.reward; }
  // GD3 — 상수 보상이면 기준선을 그 값 그대로 두고, lift는 중심화 가중 차분 Σw(r - b) / Σw로 구한다(덧셈 오차로 가짜 lift가 생기지 않게)
  const same = rows.length > 0 && rows.every((r) => r.reward === rows[0].reward);
  const baseline = !rows.length ? 0 : same ? rows[0].reward : base / rows.length;
  const nEff = sw2 > 0 ? (sw * sw) / sw2 : 0;
  if (!rows.length || !(sw > 0)) return { value: 0, nEff, baseline, lift: 0 };
  // GA3 — 가중치가 사실상 상수면 새 정책이 행동 분포를 바꾸지 않았다: 보상 값과 무관하게 value = baseline, lift = 0
  let minW = Infinity; let maxW = -Infinity; let maxAbsReward = 0;
  for (const r of rows) { if (r.w < minW) minW = r.w; if (r.w > maxW) maxW = r.w; if (Math.abs(r.reward) > maxAbsReward) maxAbsReward = Math.abs(r.reward); }
  const meanW = sw / rows.length;
  if (maxW - minW <= 1e-12 * Math.max(1, meanW)) return { value: baseline, nEff, baseline, lift: 0 };
  let swd = 0;
  for (const r of rows) swd += r.w * (r.reward - baseline);
  // GA42 — 부동소수점 반올림 노이즈는 개선이 아니다(데드존 안은 0으로 스냅)
  const rawLift = swd / sw;
  const LIFT_EPS = 1e-12 * Math.max(1, Math.abs(baseline), maxAbsReward);
  return { value: swr / sw, nEff, baseline, lift: Math.abs(rawLift) <= LIFT_EPS ? 0 : rawLift };
}

/**
 * Clipped SNIPS. samples: [{ propensity(기록 정책 확률), targetProb(새 정책 확률), reward }].
 * GD13 — 표본마다 고유 ID(sampleId · traceId · id)가 있어야 한다. 같은 ID의 같은 표본은 하나만 세고, 값이 엇갈리면 그 ID를 모두 뺀다.
 * 돌려줌 { support, nEff, snips, baseline, snipsLift, snipsLowerCi, pass, reasons }.
 */
export function clippedSnips(samples, { clip = 10, minPropensity = MIN_PROPENSITY, bootstrap = 500, seed = 20261210 } = {}) {
  // GB14 — 지지 구간 하한은 정본 0.05 아래로 내릴 수 없다
  if (!isNum(minPropensity) || minPropensity <= 0 || minPropensity > 1) {
    return { support: 0, outsideSupport: 0, invalid: (samples || []).length, missingId: 0, duplicates: 0, nEff: 0, snips: 0, baseline: 0, snipsLift: 0, snipsLowerCi: -Infinity, pass: false, reasons: ['INVALID_MIN_PROPENSITY'] };
  }
  const minP = Math.max(minPropensity, MIN_PROPENSITY);
  const byId = new Map();
  let missingId = 0;
  let duplicates = 0;
  let outside = 0;
  let invalid = 0;
  for (const s of samples || []) {
    const p = s && s.propensity;
    const t = s && s.targetProb;
    const reward = s && s.reward;
    // 확률은 0 < p ≤ 1 · 0 ≤ t ≤ 1, 보상은 유한한 number — null · 문자열 · 범위 밖 확률은 유효 표본이 아니다
    const valid = isNum(p) && isNum(t) && isNum(reward) && p > 0 && p <= 1 && t >= 0 && t <= 1;
    if (!valid) invalid += 1;
    const id = s && typeof s === 'object' ? traceIdOf({ id: s.sampleId ?? s.sample_id ?? s.traceId ?? s.trace_id ?? s.id }) : null;
    if (id === null) { if (valid) missingId += 1; continue; }
    // GB13 — 지지 구간을 거르기 전에 ID 상충을 본다(0.5와 0.01로 엇갈린 같은 ID는 통째로 뺀다)
    const row = { w: valid ? Math.min(clip, t / p) : 0, reward, key: JSON.stringify([p, t, reward]), out: !valid || p < minP, valid };
    if (!byId.has(id)) { byId.set(id, row); continue; }
    duplicates += 1;
    const first = byId.get(id);
    if (first && first.key !== row.key) byId.set(id, null);
  }
  const kept = [...byId.values()].filter((r) => r && r.valid);
  const rows = kept.filter((r) => !r.out); // 양수 지지 구간 밖은 뺀다
  outside = kept.length - rows.length;
  const point = snipsOf(rows);
  const lift = point.lift;
  let lower = -Infinity;
  if (rows.length) {
    const rand = rng(seed);
    const lifts = [];
    for (let b = 0; b < bootstrap; b += 1) {
      const pick = Array.from({ length: rows.length }, () => rows[Math.floor(rand() * rows.length)]);
      const s = snipsOf(pick);
      lifts.push(s.lift);
    }
    lifts.sort((a, b) => a - b);
    lower = lifts[Math.floor(0.025 * (lifts.length - 1))];
  }
  const reasons = [];
  if (!(point.nEff >= MIN_EFFECTIVE_SAMPLES)) reasons.push(`N_eff ${point.nEff.toFixed(1)} < ${MIN_EFFECTIVE_SAMPLES}`);
  if (!(lift > 0)) reasons.push('snipsLift ≤ 0');
  if (!(lower > 0)) reasons.push('snipsLowerCi ≤ 0');
  if (!Number.isInteger(bootstrap) || bootstrap < MIN_BOOTSTRAP) reasons.push('INSUFFICIENT_BOOTSTRAP_ITERATIONS');
  return { support: rows.length, outsideSupport: outside, invalid, missingId, duplicates, nEff: point.nEff, snips: point.value, baseline: point.baseline, snipsLift: lift, snipsLowerCi: lower, pass: reasons.length === 0, reasons };
}

/**
 * 관측 결과 — finalized === true이고 있는 결과 칸(ok · is_error · isError)이 모두 불리언이며 서로 맞을 때만 실패 여부(true · false)를 돌려준다.
 * '' 같은 비불리언 · 상충 불리언은 null(부적격). GD4
 */
export function observationFailed(o) {
  if (!o || typeof o !== 'object' || o.finalized !== true) return null;
  const vals = [];
  for (const k of ['ok', 'is_error', 'isError']) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== 'boolean') return null;
    vals.push(k === 'ok' ? !o[k] : o[k]);
  }
  if (!vals.length || vals.some((v) => v !== vals[0])) return null;
  return vals[0];
}
export const isFinalObservation = (o) => observationFailed(o) !== null;
export const isFailedObservation = (o) => observationFailed(o) === true;
const traceIdOf = (o) => { const v = o.traceId ?? o.trace_id ?? o.id; return (typeof v === 'string' && v.trim()) ? v.trim() : (isNum(v) ? String(v) : null); };
/**
 * GD12 · GA43 · GA48 · GA4 — 확정 관측을 모은다.
 *   같은 traceId는 하나로 합치고(실패 우선), 결과가 서로 엇갈리면 conflictingTraceIds에 적는다.
 *   finalized === true인데 결과 칸이 빠지거나 비불리언 · 상충이면 버리지 않고 malformedCount로 센다.
 *   traceId 없는 확정 실패는 성공 모수에 넣지 않고 idlessFailureCount로 센다(D3).
 *   keepIdless === true면 traceId 없는 확정 관측도 입력 순서대로 각각 독립 관측으로 둔다(실시간 · 레거시 스트림).
 */
export function collectFinalObservations(list, { keepIdless = false } = {}) {
  const items = [];
  const byId = new Map();
  const conflicts = new Set();
  let malformedCount = 0;
  let idlessFailureCount = 0;
  for (const o of Array.isArray(list) ? list : []) {
    if (!o || typeof o !== 'object' || o.finalized !== true) continue;
    const f = observationFailed(o);
    if (f === null) { malformedCount += 1; continue; }
    const id = traceIdOf(o);
    if (id === null) {
      if (keepIdless) items.push({ traceId: null, finalized: true, ok: !f });
      else if (f) idlessFailureCount += 1;
      continue;
    }
    const at = byId.get(id);
    if (at === undefined) { byId.set(id, items.length); items.push({ traceId: id, finalized: true, ok: !f }); continue; }
    if (items[at].ok === f) conflicts.add(id);
    if (f) items[at].ok = false;
  }
  return { obs: items, malformedCount, idlessFailureCount, conflictingTraceIds: [...conflicts] };
}
/** GD12 — 고유 traceId로 중복 관측을 걷어 낸다(traceId 필수, 같은 ID에 실패가 하나라도 있으면 실패). */
export function uniqueFinalObservations(list) {
  return collectFinalObservations(list).obs;
}

function tailFailures(obs) {
  let n = 0;
  for (let i = obs.length - 1; i >= 0 && isFailedObservation(obs[i]); i -= 1) n += 1;
  return n;
}

function maxRunFailures(obs) {
  let run = 0; let max = 0;
  for (const o of obs) { run = isFailedObservation(o) ? run + 1 : 0; if (run > max) max = run; }
  return max;
}

/** GA16 — 승격 대상 · 관측의 귀속 표식 정본 키와 별칭(회차 · 엔진 · 배치). */
export const PROMOTION_BINDING_KEYS = Object.freeze({
  canarySessionId: Object.freeze(['canarySessionId', 'canary_session_id']),
  engineId: Object.freeze(['engineId', 'sovereignEngineId', 'modelId', 'engine_id']),
  batchId: Object.freeze(['batchId', 'batch_id']),
});
// r3 GA12 — 귀속 표식은 비어 있지 않은 문자열만(숫자 1을 '1'로 바꿔 맞추지 않는다)
const bindTok = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** 표식 하나 — 별칭이 모두 빠지면 null, 별칭끼리 값이 엇갈리거나 빈 값 · 비문자열이면 false(손상), 아니면 그 값. */
function bindingOf(o, key) {
  const vals = [];
  for (const k of PROMOTION_BINDING_KEYS[key]) {
    if (o[k] === undefined || o[k] === null) continue;
    const t = bindTok(o[k]);
    if (t === null) return false;
    vals.push(t);
  }
  if (!vals.length) return null;
  return vals.every((v) => v === vals[0]) ? vals[0] : false;
}
/**
 * GA9 · GA16 · CA2 · r3 GA13 · GA14 — 관측 전수를 거르기 전에 훑는다. 대상(회차 · 엔진 · 배치) 셋이 모두 맞는 관측만 bound로 돌려준다.
 * - 일반 객체가 아닌 원소(null · 숫자 · 문자열 · 배열)와 finalized가 true · false 어느 쪽도 아닌 객체, 결과 칸을 해석할 수 없는 확정 행은 malformedCount.
 * - finalized === false인 미확정 관측만 건너뛴다.
 * - 표식이 하나라도 빠지거나 비문자열인 확정 실패는 unboundFailureCount(승격 차단), 그런 성공은 모수에서 뺀다(unboundSuccessCount).
 * - 회차는 현재 대상과 같은데 엔진 · 배치가 다른 관측은 성공 · 실패 불문 sessionConflictCount(오염 — 승격 차단).
 * - 셋이 모두 문자열로 명시된 다른 회차의 관측은 다른 회차의 기록이므로 현재 집계에서 뺀다(foreignSuccessCount · foreignFailureCount, 차단하지 않는다).
 */
export function scanPromotionBinding(observations, target) {
  const bound = [];
  let unboundFailureCount = 0, foreignFailureCount = 0, foreignSuccessCount = 0, unboundSuccessCount = 0, malformedCount = 0, sessionConflictCount = 0;
  for (const o of Array.isArray(observations) ? observations : []) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) { malformedCount += 1; continue; }
    if (o.finalized === false) continue;
    if (o.finalized !== true) { malformedCount += 1; continue; }
    const f = observationFailed(o);
    const ks = Object.keys(PROMOTION_BINDING_KEYS).map((k) => bindingOf(o, k));
    const complete = ks.every((v) => typeof v === 'string');
    const match = complete && Object.keys(PROMOTION_BINDING_KEYS).every((k, i) => ks[i] === target[k]);
    if (f === null) { malformedCount += 1; continue; } // 손상 행은 귀속과 무관하게 승격을 막는다
    if (match) { bound.push(o); continue; }
    if (!complete) { if (f) unboundFailureCount += 1; else unboundSuccessCount += 1; continue; }
    if (ks[0] === target.canarySessionId) { sessionConflictCount += 1; continue; }
    if (f) foreignFailureCount += 1; else foreignSuccessCount += 1;
  }
  return { bound, unboundFailureCount, foreignFailureCount, foreignSuccessCount, unboundSuccessCount, malformedCount, sessionConflictCount };
}

/**
 * r3 GA11 — 독립 배정 기록. state.assignmentLedger({ canarySessionId, engineId, batchId, traceIds } 하나 또는 그 배열)에서
 * 대상 셋과 정확히 같은 기록의 traceIds만 모은다. state.assignedTraceIds(배열 · Set)는 대상에 묶인 배정 목록으로 받는다.
 * 기록이 없거나 모양이 틀리면 null(배정 미검증).
 */
export function assignedTraceIdsFor(state, target) {
  const ids = new Set();
  let given = false;
  const addAll = (list) => {
    const arr = list instanceof Set ? [...list] : Array.isArray(list) ? list : null;
    if (!arr) return false;
    for (const x of arr) { const t = typeof x === 'string' && x.trim() ? x.trim() : null; if (t === null) return false; ids.add(t); }
    return true;
  };
  if (state.assignedTraceIds !== undefined && state.assignedTraceIds !== null) {
    if (!addAll(state.assignedTraceIds)) return null;
    given = true;
  }
  const led = state.assignmentLedger;
  if (led !== undefined && led !== null) {
    const recs = Array.isArray(led) ? led : [led];
    for (const r of recs) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
      const ks = Object.keys(PROMOTION_BINDING_KEYS).map((k) => bindingOf(r, k));
      if (!ks.every((v) => typeof v === 'string')) return null;
      if (!Object.keys(PROMOTION_BINDING_KEYS).every((k, i) => ks[i] === target[k])) continue;
      if (!addAll(r.traceIds ?? r.trace_ids)) return null;
    }
    given = true;
  }
  return given ? ids : null;
}

/**
 * 카나리 드레인 승격 — status === 'CANARY_DRAINING'과 정수 inFlightCount === 0이 명시되어야 하고,
 * 확정 관측 ≥ 200 · 오류율 ≤ 2.0% · 어느 구간에도 5건 연속 실패가 없으면 ACTIVE_PRIMARY. 기본값으로 메우지 않는다.
 * GA9 · GA16 · CA2 — 승격 대상의 회차(canarySessionId) · 엔진(engineId | sovereignEngineId | modelId) · 배치(batchId)가 모두 비어 있지 않은 문자열이어야 하고,
 * 셋이 모두 맞는 관측만 모수에 넣는다. 거르기 전에 전수를 훑어 표식이 빠진 확정 실패 · 같은 회차의 다른 엔진 · 배치 관측 · 손상 행이 하나라도 있으면 승격하지 않는다.
 * r3 GA11 — 성공 관측은 독립 배정 기록(assignmentLedger · assignedTraceIds)에 있는 traceId만 센다. 미배정 성공이 섞이면 승격하지 않는다(실패는 그대로 센다).
 */
export function canaryPromotion(state = {}) {
  const st = state && typeof state === 'object' ? state : {};
  const { status, inFlightCount } = st;
  const target = Object.fromEntries(Object.keys(PROMOTION_BINDING_KEYS).map((k) => [k, bindingOf(st, k)]));
  const missing = Object.keys(target).filter((k) => typeof target[k] !== 'string');
  const all = Array.isArray(st.observations) ? st.observations : [];
  // r3 GA14 — 대상 표식이 없어도 손상 원소는 센다(진단 경로에서도 조용히 넘기지 않는다)
  const shapeBad = all.filter((o) => !o || typeof o !== 'object' || Array.isArray(o) || (o.finalized !== true && o.finalized !== false)).length;
  const scan = missing.length ? null : scanPromotionBinding(all, target);
  const assigned = missing.length ? null : assignedTraceIdsFor(st, target);
  // r3 GA11 — 귀속된 성공 가운데 배정 기록에 없는 traceId는 모수에 넣지 않는다
  let unassignedSuccessCount = 0;
  const bound = scan ? scan.bound.filter((o) => {
    if (observationFailed(o) !== false) return true;
    const id = traceIdOf(o);
    if (assigned && id !== null && assigned.has(id)) return true;
    unassignedSuccessCount += 1;
    return false;
  }) : null;
  // 대상 표식이 빠지면 전체를 그대로 집계해 보여 주되(진단) 승격은 하지 않는다
  const { obs, malformedCount: mc, idlessFailureCount, conflictingTraceIds } = collectFinalObservations(bound ?? all);
  const malformedCount = scan ? scan.malformedCount : mc + shapeBad;
  const unboundFailureCount = scan ? scan.unboundFailureCount : 0, foreignFailureCount = scan ? scan.foreignFailureCount : 0, sessionConflictCount = scan ? scan.sessionConflictCount : 0;
  const total = obs.length;
  const errors = obs.filter(isFailedObservation).length + idlessFailureCount + unboundFailureCount;
  const base = { total, errors, malformedCount, idlessFailureCount, unboundFailureCount, foreignFailureCount, foreignSuccessCount: scan ? scan.foreignSuccessCount : 0, sessionConflictCount, unassignedSuccessCount, conflictingTraceIds };
  if (status !== 'CANARY_DRAINING') return { ...base, status: status ?? null, promote: false, reason: '드레인 단계가 명시되지 않았다(TRAINING → SHADOW → CANARY → CANARY_DRAINING 순서)' };
  if (!(typeof inFlightCount === 'number' && Number.isInteger(inFlightCount) && inFlightCount === 0)) return { ...base, status, promote: false, reason: `비행 중 trace 수가 0으로 확인되지 않았다(${inFlightCount ?? '없음'})` };
  // GA48 — 같은 traceId의 결과가 엇갈리면 단순 실패 1건으로 덮지 않고 승격을 막는다
  if (conflictingTraceIds.length) return { ...base, status, promote: false, reason: '동일 traceId 관측 결과 상충' };
  // GA43 · GA9 · r3 GA14 — 결과 칸이 비불리언 · 상충인 확정 관측이나 객체가 아닌 손상 원소가 (어느 귀속이든) 있으면 오류 0건으로 승격하지 않는다
  if (malformedCount > 0) return { ...base, status, promote: false, reason: `MALFORMED_FINAL_OBSERVATION — 결과 칸이 잘못된 확정 관측 · 손상 원소 ${malformedCount}건` };
  if (idlessFailureCount > 0 || unboundFailureCount > 0) return { ...base, status, promote: false, reason: `UNBOUND_OR_IDLESS_FAILURE — traceId 없는 확정 실패 ${idlessFailureCount}건 · 회차 · 엔진 · 배치 표식이 빠진 확정 실패 ${unboundFailureCount}건` };
  // r3 GA13 — 같은 회차인데 엔진 · 배치가 다른 관측은 오염이다(다른 회차가 명시된 관측만 따로 뺀다)
  if (sessionConflictCount > 0) return { ...base, status, promote: false, reason: `SESSION_BINDING_CONFLICT — 같은 회차에 다른 엔진 · 배치 관측 ${sessionConflictCount}건` };
  // r3 GA11 — 독립 배정 기록이 없거나, 배정되지 않은 traceId의 성공이 섞였으면 승격하지 않는다(표본 수 판정보다 먼저)
  if (!missing.length && !assigned) return { ...base, status, promote: false, reason: 'ASSIGNMENT_LEDGER_UNVERIFIED — 회차 · 엔진 · 배치에 묶인 독립 배정 기록(assignmentLedger)이 없다' };
  if (unassignedSuccessCount > 0) return { ...base, status, promote: false, reason: `UNASSIGNED_TRACE_SUCCESS — 배정 기록에 없는 traceId의 성공 ${unassignedSuccessCount}건` };
  if (total < CANARY_MIN_OBS) return { ...base, status, promote: false, reason: `INSUFFICIENT_CANARY_OBSERVATIONS — 관측 ${total}/${CANARY_MIN_OBS}` };
  if (errors * 1000 > total * 20) return { ...base, status, promote: false, reason: `CANARY_ERROR_RATE_EXCEEDED — 오류율 > 2.0%(${errors}/${total})` };
  if (maxRunFailures(obs) >= BREAKER_CONSECUTIVE) return { ...base, status, promote: false, reason: 'CONSECUTIVE_FAILURE_RUN — 5건 연속 실패 구간이 있었다' };
  if (missing.length) return { ...base, status, promote: false, reason: target.canarySessionId === null || target.canarySessionId === false ? 'CANARY_SESSION_UNVERIFIED' : `CANARY_BINDING_UNVERIFIED — 승격 대상의 ${missing.join(' · ')}가 없다` };
  return { ...base, status: 'ACTIVE_PRIMARY', promote: true, reason: `확정 관측 ${total}건 · 오류 ${errors}건` };
}

/**
 * 졸업 뒤 서킷브레이커. 돌려줌 { demote, reasons, fallback }. 모티프는 로컬 L0 rule_only로, 그 밖은 직전 챔피언으로 돌아간다.
 * input: { engine, observations(최근 순서대로), reward7dMean, rewardBaselineMean, rewardN, goldenAgreement, highRiskFnRate, baselineHighRiskFnRate }
 */
export function circuitBreaker(input = {}) {
  // GA4 — ID 없는 실시간 · 레거시 관측도 각각 독립 관측으로 센다. 결과 칸이 잘못된 확정 관측은 실패로 본다(Fail-Closed)
  const collected = collectFinalObservations(input.observations, { keepIdless: true });
  const conflictSet = new Set(collected.conflictingTraceIds);
  const obs = collected.obs.map((o) => (o.traceId !== null && conflictSet.has(o.traceId) ? { ...o, ok: false } : o));
  const window = obs.slice(-BREAKER_WINDOW);
  const errors = window.filter(isFailedObservation).length;
  const tail = tailFailures(obs);
  const reasons = [];
  if (errors >= BREAKER_WINDOW_ERRORS) reasons.push(`최근 ${window.length}건 가운데 오류 ${errors}건(≥ ${BREAKER_WINDOW_ERRORS})`);
  if (tail >= BREAKER_CONSECUTIVE) reasons.push(`연속 실패 ${tail}건`);
  if (collected.malformedCount > 0) reasons.push(`결과 칸이 잘못된 확정 관측 ${collected.malformedCount}건`);
  if (conflictSet.size) reasons.push(`동일 traceId 관측 결과 상충(${conflictSet.size}건)`);
  // 선택 지표는 유한한 number일 때만 본다 — null · '' 이 Number()로 0이 되어 정상 엔진을 강등하던 길을 막는다
  const pending = [];
  const { rewardN: rn, reward7dMean: r7, rewardBaselineMean: rb } = input;
  if (isNum(rn) && rn >= 200 && isNum(r7) && isNum(rb) && rb > 0 && r7 * 100 <= rb * 85) reasons.push(`7일 보상 평균 ${(100 - (r7 / rb) * 100).toFixed(1)}% 하락(≥ 15%)`);
  // 골든셋 일치율이 숫자가 아니면(칸 없음 · null · 문자열) 언제나 같은 규약: 측정 미완료(보류)로 적고 이것만으로 강등하지 않는다
  const ag = input.goldenAgreement;
  if (isNum(ag)) { if (ag < GOLDEN_MIN_AGREEMENT) reasons.push(`골든셋 일치율 ${ag} < ${GOLDEN_MIN_AGREEMENT}`); } else pending.push('missing_golden_agreement');
  const fn = input.highRiskFnRate;
  const fnBase = input.baselineHighRiskFnRate;
  if (isNum(fn) && ((isNum(fnBase) && fn > fnBase) || fn > GOLDEN_MAX_FN_RATE)) reasons.push(`고위험 FN 비율 ${fn} 증가`);
  const demote = reasons.length > 0;
  return { demote, reasons, pending, goldenStatus: isNum(ag) ? 'measured' : 'missing_golden_agreement', fallback: demote ? (input.engine === 'SYNK-Motif-Policy-1' ? 'rule_only' : 'previous_champion') : null, windowErrors: errors, consecutiveFailures: tail, malformedCount: collected.malformedCount, conflictingTraceIds: collected.conflictingTraceIds };
}

const bundleDir = (o) => path.resolve(o || path.join(REPO, '.tmp', '고유엔진증류'));

// Keep license, PII and consent decisions in one place. No sample values cross
// stdin. The Rust writer verifies the digest and copies approved raw fields.
export async function stageExtractionFile({ engine, input, dir, nowMs = Date.now(), verifiedLicenseSources = [] }) {
  const { included, excluded, stats, ...header } = stageExtractionBatch({ engine, nowMs, samples: [] });
  const inputPath = path.resolve(input);
  const jsonl = /\.jsonl$/i.test(input);
  const hash = crypto.createHash('sha256');
  function examine(sample) {
    const reasons = sampleIneligibility(sample, nowMs, { verifiedLicenseSources });
    if (sample && sample.engine !== undefined && sample.engine !== engine) reasons.push('ENGINE_MISMATCH');
    if (reasons.length) excluded.push({ index: stats.total, reasons });
    stats.total++;
  }
  if (jsonl) {
    const stream = fs.createReadStream(inputPath);
    stream.on('data', bytes => hash.update(bytes));
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    try { for await (const line of lines) if (line.trim()) examine(JSON.parse(line.trim())); }
    finally { lines.close(); stream.destroy(); }
  } else {
    const bytes = fs.readFileSync(inputPath);
    hash.update(bytes);
    const data = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    (Array.isArray(data) ? data : data.samples || []).forEach(examine);
  }
  const sha256 = hash.digest('hex');
  stats.excluded = excluded.length;
  stats.included = stats.total - excluded.length;
  const file = stats.included ? path.join(dir, bundleFileName(header.batch_id)) : null;
  const result = { batch_id: header.batch_id, file, expiresAtMs: header.expiresAtMs, stats };
  if (!file && !fs.existsSync(dir)) return result;
  return withBundleDirLock(dir, () => {
    purgeExpiredBundlesLocked(dir, nowMs);
    if (!file) return result;
    const frame = runNativeCommandSync({
      cmd: 'distill-pack', workspaceRoot: path.resolve(dir), timeoutMs: 120_000,
      payload: { header, inputPath, jsonl, excluded, total: stats.total, sha256, selfSources: SELF_SOURCES,
        sampleKeys: SAMPLE_KEYS, rowKeys: ROW_KEYS },
      jsFallback() {
        const bytes = fs.readFileSync(inputPath);
        if (crypto.createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('DISTILL_INPUT_CHANGED');
        const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
        const data = jsonl ? text.split(/\r?\n/).filter(s => s.trim()).map(exact.parseExactJson) : exact.parseExactJson(text);
        const skip = new Set(excluded.map(e => e.index));
        (Array.isArray(data) ? data : data.samples).forEach((s, i) => { if (!skip.has(i)) included.push(projectSample(s)); });
        writeBundleAtomicLocked(file, { ...header, included, excluded, stats });
        return { stats, sha256 };
      },
    });
    const packed = nativeResult(frame);
    if (packed.sha256 !== sha256 || packed.stats.included !== stats.included) throw Error('DISTILL_INPUT_CHANGED');
    return nativeResult({ result, meta: frame.meta });
  });
}

export async function main(argv, { log = console.log, nowMs = Date.now() } = {}) {
  const cmd = argv[0];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const json = argv.includes('--json');
  // GB17 — --출력 뒤 값이 없으면 기본 폴더로 빠지지 않는다
  if (argv.includes('--출력') && (!val('--출력') || val('--출력').startsWith('--'))) { log('--출력 뒤에 폴더가 없다'); return 2; }
  if (argv.includes('--약관결정원장') && (!val('--약관결정원장') || val('--약관결정원장').startsWith('--'))) { log('--약관결정원장 뒤에 파일이 없다'); return 2; }
  // GA11 — 이름 목록(--약관검증출처)은 약관 결정이 아니다. 외부 궤적은 --약관결정원장의 공급자 · 모델 · 판본 결정으로만 받는다
  if (argv.includes('--약관검증출처')) { log('--약관검증출처는 더 받지 않는다 — --약관결정원장 <공급자 · 모델 · 판본 결정 JSON>을 쓴다'); return 2; }
  const led = val('--약관결정원장') ? readJsonSafeSync(val('--약관결정원장')) : null, ledList = led === null ? [] : Array.isArray(led) ? led : led?.decisions ?? led?.records ?? [];
  if (!Array.isArray(ledList)) { log('--약관결정원장 모양이 틀렸다'); return 2; }
  if (cmd === '스테이징') {
    const engine = val('--엔진');
    const input = val('--입력');
    if (!engine || !input) { log('스테이징에는 --엔진과 --입력이 있어야 한다'); return 2; }
    const dir = bundleDir(val('--출력'));
    const b = await stageExtractionFile({ engine, input, dir, nowMs, verifiedLicenseSources: ledList });
    const { file } = b;
    log(json ? JSON.stringify({ batch_id: b.batch_id, file, expiresAtMs: b.expiresAtMs, stats: b.stats }) : `${b.batch_id} · 넣음 ${b.stats.included} · 뺌 ${b.stats.excluded} · ${new Date(b.expiresAtMs).toISOString()}에 파기`);
    return b.stats.included ? 0 : 3;
  }
  if (cmd === '청소') {
    const d = bundleDir(val('--출력')), removed = purgeExpiredBundles(d, nowMs); // GA15 — 함수가 스스로 잠근다
    log(json ? JSON.stringify({ removed }) : `지움 ${removed.length}개`);
    return 0;
  }
  if (cmd === 'snips') {
    const input = val('--입력');
    if (!input) { log('snips에는 --입력이 있어야 한다'); return 2; }
    const j = readJsonSafeSync(input);
    const r = clippedSnips(Array.isArray(j) ? j : j.samples);
    log(json ? JSON.stringify(r) : `${r.pass ? '통과' : '미달'} · N_eff ${r.nEff.toFixed(1)} · lift ${r.snipsLift.toFixed(4)} · 하한 ${r.snipsLowerCi.toFixed(4)}`);
    return r.pass ? 0 : 3;
  }
  log('사용: node tools/고유엔진증류팩.mjs 스테이징 --엔진 <id> --입력 <표본.json> [--출력 <폴더>] [--json] · 청소 [--출력] · snips --입력 <표본.json> [--json]');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
