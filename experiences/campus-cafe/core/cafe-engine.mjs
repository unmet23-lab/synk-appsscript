// 캠퍼스 카페 순수 엔진. DOM, 시계, 전역 난수를 쓰지 않는다.
// reduce(state, action)는 받은 상태를 바꾸지 않고 새 상태를 돌려준다. 맞지 않는 행동은 같은 상태를 그대로 돌려준다.
// 정본: docs/WORLD_게임방향_재설계_20261031.md 4절(4-3 하루, 4-4 칩, 4-5 높임, 4-6 성장, 4-9 G1~G12), 설계: ../설계.md
import { CONTENT, CONTENT_VERSION } from './cafe-content.mjs';
import { seedFrom, shuffled } from './cafe-rng.mjs';

export const STATE_VERSION = 1;
export const LAST_DAY = 7;
export const PHASES = ['open', 'hall', 'arrival', 'counter', 'afterhours', 'reviews', 'writing', 'grant', 'ledger', 'shop', 'week'];
const LOG_CAP = 500;
export const GUESTS_BY_CROWD = [0, 8, 14, 20];
const SILHOUETTES_BY_CROWD = [0, 3, 6, 9];
const HALL_SEATS = 12;
export const GUEST_PRICE = 3000;
export const FULL_FIT_BONUS = 10000;
export const START_FUNDS = 30000;
const WAIT_MIN = 8000;
const WAIT_MAX = 25000;
const WAIT_DEFAULT = 12000;
export const ANSWER_MS_CAP = 60000;

/* ------------------------------------------------------------------ 내용 색인 */

const indexCache = new WeakMap();
function idx(content) {
  let ix = indexCache.get(content);
  if (ix) return ix;
  const steps = new Map();
  for (const conv of Object.values(content.convs)) for (const st of conv.steps) steps.set(st.id, st);
  for (const r of content.returnSteps) steps.set(r.step.id, { ...r.step, family: r.family, isReturn: true });
  const notes = new Map();
  for (const conv of Object.values(content.convs)) for (const n of conv.remember || []) notes.set(n.id, { ...n, who: conv.who });
  ix = { steps, notes };
  indexCache.set(content, ix);
  return ix;
}
export const stepById = (id, content = CONTENT) => idx(content).steps.get(id);
export const noteById = (id, content = CONTENT) => idx(content).notes.get(id);
export const dayOf = (s, content = CONTENT) => content.days[s.day - 1];

/* ------------------------------------------------------------------ 조건 */

function startOption(content, slot) {
  return content.shop.slots[slot]?.options.find((o) => o.start)?.id ?? null;
}

function lookup(s, key, content) {
  if (key.startsWith('decor.')) return s.decor[key.slice(6)] ?? null;
  if (key.startsWith('owned.')) {
    const slot = key.slice(6);
    return (s.owned[slot] || []).filter((o) => o !== startOption(content, slot)).length > 0;
  }
  if (key.startsWith('unlocked.')) return !!s.unlocked[key.slice(9)];
  switch (key) {
    case 'today.menu': return s.choices.menu;
    case 'today.promo': return s.choices.promo;
    case 'today.seat': return s.choices.seat;
    case 'today.mode': return s.choices.mode;
    case 'today.menuFit': return !!s.today?.menuFit;
    case 'today.promoFit': return !!s.today?.promoFit;
    default: return s.trail[key];
  }
}

const present = (v) => v != null && v !== false && !(Array.isArray(v) && v.length === 0);

/** 조건 { 열쇠: 값 }이 모두 맞으면 참. true는 있음, false는 없음, 배열은 그 가운데 하나. */
export function matches(cond, s, content = CONTENT) {
  if (!cond) return true;
  for (const [k, want] of Object.entries(cond)) {
    const have = lookup(s, k, content);
    if (want === true) { if (!present(have)) return false; continue; }
    if (want === false) { if (present(have)) return false; continue; }
    if (Array.isArray(want)) {
      const ok = Array.isArray(have) ? want.some((w) => have.includes(w)) : want.includes(have);
      if (!ok) return false;
      continue;
    }
    if (Array.isArray(have)) { if (!have.includes(want)) return false; continue; }
    if (have !== want) return false;
  }
  return true;
}

/** 줄 하나 또는 조건 붙은 판들 가운데 처음 맞는 것. */
export function pickVariant(variants, s, content = CONTENT) {
  if (variants == null) return null;
  if (!Array.isArray(variants)) return matches(variants.if, s, content) ? variants : null;
  return variants.find((v) => matches(v.if, s, content)) || null;
}

/* ------------------------------------------------------------------ 새 게임과 하루 */

export function newGame({ seed = 'campus-cafe', ctx = null, content = CONTENT } = {}) {
  const s0 = seedFrom(seed);
  const owned = {};
  const decor = {};
  for (const slot of Object.keys(content.shop.slots)) {
    const start = startOption(content, slot);
    owned[slot] = start ? [start] : [];
    decor[slot] = start;
  }
  const s = {
    v: STATE_VERSION, seed: s0, rng: s0, day: 1, phase: 'open',
    choices: { menu: [], promo: null, seat: null, mode: 'speak' },
    chipShown: true, today: null, arrival: null, current: null,
    trail: {}, memory: {}, funds: START_FUNDS, owned, decor, unlocked: {},
    returnQueue: [], usedReturns: [], answerMs: [], practice: {}, log: [], logSeq: 0, seen: {},
  };
  startDay(s, ctx);
  return s;
}

function startDay(s, ctx) {
  s.phase = 'open';
  s.choices = { menu: [], promo: null, seat: s.choices?.seat ?? null, mode: s.choices?.mode ?? 'speak' };
  // 측정 손님이 올 수 있는 날(이야기 당일, C 창 안 미측정 날)은 칩을 하루 내내 비운다. 아침에 한 번 정한다(기획 4-4).
  s.chipShown = !(ctx && (ctx.storyDay || ctx.cWindowUnmet));
  s.today = {
    menuFit: false, promoFit: false, crowd: 1, guests: 0, bonus: false,
    income: 0, paid: false, visits: [], done: [], abandoned: [], silhouettes: [],
    afterDone: false, writing: null,
  };
  s.arrival = null;
  s.current = null;
}

/* ------------------------------------------------------------------ 기록 */

function log(s, entry) {
  // seq는 줄마다 하나씩 오른다. 500줄에서 앞이 잘려도 바깥 앱이 새 줄만 골라 받을 수 있다.
  s.logSeq = (Number.isInteger(s.logSeq) ? s.logSeq : 0) + 1;
  s.log.push({ seq: s.logSeq, day: s.day, ...entry });
  if (s.log.length > LOG_CAP) s.log.splice(0, s.log.length - LOG_CAP);
}

function practice(s, family, field) {
  if (!family) return;
  const p = (s.practice[family] ||= { tries: 0, solo: 0, reask: 0, model: 0, movedOn: 0, helped: 0 });
  p[field] = (p[field] || 0) + 1;
}

/** 이 학생의 평소 대답 시간(ms): 최근 여덟 번 가운데값의 1.5배, 8~25초. 기록이 없으면 12초. */
export function usualWaitMs(s) {
  const xs = (s.answerMs || []).filter((x) => Number.isFinite(x) && x > 0 && x <= ANSWER_MS_CAP).slice(-8);
  if (!xs.length) return WAIT_DEFAULT;
  const sorted = [...xs].sort((a, b) => a - b);
  const h = sorted.length / 2;
  const mid = sorted.length % 2 ? sorted[Math.floor(h)] : (sorted[h - 1] + sorted[h]) / 2;
  return Math.round(Math.min(WAIT_MAX, Math.max(WAIT_MIN, mid * 1.5)));
}

/* ------------------------------------------------------------------ 문 열기 */

export function choicesReady(c) {
  return c.menu.length === 2 && !!c.promo && !!c.seat && !!c.mode;
}

function setChoice(s, a, content) {
  if (s.phase !== 'open') return false;
  const day = dayOf(s, content);
  if (a.group === 'menu') {
    if (!day.offer.menu.includes(a.id)) return false;
    const m = s.choices.menu;
    if (m.includes(a.id)) s.choices.menu = m.filter((x) => x !== a.id);
    else s.choices.menu = m.length >= 2 ? [m[1], a.id] : [...m, a.id];
    return true;
  }
  if (a.group === 'promo') { if (!day.offer.promos.includes(a.id)) return false; }
  else if (a.group === 'seat') { if (!content.seats[a.id]) return false; }
  else if (a.group === 'mode') { if (!content.modes[a.id]) return false; }
  else return false;
  if (s.choices[a.group] === a.id) return false;
  s.choices[a.group] = a.id;
  return true;
}

function openShop(s, content) {
  if (s.phase !== 'open' || !choicesReady(s.choices)) return false;
  const day = dayOf(s, content);
  const t = s.today;
  t.menuFit = s.choices.menu.includes(day.fit.menu) && !(day.unavailable || []).includes(day.fit.menu);
  t.promoFit = s.choices.promo === day.fit.promo;
  t.crowd = 1 + (t.menuFit ? 1 : 0) + (t.promoFit ? 1 : 0);
  t.guests = GUESTS_BY_CROWD[t.crowd];
  t.bonus = t.menuFit && t.promoFit;
  // 돈은 문 열기 선택과 붐빔에서만 생긴다. 답, 도움, 말하기는 돈에 닿지 않는다(G2, 4-3).
  t.income = t.guests * GUEST_PRICE + (t.bonus ? FULL_FIT_BONUS : 0);
  const [order, rng] = shuffled([...Array(HALL_SEATS).keys()], s.rng);
  s.rng = rng;
  t.silhouettes = order.slice(0, SILHOUETTES_BY_CROWD[t.crowd]);
  t.visits = day.visits.map((v) => (typeof v === 'string' ? { convs: [v] } : { convs: [...v.pair], pair: true }));
  s.trail[`seat.d${s.day}`] = s.choices.seat;
  s.trail[`menu.d${s.day}`] = [...s.choices.menu];
  s.trail[`promo.d${s.day}`] = s.choices.promo;
  // 다시 올 말의 아침 모습. 그날을 다시 하게 되면(restoreState) 여기서부터 새로 정한다.
  t.returnsAtOpen = { queue: s.returnQueue.map((r) => ({ ...r })), used: [...s.usedReturns] };
  log(s, { t: 'open', menu: [...s.choices.menu], promo: s.choices.promo, seat: s.choices.seat, mode: s.choices.mode, crowd: t.crowd });
  s.phase = 'hall';
  return true;
}

/* ------------------------------------------------------------------ 홀과 내 차례 */

export function nextVisit(s) {
  for (const v of s.today?.visits || []) {
    const left = v.convs.filter((c) => !s.today.done.includes(c));
    if (left.length) return { convs: left, pair: !!v.pair && left.length === 2, waiting: !!v.pair && left.length === 1 };
  }
  return null;
}

function advanceHall(s, content) {
  if (s.phase !== 'hall') return false;
  const v = nextVisit(s);
  if (v) {
    s.arrival = v;
    s.phase = 'arrival';
    log(s, { t: 'arrive', convs: v.convs });
    return true;
  }
  beginClosing(s, content);
  return true;
}

function greet(s, a, content) {
  if (s.phase !== 'arrival' || !s.arrival || !s.arrival.convs.includes(a.conv)) return false;
  if (s.arrival.pair) {
    const other = s.arrival.convs.find((c) => c !== a.conv);
    const [first, second] = [content.convs[a.conv].who, content.convs[other].who];
    // 그날을 다시 하며 순서를 바꿔 맞이하면 앞판의 흔적이 겹치지 않게 반대쪽은 지운다
    s.trail[`${first}.first`] = true;
    delete s.trail[`${first}.waited`];
    s.trail[`${second}.waited`] = true;
    delete s.trail[`${second}.first`];
    log(s, { t: 'pairOrder', first: a.conv, second: other });
  }
  s.arrival = null;
  startConversation(s, a.conv, content.convs[a.conv].setting || 'duty', content);
  return true;
}

/** 바깥 앱이 날을 넘길 때: 기다리던 손님은 시도 기록 없이 돌아가고 그 표현은 다른 날 다른 손님으로 온다(기획 4-3, 설계 13-4). */
function abandonArrival(s, content) {
  if (s.phase !== 'arrival' || !s.arrival) return false;
  for (const convId of s.arrival.convs) {
    const conv = content.convs[convId];
    const fams = [...new Set(conv.steps.filter((st) => !st.if).map((st) => st.family).filter(Boolean))];
    for (const family of fams) s.returnQueue.push({ family, fromDay: s.day, fromWho: conv.who, why: 'abandoned' });
    s.today.done.push(convId);
    s.today.abandoned.push(convId);
    log(s, { t: 'abandoned', conv: convId });
  }
  s.arrival = null;
  s.phase = 'hall';
  return true;
}

/* ------------------------------------------------------------------ 카운터 대화 */

function startConversation(s, convId, setting, content) {
  const conv = content.convs[convId];
  const steps = conv.steps.filter((st) => matches(st.if, s, content)).map((st) => st.id);
  // 다시 올 말: 먼저 넘어간 것부터, 다른 날 다른 손님에게, 대화 하나에 하나까지, 마지막 차례 앞에 끼운다.
  let inserted = null;
  for (let i = 0; i < s.returnQueue.length && !inserted; i++) {
    const r = s.returnQueue[i];
    if (r.fromDay >= s.day || r.fromWho === conv.who) continue;
    const rs = content.returnSteps.find((x) => x.family === r.family && x.host === convId && !s.usedReturns.includes(x.step.id));
    if (!rs) continue;
    inserted = rs.step.id;
    s.returnQueue.splice(i, 1);
    s.usedReturns.push(inserted);
  }
  if (inserted) steps.splice(Math.max(0, steps.length - 1), 0, inserted);
  s.current = {
    conv: convId, setting, steps, i: 0, attempt: 0,
    meaning: false, hint: false, model: false, idle: false, say: false, sayLine: null, pendingLead: null,
    react: null, coach: null, lead: null, choice: null,
    results: [], finished: false, chrome: false, erased: false, inserted,
  };
  s.memory[conv.who] ||= { visits: 0, notes: [] };
  s.phase = setting === 'after' ? 'afterhours' : 'counter';
  log(s, { t: 'greet', conv: convId, inserted });
}

const inConversation = (s) => (s.phase === 'counter' || s.phase === 'afterhours') && !!s.current;
const awaitingAnswer = (s) => inConversation(s) && !s.current.finished && !s.current.say;

function resetStepState(cur) {
  Object.assign(cur, { attempt: 0, meaning: false, hint: false, model: false, idle: false, say: false, sayLine: null, pendingLead: null, react: null, coach: null, choice: null });
}

function advanceStep(s, content, lead) {
  const cur = s.current;
  cur.i += 1;
  resetStepState(cur);
  cur.lead = lead || null;
  if (cur.i >= cur.steps.length) finishConversation(s, content);
}

function finishConversation(s, content) {
  const cur = s.current;
  const conv = content.convs[cur.conv];
  cur.finished = true;
  const graded = cur.results.filter((r) => r.outcome !== 'taste');
  cur.chrome = graded.length > 0 && graded.every((r) => r.outcome !== 'movedOn');
  if (!cur.erased) {
    const mem = (s.memory[conv.who] ||= { visits: 0, notes: [] });
    // 만난 횟수는 대화마다 한 번만 센다. 내용 판이 바뀌어 그날을 다시 해도 같은 만남이 두 번 세어지지 않는다.
    const met = (mem.convs ||= []);
    if (!met.includes(cur.conv)) {
      met.push(cur.conv);
      mem.visits += 1;
    }
    for (const note of conv.remember || []) {
      if (!matches(note.if, s, content)) {
        // 그날을 다시 하며 다르게 골랐으면 앞판에서 남긴 쪽지(「창가를 좋아해요」와 「안쪽을 좋아해요」 같은)가 함께 남지 않는다
        mem.notes = mem.notes.filter((id) => id !== note.id);
        delete s.trail[note.id];
        continue;
      }
      if (!mem.notes.includes(note.id)) mem.notes.push(note.id);
      s.trail[note.id] = true; // 쪽지 id는 사람 이름으로 시작해 지우기가 함께 지운다
    }
  }
  s.today.income += Number.isFinite(cur.order) ? cur.order : (conv.order || 0);
  s.today.done.push(cur.conv);
  log(s, { t: 'convEnd', conv: cur.conv, results: cur.results.map((r) => r.outcome) });
}

const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

function setTrail(s, set, who, erased) {
  for (const [k, v] of Object.entries(set || {})) {
    if (erased && who && k.startsWith(`${who}.`)) continue; // 대화 중에 지운 사람의 흔적은 남기지 않는다(설계 13-3)
    s.trail[k] = v;
  }
}

function answer(s, a, content) {
  if (!awaitingAnswer(s)) return false;
  const cur = s.current;
  const step = stepById(cur.steps[cur.i], content);
  if (a.step !== step.id || a.attempt !== cur.attempt) return false; // 두 번 눌림, 늦게 온 답
  const who = content.convs[cur.conv].who;
  let ok = false;
  let picked = null;
  if (step.type === 'pick' || step.type === 'taste') {
    picked = step.options[a.choice];
    if (!picked) return false;
    ok = step.type === 'taste' ? true : !!picked.ok;
  } else if (step.type === 'build') {
    if (!Array.isArray(a.chunks) || !a.chunks.length || !a.chunks.every((c) => step.chunks.includes(c))) return false;
    if (new Set(a.chunks).size !== a.chunks.length) return false;
    ok = step.answers.some((ans) => sameList(ans, a.chunks));
  } else {
    return false;
  }
  if (Number.isFinite(a.ms) && a.ms > 0 && a.ms <= ANSWER_MS_CAP) {
    s.answerMs.push(Math.round(a.ms));
    if (s.answerMs.length > 8) s.answerMs.splice(0, s.answerMs.length - 8);
  }
  const helped = cur.meaning || cur.hint || cur.model;
  if (step.type === 'taste') {
    setTrail(s, picked.set, who, cur.erased);
    cur.choice = a.choice;
    // 손님이 고른 음료 값이 대화의 기본 주문값과 다르면 그 값으로 셈한다
    if (Number.isFinite(picked.order)) cur.order = picked.order;
    cur.results.push({ step: step.id, outcome: 'taste', helped, options: step.options.length });
    log(s, { t: 'answer', step: step.id, ok: true, outcome: 'taste', choice: a.choice });
    advanceStep(s, content, picked.after || step.after || null);
    return true;
  }
  practice(s, step.family, 'tries');
  if (ok) {
    const outcome = cur.model ? 'model' : cur.attempt > 0 ? 'reask' : 'solo';
    practice(s, step.family, outcome);
    if (helped) practice(s, step.family, 'helped');
    // 넘어갔던 바로 그 차례를 새 주에 스스로 맞히면 「다시 만날 말」에서 뺀다(마감 뒤 반말처럼 꺼내 줄 다른 손님이 없는 말도 여기서 끝난다)
    if (outcome !== 'model') s.returnQueue = s.returnQueue.filter((r) => r.step !== step.id);
    const options = step.type === 'pick' ? step.options.length : step.chunks.length;
    cur.results.push({ step: step.id, outcome, helped, options });
    log(s, { t: 'answer', step: step.id, ok: true, outcome, attempt: cur.attempt + 1, helped, options });
    const lead = (picked && picked.after) || step.after || null;
    if (step.speak) {
      if (s.choices.mode !== 'speak') {
        log(s, { t: 'spoke', step: step.id, how: 'unable' }); // 눌러서 만들기 날: 그날 말하기는 「못 함」
      } else {
        cur.say = true;
        // 말할 줄과 그 뜻을 저장에 남긴다(몽골어 뜻이 있으면 함께, 없으면 화면이 영어 뜻을 보인다)
        const spoken = picked || step.model;
        cur.sayLine = spoken.mn ? { ko: spoken.ko, en: spoken.en, mn: spoken.mn } : { ko: spoken.ko, en: spoken.en };
        cur.react = null;
        cur.coach = null;
        cur.pendingLead = lead;
        return true;
      }
    }
    advanceStep(s, content, lead);
    return true;
  }
  // 틀림: 되묻기 → 모범 → 세 번째는 넘어감(기획 4-3). 같은 오답을 다시 눌러도 단이 오른다(설계 13-5).
  cur.attempt += 1;
  const miss = missFor(step, a, picked, content);
  log(s, { t: 'answer', step: step.id, ok: false, attempt: cur.attempt, helped });
  if (cur.attempt < 3) {
    cur.react = miss.react;
    cur.coach = miss.coach;
    if (cur.attempt === 2) {
      cur.model = true;
      log(s, { t: 'help', what: 'model', step: step.id });
    }
    return true;
  }
  practice(s, step.family, 'movedOn');
  cur.results.push({ step: step.id, outcome: 'movedOn', helped: true, options: step.options?.length || step.chunks?.length || 0 });
  if (step.family) s.returnQueue.push({ family: step.family, fromDay: s.day, fromWho: who, why: 'movedOn', step: step.id });
  log(s, { t: 'movedOn', step: step.id, family: step.family || null });
  advanceStep(s, content, step.moveOn || null);
  return true;
}

/** 맞는 조각을 모두 골랐는데 차례만 다른가. 그때는 「다른 조각을 골라요」가 아니라 차례를 짚어 준다. */
const onlyOrder = (def, chunks) => def.answers.some((ans) => ans.length === chunks.length && ans.every((c) => chunks.includes(c)));

function missFor(step, a, picked, content) {
  if (picked) return { react: picked.react || step.reask || content.defaultReask, coach: picked.coach || step.coachMiss || null };
  const hit = (step.misses || []).find((m) => a.chunks.includes(m.has));
  return { react: hit?.react || step.reask || content.defaultReask, coach: hit?.coach || (onlyOrder(step, a.chunks) ? content.orderMiss : step.coachMiss) || null };
}

function said(s, how, content) {
  if (!inConversation(s) || !s.current.say) return false;
  const cur = s.current;
  log(s, { t: 'spoke', step: cur.steps[cur.i], how });
  advanceStep(s, content, cur.pendingLead);
  return true;
}

function help(s, what) {
  if (!awaitingAnswer(s)) return false;
  const cur = s.current;
  if (cur[what]) return false;
  cur[what] = true;
  log(s, { t: 'help', what, step: cur.steps[cur.i] });
  return true;
}

/** 평소 대답 시간이 지나면 손님이 「천천히 하세요」 한 번, 도움 한 칸(뜻이 닫혀 있으면 뜻, 열려 있으면 힌트)을 편다. */
function idle(s, content) {
  if (!awaitingAnswer(s) || s.current.idle) return false;
  const cur = s.current;
  cur.idle = true;
  // 마감 뒤 친구 사이에서는 반말로 기다려 준다(설계 4-1: 근무 중 존대, 마감 뒤 반말).
  if (!cur.react) cur.react = content.convs[cur.conv]?.setting === 'after' ? content.idleLineAfter : content.idleLine;
  const what = !cur.meaning ? 'meaning' : !cur.hint ? 'hint' : null;
  if (what) cur[what] = true;
  log(s, { t: 'idle', step: cur.steps[cur.i], opened: what });
  return true;
}

function leaveCounter(s) {
  if (!inConversation(s) || !s.current.finished) return false;
  const wasAfter = s.phase === 'afterhours';
  s.current = null;
  if (wasAfter) {
    s.today.afterDone = true;
    s.phase = 'reviews';
  } else {
    s.phase = 'hall';
  }
  return true;
}

/* ------------------------------------------------------------------ 마감 */

function beginClosing(s, content) {
  const day = dayOf(s, content);
  log(s, { t: 'close' });
  if (day.afterHours && !s.today.afterDone) {
    startConversation(s, day.afterHours, 'after', content);
    return;
  }
  s.phase = 'reviews';
}

/** 오늘 보일 후기: 조건이 맞는 것 가운데 앞에서 둘. */
export function todaysReviews(s, content = CONTENT) {
  return (dayOf(s, content).reviews || []).filter((r) => matches(r.if, s, content)).slice(0, 2);
}

function startWriting(s, taskId, content) {
  const task = content.writing[taskId];
  const blanks = {};
  for (const key of Object.keys(task.blanks)) blanks[key] = { attempt: 0, done: false, outcome: null, model: false, coach: null, choice: null, chunks: null };
  s.today.writing = { task: taskId, blanks, skipped: false };
  s.phase = 'writing';
}

function nextClosing(s, content) {
  const day = dayOf(s, content);
  if (s.phase === 'reviews') {
    if (day.writing) startWriting(s, day.writing, content);
    else enterLedger(s);
    return true;
  }
  if (s.phase === 'grant') { enterLedger(s); return true; }
  if (s.phase === 'ledger') { s.phase = 'shop'; return true; }
  return false;
}

function enterLedger(s) {
  if (!s.today.paid) {
    s.funds += s.today.income;
    s.today.paid = true;
    log(s, { t: 'paid', amount: s.today.income });
  }
  s.phase = 'ledger';
}

/** 쓰기 빈칸의 고를 수 있는 보기(조건이 맞는 것만). 번호는 원래 목록의 번호를 그대로 쓴다. */
export function blankOptions(def, s, content = CONTENT) {
  return (def.options || []).map((o, i) => ({ o, i })).filter(({ o }) => matches(o.if, s, content));
}

function writeBlank(s, a, content) {
  if (s.phase !== 'writing' || !s.today.writing) return false;
  const w = s.today.writing;
  const def = content.writing[w.task].blanks[a.blank];
  const st = w.blanks[a.blank];
  if (!def || !st || st.done || a.attempt !== st.attempt) return false;
  if (def.taste) {
    const opt = def.options[a.choice];
    if (!opt || !matches(opt.if, s, content)) return false;
    setTrail(s, opt.set, null, false);
    Object.assign(st, { done: true, outcome: 'taste', choice: a.choice });
    log(s, { t: 'write', task: w.task, blank: a.blank, ok: true, outcome: 'taste' });
    return true;
  }
  if (!Array.isArray(a.chunks) || !a.chunks.length || !a.chunks.every((c) => def.chunks.includes(c))) return false;
  if (new Set(a.chunks).size !== a.chunks.length) return false;
  const family = def.family || 'notice';
  practice(s, family, 'tries');
  if (def.answers.some((ans) => sameList(ans, a.chunks))) {
    const outcome = st.model ? 'model' : st.attempt > 0 ? 'reask' : 'solo';
    Object.assign(st, { done: true, outcome, chunks: [...a.chunks], coach: null });
    practice(s, family, outcome);
    log(s, { t: 'write', task: w.task, blank: a.blank, ok: true, outcome, attempt: st.attempt + 1 });
    return true;
  }
  st.attempt += 1;
  const hit = (def.misses || []).find((m) => a.chunks.includes(m.has));
  st.coach = hit?.coach || (onlyOrder(def, a.chunks) ? content.orderMiss : def.coachMiss) || content.writingMiss;
  log(s, { t: 'write', task: w.task, blank: a.blank, ok: false, attempt: st.attempt });
  if (st.attempt === 2) {
    st.model = true;
    log(s, { t: 'help', what: 'model', task: w.task, blank: a.blank });
  }
  if (st.attempt >= 3) {
    Object.assign(st, { done: true, outcome: 'movedOn', chunks: [...def.answers[0]], coach: null });
    practice(s, family, 'movedOn');
    log(s, { t: 'movedOn', task: w.task, blank: a.blank });
  }
  return true;
}

/** 「오늘은 서하 선배가 붙여 줄게요」: 모범 글과 고를 수 있는 첫 취향으로 채워 붙인다. 가게 보상은 같다. */
function skipWriting(s, content) {
  if (s.phase !== 'writing' || !s.today.writing) return false;
  const w = s.today.writing;
  if (w.skipped) return false;
  const task = content.writing[w.task];
  for (const [key, def] of Object.entries(task.blanks)) {
    const st = w.blanks[key];
    if (st.done) continue;
    if (def.taste) {
      const first = blankOptions(def, s, content)[0];
      setTrail(s, first.o.set, null, false);
      Object.assign(st, { done: true, outcome: 'skipped', choice: first.i });
    } else {
      Object.assign(st, { done: true, outcome: 'skipped', chunks: [...def.answers[0]] });
    }
  }
  w.skipped = true;
  log(s, { t: 'writeSkip', task: w.task });
  return true;
}

function finishWriting(s, content) {
  if (s.phase !== 'writing' || !s.today.writing) return false;
  const w = s.today.writing;
  if (!Object.values(w.blanks).every((b) => b.done)) return false;
  const task = content.writing[w.task];
  s.trail[`wrote.${w.task}`] = true;
  log(s, { t: 'writeDone', task: w.task, skipped: w.skipped });
  if (task.grant) {
    // 테라스는 신청서를 내는 이 순간 한 번 열린다. 도움을 받거나 건너뛰어도 열리고 다시 잠그지 않는다(기획 4-6).
    s.unlocked[task.grant] = true;
    log(s, { t: 'unlock', what: task.grant });
    s.phase = 'grant';
    return true;
  }
  enterLedger(s);
  return true;
}

/* ------------------------------------------------------------------ 꾸미기 */

function buy(s, a, content) {
  if (s.phase !== 'shop') return false;
  const slot = content.shop.slots[a.slot];
  const opt = slot?.options.find((o) => o.id === a.option);
  if (!opt) return false;
  if (slot.needs && !s.unlocked[slot.needs]) return false;
  if ((s.owned[a.slot] || []).includes(a.option)) return false;
  if (s.funds < opt.price) return false;
  s.funds -= opt.price;
  (s.owned[a.slot] ||= []).push(a.option);
  s.decor[a.slot] = a.option;
  log(s, { t: 'buy', slot: a.slot, option: a.option, price: opt.price });
  return true;
}

function equip(s, a, content) {
  if (s.phase !== 'shop') return false;
  const slot = content.shop.slots[a.slot];
  if (!slot || (slot.needs && !s.unlocked[slot.needs])) return false;
  if (!(s.owned[a.slot] || []).includes(a.option) || s.decor[a.slot] === a.option) return false;
  s.decor[a.slot] = a.option;
  return true;
}

function endDay(s, a) {
  if (s.phase !== 'shop') return false;
  log(s, { t: 'endDay' });
  if (s.day >= LAST_DAY) {
    s.phase = 'week';
    return true;
  }
  s.day += 1;
  startDay(s, a.ctx || null);
  return true;
}

/* ------------------------------------------------------------------ 기억(G12) */

/** 사람 하나(또는 'all')의 쪽지, 방문 수, 흔적을 지운다. 대화 중인 그 사람은 이번 대화의 흔적과 쪽지도 남기지 않는다. */
function eraseMemory(s, a, content) {
  const people = a.who === 'all' ? Object.keys(content.people) : [a.who];
  if (!people.length || !people.every((p) => content.people[p])) return false;
  for (const p of people) {
    delete s.memory[p];
    for (const k of Object.keys(s.trail)) if (k.startsWith(`${p}.`)) delete s.trail[k];
    if (s.current && content.convs[s.current.conv].who === p) s.current.erased = true;
  }
  log(s, { t: 'erase', who: a.who });
  return true;
}

/* ------------------------------------------------------------------ reduce */

export function reduce(state, action, content = CONTENT) {
  if (!state || !action || typeof action.type !== 'string') return state;
  if (action.type === 'restart') {
    // 처음부터 다시 해도, 넘어가고 아직 다시 만나지 못한 표현은 새 주로 이어진다(설계 4절). 다른 손님이 다시 꺼내거나,
    // 꺼내 줄 손님이 없는 마감 뒤 반말은 같은 장면에서 다시 만난다.
    const g = newGame({ seed: (state.seed + 1) >>> 0 || 1, ctx: action.ctx || null, content });
    if (Array.isArray(state.returnQueue)) g.returnQueue = state.returnQueue.filter((r) => content.families[r?.family]).map((r) => ({ ...r, fromDay: 0 }));
    return g;
  }
  const s = structuredClone(state);
  let changed = false;
  switch (action.type) {
    case 'setChoice': changed = setChoice(s, action, content); break;
    case 'readHelp':
      if (!['open', 'reviews', 'writing', 'hall'].includes(s.phase)) break;
      log(s, { t: 'help', what: action.what || 'meaning', where: s.phase, index: action.index ?? null });
      changed = true;
      break;
    case 'openShop': changed = openShop(s, content); break;
    case 'advanceHall': changed = advanceHall(s, content); break;
    case 'greet': changed = greet(s, action, content); break;
    case 'abandonArrival': changed = abandonArrival(s, content); break;
    case 'meaning': changed = help(s, 'meaning'); break;
    case 'hint': changed = help(s, 'hint'); break;
    case 'idle': changed = idle(s, content); break;
    case 'answer': changed = answer(s, action, content); break;
    case 'said': changed = said(s, 'self', content); break;
    case 'skipSay': changed = said(s, 'skip', content); break;
    case 'leaveCounter': changed = leaveCounter(s); break;
    case 'next': changed = nextClosing(s, content); break;
    case 'writeBlank': changed = writeBlank(s, action, content); break;
    case 'skipWriting': changed = skipWriting(s, content); break;
    case 'finishWriting': changed = finishWriting(s, content); break;
    case 'buy': changed = buy(s, action, content); break;
    case 'equip': changed = equip(s, action, content); break;
    case 'endDay': changed = endDay(s, action); break;
    case 'eraseMemory': changed = eraseMemory(s, action, content); break;
    case 'seen':
      if (typeof action.key !== 'string' || s.seen[action.key]) break;
      s.seen[action.key] = true;
      changed = true;
      break;
    default: break;
  }
  return changed ? s : state;
}

/* ------------------------------------------------------------------ 저장 검사와 되살리기 */

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

/** 꼴만 본다(저장 봉투의 validate). */
export function isValidState(s) {
  return isObj(s) && s.v === STATE_VERSION && Number.isInteger(s.day) && s.day >= 1 && s.day <= LAST_DAY
    && PHASES.includes(s.phase) && isObj(s.choices) && Array.isArray(s.choices.menu)
    && isObj(s.trail) && isObj(s.memory) && isObj(s.owned) && isObj(s.decor) && isObj(s.unlocked)
    && Array.isArray(s.returnQueue) && Array.isArray(s.usedReturns) && Array.isArray(s.log) && Array.isArray(s.answerMs)
    && isObj(s.practice) && isObj(s.seen) && Number.isFinite(s.funds) && s.funds >= 0
    && Number.isInteger(s.rng) && Number.isInteger(s.seed) && isObj(s.today)
    && ['visits', 'done', 'abandoned', 'silhouettes'].every((k) => Array.isArray(s.today[k])) && Number.isFinite(s.today.income)
    && Object.values(s.memory).every((m) => isObj(m) && Array.isArray(m.notes) && Number.isInteger(m.visits) && (m.convs === undefined || Array.isArray(m.convs)))
    && (s.today.returnsAtOpen === undefined || (isObj(s.today.returnsAtOpen) && Array.isArray(s.today.returnsAtOpen.queue) && Array.isArray(s.today.returnsAtOpen.used)))
    && Object.values(s.owned).every(Array.isArray);
}

/** 지금 내용과 어긋나는 id가 있는지(참조 무결성, 설계 13-2). */
export function referencesOk(s, content = CONTENT) {
  const ix = idx(content);
  const { convs } = content;
  const t = s.today;
  // 고른 것도 지금 내용에 있어야 한다. 메뉴 id가 바뀐 판에서 옛 id가 남으면 화면이 메뉴 이름을 읽다 멈춘다.
  const ch = s.choices;
  if (!ch.menu.every((id) => content.menu[id])) return false;
  if (ch.promo != null && !content.promos[ch.promo]) return false;
  if (ch.seat != null && !content.seats[ch.seat]) return false;
  if (ch.mode != null && !content.modes[ch.mode]) return false;
  for (const v of t.visits || []) if (!Array.isArray(v.convs) || !v.convs.every((c) => convs[c])) return false;
  for (const c of [...(t.done || []), ...(t.abandoned || [])]) if (!convs[c]) return false;
  if (t.writing) {
    const task = content.writing[t.writing.task];
    if (!task) return false;
    for (const k of Object.keys(t.writing.blanks)) if (!task.blanks[k]) return false;
    for (const k of Object.keys(task.blanks)) if (!t.writing.blanks[k]) return false;
  }
  if (s.arrival && !(Array.isArray(s.arrival.convs) && s.arrival.convs.every((c) => convs[c]))) return false;
  if (s.current) {
    if (!convs[s.current.conv]) return false;
    if (!Array.isArray(s.current.steps) || !s.current.steps.every((id) => ix.steps.has(id))) return false;
    if (!Number.isInteger(s.current.i) || s.current.i < 0 || s.current.i > s.current.steps.length) return false;
    if (!s.current.finished && s.current.i >= s.current.steps.length) return false;
  }
  if ((s.phase === 'counter' || s.phase === 'afterhours') && !s.current) return false;
  if (s.phase === 'arrival' && !s.arrival) return false;
  if (s.phase === 'writing' && !t.writing) return false;
  for (const [slot, list] of Object.entries(s.owned)) {
    const def = content.shop.slots[slot];
    if (!def || !list.every((o) => def.options.some((x) => x.id === o))) return false;
  }
  for (const [slot, o] of Object.entries(s.decor)) {
    const def = content.shop.slots[slot];
    if (!def || (o !== null && !(s.owned[slot] || []).includes(o))) return false;
  }
  for (const [who, m] of Object.entries(s.memory)) {
    if (!content.people[who] || !m.notes.every((n) => ix.notes.has(n))) return false;
  }
  if (!s.returnQueue.every((r) => content.families[r?.family])) return false;
  if (!s.usedReturns.every((id) => ix.steps.has(id))) return false;
  return true;
}

/**
 * 저장에서 읽은 상태를 지금 내용에 맞춘다.
 * 꼴이 틀리면 null(새로 시작). 내용 판이 다르거나 참조가 어긋나면 그날 문 열기로 되돌리되
 * 날짜, 돈, 산 물건, 단 물건, 기억, 열린 곳, 흔적, 학습 기록은 지킨다(설계 13-2).
 */
export function restoreState(raw, { contentVersion, ctx = null, content = CONTENT } = {}) {
  if (!isValidState(raw)) return null;
  if (contentVersion === CONTENT_VERSION && referencesOk(raw, content)) return { state: raw, repaired: false };
  const s = structuredClone(raw);
  const ix = idx(content);
  for (const slot of Object.keys(s.owned)) {
    const def = content.shop.slots[slot];
    if (!def) { delete s.owned[slot]; continue; }
    s.owned[slot] = s.owned[slot].filter((o) => def.options.some((x) => x.id === o));
  }
  for (const slot of Object.keys(content.shop.slots)) {
    const start = startOption(content, slot);
    s.owned[slot] ||= [];
    if (start && !s.owned[slot].includes(start)) s.owned[slot].unshift(start);
    if (!s.owned[slot].includes(s.decor[slot])) s.decor[slot] = start;
  }
  for (const k of Object.keys(s.decor)) if (!content.shop.slots[k]) delete s.decor[k];
  for (const [who, m] of Object.entries(s.memory)) {
    if (!content.people[who]) { delete s.memory[who]; continue; }
    m.notes = m.notes.filter((n) => ix.notes.has(n));
  }
  // 그날을 다시 하는 때는 그날 쓰거나 새로 넣은 「다시 올 말」도 아침 모습으로 되돌린다(장부를 마친 날과 한 주 정리는 되감지 않는다).
  if (s.phase !== 'week' && !s.today.paid && s.today.returnsAtOpen) {
    s.returnQueue = s.today.returnsAtOpen.queue;
    s.usedReturns = s.today.returnsAtOpen.used;
  }
  s.returnQueue = s.returnQueue.filter((r) => content.families[r?.family]);
  s.usedReturns = s.usedReturns.filter((id) => ix.steps.has(id));
  // 되감지 않는 꾸미기, 한 주 정리에도 옛 메뉴 id나 옛 대화 id가 남지 않게 한다.
  // 남으면 화면이 멈추거나, 다음에 열 때마다 참조 검사에 걸려 고치기를 되풀이한다.
  const ch = s.choices;
  ch.menu = ch.menu.filter((id) => content.menu[id]);
  if (ch.promo != null && !content.promos[ch.promo]) ch.promo = null;
  if (ch.seat != null && !content.seats[ch.seat]) ch.seat = null;
  if (ch.mode != null && !content.modes[ch.mode]) ch.mode = 'speak';
  const t = s.today;
  t.visits = (Array.isArray(t.visits) ? t.visits : []).filter((v) => Array.isArray(v?.convs) && v.convs.every((id) => content.convs[id]));
  t.done = (Array.isArray(t.done) ? t.done : []).filter((id) => content.convs[id]);
  t.abandoned = (Array.isArray(t.abandoned) ? t.abandoned : []).filter((id) => content.convs[id]);
  if (s.phase === 'week') {
    s.current = null;
    s.arrival = null;
    t.writing = null;
    return { state: s, repaired: true, rewound: false };
  }
  if (t.paid) {
    // 오늘 돈이 이미 통장에 들어간 뒤라면 하루를 되감지 않고 꾸미기 판으로 둔다(같은 날 돈이 두 번 들어오지 않게).
    s.current = null;
    s.arrival = null;
    t.writing = null;
    s.phase = 'shop';
    log(s, { t: 'repaired', from: contentVersion ?? null });
    return { state: s, repaired: true, rewound: false };
  }
  startDay(s, ctx);
  log(s, { t: 'repaired', from: contentVersion ?? null });
  return { state: s, repaired: true, rewound: true };
}

export { CONTENT, CONTENT_VERSION };
