function freeze(value) {
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object' && !Object.isFrozen(child)) freeze(child);
  }
  return Object.freeze(value);
}

const monthly = {
  reply: { per: 'month', count: 1000 },
  draft: { per: 'month', count: 3, task: true },
  fix: { per: 'month', count: 30, task: true },
};

export const SOLIO_PLANS = freeze({
  free: { top: 1, quotas: { run: { per: 'week', count: 45, tokens: 306000 } } },
  basic: { top: 2, quotas: { run: { per: 'day', count: 45, tokens: 306000 }, ...monthly } },
  ultra: { top: 3, quotas: { run: { per: 'day', count: 135, tokens: 918000 }, ...monthly, polish: { per: 'day', count: 2 } } },
});

export const SOLIO_WORK_LIMITS = Object.freeze({
  runAsks: 45, runCalls: 180, callsPerDay: 3000, liveAsks: 2, perMinute: 60, bodyBytes: 131072, bodyChars: 100000,
  modelMs: 40000, totalMs: 100000, modelRestMs: 300000, modelStrikes: 3, keyRestMs: 3600000,
  orphanMs: 600000, resumeMs: 86400000, keepDays: 40, keepMonths: 14, keepRuns: 60, keepTasks: 60,
});

export const SOLIO_CREDITS = freeze({
  won: 100, name: '크레딧',
  plan: { free: 0, basic: 100, ultra: 600 },
  gift: { n: 30, days: 365, perDay: 300 },
  packs: [100, 300, 1000, 3000],
  boughtDays: 365,
  returnedDays: { plan: 7, gift: 7, bought: 30 },
  prices: { scene: 30, review: 50 },
});
