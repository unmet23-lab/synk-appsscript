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

// 과열 식히기가 다음 단계로 넘어가는 자리(전체 시간의 몫). 실제로는 여기에 가장 가까운 숨의 끝에서 넘어간다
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

/**
 * 한 세션의 숨 차례표.
 * 과열 식히기는 숨 하나가 다 끝난 자리에서만 단계를 넘기고, 마지막 날숨이 끝날 때 세션도 끝난다.
 * 숨의 수를 온전하게 맞추고 남는 몇 초는 모든 숨에 고르게 나눈다(3분, 5분, 10분에서 한 숨이 0.5~2.4% 길어진다).
 *   stretch  표의 1초가 실제로 흐르는 초. 숨을 재촉하지 않도록 1보다 작아지지 않는다
 *   stages   단계와 그 단계가 시작하는 때(표의 초)
 */
export function breathPlan(profile, totalSec) {
  if (profile !== 'reset-3stage') {
    const known = BREATH_CYCLES[profile] && profile !== 'cyclic-sigh' && profile !== 'gentle-return';
    return { stretch: 1, stages: [{ stageId: known ? profile : 'resonance-0.1hz', from: 0 }] };
  }
  const total = Math.max(0, finite(totalSec));
  const { sighEnd, resonanceEnd } = RESET_STAGE_BOUNDS;
  const sigh = cycleLength('cyclic-sigh');
  const slow = cycleLength('resonance-0.1hz'); // 마지막 단계의 한 숨도 길이가 같다
  const sighs = Math.max(1, Math.round((total * sighEnd) / sigh));
  const rest = Math.max(0, Math.floor((total - sighs * sigh) / slow));
  const last = Math.round((rest * (1 - resonanceEnd)) / (1 - sighEnd));
  return {
    stretch: Math.max(1, total / (sighs * sigh + rest * slow)),
    stages: [
      { stageId: 'cyclic-sigh', from: 0 },
      { stageId: 'resonance-0.1hz', from: sighs * sigh },
      { stageId: 'gentle-return', from: sighs * sigh + (rest - last) * slow },
    ],
  };
}

/** 지금 단계와 그 단계에서 지난 때(표의 초) */
export function resolveStage(profile, elapsedSec, totalSec) {
  const { stretch, stages } = breathPlan(profile, totalSec);
  const at = elapsedSec / stretch;
  let now = stages[0];
  for (const s of stages) if (at >= s.from) now = s;
  return { stageId: now.stageId, localSec: at - now.from, stretch };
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

  const { stageId, localSec, stretch } = resolveStage(profile, elapsed, total);
  const beat = evaluateCycle(stageId, Math.max(0, localSec));
  const { phaseName, phaseProgress, breathValue } = beat;
  const cycleSec = beat.cycleSec * stretch;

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
