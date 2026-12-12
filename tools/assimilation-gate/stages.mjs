import * as kernel from '../../packages/origin-kernel/src/index.mjs';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  REPO, trustedEvalFor, INITIAL_BASELINE, noChampion, championRef, isPosTime, loadRegisteredChampions,
  nonEmpty, toIdSet, registryOk,
} from './ledgers.mjs';

export const MIN_GOLDEN_SAMPLES = 100;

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
      // 실제로 존재하는 조각은 NTFS 짧은 이름과 대소문자 별칭을 풀어 다음 조각의 기준으로 쓴다.
      cur = fs.realpathSync.native(next);
      if (inside(cur)) transit = false; else if (!(transit && ancestor(cur))) return escaped;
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
  c = { ...c, baseline_champion_version: championVersion ?? (initial ? c.baseline_champion_version ?? INITIAL_NO_CHAMPION_VERSION : null) };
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

export { strictTrue, resolvedTargetFiles, nonEmpty, canonical, currentApprovalBundle };
