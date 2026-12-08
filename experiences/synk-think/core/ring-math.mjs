// 90초 리액티브 링 계산 (순수 함수)
// 링은 남은 시간을 호로 보여 주고, 말소리나 타자 박자(pulse)가 들어오면 잠깐 부풀었다 가라앉는다.
// 마이크 음량을 직접 재지 않는다. 음성 인식 이벤트(onsoundstart, onspeechstart, onresult)가 곧 박자다.

export const PULSE_GAIN = Object.freeze({ audio: 0.25, sound: 0.45, speech: 0.7, result: 0.55, key: 0.35, quiet: 0 });
export const ENERGY_HALF_LIFE_MS = 520;

export function createRingModel({ limitMs = 90_000 } = {}) {
  let energy = 0;
  let lastAt = 0;
  let speaking = false;

  function decayTo(t) {
    if (t > lastAt) {
      energy *= Math.pow(0.5, (t - lastAt) / ENERGY_HALF_LIFE_MS);
      lastAt = t;
    }
  }

  return {
    pulse(kind, t) {
      decayTo(t);
      if (kind === 'quiet') { speaking = false; return energy; }
      if (kind === 'speech' || kind === 'sound') speaking = true;
      const gain = PULSE_GAIN[kind] ?? 0.3;
      energy = Math.min(1, energy + gain * (1 - energy * 0.5));
      return energy;
    },
    sample(t, remainingMs) {
      decayTo(t);
      const floor = speaking ? 0.12 : 0;
      const e = Math.max(energy, floor);
      const progress = Math.min(1, Math.max(0, remainingMs / limitMs));
      return {
        progress,
        energy: e,
        // 반지름 배율: 1.0 바탕 + 말소리 박자 최대 6%
        scale: 1 + e * 0.06,
        seconds: Math.ceil(Math.max(0, remainingMs) / 1000),
      };
    },
    reset() { energy = 0; lastAt = 0; speaking = false; },
  };
}
