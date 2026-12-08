// 호흡 상태 계산 순수 함수. DOM, 오디오, 시간 소스에 의존하지 않는다.
import { BREATH_COPY, STAGE_COPY } from './protocols.mjs';

const seg = (name, dur, from, to) => Object.freeze({ name, dur, from, to });

// 단계별 호흡 주기 정의 (초)
export const BREATH_CYCLES = Object.freeze({
  'cyclic-sigh': Object.freeze([seg('inhale', 2, 0, 0.74), seg('inhale2', 1, 0.74, 1), seg('exhale', 6, 1, 0)]),
  'resonance-0.1hz': Object.freeze([seg('inhale', 5, 0, 1), seg('exhale', 5, 1, 0)]),
  'gentle-return': Object.freeze([seg('inhale', 4.5, 0, 1), seg('exhale', 5.5, 1, 0)]),
  'steady-focus': Object.freeze([seg('inhale', 5, 0, 1), seg('exhale', 7, 1, 0)]),
  'sleep-descent': Object.freeze([seg('inhale', 4, 0, 1), seg('exhale', 7, 1, 0)]),
});

export const RESET_STAGE_BOUNDS = Object.freeze({ sighEnd: 0.20, resonanceEnd: 0.85 });
export const END_FADE_SEC = 6;
export const SLEEP_FADE_MAX_SEC = 90;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const cosineEase = (t) => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;

const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

export function cycleLength(stageId) {
  const cycle = BREATH_CYCLES[stageId];
  return cycle ? cycle.reduce((s, x) => s + x.dur, 0) : 0;
}

/** 주기 안의 위치(초)에서 호흡 위상을 계산한다. */
export function evaluateCycle(stageId, localSec) {
  const cycle = BREATH_CYCLES[stageId];
  const cycleSec = cycleLength(stageId);
  let t = ((localSec % cycleSec) + cycleSec) % cycleSec;
  for (const s of cycle) {
    if (t < s.dur) {
      const phaseProgress = t / s.dur;
      return { phaseName: s.name, phaseProgress, breathValue: lerp(s.from, s.to, cosineEase(phaseProgress)), cycleSec };
    }
    t -= s.dur;
  }
  const last = cycle[cycle.length - 1];
  return { phaseName: last.name, phaseProgress: 1, breathValue: last.to, cycleSec };
}

/** 프로필과 진행 시점으로 현재 단계와 단계 내부 경과 시간을 정한다. */
export function resolveStage(profile, elapsedSec, totalSec, progress) {
  if (profile === 'reset-3stage') {
    const { sighEnd, resonanceEnd } = RESET_STAGE_BOUNDS;
    if (progress < sighEnd) return { stageId: 'cyclic-sigh', localSec: elapsedSec };
    if (progress < resonanceEnd) return { stageId: 'resonance-0.1hz', localSec: elapsedSec - totalSec * sighEnd };
    return { stageId: 'gentle-return', localSec: elapsedSec - totalSec * resonanceEnd };
  }
  if (BREATH_CYCLES[profile] && profile !== 'cyclic-sigh' && profile !== 'gentle-return') {
    return { stageId: profile, localSec: elapsedSec };
  }
  return { stageId: 'resonance-0.1hz', localSec: elapsedSec };
}

export function computeFadeGain(profile, remainingSec, totalSec) {
  const windowSec = profile === 'sleep-descent'
    ? Math.min(SLEEP_FADE_MAX_SEC, totalSec * 0.25)
    : Math.min(END_FADE_SEC, totalSec);
  if (!(windowSec > 0)) return remainingSec > 0 ? 1 : 0;
  if (remainingSec >= windowSec) return 1;
  return cosineEase(remainingSec / windowSec);
}

export function evaluateBreathState(protocol, elapsedSec, totalSec) {
  const total = Math.max(0, finite(totalSec));
  const elapsed = clamp(finite(elapsedSec), 0, total);
  const progress = total > 0 ? elapsed / total : 0;
  const remainingSec = total - elapsed;
  const profile = protocol && protocol.breathProfile;
  const preset = (protocol && protocol.audioPreset) || {};

  const { stageId, localSec } = resolveStage(profile, elapsed, total, progress);
  const { phaseName, phaseProgress, breathValue, cycleSec } = evaluateCycle(stageId, Math.max(0, localSec));

  const phaseLabel = stageId === 'steady-focus' ? BREATH_COPY.focus : BREATH_COPY[phaseName];
  const amStart = finite(preset.amRateHz);
  const amEnd = finite(preset.amEndRateHz, amStart);
  const lpStart = finite(preset.lowpassStartHz);
  const lpEnd = finite(preset.lowpassEndHz, lpStart);

  return {
    stageId,
    stageLabel: STAGE_COPY[stageId],
    phaseName,
    phaseLabel,
    breathValue: clamp(breathValue, 0, 1),
    phaseProgress,
    cycleSec,
    cycleHz: 1 / cycleSec,
    progress,
    remainingSec,
    fadeGain: computeFadeGain(profile, remainingSec, total),
    currentAmHz: lerp(amStart, amEnd, progress),
    currentLowpassHz: lerp(lpStart, lpEnd, progress),
  };
}
