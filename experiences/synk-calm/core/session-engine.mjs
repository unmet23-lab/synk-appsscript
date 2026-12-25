// SYNK Calm 세션 셈: idle -> running <-> paused -> completed
// 시계의 주인이다. 숨은 시작할 때 손에서 읽은 지금 숨으로 지은 차례표(course.mjs)에서 온다.
// 스스로 되풀이하지 않는다. 화면이 그림을 그릴 때마다, 화면이 꺼져 있으면 1초에 한 번 tick()을 부른다.
import { DEFAULT_PROTOCOL_ID, PROTOCOLS, getCurrentNsdrGuide, getProtocol } from './protocols.mjs';
import { FIRST, at, fadeAt, plan, wholeBreaths } from './course.mjs';
import { dominantLayerOf, sanitizeMix } from './sound-engine.mjs';

export const SESSION_STATUS = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  COMPLETED: 'completed',
});

export const MIN_DURATION_SEC = 60;
export const MAX_DURATION_SEC = 7200;
const FROZEN_MS = 2000; // 소리의 시계가 한 번에 이만큼 넘게 뒤처졌으면 쪽이 얼어 있던 것이다

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const span = (b) => b.inn + b.out;

export function createSessionEngine({
  soundEngine = null,
  storage = null,
  now = () => globalThis.performance?.now?.() ?? Date.now(),
  byEar = false, // 소리의 시계와 견줘 쪽이 얼어 있던 시간을 가려낸다. 시계를 손으로 돌리는 시험에서는 끈다
  initialProtocolId = DEFAULT_PROTOCOL_ID,
} = {}) {
  let protocol = getProtocol(initialProtocolId) || PROTOCOLS[0];
  let durationSec = protocol.defaultDurationSec;
  let status = SESSION_STATUS.IDLE;
  let base = 0; // 지금 이어지는 토막이 시작할 때까지 지난 초. 이끌기 전의 짧은 기다림에는 0보다 작다
  let since = 0; // 그 토막이 시작한 때
  let course = null;
  let natural = null; // 손에서 읽은 지금 숨. 못 읽었으면 null
  let room = null;
  let lastResult = null;
  let nsdrEnabled = false;
  let destroyed = false;
  const listeners = new Set();

  const call = (obj, method, ...args) => {
    if (typeof obj?.[method] !== 'function') return undefined;
    try { return obj[method](...args); } catch (_) { return undefined; }
  };

  let mix = sanitizeMix(call(storage, 'getMix'));
  let kept = true; // 고른 소리가 이 기기에 남는지

  /**
   * 들리는 숨은 소리가 난 만큼만 흐른다. 소리를 끄고 눈으로 쉬는 숨은 벽시계대로 흐른다.
   * 휴대폰은 소리가 멎은 쪽을 통째로 얼린다. 잠금 화면에서 멈춘 지 몇 초 만에 얼고, 그 뒤에 누른 재생은 숨만 다시 흐르게 한 채 함께 언다.
   * 얼어 있던 동안에도 벽시계는 흘러, 그대로 세면 돌아왔을 때 숨이 몇 분 앞으로 뛴다. 통화가 소리를 막고 있을 때 이어 해도 마찬가지다
   */
  let last = null; // 지난번에 본 벽시계와 소리
  let lost = 0; // 소리가 서 있던 시간을 모두 더한 것
  const time = () => {
    const wall = now();
    const ear = soundEngine?.heard ?? null;
    if (last && ear) {
      const gone = wall - last.wall;
      // 그사이 소리가 서 있던 시간. 소리가 다시 났다는 알림이 늦게 와도 실제로 난 만큼은 센다
      const still = byEar ? Math.max(0, gone - (ear.at - last.at) * 1000) : last.on ? 0 : gone;
      if (!last.on || !ear.on || still > FROZEN_MS) lost += still;
    }
    last = ear && { ...ear, wall };
    return wall - lost;
  };
  const clock = () => base + (status === SESSION_STATUS.RUNNING ? (time() - since) / 1000 : 0);
  /** 이끄는 숨은 마지막 날숨이 끝나는 때에 닫는다. 고른 길이와 몇 초 다르다 */
  const total = () => course?.total ?? durationSec;

  function snapshot() {
    const clockSec = clock();
    const whole = total();
    const elapsedSec = clamp(clockSec, 0, whole);
    const remainingSec = whole - elapsedSec;
    const live = status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED;
    return {
      status,
      protocolId: protocol.id,
      protocol,
      room,
      durationSec: whole,
      chosenSec: durationSec,
      clockSec,
      elapsedSec,
      remainingSec,
      progress: elapsedSec / whole,
      course,
      breath: course ? at(course, elapsedSec) : null,
      fade: fadeAt(protocol.fades, remainingSec, whole),
      mix: { ...mix, layers: { ...mix.layers } },
      nsdrEnabled,
      nsdrGuide: live && nsdrEnabled && protocol.guided ? getCurrentNsdrGuide(elapsedSec) : null,
      lastResult: lastResult ? { ...lastResult } : null,
    };
  }

  function emit(state = snapshot()) {
    for (const fn of Array.from(listeners)) {
      try { fn(state); } catch (e) { globalThis.console?.error?.(e); } // 화면의 흠이 숨을 멈추지 않는다
    }
    return state;
  }

  function finish(whole) {
    const completedSec = clamp(clock(), 0, total());
    const done = wholeBreaths(course, completedSec);
    const from = natural ? { inn: natural.period * natural.share, out: natural.period * (1 - natural.share) } : course.list[0];
    const to = done.at(-1) || course.list[0];
    status = SESSION_STATUS.COMPLETED;
    base = completedSec;
    call(soundEngine, 'stop');
    const result = {
      protocolId: protocol.id,
      room,
      durationSec,
      completedSec,
      completed: whole,
      first: span(from),
      last: span(to),
      dominantLayer: dominantLayerOf(mix.layers),
    };
    const entry = call(storage, 'recordSession', result);
    lastResult = {
      ...result,
      id: entry?.id ?? null,
      recorded: Boolean(entry),
      rating: null,
      firstBreath: { inn: from.inn, out: from.out },
      lastBreath: { inn: to.inn, out: to.out },
    };
    return emit();
  }

  const api = {
    getState: snapshot,

    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** 장면을 고른다. 길이는 그 장면에서 지난번에 고른 것이 있으면 그것이다 */
    selectMode(id, seconds = null) {
      const next = getProtocol(id);
      if (!next || status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) return snapshot();
      protocol = next;
      durationSec = next.durationsSec.includes(seconds) ? seconds : next.defaultDurationSec;
      call(soundEngine, 'setMode', next);
      return emit();
    },

    setDuration(sec) {
      if (!isNum(sec) || status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) return snapshot();
      durationSec = clamp(Math.round(sec), MIN_DURATION_SEC, MAX_DURATION_SEC);
      return emit();
    },

    /**
     * 이끌기 시작한다. first는 손에서 읽은 지금 숨 { n, period, share }, wait은 첫 들숨까지 기다릴 초,
     * room은 지금 있는 방이다
     */
    start({ first = null, wait = 0, room: where = room } = {}) {
      if (destroyed || status === SESSION_STATUS.RUNNING) return snapshot();
      if (status === SESSION_STATUS.PAUSED) return api.resume();
      natural = first?.n ? { period: first.period, share: first.share } : null;
      course = plan(protocol.goal, natural || FIRST, durationSec);
      room = where;
      lastResult = null;
      base = -Math.max(0, wait);
      status = SESSION_STATUS.RUNNING;
      call(soundEngine, 'start', protocol, mix);
      since = time();
      return emit();
    },

    pause() {
      if (status !== SESSION_STATUS.RUNNING) return snapshot();
      base = clock();
      if (base >= total()) return finish(true); // 화면이 꺼져 1초에 한 번 세는 사이에 마지막 날숨이 끝났다
      status = SESSION_STATUS.PAUSED;
      call(soundEngine, 'pause');
      return emit();
    },

    resume() {
      if (status !== SESSION_STATUS.PAUSED) return snapshot();
      status = SESSION_STATUS.RUNNING;
      call(soundEngine, 'resume');
      since = time();
      return emit();
    },

    togglePause: () => (status === SESSION_STATUS.RUNNING ? api.pause() : api.resume()),

    /** 그만둔다. 온전한 숨을 한 번도 쉬지 않았으면 끝 화면 없이 처음으로 돌아간다 */
    stop() {
      if (status !== SESSION_STATUS.RUNNING && status !== SESSION_STATUS.PAUSED) return snapshot();
      const t = clock();
      return wholeBreaths(course, t).length ? finish(t >= total()) : api.reset();
    },

    reset() {
      if (status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) call(soundEngine, 'stop');
      status = SESSION_STATUS.IDLE;
      base = 0;
      course = null;
      lastResult = null;
      return emit();
    },

    /** 지금을 셈한다. 시간이 다 됐으면 끝낸다 */
    tick() {
      if (status !== SESSION_STATUS.RUNNING) return snapshot();
      if (clock() >= total()) return finish(true);
      const state = snapshot();
      call(soundEngine, 'updateBreath', { amount: state.breath.amount, progress: state.progress, fade: state.fade });
      return state;
    },

    setMix(partial) {
      mix = sanitizeMix(partial, (kept && call(storage, 'getMix')) || mix); // 다른 탭에서 그사이 고친 소리를 되돌리지 않는다
      kept = Boolean(call(storage, 'saveMix', mix));
      call(soundEngine, 'setMix', mix);
      return emit();
    },

    setNsdrEnabled(enabled) {
      nsdrEnabled = Boolean(enabled);
      return emit();
    },

    /** 끝 화면에서 고른 답. 기록된 숨에만 붙고, 저장된 답만 남는다 */
    rateLastSession(rating) {
      if (!lastResult?.recorded || !isNum(rating) || rating < 1 || rating > 5) return snapshot();
      const entry = call(storage, 'rateSession', lastResult.id, rating);
      if (entry) lastResult = { ...lastResult, rating: entry.rating };
      return emit();
    },

    getAnalytics: () => call(storage, 'getAnalytics') || { weeklyMinutes: 0, avgRating: null, ratedCount: 0, last7Days: [], bestCombo: null, recent: [] },

    getPresets: () => call(storage, 'getPresets') || [],

    saveCurrentPreset(name) {
      const saved = call(storage, 'savePreset', { name, protocolId: protocol.id, layers: mix.layers, binauralEnabled: mix.binauralEnabled });
      emit();
      return saved || null;
    },

    deletePreset(id) {
      const ok = Boolean(call(storage, 'deletePreset', id));
      emit();
      return ok;
    },

    applyPreset: (preset) => (preset && typeof preset === 'object'
      ? api.setMix({ layers: preset.layers, binauralEnabled: preset.binauralEnabled })
      : snapshot()),

    destroy() {
      if (status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) call(soundEngine, 'stop');
      destroyed = true;
      listeners.clear();
    },
  };

  return api;
}
