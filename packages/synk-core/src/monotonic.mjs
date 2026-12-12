export function nowMonotonicMs() {
  return globalThis.performance.now();
}

export function createDeadline(timeoutMs, clock = nowMonotonicMs) {
  const budget = Math.max(0, Number(timeoutMs) || 0);
  const start = clock();
  let elapsed = 0;
  function remainingMs() {
    // 주입된 시계가 뒤로 가도 이미 쓴 시간은 돌려주지 않는다.
    elapsed = Math.max(elapsed, clock() - start);
    return Math.max(0, budget - elapsed);
  }
  return { timeoutMs: budget, remainingMs, expired: () => remainingMs() <= 0 };
}
