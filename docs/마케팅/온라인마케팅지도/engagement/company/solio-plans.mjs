function freeze(value) {
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object' && !Object.isFrozen(child)) freeze(child);
  }
  return Object.freeze(value);
}

// now가 붙은 몫은 회차 없이 손님 문의가 온 그 자리에서 쓰는 몫이다. 회차 몫(run)과 섞지 않고 따로 센다.
const read = count => ({ per: 'day', count, now: true });
const monthly = {
  reply: { per: 'month', count: 1000 },
  draft: { per: 'month', count: 3, task: true },
  fix: { per: 'month', count: 30, task: true },
};

export const SOLIO_PLANS = freeze({
  free: { top: 1, quotas: { run: { per: 'week', count: 45, tokens: 306000 }, read: read(10) } },
  basic: { top: 2, quotas: { run: { per: 'day', count: 45, tokens: 306000 }, read: read(60), ...monthly } },
  ultra: { top: 3, quotas: { run: { per: 'day', count: 135, tokens: 918000 }, read: read(200), ...monthly, polish: { per: 'day', count: 2 } } },
});

// 손님 문의를 AI가 알아듣는 일(2026-12-25). 유호님이 켜라고 하시기 전까지 꺼 둔다. 끄고 켜는 자리는 여기 하나다.
// 꺼져 있으면 서버는 바로 부르는 요청을 받지 않고, 앱은 서버에 먼저 물어보므로 손님 글을 보내지 않는다.
// live만 켜면 SOLIO_WORK_OPEN에 해시로 적은 시험 계정에서만 열린다. everyone은 모두에게 열어도 된다고 따로 말씀하신 뒤에 켠다.
export const SOLIO_READ = Object.freeze({ live: false, everyone: false });

export const SOLIO_WORK_LIMITS = Object.freeze({
  runAsks: 45, runCalls: 180, callsPerDay: 3000, liveAsks: 2, perMinute: 60, bodyBytes: 131072, bodyChars: 100000,
  modelMs: 40000, totalMs: 100000, nowMs: 25000, nowCalls: 4, modelRestMs: 300000, modelStrikes: 3, keyRestMs: 3600000,
  orphanMs: 600000, resumeMs: 86400000, keepDays: 40, keepMonths: 14, keepRuns: 60, keepTasks: 60, runGuess: 102000,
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

// 손님이 보는 요금과 결제 규칙. 실제 돈을 받는 길은 ready의 두 칸이 모두 참일 때만 열린다.
export const SOLIO_BILLING = freeze({
  terms: 'plan-v1', won: { basic: 19900, ultra: 99000 }, ultraSeats: 10,
  selling: true, termsUrl: 'https://synk.im/shift/solio/plan/terms/',
  hour: 10, grace: { days: 3, tries: 3 }, full: 7, review: 25000,
  discount: { rate: 10, won: 30000, from: 2 },
  ticketMs: 900000, ticketsPerDay: 10, resendMs: 600000,
  pauseMs: 3600000, ready: { issues: false, closeAccount: false },
});

export const SOLIO_ORDERS = freeze({
  live: false,
  kinds: {
    s15: { n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' },
    photo: { n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' },
  },
  min: 1000, max: 30000, daysMax: 90, fixesMax: 5,
  quoteDays: 7, noQuoteDays: 14, autoDays: 7, reclaimDays: 3, staleDays: 30, soonDays: 7,
  keepDays: 90, recentDays: 90, recentMax: 20, perDay: 5, fee: 10,
  text: 300, memo: 1000, brief: 4096, acts: 10, notes: 20, batch: 50, skipMs: 600000,
  hosts: ['workspace.synk.im', 'synk.im', 'drive.google.com', 'docs.google.com'],
});
