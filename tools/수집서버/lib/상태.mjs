// 수집 상태 문서(설계 6-8 「수집 상태」, 워크스페이스 collectedStatusDoc 꼴, 64KB 안). 올리기가 5분마다 보낸다.
// 오늘 · 어제의 회차를 예약표에서 펼쳐 줄 기록과 맞춘다. 결과가 없던 회차도 「돌았음, 새 항목 0건」으로 남기고,
// 아직 안 돈 회차는 마감 전이면 pending, 지났으면 late로 적는다(주 노드 감시가 이것으로 알린다).
import path from 'node:path';
import { 줄들, 칸들, 너그럽게읽기, iso, 서울날, 서울때, 서울에서, 하루, 한줄, 받은기록, 대화받기창, 대화받기일, 받은회차폴더, 받은회차이름 } from './바탕.mjs';
import { 회차들, 마감시각, 인수예약, 회차담당, 뮤즈만료 } from './목록.mjs';
import { 상태읽기 } from './줄.mjs';
import { 목록알림 } from './목록보기.mjs';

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

/**
 * PC 대화 받기가 넘겨 서버가 받은 Gemini 예약 회차 하나(lib/대화복구.mjs가 쓰는 state/recovered/<일>@<날짜>T<시>-<분>.json) → { at, status } | null.
 * 펼친 회차마다 그 이름의 파일만 읽는다. 없거나 읽지 못하거나 꼴이 틀리면 받지 않은 회차다. 소식 문서는 올리기 사용자로 돌아 읽기만 하고
 * 비키거나 지우지 않는다(깨진 파일 비키기와 7일 지우기는 받는 쪽만 한다, 12-18 수집 서버 검수 b 설계 검토).
 */
export function 받은회차읽기(뿌리, id, t) {
  return 받은기록(너그럽게읽기(path.join(받은회차폴더(뿌리), 받은회차이름(id, 서울날(t), 서울때(t))), null));
}

// 받은 회차 기록 하나 → { at, status } | null(바탕.mjs, 서버 대화 받기와 함께 쓴다).
export { 받은기록 };

export function 상태문서(뿌리, { 목록, now, 칸목록 = 칸들, 한도 = 상태한도 }) {
  const lanes = {}, 줄상태 = {};
  for (const 줄 of 줄들) {
    const s = 상태읽기(뿌리, 줄);
    줄상태[줄] = s;
    lanes[줄] = { state: s.state, job: 일이름(s.job), since: s.since || null, stopReason: 코드(s.stopReason) };
  }
  const 선별 = 선별상태읽기(뿌리);
  const 새카드 = new Map((선별.runs || []).map((r) => [`${r.job}@${r.slot}`, r.newCards]));
  // 줄 기록이 없는 Gemini 예약 회차도 PC 대화 받기로 서버가 받았으면 「돌았음」이다(늦음 · 돌지 않은 회차로 보이지 않게, 받은회차읽기).
  const 어제 = 서울에서(서울날(now - 하루));
  // PC 대화 받기 창이 어제 0시보다 긴 일(강사 모집 70시간)은 그 창 끝까지 펼친다 — 주말에 PC가 꺼졌다 켜져 받는 회차도 늦음과 받음으로 보이게(GB10).
  const 옛늦음 = new Set();
  const jobs = [];
  // 전환일에도 어제의 뮤즈 기록과 오늘의 그록 기록을 각각 해당 줄에서만 읽는다.
  const 구간 = 목록.flatMap(j => 인수예약(j) && now >= 뮤즈만료 ? [j, 회차담당(j, now)] : [j]);
  for (const job of 구간) {
    const s = 줄상태[job.lane];
    const 처음 = Date.parse(s.startedAt || '') || now;
    const 등록 = typeof job.addedAt === 'string' && Number.isFinite(Date.parse(job.addedAt)) ? Date.parse(job.addedAt) : 0;
    const 시작기준 = job.takeover || Math.max(처음, 등록);
    const run = s.runs?.[job.id];
    const 기준회차 = Date.parse(run?.baselineSlot || (run?.baseline ? run.lastSlot : '') || '') || null;
    const 기록 = new Map();
    for (const h of s.history || []) if (h.job === job.id) 기록.set(h.slot, h);
    const 창시작 = 대화받기일(job) ? Math.min(어제, now - 대화받기창[job.section][1]) : 어제;
    // PC 대화 받기 회차는 서버 줄이 처음 돌기 전 회차도 받는다(대화복구.cjs는 등록일과 받는 창만 본다). 그래서 등록일부터 펼치고,
    // 줄 시작 전 회차는 아래에서 기록이 없을 때만 거른다 — 서버가 받은 회차가 상태 문서에서 빠지지 않게(수집 서버 d 검수 GD2).
    const 펼칠처음 = 대화받기일(job) ? 등록 : 시작기준;
    for (const t of 회차들(job, Math.max(창시작, 펼칠처음 - 1), now)) {
      if ((인수예약(job) && t >= 뮤즈만료) || t < job.takeover) continue;
      const slot = iso(t);
      const 받은 = 대화받기일(job) ? 받은회차읽기(뿌리, job.id, t) : null;
      // 문서 읽기가 실패했거나 건너뛴 회차도 PC 대화 받기로 서버가 받았으면 받은 결과가 이 회차의 결과다(GB7). 줄 기록은 서버 줄 상태 파일에 그대로 남는다.
      // 줄 기록의 시작 때는 받은 때보다 앞일 때만 붙인다 — PC가 먼저 받고 문서 읽기가 뒤에 시작해 실패한 회차의 시작과 끝이 뒤집히지 않게(둘째 회차 GA5).
      const 줄기록 = 기록.get(slot);
      const 시작때 = 줄기록?.startedAt && Date.parse(줄기록.startedAt) <= Date.parse(받은?.at) ? 줄기록.startedAt : null;
      const h = 받은 && (!줄기록 || 줄기록.result === 'failed' || 줄기록.result === 'skipped')
        ? { result: 받은.status, startedAt: 시작때, finishedAt: 받은.at, code: null } : 줄기록;
      const 마감 = 마감시각(job, t);
      // 설치 · 작업 등록(addedAt · baselineSlot) 전 회차(기록 없음)는 싣지 않는다 — 다음 정규 회차부터 돈다.
      if (!h && (t < 시작기준 || (기준회차 != null && t <= 기준회차))) continue;
      const result = h && 결과들.has(h.result) ? h.result : now < 마감 ? 'pending' : 'late';
      if (t < 어제 && result === 'late') 옛늦음.add(slot + ' ' + job.id);
      jobs.push({
        id: job.id, section: job.section, who: job.who, scheduledAt: slot, deadlineAt: iso(마감),
        startedAt: h?.startedAt || null, finishedAt: h?.finishedAt || null, result,
        newCards: Number.isInteger(새카드.get(`${job.id}@${slot}`)) ? 새카드.get(`${job.id}@${slot}`) : 0, code: 코드(h?.code),
      });
    }
  }
  jobs.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt) || a.id.localeCompare(b.id));
  // 60개 한도에서도 어제 0시 앞의 늦은 회차(PC가 아직 받지 못한 강사 모집 회차)는 빠지지 않게 자리를 먼저 잡는다(GB10).
  const 꼭 = jobs.filter((j) => 옛늦음.has(j.scheduledAt + ' ' + j.id));
  const 담을 = [...jobs.filter((j) => !옛늦음.has(j.scheduledAt + ' ' + j.id)).slice(0, Math.max(0, 60 - 꼭.length)), ...꼭.slice(0, 60)]
    .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt) || a.id.localeCompare(b.id));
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
  for (const a of 목록알림(뿌리, now)) alerts.push({ ...a, code: 코드(a.code) });
  for (const a of 선별.alerts || []) alerts.push({ code: 코드(a.code), at: a.at, detail: a.detail });
  for (const 칸 of 칸목록) {
    const o = 너그럽게읽기(path.join(뿌리, 'state', `outbox-${칸}.json`), {});
    if (o.failures >= 3) alerts.push({ code: 코드(o.lastError || 'PUSH_FAILED'), at: o.lastTryAt || iso(now), detail: `${칸} 판 올리기가 ${o.failures}번 이어 실패했다` });
  }
  const 알림 = alerts.filter((a) => a.code && Date.parse(a.at) && now - Date.parse(a.at) < 2 * 하루)
    .map((a) => ({ code: a.code, at: new Date(Date.parse(a.at)).toISOString(), detail: 한줄(a.detail, 200) || '' }))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  const doc = {
    version: 1, generatedAt: iso(now), lanes, jobs: 담을, quotas,
    screen: { pendingJudge: Number.isInteger(선별.pendingJudge) ? 선별.pendingJudge : 0, lastRunAt: 선별.lastRunAt || null },
    outbox, alerts: 알림,
  };
  // 64KB를 넘으면 회차를 오래된 것부터 뺀다(jobs는 새것부터 늘어서 있다). 회차가 다 빠져도 넘으면 오래된 알림부터 뺀다.
  while (Buffer.byteLength(JSON.stringify(doc), 'utf8') > 한도 && (doc.jobs.length || doc.alerts.length)) {
    if (doc.jobs.length) doc.jobs.pop(); else doc.alerts.pop();
  }
  return doc;
}
