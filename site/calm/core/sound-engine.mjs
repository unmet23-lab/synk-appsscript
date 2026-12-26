// SYNK Calm 소리 장치. 앱에 하나뿐인 AudioContext와 아이폰의 무음 스위치, 잠금, 전화를 맡는다.
// 방의 소리(바람, 가야금, 고르릉)는 방이 들고 와 꽂고, 여기서는 곁에 까는 소리 다섯과 이어폰 입체 주파수를 짓는다.
// 정본 규칙: sine과 triangle만, C 펜타토닉 저중역 화음, 넓은 스펙트럼 1/f와 1/f² 노이즈, 2차 Butterworth lowpass, 소프트 tanh 리미터.
// 이미 나고 있는 소리의 변화는 모두 setTargetAtTime으로 잇는다.
import { LAYER_KEYS } from './protocols.mjs';

export const NOISE_TYPES = Object.freeze(['brown', 'pink', 'rain']);
export const NOISE_BUFFER_SEC = 6;
export const LOOP_CROSSFADE_SEC = 0.2;
export const BUTTERWORTH_Q = Math.SQRT1_2;
export const PAD_FILTER_HZ = 420;
export const BINAURAL_GAIN = 0.065;
export const LIMITER_THRESHOLD = Math.pow(10, -3 / 20); // -3dBFS
export const MAX_DRIFT_HZ = 0.12;
export const DRIFT_RATE_HZ = 0.031;
export const ANALYSER_FFT = 2048;
export const TAIL_MS = 2000; // 마지막 소리가 다 사그라들기를 기다리는 시간

const SILENT = 0.0001;
const PARAM_TC = 0.06;

/** 곁에 까는 소리. scale은 다 키웠을 때의 크기, cutoff는 걸러 내는 높이, at은 되풀이가 시작하는 자리(초) */
const BEDS = Object.freeze({
  brown: { noise: 'brown', scale: 0.82, cutoff: 600, at: 0 },
  rain: { noise: 'rain', scale: 0.42, cutoff: 2100, at: 1.3 },
  wind: { noise: 'pink', scale: 0.36, cutoff: 390, at: 3.1, sweep: [0.075, 170] }, // 바람이 천천히 밝아졌다 어두워진다
  train: { noise: 'brown', scale: 0.46, cutoff: 155, at: 4.2, pulse: [0.85, 0.09] }, // 철로의 이음매를 지나는 느린 박자
  pad: { scale: 0.52 },
});
const BED_KEYS = Object.freeze(Object.keys(BEDS));

// breathWave는 방의 소리다. 처음에는 방의 소리만 들리고, 곁 소리는 손님이 켠다
export const DEFAULT_LAYERS = Object.freeze({ brown: 0, rain: 0, wind: 0, train: 0, pad: 0, breathWave: 1 });
export const DEFAULT_MIX = Object.freeze({ binauralEnabled: false, masterVolume: 0.8, layers: DEFAULT_LAYERS });

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const lerp = (a, b, k) => a + (b - a) * k;

export function sanitizeLayers(input, base = DEFAULT_LAYERS) {
  const src = input && typeof input === 'object' ? input : {};
  const out = { ...DEFAULT_LAYERS, ...(base || {}) };
  for (const k of LAYER_KEYS) if (isNum(src[k])) out[k] = clamp01(src[k]);
  return out;
}

export function sanitizeMix(input, base = DEFAULT_MIX) {
  const src = input && typeof input === 'object' ? input : {};
  return {
    binauralEnabled: typeof src.binauralEnabled === 'boolean' ? src.binauralEnabled : Boolean(base.binauralEnabled),
    masterVolume: isNum(src.masterVolume) ? clamp01(src.masterVolume) : base.masterVolume,
    layers: sanitizeLayers(src.layers, base.layers),
  };
}

/** 곁 소리 가운데 가장 크게 깐 것. 아무것도 켜지 않았으면 null */
export function dominantLayerOf(layers) {
  const src = sanitizeLayers(layers);
  return BED_KEYS.reduce((best, k) => (src[k] > (best ? src[best] : 0) ? k : best), null);
}

export function createRng(seed = 0x5eed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeRms(data, targetRms) {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
  const rms = Math.sqrt(sum / Math.max(1, data.length));
  if (rms > 0) {
    const k = targetRms / rms;
    for (let i = 0; i < data.length; i++) data[i] *= k;
  }
  return data;
}

/** 넓은 스펙트럼 노이즈 원본 (brown=1/f², pink=1/f, rain=부드러운 빗소리 결) */
export function generateNoise(type, length, rng = Math.random) {
  const out = new Float32Array(length);
  if (type === 'brown') {
    let last = 0;
    let mean = 0;
    for (let i = 0; i < length; i++) {
      last = (last + 0.02 * (rng() * 2 - 1)) / 1.02;
      out[i] = last;
      mean += last;
    }
    mean /= Math.max(1, length);
    for (let i = 0; i < length; i++) out[i] -= mean;
    return normalizeRms(out, 0.2);
  }
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const w = rng() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  if (type !== 'rain') return normalizeRms(out, 0.2);
  // 아주 부드러운 저밀도 빗방울 포락선(날카로운 클릭 없이 완만한 코사인 펄스)
  const drops = Math.max(8, Math.round(length / 7000));
  for (let d = 0; d < drops; d++) {
    const start = Math.floor(rng() * Math.max(1, length - 420));
    const dur = 180 + Math.floor(rng() * 220);
    const amp = 0.22 + rng() * 0.26;
    let lp = 0;
    for (let j = 0; j < dur && start + j < length; j++) {
      lp = lp * 0.82 + (rng() * 2 - 1) * 0.18;
      out[start + j] += lp * Math.sin((j / dur) * Math.PI) * amp;
    }
  }
  return normalizeRms(out, 0.19);
}

export function makeSeamlessLoop(raw, length, fadeLen) {
  const out = new Float32Array(length);
  out.set(raw.subarray(0, length));
  const f = Math.min(fadeLen, length, raw.length - length);
  for (let i = 0; i < f; i++) {
    const theta = (i / f) * (Math.PI / 2);
    out[i] = raw[length + i] * Math.cos(theta) + raw[i] * Math.sin(theta);
  }
  return out;
}

export function generateLoopChannel(type, sampleRate, rng, seconds = NOISE_BUFFER_SEC) {
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const fadeLen = Math.max(1, Math.round(sampleRate * LOOP_CROSSFADE_SEC));
  return makeSeamlessLoop(generateNoise(type, length + fadeLen, rng), length, fadeLen);
}

export function makeSoftLimiterCurve(size = 2049, threshold = LIMITER_THRESHOLD) {
  const curve = new Float32Array(size);
  const knee = 1 - threshold;
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    const ax = Math.abs(x);
    const y = ax <= threshold ? ax : threshold + knee * Math.tanh((ax - threshold) / knee);
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

export function padVoices(chordHz) {
  const chord = (Array.isArray(chordHz) ? chordHz : []).filter(isNum).filter((f) => f > 0).sort((a, b) => a - b);
  if (!chord.length) chord.push(65.41, 98.0, 130.81, 196.0);
  const triangleHz = chord[0];
  const sineHz = [];
  const candidates = [...chord.slice(1), ...chord.slice(1).map((f) => f * 2), triangleHz * 2, triangleHz * 3];
  for (const f of candidates) {
    if (sineHz.length >= 3) break;
    if (f > 400) continue;
    if (sineHz.every((g) => Math.abs(g - f) > 2) && Math.abs(f - triangleHz) > 2) sineHz.push(f);
  }
  while (sineHz.length < 3) sineHz.push(triangleHz * (sineHz.length + 2));
  return { triangleHz, sineHz };
}

/** 다시 켠 소리가 이만큼 지나도 나지 않으면 남이 소리를 잡고 있는 것이다(통화) */
const STUCK_MS = 1200;

/** 소리 장치가 서 있는 상태. 아이폰은 전화, 알람, 화면 잠금, 다른 앱 뒤에 interrupted로 남는다 */
const HALTED = Object.freeze(['suspended', 'interrupted']);

/**
 * 아이폰은 무음 스위치가 켜져 있으면 웹 소리를 통째로 막는다. 음악 앱과 같은 갈래(playback)로 바꾸면 들리지만, 그동안 다른 앱의 음악은 멈춘다.
 * 이 설정이 없는 브라우저에서는 아무 일도 하지 않는다
 */
function claimSpeaker(on) {
  try {
    const session = globalThis.navigator?.audioSession;
    const type = on ? 'playback' : 'auto';
    if (session && session.type !== type) session.type = type;
  } catch (_) { /* 이 설정을 막은 브라우저 */ }
}

const contextClass = (explicit) => explicit || globalThis.AudioContext || globalThis.webkitAudioContext || null;

function later(fn, ms) {
  const timer = setTimeout(fn, ms);
  timer?.unref?.(); // 시험이 끝난 뒤 노드를 붙들지 않는다
  return timer;
}

/** onCut = 소리가 앱 밖에서 멎으면 true로, 다시 나면 false로 부른다. 받는 쪽이 숨도 함께 멈추고 잇는다 */
export function createSoundEngine({ AudioContextClass, onCut = null } = {}) {
  let ctx = null;
  let graph = null; // 스피커로 나가는 길
  const buffers = {};
  const beds = {}; // 지금 켜 둔 곁 소리
  let ears = null; // 이어폰 입체 주파수
  let room = null; // 꽂혀 있는 방의 소리
  let protocol = null;
  let mix = sanitizeMix();
  let engaged = false; // 숨을 쉬기 시작했는지. 그때부터 스피커를 잡는다
  let running = false; // 숨을 이끄는 중
  let paused = false;
  let resting = false; // 오래 손이 없어 쉬는 중
  let muted = false;
  let fade = 1;
  let breathAt = null; // 앞 숨을 받은 때(소리 장치의 시계)
  let nap = null;
  let before = ''; // 소리 장치의 앞 상태
  let halting = false; // 장치를 앱이 스스로 재우는 중
  let asleep = false; // 재운 뒤로 다시 켜졌다는 소식을 아직 듣지 못했다
  let cut = false; // 소리가 앱 밖에서 멎어 숨도 함께 멈춘 채
  let blocked = false; // 다시 켜 봐도 나지 않아 돌아오기를 기다리는 중
  let watch = null;
  let rang = false; // 이 방에서 숨을 쉬는 동안 소리가 한 번이라도 났는지. 주소로 바로 들어와 소리가 열리기 전에는 눈으로만 쉰다

  const now = () => ctx?.currentTime ?? 0;
  const presetOf = () => protocol?.audioPreset || {};
  const pick = (v, fallback) => (isNum(v) ? v : fallback);

  function setParam(param, value, tc = PARAM_TC) {
    param.setTargetAtTime(value, now(), Math.max(0.001, tc));
  }

  // ---------------------------------------------------------------- 부품
  function gain(value) {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  }
  function lowpass(f) {
    const n = ctx.createBiquadFilter();
    n.type = 'lowpass';
    n.frequency.value = f;
    n.Q.value = BUTTERWORTH_Q;
    return n;
  }
  function osc(type, f) {
    const o = ctx.createOscillator();
    o.type = type === 'triangle' ? 'triangle' : 'sine';
    o.frequency.value = f;
    return o;
  }
  function noise(type) {
    if (!buffers[type]) {
      const sr = ctx.sampleRate;
      const b = ctx.createBuffer(2, Math.round(sr * NOISE_BUFFER_SEC), sr);
      for (const c of [0, 1]) b.copyToChannel(generateLoopChannel(type, sr, createRng(0x1a2b + NOISE_TYPES.indexOf(type) * 2 + c)), c);
      buffers[type] = b;
    }
    return buffers[type];
  }

  function ensureContext() {
    if (ctx) return ctx;
    const Ctor = contextClass(AudioContextClass);
    if (!Ctor) throw new Error('SYNK Calm: AudioContext unavailable');
    ctx = new Ctor();
    before = ctx.state;
    ctx.addEventListener?.('statechange', heed);
    // 방의 소리와 곁 소리 -> 크기 -> 소프트 tanh 리미터 -> 재기 -> 스피커
    const limiter = ctx.createWaveShaper();
    limiter.curve = makeSoftLimiterCurve();
    limiter.oversample = '4x';
    const analyser = ctx.createAnalyser();
    analyser.fftSize = ANALYSER_FFT;
    graph = { room: gain(1), beds: gain(1), master: gain(SILENT), limiter, analyser };
    graph.room.connect(graph.master);
    graph.beds.connect(graph.master);
    graph.master.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(ctx.destination);
    return ctx;
  }

  // ---------------------------------------------------------------- 곁에 까는 소리
  function noiseBed({ noise: type, cutoff, at, sweep, pulse }) {
    const src = ctx.createBufferSource();
    const filter = lowpass(cutoff);
    const beat = gain(pulse ? 1 - pulse[1] : 1);
    const out = gain(SILENT);
    const sources = [src];
    src.buffer = noise(type);
    src.loop = true;
    src.connect(filter);
    filter.connect(beat);
    beat.connect(out);
    for (const [move, param] of [[sweep, filter.frequency], [pulse, beat.gain]]) {
      if (!move) continue;
      const o = osc('sine', move[0]);
      const deep = gain(move[1]);
      o.connect(deep);
      deep.connect(param);
      sources.push(o);
    }
    src.start(now(), at);
    for (const o of sources.slice(1)) o.start(now());
    return { out, sources, filter };
  }

  function padBed() {
    const p = presetOf();
    const { triangleHz, sineHz } = padVoices(p.chordHz);
    const filter = lowpass(PAD_FILTER_HZ);
    const deep = clamp01(pick(p.amDepth, 0.2));
    const swell = gain(1 - deep / 2);
    const am = osc('sine', pick(p.amRateHz, 8));
    const amDeep = gain(deep / 2);
    const drift = osc('sine', DRIFT_RATE_HZ);
    const driftDeep = gain(MAX_DRIFT_HZ);
    const out = gain(SILENT);
    const voices = [osc('triangle', triangleHz), ...sineHz.map((f) => osc('sine', f))];
    voices.forEach((o, i) => { const v = gain([0.34, 0.26, 0.2, 0.15][i]); o.connect(v); v.connect(filter); });
    filter.connect(swell);
    swell.connect(out);
    am.connect(amDeep);
    amDeep.connect(swell.gain);
    drift.connect(driftDeep);
    driftDeep.connect(voices[0].frequency);
    const sources = [...voices, am, drift];
    for (const o of sources) o.start(now());
    return { out, sources, voices, swell, am, amDeep };
  }

  function drop(set, key) {
    const gone = set[key];
    delete set[key];
    for (const s of gone.sources) { try { s.stop(); } catch (_) { /* 이미 끝난 소리 */ } }
    gone.out.disconnect();
  }

  function setBed(key, level, tc) {
    const target = level * BEDS[key].scale;
    if (!beds[key]) {
      if (target <= 0) return;
      beds[key] = key === 'pad' ? padBed() : noiseBed(BEDS[key]);
      beds[key].out.connect(graph.beds);
    }
    const bed = beds[key];
    clearTimeout(bed.timer);
    setParam(bed.out.gain, target, tc);
    if (target <= 0) bed.timer = later(() => drop(beds, key), 1500); // 끈 소리는 다 사그라든 뒤 치운다
  }

  function setEars(on, tc) {
    if (!ears) {
      if (!on) return;
      const p = presetOf();
      const carrier = pick(p.binauralCarrierHz, 150);
      const out = gain(SILENT);
      const merger = ctx.createChannelMerger(2);
      const sources = [osc('sine', carrier), osc('sine', carrier + pick(p.binauralBeatHz, 8))];
      sources.forEach((o, i) => { o.connect(merger, 0, i); o.start(now()); });
      merger.connect(out);
      out.connect(graph.beds);
      ears = { out, sources };
    }
    clearTimeout(ears.timer);
    setParam(ears.out.gain, on ? BINAURAL_GAIN : 0, tc);
    if (!on) { const gone = ears; ears.timer = later(() => { if (ears === gone) ears = null; drop({ gone }, 'gone'); }, 1500); }
  }

  /** 장면이 바뀌면 화음과 이어폰 주파수도 그 장면의 것으로 옮겨 간다 */
  function tune(tc) {
    const p = presetOf();
    if (beds.pad) {
      const { voices, swell, am, amDeep } = beds.pad;
      const { triangleHz, sineHz } = padVoices(p.chordHz);
      const deep = clamp01(pick(p.amDepth, 0.2));
      [triangleHz, ...sineHz].forEach((f, i) => setParam(voices[i].frequency, f, tc));
      setParam(swell.gain, 1 - deep / 2, tc);
      setParam(amDeep.gain, deep / 2, tc);
      setParam(am.frequency, pick(p.amRateHz, 8), tc);
    }
    if (beds.brown) setParam(beds.brown.filter.frequency, pick(p.lowpassStartHz, 600), tc);
    if (ears) {
      const carrier = pick(p.binauralCarrierHz, 150);
      setParam(ears.sources[0].frequency, carrier, tc);
      setParam(ears.sources[1].frequency, carrier + pick(p.binauralBeatHz, 8), tc);
    }
  }

  // ---------------------------------------------------------------- 크기와 스피커
  const masterTarget = () => (paused || resting || muted ? SILENT : Math.max(SILENT, mix.masterVolume * fade));

  function applyLevels(tc = PARAM_TC) {
    if (!graph) return;
    setParam(graph.room.gain, mix.layers.breathWave, tc);
    for (const key of BED_KEYS) setBed(key, room ? mix.layers[key] : 0, tc);
    setEars(Boolean(room) && mix.binauralEnabled, tc);
    setParam(graph.master.gain, masterTarget(), tc);
  }

  /** 손님이 듣고 있는 숨의 소리가 있는지 */
  const loud = () => Boolean(room) && engaged && !resting && !muted && (mix.binauralEnabled || Object.values(mix.layers).some((v) => v > 0));
  /** 들리는 숨을 쉬는 동안만 스피커를 잡는다. 고르는 화면의 소리는 무음 스위치를 따르고, 소리를 끈 손님은 듣던 음악을 이어 듣는다 */
  const holdSpeaker = () => claimSpeaker(loud());
  /** 소리 장치가 깨어 있어야 하는 때 */
  const needed = () => Boolean(room) && !paused && !resting;

  function clearNap() {
    clearTimeout(nap);
    nap = null;
  }

  /**
   * 낼 소리가 없으면 장치를 재운다. 켜 두면 숨이 끝난 뒤에도 배터리를 쓰고, 화면을 잠근 채 잠든 손님의 휴대폰이 깨어 있다.
   * 밖에서 이미 멎었으면 손대지 않는다. 앱이 한 번 더 재우면 잠금 화면의 재생이 듣지 않는다
   */
  function doze(ms) {
    clearNap();
    if (!ctx) return;
    nap = later(() => {
      nap = null;
      if (needed() || ctx?.state !== 'running') return;
      halting = asleep = true;
      Promise.resolve(ctx.suspend()).catch(() => { halting = false; });
    }, ms);
  }

  /**
   * 잠금 화면의 멈춤, 이어폰의 단추, 이어폰을 빼는 일, 전화는 앱에 묻지 않고 소리 장치부터 세운다. 그대로 두면 숨만 소리 없이 흘러간다.
   * 소리를 끄고 눈으로 쉬는 숨은 상관없이 흐른다
   */
  function heed() {
    const was = before;
    before = ctx.state;
    if (before === 'running') {
      halting = asleep = blocked = false;
      rang ||= engaged;
      if (cut || needed()) { cut = false; onCut?.(false); }
      if (!needed()) doze(TAIL_MS); // 전화를 받는 사이에 끝냈거나 멈춘 숨. 장치만 다시 켜졌으니 도로 재운다
    } else if (was === 'running' && HALTED.includes(before)) {
      if (halting) { halting = false; if (needed()) resumeContext(); } // 멈추자마자 이어 한 손님
      else if (needed() && loud()) { cut = true; onCut?.(true); }
    }
  }

  /**
   * 장치를 다시 켠다. 들리던 숨인데 끝내 켜지지 않으면 숨만 소리 없이 흐르지 않게 도로 멈춰 두고, 소리가 돌아오면 함께 잇는다.
   * 아이폰은 드물게, 재운 장치가 멎었는데도 상태는 running으로 남는다. 한 번 더 재웠다 켜야 소리가 돌아온다
   */
  function resumeContext() {
    const stale = asleep && ctx?.state === 'running';
    if (!stale && !HALTED.includes(ctx?.state)) return Promise.resolve();
    clearTimeout(watch);
    watch = later(() => {
      if (!running || !rang || !needed() || !loud() || ctx?.state === 'running') return;
      cut = blocked = true;
      onCut?.(true);
    }, STUCK_MS);
    try {
      if (stale) { halting = true; Promise.resolve(ctx.suspend()).catch(() => undefined); }
      return Promise.resolve(ctx.resume()).catch(() => undefined);
    } catch (_) { return Promise.resolve(); }
  }

  const api = {
    /** 소리 장치만 미리 만든다. 만드는 데 시간이 걸려서 손님이 누르는 순간에 만들면 화면이 멈칫한다. job(장치)이 있으면 그 일도 해 둔다 */
    prime(job = null) {
      try { ensureContext(); } catch (_) { return false; }
      job?.(ctx);
      return true;
    },

    /** 손님이 누른 그 순간에 소리 길부터 연다. 방의 소리는 뒤이어 enter가 짓고, 끝내 오지 않으면 도로 잠든다 */
    open() {
      if (!api.prime()) return;
      resumeContext();
      doze(TAIL_MS);
    },

    /** 방에 들어선다. make(장치, 나갈 곳)가 그 방의 소리를 짓고, 멀리서 다가오듯 들린다. 소리를 낼 수 없는 기기면 null */
    enter(make, p, override) {
      if (!api.prime()) return null;
      api.leave();
      clearNap();
      protocol = p;
      mix = sanitizeMix(override, mix);
      engaged = running = paused = resting = cut = blocked = rang = false;
      fade = 1;
      breathAt = null;
      const out = gain(0);
      out.connect(graph.room);
      room = { out, sound: make(ctx, out) };
      setParam(out.gain, 1, 0.45);
      holdSpeaker();
      applyLevels(0.2);
      resumeContext();
      return room.sound;
    },

    /** 방을 나선다. 소리가 물러난 뒤에 방의 소리를 뽑고 스피커를 놓고 장치를 재운다 */
    leave() {
      if (!room) return;
      const gone = room;
      room = null;
      engaged = running = paused = resting = cut = blocked = rang = false;
      setParam(gone.out.gain, 0, 0.12);
      for (const key of BED_KEYS) setBed(key, 0, 0.12);
      setEars(false, 0.12);
      later(() => { gone.sound.stop?.(); gone.out.disconnect(); holdSpeaker(); }, 900);
      doze(TAIL_MS);
    },

    /** 손을 대 숨을 쉬기 시작했거나(true) 고르는 화면으로 돌아왔다(false) */
    engage(on) {
      if (!room) return;
      engaged = Boolean(on);
      rang = engaged && (rang || ctx?.state === 'running'); // 통화 중에 소리를 고쳐도 들리던 숨은 들리던 숨이다
      if (!on) { running = paused = false; fade = 1; }
      api.wake();
      holdSpeaker();
      applyLevels(0.2);
    },

    start(p, override) {
      if (!p) throw new Error('SYNK Calm: protocol required');
      protocol = p;
      mix = sanitizeMix(override, mix);
      running = engaged = true;
      paused = resting = cut = blocked = false;
      rang ||= ctx?.state === 'running';
      fade = 1;
      breathAt = null;
      if (!room) return Promise.resolve();
      clearNap();
      holdSpeaker();
      tune(0.2);
      applyLevels(0.25);
      return resumeContext();
    },

    pause() {
      if (!running || paused) return;
      paused = true;
      if (!graph) return;
      setParam(graph.master.gain, SILENT, 0.08);
      doze(320);
    },

    resume() {
      if (!running || !paused) return Promise.resolve();
      paused = cut = blocked = false;
      if (!graph) return Promise.resolve();
      clearNap();
      const waking = resumeContext();
      setParam(graph.master.gain, masterTarget(), 0.15);
      return waking;
    },

    /** 숨이 끝났다. 끝 음과 방의 울림이 이어지게 방의 소리는 그대로 둔다 */
    stop() {
      const silent = paused;
      running = paused = cut = blocked = false;
      breathAt = null;
      if (!silent || !room) return; // 멈춘 채 그만두면 재워 둔 장치를 다시 켜서 끝 음을 낸다
      clearNap();
      resumeContext();
      setParam(graph.master.gain, masterTarget(), 0.2);
    },

    /** ms 뒤에도 손길이 없으면 소리를 거두고 장치를 재운다. 다음 손길(wake)에 다시 켜진다 */
    rest(ms = 0) {
      if (!room || running) return;
      const settle = () => {
        resting = true;
        setParam(graph.master.gain, SILENT, 0.5);
        doze(TAIL_MS);
        later(() => { if (resting) holdSpeaker(); }, TAIL_MS);
      };
      clearNap();
      if (ms > 0) nap = later(settle, ms); else settle();
    },

    /** 소리가 나야 할 때인데 장치가 멎어 있으면 다시 켠다. 멈춘 숨의 소리는 그대로 둔다 */
    wake() {
      if (!room || paused) return Promise.resolve();
      if (resting) {
        resting = false;
        if (!running) fade = 1; // 밤의 전환을 마친 뒤 다시 손을 댄 손님은 깨어 있다
        holdSpeaker();
        applyLevels(0.3);
      }
      clearNap();
      return resumeContext();
    },

    mute(on) {
      muted = Boolean(on);
      if (!graph) return;
      holdSpeaker();
      setParam(graph.master.gain, masterTarget(), 0.1);
      if (!muted) api.wake();
    },

    setMode(p) {
      protocol = p;
      if (graph) tune(0.4);
    },

    setMix(partial) {
      mix = sanitizeMix(partial, mix);
      if (room) { holdSpeaker(); applyLevels(0.08); }
      return api.getMix();
    },

    /** 이끄는 숨을 따라 곁 소리의 밝기와 떨림이 함께 움직이고, 밤의 전환에서는 끝으로 갈수록 잦아든다 */
    updateBreath({ amount = 0, progress = 0, fade: next = 1 } = {}) {
      fade = clamp01(next);
      if (!running || !graph) return;
      const p = presetOf();
      const t = now();
      // 화면이 꺼져 숨이 1초에 한 번만 올 때는 그만큼 느리게 따라가, 소리가 계단처럼 튀지 않는다
      const slow = breathAt === null ? 0 : Math.min(0.6, Math.max(0, t - breathAt) * 0.5);
      breathAt = t;
      const glide = (tc) => Math.max(tc, slow);
      if (beds.brown) setParam(beds.brown.filter.frequency, lerp(pick(p.lowpassStartHz, 600), pick(p.lowpassEndHz, 600), progress) * (0.85 + 0.3 * amount), glide(0.12));
      if (beds.pad) setParam(beds.pad.am.frequency, lerp(pick(p.amRateHz, 8), pick(p.amEndRateHz, 8), progress), glide(0.2));
      if (!paused) setParam(graph.master.gain, masterTarget(), glide(0.1));
    },

    getMix: () => ({ ...mix, layers: { ...mix.layers } }),
    /** 방의 소리가 지금 나고 있는지 */
    get on() { return ctx?.state === 'running'; },
    /** 손님이 듣고 있는 숨의 소리. at은 소리 장치가 지나온 초, on은 지금 나고 있는지. 들을 소리가 없거나 아직 한 번도 나지 않았으면 null */
    get heard() { return ctx && rang && loud() ? { on: ctx.state === 'running', at: ctx.currentTime } : null; },
    /** 다시 켜 봐도 소리가 나지 않아 기다리는 중인지 */
    get blocked() { return blocked; },
    get muted() { return muted; },
    get resting() { return resting; },
    get room() { return room?.sound ?? null; },
    get tap() { return graph?.analyser ?? null; },
    get graph() { return graph; },

    getTelemetry() {
      let level = 0;
      if (graph) {
        const wave = new Float32Array(graph.analyser.fftSize);
        graph.analyser.getFloatTimeDomainData(wave);
        level = Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
      }
      return {
        open: Boolean(room), engaged, running, paused, resting, muted, fade, level,
        contextState: ctx?.state ?? null,
        protocolId: protocol?.id ?? null,
        mix: api.getMix(),
        masterGain: graph?.master.gain.value ?? null,
        beds: Object.keys(beds),
        binaural: Boolean(ears),
      };
    },

    destroy() {
      api.leave();
      clearNap();
      claimSpeaker(false);
      ctx?.removeEventListener?.('statechange', heed); // 닫은 뒤에 오는 알림은 받지 않는다
      Promise.resolve(ctx?.close?.()).catch(() => undefined);
      ctx = null;
      graph = null;
    },
  };

  return api;
}
