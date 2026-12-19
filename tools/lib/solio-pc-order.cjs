'use strict';

// Only reorder the already selected files. A previous run never grants credit.
function order(plan, seconds, raw) {
  let pending;
  try {
    const names = JSON.parse(raw);
    if (!Array.isArray(names)) return plan.차례;
    pending = new Set(names);
  } catch { return plan.차례; }
  const tier = f => plan.꼭.has(f) ? (pending.has(f) ? 0 : 1) : 2;
  const cost = f => Number.isFinite(seconds?.[f]) ? seconds[f] : 0;
  return [...plan.차례].sort((a, b) => tier(a) - tier(b) || cost(b) - cost(a));
}
module.exports = { order };
