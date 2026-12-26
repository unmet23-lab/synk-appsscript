// 소리 단추의 선. 지금 나는 소리를 그대로 그린다. 양끝이 묶인 줄이라 소리가 커지면 부풀고 잦아들면 반듯해진다. 소리를 끄면 곧은 선이 된다.
import { clamp } from './math.mjs';

const GAIN = 8;

export class Ear {
  constructor(button) {
    this.button = button;
    this.path = button.querySelector('path');
    this.word = button.querySelector('span');
    this.size = 0;
    this.phase = 0;
    this.shape({});
  }

  /** 방마다 물결의 수와 흐르는 빠르기가 다르다 */
  shape({ waves = 2, rate = 1.4 }) { this.waves = waves; this.rate = rate; }

  mute(on) {
    this.button.setAttribute('aria-pressed', String(on));
    this.button.setAttribute('aria-label', on ? '소리 켜기' : '소리 끄기');
    this.word.textContent = on ? '소리 꺼짐' : '소리';
  }

  /** tap은 스피커로 나가는 소리를 재는 마디. 소리가 안 나면 null */
  draw(dt, tap, muted) {
    let level = 0;
    if (tap && !muted) {
      const b = (this.buffer ||= new Float32Array(tap.fftSize));
      tap.getFloatTimeDomainData(b);
      let sum = 0;
      for (let i = 0; i < b.length; i += 2) sum += b[i] * b[i];
      level = Math.sqrt(sum / b.length * 2);
    }
    const want = muted ? 0 : Math.max(0.2, clamp(level * GAIN));
    this.size += (want - this.size) * (1 - Math.exp(-dt / (want > this.size ? 0.05 : 0.3)));
    this.phase += dt * this.rate * clamp(level * 30);
    let d = '';
    for (let i = 0; i <= 42; i += 1) {
      const x = i / 42;
      d += `${i ? 'L' : 'M'}${1 + i} ${(9 - Math.sin(Math.PI * x) ** 1.6 * this.size * 7.8 * Math.sin(2 * Math.PI * (this.waves * x - this.phase))).toFixed(1)}`;
    }
    if (d === this.line) return;
    this.line = d;
    this.path.setAttribute('d', d);
  }
}
