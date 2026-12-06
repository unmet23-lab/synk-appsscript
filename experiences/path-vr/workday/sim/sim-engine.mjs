// 가치 경영 체험의 진행 엔진. DOM과 Three.js 없이 돌아가는 순수 ES 모듈이라 시험과 화면, VR 보드가 같은 동작을 쓴다.
// 한 판은 4막이고, 막마다 실무 확인 한 턴과 가치 딜레마 한 턴을 지난 뒤 다음 층으로 오른다.
import { FORBIDDEN_RECORD_WORDS, stripContacts } from './sim-schema.mjs';

export const PHASES = Object.freeze(['intro', 'task', 'task-result', 'dilemma', 'dilemma-result', 'recovery', 'recovery-result', 'promote', 'summary']);
export const SELF_LIMITS = Object.freeze({ name: 40, hard: 160, pledge: 160 });

const clamp = (value) => Math.max(0, Math.min(100, Math.round(value)));

/** 거울 규칙. 직종과 무관하게 최종 지표와 고른 태도 횟수만으로 정한다(설계 5-1절). */
export function mirrorRule(metricValues, counts) {
  const values = Array.isArray(metricValues) ? metricValues : Object.values(metricValues || {});
  const value = counts?.value || 0, shortcut = counts?.shortcut || 0, overreach = counts?.overreach || 0;
  if (values.length && values.every((amount) => amount >= 60) && value >= 2) return 'balanced';
  if (value >= 3 || (value >= shortcut && value >= overreach)) return 'value-guardian';
  if (shortcut > value && shortcut >= overreach) return 'speed-pragmatist';
  if (overreach > value && overreach > shortcut) return 'empathy-overreach';
  return 'balanced';
}

export function resolveMirrorProfile(state, job) {
  const rule = mirrorRule(job.metrics.map((metric) => state.metrics[metric.id]), state.stanceCounts);
  return job.mirrorProfiles.find((profile) => profile.rule === rule) || null;
}

export function createSimSession(job, { now = () => Date.now() } = {}) {
  const listeners = new Set();
  const metricIds = job.metrics.map((metric) => metric.id);
  const rule = job.recovery;
  let state;

  const fresh = () => ({
    jobId: job.jobId,
    phase: 'intro',
    actIndex: 0,
    floor: 1,
    metrics: Object.fromEntries(job.metrics.map((metric) => [metric.id, clamp(metric.start)])),
    deltas: Object.fromEntries(metricIds.map((id) => [id, 0])),
    stanceCounts: { value: 0, shortcut: 0, overreach: 0 },
    recoveryCountTotal: 0,
    recoveryUsedInAct: 0,
    recoveryPending: null,
    recoveryMetric: null,
    resumeTo: null,
    taskRetried: false,
    disabledTaskOptions: [],
    last: null,
    history: [],
    startedAt: null,
    finishedAt: null,
    elapsedMinutes: 0,
  });
  state = fresh();

  const emit = () => { for (const listener of listeners) listener(state); };
  const act = () => job.acts[state.actIndex];

  function apply(delta = {}, focus = null) {
    const change = Object.fromEntries(metricIds.map((id) => [id, 0]));
    for (const [key, amount] of Object.entries(delta)) {
      const id = key === 'focus' ? focus : key;
      if (!metricIds.includes(id)) continue;
      const before = state.metrics[id];
      state.metrics[id] = clamp(before + amount);
      change[id] += state.metrics[id] - before;
    }
    state.deltas = change;
  }

  /** 턴 결과를 적용한 직후에 부른다. 25 미만인 지표 가운데 가장 낮은 하나(같으면 앞 순서)로 한 번만 수습을 건다. */
  function checkRecovery() {
    if (state.recoveryPending) return;
    if (state.recoveryUsedInAct >= rule.maxPerAct || state.recoveryCountTotal >= rule.maxPerRun) return;
    let low = null;
    for (const id of metricIds) if (state.metrics[id] < rule.triggerBelow && (low === null || state.metrics[id] < state.metrics[low])) low = id;
    if (low) state.recoveryPending = low;
  }

  const minutes = () => (state.startedAt === null ? 0 : Math.max(1, Math.round(((state.finishedAt ?? now()) - state.startedAt) / 60000)));
  const done = (result) => { if (result) emit(); return result; };

  const session = {
    job,
    get state() { return state; },
    act,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },

    start() {
      if (state.phase !== 'intro') return false;
      state.phase = 'task';
      state.startedAt = now();
      return done(true);
    },

    chooseTask(optionId) {
      if (state.phase !== 'task') return false;
      const task = act().task, option = task.options.find((item) => item.id === optionId);
      if (!option || state.disabledTaskOptions.includes(optionId)) return false;
      apply(option.delta);
      state.last = { kind: 'task', option };
      const existing = state.history.find((row) => row.kind === 'task' && row.actIndex === state.actIndex);
      if (existing) { existing.optionId = option.id; existing.correct = option.correct; existing.tries += 1; }
      else state.history.push({ kind: 'task', actIndex: state.actIndex, taskId: task.id, recordLabel: task.recordLabel, optionId: option.id, correct: option.correct, tries: 1 });
      state.phase = 'task-result';
      checkRecovery();
      return done(true);
    },

    /** 틀린 실무를 막마다 한 번 다시 고를 수 있다. 앞서 고른 틀린 답은 닫힌다. */
    retryTask() {
      if (state.phase !== 'task-result' || state.last?.option?.correct !== false || state.taskRetried) return false;
      state.taskRetried = true;
      // 틀린 답 때문에 걸어 둔 수습은 비운다. 다시 고른 뒤에도 25 아래면 chooseTask()가 다시 건다.
      state.recoveryPending = null;
      state.disabledTaskOptions = [...state.disabledTaskOptions, state.last.option.id];
      state.phase = 'task';
      return done(true);
    },

    chooseDilemma(optionId) {
      if (state.phase !== 'dilemma') return false;
      const dilemma = act().dilemma, option = dilemma.options.find((item) => item.id === optionId);
      if (!option) return false;
      apply(option.delta);
      state.stanceCounts[option.stance] += 1;
      state.last = { kind: 'dilemma', option };
      state.history.push({ kind: 'dilemma', actIndex: state.actIndex, dilemmaId: dilemma.id, recordLabel: dilemma.recordLabel, optionId: option.id, optionLabel: option.label, stance: option.stance, consequenceTag: option.consequenceTag, customerImpact: option.customerImpact, growthNote: option.growthNote, nextNote: option.nextNote || '' });
      state.phase = 'dilemma-result';
      if (state.actIndex === job.acts.length - 1) state.finishedAt = now();
      checkRecovery();
      return done(true);
    },

    chooseRecovery(optionId) {
      if (state.phase !== 'recovery') return false;
      const option = rule.options.find((item) => item.id === optionId);
      if (!option) return false;
      apply(option.delta, state.recoveryMetric);
      state.recoveryUsedInAct += 1;
      state.recoveryCountTotal += 1;
      state.last = { kind: 'recovery', option, metric: state.recoveryMetric };
      state.history.push({ kind: 'recovery', actIndex: state.actIndex, metric: state.recoveryMetric, optionId: option.id, optionLabel: option.label });
      state.phase = 'recovery-result';
      return done(true);
    },

    /** 결과 카드에서 다음으로 넘어간다. 수습이 걸려 있으면 먼저 수습으로 간다. */
    next() {
      const after = () => (state.actIndex < job.acts.length - 1 ? 'promote' : 'summary');
      switch (state.phase) {
        case 'task-result':
        case 'dilemma-result': {
          const resume = state.phase === 'task-result' ? 'dilemma' : after();
          if (state.recoveryPending) {
            state.recoveryMetric = state.recoveryPending;
            state.recoveryPending = null;
            state.resumeTo = resume;
            state.phase = 'recovery';
          } else state.phase = resume;
          break;
        }
        case 'recovery-result':
          state.phase = state.resumeTo || after();
          state.resumeTo = null;
          break;
        case 'promote':
          state.actIndex += 1;
          state.floor = state.actIndex + 1;
          state.recoveryUsedInAct = 0;
          state.taskRetried = false;
          state.disabledTaskOptions = [];
          state.deltas = Object.fromEntries(metricIds.map((id) => [id, 0]));
          state.phase = 'task';
          break;
        default:
          return false;
      }
      if (state.phase === 'summary') state.elapsedMinutes = minutes();
      return done(true);
    },

    reset() { state = fresh(); emit(); return true; },
    /** 같은 탭에서 새로 고침했을 때 sessionStorage에 둔 진행을 되살린다. 꼴이 맞지 않으면 처음부터 시작한다. */
    restore(saved) {
      if (!saved || saved.jobId !== job.jobId || !PHASES.includes(saved.phase) || !Number.isInteger(saved.actIndex) || saved.actIndex < 0 || saved.actIndex >= job.acts.length) return false;
      const base = fresh();
      if (!saved.metrics || metricIds.some((id) => !Number.isFinite(saved.metrics[id]))) return false;
      // 깨졌거나 손댄 저장본은 되살리지 않는다: 수습할 지표가 없거나, 마지막 막에서 다음 층으로 오르려 하면 처음부터 시작한다.
      if (saved.phase === 'recovery' && !metricIds.includes(saved.recoveryMetric)) return false;
      if (saved.phase === 'promote' && saved.actIndex >= job.acts.length - 1) return false;
      const count = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
      const counts = saved.stanceCounts && typeof saved.stanceCounts === 'object' ? saved.stanceCounts : {};
      state = {
        ...base,
        ...saved,
        floor: saved.actIndex + 1,
        metrics: Object.fromEntries(metricIds.map((id) => [id, clamp(saved.metrics[id])])),
        stanceCounts: { value: count(counts.value), shortcut: count(counts.shortcut), overreach: count(counts.overreach) },
        disabledTaskOptions: Array.isArray(saved.disabledTaskOptions) ? saved.disabledTaskOptions.filter((id) => typeof id === 'string') : [],
        history: Array.isArray(saved.history) ? saved.history.filter((item) => item && typeof item === 'object') : [],
        last: null,
      };
      if (['task-result', 'dilemma-result', 'recovery-result'].includes(state.phase)) {
        // 결과 카드는 고른 선택지를 다시 찾아야 보인다. 찾지 못하면 다음 단계로 넘긴다.
        const expectedKind = state.phase.slice(0, -'-result'.length);
        const row = [...state.history].reverse().find((item) => item.actIndex === state.actIndex && item.kind === expectedKind);
        const pools = { task: job.acts[state.actIndex].task.options, dilemma: job.acts[state.actIndex].dilemma.options, recovery: rule.options };
        const option = row ? pools[row.kind]?.find((item) => item.id === row.optionId) : null;
        if (option) state.last = { kind: row.kind, option, metric: row.metric || null };
        else return session.next() || true;
      }
      emit();
      return true;
    },
    elapsed: minutes,
    mirror() { return resolveMirrorProfile(state, job); },
    employerRecord(inputs = {}) { return buildEmployerRecord(state, job, inputs); },
  };
  return session;
}

// ---------- 고용주용 기록 한 장 ----------
// 지표 숫자, 변화량, 태도 거울은 싣지 않는다. 일어난 일(어디서, 언제, 몇 막, 얼마나, 무엇을 다뤘고 무엇을 골랐는지)과
// 본인이 적은 칸, 고지만 담는다.

/**
 * 본인이 적은 글은 그대로 두되, 길이를 자르고 연락처와 평가처럼 읽히는 낱말만 지운다.
 * 연락처와 금지 낱말은 검사기(sim-schema.mjs)와 같은 정규식으로 지운다. 하나를 지우면 앞뒤가 붙어 새 번호나 낱말이
 * 생길 수 있어(번호 가운데 금지 낱말을 끼워 넣거나 금지 낱말 안에 같은 낱말을 겹쳐 쓴 글) 결과가 더 바뀌지 않을 때까지 되풀이한다.
 */
export function cleanSelfText(value, limit) {
  let out = String(value ?? '').replace(/\s+/g, ' ').trim();
  let prev;
  do {
    prev = out;
    out = stripContacts(out);
    for (const word of FORBIDDEN_RECORD_WORDS) out = out.split(word).join('');
  } while (out !== prev);
  out = out.replace(/\s+/g, ' ').trim();
  return Array.from(out).slice(0, limit).join('');
}

export function formatRecordDate(date) {
  const match = typeof date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  if (match) return `${Number(match[1])}년 ${Number(match[2])}월 ${Number(match[3])}일`;
  const day = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${day.getFullYear()}년 ${day.getMonth() + 1}월 ${day.getDate()}일`;
}

export function buildEmployerRecord(state, job, { name = '', hard = '', pledge = '', date } = {}) {
  const actsTotal = job.acts.length;
  const dilemmas = state.history.filter((row) => row.kind === 'dilemma');
  const actsDone = new Set(dilemmas.map((row) => row.actIndex)).size;
  const tasks = state.history.filter((row) => row.kind === 'task').sort((a, b) => a.actIndex - b.actIndex).map((row) => row.recordLabel);
  const minutes = state.elapsedMinutes || (state.startedAt === null ? 0 : Math.max(1, Math.round(((state.finishedAt ?? Date.now()) - state.startedAt) / 60000)));
  return {
    kind: 'employer-record',
    heading: '현장 가치 경영 기록 한 장',
    workplace: job.title,
    role: job.role,
    date: formatRecordDate(date),
    acts: `${actsTotal}막 가운데 ${actsDone}막`,
    duration: minutes ? `약 ${minutes}분` : '시작 전',
    tasks: [...new Set(tasks)],
    dilemmas: dilemmas.sort((a, b) => a.actIndex - b.actIndex).map((row) => ({ situation: row.recordLabel, choice: row.optionLabel })),
    selfWritten: {
      label: '본인이 적음',
      name: cleanSelfText(name, SELF_LIMITS.name),
      hard: cleanSelfText(hard, SELF_LIMITS.hard),
      pledge: cleanSelfText(pledge, SELF_LIMITS.pledge),
    },
    notice: [job.disclaimer.notice1, job.disclaimer.notice2, job.disclaimer.reviewNote],
  };
}

export function employerRecordLines(record) {
  const self = record.selfWritten;
  return [
    record.heading,
    `일터: ${record.workplace} (${record.role})`,
    `체험한 날: ${record.date}`,
    `마친 막: ${record.acts}`,
    `걸린 시간: ${record.duration}`,
    '직접 다룬 현장 실무',
    ...record.tasks.map((label, index) => `${index + 1}. ${label}`),
    '마주한 가치 갈림길과 고른 말',
    ...record.dilemmas.map((row, index) => `${index + 1}. ${row.situation}: ${row.choice}`),
    `${self.label}`,
    `이름: ${self.name || '적지 않음'}`,
    `이 일에서 힘들 것 같은 점: ${self.hard || '적지 않음'}`,
    `나의 대비 다짐: ${self.pledge || '적지 않음'}`,
    ...record.notice,
  ];
}
