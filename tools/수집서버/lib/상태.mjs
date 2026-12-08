// 수집 상태 문서(설계 6-8 「수집 상태」, 워크스페이스 collectedStatusDoc 꼴, 64KB 안). 올리기가 5분마다 보낸다.
// 오늘 · 어제의 회차를 예약표에서 펼쳐 줄 기록과 맞춘다. 결과가 없던 회차도 「돌았음, 새 항목 0건」으로 남기고,
// 아직 안 돈 회차는 마감 전이면 pending, 지났으면 late로 적는다(주 노드 감시가 이것으로 알린다).
import path from 'node:path';
import { 줄들, 칸들, 너그럽게읽기, iso, 서울날, 서울에서, 하루, 한줄 } from './바탕.mjs';
import { 회차들, 마감시각 } from './목록.mjs';
import { 상태읽기 } from './줄.mjs';

export const 상태한도 = 64 * 1024;
const 결과들 = new Set(['ok', 'empty', 'failed', 'skipped']);

// 바깥 코드(12-03 워크스페이스 약속): 화면은 코드의 첫 영문 낱말로 쉬운 말을 고른다(login · quota · timeout · format · billing ·
// network · missed). 줄 · 선별 · 올리기는 안쪽 코드(LOGIN_EXPIRED 등)를 그대로 쓰고, 상태 문서로 나가는 이 경계에서만 바꾼다.
// 표에 없는 코드는 소문자 kebab으로만 바꾼다(CLI_FAILED → cli-failed). 80자까지.
const 바깥표 = Object.freeze({
  LOGIN_EXPIRED: 'login-expired', QUOTA: 'quota', QUOTA_LOW: 'quota-low', BILLING: 'billing',
  TIMEOUT: 'timeout', DOC_TIMEOUT: 'timeout-doc', PUSH_TIMEOUT: 'timeout-push', DOC_TRIM_TIMEOUT: 'timeout-doc-trim',
  BAD_OUTPUT: 'format-bad-output', DOC_TOO_LARGE: 'format-doc-too-large', DOC_UNREADABLE: 'format-doc-unreadable', DOC_TRIM_SHAPE: 'format-doc-trim-shape',
  PUSH_NETWORK: 'network-push', PUSH_SERVER: 'network-push-server', PUSH_REDIRECT: 'network-push-redirect', PUSH_FAILED: 'network-push-failed',
  PUSH_TOKEN: 'login-push', PUSH_FORBIDDEN: 'login-push',
  // 워크스페이스에 더 새 판이 있어 거절(stored:false)이 세 번 이어짐 — 올리기가 시각을 다시 찍어 덮지 않는다
  PUSH_STALE: 'push-stale',
  // 돌지 못한 회차: 12시간 넘게 늦어 건너뜀, 다음 회차가 와서 건너뜀 — 화면에 「예약이 돌지 않았어요」
  LATE_12H: 'missed-late-12h', SUPERSEDED: 'missed-superseded',
});
export function 바깥코드(v) {
  if (typeof v !== 'string' || !v.trim()) return null;
  const s = v.trim();
  const out = Object.hasOwn(바깥표, s) ? 바깥표[s] : s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return out ? out.slice(0, 80) : null;
}
const 코드 = 바깥코드;

const 일이름 = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null);

export function 선별상태읽기(뿌리) {
  return 너그럽게읽기(path.join(뿌리, 'state', 'screen.json'), { version: 1, lastRunAt: null, pendingJudge: 0, runs: [], alerts: [] });
}

export function 상태문서(뿌리, { 목록, now, 칸목록 = 칸들, 한도 = 상태한도 }) {
  const lanes = {}, 줄상태 = {};
  for (const 줄 of 줄들) {
    const s = 상태읽기(뿌리, 줄);
    줄상태[줄] = s;
    lanes[줄] = { state: s.state, job: 일이름(s.job), since: s.since || null, stopReason: 코드(s.stopReason) };
  }
  const 선별 = 선별상태읽기(뿌리);
  const 새카드 = new Map((선별.runs || []).map((r) => [`${r.job}@${r.slot}`, r.newCards]));
  const 어제 = 서울에서(서울날(now - 하루));
  const jobs = [];
  for (const job of 목록) {
    const s = 줄상태[job.lane];
    const 처음 = Date.parse(s.startedAt || '') || now;
    const 등록 = typeof job.addedAt === 'string' && Number.isFinite(Date.parse(job.addedAt)) ? Date.parse(job.addedAt) : 0;
    const 시작기준 = Math.max(처음, 등록);
    const run = s.runs?.[job.id];
    const 기준회차 = Date.parse(run?.baselineSlot || (run?.baseline ? run.lastSlot : '') || '') || null;
    const 기록 = new Map();
    for (const h of s.history || []) if (h.job === job.id) 기록.set(h.slot, h);
    for (const t of 회차들(job, Math.max(어제, 시작기준 - 1), now)) {
      const slot = iso(t);
      const h = 기록.get(slot);
      const 마감 = 마감시각(job, t);
      // 설치 · 작업 등록(addedAt · baselineSlot) 전 회차(기록 없음)는 싣지 않는다 — 다음 정규 회차부터 돈다.
      if (!h && (t < 시작기준 || (기준회차 != null && t <= 기준회차))) continue;
      const result = h && 결과들.has(h.result) ? h.result : now < 마감 ? 'pending' : 'late';
      jobs.push({
        id: job.id, section: job.section, who: job.who, scheduledAt: slot, deadlineAt: iso(마감),
        startedAt: h?.startedAt || null, finishedAt: h?.finishedAt || null, result,
        newCards: Number.isInteger(새카드.get(`${job.id}@${slot}`)) ? 새카드.get(`${job.id}@${slot}`) : 0, code: 코드(h?.code),
      });
    }
  }
  jobs.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt) || a.id.localeCompare(b.id));
  const gpt = 줄상태.gpt.quota, grok = 줄상태.grok.quota, muse = 줄상태.muse.quota;
  // muse는 짧은 창 · 주간 사용률(0~100)만 내보낸다(계정별 몫 · 풀림 · login · until은 서버 상태 파일에만 둔다, 12-04 약속).
  const 사용률 = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(100, v) : null);
  const quotas = {
    gpt: { weeklyUsedPct: Number.isFinite(gpt.weeklyUsedPct) ? gpt.weeklyUsedPct : null, at: gpt.at || null },
    grok: { billedUsd: Number.isFinite(grok.billedUsd) ? grok.billedUsd : null, at: grok.at || null },
    muse: { windowUsedPct: 사용률(muse.windowUsedPct), weeklyUsedPct: 사용률(muse.weeklyUsedPct), at: muse.at || null },
  };
  const outbox = {};
  for (const 칸 of 칸목록) {
    const o = 너그럽게읽기(path.join(뿌리, 'state', `outbox-${칸}.json`), {});
    outbox[칸] = { pendingSince: o.pendingSince || null, lastOkAt: o.lastOkAt || null, failures: Number.isInteger(o.failures) ? o.failures : 0 };
  }
  const alerts = [];
  for (const 줄 of 줄들) {
    const s = 줄상태[줄];
    if (s.state === 'stopped' && s.stopReason) alerts.push({ code: 코드(s.stopReason), at: s.since || iso(now), detail: `${줄} 줄이 멈췄다${s.resumeAt ? `(${s.resumeAt}에 다시 돈다)` : '(사람이 다시 켜야 한다)'}` });
    for (const a of s.alerts || []) alerts.push({ code: 코드(a.code), at: a.at, detail: `${줄}: ${a.detail}` });
  }
  for (const a of 선별.alerts || []) alerts.push({ code: 코드(a.code), at: a.at, detail: a.detail });
  for (const 칸 of 칸목록) {
    const o = 너그럽게읽기(path.join(뿌리, 'state', `outbox-${칸}.json`), {});
    if (o.failures >= 3) alerts.push({ code: 코드(o.lastError || 'PUSH_FAILED'), at: o.lastTryAt || iso(now), detail: `${칸} 판 올리기가 ${o.failures}번 이어 실패했다` });
  }
  const 알림 = alerts.filter((a) => a.code && Date.parse(a.at) && now - Date.parse(a.at) < 2 * 하루)
    .map((a) => ({ code: a.code, at: new Date(Date.parse(a.at)).toISOString(), detail: 한줄(a.detail, 200) || '' }))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  const doc = {
    version: 1, generatedAt: iso(now), lanes, jobs: jobs.slice(0, 60), quotas,
    screen: { pendingJudge: Number.isInteger(선별.pendingJudge) ? 선별.pendingJudge : 0, lastRunAt: 선별.lastRunAt || null },
    outbox, alerts: 알림,
  };
  // 64KB를 넘으면 회차를 오래된 것부터 뺀다(jobs는 새것부터 늘어서 있다). 회차가 다 빠져도 넘으면 오래된 알림부터 뺀다.
  while (Buffer.byteLength(JSON.stringify(doc), 'utf8') > 한도 && (doc.jobs.length || doc.alerts.length)) {
    if (doc.jobs.length) doc.jobs.pop(); else doc.alerts.pop();
  }
  return doc;
}
