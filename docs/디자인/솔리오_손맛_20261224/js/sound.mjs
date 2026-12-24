/* 종이, 펠트, 놋쇠 우편함의 소리. 소리 한 파일에서 조각을 골라 틀고, 같은 소리가 두 번 나지 않게 부를 때마다 조각과 높이와 세기를 조금씩 바꾼다.
   소리마다 할 일이 하나씩 있다. 덮개 소리는 화면에서 덮개가 부딪는 순간과 세기를 그대로 받는다.
   맥락은 처음 누른 뒤에만 깨운다. 깨는 동안 난 소리는 잠깐 기다렸다가 낸다 */
const R = (a, b) => a + Math.random() * (b - a);

/* g: 크기, lead: 부딪는 순간보다 얼마나 앞에서 시작하는지(초). 손이 닿자마자 나야 하는 소리는 앞을 짧게 자른다 */
const MIX = {
  pick: { g: 0.5, lead: 0 }, fold: { g: 0.62, lead: 0.075 }, felt: { g: 0.6, lead: 0.01 }, toss: { g: 0.34, lead: 0.01 }, slot: { g: 0.95, lead: 0.12 },
  box: { g: 0.82, lead: 0.004 }, drop: { g: 0.76, lead: 0.006 }, lid: { g: 0.34, lead: 0.012 }, flag: { g: 0.5, lead: 0.01 }, note: { g: 0.74, lead: 0 }, pat: { g: 0.85, lead: 0.03 }, press: { g: 1, lead: 0.008 }, rub: { g: 0.27 },
};
const STEP = [1.3348, 1.4983, 1.6818, 2, 2.2449];   // 한 통 부칠 때마다 나무 음이 한 칸 올라간다

/* 소리 한 벌. ctx는 진짜 맥락이거나, 파형을 재 보는 OfflineAudioContext다 */
export function desk(ctx, master, bank) {
  const last = {}, out = ctx.createGain(), warm = ctx.createBiquadFilter();
  warm.type = 'highshelf'; warm.frequency.value = 4800; warm.gain.value = -5;   // 종이의 날카로운 윗소리를 깎는다
  /* 따로 녹은 소리들이 한 방에서 나는 것처럼, 아주 작은 방울림을 함께 입힌다 */
  const n = Math.floor(ctx.sampleRate * 0.2), ir = ctx.createBuffer(2, n, ctx.sampleRate), room = ctx.createConvolver(), dull = ctx.createBiquadFilter(), wet = ctx.createGain();
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / ctx.sampleRate / 0.034) * Math.min(1, i / (ctx.sampleRate * 0.004)); }
  room.buffer = ir; dull.type = 'lowpass'; dull.frequency.value = 3200; wet.gain.value = 0.5;
  out.connect(warm); warm.connect(master); out.connect(dull); dull.connect(room); room.connect(wet); wet.connect(master);

  const hit = (name, t, v = 1, { rate = 1, take = null, exact = false, soft = 0 } = {}) => {
    const L = bank.at[name], m = MIX[name];
    let i = take ?? Math.floor(Math.random() * L.length);
    if (take === null && L.length > 1 && i === last[name]) i = (i + 1) % L.length;
    last[name] = i;
    const [at, len, on] = L[i], skip = Math.max(0, on - m.lead), s = ctx.createBufferSource(), g = ctx.createGain(), vol = m.g * v * (exact ? 1 : R(0.88, 1.06));
    s.buffer = bank.buffer; s.playbackRate.value = exact ? rate : rate * R(0.965, 1.04);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (soft ? 0.007 : 0.0015));
    if (soft) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = soft; f.Q.value = 0.4; s.connect(f); f.connect(g); } else s.connect(g);
    g.connect(out); s.start(t, at + skip, len - skip);
  };
  return {
    out,
    pick: (t, v = 1) => hit('pick', t, v, { soft: 5200 }),
    fold: (t, v = 1) => hit('fold', t, v),
    /* 펠트에 폭 안긴다: 솜이 눌리고, 종이는 그 위에 살짝만 스친다 */
    felt: (t, v = 1) => { hit('press', t, 1.15 * v, { take: 2, rate: 0.82, soft: 2600 }); hit('felt', t + 0.004, v, { soft: 1500 }); },
    toss: (t, v = 1) => hit('toss', t, v),
    slot: (t, v = 1) => hit('slot', t, v),
    /* 덮개가 부딪는다. 첫 번째는 상자까지 울리고, 되튄 것은 가볍다 */
    clack: (t, v = 1) => (v > 0.34 ? hit('box', t, v, { take: 1, soft: 6000 }) : hit('lid', t, 2.1 * v ** 0.8, { rate: 1.06 })),
    drop: (t, v = 1) => hit('drop', t, v),
    lid: (t, v = 1) => hit('lid', t, v),
    /* 움직임을 줄인 설정에서는 이 하나로 넣고 닫는 소리를 다 낸다 */
    box: (t, v = 1) => { hit('box', t, v, { take: 0 }); hit('drop', t + 0.05, 0.8 * v); },
    flag: (t, v = 1, step = 0) => { hit('flag', t, v); hit('note', t + 0.05, v, { rate: STEP[Math.max(0, Math.min(STEP.length - 1, step))], exact: true }); },
    pat: (t, v = 1) => hit('pat', t, v),
    /* 펠트를 쓰다듬는 손: 두드림이 아니라 스르륵 일었다 가라앉는 결이다 */
    stroke(t, v = 1) {
      const [at, len] = bank.at.rub[0], s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), T = R(0.34, 0.42);
      s.buffer = bank.buffer; s.playbackRate.value = R(0.6, 0.7); f.type = 'lowpass'; f.frequency.value = R(820, 1050); f.Q.value = 0.5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.5 * v, t + T * 0.42); g.gain.linearRampToValueAtTime(0, t + T);
      s.connect(f); f.connect(g); g.connect(out); s.start(t, at + R(0, len - 0.4), 0.36);
    },
    press: (t, v = 1) => hit('press', t, v, { take: 0 }),
    release: (t, v = 1) => hit('press', t, 0.7 * v, { take: 1, rate: 1.24 }),
    /* 끌리는 종이는 끄지 않고 세기만 바꾼다 */
    rub(t) {
      const [at, len] = bank.at.rub[0], s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = bank.buffer; s.loop = true; s.loopStart = at; s.loopEnd = at + len; f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(out); s.start(t, at + R(0, len - 0.1));
      return { f, g, move(t, speed) { const v = Math.min(1, speed / 1900); g.gain.setTargetAtTime(v < 0.02 ? 0 : MIX.rub.g * v ** 0.95, t, v < 0.02 ? 0.05 : 0.03); f.frequency.setTargetAtTime(800 + 2800 * v, t, 0.04); } };
    },
  };
}
export const NAMES = ['pick', 'fold', 'felt', 'toss', 'slot', 'clack', 'drop', 'lid', 'box', 'flag', 'pat', 'stroke', 'press', 'release'];

/* 누르기 전에도 풀어 둘 수 있게 재생하지 않는 맥락으로 푼다 */
const undo = src => fetch(src).then(r => { if (!r.ok) throw Error(src); return r.arrayBuffer(); }).then(b => new OfflineAudioContext(1, 1, 48000).decodeAudioData(b));
export const loadBank = async (src, at) => { const [buffer, map] = await Promise.all([undo(src), fetch(at).then(r => r.json())]); return { buffer, at: map }; };

export function createSound({ files = {}, bank: [src, at], on = true } = {}) {
  let ac = null, out = null, play = null, rub = null, bank = null, enabled = on, voice = {}, spoke = -9, log = null, wait = [];
  const ready = loadBank(src, at).then(b => { bank = b; if (ac) lay(); }).catch(() => {});
  for (const [k, f] of Object.entries(files)) undo(f).then(b => { voice[k] = b; }).catch(() => {});
  function lay() { if (play || !bank) return; play = desk(ac, out, bank); rub = play.rub(ac.currentTime); }
  function flush() { const t = performance.now(), w = wait; wait = []; if (play) for (const [name, a, when] of w) if (t - when < 180) play[name](ac.currentTime + 0.003, ...a); }
  /* 맥락을 짓는 데 0.1초쯤 걸린다. 처음 쥘 때 멈칫하지 않게 화면이 열리면 지어만 두고, 소리는 손이 닿은 뒤에 깨운다 */
  function build() {
    if (!ac) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ac = new C({ latencyHint: 'interactive' });
      const lim = ac.createDynamicsCompressor();
      lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 8; lim.attack.value = 0.002; lim.release.value = 0.09;
      out = ac.createGain(); out.gain.value = 0.85;
      out.connect(lim); lim.connect(ac.destination);
      lay();
    }
    return ac;
  }
  function wake() {
    if (!enabled || !build()) return null;
    if (ac.state !== 'running') ac.resume().then(flush, () => {});
    return ac;
  }
  const live = () => enabled && ac?.state === 'running' && play;
  return {
    wake, build, ready,
    get on() { return enabled; },
    set(v) { enabled = v; if (!v) rub?.g.gain.setTargetAtTime(0, ac.currentTime, 0.02); else wake(); },
    note(fn) { log = fn; },
    say(name, ...a) { log?.(name, a); if (live()) play[name](ac.currentTime + 0.003, ...a); else if (enabled && ac) wait.push([name, a, performance.now()]); },
    /* 끌리는 종이: 빠를수록 크고 밝다 */
    drag(speed) {
      log?.('drag', [speed]);
      if (!rub || !live()) return;
      rub.move(ac.currentTime, speed);
    },
    /* 몽글의 목소리. 잇달아 나면 시끄러우니 사이를 둔다 */
    voice(k, gain = 0.5, gap = 1.6) {
      log?.(`voice:${k}`, [gain]);
      if (!live() || !voice[k] || ac.currentTime - spoke < gap) return;
      spoke = ac.currentTime;
      const s = ac.createBufferSource(), g = ac.createGain();
      s.buffer = voice[k]; s.playbackRate.value = R(0.98, 1.03); g.gain.value = gain;
      s.connect(g); g.connect(play.out); s.start();
    },
    get voices() { return voice; }, get bank() { return bank; },
  };
}
