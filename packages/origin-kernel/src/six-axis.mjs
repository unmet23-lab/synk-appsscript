// 6대 자동화 축 조화점수와 파레토 승격 관문 — 마스터 설계 7-2절, c19 engine.synk_guard_frontier_assimilation() ·
// submit_frontier_benchmark_and_route()와 소수 4자리까지 같은 수식.
//
// 점수는 축마다 [0.0100, 1.0000]으로 자르고 소수 4자리로 반올림한 뒤(PostgreSQL numeric round — 0에서 먼 쪽 반올림),
// 조화평균 H = round4(6 / Σ 1/A_k)을 정확한 유리수(BigInt)로 계산한다. 모든 비교는 1만분의 1 정수 단위로 해 부동소수 오차가 없다.

export const AXES = Object.freeze(['comprehension', 'fitness', 'quality', 'intelligence', 'speed', 'efficiency']);
export const AXIS_MIN = 0.01;
export const AXIS_MAX = 1;
export const QUALITY_FLOOR = 0.85;
export const COMPREHENSION_FLOOR = 0.85;
export const MAX_REGRESSION = -0.005;
const U = 10000n;

function sixAxisError(code, message) {
  const e = new Error(`${code}: ${message}`);
  e.code = code;
  return e;
}

/** 점수 · 건수 · 비율 입력은 유한한 number만 받는다 — true · '0.9' · '' · 객체 · null은 Number()로 바꾸지 않고 거절한다. */
export function assertFiniteNumber(x, code = 'INVALID_SIX_AXIS_SCORE', label = '값') {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw sixAxisError(code, `${label}은 유한한 숫자여야 한다: ${typeof x === 'object' ? JSON.stringify(x) : String(x)}`);
  return x;
}

/**
 * 소수 4자리 반올림(0에서 먼 쪽) → 1만분의 1 정수(BigInt).
 * 수의 가장 짧은 왕복 십진 표기(Number#toString — PostgreSQL에 넘어가는 글과 같다)를 BigInt로 그대로 한 번만 반올림한다.
 * toFixed(12) 같은 중간 반올림이 없어 0.8499499999999 → 0.8499, 0.85005 → 0.8501이다.
 */
export function toUnits4(x) {
  const n = assertFiniteNumber(x, 'INVALID_SIX_AXIS_SCORE', '점수');
  const neg = n < 0;
  const [mant, expS] = Math.abs(n).toString().split('e');
  const exp = expS ? Number(expS) : 0;
  const [ip, fp = ''] = mant.split('.');
  const digits = BigInt(`${ip}${fp}` || '0');
  const scale = fp.length - exp - 4; // 값·10⁴ = digits / 10^scale
  let units;
  if (scale <= 0) units = digits * 10n ** BigInt(-scale);
  else {
    const d = 10n ** BigInt(scale);
    units = digits / d;
    if ((digits % d) * 2n >= d) units += 1n;
  }
  return neg ? -units : units;
}

export const unitsToNumber = (u) => Number(u) / 10000;

/** 소수 4자리 반올림한 수. */
export function round4(x) {
  return unitsToNumber(toUnits4(x));
}

/** 축 하나를 [0.0100, 1.0000]으로 자르고 4자리로 반올림한 1만분의 1 정수. */
export function clampAxisUnits(x) {
  const n = assertFiniteNumber(x, 'INVALID_SIX_AXIS_SCORE', '축 점수');
  const u = toUnits4(Math.min(AXIS_MAX, Math.max(AXIS_MIN, n)));
  return u < 100n ? 100n : u > U ? U : u;
}

/** 6축 점수 정규화 — 빠진 축이 있으면 던진다. */
export function normalizeSixAxis(scores) {
  if (!scores || typeof scores !== 'object') throw sixAxisError('INVALID_SIX_AXIS_SCORE', '점수 객체가 없다');
  const out = {};
  for (const k of AXES) {
    if (!(k in scores)) throw sixAxisError('INVALID_SIX_AXIS_SCORE', `${k} 축이 없다`);
    out[k] = unitsToNumber(clampAxisUnits(scores[k]));
  }
  return out;
}

/** 조화점수의 1만분의 1 정수 — H·10⁴ = 6·10⁴ / Σ(10⁴/k_i), 정확한 유리수로 계산해 반올림(반 올림). */
function harmonicUnits(unitScores) {
  // Σ 1/k_i = P/Q (k_i는 1만분의 1 정수 점수)
  let P = 0n;
  let Q = 1n;
  for (const k of unitScores) {
    P = P * k + Q;
    Q *= k;
  }
  // H = 6 / (10⁴ · P/Q) → H·10⁴ = 6Q/P. 반올림 = floor((12Q + P) / 2P)
  return (12n * Q + P) / (2n * P);
}

/**
 * 6축 조화점수 H_6D. 돌려줌 { scores(정규화), harmonic, harmonicUnits }.
 * c19 트리거: round(6.0 / (1/eff + 1/qual + 1/speed + 1/intel + 1/fit + 1/comp), 4)
 */
export function computeSixAxisHarmony(scores) {
  const norm = normalizeSixAxis(scores);
  const units = AXES.map((k) => clampAxisUnits(norm[k]));
  const h = harmonicUnits(units);
  return { scores: norm, harmonic: unitsToNumber(h), harmonicUnits: h };
}

/** 최소 요구 조화점수 — least(1, round(base + least(0.01, greatest(0, (1 - base) · 0.25)), 4)) */
export function minRequiredHarmonicUnits(baseUnits) {
  const base = BigInt(baseUnits);
  const gap = U - base; // (1 - base)·10⁴
  // (1 - base)·0.25·10⁴ = gap/4 → 4자리 반올림(반 올림) = floor((gap + 2) / 4), 음수면 0
  const quarter = gap <= 0n ? 0n : (gap + 2n) / 4n;
  const inc = quarter > 100n ? 100n : quarter;
  const req = base + inc;
  return req > U ? U : req;
}

const present = (v) => v !== undefined && v !== null;

/** 요약 점수(harmonic · quality · comprehension) — 유한한 숫자이고 [0.0100, 1.0000] 안이어야 한다(백분율 89 같은 값은 거절). */
function summaryUnits(v, label) {
  assertFiniteNumber(v, 'INVALID_PARETO_INPUT', label);
  if (v < AXIS_MIN || v > AXIS_MAX) throw sixAxisError('INVALID_PARETO_INPUT', `${label}는 ${AXIS_MIN}~${AXIS_MAX} 범위여야 한다: ${v}`);
  return toUnits4(v);
}

function scoreSide(side, label) {
  if (!side || typeof side !== 'object') throw sixAxisError('INVALID_PARETO_INPUT', `${label}가 없다`);
  if (side.scores) {
    // A2 — 축 점수도 요약 경로처럼 범위 밖(백분율 60 등)을 1.0으로 자르지 않고 거절한다
    if (typeof side.scores !== 'object') throw sixAxisError('INVALID_PARETO_INPUT', `${label}.scores가 객체가 아니다`);
    for (const k of AXES) if (k in side.scores) summaryUnits(side.scores[k], `${label}.scores.${k}`);
    const h = computeSixAxisHarmony(side.scores);
    return { harmonicU: h.harmonicUnits, qualityU: toUnits4(h.scores.quality), comprehensionU: toUnits4(h.scores.comprehension) };
  }
  if (!present(side.harmonic) || !present(side.quality) || !present(side.comprehension)) {
    throw sixAxisError('INVALID_PARETO_INPUT', `${label}에 scores 또는 harmonic · quality · comprehension이 있어야 한다`);
  }
  const harmonicU = summaryUnits(side.harmonic, `${label}.harmonic`);
  const qualityU = summaryUnits(side.quality, `${label}.quality`);
  const comprehensionU = summaryUnits(side.comprehension, `${label}.comprehension`);
  // GA3 — 품질 · 이해도를 고정하면 나머지 4축이 [0.01, 1]일 때 조화점수가 닿을 수 있는 구간 밖은 거절한다
  const maxU = harmonicUnits([qualityU, comprehensionU, U, U, U, U]);
  const minU = harmonicUnits([qualityU, comprehensionU, 100n, 100n, 100n, 100n]);
  if (harmonicU > maxU || harmonicU < minU) {
    throw sixAxisError('INVALID_PARETO_INPUT', `${label}.harmonic ${side.harmonic}은 quality · comprehension으로 닿을 수 없다(${unitsToNumber(minU)}~${unitsToNumber(maxU)})`);
  }
  return { harmonicU, qualityU, comprehensionU };
}

/** 고위험 미탐 원값 — 있는 칸만 타입 · 범위를 검사한다. 건수와 분모(evalHighRiskTotal · sampleCount)가 있으면 비율을 끌어내고, 명시 비율과 어긋나면 거절한다(GA5). */
function rawFn(side, label) {
  const out = { count: null, rate: null, denom: null, denomKind: null };
  if (present(side.highRiskFnCount)) {
    assertFiniteNumber(side.highRiskFnCount, 'INVALID_PARETO_INPUT', `${label}.highRiskFnCount`);
    if (!Number.isInteger(side.highRiskFnCount) || side.highRiskFnCount < 0) throw sixAxisError('INVALID_PARETO_INPUT', `${label}.highRiskFnCount는 0 이상 정수`);
    out.count = side.highRiskFnCount;
  }
  const posInt = (v, name) => {
    assertFiniteNumber(v, 'INVALID_PARETO_INPUT', `${label}.${name}`);
    if (!Number.isInteger(v) || v <= 0) throw sixAxisError('INVALID_PARETO_INPUT', `${label}.${name}는 양의 정수`);
    return v;
  };
  const hasTotal = present(side.evalHighRiskTotal);
  const hasSample = present(side.sampleCount);
  // 카본 #2 — 고위험 표본 수가 전체 표본 수보다 클 수 없다
  if (hasTotal && hasSample && posInt(side.evalHighRiskTotal, 'evalHighRiskTotal') > posInt(side.sampleCount, 'sampleCount')) {
    throw sixAxisError('INVALID_PARETO_INPUT', `${label}.evalHighRiskTotal이 sampleCount보다 크다`);
  }
  if (hasTotal || hasSample) {
    out.denomKind = hasTotal ? 'evalHighRiskTotal' : 'sampleCount';
    out.denom = posInt(side[out.denomKind], out.denomKind);
    if (out.count !== null && out.count > out.denom) throw sixAxisError('INVALID_PARETO_INPUT', `${label} 분모는 미탐 건수 이상의 양의 정수`);
  }
  if (present(side.highRiskFnRate)) {
    assertFiniteNumber(side.highRiskFnRate, 'INVALID_PARETO_INPUT', `${label}.highRiskFnRate`);
    if (side.highRiskFnRate < 0 || side.highRiskFnRate > 1) throw sixAxisError('INVALID_PARETO_INPUT', `${label}.highRiskFnRate는 0~1`);
    out.rate = side.highRiskFnRate;
  }
  if (out.count !== null && out.denom !== null) {
    const derivedRate = out.count / out.denom;
    if (out.rate !== null && Math.abs(out.rate - derivedRate) > 1e-12) throw sixAxisError('INVALID_PARETO_INPUT', `${label}.highRiskFnRate가 건수/분모와 어긋난다`);
    if (out.rate === null) out.rate = derivedRate;
  }
  // GA19 — 건수와 비율 중 한쪽만 0인 모순(3건인데 0%, 0건인데 5%)은 분모가 없어도 거절한다
  if (out.count !== null && out.rate !== null && (out.count === 0) !== (out.rate === 0)) {
    throw sixAxisError('INVALID_PARETO_INPUT', `${label}.highRiskFnCount(${out.count})와 highRiskFnRate(${out.rate})가 모순이다`);
  }
  return out;
}

/**
 * 파레토 승격 관문 — 네 조건을 모두 넘어야 pass.
 *  ① A_qual ≥ 0.8500 · ΔA_qual ≥ -0.0050  ② A_comp ≥ 0.8500 · ΔA_comp ≥ -0.0050
 *  ③ 고위험 미탐 건수 · 비율 무증가  ④ H_chall ≥ min(1, H_champ + min(0.01, 0.25(1 - H_champ))), H_champ < 1이면 엄격 순증
 */
export function evaluateParetoGate({ challenger, champion } = {}) {
  const cs = scoreSide(challenger, 'challenger');
  const bs = scoreSide(champion, 'champion');
  const cf = rawFn(challenger, 'challenger');
  const bf = rawFn(champion, 'champion');
  // GA4 · GA19 · GA29 — 양쪽 모두 고위험 미탐 건수와 비율(명시 또는 건수/분모)이 0이어도 반드시 있어야 한다 — 빠진 칸을 0으로 메우지 않는다
  for (const [lab, f] of [['challenger', cf], ['champion', bf]]) {
    if (f.count === null || f.rate === null) throw sixAxisError('INVALID_PARETO_INPUT', `${lab}.highRiskFnCount와 highRiskFnRate(또는 분모)가 빠졌다(고위험 미탐 비교에 필요)`);
  }
  // 카본 #2 · GA2 — 분모 기준(evalHighRiskTotal · sampleCount · 없음)이 양쪽에서 다르면 비교하지 않는다
  if (cf.denomKind !== bf.denomKind) {
    throw sixAxisError('INVALID_PARETO_INPUT', `고위험 미탐 분모 기준이 다르다(challenger ${cf.denomKind} · champion ${bf.denomKind})`);
  }
  // GA21 — 분모를 양쪽 다 생략하면 비율의 기준(고위험 표본 · 전체 표본)을 확인할 수 없다 — 무오류(0건 · 0%) 동률만 받는다
  if (cf.denomKind === null && [cf, bf].some((f) => f.count > 0 || f.rate > 0)) {
    throw sixAxisError('INVALID_PARETO_INPUT', '고위험 미탐이 있으면 evalHighRiskTotal 또는 sampleCount가 양쪽에 있어야 한다');
  }
  // GA6 — 반올림 동점 뒤에 숨은 증가를 놓치지 않게 정확 비교(건수 · 분모가 양쪽에 있으면 정수 교차곱, 아니면 원실수)
  const fnRateExactOk = cf.denom !== null && bf.denom !== null
    ? BigInt(cf.count) * BigInt(bf.denom) <= BigInt(bf.count) * BigInt(cf.denom)
    : cf.rate <= bf.rate;
  const c = { ...cs, fnCount: cf.count ?? 0, fnRateU: toUnits4(cf.rate ?? 0) };
  const b = { ...bs, fnCount: bf.count ?? 0, fnRateU: toUnits4(bf.rate ?? 0) };
  const dq = c.qualityU - b.qualityU;
  const dc = c.comprehensionU - b.comprehensionU;
  const minReq = minRequiredHarmonicUnits(b.harmonicU);
  const floorU = 8500n;
  const regU = -50n;
  const checks = [
    { id: 'quality', pass: c.qualityU >= floorU && dq >= regU, detail: `A_qual ${unitsToNumber(c.qualityU)} (Δ ${unitsToNumber(dq)})` },
    { id: 'comprehension', pass: c.comprehensionU >= floorU && dc >= regU, detail: `A_comp ${unitsToNumber(c.comprehensionU)} (Δ ${unitsToNumber(dc)})` },
    { id: 'high_risk_fn', pass: c.fnCount <= b.fnCount && c.fnRateU <= b.fnRateU && fnRateExactOk, detail: `FN ${c.fnCount}/${b.fnCount} · 비율 ${unitsToNumber(c.fnRateU)}/${unitsToNumber(b.fnRateU)}` },
    {
      id: 'harmonic',
      pass: c.harmonicU >= minReq && (b.harmonicU >= U || c.harmonicU > b.harmonicU),
      detail: `H ${unitsToNumber(c.harmonicU)} ≥ ${unitsToNumber(minReq)} (챔피언 ${unitsToNumber(b.harmonicU)})`,
    },
  ];
  const failed = checks.filter((x) => !x.pass).map((x) => x.id);
  return {
    pass: failed.length === 0,
    failed,
    checks,
    challengerHarmonic: unitsToNumber(c.harmonicU),
    championHarmonic: unitsToNumber(b.harmonicU),
    minRequiredHarmonic: unitsToNumber(minReq),
    qualityDelta: unitsToNumber(dq),
    comprehensionDelta: unitsToNumber(dc),
    reason: failed.length ? 'SIX_AXIS_PARETO_GATE_FAILED' : null,
  };
}
