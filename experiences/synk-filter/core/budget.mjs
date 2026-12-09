// SYNK Filter 하루 묶음과 원가 표시 (WaveC v0.6 2.0절 dayKey, 2.5절 원가 통제)
// - dayKey: Asia/Seoul(UTC+9) 시각에서 4시간을 뺀 날짜(새벽 04:00 경계). 서버 원가 장부와 같다.
// - 1단계 상한(쟁점 3 확정): 1인 하루 ₩100, 한 달 ₩1,500, 서비스 전체 하루 ₩5,000, 다듬기 하루 2회
// 화면은 표시만 하고, 실제 집행은 서버 원자 장부가 한다. DOM · Node 의존 없음.

export const BUDGET = Object.freeze({
  perDayKrw: 100,
  perMonthKrw: 1500,
  globalDayKrw: 5000,
  refinePerDay: 2,
  refineCostKrw: 50,
  metaPerDay: 100,
  stage2: Object.freeze({ perDayKrw: 180, perMonthKrw: 3500 }),
});

const KST_MS = 9 * 3600 * 1000;
const CUTOFF_MS = 4 * 3600 * 1000;

/** 새벽 04:00(KST) 경계의 YYYY-MM-DD */
export function dayKeyOf(now = Date.now()) {
  return new Date(Number(now) + KST_MS - CUTOFF_MS).toISOString().slice(0, 10);
}
/** 같은 경계의 YYYY-MM */
export function monthKeyOf(now = Date.now()) {
  return dayKeyOf(now).slice(0, 7);
}
/** 다음 dayKey 경계(다음 날 04:00 KST)의 epoch ms */
export function nextDayBoundary(now = Date.now()) {
  const shifted = Number(now) + KST_MS - CUTOFF_MS;
  const startOfShiftedDay = Math.floor(shifted / 86400000) * 86400000;
  return startOfShiftedDay + 86400000 - KST_MS + CUTOFF_MS;
}
/** dayKey 차이(일) */
export function dayDiff(a, b) {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
}

/**
 * 화면 표시용 남은 다듬기. used: 오늘 쓴 횟수, spentKrw: { day, month }
 * → { canRefine, remaining, code }
 */
export function refineAllowance({ loggedIn = false, used = 0, spentDayKrw = 0, spentMonthKrw = 0 } = {}) {
  if (!loggedIn) return { canRefine: false, remaining: 0, code: 'LOGIN_REQUIRED' };
  if (spentMonthKrw + BUDGET.refineCostKrw > BUDGET.perMonthKrw) return { canRefine: false, remaining: 0, code: 'BUDGET_MONTHLY_LIMIT' };
  if (used >= BUDGET.refinePerDay || spentDayKrw + BUDGET.refineCostKrw > BUDGET.perDayKrw) return { canRefine: false, remaining: 0, code: 'BUDGET_DAILY_LIMIT' };
  // 남은 횟수는 오늘 남은 횟수 · 오늘 남은 원가 · 이번 달 남은 원가 가운데 가장 작은 값
  const per = BUDGET.refineCostKrw;
  const byDayCount = BUDGET.refinePerDay - used;
  const byDayKrw = Math.floor(Math.max(0, BUDGET.perDayKrw - spentDayKrw) / per);
  const byMonthKrw = Math.floor(Math.max(0, BUDGET.perMonthKrw - spentMonthKrw) / per);
  return { canRefine: true, remaining: Math.max(0, Math.min(byDayCount, byDayKrw, byMonthKrw)), code: null };
}
