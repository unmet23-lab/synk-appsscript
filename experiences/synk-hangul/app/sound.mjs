// 소리: 손맛과 골목의 소리(foley.mp3), 글자를 놓을 때마다 자라는 말소리(syl.mp3). 한 장의 소리에서 필요한 토막만 낸다.
import { get as grab } from './art.mjs';
import { idOf } from './lines.mjs';

const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext, OFF = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
/** 첫 손짓 전에도 풀어 둘 수 있게 소리를 내지 않는 셈판으로 푼다 */
const decode = (data, rate) => new Promise((done, fail) => { new OFF(1, 1, rate).decodeAudioData(data, done, fail); });
/** 묶음 맨 앞 0.02초에 심어 둔 딱 소리를 찾아 기기마다 다른 앞 빈자리를 없앤다 */
const lead = (b) => { const d = b.getChannelData(0), n = Math.min(d.length, b.sampleRate * 0.25); for (let i = 0; i < n; i += 1) if (Math.abs(d[i]) > 0.35) return i / b.sampleRate - 0.02; return 0; };
const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* 없는 기기 */ } };

/** 밤공기 한 자락: 낮게 웅웅대는 소음 9초. 끝과 처음을 겹쳐 이어진 자리가 들리지 않는다 */
const hum = (() => { let d = null; return () => { if (d) return d; const n = 198450, f = 33075, raw = new Float32Array(n + f); let y = 0; for (let i = 0; i < raw.length; i += 1) { y = (y + 0.02 * (Math.random() * 2 - 1)) / 1.02; raw[i] = y * 3.5; } d = raw.slice(0, n); for (let i = 0; i < f; i += 1) { const k = i / f; d[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); } return d; }; })();
/** 누름틀이 저절로 키운 만큼 덜어 내 넘치지 않게 한다 */
export const LOUD = 0.8;
const AIR = 0.03;
/** 배경음악은 손맛과 말소리보다 한참 낮게 깔린다 */
const LOW = 0.17;
/** 말하는 동안 다른 소리가 물러서는 크기. 물소리와 북소리가 말을 덮지 않게 문장과 친구의 말에는 더 물러선다 */
const ASIDE = { syl: 0.5, say: 0.36 };
/** 이만큼(초) 늦게 닿은 문장은 말하지 않는다. 벌써 다른 일이 벌어지고 있다 */
const LATE = 1.2;

export function createSound(base = './sound/', { get = () => null, put = () => {} } = {}) {
  let ctx = null, awake = false, muted = get() === 'off', bus = null, room = null, wind = null; let book = null, shelf = null, opening = null, speaking = 0, busyTill = 0, band = null, song = null; const packs = {}, loops = new Map(), talks = {}, S = { log: null, aside: ASIDE };
  let nap = false, doze = 0; const level = () => (muted || nap ? 0 : 1);
  const slow = { priority: 'low' }, pack = async (name, rate) => { const [marks, data] = await Promise.all([grab(`${base}${name}.json`, slow).then((r) => r.json()), grab(`${base}${name}.mp3`, slow).then((r) => r.arrayBuffer())]); const b = await decode(data, rate); packs[name] = { marks, b, lead: lead(b) }; };
  /** 받다가 망이 끊긴 묶음은 다음에 손이 닿을 때 다시 받는다 */
  let lost = []; S.load = (want = [['foley', 44100], ['syl', 24000], ['say', 24000]]) => Promise.allSettled(want.map((q) => pack(...q))).then((r) => { hum(); lost.push(...want.filter((q, i) => r[i].status === 'rejected')); strike(); return r; });
  S.warm = () => {
    if (ctx || !AC) return; session('ambient'); ctx = new AC({ latencyHint: 'interactive' }); S.ctx = ctx;
    bus = ctx.createGain(); bus.gain.value = level(); const guard = ctx.createDynamicsCompressor(); guard.threshold.value = -7; guard.ratio.value = 5; guard.attack.value = 0.002; guard.release.value = 0.12; const out = ctx.createGain(); out.gain.value = LOUD; bus.connect(guard); guard.connect(out); out.connect(ctx.destination); room = ctx.createGain(); room.connect(bus);
  };
  /** 아무 일이 없는 동안에도 골목이 텅 비지 않게 아주 낮은 밤바람을 깐다 */
  S.air = (c, to, level = 1) => {
    const d = hum(), b = c.createBuffer(1, d.length, 22050), src = c.createBufferSource(), low = c.createBiquadFilter(), high = c.createBiquadFilter(), g = c.createGain(), sway = c.createOscillator(), wide = c.createGain(), deep = c.createGain(); b.getChannelData(0).set(d);
    src.buffer = b; src.loop = true; low.type = 'lowpass'; low.frequency.value = 430; low.Q.value = 0.3; high.type = 'highpass'; high.frequency.value = 110; sway.frequency.value = 0.09; wide.gain.value = 170; deep.gain.value = AIR * 0.35 * level; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.linearRampToValueAtTime(AIR * level, c.currentTime + 2.5);
    sway.connect(wide); wide.connect(low.frequency); sway.connect(deep); deep.connect(g.gain); src.connect(high); high.connect(low); low.connect(g); g.connect(to); src.start(); sway.start(); return g;
  };
  /** 손이 닿으면 깨운다 */
  S.open = (sure = false) => { if (nap) return; S.warm(); if (lost.length) { const q = lost; lost = []; S.load(q); } if (!ctx) return; if (sure) awake = true; if (ctx.state !== 'running') ctx.resume?.()?.catch?.(() => {}); if (sure && !wind) wind = S.air(ctx, bus); for (const l of loops.values()) l.start?.(); if (sure && !band) strike(); };
  const node = (p, mark, { gain = 1, rate = 1, late = 0, to = bus, loop = false } = {}) => {
    const src = ctx.createBufferSource(), vol = ctx.createGain(), at = ctx.currentTime + late, from = mark[0] + p.lead; src.buffer = p.b; src.playbackRate.value = rate; vol.gain.value = gain; src.connect(vol); vol.connect(to);
    if (loop) { src.loop = true; src.loopStart = from; src.loopEnd = from + mark[1]; src.start(at, from); } else src.start(at, from, mark[1]);
    return { src, vol };
  };
  const ok = () => ctx && !nap && (awake || ctx.state === 'running');
  /** 손맛 소리 하나. 같은 소리가 기계처럼 들리지 않게 높낮이와 크기를 조금씩 흔든다 */
  S.play = (name, { gain = 1, rate = 1, loose = 0.04, late = 0 } = {}) => {
    S.log?.push({ name, t: performance.now() / 1000 + late, gain, rate }); if (name === 'drum') { if (ok()) S.drum(ctx, room, { gain, rate, at: ctx.currentTime + late }); return; } const p = packs.foley; if (!ok() || !p?.marks[name]) return;
    node(p, p.marks[name], { gain: gain * (1 + (Math.random() * 2 - 1) * 0.12), rate: rate * (1 + (Math.random() * 2 - 1) * loose), late, to: room });
  };
  /** 맑은 음 하나. 나무 건반의 세 배음을 쌓는다 */
  S.tone = (hz, { gain = 0.17, late = 0, long = 0.75 } = {}) => {
    S.log?.push({ tone: hz, t: performance.now() / 1000 + late, gain, long }); if (!ok()) return; const at = ctx.currentTime + late; band?.lull(at, long * 0.8, 0.35);
    for (const [k, g, d] of [[1, 1, long], [3.93, 0.26, long * 0.28], [9.24, 0.07, long * 0.1]]) { if (hz * k > 14000) continue; const o = ctx.createOscillator(), v = ctx.createGain(); o.frequency.value = hz * k; v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(gain * g, at + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, at + d); o.connect(v); v.connect(room); o.start(at); o.stop(at + d + 0.02); }
  };
  /** 가죽 북. 채가 가죽을 치는 짧은 소리에 낮은 울림이 이어지고, 맞는 순간 높던 음이 내려앉는다. 낮은 음이 안 나는 휴대폰에서도 위의 울림 셋과 채 소리로 북인 줄 안다 */
  S.drum = (c, to, { gain = 1, rate = 1, at = c.currentTime } = {}) => {
    const hz = 132 * rate, out = c.createGain(); out.gain.value = gain * 0.62; out.connect(to);
    for (const [k, g, d] of [[1, 0.70, 0.52], [1.59, 0.36, 0.30], [2.14, 0.24, 0.22], [2.92, 0.13, 0.13]]) { const o = c.createOscillator(), v = c.createGain(); o.frequency.setValueAtTime(hz * k * 1.7, at); o.frequency.exponentialRampToValueAtTime(hz * k, at + 0.05); v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(g, at + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, at + d); o.connect(v); v.connect(out); o.start(at); o.stop(at + d + 0.02); }
    const n = 2205, b = c.createBuffer(1, n, 22050), d = b.getChannelData(0), s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(); for (let i = 0; i < n; i += 1) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 240); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1100 * Math.sqrt(rate); f.Q.value = 0.7; v.gain.value = 0.9; s.connect(f); f.connect(v); v.connect(out); s.start(at);
  };
  /** 배경음악(night.mp3). 앞머리는 처음 한 번만 틀고, 그다음부터는 열두 마디를 돈다. 끝에 돌아갈 자리를 덧대어 두어 기기마다 앞 빈자리가 달라도 이음매가 들리지 않는다 */
  S.tune = (c, to, at = c.currentTime) => {
    const p = packs.night; if (!p) return null; const [from, turn, long] = p.marks.night, src = c.createBufferSource(), veil = c.createBiquadFilter(), vol = c.createGain(), shy = c.createGain(); src.buffer = p.b; src.loop = true; src.loopStart = turn; src.loopEnd = turn + long; veil.type = 'lowpass'; veil.Q.value = 0.5; veil.frequency.value = 9000; vol.gain.value = 0.0001; src.connect(veil); veil.connect(vol); vol.connect(shy); shy.connect(to); src.start(at, from);
    return {
      /** level 0이면 스르르 사라지고, deep이면 물속처럼 먹먹하다 */
      to({ level, sec, deep }, t) { vol.gain.cancelScheduledValues(t); vol.gain.setTargetAtTime(Math.max(0.0001, level * LOW * (deep ? 1.6 : 1)), t, sec / 3); veil.frequency.cancelScheduledValues(t); veil.frequency.setTargetAtTime(deep ? 380 : 9000, t, deep ? 0.05 : 0.16); },
      /** 말이나 가락이 나는 동안에는 물러선다 */
      lull(t, s, k = 0.45) { shy.gain.cancelScheduledValues(t); shy.gain.setTargetAtTime(k, t, 0.05); shy.gain.setTargetAtTime(1, t + s, 0.45); },
    };
  };
  const strike = () => { if (!song || !ok()) return; band ??= song.level > 0 ? S.tune(ctx, bus) : null; band?.to(song, ctx.currentTime); };
  S.song = (level, { sec = 1.8, deep = false } = {}) => { song = { level, sec, deep }; S.log?.push({ song, t: performance.now() / 1000 }); strike(); };
  S.tape = (name) => S.load([[name, 24000]]);
  /** 이어지는 소리: level 0이면 스르르 사라진다 */
  S.loop = (name, level, sec = 0.5) => {
    S.log?.push({ loop: name, t: performance.now() / 1000, level, sec }); const l = loops.get(name) ?? { level: 0, n: null }; loops.set(name, l); l.level = level; l.sec = sec;
    l.start = () => { const p = packs.foley; if (!ok() || !p?.marks[name]) return; if (!l.n && l.level > 0) { l.n = node(p, p.marks[name], { gain: 0.0001, to: room, loop: true }); } if (!l.n) return; const g = l.n.vol.gain, now = ctx.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(Math.max(0.0001, l.level), now + l.sec); if (l.level <= 0) { const n = l.n; l.n = null; n.src.stop(now + l.sec + 0.05); } };
    l.start();
  };
  /** 말하던 것을 거둔다. 글자 소리(syl)와 친구의 말(say)은 저마다 한 목소리다. 오는 중이던 문장도 함께 거둔다 */
  S.hush = (from = 'syl') => { if (from === 'say') speaking += 1; const t = talks[from]; if (t) { try { t.vol.gain.setTargetAtTime(0, ctx.currentTime, 0.012); t.src.stop(ctx.currentTime + 0.06); } catch { /* 끝났다 */ } talks[from] = null; } };
  /** 여러 벌로 지은 반응(m-haha, m-haha-2)은 돌아가며 낸다. 같은 웃음이 되풀이되면 녹음기처럼 들린다 */
  const turns = new Map(), vary = (marks, text) => { const all = [text, `${text}-2`, `${text}-3`].filter((k) => marks?.[k]); if (all.length < 2) return text; const n = turns.get(text) ?? 0; turns.set(text, n + 1); return all[n % all.length]; };
  /** 말소리. 말하는 동안 다른 소리는 조금 물러선다. 새 말이 나면 앞 문장은 지나간 것이다: 말하던 것은 멎고, 오던 것은 늦게 와도 나오지 않는다. 친구의 말은 작아질 뿐 끊기지 않는다 */
  S.say = (text, { gain = 1, rate = 1, late = 0, from = 'syl' } = {}) => {
    speaking += 1; const p = packs[from]; if (from !== 'syl') from = 'say'; text = vary(p?.marks, text); S.log?.push({ say: text, t: performance.now() / 1000 + late, gain, rate, from }); if (!ok() || !p?.marks[text]) return 0;
    S.hush(from); if (talks.say?.line) S.hush('say'); const long = p.marks[text][1] / rate; if (from === 'say') late = Math.max(late, busyTill - ctx.currentTime);      // 글자 소리가 끝난 다음에 말한다
    const me = node(p, p.marks[text], { gain, rate, late }), now = ctx.currentTime + late; me.gain = gain; band?.lull(now, long); if (from === 'syl') { busyTill = now + long; const t = talks.say; if (t) { t.vol.gain.setTargetAtTime(0.22 * (t.gain ?? 1), now, 0.02); t.vol.gain.setTargetAtTime(t.gain ?? 1, now + long, 0.08); } } room.gain.cancelScheduledValues(now); room.gain.setTargetAtTime(ASIDE[from], now, 0.03); room.gain.setTargetAtTime(1, now + long, 0.12); talks[from] = me; me.src.onended = () => { if (talks[from] === me) talks[from] = null; }; return long;
  };
  /** 문장은 하나가 작은 파일 하나다. 자리표에는 길이만 있고, 곧 말할 것만 미리 받아 풀어 둔다(ready). 육백 줄을 다 받게 하지 않는다 */
  S.book = (name) => (shelf = () => opening ??= grab(`${base}${name}.json`).then((r) => r.json()).then((marks) => { book = { marks, at: `${base}${name}/`, got: new Map() }; }).finally(() => { opening = null; }))();
  S.ready = (text) => {
    if (!book) return shelf?.().then(() => S.ready(text), () => null) ?? null; if (!book.marks[text]) return null;      // 자리표부터 못 받았으면 그것부터 다시 받는다
    const { at, got } = book, held = got.get(text); if (held) { got.delete(text); got.set(text, held); return held; } if (got.size > 60) got.delete(got.keys().next().value);      // 오래 안 찾은 것부터 비운다
    const p = grab(`${at}${idOf(text)}.mp3`).then((r) => r.arrayBuffer()).then((d) => decode(d, 24000)).catch(() => { got.delete(text); return null; }); got.set(text, p); return p;      // 못 받은 것은 다음에 다시 받는다
  };
  /** 문장 하나를 말한다. 녹음이 없으면 0 */
  S.speak = (text, { gain = 1, late = 0 } = {}) => {
    S.log?.push({ speak: text, t: performance.now() / 1000 + late, gain }); if (talks.say?.line) S.hush('say'); const mine = speaking += 1, p = S.ready(text); if (!ok() || !p) return 0; const t0 = ctx.currentTime;      // 새 문장이 뜨면 앞 문장의 목소리부터 거둔다. 새 소리가 늦게 닿거나 없어도 자막과 어긋나지 않게
    p.then((b) => { const gone = ctx.currentTime - t0; if (!b || mine !== speaking || gone > late + LATE) return; const wait = Math.max(0, late - gone); S.hush('syl'); S.hush('say'); const me = node({ b, lead: 0 }, [0, b.duration], { gain, late: wait }), now = ctx.currentTime + wait; me.line = true; band?.lull(now, b.duration); room.gain.cancelScheduledValues(now); room.gain.setTargetAtTime(ASIDE.say, now, 0.03); room.gain.setTargetAtTime(1, now + b.duration, 0.12); talks.say = me; me.src.onended = () => { if (talks.say === me) talks.say = null; }; });
    return book?.marks[text] ?? 0;
  };
  S.has = (text, from = 'syl') => Boolean(packs[from]?.marks[text]);
  S.pack = pack;
  S.mute = (off) => { muted = off; put(off ? 'off' : 'on'); if (bus) bus.gain.setTargetAtTime(level(), ctx.currentTime, 0.03); };
  /** 놀이가 소리를 맡는 동안: sec에 걸쳐 물러난 다음 잠든다. 불과 물과 배경음악은 멎은 자리에서 그대로 기다린다 */
  S.rest = (sec = 0.5) => { if (nap) return; nap = true; speaking += 1; if (!ctx) return; bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(0, ctx.currentTime, sec / 4); doze = setTimeout(() => { if (nap) ctx.suspend?.()?.catch?.(() => {}); }, sec * 1000 + 60); };
  S.wake = (sec = 0.8) => { if (!nap) return; nap = false; clearTimeout(doze); if (!ctx) return; session('ambient'); ctx.resume?.()?.catch?.(() => {}); bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(level(), ctx.currentTime, sec / 4); for (const l of loops.values()) l.start?.(); strike(); };
  /** 창이 가려졌다 돌아왔다. 자고 있던 소리는 깨우지 않는다 */
  S.hide = (away) => { if (away) ctx?.suspend?.(); else if (!nap) ctx?.resume?.(); };
  Object.defineProperty(S, 'muted', { get: () => muted }); Object.defineProperty(S, 'napping', { get: () => nap }); Object.defineProperty(S, 'packs', { get: () => packs });
  return S;
}
