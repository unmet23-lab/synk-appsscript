// 두 옷의 소리가 함께 쓰는 책상: 녹음을 받아 푸는 자리, 마지막에 크기를 고르는 자리, 엔진, 굴의 울림.
import { clamp, mix } from './road.mjs';
import { get } from './view/art.mjs';

/** 소리표(이름마다 시작 t와 길이 d)에 적힌 마지막 소리가 끝나는 때 */
export const last = (marks) => Math.max(...Object.values(marks).map((m) => m.t + m.d));
/** 녹음 하나를 받아 푼다. 낮은 표본율로 풀어 기억을 아낀다. 가운데서 끊겨 온 파일도 앞부분은 멀쩡히 풀리니, till(초, 약속이어도 된다)까지 들어 있는지 보고 모자라면 새로 받는다 */
export const reel = (name, base, rate, till = 0, ch = 1) => { const long = Promise.resolve(till).catch(() => 0); return get(name, async (r) => {          // 소리표를 못 받은 것은 여기서 바로 받아 둔다. 녹음까지 못 받으면 아무도 안 받은 실패가 앱으로 샌다
  const O = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext, b = await r.arrayBuffer(); let c; try { c = new O(ch, 1, rate); } catch { c = new O(ch, 1, 44100); }
  const wave = await new Promise((ok, no) => { const p = c.decodeAudioData(b, ok, no); p?.then?.(ok, no); }), need = await long; if (wave.duration < need - 0.1) throw new Error(`${name}이 ${wave.duration.toFixed(1)}초에서 끊겼다`); return wave;
}, base); };

/** 이어 도는 소리 하나. 소리표에 없는 이름이면 소리 없이 돌아, 한 줄이 빠져도 판이 멈추지 않는다 */
export function loop(ctx, N, data, name, t) { const m = data.sm[name], s = ctx.createBufferSource(), g = N('Gain', { gain: 0 }); if (m) Object.assign(s, { buffer: data.sb, loop: true, loopStart: m.t, loopEnd: m.t + m.d }); s.start(t, m?.t ?? 0); return { s, g }; }

/** 마지막 뚜껑: 0.7까지는 그대로 두고, 그 위는 0.93을 넘지 않게 둥글게 눕힌다 */
export const lid = () => { const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.23 * Math.tanh((a - 0.7) / 0.23)); } return c; };

/** 모든 소리가 지나는 마지막 자리. 누르개는 스스로 크기를 올려 붙이니 last로 되돌린다 */
export function master(ctx, N, { gain, last }) {
  const out = N('Gain', { gain }), lim = N('DynamicsCompressor', { threshold: -7, knee: 6, ratio: 5, attack: 0.004, release: 0.2 }), roof = N('WaveShaper', { oversample: '2x' }); roof.curve = lid();
  out.connect(lim); lim.connect(N('Gain', { gain: last })).connect(roof).connect(ctx.destination); return out;
}

/** 엔진. 단이 바뀔 때마다 한 번 숨을 고른다. 두 옷의 차가 함께 쓴다. ring(이름, ...거치는 마디)은 이어 도는 소리 하나를 틀고, to(값, 목표, 빠르기)는 그 값을 옮긴다. loud는 옷마다의 크기다 */
export function motor(N, ring, to, loud = 1) {
  const STEPS = [0, 11, 19, 27.5, 36, 60], drive = N('WaveShaper', { oversample: '2x' }), c = new Float32Array(513); for (let i = 0; i < 513; i++) { const x = i / 256 - 1; c[i] = Math.tanh(x * 2.6 + 0.12) - 0.119; } drive.curve = c;
  const top = N('BiquadFilter', { type: 'lowpass', frequency: 1800, Q: 0.4 }), eng = ring('engine', N('Gain', { gain: 1.5 }), drive, N('BiquadFilter', { type: 'highpass', frequency: 130, Q: 0.6 }), N('BiquadFilter', { type: 'peaking', frequency: 520, Q: 0.7, gain: 5 }), top), eng2 = ring('engine', N('BiquadFilter', { type: 'highpass', frequency: 240 })); let gear = 0, rpm = 0.3;
  return {
    eng, eng2,
    /** 서서 낮게 가르랑거린다 */
    idle() { to(eng.r, 1.02, 0.1); to(eng.g, 0.10 * loud, 0.5); to(top.frequency, 1000, 0.1); },
    step(g, dt) {
      const v = g.v; while (gear < 4 && v > STEPS[gear + 1] + 0.6) gear++; while (gear > 0 && v < STEPS[gear] - 1.2) gear--; const want = 0.34 + 0.62 * clamp((v - STEPS[gear]) / (STEPS[gear + 1] - STEPS[gear]), 0, 1) + g.boost * 0.030 + g.slip * 0.12; rpm += (want - rpm) * (1 - Math.exp(-dt / 0.09)); const load = clamp(0.55 + g.boost * 0.04 + (v < want ? 0.2 : 0), 0, 1);
      to(eng.r, 1.36 + rpm * 1.54, 0.03); to(eng2.r, 2.1 + rpm * 2.6, 0.03); to(eng.g, mix(0.12, 0.25, load) * (0.34 + 0.66 * rpm) * mix(0.55, 1, clamp(v / 22, 0, 1)) * (1 + g.boost * 0.03) * loud, 0.06); to(eng2.g, 0.10 * load * rpm * loud, 0.06); to(top.frequency, 900 + rpm * 2100, 0.06);
    },
  };
}

/** 한 판의 소리를 거둔다. 문을 살짝 닫고(뚝 끊기는 소리가 나지 않게. tau가 크면 천천히) 울리던 것을 멈춘다. 소리 판이 자고 있으면 줄일 새가 없으니 바로 떼어 낸다. 그러지 않으면 깨어날 때 옛 말이 이어서 들린다 */
export function hang(out, all, t, tau = 0.015) { if (out.context.state !== 'running' && !out.context.startRendering) { out.disconnect(); for (const s of all) try { s?.stop(); } catch { /* 이미 멈췄다 */ } return; } out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, tau); for (const s of all) try { s?.stop(t + tau * 4 + 0.04); } catch { /* 이미 멈췄다 */ } }

const rooms = new WeakMap();
/** 굴의 울림: 벽에서 되돌아오는 몇 겹(taps: [초, 크기])과 잦아드는 꼬리. 다시 달릴 때마다 셈하지 않게 소리 판마다 하나만 짓는다 */
export function cave(ctx, { long, fade, dark, taps, seed }) {
  if (rooms.has(ctx)) return rooms.get(ctx); const R = ctx.sampleRate, n = Math.floor(R * long), b = ctx.createBuffer(2, n, R), r = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
  for (let c = 0; c < 2; c++) { const a = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / R; l += (r() - l) * mix(dark[0], dark[1], Math.min(1, t / dark[2])); a[i] = l * Math.exp(-t * fade) * Math.min(1, t / 0.011); } for (const [t, g] of taps) a[Math.floor((t + c * 0.004) * R)] += g; } rooms.set(ctx, b); return b;
}
