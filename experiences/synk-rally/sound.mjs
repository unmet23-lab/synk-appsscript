// 소리. 목소리가 먼저다: 말이 나오면 음악과 엔진이 물러나고, 엔진은 사람 말소리의 자리(1~3kHz)를 비운다.
// 불이 켜지면 음악도 켜진다: 어두운 길에서는 이불을 뒤집어쓴 듯 멀리 들리고, 알아들으면 드럼과 베이스가 들어온다.
// 이어서 알아들을수록 한 겹씩 는다: 드럼과 베이스, 건반과 기타, 밝은 윗소리, 그리고 등불의 스위치가 치는 박자. 놓치면 겹이 걷힌다.
// 곁의 소리(풀벌레, 강바람, 분수)는 바닥에 얇게 깔려 자리를 알리고, 큰일이 날 때마다 음악이 한 박 물러나 그 소리에 자리를 내준다.
// 시각은 모두 now()로만 잰다. 그래서 같은 판을 진짜로도, 영상으로 뽑을 때 미리 계산으로도 똑같이 낼 수 있다.
import { BAR, NAP, clamp, mix, smooth } from './road.mjs';
import { cave, hang, last as till, loop, master, motor, reel } from './desk.mjs';
import { due, glow } from './sim.mjs';
import { json } from './view/art.mjs';

// 곡의 짜임: 한 박 0.3786초, 여덟 박이 한 마디. 절과 후렴이 이 마디에서 시작한다
const BEAT = 60 / 158.47, BARS = BEAT * 8, HEAD = 1.964, at = (bar) => HEAD + bar * BARS;
const PART = { verse: [0, 8], rise: [8, 12], chorus: [12, 20], verse2: [20, 26], rise2: [26, 30], chorus2: [30, 38], bridge: [38, 44], last: [44, 50], end: [50, 51.1] };
const TONES = [0, 2, 4, 7, 9, 12, 14, 16], db = (v) => 10 ** (v / 20);

const HERE = new URL('./assets/', import.meta.url);
/** 소리 자료를 받는다. 노래는 나중에 따로 온다 */
export async function load({ music = true, base = HERE } = {}) {
  const v = json('voice.json', base), s = json('sfx.json', base), [vm, sm, vb, sb] = await Promise.all([v, s, reel('voice.mp3', base, 32000, v.then(till)), reel('sfx.mp3', base, 44100, s.then(till))]), d = { vm, sm, vb, sb, band: null, air: null };
  d.more = music ? Promise.all([reel('music-band.mp3', base, 32000, at(PART.last[1])), reel('music-air.mp3', base, 32000, at(PART.last[1]), 2)]).then(([a, b]) => { d.band = a; d.air = b; }).catch((e) => console.warn('노래를 못 받았다', e)) : Promise.resolve(); return d;
}

const SONG = 0.80, CAR = 0.60, FX = 0.95, OUT = 0.75;
export function sound(ctx, data, { now = () => ctx.currentTime, mute = false } = {}) {
  const N = (k, v = {}) => { const n = ctx[`create${k}`](); for (const [q, x] of Object.entries(v)) if (n[q] instanceof AudioParam) n[q].value = x; else n[q] = x; return n; }, chain = (...a) => { for (let i = 1; i < a.length; i++) a[i - 1].connect(a[i]); return a[0]; };
  const last = new Map(), to = (p, v, tau = 0.05, t = now()) => { const q = last.get(p); if (q !== undefined && Math.abs(q - v) < Math.max(1e-4, Math.abs(v) * 0.008)) return; last.set(p, v); p.setTargetAtTime(v, t, tau); };
  const out = master(ctx, N, { gain: mute ? 0 : OUT, last: 0.86 });
  const music = N("Gain", { gain: SONG }), carve = N('BiquadFilter', { type: 'peaking', frequency: 2000, Q: 0.7, gain: 0 }), car = N("Gain", { gain: CAR }), hole = N('BiquadFilter', { type: 'peaking', frequency: 1800, Q: 0.6, gain: 0 }), fx = N('Gain', { gain: FX }), amb = N('Gain', { gain: 1 }), voice = N('Gain', { gain: 1.25 }), vhi = N('BiquadFilter', { type: 'highshelf', frequency: 3600, gain: 2 });
  chain(music, carve, out); chain(car, hole, out); chain(fx, out); chain(amb, out); chain(voice, vhi, out);
  // 터널의 울림: 벽에서 되돌아오는 몇 겹과 잦아드는 꼬리
  const wet = N('Gain', { gain: 0 }), room = N('Convolver'); room.buffer = cave(ctx, { long: 1.9, fade: 3.4, dark: [0.42, 0.08, 1.2], taps: [[0.021, 0.7], [0.043, 0.5], [0.071, 0.42], [0.097, 0.3]], seed: 9 });
  chain(car, wet); chain(fx, wet); { const vs = N('Gain', { gain: 0.5 }); chain(voice, vs, wet); } chain(wet, room, N('Gain', { gain: 0.8 }), out);

  const shot = (name, { gain = 1, rate = 1, pan = 0, when = now(), cut = 0, bus = fx, len } = {}) => { const m = data.sm[name]; if (!m || gone) return; const s = ctx.createBufferSource(), g = N('Gain', { gain }); s.buffer = data.sb; s.playbackRate.value = rate; let tail = g; if (cut) { const f = N('BiquadFilter', { type: 'lowpass', frequency: cut }); g.connect(f); tail = f; } if (pan && ctx.createStereoPanner) { const p = N('StereoPanner', { pan: clamp(pan, -1, 1) }); tail.connect(p); tail = p; } s.connect(g); tail.connect(bus); s.start(Math.max(when, now()), m.t, (len ?? m.d)); return g; };
  const ring = (name, bus, ...mid) => { const { s, g } = loop(ctx, N, data, name, now()); chain(s, ...mid, g, bus); return { s, g: g.gain, r: s.playbackRate }; };
  let live = null, talk = null, quiet = 0, song = null, duck = 0, bright = 0.2, coat = 0, gone = false, dip = 0, ring_ = 0, bend = 0, idle = false, was = -1; const said = new Map(), told = new Set(), noted = { step: 0, n: 0 };

  function begin() {
    let skid; const engine = motor(N, (n, ...mid) => ring(n, car, ...mid), to);
    live = { engine, eng: engine.eng, eng2: engine.eng2, get skid() { return skid; }, road: ring('road', car, N('BiquadFilter', { type: 'highpass', frequency: 160 })), spray: ring('spray', car, N('BiquadFilter', { type: 'bandpass', frequency: 2100, Q: 0.5 })), drift: ring('drift', car, (skid = N('BiquadFilter', { type: 'lowpass', frequency: 700, Q: 0.5 }))),
      night: ring('night', amb), gale: ring('gale', amb, N('BiquadFilter', { type: 'highpass', frequency: 240 })), fall: ring('fall', amb) };
    live.side = ctx.createStereoPanner ? N('StereoPanner') : null; live.mate = ring('engine', car, N('BiquadFilter', { type: 'bandpass', frequency: 560, Q: 0.45 }), ...(live.side ? [live.side] : []));          // 곁을 달리는 친구의 엔진
  }
  // ── 말
  const busy = () => talk && now() < talk.end;
  /** 한 줄 말한다. 앞길을 말하는 줄은 하던 수다를 끊고, 수다는 빈틈에만 낀다. */
  function say(id, { strong = false, when = now(), gain = 1 } = {}) {
    const m = data.vm[id]; if (!m || gone) return null; if (busy()) { if (!strong) return null; talk.g.gain.cancelScheduledValues(now()); talk.g.gain.setTargetAtTime(0, now(), 0.02); }
    const s = ctx.createBufferSource(), g = N('Gain', { gain }); s.buffer = data.vb; chain(s, g, voice); s.start(when, m.t, m.d + 0.03); talk = { id, s, g, start: when, end: when + m.d, strong }; quiet = when + m.d; return m;
  }
  const pick = (k, n) => { const i = said.get(k) ?? 0; said.set(k, i + 1); return `${k}.${i % n}`; };

  // ── 음악
  function run(from, when, to_ = null) {
    if (!data.band || !data.air) return; const old = song, g = N('Gain', { gain: 1 }), bf = N('BiquadFilter', { type: 'lowpass', frequency: 260, Q: 0.3 }), bg = N('Gain', { gain: 0.8 }), af = N('BiquadFilter', { type: 'lowpass', frequency: 900, Q: 0.3 }), ag = N('Gain', { gain: 0.7 }), a = ctx.createBufferSource(), b = ctx.createBufferSource();
    a.buffer = data.band; b.buffer = data.air; chain(a, bf, bg, g, music); chain(b, af, ag, g); a.start(when, from); b.start(when, from); if (old) { old.g.gain.setValueAtTime(1, when - 0.012); old.g.gain.linearRampToValueAtTime(0, when + 0.03); for (const s of [old.a, old.b]) s.stop(when + 0.05); }
    song = { a, b, g, bf, bg, af, ag, from, when, till: to_ }; tap = -1; for (const p of [bf.frequency, bg.gain, af.frequency, ag.gain]) last.delete(p); tone(bright, when, 0.001);
  }
  const pos = (t = now()) => (song ? song.from + (t - song.when) : 0), beat = (t, q = 1) => { const p = pos(t) - HEAD, u = BEAT * q; return t + (Math.ceil(p / u - 1e-3) * u - p); };
  const jump = (name, q = 1, t = now() + 0.06) => { const when = Math.max(beat(t, q), now() + 0.02); run(at(PART[name][0]), when, name); };
  const tone = (b, t = now(), tau = 0.18) => { if (!song) return; const k = clamp(b, 0, 1), q = song.till === 'last' || song.till === 'end' ? 1 : coat, w = k * mix(0.30, 1, clamp(q * 1.5 - 0.15, 0, 1)); to(song.bf.frequency, 190 * (15000 / 190) ** (k ** 0.75), tau, t); to(song.bg.gain, mix(0.34, 1, k), tau, t); to(song.af.frequency, 420 * (15000 / 420) ** (w ** 0.8), tau, t); to(song.ag.gain, mix(0.24, 1.0, w), tau, t); };
  /** 구역에 맞춰 곡의 다음 자리를 고른다. 셋을 이어 알아들으면 첫 후렴이 오고, 터널을 빠져나가는 순간에 더 큰 후렴이 터진다. */
  function conduct(g) {
    if (!song) return; const t = now(), id = g.lap.zones[g.lap.zone[clamp(Math.floor(g.s), 0, g.lap.length - 1)]].id, Z = (k) => g.lap.zones.find((q) => q.id === k), T = Z('tunnel'); if (song.when > t) return;
    if (id === 'tunnel' && !told.has('rise')) { told.add('rise'); jump(told.has('first') ? 'rise2' : 'rise', 2); return; }
    if (T.from >= 0 && told.has('rise') && !told.has('burst')) { const eta = (T.to - g.s) / Math.max(g.v, 8); if (eta < 0.75) { told.add('burst'); const w = Math.max(beat(t + Math.max(eta, 0.05) - BEAT / 2), t + 0.03); { const c = told.has('first') ? 'chorus2' : 'chorus'; run(at(PART[c][0]), w, c); } shot('whoosh', { gain: 0.85, when: Math.max(t, w - 0.55) }); return; } }
    const left = (g.lap.finish - g.s) / Math.max(g.v, 12); if (!told.has('last') && left < BARS * 6 + 0.8 && g.s > g.lap.length * 0.6) { told.add('last'); jump('last', 8); return; }
    const p = pos(t + 0.25), name = Object.keys(PART).find((k) => p >= at(PART[k][0]) && p < at(PART[k][1])) ?? 'end', edge = at(PART[name][1]); if (pos(t + 0.25 + 0.05) < edge || song.till === name + '!') return;
    // 마디의 끝: 이어서 둘지, 다른 자리로 돌아갈지
    const well = g.streak >= 3 && T.from - g.s > 420; if (id === 'namsan' && (name === 'verse' || name === 'verse2') && well) told.add('first');
    const go = name === 'verse' ? (id === 'namsan' ? (well ? 'rise' : 'verse2') : null) : name === 'verse2' ? (id === 'namsan' ? (well ? 'rise' : 'verse') : null) : name === 'rise' ? (id === 'tunnel' ? 'rise' : null) : name === 'rise2' && id === 'tunnel' ? 'rise2' : name === 'chorus' && id === 'bridge' ? 'chorus' : name === 'bridge' || name === 'chorus2' ? (left > BARS * 8 ? (name === 'bridge' ? 'chorus2' : null) : null) : name === 'last' ? 'last' : null;
    if (go) run(at(PART[go][0]), song.when + (edge - song.from), go); else song.till = name + '!';
  }

  /** 넷을 이어 알아들으면 등불의 스위치들이 딸깍딸깍 박자를 친다 */
  let tap = -1; function click(t) {
    const k = clamp((coat - 0.72) / 0.28, 0, 1) * clamp(bright * 1.4 - 0.3, 0, 1), u = BEAT / 2; let i = Math.max(tap + 1, Math.ceil((pos(t) - HEAD) / u)); if (i > tap + 40) i = Math.ceil((pos(t) - HEAD) / u);
    for (; ; i++) { const when = song.when + (HEAD + i * u - song.from); if (when > t + 0.14 || i < 0) break; tap = i; if (k > 0.05) shot(`lamp${i % 3}`, { gain: (i % 4 === 2 ? 0.30 : i % 2 ? 0.17 : 0.10) * k, rate: i % 4 === 2 ? 1.7 : 2.3, pan: i % 2 ? 0.35 : -0.25, when, len: 0.09 }); }
  }

  /** 불이 켜지는 물결: 등마다 스위치가 딸깍이고, 박자에 맞춰 음이 한 칸씩 올라간다 */
  function wave(g, e) {
    const t = now(); for (let s = Math.ceil(e.from / 18) * 18; s <= e.to; s += 18) { const d = s - g.s, k = 1 / (1 + Math.max(0, d) / 46), side = (s / 18) % 2 ? 0.5 : -0.5; shot(`lamp${(s / 18) % 3}`, { gain: 0.30 * k * (0.5 + e.level * 0.5), rate: 0.86 + 0.05 * ((s / 18) % 4), pan: side * k, cut: 1500 + 5000 * k, when: t }); if ((s / 18) % 2 === 0) shot('flame', { gain: 0.24 * k * e.level, rate: 1.18 + 0.07 * ((s / 36) % 4), pan: side * k * 0.8, cut: 1200 + 4000 * k, when: t + 0.03 }); }          // 등마다 스위치가 딸깍이고, 하나 걸러 불꽃이 유리를 채운다
    if (!song || e.start || e.level < 0.4) return; const step = Math.ceil((pos(t) - HEAD) / (BEAT / 2)); if (step <= noted.step) return; if (step - noted.step > 6) noted.n = 0; noted.step = step; if (noted.n >= 8) return;
    const d = Math.max(0, e.to - g.s), k = 1 / (1 + d / 110), n = TONES[noted.n++]; const when = song.when + (HEAD + step * (BEAT / 2) - song.from), r = 2 ** (n / 12) * (data.sm.note?.rate ?? 1); shot('note', { gain: 0.44 * k * e.level, rate: r, pan: noted.n % 2 ? 0.25 : -0.25, when, len: 1.4 }); shot('note', { gain: 0.50 * k * e.level, rate: r / 2, when, len: 1.6 });          // 한 옥타브 아래를 겹쳐 따뜻하게
  }

  /** 한 장마다. events는 지난 장 뒤로 일어난 일 모두다. */
  function step(g, dt, events, team = null) {
    if (gone) return; const t = now(); if (!live) begin(); const lap = g.lap, p = lap.parts[g.ask], next = lap.calls[g.next]; let calling = false;
    for (const e of events) {
      if (e.type === 'call') { calling = true; if (g.talk.take) say(g.talk.take, { strong: true }); }
      else if (e.type === 'light') { if (e.level > 0.4 && e.part) { const d = Math.max(0, e.part.s0 - 7 - g.s) / 120, k = 1 / (1 + Math.max(0, e.part.s0 - g.s) / 70); shot('cloth', { gain: 0.60 * k + 0.08, rate: 0.92, when: t + d + 0.05 }); shot('flame', { gain: 0.80 * (0.6 + 0.4 * e.level), rate: 0.94 + 0.09 * (g.streak % 3) }); dip = Math.max(dip, 0.5); } noted.n = 0; }
      else if (e.type === 'wave') wave(g, e);
      else if (e.type === 'bump') { shot('bump', { gain: clamp(e.hit / 7, 0.4, 1.3), rate: 0.94, pan: e.side * 0.5 }); shot('spray', { gain: 0.3, pan: e.side * 0.6, len: 0.35 }); dip = Math.max(dip, 0.4); }
      else if (e.type === 'touch') { shot('knock', { gain: 1.2, rate: 1.2 + 0.1 * (e.who === 'bito' ? 1 : e.who === 'moru' ? -1 : 0), pan: e.side * 0.55 }); shot('pat', { gain: 0.6, rate: 1.1, pan: e.side * 0.5, when: t + 0.05 }); dip = Math.max(dip, 0.4); }          // 친구의 차와 톡 맞닿는다
      else if (e.type === 'leap') { const k = clamp(e.power / 16, 0.6, 1.15); shot('surge', { gain: 0.74 * k, rate: 0.98 + 0.06 * (k - 0.8), when: t + 0.03 }); shot('rev', { gain: 0.36 * k, rate: 1.35 + 0.25 * k, bus: car, when: t + 0.03 }); shot('wind', { gain: 0.26 * k, rate: 0.92, when: t + 0.08 }); dip = Math.max(dip, 0.55 * k); }          // 알아듣고 튀어 나간다
      else if (e.type === 'boost') { shot('rev', { gain: 0.20 + e.power * 0.030, rate: 1.4 + e.power * 0.020, bus: car }); shot('wind', { gain: 0.24 + e.power * 0.026, rate: 0.95 }); shot('spring', { gain: 0.10 + e.power * 0.030, rate: 0.92 + 0.06 * e.n }); dip = Math.max(dip, e.power * 0.03); if (e.power > 10 && !busy() && (said.get('mongle-boost') ?? 0) < 4 && lap.parts.length % 2 === e.n % 2) say(pick('mongle-boost', 2), { when: t + 0.1, gain: 0.8 }); }
      else if (e.type === 'pass' || e.type === 'passed') { shot('wind', { gain: 1.0, rate: 1.12, pan: e.side * 0.75, len: 1.2 }); dip = Math.max(dip, 0.2); }          // 앞지르거나 앞질리는 순간의 바람
      else if (e.type === 'twirl') { const d = 1 / (1 + Math.max(0, e.s - g.s) / 34), pan = clamp((e.x - g.x) / 7, -0.6, 0.6); shot('spray', { gain: 0.62 * d, rate: 0.82, pan, len: 1.0 }); shot('pat', { gain: 0.5 * d, rate: 0.8, pan, when: t + 1.05 }); }
      else if (e.type === 'cat') { shot('pat', { gain: 1.3, when: t + 0.22 }); shot('knock', { gain: 0.6, rate: 0.8, when: t + 0.22 }); shot('cat', { gain: 1.1, when: t + 0.35 }); dip = Math.max(dip, 0.5); say('noya-on.0', { strong: true, when: t + 1.35 }); }
      else if (e.type === 'catoff') { shot('pat', { gain: 0.9 }); say('noya-off.0', { when: t + 0.1 }); }
      else if (e.type === 'train') { say('train.0', { when: t + 0.35 }); shot('tram', { gain: 1.1, when: t + 0.9 }); }
      else if (e.type === 'side' && !e.ok) say('away.0', { when: t + 0.35 });
      else if (e.type === 'finish') { if (song) jump('end', 1); say('finish.0', { strong: true, when: t + 0.35 }); }
      else if (e.type === 'kept' && e.level > 0.99 && g.streak % 3 === 2) told.add('praise');
      else if (e.type === 'missed' && e.part.kind === 'turn') told.add('slip');
    }
    // 틈새의 말: 다음 앞길 말이 나오기까지 자리가 있을 때만
    const room = next ? (due(g) - g.s) / Math.max(g.v, 1) : 9, free = !busy() && t > quiet + 0.3 && !calling && room > 1.5, zone = lap.zones[lap.zone[clamp(Math.floor(g.s + 4), 0, lap.length - 1)]].id;
    if (free) { if (zone !== 'namsan' && !told.has(zone) && g.s > lap.begin + 80) { told.add(zone); say(`${zone}.0`); } else if (told.has('slip')) { told.delete('slip'); say(pick('slip', 2)); } else if (told.has('praise')) { told.delete('praise'); say(pick('good', 4)); } }
    // 손이 안 움직이면 한 번 더 부른다. 소리를 꺼 두어 들리지 않는 말은 다시 부르지 않는다
    if (p && g.talk && !g.talk.twice && !g.talk.still && g.talk.call.index === p.call && !g.result[p.index].answer && t > quiet + 1.0 && (p.s0 - 36 - g.s) / Math.max(g.v, 1) > 0.7) { g.talk.twice = true; const c = g.talk.call; say(data.vm[`${c.id}.again`] ? `${c.id}.again` : `${c.id}.0.quick`, { strong: true }); }
    // 전차가 온다: 건널목 종
    for (const q of lap.parts) {
      const d = q.kind === 'fast' ? q.s0 + BAR - g.s : 999; if (d > -3 && d < 104 && t > ring_) { ring_ = t + 1.05; shot('bell', { gain: mix(1.15, 0.50, clamp(d / 104, 0, 1)), pan: -0.35, cut: mix(7500, 3400, clamp(d / 104, 0, 1)), len: 1.25 }); if (!told.has(q.index)) { told.add(q.index); dip = Math.max(dip, 0.45); } }          // 다가갈수록 커지는 종
      if (d < 1.2 && !told.has(q)) { told.add(q); shot('planks', { gain: clamp(g.v / 26, 0.4, 1.2), rate: clamp(0.72 + g.v * 0.011, 0.8, 1.25) }); }          // 건널목의 나무판을 덜컹 밟는다
      if (q.kind === 'slow' && !told.has(q) && g.s > q.s0 + NAP - 5) { told.add(q); if (g.result[q.index].level > 0.3) shot('cat', { gain: 0.42, rate: 0.88, pan: 0.55, cut: 3600 }); }          // 깨지 않은 노야가 잠결에 한 번 운다
    }
    // 물러나기: 말이 나오면 0.08초에 내리고 0.35초에 걸쳐 올린다
    const speak = talk && t > talk.start - 0.1 && t < talk.end - 0.04 ? 1 : 0; duck = speak; const tau = speak ? 0.05 : 0.22; dip = Math.max(0, dip - dt * 1.7); to(music.gain, SONG * (speak ? db(-9) : 1) * (1 - 0.62 * smooth(Math.min(1, dip * 1.4))), dip > 0.3 ? 0.03 : tau); to(carve.gain, speak ? -5 : 0, tau); to(car.gain, CAR * (speak ? 0.5 : 1), tau); to(hole.gain, speak ? -11 : 0, tau); to(amb.gain, speak ? 0.4 : 1, tau); to(fx.gain, FX * (speak ? db(-4) : 1), tau);
    // 가장 가까운 친구의 차: 옆에서 다가오면 또렷해지고, 멀어지면 낮아진다
    { let m = null, far = 99; for (const c of team?.cars ?? []) { const d = Math.abs(c.s - g.s); if (d < far) { far = d; m = c; } } const k = m ? clamp(1 - far / 32, 0, 1) ** 2 * clamp(m.v / 12, 0, 1) : 0; to(live.mate.g, k * 0.30, 0.08); if (m) { const away = (m.s > g.s ? 1 : -1) * (m.v - g.v); to(live.mate.r, clamp((1.35 + m.v * 0.030 + [0.28, 0, -0.18][m.i]) * (1 - clamp(away, -14, 14) * 0.010), 0.8, 3.4), 0.06); if (live.side) to(live.side.pan, clamp((m.x - g.x) / 4.5, -0.8, 0.8), 0.08); } }
    live.engine.step(g, dt);
    const v = g.v, inside = zone === 'tunnel' ? 1 : 0, here = smooth(clamp(glow(g, g.s), 0, 1)), D = lap.deck, over = D ? smooth(clamp((g.s - D.from + 30) / 40, 0, 1)) * smooth(clamp((D.to + 20 - g.s) / 40, 0, 1)) : 0; to(live.road.g, clamp(v / 40, 0, 1.2) * 0.42, 0.1); to(live.road.r, 0.75 + v * 0.012, 0.1); to(live.spray.g, clamp(g.slip * 0.9 + Math.abs(g.st) * Math.min(1, v / 26) * 0.12 + Math.abs(g.u) * 0.012, 0, 1) * 0.62, 0.05); to(live.spray.r, 0.8 + v * 0.008, 0.1); { const turn = Math.abs(g.st - bend) / Math.max(dt, 1e-3); bend = g.st; to(live.drift.g, clamp(g.slip * 1.5 + Math.abs(g.st) * Math.min(1, v / 24) * 0.13 + Math.min(1, turn * 0.05) * Math.min(1, v / 20) * 0.12, 0, 1) * 0.66, 0.05); to(live.skid.frequency, 620 + 2300 * smooth(clamp(g.slip * 1.6, 0, 1)), 0.06); to(live.drift.r, 0.82 + v * 0.009 + g.slip * 0.10, 0.08); }          // 젖은 길을 비비며 감아 도는 바퀴
    to(live.gale.g, clamp(v / 36, 0, 1.2) ** 1.7 * mix(zone === 'namsan' ? 0.18 : 0.12, 0.22, over) * (1 - inside * 0.8) + g.boost * 0.009, 0.15); to(live.gale.r, 0.8 + v * 0.011 + g.boost * 0.012, 0.12); to(live.night.g, (zone === 'namsan' ? 0.22 : zone === 'river' ? 0.12 : zone === 'town' ? 0.05 : 0) * (1 - inside), 0.5); to(live.fall.g, over * here * 0.30, 0.35);
    if (D && g.s > D.from + 6 && g.s < D.to && was >= 0 && Math.floor((g.s - D.from - 8) / 36) !== Math.floor((was - D.from - 8) / 36)) for (const side of [-1, 1]) shot('wind', { gain: 0.34 * clamp(v / 30, 0.3, 1.2), rate: 1.45, pan: side * 0.8, len: 0.7, cut: 3200, bus: amb }); was = g.s;          // 다리의 아치를 지날 때마다 바람이 한 번씩 끊긴다
    if (inside !== idle && live) { idle = inside; if (g.s > lap.begin + 40) shot('whoosh', { gain: inside ? 0.62 : 0.5, rate: inside ? 0.82 : 1.05 }); }          // 굴에 들고 날 때 공기가 한 번 밀린다
    to(wet.gain, inside * 1.35, 0.12);
    bright += (Math.max(glow(g, g.s + 6), glow(g, g.s + 26) * 0.9) - bright) * (1 - Math.exp(-dt / 0.22)); { const want = clamp(g.streak / 4, 0, 1); coat += (want - coat) * (1 - Math.exp(-dt / (want > coat ? 0.5 : 0.18))); } if (!song && data.band && g.s < g.lap.finish) { const Z = { namsan: 'verse', tunnel: 'rise', bridge: 'chorus', river: 'verse2', town: 'rise2' }; run(at(PART[Z[zone]][0]) - (g.t < 1 ? 0 : 0), t + 0.05, Z[zone]); if (zone === 'tunnel') told.add('rise'); } conduct(g); tone(0.12 + bright * 0.95); if (song) click(t);
  }
  const LOOPS = ['eng', 'eng2', 'road', 'spray', 'mate', 'drift', 'night', 'gale', 'fall'];
  return {
    /** 첫 화면: 밤바람이 낮게 부는 언덕에서 작은 엔진이 가르랑거리며 기다린다 */
    wait() { if (!live) begin(); to(live.night.g, 0.55, 0.6); live.engine.idle(); },
    /** 시동을 걸고 떠난다 */
    go() { const t = now(); if (!live) begin(); shot('rev', { gain: 0.8, rate: 1.05, bus: car, when: t + 0.02 }); shot('cloth', { gain: 0.5, when: t + 0.12 }); say('go.0', { strong: true, when: t + 0.16 }); },
    /** 시험용: 한 갈래만 듣는다 */
    solo(name) { for (const [k, n] of Object.entries({ music, car, fx, voice, amb })) if (k !== name) { n.disconnect(); } },
    ctx, step, say, shot, data, get speaking() { return !!busy(); }, /** 지금 소리 내고 있는 줄 */ get mouth() { return talk && now() >= talk.start && busy() ? talk.id : null; }, get song() { return song && { pos: pos(), part: song.till }; },
    /** 끝 장면: 엔진은 잦아들고 말과 음만 남는다 */
    rest() { if (!live) return; for (const k of LOOPS) to(live[k].g, k === 'night' ? 0.16 : 0, 0.5); to(wet.gain, 0, 0.5); to(car.gain, CAR, 0.1); to(hole.gain, 0, 0.1); },
    mute(on) { to(out.gain, on ? 0 : OUT, 0.03); }, hush(on) { to(out.gain, on ? 0 : OUT, 0.08); },
    /** 이 판의 소리를 모두 거둔다. 하던 말도 거둬, 다시 떠날 때 첫 말과 겹치지 않는다 */
    end(tau) { if (gone) return; gone = true; hang(out, [talk?.s, song?.a, song?.b, ...LOOPS.map((k) => live?.[k].s)], now(), tau); },
  };
}
