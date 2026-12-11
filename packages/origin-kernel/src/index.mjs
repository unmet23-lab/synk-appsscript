// @synk/origin-kernel — ORIGIN v3 법인 자율 경영 커널(마스터 설계 2-3절 4번 · 7-1절 1번).
// 고객용 · 공용 대상(desktop/, 공개 experiences/, 고객 웹 /account/, packages/synk-core · motif · atlas)에서 이 패키지를 가져오면 안 된다.
export {
  AXES, AXIS_MIN, AXIS_MAX, QUALITY_FLOOR, COMPREHENSION_FLOOR, MAX_REGRESSION,
  assertFiniteNumber, toUnits4, unitsToNumber, round4, clampAxisUnits, normalizeSixAxis, computeSixAxisHarmony, minRequiredHarmonicUnits, evaluateParetoGate,
} from './six-axis.mjs';
export { TASK_KINDS, LANES, ROUTES, POLICY_LOCKED, laneSnapshot, routeOrder, routeTask } from './vendor-balancer.mjs';
export {
  ALL_DEPT, ALL_SLOT_CAP, FROZEN_CATEGORY, FROZEN_CATEGORIES, ORIGIN_MODULES, SANCTUARY_PATTERNS, SANCTUARY_DIRS,
  normalizeRepoPath, isSanctuaryPath, filterFrozen, applyAllSlotCap, admitBoardCards, loadOriginModules, boardNext,
} from './board-bridge.mjs';

export const KERNEL_NAME = '@synk/origin-kernel';
export const KERNEL_VERSION = '0.1.0';
