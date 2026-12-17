// 시험 상태의 순수 함수 — 채점 · 약점 · 놓친 정보 · 시간 · 영역 잠금 · 방송 진행 · 저장 · 단축키. DOM과 시계를 만지지 않는다.
// 시간은 늘 바깥에서 받은 now(performance.now() 같은 흐른 시간)로만 깎는다(설계 4절 시간 규칙).
// 상태는 JSON으로 그대로 저장되는 평범한 값이고, 바꾸는 함수는 새 상태를 돌려준다(시험에서 앞뒤를 견주기 쉽다).
// 기록장(recordBook)과 창 자리(createSeat)만 바깥에서 받은 저장소와 잠금을 쓴다. 창이 여럿일 때의 규칙이라 시험이 창을 흉내 내 본다.

export const STORAGE_KEY = 'synk.topikMock.v1';
export const SECTION_ORDER = Object.freeze({ 'topik-i': ['listening', 'reading'], 'topik-ii': ['listening', 'writing', 'reading'] });
export const REPLAY_GAP_MS = 3000;   // 같은 소리를 두 번째로 틀기 전 쉼
export const ANSWER_GAP_MS = 10000;  // 문항 하나에 답할 틈(세트는 문항 수만큼)
export const WARN_MS = 5 * 60 * 1000;

const CHOICE_SECTIONS = new Set(['listening', 'reading']);

// ── 시험지 ──
export function itemsOf(form, section) {
  return form.items.filter(item => item.section === section).sort((a, b) => a.number - b.number);
}

// 문제지에 같이 놓일 묶음: 세트는 한 묶음, 나머지는 한 문항. 지시문 머리([1~4] …)는 화면이 번호로 붙인다.
export function groupsOf(items) {
  const groups = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (item.set && last && last.setId === item.set.id) { last.items.push(item); continue; }
    groups.push({ id: item.set ? item.set.id : item.id, setId: item.set ? item.set.id : null, items: [item] });
  }
  return groups;
}

// 문제지 한 장: 같은 세트, 또는 지시문이 같은 이웃 문항(세트가 아닌 것)을 함께 놓는다.
export function pagesOf(items) {
  const pages = [];
  for (const item of items) {
    const last = pages.at(-1), prev = last?.items.at(-1);
    const sameSet = item.set && prev?.set && prev.set.id === item.set.id;
    const sameHead = item.section !== 'writing' && !item.set && prev && !prev.set && prev.question === item.question;
    if (last && (sameSet || sameHead)) last.items.push(item);
    else pages.push({ items: [item], set: Boolean(item.set) });
  }
  return pages;
}

export const isChoice = item => CHOICE_SECTIONS.has(item.section);
export const sectionMinutes = (form, id) => form.sections.find(section => section.id === id)?.minutes ?? 0;

// ── 새 시험 ──
export function newSession(form, { mode = 'real', scope = 'all', only = null, tabId = null } = {}) {
  const order = scope === 'all' ? [...SECTION_ORDER[form.exam]] : [scope];
  const sections = {};
  for (const id of order) sections[id] = { remainingMs: sectionMinutes(form, id) * 60000, runningSince: null, closed: false, spentMs: 0, closedBy: null };
  return {
    v: 1, exam: form.exam, round: form.round, formHash: form.formHash, mode, scope, only, tabId,
    order, current: 0, stage: mode === 'real' ? 'guide' : 'section',
    sections, answers: {}, writing: {}, revealed: {}, selfScore: {}, focus: {}, practiceAt: 0,
    broadcast: order.includes('listening') && mode === 'real' ? { idx: 0, play: 0, phase: 'idle', retried: false, gapLeftMs: 0 } : null,
    breakSkipped: false,
  };
}

export const currentSection = state => state.order[state.current];

// ── 시간 ──
export function remainingMs(sec, now) {
  const ran = sec.runningSince == null ? 0 : Math.max(0, now - sec.runningSince);
  return Math.max(0, sec.remainingMs - ran);
}
const patchSection = (state, id, patch) => ({ ...state, sections: { ...state.sections, [id]: { ...state.sections[id], ...patch } } });

export function startClock(state, now) {
  if (state.mode !== 'real' || state.stage !== 'section') return state;
  const id = currentSection(state), sec = state.sections[id];
  if (!sec || sec.closed || sec.runningSince != null) return state;
  return patchSection(state, id, { runningSince: now });
}

// 화면이 숨거나 닫힐 때: 남은 시간을 굳히고 멈춘다. 저장 전에도 부른다.
export function pauseClock(state, now) {
  const id = currentSection(state), sec = state.sections[id];
  if (!sec || sec.runningSince == null) return state;
  const left = remainingMs(sec, now);
  return patchSection(state, id, { remainingMs: left, runningSince: null, spentMs: sec.spentMs + (sec.remainingMs - left) });
}

// 시계를 본다. 0이 됐으면 그 영역을 닫는다(확인 창이 떠 있어도 같다).
export function tick(state, now) {
  if (state.mode !== 'real' || state.stage !== 'section') return { state, expired: false, warn: false, left: null };
  const id = currentSection(state), sec = state.sections[id];
  const left = remainingMs(sec, now);
  if (left > 0) return { state, expired: false, warn: left <= WARN_MS, left };
  return { state: closeSection(state, now, 'time'), expired: true, warn: true, left: 0 };
}

function closeSection(state, now, by) {
  const id = currentSection(state);
  let next = pauseClock(state, now);
  next = patchSection(next, id, { closed: true, closedBy: by, remainingMs: by === 'time' ? 0 : next.sections[id].remainingMs });
  if (id === 'listening' && next.broadcast) next = { ...next, broadcast: dropPos({ ...next.broadcast, phase: 'done' }) };
  return { ...next, stage: 'closed' };
}

// 제출은 두 번 눌려도 한 번만 된다: 이미 닫힌 영역이면 그대로 돌려준다.
export function submitSection(state, now) {
  if (state.mode !== 'real' || state.stage !== 'section') return state;
  const sec = state.sections[currentSection(state)];
  if (sec.closed) return state;
  // 시간이 이미 다 됐으면 제출 단추를 눌렀어도 시간 끝으로 닫는다.
  return closeSection(state, now, remainingMs(sec, now) <= 0 ? 'time' : 'submit');
}

// 영역을 닫은 까닭의 글 열쇠. 영역 끝 화면과 낭독이 같은 값을 쓴다.
export const closedKey = state => (state.sections[currentSection(state)].closedBy === 'time' ? 'closed.time' : 'closed.submit');

// 닫힌 영역 다음으로: 다음 영역 준비 화면, TOPIK II는 쓰기 뒤 쉬는 화면, 끝이면 결과.
export function advance(state) {
  if (state.stage === 'guide') return { ...state, stage: 'ready' };
  if (state.stage === 'ready') return { ...state, stage: 'section' };
  if (state.stage === 'break') return { ...state, stage: 'ready', breakSkipped: false };
  if (state.stage !== 'closed') return state;
  const done = currentSection(state);
  if (state.current + 1 >= state.order.length) return { ...state, stage: 'result' };
  const next = { ...state, current: state.current + 1 };
  if (state.exam === 'topik-ii' && done === 'writing' && currentSection(next) === 'reading') return { ...next, stage: 'break' };
  return { ...next, stage: 'ready' };
}
export const skipBreak = state => (state.stage === 'break' ? { ...state, stage: 'ready', breakSkipped: true } : state);

// ── 답 ──
function locked(state, item, now = null) {
  if (state.mode === 'practice') return Boolean(state.revealed[item.id]);
  const sec = state.sections[item.section];
  if (!sec || sec.closed || state.stage !== 'section' || currentSection(state) !== item.section) return true;
  // 남은 시간이 0이면 시계 점검(250ms마다)이 영역을 닫기 전이라도 받지 않는다.
  return now != null && remainingMs(sec, now) <= 0;
}

export function choose(state, item, choice, now = null) {
  if (!isChoice(item) || !Number.isInteger(choice) || choice < 0 || choice > 3 || locked(state, item, now)) return state;
  const next = { ...state, answers: { ...state.answers, [item.id]: choice } };
  return state.mode === 'practice' ? { ...next, revealed: { ...next.revealed, [item.id]: true } } : next;
}

export function setWriting(state, item, patch, now = null) {
  if (isChoice(item) || locked(state, item, now)) return state;
  return { ...state, writing: { ...state.writing, [item.id]: { ...(state.writing[item.id] || {}), ...patch } } };
}

// 연습 쓰기: 「다 썼어요」나 「모범 답 먼저 보기」로 모범 답과 채점 영역을 연다.
export const reveal = (state, item) => ({ ...state, revealed: { ...state.revealed, [item.id]: true } });

const filled = value => String(value ?? '').trim() !== '';
export function isAnswered(state, item) {
  if (isChoice(item)) return Number.isInteger(state.answers[item.id]);
  const mine = state.writing[item.id] || {};
  // 51 · 52번은 빈칸을 모두 채워야 푼 문항이다. 하나만 채우면 안 푼 문항으로 남아 제출 전에 그 문항으로 안내한다.
  if (Array.isArray(item.blanks) && item.blanks.length) return item.blanks.every(blank => filled(mine[blank.id]));
  return Object.values(mine).some(filled);
}

export function unanswered(state, form, section) {
  return itemsOf(form, section).filter(item => !isAnswered(state, item)).map(item => item.number);
}

// 지금 번호 다음의 안 푼 문항(끝까지 없으면 처음부터 다시 찾는다).
export function nextUnanswered(state, form, section, fromNumber = 0) {
  const left = unanswered(state, form, section);
  if (!left.length) return null;
  return left.find(number => number > fromNumber) ?? left[0];
}

export const setFocus = (state, section, number) => ({ ...state, focus: { ...state.focus, [section]: number } });

// ── 채점 ──
export function scoreSection(form, state, section) {
  const items = itemsOf(form, section).filter(item => isChoice(item));
  let points = 0, max = 0, correct = 0, answered = 0;
  const wrong = [], missed = [];
  for (const item of items) {
    max += item.points;
    const mine = state.answers[item.id];
    if (!Number.isInteger(mine)) { missed.push(item.id); continue; }
    answered += 1;
    if (mine === item.answer) { correct += 1; points += item.points; } else wrong.push(item.id);
  }
  return { section, points, max, correct, answered, total: items.length, wrong, missed };
}

// 자동으로 매기는 영역: 쓰기와 건너뛴 듣기는 뺀다. 점수 카드와 결과 머리글이 같은 목록을 쓴다.
export const scoredSections = state => state.order.filter(id => id !== 'writing' && state.sections[id].closedBy !== 'skip');

// 결과 머리글의 글 열쇠(TOPIK I에는 쓰기가 없고, 한 영역만 풀거나 듣기를 건너뛸 수도 있다).
export function resultLeadKeys(state) {
  const scored = scoredSections(state).length, writing = state.order.includes('writing');
  if (!scored) return [writing ? 'result.leadWritingOnly' : 'result.leadNone'];
  if (scored > 1) return [writing ? 'result.lead' : 'result.leadBoth'];
  return writing ? ['result.leadOne', 'result.leadWriting'] : ['result.leadOne'];
}

// 능력 이름 꼬리(skillId 끝)로 묶는다. n은 푼 문항 수(못 푼 문항은 틀림에 넣지 않는다), m은 맞힌 수.
export function weakness(form, state, section, { minItems = 3 } = {}) {
  const items = itemsOf(form, section).filter(item => isChoice(item));
  const bySkill = new Map();
  for (const item of items) {
    const skill = item.skillId.split('.').pop();
    const row = bySkill.get(skill) || { skill, total: 0, answered: 0, correct: 0, wrong: 0, missed: 0, firstNumber: item.number };
    row.total += 1;
    const mine = state.answers[item.id];
    if (!Number.isInteger(mine)) row.missed += 1;
    else { row.answered += 1; if (mine === item.answer) row.correct += 1; else row.wrong += 1; }
    bySkill.set(skill, row);
  }
  const rows = [...bySkill.values()].sort((a, b) => a.firstNumber - b.firstNumber);
  const compared = rows.filter(row => row.answered >= minItems);
  const rate = row => row.correct / row.answered;
  const ranked = [...compared].sort((a, b) => rate(a) - rate(b) || b.wrong - a.wrong || b.answered - a.answered || a.firstNumber - b.firstNumber);
  // 견줄 능력이 하나뿐이면 「가장 많이 놓친」이라고 부를 수 없다.
  const lowest = ranked.length >= 2 && rate(ranked[0]) < 1 ? rate(ranked[0]) : null;
  const weakest = lowest == null ? [] : ranked.filter(row => rate(row) === lowest).slice(0, 2).map(row => row.skill);
  return {
    rows: rows.map(row => ({ ...row, compared: row.answered >= minItems, weakest: weakest.includes(row.skill) })),
    weakest,
    // 견주지 못한 능력의 오답도 오답이다. 틀린 문항이 하나라도 있으면 「놓친 능력 없음」이 아니다.
    allCorrect: compared.length > 0 && rows.every(row => row.wrong === 0),
    nothingToCompare: compared.length < 2,
    missed: rows.reduce((sum, row) => sum + row.missed, 0),
  };
}

// 내가 고른 오답이 정답에서 무엇을 바꾼 보기였나 — 두 번 이상 나온 것만.
export function missedTraps(form, state, sections = null, { minCount = 2 } = {}) {
  const counts = new Map();
  for (const item of form.items) {
    if (!isChoice(item) || (sections && !sections.includes(item.section))) continue;
    const mine = state.answers[item.id];
    if (!Number.isInteger(mine) || mine === item.answer) continue;
    const code = item.traps?.[mine];
    if (code) counts.set(code, (counts.get(code) || 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= minCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([code, count]) => ({ code, count }));
}

// 오답 노트: 틀린 문항(번호 순)과 못 푼 문항을 따로.
export function wrongNotes(form, state, sections) {
  const wrong = [], missed = [];
  for (const section of sections) {
    for (const item of itemsOf(form, section)) {
      if (!isChoice(item)) continue;
      const mine = state.answers[item.id];
      if (!Number.isInteger(mine)) missed.push({ item, mine: null });
      else if (mine !== item.answer) wrong.push({ item, mine });
    }
  }
  return { wrong, missed };
}

// ── 쓰기 스스로 매기기 ──
// 51 · 52: 빈칸마다 0 또는 5. 53 · 54: 영역마다 네 단계(0이 가장 높음), 단계 점수는 영역 점수의 1 · 0.7 · 0.4 · 0.1 배를 반올림.
export const LEVEL_RATE = Object.freeze([1, 0.7, 0.4, 0.1]);
export const levelPoints = (points, level) => Math.round(points * LEVEL_RATE[level]);

export function writingSelfScore(form, state) {
  const items = itemsOf(form, 'writing');
  const has = value => String(value ?? '').trim() !== '';
  const ok = level => Number.isInteger(level) && level >= 0 && level <= 3;
  const mark = value => value === 5 || value === 0;
  // points: 다 매긴 문항의 합(결과 화면). running: 고른 만큼의 합(매기는 화면). 비워 둔 빈칸 · 쓰지 않은 글은 매길 것 없이 0점이다.
  let points = 0, scored = 0, running = 0, started = 0;
  for (const item of items) {
    const mine = state.selfScore[item.id] || {};
    const written = state.writing[item.id] || {};
    if (item.number <= 52) {
      const keys = (item.blanks || []).map(blank => blank.id);
      const values = keys.map(key => (has(written[key]) ? mine[key] : 0));
      const done = values.filter(mark);
      running += done.reduce((sum, value) => sum + value, 0);
      if (keys.some(key => has(written[key]) && mark(mine[key]))) started += 1;
      if (!keys.length || done.length < keys.length) continue;
      points += done.reduce((sum, value) => sum + value, 0);
    } else if (has(written.text)) {
      const levels = item.rubric.map((area, i) => mine[i]);
      running += item.rubric.reduce((sum, area, i) => sum + (ok(levels[i]) ? levelPoints(area.points, levels[i]) : 0), 0);
      if (levels.some(ok)) started += 1;
      if (!levels.every(ok)) continue;
      points += item.rubric.reduce((sum, area, i) => sum + levelPoints(area.points, levels[i]), 0);
    }
    scored += 1;
  }
  return { points, running, started, max: items.reduce((sum, item) => sum + item.points, 0), scored, total: items.length };
}

export function setSelfScore(state, item, patch) {
  return { ...state, selfScore: { ...state.selfScore, [item.id]: { ...(state.selfScore[item.id] || {}), ...patch } } };
}

// ── 듣기 방송(실전) ──
// 소리 단위: 세트는 세트 소리 하나(문항 여럿), 나머지는 문항 하나. 횟수는 문항의 plays.
export function broadcastPlan(form) {
  const plan = [];
  for (const group of groupsOf(itemsOf(form, 'listening'))) {
    const first = group.items[0];
    plan.push({ id: group.id, file: first.audio?.file ?? null, ready: first.audio?.status === 'ready', plays: first.plays ?? first.audio?.plays ?? 1, numbers: group.items.map(item => item.number), seconds: first.audio?.seconds ?? null });
  }
  return plan;
}
export const broadcastReady = plan => plan.length > 0 && plan.every(unit => unit.ready && unit.file);

// 사건: start · ended · error · gapDone · timeUp. 돌려주는 상태의 phase가 화면이 할 일을 말한다.
//   playing(idx의 소리를 play번째로 처음부터 튼다) · replayGap · answerGap(gapLeftMs만큼 기다린다) · done.
// 앱 안 모드는 지금 소리를 어디까지 틀었는지(pos, 초)를 함께 적는다. 차례가 바뀌는 모든 길에서 pos를 지운다(웹 저장본에는 pos가 없다).
export function broadcastStep(b, plan, event) {
  const next = stepOf(b, plan, event);
  return next === b ? b : dropPos(next);
}
function stepOf(b, plan, event) {
  if (!b || b.phase === 'done') return b;
  if (event === 'timeUp') return { ...b, phase: 'done' };
  const unit = plan[b.idx];
  if (event === 'start') return b.phase === 'idle' ? { ...b, phase: 'playing', play: 0, retried: false } : b;
  if (event === 'error') {
    if (b.phase !== 'playing') return b;
    if (!b.retried) return { ...b, retried: true, restart: (b.restart || 0) + 1 }; // 같은 회차를 처음부터 한 번만 다시(횟수를 깎지 않는다)
    event = 'ended'; // 다시 틀어도 끊기면 이 회차는 들려준 것으로 치고 넘어간다
  }
  if (event === 'ended' && b.phase === 'playing') {
    if (b.play + 1 < unit.plays) return { ...b, phase: 'replayGap', gapLeftMs: REPLAY_GAP_MS };
    return { ...b, phase: 'answerGap', gapLeftMs: ANSWER_GAP_MS * unit.numbers.length };
  }
  if (event === 'gapDone') {
    if (b.phase === 'replayGap') return { ...b, phase: 'playing', play: b.play + 1, retried: false, gapLeftMs: 0 };
    if (b.phase === 'answerGap') {
      if (b.idx + 1 >= plan.length) return { ...b, phase: 'done', gapLeftMs: 0 };
      return { ...b, idx: b.idx + 1, play: 0, phase: 'playing', retried: false, gapLeftMs: 0 };
    }
  }
  return b;
}

// 방송 위치(앱 안 모드): 같은 차례 안에서는 앞으로만 간다. 들은 횟수(play)는 건드리지 않는다. 0.1초로 끊어 적는다.
export function notePos(b, seconds) {
  if (!b || b.phase !== 'playing' || !Number.isFinite(seconds) || seconds <= 0) return b;
  const pos = Math.floor(seconds * 10) / 10;
  return pos > (b.pos ?? 0) ? { ...b, pos } : b;
}
const dropPos = b => {
  if (!b || !Object.hasOwn(b, 'pos')) return b;
  const { pos, ...rest } = b;
  return rest;
};

// 시험장의 한 박자: 영역 시계를 먼저 보고 방송의 쉼을 줄인다. 시간이 다 됐으면 시계가 방송도 끝내므로, 쉼과 함께 끝나도 새 소리를 틀지 않는다.
// gapMark는 쉼을 마지막으로 줄인 때. 돌려주는 step은 화면이 할 일이다: play(다음 소리를 튼다) · done(방송이 끝났다) · null.
export function roomTick(state, plan, now, gapMark = now) {
  const clock = tick(state, now);
  const b = clock.state.broadcast;
  if (b?.phase !== 'replayGap' && b?.phase !== 'answerGap') return { ...clock, step: null };
  const gapLeftMs = b.gapLeftMs - Math.max(0, now - gapMark);
  if (gapLeftMs > 0) return { ...clock, state: { ...state, broadcast: { ...b, gapLeftMs } }, step: null };
  const next = broadcastStep(b, plan, 'gapDone');
  return { ...clock, state: followBroadcast({ ...state, broadcast: next }, plan), step: next.phase === 'playing' ? 'play' : 'done' };
}

// 영역 안에 방송이 다 들어가는지: (소리 길이 × 횟수 + 다시 틀기 전 쉼 + 답할 틈)의 합.
export function broadcastMs(plan) {
  return plan.reduce((sum, unit) => sum + (unit.seconds ?? 0) * 1000 * unit.plays + REPLAY_GAP_MS * (unit.plays - 1) + ANSWER_GAP_MS * unit.numbers.length, 0);
}

// 지금 문항은 새 묶음이 시작될 때만 그 묶음으로 옮긴다. 다시 들려주거나 멈췄다 이을 때도 옮기면 학생이 보던 문항이 바뀌어 숫자 키가 앞 문항의 답을 덮는다.
function followBroadcast(state, plan) {
  const b = state.broadcast, { numbers } = plan[b.idx];
  return b.phase !== 'playing' || b.play > 0 || numbers.includes(state.focus.listening) ? state : setFocus(state, 'listening', numbers[0]);
}

// ── 저장 ──
// 저장하는 값에는 흐르는 시계가 없다(pauseClock을 거친다). 페이지를 다시 열면 시계는 멈춘 채로 시작한다.
export function serialize(state, now) {
  return JSON.stringify({ ...pauseClock(state, now), savedAt: null });
}

const isObject = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const isAmount = x => Number.isFinite(x) && x >= 0;
const isIndex = (x, length) => Number.isInteger(x) && x >= 0 && x < length;

// 저장본이 이 시험지에서 그대로 움직이는 꼴인가: 영역 차례와 지금 영역, 시계, 답 칸, 방송 자리.
function usable(value, form) {
  const { mode, scope, order, current, stage, sections, broadcast } = value;
  const known = SECTION_ORDER[form.exam];
  const wanted = scope === 'all' ? known : known.filter(id => id === scope);
  if (!Array.isArray(order) || order.length !== wanted.length || !order.every((id, i) => id === wanted[i]) || !isIndex(current, order.length)) return false;
  if (!isObject(sections) || !order.every(id => isObject(sections[id]) && isAmount(sections[id].remainingMs) && isAmount(sections[id].spentMs))) return false;
  if (![value.answers, value.writing, value.revealed, value.selfScore, value.focus].every(isObject)) return false;
  if (![...Object.values(value.writing), ...Object.values(value.selfScore)].every(isObject)) return false;
  if (mode === 'practice') return stage === 'section';
  if (mode !== 'real' || !['guide', 'ready', 'section', 'closed', 'break', 'result'].includes(stage)) return false;
  // 닫힌 영역은 영역 끝 화면과 결과에서만 지금 영역이다. 시험장이 닫힌 영역을 가리키면 시계가 흐르지 않아 나갈 수 없다.
  if (Boolean(sections[order[current]].closed) !== (stage === 'closed' || stage === 'result')) return false;
  if (!order.includes('listening')) return true;
  const plan = broadcastPlan(form);
  return isObject(broadcast) && isIndex(broadcast.idx, plan.length) && isIndex(broadcast.play, plan[broadcast.idx].plays)
    && ['idle', 'playing', 'replayGap', 'answerGap', 'done'].includes(broadcast.phase) && isAmount(broadcast.gapLeftMs)
    && (broadcast.pos === undefined || isAmount(broadcast.pos)); // 방송 위치는 앱 안 모드만 적는다(웹 저장본에는 없다)
}

export function restore(raw, form) {
  if (raw == null) return { state: null, notice: null };
  let value;
  try { value = JSON.parse(raw); } catch { return { state: null, notice: 'broken' }; }
  if (!isObject(value) || value.v !== 1) return { state: null, notice: 'broken' };
  if (value.exam !== form.exam) return { state: null, notice: null };
  if (value.formHash !== form.formHash) return { state: null, notice: 'mismatch' };
  if (!usable(value, form)) return { state: null, notice: 'broken' };
  for (const id of value.order) value.sections[id].runningSince = null;
  if (!isIndex(value.practiceAt, Infinity)) value.practiceAt = 0;
  return { state: value, notice: null };
}

// 저장 열쇠 이름. 실전과 연습은 따로 남긴다. 연습을 시작해도 풀던 실전 답안은 그대로다.
// 웹 시험장은 이 이름을 쓴다. 앱 안 모드는 부모가 준 열쇠 머리로 지은 이름을 넘기므로 손님이 웹에서 풀던 기록과 섞이지 않는다.
export const webNames = Object.freeze({
  record: (exam, mode = 'real') => `${STORAGE_KEY}.${exam}${mode === 'practice' ? '.practice' : ''}`,
  owner: exam => `${STORAGE_KEY}.${exam}.owner`,
  left: exam => `${STORAGE_KEY}.${exam}.left`,
  lock: exam => `${STORAGE_KEY}.${exam}`,
});

// 기록장: 이 창이 마지막으로 읽거나 적은 저장본을 기억한다. 그사이 다른 창이 바꾼 기록은 덮어쓰지도 지우지도 않는다.
export function recordBook(storage, names = webNames) {
  const keyOf = names.record, ownerKey = names.owner;
  const seen = new Map();
  const note = (key, raw) => { seen.set(key, raw); return raw; };
  const same = (exam, mode) => {
    const raw = storage.getItem(keyOf(exam, mode));
    if (raw === (seen.get(keyOf(exam, mode)) ?? null)) return true;
    // 주인 표시까지 없으면 사이트 자료를 통째로 지운 것이다. 다른 창이 고친 기록이 아니므로 이어서 적는다.
    return raw === null && storage.getItem(ownerKey(exam)) === null;
  };
  // 답을 하나도 적지 않은 풀던 기록이나 읽을 수 없는 기록: 지워도 잃을 것이 없다. 끝낸 결과는 답이 비었어도 지키는 기록이다.
  const blank = raw => {
    try { const value = JSON.parse(raw); return value?.stage !== 'result' && !Object.keys({ ...value?.answers, ...value?.writing }).length; } catch { return true; }
  };
  const book = {
    // 첫 화면이 보여 줄 기록: null(없음) · open(풀던 것) · result(끝낸 결과).
    peek(exam, mode) {
      try {
        const value = JSON.parse(note(keyOf(exam, mode), storage.getItem(keyOf(exam, mode))));
        if (value?.v !== 1 || value.exam !== exam || value.mode !== mode) return null;
        return value.stage === 'result' ? 'result' : 'open';
      } catch { return null; }
    },
    // 저장본 글을 그대로 읽는다(앱 안 모드는 판과 지문을 먼저 본다). 읽은 글을 기억하므로 이어서 적거나 지울 수 있다.
    raw(exam, mode) {
      try { return note(keyOf(exam, mode), storage.getItem(keyOf(exam, mode))); } catch { return null; }
    },
    // 저장본을 읽기만 한다. 시험지가 바뀌었거나(mismatch) 깨진 기록(broken)이어도 지우지 않는다.
    read(form, mode) {
      let raw;
      try { raw = note(keyOf(form.exam, mode), storage.getItem(keyOf(form.exam, mode))); } catch { return { state: null, notice: 'blocked' }; }
      const found = restore(raw, form);
      return found.state && found.state.mode !== mode ? { state: null, notice: 'broken' } : found;
    },
    // 저장본을 연다. 시험지가 바뀌었거나(mismatch) 깨진 기록(broken)은 지운다.
    load(form, mode) {
      const found = book.read(form, mode);
      if (found.notice && found.notice !== 'blocked') book.remove(form.exam, mode);
      return found;
    },
    // 마지막으로 읽거나 적은 글이 저장소에 그대로 남았는지 되읽어 본다. 적은 바로 뒤에 불러 방금 적은 것이 남았는지 본다(그사이 raw · read를 부르지 않는다).
    kept(exam, mode) {
      try {
        const key = keyOf(exam, mode), raw = storage.getItem(key);
        return raw !== null && raw === seen.get(key);
      } catch { return false; }
    },
    // saved · changed(다른 창이 바꿔서 적지 않았다) · blocked(저장소가 거절했다)
    save(state, now) {
      try {
        if (!same(state.exam, state.mode)) return 'changed';
        const raw = serialize(state, now);
        storage.setItem(keyOf(state.exam, state.mode), raw);
        note(keyOf(state.exam, state.mode), raw);
        return 'saved';
      } catch { return 'blocked'; }
    },
    // 화면이 보여 준 기록 그대로이거나 답 없는 풀던 기록일 때만 지운다. 그사이 다른 창에서 답을 적었거나 시험을 끝냈으면 false.
    remove(exam, mode) {
      const key = keyOf(exam, mode);
      try {
        if (!blank(storage.getItem(key)) && !same(exam, mode)) return false;
        storage.removeItem(key);
        note(key, null);
      } catch { /* 저장소가 막혀 있다 */ }
      return true;
    },
  };
  return book;
}

// ── 창 자리 ──
// 한 시험은 한 번에 한 창에서만 푼다. 나중에 연 창이 주인이 되고, 앞 창은 마지막 답까지 저장한 뒤 멈춘다.
// 여는 창은 주인 칸(owner)에 자기 표를 적고 잠금(Web Locks)을 기다린다. 앞 창은 그 표를 보면 저장하고 멈춘 다음 비킴 칸(left)에
// 그 표를 옮겨 적고 잠금을 놓는다. 저장소에 적은 것은 다른 창에 조금 늦게 보일 수 있어서, 새 창은 비킴 칸까지 보고 저장본을 읽는다.
// 얼어 있어 대답이 없는 창의 잠금은 빼앗는다. 잠금이 없는 브라우저는 잠깐 기다린 뒤에도 주인 칸이 자기 표일 때만 주인이 된다.
// 늦게 들은 창은 마지막 답을 저장하지 않는다. 새 창이 기다리기를 그치고 이미 저장본을 읽었을 수 있다(표 끝에 부른 시각이 있다).
// 잠금을 쥔 창은 새 창이 잠금을 기다리는 동안(waitMs)이면 늦게 들어도 저장한다. 그동안 새 창은 저장본을 읽지 못한다.
// onLeave(시험, { last }): 이 창이 자리를 잃었다. last면 새 주인이 읽기 전이라 마지막 답을 저장할 수 있다.
export function createSeat({ tab, storage, locks = null, onLeave = () => {}, waitMs = 600, settleMs = 300, now = Date.now, names = webNames }) {
  // 저장소를 못 쓰는 창은 다른 창과 기록을 나누지 않으므로 늘 제 자리다.
  if (!storage) return { take: async () => true, keep: () => true, heard() {}, leave() {} };
  const ownerKey = names.owner, leftKey = names.left;
  let seat = null, count = 0;
  const rest = ms => new Promise(done => { setTimeout(done, ms); });
  const read = key => { try { return storage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { storage.setItem(key, value); return true; } catch { return false; } };
  // 다른 창이 이 시험을 열었나. 주인 칸이 비었으면(사이트 자료를 지움) 아니고, 표를 못 적은 창은 잠금만 믿는다.
  const called = me => me.marked && ![null, me.ticket].includes(read(ownerKey(me.exam)));

  function quit(me, last = null) {
    if (me.over) return;
    me.over = true;
    if (seat === me) seat = null;
    me.stop?.();
    if (me.held && last !== null) onLeave(me.exam, { last });
    if (me.held && last) write(leftKey(me.exam), read(ownerKey(me.exam)));
    me.free?.();
  }
  // 마지막 답을 적어도 되는 기한: 잠금을 쥐었으면 새 창이 잠금을 기다리는 동안, 잠금 없이 비킴 칸으로 넘기면 새 창이 비킴 칸을 보는 동안.
  // 새 창이 기다리기를 그치기 전에 적은 것이 보이도록 어느 쪽이든 settleMs의 절반을 남긴다.
  const heard = () => {
    if (!seat || !called(seat)) return;
    const late = now() - Number(read(ownerKey(seat.exam))?.split('.').at(-1));
    quit(seat, late < (seat.free ? waitMs : settleMs) - settleMs / 2);
  };
  // 적거나 지우기 직전에 묻는다. 다른 창이 이미 열었으면 여기서 바로 넘긴다.
  const keep = exam => { heard(); return Boolean(seat?.held) && seat.exam === exam; };

  // 잠금을 쥔다. 비어 있었거나 빼앗았으면 true, 앞 창이 비켜 줬으면 false(그 창이 적은 것이 보일 때까지 기다린다).
  async function lockIn(me) {
    const hold = options => new Promise((granted, failed) => {
      locks.request(names.lock(me.exam), options, lock => {
        if (!lock || me.over) { granted(false); return null; }
        return new Promise(free => { me.free = free; granted(true); });
      }).catch(error => (me.free ? quit(me, false) : failed(error)));
    });
    if (await hold({ ifAvailable: true }) || me.over) return true;
    const ask = new AbortController();
    const timer = setTimeout(() => ask.abort(), waitMs);
    me.stop = () => ask.abort();
    try { await hold({ signal: ask.signal }); return false; } catch { /* 앞 창이 대답하지 않는다 */ } finally { clearTimeout(timer); }
    return !me.over && !called(me) && hold({ steal: true });
  }

  async function take(exam) {
    if (keep(exam)) return true;
    if (seat) quit(seat);
    const me = { exam, ticket: `${tab}.${count += 1}.${now()}`, marked: false, held: false, over: false, stop: null, free: null };
    seat = me;
    me.marked = write(ownerKey(exam), me.ticket);
    let ready = false;
    if (locks) { try { ready = await lockIn(me); } catch { /* 잠금을 쓸 수 없는 브라우저 */ } }
    for (let waited = 0; !ready && !me.over && waited < settleMs; waited += 20) { await rest(20); ready = read(leftKey(exam)) === me.ticket; }
    if (called(me)) quit(me);
    me.held = !me.over;
    return me.held;
  }
  return { take, keep, heard, leave() { if (seat) quit(seat); } };
}

// ── 단축키 ──
// 1~4 고르기, ← → 문항 옮기기. 입력 칸에 초점이 있거나 한글을 조합하는 중이면 꺼진다.
export function shortcut(event) {
  if (!event || event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return null;
  const target = event.target || {};
  const tag = String(target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return null;
  if (/^[1-4]$/.test(event.key)) return { type: 'choose', choice: Number(event.key) - 1 };
  if (event.key === 'ArrowLeft') return { type: 'move', by: -1 };
  if (event.key === 'ArrowRight') return { type: 'move', by: 1 };
  return null;
}

// ── 밑줄 표식 ──
// 지문의 ⟦…⟧을 조각으로 나눈다. 화면은 underline 조각만 <u>로 만든다(innerHTML을 쓰지 않는다).
export function underlineParts(text) {
  const parts = [];
  const re = /⟦([^⟧]*)⟧/gu;
  let last = 0, match;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), underline: false });
    parts.push({ text: match[1], underline: true });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ text: text.slice(last), underline: false });
  return parts;
}

export const mmss = ms => {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
