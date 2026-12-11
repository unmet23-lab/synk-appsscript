#!/usr/bin/env node
// 기술 흡수 관문(2026-12-10) — 마스터 설계 7-4절 5단계 파이프라인(1~4단계 판정. 5단계 역증류는 tools/고유엔진증류팩.mjs).
//
//   Stage 1 0-Hour Radar         장기 하드웨어 → FROZEN_DROP. 호출 약관(license_and_tos_verified)과 역증류 허용(distillation_allowed, 확인 안 되면 false)을
//                                나눠 본다. 첫 100건 평가에 신규 유료 계약이 필요하면(requires_paid_benchmark) 사전 승인 전까지 BENCHMARK_APPROVAL_REQUIRED.
//   Stage 2 Proven × New         도메인 정본 자산(proven_method_anchor) 위에 새 부품만 얹는다. 없으면 MISSING_PROVEN_METHOD_ANCHOR.
//   Stage 3 골든셋 N ≥ 100 6축   표본 < 100 또는 파레토 관문 미달이면 REJECTED_WITH_REOPEN(+ reopen_trigger).
//   Stage 4 라우팅 · 카나리       유료 계약 · 성역 · 실사용자 데이터 외부 전송이면 APPROVAL_REQUIRED(approval_bundle_sha256 봉인, 대기 중 챔피언이 바뀌면
//                                reset_or_reject 재벤치마크). 그 밖은 CANARY_ASSIMILATED → CANARY_DRAINING(비행 중 0건) → 확정 관측 N ≥ 100 ·
//                                오류율 ≤ 2.0% · 최근 5건 연속 실패 없음이면 ACTIVE_ASSIMILATED. 연속 실패 ≥ 5, N ≥ 20에서 오류율 ≥ 5.0%,
//                                N ≥ 100 또는 72시간에 오류율 > 2.0% 고착이면 previous_champion_ref로 ROLLED_BACK.
// 비율은 모두 정수 교차곱으로 비교한다(errors·1000 ≤ total·20 등).
//
//   node tools/기술흡수관문.mjs <후보.json> [--json]      후보 JSON 하나를 1~4단계까지 판정한다(카나리 관측이 있으면 카나리 판정까지).
// 끝 코드: 0 진행 가능(SANDBOX · CANARY · ACTIVE) · 3 멈춤(승인 필요 · 기각 · 동결 · 롤백) · 2 쓰는 법 · 1 오류.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const kernel = await import(pathToFileURL(path.join(REPO, 'packages', 'origin-kernel', 'src', 'index.mjs')).href);
const { OS잠금 } = createRequire(import.meta.url)('./lib/OS잠금.js');

export const MIN_GOLDEN_SAMPLES = 100;
export const CANARY_MIN_OBS = 100;
export const CANARY_EARLY_MIN = 20;
export const CANARY_MAX_MS = 72 * 3600_000;
export const CONSECUTIVE_FAIL_TRIP = 5;

/** 도메인별 SYNK 정본 검증 자산(Stage 2). 후보의 proven_method_anchor가 이 가운데 하나를 짚어야 한다. */
export const PROVEN_METHOD_ANCHORS = Object.freeze({
  video: Object.freeze(['S01~S77 만족사례', 'cinema24 180도 셔터', '얼굴 좌우빛 정량 잣대']),
  learning: Object.freeze(['FSRS-6', '자모 비트벡터']),
  design: Object.freeze(['대표 홈페이지 흑백 에디토리얼 바닥선']),
  coding: Object.freeze(['워커기억주입', 'Red-to-Green 단언 게이트']),
});

const HW = /장기\s*하드웨어|long[-_\s]?term[-_\s]?hardware|frozen[_\s-]?drop/i;
const strictTrue = (v) => v === true;
const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

/**
 * 위험 플래그 — 반드시 명시적 boolean이어야 한다. 빠짐(undefined · null) · "true" · 1 · "1" 같은 값은 안전(false)으로 보지 않고
 * 스키마 오류로 거절한다(Fail-Closed). 허가 플래그(license · distillation)는 strictTrue로 따로 본다.
 */
export const RISK_FLAGS = Object.freeze(['requires_paid_benchmark', 'requires_paid_contract', 'touches_sanctuary', 'sends_user_data_external']);
export function invalidRiskFlags(c) {
  return RISK_FLAGS.filter((k) => typeof (c && c[k]) !== 'boolean');
}

/** 대상 파일 정규화 — 커널 경로 정규화 뒤 중복을 빼고 정렬한다(승인 지문에 들어가는 모양). */
export const normalizedTargetFiles = (files) => [...new Set((Array.isArray(files) ? files : []).map((f) => kernel.normalizeRepoPath(f)))].sort();

/**
 * GA1 · GA22 · GA23 · GA32 · r2 GA8 · GA17 · CA4 — 저장소 기준 실제 경로. 저장소 루트는 realpath로 먼저 정규화하고(조상 폴더의 링크 · 정션 오탐 방지),
 * 조각을 앞에서부터 한 단계씩 따라간다. 링크는 그 자리에서 읽어 지금 실제 폴더 기준으로 다시 조각 큐 앞에 넣고(깊이 ≤ 32),
 * `..`는 링크가 가리키는 실제 폴더에서 접는다. 매 단계의 실제 위치가 저장소 밖이면(링크 자체가 밖에 놓인 경우 포함) { ok: false, escaped: true }.
 * 절대 링크 대상은 파일시스템 루트에서 저장소의 조상 폴더만 지나 저장소로 내려올 때만 받는다. 풀 수 없으면 { ok: false, escaped: false }.
 * r3 GA4 · GA18 · GA24 — 링크 하나의 대상 조각을 다 걸은 자리(링크 자체의 도착점)가 저장소 안이어야 한다. 도착점이 저장소 밖 조상(/p)이면
 * 뒤에 입력 조각(R/a)이 남아 다시 들어오더라도 탈출로 거절한다(조상 통과는 링크 대상 조각 안에서만).
 */
const LINK_END = Symbol('link-end');
export function resolveTargetRealRel(relPath, repoRoot = REPO) {
  const escaped = { ok: false, escaped: true, realRel: null }, unresolved = { ok: false, escaped: false, realRel: null };
  try {
    const repoReal = fs.realpathSync.native(repoRoot), bases = [...new Set([repoReal, path.resolve(repoRoot)])];
    const relIn = (b, abs) => { const r = path.relative(b, abs); return r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r) ? r : null; };
    const inside = (abs) => relIn(repoReal, abs) !== null;
    // 저장소(실제 · 입력 경로)의 엄격한 조상 — 절대 링크 대상을 루트에서 내려올 때만 지나갈 수 있다
    const ancestor = (abs) => bases.some((b) => { const r = relIn(abs, b); return r !== null && r !== ''; });
    const raw = String(relPath ?? '').trim(), root0 = path.parse(raw).root;
    let cur = root0 ? path.resolve(root0) : repoReal, transit = !!root0, hops = 0;
    const queue = raw.slice(root0.length).split(/[\\/]+/);
    while (queue.length) {
      const seg = queue.shift();
      if (seg !== null && typeof seg === 'object' && seg.kind === LINK_END) {
        // 링크 도착점 — 바깥 절대 링크의 조상 통과 중에 만난 링크만 조상에서 끝날 수 있다
        if (inside(cur)) transit = false;
        else if (!(seg.outerTransit && ancestor(cur))) return escaped;
        continue;
      }
      if (seg === '' || seg === '.') continue;
      if (seg === '..') { const up = path.dirname(cur); if (!inside(up)) return escaped; cur = up; transit = false; continue; }
      const next = path.join(cur, seg);
      if (inside(next)) transit = false; else if (!(transit && ancestor(next))) return escaped;
      let st;
      try { st = fs.lstatSync(next); } catch (e) {
        if (e.code !== 'ENOENT' || transit) return unresolved;
        // 아직 없는 경로 — 남은 조각은 링크가 있을 수 없다. 없는 폴더 뒤 `..`는 OS마다 풀이가 달라 확인할 수 없는 경로로 본다
        const rest = queue.filter((x) => typeof x === 'string' && x !== '' && x !== '.');
        if (rest.includes('..')) return unresolved;
        cur = path.join(next, ...rest);
        break;
      }
      if (st.isSymbolicLink()) {
        if (++hops > 32) return unresolved;
        // GA7 — 링크 대상은 파일시스템 구분자로만 나눈다(POSIX의 `dir\Alias`는 파일명 하나)
        const link = fs.readlinkSync(next), lr = path.parse(link).root;
        // 상대 링크는 링크가 놓인 실제 폴더(cur)에서, 절대 링크는 루트에서 조상만 지나 다시 걷는다
        const outerTransit = transit;
        if (lr) { cur = path.resolve(lr); transit = true; }
        queue.unshift(...String(lr ? link.slice(lr.length) : link).split(process.platform === 'win32' ? /[\\/]+/ : /\/+/), { kind: LINK_END, outerTransit });
        continue;
      }
      if (!st.isDirectory() && queue.some((x) => typeof x === 'string' && x !== '' && x !== '.')) return unresolved;
      cur = next;
    }
    const r = relIn(repoReal, cur);
    if (r === null) return escaped;
    return r ? { ok: true, escaped: false, realRel: r.split(path.sep).join('/') } : unresolved;
  } catch { return unresolved; }
}
/** GA3 — 대상 파일 전부가 저장소 안 실제 경로로 풀리는가(target_files 빠짐은 대상 없음). */
export const targetFilesResolvable = (c, repoRoot = REPO) => c.target_files === undefined
  || (Array.isArray(c.target_files) && !invalidTargetFiles(c) && c.target_files.every((f) => resolveTargetRealRel(f, repoRoot).ok));
const resolvedTargetFiles = (files, repoRoot) => normalizedTargetFiles(files).map((f) => [f, resolveTargetRealRel(f, repoRoot).realRel]);
/** GA5 — 검증 저장소의 실제 정규화 경로(지문에 함께 봉인한다). */
const repoRealRoot = (repoRoot) => { try { return fs.realpathSync.native(repoRoot); } catch { return null; } };
/** GA6 — 대상 파일 가운데 저장소 밖 · 풀 수 없는 것이 하나라도 있는가. */
const externalTargets = (c, repoRoot) => Array.isArray(c.target_files) && c.target_files.some((f) => { const r = resolveTargetRealRel(f, repoRoot); return !r.ok || r.escaped || r.realRel === null; });

/** 유료 평가 사전 승인 지문 — 후보 ID · 공급자 · 비용 상한 · 정렬된 대상 파일을 함께 봉인한다. */
export function benchmarkApprovalFingerprint(c, repoRoot = REPO) {
  return sha256(canonical({
    kind: 'paid_benchmark_preapproval', assimilation_id: c.assimilation_id, candidate_version: c.candidate_version ?? null, candidate_name: c.candidate_name, candidate_provider_id: c.candidate_provider_id,
    benchmark_cost_cap_usd: c.benchmark_cost_cap_usd, target_files: normalizedTargetFiles(c.target_files), resolved_target_files: resolvedTargetFiles(c.target_files, repoRoot),
    repo_real_root: repoRealRoot(repoRoot),
  }));
}

// GD4 — 호출자가 바꿀 수 있는 USERPROFILE · HOME이 아니라 OS 계정 정보의 홈을 쓴다
// GB10 — CLI(allowEnv: false)는 OS 계정 홈을 못 읽으면 환경변수 홈으로 빠지지 않고 null(키 미확인)
const ownerHome = (allowEnv = true) => { try { const h = os.userInfo().homedir; if (h) return h; } catch { /* 계정 정보 없음 */ } return allowEnv ? os.homedir() : null; };
export const OWNER_KEY_FILE = (allowEnv = true) => { const h = ownerHome(allowEnv); return h ? path.join(h, 'SYNK_보안', '오리진', '소유자승인키.txt') : null; };
/**
 * GD5 · GA44 — 소유자 승인 서명 키. 프로그래밍 API가 명시 주입한 options.ownerSecret → 소유자 보안 키 파일(비어 있지 않으면 정본)
 * → (allowEnv일 때만) SYNK_OWNER_APPROVAL_SECRET. CLI는 allowEnv: false로 불러 호출자가 환경변수로 자기 서명을 통과시키지 못하게 한다.
 */
export function ownerApprovalSecret(ownerSecret = null, { allowEnv = true, keyFile = OWNER_KEY_FILE(allowEnv) } = {}) {
  if (typeof ownerSecret === 'string' && ownerSecret) return ownerSecret;
  try { const t = keyFile ? fs.readFileSync(keyFile, 'utf8').trim() : ''; if (t) return t; } catch { /* 파일 없음 */ }
  if (allowEnv && process.env.SYNK_OWNER_APPROVAL_SECRET) return process.env.SYNK_OWNER_APPROVAL_SECRET;
  return null;
}
/** 승인 서명 — HMAC-SHA256(키, 승인 지문 | 승인자). */
export const ownerApprovalSignature = (fingerprint, approvedBy, secret) => crypto.createHmac('sha256', secret).update(`${fingerprint}|${approvedBy}`, 'utf8').digest('hex');

const hmacEqual = (wantHex, gotHex) => {
  const want = Buffer.from(wantHex, 'hex');
  const got = Buffer.from(typeof gotHex === 'string' ? gotHex : '', 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
};
/** GD1 — 헌장 승인 서명: HMAC-SHA256(키, 종류 · 승인자 · 묶음 지문 · 후보 · 기준 챔피언). */
export const ownerAssimilationSignature = ({ approvedBy, bundleSha256, candidateId, baselineChampionId }, secret) => crypto.createHmac('sha256', secret)
  .update(canonical({ kind: 'assimilation_owner_approval', approvedBy, bundleSha256, candidateId, baselineChampionId }), 'utf8').digest('hex');
/** 소유자 승인 기록 { approvedBy, bundleSha256, candidateId, baselineChampionId, signature }가 이 승인 대기에 묶였는지 본다(환경변수 키는 받지 않는다). */
export function verifyOwnerApproval(approval, { bundleSha256, candidateId, baselineChampionId }, { ownerSecret = null, keyFile = OWNER_KEY_FILE(false) } = {}) {
  if (!approval || typeof approval !== 'object' || typeof approval.signature !== 'string' || !approval.signature.trim()) return { ok: false, action: 'missing_owner_signature' };
  const secret = ownerApprovalSecret(ownerSecret, { allowEnv: false, keyFile });
  if (!secret) return { ok: false, action: 'missing_owner_signature', reason: '소유자 승인 서명 키가 없다' };
  const bound = typeof approval.approvedBy === 'string' && !!approval.approvedBy.trim() && typeof candidateId === 'string' && !!candidateId
    && approval.bundleSha256 === bundleSha256 && approval.candidateId === candidateId && approval.baselineChampionId === baselineChampionId;
  return bound && hmacEqual(ownerAssimilationSignature(approval, secret), approval.signature.trim()) ? { ok: true } : { ok: false, action: 'reject_signature_mismatch' };
}

/** CC1 — ID · 판본의 앞뒤 공백은 스키마 위반. */
const untrimmedIds = (c) => ['assimilation_id', 'baseline_champion_id', 'candidate_version', 'baseline_champion_version'].filter((k) => typeof c?.[k] === 'string' && c[k] !== c[k].trim());
/** GD6 · GA22 — target_files는 빠지거나, 정규화 뒤에도 비지 않는 경로 문자열의 배열이어야 한다(' ' · '' · '.'은 스키마 위반). */
export const invalidTargetFiles = (c) => c.target_files !== undefined && (!Array.isArray(c.target_files)
  || c.target_files.some((f) => typeof f !== 'string' || !f.trim() || !kernel.normalizeRepoPath(f)));

/**
 * 유료 평가 승인 증빙 검사 — 후보 JSON 안의 자가 선언(benchmark_approved_by_owner)은 믿지 않는다.
 * 별도 원장의 승인 기록 { kind: 'paid_benchmark_preapproval', assimilation_id, benchmark_cost_cap_usd, target_files, approval_fingerprint, approved_by } 이
 * 후보 ID · 비용 상한 · 정렬된 대상 파일까지 지문으로 일치해야 한다.
 */
export function verifyBenchmarkApproval(c, record, { ownerSecret = null, allowEnvSecret = true, repoRoot = REPO } = {}) {
  if (!record || typeof record !== 'object') return { ok: false, why: '승인 기록 없음' };
  if (record.kind !== 'paid_benchmark_preapproval') return { ok: false, why: '승인 기록 종류가 다르다' };
  if (typeof record.approved_by !== 'string' || !record.approved_by.trim()) return { ok: false, why: '승인자 없음' };
  if (record.assimilation_id !== c.assimilation_id) return { ok: false, why: '후보 ID 불일치' };
  if (!nonEmpty(c.candidate_version)) return { ok: false, why: '후보 판본(candidate_version)이 없다' }; // GC7
  if (typeof c.benchmark_cost_cap_usd !== 'number' || !Number.isFinite(c.benchmark_cost_cap_usd) || c.benchmark_cost_cap_usd <= 0) return { ok: false, why: '후보에 비용 상한(benchmark_cost_cap_usd)이 없다' };
  if (record.benchmark_cost_cap_usd !== c.benchmark_cost_cap_usd) return { ok: false, why: '비용 상한 불일치' };
  if (canonical(normalizedTargetFiles(record.target_files)) !== canonical(normalizedTargetFiles(c.target_files))) return { ok: false, why: '대상 파일 불일치' };
  if (externalTargets(c, repoRoot)) return { ok: false, why: '저장소 밖 · 풀 수 없는 대상 파일' };
  if (record.approval_fingerprint !== benchmarkApprovalFingerprint(c, repoRoot)) return { ok: false, why: '승인 지문 불일치' };
  const secret = ownerApprovalSecret(ownerSecret, { allowEnv: allowEnvSecret });
  if (!secret) return { ok: false, why: '소유자 승인 서명 키가 없다' };
  if (!hmacEqual(ownerApprovalSignature(record.approval_fingerprint, record.approved_by, secret), record.owner_signature)) return { ok: false, why: '소유자 승인 서명(owner_signature) 불일치' };
  return { ok: true };
}

/** Stage 1. opts.benchmarkApproval — 별도 원장에서 읽은 유료 평가 승인 기록. */
export function stage1Radar(c, { benchmarkApproval = null, ownerSecret = null, allowEnvSecret = true, repoRoot = REPO } = {}) {
  if (!c || typeof c !== 'object') return { status: 'REJECTED_WITH_REOPEN', reason: 'INVALID_CANDIDATE' };
  if (c.category === 'long_term_hardware' || c.category === 'frozen_drop' || HW.test(`${c.category || ''} ${c.candidate_name || ''} ${c.summary || ''}`)) {
    return { status: 'FROZEN_DROP', reason: '장기 하드웨어는 완전 동결(frozen_drop)' };
  }
  const license = strictTrue(c.license_and_tos_verified);
  const distillation = strictTrue(c.distillation_allowed); // 확인 안 됨 · 상용 약관 제한 → false(Fail-Closed)
  const badFlags = invalidRiskFlags(c);
  if (badFlags.length) return { status: 'REJECTED_WITH_REOPEN', reason: 'INVALID_RISK_FLAG_SCHEMA', invalid_flags: badFlags, distillation_allowed: distillation, reopen_trigger: `위험 플래그(${badFlags.join(', ')})를 명시적 true · false로 다시 낸다` };
  if (untrimmedIds(c).length) return { status: 'REJECTED_WITH_REOPEN', reason: 'UNTRIMMED_ID_SCHEMA', distillation_allowed: distillation, reopen_trigger: `앞뒤 공백 없는 ID · 판본(${untrimmedIds(c).join(', ')})으로 다시 낸다` };
  if (invalidTargetFiles(c)) return { status: 'REJECTED_WITH_REOPEN', reason: 'INVALID_TARGET_FILES_SCHEMA', distillation_allowed: distillation, reopen_trigger: 'target_files를 문자열 배열로 다시 낸다' };
  // GA6 — 유료 벤치 사전 승인 · 벤치 진입 전에 외부 · 미해석 대상을 거절한다(Stage 4까지 기다리지 않는다)
  if (externalTargets(c, repoRoot)) return { status: 'REJECTED', reason: 'INVALID_OR_EXTERNAL_TARGET_PATH', distillation_allowed: distillation, reopen_trigger: 'target_files를 저장소 안에서 실제 경로로 풀리는 파일로 다시 낸다' };
  if (!license) return { status: 'REJECTED_WITH_REOPEN', reason: 'UNVERIFIED_TOS_OR_LICENSE_BLOCKED', license_and_tos_verified: false, distillation_allowed: distillation, reopen_trigger: '상업 이용 · 입력 비학습 · 봇 자동화 약관 확인' };
  if (c.requires_paid_benchmark === true) {
    const v = verifyBenchmarkApproval(c, benchmarkApproval, { ownerSecret, allowEnvSecret, repoRoot });
    if (!v.ok) return { status: 'BENCHMARK_APPROVAL_REQUIRED', reason: `첫 100건 평가에 신규 유료 계약 — 비용 상한을 적은 사전 평가 승인 기록이 먼저다(${v.why})`, benchmark_approval_fingerprint: benchmarkApprovalFingerprint(c, repoRoot), license_and_tos_verified: true, distillation_allowed: distillation };
  }
  return { status: 'SANDBOX_BENCHMARKING', license_and_tos_verified: true, distillation_allowed: distillation };
}

/** Stage 2. */
export function stage2Compose(c) {
  const anchors = PROVEN_METHOD_ANCHORS[c.tech_domain];
  const anchor = Array.isArray(c.proven_method_anchor) ? c.proven_method_anchor.map(String).join(' + ') : String(c.proven_method_anchor || '').trim();
  // 부분 문자열이 아니라 항목 일치 — '+' · ',' · '·' · '|' · ';'로 나눈 모든 항목이 등록된 정본 앵커와 정확히 같아야 한다(FSRS-60 ≠ FSRS-6)
  const tokens = anchor.split(/\s*(?:\+|,|·|\||;)\s*/).map((t) => t.trim()).filter(Boolean);
  if (!anchor || !anchors || !tokens.length || !tokens.every((t) => anchors.includes(t))) {
    return { ok: false, status: 'REJECTED_WITH_REOPEN', reason: 'MISSING_PROVEN_METHOD_ANCHOR', reopen_trigger: `도메인(${c.tech_domain || '?'}) 정본 자산 위에 새 부품만 얹은 하이브리드로 다시 낸다` };
  }
  return { ok: true, compound_challenger: { base: anchor, new_component: String(c.candidate_name || ''), domain: c.tech_domain } };
}

/** r2 GA18 · CA9 — 원자료 집계 허용 오차. */
export const RAW_EVIDENCE_TOLERANCE = 1e-6;
export const RAW_EVIDENCE_MIN_RECORDS = 20;
/**
 * 골든셋 원자료 레코드 → 한쪽 집계. 레코드 모양: { challenger: { scores: { 축: 0~1 }, highRisk: bool, highRiskFn: bool }, champion: { … } }.
 * scores는 축별 평균, highRiskFnCount는 highRiskFn 건수(highRisk인 표본만), evalHighRiskTotal은 highRisk 건수.
 */
export function aggregateRawEvidenceSide(records, side) {
  const rows = records.map((r) => r?.[side]);
  if (!rows.length || rows.some((x) => !x || typeof x !== 'object' || !x.scores || typeof x.scores !== 'object' || Array.isArray(x.scores))) return null;
  const axes = Object.keys(rows[0].scores).sort();
  if (!axes.length || rows.some((x) => canonical(Object.keys(x.scores).sort()) !== canonical(axes) || axes.some((k) => typeof x.scores[k] !== 'number' || !Number.isFinite(x.scores[k])))) return null;
  if (rows.some((x) => typeof x.highRisk !== 'boolean' || typeof x.highRiskFn !== 'boolean' || (x.highRiskFn && !x.highRisk))) return null;
  const scores = Object.fromEntries(axes.map((k) => [k, rows.reduce((s, x) => s + x.scores[k], 0) / rows.length]));
  const highRiskFnCount = rows.filter((x) => x.highRiskFn).length, evalHighRiskTotal = rows.filter((x) => x.highRisk).length;
  return { scores, highRiskFnCount, evalHighRiskTotal, sampleCount: rows.length };
}
/**
 * r3 GA9 · GA25 · GA30 — 신뢰 평가 실행 기록. 평가기가 골든셋을 실제로 돌린 뒤 { evalRunId, candidateId(assimilationId), rawEvidenceSha256, rawEvidencePath? }를
 * 남긴다. 제출자가 후보 · 벤치 JSON 안에 원자료와 그 지문을 함께 꾸며 넣어도 이 기록에 없으면 Stage 3을 통과하지 못한다(UNTRUSTED_RAW_EVIDENCE).
 * 출처: 이 프로세스의 평가 실행기가 recordTrustedEvalRun으로 등록한 기록 + 호출자가 넘긴 신뢰 평가 원장(options.trustedEvalManifest · CLI --평가원장).
 */
const trustedEvalRuns = [];
const isHex64 = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/i.test(v);
function evalRunEntry(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const cid = e.candidateId ?? e.assimilationId ?? e.assimilation_id;
  if (typeof e.evalRunId !== 'string' || !e.evalRunId.trim() || typeof cid !== 'string' || !cid.trim() || !isHex64(e.rawEvidenceSha256)) return null;
  if (e.rawEvidencePath !== undefined && e.rawEvidencePath !== null && (typeof e.rawEvidencePath !== 'string' || !e.rawEvidencePath.trim())) return null;
  return Object.freeze({ evalRunId: e.evalRunId.trim(), candidateId: cid.trim(), rawEvidenceSha256: e.rawEvidenceSha256.toLowerCase(), rawEvidencePath: e.rawEvidencePath ?? null });
}
/** 평가 실행기가 부른다 — 이 프로세스의 신뢰 평가 기록에 한 건을 더한다(모양이 틀리면 던진다). */
export function recordTrustedEvalRun(entry) {
  const e = evalRunEntry(entry);
  if (!e) throw new Error('INVALID_TRUSTED_EVAL_RUN — { evalRunId, candidateId, rawEvidenceSha256(64 hex) }가 필요하다');
  trustedEvalRuns.push(e);
  return e;
}
/** 신뢰 평가 원장 모양 → 항목 배열. 배열 · { runs: [...] } · JSONL을 받는다. 한 줄이라도 틀리면 null(Fail-Closed). */
export function parseTrustedEvalManifest(v) {
  let list = v;
  if (typeof v === 'string') {
    const t = v.replace(/^\uFEFF/, '').trim();
    if (!t) return [];
    // 배열 JSON · { runs } JSON · 한 줄 이상의 JSONL(한 줄짜리 항목 포함)
    let whole;
    try { whole = JSON.parse(t); } catch { whole = undefined; }
    if (Array.isArray(whole) || (whole && typeof whole === 'object' && Object.hasOwn(whole, 'runs'))) list = whole;
    else { try { list = t.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l)); } catch { return null; } }
  }
  if (list && typeof list === 'object' && !Array.isArray(list)) list = list.runs;
  if (!Array.isArray(list)) return null;
  const out = list.map(evalRunEntry);
  return out.every(Boolean) ? out : null;
}
export const evalLedgerOf = (root) => path.join(root, '.tmp', '기술흡수', '평가원장.json');
/** 원자료 지문(과 후보)에 맞는 신뢰 평가 기록 하나. 없으면 null. */
function trustedEvalFor(sha, candidateId, manifest) {
  const given = manifest == null ? [] : parseTrustedEvalManifest(manifest) ?? [];
  const want = String(sha).toLowerCase();
  return [...trustedEvalRuns, ...given].find((e) => e.rawEvidenceSha256 === want && (candidateId == null || e.candidateId === candidateId)) ?? null;
}

/** 원자료 바이트 — 인라인 bench.rawEvidence(JSONL · JSON 문자열) 또는 저장소 안 실존 파일 bench.rawEvidencePath. */
function rawEvidenceBytes(bench, repoRoot) {
  if (typeof bench.rawEvidence === 'string') return { bytes: Buffer.from(bench.rawEvidence, 'utf8') };
  if (bench.rawEvidence !== undefined && bench.rawEvidence !== null) return { why: 'rawEvidence는 원자료 바이트 문자열이어야 한다' };
  if (typeof bench.rawEvidencePath !== 'string' || !bench.rawEvidencePath.trim()) return { why: '원자료(rawEvidence · rawEvidencePath)가 없다' };
  const r = resolveTargetRealRel(bench.rawEvidencePath, repoRoot);
  if (!r.ok) return { why: '원자료 경로가 저장소 안 실제 파일로 풀리지 않는다' };
  try { return { bytes: fs.readFileSync(path.join(fs.realpathSync.native(repoRoot), ...r.realRel.split('/'))) }; } catch { return { why: '원자료 파일을 읽지 못했다' }; }
}
const parseRawRecords = (text) => {
  const t = text.replace(/^﻿/, '').trim();
  if (!t) return null;
  try { if (t.startsWith('[')) { const a = JSON.parse(t); return Array.isArray(a) ? a : null; } return t.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l)); } catch { return null; }
};
/**
 * 원자료 실물 검증 — 바이트 SHA-256 = rawEvidenceSha256, 레코드 수 = sampleCount(≥ 20), 레코드로 다시 낸 양측 집계 = 제출 수치(오차 1e-6),
 * 그리고 r3 GA9 — 그 지문이 신뢰 평가 실행 기록(후보 ID까지)에 있어야 한다.
 */
export function verifyRawEvidence(bench, { repoRoot = REPO, trustedEvalManifest = null, candidateId = null } = {}) {
  const fail = (reason, detail) => ({ ok: false, reason, detail });
  if (!bench || typeof bench !== 'object') return fail('RAW_EVIDENCE_MISSING', '벤치가 없다');
  const src = rawEvidenceBytes(bench, repoRoot);
  if (!src.bytes) return fail('RAW_EVIDENCE_MISSING', src.why);
  if (typeof bench.rawEvidenceSha256 !== 'string' || crypto.createHash('sha256').update(src.bytes).digest('hex') !== bench.rawEvidenceSha256.toLowerCase()) return fail('RAW_EVIDENCE_SHA256_MISMATCH', '원자료 바이트 지문이 rawEvidenceSha256과 다르다');
  const records = parseRawRecords(src.bytes.toString('utf8'));
  if (!records || records.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) return fail('RAW_EVIDENCE_UNPARSEABLE', '원자료 레코드를 JSON · JSONL로 읽지 못했다');
  if (records.length < RAW_EVIDENCE_MIN_RECORDS || records.length !== bench.sampleCount) return fail('RAW_EVIDENCE_SAMPLE_COUNT_MISMATCH', `원자료 ${records.length}건 · sampleCount ${bench.sampleCount}`);
  const near = (a, b) => typeof a === 'number' && Number.isFinite(a) && Math.abs(a - b) <= RAW_EVIDENCE_TOLERANCE;
  for (const side of ['challenger', 'champion']) {
    const agg = aggregateRawEvidenceSide(records, side), s = bench[side];
    const bad = (why) => fail('RAW_EVIDENCE_AGGREGATE_MISMATCH', `${side}: ${why}`);
    if (!agg) return bad('레코드의 scores · highRisk · highRiskFn 모양이 맞지 않는다');
    if (!s || typeof s !== 'object' || !s.scores || typeof s.scores !== 'object') return bad('제출 집계에 scores가 없다');
    if (canonical(Object.keys(s.scores).sort()) !== canonical(Object.keys(agg.scores).sort()) || Object.keys(agg.scores).some((k) => !near(s.scores[k], agg.scores[k]))) return bad('축 평균이 다르다');
    if (s.highRiskFnCount !== agg.highRiskFnCount) return bad('highRiskFnCount가 다르다');
    if (s.evalHighRiskTotal != null && s.evalHighRiskTotal !== agg.evalHighRiskTotal) return bad('evalHighRiskTotal이 다르다');
    if (s.sampleCount != null && s.sampleCount !== agg.sampleCount) return bad('sampleCount가 다르다');
    // r3 GA10 — 고위험 미탐률의 분모는 언제나 원자료의 고위험 표본 수다(제출 칸 유무로 바뀌지 않는다. 고위험 표본 0건이면 0).
    // 비율 칸이 빠져도 관문이 제출 칸으로 끌어낼 비율(건수/evalHighRiskTotal, 없으면 건수/sampleCount)까지 같은 정본과 맞아야 한다
    const want = agg.evalHighRiskTotal > 0 ? agg.highRiskFnCount / agg.evalHighRiskTotal : 0;
    const derived = s.highRiskFnRate != null ? s.highRiskFnRate
      : typeof s.highRiskFnCount === 'number' && (s.evalHighRiskTotal ?? s.sampleCount ?? bench.sampleCount) ? s.highRiskFnCount / (s.evalHighRiskTotal ?? s.sampleCount ?? bench.sampleCount) : null;
    if (derived !== null && !near(derived, want)) return bad('highRiskFnRate가 원자료의 고위험 미탐률(미탐 건수/고위험 표본 수)과 다르다');
    for (const k of ['quality', 'comprehension']) if (s[k] != null && !near(s[k], agg.scores[k])) return bad(`${k} 요약이 축 평균과 다르다`);
  }
  // r3 GA9 — 바이트와 집계가 맞아도, 평가기가 실제로 남긴 실행 기록에 이 원자료 지문(과 후보)이 없으면 자가 증명이다
  const run = trustedEvalFor(bench.rawEvidenceSha256, candidateId, trustedEvalManifest);
  if (!run) return fail('UNTRUSTED_RAW_EVIDENCE', '신뢰 평가 실행 기록(평가 원장)에 이 원자료 지문 · 후보가 없다');
  return { ok: true, records: records.length, eval_run_id: run.evalRunId };
}

/** Stage 3 — bench: { sampleCount, challenger: { scores, highRiskFnCount, highRiskFnRate }, champion: { … } }. */
export function stage3Benchmark(bench, c = null, { currentChampionVersion = null, repoRoot = REPO, trustedEvalManifest = null } = {}) {
  const n = typeof bench?.sampleCount === 'number' && Number.isInteger(bench.sampleCount) ? bench.sampleCount : NaN;
  if (!bench || typeof bench !== 'object' || Array.isArray(bench) || !Number.isSafeInteger(n) || n < MIN_GOLDEN_SAMPLES) {
    return { ok: false, status: 'REJECTED_WITH_REOPEN', reason: 'INSUFFICIENT_GOLDEN_SAMPLES', reopen_trigger: `골든셋 ${MIN_GOLDEN_SAMPLES}건 이상으로 다시 맞대결` };
  }
  // GB4 — 벤치에 적힌 후보 · 기준 챔피언은 이 후보와 같아야 한다(다른 챔피언 상대 벤치 재활용 금지)
  const bid = bench?.candidateId ?? bench?.assimilation_id;
  const bch = bench.baselineChampionId ?? bench.baseline_champion_id;
  const mismatch = { ok: false, status: 'REJECTED_WITH_REOPEN', reason: 'BENCH_BINDING_MISMATCH', reopen_trigger: '이 후보 · 지금 기준 챔피언으로 다시 맞대결' };
  if (c && (untrimmedIds(c).length || ![bid, bch].every((v) => typeof v === 'string' && v.trim()) || bid !== c.assimilation_id || bch !== c.baseline_champion_id)) return mismatch;
  // GA3 — 후보 판본과 기준 챔피언 판본은 비어 있지 않은 문자열로 꼭 있어야 하고 지금 대결 대상과 같아야 한다(null끼리 일치 금지)
  const champVer = c ? expectedChampionVersion(c, currentChampionVersion) : null;
  if (c && (!nonEmpty(c.candidate_version) || benchCandidateVersion(bench) !== c.candidate_version || champVer === null || benchChampionVersion(bench) !== champVer)) return mismatch;
  const gate = kernel.evaluateParetoGate({ challenger: bench.challenger, champion: bench.champion });
  if (!gate.pass) return { ok: false, status: 'REJECTED_WITH_REOPEN', reason: 'SIX_AXIS_PARETO_GATE_FAILED', gate, reopen_trigger: `미달 축(${gate.failed.join(', ')})을 고친 도전자가 오면 다시 본다` };
  // GD7 — 벤치마크 원자료 지문이 없으면 승인 묶음 · 카나리 바인딩이 무엇을 봉인했는지 알 수 없다
  if (typeof bench.benchmarkSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(bench.benchmarkSha256)) {
    return { ok: false, status: 'REJECTED_WITH_REOPEN', reason: 'MISSING_BENCHMARK_SHA256', reopen_trigger: '벤치마크 원자료의 SHA-256(64자 hex)을 적어 다시 낸다' };
  }
  // GC8 — 원자료 평가 산출물 지문 필수
  if (typeof bench.rawEvidenceSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(bench.rawEvidenceSha256)) {
    return { ok: false, status: 'REJECTED_WITH_REOPEN', reason: 'MISSING_RAW_EVIDENCE_SHA256', reopen_trigger: '골든셋 원자료 평가 산출물의 SHA-256(rawEvidenceSha256)을 적어 다시 낸다' };
  }
  // r2 GA18 · CA9 — 지문 모양만 보지 않고 원자료 바이트의 SHA-256 · 표본 수 · 양측 집계를 직접 대조한다
  const rv = verifyRawEvidence(bench, { repoRoot, trustedEvalManifest, candidateId: c ? c.assimilation_id : null });
  if (!rv.ok) return { ok: false, status: 'REJECTED_WITH_REOPEN', reason: rv.reason, detail: rv.detail, reopen_trigger: rv.reason === 'UNTRUSTED_RAW_EVIDENCE' ? '평가기로 골든셋을 다시 돌려 평가 원장에 실행 기록을 남긴 뒤 다시 낸다' : '골든셋 원자료(rawEvidence · rawEvidencePath)를 붙이고 그 바이트 지문 · 표본 수 · 집계와 맞춰 다시 낸다' };
  // 해시는 지금 후보 · 지금 기준 챔피언의 ID · 판본으로 다시 계산한다(벤치 칸만 바꿔 맞추지 못하게)
  const now = c ? { ...bench, candidateId: c.assimilation_id, candidateVersion: c.candidate_version ?? null, baselineChampionId: c.baseline_champion_id, baselineChampionVersion: champVer } : bench;
  if ((c || bid !== undefined || bch !== undefined) && bench.benchmarkSha256.toLowerCase() !== computeBenchmarkSha256(now, c)) return mismatch;
  return { ok: true, gate, championVersion: champVer };
}

const nonEmpty = (v) => typeof v === 'string' && !!v.trim();
/** GA3 — 최초 기준선(현역 챔피언 없음)만 봉인하는 기준 챔피언 판본 상수. */
export const INITIAL_NO_CHAMPION_VERSION = '__INITIAL_NO_CHAMPION__';
/** 이 대결의 기준 챔피언 판본 — 최초 기준선은 상수, 그 밖은 원장 현역 판본(또는 후보 칸)이 비어 있지 않고 서로 같을 때만. 아니면 null. */
function expectedChampionVersion(c, currentChampionVersion = null) {
  const cv = c.baseline_champion_version ?? null;
  if (c.baseline_champion_id === INITIAL_BASELINE) return cv === null || cv === INITIAL_NO_CHAMPION_VERSION ? INITIAL_NO_CHAMPION_VERSION : null;
  const v = currentChampionVersion; // CC1 — 원장 현역 판본만(후보 자가 선언 판본으로 메우지 않는다)
  return nonEmpty(v) && (cv === null || cv === v) ? v : null;
}
const benchCandidateVersion = (b) => b.candidateVersion ?? b.candidate_version ?? null;
const benchChampionVersion = (b) => b.baselineChampionVersion ?? b.baseline_champion_version ?? b.championVersion ?? b.champion_version ?? null;
export function computeBenchmarkSha256(bench, c = null, champion = null) {
  const b = bench && typeof bench === 'object' ? bench : {};
  return sha256(canonical({
    kind: 'assimilation_benchmark', candidate_id: b.candidateId ?? b.assimilation_id ?? c?.assimilation_id ?? null, candidate_version: benchCandidateVersion(b) ?? c?.candidate_version ?? null,
    baseline_champion_id: b.baselineChampionId ?? b.baseline_champion_id ?? c?.baseline_champion_id ?? null,
    baseline_champion_version: benchChampionVersion(b) ?? c?.baseline_champion_version ?? champion?.version ?? null,
    sample_count: b.sampleCount ?? null, challenger: sideMetrics(b.challenger), champion: sideMetrics(b.champion), raw_evidence_sha256: b.rawEvidenceSha256 ?? null,
  }));
}

function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** 승인 묶음 지문 — 후보 · 챔피언 · 정렬된 대상 파일 · 6축 · 벤치마크 지문을 함께 봉인한다(승인 뒤 바꿔치기 방지). */
const METRIC_KEYS = ['scores', 'harmonic', 'quality', 'comprehension', 'highRiskFnCount', 'highRiskFnRate', 'evalHighRiskTotal', 'sampleCount'];
const sideMetrics = (side) => (side && typeof side === 'object' ? Object.fromEntries(METRIC_KEYS.map((k) => [k, side[k] ?? null])) : null);
/** legacy — 1: repo_real_root 이전 판, 2: 판본 칸 이전 판(GA12 업그레이드 전 활성 카나리 대조용). */
export function approvalBundleSha256(c, bench, gate, repoRoot = REPO, legacy = 0) {
  const body = {
    // GD8 — 도전자 · 챔피언의 모든 측정값(6축 · 표본 수 · 고위험 FN 건수 · 분모 · 비율)과 정규화한 벤치 해시를 봉인한다
    challenger_metrics: sideMetrics(bench && bench.challenger), champion_metrics: sideMetrics(bench && bench.champion),
    benchmark_sha256_norm: bench && typeof bench.benchmarkSha256 === 'string' ? bench.benchmarkSha256.trim().toLowerCase() : null,
    assimilation_id: c.assimilation_id, tech_domain: c.tech_domain, business_unit: c.business_unit, candidate_name: c.candidate_name,
    candidate_provider_id: c.candidate_provider_id, source_url: c.source_url, proven_method_anchor: c.proven_method_anchor,
    baseline_champion_id: c.baseline_champion_id, candidate_version: c.candidate_version ?? null, baseline_champion_version: c.baseline_champion_version ?? null, license_and_tos_verified: strictTrue(c.license_and_tos_verified), distillation_allowed: strictTrue(c.distillation_allowed),
    requires_paid_contract: strictTrue(c.requires_paid_contract), touches_sanctuary: strictTrue(c.touches_sanctuary), sends_user_data_external: strictTrue(c.sends_user_data_external),
    target_files: normalizedTargetFiles(c.target_files), resolved_target_files: resolvedTargetFiles(c.target_files, repoRoot),
    golden_sample_count: bench && bench.sampleCount, challenger_harmonic_6d: gate && gate.challengerHarmonic, baseline_harmonic_6d: gate && gate.championHarmonic,
    quality_delta: gate && gate.qualityDelta, comprehension_delta: gate && gate.comprehensionDelta, benchmark_sha256: bench && bench.benchmarkSha256,
  };
  if (!legacy) body.repo_real_root = repoRealRoot(repoRoot);
  if (legacy >= 2) { delete body.candidate_version; delete body.baseline_champion_version; }
  return sha256(canonical(body));
}

export const INITIAL_BASELINE = 'INITIAL_BASELINE';
/** 활성 챔피언 없음(null · 빈 문자열 · INITIAL_BASELINE)을 모두 null로 본다. */
const noChampion = (v) => (v === INITIAL_BASELINE || v === undefined || v === null || (typeof v === 'string' && !v.trim()) ? null : v);
const championRef = (c) => (typeof c.baseline_champion_id === 'string' && c.baseline_champion_id.trim() ? c.baseline_champion_id.trim() : null);
const isPosTime = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** GC11 — 저장소 기준 기본 챔피언 원장 후보. */
export const championLedgersOf = (root) => Object.freeze([path.join(root, '.tmp', '기술흡수', '챔피언원장.json'), path.join(root, 'docs', '_ops', '챔피언슬롯.json')]);
export const DEFAULT_CHAMPION_LEDGERS = championLedgersOf(REPO);
/**
 * GA45 — 챔피언 원장을 읽는다. 받는 모양: ['id', …] · { active | active_champion_id | current, champions | registered: [id 또는 { id | champion_id }] }.
 * 돌려줌 { ids: Set, active: string|null } — 파일이 없거나 깨졌으면 null(Fail-Closed).
 */
export function loadRegisteredChampions(registryFile) {
  let j;
  try { j = JSON.parse(fs.readFileSync(registryFile, 'utf8')); } catch { return null; }
  const idOf = (x) => (typeof x === 'string' && x.trim() ? x.trim() : (x && typeof x === 'object' && typeof (x.id ?? x.champion_id) === 'string' ? String(x.id ?? x.champion_id).trim() || null : null));
  // GB1 — 읽을 수 없는 줄 · 모르는 모양을 「등록 0건」으로 세면 INITIAL_BASELINE이 열리므로 null(Fail-Closed)
  let list;
  let active = null;
  if (Array.isArray(j)) { list = j; active = j.length ? idOf(j[j.length - 1]) : null; } else if (j && typeof j === 'object') {
    const lists = ['champions', 'registered', 'history'].filter((k) => j[k] !== undefined);
    const actives = ['active', 'active_champion_id', 'current'].filter((k) => j[k] !== undefined);
    if (!(lists.length + actives.length) || lists.some((k) => !Array.isArray(j[k]))) return null;
    const a = j.active ?? j.active_champion_id ?? j.current ?? null;
    active = idOf(a);
    if (a !== null && !active) return null;
    list = [...lists.flatMap((k) => j[k]), ...(active ? [active] : [])];
  } else return null;
  const all = list.map(idOf);
  // GA3 · GA4 — 현역 판본: active_version, 아니면 현역 객체(또는 목록 안 같은 ID 객체)의 version ?? champion_version ?? model_version ?? sha256. 문자열 항목뿐이면 null
  const verOf = (x) => (x && typeof x === 'object' ? x.version ?? x.champion_version ?? x.model_version ?? x.sha256 ?? null : null);
  const av = (Array.isArray(j) ? null : j.active_version ?? j.activeVersion ?? verOf(j.active ?? j.active_champion_id ?? j.current))
    ?? (active ? verOf([...list].reverse().find((x) => x && typeof x === 'object' && idOf(x) === active)) : null);
  return all.every(Boolean) ? { historyGiven: Array.isArray(j) || ['champions', 'registered', 'history'].some((k) => Array.isArray(j[k])), ids: new Set(all), active, activeVersion: typeof av === 'string' && av.trim() ? av.trim() : null } : null;
}
/** GA3 — 원장 현역이 이 후보의 기준 챔피언이면 그 판본(확인할 수 없으면 '' — 거절), 아니면 null(현역 대조는 Stage 4가 한다). */
const ledgerVersion = (led, c) => (led?.active && led.active === c?.baseline_champion_id ? led.activeVersion ?? '' : null);
const idTok = (x) => (typeof x === 'string' ? x.trim() || null : null);
const toIdSet = (v, ids = v instanceof Set ? [...v].map(idTok) : Array.isArray(v) ? v.map((x) => idTok(x) ?? (x && typeof x === 'object' ? idTok(x.id ?? x.champion_id) : null)) : null) => (ids?.every(Boolean) ? new Set(ids) : null);
/** GB3 · B2 — 목록은 등록 이력, 원장 파일은 현역(active)까지 본다. INITIAL_BASELINE은 등록 0건 · 현역 없음일 때만. requireInitial이면 증빙이 없는 최초 배치를 막는다. */
function registryOk(ref, registeredChampions, championRegistryFile, requireInitial = false) {
  const initial = ref === INITIAL_BASELINE;
  const checks = [];
  if (registeredChampions !== null && registeredChampions !== undefined) { const s = toIdSet(registeredChampions); checks.push(!!s && (initial ? s.size === 0 : s.has(ref))); }
  if (championRegistryFile !== null && championRegistryFile !== undefined) { const l = loadRegisteredChampions(championRegistryFile); checks.push(!!l && (initial ? l.ids.size === 0 && !l.active && l.historyGiven : l.active === ref)); }
  return !(requireInitial && initial && !checks.length) && checks.every(Boolean);
}
/** GB1 — 대상 파일 성역 판정. 호출자 저장소 기준으로 보고, 실제 경로(정션 · 링크 해석)로 저장소 탈출과 정본 상대경로를 다시 본다. */
export function targetTouchesSanctuary(f, repoRoot = REPO) {
  if (kernel.isSanctuaryPath(f, { repoRoot })) return true;
  const r = resolveTargetRealRel(f, repoRoot);
  return !r.ok || kernel.isSanctuaryPath(r.realRel, { repoRoot });
}
/** GA2 · GA34 — 승인 묶음 지문을 지금 파일시스템 기준으로 다시 계산한다(대상을 풀 수 없으면 null). */
function currentApprovalBundle(c, bench, gate, repoRoot, legacy = 0) {
  if (!c || typeof c !== 'object' || !targetFilesResolvable(c, repoRoot)) return null;
  const touches = strictTrue(c.touches_sanctuary) || (Array.isArray(c.target_files) && c.target_files.some((f) => targetTouchesSanctuary(f, repoRoot)));
  return { touches, sha: approvalBundleSha256({ ...c, touches_sanctuary: touches }, bench, gate, repoRoot, legacy) };
}
/** GA46 — 카나리 회차 지문(후보 · 시작 시각 · 묶음 지문). */
export const canarySessionIdOf = (assimilationId, startedAtMs, bundleSha) => sha256(`${assimilationId ?? ''}|${startedAtMs}|${bundleSha ?? ''}`);
export const CANARY_LEDGER_STATUSES = Object.freeze(['CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ACTIVE_ASSIMILATED', 'ROLLED_BACK']);
/** GA5 — 카나리 원장 레코드는 후보 · 회차 ID · 시작 시각 · 묶음 지문 · 상태가 모두 형식에 맞아야 한다(문자열 등 손상 레코드는 무효). */
export const validCanaryRecord = (r, assimilationId) => !!r && typeof r === 'object' && !Array.isArray(r) && r.assimilation_id === assimilationId
  && typeof r.canary_session_id === 'string' && !!r.canary_session_id.trim() && isPosTime(r.canaryStartedAtMs)
  && typeof r.canary_bundle_sha256 === 'string' && /^[0-9a-f]{64}$/.test(r.canary_bundle_sha256) && CANARY_LEDGER_STATUSES.includes(r.status);

/** Stage 4 라우팅. */
export function stage4Route(c, bench, gate, { currentChampionId = null, now = Date.now(), registeredChampions = null, championRegistryFile = null, canarySessionId = null, canaryStartedAtMs = null, approvedBundleSha256 = null, ownerApproval = null, ownerSecret = null, repoRoot = REPO, championVersion = null } = {}) {
  // 롤백 때 돌아갈 곳이 없으면 카나리를 열지 않는다 — 실존 챔피언 ID 또는 명시적 INITIAL_BASELINE이 있어야 한다
  const ref = championRef(c);
  if (!ref || untrimmedIds(c).length) return { status: 'REJECTED_WITH_REOPEN', reason: 'MISSING_BASELINE_CHAMPION', reopen_trigger: `baseline_champion_id(실존 챔피언 또는 '${INITIAL_BASELINE}')를 적어 다시 낸다` };
  // GD7 — INITIAL_BASELINE이 아니면 지금 활성 챔피언(currentChampionId · 목록)과 같아야 한다
  // GB1 — INITIAL_BASELINE은 활성 챔피언이 없고 원장에 등록된 챔피언도 0건인 최초 부트스트랩에서만 받는다
  const initial = ref === INITIAL_BASELINE;
  const known = (Array.isArray(currentChampionId) ? currentChampionId : [currentChampionId]).filter((x) => noChampion(x) !== null);
  if (initial ? known.length : !known.includes(ref)) return { status: 'REJECTED_WITH_REOPEN', reason: 'UNVERIFIED_BASELINE_CHAMPION', reopen_trigger: '지금 활성 챔피언 ID로 다시 맞대결' };
  // GA45 — 레지스트리(목록 · 원장 파일)가 주어지면 실제로 등록된 챔피언인지도 본다. 원장 파일을 못 읽으면 Fail-Closed
  if (!registryOk(ref, registeredChampions, championRegistryFile, true)) return { status: 'REJECTED_WITH_REOPEN', reason: 'UNVERIFIED_BASELINE_CHAMPION', reopen_trigger: '챔피언 원장에 실존하는 활성 챔피언 ID로 다시 맞대결' };
  // GA3 — 저장소 밖 · 풀 수 없는 대상은 승인 묶음을 만들기 전에 거절한다(외부 목적지가 바뀌어도 같은 승인이 통하지 않게)
  // GA3 · GA4 — 승인 묶음 · 대기 건에는 Stage 3에서 확인한 기준 챔피언 판본을 봉인한다
  // CC1 — 봉인 판본은 Stage 3이 확인한 원장 현역 판본(원장 파일이 있으면 직접 대조)
  c = { ...c, baseline_champion_version: championVersion ?? (initial ? c.baseline_champion_version ?? null : null) };
  const ledV = championRegistryFile != null && !initial ? loadRegisteredChampions(championRegistryFile)?.activeVersion ?? null : undefined;
  if (!initial && (!nonEmpty(c.baseline_champion_version) || (ledV !== undefined && ledV !== c.baseline_champion_version))) return { status: 'REJECTED_WITH_REOPEN', reason: 'BENCH_BINDING_MISMATCH', reopen_trigger: '원장 현역 챔피언 판본으로 다시 맞대결' };
  // GC12 — 미래 시작 시각 거절
  if (canaryStartedAtMs !== null && canaryStartedAtMs !== undefined && (!isPosTime(canaryStartedAtMs) || canaryStartedAtMs > now)) return { status: 'CANARY_STATE_INVALID', reason: 'INVALID_CANARY_STARTED_AT', assimilation_id: c.assimilation_id };
  const cur = currentApprovalBundle(c, bench, gate, repoRoot);
  if (!cur) return { status: 'REJECTED', reason: 'INVALID_OR_EXTERNAL_TARGET_PATH', assimilation_id: c.assimilation_id, reopen_trigger: 'target_files를 저장소 안에서 실제 경로로 풀리는 파일로 다시 낸다' };
  const touches = cur.touches;
  const needsOwner = strictTrue(c.requires_paid_contract) || touches || strictTrue(c.sends_user_data_external);
  if (needsOwner) {
    const pending = {
      status: 'APPROVAL_REQUIRED',
      approval_bundle_sha256: cur.sha,
      approvalReasons: [strictTrue(c.requires_paid_contract) && '신규 유료 계약', touches && '성역 접촉', strictTrue(c.sends_user_data_external) && '실사용자 데이터 외부 전송'].filter(Boolean),
      previous_champion_ref: ref, baseline_champion_version: c.baseline_champion_version,
      assimilation_id: c.assimilation_id,
      // GA2 · GA34 — 승인을 소비할 때 지금 실제 경로로 지문을 다시 계산할 수 있게 묶음 입력을 함께 남긴다(GA5 — 저장소는 소비하는 쪽이 정한다)
      approval_bundle_input: { candidate: c, bench, gate },
    };
    // GD12 — 서명된 소유자 승인을 함께 받으면 승인 카나리를 (이어) 연다
    if (approvedBundleSha256 === null && !ownerApproval) return pending;
    const v = verifyPendingApproval(pending, { currentChampionId: ref, approvedBundleSha256: approvedBundleSha256 ?? ownerApproval.bundleSha256 ?? null, ownerApproval, ownerSecret, now: isPosTime(canaryStartedAtMs) ? canaryStartedAtMs : now, canarySessionId, registeredChampions, championRegistryFile, repoRoot, currentChampionVersion: championVersion });
    return v.status === 'CANARY_ASSIMILATED' ? v : { ...pending, ...v };
  }
  const bundle = cur.sha;
  const startedAt = isPosTime(canaryStartedAtMs) ? canaryStartedAtMs : now;
  const sessionId = typeof canarySessionId === 'string' && canarySessionId.trim() ? canarySessionId.trim() : canarySessionIdOf(c.assimilation_id, startedAt, bundle);
  return { status: 'CANARY_ASSIMILATED', assimilation_id: c.assimilation_id, traffic_share: 0.1, previous_champion_ref: ref, baseline_champion_version: c.baseline_champion_version, canaryStartedAtMs: startedAt, canary_session_id: sessionId, canary_bundle_sha256: bundle };
}

/** 승인 대기 중 슬롯 챔피언이 바뀌었으면 재벤치마크로 되돌린다. 승인 지문이 다르거나 소유자 서명(ownerApproval)이 없으면 거절. */
export function verifyPendingApproval(pending, { currentChampionId, approvedBundleSha256 = null, ownerApproval = null, ownerSecret = null, ownerKeyFile = OWNER_KEY_FILE(false), now = Date.now(), canarySessionId = null, registeredChampions = null, championRegistryFile = null, repoRoot = null, currentChampionVersion = null } = {}) {
  if (!pending || pending.status !== 'APPROVAL_REQUIRED') return { status: pending && pending.status, action: 'none' };
  // B2 — 지금 챔피언을 모르거나 원장 증빙이 맞지 않으면 열지 않는다
  const cur = noChampion(currentChampionId), rg = registeredChampions != null, fg = championRegistryFile != null, led = fg ? loadRegisteredChampions(championRegistryFile) : null;
  if (currentChampionId === undefined || (rg && !toIdSet(registeredChampions)) || (fg && !led) || (cur !== null ? !registryOk(cur, registeredChampions, championRegistryFile)
    : (fg && led.active !== null) || (pending.previous_champion_ref === INITIAL_BASELINE && !rg && !fg))) return { status: 'APPROVAL_REQUIRED', action: 'unverified_champion', reason: 'UNVERIFIED_BASELINE_CHAMPION' };
  if (noChampion(pending.previous_champion_ref) !== cur) return { status: 'SANDBOX_BENCHMARKING', action: 'reset_or_reject', reason: '승인 대기 중 챔피언이 바뀜 — 새 챔피언과 다시 맞대결' };
  if (pending.previous_champion_ref === INITIAL_BASELINE && !registryOk(INITIAL_BASELINE, registeredChampions, championRegistryFile, true)) return { status: 'SANDBOX_BENCHMARKING', action: 'reset_or_reject', reason: '승인 대기 중 챔피언 등록 이력이 생김 — 다시 맞대결' };
  // GA4 — 챔피언 ID가 같아도 현역 판본이 봉인된 기준 챔피언 판본과 다르면(c1 → c2) 다시 맞대결
  const inp = pending.approval_bundle_input, pv = inp && typeof inp === 'object' ? inp.candidate?.baseline_champion_version : undefined;
  const curVer = cur === null ? INITIAL_NO_CHAMPION_VERSION : (led ? led.activeVersion : currentChampionVersion) ?? null; // GC10 — 원장 현역 판본이 호출자 인자보다 먼저
  if (inp && typeof inp === 'object' && (!nonEmpty(pv) || pv !== curVer || benchChampionVersion(inp.bench ?? {}) !== pv)) return { status: 'SANDBOX_BENCHMARKING', action: 'reset_or_reject', reason: '승인 대기 중 챔피언 판본이 바뀌었거나 확인되지 않음 — 다시 맞대결' };
  if (approvedBundleSha256 === null) return { status: 'APPROVAL_REQUIRED', action: 'wait_owner' };
  const locked = { status: 'APPROVAL_REQUIRED', action: 'reject_signature', reason: 'IMMUTABLE_ASSIMILATION_BUNDLE_AFTER_LOCK' };
  if (approvedBundleSha256 !== pending.approval_bundle_sha256) return locked;
  // GA2 · GA34 · GA5 — 저장된 지문만 믿지 않고 실제 적용 저장소(서명 밖 inp.repo_root는 쓰지 않는다)의 실제 경로로 다시 계산한다
  const re = inp && typeof inp === 'object' ? currentApprovalBundle(inp.candidate, inp.bench, inp.gate, repoRoot ?? REPO) : null;
  if (!re || re.sha !== pending.approval_bundle_sha256 || inp.candidate.assimilation_id !== pending.assimilation_id) return locked;
  // GD1 — 묶음 지문은 누구나 계산할 수 있다. 소유자 키로 서명한 승인 기록이 있어야 연다
  const v = verifyOwnerApproval(ownerApproval, { bundleSha256: pending.approval_bundle_sha256, candidateId: pending.assimilation_id, baselineChampionId: pending.previous_champion_ref }, { ownerSecret, keyFile: ownerKeyFile });
  if (!v.ok) return { status: 'APPROVAL_REQUIRED', action: v.action, reason: v.reason ?? v.action };
  // GA23 — 승인 뒤 카나리도 무인 시작과 같이 시작 시각과 고유 회차 ID를 받는다(없으면 다음 판정이 CANARY_STATE_INVALID)
  const startedAt = isPosTime(now) ? now : Date.now();
  const sessionId = typeof canarySessionId === 'string' && canarySessionId.trim() ? canarySessionId.trim() : canarySessionIdOf(pending.assimilation_id, startedAt, pending.approval_bundle_sha256);
  return {
    status: 'CANARY_ASSIMILATED', action: 'start_approved_canary', assimilation_id: pending.assimilation_id, traffic_share: 0.1, previous_champion_ref: pending.previous_champion_ref ?? null, baseline_champion_version: pv ?? null,
    canaryStartedAtMs: startedAt, canary_session_id: sessionId, canary_bundle_sha256: pending.approval_bundle_sha256,
  };
}

/** 관측 결과 — finalized === true이고 있는 결과 칸이 모두 불리언이며 서로 맞을 때만 실패 여부, 아니면 null(GD4). */
function observationFailed(o) {
  if (!o || typeof o !== 'object' || o.finalized !== true) return null;
  const vals = [];
  for (const k of ['ok', 'isError', 'is_error']) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== 'boolean') return null;
    vals.push(k === 'ok' ? !o[k] : o[k]);
  }
  if (!vals.length || vals.some((v) => v !== vals[0])) return null;
  return vals[0];
}
export const isFinalObservation = (o) => observationFailed(o) !== null;
const failed = (o) => observationFailed(o) === true;
/**
 * GD12 · GA43 · GA48 — 고유 traceId(traceId · trace_id · id)로 확정 관측을 모은다. ID 없는 관측은 세지 않고, 같은 ID에 실패가 하나라도 있으면 실패.
 * 같은 ID의 결과가 엇갈리면 conflictingTraceIds, finalized인데 결과 칸이 빠지거나 비불리언 · 상충이면 malformedCount로 따로 센다.
 * GD11 — ID 없는 확정 실패는 성공 모수에 넣지 않되 idlessFailureCount로 센다.
 * GD8 — session({ id, startedAt, now })을 주면 다른 회차 · 회차 밖 시각의 관측은 malformedCount, 회차도 시각도 없는 관측은 ID 없는 관측과 같이 다룬다.
 */
const UNORDERED = Symbol('unordered');
export function collectFinalObservations(list, session = null) {
  const items = [];
  const byId = new Map();
  const conflicts = new Set();
  let malformedCount = 0;
  let idlessFailureCount = 0;
  for (const o of Array.isArray(list) ? list : []) {
    if (!o || typeof o !== 'object' || o.finalized !== true) continue;
    const f = observationFailed(o);
    if (f === null) { malformedCount += 1; continue; }
    const sids = [o.canary_session_id, o.canarySessionId, o.sessionId].filter((x) => x !== undefined && x !== null);
    const seen = o.observedAtMs !== undefined && o.observedAtMs !== null;
    if (session && ((session.id !== null && sids.some((x) => x !== session.id)) || (seen && !(isPosTime(o.observedAtMs) && o.observedAtMs >= session.startedAt && o.observedAtMs <= session.now)))) { malformedCount += 1; continue; }
    const v = o.traceId ?? o.trace_id ?? o.id;
    const id = typeof v === 'string' && v.trim() ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
    // GB6 — 회차 판정에서는 회차 표식이 없는 관측의 성공을 세지 않는다(실패는 롤백 집계)
    if (id === null || (session && !(session.id !== null && sids.length) && !session.assigned?.has(id))) { if (f) idlessFailureCount += 1; continue; }
    const at = byId.get(id);
    if (at === undefined) { byId.set(id, items.length); items.push({ traceId: id, finalized: true, ok: !f, at: isPosTime(o.observedAtMs) ? o.observedAtMs : null, ...(o[UNORDERED] ? { unordered: true } : {}) }); continue; }
    if (items[at].ok === f) conflicts.add(id);
    if (f) items[at].ok = false;
  }
  return { obs: items, malformedCount, idlessFailureCount, conflictingTraceIds: [...conflicts] };
}
export function uniqueFinalObservations(list) {
  return collectFinalObservations(list).obs;
}

function tailFailures(obs) {
  let n = 0;
  for (let i = obs.length - 1; i >= 0 && failed(obs[i]); i -= 1) n += 1;
  return n;
}

/**
 * 배치 관측을 순서대로 훑어 어느 시점에서든 롤백 조건(연속 실패 ≥ 5 · 누적 N ≥ 20에서 오류율 ≥ 5%)이 한 번이라도 났는지 본다.
 * 뒤의 성공 건수로 앞서 난 회귀가 희석되지 않는다.
 */
export function scanRollbackTrip(obs) {
  let run = 0; let errors = 0;
  // GC21 · r2 GA20 · A2 — 동시각 묶음 경계를 기다리지 않고 관측 한 건마다 연속 실패 · 오류율을 본다(순서는 canaryEvaluate의 전순서가 정한다)
  for (let i = 0; i < obs.length; i += 1) {
    const n = i + 1;
    if (failed(obs[i])) { errors += 1; run += 1; } else run = 0;
    if (run >= CONSECUTIVE_FAIL_TRIP) return { at: n, reason: `${n}번째 관측까지 연속 실패 ${run}건` };
    if (n >= CANARY_EARLY_MIN && errors * 100 >= n * 5) return { at: n, reason: `N=${n}에서 오류율 ≥ 5.0%(${errors}/${n})` };
    // GD10 — 100건에 닿은 뒤 어느 시점이든 2.0% 초과면 배치 끝 희석과 무관하게 롤백
    if (n >= CANARY_MIN_OBS && errors * 1000 > n * 20) return { at: n, reason: `N=${n}에서 오류율 > 2.0%(${errors}/${n})` };
  }
  return null;
}

/**
 * 카나리 판정. state: { status: 'CANARY_ASSIMILATED'|'CANARY_DRAINING', observations: [{ ok, finalized }], inFlightCount, canaryStartedAtMs, previous_champion_ref }.
 * 확정(finalized: true) 관측만 센다. 롤백 조건을 먼저 본다.
 */
export function canaryEvaluate(state, now = Date.now()) {
  // GA23 — 상태 객체가 없으면 역참조 없이 거절
  if (!state || typeof state !== 'object' || Array.isArray(state)) return { total: 0, errors: 0, consecutiveFailures: 0, previous_champion_ref: null, status: 'CANARY_STATE_INVALID', reason: '카나리 상태 객체가 없다' };
  // GA9 · GA37 · GA1 — 회차 ID가 있어야 성공을 센다. 표식 없는 관측은 이 회차에 묶인 배정 기록(assignedTraceIdsBySession[sid])에 있을 때만 이 회차 것이다(평면 목록 대체 없음)
  const sv = state.canary_session_id ?? state.canarySessionId;
  const sid = typeof sv === 'string' && sv.trim() ? sv.trim() : null, bySession = state.assignedTraceIdsBySession;
  const at = sid === null ? null : bySession && typeof bySession === 'object' && Object.hasOwn(bySession, sid) ? bySession[sid] : null;
  const assigned = at instanceof Set || Array.isArray(at) ? new Set([...at].map(String)) : null;
  // A1 · A4 · GA10 · GB7 — 순번(seq) 또는 관측 시각으로 사건 순서를 정한다. 순서를 모르는 확정 실패는 버리지 않고 ID 없는 실패로 맨 앞에서 세고,
  // 순서를 모르는 성공은 맨 뒤에 두되 승격 표본에서 뺀다(unorderedSuccessCount — 도착 순서로 초반 5% 무발생을 증명할 수 없다)
  const seqOf = (o) => o.seq ?? o.sequence, dup = new Set();
  // GA2 — 같은 회차 · traceId · 순번 · 결과의 재수집은 한 건으로 합친다(ID 없는 관측 · 다른 ID의 순번 충돌은 그대로 둔다)
  const raw = (Array.isArray(state.observations) ? state.observations : []).filter((o) => {
    if (!o || typeof o !== 'object' || o.finalized !== true) return false;
    const v = o.traceId ?? o.trace_id ?? o.id, id = typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
    const k = id && JSON.stringify([id, seqOf(o) ?? null, observationFailed(o), [o.canary_session_id, o.canarySessionId, o.sessionId].filter((x) => x != null)]);
    return !k || (!dup.has(k) && !!dup.add(k));
  });
  // GC20 · r2 GA19 — 순수 seq 정렬은 모든 행에 유효 seq가 있을 때만. 일부만 seq이고 모든 행에 시각이 있으면 공통 시각으로 정렬한다
  // (실패 행의 ID를 지워 무식별 실패로 만들지 않는다). 시각도 빠진 행이 있으면 seq가 있는 행만 순서를 안다
  const goodSeq = (o) => Number.isSafeInteger(seqOf(o)) && seqOf(o) >= 0, allTimed = raw.every((o) => isPosTime(o.observedAtMs));
  // r3 GA5 · GA16 · GA26 — 순수 순번 모드는 모든 행의 seq가 유효하고 서로 유일할 때(또는 시각이 빠진 행이 있어 시각으로 정렬할 수 없을 때)만.
  // 중복 seq가 있고 모든 행에 시각이 있으면 공통 시각 3단 버킷으로 넘어간다. 순번 모드 안의 중복 seq는 선착순으로 자리를 주지 않고
  // 그 seq 자리를 실패가 먼저 차지하고(내용 순 정렬), 남은 실패는 식별된 채 같은 자리 앞(버킷 0)에서 세며, 남은 성공은 순번 손상(malformed)으로 센다.
  // 입력 배열 순서와 무관하게 같은 결과를 낸다
  const contentKey = (o) => JSON.stringify([String(o.traceId ?? o.trace_id ?? o.id ?? ''), [o.canary_session_id, o.canarySessionId, o.sessionId].map((x) => (x == null ? '' : String(x)))]);
  const uniqueSeqs = raw.every(goodSeq) && new Set(raw.map(seqOf)).size === raw.length;
  const useSeq = raw.some((o) => seqOf(o) != null) && (uniqueSeqs || !allTimed), keyed = [], unordered = [];
  let seqBad = 0;
  const groups = new Map();
  raw.forEach((o, i) => {
    const q = seqOf(o);
    if (useSeq && q != null) {
      if (Number.isSafeInteger(q) && q >= 0) { if (!groups.has(q)) groups.set(q, []); groups.get(q).push({ o, i, t: q, k: contentKey(o) }); } else if (failed(o)) unordered.push(o); else seqBad += 1;
    } else if (!useSeq && isPosTime(o.observedAtMs)) keyed.push({ o, i, t: o.observedAtMs }); else unordered.push(o);
  });
  for (const g of groups.values()) {
    g.sort((a, b) => Number(failed(b.o)) - Number(failed(a.o)) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0) || a.i - b.i);
    g.forEach((x, n) => { if (n === 0) { x.seat = true; keyed.push(x); } else if (failed(x.o)) keyed.push(x); else seqBad += 1; });
  }
  // GC21 · r2 GA20 · A2 — 3단 버킷 사전식 전순서 (t, bucket, seq|0, i). 시각 정렬 모드에서 같은 시각 안에 그 값이 하나뿐인 유효 seq가 있는 행만 순번을 믿는다.
  // bucket 0: 순번 없거나 중복된 동시각 실패(맨 앞 — 초반 5% 우회 차단), 1: 유일한 유효 seq(seq 오름차순), 2: 순번 없거나 중복된 동시각 성공(맨 뒤 — 실패 희석 차단)
  const seqCount = new Map();
  if (!useSeq) for (const x of keyed) if (goodSeq(x.o)) { const k = `${x.t}:${seqOf(x.o)}`; seqCount.set(k, (seqCount.get(k) ?? 0) + 1); }
  for (const x of keyed) {
    const uniq = useSeq ? x.seat === true : goodSeq(x.o) && seqCount.get(`${x.t}:${seqOf(x.o)}`) === 1;
    x.bucket = uniq ? 1 : failed(x.o) ? 0 : 2;
    // 같은 (t, bucket) 안의 낱건 순서는 입력 위치가 아니라 내용(traceId · 회차 표식)으로 정한다 — 입력 순열과 무관한 전순서
    x.k = x.k ?? contentKey(x.o);
  }
  keyed.sort((a, b) => a.t - b.t || a.bucket - b.bucket || (a.bucket === 1 && !useSeq ? seqOf(a.o) - seqOf(b.o) : 0) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0) || a.i - b.i);
  const ordered = keyed.map((x) => x.o);
  const lateFails = unordered.filter(failed).map((o) => ({ ...o, traceId: undefined, trace_id: undefined, id: undefined }));
  const lateRest = unordered.filter((o) => !failed(o)).map((o) => ({ ...o, [UNORDERED]: true }));
  const col = collectFinalObservations([...lateFails, ...ordered, ...lateRest], { id: sid, assigned, startedAt: state.canaryStartedAtMs, now });
  const { idlessFailureCount, conflictingTraceIds } = col;
  const obs = col.obs.filter((o) => !o.unordered), unorderedSuccessCount = col.obs.length - obs.length;
  const malformedCount = col.malformedCount + seqBad;
  const total = obs.length;
  const errors = obs.filter(failed).length + idlessFailureCount;
  const tail = tailFailures(obs);
  const ref = typeof state.previous_champion_ref === 'string' && state.previous_champion_ref.trim() ? state.previous_champion_ref : null;
  const base = { total, errors, consecutiveFailures: tail, previous_champion_ref: ref, malformedCount, idlessFailureCount, unorderedSuccessCount, conflictingTraceIds };
  const rollback = (reason) => ({ ...base, status: 'ROLLED_BACK', reason, restore: ref });
  if (!['CANARY_ASSIMILATED', 'CANARY_DRAINING'].includes(state.status)) return { ...base, status: 'CANARY_STATE_INVALID', reason: `카나리 상태가 아니다(${state.status ?? '없음'})` };
  if (!ref) return { ...base, status: 'CANARY_STATE_INVALID', reason: '롤백 대상(previous_champion_ref)이 없다' };
  // GA47 — 시작 시각은 유한한 양수 숫자이고 지금보다 미래가 아니어야 한다. 0으로 메워 진행시키지 않는다
  const st = state.canaryStartedAtMs;
  if (st === undefined || st === null) return { ...base, status: 'CANARY_STATE_INVALID', reason: 'MISSING_CANARY_STARTED_AT' };
  if (!isPosTime(st) || st > now) return { ...base, status: 'CANARY_STATE_INVALID', reason: 'INVALID_CANARY_STARTED_AT' };
  const elapsed = now - st;
  // GA48 · GA43 — 같은 traceId 결과 상충 · 결과 칸이 잘못된 확정 관측은 오류 0건으로 넘기지 않고 즉시 롤백
  if (conflictingTraceIds.length) return rollback('동일 traceId 관측 결과 상충');
  if (malformedCount > 0) return rollback(`결과 칸이 잘못된 확정 관측 ${malformedCount}건`);
  if (idlessFailureCount > 0) return rollback(`trace ID · 회차 표식이 없는 확정 실패 ${idlessFailureCount}건`);
  const trip = scanRollbackTrip(obs);
  if (trip) return rollback(trip.reason);
  // GB8 — 72시간 경계까지의 누적 관측도 따로 본다(경계 뒤 성공으로 희석되지 않게)
  if (elapsed >= CANARY_MAX_MS) {
    // GC22 — 시각 없는 실패 앞의 성공도 분모에
    // r2 GA21 — 순서상 앞선 관측의 최대 시각을 시각 없는 뒤 관측의 최소 시각으로 물려준다(경계 뒤 성공 99건 다음 무시간 실패 1건이 홀로 1/1이 되지 않게)
    // r3 GA6 · GA27 — 순방향 하한 minAt[i](0..i의 최대 시각)와 역방향 상한 maxAt[i](i..끝의 최소 시각)를 함께 본다.
    // 자기 시각이 없어도 뒤에 경계 안 관측이 있으면(maxAt ≤ 경계) 그 관측보다 앞선 일이므로 경계 안이다. 앞에 경계 뒤 관측이 있으면(minAt > 경계) 경계 뒤다.
    // 둘 다 아닌 무시간 관측은 마지막 무시간 실패까지를 경계 안으로 넣는다(그 실패보다 앞선 무시간 성공도 함께 분모에)
    const B = st + CANARY_MAX_MS, minAt = [], maxAt = new Array(obs.length).fill(null);
    let lo = null;
    obs.forEach((o, i) => { if (o.at !== null) lo = lo === null ? o.at : Math.max(lo, o.at); minAt[i] = lo; });
    let hi = null;
    for (let i = obs.length - 1; i >= 0; i -= 1) { if (obs[i].at !== null) hi = hi === null ? obs[i].at : Math.min(hi, obs[i].at); maxAt[i] = hi; }
    const side = obs.map((o, i) => (o.at !== null ? (o.at <= B ? 'pre' : 'post') : maxAt[i] !== null && maxAt[i] <= B ? 'pre' : minAt[i] !== null && minAt[i] > B ? 'post' : 'unknown'));
    const lastIdx = obs.reduce((m, o, i) => (side[i] === 'unknown' && failed(o) ? i : m), -1);
    const pre = obs.filter((o, i) => side[i] === 'pre' || (side[i] === 'unknown' && i <= lastIdx));
    const pe = pre.filter(failed).length;
    if (pre.length && pe * 1000 > pre.length * 20) return rollback(`72시간 경계에 오류율 > 2.0% 고착(${pe}/${pre.length})`);
  }
  if ((total >= CANARY_MIN_OBS || elapsed >= CANARY_MAX_MS) && errors * 1000 > total * 20) return rollback(`${total >= CANARY_MIN_OBS ? `N=${total}` : '72시간'}에 오류율 > 2.0% 고착(${errors}/${total})`);
  // GA9 — 회차를 모르면 롤백만 할 수 있고 배정 · 승격은 하지 않는다
  if (sid === null) return { ...base, status: 'CANARY_DRAINING', reason: 'MISSING_CANARY_SESSION_ID' };
  if (state.status === 'CANARY_ASSIMILATED') {
    // 표본이 차면 새 배정을 마감하고 드레인으로 넘어간다
    if (total >= CANARY_MIN_OBS) return { ...base, status: 'CANARY_DRAINING', reason: '신규 카나리 배정 마감 — 비행 중 trace 확정을 기다린다' };
    return { ...base, status: 'CANARY_ASSIMILATED', reason: `관측 ${total}/${CANARY_MIN_OBS}` };
  }
  if (state.status === 'CANARY_DRAINING') {
    const inFlight = state.inFlightCount;
    if (!(Number.isInteger(inFlight) && inFlight === 0)) return { ...base, status: 'CANARY_DRAINING', reason: `비행 중 미확정 trace가 0으로 확인되지 않았다(${inFlight ?? '없음'})` };
    if (total < CANARY_MIN_OBS) return { ...base, status: 'CANARY_DRAINING', reason: 'INSUFFICIENT_FRONTIER_CANARY_OBSERVATIONS' };
    if (errors * 1000 > total * 20) return { ...base, status: 'CANARY_DRAINING', reason: 'FRONTIER_CANARY_ERROR_RATE_EXCEEDED' };
    if (unorderedSuccessCount > 0) return { ...base, status: 'CANARY_DRAINING', reason: 'ORDER_UNVERIFIED' };
    // 드레인 · 표본 · 오류율 · 연속 실패 무발생을 모두 넘었을 때만 ACTIVE_ASSIMILATED
    return { ...base, status: 'ACTIVE_ASSIMILATED', reason: `확정 관측 ${total}건 · 오류 ${errors}건(≤ 2.0%)` };
  }
  return { ...base, status: 'CANARY_STATE_INVALID', reason: '카나리 상태가 아니다' };
}

/** 1~4단계를 차례로. bench가 없으면 Stage 2까지(SANDBOX_BENCHMARKING). */
export function evaluateCandidate(c, {
  bench = null, canary = null, now = Date.now(), benchmarkApproval = null, ownerSecret = null, allowEnvSecret = true, currentChampionId = null,
  registeredChampions = null, championRegistryFile = null, canarySessionId = null, canaryStartedAtMs = null,
  approvedBundleSha256 = null, ownerApproval = null, repoRoot = REPO, activeCanary = null, currentChampionVersion = null, assignedTraceIdsBySession = null,
  trustedEvalManifest = null,
} = {}) {
  const trail = [];
  // C1 · GC14 · GC15 — 후속 판정은 Stage 1 ~ 4 없이 원장 회차 기록으로 본다
  if (canary) {
    if (!c || typeof c !== 'object' || !validCanaryRecord(activeCanary, c.assimilation_id)) return { status: 'CANARY_STATE_INVALID', reason: activeCanary == null ? 'CANARY_BINDING_MISMATCH' : 'CANARY_STATE_INVALID', assimilation_id: c?.assimilation_id, distillation_allowed: false, trail };
    return followupCanary(c, canary, activeCanary, { bench, now, repoRoot, currentChampionId, currentChampionVersion, championRegistryFile, assigned: assignedTraceIdsBySession ?? activeCanary.assignedTraceIdsBySession ?? null });
  }
  const s1 = stage1Radar(c, { benchmarkApproval, ownerSecret, allowEnvSecret, repoRoot });
  trail.push({ stage: 1, ...s1 });
  if (s1.status !== 'SANDBOX_BENCHMARKING') return { status: s1.status, ...(s1.reason ? { reason: s1.reason, reopen_trigger: s1.reopen_trigger } : {}), distillation_allowed: s1.distillation_allowed ?? false, trail };
  const s2 = stage2Compose(c);
  trail.push({ stage: 2, ...s2 });
  if (!s2.ok) return { status: s2.status, reason: s2.reason, reopen_trigger: s2.reopen_trigger, distillation_allowed: s1.distillation_allowed, trail };
  if (!bench) return { status: 'SANDBOX_BENCHMARKING', distillation_allowed: s1.distillation_allowed, trail };
  // GA3 — 챔피언 원장 파일을 주면 그 현역 판본으로 대조한다(현역이 있는데 판본을 확인할 수 없으면 빈 판본으로 거절)
  const led = currentChampionVersion === null && championRegistryFile != null ? loadRegisteredChampions(championRegistryFile) : null;
  const s3 = stage3Benchmark(bench, c, { currentChampionVersion: currentChampionVersion ?? ledgerVersion(led, c), repoRoot, trustedEvalManifest });
  trail.push({ stage: 3, ...s3 });
  if (!s3.ok) return { status: s3.status, reason: s3.reason, reopen_trigger: s3.reopen_trigger, distillation_allowed: s1.distillation_allowed, trail };
  const s4 = stage4Route(c, bench, s3.gate, { currentChampionId, now, registeredChampions, championRegistryFile, canarySessionId, canaryStartedAtMs, approvedBundleSha256, ownerApproval, ownerSecret, repoRoot, championVersion: s3.championVersion });
  trail.push({ stage: 4, ...s4 });
  // r2 GA1 · GA2 — 카나리를 여는 응답에는 Stage 1 ~ 4를 통과한 후보 스펙 봉인을 함께 싣는다(원장 항목에 그대로 기록)
  return { ...s4, distillation_allowed: s1.distillation_allowed, ...(s4.status === 'CANARY_ASSIMILATED' ? { canary_seal: canarySealOf(c, s4, s1.distillation_allowed, repoRoot) } : {}), trail };
}

/**
 * GC18 · r2 GA6 — 회차 확정 관측을 같은 모양 한 번씩 합친다(원장 누적 · 후속 보고 병합). 결과 칸이 잘못된 확정 행도 malformed로 남겨 다음 판정까지 승격을 막는다.
 * r3 GA7 · GA21 — 같은 회차 표식 · 같은 traceId(seq는 같거나 한쪽이 빠짐)의 유효한 확정 결과가 들어오면 그 손상 행을 대체한다.
 * traceId가 없는 손상 행은 정정할 대상이 없으므로 그대로 남는다.
 */
export function mergeCanaryObservations(...lists) {
  const out = [], seen = new Set();
  for (const o of lists.flatMap((l) => (Array.isArray(l) ? l : []))) {
    if (!o || typeof o !== 'object' || o.finalized !== true) continue;
    const f = observationFailed(o);
    const v = o.traceId ?? o.trace_id ?? o.id;
    const k = JSON.stringify({ traceId: typeof v === 'string' ? v.trim() || undefined : typeof v === 'number' && Number.isFinite(v) ? String(v) : undefined, seq: o.seq ?? o.sequence, observedAtMs: o.observedAtMs, ...(f === null ? { malformed: true } : { ok: !f }), finalized: true, canary_session_id: o.canary_session_id, canarySessionId: o.canarySessionId, sessionId: o.sessionId });
    if (!seen.has(k)) { seen.add(k); out.push(JSON.parse(k)); }
  }
  const ident = (r) => JSON.stringify([r.traceId, r.canary_session_id ?? null, r.canarySessionId ?? null, r.sessionId ?? null]);
  const fixes = new Map();
  for (const r of out) if (!r.malformed && r.traceId !== undefined) { const id = ident(r); if (!fixes.has(id)) fixes.set(id, []); fixes.get(id).push(r.seq); }
  return out.filter((r) => !(r.malformed && r.traceId !== undefined && (fixes.get(ident(r)) ?? []).some((q) => q === undefined || r.seq === undefined || q === r.seq)));
}
/** r2 GA7 — 이 회차 것이 아닌 확정 행: 다른 회차 ID가 명시됐거나 회차 시작 전(또는 잘못된) 시각이 명시된 행. */
export const foreignCanaryRow = (ac, o) => [o.canary_session_id, o.canarySessionId, o.sessionId].some((x) => x != null && x !== ac.canary_session_id)
  || (o.observedAtMs != null && !(isPosTime(o.observedAtMs) && o.observedAtMs >= ac.canaryStartedAtMs));
/** 후속 보고에서 이 회차에 속한 확정 행만(원장 병합도 이것만). */
export const ownCanaryRows = (ac, rows) => (Array.isArray(rows) ? rows : []).filter((o) => o && typeof o === 'object' && o.finalized === true && !foreignCanaryRow(ac, o));
const canaryObsFor = (ac, canary) => mergeCanaryObservations(ac.observations, ownCanaryRows(ac, canary.observations));

/** r2 GA1 · GA2 · CA8 — 카나리 개시 봉인(Stage 1 ~ 4를 통과한 후보 스펙). 후속 판정은 후속 입력이 아니라 이 봉인만 믿는다. */
// r3 GA1 · GA19 — 3판: 개시 시점에 저장소에서 실제로 풀린 대상 경로(resolved_target_files)도 봉인한다
export const CANARY_SEAL_SCHEMA_VERSION = 3;
const SEAL_FLAGS = [...RISK_FLAGS, 'license_and_tos_verified', 'distillation_allowed'];
export function canarySealOf(c, r, distillationAllowed, repoRoot = REPO) {
  const targets = normalizedTargetFiles(c.target_files);
  return {
    seal_schema_version: CANARY_SEAL_SCHEMA_VERSION, bundle_sha256: r.canary_bundle_sha256, assimilation_id: c.assimilation_id,
    candidate_version: c.candidate_version ?? null, baseline_champion_id: c.baseline_champion_id ?? null, baseline_champion_version: r.baseline_champion_version ?? null,
    target_files: targets, resolved_target_files: resolvedTargetFiles(targets, repoRoot),
    ...Object.fromEntries(SEAL_FLAGS.map((k) => [k, strictTrue(c[k])])), distillation_allowed: strictTrue(distillationAllowed),
  };
}
/**
 * r3 GA1 · GA19 — 봉인된 대상 경로를 지금 저장소에서 다시 링크 순회 · 해석한다. 외부 · 풀 수 없는 경로가 되었거나, 개시 때 없던 성역 접촉이 생겼거나,
 * 실제 경로가 개시 때와 달라졌으면 그 까닭(문자열), 그대로면 null. 봉인에 실제 경로가 없으면 확인할 수 없으므로 까닭을 돌려준다.
 */
function sealTargetDrift(seal, repoRoot) {
  if (!Array.isArray(seal.target_files) || !Array.isArray(seal.resolved_target_files)) return 'RESOLVED_TARGETS_NOT_SEALED';
  const now = seal.target_files.map((f) => resolveTargetRealRel(f, repoRoot));
  if (now.some((r) => !r.ok || r.escaped || r.realRel === null)) return 'INVALID_OR_EXTERNAL_TARGET_PATH';
  // 링크를 지나는 입력 경로는 그 자체로 성역 취급(소유자 승인)이므로, 성역 여부는 실제 경로끼리 비교한다(개시 때 실제 경로가 성역이 아니었는데 지금 성역)
  const sealedReal = new Map(seal.resolved_target_files.map((x) => (Array.isArray(x) ? [x[0], x[1]] : [null, null])));
  const realSanctuary = (rel) => typeof rel !== 'string' || !rel || kernel.isSanctuaryPath(rel, { repoRoot });
  if (seal.target_files.some((f, i) => realSanctuary(now[i].realRel) && !realSanctuary(sealedReal.get(f)))) return 'SANCTUARY_TARGET_AFTER_SEAL';
  if (canonical(seal.target_files.map((f, i) => [f, now[i].realRel])) !== canonical(seal.resolved_target_files)) return 'RESOLVED_TARGET_CHANGED';
  return null;
}
const sealOf = (ac) => { const s = ac?.canary_seal; return s && typeof s === 'object' && !Array.isArray(s) && s.seal_schema_version === CANARY_SEAL_SCHEMA_VERSION && s.bundle_sha256 === ac.canary_bundle_sha256 && s.assimilation_id === ac.assimilation_id ? s : null; };
/** 후속 후보 입력에 든 스펙 칸이 봉인과 다른가(빠진 칸은 대조하지 않는다). */
function sealMismatch(c, seal) {
  try {
    if (c.target_files !== undefined && (invalidTargetFiles(c) || canonical(normalizedTargetFiles(c.target_files)) !== canonical(seal.target_files))) return 'target_files';
  } catch { return 'target_files'; }
  for (const k of SEAL_FLAGS) if (c[k] !== undefined && strictTrue(c[k]) !== seal[k]) return k;
  for (const k of ['candidate_version', 'baseline_champion_id']) if (c[k] !== undefined && c[k] !== seal[k]) return k;
  return null;
}

/**
 * C1 · C2 · GC14 ~ GC24 · r2 — 원장 회차의 후속 판정. 종결 상태 고정, 출발 상태는 ac.status, 현역 변경(증명된 변경)은 ROLLED_BACK,
 * 현역을 확인하지 못하면 관측 롤백만 하고 나머지는 비종결 BLOCKED(CHAMPION_STATE_UNVERIFIED), 복귀 대상 미상은 restore: null.
 */
// r3 GA3 · GA17 — 역증류 허용은 유효한 활성 카나리(CANARY_ASSIMILATED · CANARY_DRAINING) · ACTIVE_ASSIMILATED 응답에서만 봉인값이 나간다.
// 롤백 · 보류 · 무효(이미 롤백된 회차 재조회 포함)는 언제나 false
const DISTILLATION_LIVE = Object.freeze(['CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ACTIVE_ASSIMILATED']);
function followupCanary(c, canary, ac, opts) {
  const r = followupCanaryCore(c, canary, ac, opts);
  return { ...r, distillation_allowed: DISTILLATION_LIVE.includes(r.status) && r.distillation_allowed === true && ac.distillation_allowed !== false };
}
function followupCanaryCore(c, canary, ac, { bench, now, repoRoot, currentChampionId, currentChampionVersion, championRegistryFile, assigned }) {
  const seal = sealOf(ac);
  // GA2 · CA8 — 응답의 역증류 허용은 개시 때 Stage 1을 거쳐 봉인한 값만(후속 입력 c.distillation_allowed는 보지 않는다)
  const extra = { distillation_allowed: seal ? strictTrue(seal.distillation_allowed) : false, trail: [] };
  const csid = canary.canary_session_id ?? canary.canarySessionId ?? null, prior = canary.canaryStartedAtMs ?? canary.canary_started_at_ms ?? canary.startedAtMs ?? null;
  const ref = nonEmpty(ac.previous_champion_ref) ? ac.previous_champion_ref : null, baseRef = ref ?? championRef(c);
  const invalid = (reason, o = {}) => ({ status: 'CANARY_STATE_INVALID', reason, assimilation_id: c.assimilation_id, previous_champion_ref: ref, ...o, ...extra });
  if (csid === ac.canary_session_id && (prior === null || !isPosTime(prior) || prior > now)) return invalid('MISSING_CANARY_STARTED_AT');
  if (canary.assimilation_id !== c.assimilation_id || csid !== ac.canary_session_id || prior !== ac.canaryStartedAtMs || canary.canary_bundle_sha256 !== ac.canary_bundle_sha256) return invalid('CANARY_BINDING_MISMATCH');
  // GC23 — 미확정 행 먼저 제외. r2 GA7 — 다른 회차 · 회차 전 시각 행은 따로 떼어 두고, 이 회차 행만으로 롤백을 먼저 본다
  const finals = (Array.isArray(canary.observations) ? canary.observations : []).filter((o) => o && typeof o === 'object' && o.finalized === true);
  const foreignCount = finals.filter((o) => foreignCanaryRow(ac, o)).length;
  const base = { assimilation_id: c.assimilation_id, previous_champion_ref: ref, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, canary_bundle_sha256: ac.canary_bundle_sha256, ...extra };
  const close = (reason, o = {}) => ({ ...o, ...base, status: 'ROLLED_BACK', restore: ref, reason: ref ? reason : `${reason} · RESTORE_TARGET_UNVERIFIED` });
  if (ac.status === 'ROLLED_BACK') return close('이미 롤백된 카나리 회차');
  if (ac.status === 'ACTIVE_ASSIMILATED') return { ...base, status: 'ACTIVE_ASSIMILATED', reason: '이미 승격된 카나리 회차' };
  // GC10 · C1 · r2 GA3 · GA14 · CA1 — 현역 { id, version }(원장 파일 우선)을 개시 당시 기준과 대조. 「확인 못 함」은 「바뀜」이 아니다
  const ledgerGiven = championRegistryFile != null, led = ledgerGiven ? loadRegisteredChampions(championRegistryFile) : null;
  const ids = ledgerGiven ? (led ? [led.active] : null) : currentChampionId == null ? null : Array.isArray(currentChampionId) ? currentChampionId : [currentChampionId];
  const acVer = nonEmpty(ac.baseline_champion_version) ? ac.baseline_champion_version : null;
  const curVer = noChampion(baseRef) === null ? INITIAL_NO_CHAMPION_VERSION : led ? led.activeVersion : ledgerGiven ? null : currentChampionVersion;
  let champion = 'same';
  if (!ids || !ids.length) champion = 'unverified';
  else if (!ids.some((x) => noChampion(x) === noChampion(baseRef))) champion = 'changed';
  else if (acVer === null || !nonEmpty(curVer)) champion = 'unverified';
  else if (curVer !== acVer) champion = 'changed';
  if (champion === 'changed') return close('CHAMPION_CHANGED_DURING_CANARY — 승격을 막고 개시 당시 기준 챔피언으로 되돌린다');
  // r3 GA2 · GA22 — 이 회차(ID · 시작 시각 · 묶음 지문 일치)에 귀속된 관측의 롤백 조건을 후보 칸 대조보다 먼저 본다
  const cv = canaryEvaluate({ status: ac.status, previous_champion_ref: baseRef, observations: canaryObsFor(ac, canary), inFlightCount: canary.inFlightCount, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, assignedTraceIdsBySession: assigned }, now);
  // GA1 — 후속 후보 입력의 스펙 칸(대상 파일 · 위험 · 허가 플래그 · 판본)이 개시 봉인과 다르면 이 회차 보고가 아니다(롤백 사유가 있으면 먼저 닫는다)
  const diff = seal ? sealMismatch(c, seal) : null;
  if (diff) return cv.status === 'ROLLED_BACK' ? close(cv.reason, cv) : invalid('CANARY_CANDIDATE_MISMATCH', { mismatch_field: diff });
  // r3 GA1 · GA19 — 벤치 유무와 무관하게 봉인된 대상 경로를 지금 저장소에서 다시 풀어 본다. 외부 · 성역으로 바뀌었거나 실제 경로가 달라졌으면 승격하지 않고 닫는다
  const drift = seal ? sealTargetDrift(seal, repoRoot) : null;
  if (drift) return cv.status === 'ROLLED_BACK' ? close(cv.reason, cv) : close(`CANARY_TARGET_DRIFT — ${drift} · 개시 때 승인 범위의 대상이 아니다`, { ...cv, target_drift: drift });
  let benchVerified = false;
  if (bench) {
    let sha = null;
    try { sha = currentApprovalBundle({ ...c, baseline_champion_version: acVer ?? (nonEmpty(curVer) ? curVer : c.baseline_champion_version ?? null) }, bench, kernel.evaluateParetoGate({ challenger: bench.challenger, champion: bench.champion }), repoRoot)?.sha ?? null; } catch { /* 계산할 수 없음 */ }
    if (sha !== ac.canary_bundle_sha256) {
      const lv = legacyCanaryVerdict(c, bench, canary, ac, now, repoRoot, extra, { assigned });
      if (!lv) return invalid('CANARY_BINDING_MISMATCH');
      if (lv.status === 'ROLLED_BACK') return lv;
      return champion === 'unverified' ? { ...lv, status: 'BLOCKED', reason: 'CHAMPION_STATE_UNVERIFIED' } : foreignCount ? invalid('CANARY_BINDING_MISMATCH', { foreign_observation_count: foreignCount }) : lv;
    }
    benchVerified = true;
  }
  extra.trail.push({ stage: 4, canary: cv });
  // 이 회차 관측으로 롤백 조건에 닿았으면 현역 미확인 · 다른 회차 혼입과 무관하게 롤백한다
  if (cv.status === 'ROLLED_BACK') return close(cv.reason, cv);
  if (foreignCount) return invalid('CANARY_BINDING_MISMATCH', { foreign_observation_count: foreignCount });
  if (champion === 'unverified') return { ...cv, ...base, status: 'BLOCKED', reason: 'CHAMPION_STATE_UNVERIFIED', canary_status: cv.status };
  // GA1 — 봉인이 없는(구판 지문 · 봉인 전 판) 회차는 지금 판 벤치로 묶음 지문을 다시 증명하지 않으면 승격하지 않는다
  if (cv.status === 'ACTIVE_ASSIMILATED' && !seal && !benchVerified) return { ...cv, ...base, status: 'CANARY_DRAINING', reason: 'CANARY_SEAL_UNVERIFIED — 봉인 없는 회차는 지금 판 벤치로 묶음 지문을 다시 증명해야 승격한다' };
  return { ...cv, ...base };
}

/**
 * GA12 — 새 판 바인딩(벤치 · 승인 묶음 해시 입력이 바뀐 판)에 맞지 않는 활성 카나리. 회차 ID · 시작 시각 · 원장 묶음 지문이 원장 레코드와 먼저 맞아야 한다
 * (아니면 null — 무관한 입력으로 현행 회차를 롤백하지 못한다). 구판 묶음 지문과 맞으면 관측으로 롤백을 판정하되 승격은 롤백으로 닫고,
 * 새 판 묶음 지문이 원장과 다른데 구판 지문과도 맞지 않으면 직전 챔피언으로 롤백해 새 판 기준 재벤치마크를 요구한다(requireCompatible이면 null).
 */
function legacyCanaryVerdict(c, bench, canary, ac, now, repoRoot, extra, { newBundle = null, requireCompatible = false, assigned = null } = {}) {
  if (!validCanaryRecord(ac, c.assimilation_id) || !['CANARY_ASSIMILATED', 'CANARY_DRAINING'].includes(ac.status) || (newBundle !== null && newBundle === ac.canary_bundle_sha256)) return null;
  const csid = canary.canary_session_id ?? canary.canarySessionId ?? null, prior = canary.canaryStartedAtMs ?? canary.canary_started_at_ms ?? canary.startedAtMs ?? null;
  if (canary.assimilation_id !== c.assimilation_id || csid !== ac.canary_session_id || prior !== ac.canaryStartedAtMs || canary.canary_bundle_sha256 !== ac.canary_bundle_sha256) return null;
  // GC24 — 복귀 대상은 원장 기록에서만
  const ref = nonEmpty(ac.previous_champion_ref) ? ac.previous_champion_ref : null, evalRef = ref ?? championRef(c);
  const base = { assimilation_id: c.assimilation_id, previous_champion_ref: ref, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, canary_bundle_sha256: ac.canary_bundle_sha256, ...extra };
  if (!evalRef) return { ...base, status: 'CANARY_STATE_INVALID', reason: '롤백 대상(previous_champion_ref)이 없다' };
  const close = (reason, o = {}) => ({ ...o, ...base, status: 'ROLLED_BACK', restore: ref, reason: ref ? reason : `${reason} · RESTORE_TARGET_UNVERIFIED` });
  let compatible = false;
  try {
    const gate = kernel.evaluateParetoGate({ challenger: bench.challenger, champion: bench.champion });
    compatible = [1, 2].some((lv) => currentApprovalBundle(c, bench, gate, repoRoot, lv)?.sha === ac.canary_bundle_sha256);
  } catch { /* 계산할 수 없으면 호환 아님 */ }
  if (!compatible) return requireCompatible ? null : close('LEGACY_CANARY_BUNDLE_INCOMPATIBLE — 직전 챔피언으로 되돌리고 새 판 기준으로 다시 맞대결');
  const cv = canaryEvaluate({
    status: ac.status, previous_champion_ref: evalRef, // GC16 — 출발 상태는 원장만
    observations: canaryObsFor(ac, canary), inFlightCount: canary.inFlightCount, canaryStartedAtMs: ac.canaryStartedAtMs, canary_session_id: ac.canary_session_id, assignedTraceIdsBySession: assigned,
  }, now);
  if (cv.status === 'ACTIVE_ASSIMILATED') return close('LEGACY_CANARY_PROMOTION_BLOCKED — 구판 회차는 승격하지 않는다. 새 판 기준으로 다시 맞대결', cv);
  return cv.status === 'ROLLED_BACK' ? close(cv.reason, cv) : { ...cv, ...base };
}

export async function main(argv, { log = console.log, ownerSecret = null, now = Date.now(), canaryLockWaitMs = 10_000 } = {}) {
  const VALUE_FLAGS = ['--승인기록', '--소유자승인', '--챔피언', '--챔피언원장', '--카나리회차', '--카나리시작', '--저장소', '--카나리원장', '--배정원장', '--평가원장'];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  for (const k of VALUE_FLAGS) {
    if (argv.includes(k) && (!val(k) || val(k).startsWith('--'))) { log(`${k} 뒤에 값이 없다`); return 2; }
  }
  const valueIdx = new Set(VALUE_FLAGS.map((k) => argv.indexOf(k)).filter((i) => i >= 0).map((i) => i + 1));
  const file = argv.find((a, i) => !a.startsWith('--') && !valueIdx.has(i));
  if (!file) { log('사용: node tools/기술흡수관문.mjs <후보.json> [--승인기록 <원장 승인.json>] [--소유자승인 <서명 승인.json>] [--챔피언 <지금 활성 챔피언 ID>] [--챔피언원장 <파일>] [--카나리회차 <ID>] [--카나리시작 <ms>] [--카나리원장 <파일>] [--배정원장 <파일>] [--평가원장 <신뢰 평가 실행 기록>] [--json]   (후보 JSON: { candidate, bench?, canary? } 또는 후보 칸 그대로)'); return 2; }
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  const c = j.candidate || j;
  const stop = (reason, status = 'REJECTED_WITH_REOPEN') => { const r = { status, reason, assimilation_id: c.assimilation_id }; log(argv.includes('--json') ? JSON.stringify(r) : `${r.status} · ${r.reason}`); return 3; };
  if ([...fs.readFileSync(file, 'utf8').matchAll(/"sampleCount"\s*:\s*-?(\d{16,})/g)].some((m) => BigInt(m[1]) > BigInt(Number.MAX_SAFE_INTEGER))) return stop('INSUFFICIENT_GOLDEN_SAMPLES');
  // 유료 평가 승인은 후보 파일이 아니라 따로 준 원장 승인 기록에서만 읽는다
  const approvalFile = val('--승인기록');
  const benchmarkApproval = approvalFile ? JSON.parse(fs.readFileSync(approvalFile, 'utf8')) : null;
  const ownerApprovalFile = val('--소유자승인');
  const ownerApproval = ownerApprovalFile ? JSON.parse(fs.readFileSync(ownerApprovalFile, 'utf8')) : null;
  // GA45 — --챔피언 문자열만 믿지 않고 챔피언 원장의 실제 활성 · 등록 챔피언과 대조한다(원장이 없으면 INITIAL_BASELINE 밖은 차단)
  // GC11 — 기본 원장은 모두 --저장소 기준
  const repoRoot = path.resolve(val('--저장소') ?? REPO);
  const ledgerFile = val('--챔피언원장') || championLedgersOf(repoRoot).find((f) => fs.existsSync(f)) || null;
  const ledger = ledgerFile ? loadRegisteredChampions(ledgerFile) : null;
  const claimed = val('--챔피언') ?? null;
  // GB2 · B1 · GA19 — 평가(bench)는 정상으로 읽은 원장만 최초 배치 · 현역을 증명한다(--최초배치는 증빙이 아니다), --챔피언이 현역과 다르면 즉시 차단
  // r2 GA14 · CA1 — 후속 카나리 보고는 여기서 돌려보내지 않는다(현역 변경 · 미확인은 followupCanary가 원장으로 판정해 롤백 · 보류를 정한다)
  if (!j.canary && ((j.bench && !ledger) || (claimed !== null && claimed !== ledger?.active))) {
    const r = { status: 'REJECTED_WITH_REOPEN', reason: 'UNVERIFIED_BASELINE_CHAMPION', assimilation_id: c.assimilation_id, reopen_trigger: '챔피언 원장의 현역 챔피언 ID로 다시 맞대결' };
    log(argv.includes('--json') ? JSON.stringify(r) : `${r.status} · ${r.reason}`);
    return 3;
  }
  const startArg = val('--카나리시작');
  const canaryFile = val('--카나리원장') ?? path.join(repoRoot, '.tmp', '기술흡수', '활성카나리.json');
  const assignFile = val('--배정원장') ?? path.join(repoRoot, '.tmp', '기술흡수', '카나리배정.json');
  // GA6 — 원장 읽기부터 상태 전이 저장까지 OS 커널 잠금 하나 안에서 한다(동시 개시 · 드레인과 롤백 경합으로 기록이 사라지지 않게)
  const lock = OS잠금(`${canaryFile}.oslock.sqlite`, { 기다림ms: canaryLockWaitMs });
  if (lock.busy) return stop('CANARY_LEDGER_BUSY');
  let r;
  try {
    let canaryLedger = {};
    try { canaryLedger = JSON.parse(fs.readFileSync(canaryFile, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') return stop('CANARY_LEDGER_UNREADABLE'); }
    if (!canaryLedger || typeof canaryLedger !== 'object' || Array.isArray(canaryLedger)) return stop('CANARY_LEDGER_UNREADABLE');
    const prev = Object.hasOwn(canaryLedger, c.assimilation_id) ? canaryLedger[c.assimilation_id] : undefined;
    // GA5 — 원장 항목이 있으면 형식이 맞아야 하고, 후속 판정에는 원장 레코드가 꼭 있어야 한다(--카나리회차 · --카나리시작으로 대신하지 않는다)
    if (prev !== undefined && !validCanaryRecord(prev, c.assimilation_id)) return stop('CANARY_STATE_INVALID', 'CANARY_STATE_INVALID');
    if (j.canary && prev === undefined) return stop('CANARY_BINDING_MISMATCH', 'CANARY_STATE_INVALID');
    // GC10 — 잠금 안에서 챔피언 원장을 다시 읽는다
    const led = ledgerFile ? loadRegisteredChampions(ledgerFile) : null;
    if (!j.canary && ((j.bench && !led) || (claimed !== null && claimed !== led?.active))) return stop('UNVERIFIED_BASELINE_CHAMPION');
    // r2 GA4 — 명시한 배정 원장이 없거나, 후속 판정에 쓸 배정 원장이 깨졌으면 빈 배정으로 넘기지 않고 비종결로 거절한다(카나리 원장은 건드리지 않는다)
    let assigned = null, assignRead = false;
    const assignGiven = val('--배정원장') !== undefined;
    try { assigned = JSON.parse(fs.readFileSync(assignFile, 'utf8')); assignRead = true; } catch (e) { if (assignGiven || (j.canary && e.code !== 'ENOENT')) return stop('ASSIGNMENT_LEDGER_UNREADABLE', 'BLOCKED'); }
    // r3 GA8 · GA20 — 실제로 읽은 배정 원장이 JSON null · 배열 · 원시값이면 빈 배정으로 넘기지 않고 비종결로 거절한다
    if (assignRead && (!assigned || typeof assigned !== 'object' || Array.isArray(assigned))) return stop('ASSIGNMENT_LEDGER_UNREADABLE', 'BLOCKED');
    // r3 GA9 — 신뢰 평가 원장(평가기가 남긴 실행 기록). 명시한 파일을 못 읽거나, 있는 원장이 깨졌으면 거절한다
    const evalGiven = val('--평가원장') !== undefined, evalFile = val('--평가원장') ?? evalLedgerOf(repoRoot);
    let trustedEvalManifest = null;
    try { trustedEvalManifest = parseTrustedEvalManifest(fs.readFileSync(evalFile, 'utf8')); if (trustedEvalManifest === null) return stop('EVAL_LEDGER_UNREADABLE'); } catch (e) { if (evalGiven || e.code !== 'ENOENT') return stop('EVAL_LEDGER_UNREADABLE'); }
    // C2 · GC17 — 미종결 회차는 재개시로 덮어쓰지 않는다
    const live = prev && ['CANARY_ASSIMILATED', 'CANARY_DRAINING'].includes(prev.status);
    // GA44 — CLI는 SYNK_OWNER_APPROVAL_SECRET 환경변수를 받지 않는다(소유자 키 파일 또는 시험용 ownerSecret 주입만)
    r = evaluateCandidate(c, {
      bench: j.bench || null, canary: j.canary || null, benchmarkApproval, ownerSecret, allowEnvSecret: false, now,
      currentChampionId: led ? led.active : null, currentChampionVersion: ledgerVersion(led, c), registeredChampions: led ? led.ids : null, championRegistryFile: led ? ledgerFile : null, ownerApproval,
      assignedTraceIdsBySession: assigned && typeof assigned === 'object' && !Array.isArray(assigned) ? assigned : null, trustedEvalManifest,
      canarySessionId: j.canary ? null : val('--카나리회차') ?? null, canaryStartedAtMs: !j.canary && startArg !== undefined ? Number(startArg) : null, repoRoot, activeCanary: j.canary ? prev : null,
    });
    if (!j.canary && live && r.status === 'CANARY_ASSIMILATED') {
      if (r.canary_bundle_sha256 !== prev.canary_bundle_sha256) return stop('CANARY_ALREADY_ACTIVE', 'CANARY_STATE_INVALID');
      // r2 GA5 — 드레인 중인 회차에는 새 트래픽을 배정하지 않는다
      r = { ...r, status: prev.status, reason: 'CANARY_ALREADY_ACTIVE', canary_session_id: prev.canary_session_id, canaryStartedAtMs: prev.canaryStartedAtMs, traffic_share: prev.status === 'CANARY_DRAINING' ? 0 : prev.traffic_share ?? r.traffic_share ?? 0.1 };
    } else if (r.canary_session_id && (j.canary ? CANARY_LEDGER_STATUSES.includes(r.status) : r.status === 'CANARY_ASSIMILATED')) {
      // r2 GA3 · GA7 · CA1 — 후속 판정이 보류(BLOCKED) · 무효면 원장을 고치지 않는다(관측도 병합하지 않는다)
      // GA7 · GA27 · GA39 — 원장에 이미 있는 회차 ID(종료된 회차 포함)로는 다시 열지 않는다. 앞 회차는 closed_sessions에 남겨 롤백 결정을 영구 보존한다
      const closed = Array.isArray(prev?.closed_sessions) ? prev.closed_sessions : [];
      let next;
      // C2 · GC16 — 단방향 전이만 기록(종결 고정 · 오류 상태 미기록)
      const legal = live && ({ CANARY_ASSIMILATED: ['CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ROLLED_BACK'], CANARY_DRAINING: ['CANARY_DRAINING', 'ACTIVE_ASSIMILATED', 'ROLLED_BACK'] })[prev.status].includes(r.status);
      if (j.canary) {
        next = { ...prev, status: legal ? r.status : prev.status, ...(live ? { observations: mergeCanaryObservations(prev.observations, ownCanaryRows(prev, j.canary.observations)) } : {}) };
        // r3 GA3 — 롤백으로 닫힌 회차는 저장 상태에도 역증류 불허를 남긴다
        if (next.status === 'ROLLED_BACK') next.distillation_allowed = false;
      }
      else {
        // GC13 — 회차 ID는 원장 전체에서 유일
        const everyone = Object.values(canaryLedger).flatMap((x) => (x && typeof x === 'object' ? [x, ...(Array.isArray(x.closed_sessions) ? x.closed_sessions : [])] : []));
        if (everyone.some((x) => x && x.canary_session_id === r.canary_session_id) || (prev && [prev, ...closed].some((x) => x && x.canaryStartedAtMs === r.canaryStartedAtMs && x.canary_bundle_sha256 === r.canary_bundle_sha256))) {
          return stop('CANARY_SESSION_REUSED', 'CANARY_STATE_INVALID');
        }
        const archived = prev ? [...closed, { canary_session_id: prev.canary_session_id, canaryStartedAtMs: prev.canaryStartedAtMs, canary_bundle_sha256: prev.canary_bundle_sha256, status: prev.status }] : [];
        next = { assimilation_id: c.assimilation_id, canary_session_id: r.canary_session_id, canaryStartedAtMs: r.canaryStartedAtMs, canary_bundle_sha256: r.canary_bundle_sha256, status: r.status, previous_champion_ref: r.previous_champion_ref ?? null, baseline_champion_version: r.baseline_champion_version ?? null, ...(r.canary_seal ? { canary_seal: r.canary_seal } : {}), ...(archived.length ? { closed_sessions: archived } : {}) };
      }
      const tmp = `${canaryFile}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.mkdirSync(path.dirname(canaryFile), { recursive: true });
      lock.지키기();
      fs.writeFileSync(tmp, `${JSON.stringify({ ...canaryLedger, [c.assimilation_id]: next }, null, 2)}\n`);
      fs.renameSync(tmp, canaryFile);
    }
  } finally { lock.풀기(); }
  if (argv.includes('--json')) log(JSON.stringify(r));
  else log(`${r.status}${r.reason ? ` · ${r.reason}` : ''}${r.approval_bundle_sha256 ? ` · 승인 지문 ${r.approval_bundle_sha256}` : ''}`);
  return ['SANDBOX_BENCHMARKING', 'CANARY_ASSIMILATED', 'CANARY_DRAINING', 'ACTIVE_ASSIMILATED'].includes(r.status) ? 0 : 3;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
