// 세 화면이 함께 쓰는 것. 숨 쉬는 글자, 숨이 지나가는 글, 나는 소리를 그대로 그리는 선, 소리를 여는 손길.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
// 글자가 들숨에 두꺼워지고 날숨에 가늘어진다. 소리를 끄고 보아도 지금이 숨의 어디쯤인지 보인다. SUIT는 굵기가 달라져도 글자 너비가 같아 자리가 흔들리지 않는다.
// 굵기는 열씩 끊어 쓴다. 눈에는 이어져 보이고, 한 번 그린 글자를 다시 쓸 수 있어 가볍다
export function swell(el, amount, thin = 250, thick = 850) { const w = Math.round((thin + (thick - thin) * clamp(amount)) / 10) * 10; if (el.weight !== w) { el.weight = w; el.style.fontWeight = w; } }
// 이끄는 글. 숨이 지나간 글자부터 차오른다. 들숨에는 왼쪽부터 굵고 또렷해지고, 날숨에는 왼쪽부터 가늘고 옅어진다. 지금 숨이 어디쯤이고 얼마나 남았는지를 글이 스스로 보여 준다.
// 글은 「들이쉬며|쓸어 올려요」처럼 줄을 나눠 넣는다. 읽어 주는 기기는 나뉜 글자 대신 온전한 한 문장을 읽는다
export const lines = (text) => (text.includes('|') ? `<span class="whole">${text.replace('|', ' ')}</span><span class="wave" aria-hidden="true">${text.split('|').map((l) => `<span class="ln">${[...l].map((c) => (c === ' ' ? ' ' : `<i>${c}</i>`)).join('')}</span>`).join('')}</span>` : text);
// 굵기는 옆 글자와 차이가 눈에 띄지 않을 만큼만 넓게 번지고, 밝기는 글자의 경계에서 끊기지 않게 줄 전체에 걸친 한 겹의 빛으로 흐른다
export function wave(el, k, rising, { thin = 500, thick = 720, low = .58, soft = 1, melt = .9 } = {}) {
  const w = el.querySelector('.wave'); if (!w) return false; const rows = (w.rows ||= [...w.querySelectorAll('.ln')].map((ln) => ({ ln, l: [...ln.querySelectorAll('i')] }))), n = rows.reduce((s, r) => s + r.l.length, 0); k = clamp(k); let j = 0;
  for (const r of rows) {
    const m = r.l.length, a = ((k * (1 + melt) - melt) * n - j) / m * 100, b = (k * (1 + melt) * n - j) / m * 100, on = rising ? 1 : low, off = rising ? low : 1;
    const g = `linear-gradient(90deg,rgba(0,0,0,${on}) ${a.toFixed(1)}%,rgba(0,0,0,${(on * .84 + off * .16).toFixed(3)}) ${(a * .75 + b * .25).toFixed(1)}%,rgba(0,0,0,${(on * .16 + off * .84).toFixed(3)}) ${(a * .25 + b * .75).toFixed(1)}%,rgba(0,0,0,${off}) ${b.toFixed(1)}%)`; if (r.g !== g) { r.g = g; r.ln.style.webkitMaskImage = g; r.ln.style.maskImage = g; }
    for (const i of r.l) { const u = clamp((k * (1 + soft) - (j + .5) / n) / soft), s = u * u * (3 - 2 * u), v = Math.round((thin + (thick - thin) * (rising ? s : 1 - s)) / 20) * 20; if (i.weight !== v) { i.weight = v; i.style.fontWeight = v; } j += 1; }
  }
  return true;
}
// 그림이 버거운 기기에서는 결을 성기게 해서 움직임을 지킨다. 많이 버거우면 곧바로, 조금 버거우면 잠깐 지켜본 뒤에 낮춘다.
// 두 번 낮췄는데도 빠르기가 그대로면 그림 탓이 아니라 기기가 장수를 묶어 둔 것이다(아이폰의 저전력 모드). 그때는 처음 결로 되돌린다. 주소의 soft는 시험할 때 결을 미리 낮춰 두는 값이다
export class Pace {
  constructor(q) { const soft = +(q.get('soft') || 0); this.first = this.quality = soft || 1; this.still = q.has('hold') || soft > 0; this.slow = .016; this.n = 0; this.last = 0; this.same = 0; }
  // 한 장이 걸린 시간을 적는다. 결을 바꿔야 하면 true
  tick(gap) {
    this.n += 1; if (this.still || gap > 1.5) return false; this.slow += (Math.min(gap, .2) - this.slow) * (this.n > 30 ? .025 : .07); if (!(this.slow > .07 || (this.n > 45 && this.slow > .024))) return false;
    this.same = this.last && this.slow > this.last * .88 ? this.same + 1 : 0; if (this.quality < .42 || this.same > 1) { this.still = true; if (this.same < 2 || this.slow > .05) return false; this.quality = this.first; return true; }
    this.last = this.slow; this.quality *= this.slow > .05 ? .62 : .8; this.slow = .016; this.n = 0; return true;
  }
}
// 소리는 손님의 손길이 있어야 열린다. 아이폰은 쓸거나 꾹 누른 손길로는 열어 주지 않고 톡 누른 때에만 연다.
// 그래서 첫 화면에서 방을 고르며 누른 그때 연 소리 길을 받아 쓴다. 주소로 바로 들어온 방에는 없으니 그때는 한 번 톡 건드리도록 이끈다
export const lent = () => { try { return (parent !== self && parent.calmAudio) || null; } catch { return null; } };
export const TAP = '화면을 톡 건드리면 소리가 켜집니다';
// 열리지 않는 소리를 하염없이 기다리지 않는다
export const rouse = (sound) => Promise.race([sound.resume(), new Promise((r) => setTimeout(r, 160))]).catch(() => {});
// 방에 들어서면 소리가 멀리서 다가오듯 천천히 차오른다
export function arrive(sound) { const g = sound.out.gain, v = g.value, t = sound.ac.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.setTargetAtTime(v, t + .1, .8); }
// 그림 장치가 잠깐 끊겨 방이 열리지 않으면 한 번은 스스로 다시 연다. 그래도 안 되면 글로 알린다
export function again() { if (name === 'calm-again') { name = ''; return false; } name = 'calm-again'; setTimeout(() => location.reload(), 250); return true; }
export function keep(canvas, sorry) { setTimeout(() => { name = ''; }, 20000); canvas.addEventListener('webglcontextlost', () => { if (!again()) sorry(); }); }
// 소리 단추의 선. 양끝이 묶인 줄이라 소리가 커지면 부풀고 잦아들면 반듯해진다. 소리를 끄면 곧은 선이 된다
export class Ear {
  constructor(button, { waves = 2, rate = 1.4, gain = 7 } = {}) { Object.assign(this, { button, path: button.querySelector('path'), word: button.querySelector('span'), waves, rate, gain, a: 0, p: 0 }); }
  mute(v) { this.button.setAttribute('aria-pressed', String(v)); this.button.setAttribute('aria-label', v ? '소리 켜기' : '소리 끄기'); this.word.textContent = v ? '소리 꺼짐' : '소리'; }
  draw(dt, sound, muted) {
    let level = 0; if (!muted && sound?.on && sound.tap) { const b = (this.buf ||= new Float32Array(sound.tap.fftSize)); sound.tap.getFloatTimeDomainData(b); let s = 0; for (let i = 0; i < b.length; i += 2) s += b[i] * b[i]; level = Math.sqrt(s / b.length * 2); }
    const want = muted ? 0 : Math.max(.2, clamp(level * this.gain)); this.a += (want - this.a) * (1 - Math.exp(-dt / (want > this.a ? .05 : .3))); this.p += dt * this.rate * clamp(level * 30);
    let d = ''; for (let i = 0; i <= 42; i += 1) { const x = i / 42; d += `${i ? 'L' : 'M'}${1 + i} ${(9 - Math.sin(Math.PI * x) ** 1.6 * this.a * 7.8 * Math.sin(2 * Math.PI * (this.waves * x - this.p))).toFixed(1)}`; } if (d !== this.d) { this.d = d; this.path.setAttribute('d', d); }
  }
}
