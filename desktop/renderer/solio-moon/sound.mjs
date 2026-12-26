/* 소리. 결을 새기는 사각거림은 말의 크기를 그대로 따르고, 하루를 넘길 때마다 톡, 빛이 앉을 때 맑은 음 하나가 난다 */
let ac = null, out = null, hiss = null, on = true, loud = () => true;
function ctx() {
  if (!on || !loud()) return null;
  if (!ac) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ac = new C(); out = ac.createGain(); out.gain.value = .6; out.connect(ac.destination);
    const n = ac.sampleRate * 2, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < n; i++) { b = b * .82 + (Math.random() * 2 - 1) * .18; d[i] = b + (Math.random() < .0006 ? (Math.random() - .5) * 1.4 : 0); }
    const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = .6; g.gain.value = 0;
    s.connect(bp); bp.connect(g); g.connect(out); s.start(); hiss = { g, bp };
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function tone(f, delay, a, h, r, g, f2) {
  const c = ctx(); if (!c) return; const t = c.currentTime + delay, o = c.createOscillator(), v = c.createGain();
  o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + h + r);
  v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(g, t + a); v.gain.setValueAtTime(g, t + a + h); v.gain.exponentialRampToValueAtTime(.0001, t + a + h + r);
  o.connect(v); v.connect(out); o.start(t); o.stop(t + a + h + r + .05);
}
function tock(g, f) {
  const c = ctx(); if (!c) return; const n = Math.floor(c.sampleRate * .03), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), v = c.createGain(); s.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.5; v.gain.value = g; s.connect(bp); bp.connect(v); v.connect(out); s.start();
  tone(f * .09, 0, .001, 0, .035, g * .5, f * .05);
}
export const snd = {
  /* 앱의 소리 설정을 따른다. 달을 닫으면 쉰다 */
  open(allowed) { loud = allowed; on = true; }, close() { on = false; if (hiss) hiss.g.gain.value = 0; void ac?.suspend(); },
  press() { tone(98, 0, .004, 0, .16, .16, 62); tock(.05, 900); },
  begin() { tone(110, 0, .5, .2, 1.4, .07); tone(164.81, .06, .6, .2, 1.2, .03); },
  scratch(e) { if (!hiss || !on || !loud()) return; const t = ac.currentTime; hiss.g.gain.setTargetAtTime(e * .34, t, .018); hiss.bp.frequency.setTargetAtTime(1700 + e * 1900, t, .03); },
  day(past) { tock(.075, past ? 1900 : 2700); },
  land(i = 0) { const f = [659.25, 880, 1108.73][i % 3]; tone(f, 0, .004, 0, 1.3, .05); tone(f * 2, 0, .003, 0, .5, .013); tock(.05, 2300); },
  no() { tone(150, 0, .004, .02, .14, .09, 110); },
  sleep() { tone(146.83, 0, .3, .1, 2, .06, 73.42); },
  dawn() { [220, 277.18, 329.63, 440].forEach((f, i) => tone(f, i * .22, .7, .3, 2.2, .034)); },
  send() { tone(523.25, 0, .02, 0, .5, .05, 1318.5); },
};
