'use strict';

const MINUTE = 60_000;
const RETRY = 30 * MINUTE;
const LOGIN_DELAY = 6 * 60 * MINUTE;
const active = row => ['queued', 'running', 'terminal'].includes(row.status);
const liveRead = (row, dept) => row.departmentId === dept && row.feature === 'competitors' && active(row);

/* "weekly" reads on a weekday, "interval" counts N days from the day it was set. Seven days without a mode was saved
   before the two were told apart and stays weekly. */
const modeOf = schedule => {
  const n = schedule.intervalDays;
  if (!Number.isInteger(n) || n < 1 || n > 30) return 'weekly';
  if (schedule.mode === 'interval' || n !== 7) return 'interval';
  return schedule.mode === 'weekly' || schedule.day != null ? 'weekly' : 'interval';
};
/* The schedule in force. Lists saved before "schedule" existed only have "weekly"; the weekday always lives there.
   Clearing a weekly schedule moves weekly.since past the slot already read. An interval keeps its first day, so
   clearing only sets clearedThrough: slots up to that time are skipped. */
function scheduleOf(list) {
  const s = list.schedule;
  if (!s) return list.weekly;
  if (modeOf({...s, day: list.weekly.day}) === 'weekly') return {...s, mode: 'weekly', day: list.weekly.day, since: Math.max(s.since, list.weekly.since)};
  // An earlier build moved weekly.since for interval schedules as well.
  const moved = list.weekly.since > s.since ? list.weekly.since - 1 : 0;
  return {...s, mode: 'interval', day: null, clearedThrough: Math.max(list.clearedThrough || 0, moved)};
}
/* Whether a slot was dropped by a later setting or by clearing the records. */
const slotDropped = (schedule, slot) => schedule.since > slot || (schedule.clearedThrough || 0) >= slot;

/* Every N days, counted in calendar days from the day the schedule was set, at the chosen local hour. */
function intervalSlot(schedule, now) {
  const start = new Date(schedule.since), today = new Date(now), n = schedule.intervalDays;
  const dayNumber = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  const turns = Math.floor((dayNumber(today) - dayNumber(start)) / n);
  const candidate = k => new Date(start.getFullYear(), start.getMonth(), start.getDate() + k * n, schedule.hour).getTime();
  let slot = candidate(turns);
  if (slot > now) slot = candidate(turns - 1);
  return slotDropped(schedule, slot) ? null : slot;
}

function lastSlot(schedule, now) {
  if (!schedule?.on) return null;
  if (modeOf(schedule) === 'interval') return intervalSlot(schedule, now);
  const today = new Date(now);
  const daysBack = (today.getDay() - schedule.day + 7) % 7;
  // Construct each candidate at the requested local hour on its own date. A DST gap on
  // the day of the tick must not shift a valid slot on a different day or week.
  const candidate = back => new Date(today.getFullYear(), today.getMonth(), today.getDate() - back, schedule.hour).getTime();
  let slot = candidate(daysBack);
  if (slot > now) slot = candidate(daysBack + 7);
  return slot >= schedule.since ? slot : null;
}

function defaultQuota(snapshot, provider, now) {
  const service = provider === 'codex' ? 'gpt' : provider;
  const row = snapshot?.rows?.find(r => r.service === service && r.source === 'auto' && !r.folder);
  const info = { weekly: null, session: null };
  if (snapshot?.tools?.[service]?.installed === false) return {...info, reason:'NO_CLI'};
  if (row?.state === 'needs-login') return {...info, reason:'LOGIN'};
  if (row?.state !== 'ok' || !Number.isFinite(row.stateAt) || now < row.stateAt || now-row.stateAt > LOGIN_DELAY) return info;
  for (const kind of ['weekly', 'session']) {
    const w = row.live?.[kind];
    if (Number.isFinite(w?.usedPercent) && w.usedPercent >= 0 && w.usedPercent <= 100 &&
        !(w.resetsAt > 0 && w.resetsAt <= now)) {
      info[kind] = {left:100-w.usedPercent, reset:w.resetsAt || null};
    }
  }
  return info;
}

// Quota only advises scheduling. If it cannot be read now (BOARD_BUSY while another program holds the
// subscription board, or no board yet), the answer is "unknown" ({}) rather than a failed request.
async function readQuota(quota, provider, at) {
  try {
    const q = await quota?.(provider, at);
    return q && typeof q === 'object' ? q : {};
  } catch { return {}; }
}

// Return an operation to perform while holding the account's feature-store queue.
function decideWeekly({list, state, dept, tasks, quota, now, proxy}) {
  const slot = lastSlot(scheduleOf(list), now);
  if (slot === null || slot <= (state.lastSlotDone || 0) || !list.rivals.some(r => r.pages.length)) return null;
  const previous = state.weekly?.slot === slot ? state.weekly : null;
  const tries = previous?.tries || 0;
  const defer = (reason, until, extra={}) => ({weekly:{slot, tries, state:'deferred', reason, until, ...extra}});
  const failed = reason => ({weekly:{slot, tries, state:'failed', reason}});
  const retry = reason => tries >= 3 ? failed(reason) : defer(reason, now+RETRY);
  if (previous?.state === 'failed') return null;
  if (previous?.taskId) {
    const job = tasks.find(t => t.id === previous.taskId);
    if (job && active(job)) return null;
    const reason = job?.reason || 'RESTART';
    if (job?.status === 'completed' && job.featureCounted === true) return {done:slot};
    if (['WRITE','STORAGE','STORAGE_FULL','CANCELLED','BROKEN'].includes(reason)) return failed(reason);
    if (['LOGIN','NO_CLI'].includes(reason)) return defer(reason, now+LOGIN_DELAY);
    if (reason === 'FEATURE_EXTRA_USAGE') return defer(reason, null);
    if (reason === 'LIMIT') return defer(reason, [quota.weekly,quota.session].filter(w=>w?.left<20 && w?.reset>now).map(w=>w.reset).sort((a,b)=>a-b)[0] || now+RETRY);
    if (reason !== 'AUTH_CHANGED') return retry(job?.status === 'completed' ? 'UNREAD' : reason);
  }
  if (previous?.state === 'deferred' && (['PROXY','FEATURE_EXTRA_USAGE'].includes(previous.reason) || previous.until > now)) return null;
  if (tasks.some(t => liveRead(t,dept) || t.status === 'queued' && t.trigger !== 'weekly')) return null;
  if (quota.reason) return defer(quota.reason, now+LOGIN_DELAY);
  for (const kind of ['weekly','session']) {
    const window = quota[kind];
    if (window && window.left < 20) return defer(kind === 'weekly' ? 'LOW_WEEKLY':'LOW_SESSION',window.reset,{percent:window.left});
  }
  if (!quota.weekly || !quota.session) return defer('UNKNOWN', null);
  if (proxy) return defer('PROXY', null);
  return {enqueue:true, slot, tries:tries+1};
}

// Authorization becomes available independently of opening the office or subscription rooms.
function createFeatureClock({account, available, tick, now=Date.now, schedule=setTimeout, clear=clearTimeout}) {
  let since=null, held=null, busy=false, closed=false, timer=null;
  function arm(delay){
    if(closed)return;
    timer=schedule(()=>{timer=null;void poll().catch(()=>{});},delay);
    timer?.unref?.();
  }
  async function poll() {
    if (closed || busy) return;
    if(timer!==null){clear(timer);timer=null;}
    let delay=2*MINUTE;
    busy=true;
    try {
      const a=account();
      if (!a || !await available(a)) { since=null; held=null; return; }
      const key=JSON.stringify([a.synk_user_id,a.sessionGeneration]);
      if (key!==held) { held=key; since=now(); }
      if (!closed && now()-since>=5*MINUTE) await tick(a);
      else delay=Math.min(delay,Math.max(1,5*MINUTE-(now()-since)));
    } finally { busy=false; arm(delay); }
  }
  void poll().catch(()=>{});
  return {poll, close(){closed=true; clear(timer);}};
}
module.exports={lastSlot,scheduleOf,slotDropped,defaultQuota,readQuota,decideWeekly,createFeatureClock,liveRead};
