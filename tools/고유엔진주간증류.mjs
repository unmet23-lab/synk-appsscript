#!/usr/bin/env node
// 고유 엔진 주간 역증류 폐루프(SYNK CORTEX 트랙 3, 2026-12-12).
//
//   node tools/고유엔진주간증류.mjs [--스풀 <경로>] [--출력 <폴더>] [--번들방 <폴더>] [--드라이런] [--json]
//
// 한 회차가 하는 일(Windows 예약 「SYNK 코텍스 주간증류」 매주 일요일 04:00, tools/코텍스원장예약설치.ps1):
//   ① 원장 드레인 — tools/원장드레인.mjs를 자식 프로세스로 돌린다(60초 시한).
//      --드라이런이거나 Supabase 자격이 없거나 불완전하면(URL만 있고 키 없음 등) 회차 전체가 드라이런이다(effectiveDryRun):
//      그 도구의 --드라이런 --json(네트워크 · 스풀 변경 없음)으로 대기 건수만 세고, ② 청소도 셈만 하며, ④ 리포트 파일도 쓰지 않는다.
//      끝 코드 0이어도 JSON의 ok가 true가 아니면 실패로 본다.
//      실전에서는 이어서 원장 스크럽을 검증한다. 이 단계의 실패는 요약에만 남긴다.
//   ② 만료 번들 청소 — tools/고유엔진증류팩.mjs 청소 --json으로 24시간 지난 로컬 추출 번들을 지운다(--드라이런이면 지우지 않고 셈만).
//      이 자식에는 Supabase 자격 · 솔트 · 비밀 꼴 환경을 넘기지 않는다.
//   ③ 스풀 · 엔진별 적격 현황 — seg-*.jsonl(본 스풀 · deferred/ · quarantine/)의 세그먼트 · 줄 수와 4대 고유 엔진별
//      태스크 시그니처 · 실행 계층 · 기록 종류를 센다. 원문 · 자유 텍스트 칸은 한 바이트도 옮기지 않는다.
//      시그니처는 닫힌 정본 목록(ALLOWED_TASK_SIGNATURES)에 있을 때만 이름을 싣고,
//      그 밖의 값은 원문도 해시도 남기지 않고 고정 버킷 'unregistered' 하나로만 센다(꼴이 틀리면 invalidSignature).
//      엔진 상세는 드레인 직전 기준이다. 적격 수는 드레인 전후와 조회에 성공한 원장 누적 수 중 가장 큰 값이다.
//   ④ 리포트 — --출력 폴더에 weekly-<서울 날짜>.json과 latest.json을 임시 파일 + rename으로 원자 저장한다.
//      드레인 전과 쓰기 직전에 폴더의 루트까지 조상 사슬과 두 최종 파일을 모두 먼저 검사해 고리(심볼릭 링크 · 정션)가 있으면 하나도 쓰지 않는다.
//      effectiveDryRun(--드라이런 또는 자격 부재 · 불완전)이면 아무 파일도 쓰거나 지우지 않고 JSON만 표준 출력에 낸다(기존 리포트 보존).
// 리포트에는 키 · 주소 · 경로 · 원문을 싣지 않는다(자격은 있음/없음과 출처 종류만).
// 끝 코드: 0 정상 · 2 인자 오류 · 1 오류.
// 시험: node --test tests/고유엔진주간증류_및_서버드레인.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadSupabaseConfig, parseSpoolForReport, recordToRpcCalls } from './원장드레인.mjs';
import { runNativeCommandSync, nativeResult } from './lib/cortex-native-bridge.mjs';
import { assertNoSymlinkChain as checkChain, formatKstDate, readJsonSafeSync, writeJsonAtomicSync } from './lib/cortex-common.mjs';
import { ENGINES, MIN_EFFECTIVE_SAMPLES, BUNDLE_PREFIX, isOwnBundle, isBundleExpired } from './고유엔진증류팩.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA = 'synk-cortex-weekly-refinery/v1';
export const DRAIN_TOOL = path.join(HERE, '원장드레인.mjs');
export const SCRUB_TOOL = path.join(HERE, '원장스크럽검증.mjs');
export const DISTILL_TOOL = path.join(HERE, '고유엔진증류팩.mjs');
export const CHILD_TIMEOUT_MS = 60_000;
const SEGMENT = /^seg-\d+-\d+\.jsonl$/;
const SPOOL_FOLDERS = Object.freeze({ active: '', deferred: 'deferred', quarantine: 'quarantine' });
// 원장드레인.mjs와 같은 꼴 — 이 밖의 값은 리포트에 옮기지 않고 _invalid로만 센다
const TASK_SIGNATURE = /^[a-z][a-z0-9_.-]{2,119}$/;
// 전화 · 주민 번호처럼 보이는 숫자열(하이픈 · 점 · 밑줄 · 공백으로 끊어 쓴 것 포함: 010-1234-5678, 010.1234.5678, 123-4567)이
// 시그니처에 섞이면 옮기지 않는다
const DIGIT_RUN = /(?:\d[\s._-]?){7,}/;
const EXECUTION_LAYERS = new Set(['L0_CODE', 'L1_SOVEREIGN_MODEL', 'L1_EXTERNAL_DECISION', 'L2_SYSTEM2_LLM', 'L3_HUMAN']);
const LAYER_ALIAS = Object.freeze({ L2_LLM: 'L2_SYSTEM2_LLM' });
const RECORD_KINDS = new Set(['taste_human_diff', 'decision_trace', 'delayed_reward', 'rpc']);
const SAFE_CODE = /^[A-Za-z0-9_]{1,64}$/;
const MAX_SIGNATURES = 50;
const UNASSIGNED = 'unassigned';
export const UNREGISTERED = 'unregistered';

// 닫힌 정본 시그니처 — 포집기가 실제로 스풀에 쓰는 값(고유학습포집.js signatureSlug 결과)과 고정 상수만.
//   고르심장부.js  taste.goreusim.<단계들 slug>   taste.pairwise.vote(2026-12-25에 걷은 맞대결심사의 옛 포집)
//   탈락컷보관.js  taste.rejected_cut.<DEFECTS slug>   guard.review.p0_resolved · p1_resolved(2026-12-25에 지운 옛 검수 도구의 지난 포집)
//   게시성과.js(captureDelayedReward) → 원장드레인.mjs  marketing.post_perf.<REWARD_HORIZONS 소문자>
// 여기 없는 값은 원문 · 해시 어느 것도 리포트에 옮기지 않는다(UNREGISTERED 버킷으로만 센다).
export const ALLOWED_TASK_SIGNATURES = new Set([
  ...['planning', 'storyboard', 'image', 'video', 'text', 'audio', 'model', 'screen', 'other'].map((s) => `taste.goreusim.${s}`),
  'taste.pairwise.vote', 'taste.final_check.verdict', 'taste.blind_aesthetic.verdict',
  ...['gaze', 'hand', 'logo', 'ratio', 'light', 'other'].map((s) => `taste.rejected_cut.${s}`),
  'guard.review.p0_resolved', 'guard.review.p1_resolved',
  'guard.sns_comment.safety', 'guard.comprehension.preflight', 'guard.test_weakening.verdict',
  'fluency.locale_prefilter.verdict', 'fluency.sns_comment.triage', 'fluency.coach_note.verdict',
  'motif.tip_triage.verdict', 'motif.contest_elig.verdict',
  'motif.collect_judge.verdict', 'motif.mail_triage.verdict',
  'motif.shift_triage.verdict', 'motif.phase0_eval.verdict', 'motif.origin_autonomy.cycle',
  ...['immediate', 'motif_zero_edit', 'd1_retention', 'd3_drama_transfer', 'd7_unassisted_transfer', 'd14_feature_outcome', 'level_audition',
    'offline_speech_success', 'funnel_conversion', 'ad_watch_72h', 'automation_zero_fault'].map((s) => `marketing.post_perf.${s}`),
  'ops.weekly_refinery',
]);

// 태스크 시그니처 머리 → 고유 엔진. 머리로 못 정하면 사업부로, 그래도 못 정하면 unassigned.
const SIGNATURE_ENGINE = Object.freeze([
  [/^(?:taste|contents|marketing|artist)\./, 'SYNK-Taste-1'],
  [/^(?:fluency|academy|speech|lang|language)\./, 'SYNK-Fluency-1'],
  [/^motif\./, 'SYNK-Motif-Policy-1'],
  [/^(?:guard|review|safety)\./, 'SYNK-Guard-1'],
]);
const UNIT_ENGINE = Object.freeze({ __proto__: null, CONTENTS: 'SYNK-Taste-1', MARKETING: 'SYNK-Taste-1', ARTIST: 'SYNK-Taste-1', ACADEMY: 'SYNK-Fluency-1' });

/** 기본 리포트 폴더 — Windows %LOCALAPPDATA%\synk\cortex-refinery, 그 밖 ~/.local/share/synk/cortex-refinery */
export function defaultOutputDir({ env = process.env, homeDir = os.homedir(), platform = process.platform } = {}) {
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local'), 'synk', 'cortex-refinery');
  return path.join(homeDir, '.local', 'share', 'synk', 'cortex-refinery');
}

/** 스풀 자리 — 원장드레인.mjs · 고유학습포집.js와 같은 규칙(--스풀 → SYNK_LEARNING_SPOOL_DIR → ~/SYNK_보안/원장스풀) */
export const defaultSpoolDir = ({ env = process.env, homeDir = os.homedir() } = {}) => env.SYNK_LEARNING_SPOOL_DIR || path.join(homeDir, 'SYNK_보안', '원장스풀');

export function parseArgs(argv) {
  const o = { dryRun: false, json: false };
  const names = { '--스풀': 'spoolDir', '--출력': 'outputDir', '--번들방': 'bundleDir' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--드라이런') o.dryRun = true;
    else if (a === '--json') o.json = true;
    else if (Object.hasOwn(names, a)) {
      const v = argv[++i];
      if (v === undefined || v === '' || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
      o[names[a]] = v;
    } else throw new Error('모르는 선택 또는 위치 인자(비노출)');   // 인자 원문(전화번호 · 키가 섞일 수 있다)은 되풀이하지 않는다
  }
  return o;
}

/** 서울 날짜(YYYY-MM-DD) */
export const seoulDate = formatKstDate;

/** 시그니처 · 사업부 → 엔진 */
export function engineOf(signature, businessUnit) {
  if (typeof signature === 'string') for (const [re, engine] of SIGNATURE_ENGINE) if (re.test(signature)) return engine;
  return (typeof businessUnit === 'string' && Object.hasOwn(UNIT_ENGINE, businessUnit) && UNIT_ENGINE[businessUnit]) || UNASSIGNED;
}

// 꼴이 맞는(서버가 받을) 시그니처인가 — 엔진 배정과 적격 판정에만 쓰고 리포트에는 옮기지 않는다
const wellFormed = (v) => typeof v === 'string' && TASK_SIGNATURE.test(v) && !DIGIT_RUN.test(v);
/** 리포트에 싣는 시그니처 이름 — 정본이면 그대로, 꼴만 맞는 미등록 값은 고정 버킷, 꼴이 틀리면 null */
export const safeSignature = (v) => (!wellFormed(v) ? null : ALLOWED_TASK_SIGNATURES.has(v) ? v : UNREGISTERED);
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 스풀 한 줄에서 집계에 쓰는 식별 칸만 뽑는다 — 원문 · 자유 텍스트 칸은 읽지도 옮기지도 않는다 */
export function classifyRecord(record) {
  if (!object(record)) return { kind: 'unknown', engine: UNASSIGNED, signature: null, layer: 'unknown', signatureValid: false };
  const rpc = record.rpcName !== undefined || record.rpcArgs !== undefined;
  const args = rpc && object(record.rpcArgs) ? record.rpcArgs : {};
  const kind = rpc ? 'rpc' : (RECORD_KINDS.has(record.recordKind) ? record.recordKind : 'unknown');
  const rawSig = rpc ? args.p_task_signature : record.taskSignature;
  const unit = rpc ? args.p_business_unit : record.businessUnit;
  let layer;
  if (rpc) layer = args.p_execution_layer;
  else if (kind === 'taste_human_diff') layer = record.source === 'review_patch_resolved' ? 'L2_SYSTEM2_LLM' : 'L3_HUMAN';
  else if (kind === 'decision_trace') layer = record.executionLayer;
  else if (kind === 'delayed_reward') layer = 'L0_CODE';
  layer = LAYER_ALIAS[layer] ?? layer;
  const effectiveSig = kind === 'delayed_reward' && rawSig === undefined && typeof record.rewardHorizon === 'string'
    ? `marketing.post_perf.${record.rewardHorizon.toLowerCase()}`
    : rawSig;
  const signature = safeSignature(effectiveSig);
  return {
    kind, signature, signatureValid: signature !== null,
    // 엔진은 꼴이 맞는 시그니처의 머리로 정한다(돌려주는 값은 고정 엔진 이름뿐 — 미등록 원문은 밖으로 나가지 않는다)
    engine: engineOf(signature === null ? (kind === 'delayed_reward' ? 'marketing.' : null) : effectiveSig, unit),
    layer: EXECUTION_LAYERS.has(layer) ? layer : 'unknown',
  };
}

// 셈 칸은 프로토타입 없는 객체에 자기 칸만 센다 — 'constructor' · 'toString' 같은 시그니처도 숫자 1부터 센다
const bump = (o, k, n = 1) => { o[k] = (Object.hasOwn(o, k) ? o[k] : 0) + n; };
const counter = () => Object.create(null);
const plain = (o) => Object.fromEntries(Object.entries(o));
const emptyEngine = () => ({ records: 0, deferred: 0, quarantined: 0, eligibleSamples: 0, invalidSignature: 0, wouldQuarantine: 0, taskSignatures: counter(), executionLayers: counter(), byKind: counter() });
const errorCode = (e) => (SAFE_CODE.test(e?.code ?? '') ? e.code : 'ERROR');

/** 상위 N개 시그니처만 남기고 나머지는 _other로 합친다 */
function capSignatures(map) {
  const rows = Object.entries(map).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const out = Object.fromEntries(rows.slice(0, MAX_SIGNATURES));
  const rest = rows.slice(MAX_SIGNATURES).reduce((s, [, n]) => s + n, 0);
  if (rest) out._other = rest;
  return out;
}

/**
 * ③ 스풀 집계. 경로 · 원문은 돌려주지 않는다.
 * 적격(eligibleSamples) = 본 스풀(보류 · 격리 밖)의 줄 가운데 꼴이 맞는 태스크 시그니처를 가지고, 드레인이 격리하지 않을(RPC로 바뀌는) 것.
 */
export function scanSpool(spoolDir) {
  const root = path.resolve(spoolDir);
  const convertible = (record) => { try { return recordToRpcCalls(record).length > 0; } catch { return false; } };
  const out = {
    exists: false, problem: null,
    segments: { active: 0, deferred: 0, quarantine: 0 }, records: { active: 0, deferred: 0, quarantine: 0 },
    unreadableLines: 0, skippedEntries: 0, folderErrors: {}, byKind: counter(), engines: Object.fromEntries([...ENGINES, UNASSIGNED].map((e) => [e, emptyEngine()])),
  };
  let st;
  try { st = fs.lstatSync(root); } catch (e) { if (e.code === 'ENOENT') return out; out.problem = `SPOOL_UNREADABLE_${SAFE_CODE.test(e.code ?? '') ? e.code : 'ERROR'}`; return out; }
  if (st.isSymbolicLink()) { out.problem = 'SPOOL_SYMLINK_REJECTED'; return out; }
  if (!st.isDirectory()) { out.problem = 'SPOOL_NOT_DIRECTORY'; return out; }
  out.exists = true;
  const segments = [];
  for (const [bucket, folder] of Object.entries(SPOOL_FOLDERS)) {
    const dir = folder ? path.join(root, folder) : root;
    if (folder) {
      let d;
      try { d = fs.lstatSync(dir, { throwIfNoEntry: false }); } catch (e) { out.skippedEntries++; out.folderErrors[bucket] = errorCode(e); continue; }   // EACCES · EPERM 등도 죽지 않고 진단에 남긴다
      if (!d) continue;
      if (d.isSymbolicLink() || !d.isDirectory()) { out.skippedEntries++; continue; }
    }
    let names;
    try { names = fs.readdirSync(dir).filter((n) => SEGMENT.test(n)).sort(); } catch (e) { out.skippedEntries++; out.folderErrors[bucket] = errorCode(e); continue; }
    for (const name of names) segments.push({ bucket, name });
  }
  const frame = runNativeCommandSync({
    cmd: 'spool-scan', workspaceRoot: root, timeoutMs: CHILD_TIMEOUT_MS,
    payload: { segments, allowedSignatures: [...ALLOWED_TASK_SIGNATURES] },
    jsFallback: () => null,
  });
  const native = nativeResult(frame);
  if (native) {
    out.segments = native.segments;
    out.skippedEntries += native.skippedEntries;
    out.unreadableLines += native.unreadableLines;
    for (const [[bucket, kind, engine, signature, layer, valid], count] of native.counts) {
      accumulate(bucket, { kind, engine, signature, layer, signatureValid: !!signature }, valid, count);
    }
  } else {
    for (const { bucket, name } of segments) {
      const file = path.join(root, SPOOL_FOLDERS[bucket], name);
      let text;
      try {
        const f = fs.lstatSync(file);
        if (!f.isFile()) { out.skippedEntries++; continue; }
        text = fs.readFileSync(file, 'utf8');
      } catch { out.skippedEntries++; continue; }
      out.segments[bucket]++;
      const { items, corrupt } = parseSpoolForReport(text);
      out.unreadableLines += corrupt.length;
      for (const record of items) accumulate(bucket, classifyRecord(record), bucket === 'active' && convertible(record), 1);
    }
  }
  function accumulate(bucket, c, valid, n) {
    out.records[bucket] += n;
    bump(out.byKind, c.kind, n);
    const e = out.engines[c.engine];
    if (bucket === 'active') e.records += n; else if (bucket === 'deferred') e.deferred += n; else e.quarantined += n;
    if (bucket === 'quarantine') return;
    bump(e.byKind, c.kind, n);
    bump(e.executionLayers, c.layer, n);
    if (c.signatureValid) bump(e.taskSignatures, c.signature, n); else e.invalidSignature += n;
    if (bucket !== 'active') return;
    if (!valid) e.wouldQuarantine += n;
    // 기존 결정에 잇는 사후 보상은 별도 표본이 아니다. 합성 부모를 만드는 게시 보상은 한 건으로 센다.
    else if (c.signatureValid && !(c.kind === 'delayed_reward' && /^(?:fluency|motif)\./.test(c.signature))) e.eligibleSamples += n;
  }
  for (const e of Object.values(out.engines)) { e.taskSignatures = capSignatures(e.taskSignatures); e.executionLayers = plain(e.executionLayers); e.byKind = plain(e.byKind); }
  out.byKind = plain(out.byKind);
  return nativeResult({ result: out, meta: frame.meta });
}

/**
 * 엔진별 MIN_EFFECTIVE_SAMPLES 대비 진행률.
 * postEngines(드레인 뒤 스냅샷)를 주면 엔진 상세는 드레인 직전(이번 회차가 본 표본) 기준으로 두고,
 * 같은 표본이 드레인 전후와 원장에 중복될 수 있어 가장 큰 값만 쓴다.
 */
const eligibleBasis = ledger => ledger ? 'max_pre_post_drain_and_ledger' : 'max_pre_post_drain';
export function engineReadiness(engines, postEngines = engines, verifiedByEngine) {
  return Object.fromEntries(ENGINES.map((id) => {
    const e = engines[id] ?? emptyEngine();
    const p = postEngines[id] ?? emptyEngine();
    const ledgerVerifiedSamples = verifiedByEngine?.[id] ?? 0;
    const eligible = Math.max(e.eligibleSamples, p.eligibleSamples, ledgerVerifiedSamples);
    const progress = Math.min(1, eligible / MIN_EFFECTIVE_SAMPLES);
    return [id, {
      ...e, eligibleSamples: eligible, eligibleBasis: eligibleBasis(verifiedByEngine),
      ...(verifiedByEngine ? { ledgerVerifiedSamples } : {}),
      preDrainActiveEligible: e.eligibleSamples, postDrainActiveEligible: p.eligibleSamples,
      postDrain: { records: p.records, deferred: p.deferred, quarantined: p.quarantined, wouldQuarantine: p.wouldQuarantine },
      minEffectiveSamples: MIN_EFFECTIVE_SAMPLES, progress: Math.round(progress * 1000) / 1000, readyForDistillation: eligible >= MIN_EFFECTIVE_SAMPLES,
    }];
  }));
}

/** 자식 노드 도구 하나 — 60초 시한. 표준 출력 마지막 JSON 줄만 돌려주고 오류 글은 바이트 수만 남긴다(키 · 경로 비노출) */
export function runNodeTool(tool, args, { env = process.env, cwd = path.dirname(tool), timeoutMs = CHILD_TIMEOUT_MS } = {}) {
  const r = spawnSync(process.execPath, [tool, ...args], { env, cwd, encoding: 'utf8', timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
  const timedOut = r.error?.code === 'ETIMEDOUT' || (r.signal === 'SIGTERM' && r.status === null);
  let json = null;
  for (const line of String(r.stdout || '').trim().split(/\r?\n/).reverse()) {
    if (!line.startsWith('{')) continue;
    try { json = JSON.parse(line); break; } catch { /* 다음 줄 */ }
  }
  return { code: r.status, timedOut, spawnError: r.error && !timedOut ? (SAFE_CODE.test(r.error.code ?? '') ? r.error.code : 'SPAWN_FAILED') : null, json, stderrBytes: Buffer.byteLength(String(r.stderr || '')) };
}

const DRAIN_NUMBERS = ['records', 'rpcCalls', 'wouldQuarantine', 'unreadable', 'sent', 'dropped', 'deferred', 'quarantined', 'expired', 'retained'];
/** 드레인 출력에서 셈과 짧은 코드만 남긴다 */
function drainSummary(j) {
  if (!object(j)) return {};
  const out = {};
  if (typeof j.ok === 'boolean') out.ok = j.ok;
  if (j.skipped === true) out.skipped = true;
  if (typeof j.reason === 'string' && SAFE_CODE.test(j.reason)) out.reason = j.reason;
  for (const k of DRAIN_NUMBERS) if (Number.isFinite(j[k])) out[k] = j[k];
  if (object(j.byKind)) out.byKind = Object.fromEntries(Object.entries(j.byKind).filter(([k, v]) => /^[a-z_]{1,40}$/.test(k) && Number.isFinite(v)));
  return out;
}

/** 자식에 넘길 환경 — homeDir을 바꿔 준 시험 · 운영 사본에서도 자식이 같은 홈을 보게 한다 */
function childEnv(env, homeDir) {
  const e = { ...env };
  if (homeDir && homeDir !== os.homedir()) { e.HOME = homeDir; e.USERPROFILE = homeDir; }
  return e;
}

// 청소 자식에는 Supabase 자격 · 솔트 · 그 밖의 비밀 꼴 환경을 하나도 넘기지 않는다
const SECRET_ENV = /SUPABASE|SECRET|TOKEN|PASSWORD|PASSWD|SALT|CREDENTIAL|PRIVATE|(?:^|_)KEY(?:$|_)|API_?KEY|AUTH|COOKIE|SESSION/i;
export const SECRET_ENV_NAMES = Object.freeze(['SYNK_SUPABASE_URL', 'SYNK_SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SYNK_LEARNING_LOCAL_SALT']);
export function purgeEnv(env, homeDir) {
  const e = childEnv(env, homeDir);
  for (const k of Object.keys(e)) if (SECRET_ENV.test(k)) delete e[k];
  for (const k of SECRET_ENV_NAMES) delete e[k];
  return e;
}

const SCRUB_ENV_NAMES = [
  'SYNK_SUPABASE_URL', 'SYNK_SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
  'SYNK_SOVEREIGN_MANIFEST_PATH', 'SYNK_SOVEREIGN_PACK_PATH',
  'SUPABASE_ACCESS_TOKEN', 'SYNK_SUPABASE_ALLOWED_REFS', 'DRAMA_PILOT_PROJECT_REF', 'SUPABASE_PROJECT_REF',
];
function scrubEnv(env, homeDir) {
  const src = env ?? process.env;
  const e = purgeEnv(src, homeDir);
  if (process.env.NODE_TEST_CONTEXT) e.NODE_TEST_CONTEXT = process.env.NODE_TEST_CONTEXT;
  for (const k of SCRUB_ENV_NAMES) if (src[k] !== undefined) e[k] = src[k];
  return e;
}

/** Supabase 자격 상태 — 키 · 주소 원문은 돌려주지 않는다. hasCredentials를 주면(시험 주입) 그 값을 따른다 */
export function credentialState({ env, homeDir, hasCredentials } = {}) {
  const config = loadSupabaseConfig(env, { homeDir });
  const found = !!(config && config.url && config.key && !config.mismatch);
  const usable = typeof hasCredentials === 'boolean' ? hasCredentials : found;
  const credentials = usable
    ? (found ? (config.from === 'env' ? 'env' : 'file') : 'injected')
    : (config?.mismatch ? 'mismatch' : config ? 'partial' : 'none');
  return { usable, credentials };
}

/** 회차 모드 — 자격이 없거나 불완전하면 --드라이런을 안 줬어도 회차 전체가 드라이런이다 */
export function runMode({ dryRun, env, homeDir, hasCredentials }) {
  const cred = credentialState({ env, homeDir, hasCredentials });
  return { ...cred, hasCredentials: cred.usable, requestedDryRun: Boolean(dryRun), effectiveDryRun: Boolean(dryRun || !cred.usable) };
}

/** ① 원장 드레인 */
export function drainStep({ spoolDir, dryRun, env, homeDir, hasCredentials, run = runNodeTool }) {
  const { usable, credentials } = credentialState({ env, homeDir, hasCredentials });
  const drainMode = dryRun ? 'dry_run' : usable ? 'live' : 'dry_run_no_credentials';
  const args = ['--스풀', spoolDir, ...(drainMode === 'live' ? [] : ['--드라이런']), '--json'];
  const r = run(DRAIN_TOOL, args, { env: childEnv(env, homeDir) });
  // 끝 코드 0이어도 JSON이 깨졌거나 ok가 true가 아니면 실패로 본다
  const ok = r.code === 0 && !r.timedOut && !r.spawnError && object(r.json) && r.json.ok === true;
  return {
    drainMode, credentials,
    ok, exitCode: r.code, timedOut: r.timedOut, ...(r.spawnError ? { error: r.spawnError } : {}), stderrBytes: r.stderrBytes, result: drainSummary(r.json),
  };
}

const REHEARSAL_COUNTS = ['eligible', 'skipped', 'candidateRules', 'canaryCount', 'scrubbedTraces', 'humanDiffs'];
const ledgerCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000;

// 자식의 키와 값을 그대로 복사하지 않는다. 두 집계 중 하나만 유효해도 독립적으로 쓸 수 있다.
function sanitizeLedger(ledger) {
  if (!object(ledger)) return null;
  const { verifiedByEngine, rehearsal } = ledger;
  const snapshot = {};
  if (object(verifiedByEngine) && ENGINES.some(id => ledgerCount(verifiedByEngine[id]))) {
    snapshot.verifiedByEngine = Object.fromEntries(ENGINES.map(id => [id, ledgerCount(verifiedByEngine[id]) ? verifiedByEngine[id] : 0]));
  }
  if (object(rehearsal) && ['REHEARSAL_ONLY', 'NO_CANDIDATE'].includes(rehearsal.status) &&
      REHEARSAL_COUNTS.every(k => ledgerCount(rehearsal[k]))) {
    snapshot.rehearsal = { status: rehearsal.status, ...Object.fromEntries(REHEARSAL_COUNTS.map(k => [k, rehearsal[k]])) };
    // 구판 자식의 집계도 유지한다. 두 새 칸은 함께 검증한 정수만 받는다.
    if (ledgerCount(rehearsal.graduatedRules) && ledgerCount(rehearsal.activeEngines) &&
        rehearsal.activeEngines <= Math.min(ENGINES.length, rehearsal.graduatedRules)) {
      snapshot.rehearsal.graduatedRules = rehearsal.graduatedRules;
      snapshot.rehearsal.activeEngines = rehearsal.activeEngines;
    }
  }
  return snapshot;
}

// 자식의 임의 문자열은 이유 코드로도 옮기지 않는다.
function scrubStep({ dryRun, env, homeDir, run = runNodeTool }) {
  const summary = { ran: false, ok: true, verified: 0, excluded: 0, skippedReason: null };
  if (dryRun) return { ...summary, skippedReason: 'dry_run' };
  try {
    // 스크럽 자식이 같은 읽기 전용 연결로 네 엔진을 리허설하고 정책과 매니페스트를 한 번만 발행한다.
    const r = run(SCRUB_TOOL, ['--json'], { env: scrubEnv(env, homeDir), timeoutMs: 240_000 });
    const ok = r.code === 0 && !r.timedOut && !r.spawnError && r.json?.ok === true;
    if (ok && r.json.skipped === true) {
      return { ...summary, skippedReason: r.json.reason === 'no_management_token' ? 'no_management_token' : 'skipped' };
    }
    const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 500 ? n : 0;
    return { ...summary, ran: !r.spawnError, ok, verified: count(r.json?.verified), excluded: count(r.json?.excluded),
      skippedReason: r.spawnError ? 'spawn_failed' : null, ledgerSnapshot: ok ? sanitizeLedger(r.json.ledger) : null };
  } catch {
    return { ...summary, ok: false, skippedReason: 'spawn_failed' };
  }
}

/** ② 만료 로컬 번들 청소(--드라이런이면 지우지 않고 지울 개수만 센다) */
export function purgeStep({ bundleDir, dryRun, env, homeDir, nowMs, run = runNodeTool }) {
  if (dryRun) {
    let wouldRemove = 0;
    const dir = bundleDir ? path.resolve(bundleDir) : path.join(path.resolve(HERE, '..'), '.tmp', '고유엔진증류');
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.startsWith(BUNDLE_PREFIX) && n.endsWith('.json')); } catch { /* 없음 */ }
    for (const n of names) {
      try {
        const f = path.join(dir, n);
        if (!fs.lstatSync(f).isFile()) continue;
        const b = readJsonSafeSync(f);
        if (isOwnBundle(b) && isBundleExpired(b, nowMs)) wouldRemove++;
      } catch { /* 번들인지 모르는 파일은 세지 않는다 */ }
    }
    return { ok: true, skipped: true, reason: 'dry_run', wouldRemove };
  }
  const r = run(DISTILL_TOOL, ['청소', ...(bundleDir ? ['--출력', path.resolve(bundleDir)] : []), '--json'], { env: purgeEnv(env, homeDir) });
  const removed = object(r.json) && Array.isArray(r.json.removed) ? r.json.removed.filter((n) => typeof n === 'string') : [];
  // 청소 도구는 {removed}만 내므로 ok는 없어도 되지만, JSON 객체가 아니거나 ok:false면 실패로 본다
  const ok = r.code === 0 && !r.timedOut && !r.spawnError && object(r.json) && r.json.ok !== false;
  return {
    ok, exitCode: r.code, timedOut: r.timedOut, ...(r.spawnError ? { error: r.spawnError } : {}), stderrBytes: r.stderrBytes,
    removed: removed.length, removedBundles: removed.filter((n) => n.startsWith(BUNDLE_PREFIX)).length,
  };
}

const rejected = (code) => Object.assign(new Error(code), { code });

/** mkdir 전에도 루트부터 존재하는 조상과 대상까지 정션을 확인한다. */
export function assertNoSymlinkChain(targetPath) {
  const abs = path.resolve(targetPath);
  try {
    checkChain(path.parse(abs).root, abs);
  } catch (e) {
    throw rejected(e.code === 'SYMLINK_REJECTED' ? 'OUTPUT_SYMLINK_REJECTED' : `OUTPUT_UNREADABLE_${errorCode(e)}`);
  }
}

/** 리포트 두 파일을 쓰기 전에 폴더 조상 사슬과 두 최종 파일 경로를 모두 먼저 검증한다(하나라도 걸리면 아무것도 쓰지 않는다) */
export function preflightOutput(dir, names) {
  const abs = path.resolve(dir);
  assertNoSymlinkChain(abs);
  const st = fs.lstatSync(abs, { throwIfNoEntry: false });
  if (st && !st.isDirectory()) throw rejected('OUTPUT_NOT_DIRECTORY');
  for (const name of names) {
    const f = fs.lstatSync(path.join(abs, name), { throwIfNoEntry: false });
    if (f && (f.isSymbolicLink() || !f.isFile())) throw rejected('OUTPUT_SYMLINK_REJECTED');
  }
  return abs;
}

/** 고리(심볼릭 링크 · 정션)를 거부하며 폴더를 만든다 — 조상 사슬까지 mkdir 전에 본다 */
function safeOutputDir(dir) {
  const abs = path.resolve(dir);
  assertNoSymlinkChain(abs);
  const st = fs.lstatSync(abs, { throwIfNoEntry: false });
  if (st && !st.isDirectory()) throw rejected('OUTPUT_NOT_DIRECTORY');
  if (!st) fs.mkdirSync(abs, { recursive: true, mode: 0o700 });
  return abs;
}

/** ④ 임시 파일에 다 쓴 뒤 rename으로 바꾼다. 대상이 고리면 거부한다 */
export function writeJsonAtomic(dir, name, value) {
  const abs = safeOutputDir(dir);
  const file = path.join(abs, name);
  preflightOutput(abs, [name]);
  try {
    writeJsonAtomicSync(file, value, { rootDir: abs });
  } catch (e) {
    if (e.code === 'SYMLINK_REJECTED') throw rejected('OUTPUT_SYMLINK_REJECTED');
    throw e;
  }
  return file;
}

/** 한 회차 전체 — 리포트 객체를 돌려준다(파일 쓰기는 main이 한다) */
export function buildReport({ spoolDir, bundleDir, dryRun, env, homeDir, nowMs, run, hasCredentials }) {
  // 자격이 없거나 불완전하면 드레인 · 청소 · (main의) 리포트 쓰기 모두 드라이런으로 맞춘다
  const mode = runMode({ dryRun, env, homeDir, hasCredentials });
  const effectiveDryRun = mode.effectiveDryRun;
  // 드레인 직전 스냅샷 — live 드레인이 본 스풀을 비워도 이번 회차가 본 표본을 잃지 않는다
  const pre = scanSpool(spoolDir);
  const drain = drainStep({ spoolDir, dryRun: mode.requestedDryRun, env, homeDir, hasCredentials: mode.hasCredentials, run });
  const { ledgerSnapshot, ...scrubVerification } = scrubStep({ dryRun: effectiveDryRun, env, homeDir, run });
  const purge = purgeStep({ bundleDir, dryRun: effectiveDryRun, env, homeDir, nowMs, run });
  const spool = scanSpool(spoolDir);
  const engines = engineReadiness(pre.engines, spool.engines, ledgerSnapshot?.verifiedByEngine);
  const { engines: _all, ...spoolRest } = spool;
  const unassigned = (all) => ({ records: all[UNASSIGNED].records, deferred: all[UNASSIGNED].deferred, quarantined: all[UNASSIGNED].quarantined });
  const folderErrors = { ...pre.folderErrors, ...spool.folderErrors };
  return {
    schema: SCHEMA, generatedAt: new Date(nowMs).toISOString(), date: seoulDate(nowMs), dryRun: effectiveDryRun, requestedDryRun: mode.requestedDryRun, drainMode: drain.drainMode,
    ok: drain.ok && purge.ok && !spool.problem && !pre.problem && Object.keys(folderErrors).length === 0,
    steps: { drain, purge },
    scrubVerification,
    ...(ledgerSnapshot?.rehearsal ? { ledgerRehearsal: ledgerSnapshot.rehearsal } : {}),
    // spool 맨 위 칸은 드레인 뒤(지금 남은) 스풀, preDrain은 드레인 직전 스냅샷. 엔진 상세는 드레인 직전 기준(eligibleSamples = max)
    snapshotBasis: { spool: 'post_drain', engines: 'pre_drain', eligibleSamples: eligibleBasis(ledgerSnapshot?.verifiedByEngine) },
    spool: {
      ...spoolRest, unassigned: unassigned(_all),
      preDrain: { exists: pre.exists, problem: pre.problem, segments: pre.segments, records: pre.records, unreadableLines: pre.unreadableLines, skippedEntries: pre.skippedEntries, folderErrors: pre.folderErrors, byKind: pre.byKind, unassigned: unassigned(pre.engines) },
    },
    engines,
    readyEngines: ENGINES.filter((id) => engines[id].readyForDistillation),
    privacy: { rawTextBytesExtracted: 0, secretsIncluded: false, pathsIncluded: false },
  };
}

export async function main(argv = process.argv.slice(2), { env = process.env, homeDir = os.homedir(), log = console.log, err = console.error, nowMs = Date.now(), run, hasCredentials } = {}) {
  let o;
  try { o = parseArgs(argv); } catch (e) { err(`받지 않음: ${e.message}`); return 2; }
  const spoolDir = path.resolve(o.spoolDir ?? defaultSpoolDir({ env, homeDir }));
  const outputDir = o.outputDir ?? defaultOutputDir({ env, homeDir });
  const reportNames = (nowDate) => [`weekly-${nowDate}.json`, 'latest.json'];
  // 자격 부재 · 불완전이면 --드라이런이 없어도 회차 전체를 드라이런으로(드레인 · 청소 셈만, 리포트 파일 쓰지 않음)
  const mode = runMode({ dryRun: o.dryRun, env, homeDir, hasCredentials });
  const effectiveDryRun = mode.effectiveDryRun;
  // 드레인 · 청소 전에 출력 자리를 먼저 본다 — 고리면 스풀을 서버로 보내기 전에 멈춘다
  if (!effectiveDryRun) {
    try { preflightOutput(outputDir, reportNames(seoulDate(nowMs))); } catch (e) { err(`리포트를 쓰지 못했다: ${errorCode(e)}`); return 1; }
  }
  let report;
  try { report = buildReport({ spoolDir, bundleDir: o.bundleDir, dryRun: o.dryRun, env, homeDir, nowMs, run, hasCredentials: mode.hasCredentials }); } catch (e) {
    err(`주간증류 실패: ${SAFE_CODE.test(e?.code ?? '') ? e.code : 'ERROR'}`);
    return 1;
  }
  if (effectiveDryRun || report.dryRun) { report.dryRun = true; log(JSON.stringify(report)); return report.ok ? 0 : 1; }
  try {
    // 두 파일을 쓰기 전에 폴더 조상 사슬과 두 최종 경로를 모두 다시 검증한다 — latest.json만 고리여도 weekly도 쓰지 않는다
    const names = reportNames(report.date);
    preflightOutput(outputDir, names);
    for (const name of names) writeJsonAtomic(outputDir, name, report);
  } catch (e) {
    err(`리포트를 쓰지 못했다: ${errorCode(e)}`);
    return 1;
  }
  if (o.json) log(JSON.stringify(report));
  else {
    const lines = ENGINES.map((id) => { const e = report.engines[id]; return `  ${id}: 적격 ${e.eligibleSamples}/${MIN_EFFECTIVE_SAMPLES}${e.readyForDistillation ? ' (증류 준비됨)' : ''}`; });
    log([`주간증류 ${report.date} · 드레인 ${report.drainMode} · 번들 청소 ${report.steps.purge.removed ?? 0}개 · 스풀 줄 ${report.spool.records.active}(보류 ${report.spool.records.deferred} · 격리 ${report.spool.records.quarantine})`, ...lines, `리포트: weekly-${report.date}.json · latest.json`].join('\n'));
  }
  return report.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, () => { console.error('주간증류 실패'); process.exitCode = 1; });
}
