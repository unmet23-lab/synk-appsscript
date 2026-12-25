// 손맛 소리와 떨림, 그리고 말소리. 손맛은 한 장의 소리(art/foley.wav)에서 필요한 토막만 낸다. 같은 소리가 기계처럼 들리지 않게 높낮이와 크기를 조금씩 흔든다.
import MARKS from './art/foley.json';

/** 겹친 소리를 눌러 주는 칸. 도장 둘이 겹치는 순간에도 넘치지 않는다(그려서 잰 꼭대기 -0.4dB) */
export const GUARD = { threshold: -9, knee: 12, ratio: 12, attack: 0, release: .08 };
const STEPS = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2];      // 이어 맞힌 만큼 오르는 다섯 음계
const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext, OFF = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
/** 손이 닿기 전에도 풀어 둘 수 있게 소리를 내지 않는 셈판으로 푼다. 그래야 첫 누름부터 소리가 난다 */
const decode = (data) => new Promise((done, fail) => { new OFF(1, 1, 44100).decodeAudioData(data, done, fail); });
const load = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then(decode);
/** 아이폰: 말소리는 무음 스위치가 켜져 있어도 나고, 손맛 소리는 스위치를 따른다 */
const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* 없는 기기 */ } };

export function createSound({ url, get = () => null, put = () => {} }) {
  let ctx = null, buffer = null, bus = null, on = get() !== 'off', talking = null, turn = 0, awake = false;
  /** 손맛 소리를 받아 푼다. 첫 화면에 쓸 그림과 글꼴에 자리를 내주려고 첫 장이 놓인 뒤에 부른다 */
  const gather = () => { if (OFF && !buffer) load(url).then((b) => { buffer = b; }, () => {}); };
  /** 소리판을 만든다. 컴퓨터에 따라 1초까지 멎는 일이라 첫 누름이 아니라 첫 장이 놓인 직후, 젤리가 솟기 전에 해 둔다 */
  function warm() {
    if (ctx || !AC) return;
    session('ambient'); ctx = new AC({ latencyHint: 'interactive' }); bus = ctx.createGain(); bus.gain.value = .9;
    const guard = ctx.createDynamicsCompressor(); for (const [k, v] of Object.entries(GUARD)) guard[k].value = v;
    bus.connect(guard); guard.connect(ctx.destination);
  }
  /** 손이 닿으면 깨운다. 손가락은 닿을 때가 아니라 뗄 때부터 브라우저가 소리를 허락한다(sure) */
  function open(sure = false) { warm(); if (!ctx) return; if (sure) awake = true; if (ctx.state !== 'running') ctx.resume?.()?.catch?.(() => {}); }
  function play(name, { gain = 1, rate = 1, loose = .045, late = 0 } = {}) {
    if (!on || !buffer || !ctx || !(awake || ctx.state === 'running')) return; // 허락받기 전의 소리는 쌓아 두지 않는다
    const mark = MARKS[name]; if (!mark) return;
    const src = ctx.createBufferSource(), vol = ctx.createGain(); src.buffer = buffer; src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * loose); vol.gain.value = gain * (talking ? .4 : 1) * (1 + (Math.random() * 2 - 1) * .1);
    src.connect(vol); vol.connect(bus); src.start(ctx.currentTime + late, mark[0], mark[1]);
  }

  // ── 말소리 ──
  const voices = new Map();
  const fetched = (src) => {
    if (!src || !OFF) return Promise.reject(new Error('소리 없음'));
    if (!voices.has(src)) { voices.set(src, load(src).catch((e) => { voices.delete(src); throw e; })); if (voices.size > 24) voices.delete(voices.keys().next().value); }
    return voices.get(src);
  };
  let still = 0; const quiet = () => { clearTimeout(still); still = setTimeout(() => { if (!talking && !mic.stream) session('ambient'); }, 260); };
  /** 말을 거둔다. 말허리에서 뚝 끊기지 않게 짧게 잦아든다 */
  const hush = (fade = .28) => {
    turn += 1; const t = talking; talking = null; if (!t) return; cancelAnimationFrame(t.raf); t.src.onended = null; const at = ctx.currentTime, { gain } = t.vol;
    try { const v = gain.value; gain.cancelScheduledValues(at); gain.setValueAtTime(v, at); gain.linearRampToValueAtTime(0, at + fade); t.src.stop(at + fade + .02); } catch { /* 이미 끝났다 */ } quiet(); t.done('stopped');
  };
  /** 말소리의 한 토막. onTime(0~1, 초). 답: 'ended' 끝까지, 'stopped' 멈춤, 'failed' 못 받음. 손맛 소리를 꺼 두어도 말소리는 난다 */
  async function say(src, { from = 0, to = null, onTime = () => {} } = {}) {
    hush();
    const mine = turn, clip = src?.getChannelData ? src : await Promise.race([fetched(src).catch(() => null), new Promise((r) => { setTimeout(r, 6000, null); })]);
    if (mine !== turn) return 'stopped';
    if (!ctx) open(); if (!clip || !ctx) return 'failed'; // 아직 손이 닿지 않았으면 첫 누름과 함께 소리가 시작된다
    session('playback');
    return new Promise((done) => {
      const node = ctx.createBufferSource(), vol = ctx.createGain(), long = Math.max(.05, (to ?? clip.duration) - from), start = ctx.currentTime + .02, me = { src: node, vol, raf: 0, done };
      node.buffer = clip; vol.gain.setValueAtTime(0, start); vol.gain.linearRampToValueAtTime(1, start + .012); vol.gain.setValueAtTime(1, start + Math.max(.02, long - .03)); vol.gain.linearRampToValueAtTime(0, start + long);
      node.connect(vol); vol.connect(ctx.destination); node.start(start, from, long); talking = me;
      const tick = () => { if (talking !== me) return; const t = Math.max(0, ctx.currentTime - start); onTime(Math.min(1, t / long), from + t); me.raf = requestAnimationFrame(tick); }; tick();
      node.onended = () => { if (talking !== me) return; cancelAnimationFrame(me.raf); talking = null; onTime(1, from + long); quiet(); done('ended'); };
    });
  }
  // ── 내 목소리 ──
  /** 누르고 있는 동안만 담는다. 어디에도 보내거나 저장하지 않고, 걸음을 떠나면 마이크도 끈다 */
  const mic = {
    state: navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder ? 'new' : 'no', stream: null, rec: null, raf: 0,
    async open() {
      if (mic.state === 'no' || mic.stream) return mic.state;
      try { open(); session('play-and-record'); mic.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); mic.state = 'on'; } catch { mic.state = 'no'; session('ambient'); }
      return mic.state;
    },
    /** onLevel(0~1)은 지금 목소리의 크기 */
    start(onLevel = () => {}) {
      if (!mic.stream) return false;
      hush(.02); session('play-and-record'); const bits = [], rec = new MediaRecorder(mic.stream), ear = ctx.createMediaStreamSource(mic.stream), look = ctx.createAnalyser(), wave = new Float32Array(1024); look.fftSize = 1024; ear.connect(look);
      rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); }; rec.start(); mic.rec = { rec, bits, ear };
      const tick = () => { look.getFloatTimeDomainData(wave); let s = 0; for (const v of wave) s += v * v; onLevel(Math.min(1, Math.sqrt(s / wave.length) * 7)); mic.raf = requestAnimationFrame(tick); }; tick(); return true;
    },
    /** 답: 담은 소리. 너무 짧거나 풀지 못하면 null */
    async stop() {
      const now = mic.rec; mic.rec = null; cancelAnimationFrame(mic.raf); if (!now) return null;
      now.ear.disconnect(); await new Promise((r) => { now.rec.onstop = r; try { now.rec.stop(); } catch { r(); } }); session('playback');
      try { const clip = await decode(await new Blob(now.bits, { type: now.rec.mimeType }).arrayBuffer()); return clip.duration > .35 ? clip : null; } catch { return null; }
    },
    close() { cancelAnimationFrame(mic.raf); try { mic.rec?.rec.stop(); } catch { /* 이미 섰다 */ } mic.rec = null; mic.stream?.getTracks().forEach((t) => t.stop()); mic.stream = null; if (mic.state === 'on') mic.state = 'new'; session('ambient'); },
  };
  return {
    gather, warm, open, play, say, hush, mic,
    /** 말소리 하나를 통째로 받아 푼다. 못 받으면 null */
    clip: (src) => Promise.race([fetched(src).catch(() => null), new Promise((r) => { setTimeout(r, 12_000, null); })]),
    /** 다음에 쓸 말소리를 미리 받아 푼다 */
    ready: (src) => { fetched(src).catch(() => {}); },
    /** 이어 맞힌 수만큼 높은 나무 소리 */
    note: (n, late = 0, gain = .9) => play('wood', { rate: STEPS[Math.min(Math.max(n, 0), STEPS.length - 1)], loose: .002, gain, late }),
    get on() { return on; }, get talking() { return talking !== null; },
    toggle() { on = !on; put(on ? 'on' : 'off'); return on; },
  };
}
/** 소리의 크기를 cols칸으로 나눈다(0~1). 큰 소리 하나에 나머지가 눌리지 않게 위에서 다섯째 백분위를 1로 본다 */
export function levelsOf(clip, { from = 0, to = clip.duration, cols = 120 } = {}) {
  const d = clip.getChannelData(0), r = clip.sampleRate, a = from * r, step = (Math.min(to, clip.duration) - from) * r / cols, out = [];
  for (let i = 0; i < cols; i += 1) { let s = 0, n = 0; for (let j = Math.floor(a + i * step), end = a + (i + 1) * step; j < end; j += 9) { s += (d[j] ?? 0) ** 2; n += 1; } out.push(Math.sqrt(s / Math.max(1, n))); }
  const top = [...out].sort((x, y) => y - x)[Math.floor(cols * .05)] || 1; return out.map((v) => Math.min(1, v / top) ** .8);
}
/** 앞뒤의 조용한 데를 잘라 낸 자리 */
export function voiced(clip) {
  const cols = Math.max(20, Math.round(clip.duration * 25)), l = levelsOf(clip, { cols }), loud = (v) => v > .16, a = l.findIndex(loud), b = l.findLastIndex(loud); if (a < 0) return { from: 0, to: clip.duration };
  return { from: Math.max(0, a / 25 - .12), to: Math.min(clip.duration, (b + 1) / 25 + .18) };
}
export const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* 떨림이 없는 기기 */ } };
