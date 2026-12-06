// 가치 경영 체험의 효과음. 파일 없이 Web Audio로 짧게 만든다.
// 사용자가 소리 단추를 누르기 전에는 AudioContext를 만들지 않고(자동 재생 규칙), 음소거 상태면 아무것도 울리지 않는다.
export function createSimAudio({ muted = false } = {}) {
  let context = null, master = null, isMuted = muted, unlocked = false;

  function unlock() {
    if (unlocked) return;
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return;
    try {
      context = new Context();
      master = context.createGain();
      master.gain.value = 0.22;
      master.connect(context.destination);
      unlocked = true;
    } catch { context = null; }
  }

  function tone({ freq, type = 'sine', at = 0, length = 0.18, gain = 0.6, glideTo }) {
    if (!context || isMuted) return;
    const start = context.currentTime + at;
    const oscillator = context.createOscillator(), envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, start);
    if (glideTo) oscillator.frequency.exponentialRampToValueAtTime(glideTo, start + length);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(envelope).connect(master);
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
  }

  const sounds = {
    // 데스크 종: 높은 두 배음이 짧게 겹친다.
    bell() { tone({ freq: 1568, length: 0.9, gain: 0.35 }); tone({ freq: 3136, length: 0.5, gain: 0.12 }); },
    click() { tone({ freq: 880, type: 'triangle', length: 0.06, gain: 0.25 }); },
    // 실무를 바르게 읽었을 때: 짧은 두 음이 올라간다.
    confirm() { tone({ freq: 660, type: 'triangle', length: 0.12, gain: 0.3 }); tone({ freq: 990, type: 'triangle', at: 0.09, length: 0.16, gain: 0.3 }); },
    // 다시 볼 곳이 있을 때: 부드럽게 내려가는 한 음.
    miss() { tone({ freq: 440, type: 'sine', length: 0.22, gain: 0.25, glideTo: 330 }); },
    // 승진: 네 음 차임.
    promote() { [523, 659, 784, 1047].forEach((freq, index) => tone({ freq, type: 'sine', at: index * 0.11, length: 0.55, gain: 0.28 })); },
    // 위기 경고: 낮은 두 번 울림.
    alert() { tone({ freq: 196, type: 'sawtooth', length: 0.18, gain: 0.14 }); tone({ freq: 174, type: 'sawtooth', at: 0.22, length: 0.24, gain: 0.14 }); },
  };

  return {
    unlock,
    play(name) { if (!isMuted && unlocked && sounds[name]) { try { if (context.state === 'suspended') context.resume(); sounds[name](); } catch {} } },
    setMuted(value) { isMuted = !!value; },
    get muted() { return isMuted; },
    get unlocked() { return unlocked; },
  };
}
