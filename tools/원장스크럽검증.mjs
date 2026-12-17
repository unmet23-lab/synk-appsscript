#!/usr/bin/env node
// node tools/원장스크럽검증.mjs [--원격rpc] [--한도 1~500] [--배치 1~20] [--드라이런] [--json] [--url https://<ref>.supabase.co]
// 관리 API는 읽기 전용이다. 쓰기는 검사한 행의 ID와 해시를 함께 검증하는 Edge RPC에만 맡긴다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { readJsonSafeSync, sha256Hex } from './lib/cortex-common.mjs';
import { parseNativeMode, runNativeCommandSync, nativeResult } from './lib/cortex-native-bridge.mjs';
import { sovereignSyncError } from './lib/고유엔진동기화오류.mjs';
import { 공용작업본 } from './lib/공용작업본.js';
import { assertSupabaseUrl, callRpc, callTier4ReadRpc, loadSupabaseConfig, resolveAllowedSupabaseRefs } from './원장드레인.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LIVE_PROJECT_REF = 'qiwxeddwwnzkwalpsuty';
const RPC = 'system_apply_scrub_verdict';
const TARGETS = new Set(['TRACE', 'SIGNAL', 'DIFF']);
const DIRECT_SENSITIVE = [
  /[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/,
  /sk-[A-Za-z0-9_-]{20,}/,
  /AIza[0-9A-Za-z_-]{30,}/,
  /sb_secret_[A-Za-z0-9_-]{16,}/,
  /sbp_[A-Za-z0-9_-]{20,}/,
  /Bearer\s+[A-Za-z0-9._~+/=-]{20,}/i,
  /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./,
];
const MAX_DEPTH = 64;
const MAX_PAYLOAD_LENGTH = 262_144;
const DECIMAL_RRN = /^\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\.[1-8]\d{6}$/;
const TIMESTAMP_KEY = /^(?:ts|iat|exp|now|nowMs|now_ms|epoch|timestamps?|times?|created|updated|recorded|started|ended|expires|(?:.*[A-Za-z0-9_])?(?:At|AtMs|Ts|Time|Timestamp|Epoch)|(?:.*_)?(?:ts|time|timestamp|at|at_ms|ms|epoch))$/;
const LISTED_SENSITIVE = /^(?:0\d{7,10}|82(?:1[016789]|2|[3-6][1-5]|70|80|50[2-8])\d{7,8}|976\d{8}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[1-8]\d{6})$/;
const PHONE_LABEL_LEFT = /(?:(?:^|[^A-Za-z])(?:tel|phone|call|fax|mob|cell|hp|sms|contact|rrn|ssn)|전화|연락|휴대|핸드|번호|팩스|문자|주민|외국인|폰)[^A-Za-z가-힣0-9]{0,6}$/i;
const ISO_DATETIME = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z| ?[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/i;
const ISO_DATETIME_TOKEN = /(?:^|(?<=\s))(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z| ?[+-](?:[01]\d|2[0-3]):?[0-5]\d)?(?=\s|$)/gi;
const ISO_DATE = /^(?:19|20)\d{2}([-.])(?:0[1-9]|1[0-2])\1(?:0[1-9]|[12]\d|3[01])$/;
const YEAR_RANGE = /^(20\d{2})-(20\d{2})$/;
const SAFE_FLOAT = /^(?:0|[1-9]\d{0,4})\.(\d{5,})$/;
const COMPACT_DATE = /^20[2-3]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;
const REV_SLUG_DATE = /^(?!02-)\d{1,2}-20[2-3]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/;
const MIGRATION_TS = /^20\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/;

function isSafeFloatToken(token) {
  const m = SAFE_FLOAT.exec(token);
  if (!m) return false;
  if (token.startsWith('0.')) return true;
  return m[1].length >= 9 && !LISTED_SENSITIVE.test(m[1]);
}

function isSafeCluster(core, leftCtx, rightCtx) {
  if (MIGRATION_TS.test(core) && leftCtx.endsWith('migrations/') && /^_[A-Za-z]/.test(rightCtx)) return true;
  const noPhoneLabel = !PHONE_LABEL_LEFT.test(leftCtx);
  if (noPhoneLabel && COMPACT_DATE.test(core) && /(?:^|[^A-Za-z가-힣0-9])[A-Za-z가-힣]{2,}[/_-]$/.test(leftCtx)) return true;
  if (noPhoneLabel && REV_SLUG_DATE.test(core)
      && /(?:^|[^A-Za-z가-힣0-9])(?:r|v|c|wave|batch|phase|step|part|core|track|tier)$/i.test(leftCtx)) return true;
  if (ISO_DATETIME.test(core)) return true;
  if (noPhoneLabel && ISO_DATE.test(core)) return true;
  if (noPhoneLabel) {
    const yr = YEAR_RANGE.exec(core);
    if (yr && Number(yr[2]) > Number(yr[1]) && Number(yr[2]) - Number(yr[1]) <= 5) return true;
  }
  if (isSafeFloatToken(core)) return true;
  const parts = core.split(/\s+~\s+|\s+/).filter(Boolean);
  if (parts.length > 1) {
    if (parts.every(p => ISO_DATETIME.test(p) || (noPhoneLabel && ISO_DATE.test(p)))) return true;
    if (parts.every(isSafeFloatToken)) return true;
  }
  return false;
}

function isSensitiveFragment({ text }) {
  // NFKC 뒤에 남는 키캡 결합 부호를 제거하고 변환된 자모와 구분자를 통일한다.
  const s = text
    .replace(/[\p{Cf}\uFE00-\uFE0F]/gu, '')
    .normalize('NFKC')
    .replace(/[\p{Mn}\p{Me}\u0000-\u0008\u000E-\u001F\u007F-\u009F]/gu, '')
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D\u3161\u1173\u30FC\u2043]/g, '-')
    .replace(/[\u00B7\u318D\u119E\u30FB\uFF65\u2027\u22C5\u2022\u2219]/g, '.');
  if (DIRECT_SENSITIVE.some(pattern => pattern.test(s))) return true;

  // 식별자가 이메일이나 토큰의 일부일 수 있으므로 번호 검사 직전에만 가린다.
  const preMasked = s
    .replace(/(?<![0-9A-Za-z]|[\d+][\s._~()-]*)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9A-Za-z])/gi, ' | ')
    .replace(/(?<![0-9A-Za-z])(?=[0-9a-f]*[a-f])[0-9a-f]{24,128}(?![0-9A-Za-z])/gi, ' | ');
  // 날짜나 소수가 번호의 일부일 수 있어 구분자로 이어진 묶음 전체를 판정한다.
  const clusterRe = /(?:(?<![0-9eE])\+|[(])*\d(?:[\d\s._~():+-]|T(?=\d\d:)|Z(?=[^0-9A-Za-z]|$))*/gi;
  for (const m of preMasked.matchAll(clusterRe)) {
    const full = m[0];
    const leadMatch = /^[(]+/.exec(full);
    const leadLen = leadMatch ? leadMatch[0].length : 0;
    const core = full.slice(leadLen).replace(/[\s._~():+-]+$/, '');
    if (!core) continue;
    const coreStart = m.index + leadLen;
    const leftCtx = preMasked.slice(Math.max(0, coreStart - 32), coreStart);
    const rightCtx = preMasked.slice(coreStart + core.length, coreStart + core.length + 16);
    if (isSafeCluster(core, leftCtx, rightCtx)) continue;
    // 공백으로 독립된 날짜시각만 걷어내고 하이픈으로 번호에 이어진 날짜시각은 남긴다.
    const rest = core.replace(ISO_DATETIME_TOKEN, ' ').trim().replace(/^[\s._~():+-]+|[\s._~():+-]+$/g, '');
    if (!rest) continue;
    const digits = rest.replace(/\D/g, '').length;
    if (digits >= 8 && (digits <= 15 || /\D/.test(rest))) return true;
  }
  return false;
}

/** 단위 시험에서 평문 한 조각만 검사한다. */
export function inspectRawTextFragment(text) {
  if (typeof text !== 'string') throw new TypeError('INVALID_PAYLOAD');
  const inspect = () => isSensitiveFragment({ text }) ? 'EXCLUDED_SENSITIVE' : 'SCRUBBED_VERIFIED';
  if (parseNativeMode() !== 'require') return inspect();
  const { verdict } = nativeResult(runNativeCommandSync({
    cmd: 'ledger-scrub', checkCommand: true, payload: { rawText: text }, jsFallback: () => ({ verdict: inspect() }),
  }));
  if (!['SCRUBBED_VERIFIED', 'EXCLUDED_SENSITIVE'].includes(verdict)) throw new Error('INVALID_SCRUB_RESPONSE');
  return verdict;
}

function padDecimalRrn(s) {
  const dot = s.indexOf('.');
  return dot > 0 && dot < 6 ? s.slice(0, dot).padStart(6, '0') + s.slice(dot) : s;
}

// c20 구분자는 정규화 전 원문에서만 읽는다. JSON 객체를 만들면 중복 키의 앞선 값이 사라진다.
function scanCanonicalPayload(text, kind, nowMs, fragments) {
  let pos = 0;
  const latestMs = nowMs + 400 * 86_400_000;
  const latestSeconds = Math.floor(latestMs / 1000);
  const numberToken = /-?(?:0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?/y;

  function skipSpace() {
    while (text[pos] === ' ' || text[pos] === '\t' || text[pos] === '\r' || text[pos] === '\n') pos++;
  }

  function take(char) {
    if (text[pos] !== char) return false;
    pos++;
    return true;
  }

  function readString() {
    const start = pos;
    if (!take('"')) return null;
    while (pos < text.length) {
      const ch = text[pos++];
      if (ch === '\\') {
        pos++;
      } else if (ch === '"') {
        const rawToken = text.slice(start, pos);
        try {
          const decoded = JSON.parse(rawToken);
          fragments.push({ text: decoded, isPlainSlot: false });
          return decoded;
        } catch (error) {
          if (error instanceof SyntaxError) return null;
          throw error;
        }
      }
    }
    return null;
  }

  function readNumber(activeKey) {
    numberToken.lastIndex = pos;
    const match = numberToken.exec(text);
    if (!match) return false;
    pos = numberToken.lastIndex;
    const [rawToken, fraction, exponent] = match;
    const num = Number(rawToken);
    const abs = Math.abs(num);
    if (!Number.isFinite(num) || abs > Number.MAX_SAFE_INTEGER) return false;
    if (/^\d+$/.test(rawToken) && Number.isSafeInteger(num)
        && activeKey !== null && TIMESTAMP_KEY.test(activeKey)
        && ((num >= 1_700_000_000_000 && num <= latestMs)
          || (num >= 1_700_000_000 && num <= latestSeconds))) return true;

    // 생년월일 앞의 0을 복원하고, 소수부 끝의 0은 일곱 자리 표기가 같은 값으로 돌아오는지 확인한다.
    const unsignedRaw = rawToken.startsWith('-') ? rawToken.slice(1) : rawToken;
    if (DECIMAL_RRN.test(padDecimalRrn(unsignedRaw))) return false;
    if (fraction !== undefined || exponent !== undefined) {
      if (DECIMAL_RRN.test(padDecimalRrn(String(abs)))) return false;
      const scale = (fraction?.length ?? 0) - Number(exponent ?? 0);
      const fixed = abs.toFixed(7);
      if ((scale === 7 || Number(fixed) === abs) && DECIMAL_RRN.test(padDecimalRrn(fixed))) return false;
    }
    // JSON 숫자에는 지역번호의 첫 0이 남지 않으므로 정수부 길이로 보수적으로 격리한다.
    const absStr = String(Math.trunc(abs));
    if (absStr.length >= 8 && absStr.length <= 15) return false;
    return true;
  }

  function readValue(depth, activeKey, inObject) {
    const ch = text[pos];
    if (ch === '"') return readString() !== null;
    // 배열의 부모 키는 객체에 바로 연결된 한 단계까지만 상속한다.
    if (ch === '{' || ch === '[') return readContainer(depth + 1, inObject ? activeKey : null);
    for (const literal of ['true', 'false', 'null']) {
      if (text.startsWith(literal, pos)) {
        pos += literal.length;
        return true;
      }
    }
    return readNumber(activeKey);
  }

  function readContainer(depth, arrayKey) {
    if (depth > MAX_DEPTH) return false;
    const inObject = text[pos++] === '{';
    const close = inObject ? '}' : ']';
    skipSpace();
    if (take(close)) return true;
    do {
      skipSpace();
      let key = arrayKey;
      if (inObject) {
        key = readString();
        if (key === null) return false;
        skipSpace();
        if (!take(':')) return false;
        skipSpace();
      }
      if (!readValue(depth, key, inObject)) return false;
      skipSpace();
      if (take(close)) return true;
    } while (take(','));
    return false;
  }

  function jsonSlot(open) {
    skipSpace();
    if (text[pos] !== open || !readContainer(1, null)) return false;
    skipSpace();
    return true;
  }

  if (kind === 'SIGNAL') {
    pos = text.indexOf(':');
    if (pos <= 0) return false;
    const modality = text.slice(0, pos);
    if (!/^[\p{ID_Start}_]\p{ID_Continue}*$/u.test(modality)) return false;
    fragments.push({ text: modality, isPlainSlot: true });
    pos++;
    return jsonSlot('{') && pos === text.length;
  }
  if (kind === 'TRACE') {
    if (!jsonSlot('{') || !take(':') || !jsonSlot('[') || !take(':') || !jsonSlot('{') || !take(':')) return false;
    fragments.push({ text: text.slice(pos), isPlainSlot: true });
    return true;
  }
  return jsonSlot('{') && take(':') && jsonSlot('{') && take(':')
    && jsonSlot('[') && take(':') && jsonSlot('[') && pos === text.length;
}

function validatePayload(text, kind) {
  if (typeof text !== 'string') throw new TypeError('INVALID_PAYLOAD');
  if (!TARGETS.has(kind)) throw new RangeError('INVALID_KIND');
}

function inspectCanonicalJs(text, kind, nowMs) {
  if (text.length > MAX_PAYLOAD_LENGTH) return 'EXCLUDED_SENSITIVE';
  const fragments = [];
  if (!scanCanonicalPayload(text, kind, nowMs, fragments)) return 'EXCLUDED_SENSITIVE';
  return fragments.some(isSensitiveFragment) ? 'EXCLUDED_SENSITIVE' : 'SCRUBBED_VERIFIED';
}

// DB가 돌려준 다른 칸은 프로세스 경계로 보내지 않는다. 순서와 대상이 다르면 RPC 호출 전에 중단한다.
export function inspectCanonicalRows(rows, { nowMs = Date.now() } = {}) {
  const input = rows.map(({ id, kind, canonical_payload }) => {
    validatePayload(canonical_payload, kind);
    return { id, kind, canonical_payload };
  });
  if (!input.length) return [];
  const jsFallback = () => ({ rows: input.map(({ id, kind, canonical_payload }) => ({
    id, kind, verdict: inspectCanonicalJs(canonical_payload, kind, nowMs), sha256: sha256Hex(canonical_payload),
  })) });
  const { rows: results } = nativeResult(runNativeCommandSync({
    cmd: 'ledger-scrub', checkCommand: true, payload: { rows: input, nowMs }, jsFallback,
  }));
  if (!Array.isArray(results) || results.length !== input.length ||
      results.some((r, i) => r?.kind !== input[i].kind || r.id !== input[i].id ||
        !['SCRUBBED_VERIFIED', 'EXCLUDED_SENSITIVE'].includes(r.verdict) || !/^[a-f0-9]{64}$/.test(r.sha256))) {
    throw new Error('INVALID_SCRUB_RESPONSE');
  }
  return results;
}

export function inspectCanonicalPayload(text, kind, { nowMs = Date.now() } = {}) {
  // 단건에는 Windows 프로세스 시작 비용을 부과하지 않는다. 배치는 행 수와 무관하게 한 번 호출한다.
  if (parseNativeMode() !== 'require') {
    validatePayload(text, kind);
    return inspectCanonicalJs(text, kind, nowMs);
  }
  return inspectCanonicalRows([{ id: 'single', kind, canonical_payload: text }], { nowMs })[0].verdict;
}

const validLimit = n => Number.isInteger(n) && n >= 1 && n <= 500;
const validBatchCount = n => Number.isInteger(n) && n >= 1 && n <= 20;
const validScrubRow = r => r && typeof r.id === 'string' && r.id && TARGETS.has(r.kind) && typeof r.canonical_payload === 'string';

// c20 actual_sha와 같은 PostgreSQL 문자열을 받아 UTF-8 그대로 해시한다. JSON 재직렬화나 공백 정리를 하지 않는다.
function selectRows(limit) {
  if (!validLimit(limit)) throw new RangeError('INVALID_LIMIT');
  return `WITH candidates AS (
  (SELECT 'TRACE' AS kind, trace_id::text AS id, created_at,
    (state_snapshot::text || ':' || candidate_actions::text || ':' || chosen_action::text || ':' || coalesce(escalated_reason, '')) AS canonical_payload
   FROM engine.synk_decision_traces WHERE privacy_scrub_status = 'UNSCRUBBED'
   ORDER BY created_at ASC, trace_id ASC LIMIT ${limit})
  UNION ALL
  (SELECT 'SIGNAL' AS kind, signal_id::text AS id, recorded_at AS created_at,
    (modality || ':' || paralinguistic_features::text) AS canonical_payload
   FROM engine.synk_micro_signals WHERE privacy_scrub_status = 'UNSCRUBBED'
   ORDER BY recorded_at ASC, signal_id ASC LIMIT ${limit})
  UNION ALL
  (SELECT 'DIFF' AS kind, diff_id::text AS id, created_at,
    (ai_draft_payload::text || ':' || human_final_payload::text || ':' || rejected_alternatives::text || ':' || to_jsonb(taste_or_error_tags)::text) AS canonical_payload
   FROM engine.synk_human_diffs WHERE privacy_scrub_status = 'UNSCRUBBED'
   ORDER BY created_at ASC, diff_id ASC LIMIT ${limit})
), ranked AS (
  SELECT kind, id, canonical_payload,
    row_number() OVER (PARTITION BY kind ORDER BY created_at ASC, id ASC) AS rn, created_at
  FROM candidates
)
SELECT kind, id, canonical_payload FROM ranked
ORDER BY rn ASC, created_at ASC, kind ASC, id ASC LIMIT ${limit}`;
}

/** queryRows(sql) → 행 배열, callEdgeRpc(rpc, args) → 성공 시 반환, 실패 시 예외 또는 { ok: false }. */
export async function runScrubVerification({ queryRows, callEdgeRpc, limit = 200, maxBatches = 1,
  timeBudgetMs = 360_000, dryRun = false, concurrency = 8, clock = Date.now }) {
  const sql = selectRows(limit);
  // 단일 조회는 기존처럼 한도까지만 검사하고 기존 집계 키를 유지한다.
  if (maxBatches === 1) return verifyRows(await queryRows(sql), { callEdgeRpc, limit, dryRun, concurrency });
  return verifyBatches({ readBatch: () => queryRows(sql), callEdgeRpc, limit, maxBatches, timeBudgetMs,
    dryRun, concurrency, clock });
}

async function verifyBatches({ readBatch, callEdgeRpc, limit, maxBatches, timeBudgetMs, dryRun, concurrency, nowMs, clock }) {
  if (!validLimit(limit)) throw new RangeError('INVALID_LIMIT');
  if (!validBatchCount(maxBatches)) throw new RangeError('INVALID_MAX_BATCHES');
  if (!Number.isFinite(timeBudgetMs) || timeBudgetMs <= 0) timeBudgetMs = 360_000;
  const started = clock();
  const totals = { scanned: 0, verified: 0, excluded: 0, failed: 0, batches: 0 };
  const seenIds = new Set();
  let retryableFailure;
  async function applyVerdict(rpc, args) {
    // 연결이 끊기면 남은 행마다 타임아웃을 반복하지 않는다.
    if (retryableFailure) throw retryableFailure;
    try {
      return await callEdgeRpc(rpc, args);
    } catch (err) {
      if (err?.retryable === true) retryableFailure ??= err;
      throw err;
    }
  }

  try {
    while (totals.batches < maxBatches) {
      if (totals.batches && clock() - started >= timeBudgetMs) break;
      // 확정한 행은 미검증 큐에서 빠지므로 매번 맨 앞부터 읽는다.
      const rows = await readBatch();
      if (!Array.isArray(rows) || rows.length > limit) throw Error('INVALID_RESULT');
      const fresh = rows.filter(r => !validScrubRow(r) || !seenIds.has(`${r.kind}:${r.id}`));
      if (!fresh.length) break;
      for (const row of fresh) {
        if (validScrubRow(row)) seenIds.add(`${row.kind}:${row.id}`);
      }

      const batch = await verifyRows(fresh, { limit, dryRun, nowMs, concurrency, callEdgeRpc: applyVerdict });
      totals.batches++;
      totals.scanned += batch.scanned;
      totals.verified += batch.verified;
      totals.excluded += batch.excluded;
      totals.failed += batch.failed;
      if (retryableFailure) throw retryableFailure;
      if (!batch.ok || dryRun || rows.length < limit || batch.verified + batch.excluded === 0) break;
    }
  } catch (err) {
    err.scrubCounts = { ...totals };
    throw err;
  }
  return { ok: totals.failed === 0, dryRun, ...totals };
}

async function verifyRows(rows, { callEdgeRpc, limit, dryRun, concurrency, nowMs }) {
  if (!Array.isArray(rows)) throw new Error('INVALID_RESULT');
  const counts = { scanned: 0, verified: 0, excluded: 0, failed: 0 };
  const workers = Math.max(1, Math.min(16, Number.isSafeInteger(concurrency) ? concurrency : 8));
  // 워커들이 하나의 반복자를 공유한다. RPC가 끝난 워커가 남은 행을 하나씩 가져간다.
  const selected = rows.slice(0, limit);
  const valid = selected.filter(validScrubRow);
  counts.scanned = selected.length;
  counts.failed = selected.length - valid.length;
  const pending = inspectCanonicalRows(valid, { nowMs }).values();
  async function verify({ kind, id, verdict, sha256 }) {
    try {
      if (!dryRun) {
        const response = await callEdgeRpc(RPC, {
          p_target_kind: kind, p_target_id: id,
          p_expected_payload_sha256: '\\x' + sha256,
          p_scrub_status: verdict,
        });
        if (response === false || response?.ok === false || response?.error) throw new Error('RPC_FAILED');
      }
      if (verdict === 'SCRUBBED_VERIFIED') counts.verified++;
      else counts.excluded++;
    } catch { counts.failed++; }
  }
  await Promise.all(Array.from({ length: Math.min(workers, rows.length, limit) }, async () => {
    for (const row of pending) await verify(row);
  }));
  return { ok: counts.failed === 0, dryRun, ...counts };
}

/** DB에서는 조회만 한다. 로컬 정책과 별개로 보고서에는 집계 값만 남긴다. */
export async function collectLedgerSnapshot(queryRows, opts = {}) {
  const { ALLOWED_TASK_SIGNATURES, engineOf } = await import('./고유엔진주간증류.mjs');
  const { ENGINES } = await import('./고유엔진증류팩.mjs');
  const { extractionSql, rehearse, rehearseMultiEngine, runMultiEngineRehearsal, publishSovereignArtifacts } = await import('./결정론리허설.mjs');
  const verifiedByEngine = Object.fromEntries(ENGINES.map(id => [id, 0]));
  const rows = opts.snapshot ? opts.snapshot.verified_by_task : await queryRows(`SELECT task_signature, count(*) filter (
      where sovereign_model_id is null and model_provider_id is distinct from 'synk-sovereign' and frontier_assimilation_id is null
    )::int AS verified_count
    FROM engine.synk_decision_traces
    WHERE privacy_scrub_status = 'SCRUBBED_VERIFIED' AND actor_scope = 'SYSTEM_INTERNAL' AND synk_user_id IS NULL
    GROUP BY task_signature`);
  for (const { task_signature, verified_count } of rows) {
    if (!ALLOWED_TASK_SIGNATURES.has(task_signature)) continue;
    const engine = engineOf(task_signature);
    if (!Object.hasOwn(verifiedByEngine, engine)) continue;
    const count = Number(verified_count);
    if (!Number.isSafeInteger(count) || count < 0) throw Error('INVALID_LEDGER_COUNT');
    verifiedByEngine[engine] += count;
  }
  const data = opts.snapshot ?? (await queryRows(extractionSql))[0];
  const env = opts.env ?? process.env;
  const testing = process.env.NODE_TEST_CONTEXT || env.NODE_TEST_CONTEXT;
  const sync = !opts.snapshot && !opts.dryRun && !testing && (opts.serverSync || env.SYNK_AUTO_SOVEREIGN_SYNC === '1');
  const summary = { verifiedByEngine, ...(sync ? { serverSynced: false } : {}) };
  let legacy, multi, published = false;
  try {
    legacy = rehearse(data.observations, 'TIER4');
  } catch (e) {
    // 기존 단일 엔진의 5천 건 제한은 전체 원장을 읽는 네 엔진 발행에 적용하지 않는다.
    if (e.message !== 'TIER4_TOO_MANY_OBSERVATIONS') throw e;
  }
  if (!opts.dryRun) {
    try {
      const result = opts.snapshot ? rehearseMultiEngine(data.engine_observations, { nowMs: opts.nowMs })
        : await runMultiEngineRehearsal({ query: queryRows }, { nowMs: opts.nowMs });
      published = publishSovereignArtifacts(result, opts).published;
      if (opts.snapshot && !published) throw Error('SOVEREIGN_NOT_PUBLISHED');
      multi = result;
    } catch (err) {
      // PC는 기존 집계를 보존한다. 서버는 발행까지 끝나야 성공이다.
      if (opts.snapshot) throw err;
    }
  }
  if (published && sync) {
    // 경로를 주입한 회차도 방금 발행한 두 파일만 올린다. 실패해도 로컬 발행과 집계는 유효하다.
    try {
      const dir = path.join(opts.homeDir ?? os.homedir(), 'SYNK_보안');
      const child = spawnSync(process.execPath, [path.join(ROOT, 'tools', '자동화서버', '설치.mjs'), '--고유엔진동기화'], {
        timeout: 30_000, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', maxBuffer: 16 * 1024,
        env: { ...process.env,
          SYNK_SOVEREIGN_MANIFEST_PATH: opts.manifestPath ?? env.SYNK_SOVEREIGN_MANIFEST_PATH ?? path.join(dir, '고유엔진_매니페스트.json'),
          SYNK_SOVEREIGN_PACK_PATH: opts.packPath ?? env.SYNK_SOVEREIGN_PACK_PATH ?? path.join(dir, '고유엔진_정책팩.json') },
      });
      summary.serverSynced = !child.error && child.status === 0;
      if (!summary.serverSynced) summary.serverSyncError = sovereignSyncError(child.stderr);
    } catch (err) {
      summary.serverSyncError = sovereignSyncError(err);
    }
  }
  const report = multi ?? legacy;
  if (!report) return summary;
  const candidateRules = multi ? multi.canary.filter(r => r.promotable || r.outcome === 'CANDIDATE').length : legacy.pack.rules.length;
  const count = n => Number.isSafeInteger(Number(n)) && Number(n) >= 0 ? Number(n) : 0;
  return { ...summary, rehearsal: {
    status: candidateRules ? 'REHEARSAL_ONLY' : 'NO_CANDIDATE',
    eligible: report.eligible, skipped: report.skipped, candidateRules, canaryCount: report.canary.length,
    scrubbedTraces: count(data.scrubbed), humanDiffs: count(data.human),
    ...(multi ? { graduatedRules: multi.graduatedRules.length, activeEngines: multi.activeEngines.length } : {}),
  } };
}

/** 드레인 전용 자격으로만 읽고 확정한다. 원문, 개별 판정과 키는 보고에 넣지 않는다. */
export async function runAutonomousScrubAndPublish({ url, key, outDir = '/srv/synk-auto/sovereign',
  limit = 500, maxBatches = 6, timeBudgetMs = 360_000, dryRun = false, fetchImpl, nowMs = Date.now(),
  allowLocalhost = false, env = process.env, allowedRefs, timeoutMs, clock = Date.now } = {}) {
  const remote = { url, key, fetchImpl, allowLocalhost, env, allowedRefs, timeoutMs };
  const result = await verifyBatches({ limit, maxBatches, timeBudgetMs, dryRun, nowMs, clock, concurrency: 8,
    async readBatch() {
      const batch = await callTier4ReadRpc({ ...remote, rpc: 'system_fetch_unscrubbed_tier4_batch', args: { p_limit: limit } });
      return Array.isArray(batch) ? batch : batch?.rows;
    },
    callEdgeRpc: (rpc, args) => callRpc({ ...remote, rpc, args, useEdge: true }),
  });
  if (!result.ok || dryRun) return result;
  try {
    const { loadRehearsalSnapshot } = await import('./결정론리허설.mjs');
    const snapshot = await loadRehearsalSnapshot(remote);
    if (!Array.isArray(snapshot.verified_by_task)) throw Error('INVALID_LEDGER_COUNT');
    const ledger = await collectLedgerSnapshot(null, {
      snapshot, env, nowMs, serverArtifacts: true,
      manifestPath: path.join(outDir, '고유엔진_매니페스트.json'), packPath: path.join(outDir, '고유엔진_정책팩.json'),
    });
    return { ...result, ledger };
  } catch (err) {
    const { scanned, verified, excluded, failed, batches } = result;
    err.scrubCounts = { scanned, verified, excluded, failed, batches };
    throw err;
  }
}

function managementToken(env, root) {
  const token = env.SUPABASE_ACCESS_TOKEN?.trim();
  if (token) return token;
  for (const base of new Set([path.resolve(root), 공용작업본(root)])) {
    try {
      const file = path.resolve(base, '..', 'SYNK-talk', '.env');
      const value = parseEnv(fs.readFileSync(file, 'utf8')).SUPABASE_ACCESS_TOKEN?.trim();
      if (value) return value;
    } catch { /* 이 작업본 옆에 없으면 공용 작업본 옆도 확인한다. */ }
  }
  return null;
}

async function runConfigured({ url, dryRun, limit, maxBatches, serverSync }, { env, root, homeDir, fetchImpl, manifestPath, packPath }) {
  const config = loadSupabaseConfig(env, { homeDir });
  if (config?.mismatch) throw new Error('MISMATCHED_CREDENTIALS');
  const allowedRefs = env.SYNK_SUPABASE_ALLOWED_REFS?.trim() ? resolveAllowedSupabaseRefs(env) : [LIVE_PROJECT_REF];
  // 자격을 고를 때 빠진 키 없는 주소도 관리 API의 조회 대상과 일치해야 한다.
  const file = readJsonSafeSync(path.join(homeDir ?? os.homedir(), 'SYNK_보안', 'supabase-tier4-drain.json'), null);
  const candidates = [
    url, env.SYNK_SUPABASE_URL, env.SUPABASE_URL, config?.url,
    env.SUPABASE_PROJECT_REF?.trim() ? `https://${env.SUPABASE_PROJECT_REF.trim()}.supabase.co` : null,
    env.DRAMA_PILOT_PROJECT_REF?.trim() ? `https://${env.DRAMA_PILOT_PROJECT_REF.trim()}.supabase.co` : null,
    file?.url ?? file?.supabaseUrl ?? file?.SUPABASE_URL,
  ];
  const origins = new Set();
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) origins.add(assertSupabaseUrl(candidate, { allowedRefs }));
  }
  if (origins.size > 1) throw new Error('MISMATCHED_CREDENTIALS');
  const origin = origins.size === 1 ? [...origins][0] : assertSupabaseUrl(`https://${LIVE_PROJECT_REF}.supabase.co`, { allowedRefs });

  const token = managementToken(env, root);
  if (!token) return { ok: true, skipped: true, reason: 'no_management_token', scanned: 0, verified: 0, excluded: 0 };
  if (!dryRun && (!config?.key || !config?.url || assertSupabaseUrl(config.url, { allowedRefs }) !== origin)) {
    throw new Error('NO_MATCHING_CREDENTIALS');
  }
  const ref = new URL(origin).hostname.split('.')[0];
  const post = (endpoint, key, body, extraHeaders = {}) => fetchImpl(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, ...extraHeaders },
    body: JSON.stringify(body),
  });
  async function queryRows(query) {
    const res = await post(`https://api.supabase.com/v1/projects/${ref}/database/query`, token, { query, read_only: true });
    if (!res.ok) throw new Error('QUERY_FAILED');
    return res.json();
  }
  const result = await runScrubVerification({
    limit, maxBatches, dryRun, queryRows,
    async callEdgeRpc(rpc, args) {
      const res = await post(`${origin}/functions/v1/tier4-drain/${rpc}`, config.key, args, { apikey: config.key });
      const text = await res.text();
      if (!res.ok) return false;
      if (!text.trim()) return true;
      const body = JSON.parse(text);
      return body !== false && body?.ok !== false && !body?.error;
    },
  });
  // 검증이 실패한 회차는 기존 오류 응답과 호출 수를 유지한다.
  let ledger = null;
  if (!dryRun && result.ok) {
    try { ledger = await collectLedgerSnapshot(queryRows, { env, homeDir, manifestPath, packPath, serverSync }); } catch { ledger = null; }
  }
  return { ...result, ...(ledger ? { ledger } : {}) };
}

export async function main(argv = process.argv.slice(2), {
  env = process.env, root = ROOT, homeDir, fetchImpl = globalThis.fetch, log = console.log, manifestPath, packPath, outDir,
} = {}) {
  let options;
  try {
    const { values } = parseArgs({ args: argv, options: {
      한도: { type: 'string' }, 드라이런: { type: 'boolean', default: false }, 원격rpc: { type: 'boolean' },
      출력: { type: 'string' }, 배치: { type: 'string' },
      json: { type: 'boolean' }, url: { type: 'string' }, 서버동기화: { type: 'boolean', default: false },
    } });
    const raw = values.한도 ?? (values.원격rpc ? '500' : '200');
    const limit = Number(raw);
    const rawBatches = values.배치 ?? (values.원격rpc ? '6' : '1');
    const maxBatches = Number(rawBatches);
    if (!/^\d+$/.test(raw) || !validLimit(limit) || (values.출력 && !values.원격rpc)) return 2;
    if (!/^\d+$/.test(rawBatches) || !validBatchCount(maxBatches)) return 2;
    options = { limit, maxBatches, dryRun: values.드라이런, serverSync: values.서버동기화, json: values.json, url: values.url,
      remote: values.원격rpc, outDir: values.출력 ?? outDir };
  } catch { return 2; }

  let result;
  try {
    if (options.remote) {
      const config = loadSupabaseConfig(env, { homeDir });
      if (!config?.key || config.mismatch || (options.url && assertSupabaseUrl(options.url) !== assertSupabaseUrl(config.url)))
        throw Error('MISMATCHED_CREDENTIALS');
      result = await runAutonomousScrubAndPublish({ ...options, env, fetchImpl, url: config.url, key: config.key });
    } else result = await runConfigured(options, { env, root, homeDir, fetchImpl, manifestPath, packPath });
  } catch {
    // 에러 메시지나 응답 본문에 자격, 경로, 원문이 포함될 수 있다.
    result = { ok: false, scanned: 0, verified: 0, excluded: 0, failed: 1 };
  }
  if (options.json || result.skipped) log(JSON.stringify(result));
  else log(`${options.dryRun ? '[드라이런] ' : ''}검사 ${result.scanned}건, 확인 ${result.verified}건, 제외 ${result.excluded}건, 실패 ${result.failed}건`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
