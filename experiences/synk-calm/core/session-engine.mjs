// SYNK Calm 세션 상태 머신 v2: idle -> running <-> paused -> completed
// 손끝 호흡, 집중->3분 자동 쿨다운, NSDR 신체 이완 안내, 프리셋/회복 분석 지원.
import { PROTOCOLS, DEFAULT_PROTOCOL_ID, BREATH_COPY, getProtocol, getCurrentNsdrGuide, INTENSITY_IDS } from './protocols.mjs';
import { evaluateBreathState } from './breath-math.mjs';
import { mixFromProtocol, sanitizeMix, dominantLayerOf } from './sound-engine.mjs';

export const SESSION_STATUS = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  COMPLETED: 'completed',
});

export const MIN_DURATION_SEC = 60;
export const MAX_DURATION_SEC = 7200;
export const TOUCH_INHALE_SEC = 3.5;
export const TOUCH_EXHALE_SEC = 5.5;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function defaultNow() {
  const g = globalThis;
  if (g.performance && typeof g.performance.now === 'function') return g.performance.now();
  return Date.now();
}

function defaultSchedule(cb) {
  const g = globalThis;
  if (typeof g.requestAnimationFrame === 'function') return g.requestAnimationFrame(cb);
  return setTimeout(() => cb(defaultNow()), 1000 / 60);
}

function defaultCancel(id) {
  const g = globalThis;
  if (typeof g.cancelAnimationFrame === 'function') g.cancelAnimationFrame(id);
  else clearTimeout(id);
}

export function createSessionEngine({
  soundEngine = null,
  storage = null,
  now = defaultNow,
  scheduleFrame = defaultSchedule,
  cancelFrame = defaultCancel,
  initialProtocolId = DEFAULT_PROTOCOL_ID,
} = {}) {
  let protocol = getProtocol(initialProtocolId) || PROTOCOLS[0];
  let durationSec = protocol.defaultDurationSec;
  let status = SESSION_STATUS.IDLE;
  let accumulatedSec = 0;
  let segmentStart = null;
  let frameId = null;
  let lastResult = null;
  let destroyed = false;

  // v2 확장 상태
  let touchBreathEnabled = false;
  let touchHolding = false;
  let touchBreathValue = 0;
  let lastTouchTickMs = null;
  let autoCooldown = false;
  let autoCooldownTransition = false;
  let nsdrEnabled = true;

  const listeners = new Set();

  const call = (obj, method, ...args) => {
    if (obj && typeof obj[method] === 'function') {
      try { return obj[method](...args); } catch (_) { return undefined; }
    }
    return undefined;
  };

  function loadMix(p) {
    const saved = call(storage, 'getMix', p.id);
    return mixFromProtocol(p, saved || undefined);
  }

  let mix = loadMix(protocol);

  function elapsedNow() {
    let e = accumulatedSec;
    if (status === SESSION_STATUS.RUNNING && segmentStart !== null) e += Math.max(0, (now() - segmentStart) / 1000);
    return Math.min(e, durationSec);
  }

  function advanceTouchBreath() {
    const currentMs = now();
    if (lastTouchTickMs === null) {
      lastTouchTickMs = currentMs;
      return;
    }
    const dt = Math.min(0.25, Math.max(0, (currentMs - lastTouchTickMs) / 1000));
    lastTouchTickMs = currentMs;
    if (!touchBreathEnabled) return;
    if (touchHolding) {
      touchBreathValue = clamp01(touchBreathValue + dt / TOUCH_INHALE_SEC);
    } else {
      touchBreathValue = clamp01(touchBreathValue - dt / TOUCH_EXHALE_SEC);
    }
  }

  function buildBreath(elapsedSec) {
    const base = evaluateBreathState(protocol, elapsedSec, durationSec);
    if (!touchBreathEnabled) return base;
    return {
      ...base,
      breathValue: touchBreathValue,
      phaseName: touchHolding ? 'inhale' : 'exhale',
      phaseLabel: touchHolding ? BREATH_COPY.inhale : BREATH_COPY.exhale,
      isManualTouch: true,
    };
  }

  function snapshot() {
    const elapsedSec = status === SESSION_STATUS.IDLE ? 0 : elapsedNow();
    const breath = buildBreath(elapsedSec);
    const nsdrGuide = protocol.id === 'recover' && nsdrEnabled && status !== SESSION_STATUS.IDLE
      ? getCurrentNsdrGuide(elapsedSec)
      : null;
    return {
      status,
      protocolId: protocol.id,
      protocol,
      durationSec,
      elapsedSec,
      remainingSec: Math.max(0, durationSec - elapsedSec),
      progress: breath.progress,
      breath,
      mix: { ...mix, layers: { ...mix.layers } },
      touchBreathEnabled,
      touchHolding,
      autoCooldown,
      autoCooldownTransition,
      nsdrEnabled,
      nsdrGuide,
      lastResult: lastResult ? { ...lastResult } : null,
    };
  }

  function emit(state = snapshot()) {
    for (const fn of Array.from(listeners)) {
      try { fn(state); } catch (_) { /* 구독자 오류는 엔진을 멈추지 않는다 */ }
    }
    return state;
  }

  function stopLoop() {
    if (frameId !== null) {
      try { cancelFrame(frameId); } catch (_) { /* 무시 */ }
      frameId = null;
    }
  }

  function loop() {
    frameId = null;
    if (destroyed || status !== SESSION_STATUS.RUNNING) return;
    tick();
    if (status === SESSION_STATUS.RUNNING) frameId = scheduleFrame(loop);
  }

  function startLoop() {
    stopLoop();
    frameId = scheduleFrame(loop);
  }

  function transitionToAutoCooldown() {
    const completedElapsed = elapsedNow();
    call(storage, 'recordSession', {
      protocolId: protocol.id,
      durationSec,
      completedSec: completedElapsed,
      completed: true,
      dominantLayer: dominantLayerOf(mix.layers),
      intensity: mix.intensity,
    });
    const resetProto = getProtocol('reset') || PROTOCOLS[0];
    protocol = resetProto;
    durationSec = 180; // 3분 뇌 식히기
    mix = loadMix(resetProto);
    accumulatedSec = 0;
    segmentStart = now();
    autoCooldownTransition = true;
    call(soundEngine, 'setMode', resetProto, mix);
    const state = snapshot();
    call(soundEngine, 'updateBreath', state.breath);
    return emit(state);
  }

  function finish(completedNaturally) {
    // 집중 세션 자연 완료 + autoCooldown 활성화 시 3분 뇌 식히기로 자동 이어짐
    if (completedNaturally && protocol.id === 'focus' && autoCooldown) {
      return transitionToAutoCooldown();
    }
    const elapsedSec = elapsedNow();
    accumulatedSec = elapsedSec;
    segmentStart = null;
    status = SESSION_STATUS.COMPLETED;
    touchHolding = false;
    stopLoop();
    call(soundEngine, 'stop');
    const domLayer = dominantLayerOf(mix.layers);
    const entry = call(storage, 'recordSession', {
      protocolId: protocol.id,
      durationSec,
      completedSec: elapsedSec,
      completed: completedNaturally,
      dominantLayer: domLayer,
      intensity: mix.intensity,
    });
    lastResult = {
      protocolId: protocol.id,
      durationSec,
      completedSec: elapsedSec,
      completed: completedNaturally,
      recorded: Boolean(entry),
      dominantLayer: domLayer,
      intensity: mix.intensity,
      rating: null,
      summary: call(storage, 'getSummary') || null,
      analytics: call(storage, 'getAnalytics') || null,
    };
    return emit();
  }

  function tick() {
    if (status !== SESSION_STATUS.RUNNING) return snapshot();
    advanceTouchBreath();
    const elapsedSec = elapsedNow();
    if (elapsedSec >= durationSec) return finish(true);
    const state = snapshot();
    call(soundEngine, 'updateBreath', state.breath);
    return emit(state);
  }

  const api = {
    getState: snapshot,
    getProtocols: () => PROTOCOLS,

    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      try { fn(snapshot()); } catch (_) { /* 무시 */ }
      return () => listeners.delete(fn);
    },

    selectMode(id) {
      const next = getProtocol(id);
      if (!next) return snapshot();
      protocol = next;
      durationSec = next.defaultDurationSec;
      mix = loadMix(next);
      accumulatedSec = 0;
      autoCooldownTransition = false;
      if (status === SESSION_STATUS.RUNNING) {
        segmentStart = now();
        call(soundEngine, 'setMode', next, mix);
      } else if (status === SESSION_STATUS.PAUSED) {
        segmentStart = null;
        call(soundEngine, 'setMode', next, mix);
      } else {
        status = SESSION_STATUS.IDLE;
        segmentStart = null;
        lastResult = null;
      }
      return emit();
    },

    setDuration(sec) {
      if (!isNum(sec)) return snapshot();
      durationSec = Math.min(MAX_DURATION_SEC, Math.max(MIN_DURATION_SEC, Math.round(sec)));
      if (status === SESSION_STATUS.COMPLETED) {
        status = SESSION_STATUS.IDLE;
        accumulatedSec = 0;
        lastResult = null;
      }
      if (status === SESSION_STATUS.RUNNING) return tick();
      return emit();
    },

    setMix(partial) {
      mix = sanitizeMix(partial, mix);
      call(storage, 'saveMix', protocol.id, mix);
      call(soundEngine, 'setMix', mix);
      return emit();
    },

    setLayers(partialLayers) {
      return api.setMix({ layers: { ...mix.layers, ...(partialLayers || {}) } });
    },

    setIntensity(intensity) {
      if (!INTENSITY_IDS.includes(intensity)) return snapshot();
      return api.setMix({ intensity });
    },

    setTouchBreathEnabled(enabled) {
      touchBreathEnabled = Boolean(enabled);
      touchHolding = false;
      lastTouchTickMs = now();
      if (!touchBreathEnabled) touchBreathValue = 0;
      return emit();
    },

    setTouchHolding(holding) {
      advanceTouchBreath();
      touchHolding = Boolean(holding);
      lastTouchTickMs = now();
      if (status === SESSION_STATUS.RUNNING) {
        const state = snapshot();
        call(soundEngine, 'updateBreath', state.breath);
        return emit(state);
      }
      return emit();
    },

    setAutoCooldown(enabled) {
      autoCooldown = Boolean(enabled);
      return emit();
    },

    setNsdrEnabled(enabled) {
      nsdrEnabled = Boolean(enabled);
      return emit();
    },

    rateLastSession(rating) {
      if (!isNum(rating) || rating < 1 || rating > 5) return snapshot();
      const updated = call(storage, 'updateLastSessionRating', rating, lastResult ? {
        protocolId: lastResult.protocolId,
        durationSec: lastResult.durationSec,
        completedSec: lastResult.completedSec,
        completed: lastResult.completed,
        dominantLayer: lastResult.dominantLayer,
        intensity: lastResult.intensity,
        forceNew: !lastResult.recorded,
      } : null);
      if (lastResult) {
        lastResult = {
          ...lastResult,
          recorded: true,
          rating: Math.round(rating),
          analytics: call(storage, 'getAnalytics') || lastResult.analytics,
        };
      }
      void updated;
      return emit();
    },

    getAnalytics() {
      return call(storage, 'getAnalytics') || { weeklyMinutes: 0, avgRating: null, ratedCount: 0, last7Days: [], bestCombo: null, recent: [] };
    },

    getPresets() {
      return call(storage, 'getPresets') || [];
    },

    saveCurrentPreset(name) {
      const saved = call(storage, 'savePreset', {
        name,
        protocolId: protocol.id,
        layers: mix.layers,
        intensity: mix.intensity,
        binauralEnabled: mix.binauralEnabled,
      });
      emit();
      return saved || null;
    },

    deletePreset(id) {
      const ok = Boolean(call(storage, 'deletePreset', id));
      emit();
      return ok;
    },

    applyPreset(preset, { autoStart = false } = {}) {
      if (!preset || typeof preset !== 'object') return snapshot();
      const next = getProtocol(preset.protocolId) || protocol;
      protocol = next;
      durationSec = next.defaultDurationSec;
      mix = sanitizeMix({
        layers: preset.layers,
        intensity: preset.intensity,
        binauralEnabled: preset.binauralEnabled,
      }, mixFromProtocol(next));
      call(storage, 'saveMix', next.id, mix);
      if (status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) {
        accumulatedSec = 0;
        segmentStart = status === SESSION_STATUS.RUNNING ? now() : null;
        call(soundEngine, 'setMode', next, mix);
      } else if (autoStart) {
        return api.start();
      }
      return emit();
    },

    start() {
      if (destroyed) return snapshot();
      if (status === SESSION_STATUS.RUNNING) return snapshot();
      if (status === SESSION_STATUS.PAUSED) return api.resume();
      accumulatedSec = 0;
      lastResult = null;
      autoCooldownTransition = false;
      segmentStart = now();
      lastTouchTickMs = segmentStart;
      status = SESSION_STATUS.RUNNING;
      call(soundEngine, 'start', protocol, mix);
      const state = tick();
      if (status === SESSION_STATUS.RUNNING) startLoop();
      return state;
    },

    pause() {
      if (status !== SESSION_STATUS.RUNNING) return snapshot();
      accumulatedSec = elapsedNow();
      segmentStart = null;
      touchHolding = false;
      status = SESSION_STATUS.PAUSED;
      stopLoop();
      call(soundEngine, 'pause');
      return emit();
    },

    resume() {
      if (status !== SESSION_STATUS.PAUSED) return snapshot();
      segmentStart = now();
      lastTouchTickMs = segmentStart;
      status = SESSION_STATUS.RUNNING;
      call(soundEngine, 'resume');
      const state = tick();
      if (status === SESSION_STATUS.RUNNING) startLoop();
      return state;
    },

    togglePause() {
      return status === SESSION_STATUS.RUNNING ? api.pause() : api.resume();
    },

    stop() {
      if (status !== SESSION_STATUS.RUNNING && status !== SESSION_STATUS.PAUSED) return snapshot();
      return finish(false);
    },

    restart() {
      if (status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) {
        stopLoop();
        call(soundEngine, 'stop');
      }
      status = SESSION_STATUS.IDLE;
      return api.start();
    },

    reset() {
      stopLoop();
      if (status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) call(soundEngine, 'stop');
      status = SESSION_STATUS.IDLE;
      accumulatedSec = 0;
      segmentStart = null;
      touchHolding = false;
      autoCooldownTransition = false;
      lastResult = null;
      return emit();
    },

    tick,

    destroy() {
      stopLoop();
      if (status === SESSION_STATUS.RUNNING || status === SESSION_STATUS.PAUSED) call(soundEngine, 'stop');
      destroyed = true;
      listeners.clear();
    },
  };

  return api;
}
