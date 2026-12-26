import { createHash, randomUUID } from 'node:crypto';
import { createAttemptLimiter, createClientAddress } from './request-security.mjs';
import { isEntryFault } from './entry-destinations.mjs';
import { SOLIO_PLANS, SOLIO_READ, SOLIO_WORK_LIMITS } from './solio-plans.mjs';
import { spreadMs, slotAt, nextAt, periodKey, resumeAt, slotsLeft, monthUnits } from './solio-work-time.mjs';
import { MODELS, modelKeys, modelRequest, requestBytes, readAnswer, usedTokens, holdTokens, connectionFailure, httpFailure } from './solio-work-models.mjs';
import { openPack, renderJob } from './solio-work-pack.mjs';
import { checkAnswer } from './solio-work-check.mjs';

export const SOLIO_WORK_PATH = '/api/native/solio/work';
const KIND = 'solioWork', DAILY = 'solioWorkDay';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TASK = /^[A-Za-z0-9_-]{8,40}$/;
const RESULTS = ['ok', 'none', 'later', 'failed'];
const QUOTAS = SOLIO_PLANS.ultra.quotas;
const iso = at => new Date(at).toISOString();
const count = v => Number.isSafeInteger(v) && v > 0 ? v : 0;
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
const entries = v => object(v) ? Object.entries(v) : [];
const validLevel = v => [1, 2, 3].includes(v);
const validTask = v => typeof v === 'string' && TASK.test(v);
const validMonth = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[012])$/.test(v);
const validDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && iso(Date.parse(v)).startsWith(v);
const validSlot = v => typeof v === 'string' && validDay(v.slice(0, 10)) && /^T(07|13|23)$/.test(v.slice(10));
const knownQuota = k => typeof k === 'string' && Object.hasOwn(QUOTAS, k);
// 회차에 묶인 일은 회차 이름이, 그 자리에서 부르는 일은 빈 회차가 있어야 한다.
const validPlace = (slot, quota) => knownQuota(quota) && (QUOTAS[quota].now ? slot === null : validSlot(slot));

class WorkFault extends Error {
  constructor(status, code, retryable = false) { super(code); this.status = status; this.code = code; this.retryable = retryable; }
}
const fault = (status, code, retryable) => new WorkFault(status, code, retryable);
const invalid = () => fault(400, 'INVALID_INPUT');
const temporary = () => fault(503, 'TEMPORARY_UNAVAILABLE', true);

export function openHash(user) {
  return createHash('sha256').update('solio-work/' + user.toLowerCase()).digest('hex').slice(0, 32);
}

function amounts(v) {
  return { n: count(v?.n), in: count(v?.in), cw: count(v?.cw), cr: count(v?.cr), out: count(v?.out), lost: count(v?.lost) };
}

function cellOf(v) {
  const by = {};
  for (const [key, item] of entries(v?.by)) {
    if (/^[123]:/.test(key) && MODELS.includes(key.slice(2))) by[key] = amounts(item);
  }
  return { n: count(v?.n), t: count(v?.t), by };
}

function periods(raw, valid) {
  const result = {};
  for (const [key, cells] of entries(raw)) {
    if (!valid(key)) continue;
    const clean = {};
    for (const [quota, v] of entries(cells)) if (knownQuota(quota)) clean[quota] = cellOf(v);
    result[key] = clean;
  }
  return result;
}

function ledger(raw) {
  const days = periods(raw?.days, validDay), months = periods(raw?.months, validMonth);
  const runs = [], tasks = Object.create(null), open = Object.create(null);
  for (const r of Array.isArray(raw?.runs) ? raw.runs : []) {
    if (!validSlot(r?.slot) || !validLevel(r.level)) continue;
    runs.push({ slot: r.slot, level: r.level, at: count(r.at), asks: count(r.asks), calls: count(r.calls), t: count(r.t), end: count(r.end),
      result: RESULTS.includes(r.result) ? r.result : null, rows: count(r.rows) <= 30 ? count(r.rows) : 0 });
  }
  for (const [id, task] of entries(raw?.tasks)) {
    if (validTask(id) && knownQuota(task?.quota) && QUOTAS[task.quota].task && validMonth(task.month)) {
      tasks[id] = { quota: task.quota, month: task.month };
    }
  }
  for (const [id, o] of entries(raw?.open)) {
    if (!/^[a-z0-9_-]{1,64}$/i.test(id) || !validDay(o?.day) || o.month !== o.day.slice(0, 7)
      || !validPlace(o.slot, o.quota) || !validLevel(o.level)) continue;
    open[id] = { day: o.day, month: o.month, slot: o.slot, quota: o.quota, level: o.level, n: o.n === 1 ? 1 : 0,
      hold: count(o.hold), spent: count(o.spent), at: count(o.at), boot: typeof o.boot === 'string' && UUID.test(o.boot) ? o.boot : '',
      task: validTask(o.task) && QUOTAS[o.quota].task ? o.task : null };
  }
  return { v: 1, at: count(raw?.at), days, months, runs, tasks, open };
}

function trim(row, at, limits) {
  row.at = Math.max(row.at, at);
  // 시계가 뒤로 가도 그사이 적은 기록을 미래 것으로 보고 지우지 않도록, 이 장부가 본 가장 늦은 때의 하루 앞까지 남긴다.
  const month = periodKey('day', at).slice(0, 7), lastDay = periodKey('day', row.at + 86400000), lastMonth = lastDay.slice(0, 7);
  const firstDay = periodKey('day', at - (limits.keepDays - 1) * 86400000);
  const firstMonth = iso(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - limits.keepMonths, 1)).slice(0, 7);
  for (const d of Object.keys(row.days)) if (d < firstDay || d > lastDay) delete row.days[d];
  for (const m of Object.keys(row.months)) if (m < firstMonth || m > lastMonth) delete row.months[m];
  row.runs = row.runs.slice(-limits.keepRuns);
  const tasks = entries(row.tasks).filter(([, t]) => t.month >= firstMonth && t.month <= lastMonth);
  tasks.sort((a, b) => a[1].month.localeCompare(b[1].month));
  row.tasks = Object.fromEntries(tasks.slice(-limits.keepTasks));
}

function cells(row, o) {
  const day = row.days[o.day] ??= {}, month = row.months[o.month] ??= {};
  return [day[o.quota] ??= cellOf(), month[o.quota] ??= cellOf()];
}

function totals(row, quota, per, at) {
  const key = periodKey(per, at);
  if (per !== 'week') return (per === 'month' ? row.months : row.days)[key]?.[quota] ?? { n: 0, t: 0 };
  // 자정을 넘겨 다음 모델을 부를 때 새 날짜에 먼저 끝난 요청도 같은 주라면 함께 센다.
  const nextMonday = periodKey('week', at + 7 * 86400000);
  let n = 0, t = 0;
  for (const [date, day] of entries(row.days)) {
    if (date >= key && date < nextMonday && day[quota]) { n += day[quota].n; t += day[quota].t; }
  }
  return { n, t };
}

function shareOf(row, plan, quota, at) {
  const { per, count: limit } = plan.quotas[quota];
  return { per, limit, used: totals(row, quota, per, at).n };
}

const runOf = (row, plan, at) => shareOf(row, plan, 'run', at);
// 회차 일은 회차 몫을, 그 자리에서 부르는 일은 그 몫을 답에 함께 싣는다.
const shown = (row, { plan, quota, rule }, at) => rule.now ? { [quota]: shareOf(row, plan, quota, at) } : { run: runOf(row, plan, at) };
// 그날 그 몫으로 모델을 부른 횟수. 실패해 횟수를 돌려준 요청도 센다.
const callsOf = (row, day, quota) => Object.values(row.days[day]?.[quota]?.by ?? {}).reduce((sum, by) => sum + by.n, 0);

// 이대로면 이번 달 포함된 양의 몇 %인가(2단계 설계 10장). 이번 달 회차 토큰에, 말일까지 남은 회차 수 × 이 세기로 끝낸
// 최근 열 번의 평균을 더해 한 달 몫으로 나눈다. 끝낸 회차가 셋이 안 되면 기준값을 쓴다. 세기를 바꿔 물으면 그 세기로 다시 센다.
function useOf(row, plan, level, at, spread, guess) {
  const { per, tokens } = plan.quotas.run;
  const done = row.runs.filter(r => r.level === level && r.end).slice(-10);
  const each = done.length >= 3 ? done.reduce((n, r) => n + r.t, 0) / done.length : guess;
  const used = row.months[periodKey('month', at)]?.run?.t ?? 0;
  return { pct: Math.round(100 * (used + slotsLeft(level, at, spread) * each) / (tokens * monthUnits(per, at))) };
}

function fitsBudget(row, o, rule, spent, hold) {
  if (!rule.tokens) return true;
  const { per, tokens } = rule, from = periodKey(per, o.at);
  let sum = totals(row, o.quota, per, o.at).t + spent + hold;
  for (const other of Object.values(row.open)) {
    if (other !== o && other.quota === o.quota && periodKey(per, other.at) === from) sum += other.spent + other.hold;
  }
  return sum <= tokens;
}

// 같은 번호가 함께 도는 중에는 한 예약만 횟수를 맡는다. 먼저 성공한 쪽이 그 횟수를 확정한다.
function finishCount(row, o, success) {
  const peers = o.task ? Object.values(row.open).filter(x => x.month === o.month && x.quota === o.quota && x.task === o.task) : [];
  if (success) {
    for (const peer of peers) peer.n = 0;
    return;
  }
  if (!o.n) return;
  for (const cell of cells(row, o)) cell.n = Math.max(0, cell.n - 1);
  if (peers.length) {
    peers[0].n = 1;
    for (const cell of cells(row, peers[0])) cell.n++;
  } else if (o.task && row.tasks[o.task]?.month === o.month) delete row.tasks[o.task];
}

function settle(row, id, success, attempts) {
  const o = row.open[id];
  if (!o) return;
  delete row.open[id];
  finishCount(row, o, success);
  const t = attempts ? attempts.reduce((sum, a) => sum + a.t, 0) : o.spent + o.hold;
  for (const cell of cells(row, o)) {
    cell.t += t;
    for (const { model, usage, t } of attempts ?? []) {
      const by = cell.by[o.level + ':' + model] ??= amounts();
      by.n++;
      if (usage) {
        for (const k of ['in', 'cw', 'cr', 'out']) by[k] += usage[k];
      } else by.lost += t;
    }
  }
  const run = row.runs.find(r => r.slot === o.slot);
  if (run && o.quota === 'run') run.t += t;
  // 실패한 요청은 회차에서 센 횟수도 돌려준다. 실제로 부른 횟수(calls)는 그대로 두어 따로 막는다.
  if (run && !success) run.asks = Math.max(0, run.asks - 1);
}

function runFor(row, { slot, level, spread }, at, limits) {
  const run = row.runs.find(r => r.slot === slot);
  if (slot !== slotAt(level, at, spread) && !(run && run.at <= at && at - run.at < limits.resumeMs)) throw fault(409, 'STALE', true);
  if (run) return run;
  const fresh = { slot, level, at, asks: 0, calls: 0, t: 0, end: 0, result: null, rows: 0 };
  row.runs.push(fresh);
  return fresh;
}

function reserve(row, context, at, hold, limits) {
  const { slot, level, quota, rule, task, run } = context;
  // 회차가 도는 동안에도 문의를 읽을 수 있게 두 갈래의 함께 도는 수를 따로 센다.
  if (Object.values(row.open).filter(o => !o.slot === !slot).length >= limits.liveAsks) throw fault(409, 'BUSY', true);
  if (run && run.asks >= limits.runAsks) return { later: 'run' };
  const day = periodKey('day', at), month = day.slice(0, 7);
  const previous = task && Object.hasOwn(row.tasks, task) ? row.tasks[task] : null;
  if (previous?.month === month && previous.quota !== quota) throw invalid();
  const n = previous?.month === month ? 0 : 1;
  if (n && totals(row, quota, rule.per, at).n >= rule.count) return { later: rule.per };
  const o = { day, month, slot, quota, level, n, hold, spent: 0, at, boot: context.boot, task };
  if (!fitsBudget(row, o, rule, 0, hold)) return { later: rule.per };
  return { o };
}

async function request(fetchImpl, model, key, job, ms) {
  const { url, headers, body } = modelRequest(model, key, job);
  const controller = new AbortController();
  let timer;
  async function read() {
    try {
      const res = await fetchImpl(url, { method: 'POST', redirect: 'error', headers, body: JSON.stringify(body), signal: controller.signal });
      let data;
      try {
        data = typeof res.json === 'function' ? await res.json() : JSON.parse(await res.text());
      } catch {}
      if (!res.ok) return httpFailure(model, res.status, data);
      return readAnswer(model, data);
    } catch (error) { return connectionFailure(error); }
  }
  const expired = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve(connectionFailure()); }, ms);
  });
  try { return await Promise.race([read(), expired]); }
  finally { clearTimeout(timer); }
}

function validateInput(input, live) {
  if (!object(input) || input.version !== 1) throw invalid();
  const now = live && input.op === 'now', keys = ['version', 'op', ...(now ? ['job', 'store', 'rows', 'doc'] : ['level'])];
  if (now) {
    if (typeof input.job !== 'string' || !keys.every(k => Object.hasOwn(input, k))) throw invalid();
  } else if (!validLevel(input.level)) throw invalid();
  else if (input.op === 'ask' || input.op === 'done') {
    if (typeof input.slot !== 'string' || !input.slot) throw invalid();
    keys.push('slot', 'rows');
    if (input.op === 'done') {
      keys.push('result');
      if (!RESULTS.includes(input.result) || !Number.isInteger(input.rows) || input.rows < 0 || input.rows > 30) throw invalid();
    } else {
      keys.push('job', 'store', 'doc', 'task');
      if (typeof input.job !== 'string' || Object.hasOwn(input, 'rows') === Object.hasOwn(input, 'doc') || !Object.hasOwn(input, 'store')) throw invalid();
    }
  } else if (input.op !== 'status') throw invalid();
  if (!Object.keys(input).every(k => keys.includes(k))) throw invalid();
}

export function createSolioWork({ store, identity, env = process.env, fetchImpl = globalThis.fetch, now = () => Date.now(), body, send,
  stopping = () => false, clientAddress = createClientAddress(), pack, planOf = () => 'free', log = () => {}, limits, read: reading = SOLIO_READ } = {}) {
  const L = { ...SOLIO_WORK_LIMITS, ...limits };
  const addresses = createAttemptLimiter({ limit: 120, windowMs: 60000, maxEntries: 2000, now });
  const accounts = createAttemptLimiter({ limit: L.perMinute, windowMs: 60000, maxEntries: 2000, now });
  const boot = randomUUID(), running = new Set(), resting = new Map(), strikes = new Map();
  // 서버는 잠근 꾸러미만 받는다. 열쇠가 없거나 맞지 않으면 이 길을 닫는다.
  const jobs = openPack(pack, env.SOLIO_WORK_PACK_KEY)?.jobs ?? null;
  // 문의 읽기가 꺼져 있으면 그 일의 모델은 이 길이 열렸는지를 바꾸지 않는다. 모델의 실패는 회차 일과 따로 세어 회차 일의 모델 차례가 그대로다.
  const instant = job => SOLIO_PLANS.free.quotas[job.quota]?.now === true, strikeKey = (job, model) => (instant(job) ? 'now:' : '') + model;
  const enabled = MODELS.filter(m => jobs && Object.values(jobs).some(job => (reading.live || !instant(job)) && job.models.includes(m)));
  const keys = (model, at) => modelKeys(model, env).filter(key => !(resting.get(key.name) > at));
  // 서버 환경에는 새 이름을 더할 수만 있다. 시험 계정에서 모두에게 넓힐 때 다음 이름에 적는다.
  const opened = () => ['', '_2', '_3', '_4'].flatMap(n => String(env['SOLIO_WORK_OPEN' + n] ?? '').split('.'));
  const allowed = user => opened().some(value => value === 'open-to-every-synk-member' || value === openHash(user));
  // 문의 읽기는 이 길을 모두에게 열었어도 해시로 적은 시험 계정에만 먼저 연다.
  const readable = user => reading.live && (reading.everyone === true || opened().includes(openHash(user)));
  const available = () => { if (stopping()) throw temporary(); };
  const record = event => { try { log(event); } catch {} };

  function read(user) {
    return ledger(store.get(KIND, user));
  }

  function clean(row, at) {
    for (const [id, o] of entries(row.open)) {
      if (o.boot !== boot || !running.has(id) || at - o.at >= L.orphanMs) settle(row, id, false, null);
    }
  }

  function change(user, fn) {
    const result = store.transaction(() => {
      const at = now(), row = read(user);
      const out = fn(row, at);
      if (!out.skip) {
        trim(row, at, L);
        store.put(KIND, user, row);
      }
      return out;
    });
    if (result.warn) record({ event: 'solio-work-half', day: result.warn });
    return result;
  }

  function takeCall(day) {
    const previous = store.get(DAILY, day);
    const calls = count(previous?.calls) + 1;
    if (calls > L.callsPerDay) return { later: 'day' };
    const warn = previous?.warned !== true && calls >= L.callsPerDay / 2;
    store.put(DAILY, day, { v: 1, calls, warned: warn || previous?.warned === true });
    return { warn: warn ? day : null };
  }

  // 첫 요청과 다시 보내는 요청 모두 보내기 직전에 회차와 하루 횟수까지 한 거래에서 잡는다.
  function begin(ctx, model, attempts) {
    const { user, id, rule, task, quota, job } = ctx;
    return change(user, (row, at) => {
      available();
      if (!allowed(user)) throw fault(403, 'CLOSED');
      const day = periodKey('day', at);
      const hold = holdTokens(model, at, ctx.bytes[model], job.out);
      const capped = per => ({ later: iso(per === 'run' ? nextAt(ctx.level, at, ctx.spread) : resumeAt(per, at, ctx.spread)),
        shown: shown(row, ctx, at) });
      // 다음 모델을 부를 때도 회차가 아직 유효한지 다시 본다. 지났으면 앞 시도만 정산하고 STALE로 끝난다.
      const run = rule.now ? null : runFor(row, ctx, at, L);
      let o;
      if (!attempts.length) {
        clean(row, at);
        const first = reserve(row, { ...ctx, run }, at, hold, L);
        if (first.later) return capped(first.later);
        o = first.o;
      } else {
        o = row.open[id];
        if (!o || o.boot !== boot) throw temporary();
        const spent = o.spent + attempts.at(-1).t;
        if (!fitsBudget(row, o, rule, spent, hold)) return capped(rule.per);
        o.spent = spent;
        o.hold = hold;
      }
      // 실패해 돌려준 횟수와 따로, 한 회차에서 모델을 실제로 부르는 횟수에 선을 둔다. 회차가 없는 일은 하루로 센다.
      const full = run ? run.calls >= L.runCalls : callsOf(row, day, quota) + attempts.length >= rule.count * L.nowCalls;
      if (full) return { ...capped(run ? 'run' : rule.per), skip: !!attempts.length };
      const call = takeCall(day);
      if (call.later) return { ...capped(call.later), skip: !!attempts.length };
      if (run) run.calls++;
      if (!attempts.length) {
        row.open[id] = o;
        if (run) run.asks++;
        for (const cell of cells(row, o)) cell.n += o.n;
        if (task) row.tasks[task] = { quota, month: o.month };
      }
      return { ...call, hold, at };
    });
  }

  function finish(ctx, success, attempts) {
    const { user, id } = ctx;
    const commit = () => change(user, (row, at) => {
      const skip = !row.open[id];
      if (!skip) settle(row, id, success, attempts);
      return { skip, shown: shown(row, ctx, at) };
    }).shown;
    // 첫 쓰기가 되돌아갔으면 같은 번호로 다시 적는다. 이미 끝난 예약은 두 번 세지 않는다.
    try { return commit(); } catch { return commit(); }
  }

  function modelsFor(job, at) {
    const list = MODELS.filter(m => job.models.includes(m) && keys(m, at).length);
    const asleep = m => strikes.get(strikeKey(job, m))?.until > at;
    return [...list.filter(m => !asleep(m)), ...list.filter(asleep)];
  }

  function note(job, model, key, result) {
    const id = strikeKey(job, model);
    if (result.kind === 'provider') {
      const n = (strikes.get(id)?.n ?? 0) + 1;
      if (n >= L.modelStrikes) strikes.set(id, { n: 0, until: now() + L.modelRestMs });
      else strikes.set(id, { n, until: strikes.get(id)?.until });
      return;
    }
    strikes.delete(id);
    if (result.kind === 'key') resting.set(key.name, now() + L.keyRestMs);
    if (result.kind === 'config') record({ event: 'solio-work-config', model, status: result.status, type: result.type });
  }

  async function chain(ctx, attempts, gone) {
    const start = now(), list = modelsFor(ctx.job, start);
    if (!list.length) throw fault(503, 'NOT_CONFIGURED');
    // 문의를 읽는 동안에는 사장님이 화면 앞에서 기다리므로 짧게 끊는다.
    const deadline = start + (ctx.rule.now ? L.nowMs : L.totalMs), ends = new Map();
    let partial;
    const canSend = () => !gone() && !stopping() && deadline - now() >= 5000;
    const order = list.length === 1 ? [list[0], list[0]] : list;
    for (const [i, model] of order.entries()) {
      if (!canSend()) break;
      if (!keys(model, now()).length) continue;
      // 같은 모델은 다시 부르거나 열쇠를 바꿔도 처음 정한 마감 안에서만 쓴다. 문의를 읽을 때는 멈춘 모델을 일찍 끊어 뒤 모델이 답할 시간을 남긴다.
      const most = ctx.rule.now && i < list.length - 1 ? 0.6 * (deadline - now()) : L.modelMs;
      if (!ends.has(model)) ends.set(model, Math.min(deadline, now() + Math.min(most, L.modelMs)));
      const until = ends.get(model), tried = new Set();
      if (list.length === 1 && i) {
        if (until - now() < 6000) break;
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      while (canSend() && now() < until) {
        const key = keys(model, now()).find(k => !tried.has(k.name));
        if (!key) break;
        tried.add(key.name);
        let turn;
        // 앞 모델에게 받아 둔 답이 있으면 다음 예약이 막혀도 그 답을 돌려준다. 회차가 지났으면 답 없이 멈춘다.
        try { turn = begin(ctx, model, attempts); }
        catch (error) { if (partial && error.code !== 'STALE') return { answer: partial }; throw error; }
        if (turn.later) return partial ? { answer: partial } : { later: turn.later, shown: turn.shown };
        const result = await request(fetchImpl, model, key.value, ctx.job, Math.max(1, until - now()));
        const t = usedTokens(model, turn.at, result.usage);
        attempts.push({ model, usage: t === null ? null : result.usage, t: t ?? turn.hold });
        const checked = result.kind === 'answer' ? checkAnswer(result.value, ctx.job, ctx.input) : null;
        // 읽지 못했거나 꼴이 어긋난 답은 그 모델의 실패로 센다.
        note(ctx.job, model, key, result.kind === 'invalid' || (result.kind === 'answer' && !checked) ? { kind: 'provider' } : result);
        if (result.kind === 'key') continue;
        if (checked && !checked.missing) return { answer: checked.answer };
        if (checked) partial = checked.answer;
        break;
      }
    }
    if (partial) return { answer: partial };
    available();
    throw fault(502, 'PROVIDER', true);
  }

  async function ask(ctx, res) {
    const { input, plan } = ctx;
    if (!Object.hasOwn(jobs, input.job)) throw invalid();
    const job = jobs[input.job], quota = job.quota, rule = plan.quotas[quota];
    if (!rule) throw fault(403, 'NOT_IN_PLAN');
    if (!!rule.now !== (input.op === 'now')) throw invalid();
    if (rule.task ? !validTask(input.task) : Object.hasOwn(input, 'task')) throw invalid();
    let rendered;
    try { rendered = renderJob(job, input, periodKey('day', now())); }
    catch (error) { throw error.status === 413 ? fault(413, 'TOO_LONG') : invalid(); }
    const id = randomUUID(), attempts = [];
    const bytes = Object.fromEntries(MODELS.map(m => [m, requestBytes(m, rendered)]));
    const work = { ...ctx, job: rendered, bytes, quota, rule, task: input.task ?? null, id, boot };
    let closed = false, result, use;
    const onClose = () => { closed = true; };
    const gone = () => closed || res.destroyed || res.closed || res.socket?.destroyed;
    res.on('close', onClose);
    running.add(id);
    try {
      try { result = await chain(work, attempts, gone); }
      finally {
        if (attempts.length) use = finish(work, !!result?.answer, attempts);
      }
      if (result.later) return { ok: false, later: result.later, ...(use ?? result.shown) };
      return { ok: true, answer: result.answer, ...use };
    } finally {
      running.delete(id);
      res.off('close', onClose);
    }
  }

  async function handle(user, input, res) {
    validateInput(input, reading.live);
    const at = now(), configured = enabled.some(m => keys(m, at).length);
    if (!configured || !allowed(user)) {
      if (input.op === 'status') return { open: false };
      throw configured ? fault(403, 'CLOSED') : fault(503, 'NOT_CONFIGURED');
    }
    if (input.op === 'now' && !readable(user)) throw fault(403, 'CLOSED');
    const name = planOf(user);
    const key = typeof name === 'string' && Object.hasOwn(SOLIO_PLANS, name) ? name : 'free';
    const plan = SOLIO_PLANS[key], level = input.op === 'now' ? 1 : Math.min(input.level, plan.top), spread = spreadMs(user);
    if (input.op === 'status') {
      const row = read(user);
      clean(row, at);
      return { open: true, plan: key, top: plan.top, level, slot: slotAt(level, at, spread), next: iso(nextAt(level, at, spread)), run: runOf(row, plan, at),
        use: useOf(row, plan, level, at, spread, L.runGuess),
        // 앱은 이 칸이 있을 때만 손님 글을 보낸다. 부를 일이나 모델이 없으면 켜져 있어도 싣지 않는다.
        ...(readable(user) && Object.values(jobs).some(job => plan.quotas[job.quota]?.now && modelsFor(job, at).length) ? { read: shareOf(row, plan, 'read', at) } : {}) };
    }
    const context = { user, input, plan, level, spread, slot: input.slot ?? null };
    if (input.op !== 'done') return ask(context, res);
    return change(user, (row, at) => {
      const run = runFor(row, context, at, L);
      clean(row, at);
      run.end = at;
      run.rows = input.rows;
      run.result = input.result;
      return { ok: true };
    });
  }

  function limit(limiter, key) {
    try { limiter.reserve(key); }
    catch (error) { if (error.status === 429) throw fault(429, 'RATE_LIMITED', true); throw error; }
  }

  return async function solioWork(req, res, url) {
    if (url.pathname !== SOLIO_WORK_PATH) return false;
    try {
      available();
      if (req.method !== 'POST') throw fault(405, 'METHOD_NOT_ALLOWED');
      if (url.search || String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw invalid();
      limit(addresses, clientAddress(req));
      let user;
      try { user = await identity(req); }
      catch (error) { if (isEntryFault(error)) throw fault(error.status, error.code, error.retryable); throw temporary(); }
      if (typeof user !== 'string' || !UUID.test(user)) throw temporary();
      user = user.toLowerCase();
      available();
      limit(accounts, user);
      let input;
      try { input = await body(req, { maxBytes: L.bodyBytes, maxChars: L.bodyChars }); }
      catch (error) { throw error.status === 413 ? fault(413, 'TOO_LONG') : invalid(); }
      available();
      const result = await handle(user, input, res);
      if (!res.destroyed && !res.writableEnded) send(res, 200, { version: 1, now: iso(now()), ...result });
    } catch (error) {
      const safe = error instanceof WorkFault ? error : temporary();
      if (!res.headersSent && !res.writableEnded && !res.destroyed) {
        send(res, safe.status, { version: 1, now: iso(now()), error: { code: safe.code, retryable: safe.retryable } });
      }
    }
    return true;
  };
}
