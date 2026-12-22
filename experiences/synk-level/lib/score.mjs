// 토픽 점수 셈(순수 셈). 합격선은 국립국제교육원 공개 기준이다: https://www.topik.go.kr/HMENU0/HMENU00016.do
// 토픽 II(300점)는 급, 4급까지 남은 점수, 가장 모자란 영역을 낸다. 토픽 I(200점)은 배점이 달라 급과 시작할 자리만 낸다.
export const PARTS = Object.freeze({ 1: Object.freeze(['listening', 'reading']), 2: Object.freeze(['listening', 'writing', 'reading']) });
export const PASS = Object.freeze({ 1: Object.freeze([[2, 140], [1, 80]]), 2: Object.freeze([[6, 230], [5, 190], [4, 150], [3, 120]]) });
export const GOAL = 150; // 4급 합격선
export const EACH = 50;  // 4급 합격선을 세 영역으로 나눈 평균
const TIE = ['writing', 'reading', 'listening']; // 똑같이 모자랄 때의 차례

/** 입력 칸의 글 → 0~100 정수, 빈 칸은 null, 그 밖은 NaN */
export function readPoint(text) {
  const s = String(text ?? '').trim();
  if (s === '') return null;
  return /^\d{1,3}$/.test(s) && Number(s) <= 100 ? Number(s) : NaN;
}

const point = (v) => (Number.isInteger(v) && v >= 0 && v <= 100 ? v : null);
const levelOf = (exam, total) => PASS[exam].find(([, cut]) => total >= cut)?.[0] ?? 0;

/**
 * 토픽 종류(1, 2)와 영역 점수 → 결과.
 * 다 채우기 전에는 지금까지의 합과 남은 점수만 있고 급, 모자란 영역, 갈 곳은 null이다.
 * goto: plan 시험 고르기(3급), expiry 만료일 확인(4급 이상), check 10분 확인(급이 없는 점수), seat 시작할 자리(토픽 I)
 */
export function scoreOf(exam, points = {}) {
  const parts = PARTS[exam];
  if (!parts) throw new RangeError(`토픽 종류는 1이나 2다: ${exam}`);
  const values = parts.map((p) => point(points[p]));
  const complete = values.every((v) => v !== null);
  const total = values.reduce((a, v) => a + (v ?? 0), 0);
  const level = complete ? levelOf(exam, total) : null;
  if (exam === 1) {
    // 2급이면 3급 과정, 1급이면 2급 과정에서 시작한다
    const seat = level === 2 ? 3 : level === 1 ? 2 : null;
    return { exam, complete, total, level, left: null, weakest: null, gap: 0, goto: !complete ? null : seat ? 'seat' : 'check', seat };
  }
  let weakest = null, gap = 0;
  if (complete) for (const p of TIE) { const g = EACH - points[p]; if (g > gap) { gap = g; weakest = p; } }
  const goto = !complete ? null : level === 0 ? 'check' : level === 3 ? 'plan' : 'expiry';
  return { exam, complete, total, level, left: Math.max(0, GOAL - total), weakest, gap, goto, seat: level === 3 ? 4 : null };
}
