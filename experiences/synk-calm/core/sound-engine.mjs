// SYNK Calm 사운드 엔진 v2. UI와 분리된 프로덕션 Web Audio 그래프.
// 정본 규칙: sine/triangle만, C 펜타토닉 저중역, 넓은 스펙트럼 1/f와 1/f² 노이즈,
// 2차 Butterworth lowpass, 소프트 tanh 리미터. 모든 파라미터 변화는 setTargetAtTime.
import { LAYER_KEYS, INTENSITY_LEVELS, INTENSITY_IDS } from './protocols.mjs';

export const NOISE_TYPES = Object.freeze(['brown', 'pink', 'hybrid']);
export const NOISE_BUFFER_SEC = 6;
export const LOOP_CROSSFADE_SEC = 0.2;
export const BUTTERWORTH_Q = Math.SQRT1_2;
export const PAD_FILTER_HZ = 420;
export const BINAURAL_ON_GAIN = 0.065;
export const BINAURAL_OFF_GAIN = 0.0001;
export const MODE_CROSSFADE_SEC = 0.5;
export const LIMITER_THRESHOLD = Math.pow(10, -3 / 20); // -3dBFS
export const MAX_DRIFT_HZ = 0.12;
export const DRIFT_RATE_HZ = 0.031;
export const ANALYSER_FFT = 256;
export const ANALYSER_SMOOTHING = 0.85;

const SILENT = 0.0001;
const PARAM_TC = 0.06;
const NOISE_BUS_SCALE = 0.82;
const RAIN_BUS_SCALE = 0.42;
const WIND_BUS_SCALE = 0.36;
const TRAIN_BUS_SCALE = 0.46;
const PAD_BUS_SCALE = 0.52;
const BREATH_BUS_SCALE = 0.6;
const PREVIEW_GAIN = 0.24; // 약 -12dB
const TAIL_MS = 2000; // 마지막 소리가 다 사그라들기를 기다리는 시간

export const DEFAULT_LAYERS = Object.freeze({
  brown: 0.55,
  rain: 0.2,
  wind: 0.0,
  train: 0.0,
  pad: 0.45,
  breathWave: 0.6,
});

export const DEFAULT_MIX = Object.freeze({
  noiseType: 'brown',
  noiseLevel: 0.55,
  padLevel: 0.45,
  breathWaveLevel: 0.6,
  binauralEnabled: false,
  masterVolume: 0.8,
  intensity: 'balanced',
  layers: DEFAULT_LAYERS,
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function sanitizeLayers(input, base = DEFAULT_LAYERS) {
  const src = input && typeof input === 'object' ? input : {};
  const out = { ...DEFAULT_LAYERS, ...(base || {}) };
  for (const k of LAYER_KEYS) {
    if (isNum(src[k])) out[k] = clamp01(src[k]);
  }
  return out;
}

export function sanitizeMix(input, base = DEFAULT_MIX) {
  const src = input && typeof input === 'object' ? input : {};
  const baseLayers = sanitizeLayers(base && base.layers ? base.layers : DEFAULT_LAYERS);
  const out = { ...DEFAULT_MIX, ...base, layers: { ...baseLayers } };

  if (NOISE_TYPES.includes(src.noiseType)) out.noiseType = src.noiseType;
  if (INTENSITY_IDS.includes(src.intensity)) out.intensity = src.intensity;
  for (const k of ['noiseLevel', 'padLevel', 'breathWaveLevel', 'masterVolume']) {
    if (isNum(src[k])) out[k] = clamp01(src[k]);
  }
  if (typeof src.binauralEnabled === 'boolean') out.binauralEnabled = src.binauralEnabled;

  // layers 직접 갱신 vs 기존 단축 필드(noiseLevel/padLevel/breathWaveLevel) 양방향 정합
  if (src.layers && typeof src.layers === 'object') {
    out.layers = sanitizeLayers(src.layers, out.layers);
    if (isNum(src.layers.pad)) out.padLevel = out.layers.pad;
    if (isNum(src.layers.breathWave)) out.breathWaveLevel = out.layers.breathWave;
    if (isNum(src.layers.brown)) out.noiseLevel = out.layers.brown;
  } else {
    if (isNum(src.padLevel)) out.layers.pad = out.padLevel;
    if (isNum(src.breathWaveLevel)) out.layers.breathWave = out.breathWaveLevel;
    if (isNum(src.noiseLevel)) out.layers.brown = out.noiseLevel;
  }
  return out;
}

export function mixFromProtocol(protocol, override) {
  const p = (protocol && protocol.audioPreset) || {};
  const pLayers = protocol && protocol.defaultLayers ? sanitizeLayers(protocol.defaultLayers) : sanitizeLayers({
    brown: isNum(p.noiseLevel) ? p.noiseLevel : DEFAULT_LAYERS.brown,
    rain: p.noiseType === 'pink' ? 0.45 : p.noiseType === 'hybrid' ? 0.28 : 0.15,
    wind: 0,
    train: 0,
    pad: isNum(p.padLevel) ? p.padLevel : DEFAULT_LAYERS.pad,
    breathWave: isNum(p.breathWaveLevel) ? p.breathWaveLevel : DEFAULT_LAYERS.breathWave,
  });
  const base = sanitizeMix({
    noiseType: p.noiseType,
    noiseLevel: isNum(p.noiseLevel) ? p.noiseLevel : pLayers.brown,
    padLevel: pLayers.pad,
    breathWaveLevel: pLayers.breathWave,
    intensity: 'balanced',
    layers: pLayers,
  });
  // 하위 호환: protocol.audioPreset.noiseLevel을 기본 noiseLevel로 보존
  if (isNum(p.noiseLevel)) base.noiseLevel = clamp01(p.noiseLevel);
  return sanitizeMix(override, base);
}

export function dominantLayerOf(layers) {
  const src = sanitizeLayers(layers);
  const candidates = ['brown', 'rain', 'wind', 'train', 'pad'];
  let best = 'brown';
  let bestVal = -1;
  for (const k of candidates) {
    if (src[k] > bestVal) {
      bestVal = src[k];
      best = k;
    }
  }
  return best;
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

/** 넓은 스펙트럼 노이즈 원본 생성 (brown=1/f², pink=1/f, hybrid=혼합, rain=부드러운 빗소리 결) */
export function generateNoise(type, length, rng = Math.random) {
  const out = new Float32Array(length);
  if (type === 'pink' || type === 'hybrid' || type === 'rain') {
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
    if (type === 'rain') {
      // 아주 부드러운 저밀도 빗방울 포락선(날카로운 클릭 없이 완만한 코사인 펄스)
      const drops = Math.max(8, Math.round(length / 7000));
      for (let d = 0; d < drops; d++) {
        const start = Math.floor(rng() * Math.max(1, length - 420));
        const dur = 180 + Math.floor(rng() * 220);
        const amp = 0.22 + rng() * 0.26;
        let lp = 0;
        for (let j = 0; j < dur && start + j < length; j++) {
          const env = Math.sin((j / dur) * Math.PI);
          lp = lp * 0.82 + (rng() * 2 - 1) * 0.18;
          out[start + j] += lp * env * amp;
        }
      }
      normalizeRms(out, 0.19);
      return out;
    }
    normalizeRms(out, 0.2);
  }
  if (type === 'brown' || type === 'hybrid') {
    const brown = new Float32Array(length);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const w = rng() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      brown[i] = last;
    }
    let mean = 0;
    for (let i = 0; i < length; i++) mean += brown[i];
    mean /= Math.max(1, length);
    for (let i = 0; i < length; i++) brown[i] -= mean;
    normalizeRms(brown, 0.2);
    if (type === 'brown') return brown;
    for (let i = 0; i < length; i++) out[i] = 0.6 * brown[i] + 0.4 * out[i];
    normalizeRms(out, 0.2);
  }
  return out;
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
  } catch (_) { /* 무시 */ }
}

function resolveAudioContextClass(explicit) {
  if (explicit) return explicit;
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  return g.AudioContext || g.webkitAudioContext || null;
}

/** onCut = 소리가 앱 밖에서 멎으면 true로, 다시 나면 false로 부른다. 받는 쪽이 숨도 함께 멈추고 잇는다 */
export function createSoundEngine({ AudioContextClass, onCut = null } = {}) {
  let ctx = null;
  let nodes = null;
  let buffers = null;
  let running = false;
  let paused = false;
  let previewing = false;
  let protocol = null;
  let mix = sanitizeMix(DEFAULT_MIX);
  let lastBreath = null;
  let breathAt = null; // 앞 숨을 받은 때(소리 장치의 시계)
  let fadeGain = 1;
  let suspendTimer = null;
  let before = ''; // 소리 장치의 앞 상태
  let halting = false; // 장치를 앱이 스스로 재우는 중
  let cut = false; // 소리가 앱 밖에서 멎어 숨도 함께 멈춘 채
  let modeChanges = 0;
  const fallbacks = { waveShaper: false, merger: false, analyser: false };

  const now = () => (ctx && isNum(ctx.currentTime) ? ctx.currentTime : 0);

  function setParam(param, value, tc = PARAM_TC) {
    if (!param || !isNum(value)) return;
    if (typeof param.setTargetAtTime === 'function') {
      try {
        param.setTargetAtTime(value, now(), Math.max(0.001, tc));
        return;
      } catch (_) { /* 폴백 */ }
    }
    param.value = value;
  }

  function initParam(param, value) {
    if (!param || !isNum(value)) return;
    param.value = value;
    if (typeof param.setValueAtTime === 'function') {
      try { param.setValueAtTime(value, now()); } catch (_) { /* 무시 */ }
    }
  }

  const connect = (a, b, out, input) => {
    if (!a || !b || typeof a.connect !== 'function') return;
    if (out !== undefined) a.connect(b, out, input);
    else a.connect(b);
  };
  const safeStart = (n, when, offset) => {
    if (n && typeof n.start === 'function') {
      try {
        if (offset !== undefined) n.start(when, offset);
        else n.start(when);
      } catch (_) { /* 무시 */ }
    }
  };
  const safeStop = (n, when) => {
    if (n && typeof n.stop === 'function') {
      try { n.stop(when); } catch (_) { /* 무시 */ }
    }
  };
  const safeDisconnect = (n) => {
    if (n && typeof n.disconnect === 'function') {
      try { n.disconnect(); } catch (_) { /* 무시 */ }
    }
  };

  function ensureContext() {
    if (ctx) return ctx;
    const Ctor = resolveAudioContextClass(AudioContextClass);
    if (!Ctor) throw new Error('SYNK Calm: AudioContext unavailable');
    ctx = new Ctor();
    before = ctx.state;
    ctx.addEventListener?.('statechange', heed);
    return ctx;
  }

  function ensureBuffers() {
    if (buffers) return buffers;
    const sr = isNum(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 48000;
    const length = Math.max(1, Math.round(sr * NOISE_BUFFER_SEC));
    buffers = {};
    let seed = 0x1a2b;
    for (const type of [...NOISE_TYPES, 'rain']) {
      const buf = ctx.createBuffer(2, length, sr);
      for (let ch = 0; ch < 2; ch++) {
        const data = generateLoopChannel(type, sr, createRng(seed++));
        if (typeof buf.copyToChannel === 'function') buf.copyToChannel(data, ch);
        else buf.getChannelData(ch).set(data);
      }
      buffers[type] = buf;
    }
    return buffers;
  }

  function lowpass(freq) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    initParam(f.frequency, freq);
    initParam(f.Q, BUTTERWORTH_Q);
    return f;
  }

  function gain(value) {
    const g = ctx.createGain();
    initParam(g.gain, value);
    return g;
  }

  function osc(type, freq) {
    const o = ctx.createOscillator();
    o.type = type === 'triangle' ? 'triangle' : 'sine';
    initParam(o.frequency, freq);
    return o;
  }

  function makeNoiseVoice(type, target, offset = 0, startGain = 1) {
    const src = ctx.createBufferSource();
    src.buffer = buffers[type] || buffers.brown;
    src.loop = true;
    const g = gain(startGain);
    connect(src, g);
    connect(g, target);
    safeStart(src, now(), offset);
    return { type, src, gain: g };
  }

  const presetOf = (p) => (p && p.audioPreset) || {};
  const intensitySpec = () => INTENSITY_LEVELS[mix.intensity] || INTENSITY_LEVELS.balanced;
  const effectiveAmDepth = (p) => {
    const base = isNum(presetOf(p).amDepth) ? clamp01(presetOf(p).amDepth) : 0.2;
    return Math.min(0.36, Math.max(0.06, base * intensitySpec().amMultiplier));
  };

  const noiseLevelTarget = () => clamp01(mix.layers.brown) * NOISE_BUS_SCALE;
  const rainLevelTarget = () => clamp01(mix.layers.rain) * RAIN_BUS_SCALE;
  const windLevelTarget = () => clamp01(mix.layers.wind) * WIND_BUS_SCALE;
  const trainLevelTarget = () => clamp01(mix.layers.train) * TRAIN_BUS_SCALE;
  const padLevelTarget = () => clamp01(mix.layers.pad) * PAD_BUS_SCALE;
  const masterTarget = () => {
    if (paused) return SILENT;
    const base = previewing ? PREVIEW_GAIN : mix.masterVolume * fadeGain;
    return Math.max(SILENT, base);
  };
  const breathGainTarget = (bv) => {
    const mult = intensitySpec().breathMultiplier;
    return Math.min(1, clamp01(mix.layers.breathWave) * mult) * BREATH_BUS_SCALE * (0.12 + 0.88 * bv);
  };

  function buildGraph(p) {
    const preset = presetOf(p);
    const t = now();
    const n = {};

    // 마스터 출력단: bus -> masterGain -> 소프트 tanh 리미터 -> analyser -> destination
    n.bus = gain(1);
    n.masterGain = gain(SILENT);
    connect(n.bus, n.masterGain);
    let tail = n.masterGain;
    if (typeof ctx.createWaveShaper === 'function') {
      n.limiter = ctx.createWaveShaper();
      n.limiter.curve = makeSoftLimiterCurve();
      n.limiter.oversample = '4x';
      connect(tail, n.limiter);
      tail = n.limiter;
    } else fallbacks.waveShaper = true;
    if (typeof ctx.createAnalyser === 'function') {
      n.analyser = ctx.createAnalyser();
      n.analyser.fftSize = ANALYSER_FFT;
      n.analyser.smoothingTimeConstant = ANALYSER_SMOOTHING;
      connect(tail, n.analyser);
      tail = n.analyser;
    } else fallbacks.analyser = true;
    connect(tail, ctx.destination);

    // 1. 주 노이즈(깊은 폭포 저음 / 선택 noiseType) 레이어
    n.noiseFilter = lowpass(isNum(preset.lowpassStartHz) ? preset.lowpassStartHz : 600);
    n.noiseGain = gain(SILENT);
    connect(n.noiseFilter, n.noiseGain);
    connect(n.noiseGain, n.bus);
    n.noiseVoice = makeNoiseVoice(mix.noiseType, n.noiseFilter, 0, 1);
    n.retiredNoise = [];

    // 1-b. 처마 위 빗소리 레이어 (2.1kHz 부드러운 로우패스)
    n.rainFilter = lowpass(2100);
    n.rainGain = gain(SILENT);
    connect(n.rainFilter, n.rainGain);
    connect(n.rainGain, n.bus);
    n.rainVoice = makeNoiseVoice('rain', n.rainFilter, 1.3, 1);

    // 1-c. 새벽 숲 바람 레이어 (광대역 핑크 + 0.075Hz 초저속 로우패스 스윕)
    n.windFilter = lowpass(390);
    n.windGain = gain(SILENT);
    connect(n.windFilter, n.windGain);
    connect(n.windGain, n.bus);
    n.windVoice = makeNoiseVoice('pink', n.windFilter, 3.1, 1);
    n.windLfo = osc('sine', 0.075);
    n.windLfoGain = gain(170);
    connect(n.windLfo, n.windLfoGain);
    connect(n.windLfoGain, n.windFilter.frequency);

    // 1-d. 심야 열차 진동 레이어 (저역 155Hz 럼블 + 0.85Hz 부드러운 사인 리듬)
    n.trainFilter = lowpass(155);
    n.trainPulseGain = gain(0.91);
    n.trainGain = gain(SILENT);
    connect(n.trainFilter, n.trainPulseGain);
    connect(n.trainPulseGain, n.trainGain);
    connect(n.trainGain, n.bus);
    n.trainVoice = makeNoiseVoice('brown', n.trainFilter, 4.2, 1);
    n.trainLfo = osc('sine', 0.85);
    n.trainLfoGain = gain(0.09);
    connect(n.trainLfo, n.trainLfoGain);
    connect(n.trainLfoGain, n.trainPulseGain.gain);

    // 2. 따뜻한 C 펜타토닉 화음 패드 + AM 진폭 변조
    const voices = padVoices(preset.chordHz);
    n.padFilter = lowpass(PAD_FILTER_HZ);
    const amDepth = effectiveAmDepth(p);
    n.amGain = gain(1 - amDepth / 2);
    n.padGain = gain(SILENT);
    connect(n.padFilter, n.amGain);
    connect(n.amGain, n.padGain);
    connect(n.padGain, n.bus);
    n.padOscs = [];
    n.padVoiceGains = [];
    const tri = osc('triangle', voices.triangleHz);
    const triGain = gain(0.34);
    connect(tri, triGain);
    connect(triGain, n.padFilter);
    n.padOscs.push(tri);
    n.padVoiceGains.push(triGain);
    voices.sineHz.forEach((f, i) => {
      const o = osc('sine', f);
      const g = gain([0.26, 0.2, 0.15][i] || 0.15);
      connect(o, g);
      connect(g, n.padFilter);
      n.padOscs.push(o);
      n.padVoiceGains.push(g);
    });
    n.driftOsc = osc('sine', DRIFT_RATE_HZ);
    n.driftGain = gain(MAX_DRIFT_HZ);
    connect(n.driftOsc, n.driftGain);
    connect(n.driftGain, tri.frequency);

    n.amOsc = osc('sine', isNum(preset.amRateHz) ? preset.amRateHz : 8);
    n.amDepthGain = gain(amDepth / 2);
    connect(n.amOsc, n.amDepthGain);
    connect(n.amDepthGain, n.amGain.gain);

    // 3. 호흡 파동 레이어
    n.breathFilter = lowpass(160);
    n.breathGain = gain(SILENT);
    connect(n.breathFilter, n.breathGain);
    connect(n.breathGain, n.bus);
    n.breathVoice = makeNoiseVoice(mix.noiseType === 'pink' ? 'brown' : 'pink', n.breathFilter, 2.7, 1);

    // 4. 이어폰 입체 주파수(바이노럴 보조)
    const carrier = isNum(preset.binauralCarrierHz) ? preset.binauralCarrierHz : 150;
    const beat = isNum(preset.binauralBeatHz) ? preset.binauralBeatHz : 8;
    n.binauralGain = gain(mix.binauralEnabled ? BINAURAL_ON_GAIN : BINAURAL_OFF_GAIN);
    connect(n.binauralGain, n.bus);
    n.binauralL = osc('sine', carrier);
    n.binauralR = osc('sine', carrier + beat);
    if (typeof ctx.createChannelMerger === 'function') {
      n.merger = ctx.createChannelMerger(2);
      connect(n.binauralL, n.merger, 0, 0);
      connect(n.binauralR, n.merger, 0, 1);
      connect(n.merger, n.binauralGain);
    } else if (typeof ctx.createStereoPanner === 'function') {
      fallbacks.merger = true;
      n.panL = ctx.createStereoPanner();
      n.panR = ctx.createStereoPanner();
      initParam(n.panL.pan, -1);
      initParam(n.panR.pan, 1);
      connect(n.binauralL, n.panL);
      connect(n.binauralR, n.panR);
      connect(n.panL, n.binauralGain);
      connect(n.panR, n.binauralGain);
    } else {
      fallbacks.merger = true;
      n.binauralDisabled = true;
    }

    const oscList = [...n.padOscs, n.driftOsc, n.amOsc, n.windLfo, n.trainLfo];
    if (!n.binauralDisabled) oscList.push(n.binauralL, n.binauralR);
    for (const o of oscList) safeStart(o, t);
    n.oscList = oscList;
    return n;
  }

  function applyAmDepth(tc = PARAM_TC) {
    if (!nodes || !protocol) return;
    const amDepth = effectiveAmDepth(protocol);
    setParam(nodes.amGain.gain, 1 - amDepth / 2, tc);
    setParam(nodes.amDepthGain.gain, amDepth / 2, tc);
  }

  /** 시작한 숨에 들리는 소리가 있는지 */
  const loud = () => running && !previewing && (mix.binauralEnabled || Object.values(mix.layers).some((v) => v > 0));
  /** 들리는 숨을 쉬는 동안만 스피커를 잡는다. 첫 화면의 미리 듣기는 무음 스위치를 따르고, 소리를 모두 끈 손님은 듣던 음악을 이어 듣는다 */
  const holdSpeaker = () => claimSpeaker(loud());

  function applyLevels(tc = PARAM_TC) {
    if (!nodes) return;
    holdSpeaker();
    setParam(nodes.noiseGain.gain, noiseLevelTarget(), tc);
    setParam(nodes.rainGain.gain, rainLevelTarget(), tc);
    setParam(nodes.windGain.gain, windLevelTarget(), tc);
    setParam(nodes.trainGain.gain, trainLevelTarget(), tc);
    setParam(nodes.padGain.gain, padLevelTarget(), tc);
    setParam(nodes.binauralGain.gain, mix.binauralEnabled ? BINAURAL_ON_GAIN : BINAURAL_OFF_GAIN, tc);
    setParam(nodes.breathGain.gain, breathGainTarget(lastBreath ? lastBreath.breathValue : 0), tc);
    setParam(nodes.masterGain.gain, masterTarget(), tc);
    applyAmDepth(tc);
  }

  function swapNoise(type) {
    if (!nodes || nodes.noiseVoice.type === type) return;
    const tc = MODE_CROSSFADE_SEC / 4;
    const old = nodes.noiseVoice;
    setParam(old.gain.gain, 0, tc);
    safeStop(old.src, now() + MODE_CROSSFADE_SEC * 1.6);
    nodes.retiredNoise.push(old);
    nodes.noiseVoice = makeNoiseVoice(type, nodes.noiseFilter, 0, 0);
    setParam(nodes.noiseVoice.gain.gain, 1, tc);
    if (nodes.retiredNoise.length > 4) {
      const gone = nodes.retiredNoise.shift();
      safeDisconnect(gone.gain);
    }
  }

  function applyProtocol(p, tc) {
    const preset = presetOf(p);
    const voices = padVoices(preset.chordHz);
    const freqs = [voices.triangleHz, ...voices.sineHz];
    nodes.padOscs.forEach((o, i) => setParam(o.frequency, freqs[i], tc));
    const amDepth = effectiveAmDepth(p);
    setParam(nodes.amGain.gain, 1 - amDepth / 2, tc);
    setParam(nodes.amDepthGain.gain, amDepth / 2, tc);
    if (isNum(preset.amRateHz)) setParam(nodes.amOsc.frequency, preset.amRateHz, tc);
    if (isNum(preset.lowpassStartHz)) setParam(nodes.noiseFilter.frequency, preset.lowpassStartHz, tc);
    const carrier = isNum(preset.binauralCarrierHz) ? preset.binauralCarrierHz : 150;
    const beat = isNum(preset.binauralBeatHz) ? preset.binauralBeatHz : 8;
    setParam(nodes.binauralL.frequency, carrier, tc);
    setParam(nodes.binauralR.frequency, carrier + beat, tc);
  }

  function clearSuspendTimer() {
    if (suspendTimer !== null) {
      clearTimeout(suspendTimer);
      suspendTimer = null;
    }
  }

  /**
   * 낼 소리가 없으면 장치를 재운다. 켜 두면 숨이 끝난 뒤에도 배터리를 쓰고, 화면을 잠근 채 잠든 손님의 휴대폰이 깨어 있다.
   * 밖에서 이미 멎었으면 손대지 않는다. 앱이 한 번 더 재우면 잠금 화면의 재생이 듣지 않는다
   */
  function doze(ms) {
    clearSuspendTimer();
    if (typeof ctx?.suspend !== 'function' || typeof setTimeout !== 'function') return;
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if ((running && !paused) || ctx?.state !== 'running') return;
      halting = true;
      try { Promise.resolve(ctx.suspend()).catch(() => { halting = false; }); } catch (_) { halting = false; }
    }, ms);
    suspendTimer?.unref?.();
  }

  /**
   * 잠금 화면의 멈춤, 이어폰의 단추, 이어폰을 빼는 일, 전화는 앱에 묻지 않고 소리 장치부터 세운다. 그대로 두면 숨만 소리 없이 흘러간다.
   * 소리를 모두 끄고 눈으로 쉬는 숨은 상관없이 흐른다
   */
  function heed() {
    const was = before;
    before = ctx.state;
    if (before === 'running') {
      halting = false;
      if (cut) { cut = false; onCut?.(false); }
      if (!running || paused) doze(TAIL_MS); // 전화를 받는 사이에 끝냈거나 멈춘 숨. 장치만 다시 켜졌으니 도로 재운다
    } else if (was === 'running' && HALTED.includes(before)) {
      if (halting) { halting = false; if (running && !paused) resumeContext(); } // 멈추자마자 이어 한 손님
      else if (!paused && loud()) { cut = true; onCut?.(true); }
    }
  }

  function resumeContext() {
    if (ctx && HALTED.includes(ctx.state) && typeof ctx.resume === 'function') {
      try { return Promise.resolve(ctx.resume()).catch(() => undefined); } catch (_) { return Promise.resolve(); }
    }
    return Promise.resolve();
  }

  function teardown(n, when) {
    const sources = [
      n.noiseVoice.src, n.rainVoice.src, n.windVoice.src, n.trainVoice.src,
      n.breathVoice.src, ...n.retiredNoise.map((v) => v.src), ...n.oscList,
    ];
    for (const s of sources) safeStop(s, when);
    const disconnectAll = () => {
      for (const v of Object.values(n)) {
        if (Array.isArray(v)) v.forEach((x) => { if (x && x.src) { safeDisconnect(x.src); safeDisconnect(x.gain); } else safeDisconnect(x); });
        else if (v && typeof v === 'object' && v.src) { safeDisconnect(v.src); safeDisconnect(v.gain); }
        else safeDisconnect(v);
      }
      holdSpeaker(); // 소리가 다 사그라든 뒤에 스피커를 놓는다
    };
    if (typeof setTimeout === 'function' && when > now()) {
      const timer = setTimeout(disconnectAll, Math.ceil((when - now()) * 1000) + 50);
      if (timer && typeof timer.unref === 'function') timer.unref();
    } else disconnectAll();
  }

  const api = {
    start(p, mixOverride) {
      if (!p) throw new Error('SYNK Calm: protocol required');
      previewing = false;
      cut = false;
      if (running && nodes) {
        api.setMode(p, mixOverride);
        clearSuspendTimer();
        paused = false;
        applyLevels(0.25);
        return resumeContext();
      }
      ensureContext();
      ensureBuffers();
      clearSuspendTimer();
      protocol = p;
      mix = mixFromProtocol(p, mixOverride);
      fadeGain = 1;
      paused = false;
      lastBreath = null;
      nodes = buildGraph(p);
      running = true;
      applyLevels(0.2);
      return resumeContext();
    },

    previewMode(p) {
      if (!p || (running && !previewing)) return Promise.resolve();
      ensureContext();
      ensureBuffers();
      clearSuspendTimer();
      protocol = p;
      mix = mixFromProtocol(p);
      fadeGain = 1;
      paused = false;
      previewing = true;
      if (!nodes) {
        nodes = buildGraph(p);
        running = true;
      } else {
        applyProtocol(p, 0.14);
        swapNoise(mix.noiseType);
      }
      applyLevels(0.16);
      return resumeContext();
    },

    stopPreview() {
      if (!previewing) return;
      previewing = false;
      api.stop();
    },

    /** 호버·선택 시 귀에 거슬리지 않는 극저역 공기 촉감음(순수 sine 1개, -30dB) */
    playSoftTouch(hz = 130.81) {
      if (!ctx || ctx.state !== 'running') return;
      try {
        const t = now();
        const o = osc('sine', Math.max(65, Math.min(260, Number(hz) || 130.81)));
        const g = gain(SILENT);
        connect(o, g);
        connect(g, ctx.destination);
        safeStart(o, t);
        setParam(g.gain, 0.028, 0.025);
        setTimeout(() => {
          setParam(g.gain, SILENT, 0.075);
          safeStop(o, now() + 0.28);
          setTimeout(() => { safeDisconnect(o); safeDisconnect(g); }, 320);
        }, 45);
      } catch (_) { /* 무시 */ }
    },

    /** 장면 진입 GPU 줌인과 동기화되는 저역 공간 스웰(순수 sine + lowpass, 클릭음 0%) */
    playTransitionSwell(baseHz = 98.0) {
      try {
        ensureContext();
        resumeContext();
        const t = now();
        const f0 = Math.max(65, Math.min(180, Number(baseHz) || 98.0));
        const o1 = osc('sine', f0);
        const o2 = osc('triangle', f0 * 1.5);
        const flt = lowpass(320);
        const g = gain(SILENT);
        connect(o1, flt);
        connect(o2, flt);
        connect(flt, g);
        connect(g, ctx.destination);
        safeStart(o1, t);
        safeStart(o2, t);
        setParam(g.gain, 0.065, 0.18);
        setParam(flt.frequency, 520, 0.28);
        setTimeout(() => {
          setParam(g.gain, SILENT, 0.26);
          safeStop(o1, now() + 0.85);
          safeStop(o2, now() + 0.85);
          setTimeout(() => { safeDisconnect(o1); safeDisconnect(o2); safeDisconnect(flt); safeDisconnect(g); }, 950);
        }, 360);
      } catch (_) { /* 무시 */ }
    },

    pause() {
      if (!running || paused) return;
      paused = true;
      setParam(nodes.masterGain.gain, SILENT, 0.08);
      doze(320);
    },

    resume() {
      if (!running || !paused) return Promise.resolve();
      clearSuspendTimer();
      paused = false;
      cut = false;
      const pr = resumeContext();
      setParam(nodes.masterGain.gain, masterTarget(), 0.15);
      return pr;
    },

    /** 소리가 나야 할 때인데 장치가 멎어 있으면 다시 켠다. 멈춘 숨의 소리는 그대로 둔다 */
    wake() {
      return running && !paused ? resumeContext() : Promise.resolve();
    },

    stop() {
      doze(TAIL_MS);
      previewing = false;
      breathAt = null;
      cut = false;
      if (!running || !nodes) {
        running = false;
        paused = false;
        return;
      }
      const n = nodes;
      setParam(n.masterGain.gain, 0, 0.05);
      teardown(n, now() + 0.35);
      nodes = null;
      running = false;
      paused = false;
    },

    setMode(p, mixOverride) {
      if (!p) return;
      protocol = p;
      const nextMix = mixFromProtocol(p, mixOverride);
      if (!running || !nodes) {
        mix = nextMix;
        return;
      }
      modeChanges++;
      const tc = MODE_CROSSFADE_SEC / 4;
      const prevType = mix.noiseType;
      mix = nextMix;
      applyProtocol(p, tc);
      if (mix.noiseType !== prevType) swapNoise(mix.noiseType);
      applyLevels(tc);
    },

    setMix(partial) {
      const prevType = mix.noiseType;
      mix = sanitizeMix(partial, mix);
      if (running && nodes) {
        if (mix.noiseType !== prevType) swapNoise(mix.noiseType);
        applyLevels(0.08);
      }
      return api.getMix();
    },

    setLayers(partialLayers) {
      return api.setMix({ layers: { ...mix.layers, ...(partialLayers || {}) } });
    },

    setIntensity(intensity) {
      return api.setMix({ intensity });
    },

    updateBreath(state) {
      if (!state || typeof state !== 'object') return;
      const bv = isNum(state.breathValue) ? clamp01(state.breathValue) : 0;
      lastBreath = { ...state, breathValue: bv };
      if (isNum(state.fadeGain)) fadeGain = clamp01(state.fadeGain);
      if (!running || !nodes) return;
      const preset = presetOf(protocol);
      const cutoffBase = isNum(state.currentLowpassHz) ? state.currentLowpassHz : (preset.lowpassStartHz || 600);
      // 화면이 꺼져 숨이 1초에 한 번만 올 때는 그만큼 느리게 따라가, 소리가 계단처럼 튀지 않는다
      const t = now();
      const slow = breathAt === null ? 0 : Math.min(0.6, Math.max(0, t - breathAt) * 0.5);
      breathAt = t;
      const glide = (tc) => Math.max(tc, slow);
      setParam(nodes.noiseFilter.frequency, cutoffBase * (0.85 + 0.3 * bv), glide(0.12));
      if (isNum(state.currentAmHz)) setParam(nodes.amOsc.frequency, state.currentAmHz, glide(0.2));
      setParam(nodes.breathFilter.frequency, 160 + bv * 460, glide(0.1));
      setParam(nodes.breathGain.gain, breathGainTarget(bv), glide(0.1));
      if (!paused) setParam(nodes.masterGain.gain, masterTarget(), glide(0.1));
    },

    getMix() {
      return { ...mix, layers: { ...mix.layers } };
    },

    getTelemetry() {
      let level = 0;
      let lowEnergy = 0;
      const waveform = new Float32Array(64);
      if (nodes && nodes.analyser) {
        if (typeof nodes.analyser.getFloatTimeDomainData === 'function') {
          const arr = new Float32Array(nodes.analyser.fftSize || ANALYSER_FFT);
          nodes.analyser.getFloatTimeDomainData(arr);
          let s = 0;
          for (let i = 0; i < arr.length; i++) s += arr[i] * arr[i];
          level = Math.sqrt(s / arr.length);
          const step = Math.max(1, Math.floor(arr.length / 64));
          for (let i = 0; i < 64; i++) waveform[i] = arr[Math.min(arr.length - 1, i * step)] || 0;
        }
        if (typeof nodes.analyser.getByteFrequencyData === 'function') {
          const bins = new Uint8Array(nodes.analyser.frequencyBinCount || 128);
          nodes.analyser.getByteFrequencyData(bins);
          let sum = 0;
          const count = Math.min(8, bins.length);
          for (let i = 0; i < count; i++) sum += bins[i];
          lowEnergy = count > 0 ? clamp01(sum / (count * 255)) : 0;
        } else {
          lowEnergy = clamp01(level * 3.5);
        }
      }
      const val = (param) => (param && isNum(param.value) ? param.value : null);
      return {
        running,
        paused,
        previewing,
        contextState: ctx ? ctx.state || null : null,
        protocolId: protocol ? protocol.id : null,
        mix: { ...mix, layers: { ...mix.layers } },
        fadeGain,
        breathValue: lastBreath ? lastBreath.breathValue : 0,
        amHz: nodes ? val(nodes.amOsc.frequency) : null,
        amDepth: protocol ? effectiveAmDepth(protocol) : null,
        noiseCutoffHz: nodes ? val(nodes.noiseFilter.frequency) : null,
        breathCutoffHz: nodes ? val(nodes.breathFilter.frequency) : null,
        breathGain: nodes ? val(nodes.breathGain.gain) : null,
        masterGain: nodes ? val(nodes.masterGain.gain) : null,
        binauralGain: nodes ? val(nodes.binauralGain.gain) : null,
        level,
        rms: level,
        lowEnergy,
        waveform,
        modeChanges,
        fallbacks: { ...fallbacks },
      };
    },

    getAnalyser() {
      return nodes && nodes.analyser ? nodes.analyser : null;
    },

    getNodes() {
      return nodes;
    },

    isRunning() {
      return running;
    },

    isPaused() {
      return paused;
    },

    isPreviewing() {
      return previewing;
    },

    destroy() {
      api.stop();
      buffers = null;
      if (ctx && typeof ctx.close === 'function') {
        try { Promise.resolve(ctx.close()).catch(() => undefined); } catch (_) { /* 무시 */ }
      }
      ctx = null;
    },
  };

  return api;
}
