const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function requireFinite(...values) {
  if (values.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    throw Object.assign(new TypeError('INVALID_REWARD_NUMERIC'), { code: 'INVALID_REWARD_NUMERIC' });
  }
}

// Scale the decimal spelling before rounding, as PostgreSQL does for numeric inputs.
function decimalUnits(value, places) {
  const [mantissa, exponent] = value.toExponential().split('e');
  return Math.round(Number(`${mantissa}e${Number(exponent) + places}`));
}

export function recomputeCleanRewardFromParts({ baseUnhintedScore, penaltyScore, hintWeight } = {}) {
  requireFinite(baseUnhintedScore, penaltyScore, hintWeight);
  const base = decimalUnits(clamp(baseUnhintedScore, 0, 10), 5);
  const penalty = decimalUnits(clamp(penaltyScore, 0, 10), 5);
  const hint = decimalUnits(clamp(hintWeight, 0, 1), 4);
  // c19 uses five decimal places for the scores and four for the hint weight.
  const score = base * (10_000 - hint) - penalty * 10_000;
  return Math.sign(score) * Math.round(Math.abs(score) / 10_000) / 100_000 || 0;
}

export function computeCleanReward({
  rawReward,
  onsetLatencyMs = 0,
  tau0Ms = 1200,
  lambda = 0.00025,
  hintWeight = 0,
  retryCount = 0,
  beta = 0.35,
} = {}) {
  requireFinite(rawReward, onsetLatencyMs, tau0Ms, lambda, hintWeight, retryCount, beta);
  const wHint = clamp(hintWeight, 0, 1);
  const delay = Math.max(0, onsetLatencyMs - Math.max(0, tau0Ms));
  const base = clamp(Math.max(0, rawReward) * Math.exp(-Math.max(0, lambda) * delay), 0, 10);
  const parts = {
    baseUnhintedScore: decimalUnits(base, 6) / 1_000_000,
    penaltyScore: clamp(Math.max(0, -rawReward) + Math.max(0, beta) * Math.max(0, Math.trunc(retryCount)), 0, 10),
    hintWeight: wHint,
  };
  return { ...parts, cleanRewardScore: recomputeCleanRewardFromParts(parts) };
}
