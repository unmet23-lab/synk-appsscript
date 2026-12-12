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
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  REPO, parseTrustedEvalManifest, evalLedgerOf, championLedgersOf, loadRegisteredChampions, ledgerVersion,
  CANARY_LEDGER_STATUSES, validCanaryRecord,
} from './assimilation-gate/ledgers.mjs';
import { evaluateCandidate, mergeCanaryObservations, ownCanaryRows } from './assimilation-gate/canary.mjs';

export {
  recordTrustedEvalRun, parseTrustedEvalManifest, evalLedgerOf, INITIAL_BASELINE, championLedgersOf,
  DEFAULT_CHAMPION_LEDGERS, loadRegisteredChampions, CANARY_LEDGER_STATUSES, validCanaryRecord,
} from './assimilation-gate/ledgers.mjs';
export {
  MIN_GOLDEN_SAMPLES, PROVEN_METHOD_ANCHORS, RISK_FLAGS, invalidRiskFlags, normalizedTargetFiles,
  resolveTargetRealRel, targetFilesResolvable, benchmarkApprovalFingerprint, OWNER_KEY_FILE, ownerApprovalSecret,
  ownerApprovalSignature, ownerAssimilationSignature, verifyOwnerApproval, invalidTargetFiles,
  verifyBenchmarkApproval, stage1Radar, stage2Compose, RAW_EVIDENCE_TOLERANCE, RAW_EVIDENCE_MIN_RECORDS,
  aggregateRawEvidenceSide, verifyRawEvidence, stage3Benchmark, INITIAL_NO_CHAMPION_VERSION, computeBenchmarkSha256,
  approvalBundleSha256, targetTouchesSanctuary, canarySessionIdOf, stage4Route, verifyPendingApproval,
} from './assimilation-gate/stages.mjs';
export {
  CANARY_MIN_OBS, CANARY_EARLY_MIN, CANARY_MAX_MS, CONSECUTIVE_FAIL_TRIP, isFinalObservation,
  collectFinalObservations, uniqueFinalObservations, scanRollbackTrip, canaryEvaluate, evaluateCandidate,
  mergeCanaryObservations, foreignCanaryRow, ownCanaryRows, CANARY_SEAL_SCHEMA_VERSION, canarySealOf,
} from './assimilation-gate/canary.mjs';

const { OS잠금 } = createRequire(import.meta.url)('./lib/OS잠금.js');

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
