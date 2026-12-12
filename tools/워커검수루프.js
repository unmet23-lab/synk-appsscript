#!/usr/bin/env node
'use strict';
/**
 * 워커 → 검수 → 재수정 폐루프와 안전 반입기 (설계서 6-1절 · 6-2절).
 *
 *   node tools/워커검수루프.js --대상 <허용경로,…> --워커 "<명령>" --검수 "<명령>"
 *        [--시험경로 <경로,…>] [--문맥경로 <경로,…>] [--지시 <글>] [--최대회차 3] [--P1문턱 1]
 *        [--최대줄 600] [--최대파일 25] [--저장소 <경로>] [--읽기전용nm <경로>] [--json]
 *   node tools/워커검수루프.js --복구 <runId> [--저장소 <경로>] [--json]
 *
 * 종료 코드: 0 통과 · 2 인자/성역 위반 · 5 동시 수정/후속 편집 보존 충돌 · 12 미수렴 · 13 허용 경로 이탈
 *           14 시험 삭제·약화 · 15 패치 비대화 · 16 STOP 정지 · 17 [ID]별 Red-to-Green 실패 · 18 워커 실행 실패
 *
 * 워커는 격리 사본(`.tmp/워커검수루프/run-<id>/exec-<고유>/work`, 자체 `git init` 경계 + GIT_CEILING_DIRECTORIES)에서만 일하고,
 * 경계 검사를 통과한 순간의 확정본(`exec-<고유>/frozen`)과 그때 메모리에 확정한 변경 목록만 반입 후보가 된다(시험·검수 부산물 제외).
 * 원본 저장소 반입은 같은 볼륨의 `.tmp/워커검수루프/wal-<id>/`를 거치는 6단계 WAL(파일 ID·해시 대조, 쓰기 배제 핸들,
 * 보호/상속 상태까지 맞춘 DACL 승계)로만 한다.
 */

const {
  EXIT, CHECKPOINTS, SANCTUARY_PATTERNS, SANCTUARY_EXEMPLARS, sanctuaryMatch, isSanctuaryPath,
  LoopExit, escapeRegExp, splitShellWords, posixWrapArgv, posixReadonlyHelper, defaultStopFile,
  checkStop,
} = require('./worker-loop/sanctuary.cjs');
const {
  listFiles, isRunnableTest, lineDelta, diffTrees, freezeSnapshot, planFrozenChanges,
  startMissingWatcher,
} = require('./worker-loop/diff-scope.cjs');
const {
  analyzeTestWeakening, astTestInfo, parseTapDiagnostic, isAssertionFailure, verifyRedToGreenForFindings,
  hasTopLevelTest, newSymbolImports, severityOf, reviewIncompleteReason, validFinding,
} = require('./worker-loop/ast-weakening.cjs');
const {
  isolateFile, applyInheritedDacl, acquireWalLock, releaseWalLock, protectRunDir,
  daclOnlyOwner, fsyncDir, commitWithWal, recoverOrRollbackWal, bridgeSpec, bridgeManifestOk,
  compileBridgeBytes,
} = require('./worker-loop/win32-wal-legacy.cjs');
const {
  childEnv, runWorkerReviewLoop, safeCleanupOwnedDir,
} = require('./worker-loop/runner.cjs');
const {
  main,
} = require('./worker-loop/cli.cjs');

module.exports = {
  EXIT,
  CHECKPOINTS,
  SANCTUARY_PATTERNS,
  isSanctuaryPath,
  sanctuaryMatch,
  checkStop,
  SANCTUARY_EXEMPLARS,
  analyzeTestWeakening,
  diffTrees,
  lineDelta,
  listFiles,
  isRunnableTest,
  severityOf,
  reviewIncompleteReason,
  parseTapDiagnostic,
  isAssertionFailure,
  verifyRedToGreenForFindings,
  hasTopLevelTest,
  newSymbolImports,
  childEnv,
  isolateFile,
  applyInheritedDacl,
  acquireWalLock,
  releaseWalLock,
  protectRunDir,
  daclOnlyOwner,
  fsyncDir,
  astTestInfo,
  startMissingWatcher,
  validFinding,
  commitWithWal,
  recoverOrRollbackWal,
  runWorkerReviewLoop,
  safeCleanupOwnedDir,
  freezeSnapshot,
  planFrozenChanges,
  splitShellWords,
  posixWrapArgv,
  posixReadonlyHelper,
  bridgeSpec,
  bridgeManifestOk,
  compileBridgeBytes,
  escapeRegExp,
  defaultStopFile,
  LoopExit,
  main,
};

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { process.stderr.write(`${e.stack || e}\n`); process.exitCode = EXIT.WORKER; });
}
